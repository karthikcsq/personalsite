import type { Metadata } from "next";
import CorpusArticle from "@/app/components/CorpusArticle";

const UPDATED = "December 22, 2026";
const CONTACT = "karthik6002@gmail.com";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What this site collects, why, and how Google Calendar data is used when you book a meeting.",
  alternates: { canonical: "/privacy" },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Karthik Thyagarajan",
    url: "/privacy",
    title: "Privacy · Karthik Thyagarajan",
    description: "What this site collects, why, and how Google Calendar data is used when you book a meeting.",
  },
};

export default function PrivacyPage() {
  return (
    <CorpusArticle back="/" title="Privacy" meta={`Last updated ${UPDATED}`}>
      <p>
        This is Karthik Thyagarajan&rsquo;s personal website. It collects as little as it can. This page says what
        it does collect, why, and who else sees it.
      </p>

      <h2>Browsing</h2>
      <p>
        The site uses Vercel Analytics to count page views. It doesn&rsquo;t set advertising cookies or track you
        across other sites. Your IP address is used briefly to rate-limit the booking form and the game&rsquo;s
        notes, so they can&rsquo;t be flooded.
      </p>

      <h2>Booking a meeting</h2>
      <p>
        When you book a time at <code>/meet</code>, the site stores what you enter: your name, email, any guests
        you add, your answers and notes, your time zone and the time you picked. It uses these to put the meeting
        on Karthik&rsquo;s Google Calendar, which sends you the invitation, and to let you reschedule or cancel
        through your private link. Bookings are kept so Karthik can see his past meetings. Ask and he&rsquo;ll
        delete yours.
      </p>

      <h2>Playing Outside Intended Scope</h2>
      <p>
        Notes you write in the game are stored and may be shown to other players, without your name or anything
        else about you. Your IP address is used briefly to limit how many can be sent. To have a note removed,
        email the address below.
      </p>

      <h2>Google Calendar</h2>
      <p>
        The booking page reads Karthik&rsquo;s own Google Calendar to find when he&rsquo;s free, and creates
        events (with Google Meet links) on it. That access belongs to Karthik&rsquo;s account alone.
      </p>
      <p>
        If you choose to show your own calendar beside the open times, your browser asks Google when you&rsquo;re
        busy that month (the <code>calendar.freebusy</code> permission). Once enabled, it may instead read your
        events&rsquo; times and titles, read-only (<code>calendar.events.readonly</code>), so the page can show
        what you&rsquo;d be moving; events marked private show as &ldquo;Busy&rdquo;. Either way the request goes
        straight from your browser to Google. Your calendar data is never sent to or stored by this site, and the
        access ends when you close the page.
      </p>
      <p>
        This site&rsquo;s use and transfer of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. Google data isn&rsquo;t sold, used for advertising, or used to
        train AI models.
      </p>

      <h2>Who else sees it</h2>
      <p>
        The site runs on Vercel, and bookings and game notes are stored in a Neon Postgres database. Those services process data
        on the site&rsquo;s behalf. Nothing is sold or shared with anyone else.
      </p>

      <h2>Contact</h2>
      <p>
        For questions, or to have your data deleted, email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </CorpusArticle>
  );
}
