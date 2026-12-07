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
     updated       이 데이터의 기준일
   숫자는 확인된 공시 값만 넣고, 발표 전 값은 null로 둡니다.
   ───────────────────────────────────────────────────────────── */
window.IPO_INFO = {
  updated: "2026-12-07",
  stocks: {
    davio: {
      summary: "위성·항공·드론 영상을 AI로 분석해 지표 변화를 찾아내는 공간데이터 인텔리전스 기업",
      business: "변화탐지 플랫폼 '다비오 인텔리전스' · 국토·국방·임농업 모니터링 (2012년 설립 · 코스닥 기술특례)",
      market: "코스닥",
      band: "12,300~16,600원",
      confirmed: null,
      confirmedAt: "12/8 공고 예정",
      instComp: null,
      instCompAt: "12/8 발표 예정",
      lockup: null,
      lockupAt: "12/8 발표 예정",
      retailComp: null,
      retailClosed: "12/10 16:00 마감",
      floatPct: 38.88,
      floatShares: 3322710,
      floatAmount: 55156986000,
      brokers: "대신증권",
      limit: "8,000~10,000주",
      offerAmount: 16600000000,
      listing: "12/18 상장 예정"
    },
    interx: {
      summary: "제조 현장에 AI를 붙이는 자율제조(AX) 솔루션 기업",
      business: "디지털 트윈 기반 스마트팩토리 · 제조 AI 컨설팅 (2020년 설립 · 코스닥 기술특례)",
      market: "코스닥",
      band: "10,000~13,000원",
      confirmed: null,
      confirmedAt: "12/8 공고 예정",
      instComp: null,
      instCompAt: "12/8 발표 예정",
      lockup: null,
      lockupAt: "12/8 발표 예정",
      retailComp: null,
      retailClosed: "12/10 16:00 마감",
      floatPct: 37.5,
      floatShares: 5474628,
      floatAmount: 71170164000,
      brokers: "한국투자증권 · BNK투자증권",
      limit: "한투 11,000~13,000주 · BNK 7,500~9,000주",
      offerAmount: 39000000000,
      listing: "12/21 상장 예정"
    },
    destin: {
      summary: "발전용 연료전지 인버터와 ESS용 PCS를 만드는 전력변환장치 기업",
      business: "두산퓨얼셀向 연료전지 인버터(매출 87%) · ESS PCS · 수전해 정류기 (2012년 설립 · 코스닥 기술특례)",
      market: "코스닥",
      band: "8,000~11,000원",
      confirmed: null,
      confirmedAt: "12/10 공고 예정",
      instComp: null,
      instCompAt: "12/10 발표 예정",
      lockup: null,
      lockupAt: "12/10 발표 예정",
      retailComp: null,
      retailClosed: "12/14 16:00 마감",
      floatPct: 40.12,
      floatShares: 5841640,
      floatAmount: 64258040000,
      brokers: "한국투자증권",
      limit: "9,000~11,000주",
      offerAmount: 24200000000,
      listing: "12/22 상장 예정"
    },
    xenon: {
      summary: "기업용 생성형 AI 전환(AX) 플랫폼 '제노스(GenOS)'를 운영하는 AI 솔루션 기업",
      business: "AX 컨설팅·구축 · 실행형 AI 에이전트 '원에이전트' · AI 데이터센터 (2017년 설립)",
      market: "코스닥",
      band: "9,700~12,200원",
      confirmed: null,
      confirmedAt: "12/11 공고 예정",
      instComp: null,
      instCompAt: "12/11 발표 예정",
      lockup: null,
      lockupAt: "12/11 발표 예정",
      retailComp: null,
      retailClosed: "12/15 16:00 마감",
      floatPct: 29.07,
      floatShares: 4166180,
      floatAmount: 50827396000,
      brokers: "삼성증권",
      limit: "13,000~16,000주",
      offerAmount: 26840000000,
      listing: "상장일 미정"
    },
    kte: {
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
      summary: "델리·샐러드·간편식을 만드는 식품 제조사",
      business: "B2B 델리·샐러드 공급, 간편식 제조 (1995년 설립 · 피자헛 샐러드바 공급 이력)",
      market: "코스닥",
      band: "9,500~11,500원",
      confirmed: null,
      confirmedAt: "12/11 공고 예정",
      instComp: null,
      instCompAt: "12/11 발표 예정",
      lockup: null,
      lockupAt: "12/11 발표 예정",
      retailComp: null,
      retailClosed: "12/15 16:00 마감",
      floatPct: 31.84,
      floatShares: 2250000,
      floatAmount: 25875000000,
      brokers: "미래에셋증권",
      limit: "28,000~33,000주",
      offerAmount: 25875000000,
      listing: "상장일 미정"
    },
    pgT: {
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
      listing: "상장일 미정"
    }
  }
};
