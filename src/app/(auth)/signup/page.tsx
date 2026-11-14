import Link from "next/link";
import { redirect } from "next/navigation";
import { Submit } from "@/components/client";
import { Field } from "@/components/ui";
import { currentUser } from "@/lib/session";
import { signupAction } from "../actions";

export const metadata = { title: "Create account" };

export default async function Signup() {
  if (await currentUser()) redirect("/dashboard");
  return (
    <div className="rounded-xl border border-line bg-surface p-6">
      <h1 className="text-xl font-semibold">Create your account</h1>
      <form action={signupAction} className="mt-5 space-y-4">
        <Field label="Name"><input className="input" name="name" autoComplete="name" required maxLength={80} /></Field>
        <Field label="Email"><input className="input" type="email" name="email" autoComplete="email" required /></Field>
        <Field label="Password" hint="At least 10 characters."><input className="input" type="password" name="password" autoComplete="new-password" required minLength={10} /></Field>
        <Submit className="btn btn-primary w-full" pendingText="Creating account…">Create account</Submit>
      </form>
      <p className="mt-4 text-[13px] text-muted">Stackwell never asks for full card numbers or bank passwords. You can export or delete your data at any time from Settings.</p>
      <p className="mt-3 text-sm text-muted">Already have an account? <Link className="link" href="/login">Sign in</Link></p>
    </div>
  );
}
