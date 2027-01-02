/* CHANGELOG — 업데이트 안내 팝업 데이터 (최신이 맨 위). 새 버전 = entries 맨 앞에 1개 추가.
   기존 사용자(returningKeys 중 하나라도 있음)에게 아직 안 본 버전만 1회 표시. */
var CHANGELOG = {
  title: '📋 업데이트 안내',
  okLabel: '확인',
  storageKey: 'icucalc-seen-version',
  returningKeys: ['icu_sess', 'icu_asid', 'icucalc-theme'],
  showToNewUsers: false,
  maxShow: 2,
  delayMs: 500,
  entries: [
    { version: '4.0.4', date: '2027-01', headline: 'Norepinephrine 경고 표시 수정',
      items: [
        { icon: '⚠️', key: true, text: 'Norepinephrine: 0.25 mcg/kg/min 이상에서 떠야 할 용량 경고가 화면에 보이지 않던 오류를 수정했습니다.' },
        { icon: '💉', text: 'Norepinephrine 입력 상한을 3 mcg/kg/min으로 통일했습니다. 1 이상은 "고용량"으로 빨갛게 표시됩니다.' }
      ] },
    { version: '4.0.3', date: '2026-12', headline: '임상 근거 수정 4건',
      items: [
        { icon: '⚡', key: true, text: 'Levetiracetam 상태간질: 응급 카드와 계산기를 60 mg/kg(최대 4,500 mg), 10분에 걸쳐 주입(ESETT)으로 통일했습니다.' },
        { icon: '💧', key: true, text: '급성 폐부종: Morphine을 1차 약제에서 빼고 일상 사용 비권고로 표시했습니다 (ESC 2021 심부전).' },
        { icon: '🫘', text: 'Daily Check에서 AKI를 켜면 환자 요약·항생제 탭·CrCl 조건 항목에 "CrCl 추정 부정확" 경고가 뜹니다.' },
        { icon: '🩸', text: 'SSC 2026 반영: Norepinephrine ≥0.25 mcg/kg/min이 4시간 이상이면 hydrocortisone 고려 안내. 참고문헌을 2026판으로 바꿨습니다.' }
      ] },
    { version: '4.0.2', date: '2026-12', headline: '환자 전환 오류 수정',
      items: [
        { icon: '👥', key: true, text: '새 환자를 추가하거나 다른 환자로 바꿀 때 이전 환자의 나이·Cr·전해질·ABGA·환기 값이 남아 새 체중으로 다시 계산되던 오류를 수정했습니다. 이제 저장되지 않은 측정값은 빈칸으로 시작합니다.' },
        { icon: '📏', text: '키를 입력하지 않으면 IBW를 170 cm로 가정해 계산하지 않고 입력을 요청합니다.' }
      ] },
    { version: '4.0.1', date: '2026-12', headline: '안전 점검 수정',
      items: [
        { icon: '🩸', key: true, text: 'Heparin: 적응증별 초기 용량을 바로잡았습니다 — VTE 80 U/kg → 18 U/kg/hr, ACS 60 U/kg(최대 4,000) → 12 U/kg/hr(최대 1,000 U/hr). 원내 노모그램이 있으면 그 기준 우선.' },
        { icon: '💉', key: true, text: 'Dexmedetomidine·Fentanyl 커스텀 농도 기본값 오류(1000배) 수정. 커스텀 농도가 기본보다 10배 이상 다르면 경고가 뜹니다.' },
        { icon: '🧪', text: 'KCl 보충: 중심정맥(20 mEq/100 mL)과 말초정맥(40–80 mEq/L) 희석·속도를 나눠 표시.' },
        { icon: '⚡', text: 'Anaphylaxis: IM 에피네프린 1차, IV bolus는 숙련자·모니터 하에서만, 불응성은 지속주입. 스테로이드·항히스타민은 보조로 표시 (RCUK 2021).' }
      ] },
    { version: '4.0.0', date: '2026-12', headline: '메뉴·검색 개편',
      items: [
        { icon: '🧭', key: true, text: '메뉴가 상단 한 줄로 바뀌었습니다. 약물▾·계산▾은 눌러서 하위 메뉴 선택, Vent·CRRT·수액·영양·응급은 바로 이동합니다.' },
        { icon: '🔍', key: true, text: '검색: 약물명·계산기·세부 항목을 한글 초성으로도 찾습니다 (예: ㄴㄹㅇㅍ). PC는 / 키.' },
        { icon: '↩️', text: '뒤로가기: 어느 화면이든 한 번 누르면 첫 화면, 첫 화면에서 한 번 더 누르면 종료됩니다.' },
        { icon: '📱', text: '모바일에서 아래로 스크롤하면 환자 정보 줄이 숨고 메뉴와 요약 줄만 남습니다. 요약 줄(▾ 펼치기)을 누르거나 맨 위로 가면 다시 펼쳐집니다.' },
        { icon: '⬆️', text: '맨 위로: 지금 보고 있는 메뉴 버튼을 한 번 더 누르거나, 오른쪽 아래 ▲ 버튼(많이 내려갔을 때만 표시).' },
        { icon: '🔗', text: '화면마다 고유 주소가 생겨 즐겨찾기·공유가 가능합니다.' },
        { icon: '🦠', key: true, text: '신규(β) 항생제: 37종 표준용량 + CrCl·투석·CRRT·간기능 조절을 환자에 맞춰 자동 표시 (약물▾ → 항생제).' },
        { icon: '☠️', key: true, text: '신규(β) 중독·해독제: 국내 자료 기반 25개 중독 처치, 해독제 25종 체중 용량, APAP·NAC·디곡신 Fab 계산기 (응급▾).' },
        { icon: '📊', key: true, text: '신규(β) Scores: SOFA-2(2025)·SOFA·APACHE II·qSOFA·GCS·RASS·CAM-ICU·CURB-65·Child-Pugh·MELD 3.0 — 접혀 있어도 점수·해석 표시 (계산▾).' },
        { icon: '📋', key: true, text: '신규(β) ICU Daily Check: 환자 상태를 켜면 오늘 챙길 항목(스트레스 궤양·DVT 예방 용량·VAP·카테터·혈당 등)만 위로 — 기타▾.' },
        { icon: '📈', text: '반코마이신 AUC 계산기(2점 채혈) — 항생제 탭.' },
        { icon: '⚙️', text: '환자 정보(⚙️)에 키·나이·성별·Cr·투석 여부 추가 → IBW·BSA·CrCl·eGFR 자동 계산, 기존 계산기와 연동.' }
      ] }
  ]
};
/* 기존 사용자 판정은 core.js가 세션을 새로 만들기 '전'에 해야 함 → 이 파일은 core.js보다 먼저 로드 */
CHANGELOG.isReturning = (function () {
  try { return CHANGELOG.returningKeys.some(function (k) { return localStorage.getItem(k) != null; }); } catch (e) { return false; }
})();
