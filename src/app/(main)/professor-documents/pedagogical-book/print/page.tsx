'use client';

import { PrintNoneRow } from "@/components/print-none-row";
import { useMemo, type ReactNode } from "react";
import { collection, doc, query, where } from "firebase/firestore";
import { Loader2 } from "lucide-react";

import { OfficialEmblem, OfficialHeader } from "@/components/official-header";
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import { useAutoPrint } from "@/hooks/use-auto-print";
import { TECHNICAL_CARD_SECTIONS } from "@/lib/technical-card";
import { DAYS, TIME_SLOTS, resolveEntry } from "@/lib/timetable";
import type { Department, Institution, ProfessorProfile, Seminar, SportsEquipment, Student, TimetableEntry } from "@/lib/types";

/**
 * الدفتر البيداغوجي كاملاً في وثيقة واحدة: غلاف، ثم كل قسم في صفحة مستقلة.
 * الأقسام الفارغة تُحذف من الطباعة (توفيراً للورق) وتُذكر في الفهرس على أنها غير مُعبّأة.
 */
const fullName = (s: Student) => `${s.lastName} ${s.firstName}`;
const showDate = (d?: string) => (d ? d.split("-").reverse().join("/") : "");

const tableCls =
  "w-full border-collapse text-[10pt] [&_td]:border [&_td]:border-black [&_td]:px-1.5 [&_td]:py-1 [&_th]:border [&_th]:border-black [&_th]:bg-gray-100 [&_th]:px-1.5 [&_th]:py-1";

function Sheet({ children, landscape }: { children: ReactNode; landscape?: boolean }) {
  return <section className={landscape ? "sheet sheet-landscape" : "sheet"}>{children}</section>;
}

export default function PedagogicalBookPrintPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const uidQuery = (name: string) => (user ? query(collection(firestore, name), where("userId", "==", user.uid)) : null);

  const { data: profile, isLoading: l1 } = useDoc<ProfessorProfile>(useMemoFirebase(() => (user ? doc(firestore, "professor_profile", user.uid) : null), [firestore, user]));
  const { data: institutions, isLoading: l2 } = useCollection<Institution>(useMemoFirebase(() => uidQuery("institutions"), [firestore, user])); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: students, isLoading: l3 } = useCollection<Student>(useMemoFirebase(() => uidQuery("students"), [firestore, user])); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: departments, isLoading: l4 } = useCollection<Department>(useMemoFirebase(() => uidQuery("departments"), [firestore, user])); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: timetable, isLoading: l5 } = useCollection<TimetableEntry>(useMemoFirebase(() => uidQuery("timetable_entries"), [firestore, user])); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: equipment, isLoading: l6 } = useCollection<SportsEquipment>(useMemoFirebase(() => uidQuery("sports_equipment"), [firestore, user])); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: seminars, isLoading: l7 } = useCollection<Seminar>(useMemoFirebase(() => uidQuery("seminars"), [firestore, user])); // eslint-disable-line react-hooks/exhaustive-deps
  const isLoading = !user || l1 || l2 || l3 || l4 || l5 || l6 || l7;

  const instName = useMemo(() => new Map(institutions?.map((i) => [i.id, i.name])), [institutions]);
  const deptName = useMemo(() => new Map(departments?.map((d) => [d.id, d.name])), [departments]);
  const teacher = `${profile?.lastName ?? ""} ${profile?.firstName ?? ""}`.trim();

  const hasProfile = !!profile && Object.values(TECHNICAL_CARD_SECTIONS).some((f) => Object.keys(f).some((k) => (profile as Record<string, unknown>)[k]));
  const grid = useMemo(() => {
    const g: Record<string, Record<string, { main: string; meta: string }>> = {};
    for (const e of timetable ?? []) {
      if (!e.content?.trim() && !e.level) continue;
      const { level, institutionId } = resolveEntry(e, institutions);
      (g[e.day] ??= {})[e.timeSlot] = { main: e.content?.trim() || level || "", meta: [e.content?.trim() ? level : "", institutionId ? instName.get(institutionId) : ""].filter(Boolean).join(" · ") };
    }
    return g;
  }, [timetable, institutions, instName]);
  const hasTimetable = Object.keys(grid).length > 0;
  const sortedEquipment = useMemo(() => [...(equipment ?? [])].sort((a, b) => a.name.localeCompare(b.name, "ar")), [equipment]);
  const exempted = useMemo(
    () => (students ?? []).filter((s) => s.status === "exempt").sort((a, b) => (instName.get(a.institutionId) ?? "").localeCompare(instName.get(b.institutionId) ?? "", "ar") || a.level.localeCompare(b.level, "ar") || fullName(a).localeCompare(fullName(b), "ar")),
    [students, instName]
  );
  const sortedSeminars = useMemo(() => [...(seminars ?? [])].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)), [seminars]);

  useAutoPrint(!isLoading);

  if (isLoading) {
    return <div className="flex h-screen items-center justify-center gap-2"><Loader2 className="h-6 w-6 animate-spin" /> جارٍ تجهيز الدفتر البيداغوجي…</div>;
  }

  const sections = [
    { title: "البطاقة الفنية للأستاذ", ok: hasProfile },
    { title: "البطاقة الفنية للمؤسسة", ok: (institutions?.length ?? 0) > 0 },
    { title: "جدول التوقيت", ok: hasTimetable },
    { title: "العتاد الرياضي", ok: sortedEquipment.length > 0 },
    { title: "قائمة المعفيين من الممارسة", ok: true },
    { title: "جدول الندوات", ok: sortedSeminars.length > 0 },
  ];
  const header = (title: string, subtitle?: string) => <OfficialHeader title={title} subtitle={subtitle} wilaya={profile?.wilaya} schoolYear={profile?.schoolYear} />;

  return (
    <div className="bg-white text-black" dir="rtl">
      <title>الدفتر البيداغوجي</title>
      <style>{`
        @page { size: A4 portrait; margin: 1.2cm; }
        @page landscape { size: A4 landscape; margin: 1cm; }
        .sheet { break-after: page; padding: 0; }
        .sheet:last-child { break-after: auto; }
        .sheet-landscape { page: landscape; }
        tr { break-inside: avoid; }
        thead { display: table-header-group; }
        @media screen {
          body { background: #e5e7eb; }
          .sheet { background: #fff; max-width: 21cm; margin: 1rem auto; padding: 1.2cm; box-shadow: 0 1px 4px rgba(0,0,0,.15); }
          .sheet-landscape { max-width: 29.7cm; }
        }
        @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
      `}</style>

      {/* ── الغلاف ── */}
      <Sheet>
        <div className="flex min-h-[25cm] flex-col">
          <div className="flex items-start justify-between">
            <OfficialEmblem kind="algeria" className="h-20 w-20" />
            <div className="text-center text-sm font-bold leading-relaxed">
              <p>الجمهورية الجزائرية الديمقراطية الشعبية</p>
              <p>وزارة التربية الوطنية</p>
              <p className="mt-2 font-normal">مديرية التربية لولاية: {profile?.wilaya || "........"}</p>
            </div>
            <OfficialEmblem kind="ministry" className="h-20 w-20" />
          </div>
          <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
            <h1 className="text-5xl font-bold">الدفتر البيداغوجي</h1>
            <p className="text-xl">مادة التربية البدنية والرياضية</p>
            <div className="mt-8 space-y-2 text-lg">
              <p>الأستاذ(ة): <b>{teacher || "........................"}</b></p>
              <p>المؤسسة: <b>{profile?.schoolName || institutions?.map((i) => i.name).join(" — ") || "........................"}</b></p>
              <p>السنة الدراسية: <b>{profile?.schoolYear || "........"}</b></p>
            </div>
          </div>
          <div className="mx-auto w-full max-w-md">
            <p className="mb-2 text-center font-bold">الفهرس</p>
            <ol className="space-y-1 text-sm">
              {sections.map((s, i) => (
                <li key={s.title} className="flex justify-between border-b border-dotted border-black/40 pb-1">
                  <span>{i + 1}. {s.title}</span>
                  <span className={s.ok ? "" : "text-gray-500"}>{s.ok ? "" : "غير مُعبّأ"}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Sheet>

      {hasProfile && (
        <Sheet>
          {header("البطاقة الفنية للأستاذ")}
          {Object.entries(TECHNICAL_CARD_SECTIONS).map(([title, fields]) => (
            <div key={title} className="mb-4">
              <h2 className="mb-1 text-sm font-bold">{title}</h2>
              <table className={tableCls}>
                <tbody>
                  {Object.entries(fields).map(([key, label]) => (
                    <tr key={key}>
                      <th className="w-1/3 text-start">{label}</th>
                      <td>{String((profile as Record<string, unknown>)[key] ?? "")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </Sheet>
      )}

      {(institutions ?? []).map((inst) => {
        const list = (students ?? []).filter((s) => s.institutionId === inst.id);
        const males = list.filter((s) => s.gender === "male").length;
        const groups = (departments ?? []).filter((d) => d.institutionId === inst.id).length;
        return (
          <Sheet key={inst.id}>
            {header("البطاقة الفنية للمؤسسة", inst.name)}
            <table className={tableCls}>
              <tbody>
                {[
                  ["اسم المؤسسة", inst.name],
                  ["نوع المؤسسة", inst.type ?? ""],
                  ["البلدية", inst.municipality ?? ""],
                  ["المقاطعة", ""],
                  ["رقم الهاتف", ""],
                  ["عدد الأساتذة", ""],
                  ["عدد أساتذة التربية البدنية", "1"],
                  ["عدد الأفواج التربوية", String(groups)],
                  ["عدد التلاميذ", String(list.length)],
                  ["عدد الذكور", String(males)],
                  ["عدد الإناث", String(list.length - males)],
                  ["عدد المعفيين من الممارسة", String(list.filter((s) => s.status === "exempt").length)],
                  ["عدد الملاعب", ""],
                ].map(([k, v]) => (
                  <tr key={k}><th className="w-1/3 text-start">{k}</th><td>{v}</td></tr>
                ))}
              </tbody>
            </table>
          </Sheet>
        );
      })}

      {hasTimetable && (
        <Sheet landscape>
          {header("جدول التوقيت الأسبوعي")}
          <table className={`${tableCls} text-center`}>
            <thead>
              <tr>
                <th className="w-20">اليوم</th>
                {TIME_SLOTS.map((t) => <th key={t} dir="ltr">{t}</th>)}
              </tr>
            </thead>
            <tbody>
              {DAYS.map((day) => (
                <tr key={day}>
                  <th>{day}</th>
                  {TIME_SLOTS.map((t) => {
                    const c = grid[day]?.[t];
                    return (
                      <td key={t} className="h-14 align-middle">
                        {c && <><b className="block leading-tight">{c.main}</b>{c.meta && <span className="block text-[8pt] leading-tight">{c.meta}</span>}</>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Sheet>
      )}

      {sortedEquipment.length > 0 && (
        <Sheet>
          {header("سجل العتاد الرياضي")}
          <table className={tableCls}>
            <thead><tr><th className="w-10">الرقم</th><th>الوسيلة</th><th>العدد الإجمالي</th><th>صالحة</th><th>غير صالحة</th></tr></thead>
            <tbody>
              {sortedEquipment.map((e, i) => (
                <tr key={e.id} className="text-center"><td>{i + 1}</td><td className="text-start">{e.name}</td><td>{e.totalQuantity}</td><td>{e.goodCondition}</td><td>{e.badCondition}</td></tr>
              ))}
            </tbody>
          </table>
        </Sheet>
      )}

      <Sheet>
          {header("قائمة التلاميذ المعفيين من الممارسة")}
          <table className={tableCls}>
            <thead><tr><th className="w-8">الرقم</th><th>اللقب والاسم</th><th>المؤسسة</th><th>المستوى</th><th>الفوج</th><th>النوع</th><th>السبب</th><th>المدة</th><th>شهادة</th></tr></thead>
            <tbody>
              {exempted.length === 0 && <PrintNoneRow colSpan={9} text="لا يوجد معفي" />}
              {exempted.map((s, i) => (
                <tr key={s.id}>
                  <td className="text-center">{i + 1}</td>
                  <td>{fullName(s)}</td>
                  <td>{instName.get(s.institutionId) ?? ""}</td>
                  <td className="text-center">{s.level}</td>
                  <td className="text-center">{(s.departmentId && deptName.get(s.departmentId)) || ""}</td>
                  <td className="text-center">{s.exemptionType === "partial" ? "جزئي" : "كلي"}</td>
                  <td>{s.exemptionReason}</td>
                  <td className="text-center">{s.exemptionStart || s.exemptionEnd ? `${showDate(s.exemptionStart)} — ${showDate(s.exemptionEnd)}` : "طول السنة"}</td>
                  <td className="text-center">{s.hasMedicalCertificate ? "نعم" : "لا"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Sheet>

      {sortedSeminars.length > 0 && (
        <Sheet>
          {header("جدول الندوات التربوية")}
          <table className={tableCls}>
            <thead><tr><th className="w-8">الرقم</th><th>الموضوع</th><th className="w-24">التاريخ</th><th className="w-16">الوقت</th><th>المكان</th><th className="w-[22%]">ملاحظات</th></tr></thead>
            <tbody>
              {sortedSeminars.map((s, i) => (
                <tr key={s.id}><td className="text-center">{i + 1}</td><td>{s.topic}</td><td className="text-center">{showDate(s.date)}</td><td className="text-center" dir="ltr">{s.time}</td><td>{s.place}</td><td>{s.notes}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-12 flex justify-between px-6 text-sm"><span>توقيع الأستاذ(ة)</span><span>توقيع المدير(ة)</span></div>
        </Sheet>
      )}
    </div>
  );
}
