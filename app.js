/* =========================================================
   2027 연말정산(2026년 귀속) 카드·월세 공제 10초 계산기 — app.js
   순수 브라우저 계산. 서버 전송·개인정보 수집 없음.
   계산 로직은 calc.js(window.YearendCalc)에 분리.
   기준(2027-01-01 확인 · 2026년 귀속):
   · 조세특례제한법 제126조의2 (2026.1.1. 시행, 법률 제21223호)
   · 조세특례제한법 제95조의2 (2026.1.1. 시행)
   ========================================================= */
(function () {
  'use strict';

  var CALC = window.YearendCalc;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var SITE_URL = 'https://ss08089787-netizen.github.io/yearend-tax-check-2027/';
  var STORE_KEY = 'yearend2027-theme';

  /* ---------- formatting ---------- */
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function won(n) { return fmt(n) + '원'; }
  /* 50,000,000 → 5,000만 원, 100,000,000 → 1억 원, 150,000,000 → 1억 5,000만 원 */
  function manwon(n) {
    n = Math.round(Number(n) || 0);
    if (n === 0) return '0원';
    var eok = Math.floor(n / 100000000);
    var man = Math.floor((n % 100000000) / 10000);
    var rest = n % 10000;
    if (rest !== 0) return won(n);
    var parts = [];
    if (eok > 0) parts.push(eok + '억');
    if (man > 0) parts.push(fmt(man) + '만');
    return parts.join(' ') + ' 원';
  }

  /* ---------- amount inputs ---------- */
  function formatAmountInput(input) {
    var raw = input.value;
    var caret = input.selectionStart;
    if (caret === null || caret === undefined) caret = raw.length;
    var digitsBefore = raw.slice(0, caret).replace(/[^\d]/g, '').length;

    var digits = raw.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '').slice(0, 10);
    input.dataset.value = digits;
    var formatted = digits ? Number(digits).toLocaleString('ko-KR') : '';
    input.value = formatted;

    if (document.activeElement === input) {
      var seen = 0, pos = formatted.length;
      if (digitsBefore === 0) {
        pos = 0;
      } else {
        for (var i = 0; i < formatted.length; i++) {
          if (formatted.charCodeAt(i) >= 48 && formatted.charCodeAt(i) <= 57) seen++;
          if (seen >= digitsBefore) { pos = i + 1; break; }
        }
      }
      try { input.setSelectionRange(pos, pos); } catch (e) { /* noop */ }
    }
  }

  function setupAmount(input) {
    if (!input) return;
    input.dataset.value = '';
    input.addEventListener('input', function () { formatAmountInput(input); });
    input.addEventListener('blur', function () { formatAmountInput(input); });
    input.setAmount = function (n) {
      var v = Math.max(0, Math.round(Number(n) || 0));
      var digits = v ? String(v).slice(0, 10) : '';
      input.dataset.value = digits;
      input.value = digits ? v.toLocaleString('ko-KR') : '';
    };
    input.getAmount = function () { return Number(input.dataset.value || 0); };
  }

  /* ---------- 클릭 경로 구분(개인정보 수집 0 · 서버 전송 없음) ----------
     유입 링크에 ?ref=thread_0101 같은 값을 붙이면 CTA(크몽) 링크에
     utm_source / utm_medium / utm_campaign / utm_content 가 자동으로 붙는다.
     값은 이 브라우저의 sessionStorage에만 임시로 남고 어디로도 보내지 않는다. */
  var ATTR_KEY = 'yearend2027-attr-v1';
  var ATTR_CAMPAIGN = 'yearend_tax_2027';
  var REF_MAP = {
    thread_0101: { source: 'threads', medium: 'thread_0101' },
    threads:     { source: 'threads', medium: 'organic' },
    threads_bio: { source: 'threads', medium: 'bio' },
    kin:         { source: 'naver_kin', medium: 'answer' },
    kin_0101:    { source: 'naver_kin', medium: 'answer_0101' },
    slack:       { source: 'slack', medium: 'internal' }
  };

  function cleanParam(v, max) {
    if (!v) return '';
    v = String(v).trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
    return v.slice(0, max || 40);
  }

  function readAttrFromUrl() {
    var q = null;
    try { q = new URLSearchParams(window.location.search); } catch (e) { q = null; }
    if (!q) return null;
    var ref = cleanParam(q.get('ref'), 40);
    var us = cleanParam(q.get('utm_source'), 40);
    var um = cleanParam(q.get('utm_medium'), 40);
    var uc = cleanParam(q.get('utm_campaign'), 40);
    if (!ref && !us && !um && !uc) return null;
    var mapped = ref && REF_MAP[ref] ? REF_MAP[ref] : null;
    return {
      ref: ref,
      source: us || (mapped ? mapped.source : (ref || 'direct')),
      medium: um || (mapped ? mapped.medium : (ref ? 'referral' : 'organic')),
      campaign: uc || ATTR_CAMPAIGN
    };
  }

  function loadAttr() {
    var fresh = readAttrFromUrl();
    if (fresh) {
      try { sessionStorage.setItem(ATTR_KEY, JSON.stringify(fresh)); } catch (e) { /* noop */ }
      return fresh;
    }
    try {
      var saved = JSON.parse(sessionStorage.getItem(ATTR_KEY) || 'null');
      if (saved && (saved.ref || saved.source)) return saved;
    } catch (e) { /* noop */ }
    return { ref: '', source: 'direct', medium: 'organic', campaign: ATTR_CAMPAIGN };
  }

  var CTA_BASE = {
    t7: 'https://www.postype.com/@lacointechnote/post/24091010'
  };

  function applyCtaAttribution() {
    var attr = loadAttr();
    $$('a[data-cta]').forEach(function (a) {
      var id = cleanParam(a.getAttribute('data-cta'), 20);
      var place = cleanParam(a.getAttribute('data-cta-place'), 20) || 'cta';
      if (!id) return;
      var base = CTA_BASE[id] || ('https://kmong.com/gig/' + id);
      a.href = base +
        '?utm_source=' + encodeURIComponent(attr.source) +
        '&utm_medium=' + encodeURIComponent(attr.medium) +
        '&utm_campaign=' + encodeURIComponent(attr.campaign) +
        '&utm_content=' + encodeURIComponent(id + '_' + place);
      a.setAttribute('data-cta-ref', attr.ref || 'direct');
    });
    document.documentElement.setAttribute('data-cta-ref', attr.ref || 'direct');
    document.documentElement.setAttribute('data-cta-source', attr.source);
  }

  /* ---------- theme ---------- */
  var themeToggle = $('#themeToggle');
  function updateThemeBtn() {
    if (!themeToggle) return;
    var dark = document.documentElement.dataset.theme === 'dark';
    themeToggle.setAttribute('aria-label', dark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
    themeToggle.setAttribute('title', dark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
  }
  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(STORE_KEY); } catch (e) { saved = null; }
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = (saved === 'dark' || saved === 'light') ? saved : (prefersDark ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    updateThemeBtn();
    if (themeToggle) {
      themeToggle.addEventListener('click', function () {
        var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem(STORE_KEY, next); } catch (e) { /* noop */ }
        updateThemeBtn();
      });
    }
  }

  /* ---------- tabs ---------- */
  var tabCard = $('#tab-card');
  var tabRent = $('#tab-rent');
  var panelCard = $('#panel-card');
  var panelRent = $('#panel-rent');
  function selectTab(index) {
    var tabs = [tabCard, tabRent];
    var panels = [panelCard, panelRent];
    tabs.forEach(function (t, i) {
      if (!t) return;
      var on = i === index;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (panels[i]) panels[i].hidden = !on;
    });
  }
  function initTabs() {
    var tabs = [tabCard, tabRent];
    tabs.forEach(function (t, i) {
      if (!t) return;
      t.addEventListener('click', function () { selectTab(i); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          var next = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
          selectTab(next);
          tabs[next].focus();
        }
      });
    });
  }

  /* =========================================================
     TAB 1 — 신용카드 등 소득공제 (2026년 귀속)
     ========================================================= */
  var cEls = {
    gross: $('#cGross'), children: $('#cChildren'), credit: $('#cCredit'), debit: $('#cDebit'),
    market: $('#cMarket'), transit: $('#cTransit'), culture: $('#cCulture'),
    badge: $('#cardBadge'), amount: $('#cardDeduction'), sub: $('#cardSub'), pills: $('#cardPills'),
    hint: $('#cardHint'), copyBtn: $('#cardCopyBtn'), copyMsg: $('#cardCopyMsg'),
    bGross: $('#bGross'), bThreshold: $('#bThreshold'), bCredit: $('#bCredit'), bDebit: $('#bDebit'),
    bMarket: $('#bMarket'), bTransit: $('#bTransit'), bCulture: $('#bCulture'), bCut: $('#bCut'), bPre: $('#bPre'),
    bBase: $('#bBase'), bBaseLabel: $('#bBaseLabel'), bExtra: $('#bExtra'), bExtraLabel: $('#bExtraLabel'),
    bDeduction: $('#bDeduction'),
    rowMarket: $('#rowMarket'), rowTransit: $('#rowTransit'), rowCulture: $('#rowCulture')
  };
  var lastCard = null;

  function cardInput() {
    return {
      gross: cEls.gross.getAmount(),
      children: Number(cEls.children.value) || 0,
      credit: cEls.credit.getAmount(),
      debit: cEls.debit.getAmount(),
      market: cEls.market.getAmount(),
      transit: cEls.transit.getAmount(),
      culture: cEls.culture.getAmount()
    };
  }

  function setCardHint(tone, text) {
    if (!cEls.hint) return;
    if (!tone && !text) { cEls.hint.hidden = true; return; }
    cEls.hint.hidden = false;
    cEls.hint.className = 'hintbox' + (tone ? ' ' + tone : '');
    cEls.hint.textContent = text;
  }

  function resetCard() {
    if (!cEls.badge) return;
    cEls.badge.textContent = '입력 대기';
    cEls.badge.className = 'badge badge-idle';
    cEls.amount.textContent = '—';
    cEls.amount.className = 'result-amount is-idle';
    cEls.sub.textContent = '총급여와 카드 사용액을 넣으면 바로 계산돼요.';
    cEls.pills.hidden = true;
    cEls.pills.innerHTML = '';
    ['bGross', 'bThreshold', 'bCredit', 'bDebit', 'bMarket', 'bTransit', 'bCulture', 'bCut', 'bPre', 'bBase', 'bExtra', 'bDeduction'].forEach(function (k) {
      if (cEls[k]) cEls[k].textContent = '—';
    });
    cEls.bBaseLabel.textContent = '기본한도';
    cEls.bExtraLabel.textContent = '추가한도 (전통시장·대중교통·문화체육)';
    cEls.rowMarket.hidden = false;
    cEls.rowTransit.hidden = false;
    cEls.rowCulture.hidden = false;
    cEls.hint.hidden = true;
    lastCard = null;
  }

  var CARD_BADGE = {
    below: '문턱 미달 · 0원',
    capped: '한도 적용',
    extra: '추가공제 반영',
    normal: '기본한도 이내'
  };

  function recalcCard() {
    if (!cEls.gross || !CALC) return;
    var r = CALC.calculateCard(cardInput());
    if (!r) { resetCard(); return; }
    lastCard = r;

    var low = r.lowGross;
    var childrenLabel = r.children >= 2 ? '2명 이상' : r.children + '명';
    var extraItems = '전통시장·대중교통' + (low ? '·문화체육' : '');

    /* --- badge / amount / sub --- */
    if (r.status === 'below') {
      var miss = r.belowThreshold;
      cEls.badge.textContent = miss ? '문턱 미달 · 0원' : '공제 대상 없음 · 0원';
      cEls.badge.className = 'badge badge-warn';
      cEls.amount.textContent = '0원';
      cEls.amount.className = 'result-amount is-warn';
      cEls.sub.innerHTML = miss
        ? '총급여의 25% 문턱 <strong>' + won(r.threshold) + '</strong>보다 카드 사용액 합계가 <strong>' + won(r.thresholdGap) + '</strong> 부족해요.'
        : '문턱은 넘었지만 공제 대상 금액이 없어요. 공제액은 <strong>0원</strong>이에요.';
    } else {
      cEls.badge.textContent = CARD_BADGE[r.status];
      cEls.badge.className = 'badge ' + (r.status === 'capped' ? 'badge-normal' : 'badge-good');
      cEls.amount.textContent = won(r.deduction);
      cEls.amount.className = 'result-amount is-good';
      cEls.sub.innerHTML = '총급여 <strong>' + manwon(r.gross) + '</strong> · 카드 사용 <strong>' + manwon(r.totalUse) +
        '</strong> → 문턱(25%) ' + manwon(r.threshold) + ' 초과분 <strong>' + won(r.excess) + '</strong>에서 계산했어요.';
    }

    /* --- pills --- */
    var pills = [];
    pills.push({ text: '기본한도 ' + manwon(r.baseCap), cls: r.children > 0 ? 'is-good' : '' });
    if (r.extraAvail > 0) pills.push({ text: '추가한도 ' + manwon(r.extraCap), cls: r.extraApplied > 0 ? 'is-good' : '' });
    if (r.children > 0) pills.push({ text: '자녀 ' + childrenLabel + ' 가산', cls: '' });
    pills.push({ text: '공제가능액 ' + won(r.preLimit), cls: '' });
    cEls.pills.hidden = false;
    cEls.pills.innerHTML = pills.map(function (p) {
      return '<span class="pill ' + p.cls + '">' + p.text + '</span>';
    }).join('');

    /* --- breakdown --- */
    cEls.bGross.textContent = won(r.gross);
    cEls.bThreshold.textContent = won(r.threshold);
    cEls.bCredit.textContent = won(r.creditDed);
    cEls.bDebit.textContent = won(r.debitDed);

    cEls.rowMarket.hidden = r.market <= 0;
    cEls.bMarket.textContent = won(r.marketDed);
    cEls.rowTransit.hidden = r.transit <= 0;
    cEls.bTransit.textContent = won(r.transitDed);
    cEls.rowCulture.hidden = r.culture <= 0;
    cEls.bCulture.textContent = r.cultureExcluded ? '제외 (7,000만 원 초과)' : won(r.cultureDed);

    cEls.bCut.textContent = '−' + won(r.cut.amount);
    cEls.bPre.textContent = won(r.preLimit);

    cEls.bBaseLabel.textContent = r.children > 0
      ? '기본한도 (기본 ' + manwon(r.baseLimit) + ' + 자녀 ' + childrenLabel + ' ' + manwon(r.childAdd) + ')'
      : '기본한도 (총급여 ' + (low ? '7,000만 원 이하' : '7,000만 원 초과') + ')';
    cEls.bBase.textContent = won(r.baseCap);

    cEls.bExtraLabel.textContent = '추가한도 (' + extraItems + ' · 최대 ' + manwon(r.extraCap) + ')';
    cEls.bExtra.textContent = won(r.extraApplied);
    cEls.bDeduction.textContent = won(r.deduction);

    /* --- hint --- */
    var tone = 'good', text;
    if (r.status === 'below') {
      tone = 'warn';
      if (r.belowThreshold) {
        text = '아직 문턱 미달이에요. 신용카드 등 사용액 합계 ' + won(r.totalUse) + '이 최저사용금액(총급여의 25%) ' + won(r.threshold) +
          '보다 ' + won(r.thresholdGap) + ' 적어요. 문턱을 넘는 금액부터 공제돼요.';
      } else {
        text = '문턱은 넘었지만 공제 대상 금액이 0원이에요. 총급여 7,000만 원 초과자는 문화체육 사용분(30%)이 공제 대상에서 빠지고, 문턱이 신용카드·체크·전통시장·대중교통 사용분을 모두 차감할 수 있어요.';
      }
    } else if (r.status === 'capped') {
      tone = '';
      text = '한도 적용 — 한도 전 공제가능액 ' + won(r.preLimit) + '이 한도(기본 ' + won(r.baseCap) + ' + 추가 ' + won(r.extraRoom) + ' = ' + won(r.baseCap + r.extraRoom) +
        ')를 넘어 ' + won(r.deduction) + '으로 계산했어요.';
    } else if (r.status === 'extra') {
      tone = 'good';
      text = '기본한도 ' + won(r.baseCap) + '을 넘는 금액 중 추가한도에서 ' + won(r.extraApplied) + '을 더 공제했어요. (' + extraItems + ' 공제액 합계 ' + won(r.extraAvail) + ' · 한도 ' + manwon(r.extraCap) + ')';
    } else {
      tone = 'good';
      text = '공제가능액 ' + won(r.preLimit) + '이 기본한도 ' + won(r.baseCap) + ' 이내라 그대로 소득공제돼요.';
      if (r.children > 0) text += ' 자녀 ' + childrenLabel + ' 가산으로 기본한도가 ' + won(r.baseCap) + '이에요.';
    }
    if (r.cultureExcluded && r.status !== 'below') {
      text += ' 총급여 7,000만 원 초과자는 문화체육 사용분(30%)이 공제 대상에서 빠져요.';
    }
    setCardHint(tone, text);
  }

  function buildCardCopy() {
    if (!lastCard) return null;
    var r = lastCard;
    var lines = [
      '[2027 연말정산(2026년 귀속) 카드·월세 공제 10초 계산기 — 신용카드 등 소득공제]',
      '· 기준: 2026년 귀속 (2027년 1~2월 연말정산) · 조세특례제한법 제126조의2',
      '· 총급여: ' + won(r.gross) + ' / 최저사용금액(25%): ' + won(r.threshold),
      '· 카드 사용액: 신용 ' + won(r.credit) + ' · 체크·현금 ' + won(r.debit) + ' · 전통시장 ' + won(r.market) + ' · 대중교통 ' + won(r.transit) + ' · 문화체육 ' + won(r.culture),
      '· 공제율 곱한 금액(①~⑤): ' + won(r.grossDed) + ' / 최저사용금액 차감(⑥): ' + won(r.cut.amount),
      '· 공제가능액: ' + won(r.preLimit),
      '· 기본한도: ' + won(r.baseCap) + (r.children > 0 ? ' (자녀 ' + (r.children >= 2 ? '2명 이상' : r.children + '명') + ' 가산 ' + won(r.childAdd) + ' 포함)' : ''),
      '· 추가공제: ' + won(r.extraApplied) + ' (한도 ' + won(r.extraCap) + ')',
      '· 예상 신용카드 등 소득공제액: ' + won(r.deduction) + (r.status === 'capped' ? ' (한도 적용)' : ''),
      '· 참고용 추정 · 가족카드·다른 소득공제에 따라 달라질 수 있음',
      SITE_URL
    ];
    return lines.join('\n');
  }

  /* =========================================================
     TAB 2 — 월세 세액공제 (2026년 귀속)
     ========================================================= */
  var rEls = {
    gross: $('#rGross'), rent: $('#rRent'), eligibleRadios: $$('input[name="rentEligible"]'),
    badge: $('#rentBadge'), amount: $('#rentAmount'), sub: $('#rentSub'), pills: $('#rentPills'),
    hint: $('#rentHint'), copyBtn: $('#rentCopyBtn'), copyMsg: $('#rentCopyMsg'),
    b2Gross: $('#b2Gross'), b2Band: $('#b2Band'), b2Rent: $('#b2Rent'), b2Capped: $('#b2Capped'),
    b2Rate: $('#b2Rate'), b2Credit: $('#b2Credit'), b2Local: $('#b2Local')
  };
  var lastRent = null;

  function rentEligible() {
    var checked = rEls.eligibleRadios.filter(function (x) { return x.checked; })[0];
    return !checked || checked.value !== 'no';
  }
  function rentInput() {
    return { gross: rEls.gross.getAmount(), annualRent: rEls.rent.getAmount(), eligible: rentEligible() };
  }

  function setRentHint(tone, text) {
    if (!rEls.hint) return;
    if (!tone && !text) { rEls.hint.hidden = true; return; }
    rEls.hint.hidden = false;
    rEls.hint.className = 'hintbox' + (tone ? ' ' + tone : '');
    rEls.hint.textContent = text;
  }

  function resetRent() {
    if (!rEls.badge) return;
    rEls.badge.textContent = '입력 대기';
    rEls.badge.className = 'badge badge-idle';
    rEls.amount.textContent = '—';
    rEls.amount.className = 'result-amount is-idle';
    rEls.sub.textContent = '총급여와 연간 월세액을 넣으면 바로 계산돼요.';
    rEls.pills.hidden = true;
    rEls.pills.innerHTML = '';
    ['b2Gross', 'b2Band', 'b2Rent', 'b2Capped', 'b2Rate', 'b2Credit', 'b2Local'].forEach(function (k) {
      if (rEls[k]) rEls[k].textContent = '—';
    });
    rEls.hint.hidden = true;
    lastRent = null;
  }

  function rentBandShort(r) {
    if (r.bandKey === 'le55') return '5,500만 원 이하 → 17%';
    if (r.bandKey === 'le80') return '5,500만 초과~8,000만 이하 → 15%';
    return '8,000만 원 초과 → 대상 아님';
  }

  function recalcRent() {
    if (!rEls.gross || !CALC) return;
    var r = CALC.calculateRent(rentInput());
    if (!r) { resetRent(); return; }
    lastRent = r;

    if (r.status === 'applied') {
      rEls.badge.textContent = r.ratePct + '% 구간';
      rEls.badge.className = 'badge ' + (r.bandKey === 'le55' ? 'badge-good' : 'badge-normal');
      rEls.amount.textContent = won(r.taxCredit);
      rEls.amount.className = 'result-amount is-good';
      rEls.sub.innerHTML = '총급여 <strong>' + manwon(r.gross) + '</strong> → 공제율 <strong>' + r.ratePct + '%</strong> · 공제 대상 월세 <strong>' + won(r.cappedRent) + '</strong>';
    } else if (r.status === 'over') {
      rEls.badge.textContent = '총급여 초과 · 대상 아님';
      rEls.badge.className = 'badge badge-bad';
      rEls.amount.textContent = '0원';
      rEls.amount.className = 'result-amount is-bad';
      rEls.sub.innerHTML = '총급여 <strong>' + manwon(r.gross) + '</strong>은 8,000만 원을 넘어 월세 세액공제 <strong>대상이 아니에요</strong>.';
    } else {
      rEls.badge.textContent = '요건 미충족 · 0원';
      rEls.badge.className = 'badge badge-warn';
      rEls.amount.textContent = '0원';
      rEls.amount.className = 'result-amount is-warn';
      rEls.sub.innerHTML = '무주택 세대주·세대원 요건을 충족하지 않으면 월세 세액공제를 받을 수 없어요.';
    }

    /* pills */
    var pills = [];
    if (r.rate > 0) pills.push({ text: '공제율 ' + r.ratePct + '%', cls: r.qualified ? 'is-good' : '' });
    pills.push({ text: '공제 대상 월세 ' + won(r.cappedRent), cls: '' });
    pills.push({ text: '연 한도 1,000만 원', cls: r.rentCapped ? 'is-warn' : '' });
    rEls.pills.hidden = false;
    rEls.pills.innerHTML = pills.map(function (p) {
      return '<span class="pill ' + p.cls + '">' + p.text + '</span>';
    }).join('');

    /* breakdown */
    rEls.b2Gross.textContent = won(r.gross);
    rEls.b2Band.textContent = rentBandShort(r);
    rEls.b2Rent.textContent = won(r.annualRent);
    rEls.b2Capped.textContent = won(r.cappedRent) + (r.rentCapped ? ' (한도)' : '');
    rEls.b2Rate.textContent = r.ratePct ? r.ratePct + '%' : '0%';
    rEls.b2Credit.textContent = won(r.taxCredit);
    rEls.b2Local.textContent = won(r.totalWithLocal);

    /* hint */
    if (r.status === 'applied') {
      var text = '총급여 ' + won(r.gross) + '은 ' + (r.bandKey === 'le55' ? '5,500만 원 이하' : '5,500만 원 초과 8,000만 원 이하') + ' 구간이라 ' + r.ratePct + '%를 적용했어요.';
      if (r.rentCapped) text += ' 월세가 연 한도 1,000만 원을 넘어 1,000만 원까지만 공제돼요.';
      if (r.remainingRoom > 0 && r.annualRent < r.rentLimit) text += ' 남은 한도 ' + won(r.remainingRoom) + '만큼 월세를 더 내면 공제가 늘어나요.';
      text += ' 지방소득세 10%(' + won(r.localTax) + ')를 더하면 세금이 약 ' + won(r.totalWithLocal) + ' 줄어요. 세액공제는 결정세액을 넘을 수 없어요.';
      setRentHint('good', text);
    } else if (r.status === 'over') {
      setRentHint('warn', '월세 세액공제는 총급여 8,000만 원(종합소득금액 7,000만 원) 이하 근로자만 받을 수 있어요. 총급여 8,000만 원을 넘으면 공제액은 0원이에요.');
    } else {
      setRentHint('warn', '주택을 소유했거나 무주택 세대주·세대원 요건에 해당하지 않으면 월세 세액공제는 0원이에요. 요건에 해당한다면 위에서 "무주택 세대주"를 선택해 다시 확인해 보세요.');
    }
  }

  function buildRentCopy() {
    if (!lastRent) return null;
    var r = lastRent;
    var lines = [
      '[2027 연말정산(2026년 귀속) 카드·월세 공제 10초 계산기 — 월세 세액공제]',
      '· 기준: 2026년 귀속 (2027년 1~2월 연말정산) · 조세특례제한법 제95조의2',
      '· 총급여: ' + won(r.gross),
      '· 연간 월세액: ' + won(r.annualRent),
      '· 적용 구간: ' + (r.rate > 0 ? r.ratePct + '%' : '대상 아님'),
      '· 공제 대상 월세액(연 1,000만 원 한도): ' + won(r.cappedRent),
      '· 예상 월세 세액공제액(소득세): ' + won(r.taxCredit),
      '· 지방소득세 10% 포함 참고: ' + won(r.totalWithLocal),
      '· 요건: 2026.12.31 무주택 세대주(세대원) · 85㎡ 이하 또는 기준시가 4억 원 이하 · 전입신고 · 종합소득금액 4,500만/7,000만 원 이하',
      '· 참고용 추정 · 세액공제는 결정세액 한도 · 회사 연말정산 결과 기준',
      SITE_URL
    ];
    return lines.join('\n');
  }

  /* ---------- copy ---------- */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function wireCopy(btn, msgEl, builder, emptyMsg) {
    if (!btn) return;
    btn.addEventListener('click', function () {
      var text = builder();
      if (!text) {
        msgEl.style.color = 'var(--muted)';
        msgEl.textContent = emptyMsg;
        return;
      }
      copyText(text).then(function (ok) {
        if (ok) {
          msgEl.style.color = 'var(--good)';
          msgEl.textContent = '복사됐어요. 카카오톡·메모장에 붙여넣기 하세요.';
          var prev = btn.textContent;
          btn.textContent = '복사됨 ✓';
          setTimeout(function () { btn.textContent = prev; }, 1800);
        } else {
          msgEl.style.color = 'var(--bad)';
          msgEl.textContent = '복사가 안 됐어요. 결과를 길게 눌러 직접 복사해 주세요.';
        }
      });
    });
  }

  /* ---------- gross sync (두 탭의 총급여 칸 동기화) ---------- */
  function syncGross(from, to) {
    if (!from || !to) return;
    var v = from.dataset.value || '';
    if ((to.dataset.value || '') === v) return;
    if (!v) { to.dataset.value = ''; to.value = ''; return; }
    to.setAmount(Number(v));
  }

  /* ---------- deep link ---------- */
  function applyQuery() {
    if (!window.URLSearchParams) return;
    var q = new URLSearchParams(window.location.search);
    var digits = function (v) { return String(v === null || v === undefined ? '' : v).replace(/[^\d]/g, '').slice(0, 10); };

    if (q.get('gross') !== null) {
      cEls.gross.setAmount(Number(digits(q.get('gross')) || 0));
      rEls.gross.setAmount(Number(digits(q.get('gross')) || 0));
    }
    if (q.get('credit') !== null) cEls.credit.setAmount(Number(digits(q.get('credit')) || 0));
    if (q.get('debit') !== null) cEls.debit.setAmount(Number(digits(q.get('debit')) || 0));
    if (q.get('market') !== null) cEls.market.setAmount(Number(digits(q.get('market')) || 0));
    if (q.get('transit') !== null) cEls.transit.setAmount(Number(digits(q.get('transit')) || 0));
    if (q.get('culture') !== null) cEls.culture.setAmount(Number(digits(q.get('culture')) || 0));
    if (q.get('children') !== null && cEls.children.querySelector('option[value="' + digits(q.get('children')) + '"]')) {
      cEls.children.value = digits(q.get('children'));
    }
    if (q.get('rent') !== null) rEls.rent.setAmount(Number(digits(q.get('rent')) || 0));
    if (q.get('eligible') === 'no') {
      rEls.eligibleRadios.forEach(function (x) { x.checked = x.value === 'no'; });
    } else if (q.get('eligible') === 'yes') {
      rEls.eligibleRadios.forEach(function (x) { x.checked = x.value === 'yes'; });
    }
    if (q.get('tab') === 'rent') selectTab(1);

    recalcCard();
    recalcRent();
  }

  /* ---------- init ---------- */
  function init() {
    if (!CALC) return;
    initTheme();
    initTabs();
    applyCtaAttribution();

    [cEls.gross, cEls.credit, cEls.debit, cEls.market, cEls.transit, cEls.culture, rEls.gross, rEls.rent].forEach(setupAmount);

    /* chips */
    $$('.chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = $('#' + btn.dataset.target);
        if (!target || !target.setAmount) return;
        target.setAmount(Number(btn.dataset.value));
        if (target === cEls.gross) syncGross(cEls.gross, rEls.gross);
        if (target === rEls.gross) syncGross(rEls.gross, cEls.gross);
        recalcCard();
        recalcRent();
      });
    });

    /* card tab listeners */
    cEls.gross.addEventListener('input', function () { syncGross(cEls.gross, rEls.gross); recalcRent(); });
    cEls.gross.addEventListener('input', recalcCard);
    cEls.children.addEventListener('change', recalcCard);
    [cEls.credit, cEls.debit, cEls.market, cEls.transit, cEls.culture].forEach(function (el) {
      el.addEventListener('input', recalcCard);
    });

    /* rent tab listeners */
    rEls.gross.addEventListener('input', function () { syncGross(rEls.gross, cEls.gross); recalcCard(); });
    rEls.gross.addEventListener('input', recalcRent);
    rEls.rent.addEventListener('input', recalcRent);
    rEls.eligibleRadios.forEach(function (x) { x.addEventListener('change', recalcRent); });

    wireCopy(cEls.copyBtn, cEls.copyMsg, buildCardCopy, '먼저 총급여와 카드 사용액을 입력해 주세요.');
    wireCopy(rEls.copyBtn, rEls.copyMsg, buildRentCopy, '먼저 총급여와 연간 월세액을 입력해 주세요.');

    resetCard();
    resetRent();
    applyQuery();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
