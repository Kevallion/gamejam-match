"use client"

import { createContext, use, type ReactNode } from "react"

type AppShellContextValue = {
  active: true
}

const AppShellContext = createContext<AppShellContextValue | null>(null)

export function AppShellProvider({ children }: { children: ReactNode }) {
  return <AppShellContext value={{ active: true }}>{children}</AppShellContext>
}

/** True when the signed-in web-app chrome (hotbar / Me) is wrapping the page. */
export function useIsInAppShell(): boolean {
  return use(AppShellContext)?.active === true
}
