'use client';

import { useMemo, useState } from "react";
import { collection, doc, query, where } from "firebase/firestore";
import { format, parseISO } from "date-fns";
import { ar } from "date-fns/locale";
import { CalendarDays, Clock, MapPin, Mic, Pencil, Plus, Printer, ShieldAlert, Trash2 } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { OfficialHeader } from "@/components/official-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { addDocumentNonBlocking, deleteDocumentNonBlocking, setDocumentNonBlocking, useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import { useToast } from "@/hooks/use-toast";
import type { ProfessorProfile, Seminar } from "@/lib/types";
import { cn } from "@/lib/utils";

type Draft = { topic: string; date: string; time: string; place: string; notes: string };
const emptyDraft: Draft = { topic: "", date: "", time: "", place: "", notes: "" };

const todayStr = () => format(new Date(), "yyyy-MM-dd");
const longDate = (d: string) => format(parseISO(d), "EEEE d MMMM yyyy", { locale: ar });
const shortDate = (d: string) => d.split("-").reverse().join("/");
const chrono = (a: Seminar, b: Seminar) => a.date.localeCompare(b.date) || (a.time || "").localeCompare(b.time || "");

export default function SeminarsSchedulePage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [editing, setEditing] = useState<Seminar | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<Seminar | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { data: seminars, isLoading, error: loadError } = useCollection<Seminar>(
    useMemoFirebase(() => (user ? query(collection(firestore, "seminars"), where("userId", "==", user.uid)) : null), [firestore, user])
  );
  const { data: profile } = useDoc<ProfessorProfile>(
    useMemoFirebase(() => (user ? doc(firestore, "professor_profile", user.uid) : null), [firestore, user])
  );

  const today = todayStr();
  const { upcoming, past, all } = useMemo(() => {
    const list = [...(seminars ?? [])].sort(chrono);
    return {
      all: list,
      upcoming: list.filter((s) => s.date >= today),
      past: list.filter((s) => s.date < today).reverse(), // الأحدث أولاً
    };
  }, [seminars, today]);

  const errors = {
    topic: !draft.topic.trim() ? "الموضوع مطلوب." : "",
    date: !draft.date ? "التاريخ مطلوب." : "",
    time: !draft.time ? "الوقت مطلوب." : "",
    place: !draft.place.trim() ? "المكان مطلوب." : "",
  };
  const invalid = Object.values(errors).some(Boolean);

  const openNew = () => { setDraft(emptyDraft); setTouched(false); setEditing("new"); };
  const openEdit = (s: Seminar) => {
    setDraft({ topic: s.topic, date: s.date, time: s.time, place: s.place, notes: s.notes ?? "" });
    setTouched(false);
    setEditing(s);
  };

  const save = async () => {
    setTouched(true);
    if (!user || invalid) return;
    setSaving(true);
    const data = {
      userId: user.uid,
      topic: draft.topic.trim().slice(0, 300),
      date: draft.date,
      time: draft.time,
      place: draft.place.trim().slice(0, 200),
      notes: draft.notes.trim().slice(0, 1000),
    };
    try {
      if (editing && editing !== "new") await setDocumentNonBlocking(doc(firestore, "seminars", editing.id), data, { merge: true });
      else await addDocumentNonBlocking(collection(firestore, "seminars"), data);
      toast({ title: editing === "new" ? "أُضيفت الندوة" : "حُفظت التعديلات", description: data.topic, variant: "success" });
      setEditing(null);
    } catch (e) {
      const denied = /permission/i.test(String((e as Error)?.message ?? e));
      toast({ title: "تعذّر الحفظ", description: denied ? "قاعدة البيانات رفضت الحفظ: قواعد الحماية الجديدة لم تُنشر بعد." : "لم تُحفظ الندوة. أعد المحاولة.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteDocumentNonBlocking(doc(firestore, "seminars", toDelete.id));
      toast({ title: "حُذفت الندوة", description: toDelete.topic, variant: "success" });
      setToDelete(null);
    } catch {
      toast({ title: "تعذّر الحذف", description: "أعد المحاولة.", variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  const fieldError = (k: keyof typeof errors) => touched && errors[k] ? <p className="text-xs text-destructive">{errors[k]}</p> : null;

  const renderRow = (s: Seminar, next = false) => (
    <li key={s.id} className={cn("flex items-start gap-3 p-4 sm:gap-4", next && "bg-accent/40")}>
      <div className={cn("flex w-14 shrink-0 flex-col items-center rounded-lg border py-1.5 text-center leading-tight", next ? "border-primary/40 bg-card" : "bg-muted/50")}>
        <span className="text-lg font-bold tabular-nums">{format(parseISO(s.date), "d")}</span>
        <span className="text-[11px] text-muted-foreground">{format(parseISO(s.date), "MMM", { locale: ar })}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => openEdit(s)} className="text-start font-semibold hover:underline">{s.topic}</button>
          {next && <Badge>القادمة</Badge>}
          {s.date === today && <Badge variant="warning">اليوم</Badge>}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />{longDate(s.date)}</span>
          <span className="inline-flex items-center gap-1 tabular-nums" dir="ltr"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{s.time}</span>
          <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{s.place}</span>
        </div>
        {s.notes && <p className="whitespace-pre-wrap text-sm">{s.notes}</p>}
      </div>
      <div className="flex shrink-0 gap-1">
        <IconButton label={`تعديل ${s.topic}`} onClick={() => openEdit(s)}><Pencil /></IconButton>
        <IconButton label={`حذف ${s.topic}`} variant="ghost-destructive" onClick={() => setToDelete(s)}><Trash2 /></IconButton>
      </div>
    </li>
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="space-y-5 print:hidden">
        <PageHeader
          title="جدول الندوات"
          description="سجّل الندوات التربوية بموضوعها وتاريخها ووقتها ومكانها، واطبع الجدول للدفتر البيداغوجي."
          actions={
            <>
              <Button variant="outline" onClick={() => window.print()} disabled={all.length === 0}><Printer /> طباعة</Button>
              <Button onClick={openNew}><Plus /> إضافة ندوة</Button>
            </>
          }
        />

        {loadError ? (
          <Card>
            <EmptyState
              icon={ShieldAlert}
              title="تعذّرت قراءة الندوات"
              description={/permission/i.test(loadError.message)
                ? "قاعدة البيانات ترفض الوصول إلى الندوات: قواعد الحماية (Firestore rules) الجديدة لم تُنشر بعد. انشرها ثم أعد تحميل الصفحة."
                : "تحقّق من الاتصال بالإنترنت ثم أعد تحميل الصفحة."}
              action={<Button variant="outline" onClick={() => window.location.reload()}>إعادة التحميل</Button>}
            />
          </Card>
        ) : isLoading ? (
          <Card className="space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</Card>
        ) : all.length === 0 ? (
          <Card>
            <EmptyState icon={Mic} title="لا توجد ندوات بعد" description="أضف أول ندوة تربوية: الموضوع، التاريخ، الوقت والمكان." action={<Button onClick={openNew}><Plus /> إضافة ندوة</Button>} />
          </Card>
        ) : (
          <>
            <Card className="overflow-hidden">
              <h2 className="border-b px-4 py-3 text-sm font-semibold">الندوات القادمة <span className="text-muted-foreground">({upcoming.length})</span></h2>
              {upcoming.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">لا توجد ندوات قادمة.</p>
              ) : (
                <ul className="divide-y">{upcoming.map((s, i) => renderRow(s, i === 0))}</ul>
              )}
            </Card>
            {past.length > 0 && (
              <Card className="overflow-hidden">
                <h2 className="border-b px-4 py-3 text-sm font-semibold">الندوات المنجزة <span className="text-muted-foreground">({past.length})</span></h2>
                <ul className="divide-y opacity-90">{past.map((s) => renderRow(s))}</ul>
              </Card>
            )}
          </>
        )}
      </div>

      {/* ── نسخة الطباعة ── */}
      <section className="hidden bg-white text-black print:block" dir="rtl">
        <style>{`@media print { @page { size: A4 portrait; margin: 1.2cm; } }`}</style>
        <OfficialHeader title="جدول الندوات التربوية" subtitle="مادة التربية البدنية والرياضية" wilaya={profile?.wilaya} schoolYear={profile?.schoolYear}>
          <span>الأستاذ(ة): {`${profile?.lastName ?? ""} ${profile?.firstName ?? ""}`.trim() || "........"}</span>
          <span>المؤسسة: {profile?.schoolName || "........"}</span>
        </OfficialHeader>
        <table className="w-full border-collapse text-[10pt] [&_td]:border [&_td]:border-black [&_td]:px-1.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-black [&_th]:bg-gray-100 [&_th]:px-1.5 [&_th]:py-1">
          <thead>
            <tr>
              <th className="w-8">الرقم</th>
              <th>الموضوع</th>
              <th className="w-24">التاريخ</th>
              <th className="w-16">الوقت</th>
              <th>المكان</th>
              <th className="w-[22%]">ملاحظات</th>
            </tr>
          </thead>
          <tbody>
            {all.map((s, i) => (
              <tr key={s.id} className="break-inside-avoid">
                <td className="text-center">{i + 1}</td>
                <td>{s.topic}</td>
                <td className="text-center">{shortDate(s.date)}</td>
                <td className="text-center" dir="ltr">{s.time}</td>
                <td>{s.place}</td>
                <td>{s.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* ── إضافة / تعديل ── */}
      <Dialog open={!!editing} onOpenChange={(o) => !saving && !o && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "إضافة ندوة" : "تعديل الندوة"}</DialogTitle>
            <DialogDescription>كل الحقول مطلوبة ما عدا الملاحظات.</DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
            <div className="grid gap-1.5">
              <Label htmlFor="sem-topic">الموضوع</Label>
              <Input id="sem-topic" autoFocus maxLength={300} placeholder="مثال: بناء الوضعيات التعلمية في التربية البدنية" value={draft.topic} aria-invalid={touched && !!errors.topic} onChange={(e) => setDraft((d) => ({ ...d, topic: e.target.value }))} />
              {fieldError("topic")}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="sem-date">التاريخ</Label>
                <Input id="sem-date" type="date" value={draft.date} aria-invalid={touched && !!errors.date} onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))} />
                {fieldError("date")}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="sem-time">الوقت</Label>
                <Input id="sem-time" type="time" value={draft.time} aria-invalid={touched && !!errors.time} onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))} />
                {fieldError("time")}
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sem-place">المكان</Label>
              <Input id="sem-place" maxLength={200} placeholder="مثال: ابتدائية الأمير عبد القادر" value={draft.place} aria-invalid={touched && !!errors.place} onChange={(e) => setDraft((d) => ({ ...d, place: e.target.value }))} />
              {fieldError("place")}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sem-notes">ملاحظات (اختياري)</Label>
              <Textarea id="sem-notes" rows={2} maxLength={1000} placeholder="المنشّط، الوثائق المطلوبة…" value={draft.notes} onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={saving}>إلغاء</Button>
              <Button type="submit" loading={saving}>حفظ</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !deleting && !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>حذف الندوة؟</AlertDialogTitle>
            <AlertDialogDescription>ستُحذف ندوة «{toDelete?.topic}» نهائياً. لا يمكن التراجع عن هذا الإجراء.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>إلغاء</AlertDialogCancel>
            <Button variant="destructive" onClick={confirmDelete} loading={deleting}>حذف نهائياً</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
