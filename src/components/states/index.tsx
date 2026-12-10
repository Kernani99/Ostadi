import type { ReactNode } from "react";
import { AlertTriangle, Inbox, RefreshCw, SearchX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type StateProps = {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
};

/** حالة فارغة: تشرح سبب الفراغ وتقترح الخطوة التالية. */
export function EmptyState({ title, description, icon: Icon = Inbox, action, className, compact }: StateProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center text-center animate-fade-in",
        compact ? "gap-2 px-4 py-8" : "gap-3 px-6 py-14",
        className
      )}
    >
      <span className={cn("flex items-center justify-center rounded-2xl bg-muted text-muted-foreground", compact ? "h-10 w-10" : "h-14 w-14")}>
        <Icon className={compact ? "h-5 w-5" : "h-6 w-6"} aria-hidden="true" />
      </span>
      <div className="max-w-sm space-y-1">
        <p className="font-semibold text-foreground">{title}</p>
        {description && <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** لا نتائج للبحث/الفلاتر: يعرض زراً لمسحها بدل ترك المستخدم عالقاً. */
export function NoResultsState({ onReset, className }: { onReset?: () => void; className?: string }) {
  return (
    <EmptyState
      compact
      icon={SearchX}
      title="لا توجد نتائج مطابقة"
      description="جرّب كلمة بحث أخرى أو غيّر الفلاتر."
      action={onReset && <Button variant="outline" size="sm" onClick={onReset}>مسح البحث والفلاتر</Button>}
      className={className}
    />
  );
}

/** حالة خطأ: رسالة مفهومة + إعادة المحاولة. */
export function ErrorState({ title = "تعذّر تحميل البيانات", description = "تحقّق من الاتصال بالإنترنت ثم أعد المحاولة.", onRetry, className }: Partial<StateProps> & { onRetry?: () => void }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-3 px-6 py-12 text-center", className)}>
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </span>
      <div className="max-w-sm space-y-1">
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw /> إعادة المحاولة
        </Button>
      )}
    </div>
  );
}

/** صفوف هيكلية لجدول أثناء التحميل. */
export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="divide-y" aria-busy="true" aria-label="جارٍ التحميل">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-3.5">
          {Array.from({ length: columns }).map((_, c) => (
            <Skeleton key={c} className={cn("h-4", c === 1 ? "w-40 flex-none" : c === 0 ? "w-6 flex-none" : "flex-1")} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** بطاقات إحصائية هيكلية. */
export function StatsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border bg-card p-4 sm:p-5">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="mt-3 h-7 w-14" />
          <Skeleton className="mt-3 h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

/** شريط يعرض عدد النتائج — يُعلَن لقارئات الشاشة عند تغيّره. */
export function ResultCount({ shown, total, noun = "تلميذ" }: { shown: number; total: number; noun?: string }) {
  return (
    <p aria-live="polite" className="text-xs font-medium text-muted-foreground tabular">
      {shown === total ? `${total} ${noun}` : `${shown} من ${total} ${noun}`}
    </p>
  );
}
