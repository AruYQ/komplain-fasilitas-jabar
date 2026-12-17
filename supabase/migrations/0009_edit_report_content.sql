-- Allow the application server to update the text of an owner's new report.
-- Existing table policies and moderation operations are unchanged.
BEGIN;

CREATE OR REPLACE FUNCTION public.kfj_edit_report_content(
  p_secret text,
  p_report_id uuid,
  p_author_id uuid,
  p_expected_updated_at timestamptz,
  p_title text,
  p_body text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS '
DECLARE
  v_report public.reports%ROWTYPE;
BEGIN
  -- The bridge serves custom sessions as well as Supabase sessions.
  IF auth.role() IS DISTINCT FROM ''service_role'' THEN
    IF NOT coalesce(private.is_bridge_authorized(p_secret), false) THEN
      RAISE insufficient_privilege USING MESSAGE = ''Unauthorized'';
    END IF;
  END IF;

  IF p_title IS NULL OR char_length(p_title) NOT BETWEEN 8 AND 160
    OR p_body IS NULL OR char_length(p_body) NOT BETWEEN 15 AND 4000
    OR p_expected_updated_at IS NULL THEN
    RAISE invalid_parameter_value USING MESSAGE = ''Invalid report content'';
  END IF;

  SELECT r.* INTO v_report
  FROM public.reports AS r
  WHERE r.id = p_report_id AND r.author_id = p_author_id AND r.status <> ''disembunyikan''
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE no_data_found USING MESSAGE = ''Report not found'';
  END IF;

  IF v_report.is_seed OR v_report.status <> ''baru''
    OR v_report.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE serialization_failure USING MESSAGE = ''Report has changed or cannot be edited'';
  END IF;

  UPDATE public.reports
  SET title = p_title,
      body = p_body,
      updated_at = greatest(clock_timestamp(), v_report.updated_at + interval ''1 microsecond'')
  WHERE id = v_report.id
  RETURNING * INTO v_report;

  RETURN jsonb_build_object(
    ''title'', v_report.title,
    ''body'', v_report.body,
    ''updatedAt'', v_report.updated_at
  );
END;
';

REVOKE ALL ON FUNCTION public.kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
-- The bridge uses the anon role and verifies its server credential inside the function.
GRANT EXECUTE ON FUNCTION public.kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text)
  TO anon, service_role;

COMMIT;
