-- 0006_notifications_and_rate_limits.sql
-- Adds anti-spam civic notifications (likes/upvotes, comments, replies with cooldowns & caps)
-- and distributed Postgres rate-limit buckets to protect Vercel serverless lambdas against DDoS/spam bursts.

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_name text NOT NULL CHECK (char_length(actor_name) BETWEEN 1 AND 80),
  actor_username text NOT NULL CHECK (char_length(actor_username) BETWEEN 1 AND 40),
  type text NOT NULL CHECK (type IN ('report_upvote', 'report_comment', 'comment_reply')),
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  report_title text NOT NULL CHECK (char_length(report_title) BETWEEN 1 AND 180),
  comment_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  message_preview text CHECK (message_preview IS NULL OR char_length(message_preview) <= 180),
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
  ON public.notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
  ON public.notifications (recipient_id, is_read)
  WHERE is_read = false;

CREATE INDEX IF NOT EXISTS idx_notifications_cooldown
  ON public.notifications (recipient_id, actor_id, type, report_id, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_owner_select" ON public.notifications;
CREATE POLICY "notifications_owner_select"
  ON public.notifications FOR SELECT TO authenticated
  USING (auth.uid() = recipient_id);

DROP POLICY IF EXISTS "notifications_owner_update" ON public.notifications;
CREATE POLICY "notifications_owner_update"
  ON public.notifications FOR UPDATE TO authenticated
  USING (auth.uid() = recipient_id)
  WITH CHECK (auth.uid() = recipient_id);

CREATE TABLE IF NOT EXISTS private.api_rate_limits (
  bucket_key text PRIMARY KEY,
  hit_count integer NOT NULL DEFAULT 1,
  window_started_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_window
  ON private.api_rate_limits (window_started_at);

CREATE OR REPLACE FUNCTION public.kfj_create_notification(
  p_secret text,
  p_recipient_id uuid,
  p_actor_id uuid,
  p_actor_name text,
  p_actor_username text,
  p_type text,
  p_report_id uuid,
  p_report_title text,
  p_comment_id uuid DEFAULT NULL,
  p_preview text DEFAULT NULL,
  p_cooldown_seconds integer DEFAULT 60,
  p_max_per_hour integer DEFAULT 25,
  p_max_per_user integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
DECLARE
  v_now timestamptz := now();
  v_hourly_count integer := 0;
  v_id uuid;
BEGIN
  IF NOT private.is_bridge_authorized(p_secret) THEN
    RAISE EXCEPTION ''Unauthorized'';
  END IF;

  IF p_recipient_id IS NULL OR p_actor_id IS NULL OR p_recipient_id = p_actor_id THEN
    RETURN jsonb_build_object(''created'', false, ''reason'', ''self_or_missing'');
  END IF;

  IF p_type NOT IN (''report_upvote'', ''report_comment'', ''comment_reply'') THEN
    RAISE EXCEPTION ''Tipe notifikasi tidak valid.'';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.notifications n
    WHERE n.recipient_id = p_recipient_id
      AND n.actor_id = p_actor_id
      AND n.type = p_type
      AND n.report_id = p_report_id
      AND n.created_at >= v_now - make_interval(secs => greatest(p_cooldown_seconds, 1))
  ) THEN
    RETURN jsonb_build_object(''created'', false, ''reason'', ''cooldown_active'');
  END IF;

  SELECT COUNT(*)::integer INTO v_hourly_count
  FROM public.notifications n
  WHERE n.recipient_id = p_recipient_id
    AND n.created_at >= v_now - interval ''1 hour'';

  IF v_hourly_count >= greatest(p_max_per_hour, 1) THEN
    RETURN jsonb_build_object(''created'', false, ''reason'', ''recipient_hourly_cap'');
  END IF;

  INSERT INTO public.notifications (
    recipient_id,
    actor_id,
    actor_name,
    actor_username,
    type,
    report_id,
    report_title,
    comment_id,
    message_preview
  ) VALUES (
    p_recipient_id,
    p_actor_id,
    left(coalesce(nullif(trim(p_actor_name), ''''), ''Warga Jabar''), 80),
    left(coalesce(nullif(trim(p_actor_username), ''''), ''warga''), 40),
    p_type,
    p_report_id,
    left(coalesce(nullif(trim(p_report_title), ''''), ''Laporan Fasilitas''), 180),
    p_comment_id,
    CASE WHEN p_preview IS NULL THEN NULL ELSE left(trim(p_preview), 180) END
  )
  RETURNING id INTO v_id;

  DELETE FROM public.notifications
  WHERE id IN (
    SELECT id
    FROM public.notifications
    WHERE recipient_id = p_recipient_id
    ORDER BY created_at DESC
    OFFSET greatest(p_max_per_user, 10)
  );

  RETURN jsonb_build_object(''created'', true, ''id'', v_id);
END;
';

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

CREATE OR REPLACE FUNCTION public.kfj_mark_notifications_read(
  p_secret text,
  p_recipient_id uuid,
  p_notification_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
DECLARE
  v_updated integer := 0;
  v_unread integer := 0;
BEGIN
  IF NOT private.is_bridge_authorized(p_secret) THEN
    RAISE EXCEPTION ''Unauthorized'';
  END IF;

  IF p_notification_id IS NULL THEN
    UPDATE public.notifications
    SET is_read = true, read_at = now()
    WHERE recipient_id = p_recipient_id AND is_read = false;
  ELSE
    UPDATE public.notifications
    SET is_read = true, read_at = now()
    WHERE id = p_notification_id AND recipient_id = p_recipient_id AND is_read = false;
  END IF;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  SELECT COUNT(*)::integer INTO v_unread
  FROM public.notifications
  WHERE recipient_id = p_recipient_id AND is_read = false;

  RETURN jsonb_build_object(''updatedCount'', v_updated, ''unreadCount'', v_unread);
END;
';

CREATE OR REPLACE FUNCTION public.kfj_consume_rate_limit(
  p_secret text,
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
DECLARE
  v_now timestamptz := now();
  v_window interval := make_interval(secs => greatest(p_window_seconds, 1));
  v_count integer;
  v_window_start timestamptz;
  v_allowed boolean;
  v_retry integer;
BEGIN
  IF NOT private.is_bridge_authorized(p_secret) THEN
    RAISE EXCEPTION ''Unauthorized'';
  END IF;

  INSERT INTO private.api_rate_limits (bucket_key, hit_count, window_started_at)
  VALUES (left(p_key, 180), 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    hit_count = CASE
      WHEN private.api_rate_limits.window_started_at <= v_now - v_window THEN 1
      ELSE least(private.api_rate_limits.hit_count + 1, p_limit + 1000)
    END,
    window_started_at = CASE
      WHEN private.api_rate_limits.window_started_at <= v_now - v_window THEN v_now
      ELSE private.api_rate_limits.window_started_at
    END
  RETURNING hit_count, window_started_at INTO v_count, v_window_start;

  IF random() < 0.02 THEN
    DELETE FROM private.api_rate_limits
    WHERE window_started_at < v_now - interval ''2 hours'';
  END IF;

  v_allowed := v_count <= greatest(p_limit, 1);
  v_retry := greatest(
    1,
    ceil(EXTRACT(EPOCH FROM ((v_window_start + v_window) - v_now)))::integer
  );

  RETURN jsonb_build_object(
    ''allowed'', v_allowed,
    ''count'', v_count,
    ''remaining'', greatest(0, p_limit - v_count),
    ''retryAfterSeconds'', v_retry
  );
END;
';
