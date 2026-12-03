import { toast } from "sonner"

/**
 * DS-29: one share flow for jammer and squad cards. Native share sheet when available,
 * otherwise (or when it is dismissed) copy "text url" to the clipboard, with a toast.
 */
export async function shareLink({
  title,
  text,
  url,
  failureMessage = "Could not copy link",
}: {
  title: string
  text: string
  url: string
  failureMessage?: string
}): Promise<void> {
  try {
    if (typeof navigator !== "undefined" && navigator.share) {
      await navigator.share({ title, text, url })
      toast.success("Shared!")
      return
    }
    throw new Error("Share not supported")
  } catch {
    try {
      await navigator.clipboard.writeText(`${text} ${url}`)
      toast.success("Link copied to clipboard!")
    } catch {
      toast.error(failureMessage)
    }
  }
}
