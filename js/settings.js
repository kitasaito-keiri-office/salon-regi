/* 設定（お店・スタッフ・メニュー・会計王の科目・バックアップ）。 */
(function () {
  'use strict';
  var App = window.App, h = App.h, yen = App.yen;
  var tab = 'store';

  function tabs() {
    return '<div class="seg tabs">' + [['store', 'お店'], ['staff', 'スタッフ'], ['menu', 'メニュー'], ['kaikeio', '会計王'], ['backup', 'バックアップ']].map(function (x) {
      return '<button class="' + (tab === x[0] ? 'on' : '') + '" data-act="st-tab" data-t="' + x[0] + '">' + x[1] + '</button>';
    }).join('') + '</div>';
  }
  App.views.settings = function (main) {
    var body = tab === 'store' ? storeView() : tab === 'staff' ? staffView() : tab === 'menu' ? menuView() : tab === 'kaikeio' ? kaikeioView() : backupView();
    main.innerHTML = '<div class="page narrow">' + tabs() + body + '</div>';
  };
  App.actions['st-tab'] = function (el) { tab = el.dataset.t; App.render(); };

  /* 設定の1項目を変える（data-chg="set" data-k="kaikeio.cashCode" data-type="int"） */
  App.changes.set = function (el) {
    var path = el.dataset.k.split('.'), obj = App.s.settings, type = el.dataset.type;
    while (path.length > 1) obj = obj[path.shift()];
    var v = el.type === 'checkbox' ? el.checked : el.value;
    if (type === 'int') v = App.int(v);
    obj[path[0]] = v;
    App.saveKv('settings');
    if (el.dataset.redraw) App.render();
    else App.$('#brand').textContent = App.s.settings.storeName || 'サロンレジ';
  };
  function field(label, key, opts) {
    opts = opts || {};
    var path = key.split('.'), v = App.s.settings;
    path.forEach(function (p) { v = v[p]; });
    return '<label>' + label + '<input type="' + (opts.type || 'text') + '"' + (opts.int ? ' inputmode="numeric" data-type="int" class="num"' : '') +
      ' value="' + h(v) + '" data-chg="set" data-k="' + key + '" autocomplete="off"></label>';
  }

  /* ---------- お店 ---------- */
  function storeView() {
    var st = App.s.settings;
    return '<section class="card"><h3>お店</h3>' +
        field('店名（画面の左上と、会計王の補助摘要に入ります）', 'storeName') +
        '<div class="form2">' + field('予約表の開始時刻', 'openTime', { type: 'time' }) + field('予約表の終了時刻', 'closeTime', { type: 'time' }) + '</div>' +
        '<label>予約表の1コマ<select data-chg="set" data-k="slotMin" data-type="int">' +
          [15, 30, 60].map(function (n) { return '<option value="' + n + '"' + (Number(st.slotMin) === n ? ' selected' : '') + '>' + n + '分</option>'; }).join('') +
        '</select></label>' +
      '</section>' +
      '<section class="card"><h3>レジ</h3>' +
        field('釣銭準備金（レジ締めの初期値）', 'floatDefault', { int: true }) +
        '<label class="check"><input type="checkbox" data-chg="set" data-k="recordCard"' + (st.recordCard ? ' checked' : '') + '>カード払いの会計もレジに記録する（会計画面に「カード」ボタンを出す）</label>' +
        '<p class="note">金額はすべて税込で扱います。カードの決済そのものは Square の端末で行います。</p>' +
      '</section>';
  }

  /* ---------- スタッフ ---------- */
  function staffView() {
    var rows = App.s.staff.map(function (x) {
      var colors = App.STAFF_COLORS.map(function (c) {
        return '<button class="dot' + (x.color === c ? ' on' : '') + '" style="--c:' + c + '" data-act="sf-color" data-id="' + h(x.id) + '" data-c="' + c + '" aria-label="色"></button>';
      }).join('');
      return '<div class="list-row' + (x.active === false ? ' off' : '') + '">' +
        '<input type="text" value="' + h(x.name) + '" data-chg="sf-name" data-id="' + h(x.id) + '" aria-label="スタッフ名" autocomplete="off">' +
        '<div class="dots">' + colors + '</div>' +
        '<button data-act="sf-toggle" data-id="' + h(x.id) + '">' + (x.active === false ? '表示する' : '休止') + '</button>' +
        '<button class="danger-text" data-act="sf-del" data-id="' + h(x.id) + '">削除</button></div>';
    }).join('');
    return '<section class="card"><h3>スタッフ</h3>' + (rows || '<p class="empty">スタッフがいません</p>') +
      '<button class="primary" data-act="sf-add">＋ スタッフを追加</button>' +
      '<p class="note">「休止」にすると、会計と予約表の選択肢から外れます（過去の売上はそのまま残ります）。</p></section>';
  }
  function staffOf(el) { return App.staffById(el.dataset.id); }
  App.actions['sf-add'] = function () {
    var n = App.s.staff.length;
    App.s.staff.push({ id: App.uid(), name: 'スタッフ' + (n + 1), color: App.STAFF_COLORS[n % App.STAFF_COLORS.length], active: true });
    App.saveKv('staff'); App.render();
  };
  App.changes['sf-name'] = function (el) { var x = staffOf(el); if (x) { x.name = el.value.trim() || x.name; App.saveKv('staff'); } };
  App.actions['sf-color'] = function (el) { var x = staffOf(el); if (x) { x.color = el.dataset.c; App.saveKv('staff'); App.render(); } };
  App.actions['sf-toggle'] = function (el) { var x = staffOf(el); if (x) { x.active = x.active === false; App.saveKv('staff'); App.render(); } };
  App.actions['sf-del'] = function (el) {
    var x = staffOf(el); if (!x) return;
    App.confirm('「' + x.name + '」を削除します。過去の売上の担当名は残ります。', '削除する', function () {
      App.s.staff = App.s.staff.filter(function (y) { return y.id !== x.id; });
      App.saveKv('staff'); App.render();
    }, true);
  };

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
        '<p>会計 ' + s.sales.length + '件　／　予約 ' + s.reservations.length + '件　／　レジ締め ' + s.closings.length + '日分</p>' +
        '<button class="primary big" data-act="bk-export">バックアップを保存する</button>' +
      '</section>' +
      '<section class="card"><h3>バックアップから戻す</h3>' +
        '<p class="note">いまのデータを、選んだバックアップの内容に丸ごと入れ替えます。</p>' +
        '<label class="filebtn">バックアップのファイルを選ぶ<input type="file" accept=".json,application/json" data-chg="bk-import" hidden></label>' +
      '</section>';
  }
  var KEYS = ['settings', 'cats', 'menu', 'staff'];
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
