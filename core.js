/* سفره‌خانه — منطق اصلی برنامه (تاریخ، گزارش، تسویه).
   به صفحه وابسته نیست؛ هم در مرورگر (window.Core) و هم در Node کار می‌کند. */
(function (root, factory) {
  const C = factory();
  if (typeof module === 'object' && module.exports) module.exports = C;
  else root.Core = C;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_CUTOFF = 6; // سفارش‌های قبل از این ساعت، جزو روز کاری قبل حساب می‌شوند
  const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  const WEEKDAYS = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']; // بر اساس getDay()
  const METHOD_LABEL = { cash: 'نقد', card: 'کارت' };
  const STATUS_LABEL = { open: 'باز', paid: 'پرداخت‌شده', credit: 'نسیه' };
  const EXPENSE_CATS = ['مواد اولیه', 'تنباکو و زغال', 'چای و نوشیدنی', 'قبض', 'اجاره', 'حقوق', 'تعمیرات', 'سایر'];
  const FUND = 'fund'; // پرداخت از صندوق مجموعه

  // ---------- دسته‌ها و منوی پیش‌فرض ----------
  const CATEGORIES = [
    { id: 'hookah', label: 'قلیان' },
    { id: 'food', label: 'غذا' },
    { id: 'drink', label: 'نوشیدنی' },
    { id: 'other', label: 'سایر' },
  ];
  const CAT_ORDER = { hookah: 0, food: 1, drink: 2, other: 3 };
  const catLabel = (id) => (CATEGORIES.find((c) => c.id === id) || CATEGORIES[3]).label;
  // شناسه‌ها ثابت‌اند تا روی همه‌ی گوشی‌ها یکی باشند و موقع ادغام فایل تکراری نشوند
  const DEFAULT_PRODUCTS = [
    ['d-h-dosib-nakhl', 'دوسیب نخل', 'hookah'],
    ['d-h-dosib-fakher', 'دوسیب فاخر', 'hookah'],
    ['d-h-dosib-nana', 'دوسیب نعنا', 'hookah'],
    ['d-h-porteghal-nana', 'پرتقال نعنا', 'hookah'],
    ['d-h-adams-nana', 'آدامس نعنا', 'hookah'],
    ['d-h-limo-nana', 'لیمو نعنا', 'hookah'],
    ['d-h-hendevane-nana', 'هندوانه نعنا', 'hookah'],
    ['d-h-angur-nana', 'انگور نعنا', 'hookah'],
    ['d-h-blueberry', 'بلوبری', 'hookah'],
    ['d-h-albalu', 'آلبالو', 'hookah'],
    ['d-h-holu', 'هلو', 'hookah'],
    ['d-h-talebi', 'طالبی', 'hookah'],
    ['d-h-toot-farangi', 'توت‌فرنگی', 'hookah'],
    ['d-h-love66', 'لاو ۶۶', 'hookah'],
    ['d-h-nana', 'نعنا', 'hookah'],
    ['d-f-omlet', 'املت', 'food'],
    ['d-d-chai', 'چای', 'drink'],
  ].map(([id, name, category], i) => ({ id, name, category, sort: i }));
  function guessCategory(name) {
    const n = String(name || '');
    if (/قلیان|قلیون|دوسیب|نعنا|آدامس|لاو|بلوبری|آلبالو|طالبی|هلو|توت/.test(n)) return 'hookah';
    if (/چای|چایی|قهوه|دمنوش|نوشابه|شربت|دوغ|آب|نسکافه|شیر/.test(n)) return 'drink';
    return 'food';
  }

  // ---------- اعداد ----------
  const pad = (n) => String(n).padStart(2, '0');
  const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const fa = (s) => String(s).replace(/[0-9]/g, (d) => FA_DIGITS[d]);
  function toEnDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
      .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
  }
  function parseAmount(s) {
    if (typeof s === 'number') return isFinite(s) ? Math.round(s) : 0;
    const t = toEnDigits(s).replace(/[^0-9]/g, '');
    return t ? Number(t) : 0;
  }
  function groupDigits(n) {
    return String(Math.abs(Math.round(n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  // نمایش مبلغ با رقم فارسی: ۱٬۲۵۰٬۰۰۰
  function money(n) {
    const s = fa(groupDigits(n).replace(/,/g, '٬'));
    return (n < 0 ? '−' : '') + s;
  }
  // درصد با یک رقم اعشار: ۳۳٫۳
  const pct = (x) => fa(String(Math.round((x || 0) * 10) / 10).replace('.', '٫'));

  // ---------- تاریخ ----------
  function dayKey(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function businessDay(ts, cutoff) {
    const c = cutoff == null || isNaN(cutoff) ? DEFAULT_CUTOFF : Number(cutoff);
    return dayKey(new Date(ts - c * 3600000));
  }
  function keyToDate(k) {
    const p = k.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2], 12);
  }
  function addDays(k, n) {
    const d = keyToDate(k);
    d.setDate(d.getDate() + n);
    return dayKey(d);
  }
  // تبدیل میلادی به شمسی (الگوریتم jdf)
  function g2j(gy, gm, gd) {
    const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    const gy2 = gm > 2 ? gy + 1 : gy;
    let days = 355666 + 365 * gy + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) +
      Math.floor((gy2 + 399) / 400) + gd + gdm[gm - 1];
    let jy = -1595 + 33 * Math.floor(days / 12053);
    days %= 12053;
    jy += 4 * Math.floor(days / 1461);
    days %= 1461;
    if (days > 365) {
      jy += Math.floor((days - 1) / 365);
      days = (days - 1) % 365;
    }
    let jm, jd;
    if (days < 186) { jm = 1 + Math.floor(days / 31); jd = 1 + (days % 31); }
    else { jm = 7 + Math.floor((days - 186) / 30); jd = 1 + ((days - 186) % 30); }
    return { y: jy, m: jm, d: jd };
  }
  const jcache = new Map();
  function jalali(k) {
    let r = jcache.get(k);
    if (!r) {
      const p = k.split('-');
      r = g2j(+p[0], +p[1], +p[2]);
      jcache.set(k, r);
    }
    return r;
  }
  function fmtDay(k, withWeekday) {
    const j = jalali(k);
    const wd = withWeekday === false ? '' : WEEKDAYS[keyToDate(k).getDay()] + ' ';
    return wd + fa(j.d) + ' ' + MONTHS[j.m - 1] + ' ' + fa(j.y);
  }
  function fmtDayShort(k) {
    const j = jalali(k);
    return fa(j.y + '/' + pad(j.m) + '/' + pad(j.d));
  }
  function jalaliStr(k) {
    const j = jalali(k);
    return j.y + '/' + pad(j.m) + '/' + pad(j.d);
  }
  function monthKey(k) {
    const j = jalali(k);
    return j.y + '-' + pad(j.m);
  }
  function fmtMonth(mk) {
    const p = mk.split('-');
    return MONTHS[+p[1] - 1] + ' ' + fa(p[0]);
  }
  function shiftMonth(mk, n) {
    let [y, m] = mk.split('-').map(Number);
    m += n;
    while (m > 12) { m -= 12; y++; }
    while (m < 1) { m += 12; y--; }
    return y + '-' + pad(m);
  }
  function fmtTime(ts) {
    const d = new Date(ts);
    return fa(pad(d.getHours()) + ':' + pad(d.getMinutes()));
  }
  function fmtDateTime(ts, cutoff) {
    return fmtDayShort(dayKey(new Date(ts))) + ' ' + fmtTime(ts);
  }

  // ---------- سفارش ----------
  const sumBy = (arr, f) => arr.reduce((s, x) => s + (f(x) || 0), 0);
  const orderSubtotal = (o) => sumBy(o.items || [], (i) => i.price * i.qty);
  const orderTotal = (o) => Math.max(0, orderSubtotal(o) - (o.discount || 0));
  function itemsSummary(o) {
    return (o.items || []).map((i) => i.name + (i.qty > 1 ? '×' + fa(i.qty) : '')).join('، ');
  }
  function payLabel(o) {
    if (o.status === 'open') return 'باز';
    if (o.status === 'credit') return 'نسیه';
    return METHOD_LABEL[o.method] || 'نقد';
  }

  // ---------- مشتری‌های نسیه ----------
  function customerBalances(db) {
    const map = {};
    for (const c of db.customers) map[c.id] = { customer: c, credit: 0, paid: 0, balance: 0, last: c.createdAt || 0 };
    for (const o of db.orders) {
      if (o.deleted || o.status !== 'credit' || !map[o.customerId]) continue;
      const m = map[o.customerId];
      m.credit += orderTotal(o);
      m.last = Math.max(m.last, o.createdAt);
    }
    for (const p of db.payments) {
      if (p.deleted || !map[p.customerId]) continue;
      const m = map[p.customerId];
      m.paid += p.amount;
      m.last = Math.max(m.last, p.createdAt);
    }
    for (const id in map) map[id].balance = map[id].credit - map[id].paid;
    return map;
  }
  function totalOutstanding(db) {
    return sumBy(Object.values(customerBalances(db)), (b) => Math.max(0, b.balance));
  }

  // ---------- گزارش ----------
  function periodReport(db, inPeriod) {
    const pcat = {};
    for (const p of db.products || []) pcat[p.id] = p.category;
    const catOf = (it) => it.cat || pcat[it.pid] || guessCategory(it.name);
    const all = db.orders.filter((o) => inPeriod(o.businessDay));
    const live = all.filter((o) => !o.deleted);
    const closed = live.filter((o) => o.status !== 'open');
    const open = live.filter((o) => o.status === 'open');
    const r = {
      count: 0, sales: 0, cash: 0, card: 0, credit: 0, discount: 0,
      items: {}, byUser: {}, byCat: {},
      orders: live, open, openCount: open.length, openAmount: sumBy(open, orderTotal),
      deletedCount: all.length - live.length,
    };
    for (const o of closed) {
      const t = orderTotal(o);
      r.count++;
      r.sales += t;
      r.discount += o.discount || 0;
      if (o.status === 'credit') r.credit += t;
      else if (o.method === 'card') r.card += t;
      else r.cash += t;
      for (const it of o.items || []) {
        const k = it.pid || it.name;
        const cur = r.items[k] || (r.items[k] = { name: it.name, qty: 0, amount: 0 });
        cur.qty += it.qty;
        cur.amount += it.qty * it.price;
        const cid = catOf(it);
        const cc = r.byCat[cid] || (r.byCat[cid] = { id: cid, label: catLabel(cid), qty: 0, amount: 0 });
        cc.qty += it.qty;
        cc.amount += it.qty * it.price;
      }
      const u = r.byUser[o.by] || (r.byUser[o.by] = { id: o.by, name: o.byName, count: 0, amount: 0 });
      u.count++;
      u.amount += t;
    }
    const pays = db.payments.filter((p) => !p.deleted && inPeriod(p.businessDay));
    r.collected = {
      list: pays,
      total: sumBy(pays, (p) => p.amount),
      cash: sumBy(pays.filter((p) => p.method !== 'card'), (p) => p.amount),
      card: sumBy(pays.filter((p) => p.method === 'card'), (p) => p.amount),
    };
    const ex = db.expenses.filter((e) => !e.deleted && inPeriod(e.businessDay));
    const exps = ex.filter((e) => e.kind !== 'withdrawal');
    const wds = ex.filter((e) => e.kind === 'withdrawal');
    r.expense = { list: exps, total: sumBy(exps, (e) => e.amount), fund: 0, personal: {}, byCat: {} };
    for (const e of exps) {
      if (e.paidBy === FUND) r.expense.fund += e.amount;
      else r.expense.personal[e.paidBy] = (r.expense.personal[e.paidBy] || 0) + e.amount;
      const cat = e.category || 'سایر';
      r.expense.byCat[cat] = (r.expense.byCat[cat] || 0) + e.amount;
    }
    r.withdraw = { list: wds, total: sumBy(wds, (e) => e.amount), byPartner: {} };
    for (const w of wds) r.withdraw.byPartner[w.partnerId] = (r.withdraw.byPartner[w.partnerId] || 0) + w.amount;
    r.received = r.cash + r.card + r.collected.total; // پولی که واقعاً دریافت شده
    r.fundNet = r.received - r.expense.fund - r.withdraw.total; // تغییر موجودی صندوق
    return r;
  }

  function dailyReport(db, day) {
    const r = periodReport(db, (d) => d === day);
    r.day = day;
    return r;
  }

  // تسویه ماهانه: سود = پول دریافتی − همه‌ی خرج‌ها؛ هر شریک به اندازه‌ی سهمش از سود
  // + خرج‌هایی که از جیب داده − برداشت‌هایش طلب دارد. جمع طلب‌ها = مانده‌ی صندوق.
  function settlement(partners, rep) {
    const shareSum = sumBy(partners, (p) => Number(p.share) || 0) || partners.length || 1;
    const personalTotal = sumBy(Object.values(rep.expense.personal), (x) => x);
    const profit = rep.received - rep.expense.total;
    const rows = partners.map((p) => {
      const sharePct = ((Number(p.share) || (shareSum === partners.length ? 1 : 0)) / shareSum) * 100;
      const shareAmt = Math.round((profit * sharePct) / 100);
      const paid = rep.expense.personal[p.id] || 0;
      const took = rep.withdraw.byPartner[p.id] || 0;
      return { id: p.id, name: p.name, sharePct, shareAmt, paid, took, due: shareAmt + paid - took };
    });
    // گرد کردن ممکن است چند تومان اختلاف بسازد؛ آن را به اولین ردیف می‌دهیم تا جمع دقیق بماند
    const fundBalance = rep.received - rep.expense.fund - rep.withdraw.total;
    const diff = fundBalance - sumBy(rows, (r) => r.due);
    if (rows.length && diff) { rows[0].shareAmt += diff; rows[0].due += diff; }
    return { profit, personalTotal, fundBalance, rows };
  }

  function monthlyReport(db, mk, partners) {
    const r = periodReport(db, (d) => !!d && monthKey(d) === mk);
    r.month = mk;
    const days = {};
    const touch = (d) => days[d] || (days[d] = { day: d, sales: 0, received: 0, expense: 0, count: 0 });
    for (const o of r.orders) {
      if (o.status === 'open') continue;
      const x = touch(o.businessDay);
      const t = orderTotal(o);
      x.sales += t;
      x.count++;
      if (o.status !== 'credit') x.received += t;
    }
    for (const p of r.collected.list) touch(p.businessDay).received += p.amount;
    for (const e of r.expense.list) touch(e.businessDay).expense += e.amount;
    r.perDay = Object.values(days).sort((a, b) => (a.day < b.day ? -1 : 1));
    r.settle = settlement(partners || [], r);
    return r;
  }

  // متن تسویه به زبان ساده: چه کسی به چه کسی چقدر بدهد
  function settlementLines(st, holderId, nameOf) {
    const lines = [];
    const holder = nameOf(holderId) || 'صندوق‌دار';
    for (const row of st.rows) {
      if (row.id === holderId) continue;
      if (row.due > 0) lines.push(holder + ' باید ' + money(row.due) + ' تومان به ' + row.name + ' بدهد.');
      else if (row.due < 0) lines.push(row.name + ' باید ' + money(-row.due) + ' تومان به ' + holder + ' (صندوق) بدهد.');
      else lines.push(row.name + ' حسابش صاف است.');
    }
    const own = st.rows.find((r) => r.id === holderId);
    if (own) {
      if (own.due >= 0) lines.push('سهم خود ' + holder + ': ' + money(own.due) + ' تومان (پیش خودش می‌ماند).');
      else lines.push(holder + ' ' + money(-own.due) + ' تومان بیشتر از سهمش برداشته و باید از جیب جبران کند.');
    }
    return lines;
  }

  // ---------- متن گزارش برای ارسال ----------
  const LINE = '━━━━━━━━━━━━';
  function catLines(r) {
    return Object.values(r.byCat)
      .sort((a, b) => (CAT_ORDER[a.id] ?? 9) - (CAT_ORDER[b.id] ?? 9))
      .map((c) => '• ' + c.label + ': ' + fa(c.qty) + ' عدد — ' + money(c.amount));
  }
  function itemLines(r) {
    return Object.values(r.items)
      .sort((a, b) => b.amount - a.amount)
      .map((i) => '• ' + i.name + ': ' + fa(i.qty) + ' عدد — ' + money(i.amount));
  }
  function userLines(r, nameOf) {
    return Object.values(r.byUser)
      .sort((a, b) => b.amount - a.amount)
      .map((u) => '• ' + (nameOf(u.id) || u.name || '؟') + ': ' + fa(u.count) + ' سفارش — ' + money(u.amount));
  }
  function moneyBlock(r) {
    const L = [];
    L.push('💰 فروش کل: ' + money(r.sales) + ' تومان (' + fa(r.count) + ' سفارش)');
    L.push('   نقد: ' + money(r.cash));
    L.push('   کارت: ' + money(r.card));
    L.push('   نسیه: ' + money(r.credit));
    if (r.discount) L.push('   تخفیف داده‌شده: ' + money(r.discount));
    if (r.collected.total) L.push('📥 دریافت از نسیه‌های قبلی: ' + money(r.collected.total));
    L.push('✅ جمع پول دریافتی: ' + money(r.received) + ' تومان');
    return L;
  }
  function expenseBlock(r, nameOf) {
    const L = [];
    if (r.expense.total) {
      L.push('🧾 خرج‌ها: ' + money(r.expense.total) + ' (از صندوق: ' + money(r.expense.fund) + ')');
    }
    if (r.withdraw.total) L.push('💸 برداشت شرکا: ' + money(r.withdraw.total));
    return L;
  }
  function dailyText(db, r, ctx) {
    const nameOf = ctx.nameOf;
    const L = ['📋 گزارش روز ' + (ctx.shopName || ''), fmtDay(r.day), LINE];
    L.push(...moneyBlock(r));
    const eb = expenseBlock(r, nameOf);
    if (eb.length) {
      L.push(...eb);
      for (const e of r.expense.list) {
        L.push('   - ' + (e.desc || e.category) + ': ' + money(e.amount) + ' (' + (e.paidBy === FUND ? 'از صندوق' : 'جیب ' + nameOf(e.paidBy)) + ')');
      }
      for (const w of r.withdraw.list) L.push('   - برداشت ' + nameOf(w.partnerId) + ': ' + money(w.amount));
    }
    const cl = catLines(r);
    if (cl.length > 1) L.push(LINE, 'به تفکیک دسته:', ...cl);
    const il = itemLines(r);
    if (il.length) L.push(LINE, 'اقلام فروخته‌شده:', ...il);
    const ul = userLines(r, nameOf);
    if (ul.length) L.push(LINE, 'ثبت‌کننده‌ها:', ...ul);
    L.push(LINE);
    if (r.openCount) L.push('⚠️ سفارش باز (هنوز حساب نشده): ' + fa(r.openCount) + ' — ' + money(r.openAmount));
    if (r.deletedCount) L.push('🗑 سفارش حذف‌شده: ' + fa(r.deletedCount));
    L.push('📌 کل طلب نسیه تا الان: ' + money(totalOutstanding(db)) + ' تومان');
    return L.join('\n');
  }
  function monthlyText(db, r, ctx) {
    const nameOf = ctx.nameOf;
    const L = ['📊 گزارش ماه ' + fmtMonth(r.month) + ' — ' + (ctx.shopName || ''), LINE];
    L.push(...moneyBlock(r));
    L.push('🧾 خرج کل: ' + money(r.expense.total) + ' تومان');
    for (const [cat, amt] of Object.entries(r.expense.byCat).sort((a, b) => b[1] - a[1])) L.push('   ' + cat + ': ' + money(amt));
    L.push('📈 سود: ' + money(r.settle.profit) + ' تومان');
    L.push(LINE, 'حساب شرکا (سود مساوی تقسیم می‌شه):');
    for (const row of r.settle.rows) {
      L.push('• ' + row.name + ': سهم سود ' + money(row.shareAmt) +
        (row.paid ? ' + خرج از جیب ' + money(row.paid) : '') +
        (row.took ? ' − برداشت ' + money(row.took) : '') + ' = ' + money(row.due));
    }
    L.push('مانده صندوق (دست ' + (nameOf(ctx.cashHolder) || 'صندوق‌دار') + '): ' + money(r.settle.fundBalance));
    L.push(LINE, 'تسویه:', ...settlementLines(r.settle, ctx.cashHolder, nameOf));
    const cl = catLines(r);
    if (cl.length) L.push(LINE, 'به تفکیک دسته:', ...cl);
    const il = itemLines(r);
    if (il.length) L.push(LINE, 'اقلام فروخته‌شده:', ...il);
    L.push(LINE, '📌 کل طلب نسیه تا الان: ' + money(totalOutstanding(db)) + ' تومان');
    return L.join('\n');
  }

  // ---------- خروجی اکسل (CSV) ----------
  function csv(rows) {
    return '﻿' + rows.map((r) => r.map((v) => {
      v = v == null ? '' : String(v);
      return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(',')).join('\r\n');
  }
  function ordersCSV(db, inPeriod, nameOf) {
    const rows = [['تاریخ', 'ساعت', 'شماره', 'اقلام', 'جمع', 'تخفیف', 'مبلغ نهایی', 'وضعیت', 'مشتری/میز', 'ثبت‌کننده', 'حذف‌شده']];
    const list = db.orders.filter((o) => inPeriod(o.businessDay)).sort((a, b) => a.createdAt - b.createdAt);
    for (const o of list) {
      const d = new Date(o.createdAt);
      rows.push([
        jalaliStr(o.businessDay), pad(d.getHours()) + ':' + pad(d.getMinutes()), o.no,
        (o.items || []).map((i) => i.name + ' x' + i.qty).join(' + '),
        orderSubtotal(o), o.discount || 0, orderTotal(o), payLabel(o),
        o.customerName || o.note || '', nameOf(o.by) || o.byName || '', o.deleted ? 'بله' : '',
      ]);
    }
    return csv(rows);
  }
  function expensesCSV(db, inPeriod, nameOf) {
    const rows = [['تاریخ', 'نوع', 'دسته', 'شرح', 'مبلغ', 'پرداخت از / شریک', 'ثبت‌کننده', 'حذف‌شده']];
    const list = db.expenses.filter((e) => inPeriod(e.businessDay)).sort((a, b) => (a.businessDay < b.businessDay ? -1 : a.businessDay > b.businessDay ? 1 : a.createdAt - b.createdAt));
    for (const e of list) {
      const w = e.kind === 'withdrawal';
      rows.push([
        jalaliStr(e.businessDay), w ? 'برداشت شریک' : 'خرج', w ? '' : e.category || '', e.desc || '', e.amount,
        w ? nameOf(e.partnerId) : e.paidBy === FUND ? 'صندوق مجموعه' : nameOf(e.paidBy),
        nameOf(e.by) || e.byName || '', e.deleted ? 'بله' : '',
      ]);
    }
    return csv(rows);
  }

  // ---------- ادغام پشتیبان ----------
  // رکورد با شناسه‌ی یکسان: نسخه‌ای که دیرتر ویرایش شده می‌ماند
  function mergeRecords(local, incoming) {
    const map = new Map(local.map((r) => [r.id, r]));
    let added = 0, updated = 0;
    const changed = [];
    for (const r of incoming || []) {
      if (!r || !r.id) continue;
      const cur = map.get(r.id);
      if (!cur) { map.set(r.id, r); added++; changed.push(r); }
      else if ((r.updatedAt || 0) > (cur.updatedAt || 0)) { map.set(r.id, r); updated++; changed.push(r); }
    }
    return { list: [...map.values()], added, updated, changed };
  }

  return {
    DEFAULT_CUTOFF, MONTHS, WEEKDAYS, METHOD_LABEL, STATUS_LABEL, EXPENSE_CATS, FUND,
    CATEGORIES, CAT_ORDER, catLabel, DEFAULT_PRODUCTS, guessCategory,
    pad, fa, toEnDigits, parseAmount, money, pct, groupDigits,
    dayKey, businessDay, keyToDate, addDays, g2j, jalali, fmtDay, fmtDayShort, jalaliStr,
    monthKey, fmtMonth, shiftMonth, fmtTime, fmtDateTime,
    sumBy, orderSubtotal, orderTotal, itemsSummary, payLabel,
    customerBalances, totalOutstanding,
    periodReport, dailyReport, monthlyReport, settlement, settlementLines,
    dailyText, monthlyText, csv, ordersCSV, expensesCSV, mergeRecords,
  };
});
