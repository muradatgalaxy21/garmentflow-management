-- Follow-up to 20261130050000: pending_request_alerts() checked user_roles
-- directly, so a removed staff member's still-valid token could keep reading
-- new RFQ / order names. Route it through has_role(), which now refuses a
-- removed caller.
CREATE OR REPLACE FUNCTION public.pending_request_alerts()
RETURNS TABLE (kind TEXT, id UUID, label TEXT, created_at TIMESTAMPTZ)
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM (
    SELECT 'rfq'::TEXT, r.id, coalesce(NULLIF(r.company, ''), r.name), r.created_at
    FROM public.rfqs r WHERE r.status = 'new'
    UNION ALL
    SELECT 'order', o.id, o.order_number || coalesce(' · ' || NULLIF(o.party_name, ''), ''), o.created_at
    FROM public.orders o WHERE o.placed_by_client AND o.status = 'pending'
  ) a
  WHERE public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'staff')
  ORDER BY 4
$$;
