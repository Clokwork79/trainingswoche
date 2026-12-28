// Liest Einheiten aus Dateien der Uhr: FIT, TCX, GPX, einzeln, als .gz oder im ZIP. Alles passiert auf diesem Gerät, die Datei geht nirgendwohin.
//   UHR.read(Datei) → [{ d, at (Uhrzeit), sport, km, min, m, crawl, cmin, hr, hrmax, watt, up (Höhenmeter), half: ['5:40', '5:52'], sure: Sportart steht in der Datei }]
{
  const EPOCH = 631065600, p2 = x => String(x).padStart(2, '0'), day = t => { const d = new Date(t * 1000); return { d: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, at: `${p2(d.getHours())}:${p2(d.getMinutes())}` }; };
  const pace = s => `${Math.floor(Math.round(s) / 60)}:${p2(Math.round(s) % 60)}`, clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(typeof v === 'number' && !(v > 0))));

  // ---------- FIT ----------
  const u8 = (v, o) => v.getUint8(o), NUM = { 0: [1, 0xFF, u8], 1: [1, 0x7F, (v, o) => v.getInt8(o)], 2: [1, 0xFF, u8], 3: [2, 0x7FFF, (v, o, l) => v.getInt16(o, l)], 4: [2, 0xFFFF, (v, o, l) => v.getUint16(o, l)], 5: [4, 0x7FFFFFFF, (v, o, l) => v.getInt32(o, l)], 6: [4, 0xFFFFFFFF, (v, o, l) => v.getUint32(o, l)], 8: [4, null, (v, o, l) => v.getFloat32(o, l)], 9: [8, null, (v, o, l) => v.getFloat64(o, l)], 10: [1, 0, u8], 11: [2, 0, (v, o, l) => v.getUint16(o, l)], 12: [4, 0, (v, o, l) => v.getUint32(o, l)] };
  function fit(buf) {
    const v = new DataView(buf); if (v.byteLength < 14 || v.getUint32(8) !== 0x2E464954) throw new Error('Das ist keine FIT-Datei.');
    let o = u8(v, 0), last = null, bad = 0; const end = Math.min(o + v.getUint32(4, true), v.byteLength), defs = {}, S = [], R = [], LEN = [];
    const data = (loc, squeezed) => {
      const f = defs[loc]; if (!f || o + f.total > end) throw new Error('Rest unlesbar'); const d = {};
      for (const [num, size, type] of f.fields) { const t = NUM[type & 31]; if (t && size >= t[0]) { const x = t[2](v, o, f.le); if (x !== t[1] && Number.isFinite(x)) d[num] = x; } o += size; } o += f.dev;
      if (d[253] !== undefined) last = d[253]; else if (squeezed && last !== null) d[253] = last;
      if (f.msg === 18) S.push(d); else if (f.msg === 20 && d[253] !== undefined) R.push({ t: d[253], x: d[5] !== undefined ? d[5] / 100 : null, hr: d[3] > 25 && d[3] < 250 ? d[3] : null }); else if (f.msg === 101) LEN.push(d);
    };
    while (o < end) {
      const at = o; try {
        const h = u8(v, o++);
        if (h & 0x80) { if (last !== null) last += ((h & 31) - (last & 31) + 32) & 31; data(h >> 5 & 3, true); }
        else if (h & 0x40) { o++; const le = u8(v, o++) === 0, msg = v.getUint16(o, le); o += 2; const fields = [], k = u8(v, o++); for (let i = 0; i < k; i++, o += 3) fields.push([u8(v, o), u8(v, o + 1), u8(v, o + 2)]); let dev = 0; if (h & 0x20) { const c = u8(v, o++); for (let i = 0; i < c; i++, o += 3) dev += u8(v, o + 1); } defs[h & 15] = { msg, le, fields, dev, total: fields.reduce((a, f) => a + f[1], dev) }; }
        else data(h & 15);
      } catch (e) { o = at + 1; if (++bad > 3000) break; }
    }
    if (!S.length && R.length) S.push({ 2: R[0].t, 253: R.at(-1).t, 7: (R.at(-1).t - R[0].t) * 1000, 9: (R.at(-1).x || 0) * 100 });
    return S.filter(s => s[5] !== 3 && s[2] !== undefined).map(s => {
      const a = s[2], b = a + (s[7] || s[8] || 0) / 1000 + 2, sport = { 1: 'run', 2: 'bike', 5: 'swim', 10: s[6] === 43 ? 'yoga' : 'gym', 4: { 1: 'run', 6: 'bike', 5: 'bike', 20: 'gym', 43: 'yoga' }[s[6]] || 'other' }[s[5]], r = R.filter(x => x.t >= a && x.t <= b), m = (s[9] || 0) / 100;
      return shape({ t: a + EPOCH, sport: sport || 'other', sure: s[5] !== undefined, sec: (s[8] || s[7] || 0) / 1000, m, hr: s[16], hrmax: s[17], watt: s[20], up: s[22], pts: r, ...(sport === 'swim' ? crawl(LEN.filter(x => (x[2] ?? x[253]) >= a && (x[2] ?? x[253]) <= b), (s[44] || 0) / 100) : {}) });
    });
  }
  // Längste Folge von Kraulbahnen ohne Pause dazwischen
  function crawl(L, pool) {
    let best = null, c = 0, t = 0; for (const x of L) { if (x[12] === 1 && x[7] === 0) { c++; t += (x[4] ?? x[3] ?? 0) / 1000; if (!best || c > best.c) best = { c, t }; } else { c = 0; t = 0; } }
    return best && pool >= 10 && pool <= 100 ? { crawl: Math.round(best.c * pool), cmin: Math.round(best.t / .6) / 100 } : {};
  }

  // ---------- TCX und GPX ----------
  const kids = (e, k) => [...e.getElementsByTagNameNS('*', k)], val = (e, k) => { const x = kids(e, k)[0]?.textContent.trim(); return x ? +x : null; }, sec = s => { const t = Date.parse(s) / 1000; return Number.isFinite(t) ? t : null; };
  const word = s => /run|lauf|jog|trail|treadmill/i.test(s) ? 'run' : /bik|cycl|ride|rad/i.test(s) ? 'bike' : /swim|schwimm/i.test(s) ? 'swim' : /strength|kraft|gym/i.test(s) ? 'gym' : /yoga|pilates/i.test(s) ? 'yoga' : '';
  function tcx(X) {
    return kids(X, 'Activity').map(A => {
      const L = kids(A, 'Lap'), pts = kids(A, 'Trackpoint').map(p => ({ t: sec(kids(p, 'Time')[0]?.textContent), x: val(p, 'DistanceMeters'), hr: kids(p, 'HeartRateBpm')[0] ? val(kids(p, 'HeartRateBpm')[0], 'Value') : null })).filter(p => p.t), own = (l, k) => [...l.children].find(c => c.localName === k), num = (l, k) => +(own(l, k)?.textContent || 0), s = word(A.getAttribute('Sport') || '');
      const t = sec(L[0]?.getAttribute('StartTime')) || pts[0]?.t; if (!t) return null; const w = L.map(l => [num(l, 'TotalTimeSeconds'), own(l, 'AverageHeartRateBpm') ? val(own(l, 'AverageHeartRateBpm'), 'Value') : 0]).filter(x => x[1]), W = w.reduce((a, x) => a + x[0], 0);
      return shape({ t, sport: s, sure: !!s, sec: L.reduce((a, l) => a + num(l, 'TotalTimeSeconds'), 0), m: L.reduce((a, l) => a + num(l, 'DistanceMeters'), 0) || pts.at(-1)?.x, hr: W ? w.reduce((a, x) => a + x[0] * x[1], 0) / W : null, hrmax: Math.max(0, ...L.map(l => own(l, 'MaximumHeartRateBpm') ? val(own(l, 'MaximumHeartRateBpm'), 'Value') : 0)), pts });
    }).filter(Boolean);
  }
  function gpx(X) {
    return kids(X, 'trk').map(T => {
      const rad = Math.PI / 180; let x = 0, mv = 0, up = 0, ref = null; const pts = [], P = kids(T, 'trkpt').map(p => ({ t: sec(kids(p, 'time')[0]?.textContent), a: +p.getAttribute('lat') * rad, o: +p.getAttribute('lon') * rad, h: val(p, 'ele'), hr: val(p, 'hr') || val(p, 'heartrate') })).filter(p => p.t);
      P.forEach((p, i) => { if (i) { const q = P[i - 1], s = Math.sin((p.a - q.a) / 2) ** 2 + Math.cos(p.a) * Math.cos(q.a) * Math.sin((p.o - q.o) / 2) ** 2, d = 12742000 * Math.asin(Math.sqrt(s)), dt = p.t - q.t; x += d; if (dt < 60 || d > 60) mv += dt; } if (p.h !== null) { if (ref === null) ref = p.h; if (p.h > ref + 3) { up += p.h - ref; ref = p.h; } else if (p.h < ref - 3) ref = p.h; } pts.push({ t: p.t, x, hr: p.hr }); });
      if (!P.length) return null; const s = word([kids(T, 'type')[0]?.textContent, kids(T, 'name')[0]?.textContent].join(' ')), v = x / mv * 3.6;
      return shape({ t: P[0].t, sport: s || (v > 15 ? 'bike' : 'run'), sure: !!s, sec: mv, m: x, up, pts });
    }).filter(Boolean);
  }

  // Einheitliche Form: Puls aus den Messpunkten, falls er in der Zusammenfassung fehlt, und beide Hälften beim Laufen
  function shape(r) {
    const H = r.pts.filter(p => p.hr).map(p => p.hr), m = r.m || 0, o = { ...day(r.t), sport: r.sport || 'other', sure: r.sure, min: Math.round(r.sec / .6) / 100, hr: Math.round(r.hr || (H.length > 20 ? H.reduce((a, b) => a + b, 0) / H.length : 0)), hrmax: Math.round(r.hrmax || (H.length > 20 ? Math.max(...H) : 0)), watt: r.sport === 'bike' ? r.watt : null, up: r.sport === 'swim' ? null : Math.round(r.up || 0) };
    if (r.sport === 'swim') Object.assign(o, { m: Math.round(m), crawl: r.crawl, cmin: r.cmin }); else if (m > 50 && !['gym', 'yoga'].includes(r.sport)) o.km = Math.round(m / 10) / 100;
    let w = 0; const q = r.pts.filter(p => p.x !== null).map((p, i, A) => { const dt = i ? p.t - A[i - 1].t : 0; if (dt <= 10 || (p.x - A[i - 1].x) / dt > .5) w += dt; return { x: p.x, t: w }; }); if (r.sport === 'run' && m >= 5000 && q.length > 50 && q.at(-1).x > m * .9) { const c = q.find(p => p.x >= q.at(-1).x / 2), a = (c.t - q[0].t) / (c.x - q[0].x) * 1000, b = (q.at(-1).t - c.t) / (q.at(-1).x - c.x) * 1000; if (a > 120 && b > 120 && a < 1200 && b < 1200) o.half = [pace(a), pace(b)]; }
    return clean(o);
  }

  // ---------- Dateien ----------
  const pipe = (b, k) => { if (typeof DecompressionStream === 'undefined') throw new Error('Dieser Browser kann die Datei nicht entpacken. Entpack sie vorher.'); return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream(k))).arrayBuffer(); };
  async function unzip(buf) {
    const v = new DataView(buf), b = new Uint8Array(buf), out = []; let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('Das ZIP ist unvollständig.'); let o = v.getUint32(e + 16, true);
    for (let i = 0, k = v.getUint16(e + 10, true); i < k && o + 46 <= buf.byteLength && v.getUint32(o, true) === 0x02014b50; i++) {
      const how = v.getUint16(o + 10, true), size = v.getUint32(o + 20, true), nl = v.getUint16(o + 28, true), at = v.getUint32(o + 42, true), name = new TextDecoder().decode(b.subarray(o + 46, o + 46 + nl)); o += 46 + nl + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
      if (/^__MACOSX|\/$/.test(name) || !/\.(fit|tcx|gpx)(\.gz)?$/i.test(name) || out.length >= 60) continue; const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = buf.slice(s, s + size); out.push(how === 8 ? await pipe(raw, 'deflate-raw') : raw);
    }
    if (!out.length) throw new Error('Im ZIP steckt keine FIT-, TCX- oder GPX-Datei.'); return out;
  }
  async function parse(buf) {
    const b = new Uint8Array(buf); if (b[0] === 0x50 && b[1] === 0x4B) { const o = []; for (const x of await unzip(buf)) o.push(...await parse(x)); return o; } if (b[0] === 0x1F && b[1] === 0x8B) return parse(await pipe(buf, 'gzip'));
    if (b.length > 12 && b[8] === 0x2E && b[9] === 0x46 && b[10] === 0x49 && b[11] === 0x54) return fit(buf);
    const X = new DOMParser().parseFromString(new TextDecoder().decode(b).trim(), 'application/xml'), root = X.documentElement?.localName; if (root === 'gpx') return gpx(X); if (root === 'TrainingCenterDatabase') return tcx(X);
    throw new Error(root === 'kml' ? 'KML enthält nur die Strecke. Exportier lieber FIT, TCX oder GPX.' : 'Diese Datei kenne ich nicht. Es gehen FIT, TCX, GPX und ZIP.');
  }
  async function read(f) { if (f.size > 40e6) throw new Error('Die Datei ist zu groß.'); const o = (await parse(await f.arrayBuffer())).filter(x => x.min >= 1); if (!o.length) throw new Error('In der Datei steht keine Einheit mit Zeit.'); return o; }
  window.UHR = { read, parse };
}
