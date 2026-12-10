'use client';

import { useEffect, useMemo, useState } from "react";
import { collection, doc, query, where, writeBatch } from "firebase/firestore";
import { Edit, Printer, Save, X } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { OfficialHeader } from "@/components/official-header";
import { TableSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import { useToast } from "@/hooks/use-toast";
import { LEVELS } from "@/lib/levels";
import { DAYS, TIME_SLOTS, resolveEntry } from "@/lib/timetable";
import type { Institution, ProfessorProfile, TimetableEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

type Cell = { content: string; institutionId: string; level: string };
type Grid = Record<string, Record<string, Cell>>;
const NONE = "__none__";
const emptyCell: Cell = { content: "", institutionId: "", level: "" };

export default function TimetablePage() {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [grid, setGrid] = useState<Grid>({});
  const [open, setOpen] = useState<{ day: string; slot: string } | null>(null);
  const [draft, setDraft] = useState<Cell>(emptyCell);

  const { data: profile } = useDoc<ProfessorProfile>(
    useMemoFirebase(() => (user ? doc(firestore, "professor_profile", user.uid) : null), [firestore, user])
  );
  const { data: institutions } = useCollection<Institution>(
    useMemoFirebase(() => (user ? query(collection(firestore, "institutions"), where("userId", "==", user.uid)) : null), [firestore, user])
  );
  const { data: entries, isLoading } = useCollection<TimetableEntry>(
    useMemoFirebase(() => (user ? query(collection(firestore, "timetable_entries"), where("userId", "==", user.uid)) : null), [firestore, user])
  );
  const instName = useMemo(() => new Map(institutions?.map((i) => [i.id, i.name])), [institutions]);

  // لا نستبدل تعديلات المستخدم الجارية بلقطة جديدة من الخادم.
  useEffect(() => {
    if (!entries || isEditing) return;
    const next: Grid = {};
    for (const e of entries) {
      // الخانات القديمة (نص فقط): نستنتج المستوى والمؤسسة من النص لتظهر مقترحةً عند التعديل.
      const { level, institutionId } = resolveEntry(e, institutions);
      (next[e.day] ??= {})[e.timeSlot] = { content: e.content || "", institutionId: e.institutionId || institutionId || "", level: e.level || level || "" };
    }
    setGrid(next);
  }, [entries, institutions, isEditing]);

  const openCell = (day: string, slot: string) => {
    setDraft(grid[day]?.[slot] ?? emptyCell);
    setOpen({ day, slot });
  };
  const applyCell = () => {
    if (!open) return;
    setGrid((g) => ({ ...g, [open.day]: { ...g[open.day], [open.slot]: { ...draft, content: draft.content.slice(0, 500) } } }));
    setOpen(null);
  };
  const clearCell = () => {
    if (!open) return;
    setGrid((g) => ({ ...g, [open.day]: { ...g[open.day], [open.slot]: emptyCell } }));
    setOpen(null);
  };

  const cancelEdit = () => {
    setIsEditing(false); // يعيد التأثير أعلاه بناء الجدول من البيانات المحفوظة
  };

  const handleSave = async () => {
    if (!user) return;
    setIsSaving(true);
    const batch = writeBatch(firestore);
    for (const day of DAYS) {
      for (const slot of TIME_SLOTS) {
        const c = grid[day]?.[slot] ?? emptyCell;
        batch.set(doc(firestore, "timetable_entries", `${user.uid}_${day}_${slot}`), {
          userId: user.uid,
          day,
          timeSlot: slot,
          content: c.content,
          institutionId: c.institutionId || null,
          level: c.level || null,
        });
      }
    }
    try {
      await batch.commit();
      toast({ title: "تم الحفظ", description: "حُدّث جدول التوقيت. سيقترح الكراس اليومي حصص كل يوم منه.", variant: "success" });
      setIsEditing(false);
    } catch {
      toast({ title: "تعذّر الحفظ", description: "لم يُحفظ الجدول. أعد المحاولة.", variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  const cellText = (c?: Cell) => {
    if (!c) return null;
    const meta = [c.level, c.institutionId && instName.get(c.institutionId)].filter(Boolean).join(" · ");
    return { main: c.content || c.level || "", meta: c.content ? meta : (c.institutionId ? instName.get(c.institutionId) : "") || "" };
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <style>{`@media print { @page { size: A4 landscape; margin: 1cm; } }`}</style>
      <PageHeader
        className="print:hidden"
        title="جدول التوقيت"
        description="حدّد المستوى والمؤسسة لكل حصة، فيقترح الكراس اليومي حصص كل يوم تلقائياً."
        actions={
          isEditing ? (
            <>
              <Button variant="outline" onClick={cancelEdit} disabled={isSaving}><X /> إلغاء</Button>
              <Button onClick={handleSave} loading={isSaving}><Save /> حفظ الجدول</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => window.print()}><Printer /> طباعة</Button>
              <Button onClick={() => setIsEditing(true)}><Edit /> تعديل الجدول</Button>
            </>
          )
        }
      />

      {isEditing && (
        <p className="rounded-lg border border-primary/30 bg-accent/50 px-4 py-2.5 text-sm print:hidden">
          اضغط على أي خانة لتحديد المستوى والمؤسسة، ثم «حفظ الجدول».
        </p>
      )}

      <div className="rounded-xl border bg-white p-4 text-black shadow-card print:border-0 print:p-0 print:shadow-none sm:p-6">
        <OfficialHeader title="جدول التوقيت الأسبوعي" subtitle="مادة التربية البدنية والرياضية" wilaya={profile?.wilaya} schoolYear={profile?.schoolYear}>
          <span>الأستاذ(ة): {`${profile?.lastName ?? ""} ${profile?.firstName ?? ""}`.trim() || "........"}</span>
          <span>المؤسسة: {profile?.schoolName || "........"}</span>
        </OfficialHeader>

        {isLoading ? (
          <TableSkeleton rows={5} columns={8} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-center text-xs">
              <thead>
                <tr className="bg-gray-100">
                  <th className="w-20 border border-gray-400 p-2">اليوم / التوقيت</th>
                  {TIME_SLOTS.map((slot) => (
                    <th key={slot} className="border border-gray-400 p-1.5 font-bold tabular-nums">
                      {slot.split(" - ").map((p) => <span key={p} className="block">{p}</span>)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DAYS.map((day) => (
                  <tr key={day}>
                    <th className="border border-gray-400 bg-gray-50 p-2 font-bold">{day}</th>
                    {TIME_SLOTS.map((slot) => {
                      const t = cellText(grid[day]?.[slot]);
                      const inner = t?.main ? (
                        <>
                          <span className="block font-semibold leading-tight">{t.main}</span>
                          {t.meta && <span className="mt-0.5 block text-[10px] leading-tight text-gray-600">{t.meta}</span>}
                        </>
                      ) : null;
                      return (
                        <td key={slot} className="h-16 border border-gray-400 p-0 align-middle">
                          {isEditing ? (
                            <button
                              type="button"
                              onClick={() => openCell(day, slot)}
                              aria-label={`${day} ${slot}${t?.main ? `: ${t.main}` : " — فارغة"}`}
                              className={cn("flex h-16 w-full flex-col items-center justify-center p-1 transition-colors hover:bg-blue-50 focus-visible:bg-blue-100 focus-visible:outline-none", !inner && "text-gray-300")}
                            >
                              {inner ?? "+"}
                            </button>
                          ) : (
                            <div className="p-1">{inner}</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{open?.day} — <span className="tabular-nums" dir="ltr">{open?.slot}</span></DialogTitle>
            <DialogDescription>المستوى والمؤسسة يُستعملان لملء الكراس اليومي تلقائياً.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>المستوى</Label>
                <Select value={draft.level || NONE} onValueChange={(v) => setDraft((d) => ({ ...d, level: v === NONE ? "" : v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>— بدون —</SelectItem>
                    {LEVELS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>المؤسسة</Label>
                <Select value={draft.institutionId || NONE} onValueChange={(v) => setDraft((d) => ({ ...d, institutionId: v === NONE ? "" : v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>— بدون —</SelectItem>
                    {institutions?.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tt-note">نص الخانة (اختياري)</Label>
              <Textarea id="tt-note" rows={2} maxLength={500} placeholder="مثال: أولى أ — أو اتركه فارغاً ليظهر المستوى" value={draft.content} onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost-destructive" className="sm:me-auto" onClick={clearCell}>إفراغ الخانة</Button>
            <Button variant="outline" onClick={() => setOpen(null)}>إلغاء</Button>
            <Button onClick={applyCell}>تطبيق</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
