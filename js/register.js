/* 会計の画面（メニューを選んで、現金またはカードで会計する）。金額はすべて税込。 */
(function () {
  'use strict';
  var App = window.App, h = App.h, yen = App.yen;

  function newTicket() {
    return { items: [], staffId: '', customer: '', discountYen: 0, discountPct: 0, resvId: null };
  }
  App.ticket = newTicket();
  App.newTicket = newTicket;
  var catId = null;
  var pad = null; // 現金の預かり入力

  App.ticketTotals = function (t) {
    var subtotal = App.sum(t.items, function (i) { return i.price * i.qty; });
    var discount = t.discountPct ? Math.floor(subtotal * t.discountPct / 100) : Math.min(t.discountYen || 0, subtotal);
    return { subtotal: subtotal, discount: discount, total: subtotal - discount };
  };

  App.views.register = function (main) {
    var s = App.s, t = App.ticket;
    if (!catId || !s.cats.some(function (c) { return c.id === catId; })) catId = s.cats.length ? s.cats[0].id : null;
    var tot = App.ticketTotals(t);
    var staff = App.activeStaff();

    var cats = s.cats.map(function (c) {
      return '<button class="cat' + (c.id === catId ? ' on' : '') + '" data-act="reg-cat" data-id="' + h(c.id) + '">' + h(c.name) + '</button>';
    }).join('');
    var items = s.menu.filter(function (m) { return m.catId === catId; }).map(function (m) {
      return '<button class="menu-btn" data-act="reg-add" data-id="' + h(m.id) + '">' +
        '<span class="mn">' + h(m.name) + '</span><span class="mp">' + yen(m.price) + '</span></button>';
    }).join('');

    var lines = t.items.length ? t.items.map(function (i, idx) {
      return '<div class="tk-line"><div class="tl-name">' + h(i.name) + '<small>' + yen(i.price) + '</small></div>' +
        '<div class="qty"><button data-act="reg-qty" data-i="' + idx + '" data-d="-1" aria-label="減らす">−</button>' +
        '<b>' + i.qty + '</b><button data-act="reg-qty" data-i="' + idx + '" data-d="1" aria-label="増やす">＋</button></div>' +
        '<div class="tl-amt">' + yen(i.price * i.qty) + '</div></div>';
    }).join('') : '<p class="empty">左のメニューを押して追加します</p>';

    var staffChips = staff.map(function (st) {
      return '<button class="chip' + (t.staffId === st.id ? ' on' : '') + '" style="--c:' + h(st.color) + '" data-act="reg-staff" data-id="' + h(st.id) + '">' + h(st.name) + '</button>';
    }).join('');

    var discountLabel = t.discountPct ? '値引 ' + t.discountPct + '%' : '値引';
    var canPay = t.items.length > 0 && tot.total >= 0;

    main.innerHTML =
      '<div class="reg">' +
        '<section class="reg-menu">' +
          '<div class="cat-tabs">' + cats + '</div>' +
          '<div class="menu-grid">' + items +
            '<button class="menu-btn custom" data-act="reg-custom"><span class="mn">金額を入力</span><span class="mp">メニューにない会計</span></button>' +
          '</div>' +
        '</section>' +
        '<aside class="reg-ticket">' +
          (t.resvId ? '<div class="tk-from">予約からの会計</div>' : '') +
          '<input class="tk-customer" type="text" placeholder="お客様名（任意）" value="' + h(t.customer) + '" data-inp="reg-customer" autocomplete="off">' +
          '<div class="chips"><span class="chips-label">担当</span>' + staffChips + '</div>' +
          '<div class="tk-lines">' + lines + '</div>' +
          '<div class="tk-sum">' +
            '<div><span>小計</span><span>' + yen(tot.subtotal) + '</span></div>' +
            (tot.discount ? '<div class="disc"><span>' + h(discountLabel) + '</span><span>−' + yen(tot.discount) + '</span></div>' : '') +
            '<div class="total"><span>合計（税込）</span><span>' + yen(tot.total) + '</span></div>' +
          '</div>' +
          '<div class="tk-sub">' +
            '<button data-act="reg-discount"' + (t.items.length ? '' : ' disabled') + '>値引</button>' +
            '<button data-act="reg-clear"' + (t.items.length || t.customer ? '' : ' disabled') + '>クリア</button>' +
          '</div>' +
          '<div class="pay-btns">' +
            '<button class="pay cash" data-act="pay-cash"' + (canPay ? '' : ' disabled') + '>現金</button>' +
            (s.settings.recordCard ? '<button class="pay card" data-act="pay-card"' + (canPay ? '' : ' disabled') + '>カード<small>Square で決済</small></button>' : '') +
          '</div>' +
        '</aside>' +
      '</div>';
  };

  App.actions['reg-cat'] = function (el) { catId = el.dataset.id; App.render(); };
  App.actions['reg-add'] = function (el) {
    var m = App.menuById(el.dataset.id); if (!m) return;
    var t = App.ticket;
    var line = t.items.find(function (i) { return i.menuId === m.id && i.price === m.price; });
    if (line) line.qty += 1;
    else t.items.push({ menuId: m.id, catId: m.catId, name: m.name, price: m.price, qty: 1 });
    App.render();
  };
  App.actions['reg-qty'] = function (el) {
    var t = App.ticket, i = Number(el.dataset.i), line = t.items[i]; if (!line) return;
    line.qty += Number(el.dataset.d);
    if (line.qty <= 0) t.items.splice(i, 1);
    App.render();
  };
  App.actions['reg-staff'] = function (el) {
    App.ticket.staffId = App.ticket.staffId === el.dataset.id ? '' : el.dataset.id;
    App.render();
  };
  App.inputs['reg-customer'] = function (el) { App.ticket.customer = el.value; };
  App.actions['reg-clear'] = function () {
    App.confirm('入力中の会計を消します。', '消す', function () { App.ticket = newTicket(); App.render(); }, true);
  };

  /* メニューにない会計 */
  App.actions['reg-custom'] = function () {
    App.draft = { name: '', price: '' };
    App.modal(
      '<h2>金額を入力</h2>' +
      '<label>内容<input type="text" data-inp="draft" data-f="name" placeholder="その他" autocomplete="off"></label>' +
      '<label>金額（税込）<input type="text" inputmode="numeric" data-inp="draft" data-f="price" placeholder="0" autocomplete="off"></label>' +
      '<div class="sheet-btns"><button data-act="modal-close">やめる</button><button class="primary" data-act="reg-custom-ok">追加</button></div>');
  };
  App.actions['reg-custom-ok'] = function () {
    var price = App.int(App.draft.price);
    if (price <= 0) { App.toast('金額を入れてください', true); return; }
    App.ticket.items.push({ menuId: null, catId: null, name: (App.draft.name || '').trim() || 'その他', price: price, qty: 1 });
    App.closeModal(); App.render();
  };

  /* 値引 */
  App.actions['reg-discount'] = function () {
    var t = App.ticket;
    App.draft = { mode: t.discountPct ? 'pct' : 'yen', value: String(t.discountPct || t.discountYen || '') };
    drawDiscount();
  };
  function drawDiscount() {
    var d = App.draft;
    App.modal(
      '<h2>値引</h2>' +
      '<div class="seg"><button class="' + (d.mode === 'yen' ? 'on' : '') + '" data-act="disc-mode" data-m="yen">円で引く</button>' +
      '<button class="' + (d.mode === 'pct' ? 'on' : '') + '" data-act="disc-mode" data-m="pct">％で引く</button></div>' +
      '<label>' + (d.mode === 'yen' ? '値引額（円）' : '値引率（％）') +
      '<input type="text" inputmode="numeric" data-inp="draft" data-f="value" value="' + h(d.value) + '" autocomplete="off"></label>' +
      '<div class="sheet-btns"><button data-act="disc-none">値引なし</button><button class="primary" data-act="disc-ok">決定</button></div>');
  }
  App.actions['disc-mode'] = function (el) { App.draft.mode = el.dataset.m; App.draft.value = ''; drawDiscount(); };
  App.actions['disc-none'] = function () {
    App.ticket.discountYen = 0; App.ticket.discountPct = 0; App.closeModal(); App.render();
  };
  App.actions['disc-ok'] = function () {
    var v = App.int(App.draft.value), t = App.ticket;
    if (v < 0 || (App.draft.mode === 'pct' && v > 100)) { App.toast('値引の数字を確かめてください', true); return; }
    t.discountYen = App.draft.mode === 'yen' ? v : 0;
    t.discountPct = App.draft.mode === 'pct' ? v : 0;
    App.closeModal(); App.render();
  };

  /* 現金：預かり金を入れてお釣りを出す */
  App.actions['pay-cash'] = function () {
    pad = { total: App.ticketTotals(App.ticket).total, received: '' };
    drawPad();
  };
  function drawPad() {
    var received = App.int(pad.received), change = received - pad.total;
    var keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '00', '⌫'].map(function (k) {
      return '<button class="key" data-act="pad-key" data-k="' + k + '">' + k + '</button>';
    }).join('');
    var quick = [['ちょうど', 'exact'], ['¥1,000', '1000'], ['¥5,000', '5000'], ['¥10,000', '10000']].map(function (q) {
      return '<button data-act="pad-quick" data-v="' + q[1] + '">' + q[0] + '</button>';
    }).join('');
    App.modal(
      '<h2>現金でお会計</h2>' +
      '<div class="pad">' +
        '<div class="pad-info">' +
          '<div class="pi"><span>合計</span><b>' + yen(pad.total) + '</b></div>' +
          '<div class="pi"><span>お預かり</span><b class="recv">' + (pad.received === '' ? '—' : yen(received)) + '</b></div>' +
          '<div class="pi change' + (pad.received !== '' && change < 0 ? ' short' : '') + '"><span>' +
            (pad.received !== '' && change < 0 ? '不足' : 'お釣り') + '</span><b>' +
            (pad.received === '' ? '—' : yen(Math.abs(change))) + '</b></div>' +
          '<div class="quick">' + quick + '</div>' +
        '</div>' +
        '<div class="pad-keys">' + keys + '<button class="key clear" data-act="pad-key" data-k="C">クリア</button></div>' +
      '</div>' +
      '<div class="sheet-btns"><button data-act="modal-close">戻る</button>' +
      '<button class="primary big" data-act="pad-ok"' + (pad.received !== '' && change >= 0 ? '' : ' disabled') + '>会計を確定</button></div>',
      { wide: true });
  }
  App.actions['pad-key'] = function (el) {
    var k = el.dataset.k;
    if (k === 'C') pad.received = '';
    else if (k === '⌫') pad.received = pad.received.slice(0, -1);
    else if (pad.received.length < 8) pad.received = String(App.int(pad.received + k) || (k === '0' || k === '00' ? '0' : ''));
    drawPad();
  };
  App.actions['pad-quick'] = function (el) {
    var v = el.dataset.v;
    pad.received = v === 'exact' ? String(pad.total) : String(App.int(pad.received) + Number(v));
    drawPad();
  };
  App.actions['pad-ok'] = function () {
    var received = App.int(pad.received);
    if (pad.received === '' || received < pad.total) return;
    finalize('cash', received);
  };

  /* カード：Square の端末で決済したあとに記録だけ残す */
  App.actions['pay-card'] = function () {
    var total = App.ticketTotals(App.ticket).total;
    App.modal(
      '<h2>カードでお会計</h2>' +
      '<p class="big-amt">' + yen(total) + '</p>' +
      '<p class="note">Square の端末でこの金額を決済してから、「決済済みとして記録」を押してください。<br>このアプリは Square へ金額を送りません（記録だけ残します）。</p>' +
      '<div class="sheet-btns"><button data-act="modal-close">戻る</button>' +
      '<button class="primary big" data-act="pay-card-ok">決済済みとして記録</button></div>');
  };
  App.actions['pay-card-ok'] = function () { finalize('card', 0); };

  function finalize(pay, received) {
    var t = App.ticket, tot = App.ticketTotals(t), date = App.today();
    var sale = {
      id: App.uid(),
      no: App.salesOn(date).length + 1,
      date: date, time: App.nowTime(), ts: Date.now(),
      staffId: t.staffId, staffName: t.staffId ? App.staffName(t.staffId) : '',
      customer: t.customer.trim(),
      items: t.items.map(function (i) { return { menuId: i.menuId, catId: i.catId, name: i.name, price: i.price, qty: i.qty }; }),
      subtotal: tot.subtotal, discount: tot.discount,
      discountLabel: t.discountPct ? t.discountPct + '%' : '',
      total: tot.total, pay: pay,
      received: pay === 'cash' ? received : 0,
      change: pay === 'cash' ? received - tot.total : 0,
      voided: false, resvId: t.resvId || null
    };
    App.putRecord('sales', sale).then(function () {
      if (sale.resvId) {
        var r = App.s.reservations.find(function (x) { return x.id === sale.resvId; });
        if (r) { r.status = 'done'; r.saleId = sale.id; App.putRecord('reservations', r); }
      }
    });
    App.ticket = newTicket();
    App.render();
    App.modal(
      '<h2>お会計が済みました</h2>' +
      (pay === 'cash'
        ? '<p class="done-label">お釣り</p><p class="big-amt">' + yen(sale.change) + '</p>' +
          '<p class="note">合計 ' + yen(sale.total) + '　／　お預かり ' + yen(sale.received) + '</p>'
        : '<p class="done-label">カード（Square）</p><p class="big-amt">' + yen(sale.total) + '</p>') +
      '<div class="sheet-btns"><button class="primary big" data-act="modal-close">次のお客様へ</button></div>',
      { sticky: true });
  }
})();
