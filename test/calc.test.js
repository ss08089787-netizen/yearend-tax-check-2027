/* =========================================================
   2027 연말정산(2026년 귀속) 카드·월세 공제 계산기 — calc.js 단위 테스트 (Node.js, 의존성 0)
   실행:  node test/calc.test.js
   ========================================================= */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const C = require(path.join(__dirname, '..', 'calc.js'));

let passed = 0;
let failed = 0;
const results = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    results.push({ ok: true, name });
  } catch (err) {
    failed++;
    results.push({ ok: false, name, err });
  }
}

/* ---------- 상수 검증 ---------- */
test('상수: 공제율(신용 15·체크 30·전통시장 40·대중교통 40·문화 30%) · 기본한도 300/250만 · 추가한도 300/200만 · 문턱 25%', () => {
  assert.equal(C.THRESHOLD_RATE, 0.25);
  assert.equal(C.GROSS_SPLIT, 70000000);
  assert.deepEqual(C.RATES, { credit: 0.15, debit: 0.30, market: 0.40, transit: 0.40, culture: 0.30 });
  assert.equal(C.BASE_LIMIT_LOW, 3000000);
  assert.equal(C.BASE_LIMIT_HIGH, 2500000);
  assert.equal(C.CHILD_ADD_LOW, 500000);
  assert.equal(C.CHILD_ADD_HIGH, 250000);
  assert.equal(C.EXTRA_LIMIT_LOW, 3000000);
  assert.equal(C.EXTRA_LIMIT_HIGH, 2000000);
  assert.equal(C.RENT_GROSS_CAP, 80000000);
  assert.equal(C.RENT_BAND_SPLIT, 55000000);
  assert.equal(C.RENT_RATE_HIGH, 0.17);
  assert.equal(C.RENT_RATE_BASE, 0.15);
  assert.equal(C.RENT_LIMIT, 10000000);
});

/* ---------- 1: 문턱 미달 ---------- */
test('1) 총급여 25% 문턱 미달 → 0원 · 문턱 정확히 같아도 0원 · 부족액 표시', () => {
  const a = C.calculateCard({ gross: 40000000, credit: 9000000 });
  assert.equal(a.threshold, 10000000);
  assert.equal(a.totalUse, 9000000);
  assert.equal(a.belowThreshold, true);
  assert.equal(a.preLimit, 0);
  assert.equal(a.deduction, 0);
  assert.equal(a.status, 'below');
  assert.equal(a.thresholdGap, 1000000);

  const b = C.calculateCard({ gross: 40000000, credit: 10000000 });
  assert.equal(b.totalUse, 10000000);
  assert.equal(b.threshold, 10000000);
  assert.equal(b.belowThreshold, true);
  assert.equal(b.preLimit, 0);
  assert.equal(b.deduction, 0);
  assert.equal(b.status, 'below');
  assert.equal(b.thresholdGap, 0);
});

/* ---------- 2: 신용/체크 혼합 (대표 사례) ---------- */
test('2) 신용·체크·전통시장·대중교통 혼합 — 총급여 5,000만·신용 1,800만·체크 600만·전통시장 100만·대중교통 60만·자녀 1명 → 3,265,000원', () => {
  const r = C.calculateCard({
    gross: 50000000, credit: 18000000, debit: 6000000, market: 1000000, transit: 600000, children: 1
  });
  assert.equal(r.threshold, 12500000);
  assert.equal(r.totalUse, 25600000);
  assert.equal(r.creditDed, 2700000);
  assert.equal(r.debitDed, 1800000);
  assert.equal(r.marketDed, 400000);
  assert.equal(r.transitDed, 240000);
  assert.equal(r.grossDed, 5140000);
  assert.equal(r.cut.amount, 1875000);      // 12,500,000 × 15%
  assert.equal(r.preLimit, 3265000);
  assert.equal(r.baseLimit, 3000000);
  assert.equal(r.childAdd, 500000);
  assert.equal(r.baseCap, 3500000);
  assert.equal(r.extraRoom, 640000);
  assert.equal(r.baseApplied, 3265000);
  assert.equal(r.extraApplied, 0);
  assert.equal(r.deduction, 3265000);
  assert.equal(r.capped, false);
  assert.equal(r.status, 'normal');
});

/* ---------- 3: 워터폴 — 신용카드 → 체크·현금 ---------- */
test('3) 문턱 차감 순서(신용카드 먼저): 총급여 4,000만·신용 400만·체크 1,000만 → 초과분 400만×30% = 1,200,000원', () => {
  const r = C.calculateCard({ gross: 40000000, credit: 4000000, debit: 10000000 });
  assert.equal(r.threshold, 10000000);
  assert.equal(r.cut.creditPart, 4000000);
  assert.equal(r.cut.debitPart, 6000000);
  assert.equal(r.cut.marketPart, 0);
  assert.equal(r.cut.amount, 2400000);       // 400만×15% + 600만×30%
  assert.equal(r.grossDed, 3600000);        // 400만×15% + 1,000만×30%
  assert.equal(r.preLimit, 1200000);
  assert.equal(r.deduction, 1200000);
  assert.equal(r.excess, 4000000);
});

/* ---------- 4: 워터폴 — 신용 → 체크 → 대중교통 ---------- */
test('4) 문턱이 직불·현금까지 차고 남으면 대중교통 40%로: 총급여 4,000만·신용 300만·체크 300만·대중교통 800만 → 남은 400만×40% = 1,600,000원', () => {
  const r = C.calculateCard({ gross: 40000000, credit: 3000000, debit: 3000000, transit: 8000000 });
  assert.equal(r.cut.creditPart, 3000000);
  assert.equal(r.cut.debitPart, 3000000);
  assert.equal(r.cut.marketPart, 4000000);
  assert.equal(r.cut.amount, 2950000);       // 45만 + 90만 + 160만
  assert.equal(r.grossDed, 4550000);        // 45만 + 90만 + 320만
  assert.equal(r.preLimit, 1600000);
  assert.equal(r.deduction, 1600000);
  assert.equal(r.transitDed, 3200000);
});

/* ---------- 5: 기본한도 + 추가한도 캡 ---------- */
test('5) 한도 적용 — 총급여 6,000만·신용 3,000만·체크 1,500만·전통시장 200만·대중교통 100만·문화체육 100만 → 한도 300만+150만 = 4,500,000원', () => {
  const r = C.calculateCard({
    gross: 60000000, credit: 30000000, debit: 15000000, market: 2000000, transit: 1000000, culture: 1000000
  });
  assert.equal(r.threshold, 15000000);
  assert.equal(r.grossDed, 10500000);       // 450만 + 450만 + 80만 + 40만 + 30만
  assert.equal(r.cut.amount, 2250000);      // 1,500만 × 15%
  assert.equal(r.preLimit, 8250000);
  assert.equal(r.baseCap, 3000000);
  assert.equal(r.extraAvail, 1500000);
  assert.equal(r.extraRoom, 1500000);
  assert.equal(r.baseApplied, 3000000);
  assert.equal(r.extraApplied, 1500000);
  assert.equal(r.deduction, 4500000);
  assert.equal(r.capped, true);
  assert.equal(r.status, 'capped');
});

/* ---------- 6: 추가한도 300만원 캡 ---------- */
test('6) 추가한도 300만원 캡 — 전통시장·대중교통·문화체육 공제액 합계 750만이어도 추가는 300만원까지 → 총 6,000,000원', () => {
  const r = C.calculateCard({
    gross: 60000000, credit: 40000000, debit: 10000000,
    market: 10000000, transit: 5000000, culture: 5000000
  });
  assert.equal(r.marketDed, 4000000);
  assert.equal(r.transitDed, 2000000);
  assert.equal(r.cultureDed, 1500000);
  assert.equal(r.extraAvail, 7500000);
  assert.equal(r.extraCap, 3000000);
  assert.equal(r.extraRoom, 3000000);
  assert.equal(r.preLimit, 14250000);       // 1,650만 − 225만
  assert.equal(r.deduction, 6000000);
  assert.equal(r.capped, true);
});

/* ---------- 7: 총급여 7천만원 초과 구간 ---------- */
test('7) 총급여 7,000만원 초과 — 기본한도 250만·추가한도 200만, 문화체육 30% 제외 → 4,100,000원', () => {
  const r = C.calculateCard({
    gross: 80000000, credit: 30000000, debit: 15000000,
    market: 3000000, transit: 1000000, culture: 2000000
  });
  assert.equal(r.lowGross, false);
  assert.equal(r.cultureApplied, 0);
  assert.equal(r.cultureExcluded, true);
  assert.equal(r.threshold, 20000000);
  assert.equal(r.totalUse, 51000000);
  assert.equal(r.grossDed, 10600000);       // 450만+450만+120만+40만 (문화 60만 제외)
  assert.equal(r.cut.amount, 3000000);      // 2,000만 × 15%
  assert.equal(r.preLimit, 7600000);
  assert.equal(r.baseLimit, 2500000);
  assert.equal(r.extraCap, 2000000);
  assert.equal(r.extraAvail, 1600000);      // 120만 + 40만 (문화 제외)
  assert.equal(r.deduction, 4100000);
  assert.equal(r.status, 'capped');
});

/* ---------- 8: 총급여 7천만원 경계 ---------- */
test('8) 총급여 7,000만원 경계 — 70,000,000원은 문화체육 포함(300만 추가한도), 70,000,001원은 문화체육 제외(200만 추가한도)', () => {
  const a = C.calculateCard({ gross: 70000000, credit: 10000000, culture: 20000000 });
  assert.equal(a.lowGross, true);
  assert.equal(a.cultureApplied, 20000000);
  assert.equal(a.cultureExcluded, false);
  assert.equal(a.threshold, 17500000);
  assert.equal(a.grossDed, 7500000);        // 150만 + 600만
  assert.equal(a.cut.amount, 3750000);      // 1,000만×15% + 750만×30%
  assert.equal(a.preLimit, 3750000);
  assert.equal(a.extraCap, 3000000);
  assert.equal(a.extraAvail, 6000000);
  assert.equal(a.extraRoom, 3000000);
  assert.equal(a.extraRoom, 3000000);
  assert.equal(a.baseApplied, 3000000);
  assert.equal(a.extraApplied, 750000);      // 한도 전 공제가능액 375만 − 기본한도 300만
  assert.equal(a.deduction, 3750000);

  const b = C.calculateCard({ gross: 70000001, credit: 20000000, culture: 10000000 });
  assert.equal(b.lowGross, false);
  assert.equal(b.cultureApplied, 0);
  assert.equal(b.cultureExcluded, true);
  assert.equal(b.threshold, 17500000);      // 17,500,000.25 → 원 미만 버림
  assert.equal(b.grossDed, 3000000);        // 신용 2,000만 × 15%만
  assert.equal(b.cut.amount, 2625000);      // 17,500,000 × 15%
  assert.equal(b.preLimit, 375000);
  assert.equal(b.baseCap, 2500000);
  assert.equal(b.deduction, 375000);
  assert.equal(b.status, 'normal');
});

/* ---------- 9: 자녀 수 가산 한도 ---------- */
test('9) 자녀 수 가산 한도 — 7천만 이하: 없음 300만 / 1명 350만 / 2명 이상 400만, 7천만 초과: 250만 / 275만 / 300만', () => {
  const usage = { credit: 30000000, debit: 10000000 };
  assert.equal(C.calculateCard(Object.assign({ gross: 50000000, children: 0 }, usage)).deduction, 3000000);
  assert.equal(C.calculateCard(Object.assign({ gross: 50000000, children: 1 }, usage)).deduction, 3500000);
  assert.equal(C.calculateCard(Object.assign({ gross: 50000000, children: 2 }, usage)).deduction, 4000000);
  assert.equal(C.calculateCard(Object.assign({ gross: 50000000, children: 5 }, usage)).deduction, 4000000);

  const usage2 = { credit: 50000000, debit: 20000000 };
  assert.equal(C.calculateCard(Object.assign({ gross: 80000000, children: 0 }, usage2)).deduction, 2500000);
  assert.equal(C.calculateCard(Object.assign({ gross: 80000000, children: 1 }, usage2)).deduction, 2750000);
  assert.equal(C.calculateCard(Object.assign({ gross: 80000000, children: 2 }, usage2)).deduction, 3000000);
  assert.equal(C.baseLimitOf(50000000, 2), 4000000);
  assert.equal(C.baseLimitOf(80000000, 1), 2750000);
});

/* ---------- 10: 추가공제 부분 적용 ---------- */
test('10) 추가공제 부분 적용 — 총급여 4,000만·신용 2,500만·전통시장 300만·대중교통 100만 → 3,850,000원(추가 850,000)', () => {
  const r = C.calculateCard({ gross: 40000000, credit: 25000000, market: 3000000, transit: 1000000 });
  assert.equal(r.grossDed, 5350000);        // 375만 + 120만 + 40만
  assert.equal(r.cut.amount, 1500000);
  assert.equal(r.preLimit, 3850000);
  assert.equal(r.baseCap, 3000000);
  assert.equal(r.extraRoom, 1600000);
  assert.equal(r.baseApplied, 3000000);
  assert.equal(r.extraApplied, 850000);
  assert.equal(r.deduction, 3850000);
  assert.equal(r.capped, false);
  assert.equal(r.status, 'extra');
});

/* ---------- 11: 문화체육만 사용 ---------- */
test('11) 문화체육 사용분만 — 총급여 3,000만·문화체육 800만(문턱 750만) → 초과 50만×30% = 150,000원', () => {
  const r = C.calculateCard({ gross: 30000000, culture: 8000000 });
  assert.equal(r.threshold, 7500000);
  assert.equal(r.cultureDed, 2400000);
  assert.equal(r.cut.amount, 2250000);      // 750만 × 30%
  assert.equal(r.preLimit, 150000);
  assert.equal(r.deduction, 150000);
  assert.equal(r.status, 'normal');
});

/* ---------- 12: 전통시장만 사용 ---------- */
test('12) 전통시장만 — 총급여 4,000만·신용 1,200만·전통시장 200만 → 초과 400만 중 신용 200만×15% + 전통시장 200만×40% = 1,100,000원', () => {
  const r = C.calculateCard({ gross: 40000000, credit: 12000000, market: 2000000 });
  assert.equal(r.grossDed, 2600000);
  assert.equal(r.cut.amount, 1500000);
  assert.equal(r.preLimit, 1100000);
  assert.equal(r.extraAvail, 800000);
  assert.equal(r.baseApplied, 1100000);
  assert.equal(r.extraApplied, 0);
  assert.equal(r.deduction, 1100000);
});

/* ---------- 13: 원 미만 절사 ---------- */
test('13) 원 미만 절사 — 총급여 45,000,010원·신용 20,000,003원 → 문턱 11,250,002원, 초과 8,750,001×15% = 1,312,500원', () => {
  const r = C.calculateCard({ gross: 45000010, credit: 20000003 });
  assert.equal(r.threshold, 11250002);
  assert.equal(r.excess, 8750001);
  assert.equal(r.preLimit, 1312500);
  assert.equal(r.deduction, 1312500);
});

/* ---------- 14: 월세 세액공제 17% ---------- */
test('14) 월세 세액공제 17% — 총급여 4,500만·연 월세 600만 → 1,020,000원 (지방소득세 포함 참고 1,122,000원)', () => {
  const r = C.calculateRent({ gross: 45000000, annualRent: 6000000 });
  assert.equal(r.rate, 0.17);
  assert.equal(r.bandKey, 'le55');
  assert.equal(r.cappedRent, 6000000);
  assert.equal(r.taxCredit, 1020000);
  assert.equal(r.localTax, 102000);
  assert.equal(r.totalWithLocal, 1122000);
  assert.equal(r.maxCredit, 1700000);
  assert.equal(r.remainingRoom, 4000000);
  assert.equal(r.status, 'applied');
});

/* ---------- 15: 월세 총급여 구간 경계 ---------- */
test('15) 월세 구간 경계 — 5,500만 17%(170만) / 5,500만+1원 15%(150만) / 8,000만 15%(150만) / 8,000만+1원 0원', () => {
  const a = C.calculateRent({ gross: 55000000, annualRent: 10000000 });
  assert.equal(a.rate, 0.17);
  assert.equal(a.taxCredit, 1700000);

  const b = C.calculateRent({ gross: 55000001, annualRent: 10000000 });
  assert.equal(b.rate, 0.15);
  assert.equal(b.bandKey, 'le80');
  assert.equal(b.taxCredit, 1500000);

  const c = C.calculateRent({ gross: 80000000, annualRent: 10000000 });
  assert.equal(c.rate, 0.15);
  assert.equal(c.taxCredit, 1500000);

  const d = C.calculateRent({ gross: 80000001, annualRent: 10000000 });
  assert.equal(d.rate, 0);
  assert.equal(d.incomeQualified, false);
  assert.equal(d.qualified, false);
  assert.equal(d.taxCredit, 0);
  assert.equal(d.status, 'over');
  assert.equal(d.maxCredit, 0);
});

/* ---------- 16: 월세 한도 캡 ---------- */
test('16) 월세 한도 — 연 월세 1,500만 → 1,000만원 한도 적용, 17% 구간 1,700,000원 · 15% 구간 1,500,000원', () => {
  const a = C.calculateRent({ gross: 40000000, annualRent: 15000000 });
  assert.equal(a.cappedRent, 10000000);
  assert.equal(a.rentCapped, true);
  assert.equal(a.remainingRoom, 0);
  assert.equal(a.taxCredit, 1700000);

  const b = C.calculateRent({ gross: 70000000, annualRent: 15000000 });
  assert.equal(b.cappedRent, 10000000);
  assert.equal(b.taxCredit, 1500000);

  const c = C.calculateRent({ gross: 40000000, annualRent: 10000000 });
  assert.equal(c.rentCapped, false);
  assert.equal(c.taxCredit, 1700000);
});

/* ---------- 17: 월세 요건 미충족(무주택 세대주 아님) ---------- */
test('17) 무주택 세대주 요건 미충족(eligible:false) → 0원 · status ineligible · 공제율·한도는 그대로 표시', () => {
  const r = C.calculateRent({ gross: 40000000, annualRent: 6000000, eligible: false });
  assert.equal(r.eligible, false);
  assert.equal(r.incomeQualified, true);
  assert.equal(r.qualified, false);
  assert.equal(r.rate, 0.17);
  assert.equal(r.cappedRent, 6000000);
  assert.equal(r.taxCredit, 0);
  assert.equal(r.localTax, 0);
  assert.equal(r.status, 'ineligible');
});

/* ---------- 18: 0 입력·음수·문자열 방어 ---------- */
test('18) 0·음수·빈 값 방어 — 필수 입력 없으면 null, 음수는 0으로, 숫자 문자열은 허용', () => {
  assert.equal(C.calculateCard({ gross: 0, credit: 5000000 }), null);
  assert.equal(C.calculateCard({ gross: -1000, credit: 5000000 }), null);
  assert.equal(C.calculateCard({ gross: 40000000 }), null);
  assert.equal(C.calculateCard({ gross: 40000000, credit: 0, debit: 0, market: 0, transit: 0, culture: 0 }), null);
  assert.equal(C.calculateCard({ gross: 40000000, credit: -5000000 }), null);
  assert.equal(C.calculateRent({ gross: 40000000 }), null);
  assert.equal(C.calculateRent({ gross: 40000000, annualRent: 0 }), null);
  assert.equal(C.calculateRent({ gross: 0, annualRent: 6000000 }), null);
  assert.equal(C.calculateRent({ gross: 40000000, annualRent: -100 }), null);

  const neg = C.calculateCard({ gross: 40000000, credit: 15000000, debit: -3000000, market: -1 });
  assert.equal(neg.debit, 0);
  assert.equal(neg.market, 0);
  assert.equal(neg.totalUse, 15000000);

  const str = C.calculateCard({ gross: '40000000', credit: '15000000' });
  assert.equal(str.gross, 40000000);
  assert.equal(str.totalUse, 15000000);
  assert.equal(str.deduction, 750000);       // 초과 500만 × 15%

  const junk = C.calculateCard({ gross: '사만원', credit: 15000000 });
  assert.equal(junk, null);
  assert.equal(C.toChildren('abc'), 0);
  assert.equal(C.toChildren(-3), 0);
  assert.equal(C.toChildren(9), 2);
  assert.equal(C.toAmount(undefined), 0);
  assert.equal(C.toAmount(NaN), 0);
  assert.equal(C.toAmount(Infinity), 0);
});

/* ---------- 19: 월세 원 미만 절사 ---------- */
test('19) 월세 원 미만 절사 — 총급여 3,000만·연 월세 5,000,001원(17%) → 850,000원 · 지방소득세 85,000원', () => {
  const r = C.calculateRent({ gross: 30000000, annualRent: 5000001 });
  assert.equal(r.taxCredit, 850000);
  assert.equal(r.localTax, 85000);
  assert.equal(r.totalWithLocal, 935000);
});

/* ---------- 20: 결과 교차 검증 (총급여 6,800만 · 국세청 사례 구조) ---------- */
test('20) 교차 검증 — 총급여 6,800만·신용 3,200만(대중교통 200만 포함)·체크 800만·전통시장 300만·문화체육 100만 → 자녀 0명 5,300,000 / 1명 5,800,000 / 2명 6,300,000원', () => {
  const base = { gross: 68000000, credit: 30000000, debit: 8000000, market: 3000000, transit: 2000000, culture: 1000000 };
  assert.equal(C.calculateCard(Object.assign({ children: 0 }, base)).deduction, 5300000);
  assert.equal(C.calculateCard(Object.assign({ children: 1 }, base)).deduction, 5800000);
  assert.equal(C.calculateCard(Object.assign({ children: 2 }, base)).deduction, 6300000);

  const r0 = C.calculateCard(Object.assign({ children: 0 }, base));
  assert.equal(r0.threshold, 17000000);
  assert.equal(r0.grossDed, 9200000);       // 450만 + 240만 + 120만 + 80만 + 30만
  assert.equal(r0.cut.amount, 2550000);     // 1,700만 × 15%
  assert.equal(r0.extraAvail, 2300000);     // 120만 + 80만 + 30만
  assert.equal(r0.preLimit, 6650000);       // ①~⑤ 합계 920만 − 255만
  assert.equal(r0.baseApplied, 3000000);
  assert.equal(r0.extraApplied, 2300000);
  assert.equal(r0.capped, true);            // 공제가능액 665만 > 한도 300만+230만
  assert.equal(r0.status, 'capped');
});

/* ---------- 결과 출력 ---------- */
console.log('2027 연말정산 카드·월세 공제 계산기 — calc.js 단위 테스트');
console.log('='.repeat(64));
for (const r of results) {
  if (r.ok) {
    console.log('  PASS  ' + r.name);
  } else {
    console.log('  FAIL  ' + r.name);
    console.log('        ' + (r.err && r.err.message ? r.err.message : String(r.err)));
  }
}
console.log('='.repeat(64));
console.log(`결과: ${passed}/${passed + failed} 통과` + (failed ? `, ${failed} 실패` : ' — 100% 통과'));
process.exit(failed ? 1 : 0);
