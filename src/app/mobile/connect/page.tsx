import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { currentUser } from "@/lib/session";
import { appRedirect } from "@/services/mobile-auth";

export const metadata = { title: "Connect the iPhone app" };
export const dynamic = "force-dynamic";

/** Opened by the Stackwell iPhone app in a secure browser sheet. Approving sends a one-time code back to the app. */
export default async function ConnectApp({ searchParams }: { searchParams: Promise<{ challenge?: string; state?: string; redirect?: string }> }) {
  const sp = await searchParams;
  const challenge = /^[A-Za-z0-9_-]{43,128}$/.test(sp.challenge ?? "") ? sp.challenge! : null;
  const state = /^[A-Za-z0-9_-]{8,128}$/.test(sp.state ?? "") ? sp.state! : null;
  const back = appRedirect(sp.redirect);
  const user = await currentUser();
  if (!user && challenge && state) redirect(`/login?next=${encodeURIComponent(`/mobile/connect?challenge=${challenge}&state=${state}&redirect=${encodeURIComponent(back)}`)}`);
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-10">
      <Brand size={40} />
      <div className="card mt-6 p-6">
        {!challenge || !state ? (
          <><h1 className="text-xl font-bold">Open this from the app</h1><p className="mt-2 text-muted">This page connects the Stackwell iPhone app. Start from “Sign in” in the app.</p></>
        ) : (
          <>
            <h1 className="text-xl font-bold">Connect the Stackwell iPhone app?</h1>
            <p className="mt-2 text-muted">Signed in as <strong className="text-ink">{user!.email}</strong>. The app will be able to show your cards, offers and insights, and send offers it reads from your bank&apos;s site to your account.</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">
              <li>It never sees your Stackwell password.</li>
              <li>You can disconnect it any time in Settings → Connected apps.</li>
            </ul>
            <form method="post" action="/api/mobile/connect" className="mt-5">
              <input type="hidden" name="challenge" value={challenge} />
              <input type="hidden" name="state" value={state} />
              <input type="hidden" name="redirect" value={back} />
              <button className="btn btn-primary w-full">Connect app</button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
