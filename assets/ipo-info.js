/* 공모주 청약 계산기 — 종목별 기업·공모 정보 (데이터 파일)
   ─────────────────────────────────────────────────────────────
   이 파일만 고치면 「🏢 선택 종목 핵심 정보」 카드가 바뀝니다.
   매일 08:25 자동 최신화 스케줄이 갱신하는 값:
     confirmed     확정 공모가(원). 발표 전이면 null → '수요예측 발표 전'
     confirmedAt   확정 공모가 공고 예정/완료 표기 (예: "12/8 공고 예정")
     instComp      기관 수요예측 경쟁률(배). 발표 전이면 null
     lockup        의무보유확약 비율(%). 발표 전이면 null
     retailComp    일반 청약 최종 경쟁률(배). 청약 마감 전이면 null
                   → 값이 들어오면 종목 클릭 시 계산기 예상 경쟁률에 자동 반영
     retailClosed  일반 청약 마감일 표기 (예: "12/10 16:00 마감")
     floatPct      상장 직후 유통가능물량 비율(%)
     floatShares   유통가능 주식 수
     floatAmount   밴드 상단 기준 예상 유통금액(원)
     brokers       주관사
     limit         일반청약 한도 (증권사별)
     rating        매력도 등급 1~5 정수 (보수적 5단계). 수요예측 결과 발표 전이면 null
     ratingLabel   화면에 그대로 쓰는 등급 표기 (예: "★★☆☆☆ (2/5 · 보수적)")
     ratingNote    등급 근거 한 줄 — 공시된 수치만으로 적습니다
     slug          종목 상세 페이지 주소(/ipo/<slug>/) — build_seo.py가 만들고 앱이 링크한다.
                   한 번 공개된 slug는 바꾸지 않는다(검색·외부 링크가 끊긴다).
     updated       이 데이터의 기준일
   updatedAt       첫 화면「마지막 업데이트」배지에 그대로 찍히는 날짜. 03:00 자동 최신화가
                   이 파일을 고칠 때 updated·updatedAt을 **함께** 오늘 날짜로 올린다.
                   하루만 지나도 '어제 기준', 2일 이상 지나면 주의(노랑) 톤으로 바뀐다.
   숫자는 확인된 공시 값만 넣고, 발표 전 값은 null로 둡니다.
   매력도 등급은 기관 경쟁률·의무보유확약·유통물량·공모가 밴드 위치를 종합해
   보수적으로 매기며(기관 1,000:1 미만·일반 2,000:1 미만은 '뜨겁다'로 보지 않음),
   수치가 바뀌면 ratingLabel·ratingNote도 함께 고칩니다.

   「월간 일정」·「주간 달력」 데이터:
     month         달력 기준 월 ("YYYY-MM")
     calendar[]    하루 일정 한 건 = { date, kind, name, id, note }
                     date  "YYYY-MM-DD"
                     kind  "청약시작" | "청약마감" | "환불" | "상장"
                           | "수요예측" | "수요예측마감" | "확정공모가" | "철회"
                     name  종목명
                     id    계산기 종목 id (stocks의 키). 계산기 종목이 아니면 null
                     note  공모가·경쟁률·주관사처럼 칸에 함께 보여 줄 짧은 설명
     withdrawn[]   공모 철회 종목 = { name, date, note }
   일정은 DART·KIND·38커뮤니케이션 공시로 확인한 값만 넣습니다.
   ───────────────────────────────────────────────────────────── */
window.IPO_INFO = {
  updated: "2026-12-12",
  updatedAt: "2026-12-12",
  month: "2026-12",
  stocks: {
    davio: {
      slug: "dabio",
      summary: "위성·항공·드론 영상을 AI로 분석해 지표 변화를 찾아내는 공간데이터 인텔리전스 기업",
      business: "변화탐지 플랫폼 '다비오 인텔리전스' · 국토·국방·임농업 모니터링 (2012년 설립 · 코스닥 기술특례)",
      market: "코스닥",
      band: "12,300~16,600원",
      confirmed: 10000,
      confirmedAt: "12/8 공고 완료 (하단 미만 확정)",
      instComp: 74.28,
      instCompAt: "12/8 발표 (317기관)",
      lockup: 0.01,
      lockupAt: "12/8 발표",
      retailComp: 5.22,
      retailClosed: "12/10 마감 (최종 5.22:1 · 비례 10:1)",
      floatPct: 37.77,
      floatShares: 3172710,
      floatAmount: 31727100000,
      brokers: "대신증권",
      limit: "8,000~10,000주",
      offerAmount: 8500000000,
      listing: "12/18 상장 예정",
      rating: 2,
      ratingLabel: "★★☆☆☆ (2/5 · 보수적)",
      ratingNote: "기관 74.28:1·확약 0.01%·일반 5.22:1로 수급이 약하고 유통 37.77% 부담. 하단 미만(10,000원) 확정은 방어 요소"
    },
    interx: {
      slug: "interx",
      summary: "제조 현장에 AI를 붙이는 자율제조(AX) 솔루션 기업",
      business: "디지털 트윈 기반 스마트팩토리 · 제조 AI 컨설팅 (2020년 설립 · 코스닥 기술특례)",
      market: "코스닥",
      band: "10,000~13,000원",
      confirmed: 8000,
      confirmedAt: "12/8 공고 완료 (하단 미만 확정)",
      instComp: 83.81,
      instCompAt: "12/8 발표 (386기관)",
      lockup: 0.08,
      lockupAt: "12/8 발표",
      retailComp: 1.77,
      retailClosed: "12/10 마감 (한투 1.77:1 · BNK 0.15:1)",
      floatPct: 34.81,
      floatShares: 4874628,
      floatAmount: 38997024000,
      brokers: "한국투자증권 · BNK투자증권",
      limit: "한투 11,000~13,000주 · BNK 7,500~9,000주",
      offerAmount: 19200000000,
      listing: "12/21 상장 예정",
      rating: 1,
      ratingLabel: "★☆☆☆☆ (1/5 · 주의)",
      ratingNote: "기관 83.81:1·확약 0.08%, 일반청약 한투 1.77:1·BNK 미달(0.15:1)로 수급 부담이 매우 큼"
    },
    destin: {
      slug: "destinpower",
      summary: "발전용 연료전지 인버터와 ESS용 PCS를 만드는 전력변환장치 기업",
      business: "두산퓨얼셀向 연료전지 인버터(매출 87%) · ESS PCS · 수전해 정류기 (2012년 설립 · 코스닥 기술특례)",
      market: "코스닥",
      band: "8,000~11,000원",
      confirmed: 6000,
      confirmedAt: "12/10 공고 완료 (하단 미만 확정)",
      instComp: 217.02,
      instCompAt: "12/10 발표 (817기관)",
      lockup: 1.85,
      lockupAt: "12/10 발표",
      retailComp: null,
      retailClosed: "12/14 16:00 마감",
      floatPct: 39.25,
      floatShares: 5641640,
      floatAmount: 33849840000,
      brokers: "한국투자증권",
      limit: "9,000~11,000주",
      offerAmount: 12000000000,
      listing: "12/22 상장 예정",
      rating: 2,
      ratingLabel: "★★☆☆☆ (2/5 · 보수적)",
      ratingNote: "공모가를 밴드 하단 대비 25% 낮춘 6,000원으로 확정했으나, 기관 217:1·확약 1.85%·유통 39.25%로 수급이 약한 편"
    },
    xenon: {
      slug: "xenon",
      summary: "기업용 생성형 AI 전환(AX) 플랫폼 '제노스(GenOS)'를 운영하는 AI 솔루션 기업",
      business: "AX 컨설팅·구축 · 실행형 AI 에이전트 '원에이전트' · AI 데이터센터 (2017년 설립)",
      market: "코스닥",
      band: "9,700~12,200원",
      confirmed: 8000,
      confirmedAt: "12/11 공고 완료 (하단 미만 확정)",
      instComp: 65.52,
      instCompAt: "12/11 발표",
      lockup: 0.003,
      lockupAt: "12/11 발표",
      retailComp: null,
      retailClosed: "12/15 16:00 마감",
      floatPct: null,
      floatShares: null,
      floatAmount: null,
      brokers: "삼성증권",
      limit: "13,000~16,000주",
      offerAmount: 14080000000,
      listing: "상장일 미정",
      rating: 1,
      ratingLabel: "★☆☆☆☆ (1/5 · 주의)",
      ratingNote: "기관 65.52:1·확약 0.003%로 수요예측 수요가 약했고, 공모 물량을 20% 줄여(176만주·140.8억) 희망밴드 하단(9,700원)보다 낮은 8,000원에 확정. 유통물량은 축소분 반영 전이라 비움"
    },
    kte: {
      slug: "kte",
      summary: "선박·함정용 배전반과 잠수함 전력장비를 만드는 전력제어 기업",
      business: "선박용 배전반(누적 2,500척) · 잠수함 IPMS·전력변환장치 · AI 데이터센터 배전반 (1979년 설립)",
      market: "코스닥",
      band: "19,000~23,000원",
      confirmed: null,
      confirmedAt: "12/10 공고 예정",
      instComp: null,
      instCompAt: "12/10 발표 예정",
      lockup: null,
      lockupAt: "12/10 발표 예정",
      retailComp: null,
      retailClosed: "12/15 16:00 마감",
      floatPct: 24.99,
      floatShares: 2816000,
      floatAmount: 64768000000,
      brokers: "NH투자증권",
      limit: "23,400~28,000주",
      offerAmount: 64768000000,
      listing: "상장일 미정"
    },
    mds: {
      slug: "mds-korea",
      summary: "델리·샐러드·간편식을 만드는 식품 제조사",
      business: "B2B 델리·샐러드 공급, 간편식 제조 (1995년 설립 · 피자헛 샐러드바 공급 이력)",
      market: "코스닥",
      band: "9,500~11,500원",
      confirmed: 11500,
      confirmedAt: "12/11 공고 완료 (밴드 상단 확정)",
      instComp: 879.92,
      instCompAt: "12/11 발표",
      lockup: 1.07,
      lockupAt: "12/11 발표",
      retailComp: null,
      retailClosed: "12/15 16:00 마감",
      floatPct: 31.84,
      floatShares: 2250000,
      floatAmount: 25875000000,
      brokers: "미래에셋증권",
      limit: "28,000~33,000주",
      offerAmount: 25875000000,
      listing: "12/23 상장 예정",
      rating: 3,
      ratingLabel: "★★★☆☆ (3/5 · 보통)",
      ratingNote: "기관 879.92:1·확약 1.07%로 수요예측 수요는 강했고 희망밴드 상단(11,500원)에 확정. 상장 직후 유통 31.84%는 부담"
    },
    pgT: {
      slug: "pgti",
      summary: "화장품 소재·감열지 염료·이차전지 리튬염을 만드는 특수 정밀화학 기업",
      business: "화장품 첨가제 HDO(주력) · 감열지 염료 · 5G·6G 고주파 소재 · LiPF6 (2011년 설립 · 코스닥 기술특례)",
      market: "코스닥",
      band: "18,000~20,000원",
      confirmed: null,
      confirmedAt: "12/16 공고 예정",
      instComp: null,
      instCompAt: "12/16 발표 예정",
      lockup: null,
      lockupAt: "12/16 발표 예정",
      retailComp: null,
      retailClosed: "12/18 16:00 마감",
      floatPct: 24.97,
      floatShares: 3433479,
      floatAmount: 68669580000,
      brokers: "한국투자증권 · 유안타증권",
      limit: "한투 9,000~11,000주 · 유안타 1,500주",
      offerAmount: 28000000000,
      listing: "상장일 미정",
      rating: null,
      ratingLabel: "수요예측 발표 전",
      ratingNote: "기관 경쟁률·의무보유확약 공시 후 매력도 등급이 산정됩니다."
    }
  },

  /* 2026년 12월 일정 — DART 증권신고서·KIND 공모기업현황·38커뮤니케이션 (2026-12-07 확인) */
  calendar: [
    { date: "2026-12-01", kind: "청약시작", name: "엔키화이트햇", id: null, note: "16,500원 · 신영증권 · ~12/2" },
    { date: "2026-12-02", kind: "청약마감", name: "엔키화이트햇", id: null, note: "일반 524:1 · 환불 12/4" },
    { date: "2026-12-02", kind: "청약시작", name: "우리투자스팩1호", id: null, note: "2,000원 · 우리투자증권 · ~12/3" },
    { date: "2026-12-02", kind: "수요예측", name: "KTE", id: "kte", note: "~12/8 · NH투자증권" },
    { date: "2026-12-02", kind: "수요예측", name: "데스틴파워", id: "destin", note: "~12/8 · 한국투자증권" },
    { date: "2026-12-03", kind: "상장", name: "신영스팩12호", id: null, note: "2,000원 · 신영증권" },
    { date: "2026-12-03", kind: "청약마감", name: "우리투자스팩1호", id: null, note: "일반 145:1 · 환불 12/7" },
    { date: "2026-12-03", kind: "수요예측", name: "엠디에스코리아", id: "mds", note: "~12/9 · 미래에셋증권" },
    { date: "2026-12-03", kind: "수요예측", name: "제논", id: "xenon", note: "~12/9 · 삼성증권" },
    { date: "2026-12-04", kind: "환불", name: "엔키화이트햇", id: null, note: "배정·환불" },
    { date: "2026-12-04", kind: "철회", name: "이노보테라퓨틱스", id: null, note: "수요예측 부진으로 공모 철회" },
    { date: "2026-12-07", kind: "환불", name: "우리투자스팩1호", id: null, note: "배정·환불" },
    { date: "2026-12-07", kind: "수요예측", name: "이나인페이", id: null, note: "~12/11 · 7,500~10,500원 · 한국투자증권" },
    { date: "2026-12-07", kind: "철회", name: "마더스제약", id: null, note: "청약 하루 앞두고 철회 (12/8~9 청약 취소)" },
    { date: "2026-12-08", kind: "수요예측", name: "피지티", id: "pgT", note: "~12/14 · 18,000~20,000원" },
    { date: "2026-12-08", kind: "수요예측마감", name: "KTE", id: "kte", note: "확정가 12/10 공고 예정" },
    { date: "2026-12-08", kind: "수요예측마감", name: "데스틴파워", id: "destin", note: "확정가 12/10 공고 예정" },
    { date: "2026-12-08", kind: "확정공모가", name: "다비오", id: "davio", note: "확정 10,000원 · 기관 74.28:1 · 확약 0.01%" },
    { date: "2026-12-08", kind: "확정공모가", name: "인터엑스", id: "interx", note: "확정 8,000원 · 기관 83.81:1 · 확약 0.08%" },
    { date: "2026-12-09", kind: "청약시작", name: "다비오", id: "davio", note: "10,000원 · ~12/10 · 대신증권" },
    { date: "2026-12-09", kind: "청약시작", name: "인터엑스", id: "interx", note: "8,000원 · ~12/10 · 한투·BNK" },
    { date: "2026-12-09", kind: "수요예측마감", name: "엠디에스코리아", id: "mds", note: "확정가 12/11 공고 예정" },
    { date: "2026-12-09", kind: "수요예측마감", name: "제논", id: "xenon", note: "확정가 12/11 공고 예정" },
    { date: "2026-12-10", kind: "청약마감", name: "다비오", id: "davio", note: "최종 5.22:1 (비례 10:1) · 환불 12/14" },
    { date: "2026-12-10", kind: "청약마감", name: "인터엑스", id: "interx", note: "한투 1.77:1 · BNK 0.15:1 · 환불 12/14" },
    { date: "2026-12-10", kind: "확정공모가", name: "데스틴파워", id: "destin", note: "확정 6,000원 · 기관 217.02:1 · 확약 1.85%" },
    { date: "2026-12-10", kind: "철회", name: "KTE", id: null, note: "수요예측 부진으로 공모 철회 (12/14~15 청약 취소)" },
    { date: "2026-12-11", kind: "상장", name: "엔키화이트햇", id: null, note: "16,500원 · 기관 934:1 · 일반 524:1" },
    { date: "2026-12-11", kind: "청약시작", name: "데스틴파워", id: "destin", note: "6,000원 · ~12/14 · 한국투자증권" },
    { date: "2026-12-11", kind: "확정공모가", name: "엠디에스코리아", id: "mds", note: "확정 11,500원(밴드 상단) · 기관 879.92:1 · 확약 1.07%" },
    { date: "2026-12-11", kind: "확정공모가", name: "제논", id: "xenon", note: "확정 8,000원(밴드 하단 미만) · 기관 65.52:1 · 확약 0.003%" },
    { date: "2026-12-11", kind: "수요예측마감", name: "이나인페이", id: null, note: "확정가 공고 예정" },
    { date: "2026-12-14", kind: "상장", name: "우리투자스팩1호", id: null, note: "2,000원 · 기관 1,150:1 · 일반 145:1" },
    { date: "2026-12-14", kind: "환불", name: "다비오", id: "davio", note: "배정·환불" },
    { date: "2026-12-14", kind: "환불", name: "인터엑스", id: "interx", note: "배정·환불" },
    { date: "2026-12-14", kind: "청약마감", name: "데스틴파워", id: "destin", note: "16:00 마감 · 환불 12/16" },
    { date: "2026-12-14", kind: "청약시작", name: "엠디에스코리아", id: "mds", note: "~12/15 · 미래에셋증권" },
    { date: "2026-12-14", kind: "청약시작", name: "제논", id: "xenon", note: "~12/15 · 삼성증권" },
    { date: "2026-12-14", kind: "수요예측마감", name: "피지티", id: "pgT", note: "확정가 12/16 공고 예정" },
    { date: "2026-12-15", kind: "청약마감", name: "엠디에스코리아", id: "mds", note: "16:00 마감 · 환불 12/17" },
    { date: "2026-12-15", kind: "청약마감", name: "제논", id: "xenon", note: "16:00 마감 · 환불 12/17" },
    { date: "2026-12-16", kind: "환불", name: "데스틴파워", id: "destin", note: "배정·환불" },
    { date: "2026-12-16", kind: "확정공모가", name: "피지티", id: "pgT", note: "기관 경쟁률·확정가 공고 예정" },
    { date: "2026-12-16", kind: "청약시작", name: "이나인페이", id: null, note: "~12/17 · 한국투자증권" },
    { date: "2026-12-17", kind: "환불", name: "엠디에스코리아", id: "mds", note: "배정·환불" },
    { date: "2026-12-17", kind: "환불", name: "제논", id: "xenon", note: "배정·환불" },
    { date: "2026-12-17", kind: "청약시작", name: "피지티", id: "pgT", note: "~12/18 · 한국투자증권" },
    { date: "2026-12-17", kind: "청약마감", name: "이나인페이", id: null, note: "16:00 마감 · 환불 12/21" },
    { date: "2026-12-18", kind: "상장", name: "다비오", id: "davio", note: "코스닥 · 대신증권" },
    { date: "2026-12-18", kind: "청약마감", name: "피지티", id: "pgT", note: "16:00 마감 · 환불 12/22" },
    { date: "2026-12-21", kind: "상장", name: "인터엑스", id: "interx", note: "코스닥 · 한국투자증권" },
    { date: "2026-12-21", kind: "환불", name: "이나인페이", id: null, note: "배정·환불" },
    { date: "2026-12-22", kind: "상장", name: "데스틴파워", id: "destin", note: "코스닥 · 한국투자증권" },
    { date: "2026-12-22", kind: "환불", name: "피지티", id: "pgT", note: "배정·환불" },
    { date: "2026-12-23", kind: "상장", name: "엠디에스코리아", id: "mds", note: "코스닥 · 미래에셋증권" },
    { date: "2026-12-29", kind: "상장", name: "피지티", id: "pgT", note: "코스닥 · 한국투자증권" }
  ],

  withdrawn: [
    { name: "KTE(케이티이)", date: "2026-12-10", note: "수요예측 뒤 공모 철회 · 12/14~15 청약 취소 (DART 철회신고서)" },
    { name: "마더스제약", date: "2026-12-07", note: "수요예측 뒤 공모 철회 · 12/8~9 청약 취소 (DART 철회신고서)" },
    { name: "이노보테라퓨틱스", date: "2026-12-04", note: "수요예측 부진으로 공모 철회" }
  ]
};
