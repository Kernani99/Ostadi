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

export type TimedSession = DaySession & {
  /** «now» جارية، «next» قادمة اليوم، «past» انتهت اليوم (للتسجيل المتأخر). */
  status: "now" | "next" | "past";
  /** ترتيب الحصة ضمن حصص نفس المستوى والمؤسسة في الأسبوع (1 أو 2). */
  sessionNo: 1 | 2;
  endMin: number;
};

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** رقم الحصة في الأسبوع لمستوى ومؤسسة: نرتّب كل خاناتهما حسب اليوم ثم الوقت. */
export function weeklySessionNo(s: Pick<DaySession, "slot" | "level" | "institutionId">, day: string, entries: TimetableEntry[], institutions: Institution[] | null | undefined): 1 | 2 {
  const same = entries
    .filter((e) => e.content?.trim() || e.level)
    .map((e) => ({ e, ...resolveEntry(e, institutions) }))
    .filter((x) => x.level === s.level && (!s.institutionId || !x.institutionId || x.institutionId === s.institutionId))
    .sort((a, b) => (DAYS as readonly string[]).indexOf(a.e.day) - (DAYS as readonly string[]).indexOf(b.e.day) || a.e.timeSlot.localeCompare(b.e.timeSlot));
  const i = same.findIndex((x) => x.e.day === day && x.e.timeSlot === s.slot);
  return i >= 1 ? 2 : 1;
}

/**
 * حصص اليوم مع حالة كل منها، والحصة المقترحة الآن:
 * الجارية (نسمح بـ10 دقائق قبل بدايتها)، ثم حصة انتهت قبل أقل من 20 دقيقة (تسجيل بعد الحصة)،
 * ثم القادمة، وإلا آخر حصة انتهت اليوم.
 */
export function todaySessions(now: Date, entries: TimetableEntry[] | null | undefined, institutions: Institution[] | null | undefined) {
  const day = dayNameOf(now);
  if (!day || !entries) return { sessions: [] as TimedSession[], suggested: null as TimedSession | null };
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const sessions: TimedSession[] = sessionsForDate(now, entries, institutions).map((s) => {
    const start = toMin(s.start), end = toMin(s.end) || start + 60;
    const status = nowMin >= start - 10 && nowMin < end ? "now" : nowMin < start ? "next" : "past";
    return { ...s, status, sessionNo: weeklySessionNo(s, day, entries, institutions), endMin: end };
  });
  const usable = sessions.filter((s) => s.level);
  const justEnded = [...usable].reverse().find((s) => s.status === "past" && nowMin - s.endMin <= 20);
  const suggested = usable.find((s) => s.status === "now") ?? justEnded ?? usable.find((s) => s.status === "next") ?? [...usable].reverse().find((s) => s.status === "past") ?? null;
  return { sessions, suggested };
}
