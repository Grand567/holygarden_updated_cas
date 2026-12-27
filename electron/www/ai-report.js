import supabase from "./supabase.js";
import { GLM_API_KEY } from "./config.js";
import { escapeHtml, CLASS_OPTIONS, toast, openModal, closeModal, sortStudentsList, callGlmCompletion } from "./shared.js";

const NEPALI_MONTHS = [
    "Baishakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Ashwin",
    "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"
];

const TERMS = [
    "First Mid Term", "First Term", "Second Mid Term", 
    "Second Term", "Third Mid Term", "Final Term"
];

/**
 * Initialize AI Report UI controls (dropdowns for Class, Student, Report Type, and Period)
 */
export function initAIReportControls() {
    const classSelect = document.getElementById("ai-report-class");
    const typeSelect = document.getElementById("ai-report-type");
    
    if (classSelect && classSelect.options.length <= 1) {
        classSelect.innerHTML = '<option value="">-- Select Class --</option>';
        CLASS_OPTIONS.forEach(cls => {
            const opt = document.createElement("option");
            opt.value = cls;
            opt.textContent = cls;
            classSelect.appendChild(opt);
        });
    }

    if (typeSelect) {
        typeSelect.onchange = window.onAIReportTypeChange;
        window.onAIReportTypeChange();
    }

    if (classSelect) {
        classSelect.onchange = window.onAIReportClassChange;
    }
}
window.initAIReportControls = initAIReportControls;

/**
 * Update student dropdown based on selected class
 */
export async function onAIReportClassChange() {
    const cls = document.getElementById("ai-report-class")?.value;
    const studentSelect = document.getElementById("ai-report-student");
    if (!studentSelect) return;

    studentSelect.innerHTML = '<option value="">-- Loading Students... --</option>';

    if (!cls) {
        studentSelect.innerHTML = '<option value="">-- Select Class First --</option>';
        return;
    }

    try {
        const { data, error } = await supabase
            .from("students")
            .select("id, name, roll, class")
            .eq("class", cls)
            .order("name");

        if (error) throw error;

        const sortedData = sortStudentsList(data || []);
        studentSelect.innerHTML = '<option value="">-- Select Student --</option>';
        sortedData.forEach(s => {
            const opt = document.createElement("option");
            opt.value = s.id;
            opt.textContent = `${s.name} ${s.roll ? '(Roll: ' + s.roll + ')' : ''}`;
            studentSelect.appendChild(opt);
        });
    } catch (err) {
        console.error("Error loading students for AI report:", err);
        studentSelect.innerHTML = '<option value="">Error loading students</option>';
    }
}
window.onAIReportClassChange = onAIReportClassChange;

/**
 * Update period choices based on Monthly or Trimestral report selection
 */
export function onAIReportTypeChange() {
    const type = document.getElementById("ai-report-type")?.value || "monthly";
    const periodSelect = document.getElementById("ai-report-period");
    if (!periodSelect) return;

    periodSelect.innerHTML = "";

    if (type === "monthly") {
        NEPALI_MONTHS.forEach(m => {
            const opt = document.createElement("option");
            opt.value = m;
            opt.textContent = `${m} (Nepali Month)`;
            periodSelect.appendChild(opt);
        });
    } else {
        TERMS.forEach(t => {
            const opt = document.createElement("option");
            opt.value = t;
            opt.textContent = t;
            periodSelect.appendChild(opt);
        });
    }
}
window.onAIReportTypeChange = onAIReportTypeChange;

/**
 * Main function to collect data, query GLM-4-Flash, and present AI Report
 */
export async function generateStudentAIReport() {
    const studentId = document.getElementById("ai-report-student")?.value;
    const reportType = document.getElementById("ai-report-type")?.value || "monthly";
    const period = document.getElementById("ai-report-period")?.value;

    if (!studentId) {
        toast("Please select a student first!");
        return;
    }

    if (!period) {
        toast("Please select a period (Month or Term)!");
        return;
    }

    // Server-side glm-proxy Edge Function handles GLM_API_KEY; client key is optional fallback.

    const btn = document.getElementById("btn-generate-ai-report");
    const originalText = btn ? btn.innerHTML : "";
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i data-lucide="loader-2" class="spin" style="width:16px;height:16px;"></i> Gathering Data & Calling GLM 5.2 AI...`;
        if (window.lucide) window.lucide.createIcons();
    }

    try {
        toast("Fetching student attendance, marks, and homework records...", 2500);

        // 1. Fetch Student Details
        const { data: student, error: stErr } = await supabase
            .from("students")
            .select("*")
            .eq("id", studentId)
            .single();

        if (stErr || !student) throw new Error("Could not find student record.");

        // 2. Fetch Attendance (schema.sql: no `term` column on public.attendance)
        const { data: attData, error: attErr } = await supabase
            .from("attendance")
            .select("status, date")
            .eq("student_id", studentId);
        if (attErr) throw new Error("Failed to fetch attendance: " + attErr.message);

        // 3. Fetch Marks
        const { data: marksData } = await supabase
            .from("marks")
            .select("*")
            .eq("student_id", studentId);

        // 4. Fetch Homework Status joined with Homework
        const { data: hwStatusData } = await supabase
            .from("hw_status")
            .select("status, hw_id, homework(subject, date, task, class)")
            .eq("student_id", studentId);

        // 5. Fetch CAS evaluations from cas_student_portfolio_log (fallback gracefully if absent)
        const { data: casData } = await supabase
            .from("cas_student_portfolio_log")
            .select("*")
            .eq("student_id", studentId);

        // Aggregate statistics
        const stats = aggregateStudentData(student, attData || [], marksData || [], hwStatusData || [], casData || [], reportType, period);

        toast("Sending payload to Zhipu GLM AI model...", 3000);

        // Build prompt for GLM-4-Flash
        const prompt = buildGLMPrompt(student, stats, reportType, period);

        // Call GLM API
        const markdownReport = await callGLMAPI(prompt);

        // Display formatted report in modal
        showAIReportModal(student, reportType, period, stats, markdownReport);

    } catch (err) {
        console.error("AI Report Generation Error:", err);
        toast(`Error generating report: ${err.message || err}`, 5000);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalText;
            if (window.lucide) window.lucide.createIcons();
        }
    }
}
window.generateStudentAIReport = generateStudentAIReport;

/**
 * Aggregate student records into clean metrics (filtered by reportType & period)
 */
export function aggregateStudentData(student, attendance, marks, hwStatus, casOutcomes, reportType, period) {
    const normPeriod = String(period || "").trim().toLowerCase();
    const MONTH_ALIASES = [
        ["baishakh", "baisakh"], ["jestha", "jeth"], ["asar", "ashadh", "ashad"],
        ["shrawan", "sawan", "shravan"], ["bhadra", "bhadau"], ["ashwin", "asoj"],
        ["kartik", "kattik"], ["mangsir", "marg"], ["poush", "push"],
        ["magh"], ["falgun", "phalgun"], ["chaitra", "chait"]
    ];
    let nepaliMonthIdx = NEPALI_MONTHS.findIndex(m => m.toLowerCase() === normPeriod);
    if (nepaliMonthIdx < 0) {
        nepaliMonthIdx = MONTH_ALIASES.findIndex(group => group.some(a => normPeriod.includes(a)));
    }
    const matchesPeriodDate = (rawDate) => {
        if (!normPeriod || reportType !== "monthly" || nepaliMonthIdx < 0) return true;
        if (!rawDate) return false;
        let s = String(rawDate).trim().split("T")[0];
        // Convert Gregorian AD date (YYYY < 2050) to BS before comparing Nepali month index
        const yrMatch = s.match(/^(\d{4})-(\d{2})-\d{2}$/);
        if (yrMatch) {
            const yr = parseInt(yrMatch[1], 10);
            if (yr < 2050 && typeof window !== "undefined" && window.NepaliFunctions?.AD2BS) {
                try {
                    const bs = window.NepaliFunctions.AD2BS(s, "YYYY-MM-DD", "YYYY-MM-DD");
                    if (bs && /^\d{4}-\d{2}-\d{2}$/.test(bs)) s = bs;
                } catch (_) {}
            }
            const mmMatch = s.match(/^\d{4}-(\d{2})-/);
            if (mmMatch && parseInt(mmMatch[1], 10) === nepaliMonthIdx + 1) return true;
        }
        return String(rawDate).toLowerCase().includes(normPeriod);
    };

    const matchesTerm = (rawTerm) => {
        if (!normPeriod || reportType === "monthly") return true;
        if (!rawTerm) return false;
        const t = String(rawTerm).trim().toLowerCase();
        return t === normPeriod || t.includes(normPeriod) || normPeriod.includes(t);
    };

    // Attendance Stats using normalizeAttendanceRecord (scoped to period)
    const filteredAtt = (attendance || []).filter(a =>
        reportType === "monthly" ? matchesPeriodDate(a.date_bs || a.date) : (!a.term || matchesTerm(a.term))
    );
    const normalizedAtt = filteredAtt.map(a => window.normalizeAttendanceRecord ? window.normalizeAttendanceRecord(a) : a).filter(Boolean);
    const totalAttDays = normalizedAtt.length;
    const presentDays = normalizedAtt.filter(a => a.status === 'P').length;
    const absentDays = normalizedAtt.filter(a => a.status === 'A').length;
    const lateDays = normalizedAtt.filter(a => a.status === 'L').length;
    const attPercentage = totalAttDays > 0 ? Math.round((presentDays / totalAttDays) * 100) : 100;

    // Academic Marks Stats (scoped to term when trimestral; correct getSubjectFullMarks(subjectObj, className, markEntry))
    const filteredMarks = (marks || []).filter(m =>
        reportType === "monthly" ? true : matchesTerm(m.term || m.term_id)
    );
    const marksBySubject = {};
    filteredMarks.forEach(m => {
        const sub = m.subject || "General";
        const rawVal = m.value !== undefined && m.value !== null
            ? parseFloat(m.value)
            : (parseFloat(m.theory_marks || 0) + parseFloat(m.practical_marks || 0));
        const val = Number.isFinite(rawVal) ? rawVal : 0;
        let fm = m.term && String(m.term).toLowerCase().includes("mid") ? 50 : 100;
        if (window.getSubjectFullMarks) {
            const fmRes = window.getSubjectFullMarks({ name: sub }, student?.class || "", m);
            if (typeof fmRes === "number" && Number.isFinite(fmRes) && fmRes > 0) {
                fm = fmRes;
            } else if (fmRes && typeof fmRes === "object") {
                const total = Number(fmRes.thFull || 0) + Number(fmRes.prFull || 0);
                if (Number.isFinite(total) && total > 0) fm = total;
            }
        }
        const pct = fm > 0 ? Math.round((val / fm) * 100) : 0;
        const grade = window.getCASGradeFor45 ? window.getCASGradeFor45(pct).grade : (pct >= 90 ? "A+" : pct >= 80 ? "A" : pct >= 70 ? "B+" : pct >= 60 ? "B" : pct >= 50 ? "C+" : pct >= 40 ? "C" : pct >= 35 ? "D" : "NG");

        if (!marksBySubject[sub]) {
            marksBySubject[sub] = [];
        }
        marksBySubject[sub].push({
            term: m.term || m.term_id || "Term",
            mark: val,
            fullMarks: fm,
            percentage: pct,
            grade: grade
        });
    });

    // Homework Stats per subject (scoped to period when monthly)
    const hwBySubject = {};
    let totalHwAssigned = 0;
    let totalHwDone = 0;
    let totalHwIncomplete = 0;

    (hwStatus || []).filter(item =>
        reportType === "monthly" ? matchesPeriodDate(item.homework?.date) : true
    ).forEach(item => {
        const sub = item.homework?.subject || "General";
        const status = (item.status || "NOT DONE").toUpperCase();
        
        if (!hwBySubject[sub]) {
            hwBySubject[sub] = { assigned: 0, done: 0, incomplete: 0 };
        }
        
        hwBySubject[sub].assigned++;
        totalHwAssigned++;

        if (status === 'DONE' || status === 'COMPLETED') {
            hwBySubject[sub].done++;
            totalHwDone++;
        } else {
            hwBySubject[sub].incomplete++;
            totalHwIncomplete++;
        }
    });

    const hwCompletionRate = totalHwAssigned > 0 ? Math.round((totalHwDone / totalHwAssigned) * 100) : 0;

    // CAS Outcomes (filter out synthetic non-indicator rows before counting)
    const syntheticCasIds = new Set();
    if (window.generateCASUUID) {
        syntheticCasIds.add(window.generateCASUUID("parent-consultation-log"));
        for (let i = 1; i <= 5; i++) {
            syntheticCasIds.add(window.generateCASUUID("behavioral-aspect-" + i));
        }
    }
    const isSyntheticCasRow = (c) => {
        const oid = String(c?.outcome_id || "");
        if (!oid) return false;
        if (oid.startsWith("portfolio-metadata-") || oid.startsWith("behavioral-aspect-") || oid === "parent-consultation-log") return true;
        if (syntheticCasIds.has(oid)) return true;
        // Also skip metadata rows whose phase1_method stores JSON consultation payload or lacks numeric indicator
        const method = String(c?.phase1_method || "").trim();
        if (method.startsWith("{") && method.includes("meetingDate")) return true;
        return false;
    };
    const filteredCas = (casOutcomes || []).filter(c =>
        !isSyntheticCasRow(c) && (reportType === "monthly" ? true : (!c.term_id || matchesTerm(c.term_id)))
    );
    const casCompletedCount = filteredCas.filter(c => c.is_completed || (Number(c.phase2_rating) >= 3) || ((c.phase2_rating === null || c.phase2_rating === undefined || c.phase2_rating === "") && Number(c.phase1_rating) >= 3)).length;
    const casTotalCount = filteredCas.length;

    return {
        attendance: {
            total: totalAttDays,
            present: presentDays,
            absent: absentDays,
            late: lateDays,
            percentage: attPercentage
        },
        marksBySubject,
        homework: {
            totalAssigned: totalHwAssigned,
            totalDone: totalHwDone,
            totalIncomplete: totalHwIncomplete,
            completionRate: hwCompletionRate,
            bySubject: hwBySubject
        },
        cas: {
            completed: casCompletedCount,
            total: casTotalCount
        }
    };
}

/**
 * Construct prompt string for GLM model
 */
function buildGLMPrompt(student, stats, reportType, period) {
    const hwSubjectSummary = Object.keys(stats.homework.bySubject).map(sub => {
        const item = stats.homework.bySubject[sub];
        const pct = item.assigned > 0 ? Math.round((item.done / item.assigned) * 100) : 0;
        return `- ${sub}: ${item.done}/${item.assigned} completed (${pct}% completion rate)`;
    }).join("\n") || "No detailed subject homework records logged yet.";

    const marksSummary = Object.keys(stats.marksBySubject).map(sub => {
        const scores = stats.marksBySubject[sub].map(s => `${s.term}: Score ${s.mark}/${s.fullMarks} (${s.percentage}% Grade ${s.grade})`).join(", ");
        return `- ${sub}: [${scores}]`;
    }).join("\n") || "No subject marks recorded yet for this period.";

    return `
You are an expert AI Educational Specialist and Principal Advisor at Holy Garden English Secondary School, Byasi, Bhaktapur-2, Nepal.
Write a comprehensive, professional, encouraging, and detailed ${reportType.toUpperCase()} STUDENT PROGRESS REPORT for parents and teachers.

=== STUDENT PROFILE ===
Name: ${student.name}
Class: ${student.class}
Roll Number: ${student.roll || 'N/A'}
Report Scope: ${reportType === 'monthly' ? 'Monthly Evaluation for ' + period : 'Trimestral (Term) Evaluation for ' + period}

=== ATTENDANCE RECORD ===
- Total Days Recorded: ${stats.attendance.total}
- Present Days: ${stats.attendance.present}
- Absent Days: ${stats.attendance.absent}
- Late Days: ${stats.attendance.late}
- Attendance Percentage: ${stats.attendance.percentage}%

=== HOMEWORK & CLASSWORK DISCIPLINE BY SUBJECT ===
- Total Homework Tasks Assigned: ${stats.homework.totalAssigned}
- Completed Homework Tasks: ${stats.homework.totalDone}
- Incomplete / Pending Tasks: ${stats.homework.totalIncomplete}
- Overall Homework Completion Rate: ${stats.homework.completionRate}%

Subject-wise Homework Breakdown:
${hwSubjectSummary}

=== ACADEMIC MARKS PERFORMANCE ===
${marksSummary}

=== CONTINUOUS ASSESSMENT SYSTEM (CAS) ===
- Completed CAS Competencies: ${stats.cas.completed} out of ${stats.cas.total}

=== CRITICAL EVALUATION RULES ===
1. STRICT FULL MARKS EVALUATION RULE:
   - Drawing, G.K., Moral Education, Computer, Oral, Rhymes, Hygiene, Conversation, Dictation, Handwriting, Local Subject, and Creative Arts MUST ALWAYS BE EVALUATED OUT OF 25 FULL MARKS across all terms!
   - A score of 20 out of 25 is 80% (Grade A - Excellent). It is OUT OF 25, NOT OUT OF 50 OR 100!
   - A score of 22 out of 25 is 88% (Grade A - Excellent). It is OUT OF 25, NOT OUT OF 50 OR 100!
   - A score of 24 out of 25 is 96% (Grade A+ - Outstanding). It is OUT OF 25, NOT OUT OF 50 OR 100!
   - Core academic subjects (Math, English, Science, Nepali, Social) are out of 50 in Mid Terms and 100 in Terminal Exams.
   - DO NOT RE-CALCULATE FULL MARKS OR ASSUME ANY SUBJECT IS OUT OF 50 IF IT IS STATED OUT OF 25! Evaluate student standing STRICTLY by the calculated Percentage (%) and Grade provided in the payload!

2. ATTENDANCE ACCURACY RULE:
   - Use the EXACT attendance numbers provided above (Present: ${stats.attendance.present}, Absent: ${stats.attendance.absent}, Late: ${stats.attendance.late}, Attendance Rate: ${stats.attendance.percentage}%).
   - Praise regularity if attendance rate >= 85%. If rate < 75%, advise parent support.

=== INSTRUCTIONS FOR REPORT GENERATION ===
Generate a beautifully formatted, structured Markdown report. Use professional educational vocabulary, clear headings, emojis, bullet points, and actionable advice.

Please include the following exact sections:
1. 📋 **Executive Summary & Overall Impression** (General conduct, motivation, and overall academic standing)
2. 📊 **Academic Performance Analysis** (Subject-by-subject evaluation based on exact marks, full marks, percentage, and grades)
3. 📝 **Homework Discipline & Subject Work Ethic** (Analyze homework completion rates per subject; highlight subjects where student excels in diligence vs needs encouragement)
4. 📅 **Attendance & Punctuality Review** (Evaluate exact attendance %, impact on learning, and consistency)
5. 🌟 **Key Strengths & Growth Potential** (Top 3 strengths and top 2 growth opportunities)
6. 🎯 **Teacher & Parent Actionable Recommendations** (3 clear, realistic steps parents can take at home to support the child)

Maintain a warm, constructive, and inspiring tone for the parents. Return ONLY the Markdown content.
`;
}

/**
 * Call Zhipu AI GLM API endpoint
 * Tries glm-4-flash-250414 first, then falls back to glm-4.7-flash, then glm-4-flash
 */
async function callGLMAPI(promptText) {
    const MODELS = ["glm-4-flash-250414", "glm-4.7-flash", "glm-4-flash"];
    let lastError = null;
    for (const model of MODELS) {
        try {
            const resData = await callGlmCompletion({
                model,
                messages: [
                    {
                        role: "system",
                        content: "You are an AI Educational Consultant generating official, high-quality student academic reports for Holy Garden English Secondary School."
                    },
                    {
                        role: "user",
                        content: promptText
                    }
                ],
                temperature: 0.7
            });
            const content = resData.choices?.[0]?.message?.content;
            if (!content) throw new Error("Empty response from GLM AI.");
            console.log(`✅ Report generated using model: ${model}`);
            return content;
        } catch (err) {
            lastError = err;
            if (err.message && (err.message.toLowerCase().includes("model") || err.message.toLowerCase().includes("unknown") || err.message.includes("400") || err.message.includes("404"))) {
                console.warn(`Model ${model} failed, trying next fallback...`);
                continue;
            }
            throw err;
        }
    }

    throw lastError || new Error("All GLM AI models failed.");
}



/**
 * Simple Markdown to HTML Parser for clean, XSS-safe formatting
 */
export function parseMarkdownToHTML(md) {
    if (!md) return "";
    // Escape ALL raw HTML before converting safe markdown syntax so LLM output cannot inject scripts/event handlers
    const safeMd = escapeHtml(String(md));
    let html = safeMd
        // Headers
        .replace(/^### (.*$)/gim, '<h3 style="color:#1e1b4b; font-size:1.1rem; margin-top:1.25rem; margin-bottom:0.5rem; border-bottom:2px solid #e0e7ff; padding-bottom:0.25rem;">$1</h3>')
        .replace(/^## (.*$)/gim, '<h2 style="color:#312e81; font-size:1.25rem; margin-top:1.5rem; margin-bottom:0.75rem; font-weight:800;">$1</h2>')
        .replace(/^# (.*$)/gim, '<h1 style="color:#4338ca; font-size:1.4rem; margin-bottom:1rem; font-weight:800;">$1</h1>')
        // Bold and Italic
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        // Blockquotes / Callouts (matches escaped &gt;)
        .replace(/^&gt; (.*$)/gim, '<blockquote style="border-left:4px solid #4f46e5; background:#f5f3ff; padding:0.6rem 1rem; margin:0.75rem 0; border-radius:0 8px 8px 0; color:#3730a3; font-style:italic;">$1</blockquote>')
        // Bullet points
        .replace(/^\- (.*$)/gim, '<li style="margin-bottom:0.35rem;">$1</li>')
        .replace(/^\* (.*$)/gim, '<li style="margin-bottom:0.35rem;">$1</li>');

    // Wrap consecutive <li> items in <ul>
    html = html.replace(/(<li.*<\/li>\s*)+/g, match => `<ul style="padding-left:1.25rem; margin:0.5rem 0 1rem 0;">${match}</ul>`);

    // Line breaks to paragraphs where appropriate
    const paragraphs = html.split(/\n\n+/);
    return paragraphs.map(p => {
        p = p.trim();
        if (p.startsWith('<h') || p.startsWith('<ul') || p.startsWith('<blockquote') || p.startsWith('<table')) {
            return p;
        }
        return `<p style="margin-bottom:0.85rem; line-height:1.6; color:#334155;">${p.replace(/\n/g, '<br>')}</p>`;
    }).join('');
}

/**
 * Display formatted AI Report modal with Copy & Print functionality
 */
function showAIReportModal(student, reportType, period, stats, markdownReport) {
    const formattedHTML = parseMarkdownToHTML(markdownReport);

    const modalHTML = `
        <div class="ai-report-container" style="max-height:80vh; overflow-y:auto; padding:0.5rem 0.25rem;">
            <!-- Header Banner -->
            <div style="background:linear-gradient(135deg, #4f46e5, #7c3aed); color:white; padding:1.25rem 1.5rem; border-radius:12px; margin-bottom:1.25rem; box-shadow:0 4px 12px rgba(79,70,229,0.25);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.5rem;">
                    <div>
                        <div style="font-size:0.68rem; font-weight:800; text-transform:uppercase; letter-spacing:0.08em; opacity:0.85;">Holy Garden English Secondary School</div>
                        <h2 style="font-size:1.3rem; font-weight:800; margin:0.25rem 0 0.1rem 0;">AI Student Progress Report</h2>
                        <div style="font-size:0.85rem; opacity:0.9;">${escapeHtml(student.name)} &bull; Class: ${escapeHtml(student.class)} ${student.roll ? '(Roll ' + student.roll + ')' : ''}</div>
                    </div>
                    <span style="background:rgba(255,255,255,0.2); padding:0.35rem 0.75rem; border-radius:20px; font-size:0.75rem; font-weight:700;">
                        ${reportType === 'monthly' ? 'Month: ' + period : 'Term: ' + period}
                    </span>
                </div>
            </div>

            <!-- Quick Data Summary Cards -->
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:0.75rem; margin-bottom:1.25rem;">
                <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:0.75rem; text-align:center;">
                    <div style="font-size:0.7rem; color:#1e40af; font-weight:700; text-transform:uppercase;">Attendance</div>
                    <div style="font-size:1.4rem; font-weight:800; color:#1d4ed8;">${stats.attendance.percentage}%</div>
                    <div style="font-size:0.7rem; color:#3b82f6;">${stats.attendance.present}/${stats.attendance.total} Days</div>
                </div>

                <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; padding:0.75rem; text-align:center;">
                    <div style="font-size:0.7rem; color:#166534; font-weight:700; text-transform:uppercase;">Homework Rate</div>
                    <div style="font-size:1.4rem; font-weight:800; color:#15803d;">${stats.homework.completionRate}%</div>
                    <div style="font-size:0.7rem; color:#22c55e;">${stats.homework.totalDone}/${stats.homework.totalAssigned} Done</div>
                </div>

                <div style="background:#faf5ff; border:1px solid #e9d5ff; border-radius:10px; padding:0.75rem; text-align:center;">
                    <div style="font-size:0.7rem; color:#6b21a8; font-weight:700; text-transform:uppercase;">AI Engine</div>
                    <div style="font-size:1.1rem; font-weight:800; color:#7e22ce; margin-top:0.25rem;">GLM 5.2</div>
                    <div style="font-size:0.7rem; color:#a855f7;">Open Source</div>
                </div>
            </div>

            <!-- Main Rendered Markdown Report -->
            <div id="ai-report-printable-area" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:1.5rem; color:#1e293b; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
                ${formattedHTML}
            </div>

            <!-- Action Buttons: Copy, Send to Parent & Print -->
            <div style="display:flex; gap:0.5rem; margin-top:1.25rem; flex-wrap:wrap;">
                <button class="btn btn-secondary" onclick="window.copyAIReport()" style="flex:1;">
                    <i data-lucide="copy" style="width:16px;height:16px;"></i> Copy
                </button>
                <button id="btn-send-ai-parent" class="btn btn-primary" onclick="window.sendAIReportToParentPortal(this)" style="flex:1.5; background:linear-gradient(135deg,#4f46e5,#7c3aed); border:none; font-weight:700;">
                    <i data-lucide="send" style="width:16px;height:16px;"></i> Send to Parent
                </button>
                <button class="btn btn-secondary" onclick="window.printAIReport()" style="flex:1;">
                    <i data-lucide="printer" style="width:16px;height:16px;"></i> Print PDF
                </button>
            </div>
        </div>
    `;

    openModal(modalHTML);
    if (window.lucide) window.lucide.createIcons();

    // Store current report metadata for send to parent function
    window._latestAIReportMarkdown = markdownReport;
    window._latestAIReportStudent  = student;
    window._latestAIReportPeriod   = period;
    window._latestAIReportType     = reportType;
}

/**
 * Send current AI Report directly to Parent Portal message inbox
 */
let _sendingAIReport = false;
export async function sendAIReportToParentPortal(btnEl) {
    if (_sendingAIReport) return;
    const markdown = window._latestAIReportMarkdown;
    const student = window._latestAIReportStudent;
    const period = window._latestAIReportPeriod || "Progress Report";

    if (!markdown || !student) {
        toast("No active AI report to send.");
        return;
    }

    const sendBtn = btnEl || document.getElementById("btn-send-ai-parent");
    const origHtml = sendBtn ? sendBtn.innerHTML : "";
    _sendingAIReport = true;
    if (sendBtn) {
        sendBtn.disabled = true;
        sendBtn.innerHTML = "Sending...";
    }

    try {
        toast("Sending AI Report to Parent Portal...", 3000);
        
        // 1. Save to ai_reports table (matches schema.sql: student_id, report_type, report_content, period)
        try {
            const { error: arErr } = await supabase.from("ai_reports").insert({
                student_id: student.id,
                report_type: window._latestAIReportType || "monthly",
                report_content: markdown,
                period: period
            });
            if (arErr) console.warn("ai_reports save error:", arErr.message);
        } catch (e) {
            console.warn("ai_reports save note:", e);
        }

        // 2. Insert into messages table so parent sees it in Parent Portal Notices tab!
        const reportSubj = `📊 AI Progress Report — ${student.name} (${period})`;
        const { error } = await supabase.from("messages").insert({
            sender_id: window.currentUser?.id || null,
            target_type: "individual",
            target_value: student.id,
            recipient_id: student.id,
            subject: reportSubj,
            body: markdown
        });

        if (error) throw error;

        try {
            await supabase.from("notifications").insert({
                title: reportSubj,
                body: markdown.slice(0, 180),
                type: "message",
                target_type: "individual",
                target_value: student.id
            });
        } catch (_) {}

        toast("🚀 AI Progress Report sent to Parent Portal message section!", 4000);
    } catch (err) {
        console.error("Send report error:", err);
        toast("Failed to send report: " + (err.message || err), 4000);
    } finally {
        _sendingAIReport = false;
        if (sendBtn) {
            sendBtn.disabled = false;
            sendBtn.innerHTML = origHtml;
        }
    }
}
window.sendAIReportToParentPortal = sendAIReportToParentPortal;

/**
 * Copy report text to clipboard
 */
export function copyAIReport() {
    if (!window._latestAIReportMarkdown) {
        toast("No report content to copy.");
        return;
    }
    navigator.clipboard.writeText(window._latestAIReportMarkdown).then(() => {
        toast("AI Report copied to clipboard!");
    }).catch(err => {
        console.error("Copy error:", err);
        toast("Failed to copy report.");
    });
}
window.copyAIReport = copyAIReport;

/**
 * Print AI Report using browser print dialog
 */
export function printAIReport() {
    const printArea = document.getElementById("ai-report-printable-area");
    if (!printArea) {
        toast("Printable area not found.");
        return;
    }

    const printWindow = window.open("", "_blank", "width=800,height=900");
    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Student AI Report — Holy Garden English Secondary School</title>
            <style>
                body { font-family: 'Inter', system-ui, sans-serif; padding: 2rem; color: #1e293b; line-height: 1.6; }
                h1, h2, h3 { color: #312e81; }
                blockquote { border-left: 4px solid #4f46e5; background: #f5f3ff; padding: 0.5rem 1rem; margin: 1rem 0; }
                ul { padding-left: 1.5rem; }
                li { margin-bottom: 0.35rem; }
                @media print {
                    body { padding: 0; }
                }
            </style>
        </head>
        <body>
            <div style="border-bottom:2px solid #4f46e5; padding-bottom:1rem; margin-bottom:1.5rem; text-align:center;">
                <h1 style="margin:0; font-size:1.5rem; color:#4f46e5;">HOLY GARDEN ENGLISH SECONDARY SCHOOL</h1>
                <p style="margin:0.2rem 0 0 0; font-size:0.9rem; color:#64748b;">Comprehensive AI Student Performance & Progress Evaluation</p>
            </div>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
        printWindow.print();
        printWindow.close();
    }, 500);
}
window.printAIReport = printAIReport;

/**
 * Open direct AI report modal for a specific student (used from Teacher Student Profile / Marks tab)
 */
export function openDirectAIReportModal(studentId) {
    const studentList = window.state?.students || window.allStudents || [];
    const student = studentList.find(s => s.id === studentId);
    const studentName = student ? student.name : "Student";
    const studentClass = student ? student.class : "";
    const studentRoll = student ? (student.roll || "") : "";

    const modalHTML = `
        <div class="modal-handle"></div>
        <div style="text-align:center; margin-bottom:1.25rem;">
            <div style="background:linear-gradient(135deg, #4f46e5, #7c3aed); width:48px; height:48px; border-radius:12px; display:inline-flex; align-items:center; justify-content:center; color:white; margin-bottom:0.5rem; box-shadow:0 4px 10px rgba(79,70,229,0.3);">
                <i data-lucide="sparkles" style="width:24px; height:24px;"></i>
            </div>
            <h2 style="color:var(--primary); margin-bottom:0.25rem; font-size:1.2rem;">AI Student Report (GLM 5.2)</h2>
            <p style="font-size:0.85rem; color:var(--text-muted);">${escapeHtml(studentName)} &bull; Class: ${escapeHtml(studentClass)} ${studentRoll ? '(Roll ' + studentRoll + ')' : ''}</p>
        </div>

        <div class="form-group">
            <label class="form-label">Report Type</label>
            <select id="direct-ai-report-type" class="form-input" onchange="window.onDirectAIReportTypeChange()">
                <option value="monthly">Monthly Report (मासिक प्रतिवेदन)</option>
                <option value="trimestral">Trimestral / Term Report (त्रैमासिक प्रतिवेदन)</option>
            </select>
        </div>

        <div class="form-group">
            <label class="form-label">Select Period / Month</label>
            <select id="direct-ai-report-period" class="form-input"></select>
        </div>

        <button id="btn-generate-direct-ai" class="btn btn-primary btn-block" onclick="window.generateDirectAIReport('${studentId}')" style="background:linear-gradient(135deg, #4f46e5, #7c3aed); border:none; padding:0.75rem; margin-top:1rem;">
            <i data-lucide="sparkles"></i> Generate AI Progress Report
        </button>
    `;

    openModal(modalHTML);
    if (window.lucide) window.lucide.createIcons();
    window.onDirectAIReportTypeChange();
}
window.openDirectAIReportModal = openDirectAIReportModal;
window.openAIReportModal = openDirectAIReportModal; // Alias for legacy callers

export function onDirectAIReportTypeChange() {
    const type = document.getElementById("direct-ai-report-type")?.value || "monthly";
    const periodSelect = document.getElementById("direct-ai-report-period");
    if (!periodSelect) return;

    periodSelect.innerHTML = "";
    if (type === "monthly") {
        NEPALI_MONTHS.forEach(m => {
            const opt = document.createElement("option");
            opt.value = m;
            opt.textContent = `${m} (Nepali Month)`;
            periodSelect.appendChild(opt);
        });
    } else {
        TERMS.forEach(t => {
            const opt = document.createElement("option");
            opt.value = t;
            opt.textContent = t;
            periodSelect.appendChild(opt);
        });
    }
}
window.onDirectAIReportTypeChange = onDirectAIReportTypeChange;

export async function generateDirectAIReport(studentId) {
    const reportType = document.getElementById("direct-ai-report-type")?.value || "monthly";
    const period = document.getElementById("direct-ai-report-period")?.value;

    if (!period) {
        toast("Please select a period / month!");
        return;
    }

    // Server-side glm-proxy Edge Function handles GLM_API_KEY; client key is optional fallback.

    const btn = document.getElementById("btn-generate-direct-ai");
    const originalText = btn ? btn.innerHTML : "";
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i data-lucide="loader-2" class="spin" style="width:16px;height:16px;"></i> Analyzing Data & Calling GLM AI...`;
        if (window.lucide) window.lucide.createIcons();
    }

    try {
        toast("Fetching student records...", 2000);

        // Fetch Student Details
        const { data: student, error: stErr } = await supabase
            .from("students")
            .select("*")
            .eq("id", studentId)
            .single();

        if (stErr || !student) throw new Error("Student record not found.");

        // Fetch Attendance (schema.sql: no `term` column on public.attendance)
        const { data: attData, error: attErr } = await supabase
            .from("attendance")
            .select("status, date")
            .eq("student_id", studentId);
        if (attErr) throw new Error("Failed to fetch attendance: " + attErr.message);

        // Fetch Marks
        const { data: marksData } = await supabase
            .from("marks")
            .select("*")
            .eq("student_id", studentId);

        // Fetch Homework Status joined with Homework
        const { data: hwStatusData } = await supabase
            .from("hw_status")
            .select("status, hw_id, homework(subject, date, task, class)")
            .eq("student_id", studentId);

        // Fetch CAS from cas_student_portfolio_log
        const { data: casData } = await supabase
            .from("cas_student_portfolio_log")
            .select("*")
            .eq("student_id", studentId);

        const stats = aggregateStudentData(student, attData || [], marksData || [], hwStatusData || [], casData || [], reportType, period);

        toast("Sending prompt to Zhipu GLM AI model...", 3000);

        const prompt = buildGLMPrompt(student, stats, reportType, period);
        const markdownReport = await callGLMAPI(prompt);

        showAIReportModal(student, reportType, period, stats, markdownReport);

    } catch (err) {
        console.error("Direct AI Report Error:", err);
        toast(`Error generating report: ${err.message || err}`, 5000);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalText;
            if (window.lucide) window.lucide.createIcons();
        }
    }
}
window.generateDirectAIReport = generateDirectAIReport;

// Automatically initialize controls when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
    initAIReportControls();
});
