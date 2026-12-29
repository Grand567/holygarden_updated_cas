import v1 from "./supabase.js";
import { validateSession, openModal, closeModal, toast, logout, escapeHtml, getLocalToday, TERMS, checkNewFeatures, safeParseAssignments, CACHE_DURATION, shouldFetch, initNepaliDatePicker, formatDateLabel, fetchProfileMap, sortStudentsList, getEduScoreTermIssueDate, getSubjectFullMarks } from "./shared.js";
import { IS_PRODUCTION, ESEWA_CONFIG, SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { showSystemStatusBarNotification, isNotificationTargetedToChild as rigidIsTargetedToChild, isNotificationTargetedToParent as rigidIsTargetedToParent, initNotificationSync, syncSessionToNative, checkAndDispatchEveningHomeworkDigest, playNotificationChime, requestNotificationPermission, initNotificationTapListener, initFcmPushRegistration } from "./notification-hub.js";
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

function isTargetedToChild(first, second, third, fourth, fifth) {
  if (typeof first === "object" && first !== null) {
    const notif = first;
    const child = second;
    return rigidIsTargetedToChild(notif, child);
  }
  const targetType = first;
  const targetVal = second;
  const titleAndBodyText = third;
  const child = fourth;
  const notifType = fifth;
  if (!child) return false;
  const notifObj = {
    target_type: targetType,
    target_value: targetVal,
    recipient_id: targetVal,
    type: notifType || (targetType === "class" || targetType === "individual" ? "message" : "notice"),
    title: titleAndBodyText,
    body: titleAndBodyText
  };
  return rigidIsTargetedToChild(notifObj, child);
}

function isTargetedToParent(first, second, third, fourth, fifth) {
  if (typeof first === "object" && first !== null) {
    const notif = first;
    const childrenList = second;
    return rigidIsTargetedToParent(notif, childrenList);
  }
  const targetType = first;
  const targetVal = second;
  const titleAndBodyText = third;
  const childrenList = fourth;
  const notifType = fifth;
  const notifObj = {
    target_type: targetType,
    target_value: targetVal,
    recipient_id: targetVal,
    type: notifType || (targetType === "class" || targetType === "individual" ? "message" : "notice"),
    title: titleAndBodyText,
    body: titleAndBodyText
  };
  return rigidIsTargetedToParent(notifObj, childrenList);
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

    // Immediately request system notification permission on installation/launch
    requestNotificationPermission();

    // Listen for notification taps from mobile status bar
    initNotificationTapListener(async (extra) => {
      try {
        const targetClass = extra?.class || extra?.childClass;
        const normCls = c => String(c || "").trim().toLowerCase().replace(/\b(class|grade|sec|section)\b/gi, "").replace(/[^a-z0-9]/g, "");
        if (!selectedChild && myChildren && myChildren.length > 0) {
          const targetChild = extra?.childId
            ? (myChildren.find(c => String(c.id) === String(extra.childId)) || myChildren[0])
            : (targetClass
                ? (myChildren.find(c => normCls(c.class) === normCls(targetClass)) || myChildren[0])
                : myChildren[0]);
          if (targetChild && window.viewChild) {
            await window.viewChild(targetChild.id, false);
          }
        } else if (extra?.childId && selectedChild && String(selectedChild.id) !== String(extra.childId) && window.viewChild) {
          await window.viewChild(extra.childId, false);
        } else if (!extra?.childId && targetClass && selectedChild && normCls(selectedChild.class) !== normCls(targetClass) && window.viewChild) {
          const matchingChild = (myChildren || []).find(c => normCls(c.class) === normCls(targetClass));
          if (matchingChild) {
            await window.viewChild(matchingChild.id, false);
          }
        }
        if (extra?.actionType === "message") {
          window.switchTab("messages");
        } else if (extra?.actionType === "routine" || extra?.actionType === "exam") {
          window.switchTab("routine");
        } else if (extra?.actionType === "attendance" || extra?.actionType === "extra_attendance") {
          if (extra?.actionType === "extra_attendance") window._parentAttMode = "extra";
          window.switchTab("attendance");
        } else if (extra?.actionType === "mark" || extra?.actionType === "marks" || extra?.actionType === "cas" || extra?.actionType === "extra_test") {
          if (extra?.actionType === "extra_test") window._parentMarksMode = "extra_tests";
          window.switchTab("marks");
        } else if (extra?.actionType === "hw_track" || extra?.actionType === "homework") {
          window.switchTab("homework");
        } else if (extra?.id && typeof window.openNotificationsFeed === "function") {
          window.openNotificationsFeed();
        }
      } catch (tapErr) {
        console.warn("Notification tap handler error:", tapErr);
      }
    });

    if (typeof initNotificationSync === "function" && currentParent) {
      window._parentNotifSyncCtrl = initNotificationSync('parent', () => ({
        id: currentParent?.id,
        children: myChildren,
        selectedChild
      }), updateBadges);
    }

    const activeChild = selectedChild || (myChildren && myChildren.length > 0 ? myChildren[0] : null);
    if (typeof syncSessionToNative === "function" && currentParent) {
      syncSessionToNative({
        role: "parent",
        userId: String(currentParent.id || ""),
        studentId: String(activeChild?.id || ""),
        studentName: String(activeChild?.name || ""),
        studentClass: String(activeChild?.class || ""),
        studentIds: JSON.stringify((myChildren || []).map(c => String(c.id || "")).filter(Boolean)),
        studentClasses: JSON.stringify([...new Set((myChildren || []).map(c => String(c.class || "")).filter(Boolean))]),
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_ANON_KEY
      });
    }
    if (typeof initFcmPushRegistration === "function" && currentParent) {
      initFcmPushRegistration({
        role: "parent",
        userId: String(currentParent.id || ""),
        studentIds: (myChildren || []).map(c => String(c.id || "")).filter(Boolean),
        studentClasses: [...new Set((myChildren || []).map(c => String(c.class || "")).filter(Boolean))]
      });
    }
    // Auto-show unread notifications popup once per session after login (School Notices & Messages ONLY - Never Homework)
    if (!sessionStorage.getItem('notif_shown_' + (currentParent?.id || ''))) {
      setTimeout(async () => {
        try {
          if (!myChildren || myChildren.length === 0) return;
          const _since = localStorage.getItem('global_notif_last_read_' + currentParent.id) || new Date(Date.now() - 7 * 24 * 3600000).toISOString();
          const { data: _msgList } = await v1.from('messages').select('*').gt('created_at', _since).order('created_at', { ascending: false }).limit(20);
          const relevantMsgs = (_msgList || []).filter(m => isTargetedToParent({ ...m, type: 'message', title: m.subject }, myChildren));
          if (relevantMsgs.length > 0) {
            playNotificationChime();
            window.showNoticePopupModal(relevantMsgs[0]);
          } else {
            const { data: _noticesList } = await v1.from('notices').select('*').eq('is_active', true).gt('created_at', _since).order('created_at', { ascending: false }).limit(5);
            if (_noticesList && _noticesList.length > 0) {
              playNotificationChime();
              window.showNoticePopupModal(_noticesList[0]);
            } else {
              const { data: _notifList } = await v1.from('notifications').select('*').gt('created_at', _since).limit(20);
              const schoolNotices = (_notifList || []).filter(n => n.type === 'notice' && isTargetedToParent(n, myChildren));
              if (schoolNotices.length > 0) {
                playNotificationChime();
                window.showNoticePopupModal(schoolNotices[0]);
              } else {
                const otherAlerts = (_notifList || []).filter(n => n.type !== 'homework' && isTargetedToParent(n, myChildren));
                if (otherAlerts.length > 0) {
                  playNotificationChime();
                  toast('🔔 You have new notifications! Tap the bell to view.');
                }
              }
            }
          }
          // Also evaluate 6 PM homework batch digest
          await checkAndDispatchEveningHomeworkDigest(myChildren);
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
      const { data, error } = await v1.from("students").select("id, name, roll, class, photo, dob").in("id", v16);
      if (!error && data && data.length > 0) {
        v18 = data;
      }
    }
    if (!v18 && currentParent?.mobile) {
      // Strictly match by verified parent mobile number only (never broad substring ilike on full_name)
      const { data } = await v1
        .from("students")
        .select("id, name, roll, class, photo, dob")
        .eq("mobile", String(currentParent.mobile).trim());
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
    // PAR-OPS-01 / PAR-PRI-01 / PAR-SEC-01: Use SECURITY DEFINER get_teacher_directory() RPC
    // so parents can read teacher names/mobiles/classes under strict profiles RLS.
    let v27 = null;
    try {
      const rpcRes = await v1.rpc("get_teacher_directory");
      if (!rpcRes.error && Array.isArray(rpcRes.data)) v27 = rpcRes.data;
    } catch (_rpcErr) {}
    if (!v27) {
      const {
        data: fbData,
        error: v28
      } = await v1.from("profiles").select("id, full_name, assigned_classes, mobile, description").eq("role", "teacher");
      if (v28) throw v28;
      v27 = fbData;
    }
    const normCls = c => String(c || "").replace(/^(grade|class)\s*/i, "").replace(/\s+/g, " ").trim().toLowerCase();
    for (const v29 of v27 || []) {
      const v30 = safeParseAssignments(v29.assigned_classes);
      const v31 = v30.some(v32 => v32.className && v23 && normCls(v32.className) === normCls(v23) && (v32.isHomeroom === true || v32.isHomeroom === "true" || v32.isHomeroom === 1 || v32.isHomeroom === "1"));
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
  // PAR-PRI-04: Expose selectedChild on window for printCASReportCard()
  window.selectedChild = selectedChild;
  // PAR-SEC-07 / PAR-PRI-17: Reset sibling-scoped UI state on child switch
  window._parentAttMode = "regular";
  window._parentMarksMode = "regular";
  window._selectedParentTestSeries = null;

  if (typeof syncSessionToNative === "function" && currentParent && selectedChild) {
    syncSessionToNative({
      role: "parent",
      userId: String(currentParent.id || ""),
      studentId: String(selectedChild.id || ""),
      studentName: String(selectedChild.name || ""),
      studentClass: String(selectedChild.class || ""),
      studentIds: JSON.stringify((myChildren || []).map(c => String(c.id || "")).filter(Boolean)),
      studentClasses: JSON.stringify([...new Set((myChildren || []).map(c => String(c.class || "")).filter(Boolean))]),
      supabaseUrl: SUPABASE_URL,
      supabaseKey: SUPABASE_ANON_KEY
    });
  }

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
  document.getElementById("child-profile-header").innerHTML = "\n        <div class=\"card\" style=\"margin:1rem; background:linear-gradient(135deg, var(--primary), #4338ca); color:white; padding:1.5rem; border-radius:1.5rem; display:flex; align-items:center; gap:1.25rem;\">\n            <div style=\"width:64px; height:64px; background:rgba(255,255,255,0.2); border:2px solid white; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:2rem; font-weight:800; overflow:hidden;\">\n                " + (selectedChild.photo ? "<img src=\"" + selectedChild.photo + "\" style=\"width:100%; height:100%; object-fit:cover; object-position:top;\">" : "" + selectedChild.name.charAt(0)) + "\n            </div>\n            <div style=\"flex:1\">\n                <h2 style=\"margin:0; font-size:1.5rem;\">" + escapeHtml(selectedChild.name) + "</h2>\n                <p style=\"color:rgba(255,255,255,0.92); opacity:0.95; margin:0.25rem 0 0 0; font-size:0.85rem;\">Class " + escapeHtml(selectedChild.class) + " • Roll " + selectedChild.roll + "</p>\n                <div style=\"margin-top:0.75rem; padding-top:0.75rem; border-top:1px solid rgba(255,255,255,0.2); display:flex; align-items:center; gap:0.5rem; font-size:0.8rem;\">\n                    <i data-lucide=\"user-check\" style=\"width:14px; height:14px;\"></i>\n                    <span style=\"cursor: pointer;\" onclick=\"window.viewTeacherProfile()\">Homeroom Teacher: <strong style=\"text-decoration: underline;\">" + escapeHtml(v37) + "</strong></span>\n                </div>\n            </div>\n        </div>\n    ";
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
    if (v50) toast("Only one enrolled child is linked to this account.");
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
  const myTabReqId = (window._parentTabReqId = (window._parentTabReqId || 0) + 1);
  if (currentTab === "extraclasses") {
    currentTab = "attendance";
    window._parentAttMode = "extra";
  }
  const activeTabAtStart = currentTab;
  const activeChildIdAtStart = selectedChild?.id || null;
  const v52 = document.getElementById("child-tab-content");
  const TAB_TITLES = {
    attendance: "Attendance",
    homework: "Homework",
    lessonplans: "Lesson Plans",
    marks: "Academic Marks",
    cas: "CAS & Portfolio",
    portfolios: "Student Portfolio",
    messages: "Messages & Notices",
    routine: "Class & Exam Routine",
    leave: "Leave Application",
    account: "Fees & Account",
    receipts: "Receipts & Statement",
    complaints: "Complaints"
  };
  const tabTitle = TAB_TITLES[currentTab] || currentTab;
  const v53 = "\n        <div class=\"view-header no-print\" style=\"display:flex; align-items:center; gap:1rem; padding:1rem; background:white; position:sticky; top:0; z-index:100; border-bottom:1px solid #eee;\">\n            <button class=\"btn btn-ghost btn-icon\" onclick=\"window.closePageView()\">\n                <i data-lucide=\"arrow-left\"></i>\n            </button>\n            <h2 style=\"font-size:1.1rem; margin:0;\">" + escapeHtml(tabTitle) + "</h2>\n        </div>\n    ";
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
    } else if (currentTab === "extraclasses") {
      v54 = await renderParentExtraClasses();
    }
    // Abort stale async response if user switched tabs or children while loading (QA-39)
    if (window._parentTabReqId !== myTabReqId || currentTab !== activeTabAtStart || (selectedChild?.id || null) !== activeChildIdAtStart) {
      return;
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
    if (window._parentTabReqId !== myTabReqId) return;
    v52.innerHTML = v53 + "<p class=\"error\" style=\"padding:2rem;text-align:center;\">Error loading records.</p>";
  }
}
window.loadTabContent = loadTabContent;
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

window.portalHandleBack = function () {
  const contentArea = document.getElementById("child-content-area");
  const isFullscreen = contentArea && contentArea.classList.contains("full-screen-view");
  if (isFullscreen) {
    window.closePageView();
    return true;
  }
  if (selectedChild && myChildren && myChildren.length > 1) {
    window.backToDashboard(true);
    return true;
  }
  return false;
};

window.addEventListener("popstate", v57 => {
  if (window.ignoreNextPopstate) {
    window.ignoreNextPopstate = false;
    return;
  }
  if (window.isModalTriggeredPopstate) {
    window.isModalTriggeredPopstate = false;
    document.body.classList.remove("modal-open");
    return;
  }
  const v58 = document.getElementById("modal-overlay");
  if (v58 && v58.classList.contains("open")) {
    return;
  }
  document.body.classList.remove("modal-open");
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
  const attMode = window._parentAttMode || 'regular';

  const toggleHtml = `
    <div style="display:flex; background:#e2e8f0; padding:4px; border-radius:12px; margin: 1rem 1rem 0.5rem 1rem; gap:4px;">
      <button class="btn btn-sm" style="flex:1; border-radius:8px; font-weight:700; ${attMode === 'regular' ? 'background:#fff; color:var(--primary); box-shadow:0 1px 3px rgba(0,0,0,0.1);' : 'background:transparent; color:#64748b;'}" onclick="window._parentAttMode='regular'; window.loadTabContent();">
        📋 Regular Attendance
      </button>
      <button class="btn btn-sm" style="flex:1; border-radius:8px; font-weight:700; ${attMode === 'extra' ? 'background:#d97706; color:#fff; box-shadow:0 1px 3px rgba(0,0,0,0.1);' : 'background:transparent; color:#64748b;'}" onclick="window._parentAttMode='extra'; window.loadTabContent();">
        ⚡ Extra Class Attendance
      </button>
    </div>
  `;

  if (attMode === 'extra') {
    return toggleHtml + (await window.renderParentExtraAttendanceCards());
  }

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
  return toggleHtml + "\n        <div class=\"card\" style=\"margin:1rem; padding:0; overflow:hidden;\">\n            " + (v61.length ? v61.map(v62 => "\n                <div style=\"padding:1rem; border-bottom:1px solid #f1f5f9; display:flex; justify-content:space-between; align-items:center;\">\n                    <span style=\"font-weight:600;\">" + formatDateLabel(v62.date) + "</span>\n                    <span class=\"badge " + (v62.status === "P" ? "badge-success" : "badge-error") + "\" style=\"font-size:0.7rem;\">" + (v62.status === "P" ? "PRESENT" : "ABSENT") + "</span>\n                </div>\n            ").join("") : "<p style=\"padding:2rem; text-align:center; color:var(--text-muted);\">No records found.</p>") + "\n        </div>\n    ";
}

window.parentExtraSubTab = "sessions";

window.switchParentExtraSubTab = function(subTab) {
  window.parentExtraSubTab = subTab;
  loadTabContent();
};

window.switchParentTestSeries = function(seriesTitle) {
  window._selectedParentTestSeries = seriesTitle;
  loadTabContent();
};

// ====================================================================
// REUSABLE EXTRA CLASS RENDERERS FOR PARENT PORTAL
// ====================================================================

window.renderParentExtraAttendanceCards = async function() {
  if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';

  let attList = [];
  try {
    const { data, error } = await v1
      .from("extra_class_attendance")
      .select("id, status, check_in_time, late_minutes, hw_status, remarks, created_at, extra_classes(id, class, subject, date, date_bs, start_time, end_time, topic, homework_task, teacher_id)")
      .eq("student_id", selectedChild.id)
      .order("created_at", { ascending: false })
      .limit(30);
    if (!error && data && data.length > 0) attList = data;
  } catch (e) {
    console.warn("Error loading extra class attendance for parent:", e);
  }

  // Fallback to local cache
  if (!attList || attList.length === 0) {
    try {
      const cachedAtt = JSON.parse(localStorage.getItem("cache_extra_class_attendance") || "[]");
      const myCached = cachedAtt.filter(r => String(r.student_id) === String(selectedChild.id));
      if (myCached.length > 0) attList = myCached;
    } catch(ce) {}
  }

  if (!attList || attList.length === 0) {
    return `
      <div class="card" style="margin:1rem; padding:3rem 1.5rem; text-align:center; border:1px dashed #cbd5e1; border-radius:16px;">
        <div style="width:52px; height:52px; background:#fef3c7; color:#d97706; border-radius:16px; display:flex; align-items:center; justify-content:center; margin:0 auto 0.75rem;">
          <i data-lucide="clock" style="width:26px; height:26px;"></i>
        </div>
        <h3 style="font-size:1.05rem; font-weight:800; color:#334155; margin:0 0 0.35rem 0;">No Extra Class Records Yet</h3>
        <p style="font-size:0.85rem; color:#94a3b8; max-width:420px; margin:0 auto; line-height:1.5;">
          When your child attends an extra morning or evening coaching class, exact arrival times, late minutes, and extra homework tracking will appear here.
        </p>
      </div>
    `;
  }

  return `
    <div style="display:flex; flex-direction:column; gap:1rem; margin:1rem;">
      ${attList.map(r => {
        const ec = r.extra_classes || {};
        const isAbsent = r.status === 'A';
        const isLate = r.status === 'L' || (r.late_minutes && r.late_minutes > 0);
        const lateMins = r.late_minutes || 0;
        const checkIn = r.check_in_time || "—";
        const schedStart = ec.start_time || "06:30 AM";
        const schedEnd = ec.end_time || "07:15 AM";
        const dateStr = ec.date_bs || formatDateLabel(ec.date) || "Recent";

        let statusBadge = "";
        if (isAbsent) {
          statusBadge = `<span class="badge" style="background:#fee2e2; color:#b91c1c; font-weight:800; font-size:0.75rem;"><i data-lucide="x-circle" style="width:12px; height:12px; margin-right:3px;"></i>ABSENT</span>`;
        } else if (isLate) {
          statusBadge = `<span class="badge" style="background:#ffedd5; color:#c2410c; font-weight:800; font-size:0.75rem;"><i data-lucide="clock" style="width:12px; height:12px; margin-right:3px;"></i>LATE BY ${lateMins} MINS</span>`;
        } else {
          statusBadge = `<span class="badge" style="background:#dcfce7; color:#15803d; font-weight:800; font-size:0.75rem;"><i data-lucide="check-circle" style="width:12px; height:12px; margin-right:3px;"></i>PRESENT (ON TIME)</span>`;
        }

        let hwBadge = "";
        if (r.hw_status === 'done') {
          hwBadge = `<span class="badge" style="background:#dcfce7; color:#15803d; font-size:0.72rem; font-weight:700;">✅ HW Done</span>`;
        } else if (r.hw_status === 'incomplete') {
          hwBadge = `<span class="badge" style="background:#ffedd5; color:#c2410c; font-size:0.72rem; font-weight:700;">⚠️ HW Incomplete</span>`;
        } else if (r.hw_status === 'missed') {
          hwBadge = `<span class="badge" style="background:#fee2e2; color:#b91c1c; font-size:0.72rem; font-weight:700;">❌ HW Missed</span>`;
        }

        return `
          <div class="card" style="padding:1.25rem; border-radius:16px; border:1px solid #e2e8f0; background:#fff; position:relative;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.75rem;">
              <div>
                <div style="font-size:0.75rem; color:#64748b; font-weight:700; text-transform:uppercase; margin-bottom:0.2rem;">
                  ${escapeHtml(dateStr)} • Extra Class
                </div>
                <h3 style="font-size:1.15rem; font-weight:800; color:var(--primary); margin:0;">
                  ${escapeHtml(ec.subject || "Extra Class")}
                </h3>
              </div>
              <div>${statusBadge}</div>
            </div>

            <!-- Timings & Arrival Box -->
            <div style="background:#f8fafc; padding:0.85rem 1rem; border-radius:12px; border:1px solid #edf2f7; margin-bottom:0.75rem; display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.75rem; font-size:0.85rem;">
              <div style="color:#475569;">
                <span style="font-size:0.72rem; color:#94a3b8; text-transform:uppercase; font-weight:700; display:block;">Scheduled Timing</span>
                <strong>${escapeHtml(schedStart)} – ${escapeHtml(schedEnd)}</strong>
              </div>
              ${!isAbsent ? `
                <div style="color:${isLate ? '#c2410c' : '#15803d'};">
                  <span style="font-size:0.72rem; color:#94a3b8; text-transform:uppercase; font-weight:700; display:block;">Student Arrival</span>
                  <strong>${escapeHtml(checkIn)}</strong> ${isLate ? `<span style="font-size:0.75rem; font-weight:700;">(${lateMins}m late)</span>` : ''}
                </div>
              ` : `
                <div style="color:#ef4444;">
                  <span style="font-size:0.72rem; color:#94a3b8; text-transform:uppercase; font-weight:700; display:block;">Status</span>
                  <strong>Missed Session</strong>
                </div>
              `}
            </div>

            <!-- Topic & Homework Details -->
            ${ec.topic ? `
              <div style="font-size:0.82rem; color:#334155; margin-bottom:0.4rem; display:flex; align-items:flex-start; gap:0.4rem;">
                <i data-lucide="book-marked" style="width:14px; height:14px; color:#4f46e5; margin-top:2px; flex-shrink:0;"></i>
                <span><strong>Topic Covered:</strong> ${escapeHtml(ec.topic)}</span>
              </div>
            ` : ''}

            ${ec.homework_task ? `
              <div style="font-size:0.82rem; color:#334155; margin-bottom:0.4rem; display:flex; align-items:flex-start; gap:0.4rem;">
                <i data-lucide="pencil" style="width:14px; height:14px; color:#10b981; margin-top:2px; flex-shrink:0;"></i>
                <div style="flex:1;">
                  <span><strong>Homework Assigned:</strong> ${escapeHtml(ec.homework_task)}</span>
                  ${hwBadge ? `<span style="margin-left:0.5rem;">${hwBadge}</span>` : ''}
                </div>
              </div>
            ` : ''}

            ${r.remarks ? `
              <div style="font-size:0.78rem; color:#64748b; font-style:italic; margin-top:0.4rem; padding-top:0.4rem; border-top:1px dashed #edf2f7;">
                <strong>Note:</strong> ${escapeHtml(r.remarks)}
              </div>
            ` : ''}
          </div>
        `;
      }).join("")}
    </div>
  `;
};

window.renderParentExtraRoutineTable = async function() {
  if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';

  let routines = [];
  try {
    const { data, error } = await v1
      .from("extra_class_routines")
      .select("*")
      .eq("class", selectedChild.class)
      .order("period_no");
    if (!error && data && data.length > 0) routines = data;
  } catch (e) {
    console.warn("Routine fetch error:", e);
  }

  if (!routines || routines.length === 0) {
    const cached = localStorage.getItem("cache_extra_class_routines_" + selectedChild.class);
    if (cached) routines = JSON.parse(cached);
  }

  const daysList = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const hasRoutines = routines && routines.length > 0;

  // Detect shifts
  const shiftsPresent = [...new Set((routines || []).map(r => r.shift || "Morning"))];
  if (shiftsPresent.length === 0) shiftsPresent.push("Morning");

  return `
    <div style="margin:1rem;">
      <div style="margin-bottom:1rem;">
        <h3 style="font-size:1.15rem; font-weight:800; color:var(--primary); margin:0;">
          📅 Extra Class Routine (${escapeHtml(selectedChild.class)})
        </h3>
        <p style="font-size:0.75rem; color:#64748b; margin:2px 0 0 0;">
          Flexible periods scheduled by school. Arrival attendance and lateness are recorded in Period 1.
        </p>
      </div>

      ${hasRoutines ? shiftsPresent.map(shiftName => {
        const shiftRoutines = routines.filter(r => (r.shift || "Morning") === shiftName);
        const periodNos = [...new Set(shiftRoutines.map(r => Number(r.period_no)))].sort((a,b) => a - b);
        if (periodNos.length === 0) return '';

        return `
          <div class="card" style="padding:1.25rem; border-radius:16px; border:1px solid #e2e8f0; background:#fff; margin-bottom:1.25rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem; flex-wrap:wrap; gap:0.5rem;">
              <div style="display:flex; align-items:center; gap:0.5rem;">
                <span style="font-size:1.1rem;">${shiftName === 'Evening' ? '🌙' : '☀️'}</span>
                <strong style="font-size:0.95rem; color:#1e293b;">${escapeHtml(shiftName)} Extra Class Timetable</strong>
              </div>
              <span class="badge" style="background:#fef3c7; color:#92400e; font-weight:800; font-size:0.75rem;">
                ${periodNos.length} Period${periodNos.length > 1 ? 's' : ''}
              </span>
            </div>

            <div style="overflow-x:auto;">
              <table style="width:100%; min-width:550px; border-collapse:collapse; font-size:0.82rem; margin-top:0.5rem;">
                <thead>
                  <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0; color:#475569; text-transform:uppercase; font-size:0.72rem;">
                    <th style="padding:8px 10px; text-align:left; width:110px;">Day</th>
                    ${periodNos.map(pNo => {
                      const sampleSlot = shiftRoutines.find(r => Number(r.period_no) === pNo);
                      return `
                        <th style="padding:8px 10px; text-align:left;">
                          <div style="display:flex; align-items:center; gap:4px;">
                            <span>Period ${pNo}</span>
                            ${pNo === 1 ? '<span class="badge" style="background:#fef3c7; color:#b45309; font-size:0.6rem; padding:1px 4px;">⚡ Arrival</span>' : ''}
                          </div>
                          ${sampleSlot ? `<div style="font-size:0.68rem; color:#64748b; font-weight:normal; text-transform:none;">${sampleSlot.start_time} – ${sampleSlot.end_time}</div>` : ''}
                        </th>
                      `;
                    }).join("")}
                  </tr>
                </thead>
                <tbody>
                  ${daysList.map((day, idx) => `
                    <tr style="border-bottom:1px solid #f1f5f9; background:${idx % 2 === 0 ? '#fff' : '#fafafa'};">
                      <td style="padding:8px 10px; font-weight:700; color:#1e293b;">${day}</td>
                      ${periodNos.map(pNo => {
                        const slot = shiftRoutines.find(r => r.day_of_week === day && Number(r.period_no) === pNo);
                        return `
                          <td style="padding:8px 10px;">
                            ${slot ? `
                              <strong style="color:${pNo === 1 ? 'var(--primary)' : '#0f172a'};">${escapeHtml(slot.subject)}</strong>
                              <div style="font-size:0.7rem; color:#64748b;">${escapeHtml(slot.start_time)} – ${escapeHtml(slot.end_time)}</div>
                            ` : '<span style="color:#94a3b8;">—</span>'}
                          </td>
                        `;
                      }).join("")}
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }).join("") : `
        <div class="card" style="padding:2rem 1rem; text-align:center; color:#94a3b8; border-radius:16px;">
          <i data-lucide="calendar" style="width:36px; height:36px; margin-bottom:0.5rem; opacity:0.5;"></i>
          <p style="margin:0; font-size:0.85rem;">No extra class routine published yet for ${escapeHtml(selectedChild.class)}.</p>
        </div>
      `}
    </div>
  `;
};

window.renderParentExtraMarksheetHtml = async function() {
  if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';

  let testList = [];
  try {
    const { data, error } = await v1
      .from("extra_class_test_results")
      .select("id, marks_obtained, is_absent, remarks, created_at, extra_class_tests(id, class, subject, test_type, title, date, date_bs, full_marks, pass_marks)")
      .eq("student_id", selectedChild.id)
      .order("created_at", { ascending: false });
    if (!error && data && data.length > 0) testList = data;
  } catch (e) {
    console.warn("Error loading test results for parent:", e);
  }

  // Fallback to local cache
  if (!testList || testList.length === 0) {
    try {
      const cachedResults = JSON.parse(localStorage.getItem("cache_extra_class_test_results") || "[]");
      const cachedTests = JSON.parse(localStorage.getItem("cache_extra_class_tests") || "[]");
      const testsMap = {};
      cachedTests.forEach(t => {
        testsMap[t.id] = t;
        const normKey = `${(t.class||"").toLowerCase()}_${(t.subject||"").toLowerCase()}_${(t.title||"").toLowerCase()}`;
        testsMap[normKey] = t;
      });
      const myCached = cachedResults.filter(r => String(r.student_id) === String(selectedChild.id));
      if (myCached.length > 0) {
        testList = myCached.map(r => {
          const normKey = `${(selectedChild.class||"").toLowerCase()}_${(r.subject||"").toLowerCase()}_${(r.test_title||"").toLowerCase()}`;
          const matchedTest = testsMap[r.test_id] || testsMap[normKey];

          const testSub = r.subject || matchedTest?.subject || "Mathematics";
          let refFm = 100;
          if (typeof getSubjectFullMarks === "function" || window.getSubjectFullMarks) {
            const fn = (typeof getSubjectFullMarks === "function") ? getSubjectFullMarks : window.getSubjectFullMarks;
            const fmObj = fn(testSub, selectedChild.class);
            refFm = (typeof fmObj === 'object' ? ((fmObj.thFull || 0) + (fmObj.prFull || 0)) : parseFloat(fmObj)) || 100;
          }
          const refPm = Math.ceil(refFm * 0.35);

          return {
            ...r,
            extra_class_tests: matchedTest || {
              id: r.test_id,
              class: selectedChild.class,
              subject: testSub,
              title: r.test_title || "First Friday Saturday Test",
              full_marks: r.full_marks || refFm,
              pass_marks: r.pass_marks || refPm,
              date_bs: r.date_bs || getLocalToday()
            }
          };
        });
      }
    } catch(ce) {}
  }

  if (!testList || testList.length === 0) {
    return `
      <div class="card" style="margin:1rem; padding:3rem 1.5rem; text-align:center; border:1px dashed #cbd5e1; border-radius:16px;">
        <div style="width:52px; height:52px; background:#fae8ff; color:#a855f7; border-radius:16px; display:flex; align-items:center; justify-content:center; margin:0 auto 0.75rem;">
          <i data-lucide="award" style="width:26px; height:26px;"></i>
        </div>
        <h3 style="font-size:1.05rem; font-weight:800; color:#334155; margin:0 0 0.35rem 0;">No Weekend Test Marksheets Yet</h3>
        <p style="font-size:0.85rem; color:#94a3b8; max-width:420px; margin:0 auto; line-height:1.5;">
          Friday and Saturday weekly test evaluations scored by extra class subject teachers (e.g. <strong>First Friday Saturday Test</strong>) will appear here formatted as an official report card marksheet.
        </p>
      </div>
    `;
  }

  // Extract unique test series headings
  const seriesSet = new Set();
  testList.forEach(r => {
    const title = r.extra_class_tests?.title || "First Friday Saturday Test";
    seriesSet.add(title);
  });
  const seriesList = Array.from(seriesSet);
  const activeSeries = window._selectedParentTestSeries || seriesList[0] || "First Friday Saturday Test";
  if (!window._selectedParentTestSeries) window._selectedParentTestSeries = activeSeries;

  // Filter test results for this series
  const seriesResults = testList.filter(r => (r.extra_class_tests?.title || "First Friday Saturday Test") === activeSeries);

  // Build calculations for the terminal-style marksheet
  let totalFm = 0;
  let totalPm = 0;
  let totalObtained = 0;
  let totalGradePoints = 0;
  let countTotal = seriesResults.length;
  let allPassed = true;

  const rowsHtml = seriesResults.map((r, idx) => {
    const t = r.extra_class_tests || {};
    const testSub = r.subject || t.subject || "Mathematics";
    let refFm = 100;
    if (typeof getSubjectFullMarks === "function" || window.getSubjectFullMarks) {
      const fn = (typeof getSubjectFullMarks === "function") ? getSubjectFullMarks : window.getSubjectFullMarks;
      const fmObj = fn(testSub, selectedChild.class);
      refFm = (typeof fmObj === 'object' ? ((fmObj.thFull || 0) + (fmObj.prFull || 0)) : parseFloat(fmObj)) || 100;
    }
    const refPm = Math.ceil(refFm * 0.35);

    const fm = Number(t.full_marks || r.full_marks || refFm);
    const pm = Number(t.pass_marks || r.pass_marks || refPm);
    const isAbs = !!r.is_absent;
    const marks = isAbs ? 0 : Number(r.marks_obtained || 0);
    totalFm += fm;
    totalPm += pm;
    totalObtained += marks;

    const pct = isAbs ? 0 : Math.round((marks / fm) * 100);
    let grade = "NG";
    let gp = 0.0;
    if (!isAbs) {
      if (pct >= 90) { grade = "A+"; gp = 4.0; }
      else if (pct >= 80) { grade = "A"; gp = 3.6; }
      else if (pct >= 70) { grade = "B+"; gp = 3.2; }
      else if (pct >= 60) { grade = "B"; gp = 2.8; }
      else if (pct >= 50) { grade = "C+"; gp = 2.4; }
      else if (pct >= 40) { grade = "C"; gp = 2.0; }
      else if (pct >= 35) { grade = "D"; gp = 1.6; }
      else { grade = "NG"; gp = 0.0; }
    }
    totalGradePoints += gp;

    const passed = !isAbs && marks >= pm;
    if (!passed) allPassed = false;

    return `
      <tr style="border-bottom:1px solid #e2e8f0;">
        <td style="padding:10px; text-align:center; font-weight:600;">${idx + 1}</td>
        <td style="padding:10px 12px; font-weight:700; color:#1e293b;">${escapeHtml(t.subject || "Subject")}</td>
        <td style="padding:10px; text-align:center;">${fm}</td>
        <td style="padding:10px; text-align:center;">${pm}</td>
        <td style="padding:10px; text-align:center; font-weight:800; color:var(--primary); font-size:0.95rem;">
          ${isAbs ? '<span style="color:#ef4444;">ABS</span>' : marks}
        </td>
        <td style="padding:10px; text-align:center; font-weight:800;">
          <span class="badge" style="background:${grade === 'A+' || grade === 'A' ? '#dcfce7' : grade === 'NG' ? '#fee2e2' : '#e0e7ff'}; color:${grade === 'A+' || grade === 'A' ? '#15803d' : grade === 'NG' ? '#b91c1c' : '#4338ca'}; font-weight:800;">
            ${grade}
          </span>
        </td>
        <td style="padding:10px; text-align:center; font-weight:700;">${gp.toFixed(1)}</td>
        <td style="padding:10px 12px; font-size:0.78rem; color:#64748b; font-style:italic;">${escapeHtml(r.remarks || "—")}</td>
      </tr>
    `;
  }).join("");

  const overallPct = totalFm > 0 ? ((totalObtained / totalFm) * 100).toFixed(1) : 0;
  const overallGpa = countTotal > 0 ? (totalGradePoints / countTotal).toFixed(2) : "0.00";
  let overallGrade = "NG";
  if (overallPct >= 90) overallGrade = "A+";
  else if (overallPct >= 80) overallGrade = "A";
  else if (overallPct >= 70) overallGrade = "B+";
  else if (overallPct >= 60) overallGrade = "B";
  else if (overallPct >= 50) overallGrade = "C+";
  else if (overallPct >= 40) overallGrade = "C";
  else if (overallPct >= 35) overallGrade = "D";

  return `
    <div style="margin:1rem;">
      <!-- Series Selector Filter -->
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:1rem;" class="no-print">
        <div>
          <label class="form-label" style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#64748b;">Select Weekend Test Series</label>
          <select class="form-input" style="font-weight:700; color:var(--primary); min-width:260px;" onchange="window.switchParentTestSeries(this.value)">
            ${seriesList.map(s => `<option value="${escapeHtml(s)}" ${s === activeSeries ? 'selected' : ''}>${escapeHtml(s)}</option>`).join("")}
          </select>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="window.print()" style="font-size:0.8rem; font-weight:700;">
          <i data-lucide="printer" style="width:14px; height:14px; margin-right:4px;"></i> Print / PDF Marksheet
        </button>
      </div>

      <!-- Official Report Card Marksheet Container -->
      <div class="card marksheet-card" style="background:#fff; border:2px solid #cbd5e1; border-radius:16px; padding:1.5rem; box-shadow:0 4px 6px -1px rgba(0,0,0,0.05);">
        <!-- School Header Banner -->
        <div style="text-align:center; border-bottom:2px solid var(--primary); padding-bottom:0.75rem; margin-bottom:1rem;">
          <div style="display:flex; align-items:center; justify-content:center; gap:0.75rem; margin-bottom:0.35rem;">
            <img src="logo.png" style="width:48px; height:48px; object-fit:contain;" onerror="this.style.display='none'">
            <div>
              <h2 style="font-size:1.2rem; font-weight:900; color:var(--primary); margin:0; letter-spacing:0.02em;">HOLY GARDEN ENGLISH SECONDARY SCHOOL</h2>
              <p style="font-size:0.72rem; color:#64748b; margin:2px 0 0 0; font-weight:600;">Byasi, Bhaktapur-2, Nepal • Estd: 1998</p>
            </div>
          </div>
          <div style="display:inline-block; background:#fef3c7; border:1px solid #fde68a; color:#92400e; padding:4px 16px; border-radius:20px; font-size:0.82rem; font-weight:800; text-transform:uppercase; margin-top:0.35rem;">
            ⚡ ${escapeHtml(activeSeries.toUpperCase())} — REPORT CARD
          </div>
        </div>

        <!-- Student Info Strip -->
        <div style="background:#f8fafc; border-radius:10px; padding:0.75rem 1rem; margin-bottom:1rem; display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:0.5rem; font-size:0.82rem; border:1px solid #edf2f7;">
          <div><span style="color:#64748b;">Student:</span> <strong>${escapeHtml(selectedChild.name)}</strong></div>
          <div><span style="color:#64748b;">Class:</span> <strong>${escapeHtml(selectedChild.class)}</strong></div>
          <div><span style="color:#64748b;">Roll No:</span> <strong>${escapeHtml(selectedChild.roll || "—")}</strong></div>
          <div><span style="color:#64748b;">Date:</span> <strong>${escapeHtml(seriesResults[0]?.extra_class_tests?.date_bs || seriesResults[0]?.extra_class_tests?.date || "—")}</strong></div>
        </div>

        <!-- Mark Ledger Table -->
        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:0.82rem; margin-bottom:1rem;">
            <thead>
              <tr style="background:#f1f5f9; color:#475569; border-bottom:2px solid #cbd5e1; font-size:0.75rem; text-transform:uppercase;">
                <th style="padding:10px; text-align:center; width:40px;">S.N.</th>
                <th style="padding:10px 12px; text-align:left;">Extra Class Subject</th>
                <th style="padding:10px; text-align:center;">FM</th>
                <th style="padding:10px; text-align:center;">PM</th>
                <th style="padding:10px; text-align:center;">Obtained</th>
                <th style="padding:10px; text-align:center;">Grade</th>
                <th style="padding:10px; text-align:center;">GP</th>
                <th style="padding:10px 12px; text-align:left;">Teacher Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>

        <!-- Summary Score Card Strip -->
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:1rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:1rem; font-size:0.85rem;">
          <div>
            <span style="color:#64748b; font-size:0.75rem; text-transform:uppercase; font-weight:700; display:block;">Total Marks</span>
            <strong style="font-size:1.15rem; color:var(--primary);">${totalObtained} / ${totalFm}</strong>
            <span style="color:#64748b; margin-left:0.25rem;">(${overallPct}%)</span>
          </div>
          <div>
            <span style="color:#64748b; font-size:0.75rem; text-transform:uppercase; font-weight:700; display:block;">Overall Performance</span>
            <strong style="font-size:1.15rem; color:#10b981;">GPA ${overallGpa}</strong>
            <span class="badge" style="background:#dcfce7; color:#15803d; font-weight:800; margin-left:0.35rem;">Grade ${overallGrade}</span>
          </div>
          <div style="text-align:right;">
            <span style="color:#64748b; font-size:0.75rem; text-transform:uppercase; font-weight:700; display:block;">Evaluation Status</span>
            ${allPassed ? `
              <span class="badge" style="background:#dcfce7; color:#15803d; font-weight:800; font-size:0.85rem; padding:4px 10px;">
                PASSED ✓
              </span>
            ` : `
              <span class="badge" style="background:#fee2e2; color:#b91c1c; font-weight:800; font-size:0.85rem; padding:4px 10px;">
                NEEDS PRACTICE
              </span>
            `}
          </div>
        </div>
        ${seriesList.length > 1 ? `
          <div class="no-print" style="margin-top:1.25rem; padding:1rem; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px;">
            <div style="font-size:0.78rem; font-weight:800; color:var(--primary); text-transform:uppercase; margin-bottom:0.65rem;">📈 Test Series Progress Trend</div>
            <div style="display:flex; flex-direction:column; gap:0.5rem;">
              ${seriesList.slice(0, 6).reverse().map(sTitle => {
                const sItems = testList.filter(r => (r.extra_class_tests?.title || "First Friday Saturday Test") === sTitle);
                const sFm = sItems.reduce((acc, r) => acc + Number(r.extra_class_tests?.full_marks || r.full_marks || 25), 0);
                const sObt = sItems.reduce((acc, r) => acc + (r.is_absent ? 0 : Number(r.marks_obtained || 0)), 0);
                const sPct = sFm > 0 ? Math.round((sObt / sFm) * 100) : 0;
                const barColor = sPct >= 80 ? "#16a34a" : sPct >= 50 ? "#4f46e5" : "#dc2626";
                return `
                  <div>
                    <div style="display:flex; justify-content:space-between; font-size:0.76rem; margin-bottom:2px;">
                      <span style="font-weight:700; color:#334155;">${escapeHtml(sTitle)}</span>
                      <strong style="color:${barColor};">${sPct}% (${sObt}/${sFm})</strong>
                    </div>
                    <div style="height:8px; background:#e2e8f0; border-radius:999px; overflow:hidden;">
                      <div style="height:100%; width:${Math.min(100, sPct)}%; background:${barColor}; border-radius:999px;"></div>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        ` : ""}
      </div>
    </div>
  `;
};

async function renderParentExtraClasses() {
  if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
  const subTab = window.parentExtraSubTab || "sessions";

  const subNavHtml = `
    <div style="display:flex; gap:0.5rem; margin:1rem; border-bottom:2px solid #edf2f7; padding-bottom:0.75rem; overflow-x:auto;">
      <button class="btn btn-sm" onclick="window.switchParentExtraSubTab('sessions')" style="background:${subTab === 'sessions' ? 'var(--primary)' : '#f1f5f9'}; color:${subTab === 'sessions' ? '#fff' : '#475569'}; font-weight:700; border-radius:10px; padding:0.5rem 0.85rem; white-space:nowrap;">
        <i data-lucide="clock" style="width:14px; height:14px; margin-right:4px;"></i> ⏱️ Attendance & HW
      </button>
      <button class="btn btn-sm" onclick="window.switchParentExtraSubTab('routine')" style="background:${subTab === 'routine' ? 'var(--primary)' : '#f1f5f9'}; color:${subTab === 'routine' ? '#fff' : '#475569'}; font-weight:700; border-radius:10px; padding:0.5rem 0.85rem; white-space:nowrap;">
        <i data-lucide="calendar" style="width:14px; height:14px; margin-right:4px;"></i> 📅 Extra Routine (45m)
      </button>
      <button class="btn btn-sm" onclick="window.switchParentExtraSubTab('tests')" style="background:${subTab === 'tests' ? 'var(--primary)' : '#f1f5f9'}; color:${subTab === 'tests' ? '#fff' : '#475569'}; font-weight:700; border-radius:10px; padding:0.5rem 0.85rem; white-space:nowrap;">
        <i data-lucide="award" style="width:14px; height:14px; margin-right:4px;"></i> 📝 Friday/Saturday Tests
      </button>
    </div>
  `;

  if (subTab === "sessions") {
    return subNavHtml + (await window.renderParentExtraAttendanceCards());
  } else if (subTab === "routine") {
    return subNavHtml + (await window.renderParentExtraRoutineTable());
  } else {
    return subNavHtml + (await window.renderParentExtraMarksheetHtml());
  }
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
      const isExtraClassHw = v83.subject && (v83.subject.includes("Extra Class") || v83.subject.startsWith("⚡"));
      const v87 = isExtraClassHw ? "#d97706" : (v86[v85.toUpperCase()] || "#94a3b8");
      const v88 = v83.teacher_id ? v75[v83.teacher_id] || null : null;
      return `
        <div class="card" style="padding:1rem; margin-bottom:0.75rem; border-left:${isExtraClassHw ? '4.5px solid #f59e0b' : (v84 ? '4px solid ' + v87 : '4px solid var(--primary)')}; position:relative;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem;">
            <h4 style="margin:0; color:var(--text-main); font-weight:700;">${escapeHtml(v83.subject)}</h4>
            <div style="display:flex; gap:0.35rem; align-items:center;">
              ${isExtraClassHw ? `<span class="badge" style="background:#fef3c7; color:#92400e; font-size:0.65rem; font-weight:800; padding:2px 8px; border-radius:12px; border:1px solid #fde68a;">⚡ Extra Class</span>` : ''}
              ${v84 ? `<span style="font-size:0.65rem; font-weight:800; color:${v87}; background:${v87}11; padding:2px 6px; border-radius:4px; border:1px solid ${v87}33;">${v85}</span>` : ''}
            </div>
          </div>
          <p style="font-size:0.85rem; color:var(--text-muted); margin:0.5rem 0;">${escapeHtml(v83.task)}</p>
          <div style="font-size:0.7rem; color:var(--text-muted); font-weight:600;">Due: ${window.formatDateLabel(v83.due || v83.date)}</div>
          ${v88 ? `<div style="display:flex;align-items:center;gap:0.3rem;margin-top:0.4rem;font-size:0.68rem;color:var(--text-muted);"><i data-lucide="user" style="width:11px;height:11px;flex-shrink:0;"></i><span>Assigned by <strong>${escapeHtml(v88)}</strong></span></div>` : ''}
        </div>
      `;
    };

    const pastLabelStr = targetPastBsDate === yesterdayBs ? `Yesterday (${yesterdayBs} BS)` : `${targetPastBsDate} BS`;

    return "\n            <div style=\"padding:1rem;\">\n                <h3 style=\"font-size:0.9rem; color:var(--primary); margin-bottom:1rem; display:flex; align-items:center; gap:0.5rem;\">\n                    <i data-lucide=\"calendar-days\" style=\"width:18px;\"></i> Today's Assignments\n                </h3>\n                " + (v76.length ? v76.map(v89 => v78(v89, false)).join("") : "<p style=\"font-size:0.85rem; color:var(--text-muted); padding:1rem; text-align:center; background:#f8fafc; border-radius:1rem;\">No homework assigned today.</p>") + "\n\n                <div style=\"margin-top:2rem; padding-top:1.5rem; border-top:1px solid #eee;\">\n                    <div style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;\">\n                        <h3 style=\"font-size:0.9rem; color:var(--text-main); margin:0;\">Past Records</h3>\n                        <input type=\"text\" id=\"hw-past-date-search\" class=\"form-input nepali-date-picker\" value=\"" + targetPastBsDate + "\" placeholder=\"YYYY-MM-DD (BS)\" style=\"padding:0.35rem 0.5rem; font-size:0.78rem; border-radius:8px; border:1px solid #cbd5e1; width:140px; background:#ffffff; text-align:center; cursor:text;\" onchange=\"window.searchPastHomework(this.value)\">\n                    </div>\n                    <p style=\"font-size:0.75rem; color:var(--text-muted); margin:0 0 1rem 0; font-weight:600;\">Showing past records for: <strong style=\"color:var(--primary);\">" + pastLabelStr + "</strong></p>\n                    \n                    " + (v77.length ? v77.map(v90 => v78(v90, true)).join("") : "<p style=\"font-size:0.85rem; color:var(--text-muted); text-align:center; padding:1rem; background:#f8fafc; border-radius:1rem;\">No homework records found for " + pastLabelStr + ".</p>") + "\n                </div>\n            </div>\n        ";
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

  const marksMode = window._parentMarksMode || 'terminal';
  const toggleHtml = `
    <div style="display:flex; background:#e2e8f0; padding:4px; border-radius:12px; margin: 1rem 1rem 0.5rem 1rem; gap:4px;" class="no-print">
      <button class="btn btn-sm" style="flex:1; border-radius:8px; font-weight:700; ${marksMode === 'terminal' ? 'background:#fff; color:var(--primary); box-shadow:0 1px 3px rgba(0,0,0,0.1);' : 'background:transparent; color:#64748b;'}" onclick="window._parentMarksMode='terminal'; window.loadTabContent();">
        📊 Terminal Examinations
      </button>
      <button class="btn btn-sm" style="flex:1; border-radius:8px; font-weight:700; ${marksMode === 'extra_tests' ? 'background:#d97706; color:#fff; box-shadow:0 1px 3px rgba(0,0,0,0.1);' : 'background:transparent; color:#64748b;'}" onclick="window._parentMarksMode='extra_tests'; window.loadTabContent();">
        ⚡ Friday & Saturday Tests
      </button>
    </div>
  `;

  if (marksMode === 'extra_tests') {
    return toggleHtml + (await window.renderParentExtraMarksheetHtml());
  }

  if (!window.subjectsDb || !window.subjectsDb.length) {
    try {
      const { data: sDb } = await v1.from("subjects").select("*");
      if (sDb) window.subjectsDb = sDb;
    } catch (e) {}
  }
  // Strictly query by verified student ID (never mix numeric roll number into student_id filter)
  const idList = [selectedChild.id];
  if (selectedChild.student_id && String(selectedChild.student_id) !== String(selectedChild.id)) {
    idList.push(selectedChild.student_id);
  }

  const {
    data: v97
  } = await v1.from("marks").select("term, subject, value, theory_marks, practical_marks, th_credit_hour, pr_credit_hour, th_full, pr_full").in("student_id", idList).order("updated_at", { ascending: false });
  const {
    data: v98
  } = await v1.from("student_practical_marks").select("*").in("student_id", idList).order("updated_at", { ascending: false });
  if ((!v97 || !v97.length) && (!v98 || !v98.length)) {
    return toggleHtml + "<p style=\"padding:2rem; text-align:center;\">Marks not released.</p>";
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
  termMarks = termMarks.filter(v => !(v.subject && (
    v.subject.startsWith('FINAL_GPA_') ||
    v.subject.startsWith('META_') ||
    v.subject.startsWith('ISSUE_DATE_') ||
    v.subject.startsWith('TERM_ISSUE_DATE_')
  )));

  const selTermLower = (v101 || "").toLowerCase().trim();
  const termPractical = (v98 || []).filter(p => {
    const pTerm = (p.term_id || p.term || "").toLowerCase().trim();
    return !pTerm || (window.isTermMatch ? window.isTermMatch(pTerm, v101) : (pTerm === selTermLower || selTermLower.includes(pTerm) || pTerm.includes(selTermLower)));
  });

  const subjectMap = new Map();
  termMarks.forEach(m => {
    const normName = window.normalizeSubjectName ? window.normalizeSubjectName(m.subject, selectedChild?.class) : m.subject;
    const key = normName.toLowerCase().trim();
    if (!subjectMap.has(key)) {
      subjectMap.set(key, { subject: normName, markRow: { ...m, subject: normName } });
    } else {
      const existing = subjectMap.get(key);
      const existingScore = parseFloat(existing.markRow.theory_marks !== undefined && existing.markRow.theory_marks !== null ? existing.markRow.theory_marks : (existing.markRow.value || 0));
      const newScore = parseFloat(m.theory_marks !== undefined && m.theory_marks !== null ? m.theory_marks : (m.value || 0));
      if (m.subject.toLowerCase().includes('skills') || m.subject.toLowerCase().includes('creative') || newScore >= existingScore) {
        subjectMap.set(key, { subject: normName, markRow: { ...m, subject: normName } });
      }
    }
  });

  termPractical.forEach(p => {
    const pScore = parseFloat(p.total_practical_score || 0);
    const pSubName = window.subjectsDb?.find(sub => String(sub.id) === String(p.subject_id))?.name || p.subject_id;
    const normName = window.normalizeSubjectName ? window.normalizeSubjectName(pSubName, selectedChild?.class) : pSubName;
    const key = normName.toLowerCase().trim();
    if (!subjectMap.has(key)) {
      if (pScore > 0) {
        subjectMap.set(key, {
          subject: normName,
          markRow: { subject: normName, term: v101, value: 0, theory_marks: 0, practical_marks: pScore, _prSet: true }
        });
      }
    } else {
      const existing = subjectMap.get(key);
      const curPr = parseFloat(existing.markRow.practical_marks || 0);
      if (pScore > 0 && !existing.markRow._prSet && curPr === 0) {
        existing.markRow.practical_marks = pScore;
        existing.markRow._prSet = true;
      }
    }
  });

  let v102 = Array.from(subjectMap.values()).map(item => item.markRow);
  if (window.sortSubjectsByStandardOrder) {
      v102 = window.sortSubjectsByStandardOrder(v102, selectedChild?.class);
  }

  function normalizeClassName(c) {
      return String(c || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  const childClsNorm = normalizeClassName(selectedChild?.class);

  const isMid = window.isMidTermExam ? window.isMidTermExam(v101) : (v101 || "").toLowerCase().includes("mid");
  
  // Format subjects array for evaluation
  const evalSubjects = v102.map(m => {
    const rawSubName = m.subject || '';
    const normName = window.normalizeSubjectName ? window.normalizeSubjectName(rawSubName, selectedChild?.class) : rawSubName;
    const isLowGrade = ['1','2','3'].some(n => childClsNorm === `grade${n}` || childClsNorm === n);
    let displayName = normName;
    if (isLowGrade && (normName === 'Social Studies' || rawSubName.toLowerCase().trim() === 'social')) {
      displayName = 'Mero Serofero';
    }
    return {
      id: m.subjectId || m.subject,
      name: displayName,
      subject: displayName,
      thFull: m.th_full,
      prFull: m.pr_full,
      thCreditHour: m.th_credit_hour,
      prCreditHour: m.pr_credit_hour
    };
  });

  if (selectedChild && !selectedChild.dob && selectedChild.id) {
    try {
      const { data: stData } = await v1.from("students").select("dob").eq("id", selectedChild.id).maybeSingle();
      if (stData?.dob) {
        selectedChild.dob = stData.dob;
      }
    } catch (e) {}
  }

  const evalResult = window.calculateStudentTermResult 
    ? window.calculateStudentTermResult(selectedChild, { name: v101, term: v101, type: isMid ? 'mid-term' : 'terminal' }, evalSubjects, v102, { cls: selectedChild?.class })
    : null;

  let finalGpaDisplay = evalResult ? evalResult.gpa : "—";
  if (finalGpaDisplay === "—" && gpaPush) {
    const rawGpaVal = parseFloat(gpaPush.subject.replace('FINAL_GPA_', ''));
    if (!isNaN(rawGpaVal)) {
      finalGpaDisplay = (rawGpaVal > 10) ? (rawGpaVal / 100).toFixed(2) : (rawGpaVal === 0 ? 'NG' : rawGpaVal.toFixed(2));
    }
  }

  const rankPush = (v97 || []).find(v => v.subject && v.subject.startsWith('META_RANK_') && (window.isTermMatch ? window.isTermMatch(v.term, v101) : v.term === v101));
  let rankDisplay = '';
  if (rankPush) {
    const rVal = rankPush.subject.replace('META_RANK_', '').trim();
    if (rVal && rVal !== '0' && rVal !== '-') rankDisplay = rVal;
  }

  const wdPush = (v97 || []).find(v => v.subject && v.subject.startsWith('META_WD_') && (window.isTermMatch ? window.isTermMatch(v.term, v101) : v.term === v101));
  const attPush = (v97 || []).find(v => v.subject && v.subject.startsWith('META_ATT_') && (window.isTermMatch ? window.isTermMatch(v.term, v101) : v.term === v101));
  const totalWorkingDays = wdPush ? (wdPush.subject.replace('META_WD_', '').trim() || '-') : '-';
  const presentDays = attPush ? (attPush.subject.replace('META_ATT_', '').trim() || '-') : '-';

  const termIssueDate = window.getEduScoreTermIssueDate
    ? await window.getEduScoreTermIssueDate(v101, v97)
    : (getEduScoreTermIssueDate ? await getEduScoreTermIssueDate(v101, v97) : (window.getLocalToday ? window.getLocalToday() : new Date().toISOString().split('T')[0]));

  const gradeSheetHtml = evalResult && window.buildGradeSheetHTML ? window.buildGradeSheetHTML(evalResult, {
    profile: {
      name: 'Holy Garden English Secondary School',
      address: 'Byasi, Bhaktapur-2, Nepal',
      estd: '1992',
      slogan: 'Education is the bulwark of the nation',
      logo: 'eduscore/logo.png',
      headTeacher: 'Shree Krishna Suwal'
    },
    publishDate: termIssueDate,
    classTeacherName: window.currentHomeroomTeacher ? window.currentHomeroomTeacher.full_name : '',
    rank: rankDisplay || '-',
    totalWorkingDays,
    presentDays
  }) : '';

  return toggleHtml + `
      <div style="padding:1rem;" class="no-print">
          <select class="form-input" onchange="window.switchMarksTerm(this.value)">
              ${v100.map(v110 => "<option " + (v110 === v101 ? "selected" : "") + ">" + v110 + "</option>").join("")}
          </select>
      </div>
      <div class="grade-sheet-scroll-wrap" style="padding:0 0.75rem 1rem 0.75rem; max-width:100%; overflow-x:auto; box-sizing:border-box;">
          ${gradeSheetHtml}
          <div style="text-align:center; margin-top: 20px;" class="no-print">
              <button onclick="window.printParentGradeSheet()" style="padding:10px 30px; font-size:14px; background:#4f46e5; color:white; border:none; border-radius:8px; cursor:pointer;" id="gradesheet-print-btn">Print / Download PDF</button>
          </div>
      </div>
  `;
}

window.printParentGradeSheet = function() {
  const nativePlugin = window.Capacitor?.Plugins?.HolyGardenNative;
  const gsEl = document.querySelector('#child-tab-content .grade-sheet');
  if (window.Capacitor?.isNativePlatform?.() && nativePlugin && typeof nativePlugin.printHtml === 'function' && gsEl) {
    const htmlDoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:0;}body{margin:0;padding:0;background:#fff;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style></head><body>' + gsEl.outerHTML + '</body></html>';
    nativePlugin.printHtml({
      html: htmlDoc,
      baseUrl: window.location.href,
      jobName: 'Student Grade Sheet',
      landscape: false
    }).catch(err => {
      console.error('Parent native print failed:', err);
      window.print();
    });
    return;
  }
  window.print();
};

async function renderLessonPlans() {
    if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
    try {
        const { data, error } = await v1
            .from('lesson_plans')
            .select('id, class_name, subject, topic, objectives, activities, materials, assessment, date, is_hidden')
            .eq('class_name', selectedChild.class)
            .or('is_hidden.is.null,is_hidden.eq.false')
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
  if (!v129) return;
  const v130 = v129.querySelector(".view-header")?.outerHTML || "";
  v129.innerHTML = v130 + "<div class=\"spinner-wrap\"><div class=\"spinner\"></div></div>";
  try {
    const v131 = await renderMarks(v128);
    v129.innerHTML = v130 + v131;
    if (window.lucide) {
      lucide.createIcons();
    }
  } catch (err) {
    console.error("switchMarksTerm error:", err);
    v129.innerHTML = v130 + `<div style="padding:2rem; text-align:center; color:var(--error);">Failed to load marks for this term. <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="window.switchMarksTerm(${JSON.stringify(String(v128 || '')).replace(/"/g, '&quot;')})">Retry</button></div>`;
    toast("Failed to load marks. Please check your connection.");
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
  const filteredMsgs = (v132 || []).filter(m => isTargetedToChild({ ...m, type: "message", title: m.subject }, selectedChild));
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

let _submittingComplaint = false;
window.submitComplaint = async function() {
  if (_submittingComplaint) return;
  const category = document.getElementById("complaint-category")?.value || "General";
  const message = (document.getElementById("complaint-message")?.value || "").trim();
  
  if (!message) {
      toast("Please enter a message.");
      return;
  }

  const submitBtn = document.querySelector("button[onclick*='submitComplaint']");
  const origHtml = submitBtn ? submitBtn.innerHTML : "";
  _submittingComplaint = true;
  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Submitting..."; }

  try {
    const { error } = await v1.from('parent_complaints').insert([{
        student_id: selectedChild.id,
        parent_id: currentParent.id,
        category: category,
        message: message,
        status: 'Pending'
    }]);

    if (error) {
        console.error("Error submitting complaint:", error);
        toast("Failed to submit. Please try again.");
    } else {
        toast("Message sent securely to Admin!");
        window.switchTab("complaints"); // reload tab
    }
  } finally {
    _submittingComplaint = false;
    if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = origHtml; }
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

    const v155 = `
        <div style="padding: 1rem; background: #f1f5f9; margin-bottom: 1rem; border-radius: 0.75rem;">
            <label class="form-label" style="font-size: 0.7rem;">Routine Type</label>
            <select id="parent-routine-type" class="form-input" onchange="window._changeParentRoutine(this.value)">
                <option value="Class" ${selectedRoutineType === "Class" ? "selected" : ""}>Standard Class Routine</option>
                <option value="Extra" ${selectedRoutineType === "Extra" ? "selected" : ""}>⚡ Extra Class Routine</option>
                <option value="Exam" ${selectedRoutineType === "Exam" ? "selected" : ""}>Exam Schedule</option>
            </select>
            ${selectedRoutineType === "Exam" ? `
            <label class="form-label" style="font-size: 0.7rem; margin-top:0.5rem;">Assigned Exam Term</label>
            <select id="parent-routine-term" class="form-input" onchange="window._changeParentRoutineTerm(this.value)">
                ${termOptionsHtml}
            </select>
            ` : ''}
        </div>
    `;

    if (selectedRoutineType === "Extra") {
      return v155 + (await window.renderParentExtraRoutineTable());
    }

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
              <div class="card" style="margin-bottom: 2rem; padding: 1rem; max-width:100%; overflow:hidden; box-sizing:border-box; background: #fff; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); border: 1px solid #e2e8f0; font-family: 'Times New Roman', serif;">
                  <div style="text-align:center; margin-bottom: 1rem; padding-bottom: 0.75rem; border-bottom: 2px solid #000;">
                      <h2 style="color:#000; margin:0 0 0.25rem 0; font-weight:800; font-size:1.15rem; text-transform:uppercase;">Holy Garden English Secondary School</h2>
                      <p style="margin:0 0 0.4rem 0; font-size:0.85rem; font-weight:600; color:#333;">Byasi, Bhaktapur-2</p>
                      <h3 style="color:#000; margin:0; font-size:1.05rem; font-weight:700;">Class ${escapeHtml(selectedChild.class)} Weekly Routine</h3>
                  </div>
                  <div style="overflow-x:auto; max-width:100%;">
                      <table style="width:100%; min-width:560px; border-collapse:collapse; border:2px solid #000; text-align:center; color:#000;">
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
  const v190 = "\n        <div style=\"padding:1rem;\">\n            <h3 style=\"font-size:1.1rem; font-weight:700;\">Request Leave</h3>\n            <form id=\"leave-form\" class=\"card\" style=\"padding:1.5rem; margin-top:1rem;\">\n                <div class=\"form-group\">\n                    <label class=\"form-label\">Start Date</label>\n                    <input type=\"text\" id=\"l-start\" class=\"form-input nepali-date-picker\" required>\n                </div>\n                <div class=\"form-group\">\n                    <label class=\"form-label\">End Date</label>\n                    <input type=\"text\" id=\"l-end\" class=\"form-input nepali-date-picker\" required>\n                </div>\n                <div class=\"form-group\">\n                    <label class=\"form-label\">Reason</label>\n                    <textarea id=\"l-reason\" class=\"form-input\" placeholder=\"Why is this leave required?\" required style=\"min-height:100px;\"></textarea>\n                </div>\n                <button type=\"submit\" class=\"btn btn-primary btn-block\">Submit Application</button>\n            </form>\n            " + v189 + "\n        </div>\n    ";
  return v190;
}
let _submittingLeave = false;
async function handleLeaveSubmit(v194) {
  v194.preventDefault();
  if (_submittingLeave) return;
  const v195 = (document.getElementById("l-start")?.value || "").trim();
  const v196 = (document.getElementById("l-end")?.value || "").trim();
  const v197 = (document.getElementById("l-reason")?.value || "").trim();
  if (!v195 || !v196 || !v197) {
    toast("Please fill in Start Date, End Date, and Reason.");
    return;
  }
  // PAR-OPS-08: Strict BS date format validation before BS2AD conversion
  const bsDateRe = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[0-2])$/;
  if (!bsDateRe.test(v195) || !bsDateRe.test(v196)) {
    toast("Please select valid BS dates (YYYY-MM-DD, year 2070+).");
    return;
  }
  if (parseInt(v195.slice(0, 4), 10) < 2070 || parseInt(v196.slice(0, 4), 10) < 2070) {
    toast("Please enter valid Bikram Sambat (BS) dates.");
    return;
  }
  const v199 = window.NepaliFunctions ? window.NepaliFunctions.BS2AD(v195) : v195;
  const v200 = window.NepaliFunctions ? window.NepaliFunctions.BS2AD(v196) : v196;
  if (!v199 || !v200) {
    toast("Invalid BS date selected. Please pick a valid date.");
    return;
  }
  if (String(v200) < String(v199)) {
    toast("End Date cannot be earlier than Start Date.");
    return;
  }
  const submitBtn = v194.target?.querySelector?.('button[type="submit"]');
  const origText = submitBtn ? submitBtn.textContent : "";
  _submittingLeave = true;
  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Submitting..."; }
  try {
    toast("Finding Homeroom Teacher...", 3000);
    const v198 = await fetchHomeroomTeacher(selectedChild.class);
    if (!v198) {
      toast("No Homeroom Teacher assigned to this class yet.");
      return;
    }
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
  } finally {
    _submittingLeave = false;
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
  }
}
async function renderAccount() {
  const [{ data: feesRaw }, { data: acctSettings }, { data: onlineClaims }] = await Promise.all([
    v1.from("fees").select("*").eq("student_id", selectedChild.id).order("created_at", { ascending: false }).limit(50),
    Promise.resolve(v1.from("accounting_settings").select("school_pan, fonepay_qr_url, fonepay_merchant_name").eq("id", 1).maybeSingle()).catch(() => ({ data: null })),
    Promise.resolve(v1.from("online_payments").select("*").eq("student_id", selectedChild.id).order("created_at", { ascending: false }).limit(20)).catch(() => ({ data: [] }))
  ]);

  const activeFees = (feesRaw || []).filter(f => f.status !== "voided" && f.status !== "reversal" && f.status !== "carried_forward");
  let totalOutstanding = 0;
  activeFees.forEach(f => {
    totalOutstanding += Math.max(0, (Number(f.total_fee) || 0) - (Number(f.paid_amount) || 0));
  });

  const qrUrl = acctSettings?.fonepay_qr_url || "./fonepay_qr.jpg";
  const merchantName = acctSettings?.fonepay_merchant_name || "Holy Garden School";
  const schoolPan = acctSettings?.school_pan ? ` · PAN: ${escapeHtml(acctSettings.school_pan)}` : "";
  const firstUnpaid = activeFees.find(f => Math.max(0, (Number(f.total_fee) || 0) - (Number(f.paid_amount) || 0)) > 0);

  window._parentAccountCtx = { qrUrl, merchantName, schoolPan: acctSettings?.school_pan || "", activeFees };

  const claimsHtml = (onlineClaims || []).length ? `
    <h4 style="margin:1.25rem 0 0.65rem 0;">Online FonePay Submissions</h4>
    ${(onlineClaims || []).map(p => {
      const badgeColor = p.status === "approved" ? "#16a34a" : (p.status === "rejected" ? "#dc2626" : "#d97706");
      const badgeBg = p.status === "approved" ? "#dcfce7" : (p.status === "rejected" ? "#fee2e2" : "#fef3c7");
      return `
        <div class="card" style="margin-bottom:0.6rem; padding:0.85rem 1rem; border-left:4px solid ${badgeColor};">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <div style="font-weight:700; font-size:0.86rem;">Ref: ${escapeHtml(p.reference)}</div>
              <small style="color:var(--text-muted);">${p.created_at ? formatDateLabel(p.created_at.split("T")[0]) : ""}${p.reject_reason ? " · " + escapeHtml(p.reject_reason) : ""}</small>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:800;">Rs. ${Number(p.amount || 0).toLocaleString()}</div>
              <span style="font-size:0.65rem; font-weight:800; color:${badgeColor}; background:${badgeBg}; padding:2px 6px; border-radius:4px; text-transform:uppercase;">${escapeHtml(p.status)}</span>
            </div>
          </div>
        </div>`;
    }).join("")}
  ` : "";

  window._parentFonepayBills = {};
  if (firstUnpaid) {
    window._parentFonepayBills[String(firstUnpaid.id)] = {
      id: String(firstUnpaid.id),
      due: Math.max(0, (Number(firstUnpaid.total_fee) || 0) - (Number(firstUnpaid.paid_amount) || 0)),
      title: String(firstUnpaid.term_or_month || "Fee")
    };
  }
  (activeFees || []).forEach(f => {
    const due = Math.max(0, (Number(f.total_fee) || 0) - (Number(f.paid_amount) || 0));
    if (due > 0) window._parentFonepayBills[String(f.id)] = { id: String(f.id), due, title: String(f.term_or_month || "Fee") };
  });
  return `
        <div style="padding:1rem;">
            <div class="card" style="background:var(--primary-light); text-align:center; padding:1.75rem; border-radius:1.5rem;">
                <div style="font-weight:800; font-size:0.75rem; color:var(--primary); text-transform:uppercase;">TOTAL OUTSTANDING${schoolPan}</div>
                <h1 style="font-size:2.4rem; margin:0.5rem 0; color:${totalOutstanding > 0 ? "#dc2626" : "#16a34a"};">Rs. ${totalOutstanding.toLocaleString()}</h1>
                ${firstUnpaid ? `<button class="btn btn-primary btn-sm" style="margin-top:0.5rem;" data-fp-id="${escapeHtml(String(firstUnpaid.id))}" onclick="const b=window._parentFonepayBills[this.dataset.fpId]; if(b) window.openParentFonepayModal(b.id, b.due, b.title);">Pay Bill via FonePay QR</button>` : ""}
            </div>
            
            <h4 style="margin:1.5rem 0 0.75rem 0;">Fee History</h4>
            ${activeFees.length ? activeFees.map(f => {
              const due = Math.max(0, (Number(f.total_fee) || 0) - (Number(f.paid_amount) || 0));
              return `
                <div class="card" style="margin-bottom:0.75rem; padding:1rem; border-left:4px solid ${due > 0 ? "#ef4444" : "#10b981"};">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;">
                        <div>
                            <div style="font-weight:700;">${escapeHtml(f.term_or_month)}</div>
                            <small style="color:var(--text-muted);">Due: ${f.due_date ? formatDateLabel(f.due_date) : "N/A"} · Paid: Rs. ${Number(f.paid_amount || 0).toLocaleString()}</small>
                        </div>
                        <div style="text-align:right;">
                            <div style="font-weight:800; color:${due > 0 ? "#dc2626" : "#16a34a"};">${due > 0 ? "Rs. " + due.toLocaleString() : "Cleared"}</div>
                            <small style="color:var(--text-muted);">Total: Rs. ${Number(f.total_fee || 0).toLocaleString()}</small>
                            ${due > 0 ? `<div style="margin-top:4px;"><button class="btn btn-xs btn-primary" style="font-size:0.7rem; padding:3px 8px;" data-fp-id="${escapeHtml(String(f.id))}" onclick="const b=window._parentFonepayBills[this.dataset.fpId]; if(b) window.openParentFonepayModal(b.id, b.due, b.title);">Pay FonePay</button></div>` : ""}
                        </div>
                    </div>
                </div>`;
            }).join("") : '<p style="text-align:center; color:var(--text-muted); padding:1rem;">No bills generated yet.</p>'}

            ${claimsHtml}

            <div style="margin-top:1.25rem; background:#fef3c7; border:1px solid #fcd34d; border-radius:1rem; padding:1.25rem; text-align:center;">
                <div style="font-weight:800; color:#92400e; font-size:0.98rem; margin-bottom:0.25rem;">${totalOutstanding > 0 ? "Pay Online via FonePay" : "Advance Fee Payment via FonePay"} (${escapeHtml(merchantName)})</div>
                ${acctSettings?.school_pan ? `<div style="font-size:0.75rem; font-weight:700; color:#78350f; margin-bottom:0.65rem;">School PAN No.: ${escapeHtml(acctSettings.school_pan)}</div>` : ""}
                <img src="${escapeHtml(qrUrl)}" style="width:190px; max-width:100%; height:auto; border-radius:12px; box-shadow:0 4px 6px -1px rgba(0,0,0,0.1); border:4px solid white; margin:0 auto;" alt="Fonepay QR">
                <div style="font-size:0.78rem; color:#78350f; margin-top:0.75rem; line-height:1.45;">
                    ${totalOutstanding > 0
                      ? "Scan the QR code to pay any unpaid bill, then submit your <strong>FonePay Trace / Transaction ID</strong> using <em>\"Pay FonePay\"</em> above. Once verified by the school accountant, your remaining fee deducts automatically."
                      : "All current dues are cleared! For advance tuition deposits, please pay via QR and share your FonePay reference with the School Accounts Office so a bill/receipt can be issued."
                    }
                </div>
            </div>
        </div>
    `;
}

window.openParentFonepayModal = function (feeId, maxDue, termTitle) {
  const ctx = window._parentAccountCtx || {};
  const qrUrl = ctx.qrUrl || "./fonepay_qr.jpg";
  const merchantName = ctx.merchantName || "Holy Garden School";
  openModal(`
    <div style="padding:0.25rem;">
      <h2 style="margin:0 0 0.25rem 0; font-size:1.1rem; font-weight:800; color:var(--primary);">📱 Pay via FonePay QR</h2>
      <p style="font-size:0.78rem; color:var(--text-muted); margin-bottom:0.85rem;">Bill: <strong>${escapeHtml(termTitle)}</strong> · Remaining Due: <strong>Rs. ${Number(maxDue).toLocaleString()}</strong></p>
      <div style="text-align:center; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:0.85rem; margin-bottom:0.85rem;">
        <img src="${escapeHtml(qrUrl)}" style="width:170px; height:auto; border-radius:8px; border:3px solid #fff;" alt="FonePay QR">
        <div style="font-size:0.78rem; font-weight:700; margin-top:0.35rem;">${escapeHtml(merchantName)}</div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
        <div class="form-group">
          <label class="form-label">Amount Paid (Rs.)</label>
          <input type="number" id="parent-fp-amount" class="form-input" value="${Number(maxDue) > 0 ? Number(maxDue) : ""}" placeholder="Enter amount" min="1" ${Number(maxDue) > 0 ? `max="${Number(maxDue)}"` : ""} step="0.01">
        </div>
        <div class="form-group">
          <label class="form-label">FonePay Trace / Ref ID</label>
          <input type="text" id="parent-fp-ref" class="form-input" placeholder="e.g. 9841234567">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Payer Name / Wallet / Bank Note</label>
        <input type="text" id="parent-fp-payer" class="form-input" value="${escapeHtml(currentParent?.full_name || "")}" placeholder="e.g. Global IME / eSewa">
      </div>
      <button class="btn btn-primary btn-block" id="btn-parent-fp-submit" onclick="window.submitParentFonepayPayment('${escapeHtml(String(feeId))}', ${Number(maxDue)})">Submit Payment Claim for Clearance</button>
      <button class="btn btn-ghost btn-block" style="margin-top:0.5rem;" onclick="window.closeModal()">Cancel</button>
    </div>
  `);
};

window.submitParentFonepayPayment = async function (feeId, maxDue) {
  if (!feeId) {
    toast("Online payment claims must be linked to an unpaid bill. Please contact the School Accounts Office for advance deposits.");
    return;
  }
  const amt = Number(document.getElementById("parent-fp-amount")?.value || 0);
  const ref = (document.getElementById("parent-fp-ref")?.value || "").trim();
  const payer = (document.getElementById("parent-fp-payer")?.value || "").trim();
  if (!amt || amt <= 0 || (Number(maxDue) > 0 && amt > Number(maxDue) + 0.01)) {
    toast(Number(maxDue) > 0 ? `Enter an amount between Rs. 1 and Rs. ${Number(maxDue).toLocaleString()}.` : "Enter a valid payment amount.");
    return;
  }
  if (!ref) {
    toast("Please enter the FonePay Trace / Transaction ID.");
    return;
  }
  const btn = document.getElementById("btn-parent-fp-submit");
  if (btn) { btn.disabled = true; btn.textContent = "Submitting..."; }
  try {
    const { data, error } = await v1.rpc("submit_online_payment", {
      p_fee_id: feeId || null,
      p_amount: amt,
      p_reference: ref,
      p_payer: payer || (currentParent?.full_name || "Parent")
    });
    if (error) throw error;
    toast("✅ Payment claim submitted! Accountant will verify and auto-clear your bill.");
    closeModal();
    if (typeof loadTabContent === "function") await loadTabContent();
  } catch (err) {
    toast("Error submitting FonePay claim: " + (err.message || err));
    if (btn) { btn.disabled = false; btn.textContent = "Submit Payment Claim for Clearance"; }
  }
};

window._payWithEsewa = function (v207) {
  toast("Use FonePay QR above to submit your online payment claim.");
};
function verifyEsewaPayment() {}
async function renderReceipts() {
  const [{ data: feesRaw }, { data: txRaw }, { data: acctSettings }] = await Promise.all([
    v1.from("fees").select("*").eq("student_id", selectedChild.id).order("created_at", { ascending: false }),
    Promise.resolve(v1.from("transactions").select("*").eq("student_id", selectedChild.id).order("created_at", { ascending: false })).catch(() => ({ data: [] })),
    Promise.resolve(v1.from("accounting_settings").select("school_pan").eq("id", 1).maybeSingle()).catch(() => ({ data: null }))
  ]);
  const activeFees = (feesRaw || []).filter(f => f.status !== "voided" && f.status !== "reversal" && Number(f.paid_amount || 0) > 0);
  const activeTx = (txRaw || []).filter(t => t.status !== "voided" && t.status !== "reversal" && Number(t.amount || 0) > 0);
  const schoolPan = acctSettings?.school_pan ? ` (PAN: ${escapeHtml(acctSettings.school_pan)})` : "";

  const rowsHtml = activeTx.length
    ? activeTx.map(t => `
        <div class="card" style="margin-bottom:0.85rem; padding:1.1rem; border:2px dashed #cbd5e1; background:#fdfdfd;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <div style="font-weight:800; color:var(--primary);">${escapeHtml(t.description || "Fee Payment")}</div>
              <small style="color:var(--text-muted);">${escapeHtml(t.receipt_no || ("VCH-" + (t.voucher_no || "")))} · ${t.date_ad ? formatDateLabel(t.date_ad) : (t.created_at ? formatDateLabel(t.created_at.split("T")[0]) : "")} · ${escapeHtml(t.payment_method || "Cash")}</small>
            </div>
            <div style="text-align:right;">
              <div style="font-size:1.15rem; font-weight:900; color:#16a34a;">Rs. ${Number(t.amount || 0).toLocaleString()}</div>
              <div style="font-size:0.6rem; font-weight:800; color:#10b981; background:#dcfce7; padding:2px 6px; border-radius:4px; display:inline-block;">PAID</div>
            </div>
          </div>
        </div>`).join("")
    : activeFees.map(f => `
        <div class="card" style="margin-bottom:0.85rem; padding:1.1rem; border:2px dashed #cbd5e1; background:#fdfdfd;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <div style="font-weight:800; color:var(--primary);">${escapeHtml(f.term_or_month)}</div>
              <small style="color:var(--text-muted);">${f.created_at ? formatDateLabel(f.created_at.split("T")[0]) : ""}</small>
            </div>
            <div style="text-align:right;">
              <div style="font-size:1.15rem; font-weight:900; color:#16a34a;">Rs. ${Number(f.paid_amount || 0).toLocaleString()}</div>
              <div style="font-size:0.6rem; font-weight:800; color:#10b981; background:#dcfce7; padding:2px 6px; border-radius:4px; display:inline-block;">PAID</div>
            </div>
          </div>
        </div>`).join("");

  return `
        <div style="padding:1rem;">
            <h3 style="margin-top:0;">Payment Receipts${schoolPan}</h3>
            ${rowsHtml || '<p style="text-align:center; color:var(--text-muted); padding:2rem;">No paid receipts found.</p>'}
        </div>
    `;
}
let notifChannel = null;
async function updateBadges() {
  try {
    if (!currentParent || !myChildren || myChildren.length === 0) return;
    const parentChildIds = [...new Set(myChildren.map(c => c.id).filter(Boolean))];
    const parentClasses = [...new Set(myChildren.map(c => c.class).filter(Boolean))];
    if (parentChildIds.length === 0) return;
    const lastMsgRead = localStorage.getItem("msg_last_read_" + currentParent.id) || "1970-01-01";
    const { data: msgData } = await v1.from("messages").select("id, target_type, target_value, recipient_id, subject, body, created_at").gt("created_at", lastMsgRead).limit(100);

    const unreadMsgs = (msgData || []).filter(m => isTargetedToParent({ ...m, type: "message", title: m.subject }, myChildren));
    const msgBadgeEl = document.getElementById("msg-badge");
    if (msgBadgeEl) {
      msgBadgeEl.style.display = unreadMsgs.length > 0 ? "block" : "none";
    }
    myChildren.forEach(child => {
      const dotEl = document.getElementById("dot-" + child.id);
      if (dotEl) {
        const hasMsg = (msgData || []).some(m => m.created_at > lastMsgRead && isTargetedToChild({ ...m, type: "message", title: m.subject }, child));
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
      const selectedChildHasMsg = (msgData || []).some(m => m.created_at > lastMsgRead && isTargetedToChild({ ...m, type: "message", title: m.subject }, selectedChild));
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
    const { data: notifData } = await v1.from("notifications").select("id, target_type, target_value, title, body, type, created_at").gt("created_at", lastNotifRead).limit(100);
    const unreadNotifs = (notifData || []).filter(n => isTargetedToParent(n, myChildren));
    const { data: noticesData } = await v1.from("notices").select("id, created_at").eq("is_active", true).gt("created_at", lastNotifRead).limit(10);
    const hasUnreadNotices = noticesData && noticesData.length > 0;
    const globalNotifBadgeEl = document.getElementById("global-notif-badge");
    if (globalNotifBadgeEl) {
      globalNotifBadgeEl.style.display = (unreadNotifs.length > 0 || hasUnreadNotices) ? "block" : "none";
    }
  } catch (err) {
    console.warn("updateBadges error", err);
  }
}
async function markMessagesAsRead() {
  try {
    localStorage.setItem("msg_last_read_" + currentParent.id, new Date().toISOString());
    if (selectedChild?.id) {
      v1.from("messages")
        .update({ is_read: true })
        .eq("is_read", false)
        .or(`recipient_id.eq.${selectedChild.id},target_value.eq.${selectedChild.id}`)
        .then(() => {}).catch(() => {});
    }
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
  }, async v252 => {
    const msg = v252.new;
    const msgItem = { ...msg, type: "message", title: msg.subject };
    if (isTargetedToParent(msgItem, myChildren)) {
      lastFetch.messages = 0;
      playNotificationSound();
      toast("📬 New Notice: " + (msg.subject || 'Message received'));
      window.showNoticePopupModal(msg);
      updateBadges();
      if (currentTab === "messages") {
        loadTabContent();
      }
      // DISPATCH LIVE MOBILE OS STATUS BAR NOTIFICATION
      const shownKey = "notif_pushed_" + msg.id;
      if (!localStorage.getItem(shownKey)) {
        const fired = await showSystemStatusBarNotification({
          title: "✉️ School Message: " + (msg.subject || "Holy Garden EMIS"),
          body: msg.body || "New direct message from school administration.",
          tag: "msg-" + msg.id,
          data: { actionType: "message", id: msg.id, target_value: msg.target_value || msg.recipient_id || "" }
        });
        if (fired) localStorage.setItem(shownKey, "1");
      }
    }
  })
  .on("postgres_changes", {
    event: "INSERT",
    schema: "public",
    table: "notifications"
  }, async payload => {
    const notif = payload.new;
    if (isTargetedToParent(notif, myChildren)) {
      playNotificationSound();
      toast("🔔 " + (notif.title || 'New Notification'));
      if (notif.type !== 'homework') {
        window.showNoticePopupModal(notif);
        updateBadges();
      } else {
        updateBadges();
      }
      // DISPATCH LIVE MOBILE OS STATUS BAR NOTIFICATION (Suppress daytime homework spam; handled by 5 PM digest)
      if (notif.type !== 'homework') {
        const shownKey = "notif_pushed_" + notif.id;
        if (!localStorage.getItem(shownKey)) {
          let title = "📢 " + (notif.title || "School Notification");
          if (notif.type === 'routine' || notif.type === 'exam') title = "📅 Exam Routine: " + (notif.title || "Published");
          else if (notif.type === 'mark' || notif.type === 'cas') title = "🎓 Marks Published: " + (notif.title || "Assessment Update");
          else if (notif.type === 'attendance') title = "⚠️ Attendance Alert: " + (notif.title || "Daily Attendance");
          else if (notif.type === 'hw_track') title = "✅ Homework Status: " + (notif.title || "Completion Update");
          else if (notif.type === 'message') title = "✉️ School Message: " + (notif.title || "Holy Garden EMIS");
          else if (notif.type === 'extra_attendance') title = notif.title || "⏱️ Extra Class Alert";
          else if (notif.type === 'extra_test') title = notif.title || "📝 Extra Class Test Result";

          const fired = await showSystemStatusBarNotification({
            title,
            body: notif.body || "",
            tag: "notif-" + notif.id,
            data: { actionType: notif.type || "notice", id: notif.id, target_value: notif.target_value || "" }
          });
          if (fired) localStorage.setItem(shownKey, "1");
        }
      }
    }
  })
  .on("postgres_changes", {
    event: "INSERT",
    schema: "public",
    table: "notices"
  }, async payload => {
    const notice = payload.new;
    if (notice && notice.is_active !== false) {
      playNotificationSound();
      toast("📢 " + (notice.title || "New School Notice"));
      window.showNoticePopupModal(notice);
      updateBadges();
      const shownKey = "notif_pushed_" + notice.id;
      if (!localStorage.getItem(shownKey)) {
        const fired = await showSystemStatusBarNotification({
          title: "📢 School Notice: " + (notice.title || "Announcement"),
          body: notice.body || "",
          tag: "notice-" + notice.id,
          data: { actionType: "notice", id: notice.id }
        });
        if (fired) localStorage.setItem(shownKey, "1");
      }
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
  if (document.visibilityState === "visible" && myChildren.length > 0) {
    if (!notifChannel) {
      initRealtime();
    }
    if (typeof pollForNewMessages === "function") {
      pollForNewMessages();
    }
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
    const submitBtn = v258.target?.querySelector?.('button[type="submit"]');
    if (submitBtn?.disabled) return;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Updating..."; }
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
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Update Password"; }
    }
  };
};
window.logout = async function () {
  try {
    stopNotificationPolling();
    if (window._parentNotifSyncCtrl && typeof window._parentNotifSyncCtrl.stop === "function") {
      window._parentNotifSyncCtrl.stop();
      window._parentNotifSyncCtrl = null;
    }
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
    
    // 1. Check Messages
    const { data: _allMsgs } = await v1.from('messages').select('id, target_type, target_value, recipient_id, subject, body, created_at').gt('created_at', _since).limit(20);
    const _newMsgs = (_allMsgs || []).filter(m => isTargetedToParent({ ...m, type: 'message', title: m.subject }, myChildren));
    if (_newMsgs.length > 0) {
      let anyPushed = false;
      for (const m of _newMsgs) {
        const shownKey = 'notif_pushed_' + m.id;
        if (!localStorage.getItem(shownKey)) {
          const fired = await showSystemStatusBarNotification({
            title: "✉️ School Message: " + (m.subject || "Holy Garden EMIS"),
            body: m.body || "",
            tag: "msg-" + m.id,
            data: { actionType: "message", id: m.id, target_value: m.target_value || m.recipient_id || "" }
          });
          if (fired) {
            localStorage.setItem(shownKey, "1");
            anyPushed = true;
          }
        }
      }
      if (anyPushed) {
        playNotificationChime();
        toast(`📬 ${_newMsgs.length > 1 ? _newMsgs.length + ' new messages' : 'New message'} from school!`);
        window.showNoticePopupModal(_newMsgs[0]);
      }
      updateBadges();
    }

    // 2. Check Notices table (School-Wide Announcements)
    const { data: _allNotices } = await v1.from('notices').select('*').eq('is_active', true).gt('created_at', _since).limit(10);
    if (_allNotices && _allNotices.length > 0) {
      for (const notc of _allNotices) {
        const shownKey = 'notif_pushed_' + notc.id;
        if (!localStorage.getItem(shownKey)) {
          const fired = await showSystemStatusBarNotification({
            title: "📢 School Notice: " + (notc.title || "Announcement"),
            body: notc.body || "",
            tag: "notice-" + notc.id,
            data: { actionType: "notice", id: notc.id }
          });
          if (fired) {
            localStorage.setItem(shownKey, "1");
            playNotificationChime();
            toast(`📢 New School Notice: ${notc.title}`);
            window.showNoticePopupModal(notc);
          }
        }
      }
      updateBadges();
    }

    // 3. Check Notifications (Exam Routines, Marks, Targeted Notices)
    const { data: _allNotifs } = await v1.from('notifications').select('id, target_type, target_value, title, body, type, created_at').gt('created_at', _since).limit(20);
    const _newNotifs = (_allNotifs || []).filter(n => isTargetedToParent(n, myChildren));
    
    if (_newNotifs.length > 0) {
      for (const n of _newNotifs) {
        const shownKey = 'notif_pushed_' + n.id;
        if (localStorage.getItem(shownKey)) continue;
        if (n.type === 'notice') {
          const fired = await showSystemStatusBarNotification({
            title: "📢 School Notice: " + (n.title || "Announcement"),
            body: n.body || "",
            tag: "notif-notice-" + n.id,
            data: { actionType: "notice", id: n.id }
          });
          if (fired) {
            localStorage.setItem(shownKey, "1");
            playNotificationChime();
            toast(`📢 New School Notice: ${n.title}`);
            window.showNoticePopupModal(n);
          }
        } else if (n.type === 'routine' || n.type === 'exam') {
          const fired = await showSystemStatusBarNotification({
            title: "📅 Exam Routine: " + (n.title || "Published"),
            body: n.body || "",
            tag: "notif-routine-" + n.id,
            data: { actionType: "routine", id: n.id }
          });
          if (fired) {
            localStorage.setItem(shownKey, "1");
            playNotificationChime();
            toast(`📅 ${n.title}`);
          }
        } else if (n.type === 'mark' || n.type === 'cas') {
          const fired = await showSystemStatusBarNotification({
            title: "🎓 Marks Published: " + (n.title || "Terminal Marks"),
            body: n.body || "",
            tag: "notif-mark-" + n.id,
            data: { actionType: "marks", id: n.id }
          });
          if (fired) {
            localStorage.setItem(shownKey, "1");
            playNotificationChime();
            toast(`🎓 ${n.title}`);
          }
        }
        // Homework is strictly suppressed during daytime to avoid 7-8 spam alerts
      }
      updateBadges();
    }

    // 3. Evaluate 6:00 PM Daily Homework Batch Digest
    await checkAndDispatchEveningHomeworkDigest(myChildren);

    _lastMsgPollTimestamp = new Date().toISOString();
    localStorage.setItem('msg_last_poll_' + currentParent.id, _lastMsgPollTimestamp);
  } catch(e) {
    console.warn('Notification poll error', e);
  }
}

function startNotificationPolling() {
  stopNotificationPolling();
  // Avoid redundant overlapping 30s poll loop when unified NotificationHub sync is already active (QA-42)
  if (window._parentNotifSyncCtrl) return;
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
    let teacherProfiles = null;
    try {
      const rpcRes = await v1.rpc("get_teacher_directory");
      if (!rpcRes.error && Array.isArray(rpcRes.data)) teacherProfiles = rpcRes.data;
    } catch (_rpcErr) {}
    if (!teacherProfiles) {
      const { data: fbProfiles } = await v1.from("profiles").select("id, full_name, assigned_classes").eq("role", "teacher");
      teacherProfiles = fbProfiles;
    }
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

    if (window.reconcileCASOutcomesWithConfig) {
      v290 = window.reconcileCASOutcomesWithConfig(v288 || [], v281, v284, v282);
    } else if (v290.length === 0) {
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
    if (v285 === "1-3" || ["PG", "Nursery", "LKG", "UKG"].includes(v285)) {
      const isEarlyParent = ["PG", "Nursery", "LKG", "UKG"].includes(v285);
      v294 += "<h3 style=\"margin-top:0; color:var(--primary); font-size:1rem; font-weight:800;\">" + (isEarlyParent ? "Pre-Primary (" + escapeHtml(v285) + ") Continuous Monitoring" : "Class 1-3 Continuous Monitoring (100% CAS)") + "</h3>";
      v294 += "<table style=\"width:100%; border-collapse:collapse; text-align:left; font-size:0.9rem; margin-bottom:1.5rem;\">";
      v294 += "<thead><tr style=\"border-bottom:2px solid var(--border);\"><th style=\"padding:0.75rem 0.5rem;\">Learning Outcome / Indicator</th><th style=\"padding:0.75rem 0.5rem; width:140px; text-align:center;\">Regular Rating</th><th style=\"padding:0.75rem 0.5rem; width:140px; text-align:center;\">Support Rating</th></tr></thead><tbody>";
      v290.forEach(v302 => {
        const v303 = v293.find(v310 => v310.outcome_id === v302.id || (v302.id.startsWith && v302.id.startsWith("fallback-") && v310.outcome_id === v302.id));
        const v304 = v303 ? v303.phase1_rating : "";
        const v305 = v303 ? v303.phase2_rating : "";
        const v306 = v303 ? v303.remedial_status : "";
        const p1RemP13 = v303 && v303.phase1_remarks ? "<div style=\"font-size:0.72rem; color:#475569; margin-top:0.2rem;\"><strong>कैफियत:</strong> " + escapeHtml(v303.phase1_remarks) + "</div>" : "";
        const p2RemP13 = v303 && v303.phase2_remarks ? "<div style=\"font-size:0.72rem; color:#047857; margin-top:0.15rem;\"><strong>सहायता कैफियत:</strong> " + escapeHtml(v303.phase2_remarks) + "</div>" : "";
        const disBadgeP13 = v303 && v303.disability_override ? "<div style=\"display:inline-block; margin-top:0.2rem; background:#ede9fe; color:#5b21b6; padding:2px 6px; border-radius:4px; font-size:0.68rem; font-weight:700;\">♿ Accommodation: " + escapeHtml(v303.disability_override.replace(/_/g, " ")) + "</div>" : "";
        const v307 = v304 ? parseInt(v304, 10) : null;
        const v308 = v305 ? parseInt(v305, 10) : null;
        const v309 = (v308 !== null && !isNaN(v308)) ? v308 : ((v307 !== null && !isNaN(v307)) ? v307 : null);
        if (v309 !== null) {
          v295 += v309;
          v296++;
        }
        const descP13 = window.sanitizeNepaliText ? window.sanitizeNepaliText(v302.description) : v302.description;
        const r1Lbl13 = v307 && window.getCASRatingLevelInfo ? (v307 + " (" + window.getCASRatingLevelInfo(v307, v284).label + ")") : (v304 || "—");
        const r2Lbl13 = v308 && window.getCASRatingLevelInfo ? (v308 + " (" + window.getCASRatingLevelInfo(v308, v284).label + ")") : (v305 || "—");
        v294 += "<tr style=\"border-bottom:1px solid #f1f5f9;\">\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <span style=\"font-weight:700; color:var(--primary); font-size:0.75rem; display:block;\">[" + v302.indicator_code + "]</span>\n                        <span style=\"color:var(--text-main); font-weight:500;\">" + escapeHtml(descP13) + "</span>\n                        " + (v306 === "Requires Support" ? "<span class=\"badge badge-a\" style=\"margin-left:0.5rem; background:#fee2e2; color:#dc2626; padding:2px 6px; border-radius:4px; font-size:0.7rem; font-weight:700;\">Requires Support</span>" : "") + disBadgeP13 + p1RemP13 + p2RemP13 + "\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center; font-weight:700; color:var(--primary);\">" + escapeHtml(r1Lbl13) + "</td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center; font-weight:700; color:var(--success);\">" + escapeHtml(r2Lbl13) + "</td>\n                </tr>";
      });
      v294 += "</tbody></table>";
    } else {
      v294 += "<h3 style=\"margin-top:0; color:var(--primary); font-size:1rem; font-weight:800;\">Class 4-5 Continuous Evaluation (100% CAS — CDC 2083)</h3>";
      v294 += "<table style=\"width:100%; border-collapse:collapse; text-align:left; font-size:0.9rem; margin-bottom:1.5rem;\">";
      v294 += "<thead><tr style=\"border-bottom:2px solid var(--border);\"><th style=\"padding:0.75rem 0.5rem;\">Learning Outcome / Indicator</th><th style=\"padding:0.75rem 0.5rem; width:140px; text-align:center;\">Regular Evaluation</th><th style=\"padding:0.75rem 0.5rem; width:140px; text-align:center;\">Support Evaluation</th></tr></thead><tbody>";
      v290.forEach(v311 => {
        const v312 = v293.find(v318 => v318.outcome_id === v311.id || (v311.id.startsWith && v311.id.startsWith("fallback-") && v318.outcome_id === v311.id));
        const v313 = v312 ? v312.phase1_rating : "";
        const v314 = v312 ? v312.phase2_rating : "";
        const p1RemP45 = v312 && v312.phase1_remarks ? "<div style=\"font-size:0.72rem; color:#475569; margin-top:0.2rem;\"><strong>कैफियत:</strong> " + escapeHtml(v312.phase1_remarks) + "</div>" : "";
        const p2RemP45 = v312 && v312.phase2_remarks ? "<div style=\"font-size:0.72rem; color:#047857; margin-top:0.15rem;\"><strong>सहायता कैफियत:</strong> " + escapeHtml(v312.phase2_remarks) + "</div>" : "";
        const disBadgeP45 = v312 && v312.disability_override ? "<div style=\"display:inline-block; margin-top:0.2rem; background:#ede9fe; color:#5b21b6; padding:2px 6px; border-radius:4px; font-size:0.68rem; font-weight:700;\">♿ Accommodation: " + escapeHtml(v312.disability_override.replace(/_/g, " ")) + "</div>" : "";
        const v315 = v313 ? parseInt(v313, 10) : null;
        const v316 = v314 ? parseInt(v314, 10) : null;
        let v317 = v316 || v315;
        if (v317) {
          v295 += v317;
          v296++;
        }
        const descP45 = window.sanitizeNepaliText ? window.sanitizeNepaliText(v311.description) : v311.description;
        const r1Lbl45 = v315 && window.getCASRatingLevelInfo ? (v315 + " (" + window.getCASRatingLevelInfo(v315, v284).label + ")") : (v313 || "—");
        const r2Lbl45 = v316 && window.getCASRatingLevelInfo ? (v316 + " (" + window.getCASRatingLevelInfo(v316, v284).label + ")") : (v314 || "—");
        v294 += "<tr style=\"border-bottom:1px solid #f1f5f9;\">\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <span style=\"font-weight:700; color:var(--primary); font-size:0.75rem; display:block;\">[" + v311.indicator_code + "]</span>\n                        <span style=\"color:var(--text-main); font-weight:500;\">" + escapeHtml(descP45) + "</span>\n                        " + ((v315 === 1 || v315 === 2) && !v316 ? "<div style=\"background:#fee2e2; color:#dc2626; padding:0.35rem; border-radius:6px; font-size:0.75rem; font-weight:700; margin-top:0.25rem;\">⚠️ Additional support pending.</div>" : "") + disBadgeP45 + p1RemP45 + p2RemP45 + "\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center; font-weight:700; color:var(--primary);\">" + escapeHtml(r1Lbl45) + "</td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center; font-weight:700; color:var(--success);\">" + escapeHtml(r2Lbl45) + "</td>\n                </tr>";
      });
      v294 += "</tbody></table>";
    }
    const v297 = v296 * 4;
    const v298 = v297 > 0 ? (v295 / v297 * 100).toFixed(1) : 0;
    
    // Show Student Portfolio (Karyasanchayika) summary card for Pre-Primary, Class 1-3, and Class 4-5
    if (v285 === "1-3" || v285 === "4-5" || ["PG", "Nursery", "LKG", "UKG"].includes(v285)) {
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

    // Read-only Project & Practical Work Records (CDC 2083 p.7; graceful skip if table missing)
    try {
      const { data: ppRows, error: ppErr } = await v1
        .from("cas_project_practical_logs")
        .select("*")
        .eq("student_id", v280)
        .eq("subject", v281)
        .eq("term_id", v287)
        .order("recorded_date", { ascending: false });
      if (!ppErr && ppRows && ppRows.length > 0) {
        v294 += `
          <div style="margin-top:1rem; padding:1rem; background:#f0fdf4; border-radius:8px; border:1px solid #bbf7d0; margin-bottom:1rem;">
            <h4 style="margin:0 0 0.6rem 0; color:#166534; font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem;">
              <i data-lucide="flask-conical" style="width:16px; height:16px;"></i> Project &amp; Practical Work Records (परियोजना तथा प्रयोगात्मक कार्य अभिलेख)
            </h4>
            <table style="width:100%; border-collapse:collapse; font-size:0.76rem; background:#fff; border-radius:6px; overflow:hidden; border:1px solid #bbf7d0;">
              <thead><tr style="background:#dcfce7; color:#166534; text-align:left;"><th style="padding:0.4rem;">Date</th><th style="padding:0.4rem;">Type</th><th style="padding:0.4rem;">Unit</th><th style="padding:0.4rem;">Title &amp; Outcomes</th><th style="padding:0.4rem; text-align:center;">Level</th><th style="padding:0.4rem;">Feedback</th></tr></thead>
              <tbody>${ppRows.map(r => {
                const dt = r.recorded_date ? String(r.recorded_date).substring(0, 10) : "-";
                const outTxt = Array.isArray(r.outcomes_covered) ? r.outcomes_covered.join(", ") : (r.outcomes_covered || "");
                return `<tr style="border-top:1px solid #e2e8f0;"><td style="padding:0.4rem; white-space:nowrap;">${escapeHtml(dt)}</td><td style="padding:0.4rem; text-transform:capitalize;">${escapeHtml(r.work_type || "-")}</td><td style="padding:0.4rem;">${escapeHtml(r.unit || "-")}</td><td style="padding:0.4rem;"><strong>${escapeHtml(r.title || "")}</strong>${outTxt ? `<div style="font-size:0.68rem; color:#64748b;">Outcomes: ${escapeHtml(outTxt)}</div>` : ""}</td><td style="padding:0.4rem; text-align:center; font-weight:800; color:#15803d;">${escapeHtml(String(r.rating_level || "-"))}</td><td style="padding:0.4rem;">${escapeHtml(r.feedback || "")}</td></tr>`;
              }).join("")}</tbody>
            </table>
          </div>
        `;
      }
    } catch (_ppSkip) {}

    let v299 = "";
    const pctNum = parseFloat(v298) || 0;
    const g = window.getCASGradeFor45
      ? window.getCASGradeFor45(pctNum)
      : (pctNum >= 90 ? { grade: "A+", gpa: "4.0" } : pctNum >= 80 ? { grade: "A", gpa: "3.6" } : pctNum >= 70 ? { grade: "B+", gpa: "3.2" } : pctNum >= 60 ? { grade: "B", gpa: "2.8" } : pctNum >= 50 ? { grade: "C+", gpa: "2.4" } : pctNum >= 40 ? { grade: "C", gpa: "2.0" } : pctNum >= 35 ? { grade: "D", gpa: "1.6" } : { grade: "NG", gpa: "-" });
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
    const [notifRes, msgRes, noticeRes] = await Promise.all([
      v1.from("notifications").select("*").order("created_at", { ascending: false }).limit(40),
      v1.from("messages").select("*").order("created_at", { ascending: false }).limit(30),
      v1.from("notices").select("*").eq("is_active", true).order("created_at", { ascending: false }).limit(15)
    ]);
    if (notifRes.error && msgRes.error && noticeRes.error) throw notifRes.error;

    const notifItems = (notifRes.data || []).filter(n => isTargetedToParent(n, myChildren));
    const msgItems = (msgRes.data || [])
      .filter(m => isTargetedToParent({ ...m, type: "message", title: m.subject }, myChildren))
      .map(m => ({ ...m, type: "message", title: m.subject || "School Message", _source: "messages" }));
    const noticeItems = (noticeRes.data || [])
      .map(nt => ({ ...nt, type: "notice", target_type: "school", target_value: "all", _source: "notices" }));

    // Deduplicate dual-written entries (e.g. messages + notifications with same title/body)
    const seenSig = new Set();
    const filteredNotifs = [...msgItems, ...noticeItems, ...notifItems]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .filter(item => {
        const sig = `${item.type || ""}::${(item.title || "").trim()}::${(item.body || "").trim()}`;
        if (seenSig.has(sig)) return false;
        seenSig.add(sig);
        return true;
      })
      .slice(0, 50);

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
        } else if (v336.type === "extra_attendance" || v336.type === "extra_hw_track" || v336.type === "extra_test") {
          v340 = "zap";
        }
        let actionBtn = "";
        if (v336.type === "routine" || v336.type === "exam") {
          actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); if (window.switchTab) window.switchTab('routine', true);" style="margin-top:0.4rem; padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px;">View Routine</button>`;
        } else if (v336.type === "homework") {
          actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); if (window.switchTab) window.switchTab('homework', true);" style="margin-top:0.4rem; padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px;">View Homework</button>`;
        } else if (v336.type === "mark" || v336.type === "cas") {
          actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); if (window.switchTab) window.switchTab('marks', true);" style="margin-top:0.4rem; padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px;">View Marks</button>`;
        } else if (v336.type === "message") {
          actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); window.openParentTabSafely('messages');" style="margin-top:0.4rem; padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px;">View Messages</button>`;
        } else if (v336.type === "notice") {
          window._notifNoticeCache = window._notifNoticeCache || [];
          const nIdx = window._notifNoticeCache.push({
            subject: v336.title || "",
            body: v336.body || "",
            created_at: v336.created_at || ""
          }) - 1;
          actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); window.showNoticePopupModal(window._notifNoticeCache[${nIdx}]);" style="margin-top:0.4rem; padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px;">Read Notice</button>`;
        } else if (v336.type === "extra_attendance" || v336.type === "extra_hw_track") {
          actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); window._parentAttMode='extra'; if (window.switchTab) window.switchTab('attendance', true);" style="margin-top:0.4rem; padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px;">View Attendance</button>`;
        } else if (v336.type === "extra_test") {
          actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); window._parentMarksMode='extra_tests'; if (window.switchTab) window.switchTab('marks', true);" style="margin-top:0.4rem; padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px;">View Test Score</button>`;
        }

        return "<div class=\"card\" style=\"padding:1rem;margin-bottom:0.75rem;display:flex;gap:1rem;align-items:flex-start;\"><div style=\"background:var(--primary-light);color:var(--primary);width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;\"><i data-lucide=\"" + v340 + "\" style=\"width:16px;height:16px;\"></i></div><div style=\"flex:1;\"><h4 style=\"margin:0 0 0.25rem 0;font-size:0.9rem;font-weight:800;color:var(--text-main);\">" + escapeHtml(v336.title) + "</h4><p style=\"margin:0;font-size:0.8rem;color:var(--text-muted);line-height:1.4;\">" + escapeHtml(v336.body) + "</p><div style=\"display:flex; justify-content:space-between; align-items:center; margin-top:0.5rem;\"><div style=\"font-size:0.65rem;color:var(--text-muted);font-weight:700;\">" + v339 + "</div>" + actionBtn + "</div></div></div>";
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
window.openParentNotificationsFeed = window.openNotificationsFeed;
window.openParentTabSafely = async function (tab) {
  if (!selectedChild && myChildren && myChildren.length > 0 && window.viewChild) {
    await window.viewChild(myChildren[0].id, false);
  }
  if (window.switchTab) {
    window.switchTab(tab, true);
  }
};

// Listen for mobile status bar notification clicks dispatched by Service Worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data?.type === 'NOTIFICATION_ACTION_CLICK') {
      const d = event.data.data || {};
      if (d.childId && window.viewChild) {
        window.viewChild(d.childId, false);
      }
      if (d.actionType === 'homework') {
        if (window.switchTab) window.switchTab('homework', true);
      } else if (d.actionType === 'routine') {
        if (window.switchTab) window.switchTab('routine', true);
      } else if (d.actionType === 'marks' || d.actionType === 'mark') {
        if (window.switchTab) window.switchTab('marks', true);
      } else if (d.actionType === 'extraclasses' || d.actionType === 'extra_attendance') {
        window._parentAttMode = 'extra';
        if (window.switchTab) window.switchTab('attendance', true);
      } else if (d.actionType === 'extra_test') {
        window._parentMarksMode = 'extra_tests';
        if (window.switchTab) window.switchTab('marks', true);
      } else if (d.actionType === 'notice') {
        window.openNotificationsFeed();
      }
    }
  });
}

async function renderPortfolios() {
    window.renderPortfolios = renderPortfolios;
    if (!selectedChild) return '<p style="padding:2rem;text-align:center;">No child selected.</p>';
    try {
        const { data: portData, error: portError } = await v1.from('portfolios').select('*').eq('student_id', selectedChild.id).maybeSingle();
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
        const pct = Number(percentage) || 0;
        if (window.getCASGradeFor45) {
            const g = window.getCASGradeFor45(pct);
            return { grade: g.grade, gpa: g.gpa, desc: `${g.description || g.nepali || ''} / ${g.english || ''}`.replace(/^ \/ | \/ $/g, '') };
        }
        // Unified CDC 2083 8-level A+–NG scale (LetterGrading-2083 Schedule 1) for PG–Class 5
        if (pct >= 90) return { grade: 'A+', gpa: '4.0', desc: 'सर्वोत्तम / Outstanding' };
        if (pct >= 80) return { grade: 'A', gpa: '3.6', desc: 'अत्युत्तम / Excellent' };
        if (pct >= 70) return { grade: 'B+', gpa: '3.2', desc: 'उत्कृष्ट / Very Good' };
        if (pct >= 60) return { grade: 'B', gpa: '2.8', desc: 'उत्तम / Good' };
        if (pct >= 50) return { grade: 'C+', gpa: '2.4', desc: 'सन्तोषजनक / Satisfactory' };
        if (pct >= 40) return { grade: 'C', gpa: '2.0', desc: 'ग्राह्य / Acceptable' };
        if (pct >= 35) return { grade: 'D', gpa: '1.6', desc: 'आधारभूत / Basic' };
        return { grade: 'NG', gpa: '-', desc: 'अवर्गीकृत / Not Graded' };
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

