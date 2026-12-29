import v1 from "./supabase.js";
import { validateSession, openModal, closeModal, toast, logout, escapeHtml, CLASS_OPTIONS, DEFAULT_SUBJECTS, getLocalToday, initNepaliDatePicker, sortClassList, formatDateLabel, sortStudentsList, getSubjectFullMarks } from "./shared.js";
window.supabaseClient = v1;
window.supabase = v1;
window.currentUser = null;
let allTeachers = [];
let allParents = [];
let allStudents = [];
window.allStudents = allStudents;
function generateUUID() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === "x" ? r : r & 3 | 8).toString(16);
  });
}
window.generateUUID = generateUUID;
let allClasses = new Set();
let allAttendance = [];
let allSubjects = [];
let currentAttendanceDate = getLocalToday();
let selectedActivityTeacherId = "";
const lastFetch = {};
const attDataCache = {};
const activityCache = {};
async function callEdgeFn(v2) {
  const {
    data: v3
  } = await v1.auth.getSession();
  const v4 = v3?.session?.access_token;
  const v5 = await fetch("https://rfcrnvomvfgermqbtilp.supabase.co/functions/v1/create-user", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + v4
    },
    body: JSON.stringify(v2)
  });
  const v6 = await v5.json();
  if (!v5.ok) {
    throw new Error(v6.error || v6.message || "Edge function error");
  }
  return v6;
}
async function initAdminApp() {
  try {
    const v7 = await validateSession();
    if (!v7) {
      hideSplashScreen();
      return;
    }
    window.currentUser = v7.user;
    const v8 = window.currentUserProfile;
    if (!v8 || (v8.role || '').toLowerCase().trim() !== "admin") {
      hideSplashScreen();
      window.location.replace("login.html");
      return;
    }
    initializeUI();
    setupEventListeners();
    const v9 = localStorage.getItem("cache_students");
    if (v9) {
      try {
        allStudents = sortStudentsList(JSON.parse(v9));
      } catch (v11) {}
    }
    const v10 = localStorage.getItem("cache_teachers");
    if (v10) {
      try {
        allTeachers = JSON.parse(v10);
      } catch (v12) {}
    }
    hideSplashScreen();
    await Promise.all([loadStudents(false), loadSubjects(false), loadTeachers(false)]);
    window.renderAdminDashboard(false);
    
    setTimeout(() => {
      loadParents(false);
      if (window.loadAdminNotices) {
        window.loadAdminNotices(false);
      }
      if (window.loadSentMessages) {
        window.loadSentMessages(false);
      }
      if (window.updateNotificationBadges) {
        window.updateNotificationBadges();
      }
    }, 1000);
    setInterval(() => {
      if (window.updateNotificationBadges) {
        window.updateNotificationBadges();
      }
    }, 60000);
  } catch (v13) {
    console.error("Initialization failed", v13);
    if (window.toast) {
      window.toast("Error loading data. Please refresh.");
    }
  } finally {
    hideSplashScreen();
  }
}

const globalSplashTimeout = setTimeout(() => hideSplashScreen(), 3000);

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAdminApp);
} else {
  initAdminApp();
}
function hideSplashScreen() {
  if (typeof globalSplashTimeout !== "undefined") clearTimeout(globalSplashTimeout);
  const v14 = document.getElementById("splash-screen");
  if (v14) {
    v14.classList.add("hidden");
    v14.style.opacity = "0";
    v14.style.pointerEvents = "none";
    setTimeout(() => {
      try { v14.remove(); } catch(e) {}
    }, 300);
  }
}
function initializeUI() {
  lucide.createIcons();
  switchTabSilent("dashboard");
  history.replaceState({
    tab: "dashboard"
  }, "");
}
function setupEventListeners() {
  document.querySelectorAll(".tab").forEach(v16 => {
    v16.addEventListener("click", v17 => {
      if (!v16.dataset.tab) return;
      v17.preventDefault();
      window.switchTab(v16.dataset.tab);
    });
  });
  document.querySelectorAll(".nav-item").forEach(v18 => {
    v18.addEventListener("click", v19 => {
      v19.preventDefault();
      const v20 = v18.dataset.view;
      const v21 = {
        "admin-dashboard": "dashboard",
        "admin-teachers": "teachers",
        "admin-parents": "parents",
        "admin-students": "students",
        "admin-attendance": "attendance",
        "admin-marks": "marks",
        "admin-activity": "activity",
        "admin-reports": "reports",
        "admin-notices": "notices",
        "admin-messages": "messages",
        "admin-leave": "leave",
        "admin-lessonplans": "lessonplans",
        "admin-complaints": "complaints",
        "admin-more": "more"
      };
      if (v21[v20]) {
        window.switchTab(v21[v20]);
      }
    });
  });
  const v15 = document.getElementById("student-search");
  if (v15) {
    v15.addEventListener("input", () => window.applyStudentFilters());
  }
}
window.loadInitialData = async function (v22 = false) {
  try {
    await Promise.all([loadStudents(v22), loadSubjects(v22), loadTeachers(v22)]);
    
    const v23 = document.querySelector(".tab-content.active")?.id.replace("tab-", "") || "dashboard";
    if (v23 === "dashboard") {
      window.renderAdminDashboard(v22);
    }
    if (v23 === "teachers") {
      window.renderTeachers();
    }
    if (v23 === "students") {
      renderStudents();
    }
    if (v23 === "parents") {
      window.renderParents();
    }
    Promise.allSettled([
      window.loadAttendanceData(v22), 
      loadParents(v22), 
      window.loadAdminExtraClassesData ? window.loadAdminExtraClassesData() : Promise.resolve(),
      window.loadAdminNotices ? window.loadAdminNotices(v22) : Promise.resolve(), 
      window.loadSentMessages ? window.loadSentMessages(v22) : Promise.resolve()
    ]);
  } catch (v24) {
    console.error("Error loading data:", v24);
    throw v24;
  }
};
function switchTabSilent(v25) {
  document.querySelectorAll(".tab").forEach(v27 => {
    v27.classList.toggle("active", v27.dataset.tab === v25);
  });
  document.querySelectorAll(".tab-content").forEach(v28 => {
    v28.classList.remove("active");
  });
  const v26 = document.getElementById("tab-" + v25);
  if (v26) {
    v26.classList.add("active");
  }
}
window.switchTab = function (v29, v30 = true) {
  if (v30) {
    const v31 = document.querySelector(".tab-content.active");
    const v32 = v31 ? v31.id.replace("tab-", "") : "";
    if (v32 !== v29) {
      history.pushState({
        tab: v29
      }, "");
    }
  }
  document.querySelectorAll(".tab").forEach(v33 => {
    v33.classList.toggle("active", v33.dataset.tab === v29);
  });
  document.querySelectorAll(".nav-item").forEach(v34 => {
    const v35 = {
      dashboard: "admin-dashboard",
      teachers: "admin-more",
      parents: "admin-more",
      students: "admin-students",
      attendance: "admin-attendance",
      marks: "admin-marks",
      activity: "admin-more",
      reports: "admin-more",
      notices: "admin-more",
      messages: "admin-more",
      leave: "admin-more",
      lessonplans: "admin-more",
      complaints: "admin-more",
      practicalmarks: "admin-more",
      cas: "admin-more",
      portfolios: "admin-more",
      extraclasses: "admin-more",
      more: "admin-more",
      eduscore: "admin-more"
    };
    v34.classList.toggle("active", v34.dataset.view === v35[v29]);
  });
  const viewTitles = {
    dashboard: "Admin Dashboard",
    students: "Students Management",
    attendance: "Daily Attendance",
    marks: "Academic Marks Ledger",
    practicalmarks: "Practical Marks",
    cas: "Continuous Assessment (CAS)",
    portfolios: "Student Portfolios",
    lessonplans: "Teacher Lesson Plans",
    leave: "Leave Applications",
    activity: "Teacher Activity & Student Trace",
    teachers: "Teacher Directory",
    parents: "Parent Management",
    notices: "Login Screen Notice Board",
    messages: "Broadcast Targeted Messages",
    reports: "Bulk Reports & Exports",
    complaints: "Parent Complaints & Feedback",
    extraclasses: "Extra Classes & Weekend Tests",
    more: "Administrative Hub",
    eduscore: "EduScore Sync Portal"
  };
  const titleEl = document.getElementById("view-title");
  if (titleEl && viewTitles[v29]) {
    titleEl.textContent = viewTitles[v29];
  }
  document.body.classList.toggle("fullscreen-active", v29 === "eduscore");
  document.querySelectorAll(".tab-content").forEach(v36 => {
    v36.classList.remove("active");
  });
  const targetTabEl = document.getElementById("tab-" + v29);
  if (targetTabEl) {
    targetTabEl.classList.add("active");
  } else if (v29 !== "extraclasses") {
    console.warn("Tab container not found: #tab-" + v29);
  }

  // Dismiss any lingering modal overlay when switching tabs
  const modalOverlay = document.getElementById("modal-overlay");
  if (modalOverlay && modalOverlay.classList.contains("open")) {
    modalOverlay.classList.remove("open");
  }
  document.body.classList.remove("modal-open");
  window.isModalTriggeredPopstate = false;

  // Scroll content to top
  const mainContent = document.getElementById("main-content");
  if (mainContent) {
    mainContent.scrollTop = 0;
  }

  try {
    if (v29 === "dashboard") {
      window.renderAdminDashboard();
    } else if (v29 === "students") {
      loadStudents();
    } else if (v29 === "attendance") {
      window.loadAttendanceData(false);
    } else if (v29 === "marks") {
      window.loadMarksData(true);
    } else if (v29 === "practicalmarks") {
      if (window.loadAdminPracticalMarksData) {
        window.loadAdminPracticalMarksData();
      }
    } else if (v29 === "complaints") {
      if (window.loadAdminComplaints) {
        window.loadAdminComplaints();
      }
    } else if (v29 === "activity") {
      window.loadActivityLog(false);
    } else if (v29 === "parents") {
      loadParents();
      window.renderParents();
    } else if (v29 === "teachers") {
      loadTeachers();
      window.renderTeachers();
      if (window.loadAdminExtraClassesData) {
        window.loadAdminExtraClassesData();
      }
    } else if (v29 === "notices") {
      window.loadAdminNotices();
    } else if (v29 === "messages") {
      window.loadSentMessages();
      window.initMessageTab();
    } else if (v29 === "leave") {
      if (window.loadLeaveApplications) {
        window.loadLeaveApplications();
      }
    } else if (v29 === "reports") {
      if (window.initNepaliReportsDropdowns) {
        window.initNepaliReportsDropdowns();
      }
    } else if (v29 === "more") {
      if (window.updateNotificationBadges) {
        window.updateNotificationBadges();
      }
    } else if (v29 === "lessonplans") {
      if (window.initAdminLessonPlans) {
        window.initAdminLessonPlans();
      }
    } else if (v29 === "cas") {
      if (window.initCASData) {
        window.initCASData();
      }
    } else if (v29 === "portfolios") {
      if (window.initPortfoliosView) {
        window.initPortfoliosView();
      }
    } else if (v29 === "extraclasses") {
      window.switchTab("teachers");
      if (window.switchTeacherSubTab) {
        window.switchTeacherSubTab("tests");
      }
    } else if (v29 === "eduscore") {
      const syncEduScoreFrame = () => {
        const frame = document.getElementById("eduscore-frame");
        if (!frame || !frame.contentWindow) return false;
        if (window.supabase) frame.contentWindow.supabase = window.supabase;
        if (typeof frame.contentWindow.injectEMISData === "function" && allStudents && allStudents.length > 0) {
          const formattedSubs = (allSubjects || []).map(s => typeof s === "string" ? { id: s, name: s } : s).filter(s => s && s.name);
          const profileData = { name: "HOLY GARDEN ENGLISH SECONDARY SCHOOL", address: "Byasi, Bhaktapur-2, Nepal", estd: "1992", slogan: "Education is the bulwark of the nation", headTeacher: "Shree Krishna Suwal" };
          frame.contentWindow.injectEMISData(allStudents, [], formattedSubs, [], profileData).catch(() => {});
          return true;
        }
        return false;
      };
      setTimeout(() => {
        if (!syncEduScoreFrame()) {
          const frame = document.getElementById("eduscore-frame");
          frame?.addEventListener("load", () => { syncEduScoreFrame(); }, { once: true });
        }
      }, 400);
    }
  } catch (tabErr) {
    console.error("Error activating tab " + v29 + ":", tabErr);
  }
  lucide.createIcons();
  if (window.initNepaliDatePicker) {
    window.initNepaliDatePicker(".nepali-date-picker");
  }
};

window.portalHandleBack = function () {
  const activeTabEl = document.querySelector(".tab-content.active");
  const activeTab = activeTabEl ? activeTabEl.id.replace("tab-", "") : "";
  if (activeTab && activeTab !== "dashboard") {
    const moreSubTabs = [
      "teachers", "parents", "notices", "messages", "leave", "complaints",
      "lessonplans", "portfolios", "cas", "practicalmarks", "reports", "activity", "eduscore"
    ];
    if (moreSubTabs.includes(activeTab)) {
      window.switchTab("more", false);
    } else {
      window.switchTab("dashboard", false);
    }
    return true;
  }
  return false;
};

window.addEventListener("popstate", v37 => {
  if (window.ignoreNextPopstate) {
    window.ignoreNextPopstate = false;
    return;
  }
  const v38 = document.getElementById("modal-overlay");
  if (v38 && v38.classList.contains("open")) {
    return;
  }
  const v39 = v37.state;
  if (v39 && v39.tab) {
    window.switchTab(v39.tab, false);
  } else {
    window.switchTab("dashboard", false);
  }
});
async function loadSubjects(v40 = false) {
  const v41 = "subjects";
  const v42 = Date.now();
  if (!v40 && allSubjects.length > 0 && lastFetch[v41] && v42 - lastFetch[v41] < 60000) {
    return;
  }
  try {
    const {
      data: v43,
      error: v44
    } = await v1.from("subjects").select("id, name").order("sort_order");
    if (v44) {
      throw v44;
    }
    if (v43 && v43.length > 0) {
      window.subjectsDb = v43;
      allSubjects = v43.map(v45 => v45.name);
    } else {
      allSubjects = DEFAULT_SUBJECTS;
    }
    lastFetch[v41] = v42;
  } catch (v46) {
    console.warn("Failed to load subjects, using defaults", v46);
    allSubjects = DEFAULT_SUBJECTS;
  }
}
async function loadTeachers(v47 = false) {
  const v48 = "teachers";
  const v49 = Date.now();
  if (!v47 && allTeachers.length > 0 && lastFetch[v48] && v49 - lastFetch[v48] < 60000) {
    return;
  }
  try {
    if (allTeachers.length === 0) {
      const v52 = localStorage.getItem("cache_teachers");
      if (v52) {
        allTeachers = JSON.parse(v52);
        window.renderTeachers();
      }
    }
    const v50 = await window.fetchAllPaginated((s, e) => v1.from("profiles").select("*").eq("role", "teacher").range(s, e));
    if (v50 && v50.length > 0) {
      allTeachers = v50;
      lastFetch[v48] = v49;
      localStorage.setItem("cache_teachers", JSON.stringify(allTeachers));
      window.renderTeachers();
    } else if (allTeachers.length === 0) {
      window.renderTeachers();
    }
  } catch (v53) {
    console.error("Error in loadTeachers:", v53);
  }
}
window.renderTeachers = function () {
  const v54 = document.getElementById("teachers-list");
  if (!v54) {
    return;
  }
  const v55 = document.getElementById("teacher-search")?.value.toLowerCase() || "";
  const v56 = allTeachers.filter(v57 => (v57.full_name || "").toLowerCase().includes(v55));
  if (v56.length === 0) {
    v54.innerHTML = "\n            <div class=\"empty-state\">\n                <i data-lucide=\"user-x\" style=\"width: 48px; height: 48px; margin-bottom: 1rem; color: var(--text-muted); opacity: 0.3;\"></i>\n                <p>No teachers found.</p>\n                <p style=\"font-size: 0.75rem; margin-top: 0.25rem;\">Use the <b>+ Add</b> button above to create a teacher account.</p>\n            </div>\n        ";
    return;
  }
  v54.innerHTML = v56.map(v58 => {
    let v59 = "No classes assigned";
    let isExtraTeacherOverall = false;
    try {
      if (v58.assigned_classes) {
        const v60 = typeof v58.assigned_classes === "string" ? JSON.parse(v58.assigned_classes) : v58.assigned_classes;
        if (Array.isArray(v60)) {
          v59 = v60.join(", ");
        } else if (v60 && v60.assignments) {
          v59 = v60.assignments.map(v61 => {
            const v62 = v61.isHomeroom ? " (Homeroom)" : "";
            const v63 = v61.subjects && v61.subjects.length > 0 ? " [" + v61.subjects.join(", ") + "]" : "";
            let vEC = "";
            let ecSubs = [];
            if (Array.isArray(v61.extraClassSubjects) && v61.extraClassSubjects.length > 0) {
              ecSubs = v61.extraClassSubjects;
            } else if (Array.isArray(v61.extraClasses) && v61.extraClasses.length > 0) {
              ecSubs = v61.extraClasses.map(e => e.subject || e);
            } else if (v61.extraClass && v61.extraClass.isExtraClassTeacher) {
              ecSubs = [v61.extraClass.subject || "Assigned"];
            }
            if (ecSubs.length > 0 || v61.isExtraClassTeacher) {
              isExtraTeacherOverall = true;
              vEC = " • ⚡ Extra: " + (ecSubs.length > 0 ? ecSubs.join(", ") : "Assigned");
            }
            return "" + v61.className + v62 + v63 + vEC;
          }).join(" | ");
        }
      }
    } catch (v64) {
      console.warn("Class parse error", v64);
      v59 = String(v58.assigned_classes);
    }
    if (!isExtraTeacherOverall && (allExtraClassAssignments || []).some(a => a.teacher_id === v58.id)) {
      isExtraTeacherOverall = true;
    }
    return "\n            <div class=\"card\" style=\"display: block; position: relative; padding-right: 3rem; cursor: pointer;\" onclick=\"window.openEditTeacherForm('" + v58.id + "')\">\n                <div style=\"display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap; margin-bottom: 0.35rem;\">\n                    <h3 style=\"margin:0; color: var(--primary);\">" + escapeHtml(v58.full_name || "Teacher") + "</h3>\n                    " + (isExtraTeacherOverall ? "<span class=\"badge\" style=\"background:#fef3c7; color:#b45309; font-size:0.7rem; font-weight:700; padding:2px 7px; border-radius:6px;\">⚡ Extra Class Teacher</span>" : "") + "\n                </div>\n                " + (v58.mobile ? "<div style=\"font-size:0.78rem;color:var(--text-muted);margin-bottom:0.25rem;display:flex;align-items:center;gap:0.3rem;\"><i data-lucide=\"phone\" style=\"width:12px;height:12px;\"></i>" + escapeHtml(v58.mobile) + "</div>" : "") + "\n                " + (v58.description ? "<div style=\"font-size:0.78rem;color:var(--text-muted);margin-bottom:0.4rem;font-style:italic;\">" + escapeHtml(v58.description) + "</div>" : "") + "\n                <div style=\"font-size: 0.8rem; color: var(--text-main); line-height: 1.5; padding-top:0.35rem; border-top:1px solid var(--border); margin-top:0.35rem;\">\n                    <span style=\"font-size:0.7rem;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.04em;\">Classes: </span>\n                    " + escapeHtml(v59) + "\n                </div>\n                <button class=\"btn btn-icon\" onclick=\"event.stopPropagation(); window.deleteTeacher('" + v58.id + "')\" \n                    style=\"position: absolute; top: 1rem; right: 1rem; color: var(--error); background: var(--error-light); width: 32px; height: 32px; padding: 0;\">\n                    <i data-lucide=\"trash-2\" style=\"width: 16px; height: 16px;\"></i>\n                </button>\n            </div>\n        ";
  }).join("");
  lucide.createIcons();
};

window.switchTeacherSubTab = function(subTab) {
  const rosterView = document.getElementById("subview-teacher-roster");
  const routineView = document.getElementById("subview-teacher-ec-routine");
  const testsView = document.getElementById("subview-teacher-tests");
  const rosterBtn = document.getElementById("btn-subtab-teachers");
  const routineBtn = document.getElementById("btn-subtab-ec-routine");
  const testsBtn = document.getElementById("btn-subtab-weekend-tests");

  if (rosterView) rosterView.style.display = subTab === 'roster' ? 'block' : 'none';
  if (routineView) routineView.style.display = subTab === 'routine' ? 'block' : 'none';
  if (testsView) testsView.style.display = subTab === 'tests' ? 'block' : 'none';

  if (rosterBtn) rosterBtn.className = subTab === 'roster' ? "btn btn-sm btn-primary" : "btn btn-sm btn-secondary";
  if (routineBtn) routineBtn.className = subTab === 'routine' ? "btn btn-sm btn-primary" : "btn btn-sm btn-secondary";
  if (testsBtn) testsBtn.className = subTab === 'tests' ? "btn btn-sm btn-primary" : "btn btn-sm btn-secondary";

  if (subTab === 'routine' && window.loadAndRenderExtraClassRoutine) {
    const clsSelect = document.getElementById("admin-ec-routine-class");
    const selectedClass = clsSelect?.value || (CLASS_OPTIONS ? CLASS_OPTIONS[0] : "Grade 10");
    window.loadAndRenderExtraClassRoutine(selectedClass);
  } else if (subTab === 'tests' && window.renderAdminExtraTestsList) {
    window.renderAdminExtraTestsList();
  }
  if (window.lucide) window.lucide.createIcons();
};

window.toggleTeacherClassRow = function(el, classKey) {
  const subSel = document.getElementById("subject-selection-" + classKey);
  const ecBox = document.getElementById("ec-subject-selection-" + classKey);
  const ecCheck = document.querySelector(".extraclass-check[data-class=\"" + (el.dataset.class) + "\"]");
  if (subSel) subSel.style.display = el.checked ? "block" : "none";
  if (ecBox) ecBox.style.display = (el.checked && ecCheck?.checked) ? "block" : "none";
  if (window.lucide) window.lucide.createIcons();
};

window.toggleTeacherExtraSubjectsRow = function(el, classKey) {
  const ecBox = document.getElementById("ec-subject-selection-" + classKey);
  const classCheck = document.querySelector(".class-check[data-class=\"" + (el.dataset.class) + "\"]");
  if (el.checked && classCheck && !classCheck.checked) {
    classCheck.checked = true;
    const subSel = document.getElementById("subject-selection-" + classKey);
    if (subSel) subSel.style.display = "block";
  }
  if (ecBox) ecBox.style.display = (el.checked && (!classCheck || classCheck.checked)) ? "block" : "none";
  if (window.lucide) window.lucide.createIcons();
};

window.toggleTeacherExtraClassDrawer = function(el, classKey) {
  const ecDrawer = document.getElementById("ec-drawer-" + classKey);
  const classCheck = document.querySelector(".class-check[data-class=\"" + (el.dataset.class) + "\"]");
  if (el.checked && classCheck && !classCheck.checked) {
    classCheck.checked = true;
    const subSel = document.getElementById("subject-selection-" + classKey);
    if (subSel) subSel.style.display = "block";
  }
  if (ecDrawer) ecDrawer.style.display = el.checked ? "block" : "none";
  if (window.lucide) window.lucide.createIcons();
};

window.toggleCohortPicker = function(selectEl, classKey) {
  const picker = document.getElementById("ec-specific-" + classKey);
  if (picker) {
    picker.style.display = selectEl.value === "specific" ? "block" : "none";
  }
};

window.addExtraClassSlot = function(classKey, className) {
  const container = document.getElementById("ec-slots-container-" + classKey);
  if (!container) return;
  const currentCount = container.querySelectorAll(".ec-slot-card").length;
  const classStudents = (allStudents || []).filter(s => s.class === className);
  const div = document.createElement("div");
  div.className = "ec-slot-card";
  div.dataset.class = className;
  div.style.cssText = "background:white; border:1px solid #fde68a; border-radius:8px; padding:0.65rem; margin-bottom:0.5rem; position:relative;";
  div.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.35rem;">
      <span style="font-size:0.7rem; font-weight:800; color:#b45309; text-transform:uppercase;">
        ⚡ Extra Class Slot #${currentCount + 1}
      </span>
      <button type="button" class="btn btn-icon btn-sm" onclick="window.removeExtraClassSlot(this)" title="Remove this Extra Class" style="width:22px; height:22px; padding:0; color:#ef4444; background:#fee2e2; border-radius:4px;">
        <i data-lucide="x" style="width:13px; height:13px;"></i>
      </button>
    </div>

    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; margin-bottom: 0.4rem;">
      <div>
        <label style="font-size: 0.72rem; font-weight: 700; color: #78350f; display: block; margin-bottom: 0.2rem;">Extra Class Subject</label>
        <input type="text" list="subject-datalist-${classKey}" class="ec-subject-input form-input" value="Optional Mathematics" placeholder="Pick or type subject..." style="font-size: 0.8rem; padding: 0.35rem 0.5rem; height: auto;" required>
      </div>
      <div>
        <label style="font-size: 0.72rem; font-weight: 700; color: #78350f; display: block; margin-bottom: 0.2rem;">Student Cohort</label>
        <select class="ec-cohort-select form-input" style="font-size: 0.8rem; padding: 0.35rem 0.5rem; height: auto;" onchange="this.closest('.ec-slot-card').querySelector('.ec-specific-students').style.display = (this.value === 'specific' ? 'block' : 'none')">
          <option value="all">Entire Class</option>
          <option value="specific">Specific Selected Students</option>
        </select>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; margin-bottom: 0.4rem;">
      <div>
        <label style="font-size: 0.72rem; font-weight: 700; color: #78350f; display: block; margin-bottom: 0.2rem;">Start Time (Class Arrival)</label>
        <input type="text" class="ec-start-time form-input" value="06:30 AM" placeholder="06:30 AM" style="font-size: 0.8rem; padding: 0.35rem 0.5rem; height: auto;">
      </div>
      <div>
        <label style="font-size: 0.72rem; font-weight: 700; color: #78350f; display: block; margin-bottom: 0.2rem;">End Time</label>
        <input type="text" class="ec-end-time form-input" value="07:45 AM" placeholder="07:45 AM" style="font-size: 0.8rem; padding: 0.35rem 0.5rem; height: auto;">
      </div>
    </div>

    <div class="ec-specific-students" style="display: none; margin-top: 0.4rem; border-top: 1px dashed #fde68a; padding-top: 0.4rem;">
      <label style="font-size: 0.72rem; font-weight: 700; color: #78350f; display: block; margin-bottom: 0.25rem;">Select Cohort Students:</label>
      <div style="max-height: 100px; overflow-y: auto; background: white; border: 1px solid #fde68a; border-radius: 6px; padding: 0.35rem;">
        ${classStudents.map(st => `
          <label style="display: flex; align-items: center; gap: 0.4rem; font-size: 0.75rem; margin-bottom: 0.2rem; cursor: pointer;">
            <input type="checkbox" class="ec-student-check" data-student-id="${st.id}">
            <span>${escapeHtml(st.full_name || st.name)} (Roll: ${st.roll_no || '—'})</span>
          </label>
        `).join("") || '<span style="font-size:0.72rem; color:#94a3b8;">No students in this class yet</span>'}
      </div>
    </div>
  `;
  container.appendChild(div);
  if (window.lucide) window.lucide.createIcons();
};

window.removeExtraClassSlot = function(btn) {
  const card = btn.closest(".ec-slot-card");
  if (card) {
    const container = card.parentElement;
    card.remove();
    if (container) {
      container.querySelectorAll(".ec-slot-card").forEach((c, idx) => {
        const titleSpan = c.querySelector("span");
        if (titleSpan) titleSpan.textContent = `⚡ Extra Class Slot #${idx + 1}`;
      });
    }
  }
};

window.openEditTeacherForm = function (v65) {
  const v66 = allTeachers.find(v72 => v72.id === v65);
  if (!v66) {
    return;
  }
  let v67 = [];
  try {
    const v73 = typeof v66.assigned_classes === "string" ? JSON.parse(v66.assigned_classes) : v66.assigned_classes;
    if (v73 && v73.assignments) {
      v67 = v73.assignments;
    }
  } catch (v74) {}
  const v68 = CLASS_OPTIONS;
  const baseSubjects = allSubjects && allSubjects.length > 0 ? allSubjects : DEFAULT_SUBJECTS;
  const v69 = [...new Set([...baseSubjects, "Hygiene"])];
  const v70 = v68.map(v75 => {
    const v76 = v67.find(v80 => v80.className === v75) || {};
    const v77 = !!v76.className;
    const v78 = !!v76.isHomeroom;
    const rawAssigned = v76.subjects || [];
    const v79 = window.expandPrePrimarySubjects ? window.expandPrePrimarySubjects(rawAssigned, v75) : rawAssigned;
    const prePrimaryPresetNames = (window.getCDCPresetGroup && window.CDC_PRESETS)
      ? (window.CDC_PRESETS[window.getCDCPresetGroup(v75)] || []).map(p => p.name)
      : [];
    const isPrePrimaryCls = ['PG', 'Nursery', 'LKG', 'UKG'].includes(v75);
    const classSubjectsList = isPrePrimaryCls && prePrimaryPresetNames.length > 0
      ? [...new Set([...prePrimaryPresetNames, ...v79])]
      : [...new Set([...v69, ...v79])];
    const classKey = v75.replace(/\s+/g, '_');
    const classStudents = (allStudents || []).filter(s => s.class === v75);

    // Find all existing extra class subjects for this teacher in this class
    let existingEcSubjects = [];
    if (Array.isArray(v76.extraClassSubjects)) {
      existingEcSubjects = v76.extraClassSubjects;
    } else if (Array.isArray(v76.extraClasses)) {
      existingEcSubjects = v76.extraClasses.map(s => s.subject);
    } else if (v76.extraClass && v76.extraClass.subject) {
      existingEcSubjects = [v76.extraClass.subject];
    } else if (allExtraClassAssignments) {
      existingEcSubjects = allExtraClassAssignments.filter(a => a.teacher_id === v65 && a.class === v75).map(a => a.subject);
    }
    const isExtraTeacher = existingEcSubjects.length > 0 || !!v76.isExtraClassTeacher;

    const allExtraSubjectsList = [...new Set([
      "Optional Mathematics",
      "Science & Technology",
      "Optional Accountancy",
      "Computer Science",
      "Economics",
      "Compulsory Mathematics",
      "English",
      "Nepali",
      ...classSubjectsList
    ])];

    return `
            <div class="class-assignment-row" style="padding: 1rem; border-bottom: 1px solid #edf2f7; background: #fff;">
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.5rem; flex-wrap: wrap; gap: 0.5rem;">
                    <label style="font-weight: 700; display: flex; align-items: center; gap: 0.5rem; cursor: pointer;">
                        <input type="checkbox" class="class-check" data-class="${v75}" onchange="window.toggleTeacherClassRow(this, '${classKey}')" ${v77 ? "checked" : ""}>
                        ${v75}
                    </label>
                    <div style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap;">
                        <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.3rem; color: var(--primary); font-weight: 600; cursor: pointer;">
                            <input type="checkbox" class="homeroom-check" data-class="${v75}" ${v78 ? "checked" : ""}> Homeroom?
                        </label>
                        <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.3rem; color: #b45309; font-weight: 700; cursor: pointer; background: #fffbeb; padding: 2px 8px; border-radius: 6px; border: 1px solid #fde68a;">
                            <input type="checkbox" class="extraclass-check" data-class="${v75}" onchange="window.toggleTeacherExtraSubjectsRow(this, '${classKey}')" ${isExtraTeacher ? "checked" : ""}> ⚡ Extra Class Teacher?
                        </label>
                    </div>
                </div>
                
                <!-- Daytime Regular Subjects -->
                <div class="subject-selection" id="subject-selection-${classKey}" style="display: ${v77 ? 'block' : 'none'}; padding: 0.65rem 0.75rem; margin-top: 0.5rem; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.4rem; flex-wrap: wrap; gap: 0.25rem;">
                        <span style="font-size: 0.72rem; color: #334155; font-weight: 800; text-transform: uppercase; display: flex; align-items: center; gap: 0.3rem;">
                            <i data-lucide="sun" style="width: 13px; height: 13px; color: #f59e0b;"></i> Daytime Subjects
                        </span>
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.35rem;">
                        ${classSubjectsList.map(v81 => `
                            <label style="font-size: 0.8rem; display: flex; align-items: center; gap: 0.4rem; cursor: pointer; color: #1e293b;">
                                <input type="checkbox" class="subject-check" data-class="${v75}" data-sub="${v81}" ${v79.includes(v81) ? "checked" : ""}> ${v81}
                            </label>
                        `).join("")}
                    </div>
                </div>

                <!-- Extra Class Subjects (shown at the same place when Extra Class Teacher is checked) -->
                <div class="ec-subject-selection" id="ec-subject-selection-${classKey}" style="display: ${(v77 && isExtraTeacher) ? 'block' : 'none'}; padding: 0.65rem 0.75rem; margin-top: 0.5rem; background: #fffbeb; border-radius: 8px; border: 1.5px solid #fde68a;">
                    <div style="font-size: 0.72rem; color: #92400e; font-weight: 800; text-transform: uppercase; margin-bottom: 0.4rem; display: flex; align-items: center; gap: 0.3rem;">
                        <i data-lucide="zap" style="width: 13px; height: 13px; color: #d97706;"></i> ⚡ Extra Class Subjects (${v75})
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.35rem;">
                        ${allExtraSubjectsList.map(sub => `
                            <label style="font-size: 0.8rem; display: flex; align-items: center; gap: 0.4rem; cursor: pointer; color: #78350f;">
                                <input type="checkbox" class="ec-subject-check" data-class="${v75}" data-sub="${sub}" ${existingEcSubjects.includes(sub) ? "checked" : ""}> ${sub}
                            </label>
                        `).join("")}
                    </div>
                </div>
            </div>
    `;
  }).join("");
  const v71 = "\n        <div class=\"modal-title\">Edit Teacher Profile: " + escapeHtml(v66.full_name) + "</div>\n        <form id=\"teacher-form\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">Full Name</label>\n                <input type=\"text\" name=\"full_name\" class=\"form-input\" required value=\"" + escapeHtml(v66.full_name || "") + "\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Phone Number</label>\n                <input type=\"tel\" name=\"mobile\" class=\"form-input\" value=\"" + escapeHtml(v66.mobile || "") + "\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Profile Description / Bio</label>\n                <textarea name=\"description\" class=\"form-input\" rows=\"3\">" + escapeHtml(v66.description || "") + "</textarea>\n            </div>\n\n            <details style=\"margin-bottom:1rem; border:1px solid #e2e8f0; border-radius:0.75rem; overflow:hidden;\">\n                <summary style=\"padding:0.85rem 1rem; font-weight:700; font-size:0.85rem; cursor:pointer; background:#f8fafc; color:var(--primary); display:flex; align-items:center; gap:0.5rem;\">\n                    <i data-lucide=\"key\" style=\"width:15px;height:15px;\"></i> Change Login Credentials\n                </summary>\n                <div style=\"padding:1rem; background:#fff;\">\n                    <p style=\"font-size:0.72rem;color:var(--text-muted);margin-bottom:0.75rem;\">Leave fields blank to keep unchanged. New email/password will take effect on next login.</p>\n                    <div class=\"form-group\">\n                        <label class=\"form-label\">New Email Address</label>\n                        <input type=\"email\" name=\"new_email\" class=\"form-input\" placeholder=\"Leave blank to keep current\">\n                    </div>\n                    <div class=\"form-group\">\n                        <label class=\"form-label\">New Password</label>\n                        <input type=\"password\" name=\"new_password\" class=\"form-input\" minlength=\"6\" placeholder=\"Leave blank to keep current\">\n                    </div>\n                </div>\n            </details>\n\n            <div class=\"form-group\">\n                <label class=\"form-label\">Class & Subject Assignments</label>\n                <div style=\"background: #f8fafc; border-radius: 0.5rem; border: 2px solid #e2e8f0; max-height: 380px; overflow-y: auto;\">\n                    " + v70 + "\n                </div>\n            </div>\n            <button type=\"submit\" class=\"btn btn-primary btn-block\" style=\"margin-top: 1.5rem;\">Save Changes</button>\n        </form>\n    ";
  window.openModal(v71);
  if (window.lucide) window.lucide.createIcons();
  document.getElementById("teacher-form").addEventListener("submit", async v82 => {
    v82.preventDefault();
    const submitBtn = v82.target.querySelector('button[type="submit"]');
    if (submitBtn?.disabled) return;
    const origBtnText = submitBtn ? submitBtn.textContent : "";
    const v83 = new FormData(v82.target);
    const v84 = Object.fromEntries(v83);
    const v85 = [];
    document.querySelectorAll(".class-check:checked").forEach(v86 => {
      const v87 = v86.dataset.class;
      const classKey = v87.replace(/\s+/g, '_');
      const v88 = !!document.querySelector(".homeroom-check[data-class=\"" + v87 + "\"]")?.checked;
      const v89 = Array.from(document.querySelectorAll(".subject-check[data-class=\"" + v87 + "\"]:checked")).map(v90 => v90.dataset.sub);
      const isExtra = !!document.querySelector(".extraclass-check[data-class=\"" + v87 + "\"]")?.checked;
      const ecSubs = isExtra ? Array.from(document.querySelectorAll(".ec-subject-check[data-class=\"" + v87 + "\"]:checked")).map(c => c.dataset.sub) : [];
      let extraClassesList = ecSubs.map(sub => ({
        isExtraClassTeacher: true,
        subject: sub,
        start_time: "06:30 AM",
        end_time: "07:15 AM",
        student_ids: []
      }));
      v85.push({
        className: v87,
        isHomeroom: v88,
        subjects: v89,
        isExtraClassTeacher: isExtra,
        extraClassSubjects: ecSubs,
        extraClass: extraClassesList.length > 0 ? extraClassesList[0] : null,
        extraClasses: extraClassesList
      });
    });
    if (v85.length === 0) {
      alert("Please assign at least one class to the teacher.");
      return;
    }
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Saving..."; }
    try {
      toast("Saving changes...", 3000);
      const {
        error: v91
      } = await v1.from("profiles").update({
        full_name: v84.full_name,
        mobile: v84.mobile || null,
        description: v84.description || null,
        assigned_classes: {
          assignments: v85
        }
      }).eq("id", v65);
      if (v91) {
        throw v91;
      }

      // EC-01 / ADM-OPS-08: Non-destructive diff-sync of extra_class_assignments
      // Preserves existing row IDs, start_time, end_time, and student_ids cohorts!
      try {
        const assignedClassNames = new Set(v85.map(c => c.className));
        const { data: existingEcRows } = await v1.from("extra_class_assignments").select("*").eq("teacher_id", v65);
        const existingList = Array.isArray(existingEcRows) ? existingEcRows : [];
        const keepIds = new Set();

        for (const classItem of v85) {
          const desiredSubs = (classItem.isExtraClassTeacher && Array.isArray(classItem.extraClassSubjects))
            ? classItem.extraClassSubjects.filter(Boolean)
            : [];
          for (const sub of desiredSubs) {
            const match = existingList.find(r => r.class === classItem.className && String(r.subject || "").toLowerCase().trim() === String(sub).toLowerCase().trim());
            if (match) {
              keepIds.add(match.id);
              if (match.is_active === false) {
                await v1.from("extra_class_assignments").update({ is_active: true }).eq("id", match.id);
                match.is_active = true;
              }
            } else {
              const payload = {
                teacher_id: v65,
                class: classItem.className,
                subject: sub,
                start_time: "06:30 AM",
                end_time: "07:15 AM",
                student_ids: [],
                is_active: true
              };
              const { data: newAss, error: insErr } = await v1.from("extra_class_assignments").insert(payload).select().single();
              if (insErr) throw insErr;
              if (newAss) {
                keepIds.add(newAss.id);
                allExtraClassAssignments.unshift(newAss);
              }
            }
          }
        }
        // Only deactivate/remove assignments that were explicitly unchecked
        const removed = existingList.filter(a => !keepIds.has(a.id) || !assignedClassNames.has(a.class));
        for (const rem of removed) {
          await v1.from("extra_class_assignments").update({ is_active: false }).eq("id", rem.id);
          allExtraClassAssignments = (allExtraClassAssignments || []).map(a => a.id === rem.id ? { ...a, is_active: false } : a);
        }
        localStorage.setItem("cache_extra_class_assignments", JSON.stringify(allExtraClassAssignments));
      } catch (ecSyncErr) {
        console.warn("Extra class relational sync error:", ecSyncErr);
      }

      const v92 = v84.new_email?.trim();
      const v93 = v84.new_password?.trim();
      if (v92 || v93) {
        toast("Updating login credentials...", 3000);
        await callEdgeFn({
          action: "update-credentials",
          userId: v65,
          ...(v92 ? {
            email: v92
          } : {}),
          ...(v93 ? {
            password: v93
          } : {})
        });
        if (v92) {
          const v95 = allTeachers.findIndex(v96 => v96.id === v65);
          if (v95 !== -1) {
            allTeachers[v95].email = v92;
          }
        }
      }
      const v94 = allTeachers.findIndex(v97 => v97.id === v65);
      if (v94 !== -1) {
        allTeachers[v94].full_name = v84.full_name;
        allTeachers[v94].mobile = v84.mobile || null;
        allTeachers[v94].description = v84.description || null;
        allTeachers[v94].assigned_classes = {
          assignments: v85
        };
      }
      toast("Teacher profile saved successfully!");
      window.closeModal();
      window.renderTeachers();
    } catch (v98) {
      console.error("Error updating teacher:", v98);
      toast("Error: " + v98.message);
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origBtnText || "Save Changes"; }
    }
  });
};
window.deleteTeacher = async function (v99) {
  if (!confirm("Are you sure you want to delete this teacher?")) {
    return;
  }
  try {
    const {
      error: v100
    } = await v1.from("profiles").delete().eq("id", v99);
    if (v100) {
      throw v100;
    }
    toast("Teacher deleted successfully!");
    await loadTeachers();
  } catch (v101) {
    console.error("Error deleting teacher:", v101);
    toast("Error deleting teacher");
  }
};
window.openManageSubjects = function () {
  openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">Manage Subjects</p>\n        <div style=\"display:flex;gap:0.5rem;margin-bottom:1rem\">\n            <input type=\"text\" id=\"new-sub-name\" class=\"form-input\" placeholder=\"New subject name\">\n            <button class=\"btn btn-primary\" onclick=\"addSubject()\">Add</button>\n        </div>\n        <div class=\"att-card\" id=\"subj-list\" style=\"max-height:50vh;overflow-y:auto;padding-right:0.5rem\">\n            " + window.renderSubjectsList() + "\n        </div>\n        <button class=\"btn btn-block\" onclick=\"closeModal()\">Done</button>\n    ");
  lucide.createIcons();
};
window.renderSubjectsList = function () {
  return allSubjects.map((v102, v103) => "\n        <div class=\"att-row\" style=\"padding:0.5rem;margin-bottom:0.5rem; display:flex; justify-content:space-between; align-items:center;\">\n            <div style=\"font-weight:600\">" + escapeHtml(v102) + "</div>\n            <button class=\"btn btn-icon\" onclick=\"deleteSubject(" + v103 + ")\" style=\"color:var(--error); padding:4px;\"><i data-lucide=\"trash-2\" style=\"width:16px;height:16px\"></i></button>\n        </div>").join("");
};
window.addSubject = async function () {
  const v104 = document.getElementById("new-sub-name").value.trim();
  if (!v104) {
    return;
  }
  if (allSubjects.includes(v104)) {
    toast("Subject already exists");
    return;
  }
  try {
    const {
      error: v105
    } = await v1.from("subjects").insert({
      name: v104,
      sort_order: allSubjects.length + 1
    });
    if (v105) {
      toast(v105.message);
      return;
    }
    allSubjects.push(v104);
    document.getElementById("subj-list").innerHTML = window.renderSubjectsList();
    lucide.createIcons();
    document.getElementById("new-sub-name").value = "";
    toast("Subject added");
  } catch (v106) {
    console.error("addSubject error", v106);
    toast("Failed to add subject");
  }
};
window.deleteSubject = async function (v107) {
  if (!confirm("Delete this subject?")) {
    return;
  }
  const v108 = allSubjects[v107];
  try {
    const {
      error: v109
    } = await v1.from("subjects").delete().eq("name", v108);
    if (v109) {
      toast(v109.message);
      return;
    }
    allSubjects.splice(v107, 1);
    document.getElementById("subj-list").innerHTML = window.renderSubjectsList();
    lucide.createIcons();
    toast("Subject deleted");
  } catch (v110) {
    console.error("deleteSubject error", v110);
    toast("Failed to delete subject");
  }
};
async function loadStudents(v111 = false) {
  const v112 = "students";
  const v113 = Date.now();
  if (!v111 && allStudents.length > 0 && lastFetch[v112] && v113 - lastFetch[v112] < 60000) {
    return;
  }
  try {
    if (allStudents.length === 0) {
      const v116 = localStorage.getItem("cache_students");
      if (v116) {
        allStudents = sortStudentsList(JSON.parse(v116));
        window.allStudents = allStudents;
        renderStudents();
      }
    }
    const v114 = await window.fetchAllPaginated((s, e) => v1.from("students").select("id, name, roll, class, dob, parents, mobile").order("class").order("roll", {
      ascending: true,
      nullsFirst: false
    }).range(s, e));
    const v115 = null;
    allStudents = sortStudentsList(v114 || []);
    window.allStudents = allStudents;
    lastFetch[v112] = v113;
    localStorage.setItem("cache_students", JSON.stringify(allStudents));
    renderStudents();
    if (window.renderParents) {
      window.renderParents();
    }
    if (typeof window.updateClassFilters === "function") {
      window.updateClassFilters();
    }
  } catch (v117) {
    console.error("Error loading students:", v117);
  }
}
window.exportStudents = async function () {
  try {
    toast("Preparing student export...", 2000);
    const {
      data: v118,
      error: v119
    } = await v1.from("students").select("name, roll, dob, parents, mobile, class").order("class").order("roll");
    if (v119) {
      throw v119;
    }
    if (!v118 || v118.length === 0) {
      toast("No students to export");
      return;
    }
    const v120 = v118.map(v125 => ({
      Name: v125.name,
      "Roll No": v125.roll,
      DOB: v125.dob,
      "Parent Name": v125.parents,
      Phone: v125.mobile,
      Class: v125.class
    }));
    const v121 = XLSX.utils.json_to_sheet(v120);
    const v122 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(v122, v121, "Students");
    const v123 = getLocalToday();
    const v124 = "Holy_Garden_Students_" + v123 + ".xlsx";
    await window.saveExcel(v122, v124);
    toast("Exported: " + v124);
  } catch (v126) {
    console.error("Export failed", v126);
    toast("Export failed: " + v126.message);
  }
};
window.handleStudentImport = async function (v127) {
  const v128 = v127.target.files[0];
  if (!v128) {
    return;
  }
  try {
    toast("Reading Excel file...", 3000);
    const v129 = await v128.arrayBuffer();
    const v130 = XLSX.read(v129);
    const v131 = v130.SheetNames.find(s =>
      s.toLowerCase().trim() === "all class" ||
      s.toLowerCase().trim() === "students" ||
      s.toLowerCase().trim() === "all students"
    ) || v130.SheetNames[0];
    if (!v131) {
      throw new Error("No readable sheet found in Excel file.");
    }
    const v132 = v130.Sheets[v131];
    const v133 = XLSX.utils.sheet_to_json(v132);
    if (!v133.length) {
      throw new Error("Excel sheet is empty");
    }
    const v134 = v140 => {
      let v141 = String(v140 || "").trim();
      if (/^\d+$/.test(v141)) {
        v141 = "Grade " + v141;
      } else if (/^(class|grade)\s*(\d+)$/i.test(v141)) {
        v141 = "Grade " + v141.match(/\d+/)[0];
      }
      const v142 = CLASS_OPTIONS.find(v143 => v143.toLowerCase() === v141.toLowerCase());
      return v142 || v141;
    };
    const v135 = v133.map(v144 => {
      const rawDob = String(v144.DOB || "").trim();
      return {
        id: generateUUID(),
        name: String(v144.Name || "").trim(),
        roll: String(v144["Roll No"] || "").trim(),
        dob: rawDob || null,
        parents: String(v144["Parent Name"] || "").trim(),
        mobile: String(v144.Phone || "").trim(),
        class: v134(v144.Class)
      };
    }).filter(v145 => v145.name && v145.name !== "");
    if (v135.length === 0) {
      throw new Error("No valid students found (Name column missing or empty)");
    }
    const v136 = [];
    const v137 = [];
    const v138 = [];
    v135.forEach(v146 => {
      // Match strictly on Name + Class (+ Roll when present) so same-name students in different classes are NEVER overwritten
      const v147 = allStudents.find(v148 =>
        String(v148.name || "").toLowerCase().trim() === v146.name.toLowerCase() &&
        String(v148.class || "").toLowerCase().trim() === String(v146.class || "").toLowerCase().trim() &&
        (!v146.roll || !v148.roll || String(v148.roll).trim() === v146.roll)
      );
      if (v147) {
        const unchanged =
          String(v147.class || "").trim() === v146.class &&
          String(v147.roll || "").trim() === v146.roll &&
          String(v147.parents || "").trim() === v146.parents &&
          String(v147.mobile || "").trim() === v146.mobile &&
          (v147.dob || null) === (v146.dob || null);
        if (unchanged) {
          v138.push(v146);
        } else {
          v146.id = v147.id;
          v137.push(v146);
        }
      } else {
        v136.push(v146);
      }
    });
    const v139 = "\n            <div class=\"modal-title\">Confirm Import</div>\n            <div style=\"margin-bottom: 1rem;\">\n                <p>Found <strong>" + v135.length + "</strong> students in Excel.</p>\n                <ul style=\"font-size: 0.85rem; margin-top: 0.5rem; color: var(--text-main);\">\n                    <li>New (Insert): <span style=\"color: var(--primary); font-weight: 700;\">" + v136.length + "</span></li>\n                    <li>Existing (Update): <span style=\"color: #f59e0b; font-weight: 700;\">" + v137.length + "</span></li>\n                    <li>Duplicates (Skip): <span style=\"color: var(--error); font-weight: 700;\">" + v138.length + "</span></li>\n                </ul>\n                <p style=\"font-size: 0.75rem; color: var(--text-muted); margin-top: 0.5rem;\">\n                    * Updates are based on matching Names. Exact matches (Name+Class+Roll) are skipped.\n                </p>\n            </div>\n            <div style=\"display: flex; gap: 0.5rem;\">\n                <button id=\"confirm-import-btn\" class=\"btn btn-primary\" style=\"flex: 1;\">Start Import</button>\n                <button class=\"btn btn-ghost\" onclick=\"window.closeModal()\" style=\"flex: 1;\">Cancel</button>\n            </div>\n        ";
    openModal(v139);
    document.getElementById("confirm-import-btn").onclick = async () => {
      const v150 = [...v136, ...v137];
      if (v150.length === 0) {
        toast("Nothing to import (all duplicates)");
        closeModal();
        return;
      }
      try {
        toast("Importing students...", 10000);
        const {
          error: v151
        } = await v1.from("students").upsert(v150);
        if (v151) {
          throw v151;
        }
        toast("Success: " + v136.length + " New, " + v137.length + " Updated, " + v138.length + " Skipped");
        closeModal();
        await loadStudents();
        window.updateClassFilters();
      } catch (v152) {
        console.error("Import process error:", v152);
        toast("Import failed: " + v152.message);
      }
    };
  } catch (v153) {
    console.error("Import failed", v153);
    alert("Import Error: " + v153.message);
  } finally {
    v127.target.value = "";
  }
};
let studentFilterTimeout = null;
window.applyStudentFilters = function () {
  if (studentFilterTimeout) {
    clearTimeout(studentFilterTimeout);
  }
  studentFilterTimeout = setTimeout(() => {
    renderStudents();
  }, 300);
};
function renderStudents() {
  const v154 = document.getElementById("student-search")?.value.toLowerCase() || "";
  const v155 = document.getElementById("student-class-filter")?.value || "";
  let v156 = allStudents;
  if (v154) {
    v156 = v156.filter(v159 => (v159.name || "").toLowerCase().includes(v154));
  }
  if (v155) {
    v156 = v156.filter(v160 => v160.class === v155);
  }
  const v157 = document.getElementById("students-list");
  if (!v157) {
    return;
  }
  if (v156.length === 0) {
    v157.innerHTML = "<div class=\"empty-state\" style=\"grid-column:1/-1;\"><i data-lucide=\"user-x\" style=\"width:48px;height:48px;color:var(--text-muted);opacity:0.3\"></i><p>No students found</p></div>";
    lucide.createIcons();
    return;
  }
  const v158 = v156.length > 200 ? v156.slice(0, 200) : v156;
  v157.innerHTML = v158.map(v161 => "\n        <div class=\"student-row\" onclick=\"window.editStudent('" + v161.id + "')\">\n            <div class=\"avatar\">" + escapeHtml((v161.name || "?").charAt(0)) + "</div>\n            <div class=\"student-info\">\n                <h3>" + escapeHtml(v161.name || "Unknown") + "</h3>\n                <p>Roll: " + escapeHtml(v161.roll || "—") + " &bull; " + escapeHtml(v161.class || "No Class") + "</p>\n            </div>\n            <div style=\"display: flex; gap: 0.5rem;\" onclick=\"event.stopPropagation()\">\n                <button class=\"btn btn-icon\" onclick=\"window.editStudent('" + v161.id + "')\" title=\"Edit\">\n                    <i data-lucide=\"edit-2\" style=\"width: 16px; height: 16px;\"></i>\n                </button>\n                <button class=\"btn btn-icon\" onclick=\"window.deleteStudent('" + v161.id + "')\" title=\"Delete\" style=\"color: var(--error);\">\n                    <i data-lucide=\"trash-2\" style=\"width: 16px; height: 16px;\"></i>\n                </button>\n            </div>\n        </div>\n    ").join("") + (v156.length > 200 ? "<div style=\"grid-column:1/-1; text-align: center; padding: 1rem; color: var(--text-muted); font-size: 0.8rem;\">Showing 200 of " + v156.length + " students. Use search to find more.</div>" : "");
  lucide.createIcons();
}
window.openAddStudentForm = function () {
  const casCollapsible = window.getCasDetailsCollapsible("");
  const v162 = "\n        <div class=\"modal-title\">Add Student</div>\n        <form id=\"add-student-form\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">Name</label>\n                <input type=\"text\" name=\"name\" class=\"form-input\" required>\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Roll</label>\n                <input type=\"text\" name=\"roll\" class=\"form-input\" required>\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Class</label>\n                <select name=\"class\" class=\"form-input\">\n                    " + CLASS_OPTIONS.map(v163 => "<option value=\"" + v163 + "\">" + v163 + "</option>").join("") + "\n                </select>\n            </div>\n            <div class=\"form-group\"><label class=\"form-label\">Date of Birth</label><input type=\"text\" name=\"dob\" class=\"form-input nepali-date-picker\" placeholder=\"YYYY-MM-DD\"></div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Parents</label>\n                <input type=\"text\" id=\"fp\" name=\"parents\" class=\"form-input\" oninput=\"window.syncParentsFromMain(this.value)\" placeholder=\"Father & Mother name\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Mobile</label>\n                <input type=\"tel\" name=\"mobile\" class=\"form-input\">\n            </div>\n            " + casCollapsible + "\n            <div style=\"display: flex; gap: 0.5rem; margin-top: 1.5rem;\">\n                <button type=\"submit\" class=\"btn btn-primary\" style=\"flex: 1;\">Create</button>\n                <button type=\"button\" class=\"btn btn-secondary\" style=\"flex: 1;\" onclick=\"closeModal()\">Cancel</button>\n            </div>\n        </form>\n    ";
  openModal(v162);
  if (window.initNepaliDatePicker) {
    window.initNepaliDatePicker(".nepali-date-picker");
  }
  document.getElementById("add-student-form").onsubmit = async v164 => {
    v164.preventDefault();
    const v165 = new FormData(v164.target);
    let v166 = v165.get("roll");
    if (v166 && isNaN(parseInt(v166))) {
      toast("Roll must be a number");
      return;
    }
    const v167 = generateUUID();
    const v168 = {
      id: v167,
      name: v165.get("name"),
      roll: v166 ? parseInt(v166) : null,
      class: v165.get("class"),
      dob: v165.get("dob") || null,
      parents: window.serializeCasDetails(v165.get("parents") || null),
      mobile: v165.get("mobile") || null
    };
    v164.target.querySelector("button[type=\"submit\"]").disabled = true;
    v164.target.querySelector("button[type=\"submit\"]").innerHTML = "<div class=\"spinner\" style=\"width:14px;height:14px\"></div> Creating...";
    try {
      const {
        error: v169
      } = await v1.from("students").insert(v168);
      if (v169) {
        throw v169;
      }
      allStudents.push(v168);
      allStudents = sortStudentsList(allStudents);
      window.allStudents = allStudents;
      if (!allClasses.has(v168.class)) {
        allClasses.add(v168.class);
        if (typeof window.updateClassFilters === "function") {
          window.updateClassFilters();
        }
      }
      toast("Student added successfully");
      renderStudents();
      closeModal();
    } catch (v170) {
      console.error("Error adding student:", v170);
      toast(v170.message || "Failed to add student");
    }
  };
};
window.editStudent = function (v171) {
  const v172 = allStudents.find(v174 => v174.id === v171);
  if (!v172) {
    return;
  }
  const formattedParents = window.formatParentsName(v172.parents, "");
  const casCollapsible = window.getCasDetailsCollapsible(v172.parents);
  const v173 = "\n        <div class=\"modal-title\">Edit Student</div>\n        <form id=\"edit-student-form\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">Name</label>\n                <input type=\"text\" name=\"name\" class=\"form-input\" value=\"" + escapeHtml(v172.name) + "\" required>\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Roll</label>\n                <input type=\"text\" name=\"roll\" class=\"form-input\" value=\"" + (v172.roll !== null && v172.roll !== undefined ? v172.roll : "") + "\" required>\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Class</label>\n<select name=\"class\" class=\"form-input\">\n    " + CLASS_OPTIONS.map(v175 => "<option value=\"" + v175 + "\" " + (v172.class === v175 ? "selected" : "") + ">" + v175 + "</option>").join("") + "\n</select>            </div>\n            <div class=\"form-group\"><label class=\"form-label\">Date of Birth</label><input type=\"text\" name=\"dob\" class=\"form-input nepali-date-picker\" value=\"" + escapeHtml(v172.dob || "") + "\" placeholder=\"YYYY-MM-DD\"></div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Parents</label>\n                <input type=\"text\" id=\"fp\" name=\"parents\" class=\"form-input\" value=\"" + escapeHtml(formattedParents || "") + "\" oninput=\"window.syncParentsFromMain(this.value)\" placeholder=\"Father & Mother name\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Mobile</label>\n                <input type=\"tel\" name=\"mobile\" class=\"form-input\" value=\"" + escapeHtml(v172.mobile || "") + "\">\n            </div>\n            " + casCollapsible + "\n            <div style=\"display: flex; gap: 0.5rem; margin-top: 1.5rem;\">\n                <button type=\"submit\" class=\"btn btn-primary\" style=\"flex: 1;\">Save Changes</button>\n                <button type=\"button\" class=\"btn btn-ghost\" onclick=\"window.closeModal()\" style=\"flex: 1;\">Cancel</button>\n            </div>\n        </form>\n    ";
  window.openModal(v173);
  if (window.initNepaliDatePicker) {
    window.initNepaliDatePicker(".nepali-date-picker");
  }
  document.getElementById("edit-student-form").addEventListener("submit", async v176 => {
    v176.preventDefault();
    const v177 = new FormData(v176.target);
    let v178 = v177.get("roll");
    if (v178 && isNaN(parseInt(v178))) {
      toast("Roll must be a number");
      return;
    }
    const v179 = {
      name: v177.get("name"),
      roll: v178 ? parseInt(v178) : null,
      class: v177.get("class"),
      dob: v177.get("dob") || null,
      parents: window.serializeCasDetails(v177.get("parents") || null),
      mobile: v177.get("mobile") || null
    };
    const v180 = v176.target.querySelector("button[type=\"submit\"]");
    v180.disabled = true;
    const v181 = v180.innerHTML;
    v180.innerHTML = "<div class=\"spinner\" style=\"width:14px;height:14px;display:inline-block\"></div> Saving...";
    try {
      const {
        error: v182
      } = await v1.from("students").update(v179).eq("id", v171);
      if (v182) {
        throw v182;
      }
      window.closeModal();
      toast("Student updated successfully!");
      await loadStudents();
    } catch (v183) {
      console.error("Error updating student:", v183);
      toast("Error updating: " + (v183.message || JSON.stringify(v183)));
    } finally {
      v180.disabled = false;
      v180.innerHTML = v181;
    }
  });
};
window.deleteStudent = async function (v184) {
  if (!confirm("Are you sure you want to delete this student?")) {
    return;
  }
  try {
    // Guard: transactions are immutable (no_delete trigger) — abort BEFORE deleting any academic/fee records!
    const { data: txRows, error: txCheckErr } = await v1
      .from("transactions")
      .select("id")
      .eq("student_id", v184)
      .limit(1);
    if (txCheckErr) {
      throw txCheckErr;
    }
    if (txRows && txRows.length > 0) {
      toast("Cannot hard-delete a student with financial transaction history. Archive or void records first.");
      return;
    }

    toast("Deleting related records...");
    const childTables = [
      "attendance",
      "marks",
      "student_practical_marks",
      "cas_student_portfolio_log",
      "cas_weekly_logs",
      "hw_status",
      "ai_reports",
      "leave_applications",
      "fees"
    ];
    for (const tbl of childTables) {
      const { error: childErr } = await v1.from(tbl).delete().eq("student_id", v184);
      if (childErr) {
        throw new Error(`Failed to clear ${tbl}: ${childErr.message || JSON.stringify(childErr)}`);
      }
    }

    const {
      error: v185
    } = await v1.from("students").delete().eq("id", v184);
    if (v185) {
      throw v185;
    }
    toast("Student deleted successfully!");
    await loadStudents();
  } catch (v186) {
    console.error("Error deleting student:", v186);
    toast("Error deleting student: " + (v186.message || JSON.stringify(v186)));
  }
};
window.updateClassFilters = function () {
  const v189 = CLASS_OPTIONS;
  const v190 = v189.map(v194 => `<option value="${escapeHtml(v194)}">${escapeHtml(v194)}</option>`).join("");
  const v191 = [
    "student-class-filter",
    "att-class-filter",
    "marks-class",
    "report-att-class",
    "report-nepali-att-class",
    "report-hw-class",
    "parent-class-filter",
    "practicalmarks-class",
    "admin-lp-class-filter"
  ];
  v191.forEach(v195 => {
    const v196 = document.getElementById(v195);
    if (v196) {
      const v197 = v196.value;
      v196.innerHTML = "<option value=\"\">All Classes</option>" + v190;
      if (v197 && v189.includes(v197)) {
        v196.value = v197;
      } else if (v195 === "marks-class" || v195 === "practicalmarks-class") {
        v196.value = "Nursery";
      }
    }
  });
};
window.loadAttendanceData = async function (v198 = false) {
  const v199 = document.getElementById("att-date");
  if (v199 && !v199.value) {
    v199.value = getLocalToday();
  }
  const v200 = v199?.value || currentAttendanceDate;
  currentAttendanceDate = v200;
  let v201 = v200;
  if (window.NepaliFunctions) {
    v201 = window.NepaliFunctions.BS2AD(v200, "YYYY-MM-DD", "YYYY-MM-DD") || v200;
  }
  const v204 = document.getElementById("att-class-filter")?.value || "";
  const v202 = "att_" + v200 + "_" + (v204 || "ALL");
  const v203 = Date.now();
  if (!v198 && lastFetch[v202] && v203 - lastFetch[v202] < 60000 && attDataCache[v202]) {
    allAttendance = attDataCache[v202];
    renderAttendanceTable();
    return;
  }
  try {
    let v205 = v1.from("attendance").select("id, date, status, students(name, roll, class)").eq("date", v201);
    const {
      data: v206,
      error: v207
    } = await v205;
    if (v207) {
      throw v207;
    }
    let v208 = v206 || [];
    if (v204) {
      v208 = v208.filter(v209 => v209.students?.class === v204);
    }
    allAttendance = v208;
    attDataCache[v202] = v208;
    lastFetch[v202] = v203;
    renderAttendanceTable();
  } catch (v210) {
    console.error("Error loading attendance:", v210);
  }
};
function renderAttendanceTable() {
  const v211 = document.getElementById("attendance-table-wrap");
  if (!v211) {
    return;
  }
  if (allAttendance.length === 0) {
    v211.innerHTML = "<div class=\"empty-state\"><i data-lucide=\"clipboard\" style=\"width:48px;height:48px;color:var(--text-muted);opacity:0.3\"></i><p>No records for this date</p></div>";
    return;
  }
  const v212 = {};
  allAttendance.forEach(v214 => {
    const v215 = v214.students?.class || "Unknown";
    if (!v212[v215]) {
      v212[v215] = [];
    }
    v212[v215].push(v214);
  });
  let v213 = "";
  sortClassList(Object.keys(v212)).forEach(v216 => {
    v213 += "<h3 style=\"margin-top: 1rem; margin-bottom: 0.75rem; font-size: 0.95rem;\">" + escapeHtml(v216) + "</h3><div class=\"att-card\">";
    v212[v216].sort((v217, v218) => (parseInt(v217.students?.roll) || 0) - (parseInt(v218.students?.roll) || 0)).forEach(v219 => {
      const v220 = v219.status || "--";
      const v221 = v220 === "P" ? "background:#d1fae5;color:#10b981" : v220 === "A" ? "background:#fee2e2;color:#ef4444" : "background:#ffedd5;color:#f97316";
      v213 += "\n                <div class=\"att-row\">\n                    <div>\n                        <div class=\"att-name\">" + escapeHtml(v219.students?.name || "N/A") + "</div>\n                        <div class=\"att-roll\">Roll: " + (v219.students?.roll || "--") + "</div>\n                    </div>\n                    <div style=\"" + v221 + "; padding: 0.25rem 0.75rem; border-radius: 0.25rem; font-weight: 700; font-size: 0.8rem;\">" + v220 + "</div>\n                </div>";
    });
    v213 += "</div>";
  });
  v211.innerHTML = v213;
  lucide.createIcons();
}
window.loadMarksData = async function (isInitialLoad = false) {
  const classSelect = document.getElementById("marks-class");
  const termSelect = document.getElementById("marks-term");
  if (isInitialLoad && classSelect && termSelect) {
      if (!classSelect.value) classSelect.value = "Nursery";
      if (!termSelect.value) termSelect.value = "First Mid Term";
  }
  const v222 = classSelect?.value;
  const v223 = termSelect?.value;
  const v232 = v223 && String(v223).toLowerCase().includes("mid");
  const v224 = document.getElementById("marks-table-wrap");
  if (!v224) {
    return;
  }
  const loadSeq = (window._adminMarksSeq = (window._adminMarksSeq || 0) + 1);
  v224.innerHTML = "<div style=\"padding:2rem;text-align:center;color:var(--text-muted);\">Loading marks...</div>";
  try {
    const v226 = await window.fetchAllPaginated((s, e) => {
      let q = v1.from("marks").select("term, subject, value, theory_marks, practical_marks, th_credit_hour, pr_credit_hour, th_full, pr_full, students(id, name, roll, class)");
      if (v223) {
        const aliases = window.getTermAliases ? window.getTermAliases(v223) : [v223];
        if (aliases.length === 1) {
          q = q.eq("term", aliases[0]);
        } else {
          q = q.in("term", aliases);
        }
      }
      return q.range(s, e);
    });

    if (!window.subjectsDb) {
      try {
        const { data: sDb } = await v1.from("subjects").select("id, name");
        if (sDb) window.subjectsDb = sDb;
      } catch (err) {}
    }

    let practicalData = [];
    try {
      const isMidTerm = v223 && v223.toLowerCase().includes("mid term");
      if (!isMidTerm) {
        let pq = v1.from("student_practical_marks").select("student_id, subject_id, total_practical_score, term_id");
        if (v223) {
          const aliases = window.getTermAliases ? window.getTermAliases(v223) : [v223];
          if (aliases.length === 1) {
            pq = pq.eq("term_id", aliases[0]);
          } else {
            pq = pq.in("term_id", aliases);
          }
        }
        const { data: pData } = await pq;
        if (pData) practicalData = pData;
      }
    } catch (err) {
      console.warn("Failed to fetch practical marks", err);
    }

    if (loadSeq !== window._adminMarksSeq) return;
    const v227 = null;
    let v228 = v226 || []; console.log('Loaded marks total rows:', v228.length, 'Class filter:', v222, 'Term filter:', v223);
    if (v222) {
      v228 = v228.filter(v233 => v233.students?.class === v222);
    }
    if (!v228.length) {
      v224.innerHTML = "<div class=\"empty-state\"><i data-lucide=\"bar-chart-2\" style=\"width:48px;height:48px;color:var(--text-muted);opacity:0.3\"></i><p>No marks found for " + escapeHtml(v222 || "selected class") + " (" + escapeHtml(v223 || "selected term") + ").</p></div>";
      lucide.createIcons();
      return;
    }
    const targetClass = v222 || (v228[0]?.students?.class) || "";

    const v229 = {};
    v228.forEach(v234 => {
      const studentId = v234.students?.id || v234.student_id;
      if (!studentId) return;
      const studentKey = String(studentId);
      const studentClass = v234.students?.class || targetClass || "";
      if (!v229[studentKey]) {
        v229[studentKey] = {
          ...(v234.students || { id: studentId, name: "Student " + studentId, roll: "-", class: studentClass }),
          subjects: {}
        };
      }
      const normSub = window.normalizeSubjectName ? window.normalizeSubjectName(v234.subject, studentClass) : v234.subject;
      const cloudSub = window.getCloudSubjectName ? window.getCloudSubjectName(v234.subject) : v234.subject;
      const existing = v229[studentKey].subjects[normSub];
      const newScore = parseFloat(v234.theory_marks !== undefined && v234.theory_marks !== null ? v234.theory_marks : (v234.value || 0));
      const existingScore = existing ? parseFloat(existing.theory_marks !== undefined && existing.theory_marks !== null ? existing.theory_marks : (existing.value || 0)) : -1;
      
      if (!existing || v234.subject.toLowerCase().includes('skills') || v234.subject.toLowerCase().includes('creative') || newScore >= existingScore) {
        v229[studentKey].subjects[normSub] = v234;
        v229[studentKey].subjects[v234.subject] = v234;
        if (cloudSub) v229[studentKey].subjects[cloudSub] = v234;
        v229[studentKey].subjects[String(normSub).toLowerCase().trim()] = v234;
        v229[studentKey].subjects[String(v234.subject).toLowerCase().trim()] = v234;
      }
    });
    const getSubjectTheoryCredit = (sub, cls, markEntry) => window.getSubjectTheoryCredit ? window.getSubjectTheoryCredit(sub, cls, markEntry) : 3;
    const getSubjectPracticalCredit = (sub, cls, markEntry) => window.getSubjectPracticalCredit ? window.getSubjectPracticalCredit(sub, cls, markEntry) : 0;
    const getSubjectFullMarks = (sub, cls, markEntry) => window.getSubjectFullMarks ? window.getSubjectFullMarks(sub, cls, markEntry) : { thFull: 75, prFull: 25 };
    const getMidTermSubjectFullMarks = (sub, cls, markEntry) => window.getMidTermSubjectFullMarks ? window.getMidTermSubjectFullMarks(sub, cls, markEntry) : { thFull: 50, prFull: 0 };
    const hasSubjectPractical = (sub, cls, term) => window.hasSubjectPractical ? window.hasSubjectPractical(sub, cls, term) : false;
    const getGradeFromPercentage = (p) => window.getGradeFromPercentage ? window.getGradeFromPercentage(p) : { grade: 'NG', point: 0.0, remark: 'Not Graded' };


    let studentsArray = Object.values(v229);
    studentsArray.sort((a, b) => {
        const rollA = parseInt(a.roll) || 999999;
        const rollB = parseInt(b.roll) || 999999;
        return rollA - rollB;
    });

    let v230 = [...new Set(v228.map(v236 => window.normalizeSubjectName ? window.normalizeSubjectName(v236.subject, targetClass) : v236.subject))].filter(s => !s.startsWith('FINAL_GPA_') && !s.startsWith('META_'));
    if (window.expandPrePrimarySubjects && targetClass) {
      v230 = window.expandPrePrimarySubjects(v230, targetClass);
    }
    if (window.sortSubjectsByStandardOrder) {
      v230 = window.sortSubjectsByStandardOrder(v230, targetClass);
    } else {
      v230.sort();
    }
    
    const anyHasPr = !v232 && v230.some(s => hasSubjectPractical(s, targetClass, v223));

    let v231 = "<div style=\"overflow-x:auto\"><table class=\"marks-table\"><thead><tr><th " + (anyHasPr ? "rowspan='2'" : "") + ">Name</th><th " + (anyHasPr ? "rowspan='2'" : "") + ">Roll</th><th " + (anyHasPr ? "rowspan='2'" : "") + ">Class</th>";
    
    if (anyHasPr) {
        v230.forEach(v237 => {
            const hasPr = hasSubjectPractical(v237, targetClass, v223);
            if (hasPr) {
                v231 += "<th colspan='2' style='text-align:center; border-bottom:1px solid rgba(0,0,0,0.1);'>" + escapeHtml(v237) + "</th>";
            } else {
                v231 += "<th rowspan='2' style='text-align:center; vertical-align:middle;'>" + escapeHtml(v237) + "</th>";
            }
        });
        v231 += "<th rowspan='2'>Total</th><th rowspan='2'>Average</th><th rowspan='2'>GPA</th><th rowspan='2'>Grade</th></tr><tr>";
        v230.forEach(v237 => {
            const hasPr = hasSubjectPractical(v237, targetClass, v223);
            if (hasPr) {
                v231 += "<th style='font-size:0.8rem;color:var(--text-muted);font-weight:600;padding:4px 8px;text-align:center'>TH</th><th style='font-size:0.8rem;color:var(--text-muted);font-weight:600;padding:4px 8px;text-align:center'>PR</th>";
            }
        });
        v231 += "</tr>";
    } else {
        v230.forEach(v237 => v231 += "<th style='text-align:center;'>" + escapeHtml(v237) + "</th>");
        v231 += "<th>Total</th><th>Average</th><th>GPA</th><th>Grade</th></tr>";
    }
    v231 += "</thead><tbody>";

    studentsArray.forEach(v238 => {
      let totalWeightedGpa = 0;
      let totalCreditHours = 0;
      let ngCount = 0;
      let totalMarks = 0;
      let totalMaxMarks = 0;

      v230.forEach(v245 => {
        const s = v245.toLowerCase().trim();
        const subjectObj = window.subjectsDb?.find(sub => (window.normalizeSubjectName ? window.normalizeSubjectName(sub.name) : sub.name).toLowerCase().trim() === s) || { name: v245 };
        
        let termTh = 0;
        let termPr = 0;
        
        let v113Raw = v238.subjects[v245];
        if (!v113Raw) {
          const normTgt = (window.normalizeSubjectName ? window.normalizeSubjectName(v245, v238.class) : v245).toLowerCase().trim();
          const subKey = Object.keys(v238.subjects).find(k => {
            if (window.isCDCSubjectMatch && window.isCDCSubjectMatch(k, v245)) return true;
            const normK = (window.normalizeSubjectName ? window.normalizeSubjectName(k, v238.class) : k).toLowerCase().trim();
            if (normK.includes("oral") !== normTgt.includes("oral")) return false;
            if (normK.includes("opt") !== normTgt.includes("opt")) return false;
            return normK === normTgt || normK.includes(normTgt) || normTgt.includes(normK);
          });
          if (subKey) v113Raw = v238.subjects[subKey];
        }
        let hasMark = v113Raw !== null && v113Raw !== undefined;
        
        if (hasMark) {
            if (v113Raw.theory_marks !== null && v113Raw.theory_marks !== undefined) {
                termTh = parseFloat(v113Raw.theory_marks) || 0;
            } else {
                termTh = parseFloat(v113Raw.value) || 0;
            }
            if (v113Raw.practical_marks !== null && v113Raw.practical_marks !== undefined) {
                termPr = parseFloat(v113Raw.practical_marks) || 0;
            }
        }
        
        const isMidTerm = v232;
        const fm = isMidTerm ? getMidTermSubjectFullMarks(subjectObj, v238.class, v113Raw) : getSubjectFullMarks(subjectObj, v238.class, v113Raw);
        const thFull = fm.thFull;
        const prFull = isMidTerm ? 0 : fm.prFull;
        
        let v114 = 0;
        if (!v232 && prFull > 0) {
          const normTarget = (window.normalizeSubjectName ? window.normalizeSubjectName(v245, v238.class) : v245).toLowerCase().trim();
          const pMarkObj = practicalData.find(p => {
            if (String(p.student_id) !== String(v238.id)) return false;
            if (subjectObj.id && String(p.subject_id) === String(subjectObj.id)) return true;
            const pSubName = window.subjectsDb?.find(sub => String(sub.id) === String(p.subject_id))?.name || p.subject_id;
            const normPSub = (window.normalizeSubjectName ? window.normalizeSubjectName(pSubName, v238.class) : pSubName).toLowerCase().trim();
            return normPSub === s || normPSub === normTarget;
          });
          if (pMarkObj) {
            v114 = parseFloat(pMarkObj.total_practical_score) || 0;
          }
        }
        // Skip subjects that have neither theory marks nor practical marks recorded for this student
        if (!hasMark && v114 === 0) {
            return;
        }
        // Override marks.practical_marks=0 if student_practical_marks has a real value
        if (v114 > 0 && (!hasMark || v113Raw.practical_marks === null || v113Raw.practical_marks === undefined || parseFloat(v113Raw.practical_marks) === 0)) {
            termPr = v114;
        }

            let thCh = getSubjectTheoryCredit(subjectObj, v238.class, v113Raw);
            let prCh = getSubjectPracticalCredit(subjectObj, v238.class, v113Raw);
            if (isMidTerm || prFull === 0) {
                thCh = thCh + prCh;
                prCh = 0;
                termPr = 0;
            }
            

            totalMarks += (termTh + termPr);
            totalMaxMarks += (thFull + prFull);
            
            const thPercentage = thFull > 0 ? (termTh / thFull) * 100 : 0;
            const prPercentage = prFull > 0 ? (termPr / prFull) * 100 : 0;
            
            let thPass = thFull > 0 ? thPercentage >= 35 : true;
            let prPass = prFull > 0 ? prPercentage >= 35 : true;
            
            let thGradeData = getGradeFromPercentage(thPercentage);
            let prGradeData = getGradeFromPercentage(prPercentage);
            
            if(!thPass) { thGradeData = { grade: 'NG', point: 0.0 }; }
            if(!prPass) { prGradeData = { grade: 'NG', point: 0.0 }; }
            if(!thPass || (prFull > 0 && !prPass)) { ngCount++; }
            
            const totalFull = thFull + prFull;
            const totalScore = termTh + termPr;
            const totalPercentage = totalFull > 0 ? (totalScore / totalFull) * 100 : 0;
            
            let finalGradeData;
            if (!thPass || (prFull > 0 && !prPass)) {
                finalGradeData = { grade: 'NG', point: 0.0, remark: 'Not Graded' };
            } else {
                finalGradeData = getGradeFromPercentage(totalPercentage);
            }
            
            const totalCh = thCh + prCh;
            if (totalCh > 0) {
                totalWeightedGpa += (finalGradeData.point * totalCh);
                totalCreditHours += totalCh;
            }
      });
      
      const v241 = totalMaxMarks > 0 ? Math.round((totalMarks / totalMaxMarks) * 100) : 0;
      const v242 = v241 >= 90 ? "A+" : v241 >= 80 ? "A" : v241 >= 70 ? "B+" : v241 >= 60 ? "B" : v241 >= 50 ? "C+" : v241 >= 40 ? "C" : v241 >= 35 ? "D" : "NG";
      const v243 = v241 >= 90 ? "#10b981" : v241 >= 75 ? "#059669" : v241 >= 60 ? "#2563eb" : v241 >= 40 ? "#d97706" : "#dc2626";
      
      const isNG = ngCount > 3;
      let calculatedGpa = isNG ? "NG" : (totalCreditHours > 0 ? (totalWeightedGpa / totalCreditHours).toFixed(2) : "—");
      let finalGpa = calculatedGpa;


      v231 += "<tr><td>" + escapeHtml(v238.name) + "</td><td>" + v238.roll + "</td><td>" + escapeHtml(v238.class) + "</td>";
      v230.forEach(v246 => {
        let v113RawObj = v238.subjects[v246];
        if (!v113RawObj) {
          const normTgt = (window.normalizeSubjectName ? window.normalizeSubjectName(v246) : v246).toLowerCase().trim();
          const subKey = Object.keys(v238.subjects).find(k => {
            if (window.isCDCSubjectMatch && window.isCDCSubjectMatch(k, v246)) return true;
            const normK = (window.normalizeSubjectName ? window.normalizeSubjectName(k) : k).toLowerCase().trim();
            return normK === normTgt || normK.includes(normTgt) || normTgt.includes(normK);
          });
          if (subKey) v113RawObj = v238.subjects[subKey];
        }

        const subHasPr = hasSubjectPractical(v246, v238.class || targetClass, v223);

        if (v113RawObj !== null && v113RawObj !== undefined) {
          let tTh = 0;
          let tPr = 0;
          if (v113RawObj.theory_marks !== null && v113RawObj.theory_marks !== undefined) {
              tTh = parseFloat(v113RawObj.theory_marks) || 0;
          } else {
              tTh = parseFloat(v113RawObj.value) || 0;
          }
          
          if (subHasPr) {
              const normTgtCell = (window.normalizeSubjectName ? window.normalizeSubjectName(v246) : v246).toLowerCase().trim();
              const subjectObj = window.subjectsDb?.find(sub => (window.normalizeSubjectName ? window.normalizeSubjectName(sub.name) : sub.name).toLowerCase().trim() === normTgtCell) || { name: v246 };
              
              const pMarkObj = practicalData.find(p => {
                if (String(p.student_id) !== String(v238.id)) return false;
                if (subjectObj.id && String(p.subject_id) === String(subjectObj.id)) return true;
                const pSubName = window.subjectsDb?.find(sub => String(sub.id) === String(p.subject_id))?.name || p.subject_id;
                const normPSub = (window.normalizeSubjectName ? window.normalizeSubjectName(pSubName) : pSubName).toLowerCase().trim();
                return normPSub === v246.toLowerCase().trim() || normPSub === normTgtCell;
              });

              if (pMarkObj && parseFloat(pMarkObj.total_practical_score) > 0) {
                tPr = parseFloat(pMarkObj.total_practical_score) || 0;
              } else if (v113RawObj.practical_marks !== null && v113RawObj.practical_marks !== undefined) {
                tPr = parseFloat(v113RawObj.practical_marks) || 0;
              }
              v231 += "<td style=\"text-align:center\">" + tTh + "</td><td style=\"text-align:center\">" + tPr + "</td>";
          } else {
              v231 += "<td style=\"text-align:center\">" + tTh + "</td>";
          }
        } else {
          if (subHasPr) {
              const normTgtCell = (window.normalizeSubjectName ? window.normalizeSubjectName(v246) : v246).toLowerCase().trim();
              const subjectObj = window.subjectsDb?.find(sub => (window.normalizeSubjectName ? window.normalizeSubjectName(sub.name) : sub.name).toLowerCase().trim() === normTgtCell) || { name: v246 };
              const pMarkObj = practicalData.find(p => {
                if (String(p.student_id) !== String(v238.id)) return false;
                if (subjectObj.id && String(p.subject_id) === String(subjectObj.id)) return true;
                const pSubName = window.subjectsDb?.find(sub => String(sub.id) === String(p.subject_id))?.name || p.subject_id;
                const normPSub = (window.normalizeSubjectName ? window.normalizeSubjectName(pSubName) : pSubName).toLowerCase().trim();
                return normPSub === v246.toLowerCase().trim() || normPSub === normTgtCell;
              });
              const prDisplay = pMarkObj && parseFloat(pMarkObj.total_practical_score) > 0 ? parseFloat(pMarkObj.total_practical_score) : "-";
              v231 += "<td style=\"text-align:center;color:var(--text-muted);opacity:0.5\">-</td><td style=\"text-align:center\">" + prDisplay + "</td>";
          } else {
              v231 += "<td style=\"text-align:center;color:var(--text-muted);opacity:0.5\">-</td>";
          }
        }
      });
      v231 += "<td style=\"text-align:center;font-weight:700\">" + totalMarks + "</td>";
      v231 += "<td style=\"text-align:center;font-weight:700\">" + v241 + "%</td>";
      v231 += "<td style=\"text-align:center;font-weight:900;color:var(--primary)\">" + finalGpa + "</td>";
      v231 += "<td style=\"text-align:center;font-weight:800;color:" + v243 + "\">" + v242 + "</td></tr>";
    });
    v231 += "</tbody></table></div>";
    if (loadSeq !== window._adminMarksSeq) return;
    v224.innerHTML = v231;
    lucide.createIcons();
  } catch (v247) {
    console.error("loadMarksData error:", v247);
    v224.innerHTML = "<div class='empty-state' style='color:#ef4444;'><i data-lucide='alert-circle' style='width:36px;height:36px;'></i><p style='margin-top:0.5rem;font-weight:600;'>Error loading marks</p><p style='font-size:0.8rem;opacity:0.8;'>" + escapeHtml(v247.message || String(v247)) + "</p></div>";
    lucide.createIcons();
  }
};
const _normClass = v248 => {
  if (!v248) return "";
  let clean = String(v248).trim().toLowerCase();
  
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
  
  return v248;
};
const ABBR_MAP_ADMIN = {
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
window.adminImportMarks = async function (v252) {
  const v253 = v252.target.files[0];
  if (!v253) {
    return;
  }
  v252.target.value = "";
  toast("Reading marks file...", 3000);
  try {
    const v254 = document.getElementById("marks-term")?.value || "";
    if (!v254) {
      toast("Please select a Term before importing", 4000);
      return;
    }
    const v255 = await v253.arrayBuffer();
    const v256 = XLSX.read(v255, {
      type: "array"
    });
    
    const { data: existingMarks } = await v1.from("marks").select("*").eq("term", v254);
    const existingMarksMap = {};
    if (existingMarks) {
        for (const m of existingMarks) {
            existingMarksMap[m.student_id + "_" + m.subject] = m;
        }
    }
    
    const v257 = [];
    let v258 = 0;
    for (const v260 of v256.SheetNames) {
      const v261 = v256.Sheets[v260];
      const v262 = XLSX.utils.sheet_to_json(v261, {
        header: 1,
        defval: ""
      });
      if (!v262 || v262.length < 3) {
        continue;
      }
      let v263 = null;
      const v264 = v262[0].join(" ");
      const v265 = v264.match(/class\s*[:\-]?\s*(\d+)/i);
      v263 = v265 ? _normClass(v265[1]) : _normClass(v260);
      let v266 = -1;
      let v267 = -1;
      for (let v275 = 0; v275 < Math.min(v262.length, 15); v275++) {
        const v276 = v262[v275].map(v277 => String(v277).trim().toUpperCase());
        if (v276.filter(v278 => v278 === "TH").length >= 2 && v276.filter(v279 => v279 === "PR").length >= 2) {
          v267 = v275;
          v266 = v275 - 1;
          break;
        }
      }
      if (v267 === -1) {
        continue;
      }
      const v268 = v262[v266];
      const v269 = v262[v267];
      const v270 = ["ROLL NO", "ROLL", "NAME", "SN", "GPA", "RANK", "ATTENDANCE", "TOTAL", "PERCENT", ""];
      const v271 = {};
      let v272 = null;
      for (let v280 = 0; v280 < v269.length; v280++) {
        const v281 = String(v268[v280] || "").trim().toUpperCase();
        if (v281 && !v270.includes(v281)) {
          v272 = v281;
        }
        const v282 = String(v269[v280] || "").trim().toUpperCase();
        if (!v272) {
          continue;
        }
        if (v282 === "TH") {
          if (!v271[v272]) {
            v271[v272] = {};
          }
          v271[v272].th = v280;
        } else if (v282 === "PR") {
          if (!v271[v272]) {
            v271[v272] = {};
          }
          v271[v272].pr = v280;
        }
      }
      let v273 = -1;
      let v274 = -1;
      for (let v283 = 0; v283 < v268.length; v283++) {
        const v284 = String(v268[v283] || "").trim().toLowerCase();
        const v285 = String(v269[v283] || "").trim().toLowerCase();
        if (v284.includes("roll") || v285.includes("roll")) {
          v273 = v283;
        }
        if (v284.includes("name") || v285.includes("name")) {
          v274 = v283;
        }
      }
      for (let v286 = v267 + 1; v286 < v262.length; v286++) {
        const v287 = v262[v286];
        if (!v287 || v287.every(v292 => v292 === "" || v292 == null)) {
          continue;
        }
        const v288 = v273 !== -1 ? String(v287[v273] || "").trim() : "";
        const v289 = v274 !== -1 ? String(v287[v274] || "").trim() : "";
        if (!v288 || !v289) {
          continue;
        }
        if (v288.toLowerCase().includes("roll") || v289.toLowerCase().includes("name")) {
          continue;
        }
        if (v289.toLowerCase().includes("total") || v289.toLowerCase().includes("average")) {
          continue;
        }
        const v290 = allStudents.find(v293 => String(v293.roll).trim() === v288 && String(v293.class).trim().toLowerCase() === (v263 || "").toLowerCase());
        if (!v290) {
          console.warn("No match: Roll=" + v288 + " Class=" + v263);
          continue;
        }
        let v291 = false;
        for (const [v294, v295] of Object.entries(v271)) {
          const v296 = v295.th !== undefined ? String(v287[v295.th] || "").trim() : "";
          const v297 = v295.pr !== undefined ? String(v287[v295.pr] || "").trim() : "";
          if ((v296 === "" || v296 === "-") && (v297 === "" || v297 === "-")) {
            continue;
          }
          const v298 = v296 === "" || v296 === "-" ? 0 : parseFloat(v296) || 0;
          
          const v301 = ABBR_MAP_ADMIN[v294.toUpperCase()];
          const v302 = v301 ? allSubjects.find(v303 => v303.toLowerCase() === v301.toLowerCase()) || v301 : allSubjects.find(v304 => v304.toUpperCase() === v294 || v304.toUpperCase().startsWith(v294) || v294.startsWith(v304.toUpperCase())) || v294;
          const finalSubject = window.normalizeSubjectName ? window.normalizeSubjectName(v302) : v302;
          
          let finalPr = v297 === "" || v297 === "-" ? 0 : parseFloat(v297) || 0;
          const exist = existingMarksMap[v290.id + "_" + finalSubject];
          if (v295.pr === undefined && exist && exist.practical_marks !== undefined && exist.practical_marks !== null) {
              finalPr = exist.practical_marks;
          }
          if (v254 && String(v254).toLowerCase().includes("mid")) {
              finalPr = 0;
          }
          
          const v300 = Math.max(0, Math.round(v298 + finalPr));

          v257.push({
            term: v254,
            student_id: v290.id,
            subject: finalSubject,
            value: v300,
            theory_marks: v298,
            practical_marks: finalPr,
            teacher_id: window.currentUser?.id || null
          });
          v291 = true;
        }
        if (v291) {
          v258++;
        }
      }
    }
    if (!v257.length) {
      toast("No marks found to import. Check file format.", 4000);
      return;
    }
    const {
      error: v259
    } = await v1.from("marks").upsert(v257, {
      onConflict: "term,student_id,subject"
    });
    if (v259) {
      toast("Supabase error: " + v259.message, 4000);
      return;
    }
    toast("Imported marks for " + v258 + " student(s) — " + v257.length + " records!");
    await window.loadMarksData();
  } catch (v305) {
    console.error("adminImportMarks error", v305);
    toast("Import error: " + v305.message, 4000);
  }
};
window.exportMarksExcel = async function () {
  try {
    toast("Preparing marks export...", 2000);
    const v306 = document.getElementById("marks-class")?.value || "";
    const v307 = document.getElementById("marks-term")?.value || "";
    const v309 = await window.fetchAllPaginated((s, e) => {
      let q = v1.from("marks").select("term, subject, value, students(name, roll, class)").range(s, e);
      if (v307) q = q.eq("term", v307);
      return q;
    });
    const v310 = null;
    let v311 = v309 || [];
    if (v306) {
      v311 = v311.filter(v317 => v317.students?.class === v306);
    }
    if (!v311.length) {
      toast("No marks to export");
      return;
    }
    const v312 = {};
    v311.forEach(v318 => {
      const v319 = v318.students?.class || "Unknown";
      if (!v312[v319]) {
        v312[v319] = {};
      }
      const v320 = v318.students?.name + "||" + v318.students?.roll;
      if (!v312[v319][v320]) {
        v312[v319][v320] = {
          name: v318.students?.name,
          roll: v318.students?.roll,
          class: v319,
          term: v318.term,
          subjects: {}
        };
      }
      const normSub = window.normalizeSubjectName ? window.normalizeSubjectName(v318.subject) : v318.subject;
      v312[v319][v320].subjects[normSub] = v318.value;
    });
    const v313 = XLSX.utils.book_new();
    for (const [v321, v322] of Object.entries(v312)) {
      let v323 = [...new Set(v311.filter(v325 => v325.students?.class === v321).map(v326 => window.normalizeSubjectName ? window.normalizeSubjectName(v326.subject) : v326.subject))];
      if (window.sortSubjectsByStandardOrder) {
        v323 = window.sortSubjectsByStandardOrder(v323);
      } else {
        v323.sort();
      }
      const v324 = Object.values(v322).map(v327 => {
        const v328 = {
          Roll: v327.roll,
          Name: v327.name,
          Class: v327.class,
          Term: v327.term
        };
        v323.forEach(v330 => {
          v328[v330] = v327.subjects[v330] ?? "";
        });
        const v329 = v323.reduce((v331, v332) => v331 + (parseInt(v327.subjects[v332]) || 0), 0);
        v328.Total = v329;
        return v328;
      });
      v324.sort((v333, v334) => (parseInt(v333.Roll) || 0) - (parseInt(v334.Roll) || 0));
      XLSX.utils.book_append_sheet(v313, XLSX.utils.json_to_sheet(v324), v321.replace("Grade ", "G"));
    }
    const v314 = new Date().toISOString().split("T")[0];
    const v315 = v307 ? "_" + v307.replace(/\s+/g, "_") : "";
    const v316 = "Marks" + v315 + "_" + v314 + ".xlsx";
    await window.saveExcel(v313, v316);
  } catch (v335) {
    console.error("exportMarksExcel error", v335);
    toast("Export failed: " + v335.message);
  }
};

window.exportEduScoreAdmin = async function (type) {
  try {
    toast(`Preparing EduScore ${type} export...`, 2000);
    const selectedClass = document.getElementById("marks-class")?.value || "";
    const selectedTerm = document.getElementById("marks-term")?.value || "";
    
    const data = await window.fetchAllPaginated((s, e) => {
      let q = v1.from("marks").select("term, subject, theory_marks, practical_marks, students(name, roll, class)").range(s, e);
      if (selectedTerm) q = q.eq("term", selectedTerm);
      return q;
    });
    const error = null;
    
    let marksData = data || [];
    if (selectedClass) {
      marksData = marksData.filter(m => m.students?.class === selectedClass);
    }
    
    if (!marksData.length) {
      toast("No marks found to export for EduScore.");
      return;
    }
    
    const dataByClass = {};
    marksData.forEach(m => {
      const cls = m.students?.class || "Unknown";
      if (!dataByClass[cls]) dataByClass[cls] = {};
      
      const studentKey = m.students?.name + "||" + m.students?.roll;
      if (!dataByClass[cls][studentKey]) {
        dataByClass[cls][studentKey] = {
          name: m.students?.name,
          roll: m.students?.roll,
          class: cls,
          term: m.term,
          subjects: {}
        };
      }
      const normSub = window.normalizeSubjectName ? window.normalizeSubjectName(m.subject) : m.subject;
      // Depending on type, pull theory_marks or practical_marks
      dataByClass[cls][studentKey].subjects[normSub] = type === "theory" ? m.theory_marks : m.practical_marks;
    });
    
    const wb = XLSX.utils.book_new();
    for (const [cls, students] of Object.entries(dataByClass)) {
      const classLevel = window.getClassLevel ? window.getClassLevel(cls) : "Basic";
      
      // Filter subjects for EduScore exactly like in app-core.js
      let allSubjects = [...new Set(marksData.filter(m => m.students?.class === cls).map(m => window.normalizeSubjectName ? window.normalizeSubjectName(m.subject) : m.subject))];
      if (window.sortSubjectsByStandardOrder) {
        allSubjects = window.sortSubjectsByStandardOrder(allSubjects);
      } else {
        allSubjects.sort();
      }
      
      const filteredSubjects = allSubjects.filter(sub => {
        const lowerSub = sub.toLowerCase().trim();
        const ignoreList = ["grammar", "moral", "g.k.", "byakaran", "drawing", "workbook", "conversation", "handwriting", "dictation", "rhymes"];
        if (ignoreList.some(ig => lowerSub === ig || lowerSub.includes(ig))) return false;
        if (lowerSub === "gk" || lowerSub === "general knowledge" || lowerSub === "computer science" || lowerSub === "computer") return false;
        
        if (classLevel === "Basic" || classLevel === "Primary") {
          if (lowerSub.includes("optional math") || lowerSub.includes("opt math") || lowerSub === "opt. math") return false;
          return true;
        } else {
          if (lowerSub.includes("local subject") || lowerSub.includes("local curriculum") || lowerSub === "lc") return false;
          if (lowerSub.includes("health physical") || lowerSub.includes("health & physical") || lowerSub === "hpe") return false;
          return true;
        }
      });

      const sheetData = Object.values(students).map(s => {
        const row = {
          "Roll No": s.roll || "",
          "Name": s.name,
          "Class": s.class,
          "Term": s.term
        };
        filteredSubjects.forEach(sub => {
          row[sub] = s.subjects[sub] ?? "";
        });
        return row;
      });
      
      sheetData.sort((a, b) => (parseInt(a["Roll No"]) || 0) - (parseInt(b["Roll No"]) || 0));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetData), cls.replace("Grade ", "G").substring(0, 31));
    }
    
    const dateStr = getLocalToday();
    const termStr = selectedTerm ? "_" + selectedTerm.replace(/\s+/g, "_") : "";
    const typeStr = type === "theory" ? "Theory" : "Practical";
    const filename = `EduScore_${typeStr}_Marks${termStr}_${dateStr}.xlsx`;
    
    await window.saveExcel(wb, filename);
    toast(`Exported: ${filename}`);
  } catch (err) {
    console.error("exportEduScoreAdmin error", err);
    toast("EduScore export failed: " + err.message);
  }
};

window.adminExportEduScore = () => window.exportEduScoreAdmin('practical');
window.loadMoreStudents = function () { if (typeof loadStudents === 'function') loadStudents(true); };

let adminComplaintsList = [];

window.loadAdminComplaints = async function () {
  const listDiv = document.getElementById("admin-complaints-list");
  if (!listDiv) return;
  listDiv.innerHTML = '<div style="text-align:center;padding:2rem;color:var(--text-muted)">Loading complaints...</div>';

  try {
    const { data, error } = await v1
      .from("parent_complaints")
      .select("id, student_id, parent_id, category, message, status, created_at")
      .order("created_at", { ascending: false });

    if (error) throw error;

    adminComplaintsList = (data || []).map(c => {
      const student = (allStudents || []).find(s => String(s.id) === String(c.student_id));
      const parent = (allParents || []).find(p => String(p.id) === String(c.parent_id));
      return {
        ...c,
        studentName: student ? student.name : "Unknown Student",
        studentClass: student ? student.class : "—",
        studentRoll: student ? student.roll : "—",
        parentName: parent ? parent.full_name : "Parent"
      };
    });

    window.renderAdminComplaints();
  } catch (err) {
    console.error("loadAdminComplaints error:", err);
    listDiv.innerHTML = `<div class="error-msg" style="text-align:center;padding:2rem;color:var(--error);">Failed to load complaints: ${err.message}</div>`;
  }
};

window.renderAdminComplaints = function () {
  const listDiv = document.getElementById("admin-complaints-list");
  if (!listDiv) return;

  if (!adminComplaintsList.length) {
    listDiv.innerHTML = `
      <div class="empty-state" style="text-align:center;padding:3rem;">
        <i data-lucide="message-square-check" style="opacity:0.3;width:48px;height:48px;margin-bottom:1rem;color:var(--text-muted)"></i>
        <p style="color:var(--text-muted)">No complaints or suggestions received yet.</p>
      </div>`;
    if (window.lucide) lucide.createIcons();
    return;
  }

  listDiv.innerHTML = adminComplaintsList.map(c => {
    const isResolved = c.status === "Resolved";
    const statusBg = isResolved ? "#dcfce7" : "#fef3c7";
    const statusColor = isResolved ? "#16a34a" : "#d97706";
    const borderLeft = isResolved ? "#10b981" : "#f59e0b";

    return `
      <div class="card" style="padding:1.25rem; margin-bottom:1rem; border-left:4px solid ${borderLeft};">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.5rem; flex-wrap:wrap; gap:0.5rem;">
          <div>
            <span style="font-size:0.7rem; font-weight:800; text-transform:uppercase; background:#e0e7ff; color:var(--primary); padding:0.2rem 0.5rem; border-radius:4px; margin-right:0.5rem;">${escapeHtml(c.category || 'General')}</span>
            <strong style="font-size:0.95rem; color:var(--text-main);">${escapeHtml(c.studentName)}</strong>
            <span style="font-size:0.75rem; color:var(--text-muted);">(${escapeHtml(c.studentClass)} | Roll: ${c.studentRoll})</span>
          </div>
          <span style="background:${statusBg}; color:${statusColor}; padding:0.2rem 0.6rem; border-radius:1rem; font-size:0.7rem; font-weight:800;">${c.status || 'Pending'}</span>
        </div>

        <div style="background:#f8fafc; padding:0.75rem 1rem; border-radius:8px; margin:0.75rem 0; font-size:0.85rem; color:#334155; line-height:1.5;">
          ${escapeHtml(c.message)}
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
          <div style="font-size:0.7rem; color:var(--text-muted);">
            From: <b>${escapeHtml(c.parentName)}</b> &bull; 📅 ${formatDateLabel(c.created_at ? c.created_at.split('T')[0] : '')} ${new Date(c.created_at).toLocaleTimeString('en-NP', { hour: '2-digit', minute: '2-digit' })}
          </div>
          <div style="display:flex; gap:0.5rem;">
            <button class="btn btn-secondary btn-sm" style="color:${isResolved ? '#d97706' : '#16a34a'}; background:${isResolved ? '#fef3c7' : '#dcfce7'}; border:none; padding:0.35rem 0.75rem;" onclick="window.updateComplaintStatus('${c.id}', '${isResolved ? 'Pending' : 'Resolved'}')">
              <i data-lucide="${isResolved ? 'rotate-ccw' : 'check'}" style="width:12px;height:12px;margin-right:4px;"></i> ${isResolved ? 'Re-open' : 'Mark Resolved'}
            </button>
            <button class="btn btn-secondary btn-sm" style="color:var(--error); background:var(--error-light); border:none; padding:0.35rem 0.6rem;" onclick="window.deleteComplaint('${c.id}')" title="Delete">
              <i data-lucide="trash-2" style="width:14px;height:14px;"></i>
            </button>
          </div>
        </div>
      </div>`;
  }).join("");

  if (window.lucide) lucide.createIcons();
};

window.updateComplaintStatus = async function (id, status) {
  try {
    toast(`Updating status to ${status}...`);
    const { error } = await v1.from("parent_complaints").update({ status }).eq("id", id);
    if (error) throw error;
    toast(`Complaint marked as ${status}!`);
    await window.loadAdminComplaints();
  } catch (err) {
    console.error("updateComplaintStatus error:", err);
    toast("Error updating complaint: " + err.message);
  }
};

window.deleteComplaint = async function (id) {
  if (!confirm("Are you sure you want to delete this complaint?")) return;
  try {
    toast("Deleting complaint...");
    const { error } = await v1.from("parent_complaints").delete().eq("id", id);
    if (error) throw error;
    toast("Complaint deleted.");
    await window.loadAdminComplaints();
  } catch (err) {
    console.error("deleteComplaint error:", err);
    toast("Error deleting complaint: " + err.message);
  }
};

window.loadAdminPracticalMarksData = async function () {
  const classSelect = document.getElementById("practicalmarks-class");
  const termSelect = document.getElementById("practicalmarks-term");
  const wrap = document.getElementById("practicalmarks-table-wrap");
  if (!wrap) return;
  const cls = classSelect?.value || "";
  const term = termSelect?.value || "First Term";
  wrap.innerHTML = '<p style="text-align:center;padding:1.5rem;color:var(--text-muted)">Loading practical marks...</p>';
  try {
    let q = v1.from("student_practical_marks").select("student_id, subject_id, total_practical_score, criteria_breakdown, term_id");
    if (term) q = q.eq("term_id", term);
    const { data: pData, error } = await q;
    if (error) throw error;
    
    let filteredStudents = allStudents || [];
    if (cls) filteredStudents = filteredStudents.filter(s => s.class === cls);
    
    if (!filteredStudents.length) {
      wrap.innerHTML = '<div class="empty-state"><p>No students found for selected class.</p></div>';
      return;
    }
    
    let tableHtml = `<table class="table" style="width:100%;font-size:0.82rem;"><thead><tr><th>Roll</th><th>Student Name</th><th>Class</th><th>Subject</th><th>Practical Score</th></tr></thead><tbody>`;
    let count = 0;
    filteredStudents.forEach(st => {
      const stMarks = (pData || []).filter(p => String(p.student_id) === String(st.id));
      if (stMarks.length > 0) {
        stMarks.forEach(sm => {
          count++;
          const subName = window.subjectsDb?.find(s => s.id === sm.subject_id)?.name || sm.subject_id || 'Subject';
          tableHtml += `<tr><td>${st.roll || '-'}</td><td>${escapeHtml(st.name)}</td><td>${escapeHtml(st.class)}</td><td>${escapeHtml(subName)}</td><td><strong>${sm.total_practical_score ?? '-'}</strong></td></tr>`;
        });
      }
    });
    if (count === 0) {
      tableHtml += `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:1.5rem;">No practical marks entered for ${term}.</td></tr>`;
    }
    tableHtml += `</tbody></table>`;
    wrap.innerHTML = tableHtml;
  } catch (err) {
    console.error("loadAdminPracticalMarksData error", err);
    wrap.innerHTML = `<div class="error-msg">Failed to load practical marks: ${err.message}</div>`;
  }
};

window.exportAllData = async function () {
  try {
    toast("Preparing full export...", 2000);
    const v336 = XLSX.utils.book_new();
    const {
      data: v337
    } = await v1.from("students").select("name, roll, dob, parents, mobile, class").order("class");
    if (v337?.length) {
      const v342 = v337.map(v343 => ({
        Name: v343.name,
        "Roll No": v343.roll,
        DOB: v343.dob,
        "Parent Name": v343.parents,
        Phone: v343.mobile,
        Class: v343.class
      }));
      XLSX.utils.book_append_sheet(v336, XLSX.utils.json_to_sheet(v342), "Students");
    }
    const {
      data: v338
    } = await v1.from("attendance").select("date, status, students(name, roll, class)");
    if (v338?.length) {
      const v344 = v338.map(v345 => ({
        Date: v345.date,
        Student: v345.students?.name,
        Roll: v345.students?.roll,
        Class: v345.students?.class,
        Status: v345.status
      }));
      XLSX.utils.book_append_sheet(v336, XLSX.utils.json_to_sheet(v344), "Attendance");
    }
    const {
      data: v339
    } = await v1.from("homework").select("date, class, subject, task, due");
    if (v339?.length) {
      XLSX.utils.book_append_sheet(v336, XLSX.utils.json_to_sheet(v339), "Homework");
    }
    const v340 = window.getLocalToday ? window.getLocalToday() : new Date().toISOString().split("T")[0];
    const v341 = "Holy_Garden_Full_Export_" + v340 + ".xlsx";
    await window.saveExcel(v336, v341);
  } catch (v346) {
    console.error(v346);
    toast("Export failed: " + v346.message);
  }
};
function timeAgo(v347) {
  const v348 = new Date(v347);
  const v349 = new Date();
  const v350 = v349 - v348;
  const v351 = Math.round(v350 / 60000);
  const v352 = Math.round(v351 / 60);
  const v353 = Math.round(v352 / 24);
  if (v351 < 1) {
    return "Just now";
  }
  if (v351 < 60) {
    return v351 + " min ago";
  }
  if (v352 < 24) {
    return v352 + " hours ago";
  }
  if (v353 === 1) {
    return "Yesterday";
  }
  return v353 + " days ago";
}
window.viewTeacherDetail = async function (v354) {
  if (!v354) {
    return;
  }
  let v355 = null;
  const v356 = allTeachers.find(v357 => v357.full_name === v354);
  if (v356 && v356.assigned_classes) {
    try {
      const v358 = typeof v356.assigned_classes === "string" ? JSON.parse(v356.assigned_classes) : v356.assigned_classes;
      if (v358 && v358.assignments) {
        const v359 = v358.assignments.find(v360 => v360.isHomeroom);
        if (v359) {
          v355 = v359.className;
        }
      }
    } catch (v361) {}
  }
  openModal("<div style=\"text-align:center;padding:1rem;\">Loading teacher details...</div>");
  try {
    const v362 = window.getLocalToday ? window.getLocalToday() : new Date().toISOString().split("T")[0];
    let v363 = v362;
    if (window.NepaliFunctions) {
      v363 = window.NepaliFunctions.BS2AD(v362, "YYYY-MM-DD", "YYYY-MM-DD") || v362;
    }
    let v364 = "";
    if (v355) {
      const v373 = allStudents.filter(v380 => v380.class === v355);
      const v374 = v373.length;
      const {
        data: v375
      } = await v1.from("attendance").select("student_id, status").eq("date", v363);
      let v376 = 0;
      let v377 = 0;
      const v378 = v375 || [];
      const v379 = new Set(v373.map(v381 => String(v381.id)));
      v378.forEach(v382 => {
        if (v379.has(String(v382.student_id))) {
          if (v382.status === "P") {
            v376++;
          } else if (v382.status === "A") {
            v377++;
          }
        }
      });
      v364 = "\n                <div style=\"margin-bottom:1rem;background:var(--background);padding:0.75rem;border-radius:8px;\">\n                    <p style=\"font-weight:700;font-size:0.85rem;color:var(--text-main);margin-bottom:0.5rem;text-transform:uppercase;\">Homeroom: " + escapeHtml(v355) + "</p>\n                    <div style=\"display:flex;gap:0.5rem;\">\n                        <div style=\"flex:1;text-align:center;\"><div style=\"font-size:1.1rem;font-weight:800;\">" + v374 + "</div><div style=\"font-size:0.7rem;color:var(--text-muted)\">Students</div></div>\n                        <div style=\"flex:1;text-align:center;color:#10b981;\"><div style=\"font-size:1.1rem;font-weight:800;\">" + v376 + "</div><div style=\"font-size:0.7rem;color:var(--text-muted)\">Present</div></div>\n                        <div style=\"flex:1;text-align:center;color:#ef4444;\"><div style=\"font-size:1.1rem;font-weight:800;\">" + v377 + "</div><div style=\"font-size:0.7rem;color:var(--text-muted)\">Absent</div></div>\n                    </div>\n                </div>\n            ";
    }
    const {
      data: v365
    } = await v1.from("homework").select("*").eq("date", v363);
    let v366 = [];
    if (v356) {
      v366 = (v365 || []).filter(v383 => v383.teacher_id === v356.id);
    }
    let v367 = "<h4 style=\"margin-bottom:0.5rem;font-size:0.9rem;\">Today's Homework Given</h4>";
    if (v366.length === 0) {
      v367 += "<p style=\"color:var(--text-muted);font-size:0.8rem;margin-bottom:1rem;\">No homework assigned today.</p>";
    } else {
      v367 += "<div style=\"margin-bottom:1rem;\">";
      v366.forEach(v384 => {
        v367 += "\n                    <div style=\"background:#f8fafc;padding:0.5rem;border-radius:6px;margin-bottom:0.4rem;font-size:0.8rem;border-left:3px solid var(--primary);\">\n                        <strong>" + escapeHtml(v384.subject) + "</strong> (" + escapeHtml(v384.class || "All") + ")\n                        <div style=\"color:var(--text-muted);margin-top:0.25rem;\">" + escapeHtml(v384.task) + "</div>\n                    </div>\n                ";
      });
      v367 += "</div>";
    }
    const {
      data: v368
    } = await v1.from("teacher_activity").select("*").eq("teacher_name", v354).order("created_at", {
      ascending: false
    }).limit(30);
    if (!allStudents || allStudents.length === 0) {
      try {
        const {
          data: v385
        } = await v1.from("students").select("id, name, class, roll, parents, mobile");
        allStudents = sortStudentsList(v385 || []);
      } catch (v386) {
        console.error("Failed to load students cache in viewTeacherDetail:", v386);
      }
    }
    const v369 = [];
    let v370 = null;
    (v368 || []).forEach(v387 => {
      let v388 = null;
      const v389 = String(v387.action).toLowerCase();
      const v390 = v387.details || "";
      const v391 = v389.includes("homework") && v389.includes("track") || v390.includes(":") || v390.includes("student ID");
      if (v391) {
        if (v390.includes(":")) {
          const v392 = v390.split(":");
          if (v392.length >= 2) {
            v388 = {
              name: v392[0].trim(),
              status: v392[1].trim()
            };
          }
        }
        if (!v388) {
          const v393 = v390.match(/Set\s+status\s+([\w\s]+)\s+for\s+student\s+ID\s+([a-zA-Z0-9-]+)/i);
          if (v393) {
            const v394 = v393[1].trim();
            const v395 = v393[2].trim();
            const v396 = allStudents.find(v398 => String(v398.id) === String(v395));
            const v397 = v396 ? v396.name : "Student (" + v395.substring(0, 8) + ")";
            v388 = {
              name: v397,
              status: v394
            };
          }
        }
      }
      if (v388) {
        if (v370 && v370.action === v387.action && v370.teacher_name === v387.teacher_name && new Date(v370.created_at) - new Date(v387.created_at) < 600000) {
          v370.students.push(v388);
        } else {
          if (v370) {
            v369.push(v370);
          }
          v370 = {
            ...v387,
            isGroup: true,
            students: [v388]
          };
        }
      } else {
        if (v370) {
          v369.push(v370);
          v370 = null;
        }
        v369.push(v387);
      }
    });
    if (v370) {
      v369.push(v370);
    }
    v369.sort((v399, v400) => new Date(v400.created_at) - new Date(v399.created_at));
    let v371 = "<h4 style=\"margin-bottom:0.5rem;font-size:0.9rem;\">Recent Activity</h4>";
    if (v369.length === 0) {
      v371 += "<p style=\"color:var(--text-muted);font-size:0.8rem;\">No recent activities.</p>";
    } else {
      v371 += "<div style=\"max-height:220px;overflow-y:auto;border: 1px solid #f1f5f9; border-radius: 6px; padding: 0 0.5rem; display:flex; flex-direction:column; gap:0.15rem;\">";
      v369.slice(0, 10).forEach((v401, v402) => {
        let v403 = "";
        const v404 = String(v401.action).toLowerCase();
        if (v401.isGroup) {
          const v405 = {
            Done: [],
            "Not Done": [],
            Incomplete: [],
            Partial: [],
            Absent: []
          };
          v401.students.forEach(v407 => {
            const v408 = v407.status;
            if (v408 === "Done") {
              v405.Done.push(v407.name);
            } else if (v408 === "Not Done") {
              v405["Not Done"].push(v407.name);
            } else if (v408 === "Incomplete" || v408 === "Partial") {
              v405.Partial.push(v407.name);
            } else if (v408 === "Absent") {
              v405.Absent.push(v407.name);
            } else {
              if (!v405[v408]) {
                v405[v408] = [];
              }
              v405[v408].push(v407.name);
            }
          });
          const v406 = [];
          if (v405.Done.length > 0) {
            v406.push("<div style=\"margin-bottom: 0.1rem;\"><span style=\"color:#10b981;font-weight:700;\">Done (" + v405.Done.length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(v405.Done.join(", ")) + "</span></div>");
          }
          if (v405["Not Done"].length > 0) {
            v406.push("<div style=\"margin-bottom: 0.1rem;\"><span style=\"color:#ef4444;font-weight:700;\">Not Done (" + v405["Not Done"].length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(v405["Not Done"].join(", ")) + "</span></div>");
          }
          if (v405.Partial.length > 0) {
            v406.push("<div style=\"margin-bottom: 0.1rem;\"><span style=\"color:#f59e0b;font-weight:700;\">Partial (" + v405.Partial.length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(v405.Partial.join(", ")) + "</span></div>");
          }
          if (v405.Absent.length > 0) {
            v406.push("<div style=\"margin-bottom: 0.1rem;\"><span style=\"color:var(--text-muted);font-weight:700;\">Absent (" + v405.Absent.length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(v405.Absent.join(", ")) + "</span></div>");
          }
          Object.keys(v405).forEach(v409 => {
            if (["Done", "Not Done", "Incomplete", "Partial", "Absent"].includes(v409)) {
              return;
            }
            if (v405[v409].length > 0) {
              v406.push("<div style=\"margin-bottom: 0.1rem;\"><span style=\"font-weight:700;\">" + escapeHtml(v409) + " (" + v405[v409].length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(v405[v409].join(", ")) + "</span></div>");
            }
          });
          v403 = "<div style=\"display:flex;flex-direction:column;gap:0.1rem;margin-top:0.2rem;font-size:0.75rem;line-height:1.3;\">" + v406.join("") + "</div>";
        } else {
          let v410 = v401.details || "";
          if (v404.includes("homework") && v404.includes("track") && v410.includes("student ID")) {
            const v411 = v410.match(/Set\s+status\s+([\w\s]+)\s+for\s+student\s+ID\s+([a-zA-Z0-9-]+)/i);
            if (v411) {
              const v412 = v411[1].trim();
              const v413 = v411[2].trim();
              const v414 = allStudents.find(v416 => String(v416.id) === String(v413));
              const v415 = v414 ? v414.name : "Student (" + v413.substring(0, 8) + ")";
              v410 = v415 + ": " + v412;
            }
          }
          v403 = "<div style=\"color:var(--text-muted);margin-top:0.2rem;\">" + escapeHtml(v410) + "</div>";
        }
        v371 += "\n                    <div style=\"padding:0.5rem 0;font-size:0.8rem;" + (v402 < Math.min(v369.length, 10) - 1 ? "border-bottom:1px solid #f1f5f9;" : "") + "\">\n                        <span style=\"color:var(--text-muted);float:right;\">" + timeAgo(v401.created_at) + "</span>\n                        <strong>" + escapeHtml(v401.action) + "</strong>\n                        " + v403 + "\n                    </div>\n                ";
      });
      v371 += "</div>";
    }
    const v372 = "\n            <div class=\"modal-handle\"></div>\n            <p class=\"modal-title\" style=\"margin-bottom:1rem;font-size:1.1rem;color:var(--primary);\">" + escapeHtml(v354) + "</p>\n            " + v364 + "\n            " + v367 + "\n            " + v371 + "\n            <button class=\"btn btn-primary btn-block\" style=\"margin-top:1.5rem;\" onclick=\"closeModal()\"><i data-lucide=\"check-circle\"></i> Close</button>\n        ";
    openModal(v372);
  } catch (v417) {
    console.error("viewTeacherDetail error", v417);
    openModal("<div class=\"modal-handle\"></div><p style=\"text-align:center;color:var(--error);padding:2rem;\">Failed to load details.</p><button class=\"btn btn-primary btn-block\" onclick=\"closeModal()\">Close</button>");
  }
};
window.loadActivityLog = async function (v418 = false, v419 = undefined) {
  const v420 = document.getElementById("activity-feed");
  const v421 = document.getElementById("activity-summary");
  if (!v420 || !v421) {
    return;
  }
  if (v419 !== undefined) {
    selectedActivityTeacherId = v419;
  }
  const v422 = document.getElementById("activity-date-filter")?.value?.trim() || "";
  const v423 = Date.now();
  const v424 = "admin_activity_" + (v422 || (selectedActivityTeacherId ? "7d" : "today")) + "_" + (selectedActivityTeacherId || "all");
  if (!v418 && lastFetch[v424] && v423 - lastFetch[v424] < 60000 && activityCache[v424]) {
    console.log("Using cached activity log");
    v421.innerHTML = activityCache[v424].summaryHtml;
    v420.innerHTML = activityCache[v424].feedHtml;
    if (window.lucide) {
      lucide.createIcons();
    }
    return;
  }
  try {
    v420.innerHTML = "<div style=\"text-align:center;padding:2rem;color:var(--text-muted)\">Loading activity...</div>";

    // Ensure teachers and students caches are available
    if (!allTeachers || allTeachers.length === 0) {
      try {
        const { data: tData } = await v1.from("profiles").select("*").eq("role", "teacher").order("full_name");
        allTeachers = tData || [];
      } catch (err) {
        console.warn("Failed to load teachers in activity log:", err);
      }
    }
    if (!allStudents || allStudents.length === 0) {
      try {
        const { data: sData } = await v1.from("students").select("id, name, class, roll, parents, mobile");
        allStudents = sortStudentsList(sData || []);
      } catch (err) {
        console.warn("Failed to load students cache in activity log:", err);
      }
    }

    // Refresh teacher filter dropdown
    const teacherFilterEl = document.getElementById("activity-teacher-filter");
    if (teacherFilterEl) {
      teacherFilterEl.innerHTML = "<option value=\"\">All Teachers</option>" + allTeachers.map(t => "<option value=\"" + t.id + "\">" + escapeHtml(t.full_name) + "</option>").join("");
      teacherFilterEl.value = selectedActivityTeacherId;
    }

    const selectedTeacher = allTeachers.find(t => t.id === selectedActivityTeacherId);
    const teacherName = selectedTeacher ? selectedTeacher.full_name : "";

    // Helper: format and group homework tracking records
    function formatAndGroupActivities(logs) {
      const grouped = [];
      let curGroup = null;
      logs.forEach(log => {
        let parsedStudent = null;
        const actLower = String(log.action).toLowerCase();
        const det = log.details || "";
        if ((actLower.includes("homework") && actLower.includes("track")) || det.includes(":") || det.includes("student ID")) {
          if (det.includes(":")) {
            const parts = det.split(":");
            if (parts.length >= 2) {
              parsedStudent = { name: parts[0].trim(), status: parts[1].trim() };
            }
          }
          if (!parsedStudent) {
            const m = det.match(/Set\s+status\s+([\w\s]+)\s+for\s+student\s+ID\s+([a-zA-Z0-9-]+)/i);
            if (m) {
              const st = allStudents.find(s => String(s.id) === String(m[2].trim()));
              parsedStudent = { name: st ? st.name : "Student (" + m[2].trim().substring(0, 8) + ")", status: m[1].trim() };
            }
          }
        }
        if (parsedStudent) {
          if (curGroup && curGroup.action === log.action && curGroup.teacher_name === log.teacher_name && new Date(curGroup.created_at) - new Date(log.created_at) < 600000) {
            curGroup.students.push(parsedStudent);
          } else {
            if (curGroup) grouped.push(curGroup);
            curGroup = { ...log, isGroup: true, students: [parsedStudent] };
          }
        } else {
          if (curGroup) {
            grouped.push(curGroup);
            curGroup = null;
          }
          grouped.push(log);
        }
      });
      if (curGroup) grouped.push(curGroup);
      return grouped;
    }

    // Helper: render activity cards
    function renderActivityCards(feedItems) {
      if (feedItems.length === 0) {
        return "<div class=\"empty-state\"><i data-lucide=\"activity\" style=\"width:48px;height:48px;color:var(--text-muted);opacity:0.3\"></i><p>No activity records found.</p></div>";
      }
      return feedItems.map(item => {
        let borderCol = "var(--primary)";
        let iconName = "activity";
        const actLower = String(item.action).toLowerCase();
        if (actLower.includes("attendance")) {
          borderCol = "#10b981";
          iconName = "calendar-check";
        } else if (actLower.includes("homework")) {
          borderCol = "#3b82f6";
          iconName = "book-open";
        } else if (actLower.includes("student")) {
          borderCol = "#f59e0b";
          iconName = "user-check";
        } else if (actLower.includes("cas") || actLower.includes("rubric") || actLower.includes("mark")) {
          borderCol = "#8b5cf6";
          iconName = "award";
        } else if (actLower.includes("routine")) {
          borderCol = "#06b6d4";
          iconName = "clock";
        } else if (actLower.includes("leave")) {
          borderCol = "#ec4899";
          iconName = "file-text";
        }

        let detailContent = "";
        if (item.isGroup) {
          const cat = { Done: [], "Not Done": [], Partial: [], Absent: [] };
          item.students.forEach(st => {
            const s = st.status;
            if (s === "Done") cat.Done.push(st.name);
            else if (s === "Not Done") cat["Not Done"].push(st.name);
            else if (s === "Incomplete" || s === "Partial") cat.Partial.push(st.name);
            else if (s === "Absent") cat.Absent.push(st.name);
            else {
              if (!cat[s]) cat[s] = [];
              cat[s].push(st.name);
            }
          });
          const lines = [];
          if (cat.Done.length > 0) lines.push("<div style=\"margin-bottom:0.15rem;\"><span style=\"color:#10b981;font-weight:700;\">Done (" + cat.Done.length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(cat.Done.join(", ")) + "</span></div>");
          if (cat["Not Done"].length > 0) lines.push("<div style=\"margin-bottom:0.15rem;\"><span style=\"color:#ef4444;font-weight:700;\">Not Done (" + cat["Not Done"].length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(cat["Not Done"].join(", ")) + "</span></div>");
          if (cat.Partial.length > 0) lines.push("<div style=\"margin-bottom:0.15rem;\"><span style=\"color:#f59e0b;font-weight:700;\">Partial (" + cat.Partial.length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(cat.Partial.join(", ")) + "</span></div>");
          if (cat.Absent.length > 0) lines.push("<div style=\"margin-bottom:0.15rem;\"><span style=\"color:var(--text-muted);font-weight:700;\">Absent (" + cat.Absent.length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(cat.Absent.join(", ")) + "</span></div>");
          Object.keys(cat).forEach(k => {
            if (["Done", "Not Done", "Incomplete", "Partial", "Absent"].includes(k)) return;
            if (cat[k].length > 0) lines.push("<div style=\"margin-bottom:0.15rem;\"><span style=\"font-weight:700;\">" + escapeHtml(k) + " (" + cat[k].length + "):</span> <span style=\"color:var(--text-main);\">" + escapeHtml(cat[k].join(", ")) + "</span></div>");
          });
          detailContent = "<div style=\"display:flex;flex-direction:column;gap:0.15rem;margin-top:0.35rem;font-size:0.78rem;line-height:1.4;\">" + lines.join("") + "</div>";
        } else {
          let detText = item.details || "";
          if (actLower.includes("homework") && actLower.includes("track") && detText.includes("student ID")) {
            const m = detText.match(/Set\s+status\s+([\w\s]+)\s+for\s+student\s+ID\s+([a-zA-Z0-9-]+)/i);
            if (m) {
              const st = allStudents.find(s => String(s.id) === String(m[2].trim()));
              detText = (st ? st.name : "Student (" + m[2].trim().substring(0, 8) + ")") + ": " + m[1].trim();
            }
          }
          detailContent = "<div style=\"font-size:0.8rem;color:var(--text-muted);margin-top:0.25rem;\">" + escapeHtml(detText) + "</div>";
        }

        const dateBadge = item.created_at ? formatDateLabel(item.created_at) : "";
        const timeBadge = item.created_at ? timeAgo(item.created_at) : "";

        return `
          <div class="card" style="margin-bottom:0.75rem; padding:1rem; border-left: 4px solid ${borderCol};">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 0.35rem;">
                  <span style="display:inline-flex; align-items:center; gap:0.35rem; font-weight:700; font-size:0.9rem; color: var(--primary);">
                      <i data-lucide="${iconName}" style="width:15px;height:15px;color:${borderCol};"></i>
                      ${escapeHtml(item.teacher_name || "Teacher")}
                  </span>
                  <div style="display:flex; align-items:center; gap:0.4rem;">
                      ${dateBadge ? `<span style="font-size:0.72rem; color:var(--text-muted); background:#f8fafc; padding:0.15rem 0.45rem; border-radius:4px; border:1px solid #f1f5f9;">📅 ${dateBadge}</span>` : ""}
                      <span style="font-size:0.7rem; color:var(--text-muted);">${timeBadge}</span>
                  </div>
              </div>
              <div style="font-weight:600; font-size:0.85rem; margin-bottom: 0.2rem; color:var(--text-main);">${escapeHtml(item.action)}</div>
              ${detailContent}
          </div>
        `;
      }).join("");
    }

    // BRANCH 1: SPECIFIC TEACHER IS SELECTED -> LAST 7 DAYS ACTIVITY DETAIL
    if (selectedActivityTeacherId) {
      const now = new Date();
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(now.getDate() - 6);
      sevenDaysAgo.setHours(0, 0, 0, 0);
      const sevenDaysAgoIso = sevenDaysAgo.toISOString();
      const sevenDaysAgoDate = sevenDaysAgoIso.split("T")[0];

      let explicitDateAd = "";
      if (v422) {
        if (window.NepaliFunctions) {
          explicitDateAd = window.NepaliFunctions.BS2AD(v422, "YYYY-MM-DD", "YYYY-MM-DD") || v422;
        } else {
          explicitDateAd = v422;
        }
      }

      let actQuery = v1.from("teacher_activity").select("*").order("created_at", { ascending: false }).limit(300);
      if (explicitDateAd) {
        actQuery = actQuery.gte("created_at", explicitDateAd + "T00:00:00.000Z").lte("created_at", explicitDateAd + "T23:59:59.999Z");
      } else {
        actQuery = actQuery.gte("created_at", sevenDaysAgoIso);
      }

      if (teacherName) {
        actQuery = actQuery.or(`teacher_id.eq.${selectedActivityTeacherId},teacher_name.eq.${teacherName}`);
      } else {
        actQuery = actQuery.eq("teacher_id", selectedActivityTeacherId);
      }

      let attQuery = v1.from("attendance").select("date, teacher_id, students(class)");
      let hwQuery = v1.from("homework").select("*");
      if (explicitDateAd) {
        attQuery = attQuery.eq("date", explicitDateAd);
        hwQuery = hwQuery.eq("date", explicitDateAd);
      } else {
        attQuery = attQuery.gte("date", sevenDaysAgoDate);
        hwQuery = hwQuery.gte("date", sevenDaysAgoDate);
      }

      const [{ data: actData, error: actErr }, { data: attData }, { data: hwData }] = await Promise.all([
        actQuery,
        attQuery,
        hwQuery
      ]);

      if (actErr) throw actErr;
      const rawLogs = actData || [];
      const teacherAtt = (attData || []).filter(a => a.teacher_id === selectedActivityTeacherId);
      const teacherHw = (hwData || []).filter(h => h.teacher_id === selectedActivityTeacherId);

      const actionsCount = rawLogs.length;
      const daysActive = new Set(rawLogs.map(l => (l.created_at || "").split("T")[0]).filter(Boolean)).size;
      const hwCount = teacherHw.length;
      const classesMarked = new Set(teacherAtt.map(a => a.students?.class).filter(Boolean)).size;

      // 7-day stat pills for selected teacher
      v421.innerHTML = `
        <div class="stat-pill" style="flex:1">
            <i data-lucide="activity" style="width:16px;height:16px;color:var(--primary);margin-right:0.25rem;"></i>
            <div><div class="num">${actionsCount}</div><div class="lbl">Actions (Last 7 Days)</div></div>
        </div>
        <div class="stat-pill" style="flex:1">
            <i data-lucide="calendar-check" style="width:16px;height:16px;color:var(--primary);margin-right:0.25rem;"></i>
            <div><div class="num">${daysActive} / 7</div><div class="lbl">Days Active</div></div>
        </div>
        <div class="stat-pill" style="flex:1">
            <i data-lucide="book-open" style="width:16px;height:16px;color:var(--primary);margin-right:0.25rem;"></i>
            <div><div class="num">${hwCount}</div><div class="lbl">HW Given (Last 7 Days)</div></div>
        </div>
        <div class="stat-pill" style="flex:1">
            <i data-lucide="users" style="width:16px;height:16px;color:var(--primary);margin-right:0.25rem;"></i>
            <div><div class="num">${classesMarked}</div><div class="lbl">Classes Marked</div></div>
        </div>
      `;

      // Group and sort: latest at first, oldest at last
      const groupedLogs = formatAndGroupActivities(rawLogs);
      groupedLogs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      let feedHeader = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem;">
            <h3 style="margin:0;font-size:1rem;color:var(--text-main);font-weight:700;">
                ${escapeHtml(teacherName)}'s Activity Detail ${explicitDateAd ? `(${formatDateLabel(explicitDateAd)})` : "(Last 7 Days)"}
            </h3>
            <span style="font-size:0.72rem;color:var(--text-muted);background:#f1f5f9;padding:0.2rem 0.6rem;border-radius:999px;">Latest at First</span>
        </div>
      `;

      v420.innerHTML = feedHeader + renderActivityCards(groupedLogs);

    } else {
      // BRANCH 2: SPECIFIC TEACHER IS NOT SELECTED -> DO AS PREVIOUSLY (TODAY'S OVERVIEW)
      const todayLocal = window.getLocalToday ? window.getLocalToday() : new Date().toISOString().split("T")[0];
      const dateVal = v422 || todayLocal;
      let dateAd = dateVal;
      if (window.NepaliFunctions) {
        dateAd = window.NepaliFunctions.BS2AD(dateVal, "YYYY-MM-DD", "YYYY-MM-DD") || dateVal;
      }

      let actQuery = v1.from("teacher_activity").select("*").order("created_at", { ascending: false }).limit(200);
      if (dateAd) {
        actQuery = actQuery.gte("created_at", dateAd + "T00:00:00.000Z").lte("created_at", dateAd + "T23:59:59.999Z");
      }

      const [{ data: actData, error: actErr }, { data: attData, error: attErr }, { data: hwData, error: hwErr }] = await Promise.all([
        actQuery,
        v1.from("attendance").select("date, students(class)").eq("date", dateAd),
        v1.from("homework").select("*").eq("date", dateAd)
      ]);

      if (actErr) throw actErr;
      if (attErr) throw attErr;
      if (hwErr) throw hwErr;

      const rawLogs = actData || [];
      const attList = attData || [];
      const hwList = hwData || [];

      const classesSet = new Set();
      attList.forEach(a => { if (a.students?.class) classesSet.add(a.students.class); });
      const classesCount = classesSet.size;
      const hwCount = hwList.length;
      const todaysLogs = rawLogs.filter(l => (l.created_at || "").startsWith(dateAd));
      const teachersActiveCount = new Set(todaysLogs.map(l => l.teacher_name).filter(Boolean)).size;

      // Previous stat pills
      v421.innerHTML = `
        <div class="stat-pill" style="flex:1">
            <i data-lucide="calendar-check" style="width:16px;height:16px;color:var(--primary);margin-right:0.25rem;"></i>
            <div><div class="num">${classesCount}</div><div class="lbl">Classes Marked</div></div>
        </div>
        <div class="stat-pill" style="flex:1">
            <i data-lucide="book-open" style="width:16px;height:16px;color:var(--primary);margin-right:0.25rem;"></i>
            <div><div class="num">${hwCount}</div><div class="lbl">HW Given</div></div>
        </div>
        <div class="stat-pill" style="flex:1">
            <i data-lucide="users" style="width:16px;height:16px;color:var(--primary);margin-right:0.25rem;"></i>
            <div><div class="num">${teachersActiveCount}</div><div class="lbl">Teachers Active</div></div>
        </div>
      `;

      // Teacher action map for today
      const teacherMap = {};
      todaysLogs.forEach(l => {
        const tn = l.teacher_name;
        if (!tn) return;
        if (!teacherMap[tn]) {
          const tObj = allTeachers.find(t => t.full_name === tn);
          teacherMap[tn] = { id: tObj ? tObj.id : "", count: 0, lastAction: l.created_at };
        }
        teacherMap[tn].count++;
        if (new Date(l.created_at) > new Date(teacherMap[tn].lastAction)) {
          teacherMap[tn].lastAction = l.created_at;
        }
      });

      let cardsGrid = "<div style=\"display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:1.5rem;\">";
      if (Object.keys(teacherMap).length === 0) {
        cardsGrid += "<div style=\"grid-column:1/-1;text-align:center;padding:1rem;color:var(--text-muted);font-size:0.9rem;\">No teacher activity recorded for today.</div>";
      } else {
        Object.entries(teacherMap).forEach(([tn, info]) => {
          if (!info) return;
          cardsGrid += `
            <div class="card" onclick="window.loadActivityLog(true, '${escapeHtml(info.id)}')" style="cursor:pointer;padding:1rem;">
                <div style="font-weight:700;color:var(--primary);margin-bottom:0.25rem;">${escapeHtml(tn)}</div>
                <div style="font-size:0.8rem;color:var(--text-muted);display:flex;justify-content:space-between;">
                    <span>${info.count} actions today</span>
                    <span>${timeAgo(info.lastAction)}</span>
                </div>
            </div>
          `;
        });
      }
      cardsGrid += "</div>";

      // Group and sort feed: latest at first, oldest at last
      const groupedLogs = formatAndGroupActivities(rawLogs);
      groupedLogs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      let feedHeader = "<h3 style=\"margin-bottom:0.75rem;font-size:1rem;\">Recent Activity Feed</h3>";
      v420.innerHTML = cardsGrid + feedHeader + renderActivityCards(groupedLogs);
    }

    if (window.lucide) {
      lucide.createIcons();
    }
    activityCache[v424] = {
      summaryHtml: v421.innerHTML,
      feedHtml: v420.innerHTML
    };
    lastFetch[v424] = v423;
  } catch (err) {
    console.error("Activity log error:", err);
    v420.innerHTML = "<p style=\"text-align:center; padding:2rem; color:var(--error)\">Error loading logs: " + err.message + "</p>";
  }
};
const style = document.createElement("style");
style.textContent = "\n    .tab-content { display: none; }\n    .tab-content.active { display: block; animation: slideUp 0.25s ease-out forwards; }\n";
document.head.appendChild(style);
window.renderAdminDashboard = async function (v503 = false) {
  const v504 = document.getElementById("dashboard-content");
  if (!v504) {
    return;
  }
  const v505 = Date.now();
  const v506 = "admin_dashboard";
  if (!v503 && lastFetch[v506] && v505 - lastFetch[v506] < 60000) {
    if (v504.innerHTML && v504.innerHTML.includes("Welcome, Admin")) {
      return;
    }
  }
  v504.innerHTML = "<div style=\"text-align:center;padding:2rem;color:var(--text-muted)\">Loading dashboard...</div>";
  try {
    const v507 = window.getLocalToday ? window.getLocalToday() : new Date().toISOString().split("T")[0];
    let v508 = v507;
    if (window.NepaliFunctions) {
      v508 = window.NepaliFunctions.BS2AD(v507, "YYYY-MM-DD", "YYYY-MM-DD") || v507;
    }
    const [v509, v510] = await Promise.all([v1.from("students").select("*", {
      count: "exact",
      head: true
    }), v1.from("attendance").select("student_id, status, students(name, roll, class)").eq("date", v508)]);
    if (v509.error) {
      throw v509.error;
    }
    if (v510.error) {
      throw v510.error;
    }
    const v511 = v509.count || 0;
    const v512 = v510.data || [];
    let v513 = 0;
    let v514 = 0;
    let v515 = 0;
    const v516 = [];
    v512.forEach(v521 => {
      if (v521.status === "P" || v521.status === "Present") {
        v513++;
      } else if (v521.status === "A" || v521.status === "Absent") {
        v514++;
        if (v521.students) {
          v516.push({
            id: v521.student_id,
            name: v521.students.name,
            roll: v521.students.roll,
            class: v521.students.class
          });
        }
      } else if (v521.status === "L" || v521.status === "Late") {
        v515++;
      }
    });
    let v517 = window._cachedTopAbsences || [];
    const v518 = Date.now();
    if (v503 || !window._cachedTopAbsences || v518 - (lastFetch.admin_absences || 0) > 300000) {
      const v522 = new Date(v518 - 5184000000).toISOString().split("T")[0];
      const {
        data: v523,
        error: v524
      } = await v1.from("attendance").select("student_id, students(name, roll, class)").eq("status", "A").gte("date", v522);
      if (v524) {
        throw v524;
      }
      const v525 = {};
      (v523 || []).forEach(v526 => {
        if (!v526.students) {
          return;
        }
        const v527 = String(v526.student_id);
        if (!v525[v527]) {
          v525[v527] = {
            name: v526.students.name,
            class: v526.students.class,
            roll: v526.students.roll,
            count: 0
          };
        }
        v525[v527].count++;
      });
      v517 = Object.values(v525).sort((v528, v529) => v529.count - v528.count).slice(0, 20);
      window._cachedTopAbsences = v517;
      lastFetch.admin_absences = v518;
    }
    lastFetch[v506] = v518;
    const v519 = formatDateLabel(getLocalToday());
    let v520 = "\n            <div style=\"display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:1rem;\">\n                <div>\n                    <h2 style=\"margin-bottom:0.25rem; display: flex; align-items: center; gap: 0.5rem;\">\n                        Welcome, Admin\n                        <button class=\"btn btn-icon\" onclick=\"window.loadInitialData(true)\" title=\"Force Refresh Data\" style=\"padding: 4px; height: auto; width: auto; background: transparent; border: none; cursor: pointer;\">\n                            <i data-lucide=\"refresh-cw\" style=\"width:16px;height:16px; color: var(--text-muted);\"></i>\n                        </button>\n                    </h2>\n                    <p style=\"color:var(--text-muted);font-size:0.85rem;\">" + escapeHtml(v519) + "</p>\n                </div>\n                <button class=\"btn btn-secondary btn-icon\" onclick=\"exportAllData()\" title=\"Export All Data\" style=\"background:#e0e7ff;color:var(--primary);\">\n                    <i data-lucide=\"download\" style=\"width:20px;height:20px;\"></i>\n                </button>\n            </div>\n\n            <div style=\"display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:1.5rem;\">\n                <div class=\"card\" style=\"padding:1rem;background:#eff6ff;color:#1e3a8a;border:none;\">\n                    <div style=\"display:flex;align-items:center;gap:0.5rem;margin-bottom:0.5rem;\">\n                        <i data-lucide=\"users\" style=\"width:20px;height:20px;\"></i>\n                        <span style=\"font-size:0.8rem;font-weight:600;text-transform:uppercase;\">Total Students</span>\n                    </div>\n                    <div style=\"font-size:1.8rem;font-weight:800;\">" + v511 + "</div>\n                </div>\n                <div class=\"card\" style=\"padding:1rem;background:#dcfce7;color:#14532d;border:none;\">\n                    <div style=\"display:flex;align-items:center;gap:0.5rem;margin-bottom:0.5rem;\">\n                        <i data-lucide=\"user-check\" style=\"width:20px;height:20px;\"></i>\n                        <span style=\"font-size:0.8rem;font-weight:600;text-transform:uppercase;\">Present</span>\n                    </div>\n                    <div style=\"font-size:1.8rem;font-weight:800;\">" + v513 + "</div>\n                </div>\n                <div class=\"card\" style=\"padding:1rem;background:#fee2e2;color:#7f1d1d;border:none;\">\n                    <div style=\"display:flex;align-items:center;gap:0.5rem;margin-bottom:0.5rem;\">\n                        <i data-lucide=\"user-x\" style=\"width:20px;height:20px;\"></i>\n                        <span style=\"font-size:0.8rem;font-weight:600;text-transform:uppercase;\">Absent</span>\n                    </div>\n                    <div style=\"font-size:1.8rem;font-weight:800;\">" + v514 + "</div>\n                </div>\n                <div class=\"card\" style=\"padding:1rem;background:#ffedd5;color:#7c2d12;border:none;\">\n                    <div style=\"display:flex;align-items:center;gap:0.5rem;margin-bottom:0.5rem;\">\n                        <i data-lucide=\"clock\" style=\"width:20px;height:20px;\"></i>\n                        <span style=\"font-size:0.8rem;font-weight:600;text-transform:uppercase;\">Late</span>\n                    </div>\n                    <div style=\"font-size:1.8rem;font-weight:800;\">" + v515 + "</div>\n                </div>\n            </div>\n\n            <h3 style=\"margin-bottom:0.75rem;font-size:1rem;\">Today's Absentees</h3>\n            <div class=\"att-card\" style=\"margin-bottom:1.5rem;\">\n                " + (v516.length === 0 ? "<div style=\"padding:1rem;text-align:center;color:var(--text-muted);font-size:0.9rem;\">All students present today.</div>" : v516.map(v530 => "\n                    <div class=\"att-row\">\n                        <div>\n                            <div class=\"att-name\">" + escapeHtml(v530.name) + "</div>\n                            <div class=\"att-roll\">Roll: " + v530.roll + "</div>\n                        </div>\n                        <div style=\"background:#fee2e2;color:#ef4444;padding:0.25rem 0.5rem;border-radius:4px;font-size:0.8rem;font-weight:700;\">\n                            " + escapeHtml(v530.class) + "\n                        </div>\n                    </div>").join("")) + "\n            </div>\n\n            <h3 style=\"margin-bottom:0.75rem;font-size:1rem;\">Term Absence Records (Last 60 Days)</h3>\n            <div style=\"overflow-x:auto;background:white;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,0.05);\">\n                " + (v517.length === 0 ? "<div style=\"padding:1rem;text-align:center;color:var(--text-muted);font-size:0.9rem;\">No absence records found.</div>" : "<table class=\"marks-table\">\n                        <thead>\n                            <tr>\n                                <th style=\"padding:0.65rem 0.75rem;\">Student Name</th>\n                                <th style=\"padding:0.65rem 0.75rem;\">Class</th>\n                                <th style=\"padding:0.65rem 0.75rem; text-align:center;\">Roll</th>\n                                <th style=\"padding:0.65rem 0.75rem; text-align:center;\">Times Absent</th>\n                            </tr>\n                        </thead>\n                        <tbody>\n                            " + v517.map(v531 => "\n                                <tr>\n                                    <td style=\"padding:0.6rem 0.75rem;\">" + escapeHtml(v531.name) + "</td>\n                                    <td style=\"padding:0.6rem 0.75rem; white-space:nowrap;\">" + escapeHtml(v531.class) + "</td>\n                                    <td style=\"padding:0.6rem 0.75rem; text-align:center; white-space:nowrap;\">" + escapeHtml(String(v531.roll)) + "</td>\n                                    <td style=\"padding:0.6rem 0.75rem; text-align:center; font-weight:700; color:var(--error);\">" + v531.count + "</td>\n                                </tr>\n                            ").join("") + "\n                        </tbody>\n                    </table>") + "\n            </div>\n        ";
    v504.innerHTML = v520;
    lucide.createIcons();
  } catch (v532) {
    console.error("Error rendering admin dashboard:", v532);
    v504.innerHTML = "<p style=\"text-align:center;padding:2rem;color:var(--error)\">Error loading dashboard: " + v532.message + "</p>";
  }
};
window.logout = logout;
window.exportAttendanceRangeExcel = async function () {
  const v533 = document.getElementById("report-att-class").value;
  const v534 = document.getElementById("report-att-start").value;
  const v535 = document.getElementById("report-att-end").value;
  if (!v534 || !v535) {
    toast("Please select both start and end dates");
    return;
  }
  try {
    toast("Fetching attendance data...");
    let v536 = v1.from("students").select("id, name, roll, class");
    if (v533) {
      v536 = v536.eq("class", v533);
    }
    const {
      data: v537
    } = await v536.order("class").order("roll");
    if (!v537 || v537.length === 0) {
      toast("No students found for this filter");
      return;
    }
    let v538 = v534;
    let v539 = v535;
    if (window.NepaliFunctions) {
      v538 = window.NepaliFunctions.BS2AD(v534, "YYYY-MM-DD", "YYYY-MM-DD") || v534;
      v539 = window.NepaliFunctions.BS2AD(v535, "YYYY-MM-DD", "YYYY-MM-DD") || v535;
    }
    let v540 = v1.from("attendance").select("student_id, date, status").gte("date", v538).lte("date", v539).limit(1000);
    const {
      data: v541
    } = await v540;
    const v542 = {};
    const v543 = new Set();
    (v541 || []).forEach(v548 => {
      if (!v542[v548.date]) {
        v542[v548.date] = {};
      }
      v542[v548.date][v548.student_id] = v548.status;
      v543.add(v548.date);
    });
    const v544 = [...v543].sort();
    const v545 = v537.map(v549 => {
      const v550 = {
        Roll: v549.roll,
        Name: v549.name,
        Class: v549.class
      };
      v544.forEach(v551 => {
        const v552 = formatDateLabel(v551);
        v550[v552] = v542[v551] ? v542[v551][v549.id] || "-" : "-";
      });
      return v550;
    });
    const v546 = XLSX.utils.json_to_sheet(v545);
    const v547 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(v547, v546, "Attendance");
    await window.saveExcel(v547, "Attendance_Report_" + (v533 || "All") + "_" + v534 + "_to_" + v535 + ".xlsx");
    toast("Export successful");
  } catch (v553) {
    console.error(v553);
    toast("Export failed");
  }
};
window.initNepaliReportsDropdowns = function () {
  const v554 = document.getElementById("report-nepali-att-year");
  const v555 = document.getElementById("report-nepali-att-month");
  if (!v554 || !v555) {
    return;
  }
  if (v554.children.length > 0) {
    return;
  }
  if (window.NepaliFunctions?.BS?.GetMonths && window.NepaliFunctions?.BS?.GetCurrentDate) {
    const v556 = window.NepaliFunctions.BS.GetMonths();
    v555.innerHTML = v556.map((v560, v561) => "<option value=\"" + (v561 + 1) + "\">" + v560 + "</option>").join("");
    const v557 = window.NepaliFunctions.BS.GetCurrentDate();
    const v558 = v557.year;
    let v559 = "";
    for (let v562 = 2080; v562 <= v558 + 1; v562++) {
      v559 += "<option value=\"" + v562 + "\" " + (v562 === v558 ? "selected" : "") + ">" + v562 + "</option>";
    }
    v554.innerHTML = v559;
    v555.value = v557.month;
  } else {
    const v563 = ["Baisakh", "Jestha", "Ashadh", "Shrawan", "Bhadra", "Ashoj", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"];
    v555.innerHTML = v563.map((v564, v565) => "<option value=\"" + (v565 + 1) + "\">" + v564 + "</option>").join("");
    v554.innerHTML = "<option value=\"2080\">2080</option><option value=\"2081\">2081</option><option value=\"2082\">2082</option><option value=\"2083\" selected>2083</option><option value=\"2084\">2084</option>";
  }
};
window.exportNepaliMonthlyAttendance = async function () {
  const v566 = document.getElementById("report-nepali-att-class").value;
  const v567 = document.getElementById("report-nepali-att-year");
  const v568 = document.getElementById("report-nepali-att-month");
  if (!v567 || !v568 || !v567.value || !v568.value) {
    toast("Please select both Year and Month");
    return;
  }
  const v569 = parseInt(v567.value);
  const v570 = parseInt(v568.value);
  try {
    toast("Fetching attendance data...");
    let v571 = v1.from("students").select("id, name, roll, class");
    if (v566) {
      v571 = v571.eq("class", v566);
    }
    const {
      data: v572
    } = await v571.order("class").order("roll");
    if (!v572 || v572.length === 0) {
      toast("No students found for this filter");
      return;
    }
    if (!window.NepaliFunctions) {
      toast("Nepali calendar functions are not available.");
      return;
    }
    const v573 = v587 => String(v587).padStart(2, "0");
    const v574 = v569 + "-" + v573(v570) + "-01";
    const v575 = window.NepaliFunctions.BS.GetDaysInMonth(v569, v570);
    const v576 = v569 + "-" + v573(v570) + "-" + v573(v575);
    const v577 = window.NepaliFunctions.BS2AD(v574, "YYYY-MM-DD", "YYYY-MM-DD");
    const v578 = window.NepaliFunctions.BS2AD(v576, "YYYY-MM-DD", "YYYY-MM-DD");
    let v579 = v1.from("attendance").select("student_id, date, status").gte("date", v577).lte("date", v578).limit(1000);
    const {
      data: v580
    } = await v579;
    const v581 = {};
    (v580 || []).forEach(v588 => {
      if (!v581[v588.date]) {
        v581[v588.date] = {};
      }
      v581[v588.date][v588.student_id] = v588.status;
    });
    const v582 = window.NepaliFunctions.BS.GetMonths();
    const v583 = v582[v570 - 1] || "Month-" + v570;
    const v584 = v572.map(v589 => {
      const v590 = {
        Roll: v589.roll,
        Name: v589.name,
        Class: v589.class
      };
      for (let v591 = 1; v591 <= v575; v591++) {
        const v592 = v569 + "-" + v573(v570) + "-" + v573(v591);
        const v593 = window.NepaliFunctions.BS2AD(v592, "YYYY-MM-DD", "YYYY-MM-DD");
        const v594 = "" + v573(v591);
        v590[v594] = v581[v593] ? v581[v593][v589.id] || "-" : "-";
      }
      return v590;
    });
    const v585 = XLSX.utils.json_to_sheet(v584);
    const v586 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(v586, v585, "Attendance");
    await window.saveExcel(v586, "Attendance_" + (v566 || "All") + "_" + v583 + "_" + v569 + ".xlsx");
    toast("Export successful");
  } catch (v595) {
    console.error(v595);
    toast("Export failed");
  }
};
window.exportHomeworkRangeExcel = async function () {
  const v596 = document.getElementById("report-hw-class").value;
  const v597 = document.getElementById("report-hw-start").value;
  const v598 = document.getElementById("report-hw-end").value;
  if (!v597 || !v598) {
    toast("Please select both start and end dates");
    return;
  }
  try {
    toast("Fetching homework data...");
    let v599 = v597;
    let v600 = v598;
    if (window.NepaliFunctions) {
      v599 = window.NepaliFunctions.BS2AD(v597, "YYYY-MM-DD", "YYYY-MM-DD") || v597;
      v600 = window.NepaliFunctions.BS2AD(v598, "YYYY-MM-DD", "YYYY-MM-DD") || v598;
    }
    let v601 = v1.from("homework").select("id, date, class, subject, task, due").gte("date", v599).lte("date", v600).limit(500);
    if (v596) {
      v601 = v601.eq("class", v596);
    }
    const {
      data: v602
    } = await v601.order("date", {
      ascending: false
    });
    if (!v602 || v602.length === 0) {
      toast("No homework found for this filter");
      return;
    }
    const v603 = v602.map(v609 => v609.id);
    const {
      data: v604
    } = await v1.from("hw_status").select("hw_id, status, students(name, roll, class)").in("hw_id", v603);
    const v605 = {};
    (v604 || []).forEach(v610 => {
      if (!v605[v610.hw_id]) {
        v605[v610.hw_id] = [];
      }
      v605[v610.hw_id].push(v610);
    });
    const v606 = v602.map(v611 => {
      const v612 = v605[v611.id] || [];
      const v613 = v612.filter(v616 => v616.status === "Done").map(v617 => v617.students?.name).join(", ");
      const v614 = v612.filter(v618 => v618.status === "Not Done").map(v619 => v619.students?.name).join(", ");
      const v615 = v612.filter(v620 => v620.status === "Incomplete").map(v621 => v621.students?.name).join(", ");
      return {
        Date: formatDateLabel(v611.date),
        Class: v611.class,
        Subject: v611.subject,
        Task: v611.task,
        Done: v613,
        Missed: v614,
        Partial: v615
      };
    });
    const v607 = XLSX.utils.json_to_sheet(v606);
    const v608 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(v608, v607, "Homework");
    await window.saveExcel(v608, "Homework_Report_" + (v596 || "All") + "_" + v597 + "_to_" + v598 + ".xlsx");
    toast("Export successful");
  } catch (v622) {
    console.error(v622);
    toast("Export failed");
  }
};
async function loadParents(v623 = false) {
  const v624 = "parents";
  const v625 = Date.now();
  if (!v623 && allParents.length > 0 && lastFetch[v624] && v625 - lastFetch[v624] < 60000) {
    return;
  }
  try {
    if (allParents.length === 0) {
      const v628 = localStorage.getItem("cache_parents");
      if (v628) {
        allParents = JSON.parse(v628);
        window.renderParents();
      }
    }
    const v626 = await window.fetchAllPaginated((s, e) => v1.from("profiles").select("id, full_name, assigned_classes, can_view_portal, can_view_marks, role").eq("role", "parent").range(s, e));
    const v627 = null;
    allParents = v626 || [];
    lastFetch[v624] = v625;
    localStorage.setItem("cache_parents", JSON.stringify(allParents));
    window.renderParents();
  } catch (v629) {
    console.error("Load parents error", v629);
  }
}
window.renderParents = function () {
  const v630 = document.getElementById("parents-list");
  if (!v630) {
    return;
  }
  const v631 = document.getElementById("parent-search")?.value.toLowerCase() || "";
  const v632 = document.getElementById("parent-class-filter")?.value || "";
  const v633 = allParents.filter(v634 => {
    let v635 = false;
    let v636 = false;
    let v637 = [];
    try {
      const v641 = typeof v634.assigned_classes === "string" ? JSON.parse(v634.assigned_classes) : v634.assigned_classes;
      if (Array.isArray(v641)) {
        v637 = v641;
      } else if (v641) {
        v637 = v641.studentIds || [];
      }
    } catch (v642) {}
    const v638 = (v634.full_name || "").toLowerCase().includes(v631);
    if (v637.length > 0) {
      v637.forEach(v643 => {
        const v644 = allStudents.find(v645 => v645.id === v643);
        if (v644) {
          if (v644.class === v632) {
            v635 = true;
          }
          if ((v644.name || "").toLowerCase().includes(v631)) {
            v636 = true;
          }
        }
      });
    }
    const v639 = !v632 || v635;
    const v640 = !v631 || v638 || v636;
    return v639 && v640;
  });
  if (v633.length === 0) {
    v630.innerHTML = "<div class=\"empty-state\"><p>No parent accounts found.</p></div>";
    return;
  }
  v630.innerHTML = v633.map(v646 => {
    let v647 = "No children linked";
    let v648 = false;
    let v_cas_visible = false;
    try {
      const v649 = typeof v646.assigned_classes === "string" ? JSON.parse(v646.assigned_classes) : v646.assigned_classes;
      let v650 = [];
      if (Array.isArray(v649)) {
        v650 = v649;
        v648 = v646.can_view_marks === true;
        v_cas_visible = true;
      } else if (v649) {
        v650 = v649.studentIds || [];
        v648 = v649.can_view_marks === true;
        v_cas_visible = v649.can_view_cas !== false;
      }
      if (v650.length > 0) {
        const v651 = v650.map(v652 => allStudents.find(v653 => v653.id === v652)?.name || "Unknown").filter(v654 => v654 !== "Unknown");
        if (v651.length > 0) {
          v647 = v651.join(", ");
        }
      }
    } catch (v655) {}
    return "\n            <div class=\"card\" style=\"position:relative; padding-right:3.5rem; transition: transform 0.1s active; cursor: default;\">\n                <div onclick=\"window.openEditParentForm('" + v646.id + "')\" style=\"cursor:pointer;\">\n                    <h3 style=\"color:var(--primary); margin-bottom:0.4rem;\">" + escapeHtml(v646.full_name) + "</h3>\n                    <p style=\"font-size:0.85rem; color:var(--text-main);\"><strong>Children:</strong> " + escapeHtml(v647) + "</p>\n                    <div style=\"margin-top:0.6rem; display:flex; gap:0.4rem; flex-wrap:wrap;\">\n                        <span class=\"badge " + (v646.can_view_portal ? "badge-success" : "badge-error") + "\">" + (v646.can_view_portal ? "Portal: On" : "Portal: Off") + "</span>\n                        <span class=\"badge " + (v648 ? "badge-success" : "badge-warning") + "\" style=\"background:" + (v648 ? "" : "#fff7ed") + "; color:" + (v648 ? "" : "#c2410c") + ";\">" + (v648 ? "Marks: Visible" : "Marks: Hidden") + "</span>\n                        <span class=\"badge " + (v_cas_visible ? "badge-success" : "badge-warning") + "\" style=\"background:" + (v_cas_visible ? "" : "#fee2e2") + "; color:" + (v_cas_visible ? "" : "#b91c1c") + ";\">" + (v_cas_visible ? "CAS: Visible" : "CAS: Hidden") + "</span>\n                    </div>\n                </div>\n                \n                <div style=\"position:absolute; top:50%; right:1rem; transform:translateY(-50%); display:flex; flex-direction:column; gap:0.5rem;\">\n                    <button class=\"btn btn-icon\" onclick=\"window.openEditParentForm('" + v646.id + "')\" \n                        style=\"color:var(--primary); background:var(--primary-light); width:36px; height:36px; padding:0; border:none; border-radius:50%;\">\n                        <i data-lucide=\"edit-3\" style=\"width:18px; height:18px;\"></i>\n                    </button>\n                    <button class=\"btn btn-icon\" onclick=\"window.deleteParent('" + v646.id + "')\" \n                        style=\"color:var(--error); background:var(--error-light); width:36px; height:36px; padding:0; border:none; border-radius:50%;\">\n                        <i data-lucide=\"trash-2\" style=\"width:18px; height:18px;\"></i>\n                    </button>\n                </div>\n            </div>\n        ";
  }).join("");
  lucide.createIcons();
};
window.openAddParentForm = function () {
  const v656 = "\n        <div class=\"modal-title\">Add New Parent Account</div>\n        <form id=\"add-parent-form\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">Full Name</label>\n                <input type=\"text\" name=\"full_name\" class=\"form-input\" required placeholder=\"e.g. John Doe\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Email Address</label>\n                <input type=\"email\" name=\"email\" class=\"form-input\" required placeholder=\"parent@example.com\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Password</label>\n                <input type=\"password\" name=\"password\" class=\"form-input\" required minlength=\"6\" placeholder=\"Min 6 characters\">\n            </div>\n            <div style=\"display:flex; gap:0.5rem; margin-top:1.5rem;\">\n                <button type=\"submit\" class=\"btn btn-primary\" style=\"flex:1;\">Create Parent</button>\n                <button type=\"button\" class=\"btn btn-ghost\" onclick=\"window.closeModal()\" style=\"flex:1;\">Cancel</button>\n            </div>\n        </form>\n    ";
  openModal(v656);
  document.getElementById("add-parent-form").addEventListener("submit", async v657 => {
    v657.preventDefault();
    const v658 = new FormData(v657.target);
    const v659 = Object.fromEntries(v658);
    const v660 = v657.target.querySelector("button[type=\"submit\"]");
    v660.disabled = true;
    v660.innerHTML = "<div class=\"spinner\" style=\"width:14px;height:14px;\"></div> Creating...";
    toast("Creating user...");
    try {
      const {
        data: v661
      } = await v1.auth.getSession();
      const v662 = v661?.session?.access_token;
      const v663 = await fetch("https://rfcrnvomvfgermqbtilp.supabase.co/functions/v1/create-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + v662
        },
        body: JSON.stringify({
          action: "create",
          email: v659.email,
          password: v659.password,
          full_name: v659.full_name,
          role: "parent"
        })
      });
      const v664 = await v663.json();
      if (!v663.ok) {
        throw new Error(v664.error || v664.message || "Failed to create parent");
      }
      toast("Parent account created successfully!");
      closeModal();
      await loadParents(true);
    } catch (v665) {
      toast("Error: " + v665.message);
      v660.disabled = false;
      v660.innerText = "Create Parent";
    }
  });
};
window.openEditParentForm = function (v666) {
  const v667 = allParents.find(v671 => v671.id === v666);
  if (!v667) {
    return;
  }
  let v668 = [];
  let v669 = false;
  let v_cas_checked = false;
  try {
    const v672 = typeof v667.assigned_classes === "string" ? JSON.parse(v667.assigned_classes) : v667.assigned_classes;
    if (Array.isArray(v672)) {
      v668 = v672;
      v669 = v667.can_view_marks === true;
      v_cas_checked = true;
    } else if (v672) {
      v668 = v672.studentIds || [];
      v669 = v672.can_view_marks === true;
      v_cas_checked = v672.can_view_cas !== false;
    }
  } catch (v673) {}
  const v670 = "\n        <div class=\"modal-title\">Edit Parent: " + escapeHtml(v667.full_name) + "</div>\n        <form id=\"edit-parent-form\">\n            <div class=\"form-group\" style=\"background:#f1f5f9; padding:1rem; border-radius:0.75rem; margin-bottom:1rem;\">\n                <label style=\"display:flex; justify-content:space-between; align-items:center; cursor:pointer; font-weight:700; color:var(--primary);\">\n                    Grant Portal Access\n                    <input type=\"checkbox\" name=\"can_view_portal\" " + (v667.can_view_portal ? "checked" : "") + " style=\"width:20px; height:20px;\">\n                </label>\n                <p style=\"font-size:0.7rem; color:var(--text-muted); margin-top:0.3rem;\">If enabled, this parent can log in to view their child's records.</p>\n            </div>\n\n            <div class=\"form-group\" style=\"background:#fff7ed; padding:1rem; border-radius:0.75rem; margin-bottom:1rem; border:1px solid #fed7aa;\">\n                <label style=\"display:flex; justify-content:space-between; align-items:center; cursor:pointer; font-weight:700; color:#c2410c;\">\n                    Allow Marks Visibility\n                    <input type=\"checkbox\" name=\"can_view_marks\" " + (v669 ? "checked" : "") + " style=\"width:20px; height:20px;\">\n                </label>\n                <p style=\"font-size:0.7rem; color:var(--text-muted); margin-top:0.3rem;\">If enabled, the parent can see their child's academic marks. Keep disabled to hide marks until results are released.</p>\n            </div>\n\n            <div class=\"form-group\" style=\"background:#ecfdf5; padding:1rem; border-radius:0.75rem; margin-bottom:1rem; border:1px solid #a7f3d0;\">\n                <label style=\"display:flex; justify-content:space-between; align-items:center; cursor:pointer; font-weight:700; color:#047857;\">\n                    Allow CAS Visibility\n                    <input type=\"checkbox\" name=\"can_view_cas\" " + (v_cas_checked ? "checked" : "") + " style=\"width:20px; height:20px;\">\n                </label>\n                <p style=\"font-size:0.7rem; color:var(--text-muted); margin-top:0.3rem;\">If enabled, the parent can see their child's Continuous Assessment (CAS) evaluations. Keep disabled to hide evaluations.</p>\n            </div>\n\n            <details style=\"margin-bottom:1rem; border:1px solid #e2e8f0; border-radius:0.75rem; overflow:hidden;\">\n                <summary style=\"padding:0.85rem 1rem; font-weight:700; font-size:0.85rem; cursor:pointer; background:#f8fafc; color:var(--primary); display:flex; align-items:center; gap:0.5rem;\">\n                    <i data-lucide=\"key\" style=\"width:15px;height:15px;\"></i> Change Login Credentials\n                </summary>\n                <div style=\"padding:1rem; background:#fff;\">\n                    <p style=\"font-size:0.72rem;color:var(--text-muted);margin-bottom:0.75rem;\">Leave fields blank to keep unchanged. New email/password will take effect on next login.</p>\n                    <div class=\"form-group\">\n                        <label class=\"form-label\">New Email Address</label>\n                        <input type=\"email\" name=\"new_email\" class=\"form-input\" placeholder=\"Leave blank to keep current\">\n                    </div>\n                    <div class=\"form-group\">\n                        <label class=\"form-label\">New Password</label>\n                        <input type=\"password\" name=\"new_password\" class=\"form-input\" minlength=\"6\" placeholder=\"Leave blank to keep current\">\n                    </div>\n                </div>\n            </details>\n\n            <div class=\"form-group\">\n                <label class=\"form-label\">Linked Children</label>\n                <div class=\"search-wrap\" style=\"margin-bottom:0.5rem;\">\n                    <i data-lucide=\"search\" class=\"search-icon\"></i>\n                    <input type=\"text\" placeholder=\"Search students...\" class=\"search-input\" style=\"font-size:0.8rem; height:36px;\" oninput=\"window.filterModalStudents(this.value)\">\n                </div>\n                <div id=\"modal-students-list\" style=\"max-height:250px; overflow-y:auto; border:1px solid var(--border); border-radius:0.5rem; background:#fff;\">\n                    " + allStudents.map(v674 => {
    const v675 = v668.includes(v674.id);
    return "\n                        <div class=\"student-link-row\" \n                            style=\"display:flex; align-items:center; gap:0.75rem; padding:0.75rem 1rem; border-bottom:1px solid #f1f5f9; cursor:pointer; background: " + (v675 ? "#f0f9ff" : "transparent") + ";\" \n                            onclick=\"const cb = this.querySelector('input'); cb.checked = !cb.checked; this.style.background = cb.checked ? '#f0f9ff' : 'transparent';\">\n                            <input type=\"checkbox\" class=\"student-link-check\" value=\"" + v674.id + "\" " + (v675 ? "checked" : "") + " \n                                onclick=\"event.stopPropagation(); this.parentElement.style.background = this.checked ? '#f0f9ff' : 'transparent';\" \n                                style=\"width:20px; height:20px; cursor:pointer;\">\n                            <div style=\"flex:1;\">\n                                <div style=\"font-weight:600; font-size:0.95rem; color: " + (v675 ? "var(--primary)" : "var(--text-main)") + ";\">  " + escapeHtml(v674.name) + "</div>\n                                <div style=\"font-size:0.75rem; color:var(--text-muted);\">" + v674.class + " | Roll: " + v674.roll + "</div>\n                            </div>\n                        </div>";
  }).join("") + "\n                </div>\n            </div>\n\n            <div style=\"display:flex; gap:0.5rem; margin-top:1.5rem;\">\n                <button type=\"submit\" class=\"btn btn-primary\" style=\"flex:1;\">Save Settings</button>\n                <button type=\"button\" class=\"btn btn-ghost\" onclick=\"window.closeModal()\" style=\"flex:1;\">Cancel</button>\n            </div>\n        </form>\n    ";
  openModal(v670);
  lucide.createIcons();
  document.getElementById("edit-parent-form").addEventListener("submit", async v676 => {
    v676.preventDefault();
    const submitBtn = v676.target.querySelector('button[type="submit"]');
    if (submitBtn?.disabled) return;
    const origBtnText = submitBtn ? submitBtn.textContent : "";
    const v677 = v676.target.querySelector("input[name=\"can_view_portal\"]");
    const v678 = v677 ? v677.checked : false;
    const v679 = v676.target.querySelector("input[name=\"can_view_marks\"]");
    const v680 = v679 ? v679.checked : false;
    const v_cas_input = v676.target.querySelector("input[name=\"can_view_cas\"]");
    const v_cas_val = v_cas_input ? v_cas_input.checked : false;
    const v681 = Array.from(v676.target.querySelectorAll(".student-link-check:checked")).map(v682 => v682.value);
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Saving..."; }
    try {
      toast("Updating parent access...");
      const v683 = {
        studentIds: v681,
        can_view_marks: v680,
        can_view_cas: v_cas_val
      };
      const {
        error: v684
      } = await v1.from("profiles").update({
        can_view_portal: v678,
        can_view_marks: v680,
        assigned_classes: v683
      }).eq("id", v666);
      if (v684) {
        console.error("Database Update Error:", v684);
        throw new Error(v684.message);
      }
      const v685 = v676.target.querySelector("input[name=\"new_email\"]")?.value?.trim();
      const v686 = v676.target.querySelector("input[name=\"new_password\"]")?.value?.trim();
      if (v685 || v686) {
        toast("Updating login credentials...", 3000);
        await callEdgeFn({
          action: "update-credentials",
          userId: v666,
          ...(v685 ? {
            email: v685
          } : {}),
          ...(v686 ? {
            password: v686
          } : {})
        });
        if (v685) {
          const v687 = allParents.findIndex(v688 => v688.id === v666);
          if (v687 !== -1) {
            allParents[v687].email = v685;
          }
        }
      }
      toast("Success! Access " + (v678 ? "Enabled" : "Disabled"));
      closeModal();
      await loadParents(true);
    } catch (v689) {
      console.error("Save failed:", v689);
      alert("Failed to save: " + v689.message + "\n\nCheck if you are still logged in as Admin.");
      toast("Save failed");
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origBtnText || "Save Settings"; }
    }
  });
};
window.deleteParent = async function (v690) {
  if (!confirm("Are you sure you want to delete this parent profile? This will not delete the Auth account.")) {
    return;
  }
  try {
    const {
      error: v691
    } = await v1.from("profiles").delete().eq("id", v690);
    if (v691) {
      throw v691;
    }
    toast("Parent profile deleted");
    await loadParents();
  } catch (v692) {
    toast("Delete failed");
  }
};
window.setAllParentsMarksVisibility = async function (visible) {
  const visibleText = visible ? "visible" : "hidden";
  if (!confirm(`Are you sure you want to make marks ${visibleText} for ALL parent accounts?`)) {
    return;
  }
  try {
    toast(`Setting all parent marks to ${visibleText}...`);
    const { data: parents, error: fetchErr } = await v1.from("profiles").select("id, assigned_classes").eq("role", "parent");
    if (fetchErr) {
      throw fetchErr;
    }
    
    const updatePromises = (parents || []).map(async p => {
      let parsed = {};
      try {
        parsed = typeof p.assigned_classes === "string" ? JSON.parse(p.assigned_classes) : p.assigned_classes || {};
      } catch (e) {}
      let updatedAssigned = {};
      if (Array.isArray(parsed)) {
        updatedAssigned = { studentIds: parsed, can_view_marks: visible };
      } else {
        updatedAssigned = { ...parsed, can_view_marks: visible };
      }
      const { error: updErr } = await v1.from("profiles").update({
        can_view_marks: visible,
        assigned_classes: updatedAssigned
      }).eq("id", p.id);
      if (updErr) {
        console.error("Failed to update parent:", p.id, updErr);
      }
    });

    await Promise.all(updatePromises);
    toast(`Successfully set all parent marks to ${visibleText}! ✓`);
    await loadParents(true);
  } catch (err) {
    console.error("Bulk marks update error:", err);
    toast("Failed to update marks: " + err.message);
  }
};
window.setAllParentsCasVisibility = async function (visible) {
  const visibleText = visible ? "visible" : "hidden";
  if (!confirm(`Are you sure you want to make CAS evaluations ${visibleText} for ALL parent accounts?`)) {
    return;
  }
  try {
    toast(`Setting all parent CAS to ${visibleText}...`);
    const { data: parents, error: fetchErr } = await v1.from("profiles").select("id, assigned_classes, can_view_marks").eq("role", "parent");
    if (fetchErr) {
      throw fetchErr;
    }
    
    const updatePromises = (parents || []).map(async p => {
      let parsed = {};
      try {
        parsed = typeof p.assigned_classes === "string" ? JSON.parse(p.assigned_classes) : p.assigned_classes || {};
      } catch (e) {}
      let updatedAssigned = {};
      if (Array.isArray(parsed)) {
        updatedAssigned = { studentIds: parsed, can_view_marks: p.can_view_marks ?? true, can_view_cas: visible };
      } else {
        updatedAssigned = { ...parsed, can_view_cas: visible };
      }
      const { error: updErr } = await v1.from("profiles").update({
        assigned_classes: updatedAssigned
      }).eq("id", p.id);
      if (updErr) {
        console.error("Failed to update parent CAS:", p.id, updErr);
      }
    });

    await Promise.all(updatePromises);
    toast(`Successfully set all parent CAS to ${visibleText}! ✓`);
    await loadParents(true);
  } catch (err) {
    console.error("Bulk CAS update error:", err);
    toast("Failed to update CAS: " + err.message);
  }
};
window.filterModalStudents = function (v693) {
  const v694 = v693.toLowerCase();
  document.querySelectorAll(".student-link-row").forEach(v695 => {
    v695.style.display = v695.textContent.toLowerCase().includes(v694) ? "flex" : "none";
  });
};
window.openAddTeacherForm = function () {
  const v696 = "\n        <div class=\"modal-title\">Add New Teacher Account</div>\n        <form id=\"add-teacher-form\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">Full Name</label>\n                <input type=\"text\" name=\"full_name\" class=\"form-input\" required placeholder=\"e.g. Jane Smith\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Email Address</label>\n                <input type=\"email\" name=\"email\" class=\"form-input\" required placeholder=\"teacher@example.com\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Phone Number</label>\n                <input type=\"tel\" name=\"mobile\" class=\"form-input\" placeholder=\"e.g. 9841234567\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Password</label>\n                <input type=\"password\" name=\"password\" class=\"form-input\" required minlength=\"6\" placeholder=\"Min 6 characters\">\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Profile Description / Bio</label>\n                <textarea name=\"description\" class=\"form-input\" rows=\"3\" placeholder=\"e.g. Science teacher with 5 years experience...\"></textarea>\n            </div>\n            <div style=\"display:flex; gap:0.5rem; margin-top:1.5rem;\">\n                <button type=\"submit\" class=\"btn btn-primary\" style=\"flex:1;\">Create Teacher</button>\n                <button type=\"button\" class=\"btn btn-ghost\" onclick=\"window.closeModal()\" style=\"flex:1;\">Cancel</button>\n            </div>\n        </form>\n    ";
  openModal(v696);
  document.getElementById("add-teacher-form").addEventListener("submit", async v697 => {
    v697.preventDefault();
    const v698 = new FormData(v697.target);
    const v699 = Object.fromEntries(v698);
    const v700 = v697.target.querySelector("button[type=\"submit\"]");
    v700.disabled = true;
    v700.innerHTML = "<div class=\"spinner\" style=\"width:14px;height:14px;\"></div> Creating...";
    toast("Creating user...");
    try {
      const {
        data: v701
      } = await v1.auth.getSession();
      const v702 = v701?.session?.access_token;
      const v703 = await fetch("https://rfcrnvomvfgermqbtilp.supabase.co/functions/v1/create-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + v702
        },
        body: JSON.stringify({
          action: "create",
          email: v699.email,
          password: v699.password,
          full_name: v699.full_name,
          mobile: v699.mobile,
          description: v699.description,
          role: "teacher"
        })
      });
      const v704 = await v703.json();
      if (!v703.ok) {
        throw new Error(v704.error || v704.message || "Failed to create teacher");
      }
      toast("Teacher account created successfully!");
      closeModal();
      await loadTeachers(true);
      setTimeout(() => {
        if (window.confirm("Would you like to assign a homeroom class to " + v699.full_name + " now?")) {
          const v705 = allTeachers.find(v706 => String(v706.email || "").toLowerCase() === String(v699.email || "").trim().toLowerCase());
          if (v705) {
            window.openEditTeacherForm(v705.id);
          }
        }
      }, 500);
    } catch (v707) {
      toast("Error: " + v707.message);
      v700.disabled = false;
      v700.innerText = "Create Teacher";
    }
  });
};
window.loadParents = loadParents;
const CLASS_ORDER = ["Nursery", "LKG", "UKG", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
window.switchActivityView = function (v708) {
  const v709 = document.getElementById("view-teacher-logs");
  const v710 = document.getElementById("view-student-trace");
  const v711 = document.getElementById("btn-teacher-logs");
  const v712 = document.getElementById("btn-student-trace");
  [v711, v712].forEach(v713 => {
    v713.style.background = "transparent";
    v713.style.color = "var(--text-muted)";
    v713.style.fontWeight = "500";
  });
  if (v708 === "teacher") {
    v709.style.display = "block";
    v710.style.display = "none";
    v711.style.background = "#fff";
    v711.style.color = "var(--primary)";
    v711.style.fontWeight = "700";
    v711.style.boxShadow = "0 2px 4px rgba(0,0,0,0.05)";
    window.loadActivityLog(true);
  } else {
    v709.style.display = "none";
    v710.style.display = "block";
    v712.style.background = "#fff";
    v712.style.color = "var(--primary)";
    v712.style.fontWeight = "700";
    v712.style.boxShadow = "0 2px 4px rgba(0,0,0,0.05)";
    window.populateTraceDropdowns();
  }
};
window.populateTraceDropdowns = function () {
  const v714 = document.getElementById("trace-class-filter");
  if (!v714) {
    return;
  }
  const v715 = sortClassList([...new Set(allStudents.map(v716 => v716.class))]);
  v714.innerHTML = "<option value=\"\">Select Class</option>" + v715.map(v717 => "<option value=\"" + escapeHtml(v717) + "\">" + escapeHtml(v717) + "</option>").join("");
};
window.populateTraceStudents = function () {
  const v718 = document.getElementById("trace-class-filter").value;
  const v719 = document.getElementById("trace-student-select");
  if (!v719) {
    return;
  }
  if (!v718) {
    v719.innerHTML = "<option value=\"\">Select Student</option>";
    window.loadStudentTrace();
    return;
  }
  const v720 = allStudents.filter(v721 => v721.class === v718).sort((v722, v723) => {
    const v724 = parseInt(v722.roll) || 999;
    const v725 = parseInt(v723.roll) || 999;
    return v724 - v725;
  });
  v719.innerHTML = "<option value=\"\">Select Student</option>" + v720.map(v726 => "<option value=\"" + v726.id + "\">Roll " + v726.roll + ": " + escapeHtml(v726.name) + "</option>").join("");
  window.loadStudentTrace();
};
window.loadStudentTrace = async function () {
  const v727 = document.getElementById("trace-student-select")?.value || "";
  const v728 = document.getElementById("trace-date-filter")?.value?.trim() || "";
  const v729 = document.getElementById("student-trace-content");
  if (!v729) {
    return;
  }

  // BRANCH 1: WHEN SPECIFIC STUDENT IS NOT SELECTED -> DO AS PREVIOUSLY
  if (!v727) {
    v729.innerHTML = `
      <div class="empty-state">
          <i data-lucide="user-search" style="width:48px; height:48px; opacity:0.3; margin-bottom:1rem;"></i>
          <p>Select a student to view their complete activity history.</p>
      </div>
    `;
    if (window.lucide) {
      lucide.createIcons();
    }
    return;
  }

  // BRANCH 2: WHEN SPECIFIC STUDENT IS SELECTED -> LAST 7 DAYS ACTIVITY DETAIL (LATEST TO OLDEST)
  try {
    v729.innerHTML = "<div class=\"spinner-wrap\"><div class=\"spinner\"></div><p>Aggregating student activity (Last 7 Days)...</p></div>";

    // Ensure allStudents cache is loaded
    if (!allStudents || allStudents.length === 0) {
      try {
        const { data: sData } = await v1.from("students").select("id, name, class, roll, parents, mobile");
        allStudents = sortStudentsList(sData || []);
      } catch (err) {
        console.warn("Failed to load allStudents in loadStudentTrace:", err);
      }
    }
    const studentObj = allStudents.find(s => String(s.id) === String(v727));

    // Calculate 7-day range (today + past 6 days)
    const now = new Date();
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(now.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);
    const sevenDaysAgoIso = sevenDaysAgo.toISOString();
    const sevenDaysAgoDate = sevenDaysAgoIso.split("T")[0];

    let explicitDateAd = "";
    if (v728) {
      if (window.NepaliFunctions) {
        explicitDateAd = window.NepaliFunctions.BS2AD(v728, "YYYY-MM-DD", "YYYY-MM-DD") || v728;
      } else {
        explicitDateAd = v728;
      }
    }

    // Parallel fetch all data sources
    const [attRes, hwStatusRes, marksRes, feesRes, teacherActRes, leaveRes, classHwRes, casRes] = await Promise.all([
      v1.from("attendance").select("id, status, date, created_at").eq("student_id", v727),
      v1.from("hw_status").select("id, status, created_at, hw_id, homework(id, subject, date, task, teacher_id)").eq("student_id", v727),
      v1.from("marks").select("*").eq("student_id", v727),
      v1.from("fees").select("*").eq("student_id", v727),
      v1.from("teacher_activity").select("*").gte("created_at", sevenDaysAgoIso).order("created_at", { ascending: false }).limit(200),
      v1.from("leave_applications").select("*").eq("student_id", v727),
      studentObj?.class ? v1.from("homework").select("*").eq("class", studentObj.class).gte("date", sevenDaysAgoDate) : Promise.resolve({ data: [] }),
      v1.from("cas_student_portfolio_log").select("*").eq("student_id", v727)
    ]);

    const allAtt = attRes.data || [];
    const hwStatusList = hwStatusRes.data || [];
    const allMarks = marksRes.data || [];
    const allFees = feesRes.data || [];
    const rawTeacherActs = teacherActRes.data || [];
    const leaveList = leaveRes.data || [];
    const classHwList = classHwRes.data || [];
    const casList = casRes.data || [];

    // Filter and build unified student activities list
    const studentActivities = [];

    // 1. Attendance events
    allAtt.forEach(a => {
      const attDateStr = (a.date || "").split("T")[0];
      const inRange = explicitDateAd ? (attDateStr === explicitDateAd) : (attDateStr >= sevenDaysAgoDate || (a.created_at && a.created_at >= sevenDaysAgoIso));
      if (!inRange) return;

      const s = (a.status || "").toUpperCase();
      let label = "Present";
      let color = "#10b981";
      let bg = "#ecfdf5";
      if (s === "A" || s === "ABSENT") {
        label = "Absent";
        color = "#ef4444";
        bg = "#fef2f2";
      } else if (s === "L" || s === "LATE") {
        label = "Late";
        color = "#f59e0b";
        bg = "#fffbeb";
      } else if (s === "H" || s === "HOLIDAY" || s === "LEAVE") {
        label = "Holiday / Leave";
        color = "#6366f1";
        bg = "#eef2ff";
      }

      studentActivities.push({
        type: "Attendance",
        date: attDateStr,
        timestamp: a.created_at || (attDateStr + "T09:30:00.000Z"),
        title: "Attendance: " + label,
        details: "Student was marked " + label + " on " + formatDateLabel(attDateStr) + ".",
        badgeText: label,
        badgeColor: color,
        badgeBg: bg,
        icon: "calendar-check",
        accentColor: color
      });
    });

    // 2. Homework events
    const seenHwIds = new Set();
    hwStatusList.forEach(hs => {
      const hw = hs.homework;
      if (!hw) return;
      seenHwIds.add(hw.id || hs.hw_id);
      const hwDateStr = (hw.date || "").split("T")[0];
      const inRange = explicitDateAd ? (hwDateStr === explicitDateAd) : (hwDateStr >= sevenDaysAgoDate || (hs.created_at && hs.created_at >= sevenDaysAgoIso));
      if (!inRange) return;

      let st = (hs.status || "Not Tracked").toUpperCase();
      if (st === "NOT DONE") st = "NOT TRACKED";
      let color = "#64748b";
      let bg = "#f1f5f9";
      if (st === "DONE") {
        color = "#10b981";
        bg = "#ecfdf5";
      } else if (st === "INCOMPLETE" || st === "PARTIAL") {
        color = "#f59e0b";
        bg = "#fffbeb";
      } else if (st === "ABSENT") {
        color = "#ef4444";
        bg = "#fef2f2";
      }

      studentActivities.push({
        type: "Homework",
        date: hwDateStr,
        timestamp: hs.created_at || hw.created_at || (hwDateStr + "T14:00:00.000Z"),
        title: "Homework: " + (hw.subject || "General"),
        details: hw.task ? ("Task: " + hw.task) : "Homework assigned.",
        badgeText: st,
        badgeColor: color,
        badgeBg: bg,
        icon: "book-open",
        accentColor: "#3b82f6"
      });
    });

    // Class homework where no individual status was logged yet
    classHwList.forEach(hw => {
      if (seenHwIds.has(hw.id)) return;
      const hwDateStr = (hw.date || "").split("T")[0];
      const inRange = explicitDateAd ? (hwDateStr === explicitDateAd) : (hwDateStr >= sevenDaysAgoDate);
      if (!inRange) return;

      studentActivities.push({
        type: "Homework",
        date: hwDateStr,
        timestamp: hw.created_at || (hwDateStr + "T14:00:00.000Z"),
        title: "Homework: " + (hw.subject || "General"),
        details: hw.task ? ("Task: " + hw.task) : "Homework assigned to class.",
        badgeText: "ASSIGNED",
        badgeColor: "#64748b",
        badgeBg: "#f1f5f9",
        icon: "book-open",
        accentColor: "#3b82f6"
      });
    });

    // 3. Teacher tracking activities referencing this student
    if (studentObj) {
      rawTeacherActs.forEach(ta => {
        const det = ta.details || "";
        const matchesStudent = det.includes(studentObj.name) || det.includes(v727);
        if (!matchesStudent) return;
        const taDateStr = (ta.created_at || "").split("T")[0];
        if (explicitDateAd && taDateStr !== explicitDateAd) return;

        let cleanDet = det;
        if (cleanDet.includes(studentObj.name)) {
          const m = cleanDet.match(new RegExp(studentObj.name + "\\s*:\\s*([\\w\\s]+)", "i"));
          if (m) cleanDet = "Status: " + m[1].trim();
        }

        studentActivities.push({
          type: "Teacher Action",
          date: taDateStr,
          timestamp: ta.created_at,
          title: (ta.action || "Activity") + " by " + (ta.teacher_name || "Teacher"),
          details: cleanDet,
          badgeText: "Recorded",
          badgeColor: "#8b5cf6",
          badgeBg: "#f5f3ff",
          icon: "user-check",
          accentColor: "#8b5cf6"
        });
      });
    }

    // 4. Leave Applications
    leaveList.forEach(la => {
      const laDateStr = (la.created_at ? la.created_at.split("T")[0] : la.start_date) || "";
      const inRange = explicitDateAd ? (laDateStr === explicitDateAd || la.start_date === explicitDateAd) : (laDateStr >= sevenDaysAgoDate || (la.created_at && la.created_at >= sevenDaysAgoIso));
      if (!inRange) return;

      let color = "#f59e0b";
      let bg = "#fffbeb";
      if (la.status === "Approved") {
        color = "#10b981";
        bg = "#ecfdf5";
      } else if (la.status === "Rejected") {
        color = "#ef4444";
        bg = "#fef2f2";
      }

      studentActivities.push({
        type: "Leave Application",
        date: laDateStr,
        timestamp: la.created_at || (la.start_date + "T08:00:00.000Z"),
        title: "Leave Request (" + (la.start_date || "") + " to " + (la.end_date || "") + ")",
        details: "Reason: " + (la.reason || "Not specified"),
        badgeText: (la.status || "Pending").toUpperCase(),
        badgeColor: color,
        badgeBg: bg,
        icon: "file-text",
        accentColor: "#ec4899"
      });
    });

    // 5. CAS formative evaluations
    casList.forEach(cas => {
      const casDateStr = (cas.created_at ? cas.created_at.split("T")[0] : cas.phase1_date) || "";
      const inRange = explicitDateAd ? (casDateStr === explicitDateAd) : (casDateStr >= sevenDaysAgoDate || (cas.created_at && cas.created_at >= sevenDaysAgoIso));
      if (!inRange) return;

      studentActivities.push({
        type: "CAS Evaluation",
        date: casDateStr,
        timestamp: cas.created_at || (casDateStr + "T12:00:00.000Z"),
        title: "CAS Evaluation (" + (cas.term_id || "Formative") + ")",
        details: "Rating: " + (cas.phase1_rating || "-") + " | Method: " + (cas.phase1_method || "Observation"),
        badgeText: "EVALUATED",
        badgeColor: "#06b6d4",
        badgeBg: "#ecfeff",
        icon: "award",
        accentColor: "#06b6d4"
      });
    });

    // 6. Fees
    allFees.forEach(fee => {
      const feeDateStr = (fee.date || (fee.created_at ? fee.created_at.split("T")[0] : "")) || "";
      const inRange = explicitDateAd ? (feeDateStr === explicitDateAd) : (feeDateStr >= sevenDaysAgoDate || (fee.created_at && fee.created_at >= sevenDaysAgoIso));
      if (!inRange) return;

      const isPaid = (fee.paid_amount || 0) >= (fee.total_fee || fee.amount || 0) && (fee.total_fee || fee.amount || 0) > 0;
      studentActivities.push({
        type: "Fee Record",
        date: feeDateStr,
        timestamp: fee.created_at || (feeDateStr + "T10:00:00.000Z"),
        title: "Fee: " + (fee.title || fee.fee_type || "Tuition / Dues"),
        details: "Paid: Rs." + (fee.paid_amount || 0) + " / Total: Rs." + (fee.total_fee || fee.amount || 0),
        badgeText: isPaid ? "PAID" : "DUE",
        badgeColor: isPaid ? "#10b981" : "#ef4444",
        badgeBg: isPaid ? "#ecfdf5" : "#fef2f2",
        icon: "receipt",
        accentColor: "#14b8a6"
      });
    });

    // SORT ALL ACTIVITIES: LATEST AT FIRST, OLDEST AT LAST
    studentActivities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    // 7-Day Stats
    const sevenDayAttRecords = allAtt.filter(a => (a.date || "").split("T")[0] >= sevenDaysAgoDate);
    const sevenDayPresentCount = sevenDayAttRecords.filter(a => a.status === "P" || a.status === "Present").length;
    const sevenDayAttTotal = sevenDayAttRecords.length;
    const sevenDayAttPct = sevenDayAttTotal > 0 ? Math.round((sevenDayPresentCount / sevenDayAttTotal) * 100) : 0;

    const sevenDayHwDone = studentActivities.filter(a => a.type === "Homework" && a.badgeText === "DONE").length;
    const sevenDayHwTotal = studentActivities.filter(a => a.type === "Homework").length;

    // All-time attendance & financial stats for preserved summary
    const totalAttCount = allAtt.length;
    const totalPresentCount = allAtt.filter(a => a.status === "P" || a.status === "Present").length;
    const allTimeAttPct = totalAttCount > 0 ? Math.round((totalPresentCount / totalAttCount) * 100) : 0;

    let totalBilled = 0;
    let totalPaid = 0;
    allFees.forEach(f => {
      totalBilled += f.total_fee || 0;
      totalPaid += f.paid_amount || 0;
    });
    const financialDue = totalBilled - totalPaid;

    // Student profile metadata
    const studentName = studentObj ? studentObj.name : "Student";
    const studentClass = studentObj ? studentObj.class : "";
    const studentRoll = studentObj ? studentObj.roll : "";
    const studentMobile = studentObj ? (studentObj.mobile || studentObj.parents || "") : "";

    let html = `
      <!-- Student Info Banner -->
      <div class="card" style="margin-bottom:1rem; padding:1rem 1.25rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; background:linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%); border:1px solid #e2e8f0; border-radius:12px;">
          <div style="display:flex; align-items:center; gap:0.75rem;">
              <div style="width:42px; height:42px; border-radius:50%; background:var(--primary); color:#fff; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:1.1rem; flex-shrink:0;">
                  ${escapeHtml(studentName.charAt(0).toUpperCase())}
              </div>
              <div>
                  <div style="font-size:1.05rem; font-weight:800; color:var(--text-main);">${escapeHtml(studentName)}</div>
                  <div style="font-size:0.78rem; color:var(--text-muted);">Class: <strong>${escapeHtml(studentClass)}</strong> | Roll: <strong>${escapeHtml(studentRoll)}</strong> ${studentMobile ? `| Contact: <strong>${escapeHtml(studentMobile)}</strong>` : ""}</div>
              </div>
          </div>
          <span style="font-size:0.75rem; font-weight:700; padding:0.25rem 0.75rem; border-radius:999px; background:#e0e7ff; color:#4338ca;">
              7-Day Activity View
          </span>
      </div>

      <!-- 7-Day Stat Pills -->
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:0.75rem; margin-bottom:1.25rem;">
          <div class="stat-pill" style="padding:0.75rem 1rem;">
              <i data-lucide="calendar-check" style="width:20px;height:20px;color:#10b981;margin-right:0.35rem;"></i>
              <div>
                  <div class="num" style="font-size:1.15rem;">${sevenDayAttTotal > 0 ? `${sevenDayAttPct}%` : "N/A"}</div>
                  <div class="lbl">${sevenDayPresentCount}/${sevenDayAttTotal} Days (7D)</div>
              </div>
          </div>
          <div class="stat-pill" style="padding:0.75rem 1rem;">
              <i data-lucide="book-open" style="width:20px;height:20px;color:#3b82f6;margin-right:0.35rem;"></i>
              <div>
                  <div class="num" style="font-size:1.15rem;">${sevenDayHwDone}/${sevenDayHwTotal}</div>
                  <div class="lbl">HW Done (7D)</div>
              </div>
          </div>
          <div class="stat-pill" style="padding:0.75rem 1rem;">
              <i data-lucide="activity" style="width:20px;height:20px;color:#8b5cf6;margin-right:0.35rem;"></i>
              <div>
                  <div class="num" style="font-size:1.15rem;">${studentActivities.length}</div>
                  <div class="lbl">Events (Last 7 Days)</div>
              </div>
          </div>
      </div>

      <!-- LAST 7 DAYS ACTIVITY DETAIL FEED (LATEST AT FIRST, OLDEST AT LAST) -->
      <div class="card" style="margin-bottom:1.25rem; padding:1.25rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; padding-bottom:0.75rem; border-bottom:1px solid #f1f5f9;">
              <div>
                  <h3 style="margin:0; font-size:1rem; font-weight:800; color:var(--text-main); display:flex; align-items:center; gap:0.4rem;">
                      <i data-lucide="history" style="width:18px;height:18px;color:var(--primary);"></i>
                      Last 7 Days Activity Detail
                  </h3>
                  <div style="font-size:0.75rem; color:var(--text-muted); margin-top:0.2rem;">
                      ${explicitDateAd ? `Filtered by ${formatDateLabel(explicitDateAd)}` : "All logged activities arranged latest at first and oldest at last"}
                  </div>
              </div>
              <span style="font-size:0.72rem; color:var(--text-muted); background:#f8fafc; padding:0.25rem 0.6rem; border-radius:999px; border:1px solid #e2e8f0;">
                  Latest to Oldest
              </span>
          </div>

          <div style="display:flex; flex-direction:column; gap:0.6rem;">
    `;

    if (studentActivities.length === 0) {
      html += `
        <div class="empty-state" style="padding:2rem 1rem;">
            <i data-lucide="calendar-x" style="width:40px; height:40px; color:var(--text-muted); opacity:0.3; margin-bottom:0.5rem;"></i>
            <p style="margin:0; font-weight:600; color:var(--text-muted);">No activity records found for this student in the last 7 days.</p>
        </div>
      `;
    } else {
      studentActivities.forEach(act => {
        html += `
          <div class="card" style="padding:0.85rem 1rem; border-left:4px solid ${act.accentColor}; background:#fff; border-radius:0.5rem; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.35rem;">
                  <span style="display:inline-flex; align-items:center; gap:0.35rem; font-size:0.75rem; font-weight:700; color:${act.accentColor};">
                      <i data-lucide="${act.icon}" style="width:14px; height:14px;"></i>
                      ${act.type}
                  </span>
                  <div style="display:flex; align-items:center; gap:0.45rem;">
                      <span style="font-size:0.72rem; color:var(--text-muted); background:#f8fafc; padding:0.15rem 0.45rem; border-radius:4px; border:1px solid #f1f5f9;">📅 ${formatDateLabel(act.date)}</span>
                      <span style="font-size:0.7rem; color:var(--text-muted);">${timeAgo(act.timestamp)}</span>
                  </div>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem;">
                  <div>
                      <div style="font-size:0.88rem; font-weight:700; color:#1e293b; margin-bottom:0.15rem;">${escapeHtml(act.title)}</div>
                      <div style="font-size:0.78rem; color:var(--text-muted); line-height:1.4;">${escapeHtml(act.details)}</div>
                  </div>
                  <span style="font-size:0.7rem; font-weight:800; padding:0.2rem 0.55rem; border-radius:999px; background:${act.badgeBg}; color:${act.badgeColor}; flex-shrink:0;">
                      ${escapeHtml(act.badgeText)}
                  </span>
              </div>
          </div>
        `;
      });
    }

    html += `
          </div>
      </div>

      <!-- ALL-TIME OVERVIEW & ACADEMIC PERFORMANCE (PRESERVED) -->
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:1rem;">
          <div class="card" style="padding:1rem; border-left:4px solid var(--primary);">
              <div style="font-size:0.7rem; color:var(--text-muted); font-weight:700; text-transform:uppercase;">All-Time Attendance</div>
              <div style="font-size:1.5rem; font-weight:800;">${allTimeAttPct}%</div>
              <div style="font-size:0.75rem; color:var(--text-muted);">${totalPresentCount}/${totalAttCount} Total Days Present</div>
          </div>
          <div class="card" style="padding:1rem; border-left:4px solid ${financialDue > 0 ? "var(--error)" : "var(--success)"};">
              <div style="font-size:0.7rem; color:var(--text-muted); font-weight:700; text-transform:uppercase;">Financial Due</div>
              <div style="font-size:1.5rem; font-weight:800; color:${financialDue > 0 ? "var(--error)" : "var(--success)"}">Rs.${financialDue}</div>
              <div style="font-size:0.75rem; color:var(--text-muted);">Total Paid: Rs.${totalPaid}</div>
          </div>
      </div>

      <div class="card">
          <div style="padding:1rem; font-weight:700; border-bottom:1px solid #f1f5f9;">Academic Performance (Marks)</div>
          <div style="padding:1rem;">
              ${allMarks.length === 0 ? "<p style=\"font-size:0.85rem; color:var(--text-muted);\">No marks recorded yet.</p>" : `
                  <div style="max-height:200px; overflow-y:auto;">
                      <table style="width:100%; font-size:0.85rem; border-collapse:collapse;">
                          <thead style="text-align:left; color:var(--text-muted); border-bottom:1px solid #f1f5f9;">
                              <tr><th style="padding:0.5rem 0;">Subject</th><th>Term</th><th style="text-align:center;">Mark</th><th style="text-align:right;">Grade</th></tr>
                          </thead>
                          <tbody>
                              ${allMarks.map(m => {
                                const isMid = m.term && m.term.toLowerCase().includes("mid");
                                const full = isMid ? 50 : 100;
                                const val = isMid ? m.value * 2 : m.value;
                                const grade = val >= 90 ? "A+" : val >= 80 ? "A" : val >= 70 ? "B+" : val >= 60 ? "B" : val >= 50 ? "C+" : val >= 40 ? "C" : val >= 35 ? "D" : "NG";
                                const col = val >= 80 ? "#10b981" : val >= 60 ? "#2563eb" : val >= 40 ? "#d97706" : "#dc2626";
                                return `
                                  <tr style="border-bottom:1px solid #f8fafc;">
                                      <td style="padding:0.5rem 0; font-weight:600;">${escapeHtml(m.subject)}</td>
                                      <td>${escapeHtml(m.term)}</td>
                                      <td style="font-weight:700; color:var(--text-main); text-align:center;">${m.value}/${full}</td>
                                      <td style="font-weight:800; color:${col}; text-align:right;">${grade}</td>
                                  </tr>
                                `;
                              }).join("")}
                          </tbody>
                      </table>
                  </div>
              `}
          </div>
      </div>
    `;

    v729.innerHTML = html;
    if (window.lucide) {
      lucide.createIcons();
    }
  } catch (err) {
    console.error("Trace Error:", err);
    v729.innerHTML = "<div class=\"empty-state\"><p>Error loading student trace: " + err.message + "</p></div>";
  }
};
let allAdminNotices = [];
window.loadAdminNotices = async function (v764 = false) {
  const v765 = document.getElementById("notices-admin-list");
  if (!v765) {
    return;
  }
  const v766 = "notices";
  const v767 = Date.now();
  if (!v764 && allAdminNotices.length > 0 && lastFetch[v766] && v767 - lastFetch[v766] < 60000) {
    return;
  }
  v765.innerHTML = "<div style=\"text-align:center;padding:2rem;color:var(--text-muted);\">Loading notices…</div>";
  try {
    const {
      data: v768,
      error: v769
    } = await v1.from("notices").select("*").order("created_at", {
      ascending: false
    }).limit(20);
    if (v769) {
      throw v769;
    }
    allAdminNotices = v768 || [];
    lastFetch[v766] = v767;
    renderAdminNotices();
  } catch (v770) {
    console.error("Error loading notices:", v770);
    v765.innerHTML = "<div class=\"empty-state\"><p>Error loading notices. Have you run the SQL to create the notices table?</p></div>";
  }
};
function renderAdminNotices() {
  const v771 = document.getElementById("notices-admin-list");
  if (!v771) {
    return;
  }
  if (allAdminNotices.length === 0) {
    v771.innerHTML = "\n            <div class=\"empty-state\">\n                <i data-lucide=\"megaphone\" style=\"width:48px;height:48px;opacity:0.3;margin-bottom:1rem;\"></i>\n                <p>No notices yet.</p>\n                <p style=\"font-size:0.75rem;margin-top:0.25rem;\">Click <b>+ New Notice</b> to publish one on the login screen.</p>\n            </div>\n        ";
    lucide.createIcons();
    return;
  }
  v771.innerHTML = allAdminNotices.map(v772 => {
    const v773 = formatDateLabel(v772.created_at.split("T")[0]);
    const v774 = v772.is_active ? "var(--accent)" : "var(--text-muted)";
    const v775 = v772.is_active ? "var(--accent-light)" : "#f1f5f9";
    const v776 = v772.is_active ? "Active" : "Inactive";
    const imageHtml = v772.image_url ? "\n                        <div style=\"margin-top:0.75rem; margin-bottom:0.75rem; max-width: 150px; border-radius: 8px; overflow:hidden; border:1px solid #cbd5e1; cursor: pointer;\" onclick=\"window.viewNoticeImage('" + escapeHtml(v772.image_url) + "')\">\n                            <img src=\"" + v772.image_url + "\" style=\"width:100%; max-height:120px; object-fit:cover; display:block;\">\n                        </div>" : "";
    return "\n            <div class=\"card\" style=\"position:relative; padding:1rem 1.1rem;\">\n                <div style=\"display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;\">\n                    <div style=\"flex:1;\">\n                        <div style=\"font-weight:700;font-size:0.95rem;color:var(--text-main);margin-bottom:0.3rem;\">" + escapeHtml(v772.title) + "</div>\n                        <div style=\"font-size:0.82rem;color:var(--text-muted);line-height:1.5;\">" + escapeHtml(v772.body) + "</div>\n" + imageHtml + "\n                        <div style=\"font-size:0.7rem;color:var(--text-muted);margin-top:0.5rem;\">📅 " + v773 + "</div>\n                    </div>\n                    <div style=\"display:flex;flex-direction:column;gap:0.4rem;align-items:flex-end;flex-shrink:0;\">\n                        <span style=\"font-size:0.68rem;font-weight:700;padding:0.2rem 0.6rem;border-radius:999px;background:" + v775 + ";color:" + v774 + ";\">" + v776 + "</span>\n                        <div style=\"display:flex;gap:0.35rem;\">\n                            <button class=\"btn btn-icon\" onclick=\"window.toggleNoticeActive('" + v772.id + "', " + v772.is_active + ")\" \n                                title=\"" + (v772.is_active ? "Deactivate" : "Activate") + "\"\n                                style=\"width:30px;height:30px;padding:0;background:" + v775 + ";color:" + v774 + ";\">\n                                <i data-lucide=\"" + (v772.is_active ? "eye-off" : "eye") + "\" style=\"width:14px;height:14px;\"></i>\n                            </button>\n                            <button class=\"btn btn-icon\" onclick=\"window.deleteNotice('" + v772.id + "')\" \n                                title=\"Delete\"\n                                style=\"width:30px;height:30px;padding:0;color:var(--error);background:var(--error-light);\">\n                                <i data-lucide=\"trash-2\" style=\"width:14px;height:14px;\"></i>\n                            </button>\n                        </div>\n                    </div>\n                </div>\n            </div>\n        ";
  }).join("");
  lucide.createIcons();
}

function compressImage(file, maxWidth = 800, quality = 0.6) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = event => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxWidth) {
            width = Math.round((width * maxWidth) / height);
            height = maxWidth;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(blob => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Canvas compression failed'));
          }
        }, 'image/jpeg', quality);
      };
      img.onerror = error => reject(error);
    };
    reader.onerror = error => reject(error);
  });
}

window.viewNoticeImage = function(imgSrc) {
  const overlay = document.createElement('div');
  overlay.style.position = 'fixed';
  overlay.style.top = '0';
  overlay.style.left = '0';
  overlay.style.width = '100%';
  overlay.style.height = '100%';
  overlay.style.backgroundColor = 'rgba(0,0,0,0.85)';
  overlay.style.backdropFilter = 'blur(10px)';
  overlay.style.zIndex = '99999';
  overlay.style.display = 'flex';
  overlay.style.justifyContent = 'center';
  overlay.style.alignItems = 'center';
  overlay.style.opacity = '0';
  overlay.style.transition = 'opacity 0.25s ease';
  overlay.style.cursor = 'pointer';
  overlay.onclick = () => {
    overlay.style.opacity = '0';
    img.style.transform = 'scale(0.95)';
    setTimeout(() => overlay.remove(), 250);
  };

  const img = document.createElement('img');
  img.src = imgSrc;
  img.style.maxWidth = '100%';
  img.style.maxHeight = '80vh';
  img.style.borderRadius = '16px';
  img.style.boxShadow = '0 25px 50px -12px rgba(0,0,0,0.5)';
  img.style.transform = 'scale(0.95)';
  img.style.transition = 'transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)';
  img.style.objectFit = 'contain';

  const closeText = document.createElement('div');
  closeText.style.position = 'absolute';
  closeText.style.bottom = '2rem';
  closeText.style.color = 'rgba(255,255,255,0.6)';
  closeText.style.fontSize = '0.75rem';
  closeText.style.letterSpacing = '0.05em';
  closeText.innerText = 'Click anywhere to close';
  closeText.style.textTransform = 'uppercase';

  overlay.appendChild(img);
  overlay.appendChild(closeText);
  document.body.appendChild(overlay);
  
  requestAnimationFrame(() => {
    overlay.style.opacity = '1';
    img.style.transform = 'scale(1)';
  });
};

window.openAddNoticeModal = function () {
  const v777 = "\n        <div class=\"modal-title\">📢 Publish New Notice</div>\n        <form id=\"notice-form\">\n            <div class=\"form-group\">\n                <label class=\"form-label\">Notice Title</label>\n                <input type=\"text\" id=\"notice-title\" class=\"form-input\" placeholder=\"e.g. Annual Sports Day Announcement\" required>\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Notice Body</label>\n                <textarea id=\"notice-body\" class=\"form-input\" rows=\"5\" placeholder=\"Write the full notice message here…\" required></textarea>\n            </div>\n            <div class=\"form-group\">\n                <label class=\"form-label\">Notice Photo (Optional)</label>\n                <input type=\"file\" id=\"notice-photo\" class=\"form-input\" accept=\"image/*\">\n                <div id=\"notice-photo-preview-container\" style=\"display:none; margin-top:0.5rem; border-radius:8px; overflow:hidden; border:1px solid #cbd5e1; max-width:200px; max-height:150px; position:relative;\">\n                    <img id=\"notice-photo-preview\" style=\"width:100%; height:100%; object-fit:cover; display:block;\">\n                    <button type=\"button\" id=\"btn-remove-photo\" style=\"position:absolute; top:4px; right:4px; border:none; background:rgba(0,0,0,0.6); color:white; border-radius:50%; width:24px; height:24px; display:flex; align-items:center; justify-content:center; cursor:pointer; font-weight:bold; font-size:14px; padding:0; line-height:1;\">\n                      &times;\n                    </button>\n                </div>\n            </div>\n            <p style=\"font-size:0.75rem;color:var(--text-muted);margin-bottom:1rem;\">This notice will be visible on the school login screen immediately after publishing.</p>\n            <div style=\"display:flex;gap:0.5rem;\">\n                <button type=\"submit\" class=\"btn btn-primary\" style=\"flex:1;\">\n                    <i data-lucide=\"megaphone\" style=\"width:14px;height:14px;\"></i> Publish Notice\n                </button>\n                <button type=\"button\" class=\"btn btn-ghost\" onclick=\"window.closeModal()\" style=\"flex:1;\">Cancel</button>\n            </div>\n        </form>\n    ";
  window.openModal(v777);

  const photoInput = document.getElementById("notice-photo");
  const previewContainer = document.getElementById("notice-photo-preview-container");
  const previewImg = document.getElementById("notice-photo-preview");
  const removeBtn = document.getElementById("btn-remove-photo");

  photoInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        previewImg.src = event.target.result;
        previewContainer.style.display = "block";
      };
      reader.readAsDataURL(file);
    } else {
      previewImg.src = "";
      previewContainer.style.display = "none";
    }
  });

  removeBtn.addEventListener("click", () => {
    photoInput.value = "";
    previewImg.src = "";
    previewContainer.style.display = "none";
  });

  document.getElementById("notice-form").addEventListener("submit", async v778 => {
    v778.preventDefault();
    const v779 = document.getElementById("notice-title").value.trim();
    const v780 = document.getElementById("notice-body").value.trim();
    if (!v779 || !v780) {
      return;
    }
    const submitBtn = v778.target.querySelector("button[type='submit']");
    const originalBtnText = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = "Publishing...";

    try {
      let imageUrl = null;
      const file = photoInput.files[0];
      if (file) {
        toast("Compressing image...", 2000);
        const compressedBlob = await compressImage(file, 800, 0.6);
        const fileName = "notice-" + Date.now() + ".jpg";
        
        toast("Uploading image...", 5000);
        try {
          const { data, error } = await v1.storage
            .from("notices")
            .upload(fileName, compressedBlob, { contentType: "image/jpeg" });
          if (!error) {
            const { data: urlData } = v1.storage.from("notices").getPublicUrl(fileName);
            imageUrl = urlData.publicUrl;
          } else {
            throw error;
          }
        } catch (storageError) {
          console.warn("Upload to notices bucket failed, trying student-photos bucket...", storageError);
          try {
            const { data, error } = await v1.storage
              .from("student-photos")
              .upload("notices/" + fileName, compressedBlob, { contentType: "image/jpeg" });
            if (!error) {
              const { data: urlData } = v1.storage.from("student-photos").getPublicUrl("notices/" + fileName);
              imageUrl = urlData.publicUrl;
            } else {
              throw error;
            }
          } catch (photoBucketError) {
            console.warn("Upload to student-photos bucket failed, using base64 fallback...", photoBucketError);
            imageUrl = await new Promise((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(reader.result);
              reader.readAsDataURL(compressedBlob);
            });
          }
        }
      }

      toast("Publishing notice...", 3000);
      const {
        error: v781
      } = await v1.from("notices").insert({
        title: v779,
        body: v780,
        image_url: imageUrl,
        is_active: true,
        created_by: window.currentUser?.id || null
      });
      if (v781) {
        throw v781;
      }
      try {
        await v1.from("notifications").insert({
          title: v779,
          body: v780,
          type: "notice",
          target_type: "school",
          target_value: "all"
        });
      } catch (notifErr) {
        console.warn("Notice broadcast error:", notifErr);
      }
      toast("Notice published successfully!");
      window.closeModal();
      window.loadAdminNotices();
    } catch (v782) {
      console.error("Error publishing notice:", v782);
      toast("Error: " + v782.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalBtnText;
    }
  });
};

window.toggleNoticeActive = async function (v783, v784) {
  try {
    const {
      error: v785
    } = await v1.from("notices").update({
      is_active: !v784
    }).eq("id", v783);
    if (v785) {
      throw v785;
    }
    toast(v784 ? "Notice deactivated" : "Notice activated!");
    window.loadAdminNotices();
  } catch (v786) {
    console.error("Toggle notice error:", v786);
    toast("Error updating notice");
  }
};

window.deleteNotice = async function (v787) {
  if (!confirm("Delete this notice? It will be removed from the login screen.")) {
    return;
  }
  try {
    const {
      error: v788
    } = await v1.from("notices").delete().eq("id", v787);
    if (v788) {
      throw v788;
    }
    toast("Notice deleted");
    window.loadAdminNotices();
  } catch (v789) {
    console.error("Delete notice error:", v789);
    toast("Error deleting notice");
  }
};
let currentMsgTarget = "school";
window.initMessageTab = function () {
  const v790 = document.getElementById("msg-class");
  if (v790 && allStudents && allStudents.length > 0) {
    const v791 = [...new Set(allStudents.map(v792 => v792.class).filter(Boolean))].sort((v793, v794) => {
      const v795 = parseInt((v793.match(/\d+/) || ["0"])[0]);
      const v796 = parseInt((v794.match(/\d+/) || ["0"])[0]);
      return v795 - v796;
    });
    v790.innerHTML = "<option value=\"\">-- Select Class --</option>" + v791.map(v797 => "<option value=\"" + escapeHtml(v797) + "\">" + escapeHtml(v797) + "</option>").join("");
  }
  window.selectMsgTarget(currentMsgTarget);
  lucide.createIcons();
};
window.selectMsgTarget = function (v798) {
  currentMsgTarget = v798;
  const v799 = ["school", "class", "individual"];
  v799.forEach(v802 => {
    const v803 = document.getElementById("msg-target-" + v802);
    if (!v803) {
      return;
    }
    if (v802 === v798) {
      v803.className = "btn btn-sm btn-primary msg-target-btn";
    } else {
      v803.className = "btn btn-sm btn-ghost msg-target-btn";
    }
  });
  const v800 = document.getElementById("msg-class-group");
  const v801 = document.getElementById("msg-student-group");
  if (v800) {
    v800.style.display = v798 === "class" || v798 === "individual" ? "block" : "none";
  }
  if (v801) {
    v801.style.display = v798 === "individual" ? "block" : "none";
  }
  lucide.createIcons();
};
window.onMsgClassChange = function () {
  if (currentMsgTarget !== "individual") {
    return;
  }
  const v804 = document.getElementById("msg-class")?.value;
  const v805 = document.getElementById("msg-student");
  if (!v805) {
    return;
  }
  const v806 = allStudents.filter(v807 => v807.class === v804);
  v805.innerHTML = "<option value=\"\">-- Select Student --</option>" + v806.map(v808 => "<option value=\"" + escapeHtml(v808.id) + "\">" + escapeHtml(v808.name) + " (Roll: " + escapeHtml(String(v808.roll || "")) + ")</option>").join("");
};
window.sendMessage = async function () {
  const v809 = document.getElementById("msg-subject")?.value.trim();
  const v810 = document.getElementById("msg-body")?.value.trim();
  if (!v809 || !v810) {
    toast("Please fill in subject and message body.");
    return;
  }
  let v811 = null;
  if (currentMsgTarget === "class") {
    v811 = document.getElementById("msg-class")?.value;
    if (!v811) {
      toast("Please select a class.");
      return;
    }
  } else if (currentMsgTarget === "individual") {
    v811 = document.getElementById("msg-student")?.value;
    if (!v811) {
      toast("Please select a student.");
      return;
    }
  }
  const v812 = currentMsgTarget === "school" ? "the whole school" : currentMsgTarget === "class" ? "Class: " + v811 : (() => {
    const v813 = allStudents.find(v814 => v814.id === v811);
    if (v813) {
      return v813.name;
    } else {
      return "selected student";
    }
  })();
  if (!confirm("Send this message to " + v812 + "?")) {
    return;
  }
  try {
    toast("Sending message…", 3000);
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v811 || "").trim());
    let { error: v815 } = await v1.from("messages").insert({
      sender_id: window.currentUser?.id || null,
      target_type: currentMsgTarget,
      target_value: v811 || null,
      recipient_id: v811 || null,
      subject: v809,
      body: v810
    });
    if (v815 && (v815.code === "22P02" || String(v815.message).includes("uuid"))) {
      const fallbackRes = await v1.from("messages").insert({
        sender_id: window.currentUser?.id || null,
        target_type: currentMsgTarget,
        target_value: isUuid ? v811 : null,
        recipient_id: v811 || null,
        subject: v809,
        body: v810
      });
      v815 = fallbackRes.error;
    }
    if (v815) {
      throw v815;
    }
    try {
      let { error: notifErr } = await v1.from("notifications").insert({
        title: v809,
        body: v810,
        type: "message",
        target_type: currentMsgTarget,
        target_value: v811 || "all"
      });
      if (notifErr && (notifErr.code === "22P02" || String(notifErr.message).includes("uuid"))) {
        const fbNotif = await v1.from("notifications").insert({
          title: v809,
          body: v810,
          type: "message",
          target_type: currentMsgTarget,
          target_value: isUuid ? v811 : null
        });
        notifErr = fbNotif.error;
      }
      if (notifErr) {
        console.warn("Message notification broadcast warning:", notifErr);
      }
    } catch (msgNotifErr) {
      console.warn("Message notification broadcast error:", msgNotifErr);
    }
    toast("Message sent successfully!");
    document.getElementById("msg-subject").value = "";
    document.getElementById("msg-body").value = "";
    window.loadSentMessages();
  } catch (v816) {
    console.error("Send message error:", v816);
    toast("Error: " + v816.message);
  }
};
window.loadSentMessages = async function () {
  const v817 = document.getElementById("sent-messages-list");
  if (!v817) {
    return;
  }
  v817.innerHTML = "<div style=\"text-align:center;padding:1rem;color:var(--text-muted);font-size:0.82rem;\">Loading…</div>";
  try {
    const {
      data: v818,
      error: v819
    } = await v1.from("messages").select("*").order("created_at", {
      ascending: false
    }).limit(15);
    if (v819) {
      throw v819;
    }
    if (!v818 || v818.length === 0) {
      v817.innerHTML = "<div class=\"empty-state\" style=\"padding:1.5rem;\"><p>No messages sent yet.</p></div>";
      return;
    }
    const v820 = {
      school: "🏫",
      class: "👥",
      individual: "👤"
    };
    const v821 = {
      school: "Whole School",
      class: "Class",
      individual: "Student"
    };
    v817.innerHTML = v818.map(v822 => {
      const safeCreatedAt = String(v822.created_at || "");
      const v823 = safeCreatedAt ? new Date(safeCreatedAt) : new Date();
      const v824 = v823.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit"
      });
      const datePart = safeCreatedAt.includes("T") ? safeCreatedAt.split("T")[0] : safeCreatedAt;
      const v825 = (datePart ? formatDateLabel(datePart) : "") + " " + v824;
      const safeTargetType = v822.target_type || "school";
      const v826 = v820[safeTargetType] || "📨";
      const v827 = v821[safeTargetType] || safeTargetType;
      const v828 = safeTargetType === "individual" ? (() => {
        const targetId = v822.target_value || v822.recipient_id;
        const v829 = allStudents.find(v830 => String(v830.id) === String(targetId));
        if (v829) {
          return v829.name;
        } else {
          return targetId || "Student";
        }
      })() : (v822.target_value || v822.recipient_id || "All");
      const safeSubject = String(v822.subject || v822.title || "Message");
      const safeBody = String(v822.body || v822.message || v822.content || "");
      return "\n                <div class=\"card\" style=\"padding:0.85rem 1rem; margin-bottom:0.5rem;\">\n                    <div style=\"display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;\">\n                        <div style=\"flex:1;\">\n                            <div style=\"font-weight:700;font-size:0.88rem;color:var(--text-main);margin-bottom:0.2rem;\">" + escapeHtml(safeSubject) + "</div>\n                            <div style=\"font-size:0.78rem;color:var(--text-muted);line-height:1.4;\">" + escapeHtml(safeBody.length > 120 ? safeBody.slice(0, 120) + "…" : safeBody) + "</div>\n                            <div style=\"font-size:0.68rem;color:var(--text-muted);margin-top:0.4rem;\">📅 " + v825 + "</div>\n                        </div>\n                        <div style=\"flex-shrink:0;text-align:right; display:flex; flex-direction:column; align-items:flex-end;\">\n                            <div style=\"font-size:0.68rem;font-weight:700;background:var(--primary-light);color:var(--primary);padding:0.2rem 0.5rem;border-radius:999px;\">" + v826 + " " + v827 + "</div>\n                            <div style=\"font-size:0.7rem;color:var(--text-muted);margin-top:0.3rem;\">" + escapeHtml(v828) + "</div>\n                            <button class=\"btn btn-ghost\" onclick=\"window.deleteMessage('" + v822.id + "')\" style=\"padding:0.25rem; margin-top:0.5rem; color:var(--error); height:28px; width:28px;\">\n                                <i data-lucide=\"trash-2\" style=\"width:14px; height:14px;\"></i>\n                            </button>\n                        </div>\n                    </div>\n                </div>\n            ";
    }).join("");
    lucide.createIcons();
  } catch (v831) {
    console.error("Load messages error:", v831);
    v817.innerHTML = "<div class=\"empty-state\" style=\"padding:1rem;\"><p>Error loading messages. Have you run the SQL to create the messages table?</p></div>";
  }
};
window.deleteMessage = async function (v832) {
  if (!confirm("Are you sure you want to delete this message?")) {
    return;
  }
  try {
    toast("Deleting message…");
    const {
      error: v833
    } = await v1.from("messages").delete().eq("id", v832);
    if (v833) {
      throw v833;
    }
    toast("Message deleted successfully");
    window.loadSentMessages();
  } catch (v834) {
    console.error("Delete message error:", v834);
    toast("Error deleting message");
  }
};
let adminLeaveApplications = [];
window.loadLeaveApplications = async function () {
  try {
    const v835 = document.getElementById("admin-leave-list");
    if (v835 && adminLeaveApplications.length === 0) {
      v835.innerHTML = "<div style=\"text-align:center;padding:2rem;color:var(--text-muted)\">Loading applications...</div>";
    }
    const {
      data: v836,
      error: v837
    } = await v1.from("leave_applications").select("id, student_id, parent_id, target_teacher_id, start_date, end_date, reason, status, created_at").order("created_at", {
      ascending: false
    });
    if (v837) {
      throw v837;
    }
    adminLeaveApplications = (v836 || []).map(v838 => {
      const v839 = allStudents.find(v840 => String(v840.id) === String(v838.student_id)) || null;
      return {
        ...v838,
        studentName: v839 ? v839.name : "Unknown Student",
        studentRoll: v839 ? v839.roll : "?",
        studentClass: v839 ? v839.class : "?"
      };
    });
    window.renderLeaveApps();
  } catch (v841) {
    console.error("loadLeaveApplications error", v841);
    const v842 = document.getElementById("admin-leave-list");
    if (v842) {
      v842.innerHTML = "<p style=\"text-align:center;padding:2rem;color:var(--error)\">Error loading leave applications: " + v841.message + "</p>";
    }
  }
};
window.renderLeaveApps = function () {
  const v843 = document.getElementById("admin-leave-list");
  if (!v843) {
    return;
  }
  const statusFilter = document.getElementById("admin-leave-status-filter")?.value || "ALL";
  const filteredApps = statusFilter === "ALL" ? adminLeaveApplications : adminLeaveApplications.filter(a => String(a.status || "").toLowerCase() === statusFilter.toLowerCase());
  if (filteredApps.length === 0) {
    v843.innerHTML = "\n            <div class=\"empty-state\" style=\"text-align:center;padding:3rem;\">\n                <i data-lucide=\"file-check-2\" style=\"opacity:0.3; width:48px; height:48px; margin-bottom:1rem; color:var(--text-muted)\"></i>\n                <p style=\"color:var(--text-muted)\">No " + (statusFilter === "ALL" ? "" : escapeHtml(statusFilter.toLowerCase()) + " ") + "leave applications found.</p>\n            </div>";
    if (window.lucide) {
      lucide.createIcons();
    }
    return;
  }
  v843.innerHTML = filteredApps.map(v844 => {
    const v845 = v844.status === "Approved" ? "#10b981" : v844.status === "Rejected" ? "#ef4444" : "#f59e0b";
    const v846 = v844.status === "Pending";
    return "\n            <div class=\"card\" style=\"padding:1.25rem; margin-bottom:1rem; border-left: 4px solid " + v845 + "\">\n                <div style=\"display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.75rem;\">\n                    <div>\n                        <h3 style=\"font-size:1rem; margin-bottom:0.2rem;\">" + escapeHtml(v844.studentName) + "</h3>\n                        <p style=\"font-size:0.75rem; color:var(--text-muted); font-weight:700;\">Roll " + v844.studentRoll + " &bull; " + v844.studentClass + "</p>\n                    </div>\n                    <span style=\"background:" + v845 + "22; color:" + v845 + "; padding:0.25rem 0.6rem; border-radius:1rem; font-size:0.7rem; font-weight:800; text-transform:uppercase;\">" + v844.status + "</span>\n                </div>\n                \n                <div style=\"background:#f8fafc; padding:0.75rem; border-radius:0.5rem; margin-bottom:1rem;\">\n                    <p style=\"font-size:0.85rem; font-weight:700; margin-bottom:0.25rem;\">\n                        <i data-lucide=\"calendar\" style=\"width:12px; height:12px; vertical-align:middle; margin-right:4px;\"></i>\n                        " + formatDateLabel(v844.start_date) + " to " + formatDateLabel(v844.end_date) + "\n                    </p>\n                    <p style=\"font-size:0.85rem; line-height:1.4; color:var(--text-main);\">" + escapeHtml(v844.reason) + "</p>\n                </div>\n\n                <div style=\"display:flex; justify-content:space-between; align-items:center;\">\n                    <span style=\"font-size:0.7rem; color:var(--text-muted);\">Submitted: " + formatDateLabel(v844.created_at.split("T")[0]) + "</span>\n                    <div style=\"display:flex; gap:0.5rem;\">\n                    " + (v846 ? "\n                        <button class=\"btn btn-secondary btn-sm\" style=\"color:#10b981; background:#dcfce7; border:none; padding:0.4rem 0.75rem;\" onclick=\"window.updateLeaveStatus('" + v844.id + "', 'Approved')\">Approve</button>\n                        <button class=\"btn btn-secondary btn-sm\" style=\"color:#ef4444; background:#fee2e2; border:none; padding:0.4rem 0.75rem;\" onclick=\"window.updateLeaveStatus('" + v844.id + "', 'Rejected')\">Reject</button>\n                    " : "") + "\n                        <button class=\"btn btn-secondary btn-sm\" style=\"color:#94a3b8; background:#f1f5f9; border:none; padding:0.4rem 0.6rem;\" onclick=\"window.deleteLeaveApp('" + v844.id + "')\" title=\"Delete\"><i data-lucide=\"trash-2\" style=\"width:14px;height:14px\"></i></button>\n                    </div>\n                </div>\n            </div>\n        ";
  }).join("");
  if (window.lucide) {
    lucide.createIcons();
  }
};
window.updateLeaveStatus = async function (v847, v848) {
  try {
    toast("Marking as " + v848 + "...");
    const {
      error: v849
    } = await v1.from("leave_applications").update({
      status: v848
    }).eq("id", v847);
    if (v849) {
      throw v849;
    }
    toast("✅ Application " + v848 + "!");
    await window.loadLeaveApplications();
  } catch (v850) {
    console.error("updateLeaveStatus error", v850);
    toast("Error updating status");
  }
};
window.deleteLeaveApp = async function (v851) {
  if (!confirm("Delete this leave application? This cannot be undone.")) {
    return;
  }
  try {
    toast("Deleting...");
    const {
      error: v852
    } = await v1.from("leave_applications").delete().eq("id", v851);
    if (v852) {
      throw v852;
    }
    toast("✅ Application deleted.");
    await window.loadLeaveApplications();
    if (window.updateNotificationBadges) {
      window.updateNotificationBadges();
    }
  } catch (v853) {
    console.error("deleteLeaveApp error", v853);
    toast("Error deleting application");
  }
};
window.updateNotificationBadges = async function () {
  try {
    const {
      count: v854,
      error: v855
    } = await v1.from("leave_applications").select("*", {
      count: "exact",
      head: true
    }).eq("status", "Pending");
    if (v855) {
      throw v855;
    }
    const v856 = document.getElementById("more-badge-leave");
    if (v856) {
      if (v854 > 0) {
        v856.textContent = v854;
        v856.style.display = "flex";
        v856.style.alignItems = "center";
        v856.style.justifyContent = "center";
      } else {
        v856.style.display = "none";
      }
    }

    // Pending parent complaints badge
    let pendingComplaints = 0;
    try {
      const { count: cCount, error: cErr } = await v1.from("parent_complaints").select("*", {
        count: "exact",
        head: true
      }).eq("status", "Pending");
      if (!cErr && cCount) pendingComplaints = cCount;
    } catch(e) {}
    
    const badgeComplaints = document.getElementById("more-badge-complaints");
    if (badgeComplaints) {
      if (pendingComplaints > 0) {
        badgeComplaints.textContent = pendingComplaints;
        badgeComplaints.style.display = "flex";
        badgeComplaints.style.alignItems = "center";
        badgeComplaints.style.justifyContent = "center";
      } else {
        badgeComplaints.style.display = "none";
      }
    }

    const totalBadgeCount = (v854 || 0) + pendingComplaints;
    const v857 = document.getElementById("badge-more");
    if (v857) {
      if (totalBadgeCount > 0) {
        v857.style.display = "block";
      } else {
        v857.style.display = "none";
      }
    }
  } catch (v858) {
    console.warn("Failed to update notification badges", v858);
  }
};
window.openSubjectsModal = async function () {
  openModal("<div style=\"text-align:center;padding:2rem;\"><div class=\"spinner\"></div><p style=\"margin-top:1rem;color:var(--text-muted)\">Loading subjects...</p></div>");
  try {
    await loadSubjects(true);
    window.renderSubjectsModal();
  } catch (v859) {
    console.error(v859);
    openModal("<div style=\"padding:1.5rem;text-align:center;color:var(--error)\">Error loading subjects</div>");
  }
};
window.renderSubjectsModal = function () {
  const v860 = allSubjects.map((v862, v863) => "\n        <div style=\"display:flex; justify-content:space-between; align-items:center; padding:0.75rem 1rem; background:#f8fafc; border-radius:12px; margin-bottom:0.5rem; border:1px solid #e2e8f0;\">\n            <span style=\"font-weight:600; color:var(--text-main); font-size:0.9rem;\">" + escapeHtml(v862) + "</span>\n            <div style=\"display:flex; gap:0.35rem;\">\n                <button class=\"btn btn-secondary btn-sm\" style=\"color:var(--primary); background:#e0e7ff; border:none; padding:0.35rem 0.6rem; border-radius:8px; display:flex; align-items:center; justify-content:center;\" onclick=\"window.editSubject('" + escapeHtml(v862) + "')\" title=\"Edit Subject\">\n                    <i data-lucide=\"edit-2\" style=\"width:14px; height:14px;\"></i>\n                </button>\n                <button class=\"btn btn-secondary btn-sm\" style=\"color:var(--error); background:#fee2e2; border:none; padding:0.35rem 0.6rem; border-radius:8px; display:flex; align-items:center; justify-content:center;\" onclick=\"window.deleteSubject('" + escapeHtml(v862) + "')\" title=\"Delete Subject\">\n                    <i data-lucide=\"trash-2\" style=\"width:14px; height:14px;\"></i>\n                </button>\n            </div>\n        </div>\n    ").join("");
  const v861 = "\n        <div style=\"padding:0.5rem;\">\n            <div style=\"display:flex; align-items:center; gap:0.5rem; margin-bottom:1.25rem;\">\n                <div style=\"background:#f1f5f9; color:#475569; width:36px; height:36px; border-radius:10px; display:flex; align-items:center; justify-content:center;\">\n                    <i data-lucide=\"book-open\" style=\"width:20px; height:20px;\"></i>\n                </div>\n                <h2 style=\"font-size:1.15rem; font-weight:800; margin:0;\">Subject Management</h2>\n            </div>\n\n            <p style=\"font-size:0.75rem; color:var(--text-muted); margin-bottom:1rem; line-height:1.4;\">\n                Total active subjects: <b>" + allSubjects.length + "</b>. Teachers will see these subjects when assigning homework or entering marks.\n            </p>\n\n            <div style=\"max-height:220px; overflow-y:auto; margin-bottom:1.25rem; padding-right:4px;\">\n                " + (allSubjects.length === 0 ? "\n                    <p style=\"text-align:center; color:var(--text-muted); padding:1rem; font-size:0.8rem;\">No subjects added yet.</p>\n                " : v860) + "\n            </div>\n\n            <div style=\"border-top:1px solid #e2e8f0; padding-top:1rem;\">\n                <h4 style=\"margin:0 0 0.5rem 0; font-size:0.85rem; font-weight:800; color:var(--text-main);\">Add New Subject</h4>\n                <div style=\"display:flex; gap:0.5rem;\">\n                    <input type=\"text\" id=\"new-subject-name\" placeholder=\"Subject Name (e.g. Science)\" style=\"flex:1; padding:0.55rem 0.75rem; border:1px solid #cbd5e1; border-radius:10px; font-size:0.85rem;\" />\n                    <button class=\"btn btn-primary\" onclick=\"window.addSubject()\" style=\"padding:0.55rem 1.1rem; border-radius:10px; font-size:0.85rem; font-weight:800;\">Add</button>\n                </div>\n            </div>\n        </div>\n    ";
  openModal(v861);
  if (window.lucide) {
    lucide.createIcons();
  }
};
window.editSubject = async function (v864) {
  const v865 = prompt("Enter new name for subject \"" + v864 + "\":", v864);
  if (v865 === null) {
    return;
  }
  const v866 = v865.trim();
  if (!v866) {
    toast("Subject name cannot be empty");
    return;
  }
  if (v866 === v864) {
    return;
  }
  if (allSubjects.includes(v866)) {
    toast("Subject already exists");
    return;
  }
  try {
    toast("Updating subject...");
    const {
      error: v867
    } = await v1.from("subjects").update({
      name: v866
    }).eq("name", v864);
    if (v867) {
      throw v867;
    }
    toast("✅ Subject renamed successfully!");
    await loadSubjects(true);
    window.renderSubjectsModal();
  } catch (v868) {
    console.error("editSubject error", v868);
    toast("Error renaming subject: " + v868.message);
  }
};
window.addSubject = async function () {
  const v869 = document.getElementById("new-subject-name");
  const v870 = v869?.value?.trim();
  if (!v870) {
    toast("Please enter a subject name");
    return;
  }
  if (allSubjects.includes(v870)) {
    toast("Subject already exists");
    return;
  }
  try {
    toast("Adding subject...");
    const {
      error: v871
    } = await v1.from("subjects").insert({
      name: v870,
      sort_order: allSubjects.length + 1
    });
    if (v871) {
      throw v871;
    }
    toast("✅ Subject added!");
    await loadSubjects(true);
    window.renderSubjectsModal();
  } catch (v872) {
    console.error("addSubject error", v872);
    toast("Error adding subject: " + v872.message);
  }
};
window.deleteSubject = async function (v873) {
  if (!confirm("Are you sure you want to delete \"" + v873 + "\"? Teachers won't be able to select it for new homework/marks.")) {
    return;
  }
  try {
    toast("Deleting subject...");
    const {
      error: v874
    } = await v1.from("subjects").delete().eq("name", v873);
    if (v874) {
      throw v874;
    }
    toast("✅ Subject deleted!");
    await loadSubjects(true);
    window.renderSubjectsModal();
  } catch (v875) {
    console.error("deleteSubject error", v875);
    toast("Error deleting subject: " + v875.message);
  }
};
window.exportTeachers = async function () {
  try {
    toast("Preparing teacher export...", 2000);
    const {
      data: v876,
      error: v877
    } = await v1.from("profiles").select("id, full_name, email, phone, mobile, description, assigned_classes").eq("role", "teacher").order("full_name");
    if (v877) {
      throw v877;
    }
    if (!v876 || v876.length === 0) {
      toast("No teachers to export");
      return;
    }
    const v878 = v876.map(v883 => {
      let v884 = "No classes assigned";
      try {
        if (v883.assigned_classes) {
          const v885 = typeof v883.assigned_classes === "string" ? JSON.parse(v883.assigned_classes) : v883.assigned_classes;
          if (Array.isArray(v885)) {
            v884 = v885.join(", ");
          } else if (v885 && v885.assignments) {
            v884 = v885.assignments.map(v886 => {
              const v887 = v886.isHomeroom ? " (Homeroom)" : "";
              const v888 = v886.subjects && v886.subjects.length > 0 ? " [" + v886.subjects.join(", ") + "]" : "";
              return "" + v886.className + v887 + v888;
            }).join(" | ");
          }
        }
      } catch (v889) {
        v884 = String(v883.assigned_classes || "");
      }
      return {
        Name: v883.full_name || "",
        Email: v883.email || "",
        Phone: v883.mobile || "",
        "Bio / Description": v883.description || "",
        "Assigned Classes": v884
      };
    });
    const v879 = XLSX.utils.json_to_sheet(v878);
    const v880 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(v880, v879, "Teachers");
    const v881 = new Date().toISOString().split("T")[0];
    const v882 = "Holy_Garden_Teachers_" + v881 + ".xlsx";
    await window.saveExcel(v880, v882);
    toast("Exported: " + v882);
  } catch (v890) {
    console.error("Teacher export failed", v890);
    toast("Export failed: " + v890.message);
  }
};
window.initCASData = function () {
  const v891 = document.getElementById("cas-class");
  if (v891) {
    const v892 = CLASS_OPTIONS.filter(v893 => v893.match(/grade\s*[1-5]$/i) || v893.match(/^class\s*[1-5]$/i) || ["PG", "Nursery", "LKG", "UKG"].includes(v893));
    v891.innerHTML = "<option value=\"\">-- Class --</option>" + v892.map(v894 => "<option value=\"" + escapeHtml(v894) + "\">" + escapeHtml(v894) + "</option>").join("");
  }
};
window.onCasClassChange = function () {
  const v895 = document.getElementById("cas-class")?.value;
  const v896 = document.getElementById("cas-student");
  const v897 = document.getElementById("cas-subject");
  const v898 = document.getElementById("cas-unsupported-alert");
  const v899 = document.getElementById("cas-content-wrap");
  if (!v895) {
    if (v896) {
      v896.innerHTML = "<option value=\"\">-- Student --</option>";
    }
    if (v897) {
      v897.innerHTML = "<option value=\"\">-- Subject --</option>";
    }
    return;
  }
  if (!v895.match(/grade\s*[1-5]$/i) && !v895.match(/^class\s*[1-5]$/i) && !["PG", "Nursery", "LKG", "UKG"].includes(v895)) {
    if (v898) {
      v898.style.display = "block";
    }
    if (v899) {
      v899.innerHTML = "";
    }
    return;
  } else if (v898) {
    v898.style.display = "none";
  }
  const v900 = allStudents.filter(v901 => v901.class === v895);
  if (v896) {
    v896.innerHTML = "<option value=\"\">-- Student --</option>" + v900.map(v902 => "<option value=\"" + v902.id + "\">" + escapeHtml(v902.name) + " (Roll: " + (v902.roll || "-") + ")</option>").join("");
  }
  if (window.CAS_CONFIG && window.CAS_CONFIG.subjects) {
    let v903 = Object.keys(window.CAS_CONFIG.subjects);
    v903 = v903.filter(v904 => {
      const v905 = window.CAS_CONFIG.subjects[v904];
      if (v905.classes && v905.classes.length > 0) {
        const v906 = v895.replace(/grade/i, "Class").trim();
        return v905.classes.includes(v906);
      }
      return true;
    });
    if (v897) {
      v897.innerHTML = "<option value=\"\">-- Subject --</option>" + v903.map(v907 => "<option value=\"" + escapeHtml(v907) + "\">" + escapeHtml(v907) + "</option>").join("");
    }
  }
};
window.onCasSubjectChange = function () {
  const v908 = document.getElementById("cas-subject")?.value;
  const v909 = document.getElementById("cas-theme");
  const v910 = document.getElementById("cas-class")?.value;
  if (!v908 || !window.CAS_CONFIG || !window.CAS_CONFIG.subjects[v908]) {
    if (v909) {
      v909.innerHTML = "<option value=\"\">-- Theme --</option>";
    }
    return;
  }
  const v911 = window.getCASSubjectConfig(v908, v910 || "");
  if (v909 && v911 && v911.themes) {
    v909.innerHTML = "<option value=\"\">-- Theme --</option>" + v911.themes.map(v912 => "<option value=\"" + escapeHtml(v912) + "\">" + escapeHtml(v912) + "</option>").join("");
  }
  window.loadCASData();
};
window.loadCASData = async function () {
  const v913 = document.getElementById("cas-student")?.value;
  const v914 = document.getElementById("cas-subject")?.value;
  const v915 = document.getElementById("cas-theme")?.value;
  const v916 = document.getElementById("cas-content-wrap");
  const v917 = document.getElementById("cas-class")?.value;
  const v918 = document.getElementById("cas-term")?.value || "First Term";
  if (!v916) {
    return;
  }
  if (!v913 || !v914 || !v915 || !v917) {
    v916.innerHTML = "<div style=\"text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;\">Please select Class, Student, Subject, and Theme to load evaluations.</div>";
    return;
  }
  const isEarlyAdmin = ["PG", "Nursery", "LKG", "UKG"].includes(v917);
  const v919 = isEarlyAdmin ? v917 : (v917.match(/grade\s*[1-3]$/i) || v917.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");
  const v920 = window.getCASSubjectConfig(v914, v917);
  if (!v920) {
    return;
  }
  v916.innerHTML = "<div style=\"text-align:center; padding:2rem;\"><div class=\"spinner\" style=\"margin:0 auto\"></div><p style=\"color:var(--text-muted);margin-top:0.5rem;\">Loading CAS...</p></div>";
  try {
    const normSelectedTheme = window.normalizeNepaliText ? window.normalizeNepaliText(v915) : (v915 || "").trim();
    const {
      data: v921,
      error: v922
    } = await v1.from("cas_learning_outcomes").select("*").eq("subject", v914).eq("class_level", v919);
    if (v922) {
      throw v922;
    }
    let v923 = (v921 || []).filter(item => {
      if (!v915 || v915 === "General" || v915 === "सबै") return true;
      const normItemTheme = window.normalizeNepaliText ? window.normalizeNepaliText(item.theme) : (item.theme || "").trim();
      return normItemTheme === normSelectedTheme || normItemTheme.includes(normSelectedTheme) || normSelectedTheme.includes(normItemTheme);
    });
    
    // Grade-based indicator filtering (Class 1, 2, 3, 4, 5 client-side prefix matching)
    const gradeMatch = v917.match(/\d+/);
    const gradeNum = gradeMatch ? gradeMatch[0] : null;
    if (gradeNum) {
      v923 = v923.filter(item => {
        const parts = item.indicator_code.split('-');
        if (parts.length >= 2 && !isNaN(parts[1])) {
          return parts[1] === gradeNum;
        }
        return true;
      });
    }

    if (window.reconcileCASOutcomesWithConfig) {
      v923 = window.reconcileCASOutcomesWithConfig(v921 || [], v914, v917, v915);
    } else if (v923.length === 0) {
      v923 = v920.criteria
        .filter(c => {
          if (!c.theme && !c.skill) return true;
          const cTheme = window.normalizeNepaliText ? window.normalizeNepaliText(c.theme || c.skill) : (c.theme || c.skill || '').trim();
          return !cTheme || cTheme === normSelectedTheme || cTheme.includes(normSelectedTheme) || normSelectedTheme.includes(cTheme);
        })
        .map((v933, v934) => ({
          id: window.generateCASUUID ? window.generateCASUUID(v933.code || (v914 + "-" + v915 + "-" + v934)) : ("fallback-" + v934),
          indicator_code: v933.code || "IND-" + (v934 + 1),
          description: v933.desc || v933.description || v933,
          subject: v914,
          class_level: v919,
          theme: v915
        }));
    }
    const {
      data: v924,
      error: v925
    } = await v1.from("cas_student_portfolio_log").select("*").eq("student_id", v913).eq("term_id", v918);
    if (v925) {
      throw v925;
    }
    const v926 = v924 || [];
    const adminPortMetaId = window.generateCASUUID ? window.generateCASUUID("portfolio-metadata-" + v915) : ("portfolio-metadata-" + v915);
    const adminPortMeta = v926.find(log => log.outcome_id === adminPortMetaId || log.outcome_id === "portfolio-metadata-" + v915) || {};
    const adminRepWorks = adminPortMeta.phase1_method || "";
    const adminParentInformed = adminPortMeta.phase1_rating === 1;
    const adminParentInformedDate = adminPortMeta.phase2_date ? String(adminPortMeta.phase2_date).substring(0, 10) : "";

    const normAdminClsKey = window.normalizeCASClassName ? window.normalizeCASClassName(v917) : v917;
    const adminHelpPanelHTML = window.renderCASUnitHelpPanels
      ? window.renderCASUnitHelpPanels(normAdminClsKey, v914, v915, "admin-cas")
      : "";
    let v927 = adminHelpPanelHTML + "<div class=\"card\" style=\"padding:1.5rem; overflow-x:auto;\">";
    let v928 = 0;
    let v929 = 0;
    const cdc2083Methods = window.CDC_2083_ASSESSMENT_METHODS || (window.CAS_CONFIG?.assessmentMethods?.["4-5"]) || [
      "अवलोकन (Observation)",
      "मौखिक कार्य (Oral Work)",
      "लिखित कार्य (Written Work)",
      "कुराकानी, छलफल (Conversation / Discussion)",
      "परियोजना कार्य (Project Work)",
      "प्रयोगात्मक कार्य (Practical Work)",
      "कार्यसम्पादन तथा प्रदर्शन (Performance / Demonstration)",
      "सहपाठी मूल्याङ्कन (Peer Assessment)",
      "स्व मूल्याङ्कन (Self Assessment)",
      "अभिभावक प्रतिक्रिया (Parent Feedback)"
    ];
    const buildAdminMethodOpts = (curVal) => {
      const normVal = window.normalizeCASAssessmentMethod ? window.normalizeCASAssessmentMethod(curVal) : curVal;
      const list = (normVal && !cdc2083Methods.includes(normVal)) ? [normVal, ...cdc2083Methods] : cdc2083Methods;
      return list.map(m => "<option value=\"" + escapeHtml(m) + "\" " + (normVal === m ? "selected" : "") + ">" + escapeHtml(m) + "</option>").join("");
    };
    const ADMIN_DISABILITY_OPTIONS = [
      { value: "", label: "None" },
      { value: "low_vision", label: "Low Vision (Large Print/Extra Time)" },
      { value: "blind", label: "Blind (Braille/Audio)" },
      { value: "computer_alt", label: "Computer/Software Alternative" },
      { value: "hearing_impairment", label: "Hearing Impairment" },
      { value: "physical_disability", label: "Physical Disability" },
      { value: "intellectual_disability", label: "Intellectual Disability" }
    ];
    if (v919 === "1-3" || isEarlyAdmin) {
      v927 += "<h3 style=\"margin-top:0; color:var(--primary); font-size:1rem; font-weight:800;\">" + (isEarlyAdmin ? "Pre-Primary (" + escapeHtml(v919) + ") Continuous Monitoring" : "Class 1-3 Continuous Monitoring (100% CAS — CDC 2083)") + "</h3>";
      v927 += "<table style=\"width:100%; border-collapse:collapse; text-align:left; font-size:0.9rem;\">";
      v927 += "<thead><tr style=\"border-bottom:2px solid var(--border);\"><th style=\"padding:0.75rem 0.5rem;\">Learning Outcome / Indicator</th><th style=\"padding:0.75rem 0.5rem; width:220px;\">Regular Rating (1 - 4) & Method</th><th style=\"padding:0.75rem 0.5rem; width:220px;\">After Additional Support (1 - 4)</th></tr></thead><tbody>";
      v923.forEach(v935 => {
        const v936 = v926.find(v946 => v946.outcome_id === v935.id || (v935.id.startsWith && v935.id.startsWith("fallback-") && v946.outcome_id === v935.id));
        const v937 = v936 ? v936.phase1_rating : "";
        const v938 = v936 && v936.phase1_method ? v936.phase1_method : cdc2083Methods[0];
        const v939 = v936 ? v936.phase2_rating : "";
        const v940 = v936 && v936.phase2_method ? v936.phase2_method : cdc2083Methods[1];
        const v941 = v936 ? v936.remedial_status : "";
        const disOvA13 = v936 ? (v936.disability_override || "") : "";
        const p1RemA13 = v936 ? (v936.phase1_remarks || "") : "";
        const p2RemA13 = v936 ? (v936.phase2_remarks || "") : "";
        const v942 = v937 ? parseInt(v937, 10) : null;
        const v943 = v939 ? parseInt(v939, 10) : null;
        if (v943 !== null && !isNaN(v943)) {
          v928 += v943;
          v929++;
        } else if (v942 !== null && !isNaN(v942)) {
          v928 += v942;
          v929++;
        }
        const p2Warn13 = (v943 === 1 || v943 === 2) ? "<div style=\"background:#fee2e2; color:#b91c1c; padding:0.3rem; border-radius:6px; font-size:0.72rem; font-weight:700; margin-top:0.25rem;\">⚠️ उपचारात्मक शिक्षण योजना आवश्यक (Remedial Teaching Plan Required)</div>" : "";
        const objDetailsA13 = window.getTopicObjectiveDetails ? window.getTopicObjectiveDetails(v935.indicator_code, v914, v915, v935.description, normAdminClsKey) : { description: v935.description, rubrics: {} };
        const cleanDescA13 = window.sanitizeNepaliText ? window.sanitizeNepaliText(objDetailsA13.description || v935.description) : (objDetailsA13.description || v935.description);
        const indRubricHtmlA13 = window.renderCASIndicatorRubricDetails ? window.renderCASIndicatorRubricDetails(v935.indicator_code, normAdminClsKey) : "";
        v927 += "<tr style=\"border-bottom:1px solid #f1f5f9;\">\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <span style=\"font-weight:700; color:var(--primary); font-size:0.75rem; display:block;\">[" + v935.indicator_code + "]</span>\n                        <span style=\"color:var(--text-main); font-weight:500; white-space: pre-line; display: block; line-height: 1.5; margin-top: 0.25rem;\">" + escapeHtml(cleanDescA13) + "</span>\n                        " + indRubricHtmlA13 + (v941 === "Requires Support" ? "<span class=\"badge badge-a\" style=\"margin-left:0.5rem; background:#fee2e2; color:#dc2626; padding:2px 6px; border-radius:4px; font-size:0.7rem; font-weight:700;\">Requires Support</span>" : "") + p2Warn13 + "\n                        <div style=\"margin-top:0.35rem;\"><select class=\"form-input\" style=\"padding:0.15rem 0.3rem; font-size:0.7rem; height:auto; max-width:220px;\" title=\"Disability Accommodation\" onchange=\"window.saveAdminCASDisability('" + v913 + "', '" + v935.id + "', this.value)\">" + ADMIN_DISABILITY_OPTIONS.map(opt => "<option value=\"" + opt.value + "\" " + (disOvA13 === opt.value ? "selected" : "") + ">Accommodation: " + opt.label + "</option>").join("") + "</select></div>\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <div style=\"display:flex; gap:0.25rem; margin-bottom:0.35rem;\">\n                            " + [1, 2, 3, 4].map(v947 => "\n                                <button class=\"btn btn-sm " + (v942 === v947 ? "btn-primary" : "btn-ghost") + "\" title=\"" + escapeHtml((objDetailsA13.rubrics && objDetailsA13.rubrics[v947]) || ("Level " + v947)) + "\" style=\"flex:1; padding:0.25rem; font-weight:700;\" onclick=\"window.savePortfolioLog('" + v913 + "', '" + v935.id + "', 1, " + v947 + ", document.getElementById('method-p1-" + v935.id + "').value)\">" + v947 + "</button>\n                            ").join("") + "\n                        </div>\n                        <select id=\"method-p1-" + v935.id + "\" class=\"form-input\" style=\"padding:0.25rem; font-size:0.75rem; height:auto;\" onchange=\"window.savePortfolioLog('" + v913 + "', '" + v935.id + "', 1, " + (v942 || "null") + ", this.value)\">\n                            " + buildAdminMethodOpts(v938) + "\n                        </select>\n                        <input type=\"text\" id=\"remarks-p1-" + v935.id + "\" class=\"form-input\" style=\"margin-top:0.25rem; padding:0.2rem 0.35rem; font-size:0.7rem; height:auto;\" placeholder=\"कैफियत / Remarks...\" value=\"" + escapeHtml(p1RemA13) + "\" onblur=\"window.saveAdminCASRemarks('" + v913 + "', '" + v935.id + "', 1, this.value)\">\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        " + (v942 === 1 || v942 === 2 ? "\n                            <div style=\"display:flex; gap:0.25rem; margin-bottom:0.35rem;\">\n                                " + [1, 2, 3, 4].map(v949 => "\n                                    <button class=\"btn btn-sm " + (v943 === v949 ? "btn-primary" : "btn-ghost") + "\" title=\"" + escapeHtml((objDetailsA13.rubrics && objDetailsA13.rubrics[v949]) || ("Level " + v949)) + "\" style=\"flex:1; padding:0.25rem; font-weight:700;\" onclick=\"window.savePortfolioLog('" + v913 + "', '" + v935.id + "', 2, " + v949 + ", document.getElementById('method-p2-" + v935.id + "').value)\">" + v949 + "</button>\n                                ").join("") + "\n                            </div>\n                            <select id=\"method-p2-" + v935.id + "\" class=\"form-input\" style=\"padding:0.25rem; font-size:0.75rem; height:auto;\" onchange=\"window.savePortfolioLog('" + v913 + "', '" + v935.id + "', 2, " + (v943 || "null") + ", this.value)\">\n                                " + buildAdminMethodOpts(v940) + "\n                            </select>\n                            <input type=\"text\" id=\"remarks-p2-" + v935.id + "\" class=\"form-input\" style=\"margin-top:0.25rem; padding:0.2rem 0.35rem; font-size:0.7rem; height:auto;\" placeholder=\"सहायता कैफियत / Support remarks...\" value=\"" + escapeHtml(p2RemA13) + "\" onblur=\"window.saveAdminCASRemarks('" + v913 + "', '" + v935.id + "', 2, this.value)\">\n                        " : "<span style=\"color:var(--text-muted); font-size:0.8rem; font-style:italic;\">No support needed</span>") + "\n                    </td>\n                </tr>";
      });
      v927 += "</tbody></table>";
    } else {
      v927 += "<h3 style=\"margin-top:0; color:var(--primary); font-size:1rem; font-weight:800;\">Class 4-5 Continuous Evaluation (100% CAS — CDC 2083)</h3>";
      v927 += "<table style=\"width:100%; border-collapse:collapse; text-align:left; font-size:0.9rem;\">";
      v927 += "<thead><tr style=\"border-bottom:2px solid var(--border);\"><th style=\"padding:0.75rem 0.5rem;\">Competency / Criteria</th><th style=\"padding:0.75rem 0.5rem; text-align:center; width:210px;\">Achievement Rating (1 - 4) & Method</th><th style=\"padding:0.75rem 0.5rem; text-align:center; width:210px;\">Remedial Rating (1 - 4) & Method</th></tr></thead><tbody>";
      v923.forEach(v951 => {
        const v952 = v926.find(v958 => v958.outcome_id === v951.id || (v951.id.startsWith && v951.id.startsWith("fallback-") && v958.outcome_id === v951.id));
        const v953 = v952 ? v952.phase1_rating : "";
        const v953m = v952 && v952.phase1_method ? v952.phase1_method : cdc2083Methods[0];
        const v954 = v952 ? v952.phase2_rating : "";
        const v954m = v952 && v952.phase2_method ? v952.phase2_method : cdc2083Methods[1];
        const disOvA45 = v952 ? (v952.disability_override || "") : "";
        const p1RemA45 = v952 ? (v952.phase1_remarks || "") : "";
        const p2RemA45 = v952 ? (v952.phase2_remarks || "") : "";
        const v955 = v953 ? parseInt(v953, 10) : null;
        const v956 = v954 ? parseInt(v954, 10) : null;
        if (v956 !== null && !isNaN(v956)) {
          v928 += v956;
          v929++;
        } else if (v955 !== null && !isNaN(v955)) {
          v928 += v955;
          v929++;
        }
        const p2Warn45 = (v956 === 1 || v956 === 2) ? "<div style=\"background:#fee2e2; color:#b91c1c; padding:0.35rem; border-radius:6px; font-size:0.75rem; font-weight:700; margin-top:0.25rem;\">⚠️ उपचारात्मक शिक्षण योजना आवश्यक (Remedial Teaching Plan Required)</div>" : "";
        const objDetailsA45 = window.getTopicObjectiveDetails ? window.getTopicObjectiveDetails(v951.indicator_code, v914, v915, v951.description, normAdminClsKey) : { description: v951.description, rubrics: {} };
        const cleanDescA45 = window.sanitizeNepaliText ? window.sanitizeNepaliText(objDetailsA45.description || v951.description) : (objDetailsA45.description || v951.description);
        const indRubricHtmlA45 = window.renderCASIndicatorRubricDetails ? window.renderCASIndicatorRubricDetails(v951.indicator_code, normAdminClsKey) : "";
        v927 += "<tr style=\"border-bottom:1px solid #f1f5f9;\">\n                    <td style=\"padding:0.75rem 0.5rem;\">\n                        <span style=\"font-weight:700; color:var(--primary); font-size:0.75rem; display:block;\">[" + v951.indicator_code + "]</span>\n                        <span style=\"color:var(--text-main); font-weight:500; white-space: pre-line; display: block; line-height: 1.5; margin-top: 0.25rem;\">" + escapeHtml(cleanDescA45) + "</span>\n                        " + indRubricHtmlA45 + ((v955 === 1 || v955 === 2) && v956 === null ? "<div style=\"background:#fee2e2; color:#dc2626; padding:0.35rem; border-radius:6px; font-size:0.75rem; font-weight:700; margin-top:0.25rem;\">⚠️ Corrective teaching required! Log Phase 2 support score.</div>" : "") + p2Warn45 + "\n                        <div style=\"margin-top:0.35rem;\"><select class=\"form-input\" style=\"padding:0.15rem 0.3rem; font-size:0.7rem; height:auto; max-width:220px;\" title=\"Disability Accommodation\" onchange=\"window.saveAdminCASDisability('" + v913 + "', '" + v951.id + "', this.value)\">" + ADMIN_DISABILITY_OPTIONS.map(opt => "<option value=\"" + opt.value + "\" " + (disOvA45 === opt.value ? "selected" : "") + ">Accommodation: " + opt.label + "</option>").join("") + "</select></div>\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center;\">\n                        <div style=\"display:flex; gap:0.25rem; justify-content:center; margin-bottom:0.35rem;\">\n                            " + [1, 2, 3, 4].map(v959 => "\n                                <button class=\"btn btn-sm " + (v955 === v959 ? "btn-primary" : "btn-ghost") + "\" title=\"" + escapeHtml((objDetailsA45.rubrics && objDetailsA45.rubrics[v959]) || ("Level " + v959)) + "\" style=\"width:30px; padding:0.25rem; font-weight:700;\" onclick=\"window.savePortfolioLog('" + v913 + "', '" + v951.id + "', 1, " + v959 + ", document.getElementById('method-p1-" + v951.id + "').value)\">" + v959 + "</button>\n                            ").join("") + "\n                        </div>\n                        <select id=\"method-p1-" + v951.id + "\" class=\"form-input\" style=\"padding:0.25rem; font-size:0.75rem; height:auto;\" onchange=\"window.savePortfolioLog('" + v913 + "', '" + v951.id + "', 1, " + (v955 || "null") + ", this.value)\">\n                            " + buildAdminMethodOpts(v953m) + "\n                        </select>\n                        <input type=\"text\" id=\"remarks-p1-" + v951.id + "\" class=\"form-input\" style=\"margin-top:0.25rem; padding:0.2rem 0.35rem; font-size:0.7rem; height:auto;\" placeholder=\"कैफियत / Remarks...\" value=\"" + escapeHtml(p1RemA45) + "\" onblur=\"window.saveAdminCASRemarks('" + v913 + "', '" + v951.id + "', 1, this.value)\">\n                    </td>\n                    <td style=\"padding:0.75rem 0.5rem; text-align:center;\">\n                        " + (v955 === 1 || v955 === 2 ? "\n                            <div style=\"display:flex; gap:0.25rem; justify-content:center; margin-bottom:0.35rem;\">\n                                " + [1, 2, 3, 4].map(v960 => "\n                                    <button class=\"btn btn-sm " + (v956 === v960 ? "btn-primary" : "btn-ghost") + "\" title=\"" + escapeHtml((objDetailsA45.rubrics && objDetailsA45.rubrics[v960]) || ("Level " + v960)) + "\" style=\"width:30px; padding:0.25rem; font-weight:700;\" onclick=\"window.savePortfolioLog('" + v913 + "', '" + v951.id + "', 2, " + v960 + ", document.getElementById('method-p2-" + v951.id + "').value)\">" + v960 + "</button>\n                                ").join("") + "\n                            </div>\n                            <select id=\"method-p2-" + v951.id + "\" class=\"form-input\" style=\"padding:0.25rem; font-size:0.75rem; height:auto;\" onchange=\"window.savePortfolioLog('" + v913 + "', '" + v951.id + "', 2, " + (v956 || "null") + ", this.value)\">\n                                " + buildAdminMethodOpts(v954m) + "\n                            </select>\n                            <input type=\"text\" id=\"remarks-p2-" + v951.id + "\" class=\"form-input\" style=\"margin-top:0.25rem; padding:0.2rem 0.35rem; font-size:0.7rem; height:auto;\" placeholder=\"सहायता कैफियत / Support remarks...\" value=\"" + escapeHtml(p2RemA45) + "\" onblur=\"window.saveAdminCASRemarks('" + v913 + "', '" + v951.id + "', 2, this.value)\">\n                        " : "<span style=\"color:var(--text-muted); font-size:0.8rem; font-style:italic;\">No support needed</span>") + "\n                    </td>\n                </tr>";
      });
      v927 += "</tbody></table>";
    }
    const v930 = v929 * 4;
    const v931 = v930 > 0 ? Math.round(v928 / v930 * 100) : 0;
    const v965 = window.getCASGradeFor45
      ? window.getCASGradeFor45(v931)
      : (v931 >= 90 ? { grade: "A+", gpa: "4.0" } : v931 >= 80 ? { grade: "A", gpa: "3.6" } : v931 >= 70 ? { grade: "B+", gpa: "3.2" } : v931 >= 60 ? { grade: "B", gpa: "2.8" } : v931 >= 50 ? { grade: "C+", gpa: "2.4" } : v931 >= 40 ? { grade: "C", gpa: "2.0" } : v931 >= 35 ? { grade: "D", gpa: "1.6" } : { grade: "NG", gpa: "-" });
    let v932 = "\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Total Score</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--text-main);\">" + v928 + " <span style=\"font-size:1rem; color:var(--text-muted); font-weight:500;\">/ " + v930 + "</span></div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Evaluated</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--text-main);\">" + v929 + " <span style=\"font-size:1rem; color:var(--text-muted); font-weight:500;\">/ " + v923.length + "</span></div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Achievement %</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--text-main);\">" + v931 + "%</div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">Grade</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--text-main);\">" + (v965.grade || "-") + "</div>\n                </div>\n                <div>\n                    <div style=\"font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:700;\">GPA</div>\n                    <div style=\"font-size:1.5rem; font-weight:800; color:var(--primary);\">" + (v965.gpa || "-") + "</div>\n                </div>\n            ";
    // Project & Practical Work Records Card (CDC 2083 p.7)
    const aLvl4 = window.getCASRatingLevelInfo ? window.getCASRatingLevelInfo(4, normAdminClsKey) : { label: "उच्च" };
    const aLvl3 = window.getCASRatingLevelInfo ? window.getCASRatingLevelInfo(3, normAdminClsKey) : { label: "प्रवीण" };
    const aLvl2 = window.getCASRatingLevelInfo ? window.getCASRatingLevelInfo(2, normAdminClsKey) : { label: "सामान्य" };
    const aLvl1 = window.getCASRatingLevelInfo ? window.getCASRatingLevelInfo(1, normAdminClsKey) : { label: "सामान्यभन्दा कम" };
    v927 += `
      <div id="admin-cas-proj-prac-card" style="margin-top:1.25rem; padding:1.25rem; background:#f0fdf4; border-radius:8px; border:1px solid #bbf7d0; margin-bottom:1rem;">
        <h4 style="margin-top:0; color:#166534; font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem; margin-bottom:0.75rem;">
          <i data-lucide="flask-conical" style="width:16px; height:16px;"></i> Project &amp; Practical Work Records (परियोजना तथा प्रयोगात्मक कार्य अभिलेख)
        </h4>
        <div id="admin-cas-proj-prac-list" style="margin-bottom:0.75rem; font-size:0.78rem; color:#14532d;">Loading records...</div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:0.5rem; margin-bottom:0.5rem;">
          <input type="text" id="admin-cas-pp-unit" class="form-input" style="font-size:0.75rem; padding:0.3rem;" placeholder="Unit / Theme" value="${escapeHtml(v915)}">
          <select id="admin-cas-pp-type" class="form-input" style="font-size:0.75rem; padding:0.3rem;">
            <option value="project">Project (परियोजना)</option>
            <option value="practical">Practical (प्रयोगात्मक)</option>
          </select>
          <select id="admin-cas-pp-rating" class="form-input" style="font-size:0.75rem; padding:0.3rem;">
            <option value="4">Level 4 (${escapeHtml(aLvl4.label)})</option>
            <option value="3" selected>Level 3 (${escapeHtml(aLvl3.label)})</option>
            <option value="2">Level 2 (${escapeHtml(aLvl2.label)})</option>
            <option value="1">Level 1 (${escapeHtml(aLvl1.label)})</option>
          </select>
          <input type="date" id="admin-cas-pp-date" class="form-input" style="font-size:0.75rem; padding:0.3rem;" value="${new Date().toISOString().substring(0, 10)}">
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem; margin-bottom:0.5rem;">
          <input type="text" id="admin-cas-pp-outcomes" class="form-input" style="font-size:0.75rem; padding:0.3rem;" placeholder="Outcomes Covered (e.g. MAT-4-1-1, MAT-4-1-2)">
          <input type="text" id="admin-cas-pp-title" class="form-input" style="font-size:0.75rem; padding:0.3rem;" placeholder="Title / Work Details (शीर्षक/विवरण) *">
        </div>
        <textarea id="admin-cas-pp-feedback" class="form-input" style="height:46px; font-size:0.75rem; padding:0.35rem; margin-bottom:0.5rem;" placeholder="Feedback / Suggestions (दिइएको सुझाव)..."></textarea>
        <button class="btn btn-primary btn-sm btn-block" style="background:#15803d; border-color:#15803d; font-size:0.78rem; font-weight:700;" onclick="window.saveAdminCASProjectPracticalLog('${v913}', '${escapeHtml(v914)}', '${escapeHtml(v918)}', '${escapeHtml(v919)}')">
          <i data-lucide="plus-circle" style="width:14px; height:14px;"></i> Add Project / Practical Log
        </button>
      </div>
    `;
    // Student Portfolio (Karyasanchayika) & Parent Consultation Card in Admin CAS
    v927 += `
      <div style="margin-top:1rem; padding:1.25rem; background:#eff6ff; border-radius:8px; border:1px solid #bfdbfe; margin-bottom:1rem;">
        <h4 style="margin-top:0; color:#1e40af; font-size:0.85rem; font-weight:800; display:flex; align-items:center; gap:0.4rem; margin-bottom:0.75rem;">
          <i data-lucide="folder-open" style="width:16px; height:16px;"></i> Student Portfolio (कार्यसञ्चयिका) &amp; Parent Consultation Log
        </h4>
        <div style="margin-bottom:0.65rem;">
          <label style="font-size:0.75rem; font-weight:700; color:#1e3a8a; display:block; margin-bottom:0.25rem;">Representative Works / Tasks (प्रतिनिधि कार्यहरू — १–३ नमुना कार्य):</label>
          <textarea id="admin-cas-portfolio-works" class="form-input" rows="2" style="width:100%; font-size:0.8rem; padding:0.45rem;" placeholder="e.g., Unit project poster, reading log, handwriting sample...">${escapeHtml(adminRepWorks)}</textarea>
        </div>
        <div style="display:flex; align-items:center; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.65rem;">
          <label style="display:inline-flex; align-items:center; gap:0.35rem; font-size:0.78rem; font-weight:700; color:#1e3a8a; cursor:pointer;">
            <input type="checkbox" id="admin-cas-parent-informed" ${adminParentInformed ? "checked" : ""}> Parent Informed / Consulted (अभिभावकलाई जानकारी गराइएको)
          </label>
          <input type="date" id="admin-cas-parent-informed-date" class="form-input" style="font-size:0.75rem; padding:0.25rem 0.45rem; width:auto;" value="${escapeHtml(adminParentInformedDate)}">
        </div>
        <button class="btn btn-primary btn-sm" style="font-size:0.76rem; font-weight:700;" onclick="window.saveAdminCASPortfolioMetadata('${v913}', '${escapeHtml(v915)}')">
          <i data-lucide="save" style="width:14px; height:14px;"></i> Save Portfolio &amp; Parent Log
        </button>
      </div>
    `;
    v927 += "<div style=\"margin-top:1.5rem; padding:1.25rem; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;\">\n            <div style=\"display:grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap:1rem; text-align:center; margin-bottom: 1rem;\">\n                " + v932 + "\n            </div>\n            <button class=\"btn btn-secondary btn-block\" onclick=\"window.printCASReportCard('" + v913 + "', '" + v918 + "')\" style=\"margin-top: 0.75rem; display:flex; align-items:center; justify-content:center; gap:0.5rem;\">\n                <i data-lucide=\"printer\" style=\"width:16px; height:16px;\"></i> Print / Save Report Card\n            </button>\n        </div>";
    v927 += "</div>";
    v916.innerHTML = v927;
    if (window.loadAdminCASProjectPracticalLogs) {
      window.loadAdminCASProjectPracticalLogs(v913, v914, v918, "admin-cas-proj-prac-list");
    }
    if (window.lucide) window.lucide.createIcons();
  } catch (v967) {
    console.error("CAS Load Error:", v967);
    v916.innerHTML = "<div style=\"color:var(--error); padding:2rem; text-align:center;\">Failed to load data: " + v967.message + "</div>";
  }
};
window.saveAdminCASDisability = async function (studentId, outcomeId, accommodation) {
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
      academic_year: window.getCurrentAcademicYearBS ? window.getCurrentAcademicYearBS() : "2083",
      disability_override: accommodation || null,
      evaluated_by: evalUserId,
      updated_at: new Date().toISOString()
    }, { onConflict: "student_id, outcome_id, term_id" });
    if (error) throw error;
    toast("Accommodation updated ✓");
  } catch (err) {
    console.warn("saveAdminCASDisability error:", err);
    toast("Could not save accommodation: " + (err.message || err));
  }
};
window.saveAdminCASPortfolioMetadata = async function (studentId, theme) {
  try {
    const termId = document.getElementById("cas-term")?.value || "First Term";
    const works = document.getElementById("admin-cas-portfolio-works")?.value?.trim() || "";
    const informed = document.getElementById("admin-cas-parent-informed")?.checked ? 1 : 0;
    const dateVal = document.getElementById("admin-cas-parent-informed-date")?.value || null;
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
      const dt = new Date(dateVal);
      if (!isNaN(dt.getTime())) phase2Iso = dt.toISOString();
    }
    const { data: existing } = await v1.from("cas_student_portfolio_log").select("*").eq("student_id", studentId).eq("outcome_id", metaId).eq("term_id", termId).maybeSingle();
    const { error } = await v1.from("cas_student_portfolio_log").upsert({
      ...(existing || {}),
      student_id: studentId,
      outcome_id: metaId,
      term_id: termId,
      academic_year: window.getCurrentAcademicYearBS ? window.getCurrentAcademicYearBS() : "2083",
      phase1_method: works,
      phase1_rating: informed,
      phase2_date: phase2Iso,
      evaluated_by: evalUserId,
      updated_at: new Date().toISOString()
    }, { onConflict: "student_id, outcome_id, term_id" });
    if (error) throw error;
    toast("Portfolio & parent log updated ✓");
    window.loadCASData();
  } catch (err) {
    console.warn("saveAdminCASPortfolioMetadata error:", err);
    toast("Could not save portfolio log: " + (err.message || err));
  }
};
window.saveAdminCASRemarks = async function (studentId, outcomeId, phase, remarksText) {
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
      academic_year: window.getCurrentAcademicYearBS ? window.getCurrentAcademicYearBS() : "2083",
      evaluated_by: evalUserId,
      updated_at: new Date().toISOString()
    };
    const { error } = await v1.from("cas_student_portfolio_log").upsert({
      ...basePayload,
      [colName]: cleanText || null
    }, { onConflict: "student_id, outcome_id, term_id" });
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
    console.warn("saveAdminCASRemarks error:", err);
    toast("Could not save remarks: " + (err.message || err));
  }
};
window.loadAdminCASProjectPracticalLogs = async function (studentId, subject, termId, containerId) {
  const el = document.getElementById(containerId || "admin-cas-proj-prac-list");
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
        el.innerHTML = `<div style="padding:0.5rem; background:#fefce8; border:1px solid #fde047; border-radius:6px; color:#854d0e; font-size:0.74rem;">Table <code>cas_project_practical_logs</code> not yet created. Run <code>supabase/cas_2083_alignment.sql</code> to enable Project/Practical logs.</div>`;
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
    console.warn("loadAdminCASProjectPracticalLogs error:", err);
    el.innerHTML = `<div style="font-size:0.74rem; color:var(--text-muted);">Project/Practical logs unavailable (${escapeHtml(err.message || String(err))}).</div>`;
  }
};
window.saveAdminCASProjectPracticalLog = async function (studentId, subject, termId, classLevel) {
  try {
    const unit = document.getElementById("admin-cas-pp-unit")?.value?.trim() || "";
    const workType = document.getElementById("admin-cas-pp-type")?.value || "project";
    const ratingLevel = parseInt(document.getElementById("admin-cas-pp-rating")?.value || "3", 10);
    const dateVal = document.getElementById("admin-cas-pp-date")?.value || new Date().toISOString().substring(0, 10);
    const outcomesRaw = document.getElementById("admin-cas-pp-outcomes")?.value?.trim() || "";
    const title = document.getElementById("admin-cas-pp-title")?.value?.trim() || "";
    const feedback = document.getElementById("admin-cas-pp-feedback")?.value?.trim() || "";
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
      academic_year: window.getCurrentAcademicYearBS ? window.getCurrentAcademicYearBS() : "2083",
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
    const tEl = document.getElementById("admin-cas-pp-title"); if (tEl) tEl.value = "";
    const oEl = document.getElementById("admin-cas-pp-outcomes"); if (oEl) oEl.value = "";
    const fEl = document.getElementById("admin-cas-pp-feedback"); if (fEl) fEl.value = "";
    window.loadAdminCASProjectPracticalLogs(studentId, subject, termId, "admin-cas-proj-prac-list");
  } catch (err) {
    console.warn("saveAdminCASProjectPracticalLog error:", err);
    toast("Could not save log: " + (err.message || err));
  }
};
window.savePortfolioLog = async function (v968, v969, v970, v971, v972) {
  try {
    const v973 = document.getElementById("cas-term")?.value || "First Term";
    const selectedSub = document.getElementById("cas-subject")?.value || "Continuous Assessment";
    const selectedCls = document.getElementById("cas-class")?.value || "Grade 1";
    const selectedTheme = document.getElementById("cas-theme")?.value || "General";
    const isEarly = ["PG", "Nursery", "LKG", "UKG"].includes(selectedCls);
    const classLevel = isEarly ? selectedCls : (selectedCls.match(/grade\s*[1-3]$/i) || selectedCls.match(/^class\s*[1-3]$/i) ? "1-3" : "4-5");

    const safeOutcomeId = window.generateCASUUID ? window.generateCASUUID(v969) : v969;
    if (window.ensureCASOutcome) {
      await window.ensureCASOutcome(v1, safeOutcomeId, {
        subject: selectedSub,
        class_level: classLevel,
        theme: selectedTheme,
        indicator_code: String(v969),
        description: "CAS Evaluation Indicator " + v969
      });
    }

    const evalUserId = (window.currentUserProfile?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(window.currentUserProfile.id))
      ? window.currentUserProfile.id
      : null;

    const parsedRating = (v971 === "null" || v971 === null || v971 === undefined) ? null : parseInt(v971, 10);
    const v974 = {
      student_id: v968,
      outcome_id: safeOutcomeId,
      term_id: v973,
      academic_year: window.getCurrentAcademicYearBS ? window.getCurrentAcademicYearBS() : "2083",
      evaluated_by: evalUserId,
      updated_at: new Date().toISOString()
    };
    if (v970 === 1) {
      v974.phase1_rating = parsedRating;
      v974.phase1_method = v972;
      v974.phase1_date = new Date().toISOString();
      v974.remedial_status = (parsedRating && parsedRating <= 2) ? "Requires Support" : "Completed";
    } else {
      v974.phase2_rating = parsedRating;
      v974.phase2_method = v972;
      v974.remedial_status = (parsedRating !== null && parsedRating <= 2) ? "Remedial Teaching Plan Required" : "Completed";
      v974.phase2_date = new Date().toISOString();
    }
    const {
      data: v975
    } = await v1.from("cas_student_portfolio_log").select("*").eq("student_id", v968).eq("outcome_id", safeOutcomeId).eq("term_id", v973).maybeSingle();
    const {
      error: v976
    } = await v1.from("cas_student_portfolio_log").upsert({
      ...(v975 || {}),
      ...v974
    }, {
      onConflict: "student_id, outcome_id, term_id"
    });
    if (v976) {
      throw v976;
    }
    toast("Evaluation logged ✓");
    window.loadCASData();
  } catch (v977) {
    console.error("Error saving CAS:", v977);
    toast("Failed to save portfolio rating: " + (v977.message || v977));
  }
};
window.loadEduScoreSync = async function (ev) {
    const btn = ev?.currentTarget || document.getElementById('eduscore-sync-btn');
    if (btn) btn.innerHTML = '<i data-lucide="loader" class="spin"></i> Syncing...';
    try {
        if (typeof loadStudents === 'function') await loadStudents(true);
        const frame = document.getElementById('eduscore-frame');
        if (!frame || !frame.contentWindow || !frame.contentWindow.extractEMISData || !frame.contentWindow.injectEMISData) {
            throw new Error('EduScore frame not fully loaded.');
        }
        if (window.supabase) frame.contentWindow.supabase = window.supabase;
        const formattedSubs = (allSubjects || []).map(s => typeof s === "string" ? { id: s, name: s } : s).filter(s => s && s.name);
        const profileData = { name: "HOLY GARDEN ENGLISH SECONDARY SCHOOL", address: "Byasi, Bhaktapur-2, Nepal", estd: "1992", slogan: "Education is the bulwark of the nation", headTeacher: "Shree Krishna Suwal" };
        await frame.contentWindow.injectEMISData(allStudents || [], [], formattedSubs, [], profileData);
        toast(`Synced ${(allStudents || []).length} students into EduScore!`, 3000);
    } catch (err) {
        console.error('loadEduScoreSync error', err);
        toast('Sync failed: ' + err.message, 5000);
    } finally {
        if (btn) btn.innerHTML = '<i data-lucide="refresh-cw" style="width:14px; height:14px; margin-right:4px;"></i> Sync Roster';
        if (window.lucide) lucide.createIcons();
    }
};

window.initAdminLessonPlans = function() {
    const classFilter = document.getElementById('admin-lp-class-filter');
    if (classFilter && classFilter.options.length <= 1) {
        if (window.CLASS_OPTIONS) {
            classFilter.innerHTML = '<option value="">All Classes</option>' + window.CLASS_OPTIONS.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        }
    }
    window.renderAdminLessonPlans();
};

window.renderAdminLessonPlans = async function() {
    const listDiv = document.getElementById('admin-lessonplans-list');
    if (!listDiv) return;
    const filterClass = document.getElementById('admin-lp-class-filter')?.value;
    
    listDiv.innerHTML = '<div style="text-align:center; padding:2rem;"><div class="spinner" style="margin:0 auto"></div><p style="color:var(--text-muted);margin-top:0.5rem;">Loading Lesson Plans...</p></div>';
    
    try {
        // ADM-OPS-23: Admin sees all lesson plans including hidden ones
        let query = window.supabase.from('lesson_plans').select('*').order('date', { ascending: false }).limit(50);
        if (filterClass) {
            query = query.eq('class_name', filterClass);
        }
        
        const { data, error } = await query;
        if (error) throw error;
        
        if (!data || data.length === 0) {
            listDiv.innerHTML = `
                <div class="empty-state" style="padding: 2rem; text-align: center; color: var(--text-muted);">
                    <div style="background:#fef9c3;width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 1rem">
                        <i data-lucide="book-open-check" style="color:#ca8a04;width:32px;height:32px;"></i>
                    </div>
                    <p>No lesson plans found.</p>
                </div>
            `;
            if (window.lucide) window.lucide.createIcons();
            return;
        }
        
        let html = '<div style="padding:1rem;">';
        data.forEach((p, idx) => {
            html += `
                <div class="card" style="margin-bottom:1rem; padding:1.25rem;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:1rem;">
                        <div>
                            <h3 style="margin:0; font-size:1.2rem; font-weight:700; color:var(--text-main);">${idx + 1}. ${escapeHtml(p.topic)}</h3>
                            <div style="display:flex; align-items:center; gap:0.5rem; margin-top:0.4rem; font-size:0.85rem; color:var(--text-muted);">
                                <span style="background:#e0e7ff; color:#4f46e5; padding:0.2rem 0.6rem; border-radius:12px; font-weight:600;">${escapeHtml(p.subject)}</span>
                                <span><i data-lucide="calendar" style="width:14px;height:14px;margin-right:4px;vertical-align:middle;"></i> ${window.formatDateLabel ? window.formatDateLabel(p.date) : p.date}</span>
                                <span><i data-lucide="users" style="width:14px;height:14px;margin-right:4px;vertical-align:middle;"></i> ${escapeHtml(p.class_name)}</span>
                            </div>
                        </div>
                        <button class="btn btn-sm btn-outline" style="color:#ef4444; border-color:#fca5a5;" onclick="if(confirm('Are you sure you want to delete this lesson plan?')) window.deleteAdminLessonPlan('${p.id}')">
                            <i data-lucide="trash-2" style="width:16px;height:16px;"></i> Delete
                        </button>
                    </div>
                    
                    ${p.objectives ? `
                    <div style="margin-top:1rem; padding:1rem; background:#f8fafc; border-left:4px solid #3b82f6; border-radius:4px;">
                        <h4 style="font-size:0.9rem; font-weight:600; color:#1e40af; margin:0 0 0.5rem 0; display:flex; align-items:center; gap:0.4rem;"><i data-lucide="target" style="width:16px;height:16px;"></i> Learning Objectives</h4>
                        <p style="white-space:pre-wrap; margin:0; font-size:0.95rem; color:var(--text-main); line-height:1.5;">${window.formatMarkdown ? window.formatMarkdown(p.objectives) : escapeHtml(p.objectives)}</p>
                    </div>` : ''}
                    
                    ${p.activities ? `
                    <div style="margin-top:1rem; padding:1rem; background:#fefce8; border-left:4px solid #eab308; border-radius:4px;">
                        <h4 style="font-size:0.9rem; font-weight:600; color:#a16207; margin:0 0 0.5rem 0; display:flex; align-items:center; gap:0.4rem;"><i data-lucide="activity" style="width:16px;height:16px;"></i> Key Activities</h4>
                        <p style="white-space:pre-wrap; margin:0; font-size:0.95rem; color:var(--text-main); line-height:1.5;">${window.formatMarkdown ? window.formatMarkdown(p.activities) : escapeHtml(p.activities)}</p>
                    </div>` : ''}
                    
                    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:1rem; margin-top:1rem;">
                        ${p.materials ? `
                        <div style="padding:1rem; background:#f1f5f9; border-left:4px solid #64748b; border-radius:4px;">
                            <h4 style="font-size:0.9rem; font-weight:600; color:#334155; margin:0 0 0.5rem 0; display:flex; align-items:center; gap:0.4rem;"><i data-lucide="package" style="width:16px;height:16px;"></i> Materials</h4>
                            <p style="white-space:pre-wrap; margin:0; font-size:0.9rem; color:var(--text-main); line-height:1.5;">${window.formatMarkdown ? window.formatMarkdown(p.materials) : escapeHtml(p.materials)}</p>
                        </div>` : ''}
                        
                        ${p.assessment ? `
                        <div style="padding:1rem; background:#f0fdf4; border-left:4px solid #22c55e; border-radius:4px;">
                            <h4 style="font-size:0.9rem; font-weight:600; color:#166534; margin:0 0 0.5rem 0; display:flex; align-items:center; gap:0.4rem;"><i data-lucide="check-circle" style="width:16px;height:16px;"></i> Assessment</h4>
                            <p style="white-space:pre-wrap; margin:0; font-size:0.9rem; color:var(--text-main); line-height:1.5;">${window.formatMarkdown ? window.formatMarkdown(p.assessment) : escapeHtml(p.assessment)}</p>
                        </div>` : ''}
                    </div>
                </div>
            `;
        });
        html += '</div>';
        
        listDiv.innerHTML = html;
        if (window.lucide) window.lucide.createIcons();
    } catch (err) {
        console.error("Error loading lesson plans", err);
        listDiv.innerHTML = `<div style="padding:2rem; text-align:center; color:#ef4444;">Failed to load lesson plans: ${err.message}</div>`;
    }
};

window.deleteAdminLessonPlan = async function(id) {
    try {
        const { data, error } = await window.supabase.from('lesson_plans').delete().eq('id', id).select();
        if (error) throw error;
        
        if (!data || data.length === 0) {
            alert("Delete failed! Supabase Row Level Security (RLS) is blocking the Admin from deleting this lesson plan. Please go to your Supabase SQL Editor and run the policy command provided in the walkthrough.");
            return;
        }
        
        if (window.toast) window.toast('Lesson plan deleted successfully');
        window.renderAdminLessonPlans();
    } catch(e) {
        console.error("Failed to delete lesson plan:", e);
        if (window.toast) window.toast('Failed to delete lesson plan');
    }
};

// ====================================================================
// ADMIN EXTRA CLASSES & FRIDAY/SATURDAY TESTS MANAGEMENT
// ====================================================================

let allExtraClassAssignments = [];
let allExtraClassTests = [];

window.loadAdminExtraClassesData = async function() {
    try {
        // Populate Class Filters
        const ecClassFilter = document.getElementById("admin-ec-class-filter");
        const etClassFilter = document.getElementById("admin-et-class-filter");
        const ecTeacherFilter = document.getElementById("admin-ec-teacher-filter");

        if (etClassFilter && etClassFilter.options.length <= 1) {
            CLASS_OPTIONS.forEach(c => {
                const opt2 = document.createElement("option");
                opt2.value = c;
                opt2.textContent = c;
                etClassFilter.appendChild(opt2);
            });
        }

        if (ecClassFilter && ecClassFilter.options.length <= 1) {
            CLASS_OPTIONS.forEach(c => {
                const opt1 = document.createElement("option");
                opt1.value = c;
                opt1.textContent = c;
                ecClassFilter.appendChild(opt1);
            });
        }

        if (ecTeacherFilter && ecTeacherFilter.options.length <= 1 && allTeachers && allTeachers.length > 0) {
            allTeachers.forEach(t => {
                const opt = document.createElement("option");
                opt.value = t.id;
                opt.textContent = t.full_name || "Teacher";
                ecTeacherFilter.appendChild(opt);
            });
        }

        // 1. Load Assignments
        try {
            const { data, error } = await v1.from("extra_class_assignments").select("*").order("created_at", { ascending: false });
            if (!error && data) {
                allExtraClassAssignments = data;
                localStorage.setItem("cache_extra_class_assignments", JSON.stringify(data));
            } else {
                const cached = localStorage.getItem("cache_extra_class_assignments");
                allExtraClassAssignments = cached ? JSON.parse(cached) : [];
            }
        } catch (e) {
            const cached = localStorage.getItem("cache_extra_class_assignments");
            allExtraClassAssignments = cached ? JSON.parse(cached) : [];
        }

        // 2. Load Friday / Saturday Tests
        try {
            const { data, error } = await v1.from("extra_class_tests").select("*").order("date", { ascending: false });
            if (!error && data) {
                allExtraClassTests = data;
                localStorage.setItem("cache_extra_class_tests", JSON.stringify(data));
            } else {
                const cached = localStorage.getItem("cache_extra_class_tests");
                allExtraClassTests = cached ? JSON.parse(cached) : [];
            }
        } catch (e) {
            const cached = localStorage.getItem("cache_extra_class_tests");
            allExtraClassTests = cached ? JSON.parse(cached) : [];
        }

        window.renderAdminExtraClassesList();
        window.renderAdminExtraTestsList();
    } catch (err) {
        console.error("Error loading extra classes data:", err);
    }
};

window.renderAdminExtraClassesList = function() {
    const listEl = document.getElementById("admin-extra-classes-list");
    if (!listEl) return;

    const classFilter = document.getElementById("admin-ec-class-filter")?.value || "All";
    const teacherFilter = document.getElementById("admin-ec-teacher-filter")?.value || "All";

    let filtered = allExtraClassAssignments || [];
    if (classFilter !== "All") {
        filtered = filtered.filter(a => a.class === classFilter);
    }
    if (teacherFilter !== "All") {
        filtered = filtered.filter(a => a.teacher_id === teacherFilter);
    }

    if (filtered.length === 0) {
        listEl.innerHTML = `
            <div style="grid-column: 1/-1; text-align:center; padding:3rem 1rem; background:white; border-radius:16px; border:1px dashed #cbd5e1;">
                <i data-lucide="clock-alert" style="width:48px; height:48px; color:#cbd5e1; margin-bottom:0.75rem;"></i>
                <h3 style="font-size:1.1rem; color:#475569; margin-bottom:0.35rem;">No Extra Classes Assigned Yet</h3>
                <p style="font-size:0.85rem; color:#94a3b8; max-width:400px; margin:0 auto 1.25rem;">Schedule an extra class to assign a teacher, set cohort students, and track arrival lateness.</p>
                <button class="btn btn-primary btn-sm" onclick="window.openAssignExtraClassModal()">
                    <i data-lucide="plus" style="width:14px; height:14px; margin-right:4px;"></i> Assign Extra Class Teacher Now
                </button>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        return;
    }

    listEl.innerHTML = `
        <div style="grid-column:1/-1; display:flex; justify-content:flex-end; margin-bottom:0.25rem;">
            <button class="btn btn-sm btn-secondary" onclick="window.openExtraClassAnalyticsModal('${escapeHtml(classFilter)}')" style="display:inline-flex; align-items:center; gap:0.4rem; font-weight:700;">
                <i data-lucide="bar-chart-2" style="width:15px; height:15px;"></i> Attendance Analytics & Defaulters
            </button>
        </div>
    ` + filtered.map(a => {
        const teacher = (allTeachers || []).find(t => t.id === a.teacher_id);
        const teacherName = teacher?.full_name || "Assigned Teacher";
        const studentCount = (a.student_ids && Array.isArray(a.student_ids) && a.student_ids.length > 0)
            ? `${a.student_ids.length} Selected Students`
            : "Entire Class";

        return `
            <div class="card" style="padding:1.25rem; border-radius:16px; border:1px solid #e2e8f0; position:relative; display:flex; flex-direction:column; justify-content:space-between; gap:1rem;">
                <div>
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.5rem;">
                        <span class="badge" style="background:#fef3c7; color:#b45309; font-weight:700; font-size:0.75rem;">${escapeHtml(a.class)}</span>
                        <div style="display:flex; gap:0.25rem;">
                            <button class="btn btn-icon btn-sm" title="Edit Assignment" onclick="window.openAssignExtraClassModal('${a.id}')" style="width:28px; height:28px; padding:0; color:#475569;">
                                <i data-lucide="edit-2" style="width:14px; height:14px;"></i>
                            </button>
                            <button class="btn btn-icon btn-sm" title="Delete" onclick="window.deleteExtraClassAssignment('${a.id}')" style="width:28px; height:28px; padding:0; color:#ef4444;">
                                <i data-lucide="trash-2" style="width:14px; height:14px;"></i>
                            </button>
                        </div>
                    </div>
                    <h3 style="font-size:1.1rem; font-weight:800; color:var(--primary); margin:0 0 0.35rem 0;">${escapeHtml(a.subject)}</h3>
                    <div style="font-size:0.85rem; color:#475569; display:flex; align-items:center; gap:0.4rem; margin-bottom:0.25rem;">
                        <i data-lucide="clock" style="width:14px; height:14px; color:#d97706;"></i>
                        <strong>${escapeHtml(a.start_time || "06:30 AM")} – ${escapeHtml(a.end_time || "07:45 AM")}</strong>
                    </div>
                    <div style="font-size:0.85rem; color:#475569; display:flex; align-items:center; gap:0.4rem; margin-bottom:0.5rem;">
                        <i data-lucide="user-check" style="width:14px; height:14px; color:#10b981;"></i>
                        <span>${escapeHtml(teacherName)}</span>
                    </div>
                </div>

                <div style="border-top:1px solid #f1f5f9; padding-top:0.65rem; display:flex; justify-content:space-between; align-items:center; font-size:0.78rem;">
                    <span style="color:#64748b;"><i data-lucide="users" style="width:12px; height:12px; margin-right:3px;"></i>${escapeHtml(studentCount)}</span>
                    <span style="color:#16a34a; font-weight:700;">● Active</span>
                </div>
            </div>
        `;
    }).join("");

    if (window.lucide) window.lucide.createIcons();
};

window.renderAdminExtraTestsList = function() {
    const listEl = document.getElementById("admin-extra-tests-list");
    if (!listEl) return;

    const classFilter = document.getElementById("admin-et-class-filter")?.value || "All";
    const typeFilter = document.getElementById("admin-et-type-filter")?.value || "All";

    let filtered = allExtraClassTests || [];
    if (classFilter !== "All") {
        filtered = filtered.filter(t => t.class === classFilter);
    }
    if (typeFilter !== "All") {
        filtered = filtered.filter(t => t.test_type === typeFilter);
    }

    if (filtered.length === 0) {
        listEl.innerHTML = `
            <div style="grid-column: 1/-1; text-align:center; padding:3rem 1rem; background:white; border-radius:16px; border:1px dashed #cbd5e1;">
                <i data-lucide="file-question" style="width:48px; height:48px; color:#cbd5e1; margin-bottom:0.75rem;"></i>
                <h3 style="font-size:1.1rem; color:#475569; margin-bottom:0.35rem;">No Friday or Saturday Tests Scheduled</h3>
                <p style="font-size:0.85rem; color:#94a3b8; max-width:400px; margin:0 auto 1.25rem;">Schedule a weekly test to set full marks, pass marks, and assign an evaluator teacher.</p>
                <button class="btn btn-primary btn-sm" onclick="window.openScheduleTestModal()">
                    <i data-lucide="plus" style="width:14px; height:14px; margin-right:4px;"></i> Schedule Weekly Test Now
                </button>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        return;
    }

    listEl.innerHTML = filtered.map(t => {
        const teacher = (allTeachers || []).find(teach => teach.id === t.teacher_id);
        const teacherName = teacher?.full_name || "Assigned Teacher";
        const isFriday = String(t.test_type || "").includes("Friday");

        return `
            <div class="card" style="padding:1.25rem; border-radius:16px; border:1px solid #e2e8f0; position:relative; display:flex; flex-direction:column; justify-content:space-between; gap:1rem;">
                <div>
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.5rem;">
                        <span class="badge" style="background:${isFriday ? '#dbeafe' : '#f3e8ff'}; color:${isFriday ? '#1d4ed8' : '#7e22ce'}; font-weight:800; font-size:0.75rem;">
                            ${escapeHtml(t.test_type || "Weekly Test")}
                        </span>
                        <div style="display:flex; gap:0.25rem;">
                            <button class="btn btn-icon btn-sm" title="Edit" onclick="window.openScheduleTestModal('${t.id}')" style="width:28px; height:28px; padding:0; color:#475569;">
                                <i data-lucide="edit-2" style="width:14px; height:14px;"></i>
                            </button>
                            <button class="btn btn-icon btn-sm" title="Delete" onclick="window.deleteExtraClassTest('${t.id}')" style="width:28px; height:28px; padding:0; color:#ef4444;">
                                <i data-lucide="trash-2" style="width:14px; height:14px;"></i>
                            </button>
                        </div>
                    </div>
                    <h3 style="font-size:1.1rem; font-weight:800; color:var(--primary); margin:0 0 0.25rem 0;">${escapeHtml(t.subject)}</h3>
                    <p style="font-size:0.85rem; font-weight:600; color:#334155; margin:0 0 0.5rem 0;">${escapeHtml(t.title || "Weekly Assessment")}</p>
                    
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem; background:#f8fafc; padding:0.65rem; border-radius:10px; font-size:0.8rem; margin-bottom:0.5rem;">
                        <div>
                            <span style="color:#64748b;">Full Marks:</span> <strong style="color:#0f172a;">${t.full_marks || 25}</strong>
                        </div>
                        <div>
                            <span style="color:#64748b;">Pass Marks:</span> <strong style="color:#16a34a;">${t.pass_marks || 10}</strong>
                        </div>
                        <div style="grid-column: 1/-1;">
                            <span style="color:#64748b;">Class:</span> <strong>${escapeHtml(t.class)}</strong>
                            <span style="color:#64748b; margin-left:0.5rem;">Date:</span> <strong>${escapeHtml(t.date_bs || t.date || "")}</strong>
                        </div>
                    </div>

                    <div style="font-size:0.82rem; color:#475569; display:flex; align-items:center; gap:0.4rem;">
                        <i data-lucide="award" style="width:14px; height:14px; color:#6366f1;"></i>
                        <span>Evaluator: <strong>${escapeHtml(teacherName)}</strong></span>
                    </div>
                </div>
            </div>
        `;
    }).join("");

    if (window.lucide) window.lucide.createIcons();
};

window.openAssignExtraClassModal = function(assignmentId = null) {
    const existing = assignmentId ? (allExtraClassAssignments || []).find(a => a.id === assignmentId) : null;
    const baseSubjects = (allSubjects && allSubjects.length > 0) ? allSubjects : DEFAULT_SUBJECTS;

    const classOpts = CLASS_OPTIONS.map(c => `
        <option value="${c}" ${existing?.class === c ? 'selected' : ''}>${c}</option>
    `).join("");

    const teacherOpts = (allTeachers || []).map(t => `
        <option value="${t.id}" ${existing?.teacher_id === t.id ? 'selected' : ''}>${escapeHtml(t.full_name || "Teacher")}</option>
    `).join("");

    const subjectOpts = baseSubjects.map(s => `
        <option value="${s}" ${existing?.subject === s ? 'selected' : ''}>${escapeHtml(s)}</option>
    `).join("");

    openModal(`
        <div style="padding:0.5rem 0.25rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem;">
                <div>
                    <h3 style="font-size:1.2rem; font-weight:800; color:var(--primary); margin:0;">
                        ${existing ? 'Edit Extra Class Assignment' : 'Assign Extra Class Teacher'}
                    </h3>
                    <p style="font-size:0.8rem; color:var(--text-muted); margin:0.2rem 0 0 0;">
                        Assign teacher to extra class with scheduled timings and student cohort.
                    </p>
                </div>
            </div>

            <form id="form-assign-extra-class" onsubmit="window.saveExtraClassAssignment(event, '${assignmentId || ''}')">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;">
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Target Class</label>
                        <select id="ec-modal-class" class="form-input" required onchange="window.updateModalCohortStudents()">
                            ${classOpts}
                        </select>
                    </div>
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Subject</label>
                        <select id="ec-modal-subject" class="form-input" required>
                            ${subjectOpts}
                        </select>
                    </div>
                </div>

                <div class="form-group" style="margin-bottom:0.75rem;">
                    <label class="form-label" style="font-weight:700; font-size:0.82rem;">Assigned Extra Class Teacher</label>
                    <select id="ec-modal-teacher" class="form-input" required>
                        <option value="">-- Choose Teacher --</option>
                        ${teacherOpts}
                    </select>
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;">
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Scheduled Start Time</label>
                        <input type="text" id="ec-modal-start-time" class="form-input" value="${existing?.start_time || '06:30 AM'}" placeholder="06:30 AM" required>
                    </div>
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Scheduled End Time</label>
                        <input type="text" id="ec-modal-end-time" class="form-input" value="${existing?.end_time || '07:45 AM'}" placeholder="07:45 AM" required>
                    </div>
                </div>

                <div class="form-group" style="margin-bottom:1.25rem;">
                    <label class="form-label" style="font-weight:700; font-size:0.82rem;">Enrolled Student Cohort</label>
                    <div style="display:flex; gap:1.25rem; font-size:0.85rem; margin-bottom:0.5rem;">
                        <label style="display:flex; align-items:center; gap:0.35rem; cursor:pointer;">
                            <input type="radio" name="ec-cohort-type" value="all" ${(!existing?.student_ids || existing.student_ids.length === 0) ? 'checked' : ''} onchange="window.toggleCohortStudentList(false)">
                            <strong>Entire Class</strong>
                        </label>
                        <label style="display:flex; align-items:center; gap:0.35rem; cursor:pointer;">
                            <input type="radio" name="ec-cohort-type" value="specific" ${(existing?.student_ids && existing.student_ids.length > 0) ? 'checked' : ''} onchange="window.toggleCohortStudentList(true)">
                            <strong>Specific Students Only</strong>
                        </label>
                    </div>
                    <div id="ec-modal-students-wrap" style="display:${(existing?.student_ids && existing.student_ids.length > 0) ? 'block' : 'none'}; max-height:160px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:10px; padding:0.65rem; background:#f8fafc;">
                        <!-- Student checkboxes loaded dynamically -->
                    </div>
                </div>

                <div style="display:flex; justify-content:flex-end; gap:0.5rem;">
                    <button type="button" class="btn btn-secondary" onclick="window.closeModal()">Cancel</button>
                    <button type="submit" class="btn btn-primary">Save Assignment ✓</button>
                </div>
            </form>
        </div>
    `);

    window.updateModalCohortStudents(existing?.student_ids || []);
};

window.toggleCohortStudentList = function(show) {
    const wrap = document.getElementById("ec-modal-students-wrap");
    if (wrap) wrap.style.display = show ? "block" : "none";
};

window.updateModalCohortStudents = function(preSelected = []) {
    const wrap = document.getElementById("ec-modal-students-wrap");
    const classVal = document.getElementById("ec-modal-class")?.value;
    if (!wrap || !classVal) return;

    const classStudents = (allStudents || []).filter(s => s.class === classVal);
    if (classStudents.length === 0) {
        wrap.innerHTML = `<div style="font-size:0.8rem; color:#94a3b8; text-align:center;">No students found in ${classVal}</div>`;
        return;
    }

    wrap.innerHTML = classStudents.map(s => {
        const isChecked = preSelected.includes(s.id);
        return `
            <label style="display:flex; align-items:center; gap:0.5rem; font-size:0.82rem; padding:0.25rem 0; cursor:pointer;">
                <input type="checkbox" class="ec-student-chk" value="${s.id}" ${isChecked ? 'checked' : ''}>
                <span>${escapeHtml(s.name)} (Roll ${s.roll || 'N/A'})</span>
            </label>
        `;
    }).join("");
};

let _savingExtraClassAssignment = false;
window.saveExtraClassAssignment = async function(e, assignmentId = "") {
    e.preventDefault();
    if (_savingExtraClassAssignment) return;
    const submitBtn = e.target?.querySelector?.('button[type="submit"]');
    const classVal = document.getElementById("ec-modal-class")?.value;
    const subjectVal = document.getElementById("ec-modal-subject")?.value;
    const teacherVal = document.getElementById("ec-modal-teacher")?.value;
    const startTimeVal = document.getElementById("ec-modal-start-time")?.value?.trim() || "06:30 AM";
    const endTimeVal = document.getElementById("ec-modal-end-time")?.value?.trim() || "07:45 AM";
    const isSpecific = document.querySelector('input[name="ec-cohort-type"]:checked')?.value === "specific";

    let studentIds = [];
    if (isSpecific) {
        document.querySelectorAll(".ec-student-chk:checked").forEach(cb => studentIds.push(cb.value));
    }

    if (!classVal || !subjectVal || !teacherVal) {
        toast("Please fill all required fields!");
        return;
    }

    const payload = {
        class: classVal,
        subject: subjectVal,
        teacher_id: teacherVal,
        start_time: startTimeVal,
        end_time: endTimeVal,
        student_ids: studentIds,
        is_active: true
    };

    _savingExtraClassAssignment = true;
    if (submitBtn) submitBtn.disabled = true;
    try {
        toast("Saving extra class assignment...", 5000);
        let error = null;

        if (assignmentId) {
            const res = await v1.from("extra_class_assignments").update(payload).eq("id", assignmentId);
            error = res.error;
            if (!error) {
                const idx = allExtraClassAssignments.findIndex(a => a.id === assignmentId);
                if (idx >= 0) allExtraClassAssignments[idx] = { ...allExtraClassAssignments[idx], ...payload };
            }
        } else {
            const res = await v1.from("extra_class_assignments").insert(payload).select().single();
            error = res.error;
            if (res.data) {
                allExtraClassAssignments.unshift(res.data);
            } else if (!error) {
                allExtraClassAssignments.unshift({ id: "ec-" + Date.now(), ...payload });
            }
        }

        if (error) throw error;
        // Keep local cache updated
        localStorage.setItem("cache_extra_class_assignments", JSON.stringify(allExtraClassAssignments));
        closeModal();
        toast("Extra Class Teacher assigned successfully! ✓");
        window.renderAdminExtraClassesList();
    } catch (err) {
        console.error("Assignment save failed:", err);
        toast("Failed to save Extra Class assignment: " + (err?.message || err));
    } finally {
        _savingExtraClassAssignment = false;
        if (submitBtn) submitBtn.disabled = false;
    }
};

window.deleteExtraClassAssignment = async function(id) {
    if (!confirm("Are you sure you want to remove this extra class assignment?")) return;
    try {
        const { error } = await v1.from("extra_class_assignments").delete().eq("id", id);
        if (error) throw error;
        allExtraClassAssignments = (allExtraClassAssignments || []).filter(a => a.id !== id);
        localStorage.setItem("cache_extra_class_assignments", JSON.stringify(allExtraClassAssignments));
        toast("Assignment removed.");
        window.renderAdminExtraClassesList();
    } catch (e) {
        console.error("Delete error:", e);
        toast("Failed to remove assignment: " + (e?.message || e));
    }
};

window.openScheduleTestModal = function(testId = null, defaultClass = null, defaultSubject = null, defaultTeacherId = null) {
    const existing = testId ? (allExtraClassTests || []).find(t => t.id === testId) : null;
    const baseSubjects = (allSubjects && allSubjects.length > 0) ? allSubjects : DEFAULT_SUBJECTS;
    const todayStr = getLocalToday ? getLocalToday() : new Date().toISOString().split("T")[0];

    const selClass = existing?.class || defaultClass || "";
    const selTeacher = existing?.teacher_id || defaultTeacherId || "";
    const selSubject = existing?.subject || defaultSubject || "";

    const initialCls = selClass || CLASS_OPTIONS[0];
    const initialSub = selSubject || baseSubjects[0];
    let defaultFm = 100;
    if (window.getSubjectFullMarks && initialCls && initialSub) {
        const fmObj = window.getSubjectFullMarks(initialSub, initialCls);
        defaultFm = (typeof fmObj === 'object' ? ((fmObj.thFull || 0) + (fmObj.prFull || 0)) : parseFloat(fmObj)) || 100;
    }
    const defaultPm = Math.ceil(defaultFm * 0.35);

    const initialFm = existing?.full_marks != null ? existing.full_marks : defaultFm;
    const initialPm = existing?.pass_marks != null ? existing.pass_marks : defaultPm;

    const classOpts = CLASS_OPTIONS.map(c => `
        <option value="${c}" ${(selClass === c || (!selClass && c === CLASS_OPTIONS[0])) ? 'selected' : ''}>${c}</option>
    `).join("");

    const teacherOpts = (allTeachers || []).map(t => `
        <option value="${t.id}" ${selTeacher === t.id ? 'selected' : ''}>${escapeHtml(t.full_name || "Teacher")}</option>
    `).join("");

    const subjectOpts = baseSubjects.map(s => `
        <option value="${s}" ${selSubject === s ? 'selected' : ''}>${escapeHtml(s)}</option>
    `).join("");

    openModal(`
        <div style="padding:0.5rem 0.25rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem;">
                <div>
                    <h3 style="font-size:1.2rem; font-weight:800; color:var(--primary); margin:0;">
                        ${existing ? 'Edit Weekly Test' : 'Schedule Friday / Saturday Test'}
                    </h3>
                    <p style="font-size:0.8rem; color:var(--text-muted); margin:0.2rem 0 0 0;">
                        Configure test evaluation parameters and assign the evaluator teacher.
                    </p>
                </div>
            </div>

            <form id="form-schedule-test" onsubmit="window.saveExtraClassTest(event, '${testId || ''}')">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;">
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Target Class</label>
                        <select id="et-modal-class" class="form-input" onchange="window.onEtModalSubjectOrClassChange()" required>
                            ${classOpts}
                        </select>
                    </div>
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Subject</label>
                        <select id="et-modal-subject" class="form-input" onchange="window.onEtModalSubjectOrClassChange()" required>
                            ${subjectOpts}
                        </select>
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;">
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Test Type</label>
                        <select id="et-modal-type" class="form-input" required>
                            <option value="Friday Test" ${existing?.test_type === 'Friday Test' ? 'selected' : ''}>Friday Test</option>
                            <option value="Saturday Test" ${existing?.test_type === 'Saturday Test' ? 'selected' : ''}>Saturday Test</option>
                            <option value="Weekly Test" ${existing?.test_type === 'Weekly Test' ? 'selected' : ''}>Weekly Test</option>
                        </select>
                    </div>
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Date (BS / AD)</label>
                        <input type="text" id="et-modal-date" class="form-input nepali-date-picker" value="${existing?.date_bs || existing?.date || todayStr}" required>
                    </div>
                </div>

                <div class="form-group" style="margin-bottom:0.75rem;">
                    <label class="form-label" style="font-weight:700; font-size:0.82rem;">Test Series Heading (e.g. First Friday Saturday Test)</label>
                    <input type="text" id="et-modal-series" class="form-input" list="series-headings-options" value="${escapeHtml(existing?.title || 'First Friday Saturday Test')}" placeholder="e.g. First Friday Saturday Test" required>
                    <datalist id="series-headings-options">
                        <option value="First Friday Saturday Test">
                        <option value="Second Friday Saturday Test">
                        <option value="Third Friday Saturday Test">
                        <option value="Fourth Friday Saturday Test">
                    </datalist>
                </div>

                <div class="form-group" style="margin-bottom:0.75rem;">
                    <label class="form-label" style="font-weight:700; font-size:0.82rem;">Chapters / Topic Covered (Optional)</label>
                    <input type="text" id="et-modal-topic" class="form-input" value="${escapeHtml(existing?.topic || '')}" placeholder="e.g. Unit 3 Trigonometry & Vectors">
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;">
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Full Marks (FM)</label>
                        <input type="number" id="et-modal-fm" class="form-input" value="${initialFm}" min="5" max="100" required>
                    </div>
                    <div>
                        <label class="form-label" style="font-weight:700; font-size:0.82rem;">Pass Marks (PM)</label>
                        <input type="number" id="et-modal-pm" class="form-input" value="${initialPm}" min="1" max="100" required>
                    </div>
                </div>

                <div class="form-group" style="margin-bottom:1.25rem;">
                    <label class="form-label" style="font-weight:700; font-size:0.82rem;">Assigned Evaluator Teacher</label>
                    <select id="et-modal-teacher" class="form-input" required>
                        <option value="">-- Choose Evaluator --</option>
                        ${teacherOpts}
                    </select>
                </div>

                <div style="display:flex; justify-content:flex-end; gap:0.5rem;">
                    <button type="button" class="btn btn-secondary" onclick="window.closeModal()">Cancel</button>
                    <button type="submit" class="btn btn-primary">Schedule Test ✓</button>
                </div>
            </form>
        </div>
    `);

    if (window.initNepaliDatePicker) {
        window.initNepaliDatePicker(".nepali-date-picker");
    }
};

window.onEtModalSubjectOrClassChange = function() {
    const cls = document.getElementById("et-modal-class")?.value;
    const sub = document.getElementById("et-modal-subject")?.value;
    if (window.getSubjectFullMarks && cls && sub) {
        const fmObj = window.getSubjectFullMarks(sub, cls);
        const fm = (typeof fmObj === 'object' ? ((fmObj.thFull || 0) + (fmObj.prFull || 0)) : parseFloat(fmObj)) || 100;
        const pm = Math.ceil(fm * 0.35);
        const fmInput = document.getElementById("et-modal-fm");
        const pmInput = document.getElementById("et-modal-pm");
        if (fmInput) fmInput.value = fm;
        if (pmInput) pmInput.value = pm;
    }
};

let _savingExtraClassTest = false;
window.saveExtraClassTest = async function(e, testId = "") {
    e.preventDefault();
    if (_savingExtraClassTest) return;
    const submitBtn = e.target?.querySelector?.('button[type="submit"]');
    const classVal = document.getElementById("et-modal-class")?.value;
    const subjectVal = document.getElementById("et-modal-subject")?.value;
    const typeVal = document.getElementById("et-modal-type")?.value;
    const dateVal = document.getElementById("et-modal-date")?.value?.trim();
    const seriesVal = document.getElementById("et-modal-series")?.value?.trim() || "First Friday Saturday Test";
    const topicVal = document.getElementById("et-modal-topic")?.value?.trim() || "";
    const fmVal = parseFloat(document.getElementById("et-modal-fm")?.value) || 100;
    const pmVal = parseFloat(document.getElementById("et-modal-pm")?.value) || 35;
    const teacherVal = document.getElementById("et-modal-teacher")?.value;

    let dateAd = dateVal;
    let dateBs = dateVal;
    if (window.NepaliFunctions) {
        try {
            dateAd = window.NepaliFunctions.BS2AD(dateVal, "YYYY-MM-DD", "YYYY-MM-DD") || dateVal;
        } catch (ex) {}
    }

    const payload = {
        class: classVal,
        subject: subjectVal,
        test_type: typeVal,
        title: seriesVal,
        date: dateAd,
        date_bs: dateBs,
        full_marks: fmVal,
        pass_marks: pmVal,
        teacher_id: teacherVal
    };

    _savingExtraClassTest = true;
    if (submitBtn) submitBtn.disabled = true;
    try {
        toast("Scheduling test...", 5000);
        let error = null;

        if (testId) {
            const res = await v1.from("extra_class_tests").update(payload).eq("id", testId);
            error = res.error;
            if (!error) {
                const idx = allExtraClassTests.findIndex(t => t.id === testId);
                if (idx >= 0) allExtraClassTests[idx] = { ...allExtraClassTests[idx], ...payload };
            }
        } else {
            const res = await v1.from("extra_class_tests").insert(payload).select().single();
            error = res.error;
            if (res.data) {
                allExtraClassTests.unshift(res.data);
            } else if (!error) {
                allExtraClassTests.unshift({ id: "et-" + Date.now(), ...payload });
            }
        }

        if (error) throw error;
        localStorage.setItem("cache_extra_class_tests", JSON.stringify(allExtraClassTests));
        closeModal();
        toast("Friday/Saturday Test scheduled successfully! ✓");
        window.renderAdminExtraTestsList();
    } catch (err) {
        console.error("Test schedule save failed:", err);
        toast("Failed to schedule test: " + (err?.message || err));
    } finally {
        _savingExtraClassTest = false;
        if (submitBtn) submitBtn.disabled = false;
    }
};

window.deleteExtraClassTest = async function(id) {
    if (!confirm("Are you sure you want to delete this scheduled test?")) return;
    try {
        const { error } = await v1.from("extra_class_tests").delete().eq("id", id);
        if (error) throw error;
        allExtraClassTests = (allExtraClassTests || []).filter(t => t.id !== id);
        localStorage.setItem("cache_extra_class_tests", JSON.stringify(allExtraClassTests));
        toast("Test removed.");
        window.renderAdminExtraTestsList();
    } catch (e) {
        console.error("Delete error:", e);
        toast("Failed to delete test: " + (e?.message || e));
    }
};

window.openExtraTestModal = window.openScheduleTestModal;

// ====================================================================
// 45-MINUTE EXTRA CLASS ROUTINE ENGINE & TEST SERIES MANAGEMENT
// ====================================================================

function addMinutesToTimeString(timeStr, mins = 45) {
  if (!timeStr) return "07:15 AM";
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return "07:15 AM";
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ampm = m[3].toUpperCase();
  if (ampm === "PM" && h < 12) h += 12;
  if (ampm === "AM" && h === 12) h = 0;
  let totalMin = h * 60 + min + mins;
  totalMin = ((totalMin % 1440) + 1440) % 1440;
  const newH = Math.floor(totalMin / 60);
  const newMin = totalMin % 60;
  const newAmpm = newH >= 12 ? "PM" : "AM";
  const dispH = newH % 12 === 0 ? 12 : newH % 12;
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(dispH)}:${pad(newMin)} ${newAmpm}`;
}

let allExtraClassRoutines = [];
window._currentRoutinePeriodsCount = 2;
const DAYS_OF_WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

window.onExtraClassShiftChange = function(newShift) {
  const startInput = document.getElementById("admin-ec-base-start");
  if (startInput) {
    if (newShift === "Evening" && (startInput.value === "06:30 AM" || startInput.value === "06:00 AM" || startInput.value === "07:00 AM")) {
      startInput.value = "04:00 PM";
    } else if (newShift === "Morning" && (startInput.value === "04:00 PM" || startInput.value === "03:30 PM" || startInput.value === "04:30 PM")) {
      startInput.value = "06:30 AM";
    }
  }
  const targetClass = document.getElementById("admin-ec-routine-class")?.value || "Grade 10";
  window.loadAndRenderExtraClassRoutine(targetClass, newShift);
};

window.setRoutinePeriodsCount = function(count) {
  window._currentRoutinePeriodsCount = Math.max(1, count);
  const sel = document.getElementById("admin-ec-periods-count");
  if (sel) sel.value = String(window._currentRoutinePeriodsCount);
  const targetClass = document.getElementById("admin-ec-routine-class")?.value || "Grade 10";
  window.renderAdminExtraClassRoutineGrid(targetClass);
};

window.addRoutinePeriodColumn = function() {
  const current = window._currentRoutinePeriodsCount || 2;
  window.setRoutinePeriodsCount(current + 1);
  toast(`Added Period ${window._currentRoutinePeriodsCount}.`);
};

window.removeRoutinePeriodColumn = function() {
  const current = window._currentRoutinePeriodsCount || 2;
  if (current <= 1) {
    toast("Routine must have at least 1 period.");
    return;
  }
  window.setRoutinePeriodsCount(current - 1);
  toast(`Removed last period. Routine now has ${window._currentRoutinePeriodsCount} period(s).`);
};

window.loadAndRenderExtraClassRoutine = async function(classNameArg, shiftArg) {
  const clsSelect = document.getElementById("admin-ec-routine-class");
  if (clsSelect) {
    if (clsSelect.options.length === 0 && Array.isArray(CLASS_OPTIONS)) {
      CLASS_OPTIONS.forEach(c => {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c;
        clsSelect.appendChild(opt);
      });
    }
    if (classNameArg) {
      clsSelect.value = classNameArg;
    }
  }

  const targetClass = classNameArg || clsSelect?.value || "Grade 10";
  const shift = shiftArg || document.getElementById("admin-ec-routine-shift")?.value || "Morning";
  const cacheKey = `cache_extra_class_routines_${targetClass}_${shift}`;

  try {
    const { data, error } = await v1.from("extra_class_routines")
      .select("*")
      .eq("class", targetClass)
      .eq("shift", shift);
    if (!error && data) {
      allExtraClassRoutines = data;
      localStorage.setItem(cacheKey, JSON.stringify(data));
    } else {
      const cached = localStorage.getItem(cacheKey);
      allExtraClassRoutines = cached ? JSON.parse(cached) : [];
    }
  } catch (e) {
    const cached = localStorage.getItem(cacheKey);
    allExtraClassRoutines = cached ? JSON.parse(cached) : [];
  }

  // Calculate highest period number & start time from existing routines
  let maxP = 2;
  let detectedStart = null;
  let detectedDuration = null;

  (allExtraClassRoutines || []).forEach(r => {
    if (r.period_no && r.period_no > maxP) maxP = r.period_no;
    if (r.period_no === 1) {
      if (r.start_time) detectedStart = r.start_time;
      if (r.start_time && r.end_time) {
        const sMin = window.parseExtraTimeToMinutes ? window.parseExtraTimeToMinutes(r.start_time) : null;
        const eMin = window.parseExtraTimeToMinutes ? window.parseExtraTimeToMinutes(r.end_time) : null;
        const diff = (sMin !== null && eMin !== null) ? (eMin - sMin) : 0;
        if (diff > 0) detectedDuration = diff;
      }
    }
  });

  window._currentRoutinePeriodsCount = maxP;
  const countSel = document.getElementById("admin-ec-periods-count");
  if (countSel) countSel.value = String(maxP);

  const startInput = document.getElementById("admin-ec-base-start");
  if (startInput) {
    if (detectedStart) {
      startInput.value = detectedStart;
    } else {
      startInput.value = shift === "Evening" ? "04:00 PM" : "06:30 AM";
    }
  }

  const durationSel = document.getElementById("admin-ec-period-duration");
  if (durationSel && detectedDuration) {
    durationSel.value = String(detectedDuration);
  }

  window.renderAdminExtraClassRoutineGrid(targetClass, shift);
};

window.renderAdminExtraClassRoutineGrid = function(targetClass, shiftArg) {
  const container = document.getElementById("admin-ec-routine-grid");
  if (!container) return;

  const shiftEl = document.getElementById("admin-ec-routine-shift");
  if (shiftArg && shiftEl) shiftEl.value = shiftArg;
  const shift = shiftArg || shiftEl?.value || "Morning";
  const baseStartTime = document.getElementById("admin-ec-base-start")?.value?.trim() || (shift === "Evening" ? "04:00 PM" : "06:30 AM");
  const duration = Number(document.getElementById("admin-ec-period-duration")?.value || 45);
  const periodsCount = window._currentRoutinePeriodsCount || 2;

  // Build sequential period slots
  const slots = [];
  let curStart = baseStartTime;
  for (let p = 1; p <= periodsCount; p++) {
    const curEnd = addMinutesToTimeString(curStart, duration);
    slots.push({ period_no: p, start_time: curStart, end_time: curEnd });
    curStart = curEnd;
  }

  const baseSubjects = (allSubjects && allSubjects.length > 0) ? allSubjects : DEFAULT_SUBJECTS;
  const extraSubjectsList = [...new Set([
    "Optional Mathematics", "Science & Technology", "Optional Accountancy",
    "Computer Science", "Economics", "Compulsory Mathematics", "English", "Nepali", ...baseSubjects
  ])];

  let html = `
    <table class="table" style="width:100%; min-width:700px; border-collapse:separate; border-spacing:0; background:white; border-radius:12px; overflow:hidden; border:1px solid #e2e8f0;">
      <thead>
        <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
          <th style="padding:0.75rem 1rem; font-size:0.78rem; text-transform:uppercase; color:#475569; width:120px; font-weight:800;">
            ${shift === "Evening" ? "🌙 Evening Day" : "☀️ Morning Day"}
          </th>
          ${slots.map(s => `
            <th style="padding:0.75rem 1rem; font-size:0.78rem; color:#475569; border-left:1px solid #e2e8f0;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-weight:800; color:var(--primary); font-size:0.85rem;">Period ${s.period_no} (${duration}m)</span>
                ${s.period_no === 1 ? '<span class="badge" style="background:#fef3c7; color:#b45309; font-size:0.65rem; font-weight:800; padding:2px 6px;">⚡ Takes Attendance</span>' : '<span style="font-size:0.65rem; color:#64748b;">Topic & HW</span>'}
              </div>
              <div style="font-size:0.72rem; color:#64748b; font-weight:600; margin-top:2px;">
                ${s.start_time} – ${s.end_time}
              </div>
            </th>
          `).join("")}
        </tr>
      </thead>
      <tbody>
  `;

  DAYS_OF_WEEK.forEach((day, dIdx) => {
    const isFri = day === "Friday";
    html += `
      <tr style="border-bottom:1px solid #f1f5f9; background:${dIdx % 2 === 0 ? '#fff' : '#fafafa'};">
        <td style="padding:0.85rem 1rem; font-weight:700; color:#1e293b; font-size:0.85rem; vertical-align:top;">
          ${day}
          ${isFri ? '<div style="font-size:0.65rem; color:#d97706; font-weight:700;">(Test Day)</div>' : ''}
        </td>
        ${slots.map(s => {
          const match = (allExtraClassRoutines || []).find(r => (r.shift || "Morning") === shift && r.day_of_week === day && Number(r.period_no) === s.period_no);
          const selSub = match?.subject || (s.period_no === 1 ? "Optional Mathematics" : (s.period_no === 2 ? "Science & Technology" : "Computer Science"));
          const selTeacher = match?.teacher_id || "";
          return `
            <td style="padding:0.65rem; border-left:1px solid #e2e8f0; vertical-align:top;" data-day="${day}" data-period="${s.period_no}">
              <div style="margin-bottom:0.35rem;">
                <label style="font-size:0.68rem; font-weight:700; color:#64748b; display:block; margin-bottom:2px;">Subject</label>
                <input type="text" class="form-input ec-routine-sub" list="ec-routine-sub-list" value="${escapeHtml(selSub)}" style="font-size:0.78rem; padding:0.3rem 0.5rem; height:auto; width:100%;" placeholder="Subject...">
              </div>
              <div>
                <label style="font-size:0.68rem; font-weight:700; color:#64748b; display:block; margin-bottom:2px;">Assigned Teacher</label>
                <select class="form-input ec-routine-teacher" style="font-size:0.78rem; padding:0.3rem 0.5rem; height:auto; width:100%;">
                  <option value="">-- Choose Teacher --</option>
                  ${(allTeachers || []).map(t => `<option value="${t.id}" ${t.id === selTeacher ? 'selected' : ''}>${escapeHtml(t.full_name || "Teacher")}</option>`).join("")}
                </select>
              </div>
            </td>
          `;
        }).join("")}
      </tr>
    `;
  });

  html += `
      </tbody>
    </table>
    <datalist id="ec-routine-sub-list">
      ${extraSubjectsList.map(s => `<option value="${escapeHtml(s)}">`).join("")}
    </datalist>
  `;

  container.innerHTML = html;
  if (window.lucide) window.lucide.createIcons();
};

window.recalcRoutinePeriodSlots = function() {
  const targetClass = document.getElementById("admin-ec-routine-class")?.value || "Grade 10";
  window.renderAdminExtraClassRoutineGrid(targetClass);
};

window.copySundayToAllWeek = function() {
  const container = document.getElementById("admin-ec-routine-grid");
  if (!container) return;

  const sundayCells = container.querySelectorAll('td[data-day="Sunday"]');
  const sundayConfig = [];
  sundayCells.forEach(cell => {
    const p = cell.dataset.period;
    const sub = cell.querySelector('.ec-routine-sub')?.value || "";
    const teacher = cell.querySelector('.ec-routine-teacher')?.value || "";
    sundayConfig.push({ period: p, sub, teacher });
  });

  ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].forEach(day => {
    sundayConfig.forEach(cfg => {
      const cell = container.querySelector(`td[data-day="${day}"][data-period="${cfg.period}"]`);
      if (cell) {
        const subInput = cell.querySelector('.ec-routine-sub');
        const teacherSel = cell.querySelector('.ec-routine-teacher');
        if (subInput) subInput.value = cfg.sub;
        if (teacherSel) teacherSel.value = cfg.teacher;
      }
    });
  });

  toast("Copied Sunday routine to all week days! Click 'Save Routine' to finalize.");
};

window.saveAdminExtraClassRoutine = async function() {
  const targetClass = document.getElementById("admin-ec-routine-class")?.value || "Grade 10";
  const shift = document.getElementById("admin-ec-routine-shift")?.value || "Morning";
  const baseStartTime = document.getElementById("admin-ec-base-start")?.value?.trim() || (shift === "Evening" ? "04:00 PM" : "06:30 AM");
  const duration = Number(document.getElementById("admin-ec-period-duration")?.value || 45);
  const periodsCount = window._currentRoutinePeriodsCount || 2;
  const container = document.getElementById("admin-ec-routine-grid");
  if (!container) return;

  const slots = [];
  let curStart = baseStartTime;
  for (let p = 1; p <= periodsCount; p++) {
    const curEnd = addMinutesToTimeString(curStart, duration);
    slots.push({ period_no: p, start_time: curStart, end_time: curEnd });
    curStart = curEnd;
  }

  const routineRows = [];
  DAYS_OF_WEEK.forEach(day => {
    slots.forEach(s => {
      const cell = container.querySelector(`td[data-day="${day}"][data-period="${s.period_no}"]`);
      if (cell) {
        const sub = cell.querySelector('.ec-routine-sub')?.value?.trim();
        const teacherId = cell.querySelector('.ec-routine-teacher')?.value;
        if (sub && teacherId) {
          routineRows.push({
            class: targetClass,
            shift: shift,
            day_of_week: day,
            period_no: s.period_no,
            start_time: s.start_time,
            end_time: s.end_time,
            subject: sub,
            teacher_id: teacherId,
            student_ids: []
          });
        }
      }
    });
  });

  if (routineRows.length === 0) {
    toast("Please configure at least one period with Subject and Teacher.");
    return;
  }

  // Routine Conflict Detection: check if any teacher is double-booked in another class at overlapping time
  try {
    const { data: otherRoutines } = await v1.from("extra_class_routines")
      .select("class, shift, day_of_week, period_no, start_time, end_time, teacher_id, subject")
      .neq("class", targetClass);
    const conflicts = window.detectExtraClassRoutineConflicts(routineRows, otherRoutines || []);
    if (conflicts.length > 0) {
      const conflictLines = conflicts.slice(0, 5).map(c => {
        const tObj = (allTeachers || []).find(t => String(t.id) === String(c.teacherId));
        const tName = tObj?.full_name || "Teacher";
        return `• ${tName} on ${c.day} (${c.newTime}) conflicts with ${c.otherClass} (${c.otherTime})`;
      }).join("\n");
      toast(`Routine conflict detected! ${conflicts.length} teacher overlap(s) found.`, 5000);
      alert(`⚠️ Teacher Routine Conflict Detected:\n\n${conflictLines}\n\nPlease adjust the teacher or time slot before saving.`);
      return;
    }
  } catch (confErr) {
    console.warn("Conflict check skipped:", confErr);
  }

  const cacheKey = `cache_extra_class_routines_${targetClass}_${shift}`;
  try {
    toast(`Saving ${shift} Extra Class Routine (${periodsCount} periods, ${duration}m slots)...`, 6000);

    // Remove any previous periods > periodsCount for this class & shift
    try {
      await v1.from("extra_class_routines")
        .delete()
        .eq("class", targetClass)
        .eq("shift", shift)
        .gt("period_no", periodsCount);
    } catch (cleanErr) {
      console.warn("Cleanup old periods warning:", cleanErr);
    }

    for (const row of routineRows) {
      await v1.from("extra_class_routines").upsert(row, { onConflict: "class,shift,day_of_week,period_no" });
    }
    allExtraClassRoutines = routineRows;
    localStorage.setItem(cacheKey, JSON.stringify(routineRows));

    // Sync Period 1 to extra_class_assignments (update existing row instead of duplicating — QA-47)
    const p1Rows = routineRows.filter(r => r.period_no === 1);
    if (p1Rows.length > 0) {
      const p1Teacher = p1Rows[0].teacher_id;
      const p1Sub = p1Rows[0].subject;
      const { data: existingAssign } = await v1.from("extra_class_assignments")
        .select("id")
        .eq("class", targetClass)
        .eq("subject", p1Sub)
        .eq("teacher_id", p1Teacher)
        .limit(1)
        .maybeSingle();
      if (existingAssign?.id) {
        await v1.from("extra_class_assignments").update({
          start_time: slots[0].start_time,
          end_time: slots[0].end_time,
          is_active: true
        }).eq("id", existingAssign.id);
      } else {
        await v1.from("extra_class_assignments").insert({
          class: targetClass,
          subject: p1Sub,
          teacher_id: p1Teacher,
          start_time: slots[0].start_time,
          end_time: slots[0].end_time,
          is_active: true
        });
      }
    }

    toast(`${shift} Extra Class Routine saved successfully! ✓`);
  } catch (err) {
    console.error("Save routine error:", err);
    localStorage.setItem(cacheKey, JSON.stringify(routineRows));
    toast(`${shift} Routine saved locally! ✓`);
  }
};

// ============================================================================
// EXTRA CLASS ROUTINE CONFLICT DETECTOR & ATTENDANCE ANALYTICS / DEFAULTERS
// ============================================================================

window.parseExtraTimeToMinutes = function(timeStr) {
  if (!timeStr) return null;
  const m = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10);
  const mod = (m[3] || "AM").toUpperCase();
  if (mod === "PM" && h < 12) h += 12;
  if (mod === "AM" && h === 12) h = 0;
  return h * 60 + mins;
};

window.detectExtraClassRoutineConflicts = function(newRows = [], otherRows = []) {
  const conflicts = [];
  for (const nr of newRows) {
    if (!nr.teacher_id || !nr.day_of_week) continue;
    const nStart = window.parseExtraTimeToMinutes(nr.start_time);
    const nEnd = window.parseExtraTimeToMinutes(nr.end_time);
    if (nStart === null || nEnd === null) continue;

    for (const or of otherRows) {
      if (String(or.teacher_id) !== String(nr.teacher_id)) continue;
      if (String(or.day_of_week).toLowerCase() !== String(nr.day_of_week).toLowerCase()) continue;
      const oStart = window.parseExtraTimeToMinutes(or.start_time);
      const oEnd = window.parseExtraTimeToMinutes(or.end_time);
      if (oStart === null || oEnd === null) continue;

      // Overlap check: [nStart, nEnd) overlaps [oStart, oEnd)
      if (nStart < oEnd && oStart < nEnd) {
        conflicts.push({
          teacherId: nr.teacher_id,
          day: nr.day_of_week,
          newClass: nr.class,
          newTime: `${nr.start_time} - ${nr.end_time}`,
          otherClass: or.class,
          otherTime: `${or.start_time} - ${or.end_time}`
        });
      }
    }
  }
  return conflicts;
};

window.openExtraClassAnalyticsModal = async function(classFilter = "All") {
  openModal(`<div style="padding:2rem; text-align:center;"><div class="spinner"></div><p style="margin-top:0.75rem; color:var(--text-muted);">Loading Extra Class Attendance Analytics…</p></div>`);
  try {
    let records = [];
    const { data, error } = await v1.from("extra_class_attendance")
      .select("id, student_id, status, late_minutes, created_at")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (!error && data) {
      records = data;
    } else {
      records = JSON.parse(localStorage.getItem("cache_extra_class_attendance") || "[]");
    }

    const studentMap = new Map((allStudents || []).map(s => [String(s.id), s]));
    const statsByStudent = {};

    records.forEach(r => {
      const sid = String(r.student_id || "");
      if (!sid) return;
      const stu = studentMap.get(sid);
      if (classFilter && classFilter !== "All" && stu && stu.class !== classFilter) return;

      if (!statsByStudent[sid]) {
        statsByStudent[sid] = {
          studentId: sid,
          name: stu?.name || `Student (${sid})`,
          className: stu?.class || "-",
          roll: stu?.roll || "-",
          total: 0,
          present: 0,
          late: 0,
          absent: 0,
          totalLateMins: 0
        };
      }
      const st = statsByStudent[sid];
      st.total++;
      const code = String(r.status || "P").toUpperCase();
      if (code === "A") st.absent++;
      else if (code === "L") {
        st.late++;
        st.totalLateMins += Number(r.late_minutes || 0);
      } else {
        st.present++;
      }
    });

    const rows = Object.values(statsByStudent).map(s => {
      const attended = s.present + s.late;
      const pct = s.total > 0 ? Math.round((attended / s.total) * 100) : 0;
      const isDefaulter = (s.late + s.absent) >= 3 || (s.total >= 3 && pct < 75);
      return { ...s, pct, isDefaulter };
    }).sort((a, b) => (b.isDefaulter - a.isDefaulter) || (b.absent + b.late) - (a.absent + a.late) || b.totalLateMins - a.totalLateMins);

    window._lastEcAnalyticsRows = rows;
    const defaultersCount = rows.filter(r => r.isDefaulter).length;
    const avgPct = rows.length > 0 ? Math.round(rows.reduce((acc, r) => acc + r.pct, 0) / rows.length) : 0;
    const totalLateAll = rows.reduce((acc, r) => acc + r.totalLateMins, 0);

    const tableRowsHtml = rows.length === 0
      ? `<tr><td colspan="7" style="text-align:center; padding:2rem; color:var(--text-muted);">No extra class attendance records found.</td></tr>`
      : rows.map((r, rIdx) => `
        <tr style="border-bottom:1px solid #e2e8f0; ${r.isDefaulter ? 'background:#fef2f2;' : ''}">
          <td style="padding:8px 10px; font-weight:700;">
            ${escapeHtml(r.name)}
            ${r.isDefaulter ? `<span class="badge" style="background:#fee2e2; color:#b91c1c; font-size:0.65rem; margin-left:4px;">DEFAULTER</span>` : ""}
            <div style="font-size:0.7rem; color:#64748b;">${escapeHtml(r.className)} • Roll ${escapeHtml(String(r.roll))}</div>
          </td>
          <td style="padding:8px; text-align:center; font-weight:700; color:#15803d;">${r.present}</td>
          <td style="padding:8px; text-align:center; font-weight:700; color:#d97706;">${r.late}</td>
          <td style="padding:8px; text-align:center; font-weight:700; color:#dc2626;">${r.absent}</td>
          <td style="padding:8px; text-align:center; font-weight:800;">${r.pct}%</td>
          <td style="padding:8px; text-align:center; font-size:0.8rem; color:#92400e;">${r.totalLateMins}m</td>
          <td style="padding:8px; text-align:center;">
            ${r.isDefaulter ? `<button class="btn btn-xs btn-primary" onclick="(function(row){ if(row) window.notifyExtraClassDefaulter(row.studentId, row.name, row.late, row.absent, row.totalLateMins); })(window._lastEcAnalyticsRows[${rIdx}])" style="font-size:0.7rem; padding:0.2rem 0.55rem;">Alert Parent</button>` : `<span style="color:#94a3b8; font-size:0.75rem;">OK</span>`}
          </td>
        </tr>
      `).join("");

    openModal(`
      <div style="padding:0.25rem;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:1rem;">
          <div>
            <h2 style="margin:0; font-size:1.15rem; font-weight:800;">📊 Extra Class Attendance & Defaulters</h2>
            <p style="margin:0.15rem 0 0 0; font-size:0.75rem; color:var(--text-muted);">Scope: ${escapeHtml(classFilter)} • Defaulter rule: 3+ Late/Absent or &lt;75% attendance</p>
          </div>
          <button class="btn btn-sm btn-secondary" onclick="window.exportExtraClassAnalyticsCsv()">
            <i data-lucide="download" style="width:14px; height:14px; margin-right:4px;"></i> Export CSV
          </button>
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(110px, 1fr)); gap:0.5rem; margin-bottom:1rem;">
          <div class="card" style="padding:0.75rem; text-align:center; background:#f8fafc;">
            <div style="font-size:0.68rem; color:#64748b; font-weight:700; text-transform:uppercase;">Students</div>
            <div style="font-size:1.25rem; font-weight:900; color:var(--primary);">${rows.length}</div>
          </div>
          <div class="card" style="padding:0.75rem; text-align:center; background:#f0fdf4;">
            <div style="font-size:0.68rem; color:#15803d; font-weight:700; text-transform:uppercase;">Avg Attendance</div>
            <div style="font-size:1.25rem; font-weight:900; color:#15803d;">${avgPct}%</div>
          </div>
          <div class="card" style="padding:0.75rem; text-align:center; background:#fef2f2;">
            <div style="font-size:0.68rem; color:#b91c1c; font-weight:700; text-transform:uppercase;">Defaulters</div>
            <div style="font-size:1.25rem; font-weight:900; color:#dc2626;">${defaultersCount}</div>
          </div>
          <div class="card" style="padding:0.75rem; text-align:center; background:#fffbeb;">
            <div style="font-size:0.68rem; color:#b45309; font-weight:700; text-transform:uppercase;">Total Late</div>
            <div style="font-size:1.25rem; font-weight:900; color:#d97706;">${totalLateAll}m</div>
          </div>
        </div>

        <div style="max-height:55vh; overflow:auto; border:1px solid #e2e8f0; border-radius:10px;">
          <table style="width:100%; border-collapse:collapse; font-size:0.82rem;">
            <thead>
              <tr style="background:#f1f5f9; color:#475569; font-size:0.72rem; text-transform:uppercase; position:sticky; top:0;">
                <th style="padding:8px 10px; text-align:left;">Student</th>
                <th style="padding:8px; text-align:center;">P</th>
                <th style="padding:8px; text-align:center;">L</th>
                <th style="padding:8px; text-align:center;">A</th>
                <th style="padding:8px; text-align:center;">%</th>
                <th style="padding:8px; text-align:center;">Late</th>
                <th style="padding:8px; text-align:center;">Action</th>
              </tr>
            </thead>
            <tbody>${tableRowsHtml}</tbody>
          </table>
        </div>
      </div>
    `);
    if (window.lucide) window.lucide.createIcons();
  } catch (err) {
    console.error("Extra class analytics error:", err);
    openModal(`<div style="padding:2rem; text-align:center; color:var(--error);">Failed to load analytics: ${escapeHtml(err.message || err)}</div>`);
  }
};

window.exportExtraClassAnalyticsCsv = function() {
  const rows = window._lastEcAnalyticsRows || [];
  if (rows.length === 0) {
    toast("No analytics data to export.");
    return;
  }
  const header = ["Student Name", "Class", "Roll", "Present", "Late", "Absent", "Attendance %", "Total Late Mins", "Defaulter"];
  const lines = [header.join(",")].concat(
    rows.map(r => [
      `"${String(r.name).replace(/"/g, '""')}"`,
      `"${String(r.className).replace(/"/g, '""')}"`,
      `"${String(r.roll).replace(/"/g, '""')}"`,
      r.present, r.late, r.absent, r.pct, r.totalLateMins, r.isDefaulter ? "YES" : "NO"
    ].join(","))
  );
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Extra_Class_Attendance_Analytics_${getLocalToday()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast("CSV exported!");
};

window.notifyExtraClassDefaulter = async function(studentId, studentName, lateCount, absentCount, totalLateMins) {
  if (!confirm(`Send Extra Class Attendance Warning to ${studentName}'s parent?`)) return;
  const subject = `⚠️ Extra Class Attendance Alert: ${studentName}`;
  const body = `${studentName} has recorded ${lateCount} late arrival(s) (${totalLateMins} mins total) and ${absentCount} absence(s) in Extra Classes. Please ensure punctual attendance.`;
  try {
    await v1.from("messages").insert({
      sender_id: window.currentUser?.id || null,
      target_type: "individual",
      target_value: studentId,
      recipient_id: studentId,
      subject,
      body
    });
    await v1.from("notifications").insert({
      title: subject,
      body,
      type: "extra_attendance",
      target_type: "student",
      target_value: studentId
    });
    toast(`✅ Alert sent to ${studentName}'s parent!`);
  } catch (err) {
    toast("Failed to send alert: " + (err.message || err));
  }
};
