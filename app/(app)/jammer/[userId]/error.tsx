"use client"

import Link from "next/link"
import { ACC_BTN, ACC_BTN_PRIMARY, AccountState } from "@/components/account/account-v4"
import { MainRegion } from "@/components/main-region"

/** INT-5: error state of the jammer profile (v4 "Profile unavailable"). */
export default function JammerProfileError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <MainRegion className="mx-auto w-full max-w-3xl flex-1 px-4 pb-12 pt-24">
      <h1 className="sr-only">Profile unavailable</h1>
      <AccountState
        kind="error"
        title="Profile unavailable"
        actions={
          <>
            <button type="button" className={ACC_BTN_PRIMARY} onClick={() => reset()}>
              Try again
            </button>
            <Link href="/teams?tab=jammers" className={ACC_BTN}>
              Browse jammers
            </Link>
          </>
        }
      >
        We could not load this profile. Check your connection and try again.
      </AccountState>
    </MainRegion>
  )
}
