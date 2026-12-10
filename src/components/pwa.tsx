'use client';

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// حدث التثبيت يصل مرة واحدة باكراً؛ نحفظه على مستوى الوحدة لتستعمله أي واجهة تُرسم لاحقاً.
let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; emit(); });
  window.addEventListener("appinstalled", () => { deferred = null; installed = true; emit(); });
}
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

const isStandalone = () =>
  typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
const isIOS = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);

/** حالة التثبيت: «installed» مثبّت، «prompt» يمكن التثبيت بنقرة، «ios» تعليمات Safari، «none» غير متاح. */
export function useInstall() {
  const state = useSyncExternalStore(
    subscribe,
    () => (installed || isStandalone() ? "installed" : deferred ? "prompt" : isIOS() ? "ios" : "none"),
    () => "none" as const
  ) as "installed" | "prompt" | "ios" | "none";
  const install = async () => {
    if (!deferred) return false;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    emit();
    return outcome === "accepted";
  };
  return { state, install };
}

/** تسجيل عامل الخدمة (في الإنتاج فقط حتى لا يتعارض مع التحديث الفوري أثناء التطوير). */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}

function IosSteps() {
  return (
    <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">
      <li>افتح المنصة في متصفح <b className="text-foreground">Safari</b>.</li>
      <li>اضغط زر المشاركة <Share className="inline h-4 w-4 align-text-bottom" aria-label="مشاركة" />.</li>
      <li>اختر <b className="text-foreground">«إضافة إلى الشاشة الرئيسية»</b>.</li>
    </ol>
  );
}

/** بطاقة التثبيت في الإعدادات. */
export function InstallAppCard() {
  const { state, install } = useInstall();
  const [showIos, setShowIos] = useState(false);
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="space-y-1">
          <p className="flex items-center gap-2 font-semibold"><Smartphone className="h-4 w-4 text-primary" /> تثبيت التطبيق على الهاتف</p>
          <p className="text-sm text-muted-foreground">
            {state === "installed" ? "المنصة مثبّتة على هذا الجهاز." : "أيقونة على الشاشة الرئيسية، وفتح سريع بملء الشاشة دون شريط المتصفح."}
          </p>
          {showIos && <IosSteps />}
          {state === "none" && <p className="text-xs text-muted-foreground">افتح المنصة من هاتفك عبر Chrome (أندرويد) أو Safari (آيفون) لتثبيتها.</p>}
        </div>
        {state === "prompt" && <Button onClick={install}><Download /> تثبيت</Button>}
        {state === "ios" && !showIos && <Button variant="outline" onClick={() => setShowIos(true)}><Download /> كيف أثبّته؟</Button>}
      </CardContent>
    </Card>
  );
}

const DISMISS_KEY = "ostadi-install-dismissed";

/** شريط صغير على الهاتف يقترح التثبيت مرة واحدة (يُخفى نهائياً عند إغلاقه). */
export function InstallBanner() {
  const { state, install } = useInstall();
  const [dismissed, setDismissed] = useState(true);
  const [showIos, setShowIos] = useState(false);
  useEffect(() => {
    try { setDismissed(localStorage.getItem(DISMISS_KEY) === "1"); } catch { setDismissed(false); }
  }, []);
  if (dismissed || (state !== "prompt" && state !== "ios")) return null;
  const close = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, "1"); } catch { /* التخزين غير متاح */ }
  };
  return (
    <div className="mb-4 rounded-xl border bg-card p-3 shadow-card lg:hidden" role="region" aria-label="تثبيت التطبيق">
      <div className="flex items-center gap-3">
        <img src="/icons/icon-192.png" alt="" className="h-10 w-10 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">ثبّت «أستاذي» على هاتفك</p>
          <p className="text-xs text-muted-foreground">فتح أسرع من الشاشة الرئيسية.</p>
        </div>
        {state === "prompt" ? (
          <Button size="sm" onClick={async () => { if (await install()) close(); }}>تثبيت</Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setShowIos((v) => !v)}>كيف؟</Button>
        )}
        <button type="button" onClick={close} aria-label="إغلاق" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
      </div>
      {showIos && <div className="mt-3 border-t pt-3"><IosSteps /></div>}
    </div>
  );
}
