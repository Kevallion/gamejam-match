"use client"

import { useState } from "react"
import Image from "next/image"
import { ExternalLink, Gamepad2, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { ACC_BTN } from "@/components/account/account-v4"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { Button } from "@/components/ui/button"
import { ItchIoIcon } from "@/components/brand-icons"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { ItchGameFormModal } from "@/components/profile/itch-game-form-modal"
import { ItchGamePickerModal } from "@/components/profile/itch-game-picker-modal"
import { deleteItchGame } from "@/app/actions/itch-games-actions"
import type { ProfileItchGame } from "@/lib/itch-games-schema"
import { MAX_ITCH_GAMES_PER_PROFILE } from "@/lib/itch-game-url"
import { toSafeExternalUrl } from "@/lib/safe-url"

export type ProfileItchGamesSectionProps = {
  isOwn: boolean
  displayName: string
  initialGames: ProfileItchGame[]
}

export function ProfileItchGamesSection({
  isOwn,
  displayName,
  initialGames,
}: ProfileItchGamesSectionProps) {
  const [games, setGames] = useState<ProfileItchGame[]>(initialGames)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editingGame, setEditingGame] = useState<ProfileItchGame | null>(null)
  const [deletingGame, setDeletingGame] = useState<ProfileItchGame | null>(null)
  const [deleting, setDeleting] = useState(false)

  const paged = usePaged(games, 4, 3)
  const atLimit = games.length >= MAX_ITCH_GAMES_PER_PROFILE

  const handleOpenAdd = () => {
    setEditingGame(null)
    setFormOpen(true)
  }

  const handleOpenEdit = (game: ProfileItchGame) => {
    setEditingGame(game)
    setFormOpen(true)
  }

  const handleSaved = (saved: ProfileItchGame, mode: "create" | "edit") => {
    setGames((prev) => {
      if (mode === "edit") {
        return prev.map((item) => (item.id === saved.id ? saved : item))
      }
      const exists = prev.some((item) => item.id === saved.id)
      return exists ? prev.map((item) => (item.id === saved.id ? saved : item)) : [...prev, saved]
    })
  }

  const handleImported = (imported: ProfileItchGame[]) => {
    if (imported.length === 0) return
    setGames((prev) => {
      const existingIds = new Set(prev.map((item) => item.id))
      const added = imported.filter((item) => !existingIds.has(item.id))
      return [...prev, ...added]
    })
  }

  const handleConfirmDelete = async () => {
    if (!deletingGame || deleting) return
    setDeleting(true)
    try {
      const result = await deleteItchGame({ id: deletingGame.id })
      if (!result.success) {
        toast.error("Could not remove game", { description: result.error })
        return
      }
      const removedId = deletingGame.id
      setGames((prev) => prev.filter((item) => item.id !== removedId))
      setDeletingGame(null)
      toast.success("Game removed from your profile")
    } catch {
      toast.error("Could not remove game", { description: "Please try again." })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section id="games-shipped" aria-labelledby="jammer-games-shipped" className="scroll-mt-24 space-y-4">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="jammer-games-shipped" className="text-xl font-extrabold text-foreground">
            Games shipped
          </h2>
          <span className="text-base font-bold tabular-nums text-muted-foreground">
            {isOwn
              ? `${games.length} / ${MAX_ITCH_GAMES_PER_PROFILE}`
              : games.length === 1
                ? "1 game"
                : `${games.length} games`}
          </span>
        </div>

        {isOwn ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={atLimit}
              onClick={() => setPickerOpen(true)}
              className={ACC_BTN}
            >
              <ItchIoIcon className="size-4 text-[#FA5C5C]" />
              Import from itch.io
            </button>
            <button
              type="button"
              disabled={atLimit}
              onClick={handleOpenAdd}
              className={ACC_BTN}
            >
              <Plus className="size-4" aria-hidden />
              Add by URL
            </button>
          </div>
        ) : null}
      </div>

      {games.length === 0 ? (
        <p className="text-base text-muted-foreground">
          {isOwn
            ? "No shipped games added yet. Import directly from your itch.io account or paste a game URL."
            : `${displayName} has not added any shipped games yet.`}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <ul
            aria-label="Shipped games"
            className="grid min-w-0 gap-4 sm:grid-cols-2"
          >
            {paged.slice.map((game) => {
              const safeHref = toSafeExternalUrl(game.itch_url)
              const metaParts = [
                game.role,
                game.engine,
                game.jam_name,
                game.published_year ? String(game.published_year) : null,
              ].filter((part): part is string => Boolean(part && part.trim()))

              return (
                <li
                  key={game.id}
                  className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-card transition-colors hover:border-teal/50 dark:border-white/[0.08]"
                >
                  {game.thumbnail_url ? (
                    <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border/60 bg-muted dark:border-white/[0.07]">
                      <Image
                        src={game.thumbnail_url}
                        alt={game.title + " cover"}
                        fill
                        sizes="(min-width: 640px) 320px, 100vw"
                        className="object-cover"
                      />
                    </div>
                  ) : (
                    <div
                      className="flex aspect-[16/9] w-full items-center justify-center border-b border-border/60 bg-muted text-muted-foreground dark:border-white/[0.07]"
                      aria-hidden
                    >
                      <Gamepad2 className="size-8" />
                    </div>
                  )}

                  <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
                    <div className="min-w-0">
                      {safeHref ? (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1.5 text-base font-extrabold text-foreground underline-offset-4 hover:text-teal hover:underline"
                        >
                          <span className="truncate">{game.title}</span>
                          <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                          <span className="sr-only"> (opens on itch.io in a new tab)</span>
                        </a>
                      ) : (
                        <p className="truncate text-base font-extrabold text-foreground">{game.title}</p>
                      )}
                    </div>

                    {game.summary ? (
                      <p className="line-clamp-2 text-base text-muted-foreground [overflow-wrap:anywhere]">
                        {game.summary}
                      </p>
                    ) : null}

                    {metaParts.length > 0 ? (
                      <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
                        {metaParts.join(" · ")}
                      </p>
                    ) : null}

                    {isOwn ? (
                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(game)}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border/70 bg-background px-3 text-base font-bold text-foreground transition-colors hover:bg-muted dark:border-white/[0.08] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                        >
                          <Pencil className="size-4" aria-hidden />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingGame(game)}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border/70 bg-background px-3 text-base font-bold text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive dark:border-white/[0.08] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                        >
                          <Trash2 className="size-4" aria-hidden />
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>

          {paged.pageCount > 1 ? (
            <PagerA
              page={paged.page}
              pageCount={paged.pageCount}
              onPageChange={paged.setPage}
              label="Shipped games"
            />
          ) : null}
        </div>
      )}

      {isOwn ? (
        <>
          <ItchGamePickerModal
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            onImported={handleImported}
            onSwitchToManual={handleOpenAdd}
          />
          <ItchGameFormModal
            open={formOpen}
            onOpenChange={setFormOpen}
            editingGame={editingGame}
            onSaved={handleSaved}
          />
          <AlertDialog
            open={deletingGame !== null}
            onOpenChange={(open) => {
              if (!open && !deleting) setDeletingGame(null)
            }}
          >
            <AlertDialogContent className="rounded-2xl border-border">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-xl font-extrabold text-foreground">
                  Remove shipped game?
                </AlertDialogTitle>
                <AlertDialogDescription className="text-base text-muted-foreground">
                  {deletingGame
                    ? `Remove "${deletingGame.title}" from your GameJamCrew profile? This does not affect your game on itch.io.`
                    : "Remove this game from your profile?"}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2">
                <AlertDialogCancel disabled={deleting} className="min-h-11 rounded-xl text-base font-bold">
                  Cancel
                </AlertDialogCancel>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-11 gap-2 rounded-xl text-base font-bold"
                >
                  {deleting ? (
                    <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                  ) : (
                    <Trash2 className="size-4" aria-hidden />
                  )}
                  {deleting ? "Removing…" : "Remove"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}
    </section>
  )
}
