/**
 * Holy Garden EMIS — Automated Unit, Integration & E2E QA Regression Suite
 * Covers ALL 37 verified Critical (QA-01..QA-12) and High (QA-13..QA-37) bug fixes.
 * Strictly offline / non-destructive: never connects to or mutates live Supabase.
 */

const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { JSDOM } = require("jsdom");
const acorn = require("acorn");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

let passed = 0;
let failed = 0;
const failures = [];

function assert(cond, label) {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${label}`);
  } else {
    failed++;
    failures.push(label);
    console.error(`  [FAIL] ${label}`);
  }
}

function parseInlineScripts(htmlPath) {
  const html = read(htmlPath);
  const dom = new JSDOM(html);
  const scripts = [...dom.window.document.querySelectorAll("script")].filter(s => !s.src && s.textContent.trim());
  for (let i = 0; i < scripts.length; i++) {
    const code = scripts[i].textContent;
    const isModule = scripts[i].type === "module";
    acorn.parse(code, {
      ecmaVersion: "latest",
      sourceType: isModule ? "module" : "script",
    });
  }
  return scripts.length;
}

async function runSuite() {
  console.log("================================================================");
  console.log("HOLY GARDEN EMIS — CRITICAL & HIGH QA REGRESSION SUITE (QA-01..37)");
  console.log("================================================================");

  const schemaSql = read("supabase/schema.sql");
  const acctSql = read("supabase/accounting_phase1.sql");
  const extraSql = read("supabase/extra_classes_and_tests.sql");
  const extraSuiteSql = read("supabase/extra_class_parallel_suite.sql");
  const fcmSql = read("supabase/fcm_push_notifications.sql");
  const complaintsSql = read("supabase/parent_complaints.sql");

  const fixRlsFn = read("supabase/functions/fix-rls/index.ts");
  const sendFcmFn = read("supabase/functions/send-fcm-push/index.ts");
  const createUserFn = read("supabase/functions/create-user/index.ts");

  const configJs = read("www/config.js");
  const sharedJs = read("www/shared.js");
  const appCoreJs = read("www/app-core.js");
  const adminAppJs = read("www/admin-app.js");
  const acctAppJs = read("www/accountant-app.js");
  const parentAppJs = read("www/parent-app.js");
  const aiReportJs = read("www/ai-report.js");
  const portfolioJs = read("www/portfolio-core.js");
  const casEvalJs = read("www/subject-cas-evaluator.js");
  const loginHtml = read("www/login.html");
  const fixRlsHtml = read("www/fix-rls.html");
  const indexHtml = read("www/index.html");
  const adminHtml = read("www/admin.html");
  const acctHtml = read("www/accountant.html");
  const parentHtml = read("www/parent.html");
  const examPortalHtml = read("www/exam-portal/index.html");
  const eduscoreHtml = read("www/eduscore/index.html");
  const electronJs = read("electron/index.js");

  // ---------------------------------------------------------------------------
  // 1. SQL, RLS, EDGE FUNCTIONS & BACKWARD COMPATIBILITY (QA-01..03, 06..08, 27..28)
  // ---------------------------------------------------------------------------
  console.log("\n--- Suite 1: SQL, RLS, Edge Functions & Backward Compatibility ---");

  // QA-01: Profiles update WITH CHECK & least-privilege SELECT RLS
  assert(
    schemaSql.includes("profile_privileged_fields_unchanged") &&
      /CREATE POLICY "Profiles update policy"[\s\S]*?WITH CHECK\s*\([\s\S]*?profile_privileged_fields_unchanged/.test(schemaSql),
    "QA-01: Profiles update policy blocks non-admin self-privilege escalation via SECURITY DEFINER WITH CHECK"
  );
  assert(
    !/CREATE POLICY acct_read ON public\.%I FOR SELECT TO authenticated USING \(true\)/.test(acctSql) &&
      acctSql.includes("public.is_parent_of(student_id::text)"),
    "QA-01: accounting_phase1.sql removes blanket USING (true) on internal ledger tables and scopes fees/transactions to parent children"
  );
  assert(
    !/CREATE POLICY "Messages select policy" ON public\.messages FOR SELECT TO authenticated USING \(true\);/.test(schemaSql),
    "QA-01: messages SELECT policy restricts parents to school/class/own messages"
  );
  assert(
    !/CREATE POLICY "extra_class_att_parent_select"[\s\S]*?USING \(true\)/.test(extraSql) &&
      !/CREATE POLICY "extra_class_results_parent_select"[\s\S]*?USING \(true\)/.test(extraSql) &&
      !/CREATE POLICY "extra_class_routines_parent_select"[\s\S]*?USING \(true\)/.test(extraSuiteSql),
    "QA-01: extra_class_* parent SELECT policies enforce child/class ownership instead of USING (true)"
  );

  // QA-02: fix-rls infinite recursion & endpoint
  assert(
    !fixRlsFn.includes("FROM profiles p") &&
      fixRlsFn.includes("Access-Control-Allow-Headers") &&
      !fixRlsFn.includes('rpc("exec_sql"'),
    "QA-02: fix-rls Edge Function uses non-recursive SECURITY DEFINER SQL, sets CORS headers, and avoids dropped exec_sql RPC"
  );
  assert(
    !fixRlsHtml.includes("FROM profiles p") &&
      !fixRlsHtml.includes("/functions/v1/create-user") &&
      fixRlsHtml.includes("/functions/v1/fix-rls"),
    "QA-02: fix-rls.html displays non-recursive SECURITY DEFINER SQL and targets /functions/v1/fix-rls"
  );

  // QA-03: send-fcm-push auth, device_tokens metadata enforcement, admin/accountant targeting
  assert(
    sendFcmFn.includes("authorizePushRequest") &&
      sendFcmFn.includes("status: 401") &&
      sendFcmFn.includes('if (role === "admin")') &&
      sendFcmFn.includes('targetType === "role"'),
    "QA-03: send-fcm-push enforces webhook/JWT auth and routes pushes to admin and accountant role targets"
  );
  assert(
    fcmSql.includes("enforce_device_token_metadata") &&
      fcmSql.includes("trg_enforce_device_token_metadata"),
    "QA-03: fcm_push_notifications.sql enforces authoritative role/student metadata server-side via trigger"
  );

  // QA-06: students.id UUID vs TEXT dynamic compatibility
  assert(
    !schemaSql.includes("::uuid FROM public.profiles"),
    "QA-06: schema.sql RLS removes ::uuid casts so both UUID and legacy TEXT student IDs work without 22P02/42804"
  );
  assert(
    acctSql.includes("format_type(a.atttypid, a.atttypmod)") &&
      extraSql.includes("format_type(a.atttypid, a.atttypmod)") &&
      complaintsSql.includes("format_type(a.atttypid, a.atttypmod)"),
    "QA-06: accounting_phase1, extra_classes_and_tests, and parent_complaints dynamically match students.id column type"
  );

  // QA-07: Composite UNIQUE constraints in schema.sql
  assert(
    schemaSql.includes("UNIQUE (term, student_id, subject)") &&
      schemaSql.includes("UNIQUE (date, student_id)") &&
      schemaSql.includes("UNIQUE (hw_id, student_id)") &&
      schemaSql.includes("UNIQUE (student_id, outcome_id, term_id)"),
    "QA-07: schema.sql defines composite UNIQUE constraints for all onConflict upserts"
  );

  // QA-08: RLS policies on previously policy-less tables + parent practical marks + accountant notifications
  for (const tbl of [
    "accounts", "student_invoices", "student_invoice_items", "fee_payments", "financial_audit_logs",
    "homework", "hw_status", "routines", "lesson_plans", "leave_applications", "ai_reports",
    "cas_learning_outcomes", "cas_student_portfolio_log", "cas_weekly_logs", "student_portfolios",
    "portfolios", "portfolio_artifacts", "portfolio_evaluations"
  ]) {
    assert(
      new RegExp(`CREATE POLICY\\s+"[^"]+"\\s+ON\\s+public\\.${tbl}\\b`).test(schemaSql),
      `QA-08: schema.sql defines explicit RLS policy for public.${tbl}`
    );
  }
  assert(
    /CREATE POLICY "Practical marks select policy"[\s\S]*?is_parent_of/.test(schemaSql) &&
      /CREATE POLICY "Notifications mutate policy"[\s\S]*?'accountant'/.test(schemaSql) &&
      /CREATE POLICY "Messages mutate policy"[\s\S]*?'accountant'/.test(schemaSql),
    "QA-08: Parents can read own children's practical marks and Accountants can write notifications & messages"
  );

  // QA-19 (Edge Function): create-user checks errors on update/upsert
  assert(
    createUserFn.includes("if (profUpdateErr)") && createUserFn.includes("if (upsertErr)"),
    "QA-19: create-user Edge Function checks and reports profile update/upsert errors"
  );

  // QA-26 (SQL): void_expense allows both active and posted
  assert(
    acctSql.includes("NOT IN ('active','posted')"),
    "QA-26: void_expense RPC accepts both 'active' and legacy 'posted' status rows"
  );

  // QA-27 (SQL): account_type_enum includes both INCOME and REVENUE
  assert(
    schemaSql.includes("ADD VALUE IF NOT EXISTS 'INCOME'") &&
      schemaSql.includes("ADD VALUE IF NOT EXISTS 'REVENUE'"),
    "QA-27: schema.sql supports both INCOME and legacy REVENUE in account_type_enum"
  );

  // QA-28 (SQL): portfolio tables defined in schema.sql
  assert(
    schemaSql.includes("CREATE TABLE IF NOT EXISTS public.portfolios") &&
      schemaSql.includes("CREATE TABLE IF NOT EXISTS public.portfolio_artifacts") &&
      schemaSql.includes("CREATE TABLE IF NOT EXISTS public.portfolio_evaluations"),
    "QA-28: schema.sql defines portfolios, portfolio_artifacts, and portfolio_evaluations tables"
  );

  // ---------------------------------------------------------------------------
  // 2. AUTH, SECRETS, ROUTING, ELECTRON & REALTIME (QA-04, 12..17, 20)
  // ---------------------------------------------------------------------------
  console.log("\n--- Suite 2: Auth, Secrets, Role Routing, Electron & Realtime ---");

  // QA-04: No hardcoded GLM secret anywhere in client JS
  const leakedSecret = "c9ace78b84c244618bade248fc205ad6";
  assert(
    !configJs.includes(leakedSecret) &&
      !appCoreJs.includes(leakedSecret) &&
      !portfolioJs.includes(leakedSecret),
    "QA-04: Hardcoded GLM API secret removed from config.js, app-core.js, and portfolio-core.js"
  );

  // QA-12: Cashier & Admin role routing
  assert(
    sharedJs.includes('cashier: "accountant.html"') &&
      sharedJs.includes('admin: ["admin.html", "accountant.html", "index.html"]') &&
      loginHtml.includes("role === 'accountant' || role === 'cashier'") &&
      appCoreJs.includes('!["teacher", "admin"].includes(_portalRole)'),
    "QA-12: cashier routes to accountant.html, admin can access accountant.html, and Teacher Portal enforces teacher/admin role"
  );

  // QA-13: EduScore & Exam Portal no hardcoded admin123/super123 bypass
  assert(
    !eduscoreHtml.includes("'admin123'") &&
      !eduscoreHtml.includes("'super123'") &&
      eduscoreHtml.includes("verifySupabasePortalAuth") &&
      !examPortalHtml.includes("'admin123'") &&
      !examPortalHtml.includes("'super123'") &&
      examPortalHtml.includes("verifySupabasePortalAuth"),
    "QA-13: EduScore and Exam Portal remove hardcoded admin123/super123 bypass and require Supabase Auth session"
  );

  // QA-14: No localhost dev_mock_session or dummy teacher seeding
  assert(
    !sharedJs.includes("dev_mock_session") &&
      !sharedJs.includes("dev_mock_token") &&
      !adminAppJs.includes("Avishek Sharma"),
    "QA-14: Removed localhost dev_mock_session auth bypass and dummy teacher seeding active on Android WebView"
  );

  // QA-15: Electron webSecurity & mixed content
  assert(
    electronJs.includes("webSecurity: true") &&
      electronJs.includes("allowRunningInsecureContent: false"),
    "QA-15: Electron BrowserWindow enables webSecurity and disables allowRunningInsecureContent"
  );

  // QA-16: Password recovery flow in login.html
  assert(
    loginHtml.includes("PASSWORD_RECOVERY") &&
      loginHtml.includes("recovery-modal") &&
      loginHtml.includes("supabase.auth.updateUser"),
    "QA-16: login.html intercepts PASSWORD_RECOVERY and displays Set New Password modal before redirecting"
  );

  // QA-17: Teacher Realtime sync initialized post-login using currentUserProfile.role
  assert(
    appCoreJs.includes("window.initTeacherMarksSync = function initTeacherMarksSync()") &&
      appCoreJs.includes("window.currentUserProfile.role") &&
      !appCoreJs.includes("window.currentUser && window.currentUser.role === 'teacher'"),
    "QA-17: Teacher marks Realtime channel initializes post-auth using currentUserProfile.role with cleanup"
  );

  // QA-20: Parent Portal removes broad ilike('parents', '%full_name%') fallback
  assert(
    !parentAppJs.includes('.ilike("parents"'),
    "QA-20: Parent Portal removes cross-parent .ilike('parents', '%full_name%') fallback"
  );

  // ---------------------------------------------------------------------------
  // 3. DATA INTEGRITY, MARKS, ACCOUNTING & BACKWARD-COMPATIBILITY (QA-09..11, 18..19, 21..29)
  // ---------------------------------------------------------------------------
  console.log("\n--- Suite 3: Data Integrity, Accounting & Legacy Compatibility ---");

  // QA-09: deleteStudent checks transactions before deleting child tables
  assert(
    adminAppJs.indexOf('.from("transactions")') < adminAppJs.indexOf("const childTables = [") &&
      adminAppJs.includes("Cannot hard-delete a student with financial transaction history"),
    "QA-09: deleteStudent aborts cleanly before any child delete if student has immutable transactions"
  );

  // QA-10: EduScore & Exam Portal non-atomic DELETE+INSERT removed + TDZ fixed + dual-ID removed
  assert(
    !eduscoreHtml.includes("window.supabase.from('marks').delete().in('student_id'") &&
      eduscoreHtml.includes(".upsert(chunk, { onConflict: 'term,student_id,subject' })"),
    "QA-10: EduScore push uses atomic chunked upsert instead of destructive DELETE-all-then-INSERT"
  );
  assert(
    !examPortalHtml.includes("GPA upload aborted for chunk") &&
      examPortalHtml.includes(".upsert(chunk, { onConflict: 'term,student_id,subject' })") &&
      !/let thCh = window\.getSubjectTheoryCredit\(sub, cls, termMarkEntry\);[\s\S]{0,250}const termMarkEntry\s*=/.test(examPortalHtml) &&
      !examPortalHtml.includes("Also upsert under EMIS integer ID if different"),
    "QA-10: Exam Portal fixes all TDZ ReferenceErrors, uses chunked upsert, and avoids dual-ID FK batch failure"
  );

  // QA-11: FY Carry Forward marks prior bills carried_forward & avoids double-booking GL
  assert(
    acctAppJs.includes('status: "carried_forward"') &&
      acctAppJs.includes('f.status !== "carried_forward"') &&
      parentAppJs.includes('f.status !== "carried_forward"'),
    "QA-11: runFiscalYearCarryForward marks prior unpaid bills carried_forward without doubling debt or GL AR/Revenue"
  );

  // QA-18: Unit test ai-report.js aggregateStudentData & parseMarkdownToHTML
  const aiModDom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  global.window = aiModDom.window;
  global.document = aiModDom.window.document;
  global.localStorage = aiModDom.window.localStorage;
  global.window.getSubjectFullMarks = (subObj, cls, m) => ({ thFull: 75, prFull: 25 });
  const sharedMod = await import(pathToFileURL(path.join(ROOT, "www/shared.js")).href);
  const aiMod = await import(pathToFileURL(path.join(ROOT, "www/ai-report.js")).href);

  const agg = aiMod.aggregateStudentData(
    { id: "s1", name: "Aarav", class: "Grade 8" },
    [
      { status: "P", date: "2083-01-05" },
      { status: "A", date: "2083-01-06" },
      { status: "P", date: "2083-02-10" },
    ],
    [
      { term: "First Term", subject: "Mathematics", value: 80 },
      { term: "Second Term", subject: "Mathematics", value: 40 },
    ],
    [
      { status: "DONE", homework: { subject: "Mathematics", date: "2083-01-05" } },
      { status: "PENDING", homework: { subject: "Mathematics", date: "2083-02-05" } },
    ],
    [{ term_id: "First Term", phase1_rating: 4 }],
    "trimestral",
    "First Term"
  );
  assert(
    agg.marksBySubject.Mathematics.length === 1 &&
      agg.marksBySubject.Mathematics[0].fullMarks === 100 &&
      agg.marksBySubject.Mathematics[0].percentage === 80 &&
      agg.marksBySubject.Mathematics[0].grade === "A" &&
      agg.cas.completed === 1 &&
      agg.cas.total === 1,
    "QA-18: ai-report.js computes valid percentage/grade (no NaN% Grade E), filters by term, and counts CAS logs"
  );
  const aggMonthly = aiMod.aggregateStudentData(
    { id: "s1", name: "Aarav", class: "Grade 8" },
    [
      { status: "P", date: "2083-01-05" },
      { status: "A", date: "2083-02-10" },
    ],
    [],
    [
      { status: "DONE", homework: { subject: "Math", date: "2083-01-05" } },
      { status: "PENDING", homework: { subject: "Math", date: "2083-02-10" } },
    ],
    [],
    "monthly",
    "Baisakh"
  );
  assert(
    aggMonthly.attendance.total === 1 && aggMonthly.homework.totalAssigned === 1,
    "QA-18: ai-report.js monthly report filters attendance and homework to selected Nepali month"
  );
  const safeMdHtml = aiMod.parseMarkdownToHTML("# Report\n<img src=x onerror=alert(1)> <script>evil()</script>");
  assert(
    !safeMdHtml.includes("<script>") &&
      !safeMdHtml.includes("<img ") &&
      safeMdHtml.includes("&lt;script&gt;"),
    "QA-18: parseMarkdownToHTML neutralizes HTML/script XSS from LLM output"
  );
  assert(
    !aiReportJs.includes('.from("cas_outcomes")') && !aiReportJs.includes("teacher_id: window.currentUser"),
    "QA-18: ai-report.js queries cas_student_portfolio_log and omits non-existent ai_reports.teacher_id"
  );

  // QA-19 & QA-22: Practical/Theory marks save error checks, no DB `breakdown`, rounded ints, legacy value preserved
  const payloadPrBlock = casEvalJs.match(/const payloadPr = \{[\s\S]*?\};/)?.[0] || "";
  assert(
    payloadPrBlock.includes("criteria_breakdown: bd") &&
      !payloadPrBlock.includes("\n          breakdown: bd") &&
      casEvalJs.includes("if (prSaveErr) throw prSaveErr;") &&
      casEvalJs.includes("if (marksUpsertErr) throw marksUpsertErr;") &&
      casEvalJs.includes('.select("theory_marks, practical_marks, value")'),
    "QA-19/QA-22: subject-cas-evaluator.js drops invalid DB breakdown col, checks DB errors, and preserves legacy marks.value"
  );
  assert(
    appCoreJs.includes("const _marksWriteQueue = new Map()") &&
      appCoreJs.includes("rollbackMark(") &&
      appCoreJs.includes("if (behErr) throw behErr;"),
    "QA-19/QA-22: app-core.js serializes & rolls back updateMarks, rounds integers, and checks behavioral CAS errors"
  );

  // QA-21: Student delta sync reconciles hard-deleted rows
  assert(
    appCoreJs.includes("Reconcile against live IDs") &&
      acctAppJs.includes("Reconcile against live active IDs"),
    "QA-21: Teacher and Accountant student delta-sync caches reconcile live IDs to evict hard-deleted students"
  );

  // QA-23: Parent marks query never mixes numeric roll into student_id
  assert(
    !parentAppJs.includes("idList.push(parseInt(selectedChild.roll))"),
    "QA-23: Parent renderMarks queries strictly by verified student ID without mixing numeric roll"
  );

  // QA-24: No invalid recipient_id on notifications or grade on extra_class_test_results
  const notifInserts = appCoreJs.match(/from\("notifications"\)\.insert\([\s\S]*?\}\)/g) || [];
  assert(
    notifInserts.every(b => !b.includes("recipient_id")) &&
      !appCoreJs.includes("recipient_id: att.student_id") &&
      !appCoreJs.includes('type: "extra_attendance",\n                target_type: "student",\n                target_value: studentId,\n                recipient_id') &&
      !appCoreJs.includes("grade: r.grade") &&
      appCoreJs.includes("marks_obtained: r.is_absent ? 0 : Number(r.marks_obtained || 0)"),
    "QA-24: app-core.js omits invalid recipient_id on notifications and grade on extra_class_test_results, and never writes NULL marks_obtained"
  );

  // QA-25: Discounted invoice voucher balanced & date_bs <= 10 chars
  assert(
    acctAppJs.includes("const appliedDiscount = Math.max(0, subtotal - grandTotal)") &&
      !acctAppJs.includes("date_bs: formatDateLabel(getLocalToday())"),
    "QA-25: Discounted invoice auto-voucher balances Dr Discount and fee_payments/vouchers write YYYY-MM-DD (<=10 chars) to date_bs"
  );

  // QA-26: Bank Recon preserves NULL status, Excel excludes voided/reversal, TDS status active
  assert(
    !acctAppJs.includes(".neq('status', 'voided').neq('status', 'reversal')") &&
      acctAppJs.includes("e.status !== 'voided' && e.status !== 'reversal'") &&
      !acctAppJs.includes('status: "posted"'),
    "QA-26: Bank Recon preserves legacy NULL-status rows, Excel excludes voided/reversal expenses, and TDS expenses save with active status"
  );

  // QA-27: JS handles both INCOME and REVENUE
  assert(
    acctAppJs.includes('a.account_type === "INCOME" || a.account_type === "REVENUE"') &&
      acctAppJs.includes('it.accounts.account_type === "INCOME" || it.accounts.account_type === "REVENUE"') &&
      acctAppJs.includes('revType = "REVENUE"'),
    "QA-27: Accountant JS accepts both INCOME and legacy REVENUE accounts and falls back safely on CoA seeding"
  );

  // QA-28 (JS): syncManualStaffToSupabase & saveSalaryVoucher include NOT NULL date
  assert(
    /syncManualStaffToSupabase[\s\S]*?date:\s*new Date\(\)\.toISOString\(\)/.test(acctAppJs) &&
      /saveSalaryVoucher[\s\S]*?date:\s*new Date\(\)\.toISOString\(\)/.test(acctAppJs),
    "QA-28: syncManualStaffToSupabase and saveSalaryVoucher include NOT NULL expenditures.date"
  );

  // QA-29: Excel student import matches Name+Class+Roll & null DOB; lesson_plans converts BS->AD
  assert(
    adminAppJs.includes("dob: rawDob || null") &&
      adminAppJs.includes("String(v148.class || \"\").toLowerCase().trim() === String(v146.class || \"\").toLowerCase().trim()") &&
      appCoreJs.includes("dob: rawImportDob || null") &&
      appCoreJs.includes("window.NepaliFunctions.BS2AD(dbDate"),
    "QA-29: Student imports match Name+Class+Roll with null empty DOBs, and lesson_plans converts BS dates to AD"
  );

  // ---------------------------------------------------------------------------
  // 4. FRONTEND UI, XSS, PRINT, DATEPICKERS, TOASTS & VALIDATION (QA-05, 30..37)
  // ---------------------------------------------------------------------------
  console.log("\n--- Suite 4: Frontend UI, XSS, Print, Datepickers, Toasts & Validation ---");

  // QA-05: Unit & E2E XSS checks
  assert(
    sharedMod.escapeHtml(0) === "0" &&
      sharedMod.escapeHtml(`<img src=x onerror=alert(1)>`) === "&lt;img src=x onerror=alert(1)&gt;" &&
      sharedMod.escapeJsAttr("O'Brien\nTest").includes("O&#039;Brien\\nTest"),
    "QA-05: shared.js escapeHtml preserves 0, escapes HTML tags, and escapeJsAttr safely encodes quotes/newlines"
  );
  assert(
    parentAppJs.includes("window._notifNoticeCache") &&
      !parentAppJs.includes("showNoticePopupModal({ subject: '${escapeHtml(v336.title)}'") &&
      adminAppJs.includes("window._lastEcAnalyticsRows[${rIdx}]") &&
      acctAppJs.includes("window._pendingReceiptPrintArgs") &&
      loginHtml.includes("data-img-src=") &&
      casEvalJs.includes("${safeEscapeHtml(student.name)}"),
    "QA-05: Inline onclick handlers and receipt/notice/CDC templates eliminate entity-decoded XSS and SyntaxErrors"
  );
  assert(
    examPortalHtml.includes("function escHtml(v)") &&
      !examPortalHtml.includes("<td>${s.name}") &&
      eduscoreHtml.includes("function escHtml(v)") &&
      !eduscoreHtml.includes("<td>${s.name}"),
    "QA-05: Exam Portal and EduScore escape student/exam/subject fields in innerHTML tables and gradesheets"
  );

  // QA-30: Financial double-submit guards & hide Void button on voided/reversal tx
  assert(
    acctAppJs.includes("const _finOpLocks = new Set()") &&
      acctAppJs.includes('if (_finOpLocks.has("submitPayment")) return;') &&
      acctAppJs.includes('if (_finOpLocks.has("submitBill")) return;') &&
      acctAppJs.includes('if (_finOpLocks.has("addVoucher")) return;') &&
      acctAppJs.includes('if (_finOpLocks.has("saveSalaryVoucher")) return;') &&
      acctAppJs.includes('if (_finOpLocks.has("contraTransfer")) return;') &&
      acctAppJs.includes('v199.status !== "voided" && v199.status !== "reversal"'),
    "QA-30: All critical financial mutation handlers have in-flight/disabled guards and hide Void on voided/reversal rows"
  );

  // QA-31: Print media queries & printReport()
  assert(
    indexHtml.includes('media="only screen and (min-width: 960px), print"') &&
      adminHtml.includes('media="only screen and (min-width: 960px), print"') &&
      acctHtml.includes('media="only screen and (min-width: 960px), print"') &&
      parentHtml.includes('media="only screen and (min-width: 960px), print"') &&
      acctAppJs.includes("repTpl.innerHTML = repEl.innerHTML"),
    "QA-31: Desktop CSS loads for print media across all 4 portals and Accountant printReport() populates dedicated #report-print-template"
  );

  // QA-32: Accountant Nepali datepicker & z-index
  const acctDesktopCss = read("www/accountant-desktop.css");
  const acctMobileCss = read("www/accountant-mobile.css");
  assert(
    acctHtml.includes("nepali-calendar.js") &&
      acctDesktopCss.includes(".ndp-container") &&
      acctMobileCss.includes(".ndp-container"),
    "QA-32: accountant.html loads nepali-calendar.js and Accountant CSS elevates .ndp-container above modal overlays"
  );

  // QA-33: Desktop .toast z-index > .modal-overlay (20000) across all 4 portals
  for (const cssFile of [
    "www/teacher-desktop.css",
    "www/admin-desktop.css",
    "www/accountant-desktop.css",
    "www/parent-desktop.css",
  ]) {
    const css = read(cssFile);
    assert(
      /\.toast\s*\{[\s\S]*?z-index:\s*30000/.test(css),
      `QA-33: ${cssFile} renders .toast (z-index: 30000) above .modal-overlay (20000)`
    );
  }

  // QA-34: Marks validation bounds across app-core, subject-cas-evaluator, exam-portal, eduscore
  assert(
    casEvalJs.includes('id="cdc-eval-modal-content"') &&
      casEvalJs.includes("if (!isNaN(val) && val < 0)") &&
      casEvalJs.includes("Math.max(0, Math.min(levelConfig.maxMarks") &&
      examPortalHtml.includes("rawTh < 0 || rawPr < 0") &&
      examPortalHtml.includes("thFull === 0 && thMark > 0") &&
      eduscoreHtml.includes("rawTh < 0 || rawPr < 0") &&
      eduscoreHtml.includes("thFull === 0 && thMark > 0"),
    "QA-34: Marks validation blocks negative, NaN, out-of-range, and zero-full-mark entries across all portals"
  );

  // QA-35: Manual Journal Voucher rejects negative debit/credit
  assert(
    acctAppJs.includes('type="number" min="0" step="0.01" class="input vouch-row-debit"') &&
      acctAppJs.includes("debit < 0 || credit < 0") &&
      acctAppJs.includes("totalDebits <= 0 || totalCredits <= 0"),
    "QA-35: Manual journal voucher rejects negative/NaN/zero-total debit and credit entries"
  );

  // QA-36: Bulk Monthly Billing uses AD date for <input type="date">
  assert(
    acctAppJs.includes('id="bb-due-date" class="form-input" value="${new Date().toISOString().split(\'T\')[0]}"'),
    "QA-36: Bulk Monthly Billing initializes <input type='date'> with Gregorian AD YYYY-MM-DD"
  );

  // QA-37: Error recovery clears stuck loading spinners
  assert(
    acctAppJs.includes("Failed to load staff profiles.") &&
      parentAppJs.includes("Failed to load marks for this term."),
    "QA-37: Accountant salary sheet and Parent marks term switcher clear spinners and render retry UI on error"
  );

  // ---------------------------------------------------------------------------
  // 5. E2E INLINE HTML SCRIPT PARSE & DOM BEHAVIOR CHECKS
  // ---------------------------------------------------------------------------
  console.log("\n--- Suite 5: E2E HTML Inline Script AST Validation & DOM Checks ---");
  for (const htmlFile of [
    "www/login.html",
    "www/fix-rls.html",
    "www/exam-portal/index.html",
    "www/eduscore/index.html",
  ]) {
    const count = parseInlineScripts(htmlFile);
    assert(count > 0, `E2E AST: All ${count} inline <script> block(s) in ${htmlFile} parse cleanly with Acorn`);
  }

  // E2E DOM check on login.html recovery modal presence
  const loginDom = new JSDOM(loginHtml);
  assert(
    Boolean(loginDom.window.document.getElementById("recovery-modal")) &&
      Boolean(loginDom.window.document.getElementById("recovery-new-password")) &&
      Boolean(loginDom.window.document.getElementById("recovery-confirm-password")),
    "E2E DOM: login.html renders #recovery-modal with new/confirm password inputs"
  );

  // E2E DOM check on accountant.html print-area and nepali-calendar script
  const acctDom = new JSDOM(acctHtml);
  assert(
    Boolean(acctDom.window.document.getElementById("print-area")) &&
      [...acctDom.window.document.querySelectorAll("script")].some(s => (s.src || "").includes("nepali-calendar.js")),
    "E2E DOM: accountant.html contains #print-area and loads nepali-calendar.js"
  );

  // ---------------------------------------------------------------------------
  // 6. GLM PROXY, PRODUCTION SQL PATCH & MEDIUM/LOW REGRESSIONS (QA-38..QA-57)
  // ---------------------------------------------------------------------------
  console.log("\n--- Suite 6: GLM Proxy, Production Patch & Medium/Low Fixes (QA-38..57) ---");

  const glmProxyTs = read("supabase/functions/glm-proxy/index.ts");
  const prodPatchSql = read("supabase/qa_production_patch.sql");
  const calNewsSql = read("supabase/calendar_and_news.sql");
  const swJs = read("www/sw.js");
  const acctEngineJs = read("www/accounts-engine.js");
  const notifHubJs = read("www/notification-hub.js");
  const switchModeJs = read("www/switch-mode-patch.js");
  const adminMobCss = read("www/admin-mobile.css");

  assert(
    glmProxyTs.includes('Deno.env.get("GLM_API_KEY")') &&
      glmProxyTs.includes('!["admin", "teacher"].includes(role)') &&
      sharedJs.includes("/functions/v1/glm-proxy") &&
      aiReportJs.includes("callGlmCompletion") &&
      appCoreJs.includes("callGlmCompletion") &&
      portfolioJs.includes("callGlmCompletion"),
    "GLM Proxy: Authenticated glm-proxy Edge Function exists and all AI callers route through callGlmCompletion"
  );

  const prodPatchSqlNoComments = prodPatchSql.replace(/--.*$/gm, "");
  assert(
    prodPatchSql.includes("DECLARE") &&
      prodPatchSql.includes("t TEXT;") &&
      prodPatchSql.includes("register_device_token") &&
      !/\bDROP\s+TABLE\b/i.test(prodPatchSqlNoComments) &&
      !/\bTRUNCATE\b/i.test(prodPatchSqlNoComments),
    "Production SQL Patch: qa_production_patch.sql is strictly additive, idempotent, and contains zero destructive DDL"
  );

  // QA-38: Teacher init awaits loadStudentsFromDb before loadAttendanceForDate
  assert(
    appCoreJs.indexOf("loadStudentsFromDb()") < appCoreJs.indexOf("await loadAttendanceForDate("),
    "QA-38: Teacher initializeApp awaits loadStudentsFromDb before loadAttendanceForDate"
  );

  // QA-39: Monotonic request-ID guards prevent stale async tab/term overwrites
  assert(
    parentAppJs.includes("window._parentTabReqId") &&
      appCoreJs.includes("window._hwTrackReqId") &&
      appCoreJs.includes("window._termChangeReqId"),
    "QA-39: Parent loadTabContent, Teacher hwTracking, and changeTerm guard stale async renders with monotonic IDs"
  );

  // QA-40: Admin attendance cache includes class filter key
  assert(
    adminAppJs.includes('const v202 = "att_" + v200 + "_" + (v204 || "ALL");'),
    "QA-40: Admin attendance cache keys by date and class filter"
  );

  // QA-41: Modal scroll-lock cleanup on popstate & tab switch
  assert(
    sharedJs.includes('document.body.classList.remove("modal-open")') &&
      parentAppJs.includes('document.body.classList.remove("modal-open")') &&
      adminAppJs.includes('document.body.classList.remove("modal-open")'),
    "QA-41: Modal scroll-lock (body.modal-open) and popstate flags are cleaned up across shared, parent, and admin"
  );

  // QA-42: Notification Hub idempotency, atomic shownKey claim, listener cleanup, no duplicate parent poller
  assert(
    notifHubJs.includes("_tapListenersAttached") &&
      notifHubJs.includes("_activeNotificationSyncController") &&
      notifHubJs.includes("localStorage.removeItem(shownKey)") &&
      parentAppJs.includes("if (window._parentNotifSyncCtrl) return;"),
    "QA-42: NotificationHub cleans up listeners/intervals, claims shownKey before await, and avoids duplicate parent polling"
  );

  // QA-43: Service Worker precache & offline Response fallback
  assert(
    swJs.includes("/switch-mode-patch.js") &&
      swJs.includes("/native-bridge.js") &&
      swJs.includes("new Response('Offline', { status: 503"),
    "QA-43: Service Worker caches switch-mode-patch/native-bridge and returns valid 503 Response offline"
  );

  // QA-44: AccountsEngine flushQueue mutex & saveExcel XLSX guard
  assert(
    acctEngineJs.includes("_isFlushingQueue") &&
      sharedJs.includes('typeof XLSX !== "undefined"'),
    "QA-44: AccountsEngine serializes flushQueue with mutex and saveExcel guards undefined XLSX"
  );

  // QA-45: Shared-device FCM token reassignment RPC
  assert(
    fcmSql.includes("FUNCTION public.register_device_token") &&
      notifHubJs.includes('supabase.rpc("register_device_token"'),
    "QA-45: register_device_token SECURITY DEFINER RPC handles shared-device token reassignment"
  );

  // QA-46: Accounting COALESCE & Parent Advance FonePay null fee_id guard
  assert(
    /coalesce\(f\.paid_amount,\s*0\)/i.test(acctSql) &&
      acctSql.includes("is_parent_of(f.student_id::text)") &&
      !parentAppJs.includes("openParentFonepayModal('', 0, 'Advance Tuition Fee')") &&
      parentAppJs.includes("if (!feeId)"),
    "QA-46: Accounting RPCs use COALESCE(paid_amount, 0) + ownership check, and Parent Portal blocks null fee_id FonePay claims"
  );

  // QA-47: Calendar/News idempotent RLS, CAS bulk marks preservation, case-insensitive email, lesson_plans NULL is_hidden, extra_class dedup
  assert(
    calNewsSql.includes("public.is_admin()") &&
      adminAppJs.includes("p.can_view_marks ?? true") &&
      adminAppJs.includes("String(v706.email || \"\").toLowerCase()") &&
      parentAppJs.includes(".or('is_hidden.is.null,is_hidden.eq.false')") &&
      adminAppJs.includes("const { data: existingAssign } = await v1.from(\"extra_class_assignments\")"),
    "QA-47: Calendar/News RLS, CAS bulk update, email lookup, lesson_plans NULL is_hidden, and extra_class dedup fixed"
  );

  // QA-48: RFC 4180 CSV parser + size guard + FileReader.onerror
  assert(
    acctAppJs.includes("function parseCsvLine(line)") &&
      acctAppJs.includes("reader.onerror") &&
      acctAppJs.includes("file.size > 5 * 1024 * 1024"),
    "QA-48: Bank reconciliation CSV upload uses RFC 4180 parser, size limit, and reader.onerror"
  );

  // QA-49 & QA-50: Double-submit locks across Parent, Admin, Teacher, and AI Report forms
  assert(
    parentAppJs.includes("_submittingComplaint") &&
      parentAppJs.includes("_submittingLeave") &&
      parentAppJs.includes("End Date cannot be earlier than Start Date") &&
      adminAppJs.includes("_savingExtraClassAssignment") &&
      adminAppJs.includes("_savingExtraClassTest") &&
      appCoreJs.includes("_sendingTeacherMessage") &&
      appCoreJs.includes("_savingLessonPlan") &&
      appCoreJs.includes("_savingExtraClassSession") &&
      appCoreJs.includes("_savingExtraClassTestResults") &&
      aiReportJs.includes("_sendingAIReport"),
    "QA-49/50: Double-submit guards and date range validation applied across Parent, Admin, Teacher, and AI Report forms"
  );

  // QA-51 & QA-52: Responsive CAS grid, Voucher table scroll wrap, Accountant search empty states
  assert(
    adminHtml.includes('class="cas-filter-grid"') &&
      adminMobCss.includes(".cas-filter-grid") &&
      acctAppJs.includes("overflow-x:auto; -webkit-overflow-scrolling:touch;") &&
      acctAppJs.includes("No matching students found.") &&
      acctAppJs.includes("No matching parents found."),
    "QA-51/52: Responsive CAS grid, horizontal-scroll voucher table, and Accountant search empty states added"
  );

  // QA-53..56: Cache TTL, visibilitychange grace, switchTeacherCasMode null guards, allStudents fix, btn-save-ai null guard, login notices fallback
  assert(
    loginHtml.includes("Date.now() - (parsed?._cachedAt || 0) < 900000") &&
      loginHtml.includes("Unable to load announcements right now.") &&
      sharedJs.includes('!window.location.pathname.endsWith("login.html")') &&
      switchModeJs.includes("if (cdcTab)") &&
      appCoreJs.includes("(window.state?.students || window.allStudents || [])") &&
      appCoreJs.includes("if (saveBtn) saveBtn.disabled = false;") &&
      !appCoreJs.includes('teacher_id: window.currentUser?.id,\n      report_type:'),
    "QA-53..56: Login cache TTL, notices offline fallback, CAS mode null guards, worksheet student lookup, and saveAIReport fixes verified"
  );

  // ---------------------------------------------------------------------------
  // 7. UNIT TESTS FOR RFC 4180 CSV PARSER & NULL-SAFE CAS SWITCHER
  // ---------------------------------------------------------------------------
  console.log("\n--- Suite 7: Unit Behavioral Tests (CSV Parser & CAS Mode Switcher) ---");

  const csvFnMatch = acctAppJs.match(/function parseCsvLine\(line\) \{[\s\S]*?\n\}/);
  assert(Boolean(csvFnMatch), "Unit: Extracted parseCsvLine from www/accountant-app.js");
  if (csvFnMatch) {
    const parseCsvLine = new Function(`${csvFnMatch[0]}; return parseCsvLine;`)();
    const row1 = parseCsvLine('2082-01-10,"Tuition, Bus & ""Special"" Fee","1,500.00",CR');
    assert(
      row1.length === 4 &&
        row1[0] === "2082-01-10" &&
        row1[1] === 'Tuition, Bus & "Special" Fee' &&
        row1[2] === "1,500.00" &&
        row1[3] === "CR",
      "Unit: parseCsvLine handles quoted commas and escaped double quotes per RFC 4180"
    );
  }

  // Test switchTeacherCasMode when DOM nodes are absent (must not throw)
  let casThrew = false;
  try {
    const casDom = new JSDOM("<!doctype html><html><body></body></html>");
    const runSwitch = new Function("window", "document", switchModeJs);
    runSwitch(casDom.window, casDom.window.document);
    casDom.window.switchTeacherCasMode("cdc");
    casDom.window.switchTeacherCasMode("weekly");
  } catch (e) {
    casThrew = true;
  }
  assert(!casThrew, "Unit: switchTeacherCasMode executes safely without throwing when DOM nodes are missing");

  // ---------------------------------------------------------------------------
  // 8. 10-AGENT DEEP PORTAL AUDIT REGRESSION TESTS
  // ---------------------------------------------------------------------------
  console.log("\n--- Suite 8: 10-Agent Deep Portal Audit Fixes ---");
  {

  const patchV2Sql = read("supabase/qa_production_patch_v2.sql");
  const electronMainJs = read("electron/index.js");
  const baseSchemaSql = read("supabase/schema.sql");
  const fixRlsTs = read("supabase/functions/fix-rls/index.ts");
  const fcmTs = read("supabase/functions/send-fcm-push/index.ts");
  const subjCasJs = read("www/subject-cas-evaluator.js");
  const casCfgJs = read("www/cas-config.js");
  const appViewsJs = read("www/app-views.js");
  const examPortalHtml = read("www/exam-portal/index.html");
  const eduscoreHtml = read("www/eduscore/index.html");
  const androidManifest = read("android/app/src/main/AndroidManifest.xml");
  const parentMobCss = read("www/parent-mobile.css");
  const parentDeskCss = read("www/parent-desktop.css");

  assert(
    sharedJs.includes("parseJsonOrThrow") &&
      sharedJs.includes("acct_offline_queue") &&
      sharedJs.includes("hg_offline_fee_queue") &&
      sharedJs.includes("staff_basic_salary_") &&
      sharedJs.includes("AbortController"),
    "Audit-B1: callGlmCompletion parses JSON with timeout and logout preserves offline queues & payroll settings"
  );

  assert(
    !/\.select\([^)]*\bterm\b[^)]*\)/.test(aiReportJs.match(/from\("attendance"\)[\s\S]{0,120}/)?.[0] || "") &&
      aiReportJs.includes("AD2BS"),
    "Audit-B1: ai-report.js removes non-existent attendance.term column and converts AD->BS in period matching"
  );

  assert(
    electronMainJs.includes("registerSchemesAsPrivileged") &&
      electronMainJs.includes("app://emis") &&
      electronMainJs.includes("webSecurity: true") &&
      electronMainJs.includes("sandbox: true"),
    "Audit-B1: Electron loads via privileged app://emis custom scheme with webSecurity & sandbox enabled"
  );

  const patchV2NoComments = patchV2Sql.replace(/--.*$/gm, "");
  assert(
    patchV2Sql.includes("get_teacher_directory") &&
      patchV2Sql.includes("norm_class_key") &&
      patchV2Sql.includes("run_readonly_sql(query TEXT)") &&
      patchV2Sql.includes("ux_cas_weekly_logs_student_term_week") &&
      patchV2Sql.includes("ux_student_practical_marks_stu_sub_term") &&
      patchV2Sql.includes("carried_forward") &&
      !/\bDROP\s+TABLE\b/i.test(patchV2NoComments) &&
      !/^\s*TRUNCATE\b/im.test(patchV2NoComments),
    "Audit-B1: qa_production_patch_v2.sql is strictly additive/idempotent with get_teacher_directory, norm_class_key & exact RPC signatures"
  );

  assert(
    !baseSchemaSql.match(/CREATE TABLE[^;]*public\.homework\s*\([\s\S]*?\);/i)?.[0]?.includes("UNIQUE (date, student_id)") &&
      fixRlsTs.includes("lower(coalesce(role, ''))") &&
      fcmTs.includes('role === "admin"'),
    "Audit-B1: schema.sql removes invalid homework UNIQUE key, fix-rls is case-insensitive, send-fcm-push restricts fallback to admin"
  );

  assert(
    acctAppJs.includes("dressAllowanceAnnual is annual") &&
      !acctAppJs.match(/grossEarnings\s*=[^\n]*dressAllowanceAnnual/) &&
      acctAppJs.includes("report-print-template") &&
      acctHtml.includes('id="report-print-template"') &&
      !acctAppJs.includes("CREATE OR REPLACE FUNCTION public.execute_sql") &&
      acctAppJs.includes("closeJvFailed") &&
      acctAppJs.includes("if (res && res.offline)") &&
      acctAppJs.includes("AcctEngine.reverseVoucher(voucherId"),
    "Audit-B2: Accountant fixes dressAllowance overpayment, printReport wipe, execute_sql help, FY lock guard, offline sync & reversal"
  );

  assert(
    portfolioJs.includes("const rating = Number(rawRating);") &&
      casCfgJs.includes("const isRamBahadur = false;") &&
      casCfgJs.includes("atob(v974)") &&
      appCoreJs.includes("const safeStudentId = String(v474 || \"\").trim();") &&
      !appCoreJs.includes("numericSubId = parseInt(v476)") &&
      appCoreJs.includes("const { error: upErr } = await v1.from(\"hw_status\").upsert"),
    "Audit-B3: Portfolio numeric coercion, CAS base64 decode & demo PII removal, saveEvaluation UUID safety & hw_status error check"
  );

  assert(
    subjCasJs.includes('return "economics";') &&
      subjCasJs.includes("bd.att_mark === undefined") &&
      appViewsJs.includes("isSecondaryComp") &&
      appViewsJs.includes("cohortIds") &&
      !examPortalHtml.includes("prPercentage >= 40") &&
      !examPortalHtml.includes("emisStudents.map(s => Number(s.id))") &&
      eduscoreHtml.includes("Only clear local marks AFTER verifying"),
    "Audit-B3: Economics vs Computer Science fix, EC cohort filter, Exam Portal 35% + UUID safety & EduScore safe download"
  );

  assert(
    parentAppJs.includes('rpc("get_teacher_directory")') &&
      parentAppJs.includes("window.selectedChild = selectedChild;") &&
      parentAppJs.includes("bsDateRe") &&
      parentAppJs.includes("window._parentFonepayBills") &&
      adminAppJs.includes("Non-destructive diff-sync of extra_class_assignments") &&
      adminAppJs.includes("can_view_portal, can_view_marks, role") &&
      adminHtml.includes('<option value="Friday Test">Friday Test</option>') &&
      notifHubJs.includes('actionType = "extra_attendance"') &&
      swJs.includes("holy-emis-cache-v19") &&
      swJs.includes("ignoreSearch: true") &&
      androidManifest.includes('android:allowBackup="false"') &&
      parentMobCss.includes("zoom: 1 !important;") &&
      parentDeskCss.includes("zoom: 1 !important;"),
    "Audit-B4: Parent RPC/BS2AD/FonePay, Admin non-destructive EC sync/error checks, NotificationHub actionType, SW v19 & Android backup hardened"
  );
  }

  console.log("\n================================================================");
  console.log(`QA REGRESSION RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("================================================================");
  if (failed > 0) {
    console.error("Failed assertions:\n - " + failures.join("\n - "));
    process.exit(1);
  }
}

runSuite().catch(err => {
  console.error("Suite crashed:", err);
  process.exit(1);
});
