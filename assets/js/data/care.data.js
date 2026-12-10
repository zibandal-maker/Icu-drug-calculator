/* ═══════════════════════════════════════════════════════════════
   CARE_DATA — ICU Daily Check (회진 체크리스트, v1 β 2026-12)
   골격: FAST HUGS BID (Vincent 2005 · Vincent & Hatton 2009) + 실무 누락 항목 확장
   ─ 조건식(when·hold·pick[].when):  'always' | { any:[사실id…] } | { all:[…] } | { none:[…] } (조합 가능)
     사실(fact) = flags(수동 토글) ∪ flags[].auto(현재약물 자동) ∪ derive(환자정보 파생)
   ─ 항목 상태: when 일치 → 'act'(해당, 강조) · when 'always' → 'core'(매일 기본) · 그 외 → 'na'(접힘)
   ─ pick: 위에서부터 첫 일치 1개를 '권장' 줄로 표시. perKg:[lo,hi] + basis → 체중 환산
   ═══════════════════════════════════════════════════════════════ */
var CARE_DATA = {
  version: '1.0.0-beta', reviewed: '2026-12-10',
  status: 'β · 근거 요약 — 원내 프로토콜·환자 상황 우선',
  storageKey: 'icucalc-care',
  keepDays: 7,                                  /* 일별 체크 기록 보관 일수 */
  ui: { openMedia: '(min-width: 640px)', openLevels: ['act'] },   /* 넓은 화면에서 '해당' 항목은 펼친 채 시작 */
  levels: {
    act:  { label: '해당',      cls: 'act' },
    core: { label: '매일 기본', cls: 'core' },
    na:   { label: '해당 없음', cls: 'na' }
  },

  /* 환자 상태 토글. date:true → 시작/삽입일 입력 → D+n 표시. auto.togs → 현재약물(💉)에서 켜져 있으면 자동 ON */
  flags: [
    { id: 'mv',      label: '삽관·인공호흡', icon: '🫁', date: true },
    { id: 'shock',   label: '쇼크·승압제',   icon: '🩸', auto: { togs: ['tog-c-norepi', 'tog-c-epi', 'tog-c-vaso', 'tog-c-phe', 'tog-c-dopa'] } },
    { id: 'sedated', label: '진정·근이완',   icon: '😴', auto: { togs: ['tog-c-dex', 'tog-c-midaz', 'tog-c-prop', 'tog-c-pento', 'tog-c-roc', 'tog-c-bec'] } },
    { id: 'coag',    label: '응고장애',      icon: '🩹', hint: 'Plt <50k · INR >1.5 · aPTT >2배' },
    { id: 'cld',     label: '만성 간질환',   icon: '🟤' },
    { id: 'bleed',   label: '출혈·고위험',   icon: '❗', hint: '활동성 출혈·최근 두개내출혈·Plt <50k' },
    { id: 'anticoag',label: '치료용량 항응고', icon: '💉', auto: { togs: ['tog-c-hep'] } },
    { id: 'neurax',  label: '경막외·EVD·ICP', icon: '🧠' },
    { id: 'en',      label: '경장영양',      icon: '🍼' },
    { id: 'aki',     label: 'AKI',           icon: '🫘', hint: '투석·CRRT 중이면 환자정보 RRT 선택' },
    { id: 'abx',     label: '항생제 사용',   icon: '🦠' },
    { id: 'cvc',     label: '중심정맥관',    icon: '🔌', date: true },
    { id: 'aline',   label: '동맥관',        icon: '📈', date: true },
    { id: 'foley',   label: '도뇨관',        icon: '🚽', date: true }
  ],
  /* 환자정보(PatientExt) 파생 사실 */
  derive: [
    { id: 'rrt',    key: 'rrt',   ne: 'none' },
    { id: 'crcl30', key: 'crcl',  lt: 30 },
    { id: 'crcl50', key: 'crcl',  lt: 50 },
    { id: 'bmi40',  key: 'bmi',   gte: 40 },
    { id: 'wtlow',  key: 'wt',    lt: 50 },
    { id: 'obese',  key: 'obese', eq: true }
  ],
  /* 날짜 플래그 경과일 강조 (D+n ≥ warnDay → 주황) */
  dateWarn: { cvc: 7, aline: 7, foley: 3, mv: 7 },
  /* 체중 기준: actual 실체중 · dosing 용량체중(IBW/AdjBW) · nutrition 비만이면 IBW, 아니면 실체중 */

  items: [
    { id: 'feed', code: 'F', title: '영양', short: 'EN 24–48h 내 시작 · 첫 주 저용량 · GRV 루틴 측정 안 함',
      when: 'always', alias: ['영양', 'EN', '경장영양', '단백질', '칼로리', 'refeeding', '재급식', 'GRV', '위잔류량'],
      pick: [
        { when: { any: ['rrt'] }, label: '단백 (RRT 중)', perKg: [1.5, 2.5], unit: 'g/일', basis: 'nutrition', note: 'CRRT 아미노산 소실 고려해 상향 (ASPEN 최대 2.5)' },
        { when: { any: ['aki'] }, label: '단백 (AKI·비투석)', perKg: [0.8, 1.2], unit: 'g/일', basis: 'nutrition', note: '고단백(≥2.2) 위해 신호 — EFFORT Protein AKI 분석' },
        { when: 'always', label: '단백', perKg: [1.2, 2.0], unit: 'g/일', basis: 'nutrition', note: '초기 1–2일 ≤0.8 → 안정 후 증량' }
      ],
      pick2: [ { when: 'always', label: '에너지 (첫 주)', perKg: [12, 25], unit: 'kcal/일', basis: 'nutrition', note: 'day 4–7 전에는 소모량 맞추지 않음' } ],
      body: ['혈역학 안정(승압제 감량 중) 시 EN 시작, 1주에 걸쳐 증량', '위 잔류량(GRV) 루틴 측정 불필요 — 구토·복부팽만·IAP로 불내성 판단',
             '재급식 위험: 인(P) 매일 — 30% 이상 감소 시 EN 감량 + thiamine'],
      pitfall: '고단백이 항상 좋은 것은 아님 (EFFORT Protein: 이득 없음)',
      link: { tab: 'fluid', label: '수액·영양 계산' },
      src: 'ASPEN/SCCM 2016·2022 · ESPEN 2023 · EFFORT Protein (Lancet 2023)' },

    { id: 'analg', code: 'A', title: '진통 우선', short: '통증 평가(CPOT·BPS) 후 진통 먼저, 진정은 그다음',
      when: { any: ['mv', 'sedated'] }, alias: ['진통', 'CPOT', 'BPS', 'analgesia', '통증'],
      body: ['통증 평가 도구: 의사소통 불가 시 CPOT 또는 BPS', 'Analgesia-first: 오피오이드 최소 유효량 + 비오피오이드 병용'],
      link: { tab: 'sd', label: '진정·진통 약물' },
      src: 'SCCM PADIS 2018 · KSCCM PADIS 2021' },

    { id: 'sed', code: 'S', title: '진정 · SAT', short: '목표 RASS 명시(-2~0) · 매일 진정 중단(SAT)',
      when: { any: ['sedated'] }, alias: ['진정', 'RASS', 'SAT', '진정중단', '각성시험', '벤조'],
      body: ['얕은 진정 목표, 벤조디아제핀보다 프로포폴·덱스메데토미딘', '매일 SAT → 이어서 SBT (짝지어 시행)', '근이완제 사용 중이면 진정 깊이·눈 보호 재확인'],
      pitfall: '목표 RASS 없이 "진정 중"으로만 오더하면 과진정',
      link: { tab: 'score', label: 'RASS·CAM-ICU' },
      src: 'SCCM PADIS 2018 · KSCCM PADIS 2021 · ABC trial (Lancet 2008)' },

    { id: 'vte', code: 'T', title: '혈전 예방 (DVT)', short: '중환자 = 약물 예방 기본 · LMWH 우선 · 금기 시 IPC',
      when: 'always', alias: ['DVT', 'VTE', '혈전예방', '심부정맥혈전', '엑사파린', 'enoxaparin', '클렉산', '헤파린 SC', 'IPC', '간헐적공기압박'],
      hold: { when: { any: ['bleed', 'anticoag', 'neurax'] }, text: '약물 예방 보류 → IPC(간헐적 공기압박). 치료용량 항응고 중이면 중복 금지. 경막외·EVD 거치/제거 전후 시간 확인' },
      pick: [
        { when: { any: ['rrt'] },    label: '권장', text: 'UFH 5,000 U SC q8–12h', note: '투석·CRRT — LMWH 축적' },
        { when: { any: ['crcl30'] }, label: '권장', text: 'Enoxaparin 30 mg SC q24h', note: 'CrCl <30' },
        { when: { any: ['bmi40'] },  label: '권장', text: 'Enoxaparin 40 mg SC q12h', perKg: [0.5, 0.5], unit: 'mg q24h (대안)', basis: 'actual', note: 'BMI ≥40 · anti-Xa 고려' },
        { when: { any: ['wtlow'] },  label: '권장', text: 'Enoxaparin 30 mg SC q24h 고려', note: '저체중 — anti-Xa 과다 위험' },
        { when: 'always',            label: '권장', text: 'Enoxaparin 40 mg SC q24h', note: '또는 UFH 5,000 U SC q8–12h' }
      ],
      body: ['약물 + IPC 병용의 추가 이득 없음 (PREVENT) — IPC는 약물 금기 시', '혈소판 <50k·활동성 출혈 → 보류, 매일 재평가', 'HIT 의심(혈소판 50% 감소) 시 헤파린 전부 중단'],
      pitfall: '수술·시술로 끊은 뒤 재시작 누락',
      src: 'ASH 2018 · SSC 2021 · PREVENT (NEJM 2019) · 제조사 허가사항' },

    { id: 'hob', code: 'H', title: '상체 거상 30–45°', short: '흡인·VAP 예방 — 금기(척추 불안정 등) 아니면 유지',
      when: { any: ['mv', 'en'] }, alias: ['상체거상', 'HOB', '머리올림', '흡인'],
      body: ['인공호흡·경장영양 중 상체 30–45°', '체위변경·이송 후 다시 확인'],
      src: 'SHEA/IDSA/APIC VAP 2022' },

    { id: 'sup', code: 'U', title: '스트레스 궤양 예방', short: '위험인자 있을 때만 · 위험 해소·전동 전 중단',
      when: { any: ['shock', 'coag', 'cld', 'mv'] }, alias: ['스트레스궤양', 'SUP', 'GU prophylaxis', 'PPI', '판토프라졸', '파모티딘', 'H2RA', '위장관출혈'],
      pick: [
        { when: { any: ['crcl50'] }, label: '권장', text: 'Pantoprazole 40 mg IV q24h', note: 'H2RA 사용 시 Famotidine 20 mg q24h (CrCl <50)' },
        { when: 'always',            label: '권장', text: 'Pantoprazole 40 mg IV q24h', note: '또는 Famotidine 20 mg IV q12h' }
      ],
      body: ['위험인자: 응고장애 · 쇼크 · 만성 간질환 (SCCM/ASHP 2024)', '기계환기 환자: PPI로 임상적 상부위장관출혈 감소, 사망률 차이 없음 (REVISE 2024)', '경장영양 자체가 출혈 위험을 낮춤'],
      billing: '급여 인정기준 외 → 100/100 전액본인부담',
      stop: '위험인자 해소·발관·경구 식이 가능 시, 늦어도 ICU 전동 전 중단',
      pitfall: '병동까지 이어지는 습관적 지속 처방 (폐렴·C. difficile 위험)',
      link: { tab: 'ot', label: 'PPI 지속주입' },
      src: 'SCCM/ASHP 2024 · REVISE (NEJM 2024) · SSC 2021' },

    { id: 'glu', code: 'G', title: '혈당', short: '≥180 mg/dL에서 인슐린 시작 · 목표 144–180 · 저혈당 회피',
      when: 'always', alias: ['혈당', '인슐린', 'glucose', '고혈당', '저혈당'],
      body: ['80–110 엄격 조절: 재원·사망 차이 없음 (TGC-fast 2023)', '스테로이드 시작/감량, TPN·EN 중단 시 인슐린 즉시 조정', '저혈당(<70) 발생 시 원인·프로토콜 재검토'],
      link: { tab: 'ot', label: '인슐린 지속주입' },
      src: 'SSC 2021 · NICE-SUGAR (NEJM 2009) · TGC-fast (NEJM 2023)' },

    { id: 'sbt', code: 'S', title: '자발호흡시험 (SBT)', short: '매일 이탈 가능성 평가 → SAT와 짝지어 SBT',
      when: { any: ['mv'] }, alias: ['SBT', '자발호흡시험', '이탈', 'weaning', '발관', 'RSBI'],
      body: ['선별: 원인 호전, FiO₂ ≤0.4–0.5 · PEEP ≤5–8, 승압제 소량 이하', '실패 시 원인(체액·심부전·약물·근력) 교정 후 다음 날 재시도'],
      link: { tab: 'ibw', label: 'Vent · SBT' },
      src: 'ABC trial (Lancet 2008) · ATS/ACCP 2017 이탈 지침' },

    { id: 'bowel', code: 'B', title: '배변', short: '3일 무배변 → 완하제 · 설사 → C. difficile·EN 확인',
      when: 'always', alias: ['배변', '변비', '설사', '완하제', 'C.diff'],
      body: ['오피오이드·부동 환자는 예방적 완하제', '설사: EN 속도·삼투압, 약물(Mg·소르비톨), C. difficile 검사'],
      src: '실무 권고' },

    { id: 'lines', code: 'I', title: '카테터 제거', short: '중심정맥관·동맥관·도뇨관 — 매일 필요성 확인, 불필요 시 즉시 제거',
      when: { any: ['cvc', 'aline', 'foley'] }, alias: ['카테터', '도뇨관', 'Foley', '중심정맥관', 'CVC', 'CLABSI', 'CAUTI', '동맥관'],
      showDates: ['cvc', 'aline', 'foley'],
      body: ['도뇨관: 최소 매일 필요성 검토 (정확한 I/O 필요 시에도 대안 고려)', '중심정맥관: 정기 교체 불필요 — 필요성·삽입부 확인', '발열 원인 평가 시 카테터 감염 우선 확인'],
      src: 'SHEA/IDSA/APIC Compendium 2022 (CAUTI·CLABSI)' },

    { id: 'deesc', code: 'D', title: '항생제 de-escalation', short: '배양 확인 → 축소·중단 · 종료일 명시 · 신기능 재조정',
      when: { any: ['abx'] }, alias: ['de-escalation', '항생제 축소', '항생제 중단', '배양', 'procalcitonin', 'PCT'],
      body: ['48–72h 배양·감수성 결과로 범위 축소', '종료일(기간) 오더 시점에 명시, procalcitonin 보조', 'CrCl·RRT 변화 시 용량 재계산'],
      link: { tab: 'abx', label: '항생제 용량' },
      src: 'SSC 2021 · IDSA 항생제 관리 지침' },

    /* ── 확장: 실무 누락 빈발 ── */
    { id: 'vap', code: '+', title: 'VAP 묶음 · 커프압', short: '커프압 20–30 cmH₂O (근무조마다) · 칫솔질 구강관리(클로르헥시딘 X)',
      when: { any: ['mv'] }, alias: ['VAP', '커프압', 'cuff', '구강관리', '클로르헥시딘', '성문하흡인'],
      body: ['커프압은 시간·체위 변경으로 빠르게 떨어짐 → 근무조마다 측정', '칫솔질 구강관리, 클로르헥시딘 구강세척은 권고하지 않음', '장기 환기 예상 시 성문하 흡인 튜브, 회로는 오염·고장 시만 교체'],
      src: 'SHEA/IDSA/APIC VAP 2022' },

    { id: 'eye', code: '+', title: '눈 보호', short: '눈꺼풀 닫힘 확인 · 노출 시 윤활제·습윤 차폐 · 하루 3회 이상',
      when: { any: ['mv', 'sedated'] }, alias: ['눈', '안구', '각막', '노출각막병증', 'lagophthalmos', '안연고'],
      body: ['등급 0 완전히 닫힘 / 1 결막 노출 → 윤활제 / 2 각막 노출 → 윤활제 + 습윤 차폐(polyethylene)', '인공호흡 환자의 노출각막병증 약 50%, 대부분 첫 48시간', '충혈·분비물 → 미생물 각막염 감별, 안과 협진'],
      src: 'RCOphth Eye Care in ICU 2020 · Kousha Crit Care 2018' },

    { id: 'skin', code: '+', title: '피부 · 욕창', short: '체위변경 · 고위험(승압제·부동·영양불량) 압력부위 확인',
      when: 'always', alias: ['욕창', '피부', '체위변경', 'pressure injury'],
      body: ['천골·발뒤꿈치·후두부·기기 접촉부(튜브·마스크) 확인', '승압제 고용량·부동·저알부민은 고위험'],
      src: '실무 권고 · NPIAP 2019' },

    { id: 'deli', code: '+', title: '섬망 · 조기 재활', short: 'CAM-ICU 매 근무조 · 비약물 중재 · 조기 이상',
      when: 'always', alias: ['섬망', 'delirium', 'CAM-ICU', '조기재활', '조기이상', 'mobility', '수면'],
      body: ['섬망 예방 목적의 항정신병제 루틴 사용 권고 안 함', '조기 재활·이상(mobilization), 낮밤 구분·수면 위생, 안경·보청기', '국내: 중환자 재활·post-ICU 진료지침 2026 (조기 재활 조건부 권고)'],
      link: { tab: 'score', label: 'CAM-ICU' },
      src: 'SCCM PADIS 2018 · KSCCM 재활·post-ICU 2026' },

    { id: 'tf', code: '+', title: '수혈 역치', short: 'Hb <7 g/dL 제한 전략 (ACS는 예외)',
      when: 'always', alias: ['수혈', 'Hb', '혈색소', 'transfusion', '적혈구'],
      body: ['안정된 중환자: Hb <7에서 고려', '급성관상동맥증후군: 제한 전략 비권고(더 높은 역치)', '심장수술 후: 7.5 수준'],
      src: 'AABB 2023 · CHEST 2025 · ESICM 2020' },

    { id: 'lytes', code: '+', title: '전해질 · 인', short: 'K·Mg·P 매일 — 부정맥·이탈 실패·재급식 원인',
      when: 'always', alias: ['전해질', '칼륨', '마그네슘', '인', 'phosphate'],
      link: { tab: 'elyte', label: '전해질 보충량' },
      src: '실무 권고' },

    { id: 'fluid', code: '+', title: '수액 균형', short: '누적 I/O 확인 · 소생기 이후 de-resuscitation',
      when: 'always', alias: ['수액균형', 'I/O', '누적', '탈수액', 'de-resuscitation', '이뇨'],
      body: ['쇼크 회복 후 양(+)의 누적 균형 지속 → 이뇨·UF 고려', '유지수액·약물 희석액(숨은 수액) 합산'],
      link: { tab: 'fluid', label: '수액 I/O' },
      src: '실무 권고' },

    { id: 'meds', code: '+', title: '약물 재조정', short: '복용약 재개 · QTc 중복 · 신기능 용량 · 퇴실 시 SUP 중단',
      when: 'always', alias: ['약물재조정', 'reconciliation', 'QTc', '복용약', '스테로이드'],
      body: ['입실 전 복용약(β차단제·스타틴·항경련제·항우울제) 재개 여부', 'QTc 연장 약물 중복, 신기능 변화 시 용량', 'ICU·병원 퇴실 시 재조정 (SSC 2021 권고)'],
      src: 'SSC 2021' },

    { id: 'goc', code: '+', title: '치료 목표 · 가족', short: '연명의료계획서·사전연명의료의향서 확인 · 가족 면담 기록',
      when: 'always', alias: ['연명의료', '사전연명의료의향서', '연명의료계획서', 'DNR', '가족면담', '치료목표'],
      body: ['연명의료결정법 서식 등록 여부(연명의료정보처리시스템) 확인', '예후·치료 방향 가족 면담 날짜·내용 기록'],
      src: '연명의료결정법 · SSC 2021' }
  ]
};
if (typeof module !== 'undefined') module.exports = CARE_DATA;
