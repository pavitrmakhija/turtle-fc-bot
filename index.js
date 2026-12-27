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

function findTypescript(dir, rootDir) {
  for (const base of [dir, path.join(rootDir, "apps", "bot"), path.join(rootDir, "packages", "database")]) {
    const entry = path.join(base, "node_modules", "typescript");
    try {
      if (fs.existsSync(path.join(entry, "package.json"))) return require(entry);
    } catch { /* try next candidate */ }
  }
  return null;
}

/**
 * Low-memory TypeScript -> ESM JavaScript transpiler for runtime containers.
 * Avoids 600MB+ full-program `tsc` OOM kills on small VPS/Bot-Hosting containers
 * while full type safety is enforced in CI and local `npm run build` / `tsc --noEmit`.
 */
function transpilePackage(dir, rootDir) {
  const ts = findTypescript(dir, rootDir);
  if (!ts) {
    run("npm run build --silent", dir);
    return;
  }
  const srcRoot = path.join(dir, "src");
  const distRoot = path.join(dir, "dist");
  const compilerOptions = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler ?? ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2023,
    verbatimModuleSyntax: true,
    isolatedModules: true,
    declaration: false,
    sourceMap: false,
  };

  let count = 0;
  function walk(cur) {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.name.endsWith(".ts") && !ent.name.endsWith(".d.ts")) {
        const rel = path.relative(srcRoot, full).replace(/\.ts$/, ".js");
        const out = path.join(distRoot, rel);
        fs.mkdirSync(path.dirname(out), { recursive: true });
        const { outputText } = ts.transpileModule(fs.readFileSync(full, "utf8"), {
          fileName: full,
          compilerOptions,
        });
        fs.writeFileSync(out, outputText);
        count++;
      }
    }
  }
  fs.rmSync(distRoot, { recursive: true, force: true });
  walk(srcRoot);
  console.log(`🐢 Build | ${path.basename(dir)} | transpiled ${count} files`);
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

  const ffmpegBin = path.join(
    botDir,
    "node_modules",
    "ffmpeg-static",
    process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg",
  );
  const ffmpegInstall = path.join(botDir, "node_modules", "ffmpeg-static", "install.js");
  if (!fs.existsSync(ffmpegBin) && fs.existsSync(ffmpegInstall)) {
    console.log("🐢 Music | Ensuring ffmpeg binary is installed...");
    run("node node_modules/ffmpeg-static/install.js", botDir);
  }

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
  // Reconcile once per database and schema. A failed sync never writes a stamp.
  const schemaHash = crypto.createHash("sha256").update(process.env.DATABASE_URL);
  for (const relative of ["prisma/schema.prisma","prisma.config.ts","package-lock.json"]) {
    const file = path.join(dbDir,relative);
    if (fs.existsSync(file)) schemaHash.update(fs.readFileSync(file));
  }
  const schemaKey = schemaHash.digest("hex");
  const schemaStamp = path.join(dbDir,"node_modules",".turtle-schema");
  if (process.env.FORCE_SCHEMA_SYNC === "true" || !fs.existsSync(schemaStamp) ||
      fs.readFileSync(schemaStamp,"utf8") !== schemaKey) {
    run("npx prisma db push",dbDir);
    fs.writeFileSync(schemaStamp,schemaKey);
  }
  if (reusable) console.log("🐢 Build | Using compiled files for this revision");
  else {
    for (const dir of dirs) transpilePackage(dir, rootDir);
    fs.writeFileSync(stamp,key);
  }

  if (process.argv.includes("--build-only")) {
    if (process.env.DEPLOY_COMMANDS_ON_START !== "false") run("node dist/deploy-commands.js",botDir);
    console.log("🐢 Startup | Build-only complete.");
    return;
  }

  console.log("🐢 Startup | Starting The Turtle...");
  const child = spawn(process.execPath, ["dist/index.js"], {
    cwd: botDir,
    stdio: "inherit",
    env: process.env,
  });

  if (process.env.DEPLOY_COMMANDS_ON_START !== "false") {
    const deploy = spawn(process.execPath, ["dist/deploy-commands.js"], {cwd:botDir,stdio:"inherit",env:process.env});
    deploy.on("error",err => console.error("🐢 Commands | Registration failed:",err.message));
    deploy.on("exit",code => { if (code) console.error("🐢 Commands | Registration exited with code",code); });
  }

  const forward = (sig) => child.kill(sig);
  process.on("SIGINT", () => forward("SIGINT"));
  process.on("SIGTERM", () => forward("SIGTERM"));
  child.on("exit", (code) => process.exit(code ?? 0));
}

main();


