import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { Router } from "express";

const COOKIE_NAME = "turtle_admin";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Resolves the configured admin secret (DASHBOARD_PASSWORD or fallback OWNER_ID). */
export function getAdminSecret(env: NodeJS.ProcessEnv = process.env): string {
  const custom = env["DASHBOARD_PASSWORD"]?.trim();
  if (custom) return custom;
  return env["OWNER_ID"]?.trim() ?? "";
}

function getSigningKey(env: NodeJS.ProcessEnv = process.env): string {
  return env["DISCORD_TOKEN"]?.trim() || getAdminSecret(env) || "turtle-fallback-key";
}

/** Constant-time equality check against the configured admin secret. */
export function verifyAdminSecret(candidate: string, expected: string): boolean {
  if (!expected || !candidate) return false;
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Signs a 7-day admin session token using HMAC-SHA256. */
export function createSessionToken(signingKey: string, nowMs = Date.now()): string {
  const exp = String(nowMs + SESSION_TTL_MS);
  const sig = crypto.createHmac("sha256", signingKey).update(exp).digest("hex");
  return `${exp}.${sig}`;
}

/** Verifies an HMAC-SHA256 admin session token and checks expiry. */
export function verifySessionToken(
  token: string | undefined,
  signingKey: string,
  nowMs = Date.now(),
): boolean {
  if (!token) return false;
  const [expStr, sig] = token.split(".");
  if (!expStr || !sig) return false;
  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || exp < nowMs) return false;
  const expectedSig = crypto.createHmac("sha256", signingKey).update(expStr).digest("hex");
  return verifyAdminSecret(sig, expectedSig);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function isRequestAuthenticated(req: Request): boolean {
  const secret = getAdminSecret();
  if (!secret) return false;
  const headerKey = req.header("x-admin-key")?.trim();
  if (headerKey && verifyAdminSecret(headerKey, secret)) return true;
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[COOKIE_NAME], getSigningKey());
}

/** Express middleware protecting all private /api endpoints. */
export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  if (!getAdminSecret()) {
    res.status(503).json({ error: "Admin auth not configured (set OWNER_ID or DASHBOARD_PASSWORD)" });
    return;
  }
  if (!isRequestAuthenticated(req)) {
    res.status(401).json({ error: "Admin authentication required" });
    return;
  }
  next();
}

/** Routes for /api/auth/me, /api/auth/login, and /api/auth/logout. */
export function createAuthRouter(): Router {
  const router = Router();

  router.get("/me", (req: Request, res: Response) => {
    res.json({ authenticated: isRequestAuthenticated(req) });
  });

  router.post("/login", (req: Request, res: Response) => {
    const expected = getAdminSecret();
    if (!expected) {
      res.status(503).json({ error: "Admin auth not configured" });
      return;
    }
    const password = String((req.body as { password?: string })?.password ?? "").trim();
    if (!verifyAdminSecret(password, expected)) {
      res.status(401).json({ error: "Incorrect admin passcode" });
      return;
    }
    const token = createSessionToken(getSigningKey());
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: SESSION_TTL_MS,
      path: "/",
    });
    res.json({ authenticated: true });
  });

  router.post("/logout", (_req: Request, res: Response) => {
    res.clearCookie(COOKIE_NAME, { path: "/" });
    res.json({ authenticated: false });
  });

  return router;
}
