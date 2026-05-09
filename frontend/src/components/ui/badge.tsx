import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tracking-wide transition-colors border whitespace-nowrap",
  {
    variants: {
      variant: {
        default:
          "border-clara-border bg-secondary text-secondary-foreground",
        outline:
          "border-clara-border bg-transparent text-foreground",
        // Severidades CLARA
        low:
          "border-transparent bg-clara-low-soft text-clara-low",
        warning:
          "border-transparent bg-clara-warning-soft text-clara-warning",
        danger:
          "border-transparent bg-clara-danger-soft text-clara-danger",
        // Esfuerzos
        effort:
          "border-clara-border bg-clara-surface-2 text-clara-text-soft",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

/** Mapper severity → variant del Badge (single source of truth). */
export function severityVariant(
  severity: "baja" | "media" | "alta" | undefined,
): "low" | "warning" | "danger" | "default" {
  switch (severity) {
    case "alta":
      return "danger"
    case "media":
      return "warning"
    case "baja":
      return "low"
    default:
      return "default"
  }
}

/** Texto humano de la severidad para aria-labels y rendering. */
export function severityLabel(severity: "baja" | "media" | "alta"): string {
  switch (severity) {
    case "alta":
      return "Severidad alta"
    case "media":
      return "Severidad media"
    case "baja":
      return "Severidad baja"
  }
}

export { Badge, badgeVariants, type BadgeProps }
