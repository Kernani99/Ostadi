'use client';

import { useEffect, useMemo, useState } from "react";
import { collection, doc, query, where, updateDoc, deleteField } from "firebase/firestore";
import { HeartPulse, Pencil, Plus, Printer, Search, UserCheck } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { OfficialHeader } from "@/components/official-header";
import { PrintNoneRow } from "@/components/print-none-row";
import { EmptyState, NoResultsState, ResultCount, TableSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import { useToast } from "@/hooks/use-toast";
import { LEVELS } from "@/lib/levels";
import type { Department, Institution, ProfessorProfile, Student } from "@/lib/types";
import { cn } from "@/lib/utils";

const ALL = "__all__";
const TYPE_LABEL: Record<NonNullable<Student["exemptionType"]>, string> = { total: "كلي", partial: "جزئي" };
const fullName = (s: Student) => `${s.lastName} ${s.firstName}`;
const byName = (a: Student, b: Student) => fullName(a).localeCompare(fullName(b), "ar");

/** dd/MM/yyyy للعرض والطباعة. */
const showDate = (d?: string) => (d ? d.split("-").reverse().join("/") : "");
const period = (s: Student) => {
  if (s.exemptionStart && s.exemptionEnd) return `من ${showDate(s.exemptionStart)} إلى ${showDate(s.exemptionEnd)}`;
  if (s.exemptionStart) return `ابتداءً من ${showDate(s.exemptionStart)}`;
  if (s.exemptionEnd) return `إلى ${showDate(s.exemptionEnd)}`;
  return "طول السنة";
};

type Draft = { type: "total" | "partial"; reason: string; start: string; end: string; certificate: boolean };
const emptyDraft: Draft = { type: "total", reason: "", start: "", end: "", certificate: false };

export default function ExemptedStudentsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [institutionId, setInstitutionId] = useState("");
  const [level, setLevel] = useState(ALL);
  const [search, setSearch] = useState("");

  // نافذة الإضافة/التعديل
  const [editing, setEditing] = useState<{ student: Student | null; isNew: boolean } | null>(null);
  const [pickSearch, setPickSearch] = useState("");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [saving, setSaving] = useState(false);
  const [toRevoke, setToRevoke] = useState<Student | null>(null);
  const [revoking, setRevoking] = useState(false);

  const { data: institutions, isLoading: loadingInstitutions } = useCollection<Institution>(
    useMemoFirebase(() => (user ? query(collection(firestore, "institutions"), where("userId", "==", user.uid)) : null), [firestore, user])
  );
  useEffect(() => {
    if (!institutionId && institutions?.length === 1) setInstitutionId(institutions[0].id);
  }, [institutions, institutionId]);

  const { data: students, isLoading: loadingStudents } = useCollection<Student>(
    useMemoFirebase(
      () => (user && institutionId ? query(collection(firestore, "students"), where("userId", "==", user.uid), where("institutionId", "==", institutionId)) : null),
      [firestore, user, institutionId]
    )
  );
  const { data: departments } = useCollection<Department>(
    useMemoFirebase(
      () => (user && institutionId ? query(collection(firestore, "departments"), where("userId", "==", user.uid), where("institutionId", "==", institutionId)) : null),
      [firestore, user, institutionId]
    )
  );
  const { data: profile } = useDoc<ProfessorProfile>(
    useMemoFirebase(() => (user ? doc(firestore, "professor_profile", user.uid) : null), [firestore, user])
  );

  const deptName = useMemo(() => new Map(departments?.map((d) => [d.id, d.name])), [departments]);
  const institution = institutions?.find((i) => i.id === institutionId);

  const exempted = useMemo(
    () => (students ?? []).filter((s) => s.status === "exempt" && (level === ALL || s.level === level)).sort(byName),
    [students, level]
  );
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? exempted.filter((s) => fullName(s).toLowerCase().includes(q)) : exempted;
  }, [exempted, search]);

  const candidates = useMemo(() => {
    const q = pickSearch.trim().toLowerCase();
    return (students ?? [])
      .filter((s) => s.status !== "exempt" && (level === ALL || s.level === level))
      .filter((s) => !q || fullName(s).toLowerCase().includes(q))
      .sort(byName);
  }, [students, level, pickSearch]);

  const counts = useMemo(
    () => ({ total: exempted.filter((s) => s.exemptionType !== "partial").length, partial: exempted.filter((s) => s.exemptionType === "partial").length }),
    [exempted]
  );

  const openAdd = () => {
    setDraft(emptyDraft);
    setPickSearch("");
    setEditing({ student: null, isNew: true });
  };
  const openEdit = (s: Student) => {
    setDraft({
      type: s.exemptionType ?? "total",
      reason: s.exemptionReason ?? "",
      start: s.exemptionStart ?? "",
      end: s.exemptionEnd ?? "",
      certificate: !!s.hasMedicalCertificate,
    });
    setEditing({ student: s, isNew: false });
  };

  const dateError = draft.start && draft.end && draft.end < draft.start ? "تاريخ النهاية قبل تاريخ البداية." : "";

  const save = async () => {
    const student = editing?.student;
    if (!student || dateError) return;
    setSaving(true);
    try {
      await updateDoc(doc(firestore, "students", student.id), {
        status: "exempt",
        exemptionType: draft.type,
        exemptionReason: draft.reason.trim().slice(0, 300),
        exemptionStart: draft.start || deleteField(),
        exemptionEnd: draft.end || deleteField(),
        hasMedicalCertificate: draft.certificate,
      });
      toast({ title: editing.isNew ? "أُضيف إلى قائمة المعفيين" : "حُفظت التعديلات", description: fullName(student), variant: "success" });
      setEditing(null);
    } catch {
      toast({ title: "تعذّر الحفظ", description: "لم تُحفظ بيانات الإعفاء. أعد المحاولة.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const revoke = async () => {
    if (!toRevoke) return;
    setRevoking(true);
    try {
      await updateDoc(doc(firestore, "students", toRevoke.id), {
        status: "active",
        exemptionType: deleteField(),
        exemptionReason: deleteField(),
        exemptionStart: deleteField(),
        exemptionEnd: deleteField(),
        hasMedicalCertificate: deleteField(),
      });
      toast({ title: "أُلغي الإعفاء", description: `${fullName(toRevoke)} يعود إلى الممارسة.`, variant: "success" });
      setToRevoke(null);
    } catch {
      toast({ title: "تعذّر إلغاء الإعفاء", description: "أعد المحاولة.", variant: "destructive" });
    } finally {
      setRevoking(false);
    }
  };

  const loading = loadingInstitutions || (!!institutionId && loadingStudents);

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="space-y-5 print:hidden">
        <PageHeader
          title="قائمة المعفيين من الممارسة"
          description="التلاميذ المعفون كلياً أو جزئياً من حصة التربية البدنية، مع سبب الإعفاء ومدته."
          actions={
            <>
              <Button variant="outline" onClick={() => window.print()} disabled={!institutionId || loading}><Printer /> طباعة</Button>
              <Button onClick={openAdd} disabled={!institutionId}><Plus /> إضافة معفى</Button>
            </>
          }
        />

        <Card className="overflow-hidden">
          <div className="grid gap-3 border-b p-4 sm:grid-cols-[1fr_1fr_1.4fr]">
            <Select value={institutionId} onValueChange={(v) => { setInstitutionId(v); setSearch(""); }} disabled={loadingInstitutions}>
              <SelectTrigger aria-label="المؤسسة"><SelectValue placeholder="اختر المؤسسة…" /></SelectTrigger>
              <SelectContent>{institutions?.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={level} onValueChange={setLevel} disabled={!institutionId}>
              <SelectTrigger aria-label="المستوى"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>كل المستويات</SelectItem>
                {LEVELS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" aria-label="بحث عن تلميذ" placeholder="بحث عن تلميذ…" value={search} onChange={(e) => setSearch(e.target.value)} className="ps-9" disabled={!institutionId} />
            </div>
          </div>

          {!loading && institutionId && exempted.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-muted/40 px-4 py-2 text-sm">
              <ResultCount shown={shown.length} total={exempted.length} noun="معفى" />
              <span className="text-muted-foreground">كلي: <b className="text-foreground">{counts.total}</b></span>
              <span className="text-muted-foreground">جزئي: <b className="text-foreground">{counts.partial}</b></span>
            </div>
          )}

          {!institutionId ? (
            <EmptyState icon={HeartPulse} title="اختر المؤسسة" description="تظهر قائمة المعفيين لكل مؤسسة على حدة." />
          ) : loading ? (
            <TableSkeleton rows={5} columns={6} />
          ) : exempted.length === 0 ? (
            <EmptyState
              icon={HeartPulse}
              title="لا يوجد تلاميذ معفون"
              description={level === ALL ? "كل تلاميذ هذه المؤسسة يمارسون." : `كل تلاميذ ${level} يمارسون.`}
              action={<Button onClick={openAdd}><Plus /> إضافة معفى</Button>}
            />
          ) : shown.length === 0 ? (
            <NoResultsState onReset={() => setSearch("")} />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead className="sticky-col min-w-[160px]">اللقب والاسم</TableHead>
                    <TableHead>المستوى</TableHead>
                    <TableHead>الفوج</TableHead>
                    <TableHead>نوع الإعفاء</TableHead>
                    <TableHead className="min-w-[160px]">السبب</TableHead>
                    <TableHead>المدة</TableHead>
                    <TableHead>شهادة طبية</TableHead>
                    <TableHead className="w-24"><span className="sr-only">إجراءات</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((s, i) => (
                    <TableRow key={s.id}>
                      <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                      <TableCell className="sticky-col font-medium">
                        <button type="button" className="text-start hover:underline" onClick={() => openEdit(s)}>{fullName(s)}</button>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{s.level}</TableCell>
                      <TableCell className="whitespace-nowrap">{(s.departmentId && deptName.get(s.departmentId)) || <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell>
                        <Badge variant={s.exemptionType === "partial" ? "secondary" : "warning"}>{TYPE_LABEL[s.exemptionType ?? "total"]}</Badge>
                      </TableCell>
                      <TableCell className="whitespace-pre-wrap">{s.exemptionReason || <span className="text-muted-foreground">غير محدد</span>}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{period(s)}</TableCell>
                      <TableCell>
                        {s.hasMedicalCertificate
                          ? <Badge variant="success">مقدَّمة</Badge>
                          : <Badge variant="outline" className="text-muted-foreground">غير مقدَّمة</Badge>}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <IconButton label={`تعديل إعفاء ${fullName(s)}`} onClick={() => openEdit(s)}><Pencil /></IconButton>
                          <IconButton label={`إلغاء إعفاء ${fullName(s)}`} onClick={() => setToRevoke(s)}><UserCheck /></IconButton>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Card>
      </div>

      {/* ── نسخة الطباعة ── */}
      <section className="hidden bg-white text-black print:block" dir="rtl">
        <style>{`@media print { @page { size: A4 portrait; margin: 1.2cm; } }`}</style>
        <OfficialHeader
          title="قائمة التلاميذ المعفيين من ممارسة التربية البدنية والرياضية"
          wilaya={profile?.wilaya}
          schoolYear={profile?.schoolYear}
        >
          <span>المؤسسة: {institution?.name ?? "........"}</span>
          <span>المستوى: {level === ALL ? "كل المستويات" : level}</span>
          <span>الأستاذ(ة): {`${profile?.lastName ?? ""} ${profile?.firstName ?? ""}`.trim() || "........"}</span>
        </OfficialHeader>
        <table className="w-full border-collapse text-[10pt] [&_td]:border [&_td]:border-black [&_td]:px-1.5 [&_td]:py-1 [&_th]:border [&_th]:border-black [&_th]:bg-gray-100 [&_th]:px-1.5 [&_th]:py-1">
          <thead>
            <tr>
              <th className="w-8">الرقم</th>
              <th>اللقب والاسم</th>
              <th>المستوى</th>
              <th>الفوج</th>
              <th>نوع الإعفاء</th>
              <th>السبب</th>
              <th>المدة</th>
              <th>شهادة طبية</th>
            </tr>
          </thead>
          <tbody>
            {exempted.length === 0 && <PrintNoneRow colSpan={8} text="لا يوجد معفي" />}
            {exempted.map((s, i) => (
              <tr key={s.id} className="break-inside-avoid">
                <td className="text-center">{i + 1}</td>
                <td>{fullName(s)}</td>
                <td className="text-center">{s.level}</td>
                <td className="text-center">{(s.departmentId && deptName.get(s.departmentId)) || ""}</td>
                <td className="text-center">{TYPE_LABEL[s.exemptionType ?? "total"]}</td>
                <td>{s.exemptionReason}</td>
                <td className="text-center">{period(s)}</td>
                <td className="text-center">{s.hasMedicalCertificate ? "نعم" : "لا"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-10 flex justify-between px-6 text-sm">
          <span>توقيع الأستاذ(ة)</span>
          <span>توقيع المدير(ة)</span>
        </div>
      </section>

      {/* ── إضافة / تعديل ── */}
      <Dialog open={!!editing} onOpenChange={(o) => !saving && !o && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing?.isNew ? "إضافة تلميذ معفى" : "تعديل بيانات الإعفاء"}</DialogTitle>
            <DialogDescription>
              {editing?.student ? fullName(editing.student) : "اختر التلميذ ثم حدّد نوع الإعفاء وسببه."}
            </DialogDescription>
          </DialogHeader>

          {editing?.isNew && !editing.student ? (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input autoFocus type="search" aria-label="بحث عن تلميذ" placeholder="ابحث بالاسم…" value={pickSearch} onChange={(e) => setPickSearch(e.target.value)} className="ps-9" />
              </div>
              <div className="max-h-72 overflow-y-auto rounded-lg border">
                {candidates.length === 0 ? (
                  <p className="p-4 text-center text-sm text-muted-foreground">لا يوجد تلاميذ ممارسون مطابقون.</p>
                ) : (
                  candidates.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setEditing({ student: s, isNew: true })}
                      className="flex w-full items-center justify-between gap-3 border-b px-3 py-3 text-start text-sm last:border-b-0 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                    >
                      <span className="font-medium">{fullName(s)}</span>
                      <span className="text-xs text-muted-foreground">{s.level}{s.departmentId && deptName.get(s.departmentId) ? ` · ${deptName.get(s.departmentId)}` : ""}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="grid gap-4">
              <div className="grid gap-1.5">
                <Label>نوع الإعفاء</Label>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="نوع الإعفاء">
                  {(["total", "partial"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={draft.type === t}
                      onClick={() => setDraft((d) => ({ ...d, type: t }))}
                      className={cn(
                        "rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                        draft.type === t ? "border-primary bg-accent text-accent-foreground" : "hover:bg-muted"
                      )}
                    >
                      إعفاء {TYPE_LABEL[t]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ex-reason">السبب</Label>
                <Textarea id="ex-reason" rows={2} maxLength={300} placeholder="مثال: ربو، كسر في الذراع…" value={draft.reason} onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="ex-start">من (اختياري)</Label>
                  <Input id="ex-start" type="date" value={draft.start} onChange={(e) => setDraft((d) => ({ ...d, start: e.target.value }))} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ex-end">إلى (اختياري)</Label>
                  <Input id="ex-end" type="date" value={draft.end} min={draft.start || undefined} aria-invalid={!!dateError} onChange={(e) => setDraft((d) => ({ ...d, end: e.target.value }))} />
                </div>
              </div>
              {dateError ? <p className="-mt-2 text-sm text-destructive">{dateError}</p> : <p className="-mt-2 text-xs text-muted-foreground">اتركهما فارغين إن كان الإعفاء طول السنة.</p>}
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={draft.certificate} onCheckedChange={(v) => setDraft((d) => ({ ...d, certificate: v === true }))} />
                قدّم شهادة طبية
              </label>
            </div>
          )}

          <DialogFooter>
            {editing?.isNew && editing.student && (
              <Button variant="ghost" className="sm:me-auto" onClick={() => setEditing({ student: null, isNew: true })} disabled={saving}>تغيير التلميذ</Button>
            )}
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>إلغاء</Button>
            {editing?.student && <Button onClick={save} loading={saving} disabled={!!dateError}>حفظ</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toRevoke} onOpenChange={(o) => !revoking && !o && setToRevoke(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>إلغاء إعفاء {toRevoke && fullName(toRevoke)}؟</AlertDialogTitle>
            <AlertDialogDescription>سيعود التلميذ إلى قائمة الممارسين وتُحذف بيانات إعفائه.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revoking}>تراجع</AlertDialogCancel>
            <Button onClick={revoke} loading={revoking}>إلغاء الإعفاء</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
