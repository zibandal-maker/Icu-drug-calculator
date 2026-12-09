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
    { version: '4.0.0', date: '2026-12', headline: '메뉴·검색 개편',
      items: [
        { icon: '🧭', key: true, text: '메뉴가 상단 한 줄로 바뀌었습니다. 약물▾·계산▾은 눌러서 하위 메뉴 선택, Vent·CRRT·수액·영양·응급은 바로 이동합니다.' },
        { icon: '🔍', key: true, text: '검색: 약물명·계산기·세부 항목을 한글 초성으로도 찾습니다 (예: ㄴㄹㅇㅍ). PC는 / 키.' },
        { icon: '↩️', text: '뒤로가기: 어느 화면이든 한 번 누르면 첫 화면, 첫 화면에서 한 번 더 누르면 종료됩니다.' },
        { icon: '📱', text: '모바일에서 아래로 스크롤하면 환자 정보 줄이 숨고 메뉴만 남습니다. 오른쪽 위 환자 표시를 누르거나 위로 스크롤하면 다시 나타납니다.' },
        { icon: '🔗', text: '화면마다 고유 주소가 생겨 즐겨찾기·공유가 가능합니다.' },
        { icon: '🦠', key: true, text: '신규(β) 항생제: 37종 표준용량 + CrCl·투석·CRRT·간기능 조절을 환자에 맞춰 자동 표시 (약물▾ → 항생제).' },
        { icon: '☠️', key: true, text: '신규(β) 중독·해독제: 국내 자료 기반 25개 중독 처치, 해독제 25종 체중 용량, APAP·NAC·디곡신 Fab 계산기 (응급▾).' },
        { icon: '📊', key: true, text: '신규(β) Scores: SOFA-2(2025)·SOFA·APACHE II·qSOFA·GCS·RASS·CAM-ICU·CURB-65·Child-Pugh·MELD 3.0 — 접혀 있어도 점수·해석 표시 (계산▾).' },
        { icon: '📈', text: '반코마이신 AUC 계산기(2점 채혈) — 항생제 탭.' },
        { icon: '⚙️', text: '환자 정보(⚙️)에 키·나이·성별·Cr·투석 여부 추가 → IBW·BSA·CrCl·eGFR 자동 계산, 기존 계산기와 연동.' }
      ] }
  ]
};
/* 기존 사용자 판정은 core.js가 세션을 새로 만들기 '전'에 해야 함 → 이 파일은 core.js보다 먼저 로드 */
CHANGELOG.isReturning = (function () {
  try { return CHANGELOG.returningKeys.some(function (k) { return localStorage.getItem(k) != null; }); } catch (e) { return false; }
})();
