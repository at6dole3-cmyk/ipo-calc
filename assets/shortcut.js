/* 홈 화면 바로가기(설치) 도우미
 * - beforeinstallprompt 가 오면 브라우저 기본 「설치」 팝업을 바로 띄운다.
 * - 지원하지 않는 환경(iOS·카톡 인앱·PC)은 기기별 1초 안내 모달을 보여 준다.
 * - 이미 홈 화면 앱(standalone)으로 열려 있으면 추가 버튼을 숨긴다. */
(function () {
  'use strict';

  var mq = window.matchMedia ? window.matchMedia.bind(window) : null;
  var standalone = (mq && (mq('(display-mode: standalone)').matches ||
                           mq('(display-mode: minimal-ui)').matches ||
                           mq('(display-mode: fullscreen)').matches)) ||
                   window.navigator.standalone === true;

  /* ---------- 서비스 워커: 설치 조건만 채우고 캐시는 하지 않는다 ---------- */
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  var appName = (document.querySelector('meta[name="application-name"]') || {}).content ||
                (document.title || '').split('·')[0].trim();
  var appUrl = location.origin + location.pathname.replace(/index\.html$/, '');
  var KEY = 'addhome-dismissed:' + location.pathname;

  var bar = document.getElementById('addBar');
  var modal = document.getElementById('addModal');
  var titleEl = document.getElementById('addModalTitle');
  var stepsEl = document.getElementById('addModalSteps');
  var noteEl = document.getElementById('addModalNote');
  var copyBtn = document.getElementById('addCopy');
  var triggers = [].slice.call(document.querySelectorAll('[data-add-home]'));
  var deferred = null;

  function hideAll() {
    if (bar) bar.hidden = true;
    [].forEach.call(document.querySelectorAll('[data-add-home], #addHomeBlock'), function (el) {
      el.hidden = true;
    });
  }

  if (standalone) {
    hideAll();
    document.documentElement.classList.add('is-standalone');
    return;
  }

  /* 이미 닫은 안내 바는 7일간 접어 둔다 */
  if (bar) {
    try {
      var until = Number(localStorage.getItem(KEY) || 0);
      if (Date.now() - until < 7 * 864e5) bar.hidden = true;
    } catch (e) {}
    var closeBtn = bar.querySelector('[data-add-close]');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        bar.hidden = true;
        try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {}
      });
    }
  }

  /* ---------- 기기별 안내 문구 ---------- */
  function env() {
    var ua = navigator.userAgent || '';
    var iOS = /iPad|iPhone|iPod/.test(ua) ||
              (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (/KAKAOTALK/i.test(ua)) return 'kakao';
    if (iOS) return 'ios';
    if (/Android/i.test(ua)) return 'android';
    return 'desktop';
  }

  var GUIDES = {
    kakao: {
      title: '카카오톡 안에서는 바로 추가할 수 없어요',
      steps: [
        '오른쪽 위 <b>⋯</b>(또는 아래쪽 메뉴)에서 <b>다른 브라우저로 열기</b>를 누르세요.',
        'Chrome·Safari로 열린 화면에서 <b>📲 바로가기 추가</b>를 다시 누르면 홈 화면에 추가됩니다.'
      ],
      note: '아래 <b>주소 복사</b>로 주소를 복사해 브라우저 주소창에 붙여 넣어도 됩니다.'
    },
    ios: {
      title: '아이폰은 공유 버튼으로 추가해요',
      steps: [
        '하단 가운데의 <b>공유 버튼 <span class="ah-glyph">□↑</span></b>을 누릅니다.',
        '목록을 조금 내려 <b>홈 화면에 추가</b>를 선택하세요.',
        '오른쪽 위 <b>추가</b>를 누르면 홈 화면에 아이콘이 생깁니다.'
      ],
      note: 'Safari가 아니라면 Chrome 등 사용 중인 브라우저의 공유 메뉴에서도 «홈 화면에 추가»가 있습니다.'
    },
    android: {
      title: '안드로이드는 메뉴에서 추가해요',
      steps: [
        '브라우저 오른쪽 위 <b>⋮</b> 메뉴를 엽니다. (삼성 인터넷은 오른쪽 아래 <b>☰</b>)',
        '<b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 선택하세요.',
        '<b>추가</b>를 누르면 홈 화면에 아이콘이 생깁니다.'
      ],
      note: 'Chrome·Edge는 조건이 맞으면 이 버튼을 누를 때 설치 팝업이 바로 뜹니다.'
    },
    desktop: {
      title: 'PC에서는 즐겨찾기나 설치로 추가해요',
      steps: [
        '<b>Ctrl+D</b>(맥 <b>⌘+D</b>)를 누르면 즐겨찾기(북마크)에 저장됩니다.',
        'Chrome·Edge는 주소창 오른쪽의 <b>설치 아이콘</b>을 누르면 앱처럼 창이 열립니다.',
        '즐겨찾기 막대에 끌어다 놓으면 클릭 한 번으로 열 수 있습니다.'
      ],
      note: null
    }
  };

  /* ---------- 모달 ---------- */
  var lastFocus = null;

  function openModal() {
    if (!modal) return;
    var g = GUIDES[env()] || GUIDES.desktop;
    if (titleEl) titleEl.textContent = g.title;
    if (stepsEl) {
      stepsEl.innerHTML = g.steps.map(function (s) { return '<li>' + s + '</li>'; }).join('');
    }
    if (noteEl) {
      if (g.note) { noteEl.innerHTML = g.note; noteEl.hidden = false; }
      else noteEl.hidden = true;
    }
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('ah-lock');
    var close = modal.querySelector('[data-add-close]');
    if (close) close.focus();
  }

  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove('ah-lock');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  if (modal) {
    [].forEach.call(modal.querySelectorAll('[data-add-close]'), function (el) {
      el.addEventListener('click', closeModal);
    });
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) closeModal();
    });
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var done = function () {
        copyBtn.textContent = '주소 복사됨 ✓';
        setTimeout(function () { copyBtn.textContent = '주소 복사'; }, 2000);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(appUrl).then(done, function () { fallbackCopy(done); });
      } else {
        fallbackCopy(done);
      }
    });
  }

  function fallbackCopy(done) {
    var t = document.createElement('textarea');
    t.value = appUrl;
    t.setAttribute('readonly', '');
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); done(); } catch (e) {}
    document.body.removeChild(t);
  }

  /* ---------- 추가 동작 ---------- */
  function feedback(msg) {
    var t = document.getElementById('ahToast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(feedback._t);
    feedback._t = setTimeout(function () { t.classList.remove('is-on'); }, 2600);
  }

  function onAdd() {
    if (deferred) {
      var p = deferred;
      deferred = null;
      try { p.prompt(); } catch (e) { openModal(); return; }
      if (p.userChoice && p.userChoice.then) {
        p.userChoice.then(function (res) {
          if (res && res.outcome === 'accepted') {
            hideAll();
            feedback('홈 화면에 추가되었습니다');
          }
        }).catch(function () {});
      }
      return;
    }
    openModal();
  }

  triggers.forEach(function (el) { el.addEventListener('click', onAdd); });

  /* 공유용: 주소 끝에 #add 를 붙여 열면 안내 모달이 바로 뜨다 */
  if (location.hash === '#add') setTimeout(openModal, 250);

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    if (bar) bar.hidden = false;
  });

  window.addEventListener('appinstalled', function () {
    deferred = null;
    hideAll();
    feedback('홈 화면에 추가되었습니다');
  });
})();
