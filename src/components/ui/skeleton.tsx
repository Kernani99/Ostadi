import { cn } from "@/lib/utils"

/** عنصر تحميل هيكلي بوميض هادئ (يتوقف مع Reduce Motion). */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn("skeleton rounded-md", className)} {...props} />
}

export { Skeleton }
