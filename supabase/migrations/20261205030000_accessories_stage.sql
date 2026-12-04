-- Accessories as a tracked stage from Manager Entry (plans/06-accessories-stage.md, owner decisions 04-Dec-2026).
--
-- 1. Accessories no longer gates any later stage. It keeps its own open/close (batch_department_status)
--    so the time spent finding and gathering accessories shows in batch detail and Pipeline Status.
-- 2. Each arriving accessory/fabric is one Manager Entry: it ADDS stock (inventory_movements 'in'),
--    tagged to the batch's order, and logs an accessories department_entries row. No approval step,
--    no deduction at arrival. Worker is optional ("Entered by admin" when none).

-- ---------------------------------------------------------------- gate: skip accessories
-- Mirrors checkDepartmentGate() in src/lib/departmentEntries.ts.
CREATE OR REPLACE FUNCTION public.department_gate_blocker(_batch_id UUID, _department TEXT)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT min(e.department)
    FROM department_sequence e
    LEFT JOIN batch_department_status b
      ON b.batch_id = _batch_id AND b.department = e.department AND b.status = 'closed'
   WHERE e.order_index < (SELECT order_index FROM department_sequence WHERE department = _department)
     AND e.department <> 'accessories'
   GROUP BY e.order_index
  HAVING count(b.department) = 0
   ORDER BY e.order_index
   LIMIT 1;
$$;

-- ---------------------------------------------------------------- columns
-- Which order a stock-in arrived for. One item can hold stock from several orders.
ALTER TABLE public.inventory_movements
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_movements_order ON public.inventory_movements(order_id) WHERE order_id IS NOT NULL;
COMMENT ON COLUMN public.inventory_movements.order_id IS 'Order this stock arrived for (accessories arrivals). Leftovers may be used on other orders.';

-- Office accessories arrivals may have no worker; then entered_by says who typed it.
ALTER TABLE public.department_entries ALTER COLUMN worker_id DROP NOT NULL;
ALTER TABLE public.department_entries DROP CONSTRAINT IF EXISTS department_entries_worker_or_office;
ALTER TABLE public.department_entries
  ADD CONSTRAINT department_entries_worker_or_office CHECK (worker_id IS NOT NULL OR entered_by IS NOT NULL);

-- ---------------------------------------------------------------- start / close
-- _action: 'start' opens Accessories (the analytics clock), 'close' marks all accessories received.
CREATE OR REPLACE FUNCTION public.set_accessories_stage(_batch_id UUID, _action TEXT)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid UUID := auth.uid();
  b RECORD;
  st RECORD;
BEGIN
  IF NOT (public.has_role(uid, 'admin') OR public.has_permission(uid, 'batches.update')) THEN
    RAISE EXCEPTION 'You do not have permission to enter work';
  END IF;
  SELECT id, status INTO b FROM production_batches WHERE id = _batch_id;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Batch not found'; END IF;
  IF b.status = 'paused' THEN
    RAISE EXCEPTION 'This batch is paused by admin. No new work can be logged until it is resumed.';
  END IF;
  IF b.status <> 'in_progress' THEN RAISE EXCEPTION 'Batch is %', b.status; END IF;

  SELECT * INTO st FROM batch_department_status WHERE batch_id = _batch_id AND department = 'accessories' FOR UPDATE;
  IF _action = 'start' THEN
    IF st.batch_id IS NOT NULL THEN RAISE EXCEPTION 'Accessories is already started for this batch'; END IF;
    INSERT INTO batch_department_status (batch_id, department, status, opened_by, start_verification_status, end_enabled)
    VALUES (_batch_id, 'accessories', 'open', uid, 'accepted', true);
  ELSIF _action = 'close' THEN
    IF st.batch_id IS NULL THEN RAISE EXCEPTION 'Start accessories first'; END IF;
    IF st.status = 'closed' THEN RAISE EXCEPTION 'Accessories is already closed for this batch'; END IF;
    UPDATE batch_department_status
       SET status = 'closed', closed_by = uid, closed_at = now(), end_verification_status = 'accepted'
     WHERE batch_id = _batch_id AND department = 'accessories';
  ELSE
    RAISE EXCEPTION 'Unknown action %', _action;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_accessories_stage(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_accessories_stage(UUID, TEXT) TO authenticated;

-- ---------------------------------------------------------------- arrival
-- Either _item_id (existing accessory/fabric item) or _new_item:
--   { "name": text, "category": "accessory"|"fabric", "type": text (accessory only), "unit": text, "unit_cost": number|null }
-- _quantity is in the item's own unit. Returns the department_entries id.
CREATE OR REPLACE FUNCTION public.submit_accessory_arrival(
  _batch_id UUID, _item_id UUID, _new_item JSONB, _quantity NUMERIC,
  _worker_id UUID, _work_date DATE, _notes TEXT, _all_received BOOLEAN
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid UUID := auth.uid();
  b RECORD;
  st RECORD;
  it RECORD;
  o RECORD;
  n_name TEXT; n_cat TEXT; n_type TEXT; n_unit TEXT; n_cost NUMERIC;
  entry_id UUID;
BEGIN
  IF NOT (public.has_role(uid, 'admin') OR public.has_permission(uid, 'batches.update')) THEN
    RAISE EXCEPTION 'You do not have permission to enter work';
  END IF;
  IF _quantity IS NULL OR _quantity <= 0 THEN RAISE EXCEPTION 'Quantity must be more than 0'; END IF;
  IF _work_date IS NULL OR _work_date > (now() AT TIME ZONE 'Asia/Karachi')::date THEN
    RAISE EXCEPTION 'Arrival date must be today or earlier';
  END IF;

  SELECT id, style_number, status, order_id INTO b FROM production_batches WHERE id = _batch_id;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Batch not found'; END IF;
  IF b.status = 'paused' THEN
    RAISE EXCEPTION 'This batch is paused by admin. No new work can be logged until it is resumed.';
  END IF;
  IF b.status <> 'in_progress' THEN RAISE EXCEPTION 'Batch is %', b.status; END IF;

  IF _worker_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = _worker_id AND role = 'worker') THEN
    RAISE EXCEPTION 'Picked person is not a worker';
  END IF;

  IF _item_id IS NOT NULL THEN
    SELECT id, name, unit, category INTO it FROM inventory_items WHERE id = _item_id;
    IF it.id IS NULL THEN RAISE EXCEPTION 'Inventory item not found'; END IF;
    IF it.category NOT IN ('accessory', 'fabric') THEN RAISE EXCEPTION 'Only accessory or fabric items arrive here'; END IF;
  ELSE
    n_name := btrim(coalesce(_new_item->>'name', ''));
    n_cat := _new_item->>'category';
    n_type := CASE WHEN n_cat = 'accessory' THEN nullif(btrim(coalesce(_new_item->>'type', '')), '') END;
    n_unit := btrim(coalesce(_new_item->>'unit', ''));
    n_cost := nullif(_new_item->>'unit_cost', '')::numeric;
    IF n_name = '' THEN RAISE EXCEPTION 'Enter the item name'; END IF;
    IF n_cat IS NULL OR n_cat NOT IN ('accessory', 'fabric') THEN RAISE EXCEPTION 'Pick accessory or fabric'; END IF;
    IF n_cat = 'accessory' AND n_type IS NULL THEN RAISE EXCEPTION 'Pick the accessory type'; END IF;
    IF n_unit = '' THEN RAISE EXCEPTION 'Pick the unit'; END IF;
    IF n_cost IS NOT NULL AND n_cost < 0 THEN RAISE EXCEPTION 'Unit cost cannot be negative'; END IF;
    -- Same exact-match rule as findExactMatches() in src/lib/officeEntry.ts: never create a duplicate.
    IF EXISTS (
      SELECT 1 FROM inventory_items i
       WHERE i.category = n_cat
         AND lower(btrim(i.name)) = lower(n_name)
         AND lower(btrim(coalesce(i.attributes->>'type', ''))) = lower(coalesce(n_type, ''))
    ) THEN
      RAISE EXCEPTION 'An item named "%" already exists. Pick it from the list instead.', n_name;
    END IF;
    -- ponytail: max+1 SKU; two saves at the same instant hit the sku UNIQUE and the second retries by hand.
    INSERT INTO inventory_items (sku, name, category, unit, unit_cost, attributes)
    VALUES (
      lpad((coalesce((SELECT max(sku::bigint) FROM inventory_items WHERE sku ~ '^[0-9]+$'), 0) + 1)::text, 6, '0'),
      n_name, n_cat, n_unit, n_cost,
      CASE WHEN n_type IS NOT NULL THEN jsonb_build_object('type', n_type) ELSE '{}'::jsonb END
    )
    RETURNING id, name, unit, category INTO it;
  END IF;

  SELECT order_number, party_name INTO o FROM orders WHERE id = b.order_id;

  -- Opens Accessories on the first arrival. Arrivals after "all received" are still recorded (stock is real).
  SELECT * INTO st FROM batch_department_status WHERE batch_id = _batch_id AND department = 'accessories' FOR UPDATE;
  IF st.batch_id IS NULL THEN
    INSERT INTO batch_department_status (batch_id, department, status, opened_by, start_verification_status, end_enabled)
    VALUES (_batch_id, 'accessories', 'open', uid, 'accepted', true);
  END IF;

  INSERT INTO inventory_movements (item_id, quantity, type, performed_by, reason, order_id)
  VALUES (it.id, _quantity, 'in', uid,
          format('Accessories arrival · order %s · batch %s', coalesce(o.order_number, '—'), b.style_number),
          b.order_id);

  -- stage 'start' + no office_entry flag: not pay, not pieces awaiting approval.
  INSERT INTO department_entries (department, batch_id, worker_id, stage, inventory_item_id, payload, entered_by, work_date)
  VALUES ('accessories', _batch_id, _worker_id, 'start', it.id,
          jsonb_build_object('arrival', true, 'stock_status', 'added', 'item_name', it.name, 'category', it.category,
                             'quantity', _quantity, 'unit', it.unit, 'order_id', b.order_id,
                             'notes', nullif(btrim(coalesce(_notes, '')), '')),
          uid, _work_date)
  RETURNING id INTO entry_id;

  IF coalesce(_all_received, false) THEN
    UPDATE batch_department_status
       SET status = 'closed', closed_by = uid, closed_at = now(), end_verification_status = 'accepted'
     WHERE batch_id = _batch_id AND department = 'accessories' AND status = 'open';
  END IF;
  RETURN entry_id;
END $$;
REVOKE ALL ON FUNCTION public.submit_accessory_arrival(UUID, UUID, JSONB, NUMERIC, UUID, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_accessory_arrival(UUID, UUID, JSONB, NUMERIC, UUID, DATE, TEXT, BOOLEAN) TO authenticated;
