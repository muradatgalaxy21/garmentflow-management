-- Per-size tracking, session 3 (plans/05-size-tracking.md): size numbers on END rows + batch_size_actuals().
-- END row = department_entries.stage = 'end'. Office rows = payload.office_entry = true;
-- an office row is pending until payload.accepted = true (same rule as isPendingOfficeRow in the app).
-- Keys: cutting/packing END -> sizes_completed (= quantity_completed); quality_final END -> sizes_wasted (= quantity_wasted).

CREATE OR REPLACE FUNCTION public.validate_entry_sizes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p JSONB := coalesce(NEW.payload, '{}'::jsonb);
  o JSONB := CASE WHEN TG_OP = 'UPDATE' THEN coalesce(OLD.payload, '{}'::jsonb) ELSE '{}'::jsonb END;
  plan JSONB; k TEXT; total_key TEXT; sz JSONB; v JSONB; total NUMERIC; got NUMERIC := 0; lbls TEXT[];
  is_office BOOLEAN := coalesce((p->'office_entry') = 'true'::jsonb, false);
  has_c BOOLEAN := p ? 'sizes_completed';
  has_w BOOLEAN := p ? 'sizes_wasted';
  must BOOLEAN;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.department = OLD.department AND NEW.stage = OLD.stage AND NEW.batch_id = OLD.batch_id
     AND p->'quantity_completed' IS NOT DISTINCT FROM o->'quantity_completed'
     AND p->'quantity_wasted'    IS NOT DISTINCT FROM o->'quantity_wasted'
     AND p->'sizes_completed'    IS NOT DISTINCT FROM o->'sizes_completed'
     AND p->'sizes_wasted'       IS NOT DISTINCT FROM o->'sizes_wasted' THEN
    RETURN NEW; -- e.g. the owner's accept step (accepted, total_cost)
  END IF;

  k := CASE WHEN NEW.department IN ('cutting', 'packing') THEN 'sizes_completed'
            WHEN NEW.department = 'quality_final' THEN 'sizes_wasted' END;
  total_key := CASE WHEN k = 'sizes_completed' THEN 'quantity_completed' ELSE 'quantity_wasted' END;

  IF NOT has_c AND NOT has_w THEN
    SELECT size_plan INTO plan FROM public.production_batches WHERE id = NEW.batch_id;
    must := plan IS NOT NULL AND NEW.stage = 'end' AND k IS NOT NULL
            AND NOT (NEW.department = 'cutting' AND is_office); -- office cutting slips count panels: Unsized
    IF must THEN RAISE EXCEPTION 'Enter pieces by size'; END IF;
    RETURN NEW;
  END IF;

  IF NEW.stage <> 'end' OR k IS NULL THEN
    RAISE EXCEPTION 'Sizes can only be recorded at the end of Cutting, Quality Final or Packing';
  END IF;
  IF (k = 'sizes_completed' AND has_w) OR (k = 'sizes_wasted' AND has_c) THEN
    RAISE EXCEPTION 'Wrong size field for %: use %', NEW.department, k;
  END IF;
  IF NEW.department = 'cutting' AND is_office THEN
    RAISE EXCEPTION 'Office cutting entries count panels and take no sizes';
  END IF;

  SELECT size_plan INTO plan FROM public.production_batches WHERE id = NEW.batch_id;
  IF plan IS NULL THEN RAISE EXCEPTION 'This batch has no size breakdown'; END IF;

  sz := p->k;
  IF jsonb_typeof(sz) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Enter pieces by size'; END IF;
  SELECT array_agg(e->>'size') INTO lbls FROM jsonb_array_elements(plan) e;

  FOR k, v IN SELECT * FROM jsonb_each(sz) LOOP
    IF NOT (k = ANY(lbls)) THEN RAISE EXCEPTION 'Size "%" is not in this batch''s size breakdown', k; END IF;
    IF jsonb_typeof(v) IS DISTINCT FROM 'number' OR (v::text) !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Pieces for size "%" must be a whole number, 0 or more', k;
    END IF;
    got := got + (v::text)::numeric;
  END LOOP;

  IF jsonb_typeof(p->total_key) = 'number' THEN total := (p->>total_key)::numeric;
  ELSIF p->total_key IS NULL THEN total := 0;
  ELSE RAISE EXCEPTION '% must be a number', total_key; END IF;
  IF got <> total THEN
    RAISE EXCEPTION 'Sizes add up to % but % is %', got, total_key, total;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS validate_entry_sizes ON public.department_entries;
CREATE TRIGGER validate_entry_sizes BEFORE INSERT OR UPDATE OF payload ON public.department_entries
  FOR EACH ROW EXECUTE FUNCTION public.validate_entry_sizes();

-- Cut / rejected / packed per plan label (plan order), END rows of the three departments,
-- office rows only once accepted: the same row set the totals use.
CREATE OR REPLACE FUNCTION public.batch_size_actuals(_batch_id UUID)
RETURNS TABLE (size TEXT, cut BIGINT, rejected BIGINT, packed BIGINT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid UUID := auth.uid();
BEGIN
  IF uid IS NULL OR NOT (public.has_any_permission(uid, ARRAY['batches.view']) OR public.has_role(uid, 'worker')) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  RETURN QUERY
  SELECT pl.label,
    coalesce(sum(CASE WHEN de.department = 'cutting'       THEN (de.payload->'sizes_completed'->>pl.label)::bigint END), 0)::bigint,
    coalesce(sum(CASE WHEN de.department = 'quality_final' THEN (de.payload->'sizes_wasted'->>pl.label)::bigint END), 0)::bigint,
    coalesce(sum(CASE WHEN de.department = 'packing'       THEN (de.payload->'sizes_completed'->>pl.label)::bigint END), 0)::bigint
  FROM (SELECT t.e->>'size' AS label, t.n FROM public.production_batches b,
          jsonb_array_elements(b.size_plan) WITH ORDINALITY AS t(e, n) WHERE b.id = _batch_id) pl
  LEFT JOIN public.department_entries de
    ON de.batch_id = _batch_id AND de.stage = 'end'
   AND de.department IN ('cutting', 'quality_final', 'packing')
   AND NOT (coalesce((de.payload->'office_entry') = 'true'::jsonb, false) AND (de.payload->'accepted') IS DISTINCT FROM 'true'::jsonb)
  GROUP BY pl.label, pl.n ORDER BY pl.n;
END $$;
REVOKE ALL ON FUNCTION public.batch_size_actuals(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.batch_size_actuals(UUID) TO authenticated;
