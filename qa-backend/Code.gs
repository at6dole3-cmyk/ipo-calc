/**
 * 공모주 청약 계산기 — Q&A·자유게시판 백엔드 (Google Apps Script)
 * 시트: '공모주_QnA' (SHEET_ID) · 탭 'QnA'
 * 배포: 웹앱 · 실행 계정 '나' · 액세스 '모든 사용자'
 * 열: A id | B at(ms) | C cat | D nick | E title | F body | G pw(해시) | H answer | I hid
 * 답변: H열에 글을 쓰면 사이트에 '운영자 답변'으로 보입니다.
 * 숨김: I열에 y → 목록에서 사라집니다. 행을 지우면 완전 삭제.
 */
var SHEET_ID = '1wJY9KUoxA4LWnkYPzGyPj34m-7RCv78ZZ8YTBuEnVjM';
var SHEET_NAME = 'QnA';
var HEAD = ['id', 'at', 'cat', 'nick', 'title', 'body', 'pw', 'answer', 'hid'];
var CATS = ['질문', '자유', '종목토론'];

function out_(obj, cb) {
  var body = JSON.stringify(obj);
  if (cb) {
    return ContentService.createTextOutput(cb + '(' + body + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

function sh_() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEAD);
    sh.setFrozenRows(1);
  }
  return sh;
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  var cb = p.callback || '';
  try {
    return out_({ ok: 1, items: list_(p) }, cb);
  } catch (err) {
    return out_({ ok: 0, error: String(err) }, cb);
  }
}

function list_(p) {
  var rows = sh_().getDataRange().getValues();
  var items = [];
  var cat = String(p.category || '');
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0]) continue;
    if (String(r[8]) === 'y') continue;
    if (cat && cat !== 'all' && String(r[2]) !== cat) continue;
    items.push({
      id: String(r[0]), at: Number(r[1]) || 0, category: String(r[2] || '자유'),
      nickname: String(r[3] || ''), title: String(r[4] || ''),
      body: String(r[5] || ''), answer: String(r[7] || '')
    });
  }
  items.reverse();
  return items.slice(0, 200);
}

function doPost(e) {
  var b = {};
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { b = {}; }
  if (!b.action && e && e.parameter) b = e.parameter;
  try {
    if (b.action === 'del') return out_(del_(b));
    return out_(add_(b));
  } catch (err) {
    return out_({ ok: 0, error: String(err) });
  }
}

function clean_(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function hash_(s) {
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  var h = '';
  for (var i = 0; i < d.length; i++) h += ('0' + (d[i] & 0xFF).toString(16)).slice(-2);
  return h;
}

function add_(b) {
  if (clean_(b.hp, 40)) return { ok: 0, code: 'spam' };
  var cat = clean_(b.category, 20);
  if (CATS.indexOf(cat) < 0) cat = '자유';
  var nick = clean_(b.nickname, 20);
  var title = clean_(b.title, 80);
  var text = clean_(b.body, 1200);
  if (title.length < 2 || text.length < 2) return { ok: 0, code: 'short' };
  var sh = sh_();
  var now = Date.now();
  var last = sh.getLastRow();
  if (last >= 2) {
    var n = Math.min(5, last - 1);
    var recent = sh.getRange(last - n + 1, 1, n, 6).getValues();
    for (var i = 0; i < recent.length; i++) {
      if (String(recent[i][4]) === title && String(recent[i][5]) === text && now - (Number(recent[i][1]) || 0) < 60000) {
        return { ok: 1, id: String(recent[i][0]), duplicate: true };
      }
    }
  }
  var id = 'q' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36);
  var pw = String(b.pw == null ? '' : b.pw).replace(/[^0-9]/g, '').slice(0, 8);
  sh.appendRow([id, now, cat, nick, title, text, pw ? hash_(pw + id) : '', '', '']);
  return { ok: 1, id: id };
}

function del_(b) {
  var id = clean_(b.id, 40);
  var pw = String(b.pw == null ? '' : b.pw).replace(/[^0-9]/g, '');
  if (!id || !pw) return { ok: 0, code: 'pw' };
  var sh = sh_();
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) !== id) continue;
    if (!rows[i][6]) return { ok: 0, code: 'nopw' };
    if (String(rows[i][6]) !== hash_(pw + id)) return { ok: 0, code: 'pw' };
    sh.getRange(i + 1, 9).setValue('y');
    return { ok: 1 };
  }
  return { ok: 0, code: 'nf' };
}
