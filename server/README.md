# Portfolio & Admin CMS REST API

A production-ready, high-performance REST API built with **Express 5**, **MongoDB (Mongoose 8)**, and **TypeScript**, configured with Redis-first caching and zero-cookie stateless authentication.

---

## 1. Environment Setup

Copy `.env.example` to `.env` and fill in the values:

```bash
cp .env.example .env
```

### Environment Variables

| Variable | Description | Default |
| :--- | :--- | :--- |
| `NODE_ENV` | Environment mode (`development` \| `production` \| `test`) | `development` |
| `PORT` | Local HTTP server port | `5000` |
| `MONGODB_URI` | MongoDB Atlas replica-set connection string | *Required* |
| `CLIENT_URL` | Comma-separated allowed origins for CORS | `http://localhost:5173` |
| `JWT_SECRET` | Secret key for signing HS256 tokens (min 32 chars) | *Required* |
| `JWT_EXPIRES_IN` | Token expiration duration | `1h` |
| `BCRYPT_COST` | Salt work factor for password hashing | `12` |
| `TRUST_PROXY_HOPS` | Number of upstream reverse-proxy hops for Render | `1` |
| `CACHE_TTL_SECONDS` | In-memory and Redis cache TTL | `60` |
| `REDIS_URL` | Optional Redis connection string for sub-1ms caching | Optional |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary account cloud name | *Required* |
| `CLOUDINARY_API_KEY` | Cloudinary API Key | *Required* |
| `CLOUDINARY_API_SECRET` | Cloudinary API Secret | *Required* |
| `ADMIN_USERNAME` | Single admin username (used only by seedAdmin) | `admin` |
| `ADMIN_PASSWORD` | Single admin password (min 12 characters) | *Required* |

---

## 2. MongoDB Atlas Configuration

- **Network Access:** You must configure Network Access in MongoDB Atlas to allow `0.0.0.0/0` (Allow Access from Anywhere) because the Render free web tier operates with dynamic IP addresses without static egress IPs.
- **Database User:** Always use a strong, generated password and grant least-privilege permissions (`readWrite` scoped strictly to the `portfolio` database).
- **Replica Set:** Atlas M0 clusters provide a replica set by default, enabling atomic multi-document transactions required for the `isTop` project toggle.

---

## 3. Render Deployment Settings

When creating a new **Web Service** on Render:

- **Environment:** Node
- **Branch:** `main`
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start` (runs `node dist/server.js`)
- **Health Check Path:** `/api/health`
- **Node Version:** Add Environment Variable `NODE_VERSION` set to `20` or higher.
- **Environment Variables:** Add all production variables listed in `.env.example`.

### Keep-Warm Ping Strategy
Render free-tier web services sleep after 15 minutes of inactivity. Use an external uptime monitor (e.g., [Cron-Job.org](https://cron-job.org/) or [UptimeRobot](https://uptimerobot.com/)) to send a `GET` request to `https://<your-render-service>.onrender.com/api/health` every **10 minutes**.
> *Note: This is an infrastructure workaround for free-tier hibernation. The `/api/health` endpoint responds with zero database queries and no auth overhead.*

---

## 4. Client Integration Guidance

1. **Stateless Token Management:**
   - Store the JWT token strictly in browser memory or `sessionStorage` (never in cookies or unencrypted local storage).
   - The API uses `credentials: false` and sends zero cookies.
2. **Selective Authorization Header:**
   - Send the `Authorization: Bearer <token>` header **ONLY** when communicating with `/api/admin/*` endpoints.
   - For public `GET` requests (`/api/profile`, `/api/projects`), omit the `Authorization` header to avoid unnecessary CORS preflight (`OPTIONS`) round-trips.
3. **Handling Expiration:**
   - When any admin call returns `401 Unauthorized` or `Token expired`, clear the stored token and redirect to the login screen.
4. **Cloudinary Upload & PDF Delivery:**
   - Cloudinary signed upload parameters cannot enforce a maximum file size on direct uploads. Enforce file size caps client-side (e.g. max 5MB for images, max 10MB for resumes).
   - **PDF Delivery (Resume):** By default, Cloudinary restricts public delivery of raw PDF files (`401: deny or ACL failure`). In your [Cloudinary Console](https://console.cloudinary.com/settings/security) under **Settings > Security > PDF and ZIP files delivery**, ensure **"Allow delivery of PDF and ZIP files"** is checked.

---

## 5. Development & Seeding Scripts

```bash
# Install dependencies
npm install

# Run development server with live reload
npm run dev

# Compile TypeScript to dist/
npm run build

# Seed the single admin user
npm run seed:admin

# Seed rich demo profile and projects
npm run seed:demo

# Run compiled production server
npm start
```

---

## 6. Smoke Tests (cURL)

### 6.1 Health Check (Exempt from Rate Limits & DB Access)
```bash
curl -i http://localhost:5000/api/health
```

### 6.2 Public Reads (Cached with SWR Headers)
```bash
# Read singleton profile
curl -i http://localhost:5000/api/profile

# Read all projects
curl -i http://localhost:5000/api/projects

# Read top project
curl -i http://localhost:5000/api/projects/top

# Read project by slug
curl -i http://localhost:5000/api/projects/hyperscale-metrics-engine
```

### 6.3 Authentication
```bash
# Admin Login
curl -i -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "your_password_here"}'

# Verify Token
curl -i http://localhost:5000/api/auth/verify \
  -H "Authorization: Bearer <TOKEN>"

# Stateless Logout
curl -i -X POST http://localhost:5000/api/auth/logout
```

### 6.4 Admin Operations
```bash
# Request direct Cloudinary upload signature
curl -i -X POST http://localhost:5000/api/admin/storage/signature \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"type": "avatar"}'

# Update singleton profile
curl -i -X PUT http://localhost:5000/api/admin/profile \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "Alex Vance",
    "headline": "Fullstack Software Engineer",
    "bio": "Building scalable web apps.",
    "avatarUrl": "https://res.cloudinary.com/<CLOUD>/image/upload/v1/portfolio/avatar/pic.png",
    "resumeUrl": "https://res.cloudinary.com/<CLOUD>/raw/upload/v1/portfolio/resume/cv.pdf"
  }'

# Create project with isTop switch
curl -i -X POST http://localhost:5000/api/admin/projects \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Autonomous Agent Cluster",
    "description": "Multi-agent runtime for distributed tasks.",
    "thumbnailUrl": "https://res.cloudinary.com/<CLOUD>/image/upload/v1/portfolio/thumbnails/thumb.webp",
    "techStack": ["TypeScript", "Docker"],
    "isTop": true
  }'
```
