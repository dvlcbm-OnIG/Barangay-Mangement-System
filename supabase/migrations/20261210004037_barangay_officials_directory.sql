-- Public directory entries are separate from public.officials, which is used
-- by app_user_profiles to link sign-in accounts to official records.
CREATE TABLE public.barangay_officials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 160),
  position TEXT NOT NULL CHECK (length(btrim(position)) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 600),
  profile_image_path TEXT,
  term_start DATE,
  term_end DATE,
  contact_information TEXT CHECK (contact_information IS NULL OR length(contact_information) <= 200),
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT barangay_officials_term_dates_check
    CHECK (term_start IS NULL OR term_end IS NULL OR term_start <= term_end)
);

CREATE INDEX barangay_officials_order_idx
  ON public.barangay_officials (display_order, full_name);

CREATE OR REPLACE FUNCTION public.touch_barangay_official_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER barangay_officials_touch_updated_at
  BEFORE UPDATE ON public.barangay_officials
  FOR EACH ROW EXECUTE FUNCTION public.touch_barangay_official_updated_at();

ALTER TABLE public.barangay_officials ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.barangay_officials FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.barangay_officials TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.barangay_officials TO authenticated;

CREATE POLICY barangay_officials_public_active_read
  ON public.barangay_officials FOR SELECT TO anon
  USING (status = 'active');
CREATE POLICY barangay_officials_authenticated_read
  ON public.barangay_officials FOR SELECT TO authenticated
  USING (status = 'active' OR (SELECT public.is_app_admin()));
CREATE POLICY barangay_officials_admin_manage
  ON public.barangay_officials FOR ALL TO authenticated
  USING ((SELECT public.is_app_admin()))
  WITH CHECK ((SELECT public.is_app_admin()));

-- This bucket contains only deliberately public directory portraits.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('barangay-official-photos', 'barangay-official-photos', TRUE, 3145728,
  ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY barangay_official_photos_admin_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'barangay-official-photos' AND (SELECT public.is_app_admin()));
CREATE POLICY barangay_official_photos_admin_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'barangay-official-photos' AND (SELECT public.is_app_admin()))
  WITH CHECK (bucket_id = 'barangay-official-photos' AND (SELECT public.is_app_admin()));
CREATE POLICY barangay_official_photos_admin_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'barangay-official-photos' AND (SELECT public.is_app_admin()));

REVOKE ALL PRIVILEGES ON FUNCTION public.touch_barangay_official_updated_at() FROM PUBLIC, anon, authenticated;
