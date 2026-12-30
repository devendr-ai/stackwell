import Link from "next/link";
import { Brand } from "@/components/brand";

export const metadata = { title: "Privacy policy" };

/** Public privacy policy for the website, the iPhone app, and the browser extension. */
export default function Privacy() {
  const h = "mt-8 text-lg font-bold";
  return (
    <main className="mx-auto max-w-2xl px-6 py-10 text-[15px] leading-relaxed">
      <Link href="/"><Brand /></Link>
      <h1 className="mt-8 text-3xl font-bold">Privacy policy</h1>
      <p className="mt-2 text-muted">Applies to the Stackwell website, the Stackwell iPhone app, and the Stackwell Offer Sync browser extension. Last updated December 30, 2026.</p>

      <h2 className={h}>What Stackwell stores</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Your account: name, email, and a scrambled (hashed) password, or your Google sign-in identifier.</li>
        <li>Your cards: card names, the last 4 digits, open and renewal dates you enter, and balances and due dates from connected banks. Never full card numbers.</li>
        <li>Card activity from banks you connect through Plaid: date, merchant, category, and amount.</li>
        <li>Card offers read from your bank&apos;s offers page by the app or extension: merchant, reward wording, expiry, and whether it is added.</li>
        <li>Benefit use, offers, and settings you enter.</li>
      </ul>

      <h2 className={h}>What Stackwell never stores</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Bank passwords. In the iPhone app, you sign in to your bank on the bank&apos;s own site; Stackwell does not read or keep what you type there.</li>
        <li>Full card numbers, security codes, or Social Security numbers.</li>
        <li>Your location. When you ask for nearby stores, the app rounds your location to about 100 m, uses it once to look up stores, and discards it.</li>
      </ul>

      <h2 className={h}>How it is used</h2>
      <p className="mt-2">Only to show you the best card to use, your offers, credits, insights, and reminders. Stackwell does not sell or share your data, show ads, or use it for tracking.</p>

      <h2 className={h}>Services Stackwell relies on</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Plaid, to connect bank accounts you choose (see Plaid&apos;s privacy policy). Access tokens are encrypted.</li>
        <li>Vercel and Neon, to host the site and database.</li>
        <li>OpenStreetMap&apos;s public map service, for nearby stores (receives only the rounded location).</li>
        <li>Google&apos;s public favicon service, which your device asks for merchant logos by company domain.</li>
      </ul>

      <h2 className={h}>Security</h2>
      <p className="mt-2">Connections use HTTPS. Sessions and app and extension tokens are stored only as fingerprints (hashes) and can be revoked in Settings. The iPhone app keeps its sign-in in the iPhone Keychain.</p>

      <h2 className={h}>Your choices</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Download all your data or delete your account at any time in Settings. Deleting the account removes your data and revokes bank connections.</li>
        <li>Disconnect a bank, the iPhone app, or the browser extension at any time in Settings.</li>
      </ul>

      <h2 className={h}>Contact</h2>
      <p className="mt-2">Questions or requests: use the support link on the Stackwell App Store listing.</p>
    </main>
  );
}
