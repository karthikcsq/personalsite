import "server-only";

// Emails the site sends itself. Google Calendar already emails the invite,
// updates and cancellations; these cover what Google can't: the manage link,
// pending approval, and the host asking for a new time.
//
// Sends through Resend when RESEND_API_KEY and MEET_FROM_EMAIL are set
// (e.g. "Karthik <meet@karthikthyagarajan.com>"). Otherwise it logs.

export type Mail = { to: string | string[]; subject: string; text: string; replyTo?: string };

export function mailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.MEET_FROM_EMAIL);
}

export async function sendMail(mail: Mail) {
  if (!mailConfigured()) {
    console.info(`[meet] (email not configured) to=${[mail.to].flat().join(",")} subject="${mail.subject}"\n${mail.text}`);
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.MEET_FROM_EMAIL,
        to: [mail.to].flat(),
        subject: mail.subject,
        text: mail.text,
        reply_to: mail.replyTo,
      }),
    });
    if (!res.ok) console.error("[meet] email failed", res.status, await res.text().catch(() => ""));
  } catch (e) {
    console.error("[meet] email failed", e);
  }
}
