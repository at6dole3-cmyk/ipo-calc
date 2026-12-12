#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""공모주 청약 정보 — 정적 SEO 페이지 생성기
=================================================
`assets/calc.js`(STOCKS)와 `assets/ipo-info.js`(IPO_INFO)의 종목 데이터를 읽어
    ipo/index.html            전체 종목 목록 + 12월 일정 + FAQ
    ipo/<slug>/index.html     종목별 상세 (공모가·청약일·경쟁률·증거금·따블 수익표)
    sitemap.xml               메인 · /ipo/ · 종목별 · privacy
    robots.txt                Sitemap 안내
를 다시 만든다. 계산 수치는 assets/calc.js와 같은 규칙(증거금 50%, 균등 1주,
사용 수 반올림, 호가단위 올림, 매도 비용 1.5%)으로 파이썬에서 다시 계산한다.

사용법
    python3 build_seo.py          # 생성 후 목록 출력
    python3 build_seo.py --check  # 생성만 하고 git 변경 없음 (동일)

종목이 새로 추가되면 calc.js·ipo-info.js만 고치고 이 스크립트를 다시 돌리면 된다.
슬러그는 아래 SLUGS 표에 없으면 종목 id를 소문자로 쓴다.
"""

import html
import json
import math
import re
import sys
from datetime import date, datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent
SITE = "https://at6dole3-cmyk.github.io/ipo-calc"
BRAND = "공모주 청약 정보"
GA_ID = "G-SS4XHXTT4M"
ADSENSE_ID = "ca-pub-5570971405350442"
NAVER_VERIFY = "09d8041209e323e316320c3d155a511f88853c1a"
OG_IMAGE = SITE + "/assets/og-image.png?v=20261209"

# 화면에 그대로 찍는 출처 표기 (index.html·app.js와 같은 문구)
SRC_TEXT = "DART 전자공시 · 한국거래소 · 주관 증권사 공고 (38커뮤니케이션 참고)"

# 영문 slug (GitHub Pages 경로). 없으면 id 소문자를 쓴다.
SLUGS = {
    "davio": "dabio",
    "interx": "interx",
    "destin": "destinpower",
    "xenon": "xenon",
    "mds": "mds-korea",
    "pgT": "pgti",
    "kte": "kte",
}
NAME_FALLBACK = {"kte": "KTE"}

TODAY = date.today()


def stamp_of(info) -> str:
    """데이터 기준일(마지막 업데이트). updatedAt → updated → 오늘 순으로 본다."""
    return str((info or {}).get("updatedAt") or (info or {}).get("updated") or TODAY.isoformat())


def upd_badge(info) -> str:
    """첫 화면「마지막 업데이트」배지 — 2일 이상 지나면 주의(노랑) 톤."""
    iso = stamp_of(info)
    try:
        age = (TODAY - date.fromisoformat(iso)).days
    except ValueError:
        age = None
    if age is None:
        tone, note = "none", "기준일 확인 필요"
    elif age < 0:
        tone, note = "warn", "기준일이 오늘보다 뒤입니다"
    elif age >= 2:
        tone, note = "warn", "%d일 지난 데이터 · 새벽 3시 자동 최신화를 확인하세요" % age
    else:
        tone = "fresh"
        note = "오늘 최신 · 매일 새벽 3시 자동 최신화" if age == 0 else "어제 기준 · 매일 새벽 3시 자동 최신화"
    return ('<p class="upd-badge" data-tone="%s"><span class="ub-k">마지막 업데이트</span>'
            '<b class="ub-d">%s</b><span class="ub-note">%s</span></p>' % (tone, e(iso), e(note)))


# ────────────────────────────────────────────────────────────
# 1. JS 객체 리터럴 읽기 (calc.js · ipo-info.js는 순수 데이터 리터럴이다)
# ────────────────────────────────────────────────────────────
def strip_js_comments(src: str) -> str:
    out, i, n, quote = [], 0, len(src), None
    while i < n:
        c = src[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(src[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
            i += 1
            continue
        if c in "\"'`":
            quote = c
            out.append(c)
            i += 1
            continue
        if c == "/" and i + 1 < n and src[i + 1] == "/":
            while i < n and src[i] != "\n":
                i += 1
            continue
        if c == "/" and i + 1 < n and src[i + 1] == "*":
            j = src.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        out.append(c)
        i += 1
    return "".join(out)


class JSLiteral:
    """JS 객체/배열 리터럴 → 파이썬 dict/list. 이 프로젝트의 데이터 파일 전용."""

    def __init__(self, src: str):
        self.s = src
        self.i = 0

    def _ws(self):
        s = self.s
        while self.i < len(s) and s[self.i] in " \t\r\n,":
            self.i += 1

    def parse(self):
        self._ws()
        c = self.s[self.i]
        if c == "{":
            return self._obj()
        if c == "[":
            return self._arr()
        if c in "\"'":
            return self._str()
        if c.isdigit() or c in "-.":
            return self._num()
        return self._ident()

    def _obj(self):
        self.i += 1  # {
        out = {}
        while True:
            self._ws()
            if self.i >= len(self.s):
                raise ValueError("객체가 닫히지 않음")
            if self.s[self.i] == "}":
                self.i += 1
                return out
            if self.s[self.i] in "\"'":
                key = self._str()
            else:
                m = re.match(r"[A-Za-z0-9_$]+", self.s[self.i:])
                if not m:
                    raise ValueError("키를 읽을 수 없음: %r" % self.s[self.i:self.i + 40])
                key = m.group(0)
                self.i += len(key)
            self._ws()
            if self.s[self.i] != ":":
                raise ValueError("':' 없음: %r" % self.s[self.i:self.i + 40])
            self.i += 1
            out[key] = self.parse()

    def _arr(self):
        self.i += 1  # [
        out = []
        while True:
            self._ws()
            if self.i >= len(self.s):
                raise ValueError("배열이 닫히지 않음")
            if self.s[self.i] == "]":
                self.i += 1
                return out
            out.append(self.parse())

    def _str(self):
        q = self.s[self.i]
        self.i += 1
        buf = []
        while self.i < len(self.s):
            c = self.s[self.i]
            if c == "\\":
                nxt = self.s[self.i + 1]
                buf.append({"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f"}.get(nxt, nxt))
                self.i += 2
                continue
            if c == q:
                self.i += 1
                return "".join(buf)
            buf.append(c)
            self.i += 1
        raise ValueError("문자열이 닫히지 않음")

    def _num(self):
        m = re.match(r"-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?", self.s[self.i:])
        txt = m.group(0)
        self.i += len(txt)
        return float(txt) if ("." in txt or "e" in txt or "E" in txt) else int(txt)

    def _ident(self):
        m = re.match(r"[A-Za-z_$][A-Za-z0-9_$]*", self.s[self.i:])
        if not m:
            raise ValueError("값을 읽을 수 없음: %r" % self.s[self.i:self.i + 40])
        self.i += len(m.group(0))
        return {"true": True, "false": False, "null": None, "undefined": None}.get(m.group(0))


def load_js_object(path: Path, anchor: str):
    src = strip_js_comments(path.read_text(encoding="utf-8"))
    idx = src.index(anchor) + len(anchor)
    while src[idx] in " \t\r\n=":
        idx += 1
    return JSLiteral(src[idx:]).parse()


def load_data():
    calc = strip_js_comments((BASE / "assets/calc.js").read_text(encoding="utf-8"))
    head = "var STOCKS = "
    stocks = JSLiteral(calc[calc.index(head) + len(head):]).parse()
    info = load_js_object(BASE / "assets/ipo-info.js", "window.IPO_INFO =")
    return stocks, info


# ────────────────────────────────────────────────────────────
# 2. 계산 (assets/calc.js 와 같은 규칙)
# ────────────────────────────────────────────────────────────
def round_half_up(x):
    return int(math.floor(x + 0.5 + 1e-9))


def floor_to(v, step):
    if not step or step <= 0:
        return int(math.floor(v + 1e-9))
    return int(math.floor(v / step + 1e-9)) * step


def tick_size(p):
    if p < 2000:
        return 1
    if p < 5000:
        return 5
    if p < 20000:
        return 10
    if p < 50000:
        return 50
    if p < 200000:
        return 100
    if p < 500000:
        return 500
    return 1000


def ceil_tick(p):
    if not (p > 0):
        return 0
    t = tick_size(p)
    return int(math.ceil(p / t - 1e-9) * t)


def deposit_for(shares, price, pct):
    return int(round(shares * price * pct / 100.0))


def shares_for_cash(cash, price, pct, unit):
    unit = max(1, int(round(unit or 1)))
    per = price * pct / 100.0
    if not (cash > 0) or not (per > 0):
        return 0
    return floor_to(cash / per, unit)


def allocation(shares, price, pct, ratio, equal_est=1, equal_pct=50):
    prop_exact = shares * (1 - equal_pct / 100.0) / ratio if ratio > 0 else 0.0
    total_rounded = min(round_half_up(equal_est + prop_exact), shares)
    total_floor = min(int(math.floor(equal_est)) + int(math.floor(prop_exact + 1e-9)), shares)
    deposit = deposit_for(shares, price, pct)
    alloc_cost = int(round(total_rounded * price))
    return {
        "shares": shares,
        "propExact": prop_exact,
        "propRounded": round_half_up(prop_exact),
        "equalEst": equal_est,
        "totalRounded": total_rounded,
        "totalFloor": total_floor,
        "deposit": deposit,
        "allocCost": alloc_cost,
        "refund": max(0, deposit - alloc_cost),
    }


def scenario(price, shares, fee, sell_rate_pct, up):
    if shares <= 0:
        return None
    sell = ceil_tick(price * (1 + up / 100.0))
    gross = sell * shares
    sell_cost = gross * sell_rate_pct / 100.0
    basis = price * shares + fee
    net = gross - sell_cost - basis
    return {
        "up": up,
        "sell": sell,
        "gross": gross,
        "net": net,
        "roi": (net / basis * 100.0) if basis > 0 else 0.0,
    }


# ────────────────────────────────────────────────────────────
# 3. 표시 유틸
# ────────────────────────────────────────────────────────────
def e(x):
    return html.escape("" if x is None else str(x))


def won(n):
    return "%s" % format(int(round(n or 0)), ",")


def num(x):
    if isinstance(x, float) and abs(x - round(x)) > 1e-9:
        return ("%.2f" % x).rstrip("0").rstrip(".")
    return format(int(round(x or 0)), ",")


def pct(x, digits=2):
    if x is None:
        return "–"
    if 0 < abs(x) < 0.01:
        digits = 3
    return ("%." + str(digits) + "f%%") % x


def _batchim(word):
    """마지막 글자에 받침이 있으면 True (한글 음절 기준)"""
    ch = word[-1]
    if "가" <= ch <= "힣":
        return (ord(ch) - 0xAC00) % 28 != 0
    return False


def eul(word):
    """을/를"""
    return word + ("을" if _batchim(word) else "를")


def neun(word):
    """은/는"""
    return word + ("은" if _batchim(word) else "는")


def eok(v):
    if not v or v <= 0:
        return "–"
    return "%s억 원" % (format(round(v / 1e7, 1), ","))


def mdtxt(iso):
    """2026-12-11 → 12/11(금)"""
    if not iso:
        return "–"
    try:
        d = datetime.strptime(iso, "%Y-%m-%d").date()
    except ValueError:
        return iso
    wd = "월화수목금토일"[d.weekday()]
    return "%d/%d(%s)" % (d.month, d.day, wd)


def rating_tone(r):
    if not isinstance(r, int):
        return "pending"
    if r >= 4:
        return "high"
    if r == 3:
        return "mid"
    return "low"


def status_of(s):
    """청약 상태 문구·색"""
    try:
        st = datetime.strptime(s["start"], "%Y-%m-%d").date()
        en = datetime.strptime(s["end"], "%Y-%m-%d").date()
    except Exception:
        return ("일정 확인", "pending")
    if TODAY < st:
        return ("청약 예정", "soon")
    if st <= TODAY <= en:
        return ("청약 중", "live")
    return ("청약 마감", "done")


# ────────────────────────────────────────────────────────────
# 4. 공통 HTML 조각
# ────────────────────────────────────────────────────────────
LOGO_SVG = (
    '<svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" style="display:block">'
    '<circle cx="20" cy="20" r="19" fill="#0a1426" stroke="#2f6bff" stroke-width="2"/>'
    '<circle cx="20" cy="20" r="15.5" fill="none" stroke="#f5b335" stroke-width="1.2"/>'
    '<path d="M11 28V12h4.2l4.8 9.2L24.8 12H29v16h-3.6v-9.6L21.3 26h-2.6l-4.1-7.6V28H11z" fill="#f4f8ff"/>'
    "</svg>"
)

PAGE_CSS = """<style>
.ipo-crumb{margin:0;padding:10px 18px 0;font-size:12px;color:var(--muted)}
.ipo-crumb a{color:var(--muted);text-decoration:none}
.ipo-crumb a:hover{color:var(--brand-d);text-decoration:underline}
.ipo-crumb span[aria-current]{color:var(--ink);font-weight:700}
.ipo-cta{flex:none;background:#fff;color:var(--navy);font-size:12.5px;font-weight:800;
  padding:8px 13px;border-radius:10px;text-decoration:none;white-space:nowrap}
.ipo-cta:hover{background:#dce8ff}
.ipo-main{padding:18px 0 40px;display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.ipo-main>*{min-width:0}
.ipo-h2{margin:0 0 12px;font-size:16.5px;letter-spacing:-.3px}
.ipo-p{margin:0 0 10px;font-size:13.6px;line-height:1.72;color:var(--body);word-break:keep-all}
.ipo-p:last-child{margin-bottom:0}
.ipo-p b{color:var(--ink)}
.ipo-cta-box{display:flex;flex-wrap:wrap;gap:9px}
.ipo-status{display:inline-block;font-size:11.5px;font-weight:800;border-radius:999px;padding:3px 9px;letter-spacing:0}
.ipo-status.is-live{background:#fdeeee;color:#c0392f}
.ipo-status.is-soon{background:#eaf1ff;color:#1d51d0}
.ipo-status.is-done{background:#f2f5f9;color:#5d6f88}
.ipo-list{display:grid;grid-template-columns:1fr;gap:10px;margin:0;padding:0;list-style:none}
@media(min-width:700px){.ipo-list{grid-template-columns:1fr 1fr}}
.ipo-card{display:block;border:1px solid var(--line);border-radius:14px;padding:13px 14px;
  background:#fff;text-decoration:none;color:inherit;transition:.15s}
.ipo-card:hover{border-color:#c2d2e9;box-shadow:0 9px 22px rgba(14,32,58,.1);transform:translateY(-1px)}
.ipo-card-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}
.ipo-card-name{font-size:15.5px;font-weight:800;letter-spacing:-.3px}
.ipo-card-rate{font-size:11.5px;font-weight:800;color:var(--muted)}
.ipo-card dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:2px 10px;font-size:12.2px}
.ipo-card dt{color:var(--muted);font-weight:700}
.ipo-card dd{margin:0;color:var(--body);font-weight:700}
.ipo-nav{display:flex;flex-wrap:wrap;gap:7px;margin:0;padding:0;list-style:none}
.ipo-nav a{display:inline-block;border:1px solid var(--line);border-radius:9px;padding:6px 11px;
  font-size:12.5px;font-weight:700;color:var(--body);text-decoration:none;background:#f9fbfe}
.ipo-nav a:hover{border-color:#c2d2e9;background:#eef4ff;color:var(--brand-d)}
.ipo-nav a[aria-current]{background:var(--navy);border-color:var(--navy);color:#fff}
.ipo-faq details{border-top:1px solid var(--line);padding:11px 0}
.ipo-faq details:first-of-type{border-top:0;padding-top:0}
.ipo-faq summary{font-size:13.8px;font-weight:800;cursor:pointer;letter-spacing:-.2px}
.ipo-faq p{margin:7px 0 0;font-size:13.2px;line-height:1.7;color:var(--body);word-break:keep-all}
/* 좁은 화면에서 공모가 범위(8,000~11,000원)가 칸을 넘지 않게 */
@media(max-width:430px){.ipo-main .cc-value{font-size:13px;letter-spacing:-.5px}.ipo-main .cc-sub{font-size:10.2px}
  .ipo-tbl td small{font-size:9.8px}}
/* 좁은 화면: 표를 카드처럼 쌓아 가로 스크롤 없이 모든 칸을 보이게 한다 */
@media(max-width:560px){
  .ipo-tbl{display:block}
  .ipo-tbl thead{display:none}
  .ipo-tbl tbody{display:block}
  .ipo-tbl tr{display:block;border:1px solid var(--line);border-radius:11px;padding:9px 11px;margin:0 0 8px;background:#fbfcfe}
  .ipo-tbl tr:last-child{margin-bottom:0}
  .ipo-tbl th,.ipo-tbl td{display:flex;align-items:baseline;justify-content:space-between;gap:10px;
    border:0;padding:3px 0;text-align:right;white-space:normal;font-size:12.5px}
  .ipo-tbl td::before{content:attr(data-label);flex:none;color:var(--muted);font-weight:700;font-size:11.5px}
  .ipo-tbl td small{display:inline;margin-left:5px;font-size:10.5px}
}
.ipo-src{margin:12px 0 0;font-size:11.5px;line-height:1.6;color:var(--muted)}
.ipo-warn{background:#fff8ee;border:1px solid #f0e0b8;border-radius:12px;padding:12px 14px;
  font-size:12.8px;line-height:1.65;color:#7a5a12;margin:0 0 12px}
.ipo-cta-big{display:block;text-align:center;background:var(--brand);color:#fff;text-decoration:none;
  font-weight:800;font-size:15px;padding:15px 18px;border-radius:13px;letter-spacing:-.2px}
.ipo-cta-big:hover{background:var(--brand-d)}
.ipo-cta-big small{display:block;font-size:11.5px;font-weight:700;color:#d7e4ff;margin-top:3px}
.ipo-tbl{width:100%;border-collapse:collapse;font-size:12.8px}
.ipo-tbl th,.ipo-tbl td{border-bottom:1px solid var(--line);padding:9px 8px;text-align:right;white-space:nowrap}
.ipo-tbl th{font-size:11.5px;color:var(--muted);font-weight:800;background:#f7f9fd}
.ipo-tbl td:first-child,.ipo-tbl th:first-child{text-align:left}
.ipo-tbl td small{display:block;font-size:10.5px;color:var(--muted);font-weight:700}
.ipo-tbl .plus{color:var(--up);font-weight:800}
.ipo-tbl .minus{color:var(--down);font-weight:800}
</style>"""


def head(title, desc, keywords, canon, robots="index, follow", ld_blocks=(), assets="../../assets/"):
    ld = "\n".join(
        '<script type="application/ld+json">\n%s\n</script>' % json.dumps(b, ensure_ascii=False, indent=2)
        for b in ld_blocks
    )
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={ADSENSE_ID}" crossorigin="anonymous"></script>
<!-- Google tag (gtag.js) — GA4 방문자 통계 -->
<script async src="https://www.googletagmanager.com/gtag/js?id={GA_ID}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){{dataLayer.push(arguments);}}
  gtag('js', new Date());
  gtag('config', '{GA_ID}');
</script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="naver-site-verification" content="{NAVER_VERIFY}">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta name="keywords" content="{e(keywords)}">
<meta name="author" content="{BRAND}">
<meta name="robots" content="{robots}">
<link rel="canonical" href="{canon}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="{BRAND}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{canon}">
<meta property="og:image" content="{OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{OG_IMAGE}">
<meta name="theme-color" content="#0b1729">
<link rel="icon" href="{assets}favicon.svg" type="image/svg+xml">
<link rel="icon" href="{assets}icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" sizes="180x180" href="{assets}apple-touch-icon.png">
<link rel="manifest" href="{assets.replace('assets/', '')}manifest.webmanifest">
<link rel="stylesheet" href="{assets}style.css?v=29">
{PAGE_CSS}
{ld}
</head>"""


def topbar(prefix, chip_href, chip_text):
    return f"""<body>
<a class="skip" href="#main">본문으로 바로가기</a>
<header class="topbar">
  <div class="wrap topbar-inner">
    <a class="brand" href="{prefix}">
      <span class="brand-mark" aria-hidden="true" style="background:#0a1426;border-radius:50%;overflow:hidden">{LOGO_SVG}</span>
      <span class="brand-text">
        <strong>{BRAND}</strong>
        <small>월간 일정 · 계산기 · 종목 정보</small>
      </span>
    </a>
    <a class="ipo-cta" href="{chip_href}">{chip_text}</a>
  </div>
</header>"""


def footer(prefix, list_href=None):
    list_href = list_href or (prefix + "ipo/")
    return f"""<footer class="foot">
  <div class="wrap">
    <p class="foot-brand">Max Drive · {BRAND}</p>
    <p class="foot-links"><a href="{prefix}">계산기·월간 일정</a><span aria-hidden="true">·</span><a href="{list_href}">종목별 정보</a><span aria-hidden="true">·</span><a href="https://at6dole3-cmyk.github.io/electric-exam-hub/" target="_blank" rel="noopener">⚡ 전기기사·기술사 암기장</a><span aria-hidden="true">·</span><a href="https://www.youtube.com/channel/UCdJZg9qqMasLi_CWK20sonA" target="_blank" rel="noopener">📺 유튜브 채널</a><span aria-hidden="true">·</span><a href="{prefix}privacy.html">개인정보처리방침</a></p>
    <p class="foot-note">계산 결과는 참고용 추정치이며 투자 권유가 아닙니다. 공모가·일정은 주관사 공지와 투자설명서를 확인하세요.</p>
  </div>
</footer>
</body>
</html>
"""


# ────────────────────────────────────────────────────────────
# 5. 종목 데이터 정리
# ────────────────────────────────────────────────────────────
def slug_of(sid):
    return SLUGS.get(sid) or re.sub(r"[^a-z0-9]+", "-", str(sid).lower()).strip("-")


def build_models():
    stocks_raw, info = load_data()
    models = []
    for s in stocks_raw:
        sid = s["id"]
        inf = (info.get("stocks") or {}).get(sid) or {}
        price = inf.get("confirmed") if isinstance(inf.get("confirmed"), (int, float)) else s.get("price")
        price = int(price or 0)
        models.append({
            "id": sid,
            "slug": inf.get("slug") or slug_of(sid),
            "name": s.get("name") or NAME_FALLBACK.get(sid, sid),
            "price": price,
            "bandTop": bool(s.get("bandTop")) and not isinstance(inf.get("confirmed"), (int, float)),
            "band": s.get("band") or inf.get("band") or "",
            "minUnit": int(s.get("minUnit") or 1),
            "fee": int(s.get("fee") or 0),
            "depositPct": int(s.get("depositPct") or 50),
            "broker": s.get("broker") or inf.get("brokers") or "",
            "start": s.get("start"),
            "end": s.get("end"),
            "refund": s.get("refund"),
            "listen": s.get("listen") or "",
            "info": inf,
            "withdrawn": False,
        })
    known = {m["id"] for m in models}
    # ipo-info에만 있는 종목 → 철회·과거 종목 페이지(noindex)
    for sid, inf in (info.get("stocks") or {}).items():
        if sid in known:
            continue
        models.append({
            "id": sid,
            "slug": inf.get("slug") or slug_of(sid),
            "name": NAME_FALLBACK.get(sid, sid),
            "price": inf.get("confirmed") or 0,
            "bandTop": False,
            "band": inf.get("band") or "",
            "minUnit": 0,
            "fee": 0,
            "depositPct": 50,
            "broker": inf.get("brokers") or "",
            "start": None,
            "end": None,
            "refund": None,
            "listen": "",
            "info": inf,
            "withdrawn": True,
        })
    return models, info


def ratio_of(m):
    rc = m["info"].get("retailComp")
    if isinstance(rc, (int, float)) and rc > 0:
        return float(rc), "일반청약 최종 경쟁률"
    return 1000.0, "경쟁률 미공표(1,000:1 가정)"


def money_rows(m):
    """따블·따따블 예상 수익표 — 최소 증거금 / 100만 / 500만"""
    ratio, _ = ratio_of(m)
    price, pct, unit, fee = m["price"], m["depositPct"], m["minUnit"], m["fee"]
    if not price or not unit:
        return []
    min_dep = deposit_for(unit, price, pct)
    cashes = []
    for c in (min_dep, 1_000_000, 5_000_000):
        if c and c >= min_dep and c not in cashes:
            cashes.append(c)
    rows = []
    for cash in cashes:
        shares = shares_for_cash(cash, price, pct, unit)
        if shares < unit:
            continue
        alloc = allocation(shares, price, pct, ratio)
        dbl = scenario(price, alloc["totalRounded"], fee, 1.5, 100)
        quad = scenario(price, alloc["totalRounded"], fee, 1.5, 300)
        rows.append({
            "cash": cash,
            "shares": shares,
            "alloc": alloc,
            "dbl": dbl,
            "quad": quad,
        })
    return rows


# ────────────────────────────────────────────────────────────
# 6. 종목 상세 페이지
# ────────────────────────────────────────────────────────────
FACT_LABELS = [
    ("확정 공모가", "confirmed"), ("희망 공모가 밴드", "band"),
    ("청약 기간", "period"), ("환불일", "refund"),
    ("상장일", "listing"), ("주관사", "broker"),
    ("최소 청약·증거금", "mindep"), ("기관 수요예측 경쟁률", "inst"),
    ("의무보유확약", "lockup"), ("일반 청약 경쟁률", "retail"),
    ("상장 직후 예상 유통물량", "float"), ("일반청약 한도", "limit"),
]


def fact_cells(m):
    inf = m["info"]
    st, _ = status_of(m) if m["start"] else ("공모 철회", "done")
    conf = inf.get("confirmed")
    confirmed_txt = "%s원" % won(conf) if isinstance(conf, (int, float)) and conf > 0 else "미공표 (밴드 상단 %s원 예시)" % won(m["price"])
    cells = {
        "confirmed": (confirmed_txt, inf.get("confirmedAt") or "", "blue" if conf else ""),
        "band": (inf.get("band") or "–", "수요예측 전 희망밴드" if inf.get("band") else "공고 전", ""),
        "period": ("%s ~ %s" % (mdtxt(m["start"]), mdtxt(m["end"])) if m["start"] else "–", st, ""),
        "refund": (mdtxt(m["refund"]) if m["refund"] else "–", "배정·환불 · 증거금 반환", ""),
        "listing": (inf.get("listing") or m["listen"] or "–", inf.get("market") or "", ""),
        "broker": (inf.get("brokers") or m["broker"] or "–", "증권사 한 곳에서만 청약", ""),
        "mindep": (
            ("%s주 · %s원" % (num(m["minUnit"]), won(deposit_for(m["minUnit"], m["price"], m["depositPct"]))) if m["minUnit"] else "–"),
            ("증거금률 %d%% · 청약 수수료 %s원" % (m["depositPct"], won(m["fee"])) + ("" if isinstance(inf.get("confirmed"), (int, float)) else " · 확정 전(밴드 상단 기준)")) if m["minUnit"] else "",
            "",
        ),        "inst": (
            ("%.2f : 1" % inf["instComp"]) if isinstance(inf.get("instComp"), (int, float)) else "발표 전",
            inf.get("instCompAt") or "",
            "blue" if isinstance(inf.get("instComp"), (int, float)) else "",
        ),
        "lockup": (
            pct(inf["lockup"]) if isinstance(inf.get("lockup"), (int, float)) else "발표 전",
            inf.get("lockupAt") or "",
            "blue" if isinstance(inf.get("lockup"), (int, float)) else "",
        ),
        "retail": (
            ("%.2f : 1" % inf["retailComp"]) if isinstance(inf.get("retailComp"), (int, float)) else "청약 전·미공표",
            inf.get("retailClosed") or "",
            "blue" if isinstance(inf.get("retailComp"), (int, float)) else "",
        ),
        "float": (
            ("%s · %s" % (pct(inf.get("floatPct")), eok(inf.get("floatAmount")))) if inf.get("floatPct") else "산정 전",
            ("주식 %s주 (보호예수 제외)" % won(inf.get("floatShares"))) if inf.get("floatShares") else "공모 물량 변경 반영 전 · 재공시 후 갱신",
            "red",
        ),
        "limit": (inf.get("limit") or "–", "증권사별 최대 청약 주수", ""),
    }
    if m["withdrawn"]:
        cells["confirmed"] = ("공모 철회", "확정 공모가 공고 전 철회", "")
        cells["period"] = ("–", "청약 취소", "")
        cells["refund"] = ("–", "청약이 없어 환불 일정도 없습니다", "")
        cells["mindep"] = ("–", "", "")
        cells["retail"] = ("–", "청약 미실시", "")
    return cells


def price_label(m):
    """확정 공모가 / 희망 공모가 밴드 문구"""
    inf = m["info"]
    conf = inf.get("confirmed")
    if isinstance(conf, (int, float)) and conf > 0:
        return "확정 공모가 %s원" % won(conf)
    if inf.get("band"):
        return "희망 공모가 %s (확정 전)" % inf["band"].replace("원", "원")
    return "공모가 %s원" % won(m["price"])


def stock_page(m, models, info):
    inf = m["info"]
    name = m["name"]
    price = m["price"]
    ratio, ratio_src = ratio_of(m)
    canon = "%s/ipo/%s/" % (SITE, m["slug"])
    status, status_cls = status_of(m) if m["start"] else ("공모 철회", "done")
    min_dep = deposit_for(m["minUnit"], price, m["depositPct"]) if m["minUnit"] else 0
    rows = money_rows(m)
    cells = fact_cells(m)
    tone = rating_tone(inf.get("rating"))
    rating_label = inf.get("ratingLabel") or ("공모 철회" if m["withdrawn"] else "등급 산정 전")
    conf = inf.get("confirmed")

    # 제목·설명 — 검색어(공모주 청약 일정·계산기·균등배정·경쟁률·따블·환불일) 반영
    price_txt = price_label(m) if price else "공모가"
    if m["withdrawn"]:
        title = "%s 공모주 철회 · 청약 취소 일정 정리 | %s" % (name, BRAND)
    else:
        title = "%s 공모주 청약 일정 · %s · 경쟁률 %s · 균등배정 계산기 | %s" % (
            name, price_txt,
            ("%.2f:1" % inf["instComp"]) if isinstance(inf.get("instComp"), (int, float)) else "발표 전",
            BRAND,
        )
    desc_bits = []
    if m["start"]:
        desc_bits.append("%s 공모주 청약은 %s~%s" % (name, mdtxt(m["start"]), mdtxt(m["end"])))
        desc_bits.append(price_label(m))
        if isinstance(inf.get("instComp"), (int, float)):
            desc_bits.append("기관 경쟁률 %.2f:1" % inf["instComp"])
        desc_bits.append("최소 %s주 청약 증거금 %s원" % (num(m["minUnit"]), won(min_dep)))
        desc_bits.append("환불일 %s" % mdtxt(m["refund"]))
        if inf.get("listing"):
            desc_bits.append(str(inf["listing"]))
        desc_bits.append("균등·비례 배정 예상과 따블·따따블 수익을 계산기로 바로 확인하세요")
    else:
        desc_bits.append("%s 공모는 철회되어 청약이 취소되었습니다. 철회 사유와 일정, 남은 12월 공모주 일정을 정리했습니다." % name)
    desc = ". ".join(desc_bits) + "."

    keywords = ",".join(filter(None, [
        name, "%s 공모주" % name, "%s 공모주 청약" % name, "%s 공모가" % name,
        "공모주 청약 일정", "공모주 계산기", "균등배정 계산기", "비례배정",
        "공모주 경쟁률", "따블", "따따블", "청약 증거금", "환불일",
    ]))

    # ── JSON-LD
    faq = stock_faq(m, info)
    ld = [
        {
            "@context": "https://schema.org",
            "@type": "Article",
            "headline": title,
            "description": desc,
            "inLanguage": "ko",
            "datePublished": TODAY.isoformat(),
            "dateModified": TODAY.isoformat(),
            "mainEntityOfPage": {"@type": "WebPage", "@id": canon},
            "author": {"@type": "Organization", "name": BRAND},
            "publisher": {"@type": "Organization", "name": BRAND,
                          "logo": {"@type": "ImageObject", "url": SITE + "/assets/icon-192.png"}},
            "image": OG_IMAGE,
            "about": {"@type": "Corporation", "name": name,
                      "description": inf.get("summary") or ""},
        },
        {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "홈", "item": SITE + "/"},
                {"@type": "ListItem", "position": 2, "name": "공모주 종목", "item": SITE + "/ipo/"},
                {"@type": "ListItem", "position": 3, "name": name, "item": canon},
            ],
        },
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [
                {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}}
                for q, a in faq
            ],
        },
        {
            "@context": "https://schema.org",
            "@type": "WebApplication",
            "name": "공모주 청약 계산기 (%s)" % name,
            "url": "%s/?stock=%s" % (SITE, m["id"]),
            "applicationCategory": "FinanceApplication",
            "operatingSystem": "Any",
            "inLanguage": "ko",
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "KRW"},
            "description": "%s 공모주 청약 증거금·균등·비례 배정 예상 주수와 손익분기·따블 수익을 계산합니다." % name,
        },
    ]

    # ── 본문 조각
    facts = "".join(
        '<div class="cc-item%s"><span class="cc-label">%s</span><b class="cc-value">%s</b><small class="cc-sub">%s</small></div>' % (
            (" is-" + cells[k][2]) if cells[k][2] else "", e(label), e(cells[k][0]), e(cells[k][1]))
        for label, k in FACT_LABELS
    )

    rows_html = ""
    for r in rows:
        a = r["alloc"]
        dbl_cell = ("+%s원" % won(r["dbl"]["net"])) if r["dbl"] and r["dbl"]["net"] >= 0 else ("%s원" % won(r["dbl"]["net"]) if r["dbl"] else "–")
        quad_cell = ("+%s원" % won(r["quad"]["net"])) if r["quad"] and r["quad"]["net"] >= 0 else ("%s원" % won(r["quad"]["net"]) if r["quad"] else "–")
        rows_html += (
            '<tr><td data-label="청약 자금">%s원<small>%s주 청약</small></td>'
            '<td data-label="필요 증거금">%s원</td>'
            '<td data-label="배정 예상">%s주<small>균등 %s주 + 비례 %s주</small></td>'
            '<td data-label="환불금">%s원</td>'
            '<td class="%s" data-label="따블(+100%%)">%s<small>%s</small></td>'
            '<td class="%s" data-label="따따블(+300%%)">%s<small>%s</small></td></tr>' % (
                won(r["cash"]), num(r["shares"]),
                won(a["deposit"]),
                num(a["totalRounded"]), num(a["equalEst"]), num(round(a["propExact"], 2)),
                won(a["refund"]),
                "plus" if r["dbl"] and r["dbl"]["net"] >= 0 else "minus", dbl_cell,
                ("수익률 %+.1f%%" % r["dbl"]["roi"]) if r["dbl"] else "",
                "plus" if r["quad"] and r["quad"]["net"] >= 0 else "minus", quad_cell,
                ("수익률 %+.1f%%" % r["quad"]["roi"]) if r["quad"] else "",
            )
        )

    nav = "".join(
        '<li><a href="../%s/"%s>%s</a></li>' % (
            o["slug"], ' aria-current="page"' if o["id"] == m["id"] else "", e(o["name"]))
        for o in models if not o["withdrawn"]
    ) + '<li><a href="../">전체 종목 보기 →</a></li>'

    faq_html = "".join(
        "<details><summary>%s</summary><p>%s</p></details>" % (e(q), e(a)) for q, a in faq
    )

    warn = ""
    if m["withdrawn"]:
        warn = '<p class="ipo-warn"><b>공모 철회</b> — %s는 수요예측 뒤 공모가 철회되어 청약이 취소되었습니다. 아래 일정·수치는 철회 전 공시 기준이며, 지금은 청약할 수 없습니다.</p>' % e(name)

    body_intro = ""
    if inf.get("summary"):
        body_intro += "<p class=\"ipo-p\"><b>%s</b> %s</p>" % (e(name), e(inf.get("summary")))
    if inf.get("business"):
        body_intro += "<p class=\"ipo-p\">%s</p>" % e(inf.get("business"))

    # 계산기 딥링크
    calc_href = "%s?stock=%s" % ("../../" if not m["withdrawn"] else "../../", m["id"]) if not m["withdrawn"] else "../../"
    calc_label = "%s로 계산기 열기" % name if not m["withdrawn"] else "공모주 계산기 열기"

    schedule_rows = ""
    sched = []
    if m["start"]:
        sched = [("청약 시작", mdtxt(m["start"]), inf.get("brokers") or m["broker"]),
                 ("청약 마감", mdtxt(m["end"]) + " 16:00", "증거금 납입"),
                 ("배정 · 환불", mdtxt(m["refund"]), "미배정 증거금 반환"),
                 ("상장", inf.get("listing") or m["listen"] or "미정", "상장일 가격제한폭 공모가 60~400%")]
    for k, v, note in sched:
        schedule_rows += '<tr><td data-label="단계">%s</td><td data-label="날짜">%s</td><td data-label="내용">%s</td></tr>' % (e(k), e(v), e(note))

    rating_note = inf.get("ratingNote") or ("수요예측 결과가 공시되면 매력도 등급을 매깁니다." if not m["withdrawn"] else "공모가 철회되어 등급을 매기지 않습니다.")

    return head(title, desc, keywords, canon,
                robots=("noindex, follow" if m["withdrawn"] else "index, follow"),
                ld_blocks=ld) + topbar("../../", "../../?stock=" + m["id"] if not m["withdrawn"] else "../../", "계산기 열기 →") + f"""

<nav class="ipo-crumb wrap" aria-label="현재 위치">
  <a href="../../">홈</a> › <a href="../">공모주 종목</a> › <span aria-current="page">{e(name)}</span>
</nav>

<main id="main">
  <div class="hero-sm" style="margin-top:10px">
    <div class="wrap">
      <p class="eyebrow">{e(inf.get('market') or '공모주')} · {e('청약 ' + mdtxt(m['start']) + '~' + mdtxt(m['end']) if m['start'] else '공모 철회')}</p>
      <h1>{e(name)} 공모주 <span class="hl">청약 일정·공모가·경쟁률</span></h1>
      <p class="lead">{(e(price_label(m)) + ' · ' + '청약 ' + e(mdtxt(m['start'])) + '~' + e(mdtxt(m['end'])) + ' · 환불일 ' + e(mdtxt(m['refund'])) + ' · 주관사 ' + e(inf.get('brokers') or m['broker'])) if m['start'] else ('청약이 취소되었습니다 · 철회 전 공시 기준 · 주관사 ' + e(inf.get('brokers') or m['broker']))}</p>
      {upd_badge(info)}
      <ul class="chips-stat">
        <li>청약 상태 <b>{e(status)}</b></li>
        <li>{'최소 증거금' if m['start'] else '희망 공모가'} <b>{(e(won(min_dep)) + '원') if m['start'] else e(inf.get('band') or '–')}</b></li>
        <li>기관 경쟁률 <b>{e('%.2f:1' % inf['instComp']) if isinstance(inf.get('instComp'), (int, float)) else '발표 전'}</b></li>
        <li>매력도 <b>{e(rating_label)}</b></li>
      </ul>
    </div>
  </div>

  <div class="wrap ipo-main">
    {warn}
    <section class="panel">
      <h2 class="ipo-h2">{e(name)} 공모주 핵심 정보</h2>
      {body_intro}
      <div class="cc-grid" style="margin-top:12px">{facts}</div>
      <div class="cc-rating" data-tone="{tone}" style="margin-top:12px">
        <div class="cc-rating-head">
          <span class="cc-rating-cap">매력도 등급 (보수적 5단계)</span>
          <b class="cc-rating-label">{e(rating_label)}</b>
        </div>
        <p class="cc-rating-note">{e(rating_note)}</p>
      </div>
      <p class="ipo-src">출처: {e(SRC_TEXT)} · 기준일 {e(stamp_of(info))} · 공모가·경쟁률·확약·유통물량은 DART 증권신고서·수요예측 결과 공시, 일정은 KIND 공모기업현황·38커뮤니케이션에서 확인한 값입니다. 정정 신고서에 따라 바뀔 수 있습니다.</p>
    </section>

    <section class="panel">
      <h2 class="ipo-h2">{e(name)} 청약 일정과 증거금</h2>
      <div class="table-wrap">
        <table class="ipo-tbl">
          <thead><tr><th scope="col">단계</th><th scope="col">날짜</th><th scope="col">내용</th></tr></thead>
          <tbody>{schedule_rows or '<tr><td colspan="3">공모 철회로 청약 일정이 없습니다.</td></tr>'}</tbody>
        </table>
      </div>
      <p class="ipo-p" style="margin-top:12px">청약 증거금은 <b>청약 주수 × 공모가 × 증거금률({m['depositPct']}%)</b>입니다. {e(neun(name))} 최소 {e(num(m['minUnit']))}주부터 청약할 수 있어 <b>최소 증거금 {e(won(min_dep))}원</b>이 필요하고, 배정받지 못한 금액은 환불일 {e(mdtxt(m['refund']) if m['refund'] else '–')}에 돌려받습니다. 일반청약자는 균등배정(최소 50%)과 비례배정으로 나눠 받으므로, 소액은 균등 몫이 사실상 전부입니다.</p>
      <a class="ipo-cta-big" href="{calc_href}">{e(calc_label)}<small>가용 자금만 넣으면 필요 증거금·균등·비례 배정·환불금이 자동 계산됩니다</small></a>
    </section>

    <section class="panel">
      <h2 class="ipo-h2">따블(+100%)·따따블(+300%) 예상 수익표</h2>
      <div class="table-wrap">
        <table class="ipo-tbl">
          <thead><tr>
            <th scope="col">청약 자금</th><th scope="col">필요 증거금</th><th scope="col">배정 예상</th>
            <th scope="col">환불금</th><th scope="col">따블</th><th scope="col">따따블</th>
          </tr></thead>
          <tbody>{rows_html or '<tr><td colspan="6">계산 가능한 청약 조건이 없습니다.</td></tr>'}</tbody>
        </table>
      </div>
      <p class="ipo-src">공모가 {e(won(price))}원, 균등배정 1주 가정, 경쟁률 {e(num(ratio))}:1({e(ratio_src)}) · 청약 수수료 {e(won(m['fee']))}원 · 매도 비용 1.5% 반영. 배정 주수는 사사오입 기준 예상치이며 실제 배정과 다를 수 있습니다. 따블은 공모가의 2배, 따따블은 4배로 매도했을 때의 순수익입니다. 경쟁률이 높으면 자금을 늘려도 비례 몫이 거의 붙지 않아 배정이 균등 1주에 머무를 수 있습니다.</p>
    </section>

    <section class="panel ipo-faq">
      <h2 class="ipo-h2">{e(name)} 공모주 자주 묻는 질문</h2>
      {faq_html}
    </section>

    <section class="panel">
      <h2 class="ipo-h2">다른 공모주 종목 정보</h2>
      <ul class="ipo-nav">{nav}</ul>
    </section>

    <div class="disclaimer">
      <p><b>참고용 안내</b> · 이 페이지의 수치는 공시된 자료를 정리한 것이며 투자 권유가 아닙니다. 공모가·증거금률·최소 청약 주수·환불일·수수료는 증권사와 종목에 따라 다르므로 청약 전 투자설명서와 증권사 공지를 확인하세요. 투자 판단과 그 결과는 투자자 본인에게 있습니다.</p>
    </div>
  </div>
</main>

""" + footer("../../")


def stock_faq(m, info):
    name, price = m["name"], m["price"]
    ratio, ratio_src = ratio_of(m)
    min_dep = deposit_for(m["minUnit"], price, m["depositPct"]) if m["minUnit"] else 0
    faq = []
    if m["start"]:
        faq.append((
            "%s 공모주 청약 일정은 언제인가요?" % name,
            "%s 청약은 %s부터 %s까지입니다. 환불일은 %s이고 %s입니다. 주관사는 %s이며, 한 종목은 한 증권사에서만 청약할 수 있습니다." % (
                name, mdtxt(m["start"]), mdtxt(m["end"]), mdtxt(m["refund"]),
                info.get("listing") or m["listen"] or "상장일은 추후 공지", info.get("brokers") or m["broker"]),
        ))
        faq.append((
            "%s 청약 증거금은 얼마인가요?" % name,
            "확정 공모가가 %s원이고 최소 청약 주수가 %s주라서, 증거금률 %d%% 기준으로 최소 %s원이 필요합니다. 증거금은 청약 주수 × 공모가 × %d%%로 계산하며, 배정되지 않은 금액은 환불일 %s에 반환됩니다." % (
                won(price), num(m["minUnit"]), m["depositPct"], won(min_dep), m["depositPct"], mdtxt(m["refund"])),
        ))
        if isinstance(info.get("instComp"), (int, float)):
            faq.append((
                "%s 기관 경쟁률과 의무보유확약은 얼마인가요?" % name,
                "기관 수요예측 경쟁률은 %.2f:1(%s)이고 의무보유확약 비율은 %s입니다. 확약 비율이 높을수록 상장 직후 매물 부담이 작고, 확정 공모가가 희망밴드 상단에 가까울수록 수요가 강했다는 뜻입니다." % (
                    info["instComp"], info.get("instCompAt") or "수요예측 결과",
                    pct(info["lockup"]) if isinstance(info.get("lockup"), (int, float)) else "발표 전"),
            ))
        faq.append((
            "%s 따블·따따블이면 얼마를 벌 수 있나요?" % name,
            "공모가 %s원 기준으로 따블(2배, +100%%)은 %s원, 따따블(4배, +300%%)은 %s원에 매도하는 것입니다. 위 수익표는 경쟁률 %s:1과 균등 1주 배정을 가정한 예상치이며, 실제 배정 주수와 상장일 가격에 따라 달라집니다." % (
                won(price), won(ceil_tick(price * 2)), won(ceil_tick(price * 4)), num(ratio)),
        ))
        faq.append((
            "%s 일반 청약 경쟁률은 어떻게 확인하나요?" % name,
            ("일반청약 최종 경쟁률은 %s입니다. " % info.get("retailClosed")) if isinstance(info.get("retailComp"), (int, float)) else ("청약 마감 전이라 최종 경쟁률은 아직 공시되지 않았습니다. ") +
            "경쟁률은 청약 마감 뒤 주관사 공지와 38커뮤니케이션에서 확인할 수 있고, 계산기의 예상 경쟁률에 넣으면 비례배정 주수가 다시 계산됩니다.",
        ))
    else:
        faq.append(("%s 공모주는 청약할 수 있나요?" % name,
                    "%s는 수요예측 뒤 공모가 철회되어 청약이 취소되었습니다. 철회 종목은 증권사 청약 화면에도 뜨지 않습니다." % name))
    faq.append(("공모주 계산기로 %s 배정 주수를 바로 볼 수 있나요?" % name,
                "네. 계산기에서 %s 고르면 최소 증거금으로 자동 설정되고, 가용 자금을 바꾸면 필요 증거금·균등·비례 배정 예상 주수·환불금·손익분기 매도가·따블 수익이 한 화면에서 다시 계산됩니다." % eul(name)))
    return faq


# ────────────────────────────────────────────────────────────
# 7. 종목 목록 페이지
# ────────────────────────────────────────────────────────────
LIST_FAQ = [
    ("공모주 청약 일정은 어디서 확인하나요?",
     "이 사이트의 월간 일정 달력과 종목별 페이지에서 확인할 수 있습니다. 원자료는 금융감독원 DART 증권신고서, 한국거래소 KIND 공모기업현황, 38커뮤니케이션 일정이며, 정정 신고서가 나오면 날짜가 바뀔 수 있습니다."),
    ("공모주 청약 증거금은 얼마인가요?",
     "증거금은 청약 주수 × 공모가 × 증거금률입니다. 일반청약자 증거금률은 대부분 50%라서 6,000원짜리 공모주 10주(최소 청약)면 3만 원이 필요합니다."),
    ("균등배정과 비례배정은 어떻게 다른가요?",
     "일반청약자 물량의 절반 이상은 청약자 모두에게 똑같이 나누는 균등배정, 나머지는 청약 주수에 비례해 나누는 비례배정입니다. 비례배정 예상 주수는 내 청약 주수 × (1 - 균등 비중) ÷ 경쟁률로 계산합니다."),
    ("따블과 따따블은 무슨 뜻인가요?",
     "따블은 공모가의 2배(+100%), 따따블은 4배(+300%)입니다. 상장일 가격제한폭이 공모가의 60~400%라 따따블이 첫날 오를 수 있는 최대치입니다."),
    ("환불일은 언제이며 자금을 다시 쓸 수 있나요?",
     "배정받지 못한 증거금은 납입일(청약 마감 뒤 영업일 이틀 안팎)과 같은 날 환불됩니다. 환불일이 다음 종목의 청약 마감일보다 앞서면 같은 돈으로 이어서 청약할 수 있습니다."),
]


def list_page(models, info):
    canon = SITE + "/ipo/"
    active = [m for m in models if not m["withdrawn"]]
    withdrawn = [m for m in models if m["withdrawn"]]
    month = info.get("month") or TODAY.strftime("%Y-%m")
    year, mon = month.split("-")
    title = "%s년 %s월 공모주 청약 일정 · 종목별 공모가·경쟁률·증거금 총정리 | %s" % (year, int(mon), BRAND)
    desc = "%s년 %s월 공모주 청약 일정을 달력과 종목별로 정리했습니다. %s의 확정 공모가·기관·일반 경쟁률·의무보유확약·유통물량·최소 청약 증거금과 환불일·상장일을 한눈에 보고, 균등배정 계산기로 배정 주수와 따블·따따블 수익까지 계산하세요." % (
        year, int(mon), ", ".join(m["name"] for m in active))
    keywords = ",".join(["공모주 청약 일정", "공모주 계산기", "균등배정 계산기", "비례배정", "공모주 경쟁률",
                         "따블", "따따블", "청약 증거금", "환불일", "공모주 종목", "%s년 %s월 공모주" % (year, int(mon))])

    cards = ""
    for m in sorted(active, key=lambda x: (x["start"] or "9999", x["name"])):
        st, cls = status_of(m)
        inf = m["info"]
        rate = inf.get("ratingLabel") or "등급 산정 전"
        cards += f"""<li><a class="ipo-card" href="{m['slug']}/">
  <div class="ipo-card-top"><span class="ipo-card-name">{e(m['name'])}</span><span class="ipo-status is-{cls}">{e(st)}</span><span class="ipo-card-rate">{e(rate)}</span></div>
  <dl>
    <dt>공모가</dt><dd>{e(won(m['price']))}원{' (밴드 상단)' if m['bandTop'] else ''}</dd>
    <dt>청약</dt><dd>{e(mdtxt(m['start']))} ~ {e(mdtxt(m['end']))}</dd>
    <dt>환불일</dt><dd>{e(mdtxt(m['refund']))}</dd>
    <dt>상장</dt><dd>{e(inf.get('listing') or m['listen'] or '미정')}</dd>
    <dt>주관사</dt><dd>{e(inf.get('brokers') or m['broker'])}</dd>
  </dl>
</a></li>"""

    cal_rows = ""
    kind_cls = {"상장": "plus", "철회": "minus"}
    for ev in sorted(info.get("calendar") or [], key=lambda x: (x.get("date") or "", x.get("kind") or "")):
        name = ev.get("name") or ""
        link = next((m for m in active if m["id"] == ev.get("id")), None)
        name_html = f'<a href="{link["slug"]}/">{e(name)}</a>' if link else e(name)
        cal_rows += '<tr><td>%s</td><td>%s</td><td class="%s">%s</td><td>%s</td></tr>' % (
            e(mdtxt(ev.get("date"))), e(ev.get("kind")), kind_cls.get(ev.get("kind"), ""), name_html, e(ev.get("note") or ""))

    wd_html = ""
    if withdrawn:
        wd_html = "".join(
            '<li><a class="ipo-card" href="%s/">\n  <div class="ipo-card-top"><span class="ipo-card-name">%s</span><span class="ipo-status is-done">공모 철회</span></div>\n  <dl><dt>철회일</dt><dd>%s</dd><dt>메모</dt><dd>%s</dd></dl>\n</a></li>' % (
                m["slug"], e(m["name"]), e(next((w.get("date") for w in info.get("withdrawn") or [] if m["name"][:2] in (w.get("name") or "")), "–")), e((m["info"].get("ratingNote") or "청약 취소"))[:60])
            for m in withdrawn
        )

    ld = [
        {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            "name": title,
            "description": desc,
            "url": canon,
            "inLanguage": "ko",
            "dateModified": TODAY.isoformat(),
            "isPartOf": {"@type": "WebSite", "name": BRAND, "url": SITE + "/"},
            "mainEntity": {
                "@type": "ItemList",
                "itemListElement": [
                    {"@type": "ListItem", "position": i + 1, "name": m["name"], "url": "%s/ipo/%s/" % (SITE, m["slug"])}
                    for i, m in enumerate(sorted(active, key=lambda x: (x["start"] or "9999", x["name"])))
                ],
            },
        },
        {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "홈", "item": SITE + "/"},
                {"@type": "ListItem", "position": 2, "name": "공모주 종목", "item": canon},
            ],
        },
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in LIST_FAQ],
        },
        {
            "@context": "https://schema.org",
            "@type": "WebApplication",
            "name": "공모주 청약 계산기",
            "url": SITE + "/",
            "applicationCategory": "FinanceApplication",
            "operatingSystem": "Any",
            "inLanguage": "ko",
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "KRW"},
            "description": "공모주 청약 증거금·균등·비례 배정 예상 주수·손익분기·따블 수익을 계산하는 무료 계산기",
        },
    ]
    faq_html = "".join("<details><summary>%s</summary><p>%s</p></details>" % (e(q), e(a)) for q, a in LIST_FAQ)
    nav = "".join('<li><a href="%s/">%s</a></li>' % (m["slug"], e(m["name"])) for m in active)

    return head(title, desc, keywords, canon, ld_blocks=ld, assets="../assets/") + topbar("../", "../", "계산기 열기 →") + f"""

<nav class="ipo-crumb wrap" aria-label="현재 위치">
  <a href="../">홈</a> › <span aria-current="page">공모주 종목</span>
</nav>

<main id="main">
  <div class="hero-sm" style="margin-top:10px">
    <div class="wrap">
      <p class="eyebrow">{e(year)}년 {e(int(mon))}월 · 종목 {e(len(active))}개</p>
      <h1>공모주 청약 일정·종목 정보 <span class="hl">한눈에 정리</span></h1>
      <p class="lead">이번 달 청약 종목의 확정 공모가·경쟁률·최소 증거금·환불일·상장일과 매력도 등급을 모았습니다. 종목을 누르면 상세 페이지에서 따블·따따블 예상 수익표까지 볼 수 있습니다.</p>
      {upd_badge(info)}
    </div>
  </div>

  <div class="wrap ipo-main">
    <section class="panel">
      <h2 class="ipo-h2">{e(year)}년 {e(int(mon))}월 공모주 청약 종목</h2>
      <ul class="ipo-list">{cards}</ul>
      <p class="ipo-src">출처: {e(SRC_TEXT)} · 기준일 {e(stamp_of(info))} · 공모가·경쟁률은 확정 공시 값, 확정 전 종목은 희망밴드 상단 예시값(표시 있음)입니다. 철회 종목은 목록에서 빼고 아래에 따로 적었습니다.</p>
    </section>

    <section class="panel">
      <h2 class="ipo-h2">{e(year)}년 {e(int(mon))}월 공모주 일정 달력 요약</h2>
      <div class="table-wrap">
        <table class="ipo-tbl">
          <thead><tr><th scope="col">날짜</th><th scope="col">구분</th><th scope="col">종목</th><th scope="col">내용</th></tr></thead>
          <tbody>{cal_rows}</tbody>
        </table>
      </div>
      <p class="ipo-src">청약 시작·마감, 환불일, 상장일, 수요예측, 확정공모가, 철회 일정을 시간순으로 정리했습니다. 월간 달력 화면은 <a href="../">계산기 첫 화면</a>에 있습니다.</p>
    </section>

    {('<section class="panel"><h2 class="ipo-h2">공모 철회 종목</h2><ul class="ipo-list">' + wd_html + "</ul></section>") if wd_html else ''}

    <section class="panel">
      <h2 class="ipo-h2">공모주 계산기로 바로 계산하기</h2>
      <p class="ipo-p">종목을 고르고 가용 자금만 넣으면 <b>필요 증거금</b>, <b>균등·비례 배정 예상 주수</b>, <b>환불금</b>, <b>손익분기 매도가</b>, <b>따블·따따블 수익</b>이 한 화면에서 자동 계산됩니다. 환불일이 다른 두 종목에 같은 돈을 이어서 쓸 수 있는지도 확인할 수 있습니다.</p>
      <a class="ipo-cta-big" href="../">공모주 청약 계산기 열기<small>월간 일정 · 이번 주 종목 자동 계산 · 수익률 · 자금 회전</small></a>
    </section>

    <section class="panel ipo-faq">
      <h2 class="ipo-h2">공모주 청약 자주 묻는 질문</h2>
      {faq_html}
    </section>

    <section class="panel">
      <h2 class="ipo-h2">종목별 페이지</h2>
      <ul class="ipo-nav">{nav}</ul>
    </section>

    <div class="disclaimer">
      <p><b>참고용 안내</b> · 이 페이지의 수치는 공시 자료를 정리한 것이며 투자 권유가 아닙니다. 공모가·증거금률·최소 청약 주수·환불일은 증권사와 종목에 따라 다르므로 청약 전 투자설명서와 증권사 공지를 확인하세요.</p>
    </div>
  </div>
</main>

""" + footer("../", "./")


# ────────────────────────────────────────────────────────────
# 8. sitemap · robots
# ────────────────────────────────────────────────────────────
def sitemap(models):
    urls = [(SITE + "/", "1.0", "daily"), (SITE + "/ipo/", "0.9", "daily")]
    for m in models:
        if m["withdrawn"]:
            continue
        urls.append(("%s/ipo/%s/" % (SITE, m["slug"]), "0.8", "daily" if status_of(m)[1] in ("live", "soon") else "weekly"))
    urls.append((SITE + "/privacy.html", "0.3", "yearly"))
    items = "".join(
        "  <url>\n    <loc>%s</loc>\n    <lastmod>%s</lastmod>\n    <changefreq>%s</changefreq>\n    <priority>%s</priority>\n  </url>\n" % (u, TODAY.isoformat(), ch, pr)
        for u, pr, ch in urls
    )
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + items + "</urlset>\n"


def robots():
    return "User-agent: *\nAllow: /\n\nSitemap: %s/sitemap.xml\n" % SITE


# ────────────────────────────────────────────────────────────
# 9. 실행
# ────────────────────────────────────────────────────────────
def main():
    models, info = build_models()
    out = []

    ipo_dir = BASE / "ipo"
    ipo_dir.mkdir(exist_ok=True)
    (ipo_dir / "index.html").write_text(list_page(models, info), encoding="utf-8")
    out.append("ipo/index.html")

    for m in models:
        d = ipo_dir / m["slug"]
        d.mkdir(exist_ok=True)
        (d / "index.html").write_text(stock_page(m, models, info), encoding="utf-8")
        out.append("ipo/%s/index.html" % m["slug"])

    (BASE / "sitemap.xml").write_text(sitemap(models), encoding="utf-8")
    (BASE / "robots.txt").write_text(robots(), encoding="utf-8")
    out += ["sitemap.xml", "robots.txt"]

    print("생성 완료 (%s 기준, 종목 %d개)" % (TODAY.isoformat(), len(models)))
    for m in models:
        st, _ = status_of(m) if m["start"] else ("철회", "done")
        print("  - /ipo/%-12s %-12s %s원  %-6s %s%s" % (
            m["slug"] + "/", m["name"], won(m["price"]), st,
            "noindex" if m["withdrawn"] else "index",
            "  (sitemap 제외)" if m["withdrawn"] else ""))
    print("  - /ipo/          목록 · %s년 %s월 일정" % ((info.get("month") or "2026-12").split("-")[0], int((info.get("month") or "2026-12").split("-")[1])))
    for name, path in (("목록", "ipo/index.html"), ("사이트맵", "sitemap.xml"), ("robots", "robots.txt")):
        print("  - %s: %s" % (name, path))
    return 0


if __name__ == "__main__":
    sys.exit(main())
