/* draft-menu.js: «المسودة» = item 7 in the main drawer navigation,
   same .drawer-link style and arrow as the other items.
   Clicking it goes straight to draft.html (its own page) — it does
   NOT expand inside the drawer. The status badge stays live. */
(function () {
  'use strict';
  var INFO_KEY = 'nhw_pending_doctor';
  var REPLY_KEY = 'nhw_draft_reply';
  var state = { info: null, reply: null, loading: false };
  var pollTimer = null;

  function lang() {
    try { return localStorage.getItem('nhw_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }
  function t(ar, en) { return lang() === 'en' ? en : ar; }
  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }
  function loadSaved() {
    state.info = readJson(INFO_KEY);
    state.reply = readJson(REPLY_KEY);
    if (state.info && state.reply && state.reply.request_id && state.reply.request_id !== state.info.id) {
      state.reply = null;
      try { localStorage.removeItem(REPLY_KEY); } catch (e) {}
    }
  }
  function statusKind() {
    if (!state.info) return 'none';
    var s = state.reply && state.reply.status;
    if (s === 'معتمد') return 'approved';
    if (s === 'مرفوض') return 'rejected';
    if (s === 'استئناف قيد المراجعة') return 'appeal';
    return 'pending';
  }
  function badgeText() {
    var k = statusKind();
    if (k === 'approved') return t('تم القبول', 'Accepted');
    if (k === 'rejected') return t('تم الرفض', 'Rejected');
    if (k === 'appeal') return t('استئناف', 'Appeal');
    if (k === 'pending') return t('قيد المراجعة', 'In review');
    return t('لا توجد طلبات', 'No requests');
  }

  function render() {
    var btn = document.getElementById('nhw-draft-btn');
    if (!btn) return;
    btn.querySelector('.nhw-draft-btn-label').textContent = t('المسودة', 'Drafts');
    var badge = btn.querySelector('.nhw-draft-badge');
    badge.textContent = badgeText();
    badge.className = 'nhw-draft-badge is-' + statusKind();
    btn.querySelector('.nhw-draft-arrow').textContent = lang() === 'en' ? '→' : '←';
  }

  async function refreshStatus() {
    loadSaved();
    render();
    if (!state.info || !state.info.id || typeof window.apiRequest !== 'function' || state.loading) { schedulePoll(); return; }
    state.loading = true;
    var r = null;
    try { r = await window.apiRequest('doctor_status', { doctor_id: state.info.id, code: state.info.code || '', lite: true }); } catch (e) {}
    state.loading = false;
    if (r && r.ok) {
      state.reply = {
        request_id: state.info.id, status: r.status || '',
        admin_reply: r.admin_reply || '', reason: r.reason || '',
        name: r.name || (state.reply && state.reply.name) || '',
        login_code: r.login_code || (state.reply && state.reply.login_code) || ''
      };
      try { localStorage.setItem(REPLY_KEY, JSON.stringify(state.reply)); } catch (e) {}
    }
    render();
    schedulePoll();
  }
  function schedulePoll() {
    clearTimeout(pollTimer);
    var k = statusKind();
    if (state.info && (k === 'pending' || k === 'appeal')) {
      pollTimer = setTimeout(refreshStatus, document.hidden ? 10000 : 3000);
    }
  }

  function injectStyle() {
    if (document.getElementById('nhw-draft-style')) return;
    var s = document.createElement('style');
    s.id = 'nhw-draft-style';
    s.textContent =
      '#nhw-draft-btn .nhw-draft-btn-main{display:inline-flex;align-items:center;gap:.45rem;min-width:0}' +
      '.nhw-draft-badge{font-size:.68rem;font-weight:800;line-height:1.5;padding:.08rem .5rem;border-radius:999px;border:1px solid var(--green-border,#c9ddd4);background:var(--bg-mist,#eef6f2);color:var(--text-secondary,#5b6b62);white-space:nowrap}' +
      '.nhw-draft-badge.is-pending,.nhw-draft-badge.is-appeal{background:#fff7e0;border-color:#ecd28a;color:#8a6100}' +
      '.nhw-draft-badge.is-approved{background:#e7f7ec;border-color:#9fd8ae;color:#137333}' +
      '.nhw-draft-badge.is-rejected{background:#fdecec;border-color:#f0b4b4;color:#b3261e}' +
      'html[data-theme="dark"] .nhw-draft-badge.is-pending,html[data-theme="dark"] .nhw-draft-badge.is-appeal{background:rgba(236,210,138,.16);color:#f2d492}' +
      'html[data-theme="dark"] .nhw-draft-badge.is-approved{background:rgba(80,200,120,.16);color:#8fe3a8}' +
      'html[data-theme="dark"] .nhw-draft-badge.is-rejected{background:rgba(240,120,120,.16);color:#ffb4ab}';
    document.head.appendChild(s);
  }

  function addToDrawer(force) {
    var nav = document.querySelector('#side-drawer .drawer-body > div');
    if (!nav) return false;
    if (document.getElementById('nhw-draft-btn')) return true;
    // Wait for nav.js to add items 5 (scan) and 6 (dev) so the draft
    // lands as item 7, right after «منطقة المطورين».
    if (!force && !document.getElementById('drawer-dev-link')) return false;
    injectStyle();
    var a = document.createElement('a');
    a.id = 'nhw-draft-btn';
    a.href = 'draft.html';
    a.className = 'drawer-link';
    a.innerHTML =
      '<span class="nhw-draft-btn-main"><span aria-hidden="true">📝</span>' +
      '<span class="nhw-draft-btn-label">المسودة</span>' +
      '<span class="nhw-draft-badge is-none"></span></span>' +
      '<span class="nhw-draft-arrow" aria-hidden="true">←</span>';
    var dev = document.getElementById('drawer-dev-link');
    if (dev && dev.parentNode === nav) nav.insertBefore(a, dev.nextSibling);
    else nav.appendChild(a);
    loadSaved();
    render();
    refreshStatus();
    return true;
  }

  window.nhwRefreshDraft = function () { loadSaved(); render(); return refreshStatus(); };
  window.nhwOpenDraft = function () { location.href = 'draft.html'; };

  var tries = 0;
  var iv = setInterval(function () {
    if (addToDrawer(tries > 60) || ++tries > 80) clearInterval(iv);
  }, 150);

  new MutationObserver(function () { render(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'dir'] });
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-lang]')) setTimeout(render, 60);
  }, true);
  window.addEventListener('storage', function (e) {
    if (e.key === 'nhw_lang') render();
    if (e.key === INFO_KEY || e.key === REPLY_KEY) refreshStatus();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshStatus(); });
  window.addEventListener('focus', refreshStatus);
  window.addEventListener('pageshow', refreshStatus);
})();
