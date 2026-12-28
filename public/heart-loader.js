/* NHW beating-heart loading transition: shows a big beating heart with a
   progress ring around it whenever moving between sections or pages. */
(function () {
  'use strict';
  var el = null, hideTimer = null, shownAt = 0, watchTimer = null;

  function lang() { try { return localStorage.getItem('nhw_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; } }

  function build() {
    if (el) return el;
    el = document.createElement('div');
    el.id = 'nhw-heart-loader';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML =
      '<div class="nhw-heart-wrap">' +
        '<span class="nhw-heart-pulse"></span><span class="nhw-heart-pulse p2"></span>' +
        '<svg class="nhw-heart-ring" viewBox="0 0 200 200" aria-hidden="true">' +
          '<circle class="track" cx="100" cy="100" r="89"></circle>' +
          '<circle class="bar" cx="100" cy="100" r="89"></circle>' +
        '</svg>' +
        '<svg class="nhw-heart-svg" viewBox="0 0 100 100" aria-hidden="true">' +
          '<defs><linearGradient id="nhwHeartGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#ff6b8a"/><stop offset="1" stop-color="#e8113f"/>' +
          '</linearGradient></defs>' +
          '<path fill="url(#nhwHeartGrad)" d="M50 88C22 66 8 50 8 32 8 18 18 8 31 8c8 0 15 4 19 11 4-7 11-11 19-11 13 0 23 10 23 24 0 18-14 34-42 56z"/>' +
          '<polyline class="nhw-heart-ecg" points="18,50 36,50 43,38 51,62 57,50 82,50"/>' +
        '</svg>' +
      '</div>' +
      '<div class="nhw-heart-text"><span class="nhw-heart-label"></span><span class="nhw-heart-dots"></span></div>';
    document.body.appendChild(el);
    return el;
  }

  function show() {
    build();
    var label = el.querySelector('.nhw-heart-label');
    label.textContent = lang() === 'en' ? 'Loading' : 'جاري التحميل';
    el.dir = lang() === 'en' ? 'ltr' : 'rtl';
    clearTimeout(hideTimer);
    shownAt = Date.now();
    /* force reflow so the fade-in transition runs */
    void el.offsetWidth;
    el.classList.add('on');
    clearTimeout(watchTimer); watchTimer = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }

  function hide(minMs) {
    if (!el) return;
    var wait = Math.max(0, (minMs || 0) - (Date.now() - shownAt));
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { el.classList.remove('on'); }, wait);
  }

  /* brief heart while a same-page section switch happens underneath */
  function flash(ms) { show(); hide(ms || 800); }

  window.nhwHeartLoader = { show: show, hide: hide, flash: flash };

  /* arrival: if we came here through a transition, keep the heart a beat then fade */
  try {
    if (sessionStorage.getItem('nhw_heart_nav') === '1') {
      sessionStorage.removeItem('nhw_heart_nav');
      if (document.body) { show(); hide(650); }
      else document.addEventListener('DOMContentLoaded', function () { show(); hide(650); });
    }
  } catch (e) {}

  document.addEventListener('click', function (ev) {
    if (ev.defaultPrevented || ev.button > 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    var t = ev.target;
    if (!t || !t.closest) return;
    /* never interfere with the guided tour card */
    if (t.closest('#nhw-tour-card,.nhw-tour-card,[class*="tour-"]')) return;

    /* section tabs inside patient/doctor portals */
    var tab = t.closest('.tab-btn[data-tab]');
    if (tab && !tab.classList.contains('active')) { flash(800); return; }

    var a = t.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#' && href.length > 1) {
      if (href.length > 1) flash(750); /* same-page section anchor */
      return;
    }
    if (/^(https?:)?\/\//i.test(href) || /^(mailto:|tel:|javascript:)/i.test(href)) return;
    var dest = href.split('#')[0];
    var here = location.pathname.split('/').pop() || 'index.html';
    if (dest && dest !== here) {
      /* page change: heart now, navigate after a beat, heart again on arrival */
      ev.preventDefault();
      try { sessionStorage.setItem('nhw_heart_nav', '1'); } catch (e) {}
      show();
      setTimeout(function () { location.href = href; }, 720);
    } else if (href.indexOf('#') > -1) {
      flash(750); /* same page, different section */
    }
  }, true);

  /* programmatic navigation (login success, tour page change): heart on arrival */
  window.addEventListener('beforeunload', function () {
    try { sessionStorage.setItem('nhw_heart_nav', '1'); } catch (e) {}
  });
})();
