/* Raja Bakery – Dempster's order sheet (static web version).
   Mirrors the Odoo module bakery_dempsters_order: start from the last order,
   change only what differs, download the PDF. No prices, no server. */
(function () {
  'use strict';

  var STORE_KEY = 'raja_dempsters_orders_v1';
  var PICKUP_WEEKDAYS = [1, 2, 4, 5];                   // Mon, Tue, Thu, Fri (JS: Sunday = 0)
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var PDF_MARK = 'RAJAORDER1:';

  var byCode = {};
  window.PRODUCTS.forEach(function (p) { byCode[p.code] = p; });
  var usual = window.PRODUCTS.filter(function (p) { return p.regular != null; })
    .sort(function (a, b) { return a.regular - b.regular; });

  // ------------------------------------------------------------------ helpers
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function parseDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; }
  function fmtDate(d) { return d.toISOString().slice(0, 10); }
  function dayName(s) { var d = parseDate(s); return d ? DAY_NAMES[d.getUTCDay()] : ''; }
  function longName(s) {
    var d = parseDate(s);
    return d ? DAY_NAMES[d.getUTCDay()] + ' ' + MONTHS[d.getUTCMonth()] + ' ' + String(d.getUTCDate()).padStart(2, '0') + ', ' + d.getUTCFullYear() : 'New order';
  }
  // The order goes out the night before pick-up, and pick-ups are in Toronto,
  // so "today" is always Toronto's date, whatever country this is opened in.
  function torontoToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  // First pick-up day strictly AFTER the given date.
  function nextPickup(s) {
    var d = parseDate(s);
    do { d = new Date(d.getTime() + 86400000); } while (PICKUP_WEEKDAYS.indexOf(d.getUTCDay()) < 0);
    return fmtDate(d);
  }
  function describe(code) { var p = byCode[code]; return p ? (p.desc || p.name.toUpperCase()) : code; }
  function nameOf(code) { var p = byCode[code]; return p ? p.name : code; }
  function toInt(v) { var n = parseInt(String(v).replace(/[^\d]/g, ''), 10); return isNaN(n) ? 0 : n; }
  function trayWarn(line) { var t = (byCode[line.code] || {}).tray; return !!(t && line.qty > 0 && line.qty % t); }

  // ------------------------------------------------------------------ storage
  var orders = [];
  var nextId = 1;
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) { var data = JSON.parse(raw); orders = data.orders || []; nextId = data.nextId || 1; }
    } catch (e) { orders = []; }
    orders.forEach(function (o) { if (o.id >= nextId) nextId = o.id + 1; });
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ orders: orders, nextId: nextId })); }
    catch (e) { alert('Could not save on this device (storage is full or blocked). Download your PDFs to keep them.'); }
  }
  function byId(id) { return orders.filter(function (o) { return o.id === id; })[0]; }
  function liveOnDate(date, exceptId) {
    return orders.filter(function (o) { return o.date === date && o.state !== 'cancel' && o.id !== exceptId; })[0];
  }
  function lastOrder(exceptId) {
    return orders.filter(function (o) { return o.state !== 'cancel' && o.id !== exceptId; })
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id; })[0];
  }

  // ------------------------------------------------------- creating an order
  function makeLines(last) {
    var lastQty = {}, order = [];
    if (last) last.lines.forEach(function (l) { lastQty[l.code] = l.qty; order.push(l); });
    var lines = [], seq = 0;
    usual.forEach(function (p) {
      var q = lastQty[p.code] || 0;
      delete lastQty[p.code];
      seq += 10;
      lines.push({ code: p.code, qty: q, prev: q, seq: seq });
    });
    // Anything else that was ordered last time carries over.
    order.sort(function (a, b) { return a.seq - b.seq; }).forEach(function (l) {
      if (l.code in lastQty && l.qty > 0) { seq += 10; lines.push({ code: l.code, qty: l.qty, prev: l.qty, seq: seq }); }
    });
    return lines;
  }
  function newOrderFor(date) {
    var o = { id: nextId++, date: date, state: 'draft', orderedAt: null, note: '', lines: [] };
    o.lines = makeLines(lastOrder(o.id));
    orders.push(o);
    save();
    return o;
  }
  function openNextOrder() {
    var date = nextPickup(torontoToday());
    var existing = liveOnDate(date);
    showOrder((existing || newOrderFor(date)).id);
  }

  // --------------------------------------------------------------- list view
  var current = null;
  function showList() {
    current = null;
    $('viewList').classList.remove('hidden');
    $('viewOrder').classList.add('hidden');
    $('btnBack').classList.add('hidden');
    $('title').textContent = "Dempster's Orders";
    var next = nextPickup(torontoToday());
    $('nextHint').textContent = 'Next pick-up: ' + longName(next) +
      (liveOnDate(next) ? ' (already started – it will open)' : '') + '. Toronto time.';
    renderList();
  }
  function renderList() {
    var hide = $('hideCancelled').checked;
    var list = orders.filter(function (o) { return !(hide && o.state === 'cancel'); })
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id; });
    $('emptyList').classList.toggle('hidden', list.length > 0);
    $('orderList').innerHTML = list.map(function (o) {
      var units = o.lines.reduce(function (s, l) { return s + (l.qty > 0 ? l.qty : 0); }, 0);
      var label = { draft: 'Draft', ordered: 'Ordered', cancel: 'Cancelled' }[o.state];
      return '<div class="order-item" data-id="' + o.id + '"><div class="grow"><div class="title">' + esc(longName(o.date)) +
        '</div><div class="muted small">' + units.toLocaleString('en-US') + ' units</div></div>' +
        '<span class="badge ' + o.state + '">' + label + '</span></div>';
    }).join('');
  }

  // -------------------------------------------------------------- order view
  function showOrder(id) {
    current = byId(id);
    if (!current) return showList();
    $('viewList').classList.add('hidden');
    $('viewOrder').classList.remove('hidden');
    $('btnBack').classList.remove('hidden');
    $('pickupDate').value = current.date;
    $('note').value = current.note || '';
    renderOrder();
    window.scrollTo(0, 0);
  }
  function renderOrder() {
    var o = current;
    $('title').textContent = longName(o.date);
    $('pickupDay').textContent = dayName(o.date);
    var badge = $('stateBadge');
    badge.className = 'badge ' + o.state;
    badge.textContent = { draft: 'Draft', ordered: 'Ordered', cancel: 'Cancelled' }[o.state];
    $('btnOrdered').classList.toggle('hidden', o.state !== 'draft');
    $('btnDraft').classList.toggle('hidden', o.state === 'draft');
    $('btnCancel').classList.toggle('hidden', o.state === 'cancel');
    var rows = o.lines.slice().sort(function (a, b) { return a.seq - b.seq; });
    $('lines').innerHTML = rows.map(function (l) {
      var isUsual = usual.some(function (p) { return p.code === l.code; });
      return '<tr data-code="' + l.code + '">' +
        '<td class="item"><div class="code muted small">' + esc(l.code) + '</div>' + esc(nameOf(l.code)) + '</td>' +
        '<td class="num prev">' + l.prev.toLocaleString('en-US') + '</td>' +
        '<td class="num"><input class="qty" type="text" inputmode="numeric" pattern="[0-9]*" value="' + l.qty + '" aria-label="Units"></td>' +
        '<td>' + (isUsual ? '' : '<button class="x" title="Remove" data-remove="' + l.code + '">✕</button>') + '</td></tr>';
    }).join('');
    rows.forEach(function (l) { paintRow(l); });
    totals();
  }
  function rowFor(code) { return $('lines').querySelector('tr[data-code="' + code + '"]'); }
  function paintRow(l) {
    var tr = rowFor(l.code);
    if (!tr) return;
    tr.classList.toggle('changed', l.qty !== l.prev);
    tr.classList.toggle('zero', l.qty === 0);
    tr.classList.toggle('warn', trayWarn(l));
  }
  function totals() {
    var units = 0, warn = 0;
    current.lines.forEach(function (l) { if (l.qty > 0) { units += l.qty; if (trayWarn(l)) warn++; } });
    $('totalUnits').textContent = units.toLocaleString('en-US');
    var a = $('trayAlert');
    a.classList.toggle('hidden', !warn);
    a.textContent = warn + ' item(s) are not a whole number of trays (yellow rows). Just a heads-up, you can still order them.';
  }

  // ---------------------------------------------------------------------- PDF
  function buildPdf(o) {
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ unit: 'pt', format: 'letter' });
    var W = 612, H = 792, M = 54, TW = W - 2 * M;
    var cw = [Math.round(TW * 0.21), 0, Math.round(TW * 0.18)];
    cw[1] = TW - cw[0] - cw[2];
    var HEAD_H = 41, ROW_H = 33, BORDER = 217, PAD = 12;
    var lines = o.lines.filter(function (l) { return l.qty > 0; }).sort(function (a, b) { return a.seq - b.seq; });

    function title() {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.setTextColor(0);
      doc.text('Order', W / 2, 78, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
      doc.text('Product list and quantities', W / 2, 100, { align: 'center' });
    }
    function cell(x, y, w, h, fill) {
      if (fill != null) { doc.setFillColor(fill, fill, fill); doc.rect(x, y, w, h, 'F'); }
      doc.setDrawColor(BORDER); doc.setLineWidth(0.75); doc.rect(x, y, w, h, 'S');
    }
    function fit(text, maxW, size) {
      doc.setFontSize(size);
      while (doc.getTextWidth(text) > maxW && size > 6) { size -= 0.5; doc.setFontSize(size); }
    }
    function header(y) {
      var x = M, labels = ['ITEM CODE', 'PRODUCT DESCRIPTION', 'QUANTITY'];
      doc.setFont('helvetica', 'bold'); doc.setTextColor(0);
      labels.forEach(function (t, i) {
        cell(x, y, cw[i], HEAD_H, 230);
        doc.setFontSize(9);
        if (i === 2) doc.text(t, x + cw[i] / 2, y + HEAD_H / 2 + 3.2, { align: 'center' });
        else doc.text(t, x + PAD, y + HEAD_H / 2 + 3.2);
        x += cw[i];
      });
      return y + HEAD_H;
    }

    title();
    var y = header(122);
    lines.forEach(function (l, i) {
      if (y + ROW_H > H - 54) { doc.addPage(); y = header(M); }
      var x = M, fill = i % 2 ? 249 : 255;
      var vals = [l.code, describe(l.code), l.qty.toLocaleString('en-US')];
      doc.setFont('helvetica', 'normal'); doc.setTextColor(0);
      vals.forEach(function (t, k) {
        cell(x, y, cw[k], ROW_H, fill);
        fit(t, cw[k] - 2 * PAD, 9);
        if (k === 2) doc.text(t, x + cw[k] / 2, y + ROW_H / 2 + 3.2, { align: 'center' });
        else doc.text(t, x + PAD, y + ROW_H / 2 + 3.2);
        x += cw[k];
      });
      y += ROW_H;
    });

    // The order itself rides inside the PDF (invisible), so a saved PDF can rebuild it later.
    var payload = { v: 1, d: o.date, l: o.lines.map(function (l) { return [l.code, l.qty, l.prev, l.seq]; }), n: o.note || '' };
    var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    doc.setProperties({ title: 'Raja Bakery - ' + dayName(o.date) + ' order', subject: "Dempster's order for " + longName(o.date),
                        author: 'New Raja Bakery', keywords: PDF_MARK + b64 });
    return doc;
  }
  function pdfName(o) { return 'Raja Bakery - ' + dayName(o.date) + ' order.pdf'; }

  function downloadPdf() {
    if (!current.lines.some(function (l) { return l.qty > 0; })) { alert('Nothing to order: every quantity is 0.'); return; }
    buildPdf(current).save(pdfName(current));
  }
  function sharePdf() {
    var blob = buildPdf(current).output('blob');
    var file = new File([blob], pdfName(current), { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: pdfName(current) }).catch(function () {});
    else downloadPdf();
  }

  // ------------------------------------------------------------------- import
  function readPayloadFromPdf(buf) {
    var bytes = new Uint8Array(buf), s = '';
    for (var i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    var m = new RegExp(PDF_MARK + '([A-Za-z0-9+/=]+)').exec(s);
    if (!m) return null;
    try { return JSON.parse(decodeURIComponent(escape(atob(m[1])))); } catch (e) { return null; }
  }
  function addImported(p, stats) {
    if (!p || !p.d || !parseDate(p.d) || !Array.isArray(p.l)) { stats.bad++; return; }
    if (liveOnDate(p.d)) { stats.skipped++; return; }
    var lines = p.l.filter(function (r) { return byCode[String(r[0])]; })
      .map(function (r, i) { return { code: String(r[0]), qty: toInt(r[1]), prev: toInt(r[2]), seq: r[3] || (i + 1) * 10 }; });
    orders.push({ id: nextId++, date: p.d, state: 'ordered', orderedAt: null, note: p.n || '', lines: lines });
    stats.added++;
  }
  function importFiles(files) {
    var stats = { added: 0, skipped: 0, bad: 0 }, pending = files.length;
    if (!pending) return;
    function done() {
      if (--pending) return;
      save(); renderList();
      $('importMsg').textContent = stats.added + ' order(s) added' + (stats.skipped ? ', ' + stats.skipped + ' skipped (already in the list)' : '') +
        (stats.bad ? ', ' + stats.bad + ' file(s) had no order data (only PDFs made by this page can be imported)' : '') + '.';
    }
    Array.prototype.forEach.call(files, function (f) {
      var r = new FileReader();
      r.onerror = function () { stats.bad++; done(); };
      r.onload = function () {
        try {
          if (/\.json$/i.test(f.name)) {
            var data = JSON.parse(r.result);
            (data.orders || []).forEach(function (o) {
              if (!o.date || liveOnDate(o.date)) { stats.skipped++; return; }
              o.id = nextId++; orders.push(o); stats.added++;
            });
          } else addImported(readPayloadFromPdf(r.result), stats);
        } catch (e) { stats.bad++; }
        done();
      };
      if (/\.json$/i.test(f.name)) r.readAsText(f); else r.readAsArrayBuffer(f);
    });
  }
  function exportBackup() {
    var blob = new Blob([JSON.stringify({ orders: orders }, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Raja Bakery orders backup ' + torontoToday() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  // ---------------------------------------------------------- add other items
  function renderAddList() {
    var q = $('addSearch').value.trim().toLowerCase();
    var have = {};
    current.lines.forEach(function (l) { have[l.code] = 1; });
    var list = window.PRODUCTS.filter(function (p) {
      return !have[p.code] && (!q || p.code.indexOf(q) >= 0 || p.name.toLowerCase().indexOf(q) >= 0 || (p.desc || '').toLowerCase().indexOf(q) >= 0);
    });
    $('addList').innerHTML = list.length ? list.map(function (p) {
      return '<label class="pick"><input type="checkbox" value="' + p.code + '"><span><div>' + esc(p.name) +
        '</div><div class="muted small">' + esc(p.code) + ' · ' + esc(p.cat) + '</div></span></label>';
    }).join('') : '<div class="pick muted">Nothing found.</div>';
  }

  // ------------------------------------------------------------------- events
  function init() {
    load();
    $('btnNew').onclick = openNextOrder;
    $('btnBack').onclick = showList;
    $('hideCancelled').onchange = renderList;
    $('orderList').onclick = function (e) {
      var it = e.target.closest('.order-item');
      if (it) showOrder(+it.getAttribute('data-id'));
    };

    $('lines').addEventListener('input', function (e) {
      if (!e.target.classList.contains('qty')) return;
      var code = e.target.closest('tr').getAttribute('data-code');
      var l = current.lines.filter(function (x) { return x.code === code; })[0];
      l.qty = toInt(e.target.value);
      paintRow(l); totals(); save();
    });
    $('lines').addEventListener('focusin', function (e) { if (e.target.classList.contains('qty')) e.target.select(); });
    $('lines').addEventListener('change', function (e) {   // tidy what's shown, e.g. "" -> 0
      if (e.target.classList.contains('qty')) e.target.value = toInt(e.target.value);
    });
    $('lines').addEventListener('click', function (e) {
      var code = e.target.getAttribute && e.target.getAttribute('data-remove');
      if (!code) return;
      current.lines = current.lines.filter(function (l) { return l.code !== code; });
      save(); renderOrder();
    });

    $('pickupDate').onchange = function () {
      var v = $('pickupDate').value;
      if (!parseDate(v)) { $('pickupDate').value = current.date; return; }
      if (current.state !== 'cancel' && liveOnDate(v, current.id)) {
        alert('There is already an order for ' + longName(v) + '. Open that one, or cancel it first.');
        $('pickupDate').value = current.date; return;
      }
      if (PICKUP_WEEKDAYS.indexOf(parseDate(v).getUTCDay()) < 0 &&
          !confirm(dayName(v) + ' is not a usual pick-up day (Mon, Tue, Thu, Fri). Use it anyway?')) {
        $('pickupDate').value = current.date; return;
      }
      current.date = v; save(); renderOrder();
    };
    $('note').oninput = function () { current.note = $('note').value; save(); };

    $('btnPdf').onclick = downloadPdf;
    if (navigator.canShare) $('btnShare').classList.remove('hidden');
    $('btnShare').onclick = sharePdf;
    $('btnOrdered').onclick = function () {
      if (!current.lines.some(function (l) { return l.qty > 0; })) { alert('Nothing to order: every quantity is 0.'); return; }
      if (!confirm("Use this once the PDF has been sent to Dempster's. Mark the order as ordered?")) return;
      current.state = 'ordered'; current.orderedAt = new Date().toISOString(); save(); renderOrder();
    };
    $('btnDraft').onclick = function () {
      if (current.state === 'cancel' && liveOnDate(current.date, current.id)) {
        alert('There is already an order for ' + longName(current.date) + '. Cancel or change that one first.'); return;
      }
      current.state = 'draft'; save(); renderOrder();
    };
    $('btnCancel').onclick = function () {
      if (!confirm('Cancel this order?')) return;
      current.state = 'cancel'; save(); renderOrder();
    };

    var dlg = $('dlgAdd');
    $('btnAdd').onclick = function () { $('addSearch').value = ''; renderAddList(); dlg.showModal(); };
    $('addSearch').oninput = renderAddList;
    $('addClose').onclick = function () { dlg.close(); };
    $('addConfirm').onclick = function () {
      var picked = Array.prototype.map.call($('addList').querySelectorAll('input:checked'), function (i) { return i.value; });
      var seq = current.lines.reduce(function (m, l) { return Math.max(m, l.seq); }, 0);
      picked.forEach(function (code) { seq += 10; current.lines.push({ code: code, qty: 0, prev: 0, seq: seq }); });
      save(); dlg.close(); renderOrder();
    };

    $('fileImport').onchange = function (e) { importFiles(e.target.files); e.target.value = ''; };
    $('btnExport').onclick = exportBackup;
    showList();
  }
  window.__app = { nextPickup: nextPickup, buildPdf: buildPdf };   // handy for testing
  init();
})();
