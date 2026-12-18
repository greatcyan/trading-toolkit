/* Local storage layer: IndexedDB with three stores.
   trades  – one record per trade (keyPath id)
   charts  – image blobs referenced by trade.charts[].id
   meta    – key/value settings (pick lists, sync config) */
(function () {
  "use strict";
  // The public edition (journal/index.html) keeps its own database, so it never sees or changes the personal journal.
  const DB_NAME = window.ITJ_EDITION === "public" ? "trading-journal-public" : "index-trading-journal";
  const DB_VERSION = 1;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("trades")) {
          const t = db.createObjectStore("trades", { keyPath: "id" });
          t.createIndex("date", "date");
        }
        if (!db.objectStoreNames.contains("charts")) db.createObjectStore("charts", { keyPath: "id" });
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function wrap(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function tx(storeNames, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeNames, mode);
      let result;
      Promise.resolve(fn(t)).then((r) => { result = r; }, reject);
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error("Transaction aborted"));
    });
  }

  const Store = {
    async allTrades() {
      return tx(["trades"], "readonly", (t) => wrap(t.objectStore("trades").getAll()));
    },
    async putTrade(trade) {
      return tx(["trades"], "readwrite", (t) => wrap(t.objectStore("trades").put(trade)));
    },
    async putTrades(trades) {
      return tx(["trades"], "readwrite", (t) => {
        const s = t.objectStore("trades");
        trades.forEach((tr) => s.put(tr));
      });
    },
    async deleteTrade(id) {
      const trade = await tx(["trades"], "readonly", (t) => wrap(t.objectStore("trades").get(id)));
      return tx(["trades", "charts"], "readwrite", (t) => {
        t.objectStore("trades").delete(id);
        (trade && trade.charts ? trade.charts : []).forEach((c) => t.objectStore("charts").delete(c.id));
      });
    },
    async getChart(id) {
      return tx(["charts"], "readonly", (t) => wrap(t.objectStore("charts").get(id)));
    },
    async hasChart(id) {
      return tx(["charts"], "readonly", (t) => wrap(t.objectStore("charts").count(id))).then((n) => n > 0);
    },
    async putChart(rec) {
      return tx(["charts"], "readwrite", (t) => wrap(t.objectStore("charts").put(rec)));
    },
    async deleteCharts(ids) {
      if (!ids.length) return;
      return tx(["charts"], "readwrite", (t) => ids.forEach((id) => t.objectStore("charts").delete(id)));
    },
    async allChartIds() {
      return tx(["charts"], "readonly", (t) => wrap(t.objectStore("charts").getAllKeys()));
    },
    async getMeta(key, fallback) {
      const v = await tx(["meta"], "readonly", (t) => wrap(t.objectStore("meta").get(key)));
      return v === undefined ? fallback : v;
    },
    async setMeta(key, value) {
      return tx(["meta"], "readwrite", (t) => wrap(t.objectStore("meta").put(value, key)));
    },
    async deleteMeta(key) {
      return tx(["meta"], "readwrite", (t) => wrap(t.objectStore("meta").delete(key)));
    },
    async wipeTrades() {
      return tx(["trades", "charts"], "readwrite", (t) => {
        t.objectStore("trades").clear();
        t.objectStore("charts").clear();
      });
    },
    async estimate() {
      try { return navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; }
      catch (e) { return null; }
    },
    async persist() {
      try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; }
      catch (e) { return false; }
    },
  };

  window.Store = Store;
})();
