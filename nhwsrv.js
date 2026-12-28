// National Health Wallet backend (Node.js, zero dependencies).
// Same API contract as php/api.php: GET/POST /php/api.php?action=... (also /api?action=...)
// Serves the website (static files) and the mobile app from one server.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '8080', 10);
const WEB_ROOT = path.resolve(process.env.WEB_ROOT || path.join(__dirname, 'public'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const DATA_FILE = path.join(DATA_DIR, 'store.json');
const SEED_FILE = path.join(__dirname, 'data', 'seed_data.json');
const MAX_BODY = 12 * 1024 * 1024; // prescription / degree images arrive as base64

const pad = (n) => String(n).padStart(2, '0');
function cairoNow(offsetMin = 0) {
  const d = new Date(Date.now() + offsetMin * 60000);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const g = (t) => parts.find((p) => p.type === t).value;
  const hh = g('hour') === '24' ? '00' : g('hour');
  return { date: `${g('year')}-${g('month')}-${g('day')}`, dt: `${g('year')}-${g('month')}-${g('day')} ${hh}:${g('minute')}`, year: g('year'), hm: `${hh}:${g('minute')}` };
}
const rnd = (a, b) => crypto.randomInt(a, b + 1);
const otp = () => String(rnd(100000, 999999)).padStart(6, '0');
const s = (v, d = '') => (v === undefined || v === null ? d : String(v)).trim();

// ---------- storage ----------
const db = require('./nhwdb');
let store;
function loadStore() {
  if (store) return store;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const file = fs.existsSync(DATA_FILE) ? DATA_FILE : SEED_FILE;
  store = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const k of ['patients', 'doctors', 'sms_logs', 'examination_logs', 'issued_prescriptions']) if (!Array.isArray(store[k])) store[k] = [];
  return store;
}
let seedDevs=null;
function normalizeStore(){
  if(!store) return;
  const seen=new Set();
  for(const d of store.doctors||[]){ if(seen.has(d.id)){ let i=2; while(seen.has(d.id+'-'+i)) i++; d.id=d.id+'-'+i; } seen.add(d.id); }
  try{
    if(!seedDevs) seedDevs=(JSON.parse(fs.readFileSync(SEED_FILE,'utf8')).developers||[]);
    store.developers=store.developers||[];
    for(const sd of seedDevs) if(!store.developers.some(x=>x.name===sd.name)) store.developers.push(sd);
  }catch(e){}
  try{ syncFaceRegistry(); }catch(e){}
}
function saveStore() {
  const tmp = DATA_FILE + '.tmp';
  if (db.enabled()) { db.save(store); return; }
  if (blobOn()) { blobSave(); return; }
  try { fs.writeFileSync(tmp, JSON.stringify(store, null, 2)); fs.renameSync(tmp, DATA_FILE); } catch (e) { /* serverless read-only fs: keep in-memory */ }
  try { syncExports(); } catch (e) { console.error('export sync failed', e.message); }
}

// ---------- persistent store via private Vercel Blob (survives redeploy/instances) ----------
const blobOn = () => !db.enabled() && !!process.env.BLOB_READ_WRITE_TOKEN;
let blobPending=null, blobRunning=false, blobAgain=false, blobVersionAt=0, blobWaiters=[];
async function blobFetch(path, opts={}) {
  return fetch('https://blob.vercel-storage.com'+path, {...opts, headers:{Authorization:'Bearer '+process.env.BLOB_READ_WRITE_TOKEN,'x-api-version':'10',...(opts.headers||{})}});
}
async function blobMainMeta() {
  const r = await blobFetch('/?prefix=nhw-store.json&limit=10');
  if (!r.ok) throw new Error('blob list '+r.status);
  const j = await r.json();
  return (j.blobs||[]).find((b)=>b.pathname==='nhw-store.json') || null;
}
async function blobDownload(b) {
  const g = await fetch(b.url + '?v=' + Date.now(), {headers:{Authorization:'Bearer '+process.env.BLOB_READ_WRITE_TOKEN,'Cache-Control':'no-cache'}});
  if (!g.ok) throw new Error('blob get '+g.status);
  const data = await g.json();
  blobVersionAt = Date.parse(b.uploadedAt) || Date.now();
  return data;
}
async function blobLoad(seed) {
  try {
    let b = await blobMainMeta();
    if (!b) { // fall back to newest timestamped snapshot if the main copy is missing
      const r = await blobFetch('/?prefix=nhw-store&limit=1000');
      if (r.ok) b = ((await r.json()).blobs||[]).sort((x,y)=>new Date(y.uploadedAt)-new Date(x.uploadedAt))[0] || null;
    }
    if (!b) { await blobWrite(seed); return seed; }
    return await blobDownload(b);
  } catch(e){ console.error('blob load failed', e.message); return seed; }
}
// Cross-instance freshness: another warm instance may hold a stale in-memory
// store (15s cache) and reject a brand-new panel password / overwrite newer
// data on its next save. For panel + request paths, check the main blob's
// uploadedAt (one small list call) and reload only when it actually changed.
async function blobRefresh() {
  if (!blobOn()) return;
  try {
    const b = await blobMainMeta();
    if (!b) return;
    const up = Date.parse(b.uploadedAt) || 0;
    if (!store || up > blobVersionAt + 250) {
      store = await blobDownload(b);
      for (const k of ['patients', 'doctors', 'sms_logs', 'examination_logs', 'issued_prescriptions']) if (!Array.isArray(store[k])) store[k] = [];
      normalizeStore();
      try { blobCacheAt = Date.now(); } catch (e) {}
    }
  } catch(e){ console.error('blob refresh failed', e.message); }
}
let blobPruneAt=0;
async function blobPrune() { // delete old timestamped snapshots, keep newest 2 as backup
  if (Date.now()-blobPruneAt < 600000) return; blobPruneAt=Date.now();
  try {
    const r = await blobFetch('/?prefix=nhw-store-&limit=1000'); if (!r.ok) return;
    const old = ((await r.json()).blobs||[]).sort((x,y)=>new Date(y.uploadedAt)-new Date(x.uploadedAt)).slice(2);
    if (old.length) await blobFetch('/delete', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({urls: old.map(b=>b.url)})});
  } catch(e){ console.error('blob prune failed', e.message); }
}
async function blobWrite(snap) {
  const body = typeof snap==='string'?snap:JSON.stringify(snap);
  // fixed pathname + overwrite: one live copy only (timestamped names filled 937MiB of the 1GB free Blob)
  const r = await blobFetch('/?pathname=nhw-store.json', {method:'PUT', headers:{'x-vercel-blob-access':'private','x-content-type':'application/json','x-add-random-suffix':'0','x-allow-overwrite':'1','x-cache-control-max-age':'0'}, body});
  if (!r.ok) throw new Error('blob put '+r.status+' '+(await r.text()).slice(0,200));
  try { const j = await r.json(); blobVersionAt = Date.parse(j.uploadedAt) || Date.now(); } catch(e){ blobVersionAt = Date.now(); }
  blobPrune();
}
function blobSave() {
  if (!blobOn()) return;
  try { blobCacheAt = Date.now(); } catch (e) {} // our in-memory copy is the newest
  blobPending = JSON.stringify(store);
  if (blobRunning) { blobAgain=true; return; }
  blobRunning=true;
  (async()=>{ do{ blobAgain=false; const w=blobWaiters; blobWaiters=[]; try{ await blobWrite(blobPending); }catch(e){ console.error('blob save failed',e.message);} w.forEach((r)=>r()); }while(blobAgain); blobRunning=false; })();
}
// Save and wait until the snapshot is actually in Blob (panel password must be
// durable BEFORE the email with it is sent / before login answers).
function saveStoreAsync() {
  if (db.enabled()) { db.save(store); return Promise.resolve(); }
  if (!blobOn()) { saveStore(); return Promise.resolve(); }
  const done = new Promise((res)=>{ blobWaiters.push(res); blobSave(); });
  return Promise.race([done, new Promise((res)=>setTimeout(res, 8000))]);
}
async function blobIdle(){ while(blobRunning) await new Promise(r=>setTimeout(r,25)); }

function csvCell(v) { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function syncExports() {
  const dir = path.join(DATA_DIR, 'exports'); fs.mkdirSync(dir, { recursive: true });
  const rows = [['معرف المريض', 'الاسم الرباعي', 'الهاتف', 'صلة القرابة', 'فصيلة الدم', 'المحافظة', 'الحساسية', 'الأمراض المزمنة']];
  for (const p of store.patients) rows.push([p.id, p.full_name, p.phone, p.relation, p.blood_type, p.governorate, (p.allergies || []).join(' - '), (p.chronic_diseases || []).join(' - ')]);
  fs.writeFileSync(path.join(dir, 'patients_excel.csv'), '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
}

// Demo mode: a fixed test code (set in NHW_DEMO_CODE, never in the app) opens the demo doctor portal. Off switch: NHW_DEMO_MODE=off or the developers toggle.
function demoOn() { return process.env.NHW_DEMO_MODE !== 'off' && !!store && store.demo_enabled !== false && !!process.env.NHW_DEMO_PEPPER; }
// Demo doctor codes are never stored: a doctor keeps only HMAC(pepper, code); the pepper lives in the server environment.
function demoDerive(code) { return 'dm-' + crypto.createHmac('sha256', String(process.env.NHW_DEMO_PEPPER || '')).update(String(code)).digest('hex').slice(0, 20); }
function demoDoctorFor(code) { if (!demoOn() || !/^[A-Za-z0-9-]{6,24}$/.test(String(code || ''))) return null; const dv = demoDerive(code); return store.doctors.find((d) => d.demo && d.doctor_otp === dv) || null; }
const DEMO_DOC_ID = 'DOC-DEMO';
function statusBlock(d) {
  if (!d || d.status === 'معتمد') return null;
  if (d.status === 'مرفوض') { const r = adminReason(d); return r ? 'تم رفض طلبك. رد الإدارة: ' + r : 'تم رفض طلبك.'; }
  return 'طلبك قيد المراجعة بانتظار رد الإدارة. لا يمكنك الدخول قبل الموافقة.';
}
// The ONLY rejection reason ever shown to an applicant is the exact text the
// admin typed. Legacy auto-generated defaults are treated as no reason.
const AUTO_REASONS = ['لم تُذكر أسباب. يمكنك الاستئناف من المنصة.', 'غير مذكور', 'No reasons were given. You can appeal from the platform.', 'Not specified'];
function adminReason(d) { const r = s(d && (d.rejection_reason || d.admin_reply)); return AUTO_REASONS.includes(r) ? '' : r; }
function safeFace(o) { if (!o) return o; const { face, login_code_hash, login_code_salt, login_code_enc, draft_token_hash, ...rest } = o; return Object.assign(rest, { face_enrolled: !!(face && face.consent) }); }
function descList(v, max) { return (Array.isArray(v) ? v : []).slice(0, max).map((x) => validDescriptor(x)).filter(Boolean); }
// Session code rotation: every active patient code is replaced with a fresh random one every 15 minutes.
const OTP_ROTATE_MS = 15 * 60 * 1000;
function rotateDueOtps() {
  const nowMs = Date.now(); let changed = false;
  for (const p of store.patients) {
    if (!p.otp || p.otp.active === false || !p.otp.code) continue;
    if (!p.otp.rotated_at) { p.otp.rotated_at = nowMs; p.otp.expires_at = cairoNow(15).dt; changed = true; continue; }
    if (nowMs - p.otp.rotated_at >= OTP_ROTATE_MS) {
      let c = otp(); while (c === p.otp.code) c = otp();
      p.otp = { code: c, prev: p.otp.code, expires_at: cairoNow(15).dt, active: true, rotated_at: nowMs };
      changed = true;
    }
  }
  if (changed) saveStore();
}
// Per-request caller identity, resolved from the credential passed with the request.
let currentAuth = null;
function authFor(cred) {
  cred = s(cred);
  if (!cred) return null;
  if (['موثق','غير مسجل (اختياري)'].includes(cred)) return null;
  const p = store.patients.find((x) => x.otp && x.otp.active !== false && (x.otp.code === cred || (x.otp.prev && x.otp.prev === cred)));
  if (p) return { patientId: p.id };
  const low = cred.toLowerCase();
  const d = store.doctors.find((x) => (x.doctor_otp && s(x.doctor_otp).toLowerCase() === low) || loginCodeMatches(x, cred));
  if (d) return { doctorId: d.id };
  const dd = demoDoctorFor(cred);
  if (dd) return { doctorId: dd.id };
  return null;
}
// Public view of the store: face templates/photos, other people's OTPs, national IDs, phones and logs never leave the server.
// Only the authenticated caller sees their own OTP / national ID / phone.
function pub(auth) {
  auth = auth || currentAuth || {};
  const pid = s(auth.patientId), did = s(auth.doctorId);
  const ownDocOtp = did ? s((store.doctors.find((d) => d.id === did) || {}).doctor_otp) : '';
  const cleanLogs = (logs) => (Array.isArray(logs) ? logs : []).map((l) => Object.assign({}, l, { doctor_otp: (ownDocOtp && l.doctor_otp === ownDocOtp) ? l.doctor_otp : (l.doctor_otp ? '—' : l.doctor_otp), patient_otp: (l.patient_otp ? '—' : l.patient_otp) }));
  return Object.assign({}, store, {
    patients: store.patients.map((p) => {
      const { face, ...rest } = p;
      const o = Object.assign({}, rest, { face_enrolled: !!(face && face.consent && face.descriptor), face_enrolled_at: face && face.enrolled_at, audit_logs: cleanLogs(p.audit_logs) });
      if (p.id !== pid) return { id:p.id, full_name:p.full_name, relation:p.relation, governorate:p.governorate, blood_type:p.blood_type, face_enrolled:o.face_enrolled, medications:[], records:[], glucose_readings:[], allergies:[], chronic_diseases:[], audit_logs:[], alert_settings:p.alert_settings||{} };
      return o;
    }),
    doctors: store.doctors.map((d) => {
      if (d.id !== did) return { id:d.id, name:d.name, name_en:d.name_en||'', specialty:d.specialty, specialty_en:d.specialty_en||'', syndicate_id:d.syndicate_id, governorate:d.governorate, facility_name:d.facility_name, facility_type:d.facility_type, status:d.status, avatar:d.avatar||'', face_enrolled:!!(d.face&&d.face.consent) };
      let o = Object.assign({}, d);
      if (o.documents) o = Object.assign({}, o, { documents: Object.assign({}, o.documents, { degree_image: o.documents.degree_image ? 'محفوظة (للإدارة فقط)' : '', license_card_image: o.documents.license_card_image ? 'محفوظة (للإدارة فقط)' : '', national_id: (did && o.id === did) ? o.documents.national_id : '' }) });
      if (o.demo || o.id !== did) o.doctor_otp = '';
      if (o.face) { const { face, ...rest } = o; o = Object.assign(rest, { face_enrolled: !!(face && face.consent) }); }
      delete o.approval_nonce_hash; delete o.approval_exp; delete o.login_code_hash; delete o.login_code_salt; delete o.login_code_enc; delete o.draft_token_hash;
      return o;
    }),
    active_doctor: undefined,
    issued_prescriptions: (did && (store.doctors.find((d)=>d.id===did)||{}).status==='معتمد') ? store.issued_prescriptions : [],
    examination_logs: cleanLogs((store.examination_logs||[]).filter((l)=> (ownDocOtp && l.doctor_otp===ownDocOtp) || (pid && l.patient_name===((store.patients.find((p)=>p.id===pid)||{}).full_name)))),
    sms_logs: undefined,
    demo_mode: demoOn(),
    demo_enabled: undefined,
    scan_logs: undefined,
    developers: undefined,
    change_log: undefined,
    gemini_key: undefined,
    dev_tokens: undefined,
    admin_email_outbox: undefined,
    admin_panel: undefined,
    panel_tokens: undefined,
    face_registry: undefined,
  });
}

// ---------- Gemini (free AI Studio tier): prescription image -> medicines table ----------
const https = require('https');
function geminiAnalyze(imageB64, mime) {
  const models = (process.env.GEMINI_MODELS ? process.env.GEMINI_MODELS.split(',') : ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash']);
  const prompt = 'هذه صورة روشتة طبية. استخرج منها الأدوية فقط. أجب بصيغة JSON فقط بدون أي نص آخر: {"medicines":[{"name":"اسم الدواء","dosage":"الجرعة كما في الروشتة أو فارغ","purpose":"لإيه الدواء ده بيستخدم","conditions":"الأمراض أو الحالات اللي بيعالجها"}]}. لو الصورة مش واضحة أو مفيهاش أدوية رجّع {"medicines":[]}.';
  const body = (model) => JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: imageB64 } }] }], generationConfig: { response_mime_type: 'application/json', temperature: 0.1 } });
  const call = (model) => new Promise((resolve, reject) => {
    const req = https.request({ hostname: 'generativelanguage.googleapis.com', path: '/v1beta/models/' + model + ':generateContent', method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': store.gemini_key || process.env.GEMINI_API_KEY || '', 'Content-Length': Buffer.byteLength(body(model)) }, timeout: 25000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
    req.end(body(model));
  });
  return (async () => {
    let last = null;
    for (const m of models) {
      const r = await call(m);
      if (r.status === 404) { last = r; continue; }
      if (r.status === 429) { const e = new HttpErr(429, 'تم تجاوز حد الاستخدام المجاني حالياً. حاول بعد دقيقة.'); throw e; }
      if (r.status === 400 || r.status === 403) { throw new HttpErr(502, 'مفتاح Gemini مرفوض. راجع المفتاح في منطقة المطورين.'); }
      if (r.status !== 200) { throw new HttpErr(502, 'تعذر الاتصال بخدمة الذكاء الاصطناعي.'); }
      try {
        const j = JSON.parse(r.text);
        const txt = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || []).map((p) => p.text || '').join('');
        const parsed = JSON.parse(txt.replace(/```[a-z]*|```/g, '').trim());
        const meds = (Array.isArray(parsed.medicines) ? parsed.medicines : []).slice(0, 15).map((x) => ({ name: s(x.name), dosage: s(x.dosage), purpose: s(x.purpose), conditions: s(x.conditions) })).filter((x) => x.name);
        return { medicines: meds, model: m };
      } catch (e) { throw new HttpErr(502, 'تعذر فهم رد خدمة الذكاء الاصطناعي. حاول بصورة أوضح.'); }
    }
    throw new HttpErr(502, 'نموذج الذكاء الاصطناعي غير متاح حالياً.');
  })();
}


// AI-image check for doctor documents (certificate / syndicate card).
// Result only: this NEVER approves or rejects anyone -- it reports whether
// the image looks AI-generated or like a real photo/scan, with reasons, and
// the owner makes the final accept/reject decision himself.
async function aiImageCheck(dataUrl, label) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return { status: 'no_image', verdict: 'uncertain', verdict_ar: 'لا توجد صورة مرفقة للفحص', confidence: 0, reasons: [] };
  const key = store.gemini_key || process.env.GEMINI_API_KEY || '';
  if (!key) return heuristicImageCheck(dataUrl, label);
  const models = (process.env.GEMINI_MODELS ? process.env.GEMINI_MODELS.split(',') : ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash']);
  const prompt = 'افحص هذه الصورة وهي ' + label + ' مقدمة لتسجيل طبيب. حدد فقط: هل تبدو صورة عادية حقيقية (تصوير/مسح ضوئي لمستند حقيقي) أم صورة مولدة/معدلة بالذكاء الاصطناعي؟ ابحث عن علامات التوليد: نص مشوه أو حروف غير مفهومة، أختام/توقيعات غير منطقية، تشوهات في الحواف والظلال، ملمس ورق غير طبيعي، أرقام/تواريخ متناقضة. أجب JSON فقط: {"verdict":"real|ai|uncertain","confidence":0-100,"reasons":["سبب قصير بالعربي"]}. لا تقرر قبول أو رفض الشخص، فقط نتيجة فحص الصورة.';
  const body = JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/' + m[1], data: m[2] } }] }], generationConfig: { response_mime_type: 'application/json', temperature: 0.1 } });
  for (const model of models) {
    const r = await new Promise((resolve) => {
      const req = https.request({ hostname: 'generativelanguage.googleapis.com', path: '/v1beta/models/' + model + ':generateContent', method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, 'Content-Length': Buffer.byteLength(body) }, timeout: 25000 }, (res) => {
        const chunks = []; res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('timeout', () => { req.destroy(); resolve({ status: 0, text: 'timeout' }); });
      req.on('error', (e) => resolve({ status: 0, text: e.message }));
      req.end(body);
    });
    if (r.status === 404) continue;
    if (r.status !== 200) return { status: 'error', verdict: 'uncertain', verdict_ar: 'تعذر إجراء فحص الذكاء الاصطناعي الآن — راجع الصورة بنفسك وقرر', confidence: 0, reasons: ['خدمة الفحص ردت بحالة ' + r.status] };
    try {
      const j = JSON.parse(r.text);
      const txt = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || []).map((x) => x.text || '').join('');
      const parsed = JSON.parse(txt.replace(/```[a-z]*|```/g, '').trim());
      const verdict = ['real', 'ai', 'uncertain'].includes(parsed.verdict) ? parsed.verdict : 'uncertain';
      const conf = Math.max(0, Math.min(100, parseInt(parsed.confidence, 10) || 0));
      const verdictAr = verdict === 'ai' ? 'النتيجة: الصورة تبدو مولدة/معدلة بالذكاء الاصطناعي' : verdict === 'real' ? 'النتيجة: الصورة تبدو عادية (تصوير/مسح لمستند حقيقي)' : 'النتيجة: غير مؤكدة — الصورة محتاجة مراجعتك بنفسك';
      return { status: 'done', verdict, verdict_ar: verdictAr, confidence: conf, reasons: (Array.isArray(parsed.reasons) ? parsed.reasons : []).slice(0, 6).map((x) => s(x)).filter(Boolean), model, at: cairoNow().dt, note: 'دي نتيجة فحص بس، مش قرار. انت اللي تقرر القبول أو الرفض.' };
    } catch (e) { return { status: 'error', verdict: 'uncertain', verdict_ar: 'تعذر فهم نتيجة الفحص — راجع الصورة بنفسك وقرر', confidence: 0, reasons: [] }; }
  }
  return { status: 'error', verdict: 'uncertain', verdict_ar: 'نموذج الفحص غير متاح حالياً — راجع الصورة بنفسك وقرر', confidence: 0, reasons: [] };
}


// Heuristic fallback when no Gemini key: metadata/signatures only.
// Result only, never a decision; clearly weaker than Gemini vision check.
function heuristicImageCheck(dataUrl, label) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return { status:'no_image', verdict:'uncertain', verdict_ar:'لا توجد صورة مرفقة للفحص', confidence:0, reasons:[] };
  const buf = Buffer.from(m[2], 'base64');
  const head = buf.slice(0, 262144).toString('latin1').toLowerCase();
  const reasons = []; let aiScore = 0, realScore = 0;
  const aiMarks = ['midjourney','stable diffusion','stablediffusion','dall-e','dall·e','openai','imagen','gemini','firefly','comfyui','automatic1111','parameters','negative prompt','seed:','c2pa','content credentials','trainedalgorithmicmedia','synthid'];
  for (const k of aiMarks) if (head.includes(k)) { aiScore += 45; reasons.push('علامة توليد/ذكاء اصطناعي في بيانات الصورة: ' + k); }
  if (head.includes('exif')) { realScore += 25; reasons.push('فيها بيانات EXIF بتاعة كاميرا/موبايل'); }
  if (/iphone|apple|samsung|huawei|xiaomi|oppo|vivo|canon|nikon|sony/.test(head)) { realScore += 25; reasons.push('بيانات جهاز تصوير حقيقي في الصورة'); }
  if (m[1] === 'png' && !head.includes('exif')) { aiScore += 10; reasons.push('PNG من غير بيانات كاميرا (صور التوليد غالبًا كده، بس مش دليل لوحده)'); }
  if (buf.length < 20000) { aiScore += 10; reasons.push('حجم الصورة صغير جدًا بالنسبة لمستند مصور'); }
  if (!reasons.length) reasons.push('مفيش علامات واضحة في بيانات الصورة');
  let verdict = 'uncertain', conf = 35;
  if (aiScore >= 45) { verdict = 'ai'; conf = Math.min(90, 55 + aiScore / 2); }
  else if (realScore >= 25 && aiScore === 0) { verdict = 'real'; conf = 60; }
  const verdictAr = verdict === 'ai' ? 'النتيجة (فحص بيانات الصورة): الصورة غالبًا مولدة/معدلة بالذكاء الاصطناعي'
    : verdict === 'real' ? 'النتيجة (فحص بيانات الصورة): الصورة غالبًا عادية من كاميرا/موبايل'
    : 'النتيجة (فحص بيانات الصورة): غير مؤكدة — محتاجة مراجعتك، والفحص البصري الكامل محتاج مفتاح Gemini';
  return { status:'heuristic', verdict, verdict_ar: verdictAr, confidence: Math.round(conf), reasons: reasons.slice(0,6),
    note:'فحص بيانات الصورة بس من غير مفتاح Gemini — نتيجة استرشادية مش قرار. الفحص البصري الحقيقي (نص مشوه/أختام) محتاج مفتاح Gemini. انت اللي تقرر.', at: cairoNow().dt };
}

// Cross-match check (admin only): are name / syndicate id / face / certificate /
// syndicate card all consistent with each other? Result only -- it NEVER
// approves, rejects, or writes a rejection reason; the admin decides.
async function aiCrossCheck(d) {
  const imgs = [
    ['صورة الوجه', d.face && d.face.photos && d.face.photos[0]],
    ['شهادة التخرج', d.documents && d.documents.degree_image],
    ['كارنيه الأطباء', d.documents && d.documents.license_card_image],
  ].map(([label, u]) => { const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(u || ''); return m ? { label, mime: 'image/' + m[1], data: m[2] } : null; }).filter(Boolean);
  if (!imgs.length) return { status: 'no_image', verdict: 'uncertain', matched: null, verdict_ar: 'لا توجد صور مرفقة للفحص', confidence: 0, reasons: [] };
  const key = store.gemini_key || process.env.GEMINI_API_KEY || '';
  if (!key) { const per = imgs.map((x) => heuristicImageCheck('data:' + x.mime + ';base64,' + x.data, x.label));
    const anyAi = per.some((r) => r.verdict === 'ai');
    return { status:'heuristic', verdict: anyAi ? 'mismatch' : 'uncertain', matched: anyAi ? false : null,
      verdict_ar: anyAi ? 'النتيجة (فحص بيانات الصور): في صورة عليها علامات توليد بالذكاء الاصطناعي — راجعها وقرر بنفسك' : 'النتيجة (فحص بيانات الصور): مفيش علامات توليد واضحة، بس مطابقة الاسم/الصور بصريًا محتاجة مفتاح Gemini أو مراجعتك',
      confidence: anyAi ? 70 : 35, reasons: per.flatMap((r,i)=>r.reasons.map(x=>imgs[i].label+': '+x)).slice(0,8),
      note:'فحص بيانات الصور بس من غير مفتاح Gemini — نتيجة استرشادية مش قرار ومش سبب رفض.', at: cairoNow().dt }; }
  const submitted = 'الاسم: ' + s(d.name) + ' | التخصص: ' + s(d.specialty) + ' | رقم القيد النقابي: ' + s(d.syndicate_id) + ' | العنوان: ' + s(d.address) + ' | المحافظة: ' + s(d.governorate);
  const prompt = 'انت بتراجع طلب تسجيل طبيب لإدارة المنصة فقط. البيانات المدخلة: ' + submitted + '. الصور المرفقة بالترتيب: ' + imgs.map((x) => x.label).join('، ') + '. تأكد إن كل البيانات مطابقة لبعضها: الاسم ورقم القيد والتخصص في شهادة التخرج وكارنيه الأطباء زي المدخلة؟ صورة الوجه نفس الشخص اللي في الكارنيه؟ أي صورة مولدة/معدلة بالذكاء الاصطناعي؟ أجب JSON فقط: {"matched":true|false|null,"confidence":0-100,"reasons":["سبب قصير بالعربي"]}. matched=true لو البيانات تمام ومطابقة، false لو مش متطابقة، null لو غير مؤكد. لا تقرر قبول أو رفض الشخص ولا تكتب سبب رفض، فقط نتيجة المطابقة للإدارة.';
  const parts = [{ text: prompt }].concat(imgs.map((x) => ({ inline_data: { mime_type: x.mime, data: x.data } })));
  const body = JSON.stringify({ contents: [{ parts }], generationConfig: { response_mime_type: 'application/json', temperature: 0.1 } });
  const models = (process.env.GEMINI_MODELS ? process.env.GEMINI_MODELS.split(',') : ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash']);
  for (const model of models) {
    const r = await new Promise((resolve) => {
      const req = https.request({ hostname: 'generativelanguage.googleapis.com', path: '/v1beta/models/' + model + ':generateContent', method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, 'Content-Length': Buffer.byteLength(body) }, timeout: 30000 }, (res) => {
        const chunks = []; res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('timeout', () => { req.destroy(); resolve({ status: 0, text: 'timeout' }); });
      req.on('error', (e) => resolve({ status: 0, text: e.message }));
      req.end(body);
    });
    if (r.status === 404) continue;
    if (r.status !== 200) return { status: 'error', verdict: 'uncertain', matched: null, verdict_ar: 'تعذر إجراء فحص المطابقة الآن — راجع البيانات بنفسك وقرر', confidence: 0, reasons: ['خدمة الفحص ردت بحالة ' + r.status] };
    try {
      const j = JSON.parse(r.text);
      const txt = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || []).map((x) => x.text || '').join('');
      const parsed = JSON.parse(txt.replace(/```[a-z]*|```/g, '').trim());
      const matched = parsed.matched === true ? true : parsed.matched === false ? false : null;
      const conf = Math.max(0, Math.min(100, parseInt(parsed.confidence, 10) || 0));
      const verdictAr = matched === true ? 'النتيجة: البيانات تمام ومطابقة لبعضها' : matched === false ? 'النتيجة: البيانات مش متطابقة — راجع الأسباب وقرر بنفسك' : 'النتيجة: غير مؤكدة — البيانات محتاجة مراجعتك بنفسك';
      return { status: 'done', verdict: matched === true ? 'matched' : matched === false ? 'mismatch' : 'uncertain', matched, verdict_ar: verdictAr, confidence: conf, reasons: (Array.isArray(parsed.reasons) ? parsed.reasons : []).slice(0, 8).map((x) => s(x)).filter(Boolean), model, at: cairoNow().dt, note: 'دي نتيجة فحص للإدارة بس، مش قرار ومش سبب رفض. انت اللي تقرر وتكتب سبب الرفض لو رفضت.' };
    } catch (e) { return { status: 'error', verdict: 'uncertain', matched: null, verdict_ar: 'تعذر فهم نتيجة الفحص — راجع البيانات بنفسك وقرر', confidence: 0, reasons: [] }; }
  }
  return { status: 'error', verdict: 'uncertain', matched: null, verdict_ar: 'نموذج الفحص غير متاح حالياً — راجع البيانات بنفسك وقرر', confidence: 0, reasons: [] };
}

// Master code: one code (set in NHW_MASTER_CODE, never in the repo) that opens developers area, doctor, patient and quick-scan.
function isMaster(c) {
  const m = String(process.env.NHW_MASTER_CODE || ''), x = String(c || '');
  if (m.length < 6 || x.length !== m.length) return false;
  return crypto.timingSafeEqual(Buffer.from(m), Buffer.from(x));
}
function masterDoctor() { return store.doctors.find((d) => d.status === 'معتمد' && !d.demo && !(d.face && d.face.consent) && d.doctor_otp) || store.doctors.find((d) => d.status === 'معتمد' && d.doctor_otp) || null; }
function masterPatient() { return store.patients.find((p) => p.otp && p.otp.code) || null; }

// ---------- original backend link (face / team data) ----------
// The team's enrolled faces and records live on the original backend
// (a separate deployment), while this deployment holds the master code, security fixes and
// team codes. Pointing the browser straight at the original broke the master
// code (it is not set there), so the link is server-side instead: emergency
// scan actions are answered locally first (master code keeps working), and
// when there is no local match they are proxied to the original backend,
// which validates and matches against its enrolled faces. The original
// doctor credential is obtained server-side (public syndicate id -> login)
// and cached; it never reaches the browser. Disable with NHW_ORIGINAL_API_URL=off.
const ORIGINAL_API = process.env.NHW_ORIGINAL_API_URL || ''; // opt-in only; never proxy to another deployment by default
let origOtpCache = { otp: '', exp: 0 }, origOtpPromise = null;
function originalCall(action, payload, query) {
  if (!ORIGINAL_API || ORIGINAL_API === 'off') return Promise.resolve(null);
  return new Promise((resolve) => {
    let url;
    try { url = new URL('/php/api.php', ORIGINAL_API); } catch (e) { return resolve(null); }
    url.searchParams.set('action', action);
    for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, v);
    const body = JSON.stringify(payload || {});
    const req = https.request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, timeout: 3000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { try { resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); } catch (e) { resolve(null); } });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
    req.end(body);
  });
}
async function originalDoctorOtp() {
  if (origOtpCache.otp && Date.now() < origOtpCache.exp) return origOtpCache.otp;
  if (origOtpPromise) return origOtpPromise;
  origOtpPromise = (async () => {
    try {
      let syndicate = process.env.NHW_ORIGINAL_DOCTOR_SYNDICATE || '';
      if (!syndicate) {
        const v = await originalCall('verify_doctor', {}, { q: 'EG' });
        const first = v && v.json && Array.isArray(v.json.results) && v.json.results.find((d) => d.status === 'معتمد' && d.syndicate_id);
        syndicate = first ? first.syndicate_id : '';
      }
      if (!syndicate) return '';
      const r = await originalCall('doctor_login', { syndicate_id: syndicate });
      const otp = r && r.json && r.json.ok && r.json.doctor && r.json.doctor.doctor_otp ? String(r.json.doctor.doctor_otp) : '';
      if (otp) origOtpCache = { otp, exp: Date.now() + 50 * 60 * 1000 };
      return otp;
    } catch (e) { return ''; } finally { origOtpPromise = null; }
  })();
  return origOtpPromise;
}
async function originalScan(action, payload) {
  const otp = await originalDoctorOtp();
  if (!otp) return null;
  const r = await originalCall(action, Object.assign({}, payload, { doctor_otp: otp }));
  return r && r.json && r.json.ok ? Object.assign({}, r.json, { source: 'original-backend' }) : null;
}

function devAuth(i) {
  const t = s(i.token);
  const e = t && (store.dev_tokens || []).find((x) => x.token === t && (!x.ts || Date.now()-x.ts < 12*3600*1000));
  if (!e) fail(403, 'جلسة المطورين منتهية. سجّل الدخول من جديد.');
  return e.name || 'مطوّر';
}
function requirePatient(i,pid){
  const a=authFor(s(i.credential));
  if(!a||!a.patientId||(pid&&a.patientId!==s(pid))) fail(403,'سجّل الدخول كمريض أولاً، ولا يمكنك تعديل ملف مريض آخر.');
  currentAuth=a; return a;
}
function requireDoctor(i){
  const a=authFor(s(i.credential||i.doctor_otp));
  const d=a&&a.doctorId&&store.doctors.find(x=>x.id===a.doctorId);
  if(!d) fail(403,'سجّل الدخول كطبيب أولاً.');
  if(d.status!=='معتمد') fail(403,'حساب الطبيب غير معتمد بعد.');
  currentAuth=a; return d;
}
function devCodeOk(code) {
  for (const d of store.developers || []) {
    const h = crypto.scryptSync(code, d.salt, 32);
    const x = Buffer.from(d.hash, 'hex');
    if (x.length === h.length && crypto.timingSafeEqual(x, h)) return d.name;
  }
  return null;
}
function logChange(actor, action, target, detail) {
  store.change_log = store.change_log || [];
  store.change_log.unshift({ datetime: cairoNow().dt, actor, action, target: target || '', detail: detail || '' });
  store.change_log.length = Math.min(store.change_log.length, 1000);
}

// ---------- drug safety (port of php/drug_safety.php) ----------
const DRUG_MAP = {
  nsaid: ['كتافلام', 'فولتارين', 'بروفين', 'إيبوبروفين', 'ايبوبروفين', 'كيتولاك', 'ديكلوفيناك', 'نابروكسين', 'cataflam', 'voltaren', 'brufen', 'ibuprofen', 'ketolac', 'diclofenac', 'naproxen'],
  aspirin: ['أسبرين', 'اسبرين', 'أسبوسيد', 'اسبوسيد', 'جوسبرين', 'aspirin', 'aspocid', 'jusprin'],
  steroid: ['كورتيزون', 'ديكساميثازون', 'بريدنيزولون', 'بريدنيزون', 'سوليوبريد', 'cortisone', 'dexamethasone', 'prednisolone', 'prednisone'],
  decongestant: ['كونجستال', 'كومتريكس', '123', 'بنادول كولد', 'سودوإيفيدرين', 'congestal', 'comtrex', 'pseudoephedrine'],
  bp_med: ['كونكور', 'بيسوبرولول', 'إندرال', 'كابوتن', 'كوفرسيل', 'لازكس', 'ليسينوبريل', 'لوسارتان', 'concor', 'capoten', 'lasix', 'lisinopril', 'losartan'],
  ace_arb: ['كابوتن', 'كوفرسيل', 'ليسينوبريل', 'لوسارتان', 'فالسارتان', 'capoten', 'coversyl', 'lisinopril', 'losartan'],
  potassium_diuretic: ['سبيرونولاكتون', 'ألداكتون', 'الداكتون', 'spironolactone', 'aldactone'],
  diabetes_med: ['أنسولين', 'انسولين', 'لانتوس', 'نوفورابيد', 'جلوكوفاج', 'ميتفورمين', 'أماريل', 'insulin', 'lantus', 'glucophage', 'metformin'],
  anticoagulant: ['ماريفان', 'وارفارين', 'بلافيكس', 'زاريلتو', 'marevan', 'warfarin', 'plavix', 'xarelto'],
  macrolide: ['كلاريثرومايسين', 'كلاسيد', 'إريثرومايسين', 'clarithromycin', 'klacid', 'erythromycin'],
  statin: ['أتورفاستاتين', 'أتور', 'ليبيتور', 'سيمفاستاتين', 'زوكور', 'كريستور', 'atorvastatin', 'simvastatin', 'rosuvastatin'],
  nitrate: ['نيتروجليسرين', 'دينيترا', 'إيزوسوربيد', 'مونوماك', 'nitroglycerin', 'isosorbide'],
  pde5: ['سيلدينافيل', 'فياجرا', 'تادالافيل', 'سيالس', 'sildenafil', 'viagra', 'tadalafil', 'cialis'],
  opioid: ['ترامادول', 'كودايين', 'مورفين', 'tramadol', 'codeine', 'morphine'],
  benzo: ['ألبرازولام', 'زاناكس', 'ديازيبام', 'فاليوم', 'كلونازيبام', 'alprazolam', 'xanax', 'diazepam', 'valium'],
};
const PAIRS = [
  ['nsaid', 'aspirin', 'خطر حرق وقرحة ونزيف المعدة — البديل: باراسيتامول بعد استشارة الطبيب.'],
  ['nsaid', 'steroid', 'خطر شديد لقرحة ونزيف المعدة — البديل: باراسيتامول أو واقي معدة بإشراف طبي.'],
  ['nsaid', 'anticoagulant', 'خطر نزيف داخلي حاد مع دواء السيولة — يُمنع الجمع.'],
  ['nitrate', 'pde5', 'ممنوع تماماً: هبوط حاد ومميت في ضغط الدم بين النترات والسيلدينافيل.'],
  ['statin', 'macrolide', 'خطر تلف العضلات وإصابة الكلى بين الستاتين ومضادات الماكروليد.'],
  ['ace_arb', 'potassium_diuretic', 'خطر ارتفاع البوتاسيوم بالدم (Hyperkalemia) — يتطلب متابعة طبيب قلب.'],
  ['opioid', 'benzo', 'تحذير صندوق أسود: خطر بطء أو توقف التنفس عند دمج الأفيونات مع المهدئات.'],
];
function drugClasses(name) {
  const l = String(name || '').toLowerCase();
  return Object.keys(DRUG_MAP).filter((c) => DRUG_MAP[c].some((k) => l.includes(k)));
}
function checkDrugSafety(medName, patient) {
  const w = [];
  const classes = drugClasses(medName);
  const dis = (patient.chronic_diseases || []).join(' ').toLowerCase();
  if (dis.includes('ضغط') && classes.includes('decongestant')) w.push(`ممنوع لمرضى الضغط: (${medName}) يرفع ضغط الدم. البديل: بخاخ محلول ملحي أو دواء برد خالٍ من مزيلات الاحتقان.`);
  if (dis.includes('سكر') && classes.includes('steroid')) w.push(`تحذير سكري: الكورتيزون (${medName}) يرفع سكر الدم بشدة ويتطلب تعديل جرعة الأنسولين تحت إشراف الطبيب.`);
  for (const ex of patient.medications || []) {
    const oc = drugClasses(ex.name);
    for (const [a, b, msg] of PAIRS) {
      if ((classes.includes(a) && oc.includes(b)) || (classes.includes(b) && oc.includes(a))) w.push(`تداخل بين (${medName}) و(${ex.name}): ${msg}`);
    }
  }
  return w;
}


// ---------- face helpers ----------
const FACE_THRESHOLD = 0.5, FACE_MARGIN = 0.04;
function validDescriptor(d) {
  if (!Array.isArray(d) || d.length !== 128) return null;
  const o = d.map(Number);
  return o.every((x) => Number.isFinite(x) && Math.abs(x) < 10) ? o : null;
}
function dist(a, b) { let t = 0; for (let k = 0; k < 128; k++) { const x = a[k] - b[k]; t += x * x; } return Math.sqrt(t); }
function matchFace(patients, d) {
  const ranked = patients.filter((p) => p.face && p.face.consent && Array.isArray(p.face.descriptor)).map((p) => ({ p, dist: Math.min(dist(p.face.descriptor, d), ...((Array.isArray(p.face.extra) ? p.face.extra : []).map((x) => dist(x, d)))) })).sort((a, b) => a.dist - b.dist);
  if (!ranked.length) return { match: null, enrolled: 0 };
  if (ranked[0].dist > FACE_THRESHOLD) return { match: null, enrolled: ranked.length };
  if (ranked[1] && ranked[1].dist - ranked[0].dist < FACE_MARGIN) return { match: null }; // ambiguous
  return { match: ranked[0].p, distance: ranked[0].dist };
}
// ---------- unified face photo registry ----------
// One registry read by doctor face login + emergency face scan. Every
// enrollment (patient/doctor registration, enroll_face, dev add/copy/photo)
// upserts here immediately; existing patient/doctor faces are synced in on
// load. Old team faces that only exist on the original backend are still
// matched via originalScan fallback until migrated. Persisted with the
// store (durable when DATABASE_URL is set; in-memory/seed otherwise).
function registryUpsert(entry) {
  if (!entry || !entry.id || !validDescriptor(entry.descriptor)) return;
  store.face_registry = Array.isArray(store.face_registry) ? store.face_registry : [];
  const ex = store.face_registry.find((x) => x.kind === entry.kind && x.id === entry.id);
  const rec = { kind: entry.kind, id: entry.id, name: entry.name || '', descriptor: entry.descriptor, extra: (entry.extra || []).map(validDescriptor).filter(Boolean).slice(0, 3), photos: (entry.photos || []).map(validPhoto).filter(Boolean).slice(0, 4), consent: true, updated_at: cairoNow().dt, summary: entry.summary || null };
  if (ex) Object.assign(ex, rec); else store.face_registry.push(rec);
}
function syncFaceRegistry() {
  for (const p of store.patients || []) if (p.face && p.face.consent && p.face.descriptor) registryUpsert({ kind: 'patient', id: p.id, name: p.full_name, descriptor: p.face.descriptor, extra: p.face.extra, photos: p.face.photos, summary: emergencySummary(p) });
  for (const d of store.doctors || []) if (d.face && d.face.consent && d.face.descriptor) registryUpsert({ kind: 'doctor', id: d.id, name: d.name, descriptor: d.face.descriptor, extra: d.face.extra, photos: d.face.photos, summary: { id: d.id, full_name: d.name, photo: (d.face.photos || [])[0] || '', photos: (d.face.photos || []).slice(0, 4), age: d.age || '', governorate: d.governorate || '', blood_type: '', allergies: [], chronic_diseases: [] } });
}
function matchRegistry(d) {
  syncFaceRegistry();
  const ranked = (store.face_registry || []).map((r) => ({ r, dist: Math.min(dist(r.descriptor, d), ...((r.extra || []).map((x) => dist(x, d)))) })).sort((a, b) => a.dist - b.dist);
  if (!ranked.length) return { match: null, enrolled: 0 };
  if (ranked[0].dist > FACE_THRESHOLD) return { match: null, enrolled: ranked.length };
  if (ranked[1] && ranked[1].dist - ranked[0].dist < FACE_MARGIN && ranked[1].r.id !== ranked[0].r.id) return { match: null, enrolled: ranked.length, ambiguous: true };
  return { match: ranked[0].r, distance: ranked[0].dist, enrolled: ranked.length };
}
function registrySummary(r) {
  if (r.kind === 'patient') { const p = findPatient(r.id); if (p) return emergencySummary(p); }
  return r.summary || { id: r.id, full_name: r.name, photo: (r.photos || [])[0] || '', photos: r.photos || [], age: '', governorate: '', blood_type: '', allergies: [], chronic_diseases: [] };
}
function validPhoto(v) {
  // small resized JPEG (data URL), stored only for people who gave consent
  return (typeof v === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(v) && v.length <= 120000 && magicOk(v)) ? v : '';
}
// Magic-bytes check: declared type must match real file signature.
// SVG/HTML/polyglots are rejected outright (XSS / fake-document risk).
function magicOk(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return false;
  let b; try { b = Buffer.from(m[2].slice(0, 64), 'base64'); } catch (e) { return false; }
  if (m[1] === 'jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (m[1] === 'png') return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  return b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP';
}
function validDocImage(v) {
  return (typeof v === 'string' && v.length <= 2500000 && magicOk(v)) ? v : '';
}
function emergencySummary(p) {
  // EMERGENCY data only (not the full record): identity, photo, blood, allergies, chronic diseases, emergency contact, address.
  const bc = p.blood_card || {};
  return {
    id: p.id, photo: ((p.face && p.face.consent && p.face.photos && p.face.photos[0]) || ''), photos: ((p.face && p.face.consent && Array.isArray(p.face.photos)) ? p.face.photos.slice(0, 4) : []), full_name: p.full_name, age: p.age || '',
    blood_type: p.blood_type, phone: p.phone, governorate: p.governorate, address: p.address || '',
    blood_card: p.blood_card ? { card_no: bc.card_no, donor: !!bc.donor, last_donation: bc.last_donation || '', rh: bc.rh || p.blood_type } : null,
    emergency_contact: { name: bc.emergency_contact || '', phone: bc.emergency_phone || '' },
    allergies: p.allergies || [], chronic_diseases: p.chronic_diseases || [],
  };
}
function normName(v) {
  return String(v == null ? '' : v).toLowerCase().normalize('NFKD')
    .replace(/[\u064B-\u065F\u0670\u0640\u0300-\u036F]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function sms(patientId, phone, type, message) {
  const e = { id: 'SMS-' + rnd(1000, 9999), datetime: cairoNow().dt, patient_id: patientId, phone: phone || '01000000000', channel: 'SMS (يدعم الهواتف القديمة والذكية)', type, message, delivery_status: 'تم الإرسال (بوابة محلية جاهزة للربط)' };
  store.sms_logs.unshift(e);
  return e;
}

const splitList = (v) => s(v).replace(/,/g, '،').split('،').map((x) => x.trim()).filter(Boolean);
class HttpErr extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra || null; } }
const fail = (status, message, extra) => { throw new HttpErr(status, message, extra); };
const findPatient = (id) => store.patients.find((p) => p.id === id);


// ---------- admin email approval (doctor registration / appeal) ----------
// Flow: register_doctor / doctor_appeal -> email to NHW_ADMIN_EMAIL (default the
// owner's Gmail) containing the doctor's data + Accept/Reject buttons. Buttons
// open a signed page on this platform; the decision is a POST there (so mail
// scanners prefetching links cannot approve anyone). The decision/reply is
// stored on the doctor record and shown back on the platform (doctor_status
// polling in extras.js) -- not by email to the doctor. A rejected doctor can
// appeal from the platform; the appeal sends a fresh email with buttons.
// Sending needs one provider configured in env (never in chat/repo):
//   Gmail SMTP: NHW_SMTP_USER + NHW_SMTP_PASS (Google App Password), or
//   Resend: RESEND_API_KEY (+ NHW_EMAIL_FROM), SendGrid: SENDGRID_API_KEY,
//   Brevo: BREVO_API_KEY. Without one, mail is queued in admin_email_outbox
//   (status not_configured) so nothing is lost, and dev area can resend.
const ADMIN_EMAIL = () => s(process.env.NHW_ADMIN_EMAIL); // set NHW_ADMIN_EMAIL in env; no personal address in code
const ADMIN_EMAILS = () => { const list = ((store.admin_panel && store.admin_panel.emails) || []).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)); return [...new Set([ADMIN_EMAIL(), ...list])]; };
const SITE_URL = () => s(process.env.NHW_SITE_URL, 'http://localhost:8080').replace(/\/$/, '');
const escHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function approvalSecret() { const v=s(process.env.NHW_APPROVAL_SECRET)||s(process.env.NHW_MASTER_CODE); if(!v) fail(503,'NHW_APPROVAL_SECRET غير مضبوط على الخادم.'); return v; }
function makeApprovalToken(d, kind) {
  const nonce = crypto.randomBytes(16).toString('hex');
  d.approval_nonce_hash = crypto.createHash('sha256').update(nonce).digest('hex');
  d.approval_exp = Date.now() + 7 * 24 * 3600 * 1000;
  const payload = Buffer.from(JSON.stringify({ id: d.id, kind, nonce, exp: d.approval_exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', approvalSecret()).update(payload).digest('base64url');
  return payload + '.' + sig;
}
function verifyApprovalToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const want = crypto.createHmac('sha256', approvalSecret()).update(payload).digest('base64url');
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  let j; try { j = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!j || !j.id || Date.now() > j.exp) return null;
  const d = store.doctors.find((x) => x.id === j.id && !x.demo);
  if (!d || !d.approval_nonce_hash) return null;
  const h = crypto.createHash('sha256').update(String(j.nonce || '')).digest('hex');
  if (h !== d.approval_nonce_hash) return null;
  return { doctor: d, kind: j.kind || 'registration' };
}

function decidedDoctorForToken(token){
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const want = crypto.createHmac('sha256', approvalSecret()).update(payload).digest('base64url');
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  let j; try { j = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch(e){ return null; }
  const d = j && store.doctors.find((x)=>x.id===j.id && !x.demo);
  return d || null; // signed link = permanent admin reference to the request
}
function doctorSummaryLines(d) {
  return [
    ['الاسم', d.name], ['التخصص', d.specialty], ['رقم القيد النقابي', d.syndicate_id],
    ['الهاتف', d.phone], ['العمر', d.age], ['العنوان', d.address],
    ['المحافظة', d.governorate], ['جهة العمل', d.facility_name], ['الحالة', d.status],
    ['أُرسل', d.submitted_at || ''], ['بصمة وجه', d.face && d.face.consent && d.face.descriptor ? 'مسجلة' : 'غير مسجلة'],
    ['صور الكارنيه/الشهادة', (d.documents && (d.documents.license_card_image || d.documents.degree_image)) ? 'مرفقة وتظهر في صفحة القبول/الرفض' : 'غير مرفقة'],
  ].filter(([, v]) => s(v));
}

// Pick best doctor face photo for email card via Gemini; fallback first candidate.
async function pickDoctorPhoto(d){
  const cands=[];
  const add=(u,label)=>{const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(u||''); if(m) cands.push({url:u,label,mime:'image/'+m[1],data:m[2]});};
  ((d.face&&d.face.photos)||[]).slice(0,3).forEach((u,i)=>add(u,'صورة وجه '+(i+1)));
  add(d.documents&&d.documents.license_card_image,'كارنيه الأطباء');
  add(d.documents&&d.documents.degree_image,'شهادة التخرج');
  if(!cands.length) return '';
  if(cands.length===1) return cands[0].url;
  const key=store.gemini_key||process.env.GEMINI_API_KEY||'';
  if(!key) return cands[0].url;
  const prompt='دي صور مرفقة بطلب تسجيل طبيب بالترتيب: '+cands.map((c,i)=>i+': '+c.label).join('، ')+'. اختار رقم الصورة اللي وش الطبيب باين فيها أوضح وأكبر وأنسب لخانة صورة شخصية في بطاقة. لو مفيش وش واضح في أي صورة رجع -1. أجب JSON فقط: {"index":0}';
  const body=JSON.stringify({contents:[{parts:[{text:prompt}].concat(cands.map(c=>({inline_data:{mime_type:c.mime,data:c.data}})))}],generationConfig:{response_mime_type:'application/json',temperature:0.1}});
  const models=process.env.GEMINI_MODELS?process.env.GEMINI_MODELS.split(','):['gemini-2.5-flash','gemini-3.5-flash-lite'];
  for(const model of models){
    const r=await new Promise((resolve)=>{const req=https.request({hostname:'generativelanguage.googleapis.com',path:'/v1beta/models/'+model+':generateContent',method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key,'Content-Length':Buffer.byteLength(body)},timeout:12000},(res)=>{const ch=[];res.on('data',c=>ch.push(c));res.on('end',()=>resolve({status:res.statusCode,text:Buffer.concat(ch).toString('utf8')}));});req.on('timeout',()=>{req.destroy();resolve({status:0});});req.on('error',()=>resolve({status:0}));req.end(body);});
    if(r.status===404) continue;
    if(r.status!==200) break;
    try{const j=JSON.parse(r.text);const txt=(j.candidates&&j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts||[]).map(x=>x.text||'').join('');const idx=parseInt(JSON.parse(txt.replace(/```[a-z]*|```/g,'').trim()).index,10);if(idx>=0&&idx<cands.length)return cands[idx].url;return cands[0].url;}catch(e){break;}
  }
  return cands[0].url;
}
function mailAttachments(d, photo) {
  const out = [];
  const add = (dataUrl, name, cid) => { const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || ''); if (m) out.push({ filename: name + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]), contentType: 'image/' + m[1], content: m[2], cid: cid || '' }); };
  add(photo || (d.face && d.face.photos && d.face.photos[0]) || (d.documents && d.documents.license_card_image) || (d.documents && d.documents.degree_image), 'doctor-face', 'doctor-face');
  add(d.documents && d.documents.degree_image, 'graduation-certificate');
  add(d.documents && d.documents.license_card_image, 'syndicate-card');
  return out;
}
function approvalEmail(d, kind, photo) {
  // Email shape 5 (identity card), chosen by the owner 2026-12-25:
  // greeting -> doctor identity card (photo placeholder + main data) ->
  // certificate / syndicate-card buttons -> AI-check line -> accept/reject.
  const token = makeApprovalToken(d, kind);
  const url = SITE_URL() + '/approve?token=' + encodeURIComponent(token);
  const isAppeal = kind === 'appeal';
  const subject = (isAppeal ? 'استئناف طبيب مرفوض — ' : 'طلب تسجيل طبيب جديد — ') + d.name + ' | NHW';
  const cardRows = [
    ['اسم الطبيب', d.name], ['التخصص', d.specialty], ['رقم القيد', d.syndicate_id],
    ['الهاتف', d.phone], ['العنوان', d.address], ['المحافظة', d.governorate], ['جهة العمل', d.facility_name],
  ].filter(([, v]) => s(v)).map(([k, v]) =>
    `<tr><td style="padding:7px 4px;color:#0b5e6b;font-weight:800;white-space:nowrap;vertical-align:top">${escHtml(k)}</td><td style="padding:7px 12px;color:#102a3a;vertical-align:top">${escHtml(v)}</td></tr>`).join('');
  const extra = [
    ['العمر', d.age],
    ['الحالة', d.status], ['أُرسل', d.submitted_at || ''],
    ['بصمة وجه', d.face && d.face.consent && d.face.descriptor ? 'مسجلة' : 'غير مسجلة'],
    ['صور الكارنيه/الشهادة', (d.documents && (d.documents.license_card_image || d.documents.degree_image)) ? 'مرفقة وتظهر في صفحة القبول/الرفض' : 'غير مرفقة'],
  ].filter(([, v]) => s(v)).map(([k, v]) =>
    `<tr><td style="padding:4px;color:#5b7a85;font-size:13px;white-space:nowrap;vertical-align:top">${escHtml(k)}</td><td style="padding:4px 12px;color:#334155;font-size:13px;vertical-align:top">${escHtml(v)}</td></tr>`).join('');
  const appeal = isAppeal && d.appeal ? `<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:14px;padding:14px 16px;margin:16px 0;line-height:1.9"><b>رسالة الاستئناف من الطبيب:</b><br>${escHtml(d.appeal.message)}<br><small style="color:#9a3412">${escHtml(d.appeal.at || '')}</small></div>` : '';
  const html = `<div dir="rtl" style="background:#eef6f4;padding:24px 12px;font-family:Arial,Tahoma,sans-serif;color:#102a3a">
  <div style="max-width:640px;margin:auto">
    <div style="text-align:center;margin:0 0 10px"><img src="/assets/email-avatar.png" alt="NHW" width="84" height="84" style="border-radius:50%;display:inline-block"></div><div style="font-size:28px;font-weight:800;margin:0 4px 6px">أهلاً بك،</div>
    <p style="font-size:17px;color:#374b55;margin:0 4px 18px;line-height:1.8">${isAppeal ? 'في طبيب بعت استئناف على الرفض، ودي بطاقته:' : 'في طبيب عايز يدخل المنصة، ودي بطاقته:'}</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:separate;background:#ffffff;border:2px solid #b4dcd6;border-radius:22px;overflow:hidden">
      <tr><td colspan="2" style="background:#0b5e6b;color:#ffffff;font-size:20px;font-weight:800;padding:16px 20px">🤍 بطاقة طبيب المحفظة الصحية</td></tr>
      <tr>
        <td style="padding:18px 20px;vertical-align:top">
          <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%">${cardRows}</table>
          ${extra ? `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin-top:10px;border-top:1px solid #dcefea;padding-top:8px">${extra}</table>` : ''}
        </td>
        <td style="padding:18px 0 18px 20px;vertical-align:top;width:150px">
          ${photo || (d.face && d.face.photos && d.face.photos[0]) || (d.documents && (d.documents.license_card_image || d.documents.degree_image))
            ? '<img src="cid:doctor-face" alt="صورة الطبيب" width="150" style="width:150px;height:180px;object-fit:cover;border:2px solid #0d9488;border-radius:16px;display:block">'
            : '<div style="background:#dcefea;border:2px solid #0d9488;border-radius:16px;text-align:center;padding:26px 6px 14px"><div style="font-size:64px;line-height:1;color:#7db4b7">👤</div><div style="color:#0b5e6b;font-weight:800;margin-top:12px">لا توجد صورة</div></div>'}
          <div style="color:#0b5e6b;font-weight:800;text-align:center;margin-top:8px">صورة الطبيب</div>
        </td>
      </tr>
    </table>${appeal}
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:14px -8px 4px">
      <tr>
        <td style="width:50%"><a href="${url}#degree" style="display:block;text-align:center;background:#f0f9f7;border:2px solid #0d9488;color:#0b5e6b;text-decoration:none;font-weight:800;font-size:16px;padding:15px 8px;border-radius:14px">🎓 عرض شهادة التخرج</a></td>
        <td style="width:50%"><a href="${url}#license" style="display:block;text-align:center;background:#f0f9f7;border:2px solid #0d9488;color:#0b5e6b;text-decoration:none;font-weight:800;font-size:16px;padding:15px 8px;border-radius:14px">🪪 عرض كارنيه الأطباء</a></td>
      </tr>
    </table>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:separate;margin:12px 0 4px"><tr><td><a href="${url}#check" style="display:block;text-align:center;background:#7c3aed;color:#ffffff;text-decoration:none;font-weight:800;font-size:18px;padding:16px 8px;border-radius:14px">🔍 فحص البيانات بالذكاء الاصطناعي</a></td></tr></table>
    <div style="background:#fffbeb;border:2px solid #f5c542;color:#92400e;font-weight:800;border-radius:14px;padding:14px 16px;margin:12px 0;line-height:1.8">صور الطلب مرفقة مع الرسالة دي (صورة الوش وشهادة التخرج وكارنيه الأطباء).<br><small style="font-weight:400;color:#b45309">زر «فحص البيانات بالذكاء الاصطناعي» يفتح صفحة القرار ويتأكد إن كل البيانات مطابقة لبعضها (الاسم ورقم القيد والصور والشهادة والكارنيه والوش) ويقولك: البيانات تمام/مطابقة أو مش متطابقة مع الأسباب — نتيجة للإدارة بس، من غير قرار تلقائي. الفحص اختياري: تقدر توافق أو ترفض من غير ما تفحص، وسبب الرفض تكتبه انت.</small></div>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:6px -8px 0">
      <tr>
        <td style="width:50%"><a href="${url}&do=approve" style="display:block;text-align:center;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:800;font-size:19px;padding:17px 8px;border-radius:14px">✓ قبول الطبيب</a></td>
        <td style="width:50%"><a href="${url}#reject" style="display:block;text-align:center;background:#dc2626;color:#ffffff;text-decoration:none;font-weight:800;font-size:19px;padding:17px 8px;border-radius:14px">✕ رفض الطلب</a></td>
      </tr>
    </table>
    <p style="color:#5f737a;font-size:14px;text-align:center;line-height:1.9;margin:18px 8px 0">القبول أو الرفض هيظهر للطبيب على المنصة فورًا.<br>زرار القبول بينفذ القبول فورًا أول ما تدوسه. زرار الرفض بيفتح صفحة كتابة سبب الرفض بس. الرابط صالح 7 أيام ولمرة واحدة، وبيفضل مرجع دائم لمراجعة البيانات والصور بعد القرار.</p>
  </div></div>`;
  const text = subject + '\nأهلاً بك،\n' + (isAppeal ? 'في طبيب بعت استئناف على الرفض، ودي بطاقته:' : 'في طبيب عايز يدخل المنصة، ودي بطاقته:') + '\n' +
    doctorSummaryLines(d).map(([k, v]) => k + ': ' + v).join('\n') +
    (isAppeal && d.appeal ? '\nرسالة الاستئناف: ' + d.appeal.message : '') +
    '\n\nعرض شهادة التخرج: ' + url + '#degree\nعرض كارنيه الأطباء: ' + url + '#license' +
    '\nصور الطلب مرفقة مع الرسالة (الوش والشهادة والكارنيه).\nفحص البيانات بالذكاء الاصطناعي (اختياري): ' + url + '#check\nتقدر توافق أو ترفض من غير ما تفحص، والقرار ليك انت.' +
    '\n\nللقبول فورًا: ' + url + '&do=approve\nللرفض وكتابة السبب: ' + url + '#reject' + '\nالقبول أو الرفض هيظهر للطبيب على المنصة فورًا.';
  return { to: ADMIN_EMAILS(), subject, html, text, url, attachments: mailAttachments(d, photo) };
}
const httpsAgent = new (require('https').Agent)({ keepAlive: true, maxSockets: 4 });
function httpsJson(hostname, pathName, headers, bodyObj) {
  return new Promise((resolve) => {
    const body = JSON.stringify(bodyObj);
    const req = https.request({ hostname, path: pathName, method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, headers), timeout: 10000, agent: httpsAgent }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8').slice(0, 500) }));
    });
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, text: 'timeout' }); });
    req.on('error', (e) => resolve({ status: 0, text: e.message }));
    req.end(body);
  });
}
function smtpSend(mail) {
  // Minimal Gmail/SSL SMTP (port 465) with App Password; zero dependencies.
  const tls = require('tls');
  const user = s(process.env.NHW_SMTP_USER), pass = s(process.env.NHW_SMTP_PASS);
  const host = s(process.env.NHW_SMTP_HOST, 'smtp.gmail.com') || 'smtp.gmail.com';
  const port = parseInt(process.env.NHW_SMTP_PORT || '465', 10);
  const from = s(process.env.NHW_EMAIL_FROM, user) || user;
  const b64 = (x) => String(x).replace(/(.{76})/g, '$1\r\n');
  const boundary = 'nhw-' + Date.now().toString(36);
  const parts = ['--' + boundary, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(Buffer.from(mail.html).toString('base64'))];
  for (const a of (mail.attachments || [])) parts.push('--' + boundary, 'Content-Type: ' + a.contentType + '; name="' + a.filename + '"', a.cid ? 'Content-Disposition: inline; filename="' + a.filename + '"' : 'Content-Disposition: attachment; filename="' + a.filename + '"', ...(a.cid ? ['Content-ID: <' + a.cid + '>'] : []), 'Content-Transfer-Encoding: base64', '', b64(a.content));
  parts.push('--' + boundary + '--', '');
  const mime = ['From: NHW Health Wallet <' + from + '>', 'To: ' + (Array.isArray(mail.to) ? mail.to.join(', ') : mail.to),
    'Subject: =?UTF-8?B?' + Buffer.from(mail.subject).toString('base64') + '?=',
    'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="' + boundary + '"', '', parts.join('\r\n')].join('\r\n');
  const steps = [
    ['EHLO nhw-health-wallet', 250], ['AUTH LOGIN', 334],
    [Buffer.from(user).toString('base64'), 334], [Buffer.from(pass).toString('base64'), 235],
    ['MAIL FROM:<' + from + '>', 250], ...(Array.isArray(mail.to) ? mail.to : [mail.to]).map((x) => ['RCPT TO:<' + x + '>', 250]), ['DATA', 354],
    [mime + '\r\n.', 250], ['QUIT', 221],
  ];
  return new Promise((resolve) => {
    const sock = tls.connect(port, host, { servername: host }, () => {});
    let buf = '', i = -1, done = false;
    const finish = (ok, info) => { if (!done) { done = true; try { sock.destroy(); } catch (e) {} resolve({ ok, info }); } };
    sock.setTimeout(20000, () => finish(false, 'smtp timeout'));
    sock.on('error', (e) => finish(false, 'smtp ' + e.message));
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split('\r\n'); buf = lines.pop();
      for (const line of lines) {
        if (!/^\d{3} /.test(line)) continue; // final line of a reply
        const code = parseInt(line.slice(0, 3), 10);
        if (i >= 0 && code !== steps[i][1]) return finish(false, 'smtp ' + line.slice(0, 120));
        i++;
        if (i >= steps.length) return finish(true, 'smtp accepted');
        sock.write(steps[i][0] + '\r\n');
      }
    });
  });
}
async function sendAdminEmail(d, kind, opts) {
  const __t0 = Date.now();
  const mail = approvalEmail(d, kind, (d.face && d.face.photos && d.face.photos[0]) || (d.documents && d.documents.license_card_image) || ''); // first face photo at once; Gemini pick delayed the email
  store.admin_email_outbox = store.admin_email_outbox || [];
  const entry = { id: 'MAIL-' + rnd(100000, 999999), doctor_id: d.id, kind, to: mail.to, subject: mail.subject, at: cairoNow().dt, status: 'queued', info: '', approval_url: mail.url }; // approval_url only exposed via dev_email_outbox (devAuth), never in pub()
  store.admin_email_outbox.unshift(entry); store.admin_email_outbox.length = Math.min(store.admin_email_outbox.length, 200);
  const from = s(process.env.NHW_EMAIL_FROM, 'NHW Health Wallet <onboarding@resend.dev>');
  let r = null;
  try {
    if (process.env.NHW_SMTP_USER && process.env.NHW_SMTP_PASS) { const x = await smtpSend(mail); r = { ok: x.ok, info: x.info, provider: 'gmail-smtp' }; }
    else if (process.env.RESEND_API_KEY) { const x = await httpsJson('api.resend.com', '/emails', { Authorization: 'Bearer ' + process.env.RESEND_API_KEY }, { from, to: Array.isArray(mail.to) ? mail.to : [mail.to], subject: mail.subject, html: mail.html, text: mail.text, attachments: (mail.attachments || []).map((a) => ({ filename: a.filename, content: a.content, ...(a.cid ? { content_id: a.cid } : {}) })) }); r = { ok: x.status >= 200 && x.status < 300, info: 'resend ' + x.status, provider: 'resend' }; }
    else if (process.env.SENDGRID_API_KEY) { const x = await httpsJson('api.sendgrid.com', '/v3/mail/send', { Authorization: 'Bearer ' + process.env.SENDGRID_API_KEY }, { personalizations: [{ to: (Array.isArray(mail.to) ? mail.to : [mail.to]).map((email) => ({ email })) }], from: { email: (from.match(/<([^>]+)>/) || [])[1] || from }, subject: mail.subject, content: [{ type: 'text/html', value: mail.html }], attachments: (mail.attachments || []).map((a) => ({ content: a.content, filename: a.filename, type: a.contentType, disposition: a.cid ? 'inline' : 'attachment', ...(a.cid ? { content_id: a.cid } : {}) })) }); r = { ok: x.status >= 200 && x.status < 300, info: 'sendgrid ' + x.status, provider: 'sendgrid' }; }
    else if (process.env.BREVO_API_KEY) { const x = await httpsJson('api.brevo.com', '/v3/smtp/email', { 'api-key': process.env.BREVO_API_KEY }, { sender: { email: (from.match(/<([^>]+)>/) || [])[1] || (Array.isArray(mail.to) ? mail.to[0] : mail.to), name: 'NHW Health Wallet' }, to: (Array.isArray(mail.to) ? mail.to : [mail.to]).map((email) => ({ email })), subject: mail.subject, htmlContent: mail.html, textContent: mail.text, attachment: (mail.attachments || []).map((a) => ({ name: a.filename, content: a.content })) }); r = { ok: x.status >= 200 && x.status < 300, info: 'brevo ' + x.status, provider: 'brevo' }; }
  } catch (e) { r = { ok: false, info: e.message, provider: 'error' }; }
  if (!r) { entry.status = 'not_configured'; entry.info = 'No email provider env set (NHW_SMTP_USER/PASS, RESEND_API_KEY, SENDGRID_API_KEY or BREVO_API_KEY)'; }
  else { entry.status = r.ok ? 'sent' : 'failed'; entry.info = r.provider + ': ' + r.info; }
  d.admin_email_status = entry.status; d.admin_email_at = entry.at; entry.ms = Date.now() - __t0;
  if (!(opts && opts.deferSave)) saveStore();
  return entry;
}

// Random per-request doctor login code: generated once per approved request,
// stored only as a scrypt hash for login + AES-GCM ciphertext so the owner
// device (draft token) can reveal it again. Never a fixed/shared list.
function loginCodeKey(d){ const secret=process.env.NHW_APPROVAL_SECRET||process.env.NHW_API_KEY||process.env.NHW_MASTER_CODE||''; return crypto.createHash('sha256').update('nhw-login-code:'+secret+':'+(d.draft_token_hash||d.id)).digest(); }
function ensureLoginCode(d){
  if(d.login_code_hash && d.login_code_enc) return true;
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let raw='';
  for(let i=0;i<8;i++) raw+=alphabet[crypto.randomInt(alphabet.length)];
  const code='NHW-'+raw.slice(0,4)+'-'+raw.slice(4);
  d.login_code_salt=crypto.randomBytes(16).toString('hex');
  d.login_code_hash=crypto.scryptSync(code,d.login_code_salt,32).toString('hex');
  const iv=crypto.randomBytes(12); const cipher=crypto.createCipheriv('aes-256-gcm',loginCodeKey(d),iv);
  const enc=Buffer.concat([cipher.update(code,'utf8'),cipher.final()]);
  d.login_code_enc=iv.toString('hex')+':'+cipher.getAuthTag().toString('hex')+':'+enc.toString('hex');
  d.login_code_at=cairoNow().dt; return true;
}
function revealLoginCode(d){
  if(!ensureLoginCode(d)) return '';
  try{ const [iv,tag,enc]=String(d.login_code_enc).split(':').map(x=>Buffer.from(x,'hex'));
    const dec=crypto.createDecipheriv('aes-256-gcm',loginCodeKey(d),iv); dec.setAuthTag(tag);
    return Buffer.concat([dec.update(enc),dec.final()]).toString('utf8'); }catch(e){ return ''; }
}
function loginCodeMatches(d,code){
  if(!d.login_code_hash||!d.login_code_salt||!code) return false;
  try{ const h=crypto.scryptSync(String(code).trim().toUpperCase(),d.login_code_salt,32);
    return crypto.timingSafeEqual(h,Buffer.from(d.login_code_hash,'hex')); }catch(e){ return false; }
}
function decideDoctor(d, decision, reason, by) {
  // Rejection reason must be typed by the admin -- the system never invents one.
  if (decision === 'reject' && s(reason).length < 3) fail(422, 'اكتب سبب الرفض بنفسك (3 أحرف على الأقل).');
  if (decision === 'approve') { d.status = 'معتمد'; ensureLoginCode(d); d.rejection_reason = ''; d.admin_reply = s(reason).slice(0, 500); }
  else { d.status = 'مرفوض'; d.rejection_reason = s(reason).slice(0, 500); d.admin_reply = d.rejection_reason; }
  d.reviewed_by = by; d.reviewed_at = cairoNow().dt;
  d.approval_nonce_hash = ''; d.approval_exp = 0; // single-use link
  if (d.appeal && d.appeal.status === 'قيد المراجعة') d.appeal.status = decision === 'approve' ? 'مقبول' : 'مرفوض';
  logChange(by, decision === 'approve' ? 'اعتماد طبيب (إيميل الإدارة)' : 'رفض طبيب (إيميل الإدارة)', d.id, d.name);
  saveStore();
}


function panelCfg(){ store.admin_panel=store.admin_panel||{}; const c=store.admin_panel;
  if(!Array.isArray(c.accounts)||!c.accounts.length){ const salt=crypto.randomBytes(16).toString('hex'); c.accounts=[{email:ADMIN_EMAIL().toLowerCase(),pass_hash:crypto.scryptSync(crypto.randomBytes(32).toString('hex'),salt,32).toString('hex'),pass_salt:salt,name:'',first_done:false,devices:[]}]; } // random unusable password; first entry via forgot-password email
  if(!c.max_devices) c.max_devices=3; return c; }
function panelSession(i){ const h=crypto.createHash('sha256').update(s(i.token)).digest('hex');
  for(const a of panelCfg().accounts){ const dev=(a.devices||[]).find(x=>x.token_hash===h && Date.now()-x.ts<30*24*3600*1000);
    if(dev){ if(dev.manager===undefined){dev.manager=(a.devices[0]&&a.devices[0].id===dev.id); dev.perms=dev.perms||{decide:true,ai:true,settings:!!dev.manager};} return {account:a,device:dev}; } }
  fail(403,'جلسة اللوحة منتهية. سجّل الدخول من جديد.'); }
async function sendSimpleEmail(to,subject,html,text){
  const from=s(process.env.NHW_EMAIL_FROM,'NHW Health Wallet <onboarding@resend.dev>');
  if(process.env.RESEND_API_KEY){ const x=await httpsJson('api.resend.com','/emails',{Authorization:'Bearer '+process.env.RESEND_API_KEY},{from,to:[to],subject,html,text}); return x.status>=200&&x.status<300; }
  if(process.env.NHW_SMTP_USER&&process.env.NHW_SMTP_PASS){ const x=await smtpSend({to,subject,html,text,attachments:[]}); return x.ok; }
  return false; }
function panelAuth(i) { return panelSession(i); }
function panelAuthOld(i) {
  const h = crypto.createHash('sha256').update(s(i.token)).digest('hex');
  const e = s(i.token) && (store.panel_tokens || []).find((x) => x.hash === h && Date.now() - x.ts < 12 * 3600 * 1000);
  if (!e) fail(403, 'جلسة اللوحة منتهية. سجّل الدخول من جديد.');
}
// ---------- actions ----------
const actions = {
  state(i, q) {
    const auth = authFor(s((q && q.get('credential')) || i.credential));
    if (!auth) return { ok: true, data: { patients: [], doctors: [], examination_logs: [], issued_prescriptions: [], facilities: store.facilities || [], demo_mode: demoOn() } };
    currentAuth = auth;
    return { ok: true, data: pub() };
  },

  register_patient(i) {
    const __age = parseFloat(String(i.age).replace(',', '.')); if (!isFinite(__age) || __age < 0.5 || __age > 150) fail(422, 'سن المريض لازم يكون من 6 شهور إلى 150 سنة.');
    const fullName = s(i.full_name);
    if (!fullName) fail(422, 'يرجى إدخال الاسم.');
    const nid = s(i.national_id) || 'غير مسجل (اختياري)';
    let newId; do { newId = 'PAT-' + rnd(2000, 9999); } while (findPatient(newId));
    const ref = s(i.referring_doctor), rx = (typeof i.prescription_image === 'string' && i.prescription_image.length<=2500000 && /^data:image\/(jpeg|png|webp);base64,/.test(i.prescription_image)) ? i.prescription_image : '';
    const gov = s(i.governorate, 'القاهرة') || 'القاهرة';
    const now = cairoNow();
    const recs = rx ? [{ id: 'REC-' + rnd(1000, 9999), date: now.date, type: 'روشتة مرفوعة', title: ref ? `روشتة طبية من ${ref}` : 'روشتة طبية مرفوعة عند التسجيل', details: ref ? `دكتور المتابعة / المستشفى: ${ref}` : 'صورة روشتة مرفقة بواسطة المريض عند إنشاء المحفظة.', facility: ref || 'بوابة المريض', governorate: gov, doctor: ref || 'مرفق من المريض', image: rx }] : [];
    const p = {
      id: newId, full_name: fullName, age: s(i.age), national_id: nid, phone: s(i.phone, '01000000000') || '01000000000',
      relation: s(i.relation, 'مريض بمفرده') || 'مريض بمفرده', blood_type: s(i.blood_type, 'O+') || 'O+', governorate: gov,
      referring_doctor: ref, prescription_image: rx, allergies: splitList(i.allergies), chronic_diseases: splitList(i.chronic_diseases),
      otp: { code: otp(), expires_at: cairoNow(15).dt, active: true, rotated_at: Date.now() },
      alert_settings: { lead_minutes: 15, sms_whatsapp: true, notify_companion: true, upcoming_visit: true, file_access_alert: true },
      glucose_readings: [], medications: [], records: recs,
      audit_logs: [{ datetime: now.dt, doctor: 'النظام المشفر', doctor_otp: '—', governorate: gov, facility: 'بوابة التسجيل الذاتي', auth_method: 'تشفير طرفي', action: rx ? 'إنشاء المحفظة الصحية + رفع روشتة' : 'إنشاء المحفظة الصحية المشفرة' }],
    };
    const fd = descList(i.face_descriptors, 4);
    if (fd.length && i.face_consent === true) {
      p.face = { descriptor: fd[0], extra: fd.slice(1), consent: true, enrolled_at: now.dt, enrolled_by: 'تسجيل ذاتي (بصمة رقمية + صور مصغرة بموافقة المريض)', photos: (Array.isArray(i.face_photos) ? i.face_photos : []).slice(0, 4).map(validPhoto).filter(Boolean) };
      p.audit_logs.unshift({ datetime: now.dt, doctor: 'المريض نفسه', doctor_otp: '—', governorate: gov, facility: 'بوابة التسجيل الذاتي', auth_method: 'موافقة صريحة', action: 'تفعيل بصمة الوجه السريعة (' + fd.length + ' صورة، تُحفظ البصمة الرقمية فقط)' });
    }
    store.patients.push(p); syncFaceRegistry(); store.active_patient_id = newId; saveStore();
    currentAuth = { patientId: newId };
    return { ok: true, patient: safeFace(p), data: pub() };
  },

  patient_login_otp(i) {
    const cred = s(i.credential);
    const p = cred && store.patients.find((x) => x.otp && x.otp.code === cred && x.otp.active !== false);
    if (!p) fail(404, 'لم يتم العثور على مريض بهذا الكود.');
    store.active_patient_id = p.id; saveStore();
    currentAuth = { patientId: p.id };
    return { ok: true, patient: safeFace(p), data: pub() };
  },

  async doctor_login(i) {
    const syn = s(i.syndicate_id).toLowerCase(), nid = s(i.national_id).toLowerCase();
    const d = store.doctors.find((d) => {
      const dOtp = s(d.doctor_otp).toLowerCase();
      return (syn && dOtp === syn) || (nid && dOtp === nid) || loginCodeMatches(d, syn) || loginCodeMatches(d, nid);
    });
    if (!d) fail(404, 'كود دخول الطبيب غير صحيح. رقم القيد أو الرقم القومي وحدهما لا يكفيان للدخول.');
    { const m = statusBlock(d); if (m) fail(403, m); }
    if (d.face && d.face.consent && d.face.descriptor && !demoOn()) fail(403, 'هذا الحساب يتطلب الدخول بالباركود الثابت ثم مسح الوجه.');
    store.active_doctor = safeFace(d); saveStore();
    currentAuth = { doctorId: d.id };
    return { ok: true, master: i.__master === true, doctor: safeFace(d), data: pub() };
  },

  async register_doctor(i) {
    const __dage = parseFloat(String(i.age).replace(',', '.')); if (!isFinite(__dage) || __dage < 24 || __dage > 80) fail(422, 'سن الطبيب لازم يكون من 24 إلى 80 سنة.');
    const name = s(i.name), specialty = s(i.specialty), syn = s(i.syndicate_id);
    if (!name || !specialty || !syn) fail(422, 'يرجى استكمال بيانات الطبيب ورقم القيد النقابي.');
    const address = s(i.address);
    let id; do { id = 'DOC-' + rnd(400, 999); } while (store.doctors.some((d) => d.id === id));
    const d = {
      id, name, phone: s(i.phone), age: s(i.age), address, specialty, syndicate_id: syn, doctor_otp: otp(), avatar: 'assets/logo.svg',
      governorate: s(i.governorate, address || 'مصر') || 'مصر', facility_type: s(i.facility_type, 'عيادة / مستشفى') || 'عيادة / مستشفى',
      facility_name: s(i.facility_name, address || 'مسجل بالمنظومة') || 'مسجل بالمنظومة', status: 'قيد المراجعة',
      documents: { national_id: s(i.national_id, 'موثق') || 'موثق', graduation_cert: i.degree_image ? 'مرفق صورة شهادة الطب' : 'شهادة بكالوريوس طب', syndicate_card: `كارنيه #${syn}`, degree_image: validDocImage(i.degree_image), license_card_image: validDocImage(i.license_card_image) },
    };
    const fdd = descList(i.face_descriptors, 3);
    const fphotos = (Array.isArray(i.face_photos) ? i.face_photos : []).slice(0, 3).map(validPhoto).filter(Boolean);
    // Photos are kept for the admin decision even if no descriptor was found;
    // the applicant only sees pending -- never an auto-generated reason.
    if (i.face_consent === true && (fdd.length || fphotos.length)) d.face = { descriptor: fdd[0] || null, extra: fdd.slice(1), consent: true, enrolled_at: cairoNow().dt, photos: fphotos };
    d.submitted_at = cairoNow().dt; d.request_source = ['web','android','iphone'].includes(s(i.request_source)) ? s(i.request_source) : 'web';
    const draftToken = crypto.randomBytes(24).toString('hex');
    d.draft_token_hash = crypto.createHash('sha256').update(draftToken).digest('hex');
    store.doctors.push(d); syncFaceRegistry();
    const __rt0 = Date.now();
    const mailP = sendAdminEmail(d, 'registration', { deferSave: true }); // token hash set synchronously inside
    saveStore(); // durable save runs in parallel with the Resend call, not before it
    const mail = await mailP; saveStore();
    currentAuth = { doctorId: d.id };
    return { ok: true, pending: true, request_id: d.id, draft_token: draftToken, email_status: mail.status, email_ms: mail.ms, register_ms: Date.now() - __rt0, doctor: { id:d.id, name:d.name, specialty:d.specialty, status:d.status } };
  },

  open_session(i) {
    const pOtp = s(i.patient_otp || i.otp);
    const dOtp = s(i.doctor_otp || (store.active_doctor && store.active_doctor.doctor_otp));
    const doc = store.doctors.find((d) => d.doctor_otp === dOtp && dOtp);
    if (!doc) fail(404, 'كود OTP الخاص بالطبيب غير صحيح.');
    if (doc.status !== 'معتمد') fail(403, 'حساب الطبيب غير معتمد بعد، لا يمكن فتح جلسة معاينة.');
    store.active_doctor = doc;
    const p = pOtp && store.patients.find((x) => x.otp && x.otp.active && x.otp.code === pOtp);
    if (!p) fail(404, 'كود OTP الخاص بالمريض غير صحيح أو تم إنهاء الجلسة.');
    const now = cairoNow().dt;
    p.audit_logs = p.audit_logs || [];
    p.audit_logs.unshift({ datetime: now, doctor: doc.name, doctor_otp: dOtp, governorate: doc.governorate, facility: doc.facility_name, auth_method: `Dual-OTP (طبيب ${dOtp} + مريض ${pOtp})`, action: 'فتح جلسة معاينة طبية موثقة' });
    store.examination_logs.unshift({ id: 'EXM-' + rnd(600, 999), datetime: now, doctor_name: doc.name, doctor_otp: dOtp, patient_name: p.full_name, patient_otp: pOtp, governorate: doc.governorate, facility: doc.facility_name, summary: `دخل ${doc.name} لمعاينة ملف المريض ${p.full_name}` });
    saveStore();
    currentAuth = { doctorId: doc.id, patientId: p.id };
    return { ok: true, patient: safeFace(p), doctor: safeFace(doc), data: pub() };
  },

  log_glucose(i) {
    const pid = i.patient_id || store.active_patient_id; requirePatient(i,pid);
    const value = parseInt(i.value, 10) || 0, ctx = s(i.context, 'صائم') || 'صائم', phone = s(i.phone);
    if (value < 30 || value > 600) fail(422, 'قراءة السكر يجب أن تكون بين 30 و 600.');
    const p = findPatient(pid); if (!p) fail(404, 'المريض غير موجود.');
    let status = 'طبيعي', needs = false, type = '';
    if (value < 70) { status = 'هبوط سكر (حرج)'; needs = true; type = 'تحذير هبوط سكر عاجل'; }
    else if (value >= 250) { status = 'ارتفاع شديد (حرج)'; needs = true; type = 'تحذير ارتفاع سكر شديد'; }
    else if ((ctx === 'صائم' && value > 130) || (ctx !== 'صائم' && value > 180)) { status = 'مرتفع'; needs = true; type = 'تنبيه ارتفاع السكر'; }
    if (phone) p.phone = phone;
    p.glucose_readings = p.glucose_readings || [];
    p.glucose_readings.unshift({ id: 'GLU-' + rnd(100, 999), datetime: cairoNow().dt, value, context: ctx, status, sms_sent: needs });
    let entry = null;
    if (needs) entry = sms(pid, p.phone, type, `تنبيه المحفظة الصحية (${p.full_name}): قياس السكر ${value} mg/dL (${ctx}) — الحالة: ${status}.`);
    saveStore();
    return { ok: true, status_label: status, sms_sent: needs, sms: entry, data: pub() };
  },

  trigger_insulin_reminder(i) {
    const pid = i.patient_id || store.active_patient_id; requirePatient(i,pid);
    const p = findPatient(pid); let entry = null;
    if (p) {
      const med = (p.medications && p.medications[0]) || { name: 'جرعة الأنسولين', dosage: 'الجرعة المقررة', time: cairoNow().hm };
      entry = sms(pid, p.phone, 'تذكير موعد الأنسولين', `تذكير المحفظة الصحية: حان موعد (${med.name} — ${med.dosage}) للمريض ${p.full_name} الساعة ${med.time}.`);
    }
    saveStore();
    return { ok: true, sms: entry, data: pub() };
  },

  refresh_otp(i) {
    const p = findPatient(i.patient_id || store.active_patient_id);
    if (!p) fail(404, 'المريض غير موجود.');
    const cred = s(i.credential);
    if (!cred || !(p.otp && (p.otp.code === cred || p.otp.prev === cred))) fail(403, 'أدخل كود OTP الحالي للمريض لتجديد الكود.');
    p.otp = { code: otp(), expires_at: cairoNow(15).dt, active: true, rotated_at: Date.now() };
    saveStore(); currentAuth = { patientId: p.id }; return { ok: true, patient: safeFace(p), data: pub() };
  },
  revoke_otp(i) {
    requirePatient(i, i.patient_id || store.active_patient_id);
    const p = findPatient(i.patient_id || store.active_patient_id);
    if (p) { p.otp = p.otp || {}; p.otp.active = false; }
    saveStore(); return { ok: true, data: pub() };
  },

  confirm_dose(i) {
    requirePatient(i, i.patient_id);
    const p = findPatient(i.patient_id);
    if (p) for (const m of p.medications || []) if (m.id === i.med_id) m.taken_today = true;
    saveStore(); return { ok: true, data: pub() };
  },

  add_med(i) {
    requirePatient(i, i.patient_id);
    const name = s(i.name);
    if (!name) fail(422, 'يرجى إدخال اسم الدواء.');
    let warnings = [];
    const p = findPatient(i.patient_id);
    if (p) {
      warnings = checkDrugSafety(name, p);
      p.medications = p.medications || [];
      p.medications.push({ id: 'MED-' + rnd(100, 999), name, dosage: s(i.dosage, 'قرص') || 'قرص', time: s(i.time, '09:00') || '09:00', duration: s(i.duration, '7 أيام') || '7 أيام', source: 'إضافة شخصية', taken_today: false });
    }
    saveStore(); return { ok: true, safety_warnings: warnings, data: pub() };
  },

  delete_med(i) {
    requirePatient(i, i.patient_id);
    const p = findPatient(i.patient_id);
    if (p) p.medications = (p.medications || []).filter((m) => m.id !== i.med_id);
    saveStore(); return { ok: true, data: pub() };
  },

  update_alert_settings(i) {
    requirePatient(i, i.patient_id);
    const p = findPatient(i.patient_id);
    if (p && i.settings && typeof i.settings === 'object') p.alert_settings = Object.assign({}, p.alert_settings, i.settings);
    saveStore(); return { ok: true, data: pub() };
  },

  verify_doctor(i, q) {
    const query = s(q.get('q')).toLowerCase();
    const results = store.doctors.filter((d) => query && (s(d.name).toLowerCase().includes(query) || s(d.syndicate_id).toLowerCase().includes(query))).map((d) => ({ id: d.id, name: d.name, name_en: d.name_en || '', specialty: d.specialty, specialty_en: d.specialty_en || '', syndicate_id: d.syndicate_id, governorate: d.governorate, governorate_en: d.governorate_en || '', facility_name: d.facility_name, facility_type: d.facility_type, status: d.status, avatar: d.avatar || '' }));
    return { ok: true, results };
  },

  update_doctor_location(i) {
    const a = requireDoctor(i);
    a.governorate = s(i.governorate, a.governorate); a.facility_type = s(i.facility_type, a.facility_type); a.facility_name = s(i.facility_name, a.facility_name);
    const d = store.doctors.find((x) => x.id === a.id); if (d) Object.assign(d, { governorate: a.governorate, facility_type: a.facility_type, facility_name: a.facility_name });
    saveStore(); currentAuth = { doctorId: a.id }; return { ok: true, data: pub() };
  },

  save_archive_rx(i) {
    const doc = requireDoctor(i);
    const rxNum = s(i.rx_number);
    if (rxNum) {
      const r = store.issued_prescriptions.find((x) => x.rx_number === rxNum);
      if (r) {
        r.patient_name = s(i.patient_name, r.patient_name); r.diagnosis = s(i.diagnosis, r.diagnosis); r.medications = s(i.medications, r.medications);
        r.schedule_notes = s(i.schedule_notes); r.sync_status = 'معدّلة ومحدّثة';
      }
      saveStore(); return { ok: true, rx_number: rxNum, data: pub() };
    }
    const n = 'RX-' + cairoNow().year + '-' + rnd(100, 899);
    store.issued_prescriptions.unshift({ rx_number: n, date: cairoNow().date, patient_name: s(i.patient_name), governorate: doc.governorate || 'القاهرة', facility: doc.facility_name || 'عيادة معتمدة', diagnosis: s(i.diagnosis), medications: s(i.medications), schedule_notes: s(i.schedule_notes), sync_status: 'مرحّلة للمحفظة' });
    saveStore(); return { ok: true, rx_number: n, data: pub() };
  },

  issue_rx(i) {
    const pid = s(i.patient_id), diagnosis = s(i.diagnosis), items = Array.isArray(i.medications) ? i.medications : [];
    if (!pid || !diagnosis || !items.length) fail(422, 'أدخل التشخيص ودواءً واحداً على الأقل.');
    const doc = requireDoctor(i);
    const p = findPatient(pid); if (!p) fail(404, 'المريض غير موجود.');
    const rxNumber = 'RX-' + cairoNow().year + '-' + rnd(100, 999), summary = []; let warnings = [];
    p.medications = p.medications || []; p.records = p.records || [];
    for (const it of items) {
      warnings = warnings.concat(checkDrugSafety(it.name, p));
      summary.push(`${it.name} (${it.dosage})`);
      p.medications.push({ id: 'MED-' + rnd(100, 999), name: it.name, dosage: it.dosage, time: it.time || '09:00', duration: it.duration || '7 أيام', source: 'روشتة طبيب', taken_today: false });
    }
    p.records.unshift({ id: rxNumber, date: cairoNow().date, type: 'روشتة إلكترونية', title: diagnosis, governorate: doc.governorate, facility: doc.facility_name, doctor: doc.name, details: summary.join(' — ') });
    store.issued_prescriptions.unshift({ rx_number: rxNumber, date: cairoNow().date, patient_name: p.full_name, governorate: doc.governorate, facility: doc.facility_name, diagnosis, medications: summary.join('، '), sync_status: 'مُرحّلة للمحفظة' });
    saveStore(); currentAuth={doctorId:doc.id,patientId:pid}; return { ok: true, rx_number: rxNumber, safety_warnings: warnings, data: pub() };
  },


  // ----- Emergency face scan (prototype: consented, enrolled patients only; approved doctor/responder only; every scan is logged) -----
  enroll_face(i) {
    const p = findPatient(s(i.patient_id));
    if (!p) fail(404, 'المريض غير موجود.');
    const cred = s(i.credential);
    if (!cred || !(p.otp && p.otp.active && (p.otp.code === cred || p.otp.prev === cred))) fail(403, 'أدخل كود OTP الحالي للمريض لتأكيد الهوية.');
    if (i.consent !== true) fail(422, 'يجب موافقة المريض الصريحة لتفعيل المسح السريع.');
    const d = validDescriptor(i.descriptor);
    if (!d) fail(422, 'بصمة الوجه غير صالحة.');
    p.face = { descriptor: d, consent: true, enrolled_at: cairoNow().dt, photos: (Array.isArray(i.face_photos) ? i.face_photos : []).slice(0, 4).map(validPhoto).filter(Boolean) };
    p.audit_logs = p.audit_logs || [];
    p.audit_logs.unshift({ datetime: cairoNow().dt, doctor: 'المريض نفسه', doctor_otp: '—', governorate: p.governorate, facility: 'تطبيق المحفظة', auth_method: 'OTP المريض', action: 'تفعيل المسح السريع بالوجه للطوارئ (بموافقة المريض)' });
    syncFaceRegistry(); saveStore(); currentAuth = { patientId: p.id }; return { ok: true, data: pub() };
  },

  revoke_face(i) {
    const p = findPatient(s(i.patient_id));
    if (!p) fail(404, 'المريض غير موجود.');
    const cred = s(i.credential);
    if (!cred || !((p.otp && (p.otp.code === cred || p.otp.prev === cred)) || p.national_id === cred)) fail(403, 'أدخل كود OTP الحالي للمريض لتأكيد الهوية.');
    delete p.face;
    p.audit_logs = p.audit_logs || [];
    p.audit_logs.unshift({ datetime: cairoNow().dt, doctor: 'المريض نفسه', doctor_otp: '—', governorate: p.governorate, facility: 'تطبيق المحفظة', auth_method: 'OTP المريض', action: 'إلغاء المسح السريع بالوجه وحذف بصمة الوجه' });
    saveStore(); currentAuth = { patientId: p.id }; return { ok: true, data: pub() };
  },

  async face_scan(i) {
    const dOtp = s(i.doctor_otp);
    const doc = dOtp && store.doctors.find((d) => d.doctor_otp === dOtp);
    const d = validDescriptor(i.descriptor);
    if (!d) fail(422, 'بصمة الوجه غير صالحة.');
    if (!doc) {
      // Doctor credential from the original backend: let it validate + match.
      const r = dOtp && await originalCall('face_scan', { doctor_otp: dOtp, descriptor: d });
      if (r && r.json && r.json.ok) return Object.assign({}, r.json, { source: 'original-backend' });
      fail(403, 'كود الطبيب / المسعف غير صحيح.');
    }
    if (doc.status !== 'معتمد') fail(403, 'الحساب لم يُعتمد بعد، المسح السريع للأطباء المعتمدين فقط.');
    const res = matchRegistry(d);
    store.scan_logs = store.scan_logs || [];
    const now = cairoNow().dt;
    if (!res.match) {
      // No local face: match against the original backend's enrolled faces.
      const orig = await originalScan('face_scan', { descriptor: d });
      if (orig && orig.matched) {
        store.scan_logs.unshift({ datetime: now, doctor: doc.name, patient_id: orig.patient && orig.patient.id, result: 'تطابق (الباك إند الأصلي)' });
        store.scan_logs.length = Math.min(store.scan_logs.length, 500);
        saveStore();
        return orig;
      }
      store.scan_logs.unshift({ datetime: now, doctor: doc.name, result: 'لا يوجد تطابق' });
      store.scan_logs.length = Math.min(store.scan_logs.length, 500);
      saveStore();
      if (orig) return { ok: true, matched: false, enrolled: orig.enrolled || res.enrolled || 0, source: 'original-backend', message: orig.message || 'لا يوجد تطابق مع أي مشترك مفعّل للمسح السريع.' };
      return { ok: true, matched: false, enrolled: res.enrolled || 0, message: res.enrolled ? 'لا يوجد تطابق مع أي مشترك مفعّل للمسح السريع.' : 'لا توجد وجوه مسجلة بعد في المحفظة. سجّل كمريض أولاً ثم فعّل «المسح السريع بالوجه» من لوحة المريض، وبعدها سيتعرف عليك المسح باسمك.' };
    }
    const p = res.match.kind === 'patient' ? (findPatient(res.match.id) || registrySummary(res.match)) : registrySummary(res.match);
    p.audit_logs = p.audit_logs || [];
    p.audit_logs.unshift({ datetime: now, doctor: doc.name, doctor_otp: dOtp, governorate: doc.governorate, facility: doc.facility_name, auth_method: 'مسح وجه طارئ (بموافقة مسبقة)', action: 'اطلاع طارئ على البيانات الحيوية بالمسح السريع' });
    store.scan_logs.unshift({ datetime: now, doctor: doc.name, patient_id: p.id, result: 'تطابق' });
    store.scan_logs.length = Math.min(store.scan_logs.length, 500);
    saveStore();
    return { ok: true, matched: true, confidence: Math.round(Math.max(0, 1 - res.distance) * 100), patient: p.full_name && p.id && findPatient(p.id) ? emergencySummary(findPatient(p.id)) : p };
  },

  async name_search(i) {
    const dOtp = s(i.doctor_otp);
    const doc = dOtp && store.doctors.find((d) => d.doctor_otp === dOtp);
    if (!doc) {
      const r = dOtp && await originalCall('name_search', { doctor_otp: dOtp, query: s(i.query) });
      if (r && r.json && r.json.ok) return Object.assign({}, r.json, { source: 'original-backend' });
      fail(403, 'كود الطبيب / المسعف غير صحيح.');
    }
    if (doc.status !== 'معتمد') fail(403, 'الحساب لم يُعتمد بعد، البحث للأطباء المعتمدين فقط.');
    const q = normName(i.query);
    if (q.length < 2) return { ok: true, results: [], message: 'اكتب حرفين على الأقل.' };
    const words = q.split(' ');
    const hits = store.patients.filter((p) => { const n = normName(p.full_name); return words.every((w) => n.split(' ').some((t) => t.startsWith(w))); }).slice(0, 8);
    if (!hits.length) {
      // Team records live on the original backend (e.g. Latin names).
      const orig = await originalScan('name_search', { query: s(i.query) });
      if (orig && Array.isArray(orig.results) && orig.results.length) {
        store.scan_logs = store.scan_logs || [];
        store.scan_logs.unshift({ datetime: cairoNow().dt, doctor: doc.name, result: 'بحث بالاسم (الباك إند الأصلي): ' + orig.results.length + ' نتيجة' });
        store.scan_logs.length = Math.min(store.scan_logs.length, 500);
        saveStore();
        return orig;
      }
    }
    store.scan_logs = store.scan_logs || [];
    const now = cairoNow().dt;
    hits.forEach((p) => {
      p.audit_logs = p.audit_logs || [];
      p.audit_logs.unshift({ datetime: now, doctor: doc.name, doctor_otp: dOtp, governorate: doc.governorate, facility: doc.facility_name, auth_method: 'بحث بالاسم (طبيب معتمد)', action: 'اطلاع طارئ على البيانات الحيوية بالبحث بالاسم' });
    });
    if (hits.length) { store.scan_logs.unshift({ datetime: now, doctor: doc.name, result: 'بحث بالاسم: ' + hits.length + ' نتيجة' }); store.scan_logs.length = Math.min(store.scan_logs.length, 500); }
    saveStore();
    return { ok: true, results: hits.map(emergencySummary) };
  },

  async barcode_scan(i) {
    const dOtp = s(i.doctor_otp);
    const doc = dOtp && store.doctors.find((d) => d.doctor_otp === dOtp);
    if (!doc) {
      const r = dOtp && await originalCall('barcode_scan', { doctor_otp: dOtp, patient_id: s(i.patient_id) });
      if (r && r.json && r.json.ok) return Object.assign({}, r.json, { source: 'original-backend' });
      fail(403, 'كود الطبيب / المسعف غير صحيح.');
    }
    if (doc.status !== 'معتمد') fail(403, 'الحساب لم يُعتمد بعد، المسح للأطباء المعتمدين فقط.');
    const pid = s(i.patient_id).toUpperCase();
    const p = /^PAT-\d{1,8}$/.test(pid) && findPatient(pid);
    store.scan_logs = store.scan_logs || [];
    const now = cairoNow().dt;
    if (!p) {
      const orig = await originalScan('barcode_scan', { patient_id: pid });
      if (orig && orig.matched) { store.scan_logs.unshift({ datetime: now, doctor: doc.name, patient_id: pid, result: 'باركود (الباك إند الأصلي)' }); store.scan_logs.length = Math.min(store.scan_logs.length, 500); saveStore(); return orig; }
      store.scan_logs.unshift({ datetime: now, doctor: doc.name, result: 'باركود غير معروف' }); saveStore(); return { ok: true, matched: false, message: 'الباركود غير مسجل في المحفظة.' };
    }
    p.audit_logs = p.audit_logs || [];
    p.audit_logs.unshift({ datetime: now, doctor: doc.name, doctor_otp: dOtp, governorate: doc.governorate, facility: doc.facility_name, auth_method: 'مسح باركود/سوار', action: 'اطلاع طارئ على البيانات الحيوية بمسح الباركود' });
    store.scan_logs.unshift({ datetime: now, doctor: doc.name, patient_id: p.id, result: 'باركود' });
    store.scan_logs.length = Math.min(store.scan_logs.length, 500);
    saveStore();
    return { ok: true, matched: true, confidence: 100, patient: emergencySummary(p) };
  },

  analyze_prescription(i) {
    const dOtp = s(i.doctor_otp);
    const doc = dOtp && store.doctors.find((d) => d.doctor_otp === dOtp);
    if (!doc) fail(403, 'كود الطبيب غير صحيح.');
    if (doc.status !== 'معتمد') fail(403, 'قراءة الروشتات بالذكاء الاصطناعي للأطباء المعتمدين فقط.');
    if (!store.gemini_key && !process.env.GEMINI_API_KEY) fail(412, 'مفتاح Gemini غير محفوظ بعد. أضفه من منطقة المطورين.');
    const img = s(i.image);
    const mime = ['image/jpeg', 'image/png', 'image/webp'].includes(s(i.mime)) ? s(i.mime) : 'image/jpeg';
    if (!img || img.length > 11 * 1024 * 1024 || !/^[A-Za-z0-9+/=]+$/.test(img)) fail(422, 'صورة الروشتة غير صالحة.');
    return geminiAnalyze(img, mime).then((r) => ({ ok: true, medicines: r.medicines, model: r.model }));
  },

  // ----- Developers area (graduation team only): token login, API stats, Gemini key storage -----
  dev_login(i) {
    const code = s(i.code);
    const expected = process.env.NHW_DEV_CODE || '';
    if (!code) fail(403, 'كود المطورين غير صحيح.');
    let name = devCodeOk(code);
    if (!name && expected && code === expected) name = 'مسؤول الخادم';
    if (!name && isMaster(code)) name = 'الكود الرئيسي';
    if (!name) fail(403, 'كود المطورين غير صحيح.');
    store.dev_tokens = store.dev_tokens || [];
    const token = crypto.randomBytes(24).toString('hex');
    store.dev_tokens.unshift({ token, name, at: cairoNow().dt, ts: Date.now() });
    store.dev_tokens.length = Math.min(store.dev_tokens.length, 20);
    logChange(name, 'دخول منطقة المطورين', '', '');
    saveStore();
    return { ok: true, token, name };
  },

  dev_overview(i) {
    const name = devAuth(i);
    const pats = store.patients.map((p) => { const { face, otp, ...rest } = p; return Object.assign(rest, { face_enrolled: !!(face && face.consent && face.descriptor) }); });
    return { ok: true, developer: name, patients: pats, doctors: store.doctors.map((d) => ({ id: d.id, name: d.name, specialty: d.specialty, facility_name: d.facility_name, governorate: d.governorate, status: d.status, syndicate_id: d.syndicate_id })), prescriptions: store.issued_prescriptions.length };
  },

  dev_set_photo(i) {
    const name = devAuth(i);
    const p = findPatient(s(i.patient_id));
    if (!p || !p.face || !p.face.consent) fail(404, 'المريض غير موجود أو لم تُفعَّل بصمة وجهه.');
    const ph = i.photo ? validPhoto(i.photo) : '';
    if (i.photo && !ph) fail(422, 'الصورة غير صالحة.');
    const bt = s(i.blood_type); if (/^(A|B|AB|O)[+-]$/.test(bt)) { p.blood_type = bt; if (p.blood_card) p.blood_card.rh = bt; }
    if (ph) p.face.photos = [ph, ...((p.face.photos || []).filter((x) => x !== ph))].slice(0, 4);
    logChange(name, 'إضافة صورة مصغرة للمسح السريع (بموافقة)', p.id, p.full_name);
    syncFaceRegistry(); saveStore();
    return { ok: true, id: p.id, photos: p.face.photos.length };
  },

  dev_copy_face_to_doctor(i) {
    const name = devAuth(i);
    const p = findPatient(s(i.patient_id));
    const d = store.doctors.find((x) => x.id === s(i.doctor_id) && x.demo);
    if (!p || !p.face || !p.face.consent || !p.face.descriptor) fail(404, 'المريض غير موجود أو لم تُفعَّل بصمة وجهه.');
    if (!d) fail(404, 'حساب الطبيب التجريبي غير موجود.');
    d.face = { descriptor: p.face.descriptor, extra: p.face.extra || [], consent: true, enrolled_at: cairoNow().dt, enrolled_by: name, photos: (p.face.photos || []).slice(0, 4) };
    logChange(name, 'نسخ بصمة الوجه إلى حساب طبيب تجريبي (بموافقة)', d.id, p.full_name);
    syncFaceRegistry(); saveStore();
    return { ok: true, doctor: d.id };
  },

  dev_changes(i) {
    devAuth(i);
    return { ok: true, changes: (store.change_log || []).slice(0, 300) };
  },

  dev_add_patient(i) {
    const name = devAuth(i);
    const fullName = s(i.full_name);
    if (!fullName) fail(422, 'يرجى إدخال الاسم.');
    if (i.consent !== true) fail(422, 'يجب تأكيد موافقة الشخص صاحب الصورة.');
    const d = validDescriptor(i.descriptor);
    if (!d) fail(422, 'بصمة الوجه غير صالحة (لم يُكتشف وجه واضح في الصورة).');
    let newId; do { newId = 'PAT-' + rnd(2000, 9999); } while (findPatient(newId));
    const bt = s(i.blood_type, 'O+') || 'O+', gov = s(i.governorate, 'القاهرة') || 'القاهرة', now = cairoNow();
    const p = {
      id: newId, full_name: fullName, age: s(i.age), national_id: s(i.national_id) || 'غير مسجل (اختياري)', phone: s(i.phone, '01000000000') || '01000000000',
      relation: 'مريض مستقل', blood_type: bt, governorate: gov, address: s(i.address),
      blood_card: { card_no: s(i.blood_card_no) || ('BC-' + newId.slice(-4) + '-' + rnd(100000, 999999)), donor: i.donor === true, last_donation: s(i.last_donation), rh: bt, emergency_contact: s(i.emergency_contact), emergency_phone: s(i.emergency_phone) },
      allergies: splitList(i.allergies), chronic_diseases: splitList(i.chronic_diseases),
      otp: { code: otp(), expires_at: cairoNow(15).dt, active: true, rotated_at: Date.now() },
      alert_settings: { lead_minutes: 15, sms_whatsapp: true, notify_companion: true, upcoming_visit: true, file_access_alert: true },
      glucose_readings: [], medications: [], records: [],
      face: { descriptor: d, consent: true, enrolled_at: now.dt, enrolled_by: name },
      audit_logs: [{ datetime: now.dt, doctor: 'النظام المشفر', doctor_otp: '—', governorate: gov, facility: 'منطقة المطورين', auth_method: 'موافقة صريحة موثقة بواسطة ' + name, action: 'إضافة مريض + تفعيل المسح السريع بالوجه (بصمة رقمية + نسخة صغيرة من الصورة بموافقة صاحبها)' }],
    };
    store.patients.push(p); syncFaceRegistry();
    logChange(name, 'إضافة مريض بصورة وجه (بموافقة)', newId, fullName);
    saveStore();
    return { ok: true, id: newId };
  },

  async doctor_face_login(i) {
    // Fixed doctor code (barcode value) first, then the doctor's own face.
    // The scanned face is ALSO matched against the database's enrolled
    // faces/photos (local first, then the original backend where the team
    // records live) and the result is returned as face_result so the login
    // modal can show who was recognised before entering.
    const code = s(i.doctor_code);
    const faceResult = async () => {
      const dd = validDescriptor(i.descriptor);
      if (!dd) return null;
      const res = matchRegistry(dd);
      if (res.match) return { matched: true, confidence: Math.round(Math.max(0, 1 - res.distance) * 100), patient: registrySummary(res.match), source: 'face-registry' };
      const orig = await originalScan('face_scan', { descriptor: dd });
      if (orig && orig.matched) return { matched: true, confidence: orig.confidence || null, patient: orig.patient || null, source: 'original-backend' };
      return { matched: false, enrolled: (orig && orig.enrolled) || res.enrolled || 0, source: orig ? 'original-backend' : undefined, message: (orig && orig.message) || 'لا يوجد تطابق مع أي وجه مسجل في قاعدة البيانات.' };
    };
    // QR + face only: when the scanned face matches a team record, the
    // doctor enters under that person's name (their photo/data), not the
    // generic account behind the fixed code.
    const asFaceDoctor = (base, fr) => {
      const doc = safeFace(base);
      if (fr && fr.matched && fr.patient && fr.patient.full_name) {
        return Object.assign({}, doc, { name: fr.patient.full_name, face_name: fr.patient.full_name, photo: fr.patient.photo || doc.photo || '' });
      }
      return doc;
    };
    if (i.__master === true) { const md = masterDoctor(); if (!md) fail(404, 'لا يوجد طبيب معتمد.'); const fr = await faceResult(); if (!fr || !fr.matched) fail(403, 'ليس لك وجود في النظام، يرجى التسجيل كطبيب جديد'); const doc = asFaceDoctor(md, fr); store.active_doctor = doc; store.scan_logs = store.scan_logs || []; store.scan_logs.unshift({ datetime: cairoNow().dt, doctor: doc.name, patient_id: fr && fr.patient && fr.patient.id, result: 'دخول طبيب (QR ثابت) + مسح وجه: ' + (fr && fr.matched ? 'تطابق: ' + doc.name : 'لا يوجد تطابق') }); store.scan_logs.length = Math.min(store.scan_logs.length, 500); saveStore(); return { ok: true, master: true, doctor: doc, face_result: fr, data: pub() }; }
    const d = code && store.doctors.find((x) => x.doctor_otp === code);
    const logF = (r) => { store.scan_logs = store.scan_logs || []; store.scan_logs.unshift({ datetime: cairoNow().dt, doctor: d ? d.name : '—', result: 'دخول طبيب: ' + r }); store.scan_logs.length = Math.min(store.scan_logs.length, 500); };
    if (!d) fail(404, 'كود الطبيب غير صحيح.');
    { const m = statusBlock(d); if (m) fail(403, m); }
    syncFaceRegistry();
    const regEntry = (store.face_registry || []).find((x) => x.kind === 'doctor' && x.id === d.id);
    const ownFace = (d.face && d.face.consent && d.face.descriptor) ? d.face : (regEntry ? { descriptor: regEntry.descriptor, extra: regEntry.extra } : null);
    if (!ownFace) { logF('لا توجد بصمة وجه'); saveStore(); fail(403, 'ليس لك وجود في النظام، يرجى التسجيل كطبيب جديد'); }
    const dd = validDescriptor(i.descriptor);
    if (!dd) fail(422, 'بصمة الوجه غير صالحة.');
    const best = Math.min(dist(ownFace.descriptor, dd), ...((ownFace.extra || []).map((x) => dist(x, dd))));
    if (best > FACE_THRESHOLD) { logF('وجه غير مطابق'); saveStore(); fail(403, 'ليس لك وجود في النظام، يرجى التسجيل كطبيب جديد'); }
    logF('نجاح'); const fr = await faceResult(); const doc = asFaceDoctor(d, fr); store.active_doctor = doc; saveStore();
    return { ok: true, doctor: doc, face_result: fr, data: pub() };
  },

  demo_login(i) {
    const d = demoDoctorFor(s(i.code));
    if (!d) fail(403, 'كود العرض غير صحيح أو وضع العرض متوقف.');
    store.active_doctor = Object.assign({}, d, { doctor_otp: s(i.code) });
    store.scan_logs = store.scan_logs || [];
    store.scan_logs.unshift({ datetime: cairoNow().dt, doctor: d.name, result: 'دخول بكود العرض التجريبي' });
    saveStore();
    return { ok: true, doctor: Object.assign({}, d, { doctor_otp: s(i.code) }), data: pub() };
  },

  dev_set_demo(i) {
    const name = devAuth(i);
    store.demo_enabled = i.on === true;
    logChange(name, store.demo_enabled ? 'تفعيل وضع العرض' : 'إيقاف وضع العرض', '', '');
    saveStore();
    return { ok: true, demo_mode: demoOn(), configured: !!process.env.NHW_DEMO_CODE };
  },

  doctor_status(i) {
    const d = store.doctors.find((x) => x.id === s(i.doctor_id) && !x.demo);
    if (!d) fail(404, 'الطلب غير موجود.');
    const out = { ok: true, status: d.status, reason: d.status === 'مرفوض' ? adminReason(d) : '',
      admin_reply: d.status === 'مرفوض' ? adminReason(d) : (d.status === 'معتمد' ? (AUTO_REASONS.includes(s(d.admin_reply)) ? '' : s(d.admin_reply)) : ''), name: d.name, email_status: d.admin_email_status || '',
      appeal: d.appeal ? { status: d.appeal.status, message: d.appeal.message, at: d.appeal.at } : null,
      can_appeal: d.status === 'مرفوض', accepted_by: d.accepted_by || null };
    // Full request page data only for the owner device: it must present the
    // fixed code saved on that device at registration. Other devices/IPs
    // without the code see status only, never photos or personal data.
    const code = s(i.code);
    const codeHash = code ? crypto.createHash('sha256').update(code).digest('hex') : '';
    const tokOk = !!(codeHash && d.draft_token_hash && codeHash.length === String(d.draft_token_hash).length && crypto.timingSafeEqual(Buffer.from(codeHash), Buffer.from(d.draft_token_hash)));
    if (tokOk && d.status === 'معتمد') { const lc = revealLoginCode(d); if (lc) { out.login_code = lc; saveStore(); } }
    if (tokOk) {
      out.profile = { id: d.id, name: d.name, specialty: d.specialty, role: 'طبيب / مسعف', syndicate_id: d.syndicate_id,
        phone: d.phone || '', age: d.age || '', address: d.address || '', governorate: d.governorate || '',
        facility_type: d.facility_type || '', facility_name: d.facility_name || '', submitted_at: d.submitted_at || '',
        face_photo: i.lite ? '' : ((d.face && d.face.photos && d.face.photos[0]) || ''),
        degree_image: i.lite ? '' : ((d.documents && d.documents.degree_image) || ''),
        license_card_image: i.lite ? '' : ((d.documents && d.documents.license_card_image) || '') };
    }
    return out;
  },

  async doctor_appeal(i) {
    const d = store.doctors.find((x) => x.id === s(i.doctor_id) && !x.demo);
    if (!d) fail(404, 'الطلب غير موجود.');
    const code = s(i.code);
    const codeHash = code ? crypto.createHash('sha256').update(code).digest('hex') : '';
    const okCode = !!(codeHash && d.draft_token_hash && codeHash.length === String(d.draft_token_hash).length && crypto.timingSafeEqual(Buffer.from(codeHash), Buffer.from(d.draft_token_hash)));
    if (!okCode) fail(403, 'كود الطبيب غير صحيح، لا يمكن إرسال الاستئناف.');
    if (d.status !== 'مرفوض') fail(409, 'الاستئناف متاح فقط بعد رفض الطلب.');
    const message = s(i.message);
    if (message.length < 5) fail(422, 'اكتب رسالة الاستئناف (5 أحرف على الأقل).');
    d.appeal = { message: message.slice(0, 1000), at: cairoNow().dt, status: 'قيد المراجعة', count: ((d.appeal && d.appeal.count) || 0) + 1 };
    d.status = 'استئناف قيد المراجعة'; d.admin_reply = '';
    saveStore();
    const mailP2 = sendAdminEmail(d, 'appeal', { deferSave: true }); saveStore(); const mail = await mailP2; saveStore();
    return { ok: true, status: d.status, email_status: mail.status, message: 'تم إرسال الاستئناف إلى إدارة المنصة. الرد سيظهر لك هنا على المنصة.' };
  },

  dev_email_outbox(i) {
    devAuth(i);
    return { ok: true, admin_email: ADMIN_EMAIL(), provider_configured: !!(process.env.NHW_SMTP_USER || process.env.RESEND_API_KEY || process.env.SENDGRID_API_KEY || process.env.BREVO_API_KEY),
      outbox: (store.admin_email_outbox || []).slice(0, 50) };
  },

  async dev_resend_approval_email(i) {
    devAuth(i);
    const d = store.doctors.find((x) => x.id === s(i.doctor_id) && !x.demo);
    if (!d) fail(404, 'الطبيب غير موجود.');
    if (d.status === 'معتمد') fail(409, 'الطبيب معتمد بالفعل.');
    const mail = await sendAdminEmail(d, d.status === 'استئناف قيد المراجعة' ? 'appeal' : 'registration');
    return { ok: true, email_status: mail.status, to: mail.to };
  },

  dev_pending_doctors(i) {
    devAuth(i);
    const list = store.doctors.filter((d) => !d.demo && d.status !== 'معتمد').map((d) => ({
      id: d.id, name: d.name, age: d.age, phone: d.phone, address: d.address, specialty: d.specialty, syndicate_id: d.syndicate_id,
      status: d.status, submitted_at: d.submitted_at || '', rejection_reason: d.rejection_reason || '', admin_reply: d.admin_reply || '', admin_email_status: d.admin_email_status || '', appeal: d.appeal || null, face_enrolled: !!(d.face && d.face.consent),
      degree_image: d.documents && typeof d.documents.degree_image === 'string' ? d.documents.degree_image : '',
      license_card_image: d.documents && typeof d.documents.license_card_image === 'string' ? d.documents.license_card_image : '',
    }));
    return { ok: true, doctors: list };
  },

  dev_review_doctor(i) {
    const name = devAuth(i);
    const d = store.doctors.find((x) => x.id === s(i.doctor_id) && !x.demo);
    if (!d) fail(404, 'الطبيب غير موجود.');
    const dec = s(i.decision);
    if (dec === 'reject' && s(i.reason).length < 3) fail(422, 'اكتب سبب الرفض (3 أحرف على الأقل).');
    if (dec !== 'approve' && dec !== 'reject') fail(422, 'قرار غير معروف.');
    decideDoctor(d, dec, s(i.reason), name);
    return { ok: true, status: d.status };
  },

  dev_add_face_angle(i) {
    // Extra reference angle for a person who already gave consent (descriptor only, no image stored).
    const name = devAuth(i);
    const p = findPatient(s(i.patient_id));
    if (!p || !p.face || !p.face.consent) fail(404, 'لا يوجد مريض بموافقة مسجلة بهذا الرقم.');
    if (i.consent !== true) fail(422, 'يجب تأكيد موافقة صاحب الصورة.');
    const d = validDescriptor(i.descriptor);
    if (!d) fail(422, 'بصمة الوجه غير صالحة.');
    p.face.extra = (p.face.extra || []).concat([d]).slice(-6);
    logChange(name, 'إضافة زاوية وجه إضافية (بموافقة)', p.id, p.full_name);
    saveStore();
    return { ok: true, angles: 1 + p.face.extra.length };
  },

  dev_add_mock_patient(i) {
    // Name-only mock record (no photo, no face, no real health data) so team members are found by name search.
    const name = devAuth(i);
    const fullName = s(i.full_name);
    if (!fullName) fail(422, 'يرجى إدخال الاسم.');
    if (store.patients.some((p) => normName(p.full_name) === normName(fullName))) return { ok: true, existing: true };
    let newId; do { newId = 'PAT-' + rnd(2000, 9999); } while (findPatient(newId));
    const now = cairoNow();
    store.patients.push({
      id: newId, full_name: fullName, age: '', national_id: 'غير مسجل (اختياري)', phone: '01000000000', relation: 'مريض مستقل',
      blood_type: 'غير معروف (تجريبي)', governorate: 'غير محدد (تجريبي)', address: 'بيانات تجريبية (Mock)',
      blood_card: { card_no: 'BC-' + newId.slice(-4) + '-' + rnd(100000, 999999), donor: false, last_donation: '', rh: '', emergency_contact: '', emergency_phone: '' },
      allergies: [], chronic_diseases: ['لا يوجد (تجريبي)'], otp: { code: otp(), expires_at: cairoNow(15).dt, active: true, rotated_at: Date.now() },
      alert_settings: { lead_minutes: 15, sms_whatsapp: true, notify_companion: true, upcoming_visit: true, file_access_alert: true },
      glucose_readings: [], medications: [], records: [],
      audit_logs: [{ datetime: now.dt, doctor: 'النظام المشفر', doctor_otp: '—', governorate: '', facility: 'منطقة المطورين', auth_method: 'إضافة بواسطة ' + name, action: 'سجل تجريبي بالاسم فقط (بدون صورة أو وجه). يُحذف عند الطلب.' }],
    });
    logChange(name, 'إضافة سجل تجريبي بالاسم فقط', newId, fullName);
    saveStore();
    return { ok: true, id: newId };
  },

  async dev_ai_image_check(i) {
    devAuth(i);
    const result = await aiImageCheck(s(i.image), s(i.label, 'شهادة تخرج طبيب') || 'شهادة تخرج طبيب');
    return Object.assign({ ok: true }, result);
  },

  dev_stats(i) {
    devAuth(i);
    return { ok: true, stats: {
      patients: store.patients.length,
      doctors: store.doctors.length,
      approved_doctors: store.doctors.filter((d) => d.status === 'معتمد').length,
      prescriptions: store.issued_prescriptions.length,
      examinations: store.examination_logs.length,
      scans: (store.scan_logs || []).length,
      uptime_sec: Math.round(process.uptime()),
      server_time: cairoNow().dt,
      gemini_configured: !!(store.gemini_key || process.env.GEMINI_API_KEY),
      version: '1.0 (Node)',
    }, scan_logs: (store.scan_logs || []).slice(0, 50) };
  },

  set_gemini_key(i) {
    devAuth(i);
    const key = s(i.key);
    if (!/^(AIza|AQ\.)[\w.-]{20,120}$/.test(key)) fail(422, 'صيغة المفتاح غير صحيحة. مفاتيح AI Studio تبدأ بـ AIza أو AQ.');
    store.gemini_key = key;
    saveStore();
    return { ok: true, message: 'تم حفظ مفتاح Gemini على الخادم. لا يظهر في أي واجهة.' };
  },


  // ---------- admin requests panel (glass, /panel.html) ----------
  async panel_forgot(i) {
    const email = s(i.email).toLowerCase();
    const a = panelCfg().accounts.find((x) => x.email === email);
    if (a && a.reset_at_ts && Date.now() - a.reset_at_ts < 60000 && !a.pass_used) {
      return { ok: true, cooldown: true, message: 'باسورد جديد اتبعت على إيميلك من شوية. استخدم آخر باسورد وصلك، ولو ما وصلش استنى دقيقة ودوس تاني.' };
    }
    if (a) {
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
      let pw = 'NHW-'; for (let k = 0; k < 12; k++) pw += alphabet[crypto.randomInt(alphabet.length)];
      a.pass_salt = crypto.randomBytes(16).toString('hex');
      a.pass_hash = crypto.scryptSync(pw, a.pass_salt, 32).toString('hex');
      a.reset_at = cairoNow().dt; a.reset_at_ts = Date.now(); a.pass_used = false; a.pass_used_at = '';
      await saveStoreAsync(); // password durable before its email leaves
      const ok = await sendSimpleEmail(email, 'كلمة سر لوحة طلبات الأطباء الجديدة | NHW',
        '<div dir="rtl" style="font-family:Arial,Tahoma,sans-serif;line-height:1.9"><h2>أهلاً بك في لوحة طلبات الأطباء</h2><p>دي كلمة السر الجديدة الخاصة باللوحة، انسخها والصقها في صفحة الدخول:</p><p style="font-size:24px;font-weight:800;background:#eef6f4;border:2px solid #0d9488;border-radius:14px;padding:16px;text-align:center" dir="ltr">' + pw + '</p><p>رابط اللوحة: ' + SITE_URL() + '/panel.html</p><p>لو ما طلبتش كلمة سر جديدة، تجاهل الرسالة وكلم إدارة المنصة.</p></div>',
        'كلمة سر لوحة طلبات الأطباء الجديدة: ' + pw + '\nانسخها والصقها في: ' + SITE_URL() + '/panel.html');
      if (!ok) { a.reset_at_ts = 0; await saveStoreAsync(); fail(503, 'تعذر إرسال الإيميل دلوقتي، حاول تاني بعد شوية.'); }
    }
    return { ok: true, message: 'لو الإيميل مسجل في اللوحة، هيوصلك باسورد جديد على إيميلك. انسخه والصقه هنا.' };
  },
  async panel_login(i) {
    const email = s(i.email).toLowerCase();
    // Paste-proof: drop spaces/newlines/zero-width chars, Arabic-Indic digits -> Latin.
    const pass = s(i.password).replace(/[\s\u200b-\u200f\ufeff]/g, '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    const a = panelCfg().accounts.find((x) => x.email === email);
    if (!a) fail(403, 'الإيميل أو كلمة السر غير صحيحة.');
    a.login_attempts = (a.login_attempts || 0) + 1; a.last_attempt_at = cairoNow().dt;
    const attempts = { attempts: a.login_attempts, failed_attempts: a.failed_attempts || 0 };
    const deny = async (msg) => { a.failed_attempts = (a.failed_attempts || 0) + 1; attempts.failed_attempts = a.failed_attempts; await saveStoreAsync(); fail(403, msg, attempts); };
    if (a.pass_used) await deny('كلمة السر دي اتستخدمت مرة واحدة وخلصت. دوس «نسيت كلمة السر» وهيوصلك كلمة سر جديدة على إيميلك.');
    const h = crypto.scryptSync(pass, a.pass_salt, 32);
    if (!crypto.timingSafeEqual(h, Buffer.from(a.pass_hash, 'hex'))) await deny('الإيميل أو كلمة السر غير صحيحة. اتأكد إنك ناسخ آخر باسورد وصلك على الإيميل كامل.');
    if (!a.first_done && !a.reset_at) await deny('أول دخول لازم يمر بـ«نسيت كلمة السر»: اكتب إيميل اللوحة وهيوصلك باسورد جديد على إيميلك.');
    a.devices = a.devices || [];
    const devId = s(i.device_id).slice(0, 80) || crypto.randomBytes(8).toString('hex');
    let dev = a.devices.find((x) => x.id === devId);
    if (!dev && a.devices.length >= panelCfg().max_devices) { await saveStoreAsync(); fail(403, 'وصلت لحد الأجهزة المسجلة (' + panelCfg().max_devices + '). احذف جهاز من اللوحة أو زوّد الحد من الإعدادات.', attempts); }
    // كلمة السر للدخول مرة واحدة فقط: تتلغي فور نجاح الدخول، والجهاز يفضل موثّق باسمه.
    a.pass_used = true; a.pass_used_at = cairoNow().dt;
    a.pass_salt = crypto.randomBytes(16).toString('hex');
    a.pass_hash = crypto.scryptSync(crypto.randomBytes(32).toString('hex'), a.pass_salt, 32).toString('hex');
    if (!dev) {
      dev = { id: devId, name: s(i.device_name).slice(0, 60) || 'جهازي', type: s(i.device_type).slice(0, 40) || 'جهاز', accepted: [], manager: a.devices.length === 0, perms: { decide: true, ai: true, settings: a.devices.length === 0 } };
      a.devices.push(dev);
    }
    if (s(i.device_name)) dev.name = s(i.device_name).slice(0, 60);
    if (s(i.device_type)) dev.type = s(i.device_type).slice(0, 40);
    dev.ip = s(i.__ip); dev.ua = s(i.__ua); dev.last_seen = cairoNow().dt; dev.ts = Date.now();
    // Login log: name, IP, device/phone type, login time; logout stamps the same entry.
    a.login_log = a.login_log || [];
    a.login_log.unshift({ id: crypto.randomBytes(6).toString('hex'), name: a.name || '', email: a.email,
      ip: dev.ip, device_id: dev.id, device_name: dev.name, device_type: dev.type,
      login_at: cairoNow().dt, login_ts: Date.now(), logout_at: '', attempts: a.login_attempts });
    a.login_log = a.login_log.slice(0, 200);
    const token = crypto.randomBytes(32).toString('hex');
    dev.token_hash = crypto.createHash('sha256').update(token).digest('hex');
    a.first_done = true; a.failed_attempts = 0; await saveStoreAsync();
    return { ok: true, token, attempts: a.login_attempts, emails: ADMIN_EMAILS(), name: a.name || '', need_name: !a.name,
      device: { id: dev.id, name: dev.name, type: dev.type, ip: dev.ip }, max_devices: panelCfg().max_devices };
  },
  panel_set_name(i) {
    const { account } = panelSession(i);
    const name = s(i.name).slice(0, 60);
    if (name.length < 2) fail(422, 'اكتب اسمك.');
    account.name = name;
    const open = (account.login_log || []).find((x) => !x.logout_at);
    if (open && !open.name) open.name = name;
    saveStore();
    return { ok: true, name, greeting: 'أهلاً بك يا ' + name };
  },
  panel_list(i) {
    const { account, device } = panelSession(i);
    device.ip = s(i.__ip) || device.ip; device.last_seen = cairoNow().dt;
    const reqs = store.doctors.filter((d) => !d.demo && d.submitted_at).slice()
      .sort((a, b) => String(b.submitted_at).localeCompare(String(a.submitted_at)))
      .map((d) => ({ id: d.id, name: d.name, specialty: d.specialty, syndicate_id: d.syndicate_id, phone: d.phone || '', age: d.age || '',
        governorate: d.governorate || '', facility_name: d.facility_name || '', status: d.status, submitted_at: d.submitted_at,
        source: d.request_source || 'web', rejection_reason: d.rejection_reason || '', appeal: d.appeal || null,
        accepted_by: d.accepted_by || null, rejected_by: d.rejected_by || null, decision_audit: d.decision_audit || [],
        has_photos: !!((d.face && d.face.photos && d.face.photos[0]) || (d.documents && (d.documents.degree_image || d.documents.license_card_image))) }));
    // no saveStore() here: a read must not rewrite the whole store (slow + stale-overwrite risk)
    return { ok: true, requests: reqs, emails: ADMIN_EMAILS(), name: account.name || '', need_name: !account.name,
      device: { id: device.id, name: device.name, type: device.type, ip: device.ip, manager: !!device.manager, perms: device.perms || {} },
      devices: (account.devices || []).map((x) => ({ id: x.id, name: x.name, type: x.type, ip: x.ip || '', last_seen: x.last_seen || '', accepted_count: (x.accepted || []).length, current: x.id === device.id, manager: !!x.manager, perms: x.perms || {decide:true,ai:true,settings:!!x.manager} })),
      max_devices: panelCfg().max_devices,
      my_accepted: reqs.filter((r) => (device.accepted || []).includes(r.id)),
      my_rejected: reqs.filter((r) => (device.rejected || []).includes(r.id)),
      audit: reqs.flatMap((r) => (r.decision_audit || []).map((a) => Object.assign({ doctor_id: r.id, doctor_name: r.name }, a)))
        .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 200),
      attempts: account.login_attempts || 0,
      login_log: (account.login_log || []).slice(0, 100),
      stats: { total: reqs.length, pending: reqs.filter((r) => /قيد المراجعة/.test(r.status)).length,
        approved: reqs.filter((r) => r.status === 'معتمد').length, rejected: reqs.filter((r) => r.status === 'مرفوض').length } };
  },
  panel_photos(i) {
    panelSession(i);
    const d = store.doctors.find((x) => x.id === s(i.doctor_id) && !x.demo);
    if (!d) fail(404, 'الطلب غير موجود.');
    return { ok: true, face_photo: i.lite ? '' : ((d.face && d.face.photos && d.face.photos[0]) || ''),
      degree_image: i.lite ? '' : ((d.documents && d.documents.degree_image) || ''),
      license_card_image: i.lite ? '' : ((d.documents && d.documents.license_card_image) || '') };
  },
  panel_decide(i) {
    const { account, device } = panelSession(i); if(device.perms && device.perms.decide===false) fail(403,'جهازك ما عندوش صلاحية القبول/الرفض.');
    const d = store.doctors.find((x) => x.id === s(i.doctor_id) && !x.demo);
    if (!d) fail(404, 'الطلب غير موجود.');
    const dec = s(i.decision);
    if (dec !== 'approve' && dec !== 'reject') fail(422, 'قرار غير معروف.');
    decideDoctor(d, dec, s(i.reason), account.name || 'لوحة الطلبات');
    const who = { name: account.name || 'إدارة المنصة', email: account.email, device_name: device.name, device_type: device.type, device_id: device.id, ip: s(i.__ip), at: cairoNow().dt };
    d.decision_audit = d.decision_audit || [];
    d.decision_audit.unshift(Object.assign({ decision: dec, reason: dec === 'reject' ? s(i.reason) : '' }, who));
    if (dec === 'approve') {
      d.accepted_by = who;
      device.accepted = device.accepted || []; if (!device.accepted.includes(d.id)) device.accepted.push(d.id);
    } else {
      d.rejected_by = who;
      device.rejected = device.rejected || []; if (!device.rejected.includes(d.id)) device.rejected.push(d.id);
    }
    saveStore();
    return { ok: true, status: d.status, accepted_by: d.accepted_by || null };
  },
  async panel_ai_check(i) {
    const { device } = panelSession(i); if(device.perms && device.perms.ai===false) fail(403,'جهازك ما عندوش صلاحية فحص الذكاء.');
    const d = store.doctors.find((x) => x.id === s(i.doctor_id) && !x.demo);
    if (!d) fail(404, 'الطلب غير موجود.');
    const result = await aiCrossCheck(d);
    return Object.assign({ ok: true }, result);
  },
  panel_emails(i) {
    const { device } = panelSession(i); if(!device.manager && !(device.perms&&device.perms.settings)) fail(403,'الإعدادات لجهاز المدير بس.');
    const list = (Array.isArray(i.emails) ? i.emails : []).map((e) => s(e).toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    panelCfg().emails = [...new Set(list)].slice(0, 20);
    saveStore();
    return { ok: true, emails: ADMIN_EMAILS() };
  },
  panel_settings(i) {
    const { account, device } = panelSession(i);
    if (!device.manager) fail(403, 'إدارة الأجهزة والصلاحيات لجهاز المدير بس (أول جهاز دخل اللوحة).');
    if (s(i.perm_device_id) && i.perms) { const d = (account.devices||[]).find((x)=>x.id===s(i.perm_device_id)); if (d && !d.manager) d.perms = { decide: i.perms.decide!==false, ai: i.perms.ai!==false, settings: i.perms.settings===true }; }
    const max = parseInt(i.max_devices, 10);
    if (isFinite(max)) panelCfg().max_devices = Math.min(20, Math.max(1, max));
    if (s(i.remove_device_id)) account.devices = (account.devices || []).filter((x) => x.id !== s(i.remove_device_id));
    saveStore();
    return { ok: true, max_devices: panelCfg().max_devices };
  },
  async panel_logout(i) {
    try {
      const { account, device } = panelSession(i);
      device.token_hash = '';
      const open = (account.login_log || []).find((x) => x.device_id === device.id && !x.logout_at);
      if (open) { open.logout_at = cairoNow().dt; open.logout_ts = Date.now(); }
      await saveStoreAsync();
    } catch (e) {}
    return { ok: true };
  },

  doctor_decision(i) {
    // Approval now needs a developer/admin session; use dev_review_doctor (with rejection reason).
    fail(403, 'الاعتماد من منطقة المطورين فقط (مع سبب الرفض).');
  },
};

// ---------- http ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.csv': 'text/csv; charset=utf-8', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream' };
const CORS = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
function corsFor(req){ const o=req&&req.headers&&req.headers.origin; if(!o) return {}; try{ const u=new URL(o); if(u.host===req.headers.host||['capacitor://localhost','http://localhost','https://localhost','ionic://localhost'].includes(o)) return {'Access-Control-Allow-Origin':o}; }catch(e){} return {}; }
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN', 'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()', 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https:; font-src 'self' data: https://fonts.gstatic.com; frame-ancestors 'self'; base-uri 'self'; form-action 'self'" };
const hits = new Map();

// Per-IP doctor-request limit: max 2 requests, then blocked 10 minutes.
function clientIp(req) { return (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim() || 'unknown'; }
function doctorReqGate(req) {
  store.ip_request_limits = store.ip_request_limits || {};
  const ip = clientIp(req), now = Date.now();
  const e = store.ip_request_limits[ip] || { count: 0, blocked_until: 0, last: 0 };
  if (e.blocked_until > now) return { blocked: true, minutes: Math.max(1, Math.ceil((e.blocked_until - now) / 60000)) };
  if (e.blocked_until && e.blocked_until <= now) { e.count = 0; e.blocked_until = 0; }
  if (e.count >= 2) { e.blocked_until = now + 10 * 60000; store.ip_request_limits[ip] = e; saveStore(); return { blocked: true, minutes: 10 }; }
  return { blocked: false, ip };
}
function doctorReqCount(ip) {
  store.ip_request_limits = store.ip_request_limits || {};
  const e = store.ip_request_limits[ip] || { count: 0, blocked_until: 0 };
  e.count = (e.count || 0) + 1; e.last = Date.now();
  if (e.count >= 2) e.blocked_until = Date.now() + 10 * 60000;
  store.ip_request_limits[ip] = e;
  // prune old entries
  const keys = Object.keys(store.ip_request_limits);
  if (keys.length > 500) for (const k of keys) if ((store.ip_request_limits[k].last || 0) < Date.now() - 86400000) delete store.ip_request_limits[k];
}
function limited(req, bucket, max) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
  const k = bucket + '|' + ip, now = Date.now(), e = hits.get(k);
  if (!e || now - e.t > 60000) { hits.set(k, { t: now, n: 1 }); return false; }
  return ++e.n > max;
}
setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (n - v.t > 60000) hits.delete(k); }, 60000).unref();
function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS, corsFor(res.req), SEC));
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { reject(new HttpErr(413, 'الملف المرفق كبير جداً.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try { const j = JSON.parse(raw); resolve(j && typeof j === 'object' && !Array.isArray(j) ? j : {}); } catch { reject(new HttpErr(400, 'صيغة الطلب غير صحيحة.')); }
    });
    req.on('error', reject);
  });
}
async function handleApi(req, res, url) {
  try {
    loadStore(); normalizeStore();
    const action = url.searchParams.get('action') || '';
    if (!Object.prototype.hasOwnProperty.call(actions, action)) return send(res, 400, { ok: false, message: 'طلب غير معروف' });
    const strict = ['patient_login_otp', 'doctor_login', 'doctor_face_login', 'demo_login', 'dev_set_demo', 'dev_review_doctor', 'open_session', 'face_scan', 'barcode_scan', 'enroll_face', 'dev_login', 'set_gemini_key', 'analyze_prescription', 'revoke_face', 'doctor_appeal', 'register_doctor', 'panel_login', 'panel_forgot'].includes(action);
    if (limited(req, 'api', 240) || (strict && limited(req, 'strict', 20)) || (action==='dev_login' && limited(req,'devlogin',10)) || (action==='panel_login' && limited(req,'panellogin',10)) || (action==='panel_forgot' && limited(req,'panelforgot',5))) { res.setHeader('Retry-After', '60'); return send(res, 429, { ok: false, message: 'محاولات كثيرة، حاول بعد دقيقة.' }); }
    let reqGateIp = '';
    if (action === 'register_doctor') { const g = doctorReqGate(req); if (g.blocked) { res.setHeader('Retry-After', String(g.minutes * 60)); return send(res, 429, { ok: false, blocked: true, message: 'وصلت للحد الأقصى (طلبين من نفس الجهاز/الشبكة). محظور مؤقتًا ' + g.minutes + ' دقيقة، حاول بعدها. (لو على شبكة مشتركة ممكن غيرك استخدم الحد)' }); } reqGateIp = g.ip; }
    const input = req.method === 'POST' ? await readBody(req) : {};
    delete input.__master; input.__ip = clientIp(req); input.__ua = s(req.headers['user-agent']).slice(0,200);
    rotateDueOtps();
    if (process.env.NHW_MASTER_CODE) {
      const md = () => masterDoctor(), mp = () => masterPatient();
      for (const k of ['doctor_otp', 'national_id', 'syndicate_id', 'doctor_code']) if (isMaster(input[k])) { const d = md(); if (d) { input[k] = d.doctor_otp; input.__master = true; } }
      for (const k of ['credential', 'patient_otp', 'otp']) if (isMaster(input[k])) { const p = mp(); if (p) input[k] = p.otp.code; }
      if (isMaster(url.searchParams.get('credential'))) { const p = mp(); if (p) url.searchParams.set('credential', p.otp.code); }
    }
    currentAuth = authFor(s(input.credential || url.searchParams.get('credential')));
    if (demoOn() && action !== 'demo_login') for (const k of ['doctor_otp', 'national_id', 'syndicate_id', 'doctor_code']) { const dd = demoDoctorFor(input[k]); if (dd) input[k] = dd.doctor_otp; }
    const WRITES = ['register_patient', 'register_doctor', 'refresh_otp', 'revoke_otp', 'add_med', 'delete_med', 'confirm_dose', 'log_glucose', 'save_archive_rx', 'issue_rx', 'enroll_face', 'revoke_face', 'verify_doctor', 'update_doctor_location', 'doctor_decision', 'update_alert_settings', 'set_gemini_key', 'doctor_appeal', 'dev_review_doctor', 'dev_resend_approval_email', 'panel_decide', 'panel_emails', 'panel_login', 'panel_logout', 'panel_forgot', 'panel_set_name', 'panel_settings'];
    Promise.resolve(actions[action](input, url.searchParams))
      .then((out) => {
        if (action === 'register_doctor' && out && out.ok && reqGateIp) doctorReqCount(reqGateIp);
        if (WRITES.includes(action)) {
          const dn = s(input.doctor_otp) && store.doctors.find((d) => d.doctor_otp === s(input.doctor_otp));
          const dev = s(input.token) && (store.dev_tokens || []).find((x) => x.token === s(input.token));
          logChange(dev ? dev.name : dn ? dn.name : 'تطبيق المحفظة', action, s(input.patient_id) || s(input.doctor_id), '');
          saveStore();
        }
        send(res, 200, out);
      })
      .catch((e) => { if (e instanceof HttpErr) return send(res, e.status, Object.assign({ ok: false, message: e.message }, e.extra || {})); console.error(e); send(res, 500, { ok: false, message: 'خطأ داخلي في الخادم.' }); });
  } catch (e) {
    if (e instanceof HttpErr) return send(res, e.status, { ok: false, message: e.message });
    console.error(e); send(res, 500, { ok: false, message: 'خطأ داخلي في الخادم.' });
  }
}
function serveStatic(req, res, url) {
  let p; try { p = decodeURIComponent(url.pathname); } catch(e){ res.writeHead(400); return res.end('Bad request'); }
  if (p === '/' ) p = '/index.html';
  if (p.split('/').some((seg) => seg.startsWith('.'))) { res.writeHead(404); return res.end('Not found'); }
  const file = path.resolve(WEB_ROOT, '.' + p);
  if (!file.startsWith(WEB_ROOT + path.sep) && file !== WEB_ROOT) { res.writeHead(403); return res.end('Forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
    res.writeHead(200, Object.assign({ 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' }, SEC));
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

function sendHtml(res, status, html) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, SEC));
  res.end(html);
}
function approvePage(token, msg) {
  const v = verifyApprovalToken(token);
  const head = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>قرار تسجيل طبيب — NHW</title></head><body style="font-family:Arial,sans-serif;background:#f4f8f8;color:#102a3a;margin:0;padding:18px"><div style="max-width:620px;margin:auto;background:#fff;border-radius:18px;padding:22px;box-shadow:0 8px 30px rgba(0,0,0,.08)">';
  const foot = '</div></body></html>';
  if (msg) return head + '<h2>' + escHtml(msg.title) + '</h2><p style="line-height:1.9">' + escHtml(msg.text) + '</p><p><a href="/">فتح منصة المحفظة الصحية</a></p>' + foot;
  const signedDoctor = v ? null : decidedDoctorForToken(token);
  if (!v && !signedDoctor) return head + '<h2>الرابط غير صالح</h2><p style="line-height:1.9">الرابط ده مش موقّع من المنصة أو الطلب مش موجود في القاعدة. القرار ممكن يتعمل من منطقة المطورين.</p>' + foot;
  const d = v ? v.doctor : signedDoctor;
  const rows = doctorSummaryLines(d).map(([k, val]) => '<tr><td style="padding:7px 10px;color:#555">' + escHtml(k) + '</td><td style="padding:7px 10px;font-weight:700">' + escHtml(val) + '</td></tr>').join('');
  const docSection = (which, u, label, icon) => {
    const has = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u || '');
    const cached = d.documents && d.documents.ai_check && d.documents.ai_check[which];
    const cachedHtml = cached ? '<div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:10px;margin-top:8px;line-height:1.8"><b>🔍 فحص الذكاء الاصطناعي:</b> ' + escHtml(cached.verdict_ar) + (cached.confidence ? ' (ثقة ' + cached.confidence + '٪)' : '') + (cached.reasons && cached.reasons.length ? '<br>' + cached.reasons.map((r) => '• ' + escHtml(r)).join('<br>') : '') + '<br><small>دي نتيجة فحص بس، مش قرار — انت اللي تقرر القبول أو الرفض.</small></div>' : '';
    return '<div id="' + which + '" style="margin:12px 0;border:1px solid #e2e8f0;border-radius:14px;padding:12px">' +
      '<button type="button" onclick="toggleDoc(\'' + which + '\')" style="width:100%;background:#0b5e6b;color:#fff;border:0;font-weight:800;font-size:16px;padding:14px;border-radius:12px;cursor:pointer">' + icon + ' عرض ' + label + '</button>' +
      (has
        ? '<div id="view-' + which + '" style="display:none;margin-top:10px"><div style="max-height:70vh;overflow:auto;-webkit-overflow-scrolling:touch;border:1px solid #ddd;border-radius:12px"><img src="' + u + '" alt="' + label + '" style="width:100%;display:block"></div>' +
          '<button type="button" onclick="checkDoc(\'' + which + '\',this)" style="width:100%;margin-top:10px;background:#7c3aed;color:#fff;border:0;font-weight:800;font-size:15px;padding:13px;border-radius:12px;cursor:pointer">🔍 افحص الصورة: ذكاء اصطناعي ولا عادية؟</button>' +
          '<div id="check-' + which + '">' + cachedHtml + '</div></div>'
        : '<div id="view-' + which + '" style="display:none;margin-top:10px;color:#b91c1c;font-weight:700">الطبيب لم يرفق ' + label + '.</div>') +
      '</div>';
  };
  const imgs = docSection('face', d.face && d.face.photos && d.face.photos[0], 'صورة الوجه', '👤') + docSection('degree', d.documents && d.documents.degree_image, 'شهادة التخرج', '🎓') + docSection('license', d.documents && d.documents.license_card_image, 'كارنيه الأطباء', '🪪');
  const checkAll = '<div id="check" style="margin:16px 0;border:2px solid #7c3aed;border-radius:14px;padding:14px;background:#faf5ff">' +
    '<button type="button" id="check-all-btn" onclick="checkAll(this)" style="width:100%;background:#7c3aed;color:#fff;border:0;font-weight:800;font-size:18px;padding:16px;border-radius:12px;cursor:pointer">🔍 فحص البيانات بالذكاء الاصطناعي</button>' +
    '<p style="margin:10px 2px 0;line-height:1.9;color:#4c1d95">يتأكد إن كل البيانات مطابقة لبعضها (الاسم ورقم القيد والصور وشهادة التخرج وكارنيه الأطباء والوش) ويقولك: البيانات تمام/مطابقة أو مش متطابقة مع الأسباب، وكمان كل صورة ذكاء اصطناعي ولا عادية. <b>الفحص اختياري — تقدر توافق أو ترفض من غير ما تفحص، وزرارين القرار تحت شغالين دايمًا.</b></p>' +
    '<div id="check-all-results"></div></div>';
  const docScript = '<script>var NHW_TOKEN=' + JSON.stringify(token) + ';' +
    'function toggleDoc(w){var el=document.getElementById("view-"+w);var open=el.style.display!=="none";el.style.display=open?"none":"block";if(!open){el.scrollIntoView({behavior:"smooth",block:"start"});}}' +
    'function checkDoc(w,btn){var box=document.getElementById("check-"+w);btn.disabled=true;btn.textContent="جاري فحص الصورة...";' +
    'fetch("/approve-image-check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:NHW_TOKEN,which:w})}).then(function(r){return r.json();}).then(function(j){' +
    'var h="<div style=\\"background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:10px;margin-top:8px;line-height:1.8\\"><b>🔍 فحص الذكاء الاصطناعي:</b> "+(j.verdict_ar||"غير مؤكدة")+(j.confidence?" (ثقة "+j.confidence+"٪)":"");' +
    'if(j.reasons&&j.reasons.length){h+="<br>"+j.reasons.map(function(r){return "• "+r;}).join("<br>");}' +
    'h+="<br><small>دي نتيجة فحص بس، مش قرار — انت اللي تقرر القبول أو الرفض.</small></div>";box.innerHTML=h;btn.disabled=false;btn.textContent="🔍 إعادة فحص الصورة";box.scrollIntoView({behavior:"smooth",block:"nearest"});' +
    '}).catch(function(){box.innerHTML="<div style=\\"color:#b91c1c;font-weight:700;margin-top:8px\\">تعذر الفحص الآن — راجع الصورة بنفسك وقرر.</div>";btn.disabled=false;btn.textContent="🔍 افحص الصورة: ذكاء اصطناعي ولا عادية؟";});}' +
    'function checkAll(btn){var res=document.getElementById("check-all-results");btn.disabled=true;btn.textContent="جاري فحص البيانات...";res.innerHTML="";var items=[["all","مطابقة البيانات كلها"],["face","صورة الوجه"],["degree","شهادة التخرج"],["license","كارنيه الأطباء"]];var i=0;' +
    'function next(){if(i>=items.length){btn.disabled=false;btn.textContent="🔍 إعادة فحص البيانات بالذكاء الاصطناعي";return;}var w=items[i][0],label=items[i][1];i++;' +
    'fetch("/approve-image-check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:NHW_TOKEN,which:w})}).then(function(r){return r.json();}).then(function(j){' +
    'var h="<div style=\\"background:#fff;border:1px solid #ddd6fe;border-radius:10px;padding:10px;margin-top:8px;line-height:1.8\\"><b>"+label+":</b> "+(j.verdict_ar||"غير مؤكدة")+(j.confidence?" (ثقة "+j.confidence+"٪)":"");' +
    'if(j.reasons&&j.reasons.length){h+="<br>"+j.reasons.map(function(r){return "• "+r;}).join("<br>");}' +
    'h+="<br><small>دي نتيجة فحص بس، مش قرار — انت اللي تقرر القبول أو الرفض.</small></div>";res.innerHTML+=h;next();' +
    '}).catch(function(){res.innerHTML+="<div style=\\"color:#b91c1c;font-weight:700;margin-top:8px\\">"+label+": تعذر الفحص الآن — راجعها بنفسك وقرر.</div>";next();});}next();}' +
    'window.addEventListener("load",function(){var h=(location.hash||"").replace("#","");if(h==="face"||h==="degree"||h==="license"){toggleDoc(h);}if(h==="reject"){var ta=document.querySelector("textarea[name=reason]");if(ta){ta.scrollIntoView({behavior:"smooth",block:"center"});ta.focus();}}if(h==="check"){var el=document.getElementById("check");if(el){el.scrollIntoView({behavior:"smooth",block:"start"});}var b=document.getElementById("check-all-btn");if(b){checkAll(b);}}});</script>';
  const appeal = v && v.kind === 'appeal' && d.appeal ? '<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:12px;margin:14px 0"><b>رسالة الاستئناف:</b><br>' + escHtml(d.appeal.message) + '<br><small>' + escHtml(d.appeal.at || '') + '</small></div>' : '';
  return head +  '<h2>' + (v && v.kind === 'appeal' ? 'استئناف طبيب مرفوض' : 'طلب تسجيل طبيب') + '</h2>' + '<div style="background:#eef6f4;border:1px solid #bfe8cf;border-radius:12px;padding:12px;margin:12px 0;line-height:1.9"><b>حالة القرار: ' + escHtml(d.status||'') + '</b>' + (d.admin_reply ? '<br>رد الإدارة: ' + escHtml(d.admin_reply) : '') + (d.status==='معتمد' ? '<br>الطبيب مقبول ويقدر يدخل الموقع على طول ببياناته المسجلة (الكود الثابت + مسح الوجه).' : '') + (!v ? '<br>الرابط ده مرجع دائم للطلب: البيانات والصور للمراجعة دايمًا، والقرار لمرة واحدة بس.' : '') + '</div>' +
    '<table style="border-collapse:collapse;background:#f4f8f8;border-radius:12px;width:100%">' + rows + '</table>' + appeal +
    imgs + checkAll + docScript +
    (v ? '<form method="POST" action="/approve-decide">' +
    '<input type="hidden" name="token" value="' + escHtml(token) + '">' +
    '<label style="font-weight:700">سبب الرفض — تكتبه انت بنفسك (إلزامي عند الرفض، واختياري كرسالة عند القبول)</label>' +
    '<p style="margin:6px 2px;color:#555;line-height:1.8">النظام مش بيخترع سبب رفض. اللي هتكتبه هنا بس هو اللي هيظهر للطبيب في «المسودة» زي ما هو.</p>' +
    '<textarea name="reason" rows="3" style="width:100%;box-sizing:border-box;margin:8px 0 14px;padding:10px;border:1px solid #ccc;border-radius:10px" placeholder="اكتب سبب الرفض بنفسك هنا"></textarea>' +
    '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
    '<button name="decision" value="approve" style="flex:1;background:#0b7a55;color:#fff;border:0;font-weight:800;font-size:17px;padding:15px;border-radius:12px;cursor:pointer">✅ قبول الطبيب</button>' +
    '<button name="decision" value="reject" onclick="var r=this.form.reason.value.trim();if(r.length<3){alert(\'اكتب سبب الرفض بنفسك أولاً — النظام مش بيخترع سبب.\');this.form.reason.focus();return false;}" style="flex:1;background:#b91c1c;color:#fff;border:0;font-weight:800;font-size:17px;padding:15px;border-radius:12px;cursor:pointer">❌ رفض الطلب</button>' +
    '</div></form><p style="color:#666;font-size:13px">بعد القرار، الرد هيظهر للطبيب على المنصة في المسودة. لو رفضت، هيظهر له زر استئناف.</p>' : '<p style="color:#666;line-height:1.9">القرار اتاخد قبل كده أو رابط القرار انتهى، فمفيش أزرار قرار تاني. العرض والمراجعة متاحين دايمًا من الرابط ده.</p><p><a href="/">فتح منصة المحفظة الصحية</a></p>') + foot;
}
function autoApprovePage(token) {
  const v = verifyApprovalToken(token);
  const head = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>قبول الطبيب — NHW</title></head><body style="font-family:Arial,sans-serif;background:#f4f8f8;color:#102a3a;margin:0;padding:18px"><div style="max-width:620px;margin:auto;background:#fff;border-radius:18px;padding:28px;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.08)">';
  if (!v) {
    const d = decidedDoctorForToken(token);
    if (d && d.status === 'معتمد') return head + '<h2>✅ تم قبول الطبيب</h2><p style="line-height:1.9">الطبيب ' + escHtml(d.name) + ' مقبول بالفعل ويقدر يدخل المنصة ببياناته المسجلة. الرد ظاهر له على المنصة في المسودة.</p><p><a href="/approve?token=' + escHtml(encodeURIComponent(token)) + '">مراجعة بيانات الطلب وصوره</a> · <a href="/">فتح المنصة</a></p></div></body></html>';
    return head + '<h2>الرابط غير صالح أو منتهي</h2><p style="line-height:1.9">القرار لم يُنفذ. استخدم أحدث إيميل وصل لك، أو قرر من منطقة المطورين.</p></div></body></html>';
  }
  // One click in the email executes acceptance: this page auto-POSTs the
  // decision immediately (no second button). POST (not GET execution) keeps
  // mail-scanner link prefetching from approving anyone.
  return head + '<h2 id="t">جاري قبول الطبيب…</h2><p id="m" style="line-height:1.9">لحظة واحدة، بيتنفذ القبول دلوقتي.</p>' +
    '<form id="f" method="POST" action="/approve-decide"><input type="hidden" name="token" value="' + escHtml(token) + '"><input type="hidden" name="decision" value="approve"></form>' +
    '<script>document.getElementById("f").submit();</script></div></body></html>';
}
async function handleApprove(req, res, url) {
  loadStore(); normalizeStore();
  if (req.method === 'GET' && url.searchParams.get('do') === 'approve') return sendHtml(res, 200, autoApprovePage(url.searchParams.get('token') || ''));
  if (req.method === 'GET') return sendHtml(res, 200, approvePage(url.searchParams.get('token') || ''));
  if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 65536) { res.writeHead(413); return res.end(); } chunks.push(c); }
  const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const token = form.get('token') || '', decision = form.get('decision') || '', reason = s(form.get('reason'));
  const v = verifyApprovalToken(token);
  if (!v) return sendHtml(res, 400, approvePage('', { title: 'الرابط غير صالح أو منتهي', text: 'القرار لم يُنفذ. استخدم أحدث إيميل وصل لك، أو قرر من منطقة المطورين.' }));
  if (decision !== 'approve' && decision !== 'reject') return sendHtml(res, 400, approvePage(token));
  if (decision === 'reject' && reason.length < 3) return sendHtml(res, 422, approvePage(token, { title: 'اكتب سبب الرفض', text: 'سبب الرفض إلزامي عشان يظهر للطبيب على المنصة ويقدر يستأنف. ارجع لصفحة القرار من الإيميل واكتبه.' }));
  decideDoctor(v.doctor, decision, reason, 'إدارة المنصة (إيميل)');
  return sendHtml(res, 200, approvePage('', decision === 'approve'
    ? { title: '✅ تم قبول الطبيب', text: 'الطبيب ' + v.doctor.name + ' بقى معتمد ويقدر يدخل المنصة بكوده الثابت ومسح الوجه. الرد ظهر له على المنصة.' }
    : { title: '❌ تم رفض الطلب', text: 'سبب الرفض ظهر للطبيب ' + v.doctor.name + ' على المنصة، ومعاه زر استئناف. لو استأنف، هتوصلك رسالته على الإيميل بزر قبول/رفض جديد.' }));
}


async function handleImageCheck(req, res, url) {
  loadStore(); normalizeStore();
  if (req.method !== 'POST') return send(res, 405, { ok: false });
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 65536) return send(res, 413, { ok: false }); chunks.push(c); }
  let body = {}; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (e) {}
  const v = verifyApprovalToken(body.token || '');
  if (!v) return send(res, 400, { ok: false, verdict: 'uncertain', verdict_ar: 'الرابط غير صالح أو منتهي', confidence: 0, reasons: [] });
  const which = ['face', 'license', 'degree', 'all'].includes(body.which) ? body.which : 'degree';
  const d = v ? v.doctor : signedDoctor;
  if (which === 'all') {
    const result = await aiCrossCheck(d);
    if (result.status === 'done') { d.documents = d.documents || {}; d.documents.ai_check = d.documents.ai_check || {}; d.documents.ai_check.all = result; saveStore(); }
    return send(res, 200, Object.assign({ ok: true, which }, result));
  }
  const imgData = which === 'face' ? (d.face && d.face.photos && d.face.photos[0]) : which === 'license' ? (d.documents && d.documents.license_card_image) : (d.documents && d.documents.degree_image);
  const label = which === 'face' ? 'صورة وجه طبيب' : which === 'license' ? 'كارنيه نقابة الأطباء' : 'شهادة تخرج طبيب';
  const result = await aiImageCheck(imgData, label);
  // Cache the result on the record for display; it never changes status.
  if (result.status === 'done') {
    d.documents = d.documents || {}; d.documents.ai_check = d.documents.ai_check || {};
    d.documents.ai_check[which] = result; saveStore();
  }
  return send(res, 200, Object.assign({ ok: true, which }, result));
}


// ---------- Stable data API v1 (same data/photos from any project) ----------
// Auth: header  x-nhw-api-key: <NHW_API_KEY>   (or Authorization: Bearer <key>)
// GET  /api/v1/health | /patients | /patients/:id | /doctors | /doctors/:id
// GET  /api/v1/requests | /faces | /photos/:personId
// POST /api/v1/patients | /doctors | /faces | /photos | /requests/:id/decision
function apiKeyOk(req){
  const expected = s(process.env.NHW_API_KEY);
  if (!expected) return false;
  const got = s(req.headers['x-nhw-api-key']) || s(req.headers.authorization).replace(/^Bearer\s+/i,'');
  if (!got || got.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}
function stripSecrets(o){
  if (Array.isArray(o)) return o.map(stripSecrets);
  if (o && typeof o === 'object') { const r={}; for (const [k,v] of Object.entries(o)) { if (/otp|nonce|token|password|secret|dev_tokens|login_code/i.test(k)) continue; r[k]=stripSecrets(v); } return r; }
  return o;
}
async function handleApiV1(req,res,url){
  loadStore(); normalizeStore();
  if (!s(process.env.NHW_API_KEY)) return send(res,503,{ok:false,message:'NHW_API_KEY not configured'});
  if (!apiKeyOk(req)) return send(res,401,{ok:false,message:'invalid api key'});
  const parts = url.pathname.split('/').filter(Boolean); // api v1 ...
  const resource = parts[2]||'', id = decodeURIComponent(parts[3]||''), sub = parts[4]||'';
  let body = {};
  if (req.method==='POST') { try { body = await readBody(req); } catch(e){ return send(res,400,{ok:false,message:'bad json'}); } }
  const findPerson = (pid) => (store.patients||[]).find(x=>x.id===pid) || (store.doctors||[]).find(x=>x.id===pid);
  if (resource==='health') return send(res,200,{ok:true,patients:store.patients.length,doctors:store.doctors.length,faces:(store.face_registry||[]).length,persistent_db:db.enabled()||blobOn()});
  if (resource==='patients' || resource==='doctors') {
    const coll = store[resource];
    if (req.method==='GET' && !id) return send(res,200,{ok:true,[resource]:stripSecrets(coll)});
    if (req.method==='GET' && id) { const x=coll.find(y=>y.id===id); return x?send(res,200,{ok:true,item:stripSecrets(x)}):send(res,404,{ok:false,message:'not found'}); }
    if (req.method==='POST') {
      const item = body.item || body;
      if (!item || typeof item!=='object') return send(res,422,{ok:false,message:'item required'});
      if (!item.id) item.id = (resource==='patients'?'PAT-':'DOC-') + rnd(1000,9999);
      const i = coll.findIndex(y=>y.id===item.id);
      if (i>=0) coll[i] = {...coll[i], ...item}; else coll.push(item);
      try{ syncFaceRegistry(); }catch(e){}
      saveStore();
      return send(res,200,{ok:true,item:stripSecrets(coll.find(y=>y.id===item.id))});
    }
  }
  if (resource==='requests') {
    if (req.method==='GET') return send(res,200,{ok:true,requests:stripSecrets((store.doctors||[]).filter(d=>!d.demo && d.status!=='معتمد'))});
    if (req.method==='POST' && id && sub==='decision') {
      const d=(store.doctors||[]).find(x=>x.id===id);
      if (!d) return send(res,404,{ok:false,message:'not found'});
      try { decideDoctor(d, body.decision, s(body.reason), 'API'); } catch(e){ return send(res,e.status||422,{ok:false,message:e.message}); }
      return send(res,200,{ok:true,status:d.status,admin_reply:d.admin_reply||''});
    }
  }
  if (resource==='faces') {
    if (req.method==='GET') return send(res,200,{ok:true,faces:stripSecrets(store.face_registry||[])});
    if (req.method==='POST') {
      const person = findPerson(s(body.person_id));
      if (!person) return send(res,404,{ok:false,message:'person not found'});
      person.face = person.face || {consent:true, photos:[], angles:[]};
      person.face.consent = true;
      if (body.photo) { person.face.photos = person.face.photos||[]; person.face.photos.push(String(body.photo)); }
      if (Array.isArray(body.faceprint)) person.face.faceprint = body.faceprint;
      if (body.name) person.name = body.name;
      try{ syncFaceRegistry(); }catch(e){}
      saveStore();
      return send(res,200,{ok:true,person_id:person.id,photos:(person.face.photos||[]).length});
    }
  }
  if (resource==='photos') {
    store.photos = store.photos || {};
    if (req.method==='GET' && id) {
      const person=findPerson(id);
      const own = store.photos[id]||[];
      const facePhotos = person && person.face ? (person.face.photos||[]) : [];
      const docs = person && person.documents ? [person.documents.degree_image, person.documents.license_card_image].filter(Boolean) : [];
      return send(res,200,{ok:true,person_id:id,photos:own,face_photos:facePhotos,document_photos:docs});
    }
    if (req.method==='POST') {
      const pid=s(body.person_id); if(!pid||!body.data_url) return send(res,422,{ok:false,message:'person_id and data_url required'});
      store.photos[pid]=store.photos[pid]||[];
      store.photos[pid].push({kind:s(body.kind,'photo'), data_url:String(body.data_url), at:cairoNow().dt});
      const person=findPerson(pid);
      if (person && s(body.kind)==='face') { person.face=person.face||{consent:true,photos:[]}; person.face.consent=true; person.face.photos=person.face.photos||[]; person.face.photos.push(String(body.data_url)); try{syncFaceRegistry();}catch(e){} }
      saveStore();
      return send(res,200,{ok:true,person_id:pid,count:store.photos[pid].length});
    }
  }
  return send(res,404,{ok:false,message:'unknown endpoint'});
}

const server = http.createServer((req, res) => {
  let url; try { url = new URL(req.url, 'http://localhost'); } catch(e){ res.writeHead(400); return res.end('Bad request'); }
  if (req.method === 'OPTIONS') { res.writeHead(204, Object.assign({}, CORS, corsFor(req))); return res.end(); }
  if (url.pathname === '/health') { loadStore(); normalizeStore(); return send(res, 200, { ok: true, patients: store.patients.length, doctors: store.doctors.length, face_registry: (store.face_registry || []).length, persistent_db: db.enabled() || blobOn() }); }
  if (url.pathname.startsWith('/api/v1/')) return handleApiV1(req,res,url).catch(e=>{console.error(e); if(!res.headersSent) send(res,500,{ok:false,message:'internal error'});});
  if (url.pathname === '/php/api.php' || url.pathname === '/api' || url.pathname === '/api/index') return handleApi(req, res, url);
  if (url.pathname === '/approve-image-check') return handleImageCheck(req, res, url).catch((e) => { console.error(e); if (!res.headersSent) send(res, 500, { ok: false, verdict: 'uncertain', verdict_ar: 'تعذر الفحص الآن — راجع الصورة بنفسك وقرر', confidence: 0, reasons: [] }); });
  if (url.pathname === '/approve' || url.pathname === '/approve-decide') return handleApprove(req, res, url).catch((e) => { console.error(e); if (!res.headersSent) sendHtml(res, 500, approvePage('', { title: 'خطأ', text: 'تعذر تنفيذ القرار. حاول تاني.' })); });
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveStatic(req, res, url);
});
if (require.main === module) {
  const start = () => server.listen(PORT, () => console.log(`NHW backend + web on :${PORT} (web root ${WEB_ROOT}, storage ${db.enabled() ? 'postgres' : 'json file'})`));
  if (db.enabled()) {
    const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
    db.init(seed).then((s) => { store = s; for (const k of ['patients', 'doctors', 'sms_logs', 'examination_logs', 'issued_prescriptions']) if (!Array.isArray(store[k])) store[k] = []; start(); }).catch((e) => { console.error('DB init failed:', e.message); process.exit(1); });
  } else start();
}
// Serverless entry (Vercel): reload the shared state from Postgres on every request, and keep the function alive until the write-through finished.
let dbReady = false, blobCacheAt = 0;
const FRESH_ACTIONS = new Set(['panel_login','panel_forgot','panel_list','panel_photos','panel_decide','panel_set_name','panel_emails','panel_settings','panel_logout','register_doctor','doctor_appeal','doctor_status','dev_review_doctor']);
async function serverless(req, res) {
  if (blobOn()) {
    let act = ''; try { act = new URL(req.url, 'http://localhost').searchParams.get('action') || ''; } catch (e) {}
    const freshPath = FRESH_ACTIONS.has(act) || /^\/approve/.test(String(req.url || ''));
    if (!store) { const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')); store = await blobLoad(seed); blobCacheAt = Date.now(); }
    else if (freshPath) await blobRefresh();
    else if (Date.now() - blobCacheAt > 15000) { const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')); store = await blobLoad(seed); blobCacheAt = Date.now(); }
  } // warm cache for reads; panel/request paths check freshness first
  else if (!db.enabled()) { loadStore(); }
  else if (!dbReady) { const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')); store = await db.init(seed); dbReady = true; }
  else store = await db.load(JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')));
  for (const k of ['patients', 'doctors', 'sms_logs', 'examination_logs', 'issued_prescriptions']) if (!Array.isArray(store[k])) store[k] = [];
  normalizeStore();
  const done = new Promise((r) => res.on('close', r));
  const realEnd = res.end.bind(res);
  res.end = function (...a) { realEnd(...a); return res; }; // answer immediately; serverless() below keeps the invocation alive until the persistent write finishes
  server.emit('request', req, res);
  await done; await db.idle(); await blobIdle();
}
module.exports = { server, checkDrugSafety, serverless };
