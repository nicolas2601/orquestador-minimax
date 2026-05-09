"use client"

import { createContext, useContext } from "react"

/**
 * CLARA Dashboard — Context shared by Sidebar / TopBar / panels.
 *
 * Owned by `<DashboardShell>`. Children read it through `useDashboard()`.
 * Never instantiate the Provider outside of the shell.
 */

export type Theme = "light" | "dark" | "system"
export type BackendStatus = "checking" | "online" | "offline"

export interface DashboardContextValue {
  /** Whether the mobile sidebar drawer is open. */
  sidebarOpen: boolean
  setSidebarOpen: (v: boolean) => void
  /** Convenience flip helper for hamburger / backdrop. */
  toggleSidebar: () => void

  /** Persisted theme preference. `system` follows `prefers-color-scheme`. */
  theme: Theme
  setTheme: (t: Theme) => void

  /** Health-check ping against the backend. */
  backendStatus: BackendStatus
}

export const DashboardContext = createContext<DashboardContextValue | null>(
  null,
)

/**
 * Read the dashboard context. Throws when called outside `<DashboardShell>`
 * to surface wiring errors during dev rather than crashing in production
 * with a confusing "cannot read properties of null" trace.
 */
export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext)
  if (!ctx) {
    throw new Error("useDashboard must be used inside <DashboardShell>")
  }
  return ctx
}
