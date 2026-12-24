import { PublicOrAppNavbar } from "@/components/landing/public-header-v4"
import { LegalDocV4, type LegalSection } from "@/components/legal/legal-doc-v4"
import type { Metadata } from "next"
import { CookieSettingsButton } from "@/components/consent/cookie-settings-button"

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy policy for GameJamCrew - how we collect, use and protect your data on our Game Jam squad finder platform.",
  openGraph: {
    title: "Privacy Policy - GameJamCrew",
    description:
      "Privacy policy for GameJamCrew - how we collect, use and protect your data on our Game Jam squad finder platform.",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Privacy Policy - GameJamCrew",
    description:
      "Privacy policy for GameJamCrew - how we collect, use and protect your data on our Game Jam squad finder platform.",
  },
}

/** INT-6: v4 structure (one section at a time, table of contents). The text is unchanged. */
const SECTIONS: LegalSection[] = [
  {
      id: "data-controller",
      title: "Data controller",
      body: (
        <>
          <p className="leading-relaxed text-muted-foreground">
            GameJamCrew is a community platform for Game Jam squad matching.
            The processing of your personal data is carried out by the site
            editor. For any question relating to this policy, you can contact
            us via the contact details indicated in the Legal notices.
          </p>
        </>
      ),
    },
    {
      id: "data-we-collect",
      title: "Data we collect",
      body: (
        <>
          <p className="leading-relaxed text-muted-foreground">
            We collect only the data necessary for the proper functioning of
            the platform:
          </p>
          <ul className="mt-4 list-disc space-y-2 pl-6 text-muted-foreground">
            <li>
              <strong className="text-foreground">Account and sign-in:</strong>{" "}
              Authentication is handled by Supabase. You may sign in with Discord,
              Google, or itch.io OAuth, or with a magic link sent to your email.
              Depending on the provider, we may receive an account identifier,
              display name, avatar URL, and email address (itch.io sign-in does
              not collect your personal email address).
            </li>
            <li>
              <strong className="text-foreground">Public profile:</strong>{" "}
              Information you choose to add (for example username, bio, skills,
              default role and engine, languages, portfolio link, Discord
              username, experience level, and jam-related preferences) to be
              discoverable by other jammers.
            </li>
            <li>
              <strong className="text-foreground">Gamification:</strong>{" "}
              Progress data stored on your profile such as experience points,
              level, unlocked titles and badges, and related statistics used only
              to reward engagement on the platform.
            </li>
            <li>
              <strong className="text-foreground">Squads and recruiting:</strong>{" "}
              Content you publish when creating or managing a squad (name, game
              concept, roles sought, description, engine, language, Discord
              invite link when provided, jam association, dates).
            </li>
            <li>
              <strong className="text-foreground">Join requests and invitations:</strong>{" "}
              When you apply to a squad or receive or send an invitation, we store
              the request type, status, targeted role, and any message you attach,
              plus identifiers needed to connect the request to your account and
              the squad.
            </li>
            <li>
              <strong className="text-foreground">Squad chat:</strong>{" "}
              Messages you post in a squad&apos;s chat are stored so members can
              see the conversation history for that squad.
            </li>
            <li>
              <strong className="text-foreground">Private squad workspace:</strong>{" "}
              Tasks, notes, and shared links created in a squad workspace are
              stored privately for that squad&apos;s owner and members only.
              Workspace items are deleted automatically when the squad is
              deleted, and author or assignee references are cleared if an
              account is deleted.
            </li>
            <li>
              <strong className="text-foreground">Saved jams and reminders:</strong>{" "}
              When you bookmark a jam, we store its title, link, dates, your
              reminder preferences (7 days and 1 day before start), and the
              timestamps when reminders were sent to avoid duplicates. Removing
              a bookmark deletes it immediately, and all saved jams are deleted
              when you delete your account.
            </li>
            <li>
              <strong className="text-foreground">Availability posts:</strong>{" "}
              Optional listings when you advertise yourself as available for a jam,
              including role, engine, and similar fields you submit; these
              listings can expire automatically.
            </li>
            <li>
              <strong className="text-foreground">In-app notifications:</strong>{" "}
              We store notification records (type, message, link, read state) so
              you can see updates about applications, invitations, squad activity,
              and similar events in the product.
            </li>
            <li>
              <strong className="text-foreground">Optional browser push:</strong>{" "}
              If you enable push notifications, we store subscription data
              (endpoint and encryption keys) required for your browser to receive
              alerts. You can disable this at any time from your device or
              browser settings and we stop using that subscription once removed.
            </li>
            <li>
              <strong className="text-foreground">Transactional email:</strong>{" "}
              We send service-related emails (for example sign-in links, smart
              match alerts, application and invitation updates, team changes,
              and periodic alerts for new team chat messages subject to rate
              limits) to the address associated with your
              account. Sending is done through our email provider; we do not use
              these emails for advertising.
            </li>
            <li>
              <strong className="text-foreground">Imported jam metadata:</strong>{" "}
              When someone submits an Itch.io jam URL, our servers fetch the
              public jam page to extract non-sensitive catalog information (such
              as title, link, dates, and imagery) so jams can be selected in the
              product. This does not include your Itch account credentials.
            </li>
            <li>
              <strong className="text-foreground">Supporter matching (optional):</strong>{" "}
              If you support the project through Buy Me a Coffee and use the same
              email as your GameJamCrew account, their systems may share that
              email with us via webhook so we can grant optional supporter badges.
              We only use it to match your existing account, not for marketing.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "data-retention-and-minimization",
      title: "Data retention and minimization",
      body: (
        <>
          <p className="leading-relaxed text-muted-foreground">
            In line with the principle of data minimization (GDPR), team and
            availability announcements expire automatically after a defined
            period. Inactive data is not kept indefinitely. You can delete
            your profile and associated data at any time from your
            dashboard. Pending join requests you withdraw may be deleted;
            historical team membership and messages may remain visible to
            former teammates according to product behavior until teams or
            content are removed by owners or by automated cleanup.
          </p>
        </>
      ),
    },
    {
      id: "cookies",
      title: "Cookies and analytics",
      body: (
        <>
          <p className="leading-relaxed text-muted-foreground">
            <strong className="text-foreground">Strictly necessary (always on):</strong>{" "}
            Supabase session cookies keep you signed in; they are removed
            when you log out. Your browser also stores your theme and your
            cookie choice (local storage, not sent to us). These do not
            require consent because the service cannot work without them.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            <strong className="text-foreground">Analytics (only with your consent):</strong>{" "}
            if you click &ldquo;Accept all&rdquo; or enable Analytics in Cookie
            settings, we load Google Analytics 4 (through Google Tag Manager,
            provided by Google) and Vercel Web Analytics. They measure visits,
            pages viewed and basic device information so we can improve the
            site. Google Analytics sets the cookies <code>_ga</code> and{" "}
            <code>_ga_*</code>, kept for up to 13 months. Vercel Web Analytics
            does not use cookies. Nothing is loaded before you choose, and
            nothing is loaded if you reject. We do not use advertising
            cookies or pixels.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            <strong className="text-foreground">Your choice:</strong>{" "}
            it is saved in your browser for 6 months, then we ask again. You
            can change or withdraw it at any time with the &ldquo;Cookie
            settings&rdquo; link in the footer, in your Settings, or here:{" "}
            <CookieSettingsButton className="font-medium text-primary underline underline-offset-4 hover:text-primary/80">
              open the cookie settings
            </CookieSettingsButton>
            . When you withdraw consent, analytics stop and their cookies are
            deleted from this browser.
          </p>
        </>
      ),
    },
    {
      id: "subprocessors-and-sharing",
      title: "Subprocessors and sharing",
      body: (
        <>
          <p className="leading-relaxed text-muted-foreground">
            We rely on trusted infrastructure and service providers to run
            GameJamCrew. They process data on our instructions only:
            Supabase (authentication and database), Vercel (hosting),
            Resend (transactional email), and when you use them, Discord,
            Google, or itch.io (OAuth login and optional game import). With your consent only, Google (Google
            Analytics 4 and Google Tag Manager) and Vercel (Web Analytics)
            process visit statistics; Google may process this data outside
            the European Union under the EU-US Data Privacy Framework. Public jam pages may be retrieved from
            Itch.io when importing a jam. We do not sell personal data.
            Other users can see information you publish on the platform
            (profiles, teams, availability) according to the product&apos;s
            visibility rules.
          </p>
        </>
      ),
    },
    {
      id: "your-rights",
      title: "Your rights",
      body: (
        <>
          <p className="leading-relaxed text-muted-foreground">
            In accordance with the GDPR, you have the right to access,
            rectification, erasure, restriction of processing, data
            portability, and to object to processing. You can also lodge a
            complaint with a supervisory authority (e.g. CNIL in France). To
            exercise these rights, contact us via the details in the Legal
            notices.
          </p>
        </>
      ),
    },
    {
      id: "data-security",
      title: "Data security",
      body: (
        <>
          <p className="leading-relaxed text-muted-foreground">
            Data is hosted and processed by Supabase and Vercel, providers
            that comply with industry security standards. We implement
            reasonable measures to protect your data from unauthorized
            access, alteration, or disclosure.
          </p>
        </>
      ),
    },
]

export default function PrivacyPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicOrAppNavbar />
      <LegalDocV4
        title="Privacy Policy"
        sub=""
        updated="Last updated: December 2026"
      intro={
        <p className="text-lg leading-relaxed text-foreground">
          Here, we&apos;re among Jammers. Your data will never be sold. We only
                keep what&apos;s needed so you can find your squad and make amazing games.
        </p>
      }
        sections={SECTIONS}
        seeAlso={{ href: "/legal", label: "Legal notices" }}
      />
    </div>
  )
}
