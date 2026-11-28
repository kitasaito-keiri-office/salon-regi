/* レジ締め（釣銭準備金＋現金売上＋入金−出金 と、実際に数えた現金を比べる）。 */
(function () {
  'use strict';
  var App = window.App, h = App.h, yen = App.yen;
  var DENOMS = [10000, 5000, 1000, 500, 100, 50, 10, 5, 1];
  var date = null, form = null;

  function movesOn(d) {
    return App.s.cashMoves.filter(function (m) { return m.date === d; }).sort(function (a, b) { return a.ts - b.ts; });
  }
  function loadForm() {
    var saved = App.s.closings.find(function (c) { return c.id === date; });
    form = saved
      ? { float: String(saved.float), counts: Object.assign({}, saved.counts), memo: saved.memo || '', closedAt: saved.closedAt }
      : { float: String(App.s.settings.floatDefault), counts: {}, memo: '', closedAt: null };
  }
  function calc() {
    var cashSales = App.sum(App.salesOn(date), function (x) { return !x.voided && x.pay === 'cash' ? x.total : 0; });
    var moves = movesOn(date);
    var cashIn = App.sum(moves, function (m) { return m.type === 'in' ? m.amount : 0; });
    var cashOut = App.sum(moves, function (m) { return m.type === 'out' ? m.amount : 0; });
    var float = App.int(form.float);
    var counted = App.sum(DENOMS, function (d) { return d * App.int(form.counts[d] || 0); });
    var expected = float + cashSales + cashIn - cashOut;
    var any = DENOMS.some(function (d) { return App.int(form.counts[d] || 0) > 0; });
    return { cashSales: cashSales, cashIn: cashIn, cashOut: cashOut, float: float, counted: counted, expected: expected, diff: counted - expected, any: any, moves: moves };
  }
  function diffText(c) {
    if (!c.any) return '—';
    return c.diff === 0 ? '一致' : (c.diff > 0 ? '+' : '−') + yen(Math.abs(c.diff));
  }

  App.views.closing = function (main) {
    if (!date) date = App.today();
    if (!form) loadForm();
    var c = calc();
    var moves = c.moves.map(function (m) {
      return '<tr><td>' + h(m.time) + '</td><td>' + (m.type === 'in' ? '入金' : '出金') + '</td><td>' + h(m.note || '') + '</td>' +
        '<td class="r">' + (m.type === 'in' ? '+' : '−') + yen(m.amount) + '</td>' +
        '<td class="r"><button class="link" data-act="cl-move-del" data-id="' + h(m.id) + '">消す</button></td></tr>';
    }).join('');
    var denoms = DENOMS.map(function (d) {
      var n = App.int(form.counts[d] || 0);
      return '<div class="denom"><span>' + d.toLocaleString('ja-JP') + '円</span>' +
        '<input type="text" inputmode="numeric" value="' + (n || '') + '" placeholder="0" data-inp="cl-count" data-d="' + d + '" aria-label="' + d + '円の枚数">' +
        '<span class="unit">枚</span><b data-sub="' + d + '">' + yen(d * n) + '</b></div>';
    }).join('');

    main.innerHTML = '<div class="page">' +
      '<div class="toolbar">' +
        '<button data-act="cl-move" data-d="-1">‹ 前日</button>' +
        '<button data-act="cl-today"' + (date === App.today() ? ' disabled' : '') + '>今日</button>' +
        '<button data-act="cl-move" data-d="1">翌日 ›</button>' +
        '<input type="date" value="' + date + '" data-chg="cl-date" aria-label="日付">' +
        '<strong class="tb-title">' + App.dateLabel(date) + '</strong>' +
        (form.closedAt ? '<span class="tag done">締め済み</span>' : '') +
      '</div>' +
      '<div class="cl">' +
        '<section class="card"><h3>あるはずの現金</h3>' +
          '<div class="kv"><span>釣銭準備金</span><input class="num" type="text" inputmode="numeric" value="' + h(form.float) + '" data-inp="cl-float" aria-label="釣銭準備金"></div>' +
          '<div class="kv"><span>現金売上</span><b>' + yen(c.cashSales) + '</b></div>' +
          '<div class="kv"><span>入金</span><b>+' + yen(c.cashIn) + '</b></div>' +
          '<div class="kv"><span>出金</span><b>−' + yen(c.cashOut) + '</b></div>' +
          '<div class="kv total"><span>あるはずの現金</span><b id="cl-expected">' + yen(c.expected) + '</b></div>' +
          '<h3>レジの入出金</h3>' +
          (moves ? '<table class="tbl small"><tbody>' + moves + '</tbody></table>' : '<p class="note">両替の補充や、レジからの支払いがあれば記録します。</p>') +
          '<div class="row"><button data-act="cl-move-add" data-t="in">＋ 入金</button><button data-act="cl-move-add" data-t="out">＋ 出金</button></div>' +
        '</section>' +
        '<section class="card"><h3>数えた現金</h3>' + denoms +
          '<div class="kv total"><span>数えた現金</span><b id="cl-counted">' + yen(c.counted) + '</b></div>' +
          '<div class="kv total diff' + (c.any && c.diff !== 0 ? ' bad' : '') + '" id="cl-diffrow"><span>過不足</span><b id="cl-diff">' + diffText(c) + '</b></div>' +
          '<label>メモ<input type="text" value="' + h(form.memo) + '" data-inp="cl-memo" autocomplete="off"></label>' +
          '<button class="primary big" data-act="cl-save">' + (form.closedAt ? 'レジ締めを保存し直す' : 'レジ締めを保存') + '</button>' +
        '</section>' +
      '</div></div>';
  };

  function refreshTotals() {
    var c = calc();
    App.$('#cl-expected').textContent = yen(c.expected);
    App.$('#cl-counted').textContent = yen(c.counted);
    App.$('#cl-diff').textContent = diffText(c);
    App.$('#cl-diffrow').classList.toggle('bad', c.any && c.diff !== 0);
  }
  function setDate(d) { date = d; form = null; App.render(); }
  App.actions['cl-move'] = function (el) { setDate(App.addDays(date, Number(el.dataset.d))); };
  App.actions['cl-today'] = function () { setDate(App.today()); };
  App.changes['cl-date'] = function (el) { if (el.value) setDate(el.value); };
  App.inputs['cl-float'] = function (el) { form.float = el.value; refreshTotals(); };
  App.inputs['cl-memo'] = function (el) { form.memo = el.value; };
  App.inputs['cl-count'] = function (el) {
    var d = Number(el.dataset.d), n = App.int(el.value);
    form.counts[d] = n;
    var sub = document.querySelector('[data-sub="' + d + '"]');
    if (sub) sub.textContent = yen(d * n);
    refreshTotals();
  };

  App.actions['cl-move-add'] = function (el) {
    App.draft = { type: el.dataset.t, amount: '', note: '' };
    App.modal(
      '<h2>' + (el.dataset.t === 'in' ? 'レジへの入金' : 'レジからの出金') + '</h2>' +
      '<label>金額<input type="text" inputmode="numeric" data-inp="draft" data-f="amount" placeholder="0" autocomplete="off"></label>' +
      '<label>内容<input type="text" data-inp="draft" data-f="note" placeholder="' + (el.dataset.t === 'in' ? '例：両替の補充' : '例：備品の購入') + '" autocomplete="off"></label>' +
      '<div class="sheet-btns"><button data-act="modal-close">やめる</button><button class="primary" data-act="cl-move-ok">記録</button></div>');
  };
  App.actions['cl-move-ok'] = function () {
    var amount = App.int(App.draft.amount);
    if (amount <= 0) { App.toast('金額を入れてください', true); return; }
    App.putRecord('cashMoves', {
      id: App.uid(), date: date, time: App.nowTime(), ts: Date.now(),
      type: App.draft.type, amount: amount, note: (App.draft.note || '').trim()
    });
    App.closeModal(); App.render();
  };
  App.actions['cl-move-del'] = function (el) {
    var id = el.dataset.id;
    App.confirm('この入出金の記録を消します。', '消す', function () { App.removeRecord('cashMoves', id); App.render(); }, true);
  };
  App.actions['cl-save'] = function () {
    var c = calc();
    form.closedAt = Date.now();
    App.putRecord('closings', {
      id: date, date: date, float: c.float, cashSales: c.cashSales, cashIn: c.cashIn, cashOut: c.cashOut,
      expected: c.expected, counted: c.counted, diff: c.diff,
      counts: Object.assign({}, form.counts), memo: form.memo.trim(), closedAt: form.closedAt
    });
    App.render();
    App.toast('レジ締めを保存しました（過不足 ' + (c.diff === 0 ? 'なし' : (c.diff > 0 ? '+' : '−') + yen(Math.abs(c.diff))) + '）');
  };
})();
