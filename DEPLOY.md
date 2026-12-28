# نشر NHW (فرونت + باك إند)

## Vercel (الأسهل — المشروع مهيأ أصلًا بـ vercel.json + api/index.js)
1. اربط حساب Vercel المجاني من رابط الربط اللي بعتهولك أبو هزاع.
2. بعد الربط، أبو هزاع يقدر ينشر النسخة دي مباشرة ويبعتلك الرابط العام.
   أو بنفسك: vercel.com → Add New Project → ارفع المجلد ده → Deploy (من غير أي إعدادات).
3. اختياري: Environment Variables: DATABASE_URL (Postgres/Neon) للحفظ الدائم،
   GEMINI_API_KEY + GEMINI_MODELS للمساعد الذكي، NHW_DEV_CODE لمنطقة المطورين.

## Render (مجاني)
1. render.com → New Web Service → ارفع الريبو/المجلد (فيه render.yaml جاهز).
2. Start: npm start — البورت بييجي من PORT تلقائيًا.

## محلي
npm install && npm start → http://localhost:8080
