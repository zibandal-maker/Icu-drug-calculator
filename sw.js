/* ICU 약물 계산기 — Service Worker (v4 멀티페이지, build.mjs가 생성)
   네트워크 우선 · 실패 시 캐시. 모든 페이지가 전체 앱을 포함하므로
   오프라인 내비게이션 폴백은 '/' 로 충분 (라우터가 URL로 탭 복원). */
var CACHE_VER = 'icucalc-2ab836ba';
var CORE = [
  "/",
  "/vasopressor/",
  "/sedation/",
  "/cardiovascular/",
  "/other-drugs/",
  "/antibiotics/",
  "/electrolyte/",
  "/infusion-calculator/",
  "/scores/",
  "/ventilator/",
  "/crrt/",
  "/fluid-nutrition/",
  "/emergency/",
  "/toxicology/",
  "/daily-check/",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/assets/css/app.css?v=2ab836ba",
  "/assets/css/nav.css?v=2ab836ba",
  "/assets/js/app-links.js?v=2ab836ba",
  "/assets/js/nav.config.js?v=2ab836ba",
  "/assets/js/changelog.js?v=2ab836ba",
  "/assets/js/nav-registry.js?v=2ab836ba",
  "/assets/js/core.js?v=2ab836ba",
  "/assets/js/patient.config.js?v=2ab836ba",
  "/assets/js/patient-ext.js?v=2ab836ba",
  "/assets/js/data/abx.data.js?v=2ab836ba",
  "/assets/js/abx.js?v=2ab836ba",
  "/assets/js/data/tox.data.js?v=2ab836ba",
  "/assets/js/tox.js?v=2ab836ba",
  "/assets/js/data/scores.data.js?v=2ab836ba",
  "/assets/js/scores.js?v=2ab836ba",
  "/assets/js/data/care.data.js?v=2ab836ba",
  "/assets/js/care.js?v=2ab836ba",
  "/assets/js/app-promo.js?v=2ab836ba",
  "/assets/js/nav-markup.js?v=2ab836ba",
  "/assets/js/nav-ui.js?v=2ab836ba"
];
self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_VER).then(function (c) { return c.addAll(CORE).catch(function () {}); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { if (k !== CACHE_VER) return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  if (e.request.url.indexOf('/.well-known/') >= 0) return;
  e.respondWith(fetch(e.request).then(function (res) {
    var copy = res.clone();
    caches.open(CACHE_VER).then(function (c) { c.put(e.request, copy); }).catch(function () {});
    return res;
  }).catch(function () {
    return caches.match(e.request).then(function (m) {
      if (m) return m;
      if (e.request.mode === 'navigate') return caches.match('/');
      return undefined;
    });
  }));
});
