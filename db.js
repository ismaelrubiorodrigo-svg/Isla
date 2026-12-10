// ISLA · capa de datos sobre Supabase.
// Imita la API de documentos que usa la app: db.collection('x').onSnapshot / get,
// db.doc('x/id').onSnapshot / get / set / delete, con tiempo real.
window.islaDB = function islaDB(sb) {
  const cache = new Map();          // path -> data
  const listeners = new Set();      // {type:'col'|'doc', key, cb}
  const loaded = new Set();         // colecciones cargadas enteras
  const colOf = p => p.slice(0, p.lastIndexOf('/'));
  const idOf = p => p.slice(p.lastIndexOf('/') + 1);
  const meta = { fromCache: false };

  const snapDoc = p => { const d = cache.get(p); return { id: idOf(p), exists: d !== undefined, data: () => d, metadata: meta }; };
  const snapCol = c => {
    const docs = [];
    for (const [p, d] of cache) if (colOf(p) === c) docs.push({ id: idOf(p), exists: true, data: () => d });
    return { docs, size: docs.length, empty: !docs.length, metadata: meta };
  };
  const emit = p => {
    const c = colOf(p);
    for (const l of listeners) {
      try {
        if (l.type === 'col' && l.key === c) l.cb(snapCol(c));
        else if (l.type === 'doc' && l.key === p) l.cb(snapDoc(p));
      } catch (e) { console.error(e); }
    }
  };
  const emitAll = () => { for (const l of listeners) { try { l.cb(l.type === 'col' ? snapCol(l.key) : snapDoc(l.key)); } catch (e) { console.error(e); } } };

  async function loadCol(c, force) {
    if (loaded.has(c) && !force) return;
    const rows = []; let from = 0;
    for (;;) {
      const { data, error } = await sb.from('docs').select('path,data').eq('col', c).range(from, from + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
      from += 1000;
    }
    for (const p of [...cache.keys()]) if (colOf(p) === c) cache.delete(p);
    rows.forEach(r => cache.set(r.path, r.data));
    loaded.add(c);
  }
  async function loadDoc(p) {
    const { data, error } = await sb.from('docs').select('path,data').eq('path', p).maybeSingle();
    if (error) throw error;
    if (data) cache.set(p, data.data); else cache.delete(p);
  }

  // Tiempo real
  let channel = null;
  function connect() {
    if (channel) sb.removeChannel(channel);
    channel = sb.channel('isla-docs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, ev => {
        if (ev.eventType === 'DELETE') { const p = ev.old && ev.old.path; if (p) { cache.delete(p); emit(p); } }
        else if (ev.new && ev.new.path) { cache.set(ev.new.path, ev.new.data); emit(ev.new.path); }
      })
      .subscribe();
  }
  connect();

  // Al volver a la app (iPad en reposo, cambio de pestaña…) se recarga todo por si se perdió algo.
  let refreshing = false;
  async function refresh() {
    if (refreshing) return; refreshing = true;
    try {
      for (const c of [...loaded]) await loadCol(c, true);
      for (const l of listeners) if (l.type === 'doc' && !loaded.has(colOf(l.key))) await loadDoc(l.key);
      emitAll();
      connect();
    } catch (e) { console.warn('refresh', e); } finally { refreshing = false; }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('online', refresh);

  async function write(p, data) {
    const { error } = await sb.from('docs').upsert({ path: p, col: colOf(p), data, updated_at: new Date().toISOString() });
    if (error) throw error;
  }

  return {
    collection(c) {
      return {
        onSnapshot(cb, err) {
          const l = { type: 'col', key: c, cb }; listeners.add(l);
          loadCol(c).then(() => cb(snapCol(c))).catch(e => err && err(e));
          return () => listeners.delete(l);
        },
        async get() { await loadCol(c); return snapCol(c); }
      };
    },
    doc(p) {
      return {
        onSnapshot(cb, err) {
          const l = { type: 'doc', key: p, cb }; listeners.add(l);
          (loaded.has(colOf(p)) ? Promise.resolve() : loadDoc(p)).then(() => cb(snapDoc(p))).catch(e => err && err(e));
          return () => listeners.delete(l);
        },
        async get() { await loadDoc(p); return snapDoc(p); },
        async set(data) { const clean = JSON.parse(JSON.stringify(data)); cache.set(p, clean); emit(p); await write(p, clean); },
        async delete() {
          cache.delete(p); emit(p);
          const { error } = await sb.from('docs').delete().eq('path', p);
          if (error) throw error;
        }
      };
    },
    // Importación masiva (desde la ISLA antigua)
    async importAll(docs, onProgress) {
      const rows = Object.entries(docs).map(([path, data]) => ({ path, col: colOf(path), data, updated_at: new Date().toISOString() }));
      for (let i = 0; i < rows.length; i += 100) {
        const { error } = await sb.from('docs').upsert(rows.slice(i, i + 100));
        if (error) throw error;
        onProgress && onProgress(Math.min(i + 100, rows.length), rows.length);
      }
      await refresh();
      return rows.length;
    }
  };
};
