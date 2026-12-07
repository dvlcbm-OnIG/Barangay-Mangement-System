-- Client document requests reference the resident account already on file.
ALTER TABLE public.document_requests
  ADD COLUMN IF NOT EXISTS purpose TEXT,
  ADD COLUMN IF NOT EXISTS copies INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS release_method TEXT;

CREATE TABLE IF NOT EXISTS public.document_request_attachments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES public.document_requests(id) ON DELETE CASCADE,
  object_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  file_size BIGINT NOT NULL CHECK (file_size > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.document_request_attachments ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.document_request_attachments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.document_request_attachments TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.document_request_attachments_id_seq TO authenticated;

DROP POLICY IF EXISTS document_request_attachments_admin_manage ON public.document_request_attachments;
CREATE POLICY document_request_attachments_admin_manage
  ON public.document_request_attachments FOR ALL TO authenticated
  USING ((SELECT public.is_app_admin()))
  WITH CHECK ((SELECT public.is_app_admin()));

DROP POLICY IF EXISTS document_request_attachments_resident_read ON public.document_request_attachments;
CREATE POLICY document_request_attachments_resident_read
  ON public.document_request_attachments FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.document_requests d
    JOIN public.app_user_profiles p ON p.resident_id = d.resident_id
    WHERE d.id = document_request_attachments.request_id
      AND p.user_id = (SELECT auth.uid())
      AND p.role = 'resident'
  ));

DROP POLICY IF EXISTS document_request_attachments_resident_upload ON public.document_request_attachments;
CREATE POLICY document_request_attachments_resident_upload
  ON public.document_request_attachments FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.document_requests d
    JOIN public.app_user_profiles p ON p.resident_id = d.resident_id
    JOIN public.residents r ON r.id = d.resident_id
    WHERE d.id = document_request_attachments.request_id
      AND p.user_id = (SELECT auth.uid())
      AND p.role = 'resident'
      AND r.account_status = 'Verified'
  ));

DROP POLICY IF EXISTS document_requests_resident_submit ON public.document_requests;
CREATE POLICY document_requests_resident_submit
  ON public.document_requests FOR INSERT TO authenticated
  WITH CHECK (
    status = 'Pending'
    AND EXISTS (
      SELECT 1
      FROM public.app_user_profiles p
      JOIN public.residents r ON r.id = p.resident_id
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'resident'
        AND p.resident_id = document_requests.resident_id
        AND r.account_status = 'Verified'
    )
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'document-request-evidence',
  'document-request-evidence',
  FALSE,
  10485760,
  ARRAY['application/pdf','image/jpeg','image/png']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS document_request_evidence_read ON storage.objects;
CREATE POLICY document_request_evidence_read
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'document-request-evidence'
    AND EXISTS (
      SELECT 1
      FROM public.document_request_attachments a
      JOIN public.document_requests d ON d.id = a.request_id
      JOIN public.app_user_profiles p ON p.resident_id = d.resident_id
      WHERE a.object_path = storage.objects.name
        AND (p.user_id = (SELECT auth.uid()) OR (SELECT public.is_app_admin()))
    )
  );

DROP POLICY IF EXISTS document_request_evidence_upload ON storage.objects;
CREATE POLICY document_request_evidence_upload
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'document-request-evidence'
    AND EXISTS (
      SELECT 1
      FROM public.document_requests d
      JOIN public.app_user_profiles p ON p.resident_id = d.resident_id
      JOIN public.residents r ON r.id = d.resident_id
      WHERE d.id = ((storage.foldername(name))[2])::INTEGER
        AND d.resident_id = ((storage.foldername(name))[1])::INTEGER
        AND p.user_id = (SELECT auth.uid())
        AND p.role = 'resident'
        AND r.account_status = 'Verified'
    )
  );

DROP POLICY IF EXISTS document_request_evidence_admin_delete ON storage.objects;
CREATE POLICY document_request_evidence_admin_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'document-request-evidence' AND (SELECT public.is_app_admin()));
