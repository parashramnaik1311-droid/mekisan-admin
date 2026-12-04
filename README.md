# Me-Kisan OS • Admin Control Center

Dedicated, security-hardened Next.js operations & moderation console sharing the live Me-Kisan OS Supabase PostgreSQL database across the Buyer, Seller, and Delivery Partner apps.

## Security Architecture
- **Edge Route Guard (`src/middleware.ts`)**: Cryptographically verifies the HMAC-SHA256 `mekisan_admin_session` cookie and checks `ADMIN_ALLOWED_EMAILS` before serving any page or `/api/admin/*` endpoint.
- **Dual Authentication (`POST /api/auth/login`)**: Supports whitelisted Admin Passcode (`ADMIN_PASSCODE`, constant-time SHA-256 compare) or Supabase Auth email/password (`ADMIN_ALLOWED_EMAILS` enforced).
- **Brute-Force Protection (`src/lib/rateLimit.ts`)**: Blocks repeated failed sign-in attempts per client IP (`429 Too Many Requests`).
- **CSRF Origin Guard (`src/lib/adminAuth.ts`)**: Rejects cross-origin mutating requests (`POST`, `PATCH`).
- **Server-Only Service Role (`src/lib/supabaseAdmin.ts`)**: `SUPABASE_SERVICE_ROLE_KEY` never leaves the server runtime.
- **Security Headers (`next.config.ts`)**: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, `Referrer-Policy`, `Permissions-Policy`.

## Environment Variables (Vercel / Netlify)
Configure these in your hosting dashboard before deploying (see `.env.example`):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_ALLOWED_EMAILS` (comma-separated allowed admin emails)
- `ADMIN_PASSCODE` (minimum 8 chars strong secret)
- `ADMIN_SESSION_SECRET` (minimum 32 chars random hex string)
