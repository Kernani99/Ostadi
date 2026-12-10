
'use client';

import { STATUSES, statusText, buildRows, addCounts, pct, type Counts } from "@/lib/attendance";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow, Table } from "@/components/ui/table";
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import type { Student, Attendance, Institution, Department, ProfessorProfile, TimetableEntry } from "@/lib/types";
import { todaySessions, dayNameOf, type TimedSession } from "@/lib/timetable";
import { collection, doc, query, where, setDoc, getDocs, writeBatch, deleteField } from "firebase/firestore";
import { addMonths, subMonths, format, getWeekOfMonth } from 'date-fns';
import { TERMS, TERM_NUMBERS, getWeeksOfMonth, schoolStartYear, schoolYearMonthDates, sessionsPerWeek, termMonthDates, termOf, type TermNo } from '@/lib/school-calendar';
import { ar } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Printer, Users, CalendarX, BarChart3, Clock, Search, FileDown, CheckCheck, ListChecks, Table2, Building } from "lucide-react";
import { useState, useMemo, useReducer, Fragment, useEffect, useRef, memo, useDeferredValue } from "react";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import dynamic from "next/dynamic";
import { StatCard } from "@/components/dashboard/stat-card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { EmptyState, NoResultsState, ResultCount, TableSkeleton } from "@/components/states";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import Link from "next/link";




const LEVELS = ["أولى ابتدائي", "ثانية ابتدائي", "ثالثة ابتدائي", "رابعة ابتدائي", "خامسة ابتدائي"];

/** حالات المناداة: رمز قصير + لون من رموز التصميم (لا ألوان مكتوبة مباشرة). */

const AttendancePie = dynamic(() => import("@/components/charts/attendance-pie"), { ssr: false, loading: () => <Skeleton className="mx-auto h-[200px] w-[200px] rounded-full" /> });

type MonthCol = { monthStr: string; label: string; weeks: number[] };
type Records = Record<string, string> | undefined;
type ChangeFn = (student: Student, monthStr: string, week: number, session: 1 | 2, status: string) => void;

/**
 * صف تلميذ في «سجل الفصل». مكوّن مستقل ومُذكَّر: تعديل خانة يعيد رسم صف التلميذ وحده
 * لا الجدول كله. والخانة <select> أصلية خفيفة بدل قائمة Radix (كانت ~1000 قائمة في الفصل
 * الواحد، فيتأخر فتح الجدول ويتشنج بعد كل نقرة).
 */
const recordsSig = (records: Records[]) => records.map(r => (r ? Object.keys(r).sort().map(k => k + r[k]).join() : '')).join('|');
const TermRow = memo(function TermRow({ student, months, records, hasTwoSessions, onChange }: {
    student: Student; months: MonthCol[]; records: Records[]; hasTwoSessions: boolean; onChange: { current: ChangeFn };
}) {
    const name = `${student.lastName} ${student.firstName}`;
    const sessions = hasTwoSessions ? [1, 2] as const : [1] as const;
    return (
        <TableRow>
            <TableCell className="sticky-col whitespace-nowrap border-b border-e py-0 font-medium">{name}</TableCell>
            {months.map((m, mi) => m.weeks.map(week => sessions.map(sess => {
                const v = records[mi]?.[`${week}_${sess}`] || '';
                return (
                    <TableCell key={`${m.monthStr}-${week}-${sess}`} className="min-w-[40px] border-b border-e p-0 text-center">
                        <select
                            value={v}
                            onChange={(e) => onChange.current(student, m.monthStr, week, sess, e.target.value || 'none')}
                            aria-label={`${name} — ${m.label} أسبوع ${week}${hasTwoSessions ? ` حصة ${sess}` : ''}`}
                            className={cn("h-9 w-full cursor-pointer appearance-none rounded-none bg-transparent px-1 text-center font-bold [text-align-last:center] hover:bg-muted focus:bg-accent focus:outline-none", statusText(v))}
                        >
                            <option value="" />
                            {STATUSES.map(st => <option key={st.value} value={st.value}>{st.short} — {st.label}</option>)}
                        </select>
                    </TableCell>
                );
            })))}
        </TableRow>
    );
}, (a, b) => a.student === b.student && a.months === b.months && a.hasTwoSessions === b.hasTwoSessions && recordsSig(a.records) === recordsSig(b.records));

/** يحفظ اختيار المؤسسة/المستوى للجلسة: العودة إلى الصفحة لا تُضيّع السياق. */
function useSessionState(key: string, initial: string) {
    const [value, setValue] = useState<string>(() => {
        try { return sessionStorage.getItem(key) ?? initial; } catch { return initial; }
    });
    const set = (v: string) => {
        setValue(v);
        try { sessionStorage.setItem(key, v); } catch { /* التخزين غير متاح */ }
    };
    return [value, set] as const;
}

function AttendanceRegistration() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();

    // State for filters and date
    const [selectedInstitution, setSelectedInstitution] = useSessionState('att-inst', '');
    const [selectedLevel, setSelectedLevel] = useSessionState('att-level', '');
    const [currentDate] = useState(new Date());
    const [searchTerm, setSearchTerm] = useState('');
    const deferredSearch = useDeferredValue(searchTerm);
    const [view, setView] = useState<'session' | 'term'>('session');
    const [term, setTerm] = useState<TermNo>(() => termOf());
    const [markingRest, setMarkingRest] = useState(false);

    // Fetching data from Firestore
    const { data: institutions, isLoading: loadingInstitutions } = useCollection<Institution>(
        useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null, [firestore, user])
    );
    
    const studentsQuery = useMemoFirebase(() => 
        firestore && selectedInstitution && selectedLevel && user ? 
        query(
            collection(firestore, 'students'), 
            where('institutionId', '==', selectedInstitution),
            where('level', '==', selectedLevel),
            where('userId', '==', user.uid)
        ) : null
    , [firestore, selectedInstitution, selectedLevel, user]);
    const { data: students, isLoading: loadingStudents } = useCollection<Student>(studentsQuery);

    const filteredStudents = useMemo(() => {
        if (!students) return [];
        const q = deferredSearch.trim().toLowerCase();
        return students
            .filter(student => `${student.lastName} ${student.firstName}`.toLowerCase().includes(q))
            .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
    }, [students, deferredSearch]);

    const startYear = schoolStartYear();
    // كل أشهر الموسم (سبتمبر → جوان) — للمناداة بالحصة وللتصدير
    const schoolMonthsDates = useMemo(() => schoolYearMonthDates(startYear), [startYear]);
    // أشهر الفصل المختار — لجدول السجل
    const termMonths = useMemo(() => termMonthDates(term, startYear), [term, startYear]);

    const monthStrings = useMemo(() => schoolMonthsDates.map(d => format(d, 'yyyy-MM')), [schoolMonthsDates]);
    const studentIds = useMemo(() => students?.map(s => s.id) || [], [students]);

    const attendanceQuery = useMemoFirebase(() =>
        firestore && user && selectedInstitution && selectedLevel
            ? query(
                collection(firestore, 'attendances'),
                where('institutionId', '==', selectedInstitution),
                where('level', '==', selectedLevel),
                where('userId', '==', user.uid)
              )
            : null
    , [firestore, user, selectedInstitution, selectedLevel]);
    const { data: attendances, isLoading: loadingAttendances } = useCollection<Attendance>(attendanceQuery);
    
    // Memoize processed attendance data for performance
    const attendanceMap = useMemo(() => {
        const map = new Map<string, { [week_session: string]: string }>();
        if (!attendances) return map;
        attendances.forEach(att => {
            if (typeof att.records === 'object' && att.records !== null) {
                map.set(`${att.studentId}_${att.month}`, att.records);
            }
        });
        return map;
    }, [attendances]);


    // مؤسسة واحدة فقط؟ اخترها تلقائياً — خطوة أقل.
    useEffect(() => {
        if (!selectedInstitution && institutions?.length === 1) setSelectedInstitution(institutions[0].id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [institutions, selectedInstitution]);

    // الحصة المستهدفة: الشهر والأسبوع الحاليان افتراضياً (ضمن أشهر السنة الدراسية)
    const todayMonth = format(new Date(), 'yyyy-MM');
    const [sessionMonth, setSessionMonth] = useState<string>(() => todayMonth);
    const sessionMonthDate = useMemo(() => schoolMonthsDates.find(d => format(d, 'yyyy-MM') === sessionMonth) ?? schoolMonthsDates[0], [schoolMonthsDates, sessionMonth]);
    const sessionWeeks = useMemo(() => getWeeksOfMonth(sessionMonthDate), [sessionMonthDate]);
    const [sessionWeek, setSessionWeek] = useState<number>(() => getWeekOfMonth(new Date(), { weekStartsOn: 6 }));
    const [sessionNo, setSessionNo] = useState<1 | 2>(1);
    const effectiveMonth = format(sessionMonthDate, 'yyyy-MM');
    const effectiveWeek = sessionWeeks.includes(sessionWeek) ? sessionWeek : sessionWeeks[sessionWeeks.length - 1];

    // ── جدول التوقيت: الحصة الحالية تُختار تلقائياً ──
    const { data: timetable } = useCollection<TimetableEntry>(
        useMemoFirebase(() => user ? query(collection(firestore, 'timetable_entries'), where('userId', '==', user.uid)) : null, [firestore, user])
    );
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const id = window.setInterval(() => setNow(new Date()), 60_000);
        return () => window.clearInterval(id);
    }, []);
    const today = useMemo(() => todaySessions(now, timetable, institutions), [now, timetable, institutions]);
    const todayWeek = getWeekOfMonth(now, { weekStartsOn: 6 });

    const applySession = (s: TimedSession) => {
        if (!s.level) return;
        if (s.institutionId) setSelectedInstitution(s.institutionId);
        setSelectedLevel(s.level);
        setSessionMonth(format(now, 'yyyy-MM'));
        setSessionWeek(todayWeek);
        setSessionNo(s.sessionNo);
        setView('session');
    };
    const isActiveSession = (s: TimedSession) =>
        view === 'session' && s.level === selectedLevel && (!s.institutionId || s.institutionId === selectedInstitution)
        && effectiveMonth === format(now, 'yyyy-MM') && effectiveWeek === todayWeek
        && (sessionsPerWeek(s.level) === 1 || sessionNo === s.sessionNo);

    // مرة واحدة عند فتح الصفحة: اختيار الحصة الجارية/الأقرب من جدول التوقيت
    const autoApplied = useRef(false);
    useEffect(() => {
        if (autoApplied.current || !timetable || !institutions) return;
        autoApplied.current = true;
        if (today.suggested) applySession(today.suggested);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [timetable, institutions, today.suggested]);

    // Handlers
    const handleInstitutionChange = (id: string) => {
        setSelectedInstitution(id);
        setSelectedLevel('');
    };

    const handleLevelChange = (level: string) => {
        setSelectedLevel(level);
    };

    const termMonthCols = useMemo<MonthCol[]>(() => termMonths.map(d => ({
        monthStr: format(d, 'yyyy-MM'),
        label: format(d, 'MMMM', { locale: ar }),
        weeks: getWeeksOfMonth(d),
    })), [termMonths]);
    // مرجع ثابت لدالة الحفظ حتى لا تُبطل تذكير الصفوف عند كل رسم.
    const handleAttendanceChangeRef = useRef<ChangeFn>(() => {});
    const handleAttendanceChange = async (student: Student, monthStr: string, week: number, session: 1 | 2, status: string) => {
        if (!firestore || !user) return;
        const studentId = student.id;
        
        const attendanceId = `${studentId}_${monthStr}`;
        const attendanceRef = doc(firestore, 'attendances', attendanceId);
        
        const recordKey = `${week}_${session}`;
        // نكتب الخانة المعدّلة وحدها (merge يدمجها في الخريطة): سابقاً كانت كل نقرة تعيد كتابة الشهر كله
        // من نسخة محلية قد تكون قديمة، فنقرتان سريعتان على أسبوعين قد تمحو الثانيةُ الأولى.
        const newRecords = { [recordKey]: status === 'none' ? deleteField() : status };

        try {
            await setDoc(attendanceRef, {
                studentId: studentId,
                departmentId: student.departmentId || null,
                month: monthStr,
                records: newRecords,
                institutionId: student.institutionId,
                level: student.level,
                userId: user.uid,
            }, { merge: true });

            // لا تنبيه عند كل نقرة: الخلية الملوّنة نفسها هي التأكيد البصري.
        } catch (error) {
            console.error("Failed to save attendance: ", error);
             toast({
                title: "خطأ",
                description: "فشل في حفظ بيانات الحضور.",
                variant: "destructive"
             });
        }
    };
    handleAttendanceChangeRef.current = handleAttendanceChange;
    
    /** يسجّل غير المُنادى عليهم فقط «حاضرين» — لا يمسّ ما سُجّل سابقاً، فلا حاجة لتأكيد. */
    const markRemainingPresent = async (monthStr: string, week: number, session: 1 | 2) => {
        if (!firestore || !students || !user) return;
        const recordKey = `${week}_${session}`;
        const remaining = students.filter(st => {
            const v = attendanceMap.get(`${st.id}_${monthStr}`)?.[recordKey];
            return !v || v === 'none';
        });
        if (remaining.length === 0) return;
        setMarkingRest(true);
        const batch = writeBatch(firestore);
        remaining.forEach(student => {
            const attendanceId = `${student.id}_${monthStr}`;
            batch.set(doc(firestore, 'attendances', attendanceId), {
                studentId: student.id,
                departmentId: student.departmentId || null,
                month: monthStr,
                records: { [recordKey]: 'present' },
                institutionId: student.institutionId,
                level: student.level,
                userId: user.uid,
            }, { merge: true });
        });
        try {
            await batch.commit();
            toast({ title: "اكتملت المناداة", description: `سُجّل ${remaining.length} تلميذ حاضرين.`, variant: 'success' });
        } catch (error) {
            console.error("Failed to batch save attendance: ", error);
            toast({ title: "تعذّر الحفظ", description: "لم تُسجَّل المناداة الجماعية. تحقّق من الاتصال وأعد المحاولة.", variant: "destructive" });
        } finally {
            setMarkingRest(false);
        }
    };

    // الأولى → الثالثة: حصتان أسبوعياً؛ الرابعة والخامسة: حصة واحدة
    const hasTwoSessions = sessionsPerWeek(selectedLevel) === 2;


    const printMonthList = (monthStr: string) => {
        if (!selectedInstitution || !selectedLevel) return;
        const params = new URLSearchParams({ institutionId: selectedInstitution, level: selectedLevel, month: monthStr });
        window.open(`/attendance/print?${params.toString()}`, '_blank')?.focus();
    };

    const handlePrint = () => {
        if (!selectedInstitution || !selectedLevel) {
            toast({
                title: "الرجاء اختيار المؤسسة والمستوى أولاً",
                variant: "destructive"
            });
            return;
        }
       
        const params = new URLSearchParams();
        params.set('institutionId', selectedInstitution);
        params.set('level', selectedLevel);
        params.set('term', String(term));
       
        const printWindow = window.open(`/attendance/print-annual?${params.toString()}`, '_blank');
        printWindow?.focus();
    }

    const handleExport = async () => {
        if (!students || students.length === 0) {
            toast({ title: "لا توجد بيانات للتصدير", variant: "destructive" });
            return;
        }

        const institutionName = institutions?.find(i => i.id === selectedInstitution)?.name || '';
        const monthName = format(currentDate, 'MMMM yyyy', { locale: ar });
        const fileName = `حضور-${selectedLevel}-${institutionName}-${monthName}.xlsx`;

        const statusMap = { present: 'حاضر', absent: 'غائب', justified: 'مبرر', 'no-outfit': 'بدون لباس' };
        
        const dataToExport = students.map(student => {
            const row: {[key: string]: any} = {
                'الاسم واللقب': `${student.lastName} ${student.firstName}`,
            };
            schoolMonthsDates.forEach(date => {
                const monthStr = format(date, 'yyyy-MM');
                const monthNameAr = format(date, 'MMMM', { locale: ar });
                const weeksOfMonth = getWeeksOfMonth(date);
                const studentAttendance = attendanceMap.get(`${student.id}_${monthStr}`) || {};
                
                weeksOfMonth.forEach(week => {
                    if (hasTwoSessions) {
                        const statusKey1 = studentAttendance[`${week}_1`] as keyof typeof statusMap;
                        row[`${monthNameAr} أ${week} (ح1)`] = statusKey1 ? statusMap[statusKey1] : '';
                        const statusKey2 = studentAttendance[`${week}_2`] as keyof typeof statusMap;
                        row[`${monthNameAr} أ${week} (ح2)`] = statusKey2 ? statusMap[statusKey2] : '';
                    } else {
                        const statusKey = studentAttendance[`${week}_1`] as keyof typeof statusMap; 
                        row[`${monthNameAr} أ${week}`] = statusKey ? statusMap[statusKey] : '';
                    }
                });
            });
            return row;
        });

        // مكتبة الجداول ثقيلة: تُحمَّل عند أول تصدير فقط.

        const XLSX = await import('xlsx');

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, `حضور ${monthName}`);
        XLSX.writeFile(workbook, fileName);
    };
    
    const sessionKey = `${effectiveWeek}_${hasTwoSessions ? sessionNo : 1}`;
    const counts = useMemo(() => {
        const c = { present: 0, absent: 0, justified: 0, noOutfit: 0, none: 0 };
        (students ?? []).forEach(st => {
            const v = attendanceMap.get(`${st.id}_${effectiveMonth}`)?.[sessionKey];
            if (v === 'present' || v === 'absent' || v === 'justified') c[v]++;
            else if (v === 'no-outfit') c.noOutfit++;
            else c.none++;
        });
        return c;
    }, [students, attendanceMap, effectiveMonth, sessionKey]);
    const loadingGrid = loadingStudents || loadingAttendances;

    if (!loadingInstitutions && (institutions?.length ?? 0) === 0) {
        return (
            <Card>
                <EmptyState icon={Building} title="أضف مؤسستك أولاً" description="المناداة تتم لكل مؤسسة ومستوى. أضف المؤسسة وتلاميذها ثم عُد إلى هنا."
                    action={<Button asChild><Link href="/settings">الذهاب إلى الإعدادات</Link></Button>} />
            </Card>
        );
    }

    return (
        <div className="space-y-4">
            {/* السياق: المؤسسة والمستوى */}
            <Card>
                <CardContent className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 sm:p-4">
                    <Select onValueChange={handleInstitutionChange} value={selectedInstitution} disabled={loadingInstitutions}>
                        <SelectTrigger aria-label="المؤسسة"><SelectValue placeholder="اختر المؤسسة" /></SelectTrigger>
                        <SelectContent>{institutions?.map(inst => <SelectItem key={inst.id} value={inst.id}>{inst.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select onValueChange={handleLevelChange} value={selectedLevel} disabled={!selectedInstitution}>
                        <SelectTrigger aria-label="المستوى"><SelectValue placeholder="اختر المستوى" /></SelectTrigger>
                        <SelectContent>{LEVELS.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
                    </Select>
                </CardContent>
            </Card>

            {/* حصص اليوم من جدول التوقيت */}
            {timetable && (today.sessions.length > 0 ? (
                <div className="space-y-2">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Clock className="h-3.5 w-3.5" aria-hidden="true" /> حصص {dayNameOf(now)} حسب جدول التوقيت</p>
                    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                        {today.sessions.map(s => {
                            const active = isActiveSession(s);
                            const instName = institutions && institutions.length > 1 ? institutions.find(i => i.id === s.institutionId)?.name : undefined;
                            return (
                                <button key={s.slot} type="button" disabled={!s.level} onClick={() => applySession(s)} aria-pressed={active}
                                    title={!s.level ? 'حدّد مستوى هذه الخانة في جدول التوقيت' : undefined}
                                    className={cn("pressable flex shrink-0 flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-start text-sm disabled:cursor-not-allowed disabled:opacity-50",
                                        active ? "border-primary bg-accent text-accent-foreground ring-1 ring-primary" : "bg-card hover:bg-muted",
                                        s.status === 'past' && !active && "opacity-70")}>
                                    <span className="flex items-center gap-2">
                                        <span className="font-semibold tabular" dir="ltr">{s.start} - {s.end}</span>
                                        {s.status === 'now' && <Badge variant="success">الآن</Badge>}
                                        {s.status === 'past' && <span className="text-[11px] text-muted-foreground">انتهت</span>}
                                    </span>
                                    <span className="font-medium">{s.level ?? s.label}{sessionsPerWeek(s.level) === 2 ? ` · الحصة ${s.sessionNo}` : ''}</span>
                                    {instName && <span className="text-xs text-muted-foreground">{instName}</span>}
                                </button>
                            );
                        })}
                    </div>
                </div>
            ) : timetable.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                    املأ <Link href="/professor-documents/pedagogical-book/timetable" className="font-medium text-primary underline-offset-2 hover:underline">جدول التوقيت</Link> لتُختار الحصة الحالية تلقائياً عند فتح المناداة.
                </p>
            ) : null)}

            {!selectedLevel ? (
                <Card><EmptyState icon={ListChecks} title="اختر المستوى لبدء المناداة" description="بعد الاختيار تظهر قائمة التلاميذ، وتسجّل حضور كل واحد بنقرة واحدة." /></Card>
            ) : (
                <>
                    {/* شريط العرض: حصة واحدة (سريع) أو سجل الفصل */}
                    <div className="flex flex-wrap items-center gap-2">
                        <div role="tablist" aria-label="طريقة العرض" className="inline-flex rounded-lg border bg-muted/60 p-1">
                            {([['session', 'حصة', ListChecks], ['term', 'سجل الفصل', Table2]] as const).map(([v, label, Icon]) => (
                                <button key={v} role="tab" type="button" aria-selected={view === v} onClick={() => setView(v)}
                                    className={cn("pressable inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-muted-foreground", view === v && "bg-card text-foreground shadow-xs")}>
                                    <Icon className="h-4 w-4" aria-hidden="true" />{label}
                                </button>
                            ))}
                        </div>
                        <div className="relative min-w-[10rem] flex-1 sm:max-w-xs">
                            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                            <Input type="search" aria-label="بحث عن تلميذ" placeholder="بحث عن تلميذ…" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="ps-9" />
                        </div>
                        <div className="ms-auto flex gap-1">
                            <IconButton label="تصدير إلى Excel" variant="outline" size="icon" onClick={handleExport}><FileDown /></IconButton>
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="outline" size="icon" aria-label="طباعة"><Printer /></Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="min-w-56">
                                    <DropdownMenuLabel>طباعة — {selectedLevel}</DropdownMenuLabel>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onSelect={() => printMonthList(effectiveMonth)}>قائمة شهر {format(sessionMonthDate, 'MMMM yyyy', { locale: ar })}</DropdownMenuItem>
                                    <DropdownMenuItem onSelect={handlePrint}>سجل {TERMS[term].label} (فارغ للملء)</DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    </div>

                    {view === 'session' ? (
                        <Card className="overflow-hidden">
                            {/* اختيار الحصة */}
                            <div className="space-y-3 border-b p-3 sm:p-4">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Select value={effectiveMonth} onValueChange={setSessionMonth}>
                                        <SelectTrigger className="w-40" aria-label="الشهر"><SelectValue /></SelectTrigger>
                                        <SelectContent>{schoolMonthsDates.map(d => <SelectItem key={format(d, 'yyyy-MM')} value={format(d, 'yyyy-MM')}>{format(d, 'MMMM yyyy', { locale: ar })}</SelectItem>)}</SelectContent>
                                    </Select>
                                    <div role="radiogroup" aria-label="الأسبوع" className="flex flex-wrap gap-1">
                                        {sessionWeeks.map(w => (
                                            <button key={w} type="button" role="radio" aria-checked={effectiveWeek === w} onClick={() => setSessionWeek(w)}
                                                className={cn("pressable h-9 rounded-md border px-3 text-sm font-medium", effectiveWeek === w ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
                                                الأسبوع {w}
                                            </button>
                                        ))}
                                    </div>
                                    {hasTwoSessions && (
                                        <div role="radiogroup" aria-label="الحصة" className="flex gap-1">
                                            {([1, 2] as const).map(n => (
                                                <button key={n} type="button" role="radio" aria-checked={sessionNo === n} onClick={() => setSessionNo(n)}
                                                    className={cn("pressable h-9 rounded-md border px-3 text-sm font-medium", sessionNo === n ? "border-primary bg-accent text-accent-foreground" : "bg-card hover:bg-muted")}>
                                                    الحصة {n}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                {/* ملخص الحصة + إكمال سريع */}
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                    <p aria-live="polite" className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium tabular">
                                        <span className="text-success">{counts.present} حاضر</span>
                                        <span className="text-destructive">{counts.absent} غائب</span>
                                        <span className="text-warning">{counts.justified} مبرر</span>
                                        <span className="text-info">{counts.noOutfit} بدون لباس</span>
                                        <span className="text-muted-foreground">{counts.none} دون تسجيل</span>
                                    </p>
                                    <Button size="sm" className="ms-auto" loading={markingRest} disabled={counts.none === 0 || loadingGrid}
                                        onClick={() => markRemainingPresent(effectiveMonth, effectiveWeek, hasTwoSessions ? sessionNo : 1)}>
                                        <CheckCheck /> {counts.none > 0 ? `تسجيل الباقين حاضرين (${counts.none})` : 'اكتملت المناداة'}
                                    </Button>
                                </div>
                            </div>

                            {loadingGrid ? <TableSkeleton rows={8} columns={3} /> : (students?.length ?? 0) === 0 ? (
                                <EmptyState icon={Users} title="لا يوجد تلاميذ في هذا المستوى" description="سجّل التلاميذ أولاً من صفحة التلاميذ." action={<Button asChild variant="outline"><Link href="/students">صفحة التلاميذ</Link></Button>} />
                            ) : filteredStudents.length === 0 ? <NoResultsState onReset={() => setSearchTerm('')} /> : (
                                <ol className="divide-y">
                                    {filteredStudents.map((student, i) => {
                                        const current = attendanceMap.get(`${student.id}_${effectiveMonth}`)?.[sessionKey];
                                        const name = `${student.lastName} ${student.firstName}`;
                                        return (
                                            <li key={student.id} className={cn("flex items-center gap-3 px-3 py-2 transition-colors duration-base sm:px-4", current === 'absent' && "bg-destructive/5")}>
                                                <span className="w-6 shrink-0 text-xs text-muted-foreground tabular">{i + 1}</span>
                                                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                                                    {name}
                                                    {student.status === 'exempt' && <Badge variant="warning" className="ms-2 align-middle">معفي</Badge>}
                                                </span>
                                                <div role="radiogroup" aria-label={`حالة ${name}`} className="flex shrink-0 gap-1">
                                                    {STATUSES.map(st => {
                                                        const on = current === st.value;
                                                        return (
                                                            <button key={st.value} type="button" role="radio" aria-checked={on} aria-label={st.label} title={st.label}
                                                                onClick={() => handleAttendanceChange(student, effectiveMonth, effectiveWeek, hasTwoSessions ? sessionNo : 1, on ? 'none' : st.value)}
                                                                className={cn("pressable flex h-10 w-10 items-center justify-center rounded-lg border text-sm font-bold sm:h-9 sm:w-9 max-[380px]:h-9 max-[380px]:w-9",
                                                                    on ? cn(st.on, "animate-pop-check") : "bg-card text-muted-foreground hover:bg-muted")}>
                                                                {st.short}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ol>
                            )}
                        </Card>
                    ) : (
                        <Card className="overflow-hidden">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-4">
                                <div role="radiogroup" aria-label="الفصل" className="flex gap-1">
                                    {TERM_NUMBERS.map(t => (
                                        <button key={t} type="button" role="radio" aria-checked={term === t} onClick={() => setTerm(t)}
                                            className={cn("pressable h-9 rounded-md border px-3 text-sm font-medium", term === t ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
                                            {TERMS[t].label}
                                        </button>
                                    ))}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    {startYear} – {startYear + 1} · {hasTwoSessions ? 'حصتان أسبوعياً' : 'حصة أسبوعياً'} · <span aria-live="polite" className="tabular">{filteredStudents.length === (students?.length ?? 0) ? `${students?.length ?? 0} تلميذ` : `${filteredStudents.length} من ${students?.length ?? 0} تلميذ`}</span>
                                </p>
                            </div>
                            {loadingGrid ? <TableSkeleton rows={8} columns={6} /> : filteredStudents.length === 0 ? (
                                (students?.length ?? 0) === 0
                                    ? <EmptyState compact icon={Users} title="لا يوجد تلاميذ في هذا المستوى" />
                                    : <NoResultsState onReset={() => setSearchTerm('')} />
                            ) : (
                            <div className="scroll-thin max-h-[70dvh] overflow-auto">
                                <table className="w-full border-separate border-spacing-0 text-sm">
                                    <TableHeader className="sticky top-0 z-[2]">
                                        <TableRow>
                                            <TableHead className="sticky-col min-w-[10rem] border-b border-e" rowSpan={2}>اللقب والاسم</TableHead>
                                            {termMonths.map(date => {
                                                const monthStr = format(date, 'yyyy-MM');
                                                return (
                                                    <TableHead key={monthStr} className={cn("border-b border-e text-center", monthStr === todayMonth && "text-primary")} colSpan={getWeeksOfMonth(date).length * (hasTwoSessions ? 2 : 1)}>
                                                        {format(date, 'MMMM', { locale: ar })}
                                                    </TableHead>
                                                );
                                            })}
                                        </TableRow>
                                        <TableRow>
                                            {termMonths.map(date => {
                                                const monthStr = format(date, 'yyyy-MM');
                                                return getWeeksOfMonth(date).map(week => (
                                                    <TableHead key={`${monthStr}-w${week}`} className="h-8 border-b border-e px-1 text-center text-[11px] font-medium" colSpan={hasTwoSessions ? 2 : 1}>
                                                        أ{week}{hasTwoSessions && <span className="block text-[10px] font-normal opacity-70">ح1 · ح2</span>}
                                                    </TableHead>
                                                ));
                                            })}
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredStudents.map(student => (
                                            <TermRow
                                                key={student.id}
                                                student={student}
                                                months={termMonthCols}
                                                records={termMonthCols.map(m => attendanceMap.get(`${student.id}_${m.monthStr}`))}
                                                hasTwoSessions={hasTwoSessions}
                                                onChange={handleAttendanceChangeRef}
                                            />
                                        ))}
                                    </TableBody>
                                </table>
                            </div>
                            )}
                            <div className="flex flex-wrap gap-x-5 gap-y-1 border-t px-4 py-3 text-xs text-muted-foreground">
                                {STATUSES.map(st => <span key={st.value}><b className={st.text}>{st.short}</b> {st.label}</span>)}
                            </div>
                        </Card>
                    )}
                </>
            )}
        </div>
    )
}

type LevelReport = {
    level: string;
    totalStudents: number;
    total: Counts;
    topAbsences: { studentName: string; absenceCount: number }[];
};


function AttendanceReports() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { user } = useUser();
    const [selectedInstitution, setSelectedInstitution] = useState<string>('');
    const [currentDate, setCurrentDate] = useState(new Date());
    const [reportData, setReportData] = useState<LevelReport[] | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const { data: institutions, isLoading: loadingInstitutions } = useCollection<Institution>(
        useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null, [firestore, user])
    );

    const profileDocRef = useMemoFirebase(() => user ? doc(firestore, 'professor_profile', user.uid) : null, [firestore, user]);
    const { data: profileData } = useDoc<ProfessorProfile>(profileDocRef);
    
    const handleGenerateReport = async () => {
        if (!selectedInstitution || !firestore || !user) {
             toast({ title: "الرجاء اختيار المؤسسة أولاً", variant: "destructive" });
            return;
        }
        
        setIsLoading(true);
        try {
        const monthStr = format(currentDate, 'yyyy-MM');
        
        const studentsQuery = query(collection(firestore, 'students'), where('institutionId', '==', selectedInstitution), where('userId', '==', user.uid));
        const studentsSnapshot = await getDocs(studentsQuery);
        const allStudentsInInst = studentsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Student));

        const attendanceQuery = query(
            collection(firestore, 'attendances'), 
            where('institutionId', '==', selectedInstitution),
            where('month', '==', monthStr),
            where('userId', '==', user.uid)
        );
        const attendanceSnapshot = await getDocs(attendanceQuery);
        const allAttendancesInMonth = attendanceSnapshot.docs.map(doc => doc.data() as Attendance);

        // نفس حساب التقرير المطبوع: النسب على الحصص المسجّلة فعلاً
        const reports: LevelReport[] = LEVELS.map(level => {
            const rows = buildRows(allStudentsInInst.filter(s => s.level === level), allAttendancesInMonth);
            return {
                level,
                totalStudents: rows.length,
                total: addCounts(rows.map(r => r.counts)),
                topAbsences: rows.filter(r => r.counts.absences > 0)
                    .sort((x, y) => y.counts.absences - x.counts.absences)
                    .slice(0, 5)
                    .map(r => ({ studentName: `${r.student.lastName} ${r.student.firstName}`, absenceCount: r.counts.absences })),
            };
        }).filter(r => r.totalStudents > 0);

        setReportData(reports);
        } catch (error) {
            console.error("Failed to build report:", error);
            toast({ title: "تعذّر إنشاء التقرير", description: "تحقّق من الاتصال ثم أعد المحاولة.", variant: "destructive" });
        } finally {
            setIsLoading(false);
        }
    };
    
    const handlePrintReport = () => {
        if (!selectedInstitution) {
            toast({ title: "اختر المؤسسة أولاً", variant: "destructive" });
            return;
        }
        const params = new URLSearchParams({ institutionId: selectedInstitution, month: format(currentDate, 'yyyy-MM') });
        window.open(`/attendance/print-report?${params.toString()}`, '_blank')?.focus();
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader className="pb-3">
                    <CardTitle>تقرير شهري</CardTitle>
                    <CardDescription>نسب الحضور والتلاميذ الأكثر غياباً لكل مستوى.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 md:flex-row md:items-center">
                    <Select onValueChange={setSelectedInstitution} value={selectedInstitution} disabled={loadingInstitutions}>
                        <SelectTrigger className="w-full md:w-[250px]" aria-label="المؤسسة">
                            <SelectValue placeholder="اختر المؤسسة" />
                        </SelectTrigger>
                        <SelectContent>
                            {institutions?.map(inst => (
                                <SelectItem key={inst.id} value={inst.id}>{inst.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <div className="flex items-center justify-between gap-1 rounded-lg border bg-card p-1 md:justify-start">
                        <IconButton label="الشهر السابق" onClick={() => { setCurrentDate(subMonths(currentDate, 1)); setReportData(null); }}><ChevronRight /></IconButton>
                        <p aria-live="polite" className="w-32 text-center text-sm font-semibold">{format(currentDate, 'MMMM yyyy', { locale: ar })}</p>
                        <IconButton label="الشهر التالي" onClick={() => { setCurrentDate(addMonths(currentDate, 1)); setReportData(null); }}><ChevronLeft /></IconButton>
                    </div>
                    <Button onClick={handleGenerateReport} loading={isLoading} disabled={!selectedInstitution}>
                        <BarChart3 /> عرض التقرير
                    </Button>
                     <Button variant="outline" onClick={handlePrintReport} disabled={!reportData || reportData.length === 0}>
                        <Printer />
                        طباعة التقرير
                    </Button>
                </CardContent>
            </Card>

            {isLoading ? (
                <div className="grid gap-4 md:grid-cols-3" aria-busy="true">
                    {[0, 1, 2].map(i => <Skeleton key={i} className="h-56 rounded-xl" />)}
                </div>
            ) : reportData && reportData.length === 0 ? (
                <Card><EmptyState icon={CalendarX} title="لا توجد بيانات لهذا الشهر" description="لم نجد تلاميذ أو سجلات حضور في المؤسسة المحددة لهذا الشهر." /></Card>
            ) : reportData ? (
                <div className="stagger space-y-4 sm:space-y-6">
                {reportData.map(report => (
                    <Card key={report.level} >
                        <CardHeader>
                            <CardTitle className="text-lg">{report.level}</CardTitle>
                        </CardHeader>
                        <CardContent className="grid md:grid-cols-3 gap-6">
                            <div className="md:col-span-1 space-y-4">
                                <StatCard title="إجمالي التلاميذ" value={report.totalStudents} icon={Users} description={`${report.total.recorded} حصة مسجّلة`}/>
                                <StatCard title="عدد الغيابات" value={report.total.absences} icon={CalendarX} description={`نسبة الغياب ${pct(report.total.absenceRate)} · مبرر ${report.total.justified} · بدون لباس ${report.total.noOutfit}`}/>
                            </div>
                             <div className="md:col-span-1">
                                <h3 className="mb-2 text-center text-sm font-semibold text-muted-foreground">نسبة الحضور والغياب</h3>
                                {report.total.recorded > 0
                                    ? <AttendancePie present={report.total.attendanceRate ?? 0} absent={report.total.absenceRate ?? 0} />
                                    : <p className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">لا حصص مسجّلة هذا الشهر.</p>}
                            </div>
                            <div className="md:col-span-1">
                                 <h3 className="mb-2 text-center text-sm font-semibold text-muted-foreground">التلاميذ الأكثر غياباً</h3>
                                 <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>التلميذ</TableHead>
                                            <TableHead className="text-center">عدد الغيابات</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {report.topAbsences.length > 0 ? report.topAbsences.map(s => (
                                            <TableRow key={s.studentName}>
                                                <TableCell>{s.studentName}</TableCell>
                                                <TableCell className="text-center"><Badge variant="destructive">{s.absenceCount}</Badge></TableCell>
                                            </TableRow>
                                        )) : (
                                            <TableRow>
                                                <TableCell colSpan={2} className="text-center h-24 text-muted-foreground">لا توجد غيابات مسجلة.</TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                 </Table>
                            </div>
                        </CardContent>
                    </Card>
                ))}
                </div>
            ) : (
                <Card><EmptyState icon={BarChart3} title="اختر المؤسسة والشهر" description="ثم اضغط «عرض التقرير» لرؤية نسب الحضور حسب المستوى." /></Card>
            )}
        </div>
    );
}

export default function AttendancePage() {
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => {
        setIsMounted(true);
    }, []);

    if (!isMounted) return null;

    return (
        <div className="space-y-5 sm:space-y-6">
            <PageHeader title="المناداة" description="سجّل حضور الحصة بنقرة لكل تلميذ، واستخرج التقارير الشهرية." />
            
            <Tabs defaultValue="registration" className="w-full">
                <TabsList className="grid w-full grid-cols-2 sm:max-w-md">
                    <TabsTrigger value="registration" className="gap-2"><Clock className="h-4 w-4" />التسجيل</TabsTrigger>
                    <TabsTrigger value="reports" className="gap-2"><BarChart3 className="h-4 w-4" />التقارير</TabsTrigger>
                </TabsList>
                <TabsContent value="registration">
                   <AttendanceRegistration />
                </TabsContent>
                <TabsContent value="reports">
                   <AttendanceReports />
                </TabsContent>
            </Tabs>
        </div>
    )
}
