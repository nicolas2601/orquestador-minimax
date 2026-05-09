"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Building2,
  History,
  MessageSquare,
  Monitor,
  Moon,
  Sun,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { SAMPLE_NITS } from "@/lib/sample-nits"
import { Button } from "@/components/ui/button"
import { useDashboard, type Theme } from "./use-dashboard"

interface NavItem {
  label: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  match: (pathname: string) => boolean
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    label: "Chat",
    href: "/",
    icon: MessageSquare,
    match: (p) => p === "/",
  },
  {
    label: "Auditorías",
    href: "/",
    icon: History,
    match: (p) => p.startsWith("/clara/"),
  },
] as const

export default function Sidebar() {
  const pathname = usePathname()
  const { sidebarOpen, setSidebarOpen, theme, setTheme } = useDashboard()

  return (
    <>
      {/* Backdrop mobile */}
      {sidebarOpen ? (
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
        />
      ) : null}

      <aside
        id="sidebar"
        role="navigation"
        aria-label="Navegación principal"
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-[260px] flex-col bg-clara-sidebar border-r border-clara-border",
          "transform transition-transform duration-200 ease-out",
          sidebarOpen ? "translate-x-0 flex" : "-translate-x-full lg:translate-x-0 lg:flex hidden",
          "lg:relative lg:z-auto",
        )}
      >
        {/* Header con logo */}
        <div className="flex items-center justify-between p-5 pb-4">
          <Link
            href="/"
            onClick={() => setSidebarOpen(false)}
            className="flex flex-col gap-0.5 rounded-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <span className="font-semibold text-lg tracking-tight text-foreground leading-none">
              CLARA
            </span>
            <span className="text-[11px] text-clara-text-soft leading-tight">
              Auditor SECOP II ciudadano
            </span>
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setSidebarOpen(false)}
            aria-label="Cerrar menú"
            className="lg:hidden"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Scroll */}
        <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-6">
          {/* NAV */}
          <nav>
            <p className="px-2 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-clara-text-soft">
              Navegación
            </p>
            <ul className="space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const active = item.match(pathname)
                const Icon = item.icon
                return (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                        "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                        active
                          ? "bg-clara-primary-soft text-clara-primary font-medium"
                          : "text-foreground hover:bg-clara-surface-2",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>

          {/* Entidades demo */}
          <div>
            <p className="px-2 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-clara-text-soft">
              Entidades del demo
            </p>
            <ul className="space-y-0.5">
              {SAMPLE_NITS.map((s) => {
                const href = `/clara/${s.nit}`
                const active = pathname === href
                return (
                  <li key={s.nit}>
                    <Link
                      href={href}
                      onClick={() => setSidebarOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-start gap-2.5 rounded-lg px-2.5 py-2 transition-colors",
                        "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                        active
                          ? "bg-clara-primary-soft"
                          : "hover:bg-clara-surface-2",
                      )}
                    >
                      <Building2
                        className={cn(
                          "size-4 mt-0.5 shrink-0",
                          active ? "text-clara-primary" : "text-clara-text-soft",
                        )}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "text-sm font-medium truncate",
                            active ? "text-clara-primary" : "text-foreground",
                          )}
                        >
                          {s.nombre}
                        </p>
                        <p className="text-[11px] text-clara-text-soft truncate">
                          NIT {s.nit}
                        </p>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-clara-border p-4 space-y-3">
          <ThemeToggle theme={theme} onChange={setTheme} />
          <p className="text-[10px] text-clara-text-soft leading-relaxed">
            Equipo Syntax Error · v0.1 · Hackathon Col 5.0
          </p>
        </div>
      </aside>
    </>
  )
}

interface ThemeToggleProps {
  theme: Theme
  onChange: (t: Theme) => void
}

function ThemeToggle({ theme, onChange }: ThemeToggleProps) {
  const options: { value: Theme; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { value: "light", label: "Claro", icon: Sun },
    { value: "dark", label: "Oscuro", icon: Moon },
    { value: "system", label: "Sistema", icon: Monitor },
  ]
  return (
    <div
      role="radiogroup"
      aria-label="Tema de la interfaz"
      className="flex items-center gap-1 rounded-lg border border-clara-border bg-clara-surface p-1"
    >
      {options.map((opt) => {
        const Icon = opt.icon
        const active = theme === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.label}
            onClick={() => onChange(opt.value)}
            className={cn(
              "flex-1 inline-flex items-center justify-center rounded-md py-1.5 transition-colors",
              "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              active
                ? "bg-card text-foreground shadow-sm"
                : "text-clara-text-soft hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}
