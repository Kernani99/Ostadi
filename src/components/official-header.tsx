'use client';

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * شعارا الوثائق الرسمية، مستضافان داخل المشروع (public/emblems).
 * سابقاً كانا يُحمَّلان من مشروع Firebase آخر حُذفت منه الملفات (404) فظهرت الترويسة فارغة.
 */
export const EMBLEMS = {
  algeria: "/emblems/algeria-emblem.svg",
  ministry: "/emblems/ministry-education.svg",
} as const;

/** علم الجزائر (أبعاده الرسمية 3:2) — بديل مضمَّن إن غاب ملف الشعار الوطني. */
export function AlgeriaFlag({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 900 600" role="img" aria-label="علم الجزائر" className={cn("h-10 w-auto", className)}>
      <path fill="#fff" d="M0 0h900v600H0z" />
      <path fill="#006233" d="M0 0h450v600H0z" />
      <path fill="#d21034" d="M579.904 225a150 150 0 1 0 0 150 120 120 0 1 1 0-150M585 300l-135.676-44.084 83.852 115.413V228.671L449.324 344.084z" />
    </svg>
  );
}

function Emblem({ src, alt, fallback, className }: { src: string; alt: string; fallback?: ReactNode; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback ?? <span className={cn("block", className)} aria-hidden="true" />}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      // الصورة قد تفشل قبل أن يرتبط React بالصفحة فيفوته onError؛ نفحص حالتها عند الربط.
      ref={(el) => { if (el?.complete && el.naturalWidth === 0) setFailed(true); }}
      className={cn("object-contain", className)}
    />
  );;
}

type OfficialHeaderProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  wilaya?: string;
  schoolYear?: string;
  /** سطر معلومات إضافي تحت العنوان (الأستاذ، المؤسسة...). */
  children?: ReactNode;
  className?: string;
};

/** ترويسة الوثيقة الرسمية: الشعار الوطني، الجمهورية، الوزارة، المديرية، ثم عنوان الوثيقة. */
export function OfficialHeader({ title, subtitle, wilaya, schoolYear, children, className }: OfficialHeaderProps) {
  return (
    <header className={cn("mb-5 space-y-3 text-black", className)}>
      <div className="flex items-start justify-between gap-3">
        <Emblem src={EMBLEMS.algeria} alt="شعار الجمهورية الجزائرية" className="h-16 w-16 shrink-0" fallback={<AlgeriaFlag className="h-10 shrink-0" />} />
        <div className="flex-1 space-y-0.5 text-center leading-snug">
          <p className="text-sm font-bold">الجمهورية الجزائرية الديمقراطية الشعبية</p>
          <p className="text-sm font-bold">وزارة التربية الوطنية</p>
        </div>
        <Emblem src={EMBLEMS.ministry} alt="شعار وزارة التربية الوطنية" className="h-16 w-16 shrink-0" />
      </div>
      <div className="flex justify-between gap-3 text-xs">
        <span>مديرية التربية لولاية: {wilaya || "........"}</span>
        <span>السنة الدراسية: {schoolYear || "........"}</span>
      </div>
      <div className="space-y-1 border-y border-black/70 py-2 text-center">
        <h1 className="text-lg font-bold">{title}</h1>
        {subtitle && <p className="text-sm">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs">{children}</div>}
    </header>
  );
}

/** شعار منفرد لترويسات الطباعة المخصّصة (مثل الكراس اليومي بالوضع الأفقي). */
export function OfficialEmblem({ kind, className }: { kind: keyof typeof EMBLEMS; className?: string }) {
  return kind === "algeria" ? (
    <Emblem src={EMBLEMS.algeria} alt="شعار الجمهورية الجزائرية" className={cn("h-12 w-12 shrink-0", className)} fallback={<AlgeriaFlag className="h-8 shrink-0" />} />
  ) : (
    <Emblem src={EMBLEMS.ministry} alt="شعار وزارة التربية الوطنية" className={cn("h-12 w-12 shrink-0", className)} />
  );
}
