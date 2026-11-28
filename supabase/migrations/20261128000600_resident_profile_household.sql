-- Feature 6: private profile, household, verification and correction records.
ALTER TABLE public.residents
  ADD COLUMN IF NOT EXISTS profile_photo_path TEXT,
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'Not Submitted',
  ADD COLUMN IF NOT EXISTS verification_guidance TEXT,
  ADD COLUMN IF NOT EXISTS verification_remarks TEXT;
ALTER TABLE public.residents DROP CONSTRAINT IF EXISTS residents_verification_status_check;
ALTER TABLE public.residents ADD CONSTRAINT residents_verification_status_check
  CHECK (verification_status IN ('Not Submitted','Pending Review','Verified','Action Required','Rejected'));

CREATE TABLE IF NOT EXISTS public.households (
  id BIGSERIAL PRIMARY KEY, household_code TEXT UNIQUE,
  address TEXT NOT NULL, household_head_resident_id INTEGER REFERENCES public.residents(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.household_members (
  household_id BIGINT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  resident_id INTEGER NOT NULL REFERENCES public.residents(id) ON DELETE CASCADE,
  relationship_to_head TEXT NOT NULL, PRIMARY KEY (household_id,resident_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS household_members_one_household_per_resident_idx ON public.household_members(resident_id);
CREATE TABLE IF NOT EXISTS public.residency_submissions (
  id BIGSERIAL PRIMARY KEY, resident_id INTEGER NOT NULL REFERENCES public.residents(id) ON DELETE CASCADE,
  document_path TEXT NOT NULL, document_name TEXT NOT NULL, document_type TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(), status TEXT NOT NULL DEFAULT 'Pending Review'
    CHECK(status IN ('Pending Review','Verified','Action Required','Rejected')),
  resident_note TEXT, staff_remarks TEXT, reviewed_by UUID REFERENCES auth.users(id), reviewed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS public.profile_correction_requests (
  id BIGSERIAL PRIMARY KEY, resident_id INTEGER NOT NULL REFERENCES public.residents(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK(category IN ('profile','household')), requested_change TEXT NOT NULL,
  reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending Review'
    CHECK(status IN ('Pending Review','Completed','Rejected')),
  staff_remarks TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), reviewed_by UUID REFERENCES auth.users(id), reviewed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS public.verification_audit (
  id BIGSERIAL PRIMARY KEY, resident_id INTEGER NOT NULL REFERENCES public.residents(id) ON DELETE CASCADE,
  submission_id BIGINT REFERENCES public.residency_submissions(id) ON DELETE SET NULL,
  old_status TEXT, new_status TEXT NOT NULL, remarks TEXT,
  changed_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id), changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.household_audit (
  id BIGSERIAL PRIMARY KEY, household_id BIGINT, operation TEXT NOT NULL,
  changed_record JSONB NOT NULL, changed_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.is_barangay_staff()
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS (SELECT 1 FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role IN ('admin','staff'))
$$;
REVOKE ALL ON FUNCTION public.is_barangay_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_barangay_staff() TO authenticated;
CREATE OR REPLACE FUNCTION public.is_household_visible(target_household BIGINT)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS (SELECT 1 FROM public.household_members hm JOIN public.app_user_profiles p ON p.resident_id=hm.resident_id WHERE hm.household_id=target_household AND p.user_id=(SELECT auth.uid()) AND p.role='resident')
$$;
REVOKE ALL ON FUNCTION public.is_household_visible(BIGINT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_household_visible(BIGINT) TO authenticated;
CREATE OR REPLACE FUNCTION public.get_my_household_roster()
RETURNS TABLE (resident_id INTEGER, full_name TEXT, relationship_to_head TEXT, is_household_head BOOLEAN)
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT r.id,r.full_name,hm.relationship_to_head,(h.household_head_resident_id=r.id)
 FROM public.household_members own
 JOIN public.app_user_profiles p ON p.resident_id=own.resident_id AND p.user_id=(SELECT auth.uid()) AND p.role='resident'
 JOIN public.households h ON h.id=own.household_id
 JOIN public.household_members hm ON hm.household_id=h.id
 JOIN public.residents r ON r.id=hm.resident_id
 WHERE h.id=own.household_id
$$;
REVOKE ALL ON FUNCTION public.get_my_household_roster() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_household_roster() TO authenticated;

-- Narrow update RPC: residents can change contact/address/photo only. Legal name and DOB are staff reviewed.
CREATE OR REPLACE FUNCTION public.update_my_resident_profile(p_address TEXT,p_contact_number TEXT,p_profile_photo_path TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE rid INTEGER;
BEGIN
 SELECT resident_id INTO rid FROM public.app_user_profiles WHERE user_id=(SELECT auth.uid()) AND role='resident';
 IF rid IS NULL THEN RAISE EXCEPTION 'Resident account required' USING ERRCODE='42501'; END IF;
 IF length(btrim(p_address)) NOT BETWEEN 3 AND 300 OR regexp_replace(coalesce(p_contact_number,''),'[[:space:]().-]','','g') !~ '^(09[0-9]{9}|\+639[0-9]{9}|639[0-9]{9})$' THEN
  RAISE EXCEPTION 'Enter a complete address and valid Philippine mobile number.' USING ERRCODE='22023';
 END IF;
 UPDATE public.residents SET contact_number=regexp_replace(p_contact_number,'[[:space:]().-]','','g'), profile_photo_path=p_profile_photo_path WHERE id=rid;
END $$;
REVOKE ALL ON FUNCTION public.update_my_resident_profile(TEXT,TEXT,TEXT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_my_resident_profile(TEXT,TEXT,TEXT) TO authenticated;

ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.residency_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_correction_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.households,public.household_members,public.residency_submissions,public.profile_correction_requests,public.verification_audit,public.household_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.households,public.household_members,public.residency_submissions,public.profile_correction_requests,public.verification_audit,public.household_audit TO authenticated;
GRANT INSERT,UPDATE,DELETE ON public.households,public.household_members TO authenticated;
GRANT INSERT,UPDATE ON public.residency_submissions,public.profile_correction_requests TO authenticated;
GRANT USAGE,SELECT ON SEQUENCE public.residency_submissions_id_seq,public.profile_correction_requests_id_seq,public.verification_audit_id_seq,public.households_id_seq,public.household_audit_id_seq TO authenticated;
CREATE POLICY household_read_member ON public.households FOR SELECT TO authenticated USING ((SELECT public.is_household_visible(households.id)) OR (SELECT public.is_barangay_staff()));
CREATE POLICY household_members_read_member ON public.household_members FOR SELECT TO authenticated USING ((SELECT public.is_household_visible(household_members.household_id)) OR (SELECT public.is_barangay_staff()));
CREATE POLICY residency_read_own_or_staff ON public.residency_submissions FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role='resident' AND p.resident_id=residency_submissions.resident_id) OR (SELECT public.is_barangay_staff()));
CREATE POLICY residency_insert_own ON public.residency_submissions FOR INSERT TO authenticated WITH CHECK (status='Pending Review' AND EXISTS(SELECT 1 FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role='resident' AND p.resident_id=residency_submissions.resident_id));
CREATE POLICY residency_staff_update ON public.residency_submissions FOR UPDATE TO authenticated USING ((SELECT public.is_barangay_staff())) WITH CHECK ((SELECT public.is_barangay_staff()));
CREATE POLICY corrections_read_own_or_staff ON public.profile_correction_requests FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role='resident' AND p.resident_id=profile_correction_requests.resident_id) OR (SELECT public.is_barangay_staff()));
CREATE POLICY corrections_insert_own ON public.profile_correction_requests FOR INSERT TO authenticated WITH CHECK (status='Pending Review' AND EXISTS(SELECT 1 FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role='resident' AND p.resident_id=profile_correction_requests.resident_id));
CREATE POLICY corrections_staff_update ON public.profile_correction_requests FOR UPDATE TO authenticated USING ((SELECT public.is_barangay_staff())) WITH CHECK ((SELECT public.is_barangay_staff()));
CREATE POLICY audit_read_own_or_staff ON public.verification_audit FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role='resident' AND p.resident_id=verification_audit.resident_id) OR (SELECT public.is_barangay_staff()));
CREATE POLICY audit_staff_write ON public.verification_audit FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_barangay_staff()) AND changed_by=(SELECT auth.uid()));
CREATE POLICY household_audit_staff_read ON public.household_audit FOR SELECT TO authenticated USING ((SELECT public.is_barangay_staff()));
CREATE POLICY household_staff_write ON public.households FOR ALL TO authenticated USING ((SELECT public.is_barangay_staff())) WITH CHECK ((SELECT public.is_barangay_staff()));
CREATE POLICY household_members_staff_write ON public.household_members FOR ALL TO authenticated USING ((SELECT public.is_barangay_staff())) WITH CHECK ((SELECT public.is_barangay_staff()));
CREATE POLICY residents_staff_update ON public.residents FOR UPDATE TO authenticated USING ((SELECT public.is_barangay_staff())) WITH CHECK ((SELECT public.is_barangay_staff()));
CREATE POLICY residents_staff_read ON public.residents FOR SELECT TO authenticated USING ((SELECT public.is_barangay_staff()));

CREATE OR REPLACE FUNCTION public.log_household_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE household_key BIGINT; record_value JSONB;
BEGIN
 record_value := CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 household_key := COALESCE((record_value ->> 'household_id')::BIGINT,(record_value ->> 'id')::BIGINT);
 INSERT INTO public.household_audit(household_id,operation,changed_record,changed_by)
 VALUES(household_key,TG_OP,record_value,(SELECT auth.uid()));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.log_household_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER households_audit AFTER INSERT OR UPDATE OR DELETE ON public.households FOR EACH ROW EXECUTE FUNCTION public.log_household_change();
CREATE TRIGGER household_members_audit AFTER INSERT OR UPDATE OR DELETE ON public.household_members FOR EACH ROW EXECUTE FUNCTION public.log_household_change();

CREATE OR REPLACE FUNCTION public.log_residency_status_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
  INSERT INTO public.verification_audit(resident_id,old_status,new_status,remarks,changed_by)
  VALUES(NEW.id,OLD.verification_status,NEW.verification_status,NEW.verification_remarks,(SELECT auth.uid()));
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.log_residency_status_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER residents_verification_audit AFTER UPDATE OF verification_status ON public.residents
 FOR EACH ROW EXECUTE FUNCTION public.log_residency_status_change();

CREATE OR REPLACE FUNCTION public.sync_auth_email_to_resident()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF NEW.email IS DISTINCT FROM OLD.email THEN
  UPDATE public.residents r SET email=lower(NEW.email)
  FROM public.app_user_profiles p WHERE p.user_id=NEW.id AND p.role='resident' AND p.resident_id=r.id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_auth_email_to_resident() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sync_auth_email_to_resident AFTER UPDATE OF email ON auth.users
 FOR EACH ROW EXECUTE FUNCTION public.sync_auth_email_to_resident();

-- Private evidence bucket; object names begin with the linked resident id.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('residency-evidence','residency-evidence',false,10485760,ARRAY['application/pdf','image/jpeg','image/png'])
 ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=10485760,allowed_mime_types=ARRAY['application/pdf','image/jpeg','image/png'];
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('profile-photos','profile-photos',false,3145728,ARRAY['image/jpeg','image/png'])
 ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=3145728,allowed_mime_types=ARRAY['image/jpeg','image/png'];
CREATE POLICY residency_evidence_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='residency-evidence' AND ((SELECT public.is_barangay_staff()) OR (storage.foldername(name))[1]=(SELECT p.resident_id::text FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role='resident')));
CREATE POLICY residency_evidence_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='residency-evidence' AND (storage.foldername(name))[1]=(SELECT p.resident_id::text FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role='resident'));
CREATE POLICY profile_photo_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='profile-photos' AND ((SELECT public.is_barangay_staff()) OR (storage.foldername(name))[1]=(SELECT p.resident_id::text FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role='resident')));
CREATE POLICY profile_photo_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='profile-photos' AND (storage.foldername(name))[1]=(SELECT p.resident_id::text FROM public.app_user_profiles p WHERE p.user_id=(SELECT auth.uid()) AND p.role='resident'));
