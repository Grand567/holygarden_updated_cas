import v1 from "./supabase.js";
import { validateSession, logout, openModal, closeModal, toast, escapeHtml, sortClassList, formatDateLabel, getLocalToday, initNepaliDatePicker, fetchAllPaginated } from "./shared.js";
import * as AcctEngine from "./accounts-engine.js";

// Alias fallback for Nepali datepicker library formatting function
if (window.NepaliFunctions && !window.NepaliFunctions.ConvertToDateFormat) {
    window.NepaliFunctions.ConvertToDateFormat = window.NepaliFunctions.ConvertToDateFormat;
}

window.supabaseClient = v1;
let allStudents = [];
let allFees = [];
let allParents = [];
let allTransactions = [];
let allExpenditures = [];
let allAccounts = [];
let allFiscalYears = [];
let allVouchers = [];
let allInvoices = [];
let currentTab = "dashboard";
let currentAccountingSubTab = "coa";

async function initAccountantApp() {
  // FY 2083/84: Migrate old localStorage tax settings (remove isMarried, add new fields)
  try {
    const migrateKeys = Object.keys(localStorage).filter(k => k.startsWith('staff_tax_settings_'));
    migrateKeys.forEach(k => {
      try {
        const raw = JSON.parse(localStorage.getItem(k));
        if (raw && !raw._fy2083) {
          raw.isMarried = false;
          if (!raw.teacherType) raw.teacherType = 'private';
          if (raw.kskEnrolled === undefined) raw.kskEnrolled = false;
          if (raw.lagani === undefined) raw.lagani = 0;
          if (raw.incentive === undefined) raw.incentive = 0;
          if (raw.principalAllowance === undefined) raw.principalAllowance = 0;
          if (raw.durgamBhatta === undefined) raw.durgamBhatta = 0;
          if (raw.pan === undefined) raw.pan = '';
          if (raw.dressAllowanceAnnual === undefined) raw.dressAllowanceAnnual = 0;
          raw._fy2083 = true;
          localStorage.setItem(k, JSON.stringify(raw));
        }
      } catch(e) {}
    });
    if (migrateKeys.length > 0) console.log('[FY 2083/84 Migration] Updated', migrateKeys.length, 'staff records');
  } catch(e) {}

function hideSplashScreen() {
  const v5 = document.getElementById("splash-screen");
  if (v5) {
    v5.classList.add("hidden");
    v5.style.opacity = "0";
    v5.style.pointerEvents = "none";
    setTimeout(() => { try { v5.remove(); } catch(e) {} }, 300);
  }
}
const globalSplashTimeout = setTimeout(() => hideSplashScreen(), 3000);

  const v2 = await validateSession();
  if (!v2) {
    hideSplashScreen();
    return;
  }
  window.currentUserId = v2.user.id;
  try {
    const v3 = v2.user.id;
    const v4 = window.currentUserProfile || (await v1.from("profiles").select("role").eq("id", v3).single()).data;
    const v4Role = (v4 && v4.role || '').toLowerCase();
    if (!v4 || !['accountant','admin','cashier'].includes(v4Role)) {
      hideSplashScreen();
      toast("Access denied: Accountant / Cashier role required.");
      setTimeout(() => window.location.href = "login.html", 1500);
      return;
    }
    window.currentUserProfile = window.currentUserProfile || v4;
    // Give engine access to the student list for FonePay review panel
    window.allStudentsRef = () => allStudents;
    AcctEngine.initAcctEngine();
    setupTabSwitching();
    window.switchTab("dashboard", false);
    history.replaceState({
      tab: "dashboard"
    }, "");
    hideSplashScreen();
    await loadInitialData();
    if (window.initNepaliDatePicker) {
      window.initNepaliDatePicker(".nepali-date-picker");
    }
    setTimeout(() => {
      if (window.updateNotificationBadges) {
        window.updateNotificationBadges();
      }
      if (window.initNotificationSubscription) {
        window.initNotificationSubscription();
      }
    }, 1000);
    lucide.createIcons();
  } catch (v6) {
    console.error("Initialization error:", v6);
    toast("Error connecting to server.");
    const v7 = document.getElementById("splash-screen");
    if (v7) {
      v7.remove();
    }
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAccountantApp);
} else {
  initAccountantApp();
}
window.dbErrors = {};
async function safeQuery(v8, tableName) {
  try {
    const {
      data: v9,
      error: v10
    } = await v8;
    if (v10) {
      throw v10;
    }
    return v9 || [];
  } catch (v11) {
    console.error("safeQuery failed for " + tableName + ":", v11);
    if (tableName) {
      window.dbErrors[tableName] = v11;
    }
    return [];
  }
}
async function loadStudentsDelta() {
  const cachedStr = localStorage.getItem("accountant_students_cache");
  const lastSync = localStorage.getItem("accountant_students_sync");
  let cachedStudents = [];
  if (cachedStr) {
    try { cachedStudents = JSON.parse(cachedStr); } catch(e){}
  }
  let query = v1.from("students").select("id, name, class, roll, updated_at, is_deleted");
  if (cachedStudents.length > 0 && lastSync) {
    query = query.gt("updated_at", lastSync);
  }
  const newData = await safeQuery(query, "students");
  let maxUpdatedAt = lastSync || "1970-01-01T00:00:00Z";
  
  if (newData && newData.length > 0) {
    const updatedMap = new Map();
    newData.forEach(s => {
      updatedMap.set(String(s.id), s);
      if (s.updated_at && s.updated_at > maxUpdatedAt) maxUpdatedAt = s.updated_at;
    });
    let merged = cachedStudents.filter(s => {
      const u = updatedMap.get(String(s.id));
      if (u && u.is_deleted) return false;
      if (u) return false;
      return true;
    });
    newData.forEach(s => {
      if (!s.is_deleted) merged.push({ id: s.id, name: s.name, class: s.class, roll: s.roll });
    });
    cachedStudents = merged;
  }
  // Reconcile against live active IDs (paginated) so hard-deleted students don't stay as ghosts in cache
  if (cachedStudents.length > 0 && lastSync) {
    try {
      const liveIds = await fetchAllPaginated(
        (s, e) => v1.from("students").select("id").or("is_deleted.is.null,is_deleted.eq.false").range(s, e)
      );
      if (Array.isArray(liveIds) && liveIds.length > 0) {
        const liveSet = new Set(liveIds.map(r => String(r.id)));
        cachedStudents = cachedStudents.filter(s => liveSet.has(String(s.id)));
      }
    } catch (_reconcileErr) {}
  }
  localStorage.setItem("accountant_students_sync", maxUpdatedAt);
  localStorage.setItem("accountant_students_cache", JSON.stringify(cachedStudents));
  return cachedStudents;
}
async function safeFetchAll(queryFactory, tableName, fallbackFactory) {
  try {
    return await fetchAllPaginated(queryFactory);
  } catch (v11) {
    if (typeof fallbackFactory === "function") {
      try {
        console.warn("Primary query failed for " + tableName + ", retrying safe fallback:", v11?.message || v11);
        return await fetchAllPaginated(fallbackFactory);
      } catch (v11b) {
        console.error("safeFetchAll fallback failed for " + tableName + ":", v11b);
        if (tableName) window.dbErrors[tableName] = v11b;
        return [];
      }
    }
    console.error("safeFetchAll failed for " + tableName + ":", v11);
    if (tableName) {
      window.dbErrors[tableName] = v11;
    }
    return [];
  }
}
function getBsAdPair(bsVal) {
  let adStr = new Date().toISOString().split("T")[0];
  let bsStr = (bsVal || "").trim() || getLocalToday();
  if (window.NepaliFunctions) {
    try {
      if (bsStr && bsStr.split("-").length === 3 && parseInt(bsStr.split("-")[0], 10) > 2050) {
        const converted = window.NepaliFunctions.BS2AD(bsStr, "YYYY-MM-DD", "YYYY-MM-DD");
        if (converted) adStr = converted;
      } else if (bsStr && bsStr.split("-").length === 3) {
        adStr = bsStr;
        const convertedBs = window.NepaliFunctions.AD2BS(adStr, "YYYY-MM-DD", "YYYY-MM-DD");
        if (convertedBs) bsStr = convertedBs;
      }
    } catch (_) {}
  }
  return { bsStr, adStr };
}
function toBsDateStr(adDateStr) {
  if (!adDateStr) return "";
  const clean = String(adDateStr).split("T")[0];
  if (window.NepaliFunctions) {
    try {
      const converted = window.NepaliFunctions.AD2BS(clean, "YYYY-MM-DD", "YYYY-MM-DD");
      if (converted) return converted;
    } catch (_) {}
  }
  return clean;
}
function resolveFiscalYearForAd(adDateStr) {
  const d = String(adDateStr || new Date().toISOString().split("T")[0]).split("T")[0];
  const matched = (allFiscalYears || []).find(fy => (!fy.start_date_ad || d >= fy.start_date_ad) && (!fy.end_date_ad || d <= fy.end_date_ad));
  if (matched) return matched;
  return (allFiscalYears || []).find(fy => !fy.is_closed) || (allFiscalYears || [])[0] || null;
}
window.populateFiscalYearSelectors = function () {
  const auditFy = document.getElementById("audit-fy-filter");
  const accFy = document.getElementById("acc-report-fy");
  const sorted = [...(allFiscalYears || [])].sort((a, b) => String(b.year_bs || "").localeCompare(String(a.year_bs || "")));
  if (auditFy) {
    const prev = auditFy.value;
    auditFy.innerHTML = '<option value="ALL">All Dates / Custom</option>' +
      sorted.map(fy => `<option value="${escapeHtml(fy.id)}">FY ${escapeHtml(fy.year_bs)}${fy.is_closed ? " (Closed)" : ""}</option>`).join("");
    if (prev && Array.from(auditFy.options).some(o => o.value === prev)) auditFy.value = prev;
  }
  if (accFy) {
    const prev2 = accFy.value;
    accFy.innerHTML = '<option value="CUSTOM">Custom B.S. Range</option>' +
      sorted.map(fy => `<option value="${escapeHtml(fy.id)}">FY ${escapeHtml(fy.year_bs)}${fy.is_closed ? " (Closed)" : ""}</option>`).join("");
    if (prev2 && Array.from(accFy.options).some(o => o.value === prev2)) accFy.value = prev2;
  }
};
window.onAuditFiscalYearChange = function (fyId) {
  const fy = (allFiscalYears || []).find(f => String(f.id) === String(fyId));
  const startInp = document.getElementById("audit-start-date");
  const endInp = document.getElementById("audit-end-date");
  if (fy && startInp && endInp) {
    startInp.value = toBsDateStr(fy.start_date_ad);
    endInp.value = toBsDateStr(fy.end_date_ad);
  }
  window.loadAuditLedger();
};
window.onAccReportFiscalYearChange = function (fyId) {
  const fy = (allFiscalYears || []).find(f => String(f.id) === String(fyId));
  const startInp = document.getElementById("report-start-date-bs");
  const endInp = document.getElementById("report-end-date-bs");
  if (fy && startInp && endInp) {
    startInp.value = toBsDateStr(fy.start_date_ad);
    endInp.value = toBsDateStr(fy.end_date_ad);
  }
};
async function loadInitialData() {
  try {
    const [v12, v13, v14, v15, v16, vAccounts, vFiscal, vVouchers, vInvoices] = await Promise.all([
      loadStudentsDelta(),
      safeFetchAll(
        (s, e) => v1.from("fees").select("*").order("created_at", { ascending: false }).range(s, e),
        "fees"
      ),
      safeFetchAll(
        (s, e) => v1.from("transactions").select("*").order("created_at", { ascending: false }).range(s, e),
        "transactions"
      ),
      safeFetchAll(
        (s, e) => v1.from("expenditures").select("*").order("date", { ascending: false }).range(s, e),
        "expenditures"
      ),
      safeQuery(v1.from("profiles").select("id, full_name, mobile, assigned_classes, can_view_portal, can_view_marks").eq("role", "parent"), "profiles"),
      safeQuery(v1.from("accounts").select("id, code, name_en, name_np, account_type, parent_id, is_group, fcgo_code, is_active").order("code"), "accounts"),
      safeQuery(v1.from("fiscal_years").select("id, year_bs, start_date_ad, end_date_ad, is_closed"), "fiscal_years"),
      safeFetchAll(
        (s, e) => v1.from("vouchers").select("*").order("created_at", { ascending: false }).range(s, e),
        "vouchers"
      ),
      safeFetchAll(
        (s, e) => v1.from("student_invoices").select("*").order("created_at", { ascending: false }).range(s, e),
        "student_invoices"
      )
    ]);
    allStudents = v12;
    allFees = v13;
    allTransactions = v14;
    allExpenditures = v15;
    allParents = v16;
    allAccounts = vAccounts;
    allFiscalYears = vFiscal;
    allVouchers = vVouchers;
    allInvoices = vInvoices;
    try {
      const irdRow = (allExpenditures || []).find(e => e.paid_to === "IRD Compliance Config" && e.description);
      if (irdRow) localStorage.setItem("hg_ird_compliance_v1", irdRow.description);
      const facRow = (allExpenditures || []).find(e => e.paid_to === "School Facilities Config" && e.description);
      if (facRow) localStorage.setItem("hg_school_facilities_v1", facRow.description);
    } catch (_) {}
    window.populateFiscalYearSelectors();
    
    // Auto-seed if table is empty and query succeeded
    if (allAccounts && allAccounts.length === 0 && !window.dbErrors["accounts"]) {
      console.log("Accounts table is empty. Auto-seeding default Chart of Accounts...");
      setTimeout(() => {
        window.initializeDefaultAccountingDB();
      }, 1000);
    }
    
    window.renderCurrentTab();
    if (!window._acctSearchListenersBound) {
      window._acctSearchListenersBound = true;
      document.getElementById("student-search")?.addEventListener("input", renderStudents);
      document.getElementById("parent-search")?.addEventListener("input", renderParents);
    }
  } catch (v18) {
    console.error("Load error:", v18);
    toast("Failed to load some data.");
  }
}
window.loadInitialData = loadInitialData;
window.loadMoreStudents = window.loadMoreStudents || function () {};
window.loadMoreExpenses = window.loadMoreExpenses || function () {};
window.renderCurrentTab = function () {
  if (currentTab === "dashboard") {
    renderDashboard();
  }
  if (currentTab === "fees") {
    renderStudents();
  }
  if (currentTab === "expenses") {
    renderExpenditure();
  }
  if (currentTab === "salary") {
    window.renderSalaryGrid();
  }
  if (currentTab === "parents") {
    renderParents();
  }
  if (currentTab === "messages") {
    renderMessages();
  }
  if (currentTab === "reports") {
    window.loadAuditLedger();
  }
  if (currentTab === "accounting") {
    renderAccountingTab();
  }
  lucide.createIcons();
};
window.switchTab = function (v19, v20 = true) {
  const userRole = String(window.currentUserProfile?.role || "").toLowerCase();
  if (userRole === "cashier" && ["salary", "reports", "accounting", "more"].includes(v19)) {
    toast("Access restricted for Cashier role.");
    v19 = "dashboard";
  }
  if (v20 && currentTab !== v19) {
    history.pushState({
      tab: v19
    }, "");
  }
  currentTab = v19;
  const v21 = document.getElementById("nav-item-more");
  const v22 = v21 && window.getComputedStyle(v21).display !== "none";
  const v23 = v22 && ["parents", "reports", "more"].includes(v19) ? "more" : v19;
  document.querySelectorAll(".nav-item").forEach(v26 => {
    v26.classList.toggle("active", v26.dataset.tab === v23);
  });
  document.querySelectorAll(".tab-content").forEach(v27 => {
    v27.classList.toggle("active", v27.id === "tab-" + v19);
  });
  const v24 = {
    dashboard: "Accountant Dashboard",
    fees: "Student Fees & Collections",
    expenses: "Expenditure Ledger",
    salary: "Salary Distribution Voucher",
    messages: "School Announcements",
    parents: "Parent Accounts",
    reports: "Financial Reports",
    more: "More Options",
    accounting: "Accounting & Financial Control"
  };
  const v25 = document.getElementById("view-title");
  if (v25) {
    v25.textContent = v24[v19] || "Accountant Portal";
  }
  if (v19 === "messages") {
    const v28 = document.getElementById("badge-messages");
    if (v28) {
      v28.style.display = "none";
    }
    if (window.currentUserId) {
      localStorage.setItem("msg_last_read_" + window.currentUserId, new Date().toISOString());
    }
  }
  window.renderCurrentTab();
};

window.portalHandleBack = function () {
  if (typeof currentTab !== "undefined" && currentTab !== "dashboard") {
    if (["parents", "reports", "accounting"].includes(currentTab)) {
      const moreNav = document.getElementById("nav-item-more");
      const hasMoreNav = moreNav && window.getComputedStyle(moreNav).display !== "none";
      if (hasMoreNav && currentTab !== "more") {
        window.switchTab("more", false);
        return true;
      }
    }
    window.switchTab("dashboard", false);
    return true;
  }
  return false;
};

window.addEventListener("popstate", v29 => {
  if (window.ignoreNextPopstate) {
    window.ignoreNextPopstate = false;
    return;
  }
  const v30 = document.getElementById("modal-overlay");
  if (v30 && v30.classList.contains("open")) {
    return;
  }
  const v31 = v29.state;
  if (v31 && v31.tab) {
    window.switchTab(v31.tab, false);
  } else {
    window.switchTab("dashboard", false);
  }
});
function setupTabSwitching() {
  document.querySelectorAll(".nav-item").forEach(v32 => {
    v32.addEventListener("click", v33 => {
      v33.preventDefault();
      const v34 = v32.dataset.tab;
      window.switchTab(v34);
    });
  });
}
function isSystemConfigRow(v35) {
  if (!v35) {
    return false;
  }
  const v36 = v35.paid_to === "Global Manual Staff List";
  const v37 = v35.category === "Staff Config" || v35.paid_to === "Staff Profiles Configuration" || v35.description && v35.description.startsWith("[Staff Profiles Config]");
  const v38 = Number(v35.amount) === 0 && (v35.category === "Staff Config" || v35.category === "Salary");
  return v36 || v37 || v38;
}
function renderDashboard() {
  const todayBs = getLocalToday();
  const bsParts = todayBs.split("-");
  const currentBsMonthStart = `${bsParts[0]}-${bsParts[1]}-01`;
  let currentAdMonthStart = currentBsMonthStart;
  if (window.NepaliFunctions) {
    try {
      currentAdMonthStart = window.NepaliFunctions.BS2AD(currentBsMonthStart, "YYYY-MM-DD", "YYYY-MM-DD") || currentBsMonthStart;
    } catch(e) {}
  }
  const todayAd = new Date().toISOString().split("T")[0];
  const activeTransactions = allTransactions.filter(t => t.status !== "voided" && t.status !== "reversal" && Number(t.amount || 0) > 0);
  const v40 = activeTransactions.filter(v52 => (v52.date_ad || (v52.created_at || "").split("T")[0]) === todayAd || (v52.date_bs || formatDateLabel(v52.created_at)) === todayBs).reduce((v53, v54) => v53 + Number(v54.amount || 0), 0);
  const v43 = activeTransactions.filter(v55 => {
    const ad = v55.date_ad || (v55.created_at || "").split("T")[0];
    return ad >= currentAdMonthStart;
  }).reduce((v56, v57) => v56 + Number(v57.amount || 0), 0);
  const v44 = allExpenditures.filter(v58 => !isSystemConfigRow(v58) && v58.status !== "voided" && v58.status !== "reversal" && Number(v58.amount || 0) > 0);
  const v45 = v44.filter(v60 => {
    const dStr = v60.date ? v60.date.split("T")[0] : "";
    return dStr >= currentAdMonthStart;
  }).reduce((v61, v62) => v61 + Number(v62.amount || 0), 0);
  const v46 = allFees.filter(f => f.status !== 'voided' && f.status !== 'reversal' && f.status !== 'carried_forward').reduce((v63, v64) => v63 + Math.max(0, (Number(v64.total_fee) || 0) - (Number(v64.paid_amount) || 0)), 0);
  const v47 = document.getElementById("today-collection");
  if (v47) {
    v47.innerText = "Rs. " + v40.toLocaleString();
  }
  const v48 = document.getElementById("month-collection");
  if (v48) {
    v48.innerText = "Rs. " + v43.toLocaleString();
  }
  const v49 = document.getElementById("month-expenditure");
  if (v49) {
    v49.innerText = "Rs. " + (v45 || 0).toLocaleString();
    v49.style.display = "";
  }
  const v50 = document.getElementById("total-outstanding");
  if (v50) {
    v50.innerText = "Rs. " + v46.toLocaleString();
  }
  const v51 = document.getElementById("recent-transactions-list");
  if (v51) {
    if (activeTransactions.length === 0) {
      v51.innerHTML = "<tr><td colspan=\"5\" style=\"padding:2rem; text-align:center; color:var(--text-muted);\">No transactions recorded yet.</td></tr>";
    } else {
      v51.innerHTML = activeTransactions.slice(0, 5).map(v65 => {
        const v66 = allStudents.find(v67 => v67.id === v65.student_id);
        const fallbackLabel = v66?.name || (v65.description && String(v65.description).split("|")[0].trim()) || (v65.student_id ? "Unlisted Student" : "General Receipt");
        return "\n                    <tr style=\"border-bottom:1px solid #f1f5f9;\">\n                        <td style=\"padding:0.75rem 1rem;\">" + formatDateLabel((v65.date_ad || v65.created_at || "").split("T")[0]) + "</td>\n                        <td style=\"padding:0.75rem 1rem; font-weight:600;\">" + escapeHtml(fallbackLabel) + "</td>\n                        <td style=\"padding:0.75rem 1rem;\" class=\"hide-mobile\"><span style=\"background:#f1f5f9; padding:0.2rem 0.5rem; border-radius:4px; font-family:monospace;\">" + escapeHtml(v65.receipt_no || ("VCH-" + (v65.voucher_no || "000"))) + "</span></td>\n                        <td style=\"padding:0.75rem 1rem; text-align:right; font-weight:700; color:#16a34a;\">Rs. " + Number(v65.amount || 0).toLocaleString() + "</td>\n                        <td style=\"padding:0.75rem 1rem; text-align:right;\">\n                            <button class=\"btn btn-secondary btn-icon\" style=\"width:28px; height:28px; padding:0; display:inline-flex; align-items:center; justify-content:center;\" onclick=\"window.printReceipt('" + v65.fee_id + "', '" + v65.student_id + "', '" + v65.id + "')\" title=\"Print Receipt\">\n                                <i data-lucide=\"printer\" style=\"width:12px; height:12px;\"></i>\n                            </button>\n                        </td>\n                    </tr>\n                ";
      }).join("");
    }
  }
}
window.filterExpenditures = function () {
  renderExpenditure();
};
function renderExpenditure() {
  const v68 = document.getElementById("expenditure-list");
  if (!v68) {
    return;
  }
  const searchQ = (document.getElementById("exp-search")?.value || "").trim().toLowerCase();
  const catFilter = document.getElementById("exp-category-filter")?.value || "ALL";
  const dateFilter = (document.getElementById("exp-date-filter")?.value || "").trim().toLowerCase();
  const v69 = allExpenditures.filter(v70 => {
    if (isSystemConfigRow(v70)) return false;
    if (catFilter !== "ALL" && String(v70.category || "") !== catFilter) return false;
    if (dateFilter) {
      const adStr = String(v70.date || "").split("T")[0].toLowerCase();
      const bsStr = String(v70.date_bs || toBsDateStr(adStr) || "").toLowerCase();
      if (!adStr.includes(dateFilter) && !bsStr.includes(dateFilter)) return false;
    }
    if (searchQ) {
      const hay = [v70.paid_to, v70.vendor_name, v70.description, v70.vendor_pan, v70.bill_number, v70.category, v70.payment_method]
        .filter(Boolean).join(" ").toLowerCase();
      if (!hay.includes(searchQ)) return false;
    }
    return true;
  });
  if (v69.length === 0) {
    v68.innerHTML = "<tr><td colspan=\"4\" style=\"padding:2rem; text-align:center; color:var(--text-muted);\">" + (searchQ || catFilter !== "ALL" || dateFilter ? "No expenses match the current filter." : "No expenses recorded yet.") + "</td></tr>";
    return;
  }
  v68.innerHTML = v69.map(v71 => {
    const isVoidOrRev = v71.status === "voided" || v71.status === "reversal";
    let v72 = escapeHtml(v71.description || "-");
    if (v71.payment_method) {
      v72 += " <span style=\"font-size:0.7rem;color:#64748b;\">(" + escapeHtml(v71.payment_method) + (v71.bill_number ? " · Bill #" + escapeHtml(v71.bill_number) : "") + ")</span>";
    }
    let v73 = "";
    const recUrl = v71.receipt_url || v71.receipt_path;
    if (recUrl) {
      v73 += "<button class=\"btn btn-secondary btn-icon\" style=\"width:26px; height:26px; padding:0; display:inline-flex; align-items:center; justify-content:center; margin-right:4px;\" onclick=\"window.AcctEngine.openReceipt('" + escapeHtml(recUrl) + "')\" title=\"View Receipt\"><i data-lucide=\"image\" style=\"width:12px; height:12px;\"></i></button>";
    }
    if (v71.category === "Salary" && v71.description && v71.description.startsWith("[Salary Voucher:")) {
      const v74 = v71.description.split(" JSON:")[0];
      const v75 = v74.replace("[", "").replace("]", "");
      v72 = "<span style=\"display:inline-flex; align-items:center; gap:0.4rem; font-weight:600; color:var(--primary);\"><i data-lucide=\"wallet\" style=\"width:14px; height:14px; margin-right:4px;\"></i> " + escapeHtml(v75) + "</span>";
      v73 += "\n                <button class=\"btn btn-secondary btn-icon\" style=\"width:26px; height:26px; padding:0; display:inline-flex; align-items:center; justify-content:center; margin-right:4px;\" onclick=\"window.reprintSalaryVoucher('" + v71.id + "')\" title=\"Print Salary Voucher\">\n                    <i data-lucide=\"printer\" style=\"width:12px; height:12px;\"></i>\n                </button>\n            ";
    }
    const statusChip = isVoidOrRev ? " <span style=\"font-size:0.65rem;font-weight:800;padding:1px 5px;border-radius:4px;background:#fee2e2;color:#991b1b;\">" + escapeHtml(String(v71.status).toUpperCase()) + "</span>" : "";
    const voidBtn = isVoidOrRev ? "" : "\n                            <button class=\"btn btn-secondary btn-icon\" style=\"width:26px; height:26px; padding:0; display:inline-flex; align-items:center; justify-content:center; color:var(--error); background:var(--error-light); border:none;\" onclick=\"window.voidExpense('" + v71.id + "')\" title=\"Void Expense\">\n                                <i data-lucide=\"slash\" style=\"width:12px; height:12px;\"></i>\n                            </button>";
    return "\n            <tr style=\"border-bottom:1px solid #f1f5f9;" + (isVoidOrRev ? "opacity:0.55;" : "") + "\">\n                <td style=\"padding:0.75rem 1rem;\">" + formatDateLabel(v71.date) + "</td>\n                <td style=\"padding:0.75rem 1rem;\"><span style=\"background:var(--primary-light); color:var(--primary); padding:0.2rem 0.5rem; border-radius:4px; font-size:0.75rem; font-weight:600;\">" + escapeHtml(v71.category) + "</span>" + statusChip + "</td>\n                <td style=\"padding:0.75rem 1rem;\">\n                    <div style=\"display:flex; align-items:center; justify-content:space-between; gap: 0.5rem;\">\n                        <span>" + v72 + "</span>\n                        <div style=\"display:flex; align-items:center; gap:0.25rem;\">\n                            " + v73 + voidBtn + "\n                        </div>\n                    </div>\n                </td>\n                <td style=\"padding:0.75rem 1rem; text-align:right; font-weight:700; color:#dc2626;\">Rs. " + Number(v71.amount || 0).toLocaleString() + "</td>\n            </tr>\n        ";
  }).join("");
  lucide.createIcons();
}
window.voidExpense = async function (v76) {
  const reason = AcctEngine.askReason("Reason for voiding this expense (required):");
  if (!reason) return;
  try {
    toast("Voiding expense...");
    await AcctEngine.voidExpense(v76, reason);
    toast("✅ Expense voided and reversal posted to ledger!");
    await loadInitialData();
  } catch (v78) {
    console.error("Void expense error:", v78);
    toast("Error voiding expense: " + v78.message);
  }
};
window.reprintSalaryVoucher = function (v79) {
  const v80 = allExpenditures.find(v81 => v81.id === v79);
  if (!v80 || !v80.description) {
    return;
  }
  try {
    const v82 = v80.description.substring(v80.description.indexOf("JSON:") + 5);
    const v83 = JSON.parse(v82);
    if (v83 && v83.rows) {
      salaryState.rows = v83.rows.filter(v88 => {
        const v89 = (v88.name || "").toLowerCase();
        const v90 = (v88.post || "").toLowerCase();
        return !v89.includes("super admin") && !v89.includes("administrator") && !v89.includes("admin account") && !v89.includes("accountant") && !v90.includes("admin") && !v90.includes("accountant");
      });
      const v84 = v80.description.split(" JSON:")[0];
      const v85 = v84.replace("[", "").replace("]", "").split(" ");
      salaryState.year = v85[2] || "2083";
      salaryState.month = v85[3] || "Baisakh";
      const v86 = document.getElementById("salary-year");
      const v87 = document.getElementById("salary-month");
      if (v86) {
        v86.value = salaryState.year;
      }
      if (v87) {
        v87.value = salaryState.month;
      }
      window.printSalaryVoucher();
    }
  } catch (v91) {
    console.error("Reprint error:", v91);
    toast("Failed to parse salary details: " + v91.message);
  }
};
window.updateExpenseTdsPreview = function () {
  const amt = Number(document.getElementById("exp-amount")?.value || 0);
  const preset = document.getElementById("exp-tds-preset")?.value || "0";
  const rateInput = document.getElementById("exp-tds-rate");
  if (rateInput && preset !== "custom") {
    rateInput.value = preset;
  }
  const rate = Math.max(0, Math.min(100, Number(rateInput?.value || 0)));
  const method = document.getElementById("exp-method")?.value || "Cash";
  const category = document.getElementById("exp-category")?.value || "";
  const hasVat = !!document.getElementById("exp-has-vat")?.checked;
  const pan = (document.getElementById("exp-vendor-pan")?.value || "").trim();
  const tdsBase = hasVat ? Math.round((amt / 1.13) * 100) / 100 : amt;
  const tdsAmt = Math.round(tdsBase * rate) / 100;
  const netAmt = Math.round((amt - tdsAmt) * 100) / 100;
  const box = document.getElementById("exp-tds-preview");
  if (!box) return;
  const warnings = [];
  if (pan && !/^\d{9}$/.test(pan)) warnings.push("Vendor PAN should be 9 digits.");
  if (rate > 0 && !pan) warnings.push("Enter 9-digit Vendor PAN for IRD e-TDS Annex reporting.");
  if (!/salary/i.test(category) && amt > 2000 && !pan) warnings.push("Sec. 21(1)(d2): Vendor invoice > Rs. 2,000 requires Vendor PAN for tax deductibility.");
  if (method === "Cash" && amt > 25000) warnings.push("Income Tax Act Sec. 21(2): Single cash payment > Rs. 25,000 may be tax-disallowable; prefer Bank/Cheque.");
  box.innerHTML = `<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.4rem;">
    <span>Gross Expense: <strong>Rs. ${amt.toLocaleString()}</strong>${hasVat ? ` <small style="color:#64748b;">(Pre-VAT Base: Rs. ${tdsBase.toLocaleString()})</small>` : ""}</span>
    <span>TDS Withheld (2010): <strong style="color:#dc2626;">Rs. ${tdsAmt.toLocaleString()}</strong></span>
    <span>Net Paid: <strong style="color:#15803d;">Rs. ${netAmt.toLocaleString()}</strong></span>
  </div>${warnings.length ? `<div style="margin-top:4px;color:#b45309;font-weight:600;">⚠️ ${escapeHtml(warnings.join(" "))}</div>` : ""}`;
};

window.openAddExpenseModal = function () {
  const v92 = ["Salary", "Rent", "Utilities", "Stationery", "Maintenance", "Marketing", "Audit / Consultancy", "Transport / Hire", "Miscellaneous"];
  const todayBs = toBsDateStr(getLocalToday());
  openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">Record New Expense (Nepal IRD)</p>\n        <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">Category</label>\n                <select id=\"exp-category\" class=\"form-input\" onchange=\"window.updateExpenseTdsPreview()\">\n                    " + v92.map(v93 => "<option value=\"" + v93 + "\">" + v93 + "</option>").join("") + "\n                </select>\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Payment Method</label>\n                <select id=\"exp-method\" class=\"form-input\" onchange=\"window.updateExpenseTdsPreview()\">\n                    <option value=\"Cash\">Cash</option>\n                    <option value=\"Bank Transfer\">Bank Transfer</option>\n                    <option value=\"Cheque\">Cheque</option>\n                    <option value=\"FonePay\">FonePay</option>\n                </select>\n            </div>\n        </div>\n        <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">Gross Bill Amount (Rs.)</label>\n                <input type=\"number\" id=\"exp-amount\" class=\"form-input\" placeholder=\"0.00\" oninput=\"window.updateExpenseTdsPreview()\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Expense Date (B.S.)</label>\n                <input type=\"text\" id=\"exp-date-bs\" class=\"form-input nepali-date-picker\" value=\"" + escapeHtml(todayBs) + "\">\n            </div>\n        </div>\n        <div style=\"display:grid; grid-template-columns:2fr 1fr; gap:0.5rem;\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">IRD Vendor TDS Heading (Sec. 88/89)</label>\n                <select id=\"exp-tds-preset\" class=\"form-input\" onchange=\"window.updateExpenseTdsPreview()\">\n                    <option value=\"0\">0% — Goods Purchase / Exempt</option>\n                    <option value=\"1.5\">1.5% — Service / Contract / Vehicle Rent (VAT Reg.)</option>\n                    <option value=\"15\">15% — Service / Consultancy / Audit (PAN-only)</option>\n                    <option value=\"10\">10% — Commercial / House Rent (Entity)</option>\n                    <option value=\"2.5\">2.5% — Carriage / Transport (Non-VAT)</option>\n                    <option value=\"custom\">Custom Rate (%)</option>\n                </select>\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">TDS %</label>\n                <input type=\"number\" id=\"exp-tds-rate\" class=\"form-input\" value=\"0\" min=\"0\" max=\"100\" step=\"0.1\" oninput=\"document.getElementById('exp-tds-preset').value='custom'; window.updateExpenseTdsPreview();\">\n            </div>\n        </div>\n        <label style=\"display:inline-flex; align-items:center; gap:6px; font-size:0.75rem; font-weight:600; color:#334155; margin:0 0 0.55rem 0; cursor:pointer;\"><input type=\"checkbox\" id=\"exp-has-vat\" onchange=\"window.updateExpenseTdsPreview()\"> 13% VAT Included in Bill (Compute TDS on Pre-VAT Base &amp; log in VAT Purchase Register)</label>\n        <div id=\"exp-tds-preview\" style=\"background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:0.55rem 0.75rem; font-size:0.75rem; margin-bottom:0.75rem;\"></div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Description</label>\n            <input type=\"text\" id=\"exp-desc\" class=\"form-input\" placeholder=\"Details about expense...\">\n        </div>\n        <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">Vendor Name (Paid To)</label>\n                <input type=\"text\" id=\"exp-paid-to\" class=\"form-input\" placeholder=\"Recipient name...\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Vendor PAN (9 digits)</label>\n                <input type=\"text\" id=\"exp-vendor-pan\" class=\"form-input\" maxlength=\"9\" placeholder=\"e.g. 301234567\" oninput=\"window.updateExpenseTdsPreview()\">\n            </div>\n        </div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Bill/Invoice Number</label>\n            <input type=\"text\" id=\"exp-bill-no\" class=\"form-input\" placeholder=\"e.g. INV-1002\">\n        </div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Attach Receipt (Image)</label>\n            <input type=\"file\" id=\"exp-receipt\" class=\"form-input\" accept=\"image/*\">\n        </div>\n        <button class=\"btn btn-primary btn-block\" id=\"btn-save-expense\" onclick=\"window.submitExpense()\">Save Expense</button>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:0.5rem\" onclick=\"window.closeModal()\">Cancel</button>\n    ");
  window.updateExpenseTdsPreview();
  if (window.initNepaliDatePicker) {
    setTimeout(() => window.initNepaliDatePicker(".nepali-date-picker"), 60);
  }
};

window.compressImage = function(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = event => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 800;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
        } else {
          if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = error => reject(error);
    };
    reader.onerror = error => reject(error);
  });
};

window.uploadToImgur = async function(base64Image) {
  // DEPRECATED: replaced by Supabase private storage via AcctEngine.uploadReceipt()
  // Keeping for backward compatibility with any older calls.
  console.warn("[Accounts] uploadToImgur is deprecated; use AcctEngine.uploadReceipt().");
  try { return await AcctEngine.uploadReceipt(base64Image); } catch(e) {
    console.error("Receipt upload error:", e); return null;
  }
};

window.submitExpense = async function () {
  const v94 = document.getElementById("exp-category").value;
  const vMethod = document.getElementById("exp-method")?.value || "Cash";
  const vDateBs = document.getElementById("exp-date-bs")?.value || getLocalToday();
  const { bsStr, adStr } = getBsAdPair(vDateBs);
  const v95 = Number(document.getElementById("exp-amount").value);
  const tdsRate = Math.max(0, Math.min(100, Number(document.getElementById("exp-tds-rate")?.value || 0)));
  const hasVat = !!document.getElementById("exp-has-vat")?.checked;
  const v96 = document.getElementById("exp-desc").value;
  const v97 = document.getElementById("exp-paid-to").value;
  const vPan = (document.getElementById("exp-vendor-pan").value || "").trim();
  const vBillNo = (document.getElementById("exp-bill-no").value || "").trim();
  const vReceiptInput = document.getElementById("exp-receipt");

  if (!v95 || v95 <= 0) { toast("Please enter a valid amount."); return; }
  if (vPan && !/^\d{9}$/.test(vPan)) { toast("Vendor PAN must be exactly 9 digits."); return; }

  const tdsBase = hasVat ? Math.round((v95 / 1.13) * 100) / 100 : v95;
  const tdsAmt = Math.round(tdsBase * tdsRate) / 100;
  const netPaid = Math.round((v95 - tdsAmt) * 100) / 100;
  if (netPaid <= 0 && tdsAmt <= 0) { toast("Invalid net payable."); return; }

  const btn = document.getElementById("btn-save-expense");
  if (btn) { btn.innerText = "Saving..."; btn.disabled = true; }

  try {
    let receiptPath = null;
    if (vReceiptInput.files && vReceiptInput.files[0]) {
      toast("Uploading receipt to private storage...");
      const compressed = await window.compressImage(vReceiptInput.files[0]);
      try { receiptPath = await AcctEngine.uploadReceipt(compressed); }
      catch(e) { toast("⚠️ Receipt upload failed — saving record without receipt."); }
    }

    if (tdsRate > 0) {
      const vatAmt = hasVat ? Math.round((v95 - tdsBase) * 100) / 100 : 0;
      const tdsMeta = `[TDS ${tdsRate}% | Gross Rs.${v95} | TDS Rs.${tdsAmt}${hasVat ? " | VAT Rs." + vatAmt : ""}${vPan ? " | PAN " + vPan : ""}]`;
      const descWithTds = ((v96 || "").trim() ? v96.trim() + " " : "") + tdsMeta;
      let postedVid = null;
      const preferredCode = /salary/i.test(v94) ? "5010" : (/rent|util|maint|transport/i.test(v94) ? "5030" : "5090");
      const expAcc = (allAccounts || []).find(a => a.code === preferredCode) || (allAccounts || []).find(a => a.code === "5090") || (allAccounts || []).find(a => a.code === "5030") || (allAccounts || []).find(a => a.account_type === "EXPENSE" && !a.is_group);
      const tdsAcc = (allAccounts || []).find(a => a.code === "2010");
      const payCode = vMethod === "Cash" ? "1010" : (vMethod === "FonePay" ? "1040" : "1020");
      const payAcc = (allAccounts || []).find(a => a.code === payCode) || (allAccounts || []).find(a => a.code === "1010");

      let { data: expInserted, error: expErr } = await v1.from("expenditures").insert({
        category: v94, amount: netPaid, description: descWithTds, paid_to: v97,
        vendor_name: v97, vendor_pan: vPan || null, bill_number: vBillNo || null,
        payment_method: vMethod, receipt_url: receiptPath,
        recorded_by: window.currentUserProfile?.id,
        date: adStr + "T00:00:00Z", status: "active"
      }).select();
      if (expErr) {
        const fb = await v1.from("expenditures").insert({
          category: v94, amount: netPaid, description: descWithTds, paid_to: v97,
          payment_method: vMethod, recorded_by: window.currentUserProfile?.id, date: adStr + "T00:00:00Z"
        }).select();
        expInserted = fb.data;
        expErr = fb.error;
      }
      if (expErr) throw expErr;
      const expId = expInserted && expInserted[0] ? expInserted[0].id : null;

      if (expAcc && tdsAcc && payAcc && typeof AcctEngine.postVoucher === "function" && AcctEngine.ledgerReady()) {
        const vItems = [
          { account_id: expAcc.id, debit: v95, credit: 0, remarks: v94 + (v96 ? ": " + v96 : "") },
          { account_id: tdsAcc.id, debit: 0, credit: tdsAmt, remarks: (v97 || v94) + (vPan ? " (PAN:" + vPan + ")" : "") + ` | TDS ${tdsRate}%` }
        ];
        if (netPaid > 0) {
          vItems.push({ account_id: payAcc.id, debit: 0, credit: netPaid, remarks: vMethod + " Paid" });
        }
        try {
          postedVid = await AcctEngine.postVoucher({
            type: "PAYMENT",
            dateAd: adStr,
            dateBs: bsStr,
            narration: `Expense (${v94}): ${v97 || v96 || "-"} | Gross Rs.${v95}, TDS ${tdsRate}% Rs.${tdsAmt}`,
            items: vItems,
            sourceType: "expense",
            sourceId: expId
          });
          if (postedVid && expId) {
            await Promise.resolve(v1.from("expenditures").update({ voucher_id: postedVid }).eq("id", expId)).catch(() => {});
            await Promise.resolve(v1.from("voucher_items").update({ tds_rate: tdsRate, tds_amount: tdsAmt }).eq("voucher_id", postedVid).eq("account_id", tdsAcc.id)).catch(() => {});
          }
        } catch (vPostErr) {
          console.warn("TDS voucher fallback:", vPostErr);
        }
      }
      toast(`✅ Expense saved! Gross Rs.${v95.toLocaleString()}, TDS withheld Rs.${tdsAmt.toLocaleString()}, Net Rs.${netPaid.toLocaleString()}`);
    } else if (AcctEngine.ledgerReady()) {
      // Phase 1: post via server RPC (auto-balances ledger)
      toast("Posting to ledger...");
      await AcctEngine.recordExpense({
        category: v94, amount: v95, description: v96, paidTo: v97,
        pan: vPan, billNo: vBillNo, method: vMethod, receiptPath, dateBs: bsStr
      });
      toast("✅ Expense recorded and posted to ledger!");
    } else {
      // Fallback: direct insert (pre-upgrade databases)
      let { error: v98 } = await v1.from("expenditures").insert({
        category: v94, amount: v95, description: v96, paid_to: v97,
        vendor_name: v97, vendor_pan: vPan || null, bill_number: vBillNo || null,
        payment_method: vMethod, receipt_url: receiptPath,
        recorded_by: window.currentUserProfile?.id,
        date: adStr + "T00:00:00Z"
      });
      if (v98) {
        const fb2 = await v1.from("expenditures").insert({
          category: v94, amount: v95, description: v96, paid_to: v97,
          payment_method: vMethod, recorded_by: window.currentUserProfile?.id,
          date: adStr + "T00:00:00Z"
        });
        v98 = fb2.error;
      }
      if (v98) throw v98;
      toast("✅ Expense recorded!");
    }

    closeModal();
    await loadInitialData();
  } catch (v99) {
    toast("Error: " + v99.message);
    if (btn) { btn.innerText = "Save Expense"; btn.disabled = false; }
  }
};

window.openAddIncomeModal = function () {
  const incomeAccounts = (allAccounts || []).filter(a => (a.account_type === "INCOME" || a.account_type === "REVENUE") && !a.is_group && a.is_active !== false);
  const headOptions = incomeAccounts.length > 0
    ? incomeAccounts.map(a => `<option value="${escapeHtml(a.id)}" data-code="${escapeHtml(a.code)}">${escapeHtml(a.code)} — ${escapeHtml(a.name_en)}</option>`).join("")
    : `<option value="" data-code="4020">4020 — Admission / Misc Income</option><option value="" data-code="4030">4030 — Government Grants</option>`;
  openModal(`
    <div class="modal-handle"></div>
    <p class="modal-title">Record Non-Fee School Income</p>
    <p style="font-size:0.78rem;color:var(--text-muted);margin-bottom:0.85rem;">Posts a balanced RECEIPT voucher (Dr Cash/Bank, Cr selected Income head).</p>
    <div class="form-group">
      <label class="form-label">Income Account Head</label>
      <select id="inc-account-id" class="form-input">${headOptions}</select>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
      <div class="form-group">
        <label class="form-label">Amount (Rs.)</label>
        <input type="number" id="inc-amount" class="form-input" min="1" step="0.01" placeholder="0.00">
      </div>
      <div class="form-group">
        <label class="form-label">Receipt Method</label>
        <select id="inc-method" class="form-input">
          <option value="Cash">Cash</option>
          <option value="Bank Transfer">Bank Transfer</option>
          <option value="FonePay">FonePay</option>
          <option value="Cheque">Cheque</option>
        </select>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
      <div class="form-group">
        <label class="form-label">Receipt Date (B.S.)</label>
        <input type="text" id="inc-date-bs" class="form-input nepali-date-picker" value="${escapeHtml(getLocalToday())}">
      </div>
      <div class="form-group">
        <label class="form-label">Received From (Payer)</label>
        <input type="text" id="inc-payer" class="form-input" placeholder="e.g. Municipality / Donor">
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Narration / Description</label>
      <input type="text" id="inc-desc" class="form-input" placeholder="e.g. Ward Grant / Admission Form Sale">
    </div>
    <button class="btn btn-primary btn-block" id="btn-save-income" onclick="window.submitOtherIncome()">Post Income Receipt</button>
    <button class="btn btn-ghost btn-block" style="margin-top:0.5rem" onclick="window.closeModal()">Cancel</button>
  `);
  if (window.initNepaliDatePicker) {
    setTimeout(() => window.initNepaliDatePicker(".nepali-date-picker"), 60);
  }
};

window.submitOtherIncome = async function () {
  const accSel = document.getElementById("inc-account-id");
  const accId = accSel?.value || null;
  const opt = accSel?.options?.[accSel.selectedIndex];
  const accCode = opt?.getAttribute("data-code") || "4030";
  const amount = Number(document.getElementById("inc-amount")?.value || 0);
  const method = document.getElementById("inc-method")?.value || "Cash";
  const dateBsRaw = document.getElementById("inc-date-bs")?.value || getLocalToday();
  const payer = (document.getElementById("inc-payer")?.value || "").trim();
  const desc = (document.getElementById("inc-desc")?.value || "").trim();
  if (!amount || amount <= 0) { toast("Enter a valid income amount."); return; }
  const { bsStr, adStr } = getBsAdPair(dateBsRaw);
  const drCode = method === "Cash" ? "1010" : (method === "FonePay" ? "1040" : "1020");
  const narration = "Other Income (" + method + "): " + (desc || opt?.textContent || "Misc Receipt") + (payer ? " — From: " + payer : "");
  const btn = document.getElementById("btn-save-income");
  if (btn) { btn.disabled = true; btn.innerText = "Posting..."; }
  try {
    const drAcc = (allAccounts || []).find(a => a.code === drCode) || (allAccounts || []).find(a => a.code === "1010");
    const crAcc = accId ? (allAccounts || []).find(a => String(a.id) === String(accId)) : (allAccounts || []).find(a => a.code === accCode);
    const items = [
      drAcc ? { account_id: drAcc.id, debit: amount, credit: 0, remarks: method } : { account_code: drCode, debit: amount, credit: 0, remarks: method },
      crAcc ? { account_id: crAcc.id, debit: 0, credit: amount, remarks: payer || desc } : { account_code: accCode, debit: 0, credit: amount, remarks: payer || desc }
    ];
    let postedViaRpc = false;
    if (AcctEngine.ledgerReady() && typeof AcctEngine.postVoucher === "function") {
      try {
        await AcctEngine.postVoucher({ type: "RECEIPT", dateAd: adStr, dateBs: bsStr, narration, items, sourceType: "other_income" });
        postedViaRpc = true;
      } catch (rpcErr) {
        if (!rpcErr.missing) throw rpcErr;
      }
    }
    if (!postedViaRpc) {
      const fy = resolveFiscalYearForAd(adStr);
      if (fy && drAcc && crAcc) {
        const serial = "INC-" + Date.now().toString().slice(-6);
        const { data: vData, error: vErr } = await v1.from("vouchers").insert({
          fiscal_year_id: fy.id, voucher_number: serial, voucher_type: "RECEIPT",
          date_ad: adStr, date_bs: bsStr, narration, created_by: window.currentUserProfile?.id || null, source_type: "other_income"
        }).select();
        if (vErr) throw vErr;
        if (vData && vData[0]) {
          await v1.from("voucher_items").insert([
            { voucher_id: vData[0].id, account_id: drAcc.id, debit_amount: amount, credit_amount: 0, remarks: method },
            { voucher_id: vData[0].id, account_id: crAcc.id, debit_amount: 0, credit_amount: amount, remarks: payer || desc }
          ]);
        }
      } else {
        throw new Error("Configure Fiscal Year & Chart of Accounts first (Double-Entry Books > TDS & Fiscal Years).");
      }
    }
    toast("✅ Income voucher posted!");
    closeModal();
    await loadInitialData();
  } catch (err) {
    toast("Error posting income: " + err.message);
    if (btn) { btn.disabled = false; btn.innerText = "Post Income Receipt"; }
  }
};
window.loadAuditLedger = function () {
  const v100 = document.getElementById("audit-ledger-list");
  if (!v100) {
    return;
  }
  let v101 = document.getElementById("audit-start-date").value;
  let v102 = document.getElementById("audit-end-date").value;
  if (!v101 && !v102) {
    if (window.NepaliFunctions?.BS?.GetCurrentDate && window.NepaliFunctions?.BS?.GetDaysInMonth) {
      const v105 = window.NepaliFunctions.BS.GetCurrentDate();
      const v106 = String(v105.month).padStart(2, "0");
      const v107 = String(window.NepaliFunctions.BS.GetDaysInMonth(v105.year, v105.month)).padStart(2, "0");
      v101 = v105.year + "-" + v106 + "-01";
      v102 = v105.year + "-" + v106 + "-" + v107;
    } else {
      const v108 = new Date();
      v101 = new Date(v108.getFullYear(), v108.getMonth(), 1).toISOString().split("T")[0];
      v102 = new Date(v108.getFullYear(), v108.getMonth() + 1, 0).toISOString().split("T")[0];
    }
    document.getElementById("audit-start-date").value = v101;
    document.getElementById("audit-end-date").value = v102;
  }
  let v103 = v101;
  let v104 = v102;
  if (window.NepaliFunctions) {
    v103 = window.NepaliFunctions.BS2AD(v101, "YYYY-MM-DD", "YYYY-MM-DD") || v101;
    v104 = window.NepaliFunctions.BS2AD(v102, "YYYY-MM-DD", "YYYY-MM-DD") || v102;
  }
  v100.innerHTML = "<tr><td colspan=\"6\" style=\"padding:2rem; text-align:center; color:var(--text-muted);\">Generating Audit Ledger...</td></tr>";
  setTimeout(() => {
    let v109 = [];
    let v110 = 0;
    let v111 = 0;
    let openingBal = 0;
    const activeTx = (allTransactions || []).filter(t => t.status !== "voided" && t.status !== "reversal" && Number(t.amount || 0) > 0);
    const activeExp = (allExpenditures || []).filter(e => !isSystemConfigRow(e) && e.status !== "voided" && e.status !== "reversal" && Number(e.amount || 0) > 0);

    if (v103) {
      activeTx.forEach(t => {
        const d = t.date_ad || (t.created_at || "").split("T")[0];
        if (d && d < v103) openingBal += Number(t.amount || 0);
      });
      activeExp.forEach(e => {
        const d = (e.date || e.expense_date || "").split("T")[0];
        if (d && d < v103) openingBal -= Number(e.amount || 0);
      });
    }

    const v112 = activeTx.filter(v116 => {
      const v117 = v116.date_ad || (v116.created_at || "").split("T")[0];
      return (!v103 || v117 >= v103) && (!v104 || v117 <= v104);
    });
    v112.forEach(v118 => {
      const v119 = allStudents.find(v122 => v122.id === v118.student_id);
      const v120 = allFees.find(v123 => v123.id === v118.fee_id);
      const v121 = Number(v118.amount || 0);
      const dStr = v118.date_ad || (v118.created_at || "").split("T")[0];
      v110 += v121;
      v109.push({
        date: v118.created_at || dStr,
        dateStr: dStr,
        ref: v118.receipt_no || ("VCH-" + (v118.voucher_no || "N/A")),
        particulars: "Fee Collection: " + (v119?.name || "Unknown") + " (" + (v120?.term_or_month || v118.description || "N/A") + ") via " + (v118.payment_method || "Cash"),
        income: v121,
        expense: 0
      });
    });
    const v113 = activeExp.filter(v124 => {
      const v125 = (v124.date || "").split("T")[0];
      return (!v103 || v125 >= v103) && (!v104 || v125 <= v104);
    });
    v113.forEach(v126 => {
      const v127 = Number(v126.amount || 0);
      const dStr = (v126.date || "").split("T")[0];
      v111 += v127;
      v109.push({
        date: v126.date,
        dateStr: dStr,
        ref: "EXP-" + String(v126.id || "").substring(0, 6).toUpperCase(),
        particulars: "Expense [" + v126.category + "]: " + (v126.description || "-") + " (" + (v126.payment_method || "Cash") + ", Paid to: " + (v126.paid_to || "-") + ")",
        income: 0,
        expense: v127
      });
    });
    v109.sort((v128, v129) => new Date(v128.date) - new Date(v129.date));
    let v130 = openingBal;
    v109.forEach(v132 => {
      v130 += v132.income;
      v130 -= v132.expense;
      v132.runningBalance = v130;
    });
    const openingRowHtml = v103
      ? `<tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;font-weight:700;"><td style="padding:0.65rem 1rem;font-size:0.8rem;">${escapeHtml(v101)}</td><td style="padding:0.65rem 1rem;font-family:monospace;color:#64748b;">OPEN-BAL</td><td style="padding:0.65rem 1rem;color:#475569;">Opening Cash/Bank Balance Brought Forward</td><td style="padding:0.65rem 1rem;text-align:right;">-</td><td style="padding:0.65rem 1rem;text-align:right;">-</td><td style="padding:0.65rem 1rem;text-align:right;">Rs. ${openingBal.toLocaleString()}</td></tr>`
      : "";
    if (v109.length === 0) {
      v100.innerHTML = openingRowHtml + "<tr><td colspan=\"6\" style=\"padding:2rem; text-align:center; color:var(--text-muted);\">No transactions found for the selected date range.</td></tr>";
    } else {
      const v131 = [...v109].reverse();
      v100.innerHTML = v131.map(v133 => {
        return "\n                    <tr style=\"border-bottom:1px solid #f1f5f9;\">\n                        <td style=\"padding:0.75rem 1rem; font-size:0.8rem;\">" + formatDateLabel(v133.dateStr) + "</td>\n                        <td style=\"padding:0.75rem 1rem; font-family:monospace; color:var(--text-muted);\">" + escapeHtml(v133.ref) + "</td>\n                        <td style=\"padding:0.75rem 1rem; max-width:250px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;\" title=\"" + escapeHtml(v133.particulars) + "\">" + escapeHtml(v133.particulars) + "</td>\n                        <td style=\"padding:0.75rem 1rem; text-align:right; font-weight:600; color:#16a34a;\">" + (v133.income > 0 ? "Rs. " + v133.income.toLocaleString() : "-") + "</td>\n                        <td style=\"padding:0.75rem 1rem; text-align:right; font-weight:600; color:#ef4444;\">" + (v133.expense > 0 ? "Rs. " + v133.expense.toLocaleString() : "-") + "</td>\n                        <td style=\"padding:0.75rem 1rem; text-align:right; font-weight:700;\">Rs. " + v133.runningBalance.toLocaleString() + "</td>\n                    </tr>\n                ";
      }).join("") + openingRowHtml;
    }
    document.getElementById("audit-total-income").innerText = "Rs. " + v110.toLocaleString();
    document.getElementById("audit-total-expense").innerText = "Rs. " + v111.toLocaleString();
    const v114 = v110 - v111;
    const v115 = document.getElementById("audit-net-balance");
    v115.innerText = "Rs. " + v114.toLocaleString();
    v115.style.color = v114 >= 0 ? "#3b82f6" : "#ef4444";
  }, 100);
};
window.exportAuditLedger = function () {
  toast("Generating Audit Ledger...");
  let v134 = document.getElementById("audit-start-date").value;
  let v135 = document.getElementById("audit-end-date").value;
  let v136 = v134;
  let v137 = v135;
  if (window.NepaliFunctions) {
    v136 = window.NepaliFunctions.BS2AD(v134, "YYYY-MM-DD", "YYYY-MM-DD") || v134;
    v137 = window.NepaliFunctions.BS2AD(v135, "YYYY-MM-DD", "YYYY-MM-DD") || v135;
  }
  const activeTx = (allTransactions || []).filter(t => t.status !== "voided" && t.status !== "reversal" && Number(t.amount || 0) > 0);
  const activeExp = (allExpenditures || []).filter(e => !isSystemConfigRow(e) && e.status !== "voided" && e.status !== "reversal" && Number(e.amount || 0) > 0);
  let openingBal = 0;
  if (v136) {
    activeTx.forEach(t => { const d = t.date_ad || (t.created_at || "").split("T")[0]; if (d && d < v136) openingBal += Number(t.amount || 0); });
    activeExp.forEach(e => { const d = (e.date || "").split("T")[0]; if (d && d < v136) openingBal -= Number(e.amount || 0); });
  }
  let v138 = [];
  activeTx.filter(v144 => {
    const v145 = v144.date_ad || (v144.created_at || "").split("T")[0];
    return (!v136 || v145 >= v136) && (!v137 || v145 <= v137);
  }).forEach(v146 => {
    const v147 = allStudents.find(v149 => v149.id === v146.student_id);
    const v148 = allFees.find(v150 => v150.id === v146.fee_id);
    const dStr = v146.date_ad || (v146.created_at || "").split("T")[0];
    v138.push({
      date: v146.created_at || dStr,
      Date: formatDateLabel(dStr),
      "Ref / Voucher": v146.receipt_no || ("VCH-" + (v146.voucher_no || "N/A")),
      Particulars: "Fee Collection: " + (v147?.name || "Unknown") + " (" + (v148?.term_or_month || v146.description || "N/A") + ") via " + (v146.payment_method || "Cash"),
      "Income (Dr)": Number(v146.amount || 0),
      "Expense (Cr)": 0
    });
  });
  activeExp.filter(v151 => {
    const v152 = (v151.date || "").split("T")[0];
    return (!v136 || v152 >= v136) && (!v137 || v152 <= v137);
  }).forEach(v153 => {
    const dStr = (v153.date || "").split("T")[0];
    v138.push({
      date: v153.date,
      Date: formatDateLabel(dStr),
      "Ref / Voucher": "EXP-" + String(v153.id || "").substring(0, 6).toUpperCase(),
      Particulars: "Expense [" + v153.category + "]: " + (v153.description || "-") + " (" + (v153.payment_method || "Cash") + ")",
      "Income (Dr)": 0,
      "Expense (Cr)": Number(v153.amount || 0)
    });
  });
  v138.sort((v154, v155) => new Date(v154.date) - new Date(v155.date));
  let v139 = openingBal;
  const v140 = [];
  if (v136) {
    v140.push({ Date: v134 || formatDateLabel(v136), "Ref / Voucher": "OPEN-BAL", Particulars: "Opening Balance Brought Forward", "Income (Dr)": null, "Expense (Cr)": null, Balance: openingBal });
  }
  v138.forEach(v156 => {
    v139 += v156["Income (Dr)"];
    v139 -= v156["Expense (Cr)"];
    v140.push({
      Date: v156.Date,
      "Ref / Voucher": v156["Ref / Voucher"],
      Particulars: v156.Particulars,
      "Income (Dr)": v156["Income (Dr)"] || null,
      "Expense (Cr)": v156["Expense (Cr)"] || null,
      Balance: v139
    });
  });
  if (v140.length === 0) {
    toast("No data available for export in the selected date range.");
    return;
  }
  const v141 = XLSX.utils.book_new();
  const v142 = XLSX.utils.json_to_sheet(v140);
  XLSX.utils.book_append_sheet(v141, v142, "Audit Ledger");
  const v143 = "Audit_Ledger_" + (v134 || "All") + "_to_" + (v135 || "All") + ".xlsx";
  XLSX.writeFile(v141, v143);
  toast("✅ Audit Ledger Exported!");
};
window.exportMonthlyReport = function () {
  toast("Generating Period Financial Summary...");
  let startBs = document.getElementById("audit-start-date")?.value || "";
  let endBs = document.getElementById("audit-end-date")?.value || "";
  let startAd = startBs;
  let endAd = endBs;
  if (window.NepaliFunctions && startBs && endBs) {
    startAd = window.NepaliFunctions.BS2AD(startBs, "YYYY-MM-DD", "YYYY-MM-DD") || startBs;
    endAd = window.NepaliFunctions.BS2AD(endBs, "YYYY-MM-DD", "YYYY-MM-DD") || endBs;
  }
  const activeTx = (allTransactions || []).filter(t => t.status !== "voided" && t.status !== "reversal" && Number(t.amount || 0) > 0);
  const activeExp = (allExpenditures || []).filter(e => !isSystemConfigRow(e) && e.status !== "voided" && e.status !== "reversal" && Number(e.amount || 0) > 0);
  const v157 = activeTx.filter(t => {
    const d = t.date_ad || (t.created_at || "").split("T")[0];
    return (!startAd || d >= startAd) && (!endAd || d <= endAd);
  }).map(v163 => {
    const v164 = allStudents.find(v166 => v166.id === v163.student_id);
    const v165 = allFees.find(v167 => v167.id === v163.fee_id);
    return {
      Date: formatDateLabel(v163.date_ad || (v163.created_at ? v163.created_at.split("T")[0] : "")),
      Type: "Income (Fee)",
      "Student/Category": v164?.name || "Unknown",
      Class: v164?.class ? v164.class.replace("Grade ", "") : "-",
      "Voucher No": v163.receipt_no || ("VCH-" + (v163.voucher_no || "")),
      Description: v165 ? v165.term_or_month : v163.description || "Fee Collection",
      "Paid To": "-",
      Method: v163.payment_method || "Cash",
      "Amount (Rs.)": Number(v163.amount || 0)
    };
  });
  const v158 = activeExp.filter(e => {
    const d = (e.date || "").split("T")[0];
    return (!startAd || d >= startAd) && (!endAd || d <= endAd);
  }).map(v169 => ({
    Date: formatDateLabel(v169.date),
    Type: "Expense",
    "Student/Category": v169.category || "Expense",
    Class: "-",
    "Voucher No": "EXP-" + String(v169.id || "").substring(0, 6).toUpperCase(),
    Description: v169.description || "-",
    "Paid To": v169.paid_to || "-",
    Method: v169.payment_method || "Cash",
    "Amount (Rs.)": Number(v169.amount || 0)
  }));
  const v159 = [...v157, ...v158].sort((v170, v171) => (v171.Date || "").localeCompare(v170.Date || ""));
  const v160 = XLSX.utils.book_new();
  const v161 = XLSX.utils.json_to_sheet(v159);
  XLSX.utils.book_append_sheet(v160, v161, "Period Transactions");
  const totalIn = v157.reduce((s, r) => s + r["Amount (Rs.)"], 0);
  const totalOut = v158.reduce((s, r) => s + r["Amount (Rs.)"], 0);
  const sumSheet = XLSX.utils.json_to_sheet([
    { Metric: "Period Start (BS)", Value: startBs || "All" },
    { Metric: "Period End (BS)", Value: endBs || "All" },
    { Metric: "Total Fee Income (Rs.)", Value: totalIn },
    { Metric: "Total Expenditures (Rs.)", Value: totalOut },
    { Metric: "Net Surplus / (Deficit) (Rs.)", Value: totalIn - totalOut }
  ]);
  XLSX.utils.book_append_sheet(v160, sumSheet, "Period Summary");
  const v162 = "HolyGarden_Financial_Summary_" + (startBs || getLocalToday()) + "_to_" + (endBs || getLocalToday()) + ".xlsx";
  XLSX.writeFile(v160, v162);
  toast("✅ Download started!");
};
window.exportOutstandingReport = function () {
  toast("Generating Dues Report...");
  const v172 = allFees.filter(v175 => v175.status !== 'voided' && v175.status !== 'reversal' && (v175.total_fee - v175.paid_amount > 0)).map(v176 => {
    const v177 = allStudents.find(v178 => v178.id === v176.student_id);
    return {
      "Student Name": v177?.name || "Unknown",
      Class: v177?.class || "-",
      "Roll No": v177?.roll || "-",
      "Bill Description": v176.term_or_month,
      "Total Bill (Rs.)": v176.total_fee,
      "Paid (Rs.)": v176.paid_amount,
      "Due (Rs.)": v176.total_fee - v176.paid_amount,
      "Due Date": v176.due_date || "-"
    };
  });
  const v173 = XLSX.utils.book_new();
  const v174 = XLSX.utils.json_to_sheet(v172);
  XLSX.utils.book_append_sheet(v173, v174, "Outstanding Dues");
  XLSX.writeFile(v173, "School_Dues_List_" + new Date().toISOString().split("T")[0] + ".xlsx");
  toast("✅ Dues report generated!");
};
function renderStudents() {
  const v179 = document.getElementById("students-list");
  if (!v179) {
    return;
  }
  const v180 = document.getElementById("student-search")?.value.toLowerCase() || "";
  const v181 = allStudents.filter(v182 => (v182.name || "").toLowerCase().includes(v180) || (v182.class || "").toLowerCase().includes(v180) || String(v182.roll || "").toLowerCase().includes(v180));
  if (v181.length === 0) {
    v179.innerHTML = '<div class="card" style="padding:2rem; text-align:center; color:var(--text-muted); font-size:0.88rem;">No matching students found.</div>';
    return;
  }
  v179.innerHTML = v181.map(v183 => {
    const v184 = allFees.filter(v186 => v186.student_id === v183.id && v186.status !== 'voided' && v186.status !== 'reversal' && v186.status !== 'carried_forward');
    const v185 = v184.reduce((v187, v188) => v187 + ((v188.total_fee || 0) - (v188.paid_amount || 0)), 0);
    return "\n            <div class=\"card\" style=\"padding:1.25rem; display:flex; justify-content:space-between; align-items:center;\">\n                <div>\n                    <div style=\"font-weight:700; font-size:1.05rem; margin-bottom:0.25rem;\">" + escapeHtml(v183.name) + "</div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); font-weight:600;\">\n                        Class " + escapeHtml(v183.class.replace("Grade ", "")) + " | Roll: " + v183.roll + "\n                    </div>\n                </div>\n                <div style=\"text-align:right;\">\n                    <div style=\"font-size:0.7rem; font-weight:800; color:" + (v185 > 0 ? "#dc2626" : "#10b981") + "; text-transform:uppercase;\">Due: Rs. " + v185 + "</div>\n                    <button class=\"btn btn-secondary btn-sm\" style=\"margin-top:0.5rem;\" onclick=\"window.openStudentLedgerModal('" + v183.id + "')\">\n                        <i data-lucide=\"book-open\" style=\"width:14px; height:14px; margin-right:4px;\"></i> Ledger\n                    </button>\n                </div>\n            </div>\n        ";
  }).join("");
  lucide.createIcons();
}
window.openStudentLedgerModal = async function (v189) {
  const v190 = allStudents.find(v194 => v194.id === v189);
  if (!v190) {
    return;
  }
  const {
    data: v191
  } = await v1.from("transactions").select("*").eq("student_id", v189).order("created_at", {
    ascending: false
  });
  const v192 = allFees.filter(v195 => v195.student_id === v189 && v195.status !== 'voided' && v195.status !== 'reversal' && v195.status !== 'carried_forward');
  const v193 = v192.reduce((v196, v197) => v196 + ((v197.total_fee || 0) - (v197.paid_amount || 0)), 0);
  openModal("\n        <div class=\"modal-handle\"></div>\n        <div style=\"display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:1.5rem; padding-right:2.75rem;\">\n            <div>\n                <h2 style=\"color:var(--primary); margin-bottom:0.25rem;\">" + escapeHtml(v190.name) + "</h2>\n                <p style=\"font-size:0.85rem; color:var(--text-muted);\">Class " + v190.class.replace("Grade ", "") + " | Roll " + v190.roll + "</p>\n            </div>\n            <div style=\"text-align:right;\">\n                <div style=\"font-size:0.7rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;\">Current Balance</div>\n                <div style=\"font-size:1.5rem; font-weight:900; color:" + (v193 > 0 ? "#dc2626" : "#16a34a") + ";\">Rs. " + v193 + "</div>\n            </div>\n        </div>\n\n        <div style=\"display:flex; gap:0.5rem; margin-bottom:1.5rem;\">\n            <button class=\"btn btn-primary\" style=\"flex:1\" onclick=\"window.openCollectPaymentModal('" + v189 + "')\">\n                <i data-lucide=\"plus\" style=\"width:16px; height:16px; margin-right:4px;\"></i> Collect Payment\n            </button>\n            <button class=\"btn btn-secondary\" style=\"flex:1\" onclick=\"window.openBillStudentModal('" + v189 + "')\">\n                <i data-lucide=\"file-plus\" style=\"width:16px; height:16px; margin-right:4px;\"></i> Create Bill\n            </button>\n        </div>\n\n        <div style=\"max-height:400px; overflow-y:auto;\">\n            <table style=\"width:100%; border-collapse:collapse; font-size:0.85rem;\">\n                <thead style=\"background:#f8fafc; border-bottom:1px solid #e2e8f0; position:sticky; top:0;\">\n                    <tr>\n                        <th style=\"padding:0.6rem; text-align:left;\">Date</th>\n                        <th style=\"padding:0.6rem; text-align:left;\">Description</th>\n                        <th style=\"padding:0.6rem; text-align:right;\">Debit</th>\n                        <th style=\"padding:0.6rem; text-align:right;\">Credit</th>\n                        <th style=\"padding:0.6rem; text-align:right;\">Action</th>\n                    </tr>\n                </thead>\n                <tbody>\n                    " + v192.map(v198 => "\n                        <tr style=\"border-bottom:1px solid #f1f5f9;\">\n                            <td style=\"padding:0.6rem;\">" + formatDateLabel(v198.created_at.split("T")[0]) + "</td>\n                            <td style=\"padding:0.6rem;\">" + escapeHtml(v198.term_or_month) + (Number(v198.total_fee || 0) < 0 ? " <span style=\"font-size:0.65rem;background:#fef3c7;color:#92400e;padding:1px 5px;border-radius:4px;font-weight:700;\">CN</span>" : "") + "</td>\n                            <td style=\"padding:0.6rem; text-align:right; font-weight:700;\">Rs. " + v198.total_fee + "</td>\n                            <td style=\"padding:0.6rem; text-align:right;\">-</td>\n                            <td style=\"padding:0.6rem; text-align:right;\">\n                                <button class=\"btn btn-secondary btn-icon\" style=\"width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center;\" onclick=\"window.printReceipt('" + v198.id + "', '" + v189 + "')\" title=\"Print Invoice\">\n                                    <i data-lucide=\"printer\" style=\"width:11px; height:11px;\"></i>\n                                </button>\n                                " + (v198.paid_amount === 0 ? "\n                                <button class=\"btn btn-secondary btn-icon\" style=\"width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center; color:var(--error); margin-left:4px;\" onclick=\"window.voidBill('" + v198.id + "', '" + v189 + "')\" title=\"Void Bill\">\n                                    <i data-lucide=\"slash\" style=\"width:11px; height:11px;\"></i>\n                                </button>\n                                " : "") + "\n                            </td>\n                        </tr>\n                    ").join("") + "\n                    " + (v191 || []).map(v199 => "\n                        <tr style=\"border-bottom:1px solid #f1f5f9; background:#f0fdf4;\">\n                            <td style=\"padding:0.6rem;\">" + formatDateLabel(v199.created_at.split("T")[0]) + "</td>\n                            <td style=\"padding:0.6rem; font-style:italic; color:#15803d;\">Payment: " + escapeHtml(v199.description || "N/A") + (v199.status === "voided" ? " <span style=\"font-size:0.65rem;background:#fee2e2;color:#991b1b;padding:1px 5px;border-radius:4px;font-weight:700;\">VOIDED</span>" : "") + (v199.status === "reversal" || Number(v199.amount || 0) < 0 ? " <span style=\"font-size:0.65rem;background:#fef3c7;color:#92400e;padding:1px 5px;border-radius:4px;font-weight:700;\">Credit Note (CN)</span>" : "") + "</td>\n                            <td style=\"padding:0.6rem; text-align:right;\">-</td>\n                            <td style=\"padding:0.6rem; text-align:right; font-weight:700; color:#16a34a;\">Rs. " + v199.amount + "</td>\n                            <td style=\"padding:0.6rem; text-align:right;\">\n                                <button class=\"btn btn-secondary btn-icon\" style=\"width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center;\" onclick=\"window.printReceipt('" + v199.fee_id + "', '" + v189 + "', '" + v199.id + "')\" title=\"Print Receipt\">\n                                    <i data-lucide=\"printer\" style=\"width:11px; height:11px;\"></i>\n                                </button>\n                                " + ((v199.status !== "voided" && v199.status !== "reversal" && Number(v199.amount || 0) > 0) ? "\n                                <button class=\"btn btn-secondary btn-icon\" style=\"width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center; color:var(--error); margin-left:4px;\" onclick=\"window.voidTransaction('" + v199.id + "', '" + v199.fee_id + "', '" + v189 + "')\" title=\"Void Transaction\">\n                                    <i data-lucide=\"slash\" style=\"width:11px; height:11px;\"></i>\n                                </button>\n                                " : "") + "\n                            </td>\n                        </tr>\n                    ").join("") + "\n                </tbody>\n            </table>\n        </div>\n    ");
  lucide.createIcons();
};

const _finOpLocks = new Set();
window.voidBill = async function (vBillId, vStudentId) {
  const lockKey = "voidBill:" + vBillId;
  if (_finOpLocks.has(lockKey)) return;
  const reason = AcctEngine.askReason("Reason for voiding this bill (required):");
  if (!reason) return;
  _finOpLocks.add(lockKey);
  try {
    toast("Voiding bill...");
    if (AcctEngine.ledgerReady()) {
      await AcctEngine.voidBill(vBillId, reason);
    } else {
      // Fallback for pre-upgrade databases
      const { data: bill, error: e1 } = await v1.from("fees").select("*").eq("id", vBillId).single();
      if (e1) throw e1;
      if (bill.status === 'voided') throw new Error("Already voided");
      const { error: vErr } = await v1.from("fees").update({ status: 'voided' }).eq("id", vBillId);
      if (vErr) throw vErr;
      await v1.from("fees").insert([{
        student_id: bill.student_id, term_or_month: "[REVERSAL] " + bill.term_or_month,
        total_fee: -(bill.total_fee || 0), paid_amount: -(bill.paid_amount || 0),
        due_date: bill.due_date, status: 'reversal'
      }]);
    }
    toast("✅ Bill voided successfully!");
    await loadInitialData();
    window.openStudentLedgerModal(vStudentId);
  } catch (vErr) {
    toast("Error: " + vErr.message);
  } finally {
    _finOpLocks.delete(lockKey);
  }
};

window.voidTransaction = async function (vTxId, vFeeId, vStudentId) {
  const lockKey = "voidTx:" + vTxId;
  if (_finOpLocks.has(lockKey)) return;
  const reason = AcctEngine.askReason("Reason for voiding this payment (required):");
  if (!reason) return;
  _finOpLocks.add(lockKey);
  try {
    toast("Voiding payment...");
    if (AcctEngine.ledgerReady()) {
      await AcctEngine.voidPayment(vTxId, reason);
    } else {
      // Fallback for pre-upgrade databases
      const { data: vTx, error: vTxErr } = await v1.from("transactions").select("*").eq("id", vTxId).single();
      if (vTxErr) throw vTxErr;
      if (!vTx || vTx.status === 'voided') throw new Error("Already voided");
      const vAmount = Number(vTx.amount || 0);
      await v1.from("transactions").update({ status: 'voided' }).eq("id", vTxId);
      await v1.from("transactions").insert([{
        voucher_no: vTx.voucher_no, student_id: vTx.student_id, fee_id: vTx.fee_id,
        amount: -vAmount, payment_method: vTx.payment_method,
        description: "[REVERSAL] " + (vTx.description || "") + " — " + reason,
        received_by: vTx.received_by, created_at: new Date().toISOString(),
        date_bs: vTx.date_bs, status: 'reversal', reversal_ref_id: vTxId
      }]);
      const { data: vFee } = await v1.from("fees").select("*").eq("id", vFeeId).single();
      if (vFee) {
        const vNewPaid = Math.max(0, (vFee.paid_amount || 0) - vAmount);
        const vNewStatus = vNewPaid >= vFee.total_fee ? "Paid" : (vNewPaid > 0 ? "Partial" : "Pending");
        await v1.from("fees").update({ paid_amount: vNewPaid, status: vNewStatus }).eq("id", vFeeId);
      }
    }
    toast("✅ Payment voided and reversal posted to ledger!");
    await loadInitialData();
    window.openStudentLedgerModal(vStudentId);
  } catch (vErr) {
    toast("Error: " + vErr.message);
  } finally {
    _finOpLocks.delete(lockKey);
  }
}
window.openCollectPaymentModal = function (v200) {
  const v201 = allStudents.find(v203 => v203.id === v200);
  const v202 = allFees.filter(v204 => v204.student_id === v200 && v204.status !== 'voided' && v204.status !== 'reversal' && v204.status !== 'carried_forward' && (v204.total_fee - v204.paid_amount > 0));
  if (v202.length === 0) {
    toast("No pending bills.");
    return;
  }
  openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">Collect Payment: " + escapeHtml(v201.name) + "</p>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Select Bill</label>\n            <select id=\"pay-fee-id\" class=\"form-input\" onchange=\"window.updateCollectPaymentFields()\">\n                " + v202.map(v205 => "<option value=\"" + escapeHtml(v205.id) + "\">" + escapeHtml(v205.term_or_month) + " (Due: Rs. " + (v205.total_fee - v205.paid_amount) + ")</option>").join("") + "\n            </select>\n        </div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Bill Number</label>\n            <input type=\"text\" id=\"pay-bill-no\" class=\"form-input\" placeholder=\"e.g. 409\" value=\"" + escapeHtml(v202[0].bill_no || "") + "\">\n        </div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Amount (Rs.)</label>\n            <input type=\"number\" id=\"pay-amount\" class=\"form-input\" min=\"1\" step=\"0.01\" value=\"" + (v202[0].total_fee - v202[0].paid_amount) + "\">\n        </div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Method</label>\n            <select id=\"pay-method\" class=\"form-input\">\n                <option value=\"Cash\">Cash</option>\n                <option value=\"FonePay\">FonePay QR</option>\n                <option value=\"eSewa\">eSewa</option>\n                <option value=\"Bank Transfer\">Bank Transfer</option>\n            </select>\n        </div>\n        <button id=\"btn-confirm-payment\" class=\"btn btn-primary btn-block\" onclick=\"window.submitPayment('" + v200 + "')\">Confirm Payment</button>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:0.5rem\" onclick=\"window.openStudentLedgerModal('" + v200 + "')\">Cancel</button>\n    ");
  lucide.createIcons();
};
window.updateCollectPaymentFields = function () {
  const v206 = document.getElementById("pay-fee-id").value;
  const v207 = allFees.find(v208 => v208.id === v206);
  if (v207) {
    document.getElementById("pay-amount").value = v207.total_fee - v207.paid_amount;
    document.getElementById("pay-bill-no").value = v207.bill_no || "";
  }
};
window.submitPayment = async function (v209) {
  if (_finOpLocks.has("submitPayment")) return;
  const v210 = document.getElementById("pay-fee-id")?.value;
  const v211 = Number(document.getElementById("pay-amount")?.value);
  const v212 = document.getElementById("pay-method")?.value;
  const v213 = document.getElementById("pay-bill-no")?.value.trim() || "";

  if (!v211 || isNaN(v211) || v211 <= 0) { toast("Please enter a valid amount."); return; }
  const v214 = allFees.find(v218 => v218.id === v210);
  if (!v214) { toast("Selected bill was not found. Please reload."); return; }
  const v215 = (v214.total_fee || 0) - (v214.paid_amount || 0);
  if (v211 > v215 + 0.001) { toast("⚠️ Amount exceeds balance due (Rs. " + v215 + ")."); return; }

  // FonePay: show QR first, collect trace reference, then post
  if (v212 === "FonePay") {
    AcctEngine.showFonepayQr({
      amount: v211,
      onConfirm: async (fpRef) => {
        if (_finOpLocks.has("submitPayment")) return;
        _finOpLocks.add("submitPayment");
        closeModal();
        try {
          toast("Saving FonePay payment...");
          const result = AcctEngine.ledgerReady()
            ? await AcctEngine.collectPayment({ feeId: v210, amount: v211, method: "FonePay", paymentRef: fpRef, dateBs: getLocalToday() })
            : null;
          if (!result) {
            // Fallback
            const { error: txErr } = await v1.from("transactions").insert({ student_id: v209, fee_id: v210, amount: v211, payment_method: "FonePay", description: "FonePay: " + fpRef, received_by: window.currentUserProfile?.id });
            if (txErr) throw txErr;
            const { error: fErr } = await v1.from("fees").update({ paid_amount: (v214.paid_amount||0)+v211, status: (v214.paid_amount||0)+v211 >= v214.total_fee ? "Paid" : "Partial" }).eq("id", v210);
            if (fErr) throw fErr;
          }
          if (result?.offline) {
            toast("📴 Offline — FonePay receipt queued: " + result.receipt_no);
          } else {
            toast("✅ FonePay payment recorded — " + (result?.receipt_no || ""));
          }
          await loadInitialData();
        } catch(e) { toast("Error: " + e.message); }
        finally { _finOpLocks.delete("submitPayment"); }
      }
    });
    return;
  }

  const payBtn = document.getElementById("btn-confirm-payment");
  _finOpLocks.add("submitPayment");
  if (payBtn) { payBtn.disabled = true; payBtn.textContent = "Recording..."; }
  try {
    toast("Saving...");
    if (AcctEngine.ledgerReady()) {
      const result = await AcctEngine.collectPayment({ feeId: v210, amount: v211, method: v212, dateBs: getLocalToday() });
      if (result?.offline) {
        toast("📴 Offline — receipt queued: " + result.receipt_no + ". Will sync when online.");
      } else {
        toast("✅ Payment recorded — " + (result?.receipt_no || ""));
      }
    } else {
      // Fallback: direct insert for pre-upgrade databases
      const v216 = (v214.paid_amount || 0) + v211;
      const { error: insertErr } = await v1.from("transactions").insert({
        student_id: v209, fee_id: v210, amount: v211, payment_method: v212,
        received_by: window.currentUserProfile?.id
      });
      if (insertErr) throw insertErr;
      const v217 = { paid_amount: v216, status: v216 >= v214.total_fee ? "Paid" : "Partial" };
      if (v213) v217.bill_no = v213;
      const { error: updateErr } = await v1.from("fees").update(v217).eq("id", v210);
      if (updateErr) throw updateErr;
      toast("✅ Payment recorded!");
    }
    await loadInitialData();
    window.openStudentLedgerModal(v209);
  } catch (v219) {
    toast("Error: " + v219.message);
    if (payBtn) { payBtn.disabled = false; payBtn.textContent = "Confirm Payment"; }
  } finally {
    _finOpLocks.delete("submitPayment");
  }
};
window.openBillStudentModal = function (v220) {
  const v221 = allStudents.find(v222 => v222.id === v220);
  if (!v221) {
    return;
  }
  openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">Create Bill: " + escapeHtml(v221.name) + "</p>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Description</label>\n            <input type=\"text\" id=\"bill-desc\" class=\"form-input\" placeholder=\"e.g. Monthly Fee (May)\" required>\n        </div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Amount (Rs.)</label>\n            <input type=\"number\" id=\"bill-base-amount\" class=\"form-input\" min=\"1\" step=\"0.01\" placeholder=\"Rs.\" required oninput=\"window.updateBillTax()\">\n        </div>\n        <div class=\"form-group\">\n            <div style=\"display:flex; justify-content:space-between; font-size:1rem; font-weight:700;\">\n                <span>Total Billed Amount</span>\n                <span id=\"bill-total-display\" style=\"font-weight:800; color:#16a34a;\">Rs. 0</span>\n            </div>\n            <input type=\"hidden\" id=\"bill-total-amount\" value=\"0\">\n        </div>\n        <button id=\"btn-generate-bill\" class=\"btn btn-primary btn-block\" onclick=\"window.submitBill('" + v220 + "')\">Generate Bill</button>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:0.5rem\" onclick=\"window.openStudentLedgerModal('" + v220 + "')\">Cancel</button>\n    ");
  lucide.createIcons();
};
window.updateBillTax = function () {
  const base = Number(document.getElementById("bill-base-amount").value) || 0;
  document.getElementById("bill-total-display").innerText = "Rs. " + base;
  document.getElementById("bill-total-amount").value = base;
};
window.submitBill = async function (v223) {
  if (_finOpLocks.has("submitBill")) return;
  let v224 = document.getElementById("bill-desc")?.value.trim() || "";
  const v225 = Number(document.getElementById("bill-total-amount")?.value) || Number(document.getElementById("bill-base-amount")?.value);
  if (!v224 || isNaN(v225) || v225 <= 0) {
    toast("⚠️ Please fill in all details with a valid amount.");
    return;
  }
  const billBtn = document.getElementById("btn-generate-bill");
  _finOpLocks.add("submitBill");
  if (billBtn) { billBtn.disabled = true; billBtn.textContent = "Generating..."; }
  try {
    if (AcctEngine.ledgerReady()) {
      const r = await AcctEngine.createBill(v223, v224, v225);
      toast("✅ Bill #" + r.bill_no + " created and posted to ledger!");
    } else {
      const { error: v227 } = await v1.from("fees").insert({
        student_id: v223, term_or_month: v224, total_fee: v225, paid_amount: 0, status: "Pending"
      });
      if (v227) throw v227;
      toast("✅ Bill Created!");
    }
    await loadInitialData();
    window.openStudentLedgerModal(v223);
  } catch (v228) {
    toast("Error: " + v228.message);
    if (billBtn) { billBtn.disabled = false; billBtn.textContent = "Generate Bill"; }
  } finally {
    _finOpLocks.delete("submitBill");
  }
};
async function loadParents() {
  try {
    const {
      data: v229,
      error: v230
    } = await v1.from("profiles").select("id, full_name, mobile, assigned_classes").eq("role", "parent");
    if (v230) {
      throw v230;
    }
    allParents = v229 || [];
  } catch (v231) {
    console.error("Parents load error:", v231);
  }
}
function renderParents() {
  const v232 = document.getElementById("parents-list");
  if (!v232) {
    return;
  }
  const v233 = document.getElementById("parent-search")?.value.toLowerCase() || "";
  const v234 = allParents.filter(v235 => {
    const v236 = [];
    try {
      const v239 = typeof v235.assigned_classes === "string" ? JSON.parse(v235.assigned_classes) : v235.assigned_classes;
      if (Array.isArray(v239)) {
        v236.push(...v239);
      } else if (v239?.studentIds) {
        v236.push(...v239.studentIds);
      }
    } catch (v240) {}
    const v237 = allStudents.filter(v241 => v236.includes(v241.id));
    const v238 = v237.map(v242 => (v242.name || "").toLowerCase()).join(" ");
    return (v235.full_name || "").toLowerCase().includes(v233) || v238.includes(v233);
  });
  if (v234.length === 0) {
    v232.innerHTML = '<div class="card" style="padding:2rem; text-align:center; color:var(--text-muted); font-size:0.88rem;">No matching parents found.</div>';
    return;
  }
  v232.innerHTML = v234.map(v243 => {
    let v244 = [];
    try {
      const v247 = typeof v243.assigned_classes === "string" ? JSON.parse(v243.assigned_classes) : v243.assigned_classes;
      if (Array.isArray(v247)) {
        v244 = v247;
      } else if (v247) {
        v244 = v247.studentIds || [];
      }
    } catch (v248) {}
    const v245 = allStudents.filter(v249 => v244.includes(v249.id));
    const v246 = v245.map(v250 => v250.name).join(", ") || "No children linked";
    return "\n            <div class=\"card\" style=\"padding:1.25rem; display:flex; justify-content:space-between; align-items:center;\">\n                <div style=\"flex:1;\">\n                    <div style=\"font-weight:700; color:var(--primary); font-size:1.1rem; margin-bottom:0.25rem;\">" + escapeHtml(v243.full_name) + "</div>\n                    <div style=\"font-size:0.8rem; color:var(--text-muted);\">\n                        <i data-lucide=\"users\" style=\"width:12px; height:12px; vertical-align:middle; margin-right:4px;\"></i>\n                        " + escapeHtml(v246) + "\n                    </div>\n                </div>\n                <button class=\"btn btn-secondary\" onclick=\"window.generateParentStatement('" + v243.id + "')\">\n                    <i data-lucide=\"file-text\" style=\"width:16px; height:16px; margin-right:4px;\"></i> Statement\n                </button>\n            </div>\n        ";
  }).join("");
  lucide.createIcons();
}
window.generateParentStatement = function (v251) {
  const v252 = allParents.find(v258 => v258.id === v251);
  if (!v252) {
    return;
  }
  let v253 = [];
  try {
    const v259 = typeof v252.assigned_classes === "string" ? JSON.parse(v252.assigned_classes) : v252.assigned_classes;
    if (Array.isArray(v259)) {
      v253 = v259;
    } else if (v259) {
      v253 = v259.studentIds || [];
    }
  } catch (v260) {}
  const v254 = allStudents.filter(v261 => v253.includes(v261.id));
  let v255 = 0;
  const v256 = v254.map(v262 => {
    const v263 = allFees.filter(v265 => v265.student_id === v262.id && v265.status !== "voided" && v265.status !== "reversal" && v265.status !== "carried_forward");
    const v264 = v263.reduce((v266, v267) => v266 + ((v267.total_fee || 0) - (v267.paid_amount || 0)), 0);
    v255 += v264;
    return "\n            <div style=\"margin-bottom:1.5rem; border:1px solid #e2e8f0; border-radius:0.75rem; overflow:hidden;\">\n                <div style=\"background:var(--primary-light); padding:0.75rem 1rem; display:flex; justify-content:space-between; align-items:center;\">\n                    <strong style=\"color:var(--primary);\">" + escapeHtml(v262.name) + " (Class " + escapeHtml(v262.class.replace("Grade ", "")) + ")</strong>\n                    <span style=\"font-weight:700; color:" + (v264 > 0 ? "#dc2626" : "#10b981") + ";\">Due: Rs. " + v264 + "</span>\n                </div>\n                <table style=\"width:100%; border-collapse:collapse; font-size:0.85rem;\">\n                    <thead>\n                        <tr style=\"text-align:left; background:#f8fafc; border-bottom:1px solid #e2e8f0;\">\n                            <th style=\"padding:0.5rem 1rem;\">Description</th>\n                            <th style=\"padding:0.5rem 1rem; text-align:right;\">Total</th>\n                            <th style=\"padding:0.5rem 1rem; text-align:right;\">Paid</th>\n                            <th style=\"padding:0.5rem 1rem; text-align:right;\">Actions</th>\n                        </tr>\n                    </thead>\n                    <tbody>\n                        " + (v263.length === 0 ? "<tr><td colspan=\"4\" style=\"padding:1rem; text-align:center; color:var(--text-muted);\">No fee records</td></tr>" : v263.map(v268 => {
      const v269 = (v268.total_fee || 0) - (v268.paid_amount || 0);
      return "\n                                <tr style=\"border-bottom:1px solid #f1f5f9;\">\n                                    <td style=\"padding:0.5rem 1rem;\">" + escapeHtml(v268.term_or_month) + "</td>\n                                    <td style=\"padding:0.5rem 1rem; text-align:right;\">Rs. " + v268.total_fee + "</td>\n                                    <td style=\"padding:0.5rem 1rem; text-align:right; font-weight:700; color:#16a34a;\">Rs. " + v268.paid_amount + "</td>\n                                    <td style=\"padding:0.5rem 1rem; text-align:right;\">\n                                        <div style=\"display:flex; gap:0.3rem; justify-content:flex-end;\">\n                                            <button class=\"btn btn-secondary btn-icon\" style=\"width:28px; height:28px; padding:0;\" onclick=\"window.printReceipt('" + v268.id + "', '" + v262.id + "')\" title=\"Print Receipt\">\n                                                <i data-lucide=\"printer\" style=\"width:12px; height:12px;\"></i>\n                                            </button>\n                                        </div>\n                                    </td>\n                                </tr>\n                            ";
    }).join("")) + "\n                    </tbody>\n                </table>\n            </div>\n        ";
  }).join("");
  const v257 = "\n        <div style=\"text-align:center; margin-bottom:1.5rem;\">\n            <h2 style=\"color:var(--primary); margin-bottom:0.25rem;\">Account Statement</h2>\n            <p style=\"font-size:0.85rem; color:var(--text-muted);\">Parent: <strong>" + escapeHtml(v252.full_name) + "</strong></p>\n        </div>\n        \n        <div style=\"max-height:60vh; overflow-y:auto; margin-bottom:1.5rem; padding-right:0.5rem;\">\n            " + v256 + "\n        </div>\n\n        <div style=\"background:#f8fafc; padding:1.25rem; border-radius:0.75rem; display:flex; justify-content:space-between; align-items:center; border:2px solid " + (v255 > 0 ? "#fee2e2" : "#dcfce7") + ";\">\n            <div>\n                <div style=\"font-size:0.7rem; color:var(--text-muted); text-transform:uppercase; font-weight:800; letter-spacing:0.05em;\">Total Parent Outstanding</div>\n                <div style=\"font-size:1.5rem; font-weight:900; color:" + (v255 > 0 ? "#dc2626" : "#16a34a") + ";\">Rs. " + v255 + "</div>\n            </div>\n            <button class=\"btn btn-primary\" onclick=\"window.printStatement('" + v252.id + "')\" style=\"padding:0.75rem 1.25rem;\">\n                <i data-lucide=\"printer\" style=\"width:18px; height:18px; margin-right:6px;\"></i> Print / Save\n            </button>\n        </div>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:1rem;\" onclick=\"closeModal()\">Close</button>\n    ";
  openModal(v257);
  lucide.createIcons();
};
window.printStatement = async function (v270) {
  const v271 = allParents.find(v275 => v275.id === v270);
  if (!v271) {
    return;
  }
  let v272 = [];
  try {
    const v276 = typeof v271.assigned_classes === "string" ? JSON.parse(v271.assigned_classes) : v271.assigned_classes;
    if (Array.isArray(v276)) {
      v272 = v276;
    } else if (v276) {
      v272 = v276.studentIds || [];
    }
  } catch (v277) {}
  const v273 = allStudents.filter(v278 => v272.includes(v278.id));
  if (window.Capacitor && window.Capacitor.isNativePlatform()) {
    try {
      const {
        Share: v279
      } = window.Capacitor.Plugins;
      if (v279) {
        let v280 = "🧾 *Account Statement - Holy Garden School*\n";
        v280 += "Parent: *" + v271.full_name + "*\n";
        v280 += "Date: " + formatDateLabel(getLocalToday()) + "\n";
        v280 += "--------------------------------\n\n";
        let v281 = 0;
        for (const v282 of v273) {
          const v283 = allFees.filter(v285 => v285.student_id === v282.id && v285.status !== "voided" && v285.status !== "reversal" && v285.status !== "carried_forward");
          const v284 = v283.reduce((v286, v287) => v286 + ((v287.total_fee || 0) - (v287.paid_amount || 0)), 0);
          v281 += v284;
          v280 += "👤 *" + v282.name + "* (Class " + v282.class.replace("Grade ", "") + ")\n";
          if (v283.length === 0) {
            v280 += "  No fee records\n";
          } else {
            v283.forEach(v288 => {
              v280 += "  • " + v288.term_or_month + ": Rs. " + v288.total_fee + " (Paid: Rs. " + v288.paid_amount + ", Due: Rs. " + (v288.total_fee - v288.paid_amount) + ")\n";
            });
          }
          v280 += "  *Student Total Due:* Rs. " + v284 + "\n\n";
        }
        v280 += "--------------------------------\n";
        v280 += "*GRAND TOTAL OUTSTANDING:* Rs. " + v281 + "\n";
        await v279.share({
          title: v271.full_name + " Statement",
          text: v280,
          dialogTitle: "Share or Save Statement"
        });
        toast("✅ Statement shared successfully!");
        return;
      }
    } catch (v289) {
      console.error("Statement Share failed:", v289);
      toast("❌ Failed to share statement.");
    }
  }
  toast("Preparing statement for printing...");
  const v274 = document.getElementById("print-area");
  if (v274) {
    let v290 = document.getElementById("receipt-print-template");
    let v291 = document.getElementById("statement-print-template");
    if (v290) {
      v290.style.display = "none";
    }
    if (v291) {
      v291.style.display = "block";
    }
    const v292 = document.getElementById("st-print-parent-name");
    if (v292) {
      v292.innerText = v271.full_name;
    }
    const v293 = document.getElementById("st-print-date");
    if (v293) {
      v293.innerText = "Date: " + formatDateLabel(getLocalToday());
    }
    const v294 = document.getElementById("st-print-children-details");
    if (v294) {
      let v295 = 0;
      let v296 = v273.map(v298 => {
        const v299 = allFees.filter(v302 => v302.student_id === v298.id && v302.status !== "voided" && v302.status !== "reversal" && v302.status !== "carried_forward");
        const v300 = v299.reduce((v303, v304) => v303 + ((v304.total_fee || 0) - (v304.paid_amount || 0)), 0);
        v295 += v300;
        const v301 = v299.map(v305 => "\n                    <tr style=\"border-bottom: 1px solid #f1f5f9;\">\n                        <td style=\"padding: 8px;\">" + escapeHtml(v305.term_or_month) + "</td>\n                        <td style=\"padding: 8px; text-align: right;\">Rs. " + v305.total_fee + "</td>\n                        <td style=\"padding: 8px; text-align: right; color:#16a34a; font-weight:700;\">Rs. " + v305.paid_amount + "</td>\n                        <td style=\"padding: 8px; text-align: right; color:#dc2626; font-weight:700;\">Rs. " + (v305.total_fee - v305.paid_amount) + "</td>\n                    </tr>\n                ").join("");
        return "\n                    <div style=\"margin-bottom: 1.5rem; border: 1px solid #eee; border-radius: 6px; overflow: hidden;\">\n                        <div style=\"background: #f8fafc; padding: 10px; font-weight: 700; border-bottom: 1px solid #eee; display: flex; justify-content: space-between;\">\n                            <span>" + escapeHtml(v298.name) + " (Class " + escapeHtml(v298.class.replace("Grade ", "")) + ")</span>\n                            <span style=\"color: " + (v300 > 0 ? "#dc2626" : "#10b981") + ";\">Due: Rs. " + v300 + "</span>\n                        </div>\n                        <table style=\"width: 100%; border-collapse: collapse; font-size: 0.8rem;\">\n                            <thead>\n                                <tr style=\"text-align: left; background: #fafafa; border-bottom: 1px solid #eee;\">\n                                    <th style=\"padding: 8px;\">Description</th>\n                                    <th style=\"padding: 8px; text-align: right;\">Total</th>\n                                    <th style=\"padding: 8px; text-align: right;\">Paid</th>\n                                    <th style=\"padding: 8px; text-align: right;\">Due</th>\n                                </tr>\n                            </thead>\n                            <tbody>\n                                " + (v299.length === 0 ? "<tr><td colspan=\"4\" style=\"padding:10px; text-align:center; color:#999;\">No fee records</td></tr>" : v301) + "\n                            </tbody>\n                        </table>\n                    </div>\n                ";
      }).join("");
      v294.innerHTML = v296;
      const v297 = document.getElementById("st-print-total-due");
      if (v297) {
        v297.innerText = "Rs. " + v295;
      }
    }
  }
  setTimeout(() => {
    window.print();
  }, 500);
};
window.printReceipt = function (v306, v307, v308 = null) {
  const v309 = allFees.find(v318 => v318.id === v306);
  const v310 = allStudents.find(v319 => v319.id === v307);
  if (!v309 || !v310) {
    return;
  }
  let v311 = "VCH-" + v309.id.substring(0, 6).toUpperCase();
  let v312 = v309.bill_no ? "BILL-" + v309.bill_no : "BILL-";
  let v313 = v309.paid_amount || 0;
  let v314 = v309.term_or_month;
  let v315 = formatDateLabel(getLocalToday());
  let txDateRaw = getLocalToday();
  if (v308) {
    const v320 = allTransactions.find(v321 => v321.id === v308);
    if (v320) {
      v311 = v320.receipt_no || ("VCH-" + (v320.voucher_no || "000"));
      v313 = Number(v320.amount || 0);
      txDateRaw = (v320.paid_on || (v320.created_at || "").split("T")[0] || getLocalToday());
      v315 = formatDateLabel(txDateRaw);
    }
  } else {
    const v322 = allTransactions.find(v323 => v323.fee_id === v309.id && v323.status !== "voided" && v323.status !== "reversal");
    if (v322) {
      v311 = v322.receipt_no || ("VCH-" + (v322.voucher_no || "000"));
      txDateRaw = (v322.paid_on || (v322.created_at || "").split("T")[0] || getLocalToday());
      v315 = formatDateLabel(txDateRaw);
    }
  }
  const v316 = Number(v309.total_fee || 0);
  const cumulativePaid = Number(v309.paid_amount || 0);
  const v317 = Math.max(0, v316 - cumulativePaid);
  const schoolPan = window.AcctEngine?.getCachedPan?.() || "";
  const panLine = schoolPan ? `<p style="margin:2px 0 0 0; font-size:0.72rem; color:#475569; font-weight:700;">PAN No.: ${escapeHtml(schoolPan)}</p>` : "";
  const printedMap = (() => { try { return JSON.parse(localStorage.getItem("hg_printed_receipts_v1") || "{}"); } catch (_) { return {}; } })();
  const printCount = Number(printedMap[v311] || 0);
  const copyTag = printCount > 0 ? `<span style="display:inline-block;margin-top:4px;padding:2px 8px;border:1px solid #b45309;color:#b45309;font-size:0.68rem;font-weight:800;border-radius:4px;">COPY OF ORIGINAL (Print #${printCount + 1})</span>` : "";
  const cnTag = Number(v313) < 0 ? `<span style="display:inline-block;margin-left:6px;padding:2px 6px;background:#fef3c7;color:#92400e;font-size:0.68rem;font-weight:800;border-radius:4px;">CREDIT NOTE (CN)</span>` : "";
  window._pendingReceiptPrintArgs = [v306, v307, v311, v312, v313, String(v314 || ""), v316, v317, v315];
  openModal("\n        <div class=\"modal-handle\"></div>\n        <div style=\"text-align:center; margin-bottom:1.5rem;\">\n            <h2 style=\"color:var(--primary); margin:0;\">Receipt Print Preview</h2>\n            <p style=\"font-size:0.8rem; color:var(--text-muted);\">Review receipt details before printing</p>\n        </div>\n        <div style=\"border:1px solid #e2e8f0; border-radius:0.75rem; padding:1.5rem; background:white; font-family:'Inter', sans-serif; color:#334155; margin-bottom:1.5rem; box-shadow:inset 0 2px 4px rgba(0,0,0,0.02);\">\n            <!-- School Header -->\n            <div style=\"text-align:center; border-bottom:2px solid var(--primary); padding-bottom:0.75rem; margin-bottom:1rem;\">\n                <h4 style=\"margin:0; color:var(--primary); font-size:1.1rem;\"><span class=\"school-name-text\">Holy Garden English Secondary School</span></h4>\n                <p style=\"margin:2px 0 0 0; font-size:0.75rem; color:var(--text-muted);\">Official Payment Receipt" + cnTag + "</p>" + panLine + copyTag + "\n            </div>\n            <!-- Details Grid -->\n            <div style=\"display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:1rem; line-height:1.4;\">\n                <div>\n                    <strong style=\"color:var(--text-muted); font-size:0.7rem; text-transform:uppercase;\">Student Details</strong>\n                    <div style=\"font-weight:700; color:var(--primary); margin-top:2px;\">" + escapeHtml(v310.name) + "</div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted);\">Class " + escapeHtml(String(v310.class || "").replace("Grade ", "")) + " | Roll " + escapeHtml(String(v310.roll || "")) + "</div>\n                </div>\n                <div style=\"text-align:right;\">\n                    <strong style=\"color:var(--text-muted); font-size:0.7rem; text-transform:uppercase;\">Receipt Details</strong>\n                    <div style=\"font-weight:700; margin-top:2px;\">Date: " + escapeHtml(v315) + "</div>\n                    <div>Receipt #: <strong style=\"font-family:monospace;\">" + escapeHtml(v311) + "</strong></div>\n                    <div>Bill #: <strong style=\"font-family:monospace;\">" + escapeHtml(v312) + "</strong></div>\n                </div>\n            </div>\n            <!-- Payment details table -->\n            <table style=\"width:100%; border-collapse:collapse; font-size:0.8rem; margin-top:1rem; border-top:1px solid #e2e8f0;\">\n                <thead>\n                    <tr style=\"text-align:left; background:#f8fafc; border-bottom:1px solid #e2e8f0;\">\n                        <th style=\"padding:0.5rem; color:var(--text-muted);\">Description</th>\n                        <th style=\"padding:0.5rem; text-align:right; color:var(--text-muted);\">Total Bill</th>\n                        <th style=\"padding:0.5rem; text-align:right; color:var(--text-muted);\">Paid</th>\n                        <th style=\"padding:0.5rem; text-align:right; color:var(--text-muted);\">Due</th>\n                    </tr>\n                </thead>\n                <tbody>\n                    <tr>\n                        <td style=\"padding:0.75rem 0.5rem; font-weight:600;\">" + escapeHtml(v314) + "</td>\n                        <td style=\"padding:0.75rem 0.5rem; text-align:right;\">Rs. " + v316 + "</td>\n                        <td style=\"padding:0.75rem 0.5rem; text-align:right; color:#16a34a; font-weight:700;\">Rs. " + v313 + "</td>\n                        <td style=\"padding:0.75rem 0.5rem; text-align:right; color:#dc2626; font-weight:700;\">Rs. " + v317 + "</td>\n                    </tr>\n                </tbody>\n            </table>\n        </div>\n        <div style=\"display:flex; gap:0.5rem;\">\n            <button class=\"btn btn-primary\" style=\"flex:1\" onclick=\"window.triggerReceiptPrint(...(window._pendingReceiptPrintArgs || []))\">\n                <i data-lucide=\"printer\" style=\"width:16px; height:16px; margin-right:6px;\"></i> Print Receipt\n            </button>\n            <button class=\"btn btn-ghost\" style=\"flex:1; border:1px solid #e2e8f0;\" onclick=\"closeModal()\">Cancel</button>\n        </div>\n    ");
  lucide.createIcons();
};
window.triggerReceiptPrint = async function (v324, v325, v326, v327, v328, v329, v330, v331, receiptDateLabel = null) {
  const v332 = allStudents.find(v345 => v345.id === v325);
  if (!v332) {
    return;
  }
  const finalDateLabel = receiptDateLabel || formatDateLabel(getLocalToday());
  const isCreditNote = Number(v328) < 0;
  if (window.Capacitor && window.Capacitor.isNativePlatform()) {
    try {
      const {
        Share: v346
      } = window.Capacitor.Plugins;
      if (v346) {
        let feeNameFormatted = v329;
        let taxLine = "";
        if (v329.includes(" [Base: ")) {
            const parts = v329.split(" [Base: ");
            feeNameFormatted = parts[0];
            const taxDetails = parts[1].replace("]", "").split(", ");
            taxLine = "\nBase Fee: " + taxDetails[0].replace("Rs. ", "Rs.") + "\nTax (3%): " + taxDetails[1].replace("3% Edu Tax: Rs. ", "Rs.");
        }
        const v347 = "🧾 *Holy Garden Secondary School*\n--------------------------------\n*" + (isCreditNote ? "CREDIT NOTE (CN)" : "OFFICIAL PAYMENT RECEIPT") + "*\n\n*Student Details:*\nName: " + v332.name + "\nClass: " + String(v332.class || "").replace("Grade ", "") + " | Roll: " + (v332.roll || "") + "\n\n*Receipt Details:*\nDate: " + finalDateLabel + "\nReceipt #: " + v326 + "\nBill #: " + v327 + "\n\n*Transaction Summary:*\nFee Name: " + feeNameFormatted + taxLine + "\nTotal Bill: Rs. " + v330 + "\nPaid Amount: Rs. " + v328 + "\nBalance Due: Rs. " + v331 + "\n\nThank you for your payment!";
        await v346.share({
          title: "Receipt " + v326,
          text: v347,
          dialogTitle: "Share or Print Payment Receipt"
        });
        toast("✅ Receipt shared successfully!");
        closeModal();
        return;
      }
    } catch (v348) {
      console.error("Capacitor Share failed:", v348);
      toast("❌ Failed to share receipt.");
    }
  }
  const v333 = document.getElementById("print-area");
  if (!v333) {
    toast("Print area not found!");
    return;
  }
  let v334 = document.getElementById("receipt-print-template");
  let v335 = document.getElementById("statement-print-template");
  let v335b = document.getElementById("salary-print-template");
  let v335c = document.getElementById("report-print-template");
  if (v334) {
    v334.style.display = "block";
  }
  if (v335) {
    v335.style.display = "none";
  }
  if (v335b) {
    v335b.style.display = "none";
  }
  if (v335c) {
    v335c.style.display = "none";
  }
  const v336 = document.getElementById("print-student-name");
  if (v336) {
    v336.innerText = v332.name;
  }
  const v337 = document.getElementById("print-student-class");
  if (v337) {
    v337.innerText = "Class: " + String(v332.class || "").replace("Grade ", "") + " | Roll: " + (v332.roll || "");
  }
  const v338 = document.getElementById("print-date");
  if (v338) {
    v338.innerText = finalDateLabel;
  }
  const v339 = document.getElementById("print-receipt-id");
  if (v339) {
    v339.innerText = v326;
  }
  const v340 = document.getElementById("print-bill-id");
  if (v340) {
    v340.innerText = v327;
  }
  const v341 = document.getElementById("print-description");
  if (v341) {
    if (v329.includes(" [Base: ")) {
      const parts = v329.split(" [Base: ");
      const baseName = escapeHtml(parts[0]);
      const taxDetails = parts[1].replace("]", "").split(", ");
      const baseAmt = escapeHtml(taxDetails[0] || "");
      const taxAmt = escapeHtml((taxDetails[1] || "").replace("3% Edu Tax: ", ""));
      v341.innerHTML = baseName + (isCreditNote ? " [CREDIT NOTE]" : "") + "<br><small style='color:#666;'>Base Fee: " + baseAmt + "<br>Education Equity Tax (3%): " + taxAmt + "</small>";
    } else {
      v341.innerText = v329 + (isCreditNote ? " [CREDIT NOTE]" : "");
    }
  }
  const v342 = document.getElementById("print-total");
  if (v342) {
    v342.innerText = "Rs. " + v330;
  }
  const v343 = document.getElementById("print-paid");
  if (v343) {
    v343.innerText = "Rs. " + v328;
  }
  const v344 = document.getElementById("print-due");
  if (v344) {
    v344.innerText = "Rs. " + v331;
  }
  try {
    const pm = JSON.parse(localStorage.getItem("hg_printed_receipts_v1") || "{}");
    const prevCount = Number(pm[v326] || 0);
    const badge = document.getElementById("print-copy-badge");
    if (badge) {
      badge.style.display = prevCount > 0 ? "inline-block" : "none";
      if (prevCount > 0) badge.textContent = "COPY OF ORIGINAL (PRINT #" + (prevCount + 1) + ")";
    }
    pm[v326] = prevCount + 1;
    localStorage.setItem("hg_printed_receipts_v1", JSON.stringify(pm));
  } catch (_) {}
  window.print();
};
async function renderMessages() {
  const v349 = document.getElementById("messages-list");
  if (!v349) {
    return;
  }
  try {
    const {
      data: v350,
      error: v351
    } = await v1.from("messages").select("*").eq("target_type", "school").order("created_at", {
      ascending: false
    }).limit(20);
    if (v351) {
      throw v351;
    }
    if (!v350 || v350.length === 0) {
      v349.innerHTML = "<div class=\"empty-state\"><p>No messages found.</p></div>";
      return;
    }
    v349.innerHTML = v350.map(v352 => "\n            <div class=\"card\" style=\"padding:1rem; border-left:4px solid var(--primary);\">\n                <div style=\"display:flex; justify-content:space-between; margin-bottom:0.5rem;\">\n                    <span style=\"font-size:0.7rem; font-weight:700; color:var(--primary); text-transform:uppercase;\">📢 Announcement</span>\n                    <span style=\"font-size:0.7rem; color:var(--text-muted);\">" + formatDateLabel(v352.created_at.split("T")[0]) + "</span>\n                </div>\n                <h3 style=\"font-size:0.95rem; margin-bottom:0.4rem;\">" + escapeHtml(v352.subject) + "</h3>\n                <p style=\"font-size:0.85rem; color:var(--text-main); white-space:pre-wrap;\">" + escapeHtml(v352.body) + "</p>\n            </div>\n        ").join("");
  } catch (v353) {
    v349.innerHTML = "<p style=\"text-align:center; padding:1rem; color:var(--error);\">Error loading messages.</p>";
  }
}
let notifDebounceTimeout = null;
window.updateNotificationBadges = async function () {
  if (notifDebounceTimeout) {
    clearTimeout(notifDebounceTimeout);
  }
  notifDebounceTimeout = setTimeout(async () => {
    await executeUpdateNotificationBadges();
  }, 300);
};
async function executeUpdateNotificationBadges() {
  try {
    if (!window.currentUserId) {
      return;
    }
    const v354 = localStorage.getItem("msg_last_read_" + window.currentUserId) || "1970-01-01";
    const {
      data: v355,
      error: v356
    } = await v1.from("messages").select("id, created_at").eq("target_type", "school");
    if (!v356 && v355) {
      const v357 = v355.filter(v359 => v359.created_at > v354).length;
      const v358 = document.getElementById("badge-messages");
      if (v358) {
        if (v357 > 0 && currentTab !== "messages") {
          v358.textContent = v357 > 9 ? "9+" : v357;
          v358.style.display = "flex";
        } else {
          v358.style.display = "none";
        }
      }
    }
  } catch (v360) {}
}
window.initNotificationSubscription = function () {
  if (window.notifChannel) {
    v1.removeChannel(window.notifChannel);
  }
  window.notifChannel = v1.channel("accountant-notifications").on("postgres_changes", {
    event: "INSERT",
    schema: "public",
    table: "messages",
    filter: "target_type=eq.school"
  }, () => {
    window.updateNotificationBadges();
  }).subscribe();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (window.notifChannel) {
      v1.removeChannel(window.notifChannel);
      window.notifChannel = null;
    }
  } else {
    window.initNotificationSubscription();
    window.updateNotificationBadges();
  }
});
window.logout = async function () {
  try {
    v1.removeAllChannels();
    window.notifChannel = null;
  } catch (v361) {}
  await logout();
};
window.closeModal = closeModal;
window.escapeHtml = escapeHtml;
window.renderParents = renderParents;
let salaryState = {
  year: "2083",
  month: "Baisakh",
  rows: []
};
window.renderSalaryGrid = async function () {
  const v362 = document.getElementById("salary-rows-container");
  if (!v362) {
    return;
  }
  if (!salaryState.rows || salaryState.rows.length === 0) {
    v362.innerHTML = "<tr><td colspan=\"15\" style=\"padding:2rem; text-align:center; color:var(--text-muted);\"><div class=\"spinner\" style=\"margin:0 auto 1rem;\"></div>Loading salary records...</td></tr>";
    await window.loadSalaryData();
    return;
  }
  renderSalaryRows();
};
window.loadSalaryData = async function () {
  const v363 = document.getElementById("salary-year");
  const v364 = document.getElementById("salary-month");
  if (v363) {
    salaryState.year = v363.value;
  }
  if (v364) {
    salaryState.month = v364.value;
  }
  const v365 = "[Salary Voucher: " + salaryState.year + " " + salaryState.month + "]";
  const v366 = allExpenditures.find(v371 => v371.category === "Salary" && v371.description && v371.description.startsWith(v365));
  let v367 = false;
  if (v366) {
    try {
      const v372 = v366.description.substring(v366.description.indexOf("JSON:") + 5);
      const v373 = JSON.parse(v372);
      if (v373 && v373.rows) {
        salaryState.rows = v373.rows.filter(v374 => {
          const v375 = (v374.name || "").toLowerCase();
          const v376 = (v374.post || "").toLowerCase();
          return !v375.includes("super admin") && !v375.includes("administrator") && !v375.includes("admin account") && !v375.includes("accountant") && !v376.includes("admin") && !v376.includes("accountant");
        });
        v367 = true;
        toast("Loaded recorded salary voucher for " + salaryState.month + " " + salaryState.year);
      }
    } catch (v377) {
      console.error("Error parsing saved salary voucher JSON:", v377);
    }
  }
  if (!v367) {
    try {
      const {
        data: v378,
        error: v379
      } = await v1.from("profiles").select("id, full_name, role").eq("role", "teacher");
      if (v379) {
        throw v379;
      }
      const v380 = (v378 || []).filter(v382 => {
        const v383 = (v382.role || "").toLowerCase();
        const v384 = (v382.full_name || "").toLowerCase();
        return v383 !== "admin" && v383 !== "accountant" && !v384.includes("super admin") && !v384.includes("administrator") && !v384.includes("admin account") && !v384.includes("accountant");
      });
      const v381 = v380.sort((v385, v386) => {
        if (v385.full_name.includes("Shree Krishna")) {
          return -1;
        }
        if (v386.full_name.includes("Shree Krishna")) {
          return 1;
        }
        return v385.full_name.localeCompare(v386.full_name);
      });
      salaryState.rows = v381.map((v387, v388) => {
        const v389 = localStorage.getItem("staff_basic_salary_" + v387.id);
        const v390 = v389 ? Number(v389) : v387.full_name.includes("Shree Krishna") ? 21000 : 10000;
        const v391 = localStorage.getItem("staff_mahangi_" + v387.id);
        const v392 = v391 ? Number(v391) : 0;
        const v393 = localStorage.getItem("staff_tax_settings_" + v387.id);
        const v394raw = v393 ? JSON.parse(v393) : {};
        // FY 2083/84: migrate any old isMarried settings — unified threshold applies to ALL
        const v394 = {
          isMarried: false,
          isFemale: v394raw.isFemale || false,
          teacherType: v394raw.teacherType || "private",
          pan: v394raw.pan || "",
          lagani: v394raw.lagani || 0,
          incentive: v394raw.incentive || 0,
          principalAllowance: v394raw.principalAllowance || 0,
          durgamBhatta: v394raw.durgamBhatta || 0,
          ssfEnrolled: v394raw.ssfEnrolled || false,
          kskEnrolled: v394raw.kskEnrolled || false,
          pfEnrolled: v394raw.pfEnrolled || false,
          citEnrolled: v394raw.citEnrolled || false,
          autoCalculateRetirement: v394raw.autoCalculateRetirement || false,
          retirementContribution: v394raw.retirementContribution || 0,
          lifeInsurance: v394raw.lifeInsurance || 0,
          healthInsurance: v394raw.healthInsurance || 0,
          buildingInsurance: v394raw.buildingInsurance || 0,
          remoteAreaClass: v394raw.remoteAreaClass || "none",
          medicalExpenses: v394raw.medicalExpenses || 0,
          dashainAllowanceAnnual: v394raw.dashainAllowanceAnnual !== undefined ? v394raw.dashainAllowanceAnnual : v390,
          dressAllowanceAnnual: v394raw.dressAllowanceAnnual !== undefined ? v394raw.dressAllowanceAnnual : 10000
        };
        // FY 2083/84 gross = basic + lagani + incentive + principal + durgam + mahangi
        const v395 = Math.round((v390 + (v394.lagani||0) + (v394.incentive||0) + (v394.principalAllowance||0) + (v394.durgamBhatta||0) + v392) * 100) / 100;
        let v396 = v394.retirementContribution || 0;
        let v397 = 0;
        if (v394.autoCalculateRetirement) {
          if (v394.ssfEnrolled) {
            v396 = Math.round(v390 * 0.11 * 100) / 100; // SSF employee: 11%
            v397 = Math.round(v390 * 0.2 * 100) / 100;  // SSF employer: 20%
          } else if (v394.kskEnrolled || v394.pfEnrolled) {
            v396 = Math.round(v390 * 0.1 * 100) / 100;  // KSK/PF employee: 10%
            v397 = Math.round(v390 * 0.1 * 100) / 100;  // KSK/PF employer: 10%
          }
        } else if (v394.ssfEnrolled) {
          v397 = Math.round(v390 * 0.2 * 100) / 100;
        } else if (v394.kskEnrolled || v394.pfEnrolled) {
          v397 = Math.round(v390 * 0.1 * 100) / 100;
        }
        const v398 = {
          id: v387.id,
          post: (v387.role || '').toLowerCase() === "admin" || v387.full_name.includes("Shree Krishna") ? "Principal" : "Teacher",
          name: v387.full_name,
          basic: v390,
          mahangi: v392,
          advance: 0,
          deduction: 0,
          dashain: 0,
          extra: 0,
          leaveSaveDays: 0,
          leaveLossDays: 0,
          leaveSaveAmount: 0,
          leaveLossAmount: 0,
          grossEarnings: v395,
          grandTotal: v395,
          isMarried: false,
          isFemale: v394.isFemale || false,
          teacherType: v394.teacherType || "private",
          pan: v394.pan || "",
          lagani: v394.lagani || 0,
          incentive: v394.incentive || 0,
          principalAllowance: v394.principalAllowance || 0,
          durgamBhatta: v394.durgamBhatta || 0,
          kskEnrolled: v394.kskEnrolled || false,
          ssfEnrolled: v394.ssfEnrolled || false,
          pfEnrolled: v394.pfEnrolled || false,
          citEnrolled: v394.citEnrolled || false,
          autoCalculateRetirement: v394.autoCalculateRetirement || false,
          retirementContribution: v396,
          employerContribution: v397,
          lifeInsurance: v394.lifeInsurance || 0,
          healthInsurance: v394.healthInsurance || 0,
          buildingInsurance: v394.buildingInsurance || 0,
          remoteAreaClass: v394.remoteAreaClass || "none",
          medicalExpenses: v394.medicalExpenses || 0,
          dashainAllowanceAnnual: v394.dashainAllowanceAnnual !== undefined ? v394.dashainAllowanceAnnual : v390,
          dressAllowanceAnnual: v394.dressAllowanceAnnual !== undefined ? v394.dressAllowanceAnnual : 10000,
          tax: 0,
          taxBreakdown: null,
          netAmount: 0,
          isManual: false
        };
        const v399 = getRemoteAreaAnnualDeduction(v398.remoteAreaClass);
        // FY 2083/84: monthly taxable = basic + ALL allowances (lagani+incentive+principal+durgam+mahangi)
        const v400monthly = v398.basic + (v398.lagani||0) + (v398.incentive||0) + (v398.principalAllowance||0) + (v398.durgamBhatta||0) + v398.mahangi;
        const v400 = calculateIRDTax(v400monthly, false, v398.ssfEnrolled, v398.citEnrolled, (v398.pfEnrolled||v398.kskEnrolled||false), v398.retirementContribution, v398.lifeInsurance, v398.healthInsurance, v398.buildingInsurance, v399, v398.medicalExpenses, v398.isFemale, v398.dashainAllowanceAnnual, v398.dressAllowanceAnnual, 0);
        v398.tax = Math.round(v400.monthlyTax * 100) / 100;
        v398.taxBreakdown = v400.breakdown;
        v398.netAmount = Math.round((v398.grandTotal - v398.tax - v398.retirementContribution) * 100) / 100;
        return v398;
      });
    } catch (v401) {
      console.error("Error loading teachers:", v401);
      toast("Failed to load staff profiles: " + v401.message);
      const salBody = document.getElementById("salary-table-body") || document.getElementById("salary-rows-container");
      if (salBody) {
        salBody.innerHTML = '<tr><td colspan="17" style="padding:2rem; text-align:center; color:var(--error);">Failed to load staff profiles. <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="window.loadSalaryData && window.loadSalaryData()">Retry</button></td></tr>';
      }
      return;
    }
  }
  let v368 = [];
  try {
    const {
      data: v402,
      error: v403
    } = await v1.from("expenditures").select("description").eq("category", "Salary").eq("paid_to", "Global Manual Staff List").limit(1).maybeSingle();
    if (!v403 && v402 && v402.description) {
      const v404 = JSON.parse(v402.description);
      if (v404 && v404.rows) {
        v368 = v404.rows;
        localStorage.setItem("manual_staff_members", JSON.stringify(v368));
      }
    } else {
      const v405 = localStorage.getItem("manual_staff_members");
      if (v405) {
        v368 = JSON.parse(v405);
      }
    }
    v368.forEach(v406 => {
      if (v406) {
        v406.lagani = v406.lagani || 0;
        v406.incentive = v406.incentive || 0;
        v406.principalAllowance = v406.principalAllowance || 0;
        v406.durgamBhatta = v406.durgamBhatta || 0;
        v406.mahangi = v406.mahangi || 0;
        v406.isMarried = v406.isMarried || false;
        v406.isFemale = v406.isFemale || false;
        v406.ssfEnrolled = v406.ssfEnrolled || false;
        v406.pfEnrolled = v406.pfEnrolled || false;
        v406.citEnrolled = v406.citEnrolled || false;
        v406.autoCalculateRetirement = v406.autoCalculateRetirement || false;
        v406.retirementContribution = v406.retirementContribution || 0;
        v406.lifeInsurance = v406.lifeInsurance || 0;
        v406.healthInsurance = v406.healthInsurance || 0;
        v406.buildingInsurance = v406.buildingInsurance || 0;
        v406.remoteAreaClass = v406.remoteAreaClass || "none";
        v406.medicalExpenses = v406.medicalExpenses || 0;
        v406.leaveSaveAmount = v406.leaveSaveAmount || 0;
        v406.leaveLossAmount = v406.leaveLossAmount || 0;
        v406.dashainAllowanceAnnual = v406.dashainAllowanceAnnual !== undefined ? v406.dashainAllowanceAnnual : v406.basic;
        v406.dressAllowanceAnnual = v406.dressAllowanceAnnual || 0;
        if (v406.autoCalculateRetirement) {
          if (v406.ssfEnrolled) {
            v406.retirementContribution = Math.round(v406.basic * 0.11 * 100) / 100;
            v406.employerContribution = Math.round(v406.basic * 0.2 * 100) / 100;
          } else if (v406.pfEnrolled) {
            v406.retirementContribution = Math.round(v406.basic * 0.1 * 100) / 100;
            v406.employerContribution = Math.round(v406.basic * 0.1 * 100) / 100;
          }
        } else if (v406.ssfEnrolled) {
          v406.employerContribution = Math.round(v406.basic * 0.2 * 100) / 100;
        } else if (v406.pfEnrolled) {
          v406.employerContribution = Math.round(v406.basic * 0.1 * 100) / 100;
        } else {
          v406.employerContribution = v406.employerContribution || 0;
        }
        v406.grossEarnings = v406.basic + v406.lagani + v406.incentive + v406.principalAllowance + v406.durgamBhatta + v406.mahangi + v406.dashain + v406.extra + v406.leaveSaveAmount - v406.leaveLossAmount;
        v406.grossEarnings = Math.round(v406.grossEarnings * 100) / 100;
        v406.grandTotal = v406.grossEarnings - v406.advance - v406.deduction;
        v406.grandTotal = Math.round(v406.grandTotal * 100) / 100;
        const v407 = getRemoteAreaAnnualDeduction(v406.remoteAreaClass);
        const v408 = v406.basic + v406.lagani + v406.incentive + v406.principalAllowance + v406.durgamBhatta + v406.mahangi;
        const v409 = v406.extra + v406.leaveSaveAmount - v406.leaveLossAmount;
        const v410 = v406.dashain > 0 ? v406.dashain : v406.dashainAllowanceAnnual !== undefined ? v406.dashainAllowanceAnnual : v406.basic;
        const v411 = calculateIRDTax(v408, v406.isMarried, v406.ssfEnrolled, v406.citEnrolled, v406.pfEnrolled || false, v406.retirementContribution, v406.lifeInsurance, v406.healthInsurance, v406.buildingInsurance, v407, v406.medicalExpenses, v406.isFemale, v410, v406.dressAllowanceAnnual, v409);
        v406.tax = Math.round(v411.monthlyTax * 100) / 100;
        v406.taxBreakdown = v411.breakdown;
        v406.netAmount = Math.round((v406.grandTotal - v406.tax - v406.retirementContribution) * 100) / 100;
        v406.isManual = true;
      }
    });
  } catch (v412) {
    console.error("Error reading manual staff from Supabase/cache:", v412);
  }
  const v369 = new Set(salaryState.rows.map(v413 => v413.id));
  const v370 = v368.filter(v414 => v414 && v414.id && !v369.has(v414.id));
  salaryState.rows = [...salaryState.rows, ...v370];
  renderSalaryRows();
};
async function syncManualStaffToSupabase() {
  const v415 = salaryState.rows.filter(v416 => v416.isManual);
  localStorage.setItem("manual_staff_members", JSON.stringify(v415));
  try {
    const v417 = window.currentUserProfile?.id;
    const {
      data: v418
    } = await v1.from("expenditures").select("id").eq("category", "Salary").eq("paid_to", "Global Manual Staff List").limit(1).maybeSingle();
    const v419 = {
      category: "Salary",
      amount: 0,
      date: new Date().toISOString(),
      description: JSON.stringify({
        rows: v415
      }),
      paid_to: "Global Manual Staff List",
      recorded_by: v417
    };
    if (v418) {
      await v1.from("expenditures").update(v419).eq("id", v418.id);
    } else {
      await v1.from("expenditures").insert(v419);
    }
  } catch (v420) {
    console.error("Failed to sync manual staff to database:", v420);
  }
}
function renderSalaryRows() {
  const v421 = document.getElementById("salary-rows-container");
  if (!v421) {
    return;
  }
  if (!salaryState.rows || salaryState.rows.length === 0) {
    v421.innerHTML = "<tr><td colspan=\"17\" style=\"padding:2rem; text-align:center; color:var(--text-muted);\">No staff records available. Click + to add manual rows.</td></tr>";
    updateSalaryTotals();
    return;
  }
  v421.innerHTML = salaryState.rows.map((v422, v423) => "\n        <tr data-id=\"" + v422.id + "\" style=\"border-bottom:1px solid #f1f5f9;\">\n            <td style=\"padding:0.4rem; text-align:center; font-weight:600; color:var(--text-muted);\">" + (v423 + 1) + "</td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"text\" class=\"form-input row-post\" value=\"" + escapeHtml(v422.post) + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem; font-weight:500;\">\n                <div style=\"display:flex; justify-content:space-between; align-items:center; gap:0.25rem;\">\n                    " + (v422.isManual ? "<input type=\"text\" class=\"form-input row-name\" value=\"" + escapeHtml(v422.name) + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; flex:1;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">" : "<span>" + escapeHtml(v422.name) + "</span>") + "\n                    <div style=\"display:inline-flex; gap:0.15rem; flex-shrink:0;\">\n                        <button class=\"btn btn-ghost btn-icon btn-sm\" onclick=\"window.openTaxSettingsModal('" + v422.id + "')\" title=\"Tax &amp; Deductions Settings\" style=\"color:var(--primary); padding:0.1rem; width:20px; height:20px;\">\n                            <i data-lucide=\"settings\" style=\"width:12px; height:12px;\"></i>\n                        </button>\n                        <button class=\"btn btn-ghost btn-icon btn-sm\" onclick=\"window.openTaxBreakdownModal('" + v422.id + "')\" title=\"View Tax Breakdown\" style=\"color:#d97706; padding:0.1rem; width:20px; height:20px;\">\n                            <i data-lucide=\"bar-chart-2\" style=\"width:12px; height:12px;\"></i>\n                        </button>\n                    </div>\n                </div>\n                <!-- IRD status badges -->\n                <div style=\"display:flex; gap:0.2rem; flex-wrap:wrap; margin-top:2px;\">\n                    " + (v422.isMarried ? "<span class=\"ird-badge badge-green\">Married</span>" : "") + "\n                    " + (v422.isFemale ? "<span class=\"ird-badge badge-pink\">Female</span>" : "") + "\n                    " + (v422.ssfEnrolled ? "<span class=\"ird-badge badge-blue\">SSF</span>" : "") + "\n                    " + (v422.pfEnrolled ? "<span class=\"ird-badge badge-teal\">PF</span>" : "") + "\n                    " + (v422.citEnrolled ? "<span class=\"ird-badge badge-orange\">CIT</span>" : "") + "\n                    " + (v422.remoteAreaClass && v422.remoteAreaClass !== "none" ? "<span class=\"ird-badge badge-gray\">Remote-" + escapeHtml(v422.remoteAreaClass) + "</span>" : "") + "\n                    " + (v422.lifeInsurance > 0 || v422.healthInsurance > 0 || v422.buildingInsurance > 0 ? "<span class=\"ird-badge badge-purple\">Insured</span>" : "") + "\n                </div>\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-basic\" value=\"" + v422.basic + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-lagani\" value=\"" + (v422.lagani || 0) + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-incentive\" value=\"" + (v422.incentive || 0) + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-principal\" value=\"" + (v422.principalAllowance || 0) + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-durgam\" value=\"" + (v422.durgamBhatta || 0) + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-dress\" value=\"" + (v422.dressAllowanceAnnual || 0) + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-mahangi\" value=\"" + (v422.mahangi || 0) + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-advance\" value=\"" + v422.advance + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-deduction\" value=\"" + v422.deduction + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-dashain\" value=\"" + v422.dashain + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem;\">\n                <input type=\"number\" class=\"form-input row-extra\" value=\"" + v422.extra + "\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:right;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem; display:flex; gap:0.25rem; align-items:center; justify-content:center;\">\n                <input type=\"number\" class=\"form-input row-leave-save\" value=\"" + (v422.leaveSaveDays || 0) + "\" placeholder=\"Save\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:center; width:55px; border-color:#86efac;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n                <input type=\"number\" class=\"form-input row-leave-loss\" value=\"" + (v422.leaveLossDays || 0) + "\" placeholder=\"Loss\" style=\"padding:0.35rem 0.5rem; font-size:0.75rem; text-align:center; width:55px; border-color:#fca5a5;\" oninput=\"window.updateSalaryRowCalculation('" + v422.id + "')\">\n            </td>\n            <td style=\"padding:0.4rem; text-align:right; font-weight:600; color:#16a34a;\" class=\"row-leavesave-amt\">Rs. " + v422.leaveSaveAmount.toFixed(2) + "</td>\n            <td style=\"padding:0.4rem; text-align:right; font-weight:600; color:#dc2626;\" class=\"row-leaveloss-amt\">Rs. " + v422.leaveLossAmount.toFixed(2) + "</td>\n            <td style=\"padding:0.4rem; text-align:right; font-weight:700; background:#f8fafc; color:var(--primary);\" class=\"row-gross\">Rs. " + v422.grossEarnings.toFixed(2) + "</td>\n            <td style=\"padding:0.4rem; text-align:right; font-weight:700; background:#f8fafc;\" class=\"row-grand\">Rs. " + v422.grandTotal.toFixed(2) + "</td>\n            <td style=\"padding:0.4rem; text-align:right; color:#ef4444;\" class=\"row-tax\">Rs. " + v422.tax.toFixed(2) + "</td>\n            <td style=\"padding:0.4rem; text-align:right; color:#7c3aed; font-weight:600;\" class=\"row-retirement\">Rs. " + (v422.retirementContribution || 0).toFixed(2) + "</td>\n            <td style=\"padding:0.4rem; text-align:right; font-weight:800; background:#f0f9ff; color:#0369a1;\" class=\"row-net\">Rs. " + v422.netAmount.toFixed(2) + "</td>\n            <td style=\"padding:0.4rem; text-align:center;\">\n                <div style=\"display:inline-flex; gap:0.2rem; align-items:center; justify-content:center;\">\n                    <button class=\"btn btn-ghost btn-icon btn-sm\" onclick=\"window.printIndividualPayslip('" + v422.id + "')\" title=\"Print Payslip\" style=\"color:#0ea5e9; padding:0.1rem; width:22px; height:22px;\">\n                        <i data-lucide=\"printer\" style=\"width:14px; height:14px;\"></i>\n                    </button>\n                    <button class=\"btn btn-ghost btn-icon btn-sm\" onclick=\"window.moveSalaryRowUp(" + v423 + ")\" title=\"Move Up\" style=\"color:var(--text-muted); padding:0.1rem; width:22px; height:22px;\">\n                        <i data-lucide=\"chevron-up\" style=\"width:14px; height:14px;\"></i>\n                    </button>\n                    <button class=\"btn btn-ghost btn-icon btn-sm\" onclick=\"window.moveSalaryRowDown(" + v423 + ")\" title=\"Move Down\" style=\"color:var(--text-muted); padding:0.1rem; width:22px; height:22px;\">\n                        <i data-lucide=\"chevron-down\" style=\"width:14px; height:14px;\"></i>\n                    </button>\n                    " + (v422.isManual ? "<button class=\"btn btn-ghost btn-icon btn-sm\" onclick=\"window.deleteSalaryRow('" + v422.id + "')\" title=\"Delete Row\" style=\"color:var(--error); padding:0.1rem; width:22px; height:22px;\"><i data-lucide=\"trash-2\" style=\"width:14px; height:14px;\"></i></button>" : "<span style=\"width:22px; display:inline-block;\"></span>") + "\n                </div>\n            </td>\n        </tr>\n    ").join("");
  lucide.createIcons();
  updateSalaryTotals();
}
window.openTaxSettingsModal = function (v424) {
  const v425 = salaryState.rows.find(v428 => v428.id === v424);
  if (!v425) {
    return;
  }
  const v426 = [{
    value: "none",
    label: "None (No Remote Allowance)"
  }, {
    value: "A",
    label: "Class A (Ka) — Rs. 50,000 / year"
  }, {
    value: "B",
    label: "Class B (Kha) — Rs. 40,000 / year"
  }, {
    value: "C",
    label: "Class C (Ga) — Rs. 30,000 / year"
  }, {
    value: "D",
    label: "Class D (Gha) — Rs. 20,000 / year"
  }, {
    value: "E",
    label: "Class E (Nga) — Rs. 10,000 / year"
  }];
  const v427 = v425.ssfEnrolled ? "ssf" : (v425.kskEnrolled ? "ksk" : (v425.pfEnrolled ? "pf" : (v425.citEnrolled ? "cit" : "none")));
  const _ttype = v425.teacherType || "private";
  openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">⚙️ IRD Tax &amp; Deduction Settings</p>\n        <p style=\"font-size:0.8rem; color:var(--text-muted); margin-bottom:1rem;\">Configure tax brackets and IRD deductions for <strong>" + escapeHtml(v425.name) + "</strong></p>\n\n        <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;\">\n            <div class=\"form-group\" style=\"margin:0;\">\n                <label class=\"form-label\">Teacher Type</label>\n                <select id=\"tax-teacher-type\" class=\"form-input\" onchange=\"window._onTeacherTypeChange && window._onTeacherTypeChange()\">\n                    <option value=\"private\" " + (_ttype === "private" ? "selected" : "") + ">Private Teacher</option>\n                    <option value=\"government\" " + (_ttype === "government" ? "selected" : "") + ">Government Teacher (KSK, Lagani, Incentive)</option>\n                </select>\n            </div>\n            <div class=\"form-group\" style=\"margin:0;\">\n                <label class=\"form-label\">Staff PAN (9 digits, e-TDS)</label>\n                <input type=\"text\" id=\"tax-pan\" class=\"form-input\" maxlength=\"9\" value=\"" + escapeHtml(v425.pan || "") + "\" placeholder=\"e.g. 102345678\">\n            </div>\n        </div>\n\n        <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;\">\n            <div class=\"form-group\" style=\"margin:0;\">\n                <label class=\"form-label\">Filing Status</label>\n                <select id=\"tax-status\" class=\"form-input\">\n                    <option value=\"unified\"  " + (!v425.isMarried ? "selected" : "") + ">Unified Slab (10 Lakhs)</option>\n                    \n                </select>\n            </div>\n            <div class=\"form-group\" style=\"margin:0;\">\n                <label class=\"form-label\">Gender</label>\n                <select id=\"tax-gender\" class=\"form-input\">\n                    <option value=\"male\"   " + (!v425.isFemale ? "selected" : "") + ">Male</option>\n                    <option value=\"female\" " + (v425.isFemale ? "selected" : "") + ">Female (10% tax rebate)</option>\n                </select>\n            </div>\n        </div>\n\n        <div class=\"form-group\">\n            <label class=\"form-label\">Retirement Fund Enrolment</label>\n            <select id=\"tax-retirement-type\" class=\"form-input\" onchange=\"window.toggleTaxRetirementFields()\">\n                <option value=\"none\" " + (v427 === "none" ? "selected" : "") + ">None</option>\n                <option value=\"ssf\"  " + (v427 === "ssf" ? "selected" : "") + ">SSF (Social Security Fund) — Employee: 11% | Employer: 20%</option>\n                <option value=\"pf\"   " + (v427 === "pf" ? "selected" : "") + ">PF / EPF (Provident Fund) — Employee: 10% | Employer: 10%</option>\n                <option value=\"cit\"  " + (v427 === "cit" ? "selected" : "") + ">CIT / Sanchaya Kosh (manual amount)</option>\n            </select>\n        </div>\n\n        <div id=\"tax-retirement-contrib-group\" style=\"display:" + (v427 !== "none" ? "block" : "none") + "; margin-bottom:0.75rem;\">\n            <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;\">\n                <div class=\"form-group\" style=\"margin:0;\">\n                    <label class=\"form-label\">Auto-Calculate Contribution</label>\n                    <select id=\"tax-auto-calc\" class=\"form-input\" onchange=\"window.toggleAutoCalcField()\">\n                        <option value=\"yes\" " + (v425.autoCalculateRetirement ? "selected" : "") + ">Yes — auto by % of basic</option>\n                        <option value=\"no\"  " + (!v425.autoCalculateRetirement ? "selected" : "") + ">No — enter manual amount</option>\n                    </select>\n                </div>\n                <div class=\"form-group\" id=\"tax-manual-amount-group\" style=\"margin:0; display:" + (v425.autoCalculateRetirement ? "none" : "block") + ";\">\n                    <label class=\"form-label\">Monthly Contribution (Rs.)</label>\n                    <input type=\"number\" id=\"tax-retirement-contribution\" class=\"form-input\" value=\"" + (v425.retirementContribution || 0) + "\" min=\"0\" step=\"100\">\n                    <span style=\"font-size:0.65rem; color:var(--text-muted); display:block; margin-top:2px;\">Max deductible: lower of Rs. 5L/yr or 1/3 of gross</span>\n                </div>\n            </div>\n        </div>\n\n        <div id=\"tax-gov-fields\" style=\"display:" + (_ttype === "government" ? "block" : "none") + "; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:0.75rem; margin-bottom:0.75rem;\">\n            <p style=\"font-size:0.75rem; font-weight:700; color:#15803d; margin:0 0 0.5rem 0;\">🏛️ Government Teacher Allowances (Monthly Rs.)</p>\n            <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;\">\n                <div class=\"form-group\" style=\"margin:0;\"><label class=\"form-label\">Lagani (PF Match)</label><input type=\"number\" id=\"tax-lagani\" class=\"form-input\" value=\"" + (v425.lagani || 0) + "\"></div>\n                <div class=\"form-group\" style=\"margin:0;\"><label class=\"form-label\">Gov. Incentive</label><input type=\"number\" id=\"tax-gov-incentive\" class=\"form-input\" value=\"" + (v425.incentive || 0) + "\"></div>\n                <div class=\"form-group\" style=\"margin:0;\"><label class=\"form-label\">Principal Allowance</label><input type=\"number\" id=\"tax-principal-allowance\" class=\"form-input\" value=\"" + (v425.principalAllowance || 0) + "\"></div>\n                <div class=\"form-group\" style=\"margin:0;\"><label class=\"form-label\">Durgam Bhatta</label><input type=\"number\" id=\"tax-durgam-bhatta\" class=\"form-input\" value=\"" + (v425.durgamBhatta || 0) + "\"></div>\n            </div>\n        </div>\n\n        " + ((Number(v425.basic || 0) > 3000 && !v425.pan) ? "<div style=\"background:#fef3c7;border:1px solid #fde68a;border-radius:8px;padding:0.5rem 0.75rem;font-size:0.72rem;color:#92400e;font-weight:600;margin-bottom:0.75rem;\">⚠️ Sec. 21(1)(d1): Staff salary &gt; Rs. 3,000 requires a 9-digit Staff PAN for tax deductibility and IRD e-TDS Annex.</div>" : "") + "\n\n        <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;\">\n            <div class=\"form-group\" style=\"margin:0;\">\n                <label class=\"form-label\">Life Insurance Premium (Rs./yr)</label>\n                <input type=\"number\" id=\"tax-life-insurance\" class=\"form-input\" value=\"" + (v425.lifeInsurance || 0) + "\" min=\"0\" step=\"500\">\n                <span style=\"font-size:0.65rem; color:var(--text-muted); display:block; margin-top:2px;\">Max deductible: Rs. 40,000 / year</span>\n            </div>\n            <div class=\"form-group\" style=\"margin:0;\">\n                <label class=\"form-label\">Health Insurance Premium (Rs./yr)</label>\n                <input type=\"number\" id=\"tax-health-insurance\" class=\"form-input\" value=\"" + (v425.healthInsurance || 0) + "\" min=\"0\" step=\"500\">\n                <span style=\"font-size:0.65rem; color:var(--text-muted); display:block; margin-top:2px;\">Max deductible: Rs. 20,000 / year</span>\n            </div>\n        </div>\n\n        <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;\">\n            <div class=\"form-group\" style=\"margin:0;\">\n                <label class=\"form-label\">Building Insurance Premium (Rs./yr)</label>\n                <input type=\"number\" id=\"tax-building-insurance\" class=\"form-input\" value=\"" + (v425.buildingInsurance || 0) + "\" min=\"0\" step=\"100\">\n                <span style=\"font-size:0.65rem; color:var(--text-muted); display:block; margin-top:2px;\">Max deductible: Rs. 10,000 / year (FY 2083/84)</span>\n            </div>\n            <div class=\"form-group\" style=\"margin:0;\">\n                <label class=\"form-label\">Medical Expenses (Rs./yr)</label>\n                <input type=\"number\" id=\"tax-medical-expenses\" class=\"form-input\" value=\"" + (v425.medicalExpenses || 0) + "\" min=\"0\" step=\"100\">\n                <span style=\"font-size:0.65rem; color:var(--text-muted); display:block; margin-top:2px;\">Tax credit = min(Rs. 750, 15% of expenses)</span>\n            </div>\n        </div>\n\n        <div style=\"background:#f8fafc; border:1px solid var(--border); border-radius:8px; padding:0.75rem; margin-bottom:0.75rem;\">\n            <p style=\"font-size:0.75rem; font-weight:700; color:var(--primary); margin-bottom:0.5rem; text-transform:uppercase; letter-spacing:0.02em;\">🇳🇵 Annual Taxable Allowances (IRD Nepal)</p>\n            <div style=\"display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;\">\n                <div class=\"form-group\" style=\"margin:0;\">\n                    <label class=\"form-label\">Annual Dashain Allowance (Rs.)</label>\n                    <input type=\"number\" id=\"tax-dashain-allowance\" class=\"form-input\" value=\"" + (v425.dashainAllowanceAnnual !== undefined ? v425.dashainAllowanceAnnual : v425.basic) + "\" placeholder=\"Default: 1 month basic\">\n                </div>\n                <div class=\"form-group\" style=\"margin:0;\">\n                    <label class=\"form-label\">Annual Dress Allowance (Rs.)</label>\n                    <input type=\"number\" id=\"tax-dress-allowance\" class=\"form-input\" value=\"" + (v425.dressAllowanceAnnual || 0) + "\" placeholder=\"e.g. 10000\">\n                </div>\n            </div>\n        </div>\n\n        <div class=\"form-group\">\n            <label class=\"form-label\">Remote Area Classification (IRD Sec. 12)</label>\n            <select id=\"tax-remote-area\" class=\"form-input\">\n                " + v426.map(v429 => "<option value=\"" + v429.value + "\" " + ((v425.remoteAreaClass || "none") === v429.value ? "selected" : "") + ">" + v429.label + "</option>").join("") + "\n            </select>\n        </div>\n\n        <button class=\"btn btn-primary btn-block\" onclick=\"window.saveTaxSettings('" + v425.id + "')\">\n            <i data-lucide=\"check\" style=\"width:16px; height:16px;\"></i> Save Tax Settings\n        </button>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:0.5rem\" onclick=\"window.openTaxBreakdownModal('" + v425.id + "')\">📊 View Tax Breakdown</button>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:0.5rem\" onclick=\"closeModal()\">Cancel</button>\n    ");
  lucide.createIcons();
};
window.toggleTaxRetirementFields = function () {
  const v430 = document.getElementById("tax-retirement-type").value;
  const v431 = document.getElementById("tax-retirement-contrib-group");
  if (v431) {
    v431.style.display = v430 !== "none" ? "block" : "none";
    if (v430 === "none") {
      const v432 = document.getElementById("tax-retirement-contribution");
      if (v432) {
        v432.value = 0;
      }
    }
  }
  window.toggleAutoCalcField();
};
window.toggleAutoCalcField = function () {
  const v433 = document.getElementById("tax-retirement-type")?.value;
  const v434 = document.getElementById("tax-auto-calc")?.value;
  const v435 = document.getElementById("tax-manual-amount-group");
  if (v435) {
    v435.style.display = v434 === "yes" && v433 !== "cit" ? "none" : "block";
  }
};
window._onTeacherTypeChange = function() {
  const t = document.getElementById("tax-teacher-type")?.value;
  const ret = document.getElementById("tax-retirement-type");
  const govBox = document.getElementById("tax-gov-fields");
  if (govBox) govBox.style.display = t === "government" ? "block" : "none";
  if (t === "government" && ret && ret.value !== "pf") {
      ret.value = "pf"; // Auto-switch to KSK/EPF
      window.toggleTaxRetirementFields();
  } else if (t === "private" && ret && ret.value !== "ssf") {
      ret.value = "ssf"; // Auto-switch to SSF
      window.toggleTaxRetirementFields();
  }
};
window.saveTaxSettings = function (v436) {
  const v437 = salaryState.rows.find(v451 => v451.id === v436);
  if (!v437) {
    return;
  }
  const v438 = document.getElementById("tax-status").value;
  const v439 = document.getElementById("tax-gender").value;
  const v440 = document.getElementById("tax-retirement-type").value;
  const v441 = document.getElementById("tax-auto-calc")?.value || "no";
  const v442 = Number(document.getElementById("tax-retirement-contribution")?.value) || 0;
  const v443 = Number(document.getElementById("tax-life-insurance").value) || 0;
  const v444 = Number(document.getElementById("tax-health-insurance").value) || 0;
  const v445 = Number(document.getElementById("tax-building-insurance").value) || 0;
  const v446 = Number(document.getElementById("tax-medical-expenses").value) || 0;
  const v447 = document.getElementById("tax-remote-area").value;
  const v448 = Number(document.getElementById("tax-dashain-allowance").value);
  const v449 = Number(document.getElementById("tax-dress-allowance").value) || 0;
  v437.isMarried = false;
  v437.isFemale = v439 === "female";
  v437.teacherType = document.getElementById("tax-teacher-type")?.value || "private";
  v437.pan = (document.getElementById("tax-pan")?.value || v437.pan || "").trim();
  v437.ssfEnrolled = v440 === "ssf";
  v437.kskEnrolled = v440 === "ksk";
  v437.pfEnrolled = v440 === "pf" || v440 === "ksk";
  v437.citEnrolled = v440 === "cit";
  v437.autoCalculateRetirement = v441 === "yes" && v440 !== "cit" && v440 !== "none";
  if (v437.autoCalculateRetirement) {
    if (v437.ssfEnrolled) v437.retirementContribution = Math.round(v437.basic * 0.11 * 100) / 100;
    else if (v437.pfEnrolled || v437.kskEnrolled) v437.retirementContribution = Math.round(v437.basic * 0.10 * 100) / 100;
  } else { v437.retirementContribution = v442; }
  if (v437.teacherType === "government") {
    v437.lagani = Number(document.getElementById("tax-lagani")?.value) || v437.lagani || 0;
    v437.incentive = Number(document.getElementById("tax-gov-incentive")?.value) || v437.incentive || Math.round(v437.basic*0.1);
    v437.principalAllowance = Number(document.getElementById("tax-principal-allowance")?.value) || v437.principalAllowance || 0;
    v437.durgamBhatta = Number(document.getElementById("tax-durgam-bhatta")?.value) || v437.durgamBhatta || 0;
  }
  v437.lifeInsurance = v443;
  v437.healthInsurance = v444;
  v437.buildingInsurance = v445;
  v437.medicalExpenses = v446;
  v437.remoteAreaClass = v447;
  v437.dashainAllowanceAnnual = isNaN(v448) ? v437.basic : v448;
  v437.dressAllowanceAnnual = v449;
  if (v437.ssfEnrolled) {
    v437.employerContribution = Math.round(v437.basic * 0.2 * 100) / 100;
  } else if (v437.pfEnrolled || v437.kskEnrolled) {
    v437.employerContribution = Math.round(v437.basic * 0.1 * 100) / 100;
  } else {
    v437.employerContribution = 0;
  }
  const v450 = {
    isMarried: false,
    isFemale: v437.isFemale,
    teacherType: v437.teacherType||"private",
    pan: v437.pan||"",
    lagani: v437.lagani||0,
    incentive: v437.incentive||0,
    principalAllowance: v437.principalAllowance||0,
    durgamBhatta: v437.durgamBhatta||0,
    kskEnrolled: v437.kskEnrolled||false,
    ssfEnrolled: v437.ssfEnrolled,
    pfEnrolled: v437.pfEnrolled,
    citEnrolled: v437.citEnrolled,
    autoCalculateRetirement: v437.autoCalculateRetirement,
    retirementContribution: v437.retirementContribution,
    lifeInsurance: v437.lifeInsurance,
    healthInsurance: v437.healthInsurance,
    buildingInsurance: v437.buildingInsurance,
    medicalExpenses: v437.medicalExpenses,
    remoteAreaClass: v437.remoteAreaClass,
    dashainAllowanceAnnual: v437.dashainAllowanceAnnual,
    dressAllowanceAnnual: v437.dressAllowanceAnnual
  };
  if (!v437.isManual) {
    localStorage.setItem("staff_tax_settings_" + v437.id, JSON.stringify(v450));
  } else {
    syncManualStaffToSupabase();
  }
  closeModal();
  window.updateSalaryRowCalculation(v436);
  renderSalaryRows();
  toast("✅ Tax settings saved for " + v437.name);
};
window.openTaxBreakdownModal = function (v452) {
  const v453 = salaryState.rows.find(v460 => v460.id === v452);
  if (!v453) {
    return;
  }
  const v454 = v453.taxBreakdown;
  if (!v454) {
    toast("No tax breakdown available. Save tax settings first.");
    return;
  }
  const v455 = v461 => "Rs. " + Math.round(v461).toLocaleString();
  const v456 = v462 => "Rs. " + Number(v462 || 0).toFixed(2);
  const v457 = [v454.retirementExemption > 0 && "<tr><td style=\"padding:0.4rem 0.6rem;\">Retirement Fund (SSF/PF/CIT)</td><td style=\"padding:0.4rem 0.6rem; text-align:right; color:#dc2626;\">− " + v455(v454.retirementExemption) + "</td></tr>", v454.lifeExemption > 0 && "<tr><td style=\"padding:0.4rem 0.6rem;\">Life Insurance Premium</td><td style=\"padding:0.4rem 0.6rem; text-align:right; color:#dc2626;\">− " + v455(v454.lifeExemption) + "</td></tr>", v454.healthExemption > 0 && "<tr><td style=\"padding:0.4rem 0.6rem;\">Health Insurance Premium</td><td style=\"padding:0.4rem 0.6rem; text-align:right; color:#dc2626;\">− " + v455(v454.healthExemption) + "</td></tr>", v454.buildingExemption > 0 && "<tr><td style=\"padding:0.4rem 0.6rem;\">Building Insurance Premium</td><td style=\"padding:0.4rem 0.6rem; text-align:right; color:#dc2626;\">− " + v455(v454.buildingExemption) + "</td></tr>", v454.remoteExemption > 0 && "<tr><td style=\"padding:0.4rem 0.6rem;\">Remote Area Allowance</td><td style=\"padding:0.4rem 0.6rem; text-align:right; color:#dc2626;\">− " + v455(v454.remoteExemption) + "</td></tr>"].filter(Boolean).join("");
  const v458 = v454.slabs.map(v463 => "\n        <tr>\n            <td style=\"padding:0.4rem 0.6rem; color:var(--text-muted);\">" + v463.label + "</td>\n            <td style=\"padding:0.4rem 0.6rem; text-align:right; font-weight:600; color:#d97706;\">" + v456(v463.tax) + "</td>\n        </tr>\n    ").join("");
  const v459 = [v454.femaleRebate > 0 && "<tr><td style=\"padding:0.4rem 0.6rem;\">Female Tax Rebate (10%)</td><td style=\"padding:0.4rem 0.6rem; text-align:right; color:#16a34a;\">− " + v456(v454.femaleRebate) + "</td></tr>", v454.medicalCredit > 0 && "<tr><td style=\"padding:0.4rem 0.6rem;\">Medical Tax Credit</td><td style=\"padding:0.4rem 0.6rem; text-align:right; color:#16a34a;\">− " + v456(v454.medicalCredit) + "</td></tr>"].filter(Boolean).join("");
  openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">📊 Tax Breakdown — " + escapeHtml(v453.name) + "</p>\n        <p style=\"font-size:0.72rem; color:var(--text-muted); margin-bottom:1rem;\">IRD Nepal FY 2083/84 — Income Tax Computation</p>\n        <div style=\"max-height:65vh; overflow-y:auto;\">\n\n          <!-- Earnings & Deductions -->\n          <div style=\"background:#f8fafc; border-radius:8px; overflow:hidden; margin-bottom:0.75rem; border:1px solid #e2e8f0;\">\n            <div style=\"background:var(--primary); color:white; padding:0.5rem 0.75rem; font-size:0.78rem; font-weight:700;\">ANNUAL EARNINGS &amp; DEDUCTIONS</div>\n            <table style=\"width:100%; border-collapse:collapse; font-size:0.8rem;\">\n              <tr style=\"background:#f0f9ff;\"><td style=\"padding:0.5rem 0.6rem; font-weight:600;\">Gross Annual Earnings</td><td style=\"padding:0.5rem 0.6rem; text-align:right; font-weight:700; color:var(--primary);\">" + v455(v454.annualGross) + "</td></tr>\n              " + (v454.dashainAllowanceAnnual > 0 ? "<tr><td style=\"padding:0.3rem 0.6rem; font-size:0.75rem; color:var(--text-muted); padding-left:1.5rem;\">↳ Annual Dashain Allowance</td><td style=\"padding:0.3rem 0.6rem; text-align:right; font-size:0.75rem; color:var(--text-muted); font-weight:600;\">+ " + v455(v454.dashainAllowanceAnnual) + "</td></tr>" : "") + "\n              " + (v454.dressAllowanceAnnual > 0 ? "<tr><td style=\"padding:0.3rem 0.6rem; font-size:0.75rem; color:var(--text-muted); padding-left:1.5rem;\">↳ Annual Dress Allowance</td><td style=\"padding:0.3rem 0.6rem; text-align:right; font-size:0.75rem; color:var(--text-muted); font-weight:600;\">+ " + v455(v454.dressAllowanceAnnual) + "</td></tr>" : "") + "\n              " + (v454.nonRecurringEarnings && Math.abs(v454.nonRecurringEarnings) > 0 ? "<tr><td style=\"padding:0.3rem 0.6rem; font-size:0.75rem; color:var(--text-muted); padding-left:1.5rem;\">↳ Non-Recurring Earnings (Extra, Leave Adj)</td><td style=\"padding:0.3rem 0.6rem; text-align:right; font-size:0.75rem; color:var(--text-muted); font-weight:600;\">" + (v454.nonRecurringEarnings >= 0 ? "+ " : "− ") + v455(Math.abs(v454.nonRecurringEarnings)) + "</td></tr>" : "") + "\n              " + (v457 || "<tr><td colspan=\"2\" style=\"padding:0.4rem 0.6rem; color:var(--text-muted);\">No deductions configured</td></tr>") + "\n              <tr style=\"border-top:2px solid #e2e8f0; background:#f8fafc;\"><td style=\"padding:0.5rem 0.6rem; font-weight:700;\">Taxable Income</td><td style=\"padding:0.5rem 0.6rem; text-align:right; font-weight:700;\">" + v455(v454.taxableIncome) + "</td></tr>\n            </table>\n          </div>\n\n          <!-- Tax Slabs -->\n          <div style=\"background:#f8fafc; border-radius:8px; overflow:hidden; margin-bottom:0.75rem; border:1px solid #e2e8f0;\">\n            <div style=\"background:#d97706; color:white; padding:0.5rem 0.75rem; font-size:0.78rem; font-weight:700;\">TAX COMPUTATION (PROGRESSIVE SLABS)</div>\n            <table style=\"width:100%; border-collapse:collapse; font-size:0.8rem;\">\n              " + (v458 || "<tr><td colspan=\"2\" style=\"padding:0.4rem 0.6rem; color:var(--text-muted);\">No tax (income within exempt threshold)</td></tr>") + "\n              <tr style=\"border-top:2px solid #e2e8f0; background:#fff7ed;\"><td style=\"padding:0.5rem 0.6rem; font-weight:600;\">Gross Annual Tax</td><td style=\"padding:0.5rem 0.6rem; text-align:right; font-weight:700; color:#d97706;\">" + v456(v454.grossAnnualTax) + "</td></tr>\n            </table>\n          </div>\n\n          " + (v454.femaleRebate > 0 || v454.medicalCredit > 0 ? "\n          <!-- Tax Credits -->\n          <div style=\"background:#f8fafc; border-radius:8px; overflow:hidden; margin-bottom:0.75rem; border:1px solid #e2e8f0;\">\n            <div style=\"background:#16a34a; color:white; padding:0.5rem 0.75rem; font-size:0.78rem; font-weight:700;\">TAX CREDITS</div>\n            <table style=\"width:100%; border-collapse:collapse; font-size:0.8rem;\">\n              " + v459 + "\n            </table>\n          </div>" : "") + "\n\n          <!-- Final TDS -->\n          <div style=\"background:linear-gradient(135deg,#4f46e5,#6366f1); border-radius:8px; padding:1rem; color:white; text-align:center;\">\n            <div style=\"font-size:0.72rem; font-weight:700; opacity:0.85; text-transform:uppercase; letter-spacing:0.05em;\">Monthly TDS (Tax Deducted at Source)</div>\n            <div style=\"font-size:1.8rem; font-weight:900; margin:0.25rem 0;\">" + v456(v454.monthlyTDS) + "</div>\n            <div style=\"font-size:0.72rem; opacity:0.75;\">Annual TDS: " + v456(v454.netAnnualTax) + "</div>\n          </div>\n\n        </div>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:1rem;\" onclick=\"closeModal()\">Close</button>\n    ");
  lucide.createIcons();
};
function getRemoteAreaAnnualDeduction(v464) {
  const v465 = {
    A: 50000,  // Ka - Rs.50,000/yr
    B: 40000,  // Kha - Rs.40,000/yr
    C: 30000,  // Ga - Rs.30,000/yr
    D: 20000,  // Gha - Rs.20,000/yr
    E: 10000   // Nga - Rs.10,000/yr
  };
  return v465[(v464 || "").toUpperCase()] || 0;
}
function calculateIRDTax(v466, v467 = false, v468 = false, v469 = false, v470 = false, v471 = 0, v472 = 0, v473 = 0, v474 = 0, v475 = 0, v476 = 0, v477 = false, v478 = 0, v479 = 0, v480 = 0) {
  const v481 = (Number(v466) || 0) * 12 + (Number(v478) || 0) + (Number(v479) || 0) + (Number(v480) || 0);
  const v482 = (Number(v471) || 0) * 12;
  const v483 = v468 || v469 || v470;
  const v484 = 500000;
  const v485 = Math.min(v484, v481 / 3);
  const v486 = v483 ? Math.min(v482, v485) : 0;
  const v487 = Math.min(Number(v472) || 0, 40000);
  const v488 = Math.min(Number(v473) || 0, 20000);
  const v489 = Math.min(Number(v474) || 0, 10000);
  const v490 = Number(v475) || 0;
  const v491 = v486 + v487 + v488 + v489 + v490;
  let v492 = Math.max(0, v481 - v491);
  const v494 = v468 ? 0 : 0.01;
  let v495 = 0;
  const v496 = [];
  
  if (v492 > 0) {
    const v505 = Math.min(v492, 1000000);
    const taxAmt = v505 * v494;
    v495 += taxAmt;
    v496.push({ label: "Slab 1 (" + (v494 * 100).toFixed(0) + "% on Rs. " + Math.round(v505).toLocaleString() + ")", tax: taxAmt });
    v492 -= v505;
  }
  if (v492 > 0) {
    const v505 = Math.min(v492, 500000);
    const taxAmt = v505 * 0.1;
    v495 += taxAmt;
    v496.push({ label: "Slab 2 (10% on Rs. " + Math.round(v505).toLocaleString() + ")", tax: taxAmt });
    v492 -= v505;
  }
  if (v492 > 0) {
    const v505 = Math.min(v492, 1000000);
    const taxAmt = v505 * 0.2;
    v495 += taxAmt;
    v496.push({ label: "Slab 3 (20% on Rs. " + Math.round(v505).toLocaleString() + ")", tax: taxAmt });
    v492 -= v505;
  }
  if (v492 > 0) {
    const v505 = Math.min(v492, 1500000);
    const taxAmt = v505 * 0.27;
    v495 += taxAmt;
    v496.push({ label: "Slab 4 (27% on Rs. " + Math.round(v505).toLocaleString() + ")", tax: taxAmt });
    v492 -= v505;
  }
  if (v492 > 0) {
    const taxAmt = v492 * 0.29;
    v495 += taxAmt;
    v496.push({ label: "Slab 5 (29% on Rs. " + Math.round(v492).toLocaleString() + ")", tax: taxAmt });
  }
  
  const slabAnnualTax = v495;
  let v497 = (v467 === true || v477 === true) ? slabAnnualTax * 0.1 : 0;
  let v498 = (v467 === 'disabled' || v477 === 'disabled') ? slabAnnualTax * 0.5 : 0;
  v495 = Math.max(0, slabAnnualTax - v497 - v498);
  const v499 = Math.min(750, Math.round((Number(v476) || 0) * 0.15 * 100) / 100);
  v495 = Math.max(0, v495 - v499);
  const v501 = v495 / 12;
  
  return {
    monthlyTax: v501,
    breakdown: {
      annualGross: v481,
      dashainAllowanceAnnual: Number(v478) || 0,
      dressAllowanceAnnual: Number(v479) || 0,
      medicalExpenses: Number(v476) || 0,
      medicalCredit: v499,
      ssfWaive: v468,
      retirementDeduction: v486,
      retirementExemption: v486,
      lifeInsuranceDeduction: v487,
      lifeExemption: v487,
      healthInsuranceDeduction: v488,
      healthExemption: v488,
      buildingInsuranceDeduction: v489,
      buildingExemption: v489,
      remoteAreaExemption: v490,
      remoteExemption: v490,
      femaleRebate: v497,
      disabledRebate: v498,
      totalDeductions: v491,
      taxableIncome: Math.max(0, v481 - v491),
      grossAnnualTax: slabAnnualTax,
      netAnnualTax: v495,
      totalAnnualTax: v495,
      monthlyTDS: v501,
      slabs: v496
    }
  };
}
window.updateSalaryRowCalculation = function (v514) {
  const v515 = document.querySelector("tr[data-id=\"" + v514 + "\"]");
  if (!v515) {
    return;
  }
  const v516 = salaryState.rows.find(v523 => v523.id === v514);
  if (!v516) {
    return;
  }
  v516.post = v515.querySelector(".row-post").value;
  if (v516.isManual) {
    v516.name = v515.querySelector(".row-name").value;
  }
  v516.basic = Number(v515.querySelector(".row-basic").value) || 0;
  v516.lagani = Number(v515.querySelector(".row-lagani")?.value) || 0;
  v516.incentive = Number(v515.querySelector(".row-incentive")?.value) || 0;
  v516.principalAllowance = Number(v515.querySelector(".row-principal")?.value) || 0;
  v516.durgamBhatta = Number(v515.querySelector(".row-durgam")?.value) || 0;
  v516.dressAllowanceAnnual = Number(v515.querySelector(".row-dress")?.value) || 0;
  v516.mahangi = Number(v515.querySelector(".row-mahangi")?.value) || 0;
  v516.advance = Number(v515.querySelector(".row-advance").value) || 0;
  v516.deduction = Number(v515.querySelector(".row-deduction").value) || 0;
  v516.dashain = Number(v515.querySelector(".row-dashain").value) || 0;
  v516.extra = Number(v515.querySelector(".row-extra").value) || 0;
  v516.leaveSaveDays = Number(v515.querySelector(".row-leave-save").value) || 0;
  v516.leaveLossDays = Number(v515.querySelector(".row-leave-loss").value) || 0;
  if (!v516.isManual) {
    localStorage.setItem("staff_basic_salary_" + v516.id, v516.basic);
    localStorage.setItem("staff_mahangi_" + v516.id, v516.mahangi);
  } else {
    syncManualStaffToSupabase();
  }
  v516.leaveSaveAmount = Math.round(v516.leaveSaveDays * (v516.basic / 30) * 100) / 100;
  v516.leaveLossAmount = Math.round(v516.leaveLossDays * (v516.basic / 30) * 100) / 100;
  // ACCT-05: dressAllowanceAnnual is annual — tax-only, never added into monthly grossEarnings or GL payroll JV
  v516.grossEarnings = v516.basic + (v516.lagani||0) + (v516.incentive||0) + (v516.principalAllowance||0) + (v516.durgamBhatta||0) + v516.mahangi + v516.dashain + v516.extra + v516.leaveSaveAmount - v516.leaveLossAmount;
  v516.grossEarnings = Math.round(v516.grossEarnings * 100) / 100;
  v516.grandTotal = v516.grossEarnings - v516.advance - v516.deduction;
  v516.grandTotal = Math.round(v516.grandTotal * 100) / 100;
  if (v516.autoCalculateRetirement) {
    if (v516.ssfEnrolled) {
      v516.retirementContribution = Math.round(v516.basic * 0.11 * 100) / 100;
      v516.employerContribution = Math.round(v516.basic * 0.2 * 100) / 100;
    } else if (v516.pfEnrolled || v516.kskEnrolled) {
      v516.retirementContribution = Math.round(v516.basic * 0.1 * 100) / 100;
      v516.employerContribution = Math.round(v516.basic * 0.1 * 100) / 100;
    }
  } else if (v516.ssfEnrolled) {
    v516.employerContribution = Math.round(v516.basic * 0.2 * 100) / 100;
  } else if (v516.pfEnrolled || v516.kskEnrolled) {
    v516.employerContribution = Math.round(v516.basic * 0.1 * 100) / 100;
  } else {
    v516.employerContribution = 0;
  }
  const v517 = getRemoteAreaAnnualDeduction(v516.remoteAreaClass || "none");
  const v518 = v516.basic + (v516.lagani||0) + (v516.incentive||0) + (v516.principalAllowance||0) + (v516.durgamBhatta||0) + v516.mahangi;
  const v519 = v516.extra + v516.leaveSaveAmount - v516.leaveLossAmount;
  const v520 = v516.dashain > 0 ? v516.dashain : v516.dashainAllowanceAnnual !== undefined ? v516.dashainAllowanceAnnual : v516.basic;
  const v521 = v516.dressAllowanceAnnual || 0;
  // FY 2083/84: isMarried always false (unified 10L), kskEnrolled = pfEnrolled for tax
  const v522 = calculateIRDTax(v518, false, v516.ssfEnrolled, v516.citEnrolled, (v516.pfEnrolled||v516.kskEnrolled||false), v516.retirementContribution || 0, v516.lifeInsurance || 0, v516.healthInsurance || 0, v516.buildingInsurance || 0, v517, v516.medicalExpenses || 0, v516.isFemale || false, v520, v521, v519);
  v516.tax = Math.round(v522.monthlyTax * 100) / 100;
  v516.taxBreakdown = v522.breakdown;
  v516.netAmount = Math.round((v516.grandTotal - v516.tax - (v516.retirementContribution || 0)) * 100) / 100;
  v515.querySelector(".row-leavesave-amt").textContent = "Rs. " + v516.leaveSaveAmount.toFixed(2);
  v515.querySelector(".row-leaveloss-amt").textContent = "Rs. " + v516.leaveLossAmount.toFixed(2);
  v515.querySelector(".row-gross").textContent = "Rs. " + v516.grossEarnings.toFixed(2);
  v515.querySelector(".row-grand").textContent = "Rs. " + v516.grandTotal.toFixed(2);
  v515.querySelector(".row-tax").textContent = "Rs. " + v516.tax.toFixed(2);
  v515.querySelector(".row-retirement").textContent = "Rs. " + (v516.retirementContribution || 0).toFixed(2);
  v515.querySelector(".row-net").textContent = "Rs. " + v516.netAmount.toFixed(2);
  updateSalaryTotals();
};
function updateSalaryTotals() {
  let v524 = 0;
  let v525 = 0;
  let v526 = 0;
  let v527 = 0;
  let v528 = 0;
  let v529 = 0;
  let v530 = 0;
  let v531 = 0;
  let v532 = 0;
  let v533 = 0;
  let v534 = 0;
  let v535 = 0;
  let v536 = 0;
  let totLagani = 0;
  let totIncentive = 0;
  let totPrincipal = 0;
  let totDurgam = 0;
  let totDress = 0;
  salaryState.rows.forEach(v538 => {
    v524 += v538.basic || 0;
    totLagani += v538.lagani || 0;
    totIncentive += v538.incentive || 0;
    totPrincipal += v538.principalAllowance || 0;
    totDurgam += v538.durgamBhatta || 0;
    totDress += v538.dressAllowanceAnnual || 0;
    v525 += v538.mahangi || 0;
    v526 += v538.advance || 0;
    v527 += v538.deduction || 0;
    v528 += v538.dashain || 0;
    v529 += v538.extra || 0;
    v530 += v538.leaveSaveAmount || 0;
    v531 += v538.leaveLossAmount || 0;
    v532 += v538.grossEarnings || 0;
    v533 += v538.grandTotal || 0;
    v534 += v538.tax || 0;
    v535 += v538.retirementContribution || 0;
    v536 += v538.netAmount || 0;
  });
  const v537 = v539 => "Rs. " + v539.toFixed(2);
  const setElem = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setElem("salary-total-basic", v537(v524));
  setElem("salary-total-lagani", v537(totLagani));
  setElem("salary-total-incentive", v537(totIncentive));
  setElem("salary-total-principal", v537(totPrincipal));
  setElem("salary-total-durgam", v537(totDurgam));
  setElem("salary-total-dress", v537(totDress));
  setElem("salary-total-mahangi", v537(v525));
  setElem("salary-total-advance", v537(v526));
  setElem("salary-total-deduction", v537(v527));
  setElem("salary-total-dashain", v537(v528));
  setElem("salary-total-extra", v537(v529));
  setElem("salary-total-leavesave", v537(v530));
  setElem("salary-total-leaveloss", v537(v531));
  setElem("salary-total-taxable", v537(v532));
  setElem("salary-total-gross", v537(v532));
  setElem("salary-total-grand", v537(v533));
  setElem("salary-total-tax", v537(v534));
  setElem("salary-total-retirement", v537(v535));
  setElem("salary-total-net", v537(v536));
}
window.addManualSalaryRow = function () {
  openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">➕ Add Staff / Teacher</p>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Full Name <span style=\"color:#ef4444;\">*</span></label>\n            <input type=\"text\" id=\"new-staff-name\" class=\"form-input\" placeholder=\"e.g. Ram Bahadur Shrestha\" autofocus autocomplete=\"off\">\n        </div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Post / Designation</label>\n            <select id=\"new-staff-post\" class=\"form-input\">\n                <option value=\"Teacher\">Teacher</option>\n                <option value=\"Principal\">Principal</option>\n                <option value=\"Assistant Teacher\">Assistant Teacher</option>\n                <option value=\"Accountant\">Accountant</option>\n                <option value=\"Support Staff\">Support Staff</option>\n                <option value=\"Helper\">Helper</option>\n            </select>\n        </div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Basic Salary (Rs.) <span style=\"color:#ef4444;\">*</span></label>\n            <input type=\"number\" id=\"new-staff-salary\" class=\"form-input\" placeholder=\"e.g. 15000\" min=\"1000\" step=\"500\" value=\"15000\">\n        </div>\n        <div style=\"background:#f0f9ff; border:1px solid #bae6fd; border-radius:0.5rem; padding:0.75rem; margin-bottom:1rem; font-size:0.78rem; color:#0369a1;\">\n            <strong>💡 IRD Tax Auto-Calculated:</strong> Tax will be calculated automatically based on Nepal IRD income tax brackets.\n        </div>\n        <button class=\"btn btn-primary btn-block\" onclick=\"window._confirmAddStaff()\">\n            <i data-lucide=\"user-plus\" style=\"width:16px; height:16px;\"></i> Add to Salary Sheet\n        </button>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:0.5rem\" onclick=\"closeModal()\">Cancel</button>\n    ");
  lucide.createIcons();
  setTimeout(() => document.getElementById("new-staff-name")?.focus(), 100);
};
window._confirmAddStaff = function () {
  const v540 = (document.getElementById("new-staff-name")?.value || "").trim();
  const v541 = document.getElementById("new-staff-post")?.value || "Teacher";
  const v542 = Number(document.getElementById("new-staff-salary")?.value || 0);
  if (!v540) {
    toast("⚠️ Please enter the staff name.");
    document.getElementById("new-staff-name")?.focus();
    return;
  }
  if (!v542 || v542 < 100) {
    toast("⚠️ Please enter a valid basic salary (min Rs. 100).");
    document.getElementById("new-staff-salary")?.focus();
    return;
  }
  const v543 = calculateIRDTax(v542, false, false, false, false, 0, 0, 0, 0, 0, 0, false, v542, 0, 0);
  const v544 = Math.round(v543.monthlyTax * 100) / 100;
  const v545 = v542;
  const v546 = Math.round((v545 - v544) * 100) / 100;
  const v547 = "manual-" + Date.now() + "-" + Math.random().toString(36).substr(2, 6);
  salaryState.rows.push({
    id: v547,
    post: v541,
    name: v540,
    basic: v542,
    mahangi: 0,
    advance: 0,
    deduction: 0,
    dashain: 0,
    extra: 0,
    leaveSaveDays: 0,
    leaveLossDays: 0,
    leaveSaveAmount: 0,
    leaveLossAmount: 0,
    grossEarnings: v545,
    grandTotal: v545,
    isMarried: false,
    isFemale: false,
    teacherType: "private",
    pan: "",
    lagani: 0,
    incentive: 0,
    principalAllowance: 0,
    durgamBhatta: 0,
    kskEnrolled: false,
    ssfEnrolled: false,
    pfEnrolled: false,
    citEnrolled: false,
    autoCalculateRetirement: false,
    retirementContribution: 0,
    employerContribution: 0,
    lifeInsurance: 0,
    healthInsurance: 0,
    buildingInsurance: 0,
    remoteAreaClass: "none",
    medicalExpenses: 0,
    dashainAllowanceAnnual: v542,
    dressAllowanceAnnual: 0,
    tax: v544,
    taxBreakdown: v543.breakdown,
    netAmount: v546,
    isManual: true
  });
  syncManualStaffToSupabase();
  closeModal();
  renderSalaryRows();
  toast("✅ " + v540 + " added to salary sheet!");
};
window.deleteSalaryRow = function (v548) {
  const v549 = salaryState.rows.find(v552 => v552.id === v548);
  if (!v549) {
    return;
  }
  const v550 = v549.isManual;
  const v551 = v549.name || "this staff member";
  openModal("\n        <div class=\"modal-handle\"></div>\n        <div style=\"text-align:center; padding:0.5rem 0 1rem;\">\n            <div style=\"width:56px; height:56px; background:#fee2e2; border-radius:50%; display:flex; align-items:center; justify-content:center; margin:0 auto 1rem;\">\n                <i data-lucide=\"trash-2\" style=\"width:24px; height:24px; color:#ef4444;\"></i>\n            </div>\n            <h3 style=\"margin-bottom:0.5rem; color:#1e293b;\">Remove " + escapeHtml(v551) + "?</h3>\n            <p style=\"font-size:0.8rem; color:#64748b; margin-bottom:1.5rem;\">\n                " + (v550 ? "This will permanently remove this staff member from the salary sheet and local storage." : "This will remove this teacher from the current salary sheet only. They can be reloaded next time.") + "\n            </p>\n        </div>\n        <button class=\"btn btn-danger btn-block\" onclick=\"window._confirmDeleteRow('" + v548 + "')\">\n            <i data-lucide=\"trash-2\" style=\"width:16px; height:16px;\"></i> Yes, Remove\n        </button>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:0.5rem\" onclick=\"closeModal()\">Cancel</button>\n    ");
  lucide.createIcons();
};
window._confirmDeleteRow = function (v553) {
  salaryState.rows = salaryState.rows.filter(v554 => v554.id !== v553);
  syncManualStaffToSupabase();
  closeModal();
  renderSalaryRows();
  toast("Staff member removed from salary sheet.");
};
window.saveSalaryVoucher = async function () {
  if (_finOpLocks.has("saveSalaryVoucher")) return;
  if (!salaryState.rows || salaryState.rows.length === 0) {
    toast("No salary records to record.");
    return;
  }
  const v555 = salaryState.rows.reduce((v558, v559) => v558 + v559.netAmount, 0);
  const v556 = "[Salary Voucher: " + salaryState.year + " " + salaryState.month + "]";
  const v557 = v556 + " JSON:" + JSON.stringify({
    rows: salaryState.rows
  });
  _finOpLocks.add("saveSalaryVoucher");
  try {
    toast("Saving salary distribution voucher...");
    const v560 = window.currentUserProfile?.id;
    const v561 = allExpenditures.find(v563 => v563.category === "Salary" && v563.status !== "voided" && v563.description && v563.description.startsWith(v556));
    let v562;
    if (v561) {
      v562 = await v1.from("expenditures").update({
        amount: v555,
        description: v557,
        paid_to: "Staff Payroll (" + salaryState.rows.length + " members)",
        recorded_by: v560
      }).eq("id", v561.id);
    } else {
      v562 = await v1.from("expenditures").insert({
        category: "Salary",
        amount: v555,
        date: new Date().toISOString(),
        description: v557,
        paid_to: "Staff Payroll (" + salaryState.rows.length + " members)",
        recorded_by: v560
      });
    }
    if (v562.error) {
      throw v562.error;
    }

    // Auto-generate balanced double-entry Journal Voucher
    try {
      let totalGross = 0;
      let totalTax = 0;
      let totalRetirement = 0;
      let totalEmployerContrib = 0;
      let totalAdvanceDed = 0;
      let totalNet = 0;
      salaryState.rows.forEach(r => {
        totalGross += parseFloat(r.grossEarnings || r.grossAmount || 0);
        totalTax += parseFloat(r.tax || r.salaryTax || 0);
        totalRetirement += parseFloat(r.retirementContribution || r.retirementAmount || 0);
        totalEmployerContrib += parseFloat(r.employerContribution || 0);
        totalAdvanceDed += parseFloat(r.advance || 0) + parseFloat(r.deduction || 0);
        totalNet += parseFloat(r.netAmount || 0);
      });
      totalGross = Math.round(totalGross * 100) / 100;
      totalTax = Math.round(totalTax * 100) / 100;
      totalRetirement = Math.round(totalRetirement * 100) / 100;
      totalEmployerContrib = Math.round(totalEmployerContrib * 100) / 100;
      totalAdvanceDed = Math.round(totalAdvanceDed * 100) / 100;
      totalNet = Math.round(totalNet * 100) / 100;

      const salaryAccount = allAccounts.find(acc => acc.code === '5010');
      const empSsfExpAccount = allAccounts.find(acc => acc.code === '5020') || salaryAccount;
      const tdsAccount = allAccounts.find(acc => acc.code === '2010') || allAccounts.find(acc => acc.code === '2000');
      const bankAccount = allAccounts.find(acc => acc.code === '1020') || allAccounts.find(acc => acc.code === '1010');
      const reserveAccount = allAccounts.find(acc => acc.code === '2020') || allAccounts.find(acc => acc.code === '2000');

      if (salaryAccount && bankAccount && totalGross > 0) {
        const currentAdDate = new Date().toISOString().split("T")[0];
        const currentBsDate = (window.NepaliFunctions ? window.NepaliFunctions.AD2BS(currentAdDate, "YYYY-MM-DD", "YYYY-MM-DD") : getLocalToday());
        const matchedFy = resolveFiscalYearForAd(currentAdDate);
        const creditLines = [];
        let creditSum = 0;
        if (totalTax > 0 && tdsAccount) {
          creditLines.push({ account_id: tdsAccount.id, debit_amount: 0, credit_amount: totalTax, remarks: "Monthly TDS" });
          creditSum += totalTax;
        }
        const combinedReserveAndDed = Math.round((totalRetirement + totalAdvanceDed) * 100) / 100;
        if (combinedReserveAndDed > 0 && reserveAccount) {
          creditLines.push({ account_id: reserveAccount.id, debit_amount: 0, credit_amount: combinedReserveAndDed, remarks: "PF/SSF & Advance/Other Ded" });
          creditSum += combinedReserveAndDed;
        }
        const netCredit = Math.round((totalGross - creditSum) * 100) / 100;
        if (netCredit > 0) {
          creditLines.push({ account_id: bankAccount.id, debit_amount: 0, credit_amount: netCredit, remarks: "Net Salary Payable/Paid" });
        }
        const extraEmployerLines = (totalEmployerContrib > 0 && empSsfExpAccount && reserveAccount) ? [
          { account_id: empSsfExpAccount.id, debit_amount: totalEmployerContrib, credit_amount: 0, remarks: "Employer SSF/EPF Contribution Expense" },
          { account_id: reserveAccount.id, debit_amount: 0, credit_amount: totalEmployerContrib, remarks: "Employer SSF/EPF Payable (20%/10%)" }
        ] : [];
        if (creditLines.length > 0) {
          if (AcctEngine.ledgerReady() && typeof AcctEngine.postVoucher === "function") {
            const payrollNarration = "Staff Payroll Voucher for " + salaryState.month + " " + salaryState.year;
            try {
              const { data: priorVouchers } = await v1.from("vouchers")
                .select("id, is_cancelled")
                .eq("source_type", "salary_voucher")
                .eq("narration", payrollNarration)
                .eq("is_cancelled", false);
              if (Array.isArray(priorVouchers) && typeof AcctEngine.reverseVoucher === "function") {
                for (const pv of priorVouchers) {
                  await AcctEngine.reverseVoucher(pv.id, "Superseded by updated payroll voucher (" + payrollNarration + ")");
                }
              }
            } catch (revErr) {
              console.warn("Prior payroll JV reversal warning:", revErr);
            }
            const rpcItems = [{ account_id: salaryAccount.id, debit: totalGross, credit: 0, remarks: "Gross Staff Salary" }]
              .concat(creditLines.map(cl => ({ account_id: cl.account_id, debit: 0, credit: cl.credit_amount, remarks: cl.remarks })))
              .concat(extraEmployerLines.map(el => ({ account_id: el.account_id, debit: el.debit_amount, credit: el.credit_amount, remarks: el.remarks })));
            await AcctEngine.postVoucher({
              type: "JOURNAL",
              dateAd: currentAdDate,
              dateBs: typeof currentBsDate === "string" ? currentBsDate : getLocalToday(),
              narration: payrollNarration,
              items: rpcItems,
              sourceType: "salary_voucher"
            });
          } else {
            throw new Error("Accounting ledger RPC is not ready — GL payroll JV skipped safely (no unsafe direct insert).");
          }
        }
      }
    } catch (vErr) {
      console.warn("Could not auto-post salary journal voucher:", vErr);
    }

    toast("✅ Staff payroll recorded successfully for " + salaryState.month + " " + salaryState.year + "!");
    await loadInitialData();
  } catch (v564) {
    console.error("Save error:", v564);
    toast("Failed to save payroll voucher: " + v564.message);
  } finally {
    _finOpLocks.delete("saveSalaryVoucher");
  }
};
window.exportSalaryToExcel = function () {
  toast("Generating Excel salary distribution sheet...");
  const v565 = salaryState.rows.map((v570, v571) => ({
    "S.N.": v571 + 1,
    Post: v570.post,
    Name: v570.name,
    "Basic Salary": v570.basic,
    "Mahangi Bhatta": v570.mahangi || 0,
    "Advance (-)": v570.advance,
    "Other Deduction (-)": v570.deduction,
    "Dashain Allowance": v570.dashain,
    "Extra Class": v570.extra,
    "Leave Save (+)": v570.leaveSaveAmount,
    "Leave Loss (-)": v570.leaveLossAmount,
    "Taxable Gross": v570.grossEarnings,
    "Grand Total": v570.grandTotal,
    "TDS / Income Tax (-)": v570.tax,
    "Emp. PF/SSF/CIT (-)": v570.retirementContribution || 0,
    "Net Payable": v570.netAmount
  }));
  const v566 = v572 => salaryState.rows.reduce((v573, v574) => v573 + (v574[v572] || 0), 0);
  const v567 = {
    "S.N.": "Total",
    Post: "",
    Name: "",
    "Basic Salary": v566("basic"),
    "Mahangi Bhatta": v566("mahangi"),
    "Advance (-)": v566("advance"),
    "Other Deduction (-)": v566("deduction"),
    "Dashain Allowance": v566("dashain"),
    "Extra Class": v566("extra"),
    "Leave Save (+)": v566("leaveSaveAmount"),
    "Leave Loss (-)": v566("leaveLossAmount"),
    "Taxable Gross": v566("grossEarnings"),
    "Grand Total": v566("grandTotal"),
    "TDS / Income Tax (-)": v566("tax"),
    "Emp. PF/SSF/CIT (-)": v566("retirementContribution"),
    "Net Payable": v566("netAmount")
  };
  v565.push(v567);
  const v568 = XLSX.utils.json_to_sheet(v565);
  const v569 = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(v569, v568, "Salary Distribution");
  v568["!cols"] = [{
    wch: 5
  }, {
    wch: 14
  }, {
    wch: 26
  }, {
    wch: 12
  }, {
    wch: 12
  }, {
    wch: 12
  }, {
    wch: 14
  }, {
    wch: 14
  }, {
    wch: 12
  }, {
    wch: 12
  }, {
    wch: 12
  }, {
    wch: 14
  }, {
    wch: 14
  }, {
    wch: 18
  }, {
    wch: 18
  }, {
    wch: 14
  }];
  XLSX.writeFile(v569, "Salary_Distribution_Voucher_" + salaryState.month + "_" + salaryState.year + ".xlsx");
};
window.printSalaryVoucher = function () {
  const v575 = "Salary Distribution Voucher For The Month Of " + salaryState.month + " " + salaryState.year;
  const v576 = salaryState.rows.map((v589, v590) => "\n        <tr style=\"border-bottom: 1px solid #e2e8f0; font-size:0.7rem;\">\n            <td style=\"padding: 6px; text-align: center; border: 1px solid #cbd5e1;\">" + (v590 + 1) + "</td>\n            <td style=\"padding: 6px; border: 1px solid #cbd5e1;\">" + escapeHtml(v589.post) + "</td>\n            <td style=\"padding: 6px; border: 1px solid #cbd5e1; font-weight: 500;\">" + escapeHtml(v589.name) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v589.basic.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + (v589.mahangi || 0).toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v589.advance.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v589.deduction.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v589.dashain.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v589.extra.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v589.leaveSaveAmount.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v589.leaveLossAmount.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1; font-weight:bold; color:var(--primary);\">" + v589.grossEarnings.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1; font-weight:bold;\">" + v589.grandTotal.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1; color:#ef4444;\">" + v589.tax.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1; font-weight:bold; background:#f0f9ff; color:#0369a1;\">" + v589.netAmount.toFixed(2) + "</td>\n        </tr>\n    ").join("");
  let v577 = 0;
  let v578 = 0;
  let v579 = 0;
  let v580 = 0;
  let v581 = 0;
  let v582 = 0;
  let v583 = 0;
  let v584 = 0;
  let v585 = 0;
  let v586 = 0;
  let v587 = 0;
  let v588 = 0;
  salaryState.rows.forEach(v591 => {
    v577 += v591.basic || 0;
    v578 += v591.mahangi || 0;
    v579 += v591.advance || 0;
    v580 += v591.deduction || 0;
    v581 += v591.dashain || 0;
    v582 += v591.extra || 0;
    v583 += v591.leaveSaveAmount || 0;
    v584 += v591.leaveLossAmount || 0;
    v585 += v591.grossEarnings || 0;
    v586 += v591.grandTotal || 0;
    v587 += v591.tax || 0;
    v588 += v591.netAmount || 0;
  });
  window._pendingSalaryPrintArgs = [v575, v576, v577, v578, v579, v580, v581, v582, v583, v584, v585, v586, v587, v588];
  openModal("\n        <div class=\"modal-handle\"></div>\n        <div style=\"text-align:center; margin-bottom:1rem;\">\n            <h2 style=\"color:var(--primary); margin:0; font-size:1.15rem;\">Salary Voucher Print Preview</h2>\n            <p style=\"font-size:0.75rem; color:var(--text-muted);\">Review details before printing</p>\n        </div>\n        \n        <div style=\"max-height: 50vh; overflow-x: auto; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 0.75rem; padding: 1rem; background: white; margin-bottom: 1.25rem; box-shadow: inset 0 2px 4px rgba(0,0,0,0.02);\">\n            <div style=\"min-width: 950px; font-family:'Inter', sans-serif;\">\n                <!-- Header -->\n                <div style=\"text-align: center; margin-bottom: 1rem; border-bottom: 2px solid #000; padding-bottom: 0.5rem;\">\n                    <h3 style=\"margin: 0; color: #000; font-size: 1.2rem; font-weight:800;\"><span class=\"school-name-text\">Holy Garden English Secondary School</span></h3>\n                    <p style=\"margin: 2px 0; font-size: 0.7rem; color: #444;\">Byasi, Bhaktapur-2 | Tel: 016616748</p>\n                    <h4 style=\"margin: 4px 0 0 0; font-size: 0.9rem; text-transform: uppercase; font-weight:700;\">" + v575 + "</h4>\n                </div>\n                \n                <!-- Table -->\n                <table style=\"width: 100%; border-collapse: collapse; font-size: 0.65rem; border: 1px solid #cbd5e1;\">\n                    <thead>\n                        <tr style=\"background: #f8fafc; border-bottom: 1px solid #cbd5e1; font-weight:700;\">\n                            <th style=\"padding: 6px; text-align: center; border: 1px solid #cbd5e1;\">S.N.</th>\n                            <th style=\"padding: 6px; text-align: left; border: 1px solid #cbd5e1;\">Post</th>\n                            <th style=\"padding: 6px; text-align: left; border: 1px solid #cbd5e1;\">Name</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Basic</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Mahangi</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Advance</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Deduction</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Dashain</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Extra</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Leave (+)</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Leave (-)</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1; color:var(--primary);\">Gross</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Grand</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Tax</th>\n                            <th style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Net</th>\n                        </tr>\n                    </thead>\n                    <tbody>\n                        " + v576 + "\n                    </tbody>\n                    <tfoot style=\"font-weight:bold; background:#f8fafc;\">\n                        <tr style=\"border-top: 1px solid #cbd5e1;\">\n                            <td colspan=\"3\" style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">Total:</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v577.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v578.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v579.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v580.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v581.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v582.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v583.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v584.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1; color:var(--primary);\">" + v585.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v586.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1;\">" + v587.toFixed(2) + "</td>\n                            <td style=\"padding: 6px; text-align: right; border: 1px solid #cbd5e1; color:#0369a1;\">" + v588.toFixed(2) + "</td>\n                        </tr>\n                    </tfoot>\n                </table>\n            </div>\n        </div>\n\n        <div style=\"display:flex; gap:0.5rem;\">\n            <button class=\"btn btn-primary\" style=\"flex:1\" onclick=\"window.triggerSalaryPrint(...(window._pendingSalaryPrintArgs || []))\">\n                <i data-lucide=\"printer\" style=\"width:16px; height:16px; margin-right:6px;\"></i> Print Voucher\n            </button>\n            <button class=\"btn btn-ghost\" style=\"flex:1; border:1px solid #e2e8f0;\" onclick=\"closeModal()\">Cancel</button>\n        </div>\n    ");
  lucide.createIcons();
};
window.triggerSalaryPrint = function (v592, v593, v594, v595, v596, v597, v598, v599, v600, v601, v602, v603, v604, v605) {
  const v606 = document.getElementById("print-salary-title");
  if (v606) {
    v606.textContent = v592;
  }
  const v607 = document.getElementById("print-salary-rows");
  if (!v607) {
    return;
  }
  v607.innerHTML = salaryState.rows.map((v608, v609) => "\n        <tr style=\"border-bottom: 1px solid #000;\">\n            <td style=\"padding: 6px; text-align: center; border: 1px solid #000;\">" + (v609 + 1) + "</td>\n            <td style=\"padding: 6px; border: 1px solid #000;\">" + escapeHtml(v608.post) + "</td>\n            <td style=\"padding: 6px; border: 1px solid #000; font-weight: 500;\">" + escapeHtml(v608.name) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000;\">" + v608.basic.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000;\">" + (v608.mahangi || 0).toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000;\">" + v608.advance.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000;\">" + v608.deduction.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000;\">" + v608.dashain.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000;\">" + v608.extra.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000;\">" + v608.leaveSaveAmount.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000;\">" + v608.leaveLossAmount.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000; font-weight:bold; color:var(--primary);\">" + v608.grossEarnings.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000; font-weight:bold;\">" + v608.grandTotal.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000; color:#ef4444;\">" + v608.tax.toFixed(2) + "</td>\n            <td style=\"padding: 6px; text-align: right; border: 1px solid #000; font-weight:bold; background:#f8fafc;\">" + v608.netAmount.toFixed(2) + "</td>\n        </tr>\n    ").join("");
  document.getElementById("print-salary-total-basic").textContent = v594.toFixed(2);
  if (document.getElementById("print-salary-total-mahangi")) {
    document.getElementById("print-salary-total-mahangi").textContent = v595.toFixed(2);
  }
  document.getElementById("print-salary-total-advance").textContent = v596.toFixed(2);
  document.getElementById("print-salary-total-deduction").textContent = v597.toFixed(2);
  document.getElementById("print-salary-total-dashain").textContent = v598.toFixed(2);
  document.getElementById("print-salary-total-extra").textContent = v599.toFixed(2);
  document.getElementById("print-salary-total-leavesave").textContent = v600.toFixed(2);
  document.getElementById("print-salary-total-leaveloss").textContent = v601.toFixed(2);
  document.getElementById("print-salary-total-gross").textContent = v602.toFixed(2);
  document.getElementById("print-salary-total-grand").textContent = v603.toFixed(2);
  document.getElementById("print-salary-total-tax").textContent = v604.toFixed(2);
  document.getElementById("print-salary-total-net").textContent = v605.toFixed(2);
  document.getElementById("receipt-print-template").style.display = "none";
  document.getElementById("statement-print-template").style.display = "none";
  document.getElementById("salary-print-template").style.display = "block";
  window.print();
};
window.moveSalaryRowUp = function (v610) {
  if (v610 <= 0 || !salaryState.rows || v610 >= salaryState.rows.length) {
    return;
  }
  const v611 = salaryState.rows[v610];
  salaryState.rows[v610] = salaryState.rows[v610 - 1];
  salaryState.rows[v610 - 1] = v611;
  renderSalaryRows();
};
window.moveSalaryRowDown = function (v612) {
  if (!salaryState.rows || v612 < 0 || v612 >= salaryState.rows.length - 1) {
    return;
  }
  const v613 = salaryState.rows[v612];
  salaryState.rows[v612] = salaryState.rows[v612 + 1];
  salaryState.rows[v612 + 1] = v613;
  renderSalaryRows();
};
if (typeof document !== "undefined") {
  document.addEventListener("keydown", function (v614) {
    const v615 = document.activeElement;
    if (!v615 || !v615.closest("#salary-table") || v615.tagName !== "INPUT") {
      return;
    }
    const v616 = v615;
    const v617 = v616.closest("tr");
    if (!v617) {
      return;
    }
    const v618 = [".row-post", ".row-name", ".row-basic", ".row-advance", ".row-deduction", ".row-dashain", ".row-extra", ".row-leave-save", ".row-leave-loss"];
    let v619 = null;
    for (const v622 of v618) {
      if (v616.classList.contains(v622.substring(1))) {
        v619 = v622;
        break;
      }
    }
    if (!v619) {
      return;
    }
    const v620 = Array.from(v617.parentNode.children);
    const v621 = v620.indexOf(v617);
    if (v614.key === "ArrowDown" || v614.key === "Enter") {
      if (v621 < v620.length - 2) {
        const v623 = v620[v621 + 1];
        const v624 = v623.querySelector(v619);
        if (v624) {
          v614.preventDefault();
          v624.focus();
          v624.select();
        }
      }
    } else if (v614.key === "ArrowUp") {
      if (v621 > 0) {
        const v625 = v620[v621 - 1];
        const v626 = v625.querySelector(v619);
        if (v626) {
          v614.preventDefault();
          v626.focus();
          v626.select();
        }
      }
    } else if (v614.key === "ArrowRight") {
      const v627 = v618.indexOf(v619);
      if (v627 < v618.length - 1) {
        for (let v628 = v627 + 1; v628 < v618.length; v628++) {
          const v629 = v617.querySelector(v618[v628]);
          if (v629) {
            v614.preventDefault();
            v629.focus();
            v629.select();
            break;
          }
        }
      }
    } else if (v614.key === "ArrowLeft") {
      const v630 = v618.indexOf(v619);
      if (v630 > 0) {
        for (let v631 = v630 - 1; v631 >= 0; v631--) {
          const v632 = v617.querySelector(v618[v631]);
          if (v632) {
            v614.preventDefault();
            v632.focus();
            v632.select();
            break;
          }
        }
      }
    }
  });
}

// =============================================================================
// SECTION C: ACCOUNTING & FINANCIAL MANAGEMENT SYSTEM LOGIC
// =============================================================================

// Live search / filter for Chart of Accounts
window.filterCoA = function(query) {
    const treeDiv = document.getElementById('coa-tree');
    if (!treeDiv || !query) {
        renderCoA();
        return;
    }
    const q = query.trim().toLowerCase();
    if (!q) { renderCoA(); return; }
    
    const typeColors = {
        'ASSET': { bg: '#eff6ff', border: '#3b82f6', badge: '#1d4ed8', text: 'Asset' },
        'LIABILITY': { bg: '#fef3c7', border: '#f59e0b', badge: '#92400e', text: 'Liability' },
        'EQUITY': { bg: '#f0fdf4', border: '#10b981', badge: '#065f46', text: 'Equity' },
        'INCOME': { bg: '#f0fdf4', border: '#22c55e', badge: '#14532d', text: 'Income' },
        'EXPENSE': { bg: '#fef2f2', border: '#ef4444', badge: '#991b1b', text: 'Expense' }
    };
    
    const matched = allAccounts.filter(acc =>
        acc.code.toLowerCase().includes(q) ||
        acc.name_en.toLowerCase().includes(q) ||
        (acc.name_np && acc.name_np.toLowerCase().includes(q)) ||
        (acc.fcgo_code && acc.fcgo_code.toLowerCase().includes(q))
    );
    
    if (matched.length === 0) {
        treeDiv.innerHTML = '<div style="text-align:center; padding:1.5rem; color:var(--text-muted);">No accounts match "' + escapeHtml(query) + '"</div>';
        return;
    }
    
    let html = '<div style="margin-bottom:0.5rem; font-size:0.7rem; color:var(--text-muted);">' + matched.length + ' account(s) found</div>';
    matched.forEach(acc => {
        const tc = typeColors[acc.account_type] || { bg: '#f8fafc', border: '#94a3b8', badge: '#334155', text: acc.account_type };
        const nameNp = acc.name_np ? '<span style="color:#64748b; font-size:0.8em;"> | ' + acc.name_np + '</span>' : '';
        const fcgo = acc.fcgo_code ? '<span style="color:#94a3b8; font-size:0.7em; margin-left:4px;">[FCGO: ' + acc.fcgo_code + ']</span>' : '';
        html += '<div style="margin:3px 0; background:' + tc.bg + '; border-left:3px solid ' + tc.border + '; border-radius:6px; padding:6px 10px; display:flex; justify-content:space-between; align-items:center;">' +
            '<span><strong style="font-family:monospace; color:' + tc.badge + '">' + acc.code + '</strong> — ' + escapeHtml(acc.name_en) + nameNp + fcgo + '</span>' +
            '<span style="background:' + tc.badge + '; color:white; font-size:0.65rem; padding:1px 7px; border-radius:10px;">' + tc.text + '</span>' +
            '</div>';
    });
    treeDiv.innerHTML = html;
};

window.switchAccountingSubTab = function(subTab) {
    currentAccountingSubTab = subTab;
    document.querySelectorAll(".accounting-tab-btn").forEach(btn => {
        btn.classList.toggle("active", btn.getAttribute("onclick").includes(subTab));
    });
    document.querySelectorAll(".acc-sub-content").forEach(el => {
        el.style.display = el.id === "acc-sub-" + subTab ? "block" : "none";
    });
    
    if (subTab === 'reports') {
        setTimeout(() => {
            const startInp = document.getElementById("report-start-date-bs");
            const endInp = document.getElementById("report-end-date-bs");
            
            if (window.NepaliFunctions?.BS?.GetCurrentDate && window.NepaliFunctions?.ConvertToDateFormat) {
                const currentDate = window.NepaliFunctions.BS.GetCurrentDate();
                const currentDateStr = window.NepaliFunctions.ConvertToDateFormat(currentDate, "YYYY-MM-DD");
                
                let fiscalYearStartStr = "";
                if (currentDate.month >= 4) {
                    fiscalYearStartStr = currentDate.year + "-04-01";
                } else {
                    fiscalYearStartStr = (currentDate.year - 1) + "-04-01";
                }
                
                if (startInp) {
                    startInp.value = fiscalYearStartStr;
                }
                if (endInp) {
                    endInp.value = currentDateStr;
                }
            }
            
            if (startInp && typeof startInp.nepaliDatePicker === "function" && !startInp.classList.contains("ndp-attached")) {
                startInp.nepaliDatePicker({ ndpYear: true, ndpMonth: true, ndpYearCount: 10 });
                startInp.classList.add("ndp-attached");
            }
            if (endInp && typeof endInp.nepaliDatePicker === "function" && !endInp.classList.contains("ndp-attached")) {
                endInp.nepaliDatePicker({ ndpYear: true, ndpMonth: true, ndpYearCount: 10 });
                endInp.classList.add("ndp-attached");
            }
        }, 100);
    }
    
    renderAccountingTab();
};

function renderAccountingTab() {
    window.populateFiscalYearSelectors();
    if (currentAccountingSubTab === "coa") {
        renderCoA();
    } else if (currentAccountingSubTab === "vouchers") {
        renderVouchersList();
    } else if (currentAccountingSubTab === "invoices") {
        renderInvoicesList();
    } else if (currentAccountingSubTab === "settings") {
        renderTdsSettings();
    } else if (currentAccountingSubTab === "sql") {
        renderSqlEditor();
    } else if (currentAccountingSubTab === "reports") {
        const startInp = document.getElementById("report-start-date-bs");
        const endInp = document.getElementById("report-end-date-bs");
        if (startInp && !startInp.value && allFiscalYears && allFiscalYears.length > 0) {
            const activeFy = allFiscalYears.find(f => !f.is_closed) || allFiscalYears[0];
            if (activeFy) {
                startInp.value = toBsDateStr(activeFy.start_date_ad);
                if (endInp) endInp.value = toBsDateStr(activeFy.end_date_ad);
            }
        }
    }
    lucide.createIcons();
}

function renderCoA() {
    const treeDiv = document.getElementById("coa-tree");
    if (!treeDiv) return;
    
    if (window.dbErrors["accounts"]) {
        const migrationSQL = `-- Run this in your Supabase SQL Editor (Dashboard > SQL Editor)
-- ============================================================
-- STEP 1: Create ENUM types
DO $$ BEGIN
  CREATE TYPE account_type_enum AS ENUM ('ASSET','LIABILITY','EQUITY','INCOME','EXPENSE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE voucher_type_enum AS ENUM ('RECEIPT','PAYMENT','JOURNAL','CONTRA','SALES_INVOICE','PURCHASE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- STEP 2: Create accounts table
CREATE TABLE IF NOT EXISTS public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(20) UNIQUE NOT NULL,
  name_en VARCHAR(150) NOT NULL,
  name_np VARCHAR(150),
  account_type account_type_enum NOT NULL,
  parent_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  is_group BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT TRUE,
  fcgo_code VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- STEP 3: Create fiscal_years table
CREATE TABLE IF NOT EXISTS public.fiscal_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year_bs VARCHAR(10) UNIQUE NOT NULL,
  start_date_ad DATE NOT NULL,
  end_date_ad DATE NOT NULL,
  is_closed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- STEP 4: Create vouchers table
CREATE TABLE IF NOT EXISTS public.vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fiscal_year_id UUID NOT NULL REFERENCES public.fiscal_years(id),
  voucher_number VARCHAR(50) NOT NULL,
  voucher_type voucher_type_enum NOT NULL,
  date_ad DATE NOT NULL,
  date_bs VARCHAR(10) NOT NULL,
  narration TEXT,
  is_cancelled BOOLEAN DEFAULT FALSE,
  cancelled_reason TEXT,
  created_by TEXT NOT NULL REFERENCES public.teachers(id),
  approved_by TEXT REFERENCES public.teachers(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_voucher_per_fy UNIQUE (fiscal_year_id, voucher_number)
);

-- STEP 5: Create voucher_items table
CREATE TABLE IF NOT EXISTS public.voucher_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id UUID NOT NULL REFERENCES public.vouchers(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id),
  debit_amount DECIMAL(15,2) DEFAULT 0.00,
  credit_amount DECIMAL(15,2) DEFAULT 0.00,
  tds_rate DECIMAL(5,2) DEFAULT 0.00,
  tds_amount DECIMAL(15,2) DEFAULT 0.00,
  remarks TEXT
);

-- STEP 6: Create student_invoices table
CREATE TABLE IF NOT EXISTS public.student_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number VARCHAR(50) UNIQUE NOT NULL,
  student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  fiscal_year_id UUID NOT NULL REFERENCES public.fiscal_years(id),
  month_name_bs VARCHAR(20) NOT NULL,
  due_date_ad DATE NOT NULL,
  sub_total DECIMAL(15,2) NOT NULL,
  discount_amount DECIMAL(15,2) DEFAULT 0.00,
  taxable_amount DECIMAL(15,2) DEFAULT 0.00,
  vat_amount DECIMAL(15,2) DEFAULT 0.00,
  grand_total DECIMAL(15,2) NOT NULL,
  paid_amount DECIMAL(15,2) DEFAULT 0.00,
  status VARCHAR(20) DEFAULT 'UNPAID',
  date_ad DATE NOT NULL,
  date_bs VARCHAR(10) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- STEP 7: Create student_invoice_items table
CREATE TABLE IF NOT EXISTS public.student_invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.student_invoices(id) ON DELETE CASCADE,
  fee_head_account_id UUID NOT NULL REFERENCES public.accounts(id),
  description VARCHAR(255) NOT NULL,
  unit_price DECIMAL(15,2) NOT NULL,
  quantity INT DEFAULT 1,
  total_amount DECIMAL(15,2) NOT NULL,
  is_vatable BOOLEAN DEFAULT FALSE
);

-- STEP 8: Create fee_payments table
CREATE TABLE IF NOT EXISTS public.fee_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number VARCHAR(50) UNIQUE NOT NULL,
  student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  invoice_id UUID REFERENCES public.student_invoices(id) ON DELETE SET NULL,
  voucher_id UUID REFERENCES public.vouchers(id) ON DELETE SET NULL,
  payment_mode VARCHAR(30) NOT NULL,
  transaction_reference VARCHAR(100),
  paid_amount DECIMAL(15,2) NOT NULL,
  fine_amount DECIMAL(15,2) DEFAULT 0.00,
  discount_amount DECIMAL(15,2) DEFAULT 0.00,
  date_ad DATE NOT NULL,
  date_bs VARCHAR(10) NOT NULL,
  reconciled BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- STEP 9: Disable RLS on new tables & add permissive fallback policies
ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_years DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.vouchers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.voucher_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_invoices DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_invoice_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_payments DISABLE ROW LEVEL SECURITY;

-- Fallback Policies in case RLS is re-enabled by Supabase dashboard
DROP POLICY IF EXISTS "Allow anon all accounts" ON public.accounts;
CREATE POLICY "Allow anon all accounts" ON public.accounts FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all fiscal_years" ON public.fiscal_years;
CREATE POLICY "Allow anon all fiscal_years" ON public.fiscal_years FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all vouchers" ON public.vouchers;
CREATE POLICY "Allow anon all vouchers" ON public.vouchers FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all voucher_items" ON public.voucher_items;
CREATE POLICY "Allow anon all voucher_items" ON public.voucher_items FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all student_invoices" ON public.student_invoices;
CREATE POLICY "Allow anon all student_invoices" ON public.student_invoices FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all student_invoice_items" ON public.student_invoice_items;
CREATE POLICY "Allow anon all student_invoice_items" ON public.student_invoice_items FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all fee_payments" ON public.fee_payments;
CREATE POLICY "Allow anon all fee_payments" ON public.fee_payments FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- STEP 10: Seed Fiscal Years
INSERT INTO public.fiscal_years (year_bs, start_date_ad, end_date_ad)
VALUES
  ('2082/83', '2025-07-17', '2026-07-15'),
  ('2083/84', '2026-07-16', '2027-07-15')
ON CONFLICT (year_bs) DO NOTHING;

-- STEP 11: Seed Chart of Accounts
INSERT INTO public.accounts (code, name_en, name_np, account_type, is_group) VALUES
  ('1000','Current Assets','चालु सम्पत्ति','ASSET',true),
  ('2000','Current Liabilities','चालु दायित्व','LIABILITY',true),
  ('3000','Capital & Reserves','पूँजी तथा कोष','EQUITY',true),
  ('4000','Educational Revenue','शैक्षिक आम्दानी','INCOME',true),
  ('5000','Operating Expenses','सञ्चालन खर्च','EXPENSE',true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '1010','Cash in Hand','नगद मौज्दात','ASSET',id FROM public.accounts WHERE code='1000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '1020','Bank Account (Global IME)','बैंक मौज्दात','ASSET',id FROM public.accounts WHERE code='1000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '1030','Accounts Receivable (Fees)','आसामी (विद्यार्थी शुल्क)','ASSET',id FROM public.accounts WHERE code='1000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '2010','TDS Payable','अग्रीम कर कट्टी दायित्व','LIABILITY',id FROM public.accounts WHERE code='2000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '2020','Caution Money Deposit','धरौटी खाता','LIABILITY',id FROM public.accounts WHERE code='2000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '3010','General Reserve Fund','साधारण कोष','EQUITY',id FROM public.accounts WHERE code='3000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '4010','Tuition Fees','मासिक शैक्षिक शुल्क','INCOME',id FROM public.accounts WHERE code='4000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '4020','Admission Fees','भर्ना शुल्क','INCOME',id FROM public.accounts WHERE code='4000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '4030','Government Grants','सरकारी अनुदान','INCOME',id FROM public.accounts WHERE code='4000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '5010','Staff Salaries','कर्मचारी तलब खर्च','EXPENSE',id FROM public.accounts WHERE code='5000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '5020','SSF School Contribution','सामाजिक सुरक्षा कोष खर्च','EXPENSE',id FROM public.accounts WHERE code='5000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '5030','Electricity & Water','बिजुली तथा पानी खर्च','EXPENSE',id FROM public.accounts WHERE code='5000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '5040','Stationery & Printing','लेखन सामग्री खर्च','EXPENSE',id FROM public.accounts WHERE code='5000'
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.accounts (code, name_en, name_np, account_type, parent_id)
SELECT '5050','Repairs & Maintenance','मर्मत सम्भार खर्च','EXPENSE',id FROM public.accounts WHERE code='5000'
ON CONFLICT (code) DO NOTHING;`;

        treeDiv.innerHTML = 
            '<div style="text-align:left; padding:1.5rem; border:2px dashed #f87171; background:#fef2f2; border-radius:12px; color:#991b1b;">' +
            '  <h4 style="margin:0 0 0.5rem; font-size:1.05rem; font-weight:700;">⚠️ Database Migration Required</h4>' +
            '  <p style="font-size:0.8rem; margin:0 0 0.75rem; line-height:1.6; color:#7f1d1d;">The accounting tables are not yet created in your Supabase database. Follow these steps to fix this:</p>' +
            '  <ol style="font-size:0.8rem; margin:0 0 1rem; padding-left:1.25rem; line-height:1.8; color:#7f1d1d;">' +
            '    <li>Go to your <strong>Supabase Dashboard</strong> → <strong>SQL Editor</strong></li>' +
            '    <li>Click <strong>"+ New Query"</strong></li>' +
            '    <li>Copy the SQL below and paste it into the editor</li>' +
            '    <li>Click <strong>"Run"</strong> (▶)</li>' +
            '    <li>Come back here and click <strong>"Retry Connection"</strong></li>' +
            '  </ol>' +
            '  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">' +
            '    <span style="font-size:0.75rem; font-weight:700; color:#991b1b;">📋 Migration SQL (Copy all):</span>' +
            '    <button onclick="window.copyMigrationSQL()" style="padding:0.3rem 0.75rem; background:#dc2626; color:white; border:none; border-radius:6px; cursor:pointer; font-size:0.75rem; font-weight:600;">📋 Copy SQL</button>' +
            '  </div>' +
            '  <textarea id="migration-sql-box" readonly style="width:100%; height:200px; font-family:monospace; font-size:0.7rem; background:#fff7f7; border:1px solid #fca5a5; border-radius:6px; padding:0.5rem; color:#1e293b; resize:vertical; box-sizing:border-box;">' + migrationSQL + '</textarea>' +
            '  <div style="margin-top:0.75rem; background:#fee2e2; padding:0.5rem 0.75rem; border-radius:6px; border:1px solid #fca5a5; font-family:monospace; font-size:0.7rem; overflow-x:auto; color:#991b1b;">' +
            '    Error: ' + escapeHtml(window.dbErrors["accounts"].message || JSON.stringify(window.dbErrors["accounts"])) +
            '  </div>' +
            '  <div style="display:flex; gap:0.75rem; margin-top:1rem;">' +
            '    <button onclick="window.retryAccountingConnection()" style="flex:1; padding:0.6rem 1rem; background:#16a34a; color:white; border:none; border-radius:8px; cursor:pointer; font-size:0.85rem; font-weight:700;">🔄 Retry Connection</button>' +
            '    <button onclick="window.initializeDefaultAccountingDB()" style="flex:1; padding:0.6rem 1rem; background:#2563eb; color:white; border:none; border-radius:8px; cursor:pointer; font-size:0.85rem; font-weight:700;">⚡ Auto-Seed Data</button>' +
            '  </div>' +
            '</div>';
        return;
    }
    
    if (!allAccounts || allAccounts.length === 0) {
        treeDiv.innerHTML = '<div style="text-align:center; padding:2rem; border:2px dashed var(--border); border-radius:12px; max-width:500px; margin:0 auto;">' +
                            '  <div class="spinner" style="margin:0 auto 1rem;"></div>' +
                            '  <h4 style="margin:0 0 0.5rem; font-size:1rem; color:var(--text-main);">Configuring Chart of Accounts...</h4>' +
                            '  <p style="font-size:0.75rem; color:var(--text-muted); margin:0 0 1.25rem;">Initial database setup is running in the background. Please wait...</p>' +
                            '  <button onclick="window.retryAccountingConnection()" style="padding:0.5rem 1.25rem; background:var(--primary); color:white; border:none; border-radius:6px; cursor:pointer; font-size:0.8rem;">🔄 Retry</button>' +
                            '</div>';
        return;
    }
    
    // Color map by account type
    const typeColors = {
        'ASSET': { bg: '#eff6ff', border: '#3b82f6', badge: '#1d4ed8', text: 'Asset' },
        'LIABILITY': { bg: '#fef3c7', border: '#f59e0b', badge: '#92400e', text: 'Liability' },
        'EQUITY': { bg: '#f0fdf4', border: '#10b981', badge: '#065f46', text: 'Equity' },
        'INCOME': { bg: '#f0fdf4', border: '#22c55e', badge: '#14532d', text: 'Income' },
        'EXPENSE': { bg: '#fef2f2', border: '#ef4444', badge: '#991b1b', text: 'Expense' }
    };
    
    const buildTreeHtml = (parentId, depth) => {
        const children = allAccounts.filter(acc => acc.parent_id === parentId);
        if (children.length === 0) return '';
        
        let html = '<div style="padding-left: ' + (depth * 20) + 'px;">';
        children.forEach(acc => {
            const tc = typeColors[acc.account_type] || { bg: '#f8fafc', border: '#94a3b8', badge: '#334155', text: acc.account_type };
            const icon = acc.is_group ? '📂' : '📄';
            const nameNp = acc.name_np ? '<span style="color:#64748b; font-size:0.8em;"> | ' + acc.name_np + '</span>' : '';
            const fcgo = acc.fcgo_code ? '<span style="color:#64748b; font-size:0.75em; margin-left:6px;">[FCGO: ' + acc.fcgo_code + ']</span>' : '';
            const typeBadge = depth === 0 ? '<span style="background:' + tc.badge + '; color:white; font-size:0.65rem; padding:1px 6px; border-radius:10px; margin-left:6px; vertical-align:middle;">' + tc.text + '</span>' : '';
            const inactiveStyle = acc.is_active === false ? 'opacity:0.45; text-decoration:line-through;' : '';
            const editBtn = !acc.is_group ? '<button onclick="window.editAccount(\''+acc.id+'\')" title="Edit" style="margin-left:8px; border:none; background:none; cursor:pointer; color:#3b82f6; font-size:0.7rem; padding:0 4px;">✏️</button>' : '';
            const deactivateBtn = !acc.is_group ? '<button onclick="window.toggleAccountActive(\''+acc.id+'\', '+(!acc.is_active)+')" title="'+(acc.is_active===false?'Activate':'Deactivate')+'" style="border:none; background:none; cursor:pointer; color:'+(acc.is_active===false?'#16a34a':'#ef4444')+'; font-size:0.7rem; padding:0 4px;">'+(acc.is_active===false?'✅':'🚫')+'</button>' : '';
            const rowBg = depth === 0 ? 'background:' + tc.bg + '; border-left:3px solid ' + tc.border + '; border-radius:6px; margin-bottom:4px; padding:6px 8px;' : 'padding:3px 6px;';
            html += '<div style="margin: 2px 0; ' + rowBg + ' ' + inactiveStyle + 'font-weight: ' + (acc.is_group ? 'bold' : 'normal') + '; display:flex; align-items:center; justify-content:space-between;">' +
                    '<span>' + icon + ' <strong style="font-family:monospace; color:' + tc.badge + '">' + acc.code + '</strong> — ' + escapeHtml(acc.name_en) + nameNp + fcgo + typeBadge + '</span>' +
                    '<span style="display:inline-flex; align-items:center;">' + editBtn + deactivateBtn + '</span>' +
                    '</div>';
            html += buildTreeHtml(acc.id, depth + 1);
        });
        html += '</div>';
        return html;
    };
    
    let treeHtml = '';
    const rootAccounts = allAccounts.filter(acc => !acc.parent_id);
    if (rootAccounts.length === 0) {
        allAccounts.forEach(acc => {
            const nameNp = acc.name_np ? ' (' + acc.name_np + ')' : '';
            treeHtml += '<div>📄 <strong>' + acc.code + '</strong> - ' + escapeHtml(acc.name_en) + nameNp + '</div>';
        });
    } else {
        treeHtml = buildTreeHtml(null, 0);
    }
    
    // Summary bar
    const totalActive = allAccounts.filter(a => a.is_active !== false).length;
    const summaryHtml = '<div style="display:flex; gap:0.5rem; margin-bottom:1rem; flex-wrap:wrap;">' +
        ['ASSET','LIABILITY','EQUITY','INCOME','EXPENSE'].map(type => {
            const tc = typeColors[type];
            const count = allAccounts.filter(a => a.account_type === type).length;
            return '<span style="background:'+tc.bg+'; border:1px solid '+tc.border+'; color:'+tc.badge+'; padding:3px 10px; border-radius:20px; font-size:0.7rem; font-weight:600;">'+tc.text+': '+count+'</span>';
        }).join('') +
    '</div>';
    
    treeDiv.innerHTML = summaryHtml + treeHtml;
}

window.copyMigrationSQL = function() {
    const box = document.getElementById('migration-sql-box');
    if (!box) return;
    box.select();
    document.execCommand('copy');
    toast('✅ SQL copied to clipboard! Paste it in Supabase SQL Editor and click Run.');
};

window.retryAccountingConnection = async function() {
    toast('Checking accounting tables...');
    delete window.dbErrors['accounts'];
    delete window.dbErrors['fiscal_years'];
    delete window.dbErrors['vouchers'];
    delete window.dbErrors['student_invoices'];
    
    const [newAccounts, newFiscalYears, newVouchers, newInvoices] = await Promise.all([
        safeQuery(v1.from('accounts').select('id, code, name_en, name_np, account_type, parent_id, is_group, fcgo_code, is_active').order('code'), 'accounts'),
        safeQuery(v1.from('fiscal_years').select('id, year_bs, start_date_ad, end_date_ad, is_closed'), 'fiscal_years'),
        safeQuery(v1.from('vouchers').select('id, fiscal_year_id, voucher_number, voucher_type, date_ad, date_bs, narration, is_cancelled, created_by, approved_by').order('created_at', { ascending: false }).limit(100), 'vouchers'),
        safeQuery(v1.from('student_invoices').select('id, invoice_number, student_id, fiscal_year_id, month_name_bs, due_date_ad, sub_total, discount_amount, taxable_amount, vat_amount, grand_total, paid_amount, status, date_ad, date_bs').order('created_at', { ascending: false }).limit(100), 'student_invoices')
    ]);
    
    if (window.dbErrors['accounts']) {
        toast('❌ Tables still not found. Please run the SQL migration first.');
    } else {
        allAccounts = newAccounts;
        allFiscalYears = newFiscalYears;
        allVouchers = newVouchers;
        allInvoices = newInvoices;
        toast('✅ Connected! Accounting tables found.');
        if (allAccounts.length === 0) {
            setTimeout(() => window.initializeDefaultAccountingDB(), 500);
        } else {
            renderAccountingTab();
        }
    }
};

window.editAccount = function(accountId) {
    const acc = allAccounts.find(a => a.id === accountId);
    if (!acc) return;
    openModal(
        '<div class="modal-handle"></div>' +
        '<p class="modal-title">Edit Account: ' + escapeHtml(acc.code) + '</p>' +
        '<div class="form-group"><label class="form-label">Account Name (English)</label>' +
        '<input type="text" id="edit-acc-name-en" class="form-input" value="' + escapeHtml(acc.name_en) + '"></div>' +
        '<div class="form-group"><label class="form-label">Account Name (Nepali)</label>' +
        '<input type="text" id="edit-acc-name-np" class="form-input" value="' + escapeHtml(acc.name_np || '') + '"></div>' +
        '<div class="form-group"><label class="form-label">FCGO Code (Optional)</label>' +
        '<input type="text" id="edit-acc-fcgo" class="form-input" value="' + escapeHtml(acc.fcgo_code || '') + '"></div>' +
        '<button class="btn btn-primary btn-block" onclick="window.saveEditAccount(\'' + accountId + '\')" style="margin-top:0.5rem;">Save Changes</button>' +
        '<button class="btn btn-ghost btn-block" onclick="closeModal()" style="margin-top:0.5rem;">Cancel</button>'
    );
};

window.saveEditAccount = async function(accountId) {
    const nameEn = document.getElementById('edit-acc-name-en').value.trim();
    const nameNp = document.getElementById('edit-acc-name-np').value.trim();
    const fcgo = document.getElementById('edit-acc-fcgo').value.trim() || null;
    if (!nameEn) { toast('Name is required'); return; }
    try {
        const { error } = await v1.from('accounts').update({ name_en: nameEn, name_np: nameNp, fcgo_code: fcgo }).eq('id', accountId);
        if (error) throw error;
        toast('✅ Account updated!');
        closeModal();
        allAccounts = await safeQuery(v1.from('accounts').select('id, code, name_en, name_np, account_type, parent_id, is_group, fcgo_code, is_active').order('code'));
        renderCoA();
    } catch(err) { toast('Error: ' + err.message); }
};

window.toggleAccountActive = async function(accountId, newActiveState) {
    try {
        const { error } = await v1.from('accounts').update({ is_active: newActiveState }).eq('id', accountId);
        if (error) throw error;
        toast(newActiveState ? '✅ Account activated!' : '🚫 Account deactivated!');
        allAccounts = await safeQuery(v1.from('accounts').select('id, code, name_en, name_np, account_type, parent_id, is_group, fcgo_code, is_active').order('code'));
        renderCoA();
    } catch(err) { toast('Error: ' + err.message); }
};

window.initializeDefaultAccountingDB = async function() {
    try {
        toast("Initializing database tables...", 3000);
        
        // 1. Seed Fiscal Year
        const { data: fyData, error: fyErr } = await v1.from("fiscal_years").insert({
            year_bs: "2082/83",
            start_date_ad: "2025-07-17",
            end_date_ad: "2026-07-15"
        }).select();
        
        if (fyErr && !fyErr.message.includes("duplicate key")) {
            throw fyErr;
        }
        
        // 2. Seed groups (parents) — supports both INCOME and legacy REVENUE enum values
        let revType = "INCOME";
        const buildGroups = (rt) => [
            { code: "1000", name_en: "Current Assets", name_np: "चालु सम्पत्ति", account_type: "ASSET", is_group: true },
            { code: "2000", name_en: "Current Liabilities", name_np: "चालु दायित्व", account_type: "LIABILITY", is_group: true },
            { code: "3000", name_en: "Capital & Reserves", name_np: "पूँजी तथा कोष", account_type: "EQUITY", is_group: true },
            { code: "4000", name_en: "Educational Revenue", name_np: "शैक्षिक आम्दानी", account_type: rt, is_group: true },
            { code: "5000", name_en: "Operating Expenses", name_np: "सञ्चालन खर्च", account_type: "EXPENSE", is_group: true }
        ];
        
        let { error: grpErr } = await v1.from("accounts").insert(buildGroups(revType)).select();
        if (grpErr && /invalid input value for enum/i.test(grpErr.message || "")) {
            revType = "REVENUE";
            ({ error: grpErr } = await v1.from("accounts").insert(buildGroups(revType)).select());
        }
        if (grpErr && !grpErr.message.includes("duplicate key")) throw grpErr;
        
        // Refetch accounts to find parent IDs
        const refetchedAccounts = await safeQuery(v1.from("accounts").select("*"));
        
        const getParentId = (code) => {
            const parent = refetchedAccounts.find(a => a.code === code);
            return parent ? parent.id : null;
        };
        
        // 3. Seed child accounts
        const children = [
            { code: "1010", name_en: "Cash in Hand", name_np: "नगद मौज्दात", account_type: "ASSET", parent_id: getParentId("1000") },
            { code: "1020", name_en: "Bank Account (Global IME)", name_np: "बैंक मौज्दात", account_type: "ASSET", parent_id: getParentId("1000") },
            { code: "1030", name_en: "Accounts Receivable (Fees)", name_np: "आसामी (विद्यार्थी शुल्क)", account_type: "ASSET", parent_id: getParentId("1000") },
            
            { code: "2010", name_en: "TDS Payable", name_np: "अग्रीम कर कट्टी दायित्व", account_type: "LIABILITY", parent_id: getParentId("2000") },
            { code: "2020", name_en: "Caution Money Deposit", name_np: "धरौटी खाता", account_type: "LIABILITY", parent_id: getParentId("2000") },
            
            { code: "3010", name_en: "General Reserve Fund", name_np: "साधारण कोष", account_type: "EQUITY", parent_id: getParentId("3000") },
            
            { code: "4010", name_en: "Tuition Fees", name_np: "मासिक शैक्षिक शुल्क", account_type: revType, parent_id: getParentId("4000") },
            { code: "4020", name_en: "Admission Fees", name_np: "भर्ना शुल्क", account_type: revType, parent_id: getParentId("4000") },
            { code: "4030", name_en: "Government Grants", name_np: "सरकारी अनुदान", account_type: revType, parent_id: getParentId("4000") },
            
            { code: "5010", name_en: "Staff Salaries", name_np: "कर्मचारी तलब खर्च", account_type: "EXPENSE", parent_id: getParentId("5000") },
            { code: "5020", name_en: "SSF School Contribution", name_np: "सामाजिक सुरक्षा कोष खर्च", account_type: "EXPENSE", parent_id: getParentId("5000") },
            { code: "5030", name_en: "Electricity & Water", name_np: "बिजुली तथा पानी खर्च", account_type: "EXPENSE", parent_id: getParentId("5000") }
        ];
        
        const { error: childErr } = await v1.from("accounts").insert(children);
        if (childErr && !childErr.message.includes("duplicate key")) throw childErr;
        
        // Also seed 2083/84 fiscal year
        await v1.from("fiscal_years").insert({
            year_bs: "2083/84",
            start_date_ad: "2026-07-16",
            end_date_ad: "2027-07-15"
        }).select();
        
        toast("✅ Database Initialized & Seeded Successfully!");
        // Refresh local cache
        await loadInitialData();
        renderAccountingTab();
    } catch (err) {
        console.error("Initialization error:", err);
        toast("Setup failed: " + err.message);
    }
};

async function renderVouchersList() {
    const tbody = document.getElementById("vouchers-list");
    if (!tbody) return;
    
    if (!allVouchers || allVouchers.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:15px; color:var(--text-muted);">No vouchers generated yet.</td></tr>';
        return;
    }
    
    let html = '';
    allVouchers.forEach(v => {
        const statusLabel = v.is_cancelled ? '<span class="badge badge-danger" style="background:#fee2e2; color:#ef4444; border-radius:4px; padding:2px 6px;">Cancelled</span>' : '<span class="badge badge-success" style="background:#d1fae5; color:#059669; border-radius:4px; padding:2px 6px;">Approved</span>';
        const cancelBtn = v.is_cancelled ? '' : '<button class="btn btn-sm btn-ghost" onclick="window.cancelVoucher(\'' + v.id + '\')" style="color:#ef4444; padding:2px 6px; border:1px solid #fca5a5; border-radius:4px;">Cancel</button>';
        
        html += '<tr style="border-bottom: 1px solid var(--border);">' +
                '<td style="padding:8px;">' + escapeHtml(v.voucher_number) + '</td>' +
                '<td style="padding:8px;">' + escapeHtml(v.date_ad) + ' / ' + escapeHtml(v.date_bs) + '</td>' +
                '<td style="padding:8px;"><strong>' + escapeHtml(v.voucher_type) + '</strong></td>' +
                '<td style="padding:8px;">' + escapeHtml(v.narration || '-') + '</td>' +
                '<td style="padding:8px;">' + statusLabel + '</td>' +
                '<td style="padding:8px;">' + cancelBtn + '</td>' +
                '</tr>';
    });
    tbody.innerHTML = html;
}

window.showAddAccountModal = function() {
    let parentOptions = '<option value="">(None - Root Account)</option>';
    allAccounts.filter(acc => acc.is_group).forEach(acc => {
        parentOptions += '<option value="' + acc.id + '">' + acc.code + ' - ' + acc.name_en + '</option>';
    });
    
    const content = '<h3>Add Ledger Account</h3>' +
        '<form id="add-account-form" style="display:flex; flex-direction:column; gap:0.75rem; margin-top:1rem;">' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Account Code</label>' +
        '    <input type="text" id="acc-code" required placeholder="e.g. 5015" class="input" style="padding:8px;">' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Account Name (English)</label>' +
        '    <input type="text" id="acc-name-en" required placeholder="e.g. Audit Fees" class="input" style="padding:8px;">' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Account Name (Nepali)</label>' +
        '    <input type="text" id="acc-name-np" placeholder="e.g. लेखा परीक्षण शुल्क" class="input" style="padding:8px;">' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">FCGO Classification Code (Optional)</label>' +
        '    <input type="text" id="acc-fcgo" placeholder="e.g. 22511" class="input" style="padding:8px;">' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Account Type</label>' +
        '    <select id="acc-type" class="input" style="padding:8px;">' +
        '      <option value="ASSET">ASSET</option>' +
        '      <option value="LIABILITY">LIABILITY</option>' +
        '      <option value="EQUITY">EQUITY</option>' +
        '      <option value="INCOME">INCOME</option>' +
        '      <option value="EXPENSE">EXPENSE</option>' +
        '    </select>' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Parent Category (Group)</label>' +
        '    <select id="acc-parent" class="input" style="padding:8px;">' + parentOptions + '</select>' +
        '  </div>' +
        '  <div style="display:flex; gap:10px; align-items:center;">' +
        '    <input type="checkbox" id="acc-is-group"> <label for="acc-is-group" style="font-size:0.75rem; font-weight:600;">Is Group (Category header)?</label>' +
        '  </div>' +
        '  <div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-top:1rem;">' +
        '    <button type="button" class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>' +
        '    <button type="submit" class="btn btn-primary btn-sm">Save Account</button>' +
        '  </div>' +
        '</form>';
    openModal(content);
    
    document.getElementById("add-account-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const code = document.getElementById("acc-code").value.trim();
        const nameEn = document.getElementById("acc-name-en").value.trim();
        const nameNp = document.getElementById("acc-name-np").value.trim();
        const fcgoCode = document.getElementById("acc-fcgo").value.trim() || null;
        const accountType = document.getElementById("acc-type").value;
        const parentId = document.getElementById("acc-parent").value || null;
        const isGroup = document.getElementById("acc-is-group").checked;
        
        try {
            toast("Saving account...", 2000);
            const { data, error } = await v1.from("accounts").insert({
                code,
                name_en: nameEn,
                name_np: nameNp,
                fcgo_code: fcgoCode,
                account_type: accountType,
                parent_id: parentId,
                is_group: isGroup
            }).select();
            
            if (error) throw error;
            toast("Account added successfully!");
            closeModal();
            allAccounts = await safeQuery(v1.from("accounts").select("id, code, name_en, name_np, account_type, parent_id, is_group, fcgo_code, is_active").order("code"));
            renderCoA();
        } catch (err) {
            console.error("Save error:", err);
            toast("Error: " + err.message);
        }
    });
};

window.showAddVoucherModal = function() {
    let accountOptions = '';
    allAccounts.filter(acc => !acc.is_group).forEach(acc => {
        accountOptions += '<option value="' + acc.id + '">' + acc.code + ' - ' + acc.name_en + '</option>';
    });
    
    let fyOptions = '';
    allFiscalYears.forEach(fy => {
        fyOptions += '<option value="' + fy.id + '">' + fy.year_bs + '</option>';
    });
    
    const content = '<h3>Create Double-Entry Voucher</h3>' +
        '<form id="add-voucher-form" style="display:flex; flex-direction:column; gap:0.75rem; margin-top:1rem; width:100%; max-width:600px;">' +
        '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Fiscal Year</label>' +
        '      <select id="vouch-fy" class="input" style="padding:8px;">' + fyOptions + '</select>' +
        '    </div>' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Voucher Type</label>' +
        '      <select id="vouch-type" class="input" style="padding:8px;">' +
        '        <option value="JOURNAL">JOURNAL</option>' +
        '        <option value="RECEIPT">RECEIPT</option>' +
        '        <option value="PAYMENT">PAYMENT</option>' +
        '        <option value="CONTRA">CONTRA</option>' +
        '      </select>' +
        '    </div>' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Date (BS)</label>' +
        '    <input type="text" id="vouch-date-bs" required placeholder="YYYY-MM-DD" class="form-input nepali-date-picker" style="padding:8px;">' +
        '    <input type="hidden" id="vouch-date-ad">' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Narration</label>' +
        '    <textarea id="vouch-narration" required placeholder="Enter transaction details..." class="input" style="padding:8px; height:60px;"></textarea>' +
        '  </div>' +
        '  <div style="margin-top:10px;">' +
        '    <h4 style="font-size:0.8rem; margin:0 0 5px;">Journal entries</h4>' +
        '    <div style="overflow-x:auto; -webkit-overflow-scrolling:touch;">' +
        '    <table style="width:100%; min-width:420px; border-collapse:collapse; font-size:0.75rem;">' +
        '      <thead>' +
        '        <tr style="border-bottom:1px solid #ddd; text-align:left;">' +
        '          <th>Account</th>' +
        '          <th>Debit (Rs.)</th>' +
        '          <th>Credit (Rs.)</th>' +
        '          <th></th>' +
        '        </tr>' +
        '      </thead>' +
        '      <tbody id="vouch-items-body"></tbody>' +
        '    </table>' +
        '    </div>' +
        '    <button type="button" class="btn btn-ghost btn-sm" onclick="window.addVoucherItemRow()" style="margin-top:5px; color:var(--primary);">' +
        '      + Add Entry Row' +
        '    </button>' +
        '  </div>' +
        '  <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #ddd; padding-top:10px; font-weight:bold; font-size:0.8rem;">' +
        '    <div>Total Debits: Rs. <span id="vouch-total-debit">0.00</span></div>' +
        '    <div>Total Credits: Rs. <span id="vouch-total-credit">0.00</span></div>' +
        '  </div>' +
        '  <div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-top:1rem;">' +
        '    <button type="button" class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>' +
        '    <button type="submit" class="btn btn-primary btn-sm">Save Voucher</button>' +
        '  </div>' +
        '</form>';
    openModal(content);
    
    const dateAdInput = document.getElementById("vouch-date-ad");
    const dateBsInput = document.getElementById("vouch-date-bs");
    
    // Initial date setup and conversion
    try {
        const todayAD = new Date().toISOString().split("T")[0];
        dateAdInput.value = todayAD;
        const activeFyObj = resolveFiscalYearForAd(todayAD) || allFiscalYears.find(f => !f.is_closed);
        const fySelectEl = document.getElementById("vouch-fy");
        if (fySelectEl && activeFyObj && activeFyObj.id) {
            fySelectEl.value = String(activeFyObj.id);
        }
        if (window.NepaliFunctions) {
            const bsStr = window.NepaliFunctions.AD2BS(todayAD);
            dateBsInput.value = typeof bsStr === 'object' ? window.NepaliFunctions.ConvertToDateFormat(bsStr, "YYYY-MM-DD") : (bsStr || "2083-04-01");
        } else {
            dateBsInput.value = "2083-04-01";
        }
    } catch(e) {
        console.warn("Nepali date conversion init failed:", e);
        dateBsInput.value = "2083-04-01";
    }

    // Bidirectional event listeners
    dateAdInput.addEventListener("change", function() {
        try {
            if (window.NepaliFunctions) {
                const parts = dateAdInput.value.split("-");
                const bsObj = window.NepaliFunctions.AD2BS({ year: parseInt(parts[0]), month: parseInt(parts[1]), day: parseInt(parts[2]) });
                dateBsInput.value = window.NepaliFunctions.ConvertToDateFormat(bsObj, "YYYY-MM-DD");
            }
        } catch(e) {
            console.warn("AD to BS conversion error:", e);
        }
    });

    dateBsInput.addEventListener("change", function() {
        try {
            if (window.NepaliFunctions) {
                const bsVal = dateBsInput.value;
                const adObj = window.NepaliFunctions.BS2AD(window.NepaliFunctions.ConvertToDateObject(bsVal, "YYYY-MM-DD"));
                const adStr = window.NepaliFunctions.ConvertToDateFormat(adObj, "YYYY-MM-DD");
                dateAdInput.value = adStr;
            }
        } catch(e) {
            console.warn("BS to AD conversion error:", e);
        }
    });

    // Attach calendar picker
    setTimeout(() => {
        const dateBsInput = document.getElementById("vouch-date-bs");
        if (dateBsInput && typeof dateBsInput.nepaliDatePicker === "function") {
            dateBsInput.nepaliDatePicker({
                ndpYear: true,
                ndpMonth: true,
                ndpYearCount: 10,
                onChange: function() {
                    try {
                        if (window.NepaliFunctions) {
                            const bsVal = dateBsInput.value;
                            const adObj = window.NepaliFunctions.BS2AD(window.NepaliFunctions.ConvertToDateObject(bsVal, "YYYY-MM-DD"));
                            const adStr = window.NepaliFunctions.ConvertToDateFormat(adObj, "YYYY-MM-DD");
                            document.getElementById("vouch-date-ad").value = adStr;
                        }
                    } catch(e) {
                        console.warn(e);
                    }
                }
            });
        }
    }, 100);
    
    window.addVoucherItemRow = function() {
        const tbody = document.getElementById("vouch-items-body");
        const rowId = 'row-' + Date.now() + '-' + Math.floor(Math.random()*1000);
        const tr = document.createElement("tr");
        tr.id = rowId;
        tr.style.borderBottom = "1px solid #eee";
        tr.innerHTML = '  <td style="padding:4px;"><select class="input vouch-row-account" style="padding:6px; font-size:0.75rem; width:100%;">' + accountOptions + '</select></td>' +
                       '  <td style="padding:4px;"><input type="number" min="0" step="0.01" class="input vouch-row-debit" value="0.00" onchange="window.recalculateVoucherTotals()" style="padding:6px; font-size:0.75rem; width:80px; text-align:right;"></td>' +
                       '  <td style="padding:4px;"><input type="number" min="0" step="0.01" class="input vouch-row-credit" value="0.00" onchange="window.recalculateVoucherTotals()" style="padding:6px; font-size:0.75rem; width:80px; text-align:right;"></td>' +
                       '  <td style="padding:4px; text-align:center;"><button type="button" onclick="document.getElementById(\''+rowId+'\').remove(); window.recalculateVoucherTotals();" style="border:none; background:none; color:#ef4444; cursor:pointer;">&times;</button></td>';
        tbody.appendChild(tr);
        window.recalculateVoucherTotals();
    };
    
    window.recalculateVoucherTotals = function() {
        let totalDebits = 0;
        let totalCredits = 0;
        document.querySelectorAll(".vouch-row-debit").forEach(inp => {
            totalDebits += parseFloat(inp.value || 0);
        });
        document.querySelectorAll(".vouch-row-credit").forEach(inp => {
            totalCredits += parseFloat(inp.value || 0);
        });
        document.getElementById("vouch-total-debit").textContent = totalDebits.toFixed(2);
        document.getElementById("vouch-total-credit").textContent = totalCredits.toFixed(2);
    };
    
    window.addVoucherItemRow();
    window.addVoucherItemRow();
    
    document.getElementById("add-voucher-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        if (_finOpLocks.has("addVoucher")) return;
        const submitBtn = e.target.querySelector('button[type="submit"]');
        const fyId = document.getElementById("vouch-fy").value;
        const type = document.getElementById("vouch-type").value;
        const dateAd = document.getElementById("vouch-date-ad").value;
        const dateBs = document.getElementById("vouch-date-bs").value;
        const narration = document.getElementById("vouch-narration").value.trim();
        
        const items = [];
        let totalDebits = 0;
        let totalCredits = 0;
        let valid = true;
        
        document.querySelectorAll("#vouch-items-body tr").forEach(row => {
            const accountId = row.querySelector(".vouch-row-account").value;
            const debit = parseFloat(row.querySelector(".vouch-row-debit").value || 0);
            const credit = parseFloat(row.querySelector(".vouch-row-credit").value || 0);

            if (isNaN(debit) || isNaN(credit) || debit < 0 || credit < 0) {
                toast("Error: Debit and Credit amounts must be non-negative numbers!");
                valid = false;
                return;
            }
            if (debit > 0 && credit > 0) {
                toast("Error: A single row cannot have both debit and credit!");
                valid = false;
                return;
            }
            if (debit === 0 && credit === 0) {
                return;
            }
            
            items.push({
                account_id: accountId,
                debit_amount: debit,
                credit_amount: credit
            });
            
            totalDebits += debit;
            totalCredits += credit;
        });
        
        if (!valid) return;
        
        if (items.length < 2 || totalDebits <= 0 || totalCredits <= 0) {
            toast("Error: A voucher must have at least 2 positive entry rows!");
            return;
        }
        
        if (Math.abs(totalDebits - totalCredits) > 0.01) {
            toast("Error: Vouchers must balance! Total Debits must equal Total Credits.");
            return;
        }
        
        _finOpLocks.add("addVoucher");
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Posting..."; }
        try {
            toast("Posting voucher...", 2000);
            const serial = 'VOUCH-' + Date.now().toString().slice(-6);
            
            const { data: vData, error: vErr } = await v1.from("vouchers").insert({
                fiscal_year_id: fyId,
                voucher_number: serial,
                voucher_type: type,
                date_ad: dateAd,
                date_bs: dateBs,
                narration: narration,
                created_by: window.currentUserId
            }).select();
            
            if (vErr) throw vErr;
            const newVoucherId = vData[0].id;
            
            const itemsWithVoucher = items.map(itm => ({ ...itm, voucher_id: newVoucherId }));
            const { error: itemsErr } = await v1.from("voucher_items").insert(itemsWithVoucher);
            if (itemsErr) throw itemsErr;
            
            toast("Voucher posted successfully!");
            closeModal();
            allVouchers = await safeQuery(v1.from("vouchers").select("id, fiscal_year_id, voucher_number, voucher_type, date_ad, date_bs, narration, is_cancelled, created_by, approved_by").order("created_at", { ascending: false }).limit(100));
            renderVouchersList();
        } catch (err) {
            console.error("Voucher error:", err);
            toast("Error: " + err.message);
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Save Voucher"; }
        } finally {
            _finOpLocks.delete("addVoucher");
        }
    });
};

window.cancelVoucher = async function(voucherId) {
    const reason = prompt("Enter cancellation reason:");
    if (reason === null) return;
    if (!reason.trim()) {
        toast("Cancellation reason required!");
        return;
    }
    try {
        toast("Reversing voucher...", 2000);
        if (typeof AcctEngine !== "undefined" && AcctEngine.ledgerReady() && typeof AcctEngine.reverseVoucher === "function") {
            await AcctEngine.reverseVoucher(voucherId, reason.trim());
        } else {
            throw new Error("Reversal RPC unavailable — direct cancellation blocked to keep double-entry ledger balanced.");
        }
        toast("Voucher reversed safely.");
        allVouchers = await safeFetchAll(
            (s, e) => v1.from("vouchers").select("id, fiscal_year_id, voucher_number, voucher_type, date_ad, date_bs, narration, is_cancelled, created_by, approved_by").order("created_at", { ascending: false }).range(s, e),
            "vouchers"
        );
        renderVouchersList();
    } catch (err) {
        toast("Error: " + err.message);
    }
};

async function renderInvoicesList() {
    const tbody = document.getElementById("invoices-list");
    if (!tbody) return;
    
    if (!allInvoices || allInvoices.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:15px; color:var(--text-muted);">No student invoices recorded.</td></tr>';
        return;
    }
    
    let html = '';
    allInvoices.forEach(inv => {
        const student = allStudents.find(s => s.id === inv.student_id);
        const name = student ? student.name : 'Unknown Student';
        const className = student ? student.class : '-';
        
        let statusColor = '#ef4444';
        if (inv.status === 'PAID') statusColor = '#059669';
        else if (inv.status === 'PARTIAL') statusColor = '#eab308';
        
        const payBtn = inv.status !== 'PAID' ? '<button class="btn btn-sm btn-ghost" onclick="window.receiveStudentPayment(\'' + inv.id + '\')" style="color:var(--primary); padding:2px 6px; border:1px solid var(--primary); border-radius:4px;">Receive Payment</button>' : '';
        
        html += '<tr style="border-bottom: 1px solid var(--border);">' +
                '<td style="padding:8px;">' + escapeHtml(inv.invoice_number) + '</td>' +
                '<td style="padding:8px;">' + escapeHtml(name) + '</td>' +
                '<td style="padding:8px;">' + escapeHtml(className) + '</td>' +
                '<td style="padding:8px;">' + escapeHtml(inv.month_name_bs) + '</td>' +
                '<td style="padding:8px;">Rs. ' + Number(inv.grand_total).toFixed(2) + '</td>' +
                '<td style="padding:8px;">Rs. ' + Number(inv.paid_amount || 0).toFixed(2) + '</td>' +
                '<td style="padding:8px;"><span style="color:' + statusColor + '; font-weight:600;">' + inv.status + '</span></td>' +
                '<td style="padding:8px;">' + payBtn + '</td>' +
                '</tr>';
    });
    tbody.innerHTML = html;
}

window.showAddInvoiceModal = function() {
    let studentOptions = '';
    allStudents.forEach(s => {
        studentOptions += '<option value="' + s.id + '">' + s.name + ' (' + s.class + ')</option>';
    });
    
    let fyOptions = '';
    allFiscalYears.forEach(fy => {
        fyOptions += '<option value="' + fy.id + '">' + fy.year_bs + '</option>';
    });
    
    let feeOptions = '';
    allAccounts.filter(acc => (acc.account_type === 'INCOME' || acc.account_type === 'REVENUE') && !acc.is_group).forEach(acc => {
        feeOptions += '<option value="' + acc.id + '">' + acc.name_en + '</option>';
    });
    
    const content = '<h3>Generate Student Invoice</h3>' +
        '<form id="add-invoice-form" style="display:flex; flex-direction:column; gap:0.75rem; margin-top:1rem; width:100%; max-width:550px;">' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Student</label>' +
        '    <select id="inv-student" class="input" style="padding:8px;">' + studentOptions + '</select>' +
        '  </div>' +
        '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Fiscal Year</label>' +
        '      <select id="inv-fy" class="input" style="padding:8px;">' + fyOptions + '</select>' +
        '    </div>' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Date (BS)</label>' +
        '      <input type="text" id="inv-date-bs" placeholder="YYYY-MM-DD" required class="form-input nepali-date-picker" style="padding:8px;">' +
        '      <input type="hidden" id="inv-date-ad" value="">' +
        '      <input type="hidden" id="inv-month" value="">' +
        '      <input type="hidden" id="inv-discount" value="0">' +
        '    </div>' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px; margin-top:8px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Notes / Remarks</label>' +
        '    <textarea id="inv-remarks" placeholder="Optional notes about this bill..." class="input" style="padding:8px; height:45px;"></textarea>' +
        '  </div>' +
        '  <div style="margin-top:10px;">' +
        '    <h4 style="font-size:0.8rem; margin:0 0 5px;">Bill Line Items</h4>' +
        '    <table style="width:100%; border-collapse:collapse; font-size:0.75rem;">' +
        '      <thead>' +
        '        <tr style="border-bottom:1px solid #ddd; text-align:left;">' +
        '          <th>Fee Type</th>' +
        '          <th style="width:80px;">Amount</th>' +
        '          <th style="width:70px;">Discount</th>' +
        '          <th style="width:80px; text-align:right;">Net Total</th>' +
        '          <th style="width:30px;"></th>' +
        '        </tr>' +
        '      </thead>' +
        '      <tbody id="inv-items-body"></tbody>' +
        '    </table>' +
        '    <button type="button" class="btn btn-ghost btn-sm" onclick="window.addBillItemRow()" style="margin-top:5px; color:var(--primary);">' +
        '      + Add Fee Item' +
        '    </button>' +
        '  </div>' +
        '  <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #ddd; padding-top:10px; font-weight:bold; font-size:0.85rem; margin-top:10px;">' +
        '    <div>Grand Total:</div>' +
        '    <div>Rs. <span id="inv-grand-total">0.00</span></div>' +
        '  </div>' +
        '  <div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-top:1rem;">' +
        '    <button type="button" class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>' +
        '    <button type="submit" class="btn btn-primary btn-sm">Generate Bill</button>' +
        '  </div>' +
        '</form>';
    openModal(content);
    
    const dateAdInput = document.getElementById("inv-date-ad");
    const dateBsInput = document.getElementById("inv-date-bs");
    
    // Initial date setup and conversion
    try {
        const todayAD = new Date().toISOString().split("T")[0];
        dateAdInput.value = todayAD;
        const activeFyObj = resolveFiscalYearForAd(todayAD) || allFiscalYears.find(f => !f.is_closed);
        const fySelectEl = document.getElementById("vouch-fy");
        if (fySelectEl && activeFyObj && activeFyObj.id) {
            fySelectEl.value = String(activeFyObj.id);
        }
        if (window.NepaliFunctions) {
            const bsStr = window.NepaliFunctions.AD2BS(todayAD);
            dateBsInput.value = typeof bsStr === 'object' ? window.NepaliFunctions.ConvertToDateFormat(bsStr, "YYYY-MM-DD") : (bsStr || "2083-04-01");
        } else {
            dateBsInput.value = "2083-04-01";
        }
    } catch(e) {
        console.warn("Nepali date conversion init failed:", e);
        dateBsInput.value = "2083-04-01";
    }

    // Bidirectional event listeners
    dateAdInput.addEventListener("change", function() {
        try {
            if (window.NepaliFunctions) {
                const parts = dateAdInput.value.split("-");
                const bsObj = window.NepaliFunctions.AD2BS({ year: parseInt(parts[0]), month: parseInt(parts[1]), day: parseInt(parts[2]) });
                dateBsInput.value = window.NepaliFunctions.ConvertToDateFormat(bsObj, "YYYY-MM-DD");
            }
        } catch(e) {
            console.warn("AD to BS conversion error:", e);
        }
    });

    dateBsInput.addEventListener("change", function() {
        try {
            if (window.NepaliFunctions) {
                const bsVal = dateBsInput.value;
                const adObj = window.NepaliFunctions.BS2AD(window.NepaliFunctions.ConvertToDateObject(bsVal, "YYYY-MM-DD"));
                const adStr = window.NepaliFunctions.ConvertToDateFormat(adObj, "YYYY-MM-DD");
                dateAdInput.value = adStr;
            }
        } catch(e) {
            console.warn("BS to AD conversion error:", e);
        }
    });

    // Attach calendar picker
    setTimeout(() => {
        const dateBsInput = document.getElementById("inv-date-bs");
        if (dateBsInput && typeof dateBsInput.nepaliDatePicker === "function") {
            dateBsInput.nepaliDatePicker({
                ndpYear: true,
                ndpMonth: true,
                ndpYearCount: 10,
                onChange: function() {
                    try {
                        if (window.NepaliFunctions) {
                            const bsVal = dateBsInput.value;
                            const adObj = window.NepaliFunctions.BS2AD(window.NepaliFunctions.ConvertToDateObject(bsVal, "YYYY-MM-DD"));
                            const adStr = window.NepaliFunctions.ConvertToDateFormat(adObj, "YYYY-MM-DD");
                            document.getElementById("inv-date-ad").value = adStr;
                        }
                    } catch(e) {
                        console.warn(e);
                    }
                }
            });
        }
    }, 100);
    
    window.addInvoiceItemRow = function() {
        const tbody = document.getElementById("inv-items-body");
        const rowId = 'inv-row-' + Date.now() + '-' + Math.floor(Math.random()*1000);
        const tr = document.createElement("tr");
        tr.id = rowId;
        tr.style.borderBottom = "1px solid #eee";
        tr.innerHTML = '  <td style="padding:4px;"><select class="input inv-row-fee" style="padding:6px; font-size:0.75rem; width:100%;">' + feeOptions + '</select></td>' +
                       '  <td style="padding:4px;"><input type="text" class="input inv-row-desc" placeholder="Monthly Tuition" style="padding:6px; font-size:0.75rem; width:100%;"></td>' +
                       '  <td style="padding:4px;"><input type="number" step="0.01" class="input inv-row-amount" value="0.00" onchange="window.recalculateInvoiceTotals()" style="padding:6px; font-size:0.75rem; width:80px; text-align:right;"></td>' +
                       '  <td style="padding:4px; text-align:center;"><button type="button" onclick="document.getElementById(\''+rowId+'\').remove(); window.recalculateInvoiceTotals();" style="border:none; background:none; color:#ef4444; cursor:pointer;">&times;</button></td>';
        tbody.appendChild(tr);
        window.recalculateInvoiceTotals();
    };
    window.addBillItemRow = window.addInvoiceItemRow;
    
    window.recalculateInvoiceTotals = function() {
        let subtotal = 0;
        document.querySelectorAll(".inv-row-amount").forEach(inp => {
            subtotal += parseFloat(inp.value || 0);
        });
        const discount = parseFloat(document.getElementById("inv-discount").value || 0);
        const grand = Math.max(0, subtotal - discount);
        document.getElementById("inv-grand-total").textContent = grand.toFixed(2);
    };
    
    window.addInvoiceItemRow();
    
    document.getElementById("add-invoice-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const studentId = document.getElementById("inv-student").value;
        const fyId = document.getElementById("inv-fy").value;
        const month = document.getElementById("inv-month").value;
        const dateAd = document.getElementById("inv-date-ad").value;
        const dateBs = document.getElementById("inv-date-bs").value;
        const discount = parseFloat(document.getElementById("inv-discount").value || 0);
        
        const items = [];
        let subtotal = 0;
        document.querySelectorAll("#inv-items-body tr").forEach(row => {
            const feeId = row.querySelector(".inv-row-fee").value;
            const desc = row.querySelector(".inv-row-desc").value || "Fees Charge";
            const amount = parseFloat(row.querySelector(".inv-row-amount").value || 0);
            
            if (amount > 0) {
                items.push({
                    fee_head_account_id: feeId,
                    description: desc,
                    unit_price: amount,
                    quantity: 1,
                    total_amount: amount
                });
                subtotal += amount;
            }
        });
        
        if (items.length === 0) {
            toast("Error: Invoice must have at least one bill item!");
            return;
        }
        
        const grandTotal = Math.max(0, subtotal - discount);
        const invNo = 'INV-' + Date.now().toString().slice(-6);
        
        try {
            toast("Generating invoice...", 2000);
            
            const { data: iData, error: iErr } = await v1.from("student_invoices").insert({
                invoice_number: invNo,
                student_id: studentId,
                fiscal_year_id: fyId,
                month_name_bs: month,
                due_date_ad: dateAd,
                sub_total: subtotal,
                discount_amount: discount,
                grand_total: grandTotal,
                date_ad: dateAd,
                date_bs: dateBs,
                status: 'UNPAID'
            }).select();
            
            if (iErr) throw iErr;
            const newInvoiceId = iData[0].id;
            
            const itemsWithInvoice = items.map(itm => ({ ...itm, invoice_id: newInvoiceId }));
            const { error: itemsErr } = await v1.from("student_invoice_items").insert(itemsWithInvoice);
            if (itemsErr) throw itemsErr;
            
            // Auto-generate double-entry Journal Voucher for single invoice
            try {
                const arAccount = allAccounts.find(acc => acc.code === '1030');
                if (arAccount && items.length > 0) {
                    const serial = 'VOUCH-' + Date.now().toString().slice(-6);
                    const { data: vData, error: vErr } = await v1.from("vouchers").insert({
                        fiscal_year_id: fyId,
                        voucher_number: serial,
                        voucher_type: 'JOURNAL',
                        date_ad: dateAd,
                        date_bs: dateBs,
                        narration: 'Billing Invoice - No: ' + invNo,
                        created_by: window.currentUserId
                    }).select();
                    
                    if (!vErr && vData[0]) {
                        const vId = vData[0].id;
                        const voucherItems = [];
                        // Debit Accounts Receivable for net receivable (grandTotal)
                        if (grandTotal > 0) {
                            voucherItems.push({ voucher_id: vId, account_id: arAccount.id, debit_amount: grandTotal, credit_amount: 0 });
                        }
                        // Balance voucher when discount > 0 by debiting Discount/Fee Concession (contra-revenue or misc expense)
                        const appliedDiscount = Math.max(0, subtotal - grandTotal);
                        if (appliedDiscount > 0) {
                            const discAccount = allAccounts.find(acc => acc.code === '5090') || allAccounts.find(acc => acc.code === '4010') || items[0].fee_head_account_id;
                            const discAccId = typeof discAccount === 'object' ? discAccount.id : discAccount;
                            voucherItems.push({ voucher_id: vId, account_id: discAccId, debit_amount: appliedDiscount, credit_amount: 0 });
                        }
                        // Credit corresponding Revenue accounts
                        items.forEach(itm => {
                            voucherItems.push({ voucher_id: vId, account_id: itm.fee_head_account_id, debit_amount: 0, credit_amount: itm.total_amount });
                        });
                        const { error: viErr } = await v1.from("voucher_items").insert(voucherItems);
                        if (viErr) console.warn("Invoice voucher_items insert failed:", viErr.message);
                    }
                }
            } catch (vErr) {
                console.warn("Could not auto-post invoice journal voucher:", vErr);
            }
            
            toast("Invoice generated!");
            closeModal();
            allInvoices = await safeQuery(v1.from("student_invoices").select("id, invoice_number, student_id, fiscal_year_id, month_name_bs, due_date_ad, sub_total, discount_amount, taxable_amount, vat_amount, grand_total, paid_amount, status, date_ad, date_bs").order("created_at", { ascending: false }).limit(100));
            allVouchers = await safeQuery(v1.from("vouchers").select("id, fiscal_year_id, voucher_number, voucher_type, date_ad, date_bs, narration, is_cancelled, created_by, approved_by").order("created_at", { ascending: false }).limit(100));
            renderInvoicesList();
        } catch (err) {
            console.error("Invoice Error:", err);
            toast("Error: " + err.message);
        }
    });
};

window.showBulkInvoiceModal = function() {
    let classes = [...new Set(allStudents.map(s => s.class))].sort((a,b) => a.localeCompare(b, undefined, {numeric: true}));
    if (classes.length === 0) {
        classes = ['Nursery', 'LKG', 'UKG', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
    }

    let classOptions = '';
    classes.forEach(c => {
        classOptions += '<option value="' + c + '">' + c + '</option>';
    });

    let fyOptions = '';
    allFiscalYears.forEach(fy => {
        fyOptions += '<option value="' + fy.id + '">' + fy.year_bs + '</option>';
    });

    let feeOptions = '';
    allAccounts.filter(acc => (acc.account_type === 'INCOME' || acc.account_type === 'REVENUE') && !acc.is_group).forEach(acc => {
        feeOptions += '<option value="' + acc.id + '">' + acc.code + ' - ' + acc.name_en + '</option>';
    });

    const content = '<h3>Bulk Monthly Bill Generator</h3>' +
        '<p style="font-size:0.75rem; color:var(--text-muted); margin-top:4px;">Generate recurring monthly invoices for all students in a class at once.</p>' +
        '<form id="bulk-invoice-form" style="display:flex; flex-direction:column; gap:0.75rem; margin-top:1rem; width:100%; max-width:550px;">' +
        '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Class / Grade</label>' +
        '      <select id="bulk-class" class="input" style="padding:8px;">' + classOptions + '</select>' +
        '    </div>' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Fee Head (Income Account)</label>' +
        '      <select id="bulk-fee-head" class="input" style="padding:8px;">' + feeOptions + '</select>' +
        '    </div>' +
        '  </div>' +
        '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Fiscal Year</label>' +
        '      <select id="bulk-fy" class="input" style="padding:8px;">' + fyOptions + '</select>' +
        '    </div>' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Nepali Month</label>' +
        '      <select id="bulk-month" class="input" style="padding:8px;">' +
        '        <option value="Baishakh">Baishakh</option>' +
        '        <option value="Jestha">Jestha</option>' +
        '        <option value="Asar">Asar</option>' +
        '        <option value="Shrawan">Shrawan</option>' +
        '        <option value="Bhadra">Bhadra</option>' +
        '        <option value="Ashwin">Ashwin</option>' +
        '        <option value="Kartik">Kartik</option>' +
        '        <option value="Mangsir">Mangsir</option>' +
        '        <option value="Poush">Poush</option>' +
        '        <option value="Magh">Magh</option>' +
        '        <option value="Fagun">Fagun</option>' +
        '        <option value="Chaitra">Chaitra</option>' +
        '      </select>' +
        '    </div>' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Date (BS)</label>' +
        '    <input type="text" id="bulk-date-bs" placeholder="YYYY-MM-DD" required class="form-input nepali-date-picker" style="padding:8px;">' +
        '    <input type="hidden" id="bulk-date-ad">' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Billing Description</label>' +
        '    <input type="text" id="bulk-desc" placeholder="e.g. Monthly Tuition Fee" required class="input" style="padding:8px;">' +
        '  </div>' +
        '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Base Amount (Rs.)</label>' +
        '      <input type="number" step="0.01" id="bulk-amount" required placeholder="2500" class="input" style="padding:8px;">' +
        '    </div>' +
        '    <div style="display:flex; flex-direction:column; gap:4px;">' +
        '      <label style="font-size:0.75rem; font-weight:600;">Standard Class Discount (%)</label>' +
        '      <input type="number" step="0.01" id="bulk-discount-pct" value="0.00" class="input" style="padding:8px;">' +
        '    </div>' +
        '  </div>' +
        '  <div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-top:1rem;">' +
        '    <button type="button" class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>' +
        '    <button type="submit" class="btn btn-primary btn-sm">Generate Bulk Bills</button>' +
        '  </div>' +
        '</form>';

    openModal(content);

    const dateAdInput = document.getElementById("bulk-date-ad");
    const dateBsInput = document.getElementById("bulk-date-bs");
    
    // Date Initial conversion
    try {
        const todayAD = new Date().toISOString().split("T")[0];
        dateAdInput.value = todayAD;
        const activeFyObj = resolveFiscalYearForAd(todayAD) || allFiscalYears.find(f => !f.is_closed);
        const fySelectEl = document.getElementById("vouch-fy");
        if (fySelectEl && activeFyObj && activeFyObj.id) {
            fySelectEl.value = String(activeFyObj.id);
        }
        if (window.NepaliFunctions) {
            const parts = todayAD.split("-");
            const bsObj = window.NepaliFunctions.AD2BS({ year: parseInt(parts[0]), month: parseInt(parts[1]), day: parseInt(parts[2]) });
            dateBsInput.value = window.NepaliFunctions.ConvertToDateFormat(bsObj, "YYYY-MM-DD");
        } else {
            dateBsInput.value = "2081-04-01";
        }
    } catch(e) {
        dateBsInput.value = "2081-04-01";
    }

    // Bidirectional Date converting listeners
    dateAdInput.addEventListener("change", function() {
        try {
            if (window.NepaliFunctions) {
                const parts = dateAdInput.value.split("-");
                const bsObj = window.NepaliFunctions.AD2BS({ year: parseInt(parts[0]), month: parseInt(parts[1]), day: parseInt(parts[2]) });
                dateBsInput.value = window.NepaliFunctions.ConvertToDateFormat(bsObj, "YYYY-MM-DD");
            }
        } catch(e) {}
    });

    dateBsInput.addEventListener("change", function() {
        try {
            if (window.NepaliFunctions) {
                const bsVal = dateBsInput.value;
                const adObj = window.NepaliFunctions.BS2AD(window.NepaliFunctions.ConvertToDateObject(bsVal, "YYYY-MM-DD"));
                const adStr = window.NepaliFunctions.ConvertToDateFormat(adObj, "YYYY-MM-DD");
                dateAdInput.value = adStr;
            }
        } catch(e) {}
    });

    // Attach Calendar Datepicker
    setTimeout(() => {
        const dateBsInput = document.getElementById("bulk-date-bs");
        if (dateBsInput && typeof dateBsInput.nepaliDatePicker === "function") {
            dateBsInput.nepaliDatePicker({
                ndpYear: true,
                ndpMonth: true,
                ndpYearCount: 10,
                onChange: function() {
                    try {
                        if (window.NepaliFunctions) {
                            const bsVal = dateBsInput.value;
                            const adObj = window.NepaliFunctions.BS2AD(window.NepaliFunctions.ConvertToDateObject(bsVal, "YYYY-MM-DD"));
                            const adStr = window.NepaliFunctions.ConvertToDateFormat(adObj, "YYYY-MM-DD");
                            document.getElementById("bulk-date-ad").value = adStr;
                        }
                    } catch(e) {}
                }
            });
        }
    }, 100);

    // Form submission
    document.getElementById("bulk-invoice-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const selectedClass = document.getElementById("bulk-class").value;
        const feeHeadId = document.getElementById("bulk-fee-head").value;
        const fyId = document.getElementById("bulk-fy").value;
        const month = document.getElementById("bulk-month").value;
        const dateAd = document.getElementById("bulk-date-ad").value;
        const dateBs = document.getElementById("bulk-date-bs").value;
        const desc = document.getElementById("bulk-desc").value.trim();
        const baseAmount = parseFloat(document.getElementById("bulk-amount").value || 0);
        const discountPct = parseFloat(document.getElementById("bulk-discount-pct").value || 0);

        const targetStudents = allStudents.filter(s => s.class === selectedClass);
        if (targetStudents.length === 0) {
            toast("No students found in Class " + selectedClass);
            return;
        }

        try {
            toast("Generating " + targetStudents.length + " invoices in bulk...", 3000);
            
            const invoiceRows = [];
            const arAccount = allAccounts.find(acc => acc.code === '1030');
            const feeAccount = allAccounts.find(acc => acc.id === feeHeadId);
            
            for (let i = 0; i < targetStudents.length; i++) {
                const student = targetStudents[i];
                const discountAmount = baseAmount * (discountPct / 100);
                const grandTotal = Math.max(0, baseAmount - discountAmount);
                const invNo = 'INV-' + Date.now().toString().slice(-6) + '-' + Math.floor(Math.random()*100);
                
                invoiceRows.push({
                    invoice_number: invNo,
                    student_id: student.id,
                    fiscal_year_id: fyId,
                    month_name_bs: month,
                    due_date_ad: dateAd,
                    sub_total: baseAmount,
                    discount_amount: discountAmount,
                    grand_total: grandTotal,
                    date_ad: dateAd,
                    date_bs: dateBs,
                    status: 'UNPAID'
                });
            }

            // Batch insert invoices
            const { data: insertedInvoices, error: invsErr } = await v1.from("student_invoices").insert(invoiceRows).select();
            if (invsErr) throw invsErr;

            // Generate items & vouchers
            const invoiceItemsRows = [];
            
            for (let i = 0; i < insertedInvoices.length; i++) {
                const inv = insertedInvoices[i];
                invoiceItemsRows.push({
                    invoice_id: inv.id,
                    fee_head_account_id: feeHeadId,
                    description: desc,
                    unit_price: baseAmount,
                    quantity: 1,
                    total_amount: baseAmount
                });

                // Auto-generate voucher
                if (arAccount && feeAccount) {
                    const serial = 'VOUCH-' + Date.now().toString().slice(-6) + '-' + Math.floor(Math.random()*100);
                    const { data: vData, error: vErr } = await v1.from("vouchers").insert({
                        fiscal_year_id: fyId,
                        voucher_number: serial,
                        voucher_type: 'JOURNAL',
                        date_ad: dateAd,
                        date_bs: dateBs,
                        narration: 'Bulk Invoicing - ' + desc + ' - student: ' + targetStudents[i].name,
                        created_by: window.currentUserId
                    }).select();
                    
                    if (!vErr && vData[0]) {
                        const vId = vData[0].id;
                        await v1.from("voucher_items").insert([
                            { voucher_id: vId, account_id: arAccount.id, debit_amount: inv.grand_total, credit_amount: 0 },
                            { voucher_id: vId, account_id: feeAccount.id, debit_amount: 0, credit_amount: inv.grand_total }
                        ]);
                    }
                }
            }

            // Batch insert invoice items
            const { error: itemsErr } = await v1.from("student_invoice_items").insert(invoiceItemsRows);
            if (itemsErr) throw itemsErr;

            toast("✅ Successfully generated " + targetStudents.length + " invoices in bulk!");
            closeModal();
            
            allInvoices = await safeQuery(v1.from("student_invoices").select("id, invoice_number, student_id, fiscal_year_id, month_name_bs, due_date_ad, sub_total, discount_amount, taxable_amount, vat_amount, grand_total, paid_amount, status, date_ad, date_bs").order("created_at", { ascending: false }).limit(100));
            allVouchers = await safeQuery(v1.from("vouchers").select("id, fiscal_year_id, voucher_number, voucher_type, date_ad, date_bs, narration, is_cancelled, created_by, approved_by").order("created_at", { ascending: false }).limit(100));
            renderInvoicesList();
        } catch (err) {
            console.error("Bulk Generation Error:", err);
            toast("Error: " + err.message);
        }
    });
};

window.receiveStudentPayment = function(invoiceId) {
    const inv = allInvoices.find(i => i.id === invoiceId);
    if (!inv) return;
    
    const student = allStudents.find(s => s.id === inv.student_id);
    const studentName = student ? student.name : 'Student';
    
    const outstanding = inv.grand_total - (inv.paid_amount || 0);
    
    const content = '<h3>Receive Student Fee Payment</h3>' +
        '<p style="font-size:0.8rem; color:var(--text-muted); margin-top:4px;">Billing for: <strong>' + studentName + '</strong> (Invoice: ' + inv.invoice_number + ')</p>' +
        '<form id="receive-payment-form" style="display:flex; flex-direction:column; gap:0.75rem; margin-top:1rem;">' +
        '  <div style="display:flex; justify-content:space-between; font-size:0.8rem; font-weight:bold; background:#f8fafc; padding:8px; border-radius:6px;">' +
        '    <span>Outstanding Balance:</span>' +
        '    <span style="color:#ef4444;">Rs. ' + outstanding.toFixed(2) + '</span>' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Amount Paid (Rs.)</label>' +
        '    <input type="number" id="pay-amount" step="0.01" value="' + outstanding.toFixed(2) + '" max="' + outstanding + '" required class="input" style="padding:8px; text-align:right;">' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Payment Mode</label>' +
        '    <select id="pay-mode" class="input" style="padding:8px;">' +
        '      <option value="CASH">CASH</option>' +
        '      <option value="BANK">BANK / DIRECT DEPOSIT</option>' +
        '    </select>' +
        '  </div>' +
        '  <div style="display:flex; flex-direction:column; gap:4px;">' +
        '    <label style="font-size:0.75rem; font-weight:600;">Transaction / Slip Reference</label>' +
        '    <input type="text" id="pay-ref" placeholder="e.g. Voucher or Cash Receipt ID" class="input" style="padding:8px;">' +
        '  </div>' +
        '  <div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-top:1rem;">' +
        '    <button type="button" class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>' +
        '    <button type="submit" class="btn btn-primary btn-sm">Receive Payment</button>' +
        '  </div>' +
        '</form>';
    openModal(content);
    
    document.getElementById("receive-payment-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const payAmount = parseFloat(document.getElementById("pay-amount").value || 0);
        const mode = document.getElementById("pay-mode").value;
        const ref = document.getElementById("pay-ref").value.trim() || 'CASH-COLLECT';
        const receiptNo = 'REC-' + Date.now().toString().slice(-6);
        
        if (payAmount <= 0) {
            toast("Amount must be greater than zero!");
            return;
        }
        
        try {
            toast("Processing payment...", 2000);
            
            const todayAd = new Date().toISOString().split("T")[0];
            const todayBsShort = String(getLocalToday() || todayAd).slice(0, 10);
            const { data: payData, error: payErr } = await v1.from("fee_payments").insert({
                receipt_number: receiptNo,
                student_id: inv.student_id,
                invoice_id: inv.id,
                payment_mode: mode,
                transaction_reference: ref,
                paid_amount: payAmount,
                date_ad: todayAd,
                date_bs: todayBsShort,
                reconciled: true
            }).select();
            if (payErr) throw payErr;
            
            const newPaidAmount = (inv.paid_amount || 0) + payAmount;
            const newStatus = newPaidAmount >= inv.grand_total ? 'PAID' : 'PARTIAL';
            
            const { error: invErr } = await v1.from("student_invoices").update({
                paid_amount: newPaidAmount,
                status: newStatus
            }).eq("id", inv.id);
            if (invErr) throw invErr;
            
            const cashAccount = allAccounts.find(acc => acc.code === '1010') || allAccounts.find(acc => acc.name_en.toLowerCase().includes('cash'));
            const arAccount = allAccounts.find(acc => acc.code === '1030') || allAccounts.find(acc => acc.name_en.toLowerCase().includes('receivable'));
            
            if (cashAccount && arAccount) {
                const { data: vData, error: vErr } = await v1.from("vouchers").insert({
                    fiscal_year_id: inv.fiscal_year_id,
                    voucher_number: receiptNo,
                    voucher_type: 'RECEIPT',
                    date_ad: todayAd,
                    date_bs: todayBsShort,
                    narration: 'Fee payment received from student (Invoice: ' + inv.invoice_number + ')',
                    created_by: window.currentUserId
                }).select();
                
                if (!vErr && vData && vData[0]) {
                    const vId = vData[0].id;
                    const { error: viErr } = await v1.from("voucher_items").insert([
                        { voucher_id: vId, account_id: cashAccount.id, debit_amount: payAmount, credit_amount: 0 },
                        { voucher_id: vId, account_id: arAccount.id, debit_amount: 0, credit_amount: payAmount }
                    ]);
                    if (!viErr) {
                        await v1.from("fee_payments").update({ voucher_id: vId }).eq("id", payData[0].id);
                    }
                }
            }
            
            toast("Fee payment recorded!");
            closeModal();
            allInvoices = await safeQuery(v1.from("student_invoices").select("id, invoice_number, student_id, fiscal_year_id, month_name_bs, due_date_ad, sub_total, discount_amount, taxable_amount, vat_amount, grand_total, paid_amount, status, date_ad, date_bs").order("created_at", { ascending: false }).limit(100));
            allVouchers = await safeQuery(v1.from("vouchers").select("id, fiscal_year_id, voucher_number, voucher_type, date_ad, date_bs, narration, is_cancelled, created_by, approved_by").order("created_at", { ascending: false }).limit(100));
            renderInvoicesList();
        } catch (err) {
            console.error("Payment error:", err);
            toast("Error: " + err.message);
        }
    });
};

const IRD_COMPLIANCE_KEY = "hg_ird_compliance_v1";
const NEPALI_MONTHS_LIST = ["Baisakh", "Jestha", "Ashad", "Shrawan", "Bhadra", "Ashwin", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"];

function loadIrdComplianceConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(IRD_COMPLIANCE_KEY) || "{}");
    return {
      entityType: raw.entityType || "nonprofit",
      citRate: raw.entityType === "company" ? 25 : 0,
      disallowableAddbacks: Number(raw.disallowableAddbacks || 0),
      poolA: Number(raw.poolA || 0),
      poolB: Number(raw.poolB || 0),
      poolC: Number(raw.poolC || 0),
      poolD: Number(raw.poolD || 0),
      poolE: Number(raw.poolE || 0)
    };
  } catch (_) {
    return { entityType: "nonprofit", citRate: 0, disallowableAddbacks: 0, poolA: 0, poolB: 0, poolC: 0, poolD: 0, poolE: 0 };
  }
}

function getNextNepaliDeadlineLabel(monthKey) {
  if (!monthKey || monthKey === "ALL") return "25th of next Nepali month";
  const parts = String(monthKey).trim().split(/\s+/);
  const yr = parseInt(parts[0], 10);
  const mName = parts[1];
  const idx = NEPALI_MONTHS_LIST.findIndex(m => m.toLowerCase() === String(mName || "").toLowerCase());
  if (!yr || idx === -1) return "25th of next Nepali month";
  const nextIdx = (idx + 1) % 12;
  const nextYr = idx === 11 ? yr + 1 : yr;
  return `${NEPALI_MONTHS_LIST[nextIdx]} 25, ${nextYr} B.S.`;
}

function monthKeyFromBsDate(bsStr) {
  if (!bsStr) return "";
  const seg = String(bsStr).split("-");
  if (seg.length < 2) return "";
  const mNum = parseInt(seg[1], 10);
  if (mNum >= 1 && mNum <= 12) return `${seg[0]} ${NEPALI_MONTHS_LIST[mNum - 1]}`;
  return "";
}

async function collectIrdTdsEntries() {
  const entries = [];
  const voucherIdsFromItems = new Set();

  // 1. Voucher-level Vendor TDS from voucher_items (tds_amount > 0)
  try {
    const tdsItems = await safeFetchAll(
      (s, e) => v1.from("voucher_items").select("voucher_id, remarks, tds_rate, tds_amount, debit_amount, credit_amount, accounts(name_en), vouchers(date_bs, narration, is_cancelled)").gt("tds_amount", 0).range(s, e),
      "voucher_items"
    );
    (tdsItems || []).forEach(it => {
      if (it.vouchers?.is_cancelled) return;
      voucherIdsFromItems.add(String(it.voucher_id));
      const tdsAmt = Number(it.tds_amount || 0);
      const rate = Number(it.tds_rate || 0);
      const grossMatch = String(it.vouchers?.narration || "").match(/Gross Rs\.([\d.]+)/i);
      const gross = grossMatch ? Number(grossMatch[1]) : (rate > 0 ? Math.round((tdsAmt * 100 / rate) * 100) / 100 : tdsAmt);
      const panMatch = String(it.remarks || it.vouchers?.narration || "").match(/PAN[:\s]*(\d{9})/i);
      const dateBs = it.vouchers?.date_bs || "-";
      entries.push({
        source: "vendor",
        irdCode: Number(rate) === 10 ? "11123" : (Number(rate) === 15 ? "11131" : "11211"),
        dateBs,
        monthKey: monthKeyFromBsDate(dateBs) || "General",
        party: it.remarks || it.accounts?.name_en || "Vendor",
        pan: panMatch ? panMatch[1] : "-",
        heading: `Sec. 88/89 Vendor TDS (${rate}%)`,
        gross,
        rate,
        tdsAmount: tdsAmt
      });
    });
  } catch (_) {}

  // 2. Expenditures with embedded [TDS x% | Gross Rs.Y | TDS Rs.Z] tag (not already in voucher_items)
  (allExpenditures || []).forEach(e => {
    if (e.status === "voided" || e.status === "reversal") return;
    if (e.voucher_id && voucherIdsFromItems.has(String(e.voucher_id))) return;
    const m = String(e.description || "").match(/\[TDS\s*([\d.]+)%\s*\|\s*Gross\s*Rs\.([\d.]+)\s*\|\s*TDS\s*Rs\.([\d.]+)(?:[^\]]*\|\s*PAN\s*(\d{9}))?\]/i);
    if (!m) return;
    const rate = Number(m[1] || 0);
    const gross = Number(m[2] || 0);
    const tdsAmt = Number(m[3] || 0);
    const dateBs = e.date_bs || toBsDateStr((e.date || "").split("T")[0]);
    entries.push({
      source: "vendor",
      irdCode: Number(rate) === 10 ? "11123" : (Number(rate) === 15 ? "11131" : "11211"),
      dateBs,
      monthKey: monthKeyFromBsDate(dateBs) || "General",
      party: e.paid_to || e.category || "Vendor",
      pan: e.vendor_pan || m[4] || "-",
      heading: `Sec. 88/89 Vendor TDS (${rate}%)`,
      gross,
      rate,
      tdsAmount: tdsAmt
    });
  });

  // 3. Staff Salary TDS (Sec. 87) from recorded Salary Vouchers
  (allExpenditures || []).forEach(e => {
    if (e.status === "voided" || e.status === "reversal") return;
    if (e.category !== "Salary" || !String(e.description || "").includes("JSON:")) return;
    try {
      const mHdr = String(e.description).match(/\[Salary Voucher:\s*(\d{4})\s+([^\]]+)\]/);
      const yr = mHdr ? mHdr[1] : "2083";
      const mon = mHdr ? mHdr[2].trim() : "Current";
      const parsed = JSON.parse(String(e.description).substring(String(e.description).indexOf("JSON:") + 5));
      const mIdx = NEPALI_MONTHS_LIST.findIndex(x => x.toLowerCase() === mon.toLowerCase());
      const dateBs = mIdx >= 0 ? `${yr}-${String(mIdx + 1).padStart(2, "0")}-30` : toBsDateStr((e.date || "").split("T")[0]);
      (parsed.rows || []).forEach(r => {
        const tax = Number(r.tax || 0);
        if (tax <= 0) return;
        const gross = Number(r.grandTotal || r.grossEarnings || r.basic || 0);
        entries.push({
          source: "salary",
          irdCode: "11112",
          dateBs,
          monthKey: `${yr} ${mon}`,
          party: r.name || "Staff",
          pan: r.pan || "-",
          heading: "Sec. 87 Salary TDS (11112)",
          gross,
          rate: gross > 0 ? Math.round((tax / gross) * 1000) / 10 : 1,
          tdsAmount: tax
        });
      });
    } catch (_) {}
  });

  return entries.sort((a, b) => String(b.dateBs).localeCompare(String(a.dateBs)));
}

window.renderTdsSettings = renderTdsSettings;
async function renderTdsSettings() {
    const tdsBody = document.getElementById("tds-ledger-rows");
    const fyBody = document.getElementById("fy-list-rows");
    const summaryBox = document.getElementById("tds-monthly-summary");
    const monthFilterEl = document.getElementById("tds-month-filter");
    if (!tdsBody || !fyBody) return;
    
    tdsBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:10px;"><div class="spinner" style="margin:0 auto;"></div></td></tr>';
    const renderFyRows = (rows) => {
        if (!rows || rows.length === 0) {
            fyBody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:10px; color:var(--text-muted);">No fiscal years found.</td></tr>';
            return;
        }
        fyBody.innerHTML = [...rows].sort((a, b) => String(b.year_bs || "").localeCompare(String(a.year_bs || ""))).map(fy => {
            const status = fy.is_closed
                ? '<span class="badge badge-danger" style="background:#fee2e2; color:#ef4444; border-radius:4px; padding:2px 6px; font-size:0.65rem;">Closed</span>'
                : '<span class="badge badge-success" style="background:#d1fae5; color:#059669; border-radius:4px; padding:2px 6px; font-size:0.65rem;">Active</span>';
            const fyIdEsc = escapeHtml(String(fy.id));
            const toggleBtn = fy.is_closed
                ? `<button type="button" class="btn-secondary" style="font-size:0.65rem; padding:2px 6px; margin-left:4px;" onclick="window.toggleFiscalYearClosed('${fyIdEsc}', false)">Reopen</button>`
                : `<button type="button" class="btn-secondary" style="font-size:0.65rem; padding:2px 6px; margin-left:4px;" onclick="window.toggleFiscalYearClosed('${fyIdEsc}', true)">Close</button>`;
            return `<tr style="border-bottom:1px solid var(--border);">
                <td style="padding:6px; font-weight:600;">${escapeHtml(fy.year_bs)}</td>
                <td style="padding:6px;">${escapeHtml(formatDateLabel(fy.start_date_ad))}</td>
                <td style="padding:6px;">${escapeHtml(formatDateLabel(fy.end_date_ad))}</td>
                <td style="padding:6px; white-space:nowrap;">${status}${toggleBtn}</td>
            </tr>`;
        }).join("");
    };
    if (allFiscalYears && allFiscalYears.length > 0) renderFyRows(allFiscalYears);
    else fyBody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:10px;"><div class="spinner" style="margin:0 auto;"></div></td></tr>';
    
    // 1. Fetch & Render IRD TDS Items (Vendor + Salary)
    try {
        const allEntries = await collectIrdTdsEntries();
        const months = Array.from(new Set(allEntries.map(e => e.monthKey).filter(Boolean)));
        const currentFilter = monthFilterEl ? monthFilterEl.value : "ALL";
        if (monthFilterEl) {
            monthFilterEl.innerHTML = `<option value="ALL">All Months (${allEntries.length})</option>` +
                months.map(mk => `<option value="${escapeHtml(mk)}" ${currentFilter === mk ? "selected" : ""}>${escapeHtml(mk)}</option>`).join("");
        }
        const selectedMonth = monthFilterEl ? monthFilterEl.value : "ALL";
        const filtered = selectedMonth === "ALL" ? allEntries : allEntries.filter(e => e.monthKey === selectedMonth);
        window._lastIrdTdsRows = filtered;

        const salaryTds = filtered.filter(e => e.source === "salary").reduce((s, e) => s + e.tdsAmount, 0);
        const vendorTds = filtered.filter(e => e.source === "vendor").reduce((s, e) => s + e.tdsAmount, 0);
        const totalTds = salaryTds + vendorTds;
        const deadlineText = getNextNepaliDeadlineLabel(selectedMonth !== "ALL" ? selectedMonth : months[0]);
        if (summaryBox) {
            summaryBox.innerHTML = `
              <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:0.55rem 0.75rem;">
                <div style="font-size:0.65rem; font-weight:700; color:#1d4ed8; text-transform:uppercase;">Salary TDS · Code 11112 (Sec. 87)</div>
                <div style="font-size:1rem; font-weight:800; color:#1e3a8a;">Rs. ${salaryTds.toLocaleString(undefined,{maximumFractionDigits:2})}</div>
              </div>
              <div style="background:#fef3c7; border:1px solid #fde68a; border-radius:8px; padding:0.55rem 0.75rem;">
                <div style="font-size:0.65rem; font-weight:700; color:#92400e; text-transform:uppercase;">Vendor TDS · Code 11211/23 (Sec. 88/89)</div>
                <div style="font-size:1rem; font-weight:800; color:#78350f;">Rs. ${vendorTds.toLocaleString(undefined,{maximumFractionDigits:2})}</div>
              </div>
              <div style="background:#fee2e2; border:1px solid #fecaca; border-radius:8px; padding:0.55rem 0.75rem;">
                <div style="font-size:0.65rem; font-weight:700; color:#b91c1c; text-transform:uppercase;">Total IRD TDS Payable</div>
                <div style="font-size:1rem; font-weight:800; color:#991b1b;">Rs. ${totalTds.toLocaleString(undefined,{maximumFractionDigits:2})}</div>
              </div>
              <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:0.55rem 0.75rem;">
                <div style="font-size:0.65rem; font-weight:700; color:#475569; text-transform:uppercase;">e-TDS Deposit Deadline</div>
                <div style="font-size:0.82rem; font-weight:700; color:#0f172a; margin-top:2px;">${escapeHtml(deadlineText)}</div>
              </div>
            `;
        }

        if (filtered.length === 0) {
            tdsBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:10px; color:var(--text-muted);">No TDS transactions recorded yet.</td></tr>';
        } else {
            tdsBody.innerHTML = filtered.map(item => `<tr style="border-bottom:1px solid var(--border);">
                <td style="padding:6px;">${escapeHtml(item.dateBs)}</td>
                <td style="padding:6px;"><strong>${escapeHtml(item.party)}</strong><div style="font-size:0.68rem; color:var(--text-muted);">PAN: ${escapeHtml(item.pan)} · IRD ${escapeHtml(item.irdCode || "11211")}</div></td>
                <td style="padding:6px; font-size:0.75rem;">${escapeHtml(item.heading)}</td>
                <td style="padding:6px; text-align:right;">रू ${item.gross.toFixed(2)}</td>
                <td style="padding:6px; text-align:right;">${item.rate}%</td>
                <td style="padding:6px; text-align:right; font-weight:700; color:#dc2626;">रू ${item.tdsAmount.toFixed(2)}</td>
            </tr>`).join("");
        }
    } catch(err) {
        tdsBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:10px; color:#ef4444;">Error: ${escapeHtml(err.message)}</td></tr>`;
    }

    // 2. Fetch & Render Fiscal Years
    try {
        const { data: fyData, error: fyErr } = await v1.from("fiscal_years")
            .select("*")
            .order("year_bs", { ascending: false });
        if (fyErr) throw fyErr;
        if (fyData && fyData.length) allFiscalYears = fyData;
        renderFyRows(fyData);
    } catch(err) {
        if (!allFiscalYears || allFiscalYears.length === 0) {
            fyBody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:10px; color:#ef4444;">Error: ${escapeHtml(err.message)}</td></tr>`;
        }
    }
}

window.exportTdsToExcel = async function () {
    const rows = window._lastIrdTdsRows && window._lastIrdTdsRows.length ? window._lastIrdTdsRows : await collectIrdTdsEntries();
    if (!rows || rows.length === 0) {
        toast("No Salary or Vendor TDS rows available to export.");
        return;
    }
    if (typeof XLSX === "undefined") {
        toast("Excel export library not loaded.");
        return;
    }
    const schoolPan = window.AcctEngine?.getCachedPan?.() || "Not Set";
    const annexRows = rows.map((r, i) => ({
        "S.N.": i + 1,
        "School PAN": schoolPan,
        "IRD Revenue Code": r.irdCode || (r.source === "salary" ? "11112" : "11211"),
        "Nepali Month": r.monthKey,
        "Payment Date (BS)": r.dateBs,
        "Deductee PAN": r.pan,
        "Deductee Name": r.party,
        "IRD Section / Heading": r.heading,
        "Gross Payment (Rs.)": r.gross,
        "TDS Rate (%)": r.rate,
        "TDS Withheld (Rs.)": r.tdsAmount
    }));
    const monthTotals = {};
    rows.forEach(r => {
        if (!monthTotals[r.monthKey]) monthTotals[r.monthKey] = { month: r.monthKey, salaryTds: 0, vendorTds: 0, totalTds: 0, deadline: getNextNepaliDeadlineLabel(r.monthKey) };
        if (r.source === "salary") monthTotals[r.monthKey].salaryTds += r.tdsAmount;
        else monthTotals[r.monthKey].vendorTds += r.tdsAmount;
        monthTotals[r.monthKey].totalTds += r.tdsAmount;
    });
    const summaryRows = Object.values(monthTotals).map(m => ({
        "School PAN": schoolPan,
        "Nepali Month": m.month,
        "Salary TDS Sec 87 [11112] (Rs.)": Math.round(m.salaryTds * 100) / 100,
        "Vendor TDS Sec 88/89 [11211/23] (Rs.)": Math.round(m.vendorTds * 100) / 100,
        "Total IRD Deposit (Rs.)": Math.round(m.totalTds * 100) / 100,
        "Statutory Deadline (25th)": m.deadline
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), "eTDS_Monthly_Summary");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(annexRows), "eTDS_Deductee_Annex");
    XLSX.writeFile(wb, `HGES_IRD_eTDS_Annex_${getLocalToday()}.xlsx`);
    toast("✅ IRD e-TDS Annex exported to Excel!");
};

window.openDepositTdsModal = function () {
    const todayBs = toBsDateStr(getLocalToday());
    const pendingTds = (window._lastIrdTdsRows || []).reduce((s, r) => s + Number(r.tdsAmount || 0), 0);
    openModal(`
      <div class="modal-handle"></div>
      <p class="modal-title">🏦 Deposit TDS to Nepal IRD (Revenue Office)</p>
      <p style="font-size:0.78rem; color:var(--text-muted); margin-bottom:0.85rem;">Posts a balanced <strong>PAYMENT</strong> voucher: Dr 2010 (TDS Payable) / Cr Bank or Cash.</p>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
        <div class="form-group">
          <label class="form-label">TDS Amount (Rs.)</label>
          <input type="number" id="dep-tds-amount" class="form-input" value="${Math.round(pendingTds * 100) / 100}" step="0.01">
        </div>
        <div class="form-group">
          <label class="form-label">Deposit Date (B.S.)</label>
          <input type="text" id="dep-tds-date-bs" class="form-input nepali-date-picker" value="${escapeHtml(todayBs)}">
        </div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
        <div class="form-group">
          <label class="form-label">Payment Mode</label>
          <select id="dep-tds-method" class="form-input">
            <option value="Bank Transfer">Bank Voucher / ConnectIPS</option>
            <option value="Cheque">Cheque</option>
            <option value="Cash">Cash</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">e-TDS Submission No. / EBP</label>
          <input type="text" id="dep-tds-ref" class="form-input" placeholder="e.g. IRD-2083-012345">
        </div>
      </div>
      <button class="btn btn-primary btn-block" onclick="window.submitTdsDeposit()">Post TDS Deposit Voucher</button>
      <button class="btn btn-ghost btn-block" style="margin-top:0.5rem;" onclick="window.closeModal()">Cancel</button>
    `);
};

window.submitTdsDeposit = async function () {
    const amount = Number(document.getElementById("dep-tds-amount")?.value || 0);
    const dateBsRaw = document.getElementById("dep-tds-date-bs")?.value || getLocalToday();
    const method = document.getElementById("dep-tds-method")?.value || "Bank Transfer";
    const ref = (document.getElementById("dep-tds-ref")?.value || "").trim();
    if (!amount || amount <= 0) { toast("Enter a valid TDS remittance amount."); return; }
    const { bsStr, adStr } = getBsAdPair(dateBsRaw);
    const tdsAcc = (allAccounts || []).find(a => a.code === "2010");
    const payCode = method === "Cash" ? "1010" : "1020";
    const payAcc = (allAccounts || []).find(a => a.code === payCode) || (allAccounts || []).find(a => a.code === "1010");
    if (!tdsAcc || !payAcc) { toast("Accounts 2010 or 1010/1020 missing in Chart of Accounts."); return; }
    const narration = `IRD e-TDS Remittance (${method})${ref ? " Ref: " + ref : ""}`;
    try {
        if (window.AcctEngine && typeof window.AcctEngine.postVoucher === "function" && window.AcctEngine.ledgerReady()) {
            await window.AcctEngine.postVoucher({
                type: "PAYMENT",
                dateAd: adStr,
                dateBs: bsStr,
                narration,
                items: [
                    { account_id: tdsAcc.id, debit: amount, credit: 0, remarks: ref || "IRD TDS Remittance" },
                    { account_id: payAcc.id, debit: 0, credit: amount, remarks: method }
                ],
                sourceType: "tds_remittance"
            });
        } else {
            const fy = resolveFiscalYearForAd(adStr);
            if (!fy) throw new Error("Configure Fiscal Year first.");
            const { data: vData, error: vErr } = await v1.from("vouchers").insert({
                fiscal_year_id: fy.id, voucher_number: "TDS-" + Date.now().toString().slice(-6),
                voucher_type: "PAYMENT", date_ad: adStr, date_bs: bsStr, narration, created_by: window.currentUserId
            }).select();
            if (vErr) throw vErr;
            await v1.from("voucher_items").insert([
                { voucher_id: vData[0].id, account_id: tdsAcc.id, debit_amount: amount, credit_amount: 0, remarks: ref || "IRD TDS Remittance" },
                { voucher_id: vData[0].id, account_id: payAcc.id, debit_amount: 0, credit_amount: amount, remarks: method }
            ]);
        }
        toast(`✅ Posted TDS deposit of Rs. ${amount.toLocaleString()} to IRD!`);
        closeModal();
        await loadInitialData();
        if (typeof renderTdsSettings === "function") await renderTdsSettings();
    } catch (e) {
        toast("Error: " + (e.message || e));
    }
};

window.openIrdComplianceModal = async function () {
    const cfg = loadIrdComplianceConfig();
    const schoolPan = window.AcctEngine?.getCachedPan?.() || "Not Set (configure in Accounts Controls)";
    const activeFy = (allFiscalYears || []).find(f => !f.is_closed) || (allFiscalYears || [])[0] || null;
    let acctSurplus = 0;
    try {
        const vItemsRaw = await safeFetchAll(
            (s, e) => v1.from("voucher_items").select("debit_amount, credit_amount, accounts(account_type), vouchers(date_ad, is_cancelled)").range(s, e),
            "voucher_items"
        );
        (vItemsRaw || []).forEach(it => {
            if (!it.vouchers || it.vouchers.is_cancelled || !it.accounts) return;
            if (activeFy && activeFy.start_date_ad && it.vouchers.date_ad < activeFy.start_date_ad) return;
            if (activeFy && activeFy.end_date_ad && it.vouchers.date_ad > activeFy.end_date_ad) return;
            if (it.accounts.account_type === "INCOME" || it.accounts.account_type === "REVENUE") acctSurplus += Number(it.credit_amount || 0) - Number(it.debit_amount || 0);
            if (it.accounts.account_type === "EXPENSE") acctSurplus -= Number(it.debit_amount || 0) - Number(it.credit_amount || 0);
        });
    } catch (_) {}
    if (Math.abs(acctSurplus) < 0.01 && (!allVouchers || allVouchers.length === 0)) {
        const billed = (allFees || []).filter(f => f.status !== "voided" && f.status !== "reversal").reduce((s, f) => s + Number(f.total_fee || 0), 0);
        const spent = (allExpenditures || []).filter(e => e.status !== "voided" && e.status !== "reversal").reduce((s, e) => s + Number(e.amount || 0), 0);
        acctSurplus = billed - spent;
    }

    const depA = Math.round(cfg.poolA * 0.05 * 100) / 100;
    const depB = Math.round(cfg.poolB * 0.25 * 100) / 100;
    const depC = Math.round(cfg.poolC * 0.20 * 100) / 100;
    const depD = Math.round(cfg.poolD * 0.15 * 100) / 100;
    const depE = Math.round(cfg.poolE * 0.20 * 100) / 100;
    const totalDep = depA + depB + depC + depD + depE;
    const taxableIncome = cfg.entityType === "nonprofit" ? 0 : Math.max(0, acctSurplus + cfg.disallowableAddbacks - totalDep);
    const estCit = cfg.entityType === "company" ? Math.round(taxableIncome * 0.25 * 100) / 100 : 0;

    openModal(`
      <div class="modal-handle"></div>
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem; padding-right:2.75rem;">
        <div>
          <h2 style="margin:0; font-size:1.1rem; font-weight:800; color:var(--primary);">🇳🇵 Nepal IRD Compliance &amp; Pool A–E Depreciation</h2>
          <p style="margin:2px 0 0; font-size:0.74rem; color:var(--text-muted);">School PAN: <strong>${escapeHtml(schoolPan)}</strong> &bull; FY ${escapeHtml(activeFy ? activeFy.year_bs : "2083/84")} &bull; Tuition Fees: VAT Exempt</p>
        </div>
        <div style="display:flex; gap:0.4rem;">
          <button class="btn btn-sm btn-ghost" onclick="window.exportPoolDepExcel()">📥 Export Schedule</button>
          <button class="btn btn-sm btn-primary" onclick="window.switchTab('accounting'); window.switchAccountingSubTab('settings'); window.closeModal();">e-TDS Register</button>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem; margin-bottom:0.75rem;">
        <div class="form-group" style="margin:0;">
          <label class="form-label">School Legal &amp; IRD Entity Status</label>
          <select id="ird-entity-type" class="form-input">
            <option value="nonprofit" ${cfg.entityType === "nonprofit" ? "selected" : ""}>Trust / Guthi / Sec. 166 Non-Profit (Sec. 10 Exempt — 0% CIT)</option>
            <option value="company" ${cfg.entityType === "company" ? "selected" : ""}>Private / Company School (25% Corporate Income Tax)</option>
          </select>
        </div>
        <div class="form-group" style="margin:0;">
          <label class="form-label">Tax Disallowable Add-backs (Sec. 21(2) Cash &gt; 25k / No PAN)</label>
          <input type="number" id="ird-addbacks" class="form-input" value="${cfg.disallowableAddbacks}">
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem; margin-bottom:0.75rem;">
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:0.6rem; font-size:0.74rem;">
          <div style="font-weight:800; color:var(--primary); margin-bottom:3px;">📅 Sec. 94 Advance Tax Schedule</div>
          ${cfg.entityType === "company" ? `
            <div>Poush End (40%): <strong>Rs. ${Math.round(estCit * 0.4).toLocaleString()}</strong></div>
            <div>Chaitra End (70% cum.): <strong>Rs. ${Math.round(estCit * 0.7).toLocaleString()}</strong></div>
            <div>Ashad End (100% cum.): <strong>Rs. ${estCit.toLocaleString()}</strong></div>
          ` : `<div style="color:#15803d; font-weight:600;">Not applicable (Sec. 10 Exempt Non-Profit)</div>`}
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:0.6rem; font-size:0.74rem;">
          ${(() => {
            const totalStu = (allStudents || []).length || 0;
            const reqPct = totalStu > 800 ? 15 : (totalStu > 500 ? 12 : 10);
            const reqSlots = Math.ceil((totalStu * reqPct) / 100);
            const facPrefs = (typeof loadSchoolFacilities === "function" ? loadSchoolFacilities().studentPrefs : {}) || {};
            const schCount = Object.values(facPrefs).filter(p => Number(p?.scholarshipPct || 0) > 0 || Number(p?.scholarshipFixed || 0) > 0).length;
            const ok = totalStu === 0 || schCount >= reqSlots;
            return `<div style="font-weight:800; color:var(--primary); margin-bottom:3px;">🎓 Palika Scholarship Quota (${reqPct}%)</div>
              <div>Total Students: <strong>${totalStu}</strong> (Req: ${reqSlots} slots)</div>
              <div>Granted: <strong style="color:${ok ? "#15803d" : "#b45309"};">${schCount} student(s)</strong> ${ok ? "✅ Compliant" : "⚠️ Below Quota"}</div>`;
          })()}
        </div>
      </div>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:0.75rem; margin-bottom:0.75rem;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.4rem;">
          <div style="font-size:0.75rem; font-weight:800; color:var(--primary);">Income Tax Act Schedule-2 — Pool A–E Diminishing Balance Depreciation Base (Rs.)</div>
          <button class="btn btn-sm btn-ghost" onclick="window.exportVatPurchaseRegisterExcel && window.exportVatPurchaseRegisterExcel()">📑 VAT Purchase Register</button>
        </div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:0.5rem; font-size:0.78rem;">
          <div><label class="form-label">Pool A Buildings (5%)</label><input type="number" id="ird-pool-a" class="form-input" value="${cfg.poolA}"></div>
          <div><label class="form-label">Pool B Computers/Office (25%)</label><input type="number" id="ird-pool-b" class="form-input" value="${cfg.poolB}"></div>
          <div><label class="form-label">Pool C School Vehicles (20%)</label><input type="number" id="ird-pool-c" class="form-input" value="${cfg.poolC}"></div>
          <div><label class="form-label">Pool D Lab/Equipment (15%)</label><input type="number" id="ird-pool-d" class="form-input" value="${cfg.poolD}"></div>
          <div><label class="form-label">Pool E Software/Intang. (20%)</label><input type="number" id="ird-pool-e" class="form-input" value="${cfg.poolE}"></div>
        </div>
      </div>

      <div style="background:${cfg.entityType === "company" ? "#fef3c7" : "#dcfce7"}; border-radius:8px; padding:0.75rem; margin-bottom:0.85rem; font-size:0.8rem;">
        <div style="display:flex; justify-content:space-between; margin-bottom:3px;"><span>Net Accounting Surplus (Active FY):</span><strong>Rs. ${Math.round(acctSurplus).toLocaleString()}</strong></div>
        <div style="display:flex; justify-content:space-between; margin-bottom:3px;"><span>Total IRD Pool A–E Depreciation Deduction:</span><strong>Rs. ${Math.round(totalDep).toLocaleString()}</strong></div>
        <div style="display:flex; justify-content:space-between; margin-bottom:3px;"><span>Assessable / Taxable Income:</span><strong>Rs. ${Math.round(taxableIncome).toLocaleString()}</strong></div>
        <div style="display:flex; justify-content:space-between; padding-top:4px; border-top:1px solid rgba(0,0,0,0.1); font-weight:800; font-size:0.88rem;">
          <span>Estimated Corporate Income Tax (${cfg.entityType === "company" ? "25%" : "0% Sec. 10 Exempt"}):</span>
          <span>Rs. ${estCit.toLocaleString()}</span>
        </div>
      </div>

      <button class="btn btn-primary btn-block" onclick="window.saveIrdComplianceSettings()">Save &amp; Recalculate IRD Schedule</button>
      <button class="btn btn-ghost btn-block" style="margin-top:0.5rem;" onclick="window.closeModal()">Close</button>
    `);
};

async function syncSystemConfigRow(paidToKey, payloadObj) {
    try {
        const uid = window.currentUserProfile?.id || window.currentUserId || null;
        const jsonStr = JSON.stringify(payloadObj);
        const { data: existing } = await v1.from("expenditures").select("id").eq("category", "Staff Config").eq("paid_to", paidToKey).limit(1).maybeSingle();
        if (existing && existing.id) {
            await v1.from("expenditures").update({ amount: 0, description: jsonStr }).eq("id", existing.id);
        } else {
            await v1.from("expenditures").insert({ category: "Staff Config", amount: 0, paid_to: paidToKey, description: jsonStr, recorded_by: uid, date: new Date().toISOString() });
        }
    } catch (_) {}
}

window.saveIrdComplianceSettings = async function () {
    const payload = {
        entityType: document.getElementById("ird-entity-type")?.value || "nonprofit",
        disallowableAddbacks: Number(document.getElementById("ird-addbacks")?.value || 0),
        poolA: Number(document.getElementById("ird-pool-a")?.value || 0),
        poolB: Number(document.getElementById("ird-pool-b")?.value || 0),
        poolC: Number(document.getElementById("ird-pool-c")?.value || 0),
        poolD: Number(document.getElementById("ird-pool-d")?.value || 0),
        poolE: Number(document.getElementById("ird-pool-e")?.value || 0)
    };
    localStorage.setItem(IRD_COMPLIANCE_KEY, JSON.stringify(payload));
    await syncSystemConfigRow("IRD Compliance Config", payload);
    toast("✅ IRD Compliance & Pool A–E schedule saved!");
    await window.openIrdComplianceModal();
};

window.exportVatPurchaseRegisterExcel = function () {
    if (typeof XLSX === "undefined") { toast("Excel library not loaded."); return; }
    const vatExpenses = (allExpenditures || []).filter(e => {
        if (isSystemConfigRow(e) || e.status === "voided" || e.status === "reversal") return false;
        return /VAT\s*Rs\.|13%\s*VAT/i.test(String(e.description || "")) || Number(e.vat_amount || 0) > 0;
    });
    const rows = vatExpenses.map((e, i) => {
        const vatMatch = String(e.description || "").match(/VAT\s*Rs\.([\d.]+)/i);
        const grossMatch = String(e.description || "").match(/Gross\s*Rs\.([\d.]+)/i);
        const gross = grossMatch ? Number(grossMatch[1]) : Number(e.amount || 0);
        const vatAmt = vatMatch ? Number(vatMatch[1]) : (Number(e.vat_amount || 0) || Math.round((gross - gross / 1.13) * 100) / 100);
        const taxableAmt = Math.round((gross - vatAmt) * 100) / 100;
        const adStr = String(e.date || "").split("T")[0];
        return {
            "S.N.": i + 1,
            "Date (B.S.)": e.date_bs || toBsDateStr(adStr),
            "Bill No.": e.bill_number || "-",
            "Vendor Name": e.vendor_name || e.paid_to || "-",
            "Vendor PAN": e.vendor_pan || "-",
            "Category": e.category || "-",
            "Taxable Purchase (Rs.)": taxableAmt,
            "VAT 13% (Rs.)": vatAmt,
            "Total Invoice (Rs.)": gross
        };
    });
    if (rows.length === 0) {
        rows.push({ "S.N.": "-", "Date (B.S.)": "-", "Bill No.": "-", "Vendor Name": "No 13% VAT purchases logged", "Vendor PAN": "-", "Category": "-", "Taxable Purchase (Rs.)": 0, "VAT 13% (Rs.)": 0, "Total Invoice (Rs.)": 0 });
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "VAT_Purchase_Register");
    XLSX.writeFile(wb, `HGES_VAT_Purchase_Register_${getLocalToday()}.xlsx`);
    toast("✅ VAT Purchase Register exported!");
};

window.exportPoolDepExcel = function () {
    if (typeof XLSX === "undefined") { toast("Excel library not loaded."); return; }
    const cfg = loadIrdComplianceConfig();
    const rows = [
        { Pool: "Pool A", Asset_Class: "Buildings & Structures", Rate_Pct: 5, Base_WDV: cfg.poolA, Tax_Dep: Math.round(cfg.poolA * 5) / 100, Closing_WDV: Math.round(cfg.poolA * 95) / 100 },
        { Pool: "Pool B", Asset_Class: "Computers, Office Equipment & Furniture", Rate_Pct: 25, Base_WDV: cfg.poolB, Tax_Dep: Math.round(cfg.poolB * 25) / 100, Closing_WDV: Math.round(cfg.poolB * 75) / 100 },
        { Pool: "Pool C", Asset_Class: "Automobiles & School Buses", Rate_Pct: 20, Base_WDV: cfg.poolC, Tax_Dep: Math.round(cfg.poolC * 20) / 100, Closing_WDV: Math.round(cfg.poolC * 80) / 100 },
        { Pool: "Pool D", Asset_Class: "Lab Equipment & Plant Machinery", Rate_Pct: 15, Base_WDV: cfg.poolD, Tax_Dep: Math.round(cfg.poolD * 15) / 100, Closing_WDV: Math.round(cfg.poolD * 85) / 100 },
        { Pool: "Pool E", Asset_Class: "Software & Intangible Assets", Rate_Pct: 20, Base_WDV: cfg.poolE, Tax_Dep: Math.round(cfg.poolE * 20) / 100, Closing_WDV: Math.round(cfg.poolE * 80) / 100 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "IRD_Pool_AE_Dep");
    XLSX.writeFile(wb, `HGES_IRD_Depreciation_Schedule_${getLocalToday()}.xlsx`);
    toast("✅ IRD Pool A–E Depreciation Schedule exported!");
};

window.saveFiscalYear = async function(event) {
    if (event) event.preventDefault();
    const yearBs = document.getElementById("fy-year-bs")?.value.trim();
    const startBs = document.getElementById("fy-start-bs")?.value.trim() || document.getElementById("fy-start-ad")?.value.trim();
    const endBs = document.getElementById("fy-end-bs")?.value.trim() || document.getElementById("fy-end-ad")?.value.trim();
    
    if (!yearBs || !startBs || !endBs) {
        toast("Please fill all required fields.");
        return;
    }

    let startAd = startBs;
    let endAd = endBs;
    if (window.NepaliFunctions) {
        try {
            if (parseInt(startBs.split("-")[0]) > 2050) {
                startAd = window.NepaliFunctions.BS2AD(startBs, "YYYY-MM-DD", "YYYY-MM-DD") || startBs;
            }
            if (parseInt(endBs.split("-")[0]) > 2050) {
                endAd = window.NepaliFunctions.BS2AD(endBs, "YYYY-MM-DD", "YYYY-MM-DD") || endBs;
            }
        } catch(e) {
            console.warn("Fiscal year date conversion fallback:", e);
        }
    }
    
    try {
        toast("Saving fiscal year...", 2000);
        const { error } = await v1.from("fiscal_years").insert({
            year_bs: yearBs,
            start_date_ad: startAd,
            end_date_ad: endAd,
            is_closed: false
        });
        
        if (error) throw error;
        
        toast("✅ Fiscal Year added successfully!");
        document.getElementById("fy-form")?.reset();
        await loadInitialData();
        if (typeof window.populateFiscalYearSelectors === "function") window.populateFiscalYearSelectors();
        await renderTdsSettings();
    } catch (err) {
        console.error("Save fiscal year error:", err);
        toast("Error: " + err.message);
    }
};

window.toggleFiscalYearClosed = async function(fyId, closeFlag) {
    if (!fyId) return;
    const actionLabel = closeFlag ? "close" : "reopen";
    if (!confirm(`Are you sure you want to ${actionLabel} this Fiscal Year?`)) return;
    try {
        const { error } = await v1.from("fiscal_years").update({ is_closed: !!closeFlag }).eq("id", fyId);
        if (error) throw error;
        toast(closeFlag ? "🔒 Fiscal Year marked as Closed." : "🔓 Fiscal Year reopened.");
        await loadInitialData();
        if (typeof window.populateFiscalYearSelectors === "function") window.populateFiscalYearSelectors();
        await renderTdsSettings();
    } catch (err) {
        toast("Error updating Fiscal Year: " + (err.message || err));
    }
};

window.generateFinancialReport = async function(type) {
    const container = document.getElementById("report-view-container");
    const title = document.getElementById("report-title");
    const content = document.getElementById("report-content");
    if (!container || !title || !content) return;
    
    container.style.display = "block";
    content.innerHTML = '<div style="text-align:center; padding:2rem;"><div class="spinner" style="margin:0 auto 0.5rem;"></div><p style="color:var(--text-muted);">Compiling report from ledger...</p></div>';
    
    let vItemsRaw = [];
    try {
        vItemsRaw = await safeFetchAll(
            (s, e) => v1.from("voucher_items").select("debit_amount, credit_amount, voucher_id, account_id, accounts(code, name_en, account_type), vouchers(date_ad, date_bs, voucher_number, narration, is_cancelled)").range(s, e),
            "voucher_items"
        );
    } catch (error) {
        content.innerHTML = '<div style="padding:1rem; color:#dc2626; background:#fef2f2; border-radius:8px;">⚠️ Error: ' + escapeHtml(error.message || String(error)) + '</div>';
        return;
    }
    
    // Fetch filter date ranges (BS)
    const startBs = document.getElementById("report-start-date-bs")?.value || "2000-01-01";
    const endBs = document.getElementById("report-end-date-bs")?.value || "2099-12-30";
    const fySelect = document.getElementById("acc-report-fy");
    const selectedFy = (fySelect && fySelect.value !== "all") ? (allFiscalYears || []).find(f => String(f.id) === String(fySelect.value)) : null;
    
    // Filter out cancelled vouchers and apply BS/FY date range filter
    const vItems = (vItemsRaw || []).filter(item => {
        if (!item.vouchers || item.vouchers.is_cancelled) return false;
        const vDateBs = item.vouchers.date_bs;
        const vDateAd = item.vouchers.date_ad;
        if (selectedFy) {
            if (vDateAd && selectedFy.start_date_ad && vDateAd < selectedFy.start_date_ad) return false;
            if (vDateAd && selectedFy.end_date_ad && vDateAd > selectedFy.end_date_ad) return false;
        }
        return !vDateBs || (vDateBs >= startBs && vDateBs <= endBs);
    });
    const bsItems = (vItemsRaw || []).filter(item => {
        if (!item.vouchers || item.vouchers.is_cancelled) return false;
        const vDateBs = item.vouchers.date_bs;
        const vDateAd = item.vouchers.date_ad;
        if (selectedFy && selectedFy.end_date_ad && vDateAd && vDateAd > selectedFy.end_date_ad) return false;
        return !vDateBs || vDateBs <= endBs;
    });
    
    const schoolName = document.querySelector('p[style*="color:var(--primary)"]')?.textContent || 'Holy Garden English Secondary School';
    const schoolPan = window.AcctEngine?.getCachedPan?.() || "";
    const panText = schoolPan ? ` &bull; PAN: ${escapeHtml(schoolPan)}` : "";
    const reportDate = formatDateLabel(getLocalToday(), 'full');
    const fyBadge = selectedFy ? `FY ${escapeHtml(selectedFy.year_bs)} &bull; ` : '';
    const headerHtml = '<div style="text-align:center; margin-bottom:1.5rem; padding-bottom:1rem; border-bottom:2px solid var(--primary);">' +
        '<h3 style="margin:0; color:var(--primary); font-size:1.1rem;"><span class="school-name-text">' + escapeHtml(schoolName) + '</span></h3>' +
        '<p style="margin:2px 0; font-size:0.75rem; color:var(--text-muted); font-weight:600;">Byasi, Bhaktapur-2' + panText + '</p>' +
        '<p style="margin:2px 0; font-size:0.7rem; color:var(--text-main); font-weight:700;">' + fyBadge + (type === 'balancesheet' ? 'As of ' + endBs : 'Report Period: ' + startBs + ' to ' + endBs) + ' (BS) &bull; Run Date (मिति): ' + reportDate + '</p>' +
        '</div>';
    
    let reportHtml = '';
    const sheetRows = [];
    
    if (type === 'daybook') {
        title.textContent = "Day Book (दैनिक खाता)";
        const voucherMap = {};
        vItems.forEach(item => {
            const vid = item.voucher_id;
            if (!voucherMap[vid]) {
                voucherMap[vid] = {
                    voucherNo: item.vouchers?.voucher_number || '-',
                    dateAd: item.vouchers?.date_ad || '-',
                    dateBs: item.vouchers?.date_bs || '-',
                    narration: item.vouchers?.narration || '',
                    lines: []
                };
            }
            voucherMap[vid].lines.push(item);
        });
        
        reportHtml = headerHtml +
            '<table style="width:100%; border-collapse:collapse; font-size:0.75rem;">' +
            '<thead><tr style="background:var(--primary); color:white; text-align:left;">' +
            '<th style="padding:8px;">Date (BS)</th>' +
            '<th style="padding:8px;">Voucher No.</th>' +
            '<th style="padding:8px;">Account</th>' +
            '<th style="padding:8px;">Narration</th>' +
            '<th style="padding:8px; text-align:right;">Debit (रू)</th>' +
            '<th style="padding:8px; text-align:right;">Credit (रू)</th>' +
            '</tr></thead><tbody>';
        
        let totalDeb = 0, totalCred = 0;
        const sortedVouchers = Object.values(voucherMap).sort((a,b) => String(a.dateAd).localeCompare(String(b.dateAd)));
        sortedVouchers.forEach((v, vi) => {
            const rowBg = vi % 2 === 0 ? '#ffffff' : '#f8fafc';
            v.lines.forEach((line, li) => {
                const deb = parseFloat(line.debit_amount || 0);
                const cred = parseFloat(line.credit_amount || 0);
                totalDeb += deb; totalCred += cred;
                const accLabel = line.accounts ? `${line.accounts.code} - ${line.accounts.name_en}` : '-';
                sheetRows.push({
                    "Date (BS)": li === 0 ? v.dateBs : "",
                    "Voucher No": li === 0 ? v.voucherNo : "",
                    "Account": accLabel,
                    "Narration": li === 0 ? v.narration : "",
                    "Debit": deb,
                    "Credit": cred
                });
                reportHtml += '<tr style="border-bottom:1px solid #f1f5f9; background:' + rowBg + ';">' +
                    '<td style="padding:6px;">' + (li===0 ? escapeHtml(v.dateBs) : '') + '</td>' +
                    '<td style="padding:6px; font-family:monospace; color:var(--primary);">' + (li===0 ? escapeHtml(v.voucherNo) : '') + '</td>' +
                    '<td style="padding:6px;">' + (line.accounts ? '<strong>' + escapeHtml(line.accounts.code) + '</strong> - ' + escapeHtml(line.accounts.name_en) : '-') + '</td>' +
                    '<td style="padding:6px; color:var(--text-muted); font-size:0.7rem;">' + (li===0 ? escapeHtml(v.narration) : '') + '</td>' +
                    '<td style="padding:6px; text-align:right; font-weight:' + (deb>0?'700':'400') + '; color:' + (deb>0?'#16a34a':'#94a3b8') + ';">' + (deb>0 ? deb.toLocaleString('en-NP',{minimumFractionDigits:2}) : '-') + '</td>' +
                    '<td style="padding:6px; text-align:right; font-weight:' + (cred>0?'700':'400') + '; color:' + (cred>0?'#2563eb':'#94a3b8') + ';">' + (cred>0 ? cred.toLocaleString('en-NP',{minimumFractionDigits:2}) : '-') + '</td>' +
                    '</tr>';
            });
        });
        sheetRows.push({ "Date (BS)": "TOTAL", "Voucher No": "", "Account": "", "Narration": "", "Debit": totalDeb, "Credit": totalCred });
        
        reportHtml += '<tr style="font-weight:800; background:#1e293b; color:white;">' +
            '<td colspan="4" style="padding:8px;">Grand Total</td>' +
            '<td style="padding:8px; text-align:right;">रू ' + totalDeb.toLocaleString('en-NP',{minimumFractionDigits:2}) + '</td>' +
            '<td style="padding:8px; text-align:right;">रू ' + totalCred.toLocaleString('en-NP',{minimumFractionDigits:2}) + '</td>' +
            '</tr></tbody></table>';
        
        const isBalanced = Math.abs(totalDeb - totalCred) < 0.01;
        reportHtml += '<div style="margin-top:0.75rem; padding:0.5rem 1rem; border-radius:6px; background:' + (isBalanced?'#dcfce7':'#fee2e2') + '; color:' + (isBalanced?'#166534':'#991b1b') + '; font-weight:600; font-size:0.8rem;">' +
            (isBalanced ? '✅ Books are balanced!' : '⚠️ Books are NOT balanced! Difference: रू ' + Math.abs(totalDeb-totalCred).toFixed(2)) +
            '</div>';
            
    } else if (type === 'trialbalance') {
        title.textContent = "Trial Balance (सन्तुलन परीक्षण)";
        const accountBalances = {};
        vItems.forEach(item => {
            const accId = item.account_id;
            if (!accountBalances[accId]) {
                accountBalances[accId] = { 
                    code: item.accounts?.code || '?', 
                    name: item.accounts?.name_en || 'Unknown',
                    type: item.accounts?.account_type || '',
                    debit: 0, credit: 0 
                };
            }
            accountBalances[accId].debit += parseFloat(item.debit_amount || 0);
            accountBalances[accId].credit += parseFloat(item.credit_amount || 0);
        });
        
        const typeColors2 = { 'ASSET':'#1d4ed8','LIABILITY':'#92400e','EQUITY':'#065f46','INCOME':'#14532d','EXPENSE':'#991b1b' };
        const sortedBalances = Object.values(accountBalances).sort((a,b) => a.code.localeCompare(b.code, undefined, {numeric:true}));
        
        reportHtml = headerHtml +
            '<table style="width:100%; border-collapse:collapse; font-size:0.75rem;">' +
            '<thead><tr style="background:var(--primary); color:white; text-align:left;">' +
            '<th style="padding:8px;">Code</th><th style="padding:8px;">Account Name</th><th style="padding:8px;">Type</th>' +
            '<th style="padding:8px; text-align:right;">Debit Balance (रू)</th>' +
            '<th style="padding:8px; text-align:right;">Credit Balance (रू)</th>' +
            '</tr></thead><tbody>';
        
        let totalDeb = 0, totalCred = 0;
        sortedBalances.forEach((b, bi) => {
            const netDebit = b.debit > b.credit ? b.debit - b.credit : 0;
            const netCredit = b.credit > b.debit ? b.credit - b.debit : 0;
            totalDeb += netDebit; totalCred += netCredit;
            sheetRows.push({
                "Code": b.code,
                "Account Name": b.name,
                "Type": b.type,
                "Debit Balance": netDebit,
                "Credit Balance": netCredit
            });
            const rowBg = bi%2===0 ? '#ffffff' : '#f8fafc';
            reportHtml += '<tr style="border-bottom:1px solid #f1f5f9; background:'+rowBg+';">' +
                '<td style="padding:6px; font-family:monospace; font-weight:600;">'+escapeHtml(b.code)+'</td>' +
                '<td style="padding:6px;">'+escapeHtml(b.name)+'</td>' +
                '<td style="padding:6px;"><span style="background:#f1f5f9; color:'+(typeColors2[b.type]||'#334155')+'; padding:1px 6px; border-radius:10px; font-size:0.65rem; font-weight:700;">'+escapeHtml(b.type)+'</span></td>' +
                '<td style="padding:6px; text-align:right; font-weight:'+(netDebit>0?'700':'400')+'; color:'+(netDebit>0?'#16a34a':'#94a3b8')+';">'+( netDebit>0 ? netDebit.toLocaleString('en-NP',{minimumFractionDigits:2}) : '-')+'</td>' +
                '<td style="padding:6px; text-align:right; font-weight:'+(netCredit>0?'700':'400')+'; color:'+(netCredit>0?'#2563eb':'#94a3b8')+';">'+( netCredit>0 ? netCredit.toLocaleString('en-NP',{minimumFractionDigits:2}) : '-')+'</td>' +
                '</tr>';
        });
        sheetRows.push({ "Code": "TOTAL", "Account Name": "", "Type": "", "Debit Balance": totalDeb, "Credit Balance": totalCred });
        
        reportHtml += '<tr style="font-weight:800; background:#1e293b; color:white;">' +
            '<td colspan="3" style="padding:8px;">Grand Total</td>' +
            '<td style="padding:8px; text-align:right;">रू '+totalDeb.toLocaleString('en-NP',{minimumFractionDigits:2})+'</td>' +
            '<td style="padding:8px; text-align:right;">रू '+totalCred.toLocaleString('en-NP',{minimumFractionDigits:2})+'</td>' +
            '</tr></tbody></table>';
        
        const balanced = Math.abs(totalDeb-totalCred)<0.01;
        reportHtml += '<div style="margin-top:0.75rem; padding:0.5rem 1rem; border-radius:6px; background:'+(balanced?'#dcfce7':'#fee2e2')+'; color:'+(balanced?'#166534':'#991b1b')+'; font-weight:600; font-size:0.8rem;">'+(balanced?'✅ Trial Balance is balanced!':'⚠️ Trial Balance is NOT balanced! Difference: रू '+Math.abs(totalDeb-totalCred).toFixed(2))+'</div>';
        
    } else if (type === 'profitloss') {
        title.textContent = "Income & Expenditure Statement (आय-व्यय विवरण)";
        
        const incomeAccounts = {};
        const expenseAccounts = {};
        vItems.forEach(item => {
            if (!item.accounts) return;
            const type2 = item.accounts.account_type;
            const key = item.account_id;
            if (type2 === 'INCOME') {
                if (!incomeAccounts[key]) incomeAccounts[key] = { code: item.accounts.code, name: item.accounts.name_en, net: 0 };
                incomeAccounts[key].net += parseFloat(item.credit_amount||0) - parseFloat(item.debit_amount||0);
            } else if (type2 === 'EXPENSE') {
                if (!expenseAccounts[key]) expenseAccounts[key] = { code: item.accounts.code, name: item.accounts.name_en, net: 0 };
                expenseAccounts[key].net += parseFloat(item.debit_amount||0) - parseFloat(item.credit_amount||0);
            }
        });
        
        const sortedIncome = Object.values(incomeAccounts).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}));
        const sortedExpense = Object.values(expenseAccounts).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}));
        const totalIncome = sortedIncome.reduce((s,a) => s + a.net, 0);
        const totalExpense = sortedExpense.reduce((s,a) => s + a.net, 0);
        const surplus = totalIncome - totalExpense;
        
        sortedIncome.forEach(a => sheetRows.push({ "Section": "INCOME", "Code": a.code, "Account": a.name, "Amount": a.net }));
        sortedExpense.forEach(a => sheetRows.push({ "Section": "EXPENSE", "Code": a.code, "Account": a.name, "Amount": a.net }));
        sheetRows.push({ "Section": "NET SURPLUS / DEFICIT", "Code": "", "Account": surplus >= 0 ? "Net Surplus" : "Net Deficit", "Amount": surplus });
        
        const incomeRows = sortedIncome
            .map((a,i) => '<tr style="border-bottom:1px solid #f1f5f9; background:'+(i%2?'#f8fafc':'#fff')+';"><td style="padding:6px;"><strong>'+escapeHtml(a.code)+'</strong></td><td style="padding:6px;">'+escapeHtml(a.name)+'</td><td style="padding:6px; text-align:right; font-weight:700; color:#16a34a;">'+a.net.toLocaleString('en-NP',{minimumFractionDigits:2})+'</td></tr>').join('');
        const expenseRows = sortedExpense
            .map((a,i) => '<tr style="border-bottom:1px solid #f1f5f9; background:'+(i%2?'#f8fafc':'#fff')+';"><td style="padding:6px;"><strong>'+escapeHtml(a.code)+'</strong></td><td style="padding:6px;">'+escapeHtml(a.name)+'</td><td style="padding:6px; text-align:right; font-weight:700; color:#dc2626;">'+a.net.toLocaleString('en-NP',{minimumFractionDigits:2})+'</td></tr>').join('');
        
        reportHtml = headerHtml +
            '<div style="display:grid; grid-template-columns:1fr 1fr; gap:1.5rem;">' +
            '<div><h4 style="margin:0 0 0.5rem; color:#16a34a; font-size:0.9rem; border-bottom:2px solid #16a34a; padding-bottom:4px;">📈 Income (आम्दानी)</h4>' +
            '<table style="width:100%; border-collapse:collapse; font-size:0.75rem;"><thead><tr style="background:#dcfce7; color:#166534;"><th style="padding:6px;">Code</th><th style="padding:6px;">Account</th><th style="padding:6px; text-align:right;">Amount (रू)</th></tr></thead><tbody>' +
            (incomeRows || '<tr><td colspan="3" style="padding:8px; text-align:center; color:var(--text-muted);">No income posted yet</td></tr>') +
            '</tbody><tfoot><tr style="font-weight:800; background:#15803d; color:white;"><td colspan="2" style="padding:6px;">Total Income</td><td style="padding:6px; text-align:right;">'+totalIncome.toLocaleString('en-NP',{minimumFractionDigits:2})+'</td></tr></tfoot></table></div>' +
            '<div><h4 style="margin:0 0 0.5rem; color:#dc2626; font-size:0.9rem; border-bottom:2px solid #dc2626; padding-bottom:4px;">📉 Expenses (खर्च)</h4>' +
            '<table style="width:100%; border-collapse:collapse; font-size:0.75rem;"><thead><tr style="background:#fee2e2; color:#991b1b;"><th style="padding:6px;">Code</th><th style="padding:6px;">Account</th><th style="padding:6px; text-align:right;">Amount (रू)</th></tr></thead><tbody>' +
            (expenseRows || '<tr><td colspan="3" style="padding:8px; text-align:center; color:var(--text-muted);">No expenses posted yet</td></tr>') +
            '</tbody><tfoot><tr style="font-weight:800; background:#dc2626; color:white;"><td colspan="2" style="padding:6px;">Total Expenses</td><td style="padding:6px; text-align:right;">'+totalExpense.toLocaleString('en-NP',{minimumFractionDigits:2})+'</td></tr></tfoot></table></div>' +
            '</div>' +
            '<div style="margin-top:1rem; padding:1rem; border-radius:8px; background:'+(surplus>=0?'#dcfce7':'#fee2e2')+'; border-left:4px solid '+(surplus>=0?'#16a34a':'#dc2626')+';">' +
            '<div style="font-size:0.8rem; color:var(--text-muted); font-weight:700; text-transform:uppercase; letter-spacing:0.05em;">Net '+(surplus>=0?'Surplus (बचत)':'Deficit (घाटा)')+'</div>' +
            '<div style="font-size:1.5rem; font-weight:900; color:'+(surplus>=0?'#15803d':'#dc2626')+';">रू '+Math.abs(surplus).toLocaleString('en-NP',{minimumFractionDigits:2})+'</div>' +
            '</div>';
            
    } else if (type === 'balancesheet') {
        title.textContent = "Balance Sheet (वासलात पत्र)";
        
        const assetAccs = {}, liabAccs = {}, equityAccs = {};
        let cumIncome = 0, cumExpense = 0;
        bsItems.forEach(item => {
            if (!item.accounts) return;
            const t = item.accounts.account_type;
            const key = item.account_id;
            const deb = parseFloat(item.debit_amount||0);
            const cred = parseFloat(item.credit_amount||0);
            if (t === 'ASSET') {
                if (!assetAccs[key]) assetAccs[key] = { code: item.accounts.code, name: item.accounts.name_en, net: 0 };
                assetAccs[key].net += deb - cred;
            } else if (t === 'LIABILITY') {
                if (!liabAccs[key]) liabAccs[key] = { code: item.accounts.code, name: item.accounts.name_en, net: 0 };
                liabAccs[key].net += cred - deb;
            } else if (t === 'EQUITY') {
                if (!equityAccs[key]) equityAccs[key] = { code: item.accounts.code, name: item.accounts.name_en, net: 0 };
                equityAccs[key].net += cred - deb;
            } else if (t === 'INCOME') {
                cumIncome += cred - deb;
            } else if (t === 'EXPENSE') {
                cumExpense += deb - cred;
            }
        });
        const retainedSurplus = cumIncome - cumExpense;
        if (Math.abs(retainedSurplus) >= 0.01) {
            equityAccs["__surplus__"] = { code: "3099", name: "Current Period Surplus / (Deficit)", net: retainedSurplus };
        }
        
        const totalAssets = Object.values(assetAccs).reduce((s,a)=>s + a.net, 0);
        const totalLiab = Object.values(liabAccs).reduce((s,a)=>s + a.net, 0);
        const totalEquity = Object.values(equityAccs).reduce((s,a)=>s + a.net, 0);
        
        Object.values(assetAccs).forEach(a => sheetRows.push({ "Group": "ASSET", "Code": a.code, "Account": a.name, "Balance": a.net }));
        Object.values(liabAccs).forEach(a => sheetRows.push({ "Group": "LIABILITY", "Code": a.code, "Account": a.name, "Balance": a.net }));
        Object.values(equityAccs).forEach(a => sheetRows.push({ "Group": "EQUITY", "Code": a.code, "Account": a.name, "Balance": a.net }));
        
        const makeTable = (rows, totalLabel, total, headerColor) => {
            const rowsHtml = Object.values(rows).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}))
                .map((a,i)=>'<tr style="border-bottom:1px solid #f1f5f9; background:'+(i%2?'#f8fafc':'#fff')+';"><td style="padding:6px;"><strong>'+escapeHtml(a.code)+'</strong></td><td style="padding:6px;">'+escapeHtml(a.name)+'</td><td style="padding:6px; text-align:right; font-weight:600;">'+a.net.toLocaleString('en-NP',{minimumFractionDigits:2})+'</td></tr>').join('');
            return '<table style="width:100%; border-collapse:collapse; font-size:0.75rem; margin-bottom:1rem;">' +
                '<thead><tr style="background:'+headerColor+'; color:white;"><th style="padding:7px;">Code</th><th style="padding:7px;">Account</th><th style="padding:7px; text-align:right;">Amount (रू)</th></tr></thead>' +
                '<tbody>' + (rowsHtml || '<tr><td colspan="3" style="padding:8px; text-align:center; color:var(--text-muted);">No entries</td></tr>') + '</tbody>' +
                '<tfoot><tr style="font-weight:800; background:'+headerColor+'; color:white;"><td colspan="2" style="padding:7px;">'+totalLabel+'</td><td style="padding:7px; text-align:right;">'+total.toLocaleString('en-NP',{minimumFractionDigits:2})+'</td></tr></tfoot></table>';
        };
        
        const balanced = Math.abs(totalAssets - (totalLiab + totalEquity)) < 0.01;
        
        reportHtml = headerHtml +
            '<div style="display:grid; grid-template-columns:1fr 1fr; gap:1.5rem;">' +
            '<div><h4 style="margin:0 0 0.75rem; color:#1d4ed8; font-size:0.9rem; border-bottom:2px solid #3b82f6; padding-bottom:4px;">🏛️ Assets (सम्पत्ति)</h4>' + makeTable(assetAccs, 'Total Assets', totalAssets, '#1d4ed8') + '</div>' +
            '<div><h4 style="margin:0 0 0.75rem; color:#92400e; font-size:0.9rem; border-bottom:2px solid #f59e0b; padding-bottom:4px;">⚖️ Liabilities & Equity (दायित्व तथा पूँजी)</h4>' +
            '<p style="font-size:0.7rem; font-weight:700; color:#92400e; margin:0 0 4px;">LIABILITIES (दायित्व)</p>' + makeTable(liabAccs, 'Total Liabilities', totalLiab, '#92400e') +
            '<p style="font-size:0.7rem; font-weight:700; color:#065f46; margin:0.5rem 0 4px;">EQUITY (पूँजी)</p>' + makeTable(equityAccs, 'Total Equity', totalEquity, '#065f46') +
            '<div style="background:#f1f5f9; padding:8px; border-radius:6px; font-weight:800; display:flex; justify-content:space-between;"><span>Total Liabilities + Equity</span><span>रू '+(totalLiab+totalEquity).toLocaleString('en-NP',{minimumFractionDigits:2})+'</span></div>' +
            '</div></div>' +
            '<div style="margin-top:1rem; padding:0.75rem 1rem; border-radius:8px; background:'+(balanced?'#dcfce7':'#fee2e2')+'; border-left:4px solid '+(balanced?'#16a34a':'#dc2626')+'; font-weight:600; font-size:0.8rem; color:'+(balanced?'#166534':'#991b1b')+';">'+
            (balanced ? '✅ Balance Sheet is balanced! (Assets = Liabilities + Equity)' : '⚠️ Balance Sheet is NOT balanced! Difference: रू '+Math.abs(totalAssets-(totalLiab+totalEquity)).toFixed(2)) +
            '</div>';
    } else if (type === 'cashflow') {
        title.textContent = "Cash Flow Statement — Direct Method (NAS 03 / Sec. 7)";
        const CASH_CODES = new Set(['1010', '1020', '1040']);
        let openingCash = 0;
        const priorItems = (vItemsRaw || []).filter(item => {
            if (!item.vouchers || item.vouchers.is_cancelled || !item.accounts) return false;
            if (selectedFy && selectedFy.start_date_ad && item.vouchers.date_ad) {
                return item.vouchers.date_ad < selectedFy.start_date_ad;
            }
            return item.vouchers.date_bs && item.vouchers.date_bs < startBs;
        });
        priorItems.forEach(it => {
            if (CASH_CODES.has(String(it.accounts.code))) {
                openingCash += parseFloat(it.debit_amount || 0) - parseFloat(it.credit_amount || 0);
            }
        });

        const byVoucher = {};
        vItems.forEach(it => {
            const vid = it.voucher_id;
            if (!byVoucher[vid]) byVoucher[vid] = { meta: it.vouchers, lines: [] };
            byVoucher[vid].lines.push(it);
        });

        let opFeeIn = 0, opOtherIn = 0, opSalaryOut = 0, opTdsOut = 0, opVendorOut = 0;
        let invPurchaseOut = 0, invProceedsIn = 0;
        let finIn = 0, finOut = 0;

        Object.values(byVoucher).forEach(grp => {
            let cashDelta = 0;
            const nonCashLines = [];
            grp.lines.forEach(l => {
                const code = String(l.accounts?.code || '');
                const net = parseFloat(l.debit_amount || 0) - parseFloat(l.credit_amount || 0);
                if (CASH_CODES.has(code)) cashDelta += net;
                else nonCashLines.push(l);
            });
            if (Math.abs(cashDelta) < 0.01) return; // Non-cash or internal cash<->bank contra

            const narr = String(grp.meta?.narration || '').toLowerCase();
            const isFixedAsset = nonCashLines.some(l => {
                const c = String(l.accounts?.code || '');
                const t = l.accounts?.account_type;
                return t === 'ASSET' && !CASH_CODES.has(c) && c !== '1030';
            }) || /fixed asset|equipment|computer|bus|vehicle|furniture|building|land/.test(narr);
            const isFinancing = nonCashLines.some(l => {
                const c = String(l.accounts?.code || '');
                const t = l.accounts?.account_type;
                return t === 'EQUITY' || /^2[1-9]/.test(c) || /loan|capital|reserve|caution/.test(String(l.accounts?.name_en || '').toLowerCase());
            });

            if (isFixedAsset) {
                if (cashDelta < 0) invPurchaseOut += Math.abs(cashDelta);
                else invProceedsIn += cashDelta;
            } else if (isFinancing) {
                if (cashDelta > 0) finIn += cashDelta;
                else finOut += Math.abs(cashDelta);
            } else if (cashDelta > 0) {
                const isFee = nonCashLines.some(l => ['1030', '4010'].includes(String(l.accounts?.code || ''))) || /fee|tuition/.test(narr);
                if (isFee) opFeeIn += cashDelta;
                else opOtherIn += cashDelta;
            } else {
                const outAmt = Math.abs(cashDelta);
                const isTds = nonCashLines.some(l => String(l.accounts?.code || '') === '2010') && /remit|ird|deposit/.test(narr);
                const isSalary = nonCashLines.some(l => ['5010', '5020', '2020'].includes(String(l.accounts?.code || ''))) || /salary|payroll|staff/.test(narr);
                if (isTds) opTdsOut += outAmt;
                else if (isSalary) opSalaryOut += outAmt;
                else opVendorOut += outAmt;
            }
        });

        const netOperating = opFeeIn + opOtherIn - opSalaryOut - opTdsOut - opVendorOut;
        const netInvesting = invProceedsIn - invPurchaseOut;
        const netFinancing = finIn - finOut;
        const netChange = netOperating + netInvesting + netFinancing;
        const closingCash = openingCash + netChange;

        const cfRows = [
            ["A. Cash Flows from Operating Activities", null, true],
            ["   Fee Receipts from Students (Tuition & Dues)", opFeeIn, false],
            ["   Other Operating Income / Grants", opOtherIn, false],
            ["   Cash Paid for Staff Salaries & Benefits", -opSalaryOut, false],
            ["   TDS Remitted to IRD", -opTdsOut, false],
            ["   Cash Paid to Vendors & School Operations", -opVendorOut, false],
            ["   Net Cash from Operating Activities (A)", netOperating, true],
            ["B. Cash Flows from Investing Activities", null, true],
            ["   Proceeds from Sale of Equipment/Assets", invProceedsIn, false],
            ["   Purchase of Fixed Assets / Bus / Lab Equipment", -invPurchaseOut, false],
            ["   Net Cash from Investing Activities (B)", netInvesting, true],
            ["C. Cash Flows from Financing Activities", null, true],
            ["   Capital / Long-term Grants / Borrowings Received", finIn, false],
            ["   Repayment of Loans / Caution Money Refunds", -finOut, false],
            ["   Net Cash from Financing Activities (C)", netFinancing, true],
            ["Net Increase / (Decrease) in Cash & Bank (A+B+C)", netChange, true],
            ["Opening Cash, Bank & FonePay Clearing Balance", openingCash, false],
            ["Closing Cash, Bank & FonePay Clearing Balance", closingCash, true]
        ];
        cfRows.forEach(r => sheetRows.push({ "Cash Flow Line Item": r[0].trim(), "Amount (NPR)": r[1] === null ? "" : Math.round(r[1] * 100) / 100 }));

        reportHtml = headerHtml +
            '<table style="width:100%; border-collapse:collapse; font-size:0.78rem;">' +
            '<thead><tr style="background:var(--primary); color:white;"><th style="padding:8px; text-align:left;">Particulars (NAS 03 Direct Method)</th><th style="padding:8px; text-align:right;">Amount (रू)</th></tr></thead>' +
            '<tbody>' +
            cfRows.map(r => {
                const isHdr = r[1] === null;
                const isTot = r[2];
                const valStr = isHdr ? '' : (r[1] < 0 ? '(' + Math.abs(r[1]).toLocaleString('en-NP', { minimumFractionDigits: 2 }) + ')' : r[1].toLocaleString('en-NP', { minimumFractionDigits: 2 }));
                const bg = isHdr ? '#eef2ff' : (isTot ? '#f1f5f9' : '#ffffff');
                return '<tr style="border-bottom:1px solid #e2e8f0; background:' + bg + '; font-weight:' + (isTot ? '800' : '500') + ';">' +
                    '<td style="padding:7px 8px;">' + escapeHtml(r[0]) + '</td>' +
                    '<td style="padding:7px 8px; text-align:right; color:' + (r[1] !== null && r[1] < 0 ? '#dc2626' : '#0f172a') + ';">' + valStr + '</td>' +
                    '</tr>';
            }).join('') +
            '</tbody></table>';
    } else if (type === 'comparative') {
        title.textContent = "Comparative Financial Statements (Current FY vs. Prior FY)";
        const sortedFys = [...(allFiscalYears || [])].sort((a, b) => String(b.year_bs || '').localeCompare(String(a.year_bs || '')));
        const curFy = selectedFy || sortedFys.find(f => !f.is_closed) || sortedFys[0] || { year_bs: 'Current FY', start_date_ad: '2000-01-01', end_date_ad: '2099-12-31' };
        const curIdx = sortedFys.findIndex(f => String(f.id) === String(curFy.id));
        const prevFy = curIdx >= 0 && curIdx + 1 < sortedFys.length ? sortedFys[curIdx + 1] : null;

        const summarizePeriod = (fy) => {
            const out = { income: 0, expense: 0, assets: 0, liab: 0, equity: 0 };
            if (!fy) return out;
            let cumInc = 0, cumExp = 0;
            (vItemsRaw || []).forEach(it => {
                if (!it.vouchers || it.vouchers.is_cancelled || !it.accounts) return;
                const d = it.vouchers.date_ad || '';
                const t = it.accounts.account_type;
                const dr = parseFloat(it.debit_amount || 0), cr = parseFloat(it.credit_amount || 0);
                if ((!fy.start_date_ad || d >= fy.start_date_ad) && (!fy.end_date_ad || d <= fy.end_date_ad)) {
                    if (t === 'INCOME') out.income += cr - dr;
                    if (t === 'EXPENSE') out.expense += dr - cr;
                }
                if (!fy.end_date_ad || d <= fy.end_date_ad) {
                    if (t === 'ASSET') out.assets += dr - cr;
                    else if (t === 'LIABILITY') out.liab += cr - dr;
                    else if (t === 'EQUITY') out.equity += cr - dr;
                    else if (t === 'INCOME') cumInc += cr - dr;
                    else if (t === 'EXPENSE') cumExp += dr - cr;
                }
            });
            out.equity += (cumInc - cumExp);
            return out;
        };
        const cur = summarizePeriod(curFy);
        const prv = summarizePeriod(prevFy);
        const compRows = [
            ["Total Operating Income (I&E)", cur.income, prv.income],
            ["Total Operating Expenditure (I&E)", cur.expense, prv.expense],
            ["Net Surplus / (Deficit)", cur.income - cur.expense, prv.income - prv.expense],
            ["Total Assets (Closing Balance Sheet)", cur.assets, prv.assets],
            ["Total Liabilities", cur.liab, prv.liab],
            ["Total Equity & Accumulated Reserves", cur.equity, prv.equity]
        ];
        compRows.forEach(r => sheetRows.push({
            "Line Item": r[0],
            [curFy.year_bs || "Current FY"]: Math.round(r[1] * 100) / 100,
            [prevFy ? prevFy.year_bs : "Prior FY"]: Math.round(r[2] * 100) / 100,
            "YoY Variance": Math.round((r[1] - r[2]) * 100) / 100
        }));

        reportHtml = headerHtml +
            '<table style="width:100%; border-collapse:collapse; font-size:0.78rem;">' +
            '<thead><tr style="background:var(--primary); color:white;"><th style="padding:8px; text-align:left;">Statement Line Item</th><th style="padding:8px; text-align:right;">' + escapeHtml(curFy.year_bs || 'Current FY') + ' (रू)</th><th style="padding:8px; text-align:right;">' + escapeHtml(prevFy ? prevFy.year_bs : 'Prior FY (N/A)') + ' (रू)</th><th style="padding:8px; text-align:right;">Change (रू)</th></tr></thead>' +
            '<tbody>' + compRows.map((r, i) => {
                const diff = r[1] - r[2];
                return '<tr style="border-bottom:1px solid #e2e8f0; background:' + (i === 2 ? '#eef2ff' : (i % 2 ? '#f8fafc' : '#fff')) + '; font-weight:' + (i === 2 || i === 3 ? '800' : '600') + ';">' +
                    '<td style="padding:7px 8px;">' + escapeHtml(r[0]) + '</td>' +
                    '<td style="padding:7px 8px; text-align:right;">' + r[1].toLocaleString('en-NP', { minimumFractionDigits: 2 }) + '</td>' +
                    '<td style="padding:7px 8px; text-align:right;">' + r[2].toLocaleString('en-NP', { minimumFractionDigits: 2 }) + '</td>' +
                    '<td style="padding:7px 8px; text-align:right; color:' + (diff >= 0 ? '#16a34a' : '#dc2626') + ';">' + (diff >= 0 ? '+' : '') + diff.toLocaleString('en-NP', { minimumFractionDigits: 2 }) + '</td>' +
                    '</tr>';
            }).join('') + '</tbody></table>';
    } else {
        reportHtml = '<p style="color:var(--text-muted); text-align:center; padding:10px;">Report compiled. Click Print to render detailed accounting tables.</p>';
    }
    window._lastAccountingReport = { type, title: title.textContent, sheetRows, startBs, endBs };
    content.innerHTML = reportHtml;
    lucide.createIcons();
};

window.exportAccountingReportExcel = function() {
    const rep = window._lastAccountingReport;
    if (!rep || !rep.sheetRows || rep.sheetRows.length === 0) {
        toast("Generate a financial report with entries first.");
        return;
    }
    if (typeof XLSX === "undefined") {
        toast("Excel export library not loaded.");
        return;
    }
    const ws = XLSX.utils.json_to_sheet(rep.sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, rep.type.slice(0, 31));
    XLSX.writeFile(wb, `HGES_${rep.type}_${rep.startBs || 'all'}_${rep.endBs || 'end'}.xlsx`);
    toast("✅ Accounting report exported to Excel!");
};

window.printReport = function() {
    const repEl = document.getElementById("report-content");
    const printArea = document.getElementById("print-area");
    if (!repEl || !printArea) return;
    const receiptTpl = document.getElementById("receipt-print-template");
    const stmtTpl = document.getElementById("statement-print-template");
    const salTpl = document.getElementById("salary-print-template");
    if (receiptTpl) receiptTpl.style.display = "none";
    if (stmtTpl) stmtTpl.style.display = "none";
    if (salTpl) salTpl.style.display = "none";
    let repTpl = document.getElementById("report-print-template");
    if (!repTpl) {
        repTpl = document.createElement("div");
        repTpl.id = "report-print-template";
        printArea.appendChild(repTpl);
    }
    repTpl.innerHTML = repEl.innerHTML;
    repTpl.style.display = "block";
    window.print();
};
window.closeReport = function() {
    document.getElementById("report-view-container").style.display = "none";
};

window.openGeneralLedgerModal = async function(accountId = null) {
    const accounts = (allAccounts || []).filter(a => !a.is_group).sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }));
    const targetAcc = accountId ? accounts.find(a => String(a.id) === String(accountId)) : (accounts.find(a => a.code === "1010") || accounts[0]);
    const startBs = document.getElementById("report-start-date-bs")?.value || "2083-04-01";
    const endBs = document.getElementById("report-end-date-bs")?.value || "2084-03-31";
    let items = [];
    if (targetAcc) {
        try {
            const raw = await safeFetchAll(
                (s, e) => v1.from("voucher_items").select("debit_amount, credit_amount, remarks, voucher_id, vouchers(voucher_number, voucher_type, date_ad, date_bs, narration, is_cancelled)").eq("account_id", targetAcc.id).range(s, e),
                "voucher_items"
            );
            items = (raw || []).filter(it => it.vouchers && !it.vouchers.is_cancelled);
        } catch (_) {}
    }

    const isDebitNormal = !targetAcc || ["ASSET", "EXPENSE"].includes(targetAcc.account_type);
    let openingNet = 0;
    const periodLines = [];
    items.sort((a, b) => String(a.vouchers.date_ad || "").localeCompare(String(b.vouchers.date_ad || ""))).forEach(it => {
        const dBs = it.vouchers.date_bs || "";
        const dr = Number(it.debit_amount || 0);
        const cr = Number(it.credit_amount || 0);
        const delta = isDebitNormal ? (dr - cr) : (cr - dr);
        if (dBs && dBs < startBs) openingNet += delta;
        else if (!dBs || (dBs >= startBs && dBs <= endBs)) {
            periodLines.push({
                dateBs: dBs || it.vouchers.date_ad,
                voucherNo: it.vouchers.voucher_number,
                narration: it.vouchers.narration || it.remarks || "",
                dr, cr, delta
            });
        }
    });

    let running = openingNet;
    const glSheet = [{ "Date (BS)": startBs, "Voucher #": "OPEN", "Narration": "Opening Balance B/F", "Debit": "", "Credit": "", "Balance": openingNet }];
    const rowsHtml = periodLines.map(l => {
        running += l.delta;
        glSheet.push({ "Date (BS)": l.dateBs, "Voucher #": l.voucherNo, "Narration": l.narration, "Debit": l.dr, "Credit": l.cr, "Balance": running });
        return `<tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:6px;">${escapeHtml(l.dateBs)}</td>
          <td style="padding:6px; font-family:monospace;">${escapeHtml(l.voucherNo)}</td>
          <td style="padding:6px;">${escapeHtml(l.narration)}</td>
          <td style="padding:6px; text-align:right; color:#16a34a;">${l.dr ? l.dr.toLocaleString() : "-"}</td>
          <td style="padding:6px; text-align:right; color:#2563eb;">${l.cr ? l.cr.toLocaleString() : "-"}</td>
          <td style="padding:6px; text-align:right; font-weight:700;">${Math.abs(running).toLocaleString()} ${running >= 0 ? (isDebitNormal ? "Dr" : "Cr") : (isDebitNormal ? "Cr" : "Dr")}</td>
        </tr>`;
    }).join("");
    window._lastGlExport = { code: targetAcc?.code || "GL", name: targetAcc?.name_en || "Ledger", rows: glSheet };

    openModal(`
      <div class="modal-handle"></div>
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem; padding-right:2.75rem;">
        <h2 style="margin:0; font-size:1.1rem; font-weight:800; color:var(--primary);">📖 General Ledger (T-Book)</h2>
        <div style="display:flex; gap:0.4rem;">
          <button class="btn btn-sm btn-ghost" onclick="window.exportGeneralLedgerExcel()">📥 Excel</button>
          <button class="btn btn-sm btn-primary" onclick="window.print()">🖨️ Print</button>
        </div>
      </div>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center; margin-bottom:0.75rem;">
        <select id="gl-acc-select" class="form-input" style="flex:1; min-width:200px;" onchange="window.openGeneralLedgerModal(this.value)">
          ${accounts.map(a => `<option value="${escapeHtml(String(a.id))}" ${targetAcc && String(targetAcc.id) === String(a.id) ? "selected" : ""}>${escapeHtml(a.code)} — ${escapeHtml(a.name_en)} (${escapeHtml(a.account_type)})</option>`).join("")}
        </select>
        <span style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(startBs)} to ${escapeHtml(endBs)} B.S.</span>
      </div>
      <div style="max-height:55vh; overflow-y:auto;">
        <table style="width:100%; border-collapse:collapse; font-size:0.78rem;">
          <thead><tr style="background:#f1f5f9;"><th style="padding:6px; text-align:left;">Date</th><th style="padding:6px; text-align:left;">Voucher</th><th style="padding:6px; text-align:left;">Narration</th><th style="padding:6px; text-align:right;">Dr</th><th style="padding:6px; text-align:right;">Cr</th><th style="padding:6px; text-align:right;">Balance</th></tr></thead>
          <tbody>
            <tr style="background:#f8fafc; font-weight:700;"><td style="padding:6px;">${escapeHtml(startBs)}</td><td style="padding:6px;">OPEN</td><td colspan="3" style="padding:6px;">Opening Balance Brought Forward</td><td style="padding:6px; text-align:right;">${Math.abs(openingNet).toLocaleString()} ${openingNet >= 0 ? (isDebitNormal ? "Dr" : "Cr") : (isDebitNormal ? "Cr" : "Dr")}</td></tr>
            ${rowsHtml || '<tr><td colspan="6" style="padding:12px; text-align:center; color:var(--text-muted);">No entries in period.</td></tr>'}
          </tbody>
        </table>
      </div>
      <button class="btn btn-ghost btn-block" style="margin-top:0.75rem;" onclick="window.closeModal()">Close</button>
    `);
};

window.exportGeneralLedgerExcel = function() {
    const gl = window._lastGlExport;
    if (!gl || !gl.rows || !gl.rows.length || typeof XLSX === "undefined") { toast("Nothing to export."); return; }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gl.rows), `GL_${gl.code}`);
    XLSX.writeFile(wb, `HGES_GL_${gl.code}_${getLocalToday()}.xlsx`);
    toast("✅ General Ledger exported!");
};

window.openContraTransferModal = function() {
    const todayBs = toBsDateStr(getLocalToday());
    const liquid = (allAccounts || []).filter(a => ["1010", "1020", "1040"].includes(a.code));
    const opts = liquid.map(a => `<option value="${escapeHtml(a.code)}">${escapeHtml(a.code)} — ${escapeHtml(a.name_en)}</option>`).join("");
    openModal(`
      <div class="modal-handle"></div>
      <p class="modal-title">🔄 Bank / Cash / FonePay QR Settlement (Contra)</p>
      <p style="font-size:0.78rem; color:var(--text-muted); margin-bottom:0.85rem;">Move cleared FonePay funds to Bank (<code>1040 &rarr; 1020</code>), deposit Cash to Bank (<code>1010 &rarr; 1020</code>), or withdraw Cash (<code>1020 &rarr; 1010</code>).</p>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
        <div class="form-group">
          <label class="form-label">From Account (Credit)</label>
          <select id="contra-from-code" class="form-input">${opts}</select>
        </div>
        <div class="form-group">
          <label class="form-label">To Account (Debit)</label>
          <select id="contra-to-code" class="form-input">${liquid.map(a => `<option value="${escapeHtml(a.code)}" ${a.code === "1020" ? "selected" : ""}>${escapeHtml(a.code)} — ${escapeHtml(a.name_en)}</option>`).join("")}</select>
        </div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
        <div class="form-group">
          <label class="form-label">Amount (Rs.)</label>
          <input type="number" id="contra-amount" class="form-input" placeholder="0.00" min="1" step="0.01">
        </div>
        <div class="form-group">
          <label class="form-label">Transfer Date (B.S.)</label>
          <input type="text" id="contra-date-bs" class="form-input nepali-date-picker" value="${escapeHtml(todayBs)}">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Bank Deposit Slip / Settlement Reference</label>
        <input type="text" id="contra-ref" class="form-input" placeholder="e.g. Daily FonePay Batch / Deposit Slip #">
      </div>
      <button id="btn-submit-contra" class="btn btn-primary btn-block" onclick="window.submitContraTransfer()">Post Contra Voucher</button>
      <button class="btn btn-ghost btn-block" style="margin-top:0.5rem;" onclick="window.closeModal()">Cancel</button>
    `);
};

window.submitContraTransfer = async function() {
    if (_finOpLocks.has("contraTransfer")) return;
    const fromCode = document.getElementById("contra-from-code")?.value || "1040";
    const toCode = document.getElementById("contra-to-code")?.value || "1020";
    const amount = Number(document.getElementById("contra-amount")?.value || 0);
    const dateBsRaw = document.getElementById("contra-date-bs")?.value || getLocalToday();
    const ref = (document.getElementById("contra-ref")?.value || "").trim();
    if (fromCode === toCode) { toast("Source and destination accounts must differ."); return; }
    if (!amount || isNaN(amount) || amount <= 0) { toast("Enter a valid transfer amount."); return; }
    const { bsStr, adStr } = getBsAdPair(dateBsRaw);
    const fromAcc = (allAccounts || []).find(a => a.code === fromCode);
    const toAcc = (allAccounts || []).find(a => a.code === toCode);
    if (!fromAcc || !toAcc) { toast("Selected accounts not found in Chart of Accounts."); return; }
    const narration = `Contra Transfer (${fromCode} -> ${toCode})${ref ? ": " + ref : ""}`;
    const btn = document.getElementById("btn-submit-contra");
    _finOpLocks.add("contraTransfer");
    if (btn) { btn.disabled = true; btn.textContent = "Posting..."; }
    try {
        if (window.AcctEngine && typeof window.AcctEngine.postVoucher === "function" && window.AcctEngine.ledgerReady()) {
            await window.AcctEngine.postVoucher({
                type: "CONTRA", dateAd: adStr, dateBs: bsStr, narration,
                items: [
                    { account_id: toAcc.id, debit: amount, credit: 0, remarks: ref || "Transfer In" },
                    { account_id: fromAcc.id, debit: 0, credit: amount, remarks: ref || "Transfer Out" }
                ],
                sourceType: "contra"
            });
        } else {
            const fy = resolveFiscalYearForAd(adStr);
            if (!fy) throw new Error("Configure Fiscal Year first.");
            const { data: vData, error: vErr } = await v1.from("vouchers").insert({
                fiscal_year_id: fy.id, voucher_number: "CNT-" + Date.now().toString().slice(-6),
                voucher_type: "CONTRA", date_ad: adStr, date_bs: bsStr, narration, created_by: window.currentUserId
            }).select();
            if (vErr) throw vErr;
            const { error: viErr } = await v1.from("voucher_items").insert([
                { voucher_id: vData[0].id, account_id: toAcc.id, debit_amount: amount, credit_amount: 0, remarks: ref || "Transfer In" },
                { voucher_id: vData[0].id, account_id: fromAcc.id, debit_amount: 0, credit_amount: amount, remarks: ref || "Transfer Out" }
            ]);
            if (viErr) throw viErr;
        }
        toast(`✅ Contra transfer Rs. ${amount.toLocaleString()} posted!`);
        closeModal();
        await loadInitialData();
    } catch (e) {
        toast("Error posting Contra: " + (e.message || e));
        if (btn) { btn.disabled = false; btn.textContent = "Post Contra Voucher"; }
    } finally {
        _finOpLocks.delete("contraTransfer");
    }
};

// =============================================================================
// SECTION D: SQL QUERY EDITOR & RUNNER
// =============================================================================

let sqlResults = [];

function renderSqlEditor() {
    lucide.createIcons();
}

window.clearSQLQuery = function() {
    const input = document.getElementById("sql-query-input");
    if (input) input.value = "";
    document.getElementById("sql-error-output").style.display = "none";
    document.getElementById("sql-results-container").style.display = "none";
};

window.showSQLHelpModal = function() {
    const content = `
        <div class="modal-handle"></div>
        <div style="text-align:center; margin-bottom:1rem;">
            <h3 style="color:var(--primary); margin:0; font-size:1.1rem;">SQL Editor Help (Read-Only Safe Mode)</h3>
            <p style="font-size:0.75rem; color:var(--text-muted);">Restricted to Admin role via hardened <code>run_readonly_sql</code> RPC</p>
        </div>
        
        <div style="font-size:0.75rem; line-height:1.6; max-height:50vh; overflow-y:auto; padding-right:0.5rem; text-align:left;">
            <h4 style="margin:0 0 0.25rem; font-weight:700; color:var(--text-main);">1. Safe Read-Only Queries</h4>
            <p style="margin:0 0 0.75rem;">For security, the in-app SQL Editor runs strictly read-only <code>SELECT</code> queries through the audited <code>public.run_readonly_sql(query)</code> RPC (capped at 1,000 rows). Unrestricted <code>execute_sql</code> helpers are intentionally disabled to protect live financial data.</p>
            
            <h4 style="margin:0 0 0.25rem; font-weight:700; color:var(--text-main);">2. Schema Changes & Admin Fixes</h4>
            <p style="margin:0 0 0.75rem;">Run DDL or bulk maintenance scripts directly inside the <strong>Supabase Dashboard → SQL Editor</strong> after taking a backup.</p>
            
            <h4 style="margin:0 0 0.25rem; font-weight:700; color:var(--text-main);">3. Example Read-Only Queries</h4>
            <ul style="margin:0 0 0.75rem; padding-left:1.25rem; line-height:1.7;">
                <li><code>SELECT * FROM accounts LIMIT 20;</code></li>
                <li><code>SELECT code, name_en FROM accounts WHERE account_type IN ('INCOME', 'REVENUE');</code></li>
                <li><code>SELECT voucher_number, voucher_type, date_bs FROM vouchers ORDER BY created_at DESC LIMIT 25;</code></li>
            </ul>
        </div>
        
        <div style="display:flex; gap:0.5rem; margin-top:1.25rem;">
            <button class="btn btn-primary btn-sm" style="flex:1;" onclick="closeModal()">Close</button>
        </div>
    `;
    openModal(content);
};

window.runSQLQuery = async function() {
    const queryInput = document.getElementById("sql-query-input");
    const errorDiv = document.getElementById("sql-error-output");
    const container = document.getElementById("sql-results-container");
    const tableWrapper = document.getElementById("sql-results-table-wrapper");
    const countSpan = document.getElementById("sql-result-count");

    if (!queryInput) return;
    const rawSql = queryInput.value.trim();
    if (!rawSql) { toast("Please enter a SQL query!"); return; }

    errorDiv.style.display = "none";
    container.style.display = "none";

    // ── Security gate: only Admin role may run SQL ──────────────────────────
    if (typeof AcctEngine !== "undefined") {
        if (!AcctEngine.isAdmin()) {
            errorDiv.innerHTML = '<strong>🔒 Access Restricted</strong><br>The SQL editor is restricted to Admin role only. Contact your administrator.';
            errorDiv.style.display = "block";
            return;
        }
        // Soft guard: warn on non-SELECT statements
        const upper = rawSql.toUpperCase().trim();
        if (!upper.startsWith("SELECT") && !upper.startsWith("WITH") && !upper.startsWith("EXPLAIN")) {
            const confirmed = confirm("⚠️ Warning: Only SELECT queries are allowed. Non-SELECT statements will be rejected by the server.\n\nProceed anyway?");
            if (!confirmed) return;
        }
        toast("Executing query...", 1500);
        try {
            const data = await AcctEngine.runReadonlySql(rawSql);
            displaySQLResults(data);
            return;
        } catch (engineErr) {
            errorDiv.innerHTML = '<strong>❌ Query Failed:</strong><br>' + escapeHtml(engineErr.message);
            errorDiv.style.display = "block";
            return;
        }
    }

    // Legacy fallback (pre-migration): local parser only, SELECT only
    toast("Executing query...", 1500);
    const upper = rawSql.toUpperCase().trim();
    if (!upper.startsWith("SELECT")) {
        errorDiv.innerHTML = '<strong>🔒 Blocked:</strong> Only SELECT statements are permitted in the SQL editor.';
        errorDiv.style.display = "block";
        return;
    }
    try {
        const result = await compileAndRunLocalSQL(rawSql);
        displaySQLResults(result);
    } catch(localErr) {
        console.error("Local SQL Compiler error:", localErr);
        errorDiv.innerHTML = '<strong>❌ Query Failed:</strong><br>' + escapeHtml(localErr.message) +
            '<br><br><span style="color:#64748b; font-size:0.85em;">To run complex SQL queries, run the accounting_phase1.sql migration on Supabase.</span>';
        errorDiv.style.display = "block";
    }
};

async function compileAndRunLocalSQL(sql) {
    const cleaned = sql.replace(/;\s*$/, '').trim();
    const upper = cleaned.toUpperCase();
    
    if (upper.startsWith("SELECT")) {
        const selectRegex = /^SELECT\s+(.*?)\s+FROM\s+(\w+)(?:\s+WHERE\s+(.*?))?(?:\s+ORDER\s+BY\s+(.*?))?(?:\s+LIMIT\s+(\d+))?$/i;
        const match = cleaned.match(selectRegex);
        if (!match) throw new Error("Unsupported or invalid SELECT syntax. Local parser supports basic forms: SELECT columns FROM table WHERE col = 'val' ORDER BY col LIMIT n");
        
        const cols = match[1].trim();
        const table = match[2].trim();
        const whereClause = match[3];
        const orderClause = match[4];
        const limitVal = match[5];
        
        let query = v1.from(table).select(cols);
        
        if (whereClause) {
            const eqMatch = whereClause.match(/^(\w+)\s*=\s*(['"]?)(.*?)\2$/);
            if (eqMatch) {
                query = query.eq(eqMatch[1], eqMatch[3]);
            } else {
                throw new Error("Unsupported WHERE condition. Only single column equality is supported locally: col = 'value'");
            }
        }
        
        if (orderClause) {
            const parts = orderClause.trim().split(/\s+/);
            const col = parts[0];
            const ascending = parts[1] ? parts[1].toUpperCase() !== 'DESC' : true;
            query = query.order(col, { ascending });
        }
        
        if (limitVal) {
            query = query.limit(parseInt(limitVal));
        }
        
        const { data, error } = await query;
        if (error) throw error;
        return data;
        
    } else if (upper.startsWith("INSERT")) {
        const insertRegex = /^INSERT\s+INTO\s+(\w+)\s*\((.*?)\)\s*VALUES\s*\((.*?)\)$/i;
        const match = cleaned.match(insertRegex);
        if (!match) throw new Error("Unsupported INSERT syntax. Use: INSERT INTO table (col1, col2) VALUES ('val1', 123)");
        
        const table = match[1].trim();
        const cols = match[2].split(',').map(c => c.trim());
        
        const valsStr = match[3];
        const vals = [];
        let current = '', inQuotes = false, quoteChar = '';
        for (let i=0; i<valsStr.length; i++) {
            const char = valsStr[i];
            if ((char === "'" || char === '"') && (i === 0 || valsStr[i-1] !== '\\')) {
                if (!inQuotes) {
                    inQuotes = true;
                    quoteChar = char;
                } else if (char === quoteChar) {
                    inQuotes = false;
                }
            } else if (char === ',' && !inQuotes) {
                vals.push(current.trim());
                current = '';
            } else {
                current += char;
            }
        }
        vals.push(current.trim());
        
        if (cols.length !== vals.length) throw new Error(`Column count (${cols.length}) does not match value count (${vals.length})`);
        
        const payload = {};
        cols.forEach((col, idx) => {
            let val = vals[idx];
            if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
                val = val.slice(1, -1);
            } else if (!isNaN(val)) {
                val = Number(val);
            } else if (val.toLowerCase() === 'true') {
                val = true;
            } else if (val.toLowerCase() === 'false') {
                val = false;
            } else if (val.toLowerCase() === 'null') {
                val = null;
            }
            payload[col] = val;
        });
        
        const { data, error } = await v1.from(table).insert(payload).select();
        if (error) throw error;
        return data || [{ status: "Success", message: "1 row inserted" }];
        
    } else if (upper.startsWith("UPDATE")) {
        const updateRegex = /^UPDATE\s+(\w+)\s+SET\s+(.*?)\s+WHERE\s+(.*?)$/i;
        const match = cleaned.match(updateRegex);
        if (!match) throw new Error("Unsupported UPDATE syntax. Use: UPDATE table SET col1 = 'val', col2 = 123 WHERE filter_col = 'val'");
        
        const table = match[1].trim();
        const setClause = match[2];
        const whereClause = match[3];
        
        const payload = {};
        const assignments = setClause.split(',');
        assignments.forEach(a => {
            const parts = a.split('=');
            if (parts.length !== 2) throw new Error("Invalid assignment in SET clause: " + a);
            const col = parts[0].trim();
            let val = parts[1].trim();
            if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
                val = val.slice(1, -1);
            } else if (!isNaN(val)) {
                val = Number(val);
            }
            payload[col] = val;
        });
        
        const eqMatch = whereClause.match(/^(\w+)\s*=\s*(['"]?)(.*?)\2$/);
        if (!eqMatch) throw new Error("Local update supports only single equality filter e.g. WHERE id = 'val'");
        
        const { data, error } = await v1.from(table).update(payload).eq(eqMatch[1], eqMatch[3]).select();
        if (error) throw error;
        return data || [{ status: "Success", message: "Rows updated" }];
        
    } else if (upper.startsWith("DELETE")) {
        const deleteRegex = /^DELETE\s+FROM\s+(\w+)\s+WHERE\s+(\w+)\s*=\s*(['"]?)(.*?)\3$/i;
        const match = cleaned.match(deleteRegex);
        if (!match) throw new Error("Unsupported DELETE syntax. Use: DELETE FROM table WHERE col = 'val'");
        
        const table = match[1].trim();
        const filterCol = match[2];
        const filterVal = match[4];
        
        const { data, error } = await v1.from(table).delete().eq(filterCol, filterVal).select();
        if (error) throw error;
        return data || [{ status: "Success", message: "Rows deleted" }];
    } else {
        throw new Error("Unsupported SQL command. Local compiler only supports SELECT, INSERT, UPDATE, and DELETE queries.");
    }
}

function displaySQLResults(data) {
    const container = document.getElementById("sql-results-container");
    const countSpan = document.getElementById("sql-result-count");
    const tableWrapper = document.getElementById("sql-results-table-wrapper");
    
    if (!data || data.length === 0) {
        countSpan.textContent = "0";
        tableWrapper.innerHTML = '<div style="padding:1.5rem; text-align:center; color:var(--text-muted); font-size:0.8rem;">Query executed successfully, returned 0 rows.</div>';
        container.style.display = "block";
        sqlResults = [];
        return;
    }
    
    sqlResults = data;
    countSpan.textContent = data.length.toString();
    
    const headers = Object.keys(data[0]);
    
    let html = '<table style="width:100%; border-collapse:collapse; font-size:0.75rem; text-align:left;">';
    html += '<thead><tr style="background:#f8fafc; border-bottom:2px solid var(--border); font-weight:700; color:#475569;">';
    headers.forEach(h => {
        html += '<th style="padding:10px 12px; white-space:nowrap; border-bottom:1px solid #e2e8f0;">' + escapeHtml(h) + '</th>';
    });
    html += '</tr></thead><tbody>';
    
    data.forEach((row, rIdx) => {
        const rowBg = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
        html += '<tr style="border-bottom:1px solid #f1f5f9; background:' + rowBg + '; transition:background 0.15s;" onmouseover="this.style.background=\'#f1f5f9\'" onmouseout="this.style.background=\'' + rowBg + '\'">';
        headers.forEach(h => {
            const val = row[h];
            let cellText = '';
            if (val === null || val === undefined) {
                cellText = '<span style="color:#cbd5e1; font-style:italic;">null</span>';
            } else if (typeof val === 'object') {
                cellText = '<span style="font-family:monospace; font-size:0.65rem; color:#64748b;" title="' + escapeHtml(JSON.stringify(val)) + '">' + escapeHtml(JSON.stringify(val).substring(0, 30)) + (JSON.stringify(val).length > 30 ? '...' : '') + '</span>';
            } else {
                cellText = escapeHtml(String(val));
            }
            html += '<td style="padding:10px 12px; white-space:nowrap; max-width:250px; overflow:hidden; text-overflow:ellipsis;" title="' + escapeHtml(String(val)) + '">' + cellText + '</td>';
        });
        html += '</tr>';
    });
    
    html += '</tbody></table>';
    tableWrapper.innerHTML = html;
    container.style.display = "block";
    lucide.createIcons();
}

window.exportSQLResultsToExcel = function() {
    if (!sqlResults || sqlResults.length === 0) {
        toast("No results to export!");
        return;
    }
    try {
        const sheet = XLSX.utils.json_to_sheet(sqlResults);
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, sheet, "SQL Results");
        XLSX.writeFile(book, "SQL_Query_Results_" + Date.now() + ".xlsx");
        toast("✅ Query results exported successfully!");
    } catch(err) {
        console.error("Excel export error:", err);
        toast("Export failed: " + err.message);
    }
};

// --- BANK RECONCILIATION MODULE ---
let reconCSVData = [];
let reconHeaders = [];
let reconBankRows = [];

function parseCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQuotes) {
            if (ch === '"') {
                if (i + 1 < line.length && line[i + 1] === '"') {
                    cur += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                cur += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === ',') {
                out.push(cur.trim());
                cur = '';
            } else {
                cur += ch;
            }
        }
    }
    out.push(cur.trim());
    return out;
}
window.parseCsvLine = parseCsvLine;

window.handleReconCSVUpload = function(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
        toast('CSV file is too large (max 5 MB).');
        return;
    }

    const reader = new FileReader();
    reader.onerror = function() {
        console.error('CSV FileReader error:', reader.error);
        toast('Failed to read CSV file. Please try again.');
    };
    reader.onload = function(e) {
        const text = String(e.target.result || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const lines = text.split('\n').filter(line => line.trim().length > 0);
        if (lines.length < 2) {
            toast('CSV must contain headers and at least one row of data.');
            return;
        }

        reconHeaders = parseCsvLine(lines[0]);
        reconCSVData = lines.slice(1).map(line => parseCsvLine(line));

        const dateSelect = document.getElementById('recon-col-date');
        const descSelect = document.getElementById('recon-col-desc');
        const amtSelect = document.getElementById('recon-col-amount');
        const drSelect = document.getElementById('recon-col-withdrawal');

        let optionsHtml = '<option value="">-- Select Column --</option>';
        reconHeaders.forEach((h, i) => {
            optionsHtml += `<option value="${i}">${escapeHtml(h)}</option>`;
        });
        
        let optionalHtml = '<option value="">-- None (Single Amount Column) --</option>';
        reconHeaders.forEach((h, i) => {
            optionalHtml += `<option value="${i}">${escapeHtml(h)}</option>`;
        });

        dateSelect.innerHTML = optionsHtml;
        descSelect.innerHTML = optionsHtml;
        amtSelect.innerHTML = optionsHtml;

        if(drSelect) drSelect.innerHTML = optionalHtml;

        // Auto-guess columns
        reconHeaders.forEach((h, i) => {
            const lower = h.toLowerCase();
            if (lower.includes('date')) dateSelect.value = i;
            if (lower.includes('desc') || lower.includes('particulars')) descSelect.value = i;
            if (lower.includes('deposit') || lower.includes('cr') || (lower.includes('amount') && !amtSelect.value)) amtSelect.value = i;
            if ((lower.includes('withdrawal') || lower.includes('dr')) && drSelect) drSelect.value = i;
        });

        document.getElementById('recon-mapping-section').style.display = 'block';
        toast('CSV Loaded. Please map columns.');
    };
    reader.readAsText(file);
};

window.processReconCSV = async function() {
    const dateIdx = document.getElementById('recon-col-date').value;
    const descIdx = document.getElementById('recon-col-desc').value;
    const amtIdx = document.getElementById('recon-col-amount').value;
    const drIdx = document.getElementById('recon-col-withdrawal') ? document.getElementById('recon-col-withdrawal').value : '';

    if (dateIdx === '' || descIdx === '' || amtIdx === '') {
        toast('Please map Date, Description, and at least one Amount column.');
        return;
    }

    reconBankRows = reconCSVData.map(row => {
        let amt = parseFloat((row[amtIdx] || '0').replace(/,/g, ''));
        if (drIdx !== '' && row[drIdx]) {
            const drVal = parseFloat((row[drIdx] || '0').replace(/,/g, ''));
            if (drVal > 0) amt = -drVal;
        }
        return {
            date: row[dateIdx],
            desc: row[descIdx],
            amount: amt
        };
    }).filter(row => !isNaN(row.amount) && row.amount !== 0);

    document.getElementById('recon-mapping-section').style.display = 'none';
    document.getElementById('recon-results-section').style.display = 'block';

    renderBankRows();
    await fetchAndRenderSystemRows();
};

function renderBankRows() {
    const container = document.getElementById('recon-bank-rows');
    if (reconBankRows.length === 0) {
        container.innerHTML = '<div style="padding:1rem; text-align:center; color:var(--text-muted);">No valid bank rows found.</div>';
        return;
    }

    container.innerHTML = reconBankRows.map((row, i) => `
        <div class="card" style="margin:0.5rem; padding:0.75rem; display:flex; justify-content:space-between; align-items:center; border-left:4px solid ${row.amount > 0 ? '#16a34a' : '#ef4444'};">
            <div>
                <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(row.date)}</div>
                <div style="font-weight:600; font-size:0.9rem;">${escapeHtml(row.desc)}</div>
            </div>
            <div style="font-weight:700; color:${row.amount > 0 ? '#16a34a' : '#ef4444'};">
                Rs. ${row.amount.toFixed(2)}
            </div>
        </div>
    `).join('');
}

async function fetchAndRenderSystemRows() {
    const container = document.getElementById('recon-system-rows');
    container.innerHTML = '<div style="padding:1rem; text-align:center; color:var(--text-muted);">Loading system ledgers...</div>';

    try {
        // Fetch without SQL .neq('status', ...) so legacy NULL-status rows are preserved, then filter safely in JS
        const { data: rawExpenses } = await v1.from('expenditures').select('*').order('date', {ascending: false}).limit(100);
        const { data: rawIncomes } = await v1.from('transactions').select('*').order('created_at', {ascending: false}).limit(100);

        const isActiveRow = (r) => r && r.status !== 'voided' && r.status !== 'void' && r.status !== 'reversal';
        const expenses = (rawExpenses || []).filter(e => isActiveRow(e) && !(typeof isSystemConfigRow === 'function' && isSystemConfigRow(e)));
        const incomes = (rawIncomes || []).filter(isActiveRow);

        let systemRows = [];
        expenses.slice(0, 50).forEach(e => systemRows.push({
            type: 'expense',
            id: e.id,
            date: String(e.date || e.created_at || '').split('T')[0] || 'N/A',
            desc: e.description || e.category,
            amount: -Math.abs(Number(e.amount || 0))
        }));
        incomes.slice(0, 50).forEach(inc => systemRows.push({
            type: 'income',
            id: inc.id,
            date: String(inc.created_at || inc.date_ad || '').split('T')[0] || 'N/A',
            desc: inc.description || 'Fee Payment',
            amount: Math.abs(Number(inc.amount || 0))
        }));

        systemRows.sort((a, b) => new Date(b.date) - new Date(a.date));

        if (systemRows.length === 0) {
            container.innerHTML = '<div style="padding:1rem; text-align:center; color:var(--text-muted);">No system records found.</div>';
            return;
        }

        container.innerHTML = systemRows.map(row => `
            <div class="card" style="margin:0.5rem; padding:0.75rem; display:flex; justify-content:space-between; align-items:center; border-left:4px solid ${row.amount > 0 ? '#16a34a' : '#ef4444'};">
                <div>
                    <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(row.date)}</div>
                    <div style="font-weight:600; font-size:0.9rem;">${escapeHtml(row.desc)}</div>
                </div>
                <div style="display:flex; align-items:center; gap:1rem;">
                    <div style="font-weight:700; color:${row.amount > 0 ? '#16a34a' : '#ef4444'};">
                        Rs. ${row.amount.toFixed(2)}
                    </div>
                    <button class="btn btn-sm btn-primary" onclick="toast('Matched!')">Match</button>
                </div>
            </div>
        `).join('');
    } catch (e) {
        container.innerHTML = '<div style="padding:1rem; text-align:center; color:var(--error);">Error loading records: ' + escapeHtml(e.message) + '</div>';
    }
}

window.printIndividualPayslip = function(staffId) {
    const row = salaryState.rows.find(r => r.id === staffId);
    if(!row) return;

    let printArea = document.getElementById('payslip-print-area');
    if (!printArea) {
        printArea = document.createElement('div');
        printArea.id = 'payslip-print-area';
        document.body.appendChild(printArea);
    }
    
    const html = `
        <style>
            @media print {
                body * { visibility: hidden !important; }
                #payslip-print-area, #payslip-print-area * { visibility: visible !important; }
                #payslip-print-area { position: absolute; left: 0; top: 0; width: 100%; }
                .payslip-container { border: 1px solid #000; padding: 20px; font-family: Arial, sans-serif; }
                .payslip-header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 20px; }
                .payslip-table { width: 100%; border-collapse: collapse; margin-top: 15px; }
                .payslip-table th, .payslip-table td { border: 1px solid #000; padding: 8px; font-size: 14px; }
                .payslip-table th { background: #f0f0f0 !important; -webkit-print-color-adjust: exact; }
            }
        </style>
        <div class="payslip-container">
            <div class="payslip-header">
                <h2>Government Standard Payslip</h2>
                <p>For the Month of: ${escapeHtml(salaryState.month)} ${escapeHtml(String(salaryState.year))}</p>
            </div>
            <table style="width:100%; margin-bottom: 20px;">
                <tr>
                    <td><strong>Name:</strong> ${escapeHtml(row.name || '-')}</td>
                    <td><strong>Post:</strong> ${escapeHtml(row.post || '-')}</td>
                </tr>
                <tr>
                    <td><strong>PAN No:</strong> ${escapeHtml(row.pan || '-')}</td>
                    <td><strong>Bank A/C:</strong> ${escapeHtml(row.bankAccount || row.bank_account || '-')}</td>
                </tr>
            </table>
            
            <table class="payslip-table">
                <tr>
                    <th colspan="2">Earnings</th>
                    <th colspan="2">Deductions</th>
                </tr>
                <tr>
                    <td>Basic Salary</td>
                    <td style="text-align:right;">${(row.basic || 0).toFixed(2)}</td>
                    <td>Retirement Fund (SSF/PF/CIT)</td>
                    <td style="text-align:right;">${(row.retirementContribution || 0).toFixed(2)}</td>
                </tr>
                <tr>
                    <td>Mahangi Bhatta</td>
                    <td style="text-align:right;">${(row.mahangi || 0).toFixed(2)}</td>
                    <td>Income Tax (TDS)</td>
                    <td style="text-align:right;">${(row.tax || 0).toFixed(2)}</td>
                </tr>
                <tr>
                    <td>Dashain Allowance</td>
                    <td style="text-align:right;">${(row.dashain || 0).toFixed(2)}</td>
                    <td>Advance Deduction</td>
                    <td style="text-align:right;">${(row.advance || 0).toFixed(2)}</td>
                </tr>
                <tr>
                    <td>Extra Allowances</td>
                    <td style="text-align:right;">${(row.extra || 0).toFixed(2)}</td>
                    <td>Other Deductions</td>
                    <td style="text-align:right;">${(row.deduction || 0).toFixed(2)}</td>
                </tr>
                <tr>
                    <td><strong>Gross Earnings</strong></td>
                    <td style="text-align:right;"><strong>${(row.grossEarnings || 0).toFixed(2)}</strong></td>
                    <td><strong>Total Deductions</strong></td>
                    <td style="text-align:right;"><strong>${((row.retirementContribution || 0) + (row.tax || 0) + (row.advance || 0) + (row.deduction || 0)).toFixed(2)}</strong></td>
                </tr>
            </table>
            <div style="margin-top: 20px; text-align: right;">
                <h3>Net Payable Amount: Rs. ${(row.netAmount || 0).toFixed(2)}</h3>
            </div>
            <div style="margin-top: 50px; display: flex; justify-content: space-between;">
                <div>________________________<br/>Prepared By</div>
                <div>________________________<br/>Approved By</div>
                <div>________________________<br/>Employee Signature</div>
            </div>
        </div>
    `;

    printArea.innerHTML = html;
    window.print();
    
    setTimeout(() => {
        printArea.innerHTML = '';
    }, 1000);
};

/* ============================================================
 * AUDIT-READY ACCOUNTING MODULE — FY 2083/84
 * IRD Nepal Compliant: Trial Balance, I&E, Salary Register, TDS Export
 * Dress Allowance: Rs.10,000/yr | Building Ins: Rs.10,000/yr
 * Remote Area: Ka=50K, Kha=40K, Ga=30K, Gha=20K, Nga=10K
 * Gov Teacher: KSK 10%+10%, Incentive 10% of basic
 * ============================================================ */

window.renderTrialBalance = function() {
  const container = document.getElementById("acc-sub-trial-balance") || document.getElementById("accounting-tab-content");
  if (!container) return;
  const totalIncome = (allTransactions || []).filter(t => t.status !== 'voided' && t.status !== 'reversal' && Number(t.amount) > 0).reduce((s, t) => s + (Number(t.amount)||0), 0);
  const expByCategory = {};
  (allExpenditures || []).filter(e => !isSystemConfigRow(e) && e.status !== 'void' && e.status !== 'voided' && e.status !== 'reversed' && e.status !== 'reversal' && Number(e.amount) > 0).forEach(e => {
    const cat = e.category || "Miscellaneous";
    expByCategory[cat] = (expByCategory[cat] || 0) + (Number(e.amount)||0);
  });
  const totalExp = Object.values(expByCategory).reduce((s, v) => s + v, 0);
  const surplus = totalIncome - totalExp;
  container.innerHTML = `<div style="padding:1rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
        <h3 style="margin:0;font-size:1rem;font-weight:800;">Trial Balance — FY 2083/84</h3>
        <button class="btn btn-secondary" onclick="window.exportTrialBalanceXLSX()" style="font-size:0.75rem;padding:0.4rem 0.8rem;">Export Excel</button>
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:0.82rem;">
        <thead><tr style="background:var(--primary);color:white;">
          <th style="padding:0.65rem 0.75rem;text-align:left;">Account Name</th>
          <th style="padding:0.65rem 0.75rem;text-align:right;width:160px;">Debit (Rs.)</th>
          <th style="padding:0.65rem 0.75rem;text-align:right;width:160px;">Credit (Rs.)</th>
        </tr></thead><tbody>
        <tr style="background:#f0fdf4;">
          <td style="padding:0.5rem 0.75rem;color:#15803d;font-weight:600;">Fee Income (Student Fees Collected)</td>
          <td style="padding:0.5rem 0.75rem;text-align:right;color:#94a3b8;">—</td>
          <td style="padding:0.5rem 0.75rem;text-align:right;font-weight:700;color:#15803d;">Rs. ${totalIncome.toLocaleString()}</td>
        </tr>
        ${Object.entries(expByCategory).map(([cat,amt])=>`<tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:0.5rem 0.75rem;">${escapeHtml(cat)}</td>
          <td style="padding:0.5rem 0.75rem;text-align:right;font-weight:600;color:#dc2626;">Rs. ${Number(amt).toLocaleString()}</td>
          <td style="padding:0.5rem 0.75rem;text-align:right;color:#94a3b8;">—</td>
        </tr>`).join('')}
        </tbody><tfoot>
        <tr style="background:#1e293b;color:white;font-weight:800;">
          <td style="padding:0.75rem;">TOTAL</td>
          <td style="padding:0.75rem;text-align:right;">Rs. ${totalExp.toLocaleString()}</td>
          <td style="padding:0.75rem;text-align:right;">Rs. ${totalIncome.toLocaleString()}</td>
        </tr>
        <tr style="background:${surplus>=0?'#f0fdf4':'#fef2f2'};font-weight:700;">
          <td style="padding:0.65rem 0.75rem;">${surplus>=0?'Net Surplus':'Net Deficit'}</td>
          <td colspan="2" style="padding:0.65rem 0.75rem;text-align:right;color:${surplus>=0?'#15803d':'#dc2626'};">Rs. ${Math.abs(surplus).toLocaleString()}</td>
        </tr>
        </tfoot>
      </table></div>
      <p style="font-size:0.7rem;color:var(--text-muted);margin-top:0.75rem;">Suitable for annual audit handoff. Ensure all income and expenditure vouchers are entered before printing.</p>
    </div>`;
  if (window.lucide) lucide.createIcons();
};

window.renderIncomeExpenditure = function() {
  const container = document.getElementById("acc-sub-pnl") || document.getElementById("accounting-tab-content");
  if (!container) return;
  const totalIncome = (allTransactions || []).filter(t => t.status !== 'voided' && t.status !== 'reversal' && Number(t.amount) > 0).reduce((s, t) => s + (Number(t.amount)||0), 0);
  const expByCategory = {};
  (allExpenditures || []).filter(e => !isSystemConfigRow(e) && e.status !== 'void' && e.status !== 'voided' && e.status !== 'reversed' && e.status !== 'reversal' && Number(e.amount) > 0).forEach(e => {
    const cat = e.category || "Miscellaneous";
    expByCategory[cat] = (expByCategory[cat] || 0) + (Number(e.amount)||0);
  });
  const totalExp = Object.values(expByCategory).reduce((s, v) => s + v, 0);
  const surplus = totalIncome - totalExp;
  container.innerHTML = `<div style="padding:1rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
        <h3 style="margin:0;font-size:1rem;font-weight:800;">Income &amp; Expenditure — FY 2083/84</h3>
        <button class="btn btn-primary" onclick="window.exportAnnualReportXLSX()" style="font-size:0.75rem;padding:0.4rem 0.8rem;">Full Annual Report (Excel)</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem;">
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:1rem;">
          <div style="font-size:0.72rem;font-weight:800;color:#15803d;text-transform:uppercase;margin-bottom:0.75rem;">Income</div>
          <div style="display:flex;justify-content:space-between;padding:0.4rem 0;border-bottom:1px solid #e2e8f0;font-size:0.82rem;">
            <span>Fee Income</span><strong style="color:#15803d;">Rs. ${totalIncome.toLocaleString()}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;padding:0.5rem 0 0;font-weight:800;font-size:0.88rem;">
            <span>Total Income</span><span style="color:#15803d;">Rs. ${totalIncome.toLocaleString()}</span>
          </div>
        </div>
        <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:1rem;">
          <div style="font-size:0.72rem;font-weight:800;color:#dc2626;text-transform:uppercase;margin-bottom:0.75rem;">Expenditure</div>
          ${Object.entries(expByCategory).map(([cat,amt])=>`<div style="display:flex;justify-content:space-between;padding:0.35rem 0;border-bottom:1px solid #fee2e2;font-size:0.79rem;"><span>${escapeHtml(cat)}</span><strong style="color:#dc2626;">Rs. ${Number(amt).toLocaleString()}</strong></div>`).join('')}
          <div style="display:flex;justify-content:space-between;padding:0.5rem 0 0;font-weight:800;font-size:0.88rem;">
            <span>Total Expenditure</span><span style="color:#dc2626;">Rs. ${totalExp.toLocaleString()}</span>
          </div>
        </div>
      </div>
      <div style="background:${surplus>=0?'linear-gradient(135deg,#15803d,#22c55e)':'linear-gradient(135deg,#dc2626,#f87171)'};color:white;border-radius:12px;padding:1.25rem;text-align:center;">
        <div style="font-size:0.72rem;font-weight:700;opacity:0.85;text-transform:uppercase;">${surplus>=0?'NET SURPLUS':'NET DEFICIT'} — FY 2083/84</div>
        <div style="font-size:2rem;font-weight:900;margin:0.25rem 0;">Rs. ${Math.abs(surplus).toLocaleString()}</div>
        <div style="font-size:0.75rem;opacity:0.8;">Income: Rs. ${totalIncome.toLocaleString()} | Expenditure: Rs. ${totalExp.toLocaleString()}</div>
      </div>
    </div>`;
  if (window.lucide) lucide.createIcons();
};

window.renderSalaryRegister = function() {
  const container = document.getElementById("acc-sub-salary-register") || document.getElementById("accounting-tab-content");
  if (!container) return;
  const rows = salaryState.rows || [];
  const fmt = n => 'Rs. ' + (Number(n)||0).toLocaleString();
  container.innerHTML = `<div style="padding:1rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
        <h3 style="margin:0;font-size:1rem;font-weight:800;">Staff Salary Register — FY 2083/84</h3>
        <div style="display:flex;gap:0.5rem;">
          <button class="btn btn-secondary" onclick="window.switchTab('salary')" style="font-size:0.75rem;padding:0.4rem 0.8rem;">Go to Payroll</button>
          <button class="btn btn-primary" onclick="window.exportAnnualReportXLSX()" style="font-size:0.75rem;padding:0.4rem 0.8rem;">Export All Reports</button>
        </div>
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:0.78rem;min-width:1000px;">
        <thead><tr style="background:var(--primary);color:white;text-transform:uppercase;font-size:0.7rem;">
          <th style="padding:0.5rem;">SN</th><th style="padding:0.5rem;text-align:left;">Name / Post</th>
          <th style="padding:0.5rem;text-align:center;">Type</th>
          <th style="padding:0.5rem;text-align:right;">Basic</th><th style="padding:0.5rem;text-align:right;">Lagani</th>
          <th style="padding:0.5rem;text-align:right;">Incentive</th><th style="padding:0.5rem;text-align:right;">Mahangi</th>
          <th style="padding:0.5rem;text-align:right;">Gross</th><th style="padding:0.5rem;text-align:right;">TDS</th>
          <th style="padding:0.5rem;text-align:right;">PF/KSK/SSF</th><th style="padding:0.5rem;text-align:right;">Net Pay</th>
        </tr></thead><tbody>
        ${rows.length===0?'<tr><td colspan="11" style="padding:2rem;text-align:center;color:var(--text-muted);">Load salary data first from the Payroll tab.</td></tr>':
          rows.map((r,i)=>`<tr style="border-bottom:1px solid #f1f5f9;${i%2?'background:#f8fafc':''}">
            <td style="padding:0.4rem 0.5rem;color:var(--text-muted);">${i+1}</td>
            <td style="padding:0.4rem 0.5rem;font-weight:600;">${escapeHtml(r.name)}<br><span style="font-size:0.68rem;color:var(--text-muted);">${escapeHtml(r.post)}</span></td>
            <td style="padding:0.4rem 0.5rem;text-align:center;"><span style="background:${r.teacherType==='government'?'#dcfce7':'#f0f9ff'};color:${r.teacherType==='government'?'#15803d':'#0369a1'};font-size:0.65rem;font-weight:700;padding:2px 5px;border-radius:4px;">${r.teacherType==='government'?'GOV':'PVT'}</span></td>
            <td style="padding:0.4rem 0.5rem;text-align:right;">${fmt(r.basic)}</td>
            <td style="padding:0.4rem 0.5rem;text-align:right;color:#0369a1;">${fmt(r.lagani)}</td>
            <td style="padding:0.4rem 0.5rem;text-align:right;color:#0369a1;">${fmt(r.incentive)}</td>
            <td style="padding:0.4rem 0.5rem;text-align:right;">${fmt(r.mahangi)}</td>
            <td style="padding:0.4rem 0.5rem;text-align:right;font-weight:700;color:var(--primary);">${fmt(r.grossEarnings)}</td>
            <td style="padding:0.4rem 0.5rem;text-align:right;color:#dc2626;font-weight:600;">${fmt(r.tax)}</td>
            <td style="padding:0.4rem 0.5rem;text-align:right;color:#7c3aed;">${fmt(r.retirementContribution)}</td>
            <td style="padding:0.4rem 0.5rem;text-align:right;font-weight:800;color:#0369a1;">${fmt(r.netAmount)}</td>
          </tr>`).join('')}
        </tbody>
        ${rows.length>0?`<tfoot style="background:#1e293b;color:white;font-weight:800;">
          <tr>
            <td colspan="3" style="padding:0.65rem 0.5rem;">TOTAL (${rows.length} staff)</td>
            <td style="padding:0.65rem 0.5rem;text-align:right;">${fmt(rows.reduce((s,r)=>s+(r.basic||0),0))}</td>
            <td style="padding:0.65rem 0.5rem;text-align:right;">${fmt(rows.reduce((s,r)=>s+(r.lagani||0),0))}</td>
            <td style="padding:0.65rem 0.5rem;text-align:right;">${fmt(rows.reduce((s,r)=>s+(r.incentive||0),0))}</td>
            <td style="padding:0.65rem 0.5rem;text-align:right;">${fmt(rows.reduce((s,r)=>s+(r.mahangi||0),0))}</td>
            <td style="padding:0.65rem 0.5rem;text-align:right;">${fmt(rows.reduce((s,r)=>s+(r.grossEarnings||0),0))}</td>
            <td style="padding:0.65rem 0.5rem;text-align:right;color:#fca5a5;">${fmt(rows.reduce((s,r)=>s+(r.tax||0),0))}</td>
            <td style="padding:0.65rem 0.5rem;text-align:right;color:#c4b5fd;">${fmt(rows.reduce((s,r)=>s+(r.retirementContribution||0),0))}</td>
            <td style="padding:0.65rem 0.5rem;text-align:right;color:#7dd3fc;">${fmt(rows.reduce((s,r)=>s+(r.netAmount||0),0))}</td>
          </tr>
        </tfoot>`:''}
      </table></div>
    </div>`;
  if (window.lucide) lucide.createIcons();
};

window.exportTrialBalanceXLSX = function() {
  if (!window.XLSX) { toast("Excel library not loaded."); return; }
  const wb = window.XLSX.utils.book_new();
  const totalFees = allTransactions.filter(t => t.status !== 'voided' && t.status !== 'void' && t.status !== 'reversal').reduce((s, t) => s + (Number(t.amount)||0), 0);
  const expByCategory = {};
  allExpenditures.filter(e => e.status !== 'void' && e.status !== 'voided' && e.status !== 'reversal' && !(typeof isSystemConfigRow === 'function' && isSystemConfigRow(e)) && Number(e.amount) > 0).forEach(e => {
    const cat = e.category || "Miscellaneous";
    expByCategory[cat] = (expByCategory[cat] || 0) + (Number(e.amount)||0);
  });
  const totalExp = Object.values(expByCategory).reduce((s, v) => s + v, 0);
  const rows = [
    ["TRIAL BALANCE — FY 2083/84", "", ""],
    ["Account Name", "Debit (Rs.)", "Credit (Rs.)"],
    ["Fee Income (Student Fees Collected)", "", totalFees],
    ...Object.entries(expByCategory).map(([cat, amt]) => [cat, amt, ""]),
    ["", "", ""],
    ["TOTAL", totalExp, totalFees],
    ["Net Surplus / (Deficit)", "", totalFees - totalExp],
  ];
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(rows), "Trial Balance");
  window.XLSX.writeFile(wb, "TrialBalance_FY2083-84.xlsx");
  toast("Trial Balance exported!");
};

window.exportAnnualReportXLSX = function() {
  if (!window.XLSX) { toast("Excel library not loaded."); return; }
  const wb = window.XLSX.utils.book_new();
  const totalFees = allTransactions.filter(t => t.status !== 'voided' && t.status !== 'void' && t.status !== 'reversal').reduce((s, t) => s + (Number(t.amount)||0), 0);
  const expByCategory = {};
  allExpenditures.filter(e => e.status !== 'void' && e.status !== 'voided' && e.status !== 'reversal' && !(typeof isSystemConfigRow === 'function' && isSystemConfigRow(e)) && Number(e.amount) > 0).forEach(e => {
    const cat = e.category || "Miscellaneous";
    expByCategory[cat] = (expByCategory[cat] || 0) + (Number(e.amount)||0);
  });
  const totalExp = Object.values(expByCategory).reduce((s, v) => s + v, 0);
  // Sheet 1: Income & Expenditure
  const ieRows = [["INCOME & EXPENDITURE STATEMENT — FY 2083/84",""],
    ["INCOME","Amount (Rs.)"],["Fee Income (Student Fees)",totalFees],["TOTAL INCOME",totalFees],["",""],
    ["EXPENDITURE","Amount (Rs.)"],
    ...Object.entries(expByCategory).map(([cat,amt])=>[cat,amt]),
    ["TOTAL EXPENDITURE",totalExp],["",""],["NET SURPLUS / (DEFICIT)",totalFees-totalExp]];
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(ieRows), "Income & Expenditure");
  // Sheet 2: Trial Balance
  const tbRows = [["TRIAL BALANCE — FY 2083/84","",""],["Account","Debit","Credit"],
    ["Fee Income","",totalFees],
    ...Object.entries(expByCategory).map(([cat,amt])=>[cat,amt,""]),
    ["","",""],["TOTAL",totalExp,totalFees],["Net Surplus/(Deficit)","",totalFees-totalExp]];
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(tbRows), "Trial Balance");
  // Sheet 3: Salary Register
  const srows = salaryState.rows || [];
  const salRows = [["STAFF SALARY REGISTER — FY 2083/84"],
    ["SN","Name","Post","Type","PAN","Basic","Lagani","Incentive","Principal Allow.","Durgam Bhatta","Mahangi","Dashain","Extra","Gross Earnings","TDS (Income Tax)","PF/SSF/KSK (Emp)","Employer Contrib.","Net Pay"],
    ...srows.map((r,i)=>[i+1,r.name,r.post,r.teacherType||"private",r.pan||"",r.basic||0,r.lagani||0,r.incentive||0,r.principalAllowance||0,r.durgamBhatta||0,r.mahangi||0,r.dashain||0,r.extra||0,r.grossEarnings||0,r.tax||0,r.retirementContribution||0,r.employerContribution||0,r.netAmount||0]),
    ["","","","","",
      srows.reduce((s,r)=>s+(r.basic||0),0), srows.reduce((s,r)=>s+(r.lagani||0),0),
      srows.reduce((s,r)=>s+(r.incentive||0),0), srows.reduce((s,r)=>s+(r.principalAllowance||0),0),
      srows.reduce((s,r)=>s+(r.durgamBhatta||0),0), srows.reduce((s,r)=>s+(r.mahangi||0),0),
      srows.reduce((s,r)=>s+(r.dashain||0),0), srows.reduce((s,r)=>s+(r.extra||0),0),
      srows.reduce((s,r)=>s+(r.grossEarnings||0),0), srows.reduce((s,r)=>s+(r.tax||0),0),
      srows.reduce((s,r)=>s+(r.retirementContribution||0),0), srows.reduce((s,r)=>s+(r.employerContribution||0),0),
      srows.reduce((s,r)=>s+(r.netAmount||0),0)]];
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(salRows), "Salary Register");
  // Sheet 4: TDS / e-TDS Register
  const tdsRows = [["TDS REGISTER — FY 2083/84 (e-TDS Compatible)"],
    ["SN","Employee Name","PAN No.","Designation","Teacher Type","Monthly Gross","Monthly TDS","Annual TDS"],
    ...srows.map((r,i)=>[i+1,r.name,r.pan||"",r.post,r.teacherType||"private",r.grossEarnings||0,r.tax||0,((r.tax||0)*12).toFixed(2)])];
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(tdsRows), "TDS Register");
  window.XLSX.writeFile(wb, "HolyGarden_Annual_Accounts_FY2083-84.xlsx");
  toast("Full Annual Report exported! (I&E + Trial Balance + Salary + TDS)");
};

// Route sub-tabs in accounting panel
(function() {
  const _orig = window.switchAccountingSubTab;
  window.switchAccountingSubTab = function(tabId) {
    document.querySelectorAll('.accounting-tab-btn, .sub-tab-btn').forEach(b => {
      const onclickAttr = b.getAttribute('onclick') || '';
      b.classList.toggle('active', onclickAttr.includes(tabId));
    });
    document.querySelectorAll('.acc-sub-content').forEach(el => {
      el.style.display = (el.id === 'acc-sub-' + tabId) ? 'block' : 'none';
    });
    if (tabId === 'trial-balance') {
      window.renderTrialBalance && window.renderTrialBalance();
    } else if (tabId === 'pnl') {
      window.renderIncomeExpenditure && window.renderIncomeExpenditure();
    } else if (tabId === 'salary-register') {
      window.renderSalaryRegister && window.renderSalaryRegister();
    } else if (typeof _orig === 'function') {
      _orig(tabId);
    }
  };
})();

window.runAccountingSql = async function() {
  const input = document.getElementById("sql-query-input");
  const container = document.getElementById("sql-results-container");
  const errOutput = document.getElementById("sql-error-output");
  if (!input || !container) return;
  const sql = input.value.trim();
  if (!sql) return;
  errOutput.innerText = "";

  // ── Security gate: only Admin role may run SQL ──────────────────────────
  if (typeof AcctEngine !== "undefined" && !AcctEngine.isAdmin()) {
    errOutput.innerText = "🔒 Access Restricted: SQL editor is available to Admin role only.";
    container.innerHTML = "";
    return;
  }

  container.innerHTML = "<p style='color:var(--text-muted);font-size:0.75rem;'>Executing query...</p>";
  try {
    let data;
    if (typeof AcctEngine !== "undefined" && AcctEngine.ledgerReady()) {
      // Use secure read-only RPC (SELECT-only enforced at DB level)
      data = await AcctEngine.runReadonlySql(sql);
    } else {
      // Legacy: call exec_sql if still present
      const { data: d, error } = await v1.rpc('exec_sql', { query: sql });
      if (error) throw error;
      data = d;
    }
    if (!data || !data.length) {
      container.innerHTML = "<p style='color:var(--text-muted);font-size:0.75rem;'>Query completed with 0 rows.</p>";
      return;
    }
    const cols = Object.keys(data[0]);
    let table = '<table class="table" style="width:100%;font-size:0.75rem;"><thead><tr>';
    cols.forEach(c => table += `<th>${escapeHtml(c)}</th>`);
    table += '</tr></thead><tbody>';
    data.forEach(row => {
      table += '<tr>';
      cols.forEach(c => table += `<td>${escapeHtml(String(row[c] ?? ''))}</td>`);
      table += '</tr>';
    });
    table += '</tbody></table>';
    container.innerHTML = table;
  } catch (err) {
    errOutput.innerText = "Error: " + (err.message || String(err));
    container.innerHTML = "";
  }
};

// ============================================================================
// BULK MONTHLY FEE BILLING (WITH EXTRA CLASS LINKING & DUPLICATE GUARD)
// ============================================================================

const SCHOOL_FACILITIES_KEY = "hg_school_facilities_v1";

function loadSchoolFacilities() {
  try {
    const raw = JSON.parse(localStorage.getItem(SCHOOL_FACILITIES_KEY) || "{}");
    return {
      classTemplates: raw.classTemplates || {},
      transportRoutes: Array.isArray(raw.transportRoutes) && raw.transportRoutes.length ? raw.transportRoutes : [
        { id: "tr_1", name: "Bhaktapur Local Route", fee: 1200 },
        { id: "tr_2", name: "Suryabinayak / Thimi Route", fee: 1500 },
        { id: "tr_3", name: "Kathmandu Ring Road Route", fee: 2000 }
      ],
      hostelTiers: Array.isArray(raw.hostelTiers) && raw.hostelTiers.length ? raw.hostelTiers : [
        { id: "hs_1", name: "Day Scholar (Meals Only)", fee: 3500 },
        { id: "hs_2", name: "Full Boarding & Mess", fee: 8500 }
      ],
      studentPrefs: raw.studentPrefs || {}
    };
  } catch (_) {
    return { classTemplates: {}, transportRoutes: [], hostelTiers: [], studentPrefs: {} };
  }
}

function saveSchoolFacilities(data) {
  localStorage.setItem(SCHOOL_FACILITIES_KEY, JSON.stringify(data));
  syncSystemConfigRow("School Facilities Config", data);
}

window.openFeeStructuresModal = function (section = "classes", targetClass = null) {
  const store = loadSchoolFacilities();
  const classes = [...new Set((allStudents || []).map(s => s.class).filter(Boolean))].sort((a, b) => (parseInt((a.match(/\d+/) || ["0"])[0], 10) - parseInt((b.match(/\d+/) || ["0"])[0], 10)));
  const activeCls = targetClass || classes[0] || "1";
  const tpl = store.classTemplates[activeCls] || { tuition: 2500, computer: 0, lab: 0, eca: 0, exam: 0 };

  let body = "";
  if (section === "classes") {
    body = `
      <div class="form-group">
        <label class="form-label">Select Class to Configure</label>
        <select id="fs-class-select" class="form-input" onchange="window.openFeeStructuresModal('classes', this.value)">
          ${(classes.length ? classes : ["Nursery", "LKG", "UKG", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]).map(c => `<option value="${escapeHtml(c)}" ${c === activeCls ? "selected" : ""}>Class ${escapeHtml(c)}</option>`).join("")}
        </select>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
        <div class="form-group"><label class="form-label">Monthly Tuition (Rs.)</label><input type="number" id="fs-tuition" class="form-input" value="${tpl.tuition || 0}"></div>
        <div class="form-group"><label class="form-label">Computer Fee (Rs.)</label><input type="number" id="fs-computer" class="form-input" value="${tpl.computer || 0}"></div>
        <div class="form-group"><label class="form-label">Science/Lab Fee (Rs.)</label><input type="number" id="fs-lab" class="form-input" value="${tpl.lab || 0}"></div>
        <div class="form-group"><label class="form-label">ECA / Sports (Rs.)</label><input type="number" id="fs-eca" class="form-input" value="${tpl.eca || 0}"></div>
      </div>
      <div class="form-group"><label class="form-label">Exam / Library Add-on (Rs.)</label><input type="number" id="fs-exam" class="form-input" value="${tpl.exam || 0}"></div>
      <button class="btn btn-primary btn-block" onclick="window.saveClassFeeTemplate()">Save Class ${escapeHtml(activeCls)} Template</button>
    `;
  } else if (section === "facilities") {
    body = `
      <h4 style="margin:0 0 0.4rem 0; font-size:0.9rem;">🚌 School Bus / Transport Routes</h4>
      <div style="margin-bottom:0.75rem;">
        ${store.transportRoutes.map(r => `<div style="display:flex; justify-content:space-between; align-items:center; padding:6px 8px; background:#f8fafc; border-radius:6px; margin-bottom:4px; font-size:0.8rem;"><span>${escapeHtml(r.name)}</span><strong>Rs. ${Number(r.fee).toLocaleString()}/mo</strong></div>`).join("")}
        <div style="display:flex; gap:0.4rem; margin-top:0.4rem;">
          <input type="text" id="new-tr-name" class="form-input" placeholder="New route name" style="flex:2;">
          <input type="number" id="new-tr-fee" class="form-input" placeholder="Rs." style="flex:1;">
          <button class="btn btn-sm btn-primary" onclick="window.addFacilityMaster('transport')">+ Add</button>
        </div>
      </div>
      <h4 style="margin:0.75rem 0 0.4rem 0; font-size:0.9rem;">🏠 Hostel &amp; Boarding Tiers</h4>
      <div>
        ${store.hostelTiers.map(h => `<div style="display:flex; justify-content:space-between; align-items:center; padding:6px 8px; background:#f8fafc; border-radius:6px; margin-bottom:4px; font-size:0.8rem;"><span>${escapeHtml(h.name)}</span><strong>Rs. ${Number(h.fee).toLocaleString()}/mo</strong></div>`).join("")}
        <div style="display:flex; gap:0.4rem; margin-top:0.4rem;">
          <input type="text" id="new-hs-name" class="form-input" placeholder="Hostel tier name" style="flex:2;">
          <input type="number" id="new-hs-fee" class="form-input" placeholder="Rs." style="flex:1;">
          <button class="btn btn-sm btn-primary" onclick="window.addFacilityMaster('hostel')">+ Add</button>
        </div>
      </div>
    `;
  } else {
    const firstStu = (allStudents || [])[0];
    const selId = targetClass && (allStudents || []).some(s => String(s.id) === String(targetClass)) ? targetClass : (firstStu ? firstStu.id : "");
    const sp = store.studentPrefs[selId] || { transportRouteId: "", hostelTierId: "", scholarshipPct: 0, scholarshipFixed: 0 };
    body = `
      <div class="form-group">
        <label class="form-label">Select Student</label>
        <select id="sf-student-select" class="form-input" onchange="window.openFeeStructuresModal('students', this.value)">
          ${(allStudents || []).map(s => `<option value="${escapeHtml(String(s.id))}" ${String(s.id) === String(selId) ? "selected" : ""}>${escapeHtml(s.name)} (Class ${escapeHtml(s.class)})</option>`).join("")}
        </select>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
        <div class="form-group">
          <label class="form-label">Transport Route</label>
          <select id="sf-transport" class="form-input">
            <option value="">None</option>
            ${store.transportRoutes.map(r => `<option value="${escapeHtml(r.id)}" ${sp.transportRouteId === r.id ? "selected" : ""}>${escapeHtml(r.name)} (Rs. ${r.fee})</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Hostel / Boarding</label>
          <select id="sf-hostel" class="form-input">
            <option value="">None</option>
            ${store.hostelTiers.map(h => `<option value="${escapeHtml(h.id)}" ${sp.hostelTierId === h.id ? "selected" : ""}>${escapeHtml(h.name)} (Rs. ${h.fee})</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Tuition Scholarship (%)</label>
          <input type="number" id="sf-sch-pct" class="form-input" value="${sp.scholarshipPct || 0}" min="0" max="100">
        </div>
        <div class="form-group">
          <label class="form-label">Fixed Concession (Rs./mo)</label>
          <input type="number" id="sf-sch-fixed" class="form-input" value="${sp.scholarshipFixed || 0}" min="0">
        </div>
      </div>
      <button class="btn btn-primary btn-block" onclick="window.saveStudentFacilityPref()" ${!selId ? "disabled" : ""}>Save Student Facility &amp; Scholarship</button>
    `;
  }

  openModal(`
    <div class="modal-handle"></div>
    <h2 style="margin:0 0 0.65rem 0; font-size:1.1rem; font-weight:800; color:var(--primary);">🏫 Fee Structures, Facilities &amp; Scholarships</h2>
    <div style="display:flex; gap:0.4rem; flex-wrap:wrap; margin-bottom:0.85rem;">
      <button class="btn btn-sm ${section === "classes" ? "btn-primary" : "btn-ghost"}" onclick="window.openFeeStructuresModal('classes')">Class Fees</button>
      <button class="btn btn-sm ${section === "facilities" ? "btn-primary" : "btn-ghost"}" onclick="window.openFeeStructuresModal('facilities')">Transport &amp; Hostel</button>
      <button class="btn btn-sm ${section === "students" ? "btn-primary" : "btn-ghost"}" onclick="window.openFeeStructuresModal('students')">Student Enrollment</button>
    </div>
    ${body}
    <button class="btn btn-ghost btn-block" style="margin-top:0.5rem;" onclick="window.closeModal()">Close</button>
  `);
};

window.saveClassFeeTemplate = function () {
  const cls = document.getElementById("fs-class-select")?.value;
  if (!cls) return;
  const store = loadSchoolFacilities();
  store.classTemplates[cls] = {
    tuition: Number(document.getElementById("fs-tuition")?.value || 0),
    computer: Number(document.getElementById("fs-computer")?.value || 0),
    lab: Number(document.getElementById("fs-lab")?.value || 0),
    eca: Number(document.getElementById("fs-eca")?.value || 0),
    exam: Number(document.getElementById("fs-exam")?.value || 0)
  };
  saveSchoolFacilities(store);
  toast(`✅ Saved fee template for Class ${cls}!`);
};

window.addFacilityMaster = function (kind) {
  const store = loadSchoolFacilities();
  if (kind === "transport") {
    const name = (document.getElementById("new-tr-name")?.value || "").trim();
    const fee = Number(document.getElementById("new-tr-fee")?.value || 0);
    if (!name || fee <= 0) { toast("Enter route name and fee."); return; }
    store.transportRoutes.push({ id: "tr_" + Date.now(), name, fee });
  } else {
    const name = (document.getElementById("new-hs-name")?.value || "").trim();
    const fee = Number(document.getElementById("new-hs-fee")?.value || 0);
    if (!name || fee <= 0) { toast("Enter tier name and fee."); return; }
    store.hostelTiers.push({ id: "hs_" + Date.now(), name, fee });
  }
  saveSchoolFacilities(store);
  window.openFeeStructuresModal("facilities");
};

window.saveStudentFacilityPref = function () {
  const sid = document.getElementById("sf-student-select")?.value;
  if (!sid) return;
  const store = loadSchoolFacilities();
  store.studentPrefs[sid] = {
    transportRouteId: document.getElementById("sf-transport")?.value || "",
    hostelTierId: document.getElementById("sf-hostel")?.value || "",
    scholarshipPct: Math.max(0, Math.min(100, Number(document.getElementById("sf-sch-pct")?.value || 0))),
    scholarshipFixed: Math.max(0, Number(document.getElementById("sf-sch-fixed")?.value || 0))
  };
  saveSchoolFacilities(store);
  toast("✅ Student transport/hostel & scholarship updated!");
};

window.onBulkBillingClassChange = function (cls) {
  const store = loadSchoolFacilities();
  const tpl = store.classTemplates[cls];
  if (!tpl) return;
  const tEl = document.getElementById("bb-tuition");
  const eEl = document.getElementById("bb-extra");
  if (tEl) tEl.value = Number(tpl.tuition || 0);
  if (eEl) eEl.value = Number(tpl.computer || 0) + Number(tpl.lab || 0) + Number(tpl.eca || 0) + Number(tpl.exam || 0);
};

window.openBulkMonthlyBillingModal = function () {
  const classes = [...new Set((allStudents || []).map(s => s.class).filter(Boolean))].sort((a, b) => {
    const na = parseInt((a.match(/\d+/) || ["0"])[0], 10);
    const nb = parseInt((b.match(/\d+/) || ["0"])[0], 10);
    return na - nb;
  });

  openModal(`
    <div style="padding:0.25rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.25rem;">
        <h2 style="margin:0; font-size:1.15rem; font-weight:800; color:var(--primary);">🧾 Bulk Monthly Fee Billing</h2>
        <button type="button" class="btn btn-xs btn-secondary" onclick="window.openFeeStructuresModal('classes')">⚙️ Facilities Setup</button>
      </div>
      <p style="margin:0 0 1rem 0; font-size:0.78rem; color:var(--text-muted);">Generate monthly bills with Class Templates, Transport, Hostel, and Student Scholarships.</p>
      <form id="bulk-billing-form" onsubmit="window.runBulkMonthlyBilling(event)">
        <div class="form-group">
          <label class="form-label">Target Class</label>
          <select id="bb-class" class="form-input" onchange="window.onBulkBillingClassChange(this.value)" required>
            <option value="ALL">All Classes (${(allStudents || []).length} students)</option>
            ${classes.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)} (${allStudents.filter(s => s.class === c).length} students)</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Month / Term Label</label>
          <input type="text" id="bb-term" class="form-input" placeholder="e.g. Mangsir 2083 Monthly Fee" required>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">
          <div class="form-group">
            <label class="form-label">Base Tuition (Rs.)</label>
            <input type="number" id="bb-tuition" class="form-input" min="0" step="1" placeholder="e.g. 2500" required>
          </div>
          <div class="form-group">
            <label class="form-label">Lab/Computer/Exam Add-on (Rs.)</label>
            <input type="number" id="bb-extra" class="form-input" min="0" step="1" value="0" placeholder="0">
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">
          <div class="form-group">
            <label class="form-label">Flat Class Discount (Rs.)</label>
            <input type="number" id="bb-discount" class="form-input" min="0" step="1" value="0">
          </div>
          <div class="form-group">
            <label class="form-label">Due Date (A.D.)</label>
            <input type="date" id="bb-due-date" class="form-input" value="${new Date().toISOString().split('T')[0]}">
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.4rem; margin-bottom:0.65rem; font-size:0.76rem; background:#f8fafc; padding:0.6rem 0.75rem; border-radius:8px; border:1px solid #e2e8f0;">
          <label style="display:flex; align-items:center; gap:0.35rem; margin:0; cursor:pointer;"><input type="checkbox" id="bb-use-template" checked> Per-Class Fee Template (when All Classes)</label>
          <label style="display:flex; align-items:center; gap:0.35rem; margin:0; cursor:pointer;"><input type="checkbox" id="bb-include-transport" checked> Include Enrolled Transport Fee</label>
          <label style="display:flex; align-items:center; gap:0.35rem; margin:0; cursor:pointer;"><input type="checkbox" id="bb-include-hostel" checked> Include Enrolled Hostel/Mess</label>
          <label style="display:flex; align-items:center; gap:0.35rem; margin:0; cursor:pointer;"><input type="checkbox" id="bb-apply-scholarship" checked> Apply Student Scholarships</label>
        </div>
        <div class="form-group" style="display:flex; align-items:center; gap:0.5rem; background:#f8fafc; padding:0.55rem 0.75rem; border-radius:8px; border:1px solid #e2e8f0;">
          <input type="checkbox" id="bb-notify" checked style="width:16px; height:16px;">
          <label for="bb-notify" style="font-size:0.8rem; font-weight:600; margin:0; cursor:pointer;">Notify parents via Status Bar Push &amp; Message</label>
        </div>
        <button type="submit" id="bb-submit-btn" class="btn btn-primary btn-block" style="margin-top:0.5rem;">
          Generate Bills Now
        </button>
      </form>
    </div>
  `);
};

window.runBulkMonthlyBilling = async function (e) {
  e.preventDefault();
  const targetClass = document.getElementById("bb-class")?.value || "ALL";
  const termLabel = (document.getElementById("bb-term")?.value || "").trim();
  const baseTuitionInput = Math.max(0, Number(document.getElementById("bb-tuition")?.value || 0));
  const extraFeeInput = Math.max(0, Number(document.getElementById("bb-extra")?.value || 0));
  const discount = Math.max(0, Number(document.getElementById("bb-discount")?.value || 0));
  const dueDate = document.getElementById("bb-due-date")?.value || new Date().toISOString().split('T')[0];
  const useTemplate = !!document.getElementById("bb-use-template")?.checked;
  const incTransport = !!document.getElementById("bb-include-transport")?.checked;
  const incHostel = !!document.getElementById("bb-include-hostel")?.checked;
  const applySch = !!document.getElementById("bb-apply-scholarship")?.checked;
  const shouldNotify = !!document.getElementById("bb-notify")?.checked;

  if (!termLabel) { toast("Please enter a valid month label."); return; }

  const targetStudents = (allStudents || []).filter(s => targetClass === "ALL" || s.class === targetClass);
  if (targetStudents.length === 0) {
    toast("No students found for the selected class.");
    return;
  }

  const facilities = loadSchoolFacilities();
  const trById = Object.fromEntries(facilities.transportRoutes.map(r => [r.id, r]));
  const hsById = Object.fromEntries(facilities.hostelTiers.map(h => [h.id, h]));

  if (!confirm(`Generate "${termLabel}" bills (with facilities & scholarships) for up to ${targetStudents.length} student(s)?\n(Already-billed students will be skipped automatically.)`)) {
    return;
  }

  const btn = document.getElementById("bb-submit-btn");
  if (btn) { btn.disabled = true; btn.textContent = "Generating bills…"; }

  let created = 0;
  let skipped = 0;
  let failed = 0;

  try {
    const existingSet = new Set(
      (allFees || [])
        .filter(f => f.status !== "voided" && f.status !== "reversal" && String(f.term_or_month || "").trim().toLowerCase().startsWith(termLabel.toLowerCase()))
        .map(f => String(f.student_id))
    );

    const ledgerOn = typeof AcctEngine !== "undefined" && AcctEngine.ledgerReady();

    for (const stu of targetStudents) {
      if (existingSet.has(String(stu.id))) {
        skipped++;
        continue;
      }
      const clsTpl = useTemplate && facilities.classTemplates[stu.class] ? facilities.classTemplates[stu.class] : null;
      const stuTuition = clsTpl ? Number(clsTpl.tuition || 0) : baseTuitionInput;
      const stuAddOns = clsTpl ? (Number(clsTpl.computer || 0) + Number(clsTpl.lab || 0) + Number(clsTpl.eca || 0) + Number(clsTpl.exam || 0)) : extraFeeInput;
      const pref = facilities.studentPrefs[stu.id] || {};
      const trAmt = incTransport && pref.transportRouteId && trById[pref.transportRouteId] ? Number(trById[pref.transportRouteId].fee || 0) : 0;
      const hsAmt = incHostel && pref.hostelTierId && hsById[pref.hostelTierId] ? Number(hsById[pref.hostelTierId].fee || 0) : 0;
      const schPctAmt = applySch && pref.scholarshipPct ? Math.round((stuTuition * Number(pref.scholarshipPct)) / 100) : 0;
      const schFixAmt = applySch && pref.scholarshipFixed ? Number(pref.scholarshipFixed) : 0;
      const netAmount = Math.max(0, stuTuition + stuAddOns + trAmt + hsAmt - schPctAmt - schFixAmt - discount);
      if (netAmount <= 0) { skipped++; continue; }

      const parts = [];
      if (trAmt > 0) parts.push(`Bus:${trAmt}`);
      if (hsAmt > 0) parts.push(`Hostel:${hsAmt}`);
      if (schPctAmt + schFixAmt > 0) parts.push(`Sch:-${schPctAmt + schFixAmt}`);
      const desc = parts.length ? `${termLabel} (${parts.join(", ")})` : termLabel;

      try {
        if (ledgerOn && typeof AcctEngine.createBill === "function") {
          await AcctEngine.createBill(stu.id, desc, netAmount, dueDate);
        } else {
          const { error: insErr } = await v1.from("fees").insert({
            student_id: stu.id,
            term_or_month: desc,
            total_fee: netAmount,
            paid_amount: 0,
            status: "unpaid",
            due_date: dueDate
          });
          if (insErr) throw insErr;
        }
        created++;

        if (shouldNotify) {
          const subj = `🧾 New Fee Bill: ${termLabel}`;
          const body = `A fee bill of Rs. ${netAmount} for ${stu.name} (${desc}) has been generated. Due date: ${dueDate}.`;
          try {
            await v1.from("notifications").insert({
              title: subj,
              body,
              type: "message",
              target_type: "individual",
              target_value: stu.id
            });
          } catch (_) {}
        }
      } catch (rowErr) {
        console.warn("Bulk bill error for student", stu.id, rowErr);
        failed++;
      }
    }

    toast(`✅ Bulk Billing done: ${created} created, ${skipped} skipped${failed ? `, ${failed} failed` : ""}.`, 5000);
    closeModal();
    await loadInitialData();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Generate Bills Now"; }
  }
};

// ============================================================================
// PARENT FEE DUE ALERTS BROADCASTER
// ============================================================================

window.openFeeDueAlertsModal = function () {
  const dueStudents = (allStudents || []).map(stu => {
    const stuFees = (allFees || []).filter(f => f.student_id === stu.id && f.status !== "voided" && f.status !== "reversal" && f.status !== "carried_forward");
    const due = stuFees.reduce((sum, f) => sum + Math.max(0, (Number(f.total_fee) || 0) - (Number(f.paid_amount) || 0)), 0);
    return { ...stu, due };
  }).filter(s => s.due > 0).sort((a, b) => b.due - a.due);

  const totalDue = dueStudents.reduce((acc, s) => acc + s.due, 0);
  window._pendingDueStudents = dueStudents;

  openModal(`
    <div style="padding:0.25rem;">
      <h2 style="margin:0 0 0.25rem 0; font-size:1.15rem; font-weight:800; color:var(--primary);">🔔 Send Fee Due Alerts</h2>
      <p style="margin:0 0 1rem 0; font-size:0.78rem; color:var(--text-muted);">
        <strong>${dueStudents.length}</strong> student(s) currently have unpaid dues totaling <strong>Rs. ${totalDue.toLocaleString()}</strong>.
      </p>
      <div class="form-group">
        <label class="form-label">Minimum Due Threshold (Rs.)</label>
        <input type="number" id="fda-min-due" class="form-input" value="1" min="1">
      </div>
      <div class="form-group">
        <label class="form-label">Custom Note (appended to reminder)</label>
        <input type="text" id="fda-note" class="form-input" value="Kindly clear the pending school fee at your earliest convenience via FonePay QR or school office.">
      </div>
      <div style="max-height:220px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:1rem;">
        ${dueStudents.length === 0
          ? `<p style="text-align:center; padding:1.5rem; color:var(--text-muted);">All students are cleared! No pending dues.</p>`
          : dueStudents.slice(0, 50).map(s => `
            <div style="display:flex; justify-content:space-between; padding:0.55rem 0.75rem; border-bottom:1px solid #f1f5f9; font-size:0.82rem;">
              <span><strong>${escapeHtml(s.name)}</strong> <span style="color:#64748b;">(${escapeHtml(s.class)})</span></span>
              <span style="font-weight:800; color:#dc2626;">Rs. ${s.due.toLocaleString()}</span>
            </div>
          `).join("")}
      </div>
      <button id="fda-send-btn" class="btn btn-primary btn-block" onclick="window.sendBulkFeeDueAlerts()" ${dueStudents.length === 0 ? "disabled" : ""}>
        Send Due Alerts to Parents
      </button>
    </div>
  `);
};

window.sendBulkFeeDueAlerts = async function () {
  const minDue = Math.max(1, Number(document.getElementById("fda-min-due")?.value || 1));
  const customNote = (document.getElementById("fda-note")?.value || "").trim();
  const targets = (window._pendingDueStudents || []).filter(s => s.due >= minDue);

  if (targets.length === 0) {
    toast("No students match the minimum due threshold.");
    return;
  }
  if (!confirm(`Send fee due notifications to ${targets.length} parent(s)?`)) return;

  const btn = document.getElementById("fda-send-btn");
  if (btn) { btn.disabled = true; btn.textContent = "Sending alerts…"; }

  let sent = 0;
  try {
    for (const s of targets) {
      const subject = `💳 Fee Due Reminder: ${s.name}`;
      const body = `Pending fee balance for ${s.name} (${s.class}) is Rs. ${s.due.toLocaleString()}. ${customNote}`;
      try {
        await v1.from("messages").insert({
          sender_id: window.currentUserId || window.currentUser?.id || null,
          target_type: "individual",
          target_value: s.id,
          recipient_id: s.id,
          subject,
          body
        });
      } catch (_) {}
      try {
        await v1.from("notifications").insert({
          title: subject,
          body,
          type: "message",
          target_type: "individual",
          target_value: s.id
        });
      } catch (_) {}
      sent++;
    }
    toast(`✅ Fee due reminders sent to ${sent} parent(s)!`, 4500);
    closeModal();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Send Due Alerts to Parents"; }
  }
};

// ============================================================================
// PRINTABLE FINANCIAL STATEMENTS (TRIAL BALANCE, I&E, BALANCE SHEET) & FY CLOSE
// ============================================================================

window.openFinancialStatementsModal = async function (activeView = "trial", fyId = null) {
  const fyList = [...(allFiscalYears || [])].sort((a, b) => String(b.year_bs || "").localeCompare(String(a.year_bs || "")));
  const activeFy = fyList.find(f => !f.is_closed) || fyList[0] || null;
  const resolvedFyId = fyId !== null ? fyId : (activeFy ? String(activeFy.id) : "all");
  const selectedFy = resolvedFyId === "all" ? null : (fyList.find(f => String(f.id) === String(resolvedFyId)) || null);
  const fyPeriodLabel = selectedFy ? `FY ${selectedFy.year_bs} (${formatDateLabel(selectedFy.start_date_ad)} – ${formatDateLabel(selectedFy.end_date_ad)})` : `All Fiscal Years (As of ${formatDateLabel(getLocalToday())})`;

  const fyOptionsHtml = `<option value="all" ${!selectedFy ? "selected" : ""}>All Fiscal Years</option>` +
    fyList.map(f => {
      const tag = f.is_closed ? " (Closed)" : (activeFy && String(f.id) === String(activeFy.id) ? " (Current)" : "");
      return `<option value="${escapeHtml(String(f.id))}" ${selectedFy && String(selectedFy.id) === String(f.id) ? "selected" : ""}>FY ${escapeHtml(f.year_bs)}${tag}</option>`;
    }).join("");

  let bodyHtml = "";
  let modalSheetRows = [];
  let sourceBadge = "";

  let vItemsRaw = [];
  const activeVoucherList = (allVouchers || []).filter(v => !v.is_cancelled);
  if (activeVoucherList.length > 0 && v1 && typeof v1.from === "function") {
    try {
      vItemsRaw = await safeFetchAll(
        (s, e) => v1.from("voucher_items").select("debit_amount, credit_amount, voucher_id, account_id, accounts(code, name_en, account_type), vouchers(date_ad, date_bs, voucher_number, is_cancelled)").range(s, e),
        "voucher_items"
      );
    } catch (_) {
      vItemsRaw = [];
    }
  }

  const usableVItems = (vItemsRaw || []).filter(item => item.vouchers && !item.vouchers.is_cancelled && item.accounts);

  if (usableVItems.length > 0) {
    sourceBadge = `<span style="font-size:0.68rem; background:#dcfce7; color:#166534; padding:2px 8px; border-radius:99px; font-weight:700;">Double-Entry General Ledger</span>`;
    const periodItems = usableVItems.filter(item => {
      if (!selectedFy) return true;
      const d = item.vouchers.date_ad;
      if (selectedFy.start_date_ad && d < selectedFy.start_date_ad) return false;
      if (selectedFy.end_date_ad && d > selectedFy.end_date_ad) return false;
      return true;
    });
    const cumItems = usableVItems.filter(item => {
      if (!selectedFy || !selectedFy.end_date_ad) return true;
      return !item.vouchers.date_ad || item.vouchers.date_ad <= selectedFy.end_date_ad;
    });

    if (activeView === "trial") {
      const accMap = {};
      periodItems.forEach(it => {
        const k = it.account_id;
        if (!accMap[k]) accMap[k] = { code: it.accounts.code, name: it.accounts.name_en, type: it.accounts.account_type, dr: 0, cr: 0 };
        accMap[k].dr += Number(it.debit_amount || 0);
        accMap[k].cr += Number(it.credit_amount || 0);
      });
      const rows = Object.values(accMap).sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true })).map(a => ({
        code: a.code,
        name: a.name,
        type: a.type,
        dr: a.dr > a.cr ? a.dr - a.cr : 0,
        cr: a.cr > a.dr ? a.cr - a.dr : 0
      }));
      const totalDr = rows.reduce((s, r) => s + r.dr, 0);
      const totalCr = rows.reduce((s, r) => s + r.cr, 0);
      const isBal = Math.abs(totalDr - totalCr) < 0.01;
      modalSheetRows = rows.map(r => ({ Code: r.code, Account: r.name, Type: r.type, Debit: r.dr, Credit: r.cr }));
      modalSheetRows.push({ Code: "TOTAL", Account: "", Type: "", Debit: totalDr, Credit: totalCr });

      bodyHtml = `
        <h3 style="margin:0 0 0.5rem 0; font-size:0.98rem;">Trial Balance — ${escapeHtml(fyPeriodLabel)}</h3>
        <table style="width:100%; border-collapse:collapse; font-size:0.82rem;">
          <thead><tr style="background:#f1f5f9; border-bottom:2px solid #cbd5e1;"><th style="padding:8px; text-align:left;">Account Head</th><th style="padding:8px; text-align:right;">Debit (Rs.)</th><th style="padding:8px; text-align:right;">Credit (Rs.)</th></tr></thead>
          <tbody>
            ${rows.map(r => `<tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:7px 8px;"><strong>${escapeHtml(r.code)}</strong> — ${escapeHtml(r.name)}</td><td style="padding:7px 8px; text-align:right;">${r.dr ? r.dr.toLocaleString() : "-"}</td><td style="padding:7px 8px; text-align:right;">${r.cr ? r.cr.toLocaleString() : "-"}</td></tr>`).join("")}
            <tr style="background:#f8fafc; font-weight:800; border-top:2px solid #94a3b8;"><td style="padding:8px;">TOTAL</td><td style="padding:8px; text-align:right;">Rs. ${totalDr.toLocaleString()}</td><td style="padding:8px; text-align:right;">Rs. ${totalCr.toLocaleString()}</td></tr>
          </tbody>
        </table>
        <div style="margin-top:0.6rem; padding:0.45rem 0.75rem; border-radius:6px; font-size:0.78rem; font-weight:700; background:${isBal ? "#dcfce7" : "#fee2e2"}; color:${isBal ? "#166534" : "#991b1b"};">
          ${isBal ? "✅ Double-entry Trial Balance is balanced (Total Debit = Total Credit)." : `⚠️ Out of balance by Rs. ${Math.abs(totalDr - totalCr).toFixed(2)}`}
        </div>
      `;
    } else if (activeView === "ie") {
      const incMap = {}, expMap = {};
      periodItems.forEach(it => {
        const t = it.accounts.account_type;
        const k = it.account_id;
        const dr = Number(it.debit_amount || 0), cr = Number(it.credit_amount || 0);
        if (t === "INCOME") {
          if (!incMap[k]) incMap[k] = { code: it.accounts.code, name: it.accounts.name_en, amt: 0 };
          incMap[k].amt += cr - dr;
        } else if (t === "EXPENSE") {
          if (!expMap[k]) expMap[k] = { code: it.accounts.code, name: it.accounts.name_en, amt: 0 };
          expMap[k].amt += dr - cr;
        }
      });
      const incRows = Object.values(incMap).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      const expRows = Object.values(expMap).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      const totInc = incRows.reduce((s, r) => s + r.amt, 0);
      const totExp = expRows.reduce((s, r) => s + r.amt, 0);
      const netSurplus = totInc - totExp;
      incRows.forEach(r => modalSheetRows.push({ Section: "INCOME", Code: r.code, Account: r.name, Amount: r.amt }));
      expRows.forEach(r => modalSheetRows.push({ Section: "EXPENSE", Code: r.code, Account: r.name, Amount: r.amt }));
      modalSheetRows.push({ Section: netSurplus >= 0 ? "NET SURPLUS" : "NET DEFICIT", Code: "", Account: "Excess of Income over Expenditure", Amount: netSurplus });

      bodyHtml = `
        <h3 style="margin:0 0 0.5rem 0; font-size:0.98rem;">Income &amp; Expenditure — ${escapeHtml(fyPeriodLabel)}</h3>
        <table style="width:100%; border-collapse:collapse; font-size:0.82rem;">
          <thead><tr style="background:#f1f5f9; border-bottom:2px solid #cbd5e1;"><th style="padding:8px; text-align:left;">Particulars</th><th style="padding:8px; text-align:right;">Amount (Rs.)</th></tr></thead>
          <tbody>
            ${incRows.map(r => `<tr style="background:#f0fdf4;"><td style="padding:7px 8px;"><strong>${escapeHtml(r.code)}</strong> — ${escapeHtml(r.name)}</td><td style="padding:7px 8px; text-align:right; color:#15803d; font-weight:700;">Rs. ${r.amt.toLocaleString()}</td></tr>`).join("")}
            <tr style="background:#dcfce7; font-weight:800;"><td style="padding:7px 8px;">Total Income</td><td style="padding:7px 8px; text-align:right; color:#166534;">Rs. ${totInc.toLocaleString()}</td></tr>
            ${expRows.map(r => `<tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:7px 8px;">Less: <strong>${escapeHtml(r.code)}</strong> — ${escapeHtml(r.name)}</td><td style="padding:7px 8px; text-align:right; color:#b91c1c;">(Rs. ${r.amt.toLocaleString()})</td></tr>`).join("")}
            <tr style="background:#fee2e2; font-weight:800;"><td style="padding:7px 8px;">Total Expenditure</td><td style="padding:7px 8px; text-align:right; color:#991b1b;">(Rs. ${totExp.toLocaleString()})</td></tr>
            <tr style="background:#eef2ff; font-weight:800; border-top:2px solid #6366f1;"><td style="padding:9px 8px;">${netSurplus >= 0 ? "Net Surplus (Excess of Income over Expenditure)" : "Net Deficit"}</td><td style="padding:9px 8px; text-align:right; color:${netSurplus >= 0 ? "#15803d" : "#dc2626"};">Rs. ${netSurplus.toLocaleString()}</td></tr>
          </tbody>
        </table>
      `;
    } else if (activeView === "aging") {
      sourceBadge = `<span style="font-size:0.68rem; background:#dbeafe; color:#1e40af; padding:2px 8px; border-radius:99px; font-weight:700;">Student Receivables Aging</span>`;
      const nowMs = Date.now();
      const agingList = [];
      (allStudents || []).forEach(stu => {
        const stuFees = (allFees || []).filter(f => f.student_id === stu.id && f.status !== "voided" && f.status !== "reversal" && f.status !== "carried_forward");
        let b0 = 0, b31 = 0, b61 = 0, b90 = 0;
        stuFees.forEach(f => {
          const due = Math.max(0, Number(f.total_fee || 0) - Number(f.paid_amount || 0));
          if (due <= 0) return;
          const refDate = new Date((f.due_date || f.created_at || getLocalToday()).slice(0, 10)).getTime();
          const days = Math.max(0, Math.floor((nowMs - (isNaN(refDate) ? nowMs : refDate)) / 86400000));
          if (days <= 30) b0 += due;
          else if (days <= 60) b31 += due;
          else if (days <= 90) b61 += due;
          else b90 += due;
        });
        const tot = b0 + b31 + b61 + b90;
        if (tot > 0) agingList.push({ name: stu.name, cls: stu.class, roll: stu.roll, b0, b31, b61, b90, tot });
      });
      agingList.sort((a, b) => b.tot - a.tot);
      modalSheetRows = agingList.map(r => ({ Student: r.name, Class: r.cls, Roll: r.roll, "0-30 Days": r.b0, "31-60 Days": r.b31, "61-90 Days": r.b61, "90+ Days": r.b90, Total_Due: r.tot }));
      const sumB0 = agingList.reduce((s, r) => s + r.b0, 0), sumB31 = agingList.reduce((s, r) => s + r.b31, 0), sumB61 = agingList.reduce((s, r) => s + r.b61, 0), sumB90 = agingList.reduce((s, r) => s + r.b90, 0), sumTot = agingList.reduce((s, r) => s + r.tot, 0);
      bodyHtml = `
        <h3 style="margin:0 0 0.5rem 0; font-size:0.98rem;">Student Fee Receivables Aging (${agingList.length} Students)</h3>
        <div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:0.8rem;">
          <thead><tr style="background:#f1f5f9; border-bottom:2px solid #cbd5e1;"><th style="padding:7px; text-align:left;">Student</th><th style="padding:7px; text-align:right;">0–30d</th><th style="padding:7px; text-align:right;">31–60d</th><th style="padding:7px; text-align:right;">61–90d</th><th style="padding:7px; text-align:right; color:#b91c1c;">90+d</th><th style="padding:7px; text-align:right;">Total Due</th></tr></thead>
          <tbody>
            ${agingList.length === 0 ? '<tr><td colspan="6" style="padding:1rem; text-align:center; color:var(--text-muted);">No outstanding receivables!</td></tr>' :
              agingList.map(r => `<tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:6px 7px;"><strong>${escapeHtml(r.name)}</strong> <small style="color:var(--text-muted);">${escapeHtml(r.cls)}</small></td><td style="padding:6px 7px; text-align:right;">Rs. ${r.b0.toLocaleString()}</td><td style="padding:6px 7px; text-align:right;">Rs. ${r.b31.toLocaleString()}</td><td style="padding:6px 7px; text-align:right;">Rs. ${r.b61.toLocaleString()}</td><td style="padding:6px 7px; text-align:right; color:#dc2626; font-weight:700;">Rs. ${r.b90.toLocaleString()}</td><td style="padding:6px 7px; text-align:right; font-weight:800;">Rs. ${r.tot.toLocaleString()}</td></tr>`).join("")}
            <tr style="background:#f8fafc; font-weight:800; border-top:2px solid #94a3b8;"><td style="padding:7px;">TOTAL</td><td style="padding:7px; text-align:right;">Rs. ${sumB0.toLocaleString()}</td><td style="padding:7px; text-align:right;">Rs. ${sumB31.toLocaleString()}</td><td style="padding:7px; text-align:right;">Rs. ${sumB61.toLocaleString()}</td><td style="padding:7px; text-align:right; color:#dc2626;">Rs. ${sumB90.toLocaleString()}</td><td style="padding:7px; text-align:right;">Rs. ${sumTot.toLocaleString()}</td></tr>
          </tbody>
        </table></div>
      `;
    } else {
      const aMap = {}, lMap = {}, eMap = {};
      let cumInc = 0, cumExp = 0;
      cumItems.forEach(it => {
        const t = it.accounts.account_type;
        const k = it.account_id;
        const dr = Number(it.debit_amount || 0), cr = Number(it.credit_amount || 0);
        if (t === "ASSET") {
          if (!aMap[k]) aMap[k] = { code: it.accounts.code, name: it.accounts.name_en, amt: 0 };
          aMap[k].amt += dr - cr;
        } else if (t === "LIABILITY") {
          if (!lMap[k]) lMap[k] = { code: it.accounts.code, name: it.accounts.name_en, amt: 0 };
          lMap[k].amt += cr - dr;
        } else if (t === "EQUITY") {
          if (!eMap[k]) eMap[k] = { code: it.accounts.code, name: it.accounts.name_en, amt: 0 };
          eMap[k].amt += cr - dr;
        } else if (t === "INCOME" || t === "REVENUE") cumInc += cr - dr;
        else if (t === "EXPENSE") cumExp += dr - cr;
      });
      const retained = cumInc - cumExp;
      if (Math.abs(retained) >= 0.01) eMap["__ret"] = { code: "3099", name: "Current Surplus / (Deficit)", amt: retained };
      const aRows = Object.values(aMap).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      const lRows = Object.values(lMap).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      const eRows = Object.values(eMap).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      const totA = aRows.reduce((s, r) => s + r.amt, 0);
      const totL = lRows.reduce((s, r) => s + r.amt, 0);
      const totE = eRows.reduce((s, r) => s + r.amt, 0);
      const totLE = totL + totE;
      const isBal = Math.abs(totA - totLE) < 0.01;
      aRows.forEach(r => modalSheetRows.push({ Group: "ASSET", Code: r.code, Account: r.name, Balance: r.amt }));
      lRows.forEach(r => modalSheetRows.push({ Group: "LIABILITY", Code: r.code, Account: r.name, Balance: r.amt }));
      eRows.forEach(r => modalSheetRows.push({ Group: "EQUITY", Code: r.code, Account: r.name, Balance: r.amt }));

      bodyHtml = `
        <h3 style="margin:0 0 0.5rem 0; font-size:0.98rem;">Balance Sheet — As of ${escapeHtml(selectedFy ? formatDateLabel(selectedFy.end_date_ad) : formatDateLabel(getLocalToday()))}</h3>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem;">
          <div class="card" style="padding:0.85rem; border:1px solid #e2e8f0;">
            <h4 style="margin:0 0 0.5rem 0; color:var(--primary);">Assets</h4>
            ${aRows.map(r => `<div style="display:flex; justify-content:space-between; padding:4px 0; font-size:0.8rem;"><span>${escapeHtml(r.code)} ${escapeHtml(r.name)}</span><strong>Rs. ${r.amt.toLocaleString()}</strong></div>`).join("") || '<p style="font-size:0.78rem; color:var(--text-muted);">No asset balances</p>'}
            <div style="display:flex; justify-content:space-between; padding:6px 0 0 0; margin-top:6px; border-top:2px solid #cbd5e1; font-weight:800;"><span>Total Assets</span><span>Rs. ${totA.toLocaleString()}</span></div>
          </div>
          <div class="card" style="padding:0.85rem; border:1px solid #e2e8f0;">
            <h4 style="margin:0 0 0.5rem 0; color:var(--primary);">Liabilities &amp; Equity</h4>
            ${lRows.map(r => `<div style="display:flex; justify-content:space-between; padding:4px 0; font-size:0.8rem;"><span>[L] ${escapeHtml(r.code)} ${escapeHtml(r.name)}</span><strong>Rs. ${r.amt.toLocaleString()}</strong></div>`).join("")}
            ${eRows.map(r => `<div style="display:flex; justify-content:space-between; padding:4px 0; font-size:0.8rem;"><span>[E] ${escapeHtml(r.code)} ${escapeHtml(r.name)}</span><strong>Rs. ${r.amt.toLocaleString()}</strong></div>`).join("")}
            <div style="display:flex; justify-content:space-between; padding:6px 0 0 0; margin-top:6px; border-top:2px solid #cbd5e1; font-weight:800;"><span>Total Liabilities + Equity</span><span>Rs. ${totLE.toLocaleString()}</span></div>
          </div>
        </div>
        <div style="margin-top:0.6rem; padding:0.45rem 0.75rem; border-radius:6px; font-size:0.78rem; font-weight:700; background:${isBal ? "#dcfce7" : "#fee2e2"}; color:${isBal ? "#166534" : "#991b1b"};">
          ${isBal ? "✅ Balance Sheet is balanced (Assets = Liabilities + Equity)." : `⚠️ Difference: Rs. ${Math.abs(totA - totLE).toFixed(2)}`}
        </div>
      `;
    }
  } else {
    sourceBadge = `<span style="font-size:0.68rem; background:#fef3c7; color:#92400e; padding:2px 8px; border-radius:99px; font-weight:700;">Operational Registers (Fees &amp; Expenses)</span>`;
    const inSelectedFy = (dStr) => {
      if (!selectedFy) return true;
      const d = (dStr || "").slice(0, 10);
      if (!d) return false;
      if (selectedFy.start_date_ad && d < selectedFy.start_date_ad) return false;
      if (selectedFy.end_date_ad && d > selectedFy.end_date_ad) return false;
      return true;
    };
    const activeFees = (allFees || []).filter(f => f.status !== "voided" && f.status !== "reversal" && f.status !== "carried_forward" && inSelectedFy(f.due_date || f.created_at));
    const activeTx = (allTransactions || []).filter(t => t.status !== "voided" && t.status !== "reversal" && inSelectedFy(t.date_ad || t.created_at));
    const activeExp = (allExpenditures || []).filter(e => e.status !== "voided" && e.status !== "reversal" && inSelectedFy(e.date || e.expense_date || e.created_at));

    const totalFeeBilled = activeFees.reduce((s, f) => s + (Number(f.total_fee) || 0), 0);
    const totalFeePaidOnBills = activeFees.reduce((s, f) => s + (Number(f.paid_amount) || 0), 0);
    const totalFeeCollected = activeTx.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const cashCollected = activeTx.filter(t => !String(t.payment_method || "").toLowerCase().match(/fonepay|bank|esewa|khalti|qr|cheque/)).reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const bankCollected = totalFeeCollected - cashCollected;
    const totalReceivable = activeFees.reduce((s, f) => s + Math.max(0, (Number(f.total_fee) || 0) - (Number(f.paid_amount) || 0)), 0);

    const expByCat = {};
    let totalExpenditure = 0, cashSpent = 0, bankSpent = 0;
    activeExp.forEach(e => {
      const amt = Number(e.amount) || 0;
      const cat = e.category || "General Expense";
      expByCat[cat] = (expByCat[cat] || 0) + amt;
      totalExpenditure += amt;
      if (String(e.payment_method || "").toLowerCase().match(/bank|fonepay|cheque|qr|esewa|khalti/)) bankSpent += amt;
      else cashSpent += amt;
    });

    const cashBalance = cashCollected - cashSpent;
    const bankBalance = bankCollected - bankSpent;
    const netSurplus = totalFeeBilled - totalExpenditure;
    const unallocatedReceipts = totalFeeCollected - totalFeePaidOnBills;

    const tbRows = [
      { name: "Cash in Hand (1010)", dr: cashBalance > 0 ? cashBalance : 0, cr: cashBalance < 0 ? -cashBalance : 0 },
      { name: "Bank & FonePay QR (1020)", dr: bankBalance > 0 ? bankBalance : 0, cr: bankBalance < 0 ? -bankBalance : 0 },
      { name: "Student Fees Receivable (1030)", dr: totalReceivable, cr: 0 },
      { name: "Educational Fee Revenue (4010)", dr: 0, cr: totalFeeBilled },
      ...(Math.abs(unallocatedReceipts) >= 0.01 ? [{ name: "Unallocated / Other Fee Receipts", dr: unallocatedReceipts < 0 ? -unallocatedReceipts : 0, cr: unallocatedReceipts > 0 ? unallocatedReceipts : 0 }] : []),
      ...Object.entries(expByCat).map(([cat, amt]) => ({ name: `Expense: ${cat}`, dr: amt, cr: 0 }))
    ];
    const tbTotalDr = tbRows.reduce((s, r) => s + r.dr, 0);
    const tbTotalCr = tbRows.reduce((s, r) => s + r.cr, 0);

    if (activeView === "trial") {
      modalSheetRows = tbRows.map(r => ({ Account: r.name, Debit: r.dr, Credit: r.cr }));
      modalSheetRows.push({ Account: "TOTAL", Debit: tbTotalDr, Credit: tbTotalCr });
      bodyHtml = `
        <h3 style="margin:0 0 0.5rem 0; font-size:0.98rem;">Trial Balance — ${escapeHtml(fyPeriodLabel)}</h3>
        <table style="width:100%; border-collapse:collapse; font-size:0.84rem;">
          <thead><tr style="background:#f1f5f9; border-bottom:2px solid #cbd5e1;"><th style="padding:8px; text-align:left;">Account Head</th><th style="padding:8px; text-align:right;">Debit (Rs.)</th><th style="padding:8px; text-align:right;">Credit (Rs.)</th></tr></thead>
          <tbody>
            ${tbRows.map(r => `<tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:7px 8px;">${escapeHtml(r.name)}</td><td style="padding:7px 8px; text-align:right;">${r.dr ? r.dr.toLocaleString() : "-"}</td><td style="padding:7px 8px; text-align:right;">${r.cr ? r.cr.toLocaleString() : "-"}</td></tr>`).join("")}
            <tr style="background:#f8fafc; font-weight:800; border-top:2px solid #94a3b8;"><td style="padding:8px;">TOTAL</td><td style="padding:8px; text-align:right;">Rs. ${tbTotalDr.toLocaleString()}</td><td style="padding:8px; text-align:right;">Rs. ${tbTotalCr.toLocaleString()}</td></tr>
          </tbody>
        </table>
      `;
    } else if (activeView === "ie") {
      modalSheetRows.push({ Particulars: "Total Educational Fee Income (Billed)", Amount: totalFeeBilled });
      Object.entries(expByCat).forEach(([cat, amt]) => modalSheetRows.push({ Particulars: `Less: ${cat}`, Amount: -amt }));
      modalSheetRows.push({ Particulars: netSurplus >= 0 ? "Net Surplus" : "Net Deficit", Amount: netSurplus });
      bodyHtml = `
        <h3 style="margin:0 0 0.5rem 0; font-size:0.98rem;">Income &amp; Expenditure — ${escapeHtml(fyPeriodLabel)}</h3>
        <table style="width:100%; border-collapse:collapse; font-size:0.84rem;">
          <thead><tr style="background:#f1f5f9; border-bottom:2px solid #cbd5e1;"><th style="padding:8px; text-align:left;">Particulars</th><th style="padding:8px; text-align:right;">Amount (Rs.)</th></tr></thead>
          <tbody>
            <tr style="background:#f0fdf4; font-weight:700;"><td style="padding:8px;">Total Educational Fee Income (Billed)</td><td style="padding:8px; text-align:right; color:#15803d;">Rs. ${totalFeeBilled.toLocaleString()}</td></tr>
            ${Object.entries(expByCat).map(([cat, amt]) => `<tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:7px 8px;">Less: ${escapeHtml(cat)}</td><td style="padding:7px 8px; text-align:right; color:#b91c1c;">(Rs. ${amt.toLocaleString()})</td></tr>`).join("")}
            <tr style="background:#eef2ff; font-weight:800; border-top:2px solid #6366f1;"><td style="padding:9px 8px;">${netSurplus >= 0 ? "Net Surplus (Excess of Income over Expenditure)" : "Net Deficit"}</td><td style="padding:9px 8px; text-align:right; color:${netSurplus >= 0 ? "#15803d" : "#dc2626"};">Rs. ${netSurplus.toLocaleString()}</td></tr>
          </tbody>
        </table>
      `;
    } else if (activeView === "aging") {
      sourceBadge = `<span style="font-size:0.68rem; background:#dbeafe; color:#1e40af; padding:2px 8px; border-radius:99px; font-weight:700;">Student Receivables Aging</span>`;
      const nowMs = Date.now();
      const agingList = [];
      (allStudents || []).forEach(stu => {
        const stuFees = (allFees || []).filter(f => f.student_id === stu.id && f.status !== "voided" && f.status !== "reversal" && f.status !== "carried_forward");
        let b0 = 0, b31 = 0, b61 = 0, b90 = 0;
        stuFees.forEach(f => {
          const due = Math.max(0, Number(f.total_fee || 0) - Number(f.paid_amount || 0));
          if (due <= 0) return;
          const refDate = new Date((f.due_date || f.created_at || getLocalToday()).slice(0, 10)).getTime();
          const days = Math.max(0, Math.floor((nowMs - (isNaN(refDate) ? nowMs : refDate)) / 86400000));
          if (days <= 30) b0 += due;
          else if (days <= 60) b31 += due;
          else if (days <= 90) b61 += due;
          else b90 += due;
        });
        const tot = b0 + b31 + b61 + b90;
        if (tot > 0) agingList.push({ name: stu.name, cls: stu.class, roll: stu.roll, b0, b31, b61, b90, tot });
      });
      agingList.sort((a, b) => b.tot - a.tot);
      modalSheetRows = agingList.map(r => ({ Student: r.name, Class: r.cls, Roll: r.roll, "0-30 Days": r.b0, "31-60 Days": r.b31, "61-90 Days": r.b61, "90+ Days": r.b90, Total_Due: r.tot }));
      const sumB0 = agingList.reduce((s, r) => s + r.b0, 0), sumB31 = agingList.reduce((s, r) => s + r.b31, 0), sumB61 = agingList.reduce((s, r) => s + r.b61, 0), sumB90 = agingList.reduce((s, r) => s + r.b90, 0), sumTot = agingList.reduce((s, r) => s + r.tot, 0);
      bodyHtml = `
        <h3 style="margin:0 0 0.5rem 0; font-size:0.98rem;">Student Fee Receivables Aging (${agingList.length} Students)</h3>
        <div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:0.8rem;">
          <thead><tr style="background:#f1f5f9; border-bottom:2px solid #cbd5e1;"><th style="padding:7px; text-align:left;">Student</th><th style="padding:7px; text-align:right;">0–30d</th><th style="padding:7px; text-align:right;">31–60d</th><th style="padding:7px; text-align:right;">61–90d</th><th style="padding:7px; text-align:right; color:#b91c1c;">90+d</th><th style="padding:7px; text-align:right;">Total Due</th></tr></thead>
          <tbody>
            ${agingList.length === 0 ? '<tr><td colspan="6" style="padding:1rem; text-align:center; color:var(--text-muted);">No outstanding receivables!</td></tr>' :
              agingList.map(r => `<tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:6px 7px;"><strong>${escapeHtml(r.name)}</strong> <small style="color:var(--text-muted);">${escapeHtml(r.cls)}</small></td><td style="padding:6px 7px; text-align:right;">Rs. ${r.b0.toLocaleString()}</td><td style="padding:6px 7px; text-align:right;">Rs. ${r.b31.toLocaleString()}</td><td style="padding:6px 7px; text-align:right;">Rs. ${r.b61.toLocaleString()}</td><td style="padding:6px 7px; text-align:right; color:#dc2626; font-weight:700;">Rs. ${r.b90.toLocaleString()}</td><td style="padding:6px 7px; text-align:right; font-weight:800;">Rs. ${r.tot.toLocaleString()}</td></tr>`).join("")}
            <tr style="background:#f8fafc; font-weight:800; border-top:2px solid #94a3b8;"><td style="padding:7px;">TOTAL</td><td style="padding:7px; text-align:right;">Rs. ${sumB0.toLocaleString()}</td><td style="padding:7px; text-align:right;">Rs. ${sumB31.toLocaleString()}</td><td style="padding:7px; text-align:right;">Rs. ${sumB61.toLocaleString()}</td><td style="padding:7px; text-align:right; color:#dc2626;">Rs. ${sumB90.toLocaleString()}</td><td style="padding:7px; text-align:right;">Rs. ${sumTot.toLocaleString()}</td></tr>
          </tbody>
        </table></div>
      `;
    } else {
      const totalAssets = cashBalance + bankBalance + totalReceivable;
      const totalLiabEq = netSurplus + unallocatedReceipts;
      modalSheetRows.push({ Section: "ASSET", Item: "Cash in Hand", Amount: cashBalance });
      modalSheetRows.push({ Section: "ASSET", Item: "Bank & FonePay", Amount: bankBalance });
      modalSheetRows.push({ Section: "ASSET", Item: "Fees Receivable", Amount: totalReceivable });
      modalSheetRows.push({ Section: "EQUITY", Item: "Accumulated Surplus", Amount: netSurplus });
      if (Math.abs(unallocatedReceipts) >= 0.01) modalSheetRows.push({ Section: "LIABILITY", Item: "Unallocated / Advance Receipts", Amount: unallocatedReceipts });
      bodyHtml = `
        <h3 style="margin:0 0 0.5rem 0; font-size:0.98rem;">Balance Sheet — ${escapeHtml(fyPeriodLabel)}</h3>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem;">
          <div class="card" style="padding:0.85rem; border:1px solid #e2e8f0;">
            <h4 style="margin:0 0 0.5rem 0; color:var(--primary);">Assets</h4>
            <div style="display:flex; justify-content:space-between; padding:4px 0; font-size:0.82rem;"><span>Cash in Hand</span><strong>Rs. ${cashBalance.toLocaleString()}</strong></div>
            <div style="display:flex; justify-content:space-between; padding:4px 0; font-size:0.82rem;"><span>Bank &amp; FonePay</span><strong>Rs. ${bankBalance.toLocaleString()}</strong></div>
            <div style="display:flex; justify-content:space-between; padding:4px 0; font-size:0.82rem;"><span>Fees Receivable</span><strong>Rs. ${totalReceivable.toLocaleString()}</strong></div>
            <div style="display:flex; justify-content:space-between; padding:6px 0 0 0; margin-top:6px; border-top:2px solid #cbd5e1; font-weight:800;"><span>Total Assets</span><span>Rs. ${totalAssets.toLocaleString()}</span></div>
          </div>
          <div class="card" style="padding:0.85rem; border:1px solid #e2e8f0;">
            <h4 style="margin:0 0 0.5rem 0; color:var(--primary);">Liabilities &amp; Capital</h4>
            <div style="display:flex; justify-content:space-between; padding:4px 0; font-size:0.82rem;"><span>Accumulated Surplus</span><strong>Rs. ${netSurplus.toLocaleString()}</strong></div>
            ${Math.abs(unallocatedReceipts) >= 0.01 ? `<div style="display:flex; justify-content:space-between; padding:4px 0; font-size:0.82rem;"><span>Advance / Unallocated Receipts</span><strong>Rs. ${unallocatedReceipts.toLocaleString()}</strong></div>` : ""}
            <div style="display:flex; justify-content:space-between; padding:4px 0; font-size:0.82rem;"><span>Collection Efficiency</span><strong>${totalFeeBilled > 0 ? Math.round((totalFeeCollected / totalFeeBilled) * 100) : 0}%</strong></div>
            <div style="display:flex; justify-content:space-between; padding:6px 0 0 0; margin-top:6px; border-top:2px solid #cbd5e1; font-weight:800;"><span>Total Liabilities + Equity</span><span>Rs. ${totalLiabEq.toLocaleString()}</span></div>
          </div>
        </div>
      `;
    }
  }

  window._lastStatementsModal = { activeView, fyId: resolvedFyId, fyPeriodLabel, rows: modalSheetRows };

  openModal(`
    <div style="padding:0.25rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem; padding-right:2.75rem;">
        <div>
          <h2 style="margin:0 0 0.25rem 0; font-size:1.15rem; font-weight:800; color:var(--primary);">📊 Financial Statements</h2>
          ${sourceBadge}
        </div>
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          <button class="btn btn-sm btn-ghost" onclick="window.exportStatementsModalExcel()">📥 Excel</button>
          <button class="btn btn-sm btn-primary" onclick="window.print()">🖨️ Print / Save PDF</button>
        </div>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:1rem; flex-wrap:wrap;">
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          <button class="btn btn-sm ${activeView === 'trial' ? 'btn-primary' : 'btn-ghost'}" onclick="window.openFinancialStatementsModal('trial', document.getElementById('stmt-fy-select')?.value || 'all')">Trial Balance</button>
          <button class="btn btn-sm ${activeView === 'ie' ? 'btn-primary' : 'btn-ghost'}" onclick="window.openFinancialStatementsModal('ie', document.getElementById('stmt-fy-select')?.value || 'all')">Income &amp; Expenditure</button>
          <button class="btn btn-sm ${activeView === 'bs' ? 'btn-primary' : 'btn-ghost'}" onclick="window.openFinancialStatementsModal('bs', document.getElementById('stmt-fy-select')?.value || 'all')">Balance Sheet</button>
          <button class="btn btn-sm ${activeView === 'aging' ? 'btn-primary' : 'btn-ghost'}" onclick="window.openFinancialStatementsModal('aging', document.getElementById('stmt-fy-select')?.value || 'all')">Receivables Aging</button>
        </div>
        <select id="stmt-fy-select" class="form-select" style="width:auto; font-size:0.78rem; padding:4px 8px;" onchange="window.openFinancialStatementsModal('${activeView}', this.value)">
          ${fyOptionsHtml}
        </select>
      </div>
      <div style="max-height:58vh; overflow-y:auto;">${bodyHtml}</div>
    </div>
  `);
};

window.exportStatementsModalExcel = function () {
  const st = window._lastStatementsModal;
  if (!st || !st.rows || st.rows.length === 0) {
    toast("No rows available to export.");
    return;
  }
  if (typeof XLSX === "undefined") {
    toast("Excel library not loaded.");
    return;
  }
  const ws = XLSX.utils.json_to_sheet(st.rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, st.activeView.toUpperCase());
  XLSX.writeFile(wb, `HGES_Financial_${st.activeView}_${String(st.fyId || "all")}.xlsx`);
  toast("✅ Financial statement exported to Excel!");
};

window.exportAuditorPackXLSX = async function () {
  if (typeof XLSX === "undefined") { toast("Excel library not loaded."); return; }
  toast("Generating Nepal IRD/ICAN Auditor Pack...");
  const wb = XLSX.utils.book_new();
  const txActive = (allTransactions || []).filter(t => t.status !== "voided" && t.status !== "reversal" && Number(t.amount || 0) > 0);
  const feeActive = (allFees || []).filter(f => f.status !== "voided" && f.status !== "reversal");
  const expActive = (allExpenditures || []).filter(e => !isSystemConfigRow(e) && e.status !== "voided" && e.status !== "reversal" && Number(e.amount || 0) > 0);
  const totInc = txActive.reduce((s, t) => s + Number(t.amount || 0), 0);
  const totBilled = feeActive.reduce((s, f) => s + Number(f.total_fee || 0), 0);
  const totRec = feeActive.reduce((s, f) => s + Math.max(0, Number(f.total_fee || 0) - Number(f.paid_amount || 0)), 0);
  const expByCat = {};
  expActive.forEach(e => { const c = e.category || "Miscellaneous"; expByCat[c] = (expByCat[c] || 0) + Number(e.amount || 0); });
  const totExp = Object.values(expByCat).reduce((s, v) => s + v, 0);

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
    { Account: "Fee Income Collected (Cash/Bank)", Debit: 0, Credit: totInc },
    { Account: "Student Fees Receivable", Debit: totRec, Credit: 0 },
    ...Object.entries(expByCat).map(([c, a]) => ({ Account: `Expense: ${c}`, Debit: a, Credit: 0 })),
    { Account: "NET SURPLUS / (DEFICIT)", Debit: totInc - totExp >= 0 ? 0 : Math.abs(totInc - totExp), Credit: totInc - totExp >= 0 ? (totInc - totExp) : 0 }
  ]), "Trial_Balance");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
    { Section: "INCOME", Head: "Educational Fees Billed", Amount: totBilled },
    { Section: "INCOME", Head: "Educational Fees Collected", Amount: totInc },
    ...Object.entries(expByCat).map(([c, a]) => ({ Section: "EXPENSE", Head: c, Amount: a })),
    { Section: "SURPLUS", Head: "Net Surplus (Cash Basis)", Amount: totInc - totExp }
  ]), "Income_Expenditure");

  const tdsRows = await collectIrdTdsEntries();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tdsRows.length ? tdsRows : [{ Info: "No TDS entries" }]), "IRD_eTDS_Annex");

  const cfg = loadIrdComplianceConfig();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
    { Pool: "Pool A (5%)", Base: cfg.poolA, Dep: Math.round(cfg.poolA * 5) / 100 },
    { Pool: "Pool B (25%)", Base: cfg.poolB, Dep: Math.round(cfg.poolB * 25) / 100 },
    { Pool: "Pool C (20%)", Base: cfg.poolC, Dep: Math.round(cfg.poolC * 20) / 100 },
    { Pool: "Pool D (15%)", Base: cfg.poolD, Dep: Math.round(cfg.poolD * 15) / 100 },
    { Pool: "Pool E (20%)", Base: cfg.poolE, Dep: Math.round(cfg.poolE * 20) / 100 }
  ]), "Pool_AE_Dep");

  const agingRows = (allStudents || []).map(stu => {
    const d = (allFees || []).filter(f => f.student_id === stu.id && f.status !== "voided" && f.status !== "reversal").reduce((s, f) => s + Math.max(0, Number(f.total_fee || 0) - Number(f.paid_amount || 0)), 0);
    return { Student: stu.name, Class: stu.class, Roll: stu.roll, Outstanding_Rs: d };
  }).filter(r => r.Outstanding_Rs > 0);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(agingRows.length ? agingRows : [{ Info: "No overdue fees" }]), "Receivables_Aging");

  XLSX.writeFile(wb, `HGES_Auditor_Pack_FY2083-84_${getLocalToday()}.xlsx`);
  toast("✅ 1-Click Auditor Pack exported!");
};

window.openFiscalYearClosingModal = function () {
  const unpaidStudents = (allStudents || []).map(stu => {
    const stuFees = (allFees || []).filter(f => f.student_id === stu.id && f.status !== "voided" && f.status !== "reversal" && f.status !== "carried_forward");
    const due = stuFees.reduce((sum, f) => sum + Math.max(0, (Number(f.total_fee) || 0) - (Number(f.paid_amount) || 0)), 0);
    return { ...stu, due };
  }).filter(s => s.due > 0);
  const totalCarry = unpaidStudents.reduce((s, x) => s + x.due, 0);
  const openFys = (allFiscalYears || []).filter(f => !f.is_closed);
  const activeFy = openFys[0] || null;
  const nextFySuggestion = activeFy && /^\d{4}/.test(String(activeFy.year_bs))
    ? (() => {
        const y0 = parseInt(String(activeFy.year_bs).slice(0, 4), 10) + 1;
        return `Opening Balance B/F (FY ${y0}/${String(y0 + 1).slice(-2)})`;
      })()
    : "Opening Balance B/F (New FY)";

  openModal(`
    <div style="padding:0.25rem;">
      <h2 style="margin:0 0 0.25rem 0; font-size:1.15rem; font-weight:800; color:var(--primary);">📅 Fiscal Year Closing &amp; Carry Forward</h2>
      <p style="font-size:0.8rem; color:var(--text-muted); margin-bottom:1rem;">
        Carries forward unpaid balances of <strong>${unpaidStudents.length}</strong> student(s) (Total: <strong>Rs. ${totalCarry.toLocaleString()}</strong>) and optionally locks the closing Fiscal Year with a Retained Surplus closing voucher.
      </p>
      <div class="form-group">
        <label class="form-label">Fiscal Year to Close (Optional)</label>
        <select id="fy-close-target-id" class="form-select">
          <option value="">Carry Forward Unpaid Balances Only (Keep FY Open)</option>
          ${openFys.map(f => `<option value="${escapeHtml(String(f.id))}">Close FY ${escapeHtml(f.year_bs)} (${escapeHtml(formatDateLabel(f.start_date_ad))} – ${escapeHtml(formatDateLabel(f.end_date_ad))})</option>`).join("")}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">New Opening Balance Bill Label (B.S.)</label>
        <input type="text" id="fy-close-label" class="form-input" value="${escapeHtml(nextFySuggestion)}">
      </div>
      <label style="display:flex; align-items:center; gap:0.5rem; font-size:0.8rem; margin-bottom:1rem; cursor:pointer;">
        <input type="checkbox" id="fy-post-closing-jv" checked>
        Post year-end surplus/deficit transfer entry to General Reserve (3010) when closing FY
      </label>
      <button class="btn btn-primary btn-block" onclick="window.runFiscalYearCarryForward()">
        Run Fiscal Year Closing &amp; Carry Forward
      </button>
    </div>
  `);
};

window.runFiscalYearCarryForward = async function () {
  const label = (document.getElementById("fy-close-label")?.value || "").trim();
  const targetFyId = document.getElementById("fy-close-target-id")?.value || "";
  const postClosingJv = Boolean(document.getElementById("fy-post-closing-jv")?.checked);
  if (!label) { toast("Enter an opening balance label."); return; }

  const unpaidStudents = (allStudents || []).map(stu => {
    const stuFees = (allFees || []).filter(f => f.student_id === stu.id && f.status !== "voided" && f.status !== "reversal" && f.status !== "carried_forward");
    const unpaidRows = stuFees.filter(f => Math.max(0, (Number(f.total_fee) || 0) - (Number(f.paid_amount) || 0)) > 0);
    const due = unpaidRows.reduce((sum, f) => sum + Math.max(0, (Number(f.total_fee) || 0) - (Number(f.paid_amount) || 0)), 0);
    return { ...stu, due, unpaidRowIds: unpaidRows.map(f => f.id) };
  }).filter(s => s.due > 0);

  if (!confirm(`Proceed with ${unpaidStudents.length} carry-forward balance(s)${targetFyId ? " and Fiscal Year closing" : ""}?`)) return;
  const existing = new Set((allFees || []).filter(f => f.status !== "voided" && f.status !== "reversal" && String(f.term_or_month || "").trim().toLowerCase() === label.toLowerCase()).map(f => String(f.student_id)));
  let count = 0;
  for (const s of unpaidStudents) {
    if (existing.has(String(s.id))) continue;
    try {
      // Carry forward balance as an opening-balance fee row WITHOUT re-booking AR/Revenue in GL (original bills already posted Dr 1030 / Cr 4010)
      const { error: cfInsErr } = await v1.from("fees").insert({
        student_id: s.id,
        term_or_month: label,
        total_fee: s.due,
        paid_amount: 0,
        status: "Pending",
        due_date: new Date().toISOString().split("T")[0]
      });
      if (cfInsErr) throw cfInsErr;
      // Mark prior unpaid bills as carried_forward so student due balance is NEVER doubled
      if (s.unpaidRowIds.length > 0) {
        const { error: cfUpdErr } = await v1.from("fees").update({ status: "carried_forward" }).in("id", s.unpaidRowIds);
        if (cfUpdErr) console.warn("Failed to mark prior bills carried_forward for student", s.id, cfUpdErr.message);
      }
      count++;
    } catch (cfErr) {
      console.warn("Carry forward failed for student", s.id, cfErr);
    }
  }

  let closedMsg = "";
  if (targetFyId) {
    const targetFy = (allFiscalYears || []).find(f => String(f.id) === String(targetFyId));
    let closeJvFailed = false;
    if (targetFy && postClosingJv && window.AcctEngine && typeof window.AcctEngine.postVoucher === "function" && window.AcctEngine.ledgerReady()) {
      try {
        const vItemsRaw = await safeFetchAll(
          (s, e) => v1.from("voucher_items").select("debit_amount, credit_amount, accounts(code, account_type), vouchers(date_ad, is_cancelled)").range(s, e),
          "voucher_items"
        );
        const fyItems = (vItemsRaw || []).filter(it => it.vouchers && !it.vouchers.is_cancelled && it.accounts &&
          (!targetFy.start_date_ad || it.vouchers.date_ad >= targetFy.start_date_ad) &&
          (!targetFy.end_date_ad || it.vouchers.date_ad <= targetFy.end_date_ad));
        let incTot = 0, expTot = 0;
        fyItems.forEach(it => {
          const dr = Number(it.debit_amount || 0), cr = Number(it.credit_amount || 0);
          if (it.accounts.account_type === "INCOME" || it.accounts.account_type === "REVENUE") incTot += cr - dr;
          else if (it.accounts.account_type === "EXPENSE") expTot += dr - cr;
        });
        const surplus = Math.round((incTot - expTot) * 100) / 100;
        if (Math.abs(surplus) >= 1) {
          const closeDateAd = targetFy.end_date_ad || getLocalToday();
          const items = surplus > 0
            ? [{ account_code: "4010", debit: surplus, credit: 0 }, { account_code: "3010", debit: 0, credit: surplus }]
            : [{ account_code: "3010", debit: Math.abs(surplus), credit: 0 }, { account_code: "5090", debit: 0, credit: Math.abs(surplus) }];
          await window.AcctEngine.postVoucher({
            type: "JOURNAL",
            dateAd: closeDateAd,
            dateBs: toBsDateStr(closeDateAd),
            narration: `Year-end Closing Transfer to General Reserve (FY ${targetFy.year_bs})`,
            items,
            sourceType: "fiscal_year_close",
            sourceId: targetFy.id
          });
        }
      } catch (e) {
        closeJvFailed = true;
        console.error("Closing JV failed — aborting FY lock:", e);
        toast("Closing JV failed — FY NOT locked: " + (e.message || e), 6000);
      }
    }
    if (!closeJvFailed) {
      try {
        await v1.from("fiscal_years").update({ is_closed: true }).eq("id", targetFyId);
        closedMsg = ` Closed FY ${targetFy ? targetFy.year_bs : targetFyId}.`;
      } catch (e) {
        toast("Carry forward done, but FY lock failed: " + (e.message || e));
      }
    }
  }

  toast(`✅ Carried forward ${count} student balance(s)!${closedMsg}`);
  closeModal();
  await loadInitialData();
  if (typeof window.populateFiscalYearSelectors === "function") window.populateFiscalYearSelectors();
};

// ============================================================================
// PRINTABLE MONTHLY STAFF PAY SLIPS
// ============================================================================

window.openStaffPaySlipsModal = function () {
  const year = document.getElementById("salary-year")?.value || salaryState?.year || "2083";
  const month = document.getElementById("salary-month")?.value || salaryState?.month || "Current Month";
  let slips = [];

  if (typeof salaryState !== "undefined" && Array.isArray(salaryState.rows) && salaryState.rows.length > 0) {
    slips = salaryState.rows.map(r => {
      const allowances = (Number(r.mahangi) || 0) + (Number(r.lagani) || 0) + (Number(r.incentive) || 0) + (Number(r.principalAllowance) || 0) + (Number(r.durgamBhatta) || 0) + (Number(r.dashain) || 0) + (Number(r.extra) || 0) + (Number(r.leaveSaveAmount) || 0);
      const deductions = (Number(r.advance) || 0) + (Number(r.deduction) || 0) + (Number(r.leaveLossAmount) || 0);
      return {
        name: r.name || "Staff",
        post: r.post || "Staff",
        pan: r.pan || "-",
        basic: Number(r.basic) || 0,
        allowances,
        gross: Number(r.grandTotal || r.grossEarnings || r.basic) || 0,
        retirement: Number(r.retirementContribution) || 0,
        tax: Number(r.tax) || 0,
        deductions,
        net: Number(r.netAmount) || 0
      };
    });
  } else {
    const domRows = Array.from(document.querySelectorAll("#salary-rows-container tr, #salary-table-body tr"));
    slips = domRows.map(tr => {
      const cells = tr.querySelectorAll("td");
      if (cells.length < 4) return null;
      const name = cells[1]?.innerText?.trim() || cells[0]?.innerText?.trim() || "Staff";
      const inputs = tr.querySelectorAll("input");
      const basic = Number(inputs[0]?.value || 0);
      const netNum = Number(String(cells[cells.length - 2]?.innerText || basic).replace(/[^\d.-]/g, "")) || basic;
      return { name, post: "Staff", pan: "-", basic, allowances: 0, gross: basic, retirement: 0, tax: 0, deductions: 0, net: netNum };
    }).filter(Boolean);
  }

  openModal(`
    <div style="padding:0.25rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
        <h2 style="margin:0; font-size:1.15rem; font-weight:800; color:var(--primary);">🧾 Staff Pay Slips (${escapeHtml(month)} ${escapeHtml(year)})</h2>
        <button class="btn btn-sm btn-primary" onclick="window.print()">🖨️ Print All</button>
      </div>
      <div style="max-height:60vh; overflow-y:auto; display:flex; flex-direction:column; gap:0.75rem;">
        ${slips.length === 0
          ? `<p style="text-align:center; padding:2rem; color:var(--text-muted);">Load a salary month first to generate pay slips.</p>`
          : slips.map(s => `
            <div class="card" style="padding:1rem; border:1px dashed #94a3b8; border-radius:10px; page-break-inside:avoid;">
              <div style="text-align:center; border-bottom:1px solid #e2e8f0; padding-bottom:0.4rem; margin-bottom:0.5rem;">
                <strong style="color:var(--primary); font-size:0.95rem;">HOLY GARDEN ENGLISH SECONDARY SCHOOL</strong>
                <div style="font-size:0.72rem; color:#64748b;">Monthly Salary Pay Slip — ${escapeHtml(month)} ${escapeHtml(year)} B.S.</div>
              </div>
              <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; font-size:0.8rem; margin-bottom:0.5rem;">
                <span>Employee: <strong>${escapeHtml(s.name)}</strong> (${escapeHtml(s.post)})</span>
                <span>PAN: <strong>${escapeHtml(s.pan)}</strong></span>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem; font-size:0.78rem; background:#f8fafc; padding:0.5rem 0.65rem; border-radius:6px;">
                <div>Basic Salary: <strong>Rs. ${s.basic.toLocaleString()}</strong></div>
                <div>Allowances/Bonus: <strong>Rs. ${s.allowances.toLocaleString()}</strong></div>
                <div>Gross Earnings: <strong>Rs. ${s.gross.toLocaleString()}</strong></div>
                <div>TDS / Income Tax: <strong style="color:#dc2626;">Rs. ${s.tax.toLocaleString()}</strong></div>
                <div>PF / SSF / CIT: <strong>Rs. ${s.retirement.toLocaleString()}</strong></div>
                <div>Advance / Deductions: <strong>Rs. ${s.deductions.toLocaleString()}</strong></div>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.88rem; margin-top:0.5rem; padding-top:0.4rem; border-top:1px solid #e2e8f0;">
                <span>Net Payable Salary</span>
                <strong style="color:#15803d; font-size:1rem;">Rs. ${s.net.toLocaleString()}</strong>
              </div>
              <div style="display:flex; justify-content:space-between; font-size:0.72rem; color:#64748b; margin-top:0.85rem; padding-top:0.4rem; border-top:1px solid #f1f5f9;">
                <span>Accountant Signature: _______________</span>
                <span>Employee Signature: _______________</span>
              </div>
            </div>
          `).join("")}
      </div>
    </div>
  `);
};

// ============================================================================
// OFFLINE FEE COLLECTION SYNC QUEUE
// ============================================================================

const OFFLINE_FEE_QUEUE_KEY = "hg_offline_fee_queue";

window.updateOfflineFeeQueueBanner = function () {
  const bar = document.getElementById("offline-fee-queue-bar");
  const txt = document.getElementById("offline-fee-queue-text");
  if (!bar || !txt) return;
  try {
    const queue = JSON.parse(localStorage.getItem(OFFLINE_FEE_QUEUE_KEY) || "[]");
    if (queue.length > 0) {
      txt.textContent = `⏳ ${queue.length} offline receipt(s) waiting to sync`;
      bar.style.display = "inline-flex";
    } else {
      bar.style.display = "none";
    }
  } catch (e) {
    bar.style.display = "none";
  }
};

window.queueOfflineFeePayment = function (payload) {
  const queue = JSON.parse(localStorage.getItem(OFFLINE_FEE_QUEUE_KEY) || "[]");
  queue.push({ ...payload, queued_at: new Date().toISOString(), temp_id: "OFF-" + Date.now() });
  localStorage.setItem(OFFLINE_FEE_QUEUE_KEY, JSON.stringify(queue));
  window.updateOfflineFeeQueueBanner();
  toast("📥 Offline: Cash receipt queued locally and will auto-sync when online!", 4500);
};

window.syncOfflineFeeQueue = async function () {
  if (!navigator.onLine) {
    toast("Still offline. Connect to internet to sync receipts.");
    return;
  }
  const queue = JSON.parse(localStorage.getItem(OFFLINE_FEE_QUEUE_KEY) || "[]");
  if (queue.length === 0) return;

  const remaining = [];
  let synced = 0;
  for (const item of queue) {
    try {
      if (typeof AcctEngine !== "undefined" && AcctEngine.ledgerReady() && item.feeId && typeof AcctEngine.collectPayment === "function") {
        const res = await AcctEngine.collectPayment({
          feeId: item.feeId,
          amount: item.amount,
          method: item.paymentMethod || "Cash",
          paymentRef: item.paymentRef || null,
          dateBs: item.dateBs || getLocalToday()
        });
        if (res && res.offline) {
          remaining.push(item);
          continue;
        }
      } else {
        const { error } = await v1.from("transactions").insert({
          student_id: item.studentId,
          fee_id: item.feeId || null,
          amount: item.amount,
          payment_method: item.paymentMethod || "Cash",
          description: item.description || "Offline Fee Collection (Synced)"
        });
        if (error) throw error;
      }
      synced++;
    } catch (e) {
      remaining.push(item);
    }
  }
  localStorage.setItem(OFFLINE_FEE_QUEUE_KEY, JSON.stringify(remaining));
  window.updateOfflineFeeQueueBanner();
  if (synced > 0) {
    toast(`✅ Synced ${synced} offline fee receipt(s)!`, 4000);
    await loadInitialData();
  }
};

window.addEventListener("online", () => {
  window.syncOfflineFeeQueue();
});
setTimeout(() => window.updateOfflineFeeQueueBanner(), 1500);
