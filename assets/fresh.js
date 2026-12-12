/* 공모주 청약 정보 — 상단 3분류 요약 데이터 (이번 주 청약 · 마감 임박 · 다음 주 예정)
   ─────────────────────────────────────────────────────────────
   ipo-info.js의 calendar(청약시작·청약마감·상장·철회) 날짜와 calc.js의 STOCKS만 보고
   오늘 날짜 기준으로 종목을 나눈다. 새벽 03:00 자동 최신화가 calendar·stocks 날짜를
   갱신하면 코드를 고치지 않아도 화면 분류가 그대로 따라간다.

   계산 규칙
     이번 주 청약   청약이 지금 진행 중이거나, 이번 주(월~일) 안에 청약이 시작되는 종목
     마감 임박      청약 마감일이 오늘~내일이거나 상장일이 오늘~내일인 종목
     다음 주 예정   다음 주(월~일)에 청약이 시작되는 종목
     철회 종목은 어디에도 넣지 않는다.
   ───────────────────────────────────────────────────────────── */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Fresh = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DAY = 86400000;

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function toMs(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso == null ? "" : iso));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function toIso(ms) {
    var d = new Date(ms);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }
  function addDays(iso, n) {
    var ms = toMs(iso);
    return ms == null ? null : toIso(ms + n * DAY);
  }
  function diffDays(fromIso, toIsoStr) {
    var a = toMs(fromIso), b = toMs(toIsoStr);
    return (a == null || b == null) ? null : Math.round((b - a) / DAY);
  }
  function mondayOf(iso) {
    var ms = toMs(iso);
    if (ms == null) return null;
    var dow = new Date(ms).getUTCDay();
    return toIso(ms + (dow === 0 ? -6 : 1 - dow) * DAY);
  }
  function md(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? (+m[2]) + "/" + (+m[3]) : "";
  }
  function num(n) {
    var v = String(Math.round(Number(n) || 0));
    var out = "";
    for (var i = 0; i < v.length; i++) {
      var left = v.length - i;
      out += v.charAt(i);
      if (left > 1 && (left - 1) % 3 === 0) out += ",";
    }
    return (v.charAt(0) === "-" ? out.replace(/^-,/, "-") : out);
  }

  /* 캘린더를 종목 단위로 묶는다 (이름 기준). 같은 이름의 여러 일정이 한 종목이 된다. */
  function collect(info) {
    var cal = (info && info.calendar) || [];
    var out = [], byName = {};
    cal.forEach(function (ev) {
      var name = String(ev.name == null ? "" : ev.name).trim();
      if (!name) return;
      var m = byName[name];
      if (!m) {
        m = byName[name] = {
          key: name, name: name, id: null,
          subStart: null, subEnd: null, listingDate: null,
          subNote: "", listingNote: "", withdrawn: false
        };
        out.push(m);
      }
      if (ev.id) m.id = ev.id;
      if (ev.kind === "청약시작") {
        if (!m.subStart || ev.date < m.subStart) m.subStart = ev.date;
        if (ev.note) m.subNote = ev.note;
      } else if (ev.kind === "청약마감") {
        if (!m.subEnd || ev.date > m.subEnd) m.subEnd = ev.date;
      } else if (ev.kind === "상장") {
        if (!m.listingDate || ev.date < m.listingDate) m.listingDate = ev.date;
        if (ev.note) m.listingNote = ev.note;
      } else if (ev.kind === "철회") {
        m.withdrawn = true;
      }
    });
    return out;
  }

  function priceText(info, stock) {
    if (info && typeof info.confirmed === "number" && info.confirmed > 0) {
      return "공모가 " + num(info.confirmed) + "원";
    }
    if (info && info.band) return "희망 " + info.band;
    if (stock && stock.band) return "희망 " + stock.band + "원";
    return "";
  }

  /* 청약 상태: open(진행 중) · upcoming(예정) · closed(마감) · none */
  function phaseOf(it, today) {
    if (it.subStart && it.subEnd) {
      if (today < it.subStart) return "upcoming";
      if (today > it.subEnd) return "closed";
      return "open";
    }
    if (it.subEnd) return today > it.subEnd ? "closed" : "open";
    return "none";
  }

  function statusOf(it, today) {
    var ph = phaseOf(it, today);
    if (ph === "open") {
      var left = diffDays(today, it.subEnd);
      return "청약 중 · " + (left === 0 ? "오늘 16:00 마감" : md(it.subEnd) + " 마감 · D-" + left);
    }
    if (ph === "upcoming") {
      var wait = diffDays(today, it.subStart);
      return md(it.subStart) + " 청약 시작" + (wait <= 7 ? " · D-" + wait : "");
    }
    if (ph === "closed" && it.listingDate && it.listingDate >= today) {
      var toList = diffDays(today, it.listingDate);
      return md(it.listingDate) + " 상장" + (toList <= 7 ? " · D-" + toList : "");
    }
    if (it.listingDate && it.listingDate >= today) return md(it.listingDate) + " 상장";
    return "";
  }

  /* 급한 정도: 0 = 오늘, 1 = 내일, null = 해당 없음 */
  function urgencyOf(it, today) {
    var best = null;
    if (it.subEnd) {
      var left = diffDays(today, it.subEnd);
      if (left != null && left >= 0 && left <= 1) best = left;
    }
    if (it.listingDate) {
      var toList = diffDays(today, it.listingDate);
      if (toList != null && toList >= 0 && toList <= 1 && (best == null || toList < best)) best = toList;
    }
    return best;
  }

  function sortKey(it, today) {
    var ph = phaseOf(it, today);
    if (ph === "open") return it.subEnd;
    if (ph === "upcoming") return it.subStart;
    if (it.listingDate) return it.listingDate;
    return "9999-12-31";
  }

  /**
   * @param {object} info   window.IPO_INFO (calendar · stocks · updated · updatedAt)
   * @param {array}  stocks window.Calc.STOCKS (id · name · price · band · broker · start · end)
   * @param {string} today  "YYYY-MM-DD" (사용자 기기 기준 오늘)
   */
  function build(info, stocks, today) {
    if (!today) today = toIso(Date.now());
    var stockById = {};
    (stocks || []).forEach(function (s) { if (s && s.id) stockById[s.id] = s; });
    var infos = (info && info.stocks) || {};

    var weekStart = mondayOf(today);
    var weekEnd = addDays(weekStart, 6);
    var nextStart = addDays(weekStart, 7);
    var nextEnd = addDays(nextStart, 6);

    var thisWeek = [], urgent = [], nextWeek = [], all = [];

    collect(info).forEach(function (m) {
      if (m.withdrawn) return;
      var stock = m.id ? stockById[m.id] : null;
      var inf = m.id ? infos[m.id] : null;
      var it = {
        key: m.key,
        name: m.name,
        id: m.id || null,
        slug: (inf && inf.slug) || null,
        phase: phaseOf(m, today),
        subStart: m.subStart,
        subEnd: m.subEnd,
        listingDate: m.listingDate,
        status: statusOf(m, today),
        price: priceText(inf, stock),
        broker: (inf && inf.brokers) || (stock && stock.broker) || "",
        listing: (inf && inf.listing) || "",
        rates: (inf && typeof inf.retailComp === "number") ? inf.retailComp : null,
        urgent: false
      };
      it.sort = sortKey(m, today);
      all.push(it);

      if (it.phase === "open") {
        thisWeek.push(it);
      } else if (it.phase === "upcoming" && m.subStart) {
        if (m.subStart >= weekStart && m.subStart <= weekEnd) thisWeek.push(it);
        else if (m.subStart >= nextStart && m.subStart <= nextEnd) nextWeek.push(it);
      }

      var u = urgencyOf(m, today);
      if (u != null) {
        it.urgent = true;
        it.urgentDays = u;
        urgent.push(it);
      }
    });

    function bySort(a, b) { return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0; }
    thisWeek.sort(bySort);
    nextWeek.sort(bySort);
    urgent.sort(function (a, b) {
      return (a.urgentDays - b.urgentDays) || (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0);
    });

    var stamp = (info && (info.updatedAt || info.updated)) || null;
    var age = stamp ? diffDays(stamp, today) : null;

    return {
      today: today,
      weekStart: weekStart,
      weekEnd: weekEnd,
      nextStart: nextStart,
      nextEnd: nextEnd,
      updated: {
        iso: stamp,
        age: age,
        /* 2일 이상 지났으면 주의 톤으로 강조 (0=오늘, 1=어제) */
        stale: age != null && age >= 2,
        future: age != null && age < 0
      },
      thisWeek: thisWeek,
      urgent: urgent,
      nextWeek: nextWeek,
      all: all
    };
  }

  /* 계산기 종목 칩 상태 — 닫힌 종목은 목록에서 빼고, 열린 종목은 라벨을 붙인다 */
  function stockPhase(stock, today) {
    if (!stock) return "none";
    var start = stock.start, end = stock.end;
    if (end && today > end) return "closed";
    if (start && today < start) return "upcoming";
    return "open";
  }

  function stockLabel(stock, today) {
    var ph = stockPhase(stock, today);
    if (ph === "open") return "청약 중";
    if (ph === "upcoming") {
      var start = mondayOf(today), nextEnd = addDays(start, 13);
      return (stock.start && stock.start > addDays(start, 6) && stock.start <= nextEnd) ? "다음 주" : "이번 주";
    }
    if (ph === "closed") return "청약 마감";
    return "";
  }

  return {
    DAY: DAY,
    toMs: toMs,
    toIso: toIso,
    addDays: addDays,
    diffDays: diffDays,
    mondayOf: mondayOf,
    md: md,
    collect: collect,
    build: build,
    phaseOf: phaseOf,
    statusOf: statusOf,
    stockPhase: stockPhase,
    stockLabel: stockLabel
  };
});
