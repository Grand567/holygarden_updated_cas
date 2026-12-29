/**
 * Holy Garden EMIS & CAS - Unified Subject Internal Evaluator
 * CDC Internal Assessment Engine for Grades 6-8 (50 Marks) and Grades 9-10 (25 Marks)
 * Robustly auto-syncs homeroom attendance, tracked homework, & mid-term exam marks across ALL 9 CDC subjects.
 */

(function () {
  'use strict';

  const safeEscapeHtml = (s) => {
    if (typeof window !== "undefined" && typeof window.escapeHtml === "function") {
      return window.escapeHtml(s);
    }
    return String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#039;" }[m]));
  };

  window.CDC_SUBJECT_SCHEMAS = {
    english: {
      name: "English", lang: "en",
      "6-8": {
        maxMarks: 50, parMax: 4, attMax: 2, actMax: 2, terminalMax: 10, skillsMax: 36,
        tasks: [
          { key: "ls_listen1", label: "Listening Task 1", max: 4, tab: "Listening/Speaking", rubric: "All 4 correct = 4.0; 3 correct = 3.0; 2 correct = 2.0; 1 correct = 1.0" },
          { key: "ls_listen2", label: "Listening Task 2", max: 4, tab: "Listening/Speaking", rubric: "All 4 correct = 4.0; 3 correct = 3.0; 2 correct = 2.0; 1 correct = 1.0" },
          { key: "ls_speak1", label: "Speaking Task 1", max: 4, tab: "Listening/Speaking", rubric: "Clear pronunciation/smooth = 4.0; minor errors = 3.0; needs improvement = 2.0; very slow = 1.0" },
          { key: "ls_speak2", label: "Speaking Task 2", max: 4, tab: "Listening/Speaking", rubric: "Clear pronunciation/smooth = 4.0; minor errors = 3.0; needs improvement = 2.0; very slow = 1.0" },
          { key: "ls_integrated", label: "Integrated Task", max: 4, tab: "Listening/Speaking", rubric: "Actively initiates/responds = 4.0; mostly = 3.0; somewhat = 2.0; inappropriate = 1.0" },
          { key: "rw_read1", label: "Reading Task 1", max: 4, tab: "Reading/Writing", rubric: "Smooth/Understands all = 4.0; most = 3.0; some = 2.0; little = 1.0" },
          { key: "rw_read2", label: "Reading Task 2", max: 4, tab: "Reading/Writing", rubric: "Smooth/Understands all = 4.0; most = 3.0; some = 2.0; little = 1.0" },
          { key: "rw_write1", label: "Writing Task 1", max: 4, tab: "Reading/Writing", rubric: "Relevant/clear = 4.0; mostly = 3.0; needs improvement = 2.0; lacks content = 1.0" },
          { key: "rw_write2", label: "Writing Task 2", max: 4, tab: "Reading/Writing", rubric: "Relevant/clear = 4.0; mostly = 3.0; needs improvement = 2.0; lacks content = 1.0" }
        ]
      },
      "9-10": {
        maxMarks: 25, parMax: 3, attMax: 1, actMax: 2, terminalMax: 6, skillsMax: 16,
        tasks: [
          { key: "listen_task1", label: "Listening Task 1", max: 4, tab: "Listening", rubric: "All 4 correct = 4.0; 3 correct = 3.0; 2 correct = 2.0; 1 correct = 1.0" },
          { key: "listen_task2", label: "Listening Task 2", max: 4, tab: "Listening", rubric: "All 4 correct = 4.0; 3 correct = 3.0; 2 correct = 2.0; 1 correct = 1.0" },
          { key: "speak_task1", label: "Speaking Task 1", max: 4, tab: "Speaking", rubric: "Clear pronunciation/smooth = 4.0; minor errors = 3.0; needs improvement = 2.0; very slow = 1.0" },
          { key: "speak_task2", label: "Speaking Task 2", max: 4, tab: "Speaking", rubric: "Clear pronunciation/smooth = 4.0; minor errors = 3.0; needs improvement = 2.0; very slow = 1.0" }
        ]
      }
    },
    nepali: {
      name: "नेपाली (Nepali)", lang: "ne",
      "6-8": {
        maxMarks: 50, parMax: 4, attMax: 2, actMax: 2, terminalMax: 10, skillsMax: 36,
        tasks: [
          { key: "nep_word_dict", label: "शब्द श्रुतिलेखन", max: 2, tab: "Listening/Speaking", rubric: ">=25 correct = 2.0; >=20 = 1.5; >=15 = 1.0; >=10 = 0.5" },
          { key: "nep_passage_dict", label: "अनुच्छेद श्रुतिलेखन", max: 4, tab: "Listening/Speaking", rubric: "<=5 errors = 4.0; <=10 = 3.0; <=15 = 2.0; >15 = 1.0" },
          { key: "nep_listen_qa", label: "सुनाइ प्रश्नोत्तर", max: 4, tab: "Listening/Speaking", rubric: "All correct/logical = 4.0; most = 3.0; half = 2.0; partial = 1.0" },
          { key: "nep_oral_desc", label: "मौखिक प्रतिक्रिया", max: 2, tab: "Listening/Speaking", rubric: "Clear/fluent = 2.0; mostly = 1.5; average = 1.0; weak = 0.5" },
          { key: "nep_storytelling", label: "कथाकथन", max: 4, tab: "Listening/Speaking", rubric: "Perfect sequence = 4.0; mostly = 3.0; partial = 2.0; difficulty = 1.0" },
          { key: "nep_lang_function", label: "भाषिक प्रस्तुति", max: 4, tab: "Listening/Speaking", rubric: "Excellent = 4.0; mostly accurate = 3.0; average = 2.0; errors = 1.0" },
          { key: "nep_aloud_reading", label: "सस्वरवाचन", max: 2, tab: "Reading/Writing", rubric: "Perfect pace/expression = 2.0; mostly = 1.5; average = 1.0; difficulty = 0.5" },
          { key: "nep_read_comp", label: "पठनबोध", max: 4, tab: "Reading/Writing", rubric: "All correct = 4.0; most = 3.0; half = 2.0; difficulty = 1.0" },
          { key: "nep_transcription", label: "अनुलेखन", max: 2, tab: "Reading/Writing", rubric: "Error-free/neat = 2.0; minor errors = 1.5; average = 1.0; weak = 0.5" },
          { key: "nep_guided_write", label: "निर्देशित लेखन", max: 2, tab: "Reading/Writing", rubric: "Fully structured = 2.0; mostly = 1.5; partial = 1.0; weak = 0.5" },
          { key: "nep_reaction_write", label: "प्रतिक्रिया लेखन", max: 2, tab: "Reading/Writing", rubric: "Highly logical = 2.0; mostly = 1.5; average = 1.0; illogical = 0.5" },
          { key: "nep_free_write", label: "स्वतन्त्र लेखन", max: 4, tab: "Reading/Writing", rubric: "Excellent structure/creativity = 4.0; mostly = 3.0; average = 2.0; weak = 1.0" }
        ]
      },
      "9-10": {
        maxMarks: 25, parMax: 3, attMax: 1, actMax: 2, terminalMax: 6, skillsMax: 16,
        tasks: [
          { key: "nep_passage_dict", label: "श्रुतिलेखन", max: 2, tab: "Listening/Speaking", rubric: "<=5 errors = 2.0; <=10 = 1.5; <=15 = 1.0; >15 = 0.5" },
          { key: "nep_listen_qa", label: "सुनाइ प्रश्नोत्तर", max: 2, tab: "Listening/Speaking", rubric: "All correct = 2.0; most = 1.5; half = 1.0; difficulty = 0.5" },
          { key: "nep_oral_desc", label: "मौखिक प्रतिक्रिया", max: 2, tab: "Listening/Speaking", rubric: "Clear/fluent = 2.0; mostly = 1.5; average = 1.0; weak = 0.5" },
          { key: "nep_storytelling", label: "कथाकथन", max: 2, tab: "Listening/Speaking", rubric: "Perfect sequence = 2.0; mostly = 1.5; partial = 1.0; difficulty = 0.5" },
          { key: "nep_lang_function", label: "भाषिक संवाद", max: 2, tab: "Listening/Speaking", rubric: "Excellent = 2.0; mostly accurate = 1.5; average = 1.0; errors = 0.5" },
          { key: "nep_aloud_reading", label: "सस्वरवाचन", max: 2, tab: "Reading/Writing", rubric: "Perfect pace = 2.0; mostly = 1.5; average = 1.0; difficulty = 0.5" },
          { key: "nep_creative_work", label: "सिर्जनात्मक कार्य", max: 2, tab: "Reading/Writing", rubric: "Excellent structure = 2.0; mostly = 1.5; average = 1.0; weak = 0.5" },
          { key: "nep_project_work", label: "परियोजना कार्य", max: 2, tab: "Reading/Writing", rubric: "Complete/systematic = 2.0; mostly = 1.5; partial = 1.0; weak = 0.5" }
        ]
      }
    },
    mathematics: {
      name: "Mathematics", lang: "en",
      "6-8": {
        maxMarks: 50, parMax: 4, attMax: 2, actMax: 2, terminalMax: 10, skillsMax: 36,
        tasks: [
          { key: "math_acc", label: "Mathematical Knowledge", max: 4, tab: "Execution", rubric: "Error-free = 4; minor notation errors = 3; wrong answer = 2; incorrect = 1" },
          { key: "math_mat", label: "Material Quality", max: 4, tab: "Execution", rubric: "Excellent/neat = 4; attractive = 3; simple = 2; poorly made = 1" },
          { key: "math_collab", label: "Collaboration", max: 4, tab: "Execution", rubric: "Highly active = 4; mostly = 3; average = 2; passive = 1" },
          { key: "math_comp", label: "Task Completion", max: 4, tab: "Execution", rubric: "Accurate = 4; minor deviations = 3; average = 2; incomplete = 1" },
          { key: "math_time", label: "Timeliness", max: 4, tab: "Execution", rubric: "On time = 4; slightly late = 3; late = 2; extremely late = 1" },
          { key: "math_pres", label: "Presentation", max: 8, tab: "Doc & Pres", rubric: "Confident/logical = 8 (4x2); minor gaps = 6; average = 4; raw numbers = 2" },
          { key: "math_qa", label: "Q&A Participation", max: 4, tab: "Doc & Pres", rubric: "Answers all = 4; answers some = 3; partial = 2; unable = 1" },
          { key: "math_doc", label: "Documentation", max: 4, tab: "Doc & Pres", rubric: "Systematic/neat = 4; mostly = 3; partial = 2; unorganized = 1" }
        ]
      },
      "9-10": {
        maxMarks: 25, parMax: 3, attMax: 1, actMax: 2, terminalMax: 6, skillsMax: 16,
        tasks: [
          { key: "math_acc", label: "Mathematical Knowledge", max: 2, tab: "Execution", rubric: "Error-free = 2; minor errors = 1.5; wrong answer = 1; incorrect = 0.5" },
          { key: "math_mat", label: "Material Quality", max: 2, tab: "Execution", rubric: "Excellent/neat = 2; attractive = 1.5; simple = 1; poorly made = 0.5" },
          { key: "math_collab", label: "Collaboration", max: 2, tab: "Execution", rubric: "Highly active = 2; mostly = 1.5; average = 1; passive = 0.5" },
          { key: "math_comp", label: "Task Completion", max: 2, tab: "Execution", rubric: "Accurate = 2; minor deviations = 1.5; average = 1; incomplete = 0.5" },
          { key: "math_time", label: "Timeliness", max: 2, tab: "Execution", rubric: "On time = 2; slightly late = 1.5; late = 1; extremely late = 0.5" },
          { key: "math_pres", label: "Presentation", max: 2, tab: "Doc & Pres", rubric: "Confident/logical = 2; minor gaps = 1.5; average = 1; raw numbers = 0.5" },
          { key: "math_qa", label: "Q&A Participation", max: 2, tab: "Doc & Pres", rubric: "Answers all = 2; answers some = 1.5; partial = 1; unable = 0.5" },
          { key: "math_doc", label: "Documentation", max: 2, tab: "Doc & Pres", rubric: "Systematic/neat = 2; mostly = 1.5; partial = 1; unorganized = 0.5" }
        ]
      }
    },
    opt_math: {
      name: "Optional Mathematics", lang: "en",
      "9-10": {
        maxMarks: 25, parMax: 3, attMax: 1, actMax: 2, terminalMax: 6, skillsMax: 16,
        tasks: [
          { key: "math_acc", label: "Mathematical Knowledge", max: 2, tab: "Execution", rubric: "Error-free = 2; minor errors = 1.5; wrong answer = 1; incorrect = 0.5" },
          { key: "math_mat", label: "Material Quality", max: 2, tab: "Execution", rubric: "Excellent/neat = 2; attractive = 1.5; simple = 1; poorly made = 0.5" },
          { key: "math_collab", label: "Collaboration", max: 2, tab: "Execution", rubric: "Highly active = 2; mostly = 1.5; average = 1; passive = 0.5" },
          { key: "math_comp", label: "Task Completion", max: 2, tab: "Execution", rubric: "Accurate = 2; minor deviations = 1.5; average = 1; incomplete = 0.5" },
          { key: "math_time", label: "Timeliness", max: 2, tab: "Execution", rubric: "On time = 2; slightly late = 1.5; late = 1; extremely late = 0.5" },
          { key: "math_pres", label: "Presentation", max: 2, tab: "Doc & Pres", rubric: "Confident/logical = 2; minor gaps = 1.5; average = 1; raw numbers = 0.5" },
          { key: "math_qa", label: "Q&A Participation", max: 2, tab: "Doc & Pres", rubric: "Answers all = 2; answers some = 1.5; partial = 1; unable = 0.5" },
          { key: "math_doc", label: "Documentation", max: 2, tab: "Doc & Pres", rubric: "Systematic/neat = 2; mostly = 1.5; partial = 1; unorganized = 0.5" }
        ]
      }
    },
    accountancy: {
      name: "Optional Office Management & Accountancy", lang: "en",
      "9-10": {
        maxMarks: 25, parMax: 3, attMax: 1, actMax: 2, terminalMax: 6, skillsMax: 16,
        tasks: [
          { key: "acc_know", label: "Subject Matter Knowledge", max: 2, tab: "Project Work", rubric: "Deep/comprehensive = 2.0; good = 1.5; basic = 1.0; weak = 0.5" },
          { key: "acc_anal", label: "Analysis & Argument", max: 2, tab: "Project Work", rubric: "Effective/logical = 2.0; good = 1.5; average = 1.0; incorrect = 0.5" },
          { key: "acc_lang", label: "Language & Style", max: 2, tab: "Project Work", rubric: "Highly clear = 2.0; clear = 1.5; minor errors = 1.0; major errors = 0.5" },
          { key: "acc_struct", label: "Report Structure", max: 2, tab: "Project Work", rubric: "Highly structured = 2.0; logical = 1.5; poor = 1.0; unorganized = 0.5" },
          { key: "acc_pres", label: "Presentation Style", max: 2, tab: "Presentation", rubric: "Confident/fluent = 2.0; mostly clear = 1.5; hesitant = 1.0; unprepared = 0.5" },
          { key: "acc_qa", label: "Q&A Participation", max: 2, tab: "Presentation", rubric: "Answers all = 2.0; answers most = 1.5; partial = 1.0; fails = 0.5" },
          { key: "acc_doc", label: "Documentation", max: 2, tab: "Presentation", rubric: "Systematic/neat = 2.0; organized most = 1.5; partial = 1.0; unorganized = 0.5" },
          { key: "acc_acc", label: "Subject Matter Accuracy", max: 2, tab: "Presentation", rubric: "Flawless = 2.0; accurate = 1.5; average = 1.0; poor = 0.5" }
        ]
      },
      "9-10-50": {
        maxMarks: 50, parMax: 4, attMax: 2, actMax: 2, terminalMax: 10, skillsMax: 36,
        tasks: [
          { key: "acc_exec", label: "Execution & Bookkeeping", max: 20, tab: "Practical", rubric: "Evaluated Execution out of 20" },
          { key: "acc_pres_doc", label: "Presentation, Viva & Portfolio", max: 16, tab: "Practical", rubric: "Evaluated Pres out of 16" }
        ]
      }
    },
    computer_science: {
      name: "Computer Science", lang: "en",
      "9-10": {
        maxMarks: 50, parMax: 4, attMax: 2, actMax: 2, terminalMax: 10, skillsMax: 36,
        tasks: [
          { key: "comp_prac_exec", label: "Practical Work Conduction", max: 20, tab: "Practical", rubric: "Complete execution = 20; minor issues = 15; average = 10; weak = 5" },
          { key: "comp_prac_rec", label: "Practical Record Keeping", max: 5, tab: "Practical", rubric: "Complete/neat = 5; good = 4; average = 3; weak = 2" },
          { key: "comp_proj_exec", label: "Project Work Conduction", max: 5, tab: "Project", rubric: "Complete/meets obj = 5; good = 4; average = 3; weak = 2" },
          { key: "comp_proj_rec", label: "Project Work Record Keeping", max: 6, tab: "Project", rubric: "Complete/neat = 6; good = 4.5; average = 3; weak = 1.5" }
        ]
      }
    },
    science: {
      name: "Science & Technology", lang: "en",
      "6-8": {
        maxMarks: 50, parMax: 4, attMax: 2, actMax: 2, terminalMax: 10, skillsMax: 36,
        tasks: [
          { key: "sci_prac_exec", label: "Practical Execution", max: 8, tab: "Practical", rubric: "Accurate = 8 (4x2); most = 6; fails result = 4; attempts = 2" },
          { key: "sci_prac_pres", label: "Practical Presentation", max: 4, tab: "Practical", rubric: "Systematic = 4 (2x2); most = 3; partial = 2; attempts = 1" },
          { key: "sci_prac_doc", label: "Practical Documentation", max: 8, tab: "Practical", rubric: "Complete = 8 (4x2); most = 6; half = 4; few = 2" },
          { key: "sci_proj_exec", label: "Project Execution/Pres", max: 8, tab: "Project", rubric: "Fully executes = 8 (4x2); most = 6; partial = 4; weak = 2" },
          { key: "sci_proj_doc", label: "Project Doc/Time", max: 8, tab: "Project", rubric: "On time/neat = 8 (4x2); 1 day late = 6; 2 days = 4; >2 days = 2" }
        ]
      },
      "9-10": {
        maxMarks: 25, parMax: 3, attMax: 1, actMax: 2, terminalMax: 6, skillsMax: 16,
        tasks: [
          { key: "sci_prac_exec", label: "Practical Execution", max: 4, tab: "Practical", rubric: "Accurate = 4; most = 3; fails result = 2; attempts = 1" },
          { key: "sci_prac_pres", label: "Practical Presentation", max: 2, tab: "Practical", rubric: "Systematic = 2; most = 1.5; partial = 1; attempts = 0.5" },
          { key: "sci_prac_doc", label: "Practical Documentation", max: 4, tab: "Practical", rubric: "Complete = 4; most = 3; half = 2; few = 1" },
          { key: "sci_proj_exec", label: "Project Execution", max: 2, tab: "Project", rubric: "Fully executes = 2; most = 1.5; partial = 1; weak = 0.5" },
          { key: "sci_proj_pres", label: "Project Presentation", max: 2, tab: "Project", rubric: "Confident = 2; most = 1.5; partial = 1; weak = 0.5" },
          { key: "sci_proj_doc", label: "Project Doc/Time", max: 2, tab: "Project", rubric: "On time/neat = 2; 1 day late = 1.5; 2 days = 1; >2 days = 0.5" }
        ]
      }
    },
    social: {
      name: "सामाजिक अध्ययन (Social Studies)", lang: "ne",
      "6-8": {
        maxMarks: 50, parMax: 4, attMax: 2, actMax: 2, terminalMax: 10, skillsMax: 36,
        tasks: [
          { key: "soc_prep", label: "Preparation/Planning", max: 8, tab: "Planning & Content", rubric: "Systematic = 8; mostly = 6; partial = 4; unorganized = 2" },
          { key: "soc_content", label: "Presentation of Content", max: 8, tab: "Planning & Content", rubric: "Clear/accurate = 8; mostly = 6; partial = 4; weak = 2" },
          { key: "soc_creat", label: "Creativity", max: 8, tab: "Planning & Content", rubric: "High creativity = 8; some = 6; limited = 4; minimal = 2" },
          { key: "soc_collab", label: "Collab/Responsibility", max: 4, tab: "Delivery", rubric: "Highly active = 4; mostly = 3; occasional = 2; passive = 1" },
          { key: "soc_pres", label: "Class Presentation", max: 4, tab: "Delivery", rubric: "Highly logical = 4; mostly = 3; basic = 2; weak = 1" },
          { key: "soc_doc", label: "Documentation", max: 4, tab: "Delivery", rubric: "Systematic = 4; lacks structure = 3; partial = 2; attempts = 1" }
        ]
      },
      "9-10": {
        maxMarks: 25, parMax: 3, attMax: 1, actMax: 2, terminalMax: 6, skillsMax: 16,
        tasks: [
          { key: "soc_prep", label: "Preparation/Planning", max: 4, tab: "Planning & Content", rubric: "Systematic = 4; mostly = 3; partial = 2; unorganized = 1" },
          { key: "soc_content", label: "Presentation of Content", max: 4, tab: "Planning & Content", rubric: "Clear/accurate = 4; mostly = 3; partial = 2; weak = 1" },
          { key: "soc_creat", label: "Creativity", max: 2, tab: "Planning & Content", rubric: "High creativity = 2; some = 1.5; limited = 1; minimal = 0.5" },
          { key: "soc_collab", label: "Collab/Responsibility", max: 2, tab: "Delivery", rubric: "Highly active = 2; mostly = 1.5; occasional = 1; passive = 0.5" },
          { key: "soc_pres", label: "Class Presentation", max: 2, tab: "Delivery", rubric: "Highly logical = 2; mostly = 1.5; basic = 1; weak = 0.5" },
          { key: "soc_doc", label: "Documentation", max: 2, tab: "Delivery", rubric: "Systematic = 2; lacks structure = 1.5; partial = 1; attempts = 0.5" }
        ]
      }
    },
    health_arts: {
      name: "Health, Physical & Creative Arts", lang: "en",
      "6-8": {
        maxMarks: 50, parMax: 4, attMax: 2, actMax: 2, terminalMax: 10, skillsMax: 36,
        tasks: [
          { key: "hp_exec", label: "Health Project Execution", max: 4, tab: "Health", rubric: "Follows process = 4; mostly = 3; partial = 2; attempts = 1" },
          { key: "hp_doc", label: "Health Doc & Time", max: 4, tab: "Health", rubric: "Neat/on time = 4; 1 day late = 3; 2 days = 2; >2 days = 1" },
          { key: "pe_skill", label: "Physical Skill Perf.", max: 4, tab: "Physical", rubric: "Confident/flawless = 4; good = 3; average = 2; attempts = 1" },
          { key: "pe_rules", label: "Physical Rules", max: 2, tab: "Physical", rubric: "Perfect adherence = 2; mostly = 1.5; partial = 1; minimal = 0.5" },
          { key: "pe_know", label: "Physical Content Know.", max: 4, tab: "Physical", rubric: "Full cognitive = 4; good = 3; average = 2; weak = 1" },
          { key: "pe_doc", label: "Physical Doc", max: 4, tab: "Physical", rubric: "Neat logs = 4; mostly = 3; average = 2; poor = 1" },
          { key: "ca_skill", label: "Arts Skill Perf.", max: 4, tab: "Creative Arts", rubric: "Confident/flawless = 4; good = 3; average = 2; attempts = 1" },
          { key: "ca_rules", label: "Arts Rules", max: 2, tab: "Creative Arts", rubric: "Perfect adherence = 2; mostly = 1.5; partial = 1; minimal = 0.5" },
          { key: "ca_know", label: "Arts Content Know.", max: 4, tab: "Creative Arts", rubric: "Full cognitive = 4; good = 3; average = 2; weak = 1" },
          { key: "ca_doc", label: "Arts Doc", max: 4, tab: "Creative Arts", rubric: "Neat logs = 4; mostly = 3; average = 2; poor = 1" }
        ]
      }
    },
    local_subject: {
      name: "स्थानीय विषय (Local Subject)", lang: "ne",
      "6-8": {
        maxMarks: 50, parMax: 4, attMax: 2, actMax: 2, terminalMax: 10, skillsMax: 36,
        tasks: [
          { key: "loc_exec", label: "स्थानीय प्रयोगात्मक कार्य", max: 20, tab: "Practical", rubric: "Complete execution = 20; average = 10" },
          { key: "loc_doc", label: "प्रतिवेदन र प्रस्तुतीकरण", max: 16, tab: "Practical", rubric: "Complete report = 16; average = 8" }
        ]
      }
    }
  };

  /**
   * Universal Helper to normalize subject keys to CDC schema identifiers
   */
  window.getCDCSubjectSchemaKey = function (subjectName) {
    const s = String(subjectName || '').toLowerCase().trim();
    if (s.includes("english") || s.includes("eng")) return "english";
    if (s.includes("nepali") || s.includes("nep") || s.includes("नेपाली")) return "nepali";
    if ((s.includes("opt") || s.includes("ऐच्छिक")) && (s.includes("math") || s.includes("गणित"))) return "opt_math";
    if (s.includes("math") || s.includes("mat") || s.includes("गणित")) return "mathematics";
    if (s.includes("econom") || s.includes("अर्थशास्त्र")) return "economics";
    if (s.includes("computer") || /\bcomp\b/.test(s) || s.includes("कम्प्युटर")) return "computer_science";
    if (s.includes("account") || s.includes("office") || s.includes("acc") || s.includes("लेखा")) return "accountancy";
    if (s.includes("science") || s.includes("sci") || s.includes("विज्ञान")) return "science";
    if (s.includes("social") || s.includes("soc") || s.includes("सामाजिक")) return "social";
    if (s.includes("health") || s.includes("physical") || s.includes("creative") || s.includes("hpca") || s.includes("hpe") || s.includes("कला") || s.includes("स्वास्थ्य")) return "health_arts";
    if (s.includes("local") || s.includes("loc") || s.includes("स्थानीय") || s.includes("मातृभाषा")) return "local_subject";
    return null;
  };

  /**
   * Universal Subject Matcher Helper for Fuzzy Matching Across All Subjects
   */
  window.isCDCSubjectMatch = function (keyA, keyB) {
    if (!keyA || !keyB) return false;
    const aNorm = String(keyA).toLowerCase().trim();
    const bNorm = String(keyB).toLowerCase().trim();
    if (aNorm === bNorm) return true;

    // 1. Schema key matching (handles English, Nepali, Math, Opt Math, Science, Social, Local, Health, Accountancy)
    const schemaA = window.getCDCSubjectSchemaKey(keyA);
    const schemaB = window.getCDCSubjectSchemaKey(keyB);
    if (schemaA && schemaB && schemaA === schemaB) return true;

    // 2. Global normalizeSubjectName matching
    if (window.normalizeSubjectName && window.normalizeSubjectName(keyA).toLowerCase().trim() === window.normalizeSubjectName(keyB).toLowerCase().trim()) return true;

    // 3. Prefix matching (3+ characters e.g. ENGLI <-> English, NEPAL <-> Nepali, SOCIA <-> Social)
    const pA = aNorm.substring(0, 3);
    const pB = bNorm.substring(0, 3);
    if (pA.length >= 3 && pB.length >= 3 && pA === pB) return true;

    return false;
  };

  /**
   * Mid-Term Term Name Helper (First Term -> First Mid Term, etc.)
   */
  function getMidTermName(term) {
    if (!term) return "First Mid Term";
    if (term === "First Term" || term === "First Mid Term") return "First Mid Term";
    if (term === "Second Term" || term === "Second Mid Term") return "Second Mid Term";
    if (term === "Third Term" || term === "Third Mid Term" || term === "Final Term") return "Third Mid Term";
    return term.replace(" Term", " Mid Term");
  }

  /**
   * Main Modal Opener Function
   */
  window.openCDCSubjectCASEvaluator = async function (studentId, subjectName) {
    const state = window.state || {};
    const student = (state.students || []).find(s => String(s.id) === String(studentId)) ||
      (window.allStudents || []).find(s => String(s.id) === String(studentId));

    if (!student) {
      if (window.toast) window.toast("Student details not found!");
      return;
    }

    const schemaKey = window.getCDCSubjectSchemaKey(subjectName);
    const clsStr = String(student.class || '').toLowerCase();
    const is6to8 = clsStr.includes("6") || clsStr.includes("7") || clsStr.includes("8");
    const is9to10 = clsStr.includes("9") || clsStr.includes("10");

    // Fallback to default modal if not in 6-8 or 9-10 or unknown schema
    if (!schemaKey || (!is6to8 && !is9to10)) {
      if (typeof window.legacyOpenEvaluateModal === 'function') {
        return window.legacyOpenEvaluateModal(studentId, subjectName);
      }
    }

    const schema = window.CDC_SUBJECT_SCHEMAS[schemaKey];
    const levelKey = is6to8 ? "6-8" : "9-10";
    const levelConfig = schema ? schema[levelKey] : null;
    console.log("CDC SCHEMA RESOLVED:", { subjectName, schemaKey, levelKey, levelConfig });

    if (!levelConfig) {
      if (typeof window.legacyOpenEvaluateModal === 'function') {
        return window.legacyOpenEvaluateModal(studentId, subjectName);
      }
      return;
    }

    const term = state.selectedPracticalTerm || "First Term";
    const midTermName = getMidTermName(term);
    const lang = schema.lang || "en";

    // Show loading modal
    window.openModal(`
      <div style="padding:2.5rem 1.5rem; text-align:center;">
        <div class="spinner" style="margin:0 auto 1rem auto; width:36px; height:36px; border-width:3px;"></div>
        <p style="font-weight:700; color:var(--text-main); font-size:0.95rem;">Loading ${schema.name} Assessment Engine...</p>
        <p style="font-size:0.75rem; color:var(--text-muted);">Auto-syncing attendance, tracked homework & ${midTermName} written exam marks</p>
      </div>
    `);

    // -------------------------------------------------------------
    // 1. Homeroom Attendance Auto-Sync (Standard Clean Queries)
    // -------------------------------------------------------------
    let attDaysPresent = 0;
    let attTotalDays = 0;
    let attPct = 0;

    // A. Check local state.attendance memory first
    if (state.attendance) {
      const dates = Object.keys(state.attendance);
      dates.forEach(d => {
        const stAtt = state.attendance[d];
        if (stAtt) {
          const status = stAtt[studentId] || stAtt[String(studentId)] || stAtt[Number(studentId)];
          if (status) {
            attTotalDays++;
            if (status === 'P' || status === 'Present') {
              attDaysPresent++;
            }
          }
        }
      });
      if (attTotalDays > 0) {
        attPct = Math.round((attDaysPresent / attTotalDays) * 100);
      }
    }

    const supabaseClient = window.supabaseClient || window.supabaseInstance || window.supabase;

    // B. Fetch from Supabase attendance table using clean .eq() queries
    if (attTotalDays === 0 && supabaseClient) {
      try {
        let attRes = await supabaseClient
          .from("attendance")
          .select("status, date")
          .eq("student_id", studentId);

        if ((!attRes.data || attRes.data.length === 0) && typeof studentId === 'string' && !isNaN(studentId)) {
          attRes = await supabaseClient
            .from("attendance")
            .select("status, date")
            .eq("student_id", Number(studentId));
        }

        const attDb = attRes.data;
        if (attDb && attDb.length > 0) {
          attTotalDays = attDb.length;
          attDaysPresent = attDb.filter(a => a.status === 'P' || a.status === 'Present').length;
          attPct = Math.round((attDaysPresent / attTotalDays) * 100);
        }
      } catch (err) {
        console.warn("DB attendance fetch error:", err);
      }
    }

    const autoAttMark = window.calculateAttendanceScore(attPct, subjectName, student.class);

    // -------------------------------------------------------------
    // 2. Tracked Homework Submissions Auto-Sync (Standard Clean Query)
    // -------------------------------------------------------------
    let hwCompletedCount = 0;
    let hwTotalCount = 0;
    let hwPct = 0;
    const supabaseClientHW = window.supabaseClient || window.supabaseInstance || window.supabase;
    try {
      if (supabaseClientHW) {
        let hwRes = await supabaseClientHW
          .from("hw_status")
          .select("status, homework(subject)")
          .eq("student_id", studentId);

        if ((!hwRes.data || hwRes.data.length === 0) && typeof studentId === 'string' && !isNaN(studentId)) {
          hwRes = await supabaseClientHW
            .from("hw_status")
            .select("status, homework(subject)")
            .eq("student_id", Number(studentId));
        }

        const hwDb = hwRes.data;
        if (hwDb && hwDb.length > 0) {
          const subHw = hwDb.filter(h => {
            const subName = h.homework?.subject || '';
            return window.isCDCSubjectMatch(subName, subjectName);
          });
          if (subHw.length > 0) {
            hwTotalCount = subHw.length;
            hwCompletedCount = subHw.filter(h => ['completed', 'done', 'submitted', 'complete'].includes(String(h.status || '').toLowerCase())).length;
            hwPct = Math.round((hwCompletedCount / hwTotalCount) * 100);
          }
        }
      }
    } catch (err) {
      console.warn("DB homework fetch error:", err);
    }

    // Auto-calculate Class Activity & Homework score (max 2.0)
    let autoActMark = levelConfig.actMax;
    if (hwTotalCount > 0) {
      if (hwPct >= 90) autoActMark = 2.0;
      else if (hwPct >= 75) autoActMark = 1.5;
      else if (hwPct >= 50) autoActMark = 1.0;
      else autoActMark = 0.5;
    }

    // -------------------------------------------------------------
    // 3. Mid-Term Written Theory Exam Sync (Clean Fetch & Universal Match)
    // -------------------------------------------------------------
    let rawTheoryMark = 0;
    const termsToTry = [midTermName, term, "First Mid Term", "First Term", "Second Mid Term", "Second Term", "Third Mid Term", "Third Term", "Final Term"];

    // A. Check local state.marks memory first for all terms & subject aliases
    for (const tKey of termsToTry) {
      const stMarks = (state.marks && state.marks[tKey] && (state.marks[tKey][studentId] || state.marks[tKey][String(studentId)] || state.marks[tKey][Number(studentId)])) || {};
      const subMatchKey = Object.keys(stMarks).find(k => window.isCDCSubjectMatch(k, subjectName));
      if (subMatchKey && stMarks[subMatchKey] !== undefined && stMarks[subMatchKey] !== null) {
        rawTheoryMark = parseFloat(stMarks[subMatchKey]) || 0;
        if (rawTheoryMark > 0) break;
      }
    }

    // B. Fetch from Supabase marks table using clean .eq() queries
    const supabaseClientMarks = window.supabaseClient || window.supabaseInstance || window.supabase;
    if (rawTheoryMark === 0 && supabaseClientMarks) {
      try {
        let marksRes = await supabaseClientMarks
          .from("marks")
          .select("subject, value, theory_marks, term")
          .eq("student_id", studentId);

        if ((!marksRes.data || marksRes.data.length === 0) && typeof studentId === 'string' && !isNaN(studentId)) {
          marksRes = await supabaseClientMarks
            .from("marks")
            .select("subject, value, theory_marks, term")
            .eq("student_id", Number(studentId));
        }

        const dbMarks = marksRes.data;
        if (dbMarks && dbMarks.length > 0) {
          // Populate state.marks memory for current session
          dbMarks.forEach(m => {
            if (m.term && m.subject) {
              const score = parseFloat(m.theory_marks ?? m.value) || 0;
              const normSub = window.normalizeSubjectName ? window.normalizeSubjectName(m.subject) : m.subject;
              const cloudSub = window.getCloudSubjectName ? window.getCloudSubjectName(m.subject) : m.subject;
              const termAliases = window.getTermAliases ? window.getTermAliases(m.term) : [m.term];
              termAliases.forEach(tA => {
                if (!state.marks[tA]) state.marks[tA] = {};
                if (!state.marks[tA][studentId]) state.marks[tA][studentId] = {};
                if (!state.marks[tA][String(studentId)]) state.marks[tA][String(studentId)] = state.marks[tA][studentId];
                state.marks[tA][studentId][m.subject] = score;
                state.marks[tA][studentId][normSub] = score;
                if (cloudSub) state.marks[tA][studentId][cloudSub] = score;
              });
            }
          });

          // Match mid-term theory exam row
          const matchingRow = dbMarks.find(m => {
            const termMatches = (m.term === midTermName || m.term === term || (m.term && m.term.toLowerCase().includes("mid")));
            const subMatches = window.isCDCSubjectMatch(m.subject, subjectName);
            return termMatches && subMatches;
          }) || dbMarks.find(m => window.isCDCSubjectMatch(m.subject, subjectName));

          if (matchingRow) {
            rawTheoryMark = parseFloat(matchingRow.theory_marks ?? matchingRow.value) || 0;
          }
        }
      } catch (err) {
        console.warn("DB theory marks fetch error:", err);
      }
    }

    const isClass6to8 = is6to8 || levelKey === "6to8" || (schema && schema.gradeLevel === "6to8");
    const examMaxRef = 50;
    const autoTerminalMark = window.convertTerminalExamToInternal(rawTheoryMark, examMaxRef, levelConfig.terminalMax);

    // 4. Load existing practical breakdown from state
    const savedTermData = (state.practicalMarks && state.practicalMarks[term] && (state.practicalMarks[term][studentId] || state.practicalMarks[term][String(studentId)])) || {};
    const normSubName = window.normalizeSubjectName ? window.normalizeSubjectName(subjectName) : subjectName;
    const matchPrKey = Object.keys(savedTermData).find(k => (window.isCDCSubjectMatch && window.isCDCSubjectMatch(k, subjectName)) || (window.normalizeSubjectName ? window.normalizeSubjectName(k) : k).toLowerCase() === String(normSubName).toLowerCase());
    const existingRec = savedTermData[normSubName] || savedTermData[subjectName] || (matchPrKey ? savedTermData[matchPrKey] : {}) || {};
    const bd = existingRec.breakdown || {};

    // Render Modal Content
    renderEvaluatorUI({
      student,
      studentId,
      subjectName,
      schemaKey,
      schema,
      levelKey,
      levelConfig,
      term,
      midTermName,
      lang,
      attPct,
      attDaysPresent,
      attTotalDays,
      autoAttMark,
      hwPct,
      hwCompletedCount,
      hwTotalCount,
      autoActMark,
      rawTheoryMark,
      examMaxRef,
      autoTerminalMark,
      bd,
      existingTotal: existingRec.total_practical_score
    });
  };

  /**
   * Evaluator UI Renderer
   */
  function renderEvaluatorUI(ctx) {
    const {
      student, studentId, subjectName, schemaKey, schema, levelKey, levelConfig, term, midTermName, lang,
      attPct, attDaysPresent, attTotalDays, autoAttMark,
      hwPct, hwCompletedCount, hwTotalCount, autoActMark,
      rawTheoryMark, examMaxRef, autoTerminalMark, bd, existingTotal
    } = ctx;

    const isNe = lang === 'ne';
    let curAtt = bd.att_mark !== undefined ? parseFloat(bd.att_mark) : autoAttMark;
    let curAct = bd.act_mark !== undefined ? parseFloat(bd.act_mark) : autoActMark;
    let curTerm = bd.term_mark !== undefined ? parseFloat(bd.term_mark) : autoTerminalMark;

    // Only auto-populate when not explicitly saved yet (allows intentional 0 marks)
    if (bd.att_mark === undefined && curAtt === 0 && autoAttMark > 0) curAtt = autoAttMark;
    if (bd.act_mark === undefined && curAct === 0 && autoActMark > 0) curAct = autoActMark;
    if (bd.term_mark === undefined && curTerm === 0 && autoTerminalMark > 0) curTerm = autoTerminalMark;

    const isAttAuto = attTotalDays > 0;
    const attBadgeText = isAttAuto 
      ? `⚡ Homeroom Synced (${attPct}% - ${attDaysPresent}/${attTotalDays} days)`
      : `✏️ Manual Entry Mode (No homeroom attendance data)`;
    const attBadgeStyle = isAttAuto
      ? `background:#e0f2fe; color:#0284c7;`
      : `background:#fef3c7; color:#d97706;`;

    const isHwAuto = hwTotalCount > 0;
    const hwBadgeText = isHwAuto
      ? `⚡ HW Synced (${hwPct}% - ${hwCompletedCount}/${hwTotalCount} tasks)`
      : `✏️ Manual Entry Mode (No tracked homework)`;
    const hwBadgeStyle = isHwAuto
      ? `background:#f0fdf4; color:#16a34a;`
      : `background:#fef3c7; color:#d97706;`;

    let html = `
      <div id="cdc-eval-modal-content" style="padding: 0.5rem 0.25rem;">
        <!-- Header -->
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:1rem; border-bottom:2px solid #f1f5f9; padding-bottom:0.75rem; padding-right:2.5rem; gap:0.5rem;">
          <div>
            <span style="font-size:0.68rem; font-weight:800; text-transform:uppercase; color:#6366f1; letter-spacing:0.05em;">
              ${safeEscapeHtml(schema.name)} &bull; Grade ${safeEscapeHtml(levelKey)} (${levelConfig.maxMarks} Marks Total)
            </span>
            <h2 style="font-size:1.15rem; font-weight:800; color:#0f172a; margin:0.15rem 0;">${safeEscapeHtml(student.name)}</h2>
            <p style="font-size:0.75rem; color:#64748b; margin:0;">Roll No: ${safeEscapeHtml(student.roll)} &bull; Class: ${safeEscapeHtml(student.class)} &bull; ${safeEscapeHtml(term)}</p>
          </div>
          <div style="text-align:right; background:#f8fafc; padding:0.5rem 0.75rem; border-radius:10px; border:1px solid #e2e8f0;">
            <div style="font-size:0.65rem; font-weight:700; color:#64748b; text-transform:uppercase;">Calculated Score</div>
            <div style="font-size:1.3rem; font-weight:900; color:#4f46e5;"><span id="cdc-live-total">${existingTotal ?? '0'}</span><span style="font-size:0.8rem; color:#94a3b8;">/${levelConfig.maxMarks}</span></div>
          </div>
        </div>

        <!-- Section 1: Attendance & Participation -->
        <div style="background:#f0f9ff; border:1px solid #bae6fd; border-radius:12px; padding:0.9rem; margin-bottom:1rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem;">
            <h4 style="margin:0; font-size:0.85rem; color:#0369a1; font-weight:800;">
              ${isNe ? '१. उपस्थिति र कक्षा सहभागिता (' + levelConfig.parMax + ' अङ्कभार)' : '1. Attendance & Class Participation (' + levelConfig.parMax + ' Marks)'}
            </h4>
            <span style="font-size:0.68rem; ${attBadgeStyle} padding:0.2rem 0.6rem; border-radius:999px; font-weight:700;">
              ${attBadgeText}
            </span>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">
            <div>
              <label style="font-size:0.72rem; font-weight:700; color:#334155; display:block; margin-bottom:0.25rem;">
                ${isNe ? 'उपस्थिति अङ्क (शिक्षकद्वारा सम्पादन योग्य)' : 'Attendance Score (Homeroom Synced & Editable)'}
              </label>
              <input type="number" step="0.25" min="0" max="${levelConfig.attMax}" id="cdc-att-input" value="${curAtt}" class="form-input" style="padding:0.45rem 0.65rem; font-weight:700;" oninput="window.updateCDCLiveTotal()" placeholder="0 - ${levelConfig.attMax}">
              <div style="display:flex; gap:0.25rem; margin-top:0.35rem; flex-wrap:wrap;">
                <button type="button" class="btn btn-ghost btn-sm" style="font-size:0.63rem; padding:0.15rem 0.35rem; background:#e0f2fe; color:#0369a1;" onclick="window.quickCalcAttMark(92, window._curCDCContext.levelConfig.attMax, window._curCDCContext.subjectName, window._curCDCContext.student.class)">90%+ (${levelConfig.attMax}m)</button>
                <button type="button" class="btn btn-ghost btn-sm" style="font-size:0.63rem; padding:0.15rem 0.35rem; background:#e0f2fe; color:#0369a1;" onclick="window.quickCalcAttMark(87, window._curCDCContext.levelConfig.attMax, window._curCDCContext.subjectName, window._curCDCContext.student.class)">85-90%</button>
                <button type="button" class="btn btn-ghost btn-sm" style="font-size:0.63rem; padding:0.15rem 0.35rem; background:#e0f2fe; color:#0369a1;" onclick="window.quickCalcAttMark(82, window._curCDCContext.levelConfig.attMax, window._curCDCContext.subjectName, window._curCDCContext.student.class)">80-85%</button>
                <button type="button" class="btn btn-ghost btn-sm" style="font-size:0.63rem; padding:0.15rem 0.35rem; background:#e0f2fe; color:#0369a1;" onclick="window.quickCalcAttMark(77, window._curCDCContext.levelConfig.attMax, window._curCDCContext.subjectName, window._curCDCContext.student.class)">75-80%</button>
              </div>
            </div>

            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.25rem;">
                <label style="font-size:0.72rem; font-weight:700; color:#334155; display:block; margin:0;">
                  ${isNe ? 'कक्षा सक्रियता र गृहकार्य (अधिकतम ' + levelConfig.actMax + ')' : 'Class Activity & Homework (Max ' + levelConfig.actMax + ')'}
                </label>
              </div>
              <input type="number" step="0.25" min="0" max="${levelConfig.actMax}" id="cdc-act-input" value="${curAct}" class="form-input" style="padding:0.45rem 0.65rem; font-weight:700;" oninput="window.updateCDCLiveTotal()" placeholder="0 - ${levelConfig.actMax}">
              <div style="font-size:0.66rem; ${hwBadgeStyle} display:inline-block; padding:0.1rem 0.4rem; border-radius:4px; margin-top:0.3rem; font-weight:700;">
                ${hwBadgeText}
              </div>
            </div>
          </div>
        </div>

        <!-- Section 2: Practical / Project Work Tasks -->
        <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:0.9rem; margin-bottom:1rem; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
            <h4 style="margin:0; font-size:0.85rem; color:#0f172a; font-weight:800;">
              ${isNe ? '२. प्रयोगात्मक तथा परियोजना कार्य (' + levelConfig.skillsMax + ' अङ्कभार)' : '2. Practical & Project Work Tasks (' + levelConfig.skillsMax + ' Marks)'}
            </h4>
            <div style="display:flex; gap:0.5rem;">
              <button type="button" class="btn btn-ghost btn-sm" style="font-size:0.7rem; color:#4f46e5;" onclick="window.quickFillMaxTasks()">
                ⚡ Fill Max Marks
              </button>
              <button type="button" class="btn btn-ghost btn-sm" style="font-size:0.7rem; color:#6366f1;" onclick="window.showCDCRubricPopup('${schemaKey}', '${levelKey}')">
                📖 ${isNe ? 'CDC रुब्रिक्स हेर्नुहोस्' : 'CDC Rubric Reference'}
              </button>
            </div>
          </div>
          
          <div id="cdc-tasks-container">
            ${renderTaskInputs(ctx)}
          </div>
        </div>

        <!-- Section 3: Terminal Written Exam Sync & Manual Override -->
        <div style="background:#faf5ff; border:1px solid #e9d5ff; border-radius:12px; padding:0.9rem; margin-bottom:1.25rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
            <h4 style="margin:0; font-size:0.85rem; color:#6b21a8; font-weight:800;">
              ${isNe ? '३. त्रैमासिक परीक्षा समायोजन (' + levelConfig.terminalMax + ' अङ्कभार)' : '3. Terminal Examination Sync (' + levelConfig.terminalMax + ' Marks)'}
            </h4>
            <span style="font-size:0.68rem; background:#f3e8ff; color:#7e22ce; padding:0.2rem 0.5rem; border-radius:999px; font-weight:700;">
              Synced from ${midTermName}: ${rawTheoryMark}/${examMaxRef}
            </span>
          </div>

          <div style="display:flex; gap:0.75rem; align-items:center;">
            <div style="flex:1;">
              <label style="font-size:0.72rem; font-weight:700; color:#334155; display:block; margin-bottom:0.25rem;">
                ${isNe ? 'त्रैमासिक परीक्षा अङ्क (शिक्षकद्वारा सम्पादन योग्य)' : 'Terminal Exam Mark (Editable by teacher)'}
              </label>
              <input type="number" step="0.1" min="0" max="${levelConfig.terminalMax}" id="cdc-terminal-input" value="${curTerm}" class="form-input" style="padding:0.45rem 0.65rem; font-weight:700;" oninput="window.updateCDCLiveTotal()">
            </div>
            <div style="font-size:0.72rem; color:#6b21a8; flex:1.3; line-height:1.35;">
              <b>Written Exam Sync:</b> Auto-synced from <b>${midTermName}</b> (${rawTheoryMark}/${examMaxRef}). Converted to ${levelConfig.terminalMax}% internal weightage. Teachers can edit directly.
            </div>
          </div>
        </div>

        <!-- Action Buttons -->
        <div style="display:flex; justify-content:flex-end; gap:0.6rem; border-top:1px solid #e2e8f0; padding-top:0.75rem;">
          <button type="button" class="btn btn-secondary" onclick="window.closeModal()">${isNe ? 'रद्द गर्नुहोस्' : 'Cancel'}</button>
          <button type="button" class="btn btn-primary" onclick="window.saveCDCSubjectAssessment(window._curCDCContext.student.id, window._curCDCContext.subjectName, window._curCDCContext.levelKey)">
            💾 ${isNe ? 'मूल्याङ्कन सुरक्षित गर्नुहोस्' : 'Save Assessment'}
          </button>
        </div>
      </div>
    `;

    window.openModal(html);
    window._curCDCContext = ctx;

    // Enforce [0, max] constraints on 'change' (blur/enter) instead of 'input' to allow typing
    const modalContent = document.getElementById('cdc-eval-modal-content');
    if (modalContent) {
      modalContent.addEventListener("change", function(e) {
        if (e.target && e.target.tagName === 'INPUT' && e.target.type === 'number') {
          const val = parseFloat(e.target.value);
          if (!isNaN(val) && val < 0) {
            e.target.value = 0;
            if (window.updateCDCLiveTotal) window.updateCDCLiveTotal();
          } else if (e.target.max) {
            const max = parseFloat(e.target.max);
            if (!isNaN(max) && !isNaN(val) && val > max) {
              e.target.value = max;
              if (window.updateCDCLiveTotal) window.updateCDCLiveTotal();
            }
          }
        }
      });
    }

    window.updateCDCLiveTotal();
  }

  /**
   * Quick Attendance Mark Helper Button
   */
  window.quickCalcAttMark = function (pct, attMax, subject, className) {
    const mark = window.calculateAttendanceScore(pct, subject, className);
    const inp = document.getElementById('cdc-att-input');
    if (inp) {
      inp.value = mark;
      window.updateCDCLiveTotal();
    }
  };

  /**
   * Quick Fill Max Marks for Tasks
   */
  window.quickFillMaxTasks = function () {
    const inputs = document.querySelectorAll('.cdc-task-input, .cdc-domain-input, #cdc-skills-fallback');
    inputs.forEach(inp => {
      const maxVal = inp.getAttribute('max');
      if (maxVal) {
        inp.value = maxVal;
      }
    });
    window.updateCDCLiveTotal();
  };

  /**
   * Helper to render tasks/domain inputs
   */
  
  function renderTaskInputs(ctx) {
    const { levelConfig, bd } = ctx;

    if (levelConfig.tasks) {
      // Group tasks by tab
      const tabMap = {};
      levelConfig.tasks.forEach(t => {
        const tab = t.tab || "Practical";
        if (!tabMap[tab]) tabMap[tab] = [];
        tabMap[tab].push(t);
      });
      const tabs = Object.keys(tabMap);
      
      let html = `<div class="cdc-tabs" style="display:flex; gap:10px; margin-bottom:10px; border-bottom:1px solid #cbd5e1; overflow-x:auto;">`;
      tabs.forEach((tab, i) => {
        html += `<button type="button" class="cdc-tab-btn" data-target="cdc-tab-${i}" style="padding:5px 10px; background:none; border:none; border-bottom:2px solid ${i === 0 ? '#3b82f6' : 'transparent'}; color:${i === 0 ? '#3b82f6' : '#64748b'}; font-weight:600; cursor:pointer;" onclick="window.switchCDCTab(${i}, this)">${tab}</button>`;
      });
      html += `</div><div class="cdc-tab-content">`;
      
      tabs.forEach((tab, i) => {
        html += `<div id="cdc-tab-${i}" class="cdc-tab-pane" style="display:${i === 0 ? 'block' : 'none'};">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.65rem;">`;
        tabMap[tab].forEach(t => {
          const val = bd[t.key] !== undefined ? bd[t.key] : t.max;
          html += `
            <div style="background:#f8fafc; padding:0.5rem 0.65rem; border-radius:8px; border:1px solid #f1f5f9;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.25rem;">
                <label style="font-size:0.7rem; font-weight:700; color:#334155;">${t.label}</label>
                <span style="cursor:help; font-size:0.9rem;" title="${t.rubric ? t.rubric.replace(/"/g, '&quot;') : 'No rubric'}">ℹ️</span>
              </div>
              <input type="number" step="0.5" min="0" max="${t.max}" data-task-key="${t.key}" data-task-max="${t.max}" value="${val}" class="form-input cdc-task-input" style="padding:0.35rem 0.5rem; font-size:0.85rem;" oninput="window.updateCDCLiveTotal()">
            </div>
          `;
        });
        html += `</div></div>`;
      });
      html += `</div>`;
      return html;
    }

    const defaultVal = bd.skills_score !== undefined ? bd.skills_score : (bd.practical_work !== undefined ? bd.practical_work : levelConfig.skillsMax);
    return `
      <div>
        <label style="font-size:0.72rem; font-weight:700; color:#334155; display:block; margin-bottom:0.25rem;">Practical & Project Score (Max ${levelConfig.skillsMax})</label>
        <input type="number" step="0.5" min="0" max="${levelConfig.skillsMax}" id="cdc-skills-fallback" value="${defaultVal}" class="form-input" style="padding:0.45rem 0.65rem; font-weight:700;" oninput="window.updateCDCLiveTotal()">
      </div>
    `;
  }

  window.switchCDCTab = function(idx, btn) {
    const parent = btn.parentElement;
    Array.from(parent.children).forEach(c => {
      c.style.borderBottom = '2px solid transparent';
      c.style.color = '#64748b';
    });
    btn.style.borderBottom = '2px solid #3b82f6';
    btn.style.color = '#3b82f6';
    
    const panes = parent.nextElementSibling.querySelectorAll('.cdc-tab-pane');
    panes.forEach(p => p.style.display = 'none');
    document.getElementById('cdc-tab-' + idx).style.display = 'block';
  };

  window.updateCDCLiveTotal = function () {
    const ctx = window._curCDCContext;
    if (!ctx) return;
    const { levelConfig } = ctx;

    const enforceMax = (el) => {
      if (!el) return 0;
      let val = parseFloat(el.value);
      if (isNaN(val) || val < 0) {
        if (!isNaN(val) && val < 0) el.value = 0;
        val = 0;
      }
      if (el.max) {
        const max = parseFloat(el.max);
        if (!isNaN(max) && val > max) {
          el.value = max;
          val = max;
        }
      }
      return val;
    };

    const att = enforceMax(document.getElementById('cdc-att-input'));
    const act = enforceMax(document.getElementById('cdc-act-input'));
    const term = enforceMax(document.getElementById('cdc-terminal-input'));

    let skillsTotal = 0;

    if (levelConfig.tasks) {
      const inputs = document.querySelectorAll('.cdc-task-input');
      inputs.forEach(inp => {
        skillsTotal += enforceMax(inp);
      });
    } else if (levelConfig.isDomainTracker) {
      const inputs = document.querySelectorAll('.cdc-domain-input');
      let sum = 0;
      let cnt = 0;
      inputs.forEach(inp => {
        sum += enforceMax(inp);
        cnt++;
      });
      skillsTotal = cnt > 0 ? (sum / cnt) : 0;
    } else {
      skillsTotal = enforceMax(document.getElementById('cdc-skills-fallback'));
    }

    const total = att + act + skillsTotal + term;
    const capped = Math.min(levelConfig.maxMarks, Math.max(0, total));
    const rounded = Math.round(capped);

    const totalEl = document.getElementById('cdc-live-total');
    if (totalEl) {
      totalEl.textContent = rounded;
    }
  };

  /**
   * Save Assessment Handler
   */
  window.saveCDCSubjectAssessment = async function (studentId, subjectName, levelKey) {
    const ctx = window._curCDCContext;
    if (!ctx) return;
    const { levelConfig, term } = ctx;

    const clampNonNeg = (raw, maxVal) => {
      const n = parseFloat(raw);
      if (isNaN(n) || n < 0) return 0;
      return (typeof maxVal === 'number' && !isNaN(maxVal)) ? Math.min(maxVal, n) : n;
    };
    const att = clampNonNeg(document.getElementById('cdc-att-input')?.value, levelConfig.attMax);
    const act = clampNonNeg(document.getElementById('cdc-act-input')?.value, levelConfig.actMax);
    const terminal = clampNonNeg(document.getElementById('cdc-terminal-input')?.value, levelConfig.terminalMax);

    const bd = {
      att_mark: att,
      act_mark: act,
      term_mark: terminal
    };

    let skillsTotal = 0;

    if (levelConfig.tasks) {
      const inputs = document.querySelectorAll('.cdc-task-input');
      inputs.forEach(inp => {
        const k = inp.dataset.taskKey;
        const maxT = inp.max ? parseFloat(inp.max) : undefined;
        const v = clampNonNeg(inp.value, maxT);
        bd[k] = v;
        skillsTotal += v;
      });
    } else if (levelConfig.isDomainTracker) {
      const inputs = document.querySelectorAll('.cdc-domain-input');
      let sum = 0;
      let cnt = 0;
      inputs.forEach(inp => {
        const k = inp.dataset.domainKey;
        const maxD = inp.max ? parseFloat(inp.max) : undefined;
        const v = clampNonNeg(inp.value, maxD);
        bd[k] = v;
        sum += v;
        cnt++;
      });
      skillsTotal = cnt > 0 ? (sum / cnt) : 0;
    } else {
      skillsTotal = clampNonNeg(document.getElementById('cdc-skills-fallback')?.value, levelConfig.skillsMax);
      bd.skills_score = skillsTotal;
    }

    const totalScore = Math.max(0, Math.min(levelConfig.maxMarks, Math.round(att + act + skillsTotal + terminal)));

    if (window.toast) window.toast("Saving assessment...");

    try {
      const supabaseClientSave = window.supabaseClient || window.supabaseInstance || window.supabase;
      const normSub = window.normalizeSubjectName ? window.normalizeSubjectName(subjectName) : subjectName;
      const clsNormSub = window.normalizeSubjectName && ctx.student?.class ? window.normalizeSubjectName(subjectName, ctx.student.class) : normSub;
      const cloudSub = window.getCloudSubjectName ? window.getCloudSubjectName(subjectName) : normSub;
      let matchedSubName = subjectName;

      // 1. Save into student_practical_marks safely with robust subject_id resolution
      if (supabaseClientSave) {
        let allSubs = window.state?.subjectsDb || window.subjectsDb || [];
        if (!allSubs.length) {
          try {
            const { data: sAll } = await supabaseClientSave.from('subjects').select('id, name');
            if (sAll && sAll.length) {
              allSubs = sAll;
              if (window.state) window.state.subjectsDb = sAll;
              window.subjectsDb = sAll;
            }
          } catch(eSubAll) {}
        }

        const findSubMatch = (list) => (list || []).find(s => {
          if (!s) return false;
          if (s.name === subjectName || String(s.id) === String(subjectName)) return true;
          const sLow = String(s.name || '').trim().toLowerCase();
          if (sLow === String(subjectName).trim().toLowerCase() || sLow === String(normSub).trim().toLowerCase() || sLow === String(cloudSub).trim().toLowerCase()) return true;
          const sNorm = window.normalizeSubjectName ? window.normalizeSubjectName(s.name, ctx.student?.class || '') : s.name;
          if (String(sNorm).trim().toLowerCase() === String(clsNormSub).trim().toLowerCase()) return true;
          if (window.isCDCSubjectMatch && window.isCDCSubjectMatch(s.name, subjectName)) return true;
          return false;
        });

        let subObj = findSubMatch(allSubs);
        let finalSubId = subObj ? subObj.id : subjectName;
        if (subObj && subObj.name) matchedSubName = subObj.name;
        
        if (!subObj) {
          try {
            const { data: sData } = await supabaseClientSave.from('subjects').select('id, name').ilike('name', cloudSub).maybeSingle();
            if (sData && sData.id) {
              finalSubId = sData.id;
              matchedSubName = sData.name || matchedSubName;
            }
          } catch(eSub) {}
        }
        const numericStudentId = studentId;

        const payloadPr = {
          student_id: numericStudentId,
          subject_id: finalSubId,
          term_id: term,
          total_practical_score: totalScore,
          criteria_breakdown: bd,
          updated_at: new Date().toISOString()
        };

        const { data: existingRecord, error: fetchPrErr } = await supabaseClientSave
          .from("student_practical_marks")
          .select("id")
          .eq("student_id", numericStudentId)
          .eq("subject_id", finalSubId)
          .eq("term_id", term)
          .maybeSingle();
        if (fetchPrErr) throw fetchPrErr;

        let prSaveErr = null;
        if (existingRecord && existingRecord.id) {
          const { error } = await supabaseClientSave.from("student_practical_marks").update(payloadPr).eq("id", existingRecord.id);
          prSaveErr = error;
        } else {
          const { error } = await supabaseClientSave.from("student_practical_marks").insert(payloadPr);
          prSaveErr = error;
        }
        if (prSaveErr) throw prSaveErr;

        // 2. Sync into marks table practical_marks column without wiping theory_marks or legacy value
        let existingTheory = 0;
        const { data: dbMark, error: fetchMarkErr } = await supabaseClientSave
          .from("marks")
          .select("theory_marks, practical_marks, value")
          .eq("term", term)
          .eq("student_id", String(studentId))
          .eq("subject", cloudSub)
          .maybeSingle();
        if (fetchMarkErr) throw fetchMarkErr;

        if (dbMark) {
          if (dbMark.theory_marks !== undefined && dbMark.theory_marks !== null) {
            existingTheory = Math.round(parseFloat(dbMark.theory_marks) || 0);
          } else if (dbMark.value !== undefined && dbMark.value !== null) {
            // Backward-compatibility: legacy rows stored total/theory score in `value` with `theory_marks = NULL`
            const prevPr = parseFloat(dbMark.practical_marks) || 0;
            existingTheory = Math.max(0, Math.round((parseFloat(dbMark.value) || 0) - prevPr));
          }
        }

        const roundedPr = Math.round(Number(totalScore) || 0);
        const { error: marksUpsertErr } = await supabaseClientSave
          .from("marks")
          .upsert({
            student_id: String(studentId),
            subject: cloudSub,
            term: term,
            theory_marks: existingTheory,
            practical_marks: roundedPr,
            value: Math.round(existingTheory + roundedPr),
            teacher_id: window.currentUserProfile?.id || window.currentUser?.id || null
          }, { onConflict: 'term,student_id,subject' });
        if (marksUpsertErr) throw marksUpsertErr;
      }

      // 3. Update local state under all subject aliases so practicalmarks view displays immediately
      if (!window.state) window.state = {};
      if (!window.state.practicalMarks) window.state.practicalMarks = {};
      if (!window.state.practicalMarks[term]) window.state.practicalMarks[term] = {};

      const sKeyStr = String(studentId);
      const sKeyNum = Number(studentId);

      [sKeyStr, sKeyNum].forEach(sk => {
        if ((!sk && sk !== 0) || (typeof sk === 'number' && isNaN(sk))) return;
        if (!window.state.practicalMarks[term][sk]) window.state.practicalMarks[term][sk] = {};
        const entry = {
          total_practical_score: totalScore,
          breakdown: bd,
          isRubric: true
        };
        window.state.practicalMarks[term][sk][normSub] = entry;
        window.state.practicalMarks[term][sk][clsNormSub] = entry;
        window.state.practicalMarks[term][sk][cloudSub] = entry;
        window.state.practicalMarks[term][sk][subjectName] = entry;
        if (matchedSubName) window.state.practicalMarks[term][sk][matchedSubName] = entry;
      });

      try {
        localStorage.setItem("cache_practical_marks", JSON.stringify(window.state.practicalMarks));
      } catch(_) {}

      const refreshPracticalUI = () => {
        if (typeof window.renderView === 'function') {
          window.renderView(studentId);
        } else if (window.state?.currentView === 'practicalmarks' && window.views?.practicalmarks) {
          const mainEl = document.getElementById('main-content');
          if (mainEl) {
            const prevY = window.scrollY || 0;
            const prevTop = mainEl.scrollTop || 0;
            mainEl.innerHTML = window.views.practicalmarks();
            if (window.lucide) window.lucide.createIcons();
            mainEl.scrollTop = prevTop;
            window.scrollTo(0, prevY);
          }
        }
      };

      window.closeModal();
      if (window.toast) window.toast("✓ Practical assessment saved successfully!");

      // Immediately show saved practical mark on screen
      refreshPracticalUI();

      if (typeof window.loadPracticalMarksFromDb === 'function') {
        try { await window.loadPracticalMarksFromDb(term); } catch(_) {}
      }
      if (typeof window.loadEduScoreSync === 'function') {
        try { window.loadEduScoreSync(); } catch(_) {}
      }
      refreshPracticalUI();
    } catch (err) {
      console.error("Save assessment error:", err);
      if (window.toast) window.toast("Failed to save assessment!");
    }
  };

  /**
   * Popup for Official CDC Rubrics
   */
  window.showCDCRubricPopup = function (schemaKey, levelKey) {
    const isNe = schemaKey === 'nepali' || schemaKey === 'social' || schemaKey === 'local_subject';
    const content = isNe ? `📖 आधिकारिक CDC रुब्रिक्स निर्देशिका:

१. सर्वोत्कृष्ट (4 / 2): सम्पूर्ण कार्य सही, स्पष्ट, सिलसिलाबद्ध र मौलिकताका साथ सम्पन्न गरेमा।
२. उत्कृष्ट (3 / 1.5): अधिकांश कार्य सही र स्पष्ट रूपमा सम्पन्न गरेमा।
३. मध्यम (2 / 1): आंशिक कार्य मात्र सही रूपमा सम्पन्न गरेमा।
४. सामान्य (1 / 0.5): कार्य सम्पन्न गर्न कठिनाइ वा शिक्षकको सहयोग आवश्यक परेमा।` : `📖 Official CDC Rubric Guidelines:

1. Outstanding (4 / 2): Flawless execution, accurate concepts, clear step-by-step presentation & complete documentation.
2. Good / Excellent (3 / 1.5): Executes most steps accurately, presents logically, minor non-critical errors.
3. Satisfactory / Average (2 / 1): Partial execution, basic understanding, incomplete steps or minor errors.
4. Basic / Needs Help (1 / 0.5): Attempts task with major errors or requires full teacher assistance.`;
    alert(content);
  };

  /**
   * Helper to compute subject-wise breakdown of practical marks
   * (16 marks breakdown for Grades 9-10 25-mark schema; 36 marks breakdown for Grades 6-10 50-mark schema)
   */
  window.getCDCSubjectPracticalBreakdown = function (subjectName, className, prFullMark, taskData, prObtainedScore) {
    const schemaKey = window.getCDCSubjectSchemaKey ? window.getCDCSubjectSchemaKey(subjectName) : 'science';
    const cNum = parseInt(String(className || '').replace(/\D/g, '')) || 9;
    const is68 = cNum >= 6 && cNum <= 8;
    const is50Mark = (parseFloat(prFullMark) || 0) >= 35 || is68;

    let items = [];

    if (!is68 && !is50Mark) {
      // Grade 9-10 compulsory / 25-mark schema (16 marks practical component breakdown)
      if (schemaKey === 'english') {
        items = [
          { name: "Listening Test (सुनाइ परीक्षण)", max: 8, key: "listen_task1" },
          { name: "Speaking Test & Oral Pres. (बोलाइ परीक्षण)", max: 8, key: "speak_task1" }
        ];
      } else if (schemaKey === 'nepali') {
        items = [
          { name: "सुनाइ, बोलाइ र सस्वरवाचन सीप", max: 12, key: "nep_passage_dict" },
          { name: "सिर्जनात्मक र परियोजना कार्य", max: 4, key: "nep_creative_work" }
        ];
      } else if (schemaKey === 'mathematics') {
        items = [
          { name: "गणितीय ज्ञान र अवधारणा शुद्धता", max: 4, key: "math_acc" },
          { name: "सामग्री निर्माण र प्रयोग", max: 4, key: "math_mat" },
          { name: "समूह छलफल र सहभागिता", max: 3, key: "math_disc" },
          { name: "कार्य सम्पादन र प्रयोग", max: 3, key: "math_exec" },
          { name: "कार्यसञ्चयिका र अभिलेख", max: 2, key: "math_rec" }
        ];
      } else if (schemaKey === 'science') {
        items = [
          { name: "प्रयोगात्मक कार्य र परीक्षण (Practical)", max: 10, key: "sci_prac" },
          { name: "परियोजना कार्य र प्रतिवेदन (Project)", max: 6, key: "sci_proj" }
        ];
      } else if (schemaKey === 'social') {
        items = [
          { name: "कार्य तयारी र योजना", max: 4, key: "soc_prep" },
          { name: "विषयवस्तु प्रस्तुति र स्पष्टता", max: 4, key: "soc_pres" },
          { name: "सिर्जनशीलता र मौलिकता", max: 2, key: "soc_creat" },
          { name: "सहकार्य र समय पालना", max: 2, key: "soc_collab" },
          { name: "कक्षा प्रस्तुतीकरण र हाउभाउ", max: 2, key: "soc_oral" },
          { name: "अभिलेख फाइलिङ र व्यवस्थापन", max: 2, key: "soc_rec" }
        ];
      } else if (schemaKey === 'opt_math') {
        items = [
          { name: "प्रयोगात्मक कार्य र समस्या समाधान", max: 10, key: "opt_exec" },
          { name: "प्रस्तुतीकरण र अभिलेखीकरण", max: 6, key: "opt_doc" }
        ];
      } else if (schemaKey === 'accountancy') {
        items = [
          { name: "खाता तथा भौचर प्रविष्टि शुद्धता", max: 10, key: "acc_exec" },
          { name: "प्रस्तुतीकरण, मौखिक परीक्षा र कार्यसञ्चयिका", max: 6, key: "acc_pres_doc" }
        ];
      } else {
        items = [
          { name: "प्रयोगात्मक र परियोजना कार्य (Practical)", max: 10, key: "prac_exec" },
          { name: "प्रस्तुतीकरण र अभिलेखीकरण (Presentation)", max: 6, key: "prac_doc" }
        ];
      }
    } else {
      // Grade 6-8 compulsory OR Grade 9-10 Category B 50-mark schema (36 marks practical component breakdown)
      if (schemaKey === 'english') {
        items = [
          { name: "Listening & Speaking Skills (LS)", max: 20, key: "ls_listen1" },
          { name: "Reading & Writing Skills (RW)", max: 16, key: "rw_read1" }
        ];
      } else if (schemaKey === 'nepali') {
        items = [
          { name: "सुनाइ र बोलाइ सीप (Listening & Speaking)", max: 20, key: "nep_word_dict" },
          { name: "पढाइ र लेखाइ सीप (Reading & Writing)", max: 16, key: "nep_aloud_reading" }
        ];
      } else if (schemaKey === 'mathematics') {
        items = [
          { name: "गणितीय ज्ञान र अवधारणा शुद्धता", max: 8, key: "math_acc" },
          { name: "सामग्री निर्माण र प्रयोग", max: 8, key: "math_mat" },
          { name: "समूह छलफल र सहभागिता", max: 8, key: "math_disc" },
          { name: "कार्य सम्पन्नता", max: 6, key: "math_exec" },
          { name: "प्रस्तुतीकरण र अभिलेखीकरण", max: 6, key: "math_rec" }
        ];
      } else if (schemaKey === 'science') {
        items = [
          { name: "प्रयोगात्मक कार्य र प्रयोगशाला (Practical)", max: 20, key: "sci_prac" },
          { name: "परियोजना कार्य र अध्ययन (Project)", max: 16, key: "sci_proj" }
        ];
      } else if (schemaKey === 'social') {
        items = [
          { name: "क्षेत्र भ्रमण र कार्य तयारी", max: 8, key: "soc_prep" },
          { name: "विषयवस्तु प्रस्तुति", max: 8, key: "soc_pres" },
          { name: "सिर्जनशीलता र मौलिकता", max: 5, key: "soc_creat" },
          { name: "सहकार्य र जिम्मेवारी", max: 5, key: "soc_collab" },
          { name: "कक्षामा प्रस्तुतीकरण", max: 5, key: "soc_oral" },
          { name: "अभिलेख फाइलिङ र व्यवस्थापन", max: 5, key: "soc_rec" }
        ];
      } else if (schemaKey === 'health_arts') {
        items = [
          { name: "स्वास्थ्य अध्ययन परियोजना कार्य (Health Project)", max: 8, key: "hp_project" },
          { name: "शारीरिक शिक्षा सीप प्रदर्शन (Physical Practical)", max: 14, key: "pe_practical" },
          { name: "सिर्जनात्मक कला अभ्यास र निर्माण (Arts Practical)", max: 14, key: "ca_practical" }
        ];
      } else if (schemaKey === 'local_subject') {
        items = [
          { name: "स्थानीय प्रयोगात्मक कार्य (Field Execution)", max: 20, key: "loc_exec" },
          { name: "प्रतिवेदन र प्रस्तुतीकरण (Report & Pres.)", max: 16, key: "loc_doc" }
        ];
      } else if (schemaKey === 'computer_science') {
        items = [
          { name: "Practical Work Conduction & Programming (C/HTML/DBMS)", max: 20, key: "comp_prac_exec" },
          { name: "Practical Record Keeping & Lab File", max: 5, key: "comp_prac_rec" },
          { name: "Project Work Conduction & Presentation", max: 5, key: "comp_proj_exec" },
          { name: "Project Record Keeping & Viva", max: 6, key: "comp_proj_rec" }
        ];
      } else if (schemaKey === 'accountancy') {
        items = [
          { name: "खाता, भौचर तथा वित्तीय विवरण प्रविष्टि (Bookkeeping)", max: 20, key: "acc_exec" },
          { name: "प्रस्तुतीकरण, मौखिक परीक्षा र कार्यसञ्चयिका (Viva/Doc)", max: 16, key: "acc_pres_doc" }
        ];
      } else {
        items = [
          { name: "प्रयोगात्मक र परियोजना कार्य (Practical)", max: 20, key: "prac_exec" },
          { name: "प्रस्तुतीकरण र अभिलेखीकरण (Presentation)", max: 16, key: "prac_doc" }
        ];
      }
    }

    const actualScore = parseFloat(prObtainedScore) || 0;
    const totalMax = items.reduce((sum, item) => sum + item.max, 0);

    return items.map(item => {
      let obtained = 0;
      if (taskData && taskData[item.key] !== undefined && taskData[item.key] !== null) {
        obtained = parseFloat(taskData[item.key]) || 0;
      } else if (totalMax > 0 && actualScore > 0) {
        obtained = Math.round(((item.max / totalMax) * actualScore) * 10) / 10;
      }
      return {
        name: item.name,
        max: item.max,
        obtained: obtained
      };
    });
  };

})();
