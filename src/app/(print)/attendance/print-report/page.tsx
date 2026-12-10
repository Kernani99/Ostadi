'use client';

import { Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { collection, doc, query, where } from "firebase/firestore";
import { format } from "date-fns";
import { ar } from "date-fns/locale";
import { Loader2 } from "lucide-react";

import { OfficialHeader } from "@/components/official-header";
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import { useAutoPrint } from "@/hooks/use-auto-print";
import { addCounts, buildRows, pct } from "@/lib/attendance";
import { LEVELS } from "@/lib/levels";
import type { Attendance, Department, Institution, ProfessorProfile, Student } from "@/lib/types";

/**
 * التقرير الشهري للمناداة: ملخص لكل مستوى (الحضور، الغياب، النسب) ثم جدول تفصيلي لكل تلميذ
 * (عدد الغيابات ونسبة الغياب). يُقرأ مباشرة من قاعدة البيانات بالمعاملات institutionId و month.
 */
const ALERT_ABSENCES = 3; // تلميذ بلغ هذا العدد من الغيابات في الشهر يُبرز في التقرير

function MonthlyReport() {
  const firestore = useFirestore();
  const { user } = useUser();
  const params = useSearchParams();
  const institutionId = params.get("institutionId") ?? "";
  const month = params.get("month") ?? "";
  const valid = !!institutionId && /^\d{4}-\d{2}$/.test(month);

  const { data: profile, isLoading: l1 } = useDoc<ProfessorProfile>(useMemoFirebase(() => (user ? doc(firestore, "professor_profile", user.uid) : null), [firestore, user]));
  const { data: institution, isLoading: l2 } = useDoc<Institution>(useMemoFirebase(() => (user && institutionId ? doc(firestore, "institutions", institutionId) : null), [firestore, user, institutionId]));
  const { data: students, isLoading: l3 } = useCollection<Student>(useMemoFirebase(
    () => (user && valid ? query(collection(firestore, "students"), where("userId", "==", user.uid), where("institutionId", "==", institutionId)) : null),
    [firestore, user, valid, institutionId]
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
  const deptName = useMemo(() => new Map(departments?.map((d) => [d.id, d.name])), [departments]);

  const levels = useMemo(() => LEVELS.map((level) => {
    const rows = buildRows((students ?? []).filter((s) => s.level === level), attendances ?? []);
    return { level, rows, total: addCounts(rows.map((r) => r.counts)) };
  }).filter((l) => l.rows.length > 0), [students, attendances]);
  const grand = useMemo(() => addCounts(levels.map((l) => l.total)), [levels]);

  useAutoPrint(!isLoading && levels.length > 0);

  if (isLoading) return <div className="flex h-screen items-center justify-center gap-2"><Loader2 className="h-6 w-6 animate-spin" /> جارٍ إعداد التقرير الشهري…</div>;
  if (!valid || levels.length === 0) return <div className="flex h-screen items-center justify-center p-6 text-center">لا يوجد تلاميذ في المؤسسة المحددة.</div>;

  const monthLabel = format(new Date(`${month}-01T12:00:00`), "MMMM yyyy", { locale: ar });
  const teacher = `${profile?.lastName ?? ""} ${profile?.firstName ?? ""}`.trim();
  const th = "border border-black bg-gray-100 px-1.5 py-1";
  const td = "border border-black px-1.5 py-1 text-center";

  return (
    <div className="bg-white p-3 text-[10pt] text-black" dir="rtl">
      <title>{`التقرير الشهري للمناداة — ${monthLabel}`}</title>
      <style>{`
        @page { size: A4 portrait; margin: 1cm; }
        @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
        thead { display: table-header-group; }
        tr { break-inside: avoid; }
        .level-block { break-inside: avoid-page; }
      `}</style>

      <OfficialHeader title={`التقرير الشهري للحضور والغياب — ${monthLabel}`} subtitle="مادة التربية البدنية والرياضية" wilaya={profile?.wilaya} schoolYear={profile?.schoolYear}>
        <span>المؤسسة: {institution?.name ?? "........"}</span>
        <span>الأستاذ(ة): {teacher || "........"}</span>
      </OfficialHeader>

      {/* ── الملخص ── */}
      <h2 className="mb-1 font-bold">أولاً: ملخص حسب المستوى</h2>
      <table className="mb-5 w-full border-collapse">
        <thead>
          <tr>
            <th className={th}>المستوى</th>
            <th className={th}>عدد التلاميذ</th>
            <th className={th}>الحصص المسجّلة</th>
            <th className={th}>حضور</th>
            <th className={th}>غياب</th>
            <th className={th}>غياب مبرر</th>
            <th className={th}>بدون لباس</th>
            <th className={th}>نسبة الحضور</th>
            <th className={th}>نسبة الغياب</th>
          </tr>
        </thead>
        <tbody>
          {levels.map(({ level, rows, total }) => (
            <tr key={level}>
              <td className={`${td} text-start font-medium`}>{level}</td>
              <td className={td}>{rows.length}</td>
              <td className={td}>{total.recorded}</td>
              <td className={td}>{total.present}</td>
              <td className={td}>{total.absent}</td>
              <td className={td}>{total.justified}</td>
              <td className={td}>{total.noOutfit}</td>
              <td className={td}>{pct(total.attendanceRate)}</td>
              <td className={`${td} font-bold`}>{pct(total.absenceRate)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-gray-100 font-bold">
            <td className={`${td} text-start`}>المجموع</td>
            <td className={td}>{levels.reduce((n, l) => n + l.rows.length, 0)}</td>
            <td className={td}>{grand.recorded}</td>
            <td className={td}>{grand.present}</td>
            <td className={td}>{grand.absent}</td>
            <td className={td}>{grand.justified}</td>
            <td className={td}>{grand.noOutfit}</td>
            <td className={td}>{pct(grand.attendanceRate)}</td>
            <td className={td}>{pct(grand.absenceRate)}</td>
          </tr>
        </tfoot>
      </table>

      {/* ── التفصيل لكل مستوى ── */}
      <h2 className="mb-1 font-bold">ثانياً: الغياب حسب التلميذ</h2>
      {levels.map(({ level, rows }) => (
        <div key={level} className="level-block mb-5">
          <h3 className="mb-1 font-semibold">{level}</h3>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={`${th} w-8`}>الرقم</th>
                <th className={`${th} text-start`}>اللقب والاسم</th>
                <th className={th}>الفوج</th>
                <th className={`${th} w-10`}>ح</th>
                <th className={`${th} w-10`}>غ</th>
                <th className={`${th} w-10`}>م</th>
                <th className={`${th} w-10`}>بل</th>
                <th className={th}>عدد الغيابات</th>
                <th className={th}>نسبة الغياب</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ student, counts }, i) => {
                const alert = counts.absences >= ALERT_ABSENCES;
                return (
                  <tr key={student.id} className={alert ? "bg-gray-100 font-bold" : ""}>
                    <td className={td}>{i + 1}</td>
                    <td className="border border-black px-1.5 py-1">{student.lastName} {student.firstName}</td>
                    <td className={td}>{(student.departmentId && deptName.get(student.departmentId)) || ""}</td>
                    <td className={td}>{counts.present}</td>
                    <td className={td}>{counts.absent}</td>
                    <td className={td}>{counts.justified}</td>
                    <td className={td}>{counts.noOutfit}</td>
                    <td className={td}>{counts.absences}</td>
                    <td className={td}>{counts.recorded ? pct(counts.absenceRate) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}

      <p className="text-[9pt]">
        ح: حاضر — غ: غائب — م: غياب مبرر — بل: بدون لباس (يُحسب حاضراً). عدد الغيابات = غ + م. النسب محسوبة على الحصص المسجّلة.
        التلاميذ الذين بلغوا {ALERT_ABSENCES} غيابات أو أكثر مُبرزون.
      </p>
      <div className="mt-10 flex justify-between px-8 text-sm">
        <span>إمضاء الأستاذ(ة)</span>
        <span>إمضاء المدير(ة)</span>
      </div>
    </div>
  );
}

export default function AttendanceReportPrintPage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center">جارٍ التحميل…</div>}>
      <MonthlyReport />
    </Suspense>
  );
}
