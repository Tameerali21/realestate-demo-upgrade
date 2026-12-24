/* Sofia — "Never Miss a Customer" demo chat engine (real-estate edition).
   100% client-side. No network calls, no tracking. Works from file:// .
   Leads persist in the browser only (localStorage key "nmc_realestate_leads").
   Test hooks: ?fast=1 skips delays; window.__maya exposes state + send(). */
(function () {
  'use strict';

  var qs = new URLSearchParams(location.search);
  var FAST = qs.get('fast') === '1';
  var LEAD_KEY = 'nmc_realestate_leads';

  /* ---------- business profile (personalizable via ?biz= etc.) ---------- */
  var BIZ = {
    name:    qs.get('biz')     || 'Lantern & Key Realty',
    tagline: qs.get('tagline') || 'Boutique Brokerage',
    city:    qs.get('city')    || 'Boise, ID',
    address: qs.get('addr') || qs.get('address') || '4812 W Harborview Ave, Boise, ID 83703',
    phone:   qs.get('phone')   || '(208) 555-0147',
    host: 'Sofia'
  };
  // short ref prefix from the name's initials, e.g. "Lantern & Key" -> "LK"
  BIZ.refPrefix = (BIZ.name.split(/\s+/).map(function (w) { return w.charAt(0); }).filter(function (c) { return /[A-Za-z]/.test(c); }).join('').slice(0, 2).toUpperCase()) || 'LK';

  /* apply personalization to the page */
  function personalize() {
    document.querySelectorAll('[data-biz="name"]').forEach(function (el) { el.textContent = BIZ.name; });
    document.querySelectorAll('[data-biz="tagline"]').forEach(function (el) { el.textContent = BIZ.tagline; });
    document.querySelectorAll('[data-biz="city"]').forEach(function (el) { el.textContent = BIZ.city; });
    document.querySelectorAll('[data-biz="address"]').forEach(function (el) { el.textContent = BIZ.address; });
    document.querySelectorAll('[data-biz="phone"]').forEach(function (el) { el.textContent = BIZ.phone; });
    /* tap-to-call binding (fleet standard, 2026-10-15): every tel: CTA follows ?phone=,
       digits-only in the href so an injected param can't smuggle markup/JS. */
    document.querySelectorAll('#call-cta, a[data-biz="phone"]').forEach(function (el) {
      el.setAttribute('href', 'tel:' + String(BIZ.phone).replace(/[^+\d]/g, ''));
    });
    document.querySelectorAll('[data-biz="host"]').forEach(function (el) { el.textContent = BIZ.host; });
    document.querySelectorAll('[data-biz="host-initial"]').forEach(function (el) { el.textContent = BIZ.host.charAt(0); });
    document.title = BIZ.name + ' — ' + BIZ.tagline + ' | ' + BIZ.city;
  }
  /* ---------- deep personalization: ?services= ?hours= ----------
     services: pipe-separated REAL service names -> rendered into the services grid (max 8).
     hours: pipe-separated "Day(s): time" pairs -> rendered into the hours table (max 6).
     Graceful fallback: the page keeps its built-in fictional content when a param is absent. */
  function dpEsc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function deepPersonalize() {
    var svc = qs.get('services');
    if (svc) {
      var items = svc.split('|').map(function (s) { return s.trim(); }).filter(function (s) { return s; }).slice(0, 8);
      var grid = document.querySelector('#services .menu-grid, #menu .menu-grid, #rooms .menu-grid, #practice .menu-grid, #services .cards');
      if (grid && items.length) {
        var isCards = grid.classList.contains('cards');
        grid.innerHTML = items.map(function (name) {
          var n = dpEsc(name);
          if (isCards) {
            return '<div class="card"><div class="ico">&#10003;</div><h3>' + n + '</h3>' +
              '<p>Offered at ' + dpEsc(BIZ.name) + ' &mdash; chat below for details &amp; pricing.</p></div>';
          }
          return '<div class="menu-card"><div class="cat">Service</div><h3>' + n + '</h3>' +
            '<p>Offered at ' + dpEsc(BIZ.name) + ' &mdash; ask ' + dpEsc(BIZ.host) + ' below for details &amp; pricing.</p></div>';
        }).join('');
      }
    }
    var hrs = qs.get('hours');
    if (hrs) {
      var rows = hrs.split('|').map(function (s) { return s.trim(); }).filter(function (s) { return s; }).slice(0, 6);
      var table = document.querySelector('table.hours') || document.querySelector('#visit table');
      if (table && rows.length) {
        var chatCell = null;
        Array.prototype.forEach.call(table.rows, function (r) {
          if (/chat/i.test(r.textContent) && r.cells[1]) chatCell = r.cells[1].innerHTML;
        });
        var html = rows.map(function (r) {
          var i = r.indexOf(':');
          var day = (i > 0 ? r.slice(0, i) : r).trim();
          var time = (i > 0 ? r.slice(i + 1) : '').trim();
          return '<tr><td>' + dpEsc(day) + '</td><td>' + dpEsc(time) + '</td></tr>';
        }).join('');
        if (chatCell) html += '<tr><td>Chat with ' + dpEsc(BIZ.host) + '</td><td>' + chatCell + '</td></tr>';
        table.innerHTML = html;
      }
    }
  }


  /* ---------- leads (localStorage only) ---------- */
  var leads = [];
  try { leads = JSON.parse(localStorage.getItem(LEAD_KEY) || '[]'); } catch (e) { leads = []; }
  function saveLead(l) {
    l.at = new Date().toISOString(); l.biz = BIZ.name;
    leads.push(l);
    try { localStorage.setItem(LEAD_KEY, JSON.stringify(leads)); } catch (e) {}
    renderInbox(); /* keep the prospect-visible inbox panel live */
  }

  /* ---------- captured-leads inbox preview (prospect-visible panel) ----------
     The after-hours card promises "Saved to your dashboard" — this panel makes
     that claim visible on the page. Reads localStorage only, everything escaped. */
  var inboxEls = null;
  function inboxDom() {
    if (!inboxEls) {
      var panel = document.getElementById('inbox-panel');
      var list = document.getElementById('inbox-list');
      var toggle = document.getElementById('inbox-toggle');
      var count = document.getElementById('inbox-count');
      if (!panel || !list || !toggle) return null;
      inboxEls = { panel: panel, list: list, toggle: toggle, count: count };
    }
    return inboxEls;
  }
  function fmtLeadTime(iso) {
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return iso || '';
      return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    } catch (e) { return iso || ''; }
  }
  function renderInbox() {
    var dom = inboxDom();
    if (!dom) return;
    if (dom.count) dom.count.textContent = String(leads.length);
    if (!leads.length) {
      dom.list.innerHTML = '<div class="inbox-empty"><b>No leads yet.</b><br>' +
        'Try the &#127769; 11:42 PM after-hours flow in the chat &mdash; the captured lead will appear right here.</div>';
      return;
    }
    dom.list.innerHTML = leads.slice().reverse().map(function (l) {
      var when = l.at
        ? '<time datetime="' + escapeHtml(l.at) + '">' + escapeHtml(fmtLeadTime(l.at)) + '</time>'
        : '&mdash;';
      var detail = (l.details && l.details !== '—' && l.details !== '-')
        ? '<div class="lead-detail">&ldquo;' + escapeHtml(l.details) + '&rdquo;</div>'
        : '';
      return '<div class="lead-row">' +
        '<span class="lead-name">' + escapeHtml(l.name || '—') + '</span>' +
        '<span class="lead-tag">' + escapeHtml(l.topic || 'Lead') + '</span>' +
        '<span class="lead-phone">' + escapeHtml(l.phone || '—') + '</span>' +
        '<span class="lead-src">' + escapeHtml(l.source || '') + '</span>' +
        '<div class="lead-when">Captured ' + when + '</div>' +
        detail +
        '</div>';
    }).join('');
  }

  /* ---------- dom ---------- */
  var panel, msgs, chipsBox, input, bubble, unread, closeBtn;
  var opened = false, autoOpened = false, greeted = false;

  /* conversation state */
  var S = {
    mode: 'idle',          // idle | booking | afterhours | review | quiz | sellerquiz | prepquiz | relocquiz | investquiz | downsizingquiz | luxuryquiz | foreclosurequiz | commercialquiz | secondhomequiz | multigenerationalquiz | farmquiz
    step: 0,
    booking: {},
    ah: {},
    quiz: {},
    prepquiz: {},
    relocquiz: {},
    investquiz: {},
    downsizingquiz: {},
    luxuryquiz: {},
    foreclosurequiz: {},
    commercialquiz: {},
    secondhomequiz: {},
    multigenerationalquiz: {},
    farmquiz: {},
    lastTopic: null
  };

  function $(id) { return document.getElementById(id); }

  function delay(ms) {
    return new Promise(function (res) { setTimeout(res, FAST ? 0 : ms); });
  }

  function scrollDown() { msgs.scrollTop = msgs.scrollHeight; }

  function el(tag, cls, html) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html !== undefined) d.innerHTML = html;
    return d;
  }

  /* ---------- rendering ---------- */
  function addUser(text) {
    var row = el('div', 'mrow user');
    row.appendChild(el('div', 'bubble', escapeHtml(text)));
    msgs.appendChild(row); scrollDown();
  }

  function addBot(html, opts) {
    var row = el('div', 'mrow bot');
    row.appendChild(el('div', 'mavatar', BIZ.host.charAt(0)));
    var b = el('div', 'bubble', html);
    row.appendChild(b);
    msgs.appendChild(row);
    if (opts && opts.notice) b.classList.add('notice');
    scrollDown();
    return b;
  }

  function addNotice(html) {
    var row = el('div', 'mrow bot');
    row.appendChild(el('div', 'notice', html));
    row.style.maxWidth = '100%';
    msgs.appendChild(row); scrollDown();
  }

  function addDashCard(rows) {
    var row = el('div', 'mrow bot');
    var card = el('div', 'dashcard');
    card.appendChild(el('div', 'dl-head', '&#128203; Saved to your dashboard'));
    rows.forEach(function (r) {
      card.appendChild(el('div', 'dl-row', '<span>' + r[0] + ':</span> <b>' + escapeHtml(r[1]) + '</b>'));
    });
    row.appendChild(card);
    row.style.maxWidth = '100%';
    msgs.appendChild(row); scrollDown();
  }

  function showTyping() {
    var row = el('div', 'mrow bot', '');
    row.id = 'maya-typing-row';
    row.appendChild(el('div', 'mavatar', BIZ.host.charAt(0)));
    var b = el('div', 'bubble typing', '<i></i><i></i><i></i>');
    row.appendChild(b);
    msgs.appendChild(row); scrollDown();
  }
  function hideTyping() {
    var t = $('maya-typing-row');
    if (t) t.remove();
  }

  function setChips(list) {
    chipsBox.innerHTML = '';
    (list || []).forEach(function (c) {
      var btn = el('button', 'chip', c.label);
      btn.type = 'button';
      btn.addEventListener('click', function () { userSays(c.value || c.label, c.silent); });
      chipsBox.appendChild(btn);
    });
    scrollDown();
  }

  function showStars() {
    chipsBox.innerHTML = '';
    var wrap = el('div', 'stars-row');
    for (var i = 1; i <= 5; i++) {
      (function (n) {
        var s = el('button', 'star-btn', '&#11088;');
        s.type = 'button';
        s.setAttribute('aria-label', n + ' star' + (n > 1 ? 's' : ''));
        s.addEventListener('click', function () { pickStars(n); });
        wrap.appendChild(s);
      })(i);
    }
    chipsBox.appendChild(wrap);
    scrollDown();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- bot speech ---------- */
  function say(html, chips, opts) {
    showTyping();
    var wait = Math.min(700 + html.length * 6, 1900);
    return delay(wait).then(function () {
      hideTyping();
      addBot(html);
      setChips(chips);
    });
  }

  function sayMany(items) {
    // items: [{html, chips, notice, dash}]
    var p = Promise.resolve();
    items.forEach(function (it) {
      p = p.then(function () {
        showTyping();
        var wait = Math.min(600 + (it.html || '').length * 5, 1700);
        return delay(wait).then(function () {
          hideTyping();
          if (it.dash) { addDashCard(it.dash); }
          else if (it.notice) { addNotice(it.html); }
          else { addBot(it.html); }
          setChips(it.chips);
        });
      });
    });
    return p;
  }

  /* ---------- helpers ---------- */
  function makeRef() {
    var chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    var r = '';
    for (var i = 0; i < 5; i++) r += chars.charAt(Math.floor(Math.random() * chars.length));
    return BIZ.refPrefix + '-' + r;
  }

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* tap-to-call link for chat flows — href bound to ?phone= (digits-only, XSS-safe),
     display text escaped like everything else. */
  function callLinkHtml() {
    var href = 'tel:' + String(BIZ.phone).replace(/[^+\d]/g, '');
    return '<a class="call-link" href="' + escapeHtml(href) + '">&#128222; Call ' + escapeHtml(BIZ.phone) + '</a>';
  }

  /* word-start keyword match (proven standard, 2026-10-03): "foreclosure" must not
     trip a "close" keyword, "recall" must not trip "call". Prefix keywords like
     'schedul'/'valu'/'relocat' still match; phrases keep word-start match. */
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function has(t) {
    var words = Array.prototype.slice.call(arguments, 1);
    return words.some(function (w) { return new RegExp('(^|[^a-z])' + escRe(w)).test(t); });
  }

  function digitsOf(s) { return String(s).replace(/\D/g, ''); }

  /* ---------- intent answers ---------- */
  function servicesHtml() {
    return 'Full-service brokerage, boutique attention. &#8962;<br><br>' +
      '<b>Buying</b> &mdash; off-market previews, same-day showings, offer strategy that wins without overpaying<br>' +
      '<b>Selling</b> &mdash; staging advice, pro photography, and pricing from live market data<br>' +
      '<b>Home valuation</b> &mdash; a data-backed estimate of what your home is worth, free<br>' +
      '<b>Relocation</b> &mdash; virtual tours and neighborhood guides before you ever pack a box<br><br>' +
      'Which one sounds like you?';
  }

  function valuationHtml() {
    return 'Great question &mdash; and the honest answer is: it depends on <b>your</b> home, not the zip-code average. &#128200;<br><br>' +
      'Give me 2 minutes and I&rsquo;ll run a <b>free, data-backed valuation</b> &mdash; recent comparable sales, your home&rsquo;s condition and upgrades, and what buyers are paying <i>right now</i> in ' + escapeHtml(BIZ.city) + '.<br><br>' +
      'No obligation, no spammy follow-up. Want me to start it?';
  }

  function commissionHtml() {
    return 'Straight talk on fees &mdash; because nobody likes surprises at closing. &#129309;<br><br>' +
      'The typical total commission in our market is <b>5&ndash;6%</b>, split between the listing side and the buyer&rsquo;s side, and it&rsquo;s <b>always negotiable</b> based on your home and situation.<br><br>' +
      'We also offer a <b>4.5% full-service listing plan</b> &mdash; same staging advice, photography, and negotiation, leaner fee. Want the breakdown for your home?';
  }

  function hoursHtml() {
    return '<b>Our hours:</b><br>Mon&ndash;Fri &middot; 9 AM &ndash; 6 PM<br>Saturday &middot; 10 AM &ndash; 4 PM<br>Sunday &middot; by appointment<br><br>' +
      'But here&rsquo;s the thing &mdash; <b>I&rsquo;m here 24/7</b>, so listings, valuations and tour bookings never have to wait for morning. Want to book a tour?';
  }

  function defaultChips() {
    return [
      { label: '&#8962; Our services' },
      { label: '&#128197; Book a home tour' },
      { label: '&#127769; After-hours demo' },
      { label: '&#11088; Rate your experience' },
      { label: '&#129512; 60-sec buyer quiz', value: 'quiz' },
      { label: '&#127968; 60-sec seller quiz', value: 'seller quiz' },
      { label: '&#128203; 60-sec consult-prep quiz', value: 'prep quiz' },
      { label: '&#128666; 60-sec relocation quiz', value: 'relocation quiz' },
      { label: '&#128200; 60-sec investment quiz', value: 'investment quiz' },
      { label: '&#127968; 60-sec downsizing quiz', value: 'downsizing quiz' },
      { label: '&#128081; 60-sec luxury quiz', value: 'luxury quiz' },
      { label: '&#127962; 60-sec foreclosure quiz', value: 'foreclosure quiz' },
      { label: '&#127970; 60-sec commercial quiz', value: 'commercial quiz' },
      { label: '&#127794; 60-sec second-home quiz', value: 'second-home quiz' },
      { label: '&#128106; 60-sec multigenerational quiz', value: 'multigenerational quiz' },
      { label: '&#128668; 60-sec farm quiz', value: 'farm quiz' }
    ];
  }

  function greet() {
    greeted = true;
    return say(
      'Hi there! I\'m <b>' + escapeHtml(BIZ.host) + '</b>, ' + escapeHtml(BIZ.name) + '\'s coordinator. &#8962;<br><br>' +
      'Ask me about <b>listings</b>, <b>home values</b> or <b>commissions</b> &mdash; or I can <b>book your home tour</b> right now. What can I help with?',
      defaultChips()
    );
  }

  /* ---------- booking flow ---------- */
  var INTERESTS = ['Buying a home', 'Selling my home', 'Home valuation', 'Just browsing'];

  function startBooking() {
    S.mode = 'booking'; S.step = 0; S.booking = {};
    return say('Love it &mdash; let&rsquo;s set up your tour. <b>What brings you in?</b>',
      INTERESTS.map(function (r) { return { label: r }; }));
  }

  function bookingStep(text) {
    var t = text.toLowerCase().trim();
    if (S.step === 0) {
      var interest = 'Buying a home';
      for (var i = 0; i < INTERESTS.length; i++) {
        if (t.indexOf(INTERESTS[i].toLowerCase().split(' ')[0]) !== -1) { interest = INTERESTS[i]; break; }
      }
      if (has(t, 'sell', 'list my')) interest = 'Selling my home';
      if (has(t, 'valu', 'worth', 'apprais')) interest = 'Home valuation';
      if (has(t, 'tour', 'visit', 'see a', 'showing')) interest = 'Buying a home';
      S.booking.interest = interest; S.step = 1;
      return say('<b>' + escapeHtml(interest) + '</b> &mdash; got it. <b>What&rsquo;s your name?</b>');
    }
    if (S.step === 1) {
      var name = text.trim();
      if (name.length < 2 || name.length > 40) {
        return say('And your <b>name</b> for the tour?');
      }
      S.booking.name = name; S.step = 2;
      return say('Thanks, ' + escapeHtml(cap(name.split(' ')[0])) +
        '! Want a <b>text reminder</b> before your tour? Drop your number &mdash; or skip it.',
        [{ label: 'Skip', value: 'skip' }]);
    }
    if (S.step === 2) {
      var digits = digitsOf(t);
      if (t !== 'skip' && digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(or tap Skip)</i>',
          [{ label: 'Skip', value: 'skip' }]);
      }
      if (t !== 'skip') S.booking.phone = text.trim();
      S.step = 3;
      return say('<b>Which day</b> works best for your tour?',
        [{ label: 'Tomorrow' }, { label: 'Saturday' }, { label: 'Monday' }, { label: 'Wednesday' }]);
    }
    if (S.step === 3) {
      var day = 'Saturday';
      if (has(t, 'tomorrow', 'today')) day = 'Tomorrow';
      else {
        var dm = t.match(/monday|tuesday|wednesday|thursday|friday|saturday|sunday/);
        if (dm) day = cap(dm[0]);
      }
      S.booking.day = day; S.step = 4;
      return say('<b>' + escapeHtml(day) + '</b> it is. <b>Morning or afternoon</b> &mdash; what time suits you?',
        [{ label: '10:00 AM' }, { label: '12:30 PM' }, { label: '3:00 PM' }, { label: '5:30 PM' }]);
    }
    if (S.step === 4) {
      var tm = t.match(/\d{1,2}(:\d{2})?\s*(am|pm)?/);
      if (!tm) {
        return say('What <b>time</b> should I hold for you? <i>(e.g. 3:00 PM)</i>',
          [{ label: '10:00 AM' }, { label: '3:00 PM' }, { label: '5:30 PM' }]);
      }
      var time = text.trim();
      if (!/am|pm/i.test(time)) time += ' PM';
      var ref = makeRef();
      S.booking.ref = ref;
      var line = '<b>&#9989; You\'re booked!</b><br><br><b>' + escapeHtml(S.booking.interest) + '</b> &middot; ' +
        escapeHtml(S.booking.day) + ' at <b>' + escapeHtml(time) + '</b><br>Client: <b>' + escapeHtml(S.booking.name) + '</b><br>' +
        'Reference: <span class="ref">' + ref + '</span><br><br>';
      if (S.booking.phone) line += 'We\'ll text your reminder. ';
      line += 'We&rsquo;ll confirm the meeting point the evening before. Anything else I can help with?<br><br>' +
        'Prefer to talk it through? ' + callLinkHtml();
      S.mode = 'idle'; S.step = 0;
      return say(line, [{ label: '&#8962; Our services' }, { label: '&#128336; Hours & location' }]);
    }
  }

  /* ---------- after-hours lead capture (the money flow) ---------- */
  var AH_TOPICS = {
    buying:   { label: 'Buying a home',  prompt: 'What are you looking for? <i>(beds, budget, neighborhoods &mdash; anything helps)</i>' },
    selling:  { label: 'Selling my home', prompt: 'Tell me about the home you&rsquo;d like to sell &mdash; <i>beds, baths, neighborhood, timeline</i>' },
    valuing:  { label: 'Home valuation',  prompt: 'Tell me about your home &mdash; <i>beds, baths, neighborhood, any upgrades</i> &mdash; and I&rsquo;ll have a valuation ready by morning' }
  };

  function startAfterHours() {
    S.mode = 'afterhours'; S.step = 0; S.ah = {};
    return sayMany([
      {
        notice: true,
        html: '&#127769; <b>It\'s 11:42 PM</b> &mdash; the office is closed right now, but I\'m ' + escapeHtml(BIZ.host) +
          ', ' + escapeHtml(BIZ.name) + '\'s coordinator, and I\'m still here. <b>No buyer waits till morning.</b>'
      },
      {
        html: 'What can I capture for the morning team?',
        chips: [
          { label: '&#128269; Buying a home', value: 'buying' },
          { label: '&#127968; Selling my home', value: 'selling' },
          { label: '&#128200; Home valuation', value: 'valuing' }
        ]
      }
    ]);
  }

  function afterHoursStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      var key = 'buying';
      var tl = t.toLowerCase();
      if (has(tl, 'sell')) key = 'selling';
      else if (has(tl, 'valu', 'worth', 'apprais')) key = 'valuing';
      else if (has(tl, 'buy')) key = 'buying';
      S.ah.topic = AH_TOPICS[key].label; S.ah.key = key; S.step = 1;
      return say('<b>' + escapeHtml(S.ah.topic) + '</b> &mdash; noted. What <b>name</b> should I save this under?');
    }
    if (S.step === 1) {
      if (t.length < 2 || t.length > 40 || /\d/.test(t)) {
        return say('What <b>name</b> should I save this under?');
      }
      S.ah.name = t; S.step = 2;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> for the morning team to reach you?');
    }
    if (S.step === 2) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.ah.phone = t; S.step = 3;
      return say('Got it. ' + AH_TOPICS[S.ah.key].prompt,
        [{ label: 'Skip', value: 'skip' }]);
    }
    if (S.step === 3) {
      S.ah.details = (t.toLowerCase() === 'skip') ? '—' : t;
      saveLead({ name: S.ah.name, phone: S.ah.phone, topic: S.ah.topic, details: S.ah.details, source: 'after-hours 11:42 PM' });
      S.mode = 'idle'; S.step = 0;
      return sayMany([
        { html: '<b>&#9989; Saved!</b> The morning team will follow up <b>first thing</b> &mdash; hot buyers get the day&rsquo;s first showings. No need to wonder if anyone saw your message.' },
        {
          dash: [
            ['New lead', S.ah.name],
            ['Phone', S.ah.phone],
            ['Interest', S.ah.topic],
            ['Details', S.ah.details],
            ['Captured', '11:42 PM (after hours)']
          ]
        },
        {
          html: 'That&rsquo;s the whole point &mdash; <b>every late-night inquiry becomes a morning follow-up</b>, not a buyer lost to the brokerage down the street. Anything else tonight?',
          chips: defaultChips()
        }
      ]);
    }
  }

  /* ---------- review routing ---------- */
  function startReview() {
    S.mode = 'review'; S.step = 0;
    return say('We\'d love to hear it &mdash; <b>how was your experience?</b> Tap the stars:').then(function () {
      showStars();
    });
  }

  function pickStars(n) {
    chipsBox.innerHTML = '';
    addUser('\u2B50'.repeat(n));
    if (n === 5) {
      S.mode = 'idle';
      say('That made our whole team&rsquo;s day! &#128525;<br><br>Would you <b>share that on Google</b>? It genuinely keeps a local brokerage like ours thriving.',
        [{ label: 'Not now', value: 'not now' }]).then(function () {
          var row = document.querySelector('#maya-msgs .mrow.bot:last-child .bubble');
          if (row) {
            var a = document.createElement('a');
            a.className = 'gbtn'; a.href = 'https://www.google.com/maps'; a.target = '_blank'; a.rel = 'noopener';
            a.textContent = '\u2B50 Leave a Google review';
            row.appendChild(document.createElement('br'));
            row.appendChild(a); scrollDown();
          }
        });
    } else {
      S.mode = 'review'; S.step = 1;
      say('Thank you for being honest &mdash; that&rsquo;s how we get better. <b>What could we do better</b> next time?');
    }
  }

  function reviewStep(text) {
    S.mode = 'idle'; S.step = 0;
    saveLead({ name: '(review feedback)', phone: '—', topic: 'Private feedback', details: text.trim(), source: 'review routing' });
    return say('<b>Noted &mdash; truly.</b> Our broker will personally follow up on this.<br><br>' +
      'We&rsquo;d love a second chance to earn those last stars. Can I book you a home tour?',
      [{ label: '&#128197; Book a home tour' }, { label: 'No thanks', value: 'no thanks' }]);
  }

  /* ---------- 60-second buyer match quiz (buyer-qualification lead capture) ----------
     Pilots the voice agent's buyer-qualification scope: budget / timeline / pre-approval.
     HONESTY (hard rule): Sofia NEVER invents listing addresses, prices or sold stats —
     the quiz promises "matching listings + off-market previews", never a fabricated home. */
  var QUIZ_BUDGETS = ['Under $300K', '$300–500K', '$500–750K', '$750K+'];
  var QUIZ_TIMELINES = ['ASAP', '1–3 months', '3–6 months', 'Just browsing'];
  var QUIZ_PRE = [
    { label: "Yes, I'm pre-approved", value: 'pre-approved' },
    { label: 'Not yet — connect me', value: 'not yet' }
  ];

  function canonChoice(t, options) {
    var tl = t.toLowerCase();
    for (var i = 0; i < options.length; i++) {
      if (tl === options[i].toLowerCase()) return options[i];
    }
    return t.trim().slice(0, 60); /* free text accepted, length-capped */
  }

  function startQuiz() {
    S.mode = 'quiz'; S.step = 0; S.quiz = {};
    return say('<b>&#129512; The 60-second buyer match quiz!</b><br><br>' +
      'Three quick questions and I&rsquo;ll send you <b>matching listings plus off-market previews</b> that fit. No spam, no guesswork &mdash; just homes in your lane.<br><br>' +
      '<b>First: what&rsquo;s your budget?</b>',
      QUIZ_BUDGETS.map(function (b) { return { label: b }; }));
  }

  function quizStep(text) {
    var t = text.trim();
    var tl = t.toLowerCase();
    if (S.step === 0) {
      S.quiz.budget = canonChoice(t, QUIZ_BUDGETS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.quiz.budget) + '</b> it is. &#129512;<br><br><b>And your timeline?</b>',
        QUIZ_TIMELINES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.quiz.timeline = canonChoice(t, QUIZ_TIMELINES); S.step = 2;
      return say('Noted! Last one &mdash; <b>are you pre-approved for a mortgage?</b><br>' +
        '<i>Pre-approved buyers win bidding situations &mdash; it only takes about a day.</i>',
        QUIZ_PRE);
    }
    if (S.step === 2) {
      var wantsLender = has(tl, 'not yet', 'connect me', 'lender');
      var isPre = (tl === 'pre-approved' || has(tl, 'yes', 'preapprov', 'approved'));
      S.quiz.pre = wantsLender ? 'Not yet — lender intro requested' : (isPre ? 'Pre-approved' : t.slice(0, 60));
      S.step = 3;
      /* "not yet" keeps the pre-approval branch's lender-intro copy consistent */
      if (wantsLender) {
        return say('No problem at all! &#128176;<br><br>I&rsquo;ll have one of our <b>trusted local lenders</b> reach out &mdash; it takes about a day, costs nothing, and tells sellers you&rsquo;re serious.<br><br><b>What&rsquo;s your name</b> for the match list?');
      }
      return say('Love it &mdash; pre-approved buyers move fastest in this market. &#128176;<br><br><b>What&rsquo;s your name</b> for the match list?');
    }
    if (S.step === 3) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the match list?');
      }
      S.quiz.name = t; S.step = 4;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your matches to?');
    }
    if (S.step === 4) {
      var digits = digitsOf(tl);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.quiz.phone = t; S.step = 5;
      return finishQuiz();
    }
  }

  function finishQuiz() {
    var q = S.quiz;
    var lenderLine = /lender intro/.test(q.pre)
      ? '<br><br>Plus your <b>lender intro</b> &mdash; a trusted local lender will reach out within a day.'
      : '';
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Buyer quiz — qualified lead',
      details: 'Budget ' + q.budget + ' · Timeline ' + q.timeline + ' · Pre-approval ' + q.pre,
      source: 'buyer quiz'
    });
    S.mode = 'idle'; S.step = 0; S.quiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#129512;<br><br>Here&rsquo;s your buyer profile:' },
      {
        dash: [
          ['Budget', q.budget],
          ['Timeline', q.timeline],
          ['Pre-approval', q.pre]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will send <b>matching listings + off-market previews</b> that fit your budget &mdash; straight to your phone.' + lenderLine +
          '<br><br>See anything you like and we can <b>tour it same-day</b>. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second seller match quiz (2026-10-25 nightly upgrade) ----------
     Mirrors the buyer quiz for the other half of the niche. HONESTY (hard rule):
     Sofia NEVER invents a home value, sale price or sold stat — the quiz promises
     a FREE VALUATION (done properly, not guessed in chat) + a listing plan. */
  var SELLER_TYPES = ['Single-family home', 'Condo', 'Townhouse', 'Land / lot'];
  var SELLER_TIMELINES = ['ASAP', '1–3 months', '3–6 months', 'Just exploring'];
  var SELLER_VAL = [
    { label: 'Yes, I have one', value: 'valued' },
    { label: 'Not yet — free valuation', value: 'not yet' }
  ];

  function startSellerQuiz() {
    S.mode = 'sellerquiz'; S.step = 0; S.squiz = {};
    return say('<b>&#127968; The 60-second seller match quiz!</b><br><br>' +
      'Three quick questions and I&rsquo;ll build your <b>seller plan &mdash; free valuation, staging advice and listing strategy</b>. No invented numbers, ever &mdash; your home&rsquo;s value comes from a real valuation, not a guess.<br><br>' +
      '<b>First: what are you selling?</b>',
      SELLER_TYPES.map(function (x) { return { label: x }; }));
  }

  function sellerQuizStep(text) {
    var t = text.trim();
    var tl = t.toLowerCase();
    if (S.step === 0) {
      S.squiz.property = canonChoice(t, SELLER_TYPES); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.squiz.property) + '</b> it is. &#127968;<br><br><b>And your timeline to sell?</b>',
        SELLER_TIMELINES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.squiz.timeline = canonChoice(t, SELLER_TIMELINES); S.step = 2;
      return say('Noted! Last one &mdash; <b>have you had a valuation yet?</b><br>' +
        '<i>A data-backed valuation is step one of every listing we take.</i>',
        SELLER_VAL);
    }
    if (S.step === 2) {
      var wantsVal = has(tl, 'not yet', 'free valuation');
      var isValued = (tl === 'valued' || has(tl, 'yes', 'valued', 'already'));
      S.squiz.valuation = wantsVal ? 'Not yet — free valuation requested' : (isValued ? 'Already valued' : t.slice(0, 60));
      S.step = 3;
      if (wantsVal) {
        return say('Perfect &mdash; we&rsquo;ll do your <b>free valuation</b> first, from live market data (never a guess). &#128200;<br><br><b>What&rsquo;s your name</b> for the seller list?');
      }
      return say('Great &mdash; we&rsquo;ll build your listing plan around that valuation. &#128200;<br><br><b>What&rsquo;s your name</b> for the seller list?');
    }
    if (S.step === 3) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the seller list?');
      }
      S.squiz.name = t; S.step = 4;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your seller plan to?');
    }
    if (S.step === 4) {
      var digits = digitsOf(tl);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.squiz.phone = t; S.step = 5;
      return finishSellerQuiz();
    }
  }

  function finishSellerQuiz() {
    var q = S.squiz;
    var valLine = /free valuation requested/.test(q.valuation)
      ? '<br><br>Plus your <b>free valuation</b> &mdash; priced from live market data, not guesswork.'
      : '';
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Seller quiz — qualified lead',
      details: 'Property ' + q.property + ' · Timeline ' + q.timeline + ' · Valuation ' + q.valuation,
      source: 'seller quiz'
    });
    S.mode = 'idle'; S.step = 0; S.squiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#127968;<br><br>Here&rsquo;s your seller profile:' },
      {
        dash: [
          ['Property', q.property],
          ['Timeline', q.timeline],
          ['Valuation', q.valuation]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will build your <b>seller plan &mdash; free valuation, staging advice, pro photography and negotiation</b> &mdash; and send it straight to your phone.' + valLine +
          '<br><br>Ready when you are: we can <b>start the valuation this week</b>. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second consult-prep quiz (2026-10-31 nightly upgrade, gym/salon pattern) ----------
     Mirrors the buyer/seller quizzes for the consultation itself. HONESTY (hard rule):
     Sofia NEVER invents home values, prices, sold stats, outcomes or availability —
     the quiz promises a personalized consultation plan built around the visitor's
     priority, plus what to bring to the consultation, nothing more.
     ROUTER AUDIT 2026-10-31: the chip value 'prep quiz' contains 'quiz', so the
     buyer quiz's word-start 'quiz' match (below) WOULD hijack it, and the
     seller trigger sits above the buyer trigger — hence the prep trigger sits
     BEFORE both. Audit of every branch above it: only mode dispatches sit above
     (booking/afterhours/quiz/sellerquiz, all mode-gated, so an idle 'prep quiz'
     cannot trip them), and — unlike gym — this demo has NO 'consult' booking
     keyword anywhere in the router, so no 'consult' hijack exists to guard
     against. Bare 'prep' alone triggers nothing (no branch matches it). */
  var PREP_PRIORS = ['Never worked with an agent', 'Bought or sold before', 'Investor / repeat client'];
  var PREP_PRIORITIES = ['Best price', 'Fastest move', 'Right neighborhood', 'Low-stress process'];

  function startPrepQuiz() {
    S.mode = 'prepquiz'; S.step = 0; S.prepquiz = {};
    return say('<b>&#128203; The 60-second consult-prep quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>consult-prep profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized consultation plan</b> built around what matters most to you, plus what to bring to your consultation. No spam, no guesswork.<br><br>' +
      '<b>First: have you worked with an agent before?</b>',
      PREP_PRIORS.map(function (c) { return { label: c }; }));
  }

  function prepQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.prepquiz.prior = canonChoice(t, PREP_PRIORS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.prepquiz.prior) + '</b>. &#128203;<br><br><b>What matters most</b> for your move?',
        PREP_PRIORITIES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.prepquiz.priority = canonChoice(t, PREP_PRIORITIES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.prepquiz.priority) + '</b> it is. &#128203;<br><br><b>What&rsquo;s your name</b> for the consult-prep profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the consult-prep profile?');
      }
      S.prepquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your consultation plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.prepquiz.phone = t;
      return finishPrepQuiz();
    }
  }

  function finishPrepQuiz() {
    var q = S.prepquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Consult-prep quiz — qualified lead',
      details: 'Prior ' + q.prior + ' · Priority ' + q.priority,
      source: 'consult-prep quiz'
    });
    S.mode = 'idle'; S.step = 0; S.prepquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#128203;<br><br>Here&rsquo;s your consult-prep profile:' },
      {
        dash: [
          ['Prior', q.prior],
          ['Priority', q.priority]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized consultation plan</b> built around <b>' + escapeHtml(q.priority) + '</b> and send it to your number &mdash; plus what to bring to your consultation (a note of your must-haves, your timeline, and your questions), so your first meeting is all signal, no guesswork. ' +
          'No invented promises here &mdash; your plan is built around your priority, and the consultation itself is where ' + escapeHtml(BIZ.host) + ' confirms the details with you. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second relocation quiz (2026-11-05 nightly upgrade, hotel 4th-quiz pattern) ----------
     Second demo with a fourth quiz (hotel got the first on 2026-11-05 13:00).
     HONESTY (hard rule): Sofia NEVER invents home values, prices, sold stats,
     outcomes or availability — the quiz promises a personalized relocation plan
     + neighborhood guide + video tours built around the visitor's situation and
     timeline, and the agent confirms the actual tour on the call, nothing more.
     ROUTER AUDIT 2026-11-05: the chip value 'relocation quiz' contains 'quiz',
     so the buyer quiz's word-start 'quiz' match would hijack it, and the
     'relocat' relocation service branch would ALSO hijack it (the 2026-10-20
     'buy' bug class) — hence the reloc trigger sits FIRST, before the prep
     trigger. Bare 'relocation' still reaches the relocation branch (the trigger
     needs the full 'relocation quiz' phrase); bare 'quiz' still starts the
     buyer quiz; bare 'relocat' triggers nothing new. */
  var RELOC_SITUATIONS = ['Relocating for work', 'Moving closer to family', 'Upsizing my home', 'Downsizing my home'];
  var RELOC_TIMELINES = ['This month', '1–3 months', '3–6 months', 'Just exploring'];

  function startRelocQuiz() {
    S.mode = 'relocquiz'; S.step = 0; S.relocquiz = {};
    return say('<b>&#128666; The 60-second relocation quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>relocation profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized relocation plan</b> built around your move: a neighborhood guide, video tours, and a landing plan before you ever pack a box. No spam, no guesswork.<br><br>' +
      '<b>First: what&rsquo;s bringing you to ' + escapeHtml(BIZ.city) + '?</b>',
      RELOC_SITUATIONS.map(function (c) { return { label: c }; }));
  }

  function relocQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.relocquiz.situation = canonChoice(t, RELOC_SITUATIONS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.relocquiz.situation) + '</b>. &#128666;<br><br><b>And your timeline to move?</b>',
        RELOC_TIMELINES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.relocquiz.timeline = canonChoice(t, RELOC_TIMELINES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.relocquiz.timeline) + '</b> it is. &#128666;<br><br><b>What&rsquo;s your name</b> for the relocation profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the relocation profile?');
      }
      S.relocquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your relocation plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.relocquiz.phone = t;
      return finishRelocQuiz();
    }
  }

  function finishRelocQuiz() {
    var q = S.relocquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Relocation quiz — qualified lead',
      details: 'Situation ' + q.situation + ' · Timeline ' + q.timeline,
      source: 'relocation quiz'
    });
    S.mode = 'idle'; S.step = 0; S.relocquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#128666;<br><br>Here&rsquo;s your relocation profile:' },
      {
        dash: [
          ['Situation', q.situation],
          ['Timeline', q.timeline]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized relocation plan</b> built around <b>' + escapeHtml(q.situation) + '</b> &mdash; a neighborhood guide for ' + escapeHtml(BIZ.city) + ', video tours of homes in your lane, and a landing plan before you pack a box &mdash; and send it to your number. ' +
          'No invented promises here &mdash; your plan is built around your move, and the agent confirms the actual tour with you on the call. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second investment quiz (2026-11-10 nightly upgrade, hotel 5th-quiz pattern) ----------
     Second demo with a fifth quiz (hotel got the first on 2026-11-10 13:10).
     HONESTY (hard rule): Sofia NEVER invents prices, cap rates, ROI figures,
     sold stats, availability, or guarantees — the quiz promises a personalized
     investment plan built around the visitor's goal + budget, plus an exact
     written market snapshot AT THE CONSULTATION, nothing more.
     ROUTER AUDIT 2026-11-10: the chip value 'investment quiz' contains 'quiz',
     so the buyer quiz's word-start 'quiz' match would hijack it (the 2026-10-20
     'buy' bug class) — hence the invest trigger sits FIRST among quiz triggers,
     before the relocation trigger. Audit of every other router branch: the only
     'invest' string anywhere in this file is the prep-quiz Q1 chip label
     'Investor / repeat client' (mode-gated chip, not a router keyword), so NO
     branch matches 'invest'/'investment'/'investor' as a prefix — bare
     'investment'/'investor' fall through to the graceful fallback (team-confirm),
     never a quiz; bare 'quiz' still starts the buyer quiz. */
  var INVEST_GOALS = ['Rental income', 'Fix & flip', 'Long-term appreciation', 'First investment'];
  var INVEST_BUDGETS = ['Under $250K', '$250K–$500K', '$500K–$1M', '$1M+'];

  function startInvestQuiz() {
    S.mode = 'investquiz'; S.step = 0; S.investquiz = {};
    return say('<b>&#128200; The 60-second investment quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>investment profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized investment plan</b> built around your goal and budget, plus an exact written market snapshot at the consultation. No spam, no guesswork.<br><br>' +
      '<b>First: what&rsquo;s your investment goal?</b>',
      INVEST_GOALS.map(function (c) { return { label: c }; }));
  }

  function investQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.investquiz.goal = canonChoice(t, INVEST_GOALS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.investquiz.goal) + '</b>. &#128200;<br><br><b>And your budget?</b>',
        INVEST_BUDGETS.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.investquiz.budget = canonChoice(t, INVEST_BUDGETS); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.investquiz.budget) + '</b> it is. &#128200;<br><br><b>What&rsquo;s your name</b> for the investment profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the investment profile?');
      }
      S.investquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your investment plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.investquiz.phone = t;
      return finishInvestQuiz();
    }
  }

  function finishInvestQuiz() {
    var q = S.investquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Investment quiz — qualified lead',
      details: 'Goal ' + q.goal + ' · Budget ' + q.budget,
      source: 'investment quiz'
    });
    S.mode = 'idle'; S.step = 0; S.investquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#128200;<br><br>Here&rsquo;s your investment profile:' },
      {
        dash: [
          ['Goal', q.goal],
          ['Budget', q.budget]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized investment plan</b> built around <b>' + escapeHtml(q.goal) + '</b> and your <b>' + escapeHtml(q.budget) + '</b> budget &mdash; plus an exact written market snapshot at the consultation &mdash; and send it to your number. ' +
          'No invented promises here &mdash; your plan is built around your goal and budget, and the consultation itself is where ' + escapeHtml(BIZ.host) + ' confirms the details with you. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second downsizing quiz (2026-11-16 nightly upgrade, hotel 6th-quiz pattern) ----------
     First demo with a SIXTH quiz (hotel got the first on 2026-11-15).
     HONESTY (hard rule): Sofia NEVER invents prices, home values, sold stats,
     availability, or guarantees — the quiz promises a personalized downsizing
     plan built around the visitor's home + timeline, plus a right-size home
     search and an exact written market snapshot AT THE CONSULTATION, nothing more.
     ROUTER AUDIT 2026-11-16: the chip value 'downsizing quiz' contains 'quiz',
     so the buyer quiz's word-start 'quiz' match would hijack it (the 2026-10-20
     'buy' bug class) — hence the downsizing trigger sits FIRST among quiz
     triggers, before the relocation trigger AND the buyer quiz. The 'downsize
     quiz' alias rides the same trigger. Audit of every other router branch: no
     branch matches 'downsizing'/'downsize' as a prefix — bare 'downsizing' /
     'downsize' fall through to the graceful fallback (team-confirm), never a
     quiz; bare 'quiz' still starts the buyer quiz. Note the relocation quiz's
     Q1 chip 'Downsizing my home' is a mode-gated chip (relocquiz mode only),
     not a router keyword, so it cannot hijack the downsizing trigger. */
  var DOWNSIZE_HOMES = ['Family home — kids moved out', 'Large home, too much upkeep', 'Condo or townhouse', 'Investment property to sell'];
  var DOWNSIZE_TIMELINES = ['ASAP', '1–3 months', '3–6 months', 'Just exploring'];

  function startDownsizingQuiz() {
    S.mode = 'downsizingquiz'; S.step = 0; S.downsizingquiz = {};
    return say('<b>&#127968; The 60-second downsizing quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>downsizing profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized downsizing plan</b> built around your home and timeline &mdash; a right-size home search, plus an exact written market snapshot at the consultation. No spam, no guesswork.<br><br>' +
      '<b>First: what does your current home look like?</b>',
      DOWNSIZE_HOMES.map(function (c) { return { label: c }; }));
  }

  function downsizingQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.downsizingquiz.home = canonChoice(t, DOWNSIZE_HOMES); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.downsizingquiz.home) + '</b>. &#127968;<br><br><b>And your timeline to move?</b>',
        DOWNSIZE_TIMELINES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.downsizingquiz.timeline = canonChoice(t, DOWNSIZE_TIMELINES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.downsizingquiz.timeline) + '</b> it is. &#127968;<br><br><b>What&rsquo;s your name</b> for the downsizing profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the downsizing profile?');
      }
      S.downsizingquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your downsizing plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.downsizingquiz.phone = t;
      return finishDownsizingQuiz();
    }
  }

  function finishDownsizingQuiz() {
    var q = S.downsizingquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Downsizing quiz — qualified lead',
      details: 'Home ' + q.home + ' · Timeline ' + q.timeline,
      source: 'downsizing quiz'
    });
    S.mode = 'idle'; S.step = 0; S.downsizingquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#127968;<br><br>Here&rsquo;s your downsizing profile:' },
      {
        dash: [
          ['Home', q.home],
          ['Timeline', q.timeline]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized downsizing plan</b> built around <b>' + escapeHtml(q.home) + '</b> and your <b>' + escapeHtml(q.timeline) + '</b> timeline &mdash; a right-size home search, plus an exact written market snapshot at the consultation &mdash; and send it to your number. ' +
          'No invented promises here &mdash; your plan is built around your home and timeline, and the consultation itself is where ' + escapeHtml(BIZ.host) + ' confirms the details with you. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second luxury quiz (2026-11-21 nightly upgrade, med-spa 7th-quiz pattern) ----------
     Second demo with a SEVENTH quiz (med-spa got the first on 2026-11-19).
     HONESTY (hard rule): Sofia NEVER invents prices, home values, sold stats,
     availability, or guarantees — the quiz promises a personalized luxury plan
     built around the visitor's home type + priority, plus private previews and
     an exact written market snapshot AT THE CONSULTATION, nothing more.
     ROUTER AUDIT 2026-11-21: candidates were 'luxury quiz', 'mortgage quiz',
     'rental quiz', 'valuation quiz', 'new-home quiz'. 'luxury quiz' is
     cleanest: the word 'luxury' appears NOWHERE else in this file or the
     landing page — no router keyword, no chip label, no copy — so no earlier
     branch can match it and bare 'luxury' reaches the graceful fallback.
     Rejected: 'mortgage quiz' ('mortgage' is a live info-branch keyword in the
     pre-approval branch, and the buyer quiz already covers pre-approval);
     'rental quiz' ('Rental income' is an investment-quiz Q1 chip, topical
     overlap with the investment quiz); 'valuation quiz' ('valu' is a live
     info-branch keyword, and the seller quiz already covers valuations);
     'new-home quiz' (hyphenated chip value, topical overlap with the buyer
     quiz). Note: as full 'X quiz' phrases, 'rental quiz' and 'new-home quiz'
     fall into the buyer quiz's word-start 'quiz' catch-all (pre-existing
     router behavior) — only their BARE keywords reach the graceful fallback.
     The chip value 'luxury quiz' contains 'quiz', so the buyer quiz's
     word-start 'quiz' match would hijack it (the 2026-10-20 'buy' bug class)
     — hence the luxury trigger sits FIRST among quiz triggers, before the
     downsizing trigger AND the buyer quiz. Bare 'quiz' still starts the buyer
     quiz; bare 'luxury' / 'luxury home' reach the graceful fallback, never a quiz. */
  var LUXURY_HOMES = ['Luxury estate', 'Penthouse', 'Waterfront home', 'Luxury condo'];
  var LUXURY_PRIORITIES = ['Privacy & space', 'Prime location', 'Resort-style amenities', 'Investment value'];

  function startLuxuryQuiz() {
    S.mode = 'luxuryquiz'; S.step = 0; S.luxuryquiz = {};
    return say('<b>&#128081; The 60-second luxury quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>luxury profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized luxury plan</b> built around your home and what matters most to you &mdash; private previews, plus an exact written market snapshot at the consultation. No spam, no guesswork.<br><br>' +
      '<b>First: what kind of luxury home are you dreaming of?</b>',
      LUXURY_HOMES.map(function (c) { return { label: c }; }));
  }

  function luxuryQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.luxuryquiz.home = canonChoice(t, LUXURY_HOMES); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.luxuryquiz.home) + '</b>. &#128081;<br><br><b>What matters most</b> in your luxury home?',
        LUXURY_PRIORITIES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.luxuryquiz.priority = canonChoice(t, LUXURY_PRIORITIES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.luxuryquiz.priority) + '</b> it is. &#128081;<br><br><b>What&rsquo;s your name</b> for the luxury profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the luxury profile?');
      }
      S.luxuryquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your luxury plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.luxuryquiz.phone = t;
      return finishLuxuryQuiz();
    }
  }

  function finishLuxuryQuiz() {
    var q = S.luxuryquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Luxury quiz — qualified lead',
      details: 'Home ' + q.home + ' · Priority ' + q.priority,
      source: 'luxury quiz'
    });
    S.mode = 'idle'; S.step = 0; S.luxuryquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#128081;<br><br>Here&rsquo;s your luxury profile:' },
      {
        dash: [
          ['Home', q.home],
          ['Priority', q.priority]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized luxury plan</b> built around <b>' + escapeHtml(q.home) + '</b> and your <b>' + escapeHtml(q.priority) + '</b> priority &mdash; private previews, plus an exact written market snapshot at the consultation &mdash; and send it to your number. ' +
          'No invented promises here &mdash; your plan is built around your home and priority, and the consultation itself is where ' + escapeHtml(BIZ.host) + ' confirms the details with you. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second foreclosure quiz (2026-12-04 nightly upgrade, hotel 8th-quiz pattern) ----------
     First demo with an EIGHTH quiz (hotel got the first on 2026-12-03).
     HONESTY (hard rule): Sofia NEVER invents prices, home values, sold stats,
     availability, or guarantees — the quiz promises a personalized foreclosure
     plan built around the visitor's situation + timeline, plus off-market
     distressed previews and an exact written market snapshot AT THE
     CONSULTATION, nothing more.
     ROUTER AUDIT 2026-12-04: candidates were 'foreclosure quiz', 'mortgage quiz',
     'rental quiz', 'valuation quiz', 'new-home quiz', 'condo quiz'. 'foreclosure quiz' is
     cleanest: the word 'foreclosure' appears NOWHERE else in this file or the
     landing page as code — no router keyword, no chip label, no copy — except
     one pre-existing documentation comment in the has() doc above ("foreclosure"
     must not trip a "close" keyword), which matches nothing. No router keyword
     matches 'foreclos' as a word-start prefix, and the 'close' hours keyword
     cannot match inside 'foreclosure' anyway ('foreclosure' contains no 'close'
     substring at all, and word-start matching needs a non-letter before the
     keyword). So bare 'foreclosure' / 'foreclosures' / "i'm facing foreclosure" /
     'foreclosure homes' all reach the graceful fallback, never a quiz.
     Rejected: 'mortgage quiz' ('mortgage' is a live info-branch keyword in the
     pre-approval branch, and the buyer quiz already covers pre-approval);
     'valuation quiz' ('valu' is a live info-branch keyword, and the seller quiz
     already covers valuations); 'rental quiz' ('Rental income' is an
     investment-quiz Q1 chip, topical overlap with the investment quiz);
     'new-home quiz' (hyphenated chip value, topical overlap with the buyer
     quiz); 'condo quiz' (topical overlap with the buyer quiz and the seller
     quiz's 'Condo' chip). Note: as full 'X quiz' phrases, 'rental quiz',
     'new-home quiz' and 'condo quiz' fall into the buyer quiz's word-start
     'quiz' catch-all (pre-existing router behavior) — only their BARE keywords
     reach the graceful fallback. The chip value 'foreclosure quiz' contains
     'quiz', so the buyer quiz's word-start 'quiz' match would hijack it (the
     2026-10-20 'buy' bug class) — hence the foreclosure trigger sits FIRST
     among quiz triggers, before the luxury trigger AND the buyer quiz. Bare
     'quiz' still starts the buyer quiz; bare 'foreclosure' reaches the graceful
     fallback, never a quiz. */
  var FORECLOSURE_SITUATIONS = ['Pre-foreclosure', 'Bank-owned (REO)', 'Auction', 'Short sale'];
  var FORECLOSURE_TIMELINES = ['ASAP', '1–3 months', '3–6 months', 'Just exploring'];

  function startForeclosureQuiz() {
    S.mode = 'foreclosurequiz'; S.step = 0; S.foreclosurequiz = {};
    return say('<b>&#127962; The 60-second foreclosure quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>foreclosure profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized foreclosure plan</b> built around your situation and timeline &mdash; off-market distressed previews, plus an exact written market snapshot at the consultation. No spam, no guesswork.<br><br>' +
      '<b>First: what&rsquo;s your situation?</b>',
      FORECLOSURE_SITUATIONS.map(function (c) { return { label: c }; }));
  }

  function foreclosureQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.foreclosurequiz.situation = canonChoice(t, FORECLOSURE_SITUATIONS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.foreclosurequiz.situation) + '</b>. &#127962;<br><br><b>And your timeline?</b>',
        FORECLOSURE_TIMELINES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.foreclosurequiz.timeline = canonChoice(t, FORECLOSURE_TIMELINES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.foreclosurequiz.timeline) + '</b> it is. &#127962;<br><br><b>What&rsquo;s your name</b> for the foreclosure profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the foreclosure profile?');
      }
      S.foreclosurequiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your foreclosure plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.foreclosurequiz.phone = t;
      return finishForeclosureQuiz();
    }
  }

  function finishForeclosureQuiz() {
    var q = S.foreclosurequiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Foreclosure quiz — qualified lead',
      details: 'Situation ' + q.situation + ' · Timeline ' + q.timeline,
      source: 'foreclosure quiz'
    });
    S.mode = 'idle'; S.step = 0; S.foreclosurequiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#127962;<br><br>Here&rsquo;s your foreclosure profile:' },
      {
        dash: [
          ['Situation', q.situation],
          ['Timeline', q.timeline]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized foreclosure plan</b> built around <b>' + escapeHtml(q.situation) + '</b> and your <b>' + escapeHtml(q.timeline) + '</b> timeline &mdash; off-market distressed previews, plus an exact written market snapshot at the consultation &mdash; and send it to your number. ' +
          'No invented promises here &mdash; your plan is built around your situation and timeline, and the consultation itself is where ' + escapeHtml(BIZ.host) + ' confirms the details with you. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second commercial quiz (2026-12-09 nightly upgrade, hotel 9th-quiz pattern) ----------
     Second demo with a NINTH quiz (hotel got the first on 2026-12-08).
     HONESTY (hard rule): Sofia NEVER invents prices, home values, sold stats,
     or promises — the quiz promises a personalized commercial plan built
     around the visitor's property type + goal, plus off-market commercial
     previews and an exact written market snapshot AT THE CONSULTATION,
     nothing more.
     ROUTER AUDIT 2026-12-09: candidates were 'commercial quiz', 'open-house quiz',
     'rental quiz', 'land quiz', 'first-time buyer quiz', 'new construction quiz'.
     'commercial quiz' is cleanest: the word 'commercial' appears NOWHERE else
     in this file or the landing page — no router keyword, no chip label, no
     copy — so no earlier branch can match it and bare 'commercial' reaches the
     graceful fallback. Note the commission branch keyword 'commission' cannot
     match inside 'commercial' (different word), and the hours branch 'close'
     cannot match either. Rejected: 'open-house quiz' ('open house' /
     'open-house' is a live info branch, but it sits AFTER the buyer quiz's
     word-start 'quiz' match, so the full phrase falls into the buyer-quiz
     catch-all — only bare 'open house' answers the Saturday open-house
     question); 'first-time buyer quiz' ('first-time' /
     'first time' / 'first buyer' is a live info branch, and 'buy' would match
     too); 'rental quiz' ('Rental income' is an investment-quiz Q1 chip,
     topical overlap with the investment quiz); 'land quiz' ('Land / lot' is a
     seller-quiz Q1 chip, topical overlap with the seller quiz, and land buyers
     blur into the buyer quiz); 'new construction quiz' (topical overlap with
     the buyer quiz — the listings branch already features a new build — and
     the 'new in town' relocation keyword sits nearby). Note: as full 'X quiz'
     phrases, 'rental quiz', 'land quiz', 'new construction quiz' and
     'open-house quiz' fall into
     the buyer quiz's word-start 'quiz' catch-all (pre-existing router
     behavior) — only their BARE keywords reach the graceful fallback. The chip
     value 'commercial quiz' contains 'quiz', so the buyer quiz's word-start
     'quiz' match would hijack it (the 2026-10-20 'buy' bug class) — hence the
     commercial trigger sits FIRST among quiz triggers, before the foreclosure
     trigger AND the buyer quiz. Bare 'quiz' still starts the buyer quiz; bare
     'commercial' reaches the graceful fallback, never a quiz. */
  var COMMERCIAL_PROPERTIES = ['Office space', 'Retail storefront', 'Warehouse or industrial', 'Multi-family building'];
  var COMMERCIAL_GOALS = ['Lease a space', 'Buy a property', 'Sell a property', 'Invest in commercial'];

  function startCommercialQuiz() {
    S.mode = 'commercialquiz'; S.step = 0; S.commercialquiz = {};
    return say('<b>&#127970; The 60-second commercial quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>commercial profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized commercial plan</b> built around your property type and goal &mdash; off-market commercial previews, plus an exact written market snapshot at the consultation. No spam, no guesswork.<br><br>' +
      '<b>First: what kind of commercial space are you looking for?</b>',
      COMMERCIAL_PROPERTIES.map(function (c) { return { label: c }; }));
  }

  function commercialQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.commercialquiz.property = canonChoice(t, COMMERCIAL_PROPERTIES); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.commercialquiz.property) + '</b>. &#127970;<br><br><b>And your goal?</b>',
        COMMERCIAL_GOALS.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.commercialquiz.goal = canonChoice(t, COMMERCIAL_GOALS); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.commercialquiz.goal) + '</b> it is. &#127970;<br><br><b>What&rsquo;s your name</b> for the commercial profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the commercial profile?');
      }
      S.commercialquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your commercial plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.commercialquiz.phone = t;
      return finishCommercialQuiz();
    }
  }

  function finishCommercialQuiz() {
    var q = S.commercialquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Commercial quiz — qualified lead',
      details: 'Property ' + q.property + ' · Goal ' + q.goal,
      source: 'commercial quiz'
    });
    S.mode = 'idle'; S.step = 0; S.commercialquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#127970;<br><br>Here&rsquo;s your commercial profile:' },
      {
        dash: [
          ['Property', q.property],
          ['Goal', q.goal]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized commercial plan</b> built around <b>' + escapeHtml(q.property) + '</b> and your <b>' + escapeHtml(q.goal) + '</b> goal &mdash; off-market commercial previews, plus an exact written market snapshot at the consultation &mdash; and send it to your number. ' +
          'No invented promises here &mdash; your plan is built around your property and goal, and the consultation itself is where ' + escapeHtml(BIZ.host) + ' confirms the details with you. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second second-home quiz (2026-12-14 nightly upgrade, hotel 10th-quiz pattern) ----------
     Second demo with a TENTH quiz (hotel got the first on 2026-12-13).
     HONESTY (hard rule): Sofia NEVER invents prices, home values, sold stats,
     availability, listings, or guarantees — the quiz promises a personalized
     second-home plan built around the visitor's preferred type + intended use,
     plus off-market second-home previews and an exact written market snapshot
     AT THE CONSULTATION, nothing more.
     ROUTER AUDIT 2026-12-14: candidates were 'waterfront quiz', 'condo quiz',
     'second-home quiz', 'staging quiz', 'cabin quiz', 'townhouse quiz',
     'probate quiz', 'fixer-upper quiz', 'acreage quiz'. 'second-home quiz' is
     cleanest: the phrases 'second-home' and 'second home' appear NOWHERE else
     in this file or the landing page — no router keyword, no chip label, no
     copy — so no earlier branch can match the trigger phrase and bare
     'second-home' / 'second home' reach the graceful fallback. Rejected:
     'waterfront quiz' ('Waterfront home' is a luxury-quiz Q1 chip);
     'condo quiz' ('Condo' is a seller-quiz Q1 chip, 'Condo or townhouse' a
     downsizing Q1 chip, 'Luxury condo' a luxury Q1 chip); 'staging quiz'
     ('staging' is live selling/commission copy); 'townhouse quiz'
     ('Townhouse' is a seller-quiz Q1 chip and 'Condo or townhouse' a
     downsizing Q1 chip). 'cabin', 'probate', 'fixer-upper' and 'acreage'
     are also absent, but second-home is the broader, higher-intent buyer
     segment for this brokerage and was preferred in the audit order.
     The chip value 'second-home quiz' contains 'quiz', so the buyer quiz's
     word-start 'quiz' match would hijack it (the 2026-10-20 'buy' bug
     class) — hence the second-home trigger sits FIRST among quiz triggers,
     before the commercial trigger AND the buyer quiz. The 'second home quiz'
     spelling rides the same trigger. Bare 'quiz' still starts the buyer
     quiz; bare 'second-home' reaches the graceful fallback, never a quiz. */
  var SECONDHOME_TYPES = ['Weekend getaway', 'Mountain retreat', 'Lake house', 'Family gathering place'];
  var SECONDHOME_USES = ['Personal use only', 'Rent it out sometimes', 'Future retirement home', 'Host family and friends'];

  function startSecondHomeQuiz() {
    S.mode = 'secondhomequiz'; S.step = 0; S.secondhomequiz = {};
    return say('<b>&#127794; The 60-second second-home quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>second-home profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized second-home plan</b> built around your preferred type and intended use &mdash; off-market second-home previews, plus an exact written market snapshot at the consultation. No spam, no guesswork.<br><br>' +
      '<b>First: what kind of second home are you picturing?</b>',
      SECONDHOME_TYPES.map(function (c) { return { label: c }; }));
  }

  function secondHomeQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.secondhomequiz.type = canonChoice(t, SECONDHOME_TYPES); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.secondhomequiz.type) + '</b>. &#127794;<br><br><b>And how will you mainly use it?</b>',
        SECONDHOME_USES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.secondhomequiz.use = canonChoice(t, SECONDHOME_USES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.secondhomequiz.use) + '</b> it is. &#127794;<br><br><b>What&rsquo;s your name</b> for the second-home profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the second-home profile?');
      }
      S.secondhomequiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your second-home plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.secondhomequiz.phone = t;
      return finishSecondHomeQuiz();
    }
  }

  function finishSecondHomeQuiz() {
    var q = S.secondhomequiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Second-home quiz — qualified lead',
      details: 'Type ' + q.type + ' · Use ' + q.use,
      source: 'second-home quiz'
    });
    S.mode = 'idle'; S.step = 0; S.secondhomequiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#127794;<br><br>Here&rsquo;s your second-home profile:' },
      {
        dash: [
          ['Type', q.type],
          ['Use', q.use]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized second-home plan</b> built around a <b>' + escapeHtml(q.type) + '</b> for <b>' + escapeHtml(q.use) + '</b> &mdash; off-market second-home previews, plus an exact written market snapshot at the consultation &mdash; and send it to your number. ' +
          'No invented promises here &mdash; your plan is built around your type and intended use, and the consultation itself is where ' + escapeHtml(BIZ.host) + ' confirms the details with you. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second multigenerational quiz (2026-12-19 nightly upgrade, hotel 11th-quiz pattern) ----------
     Second demo with an ELEVENTH quiz (hotel got the first on 2026-12-18).
     HONESTY (hard rule): Sofia NEVER invents prices, home values, sold stats,
     listings, or promises of any kind — the quiz promises a personalized
     multigenerational plan built around the visitor's household situation +
     top priority, plus off-market multigenerational previews and an exact
     written market snapshot AT THE CONSULTATION, nothing more. No zoning,
     permit, tax, legal or financing claims either.
     ROUTER AUDIT 2026-12-19: candidates were 'multigenerational quiz',
     'inherited quiz', 'landlord quiz', 'military quiz', 'veteran quiz',
     'divorce quiz', 'new-build quiz', 'probate quiz', 'cabin quiz',
     'acreage quiz', 'fixer-upper quiz', 'retirement quiz'.
     'multigenerational quiz' is cleanest: 'multigenerational' and
     'multi-generational' appear NOWHERE else in this file or the landing
     page (grep-verified 0/0) — no router keyword, no chip label, no copy,
     not a Q1/Q2 chip of any prior quiz, no booking reason — so no earlier
     branch can match the trigger phrase and bare 'multigenerational' /
     'multi-generational' reach the graceful fallback. The Q1/Q2 chips
     ('Parents moving in with us', 'Adult children moving back', 'Three
     generations together', 'Planning ahead for family' / 'Separate
     entrance', 'Two primary suites', 'Single-level living', 'Flexible
     extra space') are likewise absent from every prior quiz. Rejected:
     'inherited', 'landlord', 'military', 'veteran' and 'divorce' are also
     absent (0/0) but narrower or sensitive-life-event segments;
     multigenerational is the broader, positive, high-intent household
     segment and was preferred in the audit order. 'new-build quiz'
     ('new build' is live listings copy + landing-page copy);
     'retirement quiz' ('Future retirement home' is a second-home Q2
     chip); 'probate', 'cabin', 'acreage' and 'fixer-upper' appear only
     in the 2026-12-14 audit comment above and stay banked.
     The chip value 'multigenerational quiz' contains 'quiz', so the buyer
     quiz's word-start 'quiz' match would hijack it (the 2026-10-20 'buy'
     bug class) — hence the multigenerational trigger sits FIRST among
     quiz triggers, before the second-home trigger AND the buyer quiz.
     The 'multi-generational quiz' spelling rides the same trigger. Bare
     'quiz' still starts the buyer quiz; bare 'multigenerational' reaches
     the graceful fallback, never a quiz. */
  var MULTIGEN_SITUATIONS = ['Parents moving in with us', 'Adult children moving back', 'Three generations together', 'Planning ahead for family'];
  var MULTIGEN_PRIORITIES = ['Separate entrance', 'Two primary suites', 'Single-level living', 'Flexible extra space'];

  function startMultigenerationalQuiz() {
    S.mode = 'multigenerationalquiz'; S.step = 0; S.multigenerationalquiz = {};
    return say('<b>&#128106; The 60-second multigenerational quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>multigenerational profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized multigenerational plan</b> built around your household situation and top priority &mdash; off-market multigenerational previews, plus an exact written market snapshot at the consultation. No spam, no guesswork.<br><br>' +
      '<b>First: who will be living under one roof?</b>',
      MULTIGEN_SITUATIONS.map(function (c) { return { label: c }; }));
  }

  function multigenerationalQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.multigenerationalquiz.situation = canonChoice(t, MULTIGEN_SITUATIONS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.multigenerationalquiz.situation) + '</b>. &#128106;<br><br><b>And what matters most for everyone\'s comfort?</b>',
        MULTIGEN_PRIORITIES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.multigenerationalquiz.priority = canonChoice(t, MULTIGEN_PRIORITIES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.multigenerationalquiz.priority) + '</b> it is. &#128106;<br><br><b>What&rsquo;s your name</b> for the multigenerational profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the multigenerational profile?');
      }
      S.multigenerationalquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your multigenerational plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.multigenerationalquiz.phone = t;
      return finishMultigenerationalQuiz();
    }
  }

  function finishMultigenerationalQuiz() {
    var q = S.multigenerationalquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Multigenerational quiz — qualified lead',
      details: 'Situation ' + q.situation + ' · Priority ' + q.priority,
      source: 'multigenerational quiz'
    });
    S.mode = 'idle'; S.step = 0; S.multigenerationalquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#128106;<br><br>Here&rsquo;s your multigenerational profile:' },
      {
        dash: [
          ['Situation', q.situation],
          ['Priority', q.priority]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized multigenerational plan</b> built around <b>' + escapeHtml(q.situation) + '</b> with <b>' + escapeHtml(q.priority) + '</b> &mdash; off-market multigenerational previews, plus an exact written market snapshot at the consultation &mdash; and send it to your number. ' +
          'No invented promises here &mdash; your plan is built around your household situation and top priority, and the consultation itself is where ' + escapeHtml(BIZ.host) + ' confirms the details with you. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-second farm quiz (2026-12-24 nightly upgrade, hotel 12th-quiz pattern) ----------
     Second demo with a TWELFTH quiz (hotel got the first on 2026-12-23).
     HONESTY (hard rule): Sofia NEVER invents prices, land values, sold stats,
     availability, listings, or guarantees — the quiz promises a personalized
     farm plan built around the visitor's preferred property type + plan for
     the land, plus off-market farm previews and an exact written market
     snapshot AT THE CONSULTATION, nothing more. No zoning, water-rights,
     permit, tax, legal or financing claims either.
     ROUTER AUDIT 2026-12-24: candidates were 'farm quiz', 'duplex quiz',
     'golf quiz', 'historic quiz', 'walkable quiz', 'pet-friendly quiz',
     'tiny quiz', 'off-grid quiz', 'modern quiz', 'cottage quiz',
     'rural quiz', 'senior quiz', 'starter quiz', 'dream-home quiz',
     'inherited quiz', 'landlord quiz', 'military quiz', 'veteran quiz',
     'divorce quiz', 'probate quiz', 'cabin quiz', 'acreage quiz',
     'fixer-upper quiz', 'new-build quiz', 'retirement quiz',
     'waterfront quiz', 'condo quiz', 'staging quiz', 'townhouse quiz',
     'rental quiz', 'adu quiz', 'ranch quiz', 'lake quiz', 'mountain quiz',
     'school quiz', 'commute quiz'.
     'farm quiz' is cleanest: 'farm' appears NOWHERE else in this file or
     the landing page (grep-verified 0/0) — no router keyword, no chip
     label, no copy, not a Q1/Q2 chip of any prior quiz, no booking
     reason — so no earlier branch can match the trigger phrase and bare
     'farm' reaches the graceful fallback. The Q1/Q2 chips ('Working
     farm', 'Hobby farm', 'Farmhouse & land', 'Orchard or vineyard' /
     'Farm it myself', 'Lease the land out', 'Family homestead', 'Hold
     for the future') are likewise absent from every prior quiz. Farm and
     land buyers are a distinct, high-intent segment for a Boise brokerage
     that none of the 11 existing quizzes covers. Rejected: 'duplex'
     (overlaps the investment quiz's rental-income angle and the
     commercial quiz's 'Multi-family building' chip); 'golf' / 'historic'
     / 'walkable' / 'pet-friendly' / 'tiny' / 'off-grid' / 'modern' /
     'cottage' / 'rural' are also absent (0/0) but narrower lifestyle or
     feature segments, and 'golf' implies golf-community listings the demo
     never claims; 'senior' / 'starter' / 'dream-home' blur into the
     downsizing and buyer/first-time flows; 'inherited', 'landlord',
     'military', 'veteran' and 'divorce' are narrower or
     sensitive-life-event segments; 'probate', 'cabin', 'acreage' and
     'fixer-upper' appear only in prior audit comments and stay banked;
     'new-build' ('new build' is live listings/landing copy);
     'retirement' ('Future retirement home' is a second-home Q2 chip);
     'waterfront' ('Waterfront home' is a luxury Q1 chip); 'condo' and
     'townhouse' (seller/downsizing/luxury Q1 chips); 'staging' (live
     selling/commission copy); 'rental' ('Rental income' is an investment
     Q1 chip, live copy); 'adu' (only inside 'Adult children' copy);
     'ranch' (live ranch-style copy throughout); 'lake' / 'mountain'
     (second-home Q1 chips 'Lake house' / 'Mountain retreat'); 'school' /
     'commute' (live relocation copy).
     The chip value 'farm quiz' contains 'quiz', so the buyer quiz's
     word-start 'quiz' match would hijack it (the 2026-10-20 'buy' bug
     class) — hence the farm trigger sits FIRST among quiz triggers,
     before the multigenerational trigger AND the buyer quiz. Bare 'quiz'
     still starts the buyer quiz; bare 'farm' reaches the graceful
     fallback, never a quiz. */
  var FARM_PROPERTIES = ['Working farm', 'Hobby farm', 'Farmhouse & land', 'Orchard or vineyard'];
  var FARM_PLANS = ['Farm it myself', 'Lease the land out', 'Family homestead', 'Hold for the future'];

  function startFarmQuiz() {
    S.mode = 'farmquiz'; S.step = 0; S.farmquiz = {};
    return say('<b>&#128668; The 60-second farm quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>farm profile</b> &mdash; then ' + escapeHtml(BIZ.host) + ' puts together a <b>personalized farm plan</b> built around your preferred property type and your plan for the land &mdash; off-market farm previews, plus an exact written market snapshot at the consultation. No spam, no guesswork.<br><br>' +
      '<b>First: what kind of farm property are you picturing?</b>',
      FARM_PROPERTIES.map(function (c) { return { label: c }; }));
  }

  function farmQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.farmquiz.property = canonChoice(t, FARM_PROPERTIES); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.farmquiz.property) + '</b>. &#128668;<br><br><b>And what&rsquo;s your plan for the land?</b>',
        FARM_PLANS.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.farmquiz.plan = canonChoice(t, FARM_PLANS); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.farmquiz.plan) + '</b> it is. &#128668;<br><br><b>What&rsquo;s your name</b> for the farm profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the farm profile?');
      }
      S.farmquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your farm plan to?');
    }
    if (S.step === 3) {
      var digits = digitsOf(t);
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.farmquiz.phone = t;
      return finishFarmQuiz();
    }
  }

  function finishFarmQuiz() {
    var q = S.farmquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Farm quiz — qualified lead',
      details: 'Property ' + q.property + ' · Plan ' + q.plan,
      source: 'farm quiz'
    });
    S.mode = 'idle'; S.step = 0; S.farmquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#128668;<br><br>Here&rsquo;s your farm profile:' },
      {
        dash: [
          ['Property', q.property],
          ['Plan', q.plan]
        ]
      },
      {
        html: '<b>' + escapeHtml(BIZ.host) + '</b> will put together your <b>personalized farm plan</b> built around <b>' + escapeHtml(q.property) + '</b> with a <b>' + escapeHtml(q.plan) + '</b> plan &mdash; off-market farm previews, plus an exact written market snapshot at the consultation &mdash; and send it to your number. ' +
          'No invented promises here &mdash; your plan is built around your property type and your plan for the land, and the consultation itself is where ' + escapeHtml(BIZ.host) + ' confirms the details with you. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- main router ---------- */
  function route(text) {
    var t = text.toLowerCase().trim();

    if (S.mode === 'booking') return bookingStep(text);
    if (S.mode === 'afterhours') return afterHoursStep(text);
    if (S.mode === 'quiz') return quizStep(text);
    if (S.mode === 'sellerquiz') return sellerQuizStep(text);
    if (S.mode === 'prepquiz') return prepQuizStep(text);
    if (S.mode === 'relocquiz') return relocQuizStep(text);
    if (S.mode === 'investquiz') return investQuizStep(text);
    if (S.mode === 'downsizingquiz') return downsizingQuizStep(text);
    if (S.mode === 'luxuryquiz') return luxuryQuizStep(text);
    if (S.mode === 'foreclosurequiz') return foreclosureQuizStep(text);
    if (S.mode === 'commercialquiz') return commercialQuizStep(text);
    if (S.mode === 'secondhomequiz') return secondHomeQuizStep(text);
    if (S.mode === 'multigenerationalquiz') return multigenerationalQuizStep(text);
    if (S.mode === 'farmquiz') return farmQuizStep(text);
    /* 60-sec farm quiz trigger FIRST among quiz triggers (see audit above):
       before the multigenerational trigger AND the buyer quiz's word-start
       'quiz' match, which would otherwise hijack the 'farm quiz' chip value. */
    if (has(t, 'farm quiz')) return startFarmQuiz();
    /* 60-sec multigenerational quiz trigger (farm sits first; see audit above):
       before the second-home trigger AND the buyer quiz's word-start 'quiz'
       match, which would otherwise hijack the 'multigenerational quiz' chip value. */
    if (has(t, 'multigenerational quiz', 'multi-generational quiz')) return startMultigenerationalQuiz();
    /* 60-sec second-home quiz trigger (multigenerational sits first; see audit above):
       before the commercial trigger AND the buyer quiz's word-start 'quiz'
       match, which would otherwise hijack the 'second-home quiz' chip value. */
    if (has(t, 'second-home quiz', 'second home quiz')) return startSecondHomeQuiz();
    /* 60-sec commercial quiz trigger (second-home sits first; see audit above):
       before the foreclosure trigger AND the buyer quiz's word-start 'quiz'
       match, which would otherwise hijack the 'commercial quiz' chip value. */
    if (has(t, 'commercial quiz')) return startCommercialQuiz();
    /* 60-sec foreclosure quiz trigger FIRST among quiz triggers (see audit above):
       before the luxury trigger AND the buyer quiz's word-start 'quiz'
       match, which would otherwise hijack the 'foreclosure quiz' chip value. */
    if (has(t, 'foreclosure quiz')) return startForeclosureQuiz();
    /* 60-sec luxury quiz trigger (foreclosure sits first; see audit above):
       before the downsizing trigger AND the buyer quiz's word-start 'quiz'
       match, which would otherwise hijack the 'luxury quiz' chip value. */
    if (has(t, 'luxury quiz')) return startLuxuryQuiz();
    /* 60-sec downsizing quiz trigger FIRST among quiz triggers (see audit above):
       before the investment trigger, the relocation trigger AND the buyer quiz's
       word-start 'quiz' match, which would otherwise hijack the 'downsizing quiz'
       chip value. The 'downsize quiz' alias rides the same trigger. */
    if (has(t, 'downsizing quiz', 'downsize quiz')) return startDownsizingQuiz();
    /* 60-sec investment quiz trigger FIRST among quiz triggers (see audit above):
       before the relocation trigger AND the buyer quiz's word-start 'quiz' match,
       which would otherwise hijack the 'investment quiz' chip value. */
    if (has(t, 'investment quiz')) return startInvestQuiz();
    /* 60-sec relocation quiz trigger FIRST (see audit above): before the
       prep-quiz trigger AND the buyer quiz's word-start 'quiz' match AND the
       'relocat' relocation service branch, all of which would otherwise
       hijack the 'relocation quiz' chip value. */
    if (has(t, 'relocation quiz', 'relocate quiz', 'relocation-quiz')) return startRelocQuiz();
    /* 60-sec consult-prep quiz trigger FIRST (see audit above): before the
       seller-quiz trigger AND before the buyer quiz's word-start 'quiz' match,
       which would otherwise hijack the 'prep quiz' chip value. */
    if (has(t, 'prep quiz', 'consult prep quiz', 'consultation prep quiz', 'consult-prep quiz')) return startPrepQuiz();
    /* Seller-quiz trigger: 'seller'/'sell' prefixes would otherwise hijack
       the chip value into the selling Q&A branch (the 2026-10-20 'buy' bug class) */
    if (t === 'seller quiz' || has(t, 'seller quiz')) return startSellerQuiz();
    if (S.mode === 'review' && S.step === 1) return reviewStep(text);

    if (has(t, 'book', 'tour', 'appoint', 'schedul', 'showing', 'visit a', 'see a home', 'slot')) return startBooking();
    if (has(t, 'after hour', 'after-hour', 'closed', 'late night', 'midnight', '11:42')) return startAfterHours();
    if (has(t, 'pre-approv', 'preapprov', 'mortgage', 'loan', 'lender', 'financ', 'down payment', 'interest rate')) return say('Smart move &mdash; <b>pre-approval comes before touring</b> in this market. &#128176;<br><br>It takes about a day with one of our trusted local lenders, costs nothing, and tells sellers you&rsquo;re serious (which wins bidding situations). Most of our buyers put down <b>5&ndash;20%</b>.<br><br>Want an intro to a lender, or shall we book your first tour?', [{ label: '&#128197; Book a home tour' }, { label: '&#8962; Our services' }]);
    if (has(t, 'review', 'rate', 'stars', 'feedback')) return startReview();
    if (has(t, 'worth', 'valu', 'apprais', 'what is my home', 'what\'s my home', 'whats my home', 'estimate my home', 'how much is my house')) return say(valuationHtml(), [{ label: '&#128200; Start my valuation', value: 'after-hours demo' }, { label: '&#128197; Book a home tour' }]);
    if (has(t, 'commission', 'how much do you charge', 'your fee', 'your fees', 'what do you charge', 'cost to sell', 'listing fee', 'percent', '%')) return say(commissionHtml(), [{ label: '&#128197; Book a home tour' }, { label: '&#128200; Free home valuation' }]);
    if (has(t, 'first-time', 'first time', 'first buyer', 'never bought')) return say('First home? Exciting &mdash; here&rsquo;s the playbook we walk every buyer through. &#127969;<br><br><b>1)</b> get <b>pre-approved</b> (we&rsquo;ll connect you with trusted local lenders &mdash; it takes a day), <b>2)</b> we tour homes <i>within</i> that budget, <b>3)</b> we write an offer that protects you (inspection + appraisal contingencies).<br><br>No dumb questions, ever. Want to book a tour and see what your budget buys?', [{ label: '&#128197; Book a home tour' }]);
    if (has(t, 'sell', 'listing my', 'list my home', 'list with')) return say('Selling? Here&rsquo;s how we do it: <b>staging advice + pro photography</b>, pricing from live market data (not guesswork), and negotiation that works every angle. &#128200;<br><br>First step is a free valuation &mdash; want me to start one, or take the 60-second seller quiz?', [{ label: '&#128200; Free home valuation' }, { label: '&#127968; 60-sec seller quiz', value: 'seller quiz' }, { label: '&#128197; Book a home tour' }]);
    if (has(t, 'buy', 'looking for a home', 'want a house', 'need a house', 'house hunt', 'property')) return say('Let&rsquo;s find it. &#128269; Tell me roughly what you&rsquo;re after &mdash; <b>beds, budget, neighborhoods</b> &mdash; and I&rsquo;ll pull matching listings plus off-market previews.<br><br>Or skip the chat and <b>tour this week</b> &mdash; same-day showings available.', [{ label: '&#128197; Book a home tour' }]);
    /* 60-sec buyer quiz: word-start keywords only ("find my home value" still hits the valuation branch above) */
    if (has(t, 'quiz', 'match me', 'find my home', 'match quiz')) return startQuiz();
    if (has(t, 'open house', 'open-house')) return say('We run open houses <b>every Saturday 11 AM &ndash; 2 PM</b> across our active listings &mdash; no appointment needed. &#128682;<br><br>Want the list of this Saturday&rsquo;s opens, or prefer a <b>private tour</b> on your own schedule?', [{ label: '&#128197; Book a home tour' }]);
    if (has(t, 'relocat', 'moving to', 'move to', 'new in town', 'out of state')) return say('Welcome to ' + escapeHtml(BIZ.city) + ' &mdash; you picked a great town. &#128666;<br><br>For relocators we do <b>video tours</b>, neighborhood guides (schools, commute, lifestyle), and a landing plan before you ever pack a box. Plenty of our buyers purchase sight-unseen with full confidence.<br><br>Want to start with a video tour?', [{ label: '&#128197; Book a home tour' }]);
    if (has(t, 'service', 'offer', 'do you do', 'what do you', 'help with')) return say(servicesHtml(), [{ label: '&#128197; Book a home tour' }]);
    if (has(t, 'listing', 'homes for sale', 'properties', 'inventory', 'what\'s available')) return say('Right now we&rsquo;re featuring <b>3 homes</b> &mdash; a $489K North End charmer, a $365K Garden City craftsman (open Saturday), and a $412K Meridian new build. &#127968;<br><br>Plus off-market previews I can only share in person. Want to <b>tour one this week</b>?', [{ label: '&#128197; Book a home tour' }]);
    if (has(t, 'price', 'cost', 'how much', 'expensive', 'cheap', '$$')) return say('Honest numbers: typical total commission <b>5&ndash;6%</b> (negotiable), and our <b>4.5% full-service listing plan</b> covers staging advice, photography and negotiation. Valuations and buyer consults are <b>free</b>. &#129309;', [{ label: '&#8962; Our services' }]);
    if (has(t, 'hour', 'open', 'close', 'when do you', 'what time')) return say(hoursHtml(), [{ label: '&#128197; Book a home tour' }]);
    if (has(t, 'where', 'address', 'location', 'direction', 'park', 'find you', 'office')) {
      return say('Find us at <b>' + escapeHtml(BIZ.address) + '</b> &mdash; free parking out front. &#128205;<br><br>' + callLinkHtml() + ' &mdash; we&rsquo;re happy to help anytime.',
        [{ label: '&#128197; Book a home tour' }]);
    }
    if (has(t, 'human', 'person', 'real person', 'call you', 'phone number', 'speak to', 'agent', 'realtor', 'broker')) return say('Of course &mdash; ' + callLinkHtml() + ' during open hours and a real human picks up. But honestly? I can handle <b>tours, valuations, and pricing</b> right here, even at 2 AM. &#128521;', defaultChips());
    if (has(t, 'thank', 'thanks', 'thx', 'great', 'awesome', 'perfect')) return say('Anytime! That&rsquo;s what I&rsquo;m here for. &#8962;', defaultChips());
    if (has(t, 'bye', 'goodbye', 'see you', 'later')) { S.mode = 'idle'; return say('Happy house hunting &mdash; see you soon at ' + escapeHtml(BIZ.name) + '! &#8962;'); }
    if (/\b(hi+|hello|hey+|hola|yo)\b/.test(t) || has(t, 'good morning', 'good evening')) return say('Hey hey! &#128075; What can I do for you &mdash; <b>listings</b>, <b>home values</b>, or shall I <b>book your home tour</b>?', defaultChips());
    if (has(t, 'no thanks', 'not now', 'nope', "i'm good", 'im good')) { S.mode = 'idle'; return say('No worries at all! I&rsquo;m here whenever you need me. &#8962;', defaultChips()); }

    /* graceful fallback — never dead-ends */
    S.lastTopic = text;
    return say('Great question &mdash; let me have the team confirm that for you. &#128172;<br><br>Meanwhile, can I help with a <b>home tour</b>, our <b>services</b>, or a <b>free home valuation</b>?',
      [{ label: '&#128197; Book a home tour' }, { label: '&#8962; Our services' }, { label: '&#128336; Hours & location' }]);
  }

  function userSays(text, silent) {
    if (!text || !text.trim()) return Promise.resolve();
    text = text.trim();
    setChips([]);
    if (!silent) addUser(text);
    return route(text);
  }

  /* ---------- open / close ---------- */
  function openPanel(silent) {
    opened = true;
    panel.classList.add('open');
    bubble.classList.add('hidden');
    unread.classList.add('hidden');
    if (!greeted && !silent) greet();
  }
  function closePanel() {
    opened = false;
    panel.classList.remove('open');
    bubble.classList.remove('hidden');
  }

  function init() {
    panel = $('maya-panel'); msgs = $('maya-msgs'); chipsBox = $('maya-chips');
    input = $('maya-input'); bubble = $('maya-bubble'); unread = $('maya-unread'); closeBtn = $('maya-close');
    personalize();
    deepPersonalize();

    /* bubble click greets normally; hero CTA passes silent=true to skip straight to booking */
    bubble.addEventListener('click', function () { openPanel(); });
    closeBtn.addEventListener('click', closePanel);
    $('maya-send').addEventListener('click', function () { userSays(input.value); input.value = ''; input.focus(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { userSays(input.value); input.value = ''; }
    });

    /* site CTAs jump into flows */
    document.querySelectorAll('[data-action="book"]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        openPanel(true); /* silent: goes straight to booking, no greeting */
        setTimeout(function () { if (S.mode === 'idle') startBooking(); }, FAST ? 50 : 600);
      });
    });
    document.querySelectorAll('[data-action="value"]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        openPanel(true);
        setTimeout(function () { if (S.mode === 'idle') userSays("what's my home worth", true); }, FAST ? 50 : 600);
      });
    });

    /* captured-leads inbox toggle (prospect-visible "Saved to your dashboard") */
    var idom = inboxDom();
    if (idom) {
      renderInbox();
      idom.toggle.addEventListener('click', function () {
        var isHidden = idom.panel.hasAttribute('hidden');
        if (isHidden) { idom.panel.removeAttribute('hidden'); renderInbox(); }
        else { idom.panel.setAttribute('hidden', ''); }
        idom.toggle.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
      });
    }

    /* proactive nudge — once, ~8s in */
    setTimeout(function () {
      if (!opened && !autoOpened) {
        autoOpened = true;
        unread.classList.remove('hidden');
        bubble.classList.add('hidden');
        panel.classList.add('open');
        opened = true;
        if (!greeted) greet();
      }
    }, FAST ? 600 : 8000);

    /* test hooks */
    window.__maya = {
      BIZ: BIZ, S: S,
      send: function (t) { openPanel(); return userSays(t); },
      open: openPanel, close: closePanel,
      pickStars: pickStars,
      saveLead: saveLead,
      renderInbox: renderInbox,
      getLeads: function () { return leads; },
      clearLeads: function () { leads = []; try { localStorage.removeItem(LEAD_KEY); } catch (e) {} renderInbox(); }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
