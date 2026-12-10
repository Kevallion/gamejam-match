"use client"

import { useEffect, useState } from "react"
import { Check, CircleAlert, LoaderCircle, Pencil } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { UserAvatar } from "@/components/user-avatar"
import {
  getProfileAvatarOptions,
  saveProfileAvatarChoice,
  type GetProfileAvatarOptionsResult,
  type ProviderAvatarInfo,
  type SaveProfileAvatarChoiceInput,
  type SaveProfileAvatarChoiceResult,
} from "@/app/actions/profile-avatar-actions"
import { listProfileAvatarOptions, type ProfileAvatarOption } from "@/lib/avatar-gallery"
import { cn } from "@/lib/utils"

export type ProviderPhoto = {
  url: string
  provider: "discord" | "google"
}

type SaveFn = (choice: SaveProfileAvatarChoiceInput) => Promise<SaveProfileAvatarChoiceResult>
type LoadFn = () => Promise<GetProfileAvatarOptionsResult>

type ProfileAvatarPickerProps = {
  currentAvatarUrl?: string | null
  displayName?: string | null
  /** Fixture override: skip the session action. */
  loadOptions?: LoadFn
  /** Fixture override: skip the real save action (no database write). */
  saveChoice?: SaveFn
  /** Fixture override for the provider photo option. */
  providerPhoto?: ProviderPhoto | null
  onSaved?: (avatarUrl: string) => void
  /** Open the dialog on first render (fixtures and captures only). */
  defaultOpen?: boolean
  /** Classes of the avatar image inside the trigger (size and radius). */
  avatarClassName?: string
}

function providerLabel(provider: "discord" | "google"): string {
  return provider === "discord" ? "Use my Discord photo" : "Use my Google photo"
}

function providerFromInfo(info: ProviderAvatarInfo | undefined): ProviderPhoto | null {
  if (!info?.available || !info.url) return null
  if (info.provider === "discord" || info.provider === "google") {
    return { url: info.url, provider: info.provider }
  }
  return null
}

function SelectedBadge() {
  return (
    <span className="absolute -right-1 -top-1 flex size-6 items-center justify-center rounded-full bg-foreground text-background">
      <Check className="size-4" aria-hidden />
      <span className="sr-only">Selected</span>
    </span>
  )
}

/**
 * Profile photo: the photo itself is the button (pencil badge, "Edit" overlay on hover and focus).
 * It opens a dialog (full screen below sm) with the avatar gallery, the Discord / Google photo when
 * available, a live preview and Save / Cancel. Saving reuses saveProfileAvatarChoice: no new backend.
 */
export function ProfileAvatarPicker({
  currentAvatarUrl,
  displayName,
  loadOptions,
  saveChoice,
  providerPhoto: providerPhotoProp,
  onSaved,
  defaultOpen = false,
  avatarClassName,
}: ProfileAvatarPickerProps) {
  const [open, setOpen] = useState(defaultOpen)
  const [options, setOptions] = useState<ProfileAvatarOption[]>(() =>
    loadOptions ? [] : listProfileAvatarOptions(),
  )
  const [providerPhoto, setProviderPhoto] = useState<ProviderPhoto | null>(providerPhotoProp ?? null)
  const incomingUrl = currentAvatarUrl?.trim() || ""
  const [draftUrl, setDraftUrl] = useState(incomingUrl)
  const [status, setStatus] = useState<"idle" | "pending" | "error">("idle")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [prevProviderPhotoProp, setPrevProviderPhotoProp] = useState(providerPhotoProp)
  if (providerPhotoProp !== undefined && providerPhotoProp !== prevProviderPhotoProp) {
    setPrevProviderPhotoProp(providerPhotoProp)
    setProviderPhoto(providerPhotoProp)
  }

  // Gallery and provider photo are read once, the first time the dialog opens.
  useEffect(() => {
    if (!open || loaded) return
    let cancelled = false
    const load = async () => {
      try {
        const result = loadOptions ? await loadOptions() : await getProfileAvatarOptions()
        if (cancelled) return
        setLoaded(true)
        if (!result.success) {
          setLoadError(result.error)
          return
        }
        setOptions(result.options)
        setLoadError(null)
        const fromApi = providerFromInfo(result.providerAvatar)
        if (fromApi) {
          setProviderPhoto(fromApi)
          return
        }
        if (providerPhotoProp !== undefined) return
        setProviderPhoto(null)
      } catch (error) {
        if (cancelled) return
        setLoaded(true)
        setLoadError(error instanceof Error ? error.message : "Could not load avatars.")
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [open, loaded, loadOptions, providerPhotoProp])

  const handleOpenChange = (next: boolean) => {
    if (status === "pending") return
    setOpen(next)
    // Cancel, Esc, outside click and the close button all drop the unsaved choice.
    setDraftUrl(incomingUrl)
    setStatus("idle")
    setErrorMessage(null)
  }

  const fallbackName = displayName?.trim() || "Jammer"
  const unchanged = draftUrl === incomingUrl
  const draftIsProvider = providerPhoto != null && draftUrl === providerPhoto.url

  const save = async () => {
    if (unchanged || !draftUrl) return
    setStatus("pending")
    setErrorMessage(null)
    try {
      const persist = saveChoice ?? saveProfileAvatarChoice
      const result = draftIsProvider ? await persist({ kind: "provider" }) : await persist(draftUrl)
      if (!result.success) {
        setStatus("error")
        setErrorMessage(result.error || "Could not save this avatar.")
        return
      }
      setStatus("idle")
      setOpen(false)
      setDraftUrl(result.avatarUrl)
      onSaved?.(result.avatarUrl)
      toast.success("Avatar saved.")
    } catch (error) {
      setStatus("error")
      setErrorMessage(error instanceof Error ? error.message : "Could not save this avatar.")
    }
  }

  const choose = (url: string) => {
    setDraftUrl(url)
    setStatus("idle")
    setErrorMessage(null)
  }

  const tile = (selected: boolean) =>
    cn(
      "relative flex size-14 min-h-14 min-w-14 shrink-0 items-center justify-center rounded-xl p-1 outline-none",
      "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      "disabled:opacity-60",
      selected ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : "ring-1 ring-border/60 hover:ring-foreground/50",
    )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Change profile photo"
          className="group relative block min-h-11 min-w-11 shrink-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <UserAvatar
            src={incomingUrl || null}
            fallbackName={fallbackName}
            size="lg"
            className={cn("size-20 rounded-2xl ring-2 ring-border", avatarClassName)}
          />
          <span
            aria-hidden
            className="absolute inset-0 flex items-center justify-center gap-1 rounded-2xl bg-background/80 text-base font-semibold text-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
          >
            <Pencil className="size-4" aria-hidden />
            Edit
          </span>
          <span
            aria-hidden
            className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full border border-border bg-card text-foreground group-hover:opacity-0 group-focus-visible:opacity-0"
          >
            <Pencil className="size-4" aria-hidden />
          </span>
        </button>
      </DialogTrigger>

      <DialogContent
        data-mobile-fullscreen
        className="top-0 left-0 h-[100dvh] max-h-none w-screen max-w-none translate-x-0 translate-y-0 rounded-none border-0 p-0 sm:top-[50%] sm:left-[50%] sm:h-auto sm:max-h-[min(44rem,calc(100dvh-2rem))] sm:w-full sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border"
      >
        <div className="flex min-h-full min-w-0 flex-col">
          <div className="flex min-w-0 shrink-0 flex-col gap-5 p-4 pt-14 sm:p-6 sm:pt-6">
            <div className="flex min-w-0 flex-col gap-1 pr-10">
              <DialogTitle className="text-xl leading-tight">Choose your profile photo</DialogTitle>
              <DialogDescription className="text-base">
                Pick a gallery avatar, or use your Discord or Google photo when it is available.
              </DialogDescription>
            </div>

            <div className="flex min-w-0 items-center gap-4 rounded-2xl border border-border bg-card p-3" aria-live="polite">
              <UserAvatar
                src={draftUrl || null}
                fallbackName={fallbackName}
                size="lg"
                className="size-20 shrink-0 rounded-2xl ring-2 ring-border"
              />
              <div className="min-w-0">
                <p className="text-base font-semibold text-foreground">Preview</p>
                <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
                  {unchanged ? "This is your current photo." : "This is how your photo will look once saved."}
                </p>
              </div>
            </div>

            {loadError ? (
              <p role="alert" className="flex items-center gap-2 text-base text-destructive">
                <CircleAlert className="size-4 shrink-0" aria-hidden />
                <span>{loadError}</span>
              </p>
            ) : null}

            {providerPhoto ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 min-h-11 min-w-0 shrink-0 justify-start gap-3 rounded-xl text-base"
                disabled={status === "pending"}
                aria-pressed={draftUrl === providerPhoto.url}
                onClick={() => choose(providerPhoto.url)}
              >
                <UserAvatar src={providerPhoto.url} fallbackName={fallbackName} size="xs" className="size-8" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{providerLabel(providerPhoto.provider)}</span>
                {draftUrl === providerPhoto.url ? <Check className="ml-auto size-4 shrink-0" aria-hidden /> : null}
              </Button>
            ) : null}

            <div role="group" aria-label="Gallery avatars" className="flex flex-wrap gap-3 p-1">
              {options.map((option) => {
                const selected = draftUrl === option.url
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-label={`Choose gallery avatar ${option.id}`}
                    aria-pressed={selected}
                    disabled={status === "pending"}
                    onClick={() => choose(option.url)}
                    className={tile(selected)}
                  >
                    <UserAvatar src={option.url} fallbackName={fallbackName} size="md" className="size-full" loading="eager" />
                    {selected ? <SelectedBadge /> : null}
                  </button>
                )
              })}
            </div>

            {status === "error" ? (
              <p role="alert" className="flex items-center gap-2 text-base text-destructive">
                <CircleAlert className="size-4 shrink-0" aria-hidden />
                <span>{errorMessage}</span>
              </p>
            ) : null}
          </div>

          <div className="sticky bottom-0 mt-auto flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-background p-4 sm:flex-row sm:justify-end sm:px-6">
            <DialogClose asChild>
              <Button type="button" variant="outline" className="h-11 min-h-11 rounded-xl text-base" disabled={status === "pending"}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              className="h-11 min-h-11 rounded-xl text-base"
              disabled={unchanged || !draftUrl || status === "pending"}
              onClick={() => void save()}
            >
              {status === "pending" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
              {status === "pending" ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
