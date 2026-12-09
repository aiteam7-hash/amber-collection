import './style.css';
import { products, SIZES, COLOURS, inr } from './products.js';
import { runLoader } from './loader.js';

// Business WhatsApp number with country code, digits only (e.g. 91 + 10 digits).
// Empty: WhatsApp opens and the customer picks the chat.
const WHATSAPP_NUMBER = '';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const main = $('#main');
const bySlug = new Map(products.map((p) => [p.slug, p]));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const img = (base, alt, sizes, eager = false) =>
  `<img src="${base}-480.webp" srcset="${base}-480.webp 480w, ${base}-960.webp 960w" sizes="${sizes}" width="960" height="1280" alt="${esc(alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" />`;

const waLink = (text) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

/* ---------- Bag (localStorage) ---------- */
const BAG_KEY = 'amber-bag-v1';
let bag = loadBag();

function loadBag() {
  try {
    const data = JSON.parse(localStorage.getItem(BAG_KEY)) || [];
    // Drop anything that no longer matches the catalogue.
    return data.filter((l) => products.some((p) => p.id === l.id && p.sizes.includes(l.size)) && l.qty > 0)
      .map((l) => ({ id: l.id, size: l.size, qty: Math.min(10, Math.max(1, Math.floor(l.qty))) }));
  } catch {
    return [];
  }
}
function saveBag() {
  try { localStorage.setItem(BAG_KEY, JSON.stringify(bag)); } catch { /* private mode: bag lives for this visit */ }
  renderBag();
}
const lineProduct = (l) => products.find((p) => p.id === l.id);
const bagTotal = () => bag.reduce((t, l) => t + lineProduct(l).price * l.qty, 0);
const bagCount = () => bag.reduce((t, l) => t + l.qty, 0);

function addToBag(id, size, qty = 1) {
  const line = bag.find((l) => l.id === id && l.size === size);
  if (line) line.qty = Math.min(10, line.qty + qty);
  else bag.push({ id, size, qty });
  saveBag();
}

function renderBag() {
  const n = bagCount();
  $('[data-bag-count]').textContent = n;
  $('[data-bag-count]').classList.toggle('has', n > 0);
  $('[data-open-bag]').setAttribute('aria-label', `Open bag, ${n} item${n === 1 ? '' : 's'}`);
  const lines = $('[data-bag-lines]');
  const foot = $('[data-bag-foot]');
  if (!bag.length) {
    lines.innerHTML = `<div class="bag-empty"><p>Your bag is empty.</p><a class="btn btn-line" href="#/shop" data-close-bag>Browse kurti sets</a></div>`;
    foot.innerHTML = '';
    return;
  }
  lines.innerHTML = bag.map((l, i) => {
    const p = lineProduct(l);
    return `<div class="line">
      <a href="#/p/${p.slug}" class="line-img" data-close-bag>${img(p.images[0], p.name, '88px')}</a>
      <div class="line-info">
        <a href="#/p/${p.slug}" class="line-name" data-close-bag>${esc(p.name)}</a>
        <span class="line-meta">Size ${l.size} · ${inr(p.price)}</span>
        <div class="qty" role="group" aria-label="Quantity for ${esc(p.name)}, size ${l.size}">
          <button type="button" data-qty="${i}" data-d="-1" aria-label="One less">−</button>
          <span aria-live="polite">${l.qty}</span>
          <button type="button" data-qty="${i}" data-d="1" aria-label="One more" ${l.qty >= 10 ? 'disabled' : ''}>+</button>
        </div>
      </div>
      <div class="line-end">
        <strong>${inr(p.price * l.qty)}</strong>
        <button type="button" class="link-btn" data-remove="${i}">Remove</button>
      </div>
    </div>`;
  }).join('');
  foot.innerHTML = `<div class="sum"><span>Subtotal</span><strong>${inr(bagTotal())}</strong></div>
    <p class="sum-note">Shipping is confirmed with you on WhatsApp.</p>
    <button type="button" class="btn btn-solid btn-wide" data-checkout-open>Checkout</button>`;
}

/* ---------- Drawer ---------- */
const drawer = $('[data-drawer]');
const scrim = $('[data-scrim]');
let lastFocus = null;
function openBag() {
  lastFocus = document.activeElement;
  scrim.hidden = false;
  drawer.removeAttribute('inert');
  drawer.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => { scrim.classList.add('on'); drawer.classList.add('on'); });
  document.body.classList.add('locked');
  $('[data-close-bag]', drawer).focus({ preventScroll: true });
}
function closeBag() {
  if (!drawer.classList.contains('on')) return;
  drawer.classList.remove('on');
  scrim.classList.remove('on');
  drawer.setAttribute('aria-hidden', 'true');
  drawer.setAttribute('inert', '');
  document.body.classList.remove('locked');
  setTimeout(() => { if (!drawer.classList.contains('on')) scrim.hidden = true; }, 320);
  lastFocus?.focus?.({ preventScroll: true });
}

/* ---------- Checkout ---------- */
const dialog = $('[data-checkout]');
const form = $('[data-co-form]');
const MESSAGES = {
  name: 'Enter your name.',
  phone: 'Enter a 10-digit mobile number.',
  address: 'Enter your full address.',
  city: 'Enter your city.',
  pin: 'Enter a 6-digit PIN code.',
};
function openCheckout() {
  if (!bag.length) return;
  closeBag();
  $('[data-co-total]').innerHTML = `<span>${bagCount()} item${bagCount() === 1 ? '' : 's'}</span><strong>${inr(bagTotal())}</strong>`;
  dialog.showModal();
}
function fieldError(input) {
  const label = input.closest('label');
  let msg = label.querySelector('.err');
  input.value = input.value.trimStart();
  const bad = !input.checkValidity() || (input.required && !input.value.trim());
  input.setAttribute('aria-invalid', bad);
  if (bad && !msg) {
    msg = document.createElement('span');
    msg.className = 'err';
    msg.id = 'err-' + input.name;
    label.append(msg);
    input.setAttribute('aria-describedby', msg.id);
  }
  if (msg) msg.textContent = bad ? MESSAGES[input.name] : '';
  return !bad;
}
form.addEventListener('input', (e) => {
  if (e.target.name === 'phone' || e.target.name === 'pin') e.target.value = e.target.value.replace(/\D/g, '');
  if (e.target.getAttribute('aria-invalid') === 'true') fieldError(e.target);
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const fields = $$('input, textarea', form);
  const ok = fields.map(fieldError).every(Boolean);
  if (!ok) { fields.find((f) => f.getAttribute('aria-invalid') === 'true').focus(); return; }
  const d = Object.fromEntries(new FormData(form));
  const lines = bag.map((l, i) => {
    const p = lineProduct(l);
    return `${i + 1}. ${p.name} (#${p.id}), size ${l.size} x ${l.qty} = ${inr(p.price * l.qty)}`;
  });
  const text = [
    'New order, Amber Collection',
    '',
    ...lines,
    '',
    `Total: ${inr(bagTotal())}`,
    '',
    `Name: ${d.name.trim()}`,
    `Mobile: ${d.phone}`,
    `Address: ${d.address.trim()}, ${d.city.trim()} ${d.pin}`,
  ].join('\n');
  const win = window.open(waLink(text), '_blank', 'noopener');
  if (!win) location.href = waLink(text);
  dialog.close();
  bag = [];
  saveBag();
  form.reset();
  toast('Order sent to WhatsApp. We will reply to confirm.');
});
$('[data-co-close]').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg) {
  const t = $('[data-toast]');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
}

/* ---------- Views ---------- */
function card(p, i) {
  return `<a class="card" href="#/p/${p.slug}" style="--i:${i}">
    <div class="card-media">
      ${img(p.images[0], p.name, '(max-width: 640px) 50vw, (max-width: 1100px) 33vw, 25vw')}
      ${img(p.images[2], '', '(max-width: 640px) 50vw, (max-width: 1100px) 33vw, 25vw').replace('<img', '<img class="alt" aria-hidden="true"')}
    </div>
    <div class="card-body">
      <h3>${esc(p.name)}</h3>
      <div class="card-row"><span class="price">${inr(p.price)}</span><span class="sizes">${p.sizes.join(' · ')}</span></div>
    </div>
  </a>`;
}

const shopState = { size: 'all', sort: 'featured', colour: 'all', price: 'all' };
const PRICE_BANDS = { under: (p) => p < 2000, over: (p) => p >= 2000 };
function listProducts() {
  let list = products.filter((p) =>
    (shopState.size === 'all' || p.sizes.includes(shopState.size)) &&
    (shopState.colour === 'all' || p.colour === shopState.colour) &&
    (shopState.price === 'all' || PRICE_BANDS[shopState.price](p.price)));
  if (shopState.sort === 'low') list = [...list].sort((a, b) => a.price - b.price || a.id - b.id);
  if (shopState.sort === 'high') list = [...list].sort((a, b) => b.price - a.price || a.id - b.id);
  return list;
}
function renderGrid() {
  const list = listProducts();
  $('[data-grid]').innerHTML = list.length
    ? list.map(card).join('')
    : `<p class="none">No set matches these filters right now. <button type="button" class="link-btn" data-reset>Clear filters</button></p>`;
  $('[data-count]').textContent = `${list.length} kurti set${list.length === 1 ? '' : 's'}`;
  $$('[data-size]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.size === shopState.size));
  $('[data-sort]').value = shopState.sort;
  $('[data-colour]').value = shopState.colour;
  $('[data-price]').value = shopState.price;
}

const ICONS = {
  loom: '<path d="M4 4v16M20 4v16M4 8h16M4 12h16M4 16h16M8 4v16M12 4v16M16 4v16" />',
  ruler: '<path d="M3 15 15 3l6 6L9 21Z M7 11l2 2M10 8l2 2M13 5l2 2" />',
  chat: '<path d="M4 5h16v11H9l-5 4Z M8 10h8M8 13h5" />',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6Z M9 12l2 2 4-4" />',
  camera: '<path d="M4 8h4l2-3h4l2 3h4v11H4Z" /><circle cx="12" cy="13.5" r="3.5" />',
};
const icon = (k) => `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round">${ICONS[k]}</svg>`;
const byId = (id) => products.find((p) => p.id === id);

const SLIDES = [
  { kicker: 'Exclusive · Sambalpuri ikat', title: 'Ikat kurti sets, woven thread by thread', text: 'Fourteen handloom designs in sizes S to XXL.', cta: 'Shop now', href: '#/shop', pics: [[1, 0], [1, 1]] },
  { kicker: 'Panels and checks', title: 'Bold woven panels, front and centre', text: 'Black and white checks, saffron panels and diamond motifs.', cta: 'Shop panel sets', href: '#/shop', pics: [[2, 0], [3, 0]] },
  { kicker: 'Blues and navies', title: 'Indigo ikat for every day', text: 'Diamond panels, chevrons and checks with navy backs.', cta: 'Shop the blues', href: '#/shop?colour=blue', pics: [[4, 0], [14, 0]] },
];

function homeView() {
  const low = Math.min(...products.map((p) => p.price));
  const slides = SLIDES.map((s, i) => {
    const H = i === 0 ? 'h1' : 'h2';
    const [a, b] = s.pics.map(([id]) => byId(id));
    return `<div class="slide${i === 0 ? ' on' : ''}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${SLIDES.length}" ${i ? 'aria-hidden="true" inert' : ''}>
      <div class="wrap slide-in">
        <div class="slide-copy">
          <p class="kicker">${s.kicker}</p>
          <${H} class="slide-h">${s.title}</${H}>
          <p class="slide-p">${s.text} From ${inr(low)}.</p>
          <a class="btn btn-solid" href="${s.href}">${s.cta}</a>
        </div>
        <div class="slide-pics" aria-hidden="true">
          <a href="#/p/${a.slug}" class="pic-a" tabindex="-1">${img(a.images[s.pics[0][1]], '', '(max-width: 900px) 60vw, 30vw', true)}</a>
          <a href="#/p/${b.slug}" class="pic-b" tabindex="-1">${img(b.images[s.pics[1][1]], '', '(max-width: 900px) 40vw, 20vw', true)}</a>
        </div>
      </div>
    </div>`;
  }).join('');

  const promos = [
    { t: 'New arrivals', s: `${products.length} designs`, href: '#/shop', p: byId(5) },
    { t: 'Under ₹2,000', s: 'Everyday ikat', href: '#/shop?price=under', p: byId(11) },
    { t: 'Premium ikat', s: '₹2,000 and above', href: '#/shop?price=over', p: byId(2) },
  ];

  return `
  <section class="banner" aria-roledescription="carousel" aria-label="Featured kurti sets" data-banner>
    <canvas class="weave" aria-hidden="true"></canvas>
    <div class="slides">${slides}<canvas class="photo-fx" aria-hidden="true"></canvas></div>
    <div class="wrap slide-ctrl">
      <button type="button" class="round-btn" data-slide="-1" aria-label="Previous slide"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>
      <div class="dots">${SLIDES.map((_, i) => `<button type="button" data-dot="${i}" aria-label="Show slide ${i + 1}" aria-current="${i === 0}"></button>`).join('')}</div>
      <button type="button" class="round-btn" data-slide="1" aria-label="Next slide"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>
      <button type="button" class="round-btn" data-pause aria-label="Pause slides"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path data-pause-icon d="M8 5v14M16 5v14" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
    </div>
  </section>

  <section class="promos" aria-label="Shop collections">
    <div class="wrap promo-grid" data-reveal>
      ${promos.map((x) => `<a class="promo" href="${x.href}">
        ${img(x.p.images[0], '', '(max-width: 640px) 100vw, 33vw')}
        <span class="promo-txt"><strong>${x.t}</strong><span>${x.s}</span><em>Shop now</em></span>
      </a>`).join('')}
    </div>
  </section>

  <section class="colours" id="colours" aria-labelledby="colours-h">
    <div class="wrap">
      <h2 class="sec-h" id="colours-h" data-reveal>Shop by colour</h2>
      <div class="colour-grid" data-reveal>
        ${COLOURS.map((c) => {
          const p = byId(c.ids[0]);
          return `<a class="colour" href="#/shop?colour=${c.key}">
            <span class="colour-img">${img(p.images[0], '', '(max-width: 640px) 50vw, 25vw')}</span>
            <strong>${c.label}</strong><span class="muted">${c.ids.length} sets</span>
          </a>`;
        }).join('')}
      </div>
    </div>
  </section>

  <section class="shop" id="shop" aria-labelledby="shop-h">
    <div class="wrap">
      <h2 class="sec-h" id="shop-h" data-reveal>Our kurti sets</h2>
      <div class="shop-head">
        <p class="muted" data-count></p>
        <div class="tools">
          <div class="chips" role="group" aria-label="Filter by size">
            <button type="button" data-size="all">All sizes</button>
            ${SIZES.map((s) => `<button type="button" data-size="${s}">${s}</button>`).join('')}
          </div>
          <label class="sort"><span class="sr">Colour</span>
            <select data-colour>
              <option value="all">All colours</option>
              ${COLOURS.map((c) => `<option value="${c.key}">${c.label}</option>`).join('')}
            </select>
          </label>
          <label class="sort"><span class="sr">Price</span>
            <select data-price>
              <option value="all">All prices</option>
              <option value="under">Under ₹2,000</option>
              <option value="over">₹2,000 and above</option>
            </select>
          </label>
          <label class="sort"><span class="sr">Sort</span>
            <select data-sort>
              <option value="featured">Featured</option>
              <option value="low">Price, low to high</option>
              <option value="high">Price, high to low</option>
            </select>
          </label>
        </div>
      </div>
      <div class="grid" data-grid></div>
    </div>
  </section>

  <section class="wides" aria-label="Order help">
    <div class="wrap wide-grid" data-reveal>
      <a class="wide" href="#" data-wa-msg="Hello Amber Collection, I need help choosing a size.">
        ${img(byId(12).images[1], '', '(max-width: 900px) 100vw, 50vw')}
        <span class="wide-txt"><strong>Size help on WhatsApp</strong><span>Send your bust and length, we suggest a size</span></span>
      </a>
      <a class="wide" href="#/order">
        ${img(byId(7).images[1], '', '(max-width: 900px) 100vw, 50vw')}
        <span class="wide-txt"><strong>Pay after we confirm</strong><span>See how ordering works</span></span>
      </a>
    </div>
  </section>

  <section class="about" id="about" aria-labelledby="about-h">
    <div class="wrap about-in">
      <div class="about-pics" data-reveal>
        ${img(products[1].images[1], 'Close view of a black and white ikat check panel', '(max-width: 900px) 90vw, 30vw')}
        ${img(products[3].images[0], 'Blue ikat kurti with a diamond panel', '(max-width: 900px) 45vw, 20vw')}
      </div>
      <div class="about-copy" data-reveal>
        <h2 id="about-h">Welcome to Amber Collection: Sambalpuri ikat, ready to wear</h2>
        <p>We bring Odisha's Sambalpuri ikat to kurti sets you can wear every day. Each set is picked for its weave and colour, and sold in sizes S to XXL.</p>
        <p>Ikat is tie-dyed before it is woven. Each bundle of thread is bound and dyed so the pattern sits in the yarn, then the weaver lines it up on the loom. That is why the edges of a diamond or a check look soft and feathered, and why no two pieces match exactly.</p>
        <a class="text-link" href="#/shop">Browse the collection</a>
      </div>
    </div>
  </section>

  <section class="silk" aria-labelledby="silk-h">
    <canvas class="silk-fx" aria-hidden="true"></canvas>
    <div class="wrap silk-in" data-reveal>
      <p class="kicker">Sambalpuri bandha</p>
      <h2 id="silk-h">Woven in Odisha, <em>made to be worn.</em></h2>
      <a class="btn btn-amber" href="#/shop">Shop the collection</a>
    </div>
    <div class="marquee" aria-hidden="true">
      <div class="marquee-track">${Array(2).fill(['Handloom ikat', 'Sizes S to XXL', '14 designs', 'Order on WhatsApp', 'Pay after we confirm'].map((w) => `<span>${w}</span>`).join('')).join('')}</div>
    </div>
  </section>

  <section class="order" id="order" aria-labelledby="order-h">
    <div class="wrap">
      <h2 class="sec-h" id="order-h" data-reveal>How ordering works</h2>
      <ol class="steps" data-reveal>
        <li><span>01</span><h3>Pick a set and size</h3><p>Each set lists only the sizes in stock. Unsure? Ask us for measurements on WhatsApp.</p></li>
        <li><span>02</span><h3>Send your bag</h3><p>Checkout sends your order and address to our WhatsApp in one message.</p></li>
        <li><span>03</span><h3>We confirm and ship</h3><p>We reply with shipping and payment details. Nothing is charged before you agree.</p></li>
      </ol>
    </div>
  </section>

  <section class="perks" aria-label="Why shop with us">
    <div class="wrap perk-grid" data-reveal>
      <div class="perk">${icon('loom')}<strong>Handloom ikat</strong><span>Sambalpuri weaves</span></div>
      <div class="perk">${icon('ruler')}<strong>Sizes S to XXL</strong><span>Stock shown per set</span></div>
      <div class="perk">${icon('chat')}<strong>Order on WhatsApp</strong><span>One message checkout</span></div>
      <div class="perk">${icon('shield')}<strong>Pay after confirming</strong><span>No charge up front</span></div>
    </div>
  </section>

  <section class="contact" id="contact" aria-labelledby="contact-h">
    <div class="wrap">
      <h2 class="sec-h" id="contact-h" data-reveal>Get in touch</h2>
      <div class="contact-in" data-reveal>
        <div class="contact-card">
          <h3>Message us on WhatsApp</h3>
          <p>Ask about stock, sizes, colours or shipping, and we reply on WhatsApp.</p>
          <a class="btn btn-amber" href="#" data-wa-help>Chat on WhatsApp</a>
        </div>
        <div class="contact-list">
          <a href="#" data-wa-msg="Hello Amber Collection, could you send more photos of a kurti set?">${icon('camera')}<span><strong>Ask for more photos</strong>Close views of any set</span></a>
          <a href="#" data-wa-msg="Hello Amber Collection, I need help choosing a size.">${icon('ruler')}<span><strong>Get size help</strong>Tell us your bust and length</span></a>
          <a href="#/order">${icon('shield')}<span><strong>How ordering works</strong>Confirm first, then pay</span></a>
        </div>
      </div>
    </div>
  </section>`;
}

function productView(p) {
  const related = products.filter((x) => x.id !== p.id).sort((a, b) => Math.abs(a.price - p.price) - Math.abs(b.price - p.price) || a.id - b.id).slice(0, 4);
  return `
  <section class="pdp" aria-labelledby="pdp-h">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><span aria-hidden="true">/</span><a href="#/shop">Kurti sets</a><span aria-hidden="true">/</span><span aria-current="page">${esc(p.name)}</span></nav>
      <div class="pdp-in">
        <div class="gallery">
          <div class="g-main" data-zoom>${img(p.images[0], p.name, '(max-width: 900px) 92vw, 50vw', true)}</div>
          <div class="g-thumbs" role="group" aria-label="Photos">
            ${p.images.map((b, i) => `<button type="button" data-thumb="${i}" aria-label="Photo ${i + 1} of 3" aria-pressed="${i === 0}">${img(b, '', '96px')}</button>`).join('')}
          </div>
        </div>
        <div class="buy">
          <p class="eyebrow">Sambalpuri ikat · Set no. ${p.id}</p>
          <h1 id="pdp-h">${esc(p.name)}</h1>
          <p class="pdp-price">${inr(p.price)}<small>Inclusive of taxes</small></p>
          <p class="pdp-desc">${esc(p.desc)}</p>
          <fieldset class="size-pick">
            <legend>Size <span class="muted" data-size-label>Choose one</span></legend>
            <div class="size-row">
              ${SIZES.map((s) => {
                const has = p.sizes.includes(s);
                return `<label class="size ${has ? '' : 'out'}"><input type="radio" name="size" value="${s}" ${has ? '' : 'disabled'} /><span>${s}</span>${has ? '' : '<span class="sr">, sold out</span>'}</label>`;
              }).join('')}
            </div>
            <p class="err" data-size-err></p>
          </fieldset>
          <div class="buy-row">
            <div class="qty qty-lg" role="group" aria-label="Quantity">
              <button type="button" data-pq="-1" aria-label="One less">−</button>
              <span data-pq-val aria-live="polite">1</span>
              <button type="button" data-pq="1" aria-label="One more">+</button>
            </div>
            <button type="button" class="btn btn-solid btn-grow" data-add>Add to bag</button>
          </div>
          <a class="btn btn-line btn-wide" data-wa-one href="#" target="_blank" rel="noopener">Order this on WhatsApp</a>
          <ul class="facts">
            <li><strong>In stock</strong>${p.sizes.join(', ')}</li>
            <li><strong>Pattern</strong>Sambalpuri ikat</li>
            <li><strong>Ordering</strong>Confirmed on WhatsApp before payment</li>
          </ul>
        </div>
      </div>
    </div>
  </section>
  <section class="related" aria-labelledby="rel-h">
    <div class="wrap">
      <h2 id="rel-h">Close in price</h2>
      <div class="grid">${related.map(card).join('')}</div>
    </div>
  </section>`;
}

function bindProduct(p) {
  let qty = 1;
  let size = null;
  const mainBox = $('.g-main');
  $$('[data-thumb]').forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.thumb;
    $$('[data-thumb]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    const next = document.createElement('div');
    next.innerHTML = img(p.images[i], p.name, '(max-width: 900px) 92vw, 50vw', true);
    const im = next.firstElementChild;
    im.classList.add('swap');
    const done = () => { mainBox.replaceChildren(im); requestAnimationFrame(() => im.classList.remove('swap')); };
    im.decode ? im.decode().then(done, done) : done();
  }));
  // Pointer zoom on the main photo.
  mainBox.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = mainBox.getBoundingClientRect();
    mainBox.style.setProperty('--zx', ((e.clientX - r.left) / r.width) * 100 + '%');
    mainBox.style.setProperty('--zy', ((e.clientY - r.top) / r.height) * 100 + '%');
    mainBox.classList.add('zoom');
  });
  mainBox.addEventListener('pointerleave', () => mainBox.classList.remove('zoom'));

  const waOne = $('[data-wa-one]');
  const updateWa = () => {
    waOne.href = waLink(`Hello Amber Collection, I would like to order:\n${p.name} (#${p.id})${size ? `, size ${size}` : ''} x ${qty} = ${inr(p.price * qty)}`);
  };
  updateWa();
  $$('input[name=size]').forEach((r) => r.addEventListener('change', () => {
    size = r.value;
    $('[data-size-label]').textContent = size;
    $('[data-size-err]').textContent = '';
    updateWa();
  }));
  $$('[data-pq]').forEach((b) => b.addEventListener('click', () => {
    qty = Math.min(10, Math.max(1, qty + +b.dataset.pq));
    $('[data-pq-val]').textContent = qty;
    updateWa();
  }));
  $('[data-add]').addEventListener('click', () => {
    if (!size) {
      $('[data-size-err]').textContent = 'Choose a size first.';
      $('.size:not(.out) input').focus();
      return;
    }
    addToBag(p.id, size, qty);
    toast(`Added ${p.name}, size ${size}`);
    openBag();
  });
  waOne.addEventListener('click', (e) => {
    if (!size) { e.preventDefault(); $('[data-size-err]').textContent = 'Choose a size first.'; $('.size:not(.out) input').focus(); }
  });
}

function bindSlider() {
  const banner = $('[data-banner]');
  const slides = $$('.slide', banner);
  const dots = $$('[data-dot]', banner);
  const pauseBtn = $('[data-pause]', banner);
  let i = 0, paused = matchMedia('(prefers-reduced-motion: reduce)').matches, held = false;
  const go = (n) => {
    slides[i].classList.remove('on'); slides[i].setAttribute('aria-hidden', 'true'); slides[i].inert = true;
    dots[i].setAttribute('aria-current', 'false');
    i = (n + slides.length) % slides.length;
    slides[i].classList.add('on'); slides[i].removeAttribute('aria-hidden'); slides[i].inert = false;
    dots[i].setAttribute('aria-current', 'true');
    photoFx?.show(i);
  };
  clearInterval(slideTimer);
  slideTimer = setInterval(() => {
    if (!banner.isConnected) { clearInterval(slideTimer); return; }
    if (!paused && !held && !document.hidden && !document.body.classList.contains('loading')) go(i + 1);
  }, 5500);
  const setPaused = (v) => {
    paused = v;
    pauseBtn.setAttribute('aria-label', v ? 'Play slides' : 'Pause slides');
    $('[data-pause-icon]', pauseBtn).setAttribute('d', v ? 'M8 5l11 7-11 7Z' : 'M8 5v14M16 5v14');
  };
  setPaused(paused);
  banner.addEventListener('click', (e) => {
    const s = e.target.closest('[data-slide]');
    const d = e.target.closest('[data-dot]');
    if (s) go(i + +s.dataset.slide);
    if (d) go(+d.dataset.dot);
    if (e.target.closest('[data-pause]')) setPaused(!paused);
  });
  banner.addEventListener('pointerenter', () => (held = true));
  banner.addEventListener('pointerleave', () => (held = false));
  banner.addEventListener('focusin', () => (held = true));
  banner.addEventListener('focusout', () => (held = false));
  // Swipe on touch screens.
  let x0 = null;
  banner.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
  banner.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
    x0 = null;
  });
}

function bindHome() {
  renderGrid();
  bindSlider();
  $('.tools').addEventListener('click', (e) => {
    const b = e.target.closest('[data-size]');
    if (!b) return;
    shopState.size = b.dataset.size;
    renderGrid();
  });
  $('[data-grid]').addEventListener('click', (e) => {
    if (!e.target.closest('[data-reset]')) return;
    Object.assign(shopState, { size: 'all', colour: 'all', price: 'all' });
    renderGrid();
  });
  $('[data-sort]').addEventListener('change', (e) => { shopState.sort = e.target.value; renderGrid(); });
  $('[data-colour]').addEventListener('change', (e) => { shopState.colour = e.target.value; renderGrid(); });
  $('[data-price]').addEventListener('change', (e) => { shopState.price = e.target.value; renderGrid(); });

  mountEffects();
  revealOnScroll();
}

let photoFx = null;
let fxDisposers = [];
function keep(canvas, dispose) {
  if (canvas.isConnected) fxDisposers.push(dispose);
  else dispose();
}
function mountEffects() {
  const weave = $('.weave');
  const silk = $('.silk-fx');
  const photo = $('.photo-fx');
  if (!navigator.gpu) { [weave, silk, photo].forEach((c) => c.remove()); return; }
  import('./gpu-fx.js').then((fx) => {
    fx.mountWeave(weave).then((d) => keep(weave, d), () => weave.remove());
    fx.mountSilk(silk).then((d) => keep(silk, d), () => silk.remove());
    const banner = $('[data-banner]');
    const urls = SLIDES.map((s) => byId(s.pics[0][0]).images[s.pics[0][1]] + '-960.webp');
    fx.mountPhotos(photo, urls, banner).then((ctl) => {
      if (!photo.isConnected) { ctl.dispose(); return; }
      photoFx = ctl;
      fxDisposers.push(() => { ctl.dispose(); photoFx = null; });
      placePhoto(banner, photo);
      const ro = new ResizeObserver(() => placePhoto(banner, photo));
      ro.observe(banner);
      fxDisposers.push(() => ro.disconnect());
      const on = $$('.slide', banner).findIndex((s) => s.classList.contains('on'));
      ctl.show(on);
      banner.classList.add('fx-photos');
    }, () => photo.remove());
  }, () => [weave, silk, photo].forEach((c) => c.remove()));
}
// The one photo canvas sits exactly over the active slide's main photo frame.
function placePhoto(banner, canvas) {
  const frame = $('.slide.on .pic-a', banner);
  const host = canvas.offsetParent.getBoundingClientRect();
  const r = frame.getBoundingClientRect();
  Object.assign(canvas.style, {
    left: r.left - host.left + 'px', top: r.top - host.top + 'px',
    width: r.width + 'px', height: r.height + 'px',
  });
}

/* ---------- Reveal on scroll ---------- */
const revealIO = 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches
  ? new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add('in'); revealIO.unobserve(en.target); }
  }, { rootMargin: '0px 0px -10% 0px' })
  : null;
function revealOnScroll() {
  const els = $$('[data-reveal]');
  if (!revealIO) { els.forEach((el) => el.classList.add('in')); return; }
  document.documentElement.classList.add('reveal-on');
  els.forEach((el) => revealIO.observe(el));
}
function disposeEffects() {
  fxDisposers.forEach((d) => d());
  fxDisposers = [];
}

/* ---------- Router ---------- */
let currentView = '';
let slideTimer;
const SECTIONS = ['shop', 'colours', 'about', 'order', 'contact'];
function route() {
  const hash = location.hash || '#/';
  const [path, query = ''] = hash.split('?');
  const m = path.match(/^#\/p\/([\w-]+)$/);
  const section = SECTIONS.find((s) => path === '#/' + s);
  const view = m ? 'p:' + m[1] : 'home';
  closeMenu();
  if (section === 'shop' && query) {
    // Links like #/shop?colour=red set the filters; a bare #/shop keeps them.
    const q = new URLSearchParams(query);
    Object.assign(shopState, { size: 'all', colour: 'all', price: 'all' });
    if (COLOURS.some((c) => c.key === q.get('colour'))) shopState.colour = q.get('colour');
    if (Object.hasOwn(PRICE_BANDS, q.get('price') ?? '')) shopState.price = q.get('price');
  }
  const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  if (view === currentView) {
    if (section === 'shop') renderGrid();
    if (section) $('#' + section)?.scrollIntoView({ behavior: smooth });
    else if (path === '#/') scrollTo({ top: 0, behavior: smooth });
    return;
  }
  const swap = () => {
    currentView = view;
    disposeEffects();
    if (m) {
      const p = bySlug.get(m[1]);
      if (!p) { location.replace('#/shop'); return; }
      main.innerHTML = productView(p);
      document.title = `${p.name} | Amber Collection`;
      bindProduct(p);
      scrollTo({ top: 0 });
    } else {
      main.innerHTML = homeView();
      document.title = 'Amber Collection | Sambalpuri Ikat Kurti Sets';
      bindHome();
      if (section) $('#' + section).scrollIntoView();
      else scrollTo({ top: 0 });
    }
  };
  if (document.startViewTransition && currentView && smooth === 'smooth') {
    // A skipped transition (tab hidden, quick double click) still runs swap; just silence the rejection.
    const vt = document.startViewTransition(swap);
    vt.ready.catch(() => {});
    vt.finished.catch(() => {});
  } else swap();
}

/* ---------- Mobile menu ---------- */
const menuBtn = $('[data-menu]');
const menu = $('#menu');
function closeMenu() {
  if (menu.hidden) return;
  menu.hidden = true;
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.setAttribute('aria-label', 'Open menu');
  document.body.classList.remove('locked');
}
menuBtn.addEventListener('click', () => {
  if (!menu.hidden) { closeMenu(); return; }
  menu.hidden = false;
  menuBtn.setAttribute('aria-expanded', 'true');
  menuBtn.setAttribute('aria-label', 'Close menu');
  document.body.classList.add('locked');
  $('a', menu).focus();
});

/* ---------- Global events ---------- */
document.addEventListener('click', (e) => {
  const t = e.target;
  const a = t.closest('a[href^="#/"]');
  // Same hash fires no hashchange: scroll anyway.
  if (a && a.getAttribute('href') === location.hash) setTimeout(route);
  if (t.closest('[data-open-bag]')) openBag();
  else if (t.closest('[data-close-bag]')) closeBag();
  else if (t.closest('[data-checkout-open]')) openCheckout();
  else if (t.closest('[data-qty]')) {
    const b = t.closest('[data-qty]');
    const l = bag[+b.dataset.qty];
    l.qty = Math.min(10, l.qty + +b.dataset.d);
    if (l.qty < 1) bag.splice(+b.dataset.qty, 1);
    saveBag();
  } else if (t.closest('[data-remove]')) {
    bag.splice(+t.closest('[data-remove]').dataset.remove, 1);
    saveBag();
  } else if (t.closest('[data-wa-help], [data-wa-msg]')) {
    e.preventDefault();
    const msg = t.closest('[data-wa-msg]')?.dataset.waMsg || 'Hello Amber Collection, I have a question.';
    window.open(waLink(msg), '_blank', 'noopener');
  }
});
scrim.addEventListener('click', closeBag);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeBag(); closeMenu(); } });
// Keep the bag in step across tabs.
addEventListener('storage', (e) => { if (e.key === BAG_KEY) { bag = loadBag(); renderBag(); } });
addEventListener('hashchange', route);

// Header badge tucks in once the page scrolls.
const nav = $('.nav');
let navTick = false;
addEventListener('scroll', () => {
  if (navTick) return;
  navTick = true;
  requestAnimationFrame(() => { nav.classList.toggle('scrolled', scrollY > 40); navTick = false; });
}, { passive: true });

$('[data-year]').textContent = new Date().getFullYear();
renderBag();
route();
// After the loading screen, replay the banner entrance so the shop arrives animated.
runLoader().then(() => {
  const s = $('.slide.on');
  if (!s) return;
  s.classList.remove('on');
  void s.offsetWidth;
  s.classList.add('on');
});
