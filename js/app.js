/* サロンレジの土台：データの読み込み・保存、画面の切り替え、共通の部品。 */
(function () {
  'use strict';

  var App = window.App = {
    s: {},            // 読み込んだデータ全部
    views: {},        // 画面ごとの描画
    actions: {},      // data-act のボタン
    changes: {},      // data-chg（確定時）
    inputs: {},       // data-inp（入力のたび）
    view: 'register',
    draft: null       // 開いている入力窓の下書き
  };

  /* ---------- 小さな道具 ---------- */
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  App.h = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESC[c]; }); };
  App.yen = function (n) { return '¥' + Math.round(Number(n) || 0).toLocaleString('ja-JP'); };
  App.pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  App.dateStr = function (d) { return d.getFullYear() + '-' + App.pad2(d.getMonth() + 1) + '-' + App.pad2(d.getDate()); };
  App.today = function () { return App.dateStr(new Date()); };
  App.nowTime = function () { var d = new Date(); return App.pad2(d.getHours()) + ':' + App.pad2(d.getMinutes()); };
  App.parseDate = function (s) { var p = s.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); };
  App.addDays = function (s, n) { var d = App.parseDate(s); d.setDate(d.getDate() + n); return App.dateStr(d); };
  var WEEK = ['日', '月', '火', '水', '木', '金', '土'];
  App.dateLabel = function (s) {
    var d = App.parseDate(s);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日(' + WEEK[d.getDay()] + ')';
  };
  App.dateShort = function (s) {
    var d = App.parseDate(s);
    return (d.getMonth() + 1) + '/' + d.getDate() + '(' + WEEK[d.getDay()] + ')';
  };
  /* 25:30 のような夜中過ぎの時刻を 1:30 と書く */
  App.timeLabel = function (min) { return (Math.floor(min / 60) % 24) + ':' + App.pad2(min % 60); };
  App.toMin = function (t) { var p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); };
  App.fromMin = function (m) { return App.pad2(Math.floor(m / 60)) + ':' + App.pad2(m % 60); };
  App.durLabel = function (m) {
    var h = Math.floor(m / 60), r = m % 60;
    return (h ? h + '時間' : '') + (r ? r + '分' : '') || '0分';
  };
  App.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
  App.int = function (v) { var n = parseInt(String(v).replace(/[^\d\-]/g, ''), 10); return isNaN(n) ? 0 : n; };
  App.$ = function (sel) { return document.querySelector(sel); };

  /* ---------- 初期値 ---------- */
  var DEFAULT_SETTINGS = {
    storeName: '',
    bookStartHour: 8,    // 予約表の左端（8:00）
    bookEndHour: 27,     // 予約表の右端（27 = 翌3:00）
    bookRows: 1,         // 予約表の段数（1段 / 2段）
    rangeV: 0,           // 古い右端（翌2:00）を翌3:00 に直したかどうか
    slotMin: 30,
    floatDefault: 30000,
    recordCard: true,
    kaikeio: {
      cashCode: 100, cashName: '現      金', cashSubCode: 0, cashSubName: '',
      salesCode: 500, salesName: '売  上  高', salesSubCode: 0, salesSubName: '',
      taxCode: 11, taxRate: '10%',
      arCode: 130, arName: '売  掛  金', arSubCode: 0, arSubName: '',
      feeCode: 762, feeName: '支払手数料', feeTaxCode: 24, feeTaxRate: '0%',
      deptCode: 0, deptName: '',
      summary: '現金売上', cardSummary: 'カード売上', feeSummary: 'Square決済手数料',
      startSlipNo: 1, outputFee: true, format: 'xlsx'
    }
  };

  function sampleMasters() {
    var cats = [
      { id: 'c1', name: 'カット' }, { id: 'c2', name: 'カラー' }, { id: 'c3', name: 'パーマ' },
      { id: 'c4', name: 'トリートメント' }, { id: 'c5', name: 'その他' }, { id: 'c6', name: '店販' }
    ];
    var m = function (id, catId, name, price, minutes) { return { id: id, catId: catId, name: name, price: price, minutes: minutes }; };
    var menu = [
      m('m1', 'c1', 'カット', 4400, 60), m('m2', 'c1', '前髪カット', 1100, 15), m('m3', 'c1', '学生カット', 3300, 60),
      m('m4', 'c1', 'キッズカット', 2200, 30),
      m('m5', 'c2', 'カラー（全体）', 6600, 90), m('m6', 'c2', 'リタッチ', 4950, 60), m('m7', 'c2', '白髪染め', 5500, 90),
      m('m8', 'c3', 'パーマ', 7700, 120), m('m9', 'c3', '縮毛矯正', 13200, 180),
      m('m10', 'c4', 'トリートメント', 3300, 30), m('m11', 'c4', 'ヘッドスパ', 3300, 30),
      m('m12', 'c5', 'シャンプー・ブロー', 2200, 30),
      m('m14', 'c6', 'シャンプー（店販）', 2750, 0), m('m15', 'c6', 'トリートメント（店販）', 3080, 0)
    ];
    return { cats: cats, menu: menu };
  }

  function merge(base, over) {
    var out = {};
    Object.keys(base).forEach(function (k) {
      var b = base[k], o = over ? over[k] : undefined;
      if (b && typeof b === 'object' && !Array.isArray(b)) out[k] = merge(b, o);
      else out[k] = (o === undefined || o === null) ? b : o;
    });
    return out;
  }

  /* ---------- 読み込みと保存 ---------- */
  App.load = function () {
    return Store.open().then(function () {
      return Promise.all(Store.STORES.map(function (name) { return Store.all(name); }));
    }).then(function (res) {
      var s = App.s, kv = {};
      Store.STORES.forEach(function (name, i) { if (name !== 'kv') s[name] = res[i] || []; });
      (res[Store.STORES.indexOf('kv')] || []).forEach(function (r) { kv[r.id] = r.value; });
      s.settings = merge(DEFAULT_SETTINGS, kv.settings);
      if (!s.settings.rangeV) { // 2026-11-29 予約表の右端を翌2:00 から翌3:00 に広げた
        s.settings.bookEndHour = Math.max(Number(s.settings.bookEndHour) || 0, 27);
        s.settings.rangeV = 1;
        if (kv.settings) Store.put('kv', { id: 'settings', value: s.settings }).catch(App.fail);
      }
      var first = !kv.cats && !kv.menu;
      var sample = sampleMasters();
      s.cats = kv.cats || sample.cats;
      s.menu = kv.menu || sample.menu;
      s.memos = kv.memos || {};
      if (first) return Promise.all(['settings', 'cats', 'menu'].map(App.saveKv));
    });
  };

  App.fail = function (err) {
    console.error(err);
    App.toast('保存に失敗しました：' + (err && err.message ? err.message : err), true);
  };
  App.saveKv = function (key) { return Store.put('kv', { id: key, value: App.s[key] }).catch(App.fail); };
  App.putRecord = function (store, rec) {
    var list = App.s[store], i = list.findIndex(function (r) { return r.id === rec.id; });
    if (i >= 0) list[i] = rec; else list.push(rec);
    return Store.put(store, rec).catch(App.fail);
  };
  App.removeRecord = function (store, id) {
    App.s[store] = App.s[store].filter(function (r) { return r.id !== id; });
    return Store.remove(store, id).catch(App.fail);
  };

  /* ---------- マスタの引き当て ---------- */
  App.menuById = function (id) { return App.s.menu.find(function (x) { return x.id === id; }) || null; };
  App.salesOn = function (date) {
    return App.s.sales.filter(function (x) { return x.date === date; })
      .sort(function (a, b) { return a.ts - b.ts; });
  };
  App.sum = function (list, pick) { return list.reduce(function (t, x) { return t + (pick(x) || 0); }, 0); };

  /* ---------- 画面の切り替え ---------- */
  App.go = function (view) {
    App.view = view;
    document.querySelectorAll('#nav button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.view === view);
    });
    App.render();
    App.$('#main').scrollTop = 0;
  };
  App.render = function () {
    var v = App.views[App.view];
    if (v) v(App.$('#main'));
  };
  App.actions.go = function (el) { App.go(el.dataset.view); };

  /* ---------- 入力窓（モーダル） ---------- */
  App.modal = function (html, opts) {
    var m = App.$('#modal');
    m.innerHTML = '<div class="sheet' + (opts && opts.wide ? ' wide' : '') + '" role="dialog">' + html + '</div>';
    m.hidden = false;
    m.dataset.sticky = opts && opts.sticky ? '1' : '';
  };
  App.closeModal = function () {
    var m = App.$('#modal');
    m.hidden = true; m.innerHTML = '';
    App.draft = null;
  };
  App.actions['modal-close'] = function () { App.closeModal(); };

  App.confirm = function (message, okLabel, onOk, danger) {
    App._onConfirm = onOk;
    App.modal(
      '<h2>確認</h2><p class="confirm-msg">' + App.h(message) + '</p>' +
      '<div class="sheet-btns"><button data-act="modal-close">やめる</button>' +
      '<button class="' + (danger ? 'danger' : 'primary') + '" data-act="confirm-ok">' + App.h(okLabel) + '</button></div>');
  };
  App.actions['confirm-ok'] = function () {
    var fn = App._onConfirm; App._onConfirm = null;
    App.closeModal();
    if (fn) fn();
  };

  /* 下書きの項目を入力のたびに覚える（data-inp="draft" data-f="項目名"） */
  App.inputs.draft = App.changes.draft = function (el) {
    if (!App.draft) return;
    App.draft[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value;
  };

  var toastTimer = null;
  App.toast = function (msg, bad) {
    var t = App.$('#toast');
    t.textContent = msg; t.hidden = false;
    t.classList.toggle('bad', !!bad);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, bad ? 6000 : 2400);
  };

  /* ---------- ファイルを渡す（iPad は共有シート、パソコンはダウンロード） ---------- */
  App.saveFile = function (bytes, filename, mime) {
    var blob = new Blob([bytes], { type: mime });
    var isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIos && navigator.canShare) {
      var file = new File([blob], filename, { type: mime });
      if (navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: filename }).catch(function (e) {
          if (e && e.name !== 'AbortError') download();
        });
      }
    }
    download();
    function download() {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }
    return Promise.resolve();
  };

  /* ---------- 画面の操作をまとめて受ける ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (el) {
      var fn = App.actions[el.dataset.act];
      if (fn) { e.preventDefault(); fn(el, e); }
      return;
    }
    var m = App.$('#modal');
    if (e.target === m && !m.dataset.sticky) App.closeModal();
  });
  document.addEventListener('change', function (e) {
    var el = e.target.closest('[data-chg]');
    if (el && App.changes[el.dataset.chg]) App.changes[el.dataset.chg](el, e);
  });
  document.addEventListener('input', function (e) {
    var el = e.target.closest('[data-inp]');
    if (el && App.inputs[el.dataset.inp]) App.inputs[el.dataset.inp](el, e);
  });

  function tick() {
    var d = new Date();
    App.$('#clock').textContent = App.dateLabel(App.dateStr(d)) + ' ' + App.nowTime();
  }

  App.start = function () {
    App.load().then(function () {
      tick(); setInterval(tick, 20000);
      App.go('register');
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      var secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
      if ('serviceWorker' in navigator && secure) navigator.serviceWorker.register('sw.js').catch(function () {});
    }).catch(function (err) {
      console.error(err);
      App.$('#main').innerHTML = '<p class="loading">データを開けませんでした。Safari の「プライベートブラウズ」では使えません。<br>' +
        App.h(err && err.message ? err.message : err) + '</p>';
    });
  };
})();
