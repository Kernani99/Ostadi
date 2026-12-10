'use client';

import { useEffect, useMemo, useState } from "react";
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import { ArrowLeft, CalendarRange, CheckCircle2, Download, GraduationCap, Search, X } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import { useToast } from "@/hooks/use-toast";
import { diagnosticDocId, downloadBackup } from "@/lib/backup";
import { commitInChunks } from "@/lib/firestore-batch";
import { LEVELS } from "@/lib/levels";
import { schoolStartYear } from "@/lib/school-calendar";
import type { Institution, ProfessorProfile, Student } from "@/lib/types";

const LAST_LEVEL = LEVELS[LEVELS.length - 1];
const nextLevel = (level: string) => {
  const i = LEVELS.indexOf(level as (typeof LEVELS)[number]);
  return i >= 0 && i < LEVELS.length - 1 ? LEVELS[i + 1] : null;
};
const fullName = (s: Student) => `${s.lastName} ${s.firstName}`;

/** «2026/2027» → «2027/2028»؛ وإلا السنة التي تبدأ في سبتمبر القادم/الحالي. */
function proposeNextYear(current?: string) {
  const m = current?.match(/(\d{4})\s*[/\-–]\s*(\d{4})/);
  if (m) return `${Number(m[1]) + 1}/${Number(m[2]) + 1}`;
  const y = schoolStartYear();
  return `${y}/${y + 1}`;
}

export default function NewSchoolYearPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const { data: profile } = useDoc<ProfessorProfile>(useMemoFirebase(() => (user ? doc(firestore, "professor_profile", user.uid) : null), [firestore, user]));
  const { data: institutions } = useCollection<Institution>(useMemoFirebase(() => (user ? query(collection(firestore, "institutions"), where("userId", "==", user.uid)) : null), [firestore, user]));
  const { data: students, isLoading } = useCollection<Student>(useMemoFirebase(() => (user ? query(collection(firestore, "students"), where("userId", "==", user.uid)) : null), [firestore, user]));

  const [newYear, setNewYear] = useState("");
  useEffect(() => { if (profile !== undefined && !newYear) setNewYear(proposeNextYear(profile?.schoolYear)); }, [profile, newYear]);

  const [graduate, setGraduate] = useState(true);
  const [resetExempt, setResetExempt] = useState(true);
  const [clearGroups, setClearGroups] = useState(true);
  const [clearEvaluations, setClearEvaluations] = useState(true);
  const [repeaters, setRepeaters] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

  const [backingUp, setBackingUp] = useState(false);
  const [backedUp, setBackedUp] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [done, setDone] = useState(false);

  const list = students ?? [];
  const plan = useMemo(() => {
    const promote = list.filter((s) => !repeaters.has(s.id) && nextLevel(s.level));
    const leaving = list.filter((s) => !repeaters.has(s.id) && s.level === LAST_LEVEL);
    return { promote, leaving, repeat: list.filter((s) => repeaters.has(s.id)) };
  }, [list, repeaters]);
  const byLevel = useMemo(() => LEVELS.map((l) => ({ level: l, count: list.filter((s) => s.level === l).length })), [list]);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return list.filter((s) => !repeaters.has(s.id) && fullName(s).toLowerCase().includes(q)).slice(0, 8);
  }, [list, search, repeaters]);

  const diagIds = useMemo(
    () => (user ? (institutions ?? []).flatMap((i) => LEVELS.map((l) => diagnosticDocId(user.uid, i.id, l))) : []),
    [institutions, user]
  );

  const backup = async () => {
    if (!user) return;
    setBackingUp(true);
    try {
      await downloadBackup(firestore, user.uid, diagIds);
      setBackedUp(true);
      toast({ title: "نُزّلت النسخة الاحتياطية", description: "احتفظ بالملف في مكان آمن.", variant: "success" });
    } catch {
      toast({ title: "تعذّر إنشاء النسخة الاحتياطية", description: "تحقّق من الاتصال وأعد المحاولة.", variant: "destructive" });
    } finally {
      setBackingUp(false);
    }
  };

  const yearValid = /^\d{4}\/\d{4}$/.test(newYear.trim());

  const run = async () => {
    if (!user) return;
    setRunning(true);
    try {
      // 1) التلاميذ: ترقية أو تخرّج أو إعادة
      setProgress("ترقية التلاميذ…");
      const exemptReset = resetExempt
        ? { status: "active", exemptionType: deleteField(), exemptionReason: deleteField(), exemptionStart: deleteField(), exemptionEnd: deleteField(), hasMedicalCertificate: deleteField() }
        : {};
      const groupReset = clearGroups ? { departmentId: null } : {};
      await commitInChunks(firestore, list, (batch, s) => {
        const ref = doc(firestore, "students", s.id);
        const isRepeater = repeaters.has(s.id);
        if (!isRepeater && s.level === LAST_LEVEL && graduate) { batch.delete(ref); return; }
        const level = isRepeater ? s.level : nextLevel(s.level) ?? s.level;
        batch.update(ref, { level, ...exemptReset, ...groupReset });
      });

      // 2) تقييمات السنة المنتهية (المعرّفات تتكرر مع نفس المستوى فتختلط بالسنة الجديدة)
      if (clearEvaluations) {
        setProgress("مسح تقييمات السنة المنتهية…");
        const evals = await getDocs(query(collection(firestore, "evaluations"), where("userId", "==", user.uid)));
        await commitInChunks(firestore, evals.docs, (batch, d) => batch.delete(d.ref));
        for (const id of diagIds) {
          const ref = doc(firestore, "diagnostic_evaluations", id);
          if ((await getDoc(ref)).exists()) await deleteDoc(ref);
        }
      }

      // 3) السنة الدراسية في البطاقة الفنية (تظهر في كل الوثائق المطبوعة)
      setProgress("تحديث السنة الدراسية…");
      await setDoc(doc(firestore, "professor_profile", user.uid), { schoolYear: newYear.trim() }, { merge: true });

      setDone(true);
      setConfirmOpen(false);
      toast({ title: `مرحباً بالسنة الدراسية ${newYear.trim()}`, description: "رُقّي التلاميذ وجُهّزت المنصة للسنة الجديدة.", variant: "success" });
    } catch {
      toast({ title: "توقّف الانتقال قبل اكتماله", description: "بعض الخطوات لم تكتمل. تحقّق من الاتصال، وراجع قائمة التلاميذ قبل إعادة المحاولة.", variant: "destructive" });
    } finally {
      setRunning(false);
      setProgress("");
    }
  };

  if (done) {
    return (
      <div className="space-y-6">
        <PageHeader title="الانتقال إلى سنة دراسية جديدة" />
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <CheckCircle2 className="h-12 w-12 text-success" />
            <h2 className="text-xl font-bold">تم الانتقال إلى {newYear}</h2>
            <p className="max-w-md text-sm text-muted-foreground">الخطوة التالية: سجّل تلاميذ السنة الأولى الجدد، ثم وزّع التلاميذ على أفواج السنة الجديدة.</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button asChild><a href="/students">التلاميذ <ArrowLeft /></a></Button>
              <Button asChild variant="outline"><a href="/departments">الأفواج</a></Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="الانتقال إلى سنة دراسية جديدة"
        description="ترقية كل التلاميذ إلى المستوى التالي وتجهيز المنصة للسنة الجديدة، في خطوة واحدة."
      />

      {/* 1. النسخة الاحتياطية */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">1</span> نسخة احتياطية</CardTitle>
          <CardDescription>ملف يحتوي كل بياناتك الحالية (التلاميذ، المناداة، التقييمات، الكراس…). يُنصح بتنزيله قبل الانتقال.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant={backedUp ? "outline" : "default"} onClick={backup} loading={backingUp}>
            {backedUp ? <CheckCircle2 className="text-success" /> : <Download />} {backedUp ? "نُزّلت — تنزيل مرة أخرى" : "تنزيل النسخة الاحتياطية"}
          </Button>
        </CardContent>
      </Card>

      {/* 2. الإعدادات */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">2</span> إعدادات الانتقال</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="ny-year">السنة الدراسية الجديدة</Label>
            <Input id="ny-year" dir="ltr" className="text-end tabular-nums" value={newYear} aria-invalid={!yearValid} onChange={(e) => setNewYear(e.target.value)} placeholder="2027/2028" />
            {!yearValid && <p className="text-xs text-destructive">الصيغة: 2027/2028</p>}
          </div>

          <div className="space-y-3">
            {[
              [graduate, setGraduate, `حذف تلاميذ ${LAST_LEVEL} (انتقلوا إلى المتوسط)`, "إن ألغيتَ هذا الخيار يبقون في قائمتك."],
              [resetExempt, setResetExempt, "إلغاء كل الإعفاءات", "الإعفاء يتجدد كل سنة بشهادة طبية جديدة."],
              [clearGroups, setClearGroups, "إفراغ الأفواج", "تبقى الأفواج بأسمائها، ويُعاد توزيع التلاميذ عليها."],
              [clearEvaluations, setClearEvaluations, "مسح التقييم المستمر والتشخيصي للسنة المنتهية", "حتى لا تختلط نقاط السنة الماضية بالجديدة. المناداة والكراس اليومي والندوات تبقى أرشيفاً."],
            ].map(([value, set, label, hint]) => (
              <label key={label as string} className="flex items-start gap-3">
                <Checkbox className="mt-0.5" checked={value as boolean} onCheckedChange={(v) => (set as (b: boolean) => void)(v === true)} />
                <span className="text-sm"><span className="font-medium">{label as string}</span><span className="block text-xs text-muted-foreground">{hint as string}</span></span>
              </label>
            ))}
          </div>

          <div className="space-y-2 border-t pt-4">
            <p className="text-sm font-medium">التلاميذ المعيدون <span className="font-normal text-muted-foreground">— يبقون في مستواهم ولا يُرقَّون</span></p>
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" aria-label="بحث عن تلميذ معيد" placeholder="ابحث بالاسم لإضافة معيد…" className="ps-9" value={search} onChange={(e) => setSearch(e.target.value)} />
              {matches.length > 0 && (
                <div className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg border bg-popover shadow-pop">
                  {matches.map((s) => (
                    <button key={s.id} type="button" className="flex w-full justify-between px-3 py-2.5 text-start text-sm hover:bg-muted"
                      onClick={() => { setRepeaters((r) => new Set(r).add(s.id)); setSearch(""); }}>
                      <span>{fullName(s)}</span><span className="text-xs text-muted-foreground">{s.level}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {plan.repeat.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {plan.repeat.map((s) => (
                  <Badge key={s.id} variant="secondary" className="gap-1 py-1 pe-1">
                    {fullName(s)} · {s.level}
                    <button type="button" aria-label={`إزالة ${fullName(s)} من المعيدين`} className="rounded p-0.5 hover:bg-background"
                      onClick={() => setRepeaters((r) => { const n = new Set(r); n.delete(s.id); return n; })}><X className="h-3 w-3" /></button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 3. الملخص */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">3</span> ملخص ما سيحدث</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {byLevel.map(({ level, count }) => {
              const nl = nextLevel(level);
              return (
                <div key={level} className="rounded-lg border p-3 text-center text-sm">
                  <p className="text-xs text-muted-foreground">{level}</p>
                  <p className="text-lg font-bold tabular-nums">{isLoading ? "…" : count}</p>
                  <p className="text-xs">{nl ? `← ${nl}` : graduate ? "← المتوسط" : "يبقون"}</p>
                </div>
              );
            })}
          </div>
          <ul className="space-y-1 text-sm">
            <li>• يُرقّى <b>{plan.promote.length}</b> تلميذ إلى المستوى التالي.</li>
            {graduate && <li>• يُحذف <b>{plan.leaving.length}</b> تلميذ من {LAST_LEVEL}.</li>}
            {plan.repeat.length > 0 && <li>• يبقى <b>{plan.repeat.length}</b> معيد في مستواه.</li>}
            <li>• تصبح السنة الدراسية في كل الوثائق: <b dir="ltr">{newYear || "—"}</b></li>
          </ul>
          <Button onClick={() => { setConfirmText(""); setConfirmOpen(true); }} disabled={!yearValid || isLoading || list.length === 0}>
            <GraduationCap /> بدء الانتقال إلى {newYear}
          </Button>
          {!backedUp && <p className="text-xs text-warning-foreground dark:text-warning">لم تُنزّل نسخة احتياطية بعد.</p>}
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={(o) => !running && setConfirmOpen(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2"><CalendarRange className="h-5 w-5" /> تأكيد الانتقال إلى {newYear}</AlertDialogTitle>
            <AlertDialogDescription>
              هذه العملية لا يمكن التراجع عنها من المنصة{backedUp ? "" : "، ولم تُنزّل نسخة احتياطية"}. للتأكيد اكتب السنة الجديدة: <b dir="ltr">{newYear}</b>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input dir="ltr" className="text-end tabular-nums" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder={newYear} aria-label="اكتب السنة الجديدة للتأكيد" disabled={running} />
          {running && <p className="text-sm text-muted-foreground" aria-live="polite">{progress}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={running}>إلغاء</AlertDialogCancel>
            <Button onClick={run} loading={running} disabled={confirmText.trim() !== newYear.trim()}>تأكيد الانتقال</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
