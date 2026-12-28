/* Backend routing:
   - On the website (any real http/https host) use the SAME origin, so the site
     always talks to its own backend (master code, security fixes, team codes).
   - That backend is linked server-side to the original backend
     (a separate deployment), where enrolled faces and
     records live: emergency face/name/barcode scans with no local match are
     proxied there by nhwsrv.js, so face data is reachable while the master
     code (not set on the original) keeps working here. Pointing the browser
     straight at the original broke the master code and timed out.
   - In the native app (file://, capacitor://, or https://localhost with no
     port) there is no same-origin server, so use the live website backend,
     which carries the same original-backend link. */
(function () {
  var loc = window.location || {};
  var host = loc.hostname || '';
  var isWebHost = (loc.protocol === 'http:' || loc.protocol === 'https:') &&
    host && host !== 'localhost' && host !== '127.0.0.1';
  var isLocalDev = (host === 'localhost' || host === '127.0.0.1') && !!loc.port;
  window.NHW_SERVER_URL = (isWebHost || isLocalDev) ? '' : 'https://nhw-health-wallet.vercel.app';
})();
