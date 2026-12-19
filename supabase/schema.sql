-- Holy Garden EMIS — Complete PostgreSQL Production Schema & RLS Policies
-- Academic Year: BS 2083 | Fiscal Year: FY 2083/84

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. ENUMS & HELPER TYPES
-- ============================================================
DO $$ BEGIN
  CREATE TYPE account_type_enum AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'INCOME', 'EXPENSE');
EXCEPTION WHEN duplicate_object THEN null; END $$;
ALTER TYPE account_type_enum ADD VALUE IF NOT EXISTS 'INCOME';
ALTER TYPE account_type_enum ADD VALUE IF NOT EXISTS 'REVENUE';

DO $$ BEGIN
  CREATE TYPE voucher_type_enum AS ENUM ('RECEIPT', 'PAYMENT', 'JOURNAL', 'CONTRA', 'SALES_INVOICE', 'PURCHASE');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- ============================================================
-- 2. CORE USER PROFILES & AUTH
-- ============================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'parent', -- 'admin', 'accountant', 'teacher', 'parent'
    full_name TEXT,
    email TEXT,
    phone TEXT,
    mobile TEXT,
    description TEXT,
    gender TEXT,
    avatar TEXT,
    photo TEXT,
    assigned_classes JSONB DEFAULT '[]'::jsonb, -- Array of class strings or { studentIds: [...] }
    is_ssf_enrolled BOOLEAN DEFAULT false,
    remote_area_category TEXT,
    pf_cit_deductions JSONB DEFAULT '{}'::jsonb,
    custom_deductions JSONB DEFAULT '{}'::jsonb,
    can_view_portal BOOLEAN DEFAULT true,
    can_view_marks BOOLEAN DEFAULT true,
    is_deleted BOOLEAN DEFAULT false,
    last_read_notices_at TIMESTAMPTZ,
    last_read_routines_at TIMESTAMPTZ,
    last_read_messages_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- 3. ACADEMIC MODULE TABLES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    roll TEXT,
    dob TIMESTAMPTZ,
    parents TEXT,
    mobile TEXT,
    class TEXT NOT NULL,
    photo TEXT,
    avatar TEXT,
    is_deleted BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    sort_order INTEGER DEFAULT 0,
    has_internal_evaluation BOOLEAN DEFAULT true,
    subject_category TEXT,
    internal_full_marks INTEGER DEFAULT 25,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.marks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    term TEXT NOT NULL,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    value INTEGER,
    theory_marks INTEGER,
    practical_marks INTEGER,
    exam_id TEXT,
    th_credit_hour TEXT,
    pr_credit_hour TEXT,
    th_full TEXT,
    pr_full TEXT,
    teacher_id UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (term, student_id, subject)
);

CREATE TABLE IF NOT EXISTS public.student_practical_marks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    term_id TEXT NOT NULL,
    criteria_breakdown JSONB DEFAULT '{}'::jsonb,
    total_practical_score NUMERIC(5,2) DEFAULT 0,
    evaluated_by UUID REFERENCES public.profiles(id),
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date TIMESTAMPTZ NOT NULL,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    status TEXT NOT NULL, -- 'P', 'A', 'L', 'H'
    teacher_id UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (date, student_id)
);

CREATE TABLE IF NOT EXISTS public.homework (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date TIMESTAMPTZ NOT NULL,
    class TEXT NOT NULL,
    subject TEXT NOT NULL,
    task TEXT NOT NULL,
    due TIMESTAMPTZ,
    teacher_id UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (date, student_id)
);

CREATE TABLE IF NOT EXISTS public.hw_status (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hw_id UUID NOT NULL REFERENCES public.homework(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (hw_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.routines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class TEXT NOT NULL,
    teacher_id UUID REFERENCES public.profiles(id),
    title TEXT,
    routine_data JSONB DEFAULT '{}'::jsonb,
    routine_type TEXT DEFAULT 'class',
    term TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lesson_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES public.profiles(id),
    class_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    date TIMESTAMPTZ NOT NULL,
    topic TEXT,
    objectives TEXT,
    activities TEXT,
    materials TEXT,
    assessment TEXT,
    is_hidden BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.leave_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
    parent_id UUID REFERENCES public.profiles(id),
    target_teacher_id UUID REFERENCES public.profiles(id),
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT DEFAULT 'Pending', -- 'Pending', 'Approved', 'Rejected'
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    report_type TEXT DEFAULT 'terminal_summary',
    report_content TEXT NOT NULL,
    period TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- 4. CAS & FORMATIVE PORTFOLIO TABLES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.cas_learning_outcomes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject TEXT NOT NULL,
    class_level TEXT NOT NULL,
    theme TEXT,
    indicator_code TEXT,
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cas_student_portfolio_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    outcome_id UUID REFERENCES public.cas_learning_outcomes(id),
    term_id TEXT,
    phase1_rating INTEGER,
    phase1_method TEXT,
    phase1_date TIMESTAMPTZ,
    phase2_rating TEXT,
    phase2_method TEXT,
    phase2_date TEXT,
    remedial_status TEXT,
    evaluated_by UUID REFERENCES public.profiles(id),
    disability_override TEXT,
    portfolio_attachments JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (student_id, outcome_id, term_id)
);

CREATE TABLE IF NOT EXISTS public.cas_weekly_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
    term_id TEXT,
    week_number INTEGER,
    evaluated_by UUID REFERENCES public.profiles(id),
    rubric_data JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_portfolios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID UNIQUE REFERENCES public.students(id) ON DELETE CASCADE,
    portfolio_id TEXT,
    admission_date TEXT,
    special_needs TEXT,
    inclusivity_flags JSONB DEFAULT '{}'::jsonb,
    health_logs JSONB DEFAULT '[]'::jsonb,
    behavioral_notes TEXT,
    anecdotal_records JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.portfolios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID UNIQUE REFERENCES public.students(id) ON DELETE CASCADE,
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
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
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
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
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

-- ============================================================
-- 5. NOTICES, MESSAGES & ACTIVITY
-- ============================================================
CREATE TABLE IF NOT EXISTS public.notices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    image TEXT,
    image_url TEXT,
    is_active BOOLEAN DEFAULT true,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    type TEXT DEFAULT 'info',
    target_type TEXT,
    target_value TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id UUID NOT NULL REFERENCES public.profiles(id),
    recipient_id TEXT,
    target_type TEXT, -- 'school', 'class', 'individual'
    target_value TEXT,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.teacher_activity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID REFERENCES public.profiles(id),
    teacher_name TEXT,
    action TEXT,
    details TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- 6. ACCOUNTING & FINANCIAL MANAGEMENT TABLES (FY 2083/84)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.fiscal_years (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    year_bs VARCHAR(10) UNIQUE NOT NULL, -- '2083/84'
    start_date_ad DATE NOT NULL,
    end_date_ad DATE NOT NULL,
    is_closed BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(20) UNIQUE NOT NULL,
    name_en VARCHAR(150) NOT NULL,
    name_np VARCHAR(150),
    account_type account_type_enum NOT NULL,
    parent_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
    is_group BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    fcgo_code VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vouchers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fiscal_year_id UUID NOT NULL REFERENCES public.fiscal_years(id),
    voucher_number VARCHAR(50) NOT NULL,
    voucher_type voucher_type_enum NOT NULL,
    date_ad DATE NOT NULL,
    date_bs VARCHAR(10) NOT NULL,
    narration TEXT,
    is_cancelled BOOLEAN DEFAULT false,
    cancelled_reason TEXT,
    status TEXT DEFAULT 'active',
    reversal_ref_id UUID REFERENCES public.vouchers(id),
    created_by UUID NOT NULL REFERENCES public.profiles(id),
    approved_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT unique_voucher_per_fy UNIQUE (fiscal_year_id, voucher_number)
);

CREATE TABLE IF NOT EXISTS public.voucher_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    voucher_id UUID NOT NULL REFERENCES public.vouchers(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES public.accounts(id),
    debit_amount NUMERIC(15,2) DEFAULT 0.00,
    credit_amount NUMERIC(15,2) DEFAULT 0.00,
    tds_rate NUMERIC(5,2) DEFAULT 0.00,
    tds_amount NUMERIC(15,2) DEFAULT 0.00,
    remarks TEXT
);

CREATE TABLE IF NOT EXISTS public.fees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    term_or_month TEXT NOT NULL,
    total_fee NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    due_date TEXT,
    status TEXT DEFAULT 'unpaid', -- 'unpaid', 'partial', 'paid', 'voided', 'reversal'
    bill_no INTEGER,
    date_bs VARCHAR(10),
    date_ad VARCHAR(10),
    fee_type TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    voucher_no INTEGER,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    fee_id UUID REFERENCES public.fees(id) ON DELETE SET NULL,
    amount NUMERIC(12,2) NOT NULL,
    payment_method TEXT NOT NULL, -- 'cash', 'esewa', 'fonepay', 'bank', 'khalti'
    description TEXT,
    received_by UUID REFERENCES public.profiles(id),
    date_bs VARCHAR(10),
    date_ad VARCHAR(10),
    status TEXT DEFAULT 'active', -- 'active', 'voided', 'reversal'
    reversal_ref_id UUID REFERENCES public.transactions(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.expenditures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date TIMESTAMPTZ NOT NULL,
    category TEXT NOT NULL,
    description TEXT,
    amount NUMERIC(12,2) NOT NULL,
    payment_method TEXT,
    paid_to TEXT,
    bill_number TEXT,
    vendor_pan TEXT,
    vendor_name TEXT,
    receipt_url TEXT,
    recorded_by UUID REFERENCES public.profiles(id),
    status TEXT DEFAULT 'active',
    reversal_ref_id UUID REFERENCES public.expenditures(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    fiscal_year_id UUID NOT NULL REFERENCES public.fiscal_years(id),
    month_name_bs VARCHAR(20) NOT NULL,
    due_date_ad DATE NOT NULL,
    sub_total NUMERIC(15,2) NOT NULL,
    discount_amount NUMERIC(15,2) DEFAULT 0.00,
    taxable_amount NUMERIC(15,2) DEFAULT 0.00,
    vat_amount NUMERIC(15,2) DEFAULT 0.00,
    grand_total NUMERIC(15,2) NOT NULL,
    paid_amount NUMERIC(15,2) DEFAULT 0.00,
    status VARCHAR(20) DEFAULT 'UNPAID',
    date_ad DATE NOT NULL,
    date_bs VARCHAR(10) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_invoice_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES public.student_invoices(id) ON DELETE CASCADE,
    fee_head_account_id UUID NOT NULL REFERENCES public.accounts(id),
    description VARCHAR(255) NOT NULL,
    unit_price NUMERIC(15,2) NOT NULL,
    quantity INTEGER DEFAULT 1,
    total_amount NUMERIC(15,2) NOT NULL,
    is_vatable BOOLEAN DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.fee_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_number VARCHAR(50) UNIQUE NOT NULL,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    invoice_id UUID REFERENCES public.student_invoices(id) ON DELETE SET NULL,
    voucher_id UUID REFERENCES public.vouchers(id) ON DELETE SET NULL,
    payment_mode VARCHAR(30) NOT NULL,
    transaction_reference VARCHAR(100),
    paid_amount NUMERIC(15,2) NOT NULL,
    fine_amount NUMERIC(15,2) DEFAULT 0.00,
    discount_amount NUMERIC(15,2) DEFAULT 0.00,
    date_ad DATE NOT NULL,
    date_bs VARCHAR(10) NOT NULL,
    reconciled BOOLEAN DEFAULT false,
    status TEXT DEFAULT 'active',
    reversal_ref_id UUID REFERENCES public.fee_payments(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.financial_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name TEXT NOT NULL,
    record_id UUID NOT NULL,
    action TEXT NOT NULL,
    old_data JSONB,
    new_data JSONB,
    changed_by UUID REFERENCES public.profiles(id),
    changed_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- 7. AUDIT LOGGING FUNCTION & TRIGGERS
-- ============================================================
CREATE OR REPLACE FUNCTION public.log_financial_audit()
RETURNS trigger AS $$
BEGIN
    IF (TG_OP = 'DELETE') THEN
        INSERT INTO public.financial_audit_logs (table_name, record_id, action, old_data, changed_by)
        VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', row_to_json(OLD), auth.uid());
        RETURN OLD;
    ELSIF (TG_OP = 'UPDATE') THEN
        INSERT INTO public.financial_audit_logs (table_name, record_id, action, old_data, new_data, changed_by)
        VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', row_to_json(OLD), row_to_json(NEW), auth.uid());
        RETURN NEW;
    ELSIF (TG_OP = 'INSERT') THEN
        INSERT INTO public.financial_audit_logs (table_name, record_id, action, new_data, changed_by)
        VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', row_to_json(NEW), auth.uid());
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS audit_transactions_trigger ON public.transactions;
CREATE TRIGGER audit_transactions_trigger AFTER INSERT OR UPDATE OR DELETE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.log_financial_audit();

DROP TRIGGER IF EXISTS audit_vouchers_trigger ON public.vouchers;
CREATE TRIGGER audit_vouchers_trigger AFTER INSERT OR UPDATE OR DELETE ON public.vouchers FOR EACH ROW EXECUTE FUNCTION public.log_financial_audit();

DROP TRIGGER IF EXISTS audit_expenditures_trigger ON public.expenditures;
CREATE TRIGGER audit_expenditures_trigger AFTER INSERT OR UPDATE OR DELETE ON public.expenditures FOR EACH ROW EXECUTE FUNCTION public.log_financial_audit();

DROP TRIGGER IF EXISTS audit_fee_payments_trigger ON public.fee_payments;
CREATE TRIGGER audit_fee_payments_trigger AFTER INSERT OR UPDATE OR DELETE ON public.fee_payments FOR EACH ROW EXECUTE FUNCTION public.log_financial_audit();

-- ============================================================
-- 8. ROW LEVEL SECURITY (RLS) POLICIES & SECURITY DEFINER HELPERS
-- ============================================================

-- Security Definer Helpers (Bypasses recursive profile lookup & supports both UUID and legacy TEXT student IDs)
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

-- Enable RLS across all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_practical_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenditures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voucher_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homework ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hw_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cas_learning_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cas_student_portfolio_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cas_weekly_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_portfolios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Profiles Policy: Users read own; Staff read all; non-admins CANNOT self-escalate privileged fields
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

-- Students Policy: Staff read all; Parents read assigned (TEXT-safe, supports UUID & legacy TEXT IDs)
DROP POLICY IF EXISTS "Students select policy" ON public.students;
CREATE POLICY "Students select policy" ON public.students FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'accountant', 'teacher', 'cashier')
    OR public.is_parent_of(id::text)
);

DROP POLICY IF EXISTS "Students mutate policy" ON public.students;
CREATE POLICY "Students mutate policy" ON public.students FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

-- Marks Policy: Staff manage; Parents read own children
DROP POLICY IF EXISTS "Marks select policy" ON public.marks;
CREATE POLICY "Marks select policy" ON public.marks FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'teacher')
    OR public.is_parent_of(student_id::text)
);

DROP POLICY IF EXISTS "Marks mutate policy" ON public.marks;
CREATE POLICY "Marks mutate policy" ON public.marks FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

-- Practical Marks Policy: Staff manage; Parents read own children
DROP POLICY IF EXISTS "Practical marks policy" ON public.student_practical_marks;
DROP POLICY IF EXISTS "Practical marks select policy" ON public.student_practical_marks;
CREATE POLICY "Practical marks select policy" ON public.student_practical_marks FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'teacher')
    OR public.is_parent_of(student_id::text)
);

DROP POLICY IF EXISTS "Practical marks mutate policy" ON public.student_practical_marks;
CREATE POLICY "Practical marks mutate policy" ON public.student_practical_marks FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

-- Attendance Policy
DROP POLICY IF EXISTS "Attendance select policy" ON public.attendance;
CREATE POLICY "Attendance select policy" ON public.attendance FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'teacher')
    OR public.is_parent_of(student_id::text)
);

DROP POLICY IF EXISTS "Attendance mutate policy" ON public.attendance;
CREATE POLICY "Attendance mutate policy" ON public.attendance FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

-- Homework, Routines, Lesson Plans, Leave Applications, AI Reports, CAS & Portfolios Policies
DROP POLICY IF EXISTS "Homework select policy" ON public.homework;
CREATE POLICY "Homework select policy" ON public.homework FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.parent_has_class(class));

DROP POLICY IF EXISTS "Homework mutate policy" ON public.homework;
CREATE POLICY "Homework mutate policy" ON public.homework FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "HW status select policy" ON public.hw_status;
CREATE POLICY "HW status select policy" ON public.hw_status FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

DROP POLICY IF EXISTS "HW status mutate policy" ON public.hw_status;
CREATE POLICY "HW status mutate policy" ON public.hw_status FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "Routines select policy" ON public.routines;
CREATE POLICY "Routines select policy" ON public.routines FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.parent_has_class(class));

DROP POLICY IF EXISTS "Routines mutate policy" ON public.routines;
CREATE POLICY "Routines mutate policy" ON public.routines FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "Lesson plans select policy" ON public.lesson_plans;
CREATE POLICY "Lesson plans select policy" ON public.lesson_plans FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'teacher')
    OR (coalesce(is_hidden, false) = false AND public.parent_has_class(class_name))
);

DROP POLICY IF EXISTS "Lesson plans mutate policy" ON public.lesson_plans;
CREATE POLICY "Lesson plans mutate policy" ON public.lesson_plans FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "Leave applications select policy" ON public.leave_applications;
CREATE POLICY "Leave applications select policy" ON public.leave_applications FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'teacher')
    OR parent_id = auth.uid()
    OR public.is_parent_of(student_id::text)
);

DROP POLICY IF EXISTS "Leave applications insert policy" ON public.leave_applications;
CREATE POLICY "Leave applications insert policy" ON public.leave_applications FOR INSERT TO authenticated
WITH CHECK (
    public.get_auth_role() IN ('admin', 'teacher')
    OR (parent_id = auth.uid() AND public.is_parent_of(student_id::text))
);

DROP POLICY IF EXISTS "Leave applications mutate policy" ON public.leave_applications;
CREATE POLICY "Leave applications mutate policy" ON public.leave_applications FOR UPDATE TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "Leave applications delete policy" ON public.leave_applications;
CREATE POLICY "Leave applications delete policy" ON public.leave_applications FOR DELETE TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "AI reports select policy" ON public.ai_reports;
CREATE POLICY "AI reports select policy" ON public.ai_reports FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

DROP POLICY IF EXISTS "AI reports mutate policy" ON public.ai_reports;
CREATE POLICY "AI reports mutate policy" ON public.ai_reports FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "CAS outcomes select policy" ON public.cas_learning_outcomes;
CREATE POLICY "CAS outcomes select policy" ON public.cas_learning_outcomes FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "CAS outcomes mutate policy" ON public.cas_learning_outcomes;
CREATE POLICY "CAS outcomes mutate policy" ON public.cas_learning_outcomes FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "CAS portfolio log select policy" ON public.cas_student_portfolio_log;
CREATE POLICY "CAS portfolio log select policy" ON public.cas_student_portfolio_log FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

DROP POLICY IF EXISTS "CAS portfolio log mutate policy" ON public.cas_student_portfolio_log;
CREATE POLICY "CAS portfolio log mutate policy" ON public.cas_student_portfolio_log FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "CAS weekly logs select policy" ON public.cas_weekly_logs;
CREATE POLICY "CAS weekly logs select policy" ON public.cas_weekly_logs FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

DROP POLICY IF EXISTS "CAS weekly logs mutate policy" ON public.cas_weekly_logs;
CREATE POLICY "CAS weekly logs mutate policy" ON public.cas_weekly_logs FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "Student portfolios select policy" ON public.student_portfolios;
CREATE POLICY "Student portfolios select policy" ON public.student_portfolios FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

DROP POLICY IF EXISTS "Student portfolios mutate policy" ON public.student_portfolios;
CREATE POLICY "Student portfolios mutate policy" ON public.student_portfolios FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "Portfolios select policy" ON public.portfolios;
CREATE POLICY "Portfolios select policy" ON public.portfolios FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

DROP POLICY IF EXISTS "Portfolios mutate policy" ON public.portfolios;
CREATE POLICY "Portfolios mutate policy" ON public.portfolios FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "Portfolio artifacts select policy" ON public.portfolio_artifacts;
CREATE POLICY "Portfolio artifacts select policy" ON public.portfolio_artifacts FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

DROP POLICY IF EXISTS "Portfolio artifacts mutate policy" ON public.portfolio_artifacts;
CREATE POLICY "Portfolio artifacts mutate policy" ON public.portfolio_artifacts FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

DROP POLICY IF EXISTS "Portfolio evaluations select policy" ON public.portfolio_evaluations;
CREATE POLICY "Portfolio evaluations select policy" ON public.portfolio_evaluations FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher') OR public.is_parent_of(student_id::text));

DROP POLICY IF EXISTS "Portfolio evaluations mutate policy" ON public.portfolio_evaluations;
CREATE POLICY "Portfolio evaluations mutate policy" ON public.portfolio_evaluations FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'teacher'))
WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));

-- Financial Tables: Strictly Admin, Accountant & Cashier (Parents read only own children's fees/transactions/invoices)
DROP POLICY IF EXISTS "Transactions admin policy" ON public.transactions;
DROP POLICY IF EXISTS "Transactions select policy" ON public.transactions;
CREATE POLICY "Transactions select policy" ON public.transactions FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'accountant', 'cashier')
    OR public.is_parent_of(student_id::text)
);

DROP POLICY IF EXISTS "Transactions mutate policy" ON public.transactions;
CREATE POLICY "Transactions mutate policy" ON public.transactions FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant'))
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "Fees select policy" ON public.fees;
CREATE POLICY "Fees select policy" ON public.fees FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'accountant', 'cashier')
    OR public.is_parent_of(student_id::text)
);

DROP POLICY IF EXISTS "Fees mutate policy" ON public.fees;
CREATE POLICY "Fees mutate policy" ON public.fees FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant'))
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "Expenditures policy" ON public.expenditures;
CREATE POLICY "Expenditures policy" ON public.expenditures FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant'))
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "Accounts select policy" ON public.accounts;
CREATE POLICY "Accounts select policy" ON public.accounts FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant', 'cashier'));

DROP POLICY IF EXISTS "Accounts mutate policy" ON public.accounts;
CREATE POLICY "Accounts mutate policy" ON public.accounts FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant'))
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "Vouchers policy" ON public.vouchers;
CREATE POLICY "Vouchers policy" ON public.vouchers FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant'))
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "Voucher items policy" ON public.voucher_items;
CREATE POLICY "Voucher items policy" ON public.voucher_items FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant'))
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "Student invoices select policy" ON public.student_invoices;
CREATE POLICY "Student invoices select policy" ON public.student_invoices FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant', 'cashier') OR public.is_parent_of(student_id::text));

DROP POLICY IF EXISTS "Student invoices mutate policy" ON public.student_invoices;
CREATE POLICY "Student invoices mutate policy" ON public.student_invoices FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant'))
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "Student invoice items select policy" ON public.student_invoice_items;
CREATE POLICY "Student invoice items select policy" ON public.student_invoice_items FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'accountant', 'cashier')
    OR EXISTS (
        SELECT 1 FROM public.student_invoices si
        WHERE si.id = invoice_id AND public.is_parent_of(si.student_id::text)
    )
);

DROP POLICY IF EXISTS "Student invoice items mutate policy" ON public.student_invoice_items;
CREATE POLICY "Student invoice items mutate policy" ON public.student_invoice_items FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant'))
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "Fee payments select policy" ON public.fee_payments;
CREATE POLICY "Fee payments select policy" ON public.fee_payments FOR SELECT TO authenticated
USING (
    public.get_auth_role() IN ('admin', 'accountant', 'cashier')
    OR EXISTS (
        SELECT 1 FROM public.student_invoices si
        WHERE si.id = invoice_id AND public.is_parent_of(si.student_id::text)
    )
);

DROP POLICY IF EXISTS "Fee payments mutate policy" ON public.fee_payments;
CREATE POLICY "Fee payments mutate policy" ON public.fee_payments FOR ALL TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant', 'cashier'))
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant', 'cashier'));

DROP POLICY IF EXISTS "Financial audit logs select policy" ON public.financial_audit_logs;
CREATE POLICY "Financial audit logs select policy" ON public.financial_audit_logs FOR SELECT TO authenticated
USING (public.get_auth_role() IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "Financial audit logs insert policy" ON public.financial_audit_logs;
CREATE POLICY "Financial audit logs insert policy" ON public.financial_audit_logs FOR INSERT TO authenticated
WITH CHECK (public.get_auth_role() IN ('admin', 'accountant', 'cashier'));

-- Notices, Notifications & Messages Policies
DROP POLICY IF EXISTS "Notices select policy" ON public.notices;
CREATE POLICY "Notices select policy" ON public.notices FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Notices mutate policy" ON public.notices;
CREATE POLICY "Notices mutate policy" ON public.notices FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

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

-- Ensure Realtime broadcast publication includes notices, notifications, and messages
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'notices'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notices;
  END IF;
END $$;

-- Automated Server-Side User Profile Creation Trigger
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, role, created_at)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    'parent', -- Strictly default to parent; Admins promoted exclusively via DB
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
