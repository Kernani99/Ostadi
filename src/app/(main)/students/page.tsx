
'use client';
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useCollection, useFirestore, useUser } from "@/firebase";
import { UserPlus, Search, Trash2, Pencil, FileUp, Users, PersonStanding, PlusCircle, Building2, ArrowRightLeft, X } from "lucide-react";
import { collection, doc, query, where } from "firebase/firestore";
import { commitInChunks } from "@/lib/firestore-batch";
import { ImportStudentsDialog } from "@/components/students/import-students-dialog";
import { useMemoFirebase } from "@/firebase/provider";
import { Input } from "@/components/ui/input";
import type { Student, Department, Institution } from "@/lib/types";
import { useMemo, useState, type FC, useEffect, useDeferredValue } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { deleteDocumentNonBlocking, setDocumentNonBlocking } from "@/firebase/non-blocking-updates";
import { useToast } from "@/hooks/use-toast";
import { StatCard } from "@/components/dashboard/stat-card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, NoResultsState, ResultCount, TableSkeleton } from "@/components/states";
import { IconButton } from "@/components/ui/icon-button";

const studentSchema = z.object({
  firstName: z.string().min(1, { message: "الإسم مطلوب" }),
  lastName: z.string().min(1, { message: "اللقب مطلوب" }),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['male', 'female'], { required_error: "الجنس مطلوب" }),
  level: z.string().min(1, { message: "المستوى مطلوب" }),
  institutionId: z.string().min(1, { message: "المؤسسة مطلوبة" }),
  status: z.enum(['active', 'exempt'], { required_error: "الحالة مطلوبة" }),
  departmentId: z.string().optional().nullable(),
});

type StudentFormValues = z.infer<typeof studentSchema>;

const bulkStudentSchema = z.object({
  institutionId: z.string().min(1, { message: "المؤسسة مطلوبة" }),
  level: z.string().min(1, { message: "المستوى مطلوب" }),
  departmentId: z.string().optional().nullable(),
  status: z.enum(['active', 'exempt'], { required_error: "الحالة مطلوبة" }),
  students: z.array(z.object({
    fullName: z.string().min(3, { message: "الاسم الكامل يجب أن يكون 3 أحرف على الأقل" }),
    gender: z.enum(['male', 'female'], { required_error: "الجنس مطلوب" }),
  })).min(1, "يجب إضافة تلميذ واحد على الأقل."),
});
type BulkStudentFormValues = z.infer<typeof bulkStudentSchema>;


const AddStudentForm: FC<{ open: boolean; onOpenChange: (open: boolean) => void }> = ({ open, onOpenChange }) => {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const institutionsQuery = useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null, [firestore, user]);
    const { data: institutions } = useCollection<Institution>(institutionsQuery);
    const departmentsQuery = useMemoFirebase(() => user ? query(collection(firestore, 'departments'), where('userId', '==', user.uid)) : null, [firestore, user]);
    const { data: departments } = useCollection<Department>(departmentsQuery);

    const bulkForm = useForm<BulkStudentFormValues>({
        resolver: zodResolver(bulkStudentSchema),
        defaultValues: {
            institutionId: '', level: '', departmentId: null, status: 'active',
            students: [{ fullName: '', gender: 'male' }]
        }
    });

    const { fields, append, remove } = useFieldArray({
        control: bulkForm.control,
        name: "students"
    });

    const selectedInst = bulkForm.watch('institutionId');
    const selectedLevel = bulkForm.watch('level');

    const availableDepartments = useMemo(() => {
        if (!departments || !selectedInst || !selectedLevel) return [];
        return departments.filter(d => d.institutionId === selectedInst && d.level === selectedLevel);
    }, [departments, selectedInst, selectedLevel]);

    useEffect(() => {
        if (open) {
            bulkForm.reset({
                institutionId: '', level: '', departmentId: null, status: 'active',
                students: [{ fullName: '', gender: 'male' }]
            });
        }
    }, [open, bulkForm]);

    const onBulkSubmit = async (data: BulkStudentFormValues) => {
        if (!user) return;
        const rows: Omit<Student, 'id' | 'studentId'>[] = [];
        let skipped = 0;
        let added = 0;
        data.students.forEach(s => {
            const parts = s.fullName.trim().split(/\s+/);
            const lastName = parts[0] || '';
            const firstName = parts.slice(1).join(' ') || '';
            if (firstName && lastName) {
                rows.push({
                    lastName, firstName, gender: s.gender, dateOfBirth: '',
                    institutionId: data.institutionId, level: data.level, status: data.status,
                    departmentId: data.departmentId === '___none___' ? null : data.departmentId,
                    userId: user.uid,
                });
                added++;
            } else {
                skipped++;
            }
        });
        if (added === 0) {
            toast({ title: "لا يوجد تلاميذ صالحون", description: "تأكد من كتابة اللقب والاسم معاً (مثال: بن علي محمد).", variant: "destructive" });
            return;
        }
        try {
            await commitInChunks(firestore, rows, (batch, row) => batch.set(doc(collection(firestore, 'students')), row));
            const desc = skipped > 0
                ? `تمت إضافة ${added} تلاميذ. تم تجاهل ${skipped} إدخال(ات) لنقص البيانات.`
                : `تمت إضافة ${added} تلاميذ بنجاح.`;
            toast({ title: "تم الحفظ", description: desc, variant: 'success' });
            onOpenChange(false);
        } catch (error) {
            toast({ title: "خطأ", description: "فشل في حفظ بيانات التلاميذ. حاول مرة أخرى.", variant: "destructive" });
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
             <DialogContent className="sm:max-w-4xl">
                <DialogHeader><DialogTitle>إضافة تلاميذ جدد</DialogTitle></DialogHeader>
                <Form {...bulkForm}>
                    <form onSubmit={bulkForm.handleSubmit(onBulkSubmit)} className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 border rounded-lg bg-muted/30">
                           <FormField control={bulkForm.control} name="institutionId" render={({ field }) => (<FormItem><FormLabel>المؤسسة</FormLabel><Select onValueChange={(val) => { field.onChange(val); bulkForm.setValue('departmentId', null); }} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="المؤسسة" /></SelectTrigger></FormControl><SelectContent>{institutions?.map(inst => <SelectItem key={inst.id} value={inst.id}>{inst.name}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>)} />
                           <FormField control={bulkForm.control} name="level" render={({ field }) => (
                               <FormItem><FormLabel className="flex items-center gap-2">المستوى {availableDepartments.length > 1 && <Badge variant="warning" className="text-[10px] px-1 h-4">{availableDepartments.length} أقسام</Badge>}</FormLabel>
                                   <Select onValueChange={(val) => { field.onChange(val); bulkForm.setValue('departmentId', null); }} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="المستوى" /></SelectTrigger></FormControl><SelectContent><SelectItem value="أولى ابتدائي">أولى ابتدائي</SelectItem><SelectItem value="ثانية ابتدائي">ثانية ابتدائي</SelectItem><SelectItem value="ثالثة ابتدائي">ثالثة ابتدائي</SelectItem><SelectItem value="رابعة ابتدائي">رابعة ابتدائي</SelectItem><SelectItem value="خامسة ابتدائي">خامسة ابتدائي</SelectItem></SelectContent></Select><FormMessage /></FormItem>
                           )} />
                           <FormField control={bulkForm.control} name="departmentId" render={({ field }) => (
                               <FormItem><FormLabel>القسم (اختياري)</FormLabel><Select onValueChange={field.onChange} value={field.value || '___none___'} disabled={!selectedLevel || !selectedInst}><FormControl><SelectTrigger><SelectValue placeholder="اختر القسم" /></SelectTrigger></FormControl><SelectContent><SelectItem value="___none___">بلا قسم (عام)</SelectItem>{availableDepartments.map(dept => <SelectItem key={dept.id} value={dept.id}>{dept.name}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>
                           )} />
                           <FormField control={bulkForm.control} name="status" render={({ field }) => (<FormItem><FormLabel>الحالة</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="الحالة" /></SelectTrigger></FormControl><SelectContent><SelectItem value="active">يمارس</SelectItem><SelectItem value="exempt">معفي</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                        </div>
                        <ScrollArea className="h-60 w-full rounded-md border p-4">
                            <div className="space-y-4">
                               {fields.map((field, index) => (
                                   <div key={field.id} className="grid grid-cols-[1fr_7rem_auto] gap-3 items-start border-b pb-4 last:border-0 animate-fade-up sm:grid-cols-[1fr_1fr_auto] sm:gap-4">
                                       <FormField control={bulkForm.control} name={`students.${index}.fullName`} render={({ field }) => (<FormItem><FormLabel>الاسم الكامل</FormLabel><FormControl><Input placeholder="اللقب ثم الإسم" {...field} /></FormControl><FormMessage /></FormItem>)} />
                                       <FormField control={bulkForm.control} name={`students.${index}.gender`} render={({ field }) => (<FormItem><FormLabel>الجنس</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="male">ذكر</SelectItem><SelectItem value="female">أنثى</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                                       <IconButton type="button" label="إزالة هذا السطر" size="icon" variant="ghost-destructive" className="mt-8" disabled={fields.length === 1} onClick={() => remove(index)}><Trash2 /></IconButton>
                                   </div>
                               ))}
                            </div>
                        </ScrollArea>
                        <Button type="button" variant="outline" onClick={() => append({ fullName: '', gender: 'male' })}><PlusCircle /> إضافة تلميذ آخر</Button>
                        <DialogFooter><Button type="submit" loading={bulkForm.formState.isSubmitting}>حفظ التلاميذ</Button></DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
};

const EditStudentForm: FC<{ open: boolean; onOpenChange: (open: boolean) => void; student: Student }> = ({ open, onOpenChange, student }) => {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const institutionsQuery = useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null, [firestore, user]);
    const { data: institutions } = useCollection<Institution>(institutionsQuery);
    const departmentsQuery = useMemoFirebase(() => user ? query(collection(firestore, 'departments'), where('userId', '==', user.uid)) : null, [firestore, user]);
    const { data: departments } = useCollection<Department>(departmentsQuery);

    const form = useForm<StudentFormValues>({
        resolver: zodResolver(studentSchema),
        defaultValues: { ...student, dateOfBirth: student.dateOfBirth || '', departmentId: student.departmentId || null }
    });

    useEffect(() => {
        if (open) {
            form.reset({ ...student, dateOfBirth: student.dateOfBirth || '', departmentId: student.departmentId || null });
        }
    }, [student, open, form]);

    const onSubmit = (data: StudentFormValues) => {
        if (!user) return;
        const finalData = { ...data, departmentId: data.departmentId === '___none___' ? null : data.departmentId, userId: user.uid };
        const studentDocRef = doc(firestore, 'students', student.id);
        setDocumentNonBlocking(studentDocRef, finalData, { merge: true });
        toast({ title: "تم التحديث", description: `تم تحديث بيانات التلميذ.`, variant: 'success' });
        onOpenChange(false);
    };

    const singleAvailableDepts = departments?.filter(d => d.institutionId === form.watch('institutionId') && d.level === form.watch('level')) || [];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader><DialogTitle>تعديل بيانات التلميذ</DialogTitle></DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                        <FormField control={form.control} name="lastName" render={({ field }) => (<FormItem><FormLabel>اللقب</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                        <FormField control={form.control} name="firstName" render={({ field }) => (<FormItem><FormLabel>الإسم</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                        <FormField control={form.control} name="dateOfBirth" render={({ field }) => (<FormItem><FormLabel>تاريخ الميلاد</FormLabel><FormControl><Input {...field} type="date" /></FormControl><FormMessage /></FormItem>)} />
                        <FormField control={form.control} name="gender" render={({ field }) => (<FormItem><FormLabel>الجنس</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="الجنس" /></SelectTrigger></FormControl><SelectContent><SelectItem value="male">ذكر</SelectItem><SelectItem value="female">أنثى</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                        <FormField control={form.control} name="level" render={({ field }) => (<FormItem><FormLabel>المستوى</FormLabel><Select onValueChange={(val) => { field.onChange(val); form.setValue('departmentId', null); }} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="المستوى" /></SelectTrigger></FormControl><SelectContent><SelectItem value="أولى ابتدائي">أولى ابتدائي</SelectItem><SelectItem value="ثانية ابتدائي">ثانية ابتدائي</SelectItem><SelectItem value="ثالثة ابتدائي">ثالثة ابتدائي</SelectItem><SelectItem value="رابعة ابتدائي">رابعة ابتدائي</SelectItem><SelectItem value="خامسة ابتدائي">خامسة ابتدائي</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                        <FormField control={form.control} name="institutionId" render={({ field }) => (<FormItem><FormLabel>المؤسسة</FormLabel><Select onValueChange={(val) => { field.onChange(val); form.setValue('departmentId', null); }} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="المؤسسة" /></SelectTrigger></FormControl><SelectContent>{institutions?.map(inst => <SelectItem key={inst.id} value={inst.id}>{inst.name}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>)} />
                        <FormField control={form.control} name="status" render={({ field }) => (<FormItem><FormLabel>الحالة</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="الحالة" /></SelectTrigger></FormControl><SelectContent><SelectItem value="active">يمارس</SelectItem><SelectItem value="exempt">معفي</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                        <FormField control={form.control} name="departmentId" render={({ field }) => (
                            <FormItem><FormLabel>القسم (اختياري)</FormLabel><Select onValueChange={field.onChange} value={field.value || '___none___'}><FormControl><SelectTrigger><SelectValue placeholder="اختر القسم" /></SelectTrigger></FormControl><SelectContent><SelectItem value="___none___">بلا قسم</SelectItem>{singleAvailableDepts.map(dept => <SelectItem key={dept.id} value={dept.id}>{dept.name}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>
                        )} />
                        <DialogFooter className="col-span-1 md:col-span-2"><Button type="submit">حفظ التعديلات</Button></DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
};

function TransferStudentsTab({ students, institutions, departments }: { students: Student[] | null, institutions: Institution[] | null, departments: Department[] | null }) {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const [srcInst, setSrcInst] = useState<string>('');
    const [srcLevel, setSrcLevel] = useState<string>('');
    const [srcDept, setSrcDept] = useState<string>('');
    const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
    const [destInst, setDestInst] = useState<string>('');
    const [destLevel, setDestLevel] = useState<string>('');
    const [destDept, setDestDept] = useState<string>('');
    const [isTransferring, setIsTransferring] = useState(false);

    const sourceStudents = useMemo(() => {
        if (!students) return [];
        return students.filter(s => (srcInst === '' || s.institutionId === srcInst) && (srcLevel === '' || s.level === srcLevel) && (srcDept === '' || (srcDept === 'all_depts' ? true : (srcDept === 'none' ? !s.departmentId : s.departmentId === srcDept)))).sort((a,b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
    }, [students, srcInst, srcLevel, srcDept]);

    const handleTransfer = async () => {
        if (!user || selectedStudentIds.size === 0 || !destInst || !destLevel) return;
        setIsTransferring(true);
        try {
            const target = { institutionId: destInst, level: destLevel, departmentId: destDept === 'none' || destDept === '' ? null : destDept };
            await commitInChunks(firestore, Array.from(selectedStudentIds), (batch, id) => batch.update(doc(firestore, 'students', id), target));
            toast({ title: "تم التحويل", description: `تم نقل ${selectedStudentIds.size} تلميذ بنجاح.`, variant: 'success' });
            setSelectedStudentIds(new Set());
        } catch {
            toast({ title: "خطأ", description: "فشلت عملية التحويل. حاول مرة أخرى.", variant: "destructive" });
        } finally {
            setIsTransferring(false);
        }
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card >
                <CardHeader className="border-b"><CardTitle className="flex items-center gap-2">المصدر (الحالي)</CardTitle></CardHeader>
                <CardContent className="p-4 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                        <Select value={srcInst} onValueChange={(val) => { setSrcInst(val); setSrcDept(''); setSelectedStudentIds(new Set()); }}><SelectTrigger><SelectValue placeholder="المؤسسة" /></SelectTrigger><SelectContent>{institutions?.map(inst => <SelectItem key={inst.id} value={inst.id}>{inst.name}</SelectItem>)}</SelectContent></Select>
                        <Select value={srcLevel} onValueChange={(val) => { setSrcLevel(val); setSrcDept(''); setSelectedStudentIds(new Set()); }}><SelectTrigger><SelectValue placeholder="المستوى" /></SelectTrigger><SelectContent><SelectItem value="أولى ابتدائي">أولى ابتدائي</SelectItem><SelectItem value="ثانية ابتدائي">ثانية ابتدائي</SelectItem><SelectItem value="ثالثة ابتدائي">ثالثة ابتدائي</SelectItem><SelectItem value="رابعة ابتدائي">رابعة ابتدائي</SelectItem><SelectItem value="خامسة ابتدائي">خامسة ابتدائي</SelectItem></SelectContent></Select>
                        <Select value={srcDept} onValueChange={(val) => { setSrcDept(val); setSelectedStudentIds(new Set()); }}><SelectTrigger><SelectValue placeholder="القسم" /></SelectTrigger><SelectContent><SelectItem value="all_depts">الكل</SelectItem><SelectItem value="none">بدون قسم</SelectItem>{departments?.filter(d => d.institutionId === srcInst && d.level === srcLevel).map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>
                    </div>
                    <div className="border rounded-md overflow-hidden">
                        <div className="bg-muted/50 p-2 border-b flex justify-between items-center"><div className="flex items-center gap-2"><Checkbox checked={sourceStudents.length > 0 && selectedStudentIds.size === sourceStudents.length} onCheckedChange={() => setSelectedStudentIds(selectedStudentIds.size === sourceStudents.length ? new Set() : new Set(sourceStudents.map(s => s.id)))} /><span className="text-sm font-medium">تحديد الكل</span></div><Badge variant="outline">{selectedStudentIds.size}</Badge></div>
                        <ScrollArea className="h-[400px]">{sourceStudents.length > 0 ? <div className="divide-y">{sourceStudents.map(s => <div key={s.id} className="flex items-center gap-3 p-3 hover:bg-muted/30"><Checkbox checked={selectedStudentIds.has(s.id)} onCheckedChange={() => { const n = new Set(selectedStudentIds); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); setSelectedStudentIds(n); }} /><div className="flex flex-col"><span className="font-medium text-sm">{s.lastName} {s.firstName}</span></div></div>)}</div> : <div className="p-8 text-center text-muted-foreground text-sm">لا يوجد تلاميذ.</div>}</ScrollArea>
                    </div>
                </CardContent>
            </Card>
            <Card >
                <CardHeader className="border-b"><CardTitle>الوجهة (الجديدة)</CardTitle></CardHeader>
                <CardContent className="p-6 space-y-6">
                    <Select value={destInst} onValueChange={(val) => { setDestInst(val); setDestDept(''); }}><SelectTrigger className="h-12"><SelectValue placeholder="اختر المؤسسة" /></SelectTrigger><SelectContent>{institutions?.map(inst => <SelectItem key={inst.id} value={inst.id}>{inst.name}</SelectItem>)}</SelectContent></Select>
                    <Select value={destLevel} onValueChange={(val) => { setDestLevel(val); setDestDept(''); }}><SelectTrigger className="h-12"><SelectValue placeholder="اختر المستوى" /></SelectTrigger><SelectContent><SelectItem value="أولى ابتدائي">أولى ابتدائي</SelectItem><SelectItem value="ثانية ابتدائي">ثانية ابتدائي</SelectItem><SelectItem value="ثالثة ابتدائي">ثالثة ابتدائي</SelectItem><SelectItem value="رابعة ابتدائي">رابعة ابتدائي</SelectItem><SelectItem value="خامسة ابتدائي">خامسة ابتدائي</SelectItem></SelectContent></Select>
                    <Select value={destDept} onValueChange={setDestDept} disabled={!destLevel || !destInst}><SelectTrigger className="h-12"><SelectValue placeholder="اختر القسم" /></SelectTrigger><SelectContent><SelectItem value="none">بدون قسم (عام)</SelectItem>{departments?.filter(d => d.institutionId === destInst && d.level === destLevel).map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>
                    <Button size="lg" className="w-full" disabled={selectedStudentIds.size === 0 || !destInst || !destLevel} loading={isTransferring} onClick={handleTransfer}>تنفيذ عملية التحويل</Button>
                </CardContent>
            </Card>
        </div>
    );
}

export default function StudentsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { data: students, isLoading: loadingStudents } = useCollection<Student>(useMemoFirebase(() => user ? query(collection(firestore, 'students'), where('userId', '==', user.uid)) : null, [firestore, user]));
  const { data: institutions } = useCollection<Institution>(useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null, [firestore, user]));
  const { data: departments } = useCollection<Department>(useMemoFirebase(() => user ? query(collection(firestore, 'departments'), where('userId', '==', user.uid)) : null, [firestore, user]));

  const [searchTerm, setSearchTerm] = useState('');
  // الكتابة تبقى فورية والتصفية تتبعها: لا تتأخر الحروف مع قائمة طويلة.
  const deferredSearch = useDeferredValue(searchTerm);
  const [levelFilter, setLevelFilter] = useState('all');
  const [instFilter, setInstFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');

  const [isAddOpen, setAddOpen] = useState(false);
  const [isImportOpen, setImportOpen] = useState(false);
  const [isEditOpen, setEditOpen] = useState(false);
  const [studentToEdit, setStudentToEdit] = useState<Student | null>(null);
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);
  const [selectedStudents, setSelectedStudents] = useState<Set<string>>(new Set());
  const [isDeleteSelectedOpen, setDeleteSelectedOpen] = useState(false);

  const filteredStudents = useMemo(() => {
    if (!students) return [];
    return students.filter(s => 
      (`${s.lastName} ${s.firstName} ${s.lastName}`.toLowerCase().includes(deferredSearch.trim().toLowerCase())) &&
      (levelFilter === 'all' || s.level === levelFilter) &&
      (instFilter === 'all' || s.institutionId === instFilter) &&
      (deptFilter === 'all' || (deptFilter === 'none' ? !s.departmentId : s.departmentId === deptFilter))
    ).sort((a,b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
  }, [students, deferredSearch, levelFilter, instFilter, deptFilter]);

  const hasFilters = searchTerm.trim() !== '' || levelFilter !== 'all' || instFilter !== 'all' || deptFilter !== 'all';
  const resetFilters = () => { setSearchTerm(''); setLevelFilter('all'); setInstFilter('all'); setDeptFilter('all'); };
  const deptName = useMemo(() => new Map((departments ?? []).map(d => [d.id, d.name])), [departments]);
  const [isDeletingMany, setDeletingMany] = useState(false);

  const confirmDelete = async () => {
      if (studentToDelete) {
          try {
              await deleteDocumentNonBlocking(doc(firestore, 'students', studentToDelete.id));
              toast({ title: "تم الحذف", variant: 'success' });
          } catch {
              // التنبيه بالخطأ يصدر من مستمع أخطاء الصلاحيات
          }
          setStudentToDelete(null);
      }
  };

  const confirmDeleteSelected = async () => {
      if (selectedStudents.size === 0) return;
      setDeletingMany(true);
      try {
          await commitInChunks(firestore, Array.from(selectedStudents), (batch, id) => batch.delete(doc(firestore, 'students', id)));
          toast({ title: "تم الحذف", description: `تم حذف ${selectedStudents.size} تلاميذ بنجاح.`, variant: 'success' });
          setSelectedStudents(new Set());
          setDeleteSelectedOpen(false);
      } catch (error) {
          toast({ title: "خطأ", description: "فشلت عملية الحذف. حاول مرة أخرى.", variant: "destructive" });
      } finally {
          setDeletingMany(false);
      }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader title="التلاميذ" description="تسجيل التلاميذ وتعديل بياناتهم وتحويلهم بين الأقسام والمؤسسات." actions={<Button variant="outline" asChild><Link href="/students/converter"><ArrowRightLeft /> محوّل قوائم الرقمنة</Link></Button>} />
       <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard title="إجمالي التلاميذ" value={students?.length || 0} icon={Users} />
            <StatCard title="الذكور" value={students?.filter(s => s.gender === 'male').length || 0} icon={PersonStanding} tone="info" />
            <StatCard title="الإناث" value={students?.filter(s => s.gender === 'female').length || 0} icon={PersonStanding} tone="rose" />
            <StatCard title="المؤسسات" value={institutions?.length || 0} icon={Building2} tone="warning" />
        </div>
        <Tabs defaultValue="list" className="w-full">
            <TabsList className="grid w-full grid-cols-2 sm:max-w-md"><TabsTrigger value="list" className="gap-2"><Users className="h-4 w-4" /> قائمة التلاميذ</TabsTrigger><TabsTrigger value="transfer" className="gap-2"><ArrowRightLeft className="h-4 w-4" /> تحويل التلاميذ</TabsTrigger></TabsList>
            <TabsContent value="list" className="space-y-4">
                {/* شريط الأدوات: الإجراء الرئيسي أولاً، ثم البحث والفلاتر */}
                <Card><CardContent className="space-y-3 p-3 sm:p-4">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="relative flex-1 sm:max-w-sm">
                                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                                <Input type="search" placeholder="ابحث بالاسم أو اللقب…" aria-label="بحث عن تلميذ" className="ps-9" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                            </div>
                            <div className="flex gap-2 sm:ms-auto">
                                <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setImportOpen(true)}><FileUp /> استيراد Excel</Button>
                                <Button className="flex-1 sm:flex-none" onClick={() => setAddOpen(true)}><UserPlus /> تسجيل تلاميذ</Button>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <Select value={instFilter} onValueChange={(v) => { setInstFilter(v); setDeptFilter('all'); }}><SelectTrigger aria-label="المؤسسة"><SelectValue placeholder="المؤسسة" /></SelectTrigger><SelectContent><SelectItem value="all">كل المؤسسات</SelectItem>{institutions?.map(i => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent></Select>
                            <Select value={levelFilter} onValueChange={(v) => { setLevelFilter(v); setDeptFilter('all'); }}><SelectTrigger aria-label="المستوى"><SelectValue placeholder="المستوى" /></SelectTrigger><SelectContent><SelectItem value="all">كل المستويات</SelectItem><SelectItem value="أولى ابتدائي">أولى ابتدائي</SelectItem><SelectItem value="ثانية ابتدائي">ثانية ابتدائي</SelectItem><SelectItem value="ثالثة ابتدائي">ثالثة ابتدائي</SelectItem><SelectItem value="رابعة ابتدائي">رابعة ابتدائي</SelectItem><SelectItem value="خامسة ابتدائي">خامسة ابتدائي</SelectItem></SelectContent></Select>
                            <Select value={deptFilter} onValueChange={setDeptFilter} disabled={instFilter === 'all' || levelFilter === 'all'}><SelectTrigger aria-label="الفوج" title={instFilter === 'all' || levelFilter === 'all' ? 'اختر المؤسسة والمستوى أولاً' : undefined}><SelectValue placeholder="الفوج" /></SelectTrigger><SelectContent><SelectItem value="all">كل الأفواج</SelectItem><SelectItem value="none">بدون فوج</SelectItem>{departments?.filter(d => d.institutionId === instFilter && d.level === levelFilter).map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>
                        </div>
                        <div className="flex min-h-8 items-center justify-between gap-2">
                            <ResultCount shown={filteredStudents.length} total={students?.length ?? 0} />
                            {hasFilters && <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={resetFilters}><X /> مسح الفلاتر</Button>}
                        </div>
                    </CardContent></Card>

                {/* شريط الإجراءات الجماعية: يظهر فقط عند التحديد */}
                {selectedStudents.size > 0 && (
                    <div role="region" aria-label="إجراءات على المحددين" className="sticky top-[calc(var(--header-h)+0.5rem)] z-20 flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-accent px-4 py-2.5 shadow-raised animate-scale-in lg:top-20">
                        <p className="text-sm font-semibold text-accent-foreground tabular">تم تحديد {selectedStudents.size}</p>
                        <div className="flex gap-2">
                            <Button variant="ghost" size="sm" onClick={() => setSelectedStudents(new Set())}>إلغاء التحديد</Button>
                            <Button variant="destructive" size="sm" onClick={() => setDeleteSelectedOpen(true)}><Trash2 /> حذف</Button>
                        </div>
                    </div>
                )}

                <div className="overflow-hidden rounded-xl border bg-card shadow-card">
                    {loadingStudents ? (
                        <TableSkeleton rows={8} columns={5} />
                    ) : (students?.length ?? 0) === 0 ? (
                        <EmptyState
                            icon={Users}
                            title="لا يوجد تلاميذ بعد"
                            description="سجّل تلاميذك يدوياً، أو استورد قائمة القسم من ملف Excel دفعة واحدة."
                            action={<><Button onClick={() => setAddOpen(true)}><UserPlus /> تسجيل تلاميذ</Button><Button variant="outline" onClick={() => setImportOpen(true)}><FileUp /> استيراد Excel</Button></>}
                        />
                    ) : filteredStudents.length === 0 ? (
                        <NoResultsState onReset={resetFilters} />
                    ) : (
                    <div className="scroll-thin max-h-[min(70dvh,640px)] overflow-auto">
                        <table className="w-full text-sm">
                            <TableHeader className="sticky top-0 z-[2]">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="sticky-col w-12 text-center">
                                        <Checkbox aria-label="تحديد الكل" checked={filteredStudents.length > 0 && selectedStudents.size === filteredStudents.length ? true : selectedStudents.size > 0 ? 'indeterminate' : false} onCheckedChange={() => setSelectedStudents(selectedStudents.size === filteredStudents.length ? new Set() : new Set(filteredStudents.map(s => s.id)))} />
                                    </TableHead>
                                    <TableHead className="sticky-col start-12 min-w-[11rem] border-e">اللقب والاسم</TableHead>
                                    <TableHead className="w-10 text-center">#</TableHead>
                                    <TableHead>المستوى</TableHead>
                                    <TableHead>الفوج</TableHead>
                                    <TableHead>الحالة</TableHead>
                                    <TableHead className="w-[96px] text-center"><span className="sr-only">الإجراءات</span></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredStudents.map((s, idx) => {
                                    const selected = selectedStudents.has(s.id);
                                    const toggle = () => { const n = new Set(selectedStudents); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); setSelectedStudents(n); };
                                    return (
                                    <TableRow key={s.id} data-state={selected ? "selected" : undefined} className="group">
                                        <TableCell className="sticky-col w-12 text-center">
                                            <Checkbox aria-label={`تحديد ${s.lastName} ${s.firstName}`} checked={selected} onCheckedChange={toggle} />
                                        </TableCell>
                                        <TableCell className="sticky-col start-12 border-e font-semibold">
                                            <button type="button" className="text-start hover:text-primary hover:underline underline-offset-4" onClick={() => { setStudentToEdit(s); setEditOpen(true); }}>
                                                {s.lastName} {s.firstName}
                                            </button>
                                        </TableCell>
                                        <TableCell className="text-center text-muted-foreground">{idx + 1}</TableCell>
                                        <TableCell className="whitespace-nowrap text-muted-foreground">{s.level}</TableCell>
                                        <TableCell className="whitespace-nowrap">{(s.departmentId && deptName.get(s.departmentId)) || <span className="text-xs text-warning">دون فوج</span>}</TableCell>
                                        <TableCell><Badge variant={s.status === 'active' ? 'success' : 'warning'}>{s.status === 'active' ? 'يمارس' : 'معفي'}</Badge></TableCell>
                                        <TableCell className="text-center">
                                            <div className="flex justify-center gap-0.5 transition-opacity duration-base lg:opacity-40 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                                                <IconButton label="تعديل" className="text-muted-foreground" onClick={() => { setStudentToEdit(s); setEditOpen(true); }}><Pencil /></IconButton>
                                                <IconButton label="حذف" variant="ghost-destructive" onClick={() => setStudentToDelete(s)}><Trash2 /></IconButton>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                    );
                                })}
                            </TableBody>
                        </table>
                    </div>
                    )}
                </div>
            </TabsContent>
            <TabsContent value="transfer"><TransferStudentsTab students={students} institutions={institutions} departments={departments} /></TabsContent>
        </Tabs>
        <AddStudentForm open={isAddOpen} onOpenChange={setAddOpen} />
        <ImportStudentsDialog open={isImportOpen} onOpenChange={setImportOpen} institutions={institutions} existingStudents={students} />
        {studentToEdit && <EditStudentForm open={isEditOpen} onOpenChange={setEditOpen} student={studentToEdit} />}
        <AlertDialog open={!!studentToDelete} onOpenChange={() => setStudentToDelete(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>حذف التلميذ؟</AlertDialogTitle><AlertDialogDescription>سيُحذف <strong className="text-foreground">{studentToDelete?.lastName} {studentToDelete?.firstName}</strong> مع بياناته نهائياً. لا يمكن التراجع عن هذا الإجراء.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>إلغاء</AlertDialogCancel><AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">حذف نهائياً</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
        <AlertDialog open={isDeleteSelectedOpen} onOpenChange={setDeleteSelectedOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>حذف {selectedStudents.size} تلميذ؟</AlertDialogTitle><AlertDialogDescription>هل أنت متأكد من حذف {selectedStudents.size} تلاميذ نهائياً؟ لا يمكن التراجع عن هذا الإجراء.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>إلغاء</AlertDialogCancel><Button variant="destructive" loading={isDeletingMany} onClick={confirmDeleteSelected}>حذف نهائياً</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}
