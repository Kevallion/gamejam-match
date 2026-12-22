"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Image from "next/image"
import { Check, Gamepad2, Link2, LoaderCircle, RefreshCw, Search } from "lucide-react"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ItchIoIcon } from "@/components/brand-icons"
import { buildItchOAuthStartUrl, getItchOAuthErrorMessage } from "@/lib/itch-oauth-errors"
import type { ProfileItchGame } from "@/lib/itch-games-schema"
import { cn } from "@/lib/utils"

type ItchCatalogGame = {
  itchGameId: number
  itchUrl: string
  itchCreator: string
  itchSlug: string
  title: string
  summary: string | null
  thumbnailUrl: string | null
  publishedYear: number | null
  published: boolean
  alreadyImported: boolean
  importedGameId: string | null
}

type ItchGamesApiResponse = {
  connected?: boolean
  importedCount?: number
  maxGames?: number
  remainingSlots?: number
  games?: ItchCatalogGame[]
  code?: string
  error?: string
}

type ItchImportApiResponse = {
  imported?: ProfileItchGame[]
  skippedAlreadyImported?: number[]
  totalImportedCount?: number
  maxGames?: number
  remainingSlots?: number
  code?: string
  error?: string
}

export type ItchGamePickerModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: (games: ProfileItchGame[]) => void
  onSwitchToManual?: () => void
}

export function ItchGamePickerModal({
  open,
  onOpenChange,
  onImported,
  onSwitchToManual,
}: ItchGamePickerModalProps) {
  const [loading, setLoading] = useState(false)
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [games, setGames] = useState<ItchCatalogGame[]>([])
  const [importedCount, setImportedCount] = useState(0)
  const [maxGames, setMaxGames] = useState(12)
  const [remainingSlots, setRemainingSlots] = useState(12)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set())
  const [searchQuery, setSearchQuery] = useState("")
  const [importing, setImporting] = useState(false)

  const loadGames = useCallback(async () => {
    setLoading(true)
    setErrorCode(null)
    setErrorMessage(null)
    setSelectedIds(new Set())
    try {
      const response = await fetch("/api/itch/games", {
        method: "GET",
        cache: "no-store",
      })
      const data = (await response.json().catch(() => null)) as ItchGamesApiResponse | null
      if (!response.ok || !data || !Array.isArray(data.games)) {
        const code = data?.code ?? (response.status === 404 ? "ITCH_NOT_CONNECTED" : "ITCH_UPSTREAM_ERROR")
        const mapped = getItchOAuthErrorMessage(code)
        setErrorCode(code)
        setErrorMessage(data?.error ?? mapped.description)
        setGames([])
        return
      }
      setGames(data.games)
      setImportedCount(data.importedCount ?? 0)
      setMaxGames(data.maxGames ?? 12)
      setRemainingSlots(data.remainingSlots ?? Math.max(0, (data.maxGames ?? 12) - (data.importedCount ?? 0)))
    } catch {
      setErrorCode("ITCH_UPSTREAM_ERROR")
      setErrorMessage("Could not load your itch.io games right now. Please try again.")
      setGames([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setSearchQuery("")
    void loadGames()
  }, [open, loadGames])

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return games
    return games.filter(
      (game) =>
        game.title.toLowerCase().includes(q) ||
        (game.summary ? game.summary.toLowerCase().includes(q) : false),
    )
  }, [games, searchQuery])

  const toggleGame = (itchGameId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(itchGameId)) {
        next.delete(itchGameId)
      } else if (next.size < remainingSlots) {
        next.add(itchGameId)
      }
      return next
    })
  }

  const handleConnectItch = () => {
    const currentPath =
      typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/dashboard"
    window.location.assign(buildItchOAuthStartUrl("link", currentPath))
  }

  const handleImport = async () => {
    if (importing || selectedIds.size === 0) return
    setImporting(true)
    setErrorMessage(null)
    try {
      const response = await fetch("/api/itch/games/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itchGameIds: Array.from(selectedIds) }),
      })
      const data = (await response.json().catch(() => null)) as ItchImportApiResponse | null
      if (!response.ok || !data || !Array.isArray(data.imported)) {
        const mapped = getItchOAuthErrorMessage(data?.code)
        const msg = data?.error ?? mapped.description
        setErrorMessage(msg)
        toast.error(mapped.title, { description: msg })
        return
      }
      onImported(data.imported)
      const count = data.imported.length
      toast.success(
        count === 1 ? "1 game imported from itch.io" : `${count} games imported from itch.io`,
      )
      onOpenChange(false)
    } catch {
      const msg = "Could not import the selected games. Please try again."
      setErrorMessage(msg)
      toast.error("Import failed", { description: msg })
    } finally {
      setImporting(false)
    }
  }

  const needsItchLink = errorCode === "ITCH_NOT_CONNECTED" || errorCode === "ITCH_TOKEN_REVOKED"
  const slotsLeftAfterSelection = Math.max(0, remainingSlots - selectedIds.size)

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!importing) onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="max-w-2xl rounded-2xl border-border p-0">
        <DialogHeader className="border-b border-border px-6 pt-6 pb-4">
          <DialogTitle className="flex items-center gap-2 text-xl font-extrabold text-foreground">
            <ItchIoIcon className="size-5 text-[#FA5C5C]" />
            Import games from itch.io
          </DialogTitle>
          <DialogDescription className="text-base text-muted-foreground">
            Choose which of your itch.io games to showcase on your profile (up to {maxGames} total).
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-4">
          {loading ? (
            <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-center">
              <LoaderCircle className="size-7 animate-spin text-teal motion-reduce:animate-none" aria-hidden />
              <p className="text-base font-bold text-foreground">Loading your itch.io games…</p>
            </div>
          ) : needsItchLink ? (
            <div className="flex min-h-48 flex-col items-center justify-center gap-4 text-center">
              <p className="max-w-md text-base text-muted-foreground">
                {errorCode === "ITCH_TOKEN_REVOKED"
                  ? "Your itch.io connection expired or was revoked. Reconnect itch.io to pick games from your account."
                  : "Connect your itch.io account to browse and import your games in one click."}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  onClick={handleConnectItch}
                  className="min-h-11 gap-2 rounded-xl bg-teal text-base font-extrabold text-teal-foreground hover:bg-teal/90"
                >
                  <Link2 className="size-4" aria-hidden />
                  {errorCode === "ITCH_TOKEN_REVOKED" ? "Reconnect itch.io" : "Connect itch.io"}
                </Button>
                {onSwitchToManual ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      onOpenChange(false)
                      onSwitchToManual()
                    }}
                    className="min-h-11 rounded-xl text-base font-bold"
                  >
                    Add by URL instead
                  </Button>
                ) : null}
              </div>
            </div>
          ) : errorCode ? (
            <div className="flex min-h-48 flex-col items-center justify-center gap-4 text-center">
              <p role="alert" className="max-w-md text-base text-destructive">
                {errorMessage}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void loadGames()}
                  className="min-h-11 gap-2 rounded-xl text-base font-bold"
                >
                  <RefreshCw className="size-4" aria-hidden />
                  Retry
                </Button>
                {onSwitchToManual ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      onOpenChange(false)
                      onSwitchToManual()
                    }}
                    className="min-h-11 rounded-xl text-base font-bold text-teal"
                  >
                    Add by URL instead
                  </Button>
                ) : null}
              </div>
            </div>
          ) : games.length === 0 ? (
            <div className="flex min-h-48 flex-col items-center justify-center gap-4 text-center">
              <p className="max-w-md text-base text-muted-foreground">
                No games were found on your connected itch.io account yet.
              </p>
              {onSwitchToManual ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false)
                    onSwitchToManual()
                  }}
                  className="min-h-11 rounded-xl text-base font-bold"
                >
                  Add a game by URL
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Live flat counter (no bordered pills) */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-base">
                <p className="font-bold tabular-nums text-foreground">
                  {selectedIds.size} selected · {importedCount + selectedIds.size} / {maxGames} on profile
                </p>
                <p className="tabular-nums text-muted-foreground">
                  {slotsLeftAfterSelection === 0
                    ? "Profile cap reached"
                    : `${slotsLeftAfterSelection} slot${slotsLeftAfterSelection === 1 ? "" : "s"} remaining`}
                </p>
              </div>

              {games.length > 6 ? (
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    type="search"
                    aria-label="Filter your itch.io games"
                    placeholder="Filter your games…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="min-h-11 rounded-xl border-border bg-background pl-10 text-base text-foreground"
                  />
                </div>
              ) : null}

              {/* Bounded scrollable list inside modal (no long page scroll) */}
              <ul
                aria-label="Your itch.io games"
                className="max-h-[48dvh] space-y-2 overflow-y-auto pr-1"
              >
                {filteredGames.length === 0 ? (
                  <li className="py-8 text-center text-base text-muted-foreground">
                    No games match &ldquo;{searchQuery.trim()}&rdquo;.
                  </li>
                ) : (
                  filteredGames.map((game) => {
                    const isSelected = selectedIds.has(game.itchGameId)
                    const atCap = !isSelected && selectedIds.size >= remainingSlots
                    const isDisabled = game.alreadyImported || atCap

                    return (
                      <li key={game.itchGameId}>
                        <button
                          type="button"
                          disabled={isDisabled}
                          aria-pressed={isSelected}
                          onClick={() => toggleGame(game.itchGameId)}
                          className={cn(
                            "flex min-h-16 w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                            isSelected
                              ? "border-teal bg-teal/5"
                              : "border-border bg-card hover:bg-muted/50",
                            isDisabled ? "cursor-not-allowed opacity-60 hover:bg-card" : "cursor-pointer",
                          )}
                        >
                          <span
                            className={cn(
                              "inline-flex size-6 shrink-0 items-center justify-center rounded-md border",
                              isSelected
                                ? "border-teal bg-teal text-teal-foreground"
                                : "border-border bg-background text-transparent",
                            )}
                            aria-hidden
                          >
                            <Check className="size-4" />
                          </span>

                          {game.thumbnailUrl ? (
                            <Image
                              src={game.thumbnailUrl}
                              alt=""
                              width={64}
                              height={48}
                              sizes="64px"
                              className="h-12 w-16 shrink-0 rounded-lg border border-border object-cover"
                            />
                          ) : (
                            <span
                              className="inline-flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"
                              aria-hidden
                            >
                              <Gamepad2 className="size-5" />
                            </span>
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-base font-bold text-foreground">{game.title}</p>
                            <p className="truncate text-base text-muted-foreground">
                              {[
                                game.publishedYear ? String(game.publishedYear) : null,
                                game.alreadyImported ? "Already on profile" : null,
                                !game.published ? "Draft / unlisted" : null,
                                game.summary,
                              ]
                                .filter(Boolean)
                                .join(" · ") || game.itchSlug}
                            </p>
                          </div>
                        </button>
                      </li>
                    )
                  })
                )}
              </ul>

              {errorMessage ? (
                <p role="alert" className="text-base font-medium text-destructive">
                  {errorMessage}
                </p>
              ) : null}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 border-t border-border px-6 py-4">
          <Button
            type="button"
            variant="outline"
            disabled={importing}
            onClick={() => onOpenChange(false)}
            className="min-h-11 rounded-xl text-base font-bold"
          >
            Close
          </Button>
          {!loading && !errorCode && games.length > 0 ? (
            <Button
              type="button"
              disabled={importing || selectedIds.size === 0}
              onClick={() => void handleImport()}
              className="min-h-11 gap-2 rounded-xl bg-teal text-base font-extrabold text-teal-foreground hover:bg-teal/90"
            >
              {importing ? (
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
              ) : null}
              {importing
                ? "Importing…"
                : selectedIds.size > 0
                  ? `Import selected (${selectedIds.size})`
                  : "Select games to import"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
