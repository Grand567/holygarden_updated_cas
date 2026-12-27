import v1 from "./supabase.js";
import { ENABLE_REALTIME, PAGE_SIZE, GEMINI_API_KEY, GLM_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { validateSession, CLASS_OPTIONS, TERMS, TERM_DATE_MAP, SUBJECT_COLORS, DEFAULT_SUBJECTS, openModal, closeModal, toast, logout, escapeHtml, getTeacherAssignments, getLocalToday, initNepaliDatePicker, formatDateLabel, fetchProfileMap, uploadStudentPhoto, sortStudentsList, callGlmCompletion } from "./shared.js";
import { showSystemStatusBarNotification, isNotificationTargetedToTeacher, initNotificationSync, syncSessionToNative, playNotificationChime, requestNotificationPermission, initNotificationTapListener, initFcmPushRegistration } from "./notification-hub.js";
window.supabaseClient = v1;
window.currentUser = null;
window.currentTeacherName = "Teacher";
window.state = {
  hwStatus: {},
  attendance: {},
  students: [],
  homework: {},
  marks: {},
  subjects: [],
  selectedMarksClass: "Grade 1",
  selectedTerm: "First Mid Term",
  selectedDate: getLocalToday(),
  selectedAttClass: "All",
  currentView: "dashboard",
  selectedStudentClass: "All",
  selectedHwClass: "All",
  selectedRoutineType: "Class",
  selectedRoutineTerm: "Regular",
  messages: [],
  lastFetch: {},
  notifChannel: null,
  lessonPlans: {}
};
const state = window.state;
window.getToday = () => {
  return getLocalToday();
};
const getToday = window.getToday;
const switchView = (...args) => window.switchView(...args);
const renderSubjectsList = () => window.renderSubjectsList();
window.formatDateLabel = v2 => {
  return formatDateLabel(v2);
};
function generateId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, v3 => {
    const v4 = Math.random() * 16 | 0;
    return (v3 === "x" ? v4 : v4 & 3 | 8).toString(16);
  });
}
async function logActivity(v5, v6) {
  try {
    await v1.from("teacher_activity").insert({
      teacher_id: window.currentUser?.id || null,
      teacher_name: window.currentTeacherName || "Teacher",
      action: v5,
      details: v6
    });
  } catch (v7) {
    console.warn("logActivity failed", v7);
  }
}
async function initializeApp() {
  try {
    const v8 = await validateSession();
    if (!v8) {
      hideSplashScreen();
      return;
    }
    window.currentUser = v8.user;
    let v9 = null;
    try {
      const v10 = localStorage.getItem("userProfile");
      if (v10) {
        const v11 = JSON.parse(v10);
        if (v11 && v11.id === v8.user.id) {
          v9 = v11;
        } else {
          console.warn("Cached profile belongs to a different user. Clearing...");
          localStorage.removeItem("userProfile");
        }
      }
    } catch (v12) {
      console.warn("Corrupted profile cache detected. Clearing...");
      localStorage.removeItem("userProfile");
    }
    if (!v9) {
      const {
        data: v13
      } = await v1.from("profiles").select("*").eq("id", v8.user.id).single();
      v9 = v13;
      localStorage.setItem("userProfile", JSON.stringify({
        ...v9,
        _cachedAt: Date.now()
      }));
    }
    window.currentUserProfile = v9;
    const _portalRole = String(v9?.role || "").toLowerCase();
    if (!["teacher", "admin"].includes(_portalRole)) {
      hideSplashScreen();
      const _redirectTarget = (_portalRole === "accountant" || _portalRole === "cashier")
        ? "accountant.html"
        : _portalRole === "parent"
          ? "parent.html"
          : "login.html";
      window.location.replace(_redirectTarget);
      return;
    }
    window.currentTeacherName = v9.full_name || v9.name || v9.email || "Teacher";
    if (typeof window.initTeacherMarksSync === "function") {
      window.initTeacherMarksSync();
    }
    await Promise.all([
      loadSubjectsFromDb(),
      loadStudentsFromDb(),
      window.loadLeaveApplications(),
      loadHomeworkFromDb(true)
    ]);
    // Load attendance after students are populated so student list isn't empty on fresh login (QA-38)
    await loadAttendanceForDate(window.getToday ? window.getToday() : getLocalToday());
    window.switchView("dashboard", false);
    history.replaceState({
      view: "dashboard"
    }, "");
    hideSplashScreen();
    if (typeof window.initNotificationSubscription === "function") {
      window.initNotificationSubscription();
    }
    if (typeof initNotificationSync === "function" && window.currentUser) {
      initNotificationSync('teacher', () => {
        const tAsgn = getTeacherAssignments();
        return {
          id: window.currentUser?.id,
          classes: tAsgn.isAdmin ? CLASS_OPTIONS : (tAsgn.assignments || []).map(a => a.className),
          isAdmin: tAsgn.isAdmin
        };
      }, window.updateNotificationBadges);
    }
    if (typeof syncSessionToNative === "function" && window.currentUser) {
      const tAsgn = getTeacherAssignments();
      const teacherClassesList = tAsgn.isAdmin ? CLASS_OPTIONS : (tAsgn.assignments || []).map(a => a.className).filter(Boolean);
      syncSessionToNative({
        role: "teacher",
        userId: String(window.currentUser?.id || ""),
        studentId: "",
        studentName: "",
        studentClass: "",
        teacherClasses: JSON.stringify(teacherClassesList),
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_ANON_KEY
      });
      if (typeof initFcmPushRegistration === "function") {
        initFcmPushRegistration({
          role: "teacher",
          userId: String(window.currentUser?.id || ""),
          teacherClasses: teacherClassesList
        });
      }
    }
  } catch (v14) {
    console.error("App init failed:", v14);
  } finally {
    const v15 = document.getElementById("splash-screen");
    if (v15) {
      v15.style.opacity = "0";
      setTimeout(() => v15.remove(), 300);
    }
  }
}
function hideSplashScreen() {
  const v16 = document.getElementById("splash-screen");
  if (v16) {
    v16.classList.add("hidden");
    v16.style.opacity = "0";
    v16.style.pointerEvents = "none";
    setTimeout(() => { try { v16.remove(); } catch(e) {} }, 300);
  }
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp);
} else {
  initializeApp();
}
const _CLASS_MAP = new Map(CLASS_OPTIONS.map(v17 => [v17.toLowerCase(), v17]));
function normalizeClass(v18) {
  if (!v18) return "";
  let clean = String(v18).trim().toLowerCase();
  
  const directMatch = CLASS_OPTIONS.find(c => c.toLowerCase() === clean);
  if (directMatch) return directMatch;
  
  const wordToNumber = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12
  };
  
  const pattern = /(?:class|grade)\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)/i;
  const match = clean.match(pattern);
  if (match) {
    const val = match[1];
    if (/^\d+$/.test(val)) {
      const target = "Grade " + val;
      const found = CLASS_OPTIONS.find(c => c.toLowerCase() === target.toLowerCase());
      if (found) return found;
    } else {
      const num = wordToNumber[val];
      if (num) {
        const target = "Grade " + num;
        const found = CLASS_OPTIONS.find(c => c.toLowerCase() === target.toLowerCase());
        if (found) return found;
      }
    }
  }
  
  if (/^\d+$/.test(clean)) {
    const target = "Grade " + clean;
    const found = CLASS_OPTIONS.find(c => c.toLowerCase() === target.toLowerCase());
    if (found) return found;
  }
  
  if (wordToNumber[clean]) {
    const target = "Grade " + wordToNumber[clean];
    const found = CLASS_OPTIONS.find(c => c.toLowerCase() === target.toLowerCase());
    if (found) return found;
  }
  
  const simpleNumberMatch = clean.match(/\b(\d+)\b/);
  if (simpleNumberMatch) {
    const num = simpleNumberMatch[1];
    const target = "Grade " + num;
    const found = CLASS_OPTIONS.find(c => c.toLowerCase() === target.toLowerCase());
    if (found) return found;
  }

  const substringMatch = CLASS_OPTIONS.find(c => clean.includes(c.toLowerCase()));
  if (substringMatch) return substringMatch;
  
  return v18;
}
function sortStudents() {
  window.state.students.sort((v20, v21) => {
    const v22 = CLASS_OPTIONS.indexOf(v20.class);
    const v23 = CLASS_OPTIONS.indexOf(v21.class);
    if (v22 !== v23) {
      return (v22 === -1 ? 99 : v22) - (v23 === -1 ? 99 : v23);
    }
    const rollA = parseInt(v20.roll, 10);
    const rollB = parseInt(v21.roll, 10);
    const hasRollA = !isNaN(rollA);
    const hasRollB = !isNaN(rollB);
    if (hasRollA && hasRollB) {
      if (rollA !== rollB) return rollA - rollB;
    } else if (hasRollA) {
      return -1;
    } else if (hasRollB) {
      return 1;
    } else {
      const strRollA = String(v20.roll || "").trim();
      const strRollB = String(v21.roll || "").trim();
      if (strRollA !== strRollB) {
        return strRollA.localeCompare(strRollB, undefined, { numeric: true });
      }
    }
    return v20.name.localeCompare(v21.name);
  });
}
async function loadStudentsFromDb(v26 = false) {
  const v27 = "students";
  const v28 = Date.now();
  if (!v26 && state.students.length > 0 && state.lastFetch[v27] && v28 - state.lastFetch[v27] < 300000) {
    console.log("Using fresh student state (SWR 5min)");
    return;
  }
  try {
    if (state.students.length === 0) {
      const v31 = localStorage.getItem("cache_students");
      if (v31) {
        state.students = JSON.parse(v31);
        sortStudents();
        if (state.currentView === "students") {
          renderStudentList(state.students);
        }
      }
    }
    const lastSync = localStorage.getItem("last_student_sync_core");
    const hasCache = state.students.length > 0 && lastSync;
    const v29 = await window.fetchAllPaginated((s, e) => {
      let q = v1.from("students").select("id, name, roll, class, dob, parents, mobile, updated_at, is_deleted");
      if (hasCache) q = q.gt("updated_at", lastSync);
      return q.range(s, e);
    });
    
    let maxUpdatedAt = lastSync || "1970-01-01T00:00:00Z";
    if (v29 && v29.length > 0) {
      const updatedMap = new Map();
      v29.forEach(st => {
        updatedMap.set(String(st.id), st);
        if (st.updated_at && st.updated_at > maxUpdatedAt) maxUpdatedAt = st.updated_at;
      });
      let merged = state.students.filter(st => {
        const u = updatedMap.get(String(st.id));
        if (u && u.is_deleted) return false;
        if (u) return false;
        return true;
      });
      v29.forEach(st => {
        if (!st.is_deleted) {
          merged.push({
            id: String(st.id),
            name: String(st.name || ""),
            roll: String(st.roll || ""),
            dob: String(st.dob || ""),
            parents: String(st.parents || ""),
            mobile: String(st.mobile || ""),
            class: normalizeClass(st.class),
            photo: null
          });
        }
      });
      state.students = merged;
    }
    // Reconcile against live IDs so hard-deleted students do not persist as ghost cache entries
    if (hasCache) {
      try {
        const liveIds = await window.fetchAllPaginated((s, e) =>
          v1.from("students").select("id").or("is_deleted.is.null,is_deleted.eq.false").range(s, e)
        );
        if (Array.isArray(liveIds) && (liveIds.length > 0 || state.students.length > 0)) {
          const liveSet = new Set(liveIds.map(r => String(r.id)));
          state.students = state.students.filter(st => liveSet.has(String(st.id)));
        }
      } catch (_reconcileErr) {}
    }
    localStorage.setItem("last_student_sync_core", maxUpdatedAt);
    sortStudents();
    state.lastFetch[v27] = v28;
    localStorage.setItem("cache_students", JSON.stringify(state.students));
    if (state.currentView === "students") {
      const v34 = document.getElementById("student-list");
      if (v34) {
        v34.innerHTML = renderStudentList(state.students);
      }
      if (window.lucide) {
        lucide.createIcons();
      }
    }
  } catch (v35) {
    console.error("Error loading students from Supabase", v35);
  }
}
async function loadSubjectsFromDb(v36 = false) {
  const v37 = "subjects";
  const v38 = Date.now();
  if (!v36 && state.subjects.length > 0 && state.lastFetch[v37] && v38 - state.lastFetch[v37] < 300000) {
    return;
  }
  try {
    if (state.subjects.length === 0) {
      const v41 = localStorage.getItem("cache_subjects");
      if (v41) {
        state.subjects = JSON.parse(v41);
      }
      const v42 = localStorage.getItem("cache_subjects_db");
      if (v42) {
        state.subjectsDb = JSON.parse(v42);
      }
      const cachePr = localStorage.getItem("cache_practical_marks");
      if (cachePr) {
        try { state.practicalMarks = JSON.parse(cachePr); } catch(_) {}
      }
    }
    const {
      data: v39,
      error: v40
    } = await v1.from("subjects").select("id, name, sort_order").order("sort_order");
    if (v40) {
      throw v40;
    }
    if (v39 && v39.length) {
      state.subjects = [...new Set(v39.map(v43 => window.normalizeSubjectName ? window.normalizeSubjectName(v43.name) : v43.name))];
      state.subjectsDb = v39.map(v44 => ({
        id: v44.id || v44.name,
        name: window.normalizeSubjectName ? window.normalizeSubjectName(v44.name) : v44.name
      }));
      state.lastFetch[v37] = v38;
      localStorage.setItem("cache_subjects", JSON.stringify(state.subjects));
      localStorage.setItem("cache_subjects_db", JSON.stringify(state.subjectsDb));
    }
  } catch (v45) {
    console.error("loadSubjectsFromDb error", v45);
  }
}
async function loadMarksFromDb(v46, v47 = false) {
  const v48 = "marks_" + v46;
  const v49 = Date.now();
  if (!v47 && state.lastFetch[v48] && v49 - state.lastFetch[v48] < 60000) {
    return;
  }
  try {
    const termAliases = window.getTermAliases ? window.getTermAliases(v46) : [v46];
    const v50 = await window.fetchAllPaginated((s, e) => {
      let q = v1.from("marks").select("student_id, subject, value, theory_marks, term");
      if (termAliases.length === 1) {
        q = q.eq("term", termAliases[0]);
      } else {
        q = q.in("term", termAliases);
      }
      return q.range(s, e);
    });
    
    if (!state.marks[v46]) {
      state.marks[v46] = {};
    }
    (v50 || []).forEach(v53 => {
      const sid = v53.student_id;
      if (!sid) return;
      const sidStr = String(sid);
      if (!state.marks[v46][sidStr]) {
        state.marks[v46][sidStr] = {};
      }
      const val = v53.theory_marks !== undefined && v53.theory_marks !== null ? v53.theory_marks : v53.value;
      const normSub = window.normalizeSubjectName ? window.normalizeSubjectName(v53.subject) : v53.subject;
      const cloudSub = window.getCloudSubjectName ? window.getCloudSubjectName(v53.subject) : v53.subject;

      state.marks[v46][sidStr][normSub] = val;
      state.marks[v46][sidStr][v53.subject] = val;
      if (cloudSub) state.marks[v46][sidStr][cloudSub] = val;
      state.marks[v46][sidStr][String(v53.subject).toLowerCase().trim()] = val;
      state.marks[v46][sidStr][String(normSub).toLowerCase().trim()] = val;

      if (normSub === "Social Studies" || normSub === "हाम्रो सेरोफेरो" || normSub === "Our Surroundings" || normSub === "Mero Serofero") {
          state.marks[v46][sidStr]["Social Studies"] = val;
          state.marks[v46][sidStr]["Mero Serofero"] = val;
          state.marks[v46][sidStr]["Hamro Serofero"] = val;
          state.marks[v46][sidStr]["Social"] = val;
      }
      if (normSub === "Mathematics" || normSub === "Math") {
          state.marks[v46][sidStr]["Mathematics"] = val;
          state.marks[v46][sidStr]["Math"] = val;
          state.marks[v46][sidStr]["Maths"] = val;
      }
      if (normSub === "Science & Technology" || normSub === "Science") {
          state.marks[v46][sidStr]["Science & Technology"] = val;
          state.marks[v46][sidStr]["Science"] = val;
          state.marks[v46][sidStr]["Science & Tech"] = val;
      }
      if (normSub === "Nepali") {
          state.marks[v46][sidStr]["Nepali"] = val;
          state.marks[v46][sidStr]["नेपाली"] = val;
      }
      if (normSub === "English") {
          state.marks[v46][sidStr]["English"] = val;
      }

      // Also set on numeric ID key if applicable
      const sidNum = Number(sid);
      if (!isNaN(sidNum)) {
        state.marks[v46][sidNum] = state.marks[v46][sidStr];
      }
    });

    // Mirror to alias keys in state.marks
    termAliases.forEach(tAlias => {
      if (tAlias !== v46) {
        state.marks[tAlias] = state.marks[v46];
      }
    });

    state.lastFetch[v48] = v49;
    const v52 = Object.keys(state.marks);
    if (v52.length > 20) {
      v52.slice(0, v52.length - 20).forEach(v54 => delete state.marks[v54]);
    }
  } catch (v55) {
    console.error("loadMarksFromDb error", v55);
  }
}
window.switchView = function (v56, v57 = true, v58 = 0) {
  if (!v56 || !window.state) {
    return;
  }
  if (!window.views) {
    if (v58 >= 20) {
      console.error("switchView: views still not ready after 20 retries, giving up.");
      return;
    }
    console.warn("Views not ready, retrying in 100ms... (" + (v58 + 1) + "/20)");
    setTimeout(() => window.switchView(v56, v57, v58 + 1), 100);
    return;
  }
  if (v57 && state.currentView !== v56) {
    history.pushState({
      view: v56
    }, "");
  }
  state.currentView = v56;
  const v59 = {
    dashboard: "Dashboard",
    students: "Students",
    attendance: "Attendance",
    homework: "Homework",
    practicalmarks: "Practical Marks",
    routine: "Class Routine",
    leave: "Leave Requests",
    messages: "Message Centre",
    performance: "Marks",
    hwTracking: "HW Tracking",
    lessonPlan: "Lesson Plan",
    portfolios: "Student Portfolios",
    cas: "Continuous Assessment (CAS)",
    more: "More Options",
    extraclasses: "Extra Classes & Tests"
  };
  const v60 = document.getElementById("view-title");
  if (v60) {
    v60.textContent = v59[v56] || v56;
  }
  const v61 = document.getElementById("main-content");
  if (!v61) {
    return;
  }
  if (v56 === "lessonPlan") {
    v61.innerHTML = "<div style=\"padding:2rem;text-align:center\"><p style=\"color:var(--text-muted)\">Loading lesson plans...</p></div>";
    window.fetchLessonPlans().then(() => {
      if (state.currentView === "lessonPlan") {
        v61.innerHTML = window.views.lessonPlan();
        if (window.lucide) {
          lucide.createIcons();
        }
        if (typeof initNepaliDatePicker === "function") {
          initNepaliDatePicker();
        }
      }
    }).catch(console.error);
  } else if (v56 === "performance") {
    v61.innerHTML = "<div style=\"padding:2rem;text-align:center\"><p style=\"color:var(--text-muted)\">Loading marks...</p></div>";
    loadMarksFromDb(state.selectedTerm).then(() => {
      if (state.currentView === "performance") {
        v61.innerHTML = window.views.performance();
        if (window.lucide) {
          lucide.createIcons();
        }
      }
    }).catch(console.error);
  } else if (v56 === "practicalmarks") {
    v61.innerHTML = "<div style=\"padding:2rem;text-align:center\"><p style=\"color:var(--text-muted)\">Loading practical marks...</p></div>";
    loadPracticalMarksFromDb(state.selectedPracticalTerm || "First Term").then(() => {
      if (state.currentView === "practicalmarks") {
        try {
          v61.innerHTML = window.views.practicalmarks();
          if (window.lucide) {
            lucide.createIcons();
          }
        } catch (rErr) {
          console.error("Error rendering practical marks:", rErr);
        }
      }
    }).catch(err => {
      console.error("Error loading practical marks:", err);
      if (state.currentView === "practicalmarks") {
        try {
          v61.innerHTML = window.views.practicalmarks();
          if (window.lucide) {
            lucide.createIcons();
          }
        } catch(e) {}
      }
    });
  } else if (v56 === "extraclasses") {
    state.selectedAttMode = 'extraclass';
    switchView('attendance');
    return;
  } else if (window.views[v56]) {
    // Always clean up existing date pickers before replacing content
    if (window.destroyNepaliDatePickersIn) {
      window.destroyNepaliDatePickersIn(v61);
    }
    if (v56 === "attendance") {
      v61.innerHTML = "<div style=\"padding:2rem;text-align:center\"><p style=\"color:var(--text-muted)\">Loading attendance...</p></div>";
      Promise.all([window.loadLeaveApplications(), loadAttendanceForDate(state.selectedDate)]).then(() => {
        if (state.currentView === "attendance") {
          v61.innerHTML = window.views.attendance();
          if (window.initNepaliDatePicker) {
            setTimeout(() => window.initNepaliDatePicker(".nepali-date-picker"), 100);
          }
          if (window.lucide) {
            lucide.createIcons();
          }
          loadAttendanceForDate(state.selectedDate);
        }
      }).catch(console.error);
    } else if (v56 === "routine") {
      v61.innerHTML = "<div style=\"padding:2rem;text-align:center\"><p style=\"color:var(--text-muted)\">Loading routine...</p></div>";
      window.loadRoutineForClass(state.selectedRoutineClass).then(() => {
        if (state.currentView === "routine") {
          v61.innerHTML = window.views.routine();
          window.renderRoutineContent();
          if (window.lucide) {
            lucide.createIcons();
          }
        }
      }).catch(console.error);
    } else if (v56 === "leave") {
      v61.innerHTML = "<div style=\"padding:2rem;text-align:center\"><p style=\"color:var(--text-muted)\">Loading leave applications...</p></div>";
      window.loadLeaveApplications().then(() => {
        if (state.currentView === "leave") {
          v61.innerHTML = window.views.leave();
          window.renderLeaveApps();
          if (window.lucide) {
            lucide.createIcons();
          }
        }
      }).catch(console.error);
    } else if (v56 === "hwTracking") {
      const myHwReqId = (window._hwTrackReqId = (window._hwTrackReqId || 0) + 1);
      (async () => {
        await loadHwStatusForHw(state.trackingHwId);
        if (state.currentView !== "hwTracking" || window._hwTrackReqId !== myHwReqId) return;
        v61.innerHTML = window.views.hwTracking();
        if (window.lucide) {
          lucide.createIcons();
        }
      })().catch(console.error);
    } else {
      v61.innerHTML = window.views[v56]();
      if (window.lucide) {
        lucide.createIcons();
      }
      if (v56 === "homework") {
        loadHomeworkFromDb();
      }
      if (v56 === "messages") {
        loadMessagesFromDb();
      }
    }
  }
  document.querySelectorAll(".nav-item").forEach(v62 => {
    const v63 = v62.dataset.view === v56;
    v62.classList.toggle("active", v63);
    const v64 = v62.querySelector(".nav-icon-wrap");
    if (v64) {
      v64.style.background = v63 ? "var(--primary-light)" : "";
    }
  });
  if (v56 === "messages") {
    const v65 = document.getElementById("badge-messages");
    if (v65) {
      v65.style.display = "none";
    }
  }
  if (v56 === "leave") {
    const v66 = document.getElementById("badge-leave");
    if (v66) {
      v66.style.display = "none";
    }
  }
  if (v56 !== "students") {
    state.activeStudentId = null;
  }
};

window.portalHandleBack = function () {
  if (state && state.activeStudentId) {
    state.activeStudentId = null;
    window.switchView("students", false);
    return true;
  }
  if (state && state.currentView === "hwTracking") {
    window.switchView("homework", false);
    return true;
  }
  if (state && state.currentView && state.currentView !== "dashboard") {
    window.switchView("dashboard", false);
    return true;
  }
  return false;
};

window.addEventListener("popstate", v67 => {
  if (window.ignoreNextPopstate) {
    window.ignoreNextPopstate = false;
    return;
  }
  const v68 = document.getElementById("modal-overlay");
  if (v68 && v68.classList.contains("open")) {
    return;
  }
  const v69 = v67.state;
  if (v69 && v69.view) {
    window.switchView(v69.view, false);
  } else {
    window.switchView("dashboard", false);
  }
});
async function loadAttendanceForDate(v70, v71 = false) {
  if (!v70) {
    return;
  }
  const v72 = "att_" + v70;
  const v73 = Date.now();
  if (!v71 && state.lastFetch[v72] && v73 - state.lastFetch[v72] < 60000) {
    console.log("Using cached attendance for " + v70);
    document.querySelectorAll(".att-row").forEach(v74 => {
      const v75 = v74.dataset.sid;
      const v76 = (state.attendance[v70] || {})[v75] || "";
      v74.querySelectorAll(".toggle-btn").forEach(v77 => v77.classList.toggle("active", v77.dataset.status === v76));
    });
    updateAttSummary();
    return;
  }
  try {
    const v78 = (state.students || []).map(v83 => v83.id);
    if (v78.length === 0) {
      state.attendance[v70] = {};
      updateAttSummary();
      return;
    }
    let v79 = v70;
    if (window.NepaliFunctions) {
      v79 = window.NepaliFunctions.BS2AD(v70, "YYYY-MM-DD", "YYYY-MM-DD") || v70;
    }
    const {
      data: v80,
      error: v81
    } = await v1.from("attendance").select("student_id,status").eq("date", v79).in("student_id", v78);
    if (v81) {
      console.error("Failed to load attendance", v81);
      toast("Failed to load attendance");
      return;
    }
    state.attendance[v70] = {};
    (v80 || []).forEach(v84 => {
      state.attendance[v70][String(v84.student_id)] = v84.status;
    });
    state.lastFetch[v72] = v73;
    const v82 = Object.keys(state.attendance);
    if (v82.length > 30) {
      v82.slice(0, v82.length - 30).forEach(v85 => delete state.attendance[v85]);
    }
    document.querySelectorAll(".att-row").forEach(v86 => {
      const v87 = v86.dataset.sid;
      const v88 = (state.attendance[v70] || {})[v87] || "";
      v86.querySelectorAll(".toggle-btn").forEach(v89 => v89.classList.toggle("active", v89.dataset.status === v88));
    });
    updateAttSummary();
  } catch (v90) {
    console.error("loadAttendanceForDate error", v90);
    toast("Unexpected error loading attendance");
  }
}
async function upsertAttendanceRecord(v91, v92, v93) {
  if (!v91 || !v92) {
    return;
  }
  try {
    let v94 = v91;
    if (window.NepaliFunctions) {
      v94 = window.NepaliFunctions.BS2AD(v91, "YYYY-MM-DD", "YYYY-MM-DD") || v91;
    }
    if (!v93) {
      const {
        error: v95
      } = await v1.from("attendance").delete().match({
        date: v94,
        student_id: v92
      });
      if (v95) {
        console.error("delete attendance error", v95);
        toast("Failed to remove attendance");
      }
    } else {
      const v96 = {
        date: v94,
        student_id: v92,
        status: v93,
        teacher_id: window.currentUser?.id || null
      };
      const {
        error: v97
      } = await v1.from("attendance").upsert(v96, {
        onConflict: "date,student_id"
      });
      if (v97) {
        console.error("upsertAttendanceRecord error", v97);
        toast("Failed to save attendance");
      }
    }
  } catch (v98) {
    console.error("upsertAttendanceRecord exception", v98);
    toast("Unexpected error saving attendance");
  }
}
window.toggleAttendance = function (v99, v100) {
  const v101 = state.selectedDate;
  if (!state.attendance[v101]) {
    state.attendance[v101] = {};
  }
  if (state.attendance[v101][v99] === v100) {
    delete state.attendance[v101][v99];
    upsertAttendanceRecord(v101, v99, null);
  } else {
    state.attendance[v101][v99] = v100;
    upsertAttendanceRecord(v101, v99, v100);
  }
  const v102 = document.querySelector(".att-row[data-sid=\"" + v99 + "\"]");
  if (v102) {
    v102.querySelectorAll(".toggle-btn").forEach(v103 => {
      v103.classList.toggle("active", v103.dataset.status === (state.attendance[v101][v99] || ""));
    });
  }
  updateAttSummary();
};
function updateAttSummary() {
  const v104 = state.selectedDate;
  const v105 = state.attendance[v104] || {};
  let v106 = 0;
  let v107 = 0;
  let v108 = 0;
  let v109 = state.students;
  if (state.selectedAttClass !== "All") {
    v109 = v109.filter(v113 => String(v113.class || "").trim().toLowerCase() === String(state.selectedAttClass || "").trim().toLowerCase());
  }
  v109.forEach(v114 => {
    if (v105[v114.id] === "P") {
      v106++;
    } else if (v105[v114.id] === "A") {
      v107++;
    } else if (v105[v114.id] === "L") {
      v108++;
    }
  });
  const v110 = document.getElementById("att-p");
  if (v110) {
    v110.textContent = v106;
  }
  const v111 = document.getElementById("att-a");
  if (v111) {
    v111.textContent = v107;
  }
  const v112 = document.getElementById("att-l");
  if (v112) {
    v112.textContent = v108;
  }
}
window.changeAttDate = function (v115) {
  state.selectedDate = v115;
  switchView("attendance");
};
window.changeAttClass = function (v116) {
  state.selectedAttClass = v116;
  switchView("attendance");
};
window.saveAttendance = function () {
  const v117 = state.selectedDate;
  // M6: Prevent double-click race condition — disable save button immediately
  const _saveBtnEl = document.querySelector('[onclick*="saveAttendance"]');
  if (_saveBtnEl) _saveBtnEl.disabled = true;
  if (!state.attendance[v117]) {
    state.attendance[v117] = {};
  }
  let v118 = state.students;
  if (state.selectedAttClass !== "All") {
    v118 = v118.filter(v119 => String(v119.class || "").trim().toLowerCase() === String(state.selectedAttClass || "").trim().toLowerCase());
  } else {
    const v120 = getTeacherAssignments();
    if (!v120.isAdmin) {
      const v121 = v120.assignments.filter(v122 => v122.isHomeroom).map(v123 => v123.className);
      v118 = v118.filter(v124 => v121.includes(v124.class));
    }
  }
  v118.forEach(v125 => {
    if (!state.attendance[v117][v125.id]) {
      state.attendance[v117][v125.id] = "P";
    }
  });
  (async () => {
    try {
      let v126 = v117;
      if (window.NepaliFunctions) {
        v126 = window.NepaliFunctions.BS2AD(v117, "YYYY-MM-DD", "YYYY-MM-DD") || v117;
      }
      const v127 = v118.map(v128 => ({
        date: v126,
        student_id: v128.id,
        status: state.attendance[v117][v128.id] || "P",
        teacher_id: window.currentUser?.id || null
      }));
      if (v127.length) {
        const {
          error: v129
        } = await v1.from("attendance").upsert(v127, {
          onConflict: "date,student_id"
        });
        if (v129) {
          toast(v129.message || "Failed to save attendance");
          return;
        }

        // Real-time status bar push alert for Absent / Late students
        try {
          const absentOrLate = v127.filter(a => a.status === "A" || a.status === "L");
          for (const att of absentOrLate) {
            const student = v118.find(s => s.id === att.student_id);
            const statusLabel = att.status === "A" ? "Absent" : "Late";
            const studentName = student?.name || "Student";
            const { error: nErr } = await v1.from("notifications").insert({
              title: `${statusLabel} Today: ${studentName}`,
              body: `${studentName} was marked ${statusLabel} today (${v117}).`,
              type: "attendance",
              target_type: "individual",
              target_value: att.student_id
            });
            if (nErr) console.warn("Attendance notification insert error:", nErr.message);
          }
        } catch (attNotifErr) {
          console.warn("Failed to dispatch attendance notification:", attNotifErr);
        }
      }
      await logActivity("Saved Attendance", "Class: " + state.selectedAttClass + ", Date: " + v117);
      toast("Marked successfully!");
      updateAttSummary();
      switchView("attendance");
    } catch (v130) {
      console.error("saveAttendance error", v130);
      toast("Unexpected error saving attendance");
    } finally {
      if (_saveBtnEl) _saveBtnEl.disabled = false;
    }
  })();
};

window.switchAttendanceMode = function(mode) {
  state.selectedAttMode = mode;
  switchView('attendance');
};

window.changeEcAttClass = function(className) {
  state.selectedEcAttClass = className;
  const curDate = state.selectedDate || getToday();
  window.loadExtraClassAttendanceForDate(curDate, className).then(() => {
    switchView('attendance');
  });
};

window.changeEcAttDate = function(dateStr) {
  state.selectedDate = dateStr;
  const curClass = state.selectedEcAttClass;
  window.loadExtraClassAttendanceForDate(dateStr, curClass).then(() => {
    switchView('attendance');
  });
};

window.markAllExtraClassOnTime = function(scheduledStartTime) {
  const rows = document.querySelectorAll(".ec-att-row");
  rows.forEach(r => {
    const sId = r.dataset.sid;
    const inp = document.getElementById(`ec-time-${sId}`);
    if (inp) inp.value = scheduledStartTime;
    const lateInp = document.getElementById(`ec-late-min-${sId}`);
    if (lateInp) lateInp.value = "0";
    window.setExtraClassStudentStatus(sId, 'P', scheduledStartTime);
  });
  const pCount = rows.length;
  const pEl = document.getElementById("ec-att-p");
  const aEl = document.getElementById("ec-att-a");
  const lEl = document.getElementById("ec-att-l");
  if (pEl) pEl.textContent = pCount;
  if (aEl) aEl.textContent = "0";
  if (lEl) lEl.textContent = "0";
};

window.loadExtraClassAttendanceForDate = async function(dateBs, className) {
  if (!dateBs || !className) return;
  const client = window.supabaseClient || window.supabaseInstance || window.supabase || v1;
  const dateKey = `${dateBs}_${className}`;
  if (!state.extraClassAttendanceMap) state.extraClassAttendanceMap = {};

  try {
    const { data: session } = await client.from("extra_classes")
      .select("id")
      .eq("class", className)
      .eq("date_bs", dateBs)
      .maybeSingle();
    if (session && session.id) {
      const { data: attList } = await client.from("extra_class_attendance")
        .select("*")
        .eq("extra_class_id", session.id);
      if (attList) {
        const map = {};
        attList.forEach(r => { map[r.student_id] = r; });
        state.extraClassAttendanceMap[dateKey] = map;
      }
    }
  } catch (e) {
    console.warn("loadExtraClassAttendanceForDate error", e);
  }
};

window.saveExtraClassAttendanceDirect = async function() {
  const saveBtn = document.querySelector('[onclick*="saveExtraClassAttendanceDirect"]');
  if (saveBtn) saveBtn.disabled = true;

  const dateBs = state.selectedDate || getToday();
  const dateAd = window.NepaliFunctions ? (window.NepaliFunctions.BS2AD(dateBs, "YYYY-MM-DD", "YYYY-MM-DD") || dateBs) : dateBs;
  const className = state.selectedEcAttClass;
  const client = window.supabaseClient || window.supabaseInstance || window.supabase || v1;

  if (!className) {
    toast("No extra class selected.");
    if (saveBtn) saveBtn.disabled = false;
    return;
  }

  const asgns = getTeacherAssignments();
  const myAsgn = (asgns.assignments || []).find(a => a.className === className) || {};
  const ecSubject = (myAsgn.extraClassSubjects && myAsgn.extraClassSubjects[0]) || "Extra Class";
  const scheduledStart = myAsgn.start_time || "06:30 AM";

  toast("Saving extra class attendance...", 4000);

  try {
    // 1. Ensure extra_classes session record exists
    let { data: session } = await client.from("extra_classes")
      .select("id")
      .eq("class", className)
      .eq("date_bs", dateBs)
      .maybeSingle();

    if (!session) {
      const isUuid = id => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
      const teacherIdVal = (window.currentUser?.id && isUuid(window.currentUser.id)) ? window.currentUser.id : null;
      const { data: newSession, error: createErr } = await client.from("extra_classes").insert({
        class: className,
        date_bs: dateBs,
        date: dateAd,
        start_time: scheduledStart,
        end_time: "07:15 AM",
        teacher_id: teacherIdVal,
        subject: ecSubject
      }).select().single();
      if (createErr) throw createErr;
      session = newSession;
    }

    // 2. Collect attendance records
    const rows = document.querySelectorAll(".ec-att-row");
    const records = [];
    const dateKey = `${dateBs}_${className}`;
    if (!state.extraClassAttendanceMap) state.extraClassAttendanceMap = {};
    if (!state.extraClassAttendanceMap[dateKey]) state.extraClassAttendanceMap[dateKey] = {};

    rows.forEach(r => {
      const studentId = r.dataset.sid;
      const status = document.getElementById(`ec-status-val-${studentId}`)?.value || 'P';
      const checkIn = document.getElementById(`ec-time-${studentId}`)?.value || scheduledStart;
      const lateMin = parseInt(document.getElementById(`ec-late-min-${studentId}`)?.value || "0", 10);

      records.push({
        extra_class_id: session.id,
        student_id: studentId,
        status: status,
        check_in_time: checkIn,
        late_minutes: lateMin
      });

      state.extraClassAttendanceMap[dateKey][studentId] = {
        extra_class_id: session.id,
        student_id: studentId,
        status: status,
        check_in_time: checkIn,
        late_minutes: lateMin
      };
    });

    if (records.length > 0) {
      const { error: upsertErr } = await client.from("extra_class_attendance").upsert(records, { onConflict: "extra_class_id,student_id" });
      if (upsertErr) console.warn("Supabase upsert warning:", upsertErr);

      // Always update localStorage cache with full session metadata for Parent Portal
      try {
        let existingCache = JSON.parse(localStorage.getItem("cache_extra_class_attendance") || "[]");
        records.forEach(rec => {
          existingCache = existingCache.filter(item => !(item.student_id === rec.student_id && item.extra_classes?.date_bs === dateBs));
          existingCache.unshift({
            ...rec,
            extra_classes: {
              id: session.id,
              class: className,
              subject: ecSubject,
              date_bs: dateBs,
              date: dateAd,
              start_time: scheduledStart,
              end_time: "07:15 AM",
              topic: "Extra Coaching & Practice",
              homework_task: null
            }
          });
        });
        localStorage.setItem("cache_extra_class_attendance", JSON.stringify(existingCache));
      } catch (cacheErr) {}
    }

    toast("⚡ Extra Class attendance saved successfully!");
  } catch (err) {
    console.error("saveExtraClassAttendanceDirect error:", err);
    toast("Error saving extra class attendance: " + (err.message || ""));
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
};

window.calcEcTestGrade = function(sid, fm = null) {
  const marksInp = document.getElementById(`ec-test-marks-${sid}`);
  const absentChk = document.getElementById(`ec-test-absent-${sid}`);
  const badgeEl = document.getElementById(`ec-test-badge-${sid}`);
  if (!badgeEl) return;

  if (absentChk && absentChk.checked) {
    badgeEl.innerHTML = `<span class="badge" style="background:#fee2e2; color:#b91c1c; font-weight:800; font-size:0.75rem; padding:3px 8px;">ABS (NG)</span>`;
    return;
  }

  const effectiveFm = (!fm || isNaN(fm)) 
    ? (parseFloat(document.getElementById("ec-test-full-marks")?.value) || window.state?.selectedEcMarksFm || 100) 
    : parseFloat(fm);

  const valStr = marksInp ? marksInp.value.trim() : "";
  if (valStr === "" || isNaN(Number(valStr))) {
    badgeEl.innerHTML = `<span style="color:#94a3b8; font-size:0.8rem;">—</span>`;
    return;
  }

  const marks = parseFloat(valStr);
  const pct = Math.round((marks / effectiveFm) * 100);
  let grade = "NG";
  let gp = "0.0";
  let badgeStyle = "background:#fee2e2; color:#b91c1c;";
  if (pct >= 90) { grade = "A+"; gp = "4.0"; badgeStyle = "background:#dcfce7; color:#15803d;"; }
  else if (pct >= 80) { grade = "A"; gp = "3.6"; badgeStyle = "background:#dcfce7; color:#15803d;"; }
  else if (pct >= 70) { grade = "B+"; gp = "3.2"; badgeStyle = "background:#e0e7ff; color:#4338ca;"; }
  else if (pct >= 60) { grade = "B"; gp = "2.8"; badgeStyle = "background:#e0e7ff; color:#4338ca;"; }
  else if (pct >= 50) { grade = "C+"; gp = "2.4"; badgeStyle = "background:#fef3c7; color:#b45309;"; }
  else if (pct >= 40) { grade = "C"; gp = "2.0"; badgeStyle = "background:#fef3c7; color:#b45309;"; }
  else if (pct >= 35) { grade = "D"; gp = "1.6"; badgeStyle = "background:#ffedd5; color:#c2410c;"; }

  badgeEl.innerHTML = `<span class="badge" style="${badgeStyle} font-weight:800; font-size:0.75rem; padding:3px 8px;">${pct}% (${grade}, ${gp})</span>`;
};

window.toggleEcTestAbsent = function(sid, fm = null) {
  const marksInp = document.getElementById(`ec-test-marks-${sid}`);
  const absentChk = document.getElementById(`ec-test-absent-${sid}`);
  if (marksInp && absentChk) {
    marksInp.disabled = absentChk.checked;
    if (absentChk.checked) marksInp.value = "";
  }
  window.calcEcTestGrade(sid, fm);
};

window.onEcTestFmChange = function(newFmVal) {
  const fm = parseFloat(newFmVal) || 100;
  if (window.state) window.state.selectedEcMarksFm = fm;
  const pm = Math.ceil(fm * 0.35);
  if (window.state) window.state.selectedEcMarksPm = pm;
  const pmInp = document.getElementById("ec-test-pass-marks");
  if (pmInp) pmInp.value = pm;
  const hdrFm = document.getElementById("ec-header-fm");
  if (hdrFm) hdrFm.textContent = fm;
  const infoFm = document.getElementById("ec-header-info-fm");
  if (infoFm) infoFm.textContent = fm;
  const infoPm = document.getElementById("ec-header-info-pm");
  if (infoPm) infoPm.textContent = pm;

  document.querySelectorAll(".ec-test-row").forEach(r => {
    const sid = r.dataset.sid;
    const inp = document.getElementById(`ec-test-marks-${sid}`);
    if (inp) inp.max = fm;
    const suffix = document.getElementById(`ec-suffix-fm-${sid}`);
    if (suffix) suffix.textContent = `/ ${fm}`;
    window.calcEcTestGrade(sid, fm);
  });
};

window.saveExtraClassFridaySaturdayMarks = async function() {
  const client = window.supabaseClient || window.supabaseInstance || window.supabase;
  const className = document.getElementById("ec-test-class")?.value || window.state?.selectedEcMarksClass || "Grade 10";
  const subject = document.getElementById("ec-test-subject")?.value || window.state?.selectedEcMarksSubject || "Mathematics";
  const testTitle = document.getElementById("ec-test-title")?.value || window.state?.selectedEcMarksTitle || "First Friday Saturday Test";
  const testType = document.getElementById("ec-test-day")?.value || window.state?.selectedEcMarksDay || "Friday Test";
  const fm = parseFloat(document.getElementById("ec-test-full-marks")?.value) || window.state?.selectedEcMarksFm || 100;
  const pm = parseFloat(document.getElementById("ec-test-pass-marks")?.value) || window.state?.selectedEcMarksPm || 35;
  const dateBs = getLocalToday();
  
  let dateAd = new Date().toISOString().split("T")[0];
  if (window.NepaliFunctions) {
    try {
      dateAd = window.NepaliFunctions.BS2AD(dateBs, "YYYY-MM-DD", "YYYY-MM-DD") || dateAd;
    } catch(e) {}
  }

  const isUuid = id => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  const teacherId = (window.currentUser?.id && isUuid(window.currentUser.id)) ? window.currentUser.id : null;

  toast("Saving Friday / Saturday Test marks...", 4000);

  // 1. Ensure test record exists or insert
  let testId = null;
  try {
    const { data: existingTest } = await client.from("extra_class_tests")
      .select("id")
      .eq("class", className)
      .eq("subject", subject)
      .eq("title", testTitle)
      .maybeSingle();

    if (existingTest) {
      testId = existingTest.id;
      // Update existing test with teacher/admin configured FM and PM
      await client.from("extra_class_tests").update({
        full_marks: fm,
        pass_marks: pm,
        test_type: testType,
        teacher_id: teacherId
      }).eq("id", testId);
    } else {
      const newTestObj = {
        id: (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : ("00000000-0000-4000-a000-" + String(Date.now()).padStart(12, '0')),
        title: testTitle,
        class: className,
        subject: subject,
        test_type: testType,
        date: dateAd,
        date_bs: dateBs,
        full_marks: fm,
        pass_marks: pm,
        teacher_id: teacherId
      };
      const { data: created, error: testErr } = await client.from("extra_class_tests").insert(newTestObj).select().single();
      if (!testErr && created) {
        testId = created.id;
      } else {
        testId = newTestObj.id;
      }
    }
  } catch (err) {
    testId = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : ("00000000-0000-4000-a000-" + String(Date.now()).padStart(12, '0'));
  }

  // 2. Collect results for each student row
  const rows = document.querySelectorAll(".ec-test-row");
  const results = [];
  const testObj = {
    id: testId,
    title: testTitle,
    class: className,
    subject: subject,
    test_type: testType,
    date: dateAd,
    date_bs: dateBs,
    full_marks: fm,
    pass_marks: pm,
    teacher_id: teacherId
  };

  let validationError = null;
  rows.forEach(r => {
    const sid = r.dataset.sid;
    const marksInp = document.getElementById(`ec-test-marks-${sid}`);
    const absentChk = document.getElementById(`ec-test-absent-${sid}`);
    const remarksInp = document.getElementById(`ec-test-remarks-${sid}`);

    const isAbs = absentChk ? absentChk.checked : false;
    const marksVal = marksInp ? marksInp.value.trim() : "";
    let marksObtained = null;
    if (isAbs) {
      marksObtained = 0;
    } else if (marksVal !== "") {
      const parsed = parseFloat(marksVal);
      if (isNaN(parsed) || parsed < 0 || parsed > fm) {
        validationError = `Invalid mark "${marksVal}": must be between 0 and ${fm}.`;
        return;
      }
      marksObtained = parsed;
    }
    const remarks = remarksInp ? remarksInp.value.trim() : "";

    let grade = "NG";
    if (!isAbs && marksObtained != null) {
      const pct = (marksObtained / fm) * 100;
      if (pct >= 90) grade = "A+";
      else if (pct >= 80) grade = "A";
      else if (pct >= 70) grade = "B+";
      else if (pct >= 60) grade = "B";
      else if (pct >= 50) grade = "C+";
      else if (pct >= 40) grade = "C";
      else if (pct >= 35) grade = "D";
      else grade = "NG";
    }

    if (marksObtained != null || isAbs) {
      results.push({
        id: (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : ("00000000-0000-4000-b000-" + String(Date.now() + Math.floor(Math.random()*1000)).padStart(12, '0')),
        test_id: testId,
        student_id: sid,
        marks_obtained: isAbs ? 0 : marksObtained,
        is_absent: isAbs,
        remarks: remarks || null,
        grade: grade,
        // Cached helpers for local storage
        subject: subject,
        test_title: testTitle,
        full_marks: fm,
        pass_marks: pm,
        date_bs: dateBs
      });
    }
  });

  if (validationError) {
    toast(validationError);
    return;
  }

  // 3. Upsert to Supabase (matches extra_class_test_results schema: no `grade` column, marks_obtained NOT NULL)
  try {
    if (results.length > 0) {
      const { error: upErr } = await client.from("extra_class_test_results").upsert(results.map(r => ({
        id: r.id,
        test_id: r.test_id,
        student_id: r.student_id,
        marks_obtained: r.is_absent ? 0 : Number(r.marks_obtained || 0),
        is_absent: Boolean(r.is_absent),
        remarks: r.remarks
      })), { onConflict: "test_id,student_id" });
      if (upErr) {
        console.error("Supabase test results upsert failed:", upErr);
        toast("Failed to save test results to cloud: " + (upErr.message || "Database error"));
        return;
      }
    }
  } catch (upErr) {
    console.error("Supabase test results upsert exception:", upErr);
    toast("Failed to save test results: " + (upErr.message || "Network error"));
    return;
  }

  // 4. Always update localStorage cache
  try {
    let cachedTests = JSON.parse(localStorage.getItem("cache_extra_class_tests") || "[]");
    cachedTests = cachedTests.filter(t => t.id !== testId);
    cachedTests.unshift(testObj);
    localStorage.setItem("cache_extra_class_tests", JSON.stringify(cachedTests));

    let cachedResults = JSON.parse(localStorage.getItem("cache_extra_class_test_results") || "[]");
    results.forEach(res => {
      cachedResults = cachedResults.filter(r => !(r.test_id === testId && r.student_id === res.student_id));
      cachedResults.unshift(res);
    });
    localStorage.setItem("cache_extra_class_test_results", JSON.stringify(cachedResults));
  } catch (cErr) {}

  // 5. Send notification to parents
  try {
    await client.from("notifications").insert({
      title: `⚡ ${testTitle} Results Published`,
      body: `Test scores for ${subject} (${className}) are now available in Parent Portal.`,
      type: "mark",
      target_type: "class",
      target_value: className
    });
  } catch (nErr) {}

  toast(`🎉 ${testTitle} marks saved & published!`);
  window.switchView("performance");
};

window.openStudentForm = function (v131 = null) {
  const v132 = v131 ? state.students.find(v133 => v133.id === v131) : {
    id: null,
    name: "",
    roll: "",
    dob: "",
    parents: "",
    mobile: "",
    class: "Grade 1",
    photo: null
  };
  const formattedParents = window.formatParentsName(v132.parents, "");
  const casCollapsible = window.getCasDetailsCollapsible(v132.parents);
  openModal("\n    <div class=\"modal-handle\"></div>\n    <p class=\"modal-title\">" + (v131 ? "Edit Student" : "Add Student") + "</p>\n    <div class=\"photo-upload\" onclick=\"document.getElementById('ph-inp').click()\">\n      <img id=\"ph-prev\" src=\"" + (v132.photo || "") + "\" style=\"" + (v132.photo ? "" : "display:none") + "\">\n      " + (v132.photo ? "" : "<i data-lucide=\"camera\" style=\"color:#4f46e5\"></i>") + "\n      <input type=\"file\" id=\"ph-inp\" accept=\"image/*\" onchange=\"handlePhoto(this)\">\n    </div>\n    <p style=\"text-align:center;font-size:0.7rem;margin-bottom:1rem\">Tap to upload photo</p>\n    <div class=\"form-group\"><label class=\"form-label\">Full Name</label><input class=\"form-input\" id=\"fn\" value=\"" + escapeHtml(v132.name) + "\" placeholder=\"Student full name\"></div>\n    <div class=\"form-group\"><label class=\"form-label\">Roll Number</label><input class=\"form-input\" id=\"fr\" value=\"" + escapeHtml(v132.roll) + "\" placeholder=\"e.g. 101\"></div>\n    <div class=\"form-group\"><label class=\"form-label\">Date of Birth</label><input type=\"text\" class=\"form-input nepali-date-picker\" id=\"fd\" value=\"" + escapeHtml(formatDateLabel(v132.dob) || v132.dob || "") + "\" placeholder=\"YYYY-MM-DD\"></div>\n    <div class=\"form-group\"><label class=\"form-label\">Parent's Name</label><input class=\"form-input\" id=\"fp\" value=\"" + escapeHtml(formattedParents) + "\" oninput=\"window.syncParentsFromMain(this.value)\" placeholder=\"Father & Mother name\"></div>\n    <div class=\"form-group\"><label class=\"form-label\">Mobile Number</label><input class=\"form-input\" id=\"fm\" type=\"tel\" value=\"" + escapeHtml(v132.mobile) + "\" placeholder=\"98XXXXXXXX\"></div>\n    <div class=\"form-group\"><label class=\"form-label\">Class</label>\n      <select class=\"form-input\" id=\"fc\">\n        " + CLASS_OPTIONS.map(v134 => "<option " + (v132.class === v134 ? "selected" : "") + ">" + escapeHtml(v134) + "</option>").join("") + "\n      </select>\n    </div>\n    " + casCollapsible + "\n    <button class=\"btn btn-primary btn-block\" style=\"margin-top:1rem;\" onclick=\"saveStudent('" + v131 + "')\"><i data-lucide=\"save\"></i> Save</button>\n    " + (v131 ? "<button class=\"btn btn-danger btn-block\" style=\"margin-top:0.5rem\" onclick=\"deleteStudent('" + v131 + "')\"><i data-lucide=\"trash-2\"></i> Delete Student</button>" : "") + "\n  ");
  if (window.initNepaliDatePicker) {
    window.initNepaliDatePicker(".nepali-date-picker");
  }
};
window.handlePhoto = function (v135) {
  const v136 = v135.files[0];
  if (!v136) {
    return;
  }
  state.tempPhotoFile = v136;
  const v137 = document.getElementById("ph-prev");
  if (v137) {
    v137.src = URL.createObjectURL(v136);
    v137.style.display = "block";
  }
};
window.saveStudent = function (v138) {
  if (window.isSavingStudent) return;
  window.isSavingStudent = true;
  (async () => {
    const v139 = document.getElementById("fn").value.trim();
      const v140 = document.getElementById("fr").value.trim();
      const v141 = document.getElementById("fc").value;
      if (!v139 || !v140) {
        toast("Name and roll are required");
        window.isSavingStudent = false;
        return;
      }
      let v142 = null;
      const v143 = v138 && v138 !== "null";
      const v144 = v143 ? v138 : generateId();
      if (state.tempPhotoFile) {
        toast("Uploading photo...", 2000);
        v142 = await uploadStudentPhoto(state.tempPhotoFile, v144);
      } else if (v143) {
        v142 = (state.students.find(v146 => v146.id === v138) || {}).photo || null;
      }
      state.tempPhotoFile = null;
      const v145 = {
        id: v144,
        name: v139,
        roll: v140,
        dob: document.getElementById("fd").value || null,
        parents: window.serializeCasDetails(document.getElementById("fp").value || null),
        mobile: document.getElementById("fm").value || null,
        class: v141,
        photo: v142
      };
      try {
        let v147 = null;
        if (v138 && v138 !== "null") {
          const {
            data: v149,
            error: v150
        } = await v1.from("students").upsert(v145).select().single();
        if (v150) {
          toast(v150.message || "Failed to update student");
          return;
        }
        v147 = v149;
      } else {
        const {
          data: v151,
          error: v152
        } = await v1.from("students").insert(v145).select().single();
        if (v152) {
          toast(v152.message || "Failed to add student");
          return;
        }
        v147 = v151;
      }
      const v148 = {
        id: String(v147.id),
        name: String(v147.name || ""),
        roll: String(v147.roll || ""),
        dob: String(v147.dob || ""),
        parents: String(v147.parents || ""),
        mobile: String(v147.mobile || ""),
        class: normalizeClass(v147.class),
        photo: v147.photo || null
      };
      if (v138 && v138 !== "null") {
        const v153 = state.students.findIndex(v154 => v154.id === v138);
        if (v153 !== -1) {
          state.students[v153] = v148;
        }
        await logActivity("Updated Student", v139 + " — " + v141);
        toast("Student updated!");
      } else {
        state.students.push(v148);
        await logActivity("Added Student", v139 + " — " + v141);
        toast("Student added!");
      }
      sortStudents();
      closeModal();
      if (state.activeStudentId && state.activeStudentId === v138) {
        renderStudentDetail(v138);
      } else {
        switchView("students");
      }
    } catch (v155) {
      console.error("saveStudent error", v155);
      toast("Unexpected error");
    } finally {
      window.isSavingStudent = false;
    }
  })();
};
window.deleteStudent = function (v156) {
  (async () => {
    const v157 = state.students.find(v158 => v158.id === v156);
    if (!confirm("Delete this student? This cannot be undone.")) {
      return;
    }
    try {
      const {
        error: v159
      } = await v1.from("students").delete().eq("id", v156);
      if (v159) {
        toast(v159.message || "Failed to delete student");
        return;
      }
      state.students = state.students.filter(v160 => v160.id !== v156);
      await logActivity("Deleted Student", v157?.name || v156);
      closeModal();
      toast("Student removed");
      switchView("students");
    } catch (v161) {
      console.error("deleteStudent error", v161);
      toast("Unexpected error");
    }
  })();
};
window.changeStudentClass = function (v162) {
  state.selectedStudentClass = v162;
  switchView("students");
};
window.filterStudents = function (v163) {
  let v164 = state.students;
  if (state.selectedStudentClass && state.selectedStudentClass !== "All") {
    v164 = v164.filter(v165 => String(v165.class || "").trim().toLowerCase() === String(state.selectedStudentClass || "").trim().toLowerCase());
  }
  v164 = v164.filter(v166 => (v166.name || "").toLowerCase().includes(v163.toLowerCase()) || String(v166.roll || "").includes(v163));
  document.getElementById("student-list").innerHTML = renderStudentList(v164);
  lucide.createIcons();
};
window.renderStudentList = function (v167) {
  if (!v167 || !v167.length) {
    return "<div class=\"empty-state\"><i data-lucide=\"search\" style=\"width:48px;height:48px;color:var(--text-muted);opacity:0.3\"></i><p>No students found</p></div>";
  }
  return v167.map(v168 => "\n    <div class=\"student-row\" onclick=\"window.viewStudent('" + v168.id + "')\">\n      <div class=\"avatar\">" + escapeHtml((v168.name || "?").charAt(0)) + "</div>\n      <div class=\"student-info\"><h3>" + escapeHtml(v168.name || "Unknown") + "</h3><p>Roll: " + escapeHtml(v168.roll || "—") + " &bull; " + escapeHtml(v168.class || "No Class") + "</p></div>\n      <i data-lucide=\"chevron-right\" style=\"color:#cbd5e1;flex-shrink:0\"></i>\n    </div>").join("");
};
const renderStudentList = window.renderStudentList;
async function loadHomeworkFromDb(v169 = false) {
  const v170 = "homework_all";
  const v171 = Date.now();
  if (!v169 && state.lastFetch[v170] && v171 - state.lastFetch[v170] < 60000) {
    console.log("Using cached homework list");
    return;
  }
  try {
    const v172 = getTeacherAssignments();
    let v173 = v1.from("homework").select("id, class, subject, task, date, teacher_id, due, created_at").order("created_at", {
      ascending: false
    }).limit(100);
    if (!v172.isAdmin) {
      const myTeacherId = v172.teacherId || window.currentUser?.id;
      if (myTeacherId) {
        v173 = v173.eq("teacher_id", myTeacherId);
      } else if (v172.assignments && v172.assignments.length > 0) {
        const allowedClasses = ["All", ...v172.assignments.map(a => a.className || a.class).filter(Boolean)];
        v173 = v173.in("class", allowedClasses);
      }
    }
    const {
      data: v174,
      error: v175
    } = await v173;
    if (v175) {
      console.error("Failed to load homework", v175);
      return;
    }
    const v176 = [...new Set((v174 || []).map(v179 => v179.teacher_id).filter(Boolean))];
    const v177 = v176.length > 0 ? await fetchProfileMap(v176) : {};
    state.homework = {};
    (v174 || []).forEach(v180 => {
      let v181 = v180.date;
      if (window.NepaliFunctions) {
        v181 = window.NepaliFunctions.AD2BS((v180.date || '').split('T')[0], "YYYY-MM-DD", "YYYY-MM-DD") || v180.date;
      }
      let v182 = v180.due;
      if (window.NepaliFunctions && v180.due) {
        v182 = window.NepaliFunctions.AD2BS((v180.due || '').split('T')[0], "YYYY-MM-DD", "YYYY-MM-DD") || v180.due;
      }
      if (!state.homework[v181]) {
        state.homework[v181] = [];
      }
      state.homework[v181].push({
        id: v180.id,
        date: v181,
        class: v180.class,
        subject: v180.subject,
        task: v180.task,
        due: v182 || v181,
        teacher_id: v180.teacher_id,
        teacher_name: v177[v180.teacher_id] || null
      });
    });
    const v178 = (v174 || []).map(v183 => v183.id);
    if (v178.length > 0) {
      const {
        data: v184
      } = await v1.from("hw_status").select("*").in("hw_id", v178);
      if (!state.hwStatus) {
        state.hwStatus = {};
      }
      (v184 || []).forEach(v185 => {
        if (!state.hwStatus[v185.hw_id]) {
          state.hwStatus[v185.hw_id] = {};
        }
        state.hwStatus[v185.hw_id][String(v185.student_id)] = v185.status;
      });
    }
    state.lastFetch[v170] = v171;
  } catch (v186) {
    console.error("loadHomeworkFromDb error", v186);
  }
}
async function loadHwStatusForHw(v187, v188 = false) {
  if (!v187) {
    return;
  }
  const v189 = "hw_status_" + v187;
  const v190 = Date.now();
  if (!v188 && state.lastFetch[v189] && v190 - state.lastFetch[v189] < 60000) {
    console.log("Using cached status for hw " + v187);
    return;
  }
  try {
    const {
      data: v191,
      error: v192
    } = await v1.from("hw_status").select("student_id,status").eq("hw_id", v187);
    if (v192) {
      console.error("Failed to load hw_status", v192);
      return;
    }
    if (!state.hwStatus) {
      state.hwStatus = {};
    }
    state.hwStatus[v187] = {};
    (v191 || []).forEach(v194 => {
      state.hwStatus[v187][String(v194.student_id)] = v194.status;
    });
    state.lastFetch[v189] = v190;
    const v193 = Object.keys(state.hwStatus);
    if (v193.length > 50) {
      v193.slice(0, v193.length - 50).forEach(v195 => delete state.hwStatus[v195]);
    }
  } catch (v196) {
    console.error("loadHwStatusForHw error", v196);
  }
}
window.openAddHomework = function () {
  const v197 = getTeacherAssignments();
  let v198;
  let v199;
  if (v197.isAdmin) {
    v198 = ["All", ...CLASS_OPTIONS];
    v199 = state.subjects.length ? state.subjects : DEFAULT_SUBJECTS;
  } else {
    v198 = v197.assignments.map(v203 => v203.className);
    if (v198.length === 0) {
      toast("You have no class assignments. Contact admin.");
      return;
    }
    const v202 = v197.assignments[0];
    v199 = v202 && v202.subjects && v202.subjects.length > 0 ? v202.subjects : state.subjects.length ? state.subjects : DEFAULT_SUBJECTS;
  }
  const v200 = v204 => {
    if (v197.isAdmin) {
      const regSubs = state.subjects.length ? state.subjects : DEFAULT_SUBJECTS;
      const ecSubs = ["Optional Mathematics", "Science & Technology", "Computer Science", "Optional Accountancy", "Economics"];
      return [...regSubs, ...ecSubs.map(s => "⚡ Extra Class: " + s)];
    }
    const v205 = v197.assignments.find(v206 => v206.className === v204);
    if (!v205) {
      return state.subjects.length ? state.subjects : DEFAULT_SUBJECTS;
    }
    const regSubs = (v205.subjects && v205.subjects.length > 0) ? v205.subjects : [];
    let ecSubs = [];
    if (Array.isArray(v205.extraClassSubjects) && v205.extraClassSubjects.length > 0) {
      ecSubs = v205.extraClassSubjects;
    } else if (Array.isArray(v205.extraClasses) && v205.extraClasses.length > 0) {
      ecSubs = v205.extraClasses.map(e => e.subject || e);
    } else if (v205.extraClass && v205.extraClass.subject) {
      ecSubs = [v205.extraClass.subject];
    }
    const combined = [
      ...regSubs,
      ...ecSubs.map(s => s.startsWith("⚡ Extra Class:") ? s : ("⚡ Extra Class: " + s))
    ];
    return combined.length > 0 ? combined : (state.subjects.length ? state.subjects : DEFAULT_SUBJECTS);
  };
  const v201 = v198.includes(state.selectedHwClass) ? state.selectedHwClass : v198[0];
  v199 = v200(v201);
  openModal("\n    <div class=\"modal-handle\"></div>\n    <p class=\"modal-title\">Assign Homework</p>\n    <div class=\"form-group\"><label class=\"form-label\">Class</label>\n      <select class=\"form-input\" id=\"hw-class\" onchange=\"window._updateHwSubjects && window._updateHwSubjects(this.value)\">\n        " + v198.map(v207 => "<option value=\"" + v207 + "\" " + (v207 === v201 ? "selected" : "") + ">" + v207 + "</option>").join("") + "\n      </select>\n    </div>\n    <div class=\"form-group\"><label class=\"form-label\">Subject</label>\n      <select class=\"form-input\" id=\"hw-sub\">\n        " + v199.map(v208 => "<option value=\"" + v208 + "\">" + v208 + "</option>").join("") + "\n      </select>\n    </div>\n    <div class=\"form-group\">\n      <label class=\"form-label\" style=\"display:flex;justify-content:space-between;align-items:center;\">\n        Task / Description\n        <div style=\"display:flex;gap:0.25rem;\">\n          <button type=\"button\" class=\"btn btn-ghost btn-sm\" onclick=\"document.getElementById('hw-camera').click()\" style=\"color:#2563eb;font-size:0.7rem;padding:0.2rem 0.5rem;min-height:0;height:auto;border:1px solid #bfdbfe;border-radius:6px;\"><i data-lucide=\"camera\" style=\"width:12px;height:12px;margin-right:2px\"></i> Photo</button>\n          <button type=\"button\" class=\"btn btn-ghost btn-sm\" onclick=\"window.generateAIHomework(event)\" style=\"color:#8b5cf6;font-size:0.7rem;padding:0.2rem 0.5rem;min-height:0;height:auto;border:1px solid #c4b5fd;border-radius:6px;\"><i data-lucide=\"sparkles\" style=\"width:12px;height:12px;margin-right:2px\"></i> AI Generate</button>\n        </div>\n      </label>\n      <input type=\"file\" id=\"hw-camera\" accept=\"image/*\" capture=\"environment\" onchange=\"window.generateHomeworkFromImage(event)\" style=\"display:none;\">\n      <textarea class=\"form-input\" id=\"hw-task\" placeholder=\"Describe the homework task...\"></textarea>\n    </div>\n    <button class=\"btn btn-primary btn-block\" onclick=\"saveHomework()\"><i data-lucide=\"check-circle\"></i> Assign</button>\n  ");
  window._updateHwSubjects = function (v209) {
    const v210 = v200(v209);
    const v211 = document.getElementById("hw-sub");
    if (v211) {
      v211.innerHTML = v210.map(v212 => "<option value=\"" + v212 + "\">" + v212 + "</option>").join("");
    }
  };
};

window.generateHomeworkFromImage = async function(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    toast("📷 Analyzing textbook page... Please wait.");
    
    const img = new Image();
    const reader = new FileReader();
    reader.onload = e => img.src = e.target.result;
    
    img.onload = async function() {
        const MAX_WIDTH = 1024;
        let width = img.width;
        let height = img.height;
        if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const base64Data = canvas.toDataURL('image/jpeg', 0.6);
        const cls = document.getElementById("hw-class")?.value || "";
        const sub = document.getElementById("hw-sub")?.value || "";

        try {
            const promptText = `Analyze this textbook page or material. Generate a homework assignment for Class: ${cls}, Subject: ${sub}. 
Respond strictly with a JSON object containing a single key "task" whose value is the detailed homework assignment description.`;
            
            const systemPrompt = "You are an expert Teacher. Provide clear, actionable homework assignments suitable for students based on the provided material.";

            const data = await callGlmCompletion({
                model: "glm-4v-plus",
                messages: [
                    { role: "system", content: systemPrompt },
                    { 
                        role: "user", 
                        content: [
                            { type: "text", text: promptText },
                            { type: "image_url", image_url: { url: base64Data } }
                        ]
                    }
                ],
                response_format: { type: "json_object" }
            });
            let content = data.choices?.[0]?.message?.content;
            if (!content) throw new Error("Invalid AI response format");
            content = content.replace(/```json/g, '').replace(/```/g, '').trim();
            const jsonResult = JSON.parse(content);

            if (jsonResult.task) {
                document.getElementById("hw-task").value = jsonResult.task;
                toast("✨ Homework task generated!");
            }
        } catch (err) {
            console.error("AI Vision Error:", err);
            toast("Error processing image via AI.");
        }
    };
    reader.readAsDataURL(file);
};

window.generateAIHomework = async function(event) {
    const cls = document.getElementById("hw-class")?.value || "";
    const sub = document.getElementById("hw-sub")?.value || "";
    let task = document.getElementById("hw-task")?.value.trim() || "";
    
    if (!task) {
        task = prompt("Enter a brief topic to generate homework for:");
        if (!task) return;
    }

    toast("✨ Expanding homework via AI... Please wait.");
    
    const btnEl = event.currentTarget;
    const originalHtml = btnEl.innerHTML;
    btnEl.innerHTML = '<span class="spinner" style="width:12px;height:12px;border-width:2px;display:inline-block;margin-right:4px;"></span> Generating...';
    btnEl.disabled = true;

    try {
        const promptText = `Generate a detailed homework assignment for Class: ${cls}, Subject: ${sub}. Topic/Idea: ${task}.
Respond strictly with a JSON object containing a single key "task" whose value is the detailed homework assignment description.`;
        
        const systemPrompt = "You are an expert Teacher. Provide clear, actionable homework assignments suitable for students.";

        const data = await callGlmCompletion({
            model: "glm-4-plus",
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: promptText }
            ],
            response_format: { type: "json_object" }
        });
        let content = data.choices?.[0]?.message?.content;
        if (!content) throw new Error("Invalid AI response format");
        content = content.replace(/```json/g, '').replace(/```/g, '').trim();
        const jsonResult = JSON.parse(content);

        if (jsonResult.task) {
            document.getElementById("hw-task").value = jsonResult.task;
            toast("✨ Homework task expanded!");
        }
    } catch (err) {
        console.error("AI Text Error:", err);
        toast("Error generating text via AI.");
    } finally {
        btnEl.innerHTML = originalHtml;
        btnEl.disabled = false;
    }
};
window.saveHomework = function () {
  const v213 = document.getElementById("hw-class").value;
  const v214 = document.getElementById("hw-sub").value.trim();
  const v215 = document.getElementById("hw-task").value.trim();
  if (!v214) {
    toast("Please specify a subject");
    return;
  }
  if (!v215) {
    toast("Please describe the task");
    return;
  }
  const v216 = getToday();
  (async () => {
    try {
      let v217 = v216;
      if (window.NepaliFunctions) {
        v217 = window.NepaliFunctions.BS2AD(v216, "YYYY-MM-DD", "YYYY-MM-DD") || v216;
      }
      const v218 = {
        id: generateId(),
        date: v217,
        class: v213,
        subject: v214,
        task: v215,
        due: v217,
        teacher_id: window.currentUser?.id || null
      };
      const {
        data: v219,
        error: v220
      } = await v1.from("homework").insert(v218).select().single();
      if (v220) {
        toast(v220.message || "Failed to save homework");
        return;
      }
      if (!state.homework[v216]) {
        state.homework[v216] = [];
      }
      state.homework[v216].push({
        id: v219.id,
        subject: v214,
        task: v215,
        class: v213,
        teacher_id: window.currentUser?.id || null,
        teacher_name: window.currentTeacherName || null
      });
      await logActivity("Assigned Homework", "Class: " + v213 + ", Subject: " + v214);
      try {
        await v1.from("notifications").insert({
          title: "New Homework: " + v214,
          body: "Task: " + v215,
          type: "homework",
          target_type: "class",
          target_value: v213
        });
      } catch (v221) {
        console.error("HW notif err", v221);
      }
      toast("Homework assigned!");
      closeModal();
      state.lastFetch.homework_all = 0;
      switchView("homework");
    } catch (v222) {
      console.error("saveHomework error", v222);
      toast("Unexpected error saving homework");
    }
  })();
};
window.changeHwClass = function (v223) {
  state.selectedHwClass = v223;
  switchView("homework");
};
window.changeHwDate = async function (dateStr) {
  state.selectedHwDate = dateStr || "";
  if (dateStr && String(dateStr).trim()) {
    const targetBs = String(dateStr).trim();
    let targetAd = targetBs;
    if (window.NepaliFunctions) {
      targetAd = window.NepaliFunctions.BS2AD(targetBs, "YYYY-MM-DD", "YYYY-MM-DD") || targetBs;
    }
    try {
      const tAsgn = getTeacherAssignments();
      const myTeacherId = tAsgn.teacherId || window.currentUser?.id;
      let query = v1.from("homework").select("id, class, subject, task, date, teacher_id, due, created_at")
        .or(`date.eq.${targetAd},date.eq.${targetBs},due.eq.${targetAd},due.eq.${targetBs}`);
      if (!tAsgn.isAdmin && myTeacherId) {
        query = query.eq("teacher_id", myTeacherId);
      }
      const { data: hwList, error } = await query;
      if (!error && hwList && hwList.length > 0) {
        const teacherIds = [...new Set(hwList.map(h => h.teacher_id).filter(Boolean))];
        const teacherMap = teacherIds.length > 0 ? await fetchProfileMap(teacherIds) : {};
        if (!state.homework) state.homework = {};
        if (!state.homework[targetBs]) state.homework[targetBs] = [];
        const existingIds = new Set((state.homework[targetBs] || []).map(h => h.id));
        hwList.forEach(item => {
          if (!existingIds.has(item.id)) {
            state.homework[targetBs].push({
              id: item.id,
              date: targetBs,
              class: item.class,
              subject: item.subject,
              task: item.task,
              due: item.due || targetBs,
              teacher_id: item.teacher_id,
              teacher_name: teacherMap[item.teacher_id] || null
            });
          }
        });
      }
    } catch (e) {
      console.warn("changeHwDate fetch error", e);
    }
  }
  switchView("homework");
};
window.deleteHomework = function (v225, v226) {
  const v227 = state.homework[v225]?.find(v230 => v230.id === v226 || String(v230.id) === String(v226));
  const v228 = v227 && v227.teacher_id === window.currentUser?.id;
  const v229 = window.currentUserProfile?.role === "admin";
  if (!v228 && !v229) {
    toast("You can only delete your own homework");
    return;
  }
  if (!confirm("Delete this homework?")) {
    return;
  }
  (async () => {
    try {
      const {
        error: v231
      } = await v1.from("homework").delete().eq("id", v226);
      if (v231) {
        toast(v231.message || "Failed to delete homework");
        return;
      }
      state.homework[v225] = state.homework[v225].filter(v232 => v232.id !== v226);
      state.lastFetch.homework_all = 0;
      toast("Homework deleted");
      switchView("homework");
    } catch (v233) {
      console.error("deleteHomework error", v233);
      toast("Unexpected error deleting homework");
    }
  })();
};
window.openEditHomework = function (v234, v235) {
  const v236 = state.homework[v234].find(v240 => v240.id === v235 || String(v240.id) === String(v235));
  if (!v236) {
    toast("Homework not found");
    return;
  }
  const v237 = v236.teacher_id === window.currentUser?.id;
  const v238 = window.currentUserProfile?.role === "admin";
  if (!v237 && !v238) {
    toast("You can only edit your own homework");
    return;
  }
  const v239 = ["All", ...CLASS_OPTIONS];
  openModal("\n    <div class=\"modal-handle\"></div>\n    <p class=\"modal-title\">Edit Homework</p>\n    <div class=\"form-group\"><label class=\"form-label\">Class</label>\n      <select class=\"form-input\" id=\"edit-hw-class\">\n        " + v239.map(v241 => "<option value=\"" + v241 + "\" " + (v241 === v236.class ? "selected" : "") + ">" + v241 + "</option>").join("") + "\n      </select>\n    </div>\n    <div class=\"form-group\"><label class=\"form-label\">Subject</label>\n      <input type=\"text\" class=\"form-input\" id=\"edit-hw-sub\" list=\"subject-list\" value=\"" + escapeHtml(v236.subject) + "\" placeholder=\"Select or type subject...\">\n      <datalist id=\"subject-list\">\n        " + state.subjects.map(v242 => "<option value=\"" + v242 + "\">").join("") + "\n      </datalist>\n    </div>\n    <div class=\"form-group\"><label class=\"form-label\">Task / Description</label>\n      <textarea class=\"form-input\" id=\"edit-hw-task\" placeholder=\"Describe the homework task...\">" + escapeHtml(v236.task) + "</textarea>\n    </div>\n    <button class=\"btn btn-primary btn-block\" onclick=\"updateHomework('" + v234 + "','" + v235 + "')\"><i data-lucide=\"check-circle\"></i> Save Changes</button>\n  ");
};
window.updateHomework = function (v243, v244) {
  const v245 = document.getElementById("edit-hw-class").value;
  const v246 = document.getElementById("edit-hw-sub").value.trim();
  const v247 = document.getElementById("edit-hw-task").value.trim();
  if (!v246) {
    toast("Subject is required");
    return;
  }
  if (!v247) {
    toast("Task description is required");
    return;
  }
  (async () => {
    try {
      const {
        error: v248
      } = await v1.from("homework").update({
        subject: v246,
        task: v247,
        class: v245
      }).eq("id", v244);
      if (v248) {
        toast(v248.message || "Failed to update homework");
        return;
      }
      const v249 = state.homework[v243].findIndex(v250 => v250.id === v244 || String(v250.id) === String(v244));
      if (v249 !== -1) {
        state.homework[v243][v249] = {
          ...state.homework[v243][v249],
          subject: v246,
          task: v247,
          class: v245
        };
      }
      toast("Homework updated!");
      closeModal();
      switchView("homework");
    } catch (v251) {
      console.error("updateHomework error", v251);
      toast("Unexpected error updating homework");
    }
  })();
};
async function loadMessagesFromDb(v252 = false) {
  const v253 = "messages_all";
  const v254 = Date.now();
  if (!v252 && state.lastFetch[v253] && v254 - state.lastFetch[v253] < 60000) {
    return;
  }
  try {
    const v255 = getTeacherAssignments();
    let v257 = v1.from("messages").select("*").order("created_at", {
      ascending: false
    }).limit(50);
    if (!v255.isAdmin) {
      const v256 = (v255.assignments || []).map(v263 => v263.className);
      let v258 = ["sender_id.eq." + window.currentUser?.id, "recipient_id.eq." + window.currentUser?.id, "target_type.eq.school"];
      if (v256.length > 0) {
        v258.push("and(target_type.eq.class,target_value.in.(" + v256.map(v265 => "\"" + v265 + "\"").join(",") + "))");
        const v264 = (state.students || []).filter(v266 => v256.includes(v266.class)).map(v267 => v267.id);
        if (v264.length > 0) {
          v258.push("and(target_type.eq.individual,target_value.in.(" + v264.map(v268 => "\"" + v268 + "\"").join(",") + "))");
          v258.push("and(target_type.eq.individual,recipient_id.in.(" + v264.map(v268 => "\"" + v268 + "\"").join(",") + "))");
        }
      }
      v257 = v257.or(v258.join(","));
    }
    const {
      data: v259,
      error: v260
    } = await v257;
    if (v260) {
      throw v260;
    }
    const v261 = (v259 || []).map(v269 => v269.sender_id).filter(Boolean);
    if (v261.length > 0) {
      const v270 = await fetchProfileMap(v261);
      state.messages = (v259 || []).map(v271 => ({
        ...v271,
        sender_name: v270[v271.sender_id] || null
      }));
    } else {
      state.messages = v259 || [];
    }
    state.lastFetch[v253] = v254;
    if (state.currentView === "messages") {
      const v272 = document.getElementById("main-content");
      if (v272) {
        v272.innerHTML = window.views.messages();
        if (window.lucide) {
          lucide.createIcons();
        }
      }
    }
  } catch (v273) {
    console.error("loadMessagesFromDb error", v273);
  }
}
let _sendingTeacherMessage = false;
window.sendMessage = async function () {
  if (_sendingTeacherMessage) return;
  const v274 = document.getElementById("msg-target-type")?.value || "class";
  const v275 = document.getElementById("msg-target-value")?.value;
  const v276 = document.getElementById("msg-subject")?.value.trim();
  const v277 = document.getElementById("msg-body")?.value.trim();
  if (!v276 || !v277) {
    toast("Subject and message body are required");
    return;
  }
  if (v274 !== "school" && !v275) {
    toast("Please select a recipient");
    return;
  }
  _sendingTeacherMessage = true;
  try {
    toast("Sending message...", 2500);
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v275 || "").trim());
    const v278 = {
      sender_id: window.currentUser?.id || null,
      target_type: v274,
      target_value: v275 || null,
      recipient_id: v275 || null,
      subject: v276,
      body: v277
    };
    
    // 1. Insert into messages table
    let { error: v279 } = await v1.from("messages").insert(v278);
    if (v279 && (v279.code === "22P02" || String(v279.message).includes("uuid"))) {
      const fallbackRes = await v1.from("messages").insert({
        ...v278,
        target_value: isUuid ? v275 : null,
        recipient_id: v275 || null
      });
      v279 = fallbackRes.error;
    }
    if (v279) {
      throw v279;
    }

    // 2. Always broadcast to notifications table for real-time mobile status bar popups
    try {
      let { error: notifErr } = await v1.from("notifications").insert({
        title: v276,
        body: v277,
        type: "message",
        target_type: v274,
        target_value: v275 || "all"
      });
      if (notifErr && (notifErr.code === "22P02" || String(notifErr.message).includes("uuid"))) {
        const fbNotif = await v1.from("notifications").insert({
          title: v276,
          body: v277,
          type: "message",
          target_type: v274,
          target_value: isUuid ? v275 : null
        });
        notifErr = fbNotif.error;
      }
      if (notifErr) {
        console.warn("Message notif broadcast warning:", notifErr);
      }
    } catch (notifErr) {
      console.warn("Message notif broadcast error:", notifErr);
    }

    state.lastFetch.messages_all = 0;
    toast("Message sent successfully!");
    closeModal();
    if (typeof loadMessagesFromDb === "function") {
      loadMessagesFromDb(true);
    }
  } catch (v280) {
    console.error("sendMessage error", v280);
    toast("Failed to send message: " + (v280.message || "Unknown error"));
  } finally {
    _sendingTeacherMessage = false;
  }
};
window.switchMessageTab = function (v281) {
  state.activeMessageTab = v281;
  if (state.currentView === "messages") {
    const v282 = document.getElementById("main-content");
    if (v282) {
      v282.innerHTML = window.views.messages();
      if (window.lucide) {
        lucide.createIcons();
      }
    }
  }
};
window.viewMessageDetail = function (v283) {
  const v284 = state.messages.find(v292 => String(v292.id) === String(v283));
  if (!v284) {
    return;
  }
  const v285 = new Date(v284.created_at);
  const v286 = v285.toLocaleTimeString("en-NP", {
    hour: "2-digit",
    minute: "2-digit"
  });
  const v287 = formatDateLabel(v284.created_at ? v284.created_at.split("T")[0] : "") + " " + v286;
  const v288 = v284.sender_id === window.currentUser?.id;
  const v289 = v284.target_type === "class" ? "👥" : v284.target_type === "school" ? "🏫" : "👤";
  let v290 = "Unknown";
  if (v284.target_type === "school") {
    v290 = "Whole School";
  } else if (v284.target_type === "class") {
    v290 = v284.target_value || v284.recipient_id || "Class";
  } else {
    v290 = state.students.find(v293 => v293.id === (v284.target_value || v284.recipient_id))?.name || v284.recipient_id || "Student";
  }
  const v291 = v284.sender_name || (v288 ? "You" : "System");
  openModal("\n        <div class=\"message-detail-modal\" style=\"padding: 0.25rem;\">\n            <div style=\"display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:0.75rem; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;\">\n                <h2 style=\"font-size:1.15rem; font-weight:800; margin:0; color:var(--text-main);\">Message Detail</h2>\n                \n                <!-- Dynamic Font Zoom Controls -->\n                <div class=\"zoom-controls\" style=\"display:flex; gap:0.35rem; align-items:center; background:#f1f5f9; padding:0.25rem 0.5rem; border-radius:20px; box-shadow:inset 0 1px 2px rgba(0,0,0,0.05);\">\n                    <span style=\"font-size:0.7rem; font-weight:700; color:var(--text-muted); margin-right:4px;\">Zoom:</span>\n                    <button class=\"btn btn-ghost\" onclick=\"window.zoomMessageBody(-15)\" style=\"width:26px; height:26px; padding:0; border-radius:50%; background:white; font-weight:800; font-size:0.85rem; min-height:0; display:flex; align-items:center; justify-content:center; border:1px solid #e2e8f0; color:var(--text-main);\" title=\"Zoom Out\">-</button>\n                    <span id=\"zoom-level-text\" style=\"font-size:0.75rem; font-weight:700; color:var(--primary); min-width:36px; text-align:center;\">100%</span>\n                    <button class=\"btn btn-ghost\" onclick=\"window.zoomMessageBody(15)\" style=\"width:26px; height:26px; padding:0; border-radius:50%; background:white; font-weight:800; font-size:0.85rem; min-height:0; display:flex; align-items:center; justify-content:center; border:1px solid #e2e8f0; color:var(--text-main);\" title=\"Zoom In\">+</button>\n                    <button class=\"btn btn-ghost\" onclick=\"window.resetMessageZoom()\" style=\"font-size:0.65rem; font-weight:700; padding:0 0.5rem; height:26px; border-radius:13px; background:white; border:1px solid #e2e8f0; color:var(--text-muted); min-height:0; display:flex; align-items:center; justify-content:center; margin-left:4px;\" title=\"Reset font size\">Reset</button>\n                </div>\n            </div>\n            \n            <div style=\"background:#f8fafc; padding:0.75rem; border-radius:12px; margin-bottom:1rem; border:1px solid #e2e8f0;\">\n                <div style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;\">\n                    <div>\n                        <div style=\"font-size:0.75rem; font-weight:700; color:var(--text-muted); text-transform:uppercase;\">From: " + escapeHtml(v291) + "</div>\n                        <div style=\"font-size:0.75rem; font-weight:700; color:var(--primary); text-transform:uppercase; margin-top:0.15rem;\">" + v289 + " To: " + escapeHtml(v290) + "</div>\n                    </div>\n                    <div style=\"font-size:0.7rem; color:var(--text-muted); font-weight:500;\">" + v287 + "</div>\n                </div>\n            </div>\n            \n            <h3 style=\"font-size:1.1rem; font-weight:800; margin-bottom:0.75rem; color:var(--text-main); line-height:1.4;\">" + escapeHtml(v284.subject) + "</h3>\n            \n            <div id=\"msg-detail-body\" style=\"font-size:0.95rem; color:var(--text-main); white-space:pre-wrap; word-break:break-word; line-height:1.6; padding:0.75rem; border:1px solid #e2e8f0; border-radius:8px; background:white; transition: font-size 0.1s ease-out; box-shadow:inset 0 1px 2px rgba(0,0,0,0.02);\">" + escapeHtml(v284.body) + "</div>\n        </div>\n    ");
  window.currentMsgZoom = 100;
  window.zoomMessageBody = function (v294) {
    const v295 = document.getElementById("msg-detail-body");
    const v296 = document.getElementById("zoom-level-text");
    if (!v295) {
      return;
    }
    window.currentMsgZoom = Math.min(220, Math.max(70, window.currentMsgZoom + v294));
    v295.style.fontSize = window.currentMsgZoom / 100 * 0.95 + "rem";
    if (v296) {
      v296.innerText = window.currentMsgZoom + "%";
    }
  };
  window.resetMessageZoom = function () {
    const v297 = document.getElementById("msg-detail-body");
    const v298 = document.getElementById("zoom-level-text");
    if (!v297) {
      return;
    }
    window.currentMsgZoom = 100;
    v297.style.fontSize = "0.95rem";
    if (v298) {
      v298.innerText = "100%";
    }
  };
};
window.openHwStatus = function (v299, v300) {
  const v301 = state.homework[v299].find(v304 => v304.id === v300 || String(v304.id) === String(v300));
  if (!v301) {
    toast("Homework not found");
    return;
  }
  let v302 = v301.class || "All";
  if (v302 === "All" && state.selectedHwClass && state.selectedHwClass !== "All") {
    v302 = state.selectedHwClass;
  }
  let v303 = state.students;
  if (v302 !== "All") {
    v303 = v303.filter(v305 => String(v305.class || "").trim().toLowerCase() === String(v302 || "").trim().toLowerCase());
  }
  if (!state.hwStatus) {
    state.hwStatus = {};
  }
  if (!state.hwStatus[v300]) {
    state.hwStatus[v300] = {};
  }
  (async () => {
    await loadHwStatusForHw(v300);
    const v306 = state.hwStatus[v300] || {};
    let v307 = 0;
    let v308 = 0;
    let v309 = 0;
    Object.values(v306).forEach(v310 => {
      if (v310 === "Done") {
        v307++;
      } else if (v310 === "Not Done") {
        v308++;
      } else if (v310 === "Incomplete") {
        v309++;
      }
    });
    openModal("\n      <div class=\"modal-handle\"></div>\n      <p class=\"modal-title\">Track: " + escapeHtml(v301.subject) + " (" + escapeHtml(v302) + ")</p>\n      \n      <div style=\"display:flex;justify-content:space-between;background:var(--background);padding:0.6rem;border-radius:10px;margin-bottom:1rem;font-size:0.75rem;font-weight:700;\">\n        <span style=\"color:#10b981\">Done: " + v307 + "</span>\n        <span style=\"color:#ef4444\">Missed: " + v308 + "</span>\n        <span style=\"color:#f59e0b\">Partial: " + v309 + "</span>\n        <span style=\"color:#0ea5e9\">Absent: " + Object.values(v306).filter(v311 => v311 === "Absent").length + "</span>\n      </div>\n\n      <div class=\"att-card\" style=\"max-height:50vh;overflow-y:auto;margin-bottom:1rem;\">\n        " + (v303.length === 0 ? "<p style=\"text-align:center;padding:2rem;color:var(--text-muted);\">No students found for class: <strong>" + escapeHtml(v302) + "</strong></p>" : v303.map(v312 => {
      const v313 = state.hwStatus[v300][v312.id] || "";
      return "<div class=\"att-row\" data-sid=\"" + v312.id + "\" style=\"flex-wrap:wrap;gap:0.4rem;\">\n                <div style=\"flex:1;min-width:80px;\"><div class=\"att-name\">" + escapeHtml(v312.name) + "</div><div class=\"att-roll\">Roll: " + escapeHtml(v312.roll) + "</div></div>\n                <div style=\"display:flex;gap:0.3rem;flex-shrink:0;\">\n                  <button class=\"toggle-btn p-btn " + (v313 === "Done" ? "active" : "") + "\" data-status=\"Done\" onclick=\"setHwStatus('" + v300 + "','" + v312.id + "','Done',this)\" style=\"font-size:0.6rem;padding:0.25rem 0.4rem;width:auto;min-width:36px;\">✓</button>\n                  <button class=\"toggle-btn a-btn " + (v313 === "Not Done" ? "active" : "") + "\" data-status=\"Not Done\" onclick=\"setHwStatus('" + v300 + "','" + v312.id + "','Not Done',this)\" style=\"font-size:0.6rem;padding:0.25rem 0.4rem;width:auto;min-width:36px;\">✗</button>\n                  <button class=\"toggle-btn l-btn " + (v313 === "Incomplete" ? "active" : "") + "\" data-status=\"Incomplete\" onclick=\"setHwStatus('" + v300 + "','" + v312.id + "','Incomplete',this)\" style=\"font-size:0.6rem;padding:0.25rem 0.4rem;width:auto;min-width:36px;\">½</button>\n                  <button class=\"toggle-btn abs-btn " + (v313 === "Absent" ? "active" : "") + "\" data-status=\"Absent\" style=\"font-size:0.6rem;padding:0.25rem 0.4rem;width:auto;min-width:36px;background:" + (v313 === "Absent" ? "#0ea5e9" : "#f1f5f9") + ";color:" + (v313 === "Absent" ? "white" : "#64748b") + "\" onclick=\"setHwStatus('" + v300 + "','" + v312.id + "','Absent',this)\">A</button>\n                </div>\n              </div>";
    }).join("")) + "\n      </div>\n      <div style=\"display:flex;gap:0.5rem;\">\n        <button class=\"btn btn-ghost btn-block\" onclick=\"window.exportHwStatus('" + v300 + "','" + escapeHtml(v301.subject) + "','" + escapeHtml(v302) + "')\">\n          <i data-lucide=\"download\" style=\"width:15px;height:15px;\"></i> Export\n        </button>\n        <button class=\"btn btn-primary btn-block\" onclick=\"closeModal()\"><i data-lucide=\"check-circle\"></i> Done</button>\n      </div>\n    ");
  })();
};
window.setHwStatus = function (v314, v315, v316, v317) {
  if (!state.hwStatus) {
    state.hwStatus = {};
  }
  if (!state.hwStatus[v314]) {
    state.hwStatus[v314] = {};
  }
  const v318 = state.hwStatus[v314][v315];
  const v319 = v318 === v316 ? null : v316;
  state.hwStatus[v314][v315] = v319;
  const v320 = v317.closest(".att-row");
  if (v320) {
    v320.querySelectorAll(".toggle-btn").forEach(v330 => {
      const v331 = v330.dataset.status;
      const v332 = v331 === v319;
      v330.classList.toggle("active", v332);
      if (v331 === "Absent") {
        v330.style.background = v332 ? "#0ea5e9" : "#f1f5f9";
        v330.style.color = v332 ? "white" : "#64748b";
      }
    });
  }
  const v321 = state.hwStatus[v314];
  let v322 = 0;
  let v323 = 0;
  let v324 = 0;
  let v325 = 0;
  Object.values(v321).forEach(v333 => {
    if (v333 === "Done") {
      v322++;
    } else if (v333 === "Not Done") {
      v323++;
    } else if (v333 === "Incomplete") {
      v324++;
    } else if (v333 === "Absent") {
      v325++;
    }
  });
  const v326 = document.getElementById("track-done-count");
  const v327 = document.getElementById("track-missed-count");
  const v328 = document.getElementById("track-partial-count");
  const v329 = document.getElementById("track-absent-count");
  if (v326) {
    v326.innerText = v322;
  }
  if (v327) {
    v327.innerText = v323;
  }
  if (v328) {
    v328.innerText = v324;
  }
  if (v329) {
    v329.innerText = v325;
  }
  (async () => {
    try {
      if (!v319) {
        const { error: delErr } = await v1.from("hw_status").delete().match({
          hw_id: v314,
          student_id: v315
        });
        if (delErr) throw delErr;
      } else {
        const { error: upErr } = await v1.from("hw_status").upsert({
          hw_id: v314,
          student_id: v315,
          status: v319
        }, {
          onConflict: "hw_id, student_id"
        });
        if (upErr) throw upErr;
      }
      const v334 = (state.students || []).find(v336 => String(v336.id) === String(v315));
      const v335 = v334 ? v334.name : "Student (" + v315 + ")";
      logActivity("Track Homework", v335 + ": " + (v319 || "None"));
    } catch (v337) {
      console.error("setHwStatus error", v337);
      toast("Failed to save status");
      // M8: Revert optimistic UI state on DB failure
      state.hwStatus[v314][v315] = v318;
      const v320revert = v317.closest(".att-row");
      if (v320revert) {
        v320revert.querySelectorAll(".toggle-btn").forEach(btn => {
          const s = btn.dataset.status;
          const active = s === v318;
          btn.classList.toggle("active", active);
          if (s === "Absent") {
            btn.style.background = active ? "#0ea5e9" : "#f1f5f9";
            btn.style.color = active ? "white" : "#64748b";
          }
        });
      }
    }
  })();
};

window.exportHwStatus = function (v338, v339, v340) {
  const v341 = (state.hwStatus || {})[v338] || {};
  let v342 = state.students;
  if (v340 && v340 !== "All") {
    v342 = v342.filter(v344 => String(v344.class || "").trim().toLowerCase() === v340.trim().toLowerCase());
  }
  const v343 = v342.map(v345 => ({
    Name: v345.name,
    Roll: v345.roll,
    Class: v345.class,
    Status: v341[v345.id] || "Not Recorded"
  }));
  if (!v343.length) {
    toast("No students to export");
    return;
  }
  try {
    const v346 = XLSX.utils.json_to_sheet(v343);
    const v347 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(v347, v346, "HW Status");
    const v348 = "HW_" + v339.replace(/\s+/g, "_") + "_" + v340.replace(/\s+/g, "_") + "_" + getToday() + ".xlsx";
    const v349 = XLSX.write(v347, {
      bookType: "xlsx",
      type: "binary"
    });
    const v350 = new ArrayBuffer(v349.length);
    const v351 = new Uint8Array(v350);
    for (let v355 = 0; v355 < v349.length; v355++) {
      v351[v355] = v349.charCodeAt(v355) & 255;
    }
    const v352 = new Blob([v350], {
      type: "application/octet-stream"
    });
    const v353 = URL.createObjectURL(v352);
    const v354 = document.createElement("a");
    v354.href = v353;
    v354.download = v348;
    document.body.appendChild(v354);
    v354.click();
    setTimeout(() => {
      document.body.removeChild(v354);
      URL.revokeObjectURL(v353);
    }, 200);
    toast("Saved as \"" + v348 + "\" — check your Downloads folder");
  } catch (v356) {
    console.error("exportHwStatus error", v356);
    toast("Export failed: " + v356.message);
  }
};
const _marksWriteQueue = new Map();
window.updateMarks = function (v357, v358, v359) {
  const v360 = state.selectedTerm;
  if (!state.marks[v360]) {
    state.marks[v360] = {};
  }
  if (!state.marks[v360][v357]) {
    state.marks[v360][v357] = {};
  }
  const previousValue = state.marks[v360][v357][v358];
  const v361 = state.selectedTerm && state.selectedTerm.toLowerCase().includes("mid");
  const studentForMarks = (state.students || []).find(s => String(s.id) === String(v357));
  const fmObj = window.getSubjectFullMarks ? (v361 ? window.getMidTermSubjectFullMarks(v358, studentForMarks?.class) : window.getSubjectFullMarks(v358, studentForMarks?.class)) : { thFull: v361 ? 50 : 100, prFull: 0 };
  const v362 = (typeof fmObj === 'object' ? (fmObj.thFull || fmObj.prFull || 0) : parseFloat(fmObj)) || (v361 ? 50 : 100);
  // Round to integer for marks.theory_marks / marks.value INTEGER columns
  const parsedInput = parseFloat(v359);
  const v363 = Math.round(Math.max(0, Math.min(v362, isNaN(parsedInput) ? 0 : parsedInput)));
  const cloudSub = window.getCloudSubjectName ? window.getCloudSubjectName(v358) : v358;
  const subObj = (state.subjectsDb || []).find(s => s.name === v358);
  const subId = subObj ? subObj.id : v358;

  const resolveExistingPractical = async () => {
    let pr = state.practicalMarks?.[v360]?.[v357]?.[v358]?.total_practical_score
          ?? state.practicalMarks?.[v360]?.[v357]?.[cloudSub]?.total_practical_score
          ?? state.practicalMarks?.[v360]?.[v357]?.[subId]?.total_practical_score;
    if (pr === undefined || pr === null) {
      try {
        const { data: dbRow } = await v1.from("marks").select("practical_marks").eq("term", v360).eq("student_id", String(v357)).eq("subject", cloudSub).maybeSingle();
        if (dbRow && dbRow.practical_marks != null) pr = parseFloat(dbRow.practical_marks) || 0;
      } catch (_) {}
    }
    return Math.round(parseFloat(pr) || 0);
  };

  const rollbackMark = (errMsg) => {
    if (previousValue === undefined) {
      delete state.marks[v360][v357][v358];
    } else {
      state.marks[v360][v357][v358] = previousValue;
    }
    toast("Failed to save mark: " + (errMsg || "Database error"));
  };

  const queueKey = `${v360}::${v357}::${cloudSub}`;
  const prevPromise = _marksWriteQueue.get(queueKey) || Promise.resolve();

  if (v359 === "") {
    delete state.marks[v360][v357][v358];
    const nextPromise = prevPromise.then(async () => {
      try {
        const existingPractical = await resolveExistingPractical();
        if (existingPractical > 0) {
          const { error: v364 } = await v1.from("marks").upsert({
            term: v360,
            student_id: String(v357),
            subject: cloudSub,
            theory_marks: 0,
            practical_marks: existingPractical,
            value: existingPractical,
            teacher_id: window.currentUser?.id || null
          }, { onConflict: 'term,student_id,subject' });
          if (v364) {
            console.error("update marks clear theory error", v364);
            rollbackMark(v364.message);
          }
        } else {
          const { error: v364 } = await v1.from("marks").delete().match({
            term: v360,
            student_id: v357,
            subject: cloudSub
          });
          if (v364) {
            console.error("delete marks error", v364);
            rollbackMark(v364.message);
          }
        }
      } catch (err) {
        console.error("updateMarks clear exception", err);
        rollbackMark(err?.message);
      }
    });
    _marksWriteQueue.set(queueKey, nextPromise);
  } else {
    state.marks[v360][v357][v358] = v363;
    const nextPromise = prevPromise.then(async () => {
      try {
        const existingPractical = await resolveExistingPractical();
        const { error: v365 } = await v1.from("marks").upsert({
          term: v360,
          student_id: v357,
          subject: cloudSub,
          theory_marks: v363,
          practical_marks: existingPractical,
          value: Math.round(v363 + existingPractical),
          teacher_id: window.currentUser?.id || null
        }, { onConflict: 'term,student_id,subject' });
        if (v365) {
          console.error("upsert marks error", v365);
          rollbackMark(v365.message);
        } else {
          v1.from("notifications").insert({
            title: "Mark Updated: " + v358,
            body: "A new mark has been entered for " + v360 + ".",
            type: "mark",
            target_type: "individual",
            target_value: v357
          }).then(() => {}).catch(() => {});
        }
      } catch (err) {
        console.error("updateMarks save exception", err);
        rollbackMark(err?.message);
      }
    });
    _marksWriteQueue.set(queueKey, nextPromise);
  }
};
window.changeTerm = function (v366) {
  state.selectedTerm = v366;
  const myTermReqId = (window._termChangeReqId = (window._termChangeReqId || 0) + 1);
  loadMarksFromDb(v366).then(() => {
    if (window._termChangeReqId !== myTermReqId) return;
    if (state.currentView === "performance") {
      if (window.views && typeof window.views.performance === 'function') {
        const mc = document.getElementById("main-content");
        if (mc) mc.innerHTML = window.views.performance();
      }
      if (window.lucide) {
        lucide.createIcons();
      }
    }
  }).catch(console.error);
};
window.changeMarksClass = function (v367) {
  state.selectedMarksClass = v367;
  switchView("performance");
};
const getClassLevel = v368 => {
  const v369 = v368 ? v368.match(/Grade\s+(\d+)/i) : null;
  if (v369) {
    const v371 = parseInt(v369[1]);
    if (v371 >= 1 && v371 <= 3) {
      return "Primary";
    }
    if (v371 >= 4 && v371 <= 8) {
      return "Basic";
    }
    if (v371 >= 9 && v371 <= 12) {
      return "Secondary";
    }
  }
  const v370 = ["PG", "Nursery", "LKG", "UKG"];
  if (v368 && v370.includes(v368)) {
    return "Primary";
  }
  return "Basic";
};
window.getClassLevel = getClassLevel;
const getMidTermForTerm = v372 => {
  if (v372 === "First Term") {
    return "First Mid Term";
  }
  if (v372 === "Second Term") {
    return "Second Mid Term";
  }
  if (v372 === "Third Term") {
    return "Third Mid Term";
  }
  if (v372 === "Final Term") {
    return "Third Mid Term";
  }
  return v372.replace(" Term", " Mid Term");
};
const isLanguageSubject = v373 => {
  const v374 = (v373 || "").toLowerCase().trim();
  return v374.includes("english") || v374.includes("nepali");
};
const calculateTerminalWeightage = (v375, v376) => {
  if (v376 === "Basic") {
    return v375 / 50 * 10;
  }
  if (v376 === "Primary") {
    return v375 / 50 * 5;
  }
  if (v376 === "Secondary") {
    return v375 / 50 * 6;
  }
  return 0;
};
const getCdcLimits = (v377, v378) => {
  if (v377 === "Primary") {
    if (isLanguageSubject(v378)) {
      return {
        type: "primary-language",
        participation: 2,
        listening: 4,
        speaking: 4,
        reading: 4,
        writing: 4,
        integratedTask: 2,
        terminal: 5,
        total: 25
      };
    }
    return {
      type: "primary-nonlanguage",
      participation: 2,
      practicalWork: 18,
      terminal: 5,
      total: 25
    };
  }
  if (v377 === "Basic") {
    if (isLanguageSubject(v378)) {
      return {
        type: "basic-language",
        participation: 4,
        listening: 8,
        speaking: 8,
        reading: 8,
        writing: 8,
        integratedTask: 4,
        terminal: 10,
        total: 50
      };
    }
    return {
      type: "basic-nonlanguage",
      participation: 4,
      practicalWork: 36,
      terminal: 10,
      total: 50
    };
  }
  return {
    type: "secondary",
    attendance: 3,
    practicalWork: 16,
    terminal: 6,
    total: 25
  };
};
window.changePracticalClass = function (v379) {
  state.selectedPracticalClass = v379;
  switchView("practicalmarks");
};
window.changePracticalTerm = function (v380) {
  state.selectedPracticalTerm = v380;
  switchView("practicalmarks");
};
async function loadPracticalMarksFromDb(targetTerm) {
  try {
    const termStr = targetTerm || state.selectedPracticalTerm || "First Term";
    const termLower = termStr.toLowerCase().trim();

    // Fetch subjects directly from DB to guarantee integer ID → name mapping
    let allSubDb = state.subjectsDb || window.subjectsDb || [];
    try {
      const { data: sData } = await v1.from("subjects").select("id, name");
      if (sData && sData.length) {
        allSubDb = sData;
        state.subjectsDb = sData;
        window.subjectsDb = sData;
      }
    } catch(eSub) {}

    // 1. Fetch from student_practical_marks
    let pRows = [];
    try {
      const { data } = await v1.from("student_practical_marks").select("student_id, subject_id, criteria_breakdown, total_practical_score, term_id").order("updated_at", { ascending: true });
      pRows = data || [];
    } catch(e1) {
      console.warn("student_practical_marks fetch error:", e1);
    }

    pRows = pRows.filter(r => {
      const t = String(r.term_id || "").toLowerCase().trim();
      return !t || t === termLower || t.includes(termLower) || termLower.includes(t);
    });

    // 2. Fetch from marks table
    let mRows = [];
    try {
      const fetchRes = await window.fetchAllPaginated((s, e) => v1.from("marks").select("student_id, subject, practical_marks, term").not("practical_marks", "is", null).range(s, e));
      mRows = Array.isArray(fetchRes) ? fetchRes : (fetchRes?.data || []);
    } catch(e2) {
      console.warn("marks fetch error:", e2);
    }

    mRows = (mRows || []).filter(r => {
      const t = String(r.term || "").toLowerCase().trim();
      return t === termLower || t.includes(termLower) || termLower.includes(t);
    });

    if (!state.practicalMarks) state.practicalMarks = {};
    if (!state.practicalMarks[termStr]) state.practicalMarks[termStr] = {};

    const storeMark = (sid, rawSub, score, breakdown = {}, isRubric = false) => {
      if (!sid && sid !== 0) return;
      
      const rawSubStr = String(rawSub).trim();
      const rawSubLower = rawSubStr.toLowerCase();

      const subObj = allSubDb.find(s => 
        String(s.id) === rawSubStr || 
        String(s.name).trim().toLowerCase() === rawSubLower || 
        (window.normalizeSubjectName ? window.normalizeSubjectName(s.name) === window.normalizeSubjectName(rawSubStr) : false)
      );

      const subName = subObj ? subObj.name : rawSubStr;
      const normSub = window.normalizeSubjectName ? window.normalizeSubjectName(subName) : subName;

      const localSt = (state.students || []).find(s => String(s.id) === String(sid) || String(s.roll) === String(sid));
      const sidVariants = Array.from(new Set([String(sid), Number(sid), localSt ? String(localSt.id) : null])).filter(v => v !== null && v !== undefined && !(typeof v === 'number' && isNaN(v)));

      sidVariants.forEach(sKey => {
        if (!state.practicalMarks[termStr][sKey]) state.practicalMarks[termStr][sKey] = {};
        const scoreVal = parseFloat(score) || 0;
        
        // If rubric assessment exists, prioritize rubric score over generic marks table score
        const existing = state.practicalMarks[termStr][sKey][normSub];
        if (existing && existing.isRubric && !isRubric) {
          return; // Do not overwrite rubric mark with generic marks row
        }

        const entry = { breakdown: breakdown || {}, total_practical_score: scoreVal, isRubric };
        state.practicalMarks[termStr][sKey][normSub] = entry;
        state.practicalMarks[termStr][sKey][subName] = entry;
        state.practicalMarks[termStr][sKey][rawSubStr] = entry;
      });
    };

    // Process generic marks table practicals first
    (mRows || []).forEach(row => {
      storeMark(row.student_id, row.subject, row.practical_marks, {}, false);
    });

    // Process student_practical_marks second (overwrites with teacher rubric evaluation)
    (pRows || []).forEach(row => {
      storeMark(row.student_id, row.subject_id, row.total_practical_score, row.criteria_breakdown || row.breakdown || {}, true);
    });

  } catch (err) {
    console.error("loadPracticalMarksFromDb error", err);
  }
}
window.legacyOpenEvaluateModal = async function (v389, v390) {
  const v391 = (state.students || []).find(v406 => String(v406.id) === String(v389));
  if (!v391) {
    return;
  }
  const v392 = state.selectedPracticalTerm || "First Term";
  const v393 = getClassLevel(v391.class);
  const v394 = getCdcLimits(v393, v390);
  if (!state.subjectsDb || !state.subjectsDb.length) {
    await loadSubjectsFromDb();
  }
  const rawSubName = String(v390 || "").trim();
  const normSubName = window.normalizeSubjectName ? window.normalizeSubjectName(rawSubName) : rawSubName;
  const cloudSubName = window.getCloudSubjectName ? window.getCloudSubjectName(rawSubName) : normSubName;

  let v395 = (state.subjectsDb || window.subjectsDb || []).find(v407 => {
    if (!v407) return false;
    if (v407.name === rawSubName || String(v407.id) === String(rawSubName)) return true;
    const dbNorm = window.normalizeSubjectName ? window.normalizeSubjectName(v407.name) : v407.name;
    if (dbNorm.toLowerCase().trim() === normSubName.toLowerCase().trim()) return true;
    if (dbNorm.toLowerCase().trim() === cloudSubName.toLowerCase().trim()) return true;
    if (String(v407.name || "").toLowerCase().trim() === rawSubName.toLowerCase().trim()) return true;
    return false;
  });
  if (!v395) {
    v395 = { id: rawSubName, name: rawSubName };
  }
  openModal("\n    <div class=\"modal-handle\"></div>\n    <p class=\"modal-title\">Loading Evaluation Details...</p>\n    <div style=\"padding:2rem;text-align:center\"><div class=\"spinner\" style=\"margin:0 auto\"></div></div>\n  ");
  const v396 = getMidTermForTerm(v392);
  let v397 = 0;
  try {
    let v408 = null;
    const res1 = await v1.from("marks").select("value, theory_marks").eq("student_id", String(v389)).eq("subject", rawSubName).eq("term", v396).maybeSingle();
    if (res1 && res1.data) {
      v408 = res1.data;
    } else if (cloudSubName !== rawSubName) {
      const res2 = await v1.from("marks").select("value, theory_marks").eq("student_id", String(v389)).eq("subject", cloudSubName).eq("term", v396).maybeSingle();
      if (res2 && res2.data) v408 = res2.data;
    }
    if (v408 && v408.value !== undefined && v408.value !== null) {
      v397 = parseFloat(v408.value) || 0;
    } else if (v408 && v408.theory_marks !== undefined && v408.theory_marks !== null) {
      v397 = parseFloat(v408.theory_marks) || 0;
    } else {
      v397 = state.marks?.[v396]?.[v389]?.[rawSubName] || state.marks?.[v396]?.[v389]?.[cloudSubName] || 0;
    }
  } catch (v409) {
    console.warn("Failed to fetch mid-term theory score", v409);
    v397 = state.marks?.[v396]?.[v389]?.[rawSubName] || state.marks?.[v396]?.[v389]?.[cloudSubName] || 0;
  }
  const v398 = (state.practicalMarks && state.practicalMarks[v392] && (state.practicalMarks[v392][v389] || state.practicalMarks[v392][String(v389)])) || {};
  const v399 = v398[rawSubName] || v398[normSubName] || v398[cloudSubName] || {};
  const v400 = v399.breakdown || {};
  const v401 = (v410, v411 = 0) => v400[v410] !== undefined ? v400[v410] : v411;
  const v402 = (v412, v413, v414, v415, v416, v417 = "") => "<div class=\"form-group\" style=\"margin-bottom:0.65rem\">\n      <label class=\"form-label\" style=\"font-size:0.73rem;font-weight:700\">" + v414 + "</label>\n      <input type=\"number\" class=\"form-input\" id=\"" + v412 + "\" min=\"0\" max=\"" + v413 + "\" value=\"" + v416 + "\" oninput=\"window.updateEvalTotal('" + v393 + "','" + v394.type + "')\" style=\"padding:0.45rem 0.75rem\" placeholder=\"" + (v417 || "0 - " + v413) + "\">\n    </div>";
  let v403 = "";
  let v404 = 0;
  let v405 = "";
  if (v394.type === "basic-language" || v394.type === "primary-language") {
    const v418 = v394.type === "primary-language";
    const v419 = v418 ? 2 : 4;
    const v420 = v418 ? 4 : 8;
    const v421 = v418 ? 2 : 4;
    const v422 = v401("participation");
    const v423 = v401("listening");
    const v424 = v401("speaking");
    const v425 = v401("reading");
    const v426 = v401("writing");
    const v427 = v401("integrated_task");
    const v428 = calculateTerminalWeightage(v397, v393);
    v404 = v422 + v423 + v424 + v425 + v426 + v427 + v428;
    v403 = "\n      " + v402("eval-participation", v419, "Participation — Attendance & Active Learning (Max " + v419 + ")", "", v422) + "\n      <div style=\"background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:0.75rem;margin-bottom:0.65rem\">\n        <p style=\"font-size:0.72rem;font-weight:800;color:#16a34a;margin:0 0 0.5rem\">Language Skills Assessment — " + (v418 ? 18 : 36) + " Marks Total</p>\n        " + v402("eval-listening", v420, "Listening — Dictation, audio comprehension, listen & act tasks (Max " + v420 + ")", "", v423) + "\n        " + v402("eval-speaking", v420, "Speaking — Roleplay, project presentations, speaking fluency (Max " + v420 + ")", "", v424) + "\n        " + v402("eval-reading", v420, "Reading — Reading aloud, vocabulary checks, comprehension (Max " + v420 + ")", "", v425) + "\n        " + v402("eval-writing", v420, "Writing — Guided writing, spelling, sentence construction (Max " + v420 + ")", "", v426) + "\n        " + v402("eval-integrated-task", v421, "Integrated Task — Combined language skills test (Max " + v421 + ")", "", v427) + "\n      </div>\n      <div class=\"form-group\" style=\"margin-bottom:0.65rem\">\n        <label class=\"form-label\" style=\"font-size:0.73rem;font-weight:700\">Mid-Term Theory Score (0-50) <span style=\"font-weight:400;color:var(--text-muted)\">→ auto-converts to " + v394.terminal + " terminal marks</span></label>\n        <input type=\"number\" class=\"form-input\" id=\"eval-mid-term-theory\" min=\"0\" max=\"50\" value=\"" + v397 + "\" oninput=\"window.updateEvalTotal('" + v393 + "','" + v394.type + "')\" style=\"padding:0.45rem 0.75rem\" placeholder=\"Enter mid-term marks (0-50)\">\n      </div>";
    v405 = "<div style=\"display:flex;justify-content:space-between;font-size:0.75rem;color:var(--text-muted);margin-bottom:0.35rem;font-weight:600\">\n        <span>Terminal Exam Weightage (auto):</span><span><span id=\"eval-terminal-weightage-val\" style=\"color:var(--text-main);font-weight:700\">" + v428.toFixed(2) + "</span> / " + v394.terminal + "</span></div>";
  } else if (v394.type === "basic-nonlanguage" || v394.type === "primary-nonlanguage") {
    const v429 = v394.type === "primary-nonlanguage";
    const v430 = v429 ? 2 : 4;
    const v431 = v429 ? 18 : 36;
    const v432 = v401("participation");
    const v433 = v401("practical_work");
    const v434 = calculateTerminalWeightage(v397, v393);
    v404 = v432 + v433 + v434;
    v403 = "\n      " + v402("eval-participation", v430, "Participation — Attendance & Active Learning (Max " + v430 + ")", "", v432) + "\n      <div class=\"form-group\" style=\"margin-bottom:0.65rem\">\n        <label class=\"form-label\" style=\"font-size:0.73rem;font-weight:700\">Practical Work — Models, Experiments, Field, Portfolio & Presentation (Max " + v431 + ")</label>\n        <input type=\"number\" class=\"form-input\" id=\"eval-practical-work\" min=\"0\" max=\"" + v431 + "\" value=\"" + v433 + "\" oninput=\"window.updateEvalTotal('" + v393 + "','" + v394.type + "')\" style=\"padding:0.45rem 0.75rem\" placeholder=\"0 - " + v431 + " (continuous assessment)\">\n      </div>\n      <div class=\"form-group\" style=\"margin-bottom:0.65rem\">\n        <label class=\"form-label\" style=\"font-size:0.73rem;font-weight:700\">Mid-Term Theory Score (0-50) <span style=\"font-weight:400;color:var(--text-muted)\">→ auto-converts to " + v394.terminal + " terminal marks</span></label>\n        <input type=\"number\" class=\"form-input\" id=\"eval-mid-term-theory\" min=\"0\" max=\"50\" value=\"" + v397 + "\" oninput=\"window.updateEvalTotal('" + v393 + "','" + v394.type + "')\" style=\"padding:0.45rem 0.75rem\" placeholder=\"Enter mid-term marks (0-50)\">\n      </div>";
    v405 = "<div style=\"display:flex;justify-content:space-between;font-size:0.75rem;color:var(--text-muted);margin-bottom:0.35rem;font-weight:600\">\n        <span>Terminal Exam Weightage (auto):</span><span><span id=\"eval-terminal-weightage-val\" style=\"color:var(--text-main);font-weight:700\">" + v434.toFixed(2) + "</span> / " + v394.terminal + "</span></div>";
  } else {
    const v435 = v401("attendance");
    const v436 = v401("practical_work");
    const v437 = calculateTerminalWeightage(v397, v393);
    v404 = v435 + v436 + v437;
    v403 = "\n      " + v402("eval-attendance", 3, "Attendance & Classroom Behavior (Max 3)", "", v435) + "\n      <div class=\"form-group\" style=\"margin-bottom:0.65rem\">\n        <label class=\"form-label\" style=\"font-size:0.73rem;font-weight:700\">Practical Work — Formal experiments, field reports, viva voce (Max 16)</label>\n        <input type=\"number\" class=\"form-input\" id=\"eval-practical-work\" min=\"0\" max=\"16\" value=\"" + v436 + "\" oninput=\"window.updateEvalTotal('" + v393 + "','" + v394.type + "')\" style=\"padding:0.45rem 0.75rem\" placeholder=\"0 - 16\">\n      </div>\n      <div class=\"form-group\" style=\"margin-bottom:0.65rem\">\n        <label class=\"form-label\" style=\"font-size:0.73rem;font-weight:700\">Mid-Term Theory Score (0-50) <span style=\"font-weight:400;color:var(--text-muted)\">→ auto-converts to " + v394.terminal + " terminal marks</span></label>\n        <input type=\"number\" class=\"form-input\" id=\"eval-mid-term-theory\" min=\"0\" max=\"50\" value=\"" + v397 + "\" oninput=\"window.updateEvalTotal('" + v393 + "','" + v394.type + "')\" style=\"padding:0.45rem 0.75rem\" placeholder=\"Enter mid-term marks (0-50)\">\n      </div>";
    v405 = "<div style=\"display:flex;justify-content:space-between;font-size:0.75rem;color:var(--text-muted);margin-bottom:0.35rem;font-weight:600\">\n        <span>Terminal Exam Weightage (auto):</span><span><span id=\"eval-terminal-weightage-val\" style=\"color:var(--text-main);font-weight:700\">" + v437.toFixed(2) + "</span> / " + v394.terminal + "</span></div>";
  }
  openModal("\n    <div class=\"modal-handle\"></div>\n    <p class=\"modal-title\" style=\"margin-bottom:0.25rem\">Evaluate Practical Marks</p>\n    <p style=\"font-size:0.78rem;color:var(--text-muted);margin-bottom:0.5rem;line-height:1.4\">\n      <strong style=\"color:var(--text-main)\">" + escapeHtml(v391.name) + "</strong> (Roll: " + escapeHtml(v391.roll) + ") &nbsp;&bull;&nbsp;\n      <strong style=\"color:var(--text-main)\">" + escapeHtml(v390) + "</strong> &nbsp;&bull;&nbsp; " + escapeHtml(v391.class) + "\n    </p>\n    <div style=\"background:var(--primary-light,#eef2ff);border-radius:10px;padding:0.45rem 0.85rem;margin-bottom:0.85rem;font-size:0.72rem;color:var(--primary);font-weight:700;display:flex;justify-content:space-between\">\n      <span>CDC System: " + (v393 === "Primary" ? "Grade 1-3" : v393 === "Basic" ? "Grade 4-8" : "Grade 9-12") + " " + (v394.type === "basic-language" || v394.type === "primary-language" ? "(Language)" : v394.type === "basic-nonlanguage" || v394.type === "primary-nonlanguage" ? "(Non-Language)" : "") + "</span>\n      <span>Max: " + v394.total + " marks</span>\n    </div>\n\n    " + v403 + "\n\n    <div style=\"background:#f8fafc;padding:0.75rem 1rem;border-radius:12px;border:1px solid #e2e8f0;margin-bottom:1.25rem\">\n      " + v405 + "\n      <div style=\"display:flex;justify-content:space-between;font-size:0.88rem;font-weight:800;color:var(--primary)\">\n        <span>Total Practical Score:</span>\n        <span><span id=\"eval-total-val\" style=\"font-size:1rem\">" + v404.toFixed(2) + "</span> / " + v394.total + "</span>\n      </div>\n    </div>\n\n    <button class=\"btn btn-primary btn-block\" onclick=\"window.saveEvaluation('" + v389 + "','" + escapeHtml(v390) + "','" + v395.id + "','" + v393 + "','" + v394.type + "')\">\n      <i data-lucide=\"check-circle\" style=\"width:16px;height:16px;margin-right:0.25rem\"></i> Save Evaluation\n    </button>\n  ");
  if (window.lucide) {
    lucide.createIcons();
  }
};

window.openEvaluateModal = async function (v389, v390) {
  const student = (state.students || []).find(s => String(s.id) === String(v389));
  const clsStr = String(student?.class || '').toLowerCase();
  const isCDCLevel = clsStr.includes("6") || clsStr.includes("7") || clsStr.includes("8") || clsStr.includes("9") || clsStr.includes("10");

  if (typeof window.openCDCSubjectCASEvaluator === 'function' && isCDCLevel) {
    return window.openCDCSubjectCASEvaluator(v389, v390);
  }
  return window.legacyOpenEvaluateModal(v389, v390);
};
window.updateEvalTotal = function (v438, v439) {
  let v440 = 0;
  const v441 = (v444, v445) => Math.max(0, Math.min(v445, parseFloat(v444) || 0));
  const v442 = v446 => {
    const v447 = document.getElementById(v446);
    if (v447) {
      return parseFloat(v447.value) || 0;
    } else {
      return 0;
    }
  };
  if (v439 === "basic-language" || v439 === "primary-language") {
    const v448 = v439 === "primary-language";
    const v449 = v448 ? 2 : 4;
    const v450 = v448 ? 4 : 8;
    const v451 = v448 ? 2 : 4;
    const v452 = v441(v442("eval-participation"), v449);
    const v453 = v441(v442("eval-listening"), v450);
    const v454 = v441(v442("eval-speaking"), v450);
    const v455 = v441(v442("eval-reading"), v450);
    const v456 = v441(v442("eval-writing"), v450);
    const v457 = v441(v442("eval-integrated-task"), v451);
    const v458 = v441(v442("eval-mid-term-theory"), 50);
    const v459 = calculateTerminalWeightage(v458, v438);
    v440 = v452 + v453 + v454 + v455 + v456 + v457 + v459;
    const v460 = document.getElementById("eval-terminal-weightage-val");
    if (v460) {
      v460.innerText = v459.toFixed(2);
    }
  } else if (v439 === "basic-nonlanguage" || v439 === "primary-nonlanguage") {
    const v461 = v439 === "primary-nonlanguage";
    const v462 = v461 ? 2 : 4;
    const v463 = v461 ? 18 : 36;
    const v464 = v441(v442("eval-participation"), v462);
    const v465 = v441(v442("eval-practical-work"), v463);
    const v466 = v441(v442("eval-mid-term-theory"), 50);
    const v467 = calculateTerminalWeightage(v466, v438);
    v440 = v464 + v465 + v467;
    const v468 = document.getElementById("eval-terminal-weightage-val");
    if (v468) {
      v468.innerText = v467.toFixed(2);
    }
  } else {
    const v469 = v441(v442("eval-attendance"), 3);
    const v470 = v441(v442("eval-practical-work"), 16);
    const v471 = v441(v442("eval-mid-term-theory"), 50);
    const v472 = calculateTerminalWeightage(v471, v438);
    v440 = v469 + v470 + v472;
    const v473 = document.getElementById("eval-terminal-weightage-val");
    if (v473) {
      v473.innerText = v472.toFixed(2);
    }
  }
  const v443 = document.getElementById("eval-total-val");
  if (v443) {
    v443.innerText = Math.round(v440).toString();
  }
};
window.saveEvaluation = async function (v474, v475, v476, v477, v478) {
  const v479 = (v486, v487) => Math.max(0, Math.min(v487, parseFloat(v486) || 0));
  const v480 = v488 => {
    const v489 = document.getElementById(v488);
    if (v489) {
      return parseFloat(v489.value) || 0;
    } else {
      return 0;
    }
  };
  let v481 = 0;
  let v482 = {};
  if (v478 === "basic-language" || v478 === "primary-language") {
    const v490 = v478 === "primary-language";
    const v491 = v490 ? 2 : 4;
    const v492 = v490 ? 4 : 8;
    const v493 = v490 ? 2 : 4;
    const v494 = v479(v480("eval-participation"), v491);
    const v495 = v479(v480("eval-listening"), v492);
    const v496 = v479(v480("eval-speaking"), v492);
    const v497 = v479(v480("eval-reading"), v492);
    const v498 = v479(v480("eval-writing"), v492);
    const v499 = v479(v480("eval-integrated-task"), v493);
    const v500 = v479(v480("eval-mid-term-theory"), 50);
    const v501 = calculateTerminalWeightage(v500, v477);
    v481 = v494 + v495 + v496 + v497 + v498 + v499 + v501;
    v482 = {
      subject_type: v478,
      participation: v494,
      listening: v495,
      speaking: v496,
      reading: v497,
      writing: v498,
      integrated_task: v499,
      terminal_weightage: v501,
      mid_term_theory: v500
    };
  } else if (v478 === "basic-nonlanguage" || v478 === "primary-nonlanguage") {
    const v502 = v478 === "primary-nonlanguage";
    const v503 = v502 ? 2 : 4;
    const v504 = v502 ? 18 : 36;
    const v505 = v479(v480("eval-participation"), v503);
    const v506 = v479(v480("eval-practical-work"), v504);
    const v507 = v479(v480("eval-mid-term-theory"), 50);
    const v508 = calculateTerminalWeightage(v507, v477);
    v481 = v505 + v506 + v508;
    v482 = {
      subject_type: v478,
      participation: v505,
      practical_work: v506,
      terminal_weightage: v508,
      mid_term_theory: v507
    };
  } else {
    const v509 = v479(v480("eval-attendance"), 3);
    const v510 = v479(v480("eval-practical-work"), 16);
    const v511 = v479(v480("eval-mid-term-theory"), 50);
    const v512 = calculateTerminalWeightage(v511, v477);
    v481 = v509 + v510 + v512;
    v482 = {
      subject_type: "secondary",
      attendance: v509,
      practical_work: v510,
      terminal_weightage: v512,
      mid_term_theory: v511
    };
  }
  const v483 = state.selectedPracticalTerm || "First Term";
  const v484 = Math.round(v481);
  // TCH-PRI-03 / TCH-SEC-01: Preserve UUID subject_id / student_id without parseInt truncation
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let finalSubId = v476;
  if (!uuidRe.test(String(v476 || ""))) {
    const sObj = (state.subjectsDb || window.subjectsDb || []).find(s => {
      if (!s) return false;
      if (s.name === v476 || String(s.id) === String(v476)) return true;
      const sNorm = window.normalizeSubjectName ? window.normalizeSubjectName(s.name) : s.name;
      const vNorm = window.normalizeSubjectName ? window.normalizeSubjectName(v476) : v476;
      return sNorm.toLowerCase().trim() === vNorm.toLowerCase().trim();
    });
    if (sObj && sObj.id) finalSubId = sObj.id;
  }
  const safeStudentId = String(v474 || "").trim();

  const v485 = {
    id: generateId(),
    student_id: safeStudentId,
    subject_id: finalSubId,
    term_id: v483,
    evaluated_by: window.currentUser?.id || null,
    criteria_breakdown: v482,
    total_practical_score: v484,
    updated_at: new Date().toISOString()
  };
  try {
    const {
      data: v513
    } = await v1.from("student_practical_marks").select("id").eq("student_id", safeStudentId).eq("subject_id", finalSubId).eq("term_id", v483).maybeSingle();
    let v514 = null;
    if (v513) {
      const {
        error: v515
      } = await v1.from("student_practical_marks").update({
        criteria_breakdown: v482,
        total_practical_score: v484,
        evaluated_by: window.currentUser?.id || null,
        updated_at: v485.updated_at
      }).eq("id", v513.id);
      v514 = v515;
    } else {
      const {
        error: v516
      } = await v1.from("student_practical_marks").insert(v485);
      v514 = v516;
    }
    if (v514) {
      console.error("student_practical_marks insert/update error:", v514);
      throw v514;
    }
    
    // ALSO SYNC TO MARKS TABLE FOR ADMIN EXAM PORTAL
    const subObj = (state.subjectsDb || window.subjectsDb || []).find(s => {
      if (!s) return false;
      if (s.id === v476 || s.name === v476 || s.name === v475) return true;
      const sNorm = window.normalizeSubjectName ? window.normalizeSubjectName(s.name) : s.name;
      const vNorm = window.normalizeSubjectName ? window.normalizeSubjectName(v475) : v475;
      return sNorm.toLowerCase().trim() === vNorm.toLowerCase().trim();
    });
    const subName = subObj ? subObj.name : v475;
    const cloudSub = window.getCloudSubjectName ? window.getCloudSubjectName(subName) : (window.normalizeSubjectName ? window.normalizeSubjectName(subName) : subName);
    
    let existingTheory = state.marks?.[v483]?.[v474]?.[subName] || state.marks?.[v483]?.[v474]?.[cloudSub] || 0;
    if (existingTheory === 0) {
      try {
        const { data: dbMark } = await v1.from("marks").select("theory_marks").eq("term", v483).eq("student_id", String(v474)).eq("subject", cloudSub).maybeSingle();
        if (dbMark && dbMark.theory_marks !== undefined && dbMark.theory_marks !== null) {
          existingTheory = parseFloat(dbMark.theory_marks) || 0;
        }
      } catch(e) {}
    }
    
    try {
      await v1.from("marks").upsert({
          term: v483,
          student_id: String(v474),
          subject: cloudSub,
          theory_marks: existingTheory,
          practical_marks: v484,
          value: Math.round(existingTheory + v484),
          teacher_id: window.currentUser?.id || null
      }, { onConflict: 'term,student_id,subject' });
    } catch(e) {
      console.warn("upsert to marks error:", e);
    }

    toast("Evaluation saved successfully!");
    closeModal();

    const normSub = window.normalizeSubjectName ? window.normalizeSubjectName(v475) : v475;
    if (!state.practicalMarks) state.practicalMarks = {};
    if (!state.practicalMarks[v483]) state.practicalMarks[v483] = {};

    const sKeyStr = String(v474);
    const sKeyNum = Number(v474);

    [sKeyStr, sKeyNum].forEach(sk => {
      if (!sk && sk !== 0) return;
      if (!state.practicalMarks[v483][sk]) state.practicalMarks[v483][sk] = {};
      state.practicalMarks[v483][sk][v475] = { breakdown: v482, total_practical_score: v484 };
      state.practicalMarks[v483][sk][normSub] = { breakdown: v482, total_practical_score: v484 };
    });

    if (typeof window.loadPracticalMarksFromDb === 'function') {
      try { await window.loadPracticalMarksFromDb(v483); } catch(_) {}
    }
    if (typeof window.loadEduScoreSync === 'function') {
      try { window.loadEduScoreSync(); } catch(_) {}
    }
    if (state.currentView === "practicalmarks") {
      const v517 = document.getElementById("main-content");
      if (v517) {
        v517.innerHTML = window.views.practicalmarks();
        if (window.lucide) {
          lucide.createIcons();
        }
      }
    }
  } catch (v518) {
    console.error("saveEvaluation error", v518);
    toast("Error saving evaluation: " + (v518.message || "Unknown error"));
  }
};
window.exportEduScore = async function () {
  const v519 = state.selectedPracticalTerm || "First Term";
  const v520 = state.selectedPracticalClass;
  const v521 = (state.students || []).filter(v522 => v522.class === v520);
  if (!v521.length) {
    toast("No students in this class to export");
    return;
  }
  toast("Generating EduScore export...");
  try {
    const v523 = v521.map(v535 => v535.id);
    const {
      data: v524,
      error: v525
    } = await v1.from("student_practical_marks").select("student_id, subject_id, total_practical_score").eq("term_id", v519).in("student_id", v523);
    if (v525) {
      throw v525;
    }
    if (!state.subjectsDb || !state.subjectsDb.length) {
      await loadSubjectsFromDb();
    }
    const v526 = getTeacherAssignments();
    const v527 = v526.isAdmin ? null : v526.assignments.find(v536 => v536.className === v520);
    const v528 = v526.isAdmin ? state.subjects || [] : v527?.subjects || [];
    const v529 = window.getClassLevel ? window.getClassLevel(v520 || "") : "Basic";
    const v530 = v528.filter(v537 => {
      const v538 = v537.toLowerCase().trim();
      
      if (v529 === "Basic" || v529 === "Primary") {
        if (v538.includes("optional math") || v538.includes("opt math") || v538 === "opt. math") {
          return false;
        }
        return true;
      } else {
        if (v538.includes("local subject") || v538.includes("local curriculum") || v538 === "lc") {
          return false;
        }
        if (v538.includes("health physical") || v538.includes("health & physical") || v538 === "hpe") {
          return false;
        }
        return true;
      }
    });
    const v531 = [];
    v521.sort((v541, v542) => (parseInt(v541.roll) || 0) - (parseInt(v542.roll) || 0));
    v521.forEach(v543 => {
      const v544 = {
        "Roll No": v543.roll || "",
        Name: v543.name,
        Class: v543.class
      };
      v530.forEach(v545 => {
        const v546 = (state.subjectsDb || []).find(v549 => v549.id === v545 || v549.name === v545);
        const v547 = v546 ? v546.id : v545;
        const v548 = (v524 || []).find(v550 => v550.student_id === v543.id && v550.subject_id === v547);
        v544[v545] = v548 && v548.total_practical_score !== null ? parseFloat(v548.total_practical_score) : "";
      });
      v531.push(v544);
    });
    if (!v531.length) {
      toast("No assessment records found to export");
      return;
    }
    const v532 = XLSX.utils.json_to_sheet(v531);
    const v533 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(v533, v532, "marks");
    const v534 = "EduScore_Practical_Marks_" + v520.replace(/\s+/g, "_") + "_" + v519.replace(/\s+/g, "_") + "_" + getToday() + ".xlsx";
    XLSX.writeFile(v533, v534);
    toast("EduScore export saved as \"" + v534 + "\"");
  } catch (v551) {
    console.error("exportEduScore error", v551);
    toast("Export failed: " + (v551.message || "Unknown error"));
  }
};

window.exportEduScoreTheory = async function () {
  const term = state.selectedTerm || "First Term";
  const cls = state.selectedMarksClass;
  const studentsInClass = (state.students || []).filter(s => s.class === cls);
  
  if (!studentsInClass.length) {
    toast("No students in this class to export");
    return;
  }
  
  toast("Generating EduScore Theory export...");
  try {
    const assignments = getTeacherAssignments();
    const assignment = assignments.isAdmin ? null : assignments.assignments.find(a => a.className === cls);
    const assignedSubjects = assignments.isAdmin ? state.subjects || [] : assignment?.subjects || [];
    const classLevel = window.getClassLevel ? window.getClassLevel(cls || "") : "Basic";
    
    const filteredSubjects = assignedSubjects.filter(sub => {
      const lowerSub = sub.toLowerCase().trim();
      
      if (classLevel === "Basic" || classLevel === "Primary") {
        if (classLevel === "Primary" && (lowerSub.includes("optional math") || lowerSub.includes("opt math") || lowerSub === "opt. math")) return false;
        return true;
      } else {
        if (lowerSub.includes("local subject") || lowerSub.includes("local curriculum") || lowerSub === "lc") return false;
        if (lowerSub.includes("health physical") || lowerSub.includes("health & physical") || lowerSub === "hpe") return false;
        return true;
      }
    });

    const rows = [];
    studentsInClass.sort((a, b) => (parseInt(a.roll) || 0) - (parseInt(b.roll) || 0));
    studentsInClass.forEach(st => {
      const row = {
        "Roll No": st.roll || "",
        "Name": st.name,
        "Class": st.class
      };
      
      const termMarks = state.marks[term] ? state.marks[term][st.id] || {} : {};
      
      filteredSubjects.forEach(sub => {
        row[sub] = termMarks[sub] !== undefined ? termMarks[sub] : "";
      });
      rows.push(row);
    });
    
    if (!rows.length) {
      toast("No assessment records found to export");
      return;
    }
    
    const sheet = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, "marks");
    
    const dateStr = getToday();
    const filename = `EduScore_Theory_Marks_${cls.replace(/\s+/g, "_")}_${term.replace(/\s+/g, "_")}_${dateStr}.xlsx`;
    
    XLSX.writeFile(wb, filename);
    toast(`EduScore export saved as "${filename}"`);
  } catch (err) {
    console.error("exportEduScoreTheory error", err);
    toast("Export failed: " + (err.message || "Unknown error"));
  }
};

window.exportData = function () {
  const v552 = getToday();
  const v553 = XLSX.utils.book_new();
  const v554 = state.students.map(v557 => {
    const v558 = {
      Roll: v557.roll,
      Name: v557.name,
      Class: v557.class
    };
    Object.keys(state.attendance).sort().slice(-30).forEach(v559 => {
      v558[v559] = (state.attendance[v559] || {})[v557.id] || "-";
    });
    return v558;
  });
  XLSX.utils.book_append_sheet(v553, XLSX.utils.json_to_sheet(v554), "Attendance");
  const v555 = [];
  Object.keys(state.homework).forEach(v560 => {
    (state.homework[v560] || []).forEach(v561 => v555.push({
      Date: v560,
      Class: v561.class || "All",
      Subject: v561.subject,
      Task: v561.task,
      Due: v561.due
    }));
  });
  XLSX.utils.book_append_sheet(v553, XLSX.utils.json_to_sheet(v555.length ? v555 : [{
    Note: "No homework records"
  }]), "Homework");
  const v556 = [];
  TERMS.forEach(v562 => {
    state.students.forEach(v563 => {
      const v564 = state.marks[v562] && state.marks[v562][v563.id] ? state.marks[v562][v563.id] : {};
      if (Object.keys(v564).length > 0) {
        const v565 = {
          Term: v562,
          Roll: v563.roll,
          Name: v563.name,
          Class: v563.class
        };
        Object.keys(v564).forEach(v566 => {
          v565[v566] = v564[v566];
        });
        v556.push(v565);
      }
    });
  });
  XLSX.utils.book_append_sheet(v553, XLSX.utils.json_to_sheet(v556.length ? v556 : [{
    Note: "No marks recorded"
  }]), "Marks");
  XLSX.writeFile(v553, "HolyGarden_Report_" + v552 + ".xlsx");
  toast("Excel exported!");
};
const getVal = (v567, v568) => {
  const v569 = Object.keys(v567).find(v570 => v570.trim().toLowerCase() === v568.toLowerCase());
  if (v569) {
    return v567[v569];
  } else {
    return undefined;
  }
};
window.importStudentsExcel = function (v571) {
  const v572 = v571.target.files[0];
  if (!v572) {
    return;
  }
  const v573 = new FileReader();
  v573.onload = async function (v574) {
    try {
      const v575 = new Uint8Array(v574.target.result);
      const v576 = XLSX.read(v575, {
        type: "array"
      });
      const v577 = XLSX.utils.sheet_to_json(v576.Sheets[v576.SheetNames[0]]);
      let v578 = 0;
      let v579 = 0;
      const v580 = [];
      v577.forEach(v581 => {
        const v582 = getVal(v581, "name");
        const v583 = getVal(v581, "roll") || getVal(v581, "roll no") || getVal(v581, "rollno");
        const v584 = normalizeClass(getVal(v581, "class") || "Grade 1");
        if (!v582 || !v583) {
          return;
        }
        const v585 = state.students.find(v586 => v586.roll == v583 && v586.class == v584);
        if (v585) {
          v585.name = String(v582).trim();
          if (getVal(v581, "dob")) {
            v585.dob = getVal(v581, "dob");
          }
          if (getVal(v581, "parents")) {
            v585.parents = getVal(v581, "parents");
          }
          if (getVal(v581, "mobile")) {
            v585.mobile = getVal(v581, "mobile");
          }
          v580.push({
            id: v585.id,
            name: v585.name,
            roll: v585.roll,
            dob: (v585.dob && String(v585.dob).trim()) ? String(v585.dob).trim() : null,
            parents: v585.parents,
            mobile: v585.mobile,
            class: v585.class
          });
          v579++;
        } else {
          const v587 = generateId();
          const rawImportDob = String(getVal(v581, "dob") || "").trim();
          const v588 = {
            id: v587,
            name: String(v582).trim(),
            roll: String(v583).trim(),
            dob: rawImportDob || null,
            parents: getVal(v581, "parents") || "",
            mobile: getVal(v581, "mobile") || "",
            class: v584,
            photo: null
          };
          state.students.push(v588);
          v580.push({
            id: v587,
            name: v588.name,
            roll: v588.roll,
            dob: v588.dob || null,
            parents: v588.parents,
            mobile: v588.mobile,
            class: v588.class
          });
          v578++;
        }
      });
      if (v580.length) {
        const {
          error: v589
        } = await v1.from("students").upsert(v580);
        if (v589) {
          toast("Supabase error: " + v589.message, 4000);
          return;
        }
      }
      sortStudents();
      switchView("students");
      toast("Imported: " + v578 + " added, " + v579 + " updated!");
    } catch (v590) {
      console.error(v590);
      toast("Error: " + v590.message, 4000);
    }
    v571.target.value = "";
  };
  v573.readAsArrayBuffer(v572);
};
window.importMarksExcel = function (v591) {
  const v592 = v591.target.files[0];
  if (!v592) {
    return;
  }
  const v593 = new FileReader();
  v593.onload = async function (v594) {
    try {
      const v595 = new Uint8Array(v594.target.result);
      const v596 = XLSX.read(v595, {
        type: "array"
      });
      let v597 = 0;
      const v598 = state.selectedTerm;
      
      const existingMarks = await window.fetchAllPaginated((s, e) => v1.from("marks").select("*").eq("term", v598).range(s, e));
      const existingMarksMap = {};
      if (existingMarks) {
          for (const m of existingMarks) {
              existingMarksMap[m.student_id + "_" + m.subject] = m;
          }
      }
      
      if (!state.marks[v598]) {
        state.marks[v598] = {};
      }
      const v599 = [];
      for (const v600 of v596.SheetNames) {
        const v601 = v596.Sheets[v600];
        const v602 = XLSX.utils.sheet_to_json(v601, {
          header: 1,
          defval: ""
        });
        if (!v602 || v602.length < 3) {
          continue;
        }
        let v603 = null;
        const v604 = v602[0].join(" ");
        const v605 = v604.match(/class\s*[:\-]?\s*(\d+)/i);
        if (v605) {
          v603 = normalizeClass(v605[1]);
        } else {
          v603 = normalizeClass(v600);
        }
        let v606 = -1;
        let v607 = -1;
        for (let v615 = 0; v615 < Math.min(v602.length, 15); v615++) {
          const v616 = v602[v615].map(v617 => String(v617).trim().toUpperCase());
          if (v616.filter(v618 => v618 === "TH").length >= 2 && v616.filter(v619 => v619 === "PR").length >= 2) {
            v607 = v615;
            v606 = v615 - 1;
            break;
          }
        }
        if (v607 === -1 || v606 === -1) {
          console.warn("Sheet \"" + v600 + "\": TH/PR row not found — skipped");
          continue;
        }
        const v608 = v602[v606];
        const v609 = v602[v607];
        const v610 = ["ROLL NO", "ROLL", "NAME", "SN", "GPA", "RANK", "ATTENDANCE", "TOTAL", "PERCENT", ""];
        const v611 = {};
        let v612 = null;
        for (let v620 = 0; v620 < v609.length; v620++) {
          const v621 = String(v608[v620] || "").trim().toUpperCase();
          if (v621 && !v610.includes(v621)) {
            v612 = v621;
          }
          const v622 = String(v609[v620] || "").trim().toUpperCase();
          if (!v612) {
            continue;
          }
          if (v622 === "TH") {
            if (!v611[v612]) {
              v611[v612] = {};
            }
            v611[v612].th = v620;
          } else if (v622 === "PR") {
            if (!v611[v612]) {
              v611[v612] = {};
            }
            v611[v612].pr = v620;
          }
        }
        let v613 = -1;
        let v614 = -1;
        for (let v623 = 0; v623 < v608.length; v623++) {
          const v624 = String(v608[v623] || "").trim().toLowerCase();
          const v625 = String(v609[v623] || "").trim().toLowerCase();
          if (v624.includes("roll") || v625.includes("roll")) {
            v613 = v623;
          }
          if (v624.includes("name") || v625.includes("name")) {
            v614 = v623;
          }
        }
        for (let v626 = v607 + 1; v626 < v602.length; v626++) {
          const v627 = v602[v626];
          if (!v627 || v627.every(v632 => v632 === "" || v632 == null)) {
            continue;
          }
          const v628 = v613 !== -1 ? String(v627[v613] || "").trim() : "";
          const v629 = v614 !== -1 ? String(v627[v614] || "").trim() : "";
          if (!v628 || !v629) {
            continue;
          }
          if (v628.toLowerCase().includes("roll") || v629.toLowerCase().includes("name") || v629.toLowerCase().includes("total") || v629.toLowerCase().includes("average")) {
            continue;
          }
          const v630 = state.students.find(v633 => String(v633.roll).trim() === v628 && String(v633.class).trim().toLowerCase() === (v603 || "").toLowerCase());
          if (!v630) {
            console.warn("No student: Roll=" + v628 + " Class=" + v603);
            continue;
          }
          if (!state.marks[v598][v630.id]) {
            state.marks[v598][v630.id] = {};
          }
          let v631 = false;
          for (const [v634, v635] of Object.entries(v611)) {
            const v636 = v635.th !== undefined ? String(v627[v635.th] || "").trim() : "";
            const v637 = v635.pr !== undefined ? String(v627[v635.pr] || "").trim() : "";
            const v638 = v636 === "" || v636 === "-";
            const v639 = v637 === "" || v637 === "-";
            if (v638 && v639) {
              continue;
            }
            const v640 = v638 ? 0 : parseFloat(v636) || 0;
            const v643 = {
              ENG: "English",
              NEP: "Nepali",
              MAT: "Mathematics",
              MATH: "Mathematics",
              SCI: "Science & Technology",
              SOC: "Social Studies",
              SS: "Social Studies",
              HP: "Health, Physical & Creative Arts",
              HPE: "Health, Physical & Creative Arts",
              HEALTH: "Health, Physical & Creative Arts",
              "HEALTH PHYS": "Health, Physical & Creative Arts",
              "HEALTH PHYSICAL": "Health, Physical & Creative Arts",
              "CREATIVE ARTS": "Health, Physical & Creative Arts",
              "CREATIVE ART": "Health, Physical & Creative Arts",
              HPCA: "Health, Physical & Creative Arts",
              LC: "Local Subject",
              OPT: "Optional Mathematics",
              OPTMATH: "Optional Mathematics",
              "O.MATH": "Optional Mathematics",
              "OPT.MATH": "Optional Mathematics",
              OMATH: "Optional Mathematics",
              "O.ACC": "Optional Accountancy",
              "OPT.ACC": "Optional Accountancy",
              OACC: "Optional Accountancy",
              COM: "Computer Science",
              COMP: "Computer Science",
              ACC: "Optional Accountancy",
              ECO: "Economics",
              PHY: "Physics",
              CHE: "Chemistry",
              BIO: "Biology",
              GEO: "Geography",
              HIS: "History",
              MOR: "Moral Education",
              EVS: "Environment",
              ART: "Art",
              MUS: "Music"
            };
            const v644 = v643[v634.toUpperCase()];
            const v645 = v644 ? state.subjects.find(v646 => v646.toLowerCase() === v644.toLowerCase()) || v644 : state.subjects.find(v647 => v647.toUpperCase() === v634 || v647.toUpperCase().startsWith(v634) || v634.startsWith(v647.toUpperCase())) || v634;
            const finalSubject = window.normalizeSubjectName ? window.normalizeSubjectName(v645) : v645;
            
            let finalPr = v639 ? 0 : parseFloat(v637) || 0;
            const exist = existingMarksMap[v630.id + "_" + finalSubject];
            if (v635.pr === undefined && exist && exist.practical_marks !== undefined && exist.practical_marks !== null) {
                finalPr = exist.practical_marks;
            }
            
            const v642 = Math.max(0, Math.round(v640 + finalPr));
            
            state.marks[v598][v630.id][finalSubject] = v642;
            v599.push({
              term: v598,
              student_id: v630.id,
              subject: finalSubject,
              theory_marks: v640,
              practical_marks: finalPr,
              value: v642,
              teacher_id: window.currentUser?.id || null
            });
            v631 = true;
          }
          if (v631) {
            v597++;
          }
        }
      }
      if (v599.length) {
        const {
          error: v648
        } = await v1.from("marks").upsert(v599, {
          onConflict: "term,student_id,subject"
        });
        if (v648) {
          toast("Supabase error: " + v648.message, 4000);
          return;
        }
      }
      await logActivity("Imported Marks", "Term: " + v598 + ", Records: " + v599.length);
      switchView("performance");
      toast("Imported marks for " + v597 + " student(s) — " + v599.length + " subject records!");
    } catch (v649) {
      console.error(v649);
      toast("Error: " + v649.message, 4000);
    }
    v591.target.value = "";
  };
  v593.readAsArrayBuffer(v592);
};
window.fetchStudentPhotoOnNeed = async function (v650) {
  const v651 = state.students.find(v652 => v652.id === v650);
  if (v651 && v651.photo) {
    return v651.photo;
  }
  try {
    const {
      data: v653,
      error: v654
    } = await v1.from("students").select("photo").eq("id", v650).single();
    if (v654) {
      throw v654;
    }
    if (v653 && v653.photo) {
      if (v651) {
        v651.photo = v653.photo;
      }
      return v653.photo;
    }
  } catch (v655) {
    console.error("Error fetching student photo:", v655);
  }
  return null;
};
window.viewStudent = function (v656) {
  state.activeProfileTab = "details";
  state.activeStudentId = v656;
  state.studentStats = null;
  state.fullStudentAttendance = null;
  renderStudentDetail(v656);
  (async () => {
    try {
      const v657 = await window.fetchStudentPhotoOnNeed(v656);
      if (v657 && state.activeStudentId === v656) {
        renderStudentDetail(v656);
      }
    } catch (v658) {
      console.warn("Photo fetch error in viewStudent", v658);
    }
  })();
  (async () => {
    try {
      const {
        data: v659
      } = await v1.from("attendance").select("date, status").eq("student_id", v656).order("date", {
        ascending: true
      });
      const v660 = {};
      const v661 = ["Baisakh", "Jestha", "Ashadh", "Shrawan", "Bhadra", "Ashwin", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"];
      const uniqueAttendance = [];
      const seenDates = new Set();
      (v659 || []).forEach(record => {
        const norm = window.normalizeAttendanceRecord(record);
        if (norm) {
          if (!seenDates.has(norm.bsDateStr)) {
            seenDates.add(norm.bsDateStr);
            uniqueAttendance.push(norm);
          }
          const mKey = norm.monthKey;
          if (!v660[mKey]) {
            v660[mKey] = { label: norm.monthName, p: 0, a: 0, l: 0 };
          }
          if (norm.status === "P") v660[mKey].p++;
          else if (norm.status === "A") v660[mKey].a++;
          else if (norm.status === "L") v660[mKey].l++;
        }
      });
      state.fullStudentAttendance = uniqueAttendance;
      state.studentStats = {
        monthly: v660
      };
      if (state.activeStudentId === v656) {
        renderStudentDetail(v656);
      }
    } catch (v670) {
      console.warn("studentStats load error", v670);
    }
  })();
};
window.setProfileTab = function (v671, v672) {
  state.activeProfileTab = v671;
  if (v671 === "leave") {
    window.loadLeaveApplications().then(() => renderStudentDetail(v672)).catch(console.error);
  } else if (v671 === "marks") {
    const v673 = state.students.find(v674 => v674.id === v672);
    if (!state.selectedTerm) {
        state.selectedTerm = (window.state.activeMarks && window.state.activeMarks.selectedTerm) ? window.state.activeMarks.selectedTerm : (window.TERMS ? window.TERMS[0] : "First Term");
    }
    if (window.loadMarksFromDb) {
        window.loadMarksFromDb(state.selectedTerm).then(() => {
            window.loadClassSubjects(v673?.class).then(() => renderStudentDetail(v672)).catch(console.error);
        }).catch(console.error);
    } else {
        window.loadClassSubjects(v673?.class).then(() => renderStudentDetail(v672)).catch(console.error);
    }
  } else if (v671 === "cas") {
    renderStudentDetail(v672);
    if (typeof window.switchStudentSubTab === "function") {
      window.switchStudentSubTab("cas", v672);
    }
  } else {
    renderStudentDetail(v672);
  }
};
window.loadClassSubjects = async function (v675) {
  if (!v675) {
    return;
  }
  if (state.classSubjects && state.classSubjects[v675]) {
    return;
  }
  try {
    const {
      data: v676,
      error: v677
    } = await v1.from("profiles").select("assigned_classes").eq("role", "teacher");
    if (v677) {
      throw v677;
    }
    const v678 = new Set();
    (v676 || []).forEach(v679 => {
      const v680 = window.safeParseAssignments(v679.assigned_classes);
      v680.forEach(v681 => {
        if (v681.className === v675 && v681.subjects) {
          v681.subjects.forEach(v682 => v678.add(v682));
        }
      });
    });
    if (!state.classSubjects) {
      state.classSubjects = {};
    }
    let classSubArr = Array.from(v678);
    if (window.expandPrePrimarySubjects) {
      classSubArr = window.expandPrePrimarySubjects(classSubArr, v675);
    }
    state.classSubjects[v675] = [...new Set(classSubArr)].sort();
  } catch (v683) {
    console.error("Error loading class subjects", v683);
  }
};
window.changeDetailTerm = function (v684, v685) {
  state.selectedTerm = v684;
  loadMarksFromDb(v684).then(() => renderStudentDetail(v685)).catch(console.error);
};
function renderStudentDetail(v686) {
  const v687 = state.students.find(v703 => v703.id === v686);
  if (!v687) {
    return;
  }
  const v688 = v687.class ? v687.class.match(/Grade\s+(\d+)/i) : null;
  const v689 = v688 ? parseInt(v688[1]) >= 6 && parseInt(v688[1]) <= 10 : false;
  let v690 = state.activeProfileTab;
  if (v689 && v690 === "cas") {
    v690 = "details";
    state.activeProfileTab = "details";
  }
  const v691 = state.fullStudentAttendance || [];
  let v692 = 0;
  let v693 = 0;
  let v694 = 0;
  let v695 = v691.length;
  v691.forEach(v704 => {
    if (v704.status === "P") {
      v692++;
    } else if (v704.status === "A") {
      v693++;
    } else if (v704.status === "L") {
      v694++;
    }
  });
  const v696 = TERM_DATE_MAP[state.selectedTerm] || {
    start: "1900-01-01",
    end: "2100-12-31"
  };
  const v697 = v691.filter(v705 => v705.date >= v696.start && v705.date <= v696.end);
  const v698 = state.studentStats;
  const v699 = v698?.monthly || {};
  const v700 = Object.keys(v699).sort();
  const v701 = v700.length === 0 ? "<p style=\"color:var(--text-muted);font-size:0.8rem;text-align:center;padding:0.5rem;\">" + (v691.length === 0 ? "No attendance records found." : "Loading monthly data...") + "</p>" : "<table style=\"width:100%;border-collapse:collapse;font-size:0.8rem;\">\n        <thead><tr>\n          <th style=\"text-align:left;padding:0.3rem 0.5rem;border-bottom:2px solid #e2e8f0;color:var(--text-muted);font-size:0.7rem;\">Month</th>\n          <th style=\"text-align:center;padding:0.3rem;border-bottom:2px solid #e2e8f0;color:#10b981;font-size:0.7rem;\">P</th>\n          <th style=\"text-align:center;padding:0.3rem;border-bottom:2px solid #e2e8f0;color:#ef4444;font-size:0.7rem;\">A</th>\n          <th style=\"text-align:center;padding:0.3rem;border-bottom:2px solid #e2e8f0;color:#f59e0b;font-size:0.7rem;\">L</th>\n          <th style=\"text-align:center;padding:0.3rem;border-bottom:2px solid #e2e8f0;color:var(--primary);font-size:0.7rem;\">%</th>\n        </tr></thead>\n        <tbody>\n        " + v700.map(v706 => {
    const v707 = v699[v706];
    const v708 = v707.p + v707.a + v707.l;
    const v709 = v708 ? Math.round(v707.p / v708 * 100) : 0;
    const v710 = v709 < 75 ? "#fff1f2" : "";
    return "<tr style=\"background:" + v710 + ";\">\n            <td style=\"padding:0.3rem 0.5rem;font-weight:600;\">" + v707.label + "</td>\n            <td style=\"text-align:center;padding:0.3rem;color:#10b981;font-weight:700;\">" + v707.p + "</td>\n            <td style=\"text-align:center;padding:0.3rem;color:#ef4444;font-weight:700;\">" + v707.a + "</td>\n            <td style=\"text-align:center;padding:0.3rem;color:#f59e0b;font-weight:700;\">" + v707.l + "</td>\n            <td style=\"text-align:center;padding:0.3rem;font-weight:800;color:" + (v709 < 75 ? "#ef4444" : v709 < 85 ? "#f59e0b" : "#10b981") + ";\">" + v709 + "%</td>\n          </tr>";
  }).join("") + "\n        </tbody>\n      </table>";
  const v702 = document.getElementById("main-content");
  v702.innerHTML = "<div class=\"view\">\n    <div class=\"back-row\">\n      <button class=\"btn btn-ghost btn-icon\" onclick=\"switchView('students')\"><i data-lucide=\"arrow-left\"></i></button>\n      <h2>Student Profile</h2>\n      <button class=\"btn btn-ghost btn-icon\" style=\"margin-left:auto\" onclick=\"openStudentForm('" + v686 + "')\"><i data-lucide=\"edit-2\"></i></button>\n    </div>\n    <div class=\"card\" style=\"text-align:center;padding:1.5rem;background:linear-gradient(135deg,#4f46e5,#818cf8);border:none;color:white\">\n      <div style=\"width:72px;height:72px;border-radius:50%;background:rgba(255,255,255,0.2);margin:0 auto 0.75rem;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:1.8rem;font-weight:800;color:white;border:3px solid rgba(255,255,255,0.5)\">\n        " + (v687.photo ? "<img src=\"" + v687.photo + "\" loading=\"lazy\" decoding=\"async\" style=\"width:100%;height:100%;object-fit:cover\">" : "" + escapeHtml(v687.name.charAt(0))) + "\n      </div>\n      <h2 style=\"color:white;font-size:1.2rem;margin-bottom:0.75rem;\">" + escapeHtml(v687.name) + "</h2>\n\n      <div style=\"display:grid;grid-template-columns:repeat(4,1fr);gap:0.4rem;margin-top:0.5rem\">\n        <div style=\"background:rgba(255,255,255,0.15);border-radius:0.5rem;padding:0.4rem\">\n          <div style=\"font-weight:800;color:white;font-size:1rem\">" + v692 + "</div>\n          <div style=\"font-size:0.6rem;color:rgba(255,255,255,0.7)\">Present</div>\n        </div>\n        <div style=\"background:rgba(255,255,255,0.15);border-radius:0.5rem;padding:0.4rem\">\n          <div style=\"font-weight:800;color:white;font-size:1rem\">" + v693 + "</div>\n          <div style=\"font-size:0.6rem;color:rgba(255,255,255,0.7)\">Absent</div>\n        </div>\n        <div style=\"background:rgba(255,255,255,0.15);border-radius:0.5rem;padding:0.4rem\">\n          <div style=\"font-weight:800;color:white;font-size:1rem\">" + v694 + "</div>\n          <div style=\"font-size:0.6rem;color:rgba(255,255,255,0.7)\">Late</div>\n        </div>\n        <div style=\"background:rgba(255,255,255,0.15);border-radius:0.5rem;padding:0.4rem\">\n          <div style=\"font-weight:800;color:white;font-size:1rem\">" + (v695 ? Math.round(v692 / v695 * 100) : 0) + "%</div>\n          <div style=\"font-size:0.6rem;color:rgba(255,255,255,0.7)\">Rate</div>\n        </div>\n      </div>\n      " + (v695 === 0 ? "<p style=\"margin-top:0.5rem; font-size:0.7rem; color:rgba(255,255,255,0.9); font-weight:700;\">No attendance data for this term.</p>" : "") + "\n    </div>\n\n    " + (() => {
    const v711 = getTeacherAssignments();
    const v712 = v711.isAdmin || v711.assignments?.some(v713 => v713.isHomeroom && v713.className === v687.class);
    if (v712) {
      return "\n            <div style=\"margin:1rem 0; text-align:center;\">\n                <button class=\"btn\" style=\"background:linear-gradient(135deg,#4f46e5,#7c3aed); color:#fff; width:100%; justify-content:center; padding:0.75rem; border-radius:10px; border:none; font-weight:700; box-shadow:0 3px 10px rgba(79,70,229,0.3);\" onclick=\"window.openDirectAIReportModal('" + v686 + "')\">\n                    <i data-lucide=\"sparkles\" style=\"width:18px; height:18px; margin-right:8px; color:#facc15;\"></i> Generate AI Progress Report (GLM 5.2)\n                </button>\n            </div>\n            ";
    }
    return "";
  })() + "\n    <div class=\"tabs\">\n      <div class=\"tab " + (v690 === "details" ? "active" : "") + "\" onclick=\"setProfileTab('details','" + v686 + "')\">Details</div>\n      <div class=\"tab " + (v690 === "marks" ? "active" : "") + "\" onclick=\"setProfileTab('marks','" + v686 + "')\">Marks</div>\n      " + (v689 ? "" : "<div class=\"tab " + (v690 === "cas" ? "active" : "") + "\" onclick=\"setProfileTab('cas','" + v686 + "')\">CAS</div>") + "\n    </div>\n    " + (v690 === "details" ? "\n      <div class=\"card\">\n        <div class=\"detail-row\"><span class=\"detail-label\">Date of Birth</span><input type=\"text\" class=\"form-input nepali-date-picker\" style=\"width:auto;border:none;padding:0;text-align:right;background:transparent;color:var(--text-main);font-weight:700;\" value=\"" + (v687.dob || "") + "\" onchange=\"window.updateStudentField('" + v687.id + "','dob',this.value)\"></div>\n        <div class=\"detail-row\"><span class=\"detail-label\">Parents</span><span class=\"detail-value\">" + escapeHtml(window.formatParentsName(v687.parents) || "—") + "</span></div>\n        <div class=\"detail-row\"><span class=\"detail-label\">Mobile</span><span class=\"detail-value\">" + escapeHtml(v687.mobile || "—") + "</span></div>\n        <div class=\"detail-row\"><span class=\"detail-label\">Class</span><span class=\"detail-value\">" + escapeHtml(v687.class) + "</span></div>\n      </div>\n      <div class=\"card\" style=\"padding:0.75rem;\">\n        <p style=\"font-weight:800;font-size:0.85rem;margin-bottom:0.5rem;\"><i data-lucide=\"calendar-check\" style=\"width:14px;height:14px;vertical-align:middle;margin-right:4px;\"></i>Monthly Attendance</p>\n        " + v701 + "\n      </div>\n      " + (v687.mobile ? "<a href=\"tel:" + v687.mobile + "\" class=\"btn btn-primary btn-block\" style=\"margin-top:0;text-decoration:none\"><i data-lucide=\"phone\"></i> Call Parents</a>" : "") + "\n    " : v690 === "marks" ? "\n      <div class=\"card\" style=\"padding:0.5rem\">\n        <div style=\"margin-bottom:0.75rem;padding:0.5rem;\">\n          <select class=\"form-input\" onchange=\"changeDetailTerm(this.value,'" + v686 + "')\">\n            " + TERMS.map(v714 => "<option value=\"" + v714 + "\" " + (v714 === state.selectedTerm ? "selected" : "") + ">" + v714 + "</option>").join("") + "\n          </select>\n          <button class=\"btn btn-primary btn-block\" style=\"margin-top:0.5rem; background:linear-gradient(135deg,#4f46e5,#7c3aed); border:none; font-weight:700;\" onclick=\"window.openDirectAIReportModal('" + v686 + "')\"><i data-lucide=\"sparkles\"></i> Generate AI Report for Marks</button>\n        </div>\n        <table class=\"marks-table\"><thead><tr><th>Subject</th><th>Score</th><th>Grade</th></tr></thead><tbody>\n        " + (() => {
    let v715 = state.classSubjects?.[v687.class] || [];
    const v716 = window.currentUserProfile;
    const v717 = v716 ? window.safeParseAssignments(v716.assigned_classes) : [];
    const v718 = v716 && v716.role === "admin";
    const isHomeroom = v717.some(v729 => v729.isHomeroom === true && (String(v729.className).trim().toLowerCase() === String(v687.class).trim().toLowerCase() || (v687.class.match(/\d+/)?.[0] && v729.className.match(/\d+/)?.[0] === v687.class.match(/\d+/)?.[0])));
    
    if (v715.length === 0) {
        v715 = state.subjects || [];
    }
    if (window.expandPrePrimarySubjects) {
        v715 = window.expandPrePrimarySubjects(v715, v687.class);
    }
    v715 = [...new Set(v715)].filter(s => s && s?.trim() !== "");
    if (window.filterSubjectsByClass) {
        v715 = window.filterSubjectsByClass(v715, v687.class);
    }
    if (state.marks && state.marks[state.selectedTerm] && state.marks[state.selectedTerm][v686]) {
      Object.keys(state.marks[state.selectedTerm][v686]).forEach(v719a => {
        if (String(v719a).toUpperCase().startsWith("FINAL_GPA_") || String(v719a).toUpperCase().startsWith("META_")) return;
        const normSubName = window.normalizeSubjectName ? window.normalizeSubjectName(v719a) : v719a;
        const hasEquiv = v715.some(existing => {
          if (existing === normSubName) return true;
          if (window.getSubjectOrderScore && window.getSubjectOrderScore(existing) === window.getSubjectOrderScore(normSubName) && window.getSubjectOrderScore(existing) < 500) return true;
          return false;
        });
        if (!hasEquiv) {
          v715.push(normSubName);
        }
      });
    }

    if (window.sortSubjectsByStandardOrder) {
        v715 = window.sortSubjectsByStandardOrder(v715);
    }

    if (v715.length === 0) {
      return "<tr><td colspan=\"3\" style=\"padding:1.5rem; text-align:center; color:var(--text-muted);\">No subjects found for this class.</td></tr>";
    }
    return v715.map(v719 => {
      const v720 = state.marks[state.selectedTerm] || {};
      const studentMarksObj = (v720[v686] || v720[String(v686)] || v720[Number(v686)]) || {};
      const normalizedStudentMarks = {};
      if (window.normalizeSubjectName) {
          Object.entries(studentMarksObj).forEach(([k, v]) => {
              normalizedStudentMarks[window.normalizeSubjectName(k)] = v;
          });
      } else {
          Object.assign(normalizedStudentMarks, studentMarksObj);
      }
      const normSubKey = window.normalizeSubjectName ? window.normalizeSubjectName(v719) : v719;
      const cloudSubKey = window.getCloudSubjectName ? window.getCloudSubjectName(v719) : v719;
      let v721 = normalizedStudentMarks[normSubKey];
      if (v721 === undefined || v721 === "") v721 = studentMarksObj[v719];
      if (v721 === undefined || v721 === "") v721 = studentMarksObj[normSubKey];
      if (v721 === undefined || v721 === "") v721 = studentMarksObj[cloudSubKey];
      if (v721 === undefined || v721 === "") {
        const matchKey = Object.keys(studentMarksObj).find(k => {
          if (String(k).toUpperCase().startsWith("FINAL_GPA_") || String(k).toUpperCase().startsWith("META_")) return false;
          if (window.isCDCSubjectMatch && window.isCDCSubjectMatch(k, v719)) return true;
          const kNorm = (window.normalizeSubjectName ? window.normalizeSubjectName(k) : k).toLowerCase().trim();
          const tgtNorm = normSubKey.toLowerCase().trim();
          if (kNorm.includes("oral") !== tgtNorm.includes("oral")) return false;
          if (kNorm.includes("opt") !== tgtNorm.includes("opt")) return false;
          return kNorm === tgtNorm || kNorm.includes(tgtNorm) || tgtNorm.includes(kNorm);
        });
        if (matchKey && studentMarksObj[matchKey] !== undefined) v721 = studentMarksObj[matchKey];
      }
      const v722 = (v721 !== undefined && v721 !== null) ? v721 : "";
      const isMid = state.selectedTerm && state.selectedTerm.toLowerCase().includes("mid");
      const fmObj = window.getSubjectFullMarks ? (isMid ? window.getMidTermSubjectFullMarks(v719, v687.class) : window.getSubjectFullMarks(v719, v687.class)) : { thFull: isMid ? 50 : 100, prFull: 0 };
      // TCH-SEC-08: Theory marks input must be graded out of theory full marks (thFull), not TH+PR
      const fullMarks = (typeof fmObj === 'object' ? (fmObj.thFull || fmObj.prFull || 0) : parseFloat(fmObj)) || (isMid ? 50 : 100);
      const v724 = v722 === "" ? null : (parseFloat(v722) / fullMarks) * 100;
      const gradeObj = v724 === null ? null : (window.getGradeFromPercentage ? window.getGradeFromPercentage(v724) : null);
      const v725 = v724 === null ? "—" : (gradeObj ? gradeObj.grade : (v724 >= 90 ? "A+" : v724 >= 80 ? "A" : v724 >= 70 ? "B+" : v724 >= 60 ? "B" : v724 >= 50 ? "C+" : v724 >= 40 ? "C" : v724 >= 35 ? "D" : "NG"));
      const isSubjectExplicitlyAssigned = v717.some(v729 => {
        const classMatches = String(v729.className).trim().toLowerCase() === String(v687.class).trim().toLowerCase() ||
                             (v687.class.match(/\d+/)?.[0] && v729.className.match(/\d+/)?.[0] === v687.class.match(/\d+/)?.[0]);
        if (!classMatches) return false;
        return Array.isArray(v729.subjects) && v729.subjects.some(v730 => {
          const ass = String(v730).trim().toLowerCase();
          const tgt = String(v719).trim().toLowerCase();
          if (ass === tgt) return true;
          const mappings = {
            "नेपाली": ["nepali", "byakaran", "grammar", "नेपाली व्याकरण", "नेपाली"],
            "english": ["english", "english grammar", "english language"],
            "mathematics": ["math", "maths", "compulsory math", "c. math", "c.math", "गणित", "mathematics"],
            "हाम्रो सेरोफेरो": ["hamro serofero", "serofero", "our surroundings", "environment", "evs", "environmental study", "हाम्रो सेरोफेरो"],
            "सामाजिक अध्ययन": ["social", "social studies", "social studies & human value education", "social studies and human value education", "samajik", "सामाजिक अध्ययन", "hamro serofero"],
            "science & technology": ["science", "science & tech", "science and tech", "science & technology", "science and technology", "sci", "natural science", "विज्ञान तथा प्रविधि", "विज्ञान र प्रविधि", "विज्ञान"],
            "science and technology": ["science", "science & tech", "science and tech", "science & technology", "science and technology", "sci", "natural science", "विज्ञान तथा प्रविधि", "विज्ञान र प्रविधि", "विज्ञान"],
            "health, physical & creative arts": [
              "health", "hpe", "hpca", "hp", "physical education", "pe", "creative arts", "creative art", "drawing", "art", "painting",
              "health physical & creative", "health physical and creative",
              "health, physical & creative", "health, physical and creative",
              "health, physical & creative arts", "health, physical and creative arts",
              "health phys", "health phys.", "health, phys.", "health, phys", "health & creative", "health & creative arts", "health physical & creative arts"
            ],
            "health, physical and creative arts": [
              "health", "hpe", "hpca", "hp", "physical education", "pe", "creative arts", "creative art", "drawing", "art", "painting",
              "health physical & creative", "health physical and creative",
              "health, physical & creative", "health, physical and creative",
              "health, physical & creative arts", "health, physical and creative arts",
              "health phys", "health phys.", "health, phys.", "health, phys", "health & creative", "health & creative arts", "health physical & creative arts"
            ],
            "local subject": ["local subject", "local curriculum", "local", "lc", "mother tongue", "matribhasha", "मातृभाषा", "tamang", "local subject (mother tongue)"]
          };
          for (let key in mappings) {
            if (key.toLowerCase() === tgt || tgt.includes(key.toLowerCase()) || key.toLowerCase().includes(tgt)) {
              const aliases = mappings[key];
              if (aliases.some(alias => ass === alias || ass.includes(alias) || alias.includes(ass))) return true;
            }
          }
          return ass.includes(tgt) || tgt.includes(ass);
        });
      });
      const isHomeroomClassMatch = v717.some(v729 => {
        const classMatches = String(v729.className).trim().toLowerCase() === String(v687.class).trim().toLowerCase() ||
                             (v687.class.match(/\d+/)?.[0] && v729.className.match(/\d+/)?.[0] === v687.class.match(/\d+/)?.[0]);
        return classMatches && v729.isHomeroom === true;
      });
      const v726 = isSubjectExplicitlyAssigned || isHomeroomClassMatch;
      const v727 = v718 || v726;
      let v728 = "";
      if (!v718) {
        if (isSubjectExplicitlyAssigned) {
          v728 = "<span class=\"badge badge-success\" style=\"font-size:0.65rem; padding:0.15rem 0.35rem; background:#dcfce7; color:#15803d; border-radius:4px; margin-left:6px; font-weight:700; display:inline-block; vertical-align:middle;\">Assigned</span>";
        } else if (isHomeroomClassMatch) {
          v728 = "<span class=\"badge\" style=\"font-size:0.65rem; padding:0.15rem 0.35rem; background:#dbeafe; color:#1d4ed8; border-radius:4px; margin-left:6px; font-weight:700; display:inline-block; vertical-align:middle;\">Homeroom</span>";
        } else {
          v728 = "<span class=\"badge badge-muted\" style=\"font-size:0.65rem; padding:0.15rem 0.35rem; background:#f1f5f9; color:#64748b; border-radius:4px; margin-left:6px; font-weight:700; display:inline-block; vertical-align:middle;\"><i data-lucide=\"lock\" style=\"width:10px; height:10px; display:inline-block; vertical-align:middle; margin-right:2px; margin-top:-2px;\"></i>View Only</span>";
        }
      }
      const rowsHtml = "<tr>\n                  <td>\n                      <span style=\"font-weight:600; display:inline-block; vertical-align:middle;\">" + escapeHtml(v719) + "</span>\n                      " + v728 + "\n                  </td>\n                  <td>\n                      <input class=\"marks-input\" type=\"number\" min=\"0\" \n                          max=\"" + fullMarks + "\" \n                          value=\"" + v722 + "\" \n                          onchange=\"updateMarks('" + v686 + "','" + v719 + "',this.value)\"\n                          " + (v727 ? "" : "disabled style=\"background:#f1f5f9; color:#94a3b8; border-color:#e2e8f0; cursor:not-allowed;\"") + "\n                      >\n                  </td>\n                  <td><strong>" + v725 + "</strong></td>\n              </tr>";
      return rowsHtml;
    }).join("");
    let finalGpaHtml = "";
    if (state.marks && state.marks[state.selectedTerm] && state.marks[state.selectedTerm][v686]) {
        const marksObj = state.marks[state.selectedTerm][v686];
        const gpaKey = Object.keys(marksObj).find(k => String(k).toUpperCase().startsWith("FINAL_GPA_"));
        if (gpaKey) {
            let finalGpaStr = gpaKey.toUpperCase().replace("FINAL_GPA_", "");
            let finalGpa = (parseInt(finalGpaStr) / 100).toFixed(2);
            if (parseInt(finalGpaStr) === 0) finalGpa = "NG";
            finalGpaHtml = "<tr style=\"background:#f8fafc; border-top:2px solid #e2e8f0;\"><td colspan=\"2\" style=\"font-weight:800; color:var(--primary); padding:1rem;\">TOTAL GPA</td><td style=\"font-weight:900; font-size:1.1rem; color:var(--text-main); text-align:right; padding:1rem;\">" + finalGpa + "</td></tr>";
        }
    }
    return rowsHtml + finalGpaHtml;
  })() + "\n        </tbody></table>\n      </div>\n    " : v690 === "cas" ? "\n      <div id=\"student-subtab-content\" style=\"padding: 0.5rem 0.25rem;\">\n        <p style=\"text-align:center;padding:2rem;color:var(--text-muted)\">Loading CAS logs...</p>\n      </div>\n    " : "\n      <div class=\"card\"><p>Unknown Tab</p></div>\n    ") + "\n  </div>";
  lucide.createIcons();
}
window.renderStudentDetail = renderStudentDetail;
window.openManageSubjects = function () {
  openModal("\n    <div class=\"modal-handle\"></div>\n    <p class=\"modal-title\">Manage Subjects</p>\n    <div style=\"display:flex;gap:0.5rem;margin-bottom:1rem\">\n      <input type=\"text\" id=\"new-sub-name\" class=\"form-input\" placeholder=\"New subject name\">\n      <button class=\"btn btn-primary\" onclick=\"addSubject()\">Add</button>\n    </div>\n    <div class=\"att-card\" id=\"subj-list\" style=\"max-height:50vh;overflow-y:auto;padding-right:0.5rem\">\n      " + renderSubjectsList() + "\n    </div>\n    <button class=\"btn btn-block\" onclick=\"closeModal()\">Done</button>\n  ");
};
window.renderSubjectsList = function () {
  return state.subjects.map((v731, v732) => "\n    <div class=\"att-row\" style=\"padding:0.5rem;margin-bottom:0.5rem\">\n      <div style=\"font-weight:600\">" + v731 + "</div>\n      <button class=\"delete-btn\" onclick=\"deleteSubject(" + v732 + ")\"><i data-lucide=\"trash-2\" style=\"width:14px;height:14px\"></i></button>\n    </div>").join("");
};
window.addSubject = async function () {
  const v733 = document.getElementById("new-sub-name").value.trim();
  if (!v733) {
    return;
  }
  if (state.subjects.includes(v733)) {
    toast("Subject already exists");
    return;
  }
  try {
    const {
      error: v734
    } = await v1.from("subjects").insert({
      name: v733,
      sort_order: state.subjects.length + 1
    });
    if (v734) {
      toast(v734.message);
      return;
    }
    state.subjects.push(v733);
    document.getElementById("subj-list").innerHTML = renderSubjectsList();
    lucide.createIcons();
    document.getElementById("new-sub-name").value = "";
    toast("Subject added");
    if (state.currentView === "performance") {
      switchView("performance");
    }
  } catch (v735) {
    console.error("addSubject error", v735);
  }
};
window.deleteSubject = async function (v736) {
  if (!confirm("Delete this subject?")) {
    return;
  }
  const v737 = state.subjects[v736];
  try {
    const {
      error: v738
    } = await v1.from("subjects").delete().eq("name", v737);
    if (v738) {
      toast(v738.message);
      return;
    }
    state.subjects.splice(v736, 1);
    document.getElementById("subj-list").innerHTML = renderSubjectsList();
    lucide.createIcons();
    toast("Subject deleted");
    if (state.currentView === "performance") {
      switchView("performance");
    }
  } catch (v739) {
    console.error("deleteSubject error", v739);
  }
};
window.updateStudentField = async function (v740, v741, v742) {
  try {
    const {
      error: v743
    } = await v1.from("students").update({
      [v741]: v742
    }).eq("id", v740);
    if (v743) {
      toast(v743.message);
      return;
    }
    const v744 = state.students.findIndex(v745 => v745.id === v740);
    if (v744 !== -1) {
      state.students[v744][v741] = v742;
    }
    toast("Updated");
  } catch (v746) {
    console.error("updateStudentField error", v746);
  }
};
window.openChangePasswordModal = function () {
  openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">Change Password</p>\n        <div class=\"form-group\">\n            <label class=\"form-label\">New Password</label>\n            <input type=\"password\" id=\"new-password\" class=\"form-input\" placeholder=\"Min 6 characters\">\n        </div>\n        <div class=\"form-group\">\n            <label class=\"form-label\">Confirm New Password</label>\n            <input type=\"password\" id=\"confirm-password\" class=\"form-input\" placeholder=\"Repeat new password\">\n        </div>\n        <div style=\"background:var(--primary-light); padding:0.75rem; border-radius:8px; margin-bottom:1.5rem;\">\n            <p style=\"font-size:0.7rem; color:var(--primary); line-height:1.4;\">\n                <i data-lucide=\"shield-check\" style=\"width:12px;height:12px;vertical-align:middle;margin-right:2px\"></i>\n                For security, choose a strong password that you don't use elsewhere.\n            </p>\n        </div>\n        <button class=\"btn btn-primary btn-block\" onclick=\"window.updateUserPassword()\">\n            <i data-lucide=\"lock\" style=\"width:16px;height:16px\"></i> Update Password\n        </button>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:0.5rem\" onclick=\"closeModal()\">Cancel</button>\n    ");
  if (window.lucide) {
    lucide.createIcons();
  }
};
window.updateUserPassword = async function () {
  const v747 = document.getElementById("new-password").value;
  const v748 = document.getElementById("confirm-password").value;
  if (!v747 || v747.length < 6) {
    toast("Password must be at least 6 characters");
    return;
  }
  if (v747 !== v748) {
    toast("Passwords do not match");
    return;
  }
  try {
    toast("Updating password...", 10000);
    const {
      error: v749
    } = await v1.auth.updateUser({
      password: v747
    });
    if (v749) {
      throw v749;
    }
    toast("✅ Password updated successfully!");
    closeModal();
  } catch (v750) {
    console.error("Password update failed:", v750);
    toast("Error: " + (v750.message || "Failed to update password"));
  }
};
window.loadRoutineForClass = async function (v751) {
  if (!v751) {
    return;
  }
  try {
    const v752 = state.selectedRoutineType || "Class";
    if (v752 === "Exam") {
      const { data: termsData } = await v1.from("routines").select("term, updated_at, created_at").eq("class", v751).eq("routine_type", "Exam").order("updated_at", { ascending: false });
      if (termsData && termsData.length > 0) {
        const termsList = [];
        termsData.forEach(r => {
          if (r.term && !termsList.includes(r.term)) termsList.push(r.term);
        });
        state.availableExamTerms = termsList;
        if (!state.selectedRoutineTerm || !termsList.includes(state.selectedRoutineTerm)) {
          state.selectedRoutineTerm = termsList[0];
        }
      } else {
        state.availableExamTerms = [];
      }
    } else if (v752 === "Extra Class") {
      const shift = (state.selectedRoutineTerm === "Evening") ? "Evening" : "Morning";
      state.selectedRoutineTerm = shift;
      try {
        const { data: ecRData } = await v1.from("extra_class_routines")
          .select("*")
          .eq("class", v751)
          .eq("shift", shift);
        if (ecRData && ecRData.length > 0) {
          const rData = {};
          const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
          days.forEach(d => { rData[d] = []; });
          ecRData.sort((a,b) => (a.period_no || 1) - (b.period_no || 1));
          ecRData.forEach(row => {
            if (row.day_of_week && rData[row.day_of_week] !== undefined) {
              const timeSpan = (row.start_time && row.end_time) ? ` (${row.start_time} – ${row.end_time})` : "";
              const tName = row.teacher_name ? ` • ${row.teacher_name}` : "";
              rData[row.day_of_week].push(`Period ${row.period_no || 1}: ${row.subject || 'Extra Class'}${timeSpan}${tName}`);
            }
          });
          state.currentRoutine = {
            title: `${v751} Extra Class Routine`,
            routine_type: "Extra Class",
            term: shift,
            routine_data: rData,
            updated_at: ecRData[0]?.updated_at || new Date().toISOString()
          };
          return;
        }
      } catch (ecErr) {
        console.warn("Extra class routine load error", ecErr);
      }
    } else {
      state.availableExamTerms = [];
      state.selectedRoutineTerm = "Regular";
    }
    const v753 = state.selectedRoutineTerm || "Regular";
    const {
      data: v754,
      error: v755
    } = await v1.from("routines").select("*").eq("class", v751).eq("routine_type", v752).eq("term", v753).order("updated_at", {
      ascending: false
    }).limit(1).maybeSingle();
    if (v755) {
      const {
        data: v756,
        error: v757
      } = await v1.from("routines").select("*").eq("class", v751).eq("routine_type", v752).order("created_at", {
        ascending: false
      }).limit(1).maybeSingle();
      state.currentRoutine = !v757 ? (v756 || null) : null;
    } else {
      state.currentRoutine = v754 || null;
    }
  } catch (v758) {
    console.error("loadRoutine error", v758);
    state.currentRoutine = null;
  }
};
window.changeRoutineFilter = async function (v759, v760) {
  state[v759] = v760;
  if (v759 === "selectedRoutineType") {
    if (v760 === "Class") state.selectedRoutineTerm = "Regular";
    else if (v760 === "Extra Class") state.selectedRoutineTerm = "Morning";
    else if (v760 === "Exam") state.selectedRoutineTerm = "";
  }
  const v761 = document.getElementById("routine-content");
  if (v761) {
    v761.innerHTML = "<p style=\"text-align:center;padding:2rem;color:var(--text-muted)\">Loading routine...</p>";
  }
  await window.loadRoutineForClass(state.selectedRoutineClass);
  window.renderRoutineContent();
};
window.renderRoutineContent = function () {
  const v762 = document.getElementById("routine-content");
  if (!v762) {
    return;
  }
  const v763 = ["Class", "Extra Class", "Exam"];
  const v764 = ["First Mid Term", "First Term", "Second Mid Term", "Second Term", "Third Mid Term", "Final Term"];
  
  // Filter terms: for Exam routine, only show terms previously assigned/created if any exist
  let v765 = ["Regular"];
  if (state.selectedRoutineType === "Exam") {
    if (state.availableExamTerms && state.availableExamTerms.length > 0) {
      v765 = state.availableExamTerms;
    } else {
      v765 = v764;
    }
  } else if (state.selectedRoutineType === "Extra Class") {
    v765 = ["Morning", "Evening"];
  }

  const v766 = "\n        <div style=\"display:flex; gap:0.5rem; margin-bottom:1rem;\">\n            <select class=\"form-input " + (v765.length <= 1 ? "no-arrow" : "") + "\" style=\"flex:1\" onchange=\"window.changeRoutineFilter('selectedRoutineType', this.value)\">\n                " + v763.map(v769 => "<option value=\"" + v769 + "\" " + (v769 === state.selectedRoutineType ? "selected" : "") + ">" + v769 + " Routine</option>").join("") + "\n            </select>\n            <select class=\"form-input " + (v765.length <= 1 ? "no-arrow" : "") + "\" style=\"flex:1\" onchange=\"window.changeRoutineFilter('selectedRoutineTerm', this.value)\">\n                " + v765.map(v770 => "<option value=\"" + v770 + "\" " + (v770 === state.selectedRoutineTerm ? "selected" : "") + ">" + v770 + "</option>").join("") + "\n            </select>\n        </div>\n    ";
  if (state.selectedRoutineType === "Class" && state.selectedRoutineTerm !== "Regular") {
    state.selectedRoutineTerm = "Regular";
  } else if (state.selectedRoutineType === "Exam" && (state.selectedRoutineTerm === "Regular" || state.selectedRoutineTerm === "Morning" || state.selectedRoutineTerm === "Evening")) {
    state.selectedRoutineTerm = v765[0] || "First Mid Term";
  } else if (state.selectedRoutineType === "Extra Class" && state.selectedRoutineTerm !== "Morning" && state.selectedRoutineTerm !== "Evening") {
    state.selectedRoutineTerm = "Morning";
  }
  if (!state.currentRoutine) {
    v762.innerHTML = "\n            " + v766 + "\n            <div class=\"empty-state\">\n                <i data-lucide=\"calendar-x\" style=\"opacity:0.3; width:48px; height:48px; margin-bottom:1rem\"></i>\n                <p>No " + state.selectedRoutineType + " routine found for " + state.selectedRoutineTerm + ".</p>\n                <button class=\"btn btn-secondary btn-sm\" style=\"margin-top:1rem\" onclick=\"window.openAddRoutineModal('" + state.selectedRoutineClass + "', true)\">Add New Routine</button>\n            </div>";
    lucide.createIcons();
    return;
  }
  const v767 = state.currentRoutine.routine_data || {};
  let v768;
  if (state.selectedRoutineType === "Exam") {
    const v771 = Object.keys(v767).filter(v772 => v767[v772] && v767[v772].length > 0);
    if (v771.length > 0) {
      const v773 = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      v768 = v771.sort((v774, v775) => {
        const v776 = parseInt(v774.replace("Day ", ""));
        const v777 = parseInt(v775.replace("Day ", ""));
        if (!isNaN(v776) && !isNaN(v777)) {
          return v776 - v777;
        }
        const v778 = v773.indexOf(v774);
        const v779 = v773.indexOf(v775);
        if (v778 !== -1 && v779 !== -1) {
          return v778 - v779;
        }
        return v774.localeCompare(v775);
      });
    } else {
      v768 = Array.from({
        length: 15
      }, (v780, v781) => "Day " + (v781 + 1));
    }
  } else {
    v768 = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  }
  v762.innerHTML = "\n        " + v766 + "\n        <div class=\"card\" style=\"padding:1.25rem;\">\n            <div style=\"display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem; border-bottom:1px solid #f1f5f9; padding-bottom:0.75rem;\">\n                <div>\n                    <h3 style=\"color:var(--primary); font-size:1rem; margin:0;\">" + escapeHtml(state.currentRoutine.title || "Routine") + "</h3>\n                    <p style=\"font-size:0.7rem; color:var(--text-muted); margin-top:2px;\">" + state.currentRoutine.routine_type + " | " + state.currentRoutine.term + "</p>\n                </div>\n                <button class=\"btn btn-ghost btn-sm\" onclick=\"window.openAddRoutineModal('" + state.selectedRoutineClass + "')\">\n                    <i data-lucide=\"edit-2\" style=\"width:14px; height:14px\"></i> Edit\n                </button>\n            </div>\n            <div style=\"display:flex; flex-direction:column; gap:1.25rem;\">\n                " + v768.map(v782 => {
    const v783 = v767[v782] || [];
    return "\n                        <div>\n                            <h4 style=\"font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); margin-bottom:0.6rem; letter-spacing:0.05em; font-weight:800;\">" + v782 + "</h4>\n                            <div style=\"display:flex; flex-wrap:wrap; gap:0.5rem;\">\n                                " + (v783.length === 0 ? "<span style=\"font-size:0.8rem; color:#cbd5e1; font-style:italic;\">No schedule</span>" : v783.map((v784, v785) => {
      let v786 = v784;
      if (v784.includes(" | ")) {
        const v787 = v784.split(" | ");
        const v788 = v787[0];
        const v789 = v787[1] || "";
        const v790 = v787[2] || "";
        let v791 = "";
        if (v789 && window.NepaliFunctions) {
          try {
            v791 = window.NepaliFunctions.BS.GetFullDay(v789) || "";
          } catch (v792) {
            console.error(v792);
          }
        }
        v786 = v788;
        if (v789) {
          v786 += " | " + v789;
          if (v791) {
            v786 += " (" + v791 + ")";
          }
        }
        if (v790) {
          v786 += " | " + v790;
        }
      }
      return "\n                                    <div style=\"background:#f8fafc; border:1px solid #e2e8f0; padding:0.4rem 0.75rem; border-radius:0.5rem; font-size:0.85rem; display:flex; align-items:center; gap:0.4rem;\">\n                                        <span style=\"font-weight:800; color:var(--primary); font-size:0.75rem; opacity:0.7;\">" + (v785 + 1) + "</span>\n                                        <span style=\"font-weight:600; color:var(--text-main);\">" + escapeHtml(v786) + "</span>\n                                    </div>\n                                    ";
    }).join("")) + "\n                            </div>\n                        </div>\n                    ";
  }).join("") + "\n            </div>\n        </div>\n        <p style=\"text-align:center; font-size:0.65rem; color:var(--text-muted); margin-top:1.5rem;\">Last update: " + (window.formatDateLabel(state.currentRoutine.updated_at ? state.currentRoutine.updated_at.split("T")[0] : "") + " " + (state.currentRoutine.updated_at ? new Date(state.currentRoutine.updated_at).toLocaleTimeString("en-NP", {
    hour: "2-digit",
    minute: "2-digit"
  }) : "")) + "</p>\n    ";
  lucide.createIcons();
};
window.openAddRoutineModal = function (v793, isNew = false) {
  if (isNew) {
    state.currentRoutine = null;
  }
  const v794 = state.currentRoutine || {
    title: "",
    routine_data: {}
  };
  window._currentModalRoutineData = v794.routine_data || {};
  const v795 = ["Class", "Extra Class", "Exam"];
  const v796 = ["First Mid Term", "First Term", "Second Mid Term", "Second Term", "Third Mid Term", "Final Term"];
  window._generateDaysHtml = function (v800, v801, v802) {
    let v803;
    if (v800 === "Exam") {
      const v804 = Object.keys(v801);
      const v805 = v804.some(v806 => ["Sunday", "Monday", "Tuesday"].includes(v806));
      if (v805) {
        v803 = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      } else {
        v803 = Array.from({
          length: 15
        }, (v807, v808) => "Day " + (v808 + 1));
      }
    } else {
      v803 = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    }
    window.updateModalDateDay = function (v809) {
      const v810 = v809.value.trim();
      const v811 = v809.parentElement.querySelector(".routine-day-label");
      if (v811) {
        let v812 = "";
        if (v810 && window.NepaliFunctions) {
          try {
            v812 = window.NepaliFunctions.BS.GetFullDay(v810) || "";
          } catch (v813) {}
        }
        v811.textContent = v812;
      }
    };

    return v803.map(v814 => {
      let v815 = (v801 || {})[v814] || [];
      const isExam = v800 === "Exam";
      if (!v815 || v815.length === 0) {
        if (!isExam) {
          v815 = ["1st |  | ", "2nd |  | ", "3rd |  | ", "4th |  | ", "5th |  | ", "6th |  | ", "7th |  | ", "8th |  | "];
        } else {
          v815 = [" |  | "];
        }
      }
      const v816 = v814.replace(/ /g, "-");
      return "\n                <div class=\"form-group\" style=\"margin-bottom:1rem; background:#f8fafc; padding:0.75rem; border-radius:0.75rem; border:1px solid #e2e8f0;\">\n                    <label class=\"form-label\" style=\"display:flex; justify-content:space-between; font-size:0.7rem;\">\n                        " + v814.toUpperCase() + " \n                        <button type=\"button\" class=\"btn btn-ghost btn-sm\" style=\"padding:0; height:auto; color:var(--primary); font-size:0.7rem;\" onclick=\"window.addRoutinePeriod('" + v814 + "')\">+ Add Item</button>\n                    </label>\n                    <div id=\"periods-" + v816 + "\" style=\"display:flex; flex-direction:column; gap:0.4rem; margin-top:0.4rem;\">\n                        " + v815.map((v817, idx) => {
        let pName = "";
        let subjName = v817;
        let timeStr = "";
        
        if (v817.includes(" | ")) {
          const parts = v817.split(" | ");
          if (isExam) {
            subjName = parts[0];
            pName = parts[1] || ""; // Date
            timeStr = parts[2] || ""; // Global time
          } else {
            pName = parts[0] || "";
            subjName = parts[1] || parts[0];
            timeStr = parts[2] || "";
          }
        } else if (!isExam) {
          pName = (idx + 1) + (idx === 0 ? "st" : idx === 1 ? "nd" : idx === 2 ? "rd" : "th");
        }

        let dateDayLabel = "";
        if (isExam && pName && window.NepaliFunctions) {
          try {
            dateDayLabel = window.NepaliFunctions.BS.GetFullDay(pName) || "";
          } catch (v823) {}
        }

        if (isExam) {
          return "\n                            <div style=\"display:flex; gap:0.3rem; flex-wrap:wrap; margin-bottom:0.2rem; align-items:center;\">\n                                <input type=\"text\" class=\"form-input routine-subj no-arrow\" data-day=\"" + v814 + "\" value=\"" + escapeHtml(subjName) + "\" style=\"flex:2; padding:0.4rem; min-width:100px;\" placeholder=\"Subject\">\n                                <input type=\"text\" class=\"form-input routine-date nepali-date-picker no-arrow\" data-day=\"" + v814 + "\" value=\"" + escapeHtml(pName) + "\" style=\"flex:1.5; padding:0.4rem; min-width:100px;\" placeholder=\"Date (YYYY-MM-DD)\" onchange=\"window.updateModalDateDay(this)\">\n                                <span class=\"routine-day-label\" style=\"font-size:0.7rem; color:var(--text-muted); font-weight:700; min-width:65px; display:inline-block;\">" + dateDayLabel + "</span>\n                                <button type=\"button\" class=\"btn btn-ghost\" style=\"color:var(--error); padding:0 0.4rem;\" onclick=\"this.parentElement.remove()\">✕</button>\n                            </div>\n                            ";
        } else {
          return "\n                            <div style=\"display:flex; gap:0.3rem; flex-wrap:wrap; margin-bottom:0.2rem; align-items:center;\">\n                                <input type=\"text\" class=\"form-input routine-period no-arrow\" data-day=\"" + v814 + "\" value=\"" + escapeHtml(pName) + "\" style=\"flex:1.5; padding:0.4rem; min-width:110px;\" placeholder=\"Period (e.g. 1st)\">\n                                <input type=\"text\" class=\"form-input routine-subj no-arrow\" data-day=\"" + v814 + "\" value=\"" + escapeHtml(subjName) + "\" style=\"flex:2; padding:0.4rem; min-width:110px;\" placeholder=\"Subject\">\n                                <input type=\"text\" class=\"form-input routine-time no-arrow\" data-day=\"" + v814 + "\" value=\"" + escapeHtml(timeStr) + "\" style=\"flex:1.2; padding:0.4rem; min-width:90px;\" placeholder=\"Time (e.g. 10:00 AM)\">\n                                <button type=\"button\" class=\"btn btn-ghost\" style=\"color:var(--error); padding:0 0.4rem;\" onclick=\"this.parentElement.remove()\">✕</button>\n                            </div>\n                            ";
        }
      }).join("") + "\n                    </div>\n                </div>\n            ";
    }).join("");
  };
  const v797 = v824 => {
    const v825 = document.getElementById("routine-term");
    const v826 = v824 === "Class" ? ["Regular"] : v796;
    v825.innerHTML = v826.map(v827 => "<option value=\"" + v827 + "\">" + v827 + "</option>").join("");
    document.getElementById("routine-title").value = v824 + " Routine (" + v825.value + ")";
  };
  window._onModalTypeChange = function (v828) {
    state.selectedRoutineType = v828;
    v797(v828);
    const v829 = v828 === "Exam";
    const v830 = document.getElementById("routine-global-time-group");
    if (v830) {
      v830.style.display = v829 ? "block" : "none";
    }
    const v831 = document.getElementById("routine-days-container");
    const v832 = document.getElementById("routine-global-time");
    const v833 = v832 ? v832.value : "";
    if (v831) {
      v831.innerHTML = window._generateDaysHtml(v828, window._currentModalRoutineData, v833);
      if (window.initNepaliDatePicker) {
        window.initNepaliDatePicker(".nepali-date-picker");
      }
    }
  };
  window._onModalTermChange = function (v834) {
    const v835 = document.getElementById("routine-type").value;
    document.getElementById("routine-title").value = v835 + " Routine (" + v834 + ")";
  };
  let v798 = "";
  if (state.selectedRoutineType === "Exam" && v794.routine_data) {
    const v836 = Object.keys(v794.routine_data);
    for (const v837 of v836) {
      const v838 = v794.routine_data[v837] || [];
      for (const v839 of v838) {
        if (v839.includes(" | ")) {
          const v840 = v839.split(" | ");
          if (v840[2]) {
            v798 = v840[2];
            break;
          }
        }
      }
      if (v798) {
        break;
      }
    }
  }
  let v799 = window._generateDaysHtml(state.selectedRoutineType, window._currentModalRoutineData, v798);
  const isAdding = !state.currentRoutine;
  const modalHeading = isAdding ? "Add New " + state.selectedRoutineType + " Routine" : "Edit " + state.selectedRoutineType + " Routine - " + state.selectedRoutineTerm;
  openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">" + modalHeading + "</p>\n        \n        <div style=\"display:none;\">\n            <select id=\"routine-type\" class=\"form-input\" onchange=\"window._onModalTypeChange(this.value)\">\n                " + v795.map(v841 => "<option value=\"" + v841 + "\" " + (v841 === state.selectedRoutineType ? "selected" : "") + ">" + v841 + "</option>").join("") + "\n            </select>\n        </div>\n\n        <div style=\"display:" + (isAdding && state.selectedRoutineType === "Exam" ? "block" : "none") + "; margin-bottom:1rem;\">\n            <label class=\"form-label\">Select Exam Term</label>\n            <select id=\"routine-term\" class=\"form-input\" onchange=\"window._onModalTermChange(this.value)\">\n                " + (state.selectedRoutineType === "Class" ? ["Regular"] : v796).map(v842 => "<option value=\"" + v842 + "\" " + (v842 === state.selectedRoutineTerm ? "selected" : "") + ">" + v842 + "</option>").join("") + "\n            </select>\n        </div>\n\n        <div style=\"display:none;\">\n            <input type=\"text\" id=\"routine-title\" class=\"form-input\" value=\"" + escapeHtml(v794.title || state.selectedRoutineType + " Routine (" + state.selectedRoutineTerm + ")") + "\">\n        </div>\n\n        <div id=\"routine-global-time-group\" style=\"margin-bottom:1rem; display: " + (state.selectedRoutineType === "Exam" ? "block" : "none") + ";\">\n            <label class=\"form-label\">Exam Time</label>\n            <input type=\"text\" id=\"routine-global-time\" class=\"form-input\" value=\"" + escapeHtml(v798) + "\" placeholder=\"e.g. 10:00 AM - 1:00 PM\">\n        </div>\n        \n        <div class=\"form-group\" style=\"margin-bottom:1rem; display:none;\">\n            <label class=\"form-label\">Footer Notice / Remarks</label>\n            <textarea id=\"routine-notice\" class=\"form-input\" rows=\"2\">" + escapeHtml(window._currentModalRoutineData?._notice || "") + "</textarea>\n        </div>\n        \n        <div id=\"routine-days-container\" style=\"max-height:300px; overflow-y:auto; margin-bottom:1rem; padding-right:5px;\">\n            " + v799 + "\n        </div>\n        \n        <button class=\"btn btn-primary btn-block\" onclick=\"window.saveRoutineFromForm('" + v793 + "')\">\n            <i data-lucide=\"check\"></i> Save Routine\n        </button>\n        <button class=\"btn btn-ghost btn-block\" style=\"margin-top:0.5rem\" onclick=\"closeModal()\">Cancel</button>\n    ");
  window.addRoutinePeriod = function (v843) {
    const v844 = document.getElementById("routine-type").value === "Exam";
    const v845 = v843.replace(/ /g, "-");
    const v846 = document.getElementById("periods-" + v845);
    const v847 = document.createElement("div");
    v847.style.display = "flex";
    v847.style.gap = "0.3rem";
    v847.style.flexWrap = "wrap";
    v847.style.marginBottom = "0.3rem";
    v847.style.alignItems = "center";

    if (v844) {
      v847.innerHTML = "\n            <input type=\"text\" class=\"form-input routine-subj\" data-day=\"" + v843 + "\" value=\"\" style=\"flex:2; padding:0.4rem; min-width:100px;\" placeholder=\"Subject\">\n            <input type=\"text\" class=\"form-input routine-date nepali-date-picker\" data-day=\"" + v843 + "\" value=\"\" style=\"flex:1.5; padding:0.4rem; min-width:100px;\" placeholder=\"Date (YYYY-MM-DD)\" onchange=\"window.updateModalDateDay(this)\">\n            <span class=\"routine-day-label\" style=\"font-size:0.7rem; color:var(--text-muted); font-weight:700; min-width:65px; display:inline-block;\"></span>\n            <button type=\"button\" class=\"btn btn-ghost\" style=\"color:var(--error); padding:0 0.4rem;\" onclick=\"this.parentElement.remove()\">✕</button>\n        ";
    } else {
      v847.innerHTML = "\n            <input type=\"text\" class=\"form-input routine-period\" data-day=\"" + v843 + "\" value=\"\" list=\"period-options-list\" style=\"flex:1.5; padding:0.4rem; min-width:110px;\" placeholder=\"Period (e.g. 1st Period)\">\n            <input type=\"text\" class=\"form-input routine-subj\" data-day=\"" + v843 + "\" value=\"\" style=\"flex:2; padding:0.4rem; min-width:110px;\" placeholder=\"Subject\">\n            <input type=\"text\" class=\"form-input routine-time\" data-day=\"" + v843 + "\" value=\"\" style=\"flex:1.2; padding:0.4rem; min-width:90px;\" placeholder=\"Time (e.g. 10:00 AM)\">\n            <button type=\"button\" class=\"btn btn-ghost\" style=\"color:var(--error); padding:0 0.4rem;\" onclick=\"this.parentElement.remove()\">✕</button>\n        ";
    }
    v846.appendChild(v847);
    if (v844 && window.initNepaliDatePicker) {
      window.initNepaliDatePicker(".nepali-date-picker");
    }
  };
  if (window.lucide) {
    lucide.createIcons();
  }
  setTimeout(() => {
    if (window.initNepaliDatePicker) {
      window.initNepaliDatePicker(".nepali-date-picker");
    }
  }, 100);
};
window.saveRoutineFromForm = async function (v848) {
  const v849 = document.getElementById("routine-title").value || "Class Routine";
  const v850 = document.getElementById("routine-type").value;
  const v851 = document.getElementById("routine-global-time") ? document.getElementById("routine-global-time").value : "";
  const v852 = {};
  let v853;
  if (v850 === "Exam") {
    const v854 = Object.keys(window._currentModalRoutineData || {});
    const v855 = v854.some(v856 => ["Sunday", "Monday", "Tuesday"].includes(v856));
    if (v855) {
      v853 = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    } else {
      v853 = Array.from({
        length: 15
      }, (v857, v858) => "Day " + (v858 + 1));
    }
  } else {
    v853 = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  }
  v853.forEach(v859 => {
    const v860 = v859.replace(/ /g, "-");
    const v861 = document.querySelectorAll("#periods-" + v860 + " > div");
    const v862 = [];
    v861.forEach((v863, pIdx) => {
      const v864 = v863.querySelector(".routine-subj");
      if (v864 && v864.value.trim() !== "") {
        let v865 = v864.value.trim();
        if (v850 === "Exam") {
          const v866 = v863.querySelector(".routine-date")?.value.trim() || "";
          if (v866 || v851) {
            v865 += " | " + v866 + " | " + v851;
          }
        } else {
          const pLabel = v863.querySelector(".routine-period")?.value.trim() || ((pIdx + 1) + (pIdx === 0 ? "st" : pIdx === 1 ? "nd" : pIdx === 2 ? "rd" : "th") + " Period");
          const pTime = v863.querySelector(".routine-time")?.value.trim() || "";
          v865 = pLabel + " | " + v865 + " | " + pTime;
        }
        v862.push(v865);
      }
    });
    if (v862.length > 0 || v850 === "Class") {
      v852[v859] = v862;
    }
  });
  const noticeEl = document.getElementById("routine-notice");
  if (noticeEl) {
    v852._notice = noticeEl.value.trim();
  }

  try {
    toast("Saving routine...", 10000);
    const v867 = document.getElementById("routine-term").value;
    const v868 = {
      class: v848,
      teacher_id: window.currentUser?.id,
      title: v849,
      routine_type: v850,
      term: v867,
      routine_data: v852,
      updated_at: new Date().toISOString()
    };
    let v869;
    const {
      data: v870
    } = await v1.from("routines").select("id").eq("class", v848).eq("routine_type", v850).eq("term", v867).limit(1).maybeSingle();
    if (v870) {
      const {
        error: v871
      } = await v1.from("routines").update(v868).eq("id", v870.id);
      v869 = v871;
    } else {
      const {
        error: v872
      } = await v1.from("routines").insert(v868);
      v869 = v872;
    }
    if (v869) {
      throw v869;
    }
    try {
      const isExam = String(v850).toLowerCase() === "exam";
      await v1.from("notifications").insert({
        title: isExam ? `Exam Routine: ${v867} (Class ${v848})` : `New Routine: ${v849 || v848}`,
        body: isExam ? `The ${v867} exam routine for Class ${v848} has been published. Tap to view schedule.` : `A new ${v850} routine has been published for Class ${v848}.`,
        type: "routine",
        target_type: "class",
        target_value: v848
      });
    } catch (v873) {
      console.error("Routine notif err", v873);
    }
    toast("✅ Routine saved and sent to parents!");
    closeModal();
    await logActivity("Updated Routine", "Class: " + v848);
    window.switchView("routine");
  } catch (v874) {
    console.error("saveRoutine error", v874);
    toast("Error saving routine: " + v874.message);
  }
};
window.loadLeaveApplications = async function () {
  try {
    const v875 = window.currentUser?.id;
    const v876 = getTeacherAssignments();
    console.log("[Leave] userId:", v875, "| isAdmin:", v876.isAdmin);
    const {
      data: v877,
      error: v878
    } = await v1.from("leave_applications").select("id, student_id, parent_id, target_teacher_id, start_date, end_date, reason, status, created_at").order("created_at", {
      ascending: false
    });
    if (v878) {
      console.error("[Leave] DB error:", v878.code, v878.message);
      state.leaveApplications = [];
      return;
    }
    console.log("[Leave] Total rows returned from DB:", (v877 || []).length);
    if (v877 && v877.length > 0) {
      console.log("[Leave] First row target_teacher_id:", v877[0].target_teacher_id, "| My userId:", v875);
    }
    const v879 = (v877 || []).map(v880 => ({
      ...v880,
      students: state.students.find(v881 => String(v881.id) === String(v880.student_id)) || null,
      parentName: null
    }));
    if (v876.isAdmin) {
      state.leaveApplications = v879;
    } else if (v875) {
      state.leaveApplications = v879.filter(v882 => String(v882.target_teacher_id) === String(v875));
    } else {
      console.warn("[Leave] currentUser not ready");
      state.leaveApplications = [];
    }
    console.log("[Leave] Final count after filter:", state.leaveApplications.length);
  } catch (v883) {
    console.error("[Leave] Exception:", v883);
    state.leaveApplications = [];
  }
};
window.renderLeaveApps = function () {
  const v884 = document.getElementById("leave-apps-list");
  if (!v884) {
    return;
  }
  if (!state.leaveApplications || state.leaveApplications.length === 0) {
    v884.innerHTML = "\n            <div class=\"empty-state\">\n                <i data-lucide=\"file-check-2\" style=\"opacity:0.3; width:48px; height:48px; margin-bottom:1rem\"></i>\n                <p>No leave applications received yet.</p>\n            </div>";
    lucide.createIcons();
    return;
  }
  v884.innerHTML = state.leaveApplications.map(v885 => {
    const v886 = v885.students || {
      name: "Unknown",
      roll: "?",
      class: "?"
    };
    const v887 = v885.status === "Approved" ? "#10b981" : v885.status === "Rejected" ? "#ef4444" : "#f59e0b";
    const v888 = v885.status === "Pending";
    return "\n            <div class=\"card\" style=\"padding:1.25rem; margin-bottom:1rem; border-left: 4px solid " + v887 + "\">\n                <div style=\"display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.75rem;\">\n                    <div>\n                        <h3 style=\"font-size:1rem; margin-bottom:0.2rem;\">" + escapeHtml(v886.name) + "</h3>\n                        <p style=\"font-size:0.75rem; color:var(--text-muted); font-weight:700;\">Roll " + v886.roll + " &bull; " + v886.class + "</p>\n                    </div>\n                    <span style=\"background:" + v887 + "22; color:" + v887 + "; padding:0.25rem 0.6rem; border-radius:1rem; font-size:0.7rem; font-weight:800; text-transform:uppercase;\">" + v885.status + "</span>\n                </div>\n                \n                <div style=\"background:#f8fafc; padding:0.75rem; border-radius:0.5rem; margin-bottom:1rem;\">\n                    <p style=\"font-size:0.85rem; font-weight:700; margin-bottom:0.25rem;\">\n                        <i data-lucide=\"calendar\" style=\"width:12px; height:12px; vertical-align:middle; margin-right:4px;\"></i>\n                        " + formatDateLabel(v885.start_date) + " to " + formatDateLabel(v885.end_date) + "\n                    </p>\n                    <p style=\"font-size:0.85rem; line-height:1.4; color:var(--text-main);\">" + escapeHtml(v885.reason) + "</p>\n                </div>\n\n                <div style=\"display:flex; justify-content:space-between; align-items:center;\">\n                    <span style=\"font-size:0.7rem; color:var(--text-muted);\">By: " + escapeHtml(v885.parentName || "Parent") + "</span>\n                    <div style=\"display:flex; gap:0.5rem;\">\n                    " + (v888 ? "\n                        <button class=\"btn btn-secondary btn-sm\" style=\"color:#10b981; background:#dcfce7; border:none; padding:0.4rem 0.75rem;\" onclick=\"window.updateLeaveStatus('" + v885.id + "', 'Approved')\">Approve</button>\n                        <button class=\"btn btn-secondary btn-sm\" style=\"color:#ef4444; background:#fee2e2; border:none; padding:0.4rem 0.75rem;\" onclick=\"window.updateLeaveStatus('" + v885.id + "', 'Rejected')\">Reject</button>\n                    " : "") + "\n                    <button class=\"btn btn-secondary btn-sm\" style=\"color:#94a3b8; background:#f1f5f9; border:none; padding:0.4rem 0.6rem;\" onclick=\"window.deleteLeaveApp('" + v885.id + "')\" title=\"Delete\"><i data-lucide=\"trash-2\" style=\"width:14px;height:14px\"></i></button>\n                    </div>\n                </div>\n            </div>\n        ";
  }).join("");
  lucide.createIcons();
};
window.updateLeaveStatus = async function (v889, v890) {
  try {
    toast("Marking as " + v890 + "...");
    const {
      error: v891
    } = await v1.from("leave_applications").update({
      status: v890
    }).eq("id", v889);
    if (v891) {
      throw v891;
    }
    toast("✅ Application " + v890 + "!");
    await logActivity("Updated Leave App", "Status: " + v890);
    await window.loadLeaveApplications();
    window.renderLeaveApps();
  } catch (v892) {
    console.error("updateLeaveStatus error", v892);
    toast("Error updating application status");
  }
};
window.deleteLeaveApp = async function (v893) {
  if (!confirm("Delete this leave application? This cannot be undone.")) {
    return;
  }
  try {
    toast("Deleting...");
    const {
      error: v894
    } = await v1.from("leave_applications").delete().eq("id", v893);
    if (v894) {
      throw v894;
    }
    toast("✅ Application deleted.");
    await logActivity("Deleted Leave App", "ID: " + v893);
    await window.loadLeaveApplications();
    window.renderLeaveApps();
  } catch (v895) {
    console.error("deleteLeaveApp error", v895);
    toast("Error deleting application");
  }
};
window.updateLeaveStatusFromProfile = async function (v896, v897, v898) {
  try {
    toast("Marking as " + v897 + "...");
    const {
      error: v899
    } = await v1.from("leave_applications").update({
      status: v897
    }).eq("id", v896);
    if (v899) {
      throw v899;
    }
    toast("✅ Application " + v897 + "!");
    await logActivity("Updated Leave App", "Status: " + v897);
    await window.loadLeaveApplications();
    renderStudentDetail(v898);
  } catch (v900) {
    console.error("updateLeaveStatusFromProfile error", v900);
    toast("Error updating application status");
  }
};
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
  if (!window.currentUser) {
    return;
  }
  try {
    const v901 = window.currentUser?.id;
    const v902 = getTeacherAssignments();
    const {
      count: v903,
      error: v904
    } = await v1.from("messages").select("*", {
      count: "exact",
      head: true
    }).eq("recipient_id", v901).eq("is_read", false);
    if (!v904) {
      const v908 = document.getElementById("badge-messages");
      if (v908) {
        v908.textContent = v903 > 0 ? v903 > 9 ? "9+" : v903 : "";
        v908.style.display = v903 > 0 ? "block" : "none";
      }
    }
    let v905 = v1.from("leave_applications").select("*", {
      count: "exact",
      head: true
    }).eq("status", "Pending");
    if (!v902.isAdmin) {
      const v909 = v902.assignments.map(v911 => v911.className);
      const v910 = state.students.filter(v912 => v909.includes(v912.class)).map(v913 => v913.id);
      if (v910.length > 0) {
        v905 = v905.in("student_id", v910);
      } else {
        const v914 = document.getElementById("badge-leave");
        if (v914) {
          v914.style.display = "none";
        }
        return;
      }
    }
    const {
      count: v906,
      error: v907
    } = await v905;
    if (!v907) {
      const v915 = document.getElementById("badge-leave");
      if (v915) {
        v915.textContent = v906 > 0 ? v906 > 9 ? "9+" : v906 : "";
        v915.style.display = v906 > 0 ? "block" : "none";
      }
    }

    // Teacher Header Status Bar Bell Badge calculation
    const lastNotifRead = localStorage.getItem("last_read_teacher_notif_" + v901) || "1970-01-01";
    const { data: recentNotifs } = await v1.from("notifications")
      .select("id, type, target_type, target_value, created_at")
      .gt("created_at", lastNotifRead)
      .limit(30);

    const teacherClasses = (v902.assignments || []).map(a => a.className);
    const unreadNotifs = (recentNotifs || []).filter(n => isNotificationTargetedToTeacher(n, v901, teacherClasses));

    const totalTeacherAlerts = (v903 || 0) + (v906 || 0) + (unreadNotifs.length || 0);
    const teacherBellBadge = document.getElementById("teacher-notif-badge");
    if (teacherBellBadge) {
      teacherBellBadge.style.display = totalTeacherAlerts > 0 ? "block" : "none";
    }
  } catch (v916) {
    console.warn("updateNotificationBadges error", v916);
  }
}

window.openTeacherNotificationsFeed = async function () {
  openModal("<div style=\"padding:2rem;text-align:center;\"><div class=\"spinner\"></div><p style=\"margin-top:1rem;color:var(--text-muted)\">Loading notifications...</p></div>");
  try {
    const teacherId = window.currentUser?.id;
    const v902 = getTeacherAssignments();
    const teacherClasses = (v902.assignments || []).map(a => a.className);

    const [{ data: notifData, error: notifErr }, { data: noticesData }] = await Promise.all([
      v1.from("notifications").select("*").order("created_at", { ascending: false }).limit(40),
      v1.from("notices").select("id, title, body, created_at").eq("is_active", true).order("created_at", { ascending: false }).limit(15)
    ]);
    if (notifErr) throw notifErr;

    const mappedNotices = (noticesData || []).map(n => ({
      id: "notice-" + n.id,
      title: n.title || "School Notice",
      body: n.body || "",
      type: "notice",
      created_at: n.created_at
    }));
    const notifCombined = [
      ...(notifData || []).filter(n => isNotificationTargetedToTeacher(n, teacherId, teacherClasses)),
      ...mappedNotices
    ].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    const filteredNotifs = notifCombined.slice(0, 40);

    localStorage.setItem("last_read_teacher_notif_" + teacherId, new Date().toISOString());
    window.updateNotificationBadges();

    let html = `
      <div style="padding:0.5rem;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.25rem;padding-right:3rem;gap:0.5rem;">
          <div style="display:flex;align-items:center;gap:0.5rem;">
            <div style="background:#eef2ff;color:var(--primary);width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
              <i data-lucide="bell" style="width:20px;height:20px;"></i>
            </div>
            <h2 style="font-size:1.1rem;font-weight:800;margin:0;">Staff Notifications</h2>
          </div>
          <button class="btn btn-sm btn-ghost" onclick="window.markAllTeacherNotifsRead()" style="font-size:0.75rem; color:var(--primary); font-weight:700; flex-shrink:0;">Mark all read</button>
        </div>
    `;

    if (!filteredNotifs || filteredNotifs.length === 0) {
      html += `<p style="text-align:center;color:var(--text-muted);padding:2rem;">No recent notifications.</p>`;
    } else {
      html += `<div style="max-height:60vh;overflow-y:auto;padding-right:0.5rem;display:flex;flex-direction:column;gap:0.75rem;">` +
        filteredNotifs.map(item => {
          let icon = "bell";
          let color = "var(--primary)";
          let actionBtn = "";

          if (item.type === "notice") {
            icon = "megaphone";
            color = "#f59e0b";
          } else if (item.type === "routine" || item.type === "exam") {
            icon = "calendar";
            color = "#0284c7";
            actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); window.switchView('routine')" style="padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px; margin-top:0.4rem;">View Routine</button>`;
          } else if (item.type === "leave") {
            icon = "file-text";
            color = "#8b5cf6";
            actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); window.switchView('leave')" style="padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px; margin-top:0.4rem;">View Leave</button>`;
          } else if (item.type === "message") {
            icon = "mail";
            color = "#10b981";
            actionBtn = `<button class="btn btn-xs btn-primary" onclick="window.closeModal(); window.switchView('messages')" style="padding:0.2rem 0.6rem; font-size:0.7rem; border-radius:6px; margin-top:0.4rem;">View Message</button>`;
          }

          const createdDate = item.created_at ? item.created_at.split("T")[0] : "";
          const timeStr = item.created_at ? new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "";
          const dateLabel = (window.formatDateLabel ? window.formatDateLabel(createdDate) : createdDate) + " " + timeStr;

          return `
            <div class="card" style="padding:0.9rem; border-left:4px solid ${color};">
              <div style="display:flex; gap:0.75rem; align-items:flex-start;">
                <div style="background:#f1f5f9; color:${color}; width:32px; height:32px; border-radius:8px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                  <i data-lucide="${icon}" style="width:16px; height:16px;"></i>
                </div>
                <div style="flex:1;">
                  <div style="font-size:0.85rem; font-weight:800; color:var(--text-main); margin-bottom:0.2rem;">${escapeHtml(item.title)}</div>
                  <div style="font-size:0.8rem; color:var(--text-muted); line-height:1.4;">${escapeHtml(item.body || item.content || "")}</div>
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-top:0.5rem;">
                    <span style="font-size:0.68rem; color:var(--text-muted);">${dateLabel}</span>
                    ${actionBtn}
                  </div>
                </div>
              </div>
            </div>
          `;
        }).join("") + `</div>`;
    }

    html += `</div>`;
    openModal(html);
    if (window.lucide) lucide.createIcons();
  } catch (err) {
    console.error("openTeacherNotificationsFeed error:", err);
    openModal("<div style=\"padding:2rem;text-align:center;color:var(--error)\">Failed to load notifications. Please check connection.</div>");
  }
};

window.markAllTeacherNotifsRead = function () {
  if (window.currentUser) {
    localStorage.setItem("last_read_teacher_notif_" + window.currentUser.id, new Date().toISOString());
    window.updateNotificationBadges();
    window.closeModal();
    toast("Notifications marked as read");
  }
};

window.initNotificationSubscription = function () {
  if (!ENABLE_REALTIME) {
    return;
  }
  if (state.notifChannel) {
    v1.removeChannel(state.notifChannel);
  }
  state.notifChannel = v1.channel("notification-updates")
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "messages"
    }, v917 => {
      const v918 = v917.new;
      const v902 = getTeacherAssignments();
      const teacherClasses = v902.isAdmin ? CLASS_OPTIONS : (v902.assignments || []).map(a => a.className);
      const isTargeted = isNotificationTargetedToTeacher({ ...v918, type: "message" }, window.currentUser?.id, teacherClasses, v902.isAdmin);
      if (isTargeted) {
        showSystemStatusBarNotification({
          title: "✉️ New Message: " + (v918.subject || "Holy Garden"),
          body: v918.body || "",
          tag: "msg-" + v918.id,
          data: { actionType: "message", id: v918.id }
        });
        toast("🔔 New Message: " + (v918.subject || "No Subject"));
      }
      window.updateNotificationBadges();
    })
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "notifications"
    }, payload => {
      const newNotif = payload.new;
      const v902 = getTeacherAssignments();
      const teacherClasses = v902.isAdmin ? CLASS_OPTIONS : (v902.assignments || []).map(a => a.className);
      if (isNotificationTargetedToTeacher(newNotif, window.currentUser?.id, teacherClasses, v902.isAdmin)) {
        showSystemStatusBarNotification({
          title: newNotif.title || "Holy Garden Notification",
          body: newNotif.body || "",
          tag: "notif-" + newNotif.id,
          data: { actionType: newNotif.type || "info", id: newNotif.id }
        });
        toast("🔔 " + (newNotif.title || "New notification received"));
      }
      window.updateNotificationBadges();
    })
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "notices"
    }, payload => {
      const notice = payload.new;
      if (notice && notice.is_active !== false) {
        showSystemStatusBarNotification({
          title: "📢 School Notice: " + (notice.title || "Announcement"),
          body: notice.body || "",
          tag: "notice-" + notice.id,
          data: { actionType: "notice", id: notice.id }
        });
        toast("🔔 New Notice: " + (notice.title || "Announcement"));
        window.updateNotificationBadges();
      }
    })
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "messages"
    }, v920 => {
      if (v920.event !== "INSERT") {
        window.updateNotificationBadges();
      }
    })
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "leave_applications"
    }, v921 => {
      window.updateNotificationBadges();
    })
    .subscribe();

  window.updateNotificationBadges();
  requestNotificationPermission();

  initNotificationTapListener((extra) => {
    if (extra?.actionType === "message") {
      if (typeof window.switchView === "function") window.switchView("messages");
    } else {
      if (typeof window.openTeacherNotificationsFeed === "function") {
        window.openTeacherNotificationsFeed();
      }
    }
  });
};

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && window.currentUser) {
    if (!state.notifChannel) {
      window.initNotificationSubscription();
    }
    window.updateNotificationBadges();
  }
});
window.onCasConfigurationChange = async function (v922, v923 = true) {
  const pickerEl = document.getElementById("cas-term-picker");
  const topTermEl = document.getElementById("cas-term");
  const v924 = pickerEl?.value || topTermEl?.value || "First Term";
  if (topTermEl && pickerEl && topTermEl.value !== pickerEl.value) {
    topTermEl.value = pickerEl.value;
  }
  const v925 = parseInt(document.getElementById("cas-week-picker")?.value || "1", 10);
  if (typeof window.fetchAndRenderWeeklyRubric === 'function') {
    await window.fetchAndRenderWeeklyRubric(v922, v924, v925, v923);
  }
};
window.selectRubricValue = function (v926, v927) {
  const v928 = v926.closest(".rubric-btn-group");
  v928.querySelectorAll(".r-btn").forEach(v929 => {
    v929.classList.remove("active");
    v929.style.background = "white";
    v929.style.color = "#475569";
    v929.style.borderColor = "#cbd5e1";
  });
  v926.classList.add("active");
  if (v927 === 1) {
    v926.style.background = "#dc2626";
    v926.style.color = "white";
    v926.style.borderColor = "#dc2626";
  } else if (v927 === 2) {
    v926.style.background = "#ea580c";
    v926.style.color = "white";
    v926.style.borderColor = "#ea580c";
  } else if (v927 === 3) {
    v926.style.background = "#eab308";
    v926.style.color = "white";
    v926.style.borderColor = "#eab308";
  } else if (v927 === 4) {
    v926.style.background = "#16a34a";
    v926.style.color = "white";
    v926.style.borderColor = "#16a34a";
  }
};
window.exportStudentTermCas = async function (v981) {
  const v982 = document.getElementById("cas-term-picker").value;
  const v983 = (window.state?.students || []).find(v984 => v984.id === v981);
  if (!v983) {
    return;
  }
  toast("Fetching CAS data for export...");
  try {
    const {
      data: v985,
      error: v986
    } = await v1.from("cas_weekly_logs").select("*").eq("student_id", v981).eq("term_id", v982).order("week_number", {
      ascending: true
    });
    if (v986) {
      throw v986;
    }
    if (!v985 || v985.length === 0) {
      toast("No CAS logs found for this term.");
      return;
    }
    const v987 = [];
    const v988 = [];
    Object.keys(window.CAS_CRITERIA).forEach(v992 => {
      window.CAS_CRITERIA[v992].forEach(v993 => {
        v988.push({
          id: v993.id,
          label: v992.toUpperCase() + ": " + v993.label
        });
      });
    });
    v985.forEach(v994 => {
      let v995 = {};
      if (v994.rubric_data) {
        try {
          const v997 = atob(v994.rubric_data);
          v995 = JSON.parse(v997);
        } catch (v998) {
          v995 = v994.rubric_data;
        }
      }
      const v996 = {
        Week: "Week " + v994.week_number
      };
      v988.forEach(v999 => {
        v996[v999.label] = v995[v999.id] || "—";
      });
      v987.push(v996);
    });
    const v989 = XLSX.utils.json_to_sheet(v987);
    const v990 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(v990, v989, "CAS Rubrics");
    const v991 = "CAS_" + v983.name.replace(/\s+/g, "_") + "_" + v982.replace(/\s+/g, "_") + "_" + getLocalToday() + ".xlsx";
    await window.saveExcel(v990, v991);
  } catch (v1000) {
    console.error("exportStudentTermCas error", v1000);
    toast("Export failed: " + v1000.message);
  }
};
if (!window._logoutWrapped) {
  window._logoutWrapped = true;
  const originalLogout = window.logout;
  window.logout = async function () {
    try {
      v1.removeAllChannels();
      state.notifChannel = null;
    } catch (v1001) {}
    if (typeof originalLogout === "function") {
      await originalLogout();
    } else {
      try {
        await Promise.race([v1.auth.signOut(), new Promise(v1002 => setTimeout(v1002, 1500))]).catch(v1003 => console.warn("Background sign out error", v1003));
      } catch (v1004) {}
      window.location.href = "login.html";
    }
  };
}

/* ─────────────────────────────────────────────────────────────────────────────
   GLM 5.2 AI REPORT MODAL — Teacher Portal
   Self-contained, no external module dependency.
   Called by:
     • window.openAIReportModal(studentId)
     • window.openDirectAIReportModal(studentId)   (alias for legacy callers)
   ───────────────────────────────────────────────────────────────────────────── */
const NEPALI_MONTHS_TEACHER = [
  "Baishakh","Jestha","Asar","Shrawan","Bhadra","Ashwin",
  "Kartik","Mangsir","Poush","Magh","Falgun","Chaitra"
];

function _openGLMReportModal(studentId) {
  const student = state.students.find(s => s.id === studentId);
  if (!student) { toast("Student not found."); return; }

  openModal(`
    <div class="modal-handle"></div>
    <div style="text-align:center; margin-bottom:1.25rem;">
      <div style="background:linear-gradient(135deg,#4f46e5,#7c3aed);width:52px;height:52px;border-radius:14px;display:inline-flex;align-items:center;justify-content:center;color:white;margin-bottom:0.75rem;box-shadow:0 4px 14px rgba(79,70,229,0.35);">
        <i data-lucide="sparkles" style="width:26px;height:26px;"></i>
      </div>
      <h2 style="color:var(--primary);margin-bottom:0.25rem;font-size:1.15rem;">AI Student Report (GLM 5.2)</h2>
      <p style="font-size:0.82rem;color:var(--text-muted);">${escapeHtml(student.name)} &bull; Class: ${escapeHtml(student.class || "—")}</p>
    </div>

    <div class="form-group">
      <label class="form-label">Report Type</label>
      <select id="glm-report-type" class="form-input" onchange="window._glmUpdatePeriods()">
        <option value="monthly">Monthly Report (मासिक प्रतिवेदन)</option>
        <option value="trimestral">Trimestral / Term Report (त्रैमासिक प्रतिवेदन)</option>
      </select>
    </div>

    <div class="form-group">
      <label class="form-label">Select Period</label>
      <select id="glm-report-period" class="form-input"></select>
    </div>

    <button id="btn-glm-gen" class="btn btn-primary btn-block"
      style="background:linear-gradient(135deg,#4f46e5,#7c3aed);border:none;padding:0.8rem;font-weight:700;font-size:0.95rem;margin-top:0.5rem;"
      onclick="window._glmGenerate('${studentId}')">
      <i data-lucide="sparkles" style="width:17px;height:17px;margin-right:6px;color:#facc15;"></i>
      Generate AI Progress Report
    </button>

    <div id="glm-report-out" style="display:none;margin-top:1.5rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;">
        <p style="font-weight:800;font-size:0.85rem;margin:0;">Generated Report:</p>
        <div style="display:flex;gap:0.5rem;">
          <button class="btn btn-secondary" style="padding:0.35rem 0.75rem;font-size:0.75rem;" onclick="window._glmCopyReport()">
            <i data-lucide="copy" style="width:13px;height:13px;margin-right:4px;"></i>Copy
          </button>
          <button class="btn btn-primary" style="padding:0.35rem 0.75rem;font-size:0.75rem;background:linear-gradient(135deg,#4f46e5,#7c3aed);border:none;font-weight:700;" onclick="window._glmSaveReport('${studentId}')">
            <i data-lucide="send" style="width:13px;height:13px;margin-right:4px;"></i>Send to Parent Portal
          </button>
        </div>
      </div>
      <div id="glm-report-body"
        style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:1rem;font-size:0.83rem;line-height:1.7;max-height:350px;overflow-y:auto;text-align:left;white-space:pre-wrap;">
      </div>
    </div>
  `);
  lucide.createIcons();
  window._glmUpdatePeriods();
}

window.openAIReportModal       = _openGLMReportModal;
window.openDirectAIReportModal = _openGLMReportModal;

window._glmUpdatePeriods = function () {
  const type   = document.getElementById("glm-report-type")?.value || "monthly";
  const select = document.getElementById("glm-report-period");
  if (!select) return;
  select.innerHTML = "";
  const items = type === "monthly"
    ? NEPALI_MONTHS_TEACHER
    : ["First Mid Term","First Term","Second Mid Term","Second Term","Third Mid Term","Final Term"];
  items.forEach(v => {
    const o = document.createElement("option");
    o.value = v; o.textContent = v;
    select.appendChild(o);
  });
};

window._glmGenerate = async function (studentId) {
  const reportType = document.getElementById("glm-report-type")?.value || "monthly";
  const period     = document.getElementById("glm-report-period")?.value;
  const btn        = document.getElementById("btn-glm-gen");
  const outDiv     = document.getElementById("glm-report-out");
  const bodyDiv    = document.getElementById("glm-report-body");
  if (!period) { toast("Please select a period."); return; }

  const student = state.students.find(s => s.id === studentId);
  if (!student) { toast("Student not found."); return; }

  window._glmLastPeriod = period;

  if (btn) { btn.disabled = true; btn.textContent = "⏳ Generating..."; }
  if (outDiv) outDiv.style.display = "none";
  toast("Fetching student data...", 2000);

  try {
    // ── Parallel data fetch ──────────────────────────────────────────────────
    const [attRes, marksRes, hwRes] = await Promise.all([
      v1.from("attendance").select("status,date").eq("student_id", studentId),
      v1.from("marks").select("subject,value,term,theory_marks,practical_marks").eq("student_id", studentId),
      v1.from("hw_status").select("status,homework(subject,task,date)").eq("student_id", studentId)
    ]);

    // ── Attendance summary ───────────────────────────────────────────────────
    const att = attRes.data || [];
    const normalizedAtt = att.map(r => window.normalizeAttendanceRecord ? window.normalizeAttendanceRecord(r) : r).filter(Boolean);
    const attStats = normalizedAtt.reduce((a, r) => {
      const st = r.status || "P";
      if (st === "P") a.p++;
      else if (st === "A") a.a++;
      else if (st === "L") a.l++;
      return a;
    }, { p: 0, a: 0, l: 0 });
    const attTotal = attStats.p + attStats.a + attStats.l;
    const attRate  = attTotal ? Math.round(attStats.p / attTotal * 100) : 0;

    // ── Monthly attendance breakdown ─────────────────────────────────────────
    const monthlyAtt = {};
    normalizedAtt.forEach(r => {
      const label = r.monthName || "Other";
      if (!monthlyAtt[label]) monthlyAtt[label] = { p: 0, a: 0, l: 0 };
      const st = r.status || "P";
      if (st === "P") monthlyAtt[label].p++;
      else if (st === "A") monthlyAtt[label].a++;
      else if (st === "L") monthlyAtt[label].l++;
    });
    const monthlyAttStr = Object.entries(monthlyAtt)
      .map(([m, s]) => `  • ${m}: ${s.p} Present / ${s.a} Absent / ${s.l} Late`)
      .join("\n") || "  No monthly data.";

    // ── Marks summary with exact Full Marks and % Grade ───────────────────────
    const marks = marksRes.data || [];
    const marksStr = marks.length
      ? marks.map(m => {
          const val = parseFloat(m.value ?? (m.theory_marks ?? 0));
          const isMid = (m.term || "").toLowerCase().includes("mid");
          const fmObj = window.getSubjectFullMarks ? (isMid ? window.getMidTermSubjectFullMarks(m.subject, student.class, m) : window.getSubjectFullMarks(m.subject, student.class, m)) : { thFull: isMid ? 50 : 100, prFull: 0 };
          const fm = (typeof fmObj === 'object' ? ((fmObj.thFull || 0) + (fmObj.prFull || 0)) : parseFloat(fmObj)) || (isMid ? 50 : 100);
          const pct = Math.round((val / fm) * 100);
          const gradeObj = window.getGradeFromPercentage ? window.getGradeFromPercentage(pct) : null;
          const grade = gradeObj ? gradeObj.grade : (pct >= 90 ? "A+" : pct >= 80 ? "A" : pct >= 70 ? "B+" : pct >= 60 ? "B" : pct >= 50 ? "C+" : pct >= 40 ? "C" : pct >= 35 ? "D" : "NG");
          return `  • ${m.subject} [${m.term}]: Score ${val} / ${fm} Full Marks (${pct}% - Grade ${grade})`;
        }).join("\n")
      : "  No marks records found.";

    // ── Homework per-subject completion ──────────────────────────────────────
    const hwRows   = hwRes.data || [];
    const hwStats  = {};
    hwRows.forEach(r => {
      const subj = r.homework?.subject || "General";
      if (!hwStats[subj]) hwStats[subj] = { done: 0, incomplete: 0, notDone: 0, total: 0 };
      hwStats[subj].total++;
      const st = (r.status || "").toUpperCase();
      if (st === "DONE") hwStats[subj].done++;
      else if (st === "INCOMPLETE") hwStats[subj].incomplete++;
      else hwStats[subj].notDone++;
    });
    const hwStr = Object.entries(hwStats)
      .map(([s, h]) => `  • ${s}: Done=${h.done}, Incomplete=${h.incomplete}, Not Done=${h.notDone} (of ${h.total})`)
      .join("\n") || "  No homework records found.";

    // ── Build GLM prompt ─────────────────────────────────────────────────────
    const prompt = `You are a professional educational report writer for Holy Garden English Secondary School, Byasi, Bhaktapur-2, Nepal.

Generate a comprehensive ${reportType} performance report for the following student. Write ENTIRELY in the Nepali language. Use a warm, constructive, and professional tone suitable for parents.

STUDENT INFORMATION:
  Name    : ${student.name}
  Class   : ${student.class || "—"}
  Roll No : ${student.roll || "—"}
  Report Period : ${period}

OVERALL ATTENDANCE:
  Present Days = ${attStats.p}, Absent Days = ${attStats.a}, Late Days = ${attStats.l} — Total Days = ${attTotal} — Attendance Rate: ${attRate}%

MONTHLY ATTENDANCE BREAKDOWN (NEPALI MONTHS):
${monthlyAttStr}

SUBJECT-WISE ACADEMIC MARKS:
${marksStr}

SUBJECT-WISE HOMEWORK COMPLETION & WORK ETHIC:
${hwStr}

CRITICAL RULES FOR PERFORMANCE EVALUATION:
1. STRICT FULL MARKS EVALUATION RULE:
   - Drawing, G.K., Moral Education, Computer, Oral, Rhymes, Hygiene, Conversation, Dictation, Handwriting, Local Subject, and Creative Arts MUST ALWAYS BE EVALUATED OUT OF 25 FULL MARKS across all terms!
   - A score of 20 out of 25 is 80% (Grade A - Excellent). It is OUT OF 25, NOT OUT OF 50 OR 100!
   - A score of 22 out of 25 is 88% (Grade A - Excellent). It is OUT OF 25, NOT OUT OF 50 OR 100!
   - A score of 24 out of 25 is 96% (Grade A+ - Outstanding). It is OUT OF 25, NOT OUT OF 50 OR 100!
   - Core academic subjects (Math, English, Science, Nepali, Social) are out of 50 in Mid Terms and 100 in Terminal Exams.
   - DO NOT RE-CALCULATE FULL MARKS OR ASSUME ANY SUBJECT IS OUT OF 50 IF IT IS STATED OUT OF 25! Evaluate student standing STRICTLY by the calculated Percentage (%) and Grade provided in the payload!

2. ATTENDANCE ACCURACY RULE:
   - Use the EXACT attendance numbers provided above (Present: ${attStats.p}, Absent: ${attStats.a}, Late: ${attStats.l}, Attendance Rate: ${attRate}%).
   - Praise regularity if attendance rate >= 85%. If rate < 75%, advise parent support.
   - Mention specific Nepali months (Baisakh, Jestha, Ashadh, Shrawan, Bhadra, etc.) from the breakdown above.

REPORT SECTIONS REQUIRED (WRITE ALL IN NEPALI):
1. कार्यकारी सारांश (Executive Summary — overall student standing & conduct)
2. शैक्षणिक प्रदर्शन विश्लेषण (Academic Performance — subject-by-subject evaluation using exact scores and grades)
3. गृहकार्य अनुशासन (Homework Discipline & Work Ethic — per-subject completion analysis)
4. उपस्थिति र अनुशासन समीक्षा (Attendance & Punctuality Review — exact days present/absent and monthly trend)
5. प्रमुख शक्तिहरू र सुधारका क्षेत्रहरू (Key Strengths & Growth Opportunities)
6. शिक्षक र अभिभावकका लागि सिफारिसहरू (Practical Actionable Recommendations for parents)

Keep the tone encouraging, positive, and constructive. Write pure Nepali text without any markdown bolding symbols (**).`;

    // ── Call GLM API via authenticated Edge Function proxy with model fallback ──
    toast("Calling GLM 5.2 AI model...", 3000);
    const MODELS = ["glm-4-flash-250414", "glm-4.7-flash", "glm-4-flash"];

    let lastErr = null;
    let reportText = "";

    for (const model of MODELS) {
      try {
        const json = await callGlmCompletion({
          model,
          messages: [
            { role: "system", content: "You are an AI Educational Consultant generating official student academic reports for Holy Garden English Secondary School, Nepal." },
            { role: "user", content: prompt }
          ],
          temperature: 0.7
        });
        reportText = json.choices?.[0]?.message?.content || "";
        if (!reportText) throw new Error("Empty response from GLM.");
        console.log(`✅ GLM report generated using model: ${model}`);
        break;
      } catch (err) {
        lastErr = err;
        if (err.message && (err.message.toLowerCase().includes("model") || err.message.toLowerCase().includes("unknown") || err.message.includes("400") || err.message.includes("404"))) {
          console.warn(`Model ${model} failed, trying fallback...`);
          continue;
        }
        throw err;
      }
    }

    if (!reportText) throw lastErr || new Error("All GLM API endpoints failed.");

    // ── Display ──────────────────────────────────────────────────────────────
    window._glmLastReport     = reportText;
    window._glmLastStudentId  = studentId;
    window._glmLastReportType = reportType;

    if (bodyDiv) bodyDiv.textContent = reportText;
    if (outDiv)  outDiv.style.display = "block";
    toast("Report generated successfully!", 2500);

  } catch (err) {
    console.error("GLM Report Error:", err);
    toast("Error: " + (err.message || err), 5000);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i data-lucide="sparkles" style="width:17px;height:17px;margin-right:6px;color:#facc15;"></i> Generate AI Progress Report`;
      lucide.createIcons();
    }
  }
};

window._glmCopyReport = function () {
  const text = window._glmLastReport;
  if (!text) { toast("No report to copy."); return; }
  navigator.clipboard?.writeText(text).then(() => toast("Report copied!")).catch(() => {
    const el = document.createElement("textarea");
    el.value = text;
    document.body.appendChild(el); el.select();
    document.execCommand("copy");
    document.body.removeChild(el);
    toast("Report copied!");
  });
};

window._glmSaveReport = async function (studentId) {
  const text = window._glmLastReport;
  if (!text) { toast("No report to send."); return; }
  const student = state.students.find(s => s.id === studentId);
  const studentName = student ? student.name : "Student";
  const period = window._glmLastPeriod || "Progress Report";

  try {
    toast("Sending AI report to Parent Portal...", 3000);

    // 1. Save to ai_reports table (matches schema.sql: no teacher_id column)
    try {
      await v1.from("ai_reports").insert({
        student_id: studentId,
        report_type: window._glmLastReportType || "monthly",
        report_content: text,
        period: period
      });
    } catch (e) {
      console.warn("ai_reports save note:", e);
    }

    // 2. Insert into messages table for Parent Portal Notices!
    const reportSubj = `📊 AI Progress Report — ${studentName} (${period})`;
    const { error: msgErr } = await v1.from("messages").insert({
      sender_id: window.currentUser?.id || null,
      target_type: "individual",
      target_value: studentId,
      recipient_id: studentId,
      subject: reportSubj,
      body: text
    });

    if (msgErr) throw msgErr;

    try {
      await v1.from("notifications").insert({
        title: reportSubj,
        body: text.slice(0, 180),
        type: "message",
        target_type: "individual",
        target_value: studentId
      });
    } catch (_) {}

    toast("🚀 AI Progress Report sent to Parent Portal message section!", 4000);
  } catch (err) {
    console.error("Save & send error:", err);
    toast("Error sending report to parent: " + (err.message || err), 4000);
  }
};


window.saveAIReport = async function (v1037) {
  if (!window.currentGeneratedAIReport) {
    return;
  }
  const saveBtn = document.getElementById("btn-save-ai");
  try {
    toast("Saving report...");
    if (saveBtn) saveBtn.disabled = true;
    const {
      error: v1038
    } = await v1.from("ai_reports").insert({
      student_id: v1037,
      report_type: window.currentGeneratedAIReportType,
      report_content: window.currentGeneratedAIReport
    });
    if (v1038) {
      throw v1038;
    }
    const repSubject = window.currentGeneratedAIReportType + " Progress Report";
    const {
      error: v1039
    } = await v1.from("messages").insert({
      sender_id: window.currentUser?.id || null,
      target_type: "individual",
      target_value: v1037,
      recipient_id: v1037,
      subject: repSubject,
      body: window.currentGeneratedAIReport
    });
    if (v1039) {
      console.warn("Failed to send to parent portal", v1039);
    } else {
      try {
        await v1.from("notifications").insert({
          title: repSubject,
          body: String(window.currentGeneratedAIReport || "").slice(0, 180),
          type: "message",
          target_type: "individual",
          target_value: v1037
        });
      } catch (_) {}
    }
    toast("✅ Report saved successfully and sent to parent portal!");
    closeModal();
  } catch (v1040) {
    toast("Error saving report: " + v1040.message);
    if (saveBtn) saveBtn.disabled = false;
  }
};
window.initTeacherCASData = function () {
  const v1041 = document.getElementById("cas-class");
  if (v1041) {
    const v1042 = window.getTeacherAssignments();
    const v1043 = v1042.isAdmin ? window.CLASS_OPTIONS : v1042.assignments.map(v1045 => v1045.className);
    const v1044 = v1043.filter(v1046 => v1046.match(/grade\s*[1-5]$/i) || v1046.match(/^class\s*[1-5]$/i) || ["PG", "Nursery", "LKG", "UKG"].includes(v1046));
    v1041.innerHTML = "<option value=\"\">-- Class --</option>" + v1044.map(v1047 => "<option value=\"" + escapeHtml(v1047) + "\">" + escapeHtml(v1047) + "</option>").join("");
  }
};
window.onTeacherCasClassChange = function () {
  const v1048 = document.getElementById("cas-class")?.value;
  const v1049 = document.getElementById("cas-student");
  const v1050 = document.getElementById("cas-subject");
  const v1051 = document.getElementById("cas-content-wrap");
  if (!v1048) {
    if (v1049) {
      v1049.innerHTML = "<option value=\"\">-- Student --</option>";
    }
    if (v1050) {
      v1050.innerHTML = "<option value=\"\">-- Subject --</option>";
    }
    if (v1051) {
      v1051.innerHTML = "<div style=\"text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;\">Please select Class, Student, Subject, and Theme to load evaluations.</div>";
    }
    return;
  }
  const v1052 = (window.state.students || []).filter(v1053 => v1053.class === v1048);
  if (v1049) {
    v1049.innerHTML = "<option value=\"\">-- Student --</option>" + v1052.map(v1054 => "<option value=\"" + v1054.id + "\">" + escapeHtml(v1054.name) + " (Roll: " + (v1054.roll || "-") + ")</option>").join("");
  }
  if (window.CAS_CONFIG && window.CAS_CONFIG.subjects) {
    const v1055 = window.getTeacherAssignments();
    const v1048NormNum = v1048.match(/\d+/)?.[0] || "";
    
    let v1056 = null;       // null means admin / no filter
    let v1056IsHomeroom = false;
    
    if (!v1055.isAdmin) {
        const matchingAssignments = v1055.assignments.filter(v1058 => {
            return v1058.className === v1048 ||
              (v1048NormNum && v1058.className.match(/\d+/)?.[0] === v1048NormNum);
        });
        const allSubjects = [...new Set(matchingAssignments.flatMap(a => a.subjects || []))].filter(s => s && s.trim() !== "");
        v1056IsHomeroom = matchingAssignments.some(a => a.isHomeroom === true);
        // Every teacher must have subjects assigned — always restrict to assigned subjects only.
        // No fallback to "show all" even for homeroom teachers.
        if (allSubjects.length > 0) {
          v1056 = allSubjects;
        } else {
          // No subjects assigned for this class — show nothing (admin must assign subjects)
          v1056 = [];
        }
    }
    
    // Build a utility: normalize a CAS subject name to its canonical English equivalent
    // by checking both SUBJECT_ALIASES and a hard-coded Nepali → English map.
    const casSubjectToEnglish = {
      "नेपाली": "Nepali",
      "अंग्रेजी": "English",
      "गणित": "Mathematics",
      "हाम्रो सेरोफेरो": "Social Studies",
      "सामाजिक अध्ययन": "Social Studies",
      "विज्ञान": "Science & Technology",
      "विज्ञान तथा प्रविधि": "Science & Technology",
      "स्वास्थ्य, शारीरिक तथा सिर्जनात्मक कला": "Health, Physical & Creative Arts",
      "स्थानीय विषय": "Local Subject",
      "कम्प्युटर विज्ञान": "Computer Science",
      "सर्वाङ्गीण विकास (Playgroup)": "All Subjects",
      "Our Surroundings": "Social Studies",
      "Science and Technology": "Science & Technology",
      "Health, Physical and Creative Arts": "Health, Physical & Creative Arts",
    };

    let v1057 = Object.keys(window.CAS_CONFIG.subjects);
    v1057 = v1057.filter(v1059 => {
      if (v1056 !== null) {
        // Collect all aliases this CAS subject can be called
        const v1061 = [v1059];

        // Add Nepali → English mapping
        if (casSubjectToEnglish[v1059]) {
          v1061.push(casSubjectToEnglish[v1059]);
        }

        // Additional aliases for Nepali-named CAS subjects
        if (v1059 === "हाम्रो सेरोफेरो" || v1059 === "Our Surroundings") {
          v1061.push(
            "Social", "Social Studies", "Social Studies & Human Value Education",
            "Hamro Serofero", "Hamaaro Serofero", "सेरोफेरो",
            "Mero Serofero",
            "Environment", "EVS", "Environmental Study"
          );
        }
        if (v1059 === "नेपाली") {
          v1061.push("Nepali", "Byakaran", "नेपाली व्याकरण");
        }
        if (v1059 === "सामाजिक अध्ययन") {
          v1061.push("Social", "Social Studies", "Social Studies & Human Value Education", "Hamro Serofero");
        }
        if (v1059 === "Science & Technology" || v1059 === "Science and Technology") {
          v1061.push("Science", "Science & Tech", "Science and Tech", "Sci", "Natural Science");
        }
        if (v1059 === "Health, Physical & Creative Arts" || v1059 === "Health, Physical and Creative Arts") {
          v1061.push(
            "Health", "HPCA", "Physical Education", "PE",
            "Creative Arts", "Creative Art",
            "Drawing", "Art", "Painting",
            "Health Physical & Creative", "Health Physical and Creative",
            "Health, Physical & Creative", "Health, Physical and Creative"
          );
        }
        if (v1059 === "Mathematics" || v1059 === "गणित") {
          v1061.push("Math", "Maths", "Compulsory Math", "C. Math", "Mathematics");
        }
        if (v1059 === "Local Subject" || v1059 === "स्थानीय विषय") {
          v1061.push("Local Curriculum", "Local", "LC", "Mother Tongue", "Matribhasha", "मातृभाषा");
        }
        if (v1059 === "सर्वाङ्गीण विकास (Playgroup)") {
          v1061.push("All", "All Subjects", "Playgroup", "सर्वाङ्गीण विकास", "CAS");
        }
        if (v1059 === "English" || v1059 === "अंग्रेजी") {
          v1061.push("English", "Eng");
        }
        if (v1059 === "नेपाली" || v1059 === "Nepali") {
          v1061.push("Nepali", "Nep");
        }

        // Normalize all candidate alias names using SUBJECT_ALIASES
        const normalizedCasAliases = new Set(
          v1061.flatMap(alias => {
            const norm = window.normalizeSubjectName ? window.normalizeSubjectName(alias) : alias;
            return [alias.toLowerCase(), norm.toLowerCase()];
          })
        );

        // Check if any of the teacher's assigned (already-normalized) subjects match
        const v1062 = v1056.some(assigned => {
          const ass = assigned.toLowerCase().trim();
          const assNorm = (window.normalizeSubjectName ? window.normalizeSubjectName(assigned) : assigned).toLowerCase();
          return normalizedCasAliases.has(ass) || normalizedCasAliases.has(assNorm) ||
                 ass === "all" || ass === "all subjects" || ass === "cas";
        });

        if (!v1062) {
          return false;
        }
      }
      const v1060 = window.CAS_CONFIG.subjects[v1059];
      if (v1060[v1048]) {
        return true;
      }
      if (v1060.classes && v1060.classes.length > 0) {
        const v1064 = v1048.replace(/grade/i, "Class").trim();
        return v1060.classes.includes(v1064);
      }
      return true;
    });
    if (v1050) {
      v1050.innerHTML = "<option value=\"\">-- Subject --</option>" + v1057.map(v1065 => "<option value=\"" + escapeHtml(v1065) + "\">" + escapeHtml(v1065) + "</option>").join("");
    }
  }
};
window.onTeacherCasSubjectChange = function () {
  const v1066 = document.getElementById("cas-subject")?.value;
  const v1067 = document.getElementById("cas-theme");
  const v1068 = document.getElementById("cas-class")?.value;
  if (!v1066 || !window.CAS_CONFIG || !window.CAS_CONFIG.subjects[v1066]) {
    if (v1067) {
      v1067.innerHTML = "<option value=\"\">-- Theme --</option>";
    }
    return;
  }
  const v1069 = window.getCASSubjectConfig(v1066, v1068 || "");
  if (v1067 && v1069 && v1069.themes) {
    v1067.innerHTML = "<option value=\"\">-- Theme --</option>" + v1069.themes.map(v1070 => "<option value=\"" + escapeHtml(v1070) + "\">" + escapeHtml(v1070) + "</option>").join("");
  }
  window.loadTeacherCASData();
};
window.loadTeacherCASData = async function () {
  const v1071 = document.getElementById("cas-student")?.value;
  const v1072 = document.getElementById("cas-subject")?.value;
  const v1073 = document.getElementById("cas-theme")?.value;
  const v1074 = document.getElementById("cas-content-wrap");
  const v1075 = document.getElementById("cas-class")?.value;
  const v1076 = document.getElementById("cas-term")?.value || "First Term";
  if (!v1074) {
    return;
  }
  
  const mode = window._currentTeacherCasMode || 'cdc';
  
  if (!v1071 || !v1075) {
      v1074.innerHTML = "<div style=\"text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;\">Please select Class and Student to load evaluations.</div>";
      return;
  }

  if (mode === 'weekly') {
      v1074.innerHTML = window.views.casWeeklyRubricPanel(v1071, 1, v1076, true);
      if (window.fetchAndRenderWeeklyRubric) {
          window.fetchAndRenderWeeklyRubric(v1071, v1076, 1, true);
      }
      return;
  }

  // CDC Mode logic
  if (!v1072 || !v1073) {
    v1074.innerHTML = "<div style=\"text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;\">Please select Subject and Theme to load evaluations.</div>";
    return;
  }
  const isEarly = ["PG", "Nursery", "LKG", "UKG"].includes(v1075);
  const v1077 = isEarly ? v1075 : (v1075.match(/grade\s*[1-3]$/i) || v1075.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");
  const v1078 = window.getCASSubjectConfig(v1072, v1075);
  if (!v1078) {
    return;
  }
  v1074.innerHTML = "<div style=\"text-align:center; padding:2rem;\"><div class=\"spinner\" style=\"margin:0 auto\"></div><p style=\"color:var(--text-muted);margin-top:0.5rem;\">Loading CAS...</p></div>";
  try {
    const normSelectedTheme = window.normalizeNepaliText ? window.normalizeNepaliText(v1073) : (v1073 || "").trim();
    const {
      data: v1079,
      error: v1080
    } = await v1.from("cas_learning_outcomes").select("*").eq("subject", v1072).eq("class_level", v1077);
    if (v1080) {
      throw v1080;
    }
    let v1081 = (v1079 || []).filter(item => {
      if (!v1073 || v1073 === "General" || v1073 === "सबै") return true;
      const normItemTheme = window.normalizeNepaliText ? window.normalizeNepaliText(item.theme) : (item.theme || "").trim();
      return normItemTheme === normSelectedTheme || normItemTheme.includes(normSelectedTheme) || normSelectedTheme.includes(normItemTheme);
    });
    
    // Grade-based indicator filtering (Class 1, 2, 3, 4, 5 client-side prefix matching)
    const gradeMatch = v1075.match(/\d+/);
    const gradeNum = gradeMatch ? gradeMatch[0] : null;
    if (gradeNum) {
      v1081 = v1081.filter(item => {
        const parts = item.indicator_code.split('-');
        if (parts.length >= 2 && !isNaN(parts[1])) {
          return parts[1] === gradeNum;
        }
        return true;
      });
    }

    if (v1081.length === 0) {
      v1081 = v1078.criteria
        .filter(c => {
          if (!c.theme && !c.skill) return true;
          const cTheme = window.normalizeNepaliText ? window.normalizeNepaliText(c.theme || c.skill) : (c.theme || c.skill || '').trim();
          return !cTheme || cTheme === normSelectedTheme || cTheme.includes(normSelectedTheme) || normSelectedTheme.includes(cTheme);
        })
        .map((v1091, v1092) => ({
          id: window.generateCASUUID ? window.generateCASUUID(v1091.code || (v1072 + "-" + v1073 + "-" + v1092)) : ("fallback-" + v1092),
          indicator_code: v1091.code || "IND-" + (v1092 + 1),
          description: v1091.desc || v1091.description || v1091,
          subject: v1072,
          class_level: v1077,
          theme: v1073
        }));
    }
    const {
      data: v1082,
      error: v1083
    } = await v1.from("cas_student_portfolio_log").select("*").eq("student_id", v1071).eq("term_id", v1076);
    if (v1083) {
      throw v1083;
    }
    const v1084 = v1082 || [];
    
    // Read Student Portfolio (Karyasanchayika) metadata logs from logs array
    const portfolioMetaId = window.generateCASUUID ? window.generateCASUUID("portfolio-metadata-" + v1073) : ("portfolio-metadata-" + v1073);
    const portfolioMeta = v1084.find(log => log.outcome_id === portfolioMetaId || log.outcome_id === "portfolio-metadata-" + v1073) || {};
    const representativeWorks = portfolioMeta.phase1_method || "";
    const parentInformed = portfolioMeta.phase1_rating === 1;
    const parentInformedDate = portfolioMeta.phase2_date ? portfolioMeta.phase2_date.substring(0, 10) : "";

    // Generate suggested tasks & specific rubrics legends helper panels
    let helpPanelHTML = "";
    if (window.CAS_SUGGESTED_TASKS && window.CAS_SUGGESTED_TASKS[v1075] && window.CAS_SUGGESTED_TASKS[v1075][v1072] && window.CAS_SUGGESTED_TASKS[v1075][v1072][v1073]) {
      const tasks = window.CAS_SUGGESTED_TASKS[v1075][v1072][v1073];
      helpPanelHTML = `
        <div class="card" style="margin-bottom:1.25rem; background:#f8fafc; border-left:4px solid var(--primary); padding:1rem; border-radius:8px;">
          <h4 style="margin:0 0 0.5rem 0; color:var(--primary); font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem;">
            <i data-lucide="list-checks" style="width:16px; height:16px;"></i> Suggested Tasks & Materials (निर्देशन तथा सामग्री)
          </h4>
          <ol style="margin:0; padding-left:1.2rem; font-size:0.78rem; color:var(--text-main); line-height:1.5;">
            ${tasks.map(t => `<li style="margin-bottom:0.35rem;">${escapeHtml(t)}</li>`).join("")}
          </ol>
        </div>
      `;
    } else if (window.CAS_SPECIFIC_RUBRICS && window.CAS_SPECIFIC_RUBRICS[v1075] && window.CAS_SPECIFIC_RUBRICS[v1075][v1072]) {
      const subRubrics = window.CAS_SPECIFIC_RUBRICS[v1075][v1072];
      
      const activeRubricKeys = Object.keys(subRubrics).filter(key => {
        const cleanKey = key.split("(")[0].trim().toLowerCase();
        const cleanTheme = v1073.split("(")[0].trim().toLowerCase();
        return cleanTheme.includes(cleanKey) || cleanKey.includes(cleanTheme) || 
               v1081.some(c => {
                 const cSkill = (c.skill || "").toLowerCase().trim();
                 const cDesc = (c.description || "").toLowerCase().trim();
                 return cSkill.includes(cleanKey) || cleanKey.includes(cSkill) || cDesc.includes(cleanKey);
               });
      });

      if (activeRubricKeys.length > 0) {
        helpPanelHTML = `
          <div class="card" style="margin-bottom:1.25rem; background:#f8fafc; border-left:4px solid #10b981; padding:1rem; border-radius:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.25rem; cursor:pointer;" onclick="const el = document.getElementById('specific-rubrics-details'); el.style.display = el.style.display === 'none' ? 'block' : 'none';">
              <h4 style="margin:0; color:#059669; font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem;">
                <i data-lucide="award" style="width:16px; height:16px;"></i> Specific Rubrics Reference (मूल्याङ्कन सूचक स्तर)
              </h4>
              <span style="font-size:0.7rem; color:var(--text-muted); font-weight:700;">Show/Hide</span>
            </div>
            <div id="specific-rubrics-details" style="display:block; font-size:0.72rem; line-height:1.4; margin-top:0.5rem;">
              ${activeRubricKeys.map(key => `
                <div style="margin-bottom:0.75rem; border-top:1px solid #e2e8f0; padding-top:0.5rem;">
                  <strong style="color:#059669; display:block; margin-bottom:0.25rem;">${escapeHtml(key)}</strong>
                  <div style="padding-left:0.5rem; display:grid; grid-template-columns:1fr; gap:3px;">
                    <div><strong style="color:#16a34a;">Level 4:</strong> ${escapeHtml(subRubrics[key]["4"])}</div>
                    <div><strong style="color:#2563eb;">Level 3:</strong> ${escapeHtml(subRubrics[key]["3"])}</div>
                    <div><strong style="color:#eab308;">Level 2:</strong> ${escapeHtml(subRubrics[key]["2"])}</div>
                    <div><strong style="color:#dc2626;">Level 1:</strong> ${escapeHtml(subRubrics[key]["1"])}</div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        `;
      } else {
        helpPanelHTML = `
          <div class="card" style="margin-bottom:1.25rem; background:#f8fafc; border-left:4px solid #10b981; padding:1rem; border-radius:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.25rem; cursor:pointer;" onclick="const el = document.getElementById('specific-rubrics-details'); el.style.display = el.style.display === 'none' ? 'block' : 'none';">
              <h4 style="margin:0; color:#059669; font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem;">
                <i data-lucide="award" style="width:16px; height:16px;"></i> Specific Rubrics Reference
              </h4>
              <span style="font-size:0.7rem; color:var(--text-muted); font-weight:700;">Show/Hide</span>
            </div>
            <div id="specific-rubrics-details" style="display:none; font-size:0.72rem; line-height:1.4; margin-top:0.5rem;">
              ${Object.keys(subRubrics).map(skill => `
                <div style="margin-bottom:0.75rem; border-top:1px solid #e2e8f0; padding-top:0.5rem;">
                  <strong style="color:#059669; display:block; margin-bottom:0.25rem;">${escapeHtml(skill)}</strong>
                  <div style="padding-left:0.5rem;">
                    <div><strong>4:</strong> ${escapeHtml(subRubrics[skill]["4"])}</div>
                    <div><strong>3:</strong> ${escapeHtml(subRubrics[skill]["3"])}</div>
                    <div><strong>2:</strong> ${escapeHtml(subRubrics[skill]["2"])}</div>
                    <div><strong>1:</strong> ${escapeHtml(subRubrics[skill]["1"])}</div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        `;
      }
    } else if (v1072 === "Local Subject") {
      helpPanelHTML = `
        <div class="card" style="margin-bottom:1.25rem; background:#fef3c7; border-left:4px solid #d97706; padding:1rem; border-radius:8px;">
          <h4 style="margin:0 0 0.5rem 0; color:#b45309; font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem;">
            <i data-lucide="info" style="width:16px; height:16px;"></i> स्थानीय विषय (मातृभाषा) मूल्याङ्कन निर्देशिका
          </h4>
          <p style="margin:0; font-size:0.75rem; color:#78350f; line-height:1.5;">
            राष्ट्रिय पाठ्यक्रम प्रारूपअनुसार स्थानीय विषय वा मातृभाषाको लागि राष्ट्रिय स्तरबाट हुबहु थिम वा मापदण्डहरू तोकिएको छैन। विद्यालय वा स्थानीय तह आफैँले पाठ्यक्रम विकास गरी मूल्याङ्कन प्रक्रिया (साधन तथा मापदण्ड) निर्माण र अभिलेखीकरण गर्नुपर्ने व्यवस्था छ। सिकाइ स्तर रेटिङ १ देखि ४ र कार्यसञ्चयिका व्यवस्थापन अन्य राष्ट्रिय विषय सरह निरन्तर रूपमा गर्नुपर्नेछ।
          </p>
        </div>
      `;
    }

    let v1085 = "<div class=\"card\" style=\"padding:1.5rem; overflow-x:auto;\">";
    const RUBRIC_LEVEL_TOOLTIPS = {
      1: "Level 1: Below Basic (सामान्यभन्दा कम) - Topic objective not achieved. Mandatory corrective & remedial support required.",
      2: "Level 2: Basic (सामान्य) - Partial achievement of topic objective. Requires targeted support.",
      3: "Level 3: Proficient (दक्ष) - Fully achieved expected topic objective (CDC Minimum Target Standard).",
      4: "Level 4: Advanced (उच्च) - Exceeded expected topic objective with superior performance."
    };
    let v1086 = 0;
    let v1087 = 0;
    const v1103 = ["Observation", "Classroom Participation", "Oral Work", "Written Work", "Project Work", "Practical Work", "Portfolio / Work Sample", "Self / Peer Assessment", "Checklist / Rating Scale", "Quiz / Short Test"];
    const DISABILITY_OPTIONS = [
      { value: "", label: "None" },
      { value: "low_vision", label: "Low Vision (Large Print/Extra Time)" },
      { value: "blind", label: "Blind (Braille/Audio)" },
      { value: "computer_alt", label: "Computer/Software Alternative" },
      { value: "hearing_impairment", label: "Hearing Impairment" },
      { value: "physical_disability", label: "Physical Disability" },
      { value: "intellectual_disability", label: "Intellectual Disability" }
    ];
    
    // Render Rubric Objectives & Evaluation Legend Header
    v1085 += `
      <div class="cas-rubric-objective-banner" style="background:#f8fafc; border:1px solid #cbd5e1; border-left:4px solid var(--primary); padding:0.85rem; border-radius:8px; margin-bottom:1rem;">
        <div style="font-size:0.8rem; font-weight:800; color:var(--primary); text-transform:uppercase; letter-spacing:0.04em; margin-bottom:0.4rem; display:flex; align-items:center; gap:0.35rem;">
          <i data-lucide="book-open-check" style="width:14px; height:14px;"></i> CDC Topic Objective Evaluation Rubrics
        </div>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:0.5rem; font-size:0.75rem; color:var(--text-main);">
          <div style="background:#fee2e2; border-left:3px solid #dc2626; padding:0.35rem 0.5rem; border-radius:4px;">
            <strong>1 - Below Basic (सामान्यभन्दा कम):</strong> Topic objective missed. Corrective support mandatory.
          </div>
          <div style="background:#ffedd5; border-left:3px solid #f97316; padding:0.35rem 0.5rem; border-radius:4px;">
            <strong>2 - Basic (सामान्य):</strong> Partial objective achieved. Additional guidance needed.
          </div>
          <div style="background:#fef9c3; border-left:3px solid #eab308; padding:0.35rem 0.5rem; border-radius:4px;">
            <strong>3 - Proficient (दक्ष):</strong> Expected topic baseline target standard achieved.
          </div>
          <div style="background:#dcfce7; border-left:3px solid #16a34a; padding:0.35rem 0.5rem; border-radius:4px;">
            <strong>4 - Advanced (उच्च):</strong> Superior performance & mastery of topic objective.
          </div>
        </div>
      </div>
    `;

    if (v1077 === "1-3" || v1077 === "LKG" || v1077 === "Nursery" || v1077 === "UKG" || v1077 === "PG") {
      const isEarlyClass = ["PG", "Nursery", "LKG", "UKG"].includes(v1077);
      v1085 += "<h3 style=\"margin-top:0; color:var(--primary); font-size:1rem; font-weight:800;\">" + (isEarlyClass ? "Class " + v1077 : "Class 1-3") + " Continuous Monitoring (100% CAS — CDC 2083)</h3>";
      v1085 += "<table style=\"width:100%; border-collapse:collapse; text-align:left; font-size:0.9rem;\">";
      v1085 += "<thead><tr style=\"border-bottom:2px solid var(--border);\"><th style=\"padding:0.75rem 0.5rem;\">Learning Outcome / Indicator</th><th style=\"padding:0.75rem 0.5rem; width:220px;\">Regular Rating (1 - 4) & Method</th><th style=\"padding:0.75rem 0.5rem; width:220px;\">After Additional Support (1 - 4)</th></tr></thead><tbody>";
      v1081.forEach(v1093 => {
        const v1094 = v1084.find(v1104 => v1104.outcome_id === v1093.id || (v1093.id.startsWith && v1093.id.startsWith("fallback-") && v1104.outcome_id === v1093.id));
        const v1095 = v1094 ? v1094.phase1_rating : "";
        const v1096 = v1094 ? v1094.phase1_method : "Observation";
        const v1097 = v1094 ? v1094.phase2_rating : "";
        const v1098 = v1094 ? v1094.phase2_method : "Oral Work";
        const v1099 = v1094 ? v1094.remedial_status : "";
        const disOv13 = v1094 ? (v1094.disability_override || "") : "";
        const p1Rem13 = v1094 ? (v1094.phase1_remarks || "") : "";
        const p2Rem13 = v1094 ? (v1094.phase2_remarks || "") : "";
        const v1100 = v1095 ? parseInt(v1095, 10) : null;
        const v1101 = v1097 ? parseInt(v1097, 10) : null;
        const v1102 = (v1101 !== null && !isNaN(v1101)) ? v1101 : ((v1100 !== null && !isNaN(v1100)) ? v1100 : null);
        if (v1102 !== null) {
          v1086 += v1102;
          v1087++;
        }
        const p2Warn13 = (v1101 === 1 || v1101 === 2) ? "<div style=\"background:#fee2e2; color:#b91c1c; padding:0.3rem; border-radius:6px; font-size:0.72rem; font-weight:700; margin-top:0.25rem;\">⚠️ उपचारात्मक शिक्षण योजना आवश्यक (Remedial Teaching Plan Required)</div>" : "";
        const objDetails13 = window.getTopicObjectiveDetails ? window.getTopicObjectiveDetails(v1093.indicator_code, v1072, v1073, v1093.description) : { description: v1093.description, rubrics: RUBRIC_LEVEL_TOOLTIPS };
        const cleanDesc13 = String(objDetails13.description || "").replace(/व्रिmया/g, "क्रिया");
        v1085 += "<tr style=\"border-bottom:1px solid #f1f5f9;\">\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <span style=\"font-weight:700; color:var(--primary); font-size:0.75rem; display:block;\">[" + v1093.indicator_code + "]</span>\n                        <span style=\"color:var(--text-main); font-weight:500; white-space: pre-line; display: block; line-height: 1.5; margin-top: 0.25rem;\">" + escapeHtml(cleanDesc13) + "</span>\n                        " + (v1099 === "Requires Support" ? "<span class=\"badge badge-a\" style=\"margin-left:0.5rem; background:#fee2e2; color:#dc2626; padding:2px 6px; border-radius:4px; font-size:0.7rem; font-weight:700;\">Requires Support</span>" : "") + p2Warn13 + "\n                        <div style=\"margin-top:0.35rem;\"><select class=\"form-input\" style=\"padding:0.15rem 0.3rem; font-size:0.7rem; height:auto; max-width:220px;\" title=\"Disability Accommodation\" onchange=\"window.saveTeacherCASDisability('" + v1071 + "', '" + v1093.id + "', this.value)\">" + DISABILITY_OPTIONS.map(opt => "<option value=\"" + opt.value + "\" " + (disOv13 === opt.value ? "selected" : "") + ">Accommodation: " + opt.label + "</option>").join("") + "</select></div>\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <div style=\"display:flex; gap:0.25rem; margin-bottom:0.35rem;\">\n                            " + [1, 2, 3, 4].map(v1105 => "\n                                <button class=\"btn btn-sm " + (v1100 === v1105 ? "btn-primary" : "btn-ghost") + "\" title=\"" + escapeHtml(objDetails13.rubrics[v1105] || RUBRIC_LEVEL_TOOLTIPS[v1105]) + "\" style=\"flex:1; padding:0.25rem; font-weight:700;\" onclick=\"window.saveTeacherCASRating('" + v1071 + "', '" + v1093.id + "', 1, " + v1105 + ", document.getElementById('method-p1-" + v1093.id + "').value)\">" + v1105 + "</button>\n                            ").join("") + "\n                        </div>\n                        <select id=\"method-p1-" + v1093.id + "\" class=\"form-input\" style=\"padding:0.25rem; font-size:0.75rem; height:auto;\" onchange=\"window.saveTeacherCASRating('" + v1071 + "', '" + v1093.id + "', 1, " + (v1100 || "null") + ", this.value)\">\n                            " + v1103.map(v1106 => "<option value=\"" + v1106 + "\" " + (v1096 === v1106 ? "selected" : "") + ">" + v1106 + "</option>").join("") + "\n                        </select>\n                        <input type=\"text\" id=\"remarks-p1-" + v1093.id + "\" class=\"form-input\" style=\"margin-top:0.25rem; padding:0.2rem 0.35rem; font-size:0.7rem; height:auto;\" placeholder=\"कैफियत / Remarks...\" value=\"" + escapeHtml(p1Rem13) + "\" onblur=\"window.saveTeacherCASRemarks('" + v1071 + "', '" + v1093.id + "', 1, this.value)\">\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        " + (v1100 === 1 || v1100 === 2 ? "\n                            <div style=\"display:flex; gap:0.25rem; margin-bottom:0.35rem;\">\n                                " + [1, 2, 3, 4].map(v1107 => "\n                                    <button class=\"btn btn-sm " + (v1101 === v1107 ? "btn-primary" : "btn-ghost") + "\" title=\"" + escapeHtml(objDetails13.rubrics[v1107] || RUBRIC_LEVEL_TOOLTIPS[v1107]) + "\" style=\"flex:1; padding:0.25rem; font-weight:700;\" onclick=\"window.saveTeacherCASRating('" + v1071 + "', '" + v1093.id + "', 2, " + v1107 + ", document.getElementById('method-p2-" + v1093.id + "').value)\">" + v1107 + "</button>\n                                ").join("") + "\n                            </div>\n                            <select id=\"method-p2-" + v1093.id + "\" class=\"form-input\" style=\"padding:0.25rem; font-size:0.75rem; height:auto;\" onchange=\"window.saveTeacherCASRating('" + v1071 + "', '" + v1093.id + "', 2, " + (v1101 || "null") + ", this.value)\">\n                                " + v1103.map(v1108 => "<option value=\"" + v1108 + "\" " + (v1098 === v1108 ? "selected" : "") + ">" + v1108 + "</option>").join("") + "\n                            </select>\n                            <input type=\"text\" id=\"remarks-p2-" + v1093.id + "\" class=\"form-input\" style=\"margin-top:0.25rem; padding:0.2rem 0.35rem; font-size:0.7rem; height:auto;\" placeholder=\"सहायता कैफियत / Support remarks...\" value=\"" + escapeHtml(p2Rem13) + "\" onblur=\"window.saveTeacherCASRemarks('" + v1071 + "', '" + v1093.id + "', 2, this.value)\">\n                        " : "<span style=\"color:var(--text-muted); font-size:0.8rem; font-style:italic;\">No support needed</span>") + "\n                    </td>\n                </tr>";
      });
      v1085 += "</tbody></table>";
    } else {
      v1085 += "<h3 style=\"margin-top:0; color:var(--primary); font-size:1rem; font-weight:800;\">Class 4-5 Continuous Evaluation (100% CAS — CDC 2083)</h3>";
      v1085 += "<table style=\"width:100%; border-collapse:collapse; text-align:left; font-size:0.9rem;\">";
      v1085 += "<thead><tr style=\"border-bottom:2px solid var(--border);\"><th style=\"padding:0.75rem 0.5rem;\">Learning Outcome / Indicator</th><th style=\"padding:0.75rem 0.5rem; width:220px;\">Regular Evaluation (नियमित) & Method</th><th style=\"padding:0.75rem 0.5rem; width:220px;\">Support Evaluation (थप सहायता)</th></tr></thead><tbody>";
      v1081.forEach(v1109 => {
        const v1110 = v1084.find(v1116 => v1116.outcome_id === v1109.id || (v1109.id.startsWith && v1109.id.startsWith("fallback-") && v1116.outcome_id === v1109.id));
        const v1111 = v1110 ? v1110.phase1_rating : "";
        const v1111m = v1110 ? (v1110.phase1_method || "Observation") : "Observation";
        const v1112 = v1110 ? v1110.phase2_rating : "";
        const v1112m = v1110 ? (v1110.phase2_method || "Oral Work") : "Oral Work";
        const disOv45 = v1110 ? (v1110.disability_override || "") : "";
        const p1Rem45 = v1110 ? (v1110.phase1_remarks || "") : "";
        const p2Rem45 = v1110 ? (v1110.phase2_remarks || "") : "";
        const v1113 = v1111 ? parseInt(v1111, 10) : null;
        const v1114 = v1112 ? parseInt(v1112, 10) : null;
        const v1115 = (v1114 !== null && !isNaN(v1114)) ? v1114 : ((v1113 !== null && !isNaN(v1113)) ? v1113 : null);
        if (v1115 !== null) {
          v1086 += v1115;
          v1087++;
        }
        const p2Warn45 = (v1114 === 1 || v1114 === 2) ? "<div style=\"background:#fee2e2; color:#b91c1c; padding:0.35rem; border-radius:6px; font-size:0.75rem; font-weight:700; margin-top:0.25rem;\">⚠️ उपचारात्मक शिक्षण योजना आवश्यक (Remedial Teaching Plan Required)</div>" : "";
        const objDetails45 = window.getTopicObjectiveDetails ? window.getTopicObjectiveDetails(v1109.indicator_code, v1072, v1073, v1109.description) : { description: v1109.description, rubrics: RUBRIC_LEVEL_TOOLTIPS };
        const cleanDesc45 = String(objDetails45.description || "").replace(/व्रिmया/g, "क्रिया");
        v1085 += "<tr style=\"border-bottom:1px solid #f1f5f9;\">\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <span style=\"font-weight:700; color:var(--primary); font-size:0.75rem; display:block;\">[" + v1109.indicator_code + "]</span>\n                        <span style=\"color:var(--text-main); font-weight:500; white-space: pre-line; display: block; line-height: 1.5; margin-top: 0.25rem;\">" + escapeHtml(cleanDesc45) + "</span>\n                        " + ((v1113 === 1 || v1113 === 2) && v1114 === null ? "<div style=\"background:#fee2e2; color:#dc2626; padding:0.35rem; border-radius:6px; font-size:0.75rem; font-weight:700; margin-top:0.25rem;\">⚠️ Corrective teaching required! Log Phase 2 support score.</div>" : "") + p2Warn45 + "\n                        <div style=\"margin-top:0.35rem;\"><select class=\"form-input\" style=\"padding:0.15rem 0.3rem; font-size:0.7rem; height:auto; max-width:220px;\" title=\"Disability Accommodation\" onchange=\"window.saveTeacherCASDisability('" + v1071 + "', '" + v1109.id + "', this.value)\">" + DISABILITY_OPTIONS.map(opt => "<option value=\"" + opt.value + "\" " + (disOv45 === opt.value ? "selected" : "") + ">Accommodation: " + opt.label + "</option>").join("") + "</select></div>\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center;\">\n                        <div style=\"display:flex; gap:0.25rem; justify-content:center; margin-bottom:0.35rem;\">\n                            " + [1, 2, 3, 4].map(v1117 => "\n                                <button class=\"btn btn-sm " + (v1113 === v1117 ? "btn-primary" : "btn-ghost") + "\" title=\"" + escapeHtml(objDetails45.rubrics[v1117] || RUBRIC_LEVEL_TOOLTIPS[v1117]) + "\" style=\"width:30px; padding:0.25rem; font-weight:700;\" onclick=\"window.saveTeacherCASRating('" + v1071 + "', '" + v1109.id + "', 1, " + v1117 + ", document.getElementById('method-p1-" + v1109.id + "').value)\">" + v1117 + "</button>\n                            ").join("") + "\n                        </div>\n                        <select id=\"method-p1-" + v1109.id + "\" class=\"form-input\" style=\"padding:0.25rem; font-size:0.75rem; height:auto;\" onchange=\"window.saveTeacherCASRating('" + v1071 + "', '" + v1109.id + "', 1, " + (v1113 || "null") + ", this.value)\">\n                            " + v1103.map(m => "<option value=\"" + m + "\" " + (v1111m === m ? "selected" : "") + ">" + m + "</option>").join("") + "\n                        </select>\n                        <input type=\"text\" id=\"remarks-p1-" + v1109.id + "\" class=\"form-input\" style=\"margin-top:0.25rem; padding:0.2rem 0.35rem; font-size:0.7rem; height:auto;\" placeholder=\"कैफियत / Remarks...\" value=\"" + escapeHtml(p1Rem45) + "\" onblur=\"window.saveTeacherCASRemarks('" + v1071 + "', '" + v1109.id + "', 1, this.value)\">\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center;\">\n                        " + (v1113 === 1 || v1113 === 2 ? "\n                            <div style=\"display:flex; gap:0.25rem; justify-content:center; margin-bottom:0.35rem;\">\n                                " + [1, 2, 3, 4].map(v1118 => "\n                                    <button class=\"btn btn-sm " + (v1114 === v1118 ? "btn-primary" : "btn-ghost") + "\" title=\"" + escapeHtml(objDetails45.rubrics[v1118] || RUBRIC_LEVEL_TOOLTIPS[v1118]) + "\" style=\"width:30px; padding:0.25rem; font-weight:700;\" onclick=\"window.saveTeacherCASRating('" + v1071 + "', '" + v1109.id + "', 2, " + v1118 + ", document.getElementById('method-p2-" + v1109.id + "').value)\">" + v1118 + "</button>\n                                ").join("") + "\n                            </div>\n                            <select id=\"method-p2-" + v1109.id + "\" class=\"form-input\" style=\"padding:0.25rem; font-size:0.75rem; height:auto;\" onchange=\"window.saveTeacherCASRating('" + v1071 + "', '" + v1109.id + "', 2, " + (v1114 || "null") + ", this.value)\">\n                                " + v1103.map(m => "<option value=\"" + m + "\" " + (v1112m === m ? "selected" : "") + ">" + m + "</option>").join("") + "\n                            </select>\n                            <input type=\"text\" id=\"remarks-p2-" + v1109.id + "\" class=\"form-input\" style=\"margin-top:0.25rem; padding:0.2rem 0.35rem; font-size:0.7rem; height:auto;\" placeholder=\"सहायता कैफियत / Support remarks...\" value=\"" + escapeHtml(p2Rem45) + "\" onblur=\"window.saveTeacherCASRemarks('" + v1071 + "', '" + v1109.id + "', 2, this.value)\">\n                        " : "<span style=\"color:var(--text-muted); font-size:0.8rem; font-style:italic;\">No support needed</span>") + "\n                    </td>\n                </tr>";
      });
      v1085 += "</tbody></table>";
    }
    const v1088 = v1087 * 4;
    const v1089 = v1088 > 0 ? (v1086 / v1088 * 100).toFixed(1) : 0;
    const pctNum = parseFloat(v1089) || 0;
    const v1123 = window.getCASGradeFor45
      ? window.getCASGradeFor45(pctNum)
      : (pctNum >= 90 ? { grade: "A+", gpa: "4.0", description: "सर्वोत्तम", english: "Outstanding", color: "#16a34a" } : pctNum >= 80 ? { grade: "A", gpa: "3.6", description: "अत्युत्तम", english: "Excellent", color: "#22c55e" } : pctNum >= 70 ? { grade: "B+", gpa: "3.2", description: "उत्कृष्ट", english: "Very Good", color: "#84cc16" } : pctNum >= 60 ? { grade: "B", gpa: "2.8", description: "उत्तम", english: "Good", color: "#eab308" } : pctNum >= 50 ? { grade: "C+", gpa: "2.4", description: "सन्तोषजनक", english: "Satisfactory", color: "#f97316" } : pctNum >= 40 ? { grade: "C", gpa: "2.0", description: "ग्राह्य", english: "Acceptable", color: "#ef4444" } : pctNum >= 35 ? { grade: "D", gpa: "1.6", description: "आधारभूत", english: "Basic", color: "#dc2626" } : { grade: "NG", gpa: "-", description: "अवर्गीकृत", english: "Not Graded", color: "#6b7280" });
    let v1090 = "";
    if (["PG", "Nursery", "LKG", "UKG"].includes(v1075)) {
      const avgLvl = v1087 > 0 ? (v1086 / v1087).toFixed(1) : "—";
      const roundedLvl = v1087 > 0 ? Math.round(v1086 / v1087) : 0;
      const preLbl = (window.CAS_CONFIG?.grading?.[v1075]?.[roundedLvl]?.label) || (window.CAS_CONFIG?.grading?.["1-3"]?.[roundedLvl]?.label) || "—";
      v1090 = `
                <div>
                    <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Total Score</div>
                    <div style="font-size:1.5rem; font-weight:800; color:var(--text-main);">${v1086} <span style="font-size:1rem; color:var(--text-muted); font-weight:500;">/ ${v1088}</span></div>
                </div>
                <div>
                    <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Level</div>
                    <div style="font-size:1.25rem; font-weight:800; color:var(--primary);">${avgLvl} (${escapeHtml(preLbl)})</div>
                </div>
                <div>
                    <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;">2083 Grade</div>
                    <div style="font-size:1.5rem; font-weight:800; color:${v1123.color || "var(--text-main)"};">${v1123.grade || "-"}</div>
                </div>
                <div>
                    <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;">GPA</div>
                    <div style="font-size:1.5rem; font-weight:800; color:var(--primary);">${v1123.gpa || "-"}</div>
                </div>
            `;
    } else {
      v1090 = "\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Total Score</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--text-main);\">" + v1086 + " <span style=\"font-size:1rem; color:var(--text-muted); font-weight:500;\">/ " + v1088 + "</span></div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Achievement %</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--text-main);\">" + v1089 + "%</div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Grade (2083)</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:" + (v1123.color || "var(--text-main)") + ";\">" + (v1123.grade || "-") + "</div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">GPA</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--primary);\">" + (v1123.gpa || "-") + "</div>\n                </div>\n            ";
    }
    
    // Enable Student Portfolio (Karyasanchayika) input form for Pre-Primary (PG-UKG), Grade 1-3, and Grade 4-5
    if (v1077 === "1-3" || v1077 === "4-5" || ["PG", "Nursery", "LKG", "UKG"].includes(v1075)) {
      v1085 += `
        <div style="margin-top:1.5rem; padding:1.25rem; background:#eff6ff; border-radius:8px; border:1px solid #bfdbfe; margin-bottom:1rem;">
            <h4 style="margin-top:0; color:#1e40af; font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem; margin-bottom:0.75rem;">
                <i data-lucide="folder-open" style="width:18px; height:18px;"></i> Student Portfolio (कार्यसञ्चयिका) & Parental Log
            </h4>
            
            <div class="form-group" style="margin-bottom:0.75rem;">
                <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#1e3a8a; margin-bottom:3px; display:block;">
                    Representative Sample Tasks / Creative Works (प्रतिनिधि कार्यहरू)
                </label>
                <textarea id="cas-portfolio-works" class="form-input" style="height:60px; font-size:0.8rem; padding:0.4rem;" placeholder="e.g. Worksheet 1, Drawing of plant, Rhyming cards game... (1-3 representative works)">${escapeHtml(representativeWorks)}</textarea>
            </div>
            
            <div style="display:flex; gap:1rem; align-items:center; flex-wrap:wrap;">
                <div style="display:flex; align-items:center; gap:0.4rem;">
                    <input type="checkbox" id="cas-parent-informed" style="width:16px; height:16px; cursor:pointer;" ${parentInformed ? "checked" : ""}>
                    <label for="cas-parent-informed" style="font-size:0.75rem; font-weight:700; color:#1e3a8a; cursor:pointer; margin:0;">
                        Parent Informed (अभिभावकलाई जानकारी गराइएको)
                    </label>
                </div>
                <div style="display:flex; align-items:center; gap:0.4rem; flex:1; min-width:150px;">
                    <label style="font-size:0.72rem; font-weight:700; color:#1e3a8a; white-space:nowrap; margin:0;">
                        Notification Date:
                    </label>
                    <input type="text" id="cas-parent-informed-date" class="form-input nepali-date-picker" style="padding:0.25rem; font-size:0.75rem; height:auto;" value="${escapeHtml(parentInformedDate)}">
                </div>
            </div>
            
            <button class="btn btn-primary btn-sm btn-block" style="margin-top:0.75rem; padding:0.4rem; font-weight:700; font-size:0.8rem; display:flex; align-items:center; justify-content:center; gap:0.35rem;" onclick="window.saveCASPortfolioMetadata('${v1071}', '${v1073}')">
                <i data-lucide="save" style="width:14px; height:14px;"></i> Save Portfolio & Parent Log
            </button>
        </div>
      `;
    }

    // Project & Practical Work Records Card (CDC 2083 p.7)
    v1085 += `
      <div id="cas-proj-prac-card" style="margin-top:1.25rem; padding:1.25rem; background:#f0fdf4; border-radius:8px; border:1px solid #bbf7d0; margin-bottom:1rem;">
        <h4 style="margin-top:0; color:#166534; font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem; margin-bottom:0.75rem;">
          <i data-lucide="flask-conical" style="width:16px; height:16px;"></i> Project &amp; Practical Work Records (परियोजना तथा प्रयोगात्मक कार्य अभिलेख)
        </h4>
        <div id="cas-proj-prac-list" style="margin-bottom:0.75rem; font-size:0.78rem; color:#14532d;">Loading records...</div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:0.5rem; margin-bottom:0.5rem;">
          <input type="text" id="cas-pp-unit" class="form-input" style="font-size:0.75rem; padding:0.3rem;" placeholder="Unit / Theme" value="${escapeHtml(v1073)}">
          <select id="cas-pp-type" class="form-input" style="font-size:0.75rem; padding:0.3rem;">
            <option value="project">Project (परियोजना)</option>
            <option value="practical">Practical (प्रयोगात्मक)</option>
          </select>
          <select id="cas-pp-rating" class="form-input" style="font-size:0.75rem; padding:0.3rem;">
            <option value="4">Level 4 (उच्च)</option>
            <option value="3" selected>Level 3 (प्रवीण)</option>
            <option value="2">Level 2 (सामान्य)</option>
            <option value="1">Level 1 (सामान्यभन्दा कम)</option>
          </select>
          <input type="date" id="cas-pp-date" class="form-input" style="font-size:0.75rem; padding:0.3rem;" value="${new Date().toISOString().substring(0, 10)}">
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem; margin-bottom:0.5rem;">
          <input type="text" id="cas-pp-outcomes" class="form-input" style="font-size:0.75rem; padding:0.3rem;" placeholder="Outcomes Covered (e.g. MAT-4-1-1, MAT-4-1-2)">
          <input type="text" id="cas-pp-title" class="form-input" style="font-size:0.75rem; padding:0.3rem;" placeholder="Title / Work Details (शीर्षक/विवरण) *">
        </div>
        <textarea id="cas-pp-feedback" class="form-input" style="height:46px; font-size:0.75rem; padding:0.35rem; margin-bottom:0.5rem;" placeholder="Feedback / Suggestions (दिइएको सुझाव)..."></textarea>
        <button class="btn btn-primary btn-sm btn-block" style="background:#15803d; border-color:#15803d; font-size:0.78rem; font-weight:700;" onclick="window.saveCASProjectPracticalLog('${v1071}', '${escapeHtml(v1072)}', '${escapeHtml(v1076)}', '${escapeHtml(v1077)}')">
          <i data-lucide="plus-circle" style="width:14px; height:14px;"></i> Add Project / Practical Log
        </button>
      </div>
    `;

    v1085 += "<div style=\"margin-top:1.5rem; padding:1.25rem; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;\">\n            <div style=\"display:grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap:1rem; text-align:center; margin-bottom:1rem;\">\n                " + v1090 + "\n            </div>\n            <button class=\"btn btn-secondary btn-block\" onclick=\"window.printCASReportCard('" + v1071 + "', '" + v1076 + "')\" style=\"margin-top:0.75rem; display:flex; align-items:center; justify-content:center; gap:0.5rem;\">\n                <i data-lucide=\"printer\" style=\"width:16px; height:16px;\"></i> Print / Save Report Card\n            </button>\n        </div>";
    v1085 += "</div>";
    v1074.innerHTML = helpPanelHTML + v1085;
    if (window.loadCASProjectPracticalLogs) {
      window.loadCASProjectPracticalLogs(v1071, v1072, v1076, "cas-proj-prac-list");
    }
    if (window.lucide) {
      window.lucide.createIcons();
    }
  } catch (v1125) {
    console.error("CAS Load Error:", v1125);
    v1074.innerHTML = "<div style=\"color:var(--error); padding:2rem; text-align:center;\">Failed to load data: " + v1125.message + "</div>";
  }
};

window.saveCASPortfolioMetadata = async function (studentId, theme) {
  try {
    const termId = document.getElementById("cas-term")?.value || "First Term";
    const works = document.getElementById("cas-portfolio-works")?.value || "";
    const informed = document.getElementById("cas-parent-informed")?.checked ? 1 : 0;
    const dateVal = document.getElementById("cas-parent-informed-date")?.value || null;
    const selectedSub = document.getElementById("cas-subject")?.value || "Continuous Assessment";
    const selectedCls = document.getElementById("cas-class")?.value || "Grade 1";
    const isEarly = ["PG", "Nursery", "LKG", "UKG"].includes(selectedCls);
    const classLevel = isEarly ? selectedCls : (selectedCls.match(/grade\s*[1-3]$/i) || selectedCls.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");
    
    const rawOutcomeId = "portfolio-metadata-" + (theme || "general");
    let metaId = window.generateCASUUID ? window.generateCASUUID(rawOutcomeId) : "00000000-0000-4000-8000-000000000001";
    const themeCode = "PORT-META-" + String(theme || "general").replace(/[^a-zA-Z0-9]+/g, "_").toUpperCase().slice(0, 32);
    if (window.ensureCASOutcome) {
      const resolvedId = await window.ensureCASOutcome(v1, metaId, {
        subject: selectedSub,
        class_level: classLevel,
        theme: theme || "General",
        indicator_code: themeCode,
        description: "Student Portfolio and Parental Communication Log"
      });
      if (resolvedId) metaId = resolvedId;
    }

    const evalUserId = (window.currentUserProfile?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(window.currentUserProfile.id))
      ? window.currentUserProfile.id
      : null;

    let phase2Iso = null;
    if (dateVal) {
      try {
        const cleanDate = String(dateVal).trim();
        const yr = parseInt(cleanDate.split("-")[0], 10);
        const adStr = (yr >= 2060 && window.NepaliFunctions?.BS2AD)
          ? window.NepaliFunctions.BS2AD(cleanDate, "YYYY-MM-DD", "YYYY-MM-DD")
          : cleanDate;
        const dt = new Date(adStr);
        if (!isNaN(dt.getTime())) phase2Iso = dt.toISOString();
      } catch (_dateErr) {}
    }

    const meta = {
      student_id: studentId,
      outcome_id: metaId,
      term_id: termId,
      phase1_method: works,
      phase1_rating: informed,
      phase2_date: phase2Iso,
      evaluated_by: evalUserId,
      updated_at: new Date().toISOString()
    };
    
    const {
      data: existing
    } = await v1.from("cas_student_portfolio_log").select("*").eq("student_id", studentId).eq("outcome_id", metaId).eq("term_id", termId).maybeSingle();
    
    const {
      error
    } = await v1.from("cas_student_portfolio_log").upsert({
      ...(existing || {}),
      ...meta
    }, {
      onConflict: "student_id, outcome_id, term_id"
    });
    
    if (error) {
      throw error;
    }
    toast("Portfolio log updated ✓");
    window.loadTeacherCASData();
  } catch (err) {
    console.error("Error saving portfolio metadata:", err);
    toast("Failed to save portfolio log: " + (err.message || err));
  }
};
window.saveTeacherCASRating = async function (v1126, v1127, v1128, v1129, v1130) {
  try {
    const v1131 = document.getElementById("cas-term")?.value || "First Term";
    const selectedSub = document.getElementById("cas-subject")?.value || "Continuous Assessment";
    const selectedCls = document.getElementById("cas-class")?.value || "Grade 1";
    const selectedTheme = document.getElementById("cas-theme")?.value || "General";
    const isEarly = ["PG", "Nursery", "LKG", "UKG"].includes(selectedCls);
    const classLevel = isEarly ? selectedCls : (selectedCls.match(/grade\s*[1-3]$/i) || selectedCls.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");

    const safeOutcomeId = window.generateCASUUID ? window.generateCASUUID(v1127) : v1127;
    if (window.ensureCASOutcome) {
      await window.ensureCASOutcome(v1, safeOutcomeId, {
        subject: selectedSub,
        class_level: classLevel,
        theme: selectedTheme,
        indicator_code: String(v1127),
        description: "CAS Evaluation Indicator " + v1127
      });
    }

    const evalUserId = (window.currentUserProfile?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(window.currentUserProfile.id))
      ? window.currentUserProfile.id
      : null;

    const parsedRating = (v1129 === "null" || v1129 === null || v1129 === undefined) ? null : parseInt(v1129, 10);
    const v1132 = {
      student_id: v1126,
      outcome_id: safeOutcomeId,
      term_id: v1131,
      evaluated_by: evalUserId,
      updated_at: new Date().toISOString()
    };
    const {
      data: v1133
    } = await v1.from("cas_student_portfolio_log").select("*").eq("student_id", v1126).eq("outcome_id", safeOutcomeId).eq("term_id", v1131).maybeSingle();
    if (v1128 === 1) {
      v1132.phase1_rating = parsedRating;
      v1132.phase1_method = v1130;
      v1132.phase1_date = new Date().toISOString();
      const hasPhase2 = v1133 && v1133.phase2_rating !== null && v1133.phase2_rating !== undefined;
      if (!hasPhase2) {
        v1132.remedial_status = (parsedRating !== null && parsedRating <= 2) ? "Requires Support" : (parsedRating === null ? "Pending" : "Completed");
      }
    } else {
      v1132.phase2_rating = parsedRating;
      v1132.phase2_method = v1130;
      v1132.remedial_status = (parsedRating !== null && parsedRating <= 2) ? "Remedial Teaching Plan Required" : "Completed";
      v1132.phase2_date = new Date().toISOString();
    }
    const {
      error: v1134
    } = await v1.from("cas_student_portfolio_log").upsert({
      ...(v1133 || {}),
      ...v1132
    }, {
      onConflict: "student_id, outcome_id, term_id"
    });
    if (v1134) {
      throw v1134;
    }
    toast("Evaluation logged ✓");
    window.loadTeacherCASData();
  } catch (v1135) {
    console.error("Error saving CAS:", v1135);
    toast("Failed to save portfolio rating: " + (v1135.message || v1135));
  }
};
window.saveTeacherCASDisability = async function (studentId, outcomeId, accommodation) {
  try {
    const termId = document.getElementById("cas-term")?.value || "First Term";
    const selectedSub = document.getElementById("cas-subject")?.value || "Continuous Assessment";
    const selectedCls = document.getElementById("cas-class")?.value || "Grade 1";
    const selectedTheme = document.getElementById("cas-theme")?.value || "General";
    const isEarly = ["PG", "Nursery", "LKG", "UKG"].includes(selectedCls);
    const classLevel = isEarly ? selectedCls : (selectedCls.match(/grade\s*[1-3]$/i) || selectedCls.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");
    const safeOutcomeId = window.generateCASUUID ? window.generateCASUUID(outcomeId) : outcomeId;
    if (window.ensureCASOutcome) {
      await window.ensureCASOutcome(v1, safeOutcomeId, {
        subject: selectedSub,
        class_level: classLevel,
        theme: selectedTheme,
        indicator_code: String(outcomeId),
        description: "CAS Evaluation Indicator " + outcomeId
      });
    }
    const evalUserId = (window.currentUserProfile?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(window.currentUserProfile.id))
      ? window.currentUserProfile.id
      : null;
    const { data: existing } = await v1.from("cas_student_portfolio_log").select("*").eq("student_id", studentId).eq("outcome_id", safeOutcomeId).eq("term_id", termId).maybeSingle();
    const { error } = await v1.from("cas_student_portfolio_log").upsert({
      ...(existing || {}),
      student_id: studentId,
      outcome_id: safeOutcomeId,
      term_id: termId,
      disability_override: accommodation || null,
      evaluated_by: evalUserId,
      updated_at: new Date().toISOString()
    }, {
      onConflict: "student_id, outcome_id, term_id"
    });
    if (error) {
      console.warn("disability_override save skipped:", error.message || error);
      toast("Accommodation noted locally (DB column unavailable)");
      return;
    }
    toast("Accommodation updated ✓");
  } catch (err) {
    console.warn("saveTeacherCASDisability error:", err);
    toast("Could not save accommodation: " + (err.message || err));
  }
};
window.saveTeacherCASRemarks = async function (studentId, outcomeId, phase, remarksText) {
  try {
    const termId = document.getElementById("cas-term")?.value || "First Term";
    const selectedSub = document.getElementById("cas-subject")?.value || "Continuous Assessment";
    const selectedCls = document.getElementById("cas-class")?.value || "Grade 1";
    const selectedTheme = document.getElementById("cas-theme")?.value || "General";
    const isEarly = ["PG", "Nursery", "LKG", "UKG"].includes(selectedCls);
    const classLevel = isEarly ? selectedCls : (selectedCls.match(/grade\s*[1-3]$/i) || selectedCls.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");
    const safeOutcomeId = window.generateCASUUID ? window.generateCASUUID(outcomeId) : outcomeId;
    if (window.ensureCASOutcome) {
      await window.ensureCASOutcome(v1, safeOutcomeId, {
        subject: selectedSub,
        class_level: classLevel,
        theme: selectedTheme,
        indicator_code: String(outcomeId),
        description: "CAS Evaluation Indicator " + outcomeId
      });
    }
    const evalUserId = (window.currentUserProfile?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(window.currentUserProfile.id))
      ? window.currentUserProfile.id
      : null;
    const colName = phase === 2 ? "phase2_remarks" : "phase1_remarks";
    const cleanText = String(remarksText || "").trim();
    const { data: existing } = await v1.from("cas_student_portfolio_log").select("*").eq("student_id", studentId).eq("outcome_id", safeOutcomeId).eq("term_id", termId).maybeSingle();
    if (!cleanText && !(existing && existing[colName])) return;
    if (existing && (existing[colName] || "") === cleanText) return;
    const basePayload = {
      ...(existing || {}),
      student_id: studentId,
      outcome_id: safeOutcomeId,
      term_id: termId,
      evaluated_by: evalUserId,
      updated_at: new Date().toISOString()
    };
    const { error } = await v1.from("cas_student_portfolio_log").upsert({
      ...basePayload,
      [colName]: cleanText || null
    }, {
      onConflict: "student_id, outcome_id, term_id"
    });
    if (error) {
      const msg = String(error.message || "").toLowerCase();
      if (msg.includes("phase1_remarks") || msg.includes("phase2_remarks") || msg.includes("column") || error.code === "PGRST204" || error.code === "42703") {
        await v1.from("cas_student_portfolio_log").upsert(basePayload, { onConflict: "student_id, outcome_id, term_id" });
        toast("Run supabase/cas_2083_alignment.sql to enable remarks persistence");
        return;
      }
      throw error;
    }
    toast("Remarks saved ✓");
  } catch (err) {
    console.warn("saveTeacherCASRemarks error:", err);
    toast("Could not save remarks: " + (err.message || err));
  }
};
window.loadCASProjectPracticalLogs = async function (studentId, subject, termId, containerId) {
  const el = document.getElementById(containerId || "cas-proj-prac-list");
  if (!el) return;
  try {
    const { data, error } = await v1
      .from("cas_project_practical_logs")
      .select("*")
      .eq("student_id", studentId)
      .eq("subject", subject)
      .eq("term_id", termId)
      .order("recorded_date", { ascending: false });
    if (error) {
      const msg = String(error.message || "").toLowerCase();
      if (msg.includes("does not exist") || msg.includes("schema cache") || error.code === "42P01" || error.code === "PGRST205") {
        el.innerHTML = `<div style="padding:0.5rem; background:#fefce8; border:1px solid #fde047; border-radius:6px; color:#854d0e; font-size:0.74rem;">Table <code>cas_project_practical_logs</code> not yet created. Run <code>supabase/cas_2083_alignment.sql</code> to enable saving Project/Practical logs.</div>`;
        return;
      }
      throw error;
    }
    const rows = data || [];
    if (rows.length === 0) {
      el.innerHTML = `<div style="font-size:0.75rem; color:var(--text-muted); font-style:italic;">No project or practical work logged for this subject/term yet.</div>`;
      return;
    }
    el.innerHTML = `<table style="width:100%; border-collapse:collapse; font-size:0.75rem; background:#fff; border-radius:6px; overflow:hidden; border:1px solid #bbf7d0;">
      <thead><tr style="background:#dcfce7; color:#166534; text-align:left;"><th style="padding:0.35rem 0.45rem;">Date</th><th style="padding:0.35rem 0.45rem;">Type</th><th style="padding:0.35rem 0.45rem;">Unit</th><th style="padding:0.35rem 0.45rem;">Title &amp; Outcomes</th><th style="padding:0.35rem 0.45rem; text-align:center;">Level</th><th style="padding:0.35rem 0.45rem;">Feedback</th></tr></thead>
      <tbody>${rows.map(r => {
        const dt = r.recorded_date ? String(r.recorded_date).substring(0, 10) : "-";
        const outTxt = Array.isArray(r.outcomes_covered) ? r.outcomes_covered.join(", ") : (r.outcomes_covered || "");
        return `<tr style="border-top:1px solid #e2e8f0;"><td style="padding:0.35rem 0.45rem; white-space:nowrap;">${escapeHtml(dt)}</td><td style="padding:0.35rem 0.45rem; text-transform:capitalize;">${escapeHtml(r.work_type || "-")}</td><td style="padding:0.35rem 0.45rem;">${escapeHtml(r.unit || "-")}</td><td style="padding:0.35rem 0.45rem;"><strong>${escapeHtml(r.title || "")}</strong>${outTxt ? `<div style="font-size:0.68rem; color:#64748b;">Outcomes: ${escapeHtml(outTxt)}</div>` : ""}</td><td style="padding:0.35rem 0.45rem; text-align:center; font-weight:800; color:#15803d;">${escapeHtml(String(r.rating_level || "-"))}</td><td style="padding:0.35rem 0.45rem;">${escapeHtml(r.feedback || "")}</td></tr>`;
      }).join("")}</tbody></table>`;
  } catch (err) {
    console.warn("loadCASProjectPracticalLogs error:", err);
    el.innerHTML = `<div style="font-size:0.74rem; color:var(--text-muted);">Project/Practical logs unavailable (${escapeHtml(err.message || String(err))}).</div>`;
  }
};
window.saveCASProjectPracticalLog = async function (studentId, subject, termId, classLevel) {
  try {
    const unit = document.getElementById("cas-pp-unit")?.value?.trim() || "";
    const workType = document.getElementById("cas-pp-type")?.value || "project";
    const ratingLevel = parseInt(document.getElementById("cas-pp-rating")?.value || "3", 10);
    const dateVal = document.getElementById("cas-pp-date")?.value || new Date().toISOString().substring(0, 10);
    const outcomesRaw = document.getElementById("cas-pp-outcomes")?.value?.trim() || "";
    const title = document.getElementById("cas-pp-title")?.value?.trim() || "";
    const feedback = document.getElementById("cas-pp-feedback")?.value?.trim() || "";
    if (!title) {
      toast("Please enter a title/work detail.");
      return;
    }
    const outcomesCovered = outcomesRaw ? outcomesRaw.split(",").map(s => s.trim()).filter(Boolean) : [];
    const evalUserId = (window.currentUserProfile?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(window.currentUserProfile.id))
      ? window.currentUserProfile.id
      : null;
    const recDate = (() => {
      const d = new Date(dateVal);
      return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
    })();
    const { error } = await v1.from("cas_project_practical_logs").insert({
      student_id: studentId,
      term_id: termId,
      class_level: classLevel,
      subject: subject,
      unit: unit || null,
      work_type: workType,
      outcomes_covered: outcomesCovered,
      title: title,
      rating_level: ratingLevel,
      feedback: feedback || null,
      recorded_date: recDate,
      evaluated_by: evalUserId
    });
    if (error) {
      const msg = String(error.message || "").toLowerCase();
      if (msg.includes("does not exist") || msg.includes("schema cache") || error.code === "42P01" || error.code === "PGRST205") {
        toast("Run supabase/cas_2083_alignment.sql to enable Project/Practical logs");
        return;
      }
      throw error;
    }
    toast("Project/Practical log saved ✓");
    const tEl = document.getElementById("cas-pp-title"); if (tEl) tEl.value = "";
    const oEl = document.getElementById("cas-pp-outcomes"); if (oEl) oEl.value = "";
    const fEl = document.getElementById("cas-pp-feedback"); if (fEl) fEl.value = "";
    window.loadCASProjectPracticalLogs(studentId, subject, termId, "cas-proj-prac-list");
  } catch (err) {
    console.warn("saveCASProjectPracticalLog error:", err);
    toast("Could not save log: " + (err.message || err));
  }
};
window.switchTeacherCasMode = function(mode) {
    window._currentTeacherCasMode = mode;
    const cdcTab = document.getElementById('tab-cas-cdc');
    const weeklyTab = document.getElementById('tab-cas-weekly');
    const cdcFilters = document.getElementById('cas-cdc-filters');
    
    if (mode === 'cdc') {
        if (cdcTab) {
            cdcTab.classList.add('active');
            cdcTab.style.borderBottom = '2px solid var(--primary)';
            cdcTab.style.color = 'var(--primary)';
            cdcTab.style.fontWeight = '700';
        }
        if (weeklyTab) {
            weeklyTab.classList.remove('active');
            weeklyTab.style.borderBottom = 'none';
            weeklyTab.style.color = 'var(--text-muted)';
            weeklyTab.style.fontWeight = '500';
        }
        if (cdcFilters) cdcFilters.style.display = 'flex';
    } else {
        if (weeklyTab) {
            weeklyTab.classList.add('active');
            weeklyTab.style.borderBottom = '2px solid var(--primary)';
            weeklyTab.style.color = 'var(--primary)';
            weeklyTab.style.fontWeight = '700';
        }
        if (cdcTab) {
            cdcTab.classList.remove('active');
            cdcTab.style.borderBottom = 'none';
            cdcTab.style.color = 'var(--text-muted)';
            cdcTab.style.fontWeight = '500';
        }
        if (cdcFilters) cdcFilters.style.display = 'none';
    }
    if (typeof window.loadTeacherCASData === 'function') window.loadTeacherCASData();
};

window.fetchLessonPlans = async function() {
    if (!window.state.lessonPlans) {
        window.state.lessonPlans = {};
    }
    try {
        const assignmentsInfo = getTeacherAssignments();
        let query = window.supabaseClient
            .from('lesson_plans')
            .select('*')
            .order('date', { ascending: false });

        if (!assignmentsInfo.isAdmin) {
            const myTeacherId = assignmentsInfo.teacherId || window.currentUser?.id;
            if (myTeacherId) {
                query = query.eq('teacher_id', myTeacherId);
            } else if (assignmentsInfo.assignments && assignmentsInfo.assignments.length > 0) {
                const allowedClasses = assignmentsInfo.assignments.map(a => a.className).filter(Boolean);
                if (allowedClasses.length > 0) {
                    query = query.in('class_name', allowedClasses);
                }
            }
        }

        const { data, error } = await query;
        if (error) {
            console.error("Error fetching lesson plans:", error);
            return;
        }
        window.state.lessonPlans = {};
        (data || []).forEach(plan => {
            window.state.lessonPlans[plan.id] = plan;
        });
    } catch (err) {
        console.error("fetchLessonPlans err", err);
    }
};

window.openAddLessonPlan = function() {
    const s = window.state;
    const assignmentsInfo = getTeacherAssignments();
    const classOpts = assignmentsInfo.isAdmin ? window.CLASS_OPTIONS : assignmentsInfo.assignments.map(a => a.className);
    const selectedClass = s.selectedLpClass || classOpts[0];
    const subjects = assignmentsInfo.isAdmin 
        ? (s.classSubjects?.[selectedClass] || s.subjects || [])
        : [...new Set(assignmentsInfo.assignments.filter(a => a.className === selectedClass).flatMap(a => a.subjects || []))];
    const today = window.getToday();

    window.openModal(`
        <div class="modal-handle"></div>
        <p class="modal-title">Create Lesson Plan</p>
        <div class="form-group">
            <label class="form-label">Class</label>
            <select class="form-input" id="lp-class" onchange="window._updateLpSubjects(this.value)">
                ${classOpts.map(c => `<option value="${c}" ${c === selectedClass ? "selected" : ""}>${c}</option>`).join("")}
            </select>
        </div>
        <div class="form-group">
            <label class="form-label">Subject</label>
            <select class="form-input" id="lp-subject">
                ${subjects.map(sub => `<option value="${sub}">${sub}</option>`).join("")}
            </select>
        </div>
        <div class="form-group">
            <label class="form-label">Date</label>
            <input type="text" class="form-input nepali-date-picker" id="lp-date" value="${s.selectedLpDate || today}">
        </div>
        <div class="form-group">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
                <label class="form-label" style="margin-bottom:0; font-weight:700;">Topic / Unit</label>
                <div style="display:flex; gap:0.4rem;">
                    <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('lp-camera').click()" style="color:#2563eb;font-size:0.75rem;padding:0.3rem 0.6rem;min-height:0;height:auto;border:1px solid #bfdbfe;border-radius:6px;background:#eff6ff;"><i data-lucide="camera" style="width:13px;height:13px;margin-right:3px"></i> Photo</button>
                    <button type="button" class="btn btn-ghost btn-sm" onclick="window.generateAILessonPlan()" style="color:#7c3aed;font-size:0.75rem;padding:0.3rem 0.6rem;min-height:0;height:auto;border:1px solid #c4b5fd;border-radius:6px;background:#f5f3ff;"><i data-lucide="sparkles" style="width:13px;height:13px;margin-right:3px"></i> Text AI</button>
                </div>
            </div>
            <input type="file" id="lp-camera" accept="image/*" capture="environment" onchange="window.generateLessonPlanFromImage(event)" style="display:none;">
            <input type="text" class="form-input lp-input" id="lp-topic" placeholder="e.g. Life Saving Inventions">
        </div>
        <div class="form-group">
            <label class="form-label">Learning Objectives</label>
            <textarea class="form-input lp-input lp-textarea" id="lp-objectives" placeholder="What will students learn?"></textarea>
        </div>
        <div class="form-group">
            <label class="form-label">Key Activities</label>
            <textarea class="form-input lp-input lp-textarea" id="lp-activities" placeholder="Describe the activities..."></textarea>
        </div>
        <div class="form-group">
            <label class="form-label">Materials Needed</label>
            <input type="text" class="form-input lp-input" id="lp-materials" placeholder="e.g. Projector, Worksheets">
        </div>
        <div class="form-group">
            <label class="form-label">Assessment / Homework</label>
            <input type="text" class="form-input lp-input" id="lp-assessment" placeholder="How will you measure learning?">
        </div>
        <div class="form-group" style="display:flex; align-items:center; gap:0.5rem; margin-top:0.5rem; margin-bottom:1rem;">
            <input type="checkbox" id="lp-hidden" style="width:18px; height:18px;">
            <label class="form-label" for="lp-hidden" style="margin:0; cursor:pointer; display:flex; align-items:center; gap:0.25rem;">
                <i data-lucide="eye-off" style="width:14px; height:14px;"></i> Hide from Parents
            </label>
        </div>
        <button class="btn btn-primary btn-block" onclick="window.saveLessonPlan()"><i data-lucide="check"></i> Save Plan</button>
    `);
    
    if (typeof window.initNepaliDatePicker === "function") {
        window.initNepaliDatePicker();
    }
};

window._updateLpSubjects = function(className) {
    const assignmentsInfo = getTeacherAssignments();
    const subjects = assignmentsInfo.isAdmin 
        ? (window.state.classSubjects?.[className] || window.state.subjects || [])
        : [...new Set(assignmentsInfo.assignments.filter(a => a.className === className).flatMap(a => a.subjects || []))];
    const subEl = document.getElementById("lp-subject");
    if (subEl) {
        subEl.innerHTML = subjects.map(sub => `<option value="${sub}">${sub}</option>`).join("");
    }
};

window.openEditLessonPlan = function(id) {
    const plan = window.state.lessonPlans[id];
    if (!plan) return;
    
    const assignmentsInfo = getTeacherAssignments();
    const classOpts = assignmentsInfo.isAdmin ? window.CLASS_OPTIONS : assignmentsInfo.assignments.map(a => a.className);
    const subjects = assignmentsInfo.isAdmin 
        ? (window.state.classSubjects?.[plan.class_name] || window.state.subjects || [])
        : [...new Set(assignmentsInfo.assignments.filter(a => a.className === plan.class_name).flatMap(a => a.subjects || []))];

    window.openModal(`
        <div class="modal-handle"></div>
        <p class="modal-title">Edit Lesson Plan</p>
        <input type="hidden" id="lp-id" value="${plan.id}">
        <div class="form-group">
            <label class="form-label">Class</label>
            <select class="form-input" id="lp-class" onchange="window._updateLpSubjects(this.value)">
                ${classOpts.map(c => `<option value="${c}" ${c === plan.class_name ? "selected" : ""}>${c}</option>`).join("")}
            </select>
        </div>
        <div class="form-group">
            <label class="form-label">Subject</label>
            <select class="form-input" id="lp-subject">
                ${subjects.map(sub => `<option value="${sub}" ${sub === plan.subject ? "selected" : ""}>${sub}</option>`).join("")}
            </select>
        </div>
        <div class="form-group">
            <label class="form-label">Date</label>
            <input type="text" class="form-input nepali-date-picker" id="lp-date" value="${plan.date}">
        </div>
        <div class="form-group">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
                <label class="form-label" style="margin-bottom:0; font-weight:700;">Topic / Unit</label>
                <div style="display:flex; gap:0.4rem;">
                    <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('lp-camera').click()" style="color:#2563eb;font-size:0.75rem;padding:0.3rem 0.6rem;min-height:0;height:auto;border:1px solid #bfdbfe;border-radius:6px;background:#eff6ff;"><i data-lucide="camera" style="width:13px;height:13px;margin-right:3px"></i> Photo</button>
                    <button type="button" class="btn btn-ghost btn-sm" onclick="window.generateAILessonPlan()" style="color:#7c3aed;font-size:0.75rem;padding:0.3rem 0.6rem;min-height:0;height:auto;border:1px solid #c4b5fd;border-radius:6px;background:#f5f3ff;"><i data-lucide="sparkles" style="width:13px;height:13px;margin-right:3px"></i> Text AI</button>
                </div>
            </div>
            <input type="file" id="lp-camera" accept="image/*" capture="environment" onchange="window.generateLessonPlanFromImage(event)" style="display:none;">
            <input type="text" class="form-input lp-input" id="lp-topic" value="${escapeHtml(plan.topic)}">
        </div>
        <div class="form-group">
            <label class="form-label">Learning Objectives</label>
            <textarea class="form-input lp-input lp-textarea" id="lp-objectives">${escapeHtml(plan.objectives || "")}</textarea>
        </div>
        <div class="form-group">
            <label class="form-label">Key Activities</label>
            <textarea class="form-input lp-input lp-textarea" id="lp-activities">${escapeHtml(plan.activities || "")}</textarea>
        </div>
        <div class="form-group">
            <label class="form-label">Materials Needed</label>
            <input type="text" class="form-input lp-input" id="lp-materials" value="${escapeHtml(plan.materials || "")}">
        </div>
        <div class="form-group">
            <label class="form-label">Assessment / Homework</label>
            <input type="text" class="form-input lp-input" id="lp-assessment" value="${escapeHtml(plan.assessment || "")}">
        </div>
        <div class="form-group" style="display:flex; align-items:center; gap:0.5rem; margin-top:0.5rem; margin-bottom:1rem;">
            <input type="checkbox" id="lp-hidden" style="width:18px; height:18px;" ${plan.is_hidden ? "checked" : ""}>
            <label class="form-label" for="lp-hidden" style="margin:0; cursor:pointer; display:flex; align-items:center; gap:0.25rem;">
                <i data-lucide="eye-off" style="width:14px; height:14px;"></i> Hide from Parents
            </label>
        </div>
        <button class="btn btn-primary btn-block" onclick="window.saveLessonPlan(true)"><i data-lucide="save"></i> Update Plan</button>
    `);
    
    if (typeof window.initNepaliDatePicker === "function") {
        window.initNepaliDatePicker();
    }
};

let _savingLessonPlan = false;
window.saveLessonPlan = async function(isEdit = false) {
    if (_savingLessonPlan) return;
    const id = isEdit ? document.getElementById("lp-id").value : undefined;
    const className = document.getElementById("lp-class").value;
    const subject = document.getElementById("lp-subject").value;
    let date = document.getElementById("lp-date").value;
    const topic = document.getElementById("lp-topic").value.trim();
    const objectives = document.getElementById("lp-objectives").value.trim();
    const activities = document.getElementById("lp-activities").value.trim();
    const materials = document.getElementById("lp-materials").value.trim();
    const assessment = document.getElementById("lp-assessment").value.trim();
    const isHidden = document.getElementById("lp-hidden").checked;

    if (!topic) {
        toast("Topic is required");
        return;
    }
    
    // Convert Bikram Sambat (2070-2099) date string to valid Gregorian AD date for lesson_plans.date TIMESTAMPTZ
    let dbDate = (date || "").trim();
    if (/^20[789]\d-\d{2}-\d{2}$/.test(dbDate)) {
        if (window.NepaliFunctions && typeof window.NepaliFunctions.BS2AD === "function") {
            const converted = window.NepaliFunctions.BS2AD(dbDate, "YYYY-MM-DD", "YYYY-MM-DD");
            if (converted && /^\d{4}-\d{2}-\d{2}$/.test(converted)) {
                dbDate = converted;
            }
        }
    }
    if (!dbDate) {
        dbDate = new Date().toISOString().slice(0, 10);
    }

    const payload = {
        class_name: className,
        subject,
        date: dbDate,
        topic,
        objectives,
        activities,
        materials,
        assessment,
        is_hidden: isHidden,
        teacher_id: window.currentUser?.id || window.currentUserProfile?.id || null
    };

    _savingLessonPlan = true;
    try {
        let result;
        if (isEdit) {
            result = await v1.from('lesson_plans').update(payload).eq('id', id).select().single();
        } else {
            result = await v1.from('lesson_plans').insert(payload).select().single();
        }

        if (result.error) throw result.error;
        
        window.state.lessonPlans[result.data.id] = result.data;
        toast("Lesson plan saved!");
        closeModal();
        window.switchView('lessonPlan');
    } catch (err) {
        console.error("saveLessonPlan error:", err);
        toast("Error saving lesson plan: " + (err.message || err));
    } finally {
        _savingLessonPlan = false;
    }
};

window.deleteLessonPlan = async function(id) {
    if (!confirm("Delete this lesson plan?")) return;
    try {
        const { error } = await v1.from('lesson_plans').delete().eq('id', id);
        if (error) throw error;
        
        delete window.state.lessonPlans[id];
        toast("Lesson plan deleted");
        window.switchView('lessonPlan');
    } catch (err) {
        console.error("deleteLessonPlan error:", err);
        toast("Error deleting lesson plan");
    }
};

window.generateAILessonPlan = async function() {
    const cls = document.getElementById("lp-class")?.value || "";
    const sub = document.getElementById("lp-subject")?.value || "";
    const topic = document.getElementById("lp-topic")?.value.trim() || "";
    if (!topic) {
        toast("Please enter a Topic first to generate a lesson plan.");
        return;
    }
    
    toast("✨ Generating lesson plan via AI... Please wait.");
    
    const btnEl = (window.event && window.event.currentTarget) ? window.event.currentTarget : document.querySelector("button[onclick*='generateAILessonPlan']");
    const originalBtnHTML = btnEl ? btnEl.innerHTML : "";
    if (btnEl) {
        btnEl.innerHTML = '<span class="spinner" style="width:12px;height:12px;border-width:2px;display:inline-block;margin-right:4px;"></span> Generating...';
        btnEl.disabled = true;
    }

    try {
        const ENDPOINTS = [
            { url: "https://open.bigmodel.cn/api/paas/v4/chat/completions", model: "glm-4-flash-250414" },
            { url: "https://open.bigmodel.cn/api/paas/v4/chat/completions", model: "glm-4.7-flash" },
            { url: "https://open.bigmodel.cn/api/paas/v4/chat/completions", model: "glm-4-flash" },
            { url: "https://api.z.ai/api/openai/v1/chat/completions",        model: "glm-4-flash-250414" },
            { url: "https://open.bigmodel.cn/api/paas/v4/chat/completions", model: "glm-5.3-flash" },
            { url: "https://open.bigmodel.cn/api/paas/v4/chat/completions", model: "glm-4.7" }
        ];
        
        const promptText = `I need you to generate a highly tailored daily lesson plan.
Class: ${cls}
Subject: ${sub}
Topic: ${topic}

Please strictly follow the predefined aspects for this specific Class and Subject from your system instructions. Ensure the lesson plan is highly tailored to the students' level.
Respond strictly with a JSON object. Do not wrap in markdown tags like \`\`\`json. 
The JSON must have the following keys:
"objectives": "SMART Learning objectives with behavioral action verbs",
"activities": "Highly detailed, actionable classroom activities using the appropriate framework. Explicitly integrate play-way methods linked to daily Nepali customs where applicable and provide useful online resource links.",
"materials": "Required low-cost/local materials and any specific digital links",
"assessment": "Continuous Assessment (CAS) or homework connected to daily life"`;
        
        let response = null;
        let success = false;
        
        const systemPrompt = `You are an expert Educational Planner AI aligned with the National Curriculum Framework (NCF) of Nepal.
You must adapt the lesson plan structure based on the grade/class level provided:

1. ECED / Early Years (PG, Nursery, LKG, UKG):
- Focus: Play-based, multi-sensory, and socio-emotional development.
- Activities: Warm-up song/rhyme -> Guided free play -> Storytelling/Activity -> Clean-up. Include Learning Centers.
- Detail: Provide detailed, actionable play-way methods deeply linked to daily Nepali customs, culture, and household routines (e.g., local festivals, food, family roles). Suggest relevant YouTube links, songs, or specific digital resources for these activities.
- Assessment: Observation Checklist (participation, motor skills).

2. Primary / Basic Level (Grades 1-3):
- Focus: Interdisciplinary thematic integration (Ekatrit Pathyakram).
- Activities: Introduction (Hook) -> Core Exploration (integrated math/language/social) -> Practice.
- Detail: Provide experiential and play-way activities linked to daily Nepali customs. Include suggestions for specific digital resources or educational links.
- Assessment: Observational CAS rubric (Grade A/B/C).

3. Upper Basic Level (Grades 4-8):
- Focus: Subject-specific inquiry (5E for STEM, ERCA for Social Studies, 3-Stage for Languages).
- Activities: Engage (Hook) -> Explore & Explain -> Elaborate (Local context application).
- Assessment: Exit ticket, quiz, or presentation.

4. Secondary Level (Grades 9-12):
- Focus: Competency & inquiry-based, higher-order cognitive skills (Bloom's Taxonomy).
- Activities: Problem Statement -> Investigation (Independent/group research, PBL) -> Synthesis & Presentation.
- Assessment: Rubrics measuring analytical depth, reflective journals.

Universal Guidelines:
- Objectives: Follow SMART criteria with behavioral action verbs.
- Materials: Focus on low-cost/no-cost local materials and digital aids.
- Incorporate Universal Design for Learning (UDL) principles and local contextualization.`;

        let data = null;
        const models = ["glm-4-flash-250414", "glm-4.7-flash", "glm-4-flash", "glm-5.3-flash", "glm-4.7"];
        for (const model of models) {
            try {
                data = await callGlmCompletion({
                    model,
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: promptText }
                    ],
                    response_format: { type: "json_object" }
                });
                if (data?.choices?.[0]?.message?.content) break;
            } catch(e) {
                console.warn("Model failed:", model, e);
            }
        }

        if (!data) throw new Error("All AI models failed");
        let content = data.choices?.[0]?.message?.content;
        if (!content) throw new Error("Invalid AI response format");
        
        // Clean up markdown block if present
        content = content.replace(/```json/g, '').replace(/```/g, '').trim();
        const jsonResult = JSON.parse(content);

        if (jsonResult.objectives && document.getElementById("lp-objectives")) document.getElementById("lp-objectives").value = jsonResult.objectives;
        if (jsonResult.activities && document.getElementById("lp-activities")) document.getElementById("lp-activities").value = jsonResult.activities;
        if (jsonResult.materials && document.getElementById("lp-materials")) document.getElementById("lp-materials").value = jsonResult.materials;
        if (jsonResult.assessment && document.getElementById("lp-assessment")) document.getElementById("lp-assessment").value = jsonResult.assessment;
        
        toast("✨ Lesson plan generated! Please review and click Save Plan below to publish it.");
    } catch (err) {
        console.error("AI Generation Error:", err);
        toast("Failed to generate AI lesson plan. Check console.");
    } finally {
        if (btnEl) {
            btnEl.innerHTML = originalBtnHTML;
            btnEl.disabled = false;
        }
    }
};

window.generateLessonPlanFromImage = async function(event) {
    const file = event?.target?.files?.[0];
    if (!file) return;

    toast("📷 Processing image... Please wait.");
    const photoBtn = document.querySelector("button[onclick*='lp-camera']");
    const origPhotoHtml = photoBtn ? photoBtn.innerHTML : "";
    if (photoBtn) { photoBtn.disabled = true; photoBtn.textContent = "Processing..."; }

    const resetBtn = () => {
        if (photoBtn) { photoBtn.disabled = false; photoBtn.innerHTML = origPhotoHtml; }
        if (event?.target) event.target.value = "";
    };

    const img = new Image();
    const reader = new FileReader();

    reader.onerror = function() {
        console.error("Lesson plan image read error:", reader.error);
        toast("Failed to read selected image.");
        resetBtn();
    };
    img.onerror = function() {
        toast("Invalid or unreadable image file.");
        resetBtn();
    };

    reader.onload = function(e) {
        img.src = e.target.result;
    };

    img.onload = async function() {
        const MAX_DIM = 1024;
        let width = img.width;
        let height = img.height;

        if (width > MAX_DIM || height > MAX_DIM) {
            const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const base64Data = canvas.toDataURL('image/jpeg', 0.6); // 60% quality
        
        const cls = document.getElementById("lp-class")?.value || "";
        const sub = document.getElementById("lp-subject")?.value || "";
        const topic = document.getElementById("lp-topic")?.value.trim() || "Determine from image";

        try {
            const promptText = `Analyze this textbook page or material. Generate a daily lesson plan for Class: ${cls}, Subject: ${sub}, Topic: ${topic}. 
Respond strictly with a JSON object. Do not wrap in markdown tags like \`\`\`json. 
The JSON must have the following keys:
"topic": "Extract strictly a short, concise 2 to 5 words topic title only (e.g. 'Life Saving Inventions' or 'Photosynthesis'). Strictly do NOT include reading passages, questions, paragraphs, or body text.",
"objectives": "SMART Learning objectives with behavioral action verbs",
"activities": "Highly detailed, actionable classroom activities using the appropriate framework. For ECED and Basic Level, explicitly integrate play-way methods linked to daily Nepali customs (festivals, food, family chores) and provide useful online resource links (e.g., YouTube video ideas or songs).",
"materials": "Required low-cost/local materials and any specific digital links",
"assessment": "Continuous Assessment (CAS) or homework connected to daily life based on the page"`;

            const systemPrompt = `You are an expert Educational Planner AI aligned with the National Curriculum Framework (NCF) of Nepal.
You must adapt the lesson plan structure based on the grade/class level provided:

1. ECED / Early Years (PG, Nursery, LKG, UKG):
- Focus: Play-based, multi-sensory, and socio-emotional development.
- Activities: Warm-up song/rhyme -> Guided free play -> Storytelling/Activity -> Clean-up. Include Learning Centers.
- Detail: Provide detailed, actionable play-way methods deeply linked to daily Nepali customs, culture, and household routines (e.g., local festivals, food, family roles). Suggest relevant YouTube links, songs, or specific digital resources for these activities.
- Assessment: Observation Checklist (participation, motor skills).

2. Primary / Basic Level (Grades 1-3):
- Focus: Interdisciplinary thematic integration (Ekatrit Pathyakram).
- Activities: Introduction (Hook) -> Core Exploration (integrated math/language/social) -> Practice.
- Detail: Provide experiential and play-way activities linked to daily Nepali customs. Include suggestions for specific digital resources or educational links.
- Assessment: Observational CAS rubric (Grade A/B/C).

3. Upper Basic Level (Grades 4-8):
- Focus: Subject-specific inquiry (5E for STEM, ERCA for Social Studies, 3-Stage for Languages).
- Activities: Engage (Hook) -> Explore & Explain -> Elaborate (Local context application).
- Assessment: Exit ticket, quiz, or presentation.

4. Secondary Level (Grades 9-12):
- Focus: Competency & inquiry-based, higher-order cognitive skills (Bloom's Taxonomy).
- Activities: Problem Statement -> Investigation (Independent/group research, PBL) -> Synthesis & Presentation.
- Assessment: Rubrics measuring analytical depth, reflective journals.

Universal Guidelines:
- Objectives: Follow SMART criteria with behavioral action verbs.
- Materials: Focus on low-cost/no-cost local materials and digital aids.
- Incorporate Universal Design for Learning (UDL) principles and local contextualization.`;

            const data = await callGlmCompletion({
                model: "glm-4v-plus",
                messages: [
                    { role: "system", content: systemPrompt },
                    { 
                        role: "user", 
                        content: [
                            { type: "text", text: promptText },
                            { type: "image_url", image_url: { url: base64Data } }
                        ]
                    }
                ]
            });
            let content = data.choices?.[0]?.message?.content;
            if (!content) throw new Error("Invalid AI response format");
            content = content.replace(/```json/g, '').replace(/```/g, '').trim();
            const jsonResult = JSON.parse(content);

            const topicEl = document.getElementById("lp-topic");
            if (jsonResult.topic && topicEl && topicEl.value.trim() === "") {
                let cleanTopic = String(jsonResult.topic).split('\n')[0].replace(/^(Topic|Unit|Chapter|Lesson)\s*[:\-]\s*/i, '').trim();
                if (cleanTopic.length > 60) cleanTopic = cleanTopic.substring(0, 60).trim();
                topicEl.value = cleanTopic;
            }
            const objEl = document.getElementById("lp-objectives");
            const actEl = document.getElementById("lp-activities");
            const matEl = document.getElementById("lp-materials");
            const assEl = document.getElementById("lp-assessment");
            if (jsonResult.objectives && objEl) objEl.value = jsonResult.objectives;
            if (jsonResult.activities && actEl) actEl.value = jsonResult.activities;
            if (jsonResult.materials && matEl) matEl.value = jsonResult.materials;
            if (jsonResult.assessment && assEl) assEl.value = jsonResult.assessment;
            
            toast("✨ Vision Lesson plan generated! Please review and click Save Plan below.");
        } catch (err) {
            console.error("AI Vision Error:", err);
            toast("Failed to process image with AI: " + (err?.message || "Unknown error"));
        } finally {
            resetBtn();
        }
    };
    reader.readAsDataURL(file);
};


// ─── Three-Way Realtime Sync: Teacher Portal ↔ Admin EduScore Tab ↔ Exam Portal ─────────────────
// Initialized ONLY after validateSession() + profile load so role/user ID are verified and scoped.
window._teacherMarksSyncChannel = null;
window.initTeacherMarksSync = function initTeacherMarksSync() {
  if (!window.supabaseClient || !window.currentUser || !window.currentUserProfile) return;
  if (window._teacherMarksSyncChannel) {
    try { window.supabaseClient.removeChannel(window._teacherMarksSyncChannel); } catch (_e) {}
    window._teacherMarksSyncChannel = null;
  }
  const profileRole = String(window.currentUserProfile.role || '').toLowerCase();
  const isTeacher = profileRole === 'teacher';
  if (!isTeacher && profileRole !== 'admin') return;
  const filterParams = isTeacher
    ? { event: '*', schema: 'public', table: 'marks', filter: 'teacher_id=eq.' + window.currentUser.id }
    : { event: '*', schema: 'public', table: 'marks' };
  window._teacherMarksSyncChannel = window.supabaseClient.channel('teacher-marks-sync-' + window.currentUser.id)
    .on('postgres_changes', filterParams, payload => {
      const row = payload.new;
      if (!row) return;
      const { term, student_id: sid, subject: sub, theory_marks, practical_marks, value } = row;
      if (!term || !sid || !sub) return;

      const normSub = window.normalizeSubjectName ? window.normalizeSubjectName(sub) : sub;
      let stateChanged = false;

      // ── 1. Update in-memory marks state (theory) ─────────────────────────
      if (theory_marks !== undefined && theory_marks !== null) {
        if (!state.marks[term]) state.marks[term] = {};
        if (!state.marks[term][sid]) state.marks[term][sid] = {};
        state.marks[term][sid][normSub] = theory_marks;
        stateChanged = true;
      }

      // ── 2. Update in-memory practical state ──────────────────────────────
      if (practical_marks !== undefined && practical_marks !== null) {
        if (!state.practicalMarks) state.practicalMarks = {};
        if (!state.practicalMarks[term]) state.practicalMarks[term] = {};
        if (!state.practicalMarks[term][sid]) state.practicalMarks[term][sid] = {};
        state.practicalMarks[term][sid][normSub] = {
          breakdown: state.practicalMarks[term][sid][normSub]?.breakdown || {},
          total_practical_score: practical_marks
        };
        stateChanged = true;
      }

      if (!stateChanged) return;

      // ── 3. Surgically update visible DOM cells (no full re-render / no flicker) ──
      // Only update if the affected term is the currently selected term
      if (term !== state.selectedTerm) return;

      if (state.currentView === 'performance' || state.currentView === 'marks') {
        // Find the marks input for this student + subject combination
        // Input onchange attr: window.updateMarks('SID','SUBJ',this.value)
        const allInputs = document.querySelectorAll('.marks-input');
        allInputs.forEach(inp => {
          const oc = inp.getAttribute('onchange') || '';
          const m = oc.match(/updateMarks\(\s*'([^']*)'\s*,\s*'([^']*)'/);
          if (m && m[1] === String(sid) && m[2] === String(sub)) {
            if (document.activeElement !== inp) {
              inp.value = theory_marks ?? '';
              inp.style.borderColor = '#22c55e';
              inp.style.boxShadow = '0 0 0 2px #dcfce7';
              setTimeout(() => { inp.style.borderColor = ''; inp.style.boxShadow = ''; }, 1800);
            }
          }
          // Also try normalized subject match
          if (oc.includes(`'${sid}'`) && oc.includes(`'${normSub}'`)) {
            if (document.activeElement !== inp) {
              inp.value = theory_marks ?? '';
              inp.style.borderColor = '#22c55e';
              inp.style.boxShadow = '0 0 0 2px #dcfce7';
              setTimeout(() => { inp.style.borderColor = ''; inp.style.boxShadow = ''; }, 1800);
            }
          }
        });
      }

      if (state.currentView === 'practicalmarks') {
        // Practical view shows total_practical_score as button text — just update in-memory,
        // the user will see updated value when they click the evaluate button next time.
        // Optionally show a subtle badge on the student card.
        const studentCards = document.querySelectorAll('.card[data-sid]');
        studentCards.forEach(card => {
          if (card.dataset.sid === sid) {
            card.style.outline = '2px solid #22c55e';
            setTimeout(() => { card.style.outline = ''; }, 2000);
          }
        });
      }
    })
    .subscribe();
};

window.addEventListener('beforeunload', () => {
  if (window.supabaseClient && window._teacherMarksSyncChannel) {
    try { window.supabaseClient.removeChannel(window._teacherMarksSyncChannel); } catch (_e) {}
    window._teacherMarksSyncChannel = null;
  }
});




// ============================================================================
// DIGITAL CDC FINDINGS & EVALUATION MODALS (अनुसूची १, अनुसूची २, व्यावहारिक तथा अभिभावक छलफल)
// ============================================================================

window.openStudentCDCProfileModal = function (studentId) {
  const student = (window.state?.students || []).find(s => String(s.id) === String(studentId)) || (window.allStudents || []).find(s => String(s.id) === String(studentId));
  if (!student) {
    toast("Student not found!");
    return;
  }
  
  let detailsObj = {};
  if (student.parents && student.parents.trim().startsWith("{")) {
    try { detailsObj = JSON.parse(student.parents); } catch(e) {}
  } else if (student.parents) {
    detailsObj.fatherName = student.parents;
  }
  
  const modalHTML = `
    <div class="modal-title" style="color:var(--primary); font-weight:800;">
      📋 CDC Profile & Health Record (अनुसूची १/२ विवरण)
    </div>
    <p style="font-size:0.75rem; color:var(--text-muted); margin-bottom:1rem;">
      Student: <strong>${escapeHtml(student.name)}</strong> (${escapeHtml(student.class)})
    </p>
    
    <form id="cdc-profile-form">
      <div style="max-height:60vh; overflow-y:auto; padding-right:0.5rem;">
        <h4 style="color:#1e3a8a; font-size:0.85rem; margin:0.5rem 0; border-bottom:1px solid #cbd5e1; padding-bottom:0.25rem;">
          १. पारिवारिक र भाषिक विवरण
        </h4>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">बाबुको नाम (Father's Name)</label>
            <input type="text" name="fatherName" class="form-input" value="${escapeHtml(detailsObj.fatherName || "")}">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">बाबुको पेसा (Father's Occupation)</label>
            <input type="text" name="fatherOccupation" class="form-input" value="${escapeHtml(detailsObj.fatherOccupation || "")}">
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">आमाको नाम (Mother's Name)</label>
            <input type="text" name="motherName" class="form-input" value="${escapeHtml(detailsObj.motherName || "")}">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">आमाको पेसा (Mother's Occupation)</label>
            <input type="text" name="motherOccupation" class="form-input" value="${escapeHtml(detailsObj.motherOccupation || "")}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" style="font-size:0.72rem;">घरको ठेगाना (Home Address)</label>
          <input type="text" name="homeAddress" class="form-input" value="${escapeHtml(detailsObj.homeAddress || "")}">
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:0.5rem;">
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">मातृभाषा (Mother Tongue)</label>
            <input type="text" name="motherTongue" class="form-input" value="${escapeHtml(detailsObj.motherTongue || "")}">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">घरमा बोल्ने भाषा</label>
            <input type="text" name="homeLanguage" class="form-input" value="${escapeHtml(detailsObj.homeLanguage || "")}">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">नेपाली दक्षता</label>
            <input type="text" name="nepaliProficiency" class="form-input" value="${escapeHtml(detailsObj.nepaliProficiency || "")}">
          </div>
        </div>
        
        <h4 style="color:#1e3a8a; font-size:0.85rem; margin:1rem 0 0.5rem 0; border-bottom:1px solid #cbd5e1; padding-bottom:0.25rem;">
          २. स्वास्थ्य विवरण र शारीरिक मापन
        </h4>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">तौल (Weight in kg)</label>
            <input type="text" name="weight" class="form-input" placeholder="e.g. 24" value="${escapeHtml(detailsObj.weight || "")}">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">उचाइ (Height in cm)</label>
            <input type="text" name="height" class="form-input" placeholder="e.g. 125" value="${escapeHtml(detailsObj.height || "")}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" style="font-size:0.72rem;">विशेष रोग (Special Disease)</label>
          <input type="text" name="specialDisease" class="form-input" placeholder="कुनै छैन वा विवरण" value="${escapeHtml(detailsObj.specialDisease || "")}">
        </div>
        <div class="form-group">
          <label class="form-label" style="font-size:0.72rem;">अपाङ्गता वा विशेष अवस्था (Disability/Condition)</label>
          <input type="text" name="disability" class="form-input" placeholder="कुनै छैन वा विवरण" value="${escapeHtml(detailsObj.disability || "")}">
        </div>
      </div>
      
      <div style="display:flex; gap:0.5rem; margin-top:1rem;">
        <button type="submit" class="btn btn-primary" style="flex:1;">Save CDC Profile</button>
        <button type="button" class="btn btn-ghost" onclick="window.closeModal()" style="flex:1;">Cancel</button>
      </div>
    </form>
  `;
  
  if (window.openModal) window.openModal(modalHTML);
  
  document.getElementById("cdc-profile-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const updatedDetails = {
      ...detailsObj,
      fatherName: fd.get("fatherName")?.trim() || "",
      fatherOccupation: fd.get("fatherOccupation")?.trim() || "",
      motherName: fd.get("motherName")?.trim() || "",
      motherOccupation: fd.get("motherOccupation")?.trim() || "",
      homeAddress: fd.get("homeAddress")?.trim() || "",
      motherTongue: fd.get("motherTongue")?.trim() || "",
      homeLanguage: fd.get("homeLanguage")?.trim() || "",
      nepaliProficiency: fd.get("nepaliProficiency")?.trim() || "",
      weight: fd.get("weight")?.trim() || "",
      height: fd.get("height")?.trim() || "",
      specialDisease: fd.get("specialDisease")?.trim() || "",
      disability: fd.get("disability")?.trim() || ""
    };
    
    try {
      toast("Saving CDC profile...");
      const client = window.supabaseClient || window.supabaseInstance || window.supabase;
      const { error } = await client.from("students").update({
        parents: JSON.stringify(updatedDetails)
      }).eq("id", studentId);
      
      if (error) throw error;
      
      student.parents = JSON.stringify(updatedDetails);
      toast("CDC Profile Record Saved! ✓");
      window.closeModal();
    } catch(err) {
      console.error("Save profile error:", err);
      toast("Failed to save profile: " + err.message);
    }
  });
};

window.openStudentCDCBehaviorModal = function (studentId, termId = "First Term") {
  const student = (window.state?.students || []).find(s => String(s.id) === String(studentId)) || (window.allStudents || []).find(s => String(s.id) === String(studentId));
  if (!student) {
    toast("Student not found!");
    return;
  }
  
  const modalHTML = `
    <div class="modal-title" style="color:var(--primary); font-weight:800;">
      🤝 व्यवहारिक तथा सामाजिक कौशल मूल्याङ्कन (Behavioral Observations)
    </div>
    <p style="font-size:0.75rem; color:var(--text-muted); margin-bottom:1rem;">
      Student: <strong>${escapeHtml(student.name)}</strong> (${escapeHtml(student.class)}) | Term: <strong>${escapeHtml(termId)}</strong>
    </p>
    
    <form id="cdc-behavior-form">
      <div style="max-height:60vh; overflow-y:auto; padding-right:0.5rem; font-size:0.8rem;">
        
        <div style="background:#f8fafc; padding:0.75rem; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:0.75rem;">
          <strong style="color:#1e3a8a;">१. वर्ग सहभागिता (Class Participation)</strong>
          <div class="form-group" style="margin:0.35rem 0;">
            <label style="font-size:0.7rem; color:#64748b;">विद्यार्थीको अवस्था / कार्य प्रदर्शन</label>
            <input type="text" name="b1_perf" class="form-input" placeholder="e.g. छलफल तथा प्रश्नोत्तरमा सहभागी हुने..." value="कविताको विषयवस्तुमा छलफलमा सहभागी हुने।">
          </div>
          <div style="display:flex; gap:0.5rem; align-items:center;">
            <label style="font-size:0.7rem; font-weight:700;">रेटिङ (1-4):</label>
            <select name="b1_rating" class="form-input" style="width:70px; padding:2px;">
              <option value="4" selected>4 - उच्च</option>
              <option value="3">3 - प्रवीण</option>
              <option value="2">2 - सामान्य</option>
              <option value="1">1 - कमजोर</option>
            </select>
          </div>
          <div class="form-group" style="margin-top:0.35rem;">
            <label style="font-size:0.7rem; color:#64748b;">शिक्षकको टिप्पणी</label>
            <input type="text" name="b1_comm" class="form-input" placeholder="टिप्पणी..." value="सधैं उत्तर दिने प्रयास गर्छ।">
          </div>
        </div>

        <div style="background:#f8fafc; padding:0.75rem; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:0.75rem;">
          <strong style="color:#1e3a8a;">२. सहकार्य र अन्तरक्रिया (Group Work)</strong>
          <div class="form-group" style="margin:0.35rem 0;">
            <input type="text" name="b2_perf" class="form-input" value="साथीहरूसँग मिलेर समूह कार्य गर्ने।">
          </div>
          <div style="display:flex; gap:0.5rem; align-items:center;">
            <label style="font-size:0.7rem; font-weight:700;">रेटिङ (1-4):</label>
            <select name="b2_rating" class="form-input" style="width:70px; padding:2px;">
              <option value="4" selected>4 - उच्च</option>
              <option value="3">3 - प्रवीण</option>
              <option value="2">2 - सामान्य</option>
              <option value="1">1 - कमजोर</option>
            </select>
          </div>
          <div class="form-group" style="margin-top:0.35rem;">
            <input type="text" name="b2_comm" class="form-input" value="समूहमा निकै सक्रिय र मिलनसार छ।">
          </div>
        </div>

        <div style="background:#f8fafc; padding:0.75rem; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:0.75rem;">
          <strong style="color:#1e3a8a;">३. अनुशासन र सफाई (Discipline/Cleanliness)</strong>
          <div class="form-group" style="margin:0.35rem 0;">
            <input type="text" name="b3_perf" class="form-input" value="पोर्टफोलियो सञ्चयमा कार्यहरू व्यवस्थित राख्ने।">
          </div>
          <div style="display:flex; gap:0.5rem; align-items:center;">
            <label style="font-size:0.7rem; font-weight:700;">रेटिङ (1-4):</label>
            <select name="b3_rating" class="form-input" style="width:70px; padding:2px;">
              <option value="4" selected>4 - उच्च</option>
              <option value="3">3 - प्रवीण</option>
              <option value="2">2 - सामान्य</option>
              <option value="1">1 - कमजोर</option>
            </select>
          </div>
          <div class="form-group" style="margin-top:0.35rem;">
            <input type="text" name="b3_comm" class="form-input" value="नोटबुक सधैं सफा र व्यवस्थित राख्छ।">
          </div>
        </div>

        <div style="background:#f8fafc; padding:0.75rem; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:0.75rem;">
          <strong style="color:#1e3a8a;">४. मौखिक प्रस्तुति कौशल (Oral Presentation)</strong>
          <div class="form-group" style="margin:0.35rem 0;">
            <input type="text" name="b4_perf" class="form-input" value="विषय प्रस्तुत गर्दा स्पष्ट उच्चारण गर्ने।">
          </div>
          <div style="display:flex; gap:0.5rem; align-items:center;">
            <label style="font-size:0.7rem; font-weight:700;">रेटिङ (1-4):</label>
            <select name="b4_rating" class="form-input" style="width:70px; padding:2px;">
              <option value="4">4 - उच्च</option>
              <option value="3" selected>3 - प्रवीण</option>
              <option value="2">2 - सामान्य</option>
              <option value="1">1 - कमजोर</option>
            </select>
          </div>
          <div class="form-group" style="margin-top:0.35rem;">
            <input type="text" name="b4_comm" class="form-input" value="प्रस्तुति शैली राम्रो छ, निरन्तर सुधार हुँदैछ।">
          </div>
        </div>

        <div style="background:#f8fafc; padding:0.75rem; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:0.75rem;">
          <strong style="color:#1e3a8a;">५. सिर्जनात्मकता (Creativity)</strong>
          <div class="form-group" style="margin:0.35rem 0;">
            <input type="text" name="b5_perf" class="form-input" value="स्वतन्त्र रूपमा नयाँ विचार वा रचना सिर्जना गर्ने।">
          </div>
          <div style="display:flex; gap:0.5rem; align-items:center;">
            <label style="font-size:0.7rem; font-weight:700;">रेटिङ (1-4):</label>
            <select name="b5_rating" class="form-input" style="width:70px; padding:2px;">
              <option value="4">4 - उच्च</option>
              <option value="3" selected>3 - प्रवीण</option>
              <option value="2">2 - सामान्य</option>
              <option value="1">1 - कमजोर</option>
            </select>
          </div>
          <div class="form-group" style="margin-top:0.35rem;">
            <input type="text" name="b5_comm" class="form-input" value="स्वतन्त्र सिर्जनामा राम्रो प्रयास गर्छ।">
          </div>
        </div>

      </div>
      
      <div style="display:flex; gap:0.5rem; margin-top:1rem;">
        <button type="submit" class="btn btn-primary" style="flex:1;">Save Behavioral Ratings</button>
        <button type="button" class="btn btn-ghost" onclick="window.closeModal()" style="flex:1;">Cancel</button>
      </div>
    </form>
  `;
  
  if (window.openModal) window.openModal(modalHTML);
  
  document.getElementById("cdc-behavior-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const client = window.supabaseClient || window.supabaseInstance || window.supabase;
    
    try {
      toast("Saving behavioral observations...");
      for (let i = 1; i <= 5; i++) {
        const perf = fd.get("b" + i + "_perf")?.trim() || "";
        const rating = fd.get("b" + i + "_rating") || "3";
        const comm = fd.get("b" + i + "_comm")?.trim() || "";
        
        const rawOutcomeId = "behavioral-aspect-" + i;
        const outcomeId = window.generateCASUUID ? window.generateCASUUID(rawOutcomeId) : rawOutcomeId;
        const stuClsBeh = String(student?.class || "");
        const isEarlyBeh = ["PG", "Nursery", "LKG", "UKG"].includes(stuClsBeh);
        const behClassLevel = isEarlyBeh ? stuClsBeh : (stuClsBeh.match(/grade\s*[1-3]$/i) || stuClsBeh.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");
        if (window.ensureCASOutcome) {
          await window.ensureCASOutcome(client, outcomeId, {
            subject: "व्यवहारिक तथा सामाजिक कौशल",
            class_level: behClassLevel,
            theme: "व्यवहार तथा अनुशासन",
            indicator_code: "BEH-" + i,
            description: "Behavioral and Personal Development Aspect " + i
          });
        }
        const evalUserId = (window.currentUserProfile?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(window.currentUserProfile.id))
          ? window.currentUserProfile.id
          : null;
        const meta = {
          student_id: studentId,
          outcome_id: outcomeId,
          term_id: termId,
          phase1_method: perf,
          phase1_rating: parseInt(rating, 10),
          remedial_status: comm,
          evaluated_by: evalUserId,
          updated_at: new Date().toISOString()
        };
        
        const { error: behErr } = await client.from("cas_student_portfolio_log").upsert(meta, {
          onConflict: "student_id, outcome_id, term_id"
        });
        if (behErr) throw behErr;
      }
      toast("Behavioral Observations Saved! ✓");
      window.closeModal();
    } catch(err) {
      console.error("Save behavior error:", err);
      toast("Failed to save behavioral observations: " + err.message);
    }
  });
};

window.openStudentCDCConsultationModal = function (studentId, termId = "First Term") {
  const student = (window.state?.students || []).find(s => String(s.id) === String(studentId)) || (window.allStudents || []).find(s => String(s.id) === String(studentId));
  if (!student) {
    toast("Student not found!");
    return;
  }
  
  const todayNepali = typeof getLocalToday === 'function' ? getLocalToday() : new Date().toISOString().substring(0,10);
  
  const modalHTML = `
    <div class="modal-title" style="color:var(--primary); font-weight:800;">
      💬 अभिभावकसँगको छलफल विवरण (Parent Consultation Log)
    </div>
    <p style="font-size:0.75rem; color:var(--text-muted); margin-bottom:1rem;">
      Student: <strong>${escapeHtml(student.name)}</strong> (${escapeHtml(student.class)}) | Term: <strong>${escapeHtml(termId)}</strong>
    </p>
    
    <form id="cdc-consultation-form">
      <div style="max-height:60vh; overflow-y:auto; padding-right:0.5rem; font-size:0.8rem;">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">छलफल मिति (Meeting Date)</label>
            <input type="text" name="meetingDate" class="form-input nepali-date-picker" value="${todayNepali}">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.72rem;">उपस्थिति (Attendees)</label>
            <input type="text" name="presence" class="form-input" value="विषय शिक्षक, अभिभावक (बाबु/आमा), र विद्यार्थी">
          </div>
        </div>
        
        <div class="form-group" style="margin-top:0.5rem;">
          <label class="form-label" style="font-size:0.72rem; font-weight:700; color:#1e3a8a;">• सकारात्मक पक्ष (Student's Strengths)</label>
          <textarea name="positives" class="form-input" style="height:55px;" placeholder="विद्यार्थीका सबल पक्षहरू...">विद्यार्थी पढाइ र शब्दभण्डारमा निकै बलियो छ। कक्षामा सफा र व्यवस्थित रहन्छ।</textarea>
        </div>
        
        <div class="form-group" style="margin-top:0.5rem;">
          <label class="form-label" style="font-size:0.72rem; font-weight:700; color:#c2410c;">• सुधार आवश्यक पक्ष (Areas Needing Improvement)</label>
          <textarea name="improvement" class="form-input" style="height:55px;" placeholder="सुधार गर्नुपर्ने पक्षहरू...">व्याकरणको पहिचानमा केही कमजोरी छ, निरन्तर अभ्यास आवश्यक छ।</textarea>
        </div>

        <div class="form-group" style="margin-top:0.5rem;">
          <label class="form-label" style="font-size:0.72rem; font-weight:700; color:#047857;">• घरपरिवारको कार्ययोजना (Home Action Plan for Parents)</label>
          <textarea name="actionPlan" class="form-input" style="height:55px;" placeholder="अभिभावकले घरमा गर्नुपर्ने सहयोग...">अभिभावकले दैनिक कम्तीमा १५ मिनेट कथा वा कविता उच्चारण गराएर सुनाउने र अभ्यास गराउने।</textarea>
        </div>

        <div class="form-group" style="margin-top:0.5rem;">
          <label class="form-label" style="font-size:0.72rem; font-weight:700; color:#1e3a8a;">• अभिभावकको प्रतिक्रिया (Parent's Feedback)</label>
          <textarea name="parentResponse" class="form-input" style="height:50px;" placeholder="अभिभावकको भनाइ...">शिक्षकको सुझावमा सहमत भई घरबाट सहयोग गर्ने प्रतिबद्धता।</textarea>
        </div>
      </div>
      
      <div style="display:flex; gap:0.5rem; margin-top:1rem;">
        <button type="submit" class="btn btn-primary" style="flex:1;">Save Consultation Log</button>
        <button type="button" class="btn btn-ghost" onclick="window.closeModal()" style="flex:1;">Cancel</button>
      </div>
    </form>
  `;
  
  if (window.openModal) window.openModal(modalHTML);
  
  document.getElementById("cdc-consultation-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const client = window.supabaseClient || window.supabaseInstance || window.supabase;
    
    const payload = {
      meetingDate: fd.get("meetingDate")?.trim() || "",
      presence: fd.get("presence")?.trim() || "",
      positives: fd.get("positives")?.trim() || "",
      improvement: fd.get("improvement")?.trim() || "",
      actionPlan: fd.get("actionPlan")?.trim() || "",
      parentResponse: fd.get("parentResponse")?.trim() || ""
    };
    
    try {
      toast("Saving consultation log...");
      const rawOutcomeId = "parent-consultation-log";
      const outcomeId = window.generateCASUUID ? window.generateCASUUID(rawOutcomeId) : rawOutcomeId;
      const stuClsCons = String(student?.class || "");
      const isEarlyCons = ["PG", "Nursery", "LKG", "UKG"].includes(stuClsCons);
      const consClassLevel = isEarlyCons ? stuClsCons : (stuClsCons.match(/grade\s*[1-3]$/i) || stuClsCons.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");
      if (window.ensureCASOutcome) {
        await window.ensureCASOutcome(client, outcomeId, {
          subject: "Parent Consultation",
          class_level: consClassLevel,
          theme: "अभिभावक छलफल",
          indicator_code: "PARENT-CONSULT",
          description: "Parent Consultation and Review Meeting Log"
        });
      }
      const evalUserId = (window.currentUserProfile?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(window.currentUserProfile.id))
        ? window.currentUserProfile.id
        : null;
      const meta = {
        student_id: studentId,
        outcome_id: outcomeId,
        term_id: termId,
        phase1_method: JSON.stringify(payload),
        phase1_rating: 1,
        remedial_status: "Completed",
        phase2_date: new Date().toISOString(),
        evaluated_by: evalUserId,
        updated_at: new Date().toISOString()
      };
      
      const { error } = await client.from("cas_student_portfolio_log").upsert(meta, {
        onConflict: "student_id, outcome_id, term_id"
      });
      
      if (error) throw error;
      toast("Parent Consultation Log Saved! ✓");
      window.closeModal();
    } catch(err) {
      console.error("Save consultation error:", err);
      toast("Failed to save consultation log: " + err.message);
    }
  });
};

// ==========================================
// SOUND AI WORKSHEET GENERATOR ENGINE (CDC NEPAL ALIGNED)
// ==========================================

window.getAvailableSubjectsForClass = function(cls) {
    const isPrePrimary = /PG|NURSERY|LKG|UKG/i.test(cls);
    const isLowerPrimary = /CLASS\s*[1-3]|GRADE\s*[1-3]/i.test(cls);
    const isUpperPrimary = /CLASS\s*[4-5]|GRADE\s*[4-5]/i.test(cls);

    if (isPrePrimary) {
        return [
            "Language & Literacy (English)",
            "भाषा तथा साक्षरता (नेपाली)",
            "Mathematics & Early Numeracy",
            "Sensory, Science & Surroundings",
            "Creative Arts, Tracing & Motor Skills"
        ];
    } else if (isLowerPrimary) {
        return [
            "नेपाली (Nepali)",
            "English",
            "Mathematics (गणित)",
            "हाम्रो सेरोफेरो (Our Surroundings)",
            "Health, Physical & Creative Arts",
            "Local Subject (स्थानीय विषय)"
        ];
    } else if (isUpperPrimary) {
        return [
            "नेपाली (Nepali)",
            "English",
            "Mathematics (गणित)",
            "Science & Technology (विज्ञान तथा प्रविधि)",
            "सामाजिक अध्ययन (Social Studies)",
            "Health, Physical & Creative Arts",
            "Local Subject (स्थानीय विषय)"
        ];
    }
    return [
        "नेपाली (Nepali)",
        "English",
        "Mathematics (गणित)",
        "Science & Technology (विज्ञान तथा प्रविधि)",
        "सामाजिक अध्ययन (Social Studies)",
        "हाम्रो सेरोफेरो (Our Surroundings)",
        "Health, Physical & Creative Arts",
        "Local Subject (स्थानीय विषय)"
    ];
};

window.getAvailableThemesForClassAndSubject = function(cls, sub) {
    const isPrePrimary = /PG|NURSERY|LKG|UKG/i.test(cls);
    if (isPrePrimary) {
        return [
            "म र मेरो शरीर (My Body & Senses)",
            "मेरो परिवार र घर (My Family & Home)",
            "हाम्रो वातावरण र प्रकृति (Nature & Surroundings)",
            "जनावर र चराहरू (Animals & Birds)",
            "फलफूल र तरकारीहरू (Fruits & Vegetables)",
            "रंग र आकारहरू (Colors & Shapes)",
            "सवारी साधन र सुरक्षा (Transport & Safety)",
            "राम्रा बानी र सरसफाइ (Good Habits & Hygiene)",
            "ऋतु र मौसम (Seasons & Weather)"
        ];
    }

    const subMap = {
        "Nepali": "नेपाली",
        "नेपाली": "नेपाली",
        "नेपाली (Nepali)": "नेपाली",
        "English": "English",
        "Language & Literacy (English)": "English",
        "भाषा तथा साक्षरता (नेपाली)": "नेपाली",
        "Mathematics": "Mathematics",
        "Math": "Mathematics",
        "गणित": "Mathematics",
        "Mathematics (गणित)": "Mathematics",
        "Mathematics & Early Numeracy": "Mathematics",
        "Science & Technology": "Science & Technology",
        "Science": "Science & Technology",
        "विज्ञान तथा प्रविधि": "Science & Technology",
        "Science & Technology (विज्ञान तथा प्रविधि)": "Science & Technology",
        "Social Studies": "सामाजिक अध्ययन",
        "सामाजिक अध्ययन": "सामाजिक अध्ययन",
        "सामाजिक अध्ययन (Social Studies)": "सामाजिक अध्ययन",
        "हाम्रो सेरोफेरो": "हाम्रो सेरोफेरो",
        "Serophero": "हाम्रो सेरोफेरो",
        "हाम्रो सेरोफेरो (Our Surroundings)": "हाम्रो सेरोफेरो",
        "Sensory, Science & Surroundings": "हाम्रो सेरोफेरो",
        "Health & Physical": "Health, Physical & Creative Arts",
        "Health, Physical & Creative Arts": "Health, Physical & Creative Arts",
        "Creative Arts, Tracing & Motor Skills": "Health, Physical & Creative Arts",
        "Local Subject": "Local Subject",
        "Local Subject (स्थानीय विषय)": "Local Subject"
    };

    const sKey = subMap[sub] || sub;
    const gNum = (cls.match(/\d+/)?.[0]) || '';
    const cKey = gNum ? `Class ${gNum}` : cls;

    if (window.CAS_CONFIG?.subjects?.[sKey]?.[cKey]?.themes) {
        return window.CAS_CONFIG.subjects[sKey][cKey].themes;
    }
    if (window.CAS_CONFIG?.subjects?.[sKey]?.themes) {
        return window.CAS_CONFIG.subjects[sKey].themes;
    }

    const isEn = /English|Math|Science/i.test(sub);
    return isEn ? (window.PORTFOLIO_THEMES_EN || []) : (window.PORTFOLIO_THEMES || []);
};

window.getAvailableCriteriaForClassAndSubject = function(cls, sub, selectedTheme) {
    const subMap = {
        "Nepali": "नेपाली",
        "नेपाली (Nepali)": "नेपाली",
        "English": "English",
        "Language & Literacy (English)": "English",
        "भाषा तथा साक्षरता (नेपाली)": "नेपाली",
        "Mathematics": "Mathematics",
        "Math": "Mathematics",
        "Mathematics (गणित)": "Mathematics",
        "Mathematics & Early Numeracy": "Mathematics",
        "Science & Technology": "Science & Technology",
        "Science & Technology (विज्ञान तथा प्रविधि)": "Science & Technology",
        "Social Studies": "सामाजिक अध्ययन",
        "सामाजिक अध्ययन (Social Studies)": "सामाजिक अध्ययन",
        "हाम्रो सेरोफेरो": "हाम्रो सेरोफेरो",
        "हाम्रो सेरोफेरो (Our Surroundings)": "हाम्रो सेरोफेरो",
        "Sensory, Science & Surroundings": "हाम्रो सेरोफेरो",
        "Health, Physical & Creative Arts": "Health, Physical & Creative Arts",
        "Local Subject": "Local Subject",
        "Local Subject (स्थानीय विषय)": "Local Subject"
    };
    const sKey = subMap[sub] || sub;
    const gNum = (cls.match(/\d+/)?.[0]) || '';
    const cKey = gNum ? `Class ${gNum}` : cls;

    const conf = window.CAS_CONFIG?.subjects?.[sKey]?.[cKey] || window.CAS_CONFIG?.subjects?.[sKey];
    if (!conf || !conf.criteria || !Array.isArray(conf.criteria)) return [];

    const normTheme = (selectedTheme || '').trim().toLowerCase();
    if (!normTheme) return conf.criteria;

    return conf.criteria.filter(c => {
        const cTheme = (c.theme || '').trim().toLowerCase();
        return !cTheme || cTheme.includes(normTheme) || normTheme.includes(cTheme);
    });
};

window.updateWorksheetDatalists = function() {
    const cls = document.getElementById("ws-class")?.value || "Class 1";
    const subSel = document.getElementById("ws-sub");
    const themeInput = document.getElementById("ws-theme");
    const themeList = document.getElementById("ws-theme-list");
    const objSelect = document.getElementById("ws-obj-select");
    
    if (!subSel || !themeInput || !themeList || !objSelect) return;

    // Refresh subjects if needed
    const currentSub = subSel.value;
    const availableSubs = window.getAvailableSubjectsForClass(cls);
    let subHtml = availableSubs.map(s => `<option value="${escapeHtml(s)}" ${s === currentSub ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('');
    if (subSel.innerHTML !== subHtml && !availableSubs.includes(currentSub)) {
        subSel.innerHTML = subHtml;
    }

    const sub = subSel.value;
    const themes = window.getAvailableThemesForClassAndSubject(cls, sub);
    themeList.innerHTML = themes.map(t => `<option value="${escapeHtml(typeof t === 'string' ? t : (t.id || ''))}">`).join('');

    const selectedTheme = (themeInput.value || "").trim();
    const criteria = window.getAvailableCriteriaForClassAndSubject(cls, sub, selectedTheme);

    let objHtml = '<option value="">-- Choose CDC Competency / Learning Objective --</option>';
    criteria.forEach(c => {
        const code = c.code ? `[${c.code}] ` : '';
        const title = c.title || (c.desc ? c.desc.split('\n')[0] : '');
        const desc = c.desc || c.title || '';
        if (desc) {
            objHtml += `<option value="${escapeHtml(desc)}">${escapeHtml(code + title)}</option>`;
        }
    });
    objSelect.innerHTML = objHtml;
};

window.openWorksheetModal = function(cls, subject, theme, studentName) {
    const classOptions = ["PG", "Nursery", "LKG", "UKG", "Class 1", "Class 2", "Class 3", "Class 4", "Class 5"];
    let defaultCls = cls || (window.PORTFOLIO_STATE?.currentClass || "Class 1");
    if (defaultCls.match(/grade\s*(\d)/i)) {
        defaultCls = `Class ${defaultCls.match(/grade\s*(\d)/i)[1]}`;
    }

    let defaultSub = subject || (window.PORTFOLIO_STATE?.currentSubject || "नेपाली (Nepali)");
    let defaultTheme = theme || (window.PORTFOLIO_STATE?.currentTheme || "");
    let defaultStudent = studentName || "";

    if (!defaultStudent && window.PORTFOLIO_STATE?.currentStudent) {
        const sObj = (window.state?.students || window.allStudents || []).find(s => String(s.id) === String(window.PORTFOLIO_STATE.currentStudent));
        if (sObj) defaultStudent = sObj.name || sObj.full_name || '';
    }

    const classHtml = classOptions.map(c => `<option value="${c}" ${c.toLowerCase() === defaultCls.toLowerCase() ? "selected" : ""}>${c}</option>`).join("");

    openModal(`
        <div class="modal-handle"></div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
            <div>
                <h2 style="font-size:1.15rem; font-weight:800; color:var(--text-main); margin:0; display:flex; align-items:center; gap:0.4rem;">
                    <i data-lucide="file-check" style="width:20px; height:20px; color:var(--primary);"></i>
                    Sound AI Worksheet Generator (A4)
                </h2>
                <p style="font-size:0.75rem; color:var(--text-muted); margin:2px 0 0 0;">
                    Tailored specifically for Nepal CDC syllabus, grade competencies, and printable A4 layouts.
                </p>
            </div>
        </div>

        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;">
            <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" style="font-size:0.8rem; font-weight:700;">Class / Grade</label>
                <select class="form-input" id="ws-class" onchange="window.updateWorksheetDatalists()" style="font-weight:600;">
                    ${classHtml}
                </select>
            </div>
            <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" style="font-size:0.8rem; font-weight:700;">Subject</label>
                <select class="form-input" id="ws-sub" onchange="window.updateWorksheetDatalists()" style="font-weight:600;">
                    <!-- Populated dynamically -->
                </select>
            </div>
        </div>

        <div class="form-group" style="margin-bottom:0.75rem;">
            <label class="form-label" style="font-size:0.8rem; font-weight:700;">CDC Theme / Topic</label>
            <input type="text" class="form-input" id="ws-theme" list="ws-theme-list" value="${escapeHtml(defaultTheme)}" placeholder="e.g. म र मेरो परिवार / Our Environment / Living Things" oninput="window.updateWorksheetDatalists()">
            <datalist id="ws-theme-list"></datalist>
        </div>

        <div class="form-group" style="margin-bottom:0.75rem;">
            <label class="form-label" style="display:flex; justify-content:space-between; align-items:center; font-size:0.8rem; font-weight:700;">
                <span>Learning Competency / Objective</span>
                <select id="ws-obj-select" style="max-width:55%; padding:3px 6px; font-size:0.72rem; border-radius:6px; border:1px solid #cbd5e1; background:#f8fafc;" onchange="if(this.value) document.getElementById('ws-obj').value = this.value;">
                    <option value="">-- Choose CDC Competency --</option>
                </select>
            </label>
            <textarea class="form-input" id="ws-obj" style="height:60px; font-size:0.8rem; line-height:1.4;" placeholder="Describe what the student should learn or practice (e.g. Identifying rhyming words, addition of 2-digit numbers with carrying, describing parts of a plant)"></textarea>
        </div>

        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;">
            <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" style="font-size:0.8rem; font-weight:700;">Worksheet Focus / Style</label>
                <select class="form-input" id="ws-type" style="font-size:0.8rem;">
                    <option value="Comprehensive Assessment (Mixed Sections)">🎯 Comprehensive Assessment (Mixed Sections)</option>
                    <option value="Tracing, Handwriting & Phonics">✍️ Tracing, Handwriting & Phonics (PG - Class 2)</option>
                    <option value="Vocabulary, Matching & Grammar Drill">🧩 Vocabulary, Matching & Grammar</option>
                    <option value="Maths & Calculation Grid">🔢 Maths & Calculation Grid</option>
                    <option value="Science, Nature & Observation">🔬 Science, Nature & Diagram Inquiry</option>
                    <option value="Reading Comprehension & Creative Writing">📖 Reading Comprehension & Writing</option>
                </select>
            </div>
            <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" style="font-size:0.8rem; font-weight:700;">Difficulty / Level</label>
                <select class="form-input" id="ws-difficulty" style="font-size:0.8rem;">
                    <option value="Grade Level (Standard / उपयुक्त)">🔵 Grade Level (Standard / उपयुक्त)</option>
                    <option value="Foundational (Remedial / सजिलो)">🟢 Foundational (Remedial / सजिलो)</option>
                    <option value="Advanced Challenge (चुनौतीपूर्ण)">🟣 Advanced Challenge (चुनौतीपूर्ण)</option>
                </select>
            </div>
        </div>

        <div class="form-group" style="margin-bottom:1rem;">
            <label class="form-label" style="font-size:0.8rem; font-weight:700;">Student Name (Optional - For personalized remedial sheet)</label>
            <input type="text" class="form-input" id="ws-student-name" value="${escapeHtml(defaultStudent)}" placeholder="Leave blank for whole class or enter student name">
        </div>

        <details style="margin-bottom:1rem; font-size:0.75rem;">
            <summary style="cursor:pointer; font-weight:700; color:var(--primary); display:flex; align-items:center; gap:4px;">
                ⚙️ Optional: AI Cloud Key (Gemini API Key)
            </summary>
            <div style="margin-top:0.4rem; padding:0.6rem; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px;">
                <label style="font-size:0.72rem; font-weight:700; display:block; margin-bottom:3px; color:#1e293b;">Gemini API Key (Google AI Studio):</label>
                <input type="text" id="ws-api-key" class="form-input" style="font-size:0.75rem; padding:0.35rem;" placeholder="Paste Gemini API Key (e.g. AIza...)" value="${escapeHtml(localStorage.getItem('gemini_key_override') || '')}" oninput="localStorage.setItem('gemini_key_override', this.value.trim())">
                <span style="font-size:0.68rem; color:#64748b; margin-top:3px; display:block;">If left blank or cloud APIs are busy, the built-in CDC Curriculum Engine compiles the complete worksheet instantly.</span>
            </div>
        </details>

        <button id="btn-trigger-ws-gen" class="btn btn-primary btn-block" onclick="window.triggerGenerateWorksheet(event)" style="padding:0.75rem; font-weight:800; font-size:0.95rem; border-radius:12px; background:linear-gradient(135deg,#0284c7,#0369a1); border:none; box-shadow:0 4px 14px rgba(2,132,199,0.3);">
            <i data-lucide="sparkles" style="width:18px; height:18px; margin-right:4px;"></i> Generate Sound A4 Worksheet
        </button>

        <div id="ws-preview-container" style="display:none; margin-top:1.5rem; border-top:1px solid #e2e8f0; padding-top:1.25rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem; flex-wrap:wrap; gap:0.5rem;">
                <p style="font-weight:800; margin:0; color:var(--text-main); font-size:0.95rem; display:flex; align-items:center; gap:0.35rem;">
                    <i data-lucide="eye" style="width:16px; height:16px; color:var(--primary);"></i>
                    Printable Worksheet Preview (A4 Ready):
                </p>
                <div style="display:flex; gap:0.5rem;">
                    <button class="btn btn-secondary btn-sm" onclick="window.copyWorksheetHTML()">
                        <i data-lucide="copy" style="width:14px; height:14px;"></i> Copy HTML
                    </button>
                    <button class="btn btn-secondary btn-sm" onclick="window.printWorksheet()">
                        <i data-lucide="printer" style="width:14px; height:14px;"></i> Print A4
                    </button>
                    <button class="btn btn-primary btn-sm" onclick="window.exportWorksheetToWord()">
                        <i data-lucide="download" style="width:14px; height:14px;"></i> Export Word (.doc)
                    </button>
                </div>
            </div>

            <div id="ws-preview" style="background:#fff; border:2px solid #cbd5e1; border-radius:8px; padding:1.5rem; min-height:400px; max-height:550px; overflow-y:auto; color:#0f172a; box-shadow:0 4px 20px rgba(0,0,0,0.08);"></div>
        </div>
    `);

    setTimeout(window.updateWorksheetDatalists, 50);
    if (window.lucide) window.lucide.createIcons();
};

window.buildSoundWorksheetPrompt = function({ cls, sub, theme, obj, wsType, difficulty, duration, studentName, schoolName }) {
    const isPrePrimary = /PG|NURSERY|LKG|UKG/i.test(cls);
    const isNepaliMedium = /नेपाली|सेरोफेरो|सामाजिक|स्थानीय/i.test(sub);
    const lang = isNepaliMedium ? 'Nepali (Devanagari script)' : 'English';
    const estimatedDuration = duration || (isPrePrimary ? '20–25 minutes' : '35–45 minutes');

    return `Act as an expert curriculum designer and educator in Nepal. Create a print-ready, engaging, pedagogically sound A4 worksheet based on the following specifications:

Grade/Class Level: ${cls} (Student Age Band: ${isPrePrimary ? 'Pre-Primary / Early Childhood (3-6 yrs)' : 'Primary School (6-11 yrs)'})
Subject: ${sub}
Theme/Topic: ${theme}
Target Learning Outcomes:
${obj}
Target Duration: ${estimatedDuration}
Difficulty Level: ${difficulty || 'Grade Level (Standard)'}
${studentName ? `Individual Student Focus: ${studentName}` : ''}
Language: ${lang}

Worksheet Structure & Question Progression:
${isPrePrimary ? `
For Pre-Primary / Early Childhood (${cls}):
- Section A: Visual Tracing & Letter/Number Formation [Large dotted guides, big boxes]
- Section B: Picture-to-Word / Object Matching (2 Columns with connect dots ●)
- Section C: "Circle the Correct Shape / Picture" or "Count & Color" (using clear symbols/icons)
- Section D: Creative Drawing & Fine Motor Frame ([ 🎨 Draw / Color here ])
- Section E: 4-Star CDC Smiley Evaluation Stamp
` : `
For Primary (${cls}):
Part A: Knowledge & Recall (Low cognitive load): 4–5 Multiple Choice or Fill-in-the-Blank questions with point values [1 mark each].
Part B: Conceptual Understanding (Medium cognitive load): 2–3 short-answer explanation, categorization, or labeling prompts with ruled dotted handwriting lines and point values [2 marks each].
Part C: Application & Critical Thinking (High cognitive load): 1 scenario-based problem, calculation grid, or diagram analysis with point values [3–4 marks].
Part D: Extension / Bonus (Optional): 1 open-ended creative inquiry or real-world connection question for early finishers [2 bonus marks].
Part E: Official CDC Continuous Assessment System (CAS) 4-Level Evaluation Rubric:
  - Level 1: Emerging / सामान्यभन्दा कम (१)
  - Level 2: Developing / सामान्य (२)
  - Level 3: Proficient / प्रवीण (३)
  - Level 4: Advanced / उच्च (४)
  - Teacher Signature, Date, and Teacher Remarks Line.
Part F: Fully Worked Answer Key & Scoring Guide with common student misconceptions and remedial teaching tips (formatted cleanly in a bordered box at the bottom for teacher reference).
`}

Formatting & Design Guidelines:
- Output ONLY clean raw HTML with inline CSS. NO markdown fences (\`\`\`html).
- Outer container: <div style="max-width:760px; margin:0 auto; padding:22px; font-family:'Inter', 'Mukta', Arial, sans-serif; color:#0f172a; background:#ffffff; border:2px solid #0f172a; border-radius:8px; line-height:1.5; box-sizing:border-box;">
- Include School Header:
  - "${schoolName}" (18px, bold uppercase, center)
  - "Byasi, Bhaktapur-2 | Continuous Assessment System (CAS) & Portfolio Record" (11px, color:#64748b, center)
  - Banner: <div style="background:#0f172a; color:#ffffff; padding:6px 12px; font-weight:700; font-size:13px; text-align:center; margin:8px 0; border-radius:4px; text-transform:uppercase;">${theme.toUpperCase()} - ${sub.toUpperCase()} WORKSHEET</div>
  - Metadata Bar (Class, Subject, Theme, Time: ${estimatedDuration}, Total Marks: 20)
  - Student Header: Name: ${studentName || '__________________________________'}   Roll No.: ________   Date: ____________   Sec: ______
- Clear point values for every single question (e.g. [1 mark], [2 marks]).
- Ruled dotted handwriting lines: <div style="border-bottom:1px dotted #94a3b8; height:24px; margin:4px 0;"></div>
- Tables with clear cell borders and readable spacing.
${isNepaliMedium ? '- ALL questions, options, instructions, rubrics, and answer keys MUST be in fluent, grammatically accurate Nepali (Devanagari script).' : '- ALL instructions and questions MUST be in clear, academic, age-appropriate English.'}
- Every question MUST have full, complete educational content. No placeholders like "[Insert question]".

Output raw HTML now.`;
};

window.generateLocalSoundWorksheet = function({ cls, sub, theme, obj, wsType, difficulty, studentName, schoolName }) {
    const isPrePrimary = /PG|NURSERY|LKG|UKG/i.test(cls);
    const isNepaliMedium = /नेपाली|सेरोफेरो|सामाजिक|स्थानीय/i.test(sub);
    const safeTheme = theme || 'General Practice';
    const safeObj = obj || 'Essential subject competencies and understanding';
    const dateToday = typeof getLocalToday === 'function' ? getLocalToday() : new Date().toISOString().substring(0, 10);
    const estimatedDuration = isPrePrimary ? '20–25 Minutes' : '35–45 Minutes';

    if (isPrePrimary) {
        return `
        <div style="max-width:760px; margin:0 auto; padding:22px; font-family:'Inter', 'Mukta', Arial, sans-serif; color:#0f172a; background:#ffffff; border:2px solid #0f172a; border-radius:8px; line-height:1.5; box-sizing:border-box;">
            <div style="text-align:center; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:10px;">
                <h1 style="margin:0; font-size:18px; font-weight:800; text-transform:uppercase; letter-spacing:0.5px; color:#0f172a;">${escapeHtml(schoolName)}</h1>
                <p style="margin:2px 0 0 0; font-size:11px; color:#64748b; font-weight:600;">Byasi, Bhaktapur-2 | Early Childhood Care &amp; Education (ECCE) Portfolio Record</p>
                <div style="background:#0f172a; color:#ffffff; padding:6px 12px; font-weight:700; font-size:13px; text-align:center; margin:8px auto; border-radius:4px; max-width:90%; text-transform:uppercase;">
                    ${escapeHtml(safeTheme)} - ${escapeHtml(sub)} WORKSHEET
                </div>
            </div>

            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; font-size:12px; font-weight:700; padding:6px 0; border-bottom:1.5px solid #0f172a; margin-bottom:10px; background:#f8fafc; border-radius:4px; padding:6px 10px;">
                <span><strong>कक्षा (Class):</strong> ${escapeHtml(cls)}</span>
                <span><strong>विषय (Subject):</strong> ${escapeHtml(sub)}</span>
                <span><strong>समय (Time):</strong> ${estimatedDuration}</span>
                <span><strong>मिति (Date):</strong> ${dateToday}</span>
            </div>

            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; font-size:12px; padding:6px 0; border-bottom:1px dashed #94a3b8; margin-bottom:14px;">
                <span><strong>विद्यार्थीको नाम (Name):</strong> ${escapeHtml(studentName || '__________________________________________')}</span>
                <span><strong>रोल नं (Roll):</strong> _________</span>
                <span><strong>तह (Level):</strong> ${escapeHtml(difficulty || 'Standard')}</span>
            </div>

            <div style="background:#eff6ff; border-left:4px solid #3b82f6; padding:8px 12px; border-radius:4px; margin-bottom:14px; font-size:12px;">
                <strong>🎯 मुख्य सिकाइ उपलब्धि (Learning Objective):</strong> ${escapeHtml(safeObj)}
            </div>

            <!-- SECTION 1: Tracing & Letter Practice -->
            <div style="margin-bottom:16px;">
                <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px;">
                    १. थोप्लाहरू जोडेर अक्षर/चित्र कोर्नुहोस् (Trace and complete the practice below): [4 Marks]
                </h3>
                <div style="display:grid; grid-template-columns: repeat(4, 1fr); gap:10px; text-align:center; margin-top:8px;">
                    <div style="border:2px dashed #94a3b8; border-radius:8px; padding:12px 6px; font-size:24px; font-weight:800; color:#475569;">क . . .</div>
                    <div style="border:2px dashed #94a3b8; border-radius:8px; padding:12px 6px; font-size:24px; font-weight:800; color:#475569;">ख . . .</div>
                    <div style="border:2px dashed #94a3b8; border-radius:8px; padding:12px 6px; font-size:24px; font-weight:800; color:#475569;">१ . . .</div>
                    <div style="border:2px dashed #94a3b8; border-radius:8px; padding:12px 6px; font-size:24px; font-weight:800; color:#475569;">२ . . .</div>
                </div>
            </div>

            <!-- SECTION 2: Matching -->
            <div style="margin-bottom:16px;">
                <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px;">
                    २. मिल्ने जोडा मिलाउनुहोस् (Match the following pairs with lines): [4 Marks]
                </h3>
                <table style="width:100%; border-collapse:collapse; font-size:13px; margin-top:6px;">
                    <tr>
                        <td style="padding:8px 12px; width:45%; border:1px solid #cbd5e1; font-weight:700;">👀 आँखा (Eyes) &nbsp; ●</td>
                        <td style="padding:8px 12px; width:45%; border:1px solid #cbd5e1; font-weight:700;">● &nbsp; सुन्ने (Hearing sounds)</td>
                    </tr>
                    <tr>
                        <td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">👂 कान (Ears) &nbsp; ●</td>
                        <td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">● &nbsp; हेर्ने (Seeing shapes &amp; colors)</td>
                    </tr>
                    <tr>
                        <td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">👃 नाक (Nose) &nbsp; ●</td>
                        <td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">● &nbsp; काम गर्ने / लेख्ने (Writing)</td>
                    </tr>
                    <tr>
                        <td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">🖐️ हात (Hands) &nbsp; ●</td>
                        <td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">● &nbsp; बास्ना थाहा पाउने (Smelling)</td>
                    </tr>
                </table>
            </div>

            <!-- SECTION 3: Visual Selection -->
            <div style="margin-bottom:16px;">
                <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px;">
                    ३. गनेर मिल्ने संख्या वा चित्रमा गोलो (⭕) लगाउनुहोस् (Count and circle the correct number): [4 Marks]
                </h3>
                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-top:8px;">
                    <div style="border:1.5px solid #cbd5e1; padding:10px; border-radius:6px; font-size:13px;">
                        <p style="margin:0 0 6px 0; font-size:16px;">🍎 🍎 🍎</p>
                        <span>[ ] २ &nbsp;&nbsp;&nbsp; [ ] ३ &nbsp;&nbsp;&nbsp; [ ] ४</span>
                    </div>
                    <div style="border:1.5px solid #cbd5e1; padding:10px; border-radius:6px; font-size:13px;">
                        <p style="margin:0 0 6px 0; font-size:16px;">🌟 🌟 🌟 🌟</p>
                        <span>[ ] ३ &nbsp;&nbsp;&nbsp; [ ] ४ &nbsp;&nbsp;&nbsp; [ ] ५</span>
                    </div>
                </div>
            </div>

            <!-- SECTION 4: Creative Drawing Box -->
            <div style="margin-bottom:16px;">
                <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px;">
                    ४. चित्र कोर्नुहोस् र रंग भर्नुहोस् (🎨 Draw and color your favorite body part or flower): [4 Marks]
                </h3>
                <div style="border:2px dashed #0f172a; border-radius:8px; height:120px; display:flex; align-items:center; justify-content:center; color:#94a3b8; font-size:12px; background:#fafafa;">
                    [ 🎨 यहाँ सुन्दर चित्र बनाउनुहोस् र रंग भर्नुहोस् ]
                </div>
            </div>

            <!-- SECTION 5: CDC CAS Evaluation Rubric -->
            <div style="margin-top:14px; padding:10px; border:1.5px solid #0f172a; border-radius:6px; background:#f8fafc; font-size:11px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                    <strong>शिक्षक मूल्याङ्कन (Teacher's Evaluation):</strong>
                    <span>[ ] ⭐ सामान्यभन्दा कम</span>
                    <span>[ ] ⭐⭐ सामान्य</span>
                    <span>[ ] ⭐⭐⭐ प्रवीण</span>
                    <span>[ ] ⭐⭐⭐⭐ उच्च</span>
                    <span><strong>हस्ताक्षर (Sign):</strong> ______________</span>
                </div>
            </div>
        </div>
        `;
    }

    // Primary (Grades 1 - 5)
    return `
    <div style="max-width:760px; margin:0 auto; padding:22px; font-family:'Inter', 'Mukta', Arial, sans-serif; color:#0f172a; background:#ffffff; border:2px solid #0f172a; border-radius:8px; line-height:1.5; box-sizing:border-box;">
        <div style="text-align:center; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:10px;">
            <h1 style="margin:0; font-size:18px; font-weight:800; text-transform:uppercase; letter-spacing:0.5px; color:#0f172a;">${escapeHtml(schoolName)}</h1>
            <p style="margin:2px 0 0 0; font-size:11px; color:#64748b; font-weight:600;">Byasi, Bhaktapur-2 | Continuous Assessment System (CAS) &amp; Portfolio Worksheet</p>
            <div style="background:#0f172a; color:#ffffff; padding:6px 12px; font-weight:700; font-size:13px; text-align:center; margin:8px auto; border-radius:4px; max-width:90%; text-transform:uppercase;">
                ${escapeHtml(safeTheme)} - ${escapeHtml(sub)} WORKSHEET
            </div>
        </div>

        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; font-size:12px; font-weight:700; padding:6px 0; border-bottom:1.5px solid #0f172a; margin-bottom:10px; background:#f8fafc; border-radius:4px; padding:6px 10px;">
            <span><strong>कक्षा (Class):</strong> ${escapeHtml(cls)}</span>
            <span><strong>विषय (Subject):</strong> ${escapeHtml(sub)}</span>
            <span><strong>समय (Time):</strong> ${estimatedDuration}</span>
            <span><strong>पूर्णाङ्क (Full Marks):</strong> 20</span>
        </div>

        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; font-size:12px; padding:6px 0; border-bottom:1px dashed #94a3b8; margin-bottom:14px;">
            <span><strong>विद्यार्थीको नाम (Student Name):</strong> ${escapeHtml(studentName || '__________________________________________')}</span>
            <span><strong>रोल नं (Roll):</strong> _________</span>
            <span><strong>मिति (Date):</strong> ${dateToday}</span>
        </div>

        <div style="background:#eff6ff; border-left:4px solid #3b82f6; padding:8px 12px; border-radius:4px; margin-bottom:14px; font-size:12px;">
            <strong>🎯 मुख्य सिकाइ सक्षमता (Target Learning Outcome):</strong> ${escapeHtml(safeObj)}
        </div>

        <!-- PART A: Knowledge & Recall -->
        <div style="margin-bottom:16px;">
            <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px; display:flex; justify-content:space-between;">
                <span>खण्ड 'क' (Part A): ज्ञान तथा स्मरण (Knowledge &amp; Recall)</span>
                <span>[५ अङ्क / 5 Marks]</span>
            </h3>
            
            <div style="background:#fefce8; border:1px solid #fef08a; padding:6px 10px; border-radius:4px; font-size:11px; margin-bottom:8px; font-weight:600;">
                शब्दभण्डार (Word Bank): [ सफा / Clean, हात / Hands, व्यायाम / Exercise, हरियो सागपात / Green Vegetables, पानी / Water ]
            </div>

            <ol style="margin:0; padding-left:20px; font-size:12.5px; line-height:1.8;">
                <li>खाना खानुअघि र पछि सधैँ साबुनपानीले ____________ धुनुपर्छ। [1]</li>
                <li>हाम्रो शरीरलाई स्वस्थ राख्न दैनिक प्रशस्त मात्रामा ____________ पिउनुपर्छ। [1]</li>
                <li>शरीरलाई फुर्तिलो र बलियो बनाउन दैनिक ____________ गर्नुपर्छ। [1]</li>
                <li>आँखा र शरीरको राम्रो विकासका लागि ____________ खानु फाइदाजनक हुन्छ। [1]</li>
                <li>आफ्नो घर र विद्यालयको वरपरको वातावरण सधैँ ____________ राख्नुपर्छ। [1]</li>
            </ol>
        </div>

        <!-- PART B: Conceptual Understanding -->
        <div style="margin-bottom:16px;">
            <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px; display:flex; justify-content:space-between;">
                <span>खण्ड 'ख' (Part B): अवधारणात्मक बुझाइ (Conceptual Understanding)</span>
                <span>[६ अङ्क / 6 Marks]</span>
            </h3>
            
            <div style="margin-bottom:10px; font-size:12.5px;">
                <p style="margin:0 0 3px 0; font-weight:700;">१. हामीले दैनिक व्यक्तिगत सरसफाइमा किन ध्यान दिनुपर्छ? कुनै दुई कारण लेख्नुहोस्। [2]</p>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
            </div>

            <div style="margin-bottom:10px; font-size:12.5px;">
                <p style="margin:0 0 3px 0; font-weight:700;">२. स्वस्थकर खानेकुरा र अस्वस्थकर (Junk Food) खानेकुराका दुई-दुईवटा उदाहरण दिनुहोस्। [2]</p>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
            </div>

            <div style="margin-bottom:6px; font-size:12.5px;">
                <p style="margin:0 0 3px 0; font-weight:700;">३. वातावरण सफा राख्न तपाईंले घरमा गर्न सक्ने कुनै दुई काम उल्लेख गर्नुहोस्। [2]</p>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
            </div>
        </div>

        <!-- PART C: Application & Real-World Thinking -->
        <div style="margin-bottom:16px;">
            <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px; display:flex; justify-content:space-between;">
                <span>खण्ड 'ग' (Part C): प्रयोगात्मक तथा तार्किक समस्या (Application &amp; Critical Problem)</span>
                <span>[५ अङ्क / 5 Marks]</span>
            </h3>
            
            <div style="font-size:12.5px;">
                <p style="margin:0 0 4px 0; font-weight:700;">
                    <strong>घटना अध्ययन (Case Study):</strong> रमेश दिनहुँ बजारको चाउचाउ, कुरकुरे र चिसो पेय पदार्थ मात्र खान रुचाउँछ। ऊ घरमा पकाएको दाल-भात र तरकारी खाँदैन। यसले गर्दा ऊ छिट्टै थकिन्छ र पेट दुख्ने समस्या हुन्छ।
                </p>
                <p style="margin:0 0 3px 0; font-weight:600;">(क) रमेशलाई तपाईंले खानपान सुधार गर्न के-के सुझाव दिनुहुन्छ? [3]</p>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
                
                <p style="margin:6px 0 3px 0; font-weight:600;">(ख) स्वस्थ शरीर निर्माणका लागि सन्तुलित भोजनको किन महत्त्व छ? [2]</p>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
                <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
            </div>
        </div>

        <!-- PART D: Creative Extension -->
        <div style="margin-bottom:16px;">
            <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px; display:flex; justify-content:space-between;">
                <span>खण्ड 'घ' (Part D): सिर्जनात्मक चुनौती (Creative / Extension Challenge)</span>
                <span>[२ बोनस अङ्क / 2 Marks]</span>
            </h3>
            <p style="margin:0 0 3px 0; font-size:12.5px; font-weight:700;">
                "स्वच्छ शरीर, स्वस्थ जीवन" शीर्षकमा २ हरफको छोटो नारा (Slogan) वा सन्देश लेख्नुहोस्:
            </p>
            <div style="border-bottom:1px dotted #94a3b8; height:24px;"></div>
            <div style="border-bottom:1px dotted #94a3b8; height:24px;"></div>
        </div>

        <!-- PART E: CDC Continuous Assessment (CAS) Evaluation Rubric -->
        <div style="margin-top:14px; padding:10px; border:1.5px solid #0f172a; border-radius:6px; background:#f8fafc; font-size:11px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                <strong>शिक्षक निरन्तर मूल्याङ्कन (CAS Rubric):</strong>
                <span>[ ] तह १ (सामान्यभन्दा कम)</span>
                <span>[ ] तह २ (सामान्य)</span>
                <span>[ ] तह ३ (प्रवीण)</span>
                <span>[ ] तह ४ (उच्च)</span>
                <span><strong>शिक्षक हस्ताक्षर:</strong> ______________</span>
            </div>
        </div>

        <!-- PART F: Teacher Answer Key & Scoring Guide -->
        <div style="margin-top:16px; padding:12px; border:1.5px dashed #64748b; border-radius:6px; background:#f1f5f9; font-size:11px; color:#334155;">
            <h4 style="margin:0 0 6px 0; font-size:12px; color:#0f172a; font-weight:800;">📋 शिक्षक उत्तरकुञ्जिका तथा मूल्याङ्कन निर्देशिका (Teacher Answer Key &amp; Scoring Guide):</h4>
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
                <div>
                    <strong>खण्ड 'क' उत्तरहरू:</strong> १. हात, २. पानी, ३. व्यायाम, ४. हरियो सागपात, ५. सफा।<br>
                    <strong>खण्ड 'ख' अपेक्षित बुझाइ:</strong> रोगबाट बच्न, स्वस्थ र तन्दुरुस्त रहन। स्वस्थकर (फलफूल, दूध, सागपात), अस्वस्थकर (चाउचाउ, चिप्स)।
                </div>
                <div>
                    <strong>खण्ड 'ग' समाधान:</strong> बजारको प्याकेट खाना त्याग्ने, ताजा फलफूल र घरको सन्तुलित खाना खाने।<br>
                    <strong>⚠️ सम्भावित कमजोरी र शिक्षण सुझाव:</strong> विद्यार्थीहरूले सन्तुलित खाना र सरसफाइको सम्बन्ध व्यवहारमा उतार्न प्रेरणा दिनुहोस्।
                </div>
            </div>
        </div>
    </div>
    `;
};

// triggerGenerateWorksheet, printWorksheet, exportWorksheetToWord, copyWorksheetHTML provided by portfolio-core.js

// =========================================================================
// EXTRA CLASS TEACHER & WEEKEND TESTS SUITE (ISOLATED & ADDITIVE)
// =========================================================================

window._teacherExtraSubTab = "attendance";
window._selectedExtraAssignmentId = null;
window._selectedExtraTestId = null;
window._teacherExtraAssignments = [];
window._teacherExtraTests = [];

window.parse12HourTimeToMinutes = function(timeStr) {
    if (!timeStr) return null;
    const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!match) return null;
    let hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    const modifier = (match[3] || 'AM').toUpperCase();
    if (modifier === 'PM' && hours < 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
};

window.getCurrent12HourTime = function() {
    const d = new Date();
    let hours = d.getHours();
    const minutes = d.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const strHours = String(hours).padStart(2, '0');
    const strMinutes = String(minutes).padStart(2, '0');
    return `${strHours}:${strMinutes} ${ampm}`;
};

window.calculateLateMinutes = function(scheduledStartStr, arrivalStr) {
    const schedMin = window.parse12HourTimeToMinutes(scheduledStartStr);
    const arrMin = window.parse12HourTimeToMinutes(arrivalStr);
    if (schedMin === null || arrMin === null) return 0;
    const diff = arrMin - schedMin;
    return diff > 0 ? diff : 0;
};

window.switchTeacherExtraSubTab = function(subTab) {
    window._teacherExtraSubTab = subTab;
    window.renderTeacherExtraClassesView();
};

window.changeTeacherExtraAssignment = function(assignmentId) {
    window._selectedExtraAssignmentId = assignmentId;
    window.renderTeacherExtraClassesView();
};

window.changeTeacherExtraTest = function(testId) {
    window._selectedExtraTestId = testId;
    window.renderTeacherExtraClassesView();
};

window.stampExtraClassArrivalNow = function(studentId, scheduledStartTime) {
    const nowStr = window.getCurrent12HourTime();
    const inp = document.getElementById(`ec-time-${studentId}`);
    if (inp) inp.value = nowStr;

    const lateMin = window.calculateLateMinutes(scheduledStartTime, nowStr);
    const badgeEl = document.getElementById(`ec-badge-${studentId}`);
    const lateInp = document.getElementById(`ec-late-min-${studentId}`);
    if (lateInp) lateInp.value = lateMin;

    if (badgeEl) {
        if (lateMin > 0) {
            badgeEl.innerHTML = `<span class="badge" style="background:#ffedd5; color:#c2410c; font-weight:700; font-size:0.75rem;"><i data-lucide="clock" style="width:12px; height:12px; margin-right:3px;"></i>Late by ${lateMin} mins</span>`;
        } else {
            badgeEl.innerHTML = `<span class="badge" style="background:#dcfce7; color:#15803d; font-weight:700; font-size:0.75rem;"><i data-lucide="check-circle" style="width:12px; height:12px; margin-right:3px;"></i>On Time</span>`;
        }
        if (window.lucide) window.lucide.createIcons();
    }

    // Auto set status to L if late, or P if on time
    window.setExtraClassStudentStatus(studentId, lateMin > 0 ? 'L' : 'P', scheduledStartTime);
};

window.handleExtraClassArrivalChange = function(studentId, scheduledStartTime, arrivalVal) {
    const lateMin = window.calculateLateMinutes(scheduledStartTime, arrivalVal);
    const badgeEl = document.getElementById(`ec-badge-${studentId}`);
    const lateInp = document.getElementById(`ec-late-min-${studentId}`);
    if (lateInp) lateInp.value = lateMin;

    const currentStatus = document.getElementById(`ec-status-val-${studentId}`)?.value || 'P';
    if (currentStatus !== 'A') {
        if (badgeEl) {
            if (lateMin > 0) {
                badgeEl.innerHTML = `<span class="badge" style="background:#ffedd5; color:#c2410c; font-weight:700; font-size:0.75rem;"><i data-lucide="clock" style="width:12px; height:12px; margin-right:3px;"></i>Late by ${lateMin} mins</span>`;
            } else {
                badgeEl.innerHTML = `<span class="badge" style="background:#dcfce7; color:#15803d; font-weight:700; font-size:0.75rem;"><i data-lucide="check-circle" style="width:12px; height:12px; margin-right:3px;"></i>On Time</span>`;
            }
            if (window.lucide) window.lucide.createIcons();
        }
        window.setExtraClassStudentStatus(studentId, lateMin > 0 ? 'L' : 'P', scheduledStartTime);
    }
};

window.setExtraClassStudentStatus = function(studentId, status, scheduledStartTime) {
    const hiddenStatus = document.getElementById(`ec-status-val-${studentId}`);
    if (hiddenStatus) hiddenStatus.value = status;

    const btnP = document.getElementById(`ec-btn-p-${studentId}`);
    const btnL = document.getElementById(`ec-btn-l-${studentId}`);
    const btnA = document.getElementById(`ec-btn-a-${studentId}`);
    const badgeEl = document.getElementById(`ec-badge-${studentId}`);
    const lateInp = document.getElementById(`ec-late-min-${studentId}`);
    const lateMin = parseInt(lateInp?.value || "0", 10);

    if (btnP) {
        btnP.style.background = status === 'P' ? '#10b981' : '#f1f5f9';
        btnP.style.color = status === 'P' ? '#ffffff' : '#475569';
    }
    if (btnL) {
        btnL.style.background = status === 'L' ? '#f59e0b' : '#f1f5f9';
        btnL.style.color = status === 'L' ? '#ffffff' : '#475569';
    }
    if (btnA) {
        btnA.style.background = status === 'A' ? '#ef4444' : '#f1f5f9';
        btnA.style.color = status === 'A' ? '#ffffff' : '#475569';
    }

    if (badgeEl) {
        if (status === 'A') {
            badgeEl.innerHTML = `<span class="badge" style="background:#fee2e2; color:#b91c1c; font-weight:700; font-size:0.75rem;"><i data-lucide="x-circle" style="width:12px; height:12px; margin-right:3px;"></i>Absent</span>`;
        } else if (status === 'L' || lateMin > 0) {
            badgeEl.innerHTML = `<span class="badge" style="background:#ffedd5; color:#c2410c; font-weight:700; font-size:0.75rem;"><i data-lucide="clock" style="width:12px; height:12px; margin-right:3px;"></i>Late by ${lateMin} mins</span>`;
        } else {
            badgeEl.innerHTML = `<span class="badge" style="background:#dcfce7; color:#15803d; font-weight:700; font-size:0.75rem;"><i data-lucide="check-circle" style="width:12px; height:12px; margin-right:3px;"></i>On Time</span>`;
        }
        if (window.lucide) window.lucide.createIcons();
    }
};

window.markAllExtraClassOnTime = function(scheduledStartTime) {
    const rows = document.querySelectorAll(".ec-att-row, [data-ec-student-id], [data-sid]");
    rows.forEach(r => {
        const studentId = r.dataset.sid || r.dataset.ecStudentId;
        if (!studentId) return;
        const inp = document.getElementById(`ec-time-${studentId}`);
        if (inp) inp.value = scheduledStartTime;
        const lateInp = document.getElementById(`ec-late-min-${studentId}`);
        if (lateInp) lateInp.value = 0;
        window.setExtraClassStudentStatus(studentId, 'P', scheduledStartTime);
    });
    const pEl = document.getElementById("ec-att-p");
    const aEl = document.getElementById("ec-att-a");
    const lEl = document.getElementById("ec-att-l");
    if (pEl) pEl.textContent = rows.length;
    if (aEl) aEl.textContent = "0";
    if (lEl) lEl.textContent = "0";
    toast("Marked all students On Time (P)");
};

window.toggleExtraClassSubstituteMode = function(subKey, enable) {
    if (enable && !confirm("Period 1 teacher on leave? Enable Substitute Attendance Mode for today's extra class session?")) {
        return;
    }
    if (!window._ecSubstituteMode) window._ecSubstituteMode = {};
    window._ecSubstituteMode[subKey] = !!enable;
    toast(enable ? "🔄 Substitute Period 1 Attendance Mode enabled." : "Returned to read-only attendance view.");
    window.renderTeacherExtraClassesView();
};

window.renderTeacherExtraClassesView = async function() {
    const container = document.getElementById("main-content");
    if (!container) return;

    const client = window.supabaseClient || window.supabaseInstance || window.supabase;
    const teacherAssignments = getTeacherAssignments();
    const currentTeacherId = teacherAssignments.teacherId || window.currentUser?.id;
    const isAdmin = teacherAssignments.isAdmin || false;

    // 1. Fetch Extra Class Assignments
    let assignments = [];
    try {
        let q = client.from("extra_class_assignments").select("*").eq("is_active", true);
        if (!isAdmin && currentTeacherId) {
            q = q.eq("teacher_id", currentTeacherId);
        }
        const { data, error } = await q.order("created_at", { ascending: false });
        if (!error && data) {
            assignments = data;
            localStorage.setItem("cache_teacher_extra_assignments", JSON.stringify(data));
        } else {
            const cached = localStorage.getItem("cache_teacher_extra_assignments");
            assignments = cached ? JSON.parse(cached) : [];
        }
    } catch (e) {
        const cached = localStorage.getItem("cache_teacher_extra_assignments");
        assignments = cached ? JSON.parse(cached) : [];
    }

    // Fallback: If no relational assignments found yet, inspect assigned_classes in userProfile
    if (assignments.length === 0) {
        try {
            const profStr = localStorage.getItem("userProfile");
            if (profStr) {
                const prof = JSON.parse(profStr);
                const rawAssign = typeof prof.assigned_classes === "string" ? JSON.parse(prof.assigned_classes) : prof.assigned_classes;
                if (rawAssign?.assignments) {
                    const ecList = rawAssign.assignments.filter(a => a.extraClass && a.extraClass.isExtraClassTeacher);
                    if (ecList.length > 0) {
                        assignments = ecList.map(a => ({
                            id: `prof_${prof.id || currentTeacherId}_${a.className}`,
                            teacher_id: prof.id || currentTeacherId,
                            class: a.className,
                            subject: a.extraClass.subject || (a.subjects?.[0] || "Mathematics"),
                            start_time: a.extraClass.start_time || "06:30 AM",
                            end_time: a.extraClass.end_time || "07:45 AM",
                            student_ids: a.extraClass.student_ids || [],
                            is_active: true
                        }));
                    }
                }
            }
        } catch (profEx) {}
    }
    window._teacherExtraAssignments = assignments;

    // 2. Fetch Friday / Saturday Tests
    let tests = [];
    try {
        let tq = client.from("extra_class_tests").select("*");
        if (!isAdmin && currentTeacherId) {
            tq = tq.eq("teacher_id", currentTeacherId);
        }
        const { data: tData, error: tErr } = await tq.order("date", { ascending: false });
        if (!tErr && tData) {
            tests = tData;
            localStorage.setItem("cache_teacher_extra_tests", JSON.stringify(tData));
        } else {
            const cached = localStorage.getItem("cache_teacher_extra_tests");
            tests = cached ? JSON.parse(cached) : [];
        }
    } catch (e) {
        const cached = localStorage.getItem("cache_teacher_extra_tests");
        tests = cached ? JSON.parse(cached) : [];
    }
    window._teacherExtraTests = tests;

    // If completely empty
    if (assignments.length === 0 && tests.length === 0) {
        container.innerHTML = `
            <div class="view" style="padding:2rem 1rem; text-align:center;">
                <div style="background:#fef3c7; color:#d97706; width:64px; height:64px; border-radius:20px; display:flex; align-items:center; justify-content:center; margin:0 auto 1.25rem;">
                    <i data-lucide="zap" style="width:32px; height:32px;"></i>
                </div>
                <h2 style="font-size:1.35rem; font-weight:800; color:var(--text-main); margin-bottom:0.5rem;">Extra Classes & Tests</h2>
                <p style="font-size:0.9rem; color:var(--text-muted); max-width:440px; margin:0 auto 1.5rem; line-height:1.5;">
                    You are not currently assigned as an Extra Class Teacher or Weekend Test Evaluator by the Administrator.
                </p>
                <div class="card" style="max-width:440px; margin:0 auto; padding:1.25rem; border:1px dashed #cbd5e1; text-align:left;">
                    <div style="display:flex; align-items:center; gap:0.5rem; color:#475569; font-weight:700; margin-bottom:0.35rem; font-size:0.85rem;">
                        <i data-lucide="info" style="width:16px; height:16px; color:#4f46e5;"></i>
                        Independent Additive Suite
                    </div>
                    <p style="font-size:0.75rem; color:#64748b; margin:0; line-height:1.4;">
                        Extra classes have dedicated arrival lateness tracking and weekend tests, completely separate from homeroom attendance and regular daytime subject marks.
                    </p>
                </div>
                <button class="btn btn-primary" onclick="window.switchView('dashboard')" style="margin-top:1.5rem;">
                    <i data-lucide="arrow-left" style="width:16px; height:16px; margin-right:4px;"></i> Back to Dashboard
                </button>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        return;
    }

    const subTab = window._teacherExtraSubTab || "attendance";

    // Set selected assignment default
    if (!window._selectedExtraAssignmentId || !assignments.some(a => a.id === window._selectedExtraAssignmentId)) {
        window._selectedExtraAssignmentId = assignments[0]?.id || null;
    }
    const currentAssignment = assignments.find(a => a.id === window._selectedExtraAssignmentId) || assignments[0];

    // Set selected test default
    if (!window._selectedExtraTestId || !tests.some(t => t.id === window._selectedExtraTestId)) {
        window._selectedExtraTestId = tests[0]?.id || null;
    }
    const currentTest = tests.find(t => t.id === window._selectedExtraTestId) || tests[0];

    let contentHtml = "";

    if (subTab === "attendance" && currentAssignment) {
        // Attendance sub-tab
        const todayBs = getLocalToday();
        const dateInputVal = window._extraClassDateBs || todayBs;
        window._extraClassDateBs = dateInputVal;

        // Query session record for this assignment and date
        let sessionRecord = null;
        try {
            const { data } = await client.from("extra_classes")
                .select("*")
                .eq("assignment_id", currentAssignment.id)
                .eq("date_bs", dateInputVal)
                .maybeSingle();
            sessionRecord = data;
        } catch (e) {}

        // Query attendance records for session if exists
        let attMap = {};
        if (sessionRecord) {
            try {
                const { data } = await client.from("extra_class_attendance")
                    .select("*")
                    .eq("extra_class_id", sessionRecord.id);
                (data || []).forEach(r => {
                    attMap[r.student_id] = r;
                });
            } catch (e) {}
        }

        // Cohort students filter
        let studentsPool = (state.students && state.students.length > 0) ? state.students : [];
        if (studentsPool.length === 0) {
            try {
                const cached = localStorage.getItem("cache_students");
                if (cached) studentsPool = JSON.parse(cached);
            } catch (e) {}
        }
        let classStudents = studentsPool.filter(s => {
            const sc = String(s.class || "").trim().toLowerCase();
            const ac = String(currentAssignment.class || "").trim().toLowerCase();
            if (sc === ac) return true;
            const scNum = sc.replace(/^(grade|class)\s*/i, "");
            const acNum = ac.replace(/^(grade|class)\s*/i, "");
            return scNum && acNum && scNum === acNum;
        });
        if (currentAssignment.student_ids && Array.isArray(currentAssignment.student_ids) && currentAssignment.student_ids.length > 0) {
            const cohortSet = new Set(currentAssignment.student_ids);
            classStudents = classStudents.filter(s => cohortSet.has(s.id));
        }
        classStudents = sortStudentsList(classStudents);

        const scheduledStart = currentAssignment.start_time || "06:30 AM";
        const scheduledEnd = currentAssignment.end_time || "07:45 AM";

        // Determine whether this teacher is assigned to Period 1 for this class today
        const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        const todayDayName = dayNames[new Date().getDay()];
        let isPeriod1Teacher = true; // default true if no routine configured
        let period1Info = null;
        let currentPeriodNo = currentAssignment.period_no || 1;

        try {
            let routines = [];
            const { data: rData } = await client.from("extra_class_routines")
                .select("*")
                .eq("class", currentAssignment.class)
                .eq("day_of_week", todayDayName);
            if (rData && rData.length > 0) routines = rData;
            else {
                const cachedR = localStorage.getItem("cache_extra_class_routines_" + currentAssignment.class);
                if (cachedR) routines = JSON.parse(cachedR).filter(r => r.day_of_week === todayDayName);
            }

            if (routines && routines.length > 0) {
                const p1 = routines.find(r => Number(r.period_no) === 1);
                if (p1) {
                    period1Info = p1;
                    if (currentTeacherId && p1.teacher_id) {
                        const subKey = `${currentAssignment.id}_${dateInputVal}`;
                        const isSubstituteActive = !!(window._ecSubstituteMode && window._ecSubstituteMode[subKey]);
                        isPeriod1Teacher = (currentTeacherId === p1.teacher_id) || isAdmin || isSubstituteActive;
                    }
                }
                const mySlot = routines.find(r => r.teacher_id === currentTeacherId);
                if (mySlot) currentPeriodNo = mySlot.period_no;
            }
        } catch (e) {}

        const subKey = `${currentAssignment.id}_${dateInputVal}`;
        const isSubstituteActive = !!(window._ecSubstituteMode && window._ecSubstituteMode[subKey]);

        contentHtml = `
            <!-- Period Duty Notice Banner -->
            ${isPeriod1Teacher ? `
                <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:12px; padding:0.75rem 1rem; margin-bottom:1rem; display:flex; align-items:center; justify-content:space-between; gap:0.5rem; flex-wrap:wrap; font-size:0.82rem; color:#92400e;">
                    <div style="display:flex; align-items:center; gap:0.5rem;">
                        <i data-lucide="zap" style="width:16px; height:16px; color:#d97706; flex-shrink:0;"></i>
                        <span><strong>${isSubstituteActive ? '🔄 Substitute Period 1 Duty:' : '⚡ Period 1 Attendance Duty:'}</strong> Record student arrival times and calculate lateness for this extra class session (${escapeHtml(scheduledStart)}).</span>
                    </div>
                    ${isSubstituteActive ? `<button class="btn btn-xs btn-ghost" onclick="window.toggleExtraClassSubstituteMode('${escapeHtml(subKey)}', false)" style="color:#b45309; font-weight:700; font-size:0.72rem;">Exit Substitute Mode</button>` : ''}
                </div>
            ` : `
                <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:12px; padding:0.75rem 1rem; margin-bottom:1rem; display:flex; align-items:center; justify-content:space-between; gap:0.5rem; flex-wrap:wrap; font-size:0.82rem; color:#166534;">
                    <div style="display:flex; align-items:center; gap:0.5rem;">
                        <i data-lucide="check-circle" style="width:16px; height:16px; color:#16a34a; flex-shrink:0;"></i>
                        <span><strong>🟢 Attendance Locked:</strong> Arrival attendance is assigned to <strong>Period 1</strong> (${escapeHtml(period1Info?.start_time || '06:30 AM')}). You are taking <strong>Period ${currentPeriodNo}</strong>.</span>
                    </div>
                    <button class="btn btn-xs btn-ghost" onclick="window.toggleExtraClassSubstituteMode('${escapeHtml(subKey)}', true)" style="background:#fff; border:1px solid #86efac; color:#15803d; font-weight:700; font-size:0.72rem; padding:0.25rem 0.6rem; border-radius:8px;">
                        🔄 Substitute Period 1
                    </button>
                </div>
            `}

            <!-- Session Controls -->
            <div class="card" style="padding:1.25rem; border-radius:16px; margin-bottom:1.25rem; border:1px solid #e2e8f0; background:#fff;">
                <div style="display:flex; flex-wrap:wrap; gap:1rem; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                    <div style="flex:1; min-width:240px;">
                        <label class="form-label" style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#64748b;">Assigned Extra Class</label>
                        <select class="form-input" style="font-weight:700; color:var(--primary);" onchange="window.changeTeacherExtraAssignment(this.value)">
                            ${assignments.map(a => `
                                <option value="${a.id}" ${a.id === currentAssignment.id ? 'selected' : ''}>
                                    ${escapeHtml(a.class)} — ${escapeHtml(a.subject)} (${escapeHtml(a.start_time || "06:30 AM")} – ${escapeHtml(a.end_time || "07:45 AM")})
                                </option>
                            `).join("")}
                        </select>
                    </div>
                    <div style="width:180px;">
                        <label class="form-label" style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#64748b;">Session Date (B.S.)</label>
                        <input type="text" id="ec-session-date" class="form-input nepali-date-picker" value="${escapeHtml(dateInputVal)}" onchange="window._extraClassDateBs = this.value; window.renderTeacherExtraClassesView();">
                    </div>
                </div>

                <div style="background:#f8fafc; padding:0.85rem 1rem; border-radius:12px; border:1px solid #edf2f7; display:flex; flex-wrap:wrap; gap:1.5rem; align-items:center; font-size:0.85rem; color:#475569;">
                    <div style="display:flex; align-items:center; gap:0.4rem;">
                        <i data-lucide="clock" style="width:16px; height:16px; color:#d97706;"></i>
                        <span>Scheduled: <strong>${escapeHtml(scheduledStart)} – ${escapeHtml(scheduledEnd)}</strong> (45m slot)</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.4rem;">
                        <i data-lucide="users" style="width:16px; height:16px; color:#10b981;"></i>
                        <span>Cohort: <strong>${classStudents.length} Students</strong></span>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.4rem; margin-left:auto;">
                        ${isPeriod1Teacher ? `
                            <button class="btn btn-sm btn-ghost" style="color:var(--primary); font-weight:700; padding:0.25rem 0.65rem;" onclick="window.markAllExtraClassOnTime('${scheduledStart}')">
                                <i data-lucide="check-check" style="width:14px; height:14px; margin-right:4px;"></i> Mark All On Time (P)
                            </button>
                        ` : `
                            <span class="badge" style="background:#dcfce7; color:#15803d; font-weight:700; font-size:0.75rem;">
                                <i data-lucide="lock" style="width:12px; height:12px; margin-right:3px;"></i> Period 1 Verified
                            </span>
                        `}
                    </div>
                </div>

                <!-- Daily Topic & Homework -->
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem; margin-top:1rem;">
                    <div>
                        <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#475569;">Period ${currentPeriodNo} Covered Topic</label>
                        <input type="text" id="ec-session-topic" class="form-input" placeholder="e.g. Circle Theorem 4 Proof & Discussion" value="${escapeHtml(sessionRecord?.topic || '')}">
                    </div>
                    <div>
                        <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#475569;">Period ${currentPeriodNo} Homework Assigned</label>
                        <input type="text" id="ec-session-hw" class="form-input" placeholder="e.g. Ex 14.2 Q5, Q6, Q7 practice" value="${escapeHtml(sessionRecord?.homework_task || '')}">
                    </div>
                </div>
            </div>

            <!-- Student Roster & Arrival Table -->
            <div class="card" style="padding:0; border-radius:16px; overflow:hidden; border:1px solid #e2e8f0; background:#fff; margin-bottom:1.5rem;">
                <div style="padding:1rem 1.25rem; background:#f8fafc; border-bottom:1px solid #edf2f7; display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <h3 style="font-size:0.95rem; font-weight:800; margin:0; color:var(--text-main);">
                            ${isPeriod1Teacher ? '⚡ Period 1 Arrival & Homework Tracker' : `Period ${currentPeriodNo} Attendance (Read-Only) & HW Tracker`}
                        </h3>
                        <p style="font-size:0.75rem; color:var(--text-muted); margin:0;">
                            ${isPeriod1Teacher ? 'Click ⚡ Now when student walks in to record arrival lateness.' : 'Attendance recorded by Period 1 teacher. Verify homework below.'}
                        </p>
                    </div>
                    <span class="badge" style="background:#e0e7ff; color:#4338ca; font-weight:700; font-size:0.75rem;">${classStudents.length} Students</span>
                </div>

                <div style="display:flex; flex-direction:column; divide-y:1px solid #f1f5f9;">
                    ${classStudents.map(st => {
                        const existing = attMap[st.id] || {};
                        const status = existing.status || "P";
                        const checkIn = existing.check_in_time || scheduledStart;
                        const lateMin = existing.late_minutes != null ? existing.late_minutes : window.calculateLateMinutes(scheduledStart, checkIn);
                        const hwStatus = existing.hw_status || "na";
                        const remarks = existing.remarks || "";

                        let badgeHtml = "";
                        if (status === "A") {
                            badgeHtml = `<span class="badge" style="background:#fee2e2; color:#b91c1c; font-weight:700; font-size:0.75rem;"><i data-lucide="x-circle" style="width:12px; height:12px; margin-right:3px;"></i>Absent</span>`;
                        } else if (status === "L" || lateMin > 0) {
                            badgeHtml = `<span class="badge" style="background:#ffedd5; color:#c2410c; font-weight:700; font-size:0.75rem;"><i data-lucide="clock" style="width:12px; height:12px; margin-right:3px;"></i>Late by ${lateMin} mins</span>`;
                        } else {
                            badgeHtml = `<span class="badge" style="background:#dcfce7; color:#15803d; font-weight:700; font-size:0.75rem;"><i data-lucide="check-circle" style="width:12px; height:12px; margin-right:3px;"></i>On Time</span>`;
                        }

                        return `
                            <div data-ec-student-id="${st.id}" style="padding:1rem 1.25rem; border-bottom:1px solid #f1f5f9; display:flex; flex-wrap:wrap; gap:1rem; align-items:center; justify-content:space-between;">
                                <div style="display:flex; align-items:center; gap:0.75rem; min-width:200px;">
                                    <div style="width:38px; height:38px; border-radius:50%; background:#e0e7ff; color:#4338ca; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:0.9rem; flex-shrink:0;">
                                        ${st.photo ? `<img src="${st.photo}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">` : escapeHtml((st.name || "?").charAt(0))}
                                    </div>
                                    <div>
                                        <div style="font-weight:700; font-size:0.9rem; color:var(--text-main);">${escapeHtml(st.name)}</div>
                                        <div style="font-size:0.72rem; color:#64748b;">Roll: ${escapeHtml(st.roll || "—")} • ${escapeHtml(st.class)}</div>
                                    </div>
                                </div>

                                <!-- Attendance Status Controls -->
                                <input type="hidden" id="ec-status-val-${st.id}" value="${status}">
                                <input type="hidden" id="ec-late-min-${st.id}" value="${lateMin}">
                                <input type="hidden" id="ec-time-${st.id}" value="${escapeHtml(checkIn)}">

                                ${isPeriod1Teacher ? `
                                    <div style="display:flex; align-items:center; gap:0.35rem;">
                                        <button type="button" id="ec-btn-p-${st.id}" class="btn btn-xs" onclick="window.setExtraClassStudentStatus('${st.id}', 'P', '${scheduledStart}')" style="background:${status === 'P' ? '#10b981' : '#f1f5f9'}; color:${status === 'P' ? '#fff' : '#475569'}; font-weight:700; padding:0.35rem 0.65rem; border-radius:8px;">P</button>
                                        <button type="button" id="ec-btn-l-${st.id}" class="btn btn-xs" onclick="window.setExtraClassStudentStatus('${st.id}', 'L', '${scheduledStart}')" style="background:${status === 'L' ? '#f59e0b' : '#f1f5f9'}; color:${status === 'L' ? '#fff' : '#475569'}; font-weight:700; padding:0.35rem 0.65rem; border-radius:8px;">L</button>
                                        <button type="button" id="ec-btn-a-${st.id}" class="btn btn-xs" onclick="window.setExtraClassStudentStatus('${st.id}', 'A', '${scheduledStart}')" style="background:${status === 'A' ? '#ef4444' : '#f1f5f9'}; color:${status === 'A' ? '#fff' : '#475569'}; font-weight:700; padding:0.35rem 0.65rem; border-radius:8px;">A</button>
                                    </div>

                                    <!-- Arrival Time & Now Button -->
                                    <div style="display:flex; align-items:center; gap:0.4rem;">
                                        <input type="text" class="form-input" style="width:105px; padding:0.35rem 0.5rem; font-size:0.8rem; font-weight:700; text-align:center;" value="${escapeHtml(checkIn)}" onchange="window.handleExtraClassArrivalChange('${st.id}', '${scheduledStart}', this.value); document.getElementById('ec-time-${st.id}').value = this.value;">
                                        <button type="button" class="btn btn-sm btn-secondary" title="Stamp current arrival time" onclick="window.stampExtraClassArrivalNow('${st.id}', '${scheduledStart}')" style="padding:0.35rem 0.6rem; font-size:0.75rem; background:#fef3c7; color:#b45309; border:1px solid #fde68a; border-radius:8px; font-weight:700;">
                                            ⚡ Now
                                        </button>
                                    </div>
                                ` : `
                                    <div style="display:flex; align-items:center; gap:0.5rem; font-size:0.82rem; font-weight:700;">
                                        <span style="color:#64748b;">Period 1:</span>
                                        <span style="color:#1e293b;">${escapeHtml(checkIn)}</span>
                                    </div>
                                `}

                                <!-- Lateness Dynamic Badge -->
                                <div id="ec-badge-${st.id}" style="min-width:130px; text-align:center;">
                                    ${badgeHtml}
                                </div>

                                <!-- Extra Homework Track (Always editable by Period Teacher) -->
                                <div style="width:125px;">
                                    <label style="font-size:0.65rem; font-weight:700; color:#64748b; display:block; margin-bottom:2px;">Homework</label>
                                    <select id="ec-hw-status-${st.id}" class="form-input" style="padding:0.35rem 0.5rem; font-size:0.75rem; font-weight:600;">
                                        <option value="done" ${hwStatus === 'done' ? 'selected' : ''}>✅ Done</option>
                                        <option value="incomplete" ${hwStatus === 'incomplete' ? 'selected' : ''}>⚠️ Incomplete</option>
                                        <option value="missed" ${hwStatus === 'missed' ? 'selected' : ''}>❌ Missed</option>
                                        <option value="na" ${hwStatus === 'na' ? 'selected' : ''}>— N/A</option>
                                    </select>
                                </div>

                                <!-- Remarks -->
                                <div style="flex:1; min-width:140px;">
                                    <label style="font-size:0.65rem; font-weight:700; color:#64748b; display:block; margin-bottom:2px;">Note</label>
                                    <input type="text" id="ec-remarks-${st.id}" class="form-input" style="padding:0.35rem 0.5rem; font-size:0.75rem;" placeholder="Remarks (optional)" value="${escapeHtml(remarks)}">
                                </div>
                            </div>
                        `;
                    }).join("")}
                </div>
            </div>

            <div style="text-align:right; margin-bottom:2.5rem;">
                <button class="btn btn-primary btn-lg" onclick="window.saveExtraClassSession('${currentAssignment.id}')" style="box-shadow:0 4px 12px rgba(79,70,229,0.3); padding:0.75rem 1.75rem; font-weight:800;">
                    <i data-lucide="save" style="width:18px; height:18px; margin-right:6px;"></i> Save Session & Alert Parents
                </button>
            </div>
        `;
    } else if (subTab === "tests" && currentTest) {
        // Friday / Saturday Tests sub-tab
        const fullMarks = Number(currentTest.full_marks || 25);
        const passMarks = Number(currentTest.pass_marks || 10);
        const isFriday = String(currentTest.test_type || "").includes("Friday");

        // Fetch existing test results
        let testResultsMap = {};
        try {
            const { data } = await client.from("extra_class_test_results")
                .select("*")
                .eq("test_id", currentTest.id);
            (data || []).forEach(r => {
                testResultsMap[r.student_id] = r;
            });
        } catch (e) {}

        // Filter cohort students
        let classStudents = (state.students || []).filter(s =>
            String(s.class || "").trim().toLowerCase() === String(currentTest.class || "").trim().toLowerCase()
        );
        if (currentTest.student_ids && Array.isArray(currentTest.student_ids) && currentTest.student_ids.length > 0) {
            const cohortSet = new Set(currentTest.student_ids);
            classStudents = classStudents.filter(s => cohortSet.has(s.id));
        }
        classStudents = sortStudentsList(classStudents);

        contentHtml = `
            <!-- Test Selection Card -->
            <div class="card" style="padding:1.25rem; border-radius:16px; margin-bottom:1.25rem; border:1px solid #e2e8f0; background:#fff;">
                <div style="display:flex; flex-wrap:wrap; gap:1rem; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                    <div style="flex:1; min-width:240px;">
                        <label class="form-label" style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#64748b;">Scheduled Weekly Test</label>
                        <select class="form-input" style="font-weight:700; color:var(--primary);" onchange="window.changeTeacherExtraTest(this.value)">
                            ${tests.map(t => `
                                <option value="${t.id}" ${t.id === currentTest.id ? 'selected' : ''}>
                                    ${escapeHtml(t.test_type || "Weekly Test")} — ${escapeHtml(t.class)} ${escapeHtml(t.subject)} (${escapeHtml(t.date_bs || t.date)})
                                </option>
                            `).join("")}
                        </select>
                    </div>
                </div>

                <div style="background:#f8fafc; padding:1rem; border-radius:12px; border:1px solid #edf2f7; display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:1rem; font-size:0.85rem; color:#475569;">
                    <div>
                        <span style="font-size:0.72rem; text-transform:uppercase; color:#94a3b8; font-weight:700; display:block;">Test Title / Syllabus</span>
                        <strong style="color:var(--text-main); font-size:0.95rem;">${escapeHtml(currentTest.title || currentTest.subject)}</strong>
                    </div>
                    <div>
                        <span style="font-size:0.72rem; text-transform:uppercase; color:#94a3b8; font-weight:700; display:block;">Day & Date</span>
                        <strong style="color:${isFriday ? '#1d4ed8' : '#7e22ce'};">${escapeHtml(currentTest.test_type)} • ${escapeHtml(currentTest.date_bs || currentTest.date)}</strong>
                    </div>
                    <div>
                        <span style="font-size:0.72rem; text-transform:uppercase; color:#94a3b8; font-weight:700; display:block;">Full / Pass Marks</span>
                        <strong>Full: ${fullMarks} | Pass: ${passMarks}</strong>
                    </div>
                    <div>
                        <span style="font-size:0.72rem; text-transform:uppercase; color:#94a3b8; font-weight:700; display:block;">Student Cohort</span>
                        <strong>${classStudents.length} Students</strong>
                    </div>
                </div>
            </div>

            <!-- Marks Entry Table -->
            <div class="card" style="padding:0; border-radius:16px; overflow:hidden; border:1px solid #e2e8f0; background:#fff; margin-bottom:1.5rem;">
                <div style="padding:1rem 1.25rem; background:#f8fafc; border-bottom:1px solid #edf2f7; display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <h3 style="font-size:0.95rem; font-weight:800; margin:0; color:var(--text-main);">Score Evaluator (FM: ${fullMarks})</h3>
                        <p style="font-size:0.75rem; color:var(--text-muted); margin:0;">Enter marks obtained. Scores & percentages calculate live.</p>
                    </div>
                    <span class="badge" style="background:${isFriday ? '#dbeafe' : '#f3e8ff'}; color:${isFriday ? '#1d4ed8' : '#7e22ce'}; font-weight:800; font-size:0.75rem;">
                        ${escapeHtml(currentTest.test_type)}
                    </span>
                </div>

                <div style="display:flex; flex-direction:column;">
                    ${classStudents.map(st => {
                        const existing = testResultsMap[st.id] || {};
                        const marks = existing.marks_obtained != null ? existing.marks_obtained : "";
                        const isAbsent = !!existing.is_absent;
                        const remarks = existing.remarks || "";

                        let pctStr = "—";
                        let gradeStr = "";
                        let badgeStyle = "background:#f1f5f9; color:#64748b;";
                        if (isAbsent) {
                            pctStr = "ABSENT";
                            badgeStyle = "background:#fee2e2; color:#b91c1c;";
                        } else if (marks !== "" && !isNaN(Number(marks))) {
                            const pct = Math.round((Number(marks) / fullMarks) * 100);
                            pctStr = `${pct}%`;
                            if (pct >= 90) { gradeStr = "A+"; badgeStyle = "background:#dcfce7; color:#15803d;"; }
                            else if (pct >= 80) { gradeStr = "A"; badgeStyle = "background:#dcfce7; color:#15803d;"; }
                            else if (pct >= 70) { gradeStr = "B+"; badgeStyle = "background:#e0e7ff; color:#4338ca;"; }
                            else if (pct >= 60) { gradeStr = "B"; badgeStyle = "background:#e0e7ff; color:#4338ca;"; }
                            else if (pct >= 50) { gradeStr = "C+"; badgeStyle = "background:#fef3c7; color:#b45309;"; }
                            else if (pct >= 40) { gradeStr = "C"; badgeStyle = "background:#fef3c7; color:#b45309;"; }
                            else if (pct >= 35) { gradeStr = "D"; badgeStyle = "background:#ffedd5; color:#c2410c;"; }
                            else { gradeStr = "NG"; badgeStyle = "background:#fee2e2; color:#b91c1c;"; }
                        }

                        return `
                            <div data-test-student-id="${st.id}" style="padding:1rem 1.25rem; border-bottom:1px solid #f1f5f9; display:flex; flex-wrap:wrap; gap:1rem; align-items:center; justify-content:space-between;">
                                <div style="display:flex; align-items:center; gap:0.75rem; min-width:200px;">
                                    <div style="width:38px; height:38px; border-radius:50%; background:#e0e7ff; color:#4338ca; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:0.9rem; flex-shrink:0;">
                                        ${st.photo ? `<img src="${st.photo}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">` : escapeHtml((st.name || "?").charAt(0))}
                                    </div>
                                    <div>
                                        <div style="font-weight:700; font-size:0.9rem; color:var(--text-main);">${escapeHtml(st.name)}</div>
                                        <div style="font-size:0.72rem; color:#64748b;">Roll: ${escapeHtml(st.roll || "—")} • ${escapeHtml(st.class)}</div>
                                    </div>
                                </div>

                                <!-- Marks Obtained Input -->
                                <div style="display:flex; align-items:center; gap:0.5rem;">
                                    <input type="number" id="test-marks-${st.id}" class="form-input" style="width:90px; text-align:center; font-weight:800; font-size:1rem;" step="0.5" min="0" max="${fullMarks}" placeholder="0" value="${escapeHtml(marks)}" ${isAbsent ? 'disabled' : ''} oninput="window.handleTestScoreChange('${st.id}', ${fullMarks}, this.value)">
                                    <span style="font-size:0.85rem; color:#64748b; font-weight:600;">/ ${fullMarks}</span>
                                </div>

                                <!-- Absent Checkbox -->
                                <label style="display:flex; align-items:center; gap:0.4rem; font-size:0.8rem; font-weight:700; color:#ef4444; cursor:pointer;">
                                    <input type="checkbox" id="test-absent-${st.id}" ${isAbsent ? 'checked' : ''} onchange="window.handleTestAbsentToggle('${st.id}', ${fullMarks}, this.checked)">
                                    Absent?
                                </label>

                                <!-- Live Percentage & Grade Badge -->
                                <div id="test-badge-${st.id}" style="min-width:120px; text-align:center;">
                                    <span class="badge" style="${badgeStyle} font-weight:800; font-size:0.78rem;">
                                        ${pctStr} ${gradeStr ? `(${gradeStr})` : ''}
                                    </span>
                                </div>

                                <!-- Teacher Evaluation Remarks -->
                                <div style="flex:1; min-width:180px;">
                                    <input type="text" id="test-remarks-${st.id}" class="form-input" style="padding:0.35rem 0.6rem; font-size:0.78rem;" placeholder="Evaluation Feedback / Remarks" value="${escapeHtml(remarks)}">
                                </div>
                            </div>
                        `;
                    }).join("")}
                </div>
            </div>

            <div style="text-align:right; margin-bottom:2.5rem;">
                <button class="btn btn-primary btn-lg" onclick="window.saveExtraClassTestResults('${currentTest.id}')" style="box-shadow:0 4px 12px rgba(79,70,229,0.3); padding:0.75rem 1.75rem; font-weight:800;">
                    <i data-lucide="award" style="width:18px; height:18px; margin-right:6px;"></i> Save & Publish Test Results
                </button>
            </div>
        `;
    }

    container.innerHTML = `
        <div class="view" style="padding-bottom:2rem;">
            <!-- Top Sub-Navigation -->
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem;">
                <div>
                    <h2 style="font-size:1.35rem; font-weight:800; margin:0; color:var(--text-main);">⚡ Extra Class & Weekend Tests</h2>
                    <p style="font-size:0.8rem; color:var(--text-muted); margin:0;">Arrival time logger, automated lateness & Friday/Saturday tests</p>
                </div>
            </div>

            <div style="display:flex; gap:0.5rem; margin-bottom:1.25rem; border-bottom:2px solid #edf2f7; padding-bottom:0.75rem;">
                <button class="btn btn-sm" onclick="window.switchTeacherExtraSubTab('attendance')" style="background:${subTab === 'attendance' ? 'var(--primary)' : '#f1f5f9'}; color:${subTab === 'attendance' ? '#fff' : '#475569'}; font-weight:700; border-radius:10px; padding:0.5rem 1rem;">
                    <i data-lucide="clock" style="width:14px; height:14px; margin-right:4px;"></i> ⏱️ Extra Class Attendance & Timings
                </button>
                <button class="btn btn-sm" onclick="window.switchTeacherExtraSubTab('tests')" style="background:${subTab === 'tests' ? 'var(--primary)' : '#f1f5f9'}; color:${subTab === 'tests' ? '#fff' : '#475569'}; font-weight:700; border-radius:10px; padding:0.5rem 1rem;">
                    <i data-lucide="file-check" style="width:14px; height:14px; margin-right:4px;"></i> 📝 Friday / Saturday Tests
                </button>
            </div>

            ${contentHtml}
        </div>
    `;

    if (window.lucide) window.lucide.createIcons();
    if (window.initNepaliDatePicker) {
        setTimeout(() => window.initNepaliDatePicker(".nepali-date-picker"), 100);
    }
};

window.handleTestScoreChange = function(studentId, fullMarks, val) {
    const badgeEl = document.getElementById(`test-badge-${studentId}`);
    if (!badgeEl) return;
    if (val === "" || isNaN(Number(val))) {
        badgeEl.innerHTML = `<span class="badge" style="background:#f1f5f9; color:#64748b; font-weight:800; font-size:0.78rem;">—</span>`;
        return;
    }
    const marks = Math.min(fullMarks, Math.max(0, Number(val)));
    const pct = Math.round((marks / fullMarks) * 100);
    let gradeStr = "NG";
    let badgeStyle = "background:#fee2e2; color:#b91c1c;";
    if (pct >= 90) { gradeStr = "A+"; badgeStyle = "background:#dcfce7; color:#15803d;"; }
    else if (pct >= 80) { gradeStr = "A"; badgeStyle = "background:#dcfce7; color:#15803d;"; }
    else if (pct >= 70) { gradeStr = "B+"; badgeStyle = "background:#e0e7ff; color:#4338ca;"; }
    else if (pct >= 60) { gradeStr = "B"; badgeStyle = "background:#e0e7ff; color:#4338ca;"; }
    else if (pct >= 50) { gradeStr = "C+"; badgeStyle = "background:#fef3c7; color:#b45309;"; }
    else if (pct >= 40) { gradeStr = "C"; badgeStyle = "background:#fef3c7; color:#b45309;"; }
    else if (pct >= 35) { gradeStr = "D"; badgeStyle = "background:#ffedd5; color:#c2410c;"; }

    badgeEl.innerHTML = `<span class="badge" style="${badgeStyle} font-weight:800; font-size:0.78rem;">${pct}% (${gradeStr})</span>`;
};

window.handleTestAbsentToggle = function(studentId, fullMarks, isAbsent) {
    const marksInp = document.getElementById(`test-marks-${studentId}`);
    const badgeEl = document.getElementById(`test-badge-${studentId}`);
    if (marksInp) {
        marksInp.disabled = isAbsent;
        if (isAbsent) marksInp.value = "";
    }
    if (badgeEl) {
        if (isAbsent) {
            badgeEl.innerHTML = `<span class="badge" style="background:#fee2e2; color:#b91c1c; font-weight:800; font-size:0.78rem;">ABSENT</span>`;
        } else {
            window.handleTestScoreChange(studentId, fullMarks, marksInp?.value || "0");
        }
    }
};

let _savingExtraClassSession = false;
window.saveExtraClassSession = async function(assignmentId) {
    if (_savingExtraClassSession) return;
    const client = window.supabaseClient || window.supabaseInstance || window.supabase;
    const assignment = (window._teacherExtraAssignments || []).find(a => a.id === assignmentId);
    if (!assignment) {
        toast("Assignment details not found.");
        return;
    }
    _savingExtraClassSession = true;
    try {

    const dateBs = document.getElementById("ec-session-date")?.value || window.getLocalToday();
    const topic = document.getElementById("ec-session-topic")?.value?.trim() || "";
    const homework = document.getElementById("ec-session-hw")?.value?.trim() || "";

    let dateAd = new Date().toISOString().split("T")[0];
    try {
        if (window.NepaliFunctions) {
            const ad = window.NepaliFunctions.BS2AD(dateBs, "YYYY-MM-DD", "YYYY-MM-DD");
            if (ad) dateAd = ad;
        }
    } catch (e) {}

    const teacherAssignments = getTeacherAssignments();
    const currentTeacherId = assignment.teacher_id || teacherAssignments.teacherId || window.currentUser?.id;

    // 1. Upsert session into `extra_classes`
    let sessionId = null;
    try {
        const { data: existingSession } = await client.from("extra_classes")
            .select("id")
            .eq("assignment_id", assignment.id)
            .eq("date_bs", dateBs)
            .maybeSingle();

        const sessionPayload = {
            assignment_id: assignment.id,
            class: assignment.class,
            subject: assignment.subject,
            teacher_id: currentTeacherId,
            date: dateAd,
            date_bs: dateBs,
            start_time: assignment.start_time || "06:30 AM",
            end_time: assignment.end_time || "07:45 AM",
            topic: topic,
            homework_task: homework
        };

        if (existingSession?.id) {
            sessionId = existingSession.id;
            await client.from("extra_classes").update(sessionPayload).eq("id", sessionId);
        } else {
            const res = await client.from("extra_classes").insert(sessionPayload).select().single();
            sessionId = res.data?.id;
        }
    } catch (err) {
        console.error("Error saving extra class session:", err);
        toast("Failed to save session header.");
        return;
    }

    if (!sessionId) {
        toast("Failed to obtain session ID.");
        return;
    }

    // 2. Collect Attendance Rows
    const rows = document.querySelectorAll("[data-ec-student-id]");
    const attendanceRecords = [];
    const notificationsToDispatch = [];

    rows.forEach(r => {
        const studentId = r.dataset.ecStudentId;
        const status = document.getElementById(`ec-status-val-${studentId}`)?.value || 'P';
        const checkIn = document.getElementById(`ec-time-${studentId}`)?.value?.trim() || (assignment.start_time || "06:30 AM");
        const lateMin = parseInt(document.getElementById(`ec-late-min-${studentId}`)?.value || "0", 10);
        const hwStatus = document.getElementById(`ec-hw-status-${studentId}`)?.value || 'na';
        const remarks = document.getElementById(`ec-remarks-${studentId}`)?.value?.trim() || '';

        attendanceRecords.push({
            extra_class_id: sessionId,
            student_id: studentId,
            status: status,
            check_in_time: checkIn,
            late_minutes: lateMin,
            hw_status: hwStatus,
            remarks: remarks
        });

        const stObj = (state.students || []).find(s => s.id === studentId);
        const studentName = stObj?.name || "Student";

        // Dispatch status bar notification for late arrival (matches schema.sql: no recipient_id column)
        if (status === 'L' || lateMin > 0) {
            notificationsToDispatch.push({
                title: `⏱️ Extra Class Alert: ${studentName}`,
                body: `${studentName} arrived at ${checkIn} (${lateMin} mins late for ${assignment.subject}). Scheduled start was ${assignment.start_time || "06:30 AM"}.`,
                type: "extra_attendance",
                target_type: "student",
                target_value: studentId
            });
        } else if (status === 'A') {
            notificationsToDispatch.push({
                title: `⚠️ Extra Class Alert: ${studentName}`,
                body: `${studentName} was marked ABSENT for ${assignment.subject} Extra Class (${assignment.start_time || "06:30 AM"} – ${assignment.end_time || "07:45 AM"}) today.`,
                type: "extra_attendance",
                target_type: "student",
                target_value: studentId
            });
        }
    });

    try {
        const { error: attUpsertErr } = await client.from("extra_class_attendance").upsert(attendanceRecords, { onConflict: "extra_class_id,student_id" });
        if (attUpsertErr) throw attUpsertErr;
        if (notificationsToDispatch.length > 0) {
            const { error: notifErr } = await client.from("notifications").insert(notificationsToDispatch);
            if (notifErr) console.warn("Extra class attendance notifications error:", notifErr.message);
        }
        toast("⚡ Extra class attendance & homework saved successfully!");
        window.renderTeacherExtraClassesView();
    } catch (attErr) {
        console.error("Error saving attendance records:", attErr);
        toast("Error saving attendance records: " + (attErr.message || "Database error"));
    }
    } finally {
        _savingExtraClassSession = false;
    }
};

let _savingExtraClassTestResults = false;
window.saveExtraClassTestResults = async function(testId) {
    if (_savingExtraClassTestResults) return;
    const client = window.supabaseClient || window.supabaseInstance || window.supabase;
    const testObj = (window._teacherExtraTests || []).find(t => t.id === testId);
    if (!testObj) {
        toast("Test details not found.");
        return;
    }
    _savingExtraClassTestResults = true;
    try {

    const rows = document.querySelectorAll("[data-test-student-id]");
    const results = [];
    const notificationsToDispatch = [];
    const fullMarks = Number(testObj.full_marks || 25);
    let invalidMarkMsg = null;

    rows.forEach(r => {
        const studentId = r.dataset.testStudentId;
        const isAbsent = document.getElementById(`test-absent-${studentId}`)?.checked || false;
        const marksVal = document.getElementById(`test-marks-${studentId}`)?.value;
        let marks = 0;
        if (!isAbsent && marksVal !== "" && marksVal !== undefined && marksVal !== null) {
            const parsed = Number(marksVal);
            if (isNaN(parsed) || parsed < 0 || parsed > fullMarks) {
                invalidMarkMsg = `Invalid marks "${marksVal}": must be between 0 and ${fullMarks}.`;
                return;
            }
            marks = parsed;
        }
        const remarks = document.getElementById(`test-remarks-${studentId}`)?.value?.trim() || "";

        results.push({
            test_id: testId,
            student_id: studentId,
            marks_obtained: isAbsent ? 0 : marks,
            is_absent: isAbsent,
            remarks: remarks
        });

        const stObj = (state.students || []).find(s => s.id === studentId);
        const studentName = stObj?.name || "Student";
        const pct = fullMarks > 0 ? Math.round((marks / fullMarks) * 100) : 0;

        notificationsToDispatch.push({
            title: `📝 ${testObj.test_type || "Weekly Test"} Result: ${studentName}`,
            body: isAbsent
                ? `${studentName} was marked ABSENT for the ${testObj.subject} test.`
                : `Scored ${marks}/${fullMarks} (${pct}%) in ${testObj.subject}. Remarks: ${remarks || "Evaluated by Teacher."}`,
            type: "extra_test",
            target_type: "student",
            target_value: studentId
        });
    });

    if (invalidMarkMsg) {
        toast(invalidMarkMsg);
        return;
    }

    try {
        const { error: resUpsertErr } = await client.from("extra_class_test_results").upsert(results, { onConflict: "test_id,student_id" });
        if (resUpsertErr) throw resUpsertErr;
        if (notificationsToDispatch.length > 0) {
            const { error: notifErr } = await client.from("notifications").insert(notificationsToDispatch);
            if (notifErr) console.warn("Extra class test notifications error:", notifErr.message);
        }
        toast("🎉 Test results saved & published to parents!");
        window.renderTeacherExtraClassesView();
    } catch (resErr) {
        console.error("Error saving test results:", resErr);
        toast("Error saving test results: " + (resErr.message || "Database error"));
    }
    } finally {
        _savingExtraClassTestResults = false;
    }
};

