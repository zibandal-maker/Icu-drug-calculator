/* ═══════════════════════════════════════════════════════════════
   SCORES_DATA — 중환자 점수 (v1 β, 2026-12)
   항목 type: 'sel'(선택지 = 점수) · 'chk'(체크 = pts) · 'num'(수치 → bands 첫 일치 구간의 pts)
   auto: 'age' | 'scr' | 'sex' | 'rrt' → 환자 정보에서 자동 채움(수정 가능)
   calc: 합산 외 특수 계산이 필요한 점수의 엔진 함수 키 (scores.js CALC)
   interp: 총점 해석 — 위에서부터 'total ≥ min'인 첫 구간
   ═══════════════════════════════════════════════════════════════ */
var SCORES_DATA = {
  version: '1.0.0-beta', reviewed: '2026-12-09',
  status: 'β · 원 논문·가이드라인 기준 — 해석은 임상 맥락과 함께',
  /* SOFA 심혈관 보조: 현재약물(💉)에서 켜진 승압제 읽기 */
  vaso: {
    sum: [ { tog: 'tog-c-norepi', input: 'norepi-d', label: 'NE' }, { tog: 'tog-c-epi', input: 'epi-d', label: 'Epi' } ],
    other: [ { tog: 'tog-c-dopa', label: '도파민' }, { tog: 'tog-c-dobu', label: '도부타민' }, { tog: 'tog-c-vaso', label: '바소프레신' },
             { tog: 'tog-c-phe', label: '페닐에프린' }, { tog: 'tog-c-milri', label: '밀리논' } ]
  },
  scores: [
    { id: 'sc-gcs', name: 'GCS', full: 'Glasgow Coma Scale', alias: ['의식', '글래스고'],
      items: [
        { id: 'e', label: '눈뜨기 E', type: 'sel', opts: [[4, '4 자발적'], [3, '3 소리에'], [2, '2 통증에'], [1, '1 없음']] },
        { id: 'v', label: '언어 V', type: 'sel', opts: [[5, '5 지남력 있음'], [4, '4 혼돈'], [3, '3 부적절한 단어'], [2, '2 이해 불가 소리'], [1, '1 없음(삽관 시 VT)']] },
        { id: 'm', label: '운동 M', type: 'sel', opts: [[6, '6 명령 수행'], [5, '5 통증 위치 앎'], [4, '4 회피'], [3, '3 이상 굴곡'], [2, '2 신전'], [1, '1 없음']] } ],
      interp: [ { min: 13, txt: '경도 (13–15)', lv: 'ok' }, { min: 9, txt: '중등도 (9–12)', lv: 'warn' }, { min: 3, txt: '중증 (≤8) — 기도 보호 고려', lv: 'bad' } ],
      src: 'Teasdale & Jennett 1974' },

    { id: 'sc-rass', name: 'RASS', full: 'Richmond Agitation-Sedation Scale', alias: ['진정 점수', '초조'], signed: true,
      items: [ { id: 'r', label: '현재 상태', type: 'sel', opts: [[4, '+4 공격적 (폭력·위험)'], [3, '+3 매우 초조 (튜브 당김)'], [2, '+2 초조 (목적 없는 움직임)'], [1, '+1 불안'],
        [0, '0 명료·차분'], [-1, '−1 졸림 (목소리에 >10초 눈맞춤)'], [-2, '−2 가벼운 진정 (<10초)'], [-3, '−3 중등도 진정 (목소리에 움직임·눈맞춤 없음)'], [-4, '−4 깊은 진정 (신체 자극에만)'], [-5, '−5 무반응']], def: 0 } ],
      interp: [ { min: 1, txt: '초조 — 원인(통증·섬망·금단) 평가', lv: 'warn' }, { min: -2, txt: '목표 범위 (−2 ~ 0, 가벼운 진정)', lv: 'ok' }, { min: -5, txt: '깊은 진정 — 진정제 감량·SAT 고려 (−3 이하 CAM-ICU 평가 불가)', lv: 'warn' } ],
      src: 'Sessler 2002 · PADIS 2018' },

    { id: 'sc-cam', name: 'CAM-ICU', full: '중환자 섬망 평가', alias: ['섬망', 'delirium'], calc: 'cam',
      items: [
        { id: 'f1', label: '① 의식상태의 급성 변화 또는 변동', type: 'chk', pts: 1 },
        { id: 'f2', label: '② 주의력 결핍 (ASE 10글자 중 오류 >2)', type: 'chk', pts: 1 },
        { id: 'f3', label: '③ 의식수준 변화 (RASS ≠ 0)', type: 'chk', pts: 1 },
        { id: 'f4', label: '④ 와해된 사고 (질문 4 + 지시, 오류 >1)', type: 'chk', pts: 1 } ],
      note: 'RASS −3 이상에서 평가. 양성 = ① + ② + (③ 또는 ④)', src: 'Ely 2001 · PADIS 2018' },

    { id: 'sc-qsofa', name: 'qSOFA', full: 'quick SOFA', alias: ['패혈증 선별'],
      items: [ { id: 'rr', label: '호흡수 ≥22/분', type: 'chk', pts: 1 }, { id: 'sbp', label: '수축기혈압 ≤100 mmHg', type: 'chk', pts: 1 }, { id: 'ms', label: '의식 변화 (GCS <15)', type: 'chk', pts: 1 } ],
      interp: [ { min: 2, txt: '≥2 — 불량 예후 위험, 장기부전·패혈증 평가', lv: 'bad' }, { min: 0, txt: '<2 — 단독으로 패혈증 배제 불가 (SSC 2021: 단독 선별도구 비권장)', lv: 'ok' } ],
      src: 'Sepsis-3 2016 · SSC 2021' },

    { id: 'sc-sofa2', name: 'SOFA-2', full: 'SOFA-2 (2025 개정)', alias: ['소파2', '장기부전'], calc: 'sofa', vasoHelper: true,
      items: [
        { id: 'brain', label: '뇌 (GCS)', type: 'sel', opts: [[0, '0 · GCS 15'], [1, '1 · GCS 13–14 또는 섬망 약물치료 중'], [2, '2 · GCS 9–12'], [3, '3 · GCS 6–8'], [4, '4 · GCS 3–5 (신전·무반응·전신 근간대)']] },
        { id: 'resp', label: '호흡 (P/F)', type: 'sel', opts: [[0, '0 · >300'], [1, '1 · ≤300'], [2, '2 · ≤225'], [3, '3 · ≤150 + 고급 호흡보조'], [4, '4 · ≤75 + 고급 호흡보조 또는 ECMO']] },
        { id: 'cv', label: '심혈관', type: 'sel', opts: [[0, '0 · MAP ≥70, 약물 없음'], [1, '1 · MAP <70, 약물 없음'], [2, '2 · NE+Epi ≤0.2 또는 기타 승압·강심제'], [3, '3 · NE+Epi 0.2–0.4 또는 저용량 + 기타'], [4, '4 · NE+Epi >0.4 또는 중간용량 + 기타 또는 기계적 순환보조']] },
        { id: 'liver', label: '간 (빌리루빈)', type: 'sel', opts: [[0, '0 · ≤1.2 mg/dL'], [1, '1 · ≤3.0'], [2, '2 · ≤6.0'], [3, '3 · ≤12.0'], [4, '4 · >12']] },
        { id: 'kidney', label: '신장', type: 'sel', auto: 'sofa2kidney', opts: [[0, '0 · Cr ≤1.2'], [1, '1 · Cr ≤2.0 또는 UO <0.5 mL/kg/h 6–12h'], [2, '2 · Cr ≤3.5 또는 UO <0.5 ≥12h'], [3, '3 · Cr >3.5 또는 UO <0.3 ≥24h 또는 무뇨 ≥12h'], [4, '4 · RRT 중(만성 포함) 또는 RRT 기준 충족']] },
        { id: 'heme', label: '지혈 (혈소판)', type: 'sel', opts: [[0, '0 · >150 ×10³/µL'], [1, '1 · ≤150'], [2, '2 · ≤100'], [3, '3 · ≤80'], [4, '4 · ≤50']] } ],
      notes: ['24시간 내 가장 나쁜 값 · 1일째 결측은 0점', '진정 중: 진정 전 마지막 GCS (모르면 0) · 평가 불가 시 운동 최고점', '고급 호흡보조 = HFNC·CPAP·BiPAP·NIV·기계환기·가정용 장기환기 — 없으면 호흡 최대 2점', 'S/F 대체(PaO₂ 없고 SpO₂ <98%): >300 / ≤300 / ≤250 / ≤200+보조 / ≤120+보조', '승압제는 1시간 이상 지속주입만 · NE는 base 기준 · 도파민 단독: ≤20 → 2, 20–40 → 3, >40 → 4점', 'RRT 기준 충족 = Cr >1.2 또는 핍뇨(<0.3 mL/kg/h >6h) + (K ≥6.0 또는 pH ≤7.20 & HCO₃ ≤12)', '호흡부전 ECMO는 호흡 4점(심혈관 제외) · 순환 목적 ECMO는 양쪽'],
      interp: [ { min: 0, txt: '0–24점 · 장기기능 장애 정도 (기저 대비 ≥2점 상승 = 급성 장기부전)', lv: 'info' } ],
      src: 'Ranzani et al. JAMA 2025;334:2090 (SOFA-2)' },

    { id: 'sc-sofa', name: 'SOFA', full: 'SOFA (1996, Sepsis-3 정의 기준)', alias: ['소파', '장기부전'], calc: 'sofa', vasoHelper: true,
      items: [
        { id: 'resp', label: '호흡 (P/F)', type: 'sel', opts: [[0, '0 · ≥400'], [1, '1 · <400'], [2, '2 · <300'], [3, '3 · <200 + 호흡보조'], [4, '4 · <100 + 호흡보조']] },
        { id: 'coag', label: '응고 (혈소판)', type: 'sel', opts: [[0, '0 · ≥150 ×10³/µL'], [1, '1 · <150'], [2, '2 · <100'], [3, '3 · <50'], [4, '4 · <20']] },
        { id: 'liver', label: '간 (빌리루빈)', type: 'sel', opts: [[0, '0 · <1.2 mg/dL'], [1, '1 · 1.2–1.9'], [2, '2 · 2.0–5.9'], [3, '3 · 6.0–11.9'], [4, '4 · ≥12']] },
        { id: 'cv', label: '심혈관', type: 'sel', opts: [[0, '0 · MAP ≥70'], [1, '1 · MAP <70'], [2, '2 · 도파민 ≤5 또는 도부타민'], [3, '3 · 도파민 >5 또는 Epi ≤0.1 또는 NE ≤0.1'], [4, '4 · 도파민 >15 또는 Epi >0.1 또는 NE >0.1']] },
        { id: 'cns', label: '신경 (GCS)', type: 'sel', opts: [[0, '0 · 15'], [1, '1 · 13–14'], [2, '2 · 10–12'], [3, '3 · 6–9'], [4, '4 · <6']] },
        { id: 'renal', label: '신장', type: 'sel', auto: 'sofa1renal', opts: [[0, '0 · Cr <1.2'], [1, '1 · Cr 1.2–1.9'], [2, '2 · Cr 2.0–3.4'], [3, '3 · Cr 3.5–4.9 또는 UO <500 mL/일'], [4, '4 · Cr ≥5.0 또는 UO <200 mL/일']] } ],
      notes: ['승압제 단위 mcg/kg/min, 1시간 이상 투여'],
      interp: [ { min: 0, txt: '0–24점 · 감염 + 기저 대비 ≥2점 상승 = 패혈증 (Sepsis-3)', lv: 'info' } ],
      src: 'Vincent 1996 · Sepsis-3 2016' },

    { id: 'sc-apache', name: 'APACHE II', full: 'APACHE II (입실 24시간 최악값)', alias: ['아파치', '중증도'], calc: 'apache',
      items: [
        { id: 'temp', label: '체온 (직장)', unit: '℃', type: 'num', step: 0.1, bands: [[41, null, 4], [39, 41, 3], [38.5, 39, 1], [36, 38.5, 0], [34, 36, 1], [32, 34, 2], [30, 32, 3], [null, 30, 4]] },
        { id: 'map', label: '평균동맥압', unit: 'mmHg', type: 'num', bands: [[160, null, 4], [130, 160, 3], [110, 130, 2], [70, 110, 0], [50, 70, 2], [null, 50, 4]] },
        { id: 'hr', label: '심박수', unit: '/분', type: 'num', bands: [[180, null, 4], [140, 180, 3], [110, 140, 2], [70, 110, 0], [55, 70, 2], [40, 55, 3], [null, 40, 4]] },
        { id: 'rr', label: '호흡수', unit: '/분', type: 'num', bands: [[50, null, 4], [35, 50, 3], [25, 35, 1], [12, 25, 0], [10, 12, 1], [6, 10, 2], [null, 6, 4]] },
        { id: 'fio2', label: 'FiO₂', unit: '0.21–1', type: 'num', step: 0.01, calcOnly: true },
        { id: 'pao2', label: 'PaO₂', unit: 'mmHg', type: 'num', calcOnly: true },
        { id: 'paco2', label: 'PaCO₂', unit: 'mmHg', type: 'num', calcOnly: true },
        { id: 'ph', label: '동맥 pH', unit: '', type: 'num', step: 0.01, bands: [[7.7, null, 4], [7.6, 7.7, 3], [7.5, 7.6, 1], [7.33, 7.5, 0], [7.25, 7.33, 2], [7.15, 7.25, 3], [null, 7.15, 4]] },
        { id: 'hco3', label: 'HCO₃ (ABGA 없을 때)', unit: 'mEq/L', type: 'num', bands: [[52, null, 4], [41, 52, 3], [32, 41, 1], [22, 32, 0], [18, 22, 2], [15, 18, 3], [null, 15, 4]] },
        { id: 'na', label: 'Na', unit: 'mEq/L', type: 'num', bands: [[180, null, 4], [160, 180, 3], [155, 160, 2], [150, 155, 1], [130, 150, 0], [120, 130, 2], [111, 120, 3], [null, 111, 4]] },
        { id: 'k', label: 'K', unit: 'mEq/L', type: 'num', step: 0.1, bands: [[7, null, 4], [6, 7, 3], [5.5, 6, 1], [3.5, 5.5, 0], [3, 3.5, 1], [2.5, 3, 2], [null, 2.5, 4]] },
        { id: 'cr', label: 'Cr', unit: 'mg/dL', type: 'num', step: 0.1, auto: 'scr', bands: [[3.5, null, 4], [2, 3.5, 3], [1.5, 2, 2], [0.6, 1.5, 0], [null, 0.6, 2]] },
        { id: 'arf', label: '급성 신부전 (Cr 점수 2배)', type: 'chk', pts: 0 },
        { id: 'hct', label: 'Hct', unit: '%', type: 'num', step: 0.1, bands: [[60, null, 4], [50, 60, 2], [46, 50, 1], [30, 46, 0], [20, 30, 2], [null, 20, 4]] },
        { id: 'wbc', label: 'WBC', unit: '×10³/µL', type: 'num', step: 0.1, bands: [[40, null, 4], [20, 40, 2], [15, 20, 1], [3, 15, 0], [1, 3, 2], [null, 1, 4]] },
        { id: 'gcs', label: 'GCS', unit: '3–15', type: 'num', calcOnly: true },
        { id: 'age', label: '나이', unit: '세', type: 'num', auto: 'age', bands: [[75, null, 6], [65, 75, 5], [55, 65, 3], [45, 55, 2], [null, 45, 0]] },
        { id: 'chronic', label: '만성 건강 (중증 장기부전·면역저하)', type: 'sel', opts: [[0, '해당 없음'], [2, '있음 + 정규 수술 후'], [5, '있음 + 비수술 또는 응급수술 후']] } ],
      notes: ['산소화: FiO₂ ≥0.5 → A-a 경사(≥500:4 · 350–499:3 · 200–349:2 · <200:0) / FiO₂ <0.5 → PaO₂(>70:0 · 61–70:1 · 55–60:3 · <55:4)', 'pH 있으면 pH, 없으면 HCO₃ 사용', '신경: 15 − GCS', '빈칸은 0점 처리'],
      interp: [ { min: 35, txt: '예상 사망률 약 85% 이상', lv: 'bad' }, { min: 30, txt: '약 75%', lv: 'bad' }, { min: 25, txt: '약 55%', lv: 'bad' }, { min: 20, txt: '약 40%', lv: 'warn' },
                { min: 15, txt: '약 25%', lv: 'warn' }, { min: 10, txt: '약 15%', lv: 'warn' }, { min: 5, txt: '약 8%', lv: 'ok' }, { min: 0, txt: '약 4%', lv: 'ok' } ],
      interpNote: '비수술 환자 대략치 — 진단군 가중치 미반영', src: 'Knaus 1985' },

    { id: 'sc-curb', name: 'CURB-65', full: '지역사회획득 폐렴 중증도', alias: ['폐렴', 'CAP'],
      items: [ { id: 'c', label: 'C · 혼돈(새로 발생)', type: 'chk', pts: 1 }, { id: 'u', label: 'U · BUN >19 mg/dL (요소 >7 mmol/L)', type: 'chk', pts: 1 },
               { id: 'r', label: 'R · 호흡수 ≥30/분', type: 'chk', pts: 1 }, { id: 'b', label: 'B · SBP <90 또는 DBP ≤60', type: 'chk', pts: 1 },
               { id: 'a', label: '65 · 나이 ≥65', type: 'chk', pts: 1, auto: 'age65' } ],
      interp: [ { min: 4, txt: '4–5 · 30일 사망 약 40–57% — ICU 평가', lv: 'bad' }, { min: 3, txt: '3 · 약 15% — 중증, ICU 고려', lv: 'bad' }, { min: 2, txt: '2 · 약 9% — 입원 치료', lv: 'warn' }, { min: 0, txt: '0–1 · 약 1–3% — 외래 치료 고려', lv: 'ok' } ],
      src: 'Lim 2003 (BTS)' },

    { id: 'sc-child', name: 'Child-Pugh', full: '간경변 중증도', alias: ['차일드', '간경변'],
      items: [
        { id: 'bili', label: '빌리루빈', type: 'sel', opts: [[1, '1 · <2 mg/dL'], [2, '2 · 2–3'], [3, '3 · >3']] },
        { id: 'alb', label: '알부민', type: 'sel', opts: [[1, '1 · >3.5 g/dL'], [2, '2 · 2.8–3.5'], [3, '3 · <2.8']] },
        { id: 'inr', label: 'INR', type: 'sel', opts: [[1, '1 · <1.7'], [2, '2 · 1.7–2.3'], [3, '3 · >2.3']] },
        { id: 'asc', label: '복수', type: 'sel', opts: [[1, '1 · 없음'], [2, '2 · 경도 (이뇨제 반응)'], [3, '3 · 중등도–중증 (불응)']] },
        { id: 'he', label: '간성뇌증', type: 'sel', opts: [[1, '1 · 없음'], [2, '2 · Grade 1–2'], [3, '3 · Grade 3–4']] } ],
      interp: [ { min: 10, txt: 'Class C (10–15)', lv: 'bad' }, { min: 7, txt: 'Class B (7–9)', lv: 'warn' }, { min: 5, txt: 'Class A (5–6)', lv: 'ok' } ],
      src: 'Pugh 1973' },

    { id: 'sc-meld', name: 'MELD', full: 'MELD-Na · MELD 3.0', alias: ['멜드', '간이식'], calc: 'meld',
      items: [
        { id: 'bili', label: '빌리루빈', unit: 'mg/dL', type: 'num', step: 0.1, calcOnly: true },
        { id: 'cr', label: 'Cr', unit: 'mg/dL', type: 'num', step: 0.1, auto: 'scr', calcOnly: true },
        { id: 'inr', label: 'INR', unit: '', type: 'num', step: 0.01, calcOnly: true },
        { id: 'na', label: 'Na', unit: 'mEq/L', type: 'num', calcOnly: true },
        { id: 'alb', label: '알부민', unit: 'g/dL', type: 'num', step: 0.1, calcOnly: true },
        { id: 'female', label: '여성', type: 'chk', pts: 0, auto: 'female' },
        { id: 'dial', label: '투석 주 2회 이상 또는 CVVHD 24h (1주 내)', type: 'chk', pts: 0, auto: 'rrt' } ],
      notes: ['경계값: 빌리루빈·INR·Cr 하한 1.0 · Cr 상한 MELD 3.0 3.0 / MELD-Na 4.0 · Na 125–137 · 알부민 1.5–3.5', '투석 시 Cr = 상한값', '최근 알부민 정주 시 MELD 3.0 해석 주의'],
      src: 'Kim WR. Gastroenterology 2021 (MELD 3.0) · OPTN MELD-Na 2016' }
  ]
};
