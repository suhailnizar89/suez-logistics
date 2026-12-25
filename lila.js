/* Lila – Suez Logistics' rule-based chat assistant. Self-contained: injects its own CSS and DOM. */
(function(){
'use strict';

var CSS = `
.lila-wrap{position:fixed;right:18px;bottom:86px;z-index:51;display:flex;align-items:center;gap:10px}
.lila-tag{background:#fff;color:#0a2540;font-size:13px;font-weight:600;padding:8px 14px;border-radius:999px;box-shadow:0 6px 18px rgba(10,37,64,.2);white-space:nowrap;cursor:pointer;border:1px solid #e2e5ea}
.lila-btn{background:#0a2540;color:#fff;width:54px;height:54px;border-radius:50%;display:grid;place-items:center;box-shadow:0 6px 20px rgba(10,37,64,.45);border:0;cursor:pointer;font:inherit;flex:none}
.lila-btn:hover{background:#123459}
.lila-btn svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.lila-badge{position:absolute;top:-6px;left:-6px;background:#c24e0a;color:#fff;font-size:9px;font-weight:700;letter-spacing:.03em;padding:2px 6px;border-radius:10px;box-shadow:0 2px 6px rgba(0,0,0,.25)}
.lila-win{position:fixed;right:18px;bottom:150px;z-index:52;width:340px;max-width:calc(100vw - 32px);height:min(500px,calc(100vh - 190px));background:#fff;border-radius:16px;box-shadow:0 24px 64px rgba(0,15,34,.35);display:none;flex-direction:column;overflow:hidden;font-family:Inter,system-ui,sans-serif}
.lila-win.open{display:flex}
.lila-h{background:#0a2540;color:#fff;padding:14px 16px;display:flex;align-items:center;gap:10px;flex:none}
.lila-av{width:34px;height:34px;border-radius:50%;background:#c24e0a;display:grid;place-items:center;font-weight:700;font-size:14px;flex:none}
.lila-h b{display:block;font-size:14px}
.lila-h span{display:block;font-size:11px;color:#b8c4d6}
.lila-hbtns{margin-left:auto;display:flex;gap:2px}
.lila-min,.lila-x{background:none;border:0;color:#fff;cursor:pointer;padding:6px;border-radius:6px;opacity:.85;display:grid;place-items:center}
.lila-min svg,.lila-x svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.lila-min:hover,.lila-x:hover{background:rgba(255,255,255,.12)}
.lila-body{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f8fafc}
.lila-msg{max-width:82%;padding:9px 12px;border-radius:12px;font-size:13.5px;line-height:1.45;white-space:pre-wrap}
.lila-msg.bot{background:#fff;border:1px solid #e2e5ea;color:#0d1c2e;align-self:flex-start;border-bottom-left-radius:4px}
.lila-msg.user{background:#0a2540;color:#fff;align-self:flex-end;border-bottom-right-radius:4px}
.lila-chips{display:flex;flex-wrap:wrap;gap:6px;align-self:flex-start;max-width:100%}
.lila-chip{background:#fff;border:1px solid #c24e0a;color:#c24e0a;font-size:12.5px;font-weight:600;padding:6px 11px;border-radius:999px;cursor:pointer;font:inherit}
.lila-chip:hover{background:#fdf1e9}
.lila-f{flex:none;border-top:1px solid #e2e5ea;padding:10px;display:flex;gap:8px;background:#fff}
.lila-f input{flex:1;border:1px solid #c4c6ce;border-radius:999px;padding:9px 14px;font:inherit;font-size:13.5px}
.lila-f input:focus{outline:2px solid #0a2540;border-color:#0a2540}
.lila-f button{background:#c24e0a;color:#fff;border:0;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;cursor:pointer;flex:none}
.lila-f button:hover{background:#a33e00}
.lila-f button svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.lila-typing{display:flex;gap:4px;padding:10px 12px}
.lila-typing span{width:6px;height:6px;border-radius:50%;background:#9aa3b2;animation:lilaBounce 1.2s infinite}
.lila-typing span:nth-child(2){animation-delay:.15s}.lila-typing span:nth-child(3){animation-delay:.3s}
@keyframes lilaBounce{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-4px);opacity:1}}
@media(max-width:480px){.lila-win{right:12px;bottom:140px;width:calc(100vw - 24px)}.lila-wrap{right:12px;bottom:80px}.lila-tag{display:none}}
`;

var style = document.createElement('style');
style.textContent = CSS;
document.head.appendChild(style);

var ICON_CHAT = '<svg viewBox="0 0 24 24"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6A8.4 8.4 0 0 1 12.5 3H13a8.5 8.5 0 0 1 8 8z"/></svg>';
var ICON_SEND = '<svg viewBox="0 0 24 24"><path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4z"/></svg>';
var ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>';
var ICON_MIN = '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>';

var wrap = document.createElement('div');
wrap.className = 'lila-wrap';

var tag = document.createElement('button');
tag.type = 'button';
tag.className = 'lila-tag';
tag.textContent = 'Talk to Lila';
tag.setAttribute('aria-hidden', 'true');
tag.setAttribute('tabindex', '-1');

var btn = document.createElement('button');
btn.className = 'lila-btn';
btn.type = 'button';
btn.setAttribute('aria-label', 'Chat with Lila, Suez Logistics assistant');
btn.setAttribute('aria-haspopup', 'dialog');
btn.innerHTML = ICON_CHAT;

wrap.appendChild(tag);
wrap.appendChild(btn);

var win = document.createElement('div');
win.className = 'lila-win';
win.setAttribute('role', 'dialog');
win.setAttribute('aria-label', 'Lila chat assistant');
win.innerHTML =
  '<div class="lila-h"><div class="lila-av">L</div><div><b>Lila</b><span>Suez Logistics Assistant</span></div><div class="lila-hbtns"><button type="button" class="lila-min" aria-label="Minimize chat">'+ICON_MIN+'</button><button type="button" class="lila-x" aria-label="Close chat">'+ICON_CLOSE+'</button></div></div>'+
  '<div class="lila-body" id="lilaBody" aria-live="polite"></div>'+
  '<form class="lila-f" id="lilaForm"><input id="lilaInput" type="text" placeholder="Type your question…" autocomplete="off" aria-label="Message"><button type="submit" aria-label="Send">'+ICON_SEND+'</button></form>';

document.addEventListener('DOMContentLoaded', mount);
if (document.readyState === 'interactive' || document.readyState === 'complete') mount();
function mount(){
  if (document.body.contains(btn)) return;
  document.body.appendChild(wrap);
  document.body.appendChild(win);
  wire();
}

function wire(){
  var body = win.querySelector('#lilaBody');
  var form = win.querySelector('#lilaForm');
  var input = win.querySelector('#lilaInput');
  var closeBtn = win.querySelector('.lila-x');
  var minBtn = win.querySelector('.lila-min');
  var opened = false;

  function openChat(){
    win.classList.add('open');
    wrap.style.display = 'none';
    if (!opened) { opened = true; greet(); }
    setTimeout(function(){ input.focus(); }, 50);
  }
  function minimizeChat(){
    win.classList.remove('open');
    wrap.style.display = 'flex';
  }
  btn.onclick = openChat;
  tag.onclick = openChat;
  minBtn.onclick = minimizeChat;
  closeBtn.onclick = function(){
    body.innerHTML = '';
    opened = false;
    win.classList.remove('open');
    wrap.style.display = 'flex';
  };

  function scrollDown(){ body.scrollTop = body.scrollHeight; }

  function addMsg(text, who){
    var d = document.createElement('div');
    d.className = 'lila-msg ' + who;
    d.textContent = text;
    body.appendChild(d);
    scrollDown();
  }

  function addChips(options){
    var wrap = document.createElement('div');
    wrap.className = 'lila-chips';
    options.forEach(function(o){
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'lila-chip';
      b.textContent = o.label;
      b.onclick = function(){ handleInput(o.label, o.key); };
      wrap.appendChild(b);
    });
    body.appendChild(wrap);
    scrollDown();
  }

  function addTyping(cb){
    var d = document.createElement('div');
    d.className = 'lila-msg bot lila-typing';
    d.innerHTML = '<span></span><span></span><span></span>';
    body.appendChild(d);
    scrollDown();
    setTimeout(function(){ d.remove(); cb(); }, 500);
  }

  function reply(text, chips){
    addTyping(function(){
      addMsg(text, 'bot');
      if (chips) addChips(chips);
    });
  }

  var MAIN_CHIPS = [
    {label:'Our services', key:'services'},
    {label:'Track a shipment', key:'track'},
    {label:'Get a rate / quote', key:'quote'},
    {label:'Offices & hours', key:'offices'},
    {label:'Talk to our team', key:'human'}
  ];

  function greet(){
    reply("Hi, I'm Lila 👋 I can help with questions about our services, tracking, rates, or office details. What would you like to know?", MAIN_CHIPS);
  }

  var INTENTS = [
    {key:'services', test:/service|ocean|sea freight|air freight|fcl|lcl|customs|warehous|land transport|multimodal|heavy.?lift|project cargo|chandl/i,
     text:"We offer:\n• Ocean Freight (FCL & LCL)\n• Air Freight (Express & Standard)\n• Customs Clearance & Documentation\n• Land & Multimodal Transport\n• Warehousing & Distribution\n• Project & Heavy-Lift Cargo\n• Ship Chandling Services\n\nWhich one can I tell you more about, or would you like to send a query?",
     chips:[{label:'Ship chandling',key:'chandling'},{label:'Send a query',key:'human'},{label:'Main menu',key:'menu'}]},
    {key:'chandling', test:/chandl/i,
     text:"Ship Chandling: we supply provisions, bonded stores, fresh water, spares and safety equipment delivered dockside at Indian ports. You can request it directly on our Ship Chandling page.",
     chips:[{label:'Open Chandling page',key:'link:chandling.html'},{label:'Main menu',key:'menu'}]},
    {key:'track', test:/track|shipment status|where is my (cargo|shipment|order)|ref(erence)? number|szl-/i,
     text:"To track a shipment, go to the homepage and use \"Track Your Shipment\" with your reference number (e.g. SZL-Q-20261218-D930). I'll take you there.",
     chips:[{label:'Open tracking',key:'link:/#track-rate'},{label:'Main menu',key:'menu'}]},
    {key:'quote', test:/quote|rate|price|cost|estimate|how much/i,
     text:"You can get an instant indicative rate using our Rate Calculator, or request an Official Quote with full commodity details — our desk replies within 2 hours.",
     chips:[{label:'Calculate a rate',key:'link:/?calc=rate#track-rate'},{label:'Send a query',key:'human'},{label:'Main menu',key:'menu'}]},
    {key:'offices', test:/office|location|address|branch|head office|hq|dubai|uae|mumbai|trivandrum|kerala|where are you/i,
     text:"We have three offices:\n• Head Office — Al Wasal Building, Deira, Dubai, UAE\n• Mumbai Branch — CBD Belapur, Navi Mumbai\n• Trivandrum Branch — Kazhakuttom, Vizhinjam, Thiruvananthapuram, Kerala\n\nWant the hours or contact details for one of these?",
     chips:[{label:'Office hours',key:'hours'},{label:'Phone / email',key:'contact'},{label:'Main menu',key:'menu'}]},
    {key:'hours', test:/hours|timing|open|close|working time/i,
     text:"Office hours:\n• Head Office (Dubai): Mon–Fri, 08:30 AM–05:30 PM GST\n• Mumbai Branch: Mon–Sat, 09:30 AM–06:30 PM IST\n• Trivandrum Branch: Mon–Sat, 09:00 AM–06:30 PM IST\n\nOur urgent-cutoff desk is reachable 24/7 by phone.",
     chips:[{label:'Phone / email',key:'contact'},{label:'Main menu',key:'menu'}]},
    {key:'contact', test:/phone|call|email|mail|whatsapp|reach you|contact/i,
     text:"You can reach us at:\n📞 +91 77558 88772 (India desk, 24/7 for urgent cut-offs)\n📞 +971 56 142 2123 (UAE)\n✉️ info@suezlogistics.in\n✉️ sales@suezlogistics.in",
     chips:[{label:'WhatsApp us',key:'link:https://wa.me/917755888772'},{label:'Main menu',key:'menu'}]},
    {key:'dangerous', test:/dangerous goods|hazardous|imdg|iata|dg cargo/i,
     text:"Yes — our licensed customs brokers handle compliant IMDG/IATA dangerous goods declarations, including hazard class, UN number and MSDS/SDS requirements. Use \"Request Official Quote\" on the homepage and flag the commodity category as dangerous goods.",
     chips:[{label:'Request a quote',key:'link:/?calc=rate#track-rate'},{label:'Main menu',key:'menu'}]},
    {key:'human', test:/human|agent|team|representative|real person|speak to someone/i,
     text:"Of course — our team replies within 2 business hours. You can send a detailed query here, call, or WhatsApp us directly.",
     chips:[{label:'Send a query',key:'link:query.html'},{label:'Call +91 77558 88772',key:'link:tel:+917755888772'},{label:'WhatsApp',key:'link:https://wa.me/917755888772'}]},
    {key:'thanks', test:/^(thanks|thank you|thx|ok(ay)?|great|cool|perfect)\.?!?$/i,
     text:"You're welcome! Is there anything else I can help with?", chips: MAIN_CHIPS},
    {key:'greeting', test:/^(hi|hello|hey|good (morning|afternoon|evening))\b/i,
     text:"Hello! 👋 What would you like to know?", chips: MAIN_CHIPS}
  ];

  function handleInput(raw, forcedKey){
    if (raw && raw.trim()) addMsg(raw.trim(), 'user');
    input.value = '';
    var key = forcedKey;
    if (key === 'menu') { reply("Sure — here's what I can help with:", MAIN_CHIPS); return; }
    if (key && key.indexOf('link:') === 0) {
      var url = key.slice(5);
      var isExternal = /^https?:|^tel:|^mailto:/.test(url);
      if (isExternal) window.open(url, '_blank', 'noopener');
      reply(isExternal ? "Opening that in a new tab…" : "Opening that for you now…");
      if (!isExternal) setTimeout(function(){ window.location.href = url; }, 500);
      return;
    }
    var intent = null;
    if (key) intent = INTENTS.filter(function(i){ return i.key === key; })[0];
    if (!intent) {
      var text = (raw || '').trim();
      intent = INTENTS.filter(function(i){ return i.test.test(text); })[0];
    }
    if (intent) { reply(intent.text, intent.chips); return; }
    reply("I'm not sure about that one yet, but I can help with services, tracking, rates, offices or contact details — or send our team a query and they'll reply within 2 hours.", MAIN_CHIPS);
  }

  form.onsubmit = function(e){
    e.preventDefault();
    var v = input.value;
    if (!v.trim()) return;
    handleInput(v, null);
  };
}
})();
