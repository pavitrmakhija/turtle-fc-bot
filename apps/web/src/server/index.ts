import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import { createPrismaClient } from "@turtle/database";
import { createApiRouter } from "./api.js";
import { createAuthRouter, requireAdminAuth } from "./auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnv = path.resolve(process.cwd(), "../../.env");
if (fs.existsSync(rootEnv)) dotenv.config({ path: rootEnv });
else dotenv.config();

const port = Number.parseInt(process.env["WEB_PORT"] ?? "3000", 10);
const { prisma, pool } = createPrismaClient();

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use("/api/auth", createAuthRouter());
app.use("/api", requireAdminAuth, createApiRouter(prisma));

const clientDir = path.resolve(__dirname, "../client");
if (fs.existsSync(clientDir)) {
  app.use(express.static(clientDir));
  app.get("/{*splat}", (_req, res) => {
    res.sendFile(path.join(clientDir, "index.html"));
  });
}

const server = app.listen(port, "0.0.0.0", () => {
  console.log(`🐢 Turtle FC Dashboard running on http://0.0.0.0:${port}`);
});

async function shutdown() {
  server.close();
  await prisma.$disconnect();
  await pool.end();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
