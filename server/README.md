# Suez Logistics – website + enquiry inbox

This folder runs the public website **and** the backend that:

1. saves every **query** and **quote request** (with commodity / dangerous-goods details),
2. emails it to **info@suezlogistics.in**,
3. WhatsApps it to **+91 77558 88772**,
4. shows everything in a password-protected inbox at **`/admin`**.

Layout (keep it like this):

```
suez-logistics/        <- website files (index.html, logo, json …)
  server/              <- this folder (server.js, admin.html, package.json)
```

## 1. Run it (needs Node.js 18+ on your hosting / VPS)

```bash
cd server
npm install
node server.js hash "choose-a-long-password"     # prints a password hash
```

Set these environment variables (hosting panel, systemd, or a `.env` loader):

| Variable | Purpose |
|---|---|
| `ADMIN_USER` | admin username (default `admin`) |
| `ADMIN_PASSWORD_HASH` | the hash printed above. **Without it, admin login is disabled.** |
| `SESSION_SECRET` | any long random string (keeps you logged in across restarts) |
| `COOKIE_SECURE=true` | set when the site is on https (it should be) |
| `TRUST_PROXY=true` | set if behind nginx / Cloudflare so rate-limits see real IPs |
| `PORT` | default 3000 |

Then `npm start`. Put it behind HTTPS (nginx, Caddy, Cloudflare, or your host's SSL).
Admin page: `https://your-domain/admin`.

## 2. Email alerts to info@suezlogistics.in

Use your mailbox's SMTP details (Google Workspace / Zoho / cPanel mail):

```
SMTP_HOST=smtp.yourmail.com
SMTP_PORT=587
SMTP_SECURE=false          # true for port 465
SMTP_USER=info@suezlogistics.in
SMTP_PASS=********         # app password – keep it secret, never put it in the website files
MAIL_TO=info@suezlogistics.in
```

## 3. WhatsApp alerts to +91 77558 88772

WhatsApp does not allow websites to message a number directly. It needs the
**WhatsApp Business Platform (Cloud API)** from Meta (free to start):

1. Create a Meta developer app + WhatsApp Business account, add a sending number.
2. Copy the **Phone number ID** and a **permanent access token**.
3. Create & get approved a message template, e.g. name `new_enquiry`, body:
   `New enquiry {{1}} from {{2}} ({{3}}) about {{4}}`
4. Set:

```
WA_TOKEN=********
WA_PHONE_ID=123456789012345
WA_TO=917755888772
WA_TEMPLATE=new_enquiry      # required to message you first; omit only for testing within a 24h chat window
WA_TEMPLATE_LANG=en
```

Alternative: any service like Twilio WhatsApp can be swapped into `notify()` in `server.js`.

If email/WhatsApp are not configured or fail, **the enquiry is still saved** and
appears in `/admin` (each item shows the alert status).


## Customer login (email code)

Customers sign in at `/login.html` with their **email address** – no password. The server emails a
6-digit code (valid 10 minutes), and after verifying it they see **My Account** (`/account.html`):
all their own enquiries and quote requests, with live status you set in `/admin`. Signed-in customers
also get their details pre-filled on the quote form.

- **Needs the SMTP settings above** (the code is sent by email). Without SMTP, login shows
  "not available yet" – it never exposes codes. For local testing only, set `DEV_SHOW_CODE=true`
  to display the code on screen. **Never enable this in production.**
- Customers see only enquiries made with the same email they signed in with. Internal notes and
  alert status are never shown to them.
- Protections: codes expire in 10 min, 5 wrong tries cancel a code, max 4 codes/hour per email and
  10/hour per IP, signed HttpOnly SameSite=Strict cookie (7 days), separate from the admin session.
- Customer emails are kept in `server/data/customers.json` – back it up and mention it in your privacy policy.

## Admin inbox features

Search and filter, status (New → In progress → Replied → Closed), internal notes,
one-click **Reply on WhatsApp / email**, CSV export, delete.

## Security built in

- Admin password stored only as a salted scrypt hash; constant-time checks.
- Signed, HttpOnly, SameSite=Strict session cookie (12 h); logout supported.
- Login locked for 15 min after 5 wrong attempts per IP; enquiry form limited to 10/hour per IP.
- Honeypot field against bots; input length limits; CSV formula-injection guarded.
- Server never serves `server/`, `data/` or dotfiles. Admin page is `noindex`.
- Enquiries are stored in `server/data/enquiries.json` – **back this folder up** and don't expose it.
  You are collecting customers' personal data; mention it in a privacy policy.
