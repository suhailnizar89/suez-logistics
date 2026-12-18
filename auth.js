/* Shows "My Account" for signed-in customers and pre-fills enquiry forms. Silent when no server is present. */
(async function () {
  try {
    const r = await fetch('/api/customer/me', { credentials: 'same-origin' });
    if (!r.ok) return;
    const j = await r.json(); if (!j.ok) return;
    window.SZ_CUSTOMER = j;
    document.querySelectorAll('#loginLink,#loginLinkM').forEach(a => { a.textContent = 'My Account'; a.href = 'account.html'; });
    const set = (id, v) => { const e = document.getElementById(id); if (e && !e.value && v) e.value = v; };
    set('q-mail', j.email); set('q-name', j.name); set('q-mob', j.mobile); set('q-co', j.company);
    const f = document.getElementById('cform');
    if (f) { const t = (n, v) => { const e = f.elements[n]; if (e && !e.value && v) e.value = v; }; t('email', j.email); t('name', j.name); t('mobile', j.mobile); }
  } catch (e) { /* not signed in / no server */ }
})();
