# CyclePulse — Footwear Industrial Engineering & Factory Layout Toolkit

**CyclePulse** is a responsive Progressive Web App (PWA) for footwear manufacturing Industrial Engineers, powered by **Supabase Auth + PostgreSQL** (with `localStorage` offline caching) and client-side vector **PDF**, **CSV**, **PNG**, and **JSON** exports.

## Supabase Setup (3 Steps)

1. **Create Database Tables & RLS Policies:**
   - Open your Supabase project -> **SQL Editor** -> paste the entire contents of `schema.sql` and click **Run**.
   - This creates `profiles`, `cyclepulse_records`, `history_templates`, auto-profile signup triggers, and Row Level Security policies.
2. **Environment & Keys:**
   - Store `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` (already gitignored in `.gitignore`).
   - Run `npm install` and `npm run sync:env` (also runs on `npm run build` for Vercel) to generate `supabase-config.js` for the static HTML pages, or import `src/lib/supabase.js` directly in Vite/ESM.
3. **Promote Your First Admin & Seed Templates:**
   - Sign up via `login.html`, then run in the SQL Editor:
     ```sql
     update public.profiles set role = 'admin' where email = 'your-admin-email@company.com';
     ```
   - Sign in at `admin.html` and click **Restore Default 5** under *Global History / Reference Data Manager* to seed the 5 real-world footwear datasets (`ST-100 Boots JS`, `Sandal NH 900 JR`, `Line No. 04`, Downtime, and VSM) into `history_templates`.

## Pages & Entry Points

- **`login.html`** — User Sign In & Create Account (`supabase.auth.signInWithPassword` / `signUp`).
- **`index.html`** — Authenticated IE Workspace (`SMV Sheet`, `Line Balance`, `Factory Layout`, `Downtime Log`, `Flow Efficiency VSM`, and `History`), with `Download PDF`, `Export CSV`, and `Save` to `cyclepulse_records`.
- **`admin.html`** — Standalone Admin Console guarded by `profiles.role === 'admin'`, with KPIs, User Management (`Active` / `Suspended` / `Delete`), Read-Only User Data Audit, `history_templates` Manager, and Full System Backup JSON Export.
