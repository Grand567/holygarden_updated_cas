-- ====================================================================
-- HOLY GARDEN EMIS: Extra Class Parallel System Migration
-- ====================================================================

-- 1. Table: extra_class_routines
-- Multi-period flexible timetable for extra classes across days of the week, shifts, and custom durations.
CREATE TABLE IF NOT EXISTS public.extra_class_routines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class TEXT NOT NULL,                     -- e.g. 'Grade 10'
    shift TEXT NOT NULL DEFAULT 'Morning',   -- 'Morning', 'Evening', or custom
    day_of_week TEXT NOT NULL,               -- 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'
    period_no INTEGER NOT NULL DEFAULT 1,    -- 1, 2, 3, 4...
    start_time TEXT NOT NULL DEFAULT '06:30 AM',
    end_time TEXT NOT NULL DEFAULT '07:15 AM',
    subject TEXT NOT NULL,                   -- e.g. 'Optional Mathematics'
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    student_ids JSONB DEFAULT '[]'::jsonb,   -- '[]' = whole class cohort
    created_at TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT extra_class_routines_class_shift_day_of_week_period_no_key UNIQUE(class, shift, day_of_week, period_no)
);

-- 2. Alter extra_classes to associate with period, shift, and routine
ALTER TABLE public.extra_classes ADD COLUMN IF NOT EXISTS period_no INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.extra_classes ADD COLUMN IF NOT EXISTS shift TEXT NOT NULL DEFAULT 'Morning';
ALTER TABLE public.extra_classes ADD COLUMN IF NOT EXISTS routine_id UUID REFERENCES public.extra_class_routines(id) ON DELETE SET NULL;

-- 3. Alter extra_class_tests to support series headings (e.g. 'First Friday Saturday Test')
ALTER TABLE public.extra_class_tests ADD COLUMN IF NOT EXISTS series_title TEXT DEFAULT 'First Friday Saturday Test';
ALTER TABLE public.extra_class_tests ADD COLUMN IF NOT EXISTS series_order INTEGER DEFAULT 1;
ALTER TABLE public.extra_class_tests ADD COLUMN IF NOT EXISTS is_published BOOLEAN DEFAULT true;

-- 4. Row Level Security for extra_class_routines
ALTER TABLE public.extra_class_routines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "extra_class_routines_admin_teacher" ON public.extra_class_routines;
CREATE POLICY "extra_class_routines_admin_teacher" ON public.extra_class_routines
    FOR ALL TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher'))
    WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "extra_class_routines_parent_select" ON public.extra_class_routines;
CREATE POLICY "extra_class_routines_parent_select" ON public.extra_class_routines
    FOR SELECT TO authenticated
    USING (public.get_auth_role() IN ('admin', 'teacher') OR public.parent_has_class(class));

-- 5. Indexes
CREATE INDEX IF NOT EXISTS idx_ec_routines_class_shift_day ON public.extra_class_routines(class, shift, day_of_week);
CREATE INDEX IF NOT EXISTS idx_ec_routines_teacher ON public.extra_class_routines(teacher_id);
CREATE INDEX IF NOT EXISTS idx_ec_tests_series ON public.extra_class_tests(series_title, class);
