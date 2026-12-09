/* PATIENT_CONFIG — 환자 세부정보(키·나이·성별·Cr·신대체요법) 정의와 기존 계산기 연동 규칙.
   입력칸은 type=number + id → 기존 세션 저장(snapSession)이 그대로 환자별 저장. */
var PATIENT_CONFIG = {
  containerAfterId: 'pt-quick-wrap',   /* ⚙️ 빠른설정을 열면 함께 펼쳐짐 */
  fields: [
    { key: 'height', id: 'pt-height', label: '키',  unit: 'cm',    min: 100, max: 230, step: 1,   ph: '170' },
    { key: 'age',    id: 'pt-age',    label: '나이', unit: '세',    min: 18,  max: 120, step: 1,   ph: '65' },
    { key: 'scr',    id: 'pt-scr',    label: 'Cr',  unit: 'mg/dL', min: 0.1, max: 20,  step: 0.1, ph: '1.0' }
  ],
  sex:  { id: 'pt-sex', label: '성별', options: [ { v: 1, code: 'M', label: '남' }, { v: 2, code: 'F', label: '여' } ] },
  rrt:  { id: 'pt-rrt', label: '신대체', options: [
          { v: 0, code: 'none', label: '없음' }, { v: 1, code: 'hd', label: 'HD' },
          { v: 2, code: 'crrt', label: 'CRRT' }, { v: 3, code: 'pd', label: 'PD' } ] },
  /* 약물 용량용 CrCl 체중 선택 규칙 (Cockcroft-Gault)
     실체중 < IBW → 실체중 · IBW ≤ 실체중 ≤ 1.2×IBW → IBW · 1.2×IBW 초과 → AdjBW(IBW + 0.4×초과분) */
  dosingWeight: { obeseRatio: 1.2, adjFactor: 0.4 },
  /* 기존 계산기와 양방향 연동 (환자 정보가 단일 소스, 계산기에서 직접 고쳐도 환자 정보로 반영) */
  sync: {
    inputs: [ { key: 'age', ids: ['crcl-age'] }, { key: 'scr', ids: ['crcl-scr'] }, { key: 'height', ids: ['ibw-height'] } ],
    sexSetters: [ { fn: 'setCrclSex', map: { M: 'M', F: 'F' } }, { fn: 'setSex', map: { M: 'male', F: 'female' } } ],
    sexSelects: [ { id: 'na-sex', map: { M: '0.6', F: '0.5' } } ],
    after: ['calcCrCl', 'cIBW', 'calcNaCorrection', 'calcNutrition']
  }
};
