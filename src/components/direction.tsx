"use client";

import { DirectionProvider } from "@radix-ui/react-direction";
import { TooltipProvider } from "@/components/ui/tooltip";

/** يجعل كل مكوّنات Radix (القوائم، التبويبات، الاختيارات…) تتصرف RTL دون تمرير dir لكل واحد، ويوفّر سياق التلميحات للتطبيق كله. */
export function AppDirection({ children }: { children: React.ReactNode }) {
  return (
    <DirectionProvider dir="rtl">
      <TooltipProvider>{children}</TooltipProvider>
    </DirectionProvider>
  );
}
