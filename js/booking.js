/* 予約表。お店で何年も使っている紙の予約表と同じ形にする：
   横に1時間ごとの時刻、上下に2日分。1日は「日付と時刻の行」「予約の行」「memo の行」。
   1日は前半と後半の2段に分けて、マスを広くする（8:00〜17:00 と 17:00〜翌2:00 の9時間ずつ）。
   夜中を過ぎた時刻（翌1:00 など）は 25:00 のように、その日の続きとして持つ。 */
(function () {
  'use strict';
  var App = window.App, h = App.h;
  var LABEL_W = 48;      // 左の見出しの幅
  var HEAD_H = 36;       // 日付と時刻の行の高さ
  var resvH = 124;       // 予約の行の高さ（画面の高さに合わせて描くたびに決める）
  var bookDate = null;
  var fitH = null;       // 実際に測った予約表の高さ（描き直すときだけ使う）

  function range() {
    var st = App.s.settings;
    var a = Number(st.bookStartHour), b = Number(st.bookEndHour);
    if (!(b > a)) { a = 8; b = 26; }
    return { open: a * 60, close: b * 60, hours: b - a, startHour: a };
  }
  function resvOn(date) {
    return App.s.reservations.filter(function (r) { return r.date === date; });
  }
  function menuText(r) {
    return (r.menuIds || []).map(function (id) { var m = App.menuById(id); return m ? m.name : null; })
      .filter(Boolean).join('・');
  }

  /* 時間が重なる予約は、行の中で上下に分けて並べる */
  function layout(list) {
    var sorted = list.slice().sort(function (a, b) { return App.toMin(a.start) - App.toMin(b.start); });
    var out = [], cluster = [], clusterEnd = -1, lanes = [];
    function flush() {
      cluster.forEach(function (c) { out.push({ r: c.r, lane: c.lane, lanes: lanes.length }); });
      cluster = []; lanes = []; clusterEnd = -1;
    }
    sorted.forEach(function (r) {
      var st = App.toMin(r.start), en = st + Math.max(15, r.minutes || 0);
      if (cluster.length && st >= clusterEnd) flush();
      var lane = lanes.findIndex(function (end) { return end <= st; });
      if (lane < 0) { lane = lanes.length; lanes.push(en); } else lanes[lane] = en;
      cluster.push({ r: r, lane: lane });
      clusterEnd = Math.max(clusterEnd, en);
    });
    flush();
    return out;
  }

  /* 時間を前半と後半の2段に分ける（18時間なら9時間ずつ） */
  function tiersOf(rg) {
    if (rg.hours < 2) return [rg];
    var first = Math.ceil(rg.hours / 2), mid = rg.open + first * 60;
    return [
      { open: rg.open, close: mid, hours: first, startHour: rg.startHour },
      { open: mid, close: rg.close, hours: rg.hours - first, startHour: rg.startHour + first }
    ];
  }

  function unitMin() { return Math.max(15, Number(App.s.settings.unitMin) || 60); }

  /* 空き時間＝営業時間の中で予約が入っていない時間。過ぎた時間は数えない */
  function gapsFor(date, info, live) {
    var today = App.today();
    if (info.closed || date < today) return [];
    var from = info.open, to = info.close;
    if (date === today) from = Math.max(from, Math.ceil(App.toMin(App.nowTime()) / 15) * 15);
    var busy = live.map(function (r) { var s = App.toMin(r.start); return [s, s + Math.max(15, r.minutes || 0)]; })
      .sort(function (a, b) { return a[0] - b[0]; });
    var gaps = [], cur = from;
    busy.forEach(function (b) {
      if (b[0] > cur) gaps.push([cur, Math.min(b[0], to)]);
      cur = Math.max(cur, b[1]);
    });
    if (cur < to) gaps.push([cur, to]);
    return gaps.filter(function (g) { return g[1] > g[0]; });
  }

  function dayHtml(date, tiers, hw, slot) {
    var info = App.hoursFor(date);
    var live = resvOn(date).filter(function (r) { return r.status !== 'cancel'; });
    var gaps = gapsFor(date, info, live), unit = unitMin();
    var people = App.sum(gaps, function (g) { return Math.floor((g[1] - g[0]) / unit); });
    var over = date < App.today() || (date === App.today() && App.toMin(App.nowTime()) >= info.close);
    var badge = info.closed ? '<em class="sd-off">休み</em>'
      : over ? '' : people ? '<em class="sd-ok">あと' + people + '人</em>' : '<em class="sd-full">満</em>';
    var ctx = { date: date, info: info, live: live, gaps: gaps, unit: unit, badge: badge, tiers: tiers };
    return '<div class="sh-day">' + tiers.map(function (tr, i) { return tierHtml(ctx, tr, hw, slot, i); }).join('') + '</div>';
  }

  function tierHtml(ctx, rg, hw, slot, tierIndex) {
    var date = ctx.date, info = ctx.info, showDate = tierIndex === 0;
    var px = function (m) { return (m - rg.open) / 60 * hw; };
    var width = rg.hours * hw, i, t;
    var memos = App.s.memos[date] || {};

    var hours = '';
    for (i = 0; i < rg.hours; i++) {
      // 幅が狭いときは「10:00」でなく「10」と書く
      hours += '<div class="sh-hour' + (i === 0 ? ' first' : '') + '" style="left:' + (i * hw) + 'px;width:' + hw + 'px">' +
        (hw < 50 ? String((rg.startHour + i) % 24) : App.timeLabel(rg.open + i * 60)) + '</div>';
    }

    var slots = '', n = 0;
    for (t = rg.open; t < rg.close; t += slot, n++) {
      slots += '<button class="sh-slot' + (t % 60 === 0 ? ' hour' : '') + (n === 0 ? ' first' : '') + '" ' +
        'style="left:' + px(t) + 'px;width:' + (slot / 60 * hw) + 'px" data-act="bk-slot" data-date="' + date + '" ' +
        'data-time="' + App.fromMin(t) + '" aria-label="' + App.dateShort(date) + ' ' + App.timeLabel(t) + ' に予約を追加"></button>';
    }
    // お休み・営業時間の外・空き時間を、予約の下に色で塗る
    var band = function (a, b, cls, inner) {
      a = Math.max(a, rg.open); b = Math.min(b, rg.close);
      return b > a ? '<div class="' + cls + '" style="left:' + px(a) + 'px;width:' + (px(b) - px(a)) + 'px">' + (inner || '') + '</div>' : '';
    };
    var shade = '';
    if (info.closed) shade = band(rg.open, rg.close, 'sh-closed', showDate ? h(info.label) : '');
    else {
      shade = band(rg.open, info.open, 'sh-off') + band(info.close, rg.close, 'sh-off');
      ctx.gaps.forEach(function (g) {
        var len = g[1] - g[0], ok = len >= ctx.unit;
        // 2段にまたがる空きは、長いほうの段にだけ数を書く
        var pieces = ctx.tiers.map(function (tr) { return Math.max(0, Math.min(g[1], tr.close) - Math.max(g[0], tr.open)); });
        var labelHere = pieces.indexOf(Math.max.apply(null, pieces)) === tierIndex;
        var text = ok && labelHere ? '<b>あと' + Math.floor(len / ctx.unit) + '人</b><span>空き ' + App.durLabel(len) + '</span>' : '';
        shade += band(g[0], g[1], 'sh-free' + (ok ? '' : ' short'), text);
      });
    }
    var live = ctx.live;
    var inner = resvH - 8;
    var blocks = layout(live).map(function (b) {
      var r = b.r, s = App.toMin(r.start);
      var start = Math.max(rg.open, s), end = Math.min(rg.close, s + Math.max(15, r.minutes || 0));
      if (end <= rg.open || start >= rg.close) return '';
      var lh = inner / b.lanes;
      return '<button class="bk-resv' + (r.status === 'done' ? ' done' : '') + '" data-act="bk-open" data-id="' + h(r.id) + '" ' +
        'style="left:' + (px(start) + 2) + 'px;width:' + (px(end) - px(start) - 4) + 'px;top:' + (4 + b.lane * lh) + 'px;height:' + (lh - 3) + 'px">' +
        '<b>' + h(r.customer || '（名前なし）') + (r.status === 'done' ? ' ✓' : '') + '</b>' +
        '<small>' + App.timeLabel(s) + '〜' + App.timeLabel(s + (r.minutes || 0)) + '</small>' +
        '<span>' + h(menuText(r) || r.memo || '') + '</span></button>';
    }).join('');
    var now = '';
    if (date === App.today()) {
      var nm = App.toMin(App.nowTime());
      if (nm >= rg.open && nm <= rg.close) now = '<div class="bk-now" style="left:' + px(nm) + 'px"></div>';
    }

    var memoCells = '';
    for (i = 0; i < rg.hours; i++) {
      var key = String(rg.open + i * 60), text = memos[key] || '';
      memoCells += '<button class="sh-memo' + (i === 0 ? ' first' : '') + '" style="left:' + (i * hw) + 'px;width:' + hw + 'px" ' +
        'data-act="bk-memo" data-date="' + date + '" data-key="' + key + '" aria-label="' + App.timeLabel(Number(key)) + ' の memo">' + h(text) + '</button>';
    }

    return '<div class="sh-tier">' +
      '<div class="sh-row sh-head">' + (showDate
        ? '<button class="sh-label sh-date' + (info.exception ? ' ex' : '') + '" data-act="bk-dayrule" data-date="' + date + '" aria-label="' + App.dateShort(date) + ' の営業を変える">' +
            App.dateShort(date) + ctx.badge + '</button>'
        : '<div class="sh-label sh-date"></div>') +
        '<div class="sh-track" style="width:' + width + 'px">' + hours + '</div></div>' +
      '<div class="sh-row sh-resv" style="height:' + resvH + 'px"><div class="sh-label"><span class="sh-vert">予約</span></div>' +
        '<div class="sh-track" style="width:' + width + 'px">' + shade + slots + blocks + now + '</div></div>' +
      '<div class="sh-row sh-memorow" style="height:' + Math.round(resvH * 0.62) + 'px"><div class="sh-label"><span class="sh-vert">memo</span></div>' +
        '<div class="sh-track" style="width:' + width + 'px">' + memoCells + '</div></div>' +
    '</div>';
  }

  /* ---------- iPhone：1日分を縦に（上から下へ時刻）。空き・お休みの色は iPad と同じ ---------- */
  var HH = 56;               // 1時間の高さ
  var phoneScroll = {};      // 日ごとの縦のスクロール位置
  function phoneView(main) {
    var rg = range(), slot = Number(App.s.settings.slotMin) || 30, date = bookDate;
    var info = App.hoursFor(date);
    var all = resvOn(date);
    var live = all.filter(function (r) { return r.status !== 'cancel'; });
    var cancelled = all.filter(function (r) { return r.status === 'cancel'; });
    var gaps = gapsFor(date, info, live), unit = unitMin();
    var people = App.sum(gaps, function (g) { return Math.floor((g[1] - g[0]) / unit); });
    var over = date < App.today() || (date === App.today() && App.toMin(App.nowTime()) >= info.close);
    var badge = info.closed ? '<em class="sd-off">' + h(info.label) + '</em>'
      : over ? '' : people ? '<em class="sd-ok">あと' + people + '人</em>' : '<em class="sd-full">満</em>';
    var py = function (m) { return (m - rg.open) / 60 * HH; };
    var i, t, n;

    var times = '', memoCells = '', memos = App.s.memos[date] || {};
    for (i = 0; i < rg.hours; i++) {
      times += '<div class="ph-time' + (i === 0 ? ' first' : '') + '" style="top:' + (i * HH) + 'px">' + App.timeLabel(rg.open + i * 60) + '</div>';
      var key = String(rg.open + i * 60);
      memoCells += '<button class="ph-memo' + (i === 0 ? ' first' : '') + '" style="top:' + (i * HH) + 'px" data-act="bk-memo" data-date="' + date + '" data-key="' + key + '" aria-label="' + App.timeLabel(Number(key)) + ' の memo">' + h(memos[key] || '') + '</button>';
    }
    var band = function (a, b, cls, inner) {
      a = Math.max(a, rg.open); b = Math.min(b, rg.close);
      return b > a ? '<div class="' + cls + '" style="top:' + py(a) + 'px;height:' + (py(b) - py(a)) + 'px">' + (inner || '') + '</div>' : '';
    };
    var shade = '';
    if (info.closed) shade = band(rg.open, rg.close, 'sh-closed', h(info.label));
    else {
      shade = band(rg.open, info.open, 'sh-off') + band(info.close, rg.close, 'sh-off');
      gaps.forEach(function (g) {
        var len = g[1] - g[0], ok = len >= unit;
        shade += band(g[0], g[1], 'sh-free' + (ok ? '' : ' short'), ok ? '<b>あと' + Math.floor(len / unit) + '人</b><span>空き ' + App.durLabel(len) + '</span>' : '');
      });
    }
    var slots = '';
    for (t = rg.open, n = 0; t < rg.close; t += slot, n++) {
      slots += '<button class="ph-slot' + (t % 60 === 0 ? ' hour' : '') + (n === 0 ? ' first' : '') + '" style="top:' + py(t) + 'px;height:' + (slot / 60 * HH) + 'px" ' +
        'data-act="bk-slot" data-date="' + date + '" data-time="' + App.fromMin(t) + '" aria-label="' + App.timeLabel(t) + ' に予約を追加"></button>';
    }
    var blocks = layout(live).map(function (b) {
      var r = b.r, s = App.toMin(r.start);
      var start = Math.max(rg.open, s), end = Math.min(rg.close, s + Math.max(15, r.minutes || 0));
      if (end <= rg.open || start >= rg.close) return '';
      var w = 100 / b.lanes;
      return '<button class="bk-resv' + (r.status === 'done' ? ' done' : '') + '" data-act="bk-open" data-id="' + h(r.id) + '" ' +
        'style="top:' + (py(start) + 2) + 'px;height:' + (py(end) - py(start) - 4) + 'px;left:calc(' + (b.lane * w) + '% + 3px);width:calc(' + w + '% - 6px)">' +
        '<b>' + h(r.customer || '（名前なし）') + (r.status === 'done' ? ' ✓' : '') + '</b>' +
        '<small>' + App.timeLabel(s) + '〜' + App.timeLabel(s + (r.minutes || 0)) + '</small>' +
        '<span>' + h(menuText(r) || r.memo || '') + '</span></button>';
    }).join('');
    var now = '';
    if (date === App.today()) {
      var nm = App.toMin(App.nowTime());
      if (nm >= rg.open && nm <= rg.close) now = '<div class="bk-now" style="top:' + py(nm) + 'px"></div>';
    }

    main.innerHTML = '<div class="ph">' +
      '<div class="ph-bar">' +
        '<button data-act="bk-move" data-d="-1" aria-label="前の日">‹</button>' +
        '<button class="ph-date' + (info.exception ? ' ex' : '') + '" data-act="bk-dayrule" data-date="' + date + '">' + App.dateLabel(date) + badge + '</button>' +
        '<button data-act="bk-move" data-d="1" aria-label="次の日">›</button>' +
      '</div>' +
      '<div class="ph-bar2">' +
        '<button data-act="bk-today"' + (date === App.today() ? ' disabled' : '') + '>今日</button>' +
        '<input type="date" value="' + date + '" data-chg="bk-date" aria-label="日付">' +
        '<button class="primary" data-act="bk-new">＋ 予約</button>' +
      '</div>' +
      '<div class="ph-scroll"><div class="ph-grid" style="height:' + (rg.hours * HH) + 'px">' +
        '<div class="ph-times">' + times + '</div>' +
        '<div class="ph-track">' + shade + slots + blocks + now + '</div>' +
        '<div class="ph-memos">' + memoCells + '</div>' +
      '</div></div>' +
      (cancelled.length ? '<div class="bk-cancelled">キャンセル済み：' + cancelled.map(function (r) {
        return '<button data-act="bk-open" data-id="' + h(r.id) + '">' + App.timeLabel(App.toMin(r.start)) + ' ' + h(r.customer || '（名前なし）') + '</button>';
      }).join('') + '</div>' : '') +
    '</div>';

    // 同じ日は前の位置のまま、日を変えたら今の時刻（今日）か開店の少し前から見せる
    var sc = main.querySelector('.ph-scroll');
    if (phoneScroll[date] !== undefined) sc.scrollTop = phoneScroll[date];
    else {
      var target = date === App.today() ? App.toMin(App.nowTime()) - 60 : (info.closed ? 10 * 60 : info.open) - 30;
      sc.scrollTop = Math.max(0, py(Math.max(rg.open, target)));
    }
    phoneScroll[date] = sc.scrollTop;
    sc.addEventListener('scroll', function () { phoneScroll[date] = sc.scrollTop; }, { passive: true });
  }

  App.views.booking = function (main) {
    if (!bookDate) bookDate = App.today();
    if (App.isPhone) return phoneView(main);
    var rg = range(), slot = Number(App.s.settings.slotMin) || 30;
    var tiers = tiersOf(rg);
    var next = App.addDays(bookDate, 1);
    var avail = main.clientWidth - 32 - LABEL_W - 4;
    // 全部の時間が、横にずらさなくても1画面に入る幅にする（長いほうの段に合わせる）
    var hw = Math.max(30, avail / tiers[0].hours);
    // 紙と同じく、2日分で画面の縦がちょうど埋まる高さにする（予約：memo ＝ 1：0.62）
    var availH = fitH !== null ? fitH : main.clientHeight - 12 - 58 - 18 - 4;
    var perTier = availH / 2 / tiers.length;
    resvH = Math.max(56, Math.min(220, Math.floor((perTier - HEAD_H - 3) / 1.62)));
    var days = [bookDate, next];
    var all = resvOn(bookDate).concat(resvOn(next));
    var live = all.filter(function (r) { return r.status !== 'cancel'; });
    var cancelled = all.filter(function (r) { return r.status === 'cancel'; });

    main.innerHTML =
      '<div class="bk">' +
        '<div class="toolbar">' +
          '<button data-act="bk-move" data-d="-1">‹ 前日</button>' +
          '<button data-act="bk-today"' + (bookDate === App.today() ? ' disabled' : '') + '>今日</button>' +
          '<button data-act="bk-move" data-d="1">翌日 ›</button>' +
          '<input type="date" value="' + bookDate + '" data-chg="bk-date" aria-label="日付">' +
          '<strong class="tb-title">' + App.dateLabel(bookDate) + '・' + App.dateLabel(next) + '</strong>' +
          '<span class="tb-count">予約 ' + live.length + '件</span>' +
          '<button class="primary" data-act="bk-new">＋ 予約を追加</button>' +
        '</div>' +
        '<div class="bk-scroll"><div class="bk-sheet compact">' +
          days.map(function (d) { return dayHtml(d, tiers, hw, slot); }).join('') +
        '</div></div>' +
        (cancelled.length ? '<div class="bk-cancelled">キャンセル済み：' + cancelled.map(function (r) {
          return '<button data-act="bk-open" data-id="' + h(r.id) + '">' + App.dateShort(r.date) + ' ' + App.timeLabel(App.toMin(r.start)) + ' ' + h(r.customer || '（名前なし）') + '</button>';
        }).join('') + '</div>' : '') +
      '</div>';

    // 上の帯が2行に折り返したときなどは、実際の高さを測ってもう一度描く
    if (fitH === null) {
      var real = main.querySelector('.bk-scroll').clientHeight - 2;
      if (Math.abs(real - availH) > 2) { fitH = real; App.views.booking(main); fitH = null; }
    }
  };

  /* iPad を縦横に回したら、時刻の幅を合わせ直す */
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (App.view === 'booking' && App.$('#modal').hidden) App.render(); }, 200);
  });

  App.actions['bk-move'] = function (el) { bookDate = App.addDays(bookDate, Number(el.dataset.d)); App.render(); };
  App.actions['bk-today'] = function () { bookDate = App.today(); App.render(); };
  App.changes['bk-date'] = function (el) { if (el.value) { bookDate = el.value; App.render(); } };

  /* ---------- 日ごとの例外（日付を押す）：臨時休業・臨時営業・時間の変更 ---------- */
  App.actions['bk-dayrule'] = function (el) {
    var date = el.dataset.date, ex = App.s.dayRules[date], base = App.hoursFor(date, true);
    App.draft = {
      date: date, mode: ex ? (ex.closed ? 'closed' : 'open') : 'normal',
      open: ex && !ex.closed ? Number(ex.open) : base.open, close: ex && !ex.closed ? Number(ex.close) : base.close
    };
    drawDayRule();
  };
  function drawDayRule() {
    var d = App.draft, base = App.hoursFor(d.date, true), rg = range();
    var usual = base.closed ? base.label : App.timeLabel(base.open) + '〜' + App.timeLabel(base.close) + (base.label ? '（' + base.label + '）' : '');
    var seg = [['normal', 'いつもどおり'], ['closed', '休みにする'], ['open', '時間を決めて営業']].map(function (m) {
      return '<button class="' + (d.mode === m[0] ? 'on' : '') + '" data-act="dr-mode" data-m="' + m[0] + '">' + m[1] + '</button>';
    }).join('');
    App.modal(
      '<h2>' + App.dateLabel(d.date) + ' の営業</h2>' +
      '<p class="note">いつもは：' + h(usual) + '</p>' +
      '<div class="seg">' + seg + '</div>' +
      (d.mode === 'open'
        ? '<div class="form2"><label>開店<select data-chg="dr-time" data-f="open">' + App.timeOptions(d.open, rg.open, rg.close) + '</select></label>' +
          '<label>閉店<select data-chg="dr-time" data-f="close">' + App.timeOptions(d.close, rg.open, rg.close) + '</select></label></div>'
        : '') +
      '<p class="note">稼ぎ時の定休日の営業や、年末年始のお休みなどに使います。</p>' +
      '<div class="sheet-btns"><button data-act="modal-close">やめる</button><button class="primary" data-act="dr-ok">保存</button></div>');
  }
  App.actions['dr-mode'] = function (el) { App.draft.mode = el.dataset.m; drawDayRule(); };
  App.changes['dr-time'] = function (el) { App.draft[el.dataset.f] = Number(el.value); };
  App.actions['dr-ok'] = function () {
    var d = App.draft;
    if (d.mode === 'open' && !(d.close > d.open)) { App.toast('閉店は開店より後にしてください', true); return; }
    if (d.mode === 'normal') delete App.s.dayRules[d.date];
    else App.s.dayRules[d.date] = d.mode === 'closed' ? { closed: true } : { open: d.open, close: d.close };
    App.saveKv('dayRules');
    App.closeModal(); App.render();
    App.toast(App.dateShort(d.date) + '：' + (d.mode === 'normal' ? 'いつもどおりに戻しました' : d.mode === 'closed' ? '休みにしました' : App.timeLabel(d.open) + '〜' + App.timeLabel(d.close) + ' で営業'));
  };

  /* ---------- memo の行 ---------- */
  App.actions['bk-memo'] = function (el) {
    var date = el.dataset.date, key = el.dataset.key;
    var cur = (App.s.memos[date] || {})[key] || '';
    App.draft = { date: date, key: key, text: cur };
    App.modal(
      '<h2>memo　' + App.dateShort(date) + ' ' + App.timeLabel(Number(key)) + '</h2>' +
      '<textarea rows="4" data-inp="draft" data-f="text">' + h(cur) + '</textarea>' +
      '<div class="sheet-btns"><button data-act="modal-close">やめる</button><button class="primary" data-act="bk-memo-ok">保存</button></div>');
    var ta = App.$('#modal textarea');
    if (ta) ta.focus();
  };
  App.actions['bk-memo-ok'] = function () {
    var d = App.draft, memos = App.s.memos, text = String(d.text || '').trim();
    if (text) (memos[d.date] = memos[d.date] || {})[d.key] = text;
    else if (memos[d.date]) {
      delete memos[d.date][d.key];
      if (!Object.keys(memos[d.date]).length) delete memos[d.date];
    }
    App.saveKv('memos');
    App.closeModal(); App.render();
  };

  /* ---------- 予約の入力窓 ---------- */
  function openForm(r) {
    App.draft = {
      id: r.id || null, date: r.date, start: r.start, minutes: String(r.minutes || 60),
      customer: r.customer || '', phone: r.phone || '',
      menuIds: (r.menuIds || []).slice(), memo: r.memo || '', status: r.status || 'booked',
      saleId: r.saleId || null, minutesTouched: !!r.id
    };
    drawForm();
  }
  function drawForm() {
    var d = App.draft, rg = range();
    var timeOpts = '', t;
    var startMin = App.toMin(d.start);
    for (t = Math.min(rg.open, startMin); t < Math.max(rg.close, startMin + 15); t += 15) {
      timeOpts += '<option value="' + App.fromMin(t) + '"' + (t === startMin ? ' selected' : '') + '>' +
        (t >= 1440 ? '翌' : '') + App.timeLabel(t) + '</option>';
    }
    var durOpts = '', cur = Number(d.minutes);
    for (t = 15; t <= 480; t += 15) {
      durOpts += '<option value="' + t + '"' + (t === cur ? ' selected' : '') + '>' + App.durLabel(t) + '</option>';
    }
    var chips = App.s.menu.filter(function (m) { return m.minutes > 0 || d.menuIds.indexOf(m.id) >= 0; }).map(function (m) {
      return '<button class="chip' + (d.menuIds.indexOf(m.id) >= 0 ? ' on' : '') + '" data-act="rv-menu" data-id="' + h(m.id) + '">' + h(m.name) + '</button>';
    }).join('');
    var existing = !!d.id;
    App.modal(
      '<h2>' + (existing ? '予約の内容' : '予約を追加') + (d.status === 'done' ? '（会計済み）' : d.status === 'cancel' ? '（キャンセル済み）' : '') + '</h2>' +
      '<div class="form2">' +
        '<label>お客様名<input type="text" data-inp="draft" data-f="customer" value="' + h(d.customer) + '" autocomplete="off"></label>' +
        '<label>電話番号<input type="tel" data-inp="draft" data-f="phone" value="' + h(d.phone) + '" autocomplete="off"></label>' +
        '<label>日付<input type="date" data-chg="draft" data-f="date" value="' + h(d.date) + '"></label>' +
        '<label>開始<select data-chg="draft" data-f="start">' + timeOpts + '</select></label>' +
        '<label>所要時間<select data-chg="rv-minutes">' + durOpts + '</select></label>' +
      '</div>' +
      '<div class="field-label">メニュー（押して選ぶ。所要時間は自動で合計します）</div>' +
      '<div class="chips wrap">' + chips + '</div>' +
      '<label>メモ<input type="text" data-inp="draft" data-f="memo" value="' + h(d.memo) + '" autocomplete="off"></label>' +
      '<div class="sheet-btns">' +
        (existing ? '<button class="danger-text" data-act="rv-delete">削除</button>' : '') +
        (existing && d.status === 'booked' ? '<button data-act="rv-cancel">キャンセルにする</button>' : '') +
        (existing && d.status === 'cancel' ? '<button data-act="rv-restore">予約に戻す</button>' : '') +
        '<span class="grow"></span>' +
        '<button data-act="modal-close">閉じる</button>' +
        '<button class="primary" data-act="rv-save">保存</button>' +
        (d.status === 'booked' && !App.isPhone ? '<button class="primary alt" data-act="rv-checkout">会計へ</button>' : '') +
      '</div>',
      { wide: true });
  }

  App.actions['bk-slot'] = function (el) {
    openForm({ date: el.dataset.date, start: el.dataset.time, minutes: 60 });
  };
  App.actions['bk-new'] = function () {
    var rg = range(), start = App.fromMin(Math.max(rg.open, 10 * 60));
    if (bookDate === App.today()) {
      var now = Math.ceil(App.toMin(App.nowTime()) / 15) * 15;
      if (now >= rg.open && now < rg.close) start = App.fromMin(now);
    }
    openForm({ date: bookDate, start: start, minutes: 60 });
  };
  App.actions['bk-open'] = function (el) {
    var r = App.s.reservations.find(function (x) { return x.id === el.dataset.id; });
    if (r) openForm(r);
  };
  App.changes['rv-minutes'] = function (el) { App.draft.minutes = el.value; App.draft.minutesTouched = true; };
  App.actions['rv-menu'] = function (el) {
    var d = App.draft, i = d.menuIds.indexOf(el.dataset.id);
    if (i >= 0) d.menuIds.splice(i, 1); else d.menuIds.push(el.dataset.id);
    if (!d.minutesTouched) {
      var total = App.sum(d.menuIds, function (id) { var m = App.menuById(id); return m ? m.minutes : 0; });
      d.minutes = String(Math.min(480, Math.max(15, Math.ceil((total || 60) / 15) * 15)));
    }
    drawForm();
  };

  function saveDraft(status) {
    var d = App.draft;
    if (!d.date) { App.toast('日付を入れてください', true); return null; }
    var rec = {
      id: d.id || App.uid(), date: d.date, start: d.start, minutes: Number(d.minutes) || 60,
      customer: d.customer.trim(), phone: d.phone.trim(),
      menuIds: d.menuIds.slice(), memo: d.memo.trim(), status: status || d.status, saleId: d.saleId || null
    };
    App.putRecord('reservations', rec);
    return rec;
  }
  App.actions['rv-save'] = function () {
    var rec = saveDraft();
    if (!rec) return;
    // 画面に出ている2日のどちらでもない日にした予約は、その日を開いて見せる
    if (rec.date !== bookDate && rec.date !== App.addDays(bookDate, 1)) bookDate = rec.date;
    App.closeModal(); App.render(); App.toast('予約を保存しました');
  };
  App.actions['rv-cancel'] = function () {
    if (saveDraft('cancel')) { App.closeModal(); App.render(); App.toast('キャンセルにしました'); }
  };
  App.actions['rv-restore'] = function () {
    if (saveDraft('booked')) { App.closeModal(); App.render(); }
  };
  App.actions['rv-delete'] = function () {
    var id = App.draft.id;
    App.confirm('この予約を削除します。元に戻せません。', '削除する', function () {
      App.removeRecord('reservations', id); App.render();
    }, true);
  };
  /* 予約の内容を会計の画面へ運ぶ */
  App.actions['rv-checkout'] = function () {
    var rec = saveDraft();
    if (!rec) return;
    var t = App.newTicket();
    t.customer = rec.customer; t.resvId = rec.id;
    rec.menuIds.forEach(function (id) {
      var m = App.menuById(id);
      if (m) t.items.push({ menuId: m.id, catId: m.catId, name: m.name, price: m.price, qty: 1 });
    });
    App.ticket = t;
    App.closeModal();
    App.go('register');
  };
})();
