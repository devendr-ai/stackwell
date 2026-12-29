import { NextResponse, type NextRequest } from "next/server";
import { userForExtensionToken } from "@/services/browser-offers";

/** Lets the extension's settings page check that its token works. Returns no account details. */
export async function GET(req: NextRequest) {
  const userId = await userForExtensionToken(req.headers.get("authorization")?.replace(/^Bearer\s+/i, ""));
  return NextResponse.json(userId ? { ok: true } : { ok: false, error: "Token not recognized." }, { status: userId ? 200 : 401, headers: { "Cache-Control": "no-store" } });
}
