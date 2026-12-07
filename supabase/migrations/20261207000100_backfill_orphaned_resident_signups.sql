-- Link complete public signup accounts that were created before the client
-- sent the registration_source marker expected by the production auth trigger.
WITH candidates AS (
  SELECT
    u.id AS user_id,
    lower(u.email) AS email,
    NULLIF(btrim(u.raw_user_meta_data ->> 'first_name'), '') AS first_name,
    NULLIF(btrim(u.raw_user_meta_data ->> 'middle_name'), '') AS middle_name,
    NULLIF(btrim(u.raw_user_meta_data ->> 'last_name'), '') AS last_name,
    NULLIF(btrim(u.raw_user_meta_data ->> 'suffix'), '') AS suffix,
    lower(NULLIF(btrim(u.raw_user_meta_data ->> 'username'), '')) AS username,
    regexp_replace(COALESCE(u.raw_user_meta_data ->> 'mobile_number', ''), '[[:space:]().-]', '', 'g') AS mobile,
    NULLIF(btrim(u.raw_user_meta_data ->> 'house_street_purok'), '') AS street,
    NULLIF(btrim(u.raw_user_meta_data ->> 'barangay'), '') AS barangay,
    NULLIF(btrim(u.raw_user_meta_data ->> 'city_municipality'), '') AS city,
    CASE WHEN pg_input_is_valid(u.raw_user_meta_data ->> 'date_of_birth', 'date')
      THEN (u.raw_user_meta_data ->> 'date_of_birth')::date END AS birth_date
  FROM auth.users AS u
  LEFT JOIN public.app_user_profiles AS p ON p.user_id = u.id
  WHERE p.user_id IS NULL
    AND NULLIF(btrim(u.raw_user_meta_data ->> 'first_name'), '') IS NOT NULL
    AND NULLIF(btrim(u.raw_user_meta_data ->> 'last_name'), '') IS NOT NULL
    AND lower(COALESCE(u.raw_user_meta_data ->> 'username', '')) ~ '^[a-z0-9._-]{3,32}$'
    AND regexp_replace(COALESCE(u.raw_user_meta_data ->> 'mobile_number', ''), '[[:space:]().-]', '', 'g') ~ '^(09[0-9]{9}|\+639[0-9]{9}|639[0-9]{9})$'
    AND NULLIF(btrim(u.raw_user_meta_data ->> 'house_street_purok'), '') IS NOT NULL
    AND NULLIF(btrim(u.raw_user_meta_data ->> 'barangay'), '') IS NOT NULL
    AND NULLIF(btrim(u.raw_user_meta_data ->> 'city_municipality'), '') IS NOT NULL
    AND u.raw_user_meta_data ->> 'terms_accepted' = 'true'
    AND u.raw_user_meta_data ->> 'date_of_birth' ~ '^\d{4}-\d{2}-\d{2}$'
    AND (u.raw_user_meta_data ->> 'date_of_birth')::date <= CURRENT_DATE
    AND NOT EXISTS (SELECT 1 FROM public.residents r WHERE lower(r.username) = lower(u.raw_user_meta_data ->> 'username'))
    AND NOT EXISTS (SELECT 1 FROM public.residents r WHERE lower(r.email) = lower(u.email))
), inserted AS (
  INSERT INTO public.residents (
    resident_id, first_name, middle_name, last_name, suffix, full_name,
    birth_date, address, contact_number, email, username, barangay,
    city_municipality, account_status, terms_accepted_at
  )
  SELECT
    'APP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
    c.first_name, c.middle_name, c.last_name, c.suffix,
    concat_ws(' ', c.first_name, c.middle_name, c.last_name, c.suffix),
    c.birth_date, c.street, c.mobile, c.email, c.username, c.barangay,
    c.city, 'Pending Verification', now()
  FROM candidates c
  RETURNING id, email
)
INSERT INTO public.app_user_profiles (user_id, role, resident_id)
SELECT c.user_id, 'resident', i.id
FROM candidates c
JOIN inserted i ON i.email = c.email
ON CONFLICT (user_id) DO NOTHING;
