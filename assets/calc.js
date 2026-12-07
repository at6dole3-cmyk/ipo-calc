/* 공모주 청약 계산기 — 계산 로직 (브라우저 + node 공용)
   모든 결과는 입력 조건에 따른 추정치입니다. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ---------- 기본 유틸 ---------- */
  function roundHalfUp(x) {
    return Math.floor(x + 0.5 + 1e-9);
  }
  function floorTo(v, step) {
    if (!step || step <= 0) return Math.floor(v + 1e-9);
    return Math.floor(v / step + 1e-9) * step;
  }
  var PERCENT = 100;

  /* 한국 주식 호가단위(원) */
  function tickSize(p) {
    if (p < 2000) return 1;
    if (p < 5000) return 5;
    if (p < 20000) return 10;
    if (p < 50000) return 50;
    if (p < 200000) return 100;
    if (p < 500000) return 500;
    return 1000;
  }
  function ceilTick(p) {
    if (!(p > 0)) return 0;
    var t = tickSize(p);
    return Math.ceil(p / t - 1e-9) * t;
  }

  /* ---------- 1. 증거금 · 배정 ---------- */
  function depositFor(shares, price, depositPct) {
    return Math.round((shares || 0) * (price || 0) * (depositPct || 0) / PERCENT);
  }

  function sharesForCash(cash, price, depositPct, minUnit) {
    var unit = Math.max(1, Math.round(minUnit || 1));
    var perShare = (price || 0) * (depositPct || 0) / PERCENT;
    if (!(cash > 0) || !(perShare > 0)) return 0;
    return floorTo(cash / perShare, unit);
  }

  /* 비례배정 = 내 청약 주수 × (1 - 균등비중) ÷ 경쟁률 */
  function propShares(shares, ratio, equalPct) {
    var w = 1 - (equalPct || 0) / PERCENT;
    if (!(ratio > 0) || w <= 0) return 0;
    return (shares || 0) * w / ratio;
  }

  function allocation(o) {
    var shares = o.shares || 0, price = o.price || 0;
    var equalEst = o.equalEst || 0, equalPct = o.equalPct == null ? 50 : o.equalPct;
    var ratio = o.ratio || 0, minUnit = o.minUnit || 1, depositPct = o.depositPct == null ? 50 : o.depositPct;

    var propExact = propShares(shares, ratio, equalPct);
    var propRounded = roundHalfUp(propExact);
    var propFloor = Math.floor(propExact + 1e-9);

    var totalExact = equalEst + propExact;
    var totalRounded = Math.min(roundHalfUp(totalExact), shares);
    var totalFloor = Math.min(Math.floor(equalEst) + propFloor, shares);

    var deposit = depositFor(shares, price, depositPct);
    var allocCost = Math.round(totalRounded * price);
    var refund = Math.max(0, deposit - allocCost);

    return {
      shares: shares,
      deposit: deposit,
      subscriptionAmount: Math.round(shares * price),
      propExact: propExact,
      propRounded: propRounded,
      propFloor: propFloor,
      equalEst: equalEst,
      totalExact: totalExact,
      totalRounded: totalRounded,
      totalFloor: totalFloor,
      allocCost: allocCost,
      refund: refund,
      hasNext: 1
    };
  }

  /* 한 주 더 받기 위한 추가 청약(추가납입 경계선) */
  function nextThreshold(o) {
    var shares = o.shares || 0, ratio = o.ratio || 0;
    var equalEst = o.equalEst || 0, equalPct = o.equalPct == null ? 50 : o.equalPct;
    var minUnit = Math.max(1, Math.round(o.minUnit || 1));
    var price = o.price || 0, depositPct = o.depositPct == null ? 50 : o.depositPct;

    var w = 1 - equalPct / PERCENT;
    if (!(ratio > 0) || w <= 0 || shares <= 0) return null;

    var value = equalEst + propShares(shares, ratio, equalPct);
    var total = Math.min(roundHalfUp(value), shares);
    var target = total + 1;

    var need = (target - 0.5 - equalEst) * ratio / w;  /* 필요 청약 주수(소수) */
    var needStep = Math.ceil((need - 1e-9) / minUnit) * minUnit;
    if (needStep <= shares) needStep = shares + minUnit;

    var extraShares = needStep - shares;
    return {
      currentTotal: total,
      totalSharesNeeded: needStep,
      extraShares: extraShares,
      extraDeposit: depositFor(extraShares, price, depositPct),
      progress: Math.max(0, Math.min(1, value - (total - 0.5)))
    };
  }

  /* ---------- 2. 손익분기 · 수익률 ---------- */
  function breakEven(o) {
    var shares = o.shares || 0, price = o.price || 0;
    if (shares <= 0) return null;
    var r = (o.sellRatePct || 0) / PERCENT;
    var basis = price * shares + (o.fee || 0);
    if (r >= 1) return null;
    var raw = basis / (shares * (1 - r));
    return {
      raw: raw,
      price: ceilTick(raw),
      basis: basis,
      premiumPct: price > 0 ? (raw / price - 1) * PERCENT : 0
    };
  }

  function scenarios(o) {
    var shares = o.shares || 0, price = o.price || 0, fee = o.fee || 0;
    var r = (o.sellRatePct || 0) / PERCENT;
    var basis = price * shares + fee;
    return (o.ups || []).map(function (up) {
      var sell = ceilTick(price * (1 + up / PERCENT));
      var gross = sell * shares;
      var sellCost = gross * r;
      var net = gross - sellCost - basis;
      return {
        up: up,
        sell: sell,
        gross: gross,
        sellCost: sellCost,
        net: net,
        roi: basis > 0 ? (net / basis) * PERCENT : 0
      };
    });
  }

  /* ---------- 3. 자금 회전 ---------- */
  var DAY = 86400000;
  function parseDate(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
    if (!m) return null;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY;
  }
  function dayDiff(from, to) {  /* to - from (일) */
    var a = parseDate(from), b = parseDate(to);
    if (a == null || b == null) return null;
    return Math.round(b - a);
  }

  function sideMoney(cash, side, depositPct, ratio, equalEst) {
    var shares = sharesForCash(cash, side.price, depositPct, side.minUnit);
    var alloc = allocation({
      shares: shares, price: side.price, depositPct: depositPct,
      ratio: ratio, equalEst: equalEst, equalPct: 50, minUnit: side.minUnit
    });
    return {
      cash: cash,
      shares: shares,
      deposit: alloc.deposit,
      allocCost: alloc.allocCost,
      refund: alloc.refund,
      totalShares: alloc.totalRounded,
      spare: Math.max(0, cash - alloc.deposit),
      minDeposit: depositFor(side.minUnit, side.price, depositPct),
      ok: shares > 0
    };
  }

  function planTurnover(o) {
    var cash = o.cash || 0;
    var depositPct = o.depositPct == null ? 50 : o.depositPct;
    var ratio = o.ratio || 0;
    var equalEst = o.equalEst == null ? 1 : o.equalEst;
    var splitPct = o.splitPct == null ? 50 : o.splitPct;
    var a = o.a, b = o.b;

    var gap = dayDiff(a.refund, b.end);   /* A 환불일 → B 마감일 */
    var mode;                              /* 'chain' | 'edge' | 'overlap' | 'unknown' */
    if (gap == null) mode = "unknown";
    else if (gap > 0) mode = "chain";
    else if (gap === 0) mode = "edge";
    else mode = "overlap";

    var res = { mode: mode, gap: gap, a: null, b: null, needBoth: 0, feasible: true };

    if (mode === "chain") {
      res.a = sideMoney(cash, a, depositPct, ratio, equalEst);
      res.b = sideMoney(res.a.refund + res.a.spare, b, depositPct, ratio, equalEst);
      res.needBoth = res.a.minDeposit;
      res.feasible = res.a.ok && res.b.ok;
    } else {
      var aCash = Math.round(cash * splitPct / PERCENT);
      var bCash = cash - aCash;
      res.a = sideMoney(aCash, a, depositPct, ratio, equalEst);
      res.b = sideMoney(bCash, b, depositPct, ratio, equalEst);
      res.splitPct = splitPct;
      res.needBoth = depositFor(a.minUnit, a.price, depositPct) + depositFor(b.minUnit, b.price, depositPct);
      res.feasible = res.a.ok && res.b.ok;
    }
    res.totalDeposit = (res.a ? res.a.deposit : 0) + (res.b ? res.b.deposit : 0);
    res.leftover = cash - res.totalDeposit;
    return res;
  }

  /* ---------- 이번 주 실제 일정(2026-12-07 기준, 희망 공모가 상단 예시) ---------- */
  var PRESETS = [
    {
      label: "이번 주 ① 마더스제약 → 데스틴파워",
      note: "마더스제약 12/8~9 청약 · 12/11 환불 → 데스틴파워 12/11·14 청약. 환불금으로 이어 탈 수 있는 대표 사례입니다.",
      a: { name: "마더스제약", price: 14500, minUnit: 10, start: "2026-12-08", end: "2026-12-09", refund: "2026-12-11" },
      b: { name: "데스틴파워", price: 11000, minUnit: 10, start: "2026-12-11", end: "2026-12-14", refund: "2026-12-16" }
    },
    {
      label: "이번 주 ② 마더스제약 → 다비오",
      note: "다비오는 12/9~10 청약이라 마더스제약 환불일(12/11)보다 마감이 앞섭니다. 자금을 나눠 넣어야 합니다.",
      a: { name: "마더스제약", price: 14500, minUnit: 10, start: "2026-12-08", end: "2026-12-09", refund: "2026-12-11" },
      b: { name: "다비오", price: 16600, minUnit: 10, start: "2026-12-09", end: "2026-12-10", refund: "2026-12-14" }
    },
    {
      label: "이번 주 ③ 다비오 → 데스틴파워",
      note: "다비오 환불일(12/14)이 데스틴파워 마감일(12/14)과 같은 날이라, 같은 돈을 그대로 쓰기는 어렵습니다.",
      a: { name: "다비오", price: 16600, minUnit: 10, start: "2026-12-09", end: "2026-12-10", refund: "2026-12-14" },
      b: { name: "데스틴파워", price: 11000, minUnit: 10, start: "2026-12-11", end: "2026-12-14", refund: "2026-12-16" }
    }
  ];

  /* ---------- 표시 유틸 ---------- */
  function won(n) {
    var v = Math.round(n || 0);
    return v.toLocaleString("ko-KR");
  }
  function shortWon(n) {
    var v = Math.round(n || 0);
    if (Math.abs(v) >= 100000000) {
      var eok = v / 100000000;
      return (Math.round(eok * 100) / 100).toLocaleString("ko-KR") + "억 원";
    }
    if (Math.abs(v) >= 10000) {
      var man = v / 10000;
      return (Math.round(man * 10) / 10).toLocaleString("ko-KR") + "만 원";
    }
    return v.toLocaleString("ko-KR") + "원";
  }
  function shares(n) {
    var v = Math.round((n || 0) * 10) / 10;
    return v.toLocaleString("ko-KR") + "주";
  }

  return {
    roundHalfUp: roundHalfUp,
    floorTo: floorTo,
    tickSize: tickSize,
    ceilTick: ceilTick,
    depositFor: depositFor,
    sharesForCash: sharesForCash,
    propShares: propShares,
    allocation: allocation,
    nextThreshold: nextThreshold,
    breakEven: breakEven,
    scenarios: scenarios,
    dayDiff: dayDiff,
    planTurnover: planTurnover,
    PRESETS: PRESETS,
    won: won,
    shortWon: shortWon,
    shares: shares
  };
});
