"use client"

import { useCallback, useEffect, useState } from "react"
import { ExternalLink, Link2, LoaderCircle, Unlink } from "lucide-react"
import { toast } from "sonner"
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
import { toSafeExternalUrl } from "@/lib/safe-url"
import { buildItchOAuthStartUrl, getItchOAuthErrorMessage } from "@/lib/itch-oauth-errors"

type ItchConnectionInfo = {
  userId: string
  itchUserId: number
  itchUsername: string
  itchDisplayName: string | null
  itchProfileUrl: string | null
  itchCoverUrl: string | null
  scopes: string[]
  connectedAt: string
  lastSyncedAt: string | null
}

type ItchStatusResponse = {
  connected: boolean
  canUnlink: boolean
  connection: ItchConnectionInfo | null
  code?: string
  error?: string
}

const RETURN_TO_SETTINGS = "/dashboard?tab=settings#settings-account"

function formatShortDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

export function ItchConnectionSection() {
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<ItchStatusResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [unlinking, setUnlinking] = useState(false)
  const [unlinkError, setUnlinkError] = useState<string | null>(null)
  const [showUnlinkDialog, setShowUnlinkDialog] = useState(false)

  const fetchStatus = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const response = await fetch("/api/auth/itch/status", {
        method: "GET",
        cache: "no-store",
      })
      const data = (await response.json().catch(() => null)) as ItchStatusResponse | null
      if (!response.ok || !data) {
        const mapped = getItchOAuthErrorMessage(data?.code)
        setLoadError(data?.error ?? mapped.description)
        setStatus(null)
        return
      }
      setStatus(data)
    } catch {
      setLoadError("Could not check your itch.io connection status right now.")
      setStatus(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchStatus()
  }, [fetchStatus])

  const handleConnect = () => {
    window.location.assign(buildItchOAuthStartUrl("link", RETURN_TO_SETTINGS))
  }

  const handleConfirmUnlink = async () => {
    if (unlinking) return
    setUnlinking(true)
    setUnlinkError(null)
    try {
      const response = await fetch("/api/auth/itch/unlink", {
        method: "POST",
      })
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; code?: string; error?: string }
        | null

      if (!response.ok || !data?.ok) {
        const mapped = getItchOAuthErrorMessage(data?.code)
        const message = data?.code === "LAST_LOGIN_METHOD" ? mapped.description : (data?.error ?? mapped.description)
        setUnlinkError(message)
        toast.error(mapped.title, { description: message })
        setShowUnlinkDialog(false)
        return
      }

      setShowUnlinkDialog(false)
      setStatus({ connected: false, canUnlink: true, connection: null })
      toast.success("itch.io unlinked", {
        description: "Your itch.io token has been revoked and removed.",
      })
    } catch {
      const message = "Could not unlink itch.io right now. Please try again."
      setUnlinkError(message)
      toast.error("Unlink failed", { description: message })
      setShowUnlinkDialog(false)
    } finally {
      setUnlinking(false)
    }
  }

  const connection = status?.connection ?? null
  const isConnected = Boolean(status?.connected && connection)
  const canUnlink = status?.canUnlink ?? false
  const safeProfileUrl = toSafeExternalUrl(connection?.itchProfileUrl)
  const lastSyncedLabel = formatShortDate(connection?.lastSyncedAt)

  return (
    <div id="settings-itch" className="scroll-mt-32 space-y-2 lg:scroll-mt-24">
      <p className="text-base font-bold text-muted-foreground">Connected accounts</p>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-background/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
            <span
              className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-[#FA5C5C]"
              aria-hidden
            >
              <ItchIoIcon className="size-5" />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="text-base font-bold text-foreground">itch.io</p>
                {loading ? (
                  <span className="inline-flex items-center gap-1.5 text-base text-muted-foreground">
                    <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                    Checking…
                  </span>
                ) : isConnected ? (
                  <span className="inline-flex items-center gap-1.5 text-base font-bold text-teal">
                    <span className="size-2 rounded-full bg-teal" aria-hidden />
                    Connected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-base text-muted-foreground">
                    <span className="size-2 rounded-full bg-muted-foreground/50" aria-hidden />
                    Not connected
                  </span>
                )}
              </div>

              {loading ? (
                <p className="text-base text-muted-foreground">
                  Sign in with itch.io and import shipped games to your profile.
                </p>
              ) : isConnected && connection ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-muted-foreground">
                  {safeProfileUrl ? (
                    <a
                      href={safeProfileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-foreground underline-offset-4 hover:text-teal hover:underline"
                    >
                      <span>@{connection.itchUsername}</span>
                      <ExternalLink className="size-4 shrink-0" aria-hidden />
                      <span className="sr-only"> (opens itch.io profile in a new tab)</span>
                    </a>
                  ) : (
                    <span className="font-bold text-foreground">@{connection.itchUsername}</span>
                  )}
                  {lastSyncedLabel ? <span>Last synced {lastSyncedLabel}</span> : null}
                </div>
              ) : (
                <p className="mt-0.5 text-base text-muted-foreground">
                  Link your itch.io account to import your shipped games onto your profile.
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {loading ? null : isConnected ? (
              <Button
                type="button"
                variant="outline"
                disabled={unlinking || !canUnlink}
                onClick={() => setShowUnlinkDialog(true)}
                className="min-h-11 gap-2 rounded-xl text-base font-bold motion-reduce:transition-none"
              >
                {unlinking ? (
                  <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                ) : (
                  <Unlink className="size-4" aria-hidden />
                )}
                Unlink itch.io
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={handleConnect}
                className="min-h-11 gap-2 rounded-xl text-base font-bold motion-reduce:transition-none"
              >
                <Link2 className="size-4" aria-hidden />
                Connect itch.io
              </Button>
            )}
          </div>
        </div>

        {isConnected && !canUnlink ? (
          <p role="note" className="text-base text-muted-foreground">
            itch.io is your only sign-in method on this account, so unlinking is disabled to prevent locking you out.
          </p>
        ) : null}

        {loadError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-base text-destructive" role="alert">
            <span>{loadError}</span>
            <Button
              type="button"
              variant="ghost"
              onClick={() => void fetchStatus()}
              className="min-h-11 rounded-xl px-3 text-base font-bold text-teal"
            >
              Retry
            </Button>
          </div>
        ) : null}

        {unlinkError ? (
          <p role="alert" className="text-base font-medium text-destructive">
            {unlinkError}
          </p>
        ) : null}
      </div>

      <AlertDialog
        open={showUnlinkDialog}
        onOpenChange={(open) => {
          if (!unlinking) setShowUnlinkDialog(open)
        }}
      >
        <AlertDialogContent className="rounded-2xl border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-extrabold text-foreground">
              Unlink itch.io account?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base text-muted-foreground">
              We will revoke your itch.io access token and permanently delete the stored connection. Games you already
              imported remain on your profile until you remove them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel disabled={unlinking} className="min-h-11 rounded-xl text-base font-bold">
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={unlinking}
              onClick={() => void handleConfirmUnlink()}
              className="min-h-11 gap-2 rounded-xl text-base font-bold"
            >
              {unlinking ? (
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
              ) : (
                <Unlink className="size-4" aria-hidden />
              )}
              {unlinking ? "Unlinking…" : "Unlink itch.io"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
