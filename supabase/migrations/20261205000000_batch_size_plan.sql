-- Per-size tracking, session 1 (plans/05-size-tracking.md): planned size breakdown on a batch.
-- size_plan = [{"size":"S","qty":10}, ...] (array keeps display order). NULL only on legacy rows.
-- After this migration a new batch INSERT without size_plan is refused (UI follows in session 2).

ALTER TABLE public.production_batches ADD COLUMN IF NOT EXISTS size_plan JSONB;

CREATE OR REPLACE FUNCTION public.validate_batch_size_plan()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  el JSONB; lbl TEXT; q JSONB; seen TEXT[] := '{}'; sum_qty BIGINT := 0; n INT; norm JSONB := '[]'::jsonb;
  rlabel TEXT;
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

  -- Every Pack Ratio label must survive in the plan (on INSERT the ratio table is empty).
  IF TG_OP = 'UPDATE' THEN
    FOR rlabel IN SELECT jsonb_object_keys(ratio) FROM public.batch_pack_ratios WHERE batch_id = NEW.id LOOP
      IF NOT (lower(btrim(rlabel)) = ANY(seen)) THEN
        IF OLD.size_plan IS NULL THEN
          RAISE EXCEPTION 'Pack Ratio size "%" is not in the sizes. Fix the Pack Ratio first', rlabel;
        ELSE
          RAISE EXCEPTION 'Size "%" is used by the Pack Ratio. Remove it from the Pack Ratio first', rlabel;
        END IF;
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS validate_batch_size_plan ON public.production_batches;
CREATE TRIGGER validate_batch_size_plan BEFORE INSERT OR UPDATE OF size_plan, total_quantity ON public.production_batches
  FOR EACH ROW EXECUTE FUNCTION public.validate_batch_size_plan();

-- Pack Ratio keys must be labels of the plan (matched ignoring case, stored in the plan's spelling).
CREATE OR REPLACE FUNCTION public.validate_pack_ratio_sizes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE plan JSONB; k TEXT; v JSONB; match TEXT; fixed JSONB := '{}'::jsonb;
BEGIN
  SELECT size_plan INTO plan FROM public.production_batches WHERE id = NEW.batch_id;
  IF plan IS NULL THEN RETURN NEW; END IF; -- legacy batch: free text as before
  IF jsonb_typeof(NEW.ratio) <> 'object' THEN RAISE EXCEPTION 'Pack Ratio must be a list of sizes'; END IF;
  FOR k, v IN SELECT * FROM jsonb_each(NEW.ratio) LOOP
    SELECT p->>'size' INTO match FROM jsonb_array_elements(plan) p WHERE lower(p->>'size') = lower(btrim(k));
    IF match IS NULL THEN RAISE EXCEPTION 'Pack Ratio size "%" is not one of the batch sizes', k; END IF;
    fixed := fixed || jsonb_build_object(match, v);
  END LOOP;
  NEW.ratio := fixed;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS validate_pack_ratio_sizes ON public.batch_pack_ratios;
CREATE TRIGGER validate_pack_ratio_sizes BEFORE INSERT OR UPDATE ON public.batch_pack_ratios
  FOR EACH ROW EXECUTE FUNCTION public.validate_pack_ratio_sizes();
