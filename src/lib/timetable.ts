import { normalizeLevel, type Level } from "@/lib/levels";
import type { Institution, TimetableEntry } from "@/lib/types";
import { TERMS, type TermNo } from "@/lib/school-calendar";

export const DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس"] as const;
export const TIME_SLOTS = [
  "08:00 - 09:00",
  "09:00 - 10:00",
  "10:00 - 11:00",
  "11:00 - 12:00",
  "13:00 - 14:00",
  "14:00 - 15:00",
  "15:00 - 16:00",
  "16:00 - 17:00",
] as const;

/** «08:00 - 09:00» → { start: "08:00", end: "09:00" } */
export const slotTimes = (slot: string) => {
  const [start = "", end = ""] = slot.split("-").map((p) => p.trim());
  return { start, end };
};

/** اسم اليوم بالعربية كما في جدول التوقيت؛ null للجمعة والسبت. */
export const dayNameOf = (date: Date): string | null => DAYS[date.getDay()] ?? null;

const norm = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim().toLowerCase();
/** الاسم المميِّز للمؤسسة دون «مدرسة/ابتدائية/المدرسة الابتدائية…» حتى يطابق ما يكتبه الأستاذ مختصراً. */
const coreName = (name: string) => norm(name).replace(/^((ال)?مدرسه|(ال)?ابتدائيه|مجمع مدرسي)(\s+(ال)?ابتدائيه)?\s+/, "").trim();

/**
 * المؤسسة والمستوى لخانة في جدول التوقيت.
 * الخانات الجديدة تحفظهما صراحةً؛ القديمة (نص حر) يُستنتجان من النص إن أمكن:
 * المستوى من كلمات مثل «أولى/ثانية…»، والمؤسسة من ورود اسمها في النص، أو هي الوحيدة إن لم يكن غيرها.
 */
export function resolveEntry(entry: Pick<TimetableEntry, "content" | "institutionId" | "level">, institutions: Institution[] | null | undefined) {
  const level: Level | null = (entry.level as Level) || normalizeLevel(entry.content);
  let institutionId = entry.institutionId || "";
  if (!institutionId && institutions?.length) {
    const text = norm(entry.content || "");
    const byName = institutions.find((i) => {
      if (!i.name) return false;
      const core = coreName(i.name);
      return text.includes(norm(i.name)) || (core.length >= 3 && text.includes(core));
    });
    institutionId = byName?.id ?? (institutions.length === 1 ? institutions[0].id : "");
  }
  return { level, institutionId };
}

export type DaySession = { slot: string; start: string; end: string; level: Level | null; institutionId: string; label: string };

/** حصص يوم معيّن من جدول التوقيت، مرتبة حسب الوقت. */
export function sessionsForDate(date: Date | undefined, entries: TimetableEntry[] | null | undefined, institutions: Institution[] | null | undefined): DaySession[] {
  if (!date || !entries) return [];
  const day = dayNameOf(date);
  if (!day) return [];
  return entries
    .filter((e) => e.day === day && (e.content?.trim() || e.level))
    .map((e) => {
      const { level, institutionId } = resolveEntry(e, institutions);
      const { start, end } = slotTimes(e.timeSlot);
      return { slot: e.timeSlot, start, end, level, institutionId, label: e.content?.trim() || level || "" };
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** مدى تواريخ الفصل (yyyy-MM-dd) في السنة الدراسية التي تبدأ في سبتمبر startYear. */
export function termRange(term: TermNo, startYear: number) {
  const months = TERMS[term].months;
  const yearOf = (m: number) => (m >= 9 ? startYear : startYear + 1);
  const first = months[0];
  const last = months[months.length - 1];
  const lastDay = new Date(yearOf(last), last, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return { from: `${yearOf(first)}-${pad(first)}-01`, to: `${yearOf(last)}-${pad(last)}-${pad(lastDay)}` };
}
