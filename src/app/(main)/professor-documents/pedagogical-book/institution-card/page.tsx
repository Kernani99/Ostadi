
'use client';

import { PageHeader } from "@/components/layout/page-header";
import { useState, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from '@/components/ui/button';
import { useCollection, useDoc, useFirestore, useUser } from '@/firebase';
import { useMemoFirebase } from '@/firebase/provider';
import type { Institution, Student, ProfessorProfile } from '@/lib/types';
import { collection, query, where, doc } from 'firebase/firestore';
import { Loader2, Printer, Building, Info } from 'lucide-react';
import { OfficialHeader } from '@/components/official-header';

const DataRow = ({ label, value }: { label: string; value: string | number | undefined }) => (
  <div className="flex justify-between border-b p-3 text-sm">
    <dt className="font-semibold text-gray-700">{label}</dt>
    <dd className="text-gray-900">{value ?? 'غير متوفر'}</dd>
  </div>
);

export default function InstitutionCardPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>('');

  const { data: institutions, isLoading: loadingInstitutions } = useCollection<Institution>(
    useMemoFirebase(() => user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null, [firestore, user])
  );

  const studentsQuery = useMemoFirebase(() =>
    selectedInstitutionId && user
      ? query(collection(firestore, 'students'), where('institutionId', '==', selectedInstitutionId), where('userId', '==', user.uid))
      : null,
    [firestore, selectedInstitutionId, user]
  );
  const { data: students, isLoading: loadingStudents } = useCollection<Student>(studentsQuery);
  
  const profileDocRef = useMemoFirebase(() => user ? doc(firestore, 'professor_profile', user.uid) : null, [firestore, user]);
  const { data: profileData, isLoading: loadingProfile } = useDoc<ProfessorProfile>(profileDocRef);

  const selectedInstitution = useMemo(() =>
    institutions?.find(inst => inst.id === selectedInstitutionId),
    [institutions, selectedInstitutionId]
  );

  const stats = useMemo(() => {
    if (!students) return { total: 0, males: 0, females: 0 };
    return {
      total: students.length,
      males: students.filter(s => s.gender === 'male').length,
      females: students.filter(s => s.gender === 'female').length,
    };
  }, [students]);

  const isLoading = loadingInstitutions || loadingStudents || loadingProfile;

  const handlePrint = () => {
    window.print();
  }

  return (
    <div className="space-y-6">
       <style>{`
          @media print {
            body {
              background-color: white;
            }
            .no-print {
              display: none !important;
            }
            .print-container {
              padding: 0;
              margin: 0;
              border: none;
              box-shadow: none;
            }
            @page {
              size: A4 portrait;
              margin: 2cm;
            }
          }
      `}</style>
      
      <PageHeader className="no-print" title="البطاقة الفنية للمؤسسة" description="اختر مؤسسة لعرض بطاقتها الفنية المفصلة وطباعتها." />

      <Card className="no-print">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building className="text-primary" />
            اختر المؤسسة
          </CardTitle>
        </CardHeader>
        <CardContent className="flex gap-4 items-center">
          <Select
            onValueChange={setSelectedInstitutionId}
            value={selectedInstitutionId}
            disabled={loadingInstitutions}
          >
            <SelectTrigger className="flex-grow">
              <SelectValue placeholder="اختر مؤسسة من القائمة..." />
            </SelectTrigger>
            <SelectContent>
              {institutions?.map(inst => (
                <SelectItem key={inst.id} value={inst.id}>{inst.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={handlePrint} disabled={!selectedInstitutionId}>
            <Printer /> طباعة
          </Button>
        </CardContent>
      </Card>
      
      {isLoading && selectedInstitutionId ? (
         <div className="flex items-center justify-center p-8">
            <Loader2 className="animate-spin h-8 w-8 text-primary"/>
            <p className="ms-2">جاري تحميل البيانات...</p>
         </div>
      ) : selectedInstitution ? (
         <div className="print-container mx-auto max-w-4xl rounded-xl border bg-white p-8 text-black shadow-card" dir="rtl">
            <OfficialHeader
                title="البطاقة الفنية للمؤسسة"
                subtitle={selectedInstitution.name}
                wilaya={profileData?.wilaya}
                schoolYear={profileData?.schoolYear}
            />

            <main>
                <dl className="bg-gray-50 rounded-lg border border-gray-200">
                    <DataRow label="مديرية التربية لولاية" value={profileData?.wilaya} />
                    <DataRow label="اسم المؤسسة" value={selectedInstitution.name} />
                    <DataRow label="نوع المؤسسة" value={selectedInstitution.type} />
                    <DataRow label="البلدية" value={selectedInstitution.municipality} />
                    <DataRow label="المقاطعة" value={undefined} />
                    <DataRow label="رقم الهاتف" value={undefined} />
                    <DataRow label="عدد الأساتذة" value={undefined} />
                    <DataRow label="عدد أساتذة التربية البدنية" value={1} />
                    <DataRow label="عدد التلاميذ" value={stats.total} />
                    <DataRow label="عدد الذكور" value={stats.males} />
                    <DataRow label="عدد الإناث" value={stats.females} />
                    <DataRow label="عدد الملاعب" value={undefined} />
                    <DataRow label="عدد الإداريين" value={undefined} />
                    <DataRow label="عدد العمال المهنيين" value={undefined} />
                    <DataRow label="السنة الدراسية" value={profileData?.schoolYear} />
                </dl>
            </main>
            
            <footer className="text-center mt-8 text-xs text-gray-500">
                <p>EPS ALGERIA © {new Date().getFullYear()}</p>
            </footer>
        </div>
      ) : (
        <Card className="max-w-3xl">
             <CardContent className="p-8 text-center text-muted-foreground">
                <Info className="mx-auto h-12 w-12 mb-4" />
                <p>الرجاء اختيار مؤسسة من القائمة أعلاه لعرض بطاقتها الفنية.</p>
            </CardContent>
        </Card>
      )}
    </div>
  );
}

    