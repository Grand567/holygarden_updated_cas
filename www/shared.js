import v1 from "./supabase.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

// Deterministic RFC4122 v4-compatible UUID generator for CAS outcome codes and metadata
export function generateCASUUID(str) {
  if (!str) return "00000000-0000-4000-8000-000000000000";
  const s = String(str).trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) {
    return s.toLowerCase();
  }
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57, h3 = 0x9e3779b9, h4 = 0x85ebca6b;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ ch, 3812015801);
    h4 = Math.imul(h4 ^ ch, 2246822507);
  }
  const toHex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  const hex = (toHex(h1) + toHex(h2) + toHex(h3) + toHex(h4)).substring(0, 32);
  return (
    hex.substring(0, 8) + '-' +
    hex.substring(8, 12) + '-' +
    '4' + hex.substring(13, 16) + '-' +
    'a' + hex.substring(17, 20) + '-' +
    hex.substring(20, 32)
  );
}
export function normalizeNepaliText(str) {
  if (!str) return "";
  return String(str)
    .replace(/\u093e\u0947/g, "\u094b") // ा + े => ो
    .replace(/\u093e\u0948/g, "\u094c") // ा + ै => ौ
    .replace(/\u094d\u0930/g, "\u094d\u0930")
    .trim();
}

export async function ensureCASOutcome(client, outcomeId, fallbackInfo = {}) {
  const safeId = generateCASUUID(outcomeId);
  const dbClient = client || v1 || window.supabaseClient || window.supabaseInstance || window.supabase;
  if (!dbClient || !dbClient.from) return safeId;
  try {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(outcomeId))) {
      const { data: byId } = await dbClient.from("cas_learning_outcomes").select("id").eq("id", outcomeId).maybeSingle();
      if (byId && byId.id) return byId.id;
    }
    const { data: bySafeId } = await dbClient.from("cas_learning_outcomes").select("id").eq("id", safeId).maybeSingle();
    if (bySafeId && bySafeId.id) return bySafeId.id;

    const code = fallbackInfo.indicator_code || String(outcomeId).substring(0, 50);
    const { data: byCode } = await dbClient.from("cas_learning_outcomes").select("id").eq("indicator_code", code).maybeSingle();
    if (byCode && byCode.id) return byCode.id;

    const { data: inserted, error: insErr } = await dbClient.from("cas_learning_outcomes").insert({
      id: safeId,
      subject: fallbackInfo.subject || "Continuous Assessment",
      class_level: fallbackInfo.class_level || "1-3",
      theme: fallbackInfo.theme || "General",
      indicator_code: code,
      description: fallbackInfo.description || String(outcomeId)
    }).select("id").maybeSingle();

    if (inserted && inserted.id) return inserted.id;
    if (insErr && insErr.code === "23505") {
      const { data: conflictRow } = await dbClient.from("cas_learning_outcomes").select("id").eq("indicator_code", code).maybeSingle();
      if (conflictRow && conflictRow.id) return conflictRow.id;
    }
  } catch (err) {
    console.warn("Could not ensure CAS outcome stub:", err);
  }
  return safeId;
}

if (typeof window !== "undefined") {
  window.generateCASUUID = generateCASUUID;
  window.normalizeNepaliText = normalizeNepaliText;
  window.ensureCASOutcome = ensureCASOutcome;
}

export const CLASS_OPTIONS = ["PG", "Nursery", "LKG", "UKG", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"];
export const TERMS = ["First Mid Term", "First Term", "Second Mid Term", "Second Term", "Third Mid Term", "Final Term"];
export const SUBJECT_COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899"];
export const DEFAULT_SUBJECTS = ["Math", "English", "Science", "Nepali", "Social", "Mero Serofero", "Computer", "G.K.", "Drawing", "Health", "Local Subject"];
export const CACHE_DURATION = 300000;
export const TERM_DATE_MAP = {
  "First Mid Term": {
    start: "2024-04-14",
    end: "2024-06-15"
  },
  "First Term": {
    start: "2024-06-16",
    end: "2024-08-15"
  },
  "Second Mid Term": {
    start: "2024-08-16",
    end: "2024-10-15"
  },
  "Second Term": {
    start: "2024-10-16",
    end: "2024-12-15"
  },
  "Third Mid Term": {
    start: "2024-12-16",
    end: "2025-02-15"
  },
  "Final Term": {
    start: "2025-03-16",
    end: "2025-04-13"
  }
};

export const EDUSCORE_DEFAULT_TERM_DATES = {
  "First Mid Term": {
    publishDate: "2083-03-28",
    examDate: "2083-03-15",
    labelNp: "प्रथम मध्य त्रैमासिक परीक्षा",
    nepaliPublishDate: "२०८३ / ०३ / २८"
  },
  "First Term": {
    publishDate: "2083-05-05",
    examDate: "2083-05-01",
    labelNp: "प्रथम त्रैमासिक परीक्षा",
    nepaliPublishDate: "२०८३ / ०५ / ०५"
  }
};
if (typeof window !== "undefined") {
  window.EDUSCORE_DEFAULT_TERM_DATES = EDUSCORE_DEFAULT_TERM_DATES;
}
export function shouldFetch(v2, v3, v4 = false, v5 = CACHE_DURATION) {
  if (v4) {
    return true;
  }
  const v6 = Date.now();
  return !v3[v2] || v6 - v3[v2] > v5;
}
export function compressImage(v7, v8 = 180, quality = 0.5) {
  return new Promise((v9, v10) => {
    const v11 = new FileReader();
    v11.onload = v12 => {
      const v13 = new Image();
      v13.onload = () => {
        const v14 = document.createElement("canvas");
        let v15 = v13.width;
        let v16 = v13.height;
        if (v15 > v16) {
          if (v15 > v8) {
            v16 = Math.round(v16 * v8 / v15);
            v15 = v8;
          }
        } else if (v16 > v8) {
          v15 = Math.round(v15 * v8 / v16);
          v16 = v8;
        }
        v14.width = v15;
        v14.height = v16;
        const v17 = v14.getContext("2d");
        v17.drawImage(v13, 0, 0, v15, v16);
        const dataUrl = v14.toDataURL("image/jpeg", quality);
        v9(dataUrl);
      };
      v13.onerror = v10;
      v13.src = v12.target.result;
    };
    v11.onerror = v10;
    v11.readAsDataURL(v7);
  });
}
export async function uploadStudentPhoto(v19, v20) {
  if (!v19) {
    return null;
  }

  let fileToUpload = v19;
  let compressedBase64 = null;
  try {
    // Compress image to base64 before uploading to save storage and egress bandwidth
    compressedBase64 = await compressImage(v19, 400, 0.7);
    const arr = compressedBase64.split(',');
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    fileToUpload = new Blob([u8arr], { type: mime });
  } catch(e) {
    console.warn("Pre-upload compression failed:", e);
  }

  // 1. Try uploading file directly to Supabase Storage bucket to avoid DB egress
  if (typeof window !== "undefined" && window.supabaseClient && window.supabaseClient.storage) {
    try {
      const cleanId = String(v20 || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "_");
      const shortId = cleanId.length > 8 ? cleanId.substring(0,8) : cleanId;
      const fileName = `p_${shortId}_${Date.now().toString(36)}.jpg`;
      const { data, error } = await window.supabaseClient.storage.from("student-photos").upload(fileName, fileToUpload, { upsert: true, contentType: "image/jpeg", cacheControl: "31536000" });
      if (!error && data) {
        const { data: urlData } = window.supabaseClient.storage.from("student-photos").getPublicUrl(fileName);
        if (urlData && urlData.publicUrl) {
          return urlData.publicUrl;
        }
      }
    } catch (storageErr) {
      console.warn("Supabase storage upload fallback to compressed base64:", storageErr);
    }
  }
  // 2. Fallback to ultra-lightweight compressed JPEG thumbnail (~5-8KB)
  if (compressedBase64) {
    return compressedBase64;
  }
  try {
    const v21 = await compressImage(v19, 180, 0.5);
    return v21;
  } catch (v26) {
    console.warn("Image compression failed, using FileReader fallback:", v26);
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(v19);
    });
  }
}

// ===== ZERO-EGRESS PHOTO CACHE (IndexedDB) =====
// Photos are fetched from Supabase Storage ONCE, cached in IndexedDB for 7 days.
// All subsequent loads serve from the local device — zero Supabase Storage egress.
window._photoCache = (function () {
  const DB = 'hg_photo_cache_v1';
  const STORE = 'blobs';
  const TTL = 7 * 24 * 60 * 60 * 1000;
  let _db = null;
  const _mem = {};

  function openDB() {
    if (_db) return Promise.resolve(_db);
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'k' });
      };
      r.onsuccess = e => { _db = e.target.result; res(_db); };
      r.onerror = () => rej(r.error);
    });
  }

  function idbGet(k) {
    return openDB().then(db => new Promise(res => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(k);
      req.onsuccess = () => res(req.result);
      req.onerror = () => res(null);
    }));
  }

  function idbPut(k, blob) {
    return openDB().then(db => new Promise(res => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ k, blob, ts: Date.now() });
      tx.oncomplete = () => res();
      tx.onerror = () => res();
    }));
  }

  async function resolve(url) {
    if (!url) return null;
    if (url.startsWith('data:')) return url;          // base64 inline — no fetch needed
    if (_mem[url]) return _mem[url];                  // memory hit
    try {
      const cached = await idbGet(url);
      if (cached && cached.blob && (Date.now() - cached.ts) < TTL) {
        const obj = URL.createObjectURL(cached.blob);
        _mem[url] = obj;
        return obj;
      }
      const resp = await fetch(url);
      if (!resp.ok) return url;
      const blob = await resp.blob();
      await idbPut(url, blob);
      const obj = URL.createObjectURL(blob);
      _mem[url] = obj;
      return obj;
    } catch (_) { return url; }
  }

  // Apply lazy-loading to all img[data-photo-url] inside container.
  // Photos load when scrolled into view and are served from IndexedDB cache.
  function applyLazy(container) {
    const imgs = (container || document).querySelectorAll('img[data-photo-url]');
    if (!imgs.length) return;
    const obs = new IntersectionObserver(async (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const img = entry.target;
        const url = img.getAttribute('data-photo-url');
        img.removeAttribute('data-photo-url');
        obs.unobserve(img);
        if (!url) continue;
        const src = await resolve(url);
        if (src) { img.src = src; img.style.display = ''; }
      }
    }, { rootMargin: '300px' });
    imgs.forEach(img => obs.observe(img));
  }

  return { resolve, applyLazy };
})();
export async function validateSession() {
  if (!v1) {
    console.error("Supabase client is null or undefined.");
    localStorage.removeItem("userProfile");
    if (!window.location.pathname.endsWith("login.html")) {
      window.location.href = "login.html";
    }
    return null;
  }
  const v27 = async () => {
    try {
      const v30 = new AbortController();
      const v31 = setTimeout(() => v30.abort(), 2000);
      const v32 = await fetch("./build.json?cb=" + Date.now(), {
        signal: v30.signal
      });
      clearTimeout(v31);
      if (!v32.ok) {
        return;
      }
      const v33 = await v32.json();
      if (v33 && v33.version) {
        const v34 = String(v33.version);
        const v35 = localStorage.getItem("app_build_version");
        if (v35 && v35 !== v34) {
          console.warn("Update detected: " + v34 + ". Cleaning...");
          const v36 = await caches.keys();
          await Promise.all(v36.map(v37 => caches.delete(v37)));
          localStorage.setItem("app_build_version", v34);
          window.location.reload();
          return true;
        } else if (!v35) {
          localStorage.setItem("app_build_version", v34);
        }
      }
    } catch (v38) {
      console.warn("Version check skipped:", v38.message);
    }
    return false;
  };
  const getSessionWithTimeout = () => Promise.race([
    v1.auth.getSession().catch(() => ({
      data: { session: null },
      error: new Error("getSession failed")
    })),
    new Promise(resolve => setTimeout(() => resolve({
      data: { session: null },
      error: new Error("Timeout")
    }), 3000))
  ]);
  const [v28, v29] = await Promise.allSettled([v27(), getSessionWithTimeout()]);
  if (v28.status === "fulfilled" && v28.value === true) {
    return null;
  }
  try {
    let {
      data: {
        session: v40
      },
      error: v39
    } = v29.value || {
      data: {
        session: null
      },
      error: null
    };
    if (!v40) {
      await new Promise(r => setTimeout(r, 200));
      try {
        const retryRes = await Promise.race([
          v1.auth.getSession(),
          new Promise(resolve => setTimeout(() => resolve(null), 1500))
        ]);
        if (retryRes?.data?.session) {
          v40 = retryRes.data.session;
          v39 = null;
        }
      } catch (e) {}
    }
    // NOTE: Dev mock session bypass removed so Capacitor Android (https://localhost) cannot bypass auth.
    if (v39 && v39.message === "Timeout" && window.currentUserProfile) {
      // Transient slow-network / tab-resume timeout: do NOT kick user out and destroy unsaved work
      console.warn("Session check timed out on resume; retaining current session.");
      return null;
    }
    if (v39 || !v40) {
      console.warn("No active Supabase auth session found. Redirecting to login.");
      localStorage.removeItem("userProfile");
      if (!window.location.pathname.endsWith("login.html")) {
        window.location.replace("login.html");
      }
      return null;
    }
    const v41 = 900000;
    let v42 = null;
    try {
      const v50 = localStorage.getItem("userProfile");
      if (v50) {
        const v51 = JSON.parse(v50);
        const v52 = Date.now() - (v51._cachedAt || 0);
        if (v51 && v51.id === v40.user.id && v52 < v41) {
          v42 = v51;
          if (v42.role) {
            v42.role = v42.role.toLowerCase();
          }
        } else {
          localStorage.removeItem("userProfile");
        }
      }
    } catch (v53) {}
    const v43 = v40.user.id;
    if (!v42 && v43) {
      const {
        data: v54
      } = await v1.from("profiles").select("*").eq("id", v43).single();
      v42 = v54;
      if (v42) {
        if (v42.role) {
          v42.role = v42.role.toLowerCase();
        }
        localStorage.setItem("userProfile", JSON.stringify({
          ...v42,
          _cachedAt: Date.now()
        }));
      }
    }
    if (!v42) {
      console.error("Profile not found for authenticated user.");
      localStorage.removeItem("userProfile");
      window.location.href = "login.html";
      return null;
    }
    window.currentUserProfile = v42;
    const v44 = window.location.pathname;
    const v45 = v44.split("/").pop() || "index.html";
    const role = (v42.role || '').toLowerCase();
    const v47 = {
      admin: "admin.html",
      accountant: "accountant.html",
      cashier: "accountant.html",
      teacher: "index.html",
      parent: "parent.html"
    };
    const allowedPortalsByRole = {
      admin: ["admin.html", "accountant.html", "index.html"],
      accountant: ["accountant.html"],
      cashier: ["accountant.html"],
      teacher: ["index.html"],
      parent: ["parent.html"]
    };
    const v48 = v47[role] || "login.html";
    const knownPortals = ["admin.html", "accountant.html", "index.html", "parent.html"];
    const allowedForRole = allowedPortalsByRole[role] || [];
    if (knownPortals.includes(v45) && !allowedForRole.includes(v45)) {
      console.warn("Unauthorized portal access for " + role + ". Redirecting to " + v48);
      window.location.href = v48;
      return null;
    }
    return v40;
  } catch (v57) {
    console.error("Session/Role check failed", v57);
    localStorage.removeItem("userProfile");
    window.location.href = "login.html";
    return null;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !window.location.pathname.endsWith("login.html")) {
    validateSession();
  }
});
const _GRADE_RANK = {
  "pg": -1,
  "play group": -1,
  "playgroup": -1,
  "nursery": 0,
  "nur": 0,
  "lkg": 1,
  "ukg": 2
};
function _gradeRank(v58) {
  const v59 = String(v58 || "").trim().toLowerCase();
  if (_GRADE_RANK[v59] !== undefined) {
    return _GRADE_RANK[v59];
  }
  const v60 = parseInt(v59.replace(/^(grade|class)\s*/i, ""));
  if (isNaN(v60)) {
    return 999;
  } else {
    return v60 + 3;
  }
}
export function sortClassList(v61) {
  if (!v61 || !Array.isArray(v61)) return [];
  return [...v61].sort((v62, v63) => _gradeRank(v62) - _gradeRank(v63));
}
export function sortStudentsList(students) {
  if (!Array.isArray(students)) return [];
  return [...students].sort((a, b) => {
    const rankA = _gradeRank(a.class || a.className || "");
    const rankB = _gradeRank(b.class || b.className || "");
    if (rankA !== rankB) {
      return rankA - rankB;
    }
    const rollA = parseInt(a.roll, 10);
    const rollB = parseInt(b.roll, 10);
    const hasRollA = !isNaN(rollA);
    const hasRollB = !isNaN(rollB);

    if (hasRollA && hasRollB) {
      if (rollA !== rollB) return rollA - rollB;
    } else if (hasRollA) {
      return -1;
    } else if (hasRollB) {
      return 1;
    } else {
      const strRollA = String(a.roll || "").trim();
      const strRollB = String(b.roll || "").trim();
      if (strRollA !== strRollB) {
        return strRollA.localeCompare(strRollB, undefined, { numeric: true });
      }
    }
    return (a.name || "").localeCompare(b.name || "");
  });
}
export function getLocalToday() {
  if (window.NepaliFunctions) {
    const v68 = window.NepaliFunctions.BS.GetCurrentDate();
    const v69 = String(v68.month).padStart(2, "0");
    const v70 = String(v68.day).padStart(2, "0");
    return v68.year + "-" + v69 + "-" + v70;
  }
  const v64 = new Date();
  const v65 = v64.getFullYear();
  const v66 = String(v64.getMonth() + 1).padStart(2, "0");
  const v67 = String(v64.getDate()).padStart(2, "0");
  return v65 + "-" + v66 + "-" + v67;
}
// Safe cleanup: destroy all Nepali date pickers inside a container (or document-wide)
// and remove any orphaned calendar popup divs. Call BEFORE replacing innerHTML.
export function destroyNepaliDatePickersIn(container) {
  try {
    // Remove any floating calendar popup divs from the body
    document.querySelectorAll('.ndp-container').forEach(el => {
      try { el.remove(); } catch(e) {}
    });
    // Destroy all initialized inputs in the given container (or whole document)
    const scope = container || document;
    scope.querySelectorAll('.nepali-date-picker.ndp-initialized').forEach(el => {
      try {
        if (typeof el.nepaliDatePicker === 'function') {
          el.nepaliDatePicker('destroy');
        }
        el.classList.remove('ndp-initialized');
      } catch(e) {}
    });
  } catch(e) {
    console.warn('destroyNepaliDatePickersIn error:', e);
  }
}

export function initNepaliDatePicker(v71 = ".nepali-date-picker") {
  // Disabled the old nepali.datepicker UI initialization completely.
  // The new custom nepali-calendar.js will automatically attach itself 
  // to these inputs via its MutationObserver and DOMContentLoaded listeners.
  return;
}

// Global safety net: suppress the datepicker null-remove crash so it never shows
// a Critical JS Error overlay in Electron.
if (typeof window !== 'undefined') {
  window.addEventListener('error', function(ev) {
    if (ev && ev.message &&
        ev.message.includes("Cannot read properties of null") &&
        ev.filename && ev.filename.includes('nepali.datepicker')) {
      ev.preventDefault();
      ev.stopPropagation();
      return true;
    }
  }, true);
}

// Debounced MutationObserver — only triggers once per batch of DOM changes
if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
  let _ndpTimer = null;
  const observer = new MutationObserver(v83 => {
    let hasAdded = false;
    for (const v85 of v83) {
      if (v85.addedNodes.length) {
        hasAdded = true;
        break;
      }
    }
    if (hasAdded) {
      if (_ndpTimer) clearTimeout(_ndpTimer);
      _ndpTimer = setTimeout(() => {
        _ndpTimer = null;
        initNepaliDatePicker(".nepali-date-picker");
      }, 300);
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

export function formatDateLabel(v77, formatType = "YYYY-MM-DD") {
  if (!v77) {
    return "";
  }
  if (typeof v77 === "object" && v77 instanceof Date) {
    if (isNaN(v77.getTime())) return "";
    v77 = v77.toISOString().split("T")[0];
  }
  let str = String(v77).trim();
  if (str.includes("T")) {
    str = str.split("T")[0];
  }

  if (window.NepaliFunctions) {
    try {
      let bsDateStr = str;
      const yr = parseInt(str.split(/[-/.]/)[0], 10);
      if (!isNaN(yr) && yr < 2050) {
        const converted = window.NepaliFunctions.AD2BS(str, "YYYY-MM-DD", "YYYY-MM-DD") || window.NepaliFunctions.AD2BS(str);
        if (converted) bsDateStr = converted;
      }
      if (typeof bsDateStr === "object" && bsDateStr && bsDateStr.year) {
        bsDateStr = `${bsDateStr.year}-${String(bsDateStr.month).padStart(2, '0')}-${String(bsDateStr.day).padStart(2, '0')}`;
      }
      if (bsDateStr) {
        if (formatType === "words" || formatType === "full") {
          const parts = String(bsDateStr).split(/[-/.]/);
          if (parts.length === 3) {
            const y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);
            return window.NepaliFunctions.BS.GetFullDate({ year: y, month: m, day: d }, false) || bsDateStr;
          }
        }
        return bsDateStr;
      }
    } catch (v82) {}
  }
  return str;
}
export function escapeHtml(v86) {

  if (v86 === null || v86 === undefined || v86 === "") {
    return "";
  }
  if (typeof v86 === "object") {
    v86 = v86.en || v86.np || v86.nepali || v86.english || JSON.stringify(v86);
  }
  const v87 = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;"
  };
  return String(v86).replace(/[&<>"']/g, v88 => v87[v88]);
}
export function escapeJsAttr(val) {
  return escapeHtml(JSON.stringify(String(val ?? "")));
}
if (typeof window !== "undefined") {
  window.escapeJsAttr = escapeJsAttr;
}
window.isModalTriggeredPopstate = false;
window.ignoreNextPopstate = false;

// Global Mobile Back Gesture Handler
window.handleMobileBack = function () {
  // 1. Check if any standard modal-overlay is open
  const modalOverlay = document.getElementById("modal-overlay");
  if (modalOverlay && (modalOverlay.classList.contains("open") || modalOverlay.style.display === "flex" || modalOverlay.style.display === "block")) {
    if (typeof window.closeModal === "function") {
      window.closeModal();
    } else {
      modalOverlay.classList.remove("open");
      modalOverlay.style.display = "none";
    }
    return true;
  }

  // 2. Check any custom modal dialogs or overlays
  const customModals = document.querySelectorAll(".modal.open, .ai-modal-overlay.open, .dialog-overlay.open, .lightbox.open");
  if (customModals.length > 0) {
    customModals.forEach(m => {
      m.classList.remove("open");
      if (m.style.display === "flex" || m.style.display === "block") {
        m.style.display = "none";
      }
    });
    return true;
  }

  // 3. Delegate to portal-specific back handler if registered
  if (typeof window.portalHandleBack === "function") {
    try {
      const handled = window.portalHandleBack();
      if (handled) return true;
    } catch (e) {
      console.warn("portalHandleBack error:", e);
    }
  }

  // 4. Check Teacher Portal (app-core.js)
  if (window.state && window.views) {
    if (window.state.activeStudentId) {
      window.state.activeStudentId = null;
      if (typeof window.switchView === "function") {
        window.switchView("students", false);
      }
      return true;
    }
    if (window.state.currentView === "hwTracking") {
      if (typeof window.switchView === "function") {
        window.switchView("homework", false);
      }
      return true;
    }
    if (window.state.currentView && window.state.currentView !== "dashboard") {
      if (typeof window.switchView === "function") {
        window.switchView("dashboard", false);
      }
      return true;
    }
  }

  // 5. Check Admin Portal (admin-app.js)
  if (document.getElementById("tab-dashboard")) {
    const activeTabEl = document.querySelector(".tab-content.active");
    const activeTab = activeTabEl ? activeTabEl.id.replace("tab-", "") : "";
    if (activeTab && activeTab !== "dashboard") {
      const moreSubTabs = [
        "teachers", "parents", "notices", "messages", "leave", "complaints",
        "lessonplans", "portfolios", "cas", "practicalmarks", "reports", "activity", "eduscore"
      ];
      if (moreSubTabs.includes(activeTab)) {
        if (typeof window.switchTab === "function") {
          window.switchTab("more", false);
        }
      } else {
        if (typeof window.switchTab === "function") {
          window.switchTab("dashboard", false);
        }
      }
      return true;
    }
  }

  // 6. Check Accountant Portal (accountant-app.js)
  if (typeof window.currentTab !== "undefined" && window.currentTab !== "dashboard") {
    if (typeof window.switchTab === "function") {
      window.switchTab("dashboard", false);
    }
    return true;
  }

  // 7. Check Parent Portal (parent-app.js)
  if (document.getElementById("child-content-area")) {
    const contentArea = document.getElementById("child-content-area");
    const isFullscreen = contentArea && contentArea.classList.contains("full-screen-view");
    if (isFullscreen && typeof window.closePageView === "function") {
      window.closePageView();
      return true;
    }
    if (window.selectedChild && window.myChildren && window.myChildren.length > 1 && typeof window.backToDashboard === "function") {
      window.backToDashboard();
      return true;
    }
  }

  // At root screen - return false so native double-back exit or default action can proceed safely
  return false;
};

if (typeof window !== "undefined") {
  // Listen for Cordova / Capacitor backbutton events
  document.addEventListener("backbutton", (e) => {
    if (typeof window.handleMobileBack === "function") {
      const handled = window.handleMobileBack();
      if (handled && e && typeof e.preventDefault === "function") {
        e.preventDefault();
      }
    }
  }, false);

  window.addEventListener("popstate", v89 => {
    if (window.ignoreNextPopstate) {
      window.ignoreNextPopstate = false;
      v89.stopImmediatePropagation();
      return;
    }
    const v90 = document.getElementById("modal-overlay");
    if (v90 && v90.classList.contains("open")) {
      window.isModalTriggeredPopstate = true;
      v90.classList.remove("open");
      if (document.body) document.body.classList.remove("modal-open");
      v89.stopImmediatePropagation();
      setTimeout(() => { window.isModalTriggeredPopstate = false; }, 0);
    }
  }, true);
}
export function openModal(v91) {
  const v92 = document.getElementById("modal-overlay");
  const v93 = document.getElementById("modal-content");
  if (v92 && v93) {
    const v94 = v92.classList.contains("open");
    v93.innerHTML = v91;
    v92.classList.add("open");
    if (document.body) document.body.classList.add("modal-open");
    if (window.lucide) {
      window.lucide.createIcons();
    }
    if (!v94 && !window.isModalTriggeredPopstate) {
      history.pushState({
        modalOpen: true
      }, "");
    }
  }
}
export function closeModal() {
  const v95 = document.getElementById("modal-overlay");
  if (v95 && v95.classList.contains("open")) {
    v95.classList.remove("open");
    if (document.body) document.body.classList.remove("modal-open");
    if (!window.isModalTriggeredPopstate) {
      window.ignoreNextPopstate = true;
      history.back();
    }
  }
  window.isModalTriggeredPopstate = false;
}

// Windows Global Ergonomic Keyboard Shortcuts (Escape -> Close Modal, Ctrl+S -> Trigger Active Save)
if (typeof window !== 'undefined' && !window._winShortcutsAdded) {
  window._winShortcutsAdded = true;
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const overlay = document.getElementById("modal-overlay");
      if (overlay && overlay.classList.contains("open")) {
        closeModal();
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      const activeSaveBtn = document.querySelector('.modal.open .btn-primary, #modal-overlay.open .btn-primary, form button[type="submit"]:not([disabled])');
      if (activeSaveBtn) {
        e.preventDefault();
        activeSaveBtn.click();
      }
    }
  });
}
export async function checkNewFeatures() {
  try {
    const v96 = localStorage.getItem("app_version");
    const v97 = localStorage.getItem("last_seen_version");
    if (v96 && v97 && v96 !== v97) {
      openModal("\n                <div style=\"text-align:center; padding:1rem;\">\n                    <div style=\"width:60px; height:60px; background:var(--primary-light); color:var(--primary); border-radius:50%; display:flex; align-items:center; justify-content:center; margin:0 auto 1rem;\">\n                        <i data-lucide=\"sparkles\"></i>\n                    </div>\n                    <h2 style=\"margin-bottom:0.5rem;\">App Updated!</h2>\n                    <p style=\"color:var(--text-muted); margin-bottom:1.5rem;\">We've updated the app to v" + v96 + " with improvements.</p>\n                    <button class=\"btn btn-primary btn-block\" onclick=\"closeModal()\">Awesome!</button>\n                </div>\n            ");
      localStorage.setItem("last_seen_version", v96);
      return;
    } else if (!v97) {
      localStorage.setItem("last_seen_version", v96 || "1.0.0");
    }
    // Notification alerts are handled rigidly with targeted filtering by notification-hub.js
  } catch (v102) {
    console.warn("New features check failed", v102);
  }
}
export function formatMarkdown(text) {
    if (!text) return "";
    let escaped = escapeHtml(text);
    escaped = escaped.replace(/(?:\s+|^)(\d+\.\s)/g, '<br><br>$1');
    escaped = escaped.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    return escaped;
}

export function toast(v103, v104 = 2500) {
  const v105 = document.getElementById("toast");
  if (v105) {
    v105.textContent = v103;
    v105.classList.add("show");
    clearTimeout(v105._t);
    v105._t = setTimeout(() => v105.classList.remove("show"), v104);
  }
}
export async function logout() {
  try {
    const fcmToken = localStorage.getItem("hg_fcm_token");
    if (fcmToken) {
      try {
        await v1.from("device_tokens").delete().eq("token", fcmToken);
      } catch (_) {}
      localStorage.removeItem("hg_fcm_token");
    }
    const HolyGardenNative = window.Capacitor?.Plugins?.HolyGardenNative;
    if (HolyGardenNative && typeof HolyGardenNative.clearUserSession === "function") {
      try {
        await HolyGardenNative.clearUserSession();
      } catch (_) {}
    }
    v1.removeAllChannels();
    await Promise.race([v1.auth.signOut(), new Promise(v107 => setTimeout(v107, 1500))]).catch(v108 => console.warn("Background sign out error", v108));
  } catch (v109) {
    console.warn("Sign out error", v109);
  }
  try {
    sessionStorage.clear();
  } catch (e) {}
  const preservedPrefixes = [
    "acct_offline_queue",
    "hg_offline_fee_queue",
    "staff_basic_salary_",
    "staff_mahangi_",
    "staff_tax_settings_",
    "hg_printed_receipts_",
    "hg_ird_compliance_",
    "hg_school_facilities_"
  ];
  try {
    if (window._parentNotifSyncCtrl && typeof window._parentNotifSyncCtrl.stop === "function") {
      window._parentNotifSyncCtrl.stop();
      window._parentNotifSyncCtrl = null;
    }
    if (window._teacherNotifSyncCtrl && typeof window._teacherNotifSyncCtrl.stop === "function") {
      window._teacherNotifSyncCtrl.stop();
      window._teacherNotifSyncCtrl = null;
    }
  } catch (_) {}
  const v106 = Object.keys(localStorage).filter(v110 => {
    if (!v110) return false;
    if (v110.includes("version") || v110.includes("build") || v110.includes("manual_staff")) return false;
    if (preservedPrefixes.some(p => v110.startsWith(p))) return false;
    return true;
  });
  v106.forEach(v111 => localStorage.removeItem(v111));
  await new Promise(r => setTimeout(r, 100));
  if (window.Capacitor && window.Capacitor.isNativePlatform()) {
    window.location.replace("./login.html");
  } else {
    window.location.replace("login.html");
  }
}
export const SUBJECT_ALIASES = {
  // Mathematics
  math: "Mathematics",
  maths: "Mathematics",
  mathematics: "Mathematics",
  "c math": "Mathematics",
  "c. math": "Mathematics",
  "c maths": "Mathematics",
  "c. maths": "Mathematics",
  "compulsory math": "Mathematics",
  "compulsory mathematics": "Mathematics",
  "compulsory maths": "Mathematics",
  "compulsory math.": "Mathematics",
  "compulsory mathematics.": "Mathematics",
  "c. mathematics": "Mathematics",
  "c.mathematics": "Mathematics",
  "c.maths": "Mathematics",
  "c.math": "Mathematics",
  "comp. math": "Mathematics",
  "comp.math": "Mathematics",
  "comp. maths": "Mathematics",
  "comp.maths": "Mathematics",
  "compulsory math/mathematics": "Mathematics",
  "math/mathematics": "Mathematics",
  
  // Optional Mathematics
  "opt math": "Optional Mathematics",
  "opt maths": "Optional Mathematics",
  "opt. maths": "Optional Mathematics",
  "opt. math": "Optional Mathematics",
  "opt mathematics": "Optional Mathematics",
  "optional mathematics": "Optional Mathematics",
  "optional math": "Optional Mathematics",
  "opt.mathematics": "Optional Mathematics",
  "opt.maths": "Optional Mathematics",
  "opt.math": "Optional Mathematics",
  "o math": "Optional Mathematics",
  "o maths": "Optional Mathematics",
  "o. math": "Optional Mathematics",
  "o. maths": "Optional Mathematics",
  "o.math": "Optional Mathematics",
  "o.maths": "Optional Mathematics",
  "optional maths": "Optional Mathematics",
  optionalmaths: "Optional Mathematics",
  optionalmath: "Optional Mathematics",
  optmath: "Optional Mathematics",
  optmaths: "Optional Mathematics",

  // English
  eng: "English",
  english: "English",
  "english language": "English",
  "compulsory english": "English",
  "c. english": "English",
  "c.english": "English",

  // Nepali
  nep: "Nepali",
  nepali: "Nepali",
  "nepali language": "Nepali",
  "compulsory nepali": "Nepali",
  "c. nepali": "Nepali",
  "c.nepali": "Nepali",

  // Science & Technology
  sci: "Science & Technology",
  science: "Science & Technology",
  "science and technology": "Science & Technology",
  "science & technology": "Science & Technology",
  "science & tech": "Science & Technology",
  "science tech": "Science & Technology",
  "science and tech": "Science & Technology",
  "science/technology": "Science & Technology",
  "science & technologies": "Science & Technology",
  technologies: "Science & Technology",
  technology: "Science & Technology",
  scotech: "Science & Technology",
  "sci & tech": "Science & Technology",
  "sci and tech": "Science & Technology",
  "sci. & tech.": "Science & Technology",
  "sci. & tech": "Science & Technology",
  "sci. and tech.": "Science & Technology",
  "sci. and tech": "Science & Technology",

  // Social Studies
  soc: "Social Studies",
  social: "Social Studies",
  "social studies": "Social Studies",
  "social studies/studies": "Social Studies",
  "social science": "Social Studies",
  "social sciences": "Social Studies",
  socialstudies: "Social Studies",
  samajik: "Social Studies",
  "samajik adhyayan": "Social Studies",
  "samajik siksha": "Social Studies",
  "social studies and population": "Social Studies",
  "social/sero-fero": "Mero Serofero",

  // Mero Serofero / Hamro Serofero
  "hamro serofero": "Mero Serofero",
  "mero serofero": "Mero Serofero",
  "sero fero": "Mero Serofero",
  serofero: "Mero Serofero",
  "hamro sero fero": "Mero Serofero",
  hamroserofero: "Mero Serofero",
  "sero-fero": "Mero Serofero",
  "serofero/social": "Mero Serofero",
  "hamro serofero/social": "Mero Serofero",
  "our surroundings": "Mero Serofero",
  "our surrounding": "Mero Serofero",
  "social and creative": "Mero Serofero",
  "social & creative": "Mero Serofero",
  "my surrounding": "Mero Serofero",
  "my surroundings": "Mero Serofero",
  "हाम्रो सेरोफेरो": "Mero Serofero",
  "मेरो सेरोफेरो": "Mero Serofero",

  // Computer Science
  comp: "Computer Science",
  computer: "Computer Science",
  "computer sci": "Computer Science",
  "computer science": "Computer Science",
  "comp. science": "Computer Science",
  "comp.science": "Computer Science",
  "comp. sci.": "Computer Science",
  "comp.sci.": "Computer Science",
  "comp.sci": "Computer Science",

  // Health, Physical & Creative Arts
  hp: "Health, Physical & Creative Arts",
  "health physical & creative": "Health, Physical & Creative Arts",
  "health phys": "Health, Physical & Creative Arts",
  "health phys.": "Health, Physical & Creative Arts",
  "health, phys.": "Health, Physical & Creative Arts",
  "health, phys": "Health, Physical & Creative Arts",
  "health & creative": "Health, Physical & Creative Arts",
  "health & creative arts": "Health, Physical & Creative Arts",
  "health physical & creative arts": "Health, Physical & Creative Arts",
  hpe: "Health, Physical & Creative Arts",
  health: "Health, Physical & Creative Arts",
  "health & physical": "Health, Physical & Creative Arts",
  "health & population": "Health, Physical & Creative Arts",
  "health physical and creative": "Health, Physical & Creative Arts",
  "health, physical & creative arts": "Health, Physical & Creative Arts",
  "health and physical education": "Health, Physical & Creative Arts",
  "physical education": "Health, Physical & Creative Arts",
  "creative art": "Health, Physical & Creative Arts",
  "creative arts": "Health, Physical & Creative Arts",
  "health physical": "Health, Physical & Creative Arts",
  "hpe & creative": "Health, Physical & Creative Arts",
  "hpe & creative arts": "Health, Physical & Creative Arts",
  "h.p.e.": "Health, Physical & Creative Arts",
  "h.p.": "Health, Physical & Creative Arts",
  "healtha and phy. and creative": "Health, Physical & Creative Arts",
  "health and phy. and creative": "Health, Physical & Creative Arts",
  "health and physical and creative": "Health, Physical & Creative Arts",
  "health, physical and creative arts": "Health, Physical & Creative Arts",
  "health, phys & creative": "Health, Physical & Creative Arts",
  "health phys & creative": "Health, Physical & Creative Arts",
  "health, phys. & creative": "Health, Physical & Creative Arts",
  "health phys. & creative": "Health, Physical & Creative Arts",
  "health, phys and creative": "Health, Physical & Creative Arts",
  "health phys and creative": "Health, Physical & Creative Arts",
  "health, phys. and creative": "Health, Physical & Creative Arts",
  "health phys. and creative": "Health, Physical & Creative Arts",
  "health, physical education": "Health, Physical & Creative Arts",
  "health physical education": "Health, Physical & Creative Arts",
  "health and physical": "Health, Physical & Creative Arts",
  "health & physical education": "Health, Physical & Creative Arts",
  "health & physical education & creative": "Health, Physical & Creative Arts",
  "health and physical education & creative": "Health, Physical & Creative Arts",
  "health, physical and creative": "Health, Physical & Creative Arts",
  "health physical and creative arts": "Health, Physical & Creative Arts",

  // Local Subject
  lc: "Local Subject",
  "local subject": "Local Subject",
  "local curriculum": "Local Subject",
  "local curriculum (lc)": "Local Subject",
  "local subjects": "Local Subject",
  "local curricula": "Local Subject",
  "local subject/curriculum": "Local Subject",
  "local subject (lc)": "Local Subject",
  "localsubject": "Local Subject",
  "स्थानीय विषय": "Local Subject",

  // Optional Accountancy
  account: "Optional Accountancy",
  accounts: "Optional Accountancy",
  accountancy: "Optional Accountancy",
  optionalaccountancy: "Optional Accountancy",
  optionalaccount: "Optional Accountancy",
  "optional accountancy": "Optional Accountancy",
  "optional account": "Optional Accountancy",
  acc: "Optional Accountancy",
  acct: "Optional Accountancy",
  "opt. accountancy": "Optional Accountancy",
  "opt. account": "Optional Accountancy",
  "opt.account": "Optional Accountancy",
  "opt.accountancy": "Optional Accountancy",
  "o. account": "Optional Accountancy",
  "o. accountancy": "Optional Accountancy",
  "o.account": "Optional Accountancy",
  "o.accountancy": "Optional Accountancy",
  "opt account": "Optional Accountancy",
  "opt accountancy": "Optional Accountancy",
  "o account": "Optional Accountancy",
  "o accountancy": "Optional Accountancy",

  // Economics
  eco: "Economics",
  economics: "Economics",
  "opt. economics": "Economics",
  "optional economics": "Economics",

  // GK
  gk: "GK",
  "g.k.": "GK",
  "general knowledge": "GK",
  "g. k.": "GK",
  "g.k": "GK",

  // Other subjects
  grammar: "Grammar",
  "english grammar": "Grammar",
  moral: "Moral",
  "moral education": "Moral",
  "moral science": "Moral",
  byakaran: "Byakaran",
  "nepali byakaran": "Byakaran",
  physics: "Physics",
  phy: "Physics",
  chemistry: "Chemistry",
  che: "Chemistry",
  biology: "Biology",
  bio: "Biology",
  geography: "Geography",
  geo: "Geography",
  history: "History",
  his: "History",
  environment: "Environment",
  evs: "Environment",
  art: "Art",
  music: "Music",
  
  // Preschool & Kindergarten subjects
  drawing: "Drawing",
  "art & craft": "Drawing",
  "art and craft": "Drawing",
  "creative drawing": "Drawing",
  rhymes: "Rhymes",
  "nepali rhymes": "Rhymes",
  "english rhymes": "Rhymes",
  conversation: "Conversation",
  "english conversation": "Conversation",
  handwriting: "Handwriting",
  "english handwriting": "Handwriting",
  "nepali handwriting": "Handwriting",
  writing: "Handwriting",
  dictation: "Dictation",
  "english dictation": "Dictation",
  "nepali dictation": "Dictation",
  spelling: "Dictation",
  workbook: "Workbook",
  "english workbook": "Workbook",
  "math workbook": "Workbook",
  "nepali workbook": "Workbook",
  // Pre-Primary "Skills" subjects — must keep canonical form with "Skills"
  // so CDC_PRESETS["PrePrimary"] matching works correctly.
  // Do NOT collapse these to "Nepali"/"English"/"Mathematics" — those are Grade 9-12 names.
  "nepali skill": "Nepali Skills",
  "nepali skills": "Nepali Skills",
  "english skill": "English Skills",
  "english skills": "English Skills",
  "mathematics skill": "Mathematics Skills",
  "mathematics skills": "Mathematics Skills",
  "math skill": "Mathematics Skills",
  "math skills": "Mathematics Skills",
  "maths skill": "Mathematics Skills",
  "maths skills": "Mathematics Skills",
  "nepali oral": "Nepali Oral",
  "english oral": "English Oral",
  "mathematics oral": "Maths Oral",
  "math oral": "Maths Oral",
  "maths oral": "Maths Oral",
  // Pre-Primary social subject — "Social & Creative" (CDC name) NOT "Social Studies"
  "social & creative": "Social & Creative",
  "social and creative": "Social & Creative",
  "social creative": "Social & Creative",
  "hygiene": "Hygiene",
  // Rhymes — canonical form with 's' to match CDC_PRESETS["PrePrimary"]
  "rhyme": "Rhymes",
  "rhymes": "Rhymes"
};
Object.freeze(SUBJECT_ALIASES);
window.SUBJECT_ALIASES = SUBJECT_ALIASES;

export function filterSubjectsByClass(subjects, className, skipTeacherFilter = false) {
    if (!subjects || !Array.isArray(subjects)) return [];
    let filtered = [...subjects].filter(s => s && (typeof s === 'string' ? s : (s.subject || s.name || String(s))).trim() !== "");
    
    const role = window.currentUserProfile ? window.currentUserProfile.role : "";
    const isTeacher = role === "teacher" && !skipTeacherFilter;
    
    if (isTeacher) {
        filtered = filtered.filter(sub => {
            const ls = (typeof sub === 'string' ? sub : (sub.subject || sub.name || String(sub))).toLowerCase().trim();
            if (ls.includes("grammar") || ls.includes("byakaran") || ls.includes("workbook")) {
                return false;
            }
            if (className) {
                const cLevel = className.match(/\d+/)?.[0];
                if (cLevel) {
                    const gradeNum = parseInt(cLevel, 10);
                    if (gradeNum >= 1 && gradeNum <= 3) {
                        if (ls.includes("health") || ls.includes("physical") || ls.includes("creative") || ls.includes("hpe") || ls.includes("hpca") || ls.includes("art")) {
                            return false;
                        }
                    }
                }
            }
            return true;
        });
    }

    if (!className) return filtered;
    
    const isPreSchool = ["PG", "Nursery", "LKG", "UKG"].includes(className);
    if (isPreSchool) {
        const allowedPreSchool = ["english", "nepali", "mathematics", "math", "maths", "english oral", "nepali oral", "mathematics oral", "maths oral", "math oral", "rhyme", "rhymes", "drawing", "conversation", "handwriting", "dictation", "workbook", "english workbook", "nepali workbook", "math workbook", "hygiene", "english skills", "nepali skills", "mathematics skills", "maths skills", "math skills", "english skill", "nepali skill", "mathematics skill", "maths skill", "math skill", "social studies", "social", "social & creative", "social and creative", "social creative", "science", "science & technology", "science and technology", "our surroundings", "hamro serofero", "mero serofero", "environment", "evs", "gk", "g.k.", "g.k", "general knowledge", "general knowledge (oral)", "general knowledge oral"];
        return filtered.filter(sub => {
            const ls = (typeof sub === 'string' ? sub : (sub.subject || sub.name || String(sub))).toLowerCase().trim();
            return allowedPreSchool.includes(ls);
        });
    }

    const cLevel = className.match(/\d+/)?.[0];
    if (cLevel) {
        const gradeNum = parseInt(cLevel, 10);
        return filtered.filter(sub => {
            const ls = (typeof sub === 'string' ? sub : (sub.subject || sub.name || String(sub))).toLowerCase().trim();
            // Exclude high school subjects for Grade 1-5
            if (gradeNum <= 5) {
                if (ls.includes("optional") || ls.includes("opt.") || ls.includes("opt ") || ls.includes("account") || ls.includes("eco") || ls.includes("opt math") || ls.includes("population")) return false;
            }
            // Exclude high school subjects for Grade 6-8
            if (gradeNum >= 6 && gradeNum <= 8) {
                if (ls.includes("account") || ls.includes("eco")) return false;
            }
            // Exclude primary subjects for Grade 9-10
            if (gradeNum >= 9) {
                if (ls.includes("hamro") || ls.includes("mero") || ls.includes("drawing") || ls.includes("art") || ls.includes("rhymes") || ls.includes("hygiene") || ls.includes("conversation") || ls.includes("handwriting") || ls.includes("dictation")) return false;
            }
            return true;
        });
    }
    
    return filtered;
}
window.filterSubjectsByClass = filterSubjectsByClass;

export const STANDARD_SUBJECT_ORDER = [
    "Nepali",
    "Nepali Skills",
    "English",
    "English Skills",
    "Mathematics",
    "Mathematics Skills",
    "Science & Technology",
    "Science",
    "Social Studies",
    "Social",
    "Social & Creative",
    "Mero Serofero",
    "Hamro Serofero",
    "Health, Physical & Creative Arts",
    "Health, Phys & Creative",
    "Health",
    "HP",
    "HPE",
    "Local Subject",
    "Optional Mathematics",
    "Opt. Mathematics",
    "Optional Accountancy",
    "Optional Account",
    "English Oral",
    "Nepali Oral",
    "Maths Oral",
    "Oral",
    "Moral",
    "Moral Education",
    "Computer Science",
    "Computer",
    "GK",
    "G.K.",
    "General Knowledge",
    "Drawing",
    "Art & Craft",
    "Hygiene",
    "Rhyme",
    "Conversation",
    "Handwriting",
    "Dictation"
];

export function getSubjectOrderScore(rawName) {
    if (!rawName) return 999;
    const s = String(rawName).toLowerCase().trim();
    const norm = (window.normalizeSubjectName ? window.normalizeSubjectName(rawName) : rawName).toLowerCase().trim();

    // 1. Nepali / Nepali Skills (excluding Oral)
    if (s.includes("nepali") && s.includes("oral")) return 77;
    if (s === "nepali" || s === "नेपाली" || norm === "nepali" || s.includes("nepali skills") || s.includes("nepali") || s.includes("byakaran")) return 10;

    // 2. English / English Skills (excluding Oral)
    if (s.includes("english") && s.includes("oral")) return 76;
    if (s === "english" || norm === "english" || s.includes("english skills") || s.includes("english") || s.includes("grammar")) return 20;

    // 3. Mathematics / Mathematics Skills / C. Math (excluding Oral and Opt)
    if ((s.includes("math") || s.includes("mathematics")) && s.includes("oral")) return 78;
    if (s.includes("opt math") || s.includes("optional math") || s.includes("o.math") || s.includes("opt. math") || norm === "optional mathematics") return 75;
    if (s === "mathematics" || s === "math" || s === "maths" || s === "c.math" || s === "compulsory math" || s === "गणित" || norm === "mathematics" || s.includes("mathematics skills") || s.includes("math")) return 30;

    // 4. Science & Technology / Science
    if (s === "science" || s === "science & technology" || s === "science and technology" || s.includes("science & tech") || s.includes("विज्ञान") || norm === "science & technology" || s.includes("science")) return 40;

    // 5. Social Studies / Mero Serofero / Hamro Serofero / Social & Creative / Social
    if (s === "social studies" || s === "social" || s === "mero serofero" || s === "hamro serofero" || s.includes("serofero") || s.includes("सामाजिक") || s.includes("social & creative") || s.includes("our surroundings") || norm === "social studies" || s.includes("social")) return 50;

    // 6. HP / Health, Physical & Creative Arts
    if (s.includes("health") || s.includes("physical") || s.includes("hpca") || s.includes("hpe") || s === "hp" || s.includes("creative art") || norm === "health, physical & creative arts") return 60;

    // 7. Local Subject
    if (s.includes("local") || s === "lc" || s === "loc" || s.includes("मातृभाषा") || s.includes("tamang") || s.includes("newari") || norm === "local subject") return 70;

    // 8. Optional Subjects (Optional Mathematics, Optional Account)
    if (s.includes("opt math") || s.includes("optional math") || s.includes("o.math") || s.includes("opt. math") || norm === "optional mathematics") return 75;
    if (s.includes("account") || s.includes("opa") || norm === "optional accountancy") return 75.5;

    // 9. Pre-Primary Orals (English Oral, Nepali Oral, Maths Oral)
    if (s.includes("english") && s.includes("oral")) return 76;
    if (s.includes("nepali") && s.includes("oral")) return 77;
    if ((s.includes("math") || s.includes("mathematics")) && s.includes("oral")) return 78;
    if (s.includes("oral") || s.includes("conversation")) return 79;

    // 10. Moral / Sanskar
    if (s.includes("moral") || s === "mor" || s.includes("human value") || s.includes("sanskar")) return 80;

    // 11. Computer / Computer Science
    if (s.includes("computer") || s === "comp" || s === "com" || norm === "computer science") return 90;

    // 12. GK / General Knowledge
    if (s.includes("gk") || s.includes("g.k") || s.includes("general knowledge")) return 100;

    // 13. Drawing / Art & Craft / Painting
    if (s.includes("drawing") || s === "dra" || s.includes("art") || s.includes("craft") || s.includes("painting")) return 110;

    // 14. Hygiene / Health Care
    if (s.includes("hygiene") || s.includes("cleanliness")) return 120;

    // 15. Rhyme / Song / Music
    if (s.includes("rhyme") || s.includes("song") || s.includes("music")) return 130;

    // 16. Handwriting / Writing / Dictation / Spelling
    if (s.includes("handwriting") || s.includes("writing")) return 140;
    if (s.includes("dictation") || s.includes("spelling")) return 150;

    return 500;
}
window.getSubjectOrderScore = getSubjectOrderScore;

export function sortSubjectsByStandardOrder(subjects, className = '') {
    if (!subjects || !Array.isArray(subjects)) return [];
    
    let presetList = [];
    let cleanCls = String(className || '').trim();
    if (cleanCls.toLowerCase().startsWith('class ')) cleanCls = cleanCls.substring(6).trim();
    if (cleanCls.toLowerCase().startsWith('grade ')) cleanCls = cleanCls.substring(6).trim();
    
    const presetGroup = getCDCPresetGroup(cleanCls);
    presetList = (presetGroup && CDC_PRESETS[presetGroup]) || [];

    return [...subjects].sort((a, b) => {
        const getSubjectName = (item) => {
            if (typeof item === 'string') return item;
            if (item && typeof item === 'object' && item.subject) return item.subject;
            if (item && typeof item === 'object' && item.name) return item.name;
            return String(item);
        };

        const nameA = getSubjectName(a);
        const nameB = getSubjectName(b);
        
        if (presetList && presetList.length > 0) {
            const idxA = presetList.findIndex(p => normalizeSubjectName(p.name, className) === normalizeSubjectName(nameA, className));
            const idxB = presetList.findIndex(p => normalizeSubjectName(p.name, className) === normalizeSubjectName(nameB, className));
            const finalIdxA = idxA !== -1 ? idxA : 999;
            const finalIdxB = idxB !== -1 ? idxB : 999;
            if (finalIdxA !== finalIdxB) return finalIdxA - finalIdxB;
        }

        const scoreA = getSubjectOrderScore(nameA);
        const scoreB = getSubjectOrderScore(nameB);
        
        if (scoreA !== scoreB) {
            return scoreA - scoreB;
        }
        return nameA.localeCompare(nameB);
    });
}
window.sortSubjectsByStandardOrder = sortSubjectsByStandardOrder;

export function getGradeFromPercentage(percentage) {
  const p = parseFloat(percentage) || 0;
  if(p >= 90) return { grade: 'A+', point: 4.0, remark: 'Outstanding' };
  if(p >= 80) return { grade: 'A', point: 3.6, remark: 'Excellent' };
  if(p >= 70) return { grade: 'B+', point: 3.2, remark: 'Very Good' };
  if(p >= 60) return { grade: 'B', point: 2.8, remark: 'Good' };
  if(p >= 50) return { grade: 'C+', point: 2.4, remark: 'Satisfactory' };
  if(p >= 40) return { grade: 'C', point: 2.0, remark: 'Acceptable' };
  if(p >= 35) return { grade: 'D', point: 1.6, remark: 'Basic' };
  return { grade: 'NG', point: 0.0, remark: 'Not Graded' };
}
window.getGradeFromPercentage = getGradeFromPercentage;

export function getGradeFromPoint(point) {
  const pt = parseFloat(point) || 0;
  if(pt >= 4.0) return { grade: 'A+', point: 4.0, remark: 'Outstanding' };
  if(pt >= 3.6) return { grade: 'A', point: 3.6, remark: 'Excellent' };
  if(pt >= 3.2) return { grade: 'B+', point: 3.2, remark: 'Very Good' };
  if(pt >= 2.8) return { grade: 'B', point: 2.8, remark: 'Good' };
  if(pt >= 2.4) return { grade: 'C+', point: 2.4, remark: 'Satisfactory' };
  if(pt >= 2.0) return { grade: 'C', point: 2.0, remark: 'Acceptable' };
  if(pt >= 1.6) return { grade: 'D', point: 1.6, remark: 'Basic' }; 
  return { grade: 'NG', point: 0.0, remark: 'Not Graded' };
}
window.getGradeFromPoint = getGradeFromPoint;

export function normalizeSubjectName(v112, className = '') {
  if (!v112) {
    return "";
  }
  const v113 = String(v112).trim().toLowerCase();
  let cleanCls = String(className || '').trim().replace(/^(?:grade|class)\s*/i, '').toLowerCase();

  // Pre-Primary class-specific normalization
  if (['pg', 'nursery', 'lkg', 'ukg'].includes(cleanCls)) {
    if (v113 === 'nepali' || v113 === 'nep') return 'Nepali Skills';
    if (v113 === 'english' || v113 === 'eng') return 'English Skills';
    if (v113 === 'math' || v113 === 'maths' || v113 === 'mathematics' || v113 === 'c.math') return 'Mathematics Skills';
    if (v113 === 'social' || v113 === 'social studies' || v113 === 'social & creative' || v113 === 'social and creative') return 'Social & Creative';
    if (v113 === 'rhyme' || v113 === 'rhymes') return 'Rhymes';
    if (['lkg', 'ukg'].includes(cleanCls) && (v113 === 'science' || v113 === 'sci' || v113 === 'science & technology' || v113 === 'science and technology' || v113 === 'science & tech')) return 'Science';
    if (v113 === 'gk' || v113 === 'g.k' || v113 === 'g.k.' || v113 === 'general knowledge' || v113 === 'general knowledge (oral)' || v113 === 'general knowledge oral') return 'General Knowledge (Oral)';
  }

  // Grade 1-3 class-specific normalization
  if (['1', '2', '3'].includes(cleanCls)) {
    if (v113 === 'social' || v113 === 'social studies' || v113 === 'hamro serofero' || v113 === 'serofero') return 'Mero Serofero';
  }

  return SUBJECT_ALIASES[v113] || String(v112).trim();
}
window.normalizeSubjectName = normalizeSubjectName;

export function getCloudSubjectName(rawSubject) {
  if (!rawSubject) return "";
  const canonical = normalizeSubjectName(rawSubject);
  const nameMap = { 
    'Mathematics': 'Math', 
    'Science & Technology': 'Science', 
    'Social Studies': 'Social', 
    'Mero Serofero': 'Mero Serofero',
    '\u0939\u093e\u092e\u094d\u0930\u094b \u0938\u0947\u0930\u094b\u092b\u0947\u0930\u094b': 'Mero Serofero', 
    'Computer Science': 'Computer', 
    'GK': 'G.K.', 
    'Health, Physical & Creative Arts': 'Health', 
    'Local Subject': 'LC', 
    'Optional Mathematics': 'Opt Math', 
    'Optional Accountancy': 'Account' 
  };
  return nameMap[canonical] || rawSubject;
}
window.getCloudSubjectName = getCloudSubjectName;

export function getTermAliases(term) {
  if (!term) return ["First Mid Term", "First Term"];
  const t = String(term).trim();
  const aliases = [t];
  const tLower = t.toLowerCase().replace(/[\s\-_]/g, '');
  if (tLower.includes('firstmid') || tLower.includes('1stmid')) {
    aliases.push("First Mid Term", "First Mid-Term", "1st Mid Term", "1st Mid-Term", "First Mid Term Exam", "1st Mid Term Exam", "1st Mid-Term Exam");
  } else if (tLower.includes('secondmid') || tLower.includes('2ndmid')) {
    aliases.push("Second Mid Term", "Second Mid-Term", "2nd Mid Term", "2nd Mid-Term", "Second Mid Term Exam", "2nd Mid Term Exam", "2nd Mid-Term Exam");
  } else if (tLower.includes('thirdmid') || tLower.includes('3rdmid')) {
    aliases.push("Third Mid Term", "Third Mid-Term", "3rd Mid Term", "3rd Mid-Term", "Third Mid Term Exam", "3rd Mid Term Exam", "3rd Mid-Term Exam");
  } else if (tLower === 'firstterm' || tLower === '1stterm') {
    aliases.push("First Term", "1st Term", "First Term Exam", "1st Term Exam");
  } else if (tLower === 'secondterm' || tLower === '2ndterm') {
    aliases.push("Second Term", "2nd Term", "Second Term Exam", "2nd Term Exam");
  } else if (tLower === 'finalterm' || tLower === 'thirdterm' || tLower === '3rdterm') {
    aliases.push("Final Term", "Final Term Exam", "Third Term", "3rd Term", "Third Term Exam");
  }
  return [...new Set(aliases)];
}
window.getTermAliases = getTermAliases;

export function isTermMatch(termA, termB) {
  if (!termA || !termB) return false;
  const a = String(termA).toLowerCase().replace(/[\s\-_]/g, '');
  const b = String(termB).toLowerCase().replace(/[\s\-_]/g, '');
  if (a === b) return true;
  
  // Mid terms
  const isAFirstMid = a.includes('firstmid') || a.includes('1stmid') || a === 'mid1' || a === 'firstmidterm';
  const isBFirstMid = b.includes('firstmid') || b.includes('1stmid') || b === 'mid1' || b === 'firstmidterm';
  if (isAFirstMid && isBFirstMid) return true;
  
  const isASecondMid = a.includes('secondmid') || a.includes('2ndmid') || a === 'mid2' || a === 'secondmidterm';
  const isBSecondMid = b.includes('secondmid') || b.includes('2ndmid') || b === 'mid2' || b === 'secondmidterm';
  if (isASecondMid && isBSecondMid) return true;

  const isAThirdMid = a.includes('thirdmid') || a.includes('3rdmid') || a === 'mid3' || a === 'thirdmidterm';
  const isBThirdMid = b.includes('thirdmid') || b.includes('3rdmid') || b === 'mid3' || b === 'thirdmidterm';
  if (isAThirdMid && isBThirdMid) return true;

  // Terminal exams
  const isAFirstTerm = !isAFirstMid && (a.includes('firstterm') || a.includes('1stterm') || a.includes('firstterminal') || a.includes('1stterminal') || a === 'term1' || a === 'first' || a === '1');
  const isBFirstTerm = !isBFirstMid && (b.includes('firstterm') || b.includes('1stterm') || b.includes('firstterminal') || b.includes('1stterminal') || b === 'term1' || b === 'first' || b === '1');
  if (isAFirstTerm && isBFirstTerm) return true;

  const isASecondTerm = !isASecondMid && (a.includes('secondterm') || a.includes('2ndterm') || a.includes('secondterminal') || a.includes('2ndterminal') || a === 'term2' || a === 'second' || a === '2');
  const isBSecondTerm = !isBSecondMid && (b.includes('secondterm') || b.includes('2ndterm') || b.includes('secondterminal') || b.includes('2ndterminal') || b === 'term2' || b === 'second' || b === '2');
  if (isASecondTerm && isBSecondTerm) return true;

  const isAFinalTerm = !isAThirdMid && (a.includes('finalterm') || a.includes('thirdterm') || a.includes('3rdterm') || a.includes('finalterminal') || a.includes('thirdterminal') || a.includes('3rdterminal') || a === 'term3' || a === 'third' || a === '3' || a === 'annual');
  const isBFinalTerm = !isBThirdMid && (b.includes('finalterm') || b.includes('thirdterm') || b.includes('3rdterm') || b.includes('finalterminal') || b.includes('thirdterminal') || b.includes('3rdterminal') || b === 'term3' || b === 'third' || b === '3' || b === 'annual');
  if (isAFinalTerm && isBFinalTerm) return true;

  return false;
}
window.isTermMatch = isTermMatch;

export async function getEduScoreTermIssueDate(termName, marksList = []) {
  if (!termName) return window.getLocalToday ? window.getLocalToday() : new Date().toISOString().split('T')[0];

  // 1. Check marks metadata row from Supabase
  if (Array.isArray(marksList) && marksList.length > 0) {
    const metaRow = marksList.find(m => {
      if (!m || !m.subject) return false;
      const tMatch = isTermMatch(m.term, termName);
      if (!tMatch) return false;
      const s = String(m.subject);
      return s.startsWith('META_ISSUE_DATE_') || s.startsWith('ISSUE_DATE_') || s.startsWith('TERM_ISSUE_DATE_');
    });
    if (metaRow) {
      const s = String(metaRow.subject);
      let dateVal = '';
      if (s.startsWith('META_ISSUE_DATE_')) dateVal = s.substring('META_ISSUE_DATE_'.length);
      else if (s.startsWith('ISSUE_DATE_')) dateVal = s.substring('ISSUE_DATE_'.length);
      else if (s.startsWith('TERM_ISSUE_DATE_')) dateVal = s.substring('TERM_ISSUE_DATE_'.length);
      if (dateVal && dateVal.trim()) {
        try {
          return decodeURIComponent(dateVal.trim());
        } catch (_) {
          return dateVal.trim();
        }
      }
    }
  }

  // 2. Check localStorage for cached EduScore term dates
  try {
    if (typeof localStorage !== 'undefined') {
      const rawStored = localStorage.getItem('eduscore_term_dates');
      if (rawStored) {
        const storedMap = JSON.parse(rawStored);
        if (storedMap && typeof storedMap === 'object') {
          for (const [key, val] of Object.entries(storedMap)) {
            if (isTermMatch(key, termName)) {
              const d = typeof val === 'string' ? val : (val.publishDate || val.examDate || val.date);
              if (d && String(d).trim()) return String(d).trim();
            }
          }
        }
      }
    }
  } catch (_) {}

  // 3. Check IndexedDB if accessible in current environment
  try {
    if (typeof indexedDB !== 'undefined') {
      const dbNames = ['SchoolManagementDB', 'SchoolManagementDB_2083', 'SchoolManagementDB_2082', 'EduScoreDB'];
      for (const name of dbNames) {
        const examDate = await new Promise((resolve) => {
          try {
            const req = indexedDB.open(name);
            req.onerror = () => resolve(null);
            req.onsuccess = (e) => {
              const db = e.target.result;
              if (!db.objectStoreNames.contains('exams')) {
                db.close();
                return resolve(null);
              }
              const tx = db.transaction('exams', 'readonly');
              const store = tx.objectStore('exams');
              const allReq = store.getAll();
              allReq.onsuccess = () => {
                const exams = allReq.result || [];
                db.close();
                const matched = exams.find(ex => isTermMatch(ex.name || ex.id, termName));
                if (matched && (matched.publishDate || matched.examDate)) {
                  resolve(matched.publishDate || matched.examDate);
                } else {
                  resolve(null);
                }
              };
              allReq.onerror = () => { db.close(); resolve(null); };
            };
          } catch (_) {
            resolve(null);
          }
        });
        if (examDate && String(examDate).trim()) {
          try {
            const cur = JSON.parse(localStorage.getItem('eduscore_term_dates') || '{}');
            cur[termName] = examDate;
            localStorage.setItem('eduscore_term_dates', JSON.stringify(cur));
          } catch (_) {}
          return String(examDate).trim();
        }
      }
    }
  } catch (_) {}

  // 4. Check defined standard EduScore term dates
  if (typeof EDUSCORE_DEFAULT_TERM_DATES === 'object') {
    for (const [key, conf] of Object.entries(EDUSCORE_DEFAULT_TERM_DATES)) {
      if (isTermMatch(key, termName)) {
        return conf.publishDate || conf.examDate;
      }
    }
  }

  // 5. Fallback to current local date
  return window.getLocalToday ? window.getLocalToday() : new Date().toISOString().split('T')[0];
}
window.getEduScoreTermIssueDate = getEduScoreTermIssueDate;


// ============================================================
// CDC PRESETS - mirrors EduScore Pro CDC_PRESETS exactly
// Credit hours and full marks per class group per subject
// ============================================================
export const CDC_PRESETS = {
  "Nursery": [
    { name: "Nepali Skills", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "English Skills", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Mathematics Skills", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Social & Creative", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "English Oral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Nepali Oral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Maths Oral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Rhymes", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Drawing", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Hygiene", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 }
  ],
  "LKG-UKG": [
    { name: "Nepali Skills", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "English Skills", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Mathematics Skills", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Science", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Social & Creative", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "English Oral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Nepali Oral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Maths Oral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Rhymes", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Drawing", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Hygiene", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 }
  ],
  "PrePrimary": [
    { name: "Nepali Skills", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "English Skills", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Mathematics Skills", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Science", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Social & Creative", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "English Oral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Nepali Oral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Maths Oral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Rhymes", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Drawing", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Hygiene", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 }
  ],
  "Grade1": [
    { name: "Nepali", thFM: 100, prFM: 0, thCH: 5.0, prCH: 0.0 },
    { name: "English", thFM: 100, prFM: 0, thCH: 5.0, prCH: 0.0 },
    { name: "Mathematics", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Science & Technology", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Mero Serofero", thFM: 100, prFM: 0, thCH: 8.0, prCH: 0.0 },
    { name: "Local Subject", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Drawing", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Rhymes", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 }
  ],
  "Grade2-3": [
    { name: "Nepali", thFM: 75, prFM: 25, thCH: 3.75, prCH: 1.25 },
    { name: "English", thFM: 75, prFM: 25, thCH: 3.75, prCH: 1.25 },
    { name: "Mathematics", thFM: 100, prFM: 0, thCH: 4.0, prCH: 0.0 },
    { name: "Science & Technology", thFM: 75, prFM: 25, thCH: 3.0, prCH: 1.0 },
    { name: "Mero Serofero", thFM: 75, prFM: 25, thCH: 6.0, prCH: 2.0 },
    { name: "Local Subject", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Moral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Computer Science", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "GK", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Drawing", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 }
  ],
  "Grade4-5": [
    { name: "Nepali", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "English", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Mathematics", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Science & Technology", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Social Studies", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Health, Phys & Creative", thFM: 50, prFM: 50, thCH: 1.5, prCH: 1.5 },
    { name: "Local Subject", thFM: 50, prFM: 50, thCH: 2.0, prCH: 2.0 },
    { name: "Moral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Computer Science", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "GK", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Drawing", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 }
  ],
  "Grade6": [
    { name: "Nepali", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "English", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Mathematics", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Science & Technology", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Social Studies", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Health, Phys & Creative", thFM: 50, prFM: 50, thCH: 1.5, prCH: 1.5 },
    { name: "Local Subject", thFM: 50, prFM: 50, thCH: 2.0, prCH: 2.0 },
    { name: "Moral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Computer Science", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "GK", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 }
  ],
  "Grade7": [
    { name: "Nepali", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "English", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Mathematics", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Science & Technology", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Social Studies", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Health, Phys & Creative", thFM: 50, prFM: 50, thCH: 1.5, prCH: 1.5 },
    { name: "Local Subject", thFM: 50, prFM: 50, thCH: 2.0, prCH: 2.0 },
    { name: "Optional Mathematics", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Moral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Computer Science", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "GK", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 }
  ],
  "Grade8": [
    { name: "Nepali", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "English", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Mathematics", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Science & Technology", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Social Studies", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Health, Phys & Creative", thFM: 50, prFM: 50, thCH: 1.5, prCH: 1.5 },
    { name: "Local Subject", thFM: 50, prFM: 50, thCH: 2.0, prCH: 2.0 },
    { name: "Optional Mathematics", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 }
  ],
  "Grade4-8": [
    { name: "Nepali", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "English", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Mathematics", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Science & Technology", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Social Studies", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Health, Phys & Creative", thFM: 50, prFM: 50, thCH: 1.5, prCH: 1.5 },
    { name: "Local Subject", thFM: 50, prFM: 50, thCH: 2.0, prCH: 2.0 },
    { name: "Moral", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Computer Science", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "GK", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 },
    { name: "Optional Mathematics", thFM: 50, prFM: 50, thCH: 2.5, prCH: 2.5 },
    { name: "Drawing", thFM: 50, prFM: 0, thCH: 2.0, prCH: 0.0 }
  ],
  "Grade9-12": [
    { name: "Nepali", thFM: 75, prFM: 25, thCH: 3.75, prCH: 1.25 },
    { name: "English", thFM: 75, prFM: 25, thCH: 3.75, prCH: 1.25 },
    { name: "Mathematics", thFM: 75, prFM: 25, thCH: 3.75, prCH: 1.25 },
    { name: "Science & Technology", thFM: 75, prFM: 25, thCH: 3.75, prCH: 1.25 },
    { name: "Social Studies", thFM: 75, prFM: 25, thCH: 3.0, prCH: 1.0 },
    { name: "Optional Mathematics", thFM: 75, prFM: 25, thCH: 3.0, prCH: 1.0 },
    { name: "Computer Science", thFM: 50, prFM: 50, thCH: 2.0, prCH: 2.0 },
    { name: "Optional Accountancy", thFM: 75, prFM: 25, thCH: 3.0, prCH: 1.0 },
    { name: "Economics", thFM: 75, prFM: 25, thCH: 3.0, prCH: 1.0 }
  ]
};

// Permanently lock and freeze the CDC blueprint objects
Object.values(CDC_PRESETS).forEach(group => {
  if (Array.isArray(group)) {
    group.forEach(sub => Object.freeze(sub));
    Object.freeze(group);
  }
});
Object.freeze(CDC_PRESETS);
window.CDC_PRESETS = CDC_PRESETS;

// Grade 4-8 also has these optional subjects depending on school config:
// Local Subject: thFM:50 prFM:50 thCH:2.0 prCH:2.0
// Optional Mathematics (Grade4-8): same as core

/**
 * Get the CDC preset group for a class name string
 */
export function getCDCPresetGroup(className) {
  if (!className) return null;
  const cls = String(className).trim().replace(/^(?:grade|class)\s*/i, '').trim();
  if (['PG', 'Nursery'].includes(cls)) return 'Nursery';
  if (['LKG', 'UKG'].includes(cls)) return 'LKG-UKG';
  if (cls === '1') return 'Grade1';
  if (['2', '3'].includes(cls)) return 'Grade2-3';
  if (['4', '5'].includes(cls)) return 'Grade4-5';
  if (cls === '6') return 'Grade6';
  if (cls === '7') return 'Grade7';
  if (cls === '8') return 'Grade8';
  if (['9', '10', '11', '12'].includes(cls)) return 'Grade9-12';
  return null;
}
window.getCDCPresetGroup = getCDCPresetGroup;

/**
 * Look up a subject's CDC preset entry for a given class.
 * Matches by normalizing subject names against the preset list.
 */
export function getCDCSubjectPreset(subjectName, className) {
  if (!subjectName || !className) return null;
  const group = getCDCPresetGroup(className);
  if (!group) return null;
  const presets = CDC_PRESETS[group] || [];
  const isPrePrimary = ['Nursery', 'LKG-UKG', 'PrePrimary'].includes(group);
  const norm = (s) => String(s).toLowerCase().trim()
    .replace(/&/g, 'and')
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9 ]/g, '');

  const needle = norm(subjectName);
  // Canonical name mapping for cloud subject names to preset names
  const canonicalMap = {
    'math': isPrePrimary ? 'mathematics skills' : 'mathematics',
    'maths': isPrePrimary ? 'mathematics skills' : 'mathematics',
    'english': isPrePrimary ? 'english skills' : 'english',
    'nepali': isPrePrimary ? 'nepali skills' : 'nepali',
    'science': isPrePrimary ? 'science' : 'science and technology',
    'sci': isPrePrimary ? 'science' : 'science and technology',
    'science tech': isPrePrimary ? 'science' : 'science and technology',
    'sci tech': isPrePrimary ? 'science' : 'science and technology',
    'social': isPrePrimary ? 'social and creative' : 'social studies',
    'soc': isPrePrimary ? 'social and creative' : 'social studies',
    'computer': 'computer science',
    'comp': 'computer science',
    'opt math': 'optional mathematics',
    'opt maths': 'optional mathematics',
    'optmath': 'optional mathematics',
    'account': 'optional accountancy',
    'accountancy': 'optional accountancy',
    'optional accountancy': 'optional accountancy',
    'health': 'health phys and creative',
    'hpe': 'health phys and creative',
    'hpca': 'health phys and creative',
    'health phys creative': 'health phys and creative',
    'health physical creative arts': 'health phys and creative',
    'hamro serofero': 'mero serofero',
    'serofero': 'mero serofero',
    'sero fero': 'mero serofero',
    'lc': 'local subject',
    'local': 'local subject',
    'lok': 'local subject',
    'nepali skills': 'nepali skills',
    'english skills': 'english skills',
    'mathematics skills': 'mathematics skills',
    'social and creative': 'social and creative',
    'social creative': 'social and creative',
    'english oral': 'english oral',
    'nepali oral': 'nepali oral',
    'maths oral': 'maths oral',
    'math oral': 'maths oral',
    'gk': isPrePrimary ? 'general knowledge oral' : 'gk',
    'g.k': isPrePrimary ? 'general knowledge oral' : 'gk',
    'general knowledge': isPrePrimary ? 'general knowledge oral' : 'gk',
    'general knowledge oral': 'general knowledge oral',
    'drawing': 'drawing',
    'dra': 'drawing',
    'moral': 'moral',
    'mor': 'moral',
    'rhyme': 'rhymes',
    'rhymes': 'rhymes',
    'hygiene': 'hygiene'
  };

  const mappedNeedle = canonicalMap[needle] || needle;

  // Pass 1: Exact match against mapped or original needle
  for (const p of presets) {
    const pNorm = norm(p.name);
    if (pNorm === mappedNeedle || pNorm === needle) return p;
  }

  // Fallback for Grade 1-3 Social Studies / Social -> Mero Serofero
  if ((group === 'Grade1' || group === 'Grade2-3') && (needle === 'social studies' || needle === 'social' || mappedNeedle === 'social studies')) {
    const mero = presets.find(p => norm(p.name) === 'mero serofero');
    if (mero) return mero;
  }

  // Pass 2: Partial match sorted by name length descending (e.g. 'optional mathematics' before 'mathematics')
  const sortedPresets = [...presets].sort((a, b) => b.name.length - a.name.length);
  for (const p of sortedPresets) {
    const pNorm = norm(p.name);
    if (pNorm.includes(mappedNeedle) || mappedNeedle.includes(pNorm)) return p;
    if (pNorm.includes(needle) || needle.includes(pNorm)) return p;
  }
  return null;
}
window.getCDCSubjectPreset = getCDCSubjectPreset;

/**
 * Get full marks for a subject for a terminal exam (theory + practical).
 * Uses CDC_PRESETS if available, falls back to sensible defaults.
 */
export function getSubjectFullMarks(subjectObj, className, markEntry) {
  // subjectObj may be a plain string (legacy) or an object with thFull/prFull/thCreditHour etc.
  const subjectName = (typeof subjectObj === 'string') ? subjectObj : (subjectObj?.name || subjectObj?.subject || '');

  let result;

  // Priority 1: If markEntry has explicit th_full/pr_full columns (from marks table)
  if (markEntry && markEntry.th_full != null && !isNaN(parseFloat(markEntry.th_full))) {
    result = {
      thFull: parseFloat(markEntry.th_full) || 0,
      prFull: parseFloat(markEntry.pr_full) || 0
    };
  }
  // Priority 2: If subjectObj has thFull/prFull (from Supabase subjects table or EduScore subject)
  else if (subjectObj && typeof subjectObj === 'object' && subjectObj.thFull != null && !isNaN(parseFloat(subjectObj.thFull))) {
    result = {
      thFull: parseFloat(subjectObj.thFull) || 0,
      prFull: parseFloat(subjectObj.prFull) || 0
    };
  }
  // Priority 3: CDC Presets lookup by class
  else {
    let presetFound = false;
    if (className) {
      const preset = getCDCSubjectPreset(subjectName, className);
      if (preset) {
        result = { thFull: preset.thFM, prFull: preset.prFM };
        presetFound = true;
      }
    }
    
    // Fallback: default by subject name heuristic
    if (!presetFound) {
      const ls = String(subjectName).toLowerCase().trim();
      if (ls.includes('drawing') || ls.includes('moral') || ls.includes('gk') || ls.includes('g.k') ||
          ls.includes('rhyme') || ls.includes('hygiene') || ls.includes('oral') || ls.includes('local') || ls === 'lc') {
        result = { thFull: 50, prFull: 0 };
      } else if (ls.includes('health') || ls.includes('hpe') || ls.includes('hpca')) {
        result = { thFull: 50, prFull: 50 };
      } else if (ls.includes('computer')) {
        result = { thFull: 50, prFull: 0 };
      } else {
        result = { thFull: 75, prFull: 25 };
      }
    }
  }

  // FORCE OVERRIDE for Pre-Primary & Grade 1 (no practicals allowed)
  if (className) {
    let cleanCls = String(className || '').trim().replace(/^(?:grade|class)\s*/i, '').trim().toLowerCase();
    if (['pg', 'nursery', 'lkg', 'ukg', '1'].includes(cleanCls)) {
      const ls = String(subjectName).toLowerCase().trim();
      if (ls.includes('drawing') || ls.includes('moral') || ls.includes('gk') || ls.includes('g.k') ||
          ls.includes('rhyme') || ls.includes('rhymes') || ls.includes('hygiene') || ls.includes('oral') || ls.includes('local') || ls === 'lc') {
        result = { thFull: 50, prFull: 0 };
      } else {
        result = { thFull: 100, prFull: 0 };
      }
    }
  }

  return result;
}
window.getSubjectFullMarks = getSubjectFullMarks;

/**
 * Get full marks for a Mid-Term exam.
 * Mid-Term: thFull = 50% of terminal thFull+prFull (or 25 for minor/oral subjects), prFull = 0
 */
export function getMidTermSubjectFullMarks(subjectObj, className, markEntry) {
  const subjectName = (typeof subjectObj === 'string') ? subjectObj : (subjectObj?.name || subjectObj?.subject || '');
  const ls = String(subjectName).toLowerCase().trim();
  const isMinorOrOral = ls.includes('oral') || ls.includes('drawing') || ls.includes('rhyme') || ls.includes('hygiene') || ls.includes('moral') || ls.includes('gk') || ls.includes('g.k');
  if (markEntry && markEntry.th_full != null && !isNaN(parseFloat(markEntry.th_full))) {
    const rawTh = parseFloat(markEntry.th_full);
    const rawPr = parseFloat(markEntry.pr_full) || 0;
    if (rawTh === 50 && rawPr === 0 && isMinorOrOral) {
      return { thFull: 25, prFull: 0 };
    }
    if (rawTh <= 50 && rawPr === 0) {
      return { thFull: rawTh, prFull: 0 };
    }
    return { thFull: Math.round((rawTh + rawPr) * 0.5 * 2) / 2, prFull: 0 };
  }
  if (markEntry) {
    const rawScore = parseFloat(markEntry.theory_marks !== null && markEntry.theory_marks !== undefined ? markEntry.theory_marks : markEntry.value) || 0;
    if (rawScore > 25) {
      return { thFull: 50, prFull: 0 };
    }
  }
  if (isMinorOrOral) {
    return { thFull: 25, prFull: 0 };
  }
  const terminal = getSubjectFullMarks(subjectObj, className, markEntry);
  const totalTerminalFM = terminal.thFull + terminal.prFull;
  const midFM = totalTerminalFM >= 100 ? 50 : Math.round(totalTerminalFM * 0.5 * 2) / 2;
  return { thFull: midFM, prFull: 0 };
}
window.getMidTermSubjectFullMarks = getMidTermSubjectFullMarks;

/**
 * Get Theory Credit Hours for a subject and class.
 */
export function getSubjectTheoryCredit(subjectObj, className, markEntry) {
  let result = 3; // default
  
  // Priority 1: explicit in mark row
  if (markEntry && markEntry.th_credit_hour != null && !isNaN(parseFloat(markEntry.th_credit_hour))) {
    result = parseFloat(markEntry.th_credit_hour);
  }
  // Priority 2: subject object has thCreditHour (EduScore subject)
  else if (subjectObj && typeof subjectObj === 'object' && subjectObj.thCreditHour != null && !isNaN(parseFloat(subjectObj.thCreditHour))) {
    result = parseFloat(subjectObj.thCreditHour);
  }
  // Priority 3: CDC Presets
  else if (className) {
    const subjectName = (typeof subjectObj === 'string') ? subjectObj : (subjectObj?.name || subjectObj?.subject || '');
    const preset = getCDCSubjectPreset(subjectName, className);
    if (preset) result = preset.thCH;
  }
  
  // FORCE OVERRIDE for Pre-Primary & Grade 1 & Grade 2-3 Math
  if (className) {
    let cleanCls = String(className || '').trim().replace(/^(?:grade|class)\s*/i, '').trim().toLowerCase();
    if (['pg', 'nursery', 'lkg', 'ukg', '1'].includes(cleanCls)) {
       let prCredit = 0;
       if (markEntry && markEntry.pr_credit_hour != null && !isNaN(parseFloat(markEntry.pr_credit_hour))) {
         prCredit = parseFloat(markEntry.pr_credit_hour);
       } else if (subjectObj && typeof subjectObj === 'object' && subjectObj.prCreditHour != null && !isNaN(parseFloat(subjectObj.prCreditHour))) {
         prCredit = parseFloat(subjectObj.prCreditHour);
       }
       if (prCredit > 0) result += prCredit;
    }
    const normSub = (typeof subjectObj === 'string' ? subjectObj : (subjectObj?.name || '')).toLowerCase().trim();
    if (['2', '3'].includes(cleanCls) && (normSub === 'mathematics' || normSub === 'math' || normSub === 'maths')) {
      result = 4.0;
    }
    if (['pg', 'nursery', 'lkg', 'ukg'].includes(cleanCls)) {
      if (normSub.includes('oral') || normSub.includes('drawing') || normSub.includes('rhyme') || normSub.includes('hygiene') || normSub.includes('gk') || normSub.includes('moral')) {
        result = 2.0;
      } else if (normSub.includes('skills') || normSub.includes('science') || normSub.includes('creative') || normSub.includes('social') || normSub.includes('math') || normSub.includes('nepali') || normSub.includes('english')) {
        result = 4.0;
      }
    }
  }
  return result;
}
window.getSubjectTheoryCredit = getSubjectTheoryCredit;

/**
 * Get Practical Credit Hours for a subject and class.
 */
export function getSubjectPracticalCredit(subjectObj, className, markEntry) {
  let result = 0; // default - no practical
  
  // Priority 1: explicit in mark row
  if (markEntry && markEntry.pr_credit_hour != null && !isNaN(parseFloat(markEntry.pr_credit_hour))) {
    result = parseFloat(markEntry.pr_credit_hour);
  }
  // Priority 2: subject object has prCreditHour
  else if (subjectObj && typeof subjectObj === 'object' && subjectObj.prCreditHour != null && !isNaN(parseFloat(subjectObj.prCreditHour))) {
    result = parseFloat(subjectObj.prCreditHour);
  }
  // Priority 3: CDC Presets
  else if (className) {
    const subjectName = (typeof subjectObj === 'string') ? subjectObj : (subjectObj?.name || subjectObj?.subject || '');
    const preset = getCDCSubjectPreset(subjectName, className);
    if (preset) result = preset.prCH;
  }
  
  // FORCE OVERRIDE for Pre-Primary & Grade 1
  if (className) {
    let cleanCls = String(className || '').trim().replace(/^(?:grade|class)\s*/i, '').trim().toLowerCase();
    if (['pg', 'nursery', 'lkg', 'ukg', '1'].includes(cleanCls)) {
      result = 0;
    }
  }
  return result;
}
window.getSubjectPracticalCredit = getSubjectPracticalCredit;

/**
 * Checks if an exam is a Mid-Term exam.
 */
export function isMidTermExam(exam) {
  if (!exam) return false;
  if (typeof exam === 'string') return /mid/i.test(exam);
  if (exam.type && /mid/i.test(exam.type)) return true;
  if (exam.name && /mid/i.test(exam.name)) return true;
  if (exam.term && /mid/i.test(exam.term)) return true;
  return false;
}
window.isMidTermExam = isMidTermExam;

/**
 * Calculate final marks for a subject with optional proportional carry-over scaling.
 */
export async function calculateFinalSubjectMarks(studentId, sub, terminalExam, termMarkEntry, config = {}, dbInstance = null) {
  const isMid = isMidTermExam(terminalExam);
  const { preset, sub1Id, sub2Id } = config || {};
  let termTh = 0, termPr = 0;
  if (termMarkEntry) {
    termTh = parseFloat(termMarkEntry.theoryMarks ?? termMarkEntry.theory_marks ?? termMarkEntry.value) || 0;
    termPr = parseFloat(termMarkEntry.practicalMarks ?? termMarkEntry.practical_marks) || 0;
  }

  let carryTh = 0, carryPr = 0;
  let mainWeight = 1.0;

  const studentClass = config.cls || (typeof config.student === 'object' ? config.student.class : '');
  const currFM = isMid ? getMidTermSubjectFullMarks(sub, studentClass, termMarkEntry) : getSubjectFullMarks(sub, studentClass, termMarkEntry);
  const currThFM = currFM.thFull || 0;
  const currPrFM = currFM.prFull || 0;

  async function getScaledSourceMarks(srcExamId, weightPercent) {
    if (!srcExamId || weightPercent <= 0 || !dbInstance) return { th: 0, pr: 0 };
    const srcMarks = await dbInstance.getMarksByStudentAndExam(studentId, srcExamId);
    const srcMark = (srcMarks || []).find(m => (m.subjectId && m.subjectId === sub.id) || (m.subject && sub.name && m.subject.toLowerCase().trim() === sub.name.toLowerCase().trim()));
    if (!srcMark) return { th: 0, pr: 0 };

    const rawSrcTh = parseFloat(srcMark.theoryMarks ?? srcMark.theory_marks ?? srcMark.value) || 0;
    const rawSrcPr = parseFloat(srcMark.practicalMarks ?? srcMark.practical_marks) || 0;

    const srcExam = await dbInstance.get('exams', srcExamId);
    const srcIsMid = isMidTermExam(srcExam);
    const srcFM = srcIsMid ? getMidTermSubjectFullMarks(sub, studentClass, srcMark) : getSubjectFullMarks(sub, studentClass, srcMark);
    const srcThFM = srcFM.thFull || 0;
    const srcPrFM = srcFM.prFull || 0;

    let scaledTh = 0;
    if (srcThFM > 0 && currThFM > 0) {
      scaledTh = (rawSrcTh / srcThFM) * currThFM;
    } else {
      scaledTh = rawSrcTh;
    }

    let scaledPr = 0;
    if (srcPrFM > 0 && currPrFM > 0) {
      scaledPr = (rawSrcPr / srcPrFM) * currPrFM;
    } else if (srcPrFM === 0 && currPrFM > 0 && srcThFM > 0) {
      scaledPr = (rawSrcTh / srcThFM) * currPrFM;
    } else {
      scaledPr = rawSrcPr;
    }

    return {
      th: scaledTh * (weightPercent / 100),
      pr: scaledPr * (weightPercent / 100)
    };
  }

  if (!isMid) {
    if (preset === 'first' || preset === 'second') {
      mainWeight = 0.9;
      if (sub1Id) {
        const s = await getScaledSourceMarks(sub1Id, 10);
        carryTh += s.th;
        carryPr += s.pr;
      }
    } else if (preset === 'annual') {
      mainWeight = 0.8;
      if (sub1Id) {
        const s1 = await getScaledSourceMarks(sub1Id, 10);
        carryTh += s1.th;
        carryPr += s1.pr;
      }
      if (sub2Id) {
        const s2 = await getScaledSourceMarks(sub2Id, 10);
        carryTh += s2.th;
        carryPr += s2.pr;
      }
    } else if (preset === 'custom') {
      if (terminalExam && terminalExam.carryOverSources && terminalExam.carryOverSources.length > 0) {
        let totalCarry = 0;
        for (const src of terminalExam.carryOverSources) {
          const pct = src.percentage || 0;
          totalCarry += pct;
          const s = await getScaledSourceMarks(src.examId, pct);
          carryTh += s.th;
          carryPr += s.pr;
        }
        mainWeight = Math.max(0, 1.0 - (totalCarry / 100));
      } else {
        mainWeight = 1.0;
      }
    } else {
      mainWeight = 1.0;
      carryTh = 0;
      carryPr = 0;
    }
  } else {
    mainWeight = 1.0;
    carryTh = 0;
    carryPr = 0;
  }

  if (isMid || currPrFM === 0) {
    termPr = 0;
    carryPr = 0;
  }

  const finalTh = (termTh * mainWeight) + carryTh;
  const finalPr = (isMid || currPrFM === 0) ? 0 : ((termPr * mainWeight) + carryPr);
  return { finalTh, finalPr };
}
window.calculateFinalSubjectMarks = calculateFinalSubjectMarks;

/**
 * Pure calculation function that evaluates all subjects, grades, credit hours, and GPA for a student.
 */
export function calculateStudentTermResult(student, exam, classSubjects, studentMarks, options = {}) {
  const isMid = isMidTermExam(exam);
  const studentClass = student?.class || student?.class_name || options.cls || '';

  const findMark = (sub) => {
    return (studentMarks || []).find(m => {
      if (!m) return false;
      if (m.subjectId && sub.id && String(m.subjectId) === String(sub.id)) return true;
      const mSub = m.subject || '';
      const sSub = sub.name || sub.subject || '';
      if (!mSub || !sSub) return false;
      const mNorm = normalizeSubjectName(mSub, studentClass).toLowerCase().trim();
      const sNorm = normalizeSubjectName(sSub, studentClass).toLowerCase().trim();
      if (mNorm === sNorm) return true;
      if (window.isCDCSubjectMatch && window.isCDCSubjectMatch(mSub, sSub)) return true;
      return false;
    });
  };

  let hasAnyPractical = false;
  for (const sub of (classSubjects || [])) {
    const markEntry = findMark(sub);
    const fm = isMid ? getMidTermSubjectFullMarks(sub, studentClass, markEntry) : getSubjectFullMarks(sub, studentClass, markEntry);
    if (fm.prFull > 0) hasAnyPractical = true;
  }
  const hidePractical = !hasAnyPractical || isMid;

  let totalGradePoints = 0;
  let totalCreditHours = 0;
  let ngCount = 0;
  let totalMarks = 0;
  const evaluatedSubjects = [];

  for (const sub of (classSubjects || [])) {
    const markEntry = findMark(sub);
    const fm = isMid ? getMidTermSubjectFullMarks(sub, studentClass, markEntry) : getSubjectFullMarks(sub, studentClass, markEntry);
    const thFull = fm.thFull || 0;
    const prFull = isMid ? 0 : (fm.prFull || 0);

    let thCh = getSubjectTheoryCredit(sub, studentClass, markEntry);
    let prCh = getSubjectPracticalCredit(sub, studentClass, markEntry);
    if (isMid || prFull === 0) {
      thCh = thCh + prCh;
      prCh = 0;
    }

    let rawTh = 0;
    let rawPr = 0;
    if (markEntry) {
      if (markEntry.theoryMarks !== undefined && markEntry.theoryMarks !== null) {
        rawTh = parseFloat(markEntry.theoryMarks) || 0;
      } else if (markEntry.theory_marks !== undefined && markEntry.theory_marks !== null) {
        rawTh = parseFloat(markEntry.theory_marks) || 0;
      } else if (markEntry.value !== undefined && markEntry.value !== null) {
        rawTh = parseFloat(markEntry.value) || 0;
      }

      if (!isMid) {
        if (markEntry.practicalMarks !== undefined && markEntry.practicalMarks !== null) {
          rawPr = parseFloat(markEntry.practicalMarks) || 0;
        } else if (markEntry.practical_marks !== undefined && markEntry.practical_marks !== null) {
          rawPr = parseFloat(markEntry.practical_marks) || 0;
        }
      }
    }

    const finalTh = rawTh;
    const finalPr = rawPr;
    totalMarks += (finalTh + finalPr);

    const thPercentage = thFull > 0 ? (finalTh / thFull) * 100 : 0;
    const prPercentage = prFull > 0 ? (finalPr / prFull) * 100 : 0;

    let thPass = thFull > 0 ? thPercentage >= 35 : true;
    let prPass = prFull > 0 ? prPercentage >= 35 : true;

    let thGradeData = getGradeFromPercentage(thPercentage);
    let prGradeData = getGradeFromPercentage(prPercentage);
    if (!thPass) thGradeData = { grade: 'NG', point: 0.0, remark: 'Not Graded' };
    if (!prPass) prGradeData = { grade: 'NG', point: 0.0, remark: 'Not Graded' };
    if (!thPass || (prFull > 0 && !prPass)) ngCount++;

    const totalFull = thFull + prFull;
    const totalScore = finalTh + finalPr;
    const totalPercentage = totalFull > 0 ? (totalScore / totalFull) * 100 : 0;

    let finalGradeData;
    if (!thPass || (prFull > 0 && !prPass)) {
      finalGradeData = { grade: 'NG', point: 0.0, remark: 'Not Graded' };
    } else {
      finalGradeData = getGradeFromPercentage(totalPercentage);
      finalGradeData.remark = getGradeFromPoint(finalGradeData.point).remark;
    }

    const totalCh = thCh + prCh;
    if (totalCh > 0) {
      totalGradePoints += (finalGradeData.point * totalCh);
      totalCreditHours += totalCh;
    }

    evaluatedSubjects.push({
      subject: sub,
      thFull,
      prFull,
      thCh,
      prCh,
      totalCh,
      finalTh,
      finalPr,
      totalScore,
      totalFull,
      thPercentage,
      prPercentage,
      totalPercentage,
      thGradeData,
      prGradeData,
      finalGradeData
    });
  }

  const isNG = ngCount > 3;
  const gpa = isNG ? 'NG' : (totalCreditHours > 0 ? (totalGradePoints / totalCreditHours).toFixed(2) : '0.00');

  return {
    student,
    exam,
    isMid,
    hidePractical,
    evaluatedSubjects,
    totalGradePoints,
    totalCreditHours,
    totalMarks,
    ngCount,
    isNG,
    gpa
  };
}
window.calculateStudentTermResult = calculateStudentTermResult;

/**
 * Calculates rankings across students in a class.
 */
export function getClassRankings(students, exam, classSubjects, marksMap) {
  const rankings = [];
  for (const s of (students || [])) {
    const sMarks = marksMap[s.id] || [];
    const evalRes = calculateStudentTermResult(s, exam, classSubjects, sMarks);
    const numGpa = evalRes.isNG ? 0 : parseFloat(evalRes.gpa);
    rankings.push({
      studentId: s.id,
      gpa: numGpa,
      totalMarks: evalRes.totalMarks,
      isNG: evalRes.isNG
    });
  }

  rankings.sort((a, b) => {
    if (a.isNG !== b.isNG) return a.isNG ? 1 : -1;
    if (Math.abs(b.gpa - a.gpa) > 0.001) return b.gpa - a.gpa;
    return b.totalMarks - a.totalMarks;
  });

  const rankMap = {};
  let currentRank = 1;
  for (let i = 0; i < rankings.length; i++) {
    if (i > 0 && 
        Math.abs(rankings[i].gpa - rankings[i-1].gpa) < 0.001 && 
        Math.abs(rankings[i].totalMarks - rankings[i-1].totalMarks) < 0.001) {
      rankMap[rankings[i].studentId] = rankMap[rankings[i-1].studentId];
    } else {
      rankMap[rankings[i].studentId] = currentRank;
    }
    currentRank++;
  }
  return rankMap;
}
window.getClassRankings = getClassRankings;

/**
 * Build authentic GradeSheet HTML matching Result Software layout and design.
 */
export function buildGradeSheetHTML(evalResult, options = {}) {
  const { student, exam, hidePractical, evaluatedSubjects, gpa, isNG, totalCreditHours } = evalResult;
  const profile = options.profile || {
    name: 'HOLY GARDEN ENGLISH SECONDARY SCHOOL',
    address: 'Byasi, Bhaktapur-2, Nepal',
    estd: '1992',
    slogan: 'Education is the bulwark of the nation',
    logo: 'eduscore/logo.png',
    headTeacher: 'Shree Krishna Suwal'
  };

  const presentDays = options.presentDays !== undefined ? options.presentDays : '-';
  const totalWorkingDays = options.totalWorkingDays !== undefined ? options.totalWorkingDays : '-';
  const publishDate = options.publishDate || exam?.publishDate || exam?.examDate || '';
  const classTeacherName = options.classTeacherName || '';
  const rank = options.rank || '-';
  const academicYear = options.academicYear || profile.academicYear || '';
  const examName = exam?.name || exam?.term || 'Terminal Examination';

  let tbodyHtml = '';
  let sn = 1;

  for (const item of evaluatedSubjects) {
    const subName = item.subject.name || item.subject.subject || '';
    if (hidePractical) {
      tbodyHtml += `
        <tr>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${sn++}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: left; color: black;">${subName}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.totalCh}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.finalGradeData.grade}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;"><strong>${item.finalGradeData.grade}</strong></td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.finalGradeData.point.toFixed(2)}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.finalGradeData.remark}</td>
        </tr>`;
    } else {
      tbodyHtml += `
        <tr>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${sn++}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: left; color: black;">${subName}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.thCh}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.prCh}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.thFull > 0 ? item.thGradeData.grade : '-'}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.prFull > 0 ? item.prGradeData.grade : '-'}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;"><strong>${item.finalGradeData.grade}</strong></td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.finalGradeData.point.toFixed(2)}</td>
          <td style="border: 1px solid #555; padding: 5px 6px; text-align: center; color: black;">${item.finalGradeData.remark}</td>
        </tr>`;
    }
  }

  const thBase = 'border: 1px solid #555; padding: 5px 6px; text-align: center; color: #1e3a5f; background: #e8eef5; font-weight: bold; font-size: 12px;';
  const tableHeaderHtml = hidePractical ? `
    <thead>
      <tr>
        <th style="${thBase} width: 35px;">S.N.</th>
        <th style="${thBase}">Subjects</th>
        <th style="${thBase}">Credit Hour</th>
        <th style="${thBase}">Obtained Grade</th>
        <th style="${thBase}">Final Grade</th>
        <th style="${thBase}">Grade Point</th>
        <th style="${thBase}">Remarks</th>
      </tr>
    </thead>
  ` : `
    <thead>
      <tr>
        <th rowspan="2" style="${thBase} width: 35px;">S.N.</th>
        <th rowspan="2" style="${thBase}">Subjects</th>
        <th colspan="2" style="${thBase}">Credit Hour</th>
        <th colspan="2" style="${thBase}">Obtained Grade</th>
        <th rowspan="2" style="${thBase}">Final Grade</th>
        <th rowspan="2" style="${thBase}">Grade Point</th>
        <th rowspan="2" style="${thBase}">Remarks</th>
      </tr>
      <tr>
        <th style="${thBase}">TH</th>
        <th style="${thBase}">PR</th>
        <th style="${thBase}">TH</th>
        <th style="${thBase}">PR</th>
      </tr>
    </thead>
  `;

  const isStatusNg = Boolean(isNG) || String(gpa).toUpperCase() === 'NG' || String(gpa) === '0.00' || Number(gpa) === 0;
  const gpaDisplay = isStatusNg && String(gpa) === '0.00' ? 'NG' : gpa;
  const schoolNameLen = (profile.name || '').trim().length;
  const gsSchoolFontSize = schoolNameLen > 42 ? '20px' : (schoolNameLen > 38 ? '22.5px' : '24.5px');
  const gsSchoolLetterSpacing = schoolNameLen > 38 ? '0.3px' : '0.6px';

  return `
    <div class="grade-sheet" style="background: white; color: black; padding: 4mm; border: 4px double #1e3a5f; width: 210mm; min-height: 280mm; height: auto; box-sizing: border-box; margin: 0 auto; position: relative; font-family: 'Times New Roman', serif;">
        <div class="grade-sheet-inner" style="border: 1px solid #1e3a5f; padding: 6mm; height: auto; box-sizing: border-box; display: flex; flex-direction: column; position: relative; z-index: 0;">
            ${profile.logo ? `<img src="${profile.logo}" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 65%; max-width: 500px; opacity: 0.08; z-index: -1; pointer-events: none; object-fit: contain;">` : ''}
            ${profile.slogan ? `<div style="text-align:center; font-style:italic; font-size:12px; margin-bottom:6px; color:#555;">"${profile.slogan}"</div>` : ''}
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 12px;">
                <div style="width: 80px; flex-shrink: 0;">${profile.logo ? `<img src="${profile.logo}" style="width:80px; height:80px; object-fit:contain;">` : '<div style="width:80px; height:80px; border: 1px solid #ccc; display:flex; align-items:center; justify-content:center; color:#999; font-size:11px; border-radius:4px;">Logo</div>'}</div>
                <div style="text-align:center; flex:1; padding-left: 8px; min-width: 0;">
                    <h1 style="font-size:${gsSchoolFontSize}; color:#1e3a5f; margin:0 0 4px 0; text-transform:uppercase; letter-spacing:${gsSchoolLetterSpacing}; white-space:nowrap;" class="school-name-single-line">${profile.name}</h1>
                    <p style="font-size:14px; color:#333; margin:0;">${profile.address}</p>
                    ${profile.estd ? `<p style="font-size:11px; margin-top:4px; color:#666;">Estd: ${profile.estd}</p>` : ''}
                </div>
            </div>
            <div style="text-align:center; margin-bottom: 10px; border-top:1px solid #ccc; border-bottom:1px solid #ccc; padding:5px 0;">
                <h2 style="font-size: 18px; letter-spacing:2px; color:#1e3a5f; margin:0;">GRADE-SHEET</h2>
                <h3 style="font-size: 14px; margin:4px 0 0 0; color:#444;">${examName}${academicYear ? ' - ' + academicYear : ''}</h3>
            </div>
            <div style="margin-bottom:10px; color:black; font-size: 13px; line-height: 1.5;">
                <div style="display:flex;"><div style="flex:1;">THE GRADE SECURED BY: <strong style="font-size:15px; text-decoration:underline;">${student?.name || '-'}</strong></div><div style="flex:1; text-align:right;">DATE OF BIRTH: <strong>${student?.dob || student?.date_of_birth || student?.DOB || '-'}</strong></div></div>
                <div style="display:flex;"><div style="flex:1;">ROLL NUMBER: <strong>${student?.rollNo || student?.roll_no || student?.roll || '-'}</strong></div><div style="flex:1; text-align:right;">CLASS: <strong>${student?.class || student?.class_name || '-'}</strong></div></div>
                <div style="display:flex;"><div style="flex:1;">Working Days: <strong>${totalWorkingDays}</strong></div><div style="flex:1; text-align:right;">Present Days: <strong>${presentDays}</strong></div></div>
            </div>

            <table class="grade-sheet-table" style="width:100%; border-collapse:collapse; margin-bottom: 10px; font-size:13px;">
                ${tableHeaderHtml}
                <tbody>${tbodyHtml}</tbody>
            </table>

            <div style="margin: 12px 0 10px 0; color:black; background:#f0f4f8; padding:6px 12px; border-radius:4px; border-left:3px solid #1e3a5f; display:flex; justify-content:space-between; align-items:center;">
                <h3 style="font-size:15px; margin:0;"><strong>Grade Point Average (GPA):</strong> ${gpaDisplay}</h3>
                <h3 style="font-size:15px; margin:0; color:#b91c1c;"><strong>Rank:</strong> ${rank}</h3>
            </div>

            <div style="font-size: 10px; margin-bottom: 10px; color: #333; border: 1px solid #ddd; padding: 8px 10px; border-radius:4px; background:#fafafa;">
                <strong>Grading System (NEB Directive 2078/2082):</strong><br>
                A+ (Outstanding): 90-100% (4.0) | A (Excellent): 80-89% (3.6) | B+ (Very Good): 70-79% (3.2) | B (Good): 60-69% (2.8)<br>
                C+ (Satisfactory): 50-59% (2.4) | C (Acceptable): 40-49% (2.0) | D (Basic): 35-39% (1.6) | NG (Not Graded): Below 35%
            </div>
            
            <div style="display:flex; justify-content:space-between; color:black; margin-top: 55px; font-size:13px; align-items:flex-end; padding-bottom: 2px;">
                <div style="text-align:center;"><div style="border-top: 1px solid black; padding-top:2px; min-width:160px; white-space: nowrap;">Class Teacher</div><div style="padding-top:5px;"><strong>${classTeacherName}</strong></div></div>
                <div style="text-align:center; padding-bottom: 5px;">Date: ${publishDate}</div>
                <div style="text-align:center;"><div style="border-top: 1px solid black; padding-top:2px; min-width:160px; white-space: nowrap;">Head Teacher / Principal</div><div style="padding-top:5px;"><strong>${profile.headTeacher || ''}</strong></div></div>
            </div>
        </div>
    </div>`;
}
window.buildGradeSheetHTML = buildGradeSheetHTML;

/**
 * Returns true if a subject for a given class+term has a practical component.
 */
export function hasSubjectPractical(subjectName, className, termName) {
  const isMid = isMidTermExam(termName);
  if (isMid) return false; // Mid-term: no practicals

  if (className) {
    let cleanCls = String(className || '').trim().replace(/^(?:grade|class)\s*/i, '').trim().toLowerCase();
    if (['pg', 'nursery', 'lkg', 'ukg', '1'].includes(cleanCls)) {
      return false; // Pre-Primary and Grade 1 never have practicals
    }
  }

  const preset = getCDCSubjectPreset(subjectName, className);
  if (preset) return preset.prFM > 0;
  // Fallback
  const ls = String(subjectName).toLowerCase().trim();
  if (ls.includes('drawing') || ls.includes('moral') || ls.includes('gk') || ls.includes('g.k') ||
      ls.includes('rhyme') || ls.includes('hygiene') || ls.includes('oral') || ls.includes('local') || ls === 'lc' ||
      ls.includes('computer')) return false;
  return true;
}
window.hasSubjectPractical = hasSubjectPractical;



/**
 * Safely parses and normalizes attendance record dates and status:
 * - Handles both BS dates (year > 2050 e.g. 2081-05-15) and AD dates (year <= 2050 e.g. 2024-08-30).
 * - Normalizes status: 'P', 'PRESENT' -> 'P'; 'A', 'ABSENT' -> 'A'; 'L', 'LATE' -> 'L'.
 * - Returns { rawDate, bsDateStr, monthKey, monthName, status ('P'|'A'|'L') }
 */
export function normalizeAttendanceRecord(record) {
  if (!record || !record.date) return null;

  const rawStatus = String(record.status || "").trim().toUpperCase();
  let status = "P";
  if (rawStatus === "A" || rawStatus === "ABSENT") status = "A";
  else if (rawStatus === "L" || rawStatus === "LATE") status = "L";
  else if (rawStatus === "P" || rawStatus === "PRESENT") status = "P";
  else status = rawStatus.charAt(0) || "P";

  const dateStr = String(record.date).split('T')[0].split(' ')[0].trim();
  const dateParts = dateStr.split('-');
  const rawYear = parseInt(dateParts[0], 10);

  let bsDateStr = "";
  if (rawYear > 2050) {
    // Already a BS date string
    bsDateStr = dateStr;
  } else {
    // AD date string, convert to BS
    try {
      if (window.NepaliFunctions) {
        bsDateStr = window.NepaliFunctions.AD2BS(dateStr, "YYYY-MM-DD", "YYYY-MM-DD") || dateStr;
      } else {
        bsDateStr = dateStr;
      }
    } catch (e) {
      bsDateStr = dateStr;
    }
  }

  const nepMonths = ["Baishakh","Jestha","Ashadh","Shrawan","Bhadra","Ashwin","Kartik","Mangsir","Poush","Magh","Falgun","Chaitra"];
  let monthName = "";
  let monthKey = "";

  try {
    const bsParts = bsDateStr.split('-');
    const bsYear = parseInt(bsParts[0], 10);
    const bsMonth = parseInt(bsParts[1], 10);
    if (bsYear > 2050 && bsMonth >= 1 && bsMonth <= 12) {
      const mIdx = bsMonth - 1;
      monthName = nepMonths[mIdx] + " " + bsYear;
      monthKey = bsYear + "-" + String(bsMonth).padStart(2, "0");
    }
  } catch (e) {}

  if (!monthName || !monthKey) {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      const adMonths = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
      monthName = adMonths[d.getMonth()] + " " + d.getFullYear();
      monthKey = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    } else {
      monthName = "Other";
      monthKey = "other";
    }
  }

  return {
    rawDate: dateStr,
    bsDateStr,
    monthKey,
    monthName,
    status
  };
}
window.normalizeAttendanceRecord = normalizeAttendanceRecord;
export function expandPrePrimarySubjects(subjects, className) {
  if (!Array.isArray(subjects)) return [];
  // Match Result standalone app: keep assigned/recorded Pre-Primary subjects without injecting extra oral subjects.
  return [...subjects];
}
window.expandPrePrimarySubjects = expandPrePrimarySubjects;

export function safeParseAssignments(v114) {
  if (!v114) {
    return [];
  }
  try {
    let v115 = v114;
    while (typeof v115 === "string") {
      v115 = JSON.parse(v115);
    }
    let v116 = [];
    if (v115 && v115.assignments && Array.isArray(v115.assignments)) {
      v116 = v115.assignments;
    } else if (Array.isArray(v115)) {
      v116 = v115.map(v117 => {
        if (typeof v117 === "string") {
          return {
            className: v117,
            isHomeroom: true,
            subjects: []
          };
        }
        return v117;
      });
    }
    v116.forEach(v118 => {
      if (v118.subjects && Array.isArray(v118.subjects)) {
        const normalized = [...new Set(v118.subjects.map(v119 => normalizeSubjectName(v119)))];
        v118.subjects = expandPrePrimarySubjects(normalized, v118.className);
      }
      // Normalize extra class attributes across formats
      if (v118.extraClass && (v118.extraClass.isExtraClassTeacher || v118.extraClass.subject)) {
        v118.isExtraClassTeacher = true;
        if (!v118.extraClassSubjects) {
          v118.extraClassSubjects = [v118.extraClass.subject || "Optional Mathematics"];
        }
      }
      if (v118.extraClasses && Array.isArray(v118.extraClasses) && v118.extraClasses.length > 0) {
        v118.isExtraClassTeacher = true;
        if (!v118.extraClassSubjects) {
          v118.extraClassSubjects = v118.extraClasses.map(e => e.subject || e);
        }
      }
      if (v118.extraClassSubjects && Array.isArray(v118.extraClassSubjects) && v118.extraClassSubjects.length > 0) {
        v118.isExtraClassTeacher = true;
      }
    });
    return v116;
  } catch (v120) {
    console.warn("Failed to parse assignments:", v120);
  }
  return [];
}
export const getTeacherAssignments = () => {
  const v121 = window.currentUserProfile;
  if (v121 && v121.role === "admin") {
    return {
      isAdmin: true,
      teacherId: v121.id
    };
  }
  if (!v121) {
    return {
      isAdmin: false,
      assignments: [],
      teacherId: null
    };
  }
  const v122 = safeParseAssignments(v121.assigned_classes);

  // Cross-reference with cached relational extra_class_assignments
  try {
    const cachedEa = localStorage.getItem("cache_extra_class_assignments");
    if (cachedEa && v121 && v121.id) {
      const eaList = JSON.parse(cachedEa);
      const myEa = eaList.filter(a => a.teacher_id === v121.id);
      if (myEa.length > 0) {
        myEa.forEach(ea => {
          const match = v122.find(a => a.className === ea.class);
          if (match) {
            match.isExtraClassTeacher = true;
            if (!match.extraClassSubjects) match.extraClassSubjects = [];
            if (ea.subject && !match.extraClassSubjects.includes(ea.subject)) {
              match.extraClassSubjects.push(ea.subject);
            }
          } else {
            v122.push({
              className: ea.class,
              isHomeroom: false,
              subjects: [],
              isExtraClassTeacher: true,
              extraClassSubjects: [ea.subject]
            });
          }
        });
      }
    }
  } catch (e) {}

  return {
    isAdmin: false,
    assignments: v122,
    teacherId: v121.id
  };
};
export async function saveExcel(v123, v124) {
  try {
    const v125 = await ensureXlsxLoaded();
    if (!v125) {
      throw new Error("Could not load Excel library. Please check your internet connection.");
    }
    const v126 = XLSX.write(v123, {
      type: "base64",
      bookType: "xlsx"
    });
    const v127 = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem;
    if (v127) {
      const {
        Filesystem: v128,
        Share: v129
      } = window.Capacitor.Plugins;
      const v130 = await v128.writeFile({
        path: v124,
        data: v126,
        directory: "CACHE",
        recursive: true
      });
      const v131 = await v128.getUri({
        directory: "CACHE",
        path: v124
      });
      if (v129) {
        await v129.share({
          title: v124,
          text: "Here is your exported Excel file.",
          url: v131.uri,
          dialogTitle: "Save or Share Excel File"
        });
        toast("Export completed!", 3000);
      } else {
        toast("Exported to: " + v131.uri, 6000);
      }
      return v131.uri;
    } else {
      XLSX.writeFile(v123, v124);
      toast("Downloaded as " + v124, 4000);
      return v124;
    }
  } catch (v132) {
    console.error("Export failed", v132);
    if (typeof XLSX !== "undefined" && XLSX && typeof XLSX.writeFile === "function") {
      try {
        XLSX.writeFile(v123, v124);
        toast("Exported as " + v124, 4000);
        return v124;
      } catch (_fbErr) {}
    }
    toast("Export failed: " + (v132?.message || "Excel library unavailable"), 4000);
    return null;
  }
}

export async function callGlmCompletion(payload = {}) {
  const { data: sessData } = await v1.auth.getSession().catch(() => ({ data: { session: null } }));
  const accessToken = sessData?.session?.access_token;
  const runtimeKey = (window.GLM_API_KEY || localStorage.getItem("hg_glm_api_key") || "").trim();

  const parseJsonOrThrow = async (res, label) => {
    const raw = await res.text();
    let parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch (_) {}
    if (!res.ok) {
      const msg = parsed?.error?.message || parsed?.error || raw.slice(0, 200) || `${label} failed with HTTP ${res.status}`;
      const err = new Error(String(msg));
      err.status = res.status;
      throw err;
    }
    if (!parsed || typeof parsed !== "object") {
      throw new Error(`Invalid JSON response from ${label}.`);
    }
    return parsed;
  };

  if (accessToken && typeof SUPABASE_URL !== "undefined" && SUPABASE_URL) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 45000) : null;
    try {
      const proxyRes = await fetch(`${SUPABASE_URL}/functions/v1/glm-proxy`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${accessToken}`,
          ...(typeof SUPABASE_ANON_KEY !== "undefined" && SUPABASE_ANON_KEY ? { "apikey": SUPABASE_ANON_KEY } : {})
        },
        body: JSON.stringify(payload),
        ...(ctrl ? { signal: ctrl.signal } : {})
      });
      // Never bypass server RBAC (401/403) with a client-side runtime key
      if (proxyRes.ok || proxyRes.status === 401 || proxyRes.status === 403 || !runtimeKey) {
        return await parseJsonOrThrow(proxyRes, "AI proxy");
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  if (!runtimeKey) {
    throw new Error("AI proxy unavailable and no runtime GLM_API_KEY configured.");
  }
  const endpoint = payload.endpoint || "https://api.z.ai/api/paas/v4/chat/completions";
  const { endpoint: _ep, ...rest } = payload;
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 45000) : null;
  try {
    const directRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${runtimeKey}`
      },
      body: JSON.stringify(rest),
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
    return await parseJsonOrThrow(directRes, "GLM API");
  } finally {
    if (timer) clearTimeout(timer);
  }
}
window.callGlmCompletion = callGlmCompletion;
window.openModal = openModal;
window.closeModal = closeModal;
window.logout = logout;
window.toast = toast;
window.showToast = toast;
window.escapeHtml = escapeHtml;
  window.formatMarkdown = formatMarkdown;
window.CLASS_OPTIONS = CLASS_OPTIONS;
window.TERMS = TERMS;
window.sortStudentsList = sortStudentsList;
window.SUBJECT_COLORS = SUBJECT_COLORS;
window.DEFAULT_SUBJECTS = DEFAULT_SUBJECTS;
window.getTeacherAssignments = getTeacherAssignments;
window.safeParseAssignments = safeParseAssignments;
window.getLocalToday = getLocalToday;
window.initNepaliDatePicker = initNepaliDatePicker;
window.destroyNepaliDatePickersIn = destroyNepaliDatePickersIn;
window.formatDateLabel = formatDateLabel;

window.saveExcel = saveExcel;
window.checkNewFeatures = checkNewFeatures;
window.TERM_DATE_MAP = TERM_DATE_MAP;
window.loadExternalScript = loadExternalScript;
window.ensureXlsxLoaded = ensureXlsxLoaded;
window.ensureCryptoJsLoaded = ensureCryptoJsLoaded;
window.fetchProfileMap = fetchProfileMap;
export async function fetchProfileMap(v133) {
  if (!v133 || v133.length === 0) {
    return {};
  }
  const v134 = [...new Set(v133)].filter(Boolean);
  try {
    const {
      data: v135,
      error: v136
    } = await v1.from("profiles").select("id, full_name, role").in("id", v134);
    if (v136) {
      throw v136;
    }
    const v137 = {};
    v135.forEach(v138 => {
      if ((v138.role || '').toLowerCase() === "admin") {
        v137[v138.id] = "School Administration";
      } else {
        v137[v138.id] = v138.full_name || "User";
      }
    });
    return v137;
  } catch (v139) {
    console.error("Error fetching profiles:", v139);
    return {};
  }
}
export function loadExternalScript(v140) {
  return new Promise((v141, v142) => {
    const v143 = document.querySelector("script[src=\"" + v140 + "\"]");
    if (v143) {
      if (v143.dataset.loaded === "true") {
        return v141();
      }
      v143.addEventListener("load", v141);
      v143.addEventListener("error", v142);
      return;
    }
    const v144 = document.createElement("script");
    v144.src = v140;
    v144.async = true;
    v144.onload = () => {
      v144.dataset.loaded = "true";
      v141();
    };
    v144.onerror = () => v142(new Error("Failed to load script: " + v140));
    document.head.appendChild(v144);
  });
}
export async function ensureXlsxLoaded() {
  if (window.XLSX) {
    return true;
  }
  const v145 = "libs/xlsx.full.min.js";
  try {
    await loadExternalScript(v145);
    return true;
  } catch (v146) {
    console.error("Failed to load XLSX library", v146);
    return false;
  }
}
export async function ensureCryptoJsLoaded() {
  if (window.CryptoJS) return true;
  try {
    await loadExternalScript("libs/crypto-js.min.js");
    return true;
  } catch (v148) {
    console.warn("Failed to load crypto-js.min.js:", v148);
    return false;
  }
}

export async function fetchAllPaginated(queryBuilder) {
  let allData = [];
  let start = 0;
  const step = 1000;
  let fetchMore = true;
  while (fetchMore) {
    const { data, error } = await queryBuilder(start, start + step - 1);
    if (error) throw error;
    if (data && data.length > 0) {
      allData = allData.concat(data);
      start += step;
      if (data.length < step) fetchMore = false;
    } else {
      fetchMore = false;
    }
  }
  return allData;
}
window.fetchAllPaginated = fetchAllPaginated;
window.switchStudentSubTab = async function (v149, v150) {
  const v151 = document.getElementById("student-subtab-content");
  if (!v151) {
    return;
  }
  if (v149 === "cas") {
    const v152 = (window.state?.students || window.allStudents || []).find(v157 => String(v157.id) === String(v150));
    const v153 = typeof window.getTeacherAssignments === 'function' ? window.getTeacherAssignments() : { isAdmin: window.currentUserProfile?.role === "admin", assignments: [] };
    const v154 = v153.isAdmin ? true : (v153.assignments || []).some(v158 => v158.className === v152?.class && v158.isHomeroom);
    const v155 = window.currentUserProfile?.role === "admin";
    const v156 = v155 || v154;
    // Use the direct window global which survives app-views.js overwriting window.views
    const panelFn = window.casWeeklyRubricPanel || window.views?.casWeeklyRubricPanel;
    if (!panelFn) {
      v151.innerHTML = "<div style=\"color:var(--error);padding:2rem;text-align:center;\">CAS module not loaded. Please refresh the page.</div>";
      return;
    }
    v151.innerHTML = panelFn(v150, 1, "First Term", v156);
    if (typeof window.fetchAndRenderWeeklyRubric === "function") {
      await window.fetchAndRenderWeeklyRubric(v150, "First Term", 1, v156);
    }
  } else {
    v151.innerHTML = "<div class=\"info-panel\">Loading regular navigation data configurations...</div>";
  }
};
window.formatParentsName = function(parentsStr, fallback = "") {
  if (!parentsStr || String(parentsStr).trim() === "-") return fallback;
  if (typeof parentsStr === 'string' && parentsStr.trim().startsWith("{")) {
    try {
      const details = JSON.parse(parentsStr);
      const names = [];
      if (details.fatherName && String(details.fatherName).trim() && String(details.fatherName).trim() !== "-") {
        names.push(String(details.fatherName).trim());
      }
      if (details.motherName && String(details.motherName).trim() && String(details.motherName).trim() !== "-") {
        names.push(String(details.motherName).trim());
      }
      return names.join(" & ") || fallback;
    } catch(e) {}
  }
  return String(parentsStr).trim();
};

window.syncParentsFromMain = function(mainVal) {
  const clean = (mainVal || "").trim();
  const dfn = document.getElementById("dfn");
  const dmn = document.getElementById("dmn");
  if (!dfn) return;
  if (!clean || clean === "-") {
    dfn.value = "";
    if (dmn) dmn.value = "";
    return;
  }
  const parts = clean.split(/\s*(?:&|and|,|\/)\s*/i);
  dfn.value = parts[0] ? parts[0].trim() : "";
  if (dmn) {
    dmn.value = parts.length >= 2 ? parts.slice(1).join(" & ").trim() : "";
  }
};

window.syncParentsToMain = function() {
  const dfn = document.getElementById("dfn");
  const dmn = document.getElementById("dmn");
  const fp = document.getElementById("fp");
  if (!fp) return;
  const fName = dfn ? dfn.value.trim() : "";
  const mName = dmn ? dmn.value.trim() : "";
  const names = [];
  if (fName && fName !== "-") names.push(fName);
  if (mName && mName !== "-") names.push(mName);
  fp.value = names.join(" & ");
};

window.getCasDetailsCollapsible = function(parentsStr) {
  let details = {
    fatherName: "", fatherOccupation: "", fatherMobile: "",
    motherName: "", motherOccupation: "", motherMobile: "",
    homeAddress: "", admissionDate: "",
    motherTongue: "", homeLanguage: "", nepaliProficiency: "",
    weight: "", height: "", specialDisease: "", disability: ""
  };
  
  if (typeof parentsStr === 'string' && parentsStr.trim().startsWith("{")) {
    try {
      details = Object.assign(details, JSON.parse(parentsStr));
    } catch(e) {}
  } else if (parentsStr && parentsStr.trim() !== "-") {
    const parts = parentsStr.split(/\s*(?:&|and|,|\/)\s*/i);
    if (parts.length >= 2) {
      details.fatherName = parts[0];
      details.motherName = parts[1];
    } else {
      details.fatherName = parentsStr;
    }
  }

  // Clean any "-" placeholders
  for (const k in details) {
    if (details[k] === "-") details[k] = "";
  }

  return `
    <details class="form-group" style="border:1px solid #cbd5e1; border-radius:8px; padding:0.75rem; margin-top:1rem;">
      <summary style="font-weight:700; font-size:0.85rem; color:#4f46e5; display:flex; align-items:center; justify-content:space-between; outline:none; list-style:none; cursor:pointer;">
        <span>📋 Detailed CAS & Health Record</span>
        <span style="font-size:0.75rem; color:#64748b;">(Click to Expand)</span>
      </summary>
      <div style="margin-top:0.75rem; display:flex; flex-direction:column; gap:0.75rem;">
        
        <div style="font-weight:700; font-size:0.8rem; border-bottom:1px solid #e2e8f0; padding-bottom:0.25rem; margin-top:0.25rem; color:#1e293b;">👨‍👩‍👦 Family & Address</div>
        
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Father's Name</label>
          <input class="form-input" id="dfn" value="${escapeHtml(details.fatherName)}" oninput="window.syncParentsToMain()" placeholder="Father's full name">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Father's Occupation</label>
          <input class="form-input" id="dfo" value="${escapeHtml(details.fatherOccupation)}" placeholder="e.g. Businessman">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Father's Contact</label>
          <input class="form-input" id="dfm" value="${escapeHtml(details.fatherMobile)}" placeholder="Father's mobile number">
        </div>
        
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Mother's Name</label>
          <input class="form-input" id="dmn" value="${escapeHtml(details.motherName)}" oninput="window.syncParentsToMain()" placeholder="Mother's full name">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Mother's Occupation</label>
          <input class="form-input" id="dmo" value="${escapeHtml(details.motherOccupation)}" placeholder="e.g. Housewife">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Mother's Contact</label>
          <input class="form-input" id="dmm" value="${escapeHtml(details.motherMobile)}" placeholder="Mother's mobile number">
        </div>
        
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Home Address (घरको ठेगाना)</label>
          <input class="form-input" id="dha" value="${escapeHtml(details.homeAddress)}" placeholder="e.g. Byasi, Bhaktapur">
        </div>

        <div style="font-weight:700; font-size:0.8rem; border-bottom:1px solid #e2e8f0; padding-bottom:0.25rem; margin-top:0.5rem; color:#1e293b;">🗣️ Languages & Schooling</div>
        
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Mother Tongue (मातृभाषा)</label>
          <input class="form-input" id="dmt" value="${escapeHtml(details.motherTongue)}" placeholder="e.g. Newari, Tamang, Nepali">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Home Language (घरमा बोल्ने भाषा)</label>
          <input class="form-input" id="dhl" value="${escapeHtml(details.homeLanguage)}" placeholder="e.g. Nepali">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Nepali Proficiency (नेपाली दक्षता)</label>
          <input class="form-input" id="dnp" value="${escapeHtml(details.nepaliProficiency)}" placeholder="e.g. High / Medium / Low">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Admission Date (भर्ना मिति)</label>
          <input class="form-input nepali-date-picker" id="dad" value="${escapeHtml(details.admissionDate)}" placeholder="e.g. 2078 Baishakh 05">
        </div>

        <div style="font-weight:700; font-size:0.8rem; border-bottom:1px solid #e2e8f0; padding-bottom:0.25rem; margin-top:0.5rem; color:#1e293b;">🏥 Health details (२. स्वास्थ्यसम्बन्धी विवरण)</div>
        
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Weight (तौल in KG)</label>
          <input class="form-input" id="dwt" value="${escapeHtml(details.weight)}" placeholder="e.g. 24">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Height (उचाइ in CM)</label>
          <input class="form-input" id="dht" value="${escapeHtml(details.height)}" placeholder="e.g. 125">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Special Disease (विशेष रोग)</label>
          <input class="form-input" id="dsd" value="${escapeHtml(details.specialDisease)}" placeholder="e.g. None">
        </div>
        <div class="form-group" style="margin-bottom:0.5rem;">
          <label class="form-label" style="font-size:0.75rem; margin-bottom:0.2rem;">Disability (अपाङ्गता)</label>
          <input class="form-input" id="ddb" value="${escapeHtml(details.disability)}" placeholder="e.g. None">
        </div>
      </div>
    </details>
  `;
};

window.serializeCasDetails = function(fallbackParents) {
  const ids = [
    "dfn", "dfo", "dfm", "dmn", "dmo", "dmm", "dha", "dad", 
    "dmt", "dhl", "dnp", "dwt", "dht", "dsd", "ddb"
  ];
  const fpEl = document.getElementById("fp");
  let mainParentsVal = (fpEl ? fpEl.value : (fallbackParents || "")).trim();
  if (mainParentsVal === "-") mainParentsVal = "";

  const dfnEl = document.getElementById("dfn");
  const dmnEl = document.getElementById("dmn");

  const hasDetailedFields = ids.some(id => {
    const el = document.getElementById(id);
    return el && el.value.trim() !== "" && el.value.trim() !== "-";
  });

  if (hasDetailedFields || mainParentsVal) {
    const details = {};
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        const keyMap = {
          dfn: "fatherName", dfo: "fatherOccupation", dfm: "fatherMobile",
          dmn: "motherName", dmo: "motherOccupation", dmm: "motherMobile",
          dha: "homeAddress", dad: "admissionDate",
          dmt: "motherTongue", dhl: "homeLanguage", dnp: "nepaliProficiency",
          dwt: "weight", dht: "height", dsd: "specialDisease", ddb: "disability"
        };
        const val = el.value.trim();
        details[keyMap[id]] = (val === "-" ? "" : val);
      }
    });

    // If main parents input has a value, ensure fatherName & motherName match
    if (mainParentsVal) {
      const parts = mainParentsVal.split(/\s*(?:&|and|,|\/)\s*/i);
      details.fatherName = parts[0] ? parts[0].trim() : (details.fatherName || "");
      if (parts.length >= 2) {
        details.motherName = parts.slice(1).join(" & ").trim();
      } else if (!dmnEl || !dmnEl.value.trim() || dmnEl.value.trim() === "-") {
        details.motherName = "";
      }
    } else if (fpEl && mainParentsVal === "") {
      // Main parent input was explicitly cleared
      details.fatherName = "";
      details.motherName = "";
    }

    const hasAnyField = Object.values(details).some(v => v !== "");
    if (!hasAnyField) {
      return "";
    }
    return JSON.stringify(details);
  }

  return mainParentsVal || "";
};

export function getClassLevel(className) {
  const match = className ? String(className).match(/(?:Grade|Class)\s+(\d+)/i) : null;
  if (match) {
    const num = parseInt(match[1]);
    if (num >= 1 && num <= 3) return "Primary";
    if (num >= 4 && num <= 8) return "Basic";
    if (num >= 9 && num <= 12) return "Secondary";
  }
  const prePrimary = ["pg", "nursery", "lkg", "ukg"];
  if (className && prePrimary.includes(String(className).trim().toLowerCase())) return "Primary";
  return "Basic";
}
window.getClassLevel = getClassLevel;
