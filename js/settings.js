/* 設定（お店・メニュー・会計王の科目・バックアップ）。 */
(function () {
  'use strict';
  var App = window.App, h = App.h, yen = App.yen;
  var tab = 'store';
  App.settingsTab = tab;

  function tabs() {
    return '<div class="seg tabs">' + [['store', 'お店'], ['menu', 'メニュー'], ['kaikeio', '会計王'], ['cloud', '連携'], ['backup', 'バックアップ']].map(function (x) {
      return '<button class="' + (tab === x[0] ? 'on' : '') + '" data-act="st-tab" data-t="' + x[0] + '">' + x[1] + '</button>';
    }).join('') + '</div>';
  }
  App.views.settings = function (main) {
    var body = tab === 'store' ? storeView() : tab === 'menu' ? menuView() : tab === 'kaikeio' ? kaikeioView() : tab === 'cloud' ? App.cloudView() : backupView();
    main.innerHTML = '<div class="page narrow">' + tabs() + body + '</div>';
  };
  App.actions['st-tab'] = function (el) { tab = App.settingsTab = el.dataset.t; App.render(); };

  /* 設定の1項目を変える（data-chg="set" data-k="kaikeio.cashCode" data-type="int"） */
  App.changes.set = function (el) {
    var path = el.dataset.k.split('.'), obj = App.s.settings, type = el.dataset.type;
    while (path.length > 1) obj = obj[path.shift()];
    var v = el.type === 'checkbox' ? el.checked : el.value;
    if (type === 'int') v = App.int(v);
    obj[path[0]] = v;
    App.saveKv('settings');
    if (el.dataset.redraw) App.render();
  };
  function field(label, key, opts) {
    opts = opts || {};
    var path = key.split('.'), v = App.s.settings;
    path.forEach(function (p) { v = v[p]; });
    return '<label>' + label + '<input type="' + (opts.type || 'text') + '"' + (opts.int ? ' inputmode="numeric" data-type="int" class="num"' : '') +
      ' value="' + h(v) + '" data-chg="set" data-k="' + key + '" autocomplete="off"></label>';
  }

  function hourSelect(label, key, from, to) {
    var v = Number(App.s.settings[key]), opts = '';
    for (var x = from; x <= to; x++) {
      opts += '<option value="' + x + '"' + (x === v ? ' selected' : '') + '>' + (x >= 24 ? '翌' + (x - 24) : x) + ':00</option>';
    }
    return '<label>' + label + '<select data-chg="set" data-k="' + key + '" data-type="int">' + opts + '</select></label>';
  }

  /* ---------- 営業時間 ---------- */
  var WD = ['日', '月', '火', '水', '木', '金', '土'];
  function timeSel(key, val) {
    var st = App.s.settings;
    return '<select data-chg="set" data-k="' + key + '" data-type="int" data-redraw="1">' +
      App.timeOptions(Number(val), st.bookStartHour * 60, st.bookEndHour * 60) + '</select>';
  }
  function hoursView() {
    var st = App.s.settings;
    var rows = [1, 2, 3, 4, 5, 6, 0].map(function (wd) {
      var w = st.week[wd];
      var mode = '<select data-chg="set" data-k="week.' + wd + '.mode" data-redraw="1">' +
        [['open', '営業'], ['closed', '毎週休み'], ['nth', '第○週だけ休み']].map(function (o) {
          return '<option value="' + o[0] + '"' + (w.mode === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select>';
      var times = w.mode === 'closed' ? '<span class="dim">休み</span>'
        : timeSel('week.' + wd + '.open', w.open) + '<span>〜</span>' + timeSel('week.' + wd + '.close', w.close);
      var nth = w.mode !== 'nth' ? '' : '<div class="nths">' + [1, 2, 3, 4, 5].map(function (n) {
        return '<label class="check"><input type="checkbox" data-chg="st-nth" data-wd="' + wd + '" data-n="' + n + '"' +
          ((w.nth || []).indexOf(n) >= 0 ? ' checked' : '') + '>第' + n + '</label>';
      }).join('') + '<span class="dim">の' + WD[wd] + '曜は休み</span></div>';
      return '<div class="hours-row"><b>' + WD[wd] + '</b>' + mode + '<div class="hr-times">' + times + '</div>' + nth + '</div>';
    }).join('');
    var hd = st.holiday;
    rows += '<div class="hours-row"><b>祝</b><select data-chg="st-holmode">' +
      '<option value="open"' + (hd.closed ? '' : ' selected') + '>営業</option><option value="closed"' + (hd.closed ? ' selected' : '') + '>休み</option></select>' +
      '<div class="hr-times">' + (hd.closed ? '<span class="dim">休み</span>' : timeSel('holiday.open', hd.open) + '<span>〜</span>' + timeSel('holiday.close', hd.close)) + '</div></div>';

    var today = App.today();
    var exList = Object.keys(App.s.dayRules).filter(function (d) { return d >= today; }).sort().map(function (d) {
      var r = App.s.dayRules[d];
      return '<div class="list-row"><span class="grow">' + App.dateLabel(d) + '</span><span>' +
        (r.closed ? '休み' : App.timeLabel(r.open) + '〜' + App.timeLabel(r.close) + ' で営業') + '</span>' +
        '<button class="danger-text" data-act="st-ex-del" data-date="' + d + '">取り消す</button></div>';
    }).join('');
    var units = [30, 45, 60, 90, 120].map(function (n) {
      return '<option value="' + n + '"' + (Number(st.unitMin) === n ? ' selected' : '') + '>' + App.durLabel(n) + '</option>';
    }).join('');

    return '<section class="card"><h3>いつもの営業時間</h3>' + rows +
        '<label class="check"><input type="checkbox" data-chg="set" data-k="holidayOpensClosed"' + (st.holidayOpensClosed ? ' checked' : '') + '>定休日が祝日のときは営業する（祝日の時間で）</label>' +
        '<p class="note">営業時間の外は予約表で薄い色になり、空きの数に入りません（予約は入れられます）。</p>' +
      '</section>' +
      '<section class="card"><h3>臨時の営業・お休み（これからの分）</h3>' +
        (exList || '<p class="note">ありません。</p>') +
        '<p class="note">予約表の日付のマスを押すと、その日だけ休みにしたり、定休日に営業したりできます。</p>' +
      '</section>' +
      '<section class="card"><h3>空きの数え方</h3>' +
        '<label>1人分の時間（この長さで「あと何人」を数えます）<select data-chg="set" data-k="unitMin" data-type="int">' + units + '</select></label>' +
      '</section>';
  }
  App.changes['st-nth'] = function (el) {
    var w = App.s.settings.week[Number(el.dataset.wd)], n = Number(el.dataset.n);
    w.nth = (w.nth || []).filter(function (x) { return x !== n; });
    if (el.checked) w.nth.push(n);
    w.nth.sort();
    App.saveKv('settings');
  };
  App.changes['st-holmode'] = function (el) { App.s.settings.holiday.closed = el.value === 'closed'; App.saveKv('settings'); App.render(); };
  App.actions['st-ex-del'] = function (el) {
    delete App.s.dayRules[el.dataset.date];
    App.saveKv('dayRules'); App.render();
  };

  /* ---------- お店 ---------- */
  function storeView() {
    var st = App.s.settings;
    return '<section class="card"><h3>お店</h3>' +
        field('店名（会計王の補助摘要に入ります）', 'storeName') +
        '<div class="form2">' + hourSelect('予約表の左端', 'bookStartHour', 5, 12) + hourSelect('予約表の右端', 'bookEndHour', 18, 29) + '</div>' +
        '<label>予約表で押したときの時刻の刻み<select data-chg="set" data-k="slotMin" data-type="int">' +
          [15, 30, 60].map(function (n) { return '<option value="' + n + '"' + (Number(st.slotMin) === n ? ' selected' : '') + '>' + n + '分</option>'; }).join('') +
        '</select></label>' +
      '</section>' +
      hoursView() +
      '<section class="card"><h3>レジ</h3>' +
        field('釣銭準備金（レジ締めの初期値）', 'floatDefault', { int: true }) +
        '<label class="check"><input type="checkbox" data-chg="set" data-k="recordCard"' + (st.recordCard ? ' checked' : '') + '>カード払いの会計もレジに記録する（会計画面に「カード」ボタンを出す）</label>' +
        '<p class="note">金額はすべて税込で扱います。カードの決済そのものは Square の端末で行います。</p>' +
      '</section>';
  }

  /* ---------- メニュー ---------- */
  function menuView() {
    var groups = App.s.cats.map(function (c, ci) {
      var items = App.s.menu.filter(function (m) { return m.catId === c.id; }).map(function (m) {
        return '<button class="list-row tap" data-act="mn-edit" data-id="' + h(m.id) + '"><span class="grow">' + h(m.name) + '</span>' +
          '<span class="dim">' + (m.minutes ? App.durLabel(m.minutes) : '') + '</span><b>' + yen(m.price) + '</b></button>';
      }).join('');
      return '<section class="card"><div class="cat-head"><input type="text" value="' + h(c.name) + '" data-chg="ct-name" data-id="' + h(c.id) + '" aria-label="分類名" autocomplete="off">' +
        '<button data-act="ct-up" data-id="' + h(c.id) + '"' + (ci === 0 ? ' disabled' : '') + ' aria-label="上へ">↑</button>' +
        '<button class="danger-text" data-act="ct-del" data-id="' + h(c.id) + '">分類を削除</button></div>' +
        (items || '<p class="empty">メニューがありません</p>') +
        '<button data-act="mn-add" data-cat="' + h(c.id) + '">＋ メニューを追加</button></section>';
    }).join('');
    return groups + '<button class="primary" data-act="ct-add">＋ 分類を追加</button>' +
      '<p class="note">料金は税込で入れます。所要時間は予約表で使います（店販は 0 分のままで構いません）。</p>';
  }
  App.actions['ct-add'] = function () { App.s.cats.push({ id: App.uid(), name: '新しい分類' }); App.saveKv('cats'); App.render(); };
  App.changes['ct-name'] = function (el) {
    var c = App.s.cats.find(function (x) { return x.id === el.dataset.id; });
    if (c) { c.name = el.value.trim() || c.name; App.saveKv('cats'); }
  };
  App.actions['ct-up'] = function (el) {
    var i = App.s.cats.findIndex(function (x) { return x.id === el.dataset.id; });
    if (i > 0) { var c = App.s.cats.splice(i, 1)[0]; App.s.cats.splice(i - 1, 0, c); App.saveKv('cats'); App.render(); }
  };
  App.actions['ct-del'] = function (el) {
    var c = App.s.cats.find(function (x) { return x.id === el.dataset.id; }); if (!c) return;
    var n = App.s.menu.filter(function (m) { return m.catId === c.id; }).length;
    App.confirm('分類「' + c.name + '」と、その中のメニュー ' + n + '件を削除します。過去の売上は残ります。', '削除する', function () {
      App.s.cats = App.s.cats.filter(function (x) { return x.id !== c.id; });
      App.s.menu = App.s.menu.filter(function (m) { return m.catId !== c.id; });
      App.saveKv('cats'); App.saveKv('menu'); App.render();
    }, true);
  };
  function menuForm() {
    var d = App.draft;
    App.modal(
      '<h2>' + (d.id ? 'メニューを直す' : 'メニューを追加') + '</h2>' +
      '<label>名前<input type="text" data-inp="draft" data-f="name" value="' + h(d.name) + '" autocomplete="off"></label>' +
      '<div class="form2">' +
        '<label>料金（税込）<input type="text" inputmode="numeric" data-inp="draft" data-f="price" value="' + h(d.price) + '" autocomplete="off"></label>' +
        '<label>所要時間（分）<input type="text" inputmode="numeric" data-inp="draft" data-f="minutes" value="' + h(d.minutes) + '" autocomplete="off"></label>' +
      '</div>' +
      '<div class="sheet-btns">' + (d.id ? '<button class="danger-text" data-act="mn-del">削除</button>' : '') +
      '<span class="grow"></span><button data-act="modal-close">やめる</button><button class="primary" data-act="mn-save">保存</button></div>');
  }
  App.actions['mn-add'] = function (el) { App.draft = { id: null, catId: el.dataset.cat, name: '', price: '', minutes: '' }; menuForm(); };
  App.actions['mn-edit'] = function (el) {
    var m = App.menuById(el.dataset.id); if (!m) return;
    App.draft = { id: m.id, catId: m.catId, name: m.name, price: String(m.price), minutes: String(m.minutes || '') };
    menuForm();
  };
  App.actions['mn-save'] = function () {
    var d = App.draft, name = (d.name || '').trim(), price = App.int(d.price);
    if (!name) { App.toast('名前を入れてください', true); return; }
    if (price < 0) { App.toast('料金を確かめてください', true); return; }
    var rec = { id: d.id || App.uid(), catId: d.catId, name: name, price: price, minutes: Math.max(0, App.int(d.minutes)) };
    var i = App.s.menu.findIndex(function (m) { return m.id === rec.id; });
    if (i >= 0) App.s.menu[i] = rec; else App.s.menu.push(rec);
    App.saveKv('menu'); App.closeModal(); App.render();
  };
  App.actions['mn-del'] = function () {
    var id = App.draft.id;
    App.s.menu = App.s.menu.filter(function (m) { return m.id !== id; });
    App.saveKv('menu'); App.closeModal(); App.render();
  };

  /* ---------- 会計王 ---------- */
  function kaikeioView() {
    var k = App.s.settings.kaikeio;
    var pair = function (title, code, name, extra) {
      return '<div class="acct"><b>' + title + '</b>' + field('科目コード', 'kaikeio.' + code, { int: true }) + field('科目名', 'kaikeio.' + name) + (extra || '') + '</div>';
    };
    return '<section class="card"><h3>会計王の科目</h3>' +
        '<p class="note">会計王の科目一覧と同じコード・名前にしてください。補助コードは使わなければ 0 のままにします。</p>' +
        pair('現金', 'cashCode', 'cashName', field('補助コード', 'kaikeio.cashSubCode', { int: true }) + field('補助科目名', 'kaikeio.cashSubName')) +
        pair('売上', 'salesCode', 'salesName', field('補助コード', 'kaikeio.salesSubCode', { int: true }) + field('補助科目名', 'kaikeio.salesSubName')) +
        pair('売掛金（Square）', 'arCode', 'arName', field('補助コード', 'kaikeio.arSubCode', { int: true }) + field('補助科目名', 'kaikeio.arSubName')) +
        pair('支払手数料（Square）', 'feeCode', 'feeName') +
      '</section>' +
      '<section class="card"><h3>消費税と部門</h3><div class="form2">' +
        field('売上の課税区分コード（課税売上＝11）', 'kaikeio.taxCode', { int: true }) +
        field('売上の税率', 'kaikeio.taxRate') +
        field('手数料の課税区分コード（非課税仕入＝24）', 'kaikeio.feeTaxCode', { int: true }) +
        field('手数料の税率', 'kaikeio.feeTaxRate') +
        field('部門コード（使わなければ 0）', 'kaikeio.deptCode', { int: true }) +
        field('部門名', 'kaikeio.deptName') +
      '</div></section>' +
      '<section class="card"><h3>摘要（全角15文字まで）</h3><div class="form2">' +
        field('現金売上の摘要', 'kaikeio.summary') + field('カード売上の摘要', 'kaikeio.cardSummary') + field('手数料の摘要', 'kaikeio.feeSummary') +
      '</div><p class="note">出力は「売上 → 会計王出力」から行います。次の開始伝票番号は ' + h(k.startSlipNo) + ' です。</p></section>';
  }

  /* ---------- バックアップ ---------- */
  function backupView() {
    var s = App.s;
    return '<section class="card"><h3>バックアップ</h3>' +
        '<p class="note">データはこの iPad の中だけにあります。iPad の故障や Safari のデータ消去で失われるので、定期的にバックアップを保存してください。</p>' +
        '<p>会計 ' + s.sales.length + '件　／　予約 ' + s.reservations.length + '件　／　memo ' + Object.keys(s.memos).length + '日分　／　レジ締め ' + s.closings.length + '日分</p>' +
        '<button class="primary big" data-act="bk-export">バックアップを保存する</button>' +
      '</section>' +
      '<section class="card"><h3>バックアップから戻す</h3>' +
        '<p class="note">いまのデータを、選んだバックアップの内容に丸ごと入れ替えます。</p>' +
        '<label class="filebtn">バックアップのファイルを選ぶ<input type="file" accept=".json,application/json" data-chg="bk-import" hidden></label>' +
      '</section>';
  }
  var KEYS = ['settings', 'cats', 'menu', 'memos', 'dayRules'];
  var LISTS = ['sales', 'reservations', 'cashMoves', 'closings'];
  App.actions['bk-export'] = function () {
    var data = { app: 'salon-regi', version: 1, savedAt: App.today() + ' ' + App.nowTime() };
    KEYS.concat(LISTS).forEach(function (k) { data[k] = App.s[k]; });
    var d = new Date();
    var name = 'サロンレジ_バックアップ_' + App.today().replace(/-/g, '') + '_' + App.pad2(d.getHours()) + App.pad2(d.getMinutes()) + '.json';
    App.saveFile(new TextEncoder().encode(JSON.stringify(data)), name, 'application/json');
  };
  App.changes['bk-import'] = function (el) {
    var file = el.files && el.files[0];
    if (!file) return;
    file.text().then(function (text) {
      var data = JSON.parse(text);
      if (data.app !== 'salon-regi' || !Array.isArray(data.sales)) throw new Error('サロンレジのバックアップではありません');
      App.confirm('いまのデータを消して、バックアップ（' + String(data.savedAt || '').slice(0, 10) + ' 保存・会計 ' + data.sales.length + '件）に入れ替えます。',
        '入れ替える', function () { restore(data); }, true);
    }).catch(function (err) { App.toast('読み込めませんでした：' + (err && err.message ? err.message : err), true); });
    el.value = '';
  };
  function restore(data) {
    var jobs = LISTS.map(function (k) { return Store.replaceAll(k, Array.isArray(data[k]) ? data[k] : []); });
    jobs.push(Store.replaceAll('kv', KEYS.filter(function (k) { return data[k] !== undefined; }).map(function (k) { return { id: k, value: data[k] }; })));
    Promise.all(jobs).then(function () { return App.load(); }).then(function () {
      App.ticket = App.newTicket();
      App.render(); App.toast('バックアップから戻しました');
    }).catch(App.fail);
  }
})();
