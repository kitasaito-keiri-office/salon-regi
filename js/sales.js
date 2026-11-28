/* 売上の画面（日別・月別・会計王出力）。 */
(function () {
  'use strict';
  var App = window.App, h = App.h, yen = App.yen;
  var tab = 'day', day = null, month = null;
  var ex = null;   // 会計王出力の条件
  var sq = null;   // 読み込んだ Square の CSV のまとめ

  function live(list) { return list.filter(function (x) { return !x.voided; }); }
  function totals(list) {
    var ok = live(list);
    var cash = App.sum(ok, function (x) { return x.pay === 'cash' ? x.total : 0; });
    var card = App.sum(ok, function (x) { return x.pay === 'card' ? x.total : 0; });
    return { cash: cash, card: card, total: cash + card, count: ok.length };
  }
  function byStaff(list) {
    var map = {};
    live(list).forEach(function (x) {
      var key = x.staffId || '';
      var e = map[key] || (map[key] = { name: x.staffId ? (x.staffName || App.staffName(x.staffId)) : '指名なし', total: 0, count: 0 });
      e.total += x.total; e.count += 1;
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.total - a.total; });
  }
  function staffTable(list) {
    var rows = byStaff(list);
    if (!rows.length) return '';
    return '<table class="tbl small"><thead><tr><th>担当</th><th class="r">客数</th><th class="r">売上</th></tr></thead><tbody>' +
      rows.map(function (r) { return '<tr><td>' + h(r.name) + '</td><td class="r">' + r.count + '</td><td class="r">' + yen(r.total) + '</td></tr>'; }).join('') +
      '</tbody></table>';
  }
  function cards(t) {
    return '<div class="stats">' +
      '<div class="stat"><span>売上合計</span><b>' + yen(t.total) + '</b></div>' +
      '<div class="stat"><span>現金</span><b>' + yen(t.cash) + '</b></div>' +
      '<div class="stat"><span>カード（レジの記録）</span><b>' + yen(t.card) + '</b></div>' +
      '<div class="stat"><span>客数</span><b>' + t.count + '<small>人</small></b></div></div>';
  }
  function tabs() {
    return '<div class="seg tabs">' + [['day', '日別'], ['month', '月別'], ['export', '会計王出力']].map(function (x) {
      return '<button class="' + (tab === x[0] ? 'on' : '') + '" data-act="sl-tab" data-t="' + x[0] + '">' + x[1] + '</button>';
    }).join('') + '</div>';
  }

  App.views.sales = function (main) {
    if (!day) day = App.today();
    if (!month) month = App.today().slice(0, 7);
    main.innerHTML = '<div class="page">' + tabs() + (tab === 'day' ? dayView() : tab === 'month' ? monthView() : exportView()) + '</div>';
  };
  App.actions['sl-tab'] = function (el) { tab = el.dataset.t; App.render(); };

  /* ---------- 日別 ---------- */
  function dayView() {
    var list = App.salesOn(day), t = totals(list);
    var rows = list.map(function (x) {
      var items = x.items.map(function (i) { return i.name + (i.qty > 1 ? '×' + i.qty : ''); }).join('・');
      return '<tr class="tap' + (x.voided ? ' void' : '') + '" data-act="sl-open" data-id="' + h(x.id) + '">' +
        '<td>' + x.no + '</td><td>' + h(x.time) + '</td><td>' + h(x.customer || '—') + '</td>' +
        '<td>' + h(x.staffName || '—') + '</td><td class="items">' + h(items) + '</td>' +
        '<td><span class="tag ' + x.pay + '">' + (x.pay === 'cash' ? '現金' : 'カード') + '</span>' + (x.voided ? '<span class="tag voided">取消</span>' : '') + '</td>' +
        '<td class="r">' + yen(x.total) + '</td></tr>';
    }).join('');
    return '<div class="toolbar">' +
        '<button data-act="sl-move" data-d="-1">‹ 前日</button>' +
        '<button data-act="sl-today"' + (day === App.today() ? ' disabled' : '') + '>今日</button>' +
        '<button data-act="sl-move" data-d="1">翌日 ›</button>' +
        '<input type="date" value="' + day + '" data-chg="sl-date" aria-label="日付">' +
        '<strong class="tb-title">' + App.dateLabel(day) + '</strong>' +
      '</div>' + cards(t) +
      (list.length
        ? '<table class="tbl"><thead><tr><th>番号</th><th>時刻</th><th>お客様</th><th>担当</th><th>内容</th><th>支払</th><th class="r">金額</th></tr></thead><tbody>' + rows + '</tbody></table>' +
          '<h3>担当別</h3>' + staffTable(list)
        : '<p class="empty">この日の会計はまだありません</p>');
  }
  App.actions['sl-move'] = function (el) { day = App.addDays(day, Number(el.dataset.d)); App.render(); };
  App.actions['sl-today'] = function () { day = App.today(); App.render(); };
  App.changes['sl-date'] = function (el) { if (el.value) { day = el.value; App.render(); } };

  App.actions['sl-open'] = function (el) {
    var x = App.s.sales.find(function (r) { return r.id === el.dataset.id; });
    if (!x) return;
    App.draft = { saleId: x.id };
    var lines = x.items.map(function (i) {
      return '<tr><td>' + h(i.name) + '</td><td class="r">' + yen(i.price) + ' × ' + i.qty + '</td><td class="r">' + yen(i.price * i.qty) + '</td></tr>';
    }).join('');
    App.modal(
      '<h2>会計 ' + x.no + '番' + (x.voided ? '（取消済み）' : '') + '</h2>' +
      '<p class="note">' + App.dateLabel(x.date) + ' ' + h(x.time) + '　／　' + h(x.customer || 'お客様名なし') + '　／　担当 ' + h(x.staffName || 'なし') + '</p>' +
      '<table class="tbl small"><tbody>' + lines +
        (x.discount ? '<tr><td>値引' + (x.discountLabel ? ' ' + h(x.discountLabel) : '') + '</td><td></td><td class="r">−' + yen(x.discount) + '</td></tr>' : '') +
        '<tr class="strong"><td>合計（税込）</td><td></td><td class="r">' + yen(x.total) + '</td></tr>' +
        (x.pay === 'cash'
          ? '<tr><td>現金 お預かり</td><td></td><td class="r">' + yen(x.received) + '</td></tr><tr><td>お釣り</td><td></td><td class="r">' + yen(x.change) + '</td></tr>'
          : '<tr><td>カード（Square）</td><td></td><td class="r">' + yen(x.total) + '</td></tr>') +
      '</tbody></table>' +
      '<div class="sheet-btns">' +
        (x.voided ? '<button data-act="sl-unvoid">取消をやめる</button>' : '<button class="danger-text" data-act="sl-void">この会計を取り消す</button>') +
        '<span class="grow"></span><button class="primary" data-act="modal-close">閉じる</button></div>',
      { wide: true });
  };
  function setVoid(flag) {
    var x = App.s.sales.find(function (r) { return r.id === App.draft.saleId; });
    if (!x) return;
    x.voided = flag; x.voidedAt = flag ? Date.now() : null;
    App.putRecord('sales', x);
    App.closeModal(); App.render();
    App.toast(flag ? '会計を取り消しました（売上から外れます）' : '取消をやめました');
  }
  App.actions['sl-void'] = function () { setVoid(true); };
  App.actions['sl-unvoid'] = function () { setVoid(false); };

  /* ---------- 月別 ---------- */
  function monthView() {
    var list = App.s.sales.filter(function (x) { return x.date.slice(0, 7) === month; });
    var t = totals(list), days = {};
    live(list).forEach(function (x) {
      var d = days[x.date] || (days[x.date] = { cash: 0, card: 0, count: 0 });
      d[x.pay === 'cash' ? 'cash' : 'card'] += x.total; d.count += 1;
    });
    var rows = Object.keys(days).sort().map(function (date) {
      var d = days[date];
      return '<tr class="tap" data-act="sl-goday" data-date="' + date + '"><td>' + App.dateLabel(date) + '</td><td class="r">' + d.count + '</td>' +
        '<td class="r">' + yen(d.cash) + '</td><td class="r">' + yen(d.card) + '</td><td class="r">' + yen(d.cash + d.card) + '</td></tr>';
    }).join('');
    return '<div class="toolbar"><input type="month" value="' + month + '" data-chg="sl-month" aria-label="月">' +
      '<strong class="tb-title">' + Number(month.slice(0, 4)) + '年' + Number(month.slice(5)) + '月</strong></div>' + cards(t) +
      (rows
        ? '<table class="tbl"><thead><tr><th>日付</th><th class="r">客数</th><th class="r">現金</th><th class="r">カード</th><th class="r">合計</th></tr></thead><tbody>' + rows +
          '<tr class="strong"><td>合計</td><td class="r">' + t.count + '</td><td class="r">' + yen(t.cash) + '</td><td class="r">' + yen(t.card) + '</td><td class="r">' + yen(t.total) + '</td></tr></tbody></table>' +
          '<h3>担当別</h3>' + staffTable(list)
        : '<p class="empty">この月の会計はまだありません</p>');
  }
  App.changes['sl-month'] = function (el) { if (el.value) { month = el.value; App.render(); } };
  App.actions['sl-goday'] = function (el) { day = el.dataset.date; tab = 'day'; App.render(); };

  /* ---------- 会計王出力 ---------- */
  function initExport() {
    var today = App.today(), first = today.slice(0, 8) + '01';
    // 月初めの数日は前の月を出すことが多いので、前月を初期値にする
    if (Number(today.slice(8)) <= 10) {
      var lastPrev = App.addDays(first, -1);
      ex = { from: lastPrev.slice(0, 8) + '01', to: lastPrev };
    } else ex = { from: first, to: today };
  }

  /* 期間内の日ごとの数字と、出力する仕訳を組み立てる */
  function plan() {
    var k = App.s.settings.kaikeio, days = {}, problems = [];
    function get(date) { return days[date] || (days[date] = { cash: 0, regCard: 0, card: null, fee: null }); }
    App.s.sales.forEach(function (x) {
      if (x.voided || x.date < ex.from || x.date > ex.to) return;
      var d = get(x.date);
      if (x.pay === 'cash') d.cash += x.total; else d.regCard += x.total;
    });
    var outside = 0;
    if (sq) {
      Object.keys(sq.days).forEach(function (date) {
        if (date < ex.from || date > ex.to) { outside += 1; return; }
        var d = get(date);
        d.card = sq.days[date].card; d.fee = sq.days[date].fee;
      });
    }
    var entries = [];
    Object.keys(days).sort().forEach(function (date) {
      var d = days[date];
      if (d.cash > 0) entries.push({ date: date, kind: 'cash', amount: d.cash });
      if (d.card !== null) {
        if (d.card < 0) problems.push(App.dateLabel(date) + '：カード売上がマイナス（返金）のため出力しません。会計王で手入力してください');
        else if (d.card > 0) entries.push({ date: date, kind: 'card', amount: d.card });
        if (k.outputFee) {
          if (d.fee < 0) problems.push(App.dateLabel(date) + '：手数料がマイナス（返金で戻った分）のため出力しません。会計王で手入力してください');
          else if (d.fee > 0) entries.push({ date: date, kind: 'fee', amount: d.fee });
        }
      }
    });
    return { days: days, entries: entries, problems: problems, outside: outside };
  }

  function exportView() {
    if (!ex) initExport();
    var k = App.s.settings.kaikeio, p = plan();
    var dates = Object.keys(p.days).sort();
    var sum = { cash: 0, card: 0, fee: 0, regCard: 0 };
    var rows = dates.map(function (date) {
      var d = p.days[date];
      sum.cash += d.cash; sum.regCard += d.regCard; sum.card += d.card || 0; sum.fee += d.fee || 0;
      var diff = d.card === null ? null : d.card - d.regCard;
      return '<tr><td>' + App.dateLabel(date) + '</td><td class="r">' + yen(d.cash) + '</td>' +
        '<td class="r">' + (d.card === null ? '—' : yen(d.card)) + '</td>' +
        '<td class="r">' + (d.fee === null ? '—' : yen(d.fee)) + '</td>' +
        '<td class="r dim">' + yen(d.regCard) + '</td>' +
        '<td class="r' + (diff ? ' warn' : ' dim') + '">' + (diff === null ? '—' : diff === 0 ? '一致' : (diff > 0 ? '+' : '−') + yen(Math.abs(diff))) + '</td></tr>';
    }).join('');

    var sqBox;
    if (sq) {
      sqBox = '<p class="ok-line">読み込み済み：' + h(sq.name) + '（' + sq.rowCount + '行）' +
        '<button class="link" data-act="ex-sq-clear">外す</button></p>' +
        '<p class="note">使った列：日付＝「' + h(sq.used.date) + '」、カード売上＝' +
        (sq.mode === 'card' ? '「' + h(sq.used.card) + '」' : '「' + h(sq.used.total) + '」−「' + h(sq.used.cash || '現金なし') + '」') +
        '、手数料＝' + (sq.used.fee ? '「' + h(sq.used.fee) + '」' : '列なし（0円）') + '</p>' +
        (p.outside ? '<p class="warn-line">期間の外の日が ' + p.outside + '日分あります（出力しません）。</p>' : '') +
        (sq.warnings.length ? '<p class="warn-line">' + sq.warnings.slice(0, 5).map(h).join('<br>') + (sq.warnings.length > 5 ? '<br>ほか ' + (sq.warnings.length - 5) + '件' : '') + '</p>' : '');
    } else {
      sqBox = '<p class="note">Square のマイページ（取引履歴）から出した CSV を選ぶと、カード売上と手数料も同じファイルに入ります。選ばなければ現金売上だけを出力します。</p>';
    }

    return '<div class="ex">' +
      '<section class="card"><h3>1. 期間</h3>' +
        '<div class="row"><input type="date" value="' + ex.from + '" data-chg="ex-f" data-f="from" aria-label="開始日"><span>〜</span>' +
        '<input type="date" value="' + ex.to + '" data-chg="ex-f" data-f="to" aria-label="終了日"></div></section>' +
      '<section class="card"><h3>2. Square のカード売上（CSV）</h3>' + sqBox +
        '<label class="filebtn">CSV を選ぶ<input type="file" accept=".csv,text/csv" data-chg="ex-sq" hidden></label>' +
        '<label class="check"><input type="checkbox" data-chg="ex-k" data-f="outputFee"' + (k.outputFee ? ' checked' : '') + '>決済手数料の仕訳も出力する（支払手数料 ／ 売掛金）</label>' +
      '</section>' +
      '<section class="card"><h3>3. 中身を確かめる</h3>' +
        (dates.length
          ? '<table class="tbl small"><thead><tr><th>日付</th><th class="r">現金（レジ）</th><th class="r">カード（Square）</th><th class="r">手数料</th><th class="r">レジのカード記録</th><th class="r">差</th></tr></thead><tbody>' + rows +
            '<tr class="strong"><td>合計</td><td class="r">' + yen(sum.cash) + '</td><td class="r">' + (sq ? yen(sum.card) : '—') + '</td><td class="r">' + (sq ? yen(sum.fee) : '—') + '</td><td class="r dim">' + yen(sum.regCard) + '</td><td></td></tr></tbody></table>' +
            '<p class="note">「差」は、Square の金額とレジに記録したカード会計の差です。出力するのは Square の金額です。</p>'
          : '<p class="empty">この期間の売上はありません</p>') +
        (p.problems.length ? '<p class="warn-line">' + p.problems.map(h).join('<br>') + '</p>' : '') +
      '</section>' +
      '<section class="card"><h3>4. 出力</h3>' +
        '<div class="row">' +
          '<label class="inline">開始伝票番号<input type="text" inputmode="numeric" value="' + h(k.startSlipNo) + '" data-chg="ex-k" data-f="startSlipNo" class="num"></label>' +
          '<div class="seg"><button class="' + (k.format !== 'csv' ? 'on' : '') + '" data-act="ex-fmt" data-v="xlsx">Excel（.xlsx）</button>' +
          '<button class="' + (k.format === 'csv' ? 'on' : '') + '" data-act="ex-fmt" data-v="csv">CSV</button></div>' +
        '</div>' +
        '<button class="primary big" data-act="ex-go"' + (p.entries.length ? '' : ' disabled') + '>会計王の取込ファイルを出力（' + p.entries.length + '伝票）</button>' +
        '<p class="note">科目コードは「設定 → 会計王」で変えられます。</p>' +
      '</section></div>';
  }

  App.changes['ex-f'] = function (el) {
    if (!el.value) return;
    ex[el.dataset.f] = el.value;
    if (ex.from > ex.to) { if (el.dataset.f === 'from') ex.to = ex.from; else ex.from = ex.to; }
    App.render();
  };
  App.changes['ex-k'] = function (el) {
    var k = App.s.settings.kaikeio;
    k[el.dataset.f] = el.type === 'checkbox' ? el.checked : Math.max(1, App.int(el.value));
    App.saveKv('settings'); App.render();
  };
  App.actions['ex-fmt'] = function (el) { App.s.settings.kaikeio.format = el.dataset.v; App.saveKv('settings'); App.render(); };
  App.actions['ex-sq-clear'] = function () { sq = null; App.render(); };
  App.changes['ex-sq'] = function (el) {
    var file = el.files && el.files[0];
    if (!file) return;
    file.arrayBuffer().then(function (buf) {
      var res = SquareCsv.summarize(SquareCsv.decode(new Uint8Array(buf)));
      res.name = file.name;
      sq = res;
      App.render();
      App.toast('Square の CSV を読み込みました');
    }).catch(function (err) {
      App.toast(err && err.message ? err.message : String(err), true);
    });
  };
  App.actions['ex-go'] = function () {
    var st = App.s.settings, k = st.kaikeio, p = plan();
    try {
      var rows = Kaikeio.buildRows(p.entries, k, st.storeName);
      if (!rows.length) { App.toast('出力する仕訳がありません', true); return; }
      var csv = k.format === 'csv';
      var bytes = csv ? Kaikeio.csvBytes(rows) : Kaikeio.xlsxBytes(rows);
      var name = '会計王取込_' + ex.from.replace(/-/g, '') + '-' + ex.to.replace(/-/g, '') + (csv ? '.csv' : '.xlsx');
      App.saveFile(bytes, name, csv ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      App.toast(rows.length + '伝票を出力しました（伝票番号 ' + rows[0][0] + '〜' + rows[rows.length - 1][0] + '）');
    } catch (err) {
      App.toast(err && err.message ? err.message : String(err), true);
    }
  };
})();
