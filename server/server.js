'use strict';
/**
 * Suez Logistics – website + enquiry backend
 *  - serves the public website
 *  - POST /api/enquiry        : stores a query / quote request, emails + WhatsApps the team
 *  - /admin                   : password-protected enquiry inbox (admin only)
 * No framework; only dependency is nodemailer (email).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------- CLI helper: node server.js hash "my password" ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${h}`;
}
function verifyPassword(pw, stored) {
  try {
    const [salt, h] = stored.split(':');
    const a = Buffer.from(h, 'hex');
    const b = crypto.scryptSync(pw, salt, 64);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}
if (process.argv[2] === 'hash') {
  if (!process.argv[3]) { console.error('Usage: node server.js hash "your-password"'); process.exit(1); }
  console.log(hashPassword(process.argv[3]));
  process.exit(0);
}

// ---------- config ----------
const env = process.env;
const CFG = {
  port: +env.PORT || 3000,
  siteDir: path.resolve(env.SITE_DIR || path.join(__dirname, '..')),
  dataDir: path.resolve(env.DATA_DIR || path.join(__dirname, 'data')),
  adminUser: env.ADMIN_USER || 'admin',
  adminHash: env.ADMIN_PASSWORD_HASH || '',
  secret: env.SESSION_SECRET || '',
  secureCookie: env.COOKIE_SECURE === 'true',
  mailTo: env.MAIL_TO || 'info@suezlogistics.in,sales@suezlogistics.in',
  mailFrom: env.MAIL_FROM || env.SMTP_USER || 'info@suezlogistics.in',
  smtp: env.SMTP_HOST ? { host: env.SMTP_HOST, port: +env.SMTP_PORT || 587, secure: env.SMTP_SECURE === 'true', auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined } : null,
  waToken: env.WA_TOKEN || '',
  waPhoneId: env.WA_PHONE_ID || '',
  waTo: (env.WA_TO || '917755888772').replace(/\D/g, ''),
  waTemplate: env.WA_TEMPLATE || '',
  waLang: env.WA_TEMPLATE_LANG || 'en',
};
if (!CFG.secret) { CFG.secret = crypto.randomBytes(32).toString('hex'); console.warn('! SESSION_SECRET not set – admin sessions reset on every restart'); }
if (!CFG.adminHash) console.warn('! ADMIN_PASSWORD_HASH not set – admin login is DISABLED. Run: node server.js hash "your-password"');
if (!CFG.smtp) console.warn('! SMTP_HOST not set – email alerts are OFF (enquiries are still saved)');
if (!CFG.waToken || !CFG.waPhoneId) console.warn('! WA_TOKEN / WA_PHONE_ID not set – WhatsApp alerts are OFF (enquiries are still saved)');

fs.mkdirSync(CFG.dataDir, { recursive: true });
const DB_FILE = path.join(CFG.dataDir, 'enquiries.json');
let DB = [];
try { DB = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { DB = []; }
let writing = Promise.resolve();
function save() {
  writing = writing.then(() => new Promise(res => {
    const tmp = DB_FILE + '.tmp';
    fs.writeFile(tmp, JSON.stringify(DB, null, 1), err => { if (err) { console.error('save failed', err); return res(); } fs.rename(tmp, DB_FILE, () => res()); });
  }));
  return writing;
}

let nodemailer = null;
try { nodemailer = require('nodemailer'); } catch { /* optional until installed */ }
const transport = CFG.smtp && nodemailer ? nodemailer.createTransport(CFG.smtp) : null;

// ---------- helpers ----------
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const MIME = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.ico': 'image/x-icon', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, ...SEC, ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readJson(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
const ip = req => (env.TRUST_PROXY === 'true' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now(); const b = (buckets.get(key) || []).filter(t => now - t < windowMs);
  b.push(now); buckets.set(key, b); return b.length > max;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of buckets) if (!v.some(t => now - t < 3600e3)) buckets.delete(k); }, 600e3).unref();

// ---------- sessions (signed cookie) ----------
const b64 = b => Buffer.from(b).toString('base64url');
function sign(p) { return crypto.createHmac('sha256', CFG.secret).update(p).digest('base64url'); }
function makeSession(user) { const p = b64(JSON.stringify({ u: user, exp: Date.now() + 12 * 3600e3 })); return `${p}.${sign(p)}`; }
function getSession(req) {
  const m = /(?:^|;\s*)sz_sess=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null;
  const [p, s] = m[1].split('.'); if (!p || !s) return null;
  const good = Buffer.from(sign(p)); const got = Buffer.from(s);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.exp > Date.now() ? d : null; } catch { return null; }
}
const cookie = (v, maxAge) => `sz_sess=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${CFG.secureCookie ? '; Secure' : ''}`;
function sameOrigin(req) { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } }

// ---------- notifications ----------
function summary(e) {
  const L = [`${e.kind === 'quote' ? 'QUOTE REQUEST' : 'NEW QUERY'}  ${e.ref}`, ''];
  L.push(`Name: ${e.name}${e.company ? ' (' + e.company + ')' : ''}`, `Mobile: ${e.mobile}`, `Email: ${e.email}`);
  if (e.service) L.push(`Service: ${e.service}`);
  if (e.route) L.push(`Route: ${e.route}`);
  if (e.cargo) L.push(`Cargo: ${e.cargo}`);
  if (e.estimate) L.push(`Indicative estimate: ${e.estimate}`);
  if (e.commodityCategory) L.push(`Commodity: ${e.commodityCategory} → ${e.commodity}`);
  if (e.dg) L.push(`DANGEROUS GOODS: ${e.dg.cls || ''} ${e.dg.un ? '· ' + e.dg.un : ''} · PG: ${e.dg.pg || '-'} · MSDS: ${e.dg.msds || '-'}`);
  if (e.message) L.push('', e.message);
  return L.join('\n');
}
async function notify(e) {
  const out = { email: 'not-configured', whatsapp: 'not-configured' };
  const text = summary(e);
  if (transport) {
    try {
      await transport.sendMail({ from: CFG.mailFrom, to: CFG.mailTo, replyTo: e.email, subject: `[${e.ref}] ${e.kind === 'quote' ? 'Quote request' : 'Query'} – ${e.commodity || e.service || e.name}`, text });
      out.email = 'sent';
    } catch (err) { console.error('email failed:', err.message); out.email = 'failed'; }
  }
  if (CFG.waToken && CFG.waPhoneId) {
    try {
      const body = CFG.waTemplate
        ? { messaging_product: 'whatsapp', to: CFG.waTo, type: 'template', template: { name: CFG.waTemplate, language: { code: CFG.waLang }, components: [{ type: 'body', parameters: [{ type: 'text', text: e.ref }, { type: 'text', text: e.name }, { type: 'text', text: e.mobile }, { type: 'text', text: (e.commodity || e.service || 'enquiry').slice(0, 60) }] }] } }
        : { messaging_product: 'whatsapp', to: CFG.waTo, type: 'text', text: { body: text.slice(0, 3500) } };
      const r = await fetch(`https://graph.facebook.com/v20.0/${CFG.waPhoneId}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${CFG.waToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      out.whatsapp = r.ok ? 'sent' : 'failed';
      if (!r.ok) console.error('whatsapp failed:', r.status, (await r.text()).slice(0, 300));
    } catch (err) { console.error('whatsapp failed:', err.message); out.whatsapp = 'failed'; }
  }
  return out;
}

// ---------- handlers ----------
async function postEnquiry(req, res) {
  if (!sameOrigin(req)) return send(res, 403, { ok: false, error: 'Forbidden' });
  if (limited('enq:' + ip(req), 10, 3600e3)) return send(res, 429, { ok: false, error: 'Too many requests. Please call +91 77558 88772.' });
  let b; try { b = await readJson(req); } catch { return send(res, 400, { ok: false, error: 'Bad request' }); }
  if (b.website) return send(res, 200, { ok: true, ref: 'SZL-OK' }); // honeypot: pretend success
  const e = {
    kind: b.kind === 'quote' ? 'quote' : 'query',
    name: clean(b.name, 80), company: clean(b.company, 100), email: clean(b.email, 120), mobile: clean(b.mobile, 30),
    service: clean(b.service, 80), message: clean(b.message, 2000), route: clean(b.route, 250), cargo: clean(b.cargo, 120), estimate: clean(b.estimate, 40),
    commodityCategory: clean(b.commodityCategory, 120), commodity: clean(b.commodity, 160),
  };
  if (b.dg && typeof b.dg === 'object') e.dg = { cls: clean(b.dg.cls, 30), un: clean(b.dg.un, 60), pg: clean(b.dg.pg, 40), msds: clean(b.dg.msds, 40) };
  if (!e.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email) || e.mobile.replace(/\D/g, '').length < 7) return send(res, 422, { ok: false, error: 'Please enter your name, a valid email and a mobile number.' });
  const d = new Date(); const pad = n => String(n).padStart(2, '0');
  e.ref = `SZL-${e.kind === 'quote' ? 'Q' : 'E'}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  e.id = crypto.randomUUID(); e.createdAt = d.toISOString(); e.status = 'new'; e.note = '';
  DB.unshift(e); await save();
  send(res, 200, { ok: true, ref: e.ref });                       // reply quickly…
  notify(e).then(n => { e.notify = n; save(); });                    // …then alert the team
}

async function login(req, res) {
  if (!sameOrigin(req)) return send(res, 403, { ok: false });
  if (!CFG.adminHash) return send(res, 503, { ok: false, error: 'Admin login is not configured on this server.' });
  const k = 'login:' + ip(req);
  if (limited(k, 5, 15 * 60e3)) return send(res, 429, { ok: false, error: 'Too many attempts. Try again in 15 minutes.' });
  let b; try { b = await readJson(req, 2000); } catch { return send(res, 400, { ok: false }); }
  const userOk = crypto.timingSafeEqual(crypto.createHash('sha256').update(String(b.user || '')).digest(), crypto.createHash('sha256').update(CFG.adminUser).digest());
  const passOk = verifyPassword(String(b.password || ''), CFG.adminHash);
  if (!(userOk && passOk)) return send(res, 401, { ok: false, error: 'Incorrect username or password.' });
  buckets.delete(k);
  send(res, 200, { ok: true }, 'application/json; charset=utf-8', { 'Set-Cookie': cookie(makeSession(CFG.adminUser), 12 * 3600), 'Cache-Control': 'no-store' });
}

// ---------- customer accounts (passwordless email-code login) ----------
const CUST_FILE = path.join(CFG.dataDir, 'customers.json');
let CUST = {};
try { CUST = JSON.parse(fs.readFileSync(CUST_FILE, 'utf8')); } catch { CUST = {}; }
let cwriting = Promise.resolve();
function saveCust() {
  cwriting = cwriting.then(() => new Promise(res => {
    const tmp = CUST_FILE + '.tmp';
    fs.writeFile(tmp, JSON.stringify(CUST, null, 1), err => { if (err) { console.error('save failed', err); return res(); } fs.rename(tmp, CUST_FILE, () => res()); });
  }));
  return cwriting;
}
const CODES = new Map(); // email -> { h, exp, tries }
const normEmail = v => clean(v, 120).toLowerCase();
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const codeHash = (email, code) => crypto.createHmac('sha256', CFG.secret).update('code:' + email + ':' + code).digest('hex');
const custSign = p => crypto.createHmac('sha256', CFG.secret).update('cust:' + p).digest('base64url');
const custCookie = (v, maxAge) => `sz_cust=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${CFG.secureCookie ? '; Secure' : ''}`;
function makeCustSession(email) { const p = b64(JSON.stringify({ e: email, exp: Date.now() + 7 * 24 * 3600e3 })); return `${p}.${custSign(p)}`; }
function getCust(req) {
  const m = /(?:^|;\s*)sz_cust=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null;
  const [p, s] = m[1].split('.'); if (!p || !s) return null;
  const good = Buffer.from(custSign(p)), got = Buffer.from(s);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.exp > Date.now() && d.e ? d : null; } catch { return null; }
}
setInterval(() => { const n = Date.now(); for (const [k, v] of CODES) if (v.exp < n) CODES.delete(k); }, 300e3).unref();

async function customer(req, res, u) {
  const NS = { 'Cache-Control': 'no-store' };
  if (req.method === 'POST' && !sameOrigin(req)) return send(res, 403, { ok: false });

  if (req.method === 'POST' && u.pathname === '/api/customer/request-code') {
    let b; try { b = await readJson(req, 2000); } catch { return send(res, 400, { ok: false }); }
    const email = normEmail(b.email);
    if (!validEmail(email)) return send(res, 422, { ok: false, error: 'Please enter a valid email address.' });
    if (limited('code-ip:' + ip(req), 10, 3600e3) || limited('code-em:' + email, 4, 3600e3)) return send(res, 429, { ok: false, error: 'Too many requests. Please try again in an hour.' });
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    CODES.set(email, { h: codeHash(email, code), exp: Date.now() + 10 * 60e3, tries: 0 });
    if (transport) {
      try {
        await transport.sendMail({ from: CFG.mailFrom, to: email, subject: `Your Suez Logistics login code: ${code}`,
          text: `Your Suez Logistics login code is ${code}\n\nIt is valid for 10 minutes. If you did not request it, you can ignore this email.\n\nSuez Logistics Pvt Ltd\ninfo@suezlogistics.in · +91 77558 88772` });
      } catch (err) { console.error('login email failed:', err.message); CODES.delete(email); return send(res, 502, { ok: false, error: 'We could not send the email. Please try again or call +91 77558 88772.' }); }
      return send(res, 200, { ok: true }, undefined, NS);
    }
    if (env.DEV_SHOW_CODE === 'true') { console.log('DEV login code for', email, code); return send(res, 200, { ok: true, devCode: code }, undefined, NS); }
    CODES.delete(email);
    return send(res, 503, { ok: false, error: 'Customer login is not available yet (email is not configured on the server).' });
  }

  if (req.method === 'POST' && u.pathname === '/api/customer/verify') {
    let b; try { b = await readJson(req, 2000); } catch { return send(res, 400, { ok: false }); }
    const email = normEmail(b.email), code = String(b.code || '').replace(/\D/g, '');
    if (limited('verify-ip:' + ip(req), 20, 3600e3)) return send(res, 429, { ok: false, error: 'Too many attempts. Please try again later.' });
    const c = CODES.get(email);
    if (!c || c.exp < Date.now()) return send(res, 401, { ok: false, error: 'That code has expired. Please request a new one.' });
    if (++c.tries > 5) { CODES.delete(email); return send(res, 401, { ok: false, error: 'Too many wrong codes. Please request a new one.' }); }
    const a = Buffer.from(c.h), z = Buffer.from(codeHash(email, code));
    if (a.length !== z.length || !crypto.timingSafeEqual(a, z)) return send(res, 401, { ok: false, error: 'Incorrect code.' });
    CODES.delete(email);
    const now = new Date().toISOString();
    CUST[email] = { email, createdAt: CUST[email]?.createdAt || now, lastLogin: now };
    saveCust();
    return send(res, 200, { ok: true }, undefined, { ...NS, 'Set-Cookie': custCookie(makeCustSession(email), 7 * 24 * 3600) });
  }

  if (req.method === 'POST' && u.pathname === '/api/customer/logout') return send(res, 200, { ok: true }, undefined, { ...NS, 'Set-Cookie': custCookie('', 0) });

  if (req.method === 'GET' && u.pathname === '/api/customer/me') {
    const s = getCust(req);
    if (!s) return send(res, 200, { ok: false }, undefined, NS);
    const mine = DB.filter(e => (e.email || '').toLowerCase() === s.e);
    const last = mine[0];
    return send(res, 200, { ok: true, email: s.e, name: last?.name || '', mobile: last?.mobile || '', company: last?.company || '',
      enquiries: mine.map(e => ({ ref: e.ref, createdAt: e.createdAt, kind: e.kind, status: e.status, service: e.service, route: e.route, cargo: e.cargo, estimate: e.estimate, commodityCategory: e.commodityCategory, commodity: e.commodity, message: e.message, dangerous: !!e.dg, note: e.note || '' })) }, undefined, NS);
  }
  send(res, 404, { ok: false });
}

async function track(req, res, u) {
  const NS = { 'Cache-Control': 'no-store' };
  if (limited('track:' + ip(req), 20, 3600e3)) return send(res, 429, { ok: false, error: 'Too many requests. Please try again later.' }, undefined, NS);
  const ref = clean(u.searchParams.get('ref'), 40).toUpperCase();
  if (!/^SZL-[QE]-\d{8}-[0-9A-F]{4}$/.test(ref)) return send(res, 422, { ok: false, error: 'Please enter a valid tracking reference, e.g. SZL-Q-20261218-D930.' }, undefined, NS);
  const e = DB.find(x => x.ref === ref);
  if (!e) return send(res, 404, { ok: false, error: 'No shipment found with that reference number. Please check it and try again.' }, undefined, NS);
  send(res, 200, {
    ok: true, ref: e.ref, kind: e.kind, status: e.status, note: e.note || '', createdAt: e.createdAt,
    service: e.service, route: e.route, cargo: e.cargo, commodity: e.commodity, dangerous: !!e.dg,
  }, undefined, NS);
}

const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };

async function admin(req, res, u) {
  const sess = getSession(req);
  if (!sess) return send(res, 401, { ok: false, error: 'Not signed in' }, undefined, { 'Cache-Control': 'no-store' });
  const NS = { 'Cache-Control': 'no-store' };
  if (req.method === 'POST' && u.pathname === '/api/admin/logout') return send(res, 200, { ok: true }, undefined, { ...NS, 'Set-Cookie': cookie('', 0) });
  if (req.method === 'GET' && u.pathname === '/api/admin/enquiries') return send(res, 200, { ok: true, items: DB }, undefined, NS);
  if (req.method === 'GET' && u.pathname === '/api/admin/export.csv') {
    const cols = ['ref', 'createdAt', 'kind', 'status', 'name', 'company', 'email', 'mobile', 'service', 'route', 'cargo', 'estimate', 'commodityCategory', 'commodity', 'message', 'note'];
    const rows = [cols.join(',')].concat(DB.map(e => cols.map(c => csvCell(e[c])).join(',')));
    return send(res, 200, rows.join('\r\n'), 'text/csv; charset=utf-8', { ...NS, 'Content-Disposition': 'attachment; filename="suez-enquiries.csv"' });
  }
  const m = /^\/api\/admin\/enquiries\/([\w-]+)$/.exec(u.pathname);
  if (m && (req.method === 'PATCH' || req.method === 'DELETE')) {
    if (!sameOrigin(req) || req.headers['x-requested-with'] !== 'fetch') return send(res, 403, { ok: false });
    const i = DB.findIndex(e => e.id === m[1]); if (i < 0) return send(res, 404, { ok: false });
    if (req.method === 'DELETE') { DB.splice(i, 1); await save(); return send(res, 200, { ok: true }, undefined, NS); }
    let b; try { b = await readJson(req, 5000); } catch { return send(res, 400, { ok: false }); }
    if (['new', 'in-progress', 'replied', 'closed'].includes(b.status)) DB[i].status = b.status;
    if (typeof b.note === 'string') DB[i].note = clean(b.note, 1000);
    await save(); return send(res, 200, { ok: true, item: DB[i] }, undefined, NS);
  }
  send(res, 404, { ok: false });
}

const STATIC_OK = new Set(['.css', '.js', '.html', '.json', '.png', '.txt', '.xml', '.ico', '.webp', '.svg']);
function serveStatic(req, res, u) {
  let p = decodeURIComponent(u.pathname); if (p === '/') p = '/index.html';
  const file = path.resolve(CFG.siteDir, '.' + p);
  const ext = path.extname(file).toLowerCase();
  // only files directly inside the site folder (never server/, data/, dotfiles)
  if (path.dirname(file) !== CFG.siteDir || path.basename(file).startsWith('.') || !STATIC_OK.has(ext)) return send(res, 404, 'Not found', 'text/plain');
  fs.readFile(file, (err, buf) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, buf, MIME[ext], { 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable' }));
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'POST' && u.pathname === '/api/enquiry') return await postEnquiry(req, res);
    if (req.method === 'POST' && u.pathname === '/api/admin/login') return await login(req, res);
    if (req.method === 'GET' && u.pathname === '/api/track') return await track(req, res, u);
    if (u.pathname.startsWith('/api/customer/')) return await customer(req, res, u);
    if (u.pathname.startsWith('/api/admin/')) return await admin(req, res, u);
    if (u.pathname === '/admin' || u.pathname === '/admin/') {
      return send(res, 200, fs.readFileSync(path.join(__dirname, 'admin.html')), 'text/html; charset=utf-8',
        { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'" });
    }
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, u);
    send(res, 405, 'Method not allowed', 'text/plain');
  } catch (err) { console.error(err); if (!res.headersSent) send(res, 500, { ok: false }); }
});
server.listen(CFG.port, () => console.log(`Suez Logistics running on http://localhost:${CFG.port}  (admin: /admin)`));
