-- Permanently remove one resident and resident-linked database records.
-- Execution is limited to the trusted deletion Edge Function.
CREATE OR REPLACE FUNCTION public.permanently_delete_resident(p_resident_id INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  complaint_ids INTEGER[];
  document_request_ids INTEGER[];
  household_ids BIGINT[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.residents WHERE id = p_resident_id) THEN
    RAISE EXCEPTION 'Resident was not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(array_agg(complaint.id), ARRAY[]::INTEGER[])
    INTO complaint_ids
  FROM public.complaints AS complaint
  WHERE complaint.resident_id = p_resident_id;

  SELECT COALESCE(array_agg(request.id), ARRAY[]::INTEGER[])
    INTO document_request_ids
  FROM public.document_requests AS request
  WHERE request.resident_id = p_resident_id;

  SELECT COALESCE(array_agg(DISTINCT household.id), ARRAY[]::BIGINT[])
    INTO household_ids
  FROM public.households AS household
  WHERE household.household_head_resident_id = p_resident_id
     OR EXISTS (
       SELECT 1 FROM public.household_members AS member
       WHERE member.household_id = household.id
         AND member.resident_id = p_resident_id
     );

  -- Remove status history whose parent requests are being deleted.
  DELETE FROM public.transaction_status_history AS history
  WHERE (history.service_type = 'complaint' AND history.record_id = ANY(complaint_ids))
     OR (history.service_type = 'document_request' AND history.record_id = ANY(document_request_ids));

  -- Clear references where this resident acted on another resident's records.
  -- Household audit snapshots can include the resident's personal details.
  DELETE FROM public.household_audit
  WHERE household_id = ANY(household_ids);
  UPDATE public.households
    SET household_head_resident_id = NULL
    WHERE household_head_resident_id = p_resident_id;
  DELETE FROM public.household_members WHERE resident_id = p_resident_id;
  DELETE FROM public.households AS household
  WHERE household.id = ANY(household_ids)
    AND NOT EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = household.id
    );

  -- These legacy tables use SET NULL rather than cascading deletion.
  DELETE FROM public.users WHERE resident_id = p_resident_id;
  DELETE FROM public.complaints WHERE resident_id = p_resident_id;
  DELETE FROM public.document_requests WHERE resident_id = p_resident_id;

  DELETE FROM public.residents WHERE id = p_resident_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Resident was not found.' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('resident_deleted', TRUE);
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.permanently_delete_resident(INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.permanently_delete_resident(INTEGER)
  TO service_role;
