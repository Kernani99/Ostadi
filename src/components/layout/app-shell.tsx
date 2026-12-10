"use client";

import { InstallBanner } from "@/components/pwa";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { signOut } from "firebase/auth";
import { doc } from "firebase/firestore";
import {
  BookCheck,
  Building2,
  ChevronLeft,
  Grid2x2,
  CheckCircle,
  ClipboardList,
  Files,
  LayoutDashboard,
  LogOut,
  NotebookPen,
  Settings,
  Sparkles,
  Stethoscope,
  Users,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Brand, BrandMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth, useDoc, useFirestore, useUser } from "@/firebase";
import { useMemoFirebase } from "@/firebase/provider";
import type { ProfessorProfile } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";

type NavItem = { href: string; label: string; icon: LucideIcon; soon?: boolean };
type NavGroup = { label: string; items: NavItem[] };

const navGroups: NavGroup[] = [
  {
    label: "عام",
    items: [{ href: "/", label: "الرئيسية", icon: LayoutDashboard }],
  },
  {
    label: "التسيير",
    items: [
      { href: "/students", label: "التلاميذ", icon: Users },
      { href: "/departments", label: "الأفواج التربوية", icon: Building2 },
      { href: "/attendance", label: "المناداة", icon: ClipboardList },
    ],
  },
  {
    label: "التقييم",
    items: [
      { href: "/diagnostic", label: "التقييم التشخيصي", icon: Stethoscope },
      { href: "/evaluations", label: "التقييم المستمر", icon: BookCheck },
      { href: "/evaluations/session-based", label: "التقييم بالحصة", icon: CheckCircle },
    ],
  },
  {
    label: "الأدوات",
    items: [
      { href: "/professor-documents/daily-log", label: "الكراس اليومي", icon: NotebookPen },
      { href: "/professor-documents", label: "وثائق الأستاذ", icon: Files },
      { href: "/ai-assistant", label: "المساعد الذكي", icon: Sparkles, soon: true },
      { href: "/settings", label: "الإعدادات", icon: Settings },
    ],
  },
];

const allItems = navGroups.flatMap((g) => g.items);

/** العنصر النشط هو صاحب أطول بادئة مطابقة، حتى لا يُفعَّل «/evaluations» و«/evaluations/session-based» معاً. */
function activeHref(pathname: string): string | null {
  let best: string | null = null;
  for (const { href } of allItems) {
    const match = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
    if (match && (!best || href.length > best.length)) best = href;
  }
  return best;
}

/** صفحات تُفتح في تبويب مستقل للطباعة أو العرض الكامل: بلا هيكل التطبيق. */
export function isChromelessPath(pathname: string): boolean {
  return /(^|\/)print(-[a-z]+)?(\/|$)/.test(pathname) || pathname.startsWith("/evaluations/view");
}

function NavList({ current, onNavigate }: { current: string | null; onNavigate?: () => void }) {
  return (
    <nav aria-label="التنقل الرئيسي" className="flex flex-col gap-5">
      {navGroups.map((group) => (
        <div key={group.label}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold text-sidebar-muted">{group.label}</p>
          <ul className="flex flex-col gap-0.5">
            {group.items.map(({ href, label, icon: Icon, soon }) => {
              const active = current === href;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground/85 transition-colors duration-base lg:py-2 hover:bg-sidebar-accent hover:text-white focus-visible:outline-sidebar-primary",
                      active && "bg-sidebar-accent text-white"
                    )}
                  >
                    {active && <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-sidebar-primary" />}
                    <Icon className={cn("h-[18px] w-[18px] shrink-0 text-sidebar-muted group-hover:text-white", active && "text-sidebar-primary")} />
                    <span className="flex-1">{label}</span>
                    {soon && <span className="rounded bg-sidebar-accent px-1.5 py-0.5 text-[10px] font-medium text-sidebar-muted">قريباً</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function SidebarBody({ current, onNavigate }: { current: string | null; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <Link href="/" onClick={onNavigate} className="flex h-16 shrink-0 items-center border-b border-sidebar-border px-5 text-white">
        <Brand />
      </Link>
      <div className="scroll-thin flex-1 overflow-y-auto px-3 py-5">
        <NavList current={current} onNavigate={onNavigate} />
      </div>
      <p className="border-t border-sidebar-border px-5 py-3 text-[11px] text-sidebar-muted">
        تطوير وبرمجة: قرناني عبد الحليم
      </p>
    </div>
  );
}

/** مسار التنقل: القسم ← الصفحة ← (صفحة فرعية). */
function Breadcrumbs({ pathname, current }: { pathname: string; current: string | null }) {
  const group = navGroups.find((g) => g.items.some((i) => i.href === current));
  const item = allItems.find((i) => i.href === current);
  if (!item || item.href === "/") {
    return <p className="truncate text-sm font-semibold">الرئيسية</p>;
  }
  const isSubPage = pathname !== item.href;
  return (
    <nav aria-label="مسار التنقل" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {group && group.label !== "عام" && (
          <li className="hidden shrink-0 items-center gap-1.5 text-muted-foreground md:flex">
            {group.label}
            <ChevronLeft className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
          </li>
        )}
        <li className="flex min-w-0 items-center gap-1.5">
          {isSubPage ? (
            <>
              <Link href={item.href} className="truncate text-muted-foreground transition-colors hover:text-foreground">{item.label}</Link>
              <ChevronLeft className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
              <span className="truncate font-semibold" aria-current="page">{subPageLabel(pathname)}</span>
            </>
          ) : (
            <span className="truncate font-semibold" aria-current="page">{item.label}</span>
          )}
        </li>
      </ol>
    </nav>
  );
}

const subPageLabels: Record<string, string> = {
  converter: "محوّل القوائم",
  "technical-card": "البطاقة الفنية",
  "pedagogical-book": "الدفتر البيداغوجي",
  timetable: "استعمال الزمن",
  "annual-plan": "المخطط السنوي",
  "institution-card": "بطاقة المؤسسة",
  "seminars-schedule": "جدول الندوات",
  "exempted-students": "المعفيون من الممارسة",
  "new-year": "سنة دراسية جديدة",
  "term-exams": "الاختبارات الفصلية",
  "class-councils": "مجالس الأقسام",
  "sports-equipment": "العتاد الرياضي",
  "school-holidays": "العطل المدرسية",
  view: "عرض",
};

function subPageLabel(pathname: string): string {
  const last = pathname.split("/").filter(Boolean).pop() ?? "";
  return subPageLabels[last] ?? "تفاصيل";
}

/** شريط التنقل السفلي للهاتف: أكثر الوجهات استعمالاً في متناول الإبهام. */
/** يطابق المسار أو أي صفحة تحته — دون الخلط بين «/evaluations» و«/evaluations-demo». */
const under = (p: string, ...roots: string[]) => roots.some((r) => p === r || p.startsWith(r + "/"));

const bottomItems: { href: string; label: string; icon: LucideIcon; match: (p: string) => boolean }[] = [
  { href: "/", label: "الرئيسية", icon: LayoutDashboard, match: (p) => p === "/" },
  { href: "/students", label: "التلاميذ", icon: Users, match: (p) => under(p, "/students", "/departments") },
  { href: "/attendance", label: "المناداة", icon: ClipboardList, match: (p) => under(p, "/attendance") },
  { href: "/evaluations", label: "التقييم", icon: BookCheck, match: (p) => under(p, "/evaluations", "/diagnostic") },
];

function BottomNav({ pathname, onMore, moreOpen }: { pathname: string; onMore: () => void; moreOpen: boolean }) {
  const anyActive = bottomItems.some((i) => i.match(pathname));
  return (
    <nav
      data-app-chrome
      aria-label="التنقل السريع"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-safe backdrop-blur supports-[backdrop-filter]:bg-card/85 lg:hidden"
    >
      <ul className="mx-auto grid h-bottom-nav max-w-lg grid-cols-5">
        {bottomItems.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "pressable flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground",
                  active && "text-primary"
                )}
              >
                <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-base", active && "bg-accent")}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onMore}
            aria-expanded={moreOpen}
            className={cn(
              "pressable flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground",
              (!anyActive || moreOpen) && "text-primary"
            )}
          >
            <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-base", (!anyActive || moreOpen) && "bg-accent")}>
              <Grid2x2 className="h-5 w-5" aria-hidden="true" />
            </span>
            المزيد
          </button>
        </li>
      </ul>
    </nav>
  );
}

function UserMenu() {
  const firestore = useFirestore();
  const auth = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { user } = useUser();

  const profileRef = useMemoFirebase(() => (user ? doc(firestore, "professor_profile", user.uid) : null), [firestore, user]);
  const { data: profile } = useDoc<ProfessorProfile>(profileRef);

  const name = useMemo(() => {
    const full = `${profile?.lastName || ""} ${profile?.firstName || ""}`.trim();
    return full || user?.email || "الأستاذ";
  }, [profile, user]);

  const initial = name.trim().charAt(0).toUpperCase() || "أ";

  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.replace("/login");
    } catch {
      toast({ title: "تعذّر تسجيل الخروج", description: "حاول مرة أخرى.", variant: "destructive" });
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="قائمة الحساب"
          className="pressable flex items-center gap-2.5 rounded-full border bg-card p-0.5 text-sm shadow-xs hover:bg-muted sm:rounded-lg sm:py-1 sm:pe-3 sm:ps-1"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground sm:rounded-md">
            {initial}
          </span>
          <span className="hidden max-w-[160px] truncate font-medium sm:block">{name}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="space-y-0.5">
          <p className="truncate text-sm font-semibold">{name}</p>
          {user?.email && <p dir="ltr" className="truncate text-end text-xs font-normal text-muted-foreground">{user.email}</p>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings/technical-card"><Files /> البطاقة الفنية</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings"><Settings /> الإعدادات</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={handleLogout} className="text-destructive focus:text-destructive">
          <LogOut /> تسجيل الخروج
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = activeHref(pathname);

  if (isChromelessPath(pathname)) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        تجاوز إلى المحتوى
      </a>

      <aside data-app-chrome className="fixed inset-y-0 start-0 z-40 hidden w-64 lg:block">
        <SidebarBody current={current} />
      </aside>

      {/* قائمة «المزيد» في الهاتف: كل الوجهات مجمّعة */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="right" className="w-[min(18rem,85vw)] border-0 p-0 [&>button]:text-white">
          <SheetTitle className="sr-only">قائمة التنقل</SheetTitle>
          <SidebarBody current={current} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-h-dvh flex-col lg:ps-64">
        <header
          data-app-chrome
          className="pt-safe sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70"
        >
          <div className="flex h-header items-center gap-3 px-4 lg:h-16 lg:px-8">
            <Link href="/" className="shrink-0 lg:hidden" aria-label="أستاذي — الرئيسية">
              <BrandMark className="h-8 w-8" />
            </Link>
            <div className="min-w-0 flex-1">
              <Breadcrumbs pathname={pathname} current={current} />
            </div>
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>

        <main
          id="main"
          data-app-main
          className="flex-1 px-4 pb-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom)+1.5rem)] pt-5 lg:px-8 lg:py-8"
        >
          {/* المفتاح بالمسار يعيد تشغيل حركة الظهور عند كل انتقال بين الصفحات */}
          <div key={pathname} className="mx-auto w-full max-w-[1320px] animate-fade-up">
            {pathname === "/" && <InstallBanner />}
            {children}
          </div>
        </main>
      </div>

      <BottomNav pathname={pathname} onMore={() => setMobileOpen(true)} moreOpen={mobileOpen} />
    </div>
  );
}
