/* 친구에게 공유하기 — Web Share API + 클립보드 복사 폴백 */
(function () {
  var btn = document.querySelector('[data-share]');
  if (!btn) return;

  var url = btn.getAttribute('data-share-url') || (location.origin + location.pathname);
  var title = btn.getAttribute('data-share-title') || document.title;
  var text = btn.getAttribute('data-share-text') || '';
  var toastEl = null;
  var timer = null;

  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'sh-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(timer);
    timer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2400);
  }

  function legacyCopy() {
    var ta = document.createElement('textarea');
    ta.value = url;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? '링크를 복사했어요. 붙여넣기만 하면 됩니다.' : '주소창의 주소를 복사해 보내 주세요.');
  }

  function copyLink() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        toast('링크를 복사했어요. 붙여넣기만 하면 됩니다.');
      }, legacyCopy);
    } else {
      legacyCopy();
    }
  }

  btn.addEventListener('click', function () {
    if (navigator.share) {
      navigator.share({ title: title, text: text, url: url }).then(function () {
        toast('공유 창을 열었어요.');
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        copyLink();
      });
    } else {
      copyLink();
    }
  });
})();
