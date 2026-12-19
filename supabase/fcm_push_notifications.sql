-- ============================================================================
-- Holy Garden EMIS — Real-Time Android Push Notifications (FCM)
-- Creates device_tokens table and RLS policies for Firebase Cloud Messaging.
-- Run this in Supabase SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.device_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'parent',
    token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL DEFAULT 'android',
    student_ids JSONB DEFAULT '[]'::jsonb,
    student_classes JSONB DEFAULT '[]'::jsonb,
    teacher_classes JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_tokens_user_id ON public.device_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_device_tokens_role ON public.device_tokens(role);

ALTER TABLE public.device_tokens ENABLE ROW LEVEL SECURITY;

-- Server-side trigger ensures device_tokens targeting metadata (role, student_ids, student_classes, teacher_classes)
-- is ALWAYS derived from the authoritative profiles/students tables so users cannot spoof another role or student's pushes.
CREATE OR REPLACE FUNCTION public.enforce_device_token_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prof RECORD;
    v_sids JSONB := '[]'::jsonb;
    v_sclasses JSONB := '[]'::jsonb;
    v_tclasses JSONB := '[]'::jsonb;
BEGIN
    SELECT role, assigned_classes INTO v_prof
    FROM public.profiles
    WHERE id = NEW.user_id;

    IF FOUND THEN
        NEW.role := lower(coalesce(v_prof.role, 'parent'));
        IF NEW.role = 'parent' THEN
            IF jsonb_typeof(v_prof.assigned_classes) = 'array' THEN
                v_sids := v_prof.assigned_classes;
            ELSIF jsonb_typeof(v_prof.assigned_classes) = 'object' AND (v_prof.assigned_classes ? 'studentIds') THEN
                v_sids := coalesce(v_prof.assigned_classes->'studentIds', '[]'::jsonb);
            END IF;
            SELECT coalesce(jsonb_agg(DISTINCT s.class), '[]'::jsonb)
              INTO v_sclasses
            FROM public.students s
            WHERE s.id::text IN (SELECT jsonb_array_elements_text(v_sids));
            NEW.student_ids := v_sids;
            NEW.student_classes := v_sclasses;
            NEW.teacher_classes := '[]'::jsonb;
        ELSIF NEW.role = 'teacher' THEN
            IF jsonb_typeof(v_prof.assigned_classes) = 'array' THEN
                v_tclasses := v_prof.assigned_classes;
            END IF;
            NEW.teacher_classes := v_tclasses;
            NEW.student_ids := '[]'::jsonb;
            NEW.student_classes := '[]'::jsonb;
        ELSE
            NEW.student_ids := '[]'::jsonb;
            NEW.student_classes := '[]'::jsonb;
            NEW.teacher_classes := '[]'::jsonb;
        END IF;
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_device_token_metadata ON public.device_tokens;
CREATE TRIGGER trg_enforce_device_token_metadata
BEFORE INSERT OR UPDATE ON public.device_tokens
FOR EACH ROW EXECUTE FUNCTION public.enforce_device_token_metadata();

DROP POLICY IF EXISTS "Users manage own device tokens" ON public.device_tokens;
CREATE POLICY "Users manage own device tokens"
ON public.device_tokens
FOR ALL
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (
    user_id = auth.uid()
    AND lower(coalesce(role, '')) = lower(coalesce(public.get_auth_role(), ''))
);

DROP POLICY IF EXISTS "Admins read all device tokens" ON public.device_tokens;
CREATE POLICY "Admins read all device tokens"
ON public.device_tokens
FOR SELECT
TO authenticated
USING (public.is_admin());

-- Safe SECURITY DEFINER RPC for shared Android devices: reassigns an existing UNIQUE FCM token
-- to auth.uid() without triggering RLS 42501 if the previous user logged out offline.
CREATE OR REPLACE FUNCTION public.register_device_token(
    p_token TEXT,
    p_platform TEXT DEFAULT 'android'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Login required';
    END IF;
    IF coalesce(trim(p_token), '') = '' THEN
        RAISE EXCEPTION 'Device token is required';
    END IF;

    INSERT INTO public.device_tokens (user_id, role, token, platform)
    VALUES (auth.uid(), coalesce(public.get_auth_role(), 'parent'), trim(p_token), coalesce(nullif(trim(p_platform), ''), 'android'))
    ON CONFLICT (token) DO UPDATE
    SET user_id = auth.uid(),
        role = coalesce(public.get_auth_role(), 'parent'),
        platform = EXCLUDED.platform,
        updated_at = now();
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_device_token(TEXT, TEXT) TO authenticated;
