-- =============================================================================
-- HOLY GARDEN EMIS — CDC 2083 CAS ALIGNMENT MIGRATION (IDEMPOTENT)
-- Strictly additive & safe for live production databases.
-- Does NOT drop tables, drop columns, truncate, or delete existing data.
-- Compatible whether public.students(id) is UUID or legacy TEXT.
-- =============================================================================

-- 1. Add missing CDC 2083 columns on public.cas_student_portfolio_log
DO $$
BEGIN
  IF to_regclass('public.cas_student_portfolio_log') IS NOT NULL THEN
    ALTER TABLE public.cas_student_portfolio_log
      ADD COLUMN IF NOT EXISTS academic_year TEXT,
      ADD COLUMN IF NOT EXISTS phase1_remarks TEXT,
      ADD COLUMN IF NOT EXISTS phase2_remarks TEXT;
  END IF;
END $$;

-- 2. Safely normalize phase2_rating (TEXT -> INTEGER) and phase2_date (TEXT -> TIMESTAMPTZ)
DO $$
DECLARE
  v_type TEXT;
BEGIN
  IF to_regclass('public.cas_student_portfolio_log') IS NULL THEN
    RETURN;
  END IF;

  -- phase2_rating -> INTEGER (nullifies non-numeric garbage safely)
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_type
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'cas_student_portfolio_log'
    AND a.attname = 'phase2_rating'
    AND NOT a.attisdropped;

  IF v_type IS NOT NULL AND v_type <> 'integer' THEN
    UPDATE public.cas_student_portfolio_log
    SET phase2_rating = NULL
    WHERE phase2_rating IS NOT NULL
      AND btrim(phase2_rating::text) !~ '^[0-9]+$';

    ALTER TABLE public.cas_student_portfolio_log
      ALTER COLUMN phase2_rating TYPE INTEGER
      USING NULLIF(btrim(phase2_rating::text), '')::INTEGER;
  END IF;

  -- phase2_date -> TIMESTAMPTZ (nullifies empty/unparseable strings safely)
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_type
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'cas_student_portfolio_log'
    AND a.attname = 'phase2_date'
    AND NOT a.attisdropped;

  IF v_type IS NOT NULL AND v_type <> 'timestamp with time zone' THEN
    -- Normalize empty strings to NULL first
    UPDATE public.cas_student_portfolio_log
    SET phase2_date = NULL
    WHERE phase2_date IS NOT NULL AND btrim(phase2_date::text) = '';

    -- Nullify clearly non-ISO strings to prevent migration failure
    UPDATE public.cas_student_portfolio_log
    SET phase2_date = NULL
    WHERE phase2_date IS NOT NULL
      AND btrim(phase2_date::text) !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}';

    ALTER TABLE public.cas_student_portfolio_log
      ALTER COLUMN phase2_date TYPE TIMESTAMPTZ
      USING CASE
        WHEN phase2_date IS NULL OR btrim(phase2_date::text) = '' THEN NULL
        ELSE btrim(phase2_date::text)::TIMESTAMPTZ
      END;
  END IF;
END $$;

-- 3. Create public.cas_project_practical_logs (CDC 2083 p.7)
--    Dynamically matches public.students(id) type (UUID or legacy TEXT)
DO $$
DECLARE
  v_stu_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_stu_type
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'students'
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  v_stu_type := coalesce(v_stu_type, 'uuid');

  EXECUTE format($f$
    CREATE TABLE IF NOT EXISTS public.cas_project_practical_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id %s NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
      academic_year TEXT,
      term_id TEXT NOT NULL,
      class_level TEXT NOT NULL,
      subject TEXT NOT NULL,
      unit TEXT,
      work_type TEXT NOT NULL CHECK (work_type IN ('project', 'practical')),
      outcomes_covered JSONB DEFAULT '[]'::jsonb,
      title TEXT NOT NULL,
      rating_level INTEGER CHECK (rating_level BETWEEN 1 AND 4),
      feedback TEXT,
      recorded_date TIMESTAMPTZ DEFAULT now(),
      evaluated_by UUID REFERENCES public.profiles(id),
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
  $f$, v_stu_type);

  CREATE INDEX IF NOT EXISTS idx_cas_proj_prac_student_term
    ON public.cas_project_practical_logs(student_id, term_id);
  CREATE INDEX IF NOT EXISTS idx_cas_proj_prac_class_subject
    ON public.cas_project_practical_logs(class_level, subject);

  ALTER TABLE public.cas_project_practical_logs ENABLE ROW LEVEL SECURITY;

  DROP POLICY IF EXISTS "cas_project_practical_logs_select_policy" ON public.cas_project_practical_logs;
  CREATE POLICY "cas_project_practical_logs_select_policy"
    ON public.cas_project_practical_logs
    FOR SELECT TO authenticated
    USING (
      public.get_auth_role() IN ('admin', 'teacher')
      OR public.is_parent_of(student_id::text)
    );

  DROP POLICY IF EXISTS "cas_project_practical_logs_mutate_policy" ON public.cas_project_practical_logs;
  CREATE POLICY "cas_project_practical_logs_mutate_policy"
    ON public.cas_project_practical_logs
    FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher'))
    WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));
END $$;
