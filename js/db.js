/* データの保存（iPad の中の IndexedDB）。起動時に全部読み込み、変更のたびに書き込む。 */
(function (root) {
  'use strict';

  var DB_NAME = 'salon-regi';
  var STORES = ['sales', 'reservations', 'cashMoves', 'closings', 'kv'];
  var db = null;

  function open() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var d = req.result;
        STORES.forEach(function (name) {
          if (!d.objectStoreNames.contains(name)) d.createObjectStore(name, { keyPath: 'id' });
        });
      };
      req.onsuccess = function () { db = req.result; resolve(db); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function tx(store, mode, work) {
    return new Promise(function (resolve, reject) {
      var t = db.transaction(store, mode);
      var result = work(t.objectStore(store));
      t.oncomplete = function () { resolve(result && result.result !== undefined ? result.result : undefined); };
      t.onerror = function () { reject(t.error); };
      t.onabort = function () { reject(t.error || new Error('保存に失敗しました')); };
    });
  }

  var Store = {
    open: open,
    all: function (store) { return tx(store, 'readonly', function (s) { return s.getAll(); }); },
    put: function (store, value) { return tx(store, 'readwrite', function (s) { s.put(value); }); },
    remove: function (store, id) { return tx(store, 'readwrite', function (s) { s.delete(id); }); },
    replaceAll: function (store, values) {
      return tx(store, 'readwrite', function (s) { s.clear(); values.forEach(function (v) { s.put(v); }); });
    },
    STORES: STORES
  };

  root.Store = Store;
})(self);
