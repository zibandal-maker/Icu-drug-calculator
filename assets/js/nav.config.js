/* ═══════════════════════════════════════════════════════════════
   NAV_CONFIG — 메뉴·라우트·SEO·검색의 단일 소스 (v4β)
   - 런타임(nav-registry.js / nav-ui.js)과 빌드(build.mjs)가 같은 파일을 읽는다.
   - 메뉴 추가 = items[]에 객체 1개 추가. 코드 수정 불필요.
   - tab: DOM 컨테이너 id 접미사(#tab-<tab>). 없으면 status:'planned'.
   - enter: 탭 진입 시 순서대로 호출할 전역 함수명(개별 try/catch).
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  var NAV_CONFIG = {
    version: '4.0.4',   /* = CHANGELOG.entries[0].version (테스트로 일치 확인) */
    site: {
      origin: 'https://icucalc.kr',
      name: 'ICU 약물 계산기',
      altName: 'ICU Drug Calculator',
      titleSuffix: ' | ICU 약물 계산기',
      themeColor: '#3a5fc8',
      lang: 'ko',
      googleVerification: '860d075650487ad0',
      /* 검색엔진 소유 확인 메타 (prod 빌드에만 삽입) — 추가 = 한 줄 */
      siteVerification: [
        { name: 'naver-site-verification', content: '71f9e0c0ec3082d7b6022017adc5dd68d3ee64aa' }
      ],
      /* 서비스워커가 가로채지 않을 경로 (API·통계·앱 링크 검증) */
      swBypass: ['/api/', '/_vercel/', '/.well-known/']
    },
    /* 사용 통계 — 환자 입력값·식별자는 전송하지 않는다 (privacy.html 3항)
       - vercel.manual: 자동 추적을 끄고 첫 로드 + 앱 내 메뉴 이동마다 pageview 직접 전송 (replaceState 이동도 집계)
       - counter: 누적 방문 카운터. 브라우저당 하루 1회 POST. 서버 = static-prod/api/visit.js (Upstash Redis) */
    analytics: {
      vercel: { enabled: true, manual: true, scriptSrc: '/_vercel/insights/script.js' },
      counter: { enabled: true, endpoint: '/api/visit/', dayKey: 'icucalc-visit-day', seenKey: 'icucalc-visit-seen',
                 tz: 'Asia/Seoul', delayMs: 1500 }
    },
    /* 상단 메뉴 바 — 순서 = 표시 순서. 항목 1개 그룹은 팝업 없이 바로 이동(directIfSingle) */
    groups: [
      { id: 'drug',  label: '약물',      icon: '💊' },
      { id: 'calc',  label: '계산',      icon: '🧮' },
      { id: 'vent',  label: 'Vent',      icon: '🫁', beta: true },
      { id: 'crrt',  label: 'CRRT',      icon: '💧', beta: true },
      { id: 'fluid', label: '수액·영양', icon: '🥤' },
      { id: 'emg',   label: '응급',      icon: '🚨' },
      { id: 'etc',   label: '기타',      icon: '📋' },
      { id: 'mine',  label: '',        icon: '⭐', hiddenInBar: true }  /* 환자바 버튼으로 진입 */
    ],
    /* 메뉴 바 마지막 버튼: 전체 메뉴 + 검색 (한 화면) */
    menuButton: { id: 'all', label: '검색', icon: '🔍' },
    ui: {
      directIfSingle: true,     /* 그룹 내 사용 가능 항목 1개면 시트 없이 바로 이동 */
      sheetColumns: 3,          /* 그룹 드롭다운 격자 열 수 (스크롤 없이 한눈에) */
      dropdownWidth: 380,       /* 넓은 화면: 버튼 아래 드롭다운 폭(px) */
      wideBreakpoint: 640,      /* 이 폭 이상 = 데스크톱 레이아웃 */
      plannedLabel: '준비중',
      betaLabel: 'β',
      rememberLastPerGroup: true,
      /* 처음부터 펼쳐 둘 접힘 영역. media: 해당 화면 조건에서만 (넓은 화면=한 화면에 많은 정보, 모바일=접어서 간결) */
      openOnLoad: [
        { selector: '#tab-fluid details.fluid-card-acc', media: '(min-width: 640px)' },
        { selector: '#tab-tox details.tx-calc', media: '(min-width: 640px)' }
      ],
      storageKey: 'icucalc-nav-last'
    },
    /* 뒤로가기: 'home' = 어느 화면이든 뒤로 1회 → 첫 화면, 첫 화면에서 1회 더 → 종료 (히스토리 깊이 2 고정)
                 'stack' = 브라우저 기본(지나온 탭 순서대로) */
    history: {
      mode: 'home',
      homeHint: '첫 화면입니다 · 뒤로 한 번 더 누르면 종료',
      exitHint: '뒤로 한 번 더 누르면 종료됩니다',
      closeHint: '',
      armEvents: ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']   /* 사용자 활성화가 생기는 이벤트에서만 기록 적재 */
    },
    /* 모바일: 아래로 스크롤 시 환자 정보 줄을 숨기고 메뉴 + 슬림바만 고정.
       expandOn 'top' = 맨 위로 돌아왔을 때만 다시 펼침(보던 내용 가림 없음) · 'up' = 위로 스크롤하면 즉시 펼침 */
    stickyCollapse: {
      enabled: true,
      media: '(max-width: 639px)',
      minScroll: 140,          /* 이 위치보다 위에서는 항상 펼침 */
      delta: 14,               /* 손떨림 방지: 이만큼 움직여야 반응 */
      expandOn: 'top',
      expandSlack: 4,          /* 맨 위 판정 여유(px) */
      barId: 'sticky-bar',
      navId: 'gnav',
      keepOpenIds: ['pt-quick-wrap'],   /* 이 요소가 보이는 동안은 숨기지 않음 */
      chip: { nameId: 'ptName', weightId: 'bwt', fallbackName: '환자', unit: 'kg', action: '▾ 펼치기' }
    },
    /* 맨 위로: retapActive = 지금 화면의 메뉴 버튼을 다시 누르면 맨 위로(일정 이상 내려가 있을 때만, 아니면 원래 동작)
               fab = 오른쪽 아래 ▲ 버튼 — showAfter(화면 높이 배수) 이상 내려갔을 때만, 입력 중(키보드)에는 숨김 */
    scrollTop: {
      retapActive: true,
      retapMinScroll: 200,
      fab: { enabled: true, showAfter: 1.2, label: '맨 위로', icon: '▲', hideWhileTyping: true }
    },
    search: {
      maxResults: 8,            /* 한 화면, 스크롤 없음 */
      minChars: 1,
      placeholder: '약물·계산기·항목 검색 (초성 OK)',
      kinds: {
        menu:    { label: '메뉴',   weight: 10, keywordCap: 140 },   /* 메뉴는 이름 일치만 최상위, 키워드 일치는 구체 항목보다 아래 */
        drug:    { label: '약물',   weight: 30 },
        section: { label: '항목',   weight: 20 }
      },
      /* 탭 내부 항목 자동 색인 셀렉터 (텍스트 = 검색 라벨) */
      sectionSelectors: ['.calc-card-hdr', '.elyte-acc-btn', 'summary', '.fluid-card-hdr', '.emg-name', '.crrt-sec > div:first-child'],
      sectionStrip: ['.eacc-arrow', '.emg-caret', '.emg-route', '.vca-hint', '.facc-arrow'],
      sectionMaxLen: 42,
      sectionExcludeTabs: ['abx', 'tox', 'score', 'care'],
      /* 영문·기호 섹션 제목에 한글 검색어 연결 [제목에 포함된 문자열, 별칭] */
      sectionAliases: [
        ['CARDIAC ARREST', '심정지 소생술 CPR'], ['ANAPHYLAXIS', '아나필락시스 과민반응'], ['BRADYCARDIA', '서맥'], ['HYPERKALAEMIA', '고칼륨혈증 고칼륨'],
        ['HYPERTENSIVE', '고혈압 응급'], ['PULMONARY OEDEMA', '폐부종'], ['STATUS EPILEPTICUS', '간질지속 경련'], ['OPIOID', '아편 마약 과량'], ['ASTHMA', '천식'],
        ['K⁺', '칼륨 포타슘 저칼륨 고칼륨'], ['Na 교정', '나트륨 저나트륨 고나트륨'], ['CrCl', '신기능 크레아티닌'], ['ABGA', '동맥혈가스 산염기'], ['마그네슘', 'Mg'], ['삼투압', 'osm']
      ],   /* 이 탭들은 모듈이 직접 검색 항목 등록(NavSearch) */
      /* 약물 검색 별칭 — DRUGS.id 기준 (한글명이 없거나 상품명만 있는 약물 보강) */
      aliases: {
        'c-norepi': ['노르에피네프린', '노르에피', 'NE'], 'c-dex': ['덱스메데토미딘', '덱스', '프리세덱스'],
        'c-roc': ['로큐로늄'], 'c-bec': ['베큐로늄'], 'c-sug': ['수가마덱스'], 'c-esmo': ['에스몰롤'],
        'c-lasix': ['푸로세미드', 'furosemide'], 'c-ultiva': ['울티바'], 'c-ins': ['RI', '레귤러인슐린'],
        'oc-lido': ['리도카인'], 'oc-amio': ['아미오다론'], 'oc-adeno': ['아데노신'], 'oc-vera': ['베라파밀'],
        'oc-digo': ['디곡신'], 'oc-ntg': ['니트로글리세린', 'NTG'], 'oc-nic': ['니카르디핀'],
        'oc-flum': ['플루마제닐'], 'oc-nalox': ['날록손'], 'oc-vitk': ['비타민K', '피토나디온'],
        'c-keppra': ['레베티라세탐', '케프라'], 'c-bicarb': ['중탄산', '바이카보네이트', 'NaHCO3']
      },
      /* 접힌 영역을 여는 방법 (검색 결과 이동 시) */
      expanders: [
        { selector: '.elyte-acc-btn', openClass: 'open', fn: 'toggleElyteAcc' }
      ]
    },
    items: [
      /* ── 약물 ── */
      { id: 'vp', tab: 'vp', group: 'drug', label: '승압', icon: '🔴', slug: 'vasopressor', digest: 'drugs',
        keywords: ['승압제', 'vasopressor', 'inotrope', '쇼크', '노르에피네프린', '바소프레신', '에피네프린', '도파민', '도부타민', '페닐에프린'],
        seo: { title: '승압제·강심제 mL/hr 계산기 (노르에피네프린·바소프레신)',
               h1: '승압제·강심제 용량 계산',
               description: '노르에피네프린·바소프레신·에피네프린·페닐에프린·도부타민·도파민의 mcg/kg/min ↔ mL/hr 자동 계산. 농도 세팅별 계산, 용량 임계 경고(2차 승압제·스테로이드 고려 구간) 포함.',
               intro: '환자 체중을 한 번 입력하면 승압제·강심제의 주입 속도(mL/hr)와 용량(mcg/kg/min)이 양방향으로 계산됩니다. 국내에서 흔히 쓰는 농도 세팅을 기본값으로 제공하며, 용량 구간별 참고 경고를 함께 표시합니다.' } },
      { id: 'sd', tab: 'sd', group: 'drug', label: '진정', icon: '😴', slug: 'sedation', digest: 'drugs',
        keywords: ['진정', '진통', 'sedation', 'analgesia', 'NMBA', '근이완', '삽관', 'RSI', '덱스메데토미딘', '미다졸람', '프로포폴', '레미펜타닐', '펜타닐', '로큐로늄', '수가마덱스', '할로페리돌', '섬망'],
        seo: { title: '진정·진통·근이완제 지속주입 계산기 (덱스메데토미딘·프로포폴)',
               h1: '진정·진통·근이완제 용량 계산',
               description: '덱스메데토미딘·미다졸람·프로포폴·레미펜타닐·펜타닐·펜토바르비탈·로큐로늄·베큐로늄 지속주입 mL/hr 계산과 수가마덱스·에토미데이트·할로페리돌 용량.',
               intro: 'ICU 진정·진통(analgosedation), 신경근차단제, 이뇨제 지속주입의 용량과 주입 속도를 체중 기준으로 계산합니다.' } },
      { id: 'cardio', tab: 'cardio', group: 'drug', label: '심혈관', icon: '🫀', slug: 'cardiovascular', digest: 'drugs',
        keywords: ['항부정맥', '혈압', 'antiarrhythmic', '아미오다론', '딜티아젬', '에스몰롤', '라베탈롤', '니카르디핀', '니트로글리세린', '밀리논', '아데노신', '디곡신', '리도카인'],
        seo: { title: '심혈관 약물 계산기 (아미오다론·딜티아젬·니카르디핀·밀리논)',
               h1: '심혈관·항부정맥·강압제 용량 계산',
               description: '밀리논·딜티아젬·리도카인·아미오다론·아데노신·베라파밀·디곡신·에스몰롤·라베탈롤·니트로글리세린·니카르디핀의 볼루스·지속주입 용량과 mL/hr 계산.',
               intro: '강심제, 항부정맥제, 정맥 강압제의 부하·유지 용량과 주입 속도를 정리했습니다.' } },
      { id: 'ot', tab: 'ot', group: 'drug', label: '이외', icon: '💙', slug: 'other-drugs', digest: 'drugs',
        keywords: ['인슐린', '헤파린', '옥트레오타이드', 'PPI', '에소메프라졸', '판토프라졸', '날록손', '플루마제닐', '비타민K', '길항제', '라식스', '푸로세미드', '케프라', '레베티라세탐', '중탄산나트륨'],
        seo: { title: '인슐린·헤파린·PPI·라식스 지속주입 및 길항제 계산기',
               h1: '인슐린·헤파린·이뇨제·PPI·길항제 용량 계산',
               description: '인슐린 지속주입, 헤파린, 푸로세미드(라식스), 옥트레오타이드, PPI(에소메프라졸·판토프라졸) 지속주입, 레베티라세탐(케프라), 중탄산나트륨, 날록손·플루마제닐 길항제, 비타민K 용량 계산.',
               intro: '중환자실에서 자주 쓰는 지속주입 약물과 길항제를 모았습니다.' } },
      { id: 'abx', tab: 'abx', group: 'drug', label: '항생제', icon: '🦠', slug: 'antibiotics', digest: 'abx', beta: true,
        keywords: ['항생제', 'antibiotic', '항균제', '신기능 용량', 'CrCl 용량', '투석 용량', 'CRRT 용량', '간기능 용량', '반코마이신', '메로페넴', '콜리스틴', '항진균', '항바이러스'],
        enter: ['renderAbxTab'],
        seo: { title: 'ICU 항생제 신기능 용량 계산기 (CrCl·투석·CRRT·간기능 조절)',
               h1: 'ICU 항생제 용량 — 신기능·투석·CRRT·간기능 조절',
               description: '피페라실린-타조박탐·메로페넴·세페핌·반코마이신·테이코플라닌·콜리스틴·아미노글리코사이드·항진균제·항바이러스제 37종의 표준용량, CrCl 구간별 감량, 혈액투석·CRRT·복막투석 용량, 간기능 조절, TDM 목표. 환자 체중·CrCl 자동 반영.',
               intro: '환자 정보(나이·Cr·성별·키)를 입력하면 Cockcroft-Gault CrCl로 각 항생제의 현재 적용 용량을 바로 보여줍니다. 적응증과 균 커버리지는 만성질환 가이드의 감염·항생제 항목을 참고하십시오.' } },

      /* ── 계산 ── */
      { id: 'elyte', tab: 'elyte', group: 'calc', label: '전해질', icon: '🧪', slug: 'electrolyte',
        keywords: ['전해질', 'electrolyte', '나트륨', '저나트륨', '고나트륨', 'Na 교정', '칼슘', '보정칼슘', '알부민', 'CrCl', 'eGFR', '신기능', '삼투압', 'osmolal gap', '칼륨', '마그네슘', '인'],
        enter: ['calcNaCorrection', 'calcCorrCa', 'calcCrCl', 'calcOsm', 'calcKCorr', 'calcMgRep', 'calcPhosRep'],
        seo: { title: '전해질 교정 계산기 (Na·K·Mg·P·보정Ca·CrCl·삼투압)',
               h1: '전해질 교정 · 신기능 · 삼투압 계산',
               description: 'Adrogué-Madias Na 교정, 보정 칼슘, Cockcroft-Gault·CKD-EPI 신기능, 혈청 삼투압·osmolal gap, 칼륨·마그네슘·인 보충량 계산.',
               intro: '전해질 이상의 교정량과 속도, 신기능 추정, 삼투압 gap을 한 화면에서 계산합니다.' } },
      { id: 'calc', tab: 'calc', group: 'calc', label: '범용계산기', icon: '🧮', slug: 'infusion-calculator',
        keywords: ['범용', '인퓨전', 'infusion', 'mL/hr', '농도', '희석', 'drip rate', '커스텀'],
        enter: ['ucCalc'],
        seo: { title: '범용 인퓨전 계산기 (농도·mL/hr·용량 변환)',
               h1: '범용 인퓨전 계산기',
               description: '어떤 약물이든 믹스 농도를 넣으면 용량 ↔ mL/hr를 변환합니다. mg·mcg·unit, /kg/min·/hr 단위 지원.',
               intro: '목록에 없는 약물도 믹스 정보만으로 주입 속도와 용량을 계산할 수 있습니다.' } },
      { id: 'score', tab: 'score', group: 'calc', label: 'Scores', icon: '📊', slug: 'scores', digest: 'scores', beta: true,
        keywords: ['점수', 'score', 'SOFA', 'SOFA-2', 'APACHE', 'GCS', 'RASS', 'CAM-ICU', '섬망', 'qSOFA', 'CURB-65', 'MELD', 'MELD 3.0', 'Child-Pugh', '중증도'],
        enter: ['renderScoreTab'],
        seo: { title: '중환자 점수 계산기 (SOFA-2·SOFA·APACHE II·GCS·RASS·CAM-ICU·MELD 3.0)',
               h1: '중환자 중증도·장기부전 점수',
               description: 'SOFA-2(2025 개정)·SOFA·APACHE II·qSOFA·GCS·RASS·CAM-ICU·CURB-65·Child-Pugh·MELD-Na·MELD 3.0을 한 화면에서 계산. 환자 나이·Cr·성별·투석 여부 자동 반영, 현재 투여 중인 승압제로 SOFA 심혈관 점수 제안.',
               intro: '점수 카드를 접어 두어도 총점과 해석이 보입니다. 환자 정보와 현재약물에서 가져온 값은 자동으로 채워지며 직접 수정할 수 있습니다.' } },

      /* ── Vent · CRRT · 수액·영양 (단독 메뉴) ── */
      { id: 'ibw', tab: 'ibw', group: 'vent', label: 'Vent', icon: '🫁', slug: 'ventilator', beta: true,
        keywords: ['인공호흡기', 'ventilator', 'vent', 'ABGA', '동맥혈가스', '산염기', 'anion gap', 'Winter', 'PBW', 'IBW', 'tidal volume', '일회호흡량', 'ARDS', 'PEEP', 'SBT', 'RSBI', '발관', 'weaning', 'ROX', 'HFNC'],
        enter: ['syncIbwHeightSlider', 'cIBW', 'initVent', 'calcABGA', 'initVentV2'],
        seo: { title: '인공호흡기·ABGA 계산기 (산염기 해석·PBW 일회호흡량·ARDSnet·SBT)',
               h1: '인공호흡기 · ABGA · 폐보호 환기 · 이탈 계산',
               description: 'ABGA 산염기 단계별 해석(Winter·AG·Δratio)과 환기 조정 참고, 예측체중(PBW) 기반 폐보호 일회호흡량, ARDSnet FiO₂–PEEP 표, driving pressure, SBT 체크리스트, RSBI·발관 예측지표, 발관 후 산소요법(ROX) 참고.',
               intro: '현재 환기 설정과 ABGA를 입력하면 폐보호 환기와 이탈(weaning) 판단에 참고할 지표를 함께 보여줍니다. 베타 모듈로 검증 중입니다.' } },
      { id: 'crrt', tab: 'crrt', group: 'crrt', label: 'CRRT', icon: '💧', slug: 'crrt', beta: true,
        keywords: ['CRRT', 'CKRT', 'CVVHDF', '투석', 'effluent', 'filtration fraction', 'FF', 'nafamostat', 'citrate', 'RCA', 'premix', '프리즈마솔', 'Phoxilium'],
        enter: ['initCRRT'],
        seo: { title: 'CRRT 처방 계산기 (effluent dose·FF·premix 백·nafamostat)',
               h1: 'CRRT(CKRT) 처방 참고 계산',
               description: 'CVVHDF effluent dose, filtration fraction, delivered dose 산출과 K·P·pH 기반 premix 용액 선택, nafamostat·RCA 항응고 참고. KSN CKRT 2025·KDIGO 기반.',
               intro: '국내 표준 항응고(nafamostat)와 국내 유통 premix 용액 기준으로 CRRT 처방 핵심 수치를 계산합니다. 베타 모듈로 검증 중입니다.' } },
      { id: 'fluid', tab: 'fluid', group: 'fluid', label: '수액·영양', icon: '🥤', slug: 'fluid-nutrition',
        keywords: ['수액', 'fluid', 'I/O', '섭취배설', '영양', 'nutrition', '칼로리', '단백질', '유지수액', '4-2-1', '알부민'],
        enter: ['calcNutrition', 'initFluidModule', 'updateFluidCalc'],
        seo: { title: '수액 I/O·ICU 영양 계산기 (듀티별 섭취·배설, 칼로리·단백 목표)',
               h1: '수액 I/O 관리 · ICU 영양 목표',
               description: '근무(12·8·24시간)별 수액 섭취·배설 균형, 불감손실, 유지수액, ICU 칼로리·단백질 목표 계산.',
               intro: '근무 단위 수액 균형과 영양 목표를 체중 기반으로 계산합니다.' } },

      /* ── 응급 ── */
      { id: 'emg', tab: 'emg', group: 'emg', label: '응급약물', icon: '🚨', slug: 'emergency',
        keywords: ['응급', 'emergency', 'ACLS', '심정지', 'cardiac arrest', '삽관', '기관삽관', 'intubation', '아나필락시스', 'anaphylaxis', '고칼륨', '서맥', '빈맥', '경련', 'RSI'],
        seo: { title: '응급약물 신속 참조 (심정지·아나필락시스·고칼륨혈증)',
               h1: '응급약물 신속 참조 용량',
               description: '심정지, 아나필락시스, 고칼륨혈증, 서맥·빈맥, 경련 등 응급 상황의 1차 약물 용량을 한 화면에서 참조합니다.',
               intro: '응급 상황별 핵심 약물과 성인 표준 용량을 정리했습니다. 원내 프로토콜과 함께 확인하십시오.' } },
      { id: 'tox', tab: 'tox', group: 'emg', label: '중독·해독제', icon: '☠️', slug: 'toxicology', digest: 'tox', beta: true,
        keywords: ['중독', 'poisoning', '독성학', 'toxicology', '해독제', 'antidote', '농약', '음독', '제초제', '아세트아미노펜', 'NAC', '유기인', '글루포시네이트', '글리포세이트', '일산화탄소', '번개탄', '뱀교상', '살모사', 'EXTRIP'],
        enter: ['renderToxTab'],
        seo: { title: '중독·해독제 계산기 (아세트아미노펜 NAC·유기인계·글루포시네이트·뱀교상)',
               h1: '중독 처치 · 해독제 용량 (국내 자료 기반)',
               description: '아세트아미노펜 노모그램과 NAC 2-bag/3-bag 용량, 디곡신 Fab vial 계산, 유기인계 아트로핀·프랄리독심, 글루포시네이트·글리포세이트·파라콰트·클로르페나피르 등 국내 농약 중독, 일산화탄소·시안화물, 메탄올, 살모사 교상 항독소, 해독제 25종 체중 기반 용량과 국내 거점병원 비축 표시.',
               intro: '대한의사협회지 응급 해독제 특집, 대한임상독성학회 자료, 국립중앙의료원 거점병원 비축 목록을 1차 근거로 정리했습니다. 체중을 입력하면 해독제 용량이 자동 계산됩니다.' } },

      /* ── 기타 ── */
      { id: 'care', tab: 'care', group: 'etc', label: 'ICU Daily Check', icon: '📋', slug: 'daily-check', digest: 'care', beta: true,
        keywords: ['daily check', '데일리 체크', '일일점검', '회진', '체크리스트', 'checklist', 'FAST HUGS', 'FASTHUGS BID', '번들', 'bundle',
                   '스트레스궤양', 'SUP', 'DVT', 'VTE', '혈전예방', 'VAP', '커프압', '도뇨관', '섬망', '욕창', '눈 보호'],
        enter: ['renderCareTab'],
        seo: { title: 'ICU Daily Check — 회진 체크리스트 (스트레스 궤양·DVT 예방·VAP·카테터·혈당)',
               h1: 'ICU Daily Check · 중환자 일일 회진 체크리스트',
               description: 'FAST HUGS BID 기반 중환자 일일 점검: 스트레스 궤양 예방(SUP), DVT·VTE 예방 용량(CrCl·BMI 반영), 혈당, 영양 단백 목표, SAT·SBT, VAP 묶음·커프압, 카테터 제거, 항생제 de-escalation, 눈 보호, 섬망, 수혈 역치.',
               intro: '환자 상태(삽관·승압제·응고장애·카테터 등)를 켜면 오늘 챙겨야 할 항목만 위로 올라오고, 체중·CrCl에 맞춘 예방 용량을 함께 보여줍니다. 체크는 환자별로 하루 단위 저장됩니다.' } },

      /* ── 내 것 (환자바 버튼에서 진입, 페이지 없음) ── */
      { id: 'active', tab: 'active', group: 'mine', label: '현재약물', icon: '💉', noPage: true,
        keywords: ['현재약물', '투여중', 'active', '대시보드'],
        enter: ['renderActiveDrugs', 'updateAll'] },
      { id: 'fav', tab: 'fav', group: 'mine', label: '즐겨찾기', icon: '⭐', noPage: true,
        keywords: ['즐겨찾기', 'favorite', '별표'],
        enter: ['renderFavTab'] }
    ],
    /* 홈('/'): 기본 탭 + 사이트 전체 소개 */
    home: {
      tab: 'vp',
      seo: { title: 'ICU 약물 계산기 — 승압제·진정제 mL/hr, 전해질, Vent, CRRT',
             h1: 'ICU 약물 계산기 — 중환자실 인퓨전·전해질·환기·CRRT',
             description: 'ICU 약물 용량 계산기. 승압제·진정·진통제·항부정맥제 mL/hr 자동 계산, 전해질 교정·ABGA, 인공호흡기, CRRT, 수액 I/O·영양, 응급약물 참조. 의료전문가용 참고 도구.',
             intro: '중환자실 의료진을 위한 참고용 계산 도구입니다. 환자 체중을 한 번 입력하면 모든 계산기에 반영됩니다. 아래 메뉴에서 영역별 계산기로 이동할 수 있습니다.' }
    },
    /* 정적 SEO 본문 (빌드 전용) — 페이지마다 고유한 정적 텍스트를 넣어 '중복 페이지' 판정을 막는다.
       - deferPanels: 현재 페이지 외 정적 탭 패널은 <template>로 보관 → 앱 스크립트 직전 즉시 복원 (최종 DOM 동일)
       - 항목의 digest 키 → sources[키]. 데이터는 런타임과 같은 단일 소스(전역 변수)를 빌드 시 읽는다.
       - 섹션 추가 = sections[]에 객체 1개. 필드: list(배열 경로)·name·alt·note·group({key,list}=분류 라벨) */
    seoStatic: {
      deferPanels: true,
      panelPrefix: 'tab-',
      digestLabel: '📖 이 페이지 항목 요약',
      sources: {
        drugs:  { file: 'js/core.js', global: 'DRUGS', sections: [ { byTab: true, name: 'name', alt: 'nameKr', altFirst: true, note: 'sub' } ] },
        abx:    { file: 'js/data/abx.data.js', global: 'ABX_DATA', sections: [ { list: 'drugs', name: 'name', alt: 'kr', group: { key: 'cls', list: 'classes' } } ] },
        tox:    { file: 'js/data/tox.data.js', global: 'TOX_DATA', sections: [
                  { list: 'antidotes', label: '해독제', name: 'name', alt: 'kr', note: 'for' },
                  { list: 'poisons', label: '중독 물질', name: 'name', note: 'key' } ] },
        scores: { file: 'js/data/scores.data.js', global: 'SCORES_DATA', sections: [ { list: 'scores', name: 'name', alt: 'full' } ] },
        care:   { file: 'js/data/care.data.js', global: 'CARE_DATA', sections: [ { list: 'items', name: 'title', note: 'short' } ] }
      }
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = NAV_CONFIG;
  else root.NAV_CONFIG = NAV_CONFIG;
})(typeof window !== 'undefined' ? window : this);
