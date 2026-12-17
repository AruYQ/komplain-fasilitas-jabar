-- 0010_region_follow_notifications.sql
-- In-app notifications when a new report is posted in a region the citizen
-- follows ("pinned" regions, mirrored from the client preference).
-- Apply in the Supabase SQL Editor before/with the release that ships this code;
-- the app tolerates this migration being absent (posts still succeed, region
-- notifications simply do not fire yet).
BEGIN;

-- 1. New notification type + region context columns
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS region_slug text,
  ADD COLUMN IF NOT EXISTS region_display_name text;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('report_upvote', 'report_comment', 'comment_reply', 'region_new_report'));

-- Hard de-duplication: one region notification per recipient per report.
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_region_dedupe
  ON public.notifications (recipient_id, report_id)
  WHERE type = 'region_new_report';

-- 2. Followed regions per citizen
CREATE TABLE IF NOT EXISTS public.region_follows (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  region_slug text NOT NULL REFERENCES public.regions(slug) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, region_slug)
);

CREATE INDEX IF NOT EXISTS idx_region_follows_region
  ON public.region_follows (region_slug);

ALTER TABLE public.region_follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "region_follows_owner_select" ON public.region_follows;
CREATE POLICY "region_follows_owner_select"
  ON public.region_follows FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "region_follows_owner_insert" ON public.region_follows;
CREATE POLICY "region_follows_owner_insert"
  ON public.region_follows FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "region_follows_owner_delete" ON public.region_follows;
CREATE POLICY "region_follows_owner_delete"
  ON public.region_follows FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 3. Replace a citizen's followed regions (bridge-authorized)
CREATE OR REPLACE FUNCTION public.kfj_set_region_follows(
  p_secret text,
  p_user_id uuid,
  p_region_slugs text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
DECLARE
  v_saved text[];
BEGIN
  IF auth.role() IS DISTINCT FROM ''service_role'' THEN
    IF NOT coalesce(private.is_bridge_authorized(p_secret), false) THEN
      RAISE insufficient_privilege USING MESSAGE = ''Unauthorized'';
    END IF;
  END IF;

  DELETE FROM public.region_follows WHERE user_id = p_user_id;

  INSERT INTO public.region_follows (user_id, region_slug)
  SELECT p_user_id, r.slug
  FROM public.regions r
  WHERE r.slug = ANY (coalesce(p_region_slugs, ARRAY[]::text[]))
  ON CONFLICT DO NOTHING;

  SELECT coalesce(array_agg(region_slug ORDER BY region_slug), ARRAY[]::text[])
    INTO v_saved
  FROM public.region_follows
  WHERE user_id = p_user_id;

  RETURN to_jsonb(v_saved);
END;
';

CREATE OR REPLACE FUNCTION public.kfj_get_region_follows(
  p_secret text,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
DECLARE
  v_slugs text[];
BEGIN
  IF auth.role() IS DISTINCT FROM ''service_role'' THEN
    IF NOT coalesce(private.is_bridge_authorized(p_secret), false) THEN
      RAISE insufficient_privilege USING MESSAGE = ''Unauthorized'';
    END IF;
  END IF;

  SELECT coalesce(array_agg(region_slug ORDER BY region_slug), ARRAY[]::text[])
    INTO v_slugs
  FROM public.region_follows
  WHERE user_id = p_user_id;

  RETURN to_jsonb(v_slugs);
END;
';

-- 4. Notify every follower of the report region except the author.
--    Hourly cap + stored cap mirror kfj_create_notification; the unique
--    index above makes retries/duplicates impossible.
CREATE OR REPLACE FUNCTION public.kfj_notify_region_followers(
  p_secret text,
  p_report_id uuid,
  p_actor_id uuid,
  p_actor_name text,
  p_actor_username text,
  p_report_title text,
  p_region_slug text,
  p_region_display_name text,
  p_max_per_hour integer DEFAULT 25,
  p_max_per_user integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
DECLARE
  v_created integer := 0;
  v_recipient uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM ''service_role'' THEN
    IF NOT coalesce(private.is_bridge_authorized(p_secret), false) THEN
      RAISE insufficient_privilege USING MESSAGE = ''Unauthorized'';
    END IF;
  END IF;

  FOR v_recipient IN
    SELECT f.user_id
    FROM public.region_follows f
    WHERE f.region_slug = p_region_slug
      AND f.user_id <> p_actor_id
  LOOP
    IF (
      SELECT COUNT(*)
      FROM public.notifications n
      WHERE n.recipient_id = v_recipient
        AND n.created_at >= now() - interval ''1 hour''
    ) >= greatest(p_max_per_hour, 1) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.notifications (
      recipient_id, actor_id, actor_name, actor_username, type,
      report_id, report_title, region_slug, region_display_name
    ) VALUES (
      v_recipient,
      p_actor_id,
      left(coalesce(nullif(trim(p_actor_name), ''''), ''Warga Jabar''), 80),
      left(coalesce(nullif(trim(p_actor_username), ''''), ''warga''), 40),
      ''region_new_report'',
      p_report_id,
      left(coalesce(nullif(trim(p_report_title), ''''), ''Laporan Fasilitas''), 180),
      p_region_slug,
      left(coalesce(nullif(trim(p_region_display_name), ''''), p_region_slug), 80)
    )
    ON CONFLICT (recipient_id, report_id) WHERE type = ''region_new_report''
    DO NOTHING;

    IF FOUND THEN
      v_created := v_created + 1;
    END IF;

    DELETE FROM public.notifications
    WHERE id IN (
      SELECT id
      FROM public.notifications
      WHERE recipient_id = v_recipient
      ORDER BY created_at DESC
      OFFSET greatest(p_max_per_user, 10)
    );
  END LOOP;

  RETURN jsonb_build_object(''created'', v_created);
END;
';

-- 5. List notifications with region context
CREATE OR REPLACE FUNCTION public.kfj_list_notifications(
  p_secret text,
  p_recipient_id uuid,
  p_limit integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
DECLARE
  v_unread integer := 0;
  v_items jsonb := ''[]''::jsonb;
BEGIN
  IF NOT private.is_bridge_authorized(p_secret) THEN
    RAISE EXCEPTION ''Unauthorized'';
  END IF;

  SELECT COUNT(*)::integer INTO v_unread
  FROM public.notifications
  WHERE recipient_id = p_recipient_id
    AND is_read = false;

  SELECT coalesce(jsonb_agg(row_json), ''[]''::jsonb) INTO v_items
  FROM (
    SELECT jsonb_build_object(
      ''id'', n.id,
      ''type'', n.type,
      ''actorId'', n.actor_id,
      ''actorName'', n.actor_name,
      ''actorUsername'', n.actor_username,
      ''reportId'', n.report_id,
      ''reportTitle'', n.report_title,
      ''commentId'', n.comment_id,
      ''messagePreview'', n.message_preview,
      ''regionSlug'', n.region_slug,
      ''regionDisplayName'', n.region_display_name,
      ''isRead'', n.is_read,
      ''readAt'', n.read_at,
      ''createdAt'', n.created_at
    ) AS row_json
    FROM public.notifications n
    WHERE n.recipient_id = p_recipient_id
    ORDER BY n.created_at DESC
    LIMIT least(greatest(coalesce(p_limit, 25), 1), 50)
  ) sub;

  RETURN jsonb_build_object(''unreadCount'', v_unread, ''items'', v_items);
END;
';

REVOKE ALL ON FUNCTION public.kfj_set_region_follows(text, uuid, text[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.kfj_set_region_follows(text, uuid, text[])
  TO anon, service_role;
REVOKE ALL ON FUNCTION public.kfj_get_region_follows(text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.kfj_get_region_follows(text, uuid)
  TO anon, service_role;
REVOKE ALL ON FUNCTION public.kfj_notify_region_followers(text, uuid, uuid, text, text, text, text, text, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.kfj_notify_region_followers(text, uuid, uuid, text, text, text, text, text, integer, integer)
  TO anon, service_role;

COMMIT;
