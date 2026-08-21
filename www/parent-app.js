import v1 from "./supabase.js";
import { validateSession, openModal, closeModal, toast, logout, escapeHtml, getLocalToday, TERMS, checkNewFeatures, safeParseAssignments, CACHE_DURATION, shouldFetch, initNepaliDatePicker, formatDateLabel, fetchProfileMap, sortStudentsList } from "./shared.js";
import { IS_PRODUCTION, ESEWA_CONFIG } from "./config.js";
window.supabaseClient = v1;
let currentParent = null;
let myChildren = [];
let selectedChild = null;
let currentTab = "attendance";
let selectedRoutineType = "Class";
let selectedRoutineTerm = "Regular";
const lastFetch = {};
const tabDataCache = {};
// Notification polling state
let _notifPollInterval = null;
let _lastMsgPollTimestamp = null;

function normalizeClassName(c) {
  if (!c) return '';
  return String(c)
    .trim()
    .toLowerCase()
    .replace(/\b(class|grade|sec|section)\b/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function normalizeDateStr(dStr) {
  if (!dStr) return '';
  let str = String(dStr).trim().split('T')[0].replace(/\//g, '-');
  const parts = str.split('-');
  if (parts.length === 3) {
    const y = parts[0];
    const m = String(parts[1]).padStart(2, '0');
    const d = String(parts[2]).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return str;
}

function extractMentionedClasses(text) {
  if (!text) return [];
  const matches = String(text).match(/(?:class|grade)\s*(\d+[a-z]?|pg|nursery|lkg|ukg)/gi) || [];
  return matches.map(m => normalizeClassName(m));
}

function isTargetedToChild(targetType, targetVal, titleAndBodyText, child) {
  if (!child) return false;
  const childClassNorm = normalizeClassName(child.class);
  const childId = String(child.id || '').trim();
  const tType = String(targetType || '').toLowerCase().trim();
  const tValNorm = normalizeClassName(targetVal);
  const rawTargetVal = String(targetVal || '').trim();

  // 1. Direct target type matching
  if (tType === "individual" || tType === "student") {
    return rawTargetVal === childId;
  }

  if (tType === "class") {
    return tValNorm === childClassNorm;
  }

  // 2. Specific target value matching (when target_type might be empty or custom)
  if (tValNorm && tValNorm !== 'school' && tValNorm !== 'all') {
    if (rawTargetVal === childId || tValNorm === childClassNorm) {
      return true;
    }
    // Targeted explicitly to another student or another class
    return false;
  }

  // 3. School-wide / all targets
  if (tType === 'school' || tType === 'all' || tValNorm === 'school' || tValNorm === 'all' || (!tType && !tValNorm)) {
    const mentioned = extractMentionedClasses(titleAndBodyText);
    if (mentioned.length > 0) {
      // If specific classes are mentioned in the notice body/subject, restrict to those classes
      return mentioned.includes(childClassNorm);
    }
    return true; // General school notice applies to everyone
  }

  // Fallback check on mentioned classes
  const mentioned = extractMentionedClasses(titleAndBodyText);
  if (mentioned.length > 0) {
    return mentioned.includes(childClassNorm);
  }

  return false;
}

function isTargetedToParent(targetType, targetVal, titleAndBodyText, childrenList) {
  if (selectedChild) {
    return isTargetedToChild(targetType, targetVal, titleAndBodyText, selectedChild);
  }
  if (!childrenList || !childrenList.length) return false;
  return childrenList.some(child => isTargetedToChild(targetType, targetVal, titleAndBodyText, child));
}

function hideSplashScreen() {
  if (typeof globalSplashTimeout !== "undefined") clearTimeout(globalSplashTimeout);
  const v2 = document.getElementById("splash-screen");
  if (v2) {
    v2.classList.add("hidden");
    v2.style.opacity = "0";
    v2.style.pointerEvents = "none";
    setTimeout(() => { try { v2.remove(); } catch(e) {} }, 300);
  }
}
const globalSplashTimeout = setTimeout(() => hideSplashScreen(), 3000);
async function initParentPortal() {
  const v3 = await validateSession();
  if (!v3) {
    hideSplashScreen();
    return;
  }
  try {
    const v4 = window.currentUserProfile;
    if (!v4 || (v4.role || '').toLowerCase() !== "parent") {
      hideSplashScreen();
      window.location.href = "login.html";
      return;
    }
    currentParent = v4;
    let v5 = v4.can_view_portal !== false;
    let v6 = v4.can_view_marks !== false;
    let v_cas = true;
    try {
      const v8 = typeof v4.assigned_classes === "string" ? JSON.parse(v4.assigned_classes) : v4.assigned_classes;
      if (v8 && !Array.isArray(v8)) {
        if (v8.can_view_marks === true) {
          v6 = true;
        } else if (v8.can_view_marks === false) {
          v6 = false;
        }
        if (v8.can_view_cas === true) {
          v_cas = true;
        } else if (v8.can_view_cas === false) {
          v_cas = false;
        }
        if (v8.can_view_portal === true) {
          v5 = true;
        }
      }
    } catch (v9) {}
    currentParent.can_view_marks = v6;
    currentParent.can_view_portal = v5;
    currentParent.can_view_cas = v_cas;
    if (!currentParent.can_view_portal) {
      document.body.innerHTML = "\n                <div style=\"display:flex; flex-direction:column; align-items:center; justify-content:center; height:100vh; text-align:center; padding:2rem;\">\n                    <h2 style=\"color:#dc2626\">Access Restricted</h2>\n                    <p>Your portal is currently disabled. Please contact the office.</p>\n                    <button class=\"btn btn-primary\" onclick=\"window.logout()\">Logout</button>\n                </div>";
      return;
    }
    const v7 = document.getElementById("view-title");
    if (v7 && currentParent.full_name) {
      v7.textContent = currentParent.full_name;
    }
    try {
      const {
        data: v10
      } = await v1.from("subjects").select("*");
      if (v10) {
        window.subjectsDb = v10;
      }
    } catch (v11) {}
    hideSplashScreen();
    await loadChildren();
    renderDashboard();
    setupTabs();
    history.replaceState({
      level: 0
    }, "");
    if (myChildren.length === 1) {
      window.viewChild(myChildren[0].id, false);
      history.replaceState({
        level: 1,
        childId: myChildren[0].id
      }, "");
    }
    initRealtime();
    updateBadges();
    startNotificationPolling();
    // Auto-show unread notifications popup once per session after login
    if (!sessionStorage.getItem('notif_shown_' + (currentParent?.id || ''))) {
      setTimeout(async () => {
        try {
          if (!myChildren || myChildren.length === 0) return;
          const _since = localStorage.getItem('global_notif_last_read_' + currentParent.id) || new Date(Date.now() - 7 * 24 * 3600000).toISOString();
          const { data: _msgList } = await v1.from('messages').select('*').gt('created_at', _since).order('created_at', { ascending: false }).limit(20);
          const relevantMsgs = (_msgList || []).filter(m => isTargetedToParent(m.target_type, m.target_value, (m.subject || '') + ' ' + (m.body || ''), myChildren));
          if (relevantMsgs.length > 0) {
            playNotificationSound();
            window.showNoticePopupModal(relevantMsgs[0]);
          } else {
            const { data: _notifList } = await v1.from('notifications').select('*').gt('created_at', _since).limit(20);
            const relevantNotifs = (_notifList || []).filter(n => isTargetedToParent(n.target_type, n.target_value, (n.title || '') + ' ' + (n.body || ''), myChildren));
            if (relevantNotifs.length > 0) {
              playNotificationSound();
              toast('🔔 You have new notifications! Tap the bell to view.');
            }
          }
          sessionStorage.setItem('notif_shown_' + currentParent.id, '1');
        } catch(e) {}
      }, 1500);
    }
    checkNewFeatures();
    verifyEsewaPayment();

  } catch (v12) {
    console.error("Portal Init Error", v12);
    if (!window.location.pathname.includes("login.html")) {
      window.location.href = "login.html";
    }
  } finally {
    if (typeof globalSplashTimeout !== "undefined") {
      clearTimeout(globalSplashTimeout);
    }
    const v13 = document.getElementById("splash-screen");
    if (v13) {
      v13.style.opacity = "0";
      setTimeout(() => v13.remove(), 300);
    }
  }
}
async function loadChildren(v14 = false) {
  try {
    const v15 = "children";
    if (!shouldFetch(v15, lastFetch, v14)) {
      return;
    }
    let v16 = [];
    let _parsedClasses;
    try { _parsedClasses = JSON.parse(currentParent.assigned_classes); } catch(e) { _parsedClasses = []; }
    const v17 = typeof currentParent.assigned_classes === "string" ? _parsedClasses : currentParent.assigned_classes;
    if (Array.isArray(v17)) {
      v16 = v17;
    } else if (v17?.studentIds) {
      v16 = v17.studentIds;
    }
    let v18 = null;
    if (v16.length > 0) {
      const { data, error } = await v1.from("students").select("id, name, roll, class, photo").in("id", v16);
      if (!error && data && data.length > 0) {
        v18 = data;
      }
    }
    if (!v18 && (currentParent?.mobile || currentParent?.full_name)) {
      let query = v1.from("students").select("id, name, roll, class, photo");
      if (currentParent.mobile) {
        query = query.eq("mobile", currentParent.mobile);
      } else if (currentParent.full_name) {
        query = query.ilike("parents", `%${currentParent.full_name}%`);
      }
      const { data } = await query;
      if (data && data.length > 0) {
        v18 = data;
      }
    }
    if (v18) {
      myChildren = sortStudentsList(v18);
      lastFetch[v15] = Date.now();
    }
  } catch (v20) {
    console.error("Load children error", v20);
    toast("Error loading child profiles.");
  }
}
function renderDashboard() {
  const v21 = document.getElementById("children-list");
  if (!v21) {
    return;
  }
  v21.innerHTML = "\n        <div style=\"padding:1rem;\">\n            <h2 style=\"margin-bottom:1rem; font-weight:800;\">My Children</h2>\n            <div class=\"children-grid\">\n                " + myChildren.map(v22 => `
                    <div class="card" onclick="window.viewChild('${v22.id}')" style="display:flex; justify-content:space-between; align-items:center; padding:1.25rem; cursor:pointer; position:relative;">
                        <div style="display:flex; align-items:center; gap:1rem;">
                            <div style="width:48px; height:48px; border-radius:50%; background:#eef2ff; color:var(--primary); font-weight:800; font-size:1.2rem; display:flex; align-items:center; justify-content:center; overflow:hidden; border:2px solid #e0e7ff; flex-shrink:0;">
                                ${v22.photo ? `<img src="${v22.photo}" style="width:100%; height:100%; object-fit:cover; object-position:top;">` : escapeHtml((v22.name || "?").charAt(0))}
                            </div>
                            <div>
                                <h3 style="color:var(--primary); margin:0; display:flex; align-items:center; gap:0.5rem;">
                                    ${escapeHtml(v22.name)}
                                    <span id="dot-${v22.id}" class="notif-dot" style="display:none; width:8px; height:8px; background:#ef4444; border-radius:50%;"></span>
                                </h3>
                                <div style="margin-top:0.25rem; font-size:0.8rem; color:var(--text-muted);">
                                    Class ${escapeHtml(v22.class)} • Roll ${v22.roll}
                                </div>
                            </div>
                        </div>
                        <i data-lucide="chevron-right" style="color:var(--primary)"></i>
                    </div>
                `).join("") + "\n            </div>\n        </div>\n    ";
  lucide.createIcons();
}
async function fetchHomeroomTeacher(v23) {
  const v24 = "homeroom_" + v23;
  const v25 = sessionStorage.getItem(v24);
  if (v25 && v25 !== "null" && v25 !== "undefined") {
    try {
      return JSON.parse(v25);
    } catch (v26) {}
  }
  try {
    const {
      data: v27,
      error: v28
    } = await v1.from("profiles").select("id, full_name, assigned_classes, mobile, description").eq("role", "teacher");
    if (v28) {
      throw v28;
    }
    for (const v29 of v27 || []) {
      const v30 = safeParseAssignments(v29.assigned_classes);
      const v31 = v30.some(v32 => v32.className && v23 && v32.className.trim().toLowerCase() === v23.trim().toLowerCase() && (v32.isHomeroom === true || v32.isHomeroom === "true" || v32.isHomeroom === 1 || v32.isHomeroom === "1"));
      if (v31) {
        sessionStorage.setItem(v24, JSON.stringify(v29));
        return v29;
      }
    }
  } catch (v33) {
    console.warn("Error fetching homeroom teacher:", v33);
  }
  return null;
}
window.viewChild = async function (v34, v35 = true) {
  selectedChild = myChildren.find(v41 => v41.id === v34);
  if (!selectedChild) return;
  if (v35) {
    history.pushState({
      level: 1,
      childId: v34
    }, "");
  }
  document.getElementById("children-list").style.display = "none";
  document.getElementById("child-details").style.display = "block";
  const v36 = await fetchHomeroomTeacher(selectedChild.class);
  const v37 = v36 ? v36.full_name : "Not Assigned";
  window.currentHomeroomTeacher = v36;
  document.getElementById("child-profile-header").innerHTML = "\n        <div class=\"card\" style=\"margin:1rem; background:linear-gradient(135deg, var(--primary), #4338ca); color:white; padding:1.5rem; border-radius:1.5rem; display:flex; align-items:center; gap:1.25rem;\">\n            <div style=\"width:64px; height:64px; background:rgba(255,255,255,0.2); border:2px solid white; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:2rem; font-weight:800; overflow:hidden;\">\n                " + (selectedChild.photo ? "<img src=\"" + selectedChild.photo + "\" style=\"width:100%; height:100%; object-fit:cover; object-position:top;\">" : "" + selectedChild.name.charAt(0)) + "\n            </div>\n            <div style=\"flex:1\">\n                <h2 style=\"margin:0; font-size:1.5rem;\">" + escapeHtml(selectedChild.name) + "</h2>\n                <p style=\"opacity:0.9; margin:0.25rem 0 0 0; font-size:0.85rem;\">Class " + escapeHtml(selectedChild.class) + " • Roll " + selectedChild.roll + "</p>\n                <div style=\"margin-top:0.75rem; padding-top:0.75rem; border-top:1px solid rgba(255,255,255,0.2); display:flex; align-items:center; gap:0.5rem; font-size:0.8rem;\">\n                    <i data-lucide=\"user-check\" style=\"width:14px; height:14px;\"></i>\n                    <span style=\"cursor: pointer;\" onclick=\"window.viewTeacherProfile()\">Homeroom Teacher: <strong style=\"text-decoration: underline;\">" + escapeHtml(v37) + "</strong></span>\n                </div>\n            </div>\n        </div>\n    ";
  if (window.lucide) {
    lucide.createIcons();
  }
  const v38 = document.querySelector("#child-vertical-nav .nav-btn:last-child span");
  if (v38) {
    v38.textContent = myChildren.length > 1 ? "Other Child" : "Dashboard";
  }
  const v39 = document.querySelector("#child-vertical-nav .nav-btn[data-tab=\"marks\"]");
  if (v39) {
    v39.style.display = currentParent.can_view_marks ? "flex" : "none";
  }
  const v40 = document.getElementById("nav-btn-cas");
  if (v40) {
    const v42 = selectedChild && selectedChild.class && (selectedChild.class.match(/grade\s*[1-5]$/i) || selectedChild.class.match(/^class\s*[1-5]$/i) || ["PG", "Nursery", "LKG", "UKG"].includes(selectedChild.class));
    v40.style.display = (v42 && currentParent.can_view_cas !== false) ? "flex" : "none";
  }
  if (typeof initRealtime === "function") {
    initRealtime();
    updateBadges();
  }
  renderChildDashboard();
};
function renderChildDashboard() {
  const v43 = document.getElementById("child-tab-content");
  const v44 = currentParent.can_view_marks ? "\n            <div class=\"grid-card\" onclick=\"window.switchTab('marks')\">\n                <i data-lucide=\"graduation-cap\"></i>\n                <span>Academic Marks</span>\n            </div>\n    " : "";
  const v45 = selectedChild && selectedChild.class && (selectedChild.class.match(/grade\s*[1-5]$/i) || selectedChild.class.match(/^class\s*[1-5]$/i) || ["PG", "Nursery", "LKG", "UKG"].includes(selectedChild.class));
  const v46 = (v45 && currentParent.can_view_cas !== false) ? "\n            <div class=\"grid-card\" onclick=\"window.switchTab('cas')\">\n                <i data-lucide=\"award\" style=\"color: var(--primary);\"></i>\n                <span>CAS & Portfolio</span>\n            </div>\n    " : "";
  v43.innerHTML = "\n        <div class=\"dashboard-header\" style=\"padding: 1rem;\">\n            <h2 style=\"font-size: 1.5rem; font-weight: 800;\">Hello, " + escapeHtml(selectedChild.name) + "</h2>\n            <p style=\"color: var(--text-muted);\">Quick Access</p>\n        </div>\n\n        <div class=\"dashboard-grid\">\n            <div class=\"grid-card\" onclick=\"window.switchTab('attendance')\">\n                <i data-lucide=\"calendar-check\"></i>\n                <span>Attendance</span>\n            </div>\n            " + v44 + "\n            " + v46 + "\n            <div class=\"grid-card\" onclick=\"window.switchTab('homework')\">\n                <i data-lucide=\"book-open\"></i>\n                <span>Homework</span>\n            </div>\n            <div class=\"grid-card\" onclick=\"window.switchTab('lessonplans')\">\n                <i data-lucide=\"book-open-check\"></i>\n                <span>Lesson Plans</span>\n            </div>\n            <div class=\"grid-card\" onclick=\"window.switchTab('account')\">\n                <i data-lucide=\"wallet\"></i>\n                <span>Fees</span>\n            </div>\n            <div class=\"grid-card\" onclick=\"window.switchTab('messages')\" style=\"position: relative;\">\n                <i data-lucide=\"megaphone\"></i>\n                <span>Notices</span>\n                <span id=\"dash-msg-badge-" + selectedChild.id + "\" class=\"grid-badge\" style=\"display:none; position:absolute; top:8px; right:8px; width:8px; height:8px; background:#ef4444; border-radius:50%; box-shadow: 0 0 0 2px white;\"></span>\n            </div>\n            <div class=\"grid-card\" onclick=\"window.switchTab('routine')\">\n                <i data-lucide=\"clock\"></i>\n                <span>Routine</span>\n            </div>\n            <div class=\"grid-card\" onclick=\"window.switchTab('receipts')\">\n                <i data-lucide=\"file-text\"></i>\n                <span>Receipts</span>\n            </div>\n            <div class=\"grid-card\" onclick=\"window.switchTab('complaints')\">\n                <i data-lucide=\"message-square-warning\"></i>\n                <span>Complaints</span>\n            </div>\n            <div class=\"grid-card\" onclick=\"window.switchTab('leave')\" style=\"position: relative;\">\n                <i data-lucide=\"clipboard-list\"></i>\n                <span>Leave</span>\n                <span id=\"dash-leave-badge-" + selectedChild.id + "\" class=\"grid-badge\" style=\"display:none; position:absolute; top:8px; right:8px; width:8px; height:8px; background:#ef4444; border-radius:50%; box-shadow: 0 0 0 2px white;\"></span>\n            </div>\n            <div class=\"grid-card\" onclick=\"window.backToDashboard()\">\n                <i data-lucide=\"refresh-cw\" style=\"color: var(--text-muted);\"></i>\n                <span>Switch Child</span>\n            </div>\n        </div>\n    ";
  lucide.createIcons();
  updateBadges();
}
window.switchTab = function (v47, v48 = true) {
  currentTab = v47;
  if (v48 && selectedChild) {
    history.pushState({
      level: 2,
      childId: selectedChild.id,
      tab: v47
    }, "");
  }
  document.getElementById("child-vertical-nav").style.display = "none";
  document.getElementById("child-profile-header").style.display = "none";
  const v49 = document.getElementById("child-content-area");
  v49.classList.add("full-screen-view");

  // Highlight active tab
  document.querySelectorAll("#child-vertical-nav .nav-btn").forEach(btn => {
    btn.classList.remove("active");
    if (btn.dataset.tab === v47) {
      btn.classList.add("active");
    }
  });
  if (v47 === "messages") {
    document.getElementById("msg-badge").style.display = "none";
    markMessagesAsRead();
  }
  if (v47 === "leave") {
    document.getElementById("leave-badge").style.display = "none";
    markLeaveAsRead();
  }
  loadTabContent();
};
window.backToDashboard = function (v50 = true) {
  if (myChildren.length === 1) {
    window.viewChild(myChildren[0].id, v50);
    return;
  }
  if (v50) {
    history.pushState({
      level: 0
    }, "");
  }
  document.getElementById("children-list").style.display = "block";
  document.getElementById("child-details").style.display = "none";
  selectedChild = null;
  renderDashboard();
};
function setupTabs() {
  document.querySelectorAll(".nav-btn").forEach(v51 => {
    if (!v51.dataset.tab) {
      return;
    }
    v51.addEventListener("click", () => {
      window.switchTab(v51.dataset.tab, true);
    });
  });
}
async function loadTabContent() {
  const v52 = document.getElementById("child-tab-content");
  const v53 = "\n        <div class=\"view-header\" style=\"display:flex; align-items:center; gap:1rem; padding:1rem; background:white; position:sticky; top:0; z-index:100; border-bottom:1px solid #eee;\">\n            <button class=\"btn btn-ghost btn-icon\" onclick=\"window.closePageView()\">\n                <i data-lucide=\"arrow-left\"></i>\n            </button>\n            <h2 style=\"font-size:1.1rem; margin:0; text-transform:capitalize;\">" + currentTab + "</h2>\n        </div>\n    ";
  v52.innerHTML = v53 + "<div class=\"spinner-wrap\"><div class=\"spinner\"></div></div>";
  try {
    let v54 = "";
    if (currentTab === "attendance") {
      v54 = await renderAttendance();
    } else if (currentTab === "homework") {
      v54 = await renderHomework();
    } else if (currentTab === "lessonplans") {
      v54 = await renderLessonPlans();
    } else if (currentTab === "marks") {
      v54 = await renderMarks();
    } else if (currentTab === "cas") {
      v54 = await renderCAS();
    } else if (currentTab === "portfolios") {
      v54 = await renderPortfolios();
    } else if (currentTab === "messages") {
      v54 = await renderMessages();
    } else if (currentTab === "complaints") {
      v54 = await renderComplaints();
    } else if (currentTab === "routine") {
      v54 = await renderRoutine();
    } else if (currentTab === "leave") {
      v54 = await renderLeave();
    } else if (currentTab === "account") {
      v54 = await renderAccount();
    } else if (currentTab === "receipts") {
      v54 = await renderReceipts();
    }
    v52.innerHTML = v53 + v54;
    if (currentTab === "leave") {
      const v55 = document.getElementById("leave-form");
      if (v55) {
        v55.onsubmit = handleLeaveSubmit;
      }
    }
    lucide.createIcons();
    if (window.initNepaliDatePicker) {
      window.initNepaliDatePicker(".nepali-date-picker");
    }
  } catch (v56) {
    v52.innerHTML = v53 + "<p class=\"error\" style=\"padding:2rem;text-align:center;\">Error loading records.</p>";
  }
}
window.closePageView = function () {
  document.getElementById("child-vertical-nav").style.display = "flex";
  document.getElementById("child-profile-header").style.display = "block";
  document.getElementById("child-content-area").classList.remove("full-screen-view");
  
  // Highlight Home tab
  document.querySelectorAll("#child-vertical-nav .nav-btn").forEach(btn => {
    btn.classList.remove("active");
    if (btn.dataset.tab === "home") {
      btn.classList.add("active");
    }
  });

  renderChildDashboard();
  lucide.createIcons();
  if (selectedChild) {
    history.replaceState({
      level: 1,
      childId: selectedChild.id
    }, "");
  }
};
window.addEventListener("popstate", v57 => {
  if (window.ignoreNextPopstate) {
    window.ignoreNextPopstate = false;
    return;
  }
  if (window.isModalTriggeredPopstate) {
    window.isModalTriggeredPopstate = false;
    return;
  }
  const v58 = document.getElementById("modal-overlay");
  if (v58 && v58.classList.contains("open")) {
    return;
  }
  const v59 = v57.state;
  if (!v59) {
    window.backToDashboard(false);
    return;
  }
  if (v59.level === 0) {
    window.backToDashboard(false);
  } else if (v59.level === 1) {
    if (selectedChild && selectedChild.id === v59.childId) {
      document.getElementById("child-vertical-nav").style.display = "flex";
      document.getElementById("child-profile-header").style.display = "block";
      document.getElementById("child-content-area").classList.remove("full-screen-view");
      renderChildDashboard();
      lucide.createIcons();
    } else {
      window.viewChild(v59.childId, false);
    }
  } else if (v59.level === 2) {
    if (!selectedChild || selectedChild.id !== v59.childId) {
      window.viewChild(v59.childId, false);
    }
    window.switchTab(v59.tab, false);
  }
});
async function renderAttendance() {
  if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
  const {
    data: v60
  } = await v1.from("attendance").select("*").eq("student_id", selectedChild.id).order("date", {
    ascending: false
  }).limit(30);
  const uniqueAttendance = [];
  const seenDates = new Set();
  (v60 || []).forEach(record => {
    if (record.date) {
      let bsDateStr = "";
      const dateParts = record.date.split('T')[0].split(' ')[0].split('-');
      const year = parseInt(dateParts[0]);
      if (year > 2050) {
        bsDateStr = record.date.split('T')[0].split(' ')[0];
      } else {
        try {
          if (window.NepaliFunctions) {
            bsDateStr = window.NepaliFunctions.AD2BS(record.date, "YYYY-MM-DD", "YYYY-MM-DD") || "";
          }
        } catch (e) {}
      }
      const finalKey = bsDateStr || record.date.split('T')[0].split(' ')[0];
      if (!seenDates.has(finalKey)) {
        seenDates.add(finalKey);
        uniqueAttendance.push(record);
      }
    }
  });
  const v61 = uniqueAttendance;
  return "\n        <div class=\"card\" style=\"margin:1rem; padding:0; overflow:hidden;\">\n            " + (v61.length ? v61.map(v62 => "\n                <div style=\"padding:1rem; border-bottom:1px solid #f1f5f9; display:flex; justify-content:space-between; align-items:center;\">\n                    <span style=\"font-weight:600;\">" + formatDateLabel(v62.date) + "</span>\n                    <span class=\"badge " + (v62.status === "P" ? "badge-success" : "badge-error") + "\" style=\"font-size:0.7rem;\">" + (v62.status === "P" ? "PRESENT" : "ABSENT") + "</span>\n                </div>\n            ").join("") : "<p style=\"padding:2rem; text-align:center; color:var(--text-muted);\">No records found.</p>") + "\n        </div>\n    ";
}
async function renderHomework(searchBsDate = null) {
  if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
  const todayBs = getLocalToday();
  try {
    let yesterdayBs = '';
    if (window.NepaliFunctions) {
      try {
        const todayAdStr = window.NepaliFunctions.BS2AD(todayBs, "YYYY-MM-DD", "YYYY-MM-DD") || '';
        if (todayAdStr) {
          const parts = todayAdStr.split('-').map(Number);
          const dObj = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
          dObj.setUTCDate(dObj.getUTCDate() - 1);
          const yesterdayAdStr = dObj.toISOString().split('T')[0];
          const bsObj = window.NepaliFunctions.AD2BS(yesterdayAdStr, "YYYY-MM-DD", "YYYY-MM-DD");
          yesterdayBs = typeof bsObj === 'string' ? bsObj : (bsObj?.year ? `${bsObj.year}-${String(bsObj.month).padStart(2,'0')}-${String(bsObj.day).padStart(2,'0')}` : '');
        }
      } catch (e) {
        console.warn('Yesterday BS calc error', e);
      }
    }

    const targetPastBsDate = searchBsDate && String(searchBsDate).trim() ? String(searchBsDate).trim() : (yesterdayBs || todayBs);

    let todayAd = todayBs;
    let targetPastAd = targetPastBsDate;
    if (window.NepaliFunctions) {
      todayAd = window.NepaliFunctions.BS2AD(todayBs, "YYYY-MM-DD", "YYYY-MM-DD") || todayBs;
      targetPastAd = window.NepaliFunctions.BS2AD(targetPastBsDate, "YYYY-MM-DD", "YYYY-MM-DD") || targetPastBsDate;
    }

    const todayBsNorm = normalizeDateStr(todayBs);
    const todayAdNorm = normalizeDateStr(todayAd);
    const targetPastBsNorm = normalizeDateStr(targetPastBsDate);
    const targetPastAdNorm = normalizeDateStr(targetPastAd);

    let { data: v70, error: v71 } = await v1.from("homework")
      .select("*")
      .eq("class", selectedChild?.class || '')
      .order("date", { ascending: false })
      .limit(300);

    if (v71) throw v71;
    if (!Array.isArray(v70)) v70 = [];

    const dateTargets = Array.from(new Set([todayAdNorm, todayBsNorm, targetPastAdNorm, targetPastBsNorm])).filter(Boolean);
    const existingDates = new Set((v70 || []).map(hw => normalizeDateStr(hw.date)));
    const missingDates = dateTargets.filter(d => !existingDates.has(d));

    if (missingDates.length > 0) {
      try {
        const orConditions = missingDates.map(d => `date.eq.${d}`).join(',');
        const { data: specificNotifs } = await v1.from("homework")
          .select("*")
          .eq("class", selectedChild?.class || '')
          .or(orConditions);
        if (specificNotifs && specificNotifs.length > 0) {
          const existingIds = new Set((v70 || []).map(h => h.id));
          specificNotifs.forEach(item => {
            if (!existingIds.has(item.id)) {
              v70.push(item);
            }
          });
        }
      } catch (e) {
        console.warn("Direct date query warning", e);
      }
    }

    const { data: v72 } = await v1.from("hw_status").select("*").eq("student_id", selectedChild.id);
    const v73 = {};
    (v72 || []).forEach(v79 => v73[v79.hw_id] = v79.status);

    const v74 = [...new Set((v70 || []).map(v80 => v80.teacher_id).filter(Boolean))];
    const v75 = v74.length > 0 ? await fetchProfileMap(v74) : {};

    const v76 = (v70 || []).filter(hw => {
      const dNorm = normalizeDateStr(hw.date);
      return dNorm === todayAdNorm || dNorm === todayBsNorm;
    });

    const v77 = (v70 || []).filter(hw => {
      const dNorm = normalizeDateStr(hw.date);
      return dNorm === targetPastAdNorm || dNorm === targetPastBsNorm;
    });

    const v78 = (v83, v84 = false) => {
      const v85 = v73[v83.id] || "NOT TRACKED";
      const v86 = {
        DONE: "#10b981",
        "NOT DONE": "#ef4444",
        INCOMPLETE: "#f59e0b",
        "NOT TRACKED": "#94a3b8"
      };
      const v87 = v86[v85.toUpperCase()] || "#94a3b8";
      const v88 = v83.teacher_id ? v75[v83.teacher_id] || null : null;
      return "\n                <div class=\"card\" style=\"padding:1rem; margin-bottom:0.75rem; border-left:4px solid " + (v84 ? v87 : "var(--primary)") + "\">\n                    <div style=\"display:flex; justify-content:space-between; align-items:flex-start;\">\n                        <h4 style=\"margin:0; color:var(--text-main);\">" + escapeHtml(v83.subject) + "</h4>\n                        " + (v84 ? "<span style=\"font-size:0.65rem; font-weight:800; color:" + v87 + "; background:" + v87 + "11; padding:2px 6px; border-radius:4px; border:1px solid " + v87 + "33;\">" + v85 + "</span>" : "") + "\n                    </div>\n                    <p style=\"font-size:0.85rem; color:var(--text-muted); margin:0.5rem 0;\">" + escapeHtml(v83.task) + "</p>\n                    <div style=\"font-size:0.7rem; color:var(--text-muted); font-weight:600;\">Due: " + window.formatDateLabel(v83.due || v83.date) + "</div>\n                    " + (v88 ? "<div style=\"display:flex;align-items:center;gap:0.3rem;margin-top:0.4rem;font-size:0.68rem;color:var(--text-muted);\"><i data-lucide=\"user\" style=\"width:11px;height:11px;flex-shrink:0;\"></i><span>Assigned by <strong>" + escapeHtml(v88) + "</strong></span></div>" : "") + "\n                </div>";
    };

    const pastLabelStr = targetPastBsDate === yesterdayBs ? `Yesterday (${yesterdayBs} BS)` : `${targetPastBsDate} BS`;

    return "\n            <div style=\"padding:1rem;\">\n                <h3 style=\"font-size:0.9rem; color:var(--primary); margin-bottom:1rem; display:flex; align-items:center; gap:0.5rem;\">\n                    <i data-lucide=\"calendar-days\" style=\"width:18px;\"></i> Today's Assignments\n                </h3>\n                " + (v76.length ? v76.map(v89 => v78(v89, false)).join("") : "<p style=\"font-size:0.85rem; color:var(--text-muted); padding:1rem; text-align:center; background:#f8fafc; border-radius:1rem;\">No homework assigned today.</p>") + "\n\n                <div style=\"margin-top:2rem; padding-top:1.5rem; border-top:1px solid #eee;\">\n                    <div style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;\">\n                        <h3 style=\"font-size:0.9rem; color:var(--text-main); margin:0;\">Past Records</h3>\n                        <input type=\"text\" id=\"hw-past-date-search\" class=\"form-input nepali-date-picker\" value=\"" + targetPastBsDate + "\" placeholder=\"YYYY-MM-DD (BS)\" readonly style=\"padding:0.35rem 0.5rem; font-size:0.78rem; border-radius:8px; border:1px solid #cbd5e1; width:140px; background:#ffffff; text-align:center; cursor:pointer;\" onchange=\"window.searchPastHomework(this.value)\">\n                    </div>\n                    <p style=\"font-size:0.75rem; color:var(--text-muted); margin:0 0 1rem 0; font-weight:600;\">Showing past records for: <strong style=\"color:var(--primary);\">" + pastLabelStr + "</strong></p>\n                    \n                    " + (v77.length ? v77.map(v90 => v78(v90, true)).join("") : "<p style=\"font-size:0.85rem; color:var(--text-muted); text-align:center; padding:1rem; background:#f8fafc; border-radius:1rem;\">No homework records found for " + pastLabelStr + ".</p>") + "\n                </div>\n            </div>\n        ";
  } catch (v91) {
    console.error("renderHomework error:", v91);
    return "<p class=\"error\">Failed to load homework records. " + (v91.message || v91) + "</p>";
  }
}
window.searchPastHomework = function(dateStr) {
  window._filterHwHistory(dateStr);
};
window._filterHwHistory = async v92 => {
  const v93 = document.getElementById("child-tab-content");
  if (!v93) return;
  // Destroy existing date pickers before re-rendering to prevent null-remove error
  if (window.destroyNepaliDatePickersIn) {
    window.destroyNepaliDatePickersIn(v93);
  }
  const v94 = v93.querySelector(".view-header")?.outerHTML || '';
  v93.innerHTML = v94 + "<div class=\"spinner-wrap\"><div class=\"spinner\"></div></div>";
  const v95 = await renderHomework(v92);
  v93.innerHTML = v94 + v95;
  lucide.createIcons();
  if (window.initNepaliDatePicker) {
    window.initNepaliDatePicker(".nepali-date-picker");
  }
};
async function renderMarks(v96 = null) {
  if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
  if (!currentParent.can_view_marks) {
    return "\n            <div style=\"padding:3rem 2rem; text-align:center;\">\n                <div style=\"width:56px; height:56px; background:#fff7ed; border:1px solid #fed7aa; border-radius:50%; display:flex; align-items:center; justify-content:center; margin:0 auto 1.25rem;\">\n                    <i data-lucide=\"lock\" style=\"width:24px; height:24px; color:#c2410c;\"></i>\n                </div>\n                <h3 style=\"font-weight:800; color:#4338ca; margin:0 0 0.5rem 0;\">Exam Marks Locked</h3>\n                <p style=\"font-size:0.8rem; color:var(--text-muted); max-width:280px; margin:0 auto; line-height:1.4;\">\n                    Your child's assessment marks have not been released yet or access is restricted for this account.\n                </p>\n            </div>\n        ";
  }
  if (!window.subjectsDb || !window.subjectsDb.length) {
    try {
      const { data: sDb } = await v1.from("subjects").select("*");
      if (sDb) window.subjectsDb = sDb;
    } catch (e) {}
  }
  const {
    data: v97
  } = await v1.from("marks").select("*").eq("student_id", selectedChild.id).order("updated_at", { ascending: false });
  const {
    data: v98
  } = await v1.from("student_practical_marks").select("*").eq("student_id", selectedChild.id).order("updated_at", { ascending: false });
  if ((!v97 || !v97.length) && (!v98 || !v98.length)) {
    return "<p style=\"padding:2rem; text-align:center;\">Marks not released.</p>";
  }
  const termOrder = [];
  const addTerm = (t) => {
    if (t && !termOrder.includes(t)) termOrder.push(t);
  };
  v97?.forEach(v105 => addTerm(v105.term));
  v98?.forEach(v106 => {
    let v107 = v106.term_id || v106.term;
    addTerm(v107);
  });
  const v100 = termOrder.length ? termOrder : ["First Term"];
  const v101 = v96 || v100[0];

  let termMarks = (v97 || []).filter(v108 => window.isTermMatch ? window.isTermMatch(v108.term, v101) : v108.term === v101);
  const gpaPush = termMarks.find(v => v.subject && v.subject.startsWith('FINAL_GPA_'));
  termMarks = termMarks.filter(v => !(v.subject && v.subject.startsWith('FINAL_GPA_')));

  const selTermLower = (v101 || "").toLowerCase().trim();
  const termPractical = (v98 || []).filter(p => {
    const pTerm = (p.term_id || p.term || "").toLowerCase().trim();
    return !pTerm || (window.isTermMatch ? window.isTermMatch(pTerm, v101) : (pTerm === selTermLower || selTermLower.includes(pTerm) || pTerm.includes(selTermLower)));
  });

  const subjectMap = new Map();
  termMarks.forEach(m => {
    const normName = window.normalizeSubjectName ? window.normalizeSubjectName(m.subject) : m.subject;
    const key = normName.toLowerCase().trim();
    if (!subjectMap.has(key)) {
      subjectMap.set(key, { subject: normName, markRow: m });
    } else {
      const existing = subjectMap.get(key);
      const existingScore = parseFloat(existing.markRow.theory_marks !== undefined && existing.markRow.theory_marks !== null ? existing.markRow.theory_marks : (existing.markRow.value || 0));
      const newScore = parseFloat(m.theory_marks !== undefined && m.theory_marks !== null ? m.theory_marks : (m.value || 0));
      if (newScore >= existingScore) {
        subjectMap.set(key, { subject: normName, markRow: m });
      }
    }
  });

  termPractical.forEach(p => {
    const pSubName = window.subjectsDb?.find(sub => String(sub.id) === String(p.subject_id))?.name || p.subject_id;
    const normName = window.normalizeSubjectName ? window.normalizeSubjectName(pSubName) : pSubName;
    const key = normName.toLowerCase().trim();
    if (!subjectMap.has(key)) {
      subjectMap.set(key, {
        subject: normName,
        markRow: { subject: normName, term: v101, value: 0, theory_marks: 0, practical_marks: p.total_practical_score, _prSet: true }
      });
    } else {
      const existing = subjectMap.get(key);
      if (!existing.markRow._prSet) {
        existing.markRow.practical_marks = p.total_practical_score;
        existing.markRow._prSet = true;
      }
    }
  });

  let v102 = Array.from(subjectMap.values()).map(item => item.markRow);
  if (window.sortSubjectsByStandardOrder) {
      v102 = window.sortSubjectsByStandardOrder(v102);
  }

    // ─── Subject config helpers: delegate to CDC_PRESETS-based shared.js functions ───

    function getFallbackSubjectConfig(subjectName, cls) {
        // Use CDC_PRESETS lookup from shared.js (window.getCDCSubjectPreset)
        if (window.getCDCSubjectPreset) {
            const preset = window.getCDCSubjectPreset(subjectName, cls);
            if (preset) {
                return {
                    thFull: preset.thFM,
                    prFull: preset.prFM,
                    creditHour: preset.thCH + preset.prCH,
                    thCreditHour: preset.thCH,
                    prCreditHour: preset.prCH
                };
            }
        }
        // Fallback defaults
        const sub = (subjectName || '').toLowerCase().trim();
        if (sub.includes('drawing') || sub.includes('moral') || sub.includes('gk') || sub.includes('g.k') ||
            sub.includes('rhyme') || sub.includes('hygiene') || sub.includes('oral') || sub.includes('local') || sub === 'lc' ||
            sub.includes('computer')) {
            return { thFull: 50, prFull: 0, creditHour: 2, thCreditHour: 2, prCreditHour: 0 };
        }
        return { thFull: 75, prFull: 25, creditHour: 5, thCreditHour: 3.75, prCreditHour: 1.25 };
    }

    function getSubjectTheoryCredit(sub, className, markRow) {
        if (window.getSubjectTheoryCredit) return window.getSubjectTheoryCredit(sub, className, markRow);
        if (markRow && markRow.th_credit_hour != null && !isNaN(parseFloat(markRow.th_credit_hour))) {
            return parseFloat(markRow.th_credit_hour);
        }
        let val = sub?.thCreditHour ?? sub?.th_credit_hour;
        if (val != null && !isNaN(parseFloat(val))) return parseFloat(val);
        const fallback = getFallbackSubjectConfig(sub ? (sub.name || sub.subject || sub) : '', className);
        return fallback.thCreditHour;
    }
    
    function getSubjectPracticalCredit(sub, className, markRow) {
        if (window.getSubjectPracticalCredit) return window.getSubjectPracticalCredit(sub, className, markRow);
        if (markRow && markRow.pr_credit_hour != null && !isNaN(parseFloat(markRow.pr_credit_hour))) {
            return parseFloat(markRow.pr_credit_hour);
        }
        let val = sub?.prCreditHour ?? sub?.pr_credit_hour;
        if (val != null && !isNaN(parseFloat(val))) return parseFloat(val);
        const fallback = getFallbackSubjectConfig(sub ? (sub.name || sub.subject || sub) : '', className);
        return fallback.prCreditHour;
    }

    function getSubjectFullMarks(sub, className, markRow) {
        if (window.getSubjectFullMarks) return window.getSubjectFullMarks(sub, className, markRow);
        if (markRow && markRow.th_full != null) {
            return { thFull: parseFloat(markRow.th_full) || 0, prFull: parseFloat(markRow.pr_full) || 0 };
        }
        const fallback = getFallbackSubjectConfig(sub ? (sub.name || sub.subject || sub) : '', className);
        return { thFull: fallback.thFull, prFull: fallback.prFull };
    }
    
    function getMidTermSubjectFullMarks(subject, cls, markRow) {
        if (window.getMidTermSubjectFullMarks) return window.getMidTermSubjectFullMarks(subject, cls, markRow);
        if (markRow && markRow.th_full != null) {
            return { thFull: parseFloat(markRow.th_full) || 0, prFull: 0 };
        }
        const fm = getSubjectFullMarks(subject, cls, null);
        const totalFM = fm.thFull + fm.prFull;
        const midFM = Math.round(totalFM * 0.5 * 2) / 2;
        return { thFull: midFM, prFull: 0 };
    }
    


    function getGradeFromPercentage(percentage) {
        if(percentage >= 90) return { grade: 'A+', point: 4.0 };
        if(percentage >= 80) return { grade: 'A', point: 3.6 };
        if(percentage >= 70) return { grade: 'B+', point: 3.2 };
        if(percentage >= 60) return { grade: 'B', point: 2.8 };
        if(percentage >= 50) return { grade: 'C+', point: 2.4 };
        if(percentage >= 40) return { grade: 'C', point: 2.0 };
        if(percentage >= 35) return { grade: 'D', point: 1.6 };
        return { grade: 'NG', point: 0.0 };
    }

    function getGradeFromPoint(point) {
        if(point >= 4.0) return { grade: 'A+', point: 4.0, remark: 'Outstanding' };
        if(point >= 3.6) return { grade: 'A', point: 3.6, remark: 'Excellent' };
        if(point >= 3.2) return { grade: 'B+', point: 3.2, remark: 'Very Good' };
        if(point >= 2.8) return { grade: 'B', point: 2.8, remark: 'Good' };
        if(point >= 2.4) return { grade: 'C+', point: 2.4, remark: 'Satisfactory' };
        if(point >= 2.0) return { grade: 'C', point: 2.0, remark: 'Acceptable' };
        if(point >= 1.6) return { grade: 'D', point: 1.6, remark: 'Basic' }; 
        return { grade: 'NG', point: 0.0, remark: 'Not Graded' };
    }

  let totalWeightedGpa = 0;
  let totalCreditHours = 0;
  let subjectCount = 0;
  let ngCount = 0;
  
  function normalizeClassName(c) {
      return String(c || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  const childClsNorm = normalizeClassName(selectedChild?.class);
  const childClsNumMatch = (selectedChild?.class || "").match(/\d+/);
  const childClsNum = childClsNumMatch ? childClsNumMatch[0] : "";

  let sn = 1;
  let rowsHtml = v102.map(v111 => {
    const v112 = v111.term && (
      (v111.term || "").toLowerCase().includes("mid")
    );
    
    const targetSubNorm = window.normalizeSubjectName ? window.normalizeSubjectName(v111.subject).toLowerCase().trim() : (v111.subject || "").toLowerCase().trim();
    
    const s = (v111.subject || "").toLowerCase().trim();
    const subjectObj = window.subjectsDb?.find(sub => {
      const subNameNorm = (window.normalizeSubjectName ? window.normalizeSubjectName(sub.name) : sub.name).toLowerCase().trim();
      if (subNameNorm !== s) return false;
      if (sub.class_name || sub.class) {
        const subClsNorm = normalizeClassName(sub.class_name || sub.class);
        if (subClsNorm === childClsNorm) return true;
        if (childClsNum && subClsNorm.includes(childClsNum)) return true;
        return false;
      }
      return true;
    }) || { name: v111.subject };

    let v114 = 0;
    if (v112) {
      v114 = 0;
    } else {
      const pMatch = termPractical.find(p => {
        if (subjectObj.id && String(p.subject_id) === String(subjectObj.id)) return true;
        const pSubName = window.subjectsDb?.find(sub => String(sub.id) === String(p.subject_id))?.name || p.subject_id;
        const normPSub = (window.normalizeSubjectName ? window.normalizeSubjectName(pSubName) : pSubName).toLowerCase().trim();
        return normPSub === targetSubNorm || normPSub === s;
      });

      if (pMatch && parseFloat(pMatch.total_practical_score) > 0) {
        v114 = parseFloat(pMatch.total_practical_score) || 0;
      } else if (v111.practical_marks !== undefined && v111.practical_marks !== null) {
        // Treat "AB" (absent) as 0, matching EduScore behavior
        const prRawStr = String(v111.practical_marks).toUpperCase().trim();
        v114 = (prRawStr === 'AB') ? 0 : (parseFloat(v111.practical_marks) || 0);
      }
    }

    let thRaw = (v111.theory_marks !== undefined && v111.theory_marks !== null) ? v111.theory_marks : undefined;
    let v113 = 0;
    // Treat "AB" (absent) as 0, matching EduScore's parseFloat("AB") → NaN → 0 behavior
    if (thRaw !== undefined && thRaw !== null
        && String(thRaw).toUpperCase().trim() !== 'AB'
        && !isNaN(parseFloat(thRaw))) {
        v113 = parseFloat(thRaw);
    } else if (thRaw === undefined || thRaw === null || String(thRaw).toUpperCase().trim() === 'AB') {
        // AB or missing: try legacy value field as fallback only if theory_marks is truly absent
        if (thRaw === undefined || thRaw === null) {
            let valNum = parseFloat(v111.value) || 0;
            if (valNum > v114 && v114 > 0 && valNum > 75) {
                v113 = valNum - v114;
            } else {
                v113 = valNum;
            }
        }
        // If it was 'AB', v113 stays 0
    }
    
    const fm = v112 ? getMidTermSubjectFullMarks(subjectObj, selectedChild.class, v111) : getSubjectFullMarks(subjectObj, selectedChild.class, v111);
    const thFull = fm.thFull;
    const prFull = fm.prFull;
    
    let thCh = getSubjectTheoryCredit(subjectObj, selectedChild.class, v111);
    let prCh = getSubjectPracticalCredit(subjectObj, selectedChild.class, v111);
    
    if (v112 && prFull === 0) {
        thCh += prCh;
        prCh = 0;
    }

    const thPercentage = thFull > 0 ? (v113 / thFull) * 100 : 0;
    const prPercentage = prFull > 0 ? (v114 / prFull) * 100 : 0;
    
    let thPass = thFull > 0 ? thPercentage >= 35 : true;
    let prPass = prFull > 0 ? prPercentage >= 35 : true;
    
    let thGradeData = getGradeFromPercentage(thPercentage);
    let prGradeData = getGradeFromPercentage(prPercentage);
    
    if(!thPass) { thGradeData = { grade: 'NG', point: 0.0 }; }
    if(!prPass) { prGradeData = { grade: 'NG', point: 0.0 }; }
    if(!thPass || (prFull > 0 && !prPass)) { ngCount++; }
    
    subjectCount++;

    const totalCh = thCh + prCh;
    const totalFm = thFull + prFull;
    let subjectTotalPercentage = 0;
    
    if (totalFm > 0) {
        subjectTotalPercentage = ((v113 + v114) / totalFm) * 100;
    }

    let finalGradeData;
    if (!thPass || (prFull > 0 && !prPass)) {
        finalGradeData = { grade: 'NG', point: 0.0, remark: 'Not Graded' };
    } else {
        finalGradeData = getGradeFromPercentage(subjectTotalPercentage);
        finalGradeData.remark = getGradeFromPoint(finalGradeData.point).remark;
    }
    
    if (totalCh > 0) {
        totalWeightedGpa += (finalGradeData.point * totalCh);
        totalCreditHours += totalCh;
    }

    const rowPrStr = prFull > 0 ? prGradeData.grade : '-';
    const rowPrChStr = v112 ? 0 : (prFull > 0 ? prCh : 0);
    const rowThStr = thFull > 0 ? thGradeData.grade : '-';

    return `<tr>
        <td style="text-align:center; padding:4px;">${sn++}</td>
        <td style="text-align:left; padding:4px 6px;">${escapeHtml(v111.subject)}</td>
        <td style="text-align:center; padding:4px;">${thCh}</td>
        <td style="text-align:center; padding:4px;">${rowPrChStr}</td>
        <td style="text-align:center; padding:4px;">${rowThStr}</td>
        <td style="text-align:center; padding:4px;">${rowPrStr}</td>
        <td style="text-align:center; padding:4px; font-weight:bold;">${finalGradeData.grade}</td>
        <td style="text-align:center; padding:4px;">${finalGradeData.point.toFixed(2)}</td>
        <td style="text-align:center; padding:4px;">${finalGradeData.remark || 'Passed'}</td>
    </tr>`;
  }).join("");

  let finalGpaDisplay = "";
  const isNG = ngCount > 3;
  let calculatedGpa = isNG ? "NG" : (totalCreditHours > 0 ? (totalWeightedGpa / totalCreditHours).toFixed(2) : "—");
  let finalGpa = calculatedGpa;
  finalGpaDisplay = finalGpa;

  let formattedTermName = v101 || "";
  if (formattedTermName.toLowerCase().endsWith("mid term")) {
      formattedTermName = formattedTermName.replace(/mid term/i, "Mid Terminal Examination - 2083");
  } else if (formattedTermName.toLowerCase().endsWith("term")) {
      formattedTermName = formattedTermName.replace(/term/i, "Terminal Examination - 2083");
  }

  return `
      <div style="padding:1rem;" class="no-print">
          <select class="form-input" onchange="window.switchMarksTerm(this.value)">
              ${v100.map(v110 => "<option " + (v110 === v101 ? "selected" : "") + ">" + v110 + "</option>").join("")}
          </select>
      </div>
      <div style="padding:0 1rem 1rem 1rem; overflow-x:auto;">
          <div style="border: 2px solid #1e293b; padding: 18px; font-family: 'Times New Roman', serif; position: relative; background: #fff; color: #000; min-width: 620px; box-sizing: border-box; overflow: hidden; border-radius: 4px; box-shadow: 0 4px 15px rgba(0,0,0,0.06);">
              <!-- Zero Supabase Cost Local Watermark Logo -->
              <div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); opacity: 0.08; pointer-events: none; z-index: 0; width: 340px; height: 340px; display: flex; align-items: center; justify-content: center;">
                  <img src="eduscore/logo.png" alt="" style="width: 100%; height: 100%; object-fit: contain;" onerror="this.src='256.png'; this.onerror=null;">
              </div>

              <div style="position: relative; z-index: 1;">
                  <div style="text-align:center; margin-bottom: 12px;">
                      <div style="display:flex; justify-content:center; align-items:center; margin-bottom:4px;">
                          <img src="eduscore/logo.png" alt="School Logo" style="width:54px; height:54px; object-fit:contain;" onerror="this.src='192.png'; this.onerror=null;">
                      </div>
                      <h1 style="font-size:20px; font-weight:bold; margin:0; color:#1e3a5f; text-transform:uppercase; letter-spacing:0.5px;">Holy Garden English Secondary School</h1>
                      <div style="font-size:13px; margin:2px 0;">Byasi, Bhaktapur-2, Bagmati Province, Nepal</div>
                      <div style="font-size:11px; margin-bottom:5px; color:#475569;">Estd: 1998 &bull; <em>"Education is the bulwark of the nation"</em></div>

                      <h2 style="font-size:16px; margin:5px 0 4px 0; border-bottom:1.5px solid #000; display:inline-block; padding-bottom:3px; font-weight:800; letter-spacing:0.8px;">GRADE-SHEET</h2>
                      <div style="font-size:13.5px; font-weight:bold; margin-top:2px;">${formattedTermName}</div>
                  </div>
                  <div style="font-size: 13px; margin-bottom: 10px; display:flex; justify-content:space-between;">
                      <div>
                          <div style="margin-bottom:5px;">THE GRADE SECURED BY: <strong style="text-decoration:underline;">${selectedChild.name}</strong></div>
                          <div>ROLL NUMBER: <strong>${selectedChild.roll}</strong></div>
                      </div>
                      <div style="text-align:right;">
                          <div style="margin-bottom:5px;">CLASS: <strong>${selectedChild.class}</strong></div>
                      </div>
                  </div>
                  <table style="width:100%; border-collapse:collapse; margin-bottom: 10px; font-size:13px; border: 1px solid black; background: rgba(255,255,255,0.85);" border="1">
                      <thead><tr><th rowspan="2" style="padding:5px 4px; width:35px;">S.N.</th><th rowspan="2" style="padding:5px 4px;">SUBJECTS</th><th colspan="2" style="padding:5px 4px;">CREDIT HOUR</th><th colspan="2" style="padding:5px 4px;">OBTAINED GRADE</th><th rowspan="2" style="padding:5px 4px;">FINAL GRADE</th><th rowspan="2" style="padding:5px 4px;">GRADE POINT</th><th rowspan="2" style="padding:5px 4px;">REMARKS</th></tr><tr><th style="padding:4px;">TH</th><th style="padding:4px;">PR</th><th style="padding:4px;">TH</th><th style="padding:4px;">PR</th></tr></thead>
                      <tbody>
                          ${rowsHtml}
                      </tbody>
                  </table>
                  <div style="margin: 12px 0 10px 0; color:black; background:#f0f4f8; padding:6px 12px; border-radius:4px; border-left:3px solid #1e3a5f; display:flex; justify-content:space-between; align-items:center;">
                      <h3 style="font-size:15px; margin:0;"><strong>Grade Point Average (GPA):</strong> ${finalGpaDisplay}</h3>
                  </div>
                  <div style="font-size: 11px; margin-bottom: 15px; color: #333; border: 1px solid #ddd; padding: 8px 10px; border-radius:4px; background:#fafafa;"><strong>Grading System (NEB Directive 2078/2082):</strong><br>A+ (Outstanding): 90-100% (4.0) | A (Excellent): 80-89% (3.6) | B+ (Very Good): 70-79% (3.2) | B (Good): 60-69% (2.8)<br>C+ (Satisfactory): 50-59% (2.4) | C (Acceptable): 40-49% (2.0) | D (Basic): 35-39% (1.6) | NG (Not Graded): Below 35%</div>
                  <div style="margin-top:28px; display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px; text-align:center; font-size:12px; color:#000;">
                      <div>
                          <div style="height:36px;"></div>
                          <div style="border-top:1px solid #000; padding-top:5px; font-weight:bold;">Class Teacher</div>
                          <div style="font-size:11px; color:#333; margin-top:2px;">${window.currentHomeroomTeacher ? window.currentHomeroomTeacher.full_name : ''}</div>
                      </div>
                      <div style="display:flex; flex-direction:column; justify-content:flex-end; align-items:center;">
                          <div style="font-size:11px; margin-bottom:6px;"><strong>Issued Date:</strong> ${window.getLocalToday ? window.getLocalToday() : new Date().toISOString().split('T')[0]}</div>
                          <div style="border-top:1px solid #000; width:100%; padding-top:5px; font-size:10px; color:#555;">Date</div>
                      </div>

                      <div>
                          <div style="height:36px;"></div>
                          <div style="border-top:1px solid #000; padding-top:5px; font-weight:bold;">Principal</div>
                          <div style="font-size:11px; color:#333; margin-top:2px;">Shree Krishna Suwal</div>
                      </div>
                  </div>

                  <div style="text-align:center; margin-top: 20px;" class="no-print">
                      <button onclick="window.print()" style="padding:10px 30px; font-size:14px; background:#4f46e5; color:white; border:none; border-radius:8px; cursor:pointer;" id="gradesheet-print-btn">Print / Download PDF</button>
                      <script>(function(){ if(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()){ var b=document.getElementById('gradesheet-print-btn'); if(b)b.style.display='none'; }})();</script>
                  </div>
              </div>
          </div>
      </div>
  `;
}

async function renderLessonPlans() {
    if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
    try {
        const { data, error } = await v1
            .from('lesson_plans')
            .select('*')
            .eq('class_name', selectedChild.class)
            .eq('is_hidden', false)
            .order('date', { ascending: false })
            .limit(20);
            
        if (error) throw error;
        
        if (!data || data.length === 0) {
            return `
                <div class="empty-state" style="padding: 2rem; text-align: center; color: var(--text-muted);">
                    <div style="background:#fef9c3;width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 1rem">
                        <i data-lucide="book-open-check" style="color:#ca8a04;width:32px;height:32px;"></i>
                    </div>
                    <p>No lesson plans available yet.</p>
                </div>
            `;
        }
        
        let html = '<div style="padding:1rem;">';
          data.forEach(p => {
              html += `
                  <div class="card" style="margin-bottom:1rem; padding:1.25rem;">
                      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:1rem;">
                          <div>
                              <h3 style="margin:0; font-size:1.2rem; font-weight:700; color:var(--text-main);">${escapeHtml(p.topic)}</h3>
                              <div style="display:flex; align-items:center; gap:0.5rem; margin-top:0.4rem; font-size:0.85rem; color:var(--text-muted);">
                                  <span style="background:#e0e7ff; color:#4f46e5; padding:0.2rem 0.6rem; border-radius:12px; font-weight:600;">${escapeHtml(p.subject)}</span>
                                  <span><i data-lucide="calendar" style="width:14px;height:14px;margin-right:4px;vertical-align:middle;"></i> ${window.formatDateLabel ? window.formatDateLabel(p.date) : p.date}</span>
                              </div>
                          </div>
                      </div>
                      
                      ${p.objectives ? `
                      <div style="margin-top:1rem; padding:1rem; background:#f8fafc; border-left:4px solid #3b82f6; border-radius:4px;">
                          <h4 style="font-size:0.9rem; font-weight:600; color:#1e40af; margin:0 0 0.5rem 0; display:flex; align-items:center; gap:0.4rem;"><i data-lucide="target" style="width:16px;height:16px;"></i> Learning Objectives</h4>
                          <p style="white-space:pre-wrap; margin:0; font-size:0.95rem; color:var(--text-main); line-height:1.5;">${window.formatMarkdown(p.objectives)}</p>
                      </div>` : ''}
                      
                      ${p.activities ? `
                      <div style="margin-top:1rem; padding:1rem; background:#fefce8; border-left:4px solid #eab308; border-radius:4px;">
                          <h4 style="font-size:0.9rem; font-weight:600; color:#a16207; margin:0 0 0.5rem 0; display:flex; align-items:center; gap:0.4rem;"><i data-lucide="activity" style="width:16px;height:16px;"></i> Key Activities</h4>
                          <p style="white-space:pre-wrap; margin:0; font-size:0.95rem; color:var(--text-main); line-height:1.5;">${window.formatMarkdown(p.activities)}</p>
                      </div>` : ''}
                      
                      <div style="display:grid; grid-template-columns: 1fr 1fr; gap:1rem; margin-top:1rem;">
                          ${p.materials ? `
                          <div style="padding:1rem; background:#f1f5f9; border-left:4px solid #64748b; border-radius:4px;">
                              <h4 style="font-size:0.9rem; font-weight:600; color:#334155; margin:0 0 0.5rem 0; display:flex; align-items:center; gap:0.4rem;"><i data-lucide="package" style="width:16px;height:16px;"></i> Materials</h4>
                              <p style="white-space:pre-wrap; margin:0; font-size:0.9rem; color:var(--text-main); line-height:1.5;">${window.formatMarkdown(p.materials)}</p>
                          </div>` : ''}
                          
                          ${p.assessment ? `
                          <div style="padding:1rem; background:#f0fdf4; border-left:4px solid #22c55e; border-radius:4px;">
                              <h4 style="font-size:0.9rem; font-weight:600; color:#166534; margin:0 0 0.5rem 0; display:flex; align-items:center; gap:0.4rem;"><i data-lucide="check-circle" style="width:16px;height:16px;"></i> Assessment</h4>
                              <p style="white-space:pre-wrap; margin:0; font-size:0.9rem; color:var(--text-main); line-height:1.5;">${window.formatMarkdown(p.assessment)}</p>
                          </div>` : ''}
                      </div>
                  </div>
              `;
          });
          html += '</div>';
        return html;
        
    } catch (err) {
        console.error("Error loading lesson plans:", err);
        return `<div class="empty-state" style="color:var(--error); padding:2rem; text-align:center;">Failed to load lesson plans.</div>`;
    }
}

window.switchMarksTerm = async function (v128) {
  const v129 = document.getElementById("child-tab-content");
  const v130 = v129.querySelector(".view-header")?.outerHTML || "";
  v129.innerHTML = v130 + "<div class=\"spinner-wrap\"><div class=\"spinner\"></div></div>";
  const v131 = await renderMarks(v128);
  v129.innerHTML = v130 + v131;
  if (window.lucide) {
    lucide.createIcons();
  }
};
async function renderMessages() {
  if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
  const {
    data: v132,
    error: v133
  } = await v1.from("messages").select("*").order("created_at", {
    ascending: false
  }).limit(50);
  if (v133) {
    console.error("Load messages error:", v133);
    return "<p style=\"padding:2rem; text-align:center; color:var(--text-muted);\">Error loading messages.</p>";
  }
  const filteredMsgs = (v132 || []).filter(m => isTargetedToChild(m.target_type, m.target_value, (m.subject || '') + ' ' + (m.body || ''), selectedChild));
  if (!filteredMsgs || !filteredMsgs.length) {
    return "<p style=\"padding:2rem; text-align:center; color:var(--text-muted);\">No notices found.</p>";
  }
  window.parentMessages = filteredMsgs;
  const v134 = [...new Set(filteredMsgs.map(v136 => v136.sender_id).filter(Boolean))];
  const v135 = v134.length > 0 ? await fetchProfileMap(v134) : {};
  return "<div style=\"padding:1rem; display:flex; flex-direction:column; gap:1rem;\">\n        " + filteredMsgs.map(v137 => {
    const v138 = v135[v137.sender_id] || "School Office";
    const v139 = window.formatDateLabel(v137.created_at.split("T")[0]) + " " + new Date(v137.created_at).toLocaleTimeString("en-NP", {
      hour: "2-digit",
      minute: "2-digit"
    });
    return "\n                <div class=\"card\" onclick=\"window.viewParentMessageDetail('" + v137.id + "')\" style=\"padding:1.25rem; border-left:4px solid var(--primary); cursor:pointer; position:relative; transition:all 0.15s ease;\" onmouseover=\"this.style.transform='translateY(-2px)'; this.style.boxShadow='var(--shadow-md)';\" onmouseout=\"this.style.transform='none'; this.style.boxShadow='var(--shadow-sm)';\">\n                    <div style=\"display:flex; justify-content:space-between; margin-bottom:0.5rem; flex-wrap:wrap; gap:0.25rem;\">\n                        <span style=\"font-size:0.65rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;\">From: " + escapeHtml(v138) + "</span>\n                        <span style=\"font-size:0.65rem; color:var(--text-muted);\">" + v139 + "</span>\n                    </div>\n                    <h4 style=\"margin:0.25rem 0; font-weight:800; color:var(--text-main);\">" + escapeHtml(v137.subject) + "</h4>\n                    <p style=\"font-size:0.85rem; color:var(--text-main); margin-top:0.5rem; white-space:pre-wrap; word-break:break-word; line-height:1.5; max-height:4.5em; display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical; overflow:hidden; text-overflow:ellipsis;\">" + escapeHtml(v137.body) + "</p>\n                    <div style=\"text-align:right; margin-top:0.65rem; font-size:0.72rem; color:var(--primary); font-weight:700; display:flex; align-items:center; justify-content:flex-end; gap:0.25rem;\">\n                        <span>Read Full Message</span>\n                        <i data-lucide=\"arrow-right\" style=\"width:12px; height:12px;\"></i>\n                    </div>\n                </div>\n            ";
  }).join("") + "\n    </div>";
}
window.viewParentMessageDetail = function (v140) {
  if (!window.parentMessages) {
    return;
  }
  const v141 = window.parentMessages.find(v146 => String(v146.id) === String(v140));
  if (!v141) {
    return;
  }
  const v142 = new Date(v141.created_at);
  const v143 = v142.toLocaleTimeString("en-NP", {
    hour: "2-digit",
    minute: "2-digit"
  });
  const v144 = formatDateLabel(v141.created_at ? v141.created_at.split("T")[0] : "") + " " + v143;
  let v145 = "School Office";
  try {
    const v147 = document.querySelector("[onclick=\"window.viewParentMessageDetail('" + v140 + "')\"]");
    if (v147) {
      const v148 = v147.querySelector("span");
      if (v148) {
        v145 = v148.innerText.replace(/^From:\s*/i, "").trim();
      }
    }
  } catch (v149) {}
  openModal("\n        <div class=\"message-detail-modal\" style=\"padding: 0.25rem;\">\n            <div style=\"display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:0.75rem; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;\">\n                <h2 style=\"font-size:1.15rem; font-weight:800; margin:0; color:var(--text-main);\">Notice Details</h2>\n                \n                <!-- Dynamic Font Zoom Controls -->\n                <div class=\"zoom-controls\" style=\"display:flex; gap:0.35rem; align-items:center; background:#f1f5f9; padding:0.25rem 0.5rem; border-radius:20px; box-shadow:inset 0 1px 2px rgba(0,0,0,0.05);\">\n                    <span style=\"font-size:0.7rem; font-weight:700; color:var(--text-muted); margin-right:4px;\">Zoom:</span>\n                    <button class=\"btn btn-ghost\" onclick=\"window.zoomParentMessageBody(-15)\" style=\"width:26px; height:26px; padding:0; border-radius:50%; background:white; font-weight:800; font-size:0.85rem; min-height:0; display:flex; align-items:center; justify-content:center; border:1px solid #e2e8f0; color:var(--text-main);\" title=\"Zoom Out\">-</button>\n                    <span id=\"parent-zoom-level-text\" style=\"font-size:0.75rem; font-weight:700; color:var(--primary); min-width:36px; text-align:center;\">100%</span>\n                    <button class=\"btn btn-ghost\" onclick=\"window.zoomParentMessageBody(15)\" style=\"width:26px; height:26px; padding:0; border-radius:50%; background:white; font-weight:800; font-size:0.85rem; min-height:0; display:flex; align-items:center; justify-content:center; border:1px solid #e2e8f0; color:var(--text-main);\" title=\"Zoom In\">+</button>\n                    <button class=\"btn btn-ghost\" onclick=\"window.resetParentMessageZoom()\" style=\"font-size:0.65rem; font-weight:700; padding:0 0.5rem; height:26px; border-radius:13px; background:white; border:1px solid #e2e8f0; color:var(--text-muted); min-height:0; display:flex; align-items:center; justify-content:center; margin-left:4px;\" title=\"Reset font size\">Reset</button>\n                </div>\n            </div>\n            \n            <div style=\"background:#f8fafc; padding:0.75rem; border-radius:12px; margin-bottom:1rem; border:1px solid #e2e8f0;\">\n                <div style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;\">\n                    <div>\n                        <div style=\"font-size:0.75rem; font-weight:700; color:var(--text-muted); text-transform:uppercase;\">From: " + escapeHtml(v145) + "</div>\n                    </div>\n                    <div style=\"font-size:0.7rem; color:var(--text-muted); font-weight:500;\">" + v144 + "</div>\n                </div>\n            </div>\n            \n            <h3 style=\"font-size:1.1rem; font-weight:800; margin-bottom:0.75rem; color:var(--text-main); line-height:1.4;\">" + escapeHtml(v141.subject) + "</h3>\n            \n            <div id=\"parent-msg-detail-body\" style=\"font-size:0.95rem; color:var(--text-main); white-space:pre-wrap; word-break:break-word; line-height:1.6; padding:0.75rem; border:1px solid #e2e8f0; border-radius:8px; background:white; transition: font-size 0.1s ease-out; box-shadow:inset 0 1px 2px rgba(0,0,0,0.02);\">" + escapeHtml(v141.body) + "</div>\n        </div>\n    ");
  window.currentParentMsgZoom = 100;
  window.zoomParentMessageBody = function (v150) {
    const v151 = document.getElementById("parent-msg-detail-body");
    const v152 = document.getElementById("parent-zoom-level-text");
    if (!v151) {
      return;
    }
    window.currentParentMsgZoom = Math.min(220, Math.max(70, window.currentParentMsgZoom + v150));
    v151.style.fontSize = window.currentParentMsgZoom / 100 * 0.95 + "rem";
    if (v152) {
      v152.innerText = window.currentParentMsgZoom + "%";
    }
  };
  window.resetParentMessageZoom = function () {
    const v153 = document.getElementById("parent-msg-detail-body");
    const v154 = document.getElementById("parent-zoom-level-text");
    if (!v153) {
      return;
    }
    window.currentParentMsgZoom = 100;
    v153.style.fontSize = "0.95rem";
    if (v154) {
      v154.innerText = "100%";
    }
  };
};

// -------------------------------------------------------------
// COMPLAINTS
// -------------------------------------------------------------
async function renderComplaints() {
  const { data: pastComplaints, error } = await v1.from('parent_complaints')
      .select('*')
      .eq('student_id', selectedChild.id)
      .order('created_at', { ascending: false });

  if (error) {
      console.error("Error loading complaints:", error);
  }

  let complaintsHtml = '';
  if (pastComplaints && pastComplaints.length > 0) {
      complaintsHtml = pastComplaints.map(c => `
          <div style="background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:1rem; margin-bottom:1rem; box-shadow:0 1px 2px rgba(0,0,0,0.05);">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
                  <span style="font-size:0.75rem; font-weight:700; color:var(--primary); text-transform:uppercase;">${escapeHtml(c.category)}</span>
                  <span style="font-size:0.7rem; font-weight:600; padding:0.2rem 0.5rem; border-radius:999px; background:${c.status === 'Resolved' ? '#dcfce7' : '#fef3c7'}; color:${c.status === 'Resolved' ? '#16a34a' : '#d97706'};">
                      ${c.status}
                  </span>
              </div>
              <p style="font-size:0.85rem; color:#334155; margin-bottom:0.5rem;">${escapeHtml(c.message)}</p>
              <div style="font-size:0.7rem; color:var(--text-muted); text-align:right;">
                  📅 ${formatDateLabel(c.created_at ? c.created_at.split('T')[0] : '')} ${new Date(c.created_at).toLocaleTimeString('en-NP', { hour: '2-digit', minute: '2-digit' })}
              </div>
          </div>
      `).join('');
  } else {
      complaintsHtml = `<p style="padding:2rem; text-align:center; color:var(--text-muted); font-size:0.85rem;">You haven't submitted any complaints yet.</p>`;
  }

  return `
      <div style="padding:1rem;">
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:1.25rem; margin-bottom:2rem;">
              <h3 style="font-size:0.9rem; font-weight:600; margin-bottom:1rem; color:#1e293b;">Submit to Administration</h3>
              <div class="form-group">
                  <label class="form-label">Category</label>
                  <select id="complaint-category" class="form-input">
                      <option value="School">General School Issue</option>
                      <option value="Teacher">Teacher / Academic</option>
                      <option value="Administration">Administration / Fees</option>
                      <option value="Other">Other</option>
                  </select>
              </div>
              <div class="form-group">
                  <label class="form-label">Your Message</label>
                  <textarea id="complaint-message" class="form-input" rows="4" placeholder="Please describe your suggestion or issue in detail..." style="resize:vertical;"></textarea>
              </div>
              <button class="btn btn-primary btn-block" onclick="window.submitComplaint()" style="display:flex; justify-content:center; gap:0.5rem;">
                  <i data-lucide="send" style="width:16px; height:16px;"></i> Send to Admin
              </button>
          </div>

          <h3 style="font-size:0.9rem; font-weight:600; margin-bottom:1rem; color:#1e293b; display:flex; align-items:center; gap:0.5rem;">
              <i data-lucide="history" style="width:16px; height:16px; color:var(--text-muted);"></i>
              Past Submissions
          </h3>
          ${complaintsHtml}
      </div>
  `;
}

window.submitComplaint = async function() {
  const category = document.getElementById("complaint-category").value;
  const message = document.getElementById("complaint-message").value.trim();
  
  if (!message) {
      alert("Please enter a message.");
      return;
  }

  const { error } = await v1.from('parent_complaints').insert([{
      student_id: selectedChild.id,
      parent_id: currentParent.id,
      category: category,
      message: message,
      status: 'Pending'
  }]);

  if (error) {
      console.error("Error submitting complaint:", error);
      alert("Failed to submit. Please try again.");
  } else {
      toast("Message sent securely to Admin!");
      window.switchTab("complaints"); // reload tab
  }
};

async function renderRoutine() {
  try {
    // Fetch assigned terms for this class ordered by most recently updated/created exam routine first
    const { data: publishedExams } = await v1.from("routines").select("term, updated_at, created_at").eq("class", selectedChild.class).eq("routine_type", "Exam").order("updated_at", { ascending: false });
    const assignedTerms = [];
    (publishedExams || []).forEach(r => {
      if (r.term && !assignedTerms.includes(r.term)) assignedTerms.push(r.term);
    });
    
    let termOptionsHtml = "";
    if (assignedTerms.length > 0) {
      if (!selectedRoutineTerm || selectedRoutineTerm === "All" || selectedRoutineTerm === "Regular" || !assignedTerms.includes(selectedRoutineTerm)) {
        selectedRoutineTerm = assignedTerms[0]; // Select recently updated term first
      }
      termOptionsHtml = assignedTerms.map(t => `<option value="${t}" ${selectedRoutineTerm === t ? 'selected' : ''}>${t}</option>`).join('');
    } else {
      termOptionsHtml = `<option value="">No Exam Schedule Uploaded</option>`;
    }

    const v155 = "\n        <div style=\"padding: 1rem; background: #f1f5f9; margin-bottom: 1rem; border-radius: 0.75rem;\">\n            <label class=\"form-label\" style=\"font-size: 0.7rem;\">Routine Type</label>\n            <select id=\"parent-routine-type\" class=\"form-input\" onchange=\"window._changeParentRoutine(this.value)\">\n                <option value=\"Class\" " + (selectedRoutineType === "Class" ? "selected" : "") + ">Standard Class Routine</option>\n                <option value=\"Exam\" " + (selectedRoutineType === "Exam" ? "selected" : "") + ">Exam Schedule</option>\n            </select>\n" + (selectedRoutineType === "Exam" ? "\n            <label class=\"form-label\" style=\"font-size: 0.7rem; margin-top:0.5rem;\">Assigned Exam Term</label>\n            <select id=\"parent-routine-term\" class=\"form-input\" onchange=\"window._changeParentRoutineTerm(this.value)\">\n                " + termOptionsHtml + "\n            </select>\n" : "") + "        </div>\n    ";

    let v156 = v1.from("routines").select("*").eq("class", selectedChild.class).eq("routine_type", selectedRoutineType);
    if (selectedRoutineType === "Exam" && selectedRoutineTerm) {
      v156 = v156.eq("term", selectedRoutineTerm);
    }
    const { data: v157, error: v158 } = await v156.order("updated_at", { ascending: false });
    if (v158) throw v158;

    let v159 = "";
    if (!v157 || v157.length === 0) {
      v159 = "<p style=\"text-align:center; padding:2rem; color:var(--text-muted);\">No " + selectedRoutineType + " routine uploaded for Class " + selectedChild.class + ".</p>";
    } else {
      v159 = v157.map(v160 => {
        const v161 = v160.routine_data || {};
        const isExam = v160.routine_type === "Exam";
        
        if (isExam) {
          // EXAM ROUTINE RENDERING (Date, Day, Subject)
          let daysList = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
          const keys = Object.keys(v161).filter(k => k !== "_notice" && v161[k] && v161[k].length > 0);
          if (keys.length > 0 && !keys.some(k => ["Sunday", "Monday", "Tuesday"].includes(k))) {
            daysList = keys;
          }

          let globalTime = "";
          let examRowsHtml = "";

          daysList.forEach(day => {
            const items = v161[day] || [];
            if (items.length === 0) return;

            const groupedByDate = {};

            items.forEach(item => {
              let subjName = item;
              let dateStr = "";
              let timeStr = "";

              if (item.includes(" | ")) {
                const parts = item.split(" | ");
                subjName = parts[0];
                dateStr = parts[1] || "";
                timeStr = parts[2] || "";
                if (timeStr && !globalTime) globalTime = timeStr;
              }

              const key = dateStr || "nodate";
              if (!groupedByDate[key]) {
                let actualDay = day;
                if (dateStr && window.NepaliFunctions) {
                    try {
                        const extractedDay = window.NepaliFunctions.BS.GetFullDay(dateStr);
                        if (extractedDay) actualDay = extractedDay;
                    } catch (e) {
                        console.error(e);
                    }
                }
                groupedByDate[key] = { dateStr, actualDay, subjectsWithTime: [] };
              }
              
              const subjDisplay = subjName;
              groupedByDate[key].subjectsWithTime.push(subjDisplay);
            });

            Object.values(groupedByDate).forEach(group => {
              const combinedSubj = group.subjectsWithTime.join(" / ");
              examRowsHtml += `<tr>
                <td style="border:1px solid #000; padding:0.5rem; font-size:0.9rem;">${escapeHtml(group.dateStr)}</td>
                <td style="border:1px solid #000; padding:0.5rem; font-weight:bold; font-size:0.9rem;">${escapeHtml(group.actualDay)}</td>
                <td style="border:1px solid #000; padding:0.5rem; font-weight:600; font-size:0.9rem;">${escapeHtml(combinedSubj)}</td>
              </tr>`;
            });
          });

          if (!examRowsHtml) {
            examRowsHtml = `<tr><td colspan="3" style="border:1px solid #000; padding:1rem; color:#64748b;">No exam subjects scheduled yet.</td></tr>`;
          }

          const noticeHtml = v161._notice ? `<div style="margin-top:1.25rem; padding:0.75rem; background:#fff1f2; border:1px solid #fecdd3; border-radius:6px; font-size:0.9rem; font-weight:600; color:#b91c1c; text-align:center;">📌 Notice: ${escapeHtml(v161._notice)}</div>` : "";

          return `
              <div class="card" style="margin-bottom: 2rem; padding: 1.5rem; background: #fff; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); border: 1px solid #e2e8f0; font-family: 'Times New Roman', serif;">
                  <div style="text-align:center; margin-bottom: 1.25rem; padding-bottom: 0.75rem; border-bottom: 2px solid #000;">
                      <h2 style="color:#000; margin:0 0 0.25rem 0; font-weight:800; font-size:1.35rem; text-transform:uppercase;">Holy Garden English Secondary School</h2>
                      <p style="margin:0 0 0.4rem 0; font-size:0.9rem; font-weight:600; color:#333;">Byasi, Bhaktapur-2</p>
                      <h3 style="color:#000; margin:0; font-size:1.15rem; font-weight:700;">${escapeHtml(v160.title)}</h3>
                  </div>
                  ${globalTime ? `<p style="margin:0 0 0.75rem 0; font-weight:bold; font-size:1rem; color:#000;">Exam Time: ${escapeHtml(globalTime)}</p>` : ''}
                  <div style="overflow-x:auto;">
                      <table style="width:100%; border-collapse:collapse; border:2px solid #000; text-align:center; color:#000;">
                          <thead>
                              <tr style="background:#f1f5f9;">
                                  <th style="border:1px solid #000; padding:0.5rem; font-weight:bold; font-size:1rem;">Date</th>
                                  <th style="border:1px solid #000; padding:0.5rem; font-weight:bold; font-size:1rem;">Day</th>
                                  <th style="border:1px solid #000; padding:0.5rem; font-weight:bold; font-size:1rem;">Subject</th>
                              </tr>
                          </thead>
                          <tbody>
                              ${examRowsHtml}
                          </tbody>
                      </table>
                  </div>
                  ${noticeHtml}
              </div>
          `;
        } else {
          // CLASS ROUTINE MATRIX TABLE RENDERING (Days on Top, Periods/Time on Left)
          const weekDays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
          
          // Map of PeriodKey -> { pName, pTime, dayMap: { Sunday: subj, ... } }
          const periodMap = new Map();
          const periodOrder = [];

          weekDays.forEach(day => {
            const items = v161[day] || [];
            items.forEach((item, idx) => {
              let pName = "";
              let subjName = item;
              let timeStr = "";

              if (item.includes(" | ")) {
                const parts = item.split(" | ");
                pName = parts[0] || ((idx + 1) + (idx === 0 ? "st" : idx === 1 ? "nd" : idx === 2 ? "rd" : "th"));
                subjName = parts[1] || parts[0];
                timeStr = parts[2] || "";
              } else {
                pName = (idx + 1) + (idx === 0 ? "st" : idx === 1 ? "nd" : idx === 2 ? "rd" : "th");
              }

              const pKey = pName.trim().toLowerCase();
              if (!periodMap.has(pKey)) {
                periodMap.set(pKey, { pName, pTime: timeStr, dayMap: {} });
                periodOrder.push(pKey);
              }
              const entry = periodMap.get(pKey);
              if (timeStr && !entry.pTime) entry.pTime = timeStr;
              entry.dayMap[day] = subjName;
            });
          });

          // Sort periodOrder logically: Morning Class -> 1st -> ... -> 10th -> Evening -> Extra
          const STANDARD_RANKS = {
            "morning class": 0, "morning": 0,
            "1st": 1, "1st period": 1, "2nd": 2, "2nd period": 2, "3rd": 3, "3rd period": 3, "4th": 4, "4th period": 4, "5th": 5, "5th period": 5,
            "6th": 6, "6th period": 6, "7th": 7, "7th period": 7, "8th": 8, "8th period": 8, "9th": 9, "9th period": 9, "10th": 10, "10th period": 10,
            "evening class": 90, "evening": 90, "extra class": 95, "extra": 95
          };
          periodOrder.sort((a, b) => (STANDARD_RANKS[a] ?? 50) - (STANDARD_RANKS[b] ?? 50));

          let matrixRowsHtml = "";
          periodOrder.forEach(pKey => {
            const entry = periodMap.get(pKey);
            let displayPName = entry.pName.replace(/\s*period\s*/gi, "").trim();
            if (!displayPName) displayPName = entry.pName;

            const periodLabel = entry.pTime 
              ? `<strong>${escapeHtml(displayPName)}</strong><br><span style="font-size:0.75rem; color:#475569; font-weight:normal;">${escapeHtml(entry.pTime)}</span>`
              : `<strong>${escapeHtml(displayPName)}</strong>`;

            matrixRowsHtml += `<tr>
              <td style="border:1px solid #000; padding:0.6rem; background:#f8fafc; font-size:0.85rem; vertical-align:middle; min-width:110px;">${periodLabel}</td>
              ${weekDays.map(d => `<td style="border:1px solid #000; padding:0.6rem; font-weight:600; font-size:0.85rem; vertical-align:middle;">${escapeHtml(entry.dayMap[d] || "-")}</td>`).join('')}
            </tr>`;
          });

          if (!matrixRowsHtml) {
            matrixRowsHtml = `<tr><td colspan="7" style="border:1px solid #000; padding:1.2rem; color:#64748b;">No periods assigned yet for Class ${escapeHtml(selectedChild.class)}.</td></tr>`;
          }

          const noticeHtml = v161._notice ? `<div style="margin-top:1.25rem; padding:0.75rem; background:#fff1f2; border:1px solid #fecdd3; border-radius:6px; font-size:0.9rem; font-weight:600; color:#b91c1c; text-align:center;">📌 Notice: ${escapeHtml(v161._notice)}</div>` : "";

          return `
              <div class="card" style="margin-bottom: 2rem; padding: 1.5rem; background: #fff; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); border: 1px solid #e2e8f0; font-family: 'Times New Roman', serif;">
                  <div style="text-align:center; margin-bottom: 1.25rem; padding-bottom: 0.75rem; border-bottom: 2px solid #000;">
                      <h2 style="color:#000; margin:0 0 0.25rem 0; font-weight:800; font-size:1.35rem; text-transform:uppercase;">Holy Garden English Secondary School</h2>
                      <p style="margin:0 0 0.4rem 0; font-size:0.9rem; font-weight:600; color:#333;">Byasi, Bhaktapur-2</p>
                      <h3 style="color:#000; margin:0; font-size:1.15rem; font-weight:700;">Class ${escapeHtml(selectedChild.class)} Weekly Routine</h3>
                  </div>
                  <div style="overflow-x:auto;">
                      <table style="width:100%; border-collapse:collapse; border:2px solid #000; text-align:center; color:#000;">
                          <thead>
                              <tr style="background:#f1f5f9;">
                                  <th style="border:1px solid #000; padding:0.6rem; font-weight:bold; font-size:0.9rem; background:#e2e8f0; width:120px;">Period / Time</th>
                                  <th style="border:1px solid #000; padding:0.6rem; font-weight:bold; font-size:0.9rem;">Sunday</th>
                                  <th style="border:1px solid #000; padding:0.6rem; font-weight:bold; font-size:0.9rem;">Monday</th>
                                  <th style="border:1px solid #000; padding:0.6rem; font-weight:bold; font-size:0.9rem;">Tuesday</th>
                                  <th style="border:1px solid #000; padding:0.6rem; font-weight:bold; font-size:0.9rem;">Wednesday</th>
                                  <th style="border:1px solid #000; padding:0.6rem; font-weight:bold; font-size:0.9rem;">Thursday</th>
                                  <th style="border:1px solid #000; padding:0.6rem; font-weight:bold; font-size:0.9rem;">Friday</th>
                              </tr>
                          </thead>
                          <tbody>
                              ${matrixRowsHtml}
                          </tbody>
                      </table>
                  </div>
                  ${noticeHtml}
              </div>
          `;
        }
      }).join("");
    }
    return v155 + v159;
  } catch (err) {
    console.error("renderRoutine error:", err);
    return `<div style="padding:2rem; text-align:center; color:var(--error);">Failed to load routine schedule.</div>`;
  }
}
window._changeParentRoutine = async v185 => {
  selectedRoutineType = v185;
  const v186 = document.getElementById("child-tab-content");
  if (v186) {
    const v187 = v186.querySelector(".view-header")?.outerHTML || "";
    v186.innerHTML = v187 + (await renderRoutine());
    lucide.createIcons();
  }
};
window._changeParentRoutineTerm = async val => {
  selectedRoutineTerm = val;
  const v186 = document.getElementById("child-tab-content");
  if (v186) {
    const v187 = v186.querySelector(".view-header")?.outerHTML || "";
    v186.innerHTML = v187 + (await renderRoutine());
    lucide.createIcons();
  }
};
async function renderLeave() {
  const {
    data: v188
  } = await v1.from("leave_applications").select("*").eq("student_id", selectedChild.id).order("created_at", {
    ascending: false
  }).limit(5);
  const v189 = "\n        <div style=\"margin-top:2rem;\">\n            <h3 style=\"margin-bottom:1rem; font-size:1.1rem; font-weight:700;\">Application History</h3>\n            " + ((v188 || []).map(v191 => {
    const v192 = {
      Pending: "#f59e0b",
      Approved: "#10b981",
      Rejected: "#ef4444"
    };
    const v193 = v192[v191.status] || "#94a3b8";
    return "\n                    <div class=\"card\" style=\"margin-bottom:0.75rem; border-left:4px solid " + v193 + "; padding: 1rem;\">\n                        <div style=\"display:flex; justify-content:space-between; align-items:flex-start;\">\n                            <div style=\"flex:1; margin-right: 1rem;\">\n                                <div style=\"font-weight:700; font-size:0.9rem;\">" + formatDateLabel(v191.start_date) + " to " + formatDateLabel(v191.end_date) + "</div>\n                                <div style=\"font-size:0.8rem; color:var(--text-muted); margin-top:0.4rem; line-height:1.4;\">" + escapeHtml(v191.reason) + "</div>\n                            </div>\n                            <span style=\"font-size:0.65rem; font-weight:800; color:" + v193 + "; background:" + v193 + "11; padding:4px 8px; border-radius:6px; border:1px solid " + v193 + "33;\">" + v191.status.toUpperCase() + "</span>\n                        </div>\n                    </div>\n                ";
  }).join("") || "<p style=\"text-align:center; color:var(--text-muted); font-size:0.85rem; padding:2rem; background:#f8fafc; border-radius:1rem;\">No previous applications.</p>") + "\n        </div>\n    ";
  const v190 = "\n        <div style=\"padding:1rem;\">\n            <h3 style=\"font-size:1.1rem; font-weight:700;\">Request Leave</h3>\n            <form id=\"leave-form\" class=\"card\" style=\"padding:1.5rem; margin-top:1rem;\">\n                <div class=\"form-group\">\n                    <label class=\"form-label\">Start Date</label>\n                    <input type=\"text\" id=\"l-start\" class=\"form-input nepali-date-picker\" required readonly>\n                </div>\n                <div class=\"form-group\">\n                    <label class=\"form-label\">End Date</label>\n                    <input type=\"text\" id=\"l-end\" class=\"form-input nepali-date-picker\" required readonly>\n                </div>\n                <div class=\"form-group\">\n                    <label class=\"form-label\">Reason</label>\n                    <textarea id=\"l-reason\" class=\"form-input\" placeholder=\"Why is this leave required?\" required style=\"min-height:100px;\"></textarea>\n                </div>\n                <button type=\"submit\" class=\"btn btn-primary btn-block\">Submit Application</button>\n            </form>\n            " + v189 + "\n        </div>\n    ";
  return v190;
}
async function handleLeaveSubmit(v194) {
  v194.preventDefault();
  const v195 = document.getElementById("l-start").value;
  const v196 = document.getElementById("l-end").value;
  const v197 = document.getElementById("l-reason").value;
  try {
    toast("Finding Homeroom Teacher...", 3000);
    const v198 = await fetchHomeroomTeacher(selectedChild.class);
    if (!v198) {
      toast("No Homeroom Teacher assigned to this class yet.");
      return;
    }
    const v199 = window.NepaliFunctions ? window.NepaliFunctions.BS2AD(v195) : v195;
    const v200 = window.NepaliFunctions ? window.NepaliFunctions.BS2AD(v196) : v196;
    const {
      error: v201
    } = await v1.from("leave_applications").insert({
      student_id: selectedChild.id,
      parent_id: currentParent.id,
      target_teacher_id: v198.id,
      start_date: v199,
      end_date: v200,
      reason: v197,
      status: "Pending"
    });
    if (v201) {
      throw v201;
    }
    toast("✅ Application sent!");
    loadTabContent();
  } catch (v202) {
    console.error("Leave Request Error:", v202);
    toast("Failed: " + (v202.message || "Submission error"));
  }
}
async function renderAccount() {
  const {
    data: v203
  } = await v1.from("fees").select("*").eq("student_id", selectedChild.id).order("created_at", {
    ascending: false
  }).limit(30);
  let v204 = 0;
  v203?.forEach(v205 => {
    v204 += (v205.total_fee || 0) - (v205.paid_amount || 0);
  });
  return "\n        <div style=\"padding:1rem;\">\n            <div class=\"card\" style=\"background:var(--primary-light); text-align:center; padding:2rem; border-radius:1.5rem;\">\n                <div style=\"font-weight:800; font-size:0.75rem; color:var(--primary); text-transform:uppercase;\">TOTAL OUTSTANDING</div>\n                <h1 style=\"font-size:2.5rem; margin:0.5rem 0; color:#dc2626;\">Rs. " + v204 + "</h1>\n            </div>\n            \n            <h4 style=\"margin:1.5rem 0 0.75rem 0;\">Fee History</h4>\n            " + (v203 || []).map(v206 => "\n                <div class=\"card\" style=\"margin-bottom:0.75rem; padding:1rem; border-left:4px solid " + (v206.total_fee - v206.paid_amount > 0 ? "#ef4444" : "#10b981") + ";\">\n                    <div style=\"display:flex; justify-content:space-between; align-items:center;\">\n                        <div>\n                            <div style=\"font-weight:700;\">" + escapeHtml(v206.term_or_month) + "</div>\n                            <small style=\"color:var(--text-muted);\">Due: " + (v206.due_date ? formatDateLabel(v206.due_date) : "N/A") + "</small>\n                        </div>\n                        <div style=\"text-align:right;\">\n                            <div style=\"font-weight:800;\">Rs. " + (v206.total_fee - v206.paid_amount) + "</div>\n                            <small style=\"color:var(--text-muted);\">Total: " + v206.total_fee + "</small>\n                        </div>\n                    </div>\n                </div>\n            ").join("") + "\n\n\n            " + (v204 > 0 ? "\n                <div style=\"margin-top:1.5rem; background:#fef3c7; border:1px solid #fcd34d; border-radius:1rem; padding:1.5rem; text-align:center;\">\n                    <div style=\"font-weight:800; color:#92400e; font-size:1rem; margin-bottom:1rem;\">Pay Online via QR</div>\n                    <img src=\"./fonepay_qr.jpg\" style=\"width:200px; max-width:100%; height:auto; border-radius:12px; box-shadow:0 4px 6px -1px rgba(0,0,0,0.1); border:4px solid white; margin:0 auto;\" alt=\"Fonepay QR\">\n                    <div style=\"font-size:0.8rem; color:#78350f; margin-top:1rem; line-height:1.4;\">\n                        Please scan the QR code to clear your outstanding due of <strong>Rs. " + v204 + "</strong>.\n                        <br><br>\n                        <em>Note: Please save the payment screenshot and send it to the school office for immediate bill clearance.</em>\n                    </div>\n                </div>\n            " : "<div class=\"badge-success\" style=\"text-align:center; padding:1rem; border-radius:1rem; margin-top:1rem;\">All dues are clear!</div>") + "\n        </div>\n    ";
}
window._payWithEsewa = function (v207) {
  toast("Online payment is not available yet. Please pay at the school office.");
};
function verifyEsewaPayment() {}
async function renderReceipts() {
  const {
    data: v208
  } = await v1.from("fees").select("*").eq("student_id", selectedChild.id).order("created_at", {
    ascending: false
  });
  const v209 = (v208 || []).filter(v210 => v210.paid_amount > 0);
  return "\n        <div style=\"padding:1rem;\">\n            <h3 style=\"margin-top:0;\">Payment Receipts</h3>\n            " + (v209.length ? v209.map(v211 => "\n                <div class=\"card\" style=\"margin-bottom:1rem; padding:1.25rem; border:2px dashed #cbd5e1; background:#fdfdfd;\">\n                    <div style=\"display:flex; justify-content:space-between; align-items:center;\">\n                        <div>\n                            <div style=\"font-weight:800; color:var(--primary);\">" + v211.term_or_month + "</div>\n                            <small style=\"color:var(--text-muted);\">" + formatDateLabel(v211.created_at.split("T")[0]) + "</small>\n                        </div>\n                        <div style=\"text-align:right;\">\n                            <div style=\"font-size:1.2rem; font-weight:900; color:#16a34a;\">Rs. " + v211.paid_amount + "</div>\n                            <div style=\"font-size:0.6rem; font-weight:800; color:#10b981; background:#dcfce7; padding:2px 6px; border-radius:4px; display:inline-block;\">PAID</div>\n                        </div>\n                    </div>\n                </div>\n            ").join("") : "<p style=\"text-align:center; color:var(--text-muted); padding:2rem;\">No paid receipts found.</p>") + "\n        </div>\n    ";
}
let notifChannel = null;
async function updateBadges() {
  try {
    if (!currentParent || !myChildren || myChildren.length === 0) return;
    const parentChildIds = [...new Set(myChildren.map(c => c.id).filter(Boolean))];
    const parentClasses = [...new Set(myChildren.map(c => c.class).filter(Boolean))];
    if (parentChildIds.length === 0) return;
    const lastMsgRead = localStorage.getItem("msg_last_read_" + currentParent.id) || "1970-01-01";
    const { data: msgData } = await v1.from("messages").select("id, target_type, target_value, subject, body, created_at").gt("created_at", lastMsgRead).limit(100);

    const unreadMsgs = (msgData || []).filter(m => isTargetedToParent(m.target_type, m.target_value, (m.subject || '') + ' ' + (m.body || ''), myChildren));
    const msgBadgeEl = document.getElementById("msg-badge");
    if (msgBadgeEl) {
      msgBadgeEl.style.display = unreadMsgs.length > 0 ? "block" : "none";
    }
    myChildren.forEach(child => {
      const dotEl = document.getElementById("dot-" + child.id);
      if (dotEl) {
        const hasMsg = (msgData || []).some(m => m.created_at > lastMsgRead && isTargetedToChild(m.target_type, m.target_value, (m.subject || '') + ' ' + (m.body || ''), child));
        dotEl.style.display = hasMsg ? "block" : "none";
      }
    });

    const lastLeaveRead = localStorage.getItem("leave_last_read_" + currentParent.id) || "1970-01-01";
    const { data: leaveData } = await v1.from("leave_applications").select("id, student_id, created_at").in("student_id", parentChildIds);
    const unreadLeaves = (leaveData || []).filter(l => l.created_at > lastLeaveRead);
    const leaveBadgeEl = document.getElementById("leave-badge");
    if (leaveBadgeEl) {
      leaveBadgeEl.style.display = unreadLeaves && unreadLeaves.length > 0 ? "block" : "none";
    }

    if (selectedChild) {
      const selectedChildHasMsg = (msgData || []).some(m => m.created_at > lastMsgRead && isTargetedToChild(m.target_type, m.target_value, (m.subject || '') + ' ' + (m.body || ''), selectedChild));
      const dashMsgBadge = document.getElementById("dash-msg-badge-" + selectedChild.id);
      if (dashMsgBadge) {
        dashMsgBadge.style.display = selectedChildHasMsg ? "block" : "none";
      }
      const selectedChildHasLeave = unreadLeaves.some(l => l.student_id === selectedChild.id);
      const dashLeaveBadge = document.getElementById("dash-leave-badge-" + selectedChild.id);
      if (dashLeaveBadge) {
        dashLeaveBadge.style.display = selectedChildHasLeave ? "block" : "none";
      }
    }

    const lastNotifRead = localStorage.getItem("global_notif_last_read_" + currentParent.id) || "1970-01-01";
    const { data: notifData } = await v1.from("notifications").select("id, target_type, target_value, title, body, created_at").gt("created_at", lastNotifRead).limit(100);
    const unreadNotifs = (notifData || []).filter(n => isTargetedToParent(n.target_type, n.target_value, (n.title || '') + ' ' + (n.body || ''), myChildren));
    const globalNotifBadgeEl = document.getElementById("global-notif-badge");
    if (globalNotifBadgeEl) {
      globalNotifBadgeEl.style.display = unreadNotifs.length > 0 ? "block" : "none";
    }
  } catch (err) {
    console.warn("updateBadges error", err);
  }
}
async function markMessagesAsRead() {
  try {
    localStorage.setItem("msg_last_read_" + currentParent.id, new Date().toISOString());
    updateBadges();
  } catch (v246) {
    console.error("Failed to mark messages as read", v246);
  }
}
async function markLeaveAsRead() {
  try {
    localStorage.setItem("leave_last_read_" + currentParent.id, new Date().toISOString());
    updateBadges();
  } catch (v247) {
    console.error("Failed to mark leave as read", v247);
  }
}
window.showNoticePopupModal = function(noticeObj) {
  if (!noticeObj) return;
  const title = noticeObj.subject || noticeObj.title || 'Notice from School';
  const body = noticeObj.body || '';
  const createdDate = noticeObj.created_at ? noticeObj.created_at.split('T')[0] : getLocalToday();
  const dateStr = window.formatDateLabel ? window.formatDateLabel(createdDate) : createdDate;
  const childName = selectedChild ? selectedChild.name : 'Your Child';
  const childClass = selectedChild ? selectedChild.class : '';

  const modalHtml = `
    <div style="padding: 0.5rem;">
      <div style="display:flex; align-items:center; gap:0.75rem; border-bottom: 2px solid #e2e8f0; padding-bottom: 0.75rem; margin-bottom: 1rem;">
        <div style="width:44px; height:44px; background: linear-gradient(135deg, #4f46e5, #3b82f6); color:white; border-radius:12px; display:flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow: 0 4px 6px -1px rgba(79, 70, 229, 0.2);">
          <i data-lucide="megaphone" style="width:22px; height:22px;"></i>
        </div>
        <div style="flex:1;">
          <span style="font-size:0.65rem; font-weight:800; color:var(--primary); text-transform:uppercase; letter-spacing:0.05em;">Notice For ${escapeHtml(childName)} ${childClass ? '(' + escapeHtml(childClass) + ')' : ''}</span>
          <h3 style="margin:0.25rem 0 0 0; font-size:1.1rem; font-weight:800; color:var(--text-main); line-height:1.3;">${escapeHtml(title)}</h3>
        </div>
      </div>
      <div style="background:#f8fafc; padding:1rem; border-radius:10px; border:1px solid #e2e8f0; margin-bottom:1.25rem; font-size:0.95rem; color:var(--text-main); white-space:pre-wrap; word-break:break-word; line-height:1.6; max-height: 45vh; overflow-y: auto; box-shadow: inset 0 1px 2px rgba(0,0,0,0.02);">
        ${escapeHtml(body)}
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span style="font-size:0.75rem; color:var(--text-muted); font-weight:600;">📅 ${dateStr}</span>
        <button class="btn btn-primary" onclick="closeModal()" style="padding:0.5rem 1.5rem; font-weight:700;">Got it</button>
      </div>
    </div>
  `;
  openModal(modalHtml);
  if (window.lucide) {
    lucide.createIcons();
  }
};

function initRealtime() {
  if (notifChannel) {
    v1.removeChannel(notifChannel);
  }
  if (!myChildren || myChildren.length === 0) return;

  notifChannel = v1.channel("parent-notifications")
  .on("postgres_changes", {
    event: "INSERT",
    schema: "public",
    table: "messages"
  }, v252 => {
    const msg = v252.new;
    if (isTargetedToParent(msg.target_type, msg.target_value, (msg.subject || '') + ' ' + (msg.body || ''), myChildren)) {
      lastFetch.messages = 0;
      playNotificationSound();
      toast("📬 New Notice: " + (msg.subject || 'Message received'));
      window.showNoticePopupModal(msg);
      updateBadges();
      if (currentTab === "messages") {
        loadTabContent();
      }
    }
  })
  .on("postgres_changes", {
    event: "INSERT",
    schema: "public",
    table: "notifications"
  }, payload => {
    const notif = payload.new;
    if (isTargetedToParent(notif.target_type, notif.target_value, (notif.title || '') + ' ' + (notif.body || ''), myChildren)) {
      playNotificationSound();
      toast("🔔 " + (notif.title || 'New Notification'));
      window.showNoticePopupModal(notif);
      updateBadges();
    }
  })
  .on("postgres_changes", {
    event: "UPDATE",
    schema: "public",
    table: "leave_applications"
  }, v255 => {
    const v256 = v255.new;
    const parentChildIds = myChildren.map(c => c.id);
    if (parentChildIds.includes(v256.student_id)) {
      lastFetch.leave = 0;
      toast("📋 Leave Application Updated: " + (v256.status || '').toUpperCase());
      updateBadges();
      if (currentTab === "leave") {
        loadTabContent();
      }
    }
  })
  .subscribe();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && notifChannel) {
    v1.removeChannel(notifChannel);
    notifChannel = null;
  } else if (document.visibilityState === "visible" && myChildren.length > 0) {
    initRealtime();
    updateBadges();
  }
});
window.openChangePasswordModal = function () {
  openModal("\n        <h2 style=\"margin-bottom: 1.5rem;\">Change Password</h2>\n        <form id=\"change-password-form\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">New Password</label>\n                <input type=\"password\" id=\"new-password\" class=\"form-input\" required minlength=\"6\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Confirm Password</label>\n                <input type=\"password\" id=\"confirm-password\" class=\"form-input\" required minlength=\"6\">\n            </div>\n            <button type=\"submit\" class=\"btn btn-primary btn-block\">Update Password</button>\n        </form>\n    ");
  document.getElementById("change-password-form").onsubmit = async v258 => {
    v258.preventDefault();
    const v259 = document.getElementById("new-password").value;
    const v260 = document.getElementById("confirm-password").value;
    if (v259 !== v260) {
      toast("Passwords do not match!");
      return;
    }
    try {
      const {
        error: v261
      } = await v1.auth.updateUser({
        password: v259
      });
      if (v261) {
        throw v261;
      }
      toast("✅ Password updated successfully!");
      closeModal();
    } catch (v262) {
      console.error(v262);
      toast("Update failed: " + v262.message);
    }
  };
};
window.logout = async function () {
  try {
    stopNotificationPolling();
    if (notifChannel) {
      v1.removeChannel(notifChannel);
      notifChannel = null;
    }
  } catch (v263) {}
  await logout();
};

window.closeModal = closeModal;

// ─── Notification Sound & Polling ────────────────────────────────────────────
function playNotificationSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    // Two-tone ding (high → lower)
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(660, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.55);
  } catch(e) {
    console.warn('Notification sound unavailable', e);
  }
}

async function pollForNewMessages() {
  if (!currentParent || !myChildren || myChildren.length === 0) return;
  try {
    const _since = _lastMsgPollTimestamp || localStorage.getItem('msg_last_poll_' + currentParent.id) || new Date().toISOString();
    const { data: _allMsgs } = await v1.from('messages').select('id, target_type, target_value, subject, body, created_at').gt('created_at', _since).limit(20);
    const _newMsgs = (_allMsgs || []).filter(m => isTargetedToParent(m.target_type, m.target_value, (m.subject || '') + ' ' + (m.body || ''), myChildren));
    if (_newMsgs.length > 0) {
      playNotificationSound();
      toast(`📬 ${_newMsgs.length > 1 ? _newMsgs.length + ' new messages' : 'New message'} from school!`);
      window.showNoticePopupModal(_newMsgs[0]);
      updateBadges();
    }

    const { data: _allNotifs } = await v1.from('notifications').select('id, target_type, target_value, title, body, created_at').gt('created_at', _since).limit(20);
    const _newNotifs = (_allNotifs || []).filter(n => isTargetedToParent(n.target_type, n.target_value, (n.title || '') + ' ' + (n.body || ''), myChildren));
    if (_newNotifs.length > 0 && _newMsgs.length === 0) {
      playNotificationSound();
      toast(`🔔 ${_newNotifs.length > 1 ? _newNotifs.length + ' new notifications' : 'New notification'} received!`);
      window.showNoticePopupModal(_newNotifs[0]);
      updateBadges();
    }
    _lastMsgPollTimestamp = new Date().toISOString();
    localStorage.setItem('msg_last_poll_' + currentParent.id, _lastMsgPollTimestamp);
  } catch(e) {
    console.warn('Notification poll error', e);
  }
}

function startNotificationPolling() {
  stopNotificationPolling();
  if (currentParent) {
    _lastMsgPollTimestamp = localStorage.getItem('msg_last_poll_' + currentParent.id) || new Date().toISOString();
    // Save current timestamp so we don't notify about old messages on first load
    localStorage.setItem('msg_last_poll_' + currentParent.id, _lastMsgPollTimestamp);
  }
  _notifPollInterval = setInterval(pollForNewMessages, 30000); // poll every 30 seconds
}

function stopNotificationPolling() {
  if (_notifPollInterval) {
    clearInterval(_notifPollInterval);
    _notifPollInterval = null;
  }
}
// ─────────────────────────────────────────────────────────────────────────────


window.viewTeacherProfile = function () {
  const v264 = window.currentHomeroomTeacher;
  if (!v264) {
    toast("Homeroom teacher not assigned yet.");
    return;
  }
  const v265 = safeParseAssignments(v264.assigned_classes);
  const v266 = v265.map(v267 => v267.className).join(", ");
  openModal("\n        <div class=\"modal-handle\"></div>\n        <div style=\"text-align: center; padding: 1rem 0;\">\n            <div style=\"width: 80px; height: 80px; background: #eef2ff; color: #4338ca; border-radius: 50%; margin: 0 auto 1rem; display: flex; align-items: center; justify-content: center; font-size: 2.5rem; font-weight: 800; border: 4px solid white; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);\">\n                " + v264.full_name.charAt(0) + "\n            </div>\n            <h2 style=\"margin: 0; font-size: 1.4rem; color: #1e293b;\">" + escapeHtml(v264.full_name) + "</h2>\n            <p style=\"color: #64748b; font-size: 0.9rem; margin-top: 0.25rem;\">Homeroom Teacher</p>\n        </div>\n\n        " + (v264.description ? "\n        <div class=\"card\" style=\"padding: 1rem; background: #f8fafc; border: 1px solid #e2e8f0; margin-bottom: 1.5rem;\">\n            <p style=\"font-size: 0.7rem; color: #64748b; margin: 0 0 0.5rem 0; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;\">About Teacher</p>\n            <p style=\"font-size: 0.85rem; color: #334155; margin: 0; line-height: 1.5;\">" + escapeHtml(v264.description) + "</p>\n        </div>\n        " : "") + "\n\n        <div style=\"margin-top: 1rem; display: flex; flex-direction: column; gap: 1rem;\">\n            <div class=\"card\" style=\"padding: 1rem; display: flex; align-items: center; gap: 1rem; margin-bottom: 0;\">\n                <div style=\"background: #ecfdf5; color: #10b981; width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center;\">\n                    <i data-lucide=\"book\" style=\"width: 20px; height: 20px;\"></i>\n                </div>\n                <div>\n                    <p style=\"font-size: 0.75rem; color: #64748b; margin: 0; font-weight: 600; text-transform: uppercase;\">Classes</p>\n                    <p style=\"font-size: 0.95rem; color: #1e293b; margin: 0.1rem 0 0 0; font-weight: 700;\">" + escapeHtml(v266 || "Not specified") + "</p>\n                </div>\n            </div>\n\n            <div class=\"card\" style=\"padding: 1rem; display: flex; align-items: center; gap: 1rem; margin-bottom: 0;\">\n                <div style=\"background: #eff6ff; color: #3b82f6; width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center;\">\n                    <i data-lucide=\"mail\" style=\"width: 20px; height: 20px;\"></i>\n                </div>\n                <div>\n                    <p style=\"font-size: 0.75rem; color: #64748b; margin: 0; font-weight: 600; text-transform: uppercase;\">Email</p>\n                    <p style=\"font-size: 0.95rem; color: #1e293b; margin: 0.1rem 0 0 0; font-weight: 700;\">" + escapeHtml(v264.email || "Not available") + "</p>\n                </div>\n            </div>\n\n            " + (v264.mobile ? "\n            <a href=\"tel:" + v264.mobile + "\" class=\"card\" style=\"padding: 1rem; display: flex; align-items: center; gap: 1rem; margin-bottom: 0; text-decoration: none; color: inherit;\">\n                <div style=\"background: #fff7ed; color: #f97316; width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center;\">\n                    <i data-lucide=\"phone\" style=\"width: 20px; height: 20px;\"></i>\n                </div>\n                <div style=\"flex: 1;\">\n                    <p style=\"font-size: 0.75rem; color: #64748b; margin: 0; font-weight: 600; text-transform: uppercase;\">Mobile</p>\n                    <p style=\"font-size: 0.95rem; color: #1e293b; margin: 0.1rem 0 0 0; font-weight: 700;\">" + escapeHtml(v264.mobile) + "</p>\n                </div>\n                <i data-lucide=\"chevron-right\" style=\"color: #94a3b8; width: 16px; height: 16px;\"></i>\n            </a>\n            " : "") + "\n        </div>\n\n        <button class=\"btn btn-primary btn-block\" style=\"margin-top: 2rem;\" onclick=\"closeModal()\">Close</button>\n    ");
  lucide.createIcons();
};
async function renderCAS() {
  if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
  if (currentParent.can_view_cas === false) {
    return "\n            <div style=\"padding:3rem 2rem; text-align:center;\">\n                <div style=\"width:56px; height:56px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:50%; display:flex; align-items:center; justify-content:center; margin:0 auto 1.25rem;\">\n                    <i data-lucide=\"lock\" style=\"width:24px; height:24px; color:var(--primary);\"></i>\n                </div>\n                <h3 style=\"font-weight:800; color:#4338ca; margin:0 0 0.5rem 0;\">CAS Evaluations Locked</h3>\n                <p style=\"font-size:0.8rem; color:var(--text-muted); max-width:280px; margin:0 auto; line-height:1.4;\">\n                    Your child's Continuous Assessment (CAS) evaluations have not been released yet or access is restricted for this account.\n                </p>\n            </div>\n        ";
  }
  const v268 = selectedChild.class;

  // --- Subject name normalization map ---
  // Maps admin-side subject names to CAS config subject keys.
  // Handles abbreviations, English names, and mixed-case variants.
  const isClass13 = !!(v268.match(/grade\s*[1-3]$/i) || v268.match(/^class\s*[1-3]$/i) || ["PG", "Nursery", "LKG", "UKG"].includes(v268));
  const SUBJECT_NAME_MAP = {
    // Mathematics
    "math": "Mathematics",
    "maths": "Mathematics",
    "mathematics": "Mathematics",
    "गणित": "Mathematics",
    // English
    "english": "English",
    "अंग्रेजी": "English",
    "eng": "English",
    // Nepali
    "nepali": "नेपाली",
    "नेपाली": "नेपाली",
    "np": "नेपाली",
    // Social Studies — class 1-3 uses "हाम्रो सेरोफेरो", class 4-5 uses "सामाजिक अध्ययन"
    "social": isClass13 ? "हाम्रो सेरोफेरो" : "सामाजिक अध्ययन",
    "social studies": isClass13 ? "हाम्रो सेरोफेरो" : "सामाजिक अध्ययन",
    "ss": isClass13 ? "हाम्रो सेरोफेरो" : "सामाजिक अध्ययन",
    "soc": isClass13 ? "हाम्रो सेरोफेरो" : "सामाजिक अध्ययन",
    "हाम्रो सेरोफेरो": "हाम्रो सेरोफेरो",
    "सामाजिक अध्ययन": "सामाजिक अध्ययन",
    // Local Curriculum / Local Subject
    "lc": "Local Subject",
    "local": "Local Subject",
    "local subject": "Local Subject",
    "local curriculum": "Local Subject",
    "स्थानीय विषय": "Local Subject",
    // Science
    "science": "Science & Technology",
    "science & technology": "Science & Technology",
    "sci": "Science & Technology",
    "विज्ञान": "Science & Technology",
    // Health, Physical & Creative Arts
    "health": "Health, Physical & Creative Arts",
    "hp": "Health, Physical & Creative Arts",
    "hpca": "Health, Physical & Creative Arts",
    "health, physical & creative arts": "Health, Physical & Creative Arts",
    "health, physical and creative arts": "Health, Physical & Creative Arts",
    "health physical & creative": "Health, Physical & Creative Arts",
    "health physical and creative": "Health, Physical & Creative Arts",
    "health physical & creative arts": "Health, Physical & Creative Arts",
    "health physical and creative arts": "Health, Physical & Creative Arts",
    "health phys": "Health, Physical & Creative Arts",
    "health phys.": "Health, Physical & Creative Arts",
    "health, phys.": "Health, Physical & Creative Arts",
    "health, phys": "Health, Physical & Creative Arts",
    "health & creative": "Health, Physical & Creative Arts",
    "health & creative arts": "Health, Physical & Creative Arts",
    "health and physical": "Health, Physical & Creative Arts",
    "health & physical": "Health, Physical & Creative Arts",
    "creative arts": "Health, Physical & Creative Arts",
    "creative art": "Health, Physical & Creative Arts",
    "स्वास्थ्य": "Health, Physical & Creative Arts",
  };

  // Resolve an admin subject name to its CAS config key
  function resolveAdminSubjectToCAS(adminSub) {
    if (!adminSub) return null;
    const key = adminSub.trim().toLowerCase();
    return SUBJECT_NAME_MAP[key] || null;
  }

  // Fetch all teachers to find the ones assigned to this class and their subjects.
  // IMPORTANT: Students/teachers store class as "Grade N" (from CLASS_OPTIONS),
  // but CAS config uses "Class N". We normalize BOTH sides to "Class N" for comparison.
  let teacherAssignedSubjects = [];
  try {
    const { data: teacherProfiles } = await v1.from("profiles").select("id, full_name, assigned_classes").eq("role", "teacher");
    // Normalize child's class to CAS "Class N" format (Grade 1 → Class 1, Class 1 → Class 1)
    const childClassNormalized = v268.trim().replace(/^grade\s*/i, "Class ").replace(/\s+/g, " ").trim();
    (teacherProfiles || []).forEach(tp => {
      const assignments = safeParseAssignments(tp.assigned_classes);
      assignments.forEach(asgn => {
        if (asgn.className) {
          // Normalize teacher's className the same way (Grade 1 → Class 1, Class 1 → Class 1)
          const teacherClassNormalized = asgn.className.trim().replace(/^grade\s*/i, "Class ").replace(/\s+/g, " ").trim();
          if (teacherClassNormalized.toLowerCase() === childClassNormalized.toLowerCase()) {
            if (Array.isArray(asgn.subjects)) {
              asgn.subjects.forEach(sub => {
                if (sub && !teacherAssignedSubjects.includes(sub)) {
                  teacherAssignedSubjects.push(sub);
                }
              });
            }
          }
        }
      });
    });
  } catch (e) {
    console.warn("Could not fetch teacher subject assignments:", e);
  }


  let v269 = [];
  if (window.CAS_CONFIG && window.CAS_CONFIG.subjects) {
    const normalizedForCAS = v268.trim().replace(/^grade\s*/i, "Class ").replace(/\s+/g, " ").trim();
    const allCASSubjects = Object.keys(window.CAS_CONFIG.subjects).filter(v271 => {
      const v272 = window.CAS_CONFIG.subjects[v271];
      if (v272[normalizedForCAS]) {
        return true;
      }
      if (v272.classes && v272.classes.length > 0) {
        return v272.classes.includes(normalizedForCAS);
      }
      return true;
    });

    // Resolve teacher-assigned admin subject names → CAS subject keys, preserving order
    const resolvedTeacherSubjects = [];
    teacherAssignedSubjects.forEach(adminSub => {
      // First try direct match (in case admin already stores CAS-exact name)
      if (allCASSubjects.includes(adminSub)) {
        if (!resolvedTeacherSubjects.includes(adminSub)) {
          resolvedTeacherSubjects.push(adminSub);
        }
      } else {
        // Try normalization map
        const casSub = resolveAdminSubjectToCAS(adminSub);
        if (casSub && allCASSubjects.includes(casSub) && !resolvedTeacherSubjects.includes(casSub)) {
          resolvedTeacherSubjects.push(casSub);
        }
      }
    });

    // Sort: teacher-assigned subjects first (resolved), then remaining CAS subjects
    if (resolvedTeacherSubjects.length > 0) {
      const remaining = allCASSubjects.filter(sub => !resolvedTeacherSubjects.includes(sub));
      v269 = [...resolvedTeacherSubjects, ...remaining];
    } else {
      v269 = allCASSubjects;
    }
  }

  if (window.sortSubjectsByStandardOrder) {
      v269 = window.sortSubjectsByStandardOrder(v269);
  }

  const v270 = v269[0] || "";
  setTimeout(() => {
    window.onParentCASSubjectChange();
  }, 100);
  return "\n        <div style=\"padding:1rem;\">\n            <div style=\"display:flex; gap:0.5rem; margin-bottom:1rem; flex-wrap:wrap;\">\n                <div style=\"flex:1; min-width:120px;\">\n                    <label style=\"font-size:0.75rem; font-weight:700; color:var(--text-muted); display:block; margin-bottom:0.25rem;\">Term</label>\n                    <select id=\"parent-cas-term\" class=\"form-input\" onchange=\"window.loadParentCASData()\">\n                        <option value=\"First Term\">First Term</option>\n                        <option value=\"Second Term\">Second Term</option>\n                        <option value=\"Final Term\">Final Term</option>\n                    </select>\n                </div>\n                <div style=\"flex:1; min-width:120px;\">\n                    <label style=\"font-size:0.75rem; font-weight:700; color:var(--text-muted); display:block; margin-bottom:0.25rem;\">Subject</label>\n                    <select id=\"parent-cas-subject\" class=\"form-input\" onchange=\"window.onParentCASSubjectChange()\">\n                        " + v269.map(v274 => "<option value=\"" + escapeHtml(v274) + "\" " + (v274 === v270 ? "selected" : "") + ">" + escapeHtml(v274) + "</option>").join("") + "\n                    </select>\n                </div>\n                <div style=\"flex:1; min-width:120px;\">\n                    <label style=\"font-size:0.75rem; font-weight:700; color:var(--text-muted); display:block; margin-bottom:0.25rem;\">Theme</label>\n                    <select id=\"parent-cas-theme\" class=\"form-input\" onchange=\"window.loadParentCASData()\">\n                        <option value=\"\">-- Theme --</option>\n                    </select>\n                </div>\n            </div>\n            \n            <div id=\"parent-cas-content-wrap\">\n                <div style=\"text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;\">Please select Subject and Theme to load evaluations.</div>\n            </div>\n        </div>\n    ";
}
window.onParentCASSubjectChange = function () {
  const v275 = document.getElementById("parent-cas-subject")?.value;
  const v276 = document.getElementById("parent-cas-theme");
  const v277 = selectedChild?.class;
  if (!v275 || !window.CAS_CONFIG || !window.CAS_CONFIG.subjects[v275]) {
    if (v276) {
      v276.innerHTML = "<option value=\"\">-- Theme --</option>";
    }
    return;
  }
  const v278 = window.getCASSubjectConfig(v275, v277 || "");
  if (v276 && v278 && v278.themes) {
    v276.innerHTML = v278.themes.map(v279 => "<option value=\"" + escapeHtml(v279) + "\">" + escapeHtml(v279) + "</option>").join("");
  }
  window.loadParentCASData();
};
window.loadParentCASData = async function () {
  const v280 = selectedChild?.id;
  const v281 = document.getElementById("parent-cas-subject")?.value;
  const v282 = document.getElementById("parent-cas-theme")?.value;
  const v283 = document.getElementById("parent-cas-content-wrap");
  const v284 = selectedChild?.class;
  if (!v283) {
    return;
  }
  if (!v280 || !v281 || !v282 || !v284) {
    v283.innerHTML = "<div style=\"text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;\">Please select Subject and Theme to load evaluations.</div>";
    return;
  }
  const isEarly = ["PG", "Nursery", "LKG", "UKG"].includes(v284);
  const v285 = isEarly ? v284 : (v284.match(/grade\s*[1-3]$/i) || v284.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");
  const v286 = window.getCASSubjectConfig(v281, v284);
  if (!v286) {
    return;
  }
  v283.innerHTML = "<div style=\"text-align:center; padding:2rem;\"><div class=\"spinner\" style=\"margin:0 auto\"></div><p style=\"color:var(--text-muted);margin-top:0.5rem;\">Loading CAS...</p></div>";
  try {
    const v287 = document.getElementById("parent-cas-term")?.value || "First Term";
    const normSelectedTheme = window.normalizeNepaliText ? window.normalizeNepaliText(v282) : (v282 || "").trim();
    const {
      data: v288,
      error: v289
    } = await v1.from("cas_learning_outcomes").select("*").eq("subject", v281).eq("class_level", v285);
    if (v289) {
      throw v289;
    }
    let v290 = (v288 || []).filter(item => {
      if (!v282 || v282 === "General" || v282 === "सबै") return true;
      const normItemTheme = window.normalizeNepaliText ? window.normalizeNepaliText(item.theme) : (item.theme || "").trim();
      return normItemTheme === normSelectedTheme || normItemTheme.includes(normSelectedTheme) || normSelectedTheme.includes(normItemTheme);
    });
    
    // Grade-based indicator filtering (Class 1, 2, 3, 4, 5 client-side prefix matching)
    const gradeMatch = v284.match(/\d+/);
    const gradeNum = gradeMatch ? gradeMatch[0] : null;
    if (gradeNum) {
      v290 = v290.filter(item => {
        const parts = item.indicator_code.split('-');
        if (parts.length >= 2 && !isNaN(parts[1])) {
          return parts[1] === gradeNum;
        }
        return true;
      });
    }

    if (v290.length === 0) {
      v290 = v286.criteria
        .filter(c => {
          if (!c.theme && !c.skill) return true;
          const cTheme = window.normalizeNepaliText ? window.normalizeNepaliText(c.theme || c.skill) : (c.theme || c.skill || '').trim();
          return !cTheme || cTheme === normSelectedTheme || cTheme.includes(normSelectedTheme) || normSelectedTheme.includes(cTheme);
        })
        .map((v300, v301) => ({
          id: window.generateCASUUID ? window.generateCASUUID(v300.code || (v281 + "-" + v282 + "-" + v301)) : ("fallback-" + v301),
          indicator_code: v300.code || "IND-" + (v301 + 1),
          description: v300.desc || v300.description || v300,
          subject: v281,
          class_level: v285,
          theme: v282
        }));
    }
    const {
      data: v291,
      error: v292
    } = await v1.from("cas_student_portfolio_log").select("*").eq("student_id", v280).eq("term_id", v287);
    if (v292) {
      throw v292;
    }
    const v293 = v291 || [];
    
    // Read Student Portfolio (Karyasanchayika) metadata logs from logs array
    const portfolioMetaId = window.generateCASUUID ? window.generateCASUUID("portfolio-metadata-" + v282) : ("portfolio-metadata-" + v282);
    const portfolioMeta = v293.find(log => log.outcome_id === portfolioMetaId || log.outcome_id === "portfolio-metadata-" + v282) || {};
    const representativeWorks = portfolioMeta.phase1_method || "";
    const parentInformed = portfolioMeta.phase1_rating === 1;
    const parentInformedDate = portfolioMeta.phase2_date ? portfolioMeta.phase2_date.substring(0, 10) : "";

    let v294 = "<div class=\"card\" style=\"padding:1.5rem; overflow-x:auto;\">";
    let v295 = 0;
    let v296 = 0;
    if (v285 === "1-3") {
      v294 += "<h3 style=\"margin-top:0; color:var(--primary); font-size:1rem; font-weight:800;\">Class 1-3 Continuous Monitoring</h3>";
      v294 += "<table style=\"width:100%; border-collapse:collapse; text-align:left; font-size:0.9rem; margin-bottom:1.5rem;\">";
      v294 += "<thead><tr style=\"border-bottom:2px solid var(--border);\"><th style=\"padding:0.75rem 0.5rem;\">Learning Outcome / Indicator</th><th style=\"padding:0.75rem 0.5rem; width:140px; text-align:center;\">Regular Rating</th><th style=\"padding:0.75rem 0.5rem; width:140px; text-align:center;\">Support Rating</th></tr></thead><tbody>";
      v290.forEach(v302 => {
        const v303 = v293.find(v310 => v310.outcome_id === v302.id || (v302.id.startsWith && v302.id.startsWith("fallback-") && v310.outcome_id === v302.id));
        const v304 = v303 ? v303.phase1_rating : "";
        const v305 = v303 ? v303.phase2_rating : "";
        const v306 = v303 ? v303.remedial_status : "";
        const v307 = v304 ? parseInt(v304, 10) : null;
        const v308 = v305 ? parseInt(v305, 10) : null;
        let v309 = "";
        if (v308) {
          v309 = v308;
        } else if (v307 && v307 >= 3) {
          v309 = v307;
        }
        if (v309) {
          v295 += parseInt(v309, 10);
          v296++;
        }
        v294 += "<tr style=\"border-bottom:1px solid #f1f5f9;\">\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <span style=\"font-weight:700; color:var(--primary); font-size:0.75rem; display:block;\">[" + v302.indicator_code + "]</span>\n                        <span style=\"color:var(--text-main); font-weight:500;\">" + escapeHtml(v302.description) + "</span>\n                        " + (v306 === "Requires Support" ? "<span class=\"badge badge-a\" style=\"margin-left:0.5rem; background:#fee2e2; color:#dc2626; padding:2px 6px; border-radius:4px; font-size:0.7rem; font-weight:700;\">Requires Support</span>" : "") + "\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center; font-weight:700; color:var(--primary);\">" + (v304 || "—") + "</td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center; font-weight:700; color:var(--success);\">" + (v305 || "—") + "</td>\n                </tr>";
      });
      v294 += "</tbody></table>";
    } else {
      v294 += "<h3 style=\"margin-top:0; color:var(--primary); font-size:1rem; font-weight:800;\">Class 4-5 Continuous Evaluation (2083)</h3>";
      v294 += "<table style=\"width:100%; border-collapse:collapse; text-align:left; font-size:0.9rem; margin-bottom:1.5rem;\">";
      v294 += "<thead><tr style=\"border-bottom:2px solid var(--border);\"><th style=\"padding:0.75rem 0.5rem;\">Learning Outcome / Indicator</th><th style=\"padding:0.75rem 0.5rem; width:140px; text-align:center;\">Regular Evaluation</th><th style=\"padding:0.75rem 0.5rem; width:140px; text-align:center;\">Support Evaluation</th></tr></thead><tbody>";
      v290.forEach(v311 => {
        const v312 = v293.find(v318 => v318.outcome_id === v311.id || (v311.id.startsWith && v311.id.startsWith("fallback-") && v318.outcome_id === v311.id));
        const v313 = v312 ? v312.phase1_rating : "";
        const v314 = v312 ? v312.phase2_rating : "";
        const v315 = v313 ? parseInt(v313, 10) : null;
        const v316 = v314 ? parseInt(v314, 10) : null;
        let v317 = v316 || v315;
        if (v317) {
          v295 += v317;
          v296++;
        }
        v294 += "<tr style=\"border-bottom:1px solid #f1f5f9;\">\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <span style=\"font-weight:700; color:var(--primary); font-size:0.75rem; display:block;\">[" + v311.indicator_code + "]</span>\n                        <span style=\"color:var(--text-main); font-weight:500;\">" + escapeHtml(v311.description) + "</span>\n                        " + ((v315 === 1 || v315 === 2) && !v316 ? "<div style=\"background:#fee2e2; color:#dc2626; padding:0.35rem; border-radius:6px; font-size:0.75rem; font-weight:700; margin-top:0.25rem;\">⚠️ Additional support pending.</div>" : "") + "\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center; font-weight:700; color:var(--primary);\">" + (v313 || "—") + "</td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center; font-weight:700; color:var(--success);\">" + (v314 || "—") + "</td>\n                </tr>";
      });
      v294 += "</tbody></table>";
    }
    const v297 = v296 * 4;
    const v298 = v297 > 0 ? (v295 / v297 * 100).toFixed(1) : 0;
    
    // Inject read-only Student Portfolio (Karyasanchayika) summary card if Class 1-3
    if (v285 === "1-3") {
      const statusBadge = parentInformed 
        ? `<span style="background:#d1fae5; color:#065f46; padding:3px 8px; border-radius:12px; font-size:0.7rem; font-weight:700; display:inline-flex; align-items:center; gap:0.25rem; vertical-align:middle; line-height:1.2;">
             <i data-lucide="check-circle" style="width:12px; height:12px;"></i> Informed
           </span>`
        : `<span style="background:#fee2e2; color:#991b1b; padding:3px 8px; border-radius:12px; font-size:0.7rem; font-weight:700; display:inline-flex; align-items:center; gap:0.25rem; vertical-align:middle; line-height:1.2;">
             <i data-lucide="alert-circle" style="width:12px; height:12px;"></i> Pending
           </span>`;
      
      v294 += `
        <div style="margin-top:1rem; padding:1.25rem; background:#eff6ff; border-radius:8px; border:1px solid #bfdbfe; margin-bottom:1rem;">
            <h4 style="margin-top:0; color:#1e40af; font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem; margin-bottom:0.75rem;">
                <i data-lucide="folder-open" style="width:16px; height:16px;"></i> Student Portfolio (कार्यसञ्चयिका) & Parental Log
            </h4>
            <div style="font-size:0.8rem; color:#1e3a8a; margin-bottom:0.6rem; line-height:1.5;">
                <strong>Representative Works / Tasks (प्रतिनिधि कार्यहरू):</strong> <br/>
                <span style="color:var(--text-main); font-weight:500; display:block; margin-top:0.2rem; background:#ffffff; padding:0.5rem; border-radius:6px; border:1px solid #dbeafe; white-space:pre-wrap;">${escapeHtml(representativeWorks) || "No representative works logged for this theme yet."}</span>
            </div>
            <div style="display:flex; align-items:center; gap:0.5rem; font-size:0.8rem; color:#1e3a8a; flex-wrap:wrap;">
                <strong>Communication Status:</strong>
                ${statusBadge}
                ${parentInformedDate ? `<span style="color:var(--text-muted); font-size:0.75rem; font-weight:700; margin-left:0.25rem;">(मिति: ${escapeHtml(window.formatDateLabel ? window.formatDateLabel(parentInformedDate) : parentInformedDate)})</span>` : ""}
            </div>
        </div>
      `;
    }

    let v299 = "";
    const g = window.getCASGradeFor45 ? window.getCASGradeFor45(v298) : (window.CAS_CONFIG.grading["4-5"] || []).find(v324 => v298 >= v324.min && v298 <= v324.max) || (window.CAS_CONFIG.grading["4-5"] || [])[(window.CAS_CONFIG.grading["4-5"] || []).length - 1] || {};
    v299 = "\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Total Score</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--text-main);\">" + v295 + " <span style=\"font-size:1rem; color:var(--text-muted); font-weight:500;\">/ " + v297 + "</span></div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Achievement %</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--text-main);\">" + v298 + "%</div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Grade</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--text-main);\">" + (g.grade || "-") + "</div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">GPA</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--primary);\">" + (g.gpa || "-") + "</div>\n                </div>\n            ";
    v294 += "<div style=\"margin-top:1.5rem; padding:1.25rem; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;\">\n            <div style=\"display:grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap:1rem; text-align:center; margin-bottom:1rem;\">\n                " + v299 + "\n            </div>\n            <button class=\"btn btn-secondary btn-block\" onclick=\"window.printCASReportCard('" + v280 + "', '" + v287 + "')\" style=\"margin-top:0.75rem; display:flex; align-items:center; justify-content:center; gap:0.5rem;\">\n                <i data-lucide=\"printer\" style=\"width:16px; height:16px;\"></i> Print / Save Report Card\n            </button>\n        </div>";
    v294 += "</div>";
    // Add Weekly CAS Rubric container below the CDC evaluation
    v294 += `<div style="margin-top:2rem;">
        <h3 style="margin-top:0; color:var(--primary); font-size:1.1rem; font-weight:800; border-bottom: 2px solid #e2e8f0; padding-bottom:0.5rem; margin-bottom:1rem;">
            Weekly CAS Rubric & GPA Overview
        </h3>
        <div id="parent-weekly-cas-container"></div>
    </div>`;
    v283.innerHTML = v294;
    
    // Render the interactive (read-only) Weekly CAS Rubric
    const weeklyCasContainer = document.getElementById("parent-weekly-cas-container");
    const weeklyCasPanelFn = window.casWeeklyRubricPanel || window.views?.casWeeklyRubricPanel;
    if (weeklyCasContainer && weeklyCasPanelFn) {
        weeklyCasContainer.innerHTML = weeklyCasPanelFn(selectedChild.id, 1, v287, false);
        if (window.fetchAndRenderWeeklyRubric) {
            window.fetchAndRenderWeeklyRubric(selectedChild.id, v287, 1, false);
        }
    }
    
    if (window.lucide) {
      window.lucide.createIcons();
    }
  } catch (v325) {
    console.error("CAS Load Error:", v325);
    v283.innerHTML = "<div style=\"color:var(--error); padding:2rem; text-align:center;\">Failed to load data: " + v325.message + "</div>";
  }
};
initParentPortal();
window.openNotificationsFeed = async function () {
  openModal("<div style=\"padding:2rem;text-align:center;\"><div class=\"spinner\"></div><p style=\"margin-top:1rem;color:var(--text-muted)\">Loading notifications...</p></div>");
  try {
    if (!myChildren || myChildren.length === 0) return;
    const { data: v329, error: v330 } = await v1.from("notifications").select("*").order("created_at", { ascending: false }).limit(50);
    if (v330) throw v330;

    const filteredNotifs = (v329 || []).filter(n => isTargetedToParent(n.target_type, n.target_value, (n.title || '') + ' ' + (n.body || ''), myChildren));

    localStorage.setItem("global_notif_last_read_" + currentParent.id, new Date().toISOString());
    if (window.updateBadges) {
      updateBadges();
    }
    let v331 = "<div style=\"padding:0.5rem;\"><div style=\"display:flex;align-items:center;gap:0.5rem;margin-bottom:1.25rem;\"><div style=\"background:#f1f5f9;color:#475569;width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;\"><i data-lucide=\"bell\" style=\"width:20px;height:20px;\"></i></div><h2 style=\"font-size:1.15rem;font-weight:800;margin:0;\">Notifications</h2></div>";
    if (!filteredNotifs || filteredNotifs.length === 0) {
      v331 += "<p style=\"text-align:center;color:var(--text-muted);padding:2rem;\">No recent notifications.</p>";
    } else {
      v331 += "<div style=\"max-height:60vh;overflow-y:auto;padding-right:0.5rem;\">" + filteredNotifs.map(v336 => {
        const v337 = new Date(v336.created_at);
        const v338 = v337.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit"
        });
        const v339 = window.formatDateLabel(v336.created_at.split("T")[0]) + " " + v338;
        let v340 = "bell";
        if (v336.type === "mark") {
          v340 = "graduation-cap";
        } else if (v336.type === "routine") {
          v340 = "calendar";
        } else if (v336.type === "homework") {
          v340 = "book-open";
        } else if (v336.type === "notice") {
          v340 = "megaphone";
        } else if (v336.type === "message") {
          v340 = "mail";
        }
        return "<div class=\"card\" style=\"padding:1rem;margin-bottom:0.75rem;display:flex;gap:1rem;align-items:flex-start;\"><div style=\"background:var(--primary-light);color:var(--primary);width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;\"><i data-lucide=\"" + v340 + "\" style=\"width:16px;height:16px;\"></i></div><div style=\"flex:1;\"><h4 style=\"margin:0 0 0.25rem 0;font-size:0.9rem;font-weight:800;color:var(--text-main);\">" + escapeHtml(v336.title) + "</h4><p style=\"margin:0;font-size:0.8rem;color:var(--text-muted);line-height:1.4;\">" + escapeHtml(v336.body) + "</p><div style=\"margin-top:0.5rem;font-size:0.65rem;color:var(--text-muted);font-weight:700;\">" + v339 + "</div></div></div>";
      }).join("") + "</div>";
    }
    v331 += "</div>";
    openModal(v331);
    lucide.createIcons();
  } catch (v341) {
    console.error(v341);
    openModal("<div style=\"padding:2rem;text-align:center;color:var(--error)\">Failed to load notifications. Please check connection.</div>");
  }
};

async function renderPortfolios() {
    window.renderPortfolios = renderPortfolios;
    if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
    try {
        const { data: portData, error: portError } = await v1.from('portfolios').select('*').eq('student_id', selectedChild.id).single();
        if (portError && portError.code !== 'PGRST116') throw portError;
        
        const profile = portData || { portfolio_id: 'Not Assigned', admission_date: 'N/A', health_logs: [], special_needs: 'None' };
        
        const { data: artifacts, error: artError } = await v1.from('portfolio_artifacts').select('*').eq('student_id', selectedChild.id).order('created_at', { ascending: false });
        if (artError) throw artError;

        const { data: evals, error: evalError } = await v1.from('portfolio_evaluations').select('*').eq('student_id', selectedChild.id);
        if (evalError) throw evalError;

        let logsHtml = (profile.health_logs || []).map(log => `
            <div style="background:#f8fafc; padding:0.75rem; border-radius:8px; margin-bottom:0.5rem; border-left:3px solid var(--primary);">
                <div style="display:flex; justify-content:space-between; margin-bottom:0.25rem;">
                    <strong>${log.date}</strong>
                    <span style="font-size:0.8rem; color:var(--text-muted);">Wt: ${log.weight}kg | Ht: ${log.height}cm</span>
                </div>
                <div style="font-size:0.8rem;">${log.remarks || ''}</div>
            </div>
        `).join('');
        if (!profile.health_logs || profile.health_logs.length === 0) logsHtml = '<p style="font-size:0.8rem; color:var(--text-muted);">No health logs recorded yet.</p>';

        let artHtml = (artifacts || []).map(art => `
            <div style="background:#f8fafc; padding:1rem; border-radius:8px; margin-bottom:0.75rem; border-left:4px solid var(--primary);">
                <div style="display:flex; justify-content:space-between; margin-bottom:0.5rem;">
                    <strong>${art.type}</strong>
                    <span style="font-size:0.8rem; color:var(--text-muted);">${art.date}</span>
                </div>
                <div style="font-size:0.85rem; margin-bottom:0.5rem; color:var(--text-main);">
                    Theme: <span style="font-weight:600;">${art.theme}</span>
                </div>
                <div style="font-size:0.85rem; color:var(--text-muted);">
                    ${art.remarks || 'No remarks.'}
                </div>
                ${art.rating ? `<div style="margin-top:0.5rem; font-size:0.85rem; font-weight:bold; color:var(--primary);">Rating: ${art.rating}/4</div>` : ''}
            </div>
        `).join('');
        if (artifacts.length === 0) artHtml = '<p style="font-size:0.8rem; color:var(--text-muted);">No artifacts recorded yet.</p>';

        let evalsHtml = (evals || []).map(ev => {
            const rColor = getRatingColor(ev.regular_rating);
            const mColor = getRatingColor(ev.remedial_rating);
            return `
            <div style="background:#f8fafc; padding:1rem; border-radius:8px; margin-bottom:0.75rem; border-left:4px solid ${rColor};">
                <div style="font-size:0.85rem; font-weight:600; color:var(--text-main); margin-bottom:0.25rem;">
                    ${ev.subject} &rarr; ${ev.theme}
                </div>
                <div style="font-size:0.75rem; color:var(--text-muted); margin-bottom:0.5rem;">
                    Outcome Code: ${ev.outcome_id}
                </div>
                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:0.5rem; margin-bottom:0.5rem;">
                    <div>
                        <div style="font-size:0.7rem; color:var(--text-muted);">Regular Rating</div>
                        <div style="font-weight:bold; color:${rColor};">${ev.regular_rating || 'N/A'}/4</div>
                    </div>
                    <div>
                        <div style="font-size:0.7rem; color:var(--text-muted);">Remedial Rating</div>
                        <div style="font-weight:bold; color:${mColor};">${ev.remedial_rating || 'N/A'}/4</div>
                    </div>
                </div>
                ${ev.remarks ? `<div style="font-size:0.8rem; color:var(--text-muted); border-top:1px solid #eee; padding-top:0.5rem;">${ev.remarks}</div>` : ''}
            </div>
            `;
        }).join('');
        if (evals.length === 0) evalsHtml = '<p style="font-size:0.8rem; color:var(--text-muted);">No CDC evaluations recorded yet.</p>';

        const isClass45 = selectedChild?.class && (selectedChild.class.match(/grade\s*[4-5]$/i) || selectedChild.class.match(/^class\s*[4-5]$/i));
        const cycleText = isClass45 ? 'Cycle 2 (Grades 4-5)' : 'Cycle 1 (PG - Grade 3)';

        return `
            <div style="padding:1rem;">
                <div class="card" style="margin-bottom:1rem; background:linear-gradient(to right, var(--primary-light), white);">
                    <h3 style="font-size:1rem; color:var(--primary); margin-bottom:1rem;"><i data-lucide="user"></i> Portfolio Profile (अनुसूची १)</h3>
                    <div style="font-size:0.8rem; background:white; color:var(--primary); padding:0.5rem; border-radius:6px; margin-bottom:1rem; font-weight:600; border:1px solid var(--primary-light);">
                        <i data-lucide="info" style="width:16px;height:16px;vertical-align:middle;margin-right:0.25rem;"></i>
                        Portfolio File: ${cycleText}
                    </div>
                    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:1rem; margin-bottom:0.5rem;">
                        <div>
                            <div style="font-size:0.75rem; color:var(--text-muted);">Portfolio ID</div>
                            <div style="font-weight:bold;">${profile.portfolio_id}</div>
                        </div>
                        <div>
                            <div style="font-size:0.75rem; color:var(--text-muted);">Admission Date</div>
                            <div style="font-weight:bold;">${profile.admission_date || 'N/A'}</div>
                        </div>
                    </div>
                    <div style="margin-top:0.5rem; font-size:0.8rem;">
                        <span style="color:var(--text-muted);">Special Needs:</span> ${profile.special_needs || 'None'}
                    </div>
                </div>

                <div class="card" style="margin-bottom:1rem;">
                    <h3 style="font-size:1rem; margin-bottom:1rem;"><i data-lucide="activity"></i> Health & Growth Log</h3>
                    ${logsHtml}
                </div>

                <div class="card" style="margin-bottom:1rem;">
                    <h3 style="font-size:1rem; margin-bottom:1rem;"><i data-lucide="folder"></i> Artifacts & Evidence (समयबद्ध कार्यसूचिका)</h3>
                    ${artHtml}
                </div>

                <div class="card" style="margin-bottom:1rem;">
                    <h3 style="font-size:1rem; margin-bottom:1rem;"><i data-lucide="award"></i> CDC Competency Tracking</h3>
                    ${evalsHtml}
                </div>

                <div class="card" style="margin-bottom:1rem;">
                    <h3 style="font-size:1rem; margin-bottom:1rem;"><i data-lucide="pie-chart"></i> Annual Progress Calculation (Entity 6)</h3>
                    ${generateParentAnnualSummary(evals, selectedChild.class)}
                </div>
            </div>
        `;

    } catch(e) {
        console.error(e);
        return `<div style="padding:2rem; text-align:center; color:var(--danger);">Failed to load portfolio. ${e.message || e}</div>`;
    }
};

function getRatingColor(rating) {
    if(rating === 4) return '#16a34a'; 
    if(rating === 3) return '#2563eb'; 
    if(rating === 2) return '#f59e0b'; 
    if(rating === 1) return '#dc2626'; 
    return '#cbd5e1'; 
}

function generateParentAnnualSummary(evals, cls) {
    const summaryBySubject = {};
    let totalScore = 0;
    let maxPossibleScore = 0;

    evals.forEach(ev => {
        if (!summaryBySubject[ev.subject]) {
            summaryBySubject[ev.subject] = { totalObtained: 0, count: 0 };
        }
        const rating = ev.remedial_rating || ev.regular_rating;
        if (rating) {
            summaryBySubject[ev.subject].totalObtained += rating;
            summaryBySubject[ev.subject].count += 1;
            totalScore += rating;
            maxPossibleScore += 4;
        }
    });

    const isClass45 = cls && (cls.match(/grade\s*[4-5]$/i) || cls.match(/^class\s*[4-5]$/i));

    const getGradeInfo = (percentage) => {
        if (isClass45) {
            if (percentage >= 90) return { grade: 'A+', gpa: '4.0', desc: 'सर्वोत्तम / Outstanding' };
            if (percentage >= 80) return { grade: 'A', gpa: '3.6', desc: 'अत्युत्तम / Excellent' };
            if (percentage >= 70) return { grade: 'B+', gpa: '3.2', desc: 'उत्कृष्ट / Very Good' };
            if (percentage >= 60) return { grade: 'B', gpa: '2.8', desc: 'उत्तम / Good' };
            if (percentage >= 50) return { grade: 'C+', gpa: '2.4', desc: 'सन्तोषजनक / Satisfactory' };
            if (percentage >= 40) return { grade: 'C', gpa: '2.0', desc: 'ग्राह्य / Acceptable' };
            if (percentage >= 35) return { grade: 'D', gpa: '1.6', desc: 'आधारभूत / Basic' };
            return { grade: 'NG', gpa: '0.0', desc: 'अवर्गीकृत / Not Graded' };
        } else {
            // Official CDC 4-level Scale (४ तह) for Grades PG to 3
            if (percentage >= 80) return { grade: 'Level 4 (४)', gpa: '4.0', desc: 'उच्च / Advanced' };
            if (percentage >= 60) return { grade: 'Level 3 (३)', gpa: '3.0', desc: 'प्रवीण / Proficient' };
            if (percentage >= 40) return { grade: 'Level 2 (२)', gpa: '2.0', desc: 'सामान्य / Basic' };
            return { grade: 'Level 1 (१)', gpa: '1.0', desc: 'सामान्यभन्दा कम / Below Basic' };
        }
    };

    if (Object.keys(summaryBySubject).length === 0) {
        return `<div style="text-align:center; padding:1rem; color:var(--text-muted);">No evaluations recorded yet.</div>`;
    }

    let subjHtml = `<div style="display:grid; grid-template-columns: 1fr; gap:0.75rem; margin-bottom:1rem;">`;
    for (const [subj, data] of Object.entries(summaryBySubject)) {
        if (data.count === 0) continue;
        const percent = (data.totalObtained / (data.count * 4)) * 100;
        const gradeInfo = getGradeInfo(percent);
        subjHtml += `
            <div style="background:#f8fafc; padding:0.75rem; border-radius:8px; border:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center;">
                <div>
                    <div style="font-weight:600; color:var(--text-main); font-size:0.9rem;">${subj}</div>
                    <div style="font-size:0.7rem; color:var(--text-muted);">Evaluated Indicators: ${data.count} (100% Formative CAS)</div>
                </div>
                <div style="text-align:right;">
                    <div style="font-size:1.1rem; font-weight:800; color:var(--primary);">${percent.toFixed(1)}%</div>
                    <div style="font-size:0.75rem; font-weight:600; color:var(--text-main);">${gradeInfo.grade} [${gradeInfo.gpa} GPA] (${gradeInfo.desc})</div>
                </div>
            </div>
        `;
    }
    subjHtml += `</div>`;

    if (maxPossibleScore > 0) {
        const overallPercent = (totalScore / maxPossibleScore) * 100;
        const overallGrade = getGradeInfo(overallPercent);
        subjHtml += `
            <div style="background:var(--primary-light); padding:1rem; border-radius:8px; text-align:center;">
                <h4 style="color:var(--primary); margin:0 0 0.25rem 0; font-size:0.85rem;">Overall Annual CAS Evaluation</h4>
                <div style="font-size:2rem; font-weight:900; color:var(--text-main); line-height:1;">${overallGrade.grade} <span style="font-size:1.2rem; color:var(--primary);">[GPA ${overallGrade.gpa}]</span></div>
                <div style="font-size:0.85rem; font-weight:600; color:var(--primary); margin-top:0.25rem;">${overallPercent.toFixed(1)}% (100% Formative Internal CAS) — ${overallGrade.desc}</div>
            </div>
        `;
    }
    return subjHtml;
}

