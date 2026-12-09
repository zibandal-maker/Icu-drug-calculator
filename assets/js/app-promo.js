/* ===== 앱 스토어 링크·출시 배너 제어 (APP_LINKS / APP_PROMO 기반, v3.18) ===== */
var AppPromo = (function(){
  function lsGet(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
  function lsSet(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }
  function each(sel, fn){ Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  function detectPlatform(){
    var ua = navigator.userAgent || '';
    if(/android/i.test(ua)) return 'android';
    if(/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    return 'desktop';
  }
  /* TWA(android-app:// 리퍼러) 또는 설치형 PWA(standalone) 실행 여부 — 세션 내 재로딩에도 유지 */
  function detectInApp(){
    try{ if(sessionStorage.getItem(APP_PROMO.inAppKey) === '1') return true; }catch(e){}
    var ref = document.referrer || '';
    var inApp = Object.keys(APP_LINKS).some(function(k){
      return ref.indexOf('android-app://' + APP_LINKS[k].packageName) === 0;
    })
      || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || window.navigator.standalone === true;
    if(inApp){ try{ sessionStorage.setItem(APP_PROMO.inAppKey, '1'); }catch(e){} }
    return inApp;
  }
  function allowed(placement, platform){
    var list = APP_PROMO.placements[placement];
    return !!list && list.indexOf(platform) >= 0;
  }
  function hideAll(){
    each('[data-applink]', function(el){ el.hidden = true; });
    each('[data-applink-wrap]', function(el){ el.hidden = true; });
    var b = document.getElementById(APP_PROMO.bannerId); if(b) b.hidden = true;
  }
  function dismiss(){
    var b = document.getElementById(APP_PROMO.bannerId); if(b) b.hidden = true;
    lsSet(APP_PROMO.dismissKey, '1');
  }

  var state = { platform: detectPlatform(), inApp: detectInApp() };

  function init(){
    document.documentElement.setAttribute('data-platform', state.platform);
    if(state.inApp) document.documentElement.setAttribute('data-in-app', '1');

    each('[data-app-text]', function(el){
      var t = APP_PROMO.text[el.getAttribute('data-app-text')];
      if(t != null) el.innerHTML = t;
    });

    each('[data-applink]', function(el){
      var cfg = APP_LINKS[el.getAttribute('data-applink')];
      var place = el.getAttribute('data-placement');
      var show = !!cfg && cfg.enabled && !state.inApp && allowed(place, state.platform);
      if(cfg) el.href = appStoreUrl(cfg.id, place);
      if(place !== 'banner') el.hidden = !show;
    });
    each('[data-applink-wrap]', function(el){
      var cfg = APP_LINKS[el.getAttribute('data-applink-wrap')];
      el.hidden = !(cfg && cfg.enabled && !state.inApp && allowed('footer', state.platform));
    });

    var app = APP_LINKS[APP_PROMO.platformId];
    var banner = document.getElementById(APP_PROMO.bannerId);
    if(banner){
      var showBanner = !!app && app.enabled && !state.inApp
        && allowed('banner', state.platform) && lsGet(APP_PROMO.dismissKey) !== '1';
      banner.hidden = !showBanner;
      each('#' + APP_PROMO.bannerId + ' [data-app-dismiss]', function(btn){ btn.addEventListener('click', dismiss); });
    }

    /* 앱이 이미 설치된 Android 브라우저 사용자는 배너·헤더 버튼 숨김 (manifest related_applications 필요) */
    if(app && navigator.getInstalledRelatedApps){
      navigator.getInstalledRelatedApps().then(function(list){
        var installed = (list || []).some(function(r){ return r.id === app.packageName; });
        if(installed){
          if(banner) banner.hidden = true;
          each('[data-placement="header"]', function(el){ el.hidden = true; });
        }
      }).catch(function(){});
    }
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { state: state, dismiss: dismiss, hideAll: hideAll };
})();
