'use client';

import { Fragment, Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { collection, doc, query, where } from "firebase/firestore";
import { format } from "date-fns";
import { ar } from "date-fns/locale";
import { Loader2 } from "lucide-react";

import { OfficialHeader } from "@/components/official-header";
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import { useAutoPrint } from "@/hooks/use-auto-print";
import { STATUSES, addCounts, buildRows, pct, statusShort } from "@/lib/attendance";
import { getWeeksOfMonth, sessionsPerWeek } from "@/lib/school-calendar";
import type { Attendance, Department, Institution, ProfessorProfile, Student } from "@/lib/types";

/**
 * قائمة الشهر: لكل تلميذ سطر فيه حالة كل حصة (ح / غ / م / بل) ثم المجاميع ونسبة الغياب.
 * الخانات غير المسجّلة تبقى فارغة لتُملأ يدوياً.
 * المعاملات: institutionId + level + month (yyyy-MM)، واختيارياً departmentId لفوج واحد.
 */
function MonthList() {
  const firestore = useFirestore();
  const { user } = useUser();
  const params = useSearchParams();
  const institutionId = params.get("institutionId") ?? "";
  const level = params.get("level") ?? "";
  const month = params.get("month") ?? "";
  const departmentId = params.get("departmentId") ?? "";
  const valid = !!institutionId && !!level && /^\d{4}-\d{2}$/.test(month);

  const { data: profile, isLoading: l1 } = useDoc<ProfessorProfile>(useMemoFirebase(() => (user ? doc(firestore, "professor_profile", user.uid) : null), [firestore, user]));
  const { data: institution, isLoading: l2 } = useDoc<Institution>(useMemoFirebase(() => (user && institutionId ? doc(firestore, "institutions", institutionId) : null), [firestore, user, institutionId]));
  const { data: students, isLoading: l3 } = useCollection<Student>(useMemoFirebase(
    () => (user && valid ? query(collection(firestore, "students"), where("userId", "==", user.uid), where("institutionId", "==", institutionId), where("level", "==", level)) : null),
    [firestore, user, valid, institutionId, level]
  ));
  const { data: attendances, isLoading: l4 } = useCollection<Attendance>(useMemoFirebase(
    () => (user && valid ? query(collection(firestore, "attendances"), where("userId", "==", user.uid), where("institutionId", "==", institutionId), where("month", "==", month)) : null),
    [firestore, user, valid, institutionId, month]
  ));
  const { data: departments } = useCollection<Department>(useMemoFirebase(
    () => (user && valid ? query(collection(firestore, "departments"), where("userId", "==", user.uid), where("institutionId", "==", institutionId)) : null),
    [firestore, user, valid, institutionId]
  ));
  const isLoading = !user || l1 || l2 || l3 || l4;

  const monthDate = useMemo(() => (valid ? new Date(`${month}-01T12:00:00`) : new Date()), [valid, month]);
  const weeks = useMemo(() => getWeeksOfMonth(monthDate), [monthDate]);
  const perWeek = sessionsPerWeek(level);
  const sessions = perWeek === 2 ? [1, 2] : [1];

  const rows = useMemo(() => {
    const list = (students ?? []).filter((s) => !departmentId || s.departmentId === departmentId);
    return buildRows(list, attendances ?? []);
  }, [students, attendances, departmentId]);
  const total = useMemo(() => addCounts(rows.map((r) => r.counts)), [rows]);
  const deptName = new Map(departments?.map((d) => [d.id, d.name]));

  useAutoPrint(!isLoading && rows.length > 0);

  if (isLoading) return <div className="flex h-screen items-center justify-center gap-2"><Loader2 className="h-6 w-6 animate-spin" /> جارٍ تحضير قائمة الشهر…</div>;
  if (!valid || rows.length === 0) return <div className="flex h-screen items-center justify-center p-6 text-center">لا يوجد تلاميذ لهذا المستوى في المؤسسة المحددة.</div>;

  const monthLabel = format(monthDate, "MMMM yyyy", { locale: ar });
  const teacher = `${profile?.lastName ?? ""} ${profile?.firstName ?? ""}`.trim();
  const cell = "border border-black px-0.5 py-1 text-center";

  return (
    <div className="bg-white p-3 text-[9pt] text-black" dir="rtl">
      <title>{`قائمة المناداة — ${level} — ${monthLabel}`}</title>
      <style>{`
        @page { size: A4 portrait; margin: 0.8cm; }
        @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
        thead { display: table-header-group; }
        tr { break-inside: avoid; }
      `}</style>

      <OfficialHeader
        title={`قائمة المناداة الشهرية — ${monthLabel}`}
        subtitle="مادة التربية البدنية والرياضية"
        wilaya={profile?.wilaya}
        schoolYear={profile?.schoolYear}
      >
        <span>المؤسسة: {institution?.name ?? "........"}</span>
        <span>المستوى: {level}{departmentId && deptName.get(departmentId) ? ` — ${deptName.get(departmentId)}` : ""}</span>
        <span>الأستاذ(ة): {teacher || "........"}</span>
      </OfficialHeader>

      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-gray-100">
            <th className={`${cell} w-6`} rowSpan={2}>الرقم</th>
            <th className={`${cell} text-start`} rowSpan={2}>اللقب والاسم</th>
            {weeks.map((w) => <th key={w} className={cell} colSpan={sessions.length}>الأسبوع {w}</th>)}
            <th className={cell} colSpan={4}>المجموع</th>
            <th className={`${cell} w-12`} rowSpan={2}>نسبة الغياب</th>
          </tr>
          <tr className="bg-gray-100">
            {weeks.map((w) => sessions.map((n) => <th key={`${w}-${n}`} className={`${cell} w-7 text-[8pt] font-normal`}>{sessions.length > 1 ? `ح${n}` : ""}</th>))}
            <th className={`${cell} w-6`}>ح</th>
            <th className={`${cell} w-6`}>غ</th>
            <th className={`${cell} w-6`}>م</th>
            <th className={`${cell} w-6`}>بل</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ student, records, counts }, i) => (
            <tr key={student.id}>
              <td className={cell}>{i + 1}</td>
              <td className="whitespace-nowrap border border-black px-1.5 py-1">
                {student.lastName} {student.firstName}
                {student.status === "exempt" && <span className="ms-1 text-[8pt]">(معفى)</span>}
              </td>
              {weeks.map((w) => (
                <Fragment key={w}>
                  {sessions.map((n) => <td key={n} className={`${cell} font-bold`}>{statusShort(records[`${w}_${n}`])}</td>)}
                </Fragment>
              ))}
              <td className={cell}>{counts.present || ""}</td>
              <td className={`${cell} font-bold`}>{counts.absent || ""}</td>
              <td className={cell}>{counts.justified || ""}</td>
              <td className={cell}>{counts.noOutfit || ""}</td>
              <td className={cell}>{counts.recorded ? pct(counts.absenceRate) : ""}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-gray-100 font-bold">
            <td className={`${cell} text-start`} colSpan={2 + weeks.length * sessions.length}>المجموع — {rows.length} تلميذ</td>
            <td className={cell}>{total.present}</td>
            <td className={cell}>{total.absent}</td>
            <td className={cell}>{total.justified}</td>
            <td className={cell}>{total.noOutfit}</td>
            <td className={cell}>{pct(total.absenceRate)}</td>
          </tr>
        </tfoot>
      </table>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
        {STATUSES.map((s) => <span key={s.value}><b>{s.short}</b>: {s.label}</span>)}
        <span>نسبة الغياب = (غ + م) ÷ الحصص المسجّلة</span>
      </div>
      <div className="mt-10 flex justify-between px-8 text-sm">
        <span>إمضاء الأستاذ(ة)</span>
        <span>إمضاء المدير(ة)</span>
      </div>
    </div>
  );
}

export default function AttendanceMonthPrintPage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center">جارٍ التحميل…</div>}>
      <MonthList />
    </Suspense>
  );
}
