'use client';

import { useEffect, useRef } from 'react';

/**
 * يفتح نافذة الطباعة مرة واحدة فقط عندما تصبح الصفحة جاهزة.
 * - مرة واحدة: سابقاً كان أي تحديث للبيانات (لقطة Firestore جديدة) يعيد فتح نافذة الطباعة.
 * - بعد تحميل الخط ورسم الصفحة: بدل مهلة ثابتة قد تكون قصيرة على جهاز بطيء فيُطبع خط احتياطي.
 */
export function useAutoPrint(ready: boolean) {
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    let cancelled = false;
    const fonts = typeof document !== 'undefined' && document.fonts ? document.fonts.ready : Promise.resolve();
    void fonts.then(() => {
      // إطاران: يضمنان أن المتصفح أنهى التخطيط والرسم قبل لقطة الطباعة.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (cancelled || done.current) return;
        done.current = true;
        window.print();
      }));
    });
    return () => { cancelled = true; };
  }, [ready]);
}
