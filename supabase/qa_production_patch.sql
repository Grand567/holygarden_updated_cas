-- =============================================================================
-- HOLY GARDEN EMIS — ONE-CLICK PRODUCTION SECURITY & BACKWARD-COMPATIBILITY PATCH
-- Strictly additive & idempotent. Safe to run on live production databases
-- whether public.students(id) is UUID or legacy TEXT.
-- Zero destructive operations (no DROP TABLE, DROP COLUMN, TRUNCATE, or DELETE).
-- =============================================================================

-- 1. Enum compatibility (supports both legacy REVENUE and INCOME)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'account_type_enum') THEN
    EXECUTE 'ALTER TYPE account_type_enum ADD VALUE IF NOT EXISTS ''INCOME''';
    EXECUTE 'ALTER TYPE account_type_enum ADD VALUE IF NOT EXISTS ''REVENUE''';
  END IF;
END $$;

-- 2. Non-recursive SECURITY DEFINER helpers (UUID & legacy TEXT student_id safe)
CREATE OR REPLACE FUNCTION public.get_auth_role()
RETURNS TEXT AS $$
  SELECT lower(coalesce(role, '')) FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND lower(coalesce(role, '')) = 'admin');
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.parent_student_ids()
RETURNS SETOF TEXT AS $$
  SELECT jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(assigned_classes) = 'array' THEN assigned_classes
      WHEN jsonb_typeof(assigned_classes) = 'object' AND (assigned_classes ? 'studentIds') THEN coalesce(assigned_classes->'studentIds', '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  )
  FROM public.profiles
  WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_parent_of(p_student_id TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.parent_student_ids() sid
    WHERE sid = p_student_id
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.parent_has_class(p_class TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id::text IN (SELECT public.parent_student_ids())
      AND lower(regexp_replace(coalesce(s.class, ''), '[^a-zA-Z0-9]', '', 'g'))
        = lower(regexp_replace(coalesce(p_class, ''), '[^a-zA-Z0-9]', '', 'g'))
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.profile_privileged_fields_unchanged(
  p_id UUID,
  p_role TEXT,
  p_assigned JSONB,
  p_can_view_portal BOOLEAN,
  p_can_view_marks BOOLEAN,
  p_is_deleted BOOLEAN
)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_id
      AND p.id = auth.uid()
      AND p.role IS NOT DISTINCT FROM p_role
      AND p.assigned_classes IS NOT DISTINCT FROM p_assigned
      AND p.can_view_portal IS NOT DISTINCT FROM p_can_view_portal
      AND p.can_view_marks IS NOT DISTINCT FROM p_can_view_marks
      AND p.is_deleted IS NOT DISTINCT FROM p_is_deleted
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- 3. Prevent self-privilege escalation on public.profiles (QA-01 / QA-02)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin can read all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Profiles read policy" ON public.profiles;
CREATE POLICY "Profiles read policy" ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.get_auth_role() IN ('admin', 'accountant', 'teacher', 'cashier'));

DROP POLICY IF EXISTS "Profiles update policy" ON public.profiles;
CREATE POLICY "Profiles update policy" ON public.profiles FOR UPDATE TO authenticated
USING (id = auth.uid() OR public.is_admin())
WITH CHECK (
  public.is_admin()
  OR public.profile_privileged_fields_unchanged(
    id, role, assigned_classes, can_view_portal, can_view_marks, is_deleted
  )
);

-- 4. Create missing portfolio tables dynamically matching public.students(id) type (QA-06 / QA-28)
DO $$
DECLARE v_stu_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_stu_type
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'students' AND a.attname = 'id' AND NOT a.attisdropped;
  v_stu_type := coalesce(v_stu_type, 'text');

  EXECUTE format($f$
    CREATE TABLE IF NOT EXISTS public.portfolios (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id %s UNIQUE REFERENCES public.students(id) ON DELETE CASCADE,
      portfolio_id TEXT,
      admission_date TEXT,
      special_needs TEXT,
      inclusivity_flags JSONB DEFAULT '{}'::jsonb,
      health_logs JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS public.portfolio_artifacts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id %s NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
      class TEXT,
      theme TEXT,
      type TEXT,
      date TEXT,
      rating INTEGER,
      remarks TEXT,
      teacher_id UUID REFERENCES public.profiles(id),
      created_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS public.portfolio_evaluations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id %s NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
      subject TEXT,
      theme TEXT,
      outcome_id TEXT,
      regular_rating INTEGER,
      remedial_rating INTEGER,
      remarks TEXT,
      teacher_id UUID REFERENCES public.profiles(id),
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
  $f$, v_stu_type, v_stu_type, v_stu_type);
END $$;

-- 5. Least-privilege, TEXT-safe RLS policies across core tables (QA-01 / QA-06 / QA-08)
DO $$
DECLARE t TEXT;
BEGIN
  -- Core student-scoped academic tables
  IF to_regclass('public.students') IS NOT NULL THEN
    ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Students select policy" ON public.students;
    CREATE POLICY "Students select policy" ON public.students FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'accountant', 'teacher', 'cashier') OR public.is_parent_of(id::text));
  END IF;

  IF to_regclass('public.marks') IS NOT NULL THEN
    ALTER TABLE public.marks ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Marks select policy" ON public.marks;
    CREATE POLICY "Marks select policy" ON public.marks FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));
  END IF;

  IF to_regclass('public.student_practical_marks') IS NOT NULL THEN
    ALTER TABLE public.student_practical_marks ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Practical marks policy" ON public.student_practical_marks;
    DROP POLICY IF EXISTS "Practical marks select policy" ON public.student_practical_marks;
    CREATE POLICY "Practical marks select policy" ON public.student_practical_marks FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));
    DROP POLICY IF EXISTS "Practical marks mutate policy" ON public.student_practical_marks;
    CREATE POLICY "Practical marks mutate policy" ON public.student_practical_marks FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher')) WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));
  END IF;

  IF to_regclass('public.attendance') IS NOT NULL THEN
    ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Attendance select policy" ON public.attendance;
    CREATE POLICY "Attendance select policy" ON public.attendance FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));
  END IF;

  -- Notifications & Messages: allow accountant writes & scope parent reads
  IF to_regclass('public.notifications') IS NOT NULL THEN
    ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Notifications select policy" ON public.notifications;
    CREATE POLICY "Notifications select policy" ON public.notifications FOR SELECT TO authenticated
    USING (
      public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier')
      OR lower(coalesce(target_type, '')) IN ('', 'school', 'all', 'everyone', 'public')
      OR (lower(coalesce(target_type, '')) = 'class' AND public.parent_has_class(target_value))
      OR (lower(coalesce(target_type, '')) IN ('individual', 'student', 'parent') AND (target_value = auth.uid()::text OR public.is_parent_of(target_value)))
    );
    DROP POLICY IF EXISTS "Notifications mutate policy" ON public.notifications;
    CREATE POLICY "Notifications mutate policy" ON public.notifications FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier'))
    WITH CHECK (public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier'));
  END IF;

  IF to_regclass('public.messages') IS NOT NULL THEN
    ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Messages select policy" ON public.messages;
    CREATE POLICY "Messages select policy" ON public.messages FOR SELECT TO authenticated
    USING (
      public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier')
      OR sender_id = auth.uid()
      OR lower(coalesce(target_type, '')) IN ('', 'school', 'all', 'everyone', 'public')
      OR (lower(coalesce(target_type, '')) = 'class' AND public.parent_has_class(target_value))
      OR (lower(coalesce(target_type, '')) IN ('individual', 'student', 'parent') AND (target_value = auth.uid()::text OR public.is_parent_of(target_value)))
    );
    DROP POLICY IF EXISTS "Messages mutate policy" ON public.messages;
    CREATE POLICY "Messages mutate policy" ON public.messages FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier'))
    WITH CHECK (public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier'));
  END IF;

  -- Financial tables: scope fees/transactions to own children; lock internal ledger tables to finance staff
  FOREACH t IN ARRAY ARRAY['fees','transactions'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('DROP POLICY IF EXISTS acct_read ON public.%I', t);
      EXECUTE format('CREATE POLICY acct_read ON public.%I FOR SELECT TO authenticated USING (public.get_auth_role() IN (''admin'',''accountant'',''cashier'') OR public.is_parent_of(student_id::text))', t);
    END IF;
  END LOOP;

  FOREACH t IN ARRAY ARRAY['expenditures','vouchers','voucher_items','accounts','fiscal_years','doc_sequences'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('DROP POLICY IF EXISTS acct_read ON public.%I', t);
      EXECUTE format('CREATE POLICY acct_read ON public.%I FOR SELECT TO authenticated USING (public.get_auth_role() IN (''admin'',''accountant'',''cashier''))', t);
    END IF;
  END LOOP;

  -- Extra class tables: scope parent reads to own children / child classes
  IF to_regclass('public.extra_class_attendance') IS NOT NULL THEN
    DROP POLICY IF EXISTS "extra_class_att_parent_select" ON public.extra_class_attendance;
    CREATE POLICY "extra_class_att_parent_select" ON public.extra_class_attendance FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));
  END IF;
  IF to_regclass('public.extra_class_test_results') IS NOT NULL THEN
    DROP POLICY IF EXISTS "extra_class_results_parent_select" ON public.extra_class_test_results;
    CREATE POLICY "extra_class_results_parent_select" ON public.extra_class_test_results FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));
  END IF;
  FOREACH t IN ARRAY ARRAY['extra_class_assignments','extra_classes','extra_class_tests','extra_class_routines'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_parent_select', t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.get_auth_role() IN (''admin'',''teacher'') OR public.parent_has_class(class))', t || '_parent_select', t);
    END IF;
  END LOOP;

  -- Portfolio tables RLS
  FOREACH t IN ARRAY ARRAY['student_portfolios','portfolios','portfolio_artifacts','portfolio_evaluations'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select_policy', t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.get_auth_role() IN (''admin'',''teacher'') OR public.is_parent_of(student_id::text))', t || '_select_policy', t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_mutate_policy', t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.get_auth_role() IN (''admin'',''teacher'')) WITH CHECK (public.get_auth_role() IN (''admin'',''teacher''))', t || '_mutate_policy', t);
    END IF;
  END LOOP;
END $$;

-- 6. Device Tokens server-side metadata enforcement & shared-device token reassignment RPC (QA-03 / QA-45)
DO $$
BEGIN
  IF to_regclass('public.device_tokens') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION public.enforce_device_token_metadata()
    RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
    DECLARE v_prof RECORD; v_sids JSONB := '[]'::jsonb; v_sclasses JSONB := '[]'::jsonb; v_tclasses JSONB := '[]'::jsonb;
    BEGIN
      SELECT role, assigned_classes INTO v_prof FROM public.profiles WHERE id = NEW.user_id;
      IF FOUND THEN
        NEW.role := lower(coalesce(v_prof.role, 'parent'));
        IF NEW.role = 'parent' THEN
          IF jsonb_typeof(v_prof.assigned_classes) = 'array' THEN v_sids := v_prof.assigned_classes;
          ELSIF jsonb_typeof(v_prof.assigned_classes) = 'object' AND (v_prof.assigned_classes ? 'studentIds') THEN v_sids := coalesce(v_prof.assigned_classes->'studentIds', '[]'::jsonb);
          END IF;
          SELECT coalesce(jsonb_agg(DISTINCT s.class), '[]'::jsonb) INTO v_sclasses
          FROM public.students s WHERE s.id::text IN (SELECT jsonb_array_elements_text(v_sids));
          NEW.student_ids := v_sids; NEW.student_classes := v_sclasses; NEW.teacher_classes := '[]'::jsonb;
        ELSIF NEW.role = 'teacher' THEN
          IF jsonb_typeof(v_prof.assigned_classes) = 'array' THEN v_tclasses := v_prof.assigned_classes; END IF;
          NEW.teacher_classes := v_tclasses; NEW.student_ids := '[]'::jsonb; NEW.student_classes := '[]'::jsonb;
        ELSE
          NEW.student_ids := '[]'::jsonb; NEW.student_classes := '[]'::jsonb; NEW.teacher_classes := '[]'::jsonb;
        END IF;
      END IF;
      NEW.updated_at := now();
      RETURN NEW;
    END;
    $fn$;

    DROP TRIGGER IF EXISTS trg_enforce_device_token_metadata ON public.device_tokens;
    CREATE TRIGGER trg_enforce_device_token_metadata
      BEFORE INSERT OR UPDATE ON public.device_tokens
      FOR EACH ROW EXECUTE FUNCTION public.enforce_device_token_metadata();

    CREATE OR REPLACE FUNCTION public.register_device_token(p_token TEXT, p_platform TEXT DEFAULT 'android')
    RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
    BEGIN
      IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Login required'; END IF;
      IF coalesce(trim(p_token), '') = '' THEN RAISE EXCEPTION 'Device token is required'; END IF;
      INSERT INTO public.device_tokens (user_id, role, token, platform)
      VALUES (auth.uid(), coalesce(public.get_auth_role(), 'parent'), trim(p_token), coalesce(nullif(trim(p_platform), ''), 'android'))
      ON CONFLICT (token) DO UPDATE
      SET user_id = auth.uid(), role = coalesce(public.get_auth_role(), 'parent'), platform = EXCLUDED.platform, updated_at = now();
    END;
    $fn$;
    GRANT EXECUTE ON FUNCTION public.register_device_token(TEXT, TEXT) TO authenticated;
  END IF;
END $$;

-- 7. Composite unique indexes for ON CONFLICT upserts (skips gracefully with NOTICE if legacy duplicates exist)
DO $$
BEGIN
  BEGIN CREATE UNIQUE INDEX IF NOT EXISTS ux_marks_term_student_subject ON public.marks(term, student_id, subject);
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'Skipped ux_marks_term_student_subject due to existing duplicates'; END;
  BEGIN CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_date_student ON public.attendance(date, student_id);
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'Skipped ux_attendance_date_student due to existing duplicates'; END;
  BEGIN CREATE UNIQUE INDEX IF NOT EXISTS ux_hw_status_hw_student ON public.hw_status(hw_id, student_id);
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'Skipped ux_hw_status_hw_student due to existing duplicates'; END;
  BEGIN CREATE UNIQUE INDEX IF NOT EXISTS ux_cas_portfolio_student_outcome_term ON public.cas_student_portfolio_log(student_id, outcome_id, term_id);
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'Skipped ux_cas_portfolio_student_outcome_term due to existing duplicates'; END;
END $$;
