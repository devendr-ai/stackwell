// Development only: mints an iPhone-app token for a local account, to test the app API with curl.
import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { getDb, schema } from "@/db";
import { createConnectCode, exchangeConnectCode } from "@/services/mobile-auth";

async function main() {
  if (process.env.DATABASE_URL) throw new Error("Refusing to run against a remote database.");
  const email = process.argv[2] ?? "demo@stackwell.test";
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (!u) throw new Error(`No user ${email}`);
  const verifier = crypto.randomBytes(48).toString("base64url");
  const code = await createConnectCode(u.id, crypto.createHash("sha256").update(verifier).digest("base64url"));
  const { token } = await exchangeConnectCode(code, verifier, "Dev test");
  process.stdout.write(token);
  process.exit(0);
}
void main();
