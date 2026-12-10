
'use client';

import { useAutoPrint } from '@/hooks/use-auto-print';
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { OfficialEmblem } from '@/components/official-header';
import { useMemoFirebase } from "@/firebase/provider";
import { collection, query, where, doc } from "firebase/firestore";
import type { DailyLog, Institution, ProfessorProfile } from "@/lib/types";
import { Fragment, Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { format, parseISO } from "date-fns";
import { ar } from "date-fns/locale";
import { TERMS, schoolStartYear, termOf, type TermNo } from "@/lib/school-calendar";
import { termRange } from "@/lib/timetable";
import { Loader2 } from "lucide-react";

function PrintContent() {
    const firestore = useFirestore();
    const { user } = useUser();
    const params = useSearchParams();
    const termParam = Number(params.get('term'));
    // بدون فصل محدد: الفصل الحالي من السنة الدراسية الجارية
    const term: TermNo = termParam === 1 || termParam === 2 || termParam === 3 ? termParam : termOf();
    const range = useMemo(() => termRange(term, schoolStartYear()), [term]);

    // Fetch professor profile
    const profileDocRef = useMemoFirebase(() => user ? doc(firestore, 'professor_profile', user.uid) : null, [firestore, user]);
    const { data: profileData, isLoading: loadingProfile } = useDoc<ProfessorProfile>(profileDocRef);
    
    // Fetch all institutions to create a map
    const { data: institutions, isLoading: loadingInstitutions } = useCollection<Institution>(
        useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null, [firestore, user])
    );
    const institutionMap = useMemo(() => {
        return new Map(institutions?.map(i => [i.id, i.name]));
    }, [institutions]);

    // Fetch user's daily logs
    const userLogsQuery = useMemoFirebase(() => 
        user ? query(collection(firestore, 'daily_logs'), where('userId', '==', user.uid)) : null, 
    [firestore, user]);
    const { data: dailyLogs, isLoading: loadingLogs } = useCollection<DailyLog>(userLogsQuery);

    const sortedLogs = useMemo(() => {
        if (!dailyLogs) return [];
        return dailyLogs.filter(l => l.date >= range.from && l.date <= range.to).sort((a,b) => {
            const dateA = a.date ? new Date(a.date).getTime() : 0;
            const dateB = b.date ? new Date(b.date).getTime() : 0;
            if(dateA !== dateB) return dateA - dateB; // Sort by date first
            // Then sort by start time
            return (a.startTime || "").localeCompare(b.startTime || "");
        });
    }, [dailyLogs, range]);
    
    const isLoading = loadingProfile || loadingInstitutions || loadingLogs;

    useAutoPrint(!isLoading && sortedLogs.length > 0);


    if (isLoading) {
        return <div className="flex h-screen items-center justify-center"><Loader2 className="animate-spin h-8 w-8" /> <span className="ms-2">جاري تحضير الطباعة...</span></div>;
    }
    
    if (!sortedLogs || sortedLogs.length === 0) {
        return <div className="flex h-screen items-center justify-center p-6 text-center"><p>لا توجد قيود في {TERMS[term].label} ({range.from.split('-').reverse().join('/')} — {range.to.split('-').reverse().join('/')}).</p></div>;
    }

    const professorName = `${profileData?.firstName || ''} ${profileData?.lastName || ''}`.trim();
    
    const primaryInstitutions = new Set(sortedLogs.map(log => institutionMap.get(log.institutionId)).filter(Boolean));

    return (
        <div className="p-4 bg-white text-black font-body text-xs">
            <title>{`الكراس اليومي — ${TERMS[term].label}`}</title>
            <style>{`
                @media print {
                    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                    @page { size: A4 landscape; margin: 1cm; }
                    .print-header, .print-footer { position: relative; }
                    .print-table { width: 100%; border-collapse: collapse; }
                    .print-table th, .print-table td { border: 1px solid #000; padding: 4px; text-align: center; vertical-align: middle; font-size: 9pt; word-break: break-word; }
                    .print-table thead { display: table-header-group; background-color: #e2e8f0; }
                    .print-table tbody tr { page-break-inside: avoid; }
                    .print-table .text-right { text-align: right; }
                }
            `}</style>
            
             <header className="print-header text-center mb-4 space-y-1">
                <div className="flex items-center justify-between gap-3">
                    <OfficialEmblem kind="algeria" />
                    <p className="text-xs font-bold leading-relaxed">الجمهورية الجزائرية الديمقراطية الشعبية<br />وزارة التربية الوطنية</p>
                    <OfficialEmblem kind="ministry" />
                </div>
                <h1 className="text-lg font-bold">مديرية التربية لولاية: {profileData?.wilaya || '...'}</h1>
                <h2 className="text-base font-bold">الكراس اليومي — مادة التربية البدنية والرياضية — {TERMS[term].label}</h2>
                <div className="flex justify-between text-sm px-4">
                    <span>الأستاذ(ة): {professorName || '...'}</span>
                    <span>المؤسسة: {Array.from(primaryInstitutions).join(' - ')}</span>
                    <span>الموسم الدراسي: {profileData?.schoolYear || '...'}</span>
                </div>
            </header>

            <main>
                <table className="w-full border-collapse border border-gray-600 print-table">
                    <thead>
                        <tr>
                            <th>المدرسة</th>
                            <th>التاريخ</th>
                            <th>الوقت</th>
                            <th className="w-[22%]">التعلمات</th>
                            <th className="w-[22%]">محتوى التعلم</th>
                            <th>رقم المذكرة</th>
                            <th className="w-[18%]">الملاحظة</th>
                        </tr>
                    </thead>
                    <tbody>
                        {sortedLogs.map((log, i) => {
                            const month = log.date.slice(0, 7);
                            const newMonth = i === 0 || sortedLogs[i - 1].date.slice(0, 7) !== month;
                            return (<Fragment key={log.id}>
                            {newMonth && (
                                <tr className="month-row"><td colSpan={7} style={{ background: '#f1f5f9', fontWeight: 700 }}>{format(parseISO(log.date), 'MMMM yyyy', { locale: ar })}</td></tr>
                            )}
                            <tr>
                                <td>{institutionMap.get(log.institutionId) || 'غير معروف'}</td>
                                <td style={{ whiteSpace: 'nowrap' }}>{format(parseISO(log.date), 'EEEE', { locale: ar })}<br />{log.date.split('-').reverse().join('/')}</td>
                                <td dir="ltr">{[log.startTime, log.endTime].filter(Boolean).join(' - ')}</td>
                                <td className="text-right">{log.learnings}</td>
                                <td className="text-right">{log.learningContent}</td>
                                <td>{log.memoNumber}</td>
                                <td className="text-right">{log.observation}</td>
                            </tr>
                            </Fragment>);
                        })}
                    </tbody>
                </table>
            </main>
        </div>
    );
}

export default function DailyLogPrintPage() {
    return (
        <Suspense fallback={<div className="flex h-screen items-center justify-center">جاري التحميل...</div>}>
            <PrintContent />
        </Suspense>
    );
}

    