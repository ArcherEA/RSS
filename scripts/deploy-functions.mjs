// Copies supabase/functions/* into the self-hosted Supabase stack's
// volumes/functions directory and restarts the edge runtime container.
import { cpSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { loadEnv, repoRoot } from "./env.mjs";

const env = loadEnv();
const projectDir = env.SUPABASE_PROJECT_DIR;
if (!projectDir) {
  console.error("Set SUPABASE_PROJECT_DIR in .env (path to the self-hosted supabase docker project)");
  process.exit(1);
}
const container = env.SUPABASE_FUNCTIONS_CONTAINER || "supabase-edge-functions";

const srcDir = join(repoRoot, "supabase", "functions");
const destDir = join(projectDir, "volumes", "functions");

for (const name of readdirSync(srcDir)) {
  console.log(`Deploying function "${name}" -> ${join(destDir, name)}`);
  cpSync(join(srcDir, name), join(destDir, name), { recursive: true });
}

console.log(`Restarting ${container} ...`);
execFileSync("docker", ["restart", container], { stdio: "inherit" });
console.log("Functions deployed.");
