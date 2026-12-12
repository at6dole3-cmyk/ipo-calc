/* 공모주 청약 계산기 — 화면 조작 */
(function () {
  "use strict";
  var C = window.Calc;
  if (!C) return;

  function $(id) { return document.getElementById(id); }
  function qs(sel) { return document.querySelector(sel); }
  function qsa(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  /* ---------- 숫자 입력: 쉼표 자동 포맷 ---------- */
  function numVal(el) {
    if (!el) return 0;
    var v = parseFloat(String(el.value).replace(/,/g, ""));
    return isFinite(v) ? v : 0;
  }
  function fmtInt(v) {
    return Math.round(v || 0).toLocaleString("en-US");
  }
  /* 경쟁률·확약처럼 소수가 의미 있는 값: 정수면 그대로, 아니면 소수점 유지 */
  function fmtRate(v, maxDigits) {
    var d = maxDigits || 2;
    var r = Math.round((v || 0) * Math.pow(10, d)) / Math.pow(10, d);
    return String(r).replace(/\.0+$/, "");
  }
  function setNum(el, v, decimal) {    if (!el) return;
    if (decimal) {
      var s = String(Math.round((v || 0) * 1000) / 1000);
      el.value = s;
    } else {
      el.value = fmtInt(v);
    }
  }
  function bindNum(el, opts) {
    if (!el) return;
    opts = opts || {};
    var decimal = !!opts.decimal;
    el.addEventListener("input", function () {
      var raw = el.value;
      var pos = el.selectionStart == null ? raw.length : el.selectionStart;
      var leftRaw = raw.slice(0, pos);
      var digits = raw.replace(decimal ? /[^\d.]/g : /[^\d]/g, "");
      if (decimal) {
        var i = digits.indexOf(".");
        if (i >= 0) digits = digits.slice(0, i + 1) + digits.slice(i + 1).replace(/\./g, "");
        if (digits.length - i - 1 > 3) digits = digits.slice(0, i + 4);
      }
      var out;
      if (decimal) {
        out = digits;
      } else {
        var n = digits.replace(/^0+(?=\d)/, "");
        out = n === "" ? "" : Number(n).toLocaleString("en-US");
      }
      el.value = out;
      var leftDigits = leftRaw.replace(decimal ? /[^\d.]/g : /[^\d]/g, "").length;
      var count = 0, idx = 0;
      for (; idx < out.length && count < leftDigits; idx++) {
        if (/[\d.]/.test(out[idx])) count++;
      }
      try { el.setSelectionRange(idx, idx); } catch (e) { /* noop */ }
      onChange();
    });
    el.addEventListener("blur", function () {
      if (decimal) {
        var v = numVal(el);
        if (isFinite(v)) el.value = String(Math.round(v * 1000) / 1000);
      } else if (el.value !== "") {
        el.value = fmtInt(numVal(el));
      }
    });
  }

  /* ---------- 칩(빠른 선택) ---------- */
  function bindChips(containerId, handler) {
    var box = $(containerId);
    if (!box) return;
    box.addEventListener("click", function (e) {
      var btn = e.target.closest(".chip");
      if (!btn) return;
      Array.prototype.forEach.call(box.querySelectorAll(".chip"), function (b) {
        b.classList.toggle("is-on", b === btn);
      });
      handler(btn.getAttribute("data-v"));
    });
  }

  /* ---------- 탭 ---------- */
  var TAB_NAMES = ["schedule", "profit", "turn", "guide", "qa"];
  var TAB_ALIAS = { deposit: "schedule", month: "schedule" };
  function showTab(name) {
    if (TAB_ALIAS[name]) name = TAB_ALIAS[name];
    qsa(".tab").forEach(function (t) {
      var on = t.getAttribute("data-tab") === name;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    qsa(".view").forEach(function (v) {
      var on = v.id === "panel-" + name;
      v.classList.toggle("is-active", on);
      v.hidden = !on;
    });
    if (name === "profit") computeProfit();
    if (name === "turn") computeTurn();
    if (name === "qa" && window.IPO_QA) window.IPO_QA.load();
    if (location.hash.slice(1) !== name) {
      try { history.replaceState(null, "", "#" + name); } catch (e) { /* noop */ }
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  qsa(".tab").forEach(function (t) {
    t.addEventListener("click", function () { showTab(t.getAttribute("data-tab")); });
  });

  /* ---------- 토스트 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 1800);
  }
  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (e) { /* noop */ }
      document.body.removeChild(ta);
      toast(okMsg);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
    } else {
      fallback();
    }
  }

  /* ================= 1. 증거금 · 배정 ================= */
  var mode = "cash";
  var p2Touched = { shares: false, price: false };
  var last1 = null;
  var currentStock = null;

  /* ---------- 원터치: 종목 칩 ---------- */
  function mdShort(d) { return dateLabel(d).md; }
  function rangeLabel(s) {
    var a = mdShort(s.start), b = mdShort(s.end);
    var am = a.split("/"), bm = b.split("/");
    return am[0] === bm[0] ? a + "~" + bm[1] : a + "~" + b;
  }

  /* ---------- 공모주 일정 달력 (assets/ipo-info.js의 calendar) ---------- */
  var WEEK_MS = 86400000;
  var EV_KIND = {
    "청약시작": { cls: "start", short: "청약", dot: "d-start" },
    "청약마감": { cls: "end", short: "마감", dot: "d-end" },
    "환불": { cls: "refund", short: "환불", dot: "d-refund" },
    "상장": { cls: "listing", short: "상장", dot: "d-listing" },
    "수요예측": { cls: "demand", short: "수요예측", dot: "d-demand" },
    "수요예측마감": { cls: "demand", short: "수요 마감", dot: "d-demand" },
    "확정공모가": { cls: "confirm", short: "확정가", dot: "d-confirm" },
    "철회": { cls: "withdraw", short: "철회", dot: "d-withdraw" }
  };
  var EV_ORDER = { "수요예측": 1, "수요예측마감": 2, "확정공모가": 3, "청약시작": 4, "청약마감": 5, "환불": 6, "상장": 7, "철회": 8 };
  var EV_BY_DATE = {};
  var weekOffset = 0;

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function parseISO(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str || "");
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  }
  function isoOf(dt) { return dt.getUTCFullYear() + "-" + pad2(dt.getUTCMonth() + 1) + "-" + pad2(dt.getUTCDate()); }
  function mdOf(dt) { return (dt.getUTCMonth() + 1) + "/" + dt.getUTCDate(); }
  function localToday() {
    var n = new Date();
    return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
  }
  function mondayOf(dt) {
    var dow = dt.getUTCDay();
    return new Date(dt.getTime() + (dow === 0 ? -6 : 1 - dow) * WEEK_MS);
  }
  function sundayOf(dt) {
    var dow = dt.getUTCDay();
    return new Date(dt.getTime() + (7 - dow) * WEEK_MS);
  }
  function esc(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function collectCalendar() {
    EV_BY_DATE = {};
    var list = (window.IPO_INFO && window.IPO_INFO.calendar) || [];
    list.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return (EV_ORDER[a.kind] || 9) - (EV_ORDER[b.kind] || 9);
    }).forEach(function (ev) {
      if (!EV_BY_DATE[ev.date]) EV_BY_DATE[ev.date] = [];
      EV_BY_DATE[ev.date].push(ev);
    });
  }

  function evHTML(ev, opt) {
    opt = opt || {};
    var meta = EV_KIND[ev.kind] || { cls: "etc", short: ev.kind };
    var pick = ev.id && findStock(ev.id) ? true : false;
    var title = ev.name + " · " + ev.kind + (ev.note ? " · " + ev.note : "");
    if (opt.link) title += opt.link === "a" ? " · 1일차 (다음 날로 이어짐)" : " · 2일차 (앞 날에서 이어짐)";
    var inner = '<em>' + esc(meta.short) + '</em><b>' + esc(ev.name) + '</b>' +
      (opt.link ? '<i class="ev-dir" aria-hidden="true">' + (opt.link === "a" ? "↓" : "↑") + '</i>' : "");
    var linkCls = opt.link ? (opt.link === "a" ? " is-link-a" : " is-link-b") : "";
    if (pick) {
      return '<button type="button" class="ev ev-' + meta.cls + linkCls + '" data-stock="' + ev.id + '" title="' + esc(title) + '">' + inner + '</button>';
    }
    return '<span class="ev ev-' + meta.cls + linkCls + '" title="' + esc(title) + '">' + inner + '</span>';
  }

  function syncStockBadges() {
    var id = currentStock ? currentStock.id : null;
    qsa(".ev[data-stock]").forEach(function (b) {
      b.classList.toggle("is-sel", b.getAttribute("data-stock") === id);
    });
    qsa(".chip[data-stock]").forEach(function (b) {
      b.classList.toggle("is-on", b.getAttribute("data-stock") === id);
    });
  }

  function renderStockChips() {
    var thisBox = $("stock-chips-this");
    if (!thisBox) return;
    var today = isoOf(localToday());
    var thisHtml = "";
    var deep = findStock(paramStock());   /* 상세 페이지에서 ?stock=으로 넘어온 종목 */
    (C.STOCKS || []).forEach(function (s) {
      /* 청약이 끝난 종목은 빼고, 남은 종목에 오늘 기준 라벨(청약 중·이번 주·다음 주)을 붙인다.
         → 데이터 날짜만 갱신되면 목록도 자동으로 따라온다. */
      var ph = window.Fresh ? Fresh.stockPhase(s, today) : "open";
      if (ph === "closed" && !(deep && deep.id === s.id)) return;
      var label = window.Fresh ? Fresh.stockLabel(s, today) : "";
      var title = s.name + " (" + s.start.slice(5).replace("-", "/") + "~" + s.end.slice(5).replace("-", "/") + (s.broker ? " · " + s.broker : "") + ")";
      thisHtml += '<button type="button" class="chip" data-stock="' + esc(s.id) + '" title="' + esc(title) + '">' + esc(s.name) + (label ? '<small>' + esc(label) + '</small>' : "") + "</button>";
    });
    thisBox.innerHTML = thisHtml || '<span class="wk-none">청약 중·예정 종목 없음</span>';
    syncStockBadges();
  }

  /* 주간 달력에 함께 그리는 일정: 청약 시작·마감과 상장 (수요예측·확정가·환불은 뺀다) */
  var WEEK_KINDS = { "청약시작": 1, "청약마감": 1, "상장": 1 };

  function renderWeek() {
    var base = mondayOf(localToday());
    qsa(".wk-btn").forEach(function (b) {
      var off = +b.getAttribute("data-week") || 0;
      var on = off === weekOffset;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      var em = b.querySelector("em");
      if (em) {
        var ws = new Date(base.getTime() + off * 7 * WEEK_MS);
        em.textContent = mdOf(ws) + "~" + mdOf(new Date(ws.getTime() + 4 * WEEK_MS));
      }
    });

    var box = $("week-cal");
    if (!box) return;
    var start = new Date(base.getTime() + weekOffset * 7 * WEEK_MS);
    var todayIso = isoOf(localToday());
    var days = ["월", "화", "수", "목", "금"];
    var i, evs = [];
    for (i = 0; i < 5; i++) {
      evs.push(((EV_BY_DATE[isoOf(new Date(start.getTime() + i * WEEK_MS))] || []).filter(function (ev) {
        if (!WEEK_KINDS[ev.kind]) return false;
        if (ev.kind === "상장") return true;             /* 상장은 계산기 종목이 아니어도 정보 배지로 */
        return ev.id && findStock(ev.id);                /* 청약은 계산기 종목만 */
      })));
    }

    /* 이틀 연속 청약(예: 수 청약시작 → 목 청약마감)을 같은 종목끼리 세로로 잇는다 */
    var linkFrom = [], linkTo = [];
    for (i = 0; i < 4; i++) {
      evs[i].forEach(function (ev) {
        if (ev.kind !== "청약시작" || !ev.id) return;
        var next = evs[i + 1].some(function (n) { return n.kind === "청약마감" && n.id === ev.id && findStock(n.id); });
        if (!next) return;
        linkFrom[i] = linkFrom[i] || {};
        linkTo[i + 1] = linkTo[i + 1] || {};
        linkFrom[i][ev.id] = true;
        linkTo[i + 1][ev.id] = true;
      });
    }

    var html = "";
    for (i = 0; i < 5; i++) {
      var d = new Date(start.getTime() + i * WEEK_MS), iso = isoOf(d);
      var down = linkFrom[i] ? " has-link-down" : "";
      var up = linkTo[i] ? " has-link-up" : "";
      html += '<div class="wk-day' + (iso === todayIso ? " is-today" : "") + down + up + '">' +
        '<div class="wk-day-h"><b>' + days[i] + '</b><span>' + mdOf(d) + '</span></div>' +
        '<div class="wk-day-b">' +
        (evs[i].length ? evs[i].map(function (ev) {
          var opt = {};
          if (linkFrom[i] && linkFrom[i][ev.id]) opt.link = "a";
          else if (linkTo[i] && linkTo[i][ev.id] && ev.kind === "청약마감") opt.link = "b";
          return evHTML(ev, opt);
        }).join("") : '<span class="wk-none">일정 없음</span>') +
        '</div></div>';
    }
    box.innerHTML = html;
    drawWeekLinks(box);
    syncStockBadges();
  }

  /* 모바일 세로 리스트: 1일차 배지와 2일차 배지를 실제 위치로 이어 주는 세로 선 */
  function drawWeekLinks(box) {
    qsa("#week-cal .wk-link").forEach(function (el) { el.remove(); });
    if (window.innerWidth > 700) return;
    var boxRect = box.getBoundingClientRect();
    qsa("#week-cal .ev.is-link-a[data-stock]").forEach(function (a) {
      var id = a.getAttribute("data-stock");
      var b = null;
      qsa("#week-cal .ev.is-link-b[data-stock]").forEach(function (c) {
        if (!b && c.getAttribute("data-stock") === id) b = c;
      });
      if (!b) return;
      var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      var h = rb.top - ra.bottom;
      if (h <= 0) return;
      var line = document.createElement("span");
      line.className = "wk-link";
      line.setAttribute("aria-hidden", "true");
      line.style.left = (ra.left - boxRect.left + 1) + "px";
      line.style.top = (ra.bottom - boxRect.top - 1) + "px";
      line.style.height = (h + 3) + "px";
      box.appendChild(line);
    });
  }

  /* 월간 달력: 점 대신 「청약 기간 가로 막대」와 「상장 종목」을 종목명으로 그린다 */
  function addDays(dt, n) { return new Date(dt.getTime() + n * WEEK_MS); }

  /* 청약 기간이 주말을 끼면 앞 주와 뒷 주에 같은 색 막대로 이어 붙인다 */
  function spansWeekend(s, e) {
    var d = parseISO(s), end = parseISO(e);
    if (!d || !end) return false;
    for (; d <= end; d = addDays(d, 1)) {
      if (d.getUTCDay() === 0 || d.getUTCDay() === 6) return true;
    }
    return false;
  }

  function monthItems() {
    var periods = {}, out = [];
    ((window.IPO_INFO && window.IPO_INFO.calendar) || []).forEach(function (ev) {
      if (!ev || !ev.date) return;
      if (ev.kind === "청약시작" || ev.kind === "청약마감") {
        var p = periods[ev.name];
        if (!p) p = periods[ev.name] = { name: ev.name, id: ev.id || null, start: null, end: null };
        if (!p.id && ev.id) p.id = ev.id;
        if (ev.kind === "청약시작" && (!p.start || ev.date < p.start)) p.start = ev.date;
        if (ev.kind === "청약마감" && (!p.end || ev.date > p.end)) p.end = ev.date;
      } else if (ev.kind === "상장") {
        out.push({ type: "list", name: ev.name, id: ev.id || null, start: ev.date, end: ev.date, note: ev.note || "" });
      }
    });
    Object.keys(periods).forEach(function (k) {
      var p = periods[k], a = p.start || p.end, b = p.end || p.start;
      if (!a || !b) return;
      var s0 = a < b ? a : b, e0 = a < b ? b : a;
      out.push({ type: "sub", name: p.name, id: p.id, start: s0, end: e0, note: "", split: spansWeekend(s0, e0) });
    });
    out.sort(function (a, b) {
      if (a.start !== b.start) return a.start < b.start ? -1 : 1;
      if (a.type !== b.type) return a.type === "sub" ? -1 : 1;
      return a.end < b.end ? -1 : a.end > b.end ? 1 : 0;
    });
    return out;
  }

  function monthWeekHTML(ws, m, items, todayIso) {
    var we = addDays(ws, 6), wsIso = isoOf(ws), weIso = isoOf(we);
    var segs = [];
    items.forEach(function (it) {
      if (it.end < wsIso || it.start > weIso) return;
      var segS = parseISO(it.start < wsIso ? wsIso : it.start);
      var segE = parseISO(it.end > weIso ? weIso : it.end);
      var contL = it.start < wsIso, contR = it.end > weIso;
      /* 주말을 끼는 청약은 토·일 칸을 채우지 않고 금요일·월요일 칸에서 끊는다 */
      if (it.split) {
        if (contL) segS = addDays(ws, 1);   /* 월요일부터 */
        if (contR) segE = addDays(ws, 5);   /* 금요일까지 */
        if (segS > segE) return;
      }
      segs.push({
        item: it,
        colStart: segS.getUTCDay(),
        colEnd: segE.getUTCDay(),
        contL: contL,
        contR: contR
      });
    });
    segs.sort(function (a, b) {
      if (a.colStart !== b.colStart) return a.colStart - b.colStart;
      if (a.item.type !== b.item.type) return a.item.type === "sub" ? -1 : 1;
      return (b.colEnd - b.colStart) - (a.colEnd - a.colStart);
    });
    var lanes = [];
    segs.forEach(function (sg) {
      var i = 0;
      for (; i < lanes.length; i++) {
        var busy = lanes[i].some(function (r) {
          return !(sg.colEnd < r.colStart || sg.colStart > r.colEnd);
        });
        if (!busy) break;
      }
      if (!lanes[i]) lanes[i] = [];
      lanes[i].push(sg);
      sg.lane = i;
    });
    var laneN = Math.max(lanes.length, 1);
    var html = '<div class="mc-week" style="grid-template-rows:19px repeat(' + laneN + ',var(--mc-lane,18px))">';
    var i, dt, iso, isOut;

    for (i = 0; i < 7; i++) {
      dt = addDays(ws, i); iso = isoOf(dt);
      isOut = dt.getUTCMonth() + 1 !== m;
      html += '<div class="mc-col' + (isOut ? " is-out" : "") + (i === 0 ? " is-sun" : "") + (i === 6 ? " is-sat" : "") +
        (iso === todayIso ? " is-today" : "") + '" style="grid-column:' + (i + 1) + ';grid-row:1/span ' + (laneN + 1) + '"></div>';
    }
    for (i = 0; i < 7; i++) {
      dt = addDays(ws, i); iso = isoOf(dt);
      isOut = dt.getUTCMonth() + 1 !== m;
      html += '<span class="mc-dh' + (isOut ? " is-out" : "") + (i === 0 ? " is-sun" : "") + (i === 6 ? " is-sat" : "") +
        (iso === todayIso ? " is-today" : "") + '" style="grid-column:' + (i + 1) + ';grid-row:1">' + dt.getUTCDate() + '</span>';
    }
    segs.forEach(function (sg) {
      var it = sg.item;
      var style = ' style="grid-column:' + (sg.colStart + 1) + '/' + (sg.colEnd + 2) + ';grid-row:' + (sg.lane + 2) + '"';
      if (it.type === "list") {
        html += '<span class="mc-tag"' + style + ' title="' + esc(it.name + " 상장" + (it.note ? " · " + it.note : "")) + '">' +
          '<em aria-hidden="true">▲</em>' + esc(it.name) + '</span>';
        return;
      }
      var title = it.name + " 청약 " + mdShort(it.start) + "~" + mdShort(it.end);
      var cls = "mc-bar" + (it.split ? " is-split" : "") + (sg.contL ? " cont-l" : "") + (sg.contR ? " cont-r" : "");      var name = '<span class="mc-bar-n">' + esc(it.name) + '</span>';
      if (it.id && findStock(it.id)) {
        html += '<button type="button" class="' + cls + '"' + style + ' data-stock="' + esc(it.id) + '" data-day="' + it.start +
          '" title="' + esc(title) + '">' + name + '</button>';
      } else {
        html += '<span class="' + cls + '"' + style + ' title="' + esc(title) + '">' + name + '</span>';
      }
    });
    html += '</div>';
    return html;
  }

  function renderMonth() {
    var grid = $("month-grid");
    if (!grid) return;
    var info = window.IPO_INFO || {};
    var ym = /^(\d{4})-(\d{2})$/.exec(info.month || "");
    if (!ym) { grid.innerHTML = ""; return; }
    var y = +ym[1], m = +ym[2];
    var first = new Date(Date.UTC(y, m - 1, 1));
    var last = new Date(Date.UTC(y, m, 0));
    var todayIso = isoOf(localToday());
    var items = monthItems();
    var ws = addDays(first, -first.getUTCDay());
    var endWeek = addDays(last, 6 - last.getUTCDay());
    var html = "";
    for (; ws <= endWeek; ws = addDays(ws, 7)) {
      html += monthWeekHTML(ws, m, items, todayIso);
    }
    grid.innerHTML = html;
    syncStockBadges();
  }

  /* ---------- 상단 최신성 요약: 마지막 업데이트 · 이번 주 · 마감 임박 · 다음 주 ----------
     분류는 assets/fresh.js가 ipo-info.js의 일정 날짜만 보고 계산한다.
     새벽 03:00 최신화로 날짜가 바뀌면 코드 수정 없이 그대로 따라온다. */
  var FRESH_SRC = "출처: DART 전자공시 · 한국거래소 · 주관 증권사 공고 (38커뮤니케이션 참고)";

  function updBadge(upd) {
    var iso = upd && upd.iso ? upd.iso : null;
    var tone = "none", note = "기준일을 확인하지 못했습니다";
    if (iso) {
      if (upd.future) {
        tone = "warn";
        note = "기준일이 오늘보다 뒤입니다 · 기기 날짜를 확인하세요";
      } else if (upd.stale) {
        tone = "warn";
        note = upd.age + "일 지난 데이터 · 새벽 3시 자동 최신화를 확인하세요";
      } else {
        tone = "fresh";
        note = upd.age === 0 ? "오늘 최신 · 매일 새벽 3시 자동 최신화" : "어제 기준 · 매일 새벽 3시 자동 최신화";
      }
    }
    return {
      tone: tone,
      html: '<span class="ub-k">마지막 업데이트</span><b class="ub-d">' + esc(iso || "--") + '</b>' +
        '<span class="ub-note">' + esc(note) + "</span>"
    };
  }

  function fcItemHTML(it) {
    var cls = "fi" + (it.urgent ? " is-urgent" : "");
    var title = it.name + (it.status ? " · " + it.status : "") + (it.broker ? " · " + it.broker : "");
    var inner = '<span class="fi-name">' + esc(it.name) + "</span>" +
      '<span class="fi-price">' + esc(it.price || "공모가 확인 전") + "</span>" +
      '<span class="fi-status">' + esc(it.status || "") + "</span>" +
      '<span class="fi-meta">' + esc(it.broker || "") + "</span>";
    if (it.id && findStock(it.id)) {
      return '<button type="button" class="' + cls + ' is-tap" data-stock="' + esc(it.id) + '" title="' +
        esc(title + " · 계산기에서 계산") + '">' + inner + "</button>";
    }
    if (it.slug) {
      return '<a class="' + cls + '" href="ipo/' + esc(it.slug) + '/" title="' + esc(title) + '">' + inner + "</a>";
    }
    return '<span class="' + cls + ' is-plain" title="' + esc(title) + '">' + inner + "</span>";
  }

  /* 비어 있는 칸에 넣을 다음 일정 안내 */
  function nextSubHint(model) {
    var best = null;
    (model.all || []).forEach(function (it) {
      if (!it.subStart || it.subStart <= model.today) return;
      if (!best || it.subStart < best.subStart) best = it;
    });
    return best ? "다음 청약은 " + best.name + " (" + Fresh.md(best.subStart) + " 시작)" : "";
  }
  function nearestHint(model) {
    var best = null, key = null;
    /* 청약 마감을 먼저 본다 — 같은 날짜라면 상장보다 청약 마감이 더 급한 일정이다. */
    (model.all || []).forEach(function (it) {
      if (it.subEnd && it.subEnd >= model.today && (!key || it.subEnd < key)) { key = it.subEnd; best = it; }
    });
    if (!best) {
      (model.all || []).forEach(function (it) {
        if (it.listingDate && it.listingDate >= model.today && (!key || it.listingDate < key)) { key = it.listingDate; best = it; }
      });
    }
    if (!best) return "";
    var d = Fresh.diffDays(model.today, key);
    return "가장 가까운 일정은 " + best.name + " " + Fresh.md(key) + (best.subEnd === key ? " 청약 마감" : " 상장") +
      " (" + (d === 0 ? "오늘" : "D-" + d) + ")";
  }

  function renderFresh() {
    var grid = $("fresh-grid");
    if (!grid || !window.Fresh) return;
    var model = Fresh.build(window.IPO_INFO, C.STOCKS, isoOf(localToday()));

    var badge = $("upd-badge");
    if (badge) {
      var b = updBadge(model.updated);
      badge.setAttribute("data-tone", b.tone);
      badge.innerHTML = b.html;
    }
    var src = $("fresh-src");
    if (src) src.textContent = FRESH_SRC;

    function fill(id, list, emptyText, hint) {
      var box = $(id);
      if (!box) return;
      var n = $(id + "-n");
      if (n) n.textContent = String((list || []).length);
      box.innerHTML = (list && list.length)
        ? list.map(fcItemHTML).join("")
        : '<p class="fc-empty">' + esc(emptyText) + "</p>" + (hint ? '<p class="fc-hint">' + esc(hint) + "</p>" : "");
    }
    fill("fc-this", model.thisWeek, "이번 주 청약·예정 종목 없음", nextSubHint(model));
    fill("fc-urgent", model.urgent, "오늘·내일 청약 마감·상장 종목 없음", nearestHint(model));
    fill("fc-next", model.nextWeek, "다음 주 청약 예정 종목 없음", nextSubHint(model));
    var card = $("fresh-urgent-card");
    if (card) card.classList.toggle("is-empty", !model.urgent.length);
  }

  function flashDash() {
    var dash = qs(".dash");
    if (!dash) return;
    dash.classList.remove("is-hit");
    void dash.offsetWidth;
    dash.classList.add("is-hit");
    setTimeout(function () { dash.classList.remove("is-hit"); }, 1600);
    dash.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function weekIndexOf(iso) {
    var d = parseISO(iso);
    if (!d) return null;
    return Math.round((mondayOf(d).getTime() - mondayOf(localToday()).getTime()) / (7 * WEEK_MS));
  }

  function pickStock(id) {
    selectStock(id);
    setTimeout(flashDash, 20);
  }

  function bindCalendar() {
    ["stock-chips-this", "fresh-grid"].forEach(function (id) {
      var box = $(id);
      if (!box) return;
      box.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-stock]");
        if (!btn) return;
        selectStock(btn.getAttribute("data-stock"));
        setTimeout(flashDash, 20);
      });
    });
    var grid = $("month-grid");
    if (grid) {
      grid.addEventListener("click", function (e) {
        var bar = e.target.closest(".mc-bar[data-stock]");
        if (!bar) return;
        pickStock(bar.getAttribute("data-stock"));
      });
    }
    qsa("[data-goto]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        if (b.tagName === "A") e.preventDefault();
        var target = b.getAttribute("data-goto");
        var scroll = b.getAttribute("data-scroll");
        showTab(target);
        if (scroll) {
          setTimeout(function () {
            var box = qs(scroll);
            if (box) box.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 80);
        }
      });
    });
  }

  function findStock(id) {
    var out = null;
    (C.STOCKS || []).forEach(function (s) { if (s.id === id) out = s; });
    return out;
  }

  /* ?stock=<id> — 종목 상세 페이지(/ipo/<slug>/)에서 계산기로 넘어오는 딥링크 */
  function paramStock() {
    var m = /[?&]stock=([A-Za-z0-9_-]+)/.exec(location.search || "");
    return m ? decodeURIComponent(m[1]) : null;
  }

  /* ---------- 종목별 기업·공모 정보 (assets/ipo-info.js) ---------- */
  function infoFor(id) {
    var info = window.IPO_INFO;
    return info && info.stocks ? (info.stocks[id] || null) : null;
  }

  function eok(v) {
    if (!(v > 0)) return "–";
    return (Math.round(v / 1e7) / 10).toLocaleString("ko-KR") + "억 원";
  }
  /* 접힌 제목 바용 짧은 표기 (예: 551.6억) */
  function eokShort(v) {
    if (!(v > 0)) return "–";
    return (Math.round(v / 1e7) / 10).toLocaleString("ko-KR") + "억";
  }

  /* 매력도 등급 (보수적 5단계): 4~5점 붉은 계열 · 3점 보통 · 1~2점 푸른 계열 · 발표 전 회색 */
  function ratingTone(n) {
    if (typeof n !== "number") return "pending";
    if (n >= 4) return "high";
    if (n === 3) return "mid";
    return "low";
  }
  function ratingStars(n) {
    var out = "";
    for (var i = 1; i <= 5; i++) out += i <= n ? "★" : "☆";
    return out;
  }
  function renderRating(info) {
    var badge = $("cc-sum-rating");
    var box = $("cc-rating-box");
    var raw = info && typeof info.rating === "number" ? Math.round(info.rating) : null;
    var n = raw !== null && raw >= 1 && raw <= 5 ? raw : null;
    var tone = ratingTone(n);

    if (badge) {
      badge.textContent = n !== null ? ratingStars(n) : "등급 산정 전";
      badge.setAttribute("data-tone", tone);
      badge.setAttribute("aria-label", "매력도 " + (n !== null ? n + "점 / 5점" : "등급 산정 전"));
    }
    if (box) {
      box.setAttribute("data-tone", tone);
      $("cc-rating-label").textContent = (info && info.ratingLabel) || (n !== null ? ratingStars(n) + " (" + n + "/5)" : "등급 산정 전");
      $("cc-rating-note").textContent = (info && info.ratingNote) || "";
    }
  }

  function renderCompanyInfo(s) {
    var card = $("company-card");
    if (!card) return;
    var info = infoFor(s.id);
    if (!info) { card.hidden = true; return; }
    card.hidden = false;

    $("cc-name").textContent = s.name;
    $("cc-market").textContent = info.market || "코스닥";
    renderRating(info);
    $("cc-summary").textContent = info.summary || "";
    $("cc-business").textContent = info.business || "";

    $("cc-band").textContent = info.band || "–";
    $("cc-confirmed").textContent = typeof info.confirmed === "number" && info.confirmed > 0
      ? "확정 " + fmtInt(info.confirmed) + "원"
      : "확정: 수요예측 발표 전" + (info.confirmedAt ? " (" + info.confirmedAt + ")" : "");

    var hasInst = typeof info.instComp === "number" && info.instComp > 0;
    $("cc-inst").textContent = hasInst ? fmtRate(info.instComp) + " : 1" : "발표 예정";
    $("cc-inst-note").textContent = hasInst ? "수요예측 결과 확정" : (info.instCompAt || "수요예측 결과 공시 후");

    var hasLock = typeof info.lockup === "number";
    /* 65.52 → 65.52, 0.003 → 0.003 (작은 확약 비율을 0%로 잃지 않게) */
    $("cc-lockup").textContent = hasLock ? fmtRate(info.lockup, 3) + "%" : "발표 예정";
    $("cc-lockup-note").textContent = hasLock ? "참여 수량 기준" : (info.lockupAt || "수요예측 결과 공시 후");

    var hasRetail = typeof info.retailComp === "number" && info.retailComp > 0;
    $("cc-retail").textContent = hasRetail ? fmtRate(info.retailComp) + " : 1" : "청약 마감 후 반영";
    $("cc-retail-note").textContent = hasRetail
      ? "실제 경쟁률 · 계산기에 자동 반영"
      : (info.retailClosed ? info.retailClosed + " · 계산은 예상 1,000:1" : "계산은 예상 1,000:1");

    var basePrice = (typeof info.confirmed === "number" && info.confirmed > 0) ? info.confirmed : s.price;
    var floatAmt = info.floatShares > 0 ? info.floatShares * basePrice : info.floatAmount;
    if (floatAmt > 0 && info.floatPct > 0) {
      $("cc-float").textContent = "약 " + eok(floatAmt) + " (" + (Math.round(info.floatPct * 100) / 100) + "%)";
      $("cc-sum-float").textContent = "예상 유통 " + eokShort(floatAmt);
      $("cc-float-note").textContent = (typeof info.confirmed === "number" && info.confirmed > 0 ? "확정 공모가 " : "밴드 상단 ") +
        fmtInt(basePrice) + "원 기준";
    } else {
      /* 공모 물량이 바뀌어 유통물량 공시를 아직 못 받은 종목 — 숫자를 지어내지 않는다 */
      $("cc-float").textContent = "산정 전";
      $("cc-sum-float").textContent = "유통 산정 전";
      $("cc-float-note").textContent = "공모 물량 변경 반영 전 · 재공시 후 갱신";
    }

    $("cc-brokers").textContent = info.brokers || "–";
    $("cc-limit").textContent = info.limit ? "일반청약 한도 " + info.limit : "";

    var foot = [];
    if (info.offerAmount) foot.push("공모 규모 " + eok(info.offerAmount) +
      (typeof info.confirmed === "number" && info.confirmed > 0 ? " (확정가·공모 물량 기준)" : " (밴드 상단 기준)"));
    if (info.listing) foot.push(info.listing);
    var updated = window.IPO_INFO && window.IPO_INFO.updated;
    foot.push("기준일 " + (updated || "--") + " · 발표 전 항목은 확정 공시 뒤 매일 08:25 갱신");
    $("cc-foot").textContent = foot.join(" · ");

    /* 종목 상세 페이지(/ipo/<slug>/) 링크 — slug가 없으면 숨긴다 */
    var detail = $("cc-detail-link");
    if (detail) {
      var slug = info && info.slug;
      if (slug) {
        detail.href = "ipo/" + slug + "/";
        detail.textContent = s.name + " 종목 페이지 — 청약 일정·경쟁률·따블 수익표 →";
        detail.hidden = false;
      } else {
        detail.hidden = true;
      }
    }
  }

  function fillTurnSide(prefix, s) {
    $(prefix + "-name").value = s.name;
    setNum($(prefix + "-price"), s.price);
    setNum($(prefix + "-min"), s.minUnit);
    $(prefix + "-start").value = s.start;
    $(prefix + "-end").value = s.end;
    $(prefix + "-refund").value = s.refund;
  }

  /* 종목 칩 하나 → 공모가·최소 주수·증거금률·수수료·경쟁률·청약일·환불일 자동 채움 */
  function selectStock(id) {
    var s = findStock(id);
    if (!s) return;
    currentStock = s;

    syncStockBadges();

    var info = infoFor(s.id);
    var ratio0 = info && typeof info.retailComp === "number" && info.retailComp > 0 ? info.retailComp : 1000;

    setNum($("p1-price"), s.price);
    setNum($("p1-min"), s.minUnit);
    setNum($("p1-dep"), s.depositPct || 50);
    setNum($("p1-eq"), 1, true);
    setNum($("p1-ratio-num"), ratio0);
    $("p1-ratio").value = Math.min(4000, Math.max(50, ratio0));
    $("p1-ratio-label").textContent = fmtInt(ratio0) + " : 1";
    renderCompanyInfo(s);
    syncChipGroup("p1-min-chips", s.minUnit);
    syncChipGroup("p1-dep-chips", s.depositPct || 50);
    syncChipGroup("p1-eq-chips", 1);

    /* 가용 자금 기본값 = 최소 청약 증거금 (예: 10주 × 6,000원 × 50% = 30,000원 → 3만 원)
       만 원 단위로 **올림**한다. 내림하면 최소 증거금보다 적어져 배정 0주가 되는 경우가 생긴다. */
    var minDeposit = C.depositFor(s.minUnit, s.price, s.depositPct || 50);
    var minMan = Math.ceil(minDeposit / 10000) || 1;
    if (mode !== "cash") setMode("cash");
    setNum($("p1-cash"), minMan);
    var minChip = $("cash-min-chip");
    if (minChip) {
      minChip.setAttribute("data-cash", String(minMan));
      minChip.textContent = "최소 " + minMan + "만";
    }

    setNum($("p2-price"), s.price);
    setNum($("p2-fee"), s.fee);
    p2Touched.price = false;
    p2Touched.shares = false;

    fillTurnSide("p3-a", s);
    var idx = C.STOCKS.indexOf(s), b = null;
    for (var i = idx + 1; i < C.STOCKS.length; i++) {
      if (C.dayDiff(s.refund, C.STOCKS[i].end) > 0) { b = C.STOCKS[i]; break; }
    }
    if (b) fillTurnSide("p3-b", b);
    $("p3-split").value = 50;
    $("p3-split-label").textContent = "A 50%";
    setNum($("p3-ratio"), 1000);

    clearPresetHighlight();
    $("preset-note").textContent = "종목 칩에서 고른 A 종목과, 환불 뒤 이어 탈 수 있는 B 종목으로 자동 채웠습니다.";
    computeDeposit();
    computeProfit();
    computeTurn();
  }

  /* 가용 자금 퀵 버튼 → 세 탭 동시 재계산 */
  function setCash(man) {
    if (mode !== "cash") setMode("cash");
    setNum($("p1-cash"), man);
    setNum($("p3-cash"), man);
    syncCashChips();
    computeDeposit();
    computeProfit();
    computeTurn();
  }

  function syncCashChips() {
    var cur = numVal($("p1-cash"));
    qsa("#cash-chips .chip").forEach(function (b) {
      b.classList.toggle("is-on", +b.getAttribute("data-cash") === cur);
    });
  }

  /* 프로그램으로 값을 넣었을 때 칩 선택 표시도 맞춘다 */
  function syncChipGroup(boxId, value) {
    var box = $(boxId);
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll(".chip"), function (b) {
      b.classList.toggle("is-on", Math.abs(+b.getAttribute("data-v") - value) < 1e-9);
    });
  }

  function bindOneTouch() {
    var cashBox = $("cash-chips");
    if (cashBox) {
      cashBox.addEventListener("click", function (e) {
        var btn = e.target.closest(".chip");
        if (!btn) return;
        setCash(+btn.getAttribute("data-cash"));
      });
    }
    var toProfit = $("dash-to-profit");
    if (toProfit) toProfit.addEventListener("click", function () { showTab("profit"); });
    var toTurn = $("dash-to-turn");
    if (toTurn) toTurn.addEventListener("click", function () { showTab("turn"); });
    var dashCopy = $("dash-copy");
    if (dashCopy) dashCopy.addEventListener("click", function () { copyResult(); });

    /* 「조건 직접 조정 ↓」 → 접힌 상세 영역을 펼치고 그 자리로 이동 */
    var detailFold = $("detail");
    var toDetail = $("dash-to-detail");
    if (detailFold && toDetail) {
      toDetail.addEventListener("click", function () {
        if (!detailFold.open) detailFold.open = true;
        toDetail.setAttribute("aria-expanded", "true");
        setTimeout(function () {
          detailFold.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 60);
      });
      detailFold.addEventListener("toggle", function () {
        toDetail.setAttribute("aria-expanded", detailFold.open ? "true" : "false");
      });
    }
  }

  /* ---------- 원터치 요약 대시보드 ---------- */
  function dashMoney(v) { return fmtInt(v) + "원"; }

  function updateDash() {
    if (!last1) return;
    var s = last1.state, al = last1.alloc;
    var fee = numVal($("p2-fee"));
    var rate = numVal($("p2-sellrate"));
    var allocShares = Math.max(0, al.totalRounded);

    /* 종목 머리글 */
    var sameAsStock = currentStock && s.price === currentStock.price;
    $("dash-name").textContent = currentStock ? (sameAsStock ? currentStock.name : currentStock.name + " · 직접 조정") : "직접 입력";
    $("dash-price-tag").textContent = "공모가 " + fmtInt(s.price) + "원" +
      (sameAsStock && currentStock.bandTop ? " (희망상단)" : "");

    var meta = [];
    if (currentStock) {
      meta.push("청약 " + rangeLabel(currentStock));
      meta.push("환불 " + mdShort(currentStock.refund) + "(" + dateLabel(currentStock.refund).wd + ")");
      meta.push(currentStock.broker);
      meta.push("최소 " + fmtInt(currentStock.minUnit) + "주" + (currentStock.minChecked ? "" : "(예상)"));
    }
    meta.push("증거금 " + s.depositPct + "%");
    meta.push("경쟁률 " + fmtInt(s.ratio) + ":1");
    $("dash-meta").textContent = meta.join(" · ");
    $("dash-cash").textContent = mode === "cash"
      ? "가용 자금 " + C.shortWon(s.cash)
      : "청약 " + fmtInt(last1.shares) + "주";

    /* 타일 */
    $("dash-dep").textContent = dashMoney(al.deposit);
    $("dash-dep-sub").textContent = last1.shares > 0
      ? "청약 " + fmtInt(last1.shares) + "주 × " + s.depositPct + "% · 청약금액 " + C.shortWon(al.subscriptionAmount)
      : "최소 증거금 " + C.shortWon(C.depositFor(s.minUnit, s.price, s.depositPct));

    $("dash-alloc").textContent = C.shares(al.totalRounded);
    $("dash-alloc-sub").textContent = "균등 " + C.shares(s.equalEst) + " + 비례 " + C.shares(al.propRounded);

    $("dash-refund").textContent = dashMoney(al.refund);
    $("dash-refund-sub").textContent = "배정금액 " + dashMoney(al.allocCost);

    var be = allocShares > 0 ? C.breakEven({ price: s.price, shares: allocShares, fee: fee, sellRatePct: rate }) : null;
    var sc = allocShares > 0 ? C.scenarios({ price: s.price, shares: allocShares, fee: fee, sellRatePct: rate, ups: [100, 300] }) : [];

    if (be) {
      $("dash-be").textContent = dashMoney(be.price);
      $("dash-be-sub").textContent = "공모가 +" + fmtInt(be.price - s.price) + "원 (+" +
        (Math.round(be.premiumPct * 10) / 10).toFixed(1) + "%) · " + fmtInt(allocShares) + "주";
    } else {
      $("dash-be").textContent = "–";
      $("dash-be-sub").textContent = "배정 0주";
    }

    if (sc.length === 2) {
      $("dash-double").textContent = (sc[0].net >= 0 ? "+" : "") + fmtInt(sc[0].net) + "원";
      $("dash-double-sub").textContent = "매도 " + fmtInt(sc[0].sell) + "원 · " +
        (sc[0].roi >= 0 ? "+" : "") + (Math.round(sc[0].roi * 10) / 10).toFixed(1) + "%";
      $("dash-quad").textContent = (sc[1].net >= 0 ? "+" : "") + fmtInt(sc[1].net) + "원";
      $("dash-quad-sub").textContent = "매도 " + fmtInt(sc[1].sell) + "원 · " +
        (sc[1].roi >= 0 ? "+" : "") + (Math.round(sc[1].roi * 10) / 10).toFixed(1) + "%";
      $("dash-double").parentNode.classList.toggle("zero", sc[0].net < 0);
      $("dash-quad").parentNode.classList.toggle("zero", sc[1].net < 0);
    } else {
      $("dash-double").textContent = "–";
      $("dash-quad").textContent = "–";
      $("dash-double-sub").textContent = "배정 주수가 있어야 계산됩니다";
      $("dash-quad-sub").textContent = "";
    }

    /* 안내 한 줄 */
    var note = $("dash-note");
    note.className = "dash-note";
    var minDep = C.depositFor(s.minUnit, s.price, s.depositPct);
    if (last1.shares <= 0) {
      note.classList.add("warn");
      note.innerHTML = "가용 자금 " + C.shortWon(s.cash) + "이 최소 청약 증거금 <b>" + dashMoney(minDep) +
        "</b>(" + fmtInt(s.minUnit) + "주)에 못 미칩니다. 자금을 늘리거나 최소 주수를 낮춰 보세요.";
    } else {
      note.classList.add("ok");
      note.innerHTML = (mode === "cash" ? "자금 " + C.shortWon(s.cash) + "으로 <b>" + fmtInt(last1.shares) + "주</b> 청약" : "<b>" + fmtInt(last1.shares) + "주</b> 청약") + " → 증거금 <b>" +
        C.shortWon(al.deposit) + "</b> · " + (currentStock ? mdShort(currentStock.refund) + " 환불" : "증거금 환불") +
        " · 배정 " + C.shares(al.totalRounded) + " 기준 손익분기 <b>" + dashMoney(be.price) + "</b>" +
        (sc.length ? " · 따블 매도 시 " + (sc[0].net >= 0 ? "+" : "") + C.shortWon(sc[0].net) : "") + ".";
      if (currentStock && currentStock.listen) note.innerHTML += " " + currentStock.listen + ".";
    }
  }

  function readState1() {
    var price = numVal($("p1-price"));
    var minUnit = Math.max(1, numVal($("p1-min")));
    var depositPct = Math.min(100, Math.max(1, numVal($("p1-dep"))));
    var cash = numVal($("p1-cash")) * 10000;
    var sharesIn = numVal($("p1-shares"));
    var ratio = numVal($("p1-ratio-num"));
    var equalEst = Math.min(5, Math.max(0, numVal($("p1-eq"))));
    var equalPct = Math.min(100, Math.max(0, numVal($("p1-eqpct"))));
    return {
      price: price, minUnit: minUnit, depositPct: depositPct, cash: cash,
      sharesIn: sharesIn, ratio: ratio, equalEst: equalEst, equalPct: equalPct
    };
  }

  function computeDeposit() {
    var s = readState1();
    var shares = mode === "cash"
      ? C.sharesForCash(s.cash, s.price, s.depositPct, s.minUnit)
      : C.floorTo(s.sharesIn, s.minUnit);

    var alloc = C.allocation({
      shares: shares, price: s.price, depositPct: s.depositPct,
      ratio: s.ratio, equalEst: s.equalEst, equalPct: s.equalPct, minUnit: s.minUnit
    });
    var th = C.nextThreshold({
      shares: shares, price: s.price, depositPct: s.depositPct,
      ratio: s.ratio, equalEst: s.equalEst, equalPct: s.equalPct, minUnit: s.minUnit
    });

    /* 결과 표시 */
    $("r1-deposit").textContent = fmtInt(alloc.deposit);
    $("r1-sub").textContent = shares > 0
      ? "청약 금액 " + C.shortWon(alloc.subscriptionAmount) + "의 " + s.depositPct + "%"
      : "청약 주수가 0입니다";
    $("r1-shares").textContent = fmtInt(shares) + "주";
    $("r1-amount").textContent = C.shortWon(alloc.subscriptionAmount);
    $("r1-rate").textContent = s.depositPct + "%";

    $("r1-equal").textContent = C.shares(s.equalEst);
    $("r1-prop").textContent = C.shares(alloc.propRounded);
    $("r1-prop-note").textContent = shares > 0
      ? "(정확 " + (Math.round(alloc.propExact * 100) / 100) + "주 · 절사 " + alloc.propFloor + "주)"
      : "";
    $("r1-total").textContent = C.shares(alloc.totalRounded);
    $("r1-total-note").textContent = shares > 0 && Math.abs(alloc.totalExact - alloc.totalRounded) > 0.004
      ? "(정확 " + (Math.round(alloc.totalExact * 100) / 100) + "주)"
      : "";
    $("r1-alloc-amount").textContent = fmtInt(alloc.allocCost) + "원";
    $("r1-refund").textContent = fmtInt(alloc.refund) + "원";

    /* 게이지 */
    var bar = $("r1-bar");
    var note = $("r1-bar-note");
    if (shares <= 0) {
      bar.style.width = "0%";
      note.textContent = "";
    } else if (th) {
      bar.style.width = Math.round(th.progress * 100) + "%";
      note.textContent = "다음 한 주 배정까지 " + (100 - Math.round(th.progress * 100)) + "% 남았습니다.";
    } else {
      bar.style.width = "0%";
      note.textContent = "";
    }

    /* 안내 박스 */
    var call = $("r1-thresh");
    call.className = "callout";
    if (shares <= 0) {
      call.classList.add("bad");
      call.innerHTML = "가용 자금이 최소 청약 증거금(" + fmtInt(C.depositFor(s.minUnit, s.price, s.depositPct)) +
        "원)에 못 미칩니다. 자금을 늘리거나 최소 주수를 낮춰 보세요.";
    } else if (th) {
      call.innerHTML = "한 주 더 받으려면 <b>" + fmtInt(th.totalSharesNeeded) + "주</b>까지 청약해야 합니다 " +
        "(+" + fmtInt(th.extraShares) + "주, 증거금 <b>+" + C.shortWon(th.extraDeposit) + "</b>).";
    } else {
      call.classList.add("info");
      call.textContent = "경쟁률과 균등 비중을 입력하면 추가납입 경계선을 계산합니다.";
    }

    /* 힌트 */
    if (mode === "cash") {
      $("p1-shares-hint").textContent = s.price > 0
        ? C.shortWon(s.cash) + "으로 " + fmtInt(shares) + "주 청약 가능 (최소 " + fmtInt(s.minUnit) + "주 단위)"
        : "공모가를 입력하세요.";
    } else {
      $("p1-shares-hint").textContent = "필요 증거금 " + C.shortWon(alloc.deposit);
    }

    last1 = { shares: shares, price: s.price, alloc: alloc, state: s, th: th };
    syncCashChips();
    updateDash();

    /* 2번 계산기 연동 */
    if (!p2Touched.price && s.price > 0) setNum($("p2-price"), s.price);
    if (!p2Touched.shares && alloc.totalRounded > 0) setNum($("p2-shares"), alloc.totalRounded);
    if (!$("panel-profit").hidden) computeProfit();
  }

  /* 입력 이벤트 */
  function onChange() {
    computeDeposit();
    if (!$("panel-turn").hidden) computeTurn();
  }

  /* 청약 방식 전환 */
  function setMode(m) {
    mode = m;
    $("mode-cash").classList.toggle("is-on", m === "cash");
    $("mode-shares").classList.toggle("is-on", m === "shares");
    $("wrap-cash").hidden = m !== "cash";
    $("wrap-shares").hidden = m !== "shares";
    computeDeposit();
  }
  $("mode-cash").addEventListener("click", function () { setMode("cash"); });
  $("mode-shares").addEventListener("click", function () { setMode("shares"); });

  /* 경쟁률 슬라이더 ↔ 숫자 연동 */
  var ratioRange = $("p1-ratio"), ratioNum = $("p1-ratio-num");
  var ratioLabel = $("p1-ratio-label");
  function syncRatio(v, fromRange) {
    v = Math.max(0, Math.round(v));
    if (fromRange) setNum(ratioNum, v);
    else ratioRange.value = Math.min(4000, Math.max(50, v));
    ratioLabel.textContent = fmtInt(v) + " : 1";
    onChange();
  }
  ratioRange.addEventListener("input", function () { syncRatio(+ratioRange.value, true); });
  bindNum(ratioNum, {});
  ratioNum.addEventListener("input", function () { syncRatio(numVal(ratioNum), false); });

  /* 칩 */
  bindChips("p1-min-chips", function (v) { setNum($("p1-min"), +v); computeDeposit(); });
  bindChips("p1-dep-chips", function (v) { setNum($("p1-dep"), +v); computeDeposit(); });
  bindChips("p1-eq-chips", function (v) { setNum($("p1-eq"), +v, true); computeDeposit(); });
  bindChips("p2-fee-chips", function (v) { setNum($("p2-fee"), +v); computeProfit(); });

  ["p1-price", "p1-min", "p1-dep", "p1-cash", "p1-shares", "p1-eq", "p1-eqpct"].forEach(function (id) {
    bindNum($(id), { decimal: id === "p1-eq" });
  });

  /* ================= 2. 수익률 ================= */
  var UP_ROWS = [
    { up: -20, label: "-20%", cls: "" },
    { up: 30, label: "+30%", cls: "" },
    { up: 60, label: "+60%", cls: "" },
    { up: 100, label: "+100%", cls: "", note: "따블" },
    { up: 150, label: "+150%", cls: "" },
    { up: 200, label: "+200%", cls: "" },
    { up: 300, label: "+300%", cls: "is-cap", note: "따따블 · 상한" }
  ];

  function computeProfit() {
    var shares = numVal($("p2-shares"));
    var price = numVal($("p2-price"));
    var fee = numVal($("p2-fee"));
    var rate = numVal($("p2-sellrate"));

    $("r2-fee").textContent = fmtInt(fee) + "원";
    $("r2-rate").textContent = (Math.round(rate * 1000) / 1000) + "%";
    $("r2-basis").textContent = C.shortWon(price * shares + fee);

    var be = C.breakEven({ price: price, shares: shares, fee: fee, sellRatePct: rate });
    var tbody = $("r2-rows");

    if (!be || !price) {
      $("r2-be").textContent = "0";
      $("r2-be-sub").textContent = "배정(예상) 주수를 입력하세요";
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#6b7c93;padding:18px">배정 예상 주수를 입력하면 표가 채워집니다.</td></tr>';
      updateDash();
      return;
    }

    $("r2-be").textContent = fmtInt(be.price);
    var perShare = be.price - price;
    $("r2-be-sub").textContent = "공모가 대비 +" + fmtInt(perShare) + "원 (+" +
      (Math.round(be.premiumPct * 10) / 10).toFixed(1) + "%) · " +
      fmtInt(shares) + "주 기준";

    var rows = C.scenarios({
      price: price, shares: shares, fee: fee, sellRatePct: rate,
      ups: UP_ROWS.map(function (r) { return r.up; })
    });

    var html = "";
    html += '<tr class="is-be"><td>손익분기<small>수수료 포함</small></td><td>' + fmtInt(be.price) +
      '원</td><td class="' + (be.price * shares * (1 - rate / 100) - be.basis >= 0 ? "plus" : "minus") + '">' +
      (be.price * shares * (1 - rate / 100) - be.basis >= 0 ? "+" : "") +
      fmtInt(be.price * shares * (1 - rate / 100) - be.basis) + '원</td><td>±0%</td></tr>';

    rows.forEach(function (r, i) {
      var meta = UP_ROWS[i] || {};
      var cls = meta.cls || "";
      var sign = r.net >= 0 ? "+" : "";
      var roiCls = r.net >= 0 ? "plus" : "minus";
      html += '<tr class="' + cls + '"><td>' + meta.label + (meta.note ? "<small>" + meta.note + "</small>" : "") +
        '</td><td>' + fmtInt(r.sell) + '원</td><td class="' + roiCls + '">' + sign + fmtInt(r.net) +
        '원</td><td class="' + roiCls + '">' + sign + (Math.round(r.roi * 10) / 10).toFixed(1) + '%</td></tr>';
    });
    tbody.innerHTML = html;
    updateDash();
  }

  ["p2-shares", "p2-fee", "p2-price"].forEach(function (id) {
    bindNum($(id), {});
  });
  bindNum($("p2-sellrate"), { decimal: true });
  ["p2-shares", "p2-price"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      p2Touched[id === "p2-shares" ? "shares" : "price"] = true;
      computeProfit();
    });
  });
  $("p2-sellrate").addEventListener("input", computeProfit);

  /* ================= 3. 자금 회전 ================= */
  var SIDE_KEYS = ["name", "price", "minUnit", "start", "end", "refund"];

  function readSide(p) {
    return {
      name: $(p + "-name").value.trim() || (p === "p3-a" ? "A 종목" : "B 종목"),
      price: numVal($(p + "-price")),
      minUnit: Math.max(1, numVal($(p + "-min"))),
      start: $(p + "-start").value,
      end: $(p + "-end").value,
      refund: $(p + "-refund").value
    };
  }

  function dateLabel(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
    if (!m) return { md: "날짜 없음", wd: "" };
    var days = ["일", "월", "화", "수", "목", "금", "토"];
    var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return { md: (+m[2]) + "/" + (+m[3]), wd: days[dt.getUTCDay()] };
  }

  function computeTurn() {
    var cash = numVal($("p3-cash")) * 10000;
    var ratio = numVal($("p3-ratio"));
    var splitPct = numVal($("p3-split"));
    var a = readSide("p3-a");
    var b = readSide("p3-b");

    var r = C.planTurnover({
      cash: cash, ratio: ratio, equalEst: 1, depositPct: 50, splitPct: splitPct, a: a, b: b
    });

    var v = $("r3-verdict");
    v.className = "verdict";

    var canSplit = r.mode === "overlap" || r.mode === "edge";
    $("split-field").hidden = !canSplit;
    $("p3-split-label").textContent = "A " + splitPct + "%";

    var gapText = r.gap == null ? "" : (r.gap > 0 ? "환불일이 마감일보다 " + r.gap + "일 앞섭니다" : "마감일과 환불일이 " + Math.abs(r.gap) + "일 차이입니다");

    if (r.mode === "unknown") {
      v.classList.add("bad");
      v.innerHTML = "날짜를 모두 입력해 주세요" + "<small>청약 마감일과 환불일이 있어야 자금이 겹치는지 계산할 수 있습니다.</small>";
    } else if (r.mode === "chain") {
      v.classList.add("ok");
      v.innerHTML = "이어서 청약할 수 있습니다" +
        "<small>A 환불금이 B 청약 마감일보다 " + r.gap + "일 앞서 도착합니다. 같은 돈으로 두 종목을 순서대로 넣는 계획입니다.</small>";
    } else if (r.mode === "edge") {
      v.classList.add("warn");
      v.innerHTML = "환불일과 B 마감일이 같은 날입니다" +
        "<small>당일 환불금은 마감 시간 뒤에 들어오는 경우가 많습니다. 환불금을 기다리는 대신 자금을 나눠 넣는 쪽이 안전합니다.</small>";
    } else {
      v.classList.add("warn");
      v.innerHTML = "자금이 겹칩니다" +
        "<small>B 청약 마감일이 A 환불일보다 " + Math.abs(r.gap) + "일 앞서, A에 넣은 증거금으로는 B를 청약할 수 없습니다. 아래 배분으로 나눠 넣으세요.</small>";
    }

    /* 타임라인 */
    var items = [];
    if (r.a) {
      items.push({
        date: a.end,
        html: "<b>" + a.name + " 청약 마감</b><br>증거금 <span class='amt'>" + C.shortWon(r.a.deposit) + "</span> · " +
              fmtInt(r.a.shares) + "주 청약" + (r.a.shares > 0 ? "" : " (최소 주수 미달)")
      });
      items.push({
        date: a.refund,
        html: "<b>" + a.name + " 환불일</b><br>배정 " + fmtInt(r.a.totalShares) + "주 · 환불 <span class='amt'>" +
              C.shortWon(r.a.refund) + "</span>"
      });
    }
    if (r.b) {
      items.push({
        date: b.start,
        html: "<b>" + b.name + " 청약 시작</b><br>" + dateLabel(b.start).md + "부터 " + dateLabel(b.end).md + "까지"
      });
      items.push({
        date: b.end,
        html: "<b>" + b.name + " 청약 마감</b><br>증거금 <span class='amt'>" + C.shortWon(r.b.deposit) + "</span> · " +
              fmtInt(r.b.shares) + "주 청약" + (r.b.shares > 0 ? "" : " (최소 주수 미달)")
      });
    }
    items = items.filter(function (it) { return !!it.date; });
    items.sort(function (x, y) {
      return (C.dayDiff("2000-01-01", x.date) || 0) - (C.dayDiff("2000-01-01", y.date) || 0);
    });

    var tl = "";
    items.forEach(function (it) {
      var d = dateLabel(it.date);
      tl += '<div class="tl-item"><div class="tl-date">' + d.md + "<small>" + d.wd + "요일</small></div>" +
        '<div class="tl-body">' + it.html + "</div></div>";
    });
    $("r3-timeline").innerHTML = tl || '<p class="hint">날짜를 입력하면 일정이 그려집니다.</p>';

    $("r3-a-dep").textContent = r.a ? C.shortWon(r.a.deposit) : "-";
    $("r3-b-dep").textContent = r.b ? C.shortWon(r.b.deposit) : "-";
    $("r3-a-need-label").textContent = a.name + " 증거금";
    $("r3-b-need-label").textContent = b.name + " 증거금";

    var note = $("r3-note");
    note.className = "callout";
    if (r.mode === "chain") {
      var availB = r.a.refund + r.a.spare;
      note.classList.add("ok");
      note.innerHTML = a.name + " 환불금 <b>" + C.shortWon(r.a.refund) + "</b>" +
        (r.a.spare > 0 ? "과 쓰고 남은 <b>" + C.shortWon(r.a.spare) + "</b>, 합쳐 <b>" + C.shortWon(availB) + "</b>으로 " : "으로 ") +
        b.name + " <b>" + fmtInt(r.b.shares) + "주</b>(증거금 " + C.shortWon(r.b.deposit) + ")를 청약할 수 있습니다." +
        (r.b.spare > 0 ? " " + b.name + "에서 " + C.shortWon(r.b.spare) + "이 남습니다." : "");
    } else if (r.mode === "edge" || r.mode === "overlap") {
      var short = Math.max(0, r.needBoth - cash);
      note.innerHTML = "A " + C.shortWon(r.a.deposit) + " (" + fmtInt(r.a.shares) + "주) + B " +
        C.shortWon(r.b.deposit) + " (" + fmtInt(r.b.shares) + "주) = <b>" + C.shortWon(r.totalDeposit) + "</b>, " +
        (r.leftover >= 0 ? "남는 돈 <b>" + C.shortWon(r.leftover) + "</b>." : "자금이 <b>" + C.shortWon(-r.leftover) + "</b> 부족합니다.") +
        (r.needBoth > 0 ? " 두 종목 모두 최소 주수로 넣으려면 <b>" + C.shortWon(r.needBoth) + "</b>이 필요합니다" + (short > 0 ? " (현재 " + C.shortWon(short) + " 부족)." : ".") : "");
    } else {
      note.classList.add("bad");
      note.textContent = "청약 마감일과 환불일을 입력하면 계획을 세워 드립니다.";
    }

    $("r3-verdict").dataset.raw = JSON.stringify({ a: r.a, b: r.b, mode: r.mode, gap: r.gap });
    lastTurn = { a: a, b: b, r: r, cash: cash };
  }
  var lastTurn = null;

  ["p3-cash", "p3-ratio"].forEach(function (id) { bindNum($(id), {}); });
  ["p3-a-price", "p3-a-min", "p3-b-price", "p3-b-min"].forEach(function (id) { bindNum($(id), {}); });
  ["p3-cash", "p3-ratio", "p3-a-price", "p3-a-min", "p3-b-price", "p3-b-min",
   "p3-a-start", "p3-a-end", "p3-a-refund", "p3-b-start", "p3-b-end", "p3-b-refund",
   "p3-a-name", "p3-b-name"].forEach(function (id) {
    $(id).addEventListener("input", function () { clearPresetHighlight(); computeTurn(); });
    $(id).addEventListener("change", computeTurn);
  });
  $("p3-split").addEventListener("input", function () {
    $("p3-split-label").textContent = "A " + $("p3-split").value + "%";
    computeTurn();
  });

  function clearPresetHighlight() {
    qsa("#preset-row .chip").forEach(function (b) { b.classList.remove("is-on"); });
  }

  function applyPreset(i) {
    var p = C.PRESETS[i];
    if (!p) return;
    $("p3-a-name").value = p.a.name;
    setNum($("p3-a-price"), p.a.price);
    setNum($("p3-a-min"), p.a.minUnit);
    $("p3-a-start").value = p.a.start;
    $("p3-a-end").value = p.a.end;
    $("p3-a-refund").value = p.a.refund;
    $("p3-b-name").value = p.b.name;
    setNum($("p3-b-price"), p.b.price);
    setNum($("p3-b-min"), p.b.minUnit);
    $("p3-b-start").value = p.b.start;
    $("p3-b-end").value = p.b.end;
    $("p3-b-refund").value = p.b.refund;
    $("p3-split").value = 50;
    $("p3-split-label").textContent = "A 50%";
    $("preset-note").textContent = p.note;
    computeTurn();
  }
  qsa("#preset-row .chip").forEach(function (btn, i) {
    btn.addEventListener("click", function () {
      clearPresetHighlight();
      btn.classList.add("is-on");
      applyPreset(+btn.getAttribute("data-preset"));
    });
  });

  /* ================= 복사 · 이동 ================= */
  function copyResult() {
    if (!last1 || last1.shares <= 0) { toast("먼저 조건을 입력하세요"); return; }
    var s = last1.state, al = last1.alloc;
    var head = currentStock ? "[" + currentStock.name + " 청약 계산]\n" : "[공모주 청약 계산]\n";
    var text = head +
      "공모가 " + fmtInt(s.price) + "원 · 증거금률 " + s.depositPct + "%\n" +
      "청약 " + fmtInt(last1.shares) + "주 → 증거금 " + fmtInt(al.deposit) + "원\n" +
      "예상 배정: 균등 " + s.equalEst + "주 + 비례 " + al.propRounded + "주 = " + al.totalRounded + "주 (경쟁률 " + fmtInt(s.ratio) + ":1)\n" +
      "배정금액 " + fmtInt(al.allocCost) + "원 · 환불금 " + fmtInt(al.refund) + "원";
    if (currentStock) {
      text += "\n청약 " + rangeLabel(currentStock) + " · 환불 " + mdShort(currentStock.refund) + " · " + currentStock.broker;
    }
    copyText(text, "계산 결과를 복사했습니다");
  }

  $("r1-copy").addEventListener("click", copyResult);

  $("r1-to-profit").addEventListener("click", function () {
    if (last1) {
      p2Touched.shares = true;
      p2Touched.price = true;
      setNum($("p2-shares"), Math.max(1, last1.alloc.totalRounded));
      setNum($("p2-price"), last1.state.price);
    }
    showTab("profit");
  });

  $("r3-copy").addEventListener("click", function () {
    if (!lastTurn) { toast("먼저 일정을 입력하세요"); return; }
    var t = lastTurn;
    var text = "[공모주 자금 회전 계획]\n" +
      "가용 자금 " + C.shortWon(t.cash) + "\n" +
      t.a.name + " (" + t.a.start + "~" + t.a.end + ", 환불 " + t.a.refund + "): " +
      fmtInt(t.r.a.shares) + "주 · 증거금 " + fmtInt(t.r.a.deposit) + "원 · 환불 예상 " + fmtInt(t.r.a.refund) + "원\n" +
      t.b.name + " (" + t.b.start + "~" + t.b.end + ", 환불 " + t.b.refund + "): " +
      fmtInt(t.r.b.shares) + "주 · 증거금 " + fmtInt(t.r.b.deposit) + "원\n" +
      (t.r.mode === "chain" ? "→ A 환불금으로 B 이어 청약 가능" : "→ 자금 겹침, 나눠 청약 필요");
    copyText(text, "계획을 복사했습니다");
  });

  /* 확정 공모가가 데이터에 있으면 칩·계산기 모두 확정가를 쓴다 */
  function applyConfirmedPrices() {
    (C.STOCKS || []).forEach(function (s) {
      var info = infoFor(s.id);
      if (info && typeof info.confirmed === "number" && info.confirmed > 0) {
        s.price = info.confirmed;
        s.bandTop = false;
      }
    });
  }

  /* ================= 초기 실행 ================= */
  function defaultStockId() {
    var today = isoOf(localToday());
    var open = null, upcoming = null;
    (C.STOCKS || []).forEach(function (s) {
      var ph = window.Fresh ? Fresh.stockPhase(s, today) : "open";
      if (ph === "open" && !open) open = s.id;
      if (ph === "upcoming" && !upcoming) upcoming = s.id;
    });
    return open || upcoming || "destin";
  }

  bindOneTouch();
  bindCalendar();
  applyConfirmedPrices();
  collectCalendar();
  renderStockChips();
  renderMonth();
  renderFresh();
  setMode("cash");
  var deepStock = paramStock();
  selectStock(deepStock && findStock(deepStock) ? deepStock : defaultStockId());
  if (deepStock && findStock(deepStock)) setTimeout(flashDash, 120);
  computeDeposit();
  computeProfit();
  computeTurn();

  var hash = location.hash.slice(1);
  if (TAB_ALIAS[hash]) hash = TAB_ALIAS[hash];
  if (TAB_NAMES.indexOf(hash) >= 0) showTab(hash);

  /* 예전 링크(#detail)로 들어오면 상세 영역을 펼쳐서 보여 준다 */
  if (hash === "detail") {
    var df = $("detail");
    if (df) {
      df.open = true;
      setTimeout(function () { df.scrollIntoView({ behavior: "auto", block: "start" }); }, 80);
    }
  }

  /* 브라우저 뒤로·앞으로, 해시 직접 변경 */
  window.addEventListener("hashchange", function () {
    var h = location.hash.slice(1);
    if (TAB_ALIAS[h]) h = TAB_ALIAS[h];
    if (TAB_NAMES.indexOf(h) < 0) return;
    var panel = $("panel-" + h);
    if (panel && !panel.hidden) return;
    showTab(h);
  });
})();
