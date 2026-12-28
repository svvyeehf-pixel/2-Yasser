/* enroll.js: patient-side opt-in card for the emergency face scan (patient.html) */
(function () {
  'use strict';
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var busy = false;

  function mount() {
    var host = document.getElementById('tab-dashboard');
    if (!host || document.getElementById('face-card')) return;
    var card = document.createElement('section'); card.id = 'face-card'; card.className = 'card face-card';
    host.appendChild(card); render();
  }
  function patient() { return typeof getActivePatient === 'function' ? getActivePatient() : null; }
  function render() {
    var card = document.getElementById('face-card'); if (!card || busy) return;
    var p = patient(); if (!p) { card.innerHTML = ''; return; }
    var on = !!(p.face_enrolled || (p.face && p.face.consent));
    var key = p.id + '|' + on + '|' + (document.documentElement.lang || '') + '|' + (document.documentElement.dir || '');
    if (card.dataset.key === key && card.innerHTML) return;
    card.dataset.key = key;
    card.innerHTML =
      '<h2 class="card-title">المسح السريع للطوارئ بالوجه</h2>' +
      '<p class="scan-hint">طبيب معتمد يتعرف عليك بمسح وجهك في الطوارئ ويرى بياناتك الحيوية. يُحفظ رقم التعريف فقط (لا صورة)، وكل اطلاع يُسجَّل، ويمكنك الإلغاء في أي وقت.</p>' +
      '<p><span class="face-badge ' + (on ? 'on' : 'off') + '">' + (on ? 'مفعّل' : 'غير مفعّل') + '</span></p>' +
      (on ? '<button class="btn btn-outline" id="face-revoke" type="button" style="width:100%">إلغاء التفعيل وحذف بصمة الوجه</button>' :
        '<label class="face-consent"><input type="checkbox" id="face-consent"><span>أوافق صراحةً على استخدام بصمة وجهي للاطلاع على بياناتي الطبية الحيوية في حالات الطوارئ فقط.</span></label>' +
        '<style>.fid-frame{position:absolute;left:50%;top:50%;width:min(56%,220px);aspect-ratio:1/1;transform:translate(-50%,-50%);border-radius:50%;box-shadow:0 0 0 999px rgba(8,16,13,.20);pointer-events:none}.fid-frame .fid-ticks{position:absolute;inset:-6px;border-radius:50%;background:repeating-conic-gradient(from -90deg,#4ade80 0deg 2.2deg,rgba(255,255,255,.35) 2.2deg 6deg);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 15px),#000 calc(100% - 14px));mask:radial-gradient(farthest-side,transparent calc(100% - 15px),#000 calc(100% - 14px));filter:drop-shadow(0 1px 3px rgba(0,0,0,.45));animation:fidSpin 7s linear infinite}.fid-frame .fid-corner{position:absolute;width:15%;height:15%;min-width:24px;min-height:24px;border:4px solid #4ade80;filter:drop-shadow(0 1px 3px rgba(0,0,0,.45))}.fid-frame .fid-tl{top:13%;inset-inline-start:13%;border-inline-end:0;border-bottom:0;border-start-start-radius:16px}.fid-frame .fid-tr{top:13%;inset-inline-end:13%;border-inline-start:0;border-bottom:0;border-start-end-radius:16px}.fid-frame .fid-bl{bottom:13%;inset-inline-start:13%;border-inline-end:0;border-top:0;border-end-start-radius:16px}.fid-frame .fid-br{bottom:13%;inset-inline-end:13%;border-inline-start:0;border-top:0;border-end-end-radius:16px}@keyframes fidSpin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.fid-frame .fid-ticks{animation:none}}</style>' +
        '<div class="face-preview" id="face-preview" hidden style="position:relative;width:min(360px,100%);aspect-ratio:4/3;margin:.8rem auto;border-radius:18px;overflow:hidden;background:#0d1512"><video id="face-video" playsinline muted style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transform:scaleX(-1)"></video><div class="fid-frame" aria-hidden="true"><span class="fid-ticks"></span><span class="fid-corner fid-tl"></span><span class="fid-corner fid-tr"></span><span class="fid-corner fid-bl"></span><span class="fid-corner fid-br"></span></div></div>' +
        '<div class="face-msg" id="face-msg"></div>' +
        '<button class="btn btn-primary" id="face-enroll" type="button" style="width:100%">تفعيل بالكاميرا الأمامية</button>');
    var en = document.getElementById('face-enroll'); if (en) en.onclick = enroll;
    var rv = document.getElementById('face-revoke'); if (rv) rv.onclick = revoke;
  }
  var msg = function (t) { var m = document.getElementById('face-msg'); if (m) m.textContent = t; };

  function otpFor(p) { return (p.otp && p.otp.code) || ''; }

  async function enroll() {
    var p = patient(); if (!p || busy) return;
    if (!document.getElementById('face-consent').checked) { showToast('يجب الموافقة الصريحة أولاً.'); return; }
    if (!NHWFace.available()) { showToast('هذا الجهاز لا يدعم الكاميرا.'); return; }
    busy = true; var btn = document.getElementById('face-enroll'); btn.disabled = true;
    try {
      msg('جاري تجهيز نموذج التعرف على الوجه...'); await NHWFace.loadModels();
      var prev = document.getElementById('face-preview'); prev.hidden = false;
      msg('جاري تشغيل الكاميرا...'); await NHWFace.startCamera(document.getElementById('face-video'));
      var list = [], t0 = Date.now();
      while (list.length < 5 && Date.now() - t0 < 25000) {
        var r = await NHWFace.detect(document.getElementById('face-video'));
        if (r) { list.push(r.descriptor); msg('ثبّت وجهك داخل الإطار (' + list.length + '/5)'); } else msg('لا يوجد وجه واضح. قرّب وجهك من الكاميرا');
        await new Promise(function (ok) { setTimeout(ok, 350); });
      }
      NHWFace.stopCamera();
      if (list.length < 5) { msg('لم يتم التقاط وجه واضح. حاول بإضاءة أفضل.'); return; }
      var res = await apiRequest('enroll_face', { patient_id: p.id, credential: otpFor(p), consent: true, descriptor: NHWFace.average(list) });
      if (!res.ok) { msg(res.message || 'تعذر التفعيل'); return; }
      APP_STATE = res.data; showToast('تم تفعيل المسح السريع بالوجه.');
    } catch (e) { NHWFace.stopCamera(); msg(NHWFace.errorText(e)); }
    finally { busy = false; var fc0 = document.getElementById('face-card'); if (fc0) fc0.dataset.key = ''; if (document.getElementById('face-card') && /تم تفعيل|مفعّل/.test(document.getElementById('face-card').textContent) === false) {} var pp = patient(); if (pp && (pp.face_enrolled || pp.face)) render(); else { var b = document.getElementById('face-enroll'); if (b) b.disabled = false; } }
  }
  async function revoke() {
    var p = patient(); if (!p || busy) return;
    var res = await apiRequest('revoke_face', { patient_id: p.id, credential: otpFor(p) });
    if (!res.ok) { showToast(res.message || 'تعذر الإلغاء'); return; }
    APP_STATE = res.data; showToast('تم إلغاء المسح السريع وحذف بصمة الوجه.'); render();
  }

  var waitState = setInterval(function () { if (typeof APP_STATE !== 'undefined' && APP_STATE && document.getElementById('tab-dashboard')) { clearInterval(waitState); mount(); } }, 200);
  var re = setInterval(function () { if (document.getElementById('face-card') && !busy) render(); }, 1500);
  window.addEventListener('pagehide', function () { clearInterval(re); if (window.NHWFace) NHWFace.stopCamera(); });
})();
