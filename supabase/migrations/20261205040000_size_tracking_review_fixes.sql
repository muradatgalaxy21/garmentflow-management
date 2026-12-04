-- Per-size tracking, review fixes (plans/05-size-tracking.md):
--  1. batch_dept_totals(): per-department completed / wasted totals (same END row set as batch_size_actuals) so the
--     worker / manager forms can prefill the REMAINING amount when several workers file END rows.
--  2. validate_batch_size_plan(): refuse a plan update that drops (or only re-cases) a label already used as a key in
--     sizes_completed / sizes_wasted on this batch's entries.
--  3. sync_pack_ratio_case(): a plan update that only changes the case of a label rewrites the Pack Ratio keys.

CREATE OR REPLACE FUNCTION public.batch_dept_totals(_batch_id UUID)
RETURNS TABLE (department TEXT, completed BIGINT, wasted BIGINT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid UUID := auth.uid();
BEGIN
  IF uid IS NULL OR NOT (public.has_any_permission(uid, ARRAY['batches.view']) OR public.has_role(uid, 'worker')) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  RETURN QUERY
  SELECT d.dept,
    coalesce(sum(CASE WHEN jsonb_typeof(de.payload->'quantity_completed') = 'number' THEN (de.payload->>'quantity_completed')::numeric END), 0)::bigint,
    coalesce(sum(CASE WHEN jsonb_typeof(de.payload->'quantity_wasted') = 'number' THEN (de.payload->>'quantity_wasted')::numeric END), 0)::bigint
  FROM (VALUES ('cutting'), ('quality_final'), ('packing')) AS d(dept)
  LEFT JOIN public.department_entries de
    ON de.batch_id = _batch_id AND de.stage = 'end' AND de.department::text = d.dept
   AND NOT (coalesce((de.payload->'office_entry') = 'true'::jsonb, false) AND (de.payload->'accepted') IS DISTINCT FROM 'true'::jsonb)
  GROUP BY d.dept;
END $$;
REVOKE ALL ON FUNCTION public.batch_dept_totals(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.batch_dept_totals(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_batch_size_plan()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  el JSONB; lbl TEXT; q JSONB; seen TEXT[] := '{}'; exact TEXT[] := '{}'; sum_qty BIGINT := 0; n INT; norm JSONB := '[]'::jsonb;
  rlabel TEXT; used TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.size_plan IS NULL THEN RAISE EXCEPTION 'Enter the size breakdown'; END IF;
  ELSE
    IF NEW.size_plan IS NOT DISTINCT FROM OLD.size_plan AND NEW.total_quantity IS NOT DISTINCT FROM OLD.total_quantity THEN
      RETURN NEW;
    END IF;
    IF OLD.size_plan IS NOT NULL AND NEW.size_plan IS NULL THEN
      RAISE EXCEPTION 'A size breakdown cannot be removed once it is set';
    END IF;
    -- Legacy batch (no plan before or after): total_quantity stays free, as today.
    IF OLD.size_plan IS NULL AND NEW.size_plan IS NULL THEN RETURN NEW; END IF;
    IF OLD.status <> 'in_progress' THEN
      RAISE EXCEPTION 'Sizes can only be changed while the batch is in progress (it is %)', OLD.status;
    END IF;
  END IF;

  IF jsonb_typeof(NEW.size_plan) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Size breakdown must be a list'; END IF;
  n := jsonb_array_length(NEW.size_plan);
  IF n < 1 OR n > 30 THEN RAISE EXCEPTION 'A size breakdown needs 1 to 30 sizes'; END IF;

  FOR el IN SELECT value FROM jsonb_array_elements(NEW.size_plan) LOOP
    IF jsonb_typeof(el) <> 'object' OR jsonb_typeof(el->'size') IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'Each size needs a label and a quantity';
    END IF;
    lbl := btrim(el->>'size');
    IF length(lbl) < 1 OR length(lbl) > 12 THEN RAISE EXCEPTION 'Size label must be 1 to 12 characters'; END IF;
    IF lower(lbl) = ANY(seen) THEN RAISE EXCEPTION 'Size label "%" is repeated', lbl; END IF;
    seen := seen || lower(lbl);
    exact := exact || lbl;
    q := el->'qty';
    IF jsonb_typeof(q) IS DISTINCT FROM 'number' OR (q::text) !~ '^[0-9]+$' OR (q::text)::numeric < 1 THEN
      RAISE EXCEPTION 'Quantity for size "%" must be a whole number of at least 1', lbl;
    END IF;
    sum_qty := sum_qty + (q::text)::bigint;
    norm := norm || jsonb_build_array(jsonb_build_object('size', lbl, 'qty', (q::text)::bigint));
  END LOOP;
  NEW.size_plan := norm;

  IF sum_qty <> NEW.total_quantity THEN
    RAISE EXCEPTION 'Size quantities add up to % but the batch total is %', sum_qty, NEW.total_quantity;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Every Pack Ratio label must survive in the plan (on INSERT the ratio table is empty).
    FOR rlabel IN SELECT jsonb_object_keys(ratio) FROM public.batch_pack_ratios WHERE batch_id = NEW.id LOOP
      IF NOT (lower(btrim(rlabel)) = ANY(seen)) THEN
        IF OLD.size_plan IS NULL THEN
          RAISE EXCEPTION 'Pack Ratio size "%" is not in the sizes. Fix the Pack Ratio first', rlabel;
        ELSE
          RAISE EXCEPTION 'Size "%" is used by the Pack Ratio. Remove it from the Pack Ratio first', rlabel;
        END IF;
      END IF;
    END LOOP;

    -- Logged work is keyed by the exact label: a dropped or re-cased label would orphan it. Refuse (keep it as is).
    SELECT u.k INTO used FROM (
      SELECT jsonb_object_keys(de.payload->'sizes_completed') AS k FROM public.department_entries de
       WHERE de.batch_id = NEW.id AND jsonb_typeof(de.payload->'sizes_completed') = 'object'
      UNION
      SELECT jsonb_object_keys(de.payload->'sizes_wasted') FROM public.department_entries de
       WHERE de.batch_id = NEW.id AND jsonb_typeof(de.payload->'sizes_wasted') = 'object'
    ) u WHERE NOT (u.k = ANY(exact)) LIMIT 1;
    IF used IS NOT NULL THEN
      RAISE EXCEPTION 'Size "%" already has work logged; keep it', used;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- After a plan change, re-save the batch's Pack Ratio rows: validate_pack_ratio_sizes (BEFORE UPDATE) now sees the
-- new plan and stores each key in the new spelling. Needed when only the case of a label changed.
CREATE OR REPLACE FUNCTION public.sync_pack_ratio_case()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.batch_pack_ratios SET ratio = ratio WHERE batch_id = NEW.id;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS sync_pack_ratio_case ON public.production_batches;
CREATE TRIGGER sync_pack_ratio_case AFTER UPDATE OF size_plan ON public.production_batches
  FOR EACH ROW WHEN (OLD.size_plan IS NOT NULL AND NEW.size_plan IS DISTINCT FROM OLD.size_plan)
  EXECUTE FUNCTION public.sync_pack_ratio_case();
