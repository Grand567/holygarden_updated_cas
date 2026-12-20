/**
 * Holy Garden EMIS — Accounts Engine (Phase 1)
 * - Server-side posting via Supabase RPCs (single ledger, balanced vouchers)
 * - Offline fee-collection queue (idempotent client_ref)
 * - Private receipt storage (replaces Imgur)
 * - Role helpers (admin / accountant / cashier)
 * - FonePay QR counter payments + parent submission review
 * - Period lock settings
 */
import supabase from "./supabase.js";
import { openModal, closeModal, toast, escapeHtml, getLocalToday } from "./shared.js";

const QUEUE_KEY = "acct_offline_queue_v1";
const RECEIPT_BUCKET = "expense-receipts";
let _rpcMissing = false;
let _settings = null;

// ---------------- helpers ----------------
export function newClientRef(prefix = "c") {
  const rnd = (crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2)));
  return `${prefix}-${rnd}`;
}

function isMissingFunction(err) {
  const m = (err?.message || "") + " " + (err?.code || "");
  return /PGRST202|could not find the function|does not exist/i.test(m) && /function/i.test(m);
}

function isNetworkError(err) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const m = String(err?.message || err || "");
  return /Failed to fetch|NetworkError|Load failed|network request failed|ERR_INTERNET/i.test(m);
}

export function ledgerReady() {
  return !_rpcMissing;
}

export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    if (isMissingFunction(error)) {
      _rpcMissing = true;
      const e = new Error("Accounting database upgrade not installed. Ask admin to run supabase/accounting_phase1.sql.");
      e.missing = true;
      throw e;
    }
    throw error;
  }
  return data;
}

// ---------------- roles ----------------
export function getRole() {
  return String(window.currentUserProfile?.role || "").toLowerCase();
}
export const isCashier = () => getRole() === "cashier";
export const isAdmin = () => getRole() === "admin";
export const canManage = () => ["admin", "accountant"].includes(getRole());

export function applyRoleUi() {
  const role = getRole();
  document.body.classList.toggle("role-cashier", role === "cashier");
  document.body.classList.toggle("role-admin", role === "admin");
  if (!document.getElementById("acct-role-style")) {
    const s = document.createElement("style");
    s.id = "acct-role-style";
    s.textContent = `
      body.role-cashier [onclick*="void"], body.role-cashier [onclick*="Void"],
      body.role-cashier [onclick*="cancelVoucher"], body.role-cashier [onclick*="openBillStudentModal"],
      body.role-cashier [onclick*="openAddExpenseModal"], body.role-cashier [onclick*="BulkInvoice"],
      body.role-cashier [data-tab="salary"], body.role-cashier [data-tab="expenses"],
      body.role-cashier [data-tab="reports"], body.role-cashier [data-tab="more"],
      body.role-cashier .acct-manage-only { display:none !important; }
      body:not(.role-admin) .acct-admin-only { display:none !important; }
      .acct-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:0.7rem;font-weight:800}
      .acct-qr-img{width:220px;height:220px;object-fit:contain;border:1px solid #e2e8f0;border-radius:12px;background:#fff;padding:8px}
    `;
    document.head.appendChild(s);
  }
}

// ---------------- offline queue ----------------
function readQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch { return []; }
}
function writeQueue(q) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  updateQueueBadge();
}
export function queueCount() { return readQueue().length; }

function updateQueueBadge() {
  const n = queueCount();
  let el = document.getElementById("acct-offline-badge");
  if (!n) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement("div");
    el.id = "acct-offline-badge";
    el.style.cssText = "position:fixed;top:10px;right:10px;z-index:99999;background:#f59e0b;color:#111;padding:6px 12px;border-radius:999px;font-weight:800;font-size:0.75rem;box-shadow:0 4px 12px rgba(0,0,0,.2);cursor:pointer";
    el.onclick = () => flushQueue(true);
    document.body.appendChild(el);
  }
  el.textContent = `⏳ ${n} offline receipt${n > 1 ? "s" : ""} waiting to sync`;
}

let _isFlushingQueue = false;
export async function flushQueue(manual = false) {
  if (_isFlushingQueue) return;
  if (!navigator.onLine) { if (manual) toast("Still offline."); return; }
  const q = readQueue();
  if (!q.length) return;
  _isFlushingQueue = true;
  try {
    const remaining = [];
    let ok = 0;
    for (const item of q) {
      try {
        if (item.kind === "payment") await rpc("collect_fee_payment", item.args);
        ok++;
      } catch (e) {
        if (isNetworkError(e)) { remaining.push(item); continue; }
        item.lastError = e.message;
        remaining.push(item);
        console.warn("[AcctEngine] queued item failed:", e);
      }
    }
    // Preserve any new items queued while flush was in flight
    const processedRefs = new Set(q.map(i => i.args?.p_client_ref).filter(Boolean));
    const newlyQueued = readQueue().filter(i => i.args?.p_client_ref && !processedRefs.has(i.args.p_client_ref));
    writeQueue([...remaining, ...newlyQueued]);
    if (ok) {
      toast(`✅ ${ok} offline receipt(s) synced to the ledger.`);
      if (typeof window.loadInitialData === "function") await window.loadInitialData();
    }
    if (remaining.some(r => r.lastError)) toast("⚠️ Some offline receipts were rejected — check the queue badge.");
  } finally {
    _isFlushingQueue = false;
  }
}

// ---------------- business operations ----------------
/** Collect fee. Returns { receipt_no, offline? }. Queues when offline. */
export async function collectPayment({ feeId, amount, method, paymentRef = null, dateBs = null }) {
  const args = {
    p_fee_id: feeId, p_amount: amount, p_method: method, p_payment_ref: paymentRef,
    p_client_ref: newClientRef("pay"), p_date_bs: dateBs || getLocalToday(),
    p_paid_on: new Date().toISOString().slice(0, 10)
  };
  if (!navigator.onLine) {
    const q = readQueue(); q.push({ kind: "payment", args, created: Date.now() }); writeQueue(q);
    return { offline: true, receipt_no: "PROV-" + args.p_client_ref.slice(-6).toUpperCase() };
  }
  try {
    return await rpc("collect_fee_payment", args);
  } catch (e) {
    if (isNetworkError(e)) {
      const q = readQueue(); q.push({ kind: "payment", args, created: Date.now() }); writeQueue(q);
      return { offline: true, receipt_no: "PROV-" + args.p_client_ref.slice(-6).toUpperCase() };
    }
    throw e;
  }
}

export const createBill = (studentId, description, amount, dueDate = null) =>
  rpc("create_fee_bill", {
    p_student_id: studentId,
    p_description: description,
    p_amount: amount,
    p_date_bs: getLocalToday(),
    ...(dueDate ? { p_due_date: dueDate } : {})
  });

export const recordExpense = (o) => rpc("record_expense", {
  p_category: o.category, p_amount: o.amount, p_description: o.description, p_paid_to: o.paidTo,
  p_vendor_pan: o.pan, p_bill_number: o.billNo, p_method: o.method || "Cash",
  p_receipt_path: o.receiptPath || null, p_client_ref: newClientRef("exp"), p_date_bs: o.dateBs || getLocalToday()
});

export const postVoucher = ({ type, dateAd, dateBs, narration, items, sourceType = null, sourceId = null }) =>
  rpc("post_voucher", {
    p_type: type, p_date_ad: dateAd, p_date_bs: dateBs, p_narration: narration,
    p_items: items, p_source_type: sourceType, p_source_id: sourceId
  });

export const voidPayment = (txId, reason) => rpc("void_fee_payment", { p_tx_id: txId, p_reason: reason });
export const voidBill = (feeId, reason) => rpc("void_fee_bill", { p_fee_id: feeId, p_reason: reason });
export const voidExpense = (id, reason) => rpc("void_expense", { p_id: id, p_reason: reason });
export const reverseVoucher = (id, reason) => rpc("reverse_voucher", { p_voucher_id: id, p_reason: reason });
export const runReadonlySql = (query) => rpc("run_readonly_sql", { query });

export function askReason(label = "Reason for void (required):") {
  const r = prompt(label);
  if (r === null) return null;
  if (!r.trim()) { toast("A reason is required."); return null; }
  return r.trim();
}

// ---------------- private receipt storage ----------------
function dataUrlToBlob(dataUrl) {
  const [head, b64] = dataUrl.split(",");
  const mime = (head.match(/data:(.*?);/) || [])[1] || "image/jpeg";
  const bin = atob(b64); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export async function uploadReceipt(dataUrl) {
  const path = `${new Date().getFullYear()}/${newClientRef("rcpt")}.jpg`;
  const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, dataUrlToBlob(dataUrl), { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return path;
}

export async function openReceipt(pathOrUrl) {
  if (!pathOrUrl) return;
  if (/^https?:/i.test(pathOrUrl)) { window.open(pathOrUrl, "_blank"); return; }
  const { data, error } = await supabase.storage.from(RECEIPT_BUCKET).createSignedUrl(pathOrUrl, 300);
  if (error) { toast("Cannot open receipt: " + error.message); return; }
  window.open(data.signedUrl, "_blank");
}

// ---------------- settings: period lock + FonePay QR ----------------
export async function loadSettings(force = false) {
  if (_settings && !force) return _settings;
  const { data } = await supabase.from("accounting_settings").select("*").eq("id", 1).maybeSingle();
  _settings = data || {};
  if (_settings.school_pan) {
    try { localStorage.setItem("school_pan_cached", _settings.school_pan); } catch (_) {}
  }
  return _settings;
}
export function getCachedPan() {
  try { return (_settings && _settings.school_pan) || localStorage.getItem("school_pan_cached") || ""; }
  catch (_) { return (_settings && _settings.school_pan) || ""; }
}

export async function openSettingsModal() {
  if (!canManage()) { toast("Only admin/accountant can change settings."); return; }
  const s = await loadSettings(true);
  openModal(`
    <div class="modal-handle"></div>
    <p class="modal-title">Accounts Controls</p>
    <div class="form-group">
      <label class="form-label">🔒 Lock books up to (AD date)</label>
      <input type="date" id="acct-lock-date" class="form-input" value="${escapeHtml(s.lock_until || "")}">
      <small style="color:var(--text-muted)">No entry dated on or before this date can be posted, edited or voided.</small>
    </div>
    <button class="btn btn-secondary btn-block" onclick="window.AcctEngine.saveLock()">Save Period Lock</button>
    <hr style="margin:1rem 0;border:none;border-top:1px solid #e2e8f0">
    <div class="form-group">
      <label class="form-label">FonePay merchant name</label>
      <input type="text" id="acct-fp-name" class="form-input" value="${escapeHtml(s.fonepay_merchant_name || "")}" placeholder="Holy Garden School">
    </div>
    <div class="form-group">
      <label class="form-label">FonePay QR image (from your bank / FonePay merchant app)</label>
      <input type="file" id="acct-fp-qr" class="form-input" accept="image/*">
      ${s.fonepay_qr_url ? `<img src="${escapeHtml(s.fonepay_qr_url)}" class="acct-qr-img" style="margin-top:.5rem">` : ""}
    </div>
    <div class="form-group">
      <label class="form-label">School PAN (printed on receipts)</label>
      <input type="text" id="acct-pan" class="form-input" value="${escapeHtml(s.school_pan || "")}">
    </div>
    <button class="btn btn-primary btn-block" onclick="window.AcctEngine.saveFonepay()">Save FonePay & PAN</button>
    <button class="btn btn-ghost btn-block acct-admin-only" style="margin-top:.5rem" onclick="window.AcctEngine.backfill()">Post old records into ledger (one-time)</button>
    <button class="btn btn-ghost btn-block" style="margin-top:.5rem" onclick="window.closeModal()">Close</button>
  `);
}

export async function saveLock() {
  const v = document.getElementById("acct-lock-date").value || null;
  try { await rpc("set_period_lock", { p_lock_until: v }); toast(v ? "🔒 Books locked up to " + v : "Period lock removed"); _settings = null; }
  catch (e) { toast("Error: " + e.message); }
}

export async function saveFonepay() {
  const file = document.getElementById("acct-fp-qr").files?.[0];
  const patch = {
    fonepay_merchant_name: document.getElementById("acct-fp-name").value.trim() || null,
    school_pan: document.getElementById("acct-pan").value.trim() || null,
    updated_at: new Date().toISOString()
  };
  try {
    if (file) patch.fonepay_qr_url = await window.compressImage(file);
    const { error } = await supabase.from("accounting_settings").update(patch).eq("id", 1);
    if (error) throw error;
    _settings = null;
    try { localStorage.setItem("school_pan_cached", patch.school_pan || ""); } catch (_) {}
    toast("✅ FonePay settings saved");
    closeModal();
  } catch (e) { toast("Error: " + e.message); }
}

export async function backfill() {
  if (!confirm("Post all old bills, payments and expenses that are not yet in the ledger?")) return;
  try { const r = await rpc("backfill_ledger", {}); toast(`✅ Posted ${r.bills} bills, ${r.payments} payments, ${r.expenses} expenses`); }
  catch (e) { toast("Error: " + e.message); }
}

// ---------------- FonePay ----------------
export async function showFonepayQr({ amount, onConfirm }) {
  const s = await loadSettings();
  if (!s.fonepay_qr_url) { toast("FonePay QR not set. Admin: Dashboard → Accounts Controls."); return; }
  openModal(`
    <div class="modal-handle"></div>
    <p class="modal-title">Pay with FonePay</p>
    <div style="text-align:center">
      <img src="${escapeHtml(s.fonepay_qr_url)}" class="acct-qr-img" alt="FonePay QR">
      <div style="font-weight:800;margin-top:.5rem">${escapeHtml(s.fonepay_merchant_name || "Holy Garden School")}</div>
      <div style="font-size:1.4rem;font-weight:900;color:#16a34a">Rs. ${Number(amount).toLocaleString()}</div>
      <small style="color:var(--text-muted)">Scan with any bank / wallet app, pay the exact amount, then enter the FonePay trace / transaction ID.</small>
    </div>
    <div class="form-group" style="margin-top:1rem">
      <label class="form-label">FonePay Trace / Transaction ID</label>
      <input type="text" id="fp-ref" class="form-input" placeholder="e.g. 1234567890">
    </div>
    <button class="btn btn-primary btn-block" id="fp-confirm">Confirm</button>
    <button class="btn btn-ghost btn-block" style="margin-top:.5rem" onclick="window.closeModal()">Cancel</button>
  `);
  document.getElementById("fp-confirm").onclick = () => {
    const ref = document.getElementById("fp-ref").value.trim();
    if (!ref) { toast("Enter the FonePay reference."); return; }
    onConfirm(ref);
  };
}

export async function pendingOnlineCount() {
  try {
    const { count } = await supabase.from("online_payments").select("id", { count: "exact", head: true }).eq("status", "pending");
    return count || 0;
  } catch { return 0; }
}

export async function openOnlineReview() {
  const { data, error } = await supabase.from("online_payments").select("*").eq("status", "pending").order("created_at");
  if (error) { toast("Error: " + error.message); return; }
  const students = window.allStudentsRef ? window.allStudentsRef() : [];
  const name = (id) => students.find(s => s.id === id)?.name || "Student";
  openModal(`
    <div class="modal-handle"></div>
    <p class="modal-title">FonePay payments to verify</p>
    <p style="font-size:.8rem;color:var(--text-muted)">Check each reference in your FonePay merchant app / bank statement before approving.</p>
    ${(data || []).length ? data.map(p => `
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:.75rem;margin-bottom:.5rem">
        <div style="display:flex;justify-content:space-between;font-weight:800"><span>${escapeHtml(name(p.student_id))}</span><span>Rs. ${p.amount}</span></div>
        <div style="font-size:.8rem">Ref: <b>${escapeHtml(p.reference)}</b> · ${new Date(p.created_at).toLocaleString()}</div>
        <div style="display:flex;gap:.5rem;margin-top:.5rem">
          <button class="btn btn-primary btn-sm" style="flex:1" onclick="window.AcctEngine.reviewOnline('${p.id}', true)">Approve</button>
          <button class="btn btn-ghost btn-sm" style="flex:1;color:var(--error)" onclick="window.AcctEngine.reviewOnline('${p.id}', false)">Reject</button>
        </div>
      </div>`).join("") : `<p style="text-align:center;padding:1rem;color:var(--text-muted)">Nothing pending.</p>`}
    <button class="btn btn-ghost btn-block" onclick="window.closeModal()">Close</button>
  `);
}

export async function reviewOnline(id, approve) {
  let reason = null;
  if (!approve) { reason = askReason("Reason for rejecting:"); if (!reason) return; }
  try {
    const r = await rpc("review_online_payment", { p_id: id, p_approve: approve, p_reason: reason });
    toast(approve ? `✅ Approved — ${r.receipt_no}` : "Rejected");
    if (typeof window.loadInitialData === "function") await window.loadInitialData();
    openOnlineReview();
  } catch (e) { toast("Error: " + e.message); }
}

// ---------------- dashboard controls card ----------------
export async function renderControlsCard() {
  const host = document.getElementById("tab-dashboard");
  if (!host) return;
  let card = document.getElementById("acct-controls-card");
  if (!card) {
    card = document.createElement("div");
    card.id = "acct-controls-card";
    card.className = "acct-manage-only";
    card.style.cssText = "margin:0 0 1rem;padding:.9rem 1rem;border-radius:16px;background:#eef2ff;border:1px solid #c7d2fe;display:flex;flex-wrap:wrap;gap:.5rem;align-items:center";
    host.prepend(card);
  }
  const [pending, s] = await Promise.all([pendingOnlineCount(), loadSettings().catch(() => ({}))]);
  card.innerHTML = `
    <div style="flex:1;min-width:180px">
      <div style="font-weight:800;color:#3730a3">Accounts Controls</div>
      <div style="font-size:.75rem;color:#475569">${ledgerReady() ? "Ledger auto-posting active" : "⚠️ Database upgrade pending"}${s.lock_until ? " · 🔒 Locked to " + escapeHtml(s.lock_until) : ""}</div>
    </div>
    <button class="btn btn-sm btn-primary" onclick="window.AcctEngine.openOnlineReview()">FonePay to verify${pending ? ` <span class="acct-chip" style="background:#fff;color:#4338ca">${pending}</span>` : ""}</button>
    <button class="btn btn-sm btn-secondary" onclick="window.AcctEngine.openSettingsModal()">Lock / QR Settings</button>`;
}

// ---------------- init ----------------
export function initAcctEngine() {
  applyRoleUi();
  updateQueueBadge();
  loadSettings().catch(() => ({}));
  window.addEventListener("online", () => flushQueue());
  setTimeout(() => flushQueue(), 3000);
  setTimeout(() => renderControlsCard(), 1500);
}

window.AcctEngine = {
  rpc, collectPayment, createBill, recordExpense, postVoucher, voidPayment, voidBill, voidExpense, reverseVoucher,
  runReadonlySql, uploadReceipt, openReceipt, askReason, flushQueue, queueCount, showFonepayQr,
  openOnlineReview, reviewOnline, openSettingsModal, saveLock, saveFonepay, backfill, renderControlsCard,
  isCashier, canManage, isAdmin, ledgerReady, applyRoleUi, loadSettings, getCachedPan
};
