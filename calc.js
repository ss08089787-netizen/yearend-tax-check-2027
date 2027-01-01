/* =========================================================
   2027 연말정산(2026년 귀속) 카드·월세 공제 10초 계산기 — calc.js
   순수 계산 로직 (브라우저 + Node.js 공용, 의존성 0)
   기준일: 2027-01-01 확인 · 2026년 귀속(2027년 1~2월 연말정산) 적용 법령

   근거:
   · 조세특례제한법 제126조의2(신용카드 등 사용금액에 대한 소득공제)
     [시행 2026.1.1.] [법률 제21223호, 2025.12.23. 일부개정]
     - ① 최저사용금액 = 총급여액의 25% (2028.12.31까지 사용분)
     - ② 제1호 전통시장 40% · 제2호 대중교통 40% · 제3호 문화체육 30%(총급여 7천만원 이하만)
       · 제4호 직불·현금영수증 30% · 제5호 신용카드 15%
       · 제6호 최저사용금액 차감(신용카드 → 직불·현금(+문화체육) → 전통시장·대중교통 순)
     - ⑩ 기본한도: 총급여 7천만원 이하 300만원 / 초과 250만원
       자녀등 1명 350만(초과 275만) · 2명 이상 400만(초과 300만) — 2026.1.1. 이후 사용분부터
     - ⑪ 추가한도: 전통시장·대중교통(+총급여 7천만원 이하자는 문화체육)
       공제액 합계 중 300만원(총급여 7천만원 초과는 200만원) 한도
   · 조세특례제한법 제95조의2(월세액에 대한 세액공제) [시행 2026.1.1.]
     - 총급여 8천만원 이하(종합소득금액 7천만원 초과자 제외) 무주택 세대주 등
     - 월세액의 15%, 총급여 5,500만원 이하(종합소득금액 4,500만원 초과자 제외)는 17%
     - 월세액 연 1,000만원 초과분은 없는 것으로 봄(세대주·배우자 합산)
   · 국세청 「연말정산 종합 안내」(신용카드 등 / 월세액 세액공제), 2027-01-01 확인
   · 2027년 귀속(2028년 초 연말정산)부터 달라지는 점은 이 계산기에 반영하지 않고
     안내 문구로만 표시: 대중교통 40% 폐지, 추가한도 200만/100만, 문화체육 소득 제한 폐지,
     월세 한도 1,400만원·청년 17%(2027.1.1. 지급분부터)
   ========================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.YearendCalc = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ---------- 2026년 귀속 신용카드 등 소득공제 ---------- */
  var THRESHOLD_RATE = 0.25;            // 조특법 제126조의2 ① 최저사용금액 = 총급여의 25%
  var GROSS_SPLIT = 70000000;           // 7천만원 이하 / 초과 구간 경계
  var RATES = {
    credit: 0.15,                       // ②5 신용카드사용분
    debit: 0.30,                        // ②4 직불카드등사용분(체크·현금영수증·직불·선불)
    market: 0.40,                       // ②1 전통시장사용분
    transit: 0.40,                      // ②2 대중교통이용분
    culture: 0.30                       // ②3 문화체육사용분(총급여 7천만원 이하만)
  };
  var BASE_LIMIT_LOW = 3000000;         // ⑩ 총급여 7천만원 이하
  var BASE_LIMIT_HIGH = 2500000;        // ⑩ 총급여 7천만원 초과
  var CHILD_ADD_LOW = 500000;           // ⑩1 자녀등 1명당 50만원(최대 2명 = 100만원)
  var CHILD_ADD_HIGH = 250000;          // ⑩2 자녀등 1명당 25만원(최대 2명 = 50만원)
  var EXTRA_LIMIT_LOW = 3000000;        // ⑪1 7천만원 이하: 전통시장+대중교통+문화체육
  var EXTRA_LIMIT_HIGH = 2000000;       // ⑪1 7천만원 초과: 전통시장+대중교통
  var MAX_CHILDREN_COUNT = 2;           // 2명 이상은 같은 한도

  /* ---------- 2026년 귀속 월세액 세액공제 ---------- */
  var RENT_GROSS_CAP = 80000000;        // 총급여 8천만원 이하
  var RENT_BAND_SPLIT = 55000000;       // 총급여 5,500만원 이하 → 17%
  var RENT_RATE_HIGH = 0.17;
  var RENT_RATE_BASE = 0.15;
  var RENT_LIMIT = 10000000;            // 월세액 연 1,000만원 한도
  var LOCAL_TAX_RATE = 0.10;            // 개인지방소득세 = 소득세의 10% (참고 표시용)

  function floorWon(x) { return Math.floor(x + 1e-6); }

  /* 금액 입력 방어: 유한한 수가 아니거나 음수면 0, 원 미만은 버림 */
  function toAmount(v) {
    var n = typeof v === 'number' ? v : Number(String(v === null || v === undefined ? '' : v).replace(/[^\d.\-]/g, ''));
    if (!isFinite(n) || n <= 0) return 0;
    return Math.floor(n);
  }

  /* 자녀등 수: 0 / 1 / 2(2명 이상) */
  function toChildren(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return 0;
    n = Math.floor(n);
    return n > MAX_CHILDREN_COUNT ? MAX_CHILDREN_COUNT : n;
  }

  function baseLimitOf(gross, children) {
    var low = gross <= GROSS_SPLIT;
    var base = low ? BASE_LIMIT_LOW : BASE_LIMIT_HIGH;
    var add = low ? CHILD_ADD_LOW : CHILD_ADD_HIGH;
    return base + add * children;
  }

  /**
   * 2026년 귀속 신용카드 등 사용금액 소득공제
   * @param {object} o
   *   o.gross    총급여(세전, 비과세 제외)
   *   o.credit   신용카드 사용액(전통시장·대중교통·문화체육 제외)
   *   o.debit    체크카드·현금영수증 등 사용액(전통시장·대중교통·문화체육 제외)
   *   o.market   전통시장 사용액(결제수단 무관)
   *   o.transit  대중교통 사용액(결제수단 무관)
   *   o.culture  문화체육 사용액(결제수단 무관 · 총급여 7천만원 이하만)
   *   o.children 기본공제 대상 자녀 수(0/1/2)
   * @returns {object|null} 총급여 또는 사용액이 없으면 null
   */
  function calculateCard(o) {
    o = o || {};
    var gross = toAmount(o.gross);
    if (gross <= 0) return null;

    var credit = toAmount(o.credit);
    var debit = toAmount(o.debit);
    var market = toAmount(o.market);
    var transit = toAmount(o.transit);
    var cultureInput = toAmount(o.culture);
    var totalUse = credit + debit + market + transit + cultureInput;
    if (totalUse <= 0) return null;

    var children = toChildren(o.children);
    var low = gross <= GROSS_SPLIT;

    /* 총급여 7천만원 초과자는 문화체육 사용분이 공제 대상에서 빠진다 */
    var culture = low ? cultureInput : 0;
    var cultureExcluded = !low && cultureInput > 0;

    var threshold = Math.floor(gross * THRESHOLD_RATE);       // 최저사용금액(⑥)

    /* ①~⑤ 공제율을 곱한 합계 */
    var creditDed = credit * RATES.credit;
    var debitDed = debit * RATES.debit;
    var marketDed = market * RATES.market;
    var transitDed = transit * RATES.transit;
    var cultureDed = culture * RATES.culture;
    var grossDed = creditDed + debitDed + marketDed + transitDed + cultureDed;

    /* ⑥ 최저사용금액만큼 낮은 공제율 순서로 차감: 신용카드 → 직불·현금(+문화체육) → 전통시장·대중교통 */
    var rem = threshold;
    var s1 = Math.min(rem, credit); rem -= s1;                 // 신용카드 15%
    var s2 = Math.min(rem, debit + culture); rem -= s2;        // 체크·현금 + 문화체육 30%
    var s3 = Math.min(rem, market + transit); rem -= s3;       // 전통시장 + 대중교통 40%
    var cutCredit = s1 * RATES.credit;
    var cutDebit = s2 * RATES.debit;
    var cutMarket = s3 * RATES.market;
    var cut = cutCredit + cutDebit + cutMarket;

    var preLimit = Math.max(0, floorWon(grossDed - cut));     // ①~⑤ − ⑥

    /* ⑩ 기본한도 (+ 자녀등 가산) */
    var baseLimit = low ? BASE_LIMIT_LOW : BASE_LIMIT_HIGH;
    var childAdd = baseLimitOf(gross, children) - baseLimit;
    var baseCap = baseLimit + childAdd;

    /* ⑪ 추가한도: 전통시장·대중교통(+7천만원 이하 문화체육) 공제액 합계, 300만/200만 한도 */
    var extraCap = low ? EXTRA_LIMIT_LOW : EXTRA_LIMIT_HIGH;
    var extraAvailRaw = marketDed + transitDed + cultureDed;
    var extraRoom = Math.min(floorWon(extraAvailRaw), extraCap);

    var baseApplied = Math.min(preLimit, baseCap);
    var extraApplied = Math.min(Math.max(preLimit - baseCap, 0), extraRoom);
    var deduction = baseApplied + extraApplied;

    var belowThreshold = totalUse <= threshold;
    var capped = preLimit > deduction;
    var status;
    if (belowThreshold || deduction === 0) status = 'below';
    else if (capped) status = 'capped';
    else if (extraApplied > 0) status = 'extra';
    else status = 'normal';

    return {
      gross: gross,
      children: children,
      lowGross: low,
      credit: credit,
      debit: debit,
      market: market,
      transit: transit,
      culture: cultureInput,
      cultureApplied: culture,
      cultureExcluded: cultureExcluded,
      totalUse: totalUse,
      threshold: threshold,
      thresholdGap: Math.max(threshold - totalUse, 0),
      excess: Math.max(totalUse - threshold, 0),
      belowThreshold: belowThreshold,
      creditDed: floorWon(creditDed),
      debitDed: floorWon(debitDed),
      marketDed: floorWon(marketDed),
      transitDed: floorWon(transitDed),
      cultureDed: floorWon(cultureDed),
      grossDed: floorWon(grossDed),
      cut: {
        creditPart: floorWon(s1),
        debitPart: floorWon(s2),
        marketPart: floorWon(s3),
        amount: floorWon(cut)
      },
      preLimit: preLimit,
      baseLimit: baseLimit,
      childAdd: childAdd,
      baseCap: baseCap,
      extraCap: extraCap,
      extraAvail: floorWon(extraAvailRaw),
      extraRoom: extraRoom,
      baseApplied: baseApplied,
      extraApplied: extraApplied,
      deduction: deduction,
      capped: capped,
      status: status
    };
  }

  /**
   * 2026년 귀속 월세액 세액공제
   * @param {object} o
   *   o.gross       총급여
   *   o.annualRent  2026년 1~12월 월세 지급액 합계
   *   o.eligible    무주택 세대주(또는 요건 갖춘 세대원) 여부 — false면 대상 아님
   * @returns {object|null} 총급여 또는 월세액이 없으면 null
   */
  function calculateRent(o) {
    o = o || {};
    var gross = toAmount(o.gross);
    if (gross <= 0) return null;
    var rent = toAmount(o.annualRent);
    if (rent <= 0) return null;
    var eligible = o.eligible !== false;

    var incomeQualified = gross <= RENT_GROSS_CAP;
    var rate = 0;
    var bandKey, bandLabel;
    if (gross <= RENT_BAND_SPLIT) {
      rate = RENT_RATE_HIGH;
      bandKey = 'le55';
      bandLabel = '총급여 5,500만 원 이하 → 17%';
    } else if (incomeQualified) {
      rate = RENT_RATE_BASE;
      bandKey = 'le80';
      bandLabel = '총급여 5,500만 원 초과 ~ 8,000만 원 이하 → 15%';
    } else {
      bandKey = 'over';
      bandLabel = '총급여 8,000만 원 초과 → 대상 아님';
    }

    var qualified = incomeQualified && eligible;
    var cappedRent = Math.min(rent, RENT_LIMIT);
    var taxCredit = qualified ? floorWon(cappedRent * rate) : 0;
    var localTax = qualified ? floorWon(taxCredit * LOCAL_TAX_RATE) : 0;
    var maxCredit = incomeQualified ? floorWon(RENT_LIMIT * rate) : 0;

    var status;
    if (qualified) status = 'applied';
    else if (!incomeQualified) status = 'over';
    else status = 'ineligible';

    return {
      gross: gross,
      annualRent: rent,
      eligible: eligible,
      incomeQualified: incomeQualified,
      qualified: qualified,
      rate: rate,
      ratePct: Math.round(rate * 100),
      bandKey: bandKey,
      bandLabel: bandLabel,
      rentLimit: RENT_LIMIT,
      cappedRent: cappedRent,
      rentCapped: rent > RENT_LIMIT,
      remainingRoom: Math.max(RENT_LIMIT - cappedRent, 0),
      maxCredit: maxCredit,
      taxCredit: taxCredit,
      localTax: localTax,
      totalWithLocal: taxCredit + localTax,
      status: status
    };
  }

  return {
    THRESHOLD_RATE: THRESHOLD_RATE,
    GROSS_SPLIT: GROSS_SPLIT,
    RATES: RATES,
    BASE_LIMIT_LOW: BASE_LIMIT_LOW,
    BASE_LIMIT_HIGH: BASE_LIMIT_HIGH,
    CHILD_ADD_LOW: CHILD_ADD_LOW,
    CHILD_ADD_HIGH: CHILD_ADD_HIGH,
    EXTRA_LIMIT_LOW: EXTRA_LIMIT_LOW,
    EXTRA_LIMIT_HIGH: EXTRA_LIMIT_HIGH,
    RENT_GROSS_CAP: RENT_GROSS_CAP,
    RENT_BAND_SPLIT: RENT_BAND_SPLIT,
    RENT_RATE_HIGH: RENT_RATE_HIGH,
    RENT_RATE_BASE: RENT_RATE_BASE,
    RENT_LIMIT: RENT_LIMIT,
    LOCAL_TAX_RATE: LOCAL_TAX_RATE,
    floorWon: floorWon,
    toAmount: toAmount,
    toChildren: toChildren,
    baseLimitOf: baseLimitOf,
    calculateCard: calculateCard,
    calculateRent: calculateRent
  };
});
