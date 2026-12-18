# Deploying the Suez Logistics website (Render + your domain)

Everything works after this: website, blog, enquiry inbox, admin login, customer login,
email + WhatsApp alerts. About 20 minutes. Estimated hosting cost: Render "Starter" plan
(a persistent disk is required so enquiries are not lost) – check Render's current pricing.

## 1. Put the code on GitHub
Create a **private** GitHub repository and push this whole folder (the folder that contains
`index.html`, `Dockerfile`, `render.yaml` and `server/`). Do **not** commit passwords –
`.gitignore` already excludes `.env` and `server/data`.

## 2. Make your admin password hash
On any computer with Node.js:
```bash
cd server && npm install && node server.js hash "choose-a-long-password"
```
Copy the long `xxxx:yyyy` output. (The password itself is never stored anywhere.)

## 3. Create the service on Render
1. render.com → **New → Blueprint** → connect the GitHub repo → it reads `render.yaml`.
2. Fill the prompted secrets:
   - `ADMIN_PASSWORD_HASH` – the hash from step 2
   - `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` – your info@suezlogistics.in mailbox SMTP details
     (Google Workspace: smtp.gmail.com + an App Password; Zoho: smtp.zoho.in; cPanel: your mail server)
   - `WA_TOKEN`, `WA_PHONE_ID` – from Meta WhatsApp Cloud API (see `server/README.md`); leave blank to skip WhatsApp for now
3. **Apply**. First build takes a few minutes.

## 4. Connect your domain
Render service → **Settings → Custom Domains** → add `www.suezlogistics.in` (and `suezlogistics.in`).
At your domain registrar add the DNS records Render shows (usually a CNAME for `www`).
HTTPS is issued automatically. The site is already set up for `https://www.suezlogistics.in/`
(canonical links, sitemap, share images).

## 5. Test it (5 minutes)
- Open the site → submit the contact form → check it arrives at info@suezlogistics.in (and WhatsApp).
- `https://www.suezlogistics.in/admin` → sign in → you should see that enquiry.
- `https://www.suezlogistics.in/login.html` → enter your email → code arrives → "My Account" opens.

## 6. After launch
- Add the site to **Google Search Console** and submit `https://www.suezlogistics.in/sitemap.xml`.
- Create/claim a **Google Business Profile** for each office.
- Back up the `/data` disk (Render offers disk snapshots). It holds customers' details – add a privacy policy.
- To update the site later, change files in GitHub – Render redeploys automatically.

## Cheaper alternative
Any VPS with Node 18+: copy the folder, `cd server && npm install`, set the environment variables from
`server/.env.example`, run `node server.js` under `pm2` or systemd, and put Caddy/nginx in front for HTTPS.
