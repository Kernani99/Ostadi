"use client"

import { useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"
import { CheckCircle, AlertCircle, XCircle } from "lucide-react";

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, variant, ...props }) {
        const Icon = variant === 'destructive' 
          ? XCircle 
          : variant === 'success' 
          ? CheckCircle
          : AlertCircle;
        
        return (
          <Toast key={id} variant={variant} duration={variant === 'destructive' ? 7000 : 4000} {...props}>
             <div className="flex items-start gap-3">
               <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 mt-0.5 animate-pop-check ${variant === 'destructive' ? 'text-destructive' : variant === 'success' ? 'text-success' : 'text-primary'}`} />
               <div className="grid gap-1 flex-1">
                  {title && <ToastTitle>{title}</ToastTitle>}
                  {description && (
                    <ToastDescription>{description}</ToastDescription>
                  )}
                </div>
                {action}
            </div>
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
