/* 공모주 청약 정보 — Q&A · 자유게시판 (프런트)
   글 저장·조회·삭제는 동주 님 구글 계정의 Apps Script 웹앱(QA_API)이 맡는다.
   로그인 없이 add / list / del 세 가지 동작만 쓴다.

   ※ Apps Script 웹앱은 POST 뒤 리디렉션된 응답을 브라우저가 읽지 못한다(405/HTML).
     그래서 "보내고 → 목록을 다시 읽어 실제 반영 여부로 확인"하는 방식으로 처리한다.
     화면은 textContent로만 그려 XSS를 막는다. */
(function () {
  "use strict";

  var QA_API = "https://script.google.com/macros/s/AKfycbyFMhOzZYnWYCs3-RpH3AmwKfP-mzF16Fn3ur3U9xHfzp_iK4P81PN2cMnOXHJpylZh/exec";
  var QA = { cat: "질문", filter: "all", items: [], loading: false, inited: false };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function ready() { return QA_API && QA_API.indexOf("https://") === 0; }
  function key(it) { return String(it.title || "") + "\u0000" + String(it.body || ""); }

  function status(msg, isErr) {
    var p = $("qaStatus");
    if (!p) return;
    p.textContent = msg;
    p.classList.toggle("is-err", !!isErr);
  }

  function ago(ms) {
    if (!ms) return "";
    var d = Date.now() - Number(ms);
    if (d < 0) d = 0;
    var m = Math.floor(d / 60000);
    if (m < 1) return "방금 전";
    if (m < 60) return m + "분 전";
    var h = Math.floor(m / 60);
    if (h < 24) return h + "시간 전";
    var dd = Math.floor(h / 24);
    if (dd < 7) return dd + "일 전";
    var dt = new Date(Number(ms));
    return (dt.getMonth() + 1) + "월 " + dt.getDate() + "일";
  }

  /* ---------- 목록 읽기 ---------- */
  function fetchItems() {
    return fetch(QA_API + "?action=list&_=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) { return (d && d.items) || []; })
      .catch(function () { return jsonpItems(); });
  }

  function jsonpItems() {
    return new Promise(function (resolve) {
      var name = "qaJsonp_" + Date.now() + Math.floor(Math.random() * 1000);
      var s = document.createElement("script");
      var settled = false;
      function done(items) {
        if (settled) return;
        settled = true;
        try { delete window[name]; } catch (e) { window[name] = undefined; }
        if (s.parentNode) s.parentNode.removeChild(s);
        resolve(items);
      }
      window[name] = function (data) { done((data && data.items) || []); };
      s.onerror = function () { done(null); };
      s.src = QA_API + "?action=list&callback=" + name + "&_=" + Date.now();
      document.head.appendChild(s);
      setTimeout(function () { done(null); }, 12000);
    });
  }

  function load() {
    var box = $("qaList");
    if (!box) return;
    if (!ready()) {
      box.innerHTML = "";
      box.appendChild(el("p", "qa-empty", "게시판 서버가 아직 연결되지 않았습니다. 잠시 뒤 다시 열어 주세요."));
      return;
    }
    if (QA.loading) return;
    QA.loading = true;
    if (!QA.items.length) {
      box.innerHTML = "";
      box.appendChild(el("p", "qa-empty", "글을 불러오는 중…"));
    }
    fetchItems().then(function (items) {
      QA.loading = false;
      if (!items) { fail(); return; }
      render(items);
    });
  }

  function fail() {
    var box = $("qaList");
    if (!box) return;
    box.innerHTML = "";
    box.appendChild(el("p", "qa-empty", "글 목록을 불러오지 못했습니다. 잠시 뒤 「↻ 새로고침」을 눌러 주세요."));
    var b = el("button", "btn btn-ghost btn-sm", "↻ 다시 시도");
    b.type = "button";
    b.addEventListener("click", load);
    box.appendChild(b);
  }

  function render(items) {
    QA.items = (items || []).slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    var box = $("qaList");
    if (!box) return;
    var list = QA.items.filter(function (it) {
      return QA.filter === "all" || it.category === QA.filter;
    });
    var cnt = $("qaCount");
    if (cnt) {
      cnt.textContent = QA.filter === "all"
        ? " " + QA.items.length + "개"
        : " " + list.length + "개 / 전체 " + QA.items.length + "개";
    }
    box.innerHTML = "";
    if (!list.length) {
      box.appendChild(el("p", "qa-empty", QA.items.length
        ? "이 분류에 올라온 글이 아직 없습니다."
        : "아직 올라온 글이 없습니다. 첫 글을 남겨 주세요."));
      return;
    }
    list.forEach(function (it) { box.appendChild(item(it)); });
  }

  function item(it) {
    var art = el("article", "qa-item");
    var top = el("div", "qa-item-top");
    var cat = it.category || "자유";
    var cls = cat === "질문" ? "is-q" : cat === "종목토론" ? "is-t" : "is-s";
    top.appendChild(el("span", "qa-badge " + cls, cat));
    top.appendChild(el("span", "qa-meta", (it.nickname || "익명") + " · " + ago(it.at)));
    var del = el("button", "qa-del", "삭제");
    del.type = "button";
    del.setAttribute("aria-label", "이 글 삭제");
    del.addEventListener("click", function () { remove(it); });
    top.appendChild(del);
    art.appendChild(top);
    art.appendChild(el("h3", "qa-title", it.title || "(제목 없음)"));

    var text = String(it.body || "");
    var body = el("p", "qa-body", text);
    art.appendChild(body);
    if (text.length > 260 || text.split("\n").length > 6) {
      body.classList.add("is-clamped");
      var more = el("button", "qa-more", "더 보기");
      more.type = "button";
      more.addEventListener("click", function () {
        var on = body.classList.toggle("is-clamped");
        more.textContent = on ? "더 보기" : "접기";
      });
      art.appendChild(more);
    }
    if (it.answer) {
      var ans = el("div", "qa-answer");
      ans.appendChild(el("b", null, "↳ 운영자 답변"));
      ans.appendChild(el("p", null, it.answer));
      art.appendChild(ans);
    }
    return art;
  }

  /* ---------- 보내기 (응답을 기다리지 않고 최대 6초에서 끊는다) ---------- */
  function send(payload) {
    var req = fetch(QA_API, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow"
    }).then(function (r) { return r.text(); }).then(function () {
      return { ok: true };
    }).catch(function () { return formPost(payload); });

    var timeout = new Promise(function (resolve) {
      setTimeout(function () { resolve({ ok: true, unknown: true }); }, 6000);
    });
    return Promise.race([req, timeout]);
  }

  function formPost(payload) {
    return new Promise(function (resolve) {
      var name = "qaFrame" + Date.now();
      var frame = document.createElement("iframe");
      frame.name = name;
      frame.style.display = "none";
      document.body.appendChild(frame);
      var f = document.createElement("form");
      f.method = "POST";
      f.action = QA_API;
      f.target = name;
      f.style.display = "none";
      Object.keys(payload).forEach(function (k) {
        var i = document.createElement("input");
        i.type = "hidden";
        i.name = k;
        i.value = payload[k] == null ? "" : String(payload[k]);
        f.appendChild(i);
      });
      document.body.appendChild(f);
      var settled = false;
      function done(res) {
        if (settled) return;
        settled = true;
        resolve(res);
        setTimeout(function () {
          if (frame.parentNode) frame.parentNode.removeChild(frame);
          if (f.parentNode) f.parentNode.removeChild(f);
        }, 1500);
      }
      frame.onload = function () { done({ ok: true }); };
      try { f.submit(); } catch (e) { done({ ok: false, error: "전송하지 못했습니다." }); }
      setTimeout(function () { done({ ok: true, unknown: true }); }, 5000);
    });
  }

  /* 목록을 몇 번 다시 읽어 실제 반영을 확인한다 */
  function poll(test, tries, gap) {
    return fetchItems().then(function (items) {
      if (items && test(items)) return items;
      if (tries <= 1) return items;
      return new Promise(function (res) { setTimeout(res, gap); }).then(function () {
        return poll(test, tries - 1, gap);
      });
    });
  }

  function remove(it) {
    if (!ready()) return;
    var pw = window.prompt("글을 지우려면 작성할 때 넣은 비밀번호(숫자)를 입력하세요.\n비밀번호 없이 쓴 글은 운영자가 지웁니다.");
    if (pw == null) return;
    pw = pw.replace(/\s+/g, "");
    if (!/^[0-9]{2,8}$/.test(pw)) { window.alert("숫자로 된 비밀번호를 입력해 주세요."); return; }
    status("삭제하는 중…");
    send({ action: "del", id: it.id, pw: pw }).then(function () {
      return poll(function (items) {
        return items.every(function (x) { return x.id !== it.id; });
      }, 4, 1800);
    }).then(function (items) {
      var gone = (items || []).every(function (x) { return x.id !== it.id; });
      render(items || QA.items);
      if (gone) {
        status("삭제되었습니다.");
      } else {
        status("");
        window.alert("삭제하지 못했습니다. 삭제용 비밀번호가 맞는지 확인해 주세요.\n(비밀번호 없이 쓴 글은 운영자가 지웁니다.)");
      }
    });
  }

  function submit(ev) {
    ev.preventDefault();
    if (!ready()) { status("게시판 서버가 아직 연결되지 않았습니다.", true); return; }
    var title = ($("qaTitle").value || "").trim();
    var body = ($("qaBody").value || "").trim();
    var nick = ($("qaNick").value || "").trim();
    var pw = ($("qaPw").value || "").replace(/\s+/g, "");
    var hp = ($("qaHp").value || "").trim();
    if (title.length < 2) { status("제목을 2자 이상 적어 주세요.", true); $("qaTitle").focus(); return; }
    if (body.length < 2) { status("내용을 2자 이상 적어 주세요.", true); $("qaBody").focus(); return; }
    if (pw && !/^[0-9]{4,8}$/.test(pw)) { status("삭제용 비밀번호는 숫자 4~8자리로 정해 주세요.", true); $("qaPw").focus(); return; }
    var btn = $("qaSubmit");
    btn.disabled = true;
    btn.textContent = "등록 중…";
    status("등록하는 중…");
    var want = key({ title: title, body: body });
    send({ action: "add", category: QA.cat, nickname: nick, title: title, body: body, pw: pw, hp: hp })
      .then(function () {
        return poll(function (items) {
          return items.some(function (x) { return key(x) === want; });
        }, 4, 1800);
      })
      .then(function (items) {
        var ok = (items || []).some(function (x) { return key(x) === want; });
        if (ok) {
          $("qaTitle").value = "";
          $("qaBody").value = "";
          $("qaPw").value = "";
          counts();
          status("등록되었습니다. 아래 목록에서 확인하세요.");
          render(items);
        } else {
          status("등록하지 못했습니다. 잠시 뒤 다시 시도해 주세요.", true);
        }
      })
      .catch(function () { status("등록 중 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.", true); })
      .then(function () { btn.disabled = false; btn.textContent = "글 남기기"; });
  }

  function counts() {
    var t = $("qaTitle"), b = $("qaBody");
    var tl = $("qaTitleLen"), bl = $("qaBodyLen");
    if (t && tl) tl.textContent = t.value.length;
    if (b && bl) bl.textContent = b.value.length;
  }

  function init() {
    var form = $("qaForm");
    if (!form || QA.inited) return;
    QA.inited = true;
    form.addEventListener("submit", submit);

    var cats = $("qaCats");
    if (cats) {
      Array.prototype.forEach.call(cats.querySelectorAll(".chip"), function (b) {
        b.addEventListener("click", function () {
          QA.cat = b.getAttribute("data-cat");
          Array.prototype.forEach.call(cats.querySelectorAll(".chip"), function (x) {
            x.classList.toggle("is-on", x === b);
          });
          var now = $("qaCatNow");
          if (now) now.textContent = QA.cat;
        });
      });
    }

    var filter = $("qaFilter");
    if (filter) {
      Array.prototype.forEach.call(filter.querySelectorAll(".chip"), function (b) {
        b.addEventListener("click", function () {
          QA.filter = b.getAttribute("data-filter");
          Array.prototype.forEach.call(filter.querySelectorAll(".chip"), function (x) {
            x.classList.toggle("is-on", x === b);
          });
          render(QA.items);
        });
      });
    }

    var t = $("qaTitle"), bd = $("qaBody");
    if (t) t.addEventListener("input", counts);
    if (bd) bd.addEventListener("input", counts);
    var rf = $("qaRefresh");
    if (rf) rf.addEventListener("click", load);
  }

  window.IPO_QA = { load: load };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
