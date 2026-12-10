import { getWeeksInMonth } from "date-fns";

/**
 * التقويم المدرسي — مصدر واحد للفصول والأسابيع والحصص (المناداة، التصدير، التقارير، الطباعة).
 */

export type TermNo = 1 | 2 | 3;

/** أشهر كل فصل (1–12). */
export const TERMS: Record<TermNo, { label: string; months: number[] }> = {
  1: { label: "الفصل الأول", months: [9, 10, 11, 12] }, // سبتمبر → ديسمبر
  2: { label: "الفصل الثاني", months: [1, 2, 3] }, // جانفي → مارس
  3: { label: "الفصل الثالث", months: [4, 5, 6] }, // أفريل → جوان
};

export const TERM_NUMBERS: TermNo[] = [1, 2, 3];

/** المستويات ذات الحصتين أسبوعياً؛ الرابعة والخامسة حصة واحدة. */
const TWO_SESSION_LEVELS = ["أولى ابتدائي", "ثانية ابتدائي", "ثالثة ابتدائي"];

export const sessionsPerWeek = (level?: string | null): 1 | 2 =>
  TWO_SESSION_LEVELS.includes(level ?? "") ? 2 : 1;

/** سنة بداية الموسم: من سبتمبر تبدأ سنة دراسية جديدة. */
export const schoolStartYear = (now = new Date()) =>
  now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;

/** تاريخ أول يوم من الشهر m ضمن الموسم الذي يبدأ في startYear. */
export const monthDate = (m: number, startYear: number) =>
  new Date(m >= 9 ? startYear : startYear + 1, m - 1, 1);

export const termMonthDates = (term: TermNo, startYear: number) =>
  TERMS[term].months.map((m) => monthDate(m, startYear));

/** كل أشهر الموسم بالترتيب: سبتمبر → جوان. */
export const schoolYearMonthDates = (startYear: number) =>
  TERM_NUMBERS.flatMap((t) => termMonthDates(t, startYear));

/** الفصل الذي يقع فيه التاريخ (جويلية/أوت تُحسب على الفصل الثالث). */
export const termOf = (date = new Date()): TermNo => {
  const m = date.getMonth() + 1;
  if (m >= 9) return 1;
  if (m <= 3) return 2;
  return 3;
};

/** أسابيع الشهر (السبت أول الأسبوع). سبتمبر: أسبوع واحد لأن الدراسة تبدأ في آخره. */
export const getWeeksOfMonth = (date: Date) => {
  if (date.getMonth() === 8) return [1];
  const weeks = getWeeksInMonth(date, { weekStartsOn: 6 });
  return Array.from({ length: weeks }, (_, i) => i + 1);
};
