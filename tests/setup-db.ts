import { beforeAll } from "vitest";

process.env.STACKWELL_DB = "memory";
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

beforeAll(async () => {
  const { ensureCatalog } = await import("@/catalog/service");
  await ensureCatalog();
});
