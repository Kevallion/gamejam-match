"use client"

import { useEffect, useState } from "react"
import { Check, CircleAlert, LoaderCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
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

export function ProfileAvatarPicker({
  currentAvatarUrl,
  displayName,
  loadOptions,
  saveChoice,
  providerPhoto: providerPhotoProp,
  onSaved,
}: ProfileAvatarPickerProps) {
  const [options, setOptions] = useState<ProfileAvatarOption[]>(() =>
    loadOptions ? [] : listProfileAvatarOptions(),
  )
  const [providerPhoto, setProviderPhoto] = useState<ProviderPhoto | null>(providerPhotoProp ?? null)
  const [selectedUrl, setSelectedUrl] = useState(currentAvatarUrl?.trim() || "")
  const [, setSavedUrl] = useState(currentAvatarUrl?.trim() || "")
  const [status, setStatus] = useState<"idle" | "pending" | "success" | "error">("idle")
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const incomingUrl = currentAvatarUrl?.trim() || ""
  const [prevIncomingUrl, setPrevIncomingUrl] = useState(incomingUrl)
  if (incomingUrl !== prevIncomingUrl) {
    setPrevIncomingUrl(incomingUrl)
    setSelectedUrl(incomingUrl)
    setSavedUrl(incomingUrl)
  }
  const [prevProviderPhotoProp, setPrevProviderPhotoProp] = useState(providerPhotoProp)
  if (providerPhotoProp !== undefined && providerPhotoProp !== prevProviderPhotoProp) {
    setPrevProviderPhotoProp(providerPhotoProp)
    setProviderPhoto(providerPhotoProp)
  }

  useEffect(() => {
    let cancelled = false

    const load = async () => {
      try {
        const result = loadOptions ? await loadOptions() : await getProfileAvatarOptions()
        if (cancelled) return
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
        setLoadError(error instanceof Error ? error.message : "Could not load avatars.")
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [loadOptions, providerPhotoProp])

  const persist = async (source: "gallery" | "provider", galleryUrl?: string) => {
    setStatus("pending")
    setStatusMessage("Saving avatar…")
    try {
      const save = saveChoice ?? saveProfileAvatarChoice
      const result =
        source === "provider"
          ? await save({ kind: "provider" })
          : await save(galleryUrl ?? "")
      if (!result.success) {
        setStatus("error")
        setStatusMessage(result.error || "Could not save this avatar.")
        return
      }
      setSavedUrl(result.avatarUrl)
      setSelectedUrl(result.avatarUrl)
      setStatus("success")
      setStatusMessage("Avatar saved.")
      onSaved?.(result.avatarUrl)
    } catch (error) {
      setStatus("error")
      setStatusMessage(error instanceof Error ? error.message : "Could not save this avatar.")
    }
  }

  const chooseGallery = (url: string) => {
    setSelectedUrl(url)
    setStatus("idle")
    setStatusMessage(null)
    void persist("gallery", url)
  }

  const chooseProvider = () => {
    if (providerPhoto) setSelectedUrl(providerPhoto.url)
    setStatus("idle")
    setStatusMessage(null)
    void persist("provider")
  }

  const fallbackName = displayName?.trim() || "Jammer"

  return (
    <section aria-labelledby="profile-avatar-picker-title" className="flex min-w-0 flex-col gap-3">
      <div>
        <h3 id="profile-avatar-picker-title" className="text-base font-semibold text-foreground">
          Choose an avatar
        </h3>
        <p className="mt-1 text-base text-muted-foreground">
          Pick a gallery avatar, or use your Discord or Google photo when it is available.
        </p>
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
          className="h-11 min-w-0 justify-start gap-3 rounded-xl text-base"
          disabled={status === "pending"}
          aria-pressed={selectedUrl === providerPhoto.url}
          onClick={chooseProvider}
        >
          <UserAvatar src={providerPhoto.url} fallbackName={fallbackName} size="xs" className="size-8" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{providerLabel(providerPhoto.provider)}</span>
          {selectedUrl === providerPhoto.url ? <Check className="ml-auto size-4 shrink-0" aria-hidden /> : null}
        </Button>
      ) : null}

      <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
        {providerPhoto ? (
          <button
            type="button"
            aria-label={providerLabel(providerPhoto.provider)}
            aria-pressed={selectedUrl === providerPhoto.url}
            disabled={status === "pending"}
            onClick={chooseProvider}
            className={cn(
              "relative flex min-h-11 min-w-11 flex-col items-center gap-2 rounded-xl p-1",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              selectedUrl === providerPhoto.url
                ? "ring-2 ring-foreground ring-offset-2 ring-offset-background"
                : "ring-1 ring-border/60",
            )}
          >
            <UserAvatar src={providerPhoto.url} fallbackName={fallbackName} size="md" className="size-11" />
            {selectedUrl === providerPhoto.url ? (
              <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-foreground text-background">
                <Check className="size-3" aria-hidden />
                <span className="sr-only">Selected</span>
              </span>
            ) : null}
          </button>
        ) : null}

        {options.map((option) => {
          const selected = selectedUrl === option.url
          return (
            <button
              key={option.id}
              type="button"
              aria-label={`Choose gallery avatar ${option.id}`}
              aria-pressed={selected}
              disabled={status === "pending"}
              onClick={() => chooseGallery(option.url)}
              className={cn(
                "relative flex min-h-11 min-w-11 items-center justify-center rounded-xl p-1",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                selected ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : "ring-1 ring-border/60",
              )}
            >
              <UserAvatar src={option.url} fallbackName={fallbackName} size="md" className="size-11" />
              {selected ? (
                <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-foreground text-background">
                  <Check className="size-3" aria-hidden />
                  <span className="sr-only">Selected</span>
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      <div aria-live="polite" className="min-h-6 text-base">
        {status === "pending" ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            <span>{statusMessage}</span>
          </p>
        ) : null}
        {status === "success" ? <p className="text-success">{statusMessage}</p> : null}
        {status === "error" ? (
          <p role="alert" className="flex items-center gap-2 text-destructive">
            <CircleAlert className="size-4 shrink-0" aria-hidden />
            <span>{statusMessage}</span>
          </p>
        ) : null}
      </div>
    </section>
  )
}
