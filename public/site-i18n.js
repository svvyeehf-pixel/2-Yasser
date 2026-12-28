/* NHW full-site English layer: translates every visible Arabic UI string
   (patient / doctor / home / scan / ministry, incl. dynamically rendered
   content) when English is selected, and restores Arabic exactly.
   Personal data (names) is left untouched. */
(function(){
'use strict';
var D=[
/* long phrases first (sorted by length at runtime anyway) */
["المحفظة الصحية القومية المشفرة للمريض","National Encrypted Patient Health Wallet"],
["بوابة الطبيب والتحقق المزدوج — المحفظة الصحية القومية","Doctor Portal & Dual Verification — National Health Wallet"],
["لوحة المريض والمرافق العائلي — المحفظة الصحية القومية","Patient & Family Companion Dashboard — National Health Wallet"],
["بانل الإدارة ووزارة الصحة (Admin Panel) — المحفظة الصحية القومية","Admin & Ministry of Health Panel — National Health Wallet"],
["المسح السريع للطوارئ | المحفظة الصحية القومية","Emergency Quick Scan | National Health Wallet"],
["منظومة المحفظة الصحية القومية المشفرة للمريض","National Secure Patient Health Wallet System"],
["المحفظة الصحية الإلكترونية","Electronic Health Wallet"],["اسمع شرح التطبيق بصوت الدكتور","Hear the app explained in the doctor's voice"],["شرح خطوة بخطوة جوه المنصة","A step-by-step tour inside the platform"],
["المحفظة الصحية القومية","National Health Wallet"],
["رعايتكم الصحية المشفرة هي أولويتنا","Your Encrypted Healthcare Comes First"],
["ملفك الطبي الموحد والآمن في مكان واحد؛ وصول سريع لطبيبك، متابعة سهلة لأدويتك، وحماية كاملة لخصوصيتك.","Your unified, secure medical file in one place; fast access to your doctor, easy medication tracking, and full privacy protection."],
["تجربة بسيطة وواضحة للمريض والطبيب مع خصوصية مشفرة بالكامل","A simple, clear experience for patient and doctor with fully encrypted privacy"],
["تظهر لوحة المريض فور تسجيل الدخول بكود OTP، مع حفظ ملف مستقل خاص بكل مريض.","The patient dashboard appears as soon as you log in with an OTP code, with a separate private file for each patient."],
["يدخل الطبيب بكوده الثابت + كود المريض المتغير، ويُفحص كل دواء فورياً ضد تداخلات المعدة والضغط والسكر.","The doctor enters with their fixed code + the patient's changing code, and every drug is instantly checked against stomach, blood-pressure and diabetes interactions."],
["يدخل الطبيب بكوده الثابت + كود المريض المتغير، مع فحص فوري لتداخلات الأدوية.","The doctor enters with their fixed code + the patient's changing code, with instant drug-interaction checks."],
["يدخل الطبيب بكوده الثابت، ثم يطلب من المريض كود OTP المتغير الحالي من شاشته.","The doctor enters with their fixed code, then asks the patient for the current changing OTP code from their screen."],
["حاسبة سكر ومساعد محلي يرسلان رسائل SMS للهواتف القديمة والذكية عند ارتفاع السكر أو موعد الأنسولين.","A glucose calculator and local assistant that send SMS messages to old and smart phones when glucose is high or insulin is due."],
["حاسبة سكر ومساعد محلي يرسلان رسائل SMS للهواتف القديمة والذكية عند الحاجة.","A glucose calculator and local assistant that send SMS messages to old and smart phones when needed."],
["أطباء موثقون رسمياً ولكل طبيب كود تحقق ثابت خاص به","Officially verified doctors, each with their own fixed verification code"],
["أطباؤنا المعتمدون وخدمة «تحقق من طبيبك»","Our Certified Doctors & “Verify Your Doctor” Service"],
["استعلام فوري برقم القيد النقابي أو اسم الطبيب","Instant lookup by syndicate registration number or doctor name"],
["تطبيق الأندرويد بيوصلك بملفك الطبي وأدويتك وقياسات السكر وتنبيهاتك في أي وقت، وبنفس حماية الموافقة المزدوجة. دوس واسمع الدكتور بيشرح التطبيق خطوة خطوة.","The Android app connects you to your medical file, medications, glucose readings and alerts anytime, with the same dual-consent protection. Tap and hear the doctor explain the app step by step."],
["نفس محفظتك… على موبايلك","Your same wallet… on your phone"],
["▶ اسمع شرح التطبيق بصوت الدكتور","▶ Hear the app explained in the doctor's voice"],
["لسه مش متوفر على Apple Store","Not yet available on the Apple Store"],
["📷 مسح الطوارئ","📷 Emergency Scan"],
["امسح الروشتة أو الوجه","Scan the prescription or face"],
["مرحباً ","Welcome "],["خطأ في التعرف: ","Recognition error: "],
["لا توجد نتائج مطابقة.","No matching results."],[" سنة"," yrs"],

["المسح السريع للطوارئ — امسح الروشتة / الوجه","Emergency Quick Scan — Scan prescription / face"],
["اختر المريض ثم اطلب منه كود التحقق المتغير الحالي من شاشته لفتح ملفه. لا يُفتح أي ملف بدون موافقة المريض.","Choose the patient, then ask them for the current changing verification code from their screen to open their file. No file opens without the patient's consent."],
["اكتب كود الطبيب هنا (٦ أرقام، أو كود دخول الفريق بالحروف والشرطة). كود المريض بيتكتب في الخطوة التالية في خانة المريض.","Enter the doctor code here (6 digits, or the demo account code with letters and a dash). The patient code goes in the next step, in the patient field."],
["طبيب معتمد يتعرف عليك بمسح وجهك في الطوارئ ويرى بياناتك الحيوية. يُحفظ رقم التعريف فقط (لا صورة)، وكل اطلاع يُسجَّل، ويمكنك الإلغاء في أي وقت.","A certified doctor recognizes you by scanning your face in an emergency and sees your vital data. Only the ID number is stored (no photo), every access is logged, and you can cancel anytime."],
["يعمل المسح السريع مع المشتركين الذين فعّلوه بموافقتهم الصريحة. كل عملية مسح تُسجَّل في سجل وصول المريض باسم الطبيب.","Quick scan works with subscribers who enabled it with explicit consent. Every scan is recorded in the patient's access log under the doctor's name."],
["أوافق صراحةً على إنشاء بصمة وجه رقمية لي للتعرف الطارئ. تُحفظ البصمة وصور مصغرة تظهر للطبيب عند المسح السريع، ويمكنك حذفها في أي وقت.","I explicitly agree to create a digital faceprint for emergency recognition. The print and thumbnails shown to the doctor on quick scan are stored, and you can delete them anytime."],
["أوافق صراحةً على استخدام بصمة وجهي للاطلاع على بياناتي الطبية الحيوية في حالات الطوارئ فقط.","I explicitly agree to use my faceprint to access my vital medical data in emergencies only."],
["أوافق صراحةً على إنشاء بصمة وجه رقمية لتسجيل الدخول.","I explicitly agree to create a digital faceprint for sign-in."],
["أرفق صورة وجه واضحة للطبيب (لتسجيل الدخول بمسح الوجه).","Attach a clear face photo of the doctor (for face-scan sign-in)."],
["الرقم القومي اختياري، لكنه يسهل قراءة وربط ملفك الطبي تلقائياً.","The national ID is optional, but it makes reading and linking your medical file automatic."],
["اختر تسجيل دخول كطبيب قديم أو إنشاء حساب طبيب جديد","Choose to sign in as an existing doctor or create a new doctor account"],
["تسجيل سريع ومبسط بخطوات خفيفة","Quick, simple registration in light steps"],
["كود ثابت لكل عضو في الفريق يفتح حساب الطبيب الخاص به.","A fixed code for each team member opens their doctor account."],
["التذكيرات تُحفظ على هاتفك فقط وتعمل بدون إنترنت. لا يتم إرسال اسم الدواء لأي خادم.","Reminders are stored only on your phone and work offline. The medication name is never sent to any server."],
["التذكيرات تعمل داخل تطبيق الأندرويد فقط.","Reminders work inside the Android app only."],
["اسمح للتطبيق بالإشعارات من إعدادات الهاتف.","Allow notifications for the app from your phone settings."],
["هل أنت قادم بمفردك أم معك مرافق أو طبيب؟","Are you coming alone, or with a companion or a doctor?"],
["يتغير الكود مع كل شيفت طبي حسب الطبيب المعالج","The code changes with each medical shift, depending on the treating doctor"],
["اضغط لتحديد حالتك وفتح QR","Tap to set your status and open the QR"],
["اضغط لفتح بطاقة QR الكاملة","Tap to open the full QR card"],
["المريض بمفرده — في انتظار دخول الطبيب للشيفت","Patient alone — waiting for the doctor to join the shift"],
["مع المريض مرافق عائلي — في انتظار الطبيب","Patient has a family companion — waiting for the doctor"],
["في انتظار دخول الطبيب للشيفت الحالي","Waiting for the doctor to join the current shift"],
["الطبيب متواجد الآن — الكود جاهز للمسح الفوري","The doctor is present now — the code is ready for instant scanning"],
["توقيع الروشتة رقمياً وترحيلها لمحفظة المريض لحظياً","Digitally sign the prescription and send it to the patient's wallet instantly"],
["تُحفظ بصمة رقمية فقط ولا تُحفظ الصورة","Only a digital print is stored; the photo is not stored"],
["دخول الطبيب المعتمد: QR الثابت + مسح الوجه","Certified doctor sign-in: fixed QR + face scan"],
["كود التحقق الثابت للطبيب وحالة الاعتماد","Doctor's fixed verification code and accreditation status"],
["تحديد المحافظة وجهة العمل النشطة","Set the active governorate and workplace"],
["أرشيف الروشتات الإلكترونية الصادرة","Issued Electronic Prescriptions Archive"],
["محرر الروشتة الإلكترونية الذكي","Smart Electronic Prescription Editor"],
["بوابة المعاينة بالتحقق المزدوج","Dual-Verification Consultation Gate"],
["التاريخ المرضي الموحد للمريض","Patient's Unified Medical History"],
["حاسبة ومتابعة نسبة السكر في الدم","Blood Glucose Calculator & Tracker"],
["جرعات الأنسولين والأدوية اليوم","Today's Insulin & Medication Doses"],
["إضافة روشتة جديدة لمريض","Add a New Prescription for a Patient"],
["الأمراض المزمنة الطبية (اختر أو اكتب — اختياري)","Chronic medical conditions (choose or type — optional)"],
["دكتورك الخاص أو دكتور المستشفى (اختياري)","Your personal or hospital doctor (optional)"],
["الجرعات المتبقية أو موعد الجلسة القادمة (اختياري)","Remaining doses or next session date (optional)"],
["سبب الرفض (إلزامي عند الرفض)","Rejection reason (required when rejecting)"],
["التشخيص الطبي (ICD-10 أو نصي)","Medical diagnosis (ICD-10 or free text)"],
["كود QR الثابت للطبيب","Doctor's fixed QR code"],
["إرفاق من 1 إلى 4 صور لوجهك","Attach 1 to 4 photos of your face"],
["من زوايا مختلفة • تُستخدم للمسح السريع فقط","From different angles • used for quick scan only"],
["إلغاء التفعيل وحذف بصمة الوجه","Deactivate and delete faceprint"],
["بدء مسح الوجه والدخول","Start face scan and enter"],["متابعة الدخول كطبيب","Continue entering as doctor"],["الدخول كطبيب:","Enter as doctor:"],["تم التعرف عليك:","Recognized you:"],["أدخل كود QR الثابت أولاً.","Enter the fixed QR code first."],
["تأكيد هوية الطبيب بالبصمة","Confirm doctor identity by fingerprint"],
["ضع إصبعك على الحساس","Place your finger on the sensor"],
["فعّل بصمة أو قفل شاشة على الهاتف لاستخدام هذه الخطوة.","Enable fingerprint or screen lock on the phone to use this step."],
["لم يتم تأكيد هوية مستخدم الجهاز. لن يُعرض الملف.","Device user identity was not confirmed. The file will not be shown."],
["لم يتم تأكيد البصمة","Fingerprint was not confirmed"],
["الحساب لم يُعتمد بعد، المسح السريع للأطباء المعتمدين فقط.","Account not yet accredited; quick scan is for certified doctors only."],
["الحساب لم يُعتمد بعد، المسح للأطباء المعتمدين فقط.","Account not yet accredited; scanning is for certified doctors only."],
["الكاميرا غير متاحة على هذا الجهاز. استخدم الإدخال اليدوي.","Camera is not available on this device. Use manual entry."],
["الكاميرا مستخدمة من تطبيق آخر. أغلقه وحاول مرة أخرى.","The camera is in use by another app. Close it and try again."],
["تعذر تشغيل الكاميرا أو تحميل نموذج التعرف على الوجه.","Could not start the camera or load the face-recognition model."],
["تعذر تشغيل الكاميرا. استخدم الإدخال اليدوي.","Could not start the camera. Use manual entry."],
["لم يتم السماح باستخدام الكاميرا. فعّل إذن الكاميرا للتطبيق من إعدادات الهاتف.","Camera use was not allowed. Enable camera permission for the app in phone settings."],
["لم يتم العثور على كاميرا أمامية في هذا الجهاز.","No front camera found on this device."],
["هذا الجهاز لا يدعم الكاميرا.","This device does not support a camera."],
["هذا الجهاز لا يدعم الكاميرا","This device does not support a camera"],
["وجّه الكاميرا الأمامية نحو الوجه داخل الإطار.","Point the front camera at the face inside the frame."],
["وجّه الكاميرا نحو الباركود المطبوع على بطاقة المريض أو السوار.","Point the camera at the barcode printed on the patient card or wristband."],
["وجّه الكاميرا نحو الباركود","Point the camera at the barcode"],
["ثبّت وجهك داخل الإطار","Keep your face inside the frame"],
["تم رصد وجه... ثبّت الوضع","Face detected... hold still"],
["تم رصد وجه","Face detected"],
["جاري تجهيز نموذج التعرف على الوجه...","Preparing the face-recognition model..."],
["جاري تجهيز نموذج الوجه...","Preparing the face model..."],
["جاري تشغيل الكاميرا...","Starting the camera..."],
["جاري البحث عن وجه...","Searching for a face..."],
["جاري البحث عن المريض...","Searching for the patient..."],
["جاري المطابقة...","Matching..."],
["جاري التحميل...","Loading..."],
["لا يوجد وجه واضح. قرّب الوجه من الإطار","No clear face. Move the face closer to the frame"],
["لا يوجد وجه واضح. قرّب وجهك من الكاميرا","No clear face. Move your face closer to the camera"],
["لم يتم التقاط وجه واضح. حاول بإضاءة أفضل.","No clear face captured. Try with better lighting."],
["لم يتم العثور على وجه واضح في الصور. جرّب صوراً أوضح أو احذفها.","No clear face found in the photos. Try clearer photos or delete them."],
["لم يتم العثور على وجه واضح في الصورة.","No clear face found in the photo."],
["تعذر تحليل الصور على هذا الجهاز.","Could not analyze the photos on this device."],
["تعذر قراءة الصورة، جرّب صورة أخرى.","Could not read the image; try another photo."],
["بصمة الوجه غير صالحة.","Invalid faceprint."],
["انتهى الوقت. حاول مرة أخرى مع إضاءة أفضل.","Time out. Try again with better lighting."],
["تم العثور على تطابق. أكّد هويتك ببصمة/وجه الهاتف...","Match found. Confirm your identity with phone fingerprint/face..."],
["لا يوجد تطابق مع أي مشترك مفعّل للمسح السريع.","No match with any subscriber who enabled quick scan."],
["لا يوجد تطابق","No match"],
["الباركود غير مسجل في المحفظة.","This barcode is not registered in the wallet."],
["اكتب حرفين أو أكثر من الاسم (عربي أو إنجليزي). تظهر بيانات الطوارئ فقط.","Type two or more letters of the name (Arabic or English). Only emergency data is shown."],
["اكتب حرفين أو أكثر من الاسم. تظهر بيانات الطوارئ فقط.","Type two or more letters of the name. Only emergency data is shown."],
["اكتب حرفين على الأقل.","Type at least two letters."],
["بيانات طوارئ فقط","Emergency data only"],
["للأطباء والمسعفين المعتمدين فقط","For certified doctors and paramedics only"],
["1. تأكيد هوية الطبيب / المسعف","1. Confirm doctor / paramedic identity"],
["2. اختر طريقة التعرف على المريض","2. Choose how to identify the patient"],
["3. امسح وجه المصاب","3. Scan the injured person's face"],
["3. امسح باركود المريض","3. Scan the patient barcode"],
["3. ابحث بالاسم","3. Search by name"],
["إدخال رقم المريض يدوياً","Enter patient number manually"],
["مسح الباركود / السوار","Scan barcode / wristband"],
["مسح الباركود أو السوار","Scan barcode or wristband"],
["المسح السريع بالوجه","Quick Face Scan"],
["المسح السريع للطوارئ بالوجه","Emergency Quick Face Scan"],
["المسح السريع للطوارئ (بالوجه)","Emergency Quick Scan (by face)"],
["المسح السريع للطوارئ","Emergency Quick Scan"],
["مسح الوجه","Face Scan"],
["بحث وعرض البيانات الحيوية","Search & View Vital Data"],
["بحث بالاسم","Search by Name"],
["ابحث بالاسم","Search by name"],
["اكتب رقم المريض","Enter the patient number"],
["رقم المريض","Patient Number"],
["ابدأ المسح","Start Scan"],
["اضغط ابدأ المسح","Tap Start Scan"],
["مسح جديد","New Scan"],
["إيقاف","Stop"],
["تم إيقاف الكاميرا","Camera stopped"],
["تم إيقاف المسح","Scan stopped"],
["اتصال بالمريض","Call the patient"],
["اتصال بجهة الطوارئ","Call emergency contact"],
["جهة اتصال الطوارئ","Emergency Contact"],
["بيانات المريض","Patient Data"],
["المريض المختار:","Selected patient:"],
["المريض غير موجود.","Patient not found."],
["لا يوجد مرضى مطابقون.","No matching patients."],
["لم يتم العثور على الطبيب","Doctor not found"],
["كود الطبيب / المسعف غير صحيح.","Incorrect doctor / paramedic code."],
["كود الطبيب غير صحيح.","Incorrect doctor code."],
["كود غير صحيح","Incorrect code"],
["تأكد من صحة الكودين","Check that both codes are correct"],
["أدخل كود الطبيب الثابت أولاً.","Enter the doctor's fixed code first."],
["أدخل كود الطبيب وليس رقم القيد.","Enter the doctor code, not the registration number."],
["أدخل كود التحقق الحالي للمريض لتأكيد الهوية.","Enter the patient's current verification code to confirm identity."],
["أدخل كود الدخول للمتابعة.","Enter the access code to continue."],
["يرجى إدخال رقم كارنيه النقابة أو الرقم القومي.","Please enter the syndicate card number or national ID."],
["يرجى إدخال قيمة صحيحة","Please enter a valid value"],
["يرجى إرفاق صورة شهادة الطب وصورة كارنيه مزاولة المهنة أولاً.","Please attach the medical degree photo and practice license card photo first."],
["يرجى تسجيل دخول المريض أولاً.","Please sign in as the patient first."],
["يجب الموافقة الصريحة أولاً.","Explicit consent is required first."],
["يجب موافقة المريض الصريحة لتفعيل المسح السريع.","The patient's explicit consent is required to enable quick scan."],
["أكّد موافقتك على بصمة الوجه أو احذف الصور.","Confirm your faceprint consent or delete the photos."],
["أكّد موافقتك على بصمة الوجه.","Confirm your faceprint consent."],
["الحد الأقصى 4 صور. سيتم استخدام أول 4 فقط.","Maximum 4 photos. Only the first 4 will be used."],
["افتح جلسة مريض أولاً.","Open a patient session first."],
["أدخل التشخيص وأدرج دواءً واحداً على الأقل.","Enter the diagnosis and add at least one medication."],
["اكتب التشخيص ودواءً واحداً على الأقل.","Enter the diagnosis and at least one medication."],
["اكتب اسم الدواء والتركيز أولاً.","Enter the medication name and strength first."],
["اكتب سبب الرفض أولاً.","Enter the rejection reason first."],
["أدخل عدد ساعات صحيح","Enter a valid number of hours"],
/* sections / tabs / headings */
["1. لوحة المتابعة","1. Dashboard"],["2. السجل الطبي","2. Medical Records"],
["3. أدويتي والتنبيهات","3. My Medications & Alerts"],["4. المرافق العائلي","4. Family Companion"],
["5. سجل الوصول","5. Access Log"],["لوحة المتابعة","Dashboard"],
["السجل الطبي الموحد","Unified Medical Record"],["السجل الطبي","Medical Record"],
["سجل الخصوصية والوصول","Privacy & Access Log"],["سجل الوصول","Access Log"],
["ملخص الحالة الحيوية","Vital Status Summary"],
["رمز الجلسة","Session Code"],["كود الشيفت الحالي","Current Shift Code"],
["بطاقة QR / OTP الخاصة بالمريض","Patient QR / OTP Card"],
["بطاقة QR الخاصة بي","My QR Card"],["بطاقة الطوارئ الذكية","Smart Emergency Card"],
["بطاقة الطوارئ","Emergency Card"],["فتح بطاقة QR","Open QR Card"],
["افتح بطاقة الـ QR","Open the QR Card"],["عرض / توليد QR للطبيب","Show / Generate QR for Doctor"],
["تحديث الكود للشيفت","Refresh Code for the Shift"],["إنهاء الجلسة","End Session"],
["إغلاق الجلسة","Close Session"],["الملف النشط:","Active Profile:"],
["إظهار قائمة الأقسام","Show Sections Menu"],["طي أو فتح قائمة الأقسام","Collapse or open sections menu"],
["طي أو فتح الأقسام","Collapse or open sections"],["الأقسام","Sections"],
["1. شاشة الكشف والروشتة (Dual-OTP)","1. Consultation & Prescription (Dual-OTP)"],
["2. المحافظة وجهة العمل","2. Governorate & Workplace"],
["3. أرشيف الروشتات الصادرة","3. Issued Prescriptions Archive"],
["4. كود الطبيب والاعتماد","4. Doctor Code & Accreditation"],
["أرشيف الروشتات","Prescriptions Archive"],["الروشتات الإلكترونية الصادرة","Issued Electronic Prescriptions"],
["1. كود OTP الثابت الخاص بالطبيب","1. Doctor's Fixed OTP Code"],
["1. كود OTP الثابت للطبيب","1. Doctor's Fixed OTP Code"],
["2. كود OTP المؤقت الخاص بالمريض","2. Patient's Temporary OTP Code"],
["كود الطبيب الثابت:","Doctor's fixed code:"],["كود الطبيب الثابت","Doctor's Fixed Code"],
["كود الطبيب (OTP)","Doctor Code (OTP)"],["توثيق وفتح ملف المريض","Verify & Open Patient File"],
["بوابة دخول وتسجيل المريض","Patient Sign-In & Registration Portal"],
["بوابة الطبيب — دخول أو تسجيل جديد","Doctor Portal — Sign In or Register"],
["حساب مريض جديد","New Patient Account"],["طبيب قديم (دخول)","Existing Doctor (Sign In)"],
["طبيب جديد (تسجيل)","New Doctor (Register)"],["دخول إلى لوحة المريض","Enter Patient Dashboard"],
["دخول إلى بوابة الطبيب","Enter Doctor Portal"],["دخول المريض بـ OTP","Patient OTP Sign-In"],
["دخول الطبيب بـ OTP","Doctor OTP Sign-In"],["دخول بـ OTP","OTP Sign-In"],
["إنشاء محفظة صحية كمريض","Create a Health Wallet as a Patient"],
["إنشاء المحفظة وتوليد QR / OTP","Create Wallet & Generate QR / OTP"],
["تسجيل وإصدار كود الطبيب","Register & Issue Doctor Code"],
["+ تسجيل طبيب","+ Register Doctor"],["تسجيل طبيب","Register Doctor"],
["متابعة الحالة كدكتور","Continue Care as a Doctor"],["متابعة الحالة","Continue Care"],
["خدماتنا الأساسية","Our Core Services"],["ملف مستقل ومشفر لكل مريض","Separate Encrypted File for Every Patient"],
["توثيق المعاينة بـ Dual-OTP","Dual-OTP Consultation Verification"],
["متابعة السكر وتنبيهات SMS","Glucose Tracking & SMS Alerts"],
["افتح المساعد المحلي","Open Local Assistant"],["المساعد الصحي المحلي","Local Health Assistant"],
["المساعد الذكي","Smart Assistant"],["تحقق الآن","Verify Now"],["قاعدة بيانات معتمدة","Verified Database"],
["الأطباء المعتمدون رقمياً","Digitally Certified Doctors"],["الأطباء المعتمدون","Certified Doctors"],
["الرئيسية","Home"],["طريقة الاستخدام","How to Use"],["منطقة المطورين","Developers Area"],
["بانل الإدارة","Admin Panel"],["خروج","Exit"],["رجوع","Back"],
["تبديل الوضع الليلي","Toggle Dark Mode"],["تفعيل الوضع الليلي","Enable Dark Mode"],
["فتح القائمة الجانبية","Open Side Menu"],
/* forms */
["الاسم الكامل","Full Name"],["اسم المريض","Patient Name"],["اسم الدواء والتركيز","Medication Name & Strength"],
["اسم الدواء","Medication Name"],["اسم المنشأة الطبية","Medical Facility Name"],["اسم المنشأة","Facility Name"],
["الاسم:","Name:"],["الاسم","Name"],["اكتب اسمك الكامل","Enter your full name"],
["اكتب اسم المريض الجديد أو الحالي","Enter the new or existing patient name"],
["اكتب اسم الدواء","Enter the medication name"],["اكتب التشخيص","Enter the diagnosis"],
["اكتب هنا الكود","Enter the code here"],
["اكتب المرض المزمن الآخر هنا (مثال: أورام / ذئبة حمراء / حساسية...)","Type the other chronic condition here (e.g. tumors / lupus / allergy...)"],
["العمر:","Age:"],["العمر","Age"],["الرقم القومي (اختياري)","National ID (optional)"],
["الرقم القومي:","National ID:"],["الرقم القومي","National ID"],
["14 رقماً (اختياري)","14 digits (optional)"],["14 رقماً أو كود الطبيب (مثل ••••••)","14 digits or doctor code (e.g. ••••••)"],
["كود OTP أو الرقم القومي","OTP Code or National ID"],["أو الرقم القومي للطبيب","Or the doctor's national ID"],
["رقم كارنيه نقابة الأطباء","Medical Syndicate Card Number"],["رقم القيد النقابي","Syndicate Registration Number"],
["3. كارنيه نقابة الأطباء","3. Medical Syndicate Card"],["كارنيه مزاولة المهنة","Practice License Card"],
["2. شهادة التخرج","2. Graduation Certificate"],["شهادة الطب","Medical Degree"],
["صورة شهادة الطب","Medical Degree Photo"],["صورة كارنيه مزاولة المهنة","Practice License Card Photo"],
["صورة الروشتة (اختياري)","Prescription Photo (optional)"],["صورة وجه","Face Photo"],
["إرفاق شهادة الطب","Attach Medical Degree"],["إرفاق كارنيه مزاولة المهنة","Attach Practice License Card"],
["إرفاق صورة الروشتة","Attach Prescription Photo"],["إرفاق صورة وجهك","Attach Your Face Photo"],
["JPG أو PNG • معاينة فورية","JPG or PNG • instant preview"],
["رقم الهاتف (لرسائل SMS)","Phone Number (for SMS)"],["رقم التليفون","Phone Number"],
["هاتف رسائل SMS:","SMS Phone:"],["هاتف رسائل SMS","SMS Phone"],["الهاتف","Phone"],
["فصيلة الدم:","Blood Type:"],["فصيلة الدم","Blood Type"],["المحافظة (27 محافظة)","Governorate (27 governorates)"],
["المحافظة:","Governorate:"],["المحافظة","Governorate"],["مكان السكن","Residence"],["العنوان","Address"],
["المدينة / العنوان","City / Address"],["التخصص الطبي","Medical Specialty"],
["باطنة / سكري / قلب","Internal medicine / diabetes / cardiology"],
["صفة التسجيل / المرافق","Registration Type / Companion"],
["الأمراض المزمنة:","Chronic Conditions:"],["الأمراض المزمنة","Chronic Conditions"],
["الحساسية:","Allergies:"],["الحساسية","Allergies"],
["الدكتور الخاص / المستشفى:","Personal Doctor / Hospital:"],
["التشخيص الطبي","Medical Diagnosis"],["التشخيص والأدوية","Diagnosis & Medications"],["التشخيص","Diagnosis"],
["الدواء","Medication"],["الأدوية","Medications"],["الجرعة (مثال: قرص بعد الأكل)","Dose (e.g. one tablet after food)"],
["الجرعة (اختياري)","Dose (optional)"],["الجرعة","Dose"],["المدة","Duration"],["الوقت","Time"],
["توقيت الجرعة:","Dose Timing:"],["موعد جرعة الأنسولين","Insulin Dose Time"],["موعد الأنسولين","Insulin Time"],
["نسبة السكر الحالية","Current Glucose Level"],["وقت القياس","Measurement Time"],["القراءة","Reading"],
["فحص وتسجيل القياس","Check & Record Reading"],["قياس","Measure"],["🩸 قياس السكر","🩸 Glucose Measurement"],
["صائم","Fasting"],["بعد الأكل بساعتين","2 hours after eating"],["عشوائي","Random"],
["آخر قياس: 118","Last reading: 118"],
["إضافة دواء أو أنسولين","Add Medication or Insulin"],["+ إضافة دواء","+ Add Medication"],
["إضافة دواء","Add Medication"],["+ إدراج الدواء للروشتة","+ Add Medication to Prescription"],
["إدراج الدواء للروشتة","Add Medication to Prescription"],["+ أخرى","+ Other"],["أخرى","Other"],
["إنشاء روشتة","Create Prescription"],["إضافة روشتة جديدة","Add New Prescription"],
["+ إضافة روشتة جديدة","+ Add New Prescription"],["حفظ الروشتة في الأرشيف","Save Prescription to Archive"],
["إضافة الروشتة للأرشيف","Add Prescription to Archive"],["حفظ التعديلات على الروشتة","Save Prescription Changes"],
["معاينة الروشتة","Prescription Preview"],["روشتة المريض","Patient Prescription"],["روشتة طبية","Medical Prescription"],
["روشتة مرفقة","Attached Prescription"],["الروشتة المرفقة:","Attached prescription:"],
["رقم الروشتة","Prescription Number"],["الروشتات","Prescriptions"],
["افحص تعارض أدويتي","Check My Medication Interactions"],["فحص أدويتي الحالية","Check My Current Medications"],
["فحص فوري للتفاعلات الدوائية","Instant Drug-Interaction Check"],["فحص تلقائي","Automatic Check"],
["جدول الأدوية النشطة","Active Medications Schedule"],["جدول أدوية اليوم:","Today's Medication Schedule:"],
["الأدوية والجرعات وأوقاتها","Medications, Doses & Times"],["الأدوية النشطة:","Active medications:"],
["جميع الأدوية","All Medications"],["كل الأدوية","All Medications"],
["لا توجد أدوية مسجلة بعد.","No medications registered yet."],
["لا توجد أدوية مسجلة حالياً.","No medications registered currently."],
["لا توجد أدوية مفعّلة حالياً.","No active medications currently."],
["لم يتم إدراج أدوية في الروشتة بعد.","No medications added to the prescription yet."],
["إعدادات التنبيهات (مبسطة)","Alert Settings (Simplified)"],["حفظ الإعدادات","Save Settings"],
["إشعار SMS للهواتف القديمة","SMS alerts for old phones"],["إشعار SMS — ارتفاع السكر","SMS alert — high glucose"],
["إشعار SMS — هبوط السكر","SMS alert — low glucose"],["إشعار SMS","SMS Alert"],
["إشعار فوري عند فتح الملف","Instant alert when the file is opened"],
["تنبيه المرافق العائلي","Family Companion Alert"],["تذكير SMS بموعد الأنسولين","SMS Insulin Reminder"],
["اختبار تذكير الأنسولين (SMS)","Test Insulin Reminder (SMS)"],
["إرسال تذكير الآن","Send Reminder Now"],["تذكير الدواء","Medication Reminder"],
["تذكير الاستشارة القادمة","Next Consultation Reminder"],["وقت التذكير المسبق","Advance Reminder Time"],
["قبل 10 دقائق","10 minutes before"],["قبل 15 دقيقة","15 minutes before"],["قبل 30 دقيقة","30 minutes before"],
["لا يلزم تنبيه","No alert needed"],["أول موعد تنبيه","First Alert Time"],["+ موعد آخر","+ Another Time"],
["كل عدد ساعات","Every Number of Hours"],["كل كم ساعة؟ (يبدأ العد من الآن)","Every how many hours? (counting starts now)"],
["بعد كم ساعة؟","In how many hours?"],["بعد مدة (مرة واحدة)","After a while (once)"],
["يومياً في مواعيد محددة","Daily at set times"],["يومياً:","Daily:"],["مرة واحدة:","Once:"],
["نوع التذكير","Reminder Type"],["المنبه","Alarm"],["وقت المنبه","Alarm Time"],
["حفظ التذكير","Save Reminder"],["إضافة للجدول","Add to Schedule"],
["لا توجد تذكيرات بعد.","No reminders yet."],["💊 الدواء القادم","💊 Next Medication"],
["حان موعد الدواء 💊","Medication time 💊"],["خُذ دواءك:","Take your medication:"],
["تم. سيصلك إشعار في الموعد.","Done. You will get a notification at the time."],
["سجل رسائل SMS الصادرة","Outgoing SMS Log"],
["لم يتم إرسال رسائل SMS لهذا المريض بعد.","No SMS messages sent to this patient yet."],
["تم إرسال SMS تلقائياً","SMS sent automatically"],
["تم إرسال تذكير موعد الأنسولين عبر رسالة SMS وتسجيله.","Insulin reminder SMS sent and logged."],
/* records / filters / tables */
["الكل","All"],["روشتة إلكترونية","Electronic Prescription"],["تحاليل معملية","Lab Tests"],
["أشعة تشخيصية","Diagnostic Imaging"],["التحاليل","Lab Tests"],["الأشعات","Imaging"],
["لا توجد سجلات ضمن هذا التصنيف.","No records in this category."],
["لا توجد سجلات طبية سابقة لهذا المريض.","No previous medical records for this patient."],
["لا توجد قياسات سكر مسجلة بعد.","No glucose readings recorded yet."],
["لا توجد عمليات وصول مسجلة.","No access operations recorded."],
["التاريخ والوقت","Date & Time"],["التاريخ","Date"],["الطبيب (وكوده الثابت)","Doctor (and fixed code)"],
["المريض (وكود الجلسة)","Patient (and session code)"],["المحافظة والمنشأة","Governorate & Facility"],
["تفاصيل المعاينة","Consultation Details"],["الطبيب والتخصص","Doctor & Specialty"],
["المستندات الإلزامية","Required Documents"],["الحالة","Status"],["القرار","Decision"],
["اسم المنشأة","Facility Name"],["نوع المنشأة الطبية","Medical Facility Type"],["بروتوكول التشفير","Encryption Protocol"],
["حالة الربط","Connection Status"],["حالة الترحيل","Transfer Status"],["المصدر","Source"],["النوع","Type"],
["الإجراء","Action"],["إجراء","Action"],["الاتجاه","Trend"],["الحالات المرصودة","Reported Cases"],
["مستوى الإنذار","Alert Level"],["التصنيف المرضي (ICD-10)","Disease Classification (ICD-10)"],
["إجمالي المحافظ الصحية النشطة","Total Active Health Wallets"],
["الروشتات الإلكترونية الصادرة","Issued Electronic Prescriptions"],
["إدارة واعتماد الأطباء وأكواد OTP الخاصة بهم","Manage & Accredit Doctors and Their OTP Codes"],
["طلبات تسجيل الأطباء","Doctor Registration Requests"],["لا توجد طلبات.","No requests."],
["سجل المعاينات الحي — توثيق دخول الأطباء لملفات المرضى","Live Consultation Log — documenting doctors' access to patient files"],
["توثيق Dual-OTP مباشر","Live Dual-OTP Verification"],["نطاق الرصد:","Monitoring Scope:"],
["جدول الإنذار المبكر — رصد لحظي مجهول الهوية (ICD-10)","Early-Warning Table — anonymous real-time monitoring (ICD-10)"],
["خصوصية كاملة للمرضى","Full Patient Privacy"],
["متابعة الربط المشفر اللحظي للمنشآت الصحية","Live Encrypted Facility Link Monitoring"],
["بانل الإدارة ووزارة الصحة — غرفة القيادة والحوكمة (Admin Panel)","Admin & Ministry of Health Panel — Command & Governance (Admin Panel)"],
["1. سجل المعاينات الحي (Dual-OTP)","1. Live Consultation Log (Dual-OTP)"],
["2. الترصد الوبائي اللحظي","2. Real-Time Epidemiological Surveillance"],
["3. اعتماد الأطباء وأكوادهم","3. Doctor Accreditation & Codes"],
["4. المنشآت والتدقيق الأمني","4. Facilities & Security Audit"],
["تصدير المرضى (Excel)","Export Patients (Excel)"],["تصدير الأطباء (Excel)","Export Doctors (Excel)"],
["التصدير غير متاح","Export unavailable"],["حفظ / مشاركة الملف","Save / Share File"],
["تغيير الموقع","Change Location"],["حفظ واعتماد موقع العمل","Save & Confirm Workplace"],
["عيادة خاصة","Private Clinic"],["مستشفى حكومي","Government Hospital"],["مستشفى خاص","Private Hospital"],
["معتمد","Certified"],["مرفوض","Rejected"],["اعتماد","Approve"],["رفض","Reject"],["تعديل","Edit"],
["حذف الصور","Delete Photos"],["حذف","Delete"],["إزالة","Remove"],["إغلاق","Close"],["تأكيد","Confirm"],
["حفظ","Save"],["إرسال","Send"],["تحديث","Update"],["تبديل","Switch"],["طباعة","Print"],
["معاينة المرفق","Attachment Preview"],["التالي","Next"],["السابق","Previous"],
["مفعّل","Enabled"],["غير مفعّل","Disabled"],["مُفعّل: كود العرض الثابت يعمل.","Enabled: the fixed demo code works."],
["متوقف (أو الكود غير مضبوط على الخادم).","Stopped (or the code is not set on the server)."],
["دخول الفريق","Team Login"],
["كود دخول الفريق","Team Login Code"],["حساب الفريق","Team Account"],
["تفعيل بالكاميرا الأمامية","Activate with Front Camera"],
["أكّد البصمة...","Confirm fingerprint..."],["أهلًا بيك 👋","Welcome 👋"],["مرحباً","Welcome"],
["أبدأ","Start"],["ابدأ","Start"],["ابدا","Start"],["أسجل","Register"],["اسجل","Register"],
["نعم","Yes"],["لا","No"],["أو","or"],["كل","All"],["كود","Code"],["دواء","Medication"],["سكر","Glucose"],
["أنسولين","Insulin"],["انسولين","Insulin"],["سنة","year"],["7 أيام","7 days"],
["4 ساعات على الأقل","At least 4 hours"],["قاعدة الـ 4 ساعات:","The 4-hour rule:"],
["ساعة، بدءاً من","hour, starting from"],["قرص كل 12 ساعة","One tablet every 12 hours"],
["قرص / 12 وحدة","Tablet / 12 units"],["في الموعد","On time"],["أُخذت","Taken"],
["آخر تبرع","Last donation"],["متبرع","Donor"],["كارت الدم","Blood Card"],
["غير مسجلة","Not registered"],["لا توجد","None"],["لا يوجد","None"],
["السبب:","Reason:"],["الرسالة","Message"],["التقييم","Rating"],["التفاصيل","Details"],
["التسجيل","Registration"],["المصادقة","Authentication"],["المواعيد","Appointments"],
["الطبيب","Doctor"],["المريض","Patient"],["المنشأة","Facility"],
["مرافق عائلي آخر","Another Family Companion"],["مرافق عائلي","Family Companion"],
["أب (مرافق عائلي)","Father (family companion)"],["أم (مرافق عائلي)","Mother (family companion)"],
["أب","Father"],["أم","Mother"],["بمفردي","On my own"],["معي مرافق","I have a companion"],
["معي الطبيب الآن","The doctor is with me now"],["مريض بمفرده (شخصي)","Patient alone (personal)"],
["مريض بمفرده","Patient alone"],
/* conditions / governorates */
["ارتفاع ضغط الدم","High Blood Pressure"],["الضغط والقلب","Blood Pressure & Heart"],
["أمراض القلب","Heart Disease"],["السكري","Diabetes"],["الربو وحساسية الصدر","Asthma & Chest Allergy"],
["أمراض الكلى المزمنة","Chronic Kidney Disease"],["الكلى المزمنة","Chronic Kidney"],
["أمراض الكبد المزمنة","Chronic Liver Disease"],["الكبد المزمن","Chronic Liver"],
["الغدة الدرقية","Thyroid"],["النقرس","Gout"],["الأنيميا المزمنة","Chronic Anemia"],
["التهاب المفاصل الروماتويدي","Rheumatoid Arthritis"],["قرحة المعدة وارتجاع المريء","Stomach Ulcer & GERD"],
["قرحة المعدة","Stomach Ulcer"],["الصرع والأعصاب","Epilepsy & Neurology"],
["القاهرة","Cairo"],["الجيزة","Giza"],["الإسكندرية","Alexandria"],["الدقهلية","Dakahlia"],
["البحر الأحمر","Red Sea"],["البحيرة","Beheira"],["الفيوم","Fayoum"],["الغربية","Gharbia"],
["الإسماعيلية","Ismailia"],["المنوفية","Monufia"],["المنيا","Minya"],["القليوبية","Qalyubia"],
["الوادي الجديد","New Valley"],["السويس","Suez"],["الشرقية","Sharqia"],["أسوان","Aswan"],
["أسيوط","Asyut"],["بني سويف","Beni Suef"],["بورسعيد","Port Said"],["دمياط","Damietta"],
["جنوب سيناء","South Sinai"],["كفر الشيخ","Kafr El Sheikh"],["مطروح","Matrouh"],
["الأقصر","Luxor"],["قنا","Qena"],["شمال سيناء","North Sinai"],["سوهاج","Sohag"],
/* toasts / status */
["تم إغلاق جلسة المعاينة الحالية بأمان.","The current consultation session was closed safely."],
["تم إنهاء الجلسة وسحب صلاحية الطبيب فوراً.","Session ended and the doctor's access was revoked immediately."],
["تم تحديث المحافظة وجهة العمل بنجاح.","Governorate and workplace updated successfully."],
["تم تحديث كود QR / OTP للشيفت الحالي.","QR / OTP code updated for the current shift."],
["تم تسجيل الالتزام بالجرعة بنجاح.","Dose adherence recorded successfully."],
["تم تفعيل المسح السريع بالوجه.","Quick face scan enabled."],
["تم إلغاء المسح السريع وحذف بصمة الوجه.","Quick scan cancelled and faceprint deleted."],
["تم حذف الدواء من جدول التنبيهات.","Medication removed from the alert schedule."],
["تمت إضافة الدواء لجدول التنبيهات بنجاح.","Medication added to the alert schedule successfully."],
["تم حفظ إعدادات التنبيهات بنجاح.","Alert settings saved successfully."],
["تم حفظ الروشتة رقم","Prescription saved, number"],
["تعذر حفظ الروشتة.","Could not save the prescription."],
["تم التبديل إلى محفظة المريض المختار.","Switched to the selected patient's wallet."],
["تم التعرف على المريض","Patient recognized"],["تم اعتماد الطبيب","Doctor accredited"],
["تم الرفض وإبلاغ الطبيب بالسبب","Rejected and the doctor was notified of the reason"],
["تم إرسال طلبك. بانتظار رد الإدارة.","Your request was sent. Awaiting administration reply."],
["تم إرفاق شهادة الطب","Medical degree attached"],["تم إرفاق صورة الروشتة","Prescription photo attached"],
["تم إرفاق كارنيه مزاولة المهنة","Practice license card attached"],
["تم إيقاف الصلاحية","Access stopped"],["تم إيقاف وضع العرض","Demo mode stopped"],
["تم تفعيل وضع العرض","Demo mode enabled"],["تم التأكيد","Confirmed"],
["تعذر الإلغاء","Could not cancel"],["تعذر البحث","Search failed"],["تعذر التبديل","Switch failed"],
["تعذر التحقق","Verification failed"],["تعذر التحميل","Loading failed"],["تعذر التفعيل","Activation failed"],
["تعذر التنفيذ","Execution failed"],["تعذر الدخول","Sign-in failed"],["تعذر المسح","Scan failed"],
["تعذر تصدير الملف","Could not export the file"],["تعذّر الجدولة:","Scheduling failed:"],
["خطأ في التعرف:","Recognition error:"],["كود الإدارة غير صحيح.","Incorrect admin code."],
["سُجّل هذا الاطلاع في سجل وصول المريض باسم الطبيب.","This access was recorded in the patient's access log under the doctor's name."],
["سُجّل هذا الاطلاع في سجل وصول كل مريض باسم الطبيب.","This access was recorded in each patient's access log under the doctor's name."],
["يوثّق في النظام هوية الطبيب والمريض معاً","Documents both doctor and patient identity in the system"],
["ملفك لا يُفتح إلا بإذنك","Your file opens only with your permission"],
["🔐 موافقة مزدوجة","🔐 Dual Consent"],
/* examples / placeholders */
["مثال: هشام أو منى أو EG-MED-00000...","Example: Hesham or Mona or EG-MED-00000..."],
["مثال: د. كريم النجار — مستشفى دمياط العام","Example: Dr. Karim El-Naggar — Damietta General Hospital"],
["مثال: EG-MED-00000 أو EG-MED-00001","Example: EG-MED-00000 or EG-MED-00001"],
["مثال: E11 — السكري من النوع الثاني","Example: E11 — Type 2 Diabetes"],
["مثال: I10 — ارتفاع ضغط الدم أو بروتوكول كيماوي","Example: I10 — High blood pressure or chemotherapy protocol"],
["مثال: متبقي 3 جرعات كيماوي — الجلسة القادمة 2026-12-15","Example: 3 chemotherapy doses remaining — next session 2026-12-15"],
["مثال: أنسولين لانتوس أو كتافلام","Example: Insulin Lantus or Cataflam"],
["مثال: إنسولين","Example: Insulin"],["مثال: 10 وحدات","Example: 10 units"],
["مثال: 14 أو 35","Example: 14 or 35"],["مثال: 265","Example: 265"],["مثال: محمد","Example: Mohamed"],
["مثال:","Example:"],["د. ...","Dr. ..."],
["E11 — السكري من النوع الثاني","E11 — Type 2 Diabetes"],
["I10 — ارتفاع ضغط الدم الأساسي","I10 — Essential Hypertension"],
["J06 — التهاب الجهاز التنفسي العلوي","J06 — Upper Respiratory Infection"],
["J11 — الإنفلونزا الموسمية","J11 — Seasonal Influenza"],
["N18 — أمراض الكلى المزمنة (CKD)","N18 — Chronic Kidney Disease (CKD)"],
["C50 / Z51.1 — بروتوكول علاج أورام وجلسات كيماوي","C50 / Z51.1 — Oncology treatment & chemotherapy protocol"],
["بانادول إكسترا 500 مجم","Panadol Extra 500 mg"],["كتافلام 50 مجم (NSAID)","Cataflam 50 mg (NSAID)"],
["أوجمنتين 1 جم (بنسلين)","Augmentin 1 g (Penicillin)"],["سيبروفلوكساسين 500 مجم","Ciprofloxacin 500 mg"],
["ديكساميثازون (كورتيزون)","Dexamethasone (Cortisone)"],["كونجستال (دواء برد)","Congestal (cold medicine)"],
["ميتفورمين 500 — 8 مساءً","Metformin 500 — 8 PM"],
["جرّب: كتافلام، كونجستال، كورتيزون، أو أوجمنتين","Try: Cataflam, Congestal, cortisone, or Augmentin"],
["كتافلام + أسبرين؟","Cataflam + Aspirin?"],
/* chatbot / assistant */
["اسأل: إزاي أسجل؟ أو أدوية ممنوعة مع بعض","Ask: How do I register? Or drugs that must not be combined"],
["اسألني: «أدوية ممنوعة مع بعض»، «إزاي أسجل؟»، أو «إيه اللي مينفعش مع الأنسولين؟».","Ask me: “Drugs that must not be combined”, “How do I register?”, or “What must not be taken with insulin?”"],
["إزاي أسجل في الموقع؟","How do I register on the site?"],["إزاي أسجل؟","How do I register?"],
["إزاي أعمل كود QR للطبيب؟","How do I make a QR code for the doctor?"],["إزاي أعمل كود QR؟","How do I make a QR code?"],
["إزاي الدكتور يدخل على ملفي؟","How does the doctor access my file?"],
["إيه اللي مينفعش مع الأنسولين؟","What must not be taken with insulin?"],
["الأدوية الممنوعة مع بعض","Drugs That Must Not Be Combined"],
["ما هي جميع الأدوية الممنوعة مع بعض والأمراض المزمنة؟","What are all the drugs that must not be combined, and the chronic conditions?"],
["ما ينفعش تتاخد مع بعض","Must not be taken together"],["ممنوعة مع بعض","Must not be combined"],
["ما ينفعش","Not allowed"],["مينفعش","Not allowed"],["تتخلط","be mixed"],["تتاخد مع","be taken with"],
["أهم الأدوية الممنوع دمجها (خاصة مع الضغط والسكر والمعدة):","Most important drugs that must not be combined (especially with blood pressure, diabetes and stomach):"],
["أدوية يُحذر منها:","Drugs to beware of:"],["أدوية تتطلب حذر:","Drugs requiring caution:"],
["ممنوع تماماً:","Strictly forbidden:"],["ممنوع تماماً — هبوط مميت في الضغط.","Strictly forbidden — fatal drop in blood pressure."],
["ممنوع","Forbidden"],["تعارضات الأنسولين","Insulin Interactions"],["تعارض","Interaction"],
["تنبيه سلامة دوائية:","Drug Safety Alert:"],["تنبيه الحساسية:","Allergy Alert:"],
["البديل الآمن:","Safe alternative:"],["بديل آمن للألم:","Safe pain alternative:"],
["استشارات الأمراض المزمنة المتاحة بالمساعد:","Chronic-condition consultations available in the assistant:"],
["استشارات الأمراض المزمنة","Chronic Condition Consultations"],
["عايز استشارات ونصائح الأمراض المزمنة مثل الكلى والنقرس والربو والغدة","I want chronic-condition consultations and advice, like kidney, gout, asthma and thyroid"],
["اكتب اسم أي مرض مزمن وسأعرض لك إرشاداته والأدوية الممنوعة له:","Type the name of any chronic condition and I will show its guidance and forbidden drugs:"],
["استشارة طبية داخل منظومة المحفظة الصحية القومية","Medical consultation within the National Health Wallet system"],
["دليلك خطوة بخطوة • فحص التفاعلات • السكر والأنسولين","Your step-by-step guide • Interaction checks • Glucose & insulin"],
["طريقة التسجيل خطوة بخطوة:","Registration step by step:"],
["طريقة توليد كود QR / OTP:","How to generate the QR / OTP code:"],
["إرشادات يومية:","Daily guidance:"],
["1. اضغط على زر","1. Tap the button"],["1. اضغط على","1. Tap"],
["«إنشاء محفظة صحية كمريض»","“Create a Health Wallet as a Patient”"],
["2. اكتب اسمك ورقم هاتفك (والرقم القومي اختياري).","2. Enter your name and phone number (national ID optional)."],
["2. اختار حالتك (بمفردك / معك مرافق / معك الطبيب الآن).","2. Choose your status (alone / with a companion / with the doctor now)."],
["3. هتتفتح لك محفظتك فوراً بكود","3. Your wallet opens immediately with a code"],
["3. اعرض الكود للطبيب ويتغير مع كل شيفت جديد.","3. Show the code to the doctor; it changes with each new shift."],
["«بطاقة QR الخاصة بي»","“My QR Card”"],
[". اطلب منه كود التحقق الحالي وأدخله في الخانة.",". Ask them for the current verification code and enter it in the field."],
["خاص بك.","of your own."],
["حمّله من","Download it from"],
/* misc labels */
["| فصيلة الدم:","| Blood type:"],["| السجلات الطبية:","| Medical records:"],
["· العمر:","· Age:"],["· القيد:","· Registration:"],["· الهاتف:","· Phone:"],["· بصمة وجه:","· Faceprint:"],
["استشارة طبية لمرضى الكلى المزمنة (CKD):","Medical consultation for chronic kidney disease (CKD) patients:"],
["استشارة طبية لمرضى النقرس (Gout):","Medical consultation for gout patients:"],
["استشارة طبية لمرضى الربو وحساسية الصدر المزمنة:","Medical consultation for chronic asthma & chest allergy patients:"],
["استشارة طبية لمرضى الغدة الدرقية:","Medical consultation for thyroid patients:"],
["استشارة طبية لمرضى الكبد المزمن وقرحة المعدة:","Medical consultation for chronic liver & stomach ulcer patients:"],
["مرضى الكبد:","Liver patients:"],["مرضى قرحة المعدة وارتجاع المريء:","Stomach ulcer & GERD patients:"],
["يجب مراجعة جرعة الجلوكوفاج (ميتفورمين) والمضادات الحيوية مع طبيب الكلى حسب معدل الترشيح (eGFR).","Review Glucophage (metformin) and antibiotic doses with the kidney doctor according to eGFR."],
["المسكنات المضادة للالتهاب (كتافلام، فولتارين، بروفين) لأنها تقلل تدفق الدم للكلى وقد تدهور وظائفها.","Anti-inflammatory painkillers (Cataflam, Voltaren, Brufen) because they reduce blood flow to the kidneys and may worsen their function."],
["حاصرات بيتا غير الانتقائية (مثل إندرال) لأنها قد تضيق الشعب الهوائية، مع الحذر من المسكنات والأسبرين لمرضى الحساسية.","Non-selective beta blockers (like Inderal) because they may narrow the airways, with caution for painkillers and aspirin in allergy patients."],
["يُؤخذ دواء الغدة (إلتروكسين / يوثيروكس) صباحاً على الريق قبل الإفطار بـ 30 إلى 60 دقيقة.","Thyroid medicine (Eltroxin / Euthyrox) is taken in the morning on an empty stomach, 30 to 60 minutes before breakfast."],
["افصل بينه وبين حبوب الكالسيوم أو الحديد أو مضادات الحموضة بـ","Separate it from calcium or iron pills or antacids by"],
["مدرات البول الثيازيدية وبعض جرعات الأسبرين قد ترفع حمض البوليك وتثير النوبات (لا توقف أسبرين القلب دون طبيب).","Thiazide diuretics and some aspirin doses may raise uric acid and trigger attacks (do not stop cardiac aspirin without a doctor)."],
["شرب كمية كافية من الماء، وتقليل اللحوم الحمراء والكبدة والسردين والمشروبات الغازية السكرية.","Drink enough water, and reduce red meat, liver, sardines and sugary soft drinks."],
["تجنّب الجرعات العالية من الباراسيتامول أو المسكنات دون طبيب وتابع إنزيمات الكبد بانتظام.","Avoid high doses of paracetamol or painkillers without a doctor, and monitor liver enzymes regularly."],
["باراسيتامول بالجرعة التي يحددها الطبيب.","Paracetamol at the dose set by the doctor."],
["الأنسولين + كونكور أو سيبروفلوكساسين:","Insulin + Concor or Ciprofloxacin:"],
["الأنسولين وأدوية السكر + الكورتيزون:","Insulin & diabetes drugs + cortisone:"],
["يرفع السكر بشدة ويعاكس الأنسولين.","Raises glucose sharply and counteracts insulin."],
["خطر هبوط سكر أو إخفاء أعراض الهبوط.","Risk of low glucose or masking hypoglycemia symptoms."],
["أدوية السكر والمضادات:","Diabetes drugs & antibiotics:"],
["أدوية البرد (كونجستال/123) + مرضى الضغط:","Cold medicines (Congestal/123) + blood-pressure patients:"],
["ترفع ضغط الدم بشدة.","Raise blood pressure sharply."],
["أدوية السيولة (ماريفان) + المسكنات أو فلاجيل/سبتريم:","Blood thinners (Marevan) + painkillers or Flagyl/Septrim:"],
["خطر نزيف داخلي حاد.","Risk of severe internal bleeding."],
["المسكنات (كتافلام/بروفين/فولتارين) + الأسبرين أو الكورتيزون:","Painkillers (Cataflam/Brufen/Voltaren) + aspirin or cortisone:"],
["خطر حرق وقرحة ونزيف المعدة.","Risk of stomach burn, ulcer and bleeding."],
["الستاتين (أتور) + كلاريثرومايسين:","Statin (Ator) + Clarithromycin:"],
["خطر تلف العضلات وإصابة الكلى.","Risk of muscle damage and kidney injury."],
["النترات (دينيترا) + السيلدينافيل (فياجرا):","Nitrates (Dinitra) + Sildenafil (Viagra):"],
["الأفيونات (ترامادول) + المهدئات (زاناكس/فاليوم):","Opioids (Tramadol) + sedatives (Xanax/Valium):"],
["«الربو»","“Asthma”"],["«الغدة الدرقية»","“Thyroid”"],["«الكلى»","“Kidney”"],["«النقرس»","“Gout”"],
["سجل صحي عام","General Health Record"],["محفظة صحية","Health Wallet"],["المحفظة الصحية","Health Wallet"],
["— أو —","— or —"],["▾ إظهار قائمة الأقسام","▾ Show Sections Menu"],
["رسائل SMS للهواتف القديمة","SMS messages for old phones"],["مستمر / 7 أيام","Continuous / 7 days"],
["مثال: كونكور 5 مجم (صباحاً 08:00) + أسبوسيد 75 مجم (مساءً 20:00)","Example: Concor 5 mg (morning 08:00) + Aspocid 75 mg (evening 20:00)"],
["مجم","mg"],["صباحاً","morning"],["مساءً","evening"],["كونكور","Concor"],["أسبوسيد","Aspocid"],
["روشتة المريض المرفقة","Attached Patient Prescription"],["صورة الروشتة المرفقة","Attached Prescription Photo"],
["المرفقة","Attached"],["الكارنيه","License Card"],["الشهادة","Certificate"],["،",","],
];
D.sort(function(a,b){return b[0].length-a[0].length;});
var AR=/[\u0600-\u06FF]/;
function tr(s){
  if(!s||!AR.test(s))return s;
  var out=s;
  for(var i=0;i<D.length;i++){ if(out.indexOf(D[i][0])!==-1) out=out.split(D[i][0]).join(D[i][1]); }
  return out;
}
/* Reverse (en->ar) fallback for nodes whose Arabic original was lost
   (e.g. rendered in English, or an older build stored the English text
   as the "original" — that left 'Emergency Scan' stuck in Arabic mode).
   Only long, specific English phrases, longest first, so short words
   like "No"/"All" never mangle other text or personal data. */
var RD=D.filter(function(p){return p[1]&&p[1].length>=8;})
        .slice().sort(function(a,b){return b[1].length-a[1].length;});
function untr(s){
  if(!s)return s;
  var out=s;
  for(var i=0;i<RD.length;i++){ if(out.indexOf(RD[i][1])!==-1) out=out.split(RD[i][1]).join(RD[i][0]); }
  return out;
}
var origText=new WeakMap(), origAttr=new WeakMap(), applying=false;
function skip(el){
  while(el){ if(el.id&&(el.id==='nhw-draft-section'||el.id==='x-pending'))return true;
    if(el.id&&/tour/i.test(el.id))return true;
    if(el.className&&typeof el.className==='string'&&/tour/i.test(el.className))return true;
    el=el.parentElement; }
  return false;
}
function walk(root,en){
  if(!root)return;
  var tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:function(n){
    var p=n.parentElement; if(!p)return NodeFilter.FILTER_REJECT;
    var t=p.tagName; if(t==='SCRIPT'||t==='STYLE'||t==='TEXTAREA')return NodeFilter.FILTER_REJECT;
    if(skip(p))return NodeFilter.FILTER_REJECT;
    return NodeFilter.FILTER_ACCEPT;}});
  var n; while((n=tw.nextNode())){
    if(en){
      /* Only an Arabic value may become the stored original. Storing our
         own English translation here is what stuck 'Emergency Scan' in
         Arabic mode: switching back "restored" the English text. */
      if(AR.test(n.nodeValue))origText.set(n,n.nodeValue);
      else if(!origText.has(n)||!AR.test(origText.get(n)))origText.set(n,untr(n.nodeValue));
      var v=tr(origText.get(n)); if(n.nodeValue!==v)n.nodeValue=v; }
    else if(AR.test(n.nodeValue)){ origText.set(n,n.nodeValue); }
    else if(origText.has(n)&&AR.test(origText.get(n))){
      if(n.nodeValue!==origText.get(n))n.nodeValue=origText.get(n); }
    else { var u=untr(n.nodeValue);
      if(u!==n.nodeValue){ origText.set(n,u); n.nodeValue=u; } }
  }
  var els=root.querySelectorAll?root.querySelectorAll('[placeholder],[title],[aria-label]'):[];
  els.forEach(function(el){ if(skip(el))return;
    ['placeholder','title','aria-label'].forEach(function(a){
      if(!el.hasAttribute(a))return; var key=el; var store=origAttr.get(key)||{};
      var cur=el.getAttribute(a);
      if(en){ if(AR.test(cur))store[a]=cur;
        else if(!(a in store)||!AR.test(store[a]))store[a]=untr(cur);
        origAttr.set(key,store);
        var v=tr(store[a]); if(cur!==v)el.setAttribute(a,v); }
      else if(AR.test(cur)){ store[a]=cur; origAttr.set(key,store); }
      else if((a in store)&&AR.test(store[a])){ if(cur!==store[a])el.setAttribute(a,store[a]); }
      else { var u=untr(cur);
        if(u!==cur){ store[a]=u; origAttr.set(key,store); el.setAttribute(a,u); } }
    });});
  if(document.title){
    if(en){ if(AR.test(document.title))walk._t=document.title;
      else if(!walk._t||!AR.test(walk._t))walk._t=untr(document.title);
      document.title=tr(walk._t); }
    else if(AR.test(document.title))walk._t=document.title;
    else if(walk._t&&AR.test(walk._t))document.title=walk._t;
    else { var tu=untr(document.title);
      if(tu!==document.title){ walk._t=tu; document.title=tu; } } }
}
function lang(){ try{return localStorage.getItem('nhw_lang')==='en'?'en':'ar';}catch(e){return 'ar';} }
function apply(){ if(applying)return; applying=true;
  try{ walk(document.body,lang()==='en'); }catch(e){}
  applying=false; }
window.syncSiteLanguage=function(){ apply(); setTimeout(apply,120); setTimeout(apply,600); };
var mo=new MutationObserver(function(muts){
  if(applying)return;
  var en=lang()==='en';
  applying=true;
  try{ muts.forEach(function(m){
    if(m.type==='characterData'){ var n=m.target;
      /* The observer fires after apply() reset `applying`, so it also sees
         our own English translations. Never store those as the original —
         that poisoned the restore and left English in Arabic mode. */
      if(n.parentElement&&!skip(n.parentElement)){
        if(en&&AR.test(n.nodeValue)){
          origText.set(n,n.nodeValue); var v=tr(n.nodeValue); if(v!==n.nodeValue)n.nodeValue=v; }
        else if(!en&&!AR.test(n.nodeValue)){
          var u=untr(n.nodeValue);
          if(u!==n.nodeValue){ origText.set(n,u); n.nodeValue=u; } } } }
    m.addedNodes&&m.addedNodes.forEach(function(node){
      if(node.nodeType===1)walk(node,en);
      else if(node.nodeType===3&&node.parentElement&&!skip(node.parentElement)){
        if(en&&AR.test(node.nodeValue)){
          origText.set(node,node.nodeValue); var v=tr(node.nodeValue); if(v!==node.nodeValue)node.nodeValue=v; }
        else if(!en&&!AR.test(node.nodeValue)){
          var u=untr(node.nodeValue);
          if(u!==node.nodeValue){ origText.set(node,u); node.nodeValue=u; } } }
    });}); }catch(e){}
  applying=false;
});
function init(){ apply(); setTimeout(apply,400); setTimeout(apply,1500);
  if(document.body)mo.observe(document.body,{childList:true,subtree:true,characterData:true}); }
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init); else init();
})();
