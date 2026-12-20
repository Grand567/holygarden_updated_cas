-- =============================================================================
-- HOLY GARDEN EMIS — PRODUCTION SECURITY & BUGFIX PATCH v2 (10-AGENT AUDIT)
-- Strictly additive & idempotent. Safe on live DBs whether students.id is UUID
-- or legacy TEXT. Zero destructive DDL (no DROP TABLE, DROP COLUMN, TRUNCATE,
-- or DELETE).
-- =============================================================================

-- 1. Non-recursive SECURITY DEFINER helpers (stringified JSON & Class/Grade prefix safe)
CREATE OR REPLACE FUNCTION public.get_auth_role()
RETURNS TEXT AS $$
  SELECT lower(coalesce(role, '')) FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND lower(coalesce(role, '')) = 'admin'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.parent_student_ids()
RETURNS SETOF TEXT AS $$
DECLARE
  v_raw jsonb;
BEGIN
  SELECT assigned_classes INTO v_raw FROM public.profiles WHERE id = auth.uid();
  IF v_raw IS NULL THEN RETURN; END IF;

  -- Unwrap legacy stringified JSON stored inside a JSONB column
  IF jsonb_typeof(v_raw) = 'string' THEN
    BEGIN
      v_raw := (v_raw #>> '{}')::jsonb;
    EXCEPTION WHEN OTHERS THEN
      RETURN;
    END;
  END IF;

  IF jsonb_typeof(v_raw) = 'array' THEN
    RETURN QUERY SELECT jsonb_array_elements_text(v_raw);
  ELSIF jsonb_typeof(v_raw) = 'object' AND (v_raw ? 'studentIds') THEN
    RETURN QUERY SELECT jsonb_array_elements_text(coalesce(v_raw->'studentIds', '[]'::jsonb));
  END IF;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_parent_of(p_student_id TEXT)
RETURNS BOOLEAN AS $$
  SELECT p_student_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.parent_student_ids() pid WHERE pid = p_student_id
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Normalize "Grade 1" / "Class 1" / "1" identically to JS normalizeClassName()
CREATE OR REPLACE FUNCTION public.norm_class_key(p_class TEXT)
RETURNS TEXT AS $$
  SELECT lower(
    regexp_replace(
      regexp_replace(coalesce(p_class, ''), '\m(class|grade|sec|section)\M', '', 'gi'),
      '[^a-zA-Z0-9]', '', 'g'
    )
  );
$$ LANGUAGE sql IMMUTABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.parent_has_class(p_class TEXT)
RETURNS BOOLEAN AS $$
  SELECT p_class IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id::text IN (SELECT public.parent_student_ids())
      AND public.norm_class_key(s.class) <> ''
      AND public.norm_class_key(s.class) = public.norm_class_key(p_class)
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- 2. Restricted teacher directory RPC for authenticated users (parents need
--    homeroom teacher name/class assignments for Leave requests & CAS without
--    exposing emails/salaries/parent profiles)
CREATE OR REPLACE FUNCTION public.get_teacher_directory()
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  mobile TEXT,
  description TEXT,
  assigned_classes JSONB
) AS $$
  SELECT p.id, p.full_name, p.mobile, p.description, p.assigned_classes
  FROM public.profiles p
  WHERE lower(coalesce(p.role, '')) = 'teacher'
  ORDER BY p.full_name NULLS LAST;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_teacher_directory() TO authenticated;

-- 3. Pre-login notices board: allow anon to read ONLY active notices
DO $$ BEGIN
  IF to_regclass('public.notices') IS NOT NULL THEN
    ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Notices anon active select" ON public.notices;
    CREATE POLICY "Notices anon active select" ON public.notices
      FOR SELECT TO anon
      USING (is_active = true);
    DROP POLICY IF EXISTS "Notices select policy" ON public.notices;
    CREATE POLICY "Notices select policy" ON public.notices
      FOR SELECT TO authenticated
      USING (public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier') OR is_active = true);
  END IF;
END $$;

-- 4. Fix NULL/empty target_type cross-parent leak & check recipient_id on messages
DO $$ BEGIN
  IF to_regclass('public.notifications') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Notifications select policy" ON public.notifications;
    CREATE POLICY "Notifications select policy" ON public.notifications FOR SELECT TO authenticated
    USING (
      public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier')
      OR (lower(coalesce(target_type, '')) IN ('school', 'all', 'everyone', 'public'))
      OR (lower(coalesce(target_type, '')) = 'class' AND public.parent_has_class(target_value))
      OR (lower(coalesce(target_type, '')) IN ('individual', 'student', 'parent') AND (target_value = auth.uid()::text OR public.is_parent_of(target_value)))
    );
  END IF;

  IF to_regclass('public.messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Messages select policy" ON public.messages;
    CREATE POLICY "Messages select policy" ON public.messages FOR SELECT TO authenticated
    USING (
      public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier')
      OR sender_id = auth.uid()
      OR (lower(coalesce(target_type, '')) IN ('school', 'all', 'everyone', 'public'))
      OR (lower(coalesce(target_type, '')) = 'class' AND public.parent_has_class(target_value))
      OR (lower(coalesce(target_type, '')) IN ('individual', 'student', 'parent') AND (
            target_value = auth.uid()::text
            OR recipient_id::text = auth.uid()::text
            OR public.is_parent_of(target_value)
            OR public.is_parent_of(recipient_id::text)
         ))
    );
  END IF;
END $$;

-- 5. Enable RLS on subjects & teacher_activity (previously unguarded)
DO $$ BEGIN
  IF to_regclass('public.subjects') IS NOT NULL THEN
    ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Subjects read authenticated" ON public.subjects;
    CREATE POLICY "Subjects read authenticated" ON public.subjects FOR SELECT TO authenticated USING (true);
    DROP POLICY IF EXISTS "Subjects mutate admin" ON public.subjects;
    CREATE POLICY "Subjects mutate admin" ON public.subjects FOR ALL TO authenticated
      USING (public.get_auth_role() IN ('admin', 'teacher'))
      WITH CHECK (public.get_auth_role() = 'admin');
  END IF;

  IF to_regclass('public.teacher_activity') IS NOT NULL THEN
    ALTER TABLE public.teacher_activity ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Teacher activity select staff" ON public.teacher_activity;
    CREATE POLICY "Teacher activity select staff" ON public.teacher_activity FOR SELECT TO authenticated
      USING (public.get_auth_role() IN ('admin', 'teacher'));
    DROP POLICY IF EXISTS "Teacher activity insert staff" ON public.teacher_activity;
    CREATE POLICY "Teacher activity insert staff" ON public.teacher_activity FOR INSERT TO authenticated
      WITH CHECK (public.get_auth_role() IN ('admin', 'teacher', 'accountant', 'cashier'));
    DROP POLICY IF EXISTS "Teacher activity delete admin" ON public.teacher_activity;
    CREATE POLICY "Teacher activity delete admin" ON public.teacher_activity FOR DELETE TO authenticated
      USING (public.get_auth_role() = 'admin');
  END IF;
END $$;

-- 6. Tighten leave_applications & parent_complaints INSERT/UPDATE/DELETE policies
DO $$ BEGIN
  IF to_regclass('public.leave_applications') IS NOT NULL THEN
    ALTER TABLE public.leave_applications ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Leave applications insert policy" ON public.leave_applications;
    CREATE POLICY "Leave applications insert policy" ON public.leave_applications FOR INSERT TO authenticated
    WITH CHECK (
      public.get_auth_role() IN ('admin', 'teacher')
      OR (
        parent_id = auth.uid()
        AND coalesce(lower(status), 'pending') = 'pending'
        AND public.is_parent_of(student_id::text)
      )
    );
    DROP POLICY IF EXISTS "Leave applications mutate policy" ON public.leave_applications;
    CREATE POLICY "Leave applications mutate policy" ON public.leave_applications FOR UPDATE TO authenticated
    USING (
      public.get_auth_role() = 'admin'
      OR (public.get_auth_role() = 'teacher' AND target_teacher_id = auth.uid())
    )
    WITH CHECK (
      public.get_auth_role() = 'admin'
      OR (public.get_auth_role() = 'teacher' AND target_teacher_id = auth.uid())
    );
    DROP POLICY IF EXISTS "Leave applications delete policy" ON public.leave_applications;
    CREATE POLICY "Leave applications delete policy" ON public.leave_applications FOR DELETE TO authenticated
    USING (
      public.get_auth_role() = 'admin'
      OR (public.get_auth_role() = 'teacher' AND target_teacher_id = auth.uid())
    );
  END IF;

  IF to_regclass('public.parent_complaints') IS NOT NULL THEN
    ALTER TABLE public.parent_complaints ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Parents can insert their own complaints" ON public.parent_complaints;
    CREATE POLICY "Parents can insert their own complaints" ON public.parent_complaints FOR INSERT TO authenticated
    WITH CHECK (
      parent_id = auth.uid()
      AND coalesce(lower(status), 'pending') = 'pending'
      AND length(trim(coalesce(message, ''))) > 0
      AND (public.get_auth_role() = 'admin' OR public.is_parent_of(student_id::text))
    );
  END IF;
END $$;

-- 7. CAS tables RLS (missing from patch v1)
DO $$
DECLARE t TEXT;
BEGIN
  IF to_regclass('public.cas_learning_outcomes') IS NOT NULL THEN
    ALTER TABLE public.cas_learning_outcomes ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "cas_outcomes_select" ON public.cas_learning_outcomes;
    CREATE POLICY "cas_outcomes_select" ON public.cas_learning_outcomes FOR SELECT TO authenticated USING (true);
    DROP POLICY IF EXISTS "cas_outcomes_mutate" ON public.cas_learning_outcomes;
    CREATE POLICY "cas_outcomes_mutate" ON public.cas_learning_outcomes FOR ALL TO authenticated
      USING (public.get_auth_role() IN ('admin', 'teacher'))
      WITH CHECK (public.get_auth_role() IN ('admin', 'teacher'));
  END IF;

  FOREACH t IN ARRAY ARRAY['cas_student_portfolio_log', 'cas_weekly_logs'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select_policy', t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.get_auth_role() IN (''admin'',''teacher'') OR public.is_parent_of(student_id::text))', t || '_select_policy', t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_mutate_policy', t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.get_auth_role() IN (''admin'',''teacher'')) WITH CHECK (public.get_auth_role() IN (''admin'',''teacher''))', t || '_mutate_policy', t);
    END IF;
  END LOOP;
END $$;

-- 8. Cashier RLS tightening: hide expenditures (payroll JSON) from cashiers
DO $$ BEGIN
  IF to_regclass('public.expenditures') IS NOT NULL THEN
    DROP POLICY IF EXISTS acct_read ON public.expenditures;
    CREATE POLICY acct_read ON public.expenditures FOR SELECT TO authenticated
      USING (public.get_auth_role() IN ('admin', 'accountant'));
  END IF;
END $$;

-- 9. Pin SET search_path on SECURITY DEFINER trigger functions
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'log_financial_audit') THEN
    EXECUTE 'ALTER FUNCTION public.log_financial_audit() SET search_path = public';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'handle_new_user') THEN
    EXECUTE 'ALTER FUNCTION public.handle_new_user() SET search_path = public';
  END IF;
END $$;

-- 10. Accounting RPC fixes (only applied if accounting_phase1 is installed)
DO $$ BEGIN
  IF to_regclass('public.vouchers') IS NOT NULL THEN
    EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.post_voucher(
      p_type TEXT, p_date_ad DATE, p_date_bs TEXT, p_narration TEXT, p_items JSONB,
      p_source_type TEXT DEFAULT NULL, p_source_id UUID DEFAULT NULL
    ) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $body$
    DECLARE
      v_fy UUID; v_id UUID; v_no INT; it JSONB; v_dr NUMERIC := 0; v_cr NUMERIC := 0;
      v_cnt INT := 0; v_acc UUID; v_d NUMERIC; v_c NUMERIC;
    BEGIN
      PERFORM public.acct_require(ARRAY['admin','accountant','cashier']);
      -- Strict OR: cashier may ONLY post RECEIPT vouchers whose source_type is fee_payment
      IF public.acct_role() = 'cashier' AND (upper(p_type) <> 'RECEIPT' OR coalesce(p_source_type,'') <> 'fee_payment') THEN
        RAISE EXCEPTION 'Cashier can only post fee receipts' USING ERRCODE = '42501';
      END IF;
      PERFORM public.acct_assert_open(p_date_ad);
      IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Voucher items must be an array';
      END IF;
      v_fy := public.acct_fiscal_year(p_date_ad);

      FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        v_d := coalesce((it->>'debit')::NUMERIC, 0);
        v_c := coalesce((it->>'credit')::NUMERIC, 0);
        IF v_d < 0 OR v_c < 0 THEN RAISE EXCEPTION 'Debit and credit amounts must be non-negative'; END IF;
        IF v_d > 0 AND v_c > 0 THEN RAISE EXCEPTION 'A line item cannot have both debit and credit > 0'; END IF;
        v_dr := v_dr + v_d;
        v_cr := v_cr + v_c;
        v_cnt := v_cnt + 1;
      END LOOP;
      IF v_cnt < 2 THEN RAISE EXCEPTION 'A voucher needs at least 2 lines'; END IF;
      IF round(v_dr,2) <> round(v_cr,2) OR v_dr <= 0 THEN
        RAISE EXCEPTION 'Voucher not balanced: debit % <> credit %', v_dr, v_cr;
      END IF;

      v_no := public.next_doc_no(v_fy, upper(p_type));
      INSERT INTO public.vouchers(fiscal_year_id, voucher_number, voucher_type, date_ad, date_bs, narration, created_by, source_type, source_id)
      VALUES (v_fy, left(upper(p_type),3) || '-' || lpad(v_no::TEXT, 5, '0'), upper(p_type)::voucher_type_enum,
              p_date_ad, coalesce(p_date_bs, p_date_ad::TEXT), p_narration, auth.uid(), p_source_type, p_source_id)
      RETURNING id INTO v_id;

      FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        v_d := coalesce((it->>'debit')::NUMERIC, 0);
        v_c := coalesce((it->>'credit')::NUMERIC, 0);
        IF v_d = 0 AND v_c = 0 THEN CONTINUE; END IF;
        v_acc := coalesce(NULLIF(it->>'account_id','')::UUID, public.acct_account_id(it->>'account_code'));
        INSERT INTO public.voucher_items(voucher_id, account_id, debit_amount, credit_amount, remarks)
        VALUES (v_id, v_acc, v_d, v_c, it->>'remarks');
      END LOOP;
      RETURN v_id;
    END $body$;
    $fn$;

    EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.reverse_voucher(p_voucher_id UUID, p_reason TEXT) RETURNS UUID
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $body$
    DECLARE v RECORD; v_items JSONB; v_new UUID;
    BEGIN
      PERFORM public.acct_require(ARRAY['admin','accountant']);
      IF p_voucher_id IS NULL THEN RETURN NULL; END IF;
      IF coalesce(trim(p_reason),'') = '' THEN RAISE EXCEPTION 'Reason is required'; END IF;
      SELECT * INTO v FROM public.vouchers WHERE id = p_voucher_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Voucher not found'; END IF;
      IF v.is_cancelled THEN RETURN NULL; END IF;
      IF coalesce(v.status,'') = 'reversal' THEN RAISE EXCEPTION 'Cannot reverse a reversal voucher'; END IF;
      PERFORM public.acct_assert_open(v.date_ad);
      SELECT jsonb_agg(jsonb_build_object('account_id', account_id, 'debit', credit_amount, 'credit', debit_amount, 'remarks', 'Reversal'))
        INTO v_items FROM public.voucher_items WHERE voucher_id = p_voucher_id;
      v_new := public.post_voucher('JOURNAL', current_date, NULL, 'REVERSAL of ' || v.voucher_number || ': ' || p_reason, v_items, 'reversal', p_voucher_id);
      UPDATE public.vouchers SET status = 'reversal', reversal_ref_id = p_voucher_id WHERE id = v_new;
      PERFORM set_config('acct.allow_flag_update', 'on', true);
      UPDATE public.vouchers SET is_cancelled = true, cancelled_reason = p_reason WHERE id = p_voucher_id;
      RETURN v_new;
    END $body$;
    $fn$;

    -- Fix LIMIT wrapping in run_readonly_sql (exact parameter name `query` matching accounting_phase1.sql)
    EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.run_readonly_sql(query TEXT) RETURNS JSONB
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $body$
    DECLARE q TEXT := regexp_replace(trim(query), ';+\s*$', ''); r JSONB;
    BEGIN
      PERFORM public.acct_require(ARRAY['admin']);
      IF q !~* '^(select|with)\s' OR q ~ ';' THEN
        RAISE EXCEPTION 'Only a single SELECT statement is allowed';
      END IF;
      IF q ~* '\m(insert|update|delete|drop|alter|truncate|grant|revoke|create|copy|call|do|pg_read_file|pg_sleep|set_config)\M' THEN
        RAISE EXCEPTION 'Write keywords are not allowed in the console';
      END IF;
      SET LOCAL transaction_read_only = on;
      EXECUTE 'SELECT coalesce(jsonb_agg(t), ''[]''::jsonb) FROM (SELECT * FROM (' || q || ') _sub LIMIT 1000) t' INTO r;
      RETURN r;
    END $body$;
    $fn$;
  END IF;

  -- Reject carried_forward bills in collect_fee_payment & submit_online_payment
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'submit_online_payment') THEN
    EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.submit_online_payment(p_fee_id UUID, p_amount NUMERIC, p_reference TEXT, p_payer TEXT DEFAULT NULL)
    RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $body$
    DECLARE f public.fees%ROWTYPE; v_id UUID;
    BEGIN
      IF coalesce(trim(p_reference),'') = '' THEN RAISE EXCEPTION 'FonePay reference is required'; END IF;
      SELECT * INTO f FROM public.fees WHERE id = p_fee_id;
      IF NOT FOUND OR f.status IN ('voided','reversal','carried_forward') THEN RAISE EXCEPTION 'Bill not found or closed'; END IF;
      IF NOT (public.acct_role() IN ('admin','accountant','cashier') OR public.is_parent_of(f.student_id::text)) THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
      END IF;
      IF p_amount <= 0 OR p_amount > (coalesce(f.total_fee, 0) - coalesce(f.paid_amount, 0)) + 0.001 THEN
        RAISE EXCEPTION 'Invalid amount';
      END IF;
      INSERT INTO public.online_payments (fee_id, student_id, amount, reference, payer_name, submitted_by)
      VALUES (p_fee_id, f.student_id, p_amount, trim(p_reference), p_payer, auth.uid()) RETURNING id INTO v_id;
      INSERT INTO public.notifications (title, body, type, target_type, target_value)
      VALUES ('Online Payment Claim', 'FonePay ref ' || trim(p_reference) || ' for Rs. ' || p_amount, 'payment', 'role', 'accountant');
      RETURN v_id;
    END $body$;
    $fn$;
  END IF;
END $$;

-- 11. Harden device_tokens metadata trigger (stringified JSON & teacher assignment objects)
CREATE OR REPLACE FUNCTION public.enforce_device_token_metadata()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT;
  v_assigned jsonb;
  v_sids TEXT[] := '{}';
  v_sclasses TEXT[] := '{}';
  v_tclasses TEXT[] := '{}';
  v_arr jsonb := '[]'::jsonb;
BEGIN
  NEW.user_id := auth.uid();
  IF NEW.user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register device token';
  END IF;

  SELECT lower(coalesce(role, 'parent')), assigned_classes
    INTO v_role, v_assigned
  FROM public.profiles WHERE id = NEW.user_id;

  IF v_assigned IS NOT NULL AND jsonb_typeof(v_assigned) = 'string' THEN
    BEGIN v_assigned := (v_assigned #>> '{}')::jsonb; EXCEPTION WHEN OTHERS THEN v_assigned := NULL; END;
  END IF;

  IF v_role = 'parent' AND v_assigned IS NOT NULL THEN
    IF jsonb_typeof(v_assigned) = 'array' THEN
      v_arr := v_assigned;
    ELSIF jsonb_typeof(v_assigned) = 'object' AND (v_assigned ? 'studentIds') THEN
      v_arr := coalesce(v_assigned->'studentIds', '[]'::jsonb);
    END IF;
    SELECT coalesce(array_agg(DISTINCT elem), '{}') INTO v_sids
    FROM jsonb_array_elements_text(v_arr) AS elem WHERE elem IS NOT NULL AND trim(elem) <> '';
    IF array_length(v_sids, 1) > 0 THEN
      SELECT coalesce(array_agg(DISTINCT s.class), '{}') INTO v_sclasses
      FROM public.students s WHERE s.id::text = ANY(v_sids) AND s.class IS NOT NULL;
    END IF;
  ELSIF v_role = 'teacher' AND v_assigned IS NOT NULL THEN
    IF jsonb_typeof(v_assigned) = 'object' AND (v_assigned ? 'assignments') THEN
      v_arr := coalesce(v_assigned->'assignments', '[]'::jsonb);
    ELSIF jsonb_typeof(v_assigned) = 'array' THEN
      v_arr := v_assigned;
    END IF;
    SELECT coalesce(array_agg(DISTINCT cls), '{}') INTO v_tclasses
    FROM (
      SELECT CASE
        WHEN jsonb_typeof(elem) = 'object' THEN elem->>'className'
        WHEN jsonb_typeof(elem) = 'string' THEN trim(both '"' from elem::text)
        ELSE NULL
      END AS cls
      FROM jsonb_array_elements(v_arr) AS elem
    ) sub
    WHERE cls IS NOT NULL AND trim(cls) <> '';
  END IF;

  NEW.role := coalesce(v_role, 'parent');
  NEW.student_ids := v_sids;
  NEW.student_classes := v_sclasses;
  NEW.teacher_classes := v_tclasses;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 12. Missing unique indexes (safe skip if legacy duplicates exist)
DO $$ BEGIN
  IF to_regclass('public.cas_weekly_logs') IS NOT NULL THEN
    BEGIN
      CREATE UNIQUE INDEX IF NOT EXISTS ux_cas_weekly_logs_student_term_week
        ON public.cas_weekly_logs(student_id, term_id, week_number);
    EXCEPTION WHEN unique_violation THEN
      RAISE NOTICE 'Skipped ux_cas_weekly_logs_student_term_week due to existing duplicates';
    END;
  END IF;

  IF to_regclass('public.student_practical_marks') IS NOT NULL THEN
    BEGIN
      CREATE UNIQUE INDEX IF NOT EXISTS ux_student_practical_marks_stu_sub_term
        ON public.student_practical_marks(student_id, subject_id, term_id);
    EXCEPTION WHEN unique_violation THEN
      RAISE NOTICE 'Skipped ux_student_practical_marks_stu_sub_term due to existing duplicates';
    END;
  END IF;
END $$;
