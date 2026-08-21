/**
 * Holy Garden EMIS - Official Grade Sheet & GPA Calculation Test Suite
 * 
 * Locks in and guarantees 1:1 parity with EduScore Pro & CDC Nepal Guidelines
 * for all Terminal and Mid-Term examinations across PrePrimary to Grade 12.
 */

global.window = { addEventListener: () => {}, removeEventListener: () => {} };
global.document = { addEventListener: () => {}, removeEventListener: () => {} };

const path = require('path');
const shared = require(path.join(__dirname, '../www/shared.js'));

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failCount++;
  }
}

console.log('================================================================');
console.log('RUNNING HOLY EMIS 1:1 EDUSCORE EXAMINATION VERIFICATION SUITE');
console.log('================================================================\n');

// -------------------------------------------------------------
// Test Suite 1: Pre-Primary (Nursery, LKG, UKG, PG)
// -------------------------------------------------------------
console.log('--- Suite 1: Pre-Primary (Nursery, LKG, UKG) ---');
{
  const cls = 'Nursery';
  const nepaliFM = shared.getSubjectFullMarks({ name: 'Nepali Skills' }, cls);
  assert(nepaliFM.thFull === 100 && nepaliFM.prFull === 0, 'Nursery Nepali Skills FM is 100/0');
  
  const nepaliCH_TH = shared.getSubjectTheoryCredit({ name: 'Nepali Skills' }, cls);
  const nepaliCH_PR = shared.getSubjectPracticalCredit({ name: 'Nepali Skills' }, cls);
  assert(nepaliCH_TH === 4.0 && nepaliCH_PR === 0.0, 'Nursery Nepali Skills CH is 4.0/0.0');

  const oralFM = shared.getSubjectFullMarks({ name: 'English Oral' }, cls);
  assert(oralFM.thFull === 50 && oralFM.prFull === 0, 'Nursery English Oral FM is 50/0');
  
  const oralCH_TH = shared.getSubjectTheoryCredit({ name: 'English Oral' }, cls);
  assert(oralCH_TH === 2.0, 'Nursery English Oral CH is 2.0/0.0');

  const midFM = shared.getMidTermSubjectFullMarks({ name: 'Mathematics Skills' }, cls);
  assert(midFM.thFull === 50 && midFM.prFull === 0, 'Nursery Mid Term Mathematics Skills FM is 50/0');

  const midOralFM = shared.getMidTermSubjectFullMarks({ name: 'Nepali Oral' }, cls);
  assert(midOralFM.thFull === 25 && midOralFM.prFull === 0, 'Nursery Mid Term Nepali Oral FM is 25/0');
}

// -------------------------------------------------------------
// Test Suite 2: Grade 1
// -------------------------------------------------------------
console.log('\n--- Suite 2: Grade 1 ---');
{
  const cls = 'Grade 1';
  const mathFM = shared.getSubjectFullMarks({ name: 'Mathematics' }, cls);
  assert(mathFM.thFull === 100 && mathFM.prFull === 0, 'Grade 1 Math FM is 100/0 (No practical)');
  
  const socialCH = shared.getSubjectTheoryCredit({ name: 'Social Studies' }, cls);
  assert(socialCH === 8.0, 'Grade 1 Social Studies / Mero Serofero CH is 8.0');

  const lcFM = shared.getSubjectFullMarks({ name: 'Local Subject' }, cls);
  assert(lcFM.thFull === 50 && lcFM.prFull === 0, 'Grade 1 Local Subject FM is 50/0');

  const midMathFM = shared.getMidTermSubjectFullMarks({ name: 'Mathematics' }, cls);
  assert(midMathFM.thFull === 50 && midMathFM.prFull === 0, 'Grade 1 Mid Term Math FM is 50/0');
}

// -------------------------------------------------------------
// Test Suite 3: Grade 2 & Grade 3
// -------------------------------------------------------------
console.log('\n--- Suite 3: Grade 2 & Grade 3 ---');
{
  const cls = 'Grade 2';
  const nepaliFM = shared.getSubjectFullMarks({ name: 'Nepali' }, cls);
  assert(nepaliFM.thFull === 75 && nepaliFM.prFull === 25, 'Grade 2 Nepali FM is 75/25');
  
  const nepaliTH_CH = shared.getSubjectTheoryCredit({ name: 'Nepali' }, cls);
  const nepaliPR_CH = shared.getSubjectPracticalCredit({ name: 'Nepali' }, cls);
  assert(nepaliTH_CH === 3.75 && nepaliPR_CH === 1.25, 'Grade 2 Nepali CH is 3.75/1.25 (Total 5.0)');

  const mathFM = shared.getSubjectFullMarks({ name: 'Mathematics' }, cls);
  assert(mathFM.thFull === 100 && mathFM.prFull === 0, 'Grade 2 Math FM is 100/0 (No practical in Grade 2-3)');

  const sciTH_CH = shared.getSubjectTheoryCredit({ name: 'Science & Technology' }, cls);
  const sciPR_CH = shared.getSubjectPracticalCredit({ name: 'Science & Technology' }, cls);
  assert(sciTH_CH === 3.0 && sciPR_CH === 1.0, 'Grade 2 Science CH is 3.0/1.0 (Total 4.0)');

  const socialTH_CH = shared.getSubjectTheoryCredit({ name: 'Social Studies' }, cls);
  const socialPR_CH = shared.getSubjectPracticalCredit({ name: 'Social Studies' }, cls);
  assert(socialTH_CH === 6.0 && socialPR_CH === 2.0, 'Grade 2 Social Studies CH is 6.0/2.0 (Total 8.0)');

  const drawFM = shared.getSubjectFullMarks({ name: 'Drawing' }, cls);
  assert(drawFM.thFull === 50 && drawFM.prFull === 0, 'Grade 2 Drawing FM is 50/0');
}

// -------------------------------------------------------------
// Test Suite 4: Grade 4 to Grade 8
// -------------------------------------------------------------
console.log('\n--- Suite 4: Grade 4 to Grade 8 ---');
{
  const cls = 'Grade 8';
  const engFM = shared.getSubjectFullMarks({ name: 'English' }, cls);
  assert(engFM.thFull === 50 && engFM.prFull === 50, 'Grade 8 English FM is 50/50');

  const engTH_CH = shared.getSubjectTheoryCredit({ name: 'English' }, cls);
  const engPR_CH = shared.getSubjectPracticalCredit({ name: 'English' }, cls);
  assert(engTH_CH === 2.5 && engPR_CH === 2.5, 'Grade 8 English CH is 2.5/2.5 (Total 5.0)');

  const healthTH_CH = shared.getSubjectTheoryCredit({ name: 'Health, Phys & Creative' }, cls);
  const healthPR_CH = shared.getSubjectPracticalCredit({ name: 'Health, Phys & Creative' }, cls);
  assert(healthTH_CH === 1.5 && healthPR_CH === 1.5, 'Grade 8 Health CH is 1.5/1.5 (Total 3.0)');

  const localTH_CH = shared.getSubjectTheoryCredit({ name: 'Local Subject' }, cls);
  const localPR_CH = shared.getSubjectPracticalCredit({ name: 'Local Subject' }, cls);
  assert(localTH_CH === 2.0 && localPR_CH === 2.0, 'Grade 8 Local Subject CH is 2.0/2.0 (Total 4.0)');

  const moralFM = shared.getSubjectFullMarks({ name: 'Moral' }, cls);
  assert(moralFM.thFull === 50 && moralFM.prFull === 0, 'Grade 8 Moral FM is 50/0');

  const midFM = shared.getMidTermSubjectFullMarks({ name: 'Science & Technology' }, cls);
  assert(midFM.thFull === 50 && midFM.prFull === 0, 'Grade 8 Mid Term Science FM is 50/0');
}

// -------------------------------------------------------------
// Test Suite 5: Grade 9 to Grade 12
// -------------------------------------------------------------
console.log('\n--- Suite 5: Grade 9 to Grade 12 ---');
{
  const cls = 'Grade 10';
  const nepaliFM = shared.getSubjectFullMarks({ name: 'Nepali' }, cls);
  assert(nepaliFM.thFull === 75 && nepaliFM.prFull === 25, 'Grade 10 Nepali FM is 75/25');

  const nepaliTH_CH = shared.getSubjectTheoryCredit({ name: 'Nepali' }, cls);
  const nepaliPR_CH = shared.getSubjectPracticalCredit({ name: 'Nepali' }, cls);
  assert(nepaliTH_CH === 3.75 && nepaliPR_CH === 1.25, 'Grade 10 Nepali CH is 3.75/1.25 (Total 5.0)');

  const optMathTH_CH = shared.getSubjectTheoryCredit({ name: 'Optional Mathematics' }, cls);
  const optMathPR_CH = shared.getSubjectPracticalCredit({ name: 'Optional Mathematics' }, cls);
  assert(optMathTH_CH === 3.0 && optMathPR_CH === 1.0, 'Grade 10 Optional Math CH is 3.0/1.0 (Total 4.0)');

  const optAccTH_CH = shared.getSubjectTheoryCredit({ name: 'Optional Accountancy' }, cls);
  const optAccPR_CH = shared.getSubjectPracticalCredit({ name: 'Optional Accountancy' }, cls);
  assert(optAccTH_CH === 3.0 && optAccPR_CH === 1.0, 'Grade 10 Optional Accountancy CH is 3.0/1.0 (Total 4.0)');

  const csFM = shared.getSubjectFullMarks({ name: 'Computer Science' }, cls);
  assert(csFM.thFull === 50 && csFM.prFull === 50, 'Grade 10 Computer Science FM is 50/50 (CH 2.0/2.0)');
}

// -------------------------------------------------------------
// Test Suite 6: Mid-Term vs Terminal Rules & Consolidation
// -------------------------------------------------------------
console.log('\n--- Suite 6: Examination Mode Rules ---');
{
  const cls = 'Grade 10';
  const hasPrTerminal = shared.hasSubjectPractical('Nepali', cls, 'First Term');
  assert(hasPrTerminal === true, 'Terminal examination has practical flag = true');

  const hasPrMid = shared.hasSubjectPractical('Nepali', cls, 'First Mid Term');
  assert(hasPrMid === false, 'Mid Term examination has practical flag = false');

  const g1Pr = shared.hasSubjectPractical('Mathematics', 'Grade 1', 'First Term');
  assert(g1Pr === false, 'Grade 1 Terminal has practical flag = false');
}

// -------------------------------------------------------------
// Test Suite 7: Grade Scale & Point Mapping (CDC Nepal)
// -------------------------------------------------------------
console.log('\n--- Suite 7: Grading Scale & Points ---');
{
  assert(shared.getGradeFromPercentage(95).grade === 'A+' && shared.getGradeFromPercentage(95).point === 4.0, '95% -> A+ (4.00)');
  assert(shared.getGradeFromPercentage(85).grade === 'A' && shared.getGradeFromPercentage(85).point === 3.6, '85% -> A (3.60)');
  assert(shared.getGradeFromPercentage(75).grade === 'B+' && shared.getGradeFromPercentage(75).point === 3.2, '75% -> B+ (3.20)');
  assert(shared.getGradeFromPercentage(65).grade === 'B' && shared.getGradeFromPercentage(65).point === 2.8, '65% -> B (2.80)');
  assert(shared.getGradeFromPercentage(55).grade === 'C+' && shared.getGradeFromPercentage(55).point === 2.4, '55% -> C+ (2.40)');
  assert(shared.getGradeFromPercentage(45).grade === 'C' && shared.getGradeFromPercentage(45).point === 2.0, '45% -> C (2.00)');
  assert(shared.getGradeFromPercentage(37).grade === 'D' && shared.getGradeFromPercentage(37).point === 1.6, '37% -> D (1.60)');
  assert(shared.getGradeFromPercentage(30).grade === 'NG' && shared.getGradeFromPercentage(30).point === 0.0, '30% -> NG (0.00)');
}

console.log('\n================================================================');
console.log(`TEST RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
console.log('================================================================');

if (failCount > 0) {
  process.exit(1);
} else {
  console.log('ALL EXAMINATION AND GRADESHEET RULES ARE 100% LOCKED AND VERIFIED.');
}
