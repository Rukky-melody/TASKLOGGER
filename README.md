# PPA Tracker

Personal daily clinical report logger and NYSC service countdown dashboard with full authentication, built for one NYSC corps member (medical laboratory, endoscopy, histology/cytology, and scan PPA).

- **Backend:** Node.js 22+ (LTS), Express 5, Mongoose 9, MongoDB Atlas
- **Auth:** JWT in an HTTP-only, `Secure`, `SameSite=Lax` cookie, `bcryptjs` (cost 12), account lockout, rate limiting, CSRF header + Origin check
- **Frontend:** Vanilla HTML/CSS/JS (no build step), mobile-first, PWA manifest, light pastel sky-blue editorial theme
- **Privacy first:** Fields use **Patient initials or case ID** (avoid full patient names); server logs strip query strings and never log bodies, passwords, patient fields, or notes; users can permanently delete their account and all data in Settings.

---

## 1. Local Setup

### Prerequisites
- Node.js `>= 22.0.0`
- npm `>= 10`

### Quick Start (No Atlas Account Needed Yet)
Run locally with an isolated in-memory MongoDB instance and fake demo data:

```powershell
npm install
npm run dev:memory
```

Open `http://127.0.0.1:3000` and sign in with:
- **Email:** `demo@ppatracker.test`
- **Password:** `DemoPass123!`

*(In-memory data resets when the server stops.)*

### Standard Local Setup (With MongoDB Atlas)

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Generate a strong `JWT_SECRET` (at least 32 characters):
   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
3. Fill in `MONGODB_URI` and `JWT_SECRET` in `.env`.
   - **Important (`dotenv` v18):** If your password contains `#`, wrap the entire `MONGODB_URI` value in double quotes (`MONGODB_URI="..."`).
4. Start the server:
   ```powershell
   npm run dev
   ```

### Optional Demo Seed Script (Never Run in Production)
```powershell
$env:ALLOW_SEED='true'; npm run seed
```

### Run Tests
```powershell
npm test
```

Check for open handles:
```powershell
node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand --detectOpenHandles
```

---

## 2. MongoDB Atlas Setup

1. Create a free **M0** cluster on [MongoDB Atlas](https://www.mongodb.com/atlas).
2. **Database Access (least-privilege user):**
   - Create a dedicated database user (e.g. `ppa_tracker_app`) with a strong generated password.
   - Assign **Built-in Role:** `Read and write to any database` (or scope specifically to the `ppa-tracker` database using `readWrite`). Never use an Atlas admin account.
3. **Network Access (IP allowlist):**
   - For local dev: add your current IP address (`Add Current IP Address`).
   - For Render/Railway production: add your host's outbound IP addresses if available, or temporarily allow `0.0.0.0/0` only when required by dynamic egress IPs (keeping strong DB credentials and TLS mandatory).
4. **Connection String:**
   - Click **Connect → Drivers → Node.js**.
   - Copy the `mongodb+srv://...` URI and set the database name to `ppa-tracker`:
     ```text
     mongodb+srv://ppa_tracker_app:<PASSWORD>@<cluster>.mongodb.net/ppa-tracker?retryWrites=true&w=majority
     ```
   - URL-encode special characters in `<PASSWORD>` (e.g. `@` → `%40`, `#` → `%23`).
5. **Production Indexes:**
   - In `NODE_ENV=production`, Mongoose sets `autoIndex: false` to avoid unnecessary startup index rebuilds. Create indexes once after first deployment by running:
     ```powershell
     npm run db:indexes
     ```

---

## 3. Production Deployment (Render or Railway)

Both Render and Railway terminate **HTTPS** at a reverse proxy and forward HTTP to your Node app.

### Required Production Environment Variables

| Variable | Required | Value |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `MONGODB_URI` | Yes | Your MongoDB Atlas `mongodb+srv://...` URI |
| `JWT_SECRET` | Yes | At least 32 random characters (use a fresh secret for prod) |
| `TRUST_PROXY` | Yes | `1` *(defaults to `1` in production; required so Express trusts `X-Forwarded-Proto` / client IPs for rate limiting)* |
| `PORT` | Auto | Provided automatically by Render / Railway |
| `COOKIE_DOMAIN` | Optional | Leave blank for a host-only cookie (recommended) |
| `ALLOWED_ORIGINS` | Optional | Leave blank for same-origin only, or set your exact `https://...` URL |

### Render
1. Push this repository to GitHub (confirm `.env` is ignored and **not** committed).
2. On [Render](https://render.com), click **New → Web Service** and connect your repo.
3. Configure:
   - **Runtime:** Node (ensure Node 22+ via `"engines"` in `package.json`)
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Add all required environment variables in the **Environment** tab.
5. Deploy. Render provides an automatic `https://...onrender.com` certificate.

### Railway
1. Push this repository to GitHub.
2. On [Railway](https://railway.app), click **New Project → Deploy from GitHub Repo**.
3. Add all required environment variables in the **Variables** tab.
4. Railway detects `npm start` automatically and serves over HTTPS.

### HTTPS, Secure Cookies & `trust proxy` Notes
- When `NODE_ENV=production`:
  - Auth cookies are **always** issued with `HttpOnly`, `Secure`, and `SameSite=Lax`.
  - Express enables `trust proxy = 1`, HSTS (`Strict-Transport-Security`), and CSP `upgrade-insecure-requests`.
  - Rate limiting (`express-rate-limit`) uses the forwarded client IP cleanly behind the proxy.
- **Test production checklist after deploying:**
  - Confirm `GET https://<your-app>/api/health` returns `{"status":"ok"}`.
  - Sign up, verify login sets a cookie with `HttpOnly`, `Secure`, and `SameSite=Lax`.
  - Create a log for each category, customise Lab/Scan options, export CSV, save shift notes, and test on your phone (**Add to Home Screen**).

---

## 4. API Overview

All JSON endpoints live under `/api`. State-changing requests require `X-Requested-With: XMLHttpRequest` (same-origin CSRF guard) and `SameSite=Lax` cookies.

- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **User:** `PUT /api/user/dates`, `PUT /api/user/options`, `PUT /api/user/notes`, `DELETE /api/user`
- **Logs:** `GET /api/logs`, `GET /api/logs/stats`, `GET /api/logs/export`, `POST /api/logs`, `PATCH /api/logs/:id`, `DELETE /api/logs/:id` (`?permanent=true` for permanent delete), `POST /api/logs/:id/restore`
- **Health:** `GET /api/health`
