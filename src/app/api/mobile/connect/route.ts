import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/session";
import { appRedirect, createConnectCode } from "@/services/mobile-auth";

/** Approve button on /mobile/connect. Same-site form post only; redirects to the app with a one-time code. */
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return new NextResponse("Forbidden", { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url), 303);
  const form = await req.formData();
  const state = String(form.get("state") ?? "");
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(state)) return new NextResponse("Bad request", { status: 400 });
  try {
    const code = await createConnectCode(user.id, String(form.get("challenge") ?? ""));
    return new NextResponse(null, { status: 303, headers: { Location: `${appRedirect(form.get("redirect"))}?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`, "Cache-Control": "no-store" } });
  } catch {
    return new NextResponse("Bad request", { status: 400 });
  }
}
