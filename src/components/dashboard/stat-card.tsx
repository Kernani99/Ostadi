import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

type Tone = "primary" | "info" | "rose" | "violet" | "warning";

const tones: Record<Tone, string> = {
  primary: "bg-accent text-accent-foreground",
  info: "bg-info/10 text-info",
  rose: "bg-chart-4/10 text-chart-4",
  violet: "bg-chart-5/10 text-chart-5",
  warning: "bg-warning/15 text-warning",
};

type StatCardProps = {
  title: string;
  value: string | number;
  description?: string;
  icon: LucideIcon;
  tone?: Tone;
  /** يجعل البطاقة رابطاً إلى الصفحة التي تفصّل هذا الرقم. */
  href?: string;
};

export function StatCard({ title, value, description, icon: Icon, tone = "primary", href }: StatCardProps) {
  const body = (
    <Card interactive={!!href} className="flex h-full items-start justify-between gap-3 p-4 sm:p-5">
      <div className="min-w-0 space-y-1">
        <p className="truncate text-xs font-medium text-muted-foreground sm:text-sm">{title}</p>
        <p className="tabular text-2xl font-bold leading-none tracking-tight sm:text-3xl">{value}</p>
        {description && <p className="truncate pt-1 text-xs text-muted-foreground">{description}</p>}
      </div>
      <span className={cn("hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex", tones[tone])}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
    </Card>
  );
  return href ? (
    <Link href={href} className="block rounded-xl focus-visible:outline-offset-2">
      {body}
    </Link>
  ) : (
    body
  );
}
