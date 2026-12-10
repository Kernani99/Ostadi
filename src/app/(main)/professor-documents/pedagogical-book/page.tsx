'use client';

import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Wrench,
  Building,
  User,
  Mic,
  Clock,
  Calendar,
  Users,
  ClipboardCheck,
  CalendarX,
  BookUser,
  HeartPulse,
  Printer,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const pedagogicalSections = [
  {
    href: "/settings/technical-card",
    icon: BookUser,
    title: "البطاقة الفنية للأستاذ",
    description: "جميع التفاصيل والبيانات المتعلقة بالأستاذ والمؤهلات الأكاديمية.",
  },
  {
    href: "/professor-documents/pedagogical-book/institution-card",
    icon: Building,
    title: "البطاقة الفنية للمؤسسة",
    description: "معلومات شاملة عن المؤسسة ومرافقها وجميع التجهيزات المتوفرة.",
  },
  {
    href: "/professor-documents/pedagogical-book/sports-equipment",
    icon: Wrench,
    title: "العتاد الرياضي",
    description: "متابعة وتسيير العتاد الرياضي المتوفر بالمؤسسة وحالته الفنية.",
  },
  {
    href: "/professor-documents/pedagogical-book/exempted-students",
    icon: HeartPulse,
    title: "قائمة المعفيين من الممارسة",
    description: "التلاميذ المعفون كلياً أو جزئياً، مع السبب والمدة والشهادة الطبية.",
  },
  {
    href: "/professor-documents/pedagogical-book/seminars-schedule",
    icon: Mic,
    title: "جدول الندوات",
    description: "الندوات التربوية: الموضوع، التاريخ، الوقت والمكان.",
  },
  {
    href: "/professor-documents/pedagogical-book/timetable",
    icon: Clock,
    title: "جدول التوقيت",
    description: "تنظيم الحصص الدراسية الأسبوعية ومواعيد الأقسام المختلفة.",
  },
  {
    href: "/professor-documents/pedagogical-book/annual-plan",
    soon: true,
    icon: Calendar,
    title: "التوزيع السنوي",
    description: "خطط الدروس والأنشطة طيلة السنة الدراسية بشكل منظم ومفصل.",
  },
  {
    href: "/professor-documents/pedagogical-book/class-councils",
    soon: true,
    icon: Users,
    title: "مجالس الأقسام",
    description: "تنظيم ومتابعة مجالس الأقسام والتوصيات الدورية لكل فصل.",
  },
  {
    href: "/professor-documents/pedagogical-book/term-exams",
    soon: true,
    icon: ClipboardCheck,
    title: "الامتحانات الفصلية",
    description: "إدارة الامتحانات وتحليل النتائج الفصلية وإحصائيات الطلاب.",
  },
  {
    href: "/professor-documents/pedagogical-book/school-holidays",
    soon: true,
    icon: CalendarX,
    title: "العطل المدرسية",
    description: "تعرف على تواريخ العطل الرسمية خلال العام الدراسي الحالي.",
  },
];

export default function PedagogicalBookPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="الدفتر البيداغوجي"
        description="أدوات متكاملة لإدارة العملية التعليمية بكفاءة"
        actions={
          <Button asChild>
            <a href="/professor-documents/pedagogical-book/print" target="_blank" rel="noopener"><Printer /> طباعة الدفتر كاملاً</a>
          </Button>
        }
      />

      <div className="stagger grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
        {pedagogicalSections.map((section) => {
          const body = (
            <CardHeader className="p-4 sm:p-5">
              <div className="flex items-center gap-4">
                <div className={cn("shrink-0 rounded-lg p-3", "soon" in section ? "bg-muted text-muted-foreground" : "bg-accent text-accent-foreground")}>
                  <section.icon className="h-6 w-6" />
                </div>
                <div className="min-w-0 space-y-1">
                  <CardTitle className="flex items-center gap-2 text-base">
                    {section.title}
                    {"soon" in section && <Badge variant="secondary" className="font-normal">قريباً</Badge>}
                  </CardTitle>
                  <CardDescription>{section.description}</CardDescription>
                </div>
              </div>
            </CardHeader>
          );
          // الأقسام غير الجاهزة تُعرض دون رابط بدل صفحة «قيد الإنشاء» فارغة.
          return "soon" in section ? (
            <Card key={section.title} className="h-full border-dashed opacity-75" aria-disabled="true">{body}</Card>
          ) : (
            <Link href={section.href} key={section.title} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Card interactive className="h-full">{body}</Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
