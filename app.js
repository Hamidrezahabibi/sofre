/* سفره‌خانه — رابط کاربری و ذخیره‌سازی روی همین دستگاه (IndexedDB) */
(function () {
  'use strict';
  const C = window.Core;
  const VERSION = '1.1.0';
  const STORES = ['products', 'orders', 'customers', 'payments', 'expenses', 'log'];
  const FUND = C.FUND;

  // ---------- ابزار ----------
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const now = () => Date.now();
  const M = (n) => C.money(n);
  const fa = C.fa;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const norm = (s) => C.toEnDigits(String(s || '')).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim().toLowerCase();
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('sofre.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('sofre.' + k, JSON.stringify(v)); } catch (e) { /* حافظه در دسترس نیست */ } },
  };
  function setPath(obj, path, val) {
    const ks = path.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = val;
  }
  function ago(ts) {
    const m = Math.max(0, Math.round((now() - ts) / 60000));
    if (m < 1) return 'همین الان';
    if (m < 60) return fa(m) + ' دقیقه پیش';
    const h = Math.floor(m / 60);
    return fa(h) + ' ساعت' + (m % 60 ? ' و ' + fa(m % 60) + ' دقیقه' : '') + ' پیش';
  }
  const fileStamp = (k) => C.jalaliStr(k).replace(/\//g, '-');

  // ---------- آیکون‌ها ----------
  const svg = (p, fill) => '<svg viewBox="0 0 24 24" fill="' + (fill ? 'currentColor' : 'none') + '" stroke="' + (fill ? 'none' : 'currentColor') +
    '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const IC = {
    order: svg('<path d="M4 9h13v4a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8 3v3M12 3v3"/>'),
    credit: svg('<path d="M6 3h11a2 2 0 0 1 2 2v16H8a2 2 0 0 1-2-2z"/><path d="M6 17a2 2 0 0 1 2-2h11"/><path d="M10 7h5M10 10h5"/>'),
    expense: svg('<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>'),
    report: svg('<path d="M3 20h18"/><path d="M6 16v-5M11 16V5M16 16v-8"/>'),
    more: svg('<circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/>', true),
    next: svg('<path d="M15 6l-6 6 6 6"/>'), // در راست‌به‌چپ یعنی «بعدی»
    prev: svg('<path d="M9 6l6 6-6 6"/>'), // در راست‌به‌چپ یعنی «قبلی»
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    share: svg('<path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/><path d="M12 3v12M7 8l5-5 5 5"/>'),
    download: svg('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 21h16"/>'),
    upload: svg('<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 21h16"/>'),
    box: svg('<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>'),
    users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>'),
    save: svg('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3"/><path d="M8 21v-7h8v7"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.5"/><path d="M12 17h.01"/>'),
    logout: svg('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 8l-4 4 4 4M6 12h10"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    up: svg('<path d="M6 15l6-6 6 6"/>'),
    down: svg('<path d="M6 9l6 6 6-6"/>'),
  };

  // ---------- وضعیت ----------
  const D = { products: [], orders: [], customers: [], payments: [], expenses: [], log: [] };
  let settings = null; // شرکا، اسم مجموعه، صندوق‌دار
  let state = { id: 'state', lastBackupAt: 0, lastReportDay: '' }; // مخصوص همین دستگاه
  const emptyCart = () => ({ lines: [], note: '', discount: 0, editId: null });
  const UI = {
    tab: LS.get('tab', 'order'),
    user: LS.get('user', null),
    cart: LS.get('cart', null) || emptyCart(),
    reportMode: 'day', reportDay: null, reportMonth: null, expMonth: null,
    more: null, creditQ: '', logQ: '', modal: null, form: null,
    cat: LS.get('cat', 'all'), updateReady: false,
    su: null,
  };

  const today = () => C.businessDay(now(), settings && settings.cutoff);
  const partnerById = (id) => settings && settings.partners.find((p) => p.id === id);
  const me = () => partnerById(UI.user);
  const nameOf = (id) => (id === FUND ? 'صندوق مجموعه' : (partnerById(id) || {}).name || '');
  const who = (rec, key) => nameOf(rec[key || 'by']) || rec[(key || 'by') + 'Name'] || '؟';
  const customerById = (id) => D.customers.find((c) => c.id === id);
  const catOf = (p) => p.category || 'other';
  const catRank = (p) => (C.CAT_ORDER[catOf(p)] ?? 9);
  const products = () => D.products.slice().sort((a, b) => catRank(a) - catRank(b) || (a.sort || 0) - (b.sort || 0));
  // سهم شرکا همیشه مساوی است
  const equalPartners = () => settings.partners.map((p) => Object.assign({}, p, { share: 1 }));
  const saveCart = () => LS.set('cart', UI.cart);
  const cartSubtotal = () => C.sumBy(UI.cart.lines, (l) => l.price * l.qty);
  const cartTotal = () => Math.max(0, cartSubtotal() - (UI.cart.discount || 0));
  const cartCount = () => C.sumBy(UI.cart.lines, (l) => l.qty);
  const nextNo = (day) => 1 + D.orders.reduce((m, o) => (o.businessDay === day ? Math.max(m, o.no || 0) : m), 0);

  // ---------- IndexedDB ----------
  let idb;
  function idbOpen() {
    return new Promise((res, rej) => {
      const rq = indexedDB.open('sofrekhaneh', 1);
      rq.onupgradeneeded = () => {
        const d = rq.result;
        for (const s of STORES.concat('meta')) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
  }
  const getAll = (s) => new Promise((res, rej) => {
    const rq = idb.transaction(s).objectStore(s).getAll();
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  const putMany = (s, arr) => new Promise((res, rej) => {
    const t = idb.transaction(s, 'readwrite');
    const os = t.objectStore(s);
    for (const r of arr) os.put(r);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('ذخیره نشد'));
  });
  async function loadAll() {
    idb = await idbOpen();
    for (const s of STORES) D[s] = await getAll(s);
    const meta = await getAll('meta');
    settings = meta.find((m) => m.id === 'settings') || null;
    state = meta.find((m) => m.id === 'state') || state;
  }
  async function save(store, rec) {
    rec.updatedAt = now();
    await putMany(store, [rec]);
    const arr = D[store];
    const i = arr.findIndex((x) => x.id === rec.id);
    if (i < 0) arr.push(rec); else arr[i] = rec;
  }
  async function saveSettings(s) {
    s.id = 'settings';
    s.updatedAt = now();
    await putMany('meta', [s]);
    settings = s;
  }
  async function saveState() {
    try { await putMany('meta', [state]); } catch (e) { /* مهم نیست */ }
  }
  async function addLog(action, text, ref) {
    const u = me();
    const r = { id: uid(), at: now(), by: u ? u.id : '', byName: u ? u.name : '', action, text, ref: ref || '' };
    r.updatedAt = r.at;
    D.log.push(r);
    try { await putMany('log', [r]); } catch (e) { /* ثبت تاریخچه نباید کار اصلی را خراب کند */ }
  }

  // منوی پیش‌فرض (طعم‌های قلیان و ...) را اگر نیست اضافه می‌کند و به محصولات قدیمی دسته می‌دهد.
  // زمان ویرایش (updatedAt) عمداً قدیمی می‌ماند تا قیمتی که در گوشی دیگری ثبت شده، موقع ادغام پاک نشود.
  async function ensureCatalog() {
    if (!settings) return;
    const fix = [];
    for (const p of D.products) if (!p.category) { p.category = C.guessCategory(p.name); fix.push(p); }
    const ids = new Set(D.products.map((p) => p.id));
    const names = new Set(D.products.map((p) => norm(p.name)));
    for (const d of C.DEFAULT_PRODUCTS) {
      if (ids.has(d.id) || names.has(norm(d.name))) continue;
      const p = { id: d.id, name: d.name, category: d.category, price: 0, active: true, sort: d.sort, createdAt: now(), updatedAt: 1 };
      D.products.push(p);
      fix.push(p);
    }
    if (fix.length) await putMany('products', fix);
  }

  // ---------- پیام کوتاه، پنجره، تأیید ----------
  let toastTimer;
  function toast(msg, kind) {
    const t = $('#toast');
    t.innerHTML = '<div class="toast' + (kind === 'err' ? ' err' : '') + '" role="status">' + esc(msg) + '</div>';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.innerHTML = ''; }, kind === 'err' ? 4000 : 2600);
  }
  let modalPushed = false, ignorePop = false;
  function showModal(type, args) {
    UI.modal = Object.assign({ type }, args || {});
    renderModal(true);
  }
  function renderModal(fresh) {
    const m = UI.modal;
    if (!m) return;
    const html = MODALS[m.type](m);
    const sheet = $('#modal .sheet');
    if (sheet) {
      const st = fresh ? 0 : sheet.scrollTop;
      sheet.innerHTML = html;
      sheet.scrollTop = st;
    } else {
      $('#modal').innerHTML = '<div class="backdrop" data-act="backdrop"><div class="sheet" role="dialog" aria-modal="true">' + html + '</div></div>';
      if (!modalPushed) { try { history.pushState({ modal: 1 }, ''); modalPushed = true; } catch (e) { /* */ } }
    }
    const af = $('#modal [autofocus]');
    if (af && fresh) setTimeout(() => af.focus(), 60);
  }
  function closeModal() {
    $('#modal').innerHTML = '';
    UI.modal = null;
    UI.form = null;
    if (modalPushed) { modalPushed = false; ignorePop = true; history.back(); }
  }
  window.addEventListener('popstate', () => {
    if (ignorePop) { ignorePop = false; return; }
    if (modalPushed) { modalPushed = false; $('#modal').innerHTML = ''; UI.modal = null; UI.form = null; }
  });
  function ask(msg, okLabel, danger) {
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'backdrop';
      box.style.cssText = 'z-index:70;align-items:center';
      box.innerHTML = '<div class="sheet" style="border-radius:20px;max-width:420px;margin:16px"><p style="font-weight:600;margin:8px 0 16px">' + esc(msg) +
        '</p><div class="btns"><button class="btn ' + (danger ? 'danger' : 'primary') + '" data-ok>' + esc(okLabel || 'تأیید') +
        '</button><button class="btn ghost" data-no>انصراف</button></div></div>';
      const done = (v) => { box.remove(); resolve(v); };
      box.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.target.closest('[data-ok]')) done(true);
        else if (e.target.closest('[data-no]') || e.target === box) done(false);
      });
      document.body.appendChild(box);
    });
  }
  const sheetHead = (title, extra) => '<div class="grab"></div><h3><span class="grow">' + title + '</span>' + (extra || '') +
    '<button class="iconbtn" data-act="closeModal" aria-label="بستن">' + IC.close + '</button></h3>';

  // ---------- اشتراک‌گذاری و فایل ----------
  async function shareText(title, text) {
    if (navigator.share) {
      try { await navigator.share({ title, text }); return true; }
      catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    showModal('text', { title, text });
    return true;
  }
  function download(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  async function shareFiles(files, title, forceDownload) {
    const fs = files.map((f) => new File([f.text], f.name, { type: f.type }));
    if (!forceDownload && navigator.canShare && navigator.canShare({ files: fs })) {
      try { await navigator.share({ files: fs, title }); return true; }
      catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    fs.forEach(download);
    toast(fs.length > 1 ? 'فایل‌ها دانلود شد' : 'فایل دانلود شد');
    return true;
  }

  // =====================================================================
  //  صفحه‌ها
  // =====================================================================
  function render() {
    const app = $('#app');
    const y = window.scrollY;
    if (!settings) { app.innerHTML = setupHTML(); return; }
    if (!me()) { app.innerHTML = loginHTML(); return; }
    const showCart = UI.tab === 'order' && UI.cart.lines.length > 0;
    app.innerHTML = '<div class="shell">' + headerHTML() + '<main class="view' + (showCart ? ' has-cart' : '') + '">' + viewHTML() + '</main></div>' +
      (showCart ? cartbarHTML() : '') + navHTML();
    window.scrollTo(0, y);
  }
  function go(tab) {
    UI.tab = tab;
    LS.set('tab', tab);
    if (tab !== 'more') UI.more = null;
    render();
    window.scrollTo(0, 0);
  }
  function headerHTML() {
    return '<header class="top"><div class="brand"><b>' + esc(settings.shopName) + '</b><small>روز کاری: ' + C.fmtDay(today()) +
      '</small></div><button class="user-chip" data-act="switchUser" aria-label="تعویض کاربر">' + IC.user.replace('<svg', '<svg width="18" height="18"') + esc(me().name) + '</button></header>';
  }
  function navHTML() {
    const openN = D.orders.filter((o) => !o.deleted && o.status === 'open').length;
    const tabs = [['order', 'سفارش', IC.order, openN], ['credit', 'نسیه', IC.credit], ['expense', 'خرج', IC.expense], ['report', 'گزارش', IC.report], ['more', 'بیشتر', IC.more]];
    return '<nav class="nav"><div class="nav-in">' + tabs.map((t) => '<button class="' + (UI.tab === t[0] ? 'on' : '') + '" data-act="tab" data-tab="' + t[0] + '"><span class="ico">' + t[2] +
      (t[3] ? '<span class="dot">' + fa(t[3]) + '</span>' : '') + '</span>' + t[1] + '</button>').join('') + '</div></nav>';
  }
  function viewHTML() {
    switch (UI.tab) {
      case 'credit': return creditView();
      case 'expense': return expenseView();
      case 'report': return reportView();
      case 'more': return moreView();
      default: return orderView();
    }
  }
  const badgeOf = (o) => {
    if (o.deleted) return '<span class="badge del">حذف‌شده</span>';
    if (o.status === 'open') return '<span class="badge open">باز</span>';
    if (o.status === 'credit') return '<span class="badge credit">نسیه</span>';
    if (o.method === 'card') return '<span class="badge card">کارت</span>';
    return '<span class="badge cash">نقد</span>';
  };
  function orderTitle(o) {
    if (o.status === 'credit' && o.customerId) {
      const c = customerById(o.customerId);
      return (c ? c.name : o.customerName) + (o.note ? ' · ' + o.note : '');
    }
    return o.note || '';
  }
  function orderLi(o, showDay) {
    return '<button class="li' + (o.deleted ? ' deleted' : '') + '" data-act="orderInfo" data-id="' + o.id + '"><div class="grow">' +
      '<div class="row" style="gap:8px"><span class="no">#' + fa(o.no) + '</span><span class="t">' + esc(orderTitle(o)) + '</span></div>' +
      '<div class="s">' + esc(C.itemsSummary(o)) + '</div>' +
      '<div class="s">' + (showDay ? C.fmtDay(o.businessDay, false) + ' · ' : '') + C.fmtTime(o.createdAt) + ' · ثبت: ' + esc(who(o)) + (o.editedAt ? ' · ویرایش‌شده' : '') + '</div>' +
      '</div><div class="center"><div class="amt num">' + M(C.orderTotal(o)) + '</div>' + badgeOf(o) + '</div></button>';
  }
  function bannersHTML() {
    const t = today();
    const y = C.addDays(t, -1);
    let h = '';
    if (UI.updateReady) h += '<div class="banner info"><div class="grow">نسخه‌ی جدید برنامه رسید.</div><button class="btn sm primary" data-act="reloadApp">به‌روزرسانی</button></div>';
    if (D.orders.some((o) => o.businessDay === y && !o.deleted) && (state.lastReportDay || '') < y) {
      h += '<div class="banner"><div class="grow">گزارش ' + C.fmtDay(y) + ' هنوز فرستاده نشده.</div><button class="btn sm primary" data-act="shareDaily" data-day="' + y + '">ارسال</button></div>';
    }
    const first = D.orders.reduce((m, o) => Math.min(m, o.createdAt), Infinity);
    if (first < now() - 86400000 && now() - (state.lastBackupAt || 0) > 2 * 86400000) {
      h += '<div class="banner info"><div class="grow">' + (state.lastBackupAt ? 'چند روزه' : 'هنوز') + ' فایل پشتیبان نفرستادید. اگه گوشی خراب بشه، اطلاعات از دست می‌ره.</div>' +
        '<button class="btn sm primary" data-act="shareBackup">ارسال</button></div>';
    }
    return h;
  }

  // ---------- راه‌اندازی اولیه ----------
  function initSetupState() {
    UI.su = {
      shop: '',
      partners: [0, 1, 2].map(() => ({ name: '', pin: '' })),
      holder: 0,
    };
  }
  function setupHTML() {
    if (!UI.su) initSetupState();
    const s = UI.su;
    const pRows = s.partners.map((p, i) =>
      '<div class="prow"><div><label class="f">شریک ' + fa(i + 1) + '</label><input class="input" data-su="partners.' + i + '.name" value="' + esc(p.name) + '" placeholder="اسم"></div>' +
      '<div><label class="f">رمز ۴ رقمی</label><input class="input center" data-su="partners.' + i + '.pin" value="' + esc(p.pin) + '" inputmode="numeric" maxlength="4" placeholder="••••"></div></div>').join('');
    const menu = C.CATEGORIES.map((c) => {
      const ps = C.DEFAULT_PRODUCTS.filter((p) => p.category === c.id);
      return ps.length ? '<div class="menu-cat cat-' + c.id + '"><div class="pcat-title">' + c.label + '</div><div class="chips">' +
        ps.map((p) => '<span class="chip static">' + esc(p.name) + '</span>').join('') + '</div></div>' : '';
    }).join('');
    return '<div class="gate"><img class="logo" src="icons/icon.svg" alt=""><h1>راه‌اندازی دفتر سفره‌خانه</h1>' +
      '<p class="sub">فقط یک بار انجام می‌شه. بعداً همه‌چیز از «بیشتر» قابل تغییره.</p>' +
      '<div class="card"><label class="f">اسم مجموعه</label><input class="input" data-su="shop" value="' + esc(s.shop) + '" placeholder="مثلاً سفره‌خانه سنتی ..."></div>' +
      '<h2>شرکا</h2><div class="card">' + pRows + '<div class="hint">رمز فقط برای اینه که معلوم باشه هر چیزی رو کی ثبت کرده. سود بین سه نفر مساوی تقسیم می‌شه.</div></div>' +
      '<h2>پول صندوق (دخل و کارتخوان) دست کیه؟</h2><div class="card"><div class="chips" id="su-holder">' + holderChips() + '</div>' +
      '<div class="hint">آخر ماه، حساب «کی به کی بده» بر اساس این آدم حساب می‌شه.</div></div>' +
      '<h2>منوی آماده</h2><div class="card">' + menu +
      '<div class="hint">این‌ها خودکار ساخته می‌شن. قیمت هر کدوم رو کسی که توی مغازه‌ست ثبت می‌کنه؛ اولین بار که روی یه محصول بزنه، قیمتش رو می‌پرسه. از «بیشتر › محصولات» هم می‌شه طعم یا محصول جدید اضافه یا غیرفعال کرد.</div></div>' +
      '<button class="btn primary big block" style="margin-top:18px" data-act="setupGo">شروع</button>' +
      '<div class="center" style="margin-top:14px"><button class="btn ghost" data-act="importFile">' + IC.upload + ' یا بازیابی از فایل پشتیبان</button></div>' +
      '<p class="hint center">شرکایی که می‌خوان روی گوشی خودشون ببینن، به‌جای راه‌اندازی، «بازیابی از فایل پشتیبان» رو بزنن.</p></div>';
  }
  function holderChips() {
    return UI.su.partners.map((p, i) => '<button class="chip' + (UI.su.holder === i ? ' on' : '') + '" data-act="suHolder" data-i="' + i + '">' +
      esc(p.name || 'شریک ' + fa(i + 1)) + '</button>').join('');
  }

  // ---------- ورود ----------
  function loginHTML() {
    return '<div class="gate"><img class="logo" src="icons/icon.svg" alt=""><h1>' + esc(settings.shopName) + '</h1><p class="sub">کی هستید؟</p><div class="who">' +
      settings.partners.map((p) => '<button class="btn" data-act="pickUser" data-id="' + p.id + '"><span class="av">' + IC.user + '</span>' + esc(p.name) + '</button>').join('') + '</div></div>';
  }

  // ---------- سفارش ----------
  function orderView() {
    const t = today();
    const todays = D.orders.filter((o) => o.businessDay === t).sort((a, b) => b.createdAt - a.createdAt);
    const live = todays.filter((o) => !o.deleted && o.status !== 'open');
    const open = D.orders.filter((o) => !o.deleted && o.status === 'open').sort((a, b) => a.createdAt - b.createdAt);
    const ps = products().filter((p) => p.active !== false);
    let h = bannersHTML();
    if (UI.cart.editId) {
      const eo = D.orders.find((o) => o.id === UI.cart.editId);
      h += '<div class="banner info"><div class="grow">در حال ویرایش سفارش #' + fa(eo ? eo.no : '') + '</div><button class="btn sm ghost" data-act="clearCart">لغو ویرایش</button></div>';
    }
    if (open.length) {
      h += '<h2>سفارش‌های باز <span class="count">' + fa(open.length) + ' میز · برای حساب کردن بزنید</span></h2><div class="openstrip">' +
        open.map((o) => '<button class="ocard" data-act="openOrder" data-id="' + o.id + '"><b>' + esc(o.note || '#' + fa(o.no)) + '</b><small>' + esc(C.itemsSummary(o)) +
          '</small><div class="num" style="font-weight:800">' + M(C.orderTotal(o)) + '</div><small>' + ago(o.createdAt) + '</small></button>').join('') + '</div>';
    }
    const cats = C.CATEGORIES.filter((c) => ps.some((p) => catOf(p) === c.id));
    const cur = UI.cat !== 'all' && cats.some((c) => c.id === UI.cat) ? UI.cat : 'all';
    const unpriced = ps.filter((p) => !p.price);
    h += '<h2>' + (UI.cart.editId ? 'افزودن به سفارش' : 'سفارش جدید') + ' <span class="count">روی محصول بزنید</span></h2>';
    if (unpriced.length) {
      h += '<div class="banner gold"><div class="grow">قیمت ' + fa(unpriced.length) + ' محصول هنوز ثبت نشده.</div><button class="btn sm primary" data-act="openPrices">ثبت قیمت‌ها</button></div>';
    }
    if (cats.length > 1) {
      h += '<div class="catbar"><button class="cchip' + (cur === 'all' ? ' on' : '') + '" data-act="setCat" data-c="all">همه</button>' +
        cats.map((c) => '<button class="cchip cat-' + c.id + (cur === c.id ? ' on' : '') + '" data-act="setCat" data-c="' + c.id + '">' + c.label +
          ' <small>' + fa(ps.filter((p) => catOf(p) === c.id).length) + '</small></button>').join('') + '</div>';
    }
    if (!ps.length) h += '<div class="card empty">هنوز محصولی تعریف نشده. از «بیشتر › محصولات» اضافه کنید.</div>';
    else if (cur === 'all') {
      h += cats.map((c) => (cats.length > 1 ? '<div class="pcat-title cat-' + c.id + '">' + c.label + '</div>' : '') +
        '<div class="pgrid">' + ps.filter((p) => catOf(p) === c.id).map(pbtn).join('') + '</div>').join('');
    } else h += '<div class="pgrid">' + ps.filter((p) => catOf(p) === cur).map(pbtn).join('') + '</div>';
    h += '<h2>سفارش‌های امروز <span class="count">' + fa(live.length) + ' سفارش · ' + M(C.sumBy(live, C.orderTotal)) + ' تومان</span></h2>';
    h += todays.length ? '<div class="list">' + todays.map((o) => orderLi(o)).join('') + '</div>' : '<div class="card empty">امروز هنوز سفارشی ثبت نشده.</div>';
    return h;
  }
  function pbtn(p) {
    const q = C.sumBy(UI.cart.lines.filter((l) => l.pid === p.id), (l) => l.qty);
    return '<button class="pbtn cat-' + catOf(p) + (q ? ' in' : '') + (p.price ? '' : ' noprice') + '" data-act="addItem" data-id="' + p.id + '">' +
      (q ? '<span class="q num">' + fa(q) + '</span>' : '') + '<b>' + esc(p.name) + '</b><span class="price num">' + (p.price ? M(p.price) : 'قیمت؟') + '</span></button>';
  }
  function addToCart(p) {
    const line = UI.cart.lines.find((l) => l.pid === p.id);
    if (line) line.qty++;
    else UI.cart.lines.push({ pid: p.id, name: p.name, price: p.price, qty: 1, cat: catOf(p) });
    saveCart();
    if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* */ }
    render();
  }
  function catSummaryHTML(r) {
    const cats = Object.values(r.byCat).sort((a, b) => (C.CAT_ORDER[a.id] ?? 9) - (C.CAT_ORDER[b.id] ?? 9));
    if (!cats.length) return '';
    return '<h2>به تفکیک دسته</h2><div class="catsum">' + cats.map((c) => '<div class="stat catstat cat-' + c.id + '"><div class="k">' + c.label +
      '</div><div class="v num">' + fa(c.qty) + ' <span class="u">عدد</span></div><div class="u num">' + M(c.amount) + '</div></div>').join('') + '</div>';
  }
  function cartbarHTML() {
    const eo = UI.cart.editId && D.orders.find((o) => o.id === UI.cart.editId);
    return '<div class="cartbar"><div class="in"><div class="grow"><b class="num">' + M(cartTotal()) + ' تومان</b><small>' + fa(cartCount()) + ' قلم' +
      (eo ? ' · ویرایش #' + fa(eo.no) : '') + '</small></div><button class="btn" data-act="checkout">ادامه و پرداخت</button></div></div>';
  }
  function totalsHTML() {
    const sub = cartSubtotal();
    const d = Math.min(UI.cart.discount || 0, sub);
    return (d ? '<div class="row between"><span class="muted">جمع</span><span class="num">' + M(sub) + '</span></div><div class="row between"><span class="muted">تخفیف</span><span class="num">' + M(d) + '−</span></div>' : '') +
      '<div class="row between final"><span>قابل پرداخت</span><span class="num">' + M(sub - d) + ' <small class="muted" style="font-size:13px">تومان</small></span></div>';
  }

  // ---------- نسیه ----------
  function creditView() {
    const bal = Object.values(C.customerBalances(D));
    const owing = bal.filter((b) => b.balance > 0);
    return '<div class="stats"><div class="stat hero"><div class="k">کل طلب از مشتری‌ها</div><div class="v num">' + M(C.sumBy(owing, (b) => b.balance)) +
      ' <span class="u">تومان</span></div><div class="u">' + fa(owing.length) + ' نفر بدهکار</div></div></div>' +
      '<div style="margin:12px 0"><input id="cr-q" class="input" placeholder="جستجوی اسم یا شماره" value="' + esc(UI.creditQ) + '"></div><div id="cr-list">' + creditListHTML() + '</div>' +
      '<p class="hint">نسیه موقع ثبت سفارش ثبت می‌شه. وقتی مشتری پول آورد، روی اسمش بزنید و «ثبت دریافت» رو بزنید.</p>';
  }
  function creditListHTML() {
    const q = norm(UI.creditQ);
    const all = Object.values(C.customerBalances(D)).filter((b) => !q || norm(b.customer.name).includes(q) || norm(b.customer.phone).includes(q));
    const owing = all.filter((b) => b.balance > 0).sort((a, b) => b.balance - a.balance);
    const rest = all.filter((b) => b.balance <= 0).sort((a, b) => b.last - a.last);
    const li = (b) => '<button class="li" data-act="custInfo" data-id="' + b.customer.id + '"><div class="grow"><div class="t">' + esc(b.customer.name) + '</div><div class="s">' +
      (b.customer.phone ? '<span class="ltr">' + esc(fa(b.customer.phone)) + '</span> · ' : '') + 'آخرین: ' + C.fmtDayShort(C.dayKey(new Date(b.last))) + '</div></div>' +
      (b.balance > 0 ? '<div class="amt num" style="color:var(--credit)">' + M(b.balance) + '</div>' : b.balance < 0 ? '<span class="badge card">بستانکار ' + M(-b.balance) + '</span>' : '<span class="badge cash">تسویه</span>') + '</button>';
    let h = owing.length ? '<div class="list">' + owing.map(li).join('') + '</div>' : '<div class="card empty">' + (q ? 'کسی با این مشخصات بدهکار نیست.' : 'هیچ نسیه‌ی باز ندارید.') + '</div>';
    if (rest.length) h += '<details class="more"' + (q ? ' open' : '') + '><summary>مشتری‌های تسویه‌شده (' + fa(rest.length) + ')</summary><div class="list">' + rest.map(li).join('') + '</div></details>';
    return h;
  }
  function custPickListHTML(qs) {
    const bal = C.customerBalances(D);
    const q = norm(qs);
    const arr = D.customers.filter((c) => !q || norm(c.name).includes(q) || norm(c.phone).includes(q))
      .sort((a, b) => (bal[b.id] ? bal[b.id].last : 0) - (bal[a.id] ? bal[a.id].last : 0)).slice(0, 40);
    if (!arr.length) return '<div class="empty">' + (q ? 'مشتری با این اسم نیست؛ پایین ثبتش کنید.' : 'هنوز مشتری نسیه‌ای ثبت نشده؛ پایین ثبتش کنید.') + '</div>';
    return arr.map((c) => '<button class="li" data-act="pickCustomer" data-id="' + c.id + '"><div class="grow"><div class="t">' + esc(c.name) + '</div><div class="s ltr">' + esc(fa(c.phone || '')) +
      '</div></div>' + (bal[c.id] && bal[c.id].balance > 0 ? '<div class="amt num" style="color:var(--credit)">بدهی ' + M(bal[c.id].balance) + '</div>' : '') + '</button>').join('');
  }

  // ---------- خرج ----------
  function expenseView() {
    const cur = C.monthKey(today());
    const mk = UI.expMonth || cur;
    const r = C.periodReport(D, (d) => !!d && C.monthKey(d) === mk);
    const list = D.expenses.filter((e) => e.businessDay && C.monthKey(e.businessDay) === mk)
      .sort((a, b) => (a.businessDay < b.businessDay ? 1 : a.businessDay > b.businessDay ? -1 : b.createdAt - a.createdAt));
    const personal = settings.partners.filter((p) => r.expense.personal[p.id]).map((p) => esc(p.name) + ': ' + M(r.expense.personal[p.id])).join(' · ');
    let h = '<div class="btns"><button class="btn primary big" data-act="newExpense">+ ثبت خرج</button><button class="btn ghost big" data-act="newWithdraw">+ برداشت شریک</button></div>';
    h += '<div class="daynav" style="margin-top:16px"><button class="iconbtn" data-act="eMonth" data-d="-1" aria-label="ماه قبل">' + IC.prev + '</button><div class="lbl">' + C.fmtMonth(mk) +
      '</div><button class="iconbtn" data-act="eMonth" data-d="1" aria-label="ماه بعد"' + (mk >= cur ? ' disabled' : '') + '>' + IC.next + '</button></div>';
    h += '<div class="stats"><div class="stat hero"><div class="k">خرج کل ماه</div><div class="v num">' + M(r.expense.total) + ' <span class="u">تومان</span></div></div>' +
      '<div class="stat"><div class="k">از صندوق مجموعه</div><div class="v num">' + M(r.expense.fund) + '</div></div>' +
      '<div class="stat"><div class="k">از جیب شرکا</div><div class="v num">' + M(r.expense.total - r.expense.fund) + '</div>' + (personal ? '<div class="u">' + personal + '</div>' : '') + '</div>' +
      (r.withdraw.total ? '<div class="stat wide" style="grid-column:1/-1"><div class="k">برداشت شرکا از صندوق</div><div class="v num">' + M(r.withdraw.total) + '</div></div>' : '') + '</div>';
    h += '<h2>ریز خرج‌ها و برداشت‌ها <span class="count">' + fa(list.filter((e) => !e.deleted).length) + ' مورد</span></h2>';
    h += list.length ? '<div class="list">' + list.map(expLi).join('') + '</div>' : '<div class="card empty">این ماه خرجی ثبت نشده.</div>';
    return h;
  }
  function expLi(e) {
    const w = e.kind === 'withdrawal';
    const payer = w ? '' : e.paidBy === FUND ? 'از صندوق' : 'جیب ' + nameOf(e.paidBy);
    return '<button class="li' + (e.deleted ? ' deleted' : '') + '" data-act="expInfo" data-id="' + e.id + '"><div class="grow"><div class="t">' +
      esc(w ? 'برداشت ' + nameOf(e.partnerId) + (e.desc ? ' — ' + e.desc : '') : e.desc || e.category) + '</div><div class="s">' + C.fmtDay(e.businessDay, false) +
      (w ? '' : ' · ' + esc(e.category) + ' · ' + esc(payer)) + ' · ثبت: ' + esc(who(e)) + '</div></div><div class="center"><div class="amt num">' + M(e.amount) + '</div>' +
      (e.deleted ? '<span class="badge del">حذف‌شده</span>' : w ? '<span class="badge open">برداشت</span>' : '') + '</div></button>';
  }

  // ---------- گزارش ----------
  function reportView() {
    let h = '<div class="seg" style="margin-bottom:14px"><button class="' + (UI.reportMode === 'day' ? 'on' : '') + '" data-act="rMode" data-m="day">روزانه</button><button class="' +
      (UI.reportMode === 'month' ? 'on' : '') + '" data-act="rMode" data-m="month">ماهانه و حساب شرکا</button></div>';
    return h + (UI.reportMode === 'month' ? monthReportHTML() : dayReportHTML());
  }
  const stat = (k, v, cls, u) => '<div class="stat' + (cls ? ' ' + cls : '') + '"><div class="k">' + k + '</div><div class="v num">' + v + '</div>' + (u ? '<div class="u">' + u + '</div>' : '') + '</div>';
  function tableHTML(head, rows, foot) {
    return '<div class="tablewrap"><table class="tbl"><thead><tr>' + head.map((x, i) => '<th' + (i ? ' class="n"' : '') + '>' + x + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map((r) => '<tr' + (r.act ? ' data-act="' + r.act + '" data-day="' + r.day + '" style="cursor:pointer"' : '') + '>' + r.cells.map((x, i) => '<td' + (i ? ' class="n num"' : '') + '>' + x + '</td>').join('') + '</tr>').join('') +
      '</tbody>' + (foot ? '<tfoot><tr>' + foot.map((x, i) => '<td' + (i ? ' class="n num"' : '') + '>' + x + '</td>').join('') + '</tr></tfoot>' : '') + '</table></div>';
  }
  function itemsTable(r) {
    const items = Object.values(r.items).sort((a, b) => b.amount - a.amount);
    if (!items.length) return '';
    return '<h2>اقلام فروخته‌شده</h2>' + tableHTML(['محصول', 'تعداد', 'مبلغ'], items.map((i) => ({ cells: [esc(i.name), fa(i.qty), M(i.amount)] })));
  }
  function dayReportHTML() {
    const t = today();
    const day = UI.reportDay || t;
    const r = C.dailyReport(D, day);
    let h = '<div class="daynav"><button class="iconbtn" data-act="rDay" data-d="-1" aria-label="روز قبل">' + IC.prev + '</button><div class="lbl">' + C.fmtDay(day) +
      (day === t ? ' <span class="badge">امروز</span>' : '') + '</div><button class="iconbtn" data-act="rDay" data-d="1" aria-label="روز بعد"' + (day >= t ? ' disabled' : '') + '>' + IC.next + '</button></div>';
    if (day !== t) h += '<div class="center" style="margin:-4px 0 12px"><button class="btn sm ghost" data-act="rToday">برو به امروز</button></div>';
    h += '<div class="stats">' + stat('فروش کل', M(r.sales) + ' <span class="u">تومان</span>', 'hero', fa(r.count) + ' سفارش' + (r.discount ? ' · تخفیف ' + M(r.discount) : '')) +
      stat('نقد', M(r.cash), 'cash') + stat('کارت', M(r.card), 'card') + stat('نسیه', M(r.credit), 'credit') +
      stat('دریافت از نسیه‌های قبلی', M(r.collected.total)) +
      '<div class="stat" style="grid-column:1/-1"><div class="k">جمع پول دریافتی امروز</div><div class="v num">' + M(r.received) + ' <span class="u">تومان (نقد + کارت + نسیه‌ی وصول‌شده)</span></div></div>' +
      stat('خرج‌ها', M(r.expense.total), '', 'از صندوق: ' + M(r.expense.fund)) + stat('برداشت شرکا', M(r.withdraw.total)) +
      (r.openCount ? '<div class="stat warn" style="grid-column:1/-1"><div class="k">سفارش باز (هنوز حساب نشده)</div><div class="v num">' + fa(r.openCount) + ' سفارش · ' + M(r.openAmount) + '</div><div class="u">در فروش حساب نشده تا وقتی پرداخت بشه.</div></div>' : '') +
      '</div>';
    h += '<div class="btns" style="margin:14px 0 4px"><button class="btn primary" data-act="shareDaily" data-day="' + day + '">' + IC.share + ' ارسال گزارش</button>' +
      '<button class="btn ghost" data-act="csvDaily" data-day="' + day + '">' + IC.download + ' فایل اکسل</button></div>';
    h += '<p class="hint center">روز کاری از ۹ صبح تا ۲ بامداده؛ سفارش‌های بعد از نیمه‌شب تا ساعت ' + fa(settings.cutoff) + ' صبح جزو همین روز حساب می‌شن.</p>';
    h += catSummaryHTML(r);
    h += itemsTable(r);
    const users = Object.values(r.byUser).sort((a, b) => b.amount - a.amount);
    if (users.length) h += '<h2>به تفکیک ثبت‌کننده</h2>' + tableHTML(['نام', 'سفارش', 'مبلغ'], users.map((u) => ({ cells: [esc(nameOf(u.id) || u.name), fa(u.count), M(u.amount)] })));
    const ex = r.expense.list.concat(r.withdraw.list);
    if (ex.length) h += '<h2>خرج و برداشت امروز</h2><div class="list">' + ex.map(expLi).join('') + '</div>';
    if (r.collected.list.length) {
      h += '<h2>دریافت نسیه</h2><div class="list">' + r.collected.list.map((p) => {
        const c = customerById(p.customerId);
        return '<button class="li" data-act="custInfo" data-id="' + p.customerId + '"><div class="grow"><div class="t">' + esc(c ? c.name : p.customerName) + '</div><div class="s">' +
          C.fmtTime(p.createdAt) + ' · ' + (C.METHOD_LABEL[p.method] || 'نقد') + ' · ثبت: ' + esc(who(p)) + '</div></div><div class="amt num">' + M(p.amount) + '</div></button>';
      }).join('') + '</div>';
    }
    const all = D.orders.filter((o) => o.businessDay === day).sort((a, b) => b.createdAt - a.createdAt);
    if (all.length) h += '<details class="more"><summary>همه‌ی سفارش‌های این روز (' + fa(all.length) + ')</summary><div class="list">' + all.map((o) => orderLi(o)).join('') + '</div></details>';
    return h;
  }
  function monthReportHTML() {
    const cur = C.monthKey(today());
    const mk = UI.reportMonth || cur;
    const r = C.monthlyReport(D, mk, equalPartners());
    const st = r.settle;
    let h = '<div class="daynav"><button class="iconbtn" data-act="rMonth" data-d="-1" aria-label="ماه قبل">' + IC.prev + '</button><div class="lbl">' + C.fmtMonth(mk) +
      '</div><button class="iconbtn" data-act="rMonth" data-d="1" aria-label="ماه بعد"' + (mk >= cur ? ' disabled' : '') + '>' + IC.next + '</button></div>';
    h += '<div class="stats">' + stat('فروش کل ماه', M(r.sales) + ' <span class="u">تومان</span>', 'hero', fa(r.count) + ' سفارش · نقد ' + M(r.cash) + ' · کارت ' + M(r.card) + ' · نسیه ' + M(r.credit)) +
      stat('پول دریافتی', M(r.received), 'cash', 'شامل ' + M(r.collected.total) + ' وصول نسیه') + stat('خرج کل', M(r.expense.total), '', 'از صندوق ' + M(r.expense.fund)) +
      '<div class="stat" style="grid-column:1/-1"><div class="k">سود (پول دریافتی − خرج‌ها)</div><div class="v num" style="color:' + (st.profit < 0 ? 'var(--danger)' : 'var(--cash)') + '">' + M(st.profit) + ' <span class="u">تومان</span></div></div></div>';
    h += '<div class="btns" style="margin:14px 0 4px"><button class="btn primary" data-act="shareMonthly" data-m="' + mk + '">' + IC.share + ' ارسال گزارش ماه</button>' +
      '<button class="btn ghost" data-act="csvMonthly" data-m="' + mk + '">' + IC.download + ' فایل اکسل</button></div>';
    h += '<h2>حساب شرکا</h2>';
    h += st.rows.map((row) => '<div class="card"><div class="row between"><b>' + esc(row.name) + '</b></div>' +
      '<div class="row between small"><span class="muted">سهم از سود</span><span class="num">' + M(row.shareAmt) + '</span></div>' +
      (row.paid ? '<div class="row between small"><span class="muted">+ خرجی که از جیب داده</span><span class="num">' + M(row.paid) + '</span></div>' : '') +
      (row.took ? '<div class="row between small"><span class="muted">− برداشت از صندوق</span><span class="num">' + M(row.took) + '</span></div>' : '') +
      '<div class="row between" style="border-top:1px solid var(--border);margin-top:6px;padding-top:6px"><b>طلب از صندوق</b><b class="num">' + M(row.due) + '</b></div></div>').join('');
    h += '<div class="card" style="margin-top:10px"><div class="row between" style="margin-bottom:10px"><b>مانده صندوق</b><span class="num"><b>' + M(st.fundBalance) +
      '</b> <span class="muted small">دست ' + esc(nameOf(settings.cashHolder)) + '</span></span></div>' +
      C.settlementLines(st, settings.cashHolder, nameOf).map((l) => '<div class="settle-line">' + esc(l) + '</div>').join('') + '</div>';
    h += '<p class="hint">سود بین سه شریک مساوی تقسیم می‌شه. سود = پولی که واقعاً دریافت شده منهای همه‌ی خرج‌ها. نسیه‌ای که هنوز وصول نشده توی سود حساب نمی‌شه تا پولش برسه. «طلب از صندوق» = سهم سود + خرجی که از جیب داده − برداشت.</p>';
    if (r.perDay.length) {
      h += '<h2>روز به روز <span class="count">برای جزئیات بزنید</span></h2>' + tableHTML(['روز', 'فروش', 'دریافتی', 'خرج'],
        r.perDay.map((d) => ({ act: 'gotoDay', day: d.day, cells: [C.fmtDay(d.day, false), M(d.sales), M(d.received), M(d.expense)] })),
        ['جمع', M(r.sales), M(r.received), M(r.expense.total)]);
    }
    h += catSummaryHTML(r);
    const cats = Object.entries(r.expense.byCat).sort((a, b) => b[1] - a[1]);
    if (cats.length) h += '<h2>خرج به تفکیک</h2>' + tableHTML(['بابت', 'مبلغ'], cats.map((c) => ({ cells: [esc(c[0]), M(c[1])] })));
    h += itemsTable(r);
    return h;
  }

  // ---------- بیشتر ----------
  function moreView() {
    if (UI.more) return '<button class="btn sm ghost" data-act="moreBack" style="margin-bottom:6px">' + IC.prev + ' بازگشت</button>' + MORE[UI.more]();
    const item = (k, icon, t, s) => '<button class="li" data-act="moreGo" data-k="' + k + '">' + icon + '<div class="grow"><div class="t">' + t + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div><span class="chev">' + IC.next + '</span></button>';
    return '<div class="list menu">' +
      item('products', IC.box, 'محصولات و قیمت‌ها', fa(D.products.filter((p) => p.active !== false).length) + ' محصول فعال') +
      item('settings', IC.users, 'شرکا و تنظیمات', 'اسم، رمز، سهم، صندوق‌دار') +
      item('backup', IC.save, 'پشتیبان‌گیری و گوشی شرکا', state.lastBackupAt ? 'آخرین پشتیبان: ' + ago(state.lastBackupAt) : 'هنوز پشتیبان نگرفتید') +
      item('log', IC.clock, 'تاریخچه‌ی تغییرات', 'چه کسی، چه وقت، چه کاری کرده') +
      item('help', IC.help, 'راهنما') +
      '</div><div class="list menu" style="margin-top:12px"><button class="li" data-act="switchUser">' + IC.logout + '<div class="grow"><div class="t">خروج / تعویض کاربر</div><div class="s">الان: ' + esc(me().name) + '</div></div></button></div>' +
      '<p class="center muted small" style="margin-top:18px">نسخه‌ی ' + fa(VERSION) + ' · همه‌ی اطلاعات فقط روی همین دستگاه ذخیره می‌شه</p>';
  }
  const MORE = {
    products() {
      const ps = products();
      let h = '<h2>محصولات و قیمت‌ها</h2><div class="btns" style="margin-bottom:6px"><button class="btn primary" data-act="openPrices">ویرایش سریع قیمت‌ها</button>' +
        '<button class="btn ghost" data-act="editProduct">+ محصول جدید</button></div>';
      for (const c of C.CATEGORIES) {
        const list = ps.filter((p) => catOf(p) === c.id);
        if (!list.length) continue;
        h += '<div class="pcat-title cat-' + c.id + '">' + c.label + ' <span class="count">' + fa(list.length) + '</span></div><div class="list">' + list.map((p, i) =>
          '<div class="li"><button class="grow" style="border:0;background:none;text-align:inherit;padding:0" data-act="editProduct" data-id="' + p.id + '"><div class="t">' + esc(p.name) +
          (p.active === false ? ' <span class="badge">غیرفعال</span>' : '') + '</div><div class="s num">' + (p.price ? M(p.price) + ' تومان' : '<span class="badge gold">بدون قیمت</span>') + '</div></button>' +
          '<button class="iconbtn" data-act="moveProduct" data-id="' + p.id + '" data-d="-1" aria-label="بالا"' + (i === 0 ? ' disabled' : '') + '>' + IC.up + '</button>' +
          '<button class="iconbtn" data-act="moveProduct" data-id="' + p.id + '" data-d="1" aria-label="پایین"' + (i === list.length - 1 ? ' disabled' : '') + '>' + IC.down + '</button></div>').join('') + '</div>';
      }
      return h + '<p class="hint">تغییر قیمت روی سفارش‌های قبلی اثری نداره؛ هر سفارش با قیمت همون لحظه ذخیره شده. به‌جای حذف، محصول رو «غیرفعال» کنید تا گزارش‌های قبلی سالم بمونن.</p>';
    },
    settings() {
      const s = settings;
      const theme = LS.get('theme', 'auto');
      return '<h2>شرکا و تنظیمات</h2><div class="card"><label class="f">اسم مجموعه</label><input id="st-shop" class="input" value="' + esc(s.shopName) + '"></div>' +
        '<div class="card">' + s.partners.map((p, i) =>
          '<div class="prow"><div><label class="f">شریک ' + fa(i + 1) + '</label><input id="st-n' + i + '" class="input" value="' + esc(p.name) + '"></div>' +
          '<div><label class="f">رمز</label><input id="st-p' + i + '" class="input center" value="' + esc(p.pin) + '" inputmode="numeric" maxlength="4"></div></div>').join('') +
        '<div class="hint">سود بین شرکا مساوی تقسیم می‌شه.</div></div>' +
        '<div class="card"><label class="f">پول صندوق دست کیه؟</label><div class="chips">' + s.partners.map((p) =>
          '<button class="chip' + (UI.stHolder === p.id ? ' on' : '') + '" data-act="stHolder" data-id="' + p.id + '">' + esc(p.name) + '</button>').join('') + '</div></div>' +
        '<div class="card"><label class="f">روز کاری تا چه ساعتی از بامداد ادامه داره؟</label><select id="st-cut" class="input">' +
        [3, 4, 5, 6, 7, 8].map((h) => '<option value="' + h + '"' + (Number(s.cutoff) === h ? ' selected' : '') + '>تا ساعت ' + fa(h) + ' صبح</option>').join('') + '</select>' +
        '<div class="hint">سفارش‌هایی که بعد از نیمه‌شب تا این ساعت ثبت بشن، جزو روز کاری قبل حساب می‌شن. شما تا ۲ بامداد بازید، پس ۶ صبح جای امنیه.</div></div>' +
        '<button class="btn primary big block" style="margin-top:12px" data-act="saveSettings">ذخیره تنظیمات</button>' +
        '<h2>ظاهر (فقط روی همین گوشی)</h2><div class="seg">' + [['auto', 'خودکار'], ['light', 'روشن'], ['dark', 'تیره']].map((x) =>
          '<button class="' + (theme === x[0] ? 'on' : '') + '" data-act="setTheme" data-v="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
    },
    backup() {
      return '<h2>پشتیبان‌گیری</h2><div class="card stack"><div>همه‌ی اطلاعات فقط روی همین گوشیه. اگه گوشی گم یا خراب بشه یا داده‌های مرورگر پاک بشه، همه‌چیز از دست می‌ره. ' +
        '<b>هر شب یه فایل پشتیبان توی گروه سه‌نفره‌تون بفرستید.</b></div><div class="muted small">آخرین پشتیبان روی این گوشی: ' +
        (state.lastBackupAt ? C.fmtDateTime(state.lastBackupAt) + ' (' + ago(state.lastBackupAt) + ')' : 'هنوز نگرفتید') + '</div>' +
        '<div class="btns"><button class="btn primary" data-act="shareBackup">' + IC.share + ' ارسال فایل</button><button class="btn ghost" data-act="downloadBackup">' + IC.download + ' دانلود فایل</button></div></div>' +
        '<h2>ادغام یا بازیابی از فایل</h2><div class="card stack"><div class="small">فایل پشتیبان رو از گروه دانلود کنید و اینجا انتخابش کنید. اطلاعات فایل با اطلاعات این گوشی یکی می‌شه؛ ' +
        'چیزی پاک نمی‌شه و از هر رکورد، نسخه‌ی جدیدترش می‌مونه.</div><button class="btn ghost block" data-act="importFile">' + IC.upload + ' انتخاب فایل پشتیبان</button></div>' +
        '<h2>شرکایی که توی مغازه نیستن</h2><div class="card small stack">' +
        '<div><b>دیدن همه‌چیز روی گوشی خودشون:</b> همین برنامه رو روی گوشی‌شون باز کنن و موقع راه‌اندازی «بازیابی از فایل پشتیبان» رو بزنن. از اون به بعد هر بار فایل جدید توی گروه اومد، از همین صفحه «انتخاب فایل پشتیبان» رو بزنن تا گزارش‌ها و حساب ماه به‌روز بشه.</div>' +
        '<div><b>ثبت خرج از گوشی خودشون:</b> خرج رو روی گوشی خودشون ثبت کنن و فایل پشتیبان گوشی‌شون رو توی گروه بفرستن؛ روی گوشی مغازه همین فایل رو «انتخاب» کنید تا خرجشون اضافه بشه.</div></div>' +
        '<p class="hint">وضعیت حافظه: <span id="persist-st">…</span></p>';
    },
    log() {
      const q = norm(UI.logQ);
      const list = D.log.filter((l) => !q || norm(l.text).includes(q) || norm(l.byName).includes(q)).sort((a, b) => b.at - a.at).slice(0, 300);
      return '<h2>تاریخچه‌ی تغییرات</h2><input id="log-q" class="input" placeholder="جستجو (اسم، شماره سفارش، ...)" value="' + esc(UI.logQ) + '" style="margin-bottom:10px">' +
        '<div id="log-list">' + logListHTML(list) + '</div>';
    },
    help() {
      return '<h2>راهنما</h2><div class="card small stack">' +
        '<div><b>نصب روی گوشی:</b> لینک برنامه رو با Chrome باز کنید، منوی ⋮ و بعد «Add to Home screen» یا «Install app». بعد از اون مثل یه اپ باز می‌شه و بدون اینترنت هم کار می‌کنه.</div>' +
        '<div><b>ثبت سفارش:</b> روی محصول‌ها بزنید (هر بار یکی اضافه می‌شه)، «ادامه و پرداخت» و بعد نقد / کارت / نسیه. اگه مشتری هنوز نشسته و بعداً حساب می‌کنه، «باز بماند» رو بزنید و شماره میز رو بنویسید؛ بعداً از «سفارش‌های باز» حسابش کنید.</div>' +
        '<div><b>نسیه:</b> موقع پرداخت «نسیه» رو بزنید و مشتری رو انتخاب یا ثبت کنید. وقتی پول آورد، از تب «نسیه» روی اسمش بزنید و «ثبت دریافت».</div>' +
        '<div><b>خرج:</b> هر خریدی برای مجموعه رو با مبلغ و اینکه پولش رو کی داده ثبت کنید. اگه از دخل برداشتید «صندوق مجموعه»، اگه از جیب خودتون «جیب اسم خودتون».</div>' +
        '<div><b>آخر هر شب:</b> «گزارش» و بعد «ارسال گزارش» رو بزنید و توی گروه بفرستید. «بیشتر › پشتیبان‌گیری › ارسال فایل» هم یادتون نره.</div>' +
        '<div><b>آخر ماه:</b> «گزارش › ماهانه و حساب شرکا». اونجا نوشته کی باید به کی چقدر بده.</div>' +
        '<div><b>اسم ثبت‌کننده:</b> هر سفارش، خرج، ویرایش و حذف با اسم کسی که وارد شده ذخیره می‌شه. حذف‌ها هم پاک نمی‌شن، فقط خط می‌خورن و توی «تاریخچه» می‌مونن.</div>' +
        '<div><b>مهم:</b> داده‌های سایت یا حافظه‌ی Chrome رو پاک نکنید.</div></div>';
    },
  };
  function logListHTML(list) {
    return list.length ? '<div class="list">' + list.map((l) => '<div class="li"><div class="grow"><div class="small" style="font-weight:600">' + esc(l.text) + '</div><div class="s">' +
      C.fmtDateTime(l.at) + ' · ' + esc(l.byName || '؟') + '</div></div></div>').join('') + '</div>' : '<div class="card empty">چیزی پیدا نشد.</div>';
  }

  // =====================================================================
  //  پنجره‌ها
  // =====================================================================
  const MODALS = {
    pin(m) {
      const p = partnerById(m.id);
      return '<div class="grab"></div><h3 style="justify-content:center">' + esc(p.name) + '</h3><p class="center muted" style="margin:0 0 10px">رمز ۴ رقمی</p>' +
        '<input id="pin" class="input pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" autofocus>' +
        '<div id="pin-err" class="center small" style="color:var(--danger);min-height:26px;margin-top:6px"></div>';
    },
    checkout() {
      const c = UI.cart;
      const eo = c.editId && D.orders.find((o) => o.id === c.editId);
      const lines = c.lines.map((l, i) => '<div class="cartline"><div class="grow"><b>' + esc(l.name) + '</b><div class="small muted num">' + M(l.price) + ' × ' + fa(l.qty) + ' = ' + M(l.price * l.qty) + '</div></div>' +
        '<div class="qty"><button class="iconbtn" data-act="qty" data-i="' + i + '" data-d="-1" aria-label="کم">−</button><b class="num">' + fa(l.qty) + '</b><button class="iconbtn" data-act="qty" data-i="' + i + '" data-d="1" aria-label="زیاد">+</button></div></div>').join('');
      const none = !c.lines.length;
      return sheetHead(eo ? 'ویرایش سفارش #' + fa(eo.no) + ' ' + badgeOf(eo) : 'سفارش جدید') +
        '<div class="card">' + (lines || '<div class="empty">قلمی نمونده.</div>') + '</div>' +
        '<div class="field" style="margin-top:12px"><label class="f">میز / اسم مشتری (اختیاری)</label><input class="input" data-cf="note" value="' + esc(c.note) + '" placeholder="مثلاً میز ۴"></div>' +
        '<div class="field"><label class="f">تخفیف (تومان)</label><input class="input money" data-cf="discount" inputmode="numeric" value="' + (c.discount ? M(c.discount) : '') + '" placeholder="۰"></div>' +
        '<div class="totals" id="co-totals">' + totalsHTML() + '</div>' +
        '<div class="btns"><button class="btn cash big" data-act="pay" data-m="cash"' + (none ? ' disabled' : '') + '>نقد</button><button class="btn card big" data-act="pay" data-m="card"' + (none ? ' disabled' : '') + '>کارت</button>' +
        '<button class="btn credit big" data-act="pay" data-m="credit"' + (none ? ' disabled' : '') + '>نسیه</button><button class="btn open big" data-act="pay" data-m="open"' + (none ? ' disabled' : '') + '>باز بماند</button></div>' +
        '<div class="row" style="margin-top:12px"><button class="btn ghost grow" data-act="closeModal">+ افزودن قلم دیگه</button><button class="btn danger" data-act="clearCart">' + (eo ? 'لغو ویرایش' : 'پاک کردن') + '</button></div>';
    },
    customerPick(m) {
      return sheetHead('نسیه به حساب کی؟') + '<div class="totals" style="margin-top:0">' + totalsHTML() + '</div>' +
        '<input id="cp-q" class="input" placeholder="جستجوی اسم یا شماره" value="' + esc(m.q || '') + '" autofocus>' +
        '<div id="cp-list" class="list" style="margin-top:10px">' + custPickListHTML(m.q || '') + '</div>' +
        '<h2>مشتری جدید</h2><div class="card"><div class="field"><label class="f">اسم</label><input id="nc-name" class="input" placeholder="مثلاً حسن آقا مکانیک"></div>' +
        '<div class="field"><label class="f">شماره تماس</label><input id="nc-phone" class="input ltr" style="display:block;text-align:right" inputmode="tel" placeholder="۰۹۱۲..."></div>' +
        '<button class="btn credit big block" style="margin-top:12px" data-act="newCustomerCredit">ثبت نسیه برای این مشتری</button></div>' +
        '<button class="btn ghost block" style="margin-top:12px" data-act="backCheckout">بازگشت</button>';
    },
    orderInfo(m) {
      const o = D.orders.find((x) => x.id === m.id);
      if (!o) return sheetHead('سفارش پیدا نشد');
      const sub = C.orderSubtotal(o);
      const rows = [];
      rows.push(['روز کاری', C.fmtDay(o.businessDay)]);
      rows.push(['ثبت', C.fmtTime(o.createdAt) + ' توسط ' + esc(who(o))]);
      if (o.closedAt && o.closedAt - o.createdAt > 60000) rows.push(['حساب شد', C.fmtTime(o.closedAt) + ' توسط ' + esc(who(o, 'closedBy'))]);
      if (o.editedAt) rows.push(['آخرین ویرایش', C.fmtDateTime(o.editedAt) + ' توسط ' + esc(who(o, 'editedBy'))]);
      if (o.deleted) rows.push(['حذف', C.fmtDateTime(o.deletedAt) + ' توسط ' + esc(who(o, 'deletedBy'))]);
      if (o.status === 'credit') rows.push(['نسیه به حساب', esc((customerById(o.customerId) || {}).name || o.customerName)]);
      if (o.note) rows.push(['میز / توضیح', esc(o.note)]);
      const hist = D.log.filter((l) => l.ref === o.id).sort((a, b) => a.at - b.at);
      let h = sheetHead('سفارش #' + fa(o.no) + ' ' + badgeOf(o)) +
        '<div class="card">' + o.items.map((i) => '<div class="row between"><span>' + esc(i.name) + ' × ' + fa(i.qty) + '</span><span class="num">' + M(i.price * i.qty) + '</span></div>').join('') +
        (o.discount ? '<div class="row between muted"><span>تخفیف</span><span class="num">' + M(o.discount) + '−</span></div>' : '') +
        '<div class="row between" style="border-top:1px solid var(--border);margin-top:6px;padding-top:6px;font-weight:800"><span>جمع</span><span class="num">' + M(Math.max(0, sub - (o.discount || 0))) + '</span></div></div>' +
        '<div class="card small">' + rows.map((r) => '<div class="row between"><span class="muted">' + r[0] + '</span><span>' + r[1] + '</span></div>').join('') + '</div>';
      if (hist.length > 1) h += '<details class="more"><summary>تاریخچه‌ی این سفارش (' + fa(hist.length) + ')</summary>' + logListHTML(hist.reverse()) + '</details>';
      if (!o.deleted) {
        h += '<div class="btns" style="margin-top:12px">' + (o.status === 'open' ? '<button class="btn primary big" data-act="editOrder" data-id="' + o.id + '">حساب کردن / افزودن</button>' :
          '<button class="btn primary" data-act="editOrder" data-id="' + o.id + '">ویرایش</button>') + '<button class="btn danger" data-act="deleteOrder" data-id="' + o.id + '">حذف سفارش</button></div>';
        if (o.status === 'credit') h += '<button class="btn ghost block" style="margin-top:10px" data-act="custInfo" data-id="' + o.customerId + '">حساب این مشتری</button>';
      }
      return h;
    },
    custInfo(m) {
      const c = customerById(m.id);
      if (!c) return sheetHead('مشتری پیدا نشد');
      const b = C.customerBalances(D)[c.id];
      const ev = [];
      for (const o of D.orders) if (o.status === 'credit' && o.customerId === c.id && !o.deleted) ev.push({ t: o.createdAt, html: '<button class="li" data-act="orderInfo" data-id="' + o.id + '"><div class="grow"><div class="t">سفارش #' + fa(o.no) + '</div><div class="s">' + C.fmtDay(o.businessDay) + ' · ' + esc(C.itemsSummary(o)) + '</div></div><div class="amt num" style="color:var(--credit)">+' + M(C.orderTotal(o)) + '</div></button>' });
      for (const p of D.payments) if (p.customerId === c.id) ev.push({ t: p.createdAt, html: '<button class="li' + (p.deleted ? ' deleted' : '') + '" data-act="paymentInfo" data-id="' + p.id + '"><div class="grow"><div class="t">دریافت ' + (C.METHOD_LABEL[p.method] || 'نقد') + (p.deleted ? ' <span class="badge del">حذف‌شده</span>' : '') + '</div><div class="s">' + C.fmtDay(p.businessDay) + ' · ثبت: ' + esc(who(p)) + (p.note ? ' · ' + esc(p.note) : '') + '</div></div><div class="amt num" style="color:var(--cash)">−' + M(p.amount) + '</div></button>' });
      ev.sort((a, b) => b.t - a.t);
      return sheetHead(esc(c.name)) +
        '<div class="stats"><div class="stat ' + (b.balance > 0 ? 'credit' : 'cash') + '"><div class="k">' + (b.balance >= 0 ? 'بدهی فعلی' : 'بستانکار') + '</div><div class="v num">' + M(Math.abs(b.balance)) + '</div></div>' +
        '<div class="stat small"><div class="row between"><span class="muted">کل نسیه</span><b class="num">' + M(b.credit) + '</b></div>' +
        '<div class="row between"><span class="muted">پرداخت کرده</span><b class="num">' + M(b.paid) + '</b></div></div></div>' +
        '<div class="row" style="margin-top:12px">' + (c.phone ? '<a class="btn ghost" href="tel:' + esc(C.toEnDigits(c.phone)) + '">تماس <span class="ltr">' + esc(fa(c.phone)) + '</span></a>' : '') +
        '<button class="btn ghost" data-act="editCustomer" data-id="' + c.id + '">ویرایش اسم/شماره</button></div>' +
        '<button class="btn primary big block" style="margin-top:12px" data-act="receivePay" data-id="' + c.id + '">ثبت دریافت پول</button>' +
        '<h2>سابقه</h2>' + (ev.length ? '<div class="list">' + ev.map((e) => e.html).join('') + '</div>' : '<div class="card empty">سابقه‌ای نیست.</div>');
    },
    receive(m) {
      const c = customerById(m.id);
      const f = UI.form;
      return sheetHead('دریافت از ' + esc(c.name)) +
        '<div class="field"><label class="f">مبلغ (تومان)</label><input class="input money" data-f="amount" inputmode="numeric" value="' + (f.amount ? M(f.amount) : '') + '" autofocus></div>' +
        '<div class="field"><label class="f">روش</label><div class="chips">' + chip('method', 'cash', 'نقد', f.method === 'cash') + chip('method', 'card', 'کارت', f.method === 'card') + '</div></div>' +
        '<div class="field"><label class="f">توضیح (اختیاری)</label><input class="input" data-f="note" value="' + esc(f.note) + '"></div>' +
        '<button class="btn primary big block" style="margin-top:16px" data-act="savePayment">ثبت دریافت</button>' +
        '<button class="btn ghost block" style="margin-top:10px" data-act="custInfo" data-id="' + c.id + '">بازگشت</button>';
    },
    editCustomer(m) {
      const c = customerById(m.id);
      return sheetHead('ویرایش مشتری') + '<div class="field"><label class="f">اسم</label><input id="ec-name" class="input" value="' + esc(c.name) + '"></div>' +
        '<div class="field"><label class="f">شماره تماس</label><input id="ec-phone" class="input" inputmode="tel" value="' + esc(c.phone || '') + '"></div>' +
        '<button class="btn primary big block" style="margin-top:16px" data-act="saveCustomer" data-id="' + c.id + '">ذخیره</button>' +
        '<button class="btn ghost block" style="margin-top:10px" data-act="custInfo" data-id="' + c.id + '">بازگشت</button>';
    },
    expenseForm() {
      const f = UI.form;
      const w = f.kind === 'withdrawal';
      const t = today();
      return sheetHead((f.id ? 'ویرایش ' : 'ثبت ') + (w ? 'برداشت شریک' : 'خرج')) +
        '<div class="field"><label class="f">مبلغ (تومان)</label><input class="input money" data-f="amount" inputmode="numeric" value="' + (f.amount ? M(f.amount) : '') + '" placeholder="۰" autofocus></div>' +
        (w ? '' : '<div class="field"><label class="f">بابت</label><div class="chips">' + C.EXPENSE_CATS.map((c) => chip('category', c, c, f.category === c)).join('') + '</div></div>') +
        '<div class="field"><label class="f">' + (w ? 'شرح (اختیاری)' : 'شرح') + '</label><input class="input" data-f="desc" value="' + esc(f.desc) + '" placeholder="' + (w ? 'مثلاً علی‌الحساب سود' : 'مثلاً ۱۰ کیلو زغال') + '"></div>' +
        '<div class="field"><label class="f">' + (w ? 'کدوم شریک برداشت کرد؟' : 'پولش رو کی داد؟') + '</label><div class="chips">' +
        (w ? settings.partners.map((p) => chip('partnerId', p.id, p.name, f.partnerId === p.id)).join('') :
          chip('payer', FUND, 'صندوق مجموعه (دخل)', f.payer === FUND) + settings.partners.map((p) => chip('payer', p.id, 'جیب ' + p.name, f.payer === p.id)).join('')) + '</div>' +
        (w ? '<div class="hint">پولی که شریک برای خودش از دخل برداشته؛ آخر ماه از سهمش کم می‌شه.</div>' : '<div class="hint">اگه از پول دخل خریدید «صندوق مجموعه»؛ اگه کسی از جیب خودش داده، اسم اون رو بزنید تا آخر ماه بهش برگرده.</div>') + '</div>' +
        '<div class="field"><label class="f">روز</label><div class="daynav" style="margin:0"><button class="iconbtn" data-act="fDay" data-d="-1" aria-label="روز قبل">' + IC.prev + '</button><div class="lbl" style="font-size:15px">' + C.fmtDay(f.day) +
        '</div><button class="iconbtn" data-act="fDay" data-d="1" aria-label="روز بعد"' + (f.day >= t ? ' disabled' : '') + '>' + IC.next + '</button></div></div>' +
        '<button class="btn primary big block" style="margin-top:16px" data-act="saveExpense">ذخیره</button>';
    },
    expInfo(m) {
      const e = D.expenses.find((x) => x.id === m.id);
      if (!e) return sheetHead('پیدا نشد');
      const w = e.kind === 'withdrawal';
      const rows = [['مبلغ', M(e.amount) + ' تومان'], ['روز', C.fmtDay(e.businessDay)]];
      if (!w) rows.push(['بابت', esc(e.category)], ['پرداخت از', esc(e.paidBy === FUND ? 'صندوق مجموعه' : 'جیب ' + nameOf(e.paidBy))]);
      else rows.push(['شریک', esc(nameOf(e.partnerId))]);
      if (e.desc) rows.push(['شرح', esc(e.desc)]);
      rows.push(['ثبت', C.fmtDateTime(e.createdAt) + ' توسط ' + esc(who(e))]);
      if (e.editedAt) rows.push(['ویرایش', C.fmtDateTime(e.editedAt) + ' توسط ' + esc(who(e, 'editedBy'))]);
      if (e.deleted) rows.push(['حذف', C.fmtDateTime(e.deletedAt) + ' توسط ' + esc(who(e, 'deletedBy'))]);
      return sheetHead(w ? 'برداشت شریک' : 'خرج') + '<div class="card small">' + rows.map((r) => '<div class="row between" style="padding:3px 0"><span class="muted">' + r[0] + '</span><span>' + r[1] + '</span></div>').join('') + '</div>' +
        (e.deleted ? '' : '<div class="btns" style="margin-top:12px"><button class="btn primary" data-act="editExpense" data-id="' + e.id + '">ویرایش</button><button class="btn danger" data-act="deleteExpense" data-id="' + e.id + '">حذف</button></div>');
    },
    quickPrice(m) {
      const p = D.products.find((x) => x.id === m.id);
      return sheetHead('قیمت «' + esc(p.name) + '»') +
        '<p class="muted small" style="margin-top:0">قیمت این محصول هنوز ثبت نشده. یه بار بنویسید؛ دفعه‌های بعد خودش می‌مونه.</p>' +
        '<div class="field"><label class="f">قیمت (تومان)</label><input id="qp-price" class="input money" inputmode="numeric" placeholder="۰" autofocus></div>' +
        '<button class="btn primary big block" style="margin-top:14px" data-act="saveQuickPrice">ثبت قیمت و افزودن به سفارش</button>';
    },
    prices() {
      const ps = products();
      return sheetHead('قیمت محصولات') +
        '<p class="muted small" style="margin-top:0">قیمت هر محصول رو بنویسید و آخر «ذخیره» بزنید. تغییر قیمت روی سفارش‌های قبلی اثری نداره.</p>' +
        C.CATEGORIES.map((c) => {
          const list = ps.filter((p) => catOf(p) === c.id);
          return list.length ? '<div class="pcat-title cat-' + c.id + '">' + c.label + '</div><div class="list">' + list.map((p) =>
            '<div class="li"><div class="grow t">' + esc(p.name) + (p.active === false ? ' <span class="badge">غیرفعال</span>' : '') + '</div>' +
            '<input class="input money price-in" data-pid="' + p.id + '" inputmode="numeric" value="' + (p.price ? M(p.price) : '') + '" placeholder="قیمت"></div>').join('') + '</div>' : '';
        }).join('') +
        '<div class="sticky-save"><button class="btn primary big block" data-act="savePrices">ذخیره قیمت‌ها</button></div>';
    },
    productForm(m) {
      const p = m.id ? D.products.find((x) => x.id === m.id) : null;
      const f = UI.form;
      return sheetHead(p ? 'ویرایش محصول' : 'محصول جدید') +
        '<div class="field"><label class="f">اسم</label><input class="input" data-f="name" value="' + esc(f.name) + '" autofocus></div>' +
        '<div class="field"><label class="f">دسته</label><div class="chips">' + C.CATEGORIES.map((c) => chip('category', c.id, c.label, f.category === c.id)).join('') + '</div></div>' +
        '<div class="field"><label class="f">قیمت (تومان)</label><input class="input money" data-f="price" inputmode="numeric" value="' + (f.price ? M(f.price) : '') + '" placeholder="خالی = بعداً موقع فروش می‌پرسه"></div>' +
        (p ? '<div class="field"><label class="f">وضعیت</label><div class="chips">' + chip('active', '1', 'فعال (توی صفحه سفارش هست)', f.active === '1') + chip('active', '0', 'غیرفعال', f.active === '0') + '</div></div>' : '') +
        '<button class="btn primary big block" style="margin-top:16px" data-act="saveProduct">ذخیره</button>';
    },
    text(m) {
      return sheetHead(esc(m.title)) + '<pre class="preview" id="share-text">' + esc(m.text) + '</pre><div class="btns"><button class="btn primary" data-act="copyText">کپی متن</button><button class="btn ghost" data-act="closeModal">بستن</button></div>' +
        '<p class="hint">این مرورگر «اشتراک‌گذاری» نداره. متن رو کپی کنید و توی گروه بفرستید.</p>';
    },
    importConfirm(m) {
      const d = m.data;
      const n = (k) => fa((d.data[k] || []).length);
      return sheetHead('ادغام فایل پشتیبان') + '<div class="card small stack"><div>فایل ' + (d.exportedAt ? 'ساخته‌شده در <b>' + C.fmtDateTime(d.exportedAt) + '</b>' : '') +
        (d.exportedBy ? ' توسط <b>' + esc(d.exportedBy) + '</b>' : '') + '</div><div>' + n('orders') + ' سفارش · ' + n('expenses') + ' خرج · ' + n('customers') + ' مشتری · ' + n('products') + ' محصول</div>' +
        '<div class="muted">اطلاعات فایل با اطلاعات این گوشی یکی می‌شه. چیزی پاک نمی‌شه.</div></div>' +
        '<button class="btn primary big block" style="margin-top:14px" data-act="doImport">ادغام کن</button><button class="btn ghost block" style="margin-top:10px" data-act="closeModal">انصراف</button>';
    },
  };
  const chip = (k, v, label, on) => '<button class="chip' + (on ? ' on' : '') + '" data-act="fSet" data-k="' + k + '" data-v="' + esc(v) + '">' + esc(label) + '</button>';

  // =====================================================================
  //  کارها
  // =====================================================================
  const ACT = {
    tab: (el) => go(el.dataset.tab),
    closeModal: () => closeModal(),
    backdrop: () => closeModal(),

    // --- راه‌اندازی ---
    suHolder(el) { UI.su.holder = Number(el.dataset.i); $('#su-holder').innerHTML = holderChips(); },
    async setupGo() {
      const s = UI.su;
      const names = s.partners.map((p) => p.name.trim());
      if (names.some((n) => !n)) return toast('اسم هر سه شریک رو بنویسید', 'err');
      if (new Set(names).size !== names.length) return toast('اسم شرکا نباید تکراری باشه', 'err');
      const pins = s.partners.map((p) => C.toEnDigits(p.pin).trim());
      if (pins.some((p) => !/^\d{4}$/.test(p))) return toast('رمز هر نفر باید ۴ رقم باشه', 'err');
      const partners = names.map((n, i) => ({ id: 'p' + (i + 1) + uid().slice(-5), name: n, pin: pins[i], share: 1 }));
      await saveSettings({ shopName: s.shop.trim() || 'سفره‌خانه', partners, cashHolder: partners[s.holder].id, cutoff: C.DEFAULT_CUTOFF, createdAt: now() });
      await ensureCatalog();
      UI.su = null;
      render();
      toast('آماده‌ست! حالا اسمتون رو انتخاب کنید.');
    },

    // --- ورود ---
    pickUser: (el) => showModal('pin', { id: el.dataset.id }),
    async switchUser() {
      if (!(await ask('از حساب ' + me().name + ' خارج می‌شید؟', 'خروج'))) return;
      UI.user = null;
      LS.set('user', null);
      closeModal();
      render();
    },

    // --- سفارش ---
    addItem(el) {
      const p = D.products.find((x) => x.id === el.dataset.id);
      if (!p) return;
      if (!p.price) return showModal('quickPrice', { id: p.id });
      addToCart(p);
    },
    setCat(el) { UI.cat = el.dataset.c; LS.set('cat', UI.cat); render(); },
    reloadApp() { location.reload(); },
    openPrices: () => showModal('prices'),
    async saveQuickPrice() {
      const p = D.products.find((x) => x.id === UI.modal.id);
      const v = C.parseAmount($('#qp-price').value);
      if (!v) { toast('قیمت رو بنویسید', 'err'); $('#qp-price').focus(); return; }
      const n = Object.assign({}, p, { price: v });
      await save('products', n);
      await addLog('product', 'قیمت ' + p.name + ' ثبت شد: ' + M(v), p.id);
      closeModal();
      addToCart(n);
      toast('قیمت ' + p.name + ' ثبت شد و به سفارش اضافه شد');
    },
    async savePrices() {
      const ch = [];
      for (const inp of document.querySelectorAll('#modal [data-pid]')) {
        const p = D.products.find((x) => x.id === inp.dataset.pid);
        const v = C.parseAmount(inp.value);
        if (!p || !v || v === p.price) continue;
        ch.push(p.name + (p.price ? ' ' + M(p.price) + ' ← ' : ' ') + M(v));
        await save('products', Object.assign({}, p, { price: v }));
      }
      closeModal();
      if (!ch.length) return toast('تغییری نبود');
      await addLog('product', 'قیمت‌ها: ' + ch.join('، '));
      render();
      toast(fa(ch.length) + ' قیمت ذخیره شد');
    },
    checkout: () => showModal('checkout'),
    qty(el) {
      const i = Number(el.dataset.i);
      const l = UI.cart.lines[i];
      if (!l) return;
      l.qty += Number(el.dataset.d);
      if (l.qty <= 0) UI.cart.lines.splice(i, 1);
      saveCart();
      renderModal();
      render();
    },
    async clearCart() {
      if (UI.cart.lines.length && !UI.cart.editId && !(await ask('سبد سفارش پاک بشه؟', 'پاک کن', true))) return;
      UI.cart = emptyCart();
      saveCart();
      closeModal();
      render();
    },
    async pay(el) {
      const m = el.dataset.m;
      if (!UI.cart.lines.length) return;
      if (m === 'credit') return showModal('customerPick', { q: '' });
      if (m === 'open' && !UI.cart.note.trim()) {
        toast('برای سفارش باز، شماره میز یا اسم مشتری رو بنویسید', 'err');
        const inp = $('[data-cf="note"]');
        if (inp) inp.focus();
        return;
      }
      await commitOrder(m === 'open' ? { status: 'open' } : { status: 'paid', method: m });
    },
    backCheckout: () => showModal('checkout'),
    async pickCustomer(el) {
      const c = customerById(el.dataset.id);
      if (c) await commitOrder({ status: 'credit', customer: c });
    },
    async newCustomerCredit() {
      const name = $('#nc-name').value.trim();
      const phone = C.toEnDigits($('#nc-phone').value.trim());
      if (!name) { toast('اسم مشتری رو بنویسید', 'err'); $('#nc-name').focus(); return; }
      const dup = D.customers.find((c) => norm(c.name) === norm(name));
      if (dup && !(await ask('«' + dup.name + '» قبلاً ثبت شده. نسیه به حساب همون باشه؟', 'آره، همون'))) return;
      let c = dup;
      if (!c) {
        c = { id: uid(), name, phone, createdAt: now(), by: me().id, byName: me().name };
        await save('customers', c);
        await addLog('customer', 'مشتری نسیه‌ی جدید: ' + name, c.id);
      }
      await commitOrder({ status: 'credit', customer: c });
    },
    openOrder: (el) => loadOrderToCart(el.dataset.id, true),
    editOrder: (el) => loadOrderToCart(el.dataset.id, true),
    orderInfo: (el) => showModal('orderInfo', { id: el.dataset.id }),
    async deleteOrder(el) {
      const o = D.orders.find((x) => x.id === el.dataset.id);
      if (!o || !(await ask('سفارش #' + fa(o.no) + ' (' + M(C.orderTotal(o)) + ' تومان) حذف بشه؟ با اسم شما توی تاریخچه می‌مونه.', 'حذف', true))) return;
      const u = me();
      const n = Object.assign({}, o, { deleted: true, deletedAt: now(), deletedBy: u.id, deletedByName: u.name });
      await save('orders', n);
      await addLog('order-delete', 'سفارش #' + fa(o.no) + ' (' + C.fmtDay(o.businessDay, false) + ') حذف شد — ' + M(C.orderTotal(o)) + ' ' + C.payLabel(o), o.id);
      if (UI.cart.editId === o.id) { UI.cart = emptyCart(); saveCart(); }
      closeModal();
      render();
      toast('سفارش حذف شد');
    },

    // --- نسیه ---
    custInfo: (el) => showModal('custInfo', { id: el.dataset.id }),
    receivePay(el) {
      const b = C.customerBalances(D)[el.dataset.id];
      UI.form = { amount: Math.max(0, b ? b.balance : 0), method: 'cash', note: '' };
      showModal('receive', { id: el.dataset.id });
    },
    async savePayment() {
      const f = UI.form;
      const c = customerById(UI.modal.id);
      if (!f.amount) return toast('مبلغ رو بنویسید', 'err');
      const u = me();
      const p = { id: uid(), customerId: c.id, customerName: c.name, amount: f.amount, method: f.method, note: (f.note || '').trim(), createdAt: now(), businessDay: today(), by: u.id, byName: u.name };
      await save('payments', p);
      await addLog('payment', 'دریافت نسیه از ' + c.name + ': ' + M(p.amount) + ' ' + C.METHOD_LABEL[p.method], c.id);
      UI.form = null;
      showModal('custInfo', { id: c.id });
      render();
      toast('دریافت ' + M(p.amount) + ' تومان ثبت شد');
    },
    async paymentInfo(el) {
      const p = D.payments.find((x) => x.id === el.dataset.id);
      if (!p || p.deleted) return;
      if (!(await ask('این دریافت (' + M(p.amount) + ' تومان، ' + C.fmtDay(p.businessDay, false) + ') حذف بشه؟', 'حذف', true))) return;
      const u = me();
      await save('payments', Object.assign({}, p, { deleted: true, deletedAt: now(), deletedBy: u.id, deletedByName: u.name }));
      await addLog('payment-delete', 'دریافت نسیه‌ی ' + (customerById(p.customerId) || {}).name + ' (' + M(p.amount) + ') حذف شد', p.customerId);
      renderModal();
      render();
    },
    editCustomer: (el) => showModal('editCustomer', { id: el.dataset.id }),
    async saveCustomer(el) {
      const c = customerById(el.dataset.id);
      const name = $('#ec-name').value.trim();
      if (!name) return toast('اسم خالیه', 'err');
      const n = Object.assign({}, c, { name, phone: C.toEnDigits($('#ec-phone').value.trim()) });
      await save('customers', n);
      if (n.name !== c.name || n.phone !== c.phone) await addLog('customer', 'مشتری «' + c.name + '» ویرایش شد: ' + n.name + ' ' + (n.phone || ''), c.id);
      showModal('custInfo', { id: c.id });
      render();
    },

    // --- خرج ---
    newExpense() {
      UI.form = { kind: 'expense', amount: 0, category: C.EXPENSE_CATS[0], desc: '', payer: me().id, day: today() };
      showModal('expenseForm');
    },
    newWithdraw() {
      UI.form = { kind: 'withdrawal', amount: 0, desc: '', partnerId: me().id, day: today() };
      showModal('expenseForm');
    },
    editExpense(el) {
      const e = D.expenses.find((x) => x.id === el.dataset.id);
      UI.form = { id: e.id, kind: e.kind, amount: e.amount, category: e.category, desc: e.desc || '', payer: e.paidBy, partnerId: e.partnerId, day: e.businessDay };
      showModal('expenseForm');
    },
    fSet(el) { UI.form[el.dataset.k] = el.dataset.v; renderModal(); },
    fDay(el) {
      const d = C.addDays(UI.form.day, Number(el.dataset.d));
      if (d > today()) return;
      UI.form.day = d;
      renderModal();
    },
    async saveExpense() {
      const f = UI.form;
      const w = f.kind === 'withdrawal';
      if (!f.amount) return toast('مبلغ رو بنویسید', 'err');
      if (!w && !(f.desc || '').trim() && f.category === 'سایر') return toast('برای «سایر» یه شرح کوتاه بنویسید', 'err');
      const u = me();
      const old = f.id && D.expenses.find((x) => x.id === f.id);
      const e = Object.assign({}, old || { id: uid(), createdAt: now(), by: u.id, byName: u.name }, {
        kind: f.kind, amount: f.amount, desc: (f.desc || '').trim(), businessDay: f.day,
      });
      if (w) { e.partnerId = f.partnerId; delete e.paidBy; delete e.category; }
      else { e.paidBy = f.payer; e.category = f.category; delete e.partnerId; }
      if (old) { e.editedAt = now(); e.editedBy = u.id; e.editedByName = u.name; }
      await save('expenses', e);
      const label = w ? 'برداشت ' + nameOf(e.partnerId) : (e.desc || e.category) + ' (' + (e.paidBy === FUND ? 'از صندوق' : 'جیب ' + nameOf(e.paidBy)) + ')';
      await addLog(old ? 'expense-edit' : 'expense', (old ? 'ویرایش: ' : '') + label + ' — ' + M(e.amount) + ' — ' + C.fmtDay(e.businessDay, false), e.id);
      closeModal();
      render();
      toast((w ? 'برداشت' : 'خرج') + ' ' + M(e.amount) + ' تومان ثبت شد');
    },
    expInfo: (el) => showModal('expInfo', { id: el.dataset.id }),
    async deleteExpense(el) {
      const e = D.expenses.find((x) => x.id === el.dataset.id);
      if (!e || !(await ask('این مورد (' + M(e.amount) + ' تومان) حذف بشه؟', 'حذف', true))) return;
      const u = me();
      await save('expenses', Object.assign({}, e, { deleted: true, deletedAt: now(), deletedBy: u.id, deletedByName: u.name }));
      await addLog('expense-delete', 'حذف ' + (e.kind === 'withdrawal' ? 'برداشت ' + nameOf(e.partnerId) : e.desc || e.category) + ' — ' + M(e.amount), e.id);
      closeModal();
      render();
    },
    eMonth(el) { UI.expMonth = C.shiftMonth(UI.expMonth || C.monthKey(today()), Number(el.dataset.d)); render(); },

    // --- گزارش ---
    rMode(el) { UI.reportMode = el.dataset.m; render(); },
    rDay(el) {
      const d = C.addDays(UI.reportDay || today(), Number(el.dataset.d));
      if (d > today()) return;
      UI.reportDay = d;
      render();
    },
    rToday() { UI.reportDay = null; render(); },
    rMonth(el) { UI.reportMonth = C.shiftMonth(UI.reportMonth || C.monthKey(today()), Number(el.dataset.d)); render(); },
    gotoDay(el) { UI.reportMode = 'day'; UI.reportDay = el.dataset.day; render(); window.scrollTo(0, 0); },
    async shareDaily(el) {
      const day = el.dataset.day || today();
      const r = C.dailyReport(D, day);
      const ok = await shareText('گزارش ' + C.fmtDay(day), C.dailyText(D, r, { shopName: settings.shopName, nameOf }));
      if (ok && (state.lastReportDay || '') < day) { state.lastReportDay = day; await saveState(); render(); }
    },
    async csvDaily(el) {
      const day = el.dataset.day;
      const inP = (d) => d === day;
      await shareFiles([
        { name: 'sofre-sales-' + fileStamp(day) + '.csv', type: 'text/csv', text: C.ordersCSV(D, inP, nameOf) },
        { name: 'sofre-expenses-' + fileStamp(day) + '.csv', type: 'text/csv', text: C.expensesCSV(D, inP, nameOf) },
      ], 'فایل اکسل ' + C.fmtDay(day));
    },
    async shareMonthly(el) {
      const mk = el.dataset.m;
      const r = C.monthlyReport(D, mk, equalPartners());
      await shareText('گزارش ماه ' + C.fmtMonth(mk), C.monthlyText(D, r, { shopName: settings.shopName, nameOf, cashHolder: settings.cashHolder }));
    },
    async csvMonthly(el) {
      const mk = el.dataset.m;
      const inP = (d) => !!d && C.monthKey(d) === mk;
      await shareFiles([
        { name: 'sofre-sales-' + mk + '.csv', type: 'text/csv', text: C.ordersCSV(D, inP, nameOf) },
        { name: 'sofre-expenses-' + mk + '.csv', type: 'text/csv', text: C.expensesCSV(D, inP, nameOf) },
      ], 'فایل اکسل ' + C.fmtMonth(mk));
    },
    async copyText() {
      const text = UI.modal && UI.modal.text;
      try { await navigator.clipboard.writeText(text); toast('کپی شد؛ حالا توی گروه بفرستید'); }
      catch (e) {
        const pre = $('#share-text');
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        toast('متن انتخاب شد؛ کپی کنید');
      }
    },

    // --- بیشتر ---
    moreGo(el) { UI.more = el.dataset.k; if (UI.more === 'settings') UI.stHolder = settings.cashHolder; render(); window.scrollTo(0, 0); if (UI.more === 'backup') showPersist(); },
    moreBack() { UI.more = null; render(); },
    editProduct(el) {
      const p = el.dataset.id && D.products.find((x) => x.id === el.dataset.id);
      UI.form = p ? { name: p.name, price: p.price, active: p.active === false ? '0' : '1', category: catOf(p) } :
        { name: '', price: 0, active: '1', category: UI.cat !== 'all' ? UI.cat : 'hookah' };
      showModal('productForm', { id: p ? p.id : null });
    },
    async saveProduct() {
      const f = UI.form;
      const name = (f.name || '').trim();
      if (!name) return toast('اسم محصول رو بنویسید', 'err');
      const old = UI.modal.id && D.products.find((x) => x.id === UI.modal.id);
      if (D.products.some((p) => p.id !== (old && old.id) && norm(p.name) === norm(name))) return toast('محصولی با این اسم هست', 'err');
      const same = D.products.filter((x) => catOf(x) === f.category);
      const p = Object.assign({}, old || { id: uid(), createdAt: now(), sort: same.length ? Math.max(...same.map((x) => x.sort || 0)) + 1 : 0 },
        { name, price: f.price || 0, active: f.active !== '0', category: f.category });
      await save('products', p);
      if (!old) await addLog('product', 'محصول جدید: ' + name + ' (' + C.catLabel(p.category) + ')' + (p.price ? ' — ' + M(p.price) : ''), p.id);
      else {
        const ch = [];
        if (old.name !== p.name) ch.push('اسم «' + old.name + '» ← «' + p.name + '»');
        if (old.price !== p.price) ch.push('قیمت ' + M(old.price) + ' ← ' + M(p.price));
        if ((old.active !== false) !== p.active) ch.push(p.active ? 'فعال شد' : 'غیرفعال شد');
        if (catOf(old) !== p.category) ch.push('دسته: ' + C.catLabel(p.category));
        if (ch.length) await addLog('product', 'محصول ' + p.name + ': ' + ch.join('، '), p.id);
      }
      closeModal();
      render();
      toast('ذخیره شد');
    },
    async moveProduct(el) {
      const target = D.products.find((p) => p.id === el.dataset.id);
      if (!target) return;
      const ps = products().filter((p) => catOf(p) === catOf(target));
      const i = ps.findIndex((p) => p.id === el.dataset.id);
      const j = i + Number(el.dataset.d);
      if (i < 0 || j < 0 || j >= ps.length) return;
      ps.splice(j, 0, ps.splice(i, 1)[0]);
      for (let k = 0; k < ps.length; k++) if (ps[k].sort !== k) await save('products', Object.assign({}, ps[k], { sort: k }));
      render();
    },
    stHolder(el) { UI.stHolder = el.dataset.id; render(); },
    async saveSettings() {
      const s = clone(settings);
      const shop = $('#st-shop').value.trim();
      const names = s.partners.map((p, i) => $('#st-n' + i).value.trim());
      const pins = s.partners.map((p, i) => C.toEnDigits($('#st-p' + i).value.trim()));
      if (names.some((n) => !n)) return toast('اسم شرکا خالیه', 'err');
      if (new Set(names).size !== names.length) return toast('اسم شرکا نباید تکراری باشه', 'err');
      if (pins.some((p) => !/^\d{4}$/.test(p))) return toast('رمز باید ۴ رقم باشه', 'err');
      const ch = [];
      s.partners.forEach((p, i) => {
        if (p.name !== names[i]) ch.push('اسم «' + p.name + '» ← «' + names[i] + '»');
        if (p.pin !== pins[i]) ch.push('رمز ' + names[i] + ' عوض شد');
        p.name = names[i]; p.pin = pins[i]; p.share = 1;
      });
      if (shop && shop !== s.shopName) { ch.push('اسم مجموعه: ' + shop); s.shopName = shop; }
      if (UI.stHolder && UI.stHolder !== s.cashHolder) { ch.push('صندوق‌دار: ' + names[s.partners.findIndex((p) => p.id === UI.stHolder)]); s.cashHolder = UI.stHolder; }
      const cut = Number($('#st-cut').value);
      if (cut !== Number(s.cutoff)) { ch.push('پایان روز کاری: ساعت ' + fa(cut)); s.cutoff = cut; }
      if (!ch.length) return toast('تغییری نبود');
      await saveSettings(s);
      await addLog('settings', 'تنظیمات: ' + ch.join('، '));
      render();
      toast('تنظیمات ذخیره شد');
    },
    setTheme(el) { LS.set('theme', el.dataset.v); applyTheme(); render(); },
    async shareBackup() { await exportBackup(false); },
    async downloadBackup() { await exportBackup(true); },
    importFile() {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.txt,.json,text/plain,application/json';
      inp.onchange = () => { if (inp.files && inp.files[0]) readBackupFile(inp.files[0]); };
      inp.click();
    },
    async doImport() {
      const data = UI.modal && UI.modal.data;
      if (data) await applyImport(data);
    },
  };

  function loadOrderToCart(id, openCheckout) {
    const o = D.orders.find((x) => x.id === id);
    if (!o || o.deleted) return;
    const go2 = () => {
      UI.cart = { lines: clone(o.items), note: o.note || '', discount: o.discount || 0, editId: o.id };
      saveCart();
      if (openCheckout) showModal('checkout');
      render();
    };
    if (UI.cart.lines.length && UI.cart.editId !== id) {
      ask('سبد فعلی (' + fa(cartCount()) + ' قلم) کنار گذاشته بشه و این سفارش باز بشه؟', 'آره').then((ok) => { if (ok) go2(); });
    } else go2();
  }

  async function commitOrder(opt) {
    const c = UI.cart;
    const u = me();
    const ts = now();
    const old = c.editId ? D.orders.find((x) => x.id === c.editId) : null;
    if (c.editId && (!old || old.deleted)) {
      toast('این سفارش حذف شده؛ سبد خالی شد', 'err');
      UI.cart = emptyCart(); saveCart(); closeModal(); render();
      return;
    }
    if (old) {
      const sameCust = opt.status !== 'credit' ? !old.customerId : old.customerId === opt.customer.id;
      if (old.status === opt.status && (old.method || null) === (opt.status === 'paid' ? opt.method : null) && sameCust &&
        JSON.stringify(old.items.map((i) => [i.pid, i.price, i.qty])) === JSON.stringify(c.lines.map((l) => [l.pid, l.price, l.qty])) &&
        (old.discount || 0) === Math.min(c.discount || 0, cartSubtotal()) && (old.note || '') === (c.note || '').trim()) {
        UI.cart = emptyCart(); saveCart(); closeModal(); render();
        return toast('تغییری نبود');
      }
    }
    const day = today();
    const o = old ? clone(old) : { id: uid(), no: nextNo(day), createdAt: ts, businessDay: day, by: u.id, byName: u.name };
    o.items = c.lines.map((l) => ({ pid: l.pid, name: l.name, price: l.price, qty: l.qty }));
    o.discount = Math.min(c.discount || 0, C.orderSubtotal(o));
    o.note = (c.note || '').trim();
    o.status = opt.status;
    o.method = opt.status === 'paid' ? opt.method : null;
    if (opt.status === 'credit') { o.customerId = opt.customer.id; o.customerName = opt.customer.name; }
    else { delete o.customerId; delete o.customerName; }
    const closing = opt.status !== 'open' && (!old || old.status === 'open');
    if (closing) { o.closedAt = ts; o.closedBy = u.id; o.closedByName = u.name; }
    if (old && !closing) { o.editedAt = ts; o.editedBy = u.id; o.editedByName = u.name; }
    if (old && closing && JSON.stringify(old.items) !== JSON.stringify(o.items)) { o.editedAt = ts; o.editedBy = u.id; o.editedByName = u.name; }
    await save('orders', o);
    const desc = C.itemsSummary(o) + ' — ' + M(C.orderTotal(o)) + ' — ' + C.payLabel(o) + (o.status === 'credit' ? ' (' + o.customerName + ')' : '');
    if (!old) await addLog('order', 'سفارش #' + fa(o.no) + ' ثبت شد: ' + desc, o.id);
    else if (closing && old.status === 'open') await addLog('order-close', 'سفارش باز #' + fa(o.no) + ' حساب شد: ' + desc, o.id);
    else await addLog('order-edit', 'سفارش #' + fa(o.no) + ' ویرایش شد: [' + C.itemsSummary(old) + ' — ' + M(C.orderTotal(old)) + ' — ' + C.payLabel(old) + '] ← [' + desc + ']', o.id);
    UI.cart = emptyCart();
    saveCart();
    closeModal();
    render();
    toast('سفارش #' + fa(o.no) + (o.status === 'open' ? ' باز ماند — ' : ' ثبت شد — ' + C.payLabel(o) + ' — ') + M(C.orderTotal(o)));
  }

  // ---------- پشتیبان ----------
  function backupPayload() {
    const u = me();
    return { app: 'sofrekhaneh', version: 1, exportedAt: now(), exportedBy: u ? u.name : '', settings, data: STORES.reduce((o, s) => { o[s] = D[s]; return o; }, {}) };
  }
  async function exportBackup(forceDownload) {
    const ts = now();
    const d = new Date(ts);
    const name = 'sofre-backup-' + fileStamp(C.dayKey(d)) + '-' + C.pad(d.getHours()) + C.pad(d.getMinutes()) + '.txt';
    const ok = await shareFiles([{ name, type: 'text/plain', text: JSON.stringify(backupPayload()) }], 'پشتیبان ' + settings.shopName, forceDownload);
    if (ok) {
      state.lastBackupAt = ts;
      await saveState();
      render();
    }
  }
  async function readBackupFile(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { data = null; }
    if (!data || data.app !== 'sofrekhaneh' || !data.data) return toast('این فایل، فایل پشتیبان این برنامه نیست', 'err');
    if (!settings) return applyImport(data); // گوشی تازه: مستقیم بازیابی
    showModal('importConfirm', { data });
  }
  async function applyImport(data) {
    let added = 0, updated = 0;
    for (const s of STORES) {
      const res = C.mergeRecords(D[s], data.data[s] || []);
      if (res.changed.length) await putMany(s, res.changed);
      D[s] = res.list;
      if (s !== 'log') { added += res.added; updated += res.updated; }
    }
    if (data.settings && (!settings || (data.settings.updatedAt || 0) > (settings.updatedAt || 0))) {
      await putMany('meta', [data.settings]);
      settings = data.settings;
    }
    await ensureCatalog();
    const fresh = !me();
    if (!fresh) await addLog('import', 'ادغام فایل پشتیبان' + (data.exportedBy ? ' (' + data.exportedBy + ')' : '') + ': ' + fa(added) + ' مورد جدید، ' + fa(updated) + ' مورد به‌روز');
    if (UI.user && !partnerById(UI.user)) { UI.user = null; LS.set('user', null); }
    closeModal();
    render();
    toast(fa(added) + ' مورد جدید و ' + fa(updated) + ' مورد به‌روز شد');
  }
  async function showPersist() {
    const el = $('#persist-st');
    if (!el) return;
    try {
      const p = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
      el.textContent = p ? 'ماندگار (مرورگر خودش پاکش نمی‌کنه)' : 'عادی — برنامه رو «نصب» کنید تا ماندگار بشه';
    } catch (e) { el.textContent = 'نامعلوم'; }
  }

  // ---------- ورودی‌ها ----------
  function pinInput(el) {
    const v = C.toEnDigits(el.value).replace(/\D/g, '').slice(0, 4);
    el.value = v;
    if (v.length < 4) return;
    const p = partnerById(UI.modal.id);
    if (p && v === String(p.pin)) {
      UI.user = p.id;
      LS.set('user', p.id);
      closeModal();
      render();
      toast('سلام ' + p.name + '!');
    } else {
      el.value = '';
      $('#pin-err').textContent = 'رمز اشتباهه';
    }
  }
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.classList.contains('money')) {
      const n = C.parseAmount(el.value);
      el.value = n ? M(n) : '';
    }
    if (el.dataset.su) {
      setPath(UI.su, el.dataset.su, el.value);
      if (/^partners\.\d\.name$/.test(el.dataset.su)) $('#su-holder').innerHTML = holderChips();
    }
    if (el.dataset.f && UI.form) UI.form[el.dataset.f] = el.classList.contains('money') ? C.parseAmount(el.value) : el.value;
    if (el.dataset.cf) {
      if (el.dataset.cf === 'discount') UI.cart.discount = C.parseAmount(el.value);
      else UI.cart.note = el.value;
      saveCart();
      const t = $('#co-totals');
      if (t) t.innerHTML = totalsHTML();
    }
    if (el.id === 'pin') pinInput(el);
    if (el.id === 'cr-q') { UI.creditQ = el.value; $('#cr-list').innerHTML = creditListHTML(); }
    if (el.id === 'cp-q' && UI.modal) { UI.modal.q = el.value; $('#cp-list').innerHTML = custPickListHTML(el.value); }
    if (el.id === 'log-q') {
      UI.logQ = el.value;
      const q = norm(el.value);
      $('#log-list').innerHTML = logListHTML(D.log.filter((l) => !q || norm(l.text).includes(q) || norm(l.byName).includes(q)).sort((a, b) => b.at - a.at).slice(0, 300));
    }
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const a = el.dataset.act;
    if (a === 'backdrop' && e.target !== el) return;
    const fn = ACT[a];
    if (!fn) return;
    e.preventDefault();
    Promise.resolve()
      .then(() => fn(el, e))
      .catch((err) => { console.error(err); toast('ذخیره نشد! ' + ((err && err.message) || err), 'err'); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && UI.modal) closeModal();
  });

  function applyTheme() {
    const t = LS.get('theme', 'auto');
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--header').trim() || '#14305a');
  }

  // ---------- شروع ----------
  async function init() {
    applyTheme();
    try {
      await loadAll();
    } catch (e) {
      $('#app').innerHTML = '<div class="gate"><h1>حافظه در دسترس نیست</h1><p class="sub">این مرورگر اجازه‌ی ذخیره‌ی اطلاعات نمی‌ده (شاید حالت ناشناس باشه). برنامه رو با Chrome معمولی باز کنید.</p></div>';
      return;
    }
    try { await ensureCatalog(); } catch (e) { /* منو بعداً دوباره بررسی می‌شود */ }
    if (UI.user && !partnerById(UI.user)) UI.user = null;
    if (UI.cart.editId) {
      const o = D.orders.find((x) => x.id === UI.cart.editId);
      if (!o || o.deleted) UI.cart = emptyCart();
    }
    render();
    // هر دقیقه سربرگ و «چند دقیقه پیش»ها به‌روز شود، مگر وقتی کاربر در حال تایپ است
    setInterval(() => {
      const a = document.activeElement;
      if (UI.tab === 'order' && !UI.modal && !(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) && settings && me()) render();
    }, 60000);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    // وقتی نسخه‌ی جدید برنامه دانلود شد، دکمه‌ی «به‌روزرسانی» نشان بده (بدون اینکه وسط کار صفحه عوض شود)
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !UI.updateReady) { UI.updateReady = true; if (settings && me() && UI.tab === 'order') render(); }
    });
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  window.__sofre = { D, UI, get settings() { return settings; } }; // برای عیب‌یابی
  init();
})();
