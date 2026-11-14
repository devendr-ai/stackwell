import "server-only";
import fs from "node:fs";
import path from "node:path";

export interface EmailMessage { to: string; subject: string; text: string }
export interface EmailTransport { name: string; simulated: boolean; send(msg: EmailMessage): Promise<void> }

/** Development transport: writes the message to .data/outbox instead of sending. Clearly labeled as simulated. */
const logTransport: EmailTransport = {
  name: "log",
  simulated: true,
  async send(msg) {
    try {
      const dir = path.join(process.cwd(), ".data", "outbox");
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomUUID().slice(0, 8)}.txt`);
      fs.writeFileSync(file, `To: ${msg.to}\nSubject: ${msg.subject}\nX-Stackwell-Transport: log (simulated, not sent)\n\n${msg.text}\n`);
    } catch {
      // Read-only filesystem (serverless). Record that a message was simulated without logging its contents or recipient.
      console.info(`[email] simulated delivery, not sent: "${msg.subject}"`);
    }
  },
};

function smtpTransport(url: string): EmailTransport {
  return {
    name: "smtp",
    simulated: false,
    async send(msg) {
      const nodemailer = await import("nodemailer");
      const t = nodemailer.createTransport(url);
      await t.sendMail({ from: process.env.EMAIL_FROM || "Stackwell <no-reply@localhost>", to: msg.to, subject: msg.subject, text: msg.text });
    },
  };
}

let override: EmailTransport | null = null;
/** Tests can inject a transport (for example one that always fails). */
export const setEmailTransportForTests = (t: EmailTransport | null) => { override = t; };

export function emailTransport(): EmailTransport {
  if (override) return override;
  return process.env.SMTP_URL ? smtpTransport(process.env.SMTP_URL) : logTransport;
}
