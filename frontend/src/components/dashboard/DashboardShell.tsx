"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import Sidebar from "./Sidebar"
import TopBar from "./TopBar"
import {
  DashboardContext,
  type BackendStatus,
  type DashboardContextValue,
  type Theme,
} from "./use-dashboard"

/**
 * CLARA Dashboard Shell
 * ─────────────────────
 * Top-level wrapper for the chat-driven dashboard. Composes:
 *
 *   ┌─────────────┬───────────────────────────────────────┐
 *   │             │  TopBar (sticky)                      │
 *   │  Sidebar    ├───────────────────────────────────────┤
 *   │  (260 px)   │  <main> children (chat / audit view)  │
 *   │             │                                       │
 *   └─────────────┴───────────────────────────────────────┘
 *
 * Owns three pieces of cross-cutting state, exposed via context:
 *   • Mobile drawer toggle  (sidebar slides in from the left)
 *   • Theme preference      (light / dark / system, persisted in localStorage)
 *   • Backend health        (pings `/health` every 30s with AbortController)
 *
 * Pure layout; does not render content beyond `children`.
 */

const STORAGE_KEY = "clara-theme"
const HEALTH_INTERVAL_MS = 30_000
const HEALTH_TIMEOUT_MS = 5_000

const DEFAULT_API_URL = "http://localhost:8787"

function resolveApiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL
}

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "system"
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (raw === "light" || raw === "dark" || raw === "system") return raw
  return "system"
}

function applyTheme(theme: Theme): void {
  if (typeof window === "undefined") return
  const root = document.documentElement
  const prefersDark =
    theme === "dark" ||
    (theme === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches)
  root.classList.toggle("dark", prefersDark)
  root.style.colorScheme = prefersDark ? "dark" : "light"
}

interface DashboardShellProps {
  children: React.ReactNode
}

function DashboardShell({ children }: DashboardShellProps) {
  /* ───────────── Mobile drawer ───────────── */
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false)
  const toggleSidebar = useCallback(() => {
    setSidebarOpen((open) => !open)
  }, [])

  // Close on Escape — common drawer affordance.
  useEffect(() => {
    if (!sidebarOpen) return
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSidebarOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [sidebarOpen])

  /* ───────────── Theme ───────────── */
  const [theme, setThemeState] = useState<Theme>("system")

  // Hydrate from localStorage on mount (avoid SSR mismatch).
  useEffect(() => {
    const stored = readStoredTheme()
    setThemeState(stored)
    applyTheme(stored)
  }, [])

  // Re-apply when the OS pref changes while the user is on `system`.
  useEffect(() => {
    if (theme !== "system") return
    const media = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => applyTheme("system")
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [theme])

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next)
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, next)
    }
    applyTheme(next)
  }, [])

  /* ───────────── Backend health ───────────── */
  const [backendStatus, setBackendStatus] = useState<BackendStatus>("checking")
  // Keep the latest controller so we can abort an in-flight ping on unmount.
  const inflightRef = useRef<AbortController | null>(null)

  useEffect(() => {
    let cancelled = false

    async function ping(): Promise<void> {
      // Cancel any previous ping that might still be in flight.
      inflightRef.current?.abort()
      const controller = new AbortController()
      inflightRef.current = controller

      // Soft timeout — if the backend hangs, we mark offline.
      const timeoutId = window.setTimeout(() => {
        controller.abort()
      }, HEALTH_TIMEOUT_MS)

      try {
        const res = await fetch(`${resolveApiUrl()}/health`, {
          method: "GET",
          signal: controller.signal,
          cache: "no-store",
        })
        if (cancelled) return
        setBackendStatus(res.ok ? "online" : "offline")
      } catch (err) {
        if (cancelled) return
        // AbortError on unmount is expected — only flip to offline on real
        // network failures (or when our own timeout fired).
        if (err instanceof DOMException && err.name === "AbortError") {
          // If we're still mounted but aborted by *our* timeout, mark offline.
          if (!controller.signal.aborted || cancelled) return
          setBackendStatus("offline")
          return
        }
        setBackendStatus("offline")
      } finally {
        window.clearTimeout(timeoutId)
      }
    }

    void ping()
    const intervalId = window.setInterval(ping, HEALTH_INTERVAL_MS)

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
      inflightRef.current?.abort()
      inflightRef.current = null
    }
  }, [])

  /* ───────────── Provider value ───────────── */
  const value = useMemo<DashboardContextValue>(
    () => ({
      sidebarOpen,
      setSidebarOpen,
      toggleSidebar,
      theme,
      setTheme,
      backendStatus,
    }),
    [sidebarOpen, toggleSidebar, theme, setTheme, backendStatus],
  )

  return (
    <DashboardContext.Provider value={value}>
      <div className="min-h-dvh flex bg-background text-foreground">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <TopBar />
          <main className="flex-1 min-h-0 flex flex-col">{children}</main>
        </div>
      </div>
    </DashboardContext.Provider>
  )
}

export default DashboardShell
export { DashboardShell }
