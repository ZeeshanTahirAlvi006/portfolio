ROLE
Act as a senior backend engineer. Build a production-ready REST API for a single-owner personal portfolio using Express 5 and MongoDB (Mongoose 8). Follow every constraint below exactly. Where a decision is not specified, choose the simplest secure default and list it under "Assumptions". No placeholders, TODOs, pseudo-code, or elided code.

## 0. CONTEXT AND DEPLOYMENT
- Client: React (Vite) SPA on Vercel (web client, not mobile).
- API: Render free web service (single instance, sleeps after 15 min idle, ephemeral filesystem, no static IP, TLS terminated by Render's proxy).
- Database: MongoDB Atlas M0 (replica set, transactions available), same region as Render.
- Auth model: stateless Bearer JWT in the Authorization header. NO cookies anywhere: do not use cookie-parser, do not set cookies, CORS runs with credentials disabled.
- One admin (the portfolio owner). Public visitors only read.

## 1. RUNTIME AND DEPENDENCIES
- Node >=20, CommonJS. Express 5 propagates async errors natively: do NOT add asyncHandler wrappers or express-async-errors.
- Dependencies, and only these: express@5, mongoose@8, dotenv, cors, helmet, compression, express-rate-limit (use the `limit` option, not deprecated `max`), bcryptjs, jsonwebtoken, cloudinary, zod@3.
- Do NOT use cookie-parser or express-mongo-sanitize (it breaks on Express 5's read-only req.query). Prevent NoSQL injection with strict zod schemas, `mongoose.set('sanitizeFilter', true)`, ObjectId validation, and never passing raw req.body/req.query into a Mongo filter or update.
- State the major version of every dependency under Assumptions and do not use APIs you are unsure exist in that major.
- package.json: "engines": {"node": ">=20"}; scripts: start (node server.js), dev (node --watch server.js), seed:admin (node scripts/seedAdmin.js).

## 2. DIRECTORY STRUCTURE (items marked + are additions to the original layout)
server/
├── src/
│   ├── config/        db.js, cloudinary.js, env.js (+)
│   ├── controllers/   authController.js, profileController.js, projectController.js, storageController.js (+)
│   ├── middleware/    authGuard.js, rateLimiter.js, errorHandler.js, validate.js (+), cacheControl.js (+)
│   ├── models/        Admin.js, Profile.js, Project.js
│   ├── routes/        authRoutes.js, publicRoutes.js, adminRoutes.js
│   ├── services/      storageService.js
│   ├── validators/    authSchemas.js (+), profileSchemas.js (+), projectSchemas.js (+), storageSchemas.js (+), common.js (+)
│   ├── utils/         AppError.js (+), cache.js (+), slug.js (+)
│   └── app.js
├── scripts/seedAdmin.js
├── server.js
├── package.json
├── .env.example
├── .gitignore (+)
└── README.md (+)

## 3. ENVIRONMENT (config/env.js + .env.example)
- Variables: NODE_ENV, PORT (default 5000), MONGODB_URI, CLIENT_URL (comma-separated allowed origins), JWT_SECRET (min 32 chars), JWT_EXPIRES_IN (default 1h), BCRYPT_COST (default 12), TRUST_PROXY_HOPS (default 1), CACHE_TTL_SECONDS (default 60), CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD.
- Validate with zod at startup. On failure print a clear list of missing/invalid variable names (never values) and exit(1).
- ADMIN_USERNAME / ADMIN_PASSWORD are validated only by scripts/seedAdmin.js (password >= 12 chars), not at server startup.
- .env.example lists every variable with a short comment and no real secrets.

## 4. APP SETUP
- app.js exports the Express app; server.js connects to Mongo, then listens (separation for testability).
- Order: app.disable('x-powered-by'); app.set('trust proxy', TRUST_PROXY_HOPS); helmet(); compression(); express.json({ limit: '100kb' }); CORS; routes; 404 handler; errorHandler.
- CORS: origin allowlist parsed from CLIENT_URL; allow requests with no Origin header (curl, health checks); reject other origins with AppError(403, 'Origin not allowed'); methods GET, POST, PUT, DELETE, OPTIONS; allowedHeaders Authorization, Content-Type; credentials: false; maxAge: 600.
- Cache headers (middleware/cacheControl.js): public GET routes send `Cache-Control: public, max-age=60, stale-while-revalidate=300`; everything under /api/auth and /api/admin sends `Cache-Control: no-store`. Keep Express's default ETag.
- GET /api/health returns 200 { success: true, status: "ok", uptime } with NO database access, no auth, no-store, and exempt from all rate limiters. (Used by Render's health check and an external keep-warm pinger.)
- Global limiter on /api (excluding /api/health): 100 requests per minute per IP, standardHeaders, JSON body on rejection.
- server.js: mongoose serverSelectionTimeoutMS 5000; await Project.init() and Profile.init() so indexes (including the partial unique one) exist before listening; listen on PORT; graceful shutdown on SIGTERM/SIGINT (stop accepting connections, close Mongo, force-exit after 10s); on unhandledRejection log and exit(1).

## 5. MODELS (all with timestamps: true)
1. Admin: username (String, required, unique, trim, lowercase), passwordHash (String, required).
2. Profile (singleton): key (String, default 'singleton', unique, immutable), fullName, headline, bio, avatarUrl, resumeUrl (all String, required), socialLinks: [{ platform: String, url: String, _id: false }].
3. Project: title (required), slug (required, unique, lowercase, trim), description (required), thumbnailUrl (required), techStack: [String], liveUrl: String, repoUrl: String, isTop (Boolean, default false), order (Number, default 0).
   Indexes (exactly these; do NOT create { isTop: -1, order: 1 }):
   - { order: 1, createdAt: -1 }  (serves the list sort and its tiebreaker)
   - { createdAt: -1 }  (serves the "most recent" fallback)
   - { isTop: 1 } with { unique: true, partialFilterExpression: { isTop: true } }  (DB-level guarantee of at most one top project)
   - slug unique index (via schema)
- Public reads use .lean() and exclude __v and key.

## 6. VALIDATION (validators/ + middleware/validate.js)
- Every write endpoint validates body/params with zod .strict() schemas (unknown fields -> 400). Only whitelisted fields ever reach Mongoose. Trim strings.
- Length limits: fullName <=100, headline <=160, bio <=3000, title <=120, description <=2000, techStack <=30 items of <=40 chars, socialLinks <=10 items (platform: trimmed lowercase string <=30 chars, free-form), URLs <=2048 chars.
- avatarUrl, resumeUrl, thumbnailUrl must be https URLs whose host is res.cloudinary.com and whose path starts with /<CLOUDINARY_CLOUD_NAME>/.
- liveUrl, repoUrl, socialLinks[].url must use http: or https: only (reject javascript:, data:, etc.). liveUrl/repoUrl may be omitted or an empty string.
- :id params must pass mongoose.isValidObjectId; :slug params must match /^[a-z0-9]+(?:-[a-z0-9]+)*$/ (max 80).
- PUT means partial update of whitelisted fields (document this in README). Exception: PUT /api/admin/profile requires ALL required fields when no profile exists yet (use a create schema when Profile.exists({ key: 'singleton' }) is falsy, otherwise the partial update schema).

## 7. AUTH (bearer, no registration)
- No public registration route. scripts/seedAdmin.js: load env, validate ADMIN_USERNAME (trim, lowercase) and ADMIN_PASSWORD (>=12 chars), connect, hash with bcryptjs.hash(password, BCRYPT_COST), upsert the admin by username, then delete any other Admin documents so exactly one remains (log that count). Never print the password or hash. Disconnect and exit 0 on success, 1 on failure.
- POST /api/auth/login: limiter of 5 requests per 15 minutes per IP with skipSuccessfulRequests: true, standardHeaders, JSON rejection body. Body { username, password } (username trimmed/lowercased <=50 chars; password 1-72 chars because bcrypt truncates beyond 72 bytes). Constant-time behavior: always run bcrypt.compare against either the stored hash or a module-level DUMMY_HASH generated at startup with the same cost; unknown user and wrong password return the same 401 { success: false, message: "Invalid credentials" }. On success sign a JWT (payload { sub: String(admin._id), username }, algorithm HS256, expiresIn JWT_EXPIRES_IN, issuer "portfolio-api") and return 200 { success: true, token, tokenType: "Bearer", expiresIn: <seconds, computed from the decoded exp - iat> }. No cookies.
- POST /api/auth/logout: stateless; returns 200 { success: true, message } telling the client to discard the token. Document in README that tokens cannot be revoked before expiry and that rotating JWT_SECRET revokes all sessions.
- GET /api/auth/verify: behind authGuard; returns { success: true, authenticated: true, username }.
- authGuard.js: read the Authorization header, require the scheme "Bearer" (case-insensitive) followed by the token; jwt.verify with algorithms: ['HS256'] and issuer "portfolio-api"; attach req.admin = decoded; on missing/invalid token respond 401 { success: false, message: "Unauthorized" } (message "Token expired" for TokenExpiredError).

## 8. STORAGE (direct-to-Cloudinary, never process files in Express)
- services/storageService.js exports generateUploadSignature(type) where type is one of "avatar" | "thumbnail" | "resume". Server-controlled parameters per type:
  - avatar: folder portfolio/avatar, resource_type image, allowed_formats jpg,jpeg,png,webp
  - thumbnail: folder portfolio/thumbnails, resource_type image, allowed_formats jpg,jpeg,png,webp
  - resume: folder portfolio/resume, resource_type raw, allowed_formats pdf
- Generate timestamp (seconds) and sign { timestamp, folder, allowed_formats } with cloudinary.utils.api_sign_request(params, CLOUDINARY_API_SECRET). The client must send exactly the returned folder and allowed_formats plus api_key, timestamp, signature, file.
- POST /api/admin/storage/signature (authGuard, no-store, dedicated limiter of 20 requests per 15 minutes per IP). Body { type } validated as the enum above. Returns { success: true, data: { timestamp, signature, apiKey, cloudName, folder, allowedFormats, resourceType, uploadUrl } } where uploadUrl is https://api.cloudinary.com/v1_1/<cloudName>/<resourceType>/upload. Never return the API secret.

## 9. ENDPOINT CONTRACT
Response envelope: success -> { success: true, data } (or { success: true, message } for delete/logout); failure -> { success: false, message }.
Public (no auth, cached headers):
- GET /api/profile -> the singleton profile; 404 "Profile not set up" if none.
- GET /api/projects -> all projects sorted { order: 1, createdAt: -1 }.
- GET /api/projects/top -> the project with isTop === true; if none, the most recent by createdAt; 404 if there are no projects. Register this route BEFORE /api/projects/:slug.
- GET /api/projects/:slug -> one project by slug; 404 if missing.
Admin (all behind authGuard, no-store):
- PUT /api/admin/profile -> upsert the singleton: findOneAndUpdate({ key: 'singleton' }, { $set: data, $setOnInsert: { key: 'singleton' } }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }); on a duplicate-key race retry once.
- POST /api/admin/projects -> create (201). slug is optional: if omitted, generate from the title (lowercase, [a-z0-9-], collapse dashes, max 80, fallback "project") and on collision append -2, -3, ... (retry on E11000 up to 5 times); if a supplied slug is taken return 409. If isTop is true, run the switch below.
- PUT /api/admin/projects/:id -> partial update; 404 if missing; 409 if a supplied slug is taken. If isTop: true is passed, run the switch below.
- DELETE /api/admin/projects/:id -> delete; 404 if missing. Do not auto-promote another project (the /top fallback covers it).
- POST /api/admin/storage/signature -> see section 8.
- isTop switch (POST and PUT): inside a Mongoose transaction (session.withTransaction), updateMany({ _id: { $ne: id }, isTop: true }, { $set: { isTop: false } }, { session }) and then write the target document with { session }, so exactly one project is top. The partial unique index is the backstop. Skip the transaction when isTop is not being set to true.

## 10. ERROR HANDLING (middleware/errorHandler.js + utils/AppError.js)
- Express 5 forwards rejected async handlers automatically. The handler returns { success: false, message } with:
  - ZodError -> 400 (message summarizes issues as "path: message")
  - Mongoose ValidationError and CastError -> 400
  - Mongo duplicate key (code 11000) -> 409 "Duplicate value for <field>"
  - JsonWebTokenError, TokenExpiredError -> 401
  - malformed JSON (type entity.parse.failed) -> 400 "Invalid JSON"; body too large (entity.too.large) -> 413
  - AppError -> its statusCode; anything else -> 500
- In production, mask all 5xx messages as "Internal server error". Always console.error the full error (with stack) server-side. Never send stacks or Mongo internals to the client.

## 11. CACHING
- utils/cache.js: in-process Map with TTL (CACHE_TTL_SECONDS), get/set/del/clear. Public controllers read-through for profile, projects list, top project, and project-by-slug (cache successful results only). Every successful admin write calls cache.clear(). No Redis.

## 12. OUTPUT FORMAT AND PROCESS
1. First output ONLY: (a) a file manifest listing every file with a one-line purpose, and (b) an "Assumptions" list (including dependency majors). Then output Batch 1 and STOP. Wait for me to say "continue" before each further batch.
2. Batch 1: package.json, .env.example, .gitignore, config/, utils/, models/, validators/.
   Batch 2: middleware/, services/, app.js, server.js, scripts/seedAdmin.js.
   Batch 3: controllers/, routes/, README.md.
3. Every file in its own code block, preceded by its path (e.g. "// server/src/app.js"), complete and copy-paste ready.
4. README.md must contain: env setup; Atlas notes (Network Access must allow 0.0.0.0/0 because Render free has no static IP, so use a strong password and a least-privilege DB user); Render settings (build: npm install, start: npm start, health check path /api/health, env vars, NODE_VERSION); a keep-warm note (ping /api/health every ~10 minutes from an external cron service; note it is a workaround); frontend guidance (keep the token in memory or sessionStorage, send Authorization only on admin calls so public GETs stay simple non-preflighted requests, handle 401 by logging out); a note that Cloudinary signed params cannot cap file size (enforce size client-side or via your Cloudinary account settings); curl smoke tests for every endpoint.
5. After Batch 3, run a self-check: a table mapping each contract endpoint to the file and function implementing it, then confirm each of: no cookies anywhere; every /api/admin route behind authGuard; isTop transaction on both POST and PUT; signature signs folder + allowed_formats + timestamp; env fail-fast; URL validators applied; all indexes in section 5 present; no unlisted dependencies. List any gap you find and fix it.