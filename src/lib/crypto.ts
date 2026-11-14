import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Field-level AES-256-GCM for secrets we must keep (provider access tokens). Format: v1.iv.tag.ciphertext (base64url). */
let cached: Buffer | null = null;

function key(): Buffer {
  if (cached) return cached;
  const env = process.env.APP_ENCRYPTION_KEY;
  if (env) {
    const k = Buffer.from(env, "base64");
    if (k.length !== 32) throw new Error("APP_ENCRYPTION_KEY must be 32 bytes, base64-encoded.");
    return (cached = k);
  }
  if (process.env.NODE_ENV === "production") throw new Error("APP_ENCRYPTION_KEY is required in production.");
  // Development convenience: a per-checkout key kept outside source control.
  const file = path.join(process.cwd(), ".data", "dev-encryption.key");
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, crypto.randomBytes(32).toString("base64"), { mode: 0o600 });
  }
  return (cached = Buffer.from(fs.readFileSync(file, "utf8").trim(), "base64"));
}

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decrypt(blob: string): string {
  const [v, iv, tag, body] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("Unrecognized ciphertext format.");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");

const N = 1 << 15, R = 8, P = 1, KEYLEN = 64;

export function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  return new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, KEYLEN, { N, r: R, p: P, maxmem: 128 * N * R * 2 }, (err, dk) => (err ? reject(err) : resolve(`scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${dk.toString("base64")}`))));
}

export function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split("$");
  if (scheme !== "scrypt") return Promise.resolve(false);
  const expected = Buffer.from(hash, "base64");
  return new Promise((resolve) =>
    crypto.scrypt(password, Buffer.from(salt, "base64"), expected.length, { N: +n, r: +r, p: +p, maxmem: 128 * +n * +r * 2 }, (err, dk) => resolve(!err && crypto.timingSafeEqual(dk, expected))));
}
