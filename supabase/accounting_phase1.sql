-- =====================================================================
-- HOLY GARDEN EMIS — ACCOUNTING PHASE 1 (Foundation)
-- Run once in Supabase SQL Editor. Safe to re-run (idempotent).
--
-- Fixes:
--   1. Single ledger: fee bills, fee payments, expenses post balanced vouchers
--      automatically, inside one DB transaction (server-side RPCs).
--   2. Debit = Credit enforced by a deferred constraint trigger.
--   3. Period lock + closed fiscal years block back-dated edits.
--   4. Sequential receipt / bill / voucher numbers generated in the DB.
--   5. Audit log on all money tables (old/new row, user, time).
--   6. Roles: admin, accountant, cashier (cashier collects, cannot void/edit).
--   7. Offline-safe: client_ref makes queued payments idempotent.
--   8. Private storage bucket for expense receipts (replaces Imgur).
--   9. FonePay QR: parent-submitted payment references, accountant verifies.
--  10. SQL console limited to read-only SELECT for admin.
-- =====================================================================

-- ---------- 0. Enum / reference data ----------
ALTER TYPE account_type_enum ADD VALUE IF NOT EXISTS 'INCOME';

-- ---------- 1. Columns ----------
ALTER TABLE public.vouchers       ADD COLUMN IF NOT EXISTS source_type TEXT;
ALTER TABLE public.vouchers       ADD COLUMN IF NOT EXISTS source_id   UUID;
ALTER TABLE public.transactions   ADD COLUMN IF NOT EXISTS voucher_id  UUID REFERENCES public.vouchers(id);
ALTER TABLE public.transactions   ADD COLUMN IF NOT EXISTS receipt_no  TEXT;
ALTER TABLE public.transactions   ADD COLUMN IF NOT EXISTS client_ref  TEXT;
ALTER TABLE public.transactions   ADD COLUMN IF NOT EXISTS payment_ref TEXT;
ALTER TABLE public.transactions   ADD COLUMN IF NOT EXISTS void_reason TEXT;
ALTER TABLE public.transactions   ADD COLUMN IF NOT EXISTS status      TEXT DEFAULT 'active';
ALTER TABLE public.transactions   ADD COLUMN IF NOT EXISTS reversal_ref_id UUID;
ALTER TABLE public.fees           ADD COLUMN IF NOT EXISTS voucher_id  UUID REFERENCES public.vouchers(id);
ALTER TABLE public.fees           ADD COLUMN IF NOT EXISTS void_reason TEXT;
ALTER TABLE public.expenditures   ADD COLUMN IF NOT EXISTS voucher_id  UUID REFERENCES public.vouchers(id);
ALTER TABLE public.expenditures   ADD COLUMN IF NOT EXISTS receipt_path TEXT;
ALTER TABLE public.expenditures   ADD COLUMN IF NOT EXISTS void_reason TEXT;
ALTER TABLE public.expenditures   ADD COLUMN IF NOT EXISTS client_ref  TEXT;
ALTER TABLE public.expenditures   ADD COLUMN IF NOT EXISTS status      TEXT DEFAULT 'active';
ALTER TABLE public.expenditures   ADD COLUMN IF NOT EXISTS reversal_ref_id UUID;
CREATE UNIQUE INDEX IF NOT EXISTS ux_transactions_client_ref ON public.transactions(client_ref) WHERE client_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_expenditures_client_ref ON public.expenditures(client_ref) WHERE client_ref IS NOT NULL;

-- ---------- 2. Settings, sequences, audit, online payments ----------
CREATE TABLE IF NOT EXISTS public.accounting_settings (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    lock_until DATE,                         -- no posting/editing on or before this date
    fonepay_qr_url TEXT,                      -- school's FonePay merchant QR image (data URL or https)
    fonepay_merchant_name TEXT,
    school_pan TEXT,
    updated_at TIMESTAMPTZ DEFAULT now()
);
INSERT INTO public.accounting_settings(id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.doc_sequences (
    fiscal_year_id UUID NOT NULL REFERENCES public.fiscal_years(id),
    doc_type TEXT NOT NULL,                   -- 'RCPT', 'BILL', 'RECEIPT', 'PAYMENT', 'JOURNAL', ...
    last_no INT NOT NULL DEFAULT 0,
    PRIMARY KEY (fiscal_year_id, doc_type)
);

CREATE TABLE IF NOT EXISTS public.audit_log (
    id BIGSERIAL PRIMARY KEY,
    table_name TEXT NOT NULL,
    row_id TEXT,
    action TEXT NOT NULL,
    old_data JSONB,
    new_data JSONB,
    changed_by UUID DEFAULT auth.uid(),
    changed_at TIMESTAMPTZ DEFAULT now()
);

-- Match public.students(id) type dynamically (supports both UUID schema.sql and legacy TEXT production DBs)
DO $$
DECLARE v_stu_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod)
    INTO v_stu_type
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'students' AND a.attname = 'id' AND NOT a.attisdropped;

  v_stu_type := coalesce(v_stu_type, 'text');

  EXECUTE format($f$
    CREATE TABLE IF NOT EXISTS public.online_payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fee_id UUID NOT NULL REFERENCES public.fees(id) ON DELETE CASCADE,
        student_id %s NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
        amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
        gateway TEXT NOT NULL DEFAULT 'FonePay',
        reference TEXT NOT NULL,
        payer_name TEXT,
        submitted_by UUID DEFAULT auth.uid(),
        status TEXT NOT NULL DEFAULT 'pending',
        reviewed_by UUID,
        reviewed_at TIMESTAMPTZ,
        reject_reason TEXT,
        transaction_id UUID REFERENCES public.transactions(id),
        created_at TIMESTAMPTZ DEFAULT now()
    );
  $f$, v_stu_type);
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS ux_online_payments_ref ON public.online_payments(gateway, reference);

-- ---------- 3. Default accounts needed for auto-posting ----------
INSERT INTO public.accounts(code, name_en, account_type, is_group) VALUES
 ('1000','Current Assets','ASSET',true),
 ('2000','Current Liabilities','LIABILITY',true),
 ('4000','Educational Revenue','INCOME',true),
 ('5000','Operating Expenses','EXPENSE',true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.accounts(code, name_en, account_type, parent_id)
SELECT v.code, v.name, v.t::account_type_enum, (SELECT id FROM public.accounts WHERE code = v.p)
FROM (VALUES
 ('1010','Cash in Hand','ASSET','1000'),
 ('1020','Bank Account','ASSET','1000'),
 ('1030','Accounts Receivable (Fees)','ASSET','1000'),
 ('1040','FonePay Clearing','ASSET','1000'),
 ('4010','Tuition Fees','INCOME','4000'),
 ('5010','Staff Salaries','EXPENSE','5000'),
 ('5030','Electricity & Water','EXPENSE','5000'),
 ('5040','Rent','EXPENSE','5000'),
 ('5050','Stationery','EXPENSE','5000'),
 ('5060','Maintenance','EXPENSE','5000'),
 ('5070','Marketing','EXPENSE','5000'),
 ('5090','Miscellaneous Expenses','EXPENSE','5000')
) AS v(code,name,t,p)
ON CONFLICT (code) DO NOTHING;

-- ---------- 4. Helpers ----------
CREATE OR REPLACE FUNCTION public.acct_role() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT lower(coalesce(role,'')) FROM public.profiles WHERE id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.acct_require(roles TEXT[]) RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.acct_role() = ANY(roles)) THEN
    RAISE EXCEPTION 'Permission denied: requires role %', array_to_string(roles, '/') USING ERRCODE = '42501';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.acct_account_id(p_code TEXT) RETURNS UUID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v UUID;
BEGIN
  SELECT id INTO v FROM public.accounts WHERE code = p_code;
  IF v IS NULL THEN RAISE EXCEPTION 'Account % missing from Chart of Accounts', p_code; END IF;
  RETURN v;
END $$;

-- Cash/Bank account for a payment method
CREATE OR REPLACE FUNCTION public.acct_method_account(p_method TEXT) RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.acct_account_id(CASE
    WHEN lower(coalesce(p_method,'cash')) = 'cash' THEN '1010'
    WHEN lower(p_method) LIKE 'fonepay%' THEN '1040'
    ELSE '1020' END)
$$;

-- Expense account for an expense category
CREATE OR REPLACE FUNCTION public.acct_expense_account(p_category TEXT) RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.acct_account_id(CASE lower(coalesce(p_category,''))
    WHEN 'salary' THEN '5010' WHEN 'utilities' THEN '5030' WHEN 'rent' THEN '5040'
    WHEN 'stationery' THEN '5050' WHEN 'maintenance' THEN '5060' WHEN 'marketing' THEN '5070'
    ELSE '5090' END)
$$;

CREATE OR REPLACE FUNCTION public.acct_fiscal_year(p_date DATE) RETURNS UUID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v UUID; v_closed BOOLEAN;
BEGIN
  SELECT id, is_closed INTO v, v_closed FROM public.fiscal_years
   WHERE p_date BETWEEN start_date_ad AND end_date_ad ORDER BY start_date_ad DESC LIMIT 1;
  IF v IS NULL THEN RAISE EXCEPTION 'No fiscal year covers date %. Create it in Accounting > Fiscal Years.', p_date; END IF;
  IF v_closed THEN RAISE EXCEPTION 'Fiscal year for % is closed.', p_date; END IF;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.acct_assert_open(p_date DATE) RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lock DATE;
BEGIN
  SELECT lock_until INTO v_lock FROM public.accounting_settings WHERE id = 1;
  IF v_lock IS NOT NULL AND p_date <= v_lock THEN
    RAISE EXCEPTION 'Period locked: entries on or before % cannot be posted or changed.', v_lock USING ERRCODE = '42501';
  END IF;
  PERFORM public.acct_fiscal_year(p_date);
END $$;

CREATE OR REPLACE FUNCTION public.next_doc_no(p_fy UUID, p_type TEXT) RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INT;
BEGIN
  INSERT INTO public.doc_sequences(fiscal_year_id, doc_type, last_no) VALUES (p_fy, p_type, 1)
  ON CONFLICT (fiscal_year_id, doc_type) DO UPDATE SET last_no = doc_sequences.last_no + 1
  RETURNING last_no INTO n;
  RETURN n;
END $$;

-- ---------- 5. Core posting function ----------
-- p_items: [{ "account_id": uuid | null, "account_code": "1010" | null, "debit": 0, "credit": 0, "remarks": "" }]
CREATE OR REPLACE FUNCTION public.post_voucher(
  p_type TEXT, p_date_ad DATE, p_date_bs TEXT, p_narration TEXT, p_items JSONB,
  p_source_type TEXT DEFAULT NULL, p_source_id UUID DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_fy UUID; v_id UUID; v_no INT; it JSONB; v_dr NUMERIC := 0; v_cr NUMERIC := 0; v_cnt INT := 0; v_acc UUID;
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant','cashier']);
  IF public.acct_role() = 'cashier' AND (upper(p_type) <> 'RECEIPT' OR coalesce(p_source_type,'') <> 'fee_payment') THEN
    RAISE EXCEPTION 'Cashier can only post fee receipts' USING ERRCODE = '42501';
  END IF;
  PERFORM public.acct_assert_open(p_date_ad);
  v_fy := public.acct_fiscal_year(p_date_ad);

  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF coalesce((it->>'debit')::NUMERIC, 0) < 0 OR coalesce((it->>'credit')::NUMERIC, 0) < 0 THEN
      RAISE EXCEPTION 'Debit and credit amounts must be non-negative';
    END IF;
    IF coalesce((it->>'debit')::NUMERIC, 0) > 0 AND coalesce((it->>'credit')::NUMERIC, 0) > 0 THEN
      RAISE EXCEPTION 'A line item cannot have both debit and credit > 0';
    END IF;
    v_dr := v_dr + coalesce((it->>'debit')::NUMERIC, 0);
    v_cr := v_cr + coalesce((it->>'credit')::NUMERIC, 0);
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
    v_acc := coalesce(NULLIF(it->>'account_id','')::UUID, public.acct_account_id(it->>'account_code'));
    INSERT INTO public.voucher_items(voucher_id, account_id, debit_amount, credit_amount, remarks)
    VALUES (v_id, v_acc, coalesce((it->>'debit')::NUMERIC,0), coalesce((it->>'credit')::NUMERIC,0), it->>'remarks');
  END LOOP;
  RETURN v_id;
END $$;

-- Reverse an existing voucher (mirror entry), mark original cancelled
CREATE OR REPLACE FUNCTION public.reverse_voucher(p_voucher_id UUID, p_reason TEXT) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v RECORD; v_items JSONB; v_new UUID;
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant']);
  IF p_voucher_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v FROM public.vouchers WHERE id = p_voucher_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Voucher not found'; END IF;
  IF v.is_cancelled THEN RETURN NULL; END IF;
  IF coalesce(v.status,'') = 'reversal' THEN RAISE EXCEPTION 'Cannot reverse a reversal voucher'; END IF;
  PERFORM public.acct_assert_open(v.date_ad);
  SELECT jsonb_agg(jsonb_build_object('account_id', account_id, 'debit', credit_amount, 'credit', debit_amount, 'remarks', 'Reversal'))
    INTO v_items FROM public.voucher_items WHERE voucher_id = p_voucher_id;
  v_new := public.post_voucher('JOURNAL', current_date, NULL, 'REVERSAL of ' || v.voucher_number || ': ' || p_reason, v_items, 'reversal', p_voucher_id);
  UPDATE public.vouchers SET status = 'reversal', reversal_ref_id = p_voucher_id WHERE id = v_new;
  -- allowed: flag-only update on original (not amounts)
  PERFORM set_config('acct.allow_flag_update', 'on', true);
  UPDATE public.vouchers SET is_cancelled = true, cancelled_reason = p_reason WHERE id = p_voucher_id;
  RETURN v_new;
END $$;

-- ---------- 6. Business RPCs ----------
CREATE OR REPLACE FUNCTION public.create_fee_bill(
  p_student_id TEXT, p_description TEXT, p_amount NUMERIC, p_date_bs TEXT DEFAULT NULL, p_due_date TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_fee UUID; v_fy UUID; v_no INT; v_vid UUID; v_col_type TEXT;
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant']);
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Amount must be positive'; END IF;
  PERFORM public.acct_assert_open(current_date);
  v_fy := public.acct_fiscal_year(current_date);
  v_no := public.next_doc_no(v_fy, 'BILL');

  SELECT format_type(a.atttypid, a.atttypmod) INTO v_col_type
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'fees' AND a.attname = 'student_id' AND NOT a.attisdropped;

  IF v_col_type = 'uuid' THEN
    EXECUTE 'INSERT INTO public.fees(student_id, term_or_month, total_fee, paid_amount, status, bill_no, date_bs, date_ad, due_date)
             VALUES ($1::uuid, $2, $3, 0, ''Pending'', $4, $5, $6, $7) RETURNING id'
      INTO v_fee USING p_student_id, p_description, p_amount, v_no, p_date_bs, current_date::TEXT, p_due_date;
  ELSE
    INSERT INTO public.fees(student_id, term_or_month, total_fee, paid_amount, status, bill_no, date_bs, date_ad, due_date)
    VALUES (p_student_id, p_description, p_amount, 0, 'Pending', v_no, p_date_bs, current_date::TEXT, p_due_date)
    RETURNING id INTO v_fee;
  END IF;

  v_vid := public.post_voucher('JOURNAL', current_date, p_date_bs, 'Fee bill #' || v_no || ': ' || p_description,
    jsonb_build_array(
      jsonb_build_object('account_code','1030','debit',p_amount,'credit',0),
      jsonb_build_object('account_code','4010','debit',0,'credit',p_amount)),
    'fee_bill', v_fee);
  UPDATE public.fees SET voucher_id = v_vid WHERE id = v_fee;
  RETURN jsonb_build_object('fee_id', v_fee, 'bill_no', v_no, 'voucher_id', v_vid);
END $$;

CREATE OR REPLACE FUNCTION public.collect_fee_payment(
  p_fee_id UUID, p_amount NUMERIC, p_method TEXT, p_payment_ref TEXT DEFAULT NULL,
  p_client_ref TEXT DEFAULT NULL, p_date_bs TEXT DEFAULT NULL, p_paid_on DATE DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f RECORD; v_tx UUID; v_fy UUID; v_no INT; v_vid UUID; v_paid NUMERIC; v_existing RECORD; v_date DATE;
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant','cashier']);
  -- Idempotency for offline queue: same client_ref -> return the earlier result
  IF p_client_ref IS NOT NULL THEN
    SELECT id, receipt_no, voucher_id INTO v_existing FROM public.transactions WHERE client_ref = p_client_ref;
    IF FOUND THEN
      RETURN jsonb_build_object('transaction_id', v_existing.id, 'receipt_no', v_existing.receipt_no, 'voucher_id', v_existing.voucher_id, 'duplicate', true);
    END IF;
  END IF;
  v_date := coalesce(p_paid_on, current_date);
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Amount must be positive'; END IF;
  SELECT * INTO f FROM public.fees WHERE id = p_fee_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bill not found'; END IF;
  IF f.status IN ('voided','reversal','carried_forward') THEN RAISE EXCEPTION 'Bill is closed or voided'; END IF;
  IF p_amount > (coalesce(f.total_fee, 0) - coalesce(f.paid_amount, 0)) + 0.001 THEN
    RAISE EXCEPTION 'Amount % exceeds balance due %', p_amount, (coalesce(f.total_fee, 0) - coalesce(f.paid_amount, 0));
  END IF;
  PERFORM public.acct_assert_open(v_date);
  v_fy := public.acct_fiscal_year(v_date);
  v_no := public.next_doc_no(v_fy, 'RCPT');

  INSERT INTO public.transactions(student_id, fee_id, amount, payment_method, payment_ref, client_ref, received_by,
                                  date_bs, date_ad, receipt_no, voucher_no, description, status)
  VALUES (f.student_id, f.id, p_amount, p_method, p_payment_ref, p_client_ref, auth.uid(),
          p_date_bs, v_date::TEXT, 'RCPT-' || lpad(v_no::TEXT,5,'0'), v_no, f.term_or_month, 'active')
  RETURNING id INTO v_tx;

  v_vid := public.post_voucher('RECEIPT', v_date, p_date_bs,
    'Fee receipt RCPT-' || lpad(v_no::TEXT,5,'0') || ' (' || p_method || ')',
    jsonb_build_array(
      jsonb_build_object('account_id', public.acct_method_account(p_method), 'debit', p_amount, 'credit', 0),
      jsonb_build_object('account_code', '1030', 'debit', 0, 'credit', p_amount)),
    'fee_payment', v_tx);
  UPDATE public.transactions SET voucher_id = v_vid WHERE id = v_tx;

  v_paid := coalesce(f.paid_amount, 0) + p_amount;
  UPDATE public.fees SET paid_amount = v_paid, status = CASE WHEN v_paid >= coalesce(f.total_fee, 0) THEN 'Paid' ELSE 'Partial' END
   WHERE id = f.id;
  RETURN jsonb_build_object('transaction_id', v_tx, 'receipt_no', 'RCPT-' || lpad(v_no::TEXT,5,'0'), 'voucher_id', v_vid);
END $$;

CREATE OR REPLACE FUNCTION public.record_expense(
  p_category TEXT, p_amount NUMERIC, p_description TEXT, p_paid_to TEXT, p_vendor_pan TEXT,
  p_bill_number TEXT, p_method TEXT DEFAULT 'Cash', p_receipt_path TEXT DEFAULT NULL,
  p_client_ref TEXT DEFAULT NULL, p_date_bs TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID; v_vid UUID;
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant']);
  IF p_client_ref IS NOT NULL THEN
    SELECT id, voucher_id INTO v_id, v_vid FROM public.expenditures WHERE client_ref = p_client_ref;
    IF FOUND THEN RETURN jsonb_build_object('expense_id', v_id, 'voucher_id', v_vid, 'duplicate', true); END IF;
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Amount must be positive'; END IF;
  INSERT INTO public.expenditures(date, category, description, amount, payment_method, paid_to, vendor_name, vendor_pan,
                                  bill_number, receipt_path, recorded_by, client_ref, status)
  VALUES (now(), p_category, p_description, p_amount, p_method, p_paid_to, p_paid_to, p_vendor_pan,
          p_bill_number, p_receipt_path, auth.uid(), p_client_ref, 'active')
  RETURNING id INTO v_id;
  v_vid := public.post_voucher('PAYMENT', current_date, p_date_bs,
    'Expense: ' || p_category || coalesce(' - ' || p_paid_to, ''),
    jsonb_build_array(
      jsonb_build_object('account_id', public.acct_expense_account(p_category), 'debit', p_amount, 'credit', 0),
      jsonb_build_object('account_id', public.acct_method_account(p_method), 'debit', 0, 'credit', p_amount)),
    'expense', v_id);
  UPDATE public.expenditures SET voucher_id = v_vid WHERE id = v_id;
  RETURN jsonb_build_object('expense_id', v_id, 'voucher_id', v_vid);
END $$;

CREATE OR REPLACE FUNCTION public.void_fee_payment(p_tx_id UUID, p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t RECORD; f RECORD; v_paid NUMERIC;
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant']);
  IF coalesce(trim(p_reason),'') = '' THEN RAISE EXCEPTION 'Reason is required'; END IF;
  SELECT * INTO t FROM public.transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND OR coalesce(t.status,'active') <> 'active' THEN RAISE EXCEPTION 'Payment not found or already voided'; END IF;
  PERFORM public.acct_assert_open(coalesce(NULLIF(t.date_ad,'')::DATE, t.created_at::DATE));
  UPDATE public.transactions SET status = 'voided', void_reason = p_reason WHERE id = t.id;
  INSERT INTO public.transactions(student_id, fee_id, amount, payment_method, description, received_by, date_bs, date_ad, status, reversal_ref_id, receipt_no)
  VALUES (t.student_id, t.fee_id, -t.amount, t.payment_method, '[REVERSAL] ' || coalesce(t.description,'') || ' — ' || p_reason,
          auth.uid(), t.date_bs, current_date::TEXT, 'reversal', t.id, t.receipt_no);
  PERFORM public.reverse_voucher(t.voucher_id, p_reason);
  IF t.fee_id IS NOT NULL THEN
    SELECT * INTO f FROM public.fees WHERE id = t.fee_id FOR UPDATE;
    v_paid := greatest(0, coalesce(f.paid_amount, 0) - t.amount);
    UPDATE public.fees SET paid_amount = v_paid,
      status = CASE WHEN v_paid >= coalesce(f.total_fee, 0) THEN 'Paid' WHEN v_paid > 0 THEN 'Partial' ELSE 'Pending' END
     WHERE id = f.id;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.void_fee_bill(p_fee_id UUID, p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f RECORD;
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant']);
  IF coalesce(trim(p_reason),'') = '' THEN RAISE EXCEPTION 'Reason is required'; END IF;
  SELECT * INTO f FROM public.fees WHERE id = p_fee_id FOR UPDATE;
  IF NOT FOUND OR f.status IN ('voided','reversal') THEN RAISE EXCEPTION 'Bill not found or already voided'; END IF;
  IF f.paid_amount > 0 THEN RAISE EXCEPTION 'Void the payments on this bill first'; END IF;
  PERFORM public.acct_assert_open(coalesce(NULLIF(f.date_ad,'')::DATE, f.created_at::DATE));
  UPDATE public.fees SET status = 'voided', void_reason = p_reason WHERE id = f.id;
  PERFORM public.reverse_voucher(f.voucher_id, p_reason);
END $$;

CREATE OR REPLACE FUNCTION public.void_expense(p_id UUID, p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e RECORD;
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant']);
  IF coalesce(trim(p_reason),'') = '' THEN RAISE EXCEPTION 'Reason is required'; END IF;
  SELECT * INTO e FROM public.expenditures WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR coalesce(e.status,'active') NOT IN ('active','posted') THEN RAISE EXCEPTION 'Expense not found or already voided'; END IF;
  PERFORM public.acct_assert_open(e.date::DATE);
  UPDATE public.expenditures SET status = 'voided', void_reason = p_reason WHERE id = e.id;
  INSERT INTO public.expenditures(date, category, description, amount, payment_method, paid_to, recorded_by, status, reversal_ref_id)
  VALUES (now(), e.category, '[REVERSAL] ' || coalesce(e.description,'') || ' — ' || p_reason, -e.amount, e.payment_method, e.paid_to, auth.uid(), 'reversal', e.id);
  PERFORM public.reverse_voucher(e.voucher_id, p_reason);
END $$;

-- Lock period (admin / accountant)
CREATE OR REPLACE FUNCTION public.set_period_lock(p_lock_until DATE) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant']);
  UPDATE public.accounting_settings SET lock_until = p_lock_until, updated_at = now() WHERE id = 1;
END $$;

-- FonePay: parent submits reference (verifies caller owns student or is finance staff)
CREATE OR REPLACE FUNCTION public.submit_online_payment(p_fee_id UUID, p_amount NUMERIC, p_reference TEXT, p_payer TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f RECORD; v UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Login required'; END IF;
  IF coalesce(trim(p_reference),'') = '' THEN RAISE EXCEPTION 'FonePay reference is required'; END IF;
  SELECT * INTO f FROM public.fees WHERE id = p_fee_id;
  IF NOT FOUND OR f.status IN ('voided','reversal','carried_forward') THEN RAISE EXCEPTION 'Bill not found or closed'; END IF;
  IF NOT (public.acct_role() IN ('admin','accountant','cashier') OR public.is_parent_of(f.student_id::text)) THEN
    RAISE EXCEPTION 'Forbidden: you are not linked to this student bill' USING ERRCODE = '42501';
  END IF;
  IF p_amount <= 0 OR p_amount > (coalesce(f.total_fee, 0) - coalesce(f.paid_amount, 0)) + 0.001 THEN RAISE EXCEPTION 'Invalid amount'; END IF;
  INSERT INTO public.online_payments(fee_id, student_id, amount, reference, payer_name)
  VALUES (f.id, f.student_id, p_amount, trim(p_reference), p_payer) RETURNING id INTO v;
  BEGIN
    INSERT INTO public.notifications(title, body, type, target_type, target_value)
    VALUES ('FonePay payment to verify', 'Rs. ' || p_amount || ' ref ' || trim(p_reference), 'payment', 'role', 'accountant');
  EXCEPTION WHEN OTHERS THEN NULL; -- notification is best-effort
  END;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.review_online_payment(p_id UUID, p_approve BOOLEAN, p_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE op RECORD; r JSONB;
BEGIN
  PERFORM public.acct_require(ARRAY['admin','accountant']);
  SELECT * INTO op FROM public.online_payments WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR op.status <> 'pending' THEN RAISE EXCEPTION 'Payment not pending'; END IF;
  IF p_approve THEN
    r := public.collect_fee_payment(op.fee_id, op.amount, 'FonePay', op.reference, 'online-' || op.id::TEXT, NULL, NULL);
    UPDATE public.online_payments SET status='approved', reviewed_by=auth.uid(), reviewed_at=now(),
      transaction_id = (r->>'transaction_id')::UUID WHERE id = p_id;
  ELSE
    UPDATE public.online_payments SET status='rejected', reviewed_by=auth.uid(), reviewed_at=now(), reject_reason=p_reason WHERE id = p_id;
    r := jsonb_build_object('rejected', true);
  END IF;
  RETURN r;
END $$;

-- Read-only SQL console for admin (SELECT / WITH only, read-only transaction)
CREATE OR REPLACE FUNCTION public.run_readonly_sql(query TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q TEXT := regexp_replace(trim(query), ';\s*$', ''); r JSONB;
BEGIN
  PERFORM public.acct_require(ARRAY['admin']);
  IF q !~* '^(select|with)\s' OR q ~ ';' THEN
    RAISE EXCEPTION 'Only a single SELECT statement is allowed';
  END IF;
  IF q ~* '\m(insert|update|delete|drop|alter|truncate|grant|revoke|create|copy|call|do)\M' THEN
    RAISE EXCEPTION 'Write keywords are not allowed in the console';
  END IF;
  SET LOCAL transaction_read_only = on;
  EXECUTE 'SELECT coalesce(jsonb_agg(t), ''[]''::jsonb) FROM (SELECT * FROM (' || q || ') _sub LIMIT 1000) t' INTO r;
  RETURN r;
END $$;

-- Remove the old unrestricted SQL executors if they exist
DO $$ BEGIN
  EXECUTE 'DROP FUNCTION IF EXISTS public.execute_sql(text)';
  EXECUTE 'DROP FUNCTION IF EXISTS public.exec_sql(text)';
END $$;

-- ---------- 7. Integrity triggers ----------
-- 7a. Balanced vouchers (checked at commit)
CREATE OR REPLACE FUNCTION public.trg_check_voucher_balance() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE v_id UUID := coalesce(NEW.voucher_id, OLD.voucher_id); d NUMERIC; c NUMERIC;
BEGIN
  SELECT coalesce(sum(debit_amount),0), coalesce(sum(credit_amount),0) INTO d, c FROM public.voucher_items WHERE voucher_id = v_id;
  IF round(d,2) <> round(c,2) THEN
    RAISE EXCEPTION 'Voucher % is not balanced (Dr % / Cr %)', v_id, d, c;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS voucher_balance_check ON public.voucher_items;
CREATE CONSTRAINT TRIGGER voucher_balance_check AFTER INSERT OR UPDATE OR DELETE ON public.voucher_items
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.trg_check_voucher_balance();

-- 7b. Locked periods: no changes to vouchers/items dated in a locked or closed period
CREATE OR REPLACE FUNCTION public.trg_guard_voucher() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lock DATE; v_closed BOOLEAN; d DATE;
BEGIN
  IF TG_OP = 'UPDATE' AND current_setting('acct.allow_flag_update', true) = 'on'
     AND NEW.date_ad = OLD.date_ad AND NEW.voucher_number = OLD.voucher_number THEN
    RETURN NEW; -- cancellation flag set by reverse_voucher()
  END IF;
  d := CASE WHEN TG_OP = 'INSERT' THEN NEW.date_ad ELSE OLD.date_ad END;
  SELECT lock_until INTO v_lock FROM public.accounting_settings WHERE id = 1;
  SELECT is_closed INTO v_closed FROM public.fiscal_years WHERE id = CASE WHEN TG_OP='INSERT' THEN NEW.fiscal_year_id ELSE OLD.fiscal_year_id END;
  IF (v_lock IS NOT NULL AND d <= v_lock) OR coalesce(v_closed,false) THEN
    RAISE EXCEPTION 'Period locked/closed: voucher dated % cannot be % ', d, lower(TG_OP) USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Vouchers cannot be deleted. Cancel/reverse them instead.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS voucher_period_guard ON public.vouchers;
CREATE TRIGGER voucher_period_guard BEFORE INSERT OR UPDATE OR DELETE ON public.vouchers
  FOR EACH ROW EXECUTE FUNCTION public.trg_guard_voucher();

-- 7c. Money rows can't be hard-deleted
CREATE OR REPLACE FUNCTION public.trg_no_delete() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows cannot be deleted. Use Void instead.', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['transactions','voucher_items'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS no_delete ON public.%I', t);
    EXECUTE format('CREATE TRIGGER no_delete BEFORE DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trg_no_delete()', t);
  END LOOP;
END $$;

-- 7d. Audit log
CREATE OR REPLACE FUNCTION public.trg_audit() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.audit_log(table_name, row_id, action, old_data, new_data)
  VALUES (TG_TABLE_NAME, coalesce((to_jsonb(NEW)->>'id'), (to_jsonb(OLD)->>'id')), TG_OP,
          CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN coalesce(NEW, OLD);
END $$;
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['fees','transactions','expenditures','vouchers','voucher_items','accounts','fiscal_years','accounting_settings','online_payments'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS audit_trg ON public.%I', t);
    EXECUTE format('CREATE TRIGGER audit_trg AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trg_audit()', t);
  END LOOP;
END $$;

-- ---------- 8. Row Level Security (Least-Privilege, Backward-Compatible) ----------
-- Ensure parent student ownership helper exists (TEXT-safe for both UUID and legacy TEXT student IDs)
CREATE OR REPLACE FUNCTION public.is_parent_of(p_student_id TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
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
$$;

-- Student-scoped financial tables: finance staff see all; parents see ONLY their own children's rows
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['fees','transactions'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS acct_read ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS acct_write ON public.%I', t);
    EXECUTE format('CREATE POLICY acct_read ON public.%I FOR SELECT TO authenticated USING (public.acct_role() IN (''admin'',''accountant'',''cashier'') OR public.is_parent_of(student_id::text))', t);
    EXECUTE format('CREATE POLICY acct_write ON public.%I FOR ALL TO authenticated USING (public.acct_role() IN (''admin'',''accountant'')) WITH CHECK (public.acct_role() IN (''admin'',''accountant''))', t);
  END LOOP;
END $$;

-- Internal school ledger & payroll tables: strictly finance staff (admin / accountant / cashier)
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['expenditures','vouchers','voucher_items','accounts','fiscal_years','doc_sequences'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS acct_read ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS acct_write ON public.%I', t);
    EXECUTE format('CREATE POLICY acct_read ON public.%I FOR SELECT TO authenticated USING (public.acct_role() IN (''admin'',''accountant'',''cashier''))', t);
    EXECUTE format('CREATE POLICY acct_write ON public.%I FOR ALL TO authenticated USING (public.acct_role() IN (''admin'',''accountant'')) WITH CHECK (public.acct_role() IN (''admin'',''accountant''))', t);
  END LOOP;
END $$;

-- accounting_settings holds public school PAN & FonePay QR URL needed by parent portal receipts/payments
ALTER TABLE public.accounting_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS acct_read ON public.accounting_settings;
DROP POLICY IF EXISTS acct_write ON public.accounting_settings;
CREATE POLICY acct_read ON public.accounting_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY acct_write ON public.accounting_settings FOR ALL TO authenticated
  USING (public.acct_role() IN ('admin','accountant'))
  WITH CHECK (public.acct_role() IN ('admin','accountant'));

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_read ON public.audit_log;
CREATE POLICY audit_read ON public.audit_log FOR SELECT TO authenticated USING (public.acct_role() IN ('admin','accountant'));

ALTER TABLE public.online_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS op_read ON public.online_payments;
CREATE POLICY op_read ON public.online_payments FOR SELECT TO authenticated
  USING (submitted_by = auth.uid() OR public.acct_role() IN ('admin','accountant','cashier'));

-- ---------- 9. Private storage for expense receipts ----------
INSERT INTO storage.buckets (id, name, public) VALUES ('expense-receipts', 'expense-receipts', false)
ON CONFLICT (id) DO UPDATE SET public = false;
DROP POLICY IF EXISTS receipts_rw ON storage.objects;
CREATE POLICY receipts_rw ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'expense-receipts' AND public.acct_role() IN ('admin','accountant'))
  WITH CHECK (bucket_id = 'expense-receipts' AND public.acct_role() IN ('admin','accountant'));

-- ---------- 10. One-time backfill of old records into the ledger ----------
-- Run manually by admin:  SELECT public.backfill_ledger();
CREATE OR REPLACE FUNCTION public.backfill_ledger() RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r RECORD; v UUID; nb INT := 0; np INT := 0; ne INT := 0; d DATE;
BEGIN
  PERFORM public.acct_require(ARRAY['admin']);
  FOR r IN SELECT * FROM public.fees WHERE voucher_id IS NULL AND total_fee > 0 AND coalesce(status,'') NOT IN ('voided','reversal','carried_forward') LOOP
    d := coalesce(NULLIF(r.date_ad,'')::DATE, r.created_at::DATE);
    BEGIN
      v := public.post_voucher('JOURNAL', d, r.date_bs, 'Backfill fee bill: ' || r.term_or_month,
        jsonb_build_array(jsonb_build_object('account_code','1030','debit',r.total_fee,'credit',0),
                          jsonb_build_object('account_code','4010','debit',0,'credit',r.total_fee)), 'fee_bill', r.id);
      UPDATE public.fees SET voucher_id = v WHERE id = r.id; nb := nb + 1;
    EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'skip fee %: %', r.id, SQLERRM; END;
  END LOOP;
  FOR r IN SELECT * FROM public.transactions WHERE voucher_id IS NULL AND amount > 0 AND coalesce(status,'active') = 'active' LOOP
    d := coalesce(NULLIF(r.date_ad,'')::DATE, r.created_at::DATE);
    BEGIN
      v := public.post_voucher('RECEIPT', d, r.date_bs, 'Backfill fee receipt',
        jsonb_build_array(jsonb_build_object('account_id', public.acct_method_account(r.payment_method),'debit',r.amount,'credit',0),
                          jsonb_build_object('account_code','1030','debit',0,'credit',r.amount)), 'fee_payment', r.id);
      UPDATE public.transactions SET voucher_id = v WHERE id = r.id; np := np + 1;
    EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'skip tx %: %', r.id, SQLERRM; END;
  END LOOP;
  FOR r IN SELECT * FROM public.expenditures WHERE voucher_id IS NULL AND amount > 0 AND coalesce(status,'active') = 'active' LOOP
    BEGIN
      v := public.post_voucher('PAYMENT', r.date::DATE, NULL, 'Backfill expense: ' || r.category,
        jsonb_build_array(jsonb_build_object('account_id', public.acct_expense_account(r.category),'debit',r.amount,'credit',0),
                          jsonb_build_object('account_id', public.acct_method_account(r.payment_method),'debit',0,'credit',r.amount)), 'expense', r.id);
      UPDATE public.expenditures SET voucher_id = v WHERE id = r.id; ne := ne + 1;
    EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'skip exp %: %', r.id, SQLERRM; END;
  END LOOP;
  RETURN jsonb_build_object('bills', nb, 'payments', np, 'expenses', ne);
END $$;

-- ---------- 11. Grants ----------
GRANT EXECUTE ON FUNCTION public.post_voucher, public.reverse_voucher, public.create_fee_bill, public.collect_fee_payment,
  public.record_expense, public.void_fee_payment, public.void_fee_bill, public.void_expense, public.set_period_lock,
  public.submit_online_payment, public.review_online_payment, public.run_readonly_sql, public.backfill_ledger, public.acct_role
  TO authenticated;
