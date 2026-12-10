# أستاذي

منصة لأستاذ التربية البدنية والرياضية في الابتدائي: التلاميذ، الأقسام، المناداة، التقييم (تشخيصي / مستمر / بالحصة)، ووثائق الأستاذ.

Next.js 15 (App Router) · React 19 · Firebase Auth + Firestore · Tailwind CSS.

## التشغيل

```bash
npm install
cp .env.example .env.local   # ثم املأ القيم
npm run dev                  # http://localhost:4000
```

`npm run build` للبناء، `npm run typecheck` لفحص الأنواع.

## الحماية

- **عزل البيانات** تفرضه `firestore.rules` في الخادم: كل مستند مملوك لصاحبه (`userId`)، والحساب يجب أن يكون بريده مفعَّلاً. بوابة الواجهة (`src/firebase/client-provider.tsx`) لتجربة الاستخدام فقط.
- بعد أي تعديل على القواعد: `firebase deploy --only firestore:rules`.
- **المساعد الذكي** موقوف حالياً (قيد التطوير؛ يُفعَّل بـ `AI_ASSISTANT_ENABLED=true`). عند تفعيله يمرّ عبر `/api/ai-assistant`: يتحقق من رمز هوية Firebase، يحدّ المعدّل لكل مستخدم، ويحتفظ بمفتاح Anthropic في الخادم.
- **ترويسات الأمان** (CSP، HSTS، منع التأطير…) في `next.config.mjs`.

## إعدادات مطلوبة في لوحة Firebase / Google Cloud

1. تقييد مفتاح الويب (API key) على نطاقات الموقع فقط (HTTP referrers) وعلى واجهتي Identity Toolkit و Firestore.
2. **الكابتشا (App Check + reCAPTCHA v3):**
   - أنشئ مفتاح reCAPTCHA v3 لنطاق موقعك من <https://www.google.com/recaptcha/admin/create>.
   - Firebase Console ← App Check ← Apps ← تطبيق الويب ← reCAPTCHA ← الصق **المفتاح السري**.
   - ضع **مفتاح الموقع** في `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` في إعدادات الاستضافة ثم أعد النشر.
   - بعد التأكد من أن الموقع يعمل: App Check ← APIs ← اضغط **Enforce** على Cloud Firestore و Authentication.
3. Authentication ← Settings: تفعيل *Email enumeration protection* وسياسة كلمات المرور (8 أحرف على الأقل).
4. حصر النطاقات المصرَّح بها (Authorized domains) في نطاقات الموقع.

## التصميم (Design System)

كل الصفحات تستهلك نظاماً واحداً؛ لا ألوان ولا ظلال مكتوبة مباشرة.

| الطبقة | المكان | المحتوى |
|---|---|---|
| الرموز (Tokens) | `src/app/globals.css` | ألوان HSL (فاتح/داكن)، `--radius`، الظلال `--shadow-*`، الحركة `--ease-*` و`--duration-*`، ارتفاع الترويسة والشريط السفلي |
| Tailwind | `tailwind.config.ts` | `shadow-xs/card/raised/pop`، `duration-fast/base/slow`، `ease-out`، `animate-fade-up/fade-in/scale-in/pop-check` |
| أدوات CSS | `globals.css` | `.skeleton` (وميض تحميل)، `.stagger` (ظهور متتابع)، `.pressable` (ضغطة لمس)، `.lift` (ارتفاع عند المرور)، `.sticky-col` (عمود مثبّت)، `.pb-safe/.pt-safe` |
| المكوّنات | `src/components/ui` | `Button` (`loading` يمنع النقر المتكرر)، `IconButton` (أيقونة + تلميح + تسمية وصولية)، `Card interactive`، `Dialog` (نافذة سفلية Bottom Sheet في الهاتف) |
| الحالات | `src/components/states` | `EmptyState`، `NoResultsState`، `ErrorState`، `TableSkeleton`، `StatsSkeleton`، `ResultCount` |

قواعد: الإجراء الرئيسي واحد في كل شاشة؛ كل أيقونة بلا نص تُلفّ بـ `IconButton`؛ كل حذف يمرّ بتأكيد يسمّي العنصر؛ كل حفظ يستعمل `loading`؛ الحركات تُلغى تلقائياً مع «تقليل الحركة». الوضع الداكن عبر الصنف `.dark`، وصفحات الطباعة تبقى أبيض/أسود دائماً.
