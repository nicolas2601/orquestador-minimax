"use client"

import { usePathname } from "next/navigation"
import { Menu } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { useDashboard, type BackendStatus } from "./use-dashboard"

const REPO_URL = "https://github.com/nicolas2601/orquestador-minimax"

function GithubIcon({ className }: { className?: string }) {
  // SVG inline — lucide@1.14 no incluye el icono Github (trademark cleanup).
  return (
    <svg
      role="img"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.55v-1.93c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.97.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.27-5.23-5.66 0-1.25.45-2.27 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.16 1.18a10.97 10.97 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.62 1.58.23 2.75.11 3.04.74.81 1.18 1.83 1.18 3.08 0 4.4-2.69 5.36-5.25 5.65.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  )
}

interface BackendBadgeProps {
  status: BackendStatus
}

function BackendBadge({ status }: BackendBadgeProps) {
  const map = {
    checking: { variant: "default", text: "Conectando…", dot: "bg-muted-foreground animate-pulse" },
    online: { variant: "low", text: "Backend en línea", dot: "bg-clara-low" },
    offline: { variant: "warning", text: "Backend offline", dot: "bg-clara-warning" },
  } as const
  const cfg = map[status]
  return (
    <Badge
      variant={cfg.variant}
      aria-label={`Estado del backend: ${cfg.text}`}
      className="gap-2"
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", cfg.dot)} />
      <span className="hidden sm:inline">{cfg.text}</span>
    </Badge>
  )
}

function breadcrumbFor(pathname: string): string {
  if (pathname === "/") return "Chat con CLARA"
  if (pathname.startsWith("/clara/")) {
    const nit = pathname.slice("/clara/".length).split("/")[0]
    return `Auditoría · NIT ${nit}`
  }
  return "CLARA"
}

export default function TopBar() {
  const pathname = usePathname()
  const { toggleSidebar, sidebarOpen, backendStatus } = useDashboard()

  return (
    <header
      role="banner"
      className="sticky top-0 z-30 h-14 flex items-center gap-3 border-b border-clara-border bg-background/85 backdrop-blur-md px-4 sm:px-5"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={toggleSidebar}
        aria-label="Abrir menú"
        aria-expanded={sidebarOpen}
        aria-controls="sidebar"
        className="lg:hidden"
      >
        <Menu className="size-4" aria-hidden="true" />
      </Button>

      <h1 className="text-sm sm:text-[15px] font-medium text-foreground truncate flex-1 min-w-0">
        {breadcrumbFor(pathname)}
      </h1>

      <div className="flex items-center gap-2 shrink-0">
        <BackendBadge status={backendStatus} />
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Ver código en GitHub"
          className="inline-flex items-center justify-center size-8 rounded-md text-clara-text-soft hover:text-foreground hover:bg-clara-surface-2 transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <GithubIcon className="size-4" />
        </a>
      </div>
    </header>
  )
}
