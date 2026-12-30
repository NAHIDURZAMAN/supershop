/** Runs the tests against a throwaway database next to the real one, then drops it. */
import "dotenv/config";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";

const real = new URL(process.env.DATABASE_URL!);
const name = `supershop_test_${process.pid}`;
const url = new URL(real);
url.pathname = `/${name}`;
const uploads = mkdtempSync(path.join(tmpdir(), "supershop-test-"));

const admin = new pg.Client({ connectionString: real.href });
await admin.connect();
await admin.query(`CREATE DATABASE ${name}`);
let failed = 1;
try {
  const env = { ...process.env, DATABASE_URL: url.href, UPLOADS_DIR: uploads };
  execFileSync("npx", ["prisma", "migrate", "deploy"], { env, stdio: "ignore" });
  const files = readdirSync("test").filter((f) => f.endsWith(".test.ts")).map((f) => `test/${f}`);
  failed = spawnSync("npx", ["tsx", "--test", "--test-concurrency=1", ...files], { env, stdio: "inherit" }).status ?? 1;
} finally {
  await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
  await admin.end();
  rmSync(uploads, { recursive: true, force: true });
}
process.exit(failed);
