// Speicher der App. Jede Eingabe landet zuerst in IndexedDB auf diesem Gerät und gilt erst dann als gespeichert.
// Danach geht sie an Supabase. Was noch nicht dort ist, trägt pending = true und bleibt stehen, bis der Server es bestätigt.
//   window.DB     Schnittstelle für app.js: doc(pfad).set/delete, collection(art).onSnapshot
//   window.STORE  Konto, Abgleich, Export, Import, Plan und Ziele (Tabelle documents, Namen „plan“ und „profile“)
{
  const KINDS = ['sessions', 'days', 'checks', 'moves'], COLS = 'kind,id,data,deleted,version,changed_at,updated_at', PAGE = 500;
  const later = (ms, f) => (u, o = {}) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); o.signal?.addEventListener('abort', () => c.abort()); return f(u, { ...o, signal: c.signal }).finally(() => clearTimeout(t)); };
  const sb = supabase.createClient(CONFIG.url || 'http://localhost', CONFIG.key || 'leer', { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'tw-auth' }, global: { fetch: later(20000, (u, o) => fetch(u, o)) } });

  // Vergleich unabhängig von der Reihenfolge der Felder, Postgres sortiert sie um
  const canon = v => Array.isArray(v) ? `[${v.map(canon)}]` : v && typeof v === 'object' ? `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k]))}}` : JSON.stringify(v ?? null);
  const same = (a, b) => canon(a) === canon(b);
  const ms = s => Date.parse(s) || 0, rev = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  let idb = null, uid = null, mem = new Map(), plan = null, profile = null, planned = false;
  const subs = Object.fromEntries(KINDS.map(k => [k, new Set()])), on = { status: new Set(), plan: new Set(), profile: new Set() };
  const st = { pending: 0, failed: 0, error: '', auth: true, busy: false, last: null, notes: [] };
  const status = p => { Object.assign(st, p); let a = 0, f = 0; for (const r of mem.values()) if (r.pending) { a++; if (r.err) f++; } st.pending = a; st.failed = f; on.status.forEach(x => x(st)); };

  // ---------- IndexedDB ----------
  const open = name => new Promise((ok, no) => { const q = indexedDB.open(name, 1); q.onupgradeneeded = () => { q.result.createObjectStore('entries', { keyPath: 'k' }); q.result.createObjectStore('meta'); }; q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blockiert')); });
  // fn arbeitet in einer einzigen Transaktion. Das Ergebnis kommt erst, wenn sie auf dem Gerät festgeschrieben ist.
  const tx = (stores, mode, fn) => new Promise((ok, no) => { let out; const t = idb.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined); t.oncomplete = () => ok(out); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('abgebrochen')); fn(t, v => { out = v; }); });
  const all = () => tx(['entries'], 'readonly', (t, ret) => { t.objectStore('entries').getAll().onsuccess = e => ret(e.target.result); });
  const getMeta = k => tx(['meta'], 'readonly', (t, ret) => { t.objectStore('meta').get(k).onsuccess = e => ret(e.target.result); });
  const setMeta = (k, v) => tx(['meta'], 'readwrite', t => { t.objectStore('meta').put(v, k); });

  const snap = kind => ({ docs: [...mem.values()].filter(r => r.kind === kind && !r.deleted).map(r => ({ id: r.id, data: () => r.data })) });
  const emit = kinds => kinds.forEach(k => subs[k].forEach(f => f(snap(k))));
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('tw') : null;
  const tell = kinds => { emit(kinds); status(); bc?.postMessage({ uid }); };
  if (bc) bc.onmessage = async e => { if (idb && e.data.uid === uid) { mem = new Map((await all()).map(r => [r.k, r])); emit(KINDS); status(); } };

  // ---------- Schreiben ----------
  async function put(path, data, deleted) {
    const i = path.indexOf('/'), kind = path.slice(0, i), id = path.slice(i + 1), k = kind + '/' + id; if (!KINDS.includes(kind) || !id) throw new Error('Pfad');
    const copy = JSON.parse(JSON.stringify(data));
    const rec = await tx(['entries'], 'readwrite', (t, ret) => { const s = t.objectStore('entries'); s.get(k).onsuccess = e => { const old = e.target.result; if (deleted && (!old || old.deleted)) return;
      const r = { k, kind, id, data: copy, deleted, version: old?.version || 0, changed_at: new Date(Math.max(Date.now(), old ? ms(old.changed_at) + 1 : 0)).toISOString(), pending: true, rev: rev() }; s.put(r); ret(r); }; });
    if (rec) { mem.set(k, rec); tell([kind]); clearTimeout(put.t); put.t = setTimeout(sync, 250); }
  }
  window.DB = {
    doc: path => ({ set: data => put(path, data, false), delete: () => put(path, {}, true) }),
    collection: kind => ({ onSnapshot(f, bad) { subs[kind].add(f); try { f(snap(kind)); } catch (e) { bad?.(e); } return () => subs[kind].delete(f); } })
  };

  // ---------- Abgleich ----------
  let running = null, again = false;
  function sync() {
    if (!uid) return Promise.resolve(); if (running) { again = true; return running; }
    const go = () => navigator.locks ? navigator.locks.request('tw-sync', once) : once();
    running = (async () => { do { again = false; await go(); } while (again); })().finally(() => { running = null; });
    return running;
  }
  const fail = e => { const x = new Error(e?.message || 'Verbindung'); x.status = e?.status || 0; return x; };
  async function once() {
    status({ busy: true });
    try {
      const { data, error } = await sb.auth.getSession(), who = data?.session?.user?.id;
      if (!who) { if (error && !(error.status >= 400 && error.status < 500)) throw fail(error); if (!navigator.onLine) throw fail(); st.auth = false; st.error = ''; return; }
      if (who !== uid) { st.auth = false; return; }
      st.auth = true; await push(); await pull(); st.error = ''; st.last = new Date().toISOString(); await setMeta('last', st.last);
    } catch (e) { if (e?.status === 401) st.auth = false; st.error = navigator.onLine === false ? 'offline' : e?.status ? `Fehler ${e.status}` : 'server'; }
    finally { status({ busy: false }); }
  }
  const send = async rows => { const r = await sb.from('entries').upsert(rows.map(({ kind, id, data, deleted, changed_at }) => ({ kind, id, data, deleted, changed_at })), { onConflict: 'user_id,kind,id' }).select(COLS); if (r.error) throw fail({ message: r.error.message, status: r.status }); return r.data; };
  async function push() {
    const P = (await all()).filter(r => r.pending);
    for (let i = 0; i < P.length; i += 100) {
      const part = P.slice(i, i + 100); let got = [], bad = new Map();
      try { got = await send(part); }
      catch (e) {
        if (!(e.status >= 400 && e.status < 500) || [401, 408, 429].includes(e.status)) throw e;
        // Ein abgelehnter Eintrag darf die anderen nicht aufhalten. Er bleibt auf dem Gerät und wird angezeigt.
        for (const r of part) try { got.push(...await send([r])); } catch (x) { if (!(x.status >= 400 && x.status < 500) || [401, 408, 429].includes(x.status)) throw x; bad.set(r.k, x.message); }
      }
      const back = new Map(got.map(r => [r.kind + '/' + r.id, r])), kinds = new Set();
      const put = await tx(['entries'], 'readwrite', (t, ret) => { const s = t.objectStore('entries'), out = []; ret(out); for (const r of part) s.get(r.k).onsuccess = e => {
        const cur = e.target.result, g = back.get(r.k); if (!cur || cur.rev !== r.rev) return; // inzwischen neu bearbeitet, bleibt offen
        if (g) { // Zwei Fassungen: Die andere war später dran, oder unsere hat eine ersetzt, die dieses Gerät nie gesehen hat
          const lost = !same(g.data, r.data) || g.deleted !== r.deleted || g.version > r.version + 1; const n = { k: r.k, ...g, pending: false }; s.put(n); out.push([n, lost && r]); } else if (bad.has(r.k)) { const n = { ...cur, err: bad.get(r.k) }; s.put(n); out.push([n]); }
      }; });
      for (const [n, lost] of put) { mem.set(n.k, n); kinds.add(n.kind); if (lost) st.notes.push({ kind: n.kind, id: n.id, title: lost.data.title || n.data.title || '', d: lost.data.d || n.data.d || n.id }); }
      if (put.some(x => x[1])) await setMeta('notes', st.notes);
      if (put.length) tell([...kinds]);
    }
  }
  async function pages(q) { const out = []; for (let a = 0; ; a += PAGE) { const r = await q().range(a, a + PAGE - 1); if (r.error) throw fail({ message: r.error.message, status: r.status }); out.push(...r.data); if (r.data.length < PAGE) return out; } }
  const remote = since => pages(() => { const q = sb.from('entries').select(COLS); return (since ? q.gte('updated_at', since) : q).order('updated_at').order('kind').order('id'); });
  async function pull() {
    // Der Zeiger geht zwei Minuten zurück, damit gleichzeitig Gespeichertes nicht durchrutscht
    const cur = await getMeta('cursor'), rows = await remote(cur && new Date(ms(cur) - 12e4).toISOString()), kinds = new Set();
    const put = await tx(['entries'], 'readwrite', (t, ret) => { const s = t.objectStore('entries'), out = []; ret(out); for (const g of rows) { const k = g.kind + '/' + g.id; s.get(k).onsuccess = e => { const o = e.target.result; if (o?.pending || (o && o.version === g.version && o.deleted === g.deleted && same(o.data, g.data))) return; const n = { k, ...g, pending: false }; s.put(n); out.push(n); }; } });
    for (const n of put) { mem.set(n.k, n); kinds.add(n.kind); } if (put.length) tell([...kinds]);
    if (rows.length) await setMeta('cursor', rows.at(-1).updated_at);
    if (profile?.pending) await pushProfile();
    const v = await sb.from('documents').select('name,version').in('name', ['plan', 'profile']); if (v.error) throw fail({ message: v.error.message, status: v.status });
    const vp = v.data.find(x => x.name === 'plan'), vz = v.data.find(x => x.name === 'profile');
    if (vz && vz.version !== profile?.version && !profile?.pending) { const b = await body('profile'); await setMeta('profile', b); profile = b; on.profile.forEach(f => f(profile)); }
    planned = true;
    if (vp && vp.version !== plan?.version) { const b = await body('plan'); await setMeta('plan', b); plan = b; on.plan.forEach(f => f(plan)); }
  }
  const body = async name => { const b = await sb.from('documents').select('version,body').eq('name', name).single(); if (b.error) throw fail({ message: b.error.message, status: b.status }); return b.data; };
  const putDoc = async (name, b) => { const r = await sb.from('documents').upsert({ name, body: b }, { onConflict: 'user_id,name' }).select('version,body').single(); if (r.error) throw fail({ message: r.error.message, status: r.status }); return r.data; };
  // Ziele gelten sofort auf diesem Gerät und gehen beim nächsten Abgleich raus. Bei zwei Fassungen gilt die, die zuletzt ankommt, die andere steht im Verlauf.
  async function pushProfile() { const sent = profile, r = await putDoc('profile', sent.body); if (profile === sent) { profile = r; await setMeta('profile', r); } }
  async function saveProfile(b) { profile = { version: profile?.version || 0, body: JSON.parse(JSON.stringify(b)), pending: true }; await setMeta('profile', profile); try { await pushProfile(); return true; } catch (e) { return false; } }
  // Ein neuer Plan braucht Netz: Er gilt erst, wenn er auf dem Server steht. Der alte bleibt im Verlauf.
  async function savePlan(b) { let r; try { r = await putDoc('plan', b); } catch (e) { throw new Error(e.status ? `Fehler ${e.status}` : 'keine Verbindung'); } plan = r; await setMeta('plan', r); }
  async function oldPlans() { const r = await sb.from('history').select('hid,data,replaced_at').eq('kind', 'documents').eq('id', 'plan').order('hid', { ascending: false }).limit(12); if (r.error) throw fail({ message: r.error.message, status: r.status }); return r.data.filter(h => h.data?.weeks); }

  // ---------- Export und Import ----------
  async function exportAll() {
    let history = null; try { if (uid && st.auth) history = await pages(() => sb.from('history').select('*').order('hid')); } catch { }
    return { format: 'trainingswoche-1', exported: new Date().toISOString(), entries: [...mem.values()].sort((a, b) => a.k < b.k ? -1 : 1).map(({ kind, id, data, deleted, version, changed_at, pending }) => ({ kind, id, data, deleted, version, changed_at, pending })), documents: { ...(plan && { plan: plan.body }), ...(profile && { profile: profile.body }) }, history };
  }
  const HEAD = ['d', 'sport', 'title', 'status', 'km', 'min', 'm', 'crawl', 'cmin', 'hr', 'hrmax', 'lift', 'reps', 'fit', 'kg', 'fat', 'wann', 'wie', 'feel', 'note'];
  const NAME = { d: 'Datum', sport: 'Sportart', title: 'Einheit', status: 'Status', km: 'Strecke km', min: 'Dauer min', m: 'Schwimmen m', crawl: 'Kraul am Stück m', cmin: 'Kraulzeit min', hr: 'Puls', hrmax: 'Maximalpuls', lift: 'Kraftübung', reps: 'Wiederholungen', fit: 'Gefühl', kg: 'kg', fat: 'Körperfett %', wann: 'Gewogen', wie: 'Bewertung', feel: 'Wie war es', note: 'Notiz' };
  const ART = { sessions: 'Einheit', days: 'Tageswert', checks: 'Haken', moves: 'Verschiebung' };
  function csv() {
    // Text, der wie eine Formel anfängt, bekommt einen Apostroph, sonst rechnet Excel damit
    const cell = v => { if (v == null) return ''; if (typeof v === 'number') return String(v).replace('.', ','); const s = String(v); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
    const rows = [...mem.values()].filter(r => !r.deleted).map(r => ({ ...r, day: r.data.d || (r.kind === 'days' ? r.id : '') })).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.k < b.k ? -1 : 1);
    return '\ufeff' + [['Art', 'Kennung', ...HEAD.map(h => NAME[h]), 'Weitere Felder', 'Geändert'].map(cell), ...rows.map(r => { const rest = Object.fromEntries(Object.entries(r.data).filter(([k]) => !HEAD.includes(k))); return [ART[r.kind], r.id, ...HEAD.map(h => h === 'd' ? r.day : r.data[h]), Object.keys(rest).length ? JSON.stringify(rest) : '', r.changed_at].map(cell); })].map(x => x.join(';')).join('\r\n') + '\r\n';
  }
  const parse = text => { const f = JSON.parse(text); if (f.format !== 'trainingswoche-1' || !Array.isArray(f.entries)) throw new Error('Das ist keine Sicherung dieser App.'); if (f.entries.some(e => !KINDS.includes(e.kind) || !e.id || typeof e.data !== 'object')) throw new Error('Die Datei enthält unbekannte Einträge.'); return f; };
  // Einlesen überschreibt nichts Neueres: Es gilt die spätere Eingabe.
  async function importFile(f, withPlan) {
    const n = await tx(['entries'], 'readwrite', (t, ret) => { const s = t.objectStore('entries'), out = []; ret(out); for (const e of f.entries) { const k = e.kind + '/' + e.id, at = e.changed_at || e.updated_at; s.get(k).onsuccess = q => { const o = q.target.result; if (o && ms(o.changed_at) >= ms(at)) return; const r = { k, kind: e.kind, id: e.id, data: e.data, deleted: !!e.deleted, version: o?.version || 0, changed_at: at, pending: true, rev: rev() }; s.put(r); out.push(r); }; } });
    for (const r of n) mem.set(r.k, r); tell(KINDS);
    if (withPlan) for (const name of ['plan', 'profile']) if (f.documents?.[name]) await putDoc(name, f.documents[name]);
    await sync(); return n.length;
  }
  // Vergleicht die Datei Feld für Feld mit dem Stand auf dem Server
  async function verify(f) {
    const R = new Map((await remote()).map(r => [r.kind + '/' + r.id, r])), diff = f.entries.filter(e => { const r = R.get(e.kind + '/' + e.id); return !r || r.deleted !== !!e.deleted || !same(r.data, e.data); }).map(e => e.kind + '/' + e.id);
    const count = Object.fromEntries(KINDS.map(k => [k, [f.entries.filter(e => e.kind === k).length, [...R.values()].filter(r => r.kind === k).length]]));
    return { file: f.entries.length, server: R.size, count, diff, plan: f.documents?.plan ? same(f.documents.plan, plan?.body) : null };
  }

  // ---------- Konto ----------
  async function load(id) {
    uid = id; idb = await open('tw-' + id); idb.onversionchange = () => idb.close();
    mem = new Map((await all()).map(r => [r.k, r])); plan = await getMeta('plan') || null; profile = await getMeta('profile') || null; st.last = await getMeta('last') || null; st.notes = await getMeta('notes') || [];
    localStorage.setItem('tw-user', id); navigator.storage?.persist?.().catch(() => { }); emit(KINDS); status();
  }
  async function signIn(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.status === 400 ? 'E-Mail oder Passwort stimmt nicht.' : error.status === 429 ? 'Zu viele Versuche. Warte ein paar Minuten.' : 'Keine Verbindung. Versuch es gleich noch einmal.');
    if (uid && data.user.id !== uid) { await sb.auth.signOut({ scope: 'local' }); throw new Error('Das ist ein anderes Konto. Melde dich hier erst ab.'); }
    st.auth = true; if (!uid) await load(data.user.id); await sync();
  }
  // Neues Passwort für das angemeldete Konto. Andere Geräte müssen sich danach neu anmelden.
  async function setPassword(password) {
    const { error } = await sb.auth.updateUser({ password }); if (!error) return;
    const c = error.code || '';
    throw new Error(c === 'same_password' ? 'Das ist schon dein jetziges Passwort. Damit kannst du dich anmelden.' : c === 'weak_password' ? 'Das Passwort ist zu einfach. Nimm ein längeres.' : !error.status ? 'Keine Verbindung. Versuch es gleich noch einmal.' : `Nicht geändert (${c || error.status}: ${error.message}).`);
  }
  const email = async () => (await sb.auth.getSession()).data?.session?.user?.email || '';
  async function signOut() {
    await sync(); if (profile?.pending) throw new Error('Deine Ziele sind noch nicht übertragen. Abmelden geht erst danach.'); if (st.pending) throw new Error(`${st.pending} ${st.pending === 1 ? 'Eintrag ist' : 'Einträge sind'} noch nicht übertragen. Abmelden geht erst danach, sonst geht etwas verloren.`);
    const name = 'tw-' + uid; await sb.auth.signOut({ scope: 'local' }); uid = null; idb.close(); localStorage.removeItem('tw-user'); await new Promise(r => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = r; });
  }
  addEventListener('online', sync); addEventListener('offline', () => status({ error: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  setInterval(() => { if (!document.hidden) sync(); }, 30000);

  window.STORE = { st, signIn, signOut, setPassword, email, sync, exportAll, csv, parse, importFile, verify, client: sb, onStatus: f => { on.status.add(f); f(st); }, onPlan: f => on.plan.add(f), onProfile: f => on.profile.add(f), get plan() { return plan; }, get profile() { return profile?.body || null; }, saveProfile, savePlan, oldPlans,
    data: kind => Object.fromEntries([...mem.values()].filter(r => r.kind === kind && !r.deleted).map(r => [r.id, r.data])), get ready() { return !!uid; }, get asked() { return planned; }, get lastExport() { return mem.get('checks/export')?.data.d; },
    seen() { st.notes = []; status(); return setMeta('notes', []); },
    async resume() { const id = localStorage.getItem('tw-user'); if (id) await load(id); return !!id; } };
}
