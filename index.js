const { execSync, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

/** Loads key=value pairs from root .env when not already provided by host environment. */
function loadRootEnv(rootDir) {
  const envPath = path.join(rootDir, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

/** Computes a hash of package manifests to skip redundant npm installs across restarts. */
function manifestHash(dir) {
  const h = crypto.createHash("sha256");
  for (const file of ["package.json", "package-lock.json"]) {
    const p = path.join(dir, file);
    if (fs.existsSync(p)) h.update(fs.readFileSync(p));
  }
  return h.digest("hex");
}

function run(cmd, cwd) {
  console.log(`🐢 Setup | ${path.basename(cwd)} | ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit", env: process.env });
}

function ensureDeps(dir) {
  const nm = path.join(dir, "node_modules");
  const stamp = path.join(nm, ".deps_hash");
  const current = manifestHash(dir);
  const existing = fs.existsSync(stamp) ? fs.readFileSync(stamp, "utf8").trim() : "";
  if (!fs.existsSync(nm) || existing !== current) {
    run("npm install --no-audit --no-fund", dir);
    fs.mkdirSync(nm, { recursive: true });
    fs.writeFileSync(stamp, current);
  }
}

function main() {
  const rootDir = __dirname;
  loadRootEnv(rootDir);

  if (!process.env.DATABASE_URL) {
    console.error("🐢 Startup | Missing DATABASE_URL! Set it in Bot-Hosting Environment or root .env (e.g. Supabase/Neon Postgres URL).");
    process.exit(1);
  }
  if (!process.env.DISCORD_TOKEN) {
    console.error("🐢 Startup | Missing DISCORD_TOKEN! Set it in Bot-Hosting Environment or root .env.");
    process.exit(1);
  }

  const dbDir = path.join(rootDir, "packages", "database");
  const rendererDir = path.join(rootDir, "services", "card-renderer");
  const botDir = path.join(rootDir, "apps", "bot");

  const dirs = [dbDir, rendererDir, botDir];
  for (const dir of dirs) ensureDeps(dir);
  // Only reuse compiled artifacts for an unmodified, identifiable source tree.
  let revision = "";
  try {
    if (!execSync("git status --porcelain --untracked-files=no", {cwd:rootDir, encoding:"utf8"}).trim()) {
      revision = execSync("git rev-parse HEAD", {cwd:rootDir, encoding:"utf8"}).trim();
    }
  } catch { /* ZIP deployments build normally. */ }
  const key = [revision,process.version,process.platform,process.arch,...dirs.map(manifestHash)].join(":");
  const stamp = path.join(botDir,"node_modules",".turtle-build");
  const reusable = revision && fs.existsSync(stamp) && fs.readFileSync(stamp,"utf8") === key &&
    dirs.every(dir => fs.existsSync(path.join(dir,"dist","index.js"))) &&
    fs.existsSync(path.join(dbDir,"node_modules",".prisma","client","index.js"));
  if (!reusable) run("npx prisma generate", dbDir);
  run("npx prisma db push", dbDir);
  if (reusable) console.log("🐢 Build | Using compiled files for this revision");
  else {
    for (const dir of dirs) run("npm run build --silent",dir);
    fs.writeFileSync(stamp,key);
  }

  if (process.env.DEPLOY_COMMANDS_ON_START !== "false") {
    run("npm run deploy", botDir);
  }

  if (process.argv.includes("--build-only")) {
    console.log("🐢 Startup | Build-only complete.");
    return;
  }

  console.log("🐢 Startup | Starting The Turtle...");
  const child = spawn(process.execPath, ["dist/index.js"], {
    cwd: botDir,
    stdio: "inherit",
    env: process.env,
  });

  const forward = (sig) => child.kill(sig);
  process.on("SIGINT", () => forward("SIGINT"));
  process.on("SIGTERM", () => forward("SIGTERM"));
  child.on("exit", (code) => process.exit(code ?? 0));
}

main();

