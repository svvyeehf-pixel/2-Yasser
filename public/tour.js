/* tour.js — «طريقة الاستخدام» من جوه صفحات التطبيق الحقيقية.
   - اختيار الدور ينقلك لصفحة المريض/الطبيب الحقيقية كضيف للعرض فقط
     (بدون تسجيل دخول وبدون صلاحيات: الصفحة مقفولة للتفاعل أثناء الشرح).
   - كل خطوة تفتح التاب/القسم الحقيقي في الصفحة وتبرزه، والدكتور يشرح
     بصوت عبد الله من كارت صغير تحت.
   - يدوي فقط: الصوت لما يخلص يقف مكانه، والمستخدم يدوس «التالي» عشان يكمل.
   - لما الشرح يخلص (أو تخطي) يخرج لقائمة تسجيل الدخول في الرئيسية. */
(function () {
  'use strict';
  var $ = function (q) { return document.querySelector(q); };
  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (page === '') page = 'index.html';

  var A = {
    welcome:{a:'assets/abdullah-greeting.mp3',d:'أهلاً بك أيها المستخدم، اختر ماذا تريد أن أشرح لك.'},
    wallet:{a:'assets/adeeb-step2.mp3',d:'في محفظة المريض تجد أدويتك ومواعيدها وقياسات السكر وسجلّك الصحي، كلها منظمة في مكان واحد آمن.'},
    dual:{a:'assets/adeeb-step3.mp3',d:'لا يطّلع أي طبيب على بياناتك إلا بموافقتك المزدوجة: رمز تحقق لك، ورمز آخر للطبيب.'},
    emergency:{a:'assets/adeeb-step4.mp3',d:'عند الطوارئ، يمسح المسعف رمزك فيصل فورًا إلى المعلومات الحيوية التي قد تنقذ حياتك.'},
    app:{a:'assets/adeeb-step5.mp3',d:'حمّل تطبيق الهاتف لمتابعة أدويتك وقياساتك وتنبيهاتك الصحية أينما كنت، بسهولة وأمان.'},
    doctor:{a:'assets/adeeb-step7.mp3',d:'من قائمة الطبيب تابع مرضاك ومواعيدهم وملفاتهم الصحية من مكان واحد.'},
    services:{a:'assets/adeeb-step8.mp3',d:'في قسم الخدمات احجز فحصك أو استشارتك واختر الموعد المناسب لك بسهولة.'},
    verify:{a:'assets/adeeb-step9.mp3',d:'تحقق من هوية طبيبك واعتماده قبل مشاركة بياناتك الصحية معه.'},
    approved:{a:'assets/adeeb-step10.mp3',d:'الأطباء المعتمدون موثوقون، اختر طبيبك وابدأ متابعتك بأمان.'},
    side:{a:'assets/adeeb-step11.mp3',d:'من القائمة الجانبية غيّر حجم الخط واللغة بما يناسبك.'},
    scanner:{a:'assets/adeeb-step12.mp3',d:'امسح رمز الاستجابة السريعة بالماسح للوصول إلى ملفك أو طبيبك بسرعة.'},
    assistant:{a:'assets/adeeb-step13.mp3',d:'اسأل المساعد الذكي عن أدويتك وقياساتك، وسيجيبك بلغة بسيطة وواضحة.'},
    end:{a:'assets/adeeb-step14.mp3',d:'شكرًا لاستخدامك المحفظة الصحية القومية، صحتك أمانة ونحن معك دائمًا.'}
  };

  /* English tour text: switching the site language to English translates the tour too */
  var EN_WHO={'للمريض':'For the patient','للطبيب':'For the doctor','للطبيب والمسعف':'For doctor & paramedic','للجميع':'For everyone','الختام':'Finish'};
  var EN={
   'أهلًا بيك كمريض':['Welcome, patient','Welcome, patient, to the National Health Wallet. This is your menu from inside as a view-only guest, with no sign-in and no permissions, and we will explain every field step by step.'],
   'أهلًا بيك كدكتور':['Welcome, doctor','Welcome, doctor, to the National Health Wallet. This is your menu from inside as a view-only guest, with no sign-in and no permissions, and we will explain every field step by step.'],
   'أهلًا بيك كمريض — لوحة المتابعة':['Welcome, patient — Dashboard','This is the patient menu from inside, as a view-only guest. The dashboard gathers your status, today\u2019s doses and readings on one screen.'],
   'كود الجلسة وبطاقة QR':['Session code & QR card','This box holds your temporary session code and QR card. A doctor can only open your file with your consent and code, and End Session closes access instantly.'],
   'جرعات النهاردة':['Today\u2019s doses','Here are today\u2019s medication doses with their times and status, so you know what was taken and what is still due.'],
   'قياس السكر':['Glucose reading','Enter the glucose value, measurement time and alert number, then tap Check & Save. It is stored in your record and alerts appear if the value is dangerous.'],
   'السجل الطبي':['Medical record','Your record holds prescriptions, lab tests and scans. The buttons above filter by type, and the table shows date, doctor and details.'],
   'أدويتي والتنبيهات':['My medications & alerts','Add a medication manually or from a prescription here; the system checks interactions and allergies before saving it to your medication table.'],
   'إعدادات التنبيه':['Alert settings','Choose how many minutes before a dose you are reminded, and enable SMS, companion, visit and access alerts, then save.'],
   'المرافق العائلي':['Family companion','Cards for your family companions, their contact details and permissions, so your companion can follow important alerts with your consent.'],
   'سجل الوصول':['Access log','The access log shows who opened your file, when and why. No access happens without dual consent, and every attempt is recorded here.'],
   'المسح للطوارئ':['Emergency scan','In an emergency the paramedic scans your face, barcode or QR card and sees only the life-saving vital information.'],
   'قسم الخدمات':['Services section','The services section takes you to checkups, consultations, booking and choosing a suitable appointment.'],
   'أهلًا بيك كدكتور — شاشة الكشف':['Welcome, doctor — Consultation screen','This is the doctor menu from inside, as a view-only guest. The consultation and prescription screen is where you open a patient file and write treatment.'],
   'فتح جلسة بالموافقة المزدوجة':['Open a session with dual consent','Enter your fixed doctor code together with the patient\u2019s session code. Only both codes together open the file, and Close Session ends access.'],
   'بيانات المريض والتنبيهات الحرجة':['Patient data & critical alerts','After opening the session, the preview data and medical history appear, and the critical-alerts bar warns about allergies and risks before you prescribe.'],
   'كتابة الروشتة':['Writing the prescription','Diagnosis, drug name, dose, duration and timing fields. The system suggests ICD-10 codes and drugs and warns about interactions or allergies before adding a drug.'],
   'مسودة أدوية الروشتة':['Prescription draft','Drugs you added collect here for review before issuing; you can edit or delete them before final approval.'],
   'المحافظة وجهة العمل':['Governorate & workplace','Choose your governorate, workplace type and facility name, then save and approve your work location so patients see it correctly.'],
   'أرشيف الروشتات الصادرة':['Issued prescriptions archive','The archive holds every prescription you issued with its number, patient, diagnosis, drugs and schedule, and you can add a new one from the button above.'],
   'كود الطبيب والاعتماد':['Doctor code & accreditation','Here are your fixed code, accreditation status and license details. This accreditation is what makes patients trust you and share their data.'],
   'ماسح QR والطوارئ':['QR scanner & emergencies','The scanner reads QR, barcode or face for fast access to a patient file in an emergency, after verifying your identity as a doctor or paramedic.'],
   'خصوصية الطوارئ':['Emergency privacy','In an emergency only vital information appears; the rest of the file stays locked until the patient\u2019s dual consent.'],
   'التحقق من طبيب':['Verify a doctor','Verify your doctor\u2019s identity and accreditation before sharing your health data with them.'],
   'الأطباء المعتمدون':['Accredited doctors','Accredited doctors are trusted. Choose your doctor and start your follow-up safely.'],
   'المساعد الذكي':['Smart assistant','Ask the smart assistant about your medications and readings, and it answers in simple, clear language.'],
   'تطبيق الموبايل':['Mobile app','Download the mobile app to follow your medications, readings and health alerts wherever you are, easily and safely.'],
   'القائمة الجانبية':['Side menu','From the side menu, change the font size and language to suit you.'],
   'شكرًا لك':['Thank you','Thank you for using the National Health Wallet. Your health is a trust, and we are always with you.']
  };
  var UI={
    ar:{welcome:A.welcome.d,patient:'أنا مريض',doctor:'أنا طبيب / مسعف',all:'العرض الشامل (المريض والدكتور)',cancel:'إلغاء',badge:'👀 ضيف للعرض فقط — من غير تسجيل دخول · بدون صلاحيات',stop:'إيقاف الصوت',replay:'إعادة السماع',skip:'تخطي',prev:'السابق',next:'التالي',done:'تم — للتسجيل',btn:'طريقة الاستخدام'},
    en:{welcome:'Welcome, user. Choose what you would like me to explain.',patient:'I am a patient',doctor:'I am a doctor / paramedic',all:'Full tour (patient & doctor)',cancel:'Cancel',badge:'👀 View-only guest — no sign-in · no permissions',stop:'Stop voice',replay:'Replay',skip:'Skip',prev:'Back',next:'Next',done:'Done — register',btn:'How to use'}
  };
  function lang(){ try{return localStorage.getItem('nhw_lang')==='en'?'en':'ar';}catch(e){return 'ar';} }
  function ui(){ return UI[lang()]; }
  /* page = الصفحة الحقيقية، tab = التاب الحقيقي جوه الصفحة، s = العنصر المبرز */
  function step(key,who,t,pageName,tab,sel,detail,audio){var e=EN[t];return{who:who,t:t,d:detail||A[key].d,a:audio?('assets/abdullah-step'+audio+'.mp3'):A[key].a,aEn:audio?('assets/jamal-en-step'+audio+'.mp3'):null,page:pageName,tab:tab||null,s:sel||null,whoEn:EN_WHO[who]||who,tEn:e?e[0]:t,dEn:e?e[1]:(detail||A[key].d)};}
  function buildSteps(role){
    var common=[
      step('verify','للجميع','التحقق من طبيب','index.html',null,'#verify-section .card',null,24),
      step('approved','للجميع','الأطباء المعتمدون','index.html',null,'#landing-doctors-grid',null,25),
      step('app','للجميع','تطبيق الموبايل','index.html',null,'#nhw-app',null,27),
      step('side','للجميع','القائمة الجانبية','index.html',null,'.menu-toggle-btn',null,28),
      step('end','الختام','شكرًا لك','index.html',null,'.hero-actions',null,29)];
    var patient=[
      step('wallet','للمريض','أهلًا بيك كمريض','patient.html','tab-dashboard','#tab-dashboard .grid-3','أهلًا بيك كمريض في المحفظة الصحية القومية. دي قائمتك من جوه كضيف للعرض فقط، من غير تسجيل دخول وبدون صلاحيات، وهنشرح كل خانة خطوة بخطوة.',1),
      step('wallet','للمريض','أهلًا بيك كمريض — لوحة المتابعة','patient.html','tab-dashboard','#tab-dashboard .grid-3','لوحة المتابعة بتجمع حالتك وجرعات النهاردة وقياساتك في شاشة واحدة.',2),
      step('dual','للمريض','كود الجلسة وبطاقة QR','patient.html','tab-dashboard','#otp-code-display','الخانة دي فيها كود جلستك المؤقت وبطاقة QR. الطبيب ما يقدرش يفتح ملفك إلا بموافقتك ورمزك، وزر إنهاء الجلسة بيقفل الوصول فورًا.',3),
      step('wallet','للمريض','جرعات النهاردة','patient.html','tab-dashboard','#today-doses-card','هنا جرعات أدوية النهاردة بمواعيدها وحالة كل جرعة، عشان تعرف اللي اتاخد واللي لسه جاي.',4),
      step('wallet','للمريض','قياس السكر','patient.html','tab-dashboard','#glucose-form','خانة قيمة السكر ووقت القياس ورقم التنبيه. تدخل القياس وتدوس فحص وتسجيل، فيتحفظ في السجل وتظهر تنبيهات لو القيمة خطيرة.',5),
      step('wallet','للمريض','السجل الطبي','patient.html','tab-records','#tab-records .card','السجل الطبي فيه الروشتات والتحاليل والأشعات. الأزرار اللي فوق بتفلتر النوع، والجدول بيعرض التاريخ والطبيب والتفاصيل.',6),
      step('wallet','للمريض','أدويتي والتنبيهات','patient.html','tab-meds','#add-med-form','هنا تضيف دواء يدويًا أو من روشتة، والنظام يفحص التعارض والحساسية قبل الحفظ في جدول الأدوية.',7),
      step('services','للمريض','إعدادات التنبيه','patient.html','tab-meds','#alert-settings-form','تختار التنبيه قبل الجرعة بكام دقيقة، وتفعّل SMS وتنبيه المرافق وتنبيه الزيارة وتنبيه الوصول، وبعدين تحفظ الإعدادات.',8),
      step('wallet','للمريض','المرافق العائلي','patient.html','tab-family','#family-cards-grid','بطاقات المرافقين من العيلة وبيانات التواصل والصلاحيات، عشان مرافقك يتابع التنبيهات المهمة بموافقتك.',9),
      step('dual','للمريض','سجل الوصول','patient.html','tab-audit','#tab-audit .card','سجل الوصول بيوريك مين فتح ملفك وإمتى وليه. أي وصول من غير موافقة مزدوجة ما بيتمش، وكل محاولة بتتسجل هنا.',10),
      step('emergency','للمريض','المسح للطوارئ','scan.html',null,'#scan-auth','في الطوارئ المسعف يمسح وجهك أو الباركود أو بطاقة QR، فيظهر له بس المعلومات الحيوية المنقذة للحياة.',11),
      step('services','للمريض','قسم الخدمات','index.html',null,'.section-band.white','قسم الخدمات بيوصلك للفحوصات والاستشارات والحجز واختيار الموعد المناسب.',12)];
    var doctor=[
      step('doctor','للطبيب','أهلًا بيك كدكتور','doctor.html','tab-consult','#tab-consult .card','أهلًا بيك كدكتور في المحفظة الصحية القومية. دي قائمتك من جوه كضيف للعرض فقط، من غير تسجيل دخول وبدون صلاحيات، وهنشرح كل خانة خطوة بخطوة.',13),
      step('doctor','للطبيب','أهلًا بيك كدكتور — شاشة الكشف','doctor.html','tab-consult','#consultation-workspace','شاشة الكشف والروشتة هي مكان فتح ملف المريض وكتابة العلاج.',14),
      step('dual','للطبيب','فتح جلسة بالموافقة المزدوجة','doctor.html','tab-consult','#session-gate-form','تدخل كودك الثابت كطبيب معتمد وكود جلسة المريض. الرمزين مع بعض بس هما اللي يفتحوا الملف، وزر إغلاق الجلسة بينهي الوصول.',15),
      step('doctor','للطبيب','بيانات المريض والتنبيهات الحرجة','doctor.html','tab-consult','#doc-patient-history','بعد فتح الجلسة تظهر بيانات المعاينة والتاريخ المرضي، وشريط التنبيهات الحرجة بيحذر من الحساسية والمخاطر قبل كتابة الروشتة.',16),
      step('doctor','للطبيب','كتابة الروشتة','doctor.html','tab-consult','#issue-rx-form','خانات التشخيص واسم الدواء والجرعة والمدة ووقت التناول. النظام يقترح أكواد ICD-10 والأدوية وينبهك لأي تعارض أو حساسية قبل إدراج الدواء.',17),
      step('doctor','للطبيب','مسودة أدوية الروشتة','doctor.html','tab-consult','#rx-draft-meds','الأدوية اللي أدرجتها بتتجمع هنا للمراجعة قبل الإصدار، وتقدر تعدل أو تحذف قبل الاعتماد النهائي.',18),
      step('doctor','للطبيب','المحافظة وجهة العمل','doctor.html','tab-location','#doctor-location-form','تختار المحافظة ونوع جهة العمل واسم المنشأة، وبعدين تحفظ وتعتمد موقع عملك عشان يظهر للمرضى صح.',19),
      step('doctor','للطبيب','أرشيف الروشتات الصادرة','doctor.html','tab-archive','#tab-archive .card','الأرشيف فيه كل الروشتات اللي أصدرتها برقمها والمريض والتشخيص والأدوية والجدول، وتقدر تضيف روشتة جديدة من الزر اللي فوق.',20),
      step('verify','للطبيب','كود الطبيب والاعتماد','doctor.html','tab-credentials','#doc-credentials-box','هنا كودك الثابت وحالة اعتمادك وبيانات ترخيصك. الاعتماد ده هو اللي بيخلي المرضى يثقوا ويشاركوا بياناتهم معاك.',21),
      step('scanner','للطبيب والمسعف','ماسح QR والطوارئ','scan.html',null,'#scan-auth','الماسح بيقرأ QR أو الباركود أو الوجه للوصول السريع لملف المريض في الطوارئ، بعد التحقق من هويتك كطبيب أو مسعف.',22),
      step('emergency','للطبيب والمسعف','خصوصية الطوارئ','scan.html',null,'.scan-privacy','في الطوارئ تظهر المعلومات الحيوية بس، وباقي الملف يفضل مقفول لحد موافقة المريض المزدوجة.',23)];
    var mid = role==='patient' ? patient
      : role==='doctor' ? doctor
      : patient.concat(doctor);
    var seen={}, out=[];
    mid.concat(common).forEach(function(st){ var k=st.t+'|'+st.s; if(!seen[k]){seen[k]=1;out.push(st);} });
    return out;
  }

  var KEY='nhw_tour_state';
  function load(){ try{return JSON.parse(sessionStorage.getItem(KEY)||'null');}catch(e){return null;} }
  function save(st){ try{sessionStorage.setItem(KEY,JSON.stringify(st));}catch(e){} }
  function clear(){ try{sessionStorage.removeItem(KEY);}catch(e){} }

  var state = load();
  var role = state && state.role ? state.role : 'all';
  var STEPS = buildSteps(role);
  var i = state && typeof state.i==='number' ? state.i : 0;
  var speak = !state || state.speak !== false;
  var ov, ring, card, badge, voiceToken = 0, pendingStep=null, currentEl=null;
  var frame=null, framePage=null, voiceForStep=-1, badgeTimer=null, badgeShown=false;
  var adeeb = new Audio(); adeeb.preload='auto';
  var currentUtterance=null, lastCancelAt=0, enVoices=[];
  function loadVoices(){ try{ enVoices=(window.speechSynthesis?speechSynthesis.getVoices():[]).filter(function(v){return /^en([-_]|$)/i.test(v.lang||'');}); }catch(e){} }
  loadVoices();
  try{ if(window.speechSynthesis) speechSynthesis.onvoiceschanged=loadVoices; }catch(e){}

  function setTalking(on){ document.querySelectorAll('.tour-doc').forEach(function(d){d.classList.toggle('talking',!!on);}); }
  function stopVoice(){ voiceToken++; try{adeeb.pause();adeeb.currentTime=0;}catch(e){}
    try{ if(window.speechSynthesis && (speechSynthesis.speaking||speechSynthesis.pending)){ speechSynthesis.cancel(); lastCancelAt=Date.now(); } }catch(e){}
    currentUtterance=null; setTalking(false); pendingStep=null; }
  function armUnlock(st){ pendingStep=st;
    var retry=function(ev){ if(ev && ev.target && ev.target.closest && ev.target.closest('#tour-card,#tour-choose')) return;
      document.removeEventListener('pointerdown',retry,true); document.removeEventListener('keydown',retry,true);
      if(pendingStep){ var s=pendingStep; pendingStep=null; say(s,true); } };
    document.addEventListener('pointerdown',retry,true); document.addEventListener('keydown',retry,true); }
  /* يدوي فقط: انتهاء الصوت لا ينقل للخطوة التالية أبدًا */
  adeeb.addEventListener('ended', function(){ setTalking(false); });
  function speakEnglish(st,tok,fromTap,retried){
    if(!window.speechSynthesis){ setTalking(false); return; }
    var doSpeak=function(){
      if(tok!==voiceToken) return;
      try{
        loadVoices();
        var u=new SpeechSynthesisUtterance(st.dEn);
        u.lang='en-US'; u.rate=0.98; u.pitch=1; u.volume=1;
        var v=enVoices.filter(function(x){return /^en[-_]US/i.test(x.lang);})[0]||enVoices[0];
        if(v) u.voice=v;
        currentUtterance=u; /* keep a reference: Chrome GCs unreferenced utterances mid-speech */
        var started=false;
        u.onstart=function(){ started=true; if(tok===voiceToken) setTalking(true); };
        u.onend=u.onerror=function(ev){ if(tok!==voiceToken) return; setTalking(false); currentUtterance=null;
          if(!started && ev && ev.error && ev.error!=='interrupted' && ev.error!=='canceled' && !fromTap) armUnlock(st); };
        speechSynthesis.resume();
        speechSynthesis.speak(u);
        /* watchdog: iOS/Chrome sometimes drop the utterance silently after cancel() */
        setTimeout(function(){
          if(tok!==voiceToken||started) return;
          if(speechSynthesis.speaking||speechSynthesis.pending) return;
          if(!retried){ try{speechSynthesis.cancel();}catch(e){} lastCancelAt=Date.now();
            setTimeout(function(){ speakEnglish(st,tok,fromTap,true); },180); }
          else { setTalking(false); if(!fromTap) armUnlock(st); }
        },750);
      }catch(e){ setTalking(false); if(!fromTap) armUnlock(st); }
    };
    /* speak() in the same tick as cancel() is silently dropped: wait out the gap */
    var wait=Math.max(0,170-(Date.now()-lastCancelAt));
    if((speechSynthesis.speaking||speechSynthesis.pending) && !retried){
      try{speechSynthesis.cancel();}catch(e){} lastCancelAt=Date.now(); wait=190;
    }
    if(wait>0) setTimeout(doSpeak,wait); else doSpeak();
  }
  function say(st,fromTap){
    stopVoice();
    if(!speak||!st) return;
    var tok=voiceToken; setTalking(true);
    if(lang()==='en' && st.aEn){ try{ adeeb.src=st.aEn; adeeb.currentTime=0; var p2=adeeb.play(); if(p2&&p2.catch)p2.catch(function(){ if(tok!==voiceToken) return; if(st.dEn && window.speechSynthesis){ speakEnglish(st,tok,fromTap,false); } else { setTalking(false); if(!fromTap)armUnlock(st); } }); return; }catch(e){ if(st.dEn && window.speechSynthesis){ speakEnglish(st,tok,fromTap,false); return; } } }
    if(lang()==='en' && st.dEn && window.speechSynthesis){ speakEnglish(st,tok,fromTap,false); return; }
    try{ adeeb.src=st.a; adeeb.currentTime=0;
      var pr=adeeb.play();
      if(pr&&pr.catch) pr.catch(function(){
        /* autoplay blocked after page change: next tap anywhere (not a tour button) starts it */
        if(tok===voiceToken){ setTalking(false); if(!fromTap) armUnlock(st); }
      });
    }catch(e){ setTalking(false); if(!fromTap) armUnlock(st); }
  }


  /* --- highlight targeting -------------------------------------------------
     Guest pages have empty containers (no data) and hidden workspaces, so a
     raw selector often rings a thin empty line or nothing at all. Resolve to
     the visible card the explanation actually describes. */
  var DEMO_FILL={
    'today-doses-list':['💊 مثال: ميتفورمين 500 — 8 مساءً · لسه ما اتاخدش','💊 Example: Metformin 500 — 8 PM · not taken yet'],
    'family-cards-grid':['👨‍👩‍👧 مثال: بطاقة مرافق عائلي — بيانات التواصل وصلاحية متابعة التنبيهات بموافقتك','👨‍👩‍👧 Example: family companion card — contact details and alert permission with your consent'],
    'rx-draft-meds':['💊 مثال: دواء مُدرج في مسودة الروشتة — راجعه أو عدّله قبل الإصدار','💊 Example: a drug in the prescription draft — review or edit it before issuing'],
    'doc-credentials-box':['🪪 مثال: كود الطبيب الثابت · حالة الاعتماد: معتمد · بيانات الترخيص','🪪 Example: fixed doctor code · accreditation: approved · license details'],
    'doc-patient-history':['🗂️ مثال: التاريخ المرضي — سكري من النوع الثاني · حساسية: بنسلين','🗂️ Example: medical history — type 2 diabetes · allergy: penicillin'],
    'landing-doctors-grid':['👨‍⚕️ مثال: طبيب معتمد — كود تحقق ثابت خاص به','👨‍⚕️ Example: an accredited doctor — with a fixed verification code']
  };
  function demoFill(el){
    if(!el||!DEMO_FILL[el.id]) return false;
    if(el.querySelector('.tour-demo-fill')) return true;
    if((el.textContent||'').trim()) return false;
    var d=document.createElement('div'); d.className='tour-demo-fill';
    d.setAttribute('data-ar',DEMO_FILL[el.id][0]); d.setAttribute('data-en',DEMO_FILL[el.id][1]);
    d.textContent=lang()==='en'?DEMO_FILL[el.id][1]:DEMO_FILL[el.id][0];
    el.appendChild(d); return true;
  }
  function refreshDemoFills(){ document.querySelectorAll('.tour-demo-fill').forEach(function(d){
    d.textContent=lang()==='en'?d.getAttribute('data-en'):d.getAttribute('data-ar'); }); }
  function targetDoc(st){ return (frame&&st&&st.page===framePage&&frame.contentDocument)?frame.contentDocument:document; }
  function resolveTarget(st){
    var doc=targetDoc(st);
    var el=st&&st.s?doc.querySelector(st.s):null;
    if(!el) return null;
    /* reveal hidden ancestors for the tour only (e.g. consultation workspace) */
    var n=el;
    while(n&&n!==doc.body){
      if(n.classList&&n.classList.contains('modal-backdrop')) break;
      var cs=doc.defaultView.getComputedStyle(n);
      if(cs.display==='none'&&!n.classList.contains('tab-panel')){
        n.setAttribute('data-tour-revealed',n.style.display||'');
        n.style.display='block';
      }
      if(n.hasAttribute&&n.hasAttribute('hidden')){ n.setAttribute('data-tour-revealed','hidden'); n.removeAttribute('hidden'); }
      n=n.parentElement;
    }
    var filled=demoFill(el);
    /* card target (e.g. doses): fill its empty inner list with the example too */
    if(el.querySelector){ el.querySelectorAll('[id]').forEach(function(k){ if(demoFill(k)) filled=true; }); }
    var r=el.getBoundingClientRect();
    /* a tab panel is the whole page: ring its first real card/grid instead */
    if(el.classList&&el.classList.contains('tab-panel')){
      var inner=el.querySelector('.card,.grid-3,.grid-2');
      if(inner) return inner;
    }
    /* tiny/empty target (a code, an empty list, a form): ring its whole card,
       title included, so the ring matches what the text is talking about */
    if(r.height<110||!(el.textContent||'').trim()){
      var cardEl=el.closest?el.closest('.card,section'):null;
      if(cardEl&&cardEl!==el) return cardEl;
    }
    if(r.height<10){ var sec=el.closest?el.closest('section,.card'):null; if(sec) return sec; }
    return el;
  }
  function cleanupTourDom(){
    document.querySelectorAll('.tour-demo-fill').forEach(function(d){d.remove();});
    document.querySelectorAll('[data-tour-revealed]').forEach(function(n){
      var v=n.getAttribute('data-tour-revealed'); n.removeAttribute('data-tour-revealed');
      if(v==='hidden') n.setAttribute('hidden',''); else n.style.display=v;
    });
    currentEl=null;
  }

  function build(){
    if(ov) return;
    ov=document.createElement('div'); ov.id='tour-ov';
    ov.innerHTML=
      '<div id="tour-choose" role="dialog" aria-live="polite"><div class="tour-docwrap"><img class="tour-doc" src="/assets/doctor-tour.webp?v=doc1" alt=""><div class="tour-bubble" id="tour-welcome"></div></div>'+
      '<div class="tour-roles"><button type="button" data-tour-role="patient" id="tour-role-patient"></button><button type="button" data-tour-role="doctor" id="tour-role-doctor"></button></div><button type="button" data-tour-role="all" class="tour-all" id="tour-role-all"></button>'+
      '<button type="button" id="tour-cancel" class="tour-cancel"></button></div>'+
      '<div id="tour-guest-badge"></div>'+
      '<div id="tour-ring"></div>'+
      '<div id="tour-card" role="dialog" aria-live="polite"><div class="tour-presenter"><span class="tour-docstage"><img class="tour-doc" src="/assets/doctor-tour.webp?v=doc1" alt="الدكتور بيشرح"><span class="tour-point" aria-hidden="true">👆</span></span><div class="tour-speech"><div class="tour-who" id="tour-who"></div><h3 id="tour-title"></h3><p id="tour-text"></p></div></div>'+
      '<div class="tour-foot"><span id="tour-count"></span><div class="tour-btns"><button type="button" id="tour-stop"></button><button type="button" id="tour-replay"></button><button type="button" id="tour-skip"></button><button type="button" id="tour-prev"></button><button type="button" id="tour-next"></button></div></div></div>';
    document.body.appendChild(ov);
    ring=$('#tour-ring'); card=$('#tour-card'); badge=$('#tour-guest-badge');
    ov.querySelectorAll('[data-tour-role]').forEach(function(b){ b.onclick=function(){ choose(b.getAttribute('data-tour-role')); }; });
    $('#tour-cancel').onclick=function(){ stopVoice(); clear(); closeFrame(); ov.classList.remove('on','choosing'); document.documentElement.classList.remove('tour-on','tour-guest','tour-frame-on'); };
    $('#tour-next').onclick=function(){ stopVoice(); go(i+1); };
    $('#tour-prev').onclick=function(){ stopVoice(); go(i-1); };
    $('#tour-skip').onclick=function(){ exitToLogin(); };
    $('#tour-stop').onclick=function(){ stopVoice(); };
    $('#tour-replay').onclick=function(){ if(STEPS[i]) say(STEPS[i],true); };
    applyLang();
    window.addEventListener('resize',place); window.addEventListener('scroll',place,true);
  }

  function applyLang(){
    var u=ui(), en=lang()==='en';
    if(ov){ ov.setAttribute('dir',en?'ltr':'rtl'); }
    var set=function(id,txt){ var el=$(id); if(el) el.textContent=txt; };
    set('#tour-welcome',u.welcome); set('#tour-role-patient',u.patient); set('#tour-role-doctor',u.doctor);
    set('#tour-role-all',u.all); set('#tour-cancel',u.cancel); set('#tour-guest-badge',u.badge);
    set('#tour-stop',u.stop); set('#tour-replay',u.replay); set('#tour-skip',u.skip); set('#tour-prev',u.prev);
    var lbl=document.querySelector('#tour-btn .tour-lbl'); if(lbl) lbl.textContent=u.btn;
  }
  /* drawer language switch calls this so an open tour translates immediately */
  window.syncTourLanguage=function(){ build(); applyLang(); refreshDemoFills();
    if(ov && ov.classList.contains('on')){
      if(card && card.style.display!=='none' && STEPS[i]){ renderStepText(STEPS[i]); say(STEPS[i]); }
      else say({a:'assets/abdullah-greeting.mp3',aEn:'assets/jamal-en-welcome.mp3',dEn:UI.en.welcome});
    } };
  function renderStepText(st){
    var en=lang()==='en';
    $('#tour-who').textContent=en?st.whoEn:st.who;
    $('#tour-title').textContent=en?st.tEn:st.t;
    $('#tour-text').textContent=en?st.dEn:st.d;
    $('#tour-next').textContent=i===STEPS.length-1?(lang()==='en'?(role==='doctor'?'Done — register as doctor':'Done — register as patient'):(role==='doctor'?'تم — للتسجيل كطبيب':'تم — للتسجيل كمريض')):ui().next;
  }
  function persist(){ save({role:role,i:i,speak:speak,active:true}); }

  function hideAssistantInFrame(){
    try{
      var d=frame&&frame.contentDocument; if(!d||!d.head) return;
      var st=d.createElement('style'); st.id='tour-guest-hide';
      st.textContent='#local-chat-fab,#local-chat-panel,#tour-btn{display:none!important}body>*{pointer-events:none!important;user-select:none!important}';
      d.head.appendChild(st);
      if(frame.contentWindow) frame.contentWindow.addEventListener('scroll',place,true);
    }catch(e){}
  }
  function openFrame(pageName){
    if(!frame){
      frame=document.createElement('iframe'); frame.id='tour-frame';
      frame.setAttribute('title','NHW'); frame.setAttribute('aria-hidden','true');
      document.body.appendChild(frame);
    }
    framePage=pageName;
    document.documentElement.classList.add('tour-frame-on','tour-guest');
    frame.onload=function(){ hideAssistantInFrame(); showStep(voiceForStep===i); };
    frame.src=pageName;
  }
  function closeFrame(){
    if(frame){ frame.onload=null; frame.remove(); frame=null; framePage=null; }
    document.documentElement.classList.remove('tour-frame-on');
  }
  function showGuestBadge(){
    if(!badge||badgeShown) return;
    badgeShown=true; badge.classList.remove('badge-fade'); badge.style.display='block';
    clearTimeout(badgeTimer);
    badgeTimer=setTimeout(function(){ if(!badge) return; badge.classList.add('badge-fade');
      setTimeout(function(){ if(badge) badge.style.display='none'; },650); },5000);
  }
  function choose(r){
    /* the role click itself starts the voice: no speaker/mic tap needed */
    role=r; STEPS=buildSteps(r); i=0; speak=true; badgeShown=false; clearTimeout(badgeTimer); persist();
    var first=STEPS[0];
    build();
    $('#tour-choose').style.display='none'; ov.classList.remove('choosing');
    voiceForStep=i; say(first,true);
    if(first.page!==page){ openFrame(first.page); return; }
    showStep(true);
  }
  function start(){
    build(); applyLang(); stopVoice(); closeFrame(); speak=true; badgeShown=false; clearTimeout(badgeTimer); if(badge)badge.classList.remove('badge-fade');
    $('#tour-choose').style.display='block'; card.style.display='none';
    ring.style.display='none'; badge.style.display='none';
    ov.classList.add('on','choosing'); document.documentElement.classList.add('tour-on');
    say({a:'assets/abdullah-greeting.mp3',aEn:'assets/jamal-en-welcome.mp3',dEn:UI.en.welcome});
  }
  function go(n){
    if(n<0) n=0;
    if(n>=STEPS.length){ exitToLogin(); return; }
    i=n; persist();
    var st=STEPS[i];
    if(st.page===page){ closeFrame(); showStep(); return; }
    if(frame&&st.page===framePage){ showStep(); return; }
    /* next/prev click starts this step's voice immediately, frame loads under it */
    voiceForStep=i; say(st,true); openFrame(st.page);
  }
  function showStep(skipSay){
    build();
    var st=STEPS[i]; if(!st){ exitToLogin(); return; }
    $('#tour-choose').style.display='none'; if(ov)ov.classList.remove('choosing'); card.style.display='';
    showGuestBadge();
    ov.classList.add('on');
    document.documentElement.classList.add('tour-on','tour-guest');
    applyLang(); renderStepText(st);
    $('#tour-count').textContent=(i+1)+' / '+STEPS.length;
    $('#tour-prev').style.visibility=i===0?'hidden':'visible';
    /* افتح التاب الحقيقي جوه الصفحة */
    if(st.tab){
      var btn=targetDoc(st).querySelector('.tab-btn[data-tab="'+st.tab+'"]');
      if(btn && !btn.classList.contains('active')) btn.click();
    }
    var el=resolveTarget(st); currentEl=el;
    if(el){
      ring.style.display='';
      requestAnimationFrame(function(){
        var win=el.ownerDocument.defaultView||window;
        var r=el.getBoundingClientRect();
        var header=el.ownerDocument.querySelector('.top-header');
        var offset=(header?header.offsetHeight:70)+52; /* sticky header + guest badge */
        var top=Math.max(0, win.scrollY + r.top - offset);
        var pos=win.getComputedStyle(el).position;
        if(pos!=='fixed'&&pos!=='sticky'){
          try{ win.scrollTo({top:top,behavior:'smooth'}); }
          catch(e){ win.scrollTo(0,top); }
        }
        var t0=performance.now();
        (function follow(){ place(); if(performance.now()-t0<1400) requestAnimationFrame(follow); })();
      });
    } else { ring.style.display='none'; }
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop'); var _doc=card.querySelector('.tour-doc'); if(_doc){_doc.className='tour-doc talking move'+(i%6);}
    setTimeout(place,120);
    if(!skipSay) say(st);
  }
  function place(){
    if(!ov||!ov.classList.contains('on')||card.style.display==='none') return;
    var vh=window.innerHeight, ch=card.offsetHeight;
    card.style.top=Math.max(8,vh-ch-10)+'px';
    var el=currentEl;
    if(!el){ ring.style.display='none'; return; }
    var r=el.getBoundingClientRect(), pad=6, vw=window.innerWidth;
    var cardTop=vh-ch-10;
    if(r.bottom<0||r.top>cardTop-8||r.width<4){ ring.style.display='none'; return; }
    var top=Math.max(4,r.top-pad);
    var height=Math.min(r.height+pad*2, cardTop-top-8);
    if(height<28) height=Math.min(28,cardTop-top-4);
    ring.style.display='';
    ring.style.cssText='top:'+top+'px;left:'+Math.max(4,r.left-pad)+'px;width:'+Math.min(vw-8,r.width+pad*2)+'px;height:'+height+'px'; var _pt=card.querySelector('.tour-point'),_dc=card.querySelector('.tour-doc'); if(_pt&&_dc){var _dr=_dc.getBoundingClientRect();var _ang=Math.atan2((top+height/2)-(_dr.top+_dr.height/2),(r.left+r.width/2)-(_dr.left+_dr.width/2))*180/Math.PI+90;_pt.style.setProperty('--point-ang',_ang+'deg');}
  }
  /* بعد الشرح: فتح التسجيل حسب الدور المختار */
  function exitToLogin(){
    var chosenRole=(role==='doctor')?'doctor':'patient';
    stopVoice(); clear(); cleanupTourDom(); closeFrame();
    clearTimeout(badgeTimer); badgeShown=false; if(badge){badge.classList.remove('badge-fade');badge.style.display='none';}
    try{ sessionStorage.setItem('nhw_open_register',chosenRole); sessionStorage.removeItem('nhw_open_login'); localStorage.setItem('nhw_tour_seen','1'); }catch(e){}
    if(page!=='index.html'){ location.href='index.html'; return; }
    if(ov){ ov.classList.remove('on'); }
    document.documentElement.classList.remove('tour-on','tour-guest','tour-frame-on');
    openRegistration(chosenRole);
  }
  function openRegistration(chosenRole){
    var tries=0;
    (function attempt(){
      if(typeof window.openModal==='function'){
        try{ sessionStorage.removeItem('nhw_open_register'); }catch(e){}
        if(chosenRole==='doctor'){
          window.openModal('doctor-register-modal');
          if(typeof window.switchDoctorAuthTab==='function') window.switchDoctorAuthTab('pane-doctor-register');
        }else{
          window.openModal('register-modal','pane-patient-register');
        }
        return;
      }
      if(++tries<20) setTimeout(attempt,150);
    })();
  }

  function mountButton(){
    if(document.getElementById('tour-btn')) return;
    var b=document.createElement('button'); b.id='tour-btn'; b.type='button'; b.setAttribute('aria-label','كيف أستخدم المحفظة؟');
    b.innerHTML='<span class="tour-q"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block"><path d="M8.5 9a3.5 3.5 0 1 1 5.2 3c-1 .6-1.7 1.3-1.7 2.5"/><line x1="12" y1="19" x2="12" y2="19.01"/></svg></span><span class="tour-lbl"></span>';
    b.onclick=start; document.body.appendChild(b); b.querySelector('.tour-lbl').textContent=ui().btn;
  }
  function init(){
    if(window.top!==window.self) return; /* framed guest page: parent runs the tour */
    mountButton();
    /* رجعنا من الشرح؟ افتح قائمة تسجيل الدخول */
    try{
      var regRole=sessionStorage.getItem('nhw_open_register');
      if(page==='index.html' && regRole){
        openRegistration(regRole==='doctor'?'doctor':'patient'); return;
      }
    }catch(e){}
    /* استكمال الشرح من جوه الصفحة الحقيقية الحالية */
    if(state && state.active && STEPS[i] && STEPS[i].page===page){
      showStep();
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init); else init();
  window.nhwStartTour=start;
})();
