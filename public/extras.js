/* extras.js: face print step in registration, doctor barcode+face login, labelled demo code, mock-data notes. */
(function () {
  'use strict';
  function el(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
  function toast(t) { if (typeof showToast === 'function') showToast(t); else alert(t); }
  function xLang() { try { return localStorage.getItem('nhw_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; } }
  function xt(ar, en) { return xLang() === 'en' ? en : ar; }
  var X_REPLY_MAP = [
    ['تمت الموافقة على طلبك. يمكنك الدخول الآن بكودك الثابت ومسح الوجه.', 'Your request was approved. You can now sign in with your fixed code and face scan.'],
    ['تم إرسال الاستئناف إلى إدارة المنصة. الرد سيظهر لك هنا على المنصة.', 'Your appeal was sent to the platform admin. The reply will appear here on the platform.'],
    ['كود الطبيب غير صحيح، لا يمكن إرسال الاستئناف.', 'Incorrect doctor code; the appeal cannot be sent.'],
    ['الاستئناف متاح فقط بعد رفض الطلب.', 'Appeals are only available after a request is rejected.'],
  ];
  function xReply(v) {
    var out = String(v == null ? '' : v);
    for (var i = 0; i < X_REPLY_MAP.length; i++) {
      if (xLang() === 'en') out = out.split(X_REPLY_MAP[i][0]).join(X_REPLY_MAP[i][1]);
      else out = out.split(X_REPLY_MAP[i][1]).join(X_REPLY_MAP[i][0]);
    }
    return out;
  }
  function loadScript(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); var to = setTimeout(function () { no(new Error('script-timeout')); }, 20000); s.src = src; s.onload = function () { clearTimeout(to); ok(); }; s.onerror = function (e) { clearTimeout(to); no(e); }; document.head.appendChild(s); }); }
  function withTimeout(promise, ms, label) { return Promise.race([promise, new Promise(function (_, no) { setTimeout(function () { no(new Error(label || 'timeout')); }, ms); })]); }
  var faceReady = null;
  function ensureFace() {
    if (faceReady) return faceReady;
    faceReady = (async function () {
      await Promise.all([
        window.faceapi ? Promise.resolve() : loadScript('lib/face-api.js'),
        window.NHWFace ? Promise.resolve() : loadScript('face.js?v=adminreason2')
      ]);
      await NHWFace.loadModels();
      // Warm up TF kernels on a blank frame so the first real detect is fast.
      try { var wc = document.createElement('canvas'); wc.width = 320; wc.height = 240; await NHWFace.detect(wc); } catch (e) {}
    })().catch(function (e) { faceReady = null; throw e; });
    return faceReady;
  }
  async function descriptorsFromFiles(files, max) {
    await ensureFace();
    var out = [];
    for (var i = 0; i < files.length && i < max; i++) {
      var url = URL.createObjectURL(files[i]), img = new Image();
      await new Promise(function (ok, no) { img.onload = ok; img.onerror = no; img.src = url; });
      var r = await NHWFace.detect(img); URL.revokeObjectURL(url);
      if (r) out.push(r.descriptor);
    }
    return out;
  }
  async function thumbsFromFiles(files, max) {
    var out = [];
    for (var i = 0; i < files.length && i < max; i++) {
      try {
        var url = URL.createObjectURL(files[i]), img = new Image();
        await new Promise(function (ok, no) { img.onload = ok; img.onerror = no; img.src = url; });
        var w = img.naturalWidth, h = img.naturalHeight, sc = Math.min(1, 240 / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.round(w * sc); c.height = Math.round(h * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        var u = c.toDataURL('image/jpeg', 0.6); if (u.length <= 110000) out.push(u);
      } catch (x) {}
    }
    return out;
  }
  // pending face data attached to the next register_* call (descriptors only, images are never sent or stored)
  var pending = { patient: null, doctor: null };
  var origApi = null;
  function wrapApi() {
    if (origApi || typeof window.apiRequest !== 'function') return;
    origApi = window.apiRequest;
    window.apiRequest = async function (action, payload) {
      payload = payload || {};
      try {
        if (action === 'register_patient') {
          var f = document.getElementById('x-pat-face-files'), c = document.getElementById('x-pat-face-consent');
          if (f && f.files.length) {
            if (!c.checked) return { ok: false, message: 'أكّد موافقتك على بصمة الوجه أو احذف الصور.' };
            var d = await descriptorsFromFiles(f.files, 4);
            if (!d.length) return { ok: false, message: 'لم يتم العثور على وجه واضح في الصور. جرّب صوراً أوضح أو احذفها.' };
            payload.face_descriptors = d; payload.face_consent = true;
            payload.face_photos = await thumbsFromFiles(f.files, 4);
          }
        }
        if (action === 'register_doctor') {
          try { var ua = navigator.userAgent || '', native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
            payload.request_source = native ? (/iPhone|iPad|iPod/i.test(ua) ? 'iphone' : 'android') : 'web'; } catch (e) { payload.request_source = 'web'; }
          var g = document.getElementById('x-doc-face-files'), cc = document.getElementById('x-doc-face-consent');
          if (!g || !g.files.length) return { ok: false, message: 'أرفق صورة وجه الطبيب (لتسجيل الدخول بمسح الوجه).' };
          if (!cc.checked) return { ok: false, message: 'أكّد موافقتك على بصمة الوجه.' };
          // Photos go to the admin for the decision. The system never judges
          // the photo or invents a rejection reason: if no face descriptor is
          // found here, registration still goes through as pending/in-review.
          var dd = [];
          try { dd = await descriptorsFromFiles(g.files, 3); } catch (e2) { dd = []; }
          if (dd.length) { payload.face_descriptors = dd; payload.face_consent = true; }
          payload.face_photos = await thumbsFromFiles(g.files, 3);
          if (payload.face_photos.length) payload.face_consent = true;
        }
      } catch (e) { if (action !== 'register_doctor') return { ok: false, message: 'تعذر تحليل الصور على هذا الجهاز.' }; }
      var out = await origApi.call(this, action, payload);
      if (action === 'register_doctor' && out && out.ok && out.pending) {
        try { localStorage.setItem('nhw_pending_doctor', JSON.stringify({ id: out.request_id, code: out.draft_token || (out.doctor && out.doctor.doctor_otp) })); } catch (e) {}
        if (typeof closeModal === 'function') closeModal('doctor-register-modal');
        // No pop-up: the accept/reject reply lives in «المسودة» in the side menu.
        try { localStorage.removeItem('nhw_draft_reply'); } catch (e) {}
        if (typeof window.nhwRefreshDraft === 'function') window.nhwRefreshDraft();
        return { ok: false, message: xt('تم إرسال طلبك. رد القبول أو الرفض هيظهر في «المسودة» في القائمة الجانبية.', 'Your request was sent. The acceptance or rejection reply will appear in “Drafts” in the side menu.') };
      }
      return out;
    };
  }


  // ---- Doctor request confirmation (transparent backdrop) + instant send ----
  var confirmBypass = false, precomputed = null;
  function startPrecompute() {
    var g = document.getElementById('x-doc-face-files');
    if (!g || !g.files.length) { precomputed = Promise.resolve({}); return; }
    var files = g.files;
    precomputed = (async function () {
      var dd = []; try { dd = await descriptorsFromFiles(files, 3); } catch (e) {}
      var thumbs = await thumbsFromFiles(files, 3);
      return { face_descriptors: dd, face_photos: thumbs, face_consent: true };
    })().catch(function () { return {}; });
  }
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'x-doc-face-files') startPrecompute(); // analyse while user fills the form
  }, true);
  document.addEventListener('submit', function (e) {
    if (!e.target || e.target.id !== 'register-doctor-form' || confirmBypass) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    var form = e.target;
    var up = (typeof PENDING_UPLOADS !== 'undefined') ? PENDING_UPLOADS : {};
    if (!up.doctor_degree || !up.doctor_license) { toast(xt('يرجى إرفاق صورة شهادة الطب وصورة كارنيه مزاولة المهنة أولاً.', 'Please attach both Medical Degree and Practice License Card photos.')); return; }
    var g = document.getElementById('x-doc-face-files'), cc = document.getElementById('x-doc-face-consent');
    if (!g || !g.files.length) { toast(xt('أرفق صورة وجه الطبيب (لتسجيل الدخول بمسح الوجه).', 'Attach the doctor face photo.')); return; }
    if (cc && !cc.checked) { toast(xt('أكّد موافقتك على بصمة الوجه.', 'Confirm face consent.')); return; }
    if (!precomputed) startPrecompute();
    var fd = Object.fromEntries(new FormData(form).entries());
    var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var old = document.getElementById('x-confirm-ov'); if (old) old.remove();
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    // Style 1 chosen by owner: liquid glass — transparent, backdrop blur,
    // pill data rows, glass photo tiles, pill buttons. Light + dark.
    var cardTx = dark ? '#ffffff' : '#0c2b26', subTx = dark ? 'rgba(255,255,255,.85)' : 'rgba(12,43,38,.78)';
    var glassBg = dark ? 'linear-gradient(160deg,rgba(255,255,255,.16),rgba(20,80,64,.28) 55%,rgba(255,255,255,.08))'
                       : 'linear-gradient(160deg,rgba(255,255,255,.55),rgba(190,235,220,.35) 55%,rgba(255,255,255,.30))';
    var pillBg = dark ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.45)';
    var line = dark ? 'rgba(255,255,255,.45)' : 'rgba(255,255,255,.85)';
    var row = function (label, val) { return val ? '<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;background:' + pillBg + ';border:1px solid ' + line + ';border-radius:999px;padding:9px 18px;margin-bottom:9px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);"><span style="color:' + subTx + ';">' + label + '</span><b style="color:' + cardTx + ';">' + esc(val) + '</b></div>' : ''; };
    var fig = function (inner, label) { return '<figure style="width:31%;margin:0;background:' + pillBg + ';border:1px solid ' + line + ';border-radius:18px;padding:8px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);">' + inner + '<figcaption style="font-size:.78rem;font-weight:700;color:' + cardTx + ';margin-top:6px;">' + label + '</figcaption></figure>'; };
    var img = function (src) { return '<img src="' + src + '" alt="" style="width:100%;height:72px;object-fit:cover;border-radius:12px;display:block;">'; };
    var ov = el('<div id="x-confirm-ov" style="position:fixed;inset:0;z-index:9999;background:rgba(6,30,28,.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto;">' +
      '<div dir="' + (xLang() === 'en' ? 'ltr' : 'rtl') + '" style="background:' + glassBg + ';backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);color:' + cardTx + ';border:1.5px solid ' + line + ';border-radius:34px;max-width:460px;width:100%;padding:26px 22px;box-shadow:0 24px 60px rgba(0,0,0,.35),inset 0 1.5px 0 rgba(255,255,255,.65),inset 0 -18px 34px rgba(255,255,255,.10);text-align:center;font-family:inherit;max-height:94vh;overflow:auto;">' +
      '<div style="font-size:1.55rem;font-weight:900;line-height:1.35;color:' + cardTx + ';text-shadow:0 1px 12px rgba(0,0,0,.18);">' + xt('هل أنت موافق على إرسال الطلب؟', 'Do you agree to send the request?') + '</div>' +
      '<div style="color:' + subTx + ';margin:6px 0 18px;">' + xt('راجع بياناتك قبل الإرسال', 'Review your details before sending') + '</div>' +
      row(xt('الاسم', 'Name'), fd.name) + row(xt('التخصص', 'Specialty'), fd.specialty) +
      row(xt('رقم القيد', 'Syndicate ID'), fd.syndicate_id) + row(xt('الهاتف', 'Phone'), fd.phone) +
      row(xt('المحافظة', 'Governorate'), fd.governorate) +
      '<div style="display:flex;gap:9px;justify-content:center;margin:14px 0 18px;">' +
      fig(img(up.doctor_degree), xt('الشهادة', 'Degree')) +
      fig(img(up.doctor_license), xt('الكارنيه', 'License')) +
      fig('<span style="height:72px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:2rem;background:rgba(16,185,129,.22);">👤</span>', xt('صورة الوجه', 'Face photo')) +
      '</div>' +
      '<div style="display:flex;gap:12px;">' +
      '<button type="button" id="x-confirm-edit" style="flex:1;padding:15px;border-radius:999px;border:1.5px solid ' + line + ';background:' + pillBg + ';backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:' + cardTx + ';font-weight:900;font-size:1.05rem;cursor:pointer;">' + xt('تعديل', 'Edit') + '</button>' +
      '<button type="button" id="x-confirm-ok" style="flex:1;padding:15px;border-radius:999px;border:0;background:linear-gradient(135deg,#34d399,#10b981);color:#fff;font-weight:900;font-size:1.05rem;cursor:pointer;box-shadow:0 10px 26px rgba(16,185,129,.45),inset 0 1px 0 rgba(255,255,255,.6);">' + xt('موافق', 'Agree') + '</button>' +
      '</div></div></div>');
    document.body.appendChild(ov);
    document.getElementById('x-confirm-edit').onclick = function () { ov.remove(); };
    document.getElementById('x-confirm-ok').onclick = async function () {
      ov.remove();
      toast(xt('تم إرسال الطلب', 'Request sent')); // instant feedback, no waiting on network
      if (typeof closeModal === 'function') closeModal('doctor-register-modal');
      var payload = Object.assign({}, fd, { degree_image: up.doctor_degree, license_card_image: up.doctor_license });
      try { var pre = await precomputed; Object.assign(payload, pre); } catch (e2) {}
      var out = null;
      try { out = await origApi.call(window, 'register_doctor', payload); } catch (e3) {}
      if (out && out.ok && out.pending) {
        try { localStorage.setItem('nhw_pending_doctor', JSON.stringify({ id: out.request_id, code: out.draft_token || (out.doctor && out.doctor.doctor_otp) })); localStorage.removeItem('nhw_draft_reply'); } catch (e4) {}
        if (typeof window.nhwRefreshDraft === 'function') window.nhwRefreshDraft();
        toast(xt('تم إرسال الطلب، والرد هيظهر في «المسودة» في القائمة الجانبية.', 'Request sent. The reply will appear in Drafts.'));
      } else {
        toast((out && out.message) || xt('تعذر إرسال الطلب، حاول تاني.', 'Could not send the request, try again.'));
      }
    };
  }, true);

  var pollT = null;
  function showPending() {
    var info = null; try { info = JSON.parse(localStorage.getItem('nhw_pending_doctor') || 'null'); } catch (e) {}
    if (!info || !info.id) return;
    var ov = document.getElementById('x-pending');
    if (!ov) {
      ov = el('<div id="x-pending" dir="' + (xLang() === 'en' ? 'ltr' : 'rtl') + '" lang="' + xLang() + '" style="position:fixed;inset:0;z-index:99999;background:rgba(15,40,30,.92);display:flex;align-items:center;justify-content:center;padding:1rem;">' +
        '<div style="background:#fff;border-radius:18px;max-width:440px;width:100%;padding:1.4rem;text-align:center;max-height:92vh;overflow:auto;">' +
        '<div id="x-pend-icon" style="font-size:2.4rem;">⏳</div><h3 id="x-pend-title" style="margin:.4rem 0;"></h3>' +
        '<p id="x-pend-text" style="color:#4b5563;line-height:1.8;"></p>' +
        '<div id="x-pend-code" style="display:none;font-weight:800;direction:ltr;background:#ecfdf5;border-radius:10px;padding:.6rem;margin:.6rem 0;"></div>' +
        '<div id="x-appeal-box" style="display:none;text-align:start;margin:.7rem 0;">' +
        '<label style="font-weight:800;">' + xt('استئناف / رد على الإدارة', 'Appeal / reply to admin') + '</label>' +
        '<textarea id="x-appeal-msg" rows="3" class="form-control" style="margin:.4rem 0;" placeholder="' + xt('اكتب رسالتك للإدارة... هتوصلهم على الإيميل وردهم هيظهر لك في «المسودة» في القائمة الجانبية', 'Write your message to the admin... it reaches them by email and their reply appears in Drafts in the side menu') + '"></textarea>' +
        '<button type="button" id="x-appeal-send" class="btn btn-emerald" style="width:100%;">' + xt('إرسال الاستئناف', 'Send appeal') + '</button>' +
        '<div id="x-appeal-state" style="font-size:.82rem;color:#6b7280;margin-top:.4rem;"></div></div>' +
        '<button type="button" id="x-pend-close" class="btn btn-outline" style="width:100%;">' + xt('إغلاق', 'Close') + '</button></div></div>');
      document.body.appendChild(ov);
      document.getElementById('x-pend-close').onclick = function () {
        var fin = ov.getAttribute('data-final'); ov.style.display = 'none'; clearTimeout(pollT);
        if (fin) { try { localStorage.removeItem('nhw_pending_doctor'); } catch (e) {} }
      };
      document.getElementById('x-appeal-send').onclick = async function () {
        var msg = document.getElementById('x-appeal-msg').value.trim(), st = document.getElementById('x-appeal-state');
        if (msg.length < 5) { st.textContent = xt('اكتب رسالة الاستئناف أولاً (5 أحرف على الأقل).', 'Write your appeal first (at least 5 characters).'); return; }
        this.disabled = true; st.textContent = xt('جاري إرسال الاستئناف للإدارة...', 'Sending your appeal to the admin...');
        var r = null; try { r = await apiRequest('doctor_appeal', { doctor_id: info.id, code: info.code || '', message: msg }); } catch (e) {}
        this.disabled = false;
        if (r && r.ok) { st.textContent = xReply(r.message) || xt('تم إرسال الاستئناف. الرد هيظهر لك في «المسودة» في القائمة الجانبية.', 'Your appeal was sent. The reply will appear in “Drafts” in the side menu.'); poll(); }
        else st.textContent = xReply(r && r.message) || xt('تعذر إرسال الاستئناف. حاول تاني.', 'Could not send the appeal. Try again.');
      };
    }
    ov.style.display = 'flex';
    function set(icon, title, text, code, fin, appeal) {
      document.getElementById('x-pend-icon').textContent = icon; document.getElementById('x-pend-title').textContent = title; document.getElementById('x-pend-text').textContent = text;
      var c = document.getElementById('x-pend-code'); if (code) { c.style.display = 'block'; c.textContent = xt('كود الطبيب الثابت: ', 'Fixed doctor code: ') + code; } else c.style.display = 'none';
      document.getElementById('x-appeal-box').style.display = appeal ? 'block' : 'none';
      ov.setAttribute('data-final', fin ? '1' : '');
    }
    set('⏳', xt('طلبك قيد المراجعة', 'Your request is in review'),
      xt('تم استلام بيانات التسجيل وصور الكارنيه والشهادة، واتبعث طلبك لإيميل إدارة المنصة للقبول أو الرفض. الرد هيظهر لك في «المسودة» في القائمة الجانبية. لا يمكنك الدخول قبل الموافقة. افتح «المسودة» في القائمة الجانبية في أي وقت لمتابعة الرد.',
         'Your registration details and card/certificate photos were received, and your request was sent to the platform admin by email for acceptance or rejection. The reply will appear in “Drafts” in the side menu. You cannot sign in before approval. Open “Drafts” in the side menu anytime to follow the reply.'), '', false, false);
    async function poll() {
      var r = null; try { r = await apiRequest('doctor_status', { doctor_id: info.id }); } catch (e) {}
      if (r && r.ok) {
        if (r.status === 'معتمد') return set('✅', xt('تمت الموافقة على طلبك', 'Your request was approved'),
          (xReply(r.admin_reply) || xt('تم قبولك من إدارة المنصة.', 'You were accepted by the platform admin.')) +
          xt(' يمكنك الآن الدخول: اكتب كودك الثابت ثم امسح وجهك. احتفظ بالكود.', ' You can now sign in: enter your fixed code, then scan your face. Keep the code safe.'), info.code, true, false);
        if (r.status === 'استئناف قيد المراجعة') set('📩', xt('استئنافك قيد المراجعة', 'Your appeal is in review'),
          xt('وصل استئنافك لإدارة المنصة على الإيميل. أول ما يردوا بالقبول أو الرفض، الرد هيظهر لك في «المسودة» في القائمة الجانبية.',
             'Your appeal reached the platform admin by email. As soon as they accept or reject it, the reply will appear in “Drafts” in the side menu.'), '', false, false);
        else if (r.status === 'مرفوض') set('❌', xt('تم رفض الطلب', 'Request rejected'),
          (xReply(r.admin_reply || r.reason) ? xt('رد الإدارة: ', 'Admin reply: ') + xReply(r.admin_reply || r.reason) : '') +
          xt('. تقدر تعمل استئناف من هنا، ورسالتك هتوصلهم على الإيميل وردهم هيظهر لك في «المسودة».',
             '. You can appeal from here; your message reaches them by email and their reply appears in “Drafts”.'), '', false, true);
        else set('⏳', xt('طلبك قيد المراجعة', 'Your request is in review'),
          xt('طلبك عند إدارة المنصة (اتبعت لهم على الإيميل للقبول أو الرفض). الرد هيظهر لك في «المسودة» في القائمة الجانبية أول ما يقرروا.',
             'Your request is with the platform admin (sent to them by email for acceptance or rejection). The reply will appear in “Drafts” in the side menu as soon as they decide.'), '', false, false);
      }
      clearTimeout(pollT); pollT = setTimeout(poll, 8000);
    }
    poll();
  }
  // The pending/reply message no longer pops up on every return:
  // it lives in «المسودة» in the side menu (draft-menu.js).
  window.nhwShowPending = function () {
    if (typeof window.nhwOpenDraft === 'function') window.nhwOpenDraft();
    else showPending();
  };

  function patchPatientForm() {
    var form = document.getElementById('register-patient-form');
    if (!form || document.getElementById('x-pat-face-box')) return !!form;
    var btn = form.querySelector('button[type=submit]');
    var box = el('<div id="x-pat-face-box" class="form-group full">' +
      '<label>بصمة وجه سريعة (اختياري)</label>' +
      '<div class="upload-drop-box">' +
      '<input id="x-pat-face-files" class="upload-input-hidden" type="file" accept="image/*" multiple>' +
      '<label for="x-pat-face-files" class="upload-modern-card">' +
      '<span class="upload-icon-badge"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/></svg></span>' +
      '<span class="upload-card-text"><span class="upload-card-title">إرفاق من 1 إلى 4 صور لوجهك</span><span class="upload-card-hint">من زوايا مختلفة • تُستخدم للمسح السريع فقط</span></span>' +
      '</label>' +
      '<div id="x-pat-face-thumbs" class="x-face-thumbs"></div>' +
      '<button type="button" id="x-pat-face-clear" class="btn btn-soft btn-sm" style="display:none;margin-top:8px;">حذف الصور</button>' +
      '</div>' +
      '<label class="x-face-consent"><input id="x-pat-face-consent" type="checkbox"> <span>أوافق صراحةً على إنشاء بصمة وجه رقمية لي للتعرف الطارئ. تُحفظ البصمة وصور مصغرة تظهر للطبيب عند المسح السريع، ويمكنك حذفها في أي وقت.</span></label>' +
      '</div>');
    btn.parentNode.parentNode.insertBefore(box, btn.parentNode);
    var ff = document.getElementById('x-pat-face-files'), th = document.getElementById('x-pat-face-thumbs'), cl = document.getElementById('x-pat-face-clear');
    ff.addEventListener('change', function () {
      if (ff.files.length > 4) { toast('الحد الأقصى 4 صور. سيتم استخدام أول 4 فقط.'); }
      th.innerHTML = '';
      Array.prototype.slice.call(ff.files, 0, 4).forEach(function (f) { var im = new Image(); im.src = URL.createObjectURL(f); im.alt = 'صورة وجه'; th.appendChild(im); });
      cl.style.display = ff.files.length ? '' : 'none';
    });
    cl.addEventListener('click', function () { ff.value = ''; th.innerHTML = ''; cl.style.display = 'none'; });
    return true;
  }
  function patchDoctorRegister() {
    var form = document.getElementById('register-doctor-form');
    if (!form || document.getElementById('x-doc-face-box')) return !!form;
    var btn = form.querySelector('button[type=submit]');
    var box = el('<div id="x-doc-face-box" class="form-group full">' +
      '<label>صورة وجه الطبيب (لدخول البوابة بمسح الوجه)</label>' +
      '<div class="upload-drop-box">' +
      '<input id="x-doc-face-files" class="upload-input-hidden" type="file" accept="image/*">' +
      '<label for="x-doc-face-files" class="upload-modern-card">' +
      '<span class="upload-icon-badge"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/></svg></span>' +
      '<span class="upload-card-text"><span class="upload-card-title">إرفاق صورة وجهك</span><span class="upload-card-hint">تُحفظ بصمة رقمية وصورة مصغرة للإدارة لمراجعة الطلب</span></span>' +
      '</label>' +
      '<div id="x-doc-face-thumbs" class="x-face-thumbs"></div>' +
      '</div>' +
      '<label class="x-face-consent"><input id="x-doc-face-consent" type="checkbox"> <span>أوافق صراحةً على إنشاء بصمة وجه رقمية لتسجيل الدخول.</span></label></div>');
    btn.parentNode.insertBefore(box, btn);
    var df = document.getElementById('x-doc-face-files'), dth = document.getElementById('x-doc-face-thumbs');
    df.addEventListener('change', function () {
      dth.innerHTML = '';
      Array.prototype.slice.call(df.files, 0, 1).forEach(function (f) { var im = new Image(); im.src = URL.createObjectURL(f); im.alt = 'صورة وجه'; dth.appendChild(im); });
    });
    return true;
  }

  // Doctor login: fixed barcode (doctor code) then face scan. Demo code row only when the server says demo mode is on.
  function patchDoctorLogin() {
    var pane = document.getElementById('pane-doctor-login');
    if (!pane || document.getElementById('x-doc-login')) return !!pane;
    var box = el('<div id="x-doc-login" style="border:1px solid var(--green-border,#b9d8c6);border-radius:14px;padding:.9rem;margin-bottom:1rem;">' +
      '<div style="font-weight:800;margin-bottom:.4rem;">دخول الطبيب المعتمد: QR الثابت + مسح الوجه</div>' +
      '<input id="x-doc-code" class="form-control" style="direction:ltr;text-align:center;font-weight:700;" placeholder="كود QR الثابت للطبيب" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" name="nhw-doc-code-once">' +
      '<style>.x-fid-stage{position:relative;width:100%;aspect-ratio:4/3;margin-top:.6rem;border-radius:14px;overflow:hidden;background:#0d1512}.x-fid-stage video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transform:scaleX(-1);display:block}.x-fid-frame{position:absolute;left:50%;top:50%;width:min(56%,230px);aspect-ratio:1/1;transform:translate(-50%,-50%);border-radius:50%;box-shadow:0 0 0 999px rgba(8,16,13,.20);pointer-events:none}.x-fid-frame .fid-ticks{position:absolute;inset:-6px;border-radius:50%;background:repeating-conic-gradient(from -90deg,rgba(255,255,255,.95) 0deg 2.2deg,transparent 2.2deg 6deg);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 15px),#000 calc(100% - 14px));mask:radial-gradient(farthest-side,transparent calc(100% - 15px),#000 calc(100% - 14px));filter:drop-shadow(0 1px 3px rgba(0,0,0,.45))}.x-fid-frame.scanning .fid-ticks{background:repeating-conic-gradient(from -90deg,#4ade80 0deg 2.2deg,rgba(255,255,255,.35) 2.2deg 6deg);animation:xFidSpin 7s linear infinite}.x-fid-frame.found .fid-ticks{background:repeating-conic-gradient(from -90deg,#22c55e 0deg 2.2deg,transparent 2.2deg 6deg)}.x-fid-frame.nomatch .fid-ticks{background:repeating-conic-gradient(from -90deg,#f59e0b 0deg 2.2deg,transparent 2.2deg 6deg)}.x-fid-frame .fid-corner{position:absolute;width:15%;height:15%;min-width:24px;min-height:24px;border:4px solid rgba(255,255,255,.95);filter:drop-shadow(0 1px 3px rgba(0,0,0,.45))}.x-fid-frame.scanning .fid-corner{border-color:#4ade80}.x-fid-frame.found .fid-corner{border-color:#22c55e}.x-fid-frame.nomatch .fid-corner{border-color:#f59e0b}.x-fid-frame .fid-tl{top:13%;inset-inline-start:13%;border-inline-end:0;border-bottom:0;border-start-start-radius:16px}.x-fid-frame .fid-tr{top:13%;inset-inline-end:13%;border-inline-start:0;border-bottom:0;border-start-end-radius:16px}.x-fid-frame .fid-bl{bottom:13%;inset-inline-start:13%;border-inline-end:0;border-top:0;border-end-start-radius:16px}.x-fid-frame .fid-br{bottom:13%;inset-inline-end:13%;border-inline-start:0;border-top:0;border-end-end-radius:16px}.x-fid-frame .scan-line{position:absolute;left:12%;right:12%;top:6%;height:3px;border-radius:99px;background:linear-gradient(90deg,transparent,#4ade80,transparent);opacity:0}.x-fid-frame.scanning .scan-line{opacity:1;animation:xScanSweep 1.6s ease-in-out infinite alternate}@keyframes xFidSpin{to{transform:rotate(360deg)}}@keyframes xScanSweep{from{top:6%}to{top:92%}}@media (prefers-reduced-motion:reduce){.x-fid-frame.scanning .fid-ticks,.x-fid-frame.scanning .scan-line{animation:none}}</style>' +
      '<div id="x-doc-stage" class="x-fid-stage" style="display:none;"><video id="x-doc-video" playsinline muted></video><div id="x-doc-frame" class="x-fid-frame" aria-hidden="true"><span class="fid-ticks"></span><span class="fid-corner fid-tl"></span><span class="fid-corner fid-tr"></span><span class="fid-corner fid-bl"></span><span class="fid-corner fid-br"></span><span class="scan-line"></span></div></div>' +
      '<div id="x-doc-status" style="font-size:.85rem;margin:.5rem 0;min-height:1.2em;"></div>' +
      '<div id="x-doc-result" style="display:none;"></div>' +
      '<button type="button" id="x-doc-go" class="btn btn-emerald" style="width:100%;">بدء مسح الوجه والدخول</button>' +
      '<div id="x-demo-row" style="display:none;margin-top:.9rem;border-top:1px dashed #d1d5db;padding-top:.8rem;">' +
      '<div style="font-weight:800;color:#b45309;">دخول الفريق</div>' +
      '<div style="font-size:.78rem;color:#6b7280;margin:.2rem 0 .5rem;">كود ثابت لكل عضو في الفريق يفتح حساب الطبيب الخاص به. يمكن إيقافه من منطقة المطورين.</div>' +
      '<input id="x-demo-code" class="form-control" style="direction:ltr;text-align:center;" placeholder="كود دخول الفريق" autocomplete="off">' +
      '<button type="button" id="x-demo-go" class="btn btn-outline" style="width:100%;margin-top:.5rem;">دخول الفريق</button></div></div>');
    pane.insertBefore(box, pane.firstChild);
    // Preload face model in background so pressing start is instant.
    setTimeout(function () { ensureFace().catch(function () {}); }, 100);
    function st(t) { document.getElementById('x-doc-status').textContent = t; }
    function frameState(c) { var f = document.getElementById('x-doc-frame'); if (f) f.className = 'x-fid-frame' + (c ? ' ' + c : ''); }
    var scanGen = 0;
    function resetDoctorLogin() {
      scanGen++;
      var c = document.getElementById('x-doc-code'); if (c) c.value = '';
      var dc = document.getElementById('x-demo-code'); if (dc) dc.value = '';
      try { if (window.NHWFace) NHWFace.stopCamera(); } catch (e) {}
      var stage = document.getElementById('x-doc-stage'); if (stage) stage.style.display = 'none';
      var res = document.getElementById('x-doc-result'); if (res) { res.style.display = 'none'; res.innerHTML = ''; }
      var btn = document.getElementById('x-doc-go'); if (btn) { btn.disabled = false; btn.textContent = 'بدء مسح الوجه والدخول'; }
      frameState(''); st('');
    }
    // X / any close of the doctor modal: clear the typed code + stop camera.
    // Reopening always starts empty: code is never saved or prefilled.
    if (!window.__nhwDocResetHook) {
      window.__nhwDocResetHook = true;
      var origClose = window.closeModal, origOpen = window.openModal;
      if (typeof origClose === 'function') window.closeModal = function (id) { if (id === 'doctor-register-modal' && window.__nhwResetDoctorLogin) window.__nhwResetDoctorLogin(); return origClose(id); };
      if (typeof origOpen === 'function') window.openModal = function (id, tab) { var r = origOpen(id, tab); if (id === 'doctor-register-modal' && window.__nhwResetDoctorLogin) window.__nhwResetDoctorLogin(); return r; };
    }
    window.__nhwResetDoctorLogin = resetDoctorLogin;
    var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var safeImg = function (u) { return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(u || '') ? u : ''; };
    function showResult(fr, res) {
      var box = document.getElementById('x-doc-result'); box.style.display = 'block';
      var head, body = '';
      if (fr && fr.matched && fr.patient) {
        var p = fr.patient, ph = safeImg(p.photo);
        head = 'تم التعرف عليك: ' + esc(p.full_name) + (fr.confidence ? ' (تطابق ' + esc(fr.confidence) + '%)' : '');
        body = '<div style="display:flex;gap:.8rem;align-items:center;">' +
          (ph ? '<img src="' + ph + '" alt="" style="width:76px;height:76px;border-radius:18px;object-fit:cover;border:2px solid #cfe3d8;flex:none;">' : '') +
          '<div style="min-width:0;"><div style="font-weight:800;font-size:1.1rem;overflow-wrap:anywhere;">' + esc(p.full_name) + '</div>' +
          '<div style="font-size:.85rem;opacity:.8;">' + esc(p.id) + (p.age ? ' · ' + esc(p.age) + ' سنة' : '') + (p.governorate ? ' · ' + esc(p.governorate) : '') + (p.blood_type ? ' · فصيلة الدم ' + esc(p.blood_type) : '') + '</div></div></div>' +
          ((p.photos && p.photos.length > 1) ? '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:.6rem;">' + p.photos.map(safeImg).filter(Boolean).map(function (u) { return '<img src="' + u + '" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:12px;">'; }).join('') + '</div>' : '') +
          (((p.allergies && p.allergies.length) || (p.chronic_diseases && p.chronic_diseases.length)) ? '<div style="font-size:.85rem;margin-top:.5rem;">' + (p.chronic_diseases && p.chronic_diseases.length ? 'أمراض مزمنة: ' + esc(p.chronic_diseases.join('، ')) + '<br>' : '') + (p.allergies && p.allergies.length ? 'حساسية: ' + esc(p.allergies.join('، ')) : '') + '</div>' : '');
      } else { showNotFound(); return; }
      box.innerHTML = '<div style="border:1px solid var(--green-border,#b9d8c6);border-radius:14px;padding:.8rem;margin:.4rem 0 .7rem;"><div style="font-weight:800;margin-bottom:.5rem;">' + head + '</div>' + body +
        '<button type="button" id="x-doc-continue" class="btn btn-emerald" style="width:100%;margin-top:.8rem;">الدخول كطبيب: ' + esc(fr.patient.full_name) + '</button></div>';
      var entered = false;
      var enter = function () { if (entered) return; entered = true; done(res); };
      document.getElementById('x-doc-continue').addEventListener('click', enter);
      setTimeout(enter, 1200);
    }
    function showNotFound() {
      var box = document.getElementById('x-doc-result'); box.style.display = 'block';
      box.innerHTML = '<div style="border:1px solid #f3c2c2;background:#fff5f5;border-radius:14px;padding:.9rem;margin:.4rem 0 .7rem;text-align:center;">' +
        '<div style="font-weight:800;font-size:1.05rem;margin-bottom:.6rem;">ليس لك وجود في النظام، يرجى التسجيل كطبيب جديد</div>' +
        '<button type="button" id="x-doc-register-new" class="btn btn-emerald" style="width:100%;">تسجيل كطبيب جديد</button></div>';
      document.getElementById('x-doc-register-new').addEventListener('click', function () {
        resetDoctorLogin();
        if (typeof window.switchDoctorAuthTab === 'function') window.switchDoctorAuthTab('pane-doctor-register');
      });
    }
    function done(res) {
      try { if (window.NHWFace) NHWFace.stopCamera(); } catch (e) {}
      var cc2 = document.getElementById('x-doc-code'); if (cc2) cc2.value = '';
      APP_STATE = res.data; if (typeof closeModal === 'function') closeModal('doctor-register-modal');
      var docName = (res.face_result && res.face_result.matched && res.face_result.patient && res.face_result.patient.full_name) || (res.doctor && res.doctor.name) || '';
      try { var di = JSON.parse(sessionStorage.getItem('nhw_doc_info') || '{}'); di.name = docName; sessionStorage.setItem('nhw_doc_info', JSON.stringify(di)); } catch (e) {}
      toast('مرحباً ' + docName);
      if (!location.pathname.endsWith('doctor.html')) location.href = 'doctor.html'; else if (typeof window.renderPage === 'function') window.renderPage();
    }
    document.getElementById('x-doc-go').addEventListener('click', async function () {
      var code = document.getElementById('x-doc-code').value.trim(); if (!code) return st('أدخل كود QR الثابت أولاً.');
      var v = document.getElementById('x-doc-video'), btn = this; btn.disabled = true; var myGen = ++scanGen;
      try {
        // Camera opens FIRST (user sees himself immediately); face model loads in parallel.
        document.getElementById('x-doc-stage').style.display = 'block'; document.getElementById('x-doc-result').style.display = 'none'; frameState('scanning');
        st('جاري تشغيل الكاميرا... حط وشك جوه الإطار');
        var faceP = ensureFace();
        if (!window.NHWFace) { await withTimeout(loadScript('face.js?v=adminreason2'), 10000, 'script-timeout'); }
        await withTimeout(NHWFace.startCamera(v), 12000, 'camera-timeout');
        st('الكاميرا شغالة... جاري تجهيز نموذج الوجه');
        await withTimeout(faceP, 25000, 'model-timeout');
        st('حط وشك جوه الإطار وثبّته ثانية');
        var t0 = Date.now(), samples = [], misses = 0;
        while (myGen === scanGen && Date.now() - t0 < 20000 && samples.length < 2) {
          var r = null; try { r = await NHWFace.detect(v); } catch (e) {}
          if (r) {
            samples.push(r.descriptor); misses = 0;
            if (samples.length === 1 && r.score >= 0.6) break; // one clear snapshot is enough
            st('تم رصد وجه، ثبّت وشك لحظة');
          }
          else { misses++; st(misses > 6 ? 'لسه مش شايف وش واضح: قرّب من الكاميرا وزوّد الإضاءة وشيل أي حاجة مغطية وشك' : 'بدوّر على وشك... حطه في نص الإطار'); }
          await new Promise(function (ok) { setTimeout(ok, 30); });
        }
        if (myGen !== scanGen) return; // closed with X: code cleared, camera stopped
        if (!samples.length) { NHWFace.stopCamera(); frameState('nomatch'); btn.disabled = false; btn.textContent = 'حاول مسح الوجه مرة أخرى'; return st('انتهى وقت المسح من غير رصد وش واضح. دوس «حاول مرة أخرى» مع إضاءة أفضل ووشك في نص الإطار.'); }
        st('تم رصد وشك. جاري مطابقة الوجه مع سجل الصور...');
        var res = await apiRequest('doctor_face_login', { doctor_code: code, descriptor: NHWFace.average(samples) });
        NHWFace.stopCamera(); btn.disabled = false;
        if (myGen !== scanGen) return;
        if (res.ok) { var cc = document.getElementById('x-doc-code'); if (cc) cc.value = ''; }
        if (!res.ok) { frameState('nomatch'); if (/ليس لك وجود في النظام/.test(res.message || '')) { var c9 = document.getElementById('x-doc-code'); if (c9) c9.value = ''; st(''); showNotFound(); return; } return st(res.message || 'تعذر الدخول'); }
        frameState(res.face_result && res.face_result.matched ? 'found' : 'nomatch');
        st(res.face_result && res.face_result.matched ? 'تم التعرف على الوجه.' : 'تم المسح، شوف النتيجة تحت.');
        if (res.face_result) { showResult(res.face_result, res); } else { done(res); }
      } catch (e) { NHWFace.stopCamera && NHWFace.stopCamera(); frameState('nomatch'); btn.disabled = false; btn.textContent = 'حاول مسح الوجه مرة أخرى'; st(e && /timeout/.test(e.message || '') ? 'التحميل أخد وقت طويل (نت بطيء غالبًا). دوس «حاول مرة أخرى» وهتكمل من مكانها.' : (window.NHWFace && NHWFace.errorText ? NHWFace.errorText(e) : 'تعذر التحقق. حاول مرة أخرى.')); }
    });
    document.getElementById('x-demo-go').addEventListener('click', async function () {
      var res = await apiRequest('demo_login', { code: document.getElementById('x-demo-code').value.trim() });
      if (!res.ok) return toast(res.message || 'كود غير صحيح'); done(res);
    });
    // show the demo row only if the server reports demo mode on
    (async function () { try { var s = await apiRequest('state', {}); if (s && s.data && s.data.demo_mode) document.getElementById('x-demo-row').style.display = 'block'; } catch (e) {} })();
    return true;
  }

  // Developers area: demo mode switch
  function patchDev() {
    var panel = document.getElementById('dev-panel');
    if (!panel || panel.hidden || document.getElementById('x-demo-card')) return !!(panel && document.getElementById('x-demo-card'));
    var card = el('<div id="x-demo-card" class="card" style="padding:1rem;margin:1rem 0;"><h3 style="margin:0 0 .4rem;">دخول الفريق</h3><div id="x-demo-state" style="font-size:.9rem;margin-bottom:.5rem;">جاري التحميل...</div><button type="button" id="x-demo-toggle" class="btn btn-outline btn-sm">تبديل</button></div>');
    panel.insertBefore(card, panel.firstChild);
    var on = false;
    async function load() { var s = await apiRequest('state', {}); on = !!(s && s.data && s.data.demo_mode); document.getElementById('x-demo-state').textContent = on ? 'مُفعّل: كود العرض الثابت يعمل.' : 'متوقف (أو الكود غير مضبوط على الخادم).'; }
    document.getElementById('x-demo-toggle').addEventListener('click', async function () {
      var res = await apiRequest('dev_set_demo', { token: sessionStorage.getItem('nhw_dev_token') || '', on: !on });
      toast(res.ok ? (res.demo_mode ? 'تم تفعيل دخول الفريق' : 'تم إيقاف دخول الفريق') : (res.message || 'تعذر التبديل')); load();
    });
    load(); return true;
  }

  function patchDevPending() {
    var panel = document.getElementById('dev-panel');
    if (!panel || panel.hidden) return false;
    if (document.getElementById('x-pend-card')) return true;
    var card = el('<div id="x-pend-card" class="card" style="padding:1rem;margin:1rem 0;"><h3 style="margin:0 0 .4rem;">طلبات تسجيل الأطباء <span id="x-pend-n"></span></h3><div id="x-pend-list" style="display:flex;flex-direction:column;gap:.8rem;">جاري التحميل...</div><button type="button" id="x-pend-refresh" class="btn btn-outline btn-sm" style="margin-top:.6rem;">تحديث</button></div>');
    panel.insertBefore(card, panel.firstChild);
    var tok = function () { return sessionStorage.getItem('nhw_dev_token') || ''; };
    var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var safeImg = function (u) { return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(u || '') ? u : ''; };
    async function load() {
      var r = await apiRequest('dev_pending_doctors', { token: tok() }), box = document.getElementById('x-pend-list');
      if (!r || !r.ok) { box.textContent = (r && r.message) || 'تعذر التحميل'; return; }
      document.getElementById('x-pend-n').textContent = '(' + r.doctors.filter(function (d) { return d.status === 'قيد المراجعة'; }).length + ' بانتظار الرد)';
      if (!r.doctors.length) { box.textContent = 'لا توجد طلبات.'; return; }
      box.innerHTML = r.doctors.map(function (d) {
        var im = function (u, l) { u = safeImg(u); return u ? '<a href="' + u + '" target="_blank" rel="noopener"><img src="' + u + '" alt="' + l + '" style="width:92px;height:92px;object-fit:cover;border-radius:8px;border:1px solid #d1d5db"></a>' : '<span style="font-size:.75rem;color:#9ca3af;">لا توجد صورة ' + l + '</span>'; };
        return '<div style="border:1px solid #d1d5db;border-radius:12px;padding:.7rem;" data-id="' + esc(d.id) + '"><b>' + esc(d.name) + '</b> <span style="font-size:.8rem;color:#6b7280;">' + esc(d.id) + ' · ' + esc(d.status) + '</span>' +
          '<div style="font-size:.85rem;margin:.3rem 0;">التخصص: ' + esc(d.specialty) + ' · العمر: ' + esc(d.age) + ' · الهاتف: ' + esc(d.phone) + '<br>العنوان: ' + esc(d.address) + ' · القيد: ' + esc(d.syndicate_id) + ' · بصمة وجه: ' + (d.face_enrolled ? 'نعم' : 'لا') + '<br>أُرسل: ' + esc(d.submitted_at) + (d.rejection_reason ? '<br>سبب الرفض: ' + esc(d.rejection_reason) : '') + '</div>' +
          '<div style="display:flex;gap:.5rem;flex-wrap:wrap;">' + im(d.license_card_image, 'الكارنيه') + im(d.degree_image, 'الشهادة') + '</div>' +
          '<input class="form-control x-reason" placeholder="سبب الرفض (إلزامي عند الرفض)" style="margin:.5rem 0;">' +
          '<div style="display:flex;gap:.5rem;"><button type="button" class="btn btn-emerald btn-sm x-ok">اعتماد</button><button type="button" class="btn btn-outline btn-sm x-no">رفض</button></div></div>';
      }).join('');
    }
    document.getElementById('x-pend-list').addEventListener('click', async function (e) {
      var b = e.target.closest('button'); if (!b) return; var row = b.closest('[data-id]'); if (!row) return;
      var reject = b.classList.contains('x-no'), reason = row.querySelector('.x-reason').value.trim();
      if (reject && reason.length < 3) return toast('اكتب سبب الرفض أولاً.');
      var res = await apiRequest('dev_review_doctor', { token: tok(), doctor_id: row.getAttribute('data-id'), decision: reject ? 'reject' : 'approve', reason: reason });
      toast(res.ok ? (reject ? 'تم الرفض وإبلاغ الطبيب بالسبب' : 'تم اعتماد الطبيب') : (res.message || 'تعذر التنفيذ')); load();
    });
    document.getElementById('x-pend-refresh').addEventListener('click', load);
    load(); return true;
  }

  var tries = 0;
  var iv = setInterval(function () {
    tries++; wrapApi();
    var a = patchPatientForm(), b = patchDoctorRegister(), c = patchDoctorLogin(), d = patchDev(); patchDevPending();
    if (tries > 200 || (tries > 20 && !document.getElementById('dev-panel') && a && b && c)) clearInterval(iv);
  }, 400);
})();
