import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

// Emails the site sends itself. Google Calendar already emails the invite,
// updates and cancellations; these cover what Google can't: the manage link,
// pending approval, and the host asking for a new time.
//
// Two ways to send, first one configured wins:
// - SMTP: SMTP_USER and SMTP_PASS. Defaults to Gmail (smtp.gmail.com:465), where
//   SMTP_PASS is an app password (needs 2-step verification on the account).
//   SMTP_HOST and SMTP_PORT point it anywhere else.
// - Resend: RESEND_API_KEY and MEET_FROM_EMAIL.
// Otherwise it logs.
//
// MEET_FROM_EMAIL sets the sender, e.g. "Karthik <you@gmail.com>". With Gmail
// it must be the account itself or one of its verified "Send mail as" aliases.

export type Mail = { to: string | string[]; subject: string; text: string; replyTo?: string };

function smtpConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function resendConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.MEET_FROM_EMAIL);
}

export function mailProvider(): "smtp" | "resend" | null {
  return smtpConfigured() ? "smtp" : resendConfigured() ? "resend" : null;
}

export function mailConfigured() {
  return mailProvider() !== null;
}

let transport: Transporter | null = null;
function smtp() {
  if (transport) return transport;
  const port = Number(process.env.SMTP_PORT || 465);
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transport;
}

export async function sendMail(mail: Mail) {
  const to = [mail.to].flat();
  const provider = mailProvider();
  if (!provider) {
    console.info(`[meet] (email not configured) to=${to.join(",")} subject="${mail.subject}"\n${mail.text}`);
    return;
  }
  try {
    if (provider === "smtp") {
      await smtp().sendMail({
        from: process.env.MEET_FROM_EMAIL || process.env.SMTP_USER,
        to,
        subject: mail.subject,
        text: mail.text,
        replyTo: mail.replyTo,
      });
      return;
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MEET_FROM_EMAIL, to, subject: mail.subject, text: mail.text, reply_to: mail.replyTo }),
    });
    if (!res.ok) console.error("[meet] email failed", res.status, await res.text().catch(() => ""));
  } catch (e) {
    console.error("[meet] email failed", e);
  }
}
