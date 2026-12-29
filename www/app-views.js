import { CLASS_OPTIONS, escapeHtml, getTeacherAssignments, sortStudentsList } from "./shared.js";
const renderStudentList = (st) => (typeof window.renderStudentList === "function" ? window.renderStudentList(st) : "");
window.views = window.views || {};
const views = Object.assign(window.views, {
  dashboard: () => {
    const v1 = window.getToday();
    const v2 = window.state;
    const v3 = (v2.attendance || {})[v1] || {};
    const v4 = getTeacherAssignments();
    const v5 = v4.isAdmin ? [] : v4.assignments.filter(v14 => v14.isHomeroom).map(v15 => v15.className);
    let v6 = v2.students || [];
    if (!v4.isAdmin) {
      v6 = v6.filter(v16 => v5.includes(v16.class));
    }
    const v7 = new Set(v6.map(v17 => v17.id));
    const v8 = Object.entries(v3).filter(([v18, v19]) => v7.has(v18) && v19 === "P").length;
    const v9 = Object.entries(v3).filter(([v20, v21]) => v7.has(v20) && v21 === "A").length;
    const v10 = v6.length;
    let v11 = (v2.homework || {})[v1] || [];
    if (!v4.isAdmin) {
      const myTeacherId = v4.teacherId || window.currentUser?.id;
      v11 = v11.filter(v22 => (v22.class === "All" || v5.includes(v22.class)) && (!myTeacherId || v22.teacher_id === myTeacherId));
    }
    const v12 = v11.length;
    const v13 = window.formatDateLabel(v1);

    const v219 = v4.isAdmin ? CLASS_OPTIONS : v4.assignments.map(v221 => v221.className || v221.class || "");
    const v220 = v219.some(v222 => v222 && (v222.match(/grade\s*[1-5]$/i) || v222.match(/^class\s*[1-5]$/i) || ["PG", "Nursery", "LKG", "UKG"].includes(v222)));
    const excludedClasses = ["PG", "Nursery", "LKG", "UKG", "Grade 1", "Class 1"];
    const showPractical = v219.some(c => c && !excludedClasses.includes(c));

    return "<div class=\"view\">\n      <div class=\"hero-card\">\n        <div style=\"display:flex; justify-content:space-between; align-items:flex-start;\">\n          <div>\n            <p style=\"color:var(--text-muted);font-size:0.75rem;margin-bottom:0.25rem\">" + v13 + "</p>\n            <h2>Namaste, " + escapeHtml(window.currentTeacherName || "Teacher") + "!</h2>\n            <p style=\"color:var(--primary);font-weight:600;font-size:0.8rem\">Holy Garden English Secondary School</p>\n          </div>\n          " + (window.currentUser && window.currentUser.photo ? "<div class=\"avatar\" style=\"width:50px; height:50px; flex-shrink:0; border:2px solid #fff; box-shadow:0 2px 4px rgba(0,0,0,0.1); border-radius:50%; overflow:hidden;\"><img src=\"" + window.currentUser.photo + "\" style=\"width:100%; height:100%; object-fit:cover;\"></div>" : "") + "\n        </div>\n        <div class=\"stats-row\">\n          <div class=\"stat-pill\"><div class=\"num\">" + v10 + "</div><div class=\"lbl\">Students</div></div>\n          <div class=\"stat-pill\"><div class=\"num\">" + v8 + "</div><div class=\"lbl\">Present</div></div>\n          <div class=\"stat-pill\"><div class=\"num\">" + v12 + "</div><div class=\"lbl\">HW Today</div></div>\n        </div>\n      </div>\n      <h3 style=\"margin-bottom:0.85rem;color:var(--text-muted);font-size:0.8rem;text-transform:uppercase;letter-spacing:0.05em\">Quick Access</h3>\n      <div class=\"quick-grid\">\n        <div class=\"quick-card\" onclick=\"window.switchView('attendance')\">\n          <div class=\"quick-icon\" style=\"background:#e0e7ff\"><i data-lucide=\"calendar-check\" style=\"color:#4f46e5\"></i></div>\n          <h3>Attendance</h3><p>Mark today</p>\n        </div>\n        <div class=\"quick-card\" onclick=\"window.switchView('homework')\">\n          <div class=\"quick-icon\" style=\"background:#dcfce7\"><i data-lucide=\"book-open\" style=\"color:#10b981\"></i></div>\n          <h3>Homework</h3><p>Assign tasks</p>\n        </div>\n        <div class=\"quick-card\" onclick=\"window.switchView('students')\">\n          <div class=\"quick-icon\" style=\"background:#fef3c7\"><i data-lucide=\"users\" style=\"color:#d97706\"></i></div>\n          <h3>Students</h3><p>Manage profiles</p>\n        </div>\n        <div class=\"quick-card\" onclick=\"window.switchView('performance')\">\n          <div class=\"quick-icon\" style=\"background:#fce7f3\"><i data-lucide=\"bar-chart-3\" style=\"color:#ec4899\"></i></div>\n          <h3>Marks</h3><p>Enter results</p>\n        </div>\n        <div class=\"quick-card\" onclick=\"window.switchView('routine')\">\n          <div class=\"quick-icon\" style=\"background:#e0f2fe\"><i data-lucide=\"calendar\" style=\"color:#0369a1\"></i></div>\n          <h3>Routine</h3><p>Manage class</p>\n        </div>\n        <div class=\"quick-card\" onclick=\"window.switchView('leave')\">\n          <div class=\"quick-icon\" style=\"background:#fef3c7\"><i data-lucide=\"file-text\" style=\"color:#d97706\"></i></div>\n          <h3>Leave Apps</h3><p>Review requests</p>\n        </div>\n        " + (showPractical ? "\n        <div class=\"quick-card\" onclick=\"window.switchView('practicalmarks')\">\n          <div class=\"quick-icon\" style=\"background:#e0f2fe\"><i data-lucide=\"flask-conical\" style=\"color:#0369a1\"></i></div>\n          <h3>Practical</h3><p>CDC evaluation</p>\n        </div>\n        " : "") + "\n        <div class=\"quick-card\" onclick=\"window.switchView('lessonPlan')\">\n          <div class=\"quick-icon\" style=\"background:#e0e7ff\"><i data-lucide=\"book-open-check\" style=\"color:#4f46e5\"></i></div>\n          <h3>Lesson Plan</h3><p>Daily Planner</p>\n        </div>\n        <div class=\"quick-card\" onclick=\"window.switchView('messages')\">\n          <div class=\"quick-icon\" style=\"background:#e0e7ff\"><i data-lucide=\"message-square\" style=\"color:#4f46e5\"></i></div>\n          <h3>Messages</h3><p>Send notices</p>\n        </div>\n        " + (v220 ? "\n        <div class=\"quick-card\" onclick=\"window.switchView('portfolios')\">\n          <div class=\"quick-icon\" style=\"background:#dcfce7\"><i data-lucide=\"folder-open\" style=\"color:#16a34a\"></i></div>\n          <h3>Portfolios</h3><p>PG to Grade 5</p>\n        </div>\n        <div class=\"quick-card\" onclick=\"window.switchView('cas')\">\n          <div class=\"quick-icon\" style=\"background:#e0e7ff\"><i data-lucide=\"award\" style=\"color:#4338ca\"></i></div>\n          <h3>CAS</h3><p>PG to 5 Eval</p>\n        </div>\n        " : "") + "\n      </div>\n      " + (v9 > 0 ? "<div class=\"card\" style=\"background:#fef2f2;border-color:#fecaca;margin-top:1rem\">\n        <p style=\"color:#dc2626;font-weight:600;font-size:0.85rem\">Notice: " + v9 + " student" + (v9 > 1 ? "s" : "") + " absent today</p>\n      </div>" : "") + "\n    </div>";
  },
  students: () => {
    const v23 = window.state;
    const v24 = getTeacherAssignments();
    if (!v24.isAdmin) {
      const v27 = v24.assignments.filter(v28 => v28.isHomeroom).map(v29 => v29.className);
      if (v23.selectedStudentClass === "All" || !v24.assignments.some(v30 => v30.className === v23.selectedStudentClass)) {
        v23.selectedStudentClass = v27[0] || v24.assignments[0]?.className || "Grade 1";
      }
    }
    let v25 = v23.students || [];
    if (!v24.isAdmin) {
      const v31 = v24.assignments.map(v32 => v32.className);
      v25 = v25.filter(v33 => v31.includes(v33.class));
    }
    if (v23.selectedStudentClass && v23.selectedStudentClass !== "All") {
      v25 = v25.filter(v34 => String(v34.class || "").trim().toLowerCase() === String(v23.selectedStudentClass || "").trim().toLowerCase());
    }
    const v26 = v24.isAdmin ? ["All", ...CLASS_OPTIONS] : v24.assignments.map(v35 => v35.className);
    return "<div class=\"view\">\n      <div class=\"section-header\">\n        <div><h2>Students</h2><p>" + v25.length + " enrolled</p></div>\n        <div style=\"display:flex;gap:0.5rem\">\n          <button class=\"btn btn-secondary btn-icon\" style=\"background:#e2e8f0;color:#0f172a\" onclick=\"document.getElementById('import-students').click()\" title=\"Import Students\"><i data-lucide=\"upload\"></i></button>\n          <input type=\"file\" id=\"import-students\" style=\"display:none\" accept=\".xlsx,.xls\" onchange=\"window.importStudentsExcel(event)\">\n          <button class=\"btn btn-primary btn-icon\" onclick=\"window.openStudentForm()\"><i data-lucide=\"user-plus\"></i></button>\n        </div>\n      </div>\n      <div style=\"margin-bottom: 1rem;\">\n          <select class=\"form-input\" style=\"width: 100%; padding: 0.65rem 0.9rem;\" onchange=\"window.changeStudentClass(this.value)\">\n            " + v26.map(v36 => "<option value=\"" + v36 + "\" " + (v36 === (v23.selectedStudentClass || "All") ? "selected" : "") + ">" + v36 + "</option>").join("") + "\n          </select>\n      </div>\n      <div class=\"search-wrap\">\n        <i data-lucide=\"search\" class=\"search-icon\"></i>\n        <input class=\"search-input\" type=\"text\" placeholder=\"Search by name or roll…\" oninput=\"window.filterStudents(this.value)\">\n      </div>\n      <div id=\"student-list\">" + renderStudentList(v25) + "</div>\n    </div>";
  },
  attendance: () => {
    const v37 = window.state;
    const v38 = v37.selectedDate || window.getToday();
    const v40 = getTeacherAssignments();
    v37.selectedAttMode = v37.selectedAttMode || 'regular';
    const isRegular = v37.selectedAttMode === 'regular';

    // Segmented mode switcher between Regular and Extra Class
    const modeToggleHtml = `
      <div style="display: flex; background: #f1f5f9; border-radius: 10px; padding: 3px; margin-bottom: 1rem; border: 1px solid #e2e8f0;">
        <button type="button" class="btn btn-sm ${isRegular ? 'btn-primary' : 'btn-ghost'}" 
          style="flex: 1; border-radius: 8px; font-weight: 700; ${isRegular ? '' : 'color: #64748b; background: transparent;'}" 
          onclick="window.switchAttendanceMode('regular')">
          <i data-lucide="sun" style="width: 14px; height: 14px; margin-right: 4px;"></i> Regular Attendance
        </button>
        <button type="button" class="btn btn-sm ${!isRegular ? 'btn-primary' : 'btn-ghost'}" 
          style="flex: 1; border-radius: 8px; font-weight: 700; ${!isRegular ? 'background: #b45309; border-color: #b45309; color: #fff;' : 'color: #64748b; background: transparent;'}" 
          onclick="window.switchAttendanceMode('extraclass')">
          <i data-lucide="zap" style="width: 14px; height: 14px; margin-right: 4px;"></i> Extra Class
        </button>
      </div>
    `;

    if (isRegular) {
      // REGULAR ATTENDANCE: Homeroom teachers only
      const v39 = (v37.attendance || {})[v38] || {};
      const v41 = v40.isAdmin ? CLASS_OPTIONS : v40.assignments.filter(v49 => v49.isHomeroom).map(v50 => v50.className);
      if (!v40.isAdmin && v41.length === 0) {
        return `
          <div class="view">
            <div class="section-header" style="margin-bottom:0.75rem">
              <h2>Attendance</h2>
            </div>
            ${modeToggleHtml}
            <div style="text-align:center;padding:2.5rem 1rem">
              <h3>Access Restricted</h3>
              <p style="color:var(--text-muted);margin:0.5rem 0 1.5rem;">You are not assigned as a Homeroom Teacher for any class. Regular attendance marking is restricted to Homeroom Teachers only.</p>
              <button class="btn btn-secondary btn-block" onclick="window.switchAttendanceMode('extraclass')">Switch to ⚡ Extra Class Attendance</button>
            </div>
          </div>
        `;
      }
      if (!v40.isAdmin) {
        if (v37.selectedAttClass === "All" || !v41.includes(v37.selectedAttClass)) {
          v37.selectedAttClass = v41[0] || "All";
        }
      }
      let v42 = v37.students || [];
      if (v37.selectedAttClass !== "All") {
        v42 = v42.filter(v51 => String(v51.class || "").trim().toLowerCase() === String(v37.selectedAttClass || "").trim().toLowerCase());
      }
      let v43 = 0, v44 = 0, v45 = 0;
      v42.forEach(v52 => {
        if (v39[v52.id] === "P") v43++;
        else if (v39[v52.id] === "A") v44++;
        else if (v39[v52.id] === "L") v45++;
      });
      const v46 = v41.filter(v53 => {
        const v54 = (window.state.students || []).filter(v56 => v56.class === v53);
        if (v54.length === 0) return false;
        return !v54.some(v57 => v39[v57.id]);
      });
      let v47 = [...v46];
      if (window.state.selectedAttClass !== "All" && !v46.includes(window.state.selectedAttClass)) {
        v47.push(window.state.selectedAttClass);
      }
      const v48 = v40.isAdmin ? ["All", ...CLASS_OPTIONS] : v47;
      return `
        <div class="view">
          <div class="section-header" style="margin-bottom:0.75rem">
            <h2>Attendance</h2>
            <button class="btn btn-ghost btn-sm" onclick="window.showAttHistory()"><i data-lucide="history" style="width:14px;height:14px"></i> History</button>
          </div>
          ${modeToggleHtml}
          <div style="display: flex; gap: 0.5rem; margin-bottom: 1rem;">
            <select class="form-input" style="flex: 1; padding: 0.65rem 0.9rem;" onchange="window.changeAttClass(this.value)">
              ${v48.map(v58 => `<option value="${v58}" ${v58 === v37.selectedAttClass ? "selected" : ""}>${v58}</option>`).join("")}
            </select>
            <input type="text" class="form-input nepali-date-picker" value="${v38}" onchange="window.changeAttDate(this.value)" style="flex:1;padding:0.65rem 0.9rem;">
          </div>
          <div class="att-summary-bar">
            <div class="att-sum-pill pill-p"><span id="att-p">${v43}</span><span>Present</span></div>
            <div class="att-sum-pill pill-a"><span id="att-a">${v44}</span><span>Absent</span></div>
            <div class="att-sum-pill pill-l"><span id="att-l">${v45}</span><span>Late</span></div>
          </div>
          <div class="att-card" style="margin-bottom:1.5rem">
            ${v42.map(v59 => {
              const v60 = v39[v59.id] || "";
              let v61 = false, v62 = "", v63 = "";
              if (v37.leaveApplications) {
                const curAdDate = (window.NepaliFunctions && v38) ? (window.NepaliFunctions.BS2AD(v38, "YYYY-MM-DD", "YYYY-MM-DD") || v38) : v38;
                const v64 = v37.leaveApplications.find(v65 => String(v65.student_id) === String(v59.id) && curAdDate >= v65.start_date && curAdDate <= v65.end_date);
                if (v64) {
                  v61 = true; v62 = v64.status; v63 = v64.reason;
                }
              }
              return `
                <div class="att-row" data-sid="${v59.id}" style="padding:0.75rem 0.5rem">
                  <div style="flex:1;min-width:0">
                    <div class="att-name" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                      ${escapeHtml(v59.name)}
                      ${v61 ? `<span style="font-size:0.65rem; margin-left:0.4rem; padding:0.15rem 0.4rem; border-radius:10px; background:${v62 === "Approved" ? "#dcfce7" : v62 === "Pending" ? "#fef3c7" : "#fee2e2"}; color:${v62 === "Approved" ? "#16a34a" : v62 === "Pending" ? "#d97706" : "#dc2626"}" title="${escapeHtml(v63)}">Leave ${v62}</span>` : ""}
                    </div>
                    <div class="att-roll">Roll: ${escapeHtml(v59.roll)}</div>
                  </div>
                  <div class="att-toggle" style="gap:0.35rem">
                    <button class="toggle-btn p-btn ${v60 === "P" ? "active" : ""}" data-status="P" onclick="window.toggleAttendance('${v59.id}','P')" style="min-width:40px;height:38px">P</button>
                    <button class="toggle-btn a-btn ${v60 === "A" ? "active" : ""}" data-status="A" onclick="window.toggleAttendance('${v59.id}','A')" style="min-width:40px;height:38px">A</button>
                    <button class="toggle-btn l-btn ${v60 === "L" ? "active" : ""}" data-status="L" onclick="window.toggleAttendance('${v59.id}','L')" style="min-width:40px;height:38px">L</button>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
          <button class="btn btn-primary btn-block" onclick="window.saveAttendance()" style="margin-bottom:2rem"><i data-lucide="check-circle"></i> Save All Changes</button>
        </div>
      `;
    }

    // EXTRA CLASS ATTENDANCE: Assigned Extra Class Teachers ONLY
    const ecAssignments = v40.isAdmin 
      ? CLASS_OPTIONS.map(c => ({ className: c, isExtraClassTeacher: true, extraClassSubjects: ['Optional Mathematics'] }))
      : v40.assignments.filter(a => a.isExtraClassTeacher || (a.extraClassSubjects && a.extraClassSubjects.length > 0) || (a.extraClasses && a.extraClasses.length > 0) || (a.extraClass && a.extraClass.isExtraClassTeacher));
    const ecClasses = ecAssignments.map(a => a.className);

    if (!v40.isAdmin && ecClasses.length === 0) {
      return `
        <div class="view">
          <div class="section-header" style="margin-bottom:0.75rem">
            <h2>Attendance</h2>
          </div>
          ${modeToggleHtml}
          <div style="text-align:center;padding:3rem 1rem">
            <i data-lucide="shield-alert" style="width:48px; height:48px; color:#f59e0b; margin-bottom:1rem; opacity:0.8;"></i>
            <h3>Access Restricted</h3>
            <p style="color:var(--text-muted); max-width:360px; margin:0.5rem auto 1.5rem;">You are not assigned as an Extra Class Teacher for any class. Attendance marking for extra classes is restricted to assigned Extra Class Teachers only.</p>
            <button class="btn btn-secondary btn-block" onclick="window.switchAttendanceMode('regular')">Back to Regular Attendance</button>
          </div>
        </div>
      `;
    }

    const currentEcClass = (v37.selectedEcAttClass && ecClasses.includes(v37.selectedEcAttClass)) ? v37.selectedEcAttClass : ecClasses[0];
    v37.selectedEcAttClass = currentEcClass;
    const currentEcAsgn = ecAssignments.find(a => a.className === currentEcClass) || {};
    const ecSubjects = currentEcAsgn.extraClassSubjects || (currentEcAsgn.extraClasses ? currentEcAsgn.extraClasses.map(e => e.subject) : ["Optional Mathematics"]);
    const scheduledStartTime = currentEcAsgn.start_time || "06:30 AM";

    // Filter students for this extra class (respect admin-assigned student_ids cohort when present)
    const normClass = cls => String(cls || "").replace(/^(grade|class)\s*/i, "").trim().toLowerCase();
    const cohortIds = Array.isArray(currentEcAsgn.student_ids) && currentEcAsgn.student_ids.length > 0
      ? new Set(currentEcAsgn.student_ids.map(String))
      : null;
    let ecStudents = (v37.students || []).filter(s => {
      const sc = normClass(s.class);
      const ec = normClass(currentEcClass);
      const inClass = (sc && ec && sc === ec) || String(s.class || "").trim().toLowerCase() === String(currentEcClass || "").trim().toLowerCase();
      return inClass && (!cohortIds || cohortIds.has(String(s.id)));
    });
    ecStudents = (window.sortStudentsList ? window.sortStudentsList(ecStudents) : ecStudents.sort((a,b) => (parseInt(a.roll) || 0) - (parseInt(b.roll) || 0)));

    // Load extra class attendance map for this date & class
    const ecAttDateKey = `${v38}_${currentEcClass}`;
    const ecAttMap = (v37.extraClassAttendanceMap && v37.extraClassAttendanceMap[ecAttDateKey]) || {};

    let ecPCount = 0, ecACount = 0, ecLCount = 0;
    ecStudents.forEach(s => {
      const rec = ecAttMap[s.id];
      const st = rec ? rec.status : 'P';
      if (st === 'P') ecPCount++;
      else if (st === 'A') ecACount++;
      else if (st === 'L') ecLCount++;
    });

    return `
      <div class="view">
        <div class="section-header" style="margin-bottom:0.75rem">
          <div>
            <h2 style="display:flex; align-items:center; gap:0.4rem;"><i data-lucide="zap" style="width:20px;height:20px;color:#d97706;"></i> ⚡ Extra Class Attendance</h2>
            <p style="font-size:0.72rem; color:var(--text-muted); margin-top:2px;">Scheduled Start: <strong>${scheduledStartTime}</strong> • 45m Period</p>
          </div>
          <button class="btn btn-ghost btn-sm" onclick="window.markAllExtraClassOnTime('${scheduledStartTime}')" style="color:#15803d; font-weight:700; font-size:0.75rem; border:1px solid #bbf7d0; background:#f0fdf4; padding:0.35rem 0.65rem; border-radius:6px;">
            <i data-lucide="check-check" style="width:13px;height:13px;margin-right:3px;"></i> Mark All On Time
          </button>
        </div>
        ${modeToggleHtml}
        <div style="display: flex; gap: 0.5rem; margin-bottom: 0.85rem;">
          <select class="form-input" style="flex: 1; padding: 0.65rem 0.9rem;" onchange="window.changeEcAttClass(this.value)">
            ${ecClasses.map(c => `<option value="${c}" ${c === currentEcClass ? "selected" : ""}>${c} (${(ecSubjects || []).join(", ")})</option>`).join("")}
          </select>
          <input type="text" class="form-input nepali-date-picker" value="${v38}" onchange="window.changeEcAttDate(this.value)" style="flex:1;padding:0.65rem 0.9rem;">
        </div>

        <div class="att-summary-bar" style="margin-bottom:1rem;">
          <div class="att-sum-pill pill-p"><span id="ec-att-p">${ecPCount}</span><span>Present</span></div>
          <div class="att-sum-pill pill-a"><span id="ec-att-a">${ecACount}</span><span>Absent</span></div>
          <div class="att-sum-pill pill-l"><span id="ec-att-l">${ecLCount}</span><span>Late</span></div>
        </div>

        <div class="att-card" style="margin-bottom:1.5rem; border:1.5px solid #fde68a;">
          <div style="padding:0.6rem 0.85rem; background:#fffbeb; border-bottom:1px solid #fef3c7; font-size:0.72rem; color:#92400e; font-weight:700; display:flex; justify-content:space-between; align-items:center;">
            <span>STUDENT ROSTER (${ecStudents.length})</span>
            <span>ARRIVAL & LATE MINUTES</span>
          </div>
          ${ecStudents.map(s => {
            const existing = ecAttMap[s.id] || {};
            const status = existing.status || 'P';
            const checkIn = existing.check_in_time || scheduledStartTime;
            const lateMin = existing.late_minutes != null ? existing.late_minutes : (window.calculateLateMinutes ? window.calculateLateMinutes(scheduledStartTime, checkIn) : 0);
            
            let badgeHtml = "";
            if (status === "A") {
              badgeHtml = `<span class="badge" style="background:#fee2e2; color:#b91c1c; font-weight:700; font-size:0.72rem; padding:2px 7px; border-radius:4px;"><i data-lucide="x-circle" style="width:11px;height:11px;margin-right:2px;"></i>Absent</span>`;
            } else if (status === "L" || lateMin > 0) {
              badgeHtml = `<span class="badge" style="background:#ffedd5; color:#c2410c; font-weight:700; font-size:0.72rem; padding:2px 7px; border-radius:4px;"><i data-lucide="clock" style="width:11px;height:11px;margin-right:2px;"></i>Late (${lateMin}m)</span>`;
            } else {
              badgeHtml = `<span class="badge" style="background:#dcfce7; color:#15803d; font-weight:700; font-size:0.72rem; padding:2px 7px; border-radius:4px;"><i data-lucide="check-circle" style="width:11px;height:11px;margin-right:2px;"></i>On Time</span>`;
            }

            return `
              <div class="ec-att-row" data-sid="${s.id}" data-ec-student-id="${s.id}" style="padding:0.75rem 0.65rem; border-bottom:1px solid #f1f5f9; display:flex; align-items:center; justify-content:space-between; gap:0.5rem; flex-wrap:wrap;">
                <div style="flex:1; min-width:140px;">
                  <div style="font-weight:700; font-size:0.85rem; color:#1e293b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(s.name)}</div>
                  <div style="font-size:0.7rem; color:#64748b;">Roll: ${escapeHtml(s.roll)}</div>
                  <div id="ec-badge-${s.id}" style="margin-top:0.25rem;">${badgeHtml}</div>
                </div>

                <!-- Arrival Time & Stamp -->
                <div style="display:flex; align-items:center; gap:0.35rem;">
                  <input type="text" id="ec-time-${s.id}" class="form-input" value="${checkIn}" 
                    style="width:82px; padding:0.3rem 0.4rem; font-size:0.75rem; text-align:center; height:32px;"
                    onchange="window.handleExtraClassArrivalChange('${s.id}', '${scheduledStartTime}', this.value)">
                  <button type="button" class="btn btn-secondary btn-sm" onclick="window.stampExtraClassArrivalNow('${s.id}', '${scheduledStartTime}')" 
                    title="Stamp current time" style="height:32px; padding:0 0.5rem; font-size:0.7rem; background:#fffbeb; border:1px solid #fde68a; color:#b45309; font-weight:700;">
                    <i data-lucide="zap" style="width:11px;height:11px;"></i> Now
                  </button>
                  <input type="hidden" id="ec-late-min-${s.id}" value="${lateMin}">
                  <input type="hidden" id="ec-status-val-${s.id}" value="${status}">
                </div>

                <!-- Status Buttons -->
                <div class="att-toggle" style="gap:0.25rem;">
                  <button type="button" id="ec-btn-p-${s.id}" class="toggle-btn p-btn ${status === 'P' ? 'active' : ''}" 
                    onclick="window.setExtraClassStudentStatus('${s.id}','P','${scheduledStartTime}')" style="min-width:34px;height:32px;font-size:0.75rem;">P</button>
                  <button type="button" id="ec-btn-l-${s.id}" class="toggle-btn l-btn ${status === 'L' ? 'active' : ''}" 
                    onclick="window.setExtraClassStudentStatus('${s.id}','L','${scheduledStartTime}')" style="min-width:34px;height:32px;font-size:0.75rem;">L</button>
                  <button type="button" id="ec-btn-a-${s.id}" class="toggle-btn a-btn ${status === 'A' ? 'active' : ''}" 
                    onclick="window.setExtraClassStudentStatus('${s.id}','A','${scheduledStartTime}')" style="min-width:34px;height:32px;font-size:0.75rem;">A</button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
        <button class="btn btn-primary btn-block" onclick="window.saveExtraClassAttendanceDirect()" style="background:#b45309; border-color:#b45309; margin-bottom:2rem; font-weight:700;">
          <i data-lucide="check-circle"></i> Save Extra Class Attendance
        </button>
      </div>
    `;
  },
  homework: () => {
    const v66 = window.state;
    const v67 = window.getToday();
    const v68 = Object.keys(v66.homework || {}).sort().reverse();
    const v69 = v66.selectedHwDate || "";
    const v70 = v69 ? v68.filter(v74 => v74 === v69) : v68.slice(0, 3);
    const v72 = getTeacherAssignments();
    const myTeacherId = v72.teacherId || window.currentUser?.id;
    const v71 = [];
    v70.forEach(v75 => {
      (v66.homework[v75] || []).forEach(v76 => {
        if (!v72.isAdmin && myTeacherId && v76.teacher_id && v76.teacher_id !== myTeacherId) {
          return;
        }
        if (v66.selectedHwClass === "All" || v76.class === "All" || v76.class === v66.selectedHwClass) {
          v71.push({
            ...v76,
            dateKey: v75
          });
        }
      });
    });
    const v73 = v72.isAdmin ? ["All", ...CLASS_OPTIONS] : v72.assignments.map(v77 => v77.className);
    if (!v72.isAdmin && (v66.selectedHwClass === "All" || !v73.includes(v66.selectedHwClass))) {
      v66.selectedHwClass = v73[0] || "All";
    }
    return "<div class=\"view\">\n      <div class=\"section-header\">\n        <div><h2>Homework</h2><p>" + v71.length + " entries shown</p></div>\n        <button class=\"btn btn-primary btn-icon\" onclick=\"window.openAddHomework()\"><i data-lucide=\"plus\"></i></button>\n      </div>\n      <div style=\"display:flex;gap:0.5rem;margin-bottom:0.75rem;\">\n        <select class=\"form-input\" style=\"flex:1;padding:0.65rem 0.9rem;\" onchange=\"window.changeHwClass(this.value)\">\n          " + v73.map(v78 => "<option value=\"" + v78 + "\" " + (v78 === v66.selectedHwClass ? "selected" : "") + ">" + v78 + "</option>").join("") + "\n        </select>\n        <input type=\"text\" class=\"form-input nepali-date-picker\" placeholder=\"Browse date…\"\n          value=\"" + v69 + "\"\n          onchange=\"window.changeHwDate(this.value)\"\n          style=\"flex:1;padding:0.65rem 0.9rem;\">\n      </div>\n      " + (v69 ? "<button class=\"btn btn-ghost btn-sm\" onclick=\"window.changeHwDate('')\" style=\"width:100%;margin-bottom:0.75rem;font-size:0.8rem;\">✕ Clear — show recent 3 days</button>" : "<p style=\"font-size:0.72rem;color:var(--text-muted);text-align:center;margin-bottom:0.75rem;\">Showing last " + v70.length + " day(s) with homework. Pick a date above to browse older records.</p>") + "\n      " + (v71.length === 0 ? "<div class=\"empty-state\"><p>No homework found" + (v69 ? " for this date" : "") + ".</p></div>" : "") + "\n      " + v70.map(v79 => {
      const v80 = (v66.homework[v79] || []).filter(v81 => {
        if (!v72.isAdmin && myTeacherId && v81.teacher_id && v81.teacher_id !== myTeacherId) {
          return false;
        }
        return v66.selectedHwClass === "All" || v81.class === "All" || v81.class === v66.selectedHwClass;
      });
      v80.sort((v82, v83) => {
        const v84 = ["All", ...CLASS_OPTIONS];
        const v85 = v84.indexOf(v82.class || "All");
        const v86 = v84.indexOf(v83.class || "All");
        return (v85 === -1 ? 99 : v85) - (v86 === -1 ? 99 : v86);
      });
      if (!v80.length) {
        return "";
      }
      return "<div>\n          <p style=\"font-size:0.75rem;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:0.5rem;padding-left:0.25rem\">" + (v79 === v67 ? "Today — " : "") + window.formatDateLabel(v79) + "</p>\n          " + v80.map((v87, v88) => {
        const isExtraClassHw = (v87.subject && (v87.subject.includes("Extra Class") || v87.subject.startsWith("⚡"))) || !!v87.is_extra_class;
        let displaySubject = v87.subject || "Subject";
        if (displaySubject.startsWith("⚡ Extra Class: ")) {
          displaySubject = displaySubject.replace("⚡ Extra Class: ", "");
        }
        const v89 = window.SUBJECT_COLORS || [];
        const v90 = (window.state.subjects || []).indexOf(displaySubject);
        const v91 = isExtraClassHw ? "#b45309" : (v89[v90 % v89.length] || "#4f46e5");
        const v92 = v87.id || v88;
        const v93 = (v66.hwStatus || {})[v92] || {};
        let v94 = 0;
        let v95 = 0;
        let v96 = 0;
        let v97 = v87.class || "All";
        if (v97 === "All" && v66.selectedHwClass && v66.selectedHwClass !== "All") {
          v97 = v66.selectedHwClass;
        }
        let v98 = v66.students || [];
        if (v97 !== "All") {
          v98 = v98.filter(v104 => String(v104.class || "").trim().toLowerCase() === String(v97 || "").trim().toLowerCase());
        }
        const v99 = new Set(v98.map(v105 => v105.id));
        let v100 = [];
        let v101 = [];
        let v102 = [];
        let v103 = [];
        Object.entries(v93).forEach(([v106, v107]) => {
          if (v99.has(v106)) {
            const v108 = ((v66.students || []).find(v109 => v109.id === v106) || {}).name || v106;
            if (v107 === "Done") {
              v94++;
              v100.push(v108);
            } else if (v107 === "Not Done") {
              v95++;
              v101.push(v108);
            } else if (v107 === "Incomplete") {
              v96++;
              v102.push(v108);
            } else if (v107 === "Absent") {
              v103.push(v108);
            }
          }
        });
        const cardStyle = isExtraClassHw 
          ? "border-left: 4.5px solid #f59e0b; background: linear-gradient(180deg, #fffdf8 0%, #ffffff 100%); box-shadow: 0 2px 6px rgba(245, 158, 11, 0.08); margin-bottom: 0.75rem;" 
          : "margin-bottom: 0.75rem;";
        return "<div class=\"hw-card\" style=\"" + cardStyle + "\">\n              <div class=\"hw-header\">\n                <div style=\"display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;\">\n                  <span class=\"hw-subject\" style=\"background:" + v91 + "22;color:" + v91 + ";font-weight:700;\">" + escapeHtml(displaySubject) + "</span>\n                  " + (isExtraClassHw ? "<span class=\"badge\" style=\"background:#fef3c7; color:#92400e; font-weight:800; font-size:0.68rem; padding:2px 7px; border-radius:6px; border:1px solid #fde68a; display:inline-flex; align-items:center; gap:0.2rem;\"><i data-lucide=\"zap\" style=\"width:11px;height:11px;\"></i> ⚡ Extra Class</span>" : "") + "\n                  <span style=\"font-size:0.7rem;color:var(--text-muted);font-weight:600;\">" + escapeHtml(v97) + "</span>\n                </div>\n                <div style=\"display:flex;gap:0.4rem;align-items:center;flex-wrap:nowrap;\">\n                  <button class=\"btn btn-secondary btn-sm\" onclick=\"window.state.trackingHwId='" + v92 + "';window.state.trackingHwClass='" + escapeHtml(v97) + "';window.switchView('hwTracking')\" style=\"font-size:0.65rem;padding:0.2rem 0.45rem;height:auto;min-height:0;white-space:nowrap;\">Track</button>\n                  <button class=\"btn btn-secondary btn-sm\" onclick=\"window.openEditHomework('" + v79 + "','" + v92 + "')\" style=\"font-size:0.65rem;padding:0.2rem 0.45rem;height:auto;min-height:0;\">Edit</button>\n                  <button class=\"delete-btn\" onclick=\"window.deleteHomework('" + v79 + "','" + v92 + "')\"><i data-lucide=\"trash-2\" style=\"width:14px;height:14px\"></i></button>\n                </div>\n              </div>\n              <p class=\"hw-task\">" + escapeHtml(v87.task) + "</p>\n              " + (v87.teacher_name ? "<div style=\"display:flex;align-items:center;gap:0.3rem;margin-top:0.4rem;font-size:0.68rem;color:var(--text-muted);\"><i data-lucide=\"user\" style=\"width:11px;height:11px;flex-shrink:0;\"></i><span>Assigned by <strong>" + escapeHtml(v87.teacher_name) + "</strong></span></div>" : "") + "\n              <div style=\"display:flex;flex-direction:column;gap:0.3rem;margin-top:0.6rem;font-size:0.65rem;color:var(--text-muted);\">\n                " + (v100.length > 0 ? "<div><span style=\"color:#10b981;font-weight:700;\">Done:</span> " + v100.join(", ") + "</div>" : "") + "\n                " + (v101.length > 0 ? "<div><span style=\"color:#ef4444;font-weight:700;\">Missed:</span> " + v101.join(", ") + "</div>" : "") + "\n                " + (v102.length > 0 ? "<div><span style=\"color:#f59e0b;font-weight:700;\">Partial:</span> " + v102.join(", ") + "</div>" : "") + "\n                " + (v103.length > 0 ? "<div><span style=\"color:var(--text-muted);font-weight:700;\">Absent:</span> " + v103.join(", ") + "</div>" : "") + "\n              </div>\n            </div>";
      }).join("") + "\n        </div>";
    }).join("") + "\n    </div>";
  },
  hwTracking: () => {
    const v110 = window.state;
    const v111 = v110.trackingHwId;
    const v112 = v110.trackingHwClass;
    if (!v111) {
      return "<div class=\"view\"><p>Select homework to track.</p></div>";
    }
    let v113 = null;
    Object.values(v110.homework || {}).forEach(v119 => {
      const v120 = v119.find(v121 => v121.id === v111);
      if (v120) {
        v113 = v120;
      }
    });
    if (!v113) {
      return "<div class=\"view\"><p>Homework not found.</p></div>";
    }
    const v114 = v110.students.filter(v122 => v112 === "All" || v122.class === v112);
    const v115 = (v110.hwStatus || {})[v111] || {};
    let v116 = 0;
    let v117 = 0;
    let v118 = 0;
    Object.values(v115).forEach(v123 => {
      if (v123 === "Done") {
        v116++;
      } else if (v123 === "Not Done") {
        v117++;
      } else if (v123 === "Incomplete") {
        v118++;
      }
    });
    return "<div class=\"view\">\n      <div class=\"back-row\" style=\"margin-bottom:1rem;\">\n        <button class=\"btn btn-ghost btn-icon\" onclick=\"window.switchView('homework')\"><i data-lucide=\"arrow-left\"></i></button>\n        <div style=\"flex:1;margin-left:0.5rem\">\n            <h2 style=\"font-size:1.1rem;margin:0\">" + escapeHtml(v113.subject) + "</h2>\n            <p style=\"font-size:0.75rem;color:var(--text-muted);font-weight:600\">" + escapeHtml(v112) + "</p>\n        </div>\n      </div>\n      \n      <div style=\"display:grid;grid-template-columns:repeat(4,1fr);gap:0.4rem;margin-bottom:1rem;\">\n        <div style=\"background:#dcfce7;color:#14532d;padding:0.6rem;border-radius:10px;text-align:center;\">\n          <div style=\"font-weight:800;font-size:1.1rem;\" id=\"track-done-count\">" + v116 + "</div>\n          <div style=\"font-size:0.6rem;font-weight:600;text-transform:uppercase;\">Done</div>\n        </div>\n        <div style=\"background:#fee2e2;color:#7f1d1d;padding:0.6rem;border-radius:10px;text-align:center;\">\n          <div style=\"font-weight:800;font-size:1.1rem;\" id=\"track-missed-count\">" + v117 + "</div>\n          <div style=\"font-size:0.6rem;font-weight:600;text-transform:uppercase;\">Missed</div>\n        </div>\n        <div style=\"background:#ffedd5;color:#7c2d12;padding:0.6rem;border-radius:10px;text-align:center;\">\n          <div style=\"font-weight:800;font-size:1.1rem;\" id=\"track-partial-count\">" + v118 + "</div>\n          <div style=\"font-size:0.6rem;font-weight:600;text-transform:uppercase;\">Partial</div>\n        </div>\n        <div style=\"background:#e0f2fe;color:#0369a1;padding:0.6rem;border-radius:10px;text-align:center;\">\n          <div style=\"font-weight:800;font-size:1.1rem;\" id=\"track-absent-count\">" + Object.values(v115).filter(v124 => v124 === "Absent").length + "</div>\n          <div style=\"font-size:0.6rem;font-weight:600;text-transform:uppercase;\">Absent</div>\n        </div>\n      </div>\n\n      <div class=\"card\" style=\"padding:0;overflow:hidden;\">\n        " + (v114.length === 0 ? "<p style=\"text-align:center;padding:2rem;color:var(--text-muted);\">No students found.</p>" : v114.map(v125 => {
      const v126 = v115[v125.id] || "";
      return "<div class=\"att-row\" data-sid=\"" + v125.id + "\" style=\"padding:0.75rem 1rem;border-bottom:1px solid #f1f5f9;display:flex;align-items:center;justify-content:space-between;\">\n                  <div style=\"flex:1;margin-right:0.5rem\">\n                    <div class=\"att-name\" style=\"font-weight:700;font-size:0.9rem\">" + escapeHtml(v125.name) + "</div>\n                    <div class=\"att-roll\" style=\"font-size:0.7rem;color:var(--text-muted)\">Roll: " + escapeHtml(v125.roll) + "</div>\n                  </div>\n                  <div style=\"display:flex;gap:0.3rem;flex-shrink:0;\">\n                    <button class=\"toggle-btn p-btn " + (v126 === "Done" ? "active" : "") + "\" data-status=\"Done\" onclick=\"window.setHwStatus('" + v111 + "','" + v125.id + "','Done',this)\" style=\"padding:0.4rem 0.6rem;font-weight:800;\">✓</button>\n                    <button class=\"toggle-btn a-btn " + (v126 === "Not Done" ? "active" : "") + "\" data-status=\"Not Done\" onclick=\"window.setHwStatus('" + v111 + "','" + v125.id + "','Not Done',this)\" style=\"padding:0.4rem 0.6rem;font-weight:800;\">✗</button>\n                    <button class=\"toggle-btn l-btn " + (v126 === "Incomplete" ? "active" : "") + "\" data-status=\"Incomplete\" onclick=\"window.setHwStatus('" + v111 + "','" + v125.id + "','Incomplete',this)\" style=\"padding:0.4rem 0.6rem;font-weight:800;\">½</button>\n                    <button class=\"toggle-btn abs-btn " + (v126 === "Absent" ? "active" : "") + "\" data-status=\"Absent\" style=\"padding:0.4rem 0.6rem;font-weight:800;background:" + (v126 === "Absent" ? "#0ea5e9" : "#f1f5f9") + ";color:" + (v126 === "Absent" ? "white" : "#64748b") + "\" onclick=\"window.setHwStatus('" + v111 + "','" + v125.id + "','Absent',this)\">A</button>\n                  </div>\n                </div>";
    }).join("")) + "\n      </div>\n      \n      <button class=\"btn btn-secondary btn-block\" style=\"margin-top:1.5rem;background:#f1f5f9;color:var(--text-main);\" onclick=\"window.exportHwStatus('" + v111 + "','" + escapeHtml(v113.subject) + "','" + escapeHtml(v112) + "')\">\n        <i data-lucide=\"download\" style=\"width:16px;height:16px\"></i> Export to Excel\n      </button>\n    </div>";
  },
  performance: () => {
    const v127 = window.state;
    const v128 = getTeacherAssignments();
    const v129 = v128.isAdmin ? CLASS_OPTIONS : (v128.assignments || []).filter(v134 => (v134.subjects && v134.subjects.length > 0) || v134.isHomeroom === true || v134.isExtraClassTeacher === true).map(v135 => v135.className);
    const isExtraClassTeacher = v128.isAdmin || (v128.assignments && v128.assignments.some(a => a.isExtraClassTeacher || a.isExtraClass === true || (a.extraClasses && a.extraClasses.length > 0) || (a.extraClassSubjects && a.extraClassSubjects.length > 0)));
    const currentMarksMode = window._marksMode || 'terminal';

    const toggleHtml = isExtraClassTeacher ? `
      <div style="display:flex;background:#e2e8f0;padding:4px;border-radius:12px;margin-bottom:1rem;gap:4px;">
        <button class="btn btn-sm" style="flex:1;border-radius:8px;font-weight:700;${currentMarksMode === 'terminal' ? 'background:#fff;color:var(--primary);box-shadow:0 1px 3px rgba(0,0,0,0.1);' : 'background:transparent;color:#64748b;'}" onclick="window._marksMode='terminal';window.switchView('performance')">
          📊 Terminal Examinations
        </button>
        <button class="btn btn-sm" style="flex:1;border-radius:8px;font-weight:700;${currentMarksMode === 'extra_tests' ? 'background:#d97706;color:#fff;box-shadow:0 1px 3px rgba(0,0,0,0.1);' : 'background:transparent;color:#64748b;'}" onclick="window._marksMode='extra_tests';window.switchView('performance')">
          ⚡ Friday / Saturday Tests
        </button>
      </div>
    ` : '';

    if (currentMarksMode === 'extra_tests') {
      // Extra Class Friday & Saturday Tests Marks Entry
      const normClass = c => String(c || '').toLowerCase().replace(/^(class|grade)\s*/i, '').trim();
      const ecClassList = v128.isAdmin ? CLASS_OPTIONS : (v128.assignments || []).map(a => a.className);
      if (!v127.selectedEcMarksClass || !ecClassList.includes(v127.selectedEcMarksClass)) {
        v127.selectedEcMarksClass = ecClassList[0] || "Grade 10";
      }
      const selectedEcClass = v127.selectedEcMarksClass;
      const ecAsgn = (v128.assignments || []).find(a => normClass(a.className) === normClass(selectedEcClass)) || {};
      let ecSubs = ecAsgn.extraClassSubjects || ecAsgn.subjects || ["Mathematics"];
      if (v128.isAdmin) {
        ecSubs = (v127.classSubjects?.[selectedEcClass] || v127.subjects || ["Mathematics", "Science", "English"]);
      }
      if (!v127.selectedEcMarksSubject || !ecSubs.includes(v127.selectedEcMarksSubject)) {
        v127.selectedEcMarksSubject = ecSubs[0] || "Mathematics";
      }
      const selectedEcSub = v127.selectedEcMarksSubject;
      const selectedEcTitle = v127.selectedEcMarksTitle || "First Friday Saturday Test";
      const selectedEcDay = v127.selectedEcMarksDay || "Friday Test";
      const targetNorm = normClass(selectedEcClass);
      const testCohortIds = Array.isArray(ecAsgn.student_ids) && ecAsgn.student_ids.length > 0
        ? new Set(ecAsgn.student_ids.map(String))
        : null;
      let ecStudents = (v127.students || []).filter(s => normClass(s.class) === targetNorm && (!testCohortIds || testCohortIds.has(String(s.id))));
      ecStudents = sortStudentsList(ecStudents);

      // Check if test was scheduled in Admin Portal
      let scheduledTest = null;
      try {
        const allCachedTests = JSON.parse(localStorage.getItem("cache_extra_class_tests") || "[]");
        scheduledTest = allCachedTests.find(t => 
          normClass(t.class) === targetNorm && 
          (t.subject || "").toLowerCase().trim() === (selectedEcSub || "").toLowerCase().trim() && 
          (t.title === selectedEcTitle || t.series_title === selectedEcTitle)
        );
      } catch(e) {}

      // Reference subject Full Marks & Pass Marks from Admin Portal CDC / Subject setup
      let subjectFm = 100;
      if (window.getSubjectFullMarks) {
        const fmObj = window.getSubjectFullMarks(selectedEcSub, selectedEcClass);
        subjectFm = (typeof fmObj === 'object' ? ((fmObj.thFull || 0) + (fmObj.prFull || 0)) : parseFloat(fmObj)) || 100;
      }
      let subjectPm = Math.ceil(subjectFm * 0.35); // 35% terminal examination pass threshold

      const refSource = scheduledTest ? "Admin Scheduled" : "Admin Subject Standard";
      const defaultFm = scheduledTest ? (parseFloat(scheduledTest.full_marks) || subjectFm) : subjectFm;
      const defaultPm = scheduledTest ? (parseFloat(scheduledTest.pass_marks) || subjectPm) : subjectPm;

      const fullMarks = (v127.selectedEcMarksFm != null) ? v127.selectedEcMarksFm : defaultFm;
      const passMarks = (v127.selectedEcMarksPm != null) ? v127.selectedEcMarksPm : defaultPm;

      // Load cached marks if available
      let cachedMap = {};
      try {
        const cachedResults = JSON.parse(localStorage.getItem("cache_extra_class_test_results") || "[]");
        cachedResults.forEach(r => {
          if (r.test_title === selectedEcTitle && r.subject === selectedEcSub) {
            cachedMap[String(r.student_id)] = r;
          }
        });
      } catch(e) {}

      const testSeriesOptions = [
        "First Friday Saturday Test",
        "Second Friday Saturday Test",
        "Third Friday Saturday Test",
        "Fourth Friday Saturday Test",
        "Fifth Friday Saturday Test"
      ];

      return `
        <div class="view" style="padding-bottom:2.5rem;">
          ${toggleHtml}

          <!-- Header -->
          <div class="section-header" style="margin-bottom:0.75rem;">
            <div>
              <h2 style="color:var(--text-main); font-weight:800; font-size:1.25rem; margin:0;">
                ⚡ Friday & Saturday Tests
              </h2>
              <p style="color:var(--text-muted); font-size:0.8rem; margin:2px 0 0 0;">
                Heading: <strong>${escapeHtml(selectedEcTitle)}</strong> • Full Marks: <span id="ec-header-info-fm">${fullMarks}</span> | Pass Marks: <span id="ec-header-info-pm">${passMarks}</span> (Ref: ${refSource})
              </p>
            </div>
            <span class="badge" style="background:#fef3c7; color:#92400e; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:20px;">
              ⚡ Extra Class
            </span>
          </div>

          <!-- Configuration Controls -->
          <div class="card" style="padding:1rem; border-radius:14px; margin-bottom:1rem; border:1px solid #e2e8f0; background:#fff;">
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:0.5rem; margin-bottom:0.75rem;">
              <div>
                <label class="form-label" style="font-size:0.7rem; text-transform:uppercase; font-weight:700; color:#64748b;">Class</label>
                <select id="ec-test-class" class="form-input" style="padding:0.45rem 0.6rem; font-size:0.82rem; font-weight:700;" onchange="window.state.selectedEcMarksClass=this.value; window.state.selectedEcMarksFm=null; window.state.selectedEcMarksPm=null; window.switchView('performance');">
                  ${ecClassList.map(c => `<option value="${escapeHtml(c)}" ${c === selectedEcClass ? 'selected' : ''}>${escapeHtml(c)}</option>`).join("")}
                </select>
              </div>

              <div>
                <label class="form-label" style="font-size:0.7rem; text-transform:uppercase; font-weight:700; color:#64748b;">Extra Subject</label>
                <select id="ec-test-subject" class="form-input" style="padding:0.45rem 0.6rem; font-size:0.82rem; font-weight:700;" onchange="window.state.selectedEcMarksSubject=this.value; window.state.selectedEcMarksFm=null; window.state.selectedEcMarksPm=null; window.switchView('performance');">
                  ${ecSubs.map(s => `<option value="${escapeHtml(s)}" ${s === selectedEcSub ? 'selected' : ''}>${escapeHtml(s)}</option>`).join("")}
                </select>
              </div>

              <div>
                <label class="form-label" style="font-size:0.7rem; text-transform:uppercase; font-weight:700; color:#64748b;">Test Series Heading</label>
                <select id="ec-test-title" class="form-input" style="padding:0.45rem 0.6rem; font-size:0.82rem; font-weight:700; color:var(--primary);" onchange="window.state.selectedEcMarksTitle=this.value; window.state.selectedEcMarksFm=null; window.state.selectedEcMarksPm=null; window.switchView('performance');">
                  ${testSeriesOptions.map(t => `<option value="${escapeHtml(t)}" ${t === selectedEcTitle ? 'selected' : ''}>${escapeHtml(t)}</option>`).join("")}
                </select>
              </div>

              <div>
                <label class="form-label" style="font-size:0.7rem; text-transform:uppercase; font-weight:700; color:#64748b;">Day</label>
                <select id="ec-test-day" class="form-input" style="padding:0.45rem 0.6rem; font-size:0.82rem;">
                  <option value="Friday Test" ${selectedEcDay === 'Friday Test' ? 'selected' : ''}>Friday Test</option>
                  <option value="Saturday Test" ${selectedEcDay === 'Saturday Test' ? 'selected' : ''}>Saturday Test</option>
                </select>
              </div>
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; font-size:0.78rem; color:#64748b; padding-top:0.6rem; border-top:1px dashed #e2e8f0;">
              <div style="display:flex; align-items:center; gap:0.75rem; flex-wrap:wrap;">
                <div style="display:flex; align-items:center; gap:0.35rem;">
                  <label style="font-weight:700; color:var(--text-main); font-size:0.75rem;">Full Marks (FM):</label>
                  <input type="number" id="ec-test-full-marks" class="form-input" style="width:70px; text-align:center; font-weight:800; font-size:0.85rem; padding:0.25rem 0.4rem;" min="5" max="100" value="${fullMarks}" oninput="window.onEcTestFmChange(this.value)">
                </div>
                <div style="display:flex; align-items:center; gap:0.35rem;">
                  <label style="font-weight:700; color:var(--text-main); font-size:0.75rem;">Pass Marks (PM):</label>
                  <input type="number" id="ec-test-pass-marks" class="form-input" style="width:65px; text-align:center; font-weight:800; font-size:0.85rem; padding:0.25rem 0.4rem;" min="1" max="100" value="${passMarks}" onchange="window.state.selectedEcMarksPm=parseFloat(this.value)||35">
                </div>
                <span class="badge" style="background:#e0f2fe; color:#0369a1; font-size:0.68rem; font-weight:700; padding:3px 8px; border-radius:6px;">
                  📋 Ref: ${refSource}
                </span>
              </div>
              <div>Students Enrolled: <strong style="color:var(--primary); font-size:0.85rem;">${ecStudents.length}</strong></div>
            </div>
          </div>

          <!-- Student Marks Roster -->
          ${ecStudents.length === 0 ? `
            <div class="empty-state" style="padding:2.5rem 1rem; text-align:center;">
              <p>No students enrolled in ${escapeHtml(selectedEcClass)}.</p>
            </div>
          ` : `
            <div class="card" style="padding:0; border-radius:14px; overflow:hidden; border:1px solid #e2e8f0; background:#fff; margin-bottom:1rem;">
              <div style="padding:0.75rem 1rem; background:#f8fafc; border-bottom:1px solid #edf2f7; display:flex; justify-content:space-between; align-items:center; font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#64748b;">
                <span>Student Details</span>
                <span style="display:flex; gap:2rem;">
                  <span>Marks (FM: <span id="ec-header-fm">${fullMarks}</span>)</span>
                  <span>Live Grade</span>
                </span>
              </div>

              ${ecStudents.map((st, sIdx) => {
                const ex = cachedMap[String(st.id)] || {};
                const marksVal = ex.marks_obtained != null ? ex.marks_obtained : "";
                const isAbs = !!ex.is_absent;
                const remarks = ex.remarks || "";

                let pctStr = "—";
                let badgeStyle = "background:#f1f5f9; color:#64748b;";
                if (isAbs) {
                  pctStr = "ABS (NG)";
                  badgeStyle = "background:#fee2e2; color:#b91c1c;";
                } else if (marksVal !== "" && !isNaN(Number(marksVal))) {
                  const pct = Math.round((Number(marksVal) / fullMarks) * 100);
                  let grade = "NG";
                  let gp = "0.0";
                  if (pct >= 90) { grade = "A+"; gp = "4.0"; badgeStyle = "background:#dcfce7; color:#15803d;"; }
                  else if (pct >= 80) { grade = "A"; gp = "3.6"; badgeStyle = "background:#dcfce7; color:#15803d;"; }
                  else if (pct >= 70) { grade = "B+"; gp = "3.2"; badgeStyle = "background:#e0e7ff; color:#4338ca;"; }
                  else if (pct >= 60) { grade = "B"; gp = "2.8"; badgeStyle = "background:#e0e7ff; color:#4338ca;"; }
                  else if (pct >= 50) { grade = "C+"; gp = "2.4"; badgeStyle = "background:#fef3c7; color:#b45309;"; }
                  else if (pct >= 40) { grade = "C"; gp = "2.0"; badgeStyle = "background:#fef3c7; color:#b45309;"; }
                  else if (pct >= 35) { grade = "D"; gp = "1.6"; badgeStyle = "background:#ffedd5; color:#c2410c;"; }
                  else { grade = "NG"; gp = "0.0"; badgeStyle = "background:#fee2e2; color:#b91c1c;"; }
                  pctStr = `${pct}% (${grade}, ${gp})`;
                }

                return `
                  <div class="ec-test-row" data-sid="${st.id}" style="padding:0.85rem 1rem; border-bottom:1px solid #f1f5f9; display:flex; flex-wrap:wrap; gap:0.75rem; align-items:center; justify-content:space-between;">
                    <div style="display:flex; align-items:center; gap:0.75rem; min-width:180px;">
                      <div class="avatar" style="width:36px; height:36px; font-size:0.85rem; font-weight:800; background:#fef3c7; color:#b45309;">
                        ${st.photo ? `<img src="${st.photo}" loading="lazy">` : escapeHtml((st.name || "?").charAt(0))}
                      </div>
                      <div>
                        <div style="font-weight:700; font-size:0.88rem; color:var(--text-main);">${escapeHtml(st.name)}</div>
                        <div style="font-size:0.7rem; color:#64748b;">Roll: ${escapeHtml(st.roll || "—")} • ${escapeHtml(st.class)}</div>
                      </div>
                    </div>

                    <!-- Marks Input & Absent Checkbox -->
                    <div style="display:flex; align-items:center; gap:0.6rem;">
                      <div style="display:flex; align-items:center; gap:0.3rem;">
                        <input type="number" id="ec-test-marks-${st.id}" class="form-input" style="width:75px; text-align:center; font-weight:800; font-size:0.95rem; padding:0.35rem 0.4rem;" min="0" max="${fullMarks}" step="0.5" placeholder="0" value="${escapeHtml(marksVal)}" ${isAbs ? 'disabled' : ''} oninput="window.calcEcTestGrade('${st.id}')">
                        <span id="ec-suffix-fm-${st.id}" style="font-size:0.75rem; color:#64748b; font-weight:700;">/ ${fullMarks}</span>
                      </div>

                      <label style="display:flex; align-items:center; gap:0.3rem; font-size:0.75rem; font-weight:700; color:#ef4444; cursor:pointer;">
                        <input type="checkbox" id="ec-test-absent-${st.id}" ${isAbs ? 'checked' : ''} onchange="window.toggleEcTestAbsent('${st.id}')">
                        Abs
                      </label>
                    </div>

                    <!-- Live Grade Badge -->
                    <div id="ec-test-badge-${st.id}" style="min-width:115px; text-align:center;">
                      <span class="badge" style="${badgeStyle} font-weight:800; font-size:0.75rem; padding:3px 8px;">
                        ${pctStr}
                      </span>
                    </div>

                    <!-- Remarks Input -->
                    <div style="flex:1; min-width:140px;">
                      <input type="text" id="ec-test-remarks-${st.id}" class="form-input" style="padding:0.35rem 0.5rem; font-size:0.75rem;" placeholder="Evaluation Feedback / Remarks" value="${escapeHtml(remarks)}">
                    </div>
                  </div>
                `;
              }).join("")}
            </div>

            <!-- Save & Publish Button -->
            <button class="btn btn-primary btn-block" style="background:#d97706; border-color:#b45309; padding:0.85rem; font-weight:800; font-size:0.95rem; box-shadow:0 4px 12px rgba(217,119,6,0.25);" onclick="window.saveExtraClassFridaySaturdayMarks()">
              <i data-lucide="award" style="width:16px; height:16px; margin-right:4px;"></i> 💾 Save & Publish Test Results
            </button>
          `}
        </div>
      `;
    }

    if (!v128.isAdmin && v129.length === 0) {
      return "<div class=\"view\" style=\"text-align:center;padding:3rem 1rem\">\n            " + toggleHtml + "\n            <h3>No Subjects Assigned</h3>\n            <p>You have not been assigned to teach any subjects. Contact Admin to assign your classes and subjects.</p>\n            <button class=\"btn btn-primary btn-block\" style=\"margin-top:2rem\" onclick=\"window.switchView('dashboard')\">Back to Dashboard</button>\n        </div>";
    }
    if (!v129.includes(v127.selectedMarksClass)) {
      v127.selectedMarksClass = v129[0] || "Grade 1";
    }
    const assignmentForClass = (v128.assignments || []).find(v136 => v136.className === v127.selectedMarksClass);
    let v130_subjects = [];
    if (v128.isAdmin) {
        const classSubs = window.state?.classSubjects?.[v127.selectedMarksClass] || [];
        const globalSubs = window.state?.subjects || [];
        v130_subjects = [...new Set([...classSubs, ...globalSubs])].filter(s => s && s.trim() !== "");
    } else {
        // Always show only the subjects assigned by admin — homeroom or not,
        // every teacher must have subjects explicitly assigned.
        const clsNormNum = (v127.selectedMarksClass.match(/\d+/)?.[0]) || '';
        const matchingAssignments = v128.assignments.filter(a => {
            if (!a.className) return false;
            if (a.className === v127.selectedMarksClass) return true;
            const aNormNum = a.className.match(/\d+/)?.[0] || '';
            return clsNormNum && aNormNum && clsNormNum === aNormNum;
        });
        v130_subjects = [...new Set(matchingAssignments.flatMap(a => a.subjects || []))].filter(s => s && s.trim() !== "");
    }
    if (window.expandPrePrimarySubjects) {
        v130_subjects = window.expandPrePrimarySubjects(v130_subjects, v127.selectedMarksClass);
    }
    let v131 = v130_subjects;
    if (window.filterSubjectsByClass) {
        v131 = window.filterSubjectsByClass(v131, v127.selectedMarksClass);
    }
    if (window.normalizeSubjectName) {
        v131 = [...new Set(v131.map(s => window.normalizeSubjectName(s)))];
    }
    if (window.sortSubjectsByStandardOrder) {
        v131 = window.sortSubjectsByStandardOrder(v131);
    }
    const v132 = v128.isAdmin ? CLASS_OPTIONS : v129;
    let v133 = sortStudentsList((v127.students || []).filter(v137 => v137.class === v127.selectedMarksClass));
    return "<div class=\"view\">\n      " + toggleHtml + "\n      <div class=\"section-header\">\n        <div><h2>Marks Entry</h2><p>Term assessment — " + (v127.selectedTerm && v127.selectedTerm.toLowerCase().includes("mid") ? "Mid-Term (out of 50)" : "Theory marks (CDC Full Marks)") + "</p></div>\n        <div style=\"display:flex;gap:0.5rem\">\n          <button class=\"btn btn-ghost btn-sm\" onclick=\"document.getElementById('import-marks').click()\"><i data-lucide=\"upload\" style=\"width:14px;height:14px\"></i> Import</button>\n          <input type=\"file\" id=\"import-marks\" style=\"display:none\" accept=\".xlsx,.xls\" onchange=\"window.importMarksExcel(event)\">\n          <button class=\"btn btn-ghost btn-sm\" onclick=\"window.exportData()\"><i data-lucide=\"download\" style=\"width:14px;height:14px\"></i> Export</button>\n        </div>\n      </div>\n      <div style=\"display:flex;gap:0.5rem;margin-bottom: 1rem;\">\n          <select class=\"form-input\" style=\"flex:1; padding: 0.65rem 0.9rem;\" onchange=\"window.changeMarksClass(this.value)\">\n            " + v132.map(v138 => "<option value=\"" + v138 + "\" " + (v138 === v127.selectedMarksClass ? "selected" : "") + ">" + v138 + "</option>").join("") + "\n          </select>\n          <select class=\"form-input\" style=\"flex:1; padding: 0.65rem 0.9rem;\" onchange=\"window.changeTerm(this.value)\">\n            " + window.TERMS.map(v139 => "<option value=\"" + v139 + "\" " + (v139 === v127.selectedTerm ? "selected" : "") + ">" + v139 + "</option>").join("") + "\n          </select>\n      </div>\n      " + (v133.length === 0 ? "<div class=\"empty-state\"><p>No students found for this class.</p></div>" : "") + "\n      " + v133.map(v140 => {
      const v141 = (v127.marks && v127.marks[v127.selectedTerm]) ? (v127.marks[v127.selectedTerm][v140.id] || v127.marks[v127.selectedTerm][String(v140.id)] || v127.marks[v127.selectedTerm][Number(v140.id)]) || {} : {};
      
      const normalizedMarks = {};
      if (window.normalizeSubjectName) {
         Object.entries(v141).forEach(([k, v]) => {
             normalizedMarks[window.normalizeSubjectName(k)] = v;
         });
      } else {
         Object.assign(normalizedMarks, v141);
      }
      
      const v143 = v127.selectedTerm && v127.selectedTerm.toLowerCase().includes("mid");
      let totalPctSum = 0;
      let enteredCount = 0;
      v131.forEach(sub => {
        const normKey = window.normalizeSubjectName ? window.normalizeSubjectName(sub) : sub;
        const cloudKey = window.getCloudSubjectName ? window.getCloudSubjectName(sub) : sub;
        let valRaw = normalizedMarks[normKey];
        if (valRaw === undefined || valRaw === "") valRaw = v141[sub];
        if (valRaw === undefined || valRaw === "") valRaw = v141[normKey];
        if (valRaw === undefined || valRaw === "") valRaw = v141[cloudKey];
        if (valRaw !== undefined && valRaw !== "") {
          const val = parseFloat(valRaw) || 0;
          const fmObj = window.getSubjectFullMarks ? (v143 ? window.getMidTermSubjectFullMarks(sub, v127.selectedMarksClass) : window.getSubjectFullMarks(sub, v127.selectedMarksClass)) : { thFull: v143 ? 50 : 100, prFull: 0 };
          const fm = (typeof fmObj === 'object' ? (fmObj.thFull || fmObj.prFull || 0) : parseFloat(fmObj)) || (v143 ? 50 : 100);
          totalPctSum += (val / (fm || 100)) * 100;
          enteredCount++;
        }
      });
      const v144 = enteredCount > 0 ? Math.round(totalPctSum / enteredCount) : 0;
      
      return "<div class=\"card\" style=\"margin-bottom:1rem\">\n            <div style=\"display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem\">\n              <div style=\"display:flex;align-items:center;gap:0.6rem\">\n                <div class=\"avatar\" style=\"width:36px;height:36px;font-size:0.9rem\">" + (v140.photo ? "<img src=\"" + v140.photo + "\" loading=\"lazy\" decoding=\"async\">" : "" + escapeHtml(v140.name.charAt(0))) + "</div>\n                <div><h3 style=\"font-size:0.9rem\">" + escapeHtml(v140.name) + "</h3><p style=\"font-size:0.72rem\">Roll: " + escapeHtml(v140.roll) + "</p></div>\n              </div>\n              <div style=\"text-align:right\"><div style=\"font-weight:800;color:var(--primary)\">" + v144 + "%</div><div style=\"font-size:0.7rem;color:var(--text-muted)\">Avg</div></div>\n            </div>\n            <div style=\"padding-bottom:0.25rem;\">\n                <div style=\"display:flex; gap:0.5rem; flex-wrap:wrap;\">\n                  " + v131.map((v147, v148) => {
        const v149 = window.SUBJECT_COLORS[v148 % window.SUBJECT_COLORS.length] || "#4f46e5";
        const normSubject = window.normalizeSubjectName ? window.normalizeSubjectName(v147) : v147;
        const cloudSubject = window.getCloudSubjectName ? window.getCloudSubjectName(v147) : v147;
        let v150 = normalizedMarks[normSubject];
        if (v150 === undefined || v150 === "") v150 = v141[v147];
        if (v150 === undefined || v150 === "") v150 = v141[normSubject];
        if (v150 === undefined || v150 === "") v150 = v141[cloudSubject];
        if (v150 === undefined || v150 === "") {
          const matchKey = Object.keys(v141).find(k => {
            if (String(k).toUpperCase().startsWith("FINAL_GPA_") || String(k).toUpperCase().startsWith("META_")) return false;
            const kNorm = (window.normalizeSubjectName ? window.normalizeSubjectName(k) : k).toLowerCase().trim();
            const tgtNorm = normSubject.toLowerCase().trim();
            if (kNorm.includes("oral") !== tgtNorm.includes("oral")) return false;
            if (kNorm.includes("opt") !== tgtNorm.includes("opt")) return false;
            if (window.isCDCSubjectMatch && window.isCDCSubjectMatch(k, v147)) return true;
            return kNorm === tgtNorm || kNorm.includes(tgtNorm) || tgtNorm.includes(kNorm);
          });
          if (matchKey && v141[matchKey] !== undefined) v150 = v141[matchKey];
        }
        if (v150 === undefined || v150 === null) v150 = "";
        const subFmObj = window.getSubjectFullMarks ? (v143 ? window.getMidTermSubjectFullMarks(v147, v127.selectedMarksClass) : window.getSubjectFullMarks(v147, v127.selectedMarksClass)) : { thFull: v143 ? 50 : 100, prFull: 0 };
        const subFullMarks = (typeof subFmObj === 'object' ? (subFmObj.thFull || subFmObj.prFull || 0) : parseFloat(subFmObj)) || (v143 ? 50 : 100);
        const subLower = String(v147).toLowerCase();
        const shortLabel = (subLower.includes("oral")
          ? String(v147).replace(/english/i, "ENG").replace(/mathematics|maths|math/i, "MATH").replace(/nepali/i, "NEP").toUpperCase()
          : v147.substring(0, 5).toUpperCase()) + " /" + subFullMarks;
        return "<div style=\"text-align:center; width:75px\">\n                      <div style=\"font-size:0.65rem;color:" + v149 + ";font-weight:700;margin-bottom:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;\" title=\"" + escapeHtml(v147) + "\">" + escapeHtml(shortLabel) + "</div>\n                      <input class=\"marks-input\" type=\"number\" min=\"0\" max=\"" + subFullMarks + "\" value=\"" + v150 + "\" placeholder=\"—\" onchange=\"window.updateMarks('" + v140.id + "','" + v147 + "',this.value)\" style=\"border-color:" + v149 + "33; width:100%; font-size:0.9rem; text-align:center; padding:0.4rem 0;\">\n                    </div>";
      }).join("") + "\n                </div>\n            </div>\n          </div>";
    }).join("") + "\n    </div>";
  },
  messages: () => {
    const v151 = window.state;
    const v152 = v151.activeMessageTab || "inbox";
    const v153 = v151.messages || [];
    const v154 = v153.filter(v157 => v157.sender_id !== window.currentUser?.id);
    const v155 = v153.filter(v158 => v158.sender_id === window.currentUser?.id);
    const v156 = v152 === "inbox" ? v154 : v155;
    return "<div class=\"view\">\n        <div class=\"section-header\" style=\"margin-bottom:0.75rem;\">\n            <div>\n                <h2>Message Centre</h2>\n                <p>" + (v152 === "inbox" ? v154.length + " received notices" : v155.length + " sent messages") + "</p>\n            </div>\n            <button class=\"btn btn-primary btn-icon\" onclick=\"window.openComposeMessageModal()\" title=\"Compose Message\"><i data-lucide=\"plus\"></i></button>\n        </div>\n        \n        <!-- Tab Switcher -->\n        <div class=\"message-tabs\" style=\"display:flex; background:#f1f5f9; padding:0.25rem; border-radius:12px; margin-bottom:1.25rem; border:1px solid #e2e8f0;\">\n            <button onclick=\"window.switchMessageTab('inbox')\" style=\"flex:1; border:none; padding:0.6rem; font-size:0.85rem; font-weight:700; border-radius:9px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:0.4rem; transition:all 0.2s; " + (v152 === "inbox" ? "background:white; color:var(--primary); box-shadow:0 2px 4px rgba(0,0,0,0.05);" : "background:transparent; color:var(--text-muted);") + "\">\n                <i data-lucide=\"inbox\" style=\"width:16px; height:16px;\"></i>\n                <span>Admin Notices</span>\n                " + (v154.length > 0 ? "<span style=\"background:var(--primary); color:white; font-size:0.65rem; padding:0.1rem 0.4rem; border-radius:10px; font-weight:800;\">" + v154.length + "</span>" : "") + "\n            </button>\n            <button onclick=\"window.switchMessageTab('sent')\" style=\"flex:1; border:none; padding:0.6rem; font-size:0.85rem; font-weight:700; border-radius:9px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:0.4rem; transition:all 0.2s; " + (v152 === "sent" ? "background:white; color:var(--primary); box-shadow:0 2px 4px rgba(0,0,0,0.05);" : "background:transparent; color:var(--text-muted);") + "\">\n                <i data-lucide=\"send\" style=\"width:16px; height:16px;\"></i>\n                <span>Sent Messages</span>\n                " + (v155.length > 0 ? "<span style=\"background:#cbd5e1; color:#475569; font-size:0.65rem; padding:0.1rem 0.4rem; border-radius:10px; font-weight:800;\">" + v155.length + "</span>" : "") + "\n            </button>\n        </div>\n        \n        " + (v156.length === 0 ? "\n            <div class=\"empty-state\" style=\"margin-top:2rem\">\n                <div style=\"background:#f1f5f9;width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 1rem\">\n                    <i data-lucide=\"" + (v152 === "inbox" ? "megaphone" : "mail") + "\" style=\"color:#94a3b8\"></i>\n                </div>\n                <p>" + (v152 === "inbox" ? "No notices from administration yet." : "No messages sent yet. Tap + to start.") + "</p>\n            </div>\n        " : "\n            <div style=\"display:flex;flex-direction:column;gap:1rem\">\n                " + v156.map(v159 => {
      const v160 = new Date(v159.created_at);
      const v161 = v160.toLocaleTimeString("en-NP", {
        hour: "2-digit",
        minute: "2-digit"
      });
      const v162 = window.formatDateLabel(v159.created_at ? v159.created_at.split("T")[0] : "") + " " + v161;
      const v163 = v159.sender_id === window.currentUser?.id;
      const v164 = v159.target_type === "class" ? "👥" : v159.target_type === "school" ? "🏫" : "👤";
      let v165 = "Unknown";
      if (v159.target_type === "school") {
        v165 = "Whole School";
      } else if (v159.target_type === "class") {
        v165 = v159.target_value || v159.recipient_id || "Class";
      } else {
        v165 = (window.state.students || []).find(v167 => v167.id === (v159.target_value || v159.recipient_id))?.name || v159.recipient_id || "Student";
      }
      const v166 = v159.sender_name || (v163 ? "You" : "System");
      return "\n                        <div class=\"card\" onclick=\"window.viewMessageDetail('" + v159.id + "')\" style=\"padding:1rem; border-left: 4px solid " + (v163 ? "var(--primary)" : "var(--accent)") + "; cursor:pointer; position:relative; transition:all 0.15s ease;\" onmouseover=\"this.style.transform='translateY(-2px)'; this.style.boxShadow='var(--shadow-md)';\" onmouseout=\"this.style.transform='none'; this.style.boxShadow='var(--shadow-sm)';\">\n                            <div style=\"display:flex;justify-content:space-between;margin-bottom:0.5rem\">\n                                <div style=\"display:flex; flex-direction:column; gap:0.2rem\">\n                                    <span style=\"font-size:0.7rem;font-weight:700;color:var(--text-muted);text-transform:uppercase\">From: " + escapeHtml(v166) + "</span>\n                                    <span style=\"font-size:0.7rem;font-weight:700;color:var(--primary);text-transform:uppercase\">" + v164 + " To: " + escapeHtml(v165) + "</span>\n                                </div>\n                                <span style=\"font-size:0.7rem;color:var(--text-muted)\">" + v162 + "</span>\n                            </div>\n                            <h3 style=\"font-size:0.95rem;margin-bottom:0.4rem;display:flex;align-items:center;gap:0.35rem; color:var(--text-main); font-weight:800;\">\n                                " + (!v163 ? "<span style=\"font-size:0.65rem; background:var(--accent-light); color:var(--accent); font-weight:800; padding:0.1rem 0.4rem; border-radius:4px; text-transform:uppercase; letter-spacing:0.02em;\">Admin Notice</span>" : "") + "\n                                " + escapeHtml(v159.subject) + "\n                            </h3>\n                            <p style=\"font-size:0.85rem;color:var(--text-main);white-space:pre-wrap;word-break:break-word;line-height:1.5;max-height:4.5em;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;text-overflow:ellipsis;\">" + escapeHtml(v159.body) + "</p>\n                            <div style=\"text-align:right; margin-top:0.65rem; font-size:0.72rem; color:var(--primary); font-weight:700; display:flex; align-items:center; justify-content:flex-end; gap:0.25rem;\">\n                                <span>Read Full Message</span>\n                                <i data-lucide=\"arrow-right\" style=\"width:12px; height:12px;\"></i>\n                            </div>\n                        </div>\n                    ";
    }).join("") + "\n            </div>\n        ") + "\n    </div>";
  },
  routine: () => {
    const v168 = window.state;
    const v169 = getTeacherAssignments();
    const v170 = v169.isAdmin ? CLASS_OPTIONS : v169.assignments.map(v173 => v173.className);
    if (v170.length === 0) {
      return `
        <div class="view" style="text-align:center;padding:3rem 1rem">
          <h3>No Classes Assigned</h3>
          <p>You do not have any classes assigned to view routines. Please contact school administration.</p>
          <button class="btn btn-primary btn-block" style="margin-top:2rem" onclick="window.switchView('dashboard')">Back to Dashboard</button>
        </div>
      `;
    }
    const v171 = v168.selectedRoutineClass || v170[0];
    v168.selectedRoutineClass = v171;
    const currentClassObj = v169.assignments ? v169.assignments.find(a => a.className === v171) : null;
    const canEdit = v169.isAdmin || (currentClassObj && currentClassObj.isHomeroom);
    return `
      <div class="view">
        <div class="section-header">
          <div>
            <h2>Schedules & Routines</h2>
            <p>Class, Extra Class & Exam Routines</p>
          </div>
          ${canEdit ? `<button class="btn btn-primary btn-icon" onclick="window.openAddRoutineModal('${v171}', true)"><i data-lucide="plus"></i></button>` : ""}
        </div>
        <div style="margin-bottom:1rem">
          <select class="form-input" style="width:100%" onchange="window.state.selectedRoutineClass=this.value; window.switchView('routine')">
            ${v170.map(v174 => `<option value="${v174}" ${v174 === v171 ? "selected" : ""}>${v174}</option>`).join("")}
          </select>
        </div>
        <div id="routine-content" style="margin-top:1rem">
          <p style="text-align:center;padding:2rem;color:var(--text-muted)">Loading routine...</p>
        </div>
      </div>
    `;
  },
  leave: () => {
    const v175 = window.state;
    const v176 = getTeacherAssignments();
    const v177 = v176.isAdmin ? CLASS_OPTIONS : v176.assignments.filter(v178 => v178.isHomeroom).map(v179 => v179.className);
    if (v177.length === 0) {
      return "<div class=\"view\" style=\"text-align:center;padding:3rem 1rem\">\n            <h3>Homeroom Only</h3>\n            <p>Leave application management is only available to Homeroom Teachers.</p>\n            <button class=\"btn btn-primary btn-block\" style=\"margin-top:2rem\" onclick=\"window.switchView('dashboard')\">Back to Dashboard</button>\n        </div>";
    }
    return "<div class=\"view\">\n      <div class=\"back-row\" onclick=\"window.history.length > 1 ? window.history.back() : window.switchView('dashboard')\" style=\"margin-bottom:1rem; cursor:pointer;\">\n        <i data-lucide=\"arrow-left\" style=\"width:20px;height:20px;color:var(--text-muted)\"></i>\n        <h2 style=\"font-size:1.1rem;margin:0;margin-left:0.5rem\">Leave Applications</h2>\n      </div>\n      <div id=\"leave-apps-list\" style=\"margin-top:1rem\">\n        <p style=\"text-align:center;padding:2rem;color:var(--text-muted)\">Loading applications...</p>\n      </div>\n    </div>";
  },
  practicalmarks: () => {
    const v180 = window.state;
    const v181 = getTeacherAssignments();
    const excludedClasses = ["PG", "Nursery", "LKG", "UKG", "Grade 1", "Class 1"];
    const baseClasses = v181.isAdmin ? CLASS_OPTIONS : v181.assignments.filter(v192 => v192.subjects && v192.subjects.length > 0).map(v193 => v193.className);
    const v182 = baseClasses.filter(c => !excludedClasses.includes(c));
    if (!v181.isAdmin && v182.length === 0) {
      return "<div class=\"view\" style=\"text-align:center;padding:3rem 1rem\">\n        <h3>No Subjects Assigned</h3>\n        <p>You have not been assigned to teach any subjects. Contact Admin to assign your classes and subjects.</p>\n        <button class=\"btn btn-primary btn-block\" style=\"margin-top:2rem\" onclick=\"window.switchView('dashboard')\">Back to Dashboard</button>\n      </div>";
    }
    if (!v182.includes(v180.selectedPracticalClass)) {
      v180.selectedPracticalClass = v182[0] || "Grade 2";
    }
    let v184 = [];
    if (v181.isAdmin) {
      const clsSubs = v180.classSubjects?.[v180.selectedPracticalClass] || [];
      v184 = [...new Set([...clsSubs, ...(v180.subjects || [])])];
    } else {
      const prClsNum = (String(v180.selectedPracticalClass || "").match(/\d+/)?.[0]) || "";
      const prMatches = (v181.assignments || []).filter(v194 => {
        if (!v194.className) return false;
        if (v194.className === v180.selectedPracticalClass) return true;
        const aNum = v194.className.match(/\d+/)?.[0] || "";
        return prClsNum && aNum && prClsNum === aNum;
      });
      v184 = [...new Set(prMatches.flatMap(a => a.subjects || []))].filter(s => s && String(s).trim() !== "");
    }
    if (window.normalizeSubjectName) {
      v184 = [...new Set(v184.map(s => window.normalizeSubjectName(s, v180.selectedPracticalClass)))];
    }
    const v185 = window.getClassLevel ? window.getClassLevel(v180.selectedPracticalClass || "") : "Basic";
    const v186 = v185 === "Basic" ? 50 : 25;
    const v187 = v184.filter(v195 => {
      const v196 = v195.toLowerCase().trim();
      const v197 = ["grammar", "moral", "g.k.", "byakaran", "drawing", "workbook", "conversation", "handwriting", "dictation", "rhymes"];
      if (v197.some(v198 => v196 === v198 || v196.includes(v198))) {
        return false;
      }
      if (v196 === "gk" || v196 === "general knowledge") {
        return false;
      }
      const cleanPrClsNum = String(v180.selectedPracticalClass || "").trim().replace(/^(?:grade|class)\s*/i, "").trim();
      const isSecondaryComp = ['9', '10', '11', '12'].includes(cleanPrClsNum);
      if (!isSecondaryComp && (v196 === "computer science" || v196 === "computer")) {
        return false;
      }
      // Math in Grade 1, 2, 3 has no practical (anchored match so Grade 10 is NOT matched as Grade 1)
      const cleanPrCls = String(v180.selectedPracticalClass || "").trim().replace(/^(?:grade|class)\s*/i, "").trim();
      const isGr123 = ['1', '2', '3'].includes(cleanPrCls);
      if (isGr123 && (v196 === "math" || v196 === "mathematics" || v196 === "maths" || v196.includes("math"))) {
        return false;
      }
      if (v185 === "Basic" || v185 === "Primary") {
        if (v185 === "Primary" && (v196.includes("optional math") || v196.includes("opt math") || v196 === "opt. math")) {
          return false;
        }
        return true;
      } else {
        if (v196.includes("local subject") || v196.includes("local curriculum") || v196 === "lc") {
          return false;
        }
        if (v196.includes("health physical") || v196.includes("health & physical") || v196 === "hpe") {
          return false;
        }
        return true;
      }
    });
    const v188 = v182;
    let v189 = sortStudentsList((v180.students || []).filter(v199 => v199.class === v180.selectedPracticalClass));
    const v190 = v180.practicalMarks || {};
    const v191 = v180.selectedPracticalTerm || "First Term";
    return "<div class=\"view\">\n      <div class=\"section-header\">\n        <div><h2>Practical Marks</h2><p>CDC internal assessment — out of " + v186 + " per subject</p></div>\n      </div>\n      <div style=\"display:flex;gap:0.5rem;margin-bottom:1rem;\">\n        <select class=\"form-input\" style=\"flex:1;padding:0.65rem 0.9rem;\" onchange=\"window.changePracticalClass(this.value)\">\n          " + v188.map(v200 => "<option value=\"" + v200 + "\" " + (v200 === v180.selectedPracticalClass ? "selected" : "") + ">" + v200 + "</option>").join("") + "\n        </select>\n        <select class=\"form-input\" style=\"flex:1;padding:0.65rem 0.9rem;\" onchange=\"window.changePracticalTerm(this.value)\">\n          " + window.TERMS.filter(v201 => !v201.toLowerCase().includes("mid")).map(v202 => "<option value=\"" + v202 + "\" " + (v202 === v191 ? "selected" : "") + ">" + v202 + "</option>").join("") + "\n        </select>\n      </div>\n      <div id=\"practical-marks-status\" style=\"display:none;font-size:0.75rem;color:var(--primary);font-weight:600;text-align:center;padding:0.4rem;background:var(--primary-light);border-radius:8px;margin-bottom:0.75rem;\">Saving...</div>\n      " + (v189.length === 0 ? "<div class=\"empty-state\"><p>No students found for this class.</p></div>" : v189.map(v203 => {
      const v204 = (v190[v191] && (v190[v191][v203.id] || v190[v191][String(v203.id)])) ? (v190[v191][v203.id] || v190[v191][String(v203.id)]) : {};
      const normalizedPrMarks = {};
      Object.entries(v204).forEach(([k, v]) => {
          normalizedPrMarks[k] = v;
          if (window.normalizeSubjectName) {
              normalizedPrMarks[window.normalizeSubjectName(k)] = v;
              normalizedPrMarks[window.normalizeSubjectName(k, v180.selectedPracticalClass)] = v;
          }
      });
      const resolvePrRec = (subLabel) => {
          const nCls = window.normalizeSubjectName ? window.normalizeSubjectName(subLabel, v180.selectedPracticalClass) : subLabel;
          const nGen = window.normalizeSubjectName ? window.normalizeSubjectName(subLabel) : subLabel;
          if (normalizedPrMarks[nCls] && normalizedPrMarks[nCls].total_practical_score !== undefined) return normalizedPrMarks[nCls];
          if (normalizedPrMarks[nGen] && normalizedPrMarks[nGen].total_practical_score !== undefined) return normalizedPrMarks[nGen];
          if (normalizedPrMarks[subLabel] && normalizedPrMarks[subLabel].total_practical_score !== undefined) return normalizedPrMarks[subLabel];
          if (window.isCDCSubjectMatch) {
              const fk = Object.keys(v204).find(k => window.isCDCSubjectMatch(k, subLabel) && v204[k]?.total_practical_score !== undefined);
              if (fk) return v204[fk];
          }
          return {};
      };
      
      const v205 = v187.reduce((v208, v209) => {
          const rec = resolvePrRec(v209);
          return v208 + (rec.total_practical_score !== undefined ? parseFloat(rec.total_practical_score) : 0);
      }, 0);
      const v206 = v187.filter(v210 => {
          const rec = resolvePrRec(v210);
          return rec.total_practical_score !== undefined;
      });
      const v207 = v206.length > 0 ? v206.reduce((v211, v212) => {
          const rec = resolvePrRec(v212);
          return v211 + parseFloat(rec.total_practical_score);
      }, 0) / v206.length : 0;
      return "<div class=\"card\" data-sid=\"" + v203.id + "\" style=\"margin-bottom:1rem\">\n          <div style=\"display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem\">\n            <div style=\"display:flex;align-items:center;gap:0.6rem\">\n              <div class=\"avatar\" style=\"width:36px;height:36px;font-size:0.9rem\">" + (v203.photo ? "<img src=\"" + v203.photo + "\" loading=\"lazy\" decoding=\"async\">" : "" + escapeHtml(v203.name.charAt(0))) + "</div>\n              <div><h3 style=\"font-size:0.9rem\">" + escapeHtml(v203.name) + "</h3><p style=\"font-size:0.72rem\">Roll: " + escapeHtml(v203.roll) + "</p></div>\n            </div>\n            <div style=\"text-align:right\"><div style=\"font-weight:800;color:var(--primary)\">" + v207.toFixed(1) + "/" + v186 + "</div><div style=\"font-size:0.7rem;color:var(--text-muted)\">Average</div></div>\n          </div>\n          <div style=\"overflow-x:auto;padding-bottom:0.25rem;\">\n            <div style=\"display:flex;gap:0.5rem;min-width:max-content\">\n              " + v187.map((v213, v214) => {
        const v215 = window.SUBJECT_COLORS[v214 % window.SUBJECT_COLORS.length] || "#4f46e5";
        const v216 = resolvePrRec(v213);
        const v217 = v216.total_practical_score !== undefined ? parseFloat(v216.total_practical_score).toFixed(1) : "-";
        return "<div style=\"text-align:center;width:75px\">\n                  <div style=\"font-size:0.65rem;color:" + v215 + ";font-weight:700;margin-bottom:3px\">" + escapeHtml(v213.substring(0, 5).toUpperCase()) + "</div>\n                  <button class=\"marks-input\" \n                    onclick=\"window.openEvaluateModal('" + v203.id + "','" + escapeHtml(v213) + "')\" \n                    style=\"border: 1px solid " + v215 + "33; width:100%; font-size:0.9rem; text-align:center; padding:0.4rem 0; background: white; border-radius: 4px; cursor: pointer; min-height: 38px;\">\n                    " + v217 + "\n                  </button>\n                </div>";
      }).join("") + "\n            </div>\n          </div>\n        </div>";
    }).join("")) + "\n    </div>";
  },
  lessonPlan: () => {
    const s = window.state;
    const assignmentsInfo = getTeacherAssignments();
    const allowedClasses = assignmentsInfo.isAdmin ? CLASS_OPTIONS : assignmentsInfo.assignments.map(a => a.className);
    
    if (allowedClasses.length === 0) {
      return `<div class="view" style="text-align:center;padding:3rem 1rem">
          <h3>No Classes Assigned</h3>
          <p>You need to be assigned to classes to create lesson plans.</p>
          <button class="btn btn-primary btn-block" style="margin-top:2rem" onclick="window.switchView('dashboard')">Back to Dashboard</button>
      </div>`;
    }

    if (!s.selectedLpClass || !allowedClasses.includes(s.selectedLpClass)) {
      s.selectedLpClass = allowedClasses[0];
    }
    const today = window.getToday();
    const selectedDate = s.selectedLpDate || today;

    const classSubjects = assignmentsInfo.isAdmin 
        ? (window.state.classSubjects?.[s.selectedLpClass] || window.state.subjects || [])
        : [...new Set(assignmentsInfo.assignments.filter(a => a.className === s.selectedLpClass).flatMap(a => a.subjects || []))];

    let filterDate = selectedDate;
    if (window.NepaliFunctions) {
        filterDate = window.NepaliFunctions.BS2AD(selectedDate, "YYYY-MM-DD", "YYYY-MM-DD") || selectedDate;
    }
    const plans = Object.values(s.lessonPlans || {}).filter(p => {
      const pDate = String(p.date || "").split("T")[0];
      return p.class_name === s.selectedLpClass && (pDate === selectedDate || pDate === filterDate);
    });

    return `<div class="view">
      <div class="section-header">
        <div><h2>Lesson Plans</h2><p>Modern Daily Planner</p></div>
        <button class="btn btn-primary btn-icon" onclick="window.openAddLessonPlan()"><i data-lucide="plus"></i></button>
      </div>
      
      <div style="display:flex;gap:0.5rem;margin-bottom:1.5rem;">
        <select class="form-input" style="flex:1;padding:0.65rem 0.9rem;" onchange="window.state.selectedLpClass=this.value; window.switchView('lessonPlan')">
          ${allowedClasses.map(c => `<option value="${c}" ${c === s.selectedLpClass ? "selected" : ""}>${c}</option>`).join("")}
        </select>
        <input type="text" class="form-input nepali-date-picker" value="${selectedDate}" onchange="window.state.selectedLpDate=this.value; window.switchView('lessonPlan')" style="flex:1;padding:0.65rem 0.9rem;">
      </div>

      ${plans.length === 0 ? `
      <div class="empty-state" style="margin-top:2rem;">
          <div style="background:#e0e7ff;width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 1rem">
              <i data-lucide="book-open" style="color:#4f46e5;width:32px;height:32px;"></i>
          </div>
          <p>No lesson plans for this date.</p>
          <button class="btn btn-primary btn-sm" style="margin-top:1rem" onclick="window.openAddLessonPlan()">Create First Plan</button>
      </div>` : `
      <div class="lp-list">
          ${plans.map(p => `
          <div class="lp-card">
              <div class="lp-header">
                  <div>
                      <h3 class="lp-topic">${escapeHtml(p.topic)}</h3>
                      <div class="lp-meta">
                          <span class="lp-badge">${escapeHtml(p.subject)}</span>
                          <span><i data-lucide="calendar" style="width:12px;height:12px;margin-right:2px;vertical-align:middle;"></i> ${window.formatDateLabel(p.date)}</span>
                          ${p.is_hidden ? `<span style="background:#fee2e2; color:#b91c1c; font-size:0.6rem; padding:0.15rem 0.4rem; border-radius:4px; font-weight:700; margin-left:0.5rem;"><i data-lucide="eye-off" style="width:10px;height:10px;margin-right:2px;vertical-align:middle;"></i>Hidden</span>` : ''}
                      </div>
                  </div>
                  <div style="display:flex; gap:0.25rem;">
                      <button class="btn btn-ghost btn-icon lp-action-btn" onclick="window.openEditLessonPlan('${p.id}')" title="Edit"><i data-lucide="edit-3" style="width:16px;height:16px;"></i></button>
                      <button class="btn btn-ghost btn-icon lp-action-btn" style="color:var(--error);" onclick="window.deleteLessonPlan('${p.id}')" title="Delete"><i data-lucide="trash-2" style="width:16px;height:16px;"></i></button>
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
          </div>`).join("")}
      </div>
      `}
    </div>`;
  },
  more: () => {
      const v218 = getTeacherAssignments();
      const v219 = v218.isAdmin ? CLASS_OPTIONS : v218.assignments.map(v221 => v221.className);
      const v220 = v219.some(v222 => v222.match(/grade\s*[1-5]$/i) || v222.match(/^class\s*[1-5]$/i) || ["PG", "Nursery", "LKG", "UKG"].includes(v222));
      return `<div class="view">
      <div class="section-header">
        <h2>More Options</h2>
      </div>
      <div class="quick-grid" style="grid-template-columns: 1fr 1fr; gap:1rem;">
        <div class="quick-card" onclick="window.switchView('students')" style="padding:1.5rem 1rem; border-radius:16px;">
          <div class="quick-icon" style="background:#fef3c7; width:48px; height:48px; margin-bottom:0.75rem;"><i data-lucide="users" style="color:#d97706; width:24px; height:24px;"></i></div>
          <h3 style="font-size:1rem; margin-bottom:0.25rem;">Students</h3>
          <p style="font-size:0.7rem; opacity:0.7;">Profiles & Search</p>
        </div>
        <div class="quick-card" onclick="window.switchView('performance')" style="padding:1.5rem 1rem; border-radius:16px;">
          <div class="quick-icon" style="background:#fce7f3; width:48px; height:48px; margin-bottom:0.75rem;"><i data-lucide="bar-chart-3" style="color:#ec4899; width:24px; height:24px;"></i></div>
          <h3 style="font-size:1rem; margin-bottom:0.25rem;">Marks</h3>
          <p style="font-size:0.7rem; opacity:0.7;">Result Entry</p>
        </div>
        <div class="quick-card" onclick="window.switchView('practicalmarks')" style="padding:1.5rem 1rem; border-radius:16px;">
          <div class="quick-icon" style="background:#e0f2fe; width:48px; height:48px; margin-bottom:0.75rem;"><i data-lucide="flask-conical" style="color:#0369a1; width:24px; height:24px;"></i></div>
          <h3 style="font-size:1rem; margin-bottom:0.25rem;">Practical</h3>
          <p style="font-size:0.7rem; opacity:0.7;">CDC Internal</p>
        </div>
        <div class="quick-card" onclick="window.switchView('messages')" style="padding:1.5rem 1rem; border-radius:16px;">
          <div class="quick-icon" style="background:#e0e7ff; width:48px; height:48px; margin-bottom:0.75rem;"><i data-lucide="message-square" style="color:#4f46e5; width:24px; height:24px;"></i></div>
          <h3 style="font-size:1rem; margin-bottom:0.25rem;">Messages</h3>
          <p style="font-size:0.7rem; opacity:0.7;">Notices & Alerts</p>
        </div>
        <div class="quick-card" onclick="window.switchView('routine')" style="padding:1.5rem 1rem; border-radius:16px;">
          <div class="quick-icon" style="background:#e0f2fe; width:48px; height:48px; margin-bottom:0.75rem;"><i data-lucide="calendar" style="color:#0369a1; width:24px; height:24px;"></i></div>
          <h3 style="font-size:1rem; margin-bottom:0.25rem;">Routine</h3>
          <p style="font-size:0.7rem; opacity:0.7;">Class Schedule</p>
        </div>
        <div class="quick-card" onclick="window.switchView('leave')" style="padding:1.5rem 1rem; border-radius:16px;">
          <div class="quick-icon" style="background:#fef3c7; width:48px; height:48px; margin-bottom:0.75rem;">
            <i data-lucide="file-text" style="color:#d97706; width:24px; height:24px;"></i>
            <span id="badge-more-leave" class="badge-notify" style="top:-5px; right:-5px; display:none;"></span>
          </div>
          <h3 style="font-size:1rem; margin-bottom:0.25rem;">Leave</h3>
          <p style="font-size:0.7rem; opacity:0.7;">Requests</p>
        </div>
        <div class="quick-card" onclick="window.switchView('lessonPlan')" style="padding:1.5rem 1rem; border-radius:16px;">
          <div class="quick-icon" style="background:#e0e7ff; width:48px; height:48px; margin-bottom:0.75rem;">
            <i data-lucide="book-open-check" style="color:#4f46e5; width:24px; height:24px;"></i>
          </div>
          <h3 style="font-size:1rem; margin-bottom:0.25rem;">Lesson Plan</h3>
          <p style="font-size:0.7rem; opacity:0.7;">Daily Planner</p>
        </div>

        ${v220 ? `
        <div class="quick-card" onclick="window.switchView('portfolios')" style="padding:1.5rem 1rem; border-radius:16px;">
          <div class="quick-icon" style="background:#dcfce7; width:48px; height:48px; margin-bottom:0.75rem;">
            <i data-lucide="folder-open" style="color:#16a34a; width:24px; height:24px;"></i>
          </div>
          <h3 style="font-size:1rem; margin-bottom:0.25rem;">Portfolios</h3>
          <p style="font-size:0.7rem; opacity:0.7;">PG to Grade 5 Evaluation</p>
        </div>
        <div class="quick-card" onclick="window.switchView('cas')" style="padding:1.5rem 1rem; border-radius:16px;">
          <div class="quick-icon" style="background:#e0e7ff; width:48px; height:48px; margin-bottom:0.75rem;">
            <i data-lucide="award" style="color:#4f46e5; width:24px; height:24px;"></i>
          </div>
          <h3 style="font-size:1rem; margin-bottom:0.25rem;">CAS</h3>
          <p style="font-size:0.7rem; opacity:0.7;">PG to Grade 5 Evaluation</p>
        </div>
        ` : ""}
      </div>
      
      <div class="card clickable" onclick="window.openSupportManualModal && window.openSupportManualModal()" style="margin-top:2rem; padding:1rem; background:var(--primary-light); border:none; border-radius:12px; display:flex; align-items:center; gap:1rem; cursor:pointer;">
        <div style="background:white; width:40px; height:40px; border-radius:50%; display:flex; align-items:center; justify-content:center; color:var(--primary); flex-shrink:0;">
            <i data-lucide="info" style="width:20px; height:20px;"></i>
        </div>
        <div>
            <p style="font-weight:700; font-size:0.85rem; color:var(--primary);">Support &amp; Manual</p>
            <p style="font-size:0.7rem; color:var(--primary); opacity:0.8;">Tap for teacher quick guide &amp; admin contact.</p>
        </div>
      </div>

      <div style="margin-top:2rem; padding:1rem 0; text-align:center; border-top:1px solid #e2e8f0;">
        <p style="font-size:0.7rem; color:var(--text-muted); font-weight:500; margin:0;">
          System designed & developed by<br>
          <strong style="color:var(--text-main); font-weight:700;">Rexsh K Suwal</strong>, Computer Engineer
        </p>
      </div>
    </div>`;
  },
  portfolios: () => {
    setTimeout(() => {
      if (window.initPortfoliosView) {
        window.initPortfoliosView();
      }
    }, 0);
    return `<div class="view portfolios-view">
        <div class="back-row" onclick="window.history.length > 1 ? window.history.back() : window.switchView('dashboard')" style="margin-bottom:1rem; cursor:pointer;">
            <i data-lucide="arrow-left" style="width:20px;height:20px;color:var(--text-muted)"></i>
            <h2 style="font-size:1.1rem;margin:0;margin-left:0.5rem">Student Portfolios (PG-5)</h2>
        </div>
        
        <div class="tabs" style="margin-bottom: 1rem; border-bottom: 1px solid #e2e8f0; display: flex; gap: 0.5rem; overflow-x: auto;">
            <div id="tab-port-health" class="tab active" onclick="window.switchPortfolioTab('health')" style="padding: 0.5rem 0.75rem; cursor: pointer; border-bottom: 2px solid var(--primary); font-weight: 700; color: var(--primary); white-space: nowrap;">Health & Profile</div>
            <div id="tab-port-attendance" class="tab" onclick="window.switchPortfolioTab('attendance')" style="padding: 0.5rem 0.75rem; cursor: pointer; font-weight: 500; color: var(--text-muted); white-space: nowrap;">Attendance & Behavior</div>
            <div id="tab-port-artifacts" class="tab" onclick="window.switchPortfolioTab('artifacts')" style="padding: 0.5rem 0.75rem; cursor: pointer; font-weight: 500; color: var(--text-muted); white-space: nowrap;">Best Artifacts</div>
            <div id="tab-port-summary" class="tab" onclick="window.switchPortfolioTab('summary')" style="padding: 0.5rem 0.75rem; cursor: pointer; font-weight: 500; color: var(--text-muted); white-space: nowrap;">Reports & Feedback</div>
        </div>

        <div class="card" style="margin-bottom:1rem;">
            <div style="display:flex; gap:0.5rem; margin-bottom:0.75rem;">
                <select id="port-class" class="form-input" style="flex:1;" onchange="window.onPortfolioClassChange()">
                    <option value="">-- Class --</option>
                </select>
                <select id="port-student" class="form-input" style="flex:1;" onchange="window.loadPortfolioData()">
                    <option value="">-- Student --</option>
                </select>
            </div>
            <div id="port-eval-filters" style="display:none; gap:0.5rem; margin-bottom:0.75rem;">
                <select id="port-subject" class="form-input" style="flex:1;" onchange="window.onPortfolioSubjectChange()">
                    <option value="">-- Subject --</option>
                </select>
                <select id="port-theme" class="form-input" style="flex:1;" onchange="window.loadPortfolioData()">
                    <option value="">-- Theme --</option>
                </select>
            </div>
        </div>
        
        <div id="port-content-wrap">
            <div style="text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;">
                Please select Class and Student to manage their portfolio.
            </div>
        </div>
    </div>`;
  },
  cas: () => {
    setTimeout(() => {
      if (window.initTeacherCASData) {
        window.initTeacherCASData();
      }
    }, 0);
    return `<div class="view">
        <div class="back-row" onclick="window.history.length > 1 ? window.history.back() : window.switchView('dashboard')" style="margin-bottom:1rem; cursor:pointer;">
            <i data-lucide="arrow-left" style="width:20px;height:20px;color:var(--text-muted)"></i>
            <h2 style="font-size:1.1rem;margin:0;margin-left:0.5rem">Continuous Assessment (CAS)</h2>
        </div>
        
        <div class="tabs" style="margin-bottom: 1rem; border-bottom: 1px solid #e2e8f0; display: flex; gap: 1rem;">
            <div id="tab-cas-cdc" class="tab active" onclick="window.switchTeacherCasMode('cdc')" style="padding: 0.5rem 1rem; cursor: pointer; border-bottom: 2px solid var(--primary); font-weight: 700; color: var(--primary);">CDC Evaluation</div>
            <div id="tab-cas-weekly" class="tab" onclick="window.switchTeacherCasMode('weekly')" style="padding: 0.5rem 1rem; cursor: pointer; font-weight: 500; color: var(--text-muted);">Weekly Rubric</div>
        </div>

        <div class="card" style="margin-bottom:1rem;">
            <div style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
                <select id="cas-class" class="form-input" style="flex:1 1 110px; min-width:110px;" onchange="window.onTeacherCasClassChange()"></select>
                <select id="cas-student" class="form-input" style="flex:1 1 130px; min-width:130px;" onchange="window.loadTeacherCASData()">
                    <option value="">-- Student --</option>
                </select>
                <select id="cas-term" class="form-input" style="flex:1 1 120px; min-width:120px;" onchange="const p=document.getElementById('cas-term-picker'); if(p)p.value=this.value; window.loadTeacherCASData()">
                    <option value="First Term">First Term</option>
                    <option value="Second Term">Second Term</option>
                    <option value="Final Term">Final Term</option>
                </select>
            </div>
            <div id="cas-cdc-filters" style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
                <select id="cas-subject" class="form-input" style="flex:1 1 130px; min-width:130px;" onchange="window.onTeacherCasSubjectChange()">
                    <option value="">-- Subject --</option>
                </select>
                <select id="cas-theme" class="form-input" style="flex:1 1 130px; min-width:130px;" onchange="window.loadTeacherCASData()">
                    <option value="">-- Theme --</option>
                </select>
            </div>
        </div>
        
        <div id="cas-content-wrap">
            <div style="text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;">
                Please select Class, Student, and Term to load evaluations.
            </div>
        </div>
    </div>`;
  },
  extraclasses: () => {
    return `<div class="view" id="teacher-extra-classes-container">
        <div style="padding:2rem; text-align:center;">
            <p style="color:var(--text-muted);">Loading extra classes & tests...</p>
        </div>
    </div>`;
  }
});
window.openComposeMessageModal = function () {
  const v223 = getTeacherAssignments();
  const v224 = v223.isAdmin ? CLASS_OPTIONS : v223.assignments.map(v225 => v225.className);
  window.openModal("\n        <div class=\"modal-handle\"></div>\n        <p class=\"modal-title\">New Message</p>\n        \n        <div class=\"form-group\">\n            <label class=\"form-label\">Message Type</label>\n            <select class=\"form-input\" id=\"msg-target-type\" onchange=\"window.updateMessageTargetOptions(this.value)\">\n                <option value=\"class\">Message to Whole Class</option>\n                <option value=\"individual\">Message to Individual Student</option>\n            </select>\n        </div>\n\n        <div id=\"msg-selection-container\">\n            <!-- This will be populated by updateMessageTargetOptions -->\n        </div>\n\n        <div class=\"form-group\">\n            <label class=\"form-label\">Subject</label>\n            <input type=\"text\" class=\"form-input\" id=\"msg-subject\" placeholder=\"e.g. Tomorrow's Holiday\">\n        </div>\n\n        <div class=\"form-group\">\n            <label class=\"form-label\">Message Body</label>\n            <textarea class=\"form-input\" id=\"msg-body\" style=\"height:120px\" placeholder=\"Type your message here...\"></textarea>\n        </div>\n\n        <button class=\"btn btn-primary btn-block\" onclick=\"window.sendMessage()\">\n            <i data-lucide=\"send\"></i> Send Message\n        </button>\n    ");
  window.updateMessageTargetOptions = function (v226) {
    const v227 = document.getElementById("msg-selection-container");
    if (!v227) {
      return;
    }
    if (v226 === "class") {
      v227.innerHTML = "\n                <div class=\"form-group\">\n                    <label class=\"form-label\">Select Class</label>\n                    <select class=\"form-input\" id=\"msg-target-value\">\n                        " + v224.map(v228 => "<option value=\"" + v228 + "\">" + v228 + "</option>").join("") + "\n                    </select>\n                </div>";
    } else {
      v227.innerHTML = "\n                <div class=\"form-group\">\n                    <label class=\"form-label\">First, Select Class</label>\n                    <select class=\"form-input\" id=\"msg-temp-class\" onchange=\"window.updateStudentListForClass(this.value)\">\n                        <option value=\"\">-- Choose Class --</option>\n                        " + v224.map(v229 => "<option value=\"" + v229 + "\">" + v229 + "</option>").join("") + "\n                    </select>\n                </div>\n                <div class=\"form-group\" id=\"msg-student-selection\" style=\"display:none\">\n                    <label class=\"form-label\">Then, Select Student</label>\n                    <select class=\"form-input\" id=\"msg-target-value\">\n                        <!-- Populated dynamically -->\n                    </select>\n                </div>";
    }
    if (window.lucide) {
      lucide.createIcons();
    }
  };
  window.updateStudentListForClass = async function (v230) {
    const v231 = document.getElementById("msg-student-selection");
    const v232 = document.getElementById("msg-target-value");
    if (!v230) {
      if (v231) v231.style.display = "none";
      return;
    }
    if (!window.state?.students || window.state.students.length === 0) {
      if (typeof window.loadStudentsFromDb === "function") {
        await window.loadStudentsFromDb(true);
      }
    }
    const norm = (c) => String(c || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    const selectedClassNorm = norm(v230);
    const v233 = (window.state?.students || []).filter(s => norm(s.class) === selectedClassNorm);
    if (v232) {
      if (v233.length > 0) {
        v232.innerHTML = v233.map(v235 => "<option value=\"" + v235.id + "\">" + escapeHtml(v235.name) + " (Roll: " + (v235.roll || "-") + ")</option>").join("");
      } else {
        v232.innerHTML = "<option value=\"\">No students found in " + escapeHtml(v230) + "</option>";
      }
    }
    if (v231) {
      v231.style.display = "block";
    }
  };
  window.updateMessageTargetOptions("class");
};
window.openSupportManualModal = function () {
  window.openModal(`
    <div class="modal-handle"></div>
    <p class="modal-title">Teacher EMIS Guide &amp; Support</p>
    <div style="font-size:0.84rem; color:#334155; line-height:1.6;">
      <p style="margin:0 0 0.65rem 0;"><strong>1. Attendance:</strong> Homeroom teachers mark Regular Attendance. Extra Class teachers switch to the Extra Class tab.</p>
      <p style="margin:0 0 0.65rem 0;"><strong>2. Practical &amp; CAS:</strong> Grade 1–5 teachers record Continuous Assessment (CAS) &amp; Portfolios; Grade 6–10 record Practical Marks per CDC criteria.</p>
      <p style="margin:0 0 0.65rem 0;"><strong>3. Marks Entry:</strong> Only subjects explicitly assigned to your profile are editable (Homeroom classes show blue badge).</p>
      <p style="margin:0; padding:0.75rem; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;">
        <strong>Technical Support:</strong><br>Holy Garden English Secondary School Office · Tel: 01-6616748
      </p>
    </div>
  `);
};

window.showAttHistory = async function () {
  window.openModal(`<div class="modal-handle"></div><p class="modal-title">Loading Attendance History...</p><div style="text-align:center;padding:2rem;"><div class="spinner" style="margin:0 auto;"></div></div>`);
  let v237 = window.state?.students || [];
  if (window.state?.selectedAttClass && window.state.selectedAttClass !== "All") {
    v237 = v237.filter(v239 => String(v239.class || "").trim().toLowerCase() === String(window.state.selectedAttClass || "").trim().toLowerCase());
  }
  const v238 = new Set(v237.map(v240 => String(v240.id)));
  const client = window.supabaseClient || window.supabase;
  if (client && v237.length > 0) {
    try {
      const sIds = v237.map(s => s.id);
      const { data: histRows } = await client.from("attendance").select("student_id, date, status").in("student_id", sIds.slice(0, 150)).order("date", { ascending: false }).limit(1200);
      if (Array.isArray(histRows)) {
        if (!window.state.attendance) window.state.attendance = {};
        histRows.forEach(r => {
          if (!r.date) return;
          if (!window.state.attendance[r.date]) window.state.attendance[r.date] = {};
          window.state.attendance[r.date][r.student_id] = r.status;
        });
      }
    } catch (_) {}
  }
  const v236 = Object.keys(window.state?.attendance || {}).sort().reverse().slice(0, 20);
  window.openModal("\n    <div class=\"modal-handle\"></div>\n    <p class=\"modal-title\">Attendance History (" + (window.state.selectedAttClass !== "All" ? escapeHtml(window.state.selectedAttClass) : "All Classes") + ")</p>\n    " + (v236.length === 0 ? "<p style=\"text-align:center;padding:2rem\">No attendance records yet.</p>" : "") + "\n    " + v236.map(v241 => {
    const v242 = window.state.attendance[v241] || {};
    let v243 = 0;
    let v244 = 0;
    let v245 = 0;
    Object.keys(v242).forEach(v246 => {
      if (v238.has(String(v246))) {
        if (v242[v246] === "P") {
          v243++;
        } else if (v242[v246] === "A") {
          v244++;
        } else if (v242[v246] === "L") {
          v245++;
        }
      }
    });
    if (v243 === 0 && v244 === 0 && v245 === 0) {
      return "";
    }
    return "<div style=\"display:flex;justify-content:space-between;align-items:center;padding:0.6rem 0;border-bottom:1px solid #f1f5f9\">\n        <span style=\"font-size:0.85rem;font-weight:600\">" + window.formatDateLabel(v241) + "</span>\n        <div style=\"display:flex;gap:0.4rem\">\n          " + (v243 ? "<span class=\"badge badge-p\">" + v243 + "P</span>" : "") + "\n          " + (v244 ? "<span class=\"badge badge-a\">" + v244 + "A</span>" : "") + "\n          " + (v245 ? "<span class=\"badge badge-l\">" + v245 + "L</span>" : "") + "\n        </div>\n      </div>";
  }).join("") + "\n  ");
};
function initAppViews() {
  document.querySelectorAll(".nav-item").forEach(v260 => {
    v260.addEventListener("click", v261 => {
      v261.preventDefault();
      if (typeof window.switchView === "function") {
        window.switchView(v260.dataset.view);
      }
    });
  });
  document.querySelectorAll(".nav-icon").forEach(v262 => {
    if (v262.parentNode && !v262.parentNode.classList.contains("nav-icon-wrap")) {
      const v263 = document.createElement("div");
      v263.className = "nav-icon-wrap";
      v262.parentNode.insertBefore(v263, v262);
      v263.appendChild(v262);
    }
  });
  if (window.setupInstallButton) {
    window.setupInstallButton();
  }
  // Re-attach CAS panel functions that were set by cas-config.js before this
  // module ran and overwrote window.views. They are kept as direct window globals.
  if (window.casWeeklyRubricPanel) {
    window.views.casWeeklyRubricPanel = window.casWeeklyRubricPanel;
  }
  if (window.renderRubricButtonMatrix) {
    window.views.renderRubricButtonMatrix = window.renderRubricButtonMatrix;
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAppViews);
} else {
  initAppViews();
}


