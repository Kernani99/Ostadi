'use client';
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCollection, useFirestore, useUser } from "@/firebase";
import { addDocumentNonBlocking, deleteDocumentNonBlocking } from "@/firebase/non-blocking-updates";
import { useMemoFirebase } from "@/firebase/provider";
import type { Institution } from "@/lib/types";
import { collection, doc, getDocs, limit, query, where } from "firebase/firestore";
import { PlusCircle, Trash2, CreditCard, FileDown, Building, CalendarRange } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, TableSkeleton } from "@/components/states";
import { IconButton } from "@/components/ui/icon-button";
import { InstallAppCard } from "@/components/pwa";


function AddInstitutionForm({ open, onOpenChange }: { open: boolean, onOpenChange: (open: boolean) => void }) {
  const firestore = useFirestore();
  const { user } = useUser();
  const [name, setName] = useState('');
  const [municipality, setMunicipality] = useState('');
  const [type, setType] = useState('');
  const [saving, setSaving] = useState(false);
  const {toast} = useToast();

  const handleSubmit = async () => {
    if (!user) {
        toast({title: 'خطأ', description: 'يجب تسجيل الدخول لإضافة مؤسسة.', variant: 'destructive'});
        return;
    }
    if (!name.trim() || !municipality.trim() || !type) {
      toast({title: 'بيانات ناقصة', description: 'الرجاء إدخال اسم المؤسسة، البلدية، ونوع المؤسسة.', variant: 'destructive'});
      return;
    }
    setSaving(true);
    try {
      await addDocumentNonBlocking(collection(firestore, 'institutions'), {
        name: name.trim(),
        municipality: municipality.trim(),
        type,
        userId: user.uid,
      });
    } catch {
      return; // التنبيه يصدر من مستمع أخطاء الصلاحيات
    } finally {
      setSaving(false);
    }
    toast({title: 'تم الحفظ', description: `تمت إضافة مؤسسة ${name.trim()} بنجاح.`, variant: 'success'});
    setName('');
    setMunicipality('');
    setType('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>إضافة مؤسسة جديدة</DialogTitle>
          <DialogDescription>
            أدخل تفاصيل المؤسسة الجديدة.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="name">
              إسم المؤسسة
            </Label>
            <Input id="name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="municipality">
              البلدية
            </Label>
            <Input id="municipality" maxLength={200} value={municipality} onChange={(e) => setMunicipality(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="type">
              النوع
            </Label>
             <Select onValueChange={setType} value={type}>
                <SelectTrigger id="type">
                    <SelectValue placeholder="اختر نوع المؤسسة" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="ابتدائية">ابتدائية</SelectItem>
                    <SelectItem value="متوسطة">متوسطة</SelectItem>
                    <SelectItem value="ثانوية">ثانوية</SelectItem>
                </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={handleSubmit} loading={saving}>حفظ المؤسسة</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function SettingsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const institutionsQuery = useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null, [firestore, user]);
  const { data: institutions, isLoading } = useCollection<Institution>(institutionsQuery);
  const [isAddModalOpen, setAddModalOpen] = useState(false);
  const [institutionToDelete, setInstitutionToDelete] = useState<Institution | null>(null);

  const handleDelete = (inst: Institution) => {
    setInstitutionToDelete(inst);
  };
  
  const confirmDelete = async () => {
      if (!institutionToDelete || !user) return;
      const target = institutionToDelete;
      setInstitutionToDelete(null);
      try {
        // حذف مؤسسة ما زالت مرتبطة بتلاميذ أو أقسام يترك بيانات يتيمة لا تظهر في أي قائمة.
        const linked = (name: string) =>
          getDocs(query(collection(firestore, name), where('userId', '==', user.uid), where('institutionId', '==', target.id), limit(1)));
        const [students, departments] = await Promise.all([linked('students'), linked('departments')]);
        if (!students.empty || !departments.empty) {
          toast({
            title: 'لا يمكن حذف المؤسسة',
            description: 'ما زالت مرتبطة بتلاميذ أو أقسام. انقلهم أو احذفهم أولاً.',
            variant: 'destructive',
          });
          return;
        }
        await deleteDocumentNonBlocking(doc(firestore, 'institutions', target.id));
        toast({title: 'تم الحذف', description: `تم حذف مؤسسة ${target.name} بنجاح.`, variant: 'success'});
      } catch {
        toast({ title: 'تعذّر الحذف', description: 'حاول مرة أخرى.', variant: 'destructive' });
      }
  }

  const handleExport = async () => {
    if (!institutions || institutions.length === 0) {
      toast({ title: "لا توجد بيانات للتصدير", variant: "destructive"});
      return;
    }
    const dataToExport = institutions.map(({ id, userId, ...rest }) => rest);
    // مكتبة الجداول ثقيلة: تُحمَّل عند أول تصدير فقط.
    const XLSX = await import('xlsx');
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "المؤسسات");
    XLSX.writeFile(workbook, "قائمة_المؤسسات.xlsx");
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader title="الإعدادات" description="البطاقة الفنية والمؤسسات التي تدرّس بها." />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="space-y-0.5">
            <p className="font-semibold">البطاقة الفنية</p>
            <p className="text-sm text-muted-foreground">بياناتك المهنية التي تظهر في الوثائق المطبوعة.</p>
          </div>
          <Button asChild variant="outline">
            <Link href="/settings/technical-card"><CreditCard /> تعديل البطاقة الفنية</Link>
          </Button>
        </CardContent>
      </Card>

      <InstallAppCard />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="space-y-0.5">
            <p className="font-semibold">السنة الدراسية الجديدة</p>
            <p className="text-sm text-muted-foreground">ترقية التلاميذ إلى المستوى التالي، مع نسخة احتياطية لبيانات السنة المنتهية.</p>
          </div>
          <Button asChild variant="outline">
            <Link href="/settings/new-year"><CalendarRange /> الانتقال إلى سنة جديدة</Link>
          </Button>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b">
          <CardTitle>المؤسسات</CardTitle>
          <div className="flex items-center gap-2">
            <IconButton label="تصدير إلى Excel" variant="outline" size="icon" onClick={handleExport} disabled={!institutions?.length}><FileDown /></IconButton>
            <Button onClick={() => setAddModalOpen(true)}><PlusCircle /> إضافة مؤسسة</Button>
          </div>
        </CardHeader>
        <AddInstitutionForm open={isAddModalOpen} onOpenChange={setAddModalOpen} />
        {isLoading ? (
          <TableSkeleton rows={3} columns={4} />
        ) : !institutions || institutions.length === 0 ? (
          <EmptyState icon={Building} title="لا توجد مؤسسات بعد" description="أضف المدرسة التي تدرّس بها لتتمكن من تسجيل التلاميذ والأفواج." action={<Button onClick={() => setAddModalOpen(true)}><PlusCircle /> إضافة مؤسسة</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>اسم المؤسسة</TableHead>
                  <TableHead>البلدية</TableHead>
                  <TableHead>النوع</TableHead>
                  <TableHead className="w-14"><span className="sr-only">إجراءات</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {institutions.map((inst, index) => (
                  <TableRow key={inst.id}>
                    <TableCell className="text-muted-foreground">{index + 1}</TableCell>
                    <TableCell className="font-medium">{inst.name}</TableCell>
                    <TableCell>{inst.municipality}</TableCell>
                    <TableCell>{inst.type || <span className="text-muted-foreground">غير محدد</span>}</TableCell>
                    <TableCell className="text-center">
                      <IconButton label={`حذف ${inst.name}`} variant="ghost-destructive" onClick={() => handleDelete(inst)}><Trash2 /></IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <AlertDialog open={!!institutionToDelete} onOpenChange={(open) => !open && setInstitutionToDelete(null)}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>حذف المؤسسة؟</AlertDialogTitle>
                <AlertDialogDescription>
                    ستُحذف مؤسسة «{institutionToDelete?.name}» نهائياً. لا يمكن حذفها ما دامت مرتبطة بتلاميذ أو أفواج.
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel onClick={() => setInstitutionToDelete(null)}>إلغاء</AlertDialogCancel>
                <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">تأكيد الحذف</AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
