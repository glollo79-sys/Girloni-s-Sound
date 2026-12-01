(function () {
  const DB_NAME = "girlonis_sound_db";
  const DB_VERSION = 1;
  const STORE_NAME = "state";
  const LEGACY_PADS_KEY = "girlonis_sound_v1";
  const LEGACY_SEQ_KEY = "girlonis_sound_seq_v1";

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }

  async function idbGet(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSet(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const req = tx.objectStore(STORE_NAME).put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function loadPads() {
    try {
      const saved = await idbGet("pads");
      if (saved && typeof saved === "object") {
        return saved;
      }
      // Migrazione automatica da localStorage se esistevano vecchi campioni
      const legacyRaw = localStorage.getItem(LEGACY_PADS_KEY);
      if (legacyRaw) {
        const legacyPads = JSON.parse(legacyRaw);
        await idbSet("pads", legacyPads);
        return legacyPads;
      }
    } catch (err) {
      console.warn("Errore lettura pads da IndexedDB:", err);
    }
    return {};
  }

  async function savePads(padsData) {
    try {
      await idbSet("pads", padsData);
    } catch (err) {
      console.warn("Errore salvataggio pads su IndexedDB:", err);
    }
  }

  async function loadSeq() {
    try {
      const saved = await idbGet("seq");
      if (saved && Array.isArray(saved.events)) {
        return {
          bpm: saved.bpm || 120,
          bars: saved.bars || 2,
          events: saved.events,
        };
      }
      const legacyRaw = localStorage.getItem(LEGACY_SEQ_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (parsed && Array.isArray(parsed.events)) {
          const migrated = {
            bpm: parsed.bpm || 120,
            bars: parsed.bars || 2,
            events: parsed.events,
          };
          await idbSet("seq", migrated);
          return migrated;
        }
      }
    } catch (err) {
      console.warn("Errore lettura sequence da IndexedDB:", err);
    }
    return { bpm: 120, bars: 2, events: [] };
  }

  async function saveSeq(seqState) {
    try {
      await idbSet("seq", seqState);
    } catch (err) {
      console.warn("Errore salvataggio sequence su IndexedDB:", err);
    }
  }

  window.GirloniStorage = {
    loadPads,
    savePads,
    loadSeq,
    saveSeq,
  };
})();
