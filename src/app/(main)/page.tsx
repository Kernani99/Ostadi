'use client';

import Link from "next/link";
import { useMemo } from "react";
import { collection, doc, query, where } from "firebase/firestore";
import {
  AlertCircle,
  ArrowLeft,
  BookCheck,
  Building2,
  CheckCircle2,
  ClipboardList,
  IdCard,
  Landmark,
  Stethoscope,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import dynamic from "next/dynamic";

import { StatCard } from "@/components/dashboard/stat-card";
import { StatsSkeleton } from "@/components/states";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCollection, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import type { Department, Institution, ProfessorProfile, Student } from "@/lib/types";

const LEVELS = ["أولى ابتدائي", "ثانية ابتدائي", "ثالثة ابتدائي", "رابعة ابتدائي", "خامسة ابتدائي"];
const LEVEL_SHORT: Record<string, string> = {
  "أولى ابتدائي": "الأولى",
  "ثانية ابتدائي": "الثانية",
  "ثالثة ابتدائي": "الثالثة",
  "رابعة ابتدائي": "الرابعة",
  "خامسة ابتدائي": "الخامسة",
};

const shortcuts: { href: string; label: string; text: string; icon: LucideIcon }[] = [
  { href: "/attendance", label: "المناداة", text: "تسجيل الحضور والغياب", icon: ClipboardList },
  { href: "/diagnostic", label: "التقييم التشخيصي", text: "مؤشرات بداية السنة", icon: Stethoscope },
  { href: "/evaluations", label: "التقييم المستمر", text: "شبكات التقييم الفصلية", icon: BookCheck },
  { href: "/students", label: "التلاميذ", text: "إضافة وتحويل وتعديل", icon: UserPlus },
];

const percent = (part: number, total: number) => (total > 0 ? `${((part / total) * 100).toFixed(0)}%` : "—");

// مكتبة الرسوم (~90KB) تُحمَّل عند الحاجة فقط، فتظهر اللوحة أسرع.
const LevelChart = dynamic(() => import("@/components/charts/level-chart"), {
  ssr: false,
  loading: () => <Skeleton className="h-[280px] w-full rounded-lg" />,
});

export default function DashboardPage() {
  const firestore = useFirestore();
  const { user } = useUser();

  const { data: students, isLoading: loadingStudents } = useCollection<Student>(
    useMemoFirebase(() => (user ? query(collection(firestore, 'students'), where('userId', '==', user.uid)) : null), [firestore, user])
  );
  const { data: departments, isLoading: loadingDepartments } = useCollection<Department>(
    useMemoFirebase(() => (user ? query(collection(firestore, 'departments'), where('userId', '==', user.uid)) : null), [firestore, user])
  );
  const { data: institutions, isLoading: loadingInstitutions } = useCollection<Institution>(
    useMemoFirebase(() => (user ? query(collection(firestore, 'institutions'), where('userId', '==', user.uid)) : null), [firestore, user])
  );
  const { data: profile } = useDoc<ProfessorProfile>(
    useMemoFirebase(() => (user ? doc(firestore, 'professor_profile', user.uid) : null), [firestore, user])
  );

  const stats = useMemo(() => {
    const list = students ?? [];
    const males = list.filter((s) => s.gender === 'male').length;
    const exempt = list.filter((s) => s.status === 'exempt').length;
    const byLevel = LEVELS.map((level) => {
      const inLevel = list.filter((s) => s.level === level);
      const m = inLevel.filter((s) => s.gender === 'male').length;
      return { level: LEVEL_SHORT[level], males: m, females: inLevel.length - m };
    });
    return { total: list.length, males, females: list.length - males, exempt, byLevel };
  }, [students]);

  const firstName = profile?.firstName?.trim();
  const loading = loadingStudents || loadingDepartments || loadingInstitutions;
  const isEmpty = !loading && (institutions?.length ?? 0) === 0;

  // ما يحتاج متابعة: يُحسب من البيانات الفعلية، ولا يظهر إلا ما يستدعي تدخّلاً.
  const attention = useMemo(() => {
    if (loading) return [];
    const items: { key: string; text: string; href: string; cta: string; icon: LucideIcon }[] = [];
    const list = students ?? [];
    const deps = departments ?? [];
    const unassigned = list.filter((s) => !s.departmentId).length;
    if (unassigned > 0) {
      items.push({ key: "unassigned", text: `${unassigned} تلميذ دون فوج تربوي`, href: "/students", cta: "توزيعهم", icon: Users });
    }
    const counts = new Map<string, number>();
    list.forEach((s) => s.departmentId && counts.set(s.departmentId, (counts.get(s.departmentId) ?? 0) + 1));
    const emptyDeps = deps.filter((d) => !counts.get(d.id)).length;
    if (emptyDeps > 0) {
      items.push({ key: "empty-deps", text: `${emptyDeps} فوج دون تلاميذ`, href: "/departments", cta: "إضافة تلاميذ", icon: Building2 });
    }
    if (!profile?.firstName || !profile?.lastName) {
      items.push({ key: "profile", text: "البطاقة الفنية غير مكتملة", href: "/settings/technical-card", cta: "إكمالها", icon: IdCard });
    }
    return items;
  }, [loading, students, departments, profile]);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title={firstName ? `مرحباً، ${firstName}` : "مرحباً بك"}
        description="نظرة عامة على تلاميذك وأفواجك، وما يحتاج إلى متابعة اليوم."
        actions={
          <Button asChild size="lg" className="sm:h-10 sm:px-4 sm:text-sm">
            <Link href="/attendance"><ClipboardList /> بدء المناداة</Link>
          </Button>
        }
      />

      {isEmpty && (
        <Card className="overflow-hidden border-primary/20 bg-accent/40">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="font-semibold">ابدأ بإضافة مؤسستك الأولى</p>
              <p className="text-sm text-muted-foreground">المؤسسة ← الأفواج ← التلاميذ. بعدها تتفعّل المناداة والتقييم.</p>
            </div>
            <Button asChild>
              <Link href="/settings"><Landmark /> إضافة مؤسسة</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <StatsSkeleton />
      ) : (
        <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard title="إجمالي التلاميذ" value={stats.total} icon={Users} href="/students" description={stats.exempt > 0 ? `منهم ${stats.exempt} معفى` : "كل المسجلين"} />
          <StatCard title="الأفواج" value={departments?.length ?? 0} icon={Building2} tone="violet" href="/departments" description={`في ${institutions?.length ?? 0} مؤسسة`} />
          <StatCard title="الذكور" value={stats.males} icon={Users} tone="info" description={`${percent(stats.males, stats.total)} من الإجمالي`} />
          <StatCard title="الإناث" value={stats.females} icon={Users} tone="rose" description={`${percent(stats.females, stats.total)} من الإجمالي`} />
        </div>
      )}

      {/* يحتاج متابعة — أو تأكيد أن كل شيء على ما يرام */}
      {!loading && !isEmpty && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              {attention.length > 0 ? (
                <AlertCircle className="h-[18px] w-[18px] text-warning" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-[18px] w-[18px] text-success" aria-hidden="true" />
              )}
              {attention.length > 0 ? "يحتاج إلى متابعة" : "كل شيء منظّم"}
            </CardTitle>
            {attention.length === 0 && <CardDescription>كل التلاميذ موزّعون على أفواج، وبطاقتك الفنية مكتملة.</CardDescription>}
          </CardHeader>
          {attention.length > 0 && (
            <CardContent className="p-2 pt-0 sm:p-3 sm:pt-0">
              <ul className="divide-y">
                {attention.map(({ key, text, href, cta, icon: Icon }) => (
                  <li key={key}>
                    <Link href={href} className="pressable group flex items-center gap-3 rounded-lg p-2.5 hover:bg-muted">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-warning">
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-medium">{text}</span>
                      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
                        {cta}
                        <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-base group-hover:-translate-x-0.5" aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          )}
        </Card>
      )}

      <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
        <Card className="order-2 xl:order-1 xl:col-span-2">
          <CardHeader>
            <CardTitle>توزيع التلاميذ حسب المستوى</CardTitle>
            <CardDescription>عدد الذكور والإناث في كل سنة دراسية.</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-[280px] w-full rounded-lg" />
            ) : stats.total === 0 ? (
              <div className="flex h-[220px] flex-col items-center justify-center gap-3 text-center">
                <p className="text-sm text-muted-foreground">سيظهر هنا توزيع التلاميذ حسب المستوى بعد تسجيلهم.</p>
                <Button asChild variant="outline" size="sm"><Link href="/students"><UserPlus /> تسجيل تلاميذ</Link></Button>
              </div>
            ) : (
              <>
                <LevelChart data={stats.byLevel} />
                <ul className="mt-3 flex justify-center gap-5 text-xs text-muted-foreground">
                  <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-chart-3" /> ذكور</li>
                  <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-chart-4" /> إناث</li>
                </ul>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="order-1 xl:order-2">
          <CardHeader className="pb-3">
            <CardTitle>وصول سريع</CardTitle>
            <CardDescription>المهام الأكثر استعمالاً.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-1 p-2 pt-0 sm:p-3 sm:pt-0 xl:grid-cols-1">
            {shortcuts.map(({ href, label, text, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="pressable group flex flex-col items-start gap-2 rounded-lg p-2.5 hover:bg-muted sm:flex-row sm:items-center sm:gap-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{text}</span>
                </span>
                <ArrowLeft aria-hidden="true" className="hidden h-4 w-4 text-muted-foreground opacity-0 transition-[opacity,transform] duration-base group-hover:-translate-x-0.5 group-hover:opacity-100 sm:block" />
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
