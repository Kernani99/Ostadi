'use client';

import { Fragment, Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { collection, doc, query, where } from "firebase/firestore";
import { addDays, format, parseISO } from "date-fns";
import { ar } from "date-fns/locale";
import { Loader2 } from "lucide-react";

import { OfficialHeader } from "@/components/official-header";
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import { useAutoPrint } from "@/hooks/use-auto-print";
import { TERMS, schoolStartYear, type TermNo } from "@/lib/school-calendar";
import { sessionsForDate, termRange, type DaySession } from "@/lib/timetable";
import type { Institution, ProfessorProfile, TimetableEntry } from "@/lib/types";

/**
 * كراس يومي فارغ للملء باليد: اليوم والتاريخ والتوقيت والمستوى تُملأ من جدول التوقيت،
 * وأعمدة التعلمات ومحتوى التعلم والملاحظة تبقى فارغة.
 * المعاملات: month=yyyy-MM لشهر واحد، أو term=1..3 لفصل كامل.
 */
const BLANK_ROWS_WITHOUT_TIMETABLE = 14;

function BlankLog() {
  const firestore = useFirestore();
  const { user } = useUser();
  const params = useSearchParams();
  const monthParam = params.get("month") ?? "";
  const termParam = Number(params.get("term"));

  const { from, to, label } = useMemo(() => {
    if (/^\d{4}-\d{2}$/.test(monthParam)) {
      const first = parseISO(`${monthParam}-01`);
      const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
      return { from: format(first, "yyyy-MM-dd"), to: format(last, "yyyy-MM-dd"), label: format(first, "MMMM yyyy", { locale: ar }) };
    }
    const term = (termParam === 1 || termParam === 2 || termParam === 3 ? termParam : 1) as TermNo;
    return { ...termRange(term, schoolStartYear()), label: TERMS[term].label };
  }, [monthParam, termParam]);

  const { data: profile, isLoading: l1 } = useDoc<ProfessorProfile>(useMemoFirebase(() => (user ? doc(firestore, "professor_profile", user.uid) : null), [firestore, user]));
  const { data: institutions, isLoading: l2 } = useCollection<Institution>(useMemoFirebase(() => (user ? query(collection(firestore, "institutions"), where("userId", "==", user.uid)) : null), [firestore, user]));
  const { data: entries, isLoading: l3 } = useCollection<TimetableEntry>(useMemoFirebase(() => (user ? query(collection(firestore, "timetable_entries"), where("userId", "==", user.uid)) : null), [firestore, user]));
  const isLoading = !user || l1 || l2 || l3;

  const instName = useMemo(() => new Map(institutions?.map((i) => [i.id, i.name])), [institutions]);
  const multiInst = (institutions?.length ?? 0) > 1;

  /** أيام الفترة التي فيها حصص في جدول التوقيت، مع حصص كل يوم. */
  const days = useMemo(() => {
    const out: { date: Date; sessions: DaySession[] }[] = [];
    for (let d = parseISO(from), end = parseISO(to); d <= end; d = addDays(d, 1)) {
      const sessions = sessionsForDate(d, entries, institutions);
      if (sessions.length) out.push({ date: d, sessions });
    }
    return out;
  }, [from, to, entries, institutions]);

  useAutoPrint(!isLoading);

  if (isLoading) return <div className="flex h-screen items-center justify-center gap-2"><Loader2 className="h-6 w-6 animate-spin" /> جارٍ تحضير الكراس…</div>;

  const teacher = `${profile?.lastName ?? ""} ${profile?.firstName ?? ""}`.trim();
  const cell = "border border-black px-1.5 py-1 align-middle";
  const writeCell = `${cell} h-[1.45cm]`;

  return (
    <div className="bg-white p-3 text-[9.5pt] text-black" dir="rtl">
      <title>{`الكراس اليومي (للملء) — ${label}`}</title>
      <style>{`
        @page { size: A4 landscape; margin: 0.8cm; }
        @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
        thead { display: table-header-group; }
        tr { break-inside: avoid; }
      `}</style>

      <OfficialHeader title={`الكراس اليومي — ${label}`} subtitle="مادة التربية البدنية والرياضية" wilaya={profile?.wilaya} schoolYear={profile?.schoolYear}>
        <span>الأستاذ(ة): {teacher || "........"}</span>
        <span>المؤسسة: {institutions?.map((i) => i.name).join(" — ") || "........"}</span>
      </OfficialHeader>

      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[11%]" />
          <col className="w-[9%]" />
          <col className="w-[11%]" />
          <col className="w-[24%]" />
          <col className="w-[27%]" />
          <col className="w-[18%]" />
        </colgroup>
        <thead>
          <tr className="bg-gray-100">
            <th className={cell}>اليوم / التاريخ</th>
            <th className={cell}>التوقيت<br /><span className="text-[8pt] font-normal">من — إلى</span></th>
            <th className={cell}>المستوى</th>
            <th className={cell}>التعلمات</th>
            <th className={cell}>محتوى التعلم</th>
            <th className={cell}>الملاحظة</th>
          </tr>
        </thead>
        <tbody>
          {days.length > 0 ? days.map(({ date, sessions }) => (
            <Fragment key={date.toISOString()}>
              {sessions.map((s, i) => (
                <tr key={s.slot}>
                  {i === 0 && (
                    <td className={`${cell} text-center font-semibold`} rowSpan={sessions.length}>
                      {format(date, "EEEE", { locale: ar })}<br />
                      <span className="font-normal" dir="ltr">{format(date, "dd/MM/yyyy")}</span>
                    </td>
                  )}
                  <td className={`${writeCell} whitespace-nowrap text-center`} dir="ltr">{s.start} - {s.end}</td>
                  <td className={`${cell} text-center`}>
                    {s.level ?? s.label}
                    {multiInst && s.institutionId && instName.get(s.institutionId) && <div className="text-[8pt]">{instName.get(s.institutionId)}</div>}
                  </td>
                  <td className={cell} />
                  <td className={cell} />
                  <td className={cell} />
                </tr>
              ))}
            </Fragment>
          )) : Array.from({ length: BLANK_ROWS_WITHOUT_TIMETABLE }, (_, i) => (
            <tr key={i}>
              <td className={writeCell} /><td className={cell} /><td className={cell} /><td className={cell} /><td className={cell} /><td className={cell} />
            </tr>
          ))}
        </tbody>
      </table>
      {days.length === 0 && <p className="mt-2 text-[8.5pt] print:hidden">جدول التوقيت فارغ، لذلك طُبعت أسطر فارغة. املأ جدول التوقيت ليُكتب اليوم والتوقيت والمستوى تلقائياً.</p>}

      <div className="mt-8 flex justify-between px-8 text-sm">
        <span>إمضاء الأستاذ(ة)</span>
        <span>تأشيرة المدير(ة)</span>
      </div>
    </div>
  );
}

export default function DailyLogBlankPrintPage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center">جارٍ التحميل…</div>}>
      <BlankLog />
    </Suspense>
  );
}
