// Register once, even when hydration completes after window.load.
(function () {
  if (!('serviceWorker' in navigator)) return;
  // The first document loaded before the worker could cache its assets. Let
  // the new controller see those requests without replacing a live login.
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!navigator.serviceWorker.controller || !window.performance?.getEntriesByType) return;
    var assets = new Set();
    for (var entry of window.performance.getEntriesByType('resource')) {
      var url = new URL(entry.name, window.location.href);
      if (url.origin !== window.location.origin || url.search || url.hash) continue;
      if (/^\/(?:_next\/static\/.*\.(?:js|css|woff2?|ttf|otf)|fonts\/.*\.(?:woff2?|ttf|otf))$/i.test(url.pathname)) {
        assets.add(url.href);
      }
    }
    assets.forEach(function (asset) {
      fetch(asset, { mode: 'same-origin', cache: 'force-cache' }).catch(function () {});
    });
  });
  function register() {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(function (registration) {
      registration.update().catch(function () {});
    }).catch(function () {});
  }
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
})();
