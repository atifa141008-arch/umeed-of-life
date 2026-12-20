# Umeed of Life — Central + Marketplace (React + Vite + Tailwind + Supabase)

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` → add Supabase URL + anon key
3. Supabase → SQL Editor: run these three files, in this order (each one is safe to run again):
   `supabase/schema.sql` → `supabase/marketplace.sql` → `supabase/dashboard.sql`
4. Supabase → Authentication → Providers → Email: (optional) turn off "Confirm email" while testing
5. Create your first central user (Auth → Users), then in SQL Editor:
   `update public.profiles set role = 'ceo' where email = 'you@example.com';`
6. First marketplace head: sign up at `/marketplace/login`, then
   `update public.profiles set role = 'marketplace_head' where email = 'head@example.com';`
   (afterwards CEO / IT Manager can assign roles from Management → Users & roles)
7. Put your marketplace logo at `public/images/umeed-marketplace-logo.png`
8. `npm run dev`

## Three separate logins
| Login page | Who | After login |
|---|---|---|
| `/management/login` | CEO, Co-CEO, Central Admin, Finance, HR, IT | `/management` (role-based dashboard) |
| `/marketplace/login` | Buyers + Marketplace Head/Staff | shop, or `/marketplace/admin` for staff |
| `/marketplace/vendor/login` | Vendors + applicants | `/marketplace/vendor/dashboard` or application status |

Each page rejects accounts of the wrong type. Sessions persist (Supabase), so people stay signed in until they sign out.

## Vendor area (no links from the shop)
`/marketplace/vendor` (info) → `/apply` → `/application-status` → `/login` → `/dashboard` (products, orders, finance, store)

## Placeholders to decide before launch
Default commission (10%) and delivery fee (PKR 250 per vendor shipment) — editable in Management → Finance.
Returns / Terms / Privacy text in `src/pages/marketplace/Policy.tsx`.

## Continue with Google
1. Google Cloud Console → APIs & Services → Credentials → create an **OAuth client ID** (Web application).
   Add this Authorized redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`
2. Supabase → Authentication → Providers → Google → enable, paste Client ID + Secret.
3. Supabase → Authentication → URL Configuration: set Site URL to your site, and add
   `http://localhost:5173/marketplace/login` and `https://<your-domain>/marketplace/login` to Redirect URLs.
4. If you already ran `schema.sql` earlier, also run `supabase/updates.sql` (stores phone / city / address from sign-up).
The website and browser dashboards use the marketplace callback. Android 1.0.2 uses separate App Links for each dashboard. Google authenticates the account. Profile roles and dashboard permissions still determine access. The vendor application asks for confirmation before converting a buyer account. The separate team registration questionnaire still uses its email sign-up flow.

For native sign-in and fallback steps see [Dashboard apps](android/README.md).

## Route map (one site, one domain)
**Central website** — `/`, `/about`, `/departments`, `/impact`, `/careers`, `/news`, `/contact`, `/essentials`, `/care`, `/workhub`, `/global`
**Central management** — `/management/login`, `/management` (+ `messages`, `impact`, `news`, `finance`, `hr`, `users`, `audit`)
**Marketplace (shopping only)** — `/marketplace`, `/categories`, `/shop`, `/product/:slug`, `/vendors`, `/about`, `/cart`, `/checkout`, `/account`, `/login`, `/returns`, `/terms`, `/privacy`
**Marketplace management** — `/marketplace/admin` (+ `vendors`, `products`, `orders`, `categories`)
**Vendors** — `/marketplace/vendor`, `/apply`, `/login`, `/application-status`, `/dashboard` (+ `products`, `orders`, `finance`, `store`)

How the areas link: central header/footer → Marketplace; Marketplace top bar + footer → Umeed of Life; vendor header/footer → Marketplace + Umeed of Life.
By design nothing on the central site or the shopping pages links to `/marketplace/vendor` — vendors reach it by its address.

## Deploy (Vercel)
Import the repo, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, deploy. `vercel.json` already rewrites every path to `index.html`,
so `yourdomain.com/marketplace` and `yourdomain.com/marketplace/vendor` open directly.

## Central dashboard (`/management`)
Full-screen dashboard with sidebar, quick-jump (Ctrl+K), notifications and animated charts. What each role sees is set in
**Access control** (CEO / Co-CEO only) and is enforced by the database (`has_perm()`), not just hidden in the menu.
Website control: Site settings (announcement bar, homepage headline, contact/social links, **marketplace open/closed switch**),
Departments (open / pause / hide), Banners, News, Impact figures, Messages.
Marketplace control: Vendor applications, Vendors, Products, Orders, Categories. Also Finance, Employees, Users & roles, Audit log.

## Vendor verification (no email verification needed)
In Supabase turn OFF **Authentication → Providers → Email → "Confirm email"** so people can register and continue straight away.
Vendors fill the full application at `/marketplace/vendor/apply` (account → about you → business → documents → store → payout → review).
The team opens **Dashboard → Vendor applications** (or `/marketplace/admin`), checks the details, documents and payout account holder,
then chooses **Approve & activate**, **Request more information** or **Decline** (a note is required and the applicant sees it).
Approved vendors can sign in to their dashboard immediately. Declined applicants can correct their details and apply again.
Already-created accounts that are stuck as "unconfirmed": run `update auth.users set email_confirmed_at = now() where email_confirmed_at is null;`
