"use client"

import { useEffect, useState, type FormEvent } from "react"
import { Download, LoaderCircle } from "lucide-react"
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
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  importItchGame,
  previewItchGameUrl,
  updateItchGame,
} from "@/app/actions/itch-games-actions"
import type { ProfileItchGame } from "@/lib/itch-games-schema"

export type ItchGameFormModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingGame: ProfileItchGame | null
  onSaved: (game: ProfileItchGame, mode: "create" | "edit") => void
}

const INPUT_CLASS = "min-h-11 w-full rounded-xl border-border bg-background text-base text-foreground"

function parseOptionalYear(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  if (!Number.isInteger(num)) return null
  return num
}

export function ItchGameFormModal({
  open,
  onOpenChange,
  editingGame,
  onSaved,
}: ItchGameFormModalProps) {
  const isEdit = editingGame !== null

  const [itchUrl, setItchUrl] = useState("")
  const [title, setTitle] = useState("")
  const [summary, setSummary] = useState("")
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null)
  const [engine, setEngine] = useState("")
  const [role, setRole] = useState("")
  const [jamName, setJamName] = useState("")
  const [publishedYear, setPublishedYear] = useState("")
  const [skipFetch, setSkipFetch] = useState(false)

  const [previewing, setPreviewing] = useState(false)
  const [previewWarning, setPreviewWarning] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setFormError(null)
    setFieldErrors({})
    setPreviewWarning(null)
    if (editingGame) {
      setItchUrl(editingGame.itch_url)
      setTitle(editingGame.title)
      setSummary(editingGame.summary ?? "")
      setThumbnailUrl(editingGame.thumbnail_url ?? null)
      setEngine(editingGame.engine ?? "")
      setRole(editingGame.role ?? "")
      setJamName(editingGame.jam_name ?? "")
      setPublishedYear(editingGame.published_year ? String(editingGame.published_year) : "")
      setSkipFetch(false)
    } else {
      setItchUrl("")
      setTitle("")
      setSummary("")
      setThumbnailUrl(null)
      setEngine("")
      setRole("")
      setJamName("")
      setPublishedYear("")
      setSkipFetch(false)
    }
  }, [open, editingGame])

  const handleFetchPreview = async () => {
    const trimmed = itchUrl.trim()
    if (!trimmed || previewing) return
    setPreviewing(true)
    setFormError(null)
    setPreviewWarning(null)
    setFieldErrors({})

    try {
      const result = await previewItchGameUrl(trimmed)
      if (!result.success) {
        setFieldErrors({ itchUrl: result.error })
        return
      }
      setItchUrl(result.canonicalUrl)
      if (result.metadata.title) setTitle(result.metadata.title)
      if (result.metadata.summary) setSummary(result.metadata.summary)
      if (result.metadata.thumbnailUrl) setThumbnailUrl(result.metadata.thumbnailUrl)

      if (result.status !== "ok") {
        setSkipFetch(true)
        setPreviewWarning(
          result.warning ??
            "itch.io did not return metadata right now. You can fill in the title and details manually below.",
        )
      } else {
        setSkipFetch(true)
        toast.success("Game details loaded")
      }
    } catch {
      setSkipFetch(true)
      setPreviewWarning("Could not fetch details from itch.io. You can enter the title manually below.")
    } finally {
      setPreviewing(false)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return

    const yearRaw = publishedYear.trim()
    const parsedYear = parseOptionalYear(yearRaw)
    if (yearRaw && (parsedYear === null || parsedYear < 1990 || parsedYear > 2100)) {
      setFieldErrors({ publishedYear: "Enter a valid year between 1990 and 2100." })
      return
    }

    setSaving(true)
    setFormError(null)
    setFieldErrors({})

    try {
      if (isEdit && editingGame) {
        const result = await updateItchGame({
          id: editingGame.id,
          title: title.trim(),
          summary: summary.trim() || null,
          engine: engine.trim() || null,
          role: role.trim() || null,
          jamName: jamName.trim() || null,
          publishedYear: parsedYear,
        })
        if (!result.success) {
          setFormError(result.error)
          if (result.fieldErrors) setFieldErrors(result.fieldErrors)
          return
        }
        onSaved(result.game, "edit")
        toast.success("Game updated")
        onOpenChange(false)
      } else {
        const result = await importItchGame({
          itchUrl: itchUrl.trim(),
          title: title.trim() || undefined,
          summary: summary.trim() || undefined,
          thumbnailUrl: thumbnailUrl ?? undefined,
          engine: engine.trim() || undefined,
          role: role.trim() || undefined,
          jamName: jamName.trim() || undefined,
          publishedYear: parsedYear,
          skipFetch: skipFetch || Boolean(title.trim()),
        })
        if (!result.success) {
          setFormError(result.error)
          if (result.fieldErrors) setFieldErrors(result.fieldErrors)
          return
        }
        onSaved(result.game, "create")
        toast.success("Game added to your profile", {
          description: result.warning,
        })
        onOpenChange(false)
      }
    } catch {
      setFormError("Something went wrong while saving. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!saving) onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="max-w-lg rounded-2xl border-border p-0">
        <DialogHeader className="border-b border-border px-6 pt-6 pb-4">
          <DialogTitle className="text-xl font-extrabold text-foreground">
            {isEdit ? "Edit shipped game" : "Add an itch.io game"}
          </DialogTitle>
          <DialogDescription className="text-base text-muted-foreground">
            {isEdit
              ? "Update the title or jam context shown on your profile."
              : "Paste an itch.io game URL to fetch its details, or fill them in manually."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col">
          <div className="max-h-[65dvh] space-y-4 overflow-y-auto px-6 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="itch-game-url" className="text-base font-bold text-foreground">
                itch.io game URL
              </Label>
              {isEdit ? (
                <p
                  id="itch-game-url"
                  className="rounded-xl border border-border bg-muted/50 px-3 py-2.5 text-base text-muted-foreground [overflow-wrap:anywhere]"
                >
                  {itchUrl}
                </p>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="itch-game-url"
                    type="url"
                    inputMode="url"
                    required
                    placeholder="https://creator.itch.io/my-game"
                    value={itchUrl}
                    onChange={(e) => {
                      setItchUrl(e.target.value)
                      setSkipFetch(false)
                    }}
                    className={INPUT_CLASS}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={previewing || !itchUrl.trim()}
                    onClick={() => void handleFetchPreview()}
                    className="min-h-11 shrink-0 gap-2 rounded-xl text-base font-bold motion-reduce:transition-none"
                  >
                    {previewing ? (
                      <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                    ) : (
                      <Download className="size-4" aria-hidden />
                    )}
                    {previewing ? "Fetching…" : "Fetch details"}
                  </Button>
                </div>
              )}
              {fieldErrors.itchUrl ? (
                <p role="alert" className="text-base font-medium text-destructive">
                  {fieldErrors.itchUrl}
                </p>
              ) : null}
              {previewWarning ? (
                <p role="status" className="text-base text-muted-foreground">
                  {previewWarning}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="itch-game-title" className="text-base font-bold text-foreground">
                Game title {isEdit ? "" : "(optional if fetched)"}
              </Label>
              <Input
                id="itch-game-title"
                type="text"
                required={isEdit}
                maxLength={120}
                placeholder="e.g. Pixel Dash"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.title ? (
                <p role="alert" className="text-base font-medium text-destructive">
                  {fieldErrors.title}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="itch-game-summary" className="text-base font-bold text-foreground">
                Short summary
              </Label>
              <Textarea
                id="itch-game-summary"
                rows={2}
                maxLength={280}
                placeholder="One-line pitch or what you built for the jam"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="min-h-20 w-full rounded-xl border-border bg-background text-base text-foreground"
              />
              {fieldErrors.summary ? (
                <p role="alert" className="text-base font-medium text-destructive">
                  {fieldErrors.summary}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="itch-game-role" className="text-base font-bold text-foreground">
                  Your role
                </Label>
                <Input
                  id="itch-game-role"
                  type="text"
                  maxLength={60}
                  placeholder="e.g. Programmer, 2D Artist"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="itch-game-engine" className="text-base font-bold text-foreground">
                  Engine
                </Label>
                <Input
                  id="itch-game-engine"
                  type="text"
                  maxLength={40}
                  placeholder="e.g. Godot, Unity"
                  value={engine}
                  onChange={(e) => setEngine(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="itch-game-jam" className="text-base font-bold text-foreground">
                  Jam name
                </Label>
                <Input
                  id="itch-game-jam"
                  type="text"
                  maxLength={100}
                  placeholder="e.g. GMTK Game Jam"
                  value={jamName}
                  onChange={(e) => setJamName(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="itch-game-year" className="text-base font-bold text-foreground">
                  Year
                </Label>
                <Input
                  id="itch-game-year"
                  type="number"
                  inputMode="numeric"
                  min={1990}
                  max={2100}
                  placeholder="2026"
                  value={publishedYear}
                  onChange={(e) => setPublishedYear(e.target.value)}
                  className={INPUT_CLASS}
                />
                {fieldErrors.publishedYear ? (
                  <p role="alert" className="text-base font-medium text-destructive">
                    {fieldErrors.publishedYear}
                  </p>
                ) : null}
              </div>
            </div>

            {formError ? (
              <p role="alert" className="text-base font-medium text-destructive">
                {formError}
              </p>
            ) : null}
          </div>

          <DialogFooter className="gap-2 border-t border-border px-6 py-4">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
              className="min-h-11 rounded-xl text-base font-bold"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="min-h-11 gap-2 rounded-xl bg-teal text-base font-extrabold text-teal-foreground hover:bg-teal/90"
            >
              {saving ? (
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
              ) : null}
              {saving ? "Saving…" : isEdit ? "Save changes" : "Add game"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
