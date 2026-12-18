"use strict";

const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const helmet = require("helmet");
const session = require("express-session");
const rateLimit = require("express-rate-limit");
const { Pool } = require("pg");
const connectPgSimple = require("connect-pg-simple");
const { OAuth2Client } = require("google-auth-library");

const REQUIRED_SESSION_SECRET_LENGTH = 32;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PROFILE_NAME = 60;

function requiredEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error("Missing required environment variable: " + name);
  return value.trim();
}

const NODE_ENV = process.env.NODE_ENV || "development";
const PORT = Number(process.env.PORT || 3000);
const APP_URL = requiredEnv("APP_URL").replace(/\\/+$/, "");
const APP_URL_PARSED = new URL(APP_URL);
if (APP_URL_PARSED.pathname !== "/" || APP_URL_PARSED.search || APP_URL_PARSED.hash) {
  throw new Error("APP_URL must be an origin only, without a path, query, or fragment.");
}
const DATABASE_URL = requiredEnv("DATABASE_URL");
const SESSION_SECRET = requiredEnv("SESSION_SECRET");

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}
if (SESSION_SECRET.length < REQUIRED_SESSION_SECRET_LENGTH) {
  throw new Error("SESSION_SECRET must contain at least 32 characters.");
}
if (NODE_ENV === "production" && !APP_URL.startsWith("https://")) {
  throw new Error("APP_URL must use HTTPS in production.");
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error.message);
});

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      formAction: ["'self'", "https://accounts.google.com", "https://oauth.yandex.ru"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", "data:", "https://avatars.yandex.net", "https://*.googleusercontent.com"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"]
    }
  },
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

app.use(express.json({ limit: "10kb", strict: true }));

const PgSessionStore = connectPgSimple(session);
const sessionStore = new PgSessionStore({
  pool,
  tableName: "cryptex_sessions",
  createTableIfMissing: true,
  pruneSessionInterval: 15 * 60
});

app.use(session({
  name: "cryptex.sid",
  secret: SESSION_SECRET,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_TTL_MS,
    path: "/"
  }
}));

app.use((req, res, next) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/auth/")) {
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("Pragma", "no-cache");
  }
  next();
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Слишком много попыток. Попробуйте позже." }
});

const googleClientId = process.env.GOOGLE_CLIENT_ID || "";
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
const yandexClientId = process.env.YANDEX_CLIENT_ID || "";
const yandexClientSecret = process.env.YANDEX_CLIENT_SECRET || "";

const googleConfigured = Boolean(googleClientId && googleClientSecret);
const yandexConfigured = Boolean(yandexClientId && yandexClientSecret);
const googleClient = googleConfigured
  ? new OAuth2Client(googleClientId, googleClientSecret, APP_URL + "/auth/google/callback")
  : null;

const redirectUris = {
  google: APP_URL + "/auth/google/callback",
  yandex: APP_URL + "/auth/yandex/callback"
};

function randomBase64Url(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

function createPkcePair() {
  const verifier = randomBase64Url(48);
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => error ? reject(error) : resolve());
  });
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => error ? reject(error) : resolve());
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => error ? reject(error) : resolve());
  });
}

function providerConfigured(provider) {
  return provider === "google" ? googleConfigured : provider === "yandex" ? yandexConfigured : false;
}

function authFailure(res, reason = "failed") {
  return res.redirect("/?auth=error&reason=" + encodeURIComponent(reason));
}

function consumeOAuthFlow(req, provider, state) {
  const flow = req.session.oauthFlow;
  delete req.session.oauthFlow;

  if (!flow || flow.provider !== provider || Date.now() - flow.createdAt > 10 * 60 * 1000) {
    return null;
  }
  if (!safeEqual(flow.state, state)) return null;
  return flow;
}

async function startOAuth(req, res, provider) {
  if (!providerConfigured(provider)) {
    return res.status(503).json({ error: "Этот способ входа ещё не настроен." });
  }

  const state = randomBase64Url();
  const pkce = createPkcePair();
  const nonce = provider === "google" ? randomBase64Url() : null;

  req.session.oauthFlow = {
    provider,
    state,
    verifier: pkce.verifier,
    nonce,
    createdAt: Date.now()
  };
  await saveSession(req);

  const authorizationUrl = provider === "google"
    ? new URL("https://accounts.google.com/o/oauth2/v2/auth")
    : new URL("https://oauth.yandex.ru/authorize");

  authorizationUrl.searchParams.set("response_type", "code");
  authorizationUrl.searchParams.set("client_id", provider === "google" ? googleClientId : yandexClientId);
  authorizationUrl.searchParams.set("redirect_uri", redirectUris[provider]);
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set("code_challenge", pkce.challenge);
  authorizationUrl.searchParams.set("code_challenge_method", "S256");

  if (provider === "google") {
    authorizationUrl.searchParams.set("scope", "openid email profile");
    authorizationUrl.searchParams.set("nonce", nonce);
    authorizationUrl.searchParams.set("prompt", "select_account");
  } else {
    authorizationUrl.searchParams.set("scope", "login:info login:email login:avatar");
  }

  return res.redirect(authorizationUrl.toString());
}

async function exchangeAuthorizationCode(url, fields, basicCredentials) {
  const body = new URLSearchParams(fields);
  const headers = { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" };
  if (basicCredentials) {
    headers.Authorization = "Basic " + Buffer.from(basicCredentials).toString("base64");
  }

  const response = await fetch(url, { method: "POST", headers, body });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.error) {
    throw new Error("OAuth token exchange failed");
  }
  return result;
}

function normalizeName(value, fallback) {
  const safe = typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  return (safe || fallback || "Пользователь").slice(0, MAX_PROFILE_NAME);
}

function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function normalizeAvatar(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const allowed = url.protocol === "https:" &&
      (url.hostname === "avatars.yandex.net" || url.hostname.endsWith(".googleusercontent.com"));
    return allowed ? url.toString() : null;
  } catch (_) {
    return null;
  }
}

async function findOrCreateUser(identity) {
  const result = await pool.query(
    `INSERT INTO cryptex_users
       (provider, provider_user_id, email, display_name, avatar_url, last_login_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (provider, provider_user_id)
     DO UPDATE SET
       email = COALESCE(EXCLUDED.email, cryptex_users.email),
       display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), cryptex_users.display_name),
       avatar_url = COALESCE(EXCLUDED.avatar_url, cryptex_users.avatar_url),
       updated_at = NOW(),
       last_login_at = NOW()
     RETURNING id, provider, email, display_name, avatar_url, created_at, last_login_at`,
    [
      identity.provider,
      identity.providerUserId,
      normalizeEmail(identity.email),
      normalizeName(identity.displayName, identity.provider === "google" ? "Пользователь Google" : "Пользователь Яндекса"),
      normalizeAvatar(identity.avatarUrl)
    ]
  );
  return result.rows[0];
}

function publicUser(row) {
  return {
    id: row.id,
    provider: row.provider,
    email: row.email,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at
  };
}

async function completeLogin(req, res, identity) {
  const user = await findOrCreateUser(identity);
  await regenerateSession(req);
  req.session.userId = user.id;
  req.session.csrfToken = randomBase64Url();
  await saveSession(req);
  return res.redirect("/?auth=success");
}

async function getGoogleIdentity(code, flow) {
  const tokens = await exchangeAuthorizationCode("https://oauth2.googleapis.com/token", {
    code,
    client_id: googleClientId,
    client_secret: googleClientSecret,
    redirect_uri: redirectUris.google,
    grant_type: "authorization_code",
    code_verifier: flow.verifier
  });

  if (!tokens.id_token) throw new Error("Google did not return an ID token.");
  const ticket = await googleClient.verifyIdToken({
    idToken: tokens.id_token,
    audience: googleClientId
  });
  const payload = ticket.getPayload();

  if (!payload || payload.nonce !== flow.nonce || !payload.sub || payload.email_verified !== true) {
    throw new Error("Google identity validation failed.");
  }

  return {
    provider: "google",
    providerUserId: String(payload.sub),
    email: payload.email || null,
    displayName: payload.name || payload.given_name || "Пользователь Google",
    avatarUrl: payload.picture || null
  };
}

async function getYandexIdentity(code, flow) {
  const tokens = await exchangeAuthorizationCode("https://oauth.yandex.ru/token", {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUris.yandex,
    code_verifier: flow.verifier
  }, yandexClientId + ":" + yandexClientSecret);

  if (!tokens.access_token) throw new Error("Yandex did not return an access token.");

  const response = await fetch("https://login.yandex.ru/info?format=json", {
    headers: {
      Authorization: "OAuth " + tokens.access_token,
      Accept: "application/json"
    }
  });
  if (!response.ok) throw new Error("Yandex user information request failed.");
  const profile = await response.json();

  if (!profile.id) throw new Error("Yandex user ID is missing.");
  const avatarUrl = profile.default_avatar_id && !profile.is_avatar_empty
    ? "https://avatars.yandex.net/get-yapic/" + encodeURIComponent(String(profile.default_avatar_id)) + "/islands-200"
    : null;

  return {
    provider: "yandex",
    providerUserId: String(profile.id),
    email: profile.default_email || null,
    displayName: profile.real_name || profile.display_name || profile.login || "Пользователь Яндекса",
    avatarUrl
  };
}

async function finishOAuth(req, res, provider) {
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const flow = consumeOAuthFlow(req, provider, state);
  await saveSession(req);

  if (!flow) return authFailure(res);
  if (req.query.error) return authFailure(res, req.query.error === "access_denied" ? "cancelled" : "failed");
  if (typeof req.query.code !== "string" || !req.query.code) return authFailure(res);

  try {
    const identity = provider === "google"
      ? await getGoogleIdentity(req.query.code, flow)
      : await getYandexIdentity(req.query.code, flow);
    return await completeLogin(req, res, identity);
  } catch (error) {
    console.error(provider + " sign-in failed:", error.message);
    return authFailure(res);
  }
}

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function requireSignedIn(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Требуется войти в аккаунт." });
  }
  return next();
}

function requireCsrf(req, res, next) {
  const supplied = req.get("X-CSRF-Token") || "";
  const expected = req.session.csrfToken || "";
  if (!safeEqual(supplied, expected)) {
    return res.status(403).json({ error: "Проверка безопасности не пройдена. Обновите страницу." });
  }
  return next();
}

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    return res.json({
      ok: true,
      database: true,
      providers: { google: googleConfigured, yandex: yandexConfigured }
    });
  } catch (_) {
    return res.status(503).json({
      ok: false,
      database: false,
      providers: { google: false, yandex: false }
    });
  }
});

app.get("/api/me", requireSignedIn, asyncHandler(async (req, res) => {
  const result = await pool.query(
    `SELECT id, provider, email, display_name, avatar_url, created_at, last_login_at
       FROM cryptex_users WHERE id = $1 LIMIT 1`,
    [req.session.userId]
  );
  if (!result.rowCount) {
    await destroySession(req);
    return res.status(401).json({ error: "Аккаунт не найден." });
  }
  if (!req.session.csrfToken) {
    req.session.csrfToken = randomBase64Url();
    await saveSession(req);
  }
  return res.json({ user: publicUser(result.rows[0]), csrfToken: req.session.csrfToken });
}));

app.patch("/api/profile", requireSignedIn, requireCsrf, asyncHandler(async (req, res) => {
  const displayName = typeof req.body?.displayName === "string"
    ? req.body.displayName.replace(/[\u0000-\u001f\u007f]/g, "").trim()
    : "";

  if (!displayName || displayName.length > MAX_PROFILE_NAME) {
    return res.status(400).json({ error: "Имя должно содержать от 1 до 60 символов." });
  }

  const result = await pool.query(
    `UPDATE cryptex_users
       SET display_name = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING id, provider, email, display_name, avatar_url, created_at, last_login_at`,
    [displayName, req.session.userId]
  );
  if (!result.rowCount) return res.status(404).json({ error: "Аккаунт не найден." });
  return res.json({ user: publicUser(result.rows[0]) });
}));

app.post("/api/logout", requireSignedIn, requireCsrf, asyncHandler(async (req, res) => {
  await destroySession(req);
  res.clearCookie("cryptex.sid", {
    httpOnly: true,
    secure: NODE_ENV === "production",
    sameSite: "lax",
    path: "/"
  });
  return res.json({ ok: true });
}));

app.get("/auth/google", authLimiter, async (req, res, next) => {
  try { return await startOAuth(req, res, "google"); } catch (error) { return next(error); }
});
app.get("/auth/yandex", authLimiter, async (req, res, next) => {
  try { return await startOAuth(req, res, "yandex"); } catch (error) { return next(error); }
});
app.get("/auth/google/callback", authLimiter, async (req, res, next) => {
  try { return await finishOAuth(req, res, "google"); } catch (error) { return next(error); }
});
app.get("/auth/yandex/callback", authLimiter, async (req, res, next) => {
  try { return await finishOAuth(req, res, "yandex"); } catch (error) { return next(error); }
});

app.use(express.static(path.join(__dirname, "public"), {
  index: "index.html",
  dotfiles: "ignore",
  etag: true,
  maxAge: "5m",
  setHeaders(res, filePath) {
    if (path.basename(filePath) === "index.html") res.setHeader("Cache-Control", "no-cache");
  }
}));

app.use((req, res) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/auth/")) {
    return res.status(404).json({ error: "Маршрут не найден." });
  }
  return res.status(404).send("Страница не найдена.");
});

app.use((error, _req, res, _next) => {
  console.error("Request failed:", error.message);
  if (res.headersSent) return;
  return res.status(500).json({ error: "Внутренняя ошибка сервера. Попробуйте позже." });
});

async function start() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cryptex_users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      provider VARCHAR(16) NOT NULL CHECK (provider IN ('google', 'yandex')),
      provider_user_id TEXT NOT NULL,
      email VARCHAR(254),
      display_name VARCHAR(60) NOT NULL,
      avatar_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (provider, provider_user_id)
    )
  `);
  app.listen(PORT, "0.0.0.0", () => {
    console.log("CRYPTEX server listening on port " + PORT);
  });
}

start().catch((error) => {
  console.error("CRYPTEX could not start:", error.message);
  process.exit(1);
});

process.on("SIGTERM", async () => {
  await pool.end().catch(() => {});
  process.exit(0);
});
