-- submit_office_entry: copy each row's sizes into the END payload (Packing -> sizes_completed,
-- Quality Final -> sizes_wasted). Everything else is the definition from
-- 20261128010000_office_entry_hardening.sql, unchanged. validate_entry_sizes does the checking.

CREATE OR REPLACE FUNCTION public.submit_office_entry(
  _batch_id UUID, _department TEXT, _work_date DATE, _rate_label TEXT,
  _finished BOOLEAN, _notes TEXT, _rows JSONB
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid UUID := auth.uid();
  b RECORD;
  st RECORD;
  r JSONB;
  blocker TEXT;
  w_id UUID; done_n INT; waste_n INT; panel UUID;
  rate NUMERIC; rlabel TEXT; has_panels BOOLEAN;
  start_id UUID; end_id UUID;
  ids UUID[] := '{}';
  summary JSONB := '[]';
  tot_done INT := 0; tot_waste INT := 0; n_rows INT := 0;
  msg_id UUID;
  size_key TEXT := CASE _department WHEN 'packing' THEN 'sizes_completed' WHEN 'quality_final' THEN 'sizes_wasted' END;
BEGIN
  IF NOT (public.has_role(uid, 'admin') OR public.has_permission(uid, 'batches.update')) THEN
    RAISE EXCEPTION 'You do not have permission to enter work';
  END IF;
  IF _department = 'accessories' OR NOT EXISTS (SELECT 1 FROM department_sequence WHERE department = _department) THEN
    RAISE EXCEPTION 'Department % cannot be entered here', _department;
  END IF;
  IF _work_date IS NULL OR _work_date > (now() AT TIME ZONE 'Asia/Karachi')::date THEN
    RAISE EXCEPTION 'Work date must be today or earlier';
  END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) = 0 THEN
    RAISE EXCEPTION 'Add at least one worker row';
  END IF;

  SELECT id, style_number, status INTO b FROM production_batches WHERE id = _batch_id;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Batch not found'; END IF;
  IF b.status = 'paused' THEN
    RAISE EXCEPTION 'This batch is paused by admin. No new work can be logged until it is resumed.';
  END IF;
  IF b.status <> 'in_progress' THEN RAISE EXCEPTION 'Batch is %', b.status; END IF;

  blocker := public.department_gate_blocker(_batch_id, _department);
  IF blocker IS NOT NULL THEN
    RAISE EXCEPTION 'Previous department "%" has not finished this batch yet', blocker;
  END IF;

  SELECT * INTO st FROM batch_department_status WHERE batch_id = _batch_id AND department = _department FOR UPDATE;
  IF st.batch_id IS NOT NULL AND st.status = 'closed' THEN
    RAISE EXCEPTION 'This department is already closed for this batch';
  END IF;
  IF st.batch_id IS NULL THEN
    -- Office entry is office-verified: no separate start approval step.
    INSERT INTO batch_department_status (batch_id, department, status, opened_by, start_verification_status, end_enabled)
    VALUES (_batch_id, _department, 'open', uid, 'accepted', true);
  END IF;

  has_panels := _department = 'cutting' AND EXISTS (SELECT 1 FROM batch_phase_panel_rates WHERE batch_id = _batch_id);

  FOR r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    w_id := (r->>'worker_id')::uuid;
    done_n := coalesce((r->>'completed')::int, 0);
    waste_n := coalesce((r->>'wasted')::int, 0);
    panel := nullif(r->>'panel_rate_id', '')::uuid;
    IF NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = w_id AND role = 'worker') THEN
      RAISE EXCEPTION 'Row %: not a worker', n_rows + 1;
    END IF;
    IF done_n < 0 OR waste_n < 0 OR done_n + waste_n = 0 THEN
      RAISE EXCEPTION 'Row %: enter pieces done or wasted', n_rows + 1;
    END IF;

    rate := NULL; rlabel := NULL;
    IF _department = 'cutting' THEN
      IF panel IS NOT NULL THEN
        SELECT rate_per_piece, label INTO rate, rlabel FROM batch_phase_panel_rates WHERE id = panel AND batch_id = _batch_id;
        IF rlabel IS NULL THEN RAISE EXCEPTION 'Row %: panel rate is not on this batch', n_rows + 1; END IF;
      ELSIF has_panels THEN
        RAISE EXCEPTION 'Row %: pick the panel', n_rows + 1;
      END IF;
    ELSIF _department = 'stitching' THEN
      SELECT sub_department INTO rlabel FROM profiles WHERE id = w_id;
      SELECT c.rate INTO rate FROM department_cost_rates c WHERE c.department = 'stitching' AND c.label = rlabel;
    ELSIF _department <> 'lot_bundling' THEN
      rlabel := coalesce(nullif(_rate_label, ''), 'default');
      SELECT c.rate INTO rate FROM department_cost_rates c WHERE c.department = _department AND c.label = rlabel;
    END IF;

    INSERT INTO department_entries (department, batch_id, worker_id, stage, payload, entered_by, work_date)
    VALUES (_department, _batch_id, w_id, 'start',
            jsonb_build_object('office_entry', true, 'rate_per_piece', rate, 'rate_label', rlabel, 'panel_rate_id', panel),
            uid, _work_date)
    RETURNING id INTO start_id;
    INSERT INTO department_entries (department, batch_id, worker_id, stage, payload, entered_by, work_date)
    VALUES (_department, _batch_id, w_id, 'end',
            jsonb_build_object('office_entry', true, 'quantity_completed', done_n, 'quantity_wasted', waste_n,
                               'rate_per_piece', rate, 'rate_label', rlabel, 'panel_rate_id', panel,
                               'notes', nullif(btrim(coalesce(_notes, '')), ''))
              -- Size breakdown for Quality Final / Packing; Cutting never passes it. validate_entry_sizes checks it.
              || CASE WHEN size_key IS NOT NULL AND r ? 'sizes' AND jsonb_typeof(r->'sizes') = 'object'
                      THEN jsonb_build_object(size_key, r->'sizes') ELSE '{}'::jsonb END,
            uid, _work_date)
    RETURNING id INTO end_id;

    ids := ids || start_id || end_id;
    summary := summary || jsonb_build_object('worker_id', w_id, 'completed', done_n, 'wasted', waste_n, 'rate', rate, 'rate_label', rlabel);
    tot_done := tot_done + done_n; tot_waste := tot_waste + waste_n; n_rows := n_rows + 1;
  END LOOP;

  UPDATE batch_department_status SET end_verification_status = 'pending'
   WHERE batch_id = _batch_id AND department = _department;

  PERFORM set_config('app.office_entry_write', 'on', true);
  INSERT INTO worker_inbox_messages (type, worker_id, batch_id, department, message, payload)
  VALUES ('office_entry', uid, _batch_id, _department,
          format('Office entry, batch %s, work date %s: %s worker row(s), %s done, %s wasted%s.',
                 b.style_number, to_char(_work_date, 'DD-Mon-YYYY'), n_rows, tot_done, tot_waste,
                 CASE WHEN _finished THEN '. Department finished' ELSE '' END),
          jsonb_build_object('entry_ids', to_jsonb(ids), 'department_finished', coalesce(_finished, false),
                             'work_date', _work_date, 'rows', summary, 'notes', nullif(btrim(coalesce(_notes, '')), '')))
  RETURNING id INTO msg_id;
  RETURN msg_id;
END $$;
