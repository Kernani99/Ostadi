
'use client';

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useCollection, useFirestore, useUser } from "@/firebase";
import { collection, doc, query, where, writeBatch } from "firebase/firestore";
import { useMemoFirebase } from "@/firebase/provider";
import type { Student, Department, Institution } from "@/lib/types";
import { zodResolver } from "@hookform/resolvers/zod";
import { Users, Trash2, Pencil, Printer, Building, FileDown, Plus, UserX } from "lucide-react";
import { useMemo, useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { EmptyState, StatsSkeleton } from "@/components/states";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";

// Schema for adding a new department
const departmentSchema = z.object({
  name: z.string().min(1, "اسم القسم مطلوب"),
  institutionId: z.string().min(1, "المؤسسة مطلوبة"),
  level: z.string().min(1, "المستوى مطلوب"),
  studentIds: z.array(z.string()).optional(),
});
type DepartmentFormValues = z.infer<typeof departmentSchema>;

// Component to add a new department
function AddDepartmentForm({ open, onOpenChange }: { open: boolean, onOpenChange: (open: boolean) => void }) {
    const firestore = useFirestore();
    const { user } = useUser();
    const { data: institutions } = useCollection<Institution>(useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)): null, [firestore, user]));
    const { toast } = useToast();
    const [selectedLevel, setSelectedLevel] = useState('');
    const [selectedInstitution, setSelectedInstitution] = useState('');

    const form = useForm<DepartmentFormValues>({
        resolver: zodResolver(departmentSchema),
        defaultValues: { name: '', institutionId: '', level: '', studentIds: [] }
    });
    
    const unassignedStudentsQuery = useMemoFirebase(() => {
        if (!firestore || !selectedLevel || !selectedInstitution || !user) return null;
        return query(
          collection(firestore, 'students'),
          where('institutionId', '==', selectedInstitution),
          where('level', '==', selectedLevel),
          where('userId', '==', user.uid)
        );
      }, [firestore, selectedLevel, selectedInstitution, user]);

    const { data: studentsFromLevel, isLoading: isLoadingStudents } = useCollection<Student>(unassignedStudentsQuery);

     const allDepartmentsQuery = useMemoFirebase(() => user ? query(collection(firestore, 'departments'), where('userId', '==', user.uid)): null, [firestore, user]);
     const { data: allDepartments } = useCollection<Department>(allDepartmentsQuery);

    const unassignedStudents = useMemo(() => {
        if (!studentsFromLevel) return [];
        // Further filter out students who already have a departmentId
        return studentsFromLevel.filter(student => !student.departmentId);
    }, [studentsFromLevel]);


    useEffect(() => {
        if (open) {
            form.reset({ name: '', institutionId: '', level: '', studentIds: [] });
            setSelectedLevel('');
            setSelectedInstitution('');
        }
    }, [open, form]);

    const onSubmit = async (data: DepartmentFormValues) => {
        if (!firestore || !user) return;
        const batch = writeBatch(firestore);
        
        // 1. Create the new department
        const newDeptRef = doc(collection(firestore, 'departments'));
        batch.set(newDeptRef, { name: data.name, institutionId: data.institutionId, level: data.level, userId: user.uid });

        // 2. Update the selected students to assign them to the new department
        if (data.studentIds && data.studentIds.length > 0) {
            data.studentIds.forEach(studentId => {
                const studentRef = doc(firestore, 'students', studentId);
                batch.update(studentRef, { departmentId: newDeptRef.id });
            });
        }
        
        try {
            await batch.commit();
            toast({ title: "تم الحفظ بنجاح", description: `تمت إضافة القسم ${data.name} وتعيين ${data.studentIds?.length || 0} تلميذ/ة.`, variant: 'success' });
            onOpenChange(false);
        } catch {
            toast({ title: "خطأ", description: "تعذّر حفظ القسم. حاول مرة أخرى.", variant: "destructive" });
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>إضافة فوج (قسم) جديد</DialogTitle>
                    <DialogDescription>اختر المؤسسة والمستوى، ثم أدخل اسم الفوج واختر التلاميذ.</DialogDescription>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <FormField
                                control={form.control}
                                name="institutionId"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>المؤسسة</FormLabel>
                                        <Select onValueChange={(value) => { field.onChange(value); setSelectedInstitution(value); form.setValue('level', ''); setSelectedLevel(''); }} value={field.value}>
                                            <FormControl><SelectTrigger><SelectValue placeholder="اختر مؤسسة" /></SelectTrigger></FormControl>
                                            <SelectContent>
                                                {institutions?.map(inst => <SelectItem key={inst.id} value={inst.id}>{inst.name}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <FormField
                                control={form.control}
                                name="level"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>المستوى</FormLabel>
                                        <Select onValueChange={(value) => { field.onChange(value); setSelectedLevel(value); }} value={field.value} disabled={!selectedInstitution}>
                                            <FormControl><SelectTrigger><SelectValue placeholder="اختر المستوى" /></SelectTrigger></FormControl>
                                            <SelectContent>
                                                <SelectItem value="أولى ابتدائي">أولى ابتدائي</SelectItem>
                                                <SelectItem value="ثانية ابتدائي">ثانية ابتدائي</SelectItem>
                                                <SelectItem value="ثالثة ابتدائي">ثالثة ابتدائي</SelectItem>
                                                <SelectItem value="رابعة ابتدائي">رابعة ابتدائي</SelectItem>
                                                <SelectItem value="خامسة ابتدائي">خامسة ابتدائي</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </div>
                        <FormField
                            control={form.control}
                            name="name"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>اسم الفوج (القسم)</FormLabel>
                                    <FormControl><Input placeholder="مثال: فوج 1" {...field} disabled={!selectedLevel} /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                       
                        {selectedLevel && selectedInstitution && (
                             <FormField
                                control={form.control}
                                name="studentIds"
                                render={() => (
                                <FormItem>
                                    <div className="mb-2">
                                        <FormLabel>اختر التلاميذ <span className="font-normal text-muted-foreground tabular">({form.watch("studentIds")?.length ?? 0} محدد)</span></FormLabel>
                                        <p className="text-sm text-muted-foreground">قائمة التلاميذ غير المعينين في هذا المستوى.</p>
                                    </div>
                                    <ScrollArea className="h-60 rounded-lg border p-1.5">
                                        {isLoadingStudents ? <div className="space-y-2 p-2">{[0,1,2,3].map(i => <Skeleton key={i} className="h-8" />)}</div> : 
                                         unassignedStudents && unassignedStudents.length > 0 ?
                                         unassignedStudents.map((student) => (
                                            <FormField
                                                key={student.id}
                                                control={form.control}
                                                name="studentIds"
                                                render={({ field }) => {
                                                return (
                                                    <FormItem
                                                        key={student.id}
                                                        className="flex flex-row items-center gap-3 space-y-0 rounded-md px-2 py-2 hover:bg-muted/60 has-[:checked]:bg-accent/60"
                                                    >
                                                        <FormControl>
                                                            <Checkbox
                                                                checked={field.value?.includes(student.id)}
                                                                onCheckedChange={(checked) => {
                                                                    return checked
                                                                    ? field.onChange([...(field.value || []), student.id])
                                                                    : field.onChange(
                                                                        field.value?.filter(
                                                                            (value) => value !== student.id
                                                                        )
                                                                        )
                                                                }}
                                                            />
                                                        </FormControl>
                                                        <FormLabel className="flex-1 cursor-pointer font-normal">
                                                            {student.lastName} {student.firstName}
                                                        </FormLabel>
                                                    </FormItem>
                                                )
                                                }}
                                            />
                                        )) : <EmptyState compact icon={UserX} title="لا يوجد تلاميذ دون فوج" description="كل تلاميذ هذا المستوى موزّعون. يمكنك إنشاء الفوج فارغاً." />}
                                    </ScrollArea>
                                    <FormMessage />
                                </FormItem>
                                )}
                            />
                        )}


                        <DialogFooter>
                            <Button type="submit" loading={form.formState.isSubmitting}>حفظ الفوج</Button>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}


const editDepartmentSchema = z.object({
  name: z.string().min(1, "اسم القسم مطلوب"),
  studentIds: z.array(z.string()).optional(),
});
type EditDepartmentFormValues = z.infer<typeof editDepartmentSchema>;

function EditDepartmentForm({ department, open, onOpenChange, allStudents }: { department: Department | null, open: boolean, onOpenChange: (open: boolean) => void, allStudents: Student[] | null }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    
    const form = useForm<EditDepartmentFormValues>({
        resolver: zodResolver(editDepartmentSchema),
        defaultValues: { name: '', studentIds: [] }
    });

    const { studentsInDept, unassignedStudentsInLevel, isLoadingStudents } = useMemo(() => {
        if (!department || !allStudents) {
            return { studentsInDept: [], unassignedStudentsInLevel: [], isLoadingStudents: true };
        }
        
        const studentsInDept = allStudents.filter(s => s.departmentId === department.id);
        const unassignedStudentsInLevel = allStudents.filter(s => 
            s.institutionId === department.institutionId && 
            s.level === department.level &&
            !s.departmentId
        );

        return { studentsInDept, unassignedStudentsInLevel, isLoadingStudents: false };
    }, [department, allStudents]);

    useEffect(() => {
        if (department && open) {
            const studentIdsInDept = studentsInDept.map(s => s.id);
            form.reset({ name: department.name, studentIds: studentIdsInDept });
        }
    }, [department, studentsInDept, form, open]);

    const onSubmit = async (data: EditDepartmentFormValues) => {
        if (!department || !firestore) return;

        const batch = writeBatch(firestore);
        const deptRef = doc(firestore, 'departments', department.id);

        // 1. Update department name if changed
        if (department.name !== data.name) {
            batch.update(deptRef, { name: data.name });
        }

        const initialStudentIds = new Set(studentsInDept.map(s => s.id));
        const newStudentIds = new Set(data.studentIds || []);

        // 2. Students to be removed from the department
        for (const studentId of initialStudentIds) {
            if (!newStudentIds.has(studentId)) {
                const studentRef = doc(firestore, 'students', studentId);
                batch.update(studentRef, { departmentId: null });
            }
        }

        // 3. Students to be added to the department
        for (const studentId of newStudentIds) {
            if (!initialStudentIds.has(studentId)) {
                const studentRef = doc(firestore, 'students', studentId);
                batch.update(studentRef, { departmentId: department.id });
            }
        }

        try {
            await batch.commit();
            toast({ title: "تم التحديث بنجاح", description: `تم تحديث بيانات القسم ${data.name}.`, variant: 'success' });
            onOpenChange(false);
        } catch (error) {
            console.error("Error updating department:", error);
            toast({ title: "خطأ", description: "لم نتمكن من تحديث القسم.", variant: "destructive" });
        }
    };

    const availableStudents = useMemo(() => {
        return [...studentsInDept, ...unassignedStudentsInLevel].sort((a, b) => a.lastName.localeCompare(b.lastName));
    }, [studentsInDept, unassignedStudentsInLevel]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>تعديل الفوج</DialogTitle>
                     <DialogDescription>قم بتعديل اسم الفوج أو قائمة التلاميذ.</DialogDescription>
                </DialogHeader>
                {department ? (
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                            <FormField
                                control={form.control}
                                name="name"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>اسم الفوج</FormLabel>
                                        <FormControl>
                                            <Input placeholder="اسم الفوج" {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            
                            <FormField
                                control={form.control}
                                name="studentIds"
                                render={() => (
                                <FormItem>
                                    <div className="mb-2">
                                        <FormLabel>تلاميذ الفوج <span className="font-normal text-muted-foreground tabular">({form.watch("studentIds")?.length ?? 0} محدد)</span></FormLabel>
                                        <p className="text-sm text-muted-foreground">حدد التلاميذ الذين ينتمون لهذا الفوج.</p>
                                    </div>
                                    <ScrollArea className="h-60 rounded-lg border p-1.5">
                                        {isLoadingStudents ? <div className="space-y-2 p-2">{[0,1,2,3].map(i => <Skeleton key={i} className="h-8" />)}</div> : 
                                         availableStudents.length > 0 ?
                                         availableStudents.map((student) => (
                                            <FormField
                                                key={student.id}
                                                control={form.control}
                                                name="studentIds"
                                                render={({ field }) => {
                                                return (
                                                    <FormItem
                                                        key={student.id}
                                                        className="flex flex-row items-center gap-3 space-y-0 rounded-md px-2 py-2 hover:bg-muted/60 has-[:checked]:bg-accent/60"
                                                    >
                                                        <FormControl>
                                                            <Checkbox
                                                                checked={field.value?.includes(student.id)}
                                                                onCheckedChange={(checked) => {
                                                                    return checked
                                                                    ? field.onChange([...(field.value || []), student.id])
                                                                    : field.onChange(
                                                                        field.value?.filter(
                                                                            (value) => value !== student.id
                                                                        )
                                                                        )
                                                                }}
                                                            />
                                                        </FormControl>
                                                        <FormLabel className="flex-1 cursor-pointer font-normal">
                                                            {student.lastName} {student.firstName}
                                                            {studentsInDept.some(s => s.id === student.id) ? '' : <span className="ms-1.5 text-xs text-warning">دون فوج</span>}
                                                        </FormLabel>
                                                    </FormItem>
                                                )
                                                }}
                                            />
                                        )) : <EmptyState compact icon={UserX} title="لا يوجد تلاميذ متاحون" description="لا يوجد في هذا المستوى تلاميذ دون فوج." />}
                                    </ScrollArea>
                                    <FormMessage />
                                </FormItem>
                                )}
                            />

                            <DialogFooter>
                                <Button type="submit" loading={form.formState.isSubmitting}>حفظ التعديلات</Button>
                            </DialogFooter>
                        </form>
                    </Form>
                ) : <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-60" /></div>}
            </DialogContent>
        </Dialog>
    );
}



// Main component for the departments page
export default function DepartmentsPage() {
  const [isAddModalOpen, setAddModalOpen] = useState(false);
  const [isEditModalOpen, setEditModalOpen] = useState(false);
  const [departmentToEdit, setDepartmentToEdit] = useState<Department | null>(null);
  const [departmentToDelete, setDepartmentToDelete] = useState<Department | null>(null);
  const [isDeleteAlertOpen, setDeleteAlertOpen] = useState(false);
  const [institutionFilter, setInstitutionFilter] = useState('all');
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const { data: institutions, isLoading: isLoadingInstitutions } = useCollection<Institution>(useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null, [firestore, user]));
  const { data: departments, isLoading: isLoadingDepartments } = useCollection<Department>(useMemoFirebase(() => user ? query(collection(firestore, 'departments'), where('userId', '==', user.uid)) : null, [firestore, user]));
  const { data: allStudents } = useCollection<Student>(useMemoFirebase(() => user ? query(collection(firestore, 'students'), where('userId', '==', user.uid)) : null, [firestore, user]));
  
  const institutionMap = useMemo(() => {
    return new Map(institutions?.map(i => [i.id, i.name]));
  }, [institutions]);

  const studentsByDepartment = useMemo(() => {
    if (!allStudents || !departments) return new Map<string, Student[]>();
    
    const map = new Map<string, Student[]>();
    departments.forEach(dept => map.set(dept.id, []));
    allStudents.forEach(student => {
      if (student.departmentId && map.has(student.departmentId)) {
        map.get(student.departmentId)?.push(student);
      }
    });
    return map;
  }, [allStudents, departments]);

  const departmentsByInstitutionThenLevel = useMemo(() => {
    const filteredDepartments = institutionFilter === 'all' 
      ? departments 
      : departments?.filter(d => d.institutionId === institutionFilter);

    if (!filteredDepartments) return new Map<string, Map<string, Department[]>>();

    const grouped = filteredDepartments.reduce((acc, dept) => {
      const institutionId = dept.institutionId;
      const level = dept.level || 'غير محدد';
      
      if (!acc.has(institutionId)) {
        acc.set(institutionId, new Map<string, Department[]>());
      }

      const institutionGroup = acc.get(institutionId)!;
      if (!institutionGroup.has(level)) {
        institutionGroup.set(level, []);
      }
      institutionGroup.get(level)!.push(dept);
      return acc;
    }, new Map<string, Map<string, Department[]>>());

    // Sort levels inside each institution
    grouped.forEach(institutionGroup => {
      const levelOrder = ['أولى ابتدائي', 'ثانية ابتدائي', 'ثالثة ابتدائي', 'رابعة ابتدائي', 'خامسة ابتدائي', 'غير محدد'];
      const sortedInstitutionGroup = new Map<string, Department[]>();
      levelOrder.forEach(level => {
        if(institutionGroup.has(level)) {
          sortedInstitutionGroup.set(level, institutionGroup.get(level)!);
        }
      });
       // Clear and re-populate with sorted levels
      institutionGroup.clear();
      sortedInstitutionGroup.forEach((depts, level) => institutionGroup.set(level, depts));
    });
    
    return grouped;
  }, [departments, institutionFilter]);


  const handleOpenEditModal = (dept: Department) => {
    setDepartmentToEdit(dept);
    setEditModalOpen(true);
  }

  const handleOpenDeleteAlert = (dept: Department) => {
    setDepartmentToDelete(dept);
    setDeleteAlertOpen(true);
  }

  const [isDeleting, setDeleting] = useState(false);

  const confirmDelete = async () => {
    if (!departmentToDelete || !firestore) return;
    setDeleting(true);

    const studentsInDept = studentsByDepartment.get(departmentToDelete.id) || [];
    const batch = writeBatch(firestore);

    // Delete the department document
    const deptRef = doc(firestore, 'departments', departmentToDelete.id);
    batch.delete(deptRef);

    // Unassign students from this department
    studentsInDept.forEach(student => {
        const studentRef = doc(firestore, 'students', student.id);
        batch.update(studentRef, { departmentId: null });
    });

    try {
        await batch.commit();
        toast({ title: "تم الحذف", description: `تم حذف القسم ${departmentToDelete.name} بنجاح.`, variant: 'success' });
    } catch (error) {
        console.error("Error deleting department:", error);
        toast({ title: "خطأ", description: "حدث خطأ أثناء حذف القسم.", variant: "destructive" });
    } finally {
        setDeleting(false);
        setDeleteAlertOpen(false);
        setDepartmentToDelete(null);
    }
  };
  
  const handlePrint = () => {
    const params = new URLSearchParams();
    if (institutionFilter !== 'all') {
        params.set('institutionId', institutionFilter);
    }
    const printWindow = window.open(`/departments/print?${params.toString()}`, '_blank');
    printWindow?.focus();
  }

  const handleExport = async () => {
    const dataToExport: any[] = [];
    departmentsByInstitutionThenLevel.forEach((levels, institutionId) => {
        const institutionName = institutionMap.get(institutionId) || 'مؤسسة غير معروفة';
        levels.forEach((depts, level) => {
            depts.forEach(dept => {
                const students = studentsByDepartment.get(dept.id) || [];
                if (students.length > 0) {
                    students.forEach(student => {
                        dataToExport.push({
                            'المؤسسة': institutionName,
                            'المستوى': level,
                            'القسم': dept.name,
                            'لقب التلميذ': student.lastName,
                            'اسم التلميذ': student.firstName,
                            'الجنس': student.gender === 'male' ? 'ذكر' : 'أنثى',
                        });
                    });
                } else {
                     dataToExport.push({
                        'المؤسسة': institutionName,
                        'المستوى': level,
                        'القسم': dept.name,
                        'لقب التلميذ': '',
                        'اسم التلميذ': '(فارغ)',
                        'الجنس': '',
                    });
                }
            });
        });
    });

    if (dataToExport.length === 0) {
        toast({ title: "لا توجد بيانات للتصدير", variant: "destructive" });
        return;
    }

    // مكتبة الجداول ثقيلة: تُحمَّل عند أول تصدير فقط.

    const XLSX = await import('xlsx');

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "الأقسام والتلاميذ");
    XLSX.writeFile(workbook, "قائمة_الاقسام_والتلاميذ.xlsx");
  }

  const isLoading = isLoadingDepartments || isLoadingInstitutions;

  const summary = useMemo(() => {
    const total = departments?.length ?? 0;
    const assigned = allStudents?.filter(s => s.departmentId).length ?? 0;
    const unassigned = (allStudents?.length ?? 0) - assigned;
    const empty = departments?.filter(d => !(studentsByDepartment.get(d.id)?.length)).length ?? 0;
    return { total, assigned, unassigned, empty };
  }, [departments, allStudents, studentsByDepartment]);

  const deleteCount = departmentToDelete ? (studentsByDepartment.get(departmentToDelete.id)?.length ?? 0) : 0;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="الأفواج التربوية"
        description="إنشاء الأفواج وتوزيع التلاميذ عليها حسب المؤسسة والمستوى."
        actions={<Button onClick={() => setAddModalOpen(true)} disabled={(institutions?.length ?? 0) === 0}><Plus /> فوج جديد</Button>}
      />

      {isLoading ? <StatsSkeleton /> : (departments?.length ?? 0) > 0 && (
        <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <SummaryTile label="الأفواج" value={summary.total} />
          <SummaryTile label="تلاميذ موزّعون" value={summary.assigned} />
          <SummaryTile label="تلاميذ دون فوج" value={summary.unassigned} warn={summary.unassigned > 0} />
          <SummaryTile label="أفواج فارغة" value={summary.empty} warn={summary.empty > 0} />
        </div>
      )}

      {/* شريط الأدوات */}
      {!isLoading && (departments?.length ?? 0) > 0 && (
        <div className="flex items-center gap-2">
          <Select onValueChange={setInstitutionFilter} value={institutionFilter}>
            <SelectTrigger className="flex-1 sm:w-64 sm:flex-none" aria-label="المؤسسة">
              <SelectValue placeholder="المؤسسة" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل المؤسسات</SelectItem>
              {institutions?.map(inst => <SelectItem key={inst.id} value={inst.id}>{inst.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="ms-auto flex gap-1">
            <IconButton label="تصدير إلى Excel" variant="outline" size="icon" onClick={handleExport}><FileDown /></IconButton>
            <IconButton label="طباعة القوائم" variant="outline" size="icon" onClick={handlePrint}><Printer /></IconButton>
          </div>
        </div>
      )}

      <AddDepartmentForm open={isAddModalOpen} onOpenChange={setAddModalOpen} />
      <EditDepartmentForm department={departmentToEdit} open={isEditModalOpen} onOpenChange={setEditModalOpen} allStudents={allStudents} />

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map(i => <div key={i} className="rounded-xl border bg-card p-5"><Skeleton className="h-5 w-24" /><Skeleton className="mt-2 h-3.5 w-16" /><Skeleton className="mt-5 h-24" /></div>)}
        </div>
      ) : (institutions?.length ?? 0) === 0 ? (
        <Card><EmptyState icon={Building} title="أضف مؤسستك أولاً" description="الأفواج تنتمي إلى مؤسسة ومستوى. أضف المؤسسة من الإعدادات ثم عُد إلى هنا." action={<Button asChild><Link href="/settings">الذهاب إلى الإعدادات</Link></Button>} /></Card>
      ) : !departments || departments.length === 0 ? (
        <Card><EmptyState icon={Users} title="لا توجد أفواج بعد" description="أنشئ فوجاً واختر تلاميذه دفعة واحدة من قائمة غير الموزّعين." action={<Button onClick={() => setAddModalOpen(true)}><Plus /> إنشاء أول فوج</Button>} /></Card>
      ) : (
        <div className="space-y-8">
          {Array.from(departmentsByInstitutionThenLevel.entries()).map(([institutionId, levels]) => (
            <section key={institutionId} aria-labelledby={`inst-${institutionId}`} className="space-y-5">
              <h2 id={`inst-${institutionId}`} className="flex items-center gap-2.5 text-base font-bold sm:text-lg">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-foreground"><Building className="h-4 w-4" aria-hidden="true" /></span>
                {institutionMap.get(institutionId) || 'مؤسسة غير معروفة'}
              </h2>
              {Array.from(levels.entries()).map(([level, depts]) => (
                <div key={level} className="space-y-3">
                  <h3 className="text-xs font-semibold text-muted-foreground">{level} · <span className="tabular">{depts.length}</span> فوج</h3>
                  <div className="stagger grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {depts.map(dept => {
                      const list = studentsByDepartment.get(dept.id) ?? [];
                      const males = list.filter(s => s.gender === 'male').length;
                      const females = list.length - males;
                      return (
                        <Card key={dept.id} className="group flex flex-col overflow-hidden">
                          <div className="flex items-start justify-between gap-2 p-4 pb-3">
                            <button type="button" onClick={() => handleOpenEditModal(dept)} className="min-w-0 text-start">
                              <p className="truncate text-base font-semibold group-hover:text-primary">{dept.name}</p>
                              <p className="mt-0.5 text-xs text-muted-foreground tabular">{list.length} تلميذ{list.length > 0 && ` · ${males} ذكور · ${females} إناث`}</p>
                            </button>
                            <div className="flex shrink-0 gap-0.5 transition-opacity duration-base lg:opacity-40 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                              <IconButton label="تعديل الفوج" className="text-muted-foreground" onClick={() => handleOpenEditModal(dept)}><Pencil /></IconButton>
                              <IconButton label="حذف الفوج" variant="ghost-destructive" onClick={() => handleOpenDeleteAlert(dept)}><Trash2 /></IconButton>
                            </div>
                          </div>
                          {list.length > 0 && (
                            <div className="mx-4 flex h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${males} ذكور و${females} إناث`}>
                              <span className="bg-chart-3" style={{ width: `${(males / list.length) * 100}%` }} />
                              <span className="bg-chart-4" style={{ width: `${(females / list.length) * 100}%` }} />
                            </div>
                          )}
                          <div className="flex-1 p-2 pt-3">
                            {list.length > 0 ? (
                              <ScrollArea className="h-44">
                                <ol className="divide-y text-sm">
                                  {list.slice().sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)).map((student, i) => (
                                    <li key={student.id} className="flex items-center gap-3 px-2 py-2">
                                      <span className="w-5 text-xs text-muted-foreground tabular">{i + 1}</span>
                                      <span className="min-w-0 flex-1 truncate">{student.lastName} {student.firstName}</span>
                                      <span className={student.gender === 'male' ? 'h-2 w-2 rounded-full bg-chart-3' : 'h-2 w-2 rounded-full bg-chart-4'} aria-label={student.gender === 'male' ? 'ذكر' : 'أنثى'} />
                                    </li>
                                  ))}
                                </ol>
                              </ScrollArea>
                            ) : (
                              <EmptyState compact icon={UserX} title="فوج فارغ" action={<Button size="sm" variant="outline" onClick={() => handleOpenEditModal(dept)}><Plus /> إضافة تلاميذ</Button>} />
                            )}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}

      <AlertDialog open={isDeleteAlertOpen} onOpenChange={setDeleteAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>حذف الفوج «{departmentToDelete?.name}»؟</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteCount > 0
                ? <>سيُحذف الفوج نهائياً، ويصبح <strong className="text-foreground tabular">{deleteCount}</strong> تلميذ دون فوج (لن يُحذف التلاميذ).</>
                : "سيُحذف هذا الفوج الفارغ نهائياً."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>إلغاء</AlertDialogCancel>
            <Button variant="destructive" loading={isDeleting} onClick={confirmDelete}>حذف الفوج</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SummaryTile({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-card">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={warn ? "mt-1 text-2xl font-bold text-warning tabular" : "mt-1 text-2xl font-bold tabular"}>{value}</p>
    </div>
  );
}
