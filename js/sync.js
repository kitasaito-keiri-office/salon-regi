/* お店の iPad・家の iPhone・経理（松山さん）のパソコンで、同じ内容を見るための仕組み。
   合わせるもの：予約・会計・レジの入出金・レジ締め（1件ずつ）と、memo・臨時の営業（まとめて1つ）。
   メニュー・会計王の科目などの設定は、それぞれの端末の中だけ。
   置き場所（Firebase）とのやりとりは adapter に任せ、ここはどちらの内容を残すかだけを決める：
   - 1件ずつのものは、updatedAt（最後に直した時刻）が新しいほうを残す
   - memo と臨時の営業は、まとめて1つとして新しいほうを残す
   - 置き場所から消えた予約は、一度でも合わせたことがあるものだけ消す（まだ送っていない予約は送る） */
(function () {
  'use strict';
  var App = window.App;
  var LISTS = ['reservations', 'sales', 'cashMoves', 'closings'];
  var DOCS = ['memos', 'dayRules'];
  var S = App.sync = {
    state: 'off',        // off / connecting / online / error
    error: '',
    pending: 0,          // 送っている途中の数
    adapter: null,
    dirty: false
  };
  var unsubs = [], serverChecked = {};

  function meta() { return App.s.syncMeta || (App.s.syncMeta = {}); }
  function saveMeta() { return Store.put('kv', { id: 'syncMeta', value: App.s.syncMeta }).catch(App.fail); }
  function plain(rec) {
    var out = {};
    Object.keys(rec).forEach(function (k) { if (k !== '_synced' && rec[k] !== undefined) out[k] = rec[k]; });
    return out;
  }
  function changed() {
    if (App.view === 'booking' && App.$('#modal').hidden) App.render();
    else S.dirty = true;
    if (App.view === 'cloud' || (App.view === 'settings' && App.settingsTab === 'cloud')) App.render();
  }
  function track(promise) {
    S.pending += 1;
    return promise.then(function () { S.pending -= 1; }, function (err) {
      S.pending -= 1; S.state = 'error'; S.error = String(err && err.message || err); changed(); throw err;
    });
  }
  function storeLocal(name, rec) {
    var list = App.s[name], i = list.findIndex(function (r) { return r.id === rec.id; });
    if (i >= 0) list[i] = rec; else list.push(rec);
    return Store.put(name, rec).catch(App.fail);
  }
  function removeLocal(name, id) {
    App.s[name] = App.s[name].filter(function (r) { return r.id !== id; });
    return Store.remove(name, id).catch(App.fail);
  }

  /* ---------- 送る ---------- */
  function pushRec(name, rec) {
    if (!S.adapter) return;
    track(S.adapter.put(name, rec.id, plain(rec))).then(function () {
      var cur = App.s[name].find(function (r) { return r.id === rec.id; });
      if (cur && cur.updatedAt === rec.updatedAt && !cur._synced) { cur._synced = true; Store.put(name, cur).catch(App.fail); }
    }).catch(function () {});
  }
  function pushDoc(key) {
    if (!S.adapter) return;
    var m = meta()[key] || (meta()[key] = { updatedAt: 0, synced: false });
    var at = m.updatedAt || Date.now();
    track(S.adapter.putDoc(key, { data: App.s[key] || {}, updatedAt: at })).then(function () {
      if (meta()[key].updatedAt === at) { meta()[key].synced = true; saveMeta(); }
    }).catch(function () {});
  }

  /* ---------- この端末で直したときに、印を付けて送る ---------- */
  var origPut = App.putRecord, origRemove = App.removeRecord, origSaveKv = App.saveKv, origClose = App.closeModal;
  App.putRecord = function (store, rec) {
    var shared = LISTS.indexOf(store) >= 0;
    if (shared) { rec.updatedAt = Date.now(); rec._synced = false; }
    var p = origPut(store, rec);
    if (shared) pushRec(store, rec);
    return p;
  };
  App.removeRecord = function (store, id) {
    var p = origRemove(store, id);
    if (LISTS.indexOf(store) >= 0 && S.adapter) track(S.adapter.remove(store, id)).catch(function () {});
    return p;
  };
  App.saveKv = function (key) {
    if (DOCS.indexOf(key) >= 0) {
      meta()[key] = { updatedAt: Date.now(), synced: false };
      saveMeta();
      pushDoc(key);
    }
    return origSaveKv(key);
  };
  App.closeModal = function () {
    origClose();
    if (S.dirty) { S.dirty = false; App.render(); }
  };

  /* ---------- 置き場所から届いたとき ---------- */
  function onList(name, snap) {
    snap.changes.forEach(function (ch) {
      var local = App.s[name].find(function (r) { return r.id === ch.id; });
      if (ch.type === 'removed') { if (local) removeLocal(name, ch.id); return; }
      var remote = ch.data || {};
      if (!local || (remote.updatedAt || 0) >= (local.updatedAt || 0)) {
        var rec = Object.assign({}, remote, { id: ch.id, _synced: !ch.pending });
        storeLocal(name, rec);
      } else if (!ch.pending) {
        pushRec(name, local);   // この端末のほうが新しい
      }
    });
    // 置き場所に確かめた内容が初めて届いたら、こちらにしかないものを片付ける
    // （電波が無いときの控えだけでは判断しない＝消しすぎない）
    if (!snap.fromCache && !serverChecked[name]) {
      serverChecked[name] = true;
      App.s[name].slice().forEach(function (r) {
        if (snap.ids.has(r.id)) return;
        if (r._synced) removeLocal(name, r.id);   // ほかの端末で消された
        else pushRec(name, r);                    // まだ送っていない
      });
    }
    if (!snap.fromCache) S.state = 'online';
    changed();
  }
  function onDoc(key, data, info) {
    var m = meta()[key] || (meta()[key] = { updatedAt: 0, synced: false });
    if (!data) {
      if (!info.fromCache) pushDoc(key);   // 置き場所にまだ無い
      return;
    }
    if ((data.updatedAt || 0) > (m.updatedAt || 0) || (data.updatedAt === m.updatedAt && !info.pending)) {
      App.s[key] = data.data || {};
      meta()[key] = { updatedAt: data.updatedAt || 0, synced: !info.pending };
      saveMeta();
      origSaveKv(key);
      changed();
    } else if ((m.updatedAt || 0) > (data.updatedAt || 0) && !info.fromCache) {
      pushDoc(key);   // この端末のほうが新しい
    }
  }

  S.start = function (adapter) {
    S.stop();
    S.adapter = adapter; S.state = 'connecting'; S.error = ''; serverChecked = {};
    LISTS.forEach(function (name) {
      unsubs.push(adapter.subscribeList(name, function (snap) { onList(name, snap); }, onError));
    });
    DOCS.forEach(function (key) {
      unsubs.push(adapter.subscribeDoc(key, function (data, info) { onDoc(key, data, info); }, onError));
    });
    changed();
  };
  S.stop = function () {
    unsubs.forEach(function (u) { try { u(); } catch (e) { /* 止めるだけ */ } });
    unsubs = []; S.adapter = null; S.state = 'off'; S.pending = 0;
  };
  function onError(err) {
    S.state = 'error'; S.error = String(err && err.message || err);
    changed();
  }
})();
