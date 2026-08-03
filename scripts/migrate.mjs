// Applies supabase/migrations/*.sql to the self-hosted Supabase Postgres
// (docker container "supabase-db") in filename order.
// Substitutes __CRON_SECRET__ from the repo .env before applying.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { loadEnv, repoRoot } from "./env.mjs";

const env = loadEnv();
const container = env.SUPABASE_DB_CONTAINER || "supabase-db";
const migrationsDir = join(repoRoot, "supabase", "migrations");

const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

for (const file of files) {
  let sql = readFileSync(join(migrationsDir, file), "utf8");
  if (sql.includes("__CRON_SECRET__")) {
    if (!env.CRON_SECRET) {
      console.error(`${file} needs CRON_SECRET in ${join(repoRoot, ".env")}`);
      process.exit(1);
    }
    sql = sql.replaceAll("__CRON_SECRET__", env.CRON_SECRET);
  }
  console.log(`Applying ${file} ...`);
  execFileSync(
    "docker",
    [
      "exec", "-i", container,
      "psql", "-U", "postgres", "-d", "postgres",
      "-v", "ON_ERROR_STOP=1",
    ],
    { input: sql, stdio: ["pipe", "inherit", "inherit"] },
  );
}
console.log("All migrations applied.");
