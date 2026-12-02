(function () {
  const DB_NAME = "girlonis_sound_db";
  const DB_VERSION = 1;
  const STORE_NAME = "state";
  const LEGACY_PADS_KEY = "girlonis_sound_v1";
  const LEGACY_SEQ_KEY = "girlonis_sound_seq_v1";
  const NUM_PATTERNS = 8;

  let dbPromise = null;

  function createDefaultSeq() {
    return {
      bpm: 120,
      activePattern: 0,
      patterns: Array.from({ length: NUM_PATTERNS }, () => ({
        bars: 2,
        events: [],
      })),
    };
  }

  function normalizeSeq(saved) {
    const def = createDefaultSeq();
    if (!saved || typeof saved !== "object") return def;

    const bpm = typeof saved.bpm === "number" ? saved.bpm : 120;

    // Nuovo formato multi-pattern
    if (Array.isArray(saved.patterns)) {
      const patterns = Array.from({ length: NUM_PATTERNS }, (_, idx) => {
        const p = saved.patterns[idx];
        return {
          bars: p && typeof p.bars === "number" ? p.bars : 2,
          events: p && Array.isArray(p.events) ? p.events : [],
        };
      });
      const activePattern =
        typeof saved.activePattern === "number" &&
        saved.activePattern >= 0 &&
        saved.activePattern < NUM_PATTERNS
          ? saved.activePattern
          : 0;
      return { bpm, activePattern, patterns };
    }

    // Migrazione automatica dal vecchio formato a singolo pattern -> Pattern 1
    if (Array.isArray(saved.events)) {
      def.bpm = bpm;
      def.patterns[0] = {
        bars: typeof saved.bars === "number" ? saved.bars : 2,
        events: saved.events,
      };
      return def;
    }

    return def;
  }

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
      if (saved) {
        return normalizeSeq(saved);
      }
      const legacyRaw = localStorage.getItem(LEGACY_SEQ_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        const migrated = normalizeSeq(parsed);
        await idbSet("seq", migrated);
        return migrated;
      }
    } catch (err) {
      console.warn("Errore lettura sequence da IndexedDB:", err);
    }
    return createDefaultSeq();
  }

  async function saveSeq(seqState) {
    try {
      await idbSet("seq", seqState);
    } catch (err) {
      console.warn("Errore salvataggio sequence su IndexedDB:", err);
    }
  }

  window.GirloniStorage = {
    createDefaultSeq,
    normalizeSeq,
    loadPads,
    savePads,
    loadSeq,
    saveSeq,
  };
})();
