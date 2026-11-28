/* 予約表（1日を、担当ごとの列と時間の行で見る）。 */
(function () {
  'use strict';
  var App = window.App, h = App.h;
  var ROW_H = 46;         // 1コマの高さ（px）
  var bookDate = null;

  function resvOn(date) {
    return App.s.reservations.filter(function (r) { return r.date === date; });
  }
  function menuText(r) {
    var names = (r.menuIds || []).map(function (id) { var m = App.menuById(id); return m ? m.name : null; }).filter(Boolean);
    return names.join('・');
  }

  /* 同じ列で時間が重なる予約を横に並べる */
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

  App.views.booking = function (main) {
    if (!bookDate) bookDate = App.today();
    var st = App.s.settings, slot = Number(st.slotMin) || 30;
    var open = App.toMin(st.openTime), close = App.toMin(st.closeTime);
    if (close <= open) close = open + 60;
    var all = resvOn(bookDate);
    var live = all.filter(function (r) { return r.status !== 'cancel'; });
    var cancelled = all.filter(function (r) { return r.status === 'cancel'; });
    var cols = App.activeStaff().map(function (x) { return { id: x.id, name: x.name, color: x.color }; });
    cols.push({ id: '', name: '指名なし', color: '#8a8178' });
    var colIds = cols.map(function (c) { return c.id; });
    var height = Math.ceil((close - open) / slot) * ROW_H;
    var px = function (min) { return (min - open) / slot * ROW_H; };

    var times = '';
    for (var t = open; t < close; t += slot) {
      times += '<div class="bk-time" style="top:' + px(t) + 'px">' + (t % 60 === 0 || slot >= 30 ? App.fromMin(t) : '') + '</div>';
    }

    var colsHtml = cols.map(function (c) {
      var slots = '';
      for (var t = open; t < close; t += slot) {
        slots += '<button class="bk-slot' + (t % 60 === 0 ? ' hour' : '') + '" style="top:' + px(t) + 'px;height:' + ROW_H + 'px" ' +
          'data-act="bk-slot" data-staff="' + h(c.id) + '" data-time="' + App.fromMin(t) + '" aria-label="' + h(c.name) + ' ' + App.fromMin(t) + ' に予約を追加"></button>';
      }
      var mine = live.filter(function (r) {
        return (colIds.indexOf(r.staffId || '') >= 0 ? (r.staffId || '') : '') === c.id;
      });
      var blocks = layout(mine).map(function (b) {
        var r = b.r, start = Math.max(open, App.toMin(r.start));
        var end = Math.min(close, App.toMin(r.start) + Math.max(15, r.minutes || 0));
        if (end <= open || start >= close) return '';
        var w = 100 / b.lanes;
        return '<button class="bk-resv' + (r.status === 'done' ? ' done' : '') + '" data-act="bk-open" data-id="' + h(r.id) + '" ' +
          'style="--c:' + h(c.color) + ';top:' + px(start) + 'px;height:' + (px(end) - px(start) - 2) + 'px;left:calc(' + (b.lane * w) + '% + 2px);width:calc(' + w + '% - 4px)">' +
          '<b>' + h(r.start) + ' ' + h(r.customer || '（名前なし）') + (r.status === 'done' ? ' ✓' : '') + '</b>' +
          '<span>' + h(menuText(r) || r.memo || '') + '</span></button>';
      }).join('');
      return '<div class="bk-col" style="height:' + height + 'px">' + slots + blocks + '</div>';
    }).join('');

    var nowLine = '';
    if (bookDate === App.today()) {
      var now = App.toMin(App.nowTime());
      if (now >= open && now <= close) nowLine = '<div class="bk-now" style="top:' + px(now) + 'px"></div>';
    }

    var heads = cols.map(function (c) {
      return '<div class="bk-colhead" style="--c:' + h(c.color) + '">' + h(c.name) + '</div>';
    }).join('');

    main.innerHTML =
      '<div class="bk">' +
        '<div class="toolbar">' +
          '<button data-act="bk-move" data-d="-1">‹ 前日</button>' +
          '<button data-act="bk-today"' + (bookDate === App.today() ? ' disabled' : '') + '>今日</button>' +
          '<button data-act="bk-move" data-d="1">翌日 ›</button>' +
          '<input type="date" value="' + bookDate + '" data-chg="bk-date" aria-label="日付">' +
          '<strong class="tb-title">' + App.dateLabel(bookDate) + '</strong>' +
          '<span class="tb-count">予約 ' + live.length + '件</span>' +
          '<button class="primary" data-act="bk-new">＋ 予約を追加</button>' +
        '</div>' +
        '<div class="bk-scroll">' +
          '<div class="bk-grid" style="grid-template-columns:58px repeat(' + cols.length + ',minmax(150px,1fr))">' +
            '<div class="bk-corner"></div>' + heads +
            '<div class="bk-times" style="height:' + height + 'px">' + times + '</div>' + colsHtml +
            (nowLine ? '<div class="bk-nowwrap">' + nowLine + '</div>' : '') +
          '</div>' +
        '</div>' +
        (cancelled.length ? '<div class="bk-cancelled">キャンセル済み：' + cancelled.map(function (r) {
          return '<button data-act="bk-open" data-id="' + h(r.id) + '">' + h(r.start) + ' ' + h(r.customer || '（名前なし）') + '</button>';
        }).join('') + '</div>' : '') +
      '</div>';
  };

  App.actions['bk-move'] = function (el) { bookDate = App.addDays(bookDate, Number(el.dataset.d)); App.render(); };
  App.actions['bk-today'] = function () { bookDate = App.today(); App.render(); };
  App.changes['bk-date'] = function (el) { if (el.value) { bookDate = el.value; App.render(); } };

  /* ---------- 予約の入力窓 ---------- */
  function openForm(r) {
    App.draft = {
      id: r.id || null, date: r.date, start: r.start, minutes: String(r.minutes || 60),
      staffId: r.staffId || '', customer: r.customer || '', phone: r.phone || '',
      menuIds: (r.menuIds || []).slice(), memo: r.memo || '', status: r.status || 'booked',
      saleId: r.saleId || null, minutesTouched: !!r.id
    };
    drawForm();
  }
  function drawForm() {
    var d = App.draft, st = App.s.settings;
    var open = App.toMin(st.openTime), close = App.toMin(st.closeTime);
    var timeOpts = '', t;
    var startMin = App.toMin(d.start);
    for (t = Math.min(open, startMin); t < Math.max(close, startMin + 15); t += 15) {
      timeOpts += '<option' + (t === startMin ? ' selected' : '') + '>' + App.fromMin(t) + '</option>';
    }
    var durOpts = '', cur = Number(d.minutes);
    for (t = 15; t <= 480; t += 15) {
      durOpts += '<option value="' + t + '"' + (t === cur ? ' selected' : '') + '>' + App.durLabel(t) + '</option>';
    }
    var staffOpts = '<option value="">指名なし</option>' + App.activeStaff().map(function (x) {
      return '<option value="' + h(x.id) + '"' + (x.id === d.staffId ? ' selected' : '') + '>' + h(x.name) + '</option>';
    }).join('');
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
        '<label>担当<select data-chg="draft" data-f="staffId">' + staffOpts + '</select></label>' +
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
        (d.status === 'booked' ? '<button class="primary alt" data-act="rv-checkout">会計へ</button>' : '') +
      '</div>',
      { wide: true });
  }

  App.actions['bk-slot'] = function (el) {
    openForm({ date: bookDate, start: el.dataset.time, staffId: el.dataset.staff, minutes: 60 });
  };
  App.actions['bk-new'] = function () {
    var st = App.s.settings, start = st.openTime;
    if (bookDate === App.today()) {
      var now = Math.ceil(App.toMin(App.nowTime()) / 15) * 15;
      if (now >= App.toMin(st.openTime) && now < App.toMin(st.closeTime)) start = App.fromMin(now);
    }
    openForm({ date: bookDate, start: start, staffId: '', minutes: 60 });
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
      staffId: d.staffId || '', customer: d.customer.trim(), phone: d.phone.trim(),
      menuIds: d.menuIds.slice(), memo: d.memo.trim(), status: status || d.status, saleId: d.saleId || null
    };
    App.putRecord('reservations', rec);
    return rec;
  }
  App.actions['rv-save'] = function () {
    var rec = saveDraft();
    if (!rec) return;
    bookDate = rec.date;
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
    t.customer = rec.customer; t.staffId = rec.staffId; t.resvId = rec.id;
    rec.menuIds.forEach(function (id) {
      var m = App.menuById(id);
      if (m) t.items.push({ menuId: m.id, catId: m.catId, name: m.name, price: m.price, qty: 1 });
    });
    App.ticket = t;
    App.closeModal();
    App.go('register');
  };
})();
