-- Create the parent_complaints table (Fixed, Secured, and dynamically compatible with UUID or legacy TEXT students.id)
DO $$
DECLARE v_stu_type TEXT;
BEGIN
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_stu_type
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'students' AND a.attname = 'id' AND NOT a.attisdropped;
    v_stu_type := coalesce(v_stu_type, 'text');

    EXECUTE format($f$
        CREATE TABLE IF NOT EXISTS public.parent_complaints (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            student_id %s NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
            parent_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
            category TEXT NOT NULL CHECK (category IN ('School', 'Teacher', 'Administration', 'Other')),
            message TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Resolved', 'In Progress')),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    $f$, v_stu_type);
END $$;

-- Enable Row Level Security
ALTER TABLE public.parent_complaints ENABLE ROW LEVEL SECURITY;

-- 1. Parents can insert only their own complaints for their own children
DROP POLICY IF EXISTS "Parents can insert complaints" ON public.parent_complaints;
CREATE POLICY "Parents can insert complaints" 
ON public.parent_complaints FOR INSERT 
TO authenticated 
WITH CHECK (
    (parent_id = auth.uid() OR parent_id IS NULL)
    AND (public.get_auth_role() = 'admin' OR public.is_parent_of(student_id::text))
); 

-- 2. Parents view only their own complaints; Admins view all
DROP POLICY IF EXISTS "Parents can view their own complaints" ON public.parent_complaints;
DROP POLICY IF EXISTS "Admins can view all complaints" ON public.parent_complaints;
DROP POLICY IF EXISTS "View complaints policy" ON public.parent_complaints;
CREATE POLICY "View complaints policy" 
ON public.parent_complaints FOR SELECT 
TO authenticated 
USING (
    parent_id = auth.uid() 
    OR public.get_auth_role() = 'admin'
);

-- 3. Only Admins can update complaint status
DROP POLICY IF EXISTS "Admins can update complaints" ON public.parent_complaints;
CREATE POLICY "Admins can update complaints" 
ON public.parent_complaints FOR UPDATE 
TO authenticated 
USING (public.get_auth_role() = 'admin')
WITH CHECK (public.get_auth_role() = 'admin');

-- 4. Only Admins can delete complaints
DROP POLICY IF EXISTS "Admins can delete complaints" ON public.parent_complaints;
CREATE POLICY "Admins can delete complaints" 
ON public.parent_complaints FOR DELETE 
TO authenticated 
USING (public.get_auth_role() = 'admin');
