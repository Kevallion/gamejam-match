"use client"

import { useEffect } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { COMPOSE_AVAILABILITY_HREF, dashboardHref, editAvailabilityHref } from "@/components/app-shell/nav-config"
import type { KudosCounts } from "@/lib/kudos"
import { TagLabel } from "@/components/tag-icon"
import { formatAvailabilityLabel } from "@/lib/listing-dates"
import { cn } from "@/lib/utils"
import {
  ACC_BTN,
  ACC_BTN_DANGER,
  ACC_BTN_PRIMARY,
  AccountCard,
  AccountPageHead,
  AccountSkeleton,
  AccountState,
} from "@/components/account/account-v4"

/** INT-5: My posts v4 — active availability posts with Renew / Edit / Close, and a "Post availability" aside. */

type AvailabilityPost = {
  id: string
  availability: string
  expires_at: string
  username?: string | null
  role?: string | null
  experience?: string | null
  engine?: string | null
  language?: string | null
  avatar_url?: string | null
  jam?: { id: string; title: string | null; url: string | null } | null
  kudosCounts?: KudosCounts | null
}

const QUOTA = 3

function daysUntil(expiresAt: string): number {
  const diff = new Date(expiresAt).getTime() - Date.now()
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)))
}

function kudosTotal(counts?: KudosCounts | null): number {
  if (!counts) return 0
  return Object.values(counts).reduce<number>((sum, n) => sum + (typeof n === "number" ? n : 0), 0)
}

// The post form (date picker, selects) only shows in compose / edit mode; fetched on idle otherwise.
const loadAvailabilityForm = () => import("@/components/availability-form")
const AvailabilityForm = dynamic(() => loadAvailabilityForm().then((m) => m.AvailabilityForm))

export type MyPostsV4Props = {
  posts: AvailabilityPost[]
  loading: boolean
  loadError: boolean
  onRetry: () => void
  renewingPostId: string | null
  onRenewPost: (postId: string) => void
  onDeletePost: (postId: string) => void
  onPostsChanged?: () => void
}

export function MyPostsV4({ posts, loading, loadError, onRetry, renewingPostId, onRenewPost, onDeletePost, onPostsChanged }: MyPostsV4Props) {
  const searchParams = useSearchParams()
  useEffect(() => {
    if (typeof window.requestIdleCallback !== "function") {
      const timer = window.setTimeout(() => void loadAvailabilityForm(), 200)
      return () => window.clearTimeout(timer)
    }
    const handle = window.requestIdleCallback(() => void loadAvailabilityForm(), { timeout: 2000 })
    return () => window.cancelIdleCallback(handle)
  }, [])
  const composing = searchParams.get("new") === "1"
  const editId = searchParams.get("edit")
  const postToEdit = editId ? posts.find((post) => post.id === editId) : undefined
  const atQuota = posts.length >= QUOTA
  const listHref = dashboardHref("availability")

  if (!loading && !loadError && (postToEdit || (composing && !atQuota))) {
    return (
      <div className="mx-auto min-w-0 max-w-3xl">
        <AccountPageHead
          title={postToEdit ? "Edit post" : "Post availability"}
          sub="What you can do, and for which jam."
          actions={
            <Link href={listHref} className={ACC_BTN}>
              Back to my posts
            </Link>
          }
        />
        <AvailabilityForm initialPost={postToEdit} onUpdated={onPostsChanged} />
      </div>
    )
  }

  return (
    <div className="mx-auto min-w-0 max-w-7xl">
      <AccountPageHead title="My posts" sub="Your availability posts: what you can do, and for which jam." />
      {loadError ? (
        <AccountState
          kind="error"
          title="Posts unavailable"
          actions={
            <button type="button" className={ACC_BTN_PRIMARY} onClick={onRetry}>
              Try again
            </button>
          }
        >
          We could not load your posts. Check your connection and try again.
        </AccountState>
      ) : loading ? (
        <AccountSkeleton rows={3} label="Loading posts" />
      ) : posts.length === 0 ? (
        <AccountState
          kind="empty"
          title="No availability posts yet"
          actions={
            <Link href={COMPOSE_AVAILABILITY_HREF} className={ACC_BTN_PRIMARY}>
              Post availability
            </Link>
          }
        >
          Tell captains what you can do and for which jam. They can then invite you straight to their squad.
        </AccountState>
      ) : (
        <div className="grid min-w-0 gap-6 min-[901px]:grid-cols-12 min-[901px]:items-start">
          <AccountCard title="Active" headingId="posts-active" meta={`${posts.length} of ${QUOTA}`} className="min-[901px]:col-span-8">
            <ul className="flex min-w-0 flex-col gap-3" aria-labelledby="posts-active">
              {posts.map((post) => {
                const renewing = renewingPostId === post.id
                const days = daysUntil(post.expires_at)
                const kudos = kudosTotal(post.kudosCounts)
                const facts = [post.experience, post.engine, post.language].filter((v): v is string => Boolean(v?.trim()))
                return (
                  <li key={post.id} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-background/40 p-4">
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                      <h3 className="min-w-0 text-lg font-extrabold text-foreground [overflow-wrap:anywhere]">{post.jam?.title?.trim() || "Any jam"}</h3>
                      <span
                        className={cn(
                          "inline-flex min-h-8 shrink-0 items-center rounded-full border px-3 text-base font-bold",
                          days <= 3 ? "border-peach/50 text-peach" : "border-border text-muted-foreground",
                        )}
                      >
                        {days === 0 ? "Expires today" : `Expires in ${days} d`}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      {post.role ? <TagLabel kind="role" value={post.role} size="sm" wrap /> : null}
                      {facts.length > 0 ? <span className="min-w-0 text-base text-muted-foreground [overflow-wrap:anywhere]">{facts.join(" · ")}</span> : null}
                    </div>
                    <p className="text-base text-foreground">
                      {formatAvailabilityLabel(post.availability)}
                      {kudos > 0 ? <span className="text-muted-foreground"> · {kudos} kudos</span> : null}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={ACC_BTN_PRIMARY} disabled={renewing} onClick={() => onRenewPost(post.id)}>
                        {renewing ? "Renewing…" : "Renew"}
                      </button>
                      <Link href={editAvailabilityHref(post.id)} className={ACC_BTN}>
                        Edit
                      </Link>
                      <button type="button" className={ACC_BTN_DANGER} disabled={renewing} onClick={() => onDeletePost(post.id)}>
                        Close post
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </AccountCard>
          <AccountCard as="aside" title="Post availability" headingId="posts-new" className="min-[901px]:col-span-4">
            <p className="text-base text-muted-foreground">
              {atQuota
                ? "You have 3 active posts, the maximum. Renew or close one before posting another."
                : `${QUOTA - posts.length} of ${QUOTA} slots left. Renew a post to keep it visible.`}
            </p>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${posts.length} of ${QUOTA} active posts`}>
              <div className="h-full rounded-full bg-teal" style={{ width: `${Math.min(100, (posts.length / QUOTA) * 100)}%` }} />
            </div>
            {atQuota ? null : (
              <Link href={COMPOSE_AVAILABILITY_HREF} className={ACC_BTN_PRIMARY}>
                Post availability
              </Link>
            )}
          </AccountCard>
        </div>
      )}
    </div>
  )
}
