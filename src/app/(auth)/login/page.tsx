import Link from "next/link";
import { redirect } from "next/navigation";
import { Submit } from "@/components/client";
import { GoogleButton } from "@/components/google-button";
import { Field } from "@/components/ui";
import { googleEnabled } from "@/lib/google";
import { currentUser } from "@/lib/session";
import { loginAction } from "../actions";
import { safeNext } from "@/lib/next-path";

export const metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await currentUser()) redirect(next ?? "/dashboard");
  return (
    <div className="card p-7">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <GoogleButton label="Continue with Google" next={next} />
      <form action={loginAction} className={googleEnabled() ? "space-y-4" : "mt-5 space-y-4"}>
        {next && <input type="hidden" name="next" value={next} />}
        <Field label="Email"><input className="input" type="email" name="email" autoComplete="email" required /></Field>
        <Field label="Password"><input className="input" type="password" name="password" autoComplete="current-password" required /></Field>
        <Submit className="btn btn-primary w-full" pendingText="Signing in…">Sign in</Submit>
      </form>
      <p className="mt-4 text-sm text-muted">New here? <Link className="link" href="/signup">Create an account</Link></p>
    </div>
  );
}
