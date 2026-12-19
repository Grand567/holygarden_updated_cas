-- ====================================================================
-- HOLY GARDEN EMIS: Extra Classes, Lateness & Friday/Saturday Tests
-- ====================================================================

-- 0. Security Definer Helpers (Safe, Fast, TEXT/UUID backward-compatible)
CREATE OR REPLACE FUNCTION public.get_auth_role()
RETURNS TEXT AS $$
  SELECT lower(coalesce(role, '')) FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_parent_of(p_student_id TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p,
    LATERAL jsonb_array_elements_text(
      CASE
        WHEN jsonb_typeof(p.assigned_classes) = 'array' THEN p.assigned_classes
        WHEN jsonb_typeof(p.assigned_classes) = 'object' AND (p.assigned_classes ? 'studentIds') THEN coalesce(p.assigned_classes->'studentIds', '[]'::jsonb)
        ELSE '[]'::jsonb
      END
    ) AS sid
    WHERE p.id = auth.uid() AND sid = p_student_id
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.parent_has_class(p_class TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.students s
    WHERE public.is_parent_of(s.id::text)
      AND lower(regexp_replace(coalesce(s.class, ''), '[^a-zA-Z0-9]', '', 'g'))
        = lower(regexp_replace(coalesce(p_class, ''), '[^a-zA-Z0-9]', '', 'g'))
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- 1. Table: extra_class_assignments
-- Defines the standing assignment of an Extra Class Teacher to a class, subject, and student cohort.
CREATE TABLE IF NOT EXISTS public.extra_class_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    class TEXT NOT NULL,                     -- e.g. 'Class 10', 'Grade 8', 'UKG'
    subject TEXT NOT NULL,                   -- e.g. 'Optional Mathematics'
    start_time TEXT NOT NULL,                -- e.g. '06:30 AM'
    end_time TEXT NOT NULL,                  -- e.g. '07:45 AM'
    student_ids JSONB DEFAULT '[]'::jsonb,   -- '[]' = whole class; or array of student IDs
    is_active BOOLEAN DEFAULT true,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Table: extra_classes
-- Records each conducted or scheduled extra class session.
CREATE TABLE IF NOT EXISTS public.extra_classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID REFERENCES public.extra_class_assignments(id) ON DELETE SET NULL,
    class TEXT NOT NULL,
    subject TEXT NOT NULL,
    teacher_id UUID NOT NULL REFERENCES public.profiles(id),
    date DATE NOT NULL,                      -- Gregorian date (e.g. 2026-11-20)
    date_bs TEXT NOT NULL,                   -- Nepali BS date (e.g. '2083-08-05')
    start_time TEXT NOT NULL,                -- e.g. '06:30 AM'
    end_time TEXT NOT NULL,                  -- e.g. '07:45 AM'
    topic TEXT,                              -- Topic covered in session
    homework_task TEXT,                      -- Extra class homework assigned
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Table: extra_class_attendance
-- Dynamically matches public.students(id) type (UUID or legacy TEXT).
DO $$
DECLARE v_stu_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_stu_type
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'students' AND a.attname = 'id' AND NOT a.attisdropped;
  v_stu_type := coalesce(v_stu_type, 'text');

  EXECUTE format($f$
    CREATE TABLE IF NOT EXISTS public.extra_class_attendance (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        extra_class_id UUID NOT NULL REFERENCES public.extra_classes(id) ON DELETE CASCADE,
        student_id %s NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK (status IN ('P', 'A', 'L')),
        check_in_time TEXT NOT NULL,
        late_minutes INTEGER DEFAULT 0,
        hw_status TEXT CHECK (hw_status IN ('done', 'incomplete', 'missed', 'na')) DEFAULT 'na',
        remarks TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        UNIQUE(extra_class_id, student_id)
    );
  $f$, v_stu_type);
END $$;

-- 4. Table: extra_class_tests
-- Friday and Saturday weekly assessment tests scheduled by Admin.
CREATE TABLE IF NOT EXISTS public.extra_class_tests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class TEXT NOT NULL,                     -- e.g. 'Class 10'
    subject TEXT NOT NULL,                   -- e.g. 'Optional Mathematics'
    test_type TEXT NOT NULL,                 -- 'Friday Test', 'Saturday Test', or 'Weekly Test'
    title TEXT NOT NULL,                     -- e.g. 'Trigonometry & Vectors Weekly Test'
    date DATE NOT NULL,                      -- Gregorian date
    date_bs TEXT NOT NULL,                   -- Nepali BS date
    full_marks NUMERIC NOT NULL DEFAULT 25,  -- Admin defined Full Marks
    pass_marks NUMERIC DEFAULT 10,           -- Admin defined Pass Marks
    teacher_id UUID NOT NULL REFERENCES public.profiles(id), -- Assigned Evaluator Teacher
    student_ids JSONB DEFAULT '[]'::jsonb,   -- Cohort of students taking test
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Table: extra_class_test_results
-- Dynamically matches public.students(id) type (UUID or legacy TEXT).
DO $$
DECLARE v_stu_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_stu_type
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'students' AND a.attname = 'id' AND NOT a.attisdropped;
  v_stu_type := coalesce(v_stu_type, 'text');

  EXECUTE format($f$
    CREATE TABLE IF NOT EXISTS public.extra_class_test_results (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        test_id UUID NOT NULL REFERENCES public.extra_class_tests(id) ON DELETE CASCADE,
        student_id %s NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
        marks_obtained NUMERIC NOT NULL,
        is_absent BOOLEAN DEFAULT false,
        remarks TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        UNIQUE(test_id, student_id)
    );
  $f$, v_stu_type);
END $$;

-- Enable Row Level Security (RLS)
ALTER TABLE public.extra_class_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extra_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extra_class_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extra_class_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extra_class_test_results ENABLE ROW LEVEL SECURITY;

-- RLS Policies: extra_class_assignments
DROP POLICY IF EXISTS "extra_class_assignments_admin_teacher" ON public.extra_class_assignments;
CREATE POLICY "extra_class_assignments_admin_teacher" ON public.extra_class_assignments
    FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher'))
    WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "extra_class_assignments_parent_select" ON public.extra_class_assignments;
CREATE POLICY "extra_class_assignments_parent_select" ON public.extra_class_assignments
    FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.parent_has_class(class));

-- RLS Policies: extra_classes
DROP POLICY IF EXISTS "extra_classes_admin_teacher" ON public.extra_classes;
CREATE POLICY "extra_classes_admin_teacher" ON public.extra_classes
    FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher'))
    WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "extra_classes_parent_select" ON public.extra_classes;
CREATE POLICY "extra_classes_parent_select" ON public.extra_classes
    FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.parent_has_class(class));

-- RLS Policies: extra_class_attendance (Parents see ONLY their own children)
DROP POLICY IF EXISTS "extra_class_att_admin_teacher" ON public.extra_class_attendance;
CREATE POLICY "extra_class_att_admin_teacher" ON public.extra_class_attendance
    FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher'))
    WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "extra_class_att_parent_select" ON public.extra_class_attendance;
CREATE POLICY "extra_class_att_parent_select" ON public.extra_class_attendance
    FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

-- RLS Policies: extra_class_tests
DROP POLICY IF EXISTS "extra_class_tests_admin_teacher" ON public.extra_class_tests;
CREATE POLICY "extra_class_tests_admin_teacher" ON public.extra_class_tests
    FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher'))
    WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "extra_class_tests_parent_select" ON public.extra_class_tests;
CREATE POLICY "extra_class_tests_parent_select" ON public.extra_class_tests
    FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.parent_has_class(class));

-- RLS Policies: extra_class_test_results (Parents see ONLY their own children)
DROP POLICY IF EXISTS "extra_class_results_admin_teacher" ON public.extra_class_test_results;
CREATE POLICY "extra_class_results_admin_teacher" ON public.extra_class_test_results
    FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher'))
    WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "extra_class_results_parent_select" ON public.extra_class_test_results;
CREATE POLICY "extra_class_results_parent_select" ON public.extra_class_test_results
    FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

-- Indexes for lightning fast queries
CREATE INDEX IF NOT EXISTS idx_ec_assign_teacher ON public.extra_class_assignments(teacher_id, class);
CREATE INDEX IF NOT EXISTS idx_ec_classes_date ON public.extra_classes(class, date);
CREATE INDEX IF NOT EXISTS idx_ec_att_student ON public.extra_class_attendance(student_id);
CREATE INDEX IF NOT EXISTS idx_ec_att_session ON public.extra_class_attendance(extra_class_id, student_id);
CREATE INDEX IF NOT EXISTS idx_ec_tests_class ON public.extra_class_tests(class, date);
CREATE INDEX IF NOT EXISTS idx_ec_test_results_student ON public.extra_class_test_results(student_id);
CREATE INDEX IF NOT EXISTS idx_ec_test_results_test_student ON public.extra_class_test_results(test_id, student_id);
