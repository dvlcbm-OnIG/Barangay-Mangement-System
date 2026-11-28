-- Public resident registration is created by an auth.users trigger so each
-- Auth account and its resident/profile records succeed or fail together.
ALTER TABLE public.residents
  ADD COLUMN IF NOT EXISTS first_name TEXT,
  ADD COLUMN IF NOT EXISTS middle_name TEXT,
  ADD COLUMN IF NOT EXISTS last_name TEXT,
  ADD COLUMN IF NOT EXISTS suffix TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS barangay TEXT,
  ADD COLUMN IF NOT EXISTS city_municipality TEXT,
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'Verified',
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;

ALTER TABLE public.residents
  DROP CONSTRAINT IF EXISTS residents_account_status_check;
ALTER TABLE public.residents
  ADD CONSTRAINT residents_account_status_check
  CHECK (account_status IN ('Pending Verification', 'Verified', 'Rejected'));

CREATE UNIQUE INDEX IF NOT EXISTS residents_username_lower_key
  ON public.residents (lower(username))
  WHERE username IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS residents_email_lower_key
  ON public.residents (lower(email))
  WHERE email IS NOT NULL;

CREATE OR REPLACE FUNCTION public.is_resident_username_available(candidate_username TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT candidate_username ~* '^[a-z0-9._-]{3,32}$'
    AND NOT EXISTS (
      SELECT 1 FROM public.residents AS resident
      WHERE lower(resident.username) = lower(candidate_username)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.users AS old_user
      WHERE lower(btrim(old_user.username)) = lower(candidate_username)
    );
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.is_resident_username_available(TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_resident_username_available(TEXT)
  TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_resident_after_auth_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  signup_data JSONB := NEW.raw_user_meta_data;
  first_name_value TEXT := NULLIF(btrim(signup_data ->> 'first_name'), '');
  middle_name_value TEXT := NULLIF(btrim(signup_data ->> 'middle_name'), '');
  last_name_value TEXT := NULLIF(btrim(signup_data ->> 'last_name'), '');
  suffix_value TEXT := NULLIF(btrim(signup_data ->> 'suffix'), '');
  username_value TEXT := lower(NULLIF(btrim(signup_data ->> 'username'), ''));
  mobile_value TEXT := regexp_replace(COALESCE(signup_data ->> 'mobile_number', ''), '[[:space:]().-]', '', 'g');
  street_value TEXT := NULLIF(btrim(signup_data ->> 'house_street_purok'), '');
  barangay_value TEXT := NULLIF(btrim(signup_data ->> 'barangay'), '');
  city_value TEXT := NULLIF(btrim(signup_data ->> 'city_municipality'), '');
  resident_record_id INTEGER;
  resident_code TEXT;
BEGIN
  IF first_name_value IS NULL OR last_name_value IS NULL THEN
    RAISE EXCEPTION 'First name and last name are required.' USING ERRCODE = '22023';
  END IF;
  IF username_value IS NULL OR username_value !~ '^[a-z0-9._-]{3,32}$' THEN
    RAISE EXCEPTION 'Username must be 3–32 letters, numbers, periods, underscores, or hyphens.' USING ERRCODE = '22023';
  END IF;
  IF mobile_value !~ '^(09[0-9]{9}|\+639[0-9]{9}|639[0-9]{9})$' THEN
    RAISE EXCEPTION 'Enter a valid Philippine mobile number.' USING ERRCODE = '22023';
  END IF;
  IF street_value IS NULL OR barangay_value IS NULL OR city_value IS NULL THEN
    RAISE EXCEPTION 'Complete all address fields.' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(signup_data ->> 'terms_accepted', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Agree to the Terms and Conditions and Privacy Policy to register.' USING ERRCODE = '22023';
  END IF;
  IF NULLIF(signup_data ->> 'date_of_birth', '') IS NULL
     OR (signup_data ->> 'date_of_birth')::DATE > CURRENT_DATE THEN
    RAISE EXCEPTION 'Enter a valid date of birth.' USING ERRCODE = '22023';
  END IF;

  -- Also avoid collisions with accounts still present in the hidden legacy table.
  IF EXISTS (
    SELECT 1 FROM public.users AS old_user
    WHERE lower(btrim(old_user.username)) = username_value
  ) THEN
    RAISE EXCEPTION 'That username is already in use.' USING ERRCODE = '23505';
  END IF;

  resident_code := 'APP-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 12));
  INSERT INTO public.residents (
    resident_id, first_name, middle_name, last_name, suffix, full_name,
    birth_date, address, contact_number, email, username, barangay,
    city_municipality, account_status, terms_accepted_at
  ) VALUES (
    resident_code,
    first_name_value,
    middle_name_value,
    last_name_value,
    suffix_value,
    concat_ws(' ', first_name_value, middle_name_value, last_name_value, suffix_value),
    (signup_data ->> 'date_of_birth')::DATE,
    street_value,
    mobile_value,
    lower(NEW.email),
    username_value,
    barangay_value,
    city_value,
    'Pending Verification',
    now()
  ) RETURNING id INTO resident_record_id;

  INSERT INTO public.app_user_profiles (user_id, role, resident_id)
  VALUES (NEW.id, 'resident', resident_record_id);

  RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.create_resident_after_auth_signup()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS create_resident_after_auth_signup ON auth.users;
CREATE TRIGGER create_resident_after_auth_signup
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.create_resident_after_auth_signup();
