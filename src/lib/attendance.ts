import type { Attendance, Student } from "@/lib/types";

/**
 * حالات المناداة. «بدون لباس» تُحسب حضوراً (التلميذ حاضر لكنه لم يمارس)، وتُعدّ على حدة.
 * القيمة 'no-outfit' هي نفسها المستعملة في البيانات القديمة.
 */
export const STATUSES = [
  { value: "present", short: "ح", label: "حاضر", on: "bg-success text-success-foreground border-success", text: "text-success" },
  { value: "absent", short: "غ", label: "غائب", on: "bg-destructive text-destructive-foreground border-destructive", text: "text-destructive" },
  { value: "justified", short: "م", label: "غياب مبرر", on: "bg-warning text-warning-foreground border-warning", text: "text-warning" },
  { value: "no-outfit", short: "بل", label: "بدون لباس", on: "bg-info text-info-foreground border-info", text: "text-info" },
] as const;

export type StatusValue = (typeof STATUSES)[number]["value"];
export const statusShort = (v?: string) => STATUSES.find((s) => s.value === v)?.short ?? "";
export const statusText = (v?: string) => STATUSES.find((s) => s.value === v)?.text ?? "";

export type Counts = { present: number; absent: number; justified: number; noOutfit: number; recorded: number; absences: number; absenceRate: number | null; attendanceRate: number | null };

/** إحصاء سجلات تلميذ (أو مجموعة سجلات). النسب تُحسب على الحصص المسجّلة فعلاً لا على حصص نظرية. */
export function countRecords(records: Iterable<string | undefined>): Counts {
  let present = 0, absent = 0, justified = 0, noOutfit = 0;
  for (const v of records) {
    if (v === "present") present++;
    else if (v === "absent") absent++;
    else if (v === "justified") justified++;
    else if (v === "no-outfit") noOutfit++;
  }
  const recorded = present + absent + justified + noOutfit;
  const absences = absent + justified;
  return {
    present, absent, justified, noOutfit, recorded, absences,
    absenceRate: recorded ? (absences / recorded) * 100 : null,
    attendanceRate: recorded ? ((present + noOutfit) / recorded) * 100 : null,
  };
}

export const addCounts = (list: Counts[]): Counts =>
  countRecords(list.flatMap((c) => [
    ...Array(c.present).fill("present"), ...Array(c.absent).fill("absent"),
    ...Array(c.justified).fill("justified"), ...Array(c.noOutfit).fill("no-outfit"),
  ]));

export const pct = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)}%`);

export type StudentRow = { student: Student; records: Record<string, string>; counts: Counts };

/** صفوف التلاميذ مرتبة أبجدياً مع سجلات الشهر وإحصاءاتها. */
export function buildRows(students: Student[], attendances: Attendance[]): StudentRow[] {
  const byStudent = new Map(attendances.map((a) => [a.studentId, (a.records ?? {}) as Record<string, string>]));
  return [...students]
    .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "ar"))
    .map((student) => {
      const records = byStudent.get(student.id) ?? {};
      return { student, records, counts: countRecords(Object.values(records)) };
    });
}
