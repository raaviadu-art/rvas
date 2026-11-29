/* db.js - IndexedDB wrapper, Settings cache, and storage info (ES5).
   Stores are all created now so later stages never need a schema upgrade:
     kv         key/value (settings)         keyPath 'key'
     books      textbook + story metadata    keyPath 'id'
     blobs      the actual PDF/EPUB files    keyPath 'id'
     pages      notebook pages               keyPath 'id'
     flashcards flashcards                   keyPath 'id'
     logs       study log, timer, streaks    keyPath 'id'                    */
var DB = (function () {
  var db = null;
  var STORES = ['kv', 'books', 'blobs', 'pages', 'flashcards', 'logs'];

  function open(cb) {
    if (db) { cb(null, db); return; }
    if (!window.indexedDB) { cb(new Error('IndexedDB not available')); return; }
    var req = indexedDB.open('studyapp', 1);
    req.onupgradeneeded = function (e) {
      var d = e.target.result;
      STORES.forEach(function (s) {
        if (!d.objectStoreNames.contains(s)) {
          d.createObjectStore(s, { keyPath: s === 'kv' ? 'key' : 'id' });
        }
      });
    };
    req.onsuccess = function (e) { db = e.target.result; cb(null, db); };
    req.onerror = function () { cb(req.error); };
  }

  /* Run one request; callback after the transaction commits (data is safe). */
  function run(store, mode, fn, cb) {
    cb = cb || function () {};
    open(function (err, d) {
      if (err) { cb(err); return; }
      var t = d.transaction(store, mode), req = fn(t.objectStore(store));
      t.oncomplete = function () { cb(null, req ? req.result : undefined); };
      t.onerror = t.onabort = function () { cb(t.error || new Error('tx failed')); };
    });
  }

  return {
    open: open,
    get: function (s, id, cb) { run(s, 'readonly', function (o) { return o.get(id); }, cb); },
    put: function (s, obj, cb) { run(s, 'readwrite', function (o) { return o.put(obj); }, cb); },
    del: function (s, id, cb) { run(s, 'readwrite', function (o) { return o['delete'](id); }, cb); },
    all: function (s, cb) { run(s, 'readonly', function (o) { return o.getAll ? o.getAll() : null; }, cb); }
  };
})();

/* Settings: one object in kv, cached in memory, written on every change. */
var Settings = (function () {
  var data = {};
  var DEFAULT_SUBJECTS = [
    { id: 'phy', name: 'Physics',   color: '#2e86ab', icon: '\uD83D\uDD2D' },
    { id: 'che', name: 'Chemistry', color: '#2a9d8f', icon: '\uD83E\uDDEA' },
    { id: 'mat', name: 'Maths',     color: '#5b5f97', icon: '\uD83D\uDCD0' },
    { id: 'bio', name: 'Biology',   color: '#3da35d', icon: '\uD83C\uDF31' },
    { id: 'eng', name: 'English',   color: '#a23b72', icon: '\uD83D\uDCD6' },
    { id: 'hin', name: 'Hindi',     color: '#f18f01', icon: '\u2712\uFE0F' }
  ];
  return {
    load: function (cb) {
      DB.get('kv', 'settings', function (err, row) {
        data = (row && row.value) || {};
        if (!data.subjects) data.subjects = DEFAULT_SUBJECTS;
        cb();
      });
    },
    get: function (k) { return data[k]; },
    set: function (k, v, cb) {
      data[k] = v;
      DB.put('kv', { key: 'settings', value: data }, cb);
    }
  };
})();

/* Storage: usage/quota and persistent-storage request. */
var Store = {
  info: function (cb) {
    var out = { usage: null, quota: null, persisted: null };
    function finish() { cb(out); }
    function getPersisted() {
      if (navigator.storage && navigator.storage.persisted) {
        navigator.storage.persisted().then(function (p) { out.persisted = p; finish(); },
                                           function () { finish(); });
      } else finish();
    }
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(function (e) {
        out.usage = e.usage; out.quota = e.quota; getPersisted();
      }, getPersisted);
    } else getPersisted();
  },
  requestPersist: function (cb) {
    cb = cb || function () {};
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().then(cb, function () { cb(false); });
    } else cb(false);
  }
};
