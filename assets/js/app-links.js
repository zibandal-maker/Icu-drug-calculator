var APP_LINKS = {
  android: {
    id: 'android',
    enabled: true,
    store: 'Google Play',
    appName: 'ICU 계산기',
    packageName: 'kr.icucalc.twa',
    storeBase: 'https://play.google.com/store/apps/details',
    utm: { source: 'icucalc_web', campaign: 'web_to_app' }
  }
};
var APP_PROMO = {
  platformId: 'android',
  bannerId: 'notice-app-android',
  dismissKey: 'icucalc-notice-app-android',
  inAppKey: 'icucalc-in-app',
  /* 위치별 노출 플랫폼 (android | ios | desktop). 앱(TWA)·설치된 PWA 안에서는 전부 숨김 */
  placements: {
    banner: ['android'],
    header: ['android', 'desktop'],
    footer: ['android', 'desktop', 'ios']
  },
  text: {
    bannerTitle: '📱 안드로이드 앱 정식 출시',
    bannerDesc: '<b>ICU 계산기</b>가 Google Play에 출시되었습니다. 주소창 없이 홈 화면에서 바로 실행되고, 웹과 같은 기능을 그대로 사용합니다.',
    bannerCta: '▶ Google Play에서 받기',
    later: '나중에',
    header: '앱',
    footer: '▶ Android 앱 — Google Play에서 받기'
  }
};
/* 스토어 URL 생성: placement 지정 시 Play 설치 리퍼러(UTM) 부착 → Play Console 획득 보고서에서 유입 위치 구분 */
function appStoreUrl(platformId, placement){
  var a = APP_LINKS[platformId]; if(!a) return '';
  var url = a.storeBase + '?id=' + encodeURIComponent(a.packageName);
  if(placement && a.utm){
    url += '&referrer=' + encodeURIComponent('utm_source=' + a.utm.source + '&utm_medium=' + placement + '&utm_campaign=' + a.utm.campaign);
  }
  return url;
}
/* 구조화 데이터: Android 앱(MobileApplication)을 설정값에서 생성 */
(function(){
  try{
    Object.keys(APP_LINKS).forEach(function(k){
      var a = APP_LINKS[k]; if(!a.enabled) return;
      var ld = {
        "@context": "https://schema.org",
        "@type": "MobileApplication",
        "name": a.appName,
        "alternateName": "ICU Drug Calculator",
        "operatingSystem": k === 'android' ? 'Android' : k,
        "applicationCategory": "MedicalApplication",
        "inLanguage": "ko",
        "url": appStoreUrl(k),
        "installUrl": appStoreUrl(k),
        "sameAs": "https://icucalc.kr/",
        "offers": { "@type": "Offer", "price": "0", "priceCurrency": "KRW" },
        "audience": { "@type": "MedicalAudience", "audienceType": "Clinician" }
      };
      var s = document.createElement('script');
      s.type = 'application/ld+json';
      s.text = JSON.stringify(ld);
      document.head.appendChild(s);
    });
  }catch(e){}
})();
