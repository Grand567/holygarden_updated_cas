// portfolio-core.js
import { toast, escapeHtml, getLocalToday } from "./shared.js";

// Lazy Supabase getter - resolves at call-time to avoid race condition on load
const supabase = new Proxy({}, {
    get: (_, prop) => {
        const client = window.supabaseClient || window.supabaseInstance || window.supabase;
        if (!client || !client[prop]) throw new Error('Supabase client not initialized yet');
        return typeof client[prop] === 'function' ? client[prop].bind(client) : client[prop];
    }
});

// ===== AI ACTIVITY GENERATOR FOR PORTFOLIO & CAS =====
window._aiActivitiesCache = {};

window.getAvailableSubjectsForClass = function(cls) {
    const isPrePrimary = /PG|NURSERY|LKG|UKG/i.test(cls);
    const isLowerPrimary = /CLASS\s*[1-3]|GRADE\s*[1-3]/i.test(cls);
    const isUpperPrimary = /CLASS\s*[4-5]|GRADE\s*[4-5]/i.test(cls);
    const nepali = "\u0928\u0947\u092a\u093e\u0932\u0940 (Nepali)";
    const ganit = "Mathematics (\u0917\u0923\u093f\u0924)";
    const localSub = "Local Subject (\u0938\u094d\u0925\u093e\u0928\u0940\u092f \u0935\u093f\u0937\u092f)";
    if (isPrePrimary) {
        return [
            "Language & Literacy (English)",
            "\u092d\u093e\u0937\u093e \u0924\u0925\u093e \u0938\u093e\u0915\u094d\u0937\u0930\u0924\u093e (\u0928\u0947\u092a\u093e\u0932\u0940)",
            "Mathematics & Early Numeracy",
            "Sensory, Science & Surroundings",
            "Creative Arts, Tracing & Motor Skills"
        ];
    }
    if (isLowerPrimary) {
        return [nepali, "English", ganit, "\u0939\u093e\u092e\u094d\u0930\u094b \u0938\u0947\u0930\u094b\u092b\u0947\u0930\u094b (Our Surroundings)", "Health, Physical & Creative Arts", localSub];
    }
    if (isUpperPrimary) {
        return [nepali, "English", ganit, "Science & Technology (\u0935\u093f\u091c\u094d\u091e\u093e\u0928 \u0924\u0925\u093e \u092a\u094d\u0930\u0935\u093f\u0927\u093f)", "\u0938\u093e\u092e\u093e\u091c\u093f\u0915 \u0905\u0927\u094d\u092f\u092f\u0928 (Social Studies)", "Health, Physical & Creative Arts", localSub];
    }
    return [nepali, "English", ganit, "Science & Technology (\u0935\u093f\u091c\u094d\u091e\u093e\u0928 \u0924\u0925\u093e \u092a\u094d\u0930\u0935\u093f\u0927\u093f)", "\u0938\u093e\u092e\u093e\u091c\u093f\u0915 \u0905\u0927\u094d\u092f\u092f\u0928 (Social Studies)", "\u0939\u093e\u092e\u094d\u0930\u094b \u0938\u0947\u0930\u094b\u092b\u0947\u0930\u094b (Our Surroundings)", "Health, Physical & Creative Arts", localSub];
};

function _resolveWorksheetSubjectKey(sub) {
    const nep = "\u0928\u0947\u092a\u093e\u0932\u0940";
    const sero = "\u0939\u093e\u092e\u094d\u0930\u094b \u0938\u0947\u0930\u094b\u092b\u0947\u0930\u094b";
    const sam = "\u0938\u093e\u092e\u093e\u091c\u093f\u0915 \u0905\u0927\u094d\u092f\u092f\u0928";
    const map = {
        "Nepali": nep, [nep]: nep, [nep + " (Nepali)"]: nep,
        "English": "English", "Language & Literacy (English)": "English",
        ["\u092d\u093e\u0937\u093e \u0924\u0925\u093e \u0938\u093e\u0915\u094d\u0937\u0930\u0924\u093e (\u0928\u0947\u092a\u093e\u0932\u0940)"]: nep,
        "Mathematics": "Mathematics", "Math": "Mathematics", "\u0917\u0923\u093f\u0924": "Mathematics",
        "Mathematics (\u0917\u0923\u093f\u0924)": "Mathematics", "Mathematics & Early Numeracy": "Mathematics",
        "Science & Technology": "Science & Technology", "Science": "Science & Technology",
        "\u0935\u093f\u091c\u094d\u091e\u093e\u0928 \u0924\u0925\u093e \u092a\u094d\u0930\u0935\u093f\u0927\u093f": "Science & Technology",
        "Science & Technology (\u0935\u093f\u091c\u094d\u091e\u093e\u0928 \u0924\u0925\u093e \u092a\u094d\u0930\u0935\u093f\u0927\u093f)": "Science & Technology",
        "Social Studies": sam, [sam]: sam, [sam + " (Social Studies)"]: sam,
        [sero]: sero, "Serophero": sero, [sero + " (Our Surroundings)"]: sero, "Sensory, Science & Surroundings": sero,
        "Health & Physical": "Health, Physical & Creative Arts", "Health, Physical & Creative Arts": "Health, Physical & Creative Arts", "Creative Arts, Tracing & Motor Skills": "Health, Physical & Creative Arts",
        "Local Subject": "Local Subject", "Local Subject (\u0938\u094d\u0925\u093e\u0928\u0940\u092f \u0935\u093f\u0937\u092f)": "Local Subject"
    };
    return map[sub] || sub;
}

window.getAvailableThemesForClassAndSubject = function(cls, sub) {
    if (/PG|NURSERY|LKG|UKG/i.test(cls)) {
        return [
            "\u092e \u0930 \u092e\u0947\u0930\u094b \u0936\u0930\u0940\u0930 (My Body & Senses)",
            "\u092e\u0947\u0930\u094b \u092a\u0930\u093f\u0935\u093e\u0930 \u0930 \u0918\u0930 (My Family & Home)",
            "\u0939\u093e\u092e\u094d\u0930\u094b \u0935\u093e\u0924\u093e\u0935\u0930\u0923 \u0930 \u092a\u094d\u0930\u0915\u0943\u0924\u093f (Nature & Surroundings)",
            "\u091c\u0928\u093e\u0935\u0930 \u0930 \u091a\u0930\u093e\u0939\u0930\u0942 (Animals & Birds)",
            "\u092b\u0932\u092b\u0942\u0932 \u0930 \u0924\u0930\u0915\u093e\u0930\u0940\u0939\u0930\u0942 (Fruits & Vegetables)",
            "\u0930\u0902\u0917 \u0930 \u0906\u0915\u093e\u0930\u0939\u0930\u0942 (Colors & Shapes)",
            "\u0938\u0935\u093e\u0930\u0940 \u0938\u093e\u0927\u0928 \u0930 \u0938\u0941\u0930\u0915\u094d\u0937\u093e (Transport & Safety)",
            "\u0930\u093e\u092e\u094d\u0930\u093e \u092c\u093e\u0928\u0940 \u0930 \u0938\u0930\u0938\u092b\u093e\u0907 (Good Habits & Hygiene)",
            "\u090b\u0924\u0941 \u0930 \u092e\u094c\u0938\u092e (Seasons & Weather)"
        ];
    }
    const sKey = _resolveWorksheetSubjectKey(sub);
    const gNum = (cls.match(/\d+/)?.[0]) || "";
    const cKey = gNum ? `Class ${gNum}` : cls;
    if (window.CAS_CONFIG?.subjects?.[sKey]?.[cKey]?.themes) return window.CAS_CONFIG.subjects[sKey][cKey].themes;
    if (window.CAS_CONFIG?.subjects?.[sKey]?.themes) return window.CAS_CONFIG.subjects[sKey].themes;
    return /English|Math|Science/i.test(sub) ? (window.PORTFOLIO_THEMES_EN || []) : (window.PORTFOLIO_THEMES || []);
};

window.getAvailableCriteriaForClassAndSubject = function(cls, sub, selectedTheme) {
    const sKey = _resolveWorksheetSubjectKey(sub);
    const gNum = (cls.match(/\d+/)?.[0]) || "";
    const cKey = gNum ? `Class ${gNum}` : cls;
    const conf = window.CAS_CONFIG?.subjects?.[sKey]?.[cKey] || window.CAS_CONFIG?.subjects?.[sKey];
    if (!conf || !Array.isArray(conf.criteria)) return [];
    const normTheme = (selectedTheme || "").trim().toLowerCase();
    if (!normTheme) return conf.criteria;
    return conf.criteria.filter(c => {
        const cTheme = (c.theme || "").trim().toLowerCase();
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

    const currentSub = subSel.value;
    const availableSubs = window.getAvailableSubjectsForClass(cls);
    const subHtml = availableSubs.map(s => `<option value="${escapeHtml(s)}" ${s === currentSub ? "selected" : ""}>${escapeHtml(s)}</option>`).join("");
    if (subSel.innerHTML !== subHtml && !availableSubs.includes(currentSub)) subSel.innerHTML = subHtml;

    const sub = subSel.value;
    const themes = window.getAvailableThemesForClassAndSubject(cls, sub);
    themeList.innerHTML = themes.map(t => `<option value="${escapeHtml(typeof t === "string" ? t : (t.id || ""))}">`).join("");

    const criteria = window.getAvailableCriteriaForClassAndSubject(cls, sub, (themeInput.value || "").trim());
    let objHtml = '<option value="">-- Choose CDC Competency / Learning Objective --</option>';
    criteria.forEach(c => {
        const code = c.code ? `[${c.code}] ` : "";
        const title = c.title || (c.desc ? c.desc.split("\n")[0] : "");
        const desc = c.desc || c.title || "";
        if (desc) objHtml += `<option value="${escapeHtml(desc)}">${escapeHtml(code + title)}</option>`;
    });
    objSelect.innerHTML = objHtml;
};

window.openWorksheetModal = function(cls, subject, theme, studentName) {
    if (typeof window.openModal !== "function") {
        toast("Modal viewer is unavailable.");
        return;
    }
    const classOptions = ["PG", "Nursery", "LKG", "UKG", "Class 1", "Class 2", "Class 3", "Class 4", "Class 5"];
    let defaultCls = cls || (window.PORTFOLIO_STATE?.currentClass || "Class 1");
    if (defaultCls.match(/grade\s*(\d)/i)) {
        defaultCls = `Class ${defaultCls.match(/grade\s*(\d)/i)[1]}`;
    }

    const defaultTheme = theme || (window.PORTFOLIO_STATE?.currentTheme || "");
    let defaultStudent = studentName || "";
    if (!defaultStudent && window.PORTFOLIO_STATE?.currentStudent) {
        const sObj = (window.state?.students || window.allStudents || []).find(s => String(s.id) === String(window.PORTFOLIO_STATE.currentStudent));
        if (sObj) defaultStudent = sObj.name || sObj.full_name || "";
    }

    const classHtml = classOptions.map(c => `<option value="${c}" ${c.toLowerCase() === defaultCls.toLowerCase() ? "selected" : ""}>${c}</option>`).join("");

    window.openModal(`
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
                <select class="form-input" id="ws-class" onchange="window.updateWorksheetDatalists()" style="font-weight:600;">${classHtml}</select>
            </div>
            <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" style="font-size:0.8rem; font-weight:700;">Subject</label>
                <select class="form-input" id="ws-sub" onchange="window.updateWorksheetDatalists()" style="font-weight:600;"></select>
            </div>
        </div>

        <div class="form-group" style="margin-bottom:0.75rem;">
            <label class="form-label" style="font-size:0.8rem; font-weight:700;">CDC Theme / Topic</label>
            <input type="text" class="form-input" id="ws-theme" list="ws-theme-list" value="${escapeHtml(defaultTheme)}" placeholder="e.g. Our Environment / Living Things" oninput="window.updateWorksheetDatalists()">
            <datalist id="ws-theme-list"></datalist>
        </div>

        <div class="form-group" style="margin-bottom:0.75rem;">
            <label class="form-label" style="display:flex; justify-content:space-between; align-items:center; font-size:0.8rem; font-weight:700;">
                <span>Learning Competency / Objective</span>
                <select id="ws-obj-select" style="max-width:55%; padding:3px 6px; font-size:0.72rem; border-radius:6px; border:1px solid #cbd5e1; background:#f8fafc;" onchange="if(this.value) document.getElementById('ws-obj').value = this.value;">
                    <option value="">-- Choose CDC Competency --</option>
                </select>
            </label>
            <textarea class="form-input" id="ws-obj" style="height:60px; font-size:0.8rem; line-height:1.4;" placeholder="Describe what the student should learn or practice"></textarea>
        </div>

        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:0.75rem; margin-bottom:0.75rem;">
            <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" style="font-size:0.8rem; font-weight:700;">Worksheet Focus / Style</label>
                <select class="form-input" id="ws-type" style="font-size:0.8rem;">
                    <option value="Comprehensive Assessment (Mixed Sections)">Comprehensive Assessment (Mixed Sections)</option>
                    <option value="Tracing, Handwriting & Phonics">Tracing, Handwriting &amp; Phonics (PG - Class 2)</option>
                    <option value="Vocabulary, Matching & Grammar Drill">Vocabulary, Matching &amp; Grammar</option>
                    <option value="Maths & Calculation Grid">Maths &amp; Calculation Grid</option>
                    <option value="Science, Nature & Observation">Science, Nature &amp; Diagram Inquiry</option>
                    <option value="Reading Comprehension & Creative Writing">Reading Comprehension &amp; Writing</option>
                </select>
            </div>
            <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" style="font-size:0.8rem; font-weight:700;">Difficulty / Level</label>
                <select class="form-input" id="ws-difficulty" style="font-size:0.8rem;">
                    <option value="Grade Level (Standard)">Grade Level (Standard)</option>
                    <option value="Foundational (Remedial)">Foundational (Remedial)</option>
                    <option value="Advanced Challenge">Advanced Challenge</option>
                </select>
            </div>
        </div>

        <div class="form-group" style="margin-bottom:1rem;">
            <label class="form-label" style="font-size:0.8rem; font-weight:700;">Student Name (Optional - For personalized remedial sheet)</label>
            <input type="text" class="form-input" id="ws-student-name" value="${escapeHtml(defaultStudent)}" placeholder="Leave blank for whole class or enter student name">
        </div>

        <details style="margin-bottom:1rem; font-size:0.75rem;">
            <summary style="cursor:pointer; font-weight:700; color:var(--primary); display:flex; align-items:center; gap:4px;">
                Optional: AI Cloud Key (Gemini API Key)
            </summary>
            <div style="margin-top:0.4rem; padding:0.6rem; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px;">
                <label style="font-size:0.72rem; font-weight:700; display:block; margin-bottom:3px; color:#1e293b;">Gemini API Key (Google AI Studio):</label>
                <input type="text" id="ws-api-key" class="form-input" style="font-size:0.75rem; padding:0.35rem;" placeholder="Paste Gemini API Key (e.g. AIza...)" value="${escapeHtml(localStorage.getItem("gemini_key_override") || "")}" oninput="localStorage.setItem('gemini_key_override', this.value.trim())">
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

    setTimeout(() => {
        window.updateWorksheetDatalists();
        if (subject) {
            const subSel = document.getElementById("ws-sub");
            if (subSel && Array.from(subSel.options).some(o => o.value === subject)) {
                subSel.value = subject;
                window.updateWorksheetDatalists();
            }
        }
    }, 50);
    if (window.lucide) window.lucide.createIcons();
};

window.triggerGenerateWorksheet = async function(event) {
    const cls = document.getElementById("ws-class")?.value || "Class 1";
    const sub = document.getElementById("ws-sub")?.value || "Nepali";
    const theme = document.getElementById("ws-theme")?.value || "";
    const obj = document.getElementById("ws-obj")?.value || "";
    const wsType = document.getElementById("ws-type")?.value || "Comprehensive Assessment";
    const difficulty = document.getElementById("ws-difficulty")?.value || "Standard";
    const studentName = document.getElementById("ws-student-name")?.value || "";

    if (!theme && !obj) {
        toast("Please enter either a Theme or a Learning Objective.");
        return;
    }

    const btn = event.currentTarget;
    const oldHtml = btn.innerHTML;
    btn.innerHTML = '<span class="spinner" style="width:14px;height:14px;border-width:2px;display:inline-block;margin-right:6px;"></span> Generating Sound Worksheet...';
    btn.disabled = true;

    const schoolName = localStorage.getItem("license_school_name") || "HOLY GARDEN ENGLISH SECONDARY SCHOOL";
    const worksheetOptions = {
        cls, sub,
        theme: theme || obj || "General Practice",
        obj: obj || `Develop essential subject understanding and competencies for ${cls} on topic: ${theme}`,
        wsType, difficulty, studentName, schoolName
    };

    let success = false;
    let htmlStr = "";
    const geminiKey = (() => {
        try {
            const inputKey = document.getElementById("ws-api-key")?.value?.trim();
            if (inputKey && inputKey.length > 10) return inputKey;
            const override = localStorage.getItem("gemini_key_override");
            if (override && override.length > 10) return override;
        } catch (_) {}
        return typeof window.getActiveGeminiKey === "function" ? window.getActiveGeminiKey() : "";
    })();

    const prompt = typeof window.buildSoundWorksheetPrompt === "function" ? window.buildSoundWorksheetPrompt(worksheetOptions) : "";
    if (geminiKey && prompt) {
        for (const gModel of ["gemini-2.0-flash", "gemini-1.5-flash"]) {
            try {
                const gResp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${gModel}:generateContent?key=${geminiKey}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.6, maxOutputTokens: 3500 } })
                });
                if (gResp.ok) {
                    const gData = await gResp.json();
                    htmlStr = gData.candidates?.[0]?.content?.parts?.[0]?.text || "";
                    if (htmlStr && htmlStr.length > 100) {
                        success = true;
                        break;
                    }
                }
            } catch (gErr) {
                console.warn(`Gemini ${gModel} failed:`, gErr);
            }
        }
    }

    if (!success || !htmlStr) {
        htmlStr = window.generateLocalSoundWorksheet(worksheetOptions);
    }

    try {
        htmlStr = htmlStr.replace(/```html/gi, "").replace(/```/g, "").trim();
        const previewEl = document.getElementById("ws-preview");
        const containerEl = document.getElementById("ws-preview-container");
        if (previewEl && containerEl) {
            previewEl.innerHTML = htmlStr;
            containerEl.style.display = "block";
            window._latestWorksheetHTML = htmlStr;
            if (typeof containerEl.scrollIntoView === "function") containerEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        if (window.lucide) window.lucide.createIcons();
        toast("Sound A4 Worksheet generated successfully!", 3000);
    } catch (e) {
        console.error("Worksheet generation error:", e);
        toast("Failed to render worksheet: " + e.message);
    } finally {
        btn.innerHTML = oldHtml;
        btn.disabled = false;
    }
};

window.printWorksheet = function() {
    const html = window._latestWorksheetHTML;
    if (!html) { toast("Please generate a worksheet first."); return; }
    const printWin = window.open("", "_blank");
    if (!printWin) { toast("Popup blocked! Please allow popups to print."); return; }
    printWin.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Print Worksheet - Holy Garden EMIS</title><style>@page{size:A4 portrait;margin:10mm 12mm;}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}body{margin:0;padding:0;font-family:Inter,Mukta,Arial,sans-serif;background:#fff;color:#0f172a;}</style></head><body>${html}</body></html>`);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => { printWin.print(); printWin.close(); }, 600);
};

window.exportWorksheetToWord = function() {
    const htmlContent = window._latestWorksheetHTML;
    if (!htmlContent) { toast("Please generate a worksheet first."); return; }
    const cls = (document.getElementById("ws-class")?.value || "Class").replace(/[^a-zA-Z0-9]/g, "_");
    const sub = (document.getElementById("ws-sub")?.value || "Subject").replace(/[^a-zA-Z0-9]/g, "_");
    const filename = `Worksheet_${cls}_${sub}.doc`;
    const sourceHTML = "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'><head><meta charset='utf-8'><title>Worksheet</title></head><body>" + htmlContent + "</body></html>";
    const blob = new Blob(["\ufeff", sourceHTML], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => { document.body.removeChild(link); URL.revokeObjectURL(url); }, 100);
    toast(`Downloaded ${filename}`);
};

window.buildSoundWorksheetPrompt = function({ cls, sub, theme, obj, difficulty, duration, studentName, schoolName }) {
    const isPrePrimary = /PG|NURSERY|LKG|UKG/i.test(cls);
    const isNepaliMedium = /\u0928\u0947\u092a\u093e\u0932\u0940|\u0938\u0947\u0930\u094b\u092b\u0947\u0930\u094b|\u0938\u093e\u092e\u093e\u091c\u093f\u0915|\u0938\u094d\u0925\u093e\u0928\u0940\u092f/i.test(sub);
    const lang = isNepaliMedium ? "Nepali (Devanagari script)" : "English";
    const estimatedDuration = duration || (isPrePrimary ? "20-25 minutes" : "35-45 minutes");

    return `Act as an expert curriculum designer and educator in Nepal. Create a print-ready, engaging, pedagogically sound A4 worksheet based on the following specifications:

Grade/Class Level: ${cls} (Student Age Band: ${isPrePrimary ? "Pre-Primary / Early Childhood (3-6 yrs)" : "Primary School (6-11 yrs)"})
Subject: ${sub}
Theme/Topic: ${theme}
Target Learning Outcomes:
${obj}
Target Duration: ${estimatedDuration}
Difficulty Level: ${difficulty || "Grade Level (Standard)"}
${studentName ? `Individual Student Focus: ${studentName}` : ""}
Language: ${lang}

Worksheet Structure & Question Progression:
${isPrePrimary ? `
For Pre-Primary / Early Childhood (${cls}):
- Section A: Visual Tracing & Letter/Number Formation [Large dotted guides, big boxes]
- Section B: Picture-to-Word / Object Matching (2 Columns with connect dots)
- Section C: "Circle the Correct Shape / Picture" or "Count & Color"
- Section D: Creative Drawing & Fine Motor Frame
- Section E: 4-Star CDC Evaluation Stamp
` : `
For Primary (${cls}):
Part A: Knowledge & Recall: 4-5 Multiple Choice or Fill-in-the-Blank questions [1 mark each].
Part B: Conceptual Understanding: 2-3 short-answer explanation or labeling prompts with dotted lines [2 marks each].
Part C: Application & Critical Thinking: 1 scenario-based problem or diagram analysis [3-4 marks].
Part D: Extension / Bonus: 1 open-ended creative inquiry question [2 bonus marks].
Part E: Official CDC Continuous Assessment System (CAS) 4-Level Evaluation Rubric (Levels 1-4, Teacher Signature, Date, Remarks).
Part F: Worked Answer Key & Scoring Guide.
`}

Formatting & Design Guidelines:
- Output ONLY clean raw HTML with inline CSS. NO markdown fences.
- Outer container max-width 760px, border 2px solid #0f172a, School Header "${schoolName}", Banner "${theme.toUpperCase()} - ${sub.toUpperCase()} WORKSHEET", Metadata Bar (Time: ${estimatedDuration}, Total Marks: 20), Student Header (Name: ${studentName || "________________"}), clear point values, ruled dotted lines.
${isNepaliMedium ? "- ALL instructions, questions, rubrics, and answer keys MUST be in fluent Nepali (Devanagari script)." : "- ALL instructions and questions MUST be in clear, academic, age-appropriate English."}
Output raw HTML now.`;
};

window.generateLocalSoundWorksheet = function({ cls, sub, theme, obj, difficulty, studentName, schoolName }) {
    const isPrePrimary = /PG|NURSERY|LKG|UKG/i.test(cls);
    const safeTheme = theme || "General Practice";
    const safeObj = obj || "Essential subject competencies and understanding";
    const dateToday = typeof getLocalToday === "function" ? getLocalToday() : new Date().toISOString().substring(0, 10);
    const estimatedDuration = isPrePrimary ? "20-25 Minutes" : "35-45 Minutes";

    const headerHtml = `
        <div style="text-align:center; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:10px;">
            <h1 style="margin:0; font-size:18px; font-weight:800; text-transform:uppercase; letter-spacing:0.5px; color:#0f172a;">${escapeHtml(schoolName)}</h1>
            <p style="margin:2px 0 0 0; font-size:11px; color:#64748b; font-weight:600;">Byasi, Bhaktapur-2 | ${isPrePrimary ? "Early Childhood Care &amp; Education (ECCE)" : "Continuous Assessment System (CAS)"} Portfolio Record</p>
            <div style="background:#0f172a; color:#ffffff; padding:6px 12px; font-weight:700; font-size:13px; text-align:center; margin:8px auto; border-radius:4px; max-width:90%; text-transform:uppercase;">
                ${escapeHtml(safeTheme)} - ${escapeHtml(sub)} WORKSHEET
            </div>
        </div>
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; font-size:12px; font-weight:700; border-bottom:1.5px solid #0f172a; margin-bottom:10px; background:#f8fafc; border-radius:4px; padding:6px 10px;">
            <span><strong>Class:</strong> ${escapeHtml(cls)}</span>
            <span><strong>Subject:</strong> ${escapeHtml(sub)}</span>
            <span><strong>Time:</strong> ${estimatedDuration}</span>
            <span><strong>${isPrePrimary ? "Date" : "Full Marks"}:</strong> ${isPrePrimary ? escapeHtml(dateToday) : "20"}</span>
        </div>
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; font-size:12px; padding:6px 0; border-bottom:1px dashed #94a3b8; margin-bottom:14px;">
            <span><strong>Student Name:</strong> ${escapeHtml(studentName || "__________________________________________")}</span>
            <span><strong>Roll No.:</strong> _________</span>
            <span><strong>${isPrePrimary ? "Level" : "Date"}:</strong> ${escapeHtml(isPrePrimary ? (difficulty || "Standard") : dateToday)}</span>
        </div>
        <div style="background:#eff6ff; border-left:4px solid #3b82f6; padding:8px 12px; border-radius:4px; margin-bottom:14px; font-size:12px;">
            <strong>Target Learning Outcome:</strong> ${escapeHtml(safeObj)}
        </div>
    `;

    if (isPrePrimary) {
        return `<div style="max-width:760px; margin:0 auto; padding:22px; font-family:Inter,Mukta,Arial,sans-serif; color:#0f172a; background:#ffffff; border:2px solid #0f172a; border-radius:8px; line-height:1.5; box-sizing:border-box;">
            ${headerHtml}
            <div style="margin-bottom:16px;">
                <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px;">1. Trace and complete the dotted patterns below: [4 Marks]</h3>
                <div style="display:grid; grid-template-columns: repeat(4, 1fr); gap:10px; text-align:center; margin-top:8px;">
                    <div style="border:2px dashed #94a3b8; border-radius:8px; padding:12px 6px; font-size:24px; font-weight:800; color:#475569;">\u0915 . . .</div>
                    <div style="border:2px dashed #94a3b8; border-radius:8px; padding:12px 6px; font-size:24px; font-weight:800; color:#475569;">\u0916 . . .</div>
                    <div style="border:2px dashed #94a3b8; border-radius:8px; padding:12px 6px; font-size:24px; font-weight:800; color:#475569;">1 . . .</div>
                    <div style="border:2px dashed #94a3b8; border-radius:8px; padding:12px 6px; font-size:24px; font-weight:800; color:#475569;">2 . . .</div>
                </div>
            </div>
            <div style="margin-bottom:16px;">
                <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px;">2. Match the following pairs with lines: [4 Marks]</h3>
                <table style="width:100%; border-collapse:collapse; font-size:13px; margin-top:6px;">
                    <tr><td style="padding:8px 12px; width:45%; border:1px solid #cbd5e1; font-weight:700;">Eyes &bull;</td><td style="padding:8px 12px; width:45%; border:1px solid #cbd5e1; font-weight:700;">&bull; Hearing sounds</td></tr>
                    <tr><td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">Ears &bull;</td><td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">&bull; Seeing shapes &amp; colors</td></tr>
                    <tr><td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">Nose &bull;</td><td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">&bull; Writing &amp; holding</td></tr>
                    <tr><td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">Hands &bull;</td><td style="padding:8px 12px; border:1px solid #cbd5e1; font-weight:700;">&bull; Smelling flowers</td></tr>
                </table>
            </div>
            <div style="margin-bottom:16px;">
                <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px;">3. Draw and color neatly inside the box: [4 Marks]</h3>
                <div style="border:2px dashed #0f172a; border-radius:8px; height:120px; display:flex; align-items:center; justify-content:center; color:#94a3b8; font-size:12px; background:#fafafa;">[ Draw and Color Here ]</div>
            </div>
            <div style="margin-top:14px; padding:10px; border:1.5px solid #0f172a; border-radius:6px; background:#f8fafc; font-size:11px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                <strong>Teacher Evaluation:</strong>
                <span>[ ] Level 1 (Emerging)</span><span>[ ] Level 2 (Developing)</span><span>[ ] Level 3 (Proficient)</span><span>[ ] Level 4 (Advanced)</span>
                <span><strong>Sign:</strong> ______________</span>
            </div>
        </div>`;
    }

    return `<div style="max-width:760px; margin:0 auto; padding:22px; font-family:Inter,Mukta,Arial,sans-serif; color:#0f172a; background:#ffffff; border:2px solid #0f172a; border-radius:8px; line-height:1.5; box-sizing:border-box;">
        ${headerHtml}
        <div style="margin-bottom:16px;">
            <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px; display:flex; justify-content:space-between;">
                <span>Part A: Knowledge &amp; Recall</span><span>[5 Marks]</span>
            </h3>
            <div style="background:#fefce8; border:1px solid #fef08a; padding:6px 10px; border-radius:4px; font-size:11px; margin-bottom:8px; font-weight:600;">
                Word Bank: [ Clean, Hands, Exercise, Green Vegetables, Water ]
            </div>
            <ol style="margin:0; padding-left:20px; font-size:12.5px; line-height:1.8;">
                <li>Always wash your ____________ with soap before and after eating. [1]</li>
                <li>We should drink plenty of clean ____________ every day. [1]</li>
                <li>Daily ____________ keeps our body strong and active. [1]</li>
                <li>Eating ____________ helps keep our eyes and body healthy. [1]</li>
                <li>Keep your home and school surroundings ____________. [1]</li>
            </ol>
        </div>
        <div style="margin-bottom:16px;">
            <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px; display:flex; justify-content:space-between;">
                <span>Part B: Conceptual Understanding</span><span>[6 Marks]</span>
            </h3>
            <p style="margin:0 0 3px 0; font-size:12.5px; font-weight:700;">1. Why is personal hygiene important in daily life? Write two reasons. [2]</p>
            <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
            <div style="border-bottom:1px dotted #94a3b8; height:22px; margin-bottom:10px;"></div>
            <p style="margin:0 0 3px 0; font-size:12.5px; font-weight:700;">2. Give two examples each of healthy food and junk food. [2]</p>
            <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
            <div style="border-bottom:1px dotted #94a3b8; height:22px; margin-bottom:10px;"></div>
            <p style="margin:0 0 3px 0; font-size:12.5px; font-weight:700;">3. List two ways you can help keep your environment clean. [2]</p>
            <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
            <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
        </div>
        <div style="margin-bottom:16px;">
            <h3 style="font-size:13px; font-weight:800; color:#1e3a8a; margin:0 0 8px 0; background:#f1f5f9; padding:5px 8px; border-radius:4px; display:flex; justify-content:space-between;">
                <span>Part C &amp; D: Application &amp; Creative Inquiry</span><span>[9 Marks]</span>
            </h3>
            <p style="margin:0 0 4px 0; font-size:12.5px; font-weight:700;">Explain how this topic applies to your daily life at home or school and write a short 2-line slogan on "${escapeHtml(safeTheme)}". [5+4]</p>
            <div style="border-bottom:1px dotted #94a3b8; height:24px;"></div>
            <div style="border-bottom:1px dotted #94a3b8; height:24px;"></div>
            <div style="border-bottom:1px dotted #94a3b8; height:24px;"></div>
        </div>
        <div style="margin-top:14px; padding:10px; border:1.5px solid #0f172a; border-radius:6px; background:#f8fafc; font-size:11px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
            <strong>Teacher CAS Rubric:</strong>
            <span>[ ] Level 1</span><span>[ ] Level 2</span><span>[ ] Level 3</span><span>[ ] Level 4</span>
            <span><strong>Teacher Sign:</strong> ______________</span>
        </div>
    </div>`;
};

window.copyWorksheetHTML = function() {
    const html = window._latestWorksheetHTML;
    if (!html) { toast("No worksheet to copy."); return; }
    navigator.clipboard.writeText(html).then(() => toast("Worksheet HTML copied to clipboard!")).catch(() => toast("Failed to copy to clipboard."));
};

window.PORTFOLIO_STATE = {
    activeTab: 'health',
    currentClass: '',
    currentStudent: '',
    currentSubject: '',
    currentTheme: '',
    portfolioProfile: null,
    artifacts: [],
    evaluations: []
};

window.PORTFOLIO_THEMES = [
    "म र मेरो परिवार",
    "मेरो दैनिक जीवन",
    "हाम्रो समुदाय",
    "हाम्रो विद्यालय",
    "हाम्रो वातावरण",
    "मेरो सिर्जना",
    "हाम्रो संस्कृति",
    "सञ्चार प्रविधि र बजार",
    "Others"
];

window.PORTFOLIO_THEMES_EN = [
    "Me and My Family",
    "My Daily Life",
    "Our Community",
    "Our School",
    "Our Environment",
    "My Creation",
    "Our Culture",
    "Communication Technology and Market",
    "Others"
];

window.updatePortfolioThemesDropdown = function() {
    const classSel = document.getElementById("port-class");
    const subjSel = document.getElementById("port-subject");
    const themeSel = document.getElementById("port-theme");
    
    if (!classSel || !subjSel || !themeSel) return;
    
    const cls = classSel.value;
    const subject = subjSel.value;
    
    const gradeMatch = cls.match(/grade\s*(\d)/i) || cls.match(/class\s*(\d)/i);
    const gradeKey = gradeMatch ? gradeMatch[1] : null;
    
    let themes = [];
    
    if (subject) {
        const subjMap = { 
            "Nepali": "नेपाली", 
            "English": "English", 
            "Math": "Mathematics", 
            "Serophero": "हाम्रो सेरोफेरो", 
            "Social Studies": "सामाजिक अध्ययन", 
            "Science & Technology": "Science & Technology", 
            "Health & Physical": "Health, Physical & Creative Arts", 
            "Local Subject": "Local Subject" 
        };
        const sKey = subjMap[subject] || subject;
        const targetClass = gradeKey ? `Class ${gradeKey}` : cls;
        if (window.CAS_CONFIG && window.CAS_CONFIG.subjects && window.CAS_CONFIG.subjects[sKey] && window.CAS_CONFIG.subjects[sKey][targetClass] && window.CAS_CONFIG.subjects[sKey][targetClass].themes) {
            themes = window.CAS_CONFIG.subjects[sKey][targetClass].themes;
        }
    }
    
    if (!themes || themes.length === 0) {
        const useEn = (subject === 'English' || subject === 'Math' || subject === 'Science & Technology');
        themes = useEn ? window.PORTFOLIO_THEMES_EN : window.PORTFOLIO_THEMES;
    }
    
    const currentTheme = window.PORTFOLIO_STATE.currentTheme || themeSel.value;
    themeSel.innerHTML = '<option value="">-- Theme --</option>' + themes.map(t => `<option value="${t}" ${t===currentTheme?'selected':''}>${t}</option>`).join('');
    
    const artThemeSel = document.getElementById("art-theme");
    if (artThemeSel) {
        artThemeSel.innerHTML = themes.map(t => `<option value="${t}">${t}</option>`).join('');
    }
};


window.initPortfoliosView = async function() {
    // Populate classes
    const tAsgn = window.getTeacherAssignments();
    const allCls = tAsgn.isAdmin ? window.CLASS_OPTIONS : (tAsgn.assignments || []).map(a => a.className);
    const validCls = allCls.filter(c => c.match(/grade\s*[1-5]$/i) || c.match(/^class\s*[1-5]$/i) || ["PG", "Nursery", "LKG", "UKG"].includes(c));
    
    const classSel = document.getElementById("port-class");
    if (classSel) {
        classSel.innerHTML = '<option value="">-- Class --</option>' + validCls.map(c => `<option value="${c}">${c}</option>`).join('');
    }
    
    // Populate Subjects (will be populated dynamically by onPortfolioClassChange)
    const subjSel = document.getElementById("port-subject");
    if (subjSel) {
        subjSel.innerHTML = '<option value="">-- Subject --</option>';
    }
    
    window.updatePortfolioThemesDropdown();
    
    window.switchPortfolioTab('health');
};

window.switchPortfolioTab = function(tab) {
    window.PORTFOLIO_STATE.activeTab = tab;
    
    ['health', 'attendance', 'artifacts', 'evals', 'summary'].forEach(t => {
        const el = document.getElementById(`tab-port-${t}`);
        if(el) {
            if(t === tab) {
                el.classList.add('active');
                el.style.borderBottom = '2px solid var(--primary)';
                el.style.color = 'var(--primary)';
                el.style.fontWeight = '700';
            } else {
                el.classList.remove('active');
                el.style.borderBottom = 'none';
                el.style.color = 'var(--text-muted)';
                el.style.fontWeight = '500';
            }
        }
    });

    const filters = document.getElementById("port-eval-filters");
    if (filters) {
        filters.style.display = (tab === 'evals' || tab === 'artifacts') ? 'flex' : 'none';
        if(tab === 'artifacts' || tab === 'evals') {
            // Always show subject dropdown for all classes (UKG, Grade 1-5 all need subject selection)
            const subjEl = document.getElementById("port-subject");
            if (subjEl) subjEl.style.display = 'block';
        }
    }

    window.loadPortfolioData();
};

window.onPortfolioClassChange = async function() {
    const cls = document.getElementById("port-class").value;
    window.PORTFOLIO_STATE.currentClass = cls;
    
    const subjSel = document.getElementById("port-subject");
    if (subjSel) {
        const gradeMatch = cls ? (cls.match(/grade\s*(\d)/i) || cls.match(/class\s*(\d)/i)) : null;
        const gradeKey = gradeMatch ? gradeMatch[1] : null;
        const isClass45 = gradeKey === '4' || gradeKey === '5';
        const currentSubj = subjSel.value;
        
        let subjects = [];
        if (cls) {
            const tAsgn = typeof window.getTeacherAssignments === 'function' ? window.getTeacherAssignments() : null;
            
            if (tAsgn && tAsgn.isAdmin) {
                // Admin sees all subjects for the class
                if (isClass45) {
                    subjects = ["Nepali", "English", "Math", "Science & Technology", "Social Studies", "Health & Physical", "Local Subject"];
                } else {
                    subjects = ["Nepali", "English", "Math", "Serophero", "Local Subject"];
                }
            } else if (tAsgn && tAsgn.assignments) {
                // Teacher: ALWAYS show only assigned subjects — every teacher must have subjects assigned
                const clsNormNum = (cls.match(/\d+/)?.[0]) || '';
                const matchingAssignments = tAsgn.assignments.filter(a => {
                    if (!a.className) return false;
                    if (a.className === cls) return true;
                    const aNormNum = a.className.match(/\d+/)?.[0] || '';
                    return clsNormNum && aNormNum && clsNormNum === aNormNum;
                });
                const assignedSubjs = [...new Set(matchingAssignments.flatMap(a => a.subjects || []))].filter(s => s && String(s).trim() !== "");
                
                // Comprehensive alias map: maps any known variant → canonical portfolio display name
                // This handles mismatches like Mathematics→Math, Hamro Serofero→Serophero, etc.
                const toPortfolioName = (subjectName) => {
                    const s = subjectName.toLowerCase().trim();
                    if (s === 'mathematics' || s === 'math' || s === 'maths' || s === 'compulsory math' || s === 'c. math') return 'Math';
                    if (s === 'nepali' || s === 'nep' || s === 'nepali language' || s === 'नेपाली') return 'Nepali';
                    if (s === 'english' || s === 'eng' || s === 'english language') return 'English';
                    if (!isClass45 && (s === 'serophero' || s === 'hamro serofero' || s === 'hamaaro serofero' || s === 'mero serofero' || s === 'social studies' || s === 'social' || s === 'evs' || s === 'environment' || s === 'our surroundings' || s === 'हाम्रो सेरोफेरो' || s === 'serofera')) return 'Serophero';
                    if (isClass45 && (s === 'social studies' || s === 'social' || s === 'hamro serofero' || s === 'hamaaro serofero' || s === 'serophero' || s === 'serofera' || s === 'हाम्रो सेरोफेरो')) return 'Social Studies';
                    if (isClass45 && (s === 'science & technology' || s === 'science and technology' || s === 'science' || s === 'sci' || s === 'natural science')) return 'Science & Technology';
                    if (isClass45 && (s === 'health & physical' || s === 'health, physical & creative arts' || s === 'health, physical and creative arts' || s === 'health' || s === 'physical education' || s === 'pe' || s === 'hpca' || s === 'creative arts' || s === 'drawing' || s === 'art')) return 'Health & Physical';
                    if (s === 'local subject' || s === 'local curriculum' || s === 'local' || s === 'lc' || s === 'mother tongue' || s === 'matribhasha' || s === 'स्थानीय विषय') return 'Local Subject';
                    return null; // Unknown subject — include as-is from assigned list
                };
                
                // Build subject list from assigned subjects using the alias map
                const mappedSubjects = new Map(); // portfolioName → display label
                assignedSubjs.forEach(as => {
                    const mapped = toPortfolioName(as);
                    if (mapped) {
                        mappedSubjects.set(mapped, mapped);
                    } else {
                        // Unknown subject name — use as-is (preserve original casing)
                        const norm = typeof window.normalizeSubjectName === 'function' ? window.normalizeSubjectName(as) : as;
                        mappedSubjects.set(norm, norm);
                    }
                });
                subjects = [...mappedSubjects.values()];
            }
        }
        
        subjSel.innerHTML = '<option value="">-- Subject --</option>' + subjects.map(s => `<option value="${s}">${s}</option>`).join('');
        
        if (subjects.includes(currentSubj)) {
            subjSel.value = currentSubj;
        } else if (currentSubj === 'Serophero' && isClass45) {
            subjSel.value = 'Social Studies';
        } else if (currentSubj === 'Social Studies' && !isClass45) {
            subjSel.value = 'Serophero';
        } else {
            subjSel.value = '';
        }
        window.PORTFOLIO_STATE.currentSubject = subjSel.value;
    }
    
    const studentSel = document.getElementById("port-student");
    if (!cls) {
        studentSel.innerHTML = '<option value="">-- Student --</option>';
        window.updatePortfolioThemesDropdown();
        return;
    }
    
    studentSel.innerHTML = '<option value="">Loading...</option>';
    try {
        const { data, error } = await supabase.from('students').select('id, name, roll').eq('class', cls);
        if (error) throw error;
        const sortedData = window.sortStudentsList(data || []);
        studentSel.innerHTML = '<option value="">-- Student --</option>' + sortedData.map(s => `<option value="${s.id}">${s.roll} - ${s.name}</option>`).join('');
    } catch(err) {
        console.error(err);
        studentSel.innerHTML = '<option value="">Error</option>';
    }
    
    window.updatePortfolioThemesDropdown();
};

window.onPortfolioSubjectChange = function() {
    window.PORTFOLIO_STATE.currentSubject = document.getElementById("port-subject").value;
    window.updatePortfolioThemesDropdown();
    window.loadPortfolioData();
};

window.loadPortfolioData = async function() {
    const studentEl = document.getElementById("port-student");
    const wrap = document.getElementById("port-content-wrap");
    if (!studentEl || !wrap) return;
    const studentId = studentEl.value;
    
    if (!studentId) {
        wrap.innerHTML = `<div style="text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;">Please select Class and Student to manage their portfolio.</div>`;
        return;
    }

    window.PORTFOLIO_STATE.currentStudent = studentId;
    window.PORTFOLIO_STATE.currentTheme = document.getElementById("port-theme") ? document.getElementById("port-theme").value : '';

    wrap.innerHTML = `<div style="text-align:center; padding:2rem;"><div class="spinner"></div></div>`;
    
    try {
        if (window.PORTFOLIO_STATE.activeTab === 'health') {
            await renderPortfolioHealth(studentId, wrap);
        } else if (window.PORTFOLIO_STATE.activeTab === 'attendance') {
            await renderPortfolioAttendance(studentId, wrap);
        } else if (window.PORTFOLIO_STATE.activeTab === 'artifacts') {
            await renderPortfolioArtifacts(studentId, wrap);
        } else if (window.PORTFOLIO_STATE.activeTab === 'evals') {
            await renderPortfolioEvals(studentId, wrap);
        } else if (window.PORTFOLIO_STATE.activeTab === 'summary') {
            await renderPortfolioSummary(studentId, wrap);
        }
        
        if (window.lucide) lucide.createIcons();
        
        setTimeout(() => {
            if (window.initNepaliDatePicker) {
                window.initNepaliDatePicker(".nepali-date-picker");
            }
        }, 100);
        
    } catch(err) {
        console.error(err);
        wrap.innerHTML = `<p class="error">Failed to load data: ${err.message || err}</p>`;
    }
};

async function renderPortfolioHealth(studentId, wrap) {
    const { data: portData, error } = await supabase.from('portfolios').select('*').eq('student_id', studentId).maybeSingle();
    
    let profile = portData;
    if (error && error.code !== 'PGRST116') { // PGRST116 is not found
        throw error;
    }

    if (!profile) {
        profile = { portfolio_id: `PORT-${new Date().getFullYear()}-${Math.floor(Math.random()*10000)}`, admission_date: '', health_logs: [], special_needs: '' };
    }

    window.PORTFOLIO_STATE.portfolioProfile = profile;

    let logsHtml = (profile.health_logs || []).map((log, i) => `
        <div style="background:#f8fafc; padding:0.75rem; border-radius:8px; margin-bottom:0.5rem; display:flex; justify-content:space-between; align-items:center;">
            <div>
                <strong>${window.formatDateLabel ? window.formatDateLabel(log.date) : log.date}</strong><br>
                <span style="font-size:0.8rem; color:var(--text-muted);">Weight: ${log.weight}kg | Height: ${log.height}cm</span>
            </div>
            <div style="font-size:0.8rem;">${log.remarks || ''}</div>
        </div>
    `).join('');

    if (!profile.health_logs || profile.health_logs.length === 0) logsHtml = '<p style="font-size:0.8rem; color:var(--text-muted);">No health logs recorded yet.</p>';

    const isClass45 = window.PORTFOLIO_STATE.currentClass.match(/grade\s*[4-5]$/i) || window.PORTFOLIO_STATE.currentClass.match(/^class\s*[4-5]$/i);
    const cycleText = isClass45 ? 'Cycle 2 (Grades 4-5)' : 'PG - Grade 5';

    wrap.innerHTML = `
        <div class="card" style="margin-bottom:1rem;">
            <h3 style="font-size:1rem; margin-bottom:1rem; color:var(--text-main);">Portfolio Identity (अनुसूची १)</h3>
            <div style="font-size:0.8rem; background:var(--primary-light); color:var(--primary); padding:0.5rem; border-radius:6px; margin-bottom:1rem; font-weight:600;">
                <i data-lucide="info" style="width:16px;height:16px;vertical-align:middle;margin-right:0.25rem;"></i>
                Portfolio File: ${cycleText}
            </div>
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:1rem; margin-bottom:1rem;">
                <div>
                    <label style="font-size:0.75rem; color:var(--text-muted);">Portfolio ID</label>
                    <input type="text" id="ph-portid" class="form-input" value="${profile.portfolio_id}">
                </div>
                <div>
                    <label style="font-size:0.75rem; color:var(--text-muted);">Admission Date</label>
                    <input type="text" id="ph-admdate" class="form-input nepali-date-picker" value="${profile.admission_date || ''}">
                </div>
            </div>
            <div style="margin-bottom:1rem;">
                <label style="font-size:0.75rem; color:var(--text-muted);">Special Needs / Remarks</label>
                <textarea id="ph-special" class="form-input" rows="2">${profile.special_needs || ''}</textarea>
            </div>
            <div style="margin-bottom:1rem; border-top:1px solid #cbd5e1; padding-top:1rem;">
                <label style="font-size:0.85rem; font-weight:700; color:var(--text-main); display:block; margin-bottom:0.75rem;">Inclusivity & Classroom Accommodations (समावेशी अनुकूलन)</label>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.5rem;">
                    <label style="display:inline-flex; align-items:center; font-size:0.8rem; gap:0.5rem; cursor:pointer; font-weight:500;">
                        <input type="checkbox" id="inc-braille" ${(profile.inclusivity_flags && profile.inclusivity_flags.braille) ? 'checked' : ''} style="width:16px; height:16px;"> Braille Support (ब्रेल लिपि)
                    </label>
                    <label style="display:inline-flex; align-items:center; font-size:0.8rem; gap:0.5rem; cursor:pointer; font-weight:500;">
                        <input type="checkbox" id="inc-largeprint" ${(profile.inclusivity_flags && profile.inclusivity_flags.large_print) ? 'checked' : ''} style="width:16px; height:16px;"> Large Print (ठूलो फन्ट)
                    </label>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">
                    <label style="display:inline-flex; align-items:center; font-size:0.8rem; gap:0.5rem; cursor:pointer; font-weight:500;">
                        <input type="checkbox" id="inc-audio" ${(profile.inclusivity_flags && profile.inclusivity_flags.audio_response) ? 'checked' : ''} style="width:16px; height:16px;"> Audio Response (श्रवण)
                    </label>
                    <label style="display:inline-flex; align-items:center; font-size:0.8rem; gap:0.5rem; cursor:pointer; font-weight:500;">
                        <input type="checkbox" id="inc-assistance" ${(profile.inclusivity_flags && profile.inclusivity_flags.assistance) ? 'checked' : ''} style="width:16px; height:16px;"> Visual/Hearing Aid (सहायता)
                    </label>
                </div>
            </div>
            <button class="btn btn-primary" onclick="window.savePortfolioProfile()">Save Profile</button>
        </div>

        <div class="card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                <h3 style="font-size:1rem; color:var(--text-main);">Health & Growth Log</h3>
                <button class="btn btn-sm btn-outline" onclick="document.getElementById('add-health-form').style.display='block'">+ Add Log</button>
            </div>
            
            <div id="add-health-form" style="display:none; background:#f1f5f9; padding:1rem; border-radius:12px; margin-bottom:1rem;">
                <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:0.5rem; margin-bottom:0.5rem;">
                    <input type="text" id="hl-date" class="form-input nepali-date-picker" value="${typeof window.getToday === 'function' ? window.getToday() : getLocalToday()}">
                    <input type="number" id="hl-weight" class="form-input" placeholder="Weight (kg)">
                    <input type="number" id="hl-height" class="form-input" placeholder="Height (cm)">
                </div>
                <input type="text" id="hl-remarks" class="form-input" placeholder="Remarks (Optional)" style="margin-bottom:0.5rem;">
                <div style="display:flex; gap:0.5rem;">
                    <button class="btn btn-primary btn-sm" onclick="window.addHealthLog()">Save</button>
                    <button class="btn btn-sm" style="background:#e2e8f0; color:#333;" onclick="document.getElementById('add-health-form').style.display='none'">Cancel</button>
                </div>
            </div>

            <div>
                ${logsHtml}
            </div>
        </div>
    `;
    
    setTimeout(() => {
        if (window.updatePortfolioThemesDropdown) {
            window.updatePortfolioThemesDropdown();
        }
        if (window.initNepaliDatePicker) {
            window.initNepaliDatePicker(".nepali-date-picker");
        }
    }, 100);
}

window.savePortfolioProfile = async function() {
    const studentId = window.PORTFOLIO_STATE.currentStudent;
    const portId = document.getElementById("ph-portid").value;
    const admDate = document.getElementById("ph-admdate").value;
    const special = document.getElementById("ph-special").value;
    
    const inclusivity_flags = {
        braille: document.getElementById("inc-braille") ? document.getElementById("inc-braille").checked : false,
        large_print: document.getElementById("inc-largeprint") ? document.getElementById("inc-largeprint").checked : false,
        audio_response: document.getElementById("inc-audio") ? document.getElementById("inc-audio").checked : false,
        assistance: document.getElementById("inc-assistance") ? document.getElementById("inc-assistance").checked : false
    };

    try {
        let profile = window.PORTFOLIO_STATE.portfolioProfile;
        
        let query;
        if (profile.id) {
            query = supabase.from('portfolios').update({ portfolio_id: portId, admission_date: admDate, special_needs: special, inclusivity_flags: inclusivity_flags }).eq('id', profile.id);
        } else {
            query = supabase.from('portfolios').insert({ student_id: studentId, portfolio_id: portId, admission_date: admDate, special_needs: special, inclusivity_flags: inclusivity_flags, health_logs: [] });
        }
        
        const { error } = await query;
        if (error) throw error;
        
        toast("Profile saved successfully");
        window.loadPortfolioData();
    } catch(e) {
        console.error(e);
        toast("Failed to save profile: " + e.message);
    }
};

window.addHealthLog = async function() {
    const date = document.getElementById("hl-date").value;
    const weight = document.getElementById("hl-weight").value;
    const height = document.getElementById("hl-height").value;
    const remarks = document.getElementById("hl-remarks").value;

    if(!weight || !height) return toast("Weight and height required");

    let profile = window.PORTFOLIO_STATE.portfolioProfile;
    let logs = profile.health_logs || [];
    logs.push({ date, weight, height, remarks });

    try {
        const studentId = window.PORTFOLIO_STATE.currentStudent;
        let query;
        if (profile.id) {
            query = supabase.from('portfolios').update({ health_logs: logs }).eq('id', profile.id);
        } else {
            const portId = `PORT-${new Date().getFullYear()}-${Math.floor(Math.random()*10000)}`;
            query = supabase.from('portfolios').insert({ student_id: studentId, portfolio_id: portId, health_logs: logs });
        }

        const { error } = await query;
        if (error) throw error;

        toast("Health log added");
        window.loadPortfolioData();
    } catch(e) {
        console.error(e);
        toast("Failed to add log");
    }
};

async function renderPortfolioArtifacts(studentId, wrap) {
    const theme = window.PORTFOLIO_STATE.currentTheme;
    const cls = window.PORTFOLIO_STATE.currentClass;
    const subject = window.PORTFOLIO_STATE.currentSubject;
    let query = supabase.from('portfolio_artifacts').select('*').eq('student_id', studentId).order('created_at', { ascending: false });
    if (theme) query = query.eq('theme', theme);
    
    const { data: artifacts, error } = await query;
    if (error) throw error;

    const safeArtifacts = artifacts || [];
    let artHtml = safeArtifacts.map(art => `
        <div style="background:#f8fafc; padding:1rem; border-radius:8px; margin-bottom:0.75rem; border-left:4px solid var(--primary);">
            <div style="display:flex; justify-content:space-between; margin-bottom:0.5rem;">
                <strong>${art.type}</strong>
                <span style="font-size:0.8rem; color:var(--text-muted);">${window.formatDateLabel ? window.formatDateLabel(art.date) : art.date}</span>
            </div>
            <div style="font-size:0.85rem; margin-bottom:0.5rem; color:var(--text-main);">
                Theme: <span style="font-weight:600;">${art.theme}</span>
            </div>
            <div style="font-size:0.85rem; color:var(--text-muted);">
                ${(window.escapeHtml ? window.escapeHtml(art.remarks || 'No remarks.') : (art.remarks || 'No remarks.'))}
            </div>
            ${art.rating ? `<div style="margin-top:0.5rem; font-size:0.85rem; font-weight:bold; color:var(--primary);">Rating: ${art.rating}/4</div>` : ''}
        </div>
    `).join('');

    if (safeArtifacts.length === 0) {
        artHtml = `<div style="text-align:center; padding:2rem; color:var(--text-muted);"><i data-lucide="folder-open" style="width:32px;height:32px;opacity:0.5;margin-bottom:0.5rem;"></i><br>No artifacts found${theme ? ` for theme "${theme}"` : ''}.</div>`;
    }

    const currentStudentObj = (window.state?.students || window.allStudents || []).find(s => String(s.id) === String(studentId));
    const currentStudentName = currentStudentObj ? (currentStudentObj.name || currentStudentObj.full_name || '') : '';

    wrap.innerHTML = `
        <div class="card" style="margin-bottom:1rem; border:1px solid #c7d2fe; background:linear-gradient(135deg,#f5f3ff 0%,#ede9fe 100%); padding:1rem; border-radius:16px; box-shadow:0 4px 16px rgba(79,70,229,0.10);">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
                <div style="flex:1;">
                    <h3 style="font-size:1rem; color:var(--primary); font-weight:800; margin:0 0 0.2rem 0; display:flex; align-items:center; gap:0.4rem;">
                        🤖 AI Classroom Activity Generator
                    </h3>
                    <p style="font-size:0.72rem; color:var(--text-muted); margin:0;">
                        <strong>${cls || 'Class'}</strong> &nbsp;|&nbsp; <strong>${subject || 'Subject'}</strong> &nbsp;|&nbsp; <strong>${theme || 'All Themes'}</strong>
                    </p>
                    <p style="font-size:0.68rem; color:#6d28d9; margin:3px 0 0 0; font-weight:600;">Activities generated from CAS learning outcomes specific to this class, subject &amp; theme.</p>
                </div>
                <div style="display:flex; gap:0.5rem; align-items:center; flex-shrink:0;">
                    <button id="btn-gen-ai-activities" class="btn btn-sm btn-primary" onclick="window.triggerAIActivitiesGen()" style="padding:0.5rem 1.1rem; font-size:0.8rem; font-weight:700; border-radius:10px; background:linear-gradient(135deg,#4f46e5,#7c3aed); border:none; box-shadow:0 2px 8px rgba(79,70,229,0.3); white-space:nowrap;">
                        ✨ Generate Activities
                    </button>
                </div>
            </div>

            <div id="ai-activities-container" style="min-height:60px;">
                <div style="font-size:0.78rem; color:var(--text-muted); text-align:center; padding:1.25rem; background:white; border-radius:10px; border:1px dashed #c4b5fd;">
                    🎯 Click <strong>"✨ Generate Activities"</strong> to get step-by-step CAS-aligned classroom activities for <strong>${theme || 'this theme'}</strong> tailored specifically for <strong>${cls}</strong> - ${subject}.
                </div>
            </div>
        </div>

        <!-- AI Worksheet Generator Card -->
        <div class="card" style="margin-bottom:1rem; border:1px solid #bae6fd; background:linear-gradient(135deg,#f0f9ff 0%,#e0f2fe 100%); padding:1rem; border-radius:16px; box-shadow:0 4px 16px rgba(14,165,233,0.10);">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
                <div style="flex:1;">
                    <h3 style="font-size:1rem; color:#0369a1; font-weight:800; margin:0 0 0.2rem 0; display:flex; align-items:center; gap:0.4rem;">
                        📄 AI Worksheet Generator (A4)
                    </h3>
                    <p style="font-size:0.72rem; color:var(--text-muted); margin:0;">
                        <strong>${cls || 'Class'}</strong> &nbsp;|&nbsp; <strong>${subject || 'Subject'}</strong> &nbsp;|&nbsp; <strong>${theme || 'All Themes'}</strong>
                    </p>
                    <p style="font-size:0.68rem; color:#0284c7; margin:3px 0 0 0; font-weight:600;">Printable worksheets based on CDC learning outcomes.</p>
                </div>
                <div style="display:flex; gap:0.5rem; align-items:center; flex-shrink:0;">
                    <button id="btn-gen-ai-worksheet" class="btn btn-sm btn-primary" onclick="window.openWorksheetModal('${cls || ''}', '${subject || ''}', '${theme || ''}', '${currentStudentName.replace(/'/g, "\\'")}')" style="padding:0.5rem 1.1rem; font-size:0.8rem; font-weight:700; border-radius:10px; background:linear-gradient(135deg,#0284c7,#0369a1); border:none; box-shadow:0 2px 8px rgba(2,132,199,0.3); white-space:nowrap;">
                        📄 Generate Worksheet
                    </button>
                </div>
            </div>
        </div>

        <!-- Log New Artifact Card -->
        <div class="card" style="margin-bottom:1rem; background:var(--primary-light);">
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <h3 style="font-size:1rem; color:var(--primary);">Log New Artifact</h3>
                <button class="btn btn-sm btn-primary" onclick="document.getElementById('add-art-form').style.display='block'">+ Add</button>
            </div>
            <div id="add-art-form" style="display:none; margin-top:1rem;">
                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:0.5rem; margin-bottom:0.5rem;">
                    <select id="art-theme" class="form-input">
                        <!-- Populated by script via updatePortfolioThemesDropdown logic -->
                    </select>
                    <select id="art-type" class="form-input">
                        <option value="Worksheet / Written Work (लिखित कार्य)">Worksheet / Written Work (लिखित कार्य)</option>
                        <option value="Creative Work (सिर्जनात्मक कार्य)">Creative Work (सिर्जनात्मक कार्य)</option>
                        <option value="Practical/Project (परियोजना/प्रयोगात्मक कार्य)">Practical/Project (परियोजना/प्रयोगात्मक कार्य)</option>
                        <option value="Observational Log (अवलोकन)">Observational Log (अवलोकन)</option>
                        <option value="Oral Work (मौखिक कार्य)">Oral Work (मौखिक कार्य)</option>
                        <option value="Discussion (छलफल)">Discussion (छलफल)</option>
                        <option value="Performance (कार्यसम्पादन)">Performance (कार्यसम्पादन)</option>
                        <option value="Peer Assessment (सहपाठी मूल्याङ्कन)">Peer Assessment (सहपाठी मूल्याङ्कन)</option>
                        <option value="Self Reflection (स्वमूल्याङ्कन)">Self Reflection (स्वमूल्याङ्कन)</option>
                        <option value="Parent Feedback (अभिभावक प्रतिक्रिया)">Parent Feedback (अभिभावक प्रतिक्रिया)</option>
                    </select>
                </div>
                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:0.5rem; margin-bottom:0.5rem;">
                    <input type="text" id="art-date" class="form-input nepali-date-picker" value="${typeof window.getToday === 'function' ? window.getToday() : getLocalToday()}">
                    <select id="art-rating" class="form-input">
                        <option value="">-- Optional Rating --</option>
                        <option value="4">4 (Advanced)</option>
                        <option value="3">3 (Proficient)</option>
                        <option value="2">2 (Basic)</option>
                        <option value="1">1 (Below Basic)</option>
                    </select>
                </div>
                <textarea id="art-remarks" class="form-input" placeholder="Description of artifact/evidence..." rows="3" style="margin-bottom:0.5rem;"></textarea>
                <div style="display:flex; gap:0.5rem;">
                    <button class="btn btn-primary btn-sm" onclick="window.savePortfolioArtifact()">Save Artifact</button>
                    <button class="btn btn-sm" style="background:white; color:var(--primary);" onclick="document.getElementById('add-art-form').style.display='none'">Cancel</button>
                </div>
            </div>
        </div>

        <div>${artHtml}</div>
    `;

    // Render any cached activities if available
    setTimeout(() => {
        if (window.renderSelectedAIActivities) window.renderSelectedAIActivities();
    }, 50);
}

window.savePortfolioArtifact = async function() {
    const studentId = window.PORTFOLIO_STATE.currentStudent;
    const cls = window.PORTFOLIO_STATE.currentClass;
    const theme = document.getElementById("art-theme").value;
    const type = document.getElementById("art-type").value;
    const date = document.getElementById("art-date").value;
    const rating = document.getElementById("art-rating").value;
    const remarks = document.getElementById("art-remarks").value;

    try {
        const { error } = await supabase.from('portfolio_artifacts').insert({
            student_id: studentId,
            class: cls,
            theme: theme,
            type: type,
            date: date,
            rating: rating ? parseInt(rating) : null,
            remarks: remarks,
            teacher_id: (window.state && window.state.user) ? window.state.user.id : (window.currentUserProfile ? window.currentUserProfile.id : null)
        });
        if (error) throw error;
        toast("Artifact logged successfully");
        window.loadPortfolioData();
    } catch(e) {
        console.error(e);
        toast("Failed to save artifact");
    }
};

async function renderPortfolioEvals(studentId, wrap) {
    const cls = window.PORTFOLIO_STATE.currentClass;
    const subject = window.PORTFOLIO_STATE.currentSubject;
    const theme = window.PORTFOLIO_STATE.currentTheme;

    const gradeMatch = cls.match(/grade\s*(\d)/i) || cls.match(/class\s*(\d)/i);
    const gradeKey = gradeMatch ? gradeMatch[1] : null;
    const isClass45 = gradeKey === '4' || gradeKey === '5';

    if (!subject || !theme) {
        wrap.innerHTML = `<div style="text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;">Please select Subject and Theme to evaluate competencies.</div>`;
        return;
    }

    const selectedTerm = window.PORTFOLIO_STATE.currentTerm || "First Term";
    const terms = ["First Term", "Second Term", "Third Term", "Final Term"];
    
    wrap.innerHTML = `<div style="text-align:center; padding:2rem;"><div class="spinner" style="margin:0 auto"></div><p style="color:var(--text-muted);margin-top:0.5rem;">Loading CAS Data...</p></div>`;

    // Try to get syllabus from cas-config based on class
    let syllabus = [];
    const subjMap = { "Nepali": "नेपाली", "English": "English", "Math": "Mathematics", "Serophero": "हाम्रो सेरोफेरो", "Social Studies": "सामाजिक अध्ययन", "Science & Technology": "Science & Technology", "Health & Physical": "Health, Physical & Creative Arts", "Local Subject": "Local Subject" };
    const sKey = subjMap[subject] || subject;
    
    let targetClass = cls;
    if (gradeKey) targetClass = `Class ${gradeKey}`;
    else if (/^pg$/i.test(cls) || /playgroup/i.test(cls)) targetClass = "PG";
    else if (/nursery/i.test(cls)) targetClass = "Nursery";
    else if (/lkg/i.test(cls)) targetClass = "LKG";
    else if (/ukg/i.test(cls)) targetClass = "UKG";

    if (window.CAS_CONFIG && window.CAS_CONFIG.subjects && window.CAS_CONFIG.subjects[sKey] && window.CAS_CONFIG.subjects[sKey][targetClass]) {
        syllabus = window.CAS_CONFIG.subjects[sKey][targetClass].criteria || [];
    } else {
        syllabus = [
            { code: `${targetClass}-${sKey}-1`, desc: `Basic competency 1 in ${subject} (${theme})` },
            { code: `${targetClass}-${sKey}-2`, desc: `Basic competency 2 in ${subject} (${theme})` }
        ];
    }

    // Map subject for CAS query
    const casSubjectQuery = (subject === "Math") ? "Mathematics" : subject;
    const isPrePrimaryCls = ["PG", "Nursery", "LKG", "UKG"].includes(targetClass);
    const classLevel = isPrePrimaryCls ? targetClass : (isClass45 ? "4-5" : "1-3");

    let outcomesData = [];
    try {
        const { data: casOutcomes } = await supabase.from('cas_learning_outcomes').select('*').eq('subject', casSubjectQuery).eq('class_level', classLevel);
        const normTheme = window.normalizeNepaliText ? window.normalizeNepaliText(theme) : (theme ? theme.replace(/\u093e\u0947/g, "\u094b").trim() : '');
        outcomesData = (casOutcomes || []).filter(o => {
            if (!theme || theme === "General" || theme === "सबै") return true;
            const normOTheme = window.normalizeNepaliText ? window.normalizeNepaliText(o.theme) : (o.theme ? o.theme.replace(/\u093e\u0947/g, "\u094b").trim() : '');
            return normOTheme === normTheme || normOTheme.includes(normTheme) || normTheme.includes(normOTheme);
        });
    } catch(e) {
        console.warn("Failed to load CAS outcomes", e);
    }

    let query = supabase.from('cas_student_portfolio_log').select('*').eq('student_id', studentId).eq('term_id', selectedTerm);
    const { data: evals, error } = await query;
    if (error) throw error;

    const evalMap = {};
    (evals || []).forEach(e => evalMap[e.outcome_id] = e);

    let html = `<div style="margin-bottom:1rem; display:flex; justify-content:space-between; align-items:center;">
        <div style="font-size:0.85rem; color:var(--text-muted);">
            Viewing CAS data for <strong>${subject}</strong> &rarr; <strong>${theme}</strong> (${isClass45 ? 'Class 4-5' : 'Class 1-3'}).<br>
            <span style="color:#ef4444; font-size:0.75rem;">(Read-only mode: To edit ratings, please use the main CAS Evaluation tab).</span>
        </div>
        <div>
            <select class="form-input" style="padding:0.3rem 0.5rem; font-size:0.85rem; font-weight:bold; background:var(--primary-light); color:var(--primary); border:none;" onchange="window.PORTFOLIO_STATE.currentTerm = this.value; window.loadPortfolioData();">
                ${terms.map(t => `<option value="${t}" ${t === selectedTerm ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
        </div>
    </div>`;

    let outcomesHtml = syllabus.map((outcome, idx) => {
        const normOutcomeTheme = outcome.theme ? outcome.theme.replace(/\u093e\u0947/g, "\u094b").trim() : '';
        const normTheme = theme ? theme.replace(/\u093e\u0947/g, "\u094b").trim() : '';
        if (normOutcomeTheme && normOutcomeTheme !== normTheme) return '';
        
        const dbOutcome = outcomesData.find(o => o.indicator_code === outcome.code);
        const fallbackId = window.generateCASUUID ? window.generateCASUUID(outcome.code || (casSubjectQuery + "-" + theme + "-" + idx)) : outcome.code;
        const outcomeId = dbOutcome ? dbOutcome.id : fallbackId;
        
        const ev = evalMap[outcomeId] || {};
        const isRemedialNeeded = (ev.phase1_rating === 1 || ev.phase1_rating === 2);
        
        const getRatingText = (val) => {
            if (!val) return "Not Rated";
            if (window.getCASRatingLevelInfo) {
                const info = window.getCASRatingLevelInfo(val, window.PORTFOLIO_STATE?.currentClass || (isClass45 ? "Class 4" : "Class 1"));
                return `${val} - ${info.english} (${info.label})`;
            }
            if(val === 4) return "4 - Advanced";
            if(val === 3) return "3 - Proficient";
            if(val === 2) return "2 - Basic";
            if(val === 1) return "1 - Below Basic";
            return "Not Rated";
        };
        const cleanOutcomeDesc = window.sanitizeNepaliText ? window.sanitizeNepaliText(outcome.desc) : outcome.desc;
        
        return `
        <div class="card" style="margin-bottom:1rem; padding:1rem; border-left:4px solid ${getRatingColor(ev.phase1_rating)}; opacity:0.95;">
            <div style="font-size:0.85rem; font-weight:600; color:var(--text-main); margin-bottom:0.75rem;">
                ${idx+1}. ${cleanOutcomeDesc}
                <div style="font-size:0.7rem; color:var(--text-muted); font-weight:normal; margin-top:0.2rem;">
                    Code: ${outcome.code} ${outcome.theme ? `| Theme: ${outcome.theme}` : ''}
                </div>
            </div>
            
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:1rem; background:#f8fafc; padding:0.75rem; border-radius:8px;">
                <div>
                    <label style="font-size:0.75rem; font-weight:bold; color:var(--text-main); display:block; margin-bottom:0.25rem;">Phase 1 (Regular)</label>
                    <div style="font-size:0.8rem; padding:0.4rem; background:#e2e8f0; border-radius:4px; font-weight:600;">
                        ${getRatingText(ev.phase1_rating)}
                    </div>
                    ${ev.phase1_method ? `<div style="font-size:0.75rem; margin-top:0.25rem; color:var(--text-muted);">Method: ${escapeHtml(ev.phase1_method)}</div>` : ''}
                </div>
                
                <div style="${isRemedialNeeded ? '' : 'opacity:0.4;'}">
                    <label style="font-size:0.75rem; font-weight:bold; color:var(--text-main); display:block; margin-bottom:0.25rem;">Phase 2 (Remedial)</label>
                    <div style="font-size:0.8rem; padding:0.4rem; background:#e2e8f0; border-radius:4px; font-weight:600;">
                        ${ev.phase2_rating ? getRatingText(ev.phase2_rating) : (isRemedialNeeded ? "Pending" : "Not Required")}
                    </div>
                    ${ev.phase2_method ? `<div style="font-size:0.75rem; margin-top:0.25rem; color:var(--text-muted);">Method: ${escapeHtml(ev.phase2_method)}</div>` : ''}
                </div>
            </div>
        </div>
        `;
    }).join('');

    if(!outcomesHtml) {
        outcomesHtml = `<div style="padding:2rem; text-align:center; color:var(--text-muted);">No syllabus items found for this theme.</div>`;
    }

    wrap.innerHTML = html + outcomesHtml;
}

window.savePortfolioEval = async function(outcomeCode, outcomeTheme) {
    // Deprecated. Portfolio CDC Evals are now read-only and pull from CAS Tab data.
    toast("Please use the CAS tab to enter or edit evaluations.");
};

async function renderPortfolioSummary(studentId, wrap) {
    const { data: evals, error } = await supabase.from('cas_student_portfolio_log').select('*').eq('student_id', studentId);
    if (error) {
        wrap.innerHTML = `<p class="error">Failed to load evaluations</p>`;
        return;
    }

    const cls = window.PORTFOLIO_STATE.currentClass;
    const gradeMatch = cls.match(/grade\s*(\d)/i) || cls.match(/class\s*(\d)/i);
    const gradeKey = gradeMatch ? gradeMatch[1] : null;
    let targetClass = cls;
    if (gradeKey) targetClass = `Class ${gradeKey}`;
    else if (/^pg$/i.test(cls) || /playgroup/i.test(cls)) targetClass = "PG";
    else if (/nursery/i.test(cls)) targetClass = "Nursery";
    else if (/lkg/i.test(cls)) targetClass = "LKG";
    else if (/ukg/i.test(cls)) targetClass = "UKG";
    const isClass45 = gradeKey === '4' || gradeKey === '5';
    const isPrePrimaryCls = ["PG", "Nursery", "LKG", "UKG"].includes(targetClass);
    const classLevel = isPrePrimaryCls ? targetClass : (isClass45 ? "4-5" : "1-3");

    // Map outcome_id -> subject
    const outcomeSubjectMap = {};
    if (window.CAS_CONFIG && window.CAS_CONFIG.subjects) {
        for (const sKey of Object.keys(window.CAS_CONFIG.subjects)) {
            if (window.CAS_CONFIG.subjects[sKey][targetClass] && window.CAS_CONFIG.subjects[sKey][targetClass].criteria) {
                const criteria = window.CAS_CONFIG.subjects[sKey][targetClass].criteria;
                criteria.forEach((c, idx) => {
                    const fallbackId = window.generateCASUUID ? window.generateCASUUID(c.code || (sKey + "-" + c.theme + "-" + idx)) : c.code;
                    outcomeSubjectMap[fallbackId] = sKey;
                    outcomeSubjectMap[c.code] = sKey;
                });
            }
        }
    }
    
    try {
        const { data: casOutcomes } = await supabase.from('cas_learning_outcomes').select('id, indicator_code, subject').eq('class_level', classLevel);
        if (casOutcomes) {
            casOutcomes.forEach(o => {
                outcomeSubjectMap[o.id] = o.subject;
                if(o.indicator_code) outcomeSubjectMap[o.indicator_code] = o.subject;
            });
        }
    } catch(e) {
        console.warn("Failed to load CAS outcomes for summary", e);
    }

    const summaryBySubject = {};
    let totalScore = 0;
    let maxPossibleScore = 0;

    (evals || []).forEach(ev => {
        // Skip metadata logs
        if(ev.outcome_id && typeof ev.outcome_id === 'string' && ev.outcome_id.startsWith('portfolio-metadata-')) return;
        
        const subj = outcomeSubjectMap[ev.outcome_id] || "Other Subjects";
        
        if (!summaryBySubject[subj]) {
            summaryBySubject[subj] = { totalObtained: 0, count: 0 };
        }
        
        const rawRating = ev.phase2_rating !== null && ev.phase2_rating !== undefined && ev.phase2_rating !== '' ? ev.phase2_rating : ev.phase1_rating;
        const rating = Number(rawRating);
        if (!isNaN(rating) && rating > 0) {
            summaryBySubject[subj].totalObtained += rating;
            summaryBySubject[subj].count += 1;
            totalScore += rating;
            maxPossibleScore += 4;
        }
    });

    const getGradeInfo = (percentage) => {
        const pct = Number(percentage) || 0;
        if (window.getCASGradeFor45) {
            const g = window.getCASGradeFor45(pct);
            return { grade: g.grade, gpa: g.gpa, desc: `${g.description || ''} / ${g.english || ''}`.replace(/^ \/ | \/ $/g, '') };
        }
        // Unified CDC 2083 8-level A+–NG scale (LetterGrading-2083 Schedule 1) for all Grades 1-5 & Pre-Primary summary
        if (pct >= 90) return { grade: 'A+', gpa: '4.0', desc: 'सर्वोत्तम / Outstanding' };
        if (pct >= 80) return { grade: 'A', gpa: '3.6', desc: 'अत्युत्तम / Excellent' };
        if (pct >= 70) return { grade: 'B+', gpa: '3.2', desc: 'उत्कृष्ट / Very Good' };
        if (pct >= 60) return { grade: 'B', gpa: '2.8', desc: 'उत्तम / Good' };
        if (pct >= 50) return { grade: 'C+', gpa: '2.4', desc: 'सन्तोषजनक / Satisfactory' };
        if (pct >= 40) return { grade: 'C', gpa: '2.0', desc: 'ग्राह्य / Acceptable' };
        if (pct >= 35) return { grade: 'D', gpa: '1.6', desc: 'आधारभूत / Basic' };
        return { grade: 'NG', gpa: '-', desc: 'अवर्गीकृत / Not Graded' };
    };

    const continuityNote = isPrePrimaryCls
        ? "पूर्व–प्राथमिक कार्यसञ्चयिका (ECD २०७७): बालबालिकाको समग्र विकास अभिलेख कक्षा १ मा भर्ना हुँदा हस्तान्तरण गर्नुपर्छ।"
        : (isClass45
            ? "कक्षा ४–५ निरन्तर कार्यसञ्चयिका (CDC २०८३, पृ. १४): कक्षा ४ मा तयार गरिएको कार्यसञ्चयिका कक्षा ५ सम्म निरन्तर राखी शिक्षक परिवर्तन भएमा अभिलेख हस्तान्तरण गर्नुपर्छ।"
            : "कक्षा १–३ निरन्तर कार्यसञ्चयिका (CDC २०७६, पृ. ९): कक्षा १ मा तयार गरिएको कार्यसञ्चयिका फाइल कक्षा ३ सम्म निरन्तर राखी शिक्षक परिवर्तन भएमा अभिलेख हस्तान्तरण गर्नुपर्छ।");

    let html = `<div class="card" style="margin-bottom:1rem;">
        <h3 style="font-size:1.1rem; color:var(--primary); margin-bottom:0.3rem;">Annual Continuous Assessment System (100% CAS)</h3>
        <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:0.65rem;">Calculated based on CDC Nepal Guideline 2083 for ${isPrePrimaryCls ? 'Pre-Primary (' + targetClass + ', 100% Formative CAS)' : (isClass45 ? 'Grades 4-5 (100% Formative Internal CAS / 8-Point A+–NG Scale)' : 'Grades 1-3 (100% Formative CAS / Unified 8-Point A+–NG Scale)')}. Formal term exams are terminated.</p>
        <div style="font-size:0.76rem; color:#1e40af; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:0.55rem 0.75rem; margin-bottom:1.25rem;">
            📁 <strong>Portfolio Continuity &amp; Handover:</strong> ${continuityNote}
        </div>
    `;

    let feedbackNotes = "";
    try {
        const localRaw = localStorage.getItem("hg_portfolio_notes_" + studentId);
        if (localRaw) {
            const pLocal = JSON.parse(localRaw);
            feedbackNotes = pLocal.notes || pLocal.feedback || "";
        }
    } catch (_) {}

    const feedbackCard = `
        <div class="card" style="margin-top:1rem; padding:1rem; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px;">
            <h4 style="margin:0 0 0.5rem 0; font-size:0.95rem; color:var(--primary);">Reports &amp; Teacher Feedback</h4>
            ${feedbackNotes ? `<p style="margin:0 0 0.5rem 0; font-size:0.85rem; color:#1e293b; white-space:pre-wrap;">${window.escapeHtml ? window.escapeHtml(feedbackNotes) : feedbackNotes}</p>` : `<p style="margin:0; font-size:0.82rem; color:var(--text-muted);">No additional teacher feedback notes recorded yet. Use <strong>Attendance &amp; Behavior</strong> to add observations.</p>`}
        </div>
    `;

    if (Object.keys(summaryBySubject).length === 0) {
        html += `<div style="text-align:center; padding:1.5rem; color:var(--text-muted);">No CAS evaluations recorded yet for this student (${window.escapeHtml ? window.escapeHtml(cls || 'Current Class') : cls}).</div>${feedbackCard}</div>`;
        wrap.innerHTML = html;
        window.updatePortfolioThemesDropdown();
        return;
    }

    let subjHtml = `<div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap:1rem; margin-bottom:1.5rem;">`;
    for (const [subj, data] of Object.entries(summaryBySubject)) {
        if (data.count === 0) continue;
        const percent = (data.totalObtained / (data.count * 4)) * 100;
        const gradeInfo = getGradeInfo(percent);
        subjHtml += `
            <div style="background:#f8fafc; padding:1rem; border-radius:8px; border:1px solid #e2e8f0;">
                <div style="font-weight:700; color:var(--text-main); margin-bottom:0.3rem; font-size:1rem;">${subj}</div>
                <div style="font-size:0.75rem; color:var(--text-muted); margin-bottom:0.5rem;">Evaluated Indicators: ${data.count}</div>
                <div style="display:flex; justify-content:space-between; align-items:flex-end;">
                    <div>
                        <div style="font-size:1.4rem; font-weight:800; color:var(--primary);">${percent.toFixed(1)}%</div>
                        <div style="font-size:0.7rem; font-weight:700; color:#15803d;">100% Formative CAS</div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-size:1.1rem; font-weight:800; color:var(--text-main);">${gradeInfo.grade} <span style="font-size:0.8rem; color:var(--primary);">(${gradeInfo.gpa} GPA)</span></div>
                        <div style="font-size:0.7rem; color:var(--text-muted);">${gradeInfo.desc}</div>
                    </div>
                </div>
            </div>
        `;
    }
    subjHtml += `</div>`;
    html += subjHtml;

    // Overall Calculation
    if (maxPossibleScore > 0) {
        const overallPercent = (totalScore / maxPossibleScore) * 100;
        const overallGrade = getGradeInfo(overallPercent);
        html += `
            <div style="background:var(--primary-light); padding:1.5rem; border-radius:12px; text-align:center; margin-top:1rem;">
                <h4 style="color:var(--primary); margin:0 0 0.5rem 0; font-size:1rem;">Overall Annual CAS Evaluation</h4>
                <div style="font-size:2.2rem; font-weight:900; color:var(--text-main); line-height:1.2;">
                    ${overallGrade.grade} <span style="font-size:1.3rem; color:var(--primary);">[GPA ${overallGrade.gpa}]</span>
                </div>
                <div style="font-size:0.95rem; font-weight:700; color:var(--primary); margin-top:0.35rem;">
                    ${overallPercent.toFixed(1)}% (100% Formative Internal CAS) — ${overallGrade.desc}
                </div>
            </div>
        `;
    }

    html += `${feedbackCard}</div>`;
    wrap.innerHTML = html;
};

function getRatingColor(rating) {
    if(rating === 4) return '#16a34a'; // Advanced Green
    if(rating === 3) return '#2563eb'; // Proficient Blue
    if(rating === 2) return '#f59e0b'; // Basic Yellow/Orange
    if(rating === 1) return '#dc2626'; // Below basic Red
    return '#cbd5e1'; // Grey
}

async function renderPortfolioAttendance(studentId, wrap) {
    if (!wrap) return;
    wrap.innerHTML = `
        <div style="text-align:center; padding:2rem; color:var(--text-muted);">
            <i class="loader animate-spin" style="font-size:1.5rem; color:var(--primary);"></i>
            <p style="margin-top:0.5rem; font-size:0.85rem;">वास्तविक हाजिरी विवरण लोड हुँदैछ (Loading Real Student Attendance)...</p>
        </div>
    `;

    let attRecords = [];
    let portfolioNotes = "";
    let anecdotalRecords = [];

    try {
        const client = window.supabaseClient || window.supabase;
        if (client) {
            // Fetch real attendance records for this student
            const { data: attData, error: attErr } = await client
                .from("attendance")
                .select("date, status")
                .eq("student_id", studentId)
                .order("date", { ascending: false });

            if (!attErr && attData) {
                attRecords = attData;
            }

            // Fetch existing portfolio behavioral notes (gracefully handle missing student_portfolios table)
            let loadedLocal = false;
            if (!window._hgStudentPortfoliosMissing) {
                const { data: portData, error: portErr } = await client
                    .from("student_portfolios")
                    .select("behavioral_notes, anecdotal_records")
                    .eq("student_id", studentId)
                    .maybeSingle();

                if (!portErr && portData) {
                    portfolioNotes = portData.behavioral_notes || "";
                    anecdotalRecords = portData.anecdotal_records || [];
                    loadedLocal = true;
                } else if (portErr && (portErr.code === "PGRST205" || portErr.code === "42P01" || String(portErr.message || "").includes("student_portfolios"))) {
                    window._hgStudentPortfoliosMissing = true;
                }
            }
            if (!loadedLocal) {
                try {
                    const cached = JSON.parse(localStorage.getItem("hg_portfolio_notes_" + studentId) || "null");
                    if (cached) {
                        portfolioNotes = cached.behavioral_notes || "";
                        anecdotalRecords = cached.anecdotal_records || [];
                    }
                } catch (_) {}
            }
        }
    } catch (err) {
        console.warn("Could not fetch live attendance from Database, using local fallback", err);
    }

    // Process Attendance Metrics
    const totalDays = attRecords.length;
    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;

    const monthMap = {};

    attRecords.forEach(rec => {
        const norm = window.normalizeAttendanceRecord ? window.normalizeAttendanceRecord(rec) : null;
        const status = (norm ? norm.status : String(rec.status || "")).toUpperCase();
        if (status === 'P' || status === 'PRESENT') {
            presentCount++;
        } else if (status === 'L' || status === 'LATE') {
            presentCount++;
            lateCount++;
        } else if (status === 'A' || status === 'ABSENT') {
            absentCount++;
        }

        // Group by Nepali BS Month (e.g. 2083-05 -> Bhadra 2083)
        const monthKey = norm ? norm.monthKey : (rec.date ? rec.date.substring(0, 7) : 'Other');
        const monthLabel = norm ? norm.monthName : monthKey;
        if (!monthMap[monthKey]) {
            monthMap[monthKey] = { label: monthLabel, total: 0, present: 0, absent: 0, late: 0 };
        }
        monthMap[monthKey].total++;
        if (status === 'P' || status === 'PRESENT') monthMap[monthKey].present++;
        if (status === 'L' || status === 'LATE') { monthMap[monthKey].present++; monthMap[monthKey].late++; }
        if (status === 'A' || status === 'ABSENT') monthMap[monthKey].absent++;
    });

    const attPercentage = totalDays > 0 ? ((presentCount / totalDays) * 100).toFixed(1) : "0.0";
    
    let statusLabel = "रेकर्ड उपलब्ध छैन (No Records)";
    let statusColor = "#64748b"; // Slate grey
    let badgeBg = "#f1f5f9";

    if (totalDays > 0) {
        const pct = parseFloat(attPercentage);
        if (pct >= 90) {
            statusLabel = "उत्कृष्ट हाजिरी (Outstanding Attendance)";
            statusColor = "#16a34a";
            badgeBg = "#dcfce7";
        } else if (pct >= 75) {
            statusLabel = "नियमित हाजिरी (Regular Attendance)";
            statusColor = "#2563eb";
            badgeBg = "#dbeafe";
        } else if (pct >= 60) {
            statusLabel = "सन्तोषजनक हाजिरी (Satisfactory)";
            statusColor = "#f59e0b";
            badgeBg = "#fef3c7";
        } else {
            statusLabel = "कम उपस्थिति (Low Attendance - Action Needed)";
            statusColor = "#dc2626";
            badgeBg = "#fee2e2";
        }
    }

    let monthlyRowsHtml = "";
    Object.keys(monthMap).sort().reverse().forEach(mKey => {
        const mData = monthMap[mKey];
        const mPct = mData.total > 0 ? ((mData.present / mData.total) * 100).toFixed(1) : "0.0";
        monthlyRowsHtml += `
            <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:0.6rem 0.5rem; font-weight:700; color:var(--text-main);">${mData.label || mKey}</td>
                <td style="padding:0.6rem 0.5rem; text-align:center;">${mData.total}</td>
                <td style="padding:0.6rem 0.5rem; text-align:center; color:#16a34a; font-weight:700;">${mData.present}</td>
                <td style="padding:0.6rem 0.5rem; text-align:center; color:#dc2626; font-weight:700;">${mData.absent}</td>
                <td style="padding:0.6rem 0.5rem; text-align:center; color:#f59e0b;">${mData.late}</td>
                <td style="padding:0.6rem 0.5rem; text-align:right; font-weight:800; color:var(--primary);">${mPct}%</td>
            </tr>
        `;
    });

    if (!monthlyRowsHtml) {
        monthlyRowsHtml = `
            <tr>
                <td colspan="6" style="text-align:center; padding:1rem; color:var(--text-muted); font-size:0.8rem;">
                    अहिलेसम्म कुनै वास्तविक हाजिरी दर्ता गरिएको छैन। (No daily attendance records logged yet.)
                </td>
            </tr>
        `;
    }

    wrap.innerHTML = `
        <div class="card" style="margin-bottom:1rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #e2e8f0; padding-bottom:0.75rem; margin-bottom:1rem;">
                <div>
                    <h3 style="font-size:1rem; margin:0; color:var(--text-main); display:flex; align-items:center; gap:0.4rem;">
                        <i data-lucide="calendar-check" style="width:18px; height:18px; color:var(--primary);"></i>
                        वास्तविक हाजिरी तथा व्यवहार अवलोकन (Real-time Attendance & Behavior Log)
                    </h3>
                    <p style="font-size:0.78rem; color:var(--text-muted); margin:0.25rem 0 0 0;">
                        CDC 2076/2083 Portfolio Tab 2: Linked directly to daily student attendance database & anecdotal records.
                    </p>
                </div>
                <span style="background:${badgeBg}; color:${statusColor}; padding:0.35rem 0.75rem; border-radius:20px; font-weight:800; font-size:0.75rem; border:1px solid ${statusColor}40;">
                    ${statusLabel}
                </span>
            </div>

            <!-- Attendance Summary KPI Cards -->
            <div style="display:grid; grid-template-columns: repeat(4, 1fr); gap:0.75rem; margin-bottom:1.25rem;">
                <div style="background:#f8fafc; border:1px solid #cbd5e1; padding:0.75rem; border-radius:8px; text-align:center;">
                    <span style="font-size:0.7rem; color:var(--text-muted); font-weight:700; text-transform:uppercase;">कुल सञ्चालित दिन</span>
                    <div style="font-size:1.4rem; font-weight:800; color:var(--text-main); margin-top:0.25rem;">${totalDays}</div>
                    <span style="font-size:0.68rem; color:var(--text-muted);">Total Working Days</span>
                </div>
                <div style="background:#f0fdf4; border:1px solid #bbf7d0; padding:0.75rem; border-radius:8px; text-align:center;">
                    <span style="font-size:0.7rem; color:#15803d; font-weight:700; text-transform:uppercase;">उपस्थित दिन</span>
                    <div style="font-size:1.4rem; font-weight:800; color:#16a34a; margin-top:0.25rem;">${presentCount}</div>
                    <span style="font-size:0.68rem; color:#166534;">Days Present</span>
                </div>
                <div style="background:#fef2f2; border:1px solid #fecaca; padding:0.75rem; border-radius:8px; text-align:center;">
                    <span style="font-size:0.7rem; color:#b91c1c; font-weight:700; text-transform:uppercase;">अनुपस्थित दिन</span>
                    <div style="font-size:1.4rem; font-weight:800; color:#dc2626; margin-top:0.25rem;">${absentCount}</div>
                    <span style="font-size:0.68rem; color:#991b1b;">Days Absent</span>
                </div>
                <div style="background:#eff6ff; border:1px solid #bfdbfe; padding:0.75rem; border-radius:8px; text-align:center;">
                    <span style="font-size:0.7rem; color:#1d4ed8; font-weight:700; text-transform:uppercase;">उपस्थिति प्रतिशत</span>
                    <div style="font-size:1.4rem; font-weight:800; color:var(--primary); margin-top:0.25rem;">${attPercentage}%</div>
                    <span style="font-size:0.68rem; color:#1e40af;">Attendance %</span>
                </div>
            </div>

            <!-- Monthly Attendance Table -->
            <div style="margin-bottom:1.5rem;">
                <h4 style="font-size:0.85rem; font-weight:800; color:var(--text-main); margin-bottom:0.5rem; display:flex; align-items:center; gap:0.35rem;">
                    <i data-lucide="bar-chart-2" style="width:15px; height:15px; color:var(--primary);"></i>
                    मासिक हाजिरी विवरण (Monthly Attendance Breakdown)
                </h4>
                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:0.8rem; text-align:left;">
                        <thead>
                            <tr style="background:#f8fafc; border-bottom:2px solid #cbd5e1; color:var(--text-muted); font-size:0.72rem; font-weight:800; text-transform:uppercase;">
                                <th style="padding:0.5rem;">महिना / मिति (Month)</th>
                                <th style="padding:0.5rem; text-align:center;">सञ्चालन दिन</th>
                                <th style="padding:0.5rem; text-align:center;">उपस्थित</th>
                                <th style="padding:0.5rem; text-align:center;">अनुपस्थित</th>
                                <th style="padding:0.5rem; text-align:center;">विलम्ब</th>
                                <th style="padding:0.5rem; text-align:right;">उपस्थिति %</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${monthlyRowsHtml}
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Teacher Behavioral Notes & Anecdotal Records -->
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:1rem;">
                <h4 style="font-size:0.85rem; font-weight:800; color:var(--text-main); margin-top:0; margin-bottom:0.5rem; display:flex; align-items:center; gap:0.35rem;">
                    <i data-lucide="message-square" style="width:15px; height:15px; color:var(--primary);"></i>
                    व्यवहारिक अवलोकन तथा घटनावृत्त अभिलेख (Anecdotal & Behavioral Notes)
                </h4>
                <p style="font-size:0.75rem; color:var(--text-muted); margin-bottom:0.75rem;">
                    Record social-emotional conduct, peer interaction, emotional maturity, and special behavioral observations.
                </p>
                
                <textarea id="att-behavior-notes-${studentId}" class="form-input" rows="3" style="width:100%; margin-bottom:0.75rem; font-size:0.82rem;" placeholder="Record behavioral observations, social emotional traits, anecdotal notes...">${portfolioNotes}</textarea>
                
                <button class="btn btn-primary btn-sm" onclick="savePortfolioBehaviorNotes('${studentId}')">
                    <i data-lucide="save"></i> व्यवहारिक टिपोट सुरक्षित गर्नुहोस् (Save Behavior Log)
                </button>
            </div>
        </div>
    `;

    if (window.lucide) {
        lucide.createIcons();
    }
}

async function savePortfolioBehaviorNotes(studentId) {
    const textarea = document.getElementById("att-behavior-notes-" + studentId);
    if (!textarea) return;
    const notes = textarea.value.trim();

    try {
        try {
            const existing = JSON.parse(localStorage.getItem("hg_portfolio_notes_" + studentId) || "{}");
            existing.behavioral_notes = notes;
            existing.updated_at = new Date().toISOString();
            localStorage.setItem("hg_portfolio_notes_" + studentId, JSON.stringify(existing));
        } catch (_) {}

        const client = window.supabaseClient || window.supabase;
        if (client && !window._hgStudentPortfoliosMissing) {
            const { error } = await client
                .from("student_portfolios")
                .upsert({
                    student_id: studentId,
                    behavioral_notes: notes,
                    updated_at: new Date().toISOString()
                }, { onConflict: "student_id" });

            if (error) {
                if (error.code === "PGRST205" || error.code === "42P01" || String(error.message || "").includes("student_portfolios")) {
                    window._hgStudentPortfoliosMissing = true;
                } else {
                    throw error;
                }
            }
        }
        if (window.toast) {
            window.toast("व्यवहारिक अवलोकन टिपोट पोर्टफोलियोमा सुरक्षित गरियो (Behavior notes saved successfully)!");
        } else {
            alert("Behavior notes saved successfully!");
        }
    } catch (err) {
        console.error("Error saving behavior notes:", err);
        if (window.toast) {
            window.toast("सुरक्षित गर्दा त्रुटि भयो (Save failed): " + err.message);
        }
    }
}
window.savePortfolioBehaviorNotes = savePortfolioBehaviorNotes;

// ===== AI ACTIVITY GENERATOR FOR PORTFOLIO & CAS =====
window._aiActivitiesCache = {};

window.getLearningObjectivesForTheme = function(cls, subject, theme) {
    if (!cls || !subject) return [];
    const subjMap = { 
        "Nepali": "नेपाली", 
        "English": "English", 
        "Math": "Mathematics", 
        "Serophero": "हाम्रो सेरोफेरो", 
        "Social Studies": "सामाजिक अध्ययन", 
        "Science & Technology": "Science & Technology", 
        "Health & Physical": "Health, Physical & Creative Arts", 
        "Local Subject": "Local Subject" 
    };
    const sKey = subjMap[subject] || subject;
    
    // Resolve Class key across Playgroup, PG, Nursery, LKG, UKG, Class 1-5
    let targetClass = cls;
    if (/pg|playgroup/i.test(cls)) targetClass = "PG";
    else if (/nursery/i.test(cls)) targetClass = "Nursery";
    else if (/lkg/i.test(cls)) targetClass = "LKG";
    else if (/ukg/i.test(cls)) targetClass = "UKG";
    else {
        const gradeMatch = cls.match(/\d/);
        if (gradeMatch) targetClass = `Class ${gradeMatch[0]}`;
    }

    let criteria = [];
    if (window.CAS_CONFIG && window.CAS_CONFIG.subjects && window.CAS_CONFIG.subjects[sKey]) {
        const subjObj = window.CAS_CONFIG.subjects[sKey];
        if (subjObj[targetClass]) {
            criteria = subjObj[targetClass].criteria || [];
        } else if (subjObj[cls]) {
            criteria = subjObj[cls].criteria || [];
        }
    }
    if (theme && theme !== 'Others' && theme !== 'All Themes') {
        const baseTheme = theme.split('(')[0].trim().toLowerCase();
        criteria = criteria.filter(c => {
            if (!c.theme) return true;
            const cTheme = c.theme.split('(')[0].trim().toLowerCase();
            return cTheme === baseTheme || c.theme === theme;
        });
    }
    return criteria;
};

// ===== ACTIVE CATEGORY TRACKER =====
window._aiActiveCat = 'worksheet';

window.switchAICat = function(cat) {
    window._aiActiveCat = cat;
    window.renderSelectedAIActivities();
};

// ===== STRUCTURED JSON SCHEMA (shown to AI as example) =====
const AI_ACTIVITY_SCHEMA = `{
  "worksheet": [
    {
      "nepali_title": "परिवार चित्र र नाम लेखन",
      "english_title": "Family Picture Labeling Worksheet",
      "duration_minutes": 30,
      "materials": ["A4 worksheet with drawn family", "pencil", "color pencils", "eraser"],
      "objective_code": "N1.2",
      "phase1_hook": "Exact 5-minute warm-up: Teacher asks 'तिम्रो घरमा को को छन्?' Students call out names. Teacher writes on board: आमा, बुबा, दिदी, भाइ.",
      "phase2_task": "Students receive a pre-drawn family house worksheet. Task: (1) Write the Nepali name below each family member drawing. (2) Circle the father in red. (3) Underline the mother in blue. (4) Count total members and write the numeral in the box provided.",
      "phase3_conclusion": "Each student stands and says one complete sentence: 'मेरो परिवारमा X जना छन्।' Teacher gives verbal rubric feedback.",
      "evaluation_tip": "Level 1: Cannot label any member. Level 2: Labels 1-2 correctly. Level 3: Labels 3-4 with correct Nepali spelling. Level 4: All correct + speaks a full sentence about each member."
    }
  ],
  "creative": [
    {
      "nepali_title": "परिवारको चित्र कोर्ने",
      "english_title": "Drawing My Family",
      "duration_minutes": 30,
      "materials": ["Drawing paper", "crayons", "pencils"],
      "objective_code": "N1.2",
      "phase1_hook": "Teacher sings a short family rhyme and asks students to clap along.",
      "phase2_task": "Task: (1) Draw a picture of your family members. (2) Color the picture nicely. (3) Write your name at the top.",
      "phase3_conclusion": "Students hold up their drawings. Teacher praises their effort.",
      "evaluation_tip": "Level 1: Scribbles without form. Level 2: Draws stick figures. Level 3: Draws figures with some details. Level 4: Detailed drawing with labels."
    }
  ],
  "practical": [
    {
      "nepali_title": "परिवारका सदस्य गन्ने",
      "english_title": "Counting Family Members Activity",
      "duration_minutes": 30,
      "materials": ["Pebbles or counters", "small baskets"],
      "objective_code": "N1.2",
      "phase1_hook": "Teacher shows a basket of pebbles and says 'Let's count our family members using these stones.'",
      "phase2_task": "Task: (1) Take one pebble for each family member. (2) Count the total pebbles aloud. (3) Sort pebbles by adults and children.",
      "phase3_conclusion": "Students tell their partner how many pebbles they have.",
      "evaluation_tip": "Level 1: Cannot count to 3. Level 2: Counts correctly but cannot sort. Level 3: Counts and sorts correctly. Level 4: Explains the sorting rule."
    }
  ],
  "other": [
    {
      "nepali_title": "मेरो परिवार बारे बोल्ने",
      "english_title": "Speaking About My Family",
      "duration_minutes": 30,
      "materials": ["A toy microphone"],
      "objective_code": "N1.2",
      "phase1_hook": "Teacher holds a toy microphone and says 'Today we are on TV talking about our families!'",
      "phase2_task": "Task: (1) Pass the microphone around the circle. (2) Each child says their name. (3) Each child says who they love in their family.",
      "phase3_conclusion": "Teacher claps for every student after they speak.",
      "evaluation_tip": "Level 1: Refuses to speak. Level 2: Speaks 1-2 words. Level 3: Speaks a full sentence. Level 4: Speaks multiple sentences clearly."
    }
  ]
}`;

window.generateAIActivitiesForTheme = async function(cls, subject, theme) {
    const cacheKey = `${cls}_${subject}_${theme}`;
    if (window._aiActivitiesCache[cacheKey]) {
        return window._aiActivitiesCache[cacheKey];
    }

    const objectives = window.getLearningObjectivesForTheme(cls, subject, theme);

    // ===== BUILT-IN ECE INDICATORS FOR PG / NURSERY (no CAS config entries exist) =====
    // PG and Nursery have no entries in window.CAS_CONFIG.subjects.
    // We supply theme-aware developmental indicators so the AI can generate proper play-based activities.
    const ECE_INDICATORS = {
        PG: {
            default: [
                { code:'PG-SEN-1', skill:'Sensory Exploration', desc:'Explore objects through touch, sight and sound related to the theme using fingers, hands and eyes.' },
                { code:'PG-SEN-2', skill:'Sensory Exploration', desc:'Identify and name at least 2 primary colors and 2 basic shapes (circle, square) found in theme-related objects.' },
                { code:'PG-MOT-1', skill:'Fine Motor Skills', desc:'Engage in finger painting or clay moulding to create simple representations of theme-related objects.' },
                { code:'PG-MOT-2', skill:'Fine Motor Skills', desc:'Tear paper, crumple foil, or thread large beads as fine motor warm-up activities related to the theme.' },
                { code:'PG-LAN-1', skill:'Language & Communication', desc:'Imitate 1-word labels for theme-related objects when teacher names them (e.g., "आमा", "घर", "रूख").' },
                { code:'PG-LAN-2', skill:'Language & Communication', desc:'Listen to and attempt to echo a 4-line action rhyme about the theme with hand clapping and body movements.' },
                { code:'PG-COG-1', skill:'Cognitive & Sorting', desc:'Sort 4-6 theme-related objects into 2 groups by color (red/not red) or size (big/small) with teacher guidance.' },
                { code:'PG-SOC-1', skill:'Social & Emotional', desc:'Participate in a shared sensory play activity with 2-3 classmates, taking turns and sharing materials.' }
            ]
        },
        Nursery: {
            default: [
                { code:'NUR-PHO-1', skill:'Phonological Awareness', desc:'Identify and repeat the beginning sound of 3 theme-related words (e.g., "म" in मामा, "घ" in घर).' },
                { code:'NUR-PHO-2', skill:'Phonological Awareness', desc:'Clap the syllables in theme-related words and identify words that rhyme.' },
                { code:'NUR-VOC-1', skill:'Vocabulary Development', desc:'Name 5 theme-related objects or pictures and use them in a 3-word spoken phrase.' },
                { code:'NUR-LIS-1', skill:'Listening & Comprehension', desc:'Listen to a 4-line story or rhyme about the theme and point to the correct picture when asked.' },
                { code:'NUR-MOT-1', skill:'Fine Motor & Pre-writing', desc:'Trace dotted outlines of theme-related shapes and simple letters with a pencil without lifting the hand.' },
                { code:'NUR-SOR-1', skill:'Sorting & Classification', desc:'Sort 6 theme-related picture cards into 2 categories (e.g., family members vs. objects) and explain the rule.' },
                { code:'NUR-CRE-1', skill:'Creative Expression', desc:'Draw a simple picture related to the theme using 2-3 colors and tell the teacher one sentence about it.' },
                { code:'NUR-SOC-1', skill:'Social Participation', desc:'Participate in a 4-line group action rhyme about the theme, performing gestures with classmates.' }
            ]
        }
    };

    // ===== MERGE CAS CONFIG INDICATORS WITH BUILT-IN ECE INDICATORS =====
    let allObjectives = [...objectives];

    // For PG/Nursery — CAS config is empty so inject built-in ECE indicators
    if (allObjectives.length === 0) {
        if (/pg|playgroup/i.test(cls)) {
            allObjectives = ECE_INDICATORS.PG.default;
        } else if (/nursery/i.test(cls)) {
            allObjectives = ECE_INDICATORS.Nursery.default;
        }
    }

    // Build the objectives text sent to the AI
    const objText = allObjectives.length > 0
        ? allObjectives.map((o, i) =>
            `  ${i+1}. [${o.code||'OBJ'}] Category: "${o.skill||''}" → Competency: "${o.desc||''}"` +
            (o.theme ? ` (Theme: ${o.theme})` : '')
          ).join('\n')
        : `  - No specific CAS indicators found. Generate 3 activities per category using best-practice pedagogy for ${cls} ${subject} under theme "${theme}".`;

    // How many indicators we have — used to guide distribution across categories
    const totalIndicators = allObjectives.length;
    // Reduce max activities per category from 3 to 2 to prevent hitting AI max token limits
    const perCatCount = Math.max(1, Math.min(2, Math.ceil(totalIndicators / 4)));

    // Determine cognitive tier for class-level instructions
    const isECE = /pg|playgroup|nursery|lkg|ukg/i.test(cls);
    const isGrade1_2 = /class\s*[12]|grade\s*[12]/i.test(cls);
    const isGrade3 = /class\s*3|grade\s*3/i.test(cls);
    const isGrade4_5 = /class\s*[45]|grade\s*[45]/i.test(cls);

    let cogTier = '';
    let classSpecificNote = ''; // extra guidance injected into prompt for edge classes
    if (/pg|playgroup/i.test(cls)) {
        cogTier = 'PG/Playgroup: PURE SENSORY PLAY. No writing, no reading, no pencil tasks. ONLY: finger painting, palm printing, clay moulding, sorting colored objects, shaking rattles, touching textures, 1-word naming when teacher points. Activities must last 15-20 minutes and involve full body engagement.';
        classSpecificNote = `IMPORTANT FOR PG CLASS: Every activity must be completely play-based. The worksheet category for PG means a SENSORY EXPLORATION SHEET (e.g., a sheet to finger-paint on, not written questions). The creative category means clay/paint/collage. The practical category means sorting real objects in baskets. The other category means action songs or group circle games. NO pencil writing tasks AT ALL for PG.`;
    } else if (/nursery/i.test(cls)) {
        cogTier = 'Nursery: Pre-literacy and pre-numeracy play. 4-line action rhymes with hand gestures. Sorting 5-6 objects by one property (color, size). Tracing large dotted shapes. Oral sentence completion (teacher says first half, child says rest). Picture book read-aloud with pointing. No independent writing.';
        classSpecificNote = `IMPORTANT FOR NURSERY CLASS: Worksheet activities = tracing dotted letters/numbers or coloring pre-drawn pictures with labels read aloud by teacher. Creative activities = tearing and pasting, finger painting, simple craft with teacher help. Practical = sensory bins, object sorting, matching real objects to pictures. Other = action rhymes, circle time Q&A, show-and-tell. No sentence-level writing.`;
    } else if (/lkg/i.test(cls)) {
        cogTier = 'LKG: Early literacy/numeracy. Trace अ to ज्ञ and A to Z. Match picture to 2-letter word. Count 1-10 with real objects. Color within bold outlines. Oral identification — teacher shows, child names. Short 4-line rhyme recitation with rhythm clapping. No independent sentence construction.';
        classSpecificNote = `IMPORTANT FOR LKG: Use the EXACT CAS indicators above. Each worksheet = one specific letter/number/shape tracing task from the indicator. Each creative = coloring, craft or rhyme performance. Each practical = real object handling, sorting, counting. Each discussion = teacher-led Q&A using vocabulary from the indicator.`;
    } else if (/ukg/i.test(cls)) {
        cogTier = 'UKG: Beginning writing and numeracy. Write 2-letter words (घर, आमा, सूर्य). Write numbers 1-20. Simple labeling (draw a tree, write "रूख" below). 4-line poem recitation with actions. Simple picture comprehension: teacher shows, child answers 1-sentence. Short show-and-tell.';
        classSpecificNote = `IMPORTANT FOR UKG: Use the EXACT CAS indicators above. Worksheet = writing practice from the indicator (exact letters, words, or numbers specified in the indicator desc). Creative = art with labeling. Practical = concrete object activities matching the indicator. Other = oral rhyme/Q&A from the indicator topic.`;
    } else if (isGrade1_2) {
        cogTier = 'Class 1-2: 1-2 sentence writing with word bank support. Picture labeling with 2-4 words. Fill-in-the-blank with a box of answer choices. 2-digit addition/subtraction on paper. Role play using given dialogue script. Short 3-step experiments.';
        classSpecificNote = `For ${cls}: Ensure task complexity matches the indicator. For reading indicators — write the actual comprehension question text. For writing indicators — write the sentence frame. For math indicators — write the actual number problem. For oral indicators — write the exact role-play script opener.`;
    } else if (isGrade3) {
        cogTier = 'Class 3: 3-sentence paragraph comprehension (provided text). 3-line creative writing using a prompt. 3-digit arithmetic with steps shown. Small group activity: 3-4 students make a chart and present. Guided writing frame with blanks at key points.';
        classSpecificNote = `For ${cls}: Map each activity directly to its indicator. For comprehension indicators — write the actual passage text (3-4 sentences) and 2 questions. For writing indicators — provide a sentence starter. For science indicators — write exact observation table columns.`;
    } else if (isGrade4_5) {
        cogTier = `${cls}: Higher-order literacy and numeracy. Literary analysis (कथा/कविता/निबन्ध): identify theme, character, moral, figure of speech. 2-paragraph argumentative or descriptive essay. Science: hypothesis → experiment → data table → conclusion. Math: 4-digit word problem solving with steps. Debate or structured discussion. Community interview project.`;
        classSpecificNote = `IMPORTANT FOR ${cls} (Upper Primary): Themes in Nepali/English may be LITERARY GENRES (e.g., कथा, कविता, निबन्ध, संवाद, जीवनी, व्यावहारिक लेखन) or FUNCTIONAL LANGUAGE contexts. For literary themes: worksheet = comprehension questions + figure of speech identification. Creative = write an original poem/story in that genre. Practical = create a project board or interview. Other = debate, reader's theater, or genre presentation. For Science/Social: use full scientific method or case study approach.`;
    }

    // Build subject-specific pedagogy hint
    let subjectHint = '';
    if (/nepali|नेपाली/i.test(subject)) {
        if (isGrade4_5) {
            subjectHint = 'Nepali Class 4-5 Subject Focus: Literary forms (कविता, कथा, निबन्ध, जीवनी, संवाद, चिठी). Activities must address: reading comprehension, literary device identification (अनुप्रास, उपमा, रूपक), critical appreciation, essay writing, letter/application writing. Use ACTUAL text excerpts or model sentences from the indicator.'
        } else {
            subjectHint = 'Nepali Subject Focus: बोलाइ (speaking), पढाइ (reading), लेखाइ (writing), शब्द भण्डार (vocabulary), व्याकरण (grammar). Write actual Nepali words/sentences from the theme in activities. Use Devanagari script throughout.';
        }
    } else if (/english/i.test(subject)) {
        if (isGrade4_5) {
            subjectHint = 'English Class 4-5 Subject Focus: Functional communicative language. Themes like "Requesting", "Expressing Quantity", "Making Comparisons", "Narrating Past Events". Worksheet = fill-in the correct form, sentence transformation. Creative = write a short dialogue, letter, or story in that function. Practical = real-world simulation (shopping roleplay, giving directions). Other = information gap discussion.';
        } else if (isECE) {
            subjectHint = 'English for ECE: Focus on phonics (letter sounds), simple vocabulary (colors, numbers, body parts, family words), action songs. Speak and gesture — no independent writing for PG/Nursery.';
        } else {
            subjectHint = 'English Subject Focus: Listening, Speaking, Reading, Writing (LSRW). Use English words and sentences in activities. For Class 1-3: phonics, sight words, simple sentence construction, picture comprehension.';
        }
    } else if (/math|mathematics/i.test(subject)) {
        if (isGrade4_5) {
            subjectHint = 'Mathematics Class 4-5 Focus: Geometry (ज्यामिति), Arithmetic (अङ्कगणित), Measurement (नाप), Statistics (तथ्याङ्कशास्त्र), Algebra (बीजगणित). Worksheet = solve actual word problems or prove a property. Practical = measure real objects or collect/graph data. Creative = create a geometry design. Other = math debate or estimation challenge.';
        } else if (isECE) {
            subjectHint = 'Mathematics for ECE: Use ONLY real concrete objects. Count stones, sort blocks, match shapes. NO abstract symbols for PG/Nursery. LKG: count 1-10 with fingers + objects. UKG: write numbers 1-20.';
        } else {
            subjectHint = 'Mathematics Focus: Number sense, operations, geometry, measurement. Use real manipulatives (stones, sticks, beads) for Class 1-2. Concrete→Pictorial→Abstract (CPA) approach. Write actual number problems in activities.';
        }
    } else if (/serophero|सेरोफेरो/i.test(subject)) {
        subjectHint = 'हाम्रो सेरोफेरो Focus: Environment, community, living things, culture, daily life. Use local materials and real objects. Field observation, community walk, bring specimens. Activities must connect to students’ immediate local surroundings.';
    } else if (/science/i.test(subject)) {
        subjectHint = 'Science & Technology Class 4-5 Focus: Scientific method — Observe → Hypothesize → Experiment → Record → Conclude. Worksheet = fill observation table (actual column headers from indicator). Practical = simple experiment with local materials (water, soil, plants, mirror, battery). Creative = science model or poster. Other = science debate or data presentation.';
    } else if (/social/i.test(subject)) {
        subjectHint = 'Social Studies Class 4-5 Focus: Community, citizenship, history, geography, economics. Use maps, timelines, community interview, news clipping analysis. Worksheet = map labeling or timeline construction. Practical = community survey or field visit. Other = mock parliament or citizenship debate.';
    } else if (/health|physical/i.test(subject)) {
        subjectHint = 'Health, Physical & Creative Arts Class 4-5 Focus: Topics cover personal hygiene, nutrition, disease, safety, physical exercise (yoga, athletics), drawing, music, dance. Each activity type maps to a different domain — health theory (worksheet), creative arts (creative), physical exercise (practical), discussion on health issues (other).';
    } else if (/local/i.test(subject)) {
        subjectHint = 'Local Subject Focus: Root activities in the immediate local community. Use local place names, local occupations, local festival practices, local flora/fauna. Each activity must feel like it belongs to THIS school’s community.';
    }

    const promptText = `You are a Master Curriculum & Pedagogy AI for Nepal CDC Primary Education (PG to Grade 5).
You specialize in translating CAS (Continuous Assessment System) learning outcome indicators into CONCRETE, CLASSROOM-READY lesson activities that subject teachers can directly deliver in class.

========= ASSIGNMENT =========
Create PRACTICAL TEACHING ACTIVITIES for:
  Class   : ${cls}
  Subject : ${subject}
  Theme   : ${theme}

========= COGNITIVE LEVEL FOR ${cls} =========
${cogTier}

========= SUBJECT-SPECIFIC APPROACH =========
${subjectHint}

${classSpecificNote ? `========= CLASS-SPECIFIC INSTRUCTION =========
${classSpecificNote}

` : ''}========= CAS LEARNING OUTCOME INDICATORS (${totalIndicators} total for this class+subject+theme) =========
These are the EXACT competency descriptors from the school's CAS evaluation register.
YOUR ACTIVITIES MUST DIRECTLY TEACH THESE SPECIFIC COMPETENCIES — not generic skills.

${objText}

========= YOUR TASK =========
Distribute the ${totalIndicators} indicators above across 4 activity categories.
Generate ${perCatCount} activities per category (total = ${perCatCount * 4} activities).

For EACH activity:
- Pick ONE indicator from the list above as its direct target
- Design the entire activity to teach THAT SPECIFIC competency in the ${cls} classroom
- Use the indicator's exact "desc" as the learning goal for this activity
- Set objective_code to the EXACT code (e.g., "NEP-1-1-2", "LKG-NEP-T1-3", "MAT-4-2-1", "PG-SEN-1", "NUR-PHO-2")
- Do NOT reuse the same indicator for two different activities

Category definitions — assign activities based on what the indicator requires:
  worksheet  → Reading, writing, tracing, filling blanks, matching, comprehension, grammar, arithmetic on paper or worksheet
  creative   → Drawing, painting, clay, craft, song composition, poem writing, drama, storytelling, art expression
  practical  → Hands-on experiment, observation, field work, sorting real objects, measuring, collecting specimens, building models
  other      → Oral Q&A, role play, action rhyme, peer teaching, debate, show-and-tell, self-assessment, group presentation

========= STRICT CONTENT RULES =========
NEVER write generic filler like "Do a worksheet" or "Have a group discussion".
INSTEAD write the ACTUAL classroom content:
  phase1_hook    → Write the EXACT 5-min warm-up: a specific song lyric, riddle question text, real object to pass around, or question to ask students
  phase2_task    → Write NUMBERED steps with ACTUAL content matching the indicator:
    • Worksheet  → Write the actual 2-3 questions, fill-in-blank sentences, or matching items from the indicator topic
    • Creative   → Write exact art steps: what to draw/make, what materials to use, what to label
    • Practical  → Write exact experiment steps and observation table column headers
    • Other/Oral → Write the exact discussion questions or role-play dialogue opening lines
  phase3_conclusion → Say exactly HOW students share (pair share, class gallery, stand & say, hold up worksheet) and what the teacher writes/says as summary
  evaluation_tip → Give SPECIFIC Level 1, 2, 3, 4 behavioral descriptors for what students at each level actually DO or PRODUCE for this activity
  materials      → List REAL locally-available low-cost items (e.g., "river pebbles", "old newspaper", "A4 worksheet", "Devanagari alphabet chart") — NOT "craft materials"
  duration_minutes → Realistic duration for ${cls} attention span (PG/Nursery: 15-20 min, LKG/UKG: 20-25 min, Class 1-3: 30 min, Class 4-5: 40 min)

========= REQUIRED JSON FORMAT =========
${AI_ACTIVITY_SCHEMA}

CRITICAL INSTRUCTION: You MUST output all 4 categories ("worksheet", "creative", "practical", "other") in your JSON. Do not omit any category.
Return ONLY valid JSON. No markdown code fences. No explanatory text. Start with { and end with }.`;


    let aiResultText = '';

    // 1. Try GLM API FIRST via authenticated glm-proxy Edge Function (or runtime key fallback)
    const glmModels = ['glm-4-flash-250414', 'glm-4.7-flash', 'glm-4-flash', 'glm-4'];
    if (typeof window.callGlmCompletion === 'function') {
        for (const model of glmModels) {
            if (aiResultText) break;
            try {
                const resData = await window.callGlmCompletion({
                    model,
                    messages: [
                        { role: 'system', content: 'You are a Master Curriculum & Pedagogy Specialist AI for Nepal CDC primary schools (PG-Grade 5). ALWAYS output valid JSON with the EXACT schema provided. Never use markdown fences. Never output prose. Start your reply with { and end with }.' },
                        { role: 'user', content: promptText }
                    ],
                    temperature: 0.65,
                    max_tokens: 4000
                });
                const txt = resData.choices?.[0]?.message?.content || '';
                if (txt && txt.includes('worksheet')) { aiResultText = txt; break; }
            } catch(e) { console.warn(`GLM proxy fetch failed (${model}):`, e); }
        }
    }

    // 2. Fallback to Gemini API
    if (!aiResultText) {
        const geminiKey = (() => {
            try {
                const overrideEl = document.getElementById('ai-key-override');
                const override = overrideEl?.value?.trim() || localStorage.getItem('gemini_key_override');
                if (override && override.length > 10) return override;
            } catch(_) {}
            if (typeof window.getActiveGeminiKey === 'function') {
                const k = window.getActiveGeminiKey();
                if (k) return k;
            }
            return '';
        })();
        if (geminiKey) {
            for (const model of ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-flash-8b']) {
                try {
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
                    const resp = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: promptText }] }],
                            generationConfig: { temperature: 0.65, maxOutputTokens: 4000 }
                        })
                    });
                    if (resp.ok) {
                        const resJson = await resp.json();
                        const txt = resJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
                        if (txt && txt.includes('worksheet')) { aiResultText = txt; break; }
                    }
                } catch(e) { console.warn('Gemini fetch attempt failed:', e); }
            }
        }
    }

    // 3. Parse JSON — handle markdown fences
    let parsedData = null;
    if (aiResultText) {
        try {
            // Strip markdown fences if present
            const cleaned = aiResultText.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
            const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
            if (jsonMatch) parsedData = JSON.parse(jsonMatch[0]);
        } catch(e) {
            console.error('Error parsing AI JSON:', e);
            // Try to extract partial JSON per category
            try {
                const partial = {};
                ['worksheet','creative','practical','other'].forEach(cat => {
                    const m = aiResultText.match(new RegExp(`"${cat}"\\s*:\\s*(\\[[\\s\\S]*?\\])(?=\\s*,\\s*"(worksheet|creative|practical|other)"|\\s*\\})`, 'i'));
                    if (m) { try { partial[cat] = JSON.parse(m[1]); } catch(_) {} }
                });
                if (Object.keys(partial).length > 0) parsedData = partial;
            } catch(_) {}
        }
    }

    // 4. Smart fallback with STRUCTURED fields (not flat description)
    if (!parsedData) parsedData = {};
    
    const firstObj = objectives[0] || {};
    const skillName = firstObj.skill || theme;
    const objCode = firstObj.code || `${cls.replace(/\s+/g,'').substring(0,4).toUpperCase()}-1`;
    const isECEf = /pg|playgroup|nursery|lkg|ukg/i.test(cls);
    const isUpperf = /class\s*[45]|grade\s*[45]/i.test(cls);

    const makeFallback = (nepTitle, engTitle, mat, hook, task, conclude, evalTip, code) => ({
        nepali_title: nepTitle,
        english_title: engTitle,
        duration_minutes: isECEf ? 20 : isUpperf ? 40 : 30,
        materials: mat,
        objective_code: code || objCode,
        phase1_hook: hook,
        phase2_task: task,
        phase3_conclusion: conclude,
        evaluation_tip: evalTip
    });

    const smartFallbackData = {
        worksheet: [
                makeFallback(
                    `${theme} — लिखित कार्यपत्र १`,
                    `${theme} Written Worksheet 1`,
                    isECEf ? ['चित्र कार्ड', 'रङ पेन्सिल'] : ['कार्यपत्र', 'सिसाकलम', 'मेट्ने रबर'],
                    `शिक्षकले '${theme}' सँग सम्बन्धित एउटा रमाइलो प्रश्न सोध्नुहोस् जस्तै: "${theme} भनेको के हो?" र विद्यार्थीहरूको जवाफ सुन्नुहोस्।`,
                    isECEf
                        ? `(१) ${theme} सम्बन्धित चित्रमा रङ भर्न लगाउने। (२) चित्रको नाम शिक्षकसँगै भन्न लगाउने। (३) सरल आकार तान्न लगाउने।`
                        : isUpperf
                            ? `(१) ${theme} विषयमा ४-५ वटा विश्लेषणात्मक प्रश्नहरू कार्यपत्रमा दिइन्छन्। (२) विद्यार्थीहरूले अनुच्छेद पढेर प्रश्नको उत्तर लेख्छन्। (३) तालिका भर्छन् — ${skillName} सम्बन्धित डाटा।`
                            : `(१) ${theme} बारे ३ वटा प्रश्न कार्यपत्रमा दिइन्छन्। (२) विद्यार्थीहरूले शब्द र चित्र जोडा मिलाउँछन्। (३) रिक्त स्थान भर्छन्।`,
                    `प्रत्येक विद्यार्थीले आफ्नो उत्तर कक्षामा सुनाउँछन्। शिक्षकले सारसङ्ग्रह गर्छन्।`,
                    `स्तर १: कुनै उत्तर दिन नसकेमा। स्तर २: आधा सही। स्तर ३: धेरैजसो सही। स्तर ४: सबै सही र व्याख्या सहित।`,
                    objCode
                ),
                makeFallback(
                    `${theme} — भाषिक अभ्यास कार्यपत्र`,
                    `${theme} Language Practice Worksheet`,
                    ['कापी', 'कलम', 'शब्दकार्ड'],
                    `बोर्डमा ${theme} सम्बन्धित ३ वटा मुख्य शब्दहरू लेख्नुहोस् र विद्यार्थीहरूलाई अर्थ अनुमान गराउनुहोस्।`,
                    isECEf
                        ? `(१) शब्द सुन्ने र दोहोर्याउने। (२) शब्दको पहिलो अक्षर ट्रेस गर्ने।`
                        : `(१) दिइएका शब्दहरूको वाक्यमा प्रयोग गर्ने। (२) सही वर्तनी रोज्ने। (३) आफ्नो एउटा वाक्य लेख्ने।`,
                    `जोडीमा उत्तर साटासाट गरी जाँच्छन्। शिक्षकले सामूहिक प्रतिक्रिया दिन्छन्।`,
                    `स्तर १: शब्द पनि लेख्न नसकेमा। स्तर २: शब्द लेखेमा। स्तर ३: वाक्य बनाएमा। स्तर ४: मौलिक वाक्य + सही वर्तनी।`,
                    objCode
                ),
                makeFallback(
                    `${theme} — सङ्ख्यात्मक/तथ्य अभ्यास`,
                    `${theme} Factual Practice`,
                    ['तथ्य कार्ड', 'कापी', 'पेन्सिल'],
                    `शिक्षकले ${theme} सम्बन्धित एक छोटो कथा वा उदाहरण सुनाउँछन् र विद्यार्थीहरूलाई के-के याद रह्यो सोध्छन्।`,
                    `(१) ३ वटा सत्य/असत्य प्रश्नमा उत्तर लेख्ने। (२) खाली ठाउँ भर्ने। (३) चित्र र शब्द जोडा मिलाउने।`,
                    `कक्षामा जवाफ शेयर गर्छन्। शिक्षकले सही उत्तर बताउँछन्।`,
                    `स्तर १-४ मापन: सही उत्तरको सङ्ख्या र स्वतन्त्रताको आधारमा।`,
                    objCode
                )
            ],
            creative: [
                makeFallback(
                    `${theme} — सृजनात्मक कला निर्माण`,
                    `${theme} Creative Art Making`,
                    isECEf ? ['प्ले-डग/माटो', 'प्लेन कागज', 'रङ'] : ['चार्टपेपर', 'स्केच पेन', 'पुरानो पत्रिका', 'कैंची'],
                    `शिक्षकले ${theme} बारे एउटा छोटो रमाइलो बालगीत गाउनुहोस् र विद्यार्थीहरूलाई साथमा ताली बजाउन लगाउनुहोस्।`,
                    isECEf
                        ? `(१) माटो/प्ले-डगबाट ${theme} सम्बन्धित आकार बनाउने। (२) रङ भर्ने वा टाँस्ने।`
                        : `(१) ${theme} विषयमा चार्टपेपरमा पोस्टर बनाउने — चित्र, रङ र शीर्षक सहित। (२) ३ वटा मुख्य सन्देश लेख्ने। (३) सजाउने।`,
                    `आफ्नो कलाकृति बोर्डमा टाँसेर कक्षामा परिचय दिन्छन्।`,
                    `स्तर १: केही पनि बनाउन नसकेमा। स्तर २: साधारण आकार। स्तर ३: रङ र शीर्षक सहित। स्तर ४: मौलिक डिजाइन + प्रस्तुति।`,
                    objCode
                ),
                makeFallback(
                    `${theme} — बालगीत रचना र प्रस्तुति`,
                    `${theme} Rhyme Composition & Performance`,
                    ['कापी', 'कलम'],
                    `शिक्षकले ${theme} बारे पहिलो २ लाइन गाएर देखाउनुहोस्: "[थिम नाम]... [थिम नाम]..."`,
                    `(१) जोडीमा बसेर ${theme} बारे ४ लाइनको बालगीत लेख्ने। (२) लय र ताल मिलाउने। (३) हाउभाउ थप्ने।`,
                    `प्रत्येक जोडीले आफ्नो बालगीत गाएर प्रस्तुत गर्छन्। कक्षाले ताली बजाउँछ।`,
                    `स्तर १: केही लेख्न नसकेमा। स्तर २: २ लाइन। स्तर ३: ४ लाइन सही तालसहित। स्तर ४: मौलिक बालगीत + हाउभाउ प्रस्तुति।`,
                    objCode
                ),
                makeFallback(
                    `${theme} — मोडेल/नमुना निर्माण`,
                    `${theme} Model Making`,
                    ['कागज', 'काँचो सामग्री', 'गोन्द', 'कैंची'],
                    `${theme} सम्बन्धित एउटा वास्तविक वस्तु देखाउनुहोस् र "यो कसरी बनाउने होला?" सोध्नुहोस्।`,
                    `(१) उपलब्ध सामग्रीबाट ${theme} प्रतिनिधित्व गर्ने नमुना बनाउने। (२) रङ र सजावट गर्ने। (३) नाम लेख्ने।`,
                    `नमुना देखाउँदै यसको बारेमा २ वाक्य भन्छन्।`,
                    `स्तर १-४: सिर्जनात्मकता, सम्पूर्णता र प्रस्तुतिको आधारमा।`,
                    objCode
                )
            ],
            practical: [
                makeFallback(
                    `${theme} — प्रयोगात्मक अवलोकन कार्य`,
                    `${theme} Practical Observation Activity`,
                    isECEf ? ['वास्तविक वस्तुहरू', 'टोकरी'] : ['अवलोकन तालिका', 'पेन्सिल', 'लूप/माइक्रोस्कोप यदि उपलब्ध'],
                    `${theme} सम्बन्धित एउटा वास्तविक वस्तु अगाडि राख्नुहोस् र "यसलाई राम्ररी हेर्दा के देख्यौ?" सोध्नुहोस्।`,
                    isECEf
                        ? `(१) वस्तुलाई छुने, सुँघ्ने, हेर्ने। (२) रङ र आकार भन्ने। (३) टोकरीमा वर्गीकरण गर्ने।`
                        : isUpperf
                            ? `(१) अवलोकन तालिका भर्ने (रङ, आकार, गुण, भिन्नता)। (२) परिकल्पना लेख्ने। (३) तथ्याङ्क सङ्कलन गर्ने। (४) निष्कर्ष लेख्ने।`
                            : `(१) वस्तु हेर्ने र नाम भन्ने। (२) चित्र बनाउने। (३) एक वाक्यमा गुण लेख्ने।`,
                    `समूहले आफ्नो अवलोकन प्रस्तुत गर्छन्। शिक्षकले मुख्य बुँदाहरू लेख्छन्।`,
                    `स्तर १: अवलोकन गर्न नसकेमा। स्तर २: केही गुण भनेमा। स्तर ३: तालिका पूरा भरेमा। स्तर ४: निष्कर्ष + तुलना सहित।`,
                    objCode
                ),
                makeFallback(
                    `${theme} — वर्गीकरण र छनोट खेल`,
                    `${theme} Sorting & Classification Game`,
                    ['वर्गीकरण कार्ड/वस्तु', 'लेबल', 'टेबल'],
                    `मिश्रित वस्तुहरू टेबलमा फिजाउनुहोस् र "यीमध्ये कुन ${theme} सँग मिल्दछ?" सोध्नुहोस्।`,
                    `(१) नियम अनुसार वस्तुहरू छुट्याउने। (२) सही समूहमा राख्ने। (३) किन राखियो भनी कारण लेख्ने वा भन्ने।`,
                    `प्रत्येक समूहले आफ्नो वर्गीकरण देखाउँछन् र कारण बताउँछन्।`,
                    `स्तर १: वर्गीकरण गर्न नसकेमा। स्तर २: आंशिक सही। स्तर ३: सबै सही। स्तर ४: कारण + नयाँ नियम प्रस्ताव गरेमा।`,
                    objCode
                )
            ],
            other: [
                makeFallback(
                    `${theme} — भूमिका अभिनय`,
                    `${theme} Role Play`,
                    ['भूमिका कार्ड', 'साधारण पोसाक/सामग्री'],
                    `${theme} सम्बन्धित एउटा परिदृश्य (scenario) बताउनुहोस्: "मानौं तिमी [पात्र] हौ..."`,
                    `(१) भूमिका कार्ड वितरण गर्ने। (२) ३-५ मिनेटको भूमिका अभिनय तयार गर्ने। (३) कक्षामा प्रस्तुत गर्ने।`,
                    `अभिनय पछि — "मुख्य सिकाइ के थियो?" छलफल। शिक्षकले सारसङ्ग्रह गर्छन्।`,
                    `स्तर १: भाग नलिएमा। स्तर २: साधारण संवाद। स्तर ३: स्वाभाविक संवाद + भाव। स्तर ४: मौलिक संवाद + विषयवस्तु बुझाइ।`,
                    objCode
                ),
                makeFallback(
                    `${theme} — समूह छलफल र प्रस्तुति`,
                    `${theme} Group Discussion & Presentation`,
                    ['छलफल प्रश्न कार्ड', 'मार्कर', 'बोर्ड'],
                    `${theme} बारे एउटा विचारोत्तेजक प्रश्न सोध्नुहोस्: "तिमीहरूलाई ${theme} किन महत्त्वपूर्ण लाग्छ?"`,
                    `(१) ३-४ जनाको समूह बनाउने। (२) प्रश्न कार्डमा दिइएका प्रश्नहरूमा छलफल गर्ने। (३) मुख्य निचोड लेख्ने।`,
                    `प्रत्येक समूहको एक प्रतिनिधिले निचोड प्रस्तुत गर्छन्।`,
                    `स्तर १: छलफलमा भाग नलिएमा। स्तर २: थोरै बोलेमा। स्तर ३: सक्रिय भागीदारी। स्तर ४: नेतृत्व + तर्कपूर्ण प्रस्तुति।`,
                    objCode
                ),
                makeFallback(
                    `${theme} — मौखिक प्रश्नोत्तर र स्वमूल्याङ्कन`,
                    `${theme} Oral Q&A and Self-Assessment`,
                    ['प्रश्न कार्ड', 'स्वमूल्याङ्कन फारम'],
                    `शिक्षकले ${theme} सम्बन्धित ३ वटा मौखिक प्रश्न सोध्छन् र विद्यार्थीहरूले हात उठाएर जवाफ दिन्छन्।`,
                    `(१) प्रश्न कार्डबाट एक-एक गरी प्रश्न सोध्ने। (२) विद्यार्थीहरूले उत्तर दिने। (३) साथीहरूले सही/गलत भन्ने। (४) स्वमूल्याङ्कन फारम भर्ने।`,
                    `कति प्रश्न सही भयो गन्ती गर्छन्। शिक्षकले कठिन प्रश्नहरूको व्याख्या गर्छन्।`,
                    `स्तर १: कुनै प्रश्न सही भएन। स्तर २: १-२ सही। स्तर ३: ३-४ सही। स्तर ४: सबै सही + थप व्याख्या।`,
                    objCode
                )
            ]
        };

    // Merge fallback arrays into parsedData where AI failed or omitted categories
    if (!parsedData.worksheet || !parsedData.worksheet.length) parsedData.worksheet = smartFallbackData.worksheet;
    if (!parsedData.creative || !parsedData.creative.length) parsedData.creative = smartFallbackData.creative;
    if (!parsedData.practical || !parsedData.practical.length) parsedData.practical = smartFallbackData.practical;
    if (!parsedData.other || !parsedData.other.length) parsedData.other = smartFallbackData.other;

    window._aiActivitiesCache[cacheKey] = parsedData;
    return parsedData;
};
window.renderSelectedAIActivities = function() {
    const cls = window.PORTFOLIO_STATE.currentClass;
    const subject = window.PORTFOLIO_STATE.currentSubject;
    const theme = window.PORTFOLIO_STATE.currentTheme;
    const container = document.getElementById('ai-activities-container');
    if (!container) return;

    const cacheKey = `${cls}_${subject}_${theme}`;
    const data = window._aiActivitiesCache[cacheKey];

    const escapeH = (str) => String(str||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');

    const catConfig = [
        { cat: 'worksheet', icon: '📝', label: 'Worksheets', nepLabel: 'लिखित कार्य',      bg: '#eff6ff', border: '#3b82f6', headerBg: '#1d4ed8' },
        { cat: 'creative',  icon: '🎨', label: 'Creative',   nepLabel: 'सिर्जनात्मक कार्य',  bg: '#fdf4ff', border: '#a855f7', headerBg: '#7c3aed' },
        { cat: 'practical', icon: '🔬', label: 'Practical',  nepLabel: 'प्रयोगात्मक कार्य',  bg: '#f0fdf4', border: '#22c55e', headerBg: '#15803d' },
        { cat: 'other',     icon: '💬', label: 'Discussion', nepLabel: 'छलफल / मौखिक',      bg: '#fff7ed', border: '#f97316', headerBg: '#c2410c' }
    ];

    const activeCat = window._aiActiveCat || 'worksheet';

    const tabsHtml = `
    <div style="display:flex; flex-wrap:wrap; gap:0.5rem; justify-content:flex-start; align-items:center; padding:0.5rem 0 1rem 0;">
        ${catConfig.map(cc => {
            const isActive = cc.cat === activeCat;
            const count = (data && data[cc.cat]) ? data[cc.cat].length : 0;
            const bgStr = isActive ? '#5b21b6' : '#ffffff';
            const colorStr = isActive ? '#ffffff' : '#475569';
            const borderStr = isActive ? '#5b21b6' : '#cbd5e1';
            
            return `
            <button onclick="window.switchAICat('${cc.cat}')" style="display:flex; align-items:center; gap:0.4rem; padding:0.4rem 1.1rem; border-radius:30px; font-size:0.75rem; font-weight:700; white-space:nowrap; transition:all 0.2s; cursor:pointer; background:${bgStr}; color:${colorStr}; border:1px solid ${borderStr}; box-shadow:${isActive ? '0 3px 8px rgba(91,33,182,0.2)' : 'none'};">
                <span style="font-size:0.85rem;">${cc.icon}</span> 
                ${cc.label} ${count > 0 ? `<span style="font-size:0.65rem; background: ${isActive ? 'rgba(255,255,255,0.25)' : '#cbd5e1'}; color:${isActive ? 'white' : 'white'}; padding:0.1rem 0.4rem; border-radius:10px; margin-left:0.2rem;">${count}</span>` : ''}
            </button>`;
        }).join('')}
    </div>`;

    if (!data) {
        container.innerHTML = tabsHtml + `<div style="text-align:center; padding:1.25rem; color:var(--text-muted); font-size:0.78rem; background:white; border-radius:10px; border:1px dashed #c4b5fd;">
            Click <strong>"✨ Generate Activities"</strong> to create CAS-aligned step-by-step classroom activities for <strong>${escapeH(theme || 'this theme')}</strong>.
        </div>`;
        return;
    }

    const typeLabelMap = {
        worksheet: 'Worksheet / Written Work (लिखित कार्य)',
        creative:  'Creative Work (सिर्जनात्मक कार्य)',
        practical: 'Practical/Project (परियोजना/प्रयोगात्मक कार्य)',
        other:     'Observational Log (अवलोकन)'
    };

    function buildActivityCard(act, idx, cc, typeValue) {
        const nepaliTitle = escapeH(act.nepali_title || act.title || '');
        const englishTitle = escapeH(act.english_title || act.title || `Activity ${idx+1}`);
        const duration = act.duration_minutes ? `<span style="background:#e0e7ff; color:#3730a3; font-size:0.65rem; font-weight:700; padding:0.15rem 0.5rem; border-radius:20px;">⏱️ ${act.duration_minutes} min</span>` : '';
        const objCode = act.objective_code ? `<span style="background:#dcfce7; color:#15803d; font-size:0.65rem; font-weight:700; padding:0.15rem 0.5rem; border-radius:20px;">🎯 ${escapeH(act.objective_code)}</span>` : '';

        const matArr = Array.isArray(act.materials) ? act.materials : [];
        const materialsPills = matArr.length > 0
            ? `<div style="margin:0.5rem 0; display:flex; flex-wrap:wrap; gap:0.3rem; align-items:center;">
                <span style="font-size:0.68rem; font-weight:700; color:#64748b;">🛠️ Materials:</span>
                ${matArr.map(m => `<span style="background:#f1f5f9; border:1px solid #e2e8f0; color:#475569; font-size:0.66rem; padding:0.15rem 0.45rem; border-radius:20px; font-weight:600;">${escapeH(m)}</span>`).join('')}
               </div>` : '';

        let phasesHtml = '';
        if (act.phase1_hook || act.phase2_task || act.phase3_conclusion) {
            const mkPhase = (icon, color, bg, label, content) => content ? `
            <div style="background:${bg}; border-left:3px solid ${color}; border-radius:0 8px 8px 0; padding:0.6rem 0.75rem; margin-bottom:0.4rem;">
                <div style="font-size:0.7rem; font-weight:800; color:${color}; margin-bottom:0.2rem;">${icon} ${label}</div>
                <div style="font-size:0.76rem; color:#334155; line-height:1.5;">${escapeH(content).replace(/\n/g,'<br>').replace(/(\(\d+\))/g,'<strong>$1</strong>')}</div>
            </div>` : '';

            phasesHtml = `<div style="margin:0.5rem 0;">
                ${mkPhase('🔥','#d97706','#fffbeb','Phase 1 — Hook', act.phase1_hook)}
                ${mkPhase('⚡','#2563eb','#eff6ff','Phase 2 — Main Activity', act.phase2_task)}
                ${mkPhase('🎤','#16a34a','#f0fdf4','Phase 3 — Conclusion', act.phase3_conclusion)}
            </div>`;
        } else if (act.description) {
            phasesHtml = `<div style="font-size:0.78rem; color:#334155; line-height:1.5; background:#f8fafc; padding:0.75rem; border-radius:8px; border-left:3px solid ${cc.border}; margin:0.5rem 0;">${escapeH(act.description).replace(/\n/g,'<br>')}</div>`;
        }

        const evalHtml = act.evaluation_tip ? `
            <div style="background:#faf5ff; border:1px solid #e9d5ff; border-radius:8px; padding:0.55rem 0.7rem; margin-top:0.45rem;">
                <div style="font-size:0.68rem; font-weight:800; color:#7c3aed; margin-bottom:0.18rem;">💡 Evaluation Rubric</div>
                <div style="font-size:0.72rem; color:#5b21b6; line-height:1.5;">${escapeH(act.evaluation_tip).replace(/\n/g,'<br>').replace(/(Level [1234]|स्तर [१२३४]):/g,'<strong style="color:#7c3aed;">$1:</strong>')}</div>
            </div>` : '';

        const fullArtText = [
            act.english_title || act.title || '',
            act.nepali_title ? `(${act.nepali_title})` : '',
            '',
            act.phase1_hook ? `Phase 1 (Hook): ${act.phase1_hook}` : '',
            act.phase2_task ? `Phase 2 (Main Activity): ${act.phase2_task}` : '',
            act.phase3_conclusion ? `Phase 3 (Conclusion): ${act.phase3_conclusion}` : '',
            act.description || '',
            act.evaluation_tip ? `Evaluation: ${act.evaluation_tip}` : ''
        ].filter(Boolean).join('\n');

        const escapedType = typeValue.replace(/'/g, "\\'");
        const escapedArtText = fullArtText.replace(/'/g,"\\'").replace(/"/g,'&quot;').replace(/\n/g, '\\n').replace(/\r/g, '');

        return `<div class="ai-act-card" style="background:white; border:1.5px solid ${cc.border}22; border-top:3px solid ${cc.border}; border-radius:12px; padding:0.85rem 0.95rem; margin-bottom:0.75rem; box-shadow:0 2px 8px rgba(0,0,0,0.04); animation:slideInActivity 0.35s ease ${idx*0.08}s both;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; margin-bottom:0.4rem;">
                <div style="flex:1;">
                    <div style="font-weight:800; font-size:0.88rem; color:#1e293b; margin-bottom:0.12rem;">${idx+1}. ${englishTitle}</div>
                    ${nepaliTitle && nepaliTitle !== englishTitle ? `<div style="font-size:0.76rem; color:#6d28d9; font-weight:600; margin-bottom:0.18rem;">${nepaliTitle}</div>` : ''}
                    <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">${duration}${objCode}</div>
                </div>
                <button class="btn btn-sm btn-primary" onclick="window.applyAIActivityToForm('${escapedType}','${escapedArtText}')" style="padding:0.28rem 0.6rem; font-size:0.68rem; font-weight:700; border-radius:6px; white-space:nowrap; flex-shrink:0;">➕ Use</button>
            </div>
            ${materialsPills}
            ${phasesHtml}
            ${evalHtml}
        </div>`;
    }

    const activeConfig = catConfig.find(c => c.cat === activeCat) || catConfig[0];
    const items = (data[activeCat] || []);
    const hasItems = items.length > 0;
    const typeValue = typeLabelMap[activeCat];

    // Tabs are already built at the top

    // 2. Build Content HTML
    const contentHtml = `
    <div id="ai-sec-body-${activeCat}" style="background:${activeConfig.bg}; padding:0.75rem 0.85rem; border-radius:12px; border:1px solid ${activeConfig.border}40;">
        ${hasItems
            ? items.map((act, idx) => buildActivityCard(act, idx, activeConfig, typeValue)).join('')
            : `<div style="font-size:0.76rem; color:#94a3b8; text-align:center; padding:1.5rem; background:#f8fafc; border-radius:8px;">No activities generated for this category yet. Click 'Generate Activities' or 'Regenerate' above.</div>`
        }
    </div>`;

    container.innerHTML = tabsHtml + contentHtml;
};


// ===== TRIGGER AI GENERATION =====
window.triggerAIActivitiesGen = async function(forceRegen) {
    const cls = window.PORTFOLIO_STATE.currentClass;
    const subject = window.PORTFOLIO_STATE.currentSubject;
    const theme = window.PORTFOLIO_STATE.currentTheme;

    if (!cls || !subject || !theme) {
        if (window.toast) window.toast('Please select Class, Subject, and Theme first.');
        return;
    }

    if (forceRegen) {
        const cacheKey = `${cls}_${subject}_${theme}`;
        delete window._aiActivitiesCache[cacheKey];
    }

    const btn = document.getElementById('btn-gen-ai-activities');
    const container = document.getElementById('ai-activities-container');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `⏳ Generating...`;
    }

    // Skeleton loading cards
    const skeletonCard = () => `<div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:1rem; margin-bottom:0.75rem; animation:pulse 1.5s ease-in-out infinite;">
        <div style="height:14px; background:#e2e8f0; border-radius:6px; width:70%; margin-bottom:0.75rem;"></div>
        <div style="height:10px; background:#f1f5f9; border-radius:4px; width:100%; margin-bottom:0.4rem;"></div>
        <div style="height:10px; background:#f1f5f9; border-radius:4px; width:85%; margin-bottom:0.4rem;"></div>
        <div style="height:10px; background:#f1f5f9; border-radius:4px; width:90%; margin-bottom:0.4rem;"></div>
        <div style="height:10px; background:#f1f5f9; border-radius:4px; width:60%; margin-bottom:0.4rem;"></div>
    </div>`;

    const statusMsgs = [
        '🧠 Reading CAS learning outcomes for ' + cls + '...',
        '📚 Analyzing ' + subject + ' curriculum for "' + theme + '"...',
        '✍️ Writing classroom activity steps...',
        '🎨 Generating creative, practical and worksheet activities...',
        '✅ Finalizing activities and evaluation tips...'
    ];
    let statusIdx = 0;
    if (container) {
        container.innerHTML = `<div id="ai-status-msg" style="font-size:0.78rem; color:#6d28d9; font-weight:600; text-align:center; margin-bottom:0.75rem; padding:0.5rem; background:#f5f3ff; border-radius:8px;">${statusMsgs[0]}</div>${skeletonCard()}${skeletonCard()}${skeletonCard()}`;
    }
    const statusInterval = setInterval(() => {
        statusIdx = (statusIdx + 1) % statusMsgs.length;
        const msg = document.getElementById('ai-status-msg');
        if (msg) msg.textContent = statusMsgs[statusIdx];
    }, 1200);

    try {
        await window.generateAIActivitiesForTheme(cls, subject, theme);
        clearInterval(statusInterval);
        window.renderSelectedAIActivities();
        if (btn) btn.innerHTML = '🔄 Regenerate';
        if (window.toast) window.toast('AI activities generated successfully! ✨');
    } catch(e) {
        clearInterval(statusInterval);
        console.error(e);
        if (window.toast) window.toast('Failed to generate AI activities.');
        if (container) container.innerHTML = `<div style="color:#ef4444; font-size:0.8rem; text-align:center; padding:0.75rem; background:white; border-radius:8px;">❌ Failed to load activities. Please check your network connection.</div>`;
    } finally {
        if (btn) btn.disabled = false;
    }
};

// ===== REGENERATE ONE ACTIVITY CARD =====
window.regenOneActivity = async function(cat, idx) {
    const cls = window.PORTFOLIO_STATE.currentClass;
    const subject = window.PORTFOLIO_STATE.currentSubject;
    const theme = window.PORTFOLIO_STATE.currentTheme;
    const cacheKey = `${cls}_${subject}_${theme}`;
    if (window._aiActivitiesCache[cacheKey]) {
        delete window._aiActivitiesCache[cacheKey];
    }
    window._aiActiveCat = cat;
    const cards = document.querySelectorAll('.ai-act-card');
    if (cards[idx]) {
        cards[idx].style.opacity = '0.4';
        cards[idx].innerHTML += '<div style="text-align:center; padding:0.5rem; font-size:0.75rem; color:var(--primary);">🔄 Regenerating...</div>';
    }
    await window.triggerAIActivitiesGen(true);
};

// ===== APPLY AI ACTIVITY TO ARTIFACT FORM =====
window.applyAIActivityToForm = function(typeVal, remarksText) {
    const form = document.getElementById('add-art-form');
    if (form) form.style.display = 'block';

    const typeSel = document.getElementById('art-type');
    if (typeSel) {
        for (let i = 0; i < typeSel.options.length; i++) {
            if (typeSel.options[i].value.toLowerCase().includes(typeVal.split(' ')[0].toLowerCase())) {
                typeSel.selectedIndex = i;
                break;
            }
        }
    }

    const remarksArea = document.getElementById('art-remarks');
    if (remarksArea) {
        remarksArea.value = remarksText;
    }

    if (form) form.scrollIntoView({ behavior: 'smooth' });
    if (window.toast) window.toast('Activity plan filled into Artifact form! ✨');
};

// CSS animation for activity cards
(function injectAICardCSS() {
    if (document.getElementById('ai-card-anim-style')) return;
    const s = document.createElement('style');
    s.id = 'ai-card-anim-style';
    s.textContent = `
    @keyframes slideInActivity {
        from { opacity:0; transform:translateY(12px); }
        to   { opacity:1; transform:translateY(0); }
    }
    @keyframes pulse {
        0%,100% { opacity:1; } 50% { opacity:0.5; }
    }
    `;
    document.head.appendChild(s);
})();
