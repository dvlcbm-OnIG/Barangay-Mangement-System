-- Auth identities are stored in auth.users. Roles and profile links live in
-- this protected table, never in user-editable Auth metadata.
CREATE TABLE IF NOT EXISTS public.app_user_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'staff', 'resident', 'official')),
  resident_id INTEGER UNIQUE REFERENCES public.residents(id) ON DELETE SET NULL,
  official_id INTEGER UNIQUE REFERENCES public.officials(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT app_user_profiles_one_profile_type_check
    CHECK (num_nonnulls(resident_id, official_id) <= 1),
  CONSTRAINT app_user_profiles_role_link_check CHECK (
    (role IN ('admin', 'staff') AND resident_id IS NULL AND official_id IS NULL)
    OR (role = 'resident' AND official_id IS NULL)
    OR (role = 'official' AND resident_id IS NULL)
  )
);

ALTER TABLE public.app_user_profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_app_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.app_user_profiles AS profile
    WHERE profile.user_id = (SELECT auth.uid())
      AND profile.role = 'admin'
  );
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.is_app_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_app_admin() TO authenticated;

-- The authenticated user can see their own role row. No client role can write
-- role rows; initial admin setup and account provisioning use trusted tools.
REVOKE ALL PRIVILEGES ON TABLE public.app_user_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.app_user_profiles TO authenticated;
CREATE POLICY app_user_profiles_read_self
  ON public.app_user_profiles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_app_admin()));

-- Preserve public reading of published announcements. All mutations remain
-- restricted to admins. Other tables are private by default.
REVOKE ALL PRIVILEGES ON TABLE public.announcements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.announcements TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.announcements TO authenticated;
CREATE POLICY announcements_public_read
  ON public.announcements FOR SELECT TO anon, authenticated
  USING (date_published <= CURRENT_DATE);
CREATE POLICY announcements_admin_manage
  ON public.announcements FOR ALL TO authenticated
  USING ((SELECT public.is_app_admin()))
  WITH CHECK ((SELECT public.is_app_admin()));

-- Authenticated admins manage the existing admin console resources.
REVOKE ALL PRIVILEGES ON TABLE
  public.residents, public.document_requests, public.officials, public.complaints
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.residents, public.document_requests, public.officials, public.complaints
  TO authenticated;

CREATE POLICY residents_admin_manage
  ON public.residents FOR ALL TO authenticated
  USING ((SELECT public.is_app_admin()))
  WITH CHECK ((SELECT public.is_app_admin()));
CREATE POLICY residents_read_own
  ON public.residents FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.app_user_profiles AS profile
    WHERE profile.user_id = (SELECT auth.uid())
      AND profile.role = 'resident'
      AND profile.resident_id = residents.id
  ));

CREATE POLICY document_requests_admin_manage
  ON public.document_requests FOR ALL TO authenticated
  USING ((SELECT public.is_app_admin()))
  WITH CHECK ((SELECT public.is_app_admin()));
CREATE POLICY document_requests_read_own
  ON public.document_requests FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.app_user_profiles AS profile
    WHERE profile.user_id = (SELECT auth.uid())
      AND profile.role = 'resident'
      AND profile.resident_id = document_requests.resident_id
  ));

CREATE POLICY officials_admin_manage
  ON public.officials FOR ALL TO authenticated
  USING ((SELECT public.is_app_admin()))
  WITH CHECK ((SELECT public.is_app_admin()));
CREATE POLICY officials_read_own
  ON public.officials FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.app_user_profiles AS profile
    WHERE profile.user_id = (SELECT auth.uid())
      AND profile.role = 'official'
      AND profile.official_id = officials.id
  ));

CREATE POLICY complaints_admin_manage
  ON public.complaints FOR ALL TO authenticated
  USING ((SELECT public.is_app_admin()))
  WITH CHECK ((SELECT public.is_app_admin()));
CREATE POLICY complaints_read_own
  ON public.complaints FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.app_user_profiles AS profile
    WHERE profile.user_id = (SELECT auth.uid())
      AND profile.role = 'resident'
      AND profile.resident_id = complaints.resident_id
  ));

-- Keep the existing dashboard summary operation in the database. Security
-- invoker behavior preserves table RLS, with an explicit admin gate as well.
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_summary()
RETURNS TABLE (
  total_residents BIGINT,
  pending_requests BIGINT,
  total_officials BIGINT,
  total_announcements BIGINT,
  total_complaints BIGINT,
  open_complaints BIGINT,
  resolved_complaints BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF NOT (SELECT public.is_app_admin()) THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT count(*) FROM public.residents),
    (SELECT count(*) FROM public.document_requests WHERE status ILIKE 'Pending'),
    (SELECT count(*) FROM public.officials),
    (SELECT count(*) FROM public.announcements),
    (SELECT count(*) FROM public.complaints),
    (SELECT count(*) FROM public.complaints WHERE status IN ('Submitted', 'Under Review', 'Validated')),
    (SELECT count(*) FROM public.complaints WHERE status = 'Resolved');
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.get_admin_dashboard_summary()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_summary() TO authenticated;

-- Admin inserts into SERIAL-backed resources need sequence permissions.
REVOKE ALL PRIVILEGES ON SEQUENCE
  public.residents_id_seq,
  public.document_requests_id_seq,
  public.officials_id_seq,
  public.announcements_id_seq,
  public.complaints_id_seq
  FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE
  public.residents_id_seq,
  public.document_requests_id_seq,
  public.officials_id_seq,
  public.announcements_id_seq,
  public.complaints_id_seq
  TO authenticated;

-- Keep legacy password hashes and Express-only migration records off the API.
REVOKE ALL PRIVILEGES ON TABLE public.users, public.schema_migrations
  FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON SEQUENCE public.users_id_seq
  FROM PUBLIC, anon, authenticated;
