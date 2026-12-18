# Suez Logistics – website

Website for **Suez Logistics Pvt Ltd** (freight forwarding & customs brokerage – Trivandrum, Mumbai, Dubai).

## What's included
- Marketing site (`index.html`): tracking demo, shipment rate calculator with worldwide ports & airports,
  commodity / dangerous-goods quote dialog, services, reviews, map, FAQ, contact
- Blog (`blog.html` + 7 articles), SEO + social tags, sitemap, structured data
- Backend (`server/`): saves enquiries, emails info@suezlogistics.in, WhatsApp alerts,
  password-protected admin inbox (`/admin`), customer email-code login (`/login.html`)

## Run locally
```bash
cd server
npm install
node server.js hash "your-password"        # copy the output
ADMIN_PASSWORD_HASH="<hash>" DEV_SHOW_CODE=true node server.js
# open http://localhost:3000   (admin: /admin, customers: /login.html)
```
`DEV_SHOW_CODE=true` is for local testing only – never enable it in production.

## Deploy
See [`DEPLOY.md`](DEPLOY.md) (Render + custom domain) and [`server/README.md`](server/README.md)
(email, WhatsApp and security settings).

> Secrets (admin password hash, SMTP password, WhatsApp token) live only in the hosting
> environment variables – never in this repository.
