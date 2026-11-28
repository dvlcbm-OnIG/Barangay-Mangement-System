-- Add a stable reference to document requests and a resident-safe status history
-- for the existing service records. No duplicate transaction records are made.
UPDATE public.complaints
SET complaint_id = 'BR-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 10))
WHERE complaint_id IS NULL;

ALTER TABLE public.document_requests
  ADD COLUMN IF NOT EXISTS reference_number TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE public.document_requests
SET reference_number = 'REQ-' || LPAD(id::TEXT, 8, '0')
WHERE reference_number IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS document_requests_reference_number_uidx
  ON public.document_requests (reference_number);

CREATE OR REPLACE FUNCTION public.touch_document_request_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $function$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS document_requests_touch_updated_at ON public.document_requests;
CREATE TRIGGER document_requests_touch_updated_at BEFORE UPDATE ON public.document_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_document_request_updated_at();

CREATE TABLE IF NOT EXISTS public.transaction_status_history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service_type TEXT NOT NULL CHECK (service_type IN ('complaint', 'document_request')),
  record_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  resident_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS transaction_status_history_record_idx
  ON public.transaction_status_history (service_type, record_id, created_at);
ALTER TABLE public.transaction_status_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.transaction_status_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.transaction_status_history TO authenticated;

CREATE POLICY transaction_history_read_own
  ON public.transaction_status_history FOR SELECT TO authenticated
  USING (
    (service_type = 'complaint' AND EXISTS (
      SELECT 1 FROM public.complaints c
      JOIN public.app_user_profiles p ON p.resident_id = c.resident_id
      WHERE c.id = transaction_status_history.record_id AND p.user_id = (SELECT auth.uid()) AND p.role = 'resident'
    )) OR
    (service_type = 'document_request' AND EXISTS (
      SELECT 1 FROM public.document_requests d
      JOIN public.app_user_profiles p ON p.resident_id = d.resident_id
      WHERE d.id = transaction_status_history.record_id AND p.user_id = (SELECT auth.uid()) AND p.role = 'resident'
    ))
  );

CREATE OR REPLACE FUNCTION public.capture_transaction_status()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_service TEXT := TG_ARGV[0];
  v_status TEXT;
  v_id INTEGER;
BEGIN
  v_id := NEW.id;
  v_status := NEW.status;
  IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.transaction_status_history(service_type, record_id, status)
    VALUES (v_service, v_id, v_status);
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.capture_transaction_status() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS complaints_capture_status ON public.complaints;
CREATE TRIGGER complaints_capture_status AFTER INSERT OR UPDATE OF status ON public.complaints
  FOR EACH ROW EXECUTE FUNCTION public.capture_transaction_status('complaint');
DROP TRIGGER IF EXISTS document_requests_capture_status ON public.document_requests;
CREATE TRIGGER document_requests_capture_status AFTER INSERT OR UPDATE OF status ON public.document_requests
  FOR EACH ROW EXECUTE FUNCTION public.capture_transaction_status('document_request');

INSERT INTO public.transaction_status_history(service_type, record_id, status, created_at)
SELECT 'complaint', c.id, c.status, COALESCE(c.updated_at, c.created_at, NOW())
FROM public.complaints c
WHERE NOT EXISTS (SELECT 1 FROM public.transaction_status_history h WHERE h.service_type = 'complaint' AND h.record_id = c.id);
INSERT INTO public.transaction_status_history(service_type, record_id, status, created_at)
SELECT 'document_request', d.id, d.status, COALESCE(d.updated_at, d.created_at, NOW())
FROM public.document_requests d
WHERE NOT EXISTS (SELECT 1 FROM public.transaction_status_history h WHERE h.service_type = 'document_request' AND h.record_id = d.id);
