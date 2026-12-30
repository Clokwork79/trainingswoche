// App-Logik. Der Plan (window.PLAN) kommt nach dem Login aus der Datenbank, die Einträge über store.js (window.DB).
//   sessions/<id>  Einheit { d, sport, title, status: done|skip, km, min, m, crawl, cmin (min für crawl), carb (g gesamt), gut: gut|mittel|schlecht, hr, hrmax, watt, up (Höhenmeter), half (Tempo beider Hälften), lift, kg, reps, note, wie: leicht|passt|hart (nur Laufen und Schwimmen), src: garmin|uhr, by: 'woche' (über „Woche passt nicht“ gestrichen) }, feel nur in alten Einträgen
//                  id = Plan-id oder x-<zeit> für eigene Einheiten
//   days/<datum>   Werte von der Waage { kg, fat (Prozent), wann: frueh|spaeter (vor dem Frühstück oder später, nur frueh und Einträge ohne Angabe zählen für den Trend), note }, fit nur in alten Einträgen
//   checks/<id>    abgehakte Prüfung { d }; checks/export der letzte Export { d }
//   moves/<id>     Abweichung vom Plan { d: neuer Tag, a: [Anpassungen: cap, short, away], km, by: 'woche' }. s.d0 und s.base sind die geplante Fassung
// In diesem Code stehen keine persönlichen Werte. Was zu einer Person gehört, steht im Plan.
{
  // Felder, die ein Plan weglassen darf. Ohne corridor gibt es keine Gewichtsfragen, ohne crawl und course kein Schwimmen und keinen Kurs. ki: Der Plan kommt aus planer.js.
  const P = Object.assign(window.PLAN, { options: [], drills: {}, events: [], checks: [], closed: [], away: [], how: {}, frame: 999, easy: 'ganz locker', prose: {}, races: [], goal: '', weight: !!window.PLAN.corridor, fat: !!window.PLAN.corridor, wEnd: window.PLAN.end, ...window.PLAN }), $ = s => document.querySelector(s), DAY = 864e5;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const nb = s => esc(s).replace(/\d+ × \d+(?:–\d+)?/g, m => `<span style="white-space:nowrap">${m}</span>`);
  const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const iso = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const plus = (s, n) => { const t = pd(s); t.setDate(t.getDate() + n); return iso(t); };
  const diff = (a, b) => Math.round((pd(b) - pd(a)) / DAY);
  const today = () => iso(new Date());
  const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'], MON = ['Jan', 'Feb', 'März', 'Apr', 'Mai', 'Juni', 'Juli', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const dm = s => { const t = pd(s); return `${t.getDate()}.${t.getMonth() + 1}.`; };
  const n = (x, k = 0) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: k, maximumFractionDigits: k });
  const n1 = x => Number(x).toLocaleString('de-DE', { maximumFractionDigits: 1 });
  const num = s => { const v = parseFloat(String(s ?? '').trim().replace(',', '.')); return Number.isFinite(v) ? v : null; };
  const mins = s => { s = String(s ?? '').trim(); if (!s.includes(':')) return num(s); const p = s.split(':').map(Number); if (p.some(v => !Number.isFinite(v))) return null; return p.length === 3 ? p[0] * 60 + p[1] + p[2] / 60 : p[0] < 10 ? p[0] * 60 + p[1] : p[0] + p[1] / 60; };
  // Dauer zu einer Strecke: 9:50 für 3 km Laufen sind Minuten, nicht Stunden
  const minsFor = (sport, o, s) => (sport === 'run' || sport === 'race') && o.km && PLANER.laufzeit({ km: o.km, zeit: s }) || mins(s);
  const dur = m => m >= 60 ? `${Math.floor(Math.round(m) / 60)}:${String(Math.round(m) % 60).padStart(2, '0')} h` : `${Math.round(m)} min`;
  const pace = m => { const s = Math.round(m * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const SPORT = { swim: 'Schwimmen', bike: 'Rad', run: 'Laufen', gym: 'Kraft', yoga: 'Yoga', race: 'Rennen', other: 'Sonstiges' };

  const S = { tab: 'woche', week: 1, dist: 0, W: 0, sessions: {}, days: {}, checks: {}, moves: {}, conn: 'load', open: new Set(), dlg: null, filter: '', more: 5, zoom: false, mc: null };
  let db = null;

  // Sportarten, die im Plan vorkommen. Kraft, Yoga und Sonstiges erscheinen nur, wenn der Plan sie enthält.
  const inPlan = k => P.weeks.some(w => w.sessions.some(s => s.sport === k)), USED = Object.entries(SPORT).filter(([k]) => !['gym', 'yoga', 'other'].includes(k) || inPlan(k) || (P.ki && (k === 'other' || window.STORE?.profile?.sport?.includes(k))));
  const Z0 = window.STORE?.profile, wished = k => P.ki && (Z0?.sport?.length ? Z0.sport.includes(k) : P.leer && k !== 'gym' && k !== 'yoga'); // laut Zielen gewünscht
  const LIFTS = [...new Set(P.weeks.flatMap(k => k.sessions).map(s => s.lift).filter(Boolean))];

  // ---------- Verschieben ----------
  for (const k of P.weeks) for (const s of k.sessions) { s.d0 = s.d; s.base = { ...s }; }
  const ADK = ['sport', 'key', 'title', 'km', 'min', 'm', 'crawl', 'meta', 'steps', 'note', 'lift', 'long'], half = x => Math.round(x * 2) / 2;
  // Eine Einheit anpassen: cap (10-%-Regel), short, away (Kraft ohne Geräte)
  function adapt(b, o) {
    let x = { ...b }; const less = f => { const m = Math.max(15, Math.round(b.min * f / 5) * 5); return { min: m, meta: `${m} min statt ${n1(b.min)} min, ganz locker`, steps: [] }; }, swim = (f, title, more) => { const m = Math.max(300, Math.round(b.m * f / 100) * 100); return { m, crawl: null, title, meta: `${n(m)} m statt ${n(b.m)} m`, ...more }; };
    for (const a of o.a) {
      if (a === 'cap' && o.km) x = { ...x, km: o.km, meta: `${n1(o.km)} km statt ${n1(b.km)} km, ${P.easy}` };
      if (a === 'away') x = { ...x, title: 'Kraft ohne Geräte', min: 30, meta: '30 min, Band einpacken', lift: null, steps: P.away, note: '' };
      if (a === 'short') {
        if (b.sport === 'run' && !b.km) x = { ...x, ...(b.min ? less(b.long ? .7 : .6) : { meta: 'ganz kurz und locker', steps: [] }) };
        else if (b.sport === 'run') { const km = half(b.km * (b.long ? .7 : .6)); x = { ...x, km, meta: `${n1(km)} km statt ${n1(b.km)} km, ganz locker`, note: 'Entscheide nach zehn Minuten: Fühlt es sich schlecht an, gehst du nach Hause.' }; }
        if (b.sport === 'bike') x = { ...x, km: null, min: 30, meta: '30 min, ganz locker', steps: [] };
        if (b.sport === 'swim') x = !b.m ? { ...x, ...(b.min ? less(.6) : { meta: 'kurz und locker' }) } : { ...x, ...swim(.6, 'Schwimmen locker', { steps: [], note: 'Ohne Test und ohne Druck.' }) };
        if (b.sport === 'gym') x = { ...x, min: 25, meta: '25 min, jede Übung nur ein Satz', steps: x.steps.map(t => t.replace(/[23] × /g, '1 × ')) };
      }
    }
    return x;
  }
  // Tag einer Einheit: erledigt am, sonst verschoben auf, sonst geplant.
  // Selbst hinzugefügte Einheiten stehen unter moves/<w..-own-..> als { own: { d, sport, title, km, min, m, meta, note } } und laufen im Plan mit wie jede andere
  const addOwn = () => {
    for (const k of P.weeks) k.sessions = k.sessions.filter(s => !s.own);
    for (const [id, o] of Object.entries(S.moves)) {
      const b = o.own, k = b && weekAt(b.d); if (!k) continue;
      const s = { ...b, key: 'own', core: false, own: true, steps: [], note: b.note || '', meta: b.meta || [b.km && `${n1(b.km)} km`, b.m && `${n(b.m)} m`, b.min && `${n1(b.min)} min`].filter(Boolean).join(', '), w: k.w, id, d0: b.d }; s.base = { ...s }; k.sessions.push(s);
    }
  };
  const applyMoves = () => { addOwn(); for (const k of P.weeks) for (const s of k.sessions) { const l = S.sessions[s.id], o = S.moves[s.id], m = l?.status === 'done' ? l.d : o?.d, x = Array.isArray(o?.a) && o.a.length ? adapt(s.base, o) : s.base; for (const key of ADK) s[key] = x[key]; s.d = /^\d{4}-\d\d-\d\d$/.test(m || '') ? m : s.d0; } };
  const all = () => P.weeks.flatMap(k => k.sessions).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const wd = d => `${WD[pd(d).getDay()]} ${dm(d)}`;
  const weekAt = d => P.weeks.find(k => d >= k.mo && d <= k.end), inWeek = k => all().filter(s => s.d >= k.mo && s.d <= k.end), canDrop = d => d >= today() && d >= P.start && d <= P.end;
  // Mögliche Tage: 14 Tage, frühestens ab heute, dazu der geplante Tag
  const moveDays = s => { const t = today(), a = plus(s.d, -4), from = a > t ? a : t, o = [...Array(14)].map((_, i) => plus(from, i)); return (o.includes(s.d0) ? o : [...o, s.d0]).filter(canDrop).sort(); };
  const short = s => esc(s.title.split(',')[0]), ev = d => P.events.find(e => e.t && e.d === d);
  const span = e => e.x || (e.e ? `${e.d.slice(5, 7) === e.e.slice(5, 7) ? pd(e.d).getDate() + '.' : dm(e.d)}–${dm(e.e)}` : wd(e.d));
  const movable = s => s.sport !== 'race' && s.key !== 'swimk' && !S.sessions[s.id] && diff(s.d, today()) <= 7 && moveDays(s).some(d => d !== s.d);
  // Einwände des Coachs gegen Einheit s am Tag d. Sie warnen nur, verboten ist nichts.
  function objections(s, d, group) {
    const on = x => all().filter(v => v.d === x && !group.includes(v.id) && S.sessions[v.id]?.status !== 'skip' && (x >= today() || S.sessions[v.id])), legs = v => v.key === 'ka' || v.key === 'kb', run = v => v.sport === 'run', o = [];
    const here = on(d), before = on(plus(d, -1)), after = on(plus(d, 1)), race = P.races.find(r => diff(d, r.d) >= 0 && diff(d, r.d) <= 3);
    if (ev(d)) o.push(ev(d).n);
    if (race && (legs(s) || s.long)) o.push(diff(d, race.d) ? `nur ${diff(d, race.d)} ${diff(d, race.d) === 1 ? 'Tag' : 'Tage'} vor dem Rennen` : 'Renntag');
    if (s.sport === 'swim' && P.closed.includes(d)) o.push('Bad geschlossen');
    else if (s.sport === 'swim' && weekAt(d)?.ph === 1 && P.warm?.days.includes(pd(d).getDay())) o.push(P.warm.txt);
    // swimGap im Plan: Wer zwischen zwei Schwimmeinheiten einen Tag Pause braucht
    if (P.swimGap && s.sport === 'swim') { const swim = v => v.sport === 'swim'; if (here.some(swim)) o.push('zweites Schwimmen am selben Tag'); else if ([...before, ...after].some(swim)) o.push('zwei Schwimmtage hintereinander'); }
    if (run(s) && here.some(run)) o.push('zweiter Lauf am selben Tag');
    else if (run(s) && [...before, ...after].some(run)) o.push('zwei Lauftage hintereinander');
    if (s.long && weekAt(d) && inWeek(weekAt(d)).some(v => v.long && !group.includes(v.id) && S.sessions[v.id]?.status !== 'skip')) o.push('zweiter langer Lauf in der Woche');
    if (legs(s) && after.some(v => v.long)) o.push('schwere Beine am Tag vor dem langen Lauf');
    if (s.long && before.some(legs)) o.push('am Tag nach schwerer Beinkraft');
    if ((legs(s) && here.some(v => v.long)) || (s.long && here.some(legs))) o.push('langer Lauf und Beinkraft am selben Tag');
    if (legs(s) && [...before, ...here, ...after].some(legs)) o.push('zwei Krafttage zu dicht');
    if (here.filter(v => v.core).length > 1) o.push('der Tag ist schon voll');
    return o;
  }

  // ---------- Auswertung ----------
  const curWeek = () => Math.min(P.weeks.length, Math.max(1, Math.floor(diff(P.start, today()) / 7) + 1));
  const logs = () => Object.entries(S.sessions).map(([id, s]) => ({ id, ...s })).filter(s => s.d).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const done = () => logs().filter(s => s.status === 'done');
  const isRun = s => s.km && (s.sport === 'run' || (s.sport === 'race' && s.km < 43));
  const longest = (to, days = 30) => done().filter(s => isRun(s) && s.d < to && diff(s.d, to) <= days).reduce((m, s) => Math.max(m, s.km), 0);
  // Gewogen wird am Wochenende. early: nur Werte von vor dem Frühstück, late: später am Tag gewogen, steht in der Kurve, zählt aber nicht mit
  const daily = f => Object.entries(S.days).filter(([, v]) => v[f]).map(([d, v]) => ({ d, [f]: v[f], sp: v.wann === 'spaeter' })).sort((a, b) => a.d < b.d ? -1 : 1), early = f => daily(f).filter(x => !x.sp), late = f => daily(f).filter(x => x.sp), weights = () => early('kg');
  // Mittel der letzten sechs Tage: fasst Samstag und Sonntag zusammen, ohne das Wochenende davor
  const mean6 = (d, W = weights(), f = 'kg') => { const w = W.filter(x => x.d <= d && diff(x.d, d) < 6); return w.length ? w.reduce((s, x) => s + x[f], 0) / w.length : null; };
  const trend = () => { const t = today(), w = weights().filter(x => diff(x.d, t) <= 35); if (w.length < 4 || diff(w[0].d, w.at(-1).d) < 18) return null;
    const x = w.map(v => diff(w[0].d, v.d)), mx = x.reduce((a, b) => a + b) / x.length, my = w.reduce((a, b) => a + b.kg, 0) / w.length;
    return 7 * x.reduce((s, v, i) => s + (v - mx) * (w[i].kg - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0); };
  const corr = (d, side) => { const c = P.corridor[side]; if (d <= c[0][0]) return c[0][1]; for (let i = 1; i < c.length; i++) if (d <= c[i][0]) { const f = diff(c[i - 1][0], d) / diff(c[i - 1][0], c[i][0]); return c[i - 1][1] + f * (c[i][1] - c[i - 1][1]); } return c.at(-1)[1]; };
  // Bewertung einer Einheit. twice: Die letzten beiden Einheiten der Sportart (14 Tage) waren beide so
  const WIE = { leicht: 'zu leicht', passt: 'genau richtig', hart: 'zu hart' }, rateable = s => s.sport === 'run' || s.sport === 'swim';
  const twice = (sport, w) => { const a = done().filter(s => s.sport === sport && diff(s.d, today()) <= 14).slice(-2); return a.length === 2 && a.every(s => s.wie === w); };
  const bestCrawl = () => done().reduce((m, s) => Math.max(m, s.crawl || 0), 0);
  // Eine Einheit zählt in der Woche, in der sie steht, nicht in der, aus der sie kommt
  const coreOf = (k, upto) => { const c = inWeek(k).filter(s => s.core && (!upto || s.d <= upto || S.sessions[s.id])); return { all: c, n: c.length, done: c.filter(s => S.sessions[s.id]?.status === 'done').length }; };
  const extra = s => !planned(s.id) && s.status !== 'skip'; // eingetragen, aber nicht (mehr) im Plan
  const planned = id => { for (const k of P.weeks) { const s = k.sessions.find(x => x.id === id); if (s) return s; } return null; };

  // ---------- Wochenrückblick ----------
  // Zahlen einer Woche. In der laufenden Woche zählt, was bis jetzt eingetragen ist.
  function weekSum(k) {
    const D = done().filter(s => s.d >= k.mo && s.d <= k.end), by = Object.keys(SPORT).map(sp => { const a = D.filter(s => s.sport === sp), sum = f => a.reduce((t, s) => t + (s[f] || 0), 0); return { sp, c: a.length, min: sum('min'), km: sum('km'), m: sum('m') }; }).filter(x => x.c);
    return { D, by, min: by.reduce((t, x) => t + x.min, 0), run: D.filter(isRun).reduce((m, s) => Math.max(m, s.km), 0), crawl: D.reduce((m, s) => Math.max(m, s.crawl || 0), 0), core: coreOf(k) };
  }
  function cardRecap(k) {
    const R = weekSum(k), t = today(), nx = P.weeks[k.w], h = Math.max(1, ...R.by.map(x => x.min)), left = inWeek(k).filter(s => s.core && s.d >= t && !S.sessions[s.id]).length; if (!R.D.length) return '';
    const N = nx ? inWeek(nx) : [], race = N.find(s => s.sport === 'race'), lo = N.find(s => s.long), key = race ? `${race.title} am ${wd(race.d)}` : lo ? `langer Lauf ${n1(lo.km)} km am ${wd(lo.d)}` : '';
    const best = [R.run && `längster Lauf ${n1(R.run)} km`, R.crawl && `${n(R.crawl)} m Kraul am Stück`].filter(Boolean).join(', ');
    return `<section class="recap"><h2>Rückblick ${P.leer ? `ab ${dm(k.mo)}` : `Woche ${k.w}`}</h2><p class="hr"><b>${n1(R.min / 60)}</b> Stunden</p>
      <dl>${R.by.map(x => `<div style="--k:var(--r-${x.sp});--p:${Math.round(100 * x.min / h)}%"><dt>${SPORT[x.sp]}</dt><dd>${[x.min ? dur(x.min) : `${x.c}-mal`, x.km && `${n1(x.km)} km`, x.m && `${n(x.m)} m`].filter(Boolean).join(', ')}</dd><i aria-hidden="true"></i></div>`).join('')}</dl>
      <ul><li><b>${R.D.length}</b> ${R.D.length === 1 ? 'Einheit' : 'Einheiten'}</li>${R.core.n ? `<li><b>${R.core.done} von ${R.core.n}</b> im Kern${left ? `, ${left} noch offen` : ''}</li>` : ''}</ul>
      ${best ? `<p>${best[0].toUpperCase() + best.slice(1)}.</p>` : ''}${nx?.name && k.end >= plus(t, -7) ? `<p>${nx.mo <= t ? 'Diese' : 'Nächste'} Woche: ${esc(nx.name)}${key && !key.startsWith(nx.name) ? `, ${esc(key)}` : ''}</p>` : ''}</section>`;
  }

  // ---------- Kurs auf das Hauptrennen ----------
  // Hochrechnung aus den letzten acht Wochen. src leer heißt: noch keine Daten, es gilt der Planwert.
  function course() {
    const t = today(), E = P.course, D = done().filter(s => s.d <= t && diff(s.d, t) <= 56), avg = a => { a = a.slice(-3); return a.length ? a.reduce((x, y) => x + y) / a.length : null; };
    const sw = avg(D.filter(s => s.crawl >= 400 && s.cmin).map(s => s.cmin * (1900 / s.crawl) ** 1.06)), bk = avg(D.filter(s => s.sport === 'bike' && s.km >= 30 && s.min).map(s => 90 * s.min / s.km)), rn = avg(D.filter(s => isRun(s) && s.km >= 8 && s.min).map(s => 21.1 * 1.1 * s.min / s.km));
    const v = { swim: sw || E.plan.swim, bike: bk || E.plan.bike, run: rn || E.plan.run }, a = v.swim, b = a + E.t1 + v.bike, c = b + E.t2 + v.run;
    return { v, real: { swim: !!sw, bike: !!bk, run: !!rn }, at: [a, b, c], air: [a, b, c].map((x, i) => Math.round(E.lim[i] - x)) };
  }
  // Schätzung des Coachs aus P.course.est: swim, bike, run, total je [gut, Schätzung, vorsichtig] in Minuten, dazu stand, ref (Prognosen der Uhr) und why
  const hm = m => `${Math.floor(Math.round(m) / 60)}:${String(Math.round(m) % 60).padStart(2, '0')}`;
  const est = () => { const v = course().v, E = P.course, e = E.est || Object.fromEntries(['swim', 'bike', 'run'].map(s => [s, [v[s], v[s], v[s]]])), at = i => { const a = e.swim[i], b = a + E.t1 + e.bike[i]; return [a, b, b + E.t2 + e.run[i]]; }; return { ...e, at: at(1), worst: at(2)[2], total: e.total || [at(0)[2], at(1)[2], at(2)[2]] }; };
  function vCourse() {
    const E = P.course, X = est(), K = course(), over = Math.round(X.worst - E.lim[2]), Z = E.goal; // Z: Zielzeit in Minuten { total, swim, bike, run, t, x, marks: [[Datum, Text]] }
    const row = (sp, name, km, a, lim) => `<tr><td><b>${name}</b><small>${km}</small></td><td><b>${hm(a[1])}</b></td><td>${hm(a[0])}–${hm(a[2])}</td>${Z ? `<td><b>${hm(Z[sp])}</b></td>` : `<td${lim < 0 ? ' style="color:var(--bad)"' : ''}>${Math.round(lim)} min</td>`}</tr>${sp && K.real[sp] ? `<tr class="sub"><td colspan="4">Nach deinen letzten Einträgen: ${hm(K.v[sp])} h</td></tr>` : ''}`;
    return `<section class="est"><h2>Kurs auf ${esc(P.goal)}</h2><p class="sub">Meine Schätzung${X.stand ? ` vom ${dm(X.stand)}` : ''}, wenn der Plan bis dahin klappt.${Z ? '' : ' Kein Ziel.'}</p>
      <p class="big"><b>${hm(X.total[1])}</b> Stunden</p><p>Wahrscheinlich zwischen ${hm(X.total[0])} und ${hm(X.total[2])} h, das Zeitlimit sind ${hm(E.lim[2])} h.</p>
      ${Z ? `<p class="goal"><b>Dein Ziel: ${esc(Z.t)}.</b> ${X.total[1] > Z.total ? `Bis dahin fehlen nach heutigem Stand ${hm(X.total[1] - Z.total)} h.` : 'Die Schätzung liegt schon darunter.'}</p>` : ''}
      <svg class="chart" data-c="course" height="78" role="img" aria-label="Geschätzter Rennverlauf mit den drei Zeitlimits"></svg>
      <table class="tab"><thead><tr><th></th><th>Schätzung</th><th>Spanne</th><th>${Z ? 'Für dein Ziel' : 'Luft zum Limit'}</th></tr></thead><tbody>${row('swim', 'Schwimmen', '1,9 km', X.swim, E.lim[0] - X.at[0])}${row('bike', 'Rad', '90 km', X.bike, E.lim[1] - X.at[1])}${row('run', 'Lauf', '21,1 km', X.run, E.lim[2] - X.at[2])}</tbody></table>
      <p class="sub">Dazu kommen ${E.t1 + E.t2} Minuten für die Wechsel${Z ? `, für dein Ziel sind es ${Z.total - Z.swim - Z.bike - Z.run}` : ''}. ${Z ? `Luft zum Zeitlimit: ${[E.lim[0] - X.at[0], E.lim[1] - X.at[1], E.lim[2] - X.at[2]].map((m, i) => `${['Schwimmen', 'Rad', 'Lauf'][i]} ${Math.round(m)} min`).join(', ')}. ` : ''}Läuft es überall vorsichtig, wären es ${hm(X.worst)} h, ${Math.abs(over)} Minuten ${over > 0 ? 'über' : 'unter'} dem Limit. ${esc(P.prose.limits)}</p>
      ${Z?.marks ? `<h3>Zwischenziele</h3>${Z.x ? `<p class="sub">${esc(Z.x)}</p>` : ''}<ul class="marks">${Z.marks.map(([d, x]) => `<li${d < today() ? ' style="opacity:.6"' : ''}><b>${dm(d)}</b><span>${esc(x)}</span></li>`).join('')}</ul>` : ''}
      ${X.hist?.length > 1 ? `<p>Bisherige Schätzungen: ${X.hist.slice(-5).map(([d, m]) => `${hm(m)} h (${dm(d)})`).join(', ')}</p>` : ''}
      ${X.ref ? `<h3>${esc(X.ref.t)}</h3><dl class="ref">${X.ref.v.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>${X.ref.x ? `<p class="sub">${esc(X.ref.x)}</p>` : ''}` : ''}
      ${X.why ? `<details class="fold prose" data-o="est"${S.open.has('est') ? ' open' : ''}><summary>So komme ich darauf</summary><ul>${X.why.map(([a, b]) => `<li><b>${esc(a)}:</b> ${esc(b)}</li>`).join('')}</ul></details>` : ''}</section>`;
  }

  // ---------- Woche passt nicht ----------
  const WHY = [['krank', 'Krank'], ['zeit', 'Keine Zeit'], ['weg', 'Unterwegs']];
  const weekOpen = k => inWeek(k).filter(s => s.d >= today() && !S.sessions[s.id] && s.sport !== 'race');
  const weekUndo = k => inWeek(k).filter(s => s.d >= today() && (S.sessions[s.id]?.by === 'woche' || (!S.sessions[s.id] && S.moves[s.id]?.by === 'woche')));
  // Vorschlag je offener Einheit: { s, act: skip|short|away|undefined (bleibt), text }
  function weekFix(k, why) {
    const O = weekOpen(k), t = today(), grp = s => s.sport === 'swim' ? 'swim' : s.key === 'ka' || s.key === 'kb' ? 'gym' : s.long ? 'long' : s.key, keep = new Set();
    if (why === 'zeit') {
      const hit = new Set(inWeek(k).filter(s => S.sessions[s.id]?.status === 'done').map(grp)), rank = ['swimk', 'swiml', 'swimt', 'swimi'], order = k.ph === 1 ? ['long', 'swim', 'gym', 'run', 'bike'] : ['bikel', 'long', 'swim', 'gym', 'run', 'bike'];
      let left = Math.max(1, 3 - hit.size);
      for (const g of order) { if (!left || hit.has(g)) continue; const c = O.filter(s => s.core && grp(s) === g).sort((a, b) => rank.indexOf(a.key) - rank.indexOf(b.key))[0]; if (c) { keep.add(c.id); left--; } }
      O.filter(s => s.key === 'swimk').forEach(s => keep.add(s.id));
    }
    return O.map(s => {
      const skip = text => ({ s, act: 'skip', text });
      if (why === 'zeit') return keep.has(s.id) ? { s } : skip('fällt aus');
      if (why === 'krank') return s.d < plus(t, 3) ? skip('Pause') : !s.core ? skip('fällt aus') : s.key === 'swimk' || S.moves[s.id]?.a ? { s } : { s, act: 'short', text: adapt(s.base, { a: ['short'] }).meta };
      if (s.sport === 'run' || s.sport === 'yoga') return { s };
      return s.sport === 'gym' && s.core && P.away.length ? { s, act: 'away', text: 'ohne Geräte, 30 min' } : skip('fällt aus');
    });
  }
  const WTXT = {
    krank: 'Drei Tage Pause, danach kurz und locker. Steig erst wieder ein, wenn du einen ganzen Tag ohne Beschwerden warst. Fieber, Husten oder Gliederschmerzen heißt weiter Pause. Bei Brustschmerz, Herzstolpern oder Atemnot gehst du sofort zum Arzt.',
    zeit: 'Das Wichtigste bleibt, der Rest fällt weg. Nachgeholt wird nichts.',
    weg: (inPlan('run') ? 'Laufschuhe reichen. ' : '') + 'Gibt es vor Ort ein Rad oder ein Bad, nimm dort den Haken raus.'
  };
  function openWeek(w, why) {
    const k = P.weeks[w - 1], R = why ? weekFix(k, why) : [], ch = R.filter(r => r.act), ok = R.filter(r => !r.act), un = weekUndo(k), race = k.sessions.some(s => s.sport === 'race' && s.d >= today() && !S.sessions[s.id]);
    S.dlg = { kind: 'week', w, why };
    $('#form').innerHTML = `<h3 id="dt">Woche ${w} passt nicht</h3><div class="why" role="group" aria-label="Grund">${WHY.filter(x => x[0] !== 'krank' || w === curWeek()).map(([a, b]) => `<button type="button" data-why="${a}" aria-pressed="${a === why}">${b}</button>`).join('')}</div>
      ${why ? `<p class="sub" style="margin:0">${WTXT[why]}${race ? (why === 'krank' ? ' Zum Rennen startest du nur gesund.' : ' Das Rennen bleibt stehen.') : ''}</p>` : '<p class="sub" style="margin:0">Was ist los? Danach siehst du einen Vorschlag für die restlichen Tage.</p>'}
      ${ch.length ? `<div class="fix">${ch.map(r => `<label class="chk"><input type="checkbox" data-fix="${esc(r.s.id)}" data-act="${r.act}" checked><span><b>${wd(r.s.d)}</b> ${short(r.s)}<small>${esc(r.text)}</small></span></label>`).join('')}</div>` : ''}
      ${ok.length ? `<p style="margin:0"><b>Bleibt:</b> ${ok.map(r => `${short(r.s)} (${wd(r.s.d)})`).join(', ')}</p>` : ''}${why && !R.length ? '<p style="margin:0">Diese Woche ist nichts mehr offen.</p>' : ''}
      <div id="err" role="alert"></div><div class="acts">${ch.length ? '<button type="button" class="main" data-fixgo>Übernehmen</button>' : ''}${un.length ? '<button type="button" data-undo>Zurück zum Plan</button>' : ''}<button type="button" class="text" data-close>Abbrechen</button></div>`;
    if (!$('#dlg').open) $('#dlg').showModal();
  }

  const values = s => [s.km && `${n1(s.km)} km`, s.m && `${n(s.m)} m`, s.min && dur(s.min), isRun(s) && s.min && `${pace(s.min / s.km)}/km`, s.sport === 'swim' && s.m && s.min && `${pace(s.min / s.m * 100)}/100 m`, s.crawl && `${n(s.crawl)} m Kraul am Stück${s.cmin ? ` in ${pace(s.cmin)}` : ''}`, s.lift && s.kg && `${s.lift} ${n1(s.kg)} kg${s.reps ? ` × ${s.reps}` : ''}`, s.hr && `Ø ${s.hr} bpm`, s.watt && `Ø ${n(s.watt)} W`, s.up > 30 && `${n(s.up)} Hm`, s.half && `Hälften ${s.half.join(' und ')}/km`, WIE[s.wie]].filter(Boolean).join(', ');

  function tips() {
    const t = today(), out = [];
    const next = all().find(s => s.long && s.d >= t && !S.sessions[s.id]);
    if (next && diff(t, next.d) < 8) { const L = longest(next.d); if (L && next.km > L * 1.1 + 0.25) out.push(['warn', `Langer Lauf am ${dm(next.d)}: lauf höchstens ${n1(L * 1.1)} km statt ${n1(next.km)} km. Dein längster Lauf der letzten 30 Tage waren ${n1(L)} km, mehr als 10 % Sprung erhöht das Verletzungsrisiko.`, 'cap']); }
    const mark = twice('swim', 'leicht') && P.crawl?.find(c => c.m > bestCrawl());
    if (mark) out.push(['good', `Schwimmen war dir zweimal zu leicht. Dann nimm dir jetzt schon die nächste Marke vor: ${n(mark.m)} m Kraul am Stück.`]);
    if (!P.corridor) return out;
    // Ein einzelner Wert schwankt um gut ein Kilo. Gewarnt wird erst, wenn zwei Wochenenden hintereinander danebenliegen.
    const W = weights(), lw = W.at(-1), pw = lw && W.findLast(x => diff(x.d, lw.d) >= 6), m = lw && mean6(lw.d), tr = trend();
    if (pw && diff(lw.d, t) <= 9 && diff(P.start, t) >= 20) {
      const off = (side, f) => [lw.d, pw.d].every(d => f * (mean6(d) - corr(d, side)) > 1);
      if (tr != null && tr < -m * 0.012) out.push(['bad', `Du nimmst gerade ${n1(-tr)} kg pro Woche ab. Das ist zu schnell.`]);
      else if (off('lo', -1)) out.push(['warn', 'Du liegst mehr als 1 kg unter dem Korridor.']);
      else if (off('hi', 1)) out.push(['warn', 'Du liegst mehr als 1 kg über dem Korridor.']);
    }
    return out;
  }

  // ---------- Heute-Karte ----------
  // Vorschlag für eine offene Einheit: { s, a: [Anpassungen], km, k: Grund }. Gekürzt wird, wenn der lange Lauf zu stark wächst (cap) oder die letzten beiden Einheiten der Sportart zu hart waren (hart).
  function advise(s) {
    if (S.moves[s.id]?.a?.length || !rateable(s)) return { s };
    const L = s.long && s.sport === 'run' ? longest(s.d) : 0, cap = L && s.km > L * 1.1 + 0.25 ? Math.round(L * 11) / 10 : 0;
    if (twice(s.sport, 'hart') && !(cap && s.km * .7 > cap)) return { s, k: 'hart', a: ['short'] };
    return cap ? { s, k: 'cap', a: ['cap'], km: cap } : { s };
  }
  function coachToday() {
    const t = today(), open = all().filter(s => s.d === t && !S.sessions[s.id]), rows = open.map(advise), ch = rows.filter(r => r.a), ready = done().some(s => s.d === t);
    // Sprüche der Trainerfigur: antreibend, leicht trocken, kurz genug für die Sprechblase. Sie wechseln mit dem Datum.
    const one = a => a[pd(t).getDate() % a.length], GO = { run: ['Schuhe an. Los.', 'Raus mit dir.', 'Lauf. Jetzt.'], swim: ['Ab ins Wasser.', 'Rein. Warm wird’s später.', 'Bahnen ziehen. Los.'], bike: ['Aufs Rad. Los.', 'Treten statt reden.', 'Antreten, nicht rollen.'] };
    const say = open.some(s => s.sport === 'race') ? 'Renntag. Jetzt zählt’s.' : !open.length ? (ready ? one(['Drin. Morgen wieder.', 'Abgehakt. Geht doch.', 'Sitzt. Nächste, bitte.']) : ev(t) ? 'Viel Spaß. Morgen wieder.' : P.leer ? 'Na? Was steht an?' : one(['Frei. Nicht übertreiben.', 'Ruhetag. Zählt auch.', 'Pause. Morgen wird’s ernst.'])) : ch.length ? 'Kürzer. Trotzdem raus.' : open.length > 1 ? `${open.length} Sachen. Fang an.` : one(GO[open[0].sport] || ['Los, keine Ausreden.', 'Auf. Wird nicht leichter.']);
    const txt = [...new Set(ch.map(r => r.k === 'hart' ? `${r.s.sport === 'run' ? 'Die letzten zwei Läufe waren' : 'Schwimmen war zuletzt zweimal'} zu hart. Mach es heute kürzer.` : `Dein längster Lauf der letzten 30 Tage waren ${n1(longest(t))} km, mehr als 10 % Sprung erhöht das Verletzungsrisiko.`))].join(' ');
    return { rows, ch, say, txt, ready };
  }
  // Wann gewogen: vormittags ist „Vor dem Frühstück“ vorausgewählt, später am Tag muss man es antippen
  const wannOf = (v, d) => v.wann || (v.kg || v.fat || d !== today() || new Date().getHours() < 12 ? 'frueh' : '');
  const radios = (name, label, os, v, k) => `<div class="how" style="--k:var(--${k})"><div role="radiogroup" aria-label="${label}">${os.map(([a, b]) => `<label><input type="radio" name="${name}" id="r-${name}-${a}" value="${a}"${v === a ? ' checked' : ''}><span>${b}</span></label>`).join('')}</div></div>`;
  const wannIn = v => radios('wann', 'Wann gewogen', [['frueh', 'Vor dem Frühstück'], ['spaeter', 'Später']], v, 'swim').replace('"how"', '"how two"');
  // Direkt nach dem Eintragen: drei Knöpfe, ein Tipp
  const ask = (id, s) => !s || s.status !== 'done' || !rateable(s) || s.wie ? '' : `<div class="rate" role="group" aria-label="${esc(s.title)}: Wie war’s?">${Object.entries(WIE).map(([k, l]) => `<button data-rate="${esc(id)}" data-v="${k}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</div>`;
  // Samstag und Sonntag: wiegen und bewerten, was seit sechs Tagen offen ist. Solange noch kein Gewicht da ist, steht das Feld jeden Tag da.
  // S.mc: null zu, {} zum Ändern offen, sonst ungespeicherte Eingaben
  function cardCheck() {
    const t = today(), we = [0, 6].includes(pd(t).getDay()), v = S.days[t] || {}, on = !!(v.kg || v.fat), W = P.weight && (we || !daily('kg').length), L = we ? done().filter(s => rateable(s) && !s.wie && s.d < t && diff(s.d, t) < 7) : [];
    if (!W && !L.length) return '';
    const dl = [['Gewicht', v.kg && `${n(v.kg, 1)} kg`], ['Körperfett', v.fat && `${n(v.fat, 1)} %`]].filter(x => x[1]);
    return `<section class="card wcheck"><h2>${we ? 'Wochencheck' : 'Einmal wiegen'}</h2>${!W ? '' : !on || S.mc ? checkForm(v, on) : `<div class="vals"><dl>${dl.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl><button data-mc>Ändern</button></div>${v.wann === 'spaeter' ? '<p class="sub">Später am Tag gewogen, zählt nicht für den Trend.</p>' : ''}`}
      ${L.map(s => `<div class="was"><p><b>${esc(s.title)}</b><small>${[wd(s.d), values(s)].filter(Boolean).join(', ')}</small></p>${ask(s.id, s)}</div>`).join('')}<div id="werr" role="alert"></div></section>`;
  }
  function checkForm(v, saved) {
    const m = S.mc && 'kg' in S.mc ? S.mc : { kg: de(v.kg), fat: de(v.fat), wann: wannOf(v, today()) };
    return `<form id="mc" novalidate>${[['kg', 'Gewicht (kg)'], ...(P.fat ? [['fat', 'Körperfett (%)']] : [])].map(([k, l]) => `<label>${l}<input id="c-${k}" name="${k}" value="${esc(m[k])}" inputmode="decimal" autocomplete="off"></label>`).join('')}${wannIn(m.wann)}
      <div class="go"><button class="main">Speichern</button>${saved ? '<button type="button" data-mc>Abbrechen</button>' : ''}</div><div id="merr" role="alert"></div></form>`;
  }
  function cardToday() {
    const t = today(), c = coachToday(), first = c.rows[0];
    const fig = first ? (first.a ? adapt(first.s, first).sport : first.s.sport) : c.ready ? 'race' : 'yoga';
    const hint = s => { const r = c.rows.find(r => r.s.id === s.id); if (!r) return ''; const x = r.a && adapt(r.s, r), p = x && `${x.title !== r.s.title ? `${x.title}, ` : ''}${x.meta}`; return p ? `<p class="adv">→ ${esc(p)}</p>` : ''; };
    const td = all().filter(s => s.d === t), ex = logs().filter(s => s.d === t && extra(s));
    return `<section class="today"${canDrop(t) ? ` data-day="${t}"` : ''}><h2>Heute, ${wd(t)}</h2><span class="fig live" aria-hidden="true">${mascotSVG(fig)}</span>
      ${c.txt ? `<p class="sub">${esc(c.txt)}</p>` : ''}
      <div class="do">${ev(t) ? `<p><b>${esc(ev(t).t)}</b></p>` : ''}${td.map(s => unit(s, S.sessions[s.id]) + hint(s) + ask(s.id, S.sessions[s.id])).join('')}${ex.map(s => unit({ ...s, core: true, steps: [], note: '' }, s, true) + ask(s.id, s)).join('')}${td.length || ex.length ? '' : `<p class="sub">${P.leer ? 'Für heute ist noch nichts eingetragen.' : 'Heute steht kein Training an.'}</p>`}${offers(t)}</div>
      <div class="acts">${c.ch.length ? `<button class="main" data-accept>Vorschlag übernehmen</button>` : ''}<button${P.leer ? ' class="main"' : ''} data-add="${t}">+ Hinzufügen</button></div><div id="cerr" role="alert"></div></section>`;

  }

  // ---------- Ansichten ----------
  const how = x => { const k = Object.keys(P.how).find(k => x.startsWith(k)); return k ? `<small>${esc(P.how[k])}</small>` : ''; };
  // Übungen aus P.drills { Name: Erklärung }: Steht der Name in einem Schritt, erklärt ihn ein Tipp darauf
  const drill = x => { const k = Object.keys(P.drills).find(k => x.includes(k)); return k ? ` <button type="button" class="q" data-drill="${esc(k)}" aria-label="${esc(k)} erklären">?</button>` : ''; };
  // Fristen und Prüfungen aus P.checks, auf der Startseite und unter „Fortschritt“
  const checkState = c => { const auto = c.crawl ? bestCrawl() >= c.crawl : c.run ? today() >= c.d && longest(plus(c.d, 1)) >= c.run : false; return { auto, ok: !!S.checks[c.id] || auto }; };
  const checkItem = (c, brief) => { const { auto, ok } = checkState(c); return `<li class="${ok ? 'ok' : c.d < today() ? 'late' : ''}"><button data-check="${c.id}" aria-pressed="${ok}" aria-label="${esc(c.t)} abhaken"${auto && !S.checks[c.id] ? ' disabled style="opacity:1"' : ''}>${ok ? '✓' : ''}</button><div><b>${dm(c.d)} ${esc(c.t)}</b>${!c.x ? '' : brief ? `<details data-o="c-${c.id}"${S.open.has(`c-${c.id}`) ? ' open' : ''}><summary>Details</summary><p class="sub" style="margin:0">${esc(c.x)}</p></details>` : `<div class="sub" style="margin:0">${esc(c.x)}</div>`}</div></li>`; };
  const checks = () => [...P.checks].sort((a, b) => a.d < b.d ? -1 : 1);
  const soon = () => checks().filter(c => !checkState(c).ok && diff(today(), c.d) <= 14 && diff(c.d, today()) <= 14);
  const unit = (s, log, extra) => {
    const st = log?.status, cls = `unit ${s.sport}${st ? ' ' + st : ''}${s.core || extra ? '' : ' opt'}`;
    const act = log ? (st === 'done' ? values(log) || 'erledigt' : 'ausgelassen') : '';
    const tip = s.lift && !extra ? '<p class="m">Schaffst du in allen Sätzen 10 saubere Wiederholungen, nimm die schwerere Kettlebell oder ein Band dazu. Geht das nicht, senk langsamer ab. Lass 1–2 Wiederholungen im Tank.</p>' : '';
    const list = (s.steps || []).map(x => `<li>${nb(x)}${drill(x)}${how(x)}</li>`).join(''), more = `${list ? `<ul>${list}</ul>${tip}` : ''}${!log && s.note ? `<p class="m">${esc(s.note)}</p>` : ''}`;
    return `<div class="${cls}"><button data-log="${esc(s.id)}" aria-label="${esc(s.title)} ${st ? 'ändern' : 'eintragen'}">${st === 'done' ? '✓' : st === 'skip' ? '–' : ''}</button><div>${!extra && movable(s) ? `<button type="button" class="grip" data-grip="${esc(s.id)}" aria-label="${esc(s.title)} verschieben"><svg viewBox="0 0 16 24"><path d="M5 5h0M11 5h0M5 12h0M11 12h0M5 19h0M11 19h0"/></svg></button>` : ''}
      <div class="t">${esc(s.title)}${s.core || s.own || extra ? '' : ' <small>freiwillig</small>'}</div>${s.meta && !extra ? `<div class="m">${esc(s.meta)}</div>` : ''}
      ${log ? `<div class="a">${esc(act)}</div>` : ''}${log?.note ? `<div class="m">${esc(log.note)}</div>` : ''}
      ${!log && s.d !== s.d0 ? `<div class="m">Verschoben von ${wd(s.d0)}</div>` : ''}${!extra && !log && S.moves[s.id]?.a ? `<div class="m">Angepasst. Geplant war: ${esc([s.base.title, s.base.meta].filter(Boolean).join(', '))}</div>` : ''}<div class="lk">${!log && !extra && s.d === today() ? `<button class="in" data-log="${esc(s.id)}">Eintragen</button>` : ''}${more ? `<details data-o="${esc(s.id)}"${S.open.has(s.id) ? ' open' : ''}><summary>Details</summary>${more}</details>` : ''}${!extra && !log && S.moves[s.id]?.a ? `<button class="mv" data-reset="${esc(s.id)}">Zurück zum Plan</button>` : ''}</div></div>
      <span aria-hidden="true">${mascotKind(s.sport) ? mascotSVG(s.sport) : ''}</span></div>`;
  };

  // Wiederkehrende Angebote aus dem Plan (P.options), z. B. der Parkrun am Samstag. Nicht kurz vor Rennen, auf Reisen oder neben einem zweiten Lauf.
  const OPT = [...P.options, { sport: 'run', title: 'Laufen' }, { sport: 'bike', title: 'Rad' }, { sport: 'swim', title: 'Schwimmen' }, ...(P.ki ? USED.filter(([k]) => ['gym', 'yoga', 'other'].includes(k)).map(([sport, title]) => ({ sport, title: sport === 'other' ? 'Anderes' : title })) : [])];
  const optAt = (o, d) => ({ ...o, ...o.extra?.[d] }), optOn = (o, d) => !!o.extra?.[d] || (o.dow === pd(d).getDay() && !(o.not || []).some(([a, b]) => d >= a && d <= b));
  const offers = d => !canDrop(d) || P.races.some(r => diff(d, r.d) >= 0 && diff(d, r.d) <= 3) || P.events.some(e => e.trip && d >= e.d && d <= e.e) || [...all(), ...logs()].some(s => s.d === d && s.sport === 'run') ? ''
    : P.options.map((p, i) => [optAt(p, d), i, optOn(p, d)]).map(([o, i, on]) => on ? `<button class="offer" data-offer="${i}" data-d="${d}">+ ${esc(o.title)}${o.at ? `, ${esc(o.at)} Uhr` : ''}</button>` : '').join('');
  // Läuft ein Plan aus der KI bald aus, steht der nächste Abschnitt oben auf der Startseite
  const cardNext = () => { const left = diff(today(), P.end); return !P.ki || left > 10 ? '' : `<section class="card" style="margin-top:22px"><h2>${left < 0 ? 'Dein Plan ist zu Ende' : `Dein Plan endet am ${dm(P.end)}`}</h2><p>Hol dir den nächsten Abschnitt. Der Prompt enthält dein Training der letzten vier Wochen, die KI plant also von dort aus weiter.</p><div class="acts" style="margin-top:12px"><button class="main" data-p="next">Weiter planen</button></div></section>`; };
  const dayRow = (d, L, home) => {
    const t = today(), pl = all().filter(s => s.d === d), gone = all().filter(s => s.d0 === d && s.d !== d), ex = L.filter(s => s.d === d && extra(s));
    return `<article class="day${d === t ? ' now' : ''}"${canDrop(d) ? ` data-day="${d}"` : ''}><header><b>${WD[pd(d).getDay()]}</b><span>${dm(d)}</span>${d >= P.start && d <= P.end ? `<button class="plus" data-add="${d}" aria-label="Am ${wd(d)} etwas hinzufügen">+</button>` : ''}</header><div>${ev(d) ? `<p><b>${esc(ev(d).t)}</b></p>` : ''}${pl.map(s => unit(s, S.sessions[s.id])).join('')}${ex.map(s => unit({ ...s, core: true, steps: [], note: '' }, s, true)).join('')}${pl.length || ex.length || ev(d) ? '' : `<p class="free">${P.leer ? (d < t ? 'Nichts eingetragen' : 'Nichts geplant') : `Frei${home ? '' : '. Spazieren gehen zählt.'}`}</p>`}${home ? '' : gone.map(s => `<p class="eat">${esc(s.title)} ${S.sessions[s.id] ? '' : 'steht jetzt '}am ${wd(s.d)}${S.sessions[s.id]?.status === 'done' ? ' erledigt' : ''}</p>`).join('')}${offers(d)}</div></article>`;
  };
  // Startseite (S.week 0): heute und die nächsten Tage, nichts Vergangenes. Das steht in der Historie unter „Fortschritt“. Sonst eine Kalenderwoche.
  function vWeek() {
    const t = today(), home = !S.week && t <= P.end, k = P.weeks[(S.week || curWeek()) - 1], c = coreOf(k), L = logs();
    const rk = k.end < t ? k : null, fixable = k.w >= curWeek() && (weekOpen(k).length || weekUndo(k).length);
    const wn = k => P.leer ? `Woche ab ${dm(k.mo)}` : `Woche ${k.w}: ${esc(k.name)}`, meter = !c.n || P.leer ? '' : `<div class="meter"><b>${c.done} von ${c.n} Kerneinheiten</b><div class="track" aria-hidden="true">${c.all.map(s => `<i class="${{ done: 'on', skip: 'off' }[S.sessions[s.id]?.status] || ''}"></i>`).join('')}</div></div>`;
    const nav = `${home ? '' : `<button class="sq" data-w="-1" aria-label="Vorige Woche"${k.w === 1 ? ' disabled' : ''}>‹</button>`}${home || t > P.end ? '' : '<button data-w="0">Heute</button>'}<button class="sq" data-w="1" aria-label="Nächste Woche"${k.w === P.weeks.length ? ' disabled' : ''}>›</button>`;
    const bad = fixable && !P.leer ? `<button data-bad="${k.w}">Woche passt nicht</button>` : '', info = k => `${k.note ? ` ${esc(k.note)}` : ''}${k.w >= P.frame ? ` ${esc(P.frameNote)}` : ''}`;
    if (home) {
      const cov = new Set(coachToday().rows.map(r => r.k).filter(Boolean));
      const from = t < P.start ? plus(P.start, -1) : t, next = [...Array(9)].map((_, i) => plus(from, i + 1)).filter(d => d <= P.end), head = d => { const w = weekAt(d); return w && (d === next[0] || d === w.mo) ? `<header class="wk"><h3>${wn(w)}</h3></header>` : ''; };
      const due = soon(), list = P.leer ? next.filter(d => ev(d) || all().some(s => s.d === d)) : next;
      return `${cardCheck()}${cardToday()}${cardNext()}${due.length ? `<section class="soon"><h2>Nicht vergessen</h2><ul class="todo">${due.slice(0, 3).map(c => checkItem(c, true)).join('')}</ul>${due.length > 3 ? `<p class="sub">${due.length - 3} weitere unter <a href="#termine">Termine</a>.</p>` : ''}</section>` : ''}<section><div class="bar"><h2>${t < P.start ? `Los geht’s am ${wd(P.start)}` : 'Die nächsten Tage'}</h2>${nav}</div>
        <ul class="tips">${tips().filter(x => x[0] && !cov.has(x[2])).map(([c, x]) => `<li class="${c}">${esc(x)}</li>`).join('')}</ul></section>
        <section>${list.map(d => head(d) + dayRow(d, L, true)).join('') || '<p class="sub">Noch nichts geplant. Über „Hinzufügen“ kannst du auch die nächsten Tage füllen.</p>'}${bad ? `<div class="bar" style="border-top:1px solid var(--line);padding-top:14px">${bad}</div>` : ''}</section>`;
    }
    const days = [...Array(7)].map((_, i) => dayRow(plus(k.mo, i), L)).join('');
    return `${t > P.end && !S.week ? cardNext() : ''}${rk ? cardRecap(rk) : ''}<section><div class="bar"><h2>${wn(k)}</h2>${nav}</div>
      <p class="sub">${dm(k.mo)} bis ${dm(k.end)}${info(k)}</p>
      ${meter}${bad ? `<p style="margin-top:14px">${bad}</p>` : ''}</section>
      <section>${days}</section>`;
  }

  function vProg() {
    const t = today(), W = weights(), lw = W.at(-1), m = lw && mean6(lw.d), L = longest(plus(t, 1)), bc = bestCrawl(), nx = P.crawl?.find(c => c.m > bc), cw = curWeek(), tr = trend();
    let cd = 0, cn = 0; for (const k of P.weeks.slice(Math.max(0, cw - 4), cw)) { const c = coreOf(k, t); cd += c.done; cn += c.n; }
    const M4 = done().filter(s => diff(s.d, t) < 28), core = !P.leer && P.weeks.some(k => coreOf(k).n), mine = k => inPlan(k) || wished(k) || M4.some(s => s.sport === k), far = (k, f) => Math.max(0, ...done().filter(s => s.sport === k && diff(s.d, t) <= 30).map(s => s[f] || 0));
    const D = done(), lifts = LIFTS.map(l => { const a = D.filter(s => s.lift === l && s.kg).map(s => ({ ...s, rm: s.kg * (1 + (s.reps || 1) / 30) })); return { l, a, best: Math.max(0, ...a.map(x => x.rm)) }; }).filter(x => x.a.length);
    const R = [...logs(), ...all().filter(s => s.d < t && !S.sessions[s.id]).map(s => ({ id: s.id, d: s.d, sport: s.sport, title: s.title, open: true, mv: movable(s) }))].sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0).filter(s => !S.filter || s.sport === S.filter);
    const rk = t < P.start ? null : t > P.end || pd(t).getDay() === 0 ? P.weeks[cw - 1] : P.weeks[cw - 2];
    return `<section><div class="seg" role="group" aria-label="Ansicht"><a href="#fortschritt" aria-current="page">Training</a><a href="#statistik">Statistik</a></div><dl class="nums">
      ${P.weight ? `<div><dt>Gewicht, Wochenmittel</dt><dd>${m ? `${n(m, 1)} <small>kg</small>` : '–'}</dd><p>${lw ? `${[diff(lw.d, t) > 6 && `Stand ${dm(lw.d)}`, P.corridor && `Korridor heute ${n(corr(t, 'lo'), P.ki ? 1 : 0)} bis ${n(corr(t, 'hi'), P.ki ? 1 : 0)} kg`].filter(Boolean).join(', ') || `zuletzt am ${dm(lw.d)}`}${tr != null ? `, Trend ${tr > 0 ? '+' : '−'}${n(Math.abs(tr), 1)} kg pro Woche` : ''}` : daily('kg').length ? 'Bisher nur später am Tag gewogen. Für den Trend zählt vor dem Frühstück.' : 'Trag den ersten Wert auf der Startseite ein.'}</p></div>` : ''}
      ${L || mine('run') ? `<div><dt>Längster Lauf, 30 Tage</dt><dd>${L ? `${n1(L)} <small>km</small>` : '–'}</dd><p>${L ? `Als Nächstes höchstens ${n1(L * 1.1)} km` : 'Noch kein Lauf eingetragen.'}</p></div>` : ''}${P.ki && mine('bike') && !mine('run') ? `<div><dt>Längste Fahrt, 30 Tage</dt><dd>${far('bike', 'km') ? `${n1(far('bike', 'km'))} <small>km</small>` : '–'}</dd><p>${far('bike', 'km') ? 'am Stück' : 'Noch keine Fahrt eingetragen.'}</p></div>` : ''}${P.ki && mine('swim') && !P.crawl && !mine('run') ? `<div><dt>Weiteste Schwimmstrecke, 30 Tage</dt><dd>${far('swim', 'm') ? `${n(far('swim', 'm'))} <small>m</small>` : '–'}</dd><p>${far('swim', 'm') ? 'in einer Einheit' : 'Noch nichts eingetragen.'}</p></div>` : ''}
      ${P.crawl ? `<div><dt>Kraul am Stück</dt><dd>${bc ? `${n(bc)} <small>m</small>` : '–'}</dd><p>${nx ? `Nächste Marke ${n(nx.m)} m bis ${dm(nx.d)}` : 'Alle Marken erreicht.'}</p></div>` : ''}
      ${core ? `<div><dt>Kerneinheiten, 4 Wochen</dt><dd>${cn ? `${cd} <small>von ${cn}</small>` : '–'}</dd><p>${cn ? 'fällig bis heute' : 'Startet mit Woche 1.'}</p></div>` : `<div><dt>Training, 4 Wochen</dt><dd>${n1(M4.reduce((a, s) => a + (s.min || 0), 0) / 60)} <small>h</small></dd><p>${M4.length} ${M4.length === 1 ? 'Einheit' : 'Einheiten'}</p></div>`}</dl></section>
    ${P.weight ? `<section><div class="bar"><h2>${P.corridor ? 'Gewicht im Korridor' : 'Gewicht'}</h2><button data-day-edit>Nachtragen</button><button data-zoom>${S.zoom ? 'Ganzer Weg' : 'Letzte 8 Wochen'}</button></div><p class="sub">${esc(P.prose.weight || 'Punkte sind Messwerte, die Linie ist das Wochenmittel.')}${late('kg').length ? ' Hohle Punkte sind später am Tag gewogen und zählen nicht mit.' : ''}</p>${W.length || P.corridor ? '<svg class="chart" data-c="weight" height="290" role="img" aria-label="Gewichtsverlauf"></svg>' : ''}</section>` : ''}
    ${P.fat ? `<section><h2>Körperfett</h2>${early('fat').length ? '<p class="sub">Punkte sind Messwerte, die Linie ist das Wochenmittel (%). Die Waage schätzt nur, deshalb zählt der Trend.</p><svg class="chart" data-c="fat" height="200" role="img" aria-label="Verlauf des Körperfetts in Prozent"></svg>' : '<p class="sub">Noch kein Wert eingetragen.</p>'}</section>` : ''}
    ${rk ? cardRecap(rk) : ''}
    <section><div class="bar"><h2>Historie</h2><button data-add="${t}">+ Hinzufügen</button><select id="filter" aria-label="Sportart filtern" style="width:auto"><option value="">Alle Sportarten</option>${USED.map(([a, b]) => `<option value="${a}"${S.filter === a ? ' selected' : ''}>${b}</option>`).join('')}</select></div>
      ${R.length ? `<table class="log" id="log"><thead><tr><th>Datum</th><th>Einheit</th><th></th></tr></thead><tbody>${R.slice(0, S.more).map(s => `<tr><td>${WD[pd(s.d).getDay()]} ${dm(s.d)}</td><td><b>${esc(s.title)}</b><br>${s.open ? `<span style="color:var(--warn)">noch nichts eingetragen</span>${s.mv ? `<div class="lk"><button class="mv" data-move="${esc(s.id)}" aria-label="${esc(s.title)} verschieben">Verschieben</button></div>` : ''}` : s.status === 'skip' ? 'ausgelassen' : esc(values(s))}${s.note ? `<br><span style="color:var(--mute)">${esc(s.note)}</span>` : ''}</td><td><button data-log="${esc(s.id)}">${s.open ? 'Eintragen' : 'Ändern'}</button></td></tr>`).join('')}</tbody></table>${R.length > S.more ? '<button data-more style="margin-top:12px">Mehr anzeigen</button>' : ''}` : '<p class="sub">Noch keine Einträge.</p>'}</section>
    <div class="two">${inPlan('run') ? '<section><h2>Langer Lauf</h2><p class="sub">Hell ist geplant, kräftig ist gelaufen (km).</p><svg class="chart" data-c="long" height="230" role="img" aria-label="Langer Lauf pro Woche, geplant und gelaufen"></svg></section>' : ''}
    ${P.crawl ? `<section><h2>Kraul am Stück</h2><p class="sub">${esc(P.prose.crawl)}</p><svg class="chart" data-c="crawl" height="230" role="img" aria-label="Kraul am Stück gegen die Meilensteine"></svg></section>` : ''}</div>
    ${core ? `<section style="margin-top:40px"><h2>Dranbleiben</h2><p class="sub">Erledigte Kerneinheiten pro Woche, also alles außer „freiwillig“. Tippen öffnet die Woche.</p><div class="weeks">${P.weeks.slice(0, cw + 4).map(k => { const c = coreOf(k); return `<button data-go="${k.w}" class="${k.w === cw ? 'cur' : ''}" style="--p:${Math.round(100 * c.done / (c.n || 1))}%" aria-label="Woche ${k.w}, ${c.done} von ${c.n}">${k.w}<small>${c.done}/${c.n}</small></button>`; }).join('')}</div></section>` : ''}
    <section><h2>Trainingszeit pro Woche</h2><p class="sub">${['swim', 'bike', 'run', 'gym'].filter(s => inPlan(s) || D.some(x => x.sport === s)).map(s => `<b style="color:var(--${s})">${SPORT[s]}</b>`).join(', ')}</p><svg class="chart" data-c="hours" height="210" role="img" aria-label="Trainingszeit pro Woche nach Sportart"></svg></section>
    ${LIFTS.length ? `<section style="margin-top:40px"><h2>Kraft halten</h2>${lifts.length ? lifts.map(x => { const l = x.a.at(-1), p = Math.round(100 * (l.rm / x.best - 1)); return `<p style="margin-top:12px"><b>${esc(x.l)}</b>: zuletzt ${n1(l.kg)} kg × ${l.reps || 1} (${dm(l.d)}). ${p < -5 ? `<b style="color:var(--bad)">${-p} % unter deinem Bestwert.</b>` : p < 0 ? `${-p} % unter deinem Bestwert, das ist im Rahmen.` : 'Das ist dein Bestwert.'}</p>`; }).join('') : '<p class="sub">Trag bei Kraft A und B den schwersten Satz ein. Die Last soll gleich bleiben.</p>'}</section>` : ''}`;
  }

  // Rennen: reg ist true oder die Kennung des Hakens, der die Anmeldung bestätigt. info: [[Überschrift, Text], …]
  const entry = r => r.reg === undefined ? null : r.reg === true || !!S.checks[r.reg];
  function openInfo(title, html) {
    S.dlg = { kind: 'info' };
    $('#form').innerHTML = `<h3 id="dt">${esc(title)}</h3>${html}<div class="acts"><button type="button" class="main" data-close>Schließen</button></div>`;
    if (!$('#dlg').open) $('#dlg').showModal();
  }
  const raceInfo = r => { const n = diff(today(), r.d), e = entry(r), L = [['Termin', `${r.ca ? 'voraussichtlich ' : ''}${wd(r.d)}${n > 1 ? `, noch ${n} Tage` : n === 1 ? ', morgen' : n === 0 ? ', heute' : ''}`], ...(e === null ? [] : [['Anmeldung', e ? 'angemeldet' : 'noch nicht angemeldet']]), ...(r.info || [])]; return `<dl class="info">${L.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`; };
  const openRace = r => openInfo(r.name, raceInfo(r));
  // Werte für statistik.js
  const facts = () => { const Z = window.STORE?.profile || {}, W = weights(), l = W.at(-1), X = { P, Z, done: done(), kg: l ? mean6(l.d) : daily('kg').at(-1)?.kg ?? null, today: today(), bike: inPlan('bike') || wished('bike'), lauf: inPlan('run') || wished('run') || !!Z.laeufe?.length || done().some(isRun), W: S.W, open: S.open.has('s-how'), corr }; X.dist = S.dist || STAT.best(X); return X; };
  // Tab „Rennen“: das nächste ausführlich, dann alle, dann der Kurs auf das Hauptrennen
  function vRaces() {
    const t = today(), next = P.races.find(r => r.d >= t);
    return `${next ? `<section class="card"><p class="sub">Als Nächstes</p><h2>${esc(next.name)}</h2>${raceInfo(next)}</section>` : ''}
      ${P.races.length ? '' : '<section><h2>Noch kein Rennen</h2><p class="sub">Trag eins ein, dann zählt die App runter und rechnet aus, wo du stehst.</p><div class="acts" style="margin-top:14px"><button class="main" data-p="goals">Rennen eintragen</button></div></section>'}<section${P.races.length ? '' : ' hidden'}><h2>Alle Rennen</h2><ul class="races">${P.races.map((r, i) => { const x = `<b>${r.ca ? 'ca. ' : ''}${wd(r.d)}</b> ${esc(r.name)}`; return `<li${r.d < t ? ' style="opacity:.6"' : ''}>${r.info ? `<button data-race="${i}">${x}${entry(r) === false ? '<small>noch nicht angemeldet</small>' : ''}</button>` : `<div class="r">${x}</div>`}</li>`; }).join('')}</ul>${P.ki ? '<div class="acts" style="margin-top:14px"><button data-p="goals">Rennen ändern</button></div>' : ''}</section>
      ${P.course && t <= (P.course.d || P.end) ? (P.course.auto ? STAT.course(facts()) : vCourse()) : ''}`;
  }
  // Tab „Termine“: Fristen, Prüfungen und private Termine nach Monat, Erledigtes eingeklappt
  function vDates() {
    const t = today(), all = checks(), done = all.filter(c => checkState(c).ok), mon = d => pd(d).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
    const L = [...all.filter(c => !checkState(c).ok).map(c => ({ d: c.d, h: checkItem(c, true) })), ...P.events.filter(e => (e.e || e.d) >= t).map(e => ({ d: e.d, h: `<li class="ev"><i aria-hidden="true"></i><div>${esc(e.n)}<small>${span(e)}</small></div></li>` }))].sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
    const G = []; for (const x of L) { const m = mon(x.d); if (G.at(-1)?.m !== m) G.push({ m, h: '' }); G.at(-1).h += x.h; }
    return `<section class="dates"><h2>Termine</h2>${G.length ? '<p class="sub">Mit Kästchen zum Abhaken, mit Punkt privat.</p>' : ''}${G.map(g => `<h3>${g.m}</h3><ul class="todo">${g.h}</ul>`).join('') || '<p>Gerade steht nichts an.</p>'}${P.ki ? '<div class="acts" style="margin-top:14px"><button data-p="frei">Urlaub oder Reise eintragen</button></div>' : ''}
      ${done.length ? `<details class="fold" data-o="dates-done"${S.open.has('dates-done') ? ' open' : ''}><summary>Erledigt (${done.length})</summary><ul class="todo">${done.map(c => checkItem(c)).join('')}</ul></details>` : ''}</section>`;
  }
  // Werte von der Waage für einen beliebigen Tag nachtragen oder ändern. Leere Felder löschen den Wert.
  function openDay(d) {
    const v = S.days[d] || {}; S.dlg = { kind: 'day' };
    $('#form').innerHTML = `<h3 id="dt">Werte nachtragen</h3><div class="f"><label class="wide">Tag<input id="f-d" name="d" type="date" max="${today()}" value="${esc(d)}"></label>${inp('kg', 'Gewicht (kg)', de(v.kg))}${inp('fat', 'Körperfett (%)', de(v.fat))}</div>${wannIn(wannOf(v, d))}
      <div id="err" role="alert"></div><div class="acts"><button class="main" value="day">Speichern</button><button type="button" class="text" data-close>Abbrechen</button></div>`;
    if (!$('#dlg').open) $('#dlg').showModal();
  }

  // Die Ansicht „Plan“ besteht aus Abschnitten in P.prose.plan. Persönliche Texte stehen nur dort, nicht in diesem Code.
  function vPlan() {
    if (P.leer) return `<section><h2>Noch kein Plan</h2><p class="sub">Trag deine Ziele ein, dann schreibt dir eine KI deiner Wahl den Plan. Was du bis dahin einträgst, bleibt und fließt in den Plan ein.</p><div class="acts" style="margin-top:14px"><button class="main" data-p="next">Plan holen</button></div></section>`;
    const cw = curWeek(), g = (k, key) => k.sessions.find(s => s.base.key === key)?.base, RUN = inPlan('run'), SW = inPlan('swim') && !P.crawl;
    const table = L => `<div class="scroll"><table class="tab"><thead><tr><th>Woche</th>${RUN ? '<th>Langer Lauf</th>' : ''}${inPlan('bike') ? '<th>Rad</th>' : ''}${P.crawl ? '<th>Kraul</th>' : ''}${SW ? '<th>Schwimmen</th>' : ''}<th>Schwerpunkt</th></tr></thead><tbody>${L.map(k => { const r = k.sessions.find(s => s.sport === 'race'), lo = g(k, 'long'), bl = g(k, 'bikel'), bm = k.sessions.reduce((a, s) => a + (s.sport === 'bike' && s.base?.min || 0), 0), bk = bl?.km ? bl : bm ? { min: bm } : null, sw = g(k, 'swiml'); return `<tr data-go="${k.w}" class="${k.w === cw ? 'cur ' : ''}${r ? 'rc' : ''}"><td><a href="#woche" data-go="${k.w}">${k.w}</a> <small>${dm(k.mo)}</small></td>${RUN ? `<td>${r?.km ? `${n1(r.km)} km` : lo?.km ? `${n1(lo.km)} km` : '–'}</td>` : ''}${inPlan('bike') ? `<td>${bk ? (bk.km ? `${bk.km} km` : `${bk.min} min`) : '–'}</td>` : ''}${P.crawl ? `<td>${sw ? (sw.crawl ? `${n(sw.crawl)} m` : 'Test') : '–'}</td>` : ''}${SW ? `<td>${n(k.sessions.reduce((a, s) => a + (s.sport === 'swim' && s.base?.m || 0), 0))} m</td>` : ''}<td>${r ? `${esc(r.title)}, ${WD[pd(r.d).getDay()]} ${dm(r.d)}` : esc(k.name)}</td></tr>`; }).join('')}</tbody></table></div>`;
    const gym = L => L.map(([key, t]) => `<h3 style="margin-top:20px">${esc(t)}</h3><ul>${g(P.weeks[2], key).steps.map(x => `<li>${nb(x)}</li>`).join('')}</ul>`).join('');
    // Zuerst der Plan ab dieser Woche, dann die Rennen, Texte nur eingeklappt
    const T = P.prose.plan || [{ h: 'Plan', table: [0, 999] }], rest = b => P.weeks.slice(...b.table).filter(k => k.w >= cw), fold = (b, i) => { const [, h, x] = b.html?.match(/^\s*<h2>(.*?)<\/h2>([\s\S]*)$/) || ['', esc(b.h || 'Hinweise'), b.html || (b.gym ? gym(b.gym) : '')]; return `<details class="fold prose" data-o="plan-${i}"${S.open.has(`plan-${i}`) ? ' open' : ''}><summary>${h}</summary>${x}</details>`; };
    return `${T.filter(b => b.table && rest(b).length).map(b => `<section><h2>${esc(b.h)}</h2>${table(rest(b))}</section>`).join('')}<section>${T.map((b, i) => b.table || b.races || b.events ? '' : fold(b, i)).join('')}${P.ki ? '<h3 style="margin-top:26px">Plan ändern</h3><p class="sub">Einzelne Einheiten verschiebst du auf der Startseite. Für alles Größere schreibt die KI einen neuen Abschnitt.</p><div class="acts" style="margin-top:12px"><button data-p="next">Neuer Abschnitt mit KI</button><button data-p="goals">Ziele ändern</button></div>' : ''}</section>`;
  }

  // ---------- Diagramme ----------
  const wx = (W, a, b, l, r) => d => l + (W - l - r) * diff(a, d) / diff(a, b);
  const months = (a, b, X, y, W) => { let o = '', t = pd(a), last = -99; t = new Date(t.getFullYear(), t.getMonth() + 1, 1); while (iso(t) <= b) { const x = X(iso(t)); if (x - last > 34 && x < W - 14) { o += `<text x="${x}" y="${y}">${MON[t.getMonth()]}</text>`; last = x; } t = new Date(t.getFullYear(), t.getMonth() + 1, 1); } return o; };
  const C = {
    course(W, H) {
      const X_ = est(), E = P.course, at = X_.at, mx = Math.max(E.lim[2], X_.total[2]), X = m => (W - 2) * m / mx, seg = [['swim', 0, at[0]], ['bike', at[0] + E.t1, at[1]], ['run', at[1] + E.t2, at[2]]], [lo, , hi] = X_.total;
      return seg.map(([s, a, b]) => `<rect x="${X(a)}" y="26" width="${X(b) - X(a)}" height="26" rx="4" fill="var(--${s})"/><text class="big" x="${s === 'swim' ? X(a) : X(a) + (X(b) - X(a)) * (s === 'bike' && W < 420 ? 0.65 : 0.5)}" y="18"${s === 'swim' ? '' : ' text-anchor="middle"'}>${SPORT[s]}</text>`).join('')
        + (hi > lo ? `<path d="M${X(lo)} 39H${X(hi)}M${X(lo)} 33v12M${X(hi)} 33v12" stroke="var(--ink)" stroke-width="2" fill="none"/>` : '')
        + E.lim.map((m, i) => `<line x1="${X(m)}" x2="${X(m)}" y1="22" y2="58" stroke="var(--ink)" stroke-width="2"/><text x="${X(m)}" y="73" text-anchor="${i === 2 ? 'end' : 'middle'}">Limit ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}</text>`).join('');
    },
    weight(W, H) {
      const t = today(), A = weights(), a = S.zoom ? plus(t, -56) : A.length && A[0].d < P.start ? A[0].d : P.start, b = S.zoom ? plus(t, 14) : P.wEnd, X = wx(W, a, b, 34, 8), K = P.corridor;
      const vis = A.filter(w => w.d >= a), Q = late('kg').filter(w => w.d >= a), all = [...(vis.length ? vis : A.slice(-1)), ...Q].map(w => w.kg).concat( K ? [corr(a < P.start ? P.start : a, 'hi'), corr(b, 'lo')] : []), lo = Math.floor((Math.min(...all) - 1) / 2) * 2, hi = Math.ceil((Math.max(...all) + 1) / 2) * 2, Y = v => 34 + (H - 62) * (hi - v) / (hi - lo);
      const st = S.zoom ? 2 : 5; let o = ''; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) o += `<line x1="34" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="0" y="${Y(v) + 4}">${v}</text>`;
      const pts = []; for (let d = a < P.start ? P.start : a; d < b; d = plus(d, 7)) pts.push(d); pts.push(b);
      if (K && b > P.start) o += `<path d="M${pts.map(d => `${X(d)},${Y(corr(d, 'hi'))}`).join('L')}L${pts.reverse().map(d => `${X(d)},${Y(corr(d, 'lo'))}`).join('L')}Z" fill="light-dark(#a9dbb0,#28603a)" opacity=".6"/>`;
      // Auf dem Handy tragen nur die nächsten drei Rennen und das Ziel einen Namen, wie auf dem Zeitstrahl
      const R = P.races.filter(r => r.d >= a && r.d <= b), ahead = R.filter(r => r.d >= t).slice(0, 3), named = r => W >= 640 || r.short === P.goal || ahead.includes(r);
      R.forEach(r => { const x = X(r.d); o += `<line x1="${x}" x2="${x}" y1="${named(r) ? 16 + 16 * r.row : 52}" y2="${H - 26}" stroke="var(--mute)" stroke-dasharray="2 4"/><text x="${Math.min(x, W)}" y="${12 + 16 * r.row}" text-anchor="${x > W - 40 ? 'end' : 'middle'}">${named(r) ? r.short : ''}</text>`; });
      if (t >= a && t <= b) o += `<line x1="${X(t)}" x2="${X(t)}" y1="34" y2="${H - 26}" stroke="var(--hot)" stroke-width="2"/>`;
      o += vis.map(w => `<circle cx="${X(w.d)}" cy="${Y(w.kg)}" r="3.5" fill="var(--swim)" opacity=".45"/>`).join('') + Q.map(w => `<circle cx="${X(w.d)}" cy="${Y(w.kg)}" r="3.5" fill="none" stroke="var(--swim)" stroke-width="1.5"/>`).join('');
      const seg = []; vis.forEach((w, i) => { if (!i || diff(vis[i - 1].d, w.d) > 14) seg.push([]); seg.at(-1).push(`${X(w.d)},${Y(mean6(w.d, A))}`); }); o += seg.map(s => `<polyline points="${s.join(' ')}" fill="none" stroke="var(--swim)" stroke-width="3" stroke-linejoin="round"/>`).join('');
      const l = vis.at(-1); if (l) { const m = mean6(l.d, A), x = X(l.d); o += `<circle cx="${x}" cy="${Y(m)}" r="6" fill="var(--swim)"/><text class="big" x="${x + (x > W - 90 ? -10 : 10)}" y="${Y(m) - 8}" text-anchor="${x > W - 90 ? 'end' : 'start'}">${n(m, 1)} kg</text>`; }
      return o + months(a, b, X, H - 6, W);
    },
    fat(W, H) {
      const t = today(), A = early('fat'), a = A[0].d < plus(t, -28) ? A[0].d : plus(t, -28), X = wx(W, a, t, 34, 74), Q = late('fat').filter(x => x.d >= a), v = [...A, ...Q].map(x => x.fat), lo = Math.floor(Math.min(...v) - 1), hi = Math.ceil(Math.max(...v) + 1), Y = y => 12 + (H - 40) * (hi - y) / (hi - lo), st = Math.ceil((hi - lo) / 5);
      let o = ''; for (let y = Math.ceil(lo / st) * st; y <= hi; y += st) o += `<line x1="34" x2="${X(t)}" y1="${Y(y)}" y2="${Y(y)}" stroke="var(--line)"/><text x="0" y="${Y(y) + 4}">${y}</text>`;
      const l = A.at(-1), m = mean6(l.d, A, 'fat');
      o += Q.map(x => `<circle cx="${X(x.d)}" cy="${Y(x.fat)}" r="3.5" fill="none" stroke="var(--swim)" stroke-width="1.5"/>`).join('') + A.map(x => `<circle cx="${X(x.d)}" cy="${Y(x.fat)}" r="3.5" fill="var(--swim)" opacity=".45"/>`).join('') + `<polyline points="${A.map(x => `${X(x.d)},${Y(mean6(x.d, A, 'fat'))}`).join(' ')}" fill="none" stroke="var(--swim)" stroke-width="3" stroke-linejoin="round"/><circle cx="${X(l.d)}" cy="${Y(m)}" r="6" fill="var(--swim)"/><text class="big" x="${X(l.d) + 11}" y="${Y(m) + 5}">${n(m, 1)} %</text>`;
      return o + (diff(a, t) > 90 ? months(a, t, X, H - 6, W) : `<text x="34" y="${H - 6}">${dm(a)}</text><text x="${X(t)}" y="${H - 6}" text-anchor="middle">heute</text>`);
    },
    long(W, H) {
      const D = done(), g = (W - 26) / P.weeks.length, pk = k => k.sessions.reduce((m, s) => Math.max(m, (s.long || s.sport === 'race') && s.km < 60 ? s.km : 0), 0), top = Math.max(6, ...P.weeks.map(pk)) * 1.043, st = top > 32 ? 10 : top > 12 ? 5 : 2, Y = v => 10 + (H - 36) * (1 - v / top); let o = [...Array(Math.floor(top / st))].map((_, i) => (i + 1) * st).map(v => `<line x1="26" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="0" y="${Y(v) + 4}">${v}</text>`).join('');
      P.weeks.forEach((k, i) => { const p = pk(k), a = D.filter(s => isRun(s) && s.d >= k.mo && s.d <= k.end).reduce((m, s) => Math.max(m, s.km), 0), x = 26 + i * g;
        if (p) o += `<rect x="${x + 1}" width="${g - 2}" y="${Y(p)}" height="${Y(0) - Y(p)}" fill="var(--run)" opacity=".28"/>`; if (a) o += `<rect x="${x + 1}" width="${g - 2}" y="${Y(Math.min(a, top))}" height="${Y(0) - Y(Math.min(a, top))}" fill="var(--run)"/>`;
        if (k.w === curWeek()) o += `<rect x="${x + 1}" width="${g - 2}" y="${Y(0) + 2}" height="4" fill="var(--hot)"/>`; });
      return o + months(P.start, P.end, wx(W, P.start, P.end, 26, 0), H - 6, W);
    },
    crawl(W, H) {
      const top = Math.max(...P.crawl.map(c => c.m)) * 1.15, st = top > 1200 ? 500 : top > 500 ? 200 : 100, X = wx(W, P.start, P.end, 40, 6), Y = v => 14 + (H - 40) * (1 - v / top), D = done().filter(s => s.crawl && s.d >= P.start); let o = [...Array(Math.floor(top * .95 / st))].map((_, i) => (i + 1) * st).map(v => `<line x1="40" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="0" y="${Y(v) + 4}">${n(v)}</text>`).join('');
      let p = `M${X(P.start)},${Y(0)}`, v = 0; P.crawl.forEach(c => { p += `H${X(c.d)}V${Y(c.m)}`; v = c.m; }); p += `H${X(P.end)}V${Y(0)}Z`; o += `<path d="${p}" fill="var(--swim)" opacity=".22"/>`;
      const bc = bestCrawl(); P.crawl.forEach(c => { o += `<circle cx="${X(c.d)}" cy="${Y(c.m)}" r="6" fill="${bc >= c.m ? 'var(--good)' : 'var(--bg)'}" stroke="var(--swim)" stroke-width="3"/>`; });
      o += D.map(s => `<circle cx="${X(s.d)}" cy="${Y(Math.min(s.crawl, top))}" r="5" fill="var(--swim)"/>`).join(''); const nx = P.crawl.find(c => c.m > bc); if (nx) o += `<text class="big" x="${X(nx.d) + (X(nx.d) > W - 80 ? -10 : -8)}" y="${Y(nx.m) - 11}" text-anchor="${X(nx.d) < 90 ? 'start' : 'end'}">${n(nx.m)} m</text>`;
      return o + months(P.start, P.end, X, H - 6, W);
    },
    hours(W, H) {
      const D = done(), c = curWeek(), first = plus(P.start, -28), N = Math.max(12, c + 4 + 1), g = Math.min(64, (W - 26) / N), rows = [...Array(N)].map((_, i) => { const a = plus(first, i * 7), b = plus(a, 6); return { a, v: ['swim', 'bike', 'run', 'gym'].map(s => D.filter(x => (x.sport === s || (s === 'run' && x.sport === 'race')) && x.d >= a && x.d <= b).reduce((t, x) => t + (x.min || 0), 0) / 60) }; });
      const mx = Math.max(4, ...rows.map(r => r.v.reduce((a, b) => a + b))), Y = v => 16 + (H - 40) * (1 - v / mx), st = mx > 8 ? 4 : mx > 4 ? 2 : 1; let o = ''; for (let v = st; v <= mx; v += st) o += `<line x1="26" x2="${26 + N * g}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="0" y="${Y(v) + 4}">${v} h</text>`;
      let last = -99; rows.forEach((r, i) => { let s = 0; const x = 30 + i * g; r.v.forEach((v, j) => { if (v) o += `<rect x="${x}" width="${g - 5}" y="${Y(s + v)}" height="${Y(s) - Y(s + v)}" fill="var(--${['swim', 'bike', 'run', 'gym'][j]})"/>`; s += v; }); if (x - last > 44) { o += `<text x="${x}" y="${H - 6}">${dm(r.a)}</text>`; last = x; } });
      return o;
    }
  };
  const draw = el => { const W = el.clientWidth, H = +el.getAttribute('height'); if (W > 50) { el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.innerHTML = (C[el.dataset.c] || STAT.charts(facts())[el.dataset.c])(W, H); } };
  const ro = new ResizeObserver(es => es.forEach(e => e.target.id === 'route' ? requestAnimationFrame(route) : draw(e.target)));

  function route() {
    const el = $('#route'), W = el.clientWidth, pad = Math.max(24, (W - 1080) / 2 + 40); if (W < 50) return;
    const X = d => pad + (W - 2 * pad) * Math.min(1, Math.max(0, diff(P.start, d) / diff(P.start, P.lineEnd || P.end))), t = today(), me = X(t), nx = P.races.find(r => r.d >= t), small = W < 640;
    const say = S.conn === 'load' ? '' : coachToday().say, bw = say.length * 7.1 + 28, mw = 116, mx = Math.min(W - mw - 8, Math.max(8, me - 40)), right = mx + mw + bw + 16 < W, up = say && !right && mx - bw - 8 < 6, y = up ? 146 : 108;
    // Privates bleibt leise: blasse Marken auf der Linie, kleine Namen darüber. Was keinen Platz hat, steht als nächster Termin unten.
    const rows = [[], []], next = P.events.find(e => (e.e || e.d) >= t), named = new Set();
    const priv = P.events.map(e => {
      const a = X(e.d), b = X(e.e || e.d), w = e.short.length * 6.6 + 8; let c = a, k = -1;
      // Der Name endet am Beginn des Termins. Ist dort besetzt, beginnt er am Streifen oder steht über der Mitte.
      if (!small) for (const m of [a + 8 - w / 2, a - 8, a + w / 2 - 4, (a + b) / 2]) { const l = m - w / 2, r = m + w / 2; if (r > W || (l < mx + mw && r > mx)) continue; k = rows.findIndex(q => q.every(([u, v]) => r < u || l > v)); if (k >= 0) { c = m; rows[k].push([l, r]); if (k) { const s = Math.max(a, c); rows[0].push([s - 2, s + 2]); } named.add(e); break; } }
      return `<g class="pv"><title>${esc(e.n)}, ${span(e)}</title>${e.e ? `<path d="M${a} ${y + 6}H${b}" stroke-width="9" stroke-linecap="round"/>` : `<circle cx="${a}" cy="${y + 6}" r="4.5"/>`}${k > 0 ? `<path d="M${Math.max(a, c)} ${y - 1}V${y - 23}" stroke-width="1"/>` : ''}${k < 0 ? '' : `<text x="${c}" y="${y - 10 - k * 17}" text-anchor="middle">${esc(e.short)}</text>`}</g>`;
    }).join('');
    // Auf dem Handy tragen nur die nächsten drei Rennen und das Ziel einen Namen, der Rest sind kleine Punkte. Alle Rennen stehen unter „Plan“.
    const ahead = P.races.filter(r => r.d >= t), named3 = small ? P.races.filter(r => ahead.indexOf(r) >= 0 && ahead.indexOf(r) < 3 || r.short === P.goal) : P.races, ends = [];
    const show = named3.map(r => { if (!small) return r; const x = X(r.d) + 9, l = x - r.short.length * 7.2 - 10; let k = 0; while (ends[k] > l) k++; ends[k] = x; return { ...r, row: k, dx: 0 }; });
    // „Heute“ nimmt den ersten freien Platz am Punkt, ohne Rennnamen oder Linien zu kreuzen. Ist nichts frei, steht es in einer eigenen Reihe darunter.
    const hw = small ? 36 : 80, fit = l => Math.max(4, Math.min(W - hw - 4, l)), lab = show.map(r => { const x = X(r.d), v = small && r.dx || 0; return { k: r.row, x, l: v + x + 2 - r.short.length * 6.9 - (small ? 0 : 36), r: v + x + 12 }; });
    const off = q => me < q.l || me > q.r, free = (l, k) => lab.every(q => q.k === k ? q.r < l || q.l > l + hw : q.k < k ? off(q) : q.x < l - 3 || q.x > l + hw);
    const last = Math.max(2, ...lab.map(q => q.k)) + 1; let hk = last, hl = fit(me - hw / 2);
    out: for (let k = 0; k < last; k++) for (const m of [me - 5, me + 14, me - hw / 2, me + 5 - hw]) if (free(fit(m), k)) { hk = k; hl = fit(m); break out; }
    const more = 26 * (Math.max(hk, ...lab.map(q => q.k)) - 1), now = `${hk < last || lab.every(off) ? `<path class="nl" d="M${me} ${y + 6}V${y + 22 + hk * 26}" stroke="#fff" opacity=".35"/>` : ''}<text class="nw" x="${hl}" y="${y + 36 + hk * 26}">Heute${small ? '' : ` <tspan class="dt">${dm(t)}</tspan>`}</text>`;
    const foot = !small && next && !named.has(next) ? `Privat: ${next.n}, ${span(next)}` : '', H = y + (foot ? 112 : 90) + more;
    el.style.height = H + 'px';
    const wave = (yy, a) => { let p = `M0 ${yy}`; for (let x = 0; x < W; x += 48) p += `q12 ${-a} 24 0t24 0`; return p; };
    el.setAttribute('viewBox', `0 0 ${W} ${H}`);
    el.innerHTML = `<path d="M0 ${y - 22}C${W * .12} ${y - 62} ${W * .24} ${y - 50} ${W * .36} ${y - 26}S${W * .62} ${y - 74} ${W * .78} ${y - 40}S${W * .94} ${y - 56} ${W} ${y - 34}V${H}H0Z" fill="#fff" opacity=".1"/><path d="M0 ${y - 8}C${W * .2} ${y - 34} ${W * .3} ${y - 10} ${W * .5} ${y - 16}S${W * .8} ${y - 36} ${W} ${y - 10}V${H}H0Z" fill="#fff" opacity=".1"/>
      <path d="${wave(y, 7)}V${H}H0Z" fill="var(--deep)"/><path d="M${pad} ${y + 6}H${W - pad}" stroke="#fff" stroke-width="3" stroke-dasharray="1 9" stroke-linecap="round" opacity=".7"/><path d="M${pad} ${y + 6}H${me}" stroke="#ff9a5c" stroke-width="5" stroke-linecap="round"/>
      ${priv}${now}${foot ? `<text class="pf" x="${$('#lead').getBoundingClientRect().left - el.getBoundingClientRect().left}" y="${y + 88 + more}">${esc(foot)}</text>` : ''}
      ${show.map(r => `<path d="M${X(r.d)} ${y + 6}V${y + 22 + 26 * r.row}" stroke="#fff" opacity=".35"/>`).join('')}
      ${P.races.filter(r => !named3.includes(r)).map(r => `<circle cx="${X(r.d)}" cy="${y + 6}" r="4.5" fill="${r.d < t ? '#9fd6a4' : '#fff'}" stroke="var(--deep)" stroke-width="2"><title>${esc(r.name)}, ${r.ca ? 'ca. ' : ''}${dm(r.d)}</title></circle>`).join('')}
      ${show.map(r => { const x = X(r.d), yy = y + 36 + 26 * r.row, on = r.d === nx?.d; return `<circle cx="${x}" cy="${y + 6}" r="${on ? 9 : 7}" fill="${on ? '#ff9a5c' : r.d < t ? '#9fd6a4' : '#fff'}" stroke="var(--deep)" stroke-width="3"/><text x="${x + 7 + (small && r.dx || 0)}" y="${yy}" text-anchor="end" stroke="var(--deep)" stroke-width="6" stroke-linejoin="round" paint-order="stroke">${r.short}${small ? '' : ` <tspan class="dt">${r.ca ? 'ca. ' : ''}${dm(r.d)}</tspan>`}</text>`; }).join('')}
      ${say ? (() => { const c = mx + mw / 2 - 6, bx = up ? Math.min(W - bw - 8, Math.max(8, c - bw / 2)) : right ? mx + mw + 8 : mx - bw - 8, by = up ? y - 128 : y - 82; return `<path d="${up ? `M${c - 8} ${by + 32}h16l-8 11Z` : right ? `M${bx + 2} ${by + 12}l-11 9 11 5Z` : `M${bx + bw - 2} ${by + 12}l11 9-11 5Z`}" fill="#fff"/><rect x="${bx}" y="${by}" width="${bw}" height="34" rx="10" fill="#fff"/><text x="${bx + bw / 2}" y="${by + 23}" text-anchor="middle" style="fill:#10242e;font-size:17px">${esc(say)}</text>`; })() : ''}
      <g id="me" class="live">${mascotSVG('coach').replace('<svg ', `<svg x="${mx}" y="${y - 90}" width="${mw}" height="95" preserveAspectRatio="xMidYMax meet" `)}</g>`;
  }
  const mascotKind = s => ['swim', 'bike', 'run', 'gym', 'yoga', 'race'].includes(s) && s;
  // Zeile unter dem Titel
  function lead() {
    const t = today(), nx = P.races.find(r => r.d >= t), g = P.races.find(r => r.short === P.goal), over = P.goal && (!g || g.d < t) ? `${P.goal} ist geschafft` : 'Der Plan ist zu Ende', left = nx && diff(t, nx.d);
    if (nx && !left) return `Heute ist Renntag: ${nx.name}.`;
    const wk = t < P.start ? `Start am ${wd(P.start)}` : t > P.end ? over : `Woche ${curWeek()} von ${P.weeks.length}`; if (P.leer) return nx ? `Noch ${left} ${left === 1 ? 'Tag' : 'Tage'} bis ${nx.short || nx.name}.` : 'Ohne Plan unterwegs.'; return nx ? `${wk}, noch ${left} ${left === 1 ? 'Tag' : 'Tage'} bis ${nx.short || nx.name}` : `${wk.replace(/\.$/, '')}.`;
  }

  // ---------- Rendern ----------
  function render() {
    if (S.drag) { S.late = true; return; } S.late = false;
    const t = today(), v = $('#view');
    document.querySelectorAll('nav a').forEach(a => a.hash === '#' + (S.tab === 'statistik' ? 'fortschritt' : S.tab) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    $('#lead').textContent = lead();
    $('#state').textContent = { load: 'Deine Einträge werden geladen …', slow: 'Der Speicher auf diesem Gerät ist nicht erreichbar. Schließ andere Fenster der App und lade neu.', ok: '' }[S.conn];
    const a = document.activeElement, keep = a?.closest('#mc') && a.id, pos = keep && a.type === 'text' ? a.selectionStart : null; S.shown = t;
    ro.disconnect(); v.innerHTML = { woche: vWeek, fortschritt: vProg, statistik: () => STAT.view(facts()), plan: vPlan, rennen: vRaces, termine: vDates }[S.tab]();
    if (keep) { const e = document.getElementById(keep); e?.focus({ preventScroll: true }); if (e && pos !== null) e.setSelectionRange(pos, pos); }
    v.querySelectorAll('svg[data-c]').forEach(e => { draw(e); ro.observe(e); }); route(); ro.observe($('#route'));
  }
  const TABS = ['woche', 'fortschritt', 'statistik', 'plan', 'rennen', 'termine'];
  const go = tab => { S.tab = TABS.includes(tab) ? tab : 'woche'; render(); };

  // ---------- Eingabe ----------
  const inp = (k, l, v, o = '') => `<label>${l}<input id="f-${k}" name="${k}" value="${esc(v ?? '')}" ${o || 'inputmode="decimal"'} autocomplete="off"></label>`;
  const sel = (k, l, v, os) => `<label>${l}<select id="f-${k}" name="${k}">${os.map(([a, b]) => `<option value="${a}"${String(v ?? '') === String(a) ? ' selected' : ''}>${b}</option>`).join('')}</select></label>`;
  const de = v => v == null ? '' : typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : v;
  const minIn = v => typeof v !== 'number' ? v ?? '' : v % 1 ? (v >= 60 ? `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}:${String(Math.round(v % 1 * 60)).padStart(2, '0')}` : `${Math.floor(v)}:${String(Math.round(v % 1 * 60)).padStart(2, '0')}`) : String(v);
  const FIELDS = {
    run: v => inp('km', 'Strecke (km)', de(v.km)) + inp('min', 'Dauer (min oder h:mm:ss)', minIn(v.min), 'inputmode="text"') + inp('hr', 'Ø Puls', v.hr),
    bike: v => inp('min', 'Dauer (min oder h:mm:ss)', minIn(v.min), 'inputmode="text"') + inp('km', 'Strecke (km)', de(v.km)) + inp('hr', 'Ø Puls', v.hr),
    swim: v => inp('m', 'Gesamt (m)', v.m) + inp('crawl', 'Kraul am Stück (m)', v.crawl) + inp('cmin', 'Zeit dafür (mm:ss)', minIn(v.cmin), 'inputmode="text"') + inp('min', 'Dauer (min oder h:mm:ss)', minIn(v.min), 'inputmode="text"'),
    gym: v => !LIFTS.length && !v.kg ? FIELDS.yoga(v) : sel('lift', 'Schwerster Satz', v.lift, [['', '–'], ...LIFTS.map(l => [l, l])]) + inp('kg', 'Last gesamt (kg)', de(v.kg)) + inp('reps', 'Wiederholungen', v.reps) + inp('min', 'Dauer (min)', minIn(v.min), 'inputmode="text"'),
    yoga: v => inp('min', 'Dauer (min)', minIn(v.min), 'inputmode="text"')
  };
  FIELDS.race = FIELDS.run; FIELDS.other = v => FIELDS.yoga(v) + inp('km', 'Strecke (km)', de(v.km));

  function openLog(id, vals) {
    const p = planned(id), old = S.sessions[id], t = today();
    const v = vals || (old ? { ...old } : p ? { sport: p.sport, title: p.title, d: p.d <= t ? p.d : t, km: p.km, m: p.m, min: p.sport === 'gym' || p.sport === 'bike' ? p.min : null, lift: p.lift } : { sport: 'run', title: '', d: t });
    S.dlg = { kind: 'log', id };
    $('#form').innerHTML = `<h3 id="dt">${esc(p?.title || old?.title || 'Andere Einheit')}</h3><p class="sub" style="margin:0">${p?.crawl ? `Ziel: ${n(p.crawl)} m Kraul am Stück. ` : ''}${old?.src === 'garmin' ? 'Aus Garmin übernommen.' : old?.src === 'uhr' ? 'Aus der Datei deiner Uhr.' : p ? 'Die Planwerte stehen schon drin, passe sie an.' : ''}</p>
      <div class="f">${p ? '' : sel('sport', 'Sportart', v.sport, USED.some(u => u[0] === v.sport) ? USED : [...USED, [v.sport, SPORT[v.sport] || v.sport]]) + inp('title', 'Name', v.title, 'placeholder="z. B. Parkrun"')}<label class="wide">Datum<input id="f-d" name="d" type="date" value="${esc(v.d)}"></label>${(FIELDS[v.sport] || FIELDS.other)(v)}
      <label class="wide">Notiz<textarea id="f-note" name="note" rows="2">${esc(v.note)}</textarea></label></div>${rateable(v) ? radios('wie', 'Wie war’s?', Object.entries(WIE).map(([k, l]) => [k, l[0].toUpperCase() + l.slice(1)]), v.wie, 'swim') : ''}
      <div id="err" role="alert"></div><div class="acts"><button class="main" value="done">Erledigt</button>${p ? '<button value="skip">Ausgelassen</button>' : ''}${old ? '<button type="button" class="text" data-del>Löschen</button>' : ''}<button type="button" class="text" data-uhr>Aus Uhr-Datei</button><button type="button" class="text" data-close>Abbrechen</button></div>`;
    S.dlg.sport = v.sport; if (!$('#dlg').open) $('#dlg').showModal();
  }
  // Hinzufügen: Was, wann, wie viel. In der Zukunft wird eingeplant, sonst kann es auch gleich erledigt sein.
  function openAdd(v) {
    const o = optAt(OPT[v.pick ??= P.options.length], v.d), t = today(); S.dlg = { kind: 'add', pick: +v.pick };
    $('#form').innerHTML = `<h3 id="dt">Hinzufügen</h3><div class="how add"><div role="radiogroup" aria-label="Sportart">${OPT.map((x, i) => x.once && !optOn(x, v.d) && +v.pick !== i ? '' : `<label style="--k:var(--${x.sport})"${i < P.options.length ? ' class="all"' : ''}><input type="radio" name="pick" value="${i}"${+v.pick === i ? ' checked' : ''}><span>${esc(x.title)}</span></label>`).join('')}</div></div>
      <div class="f">${o.sport === 'other' ? inp('title', 'Was', v.title, 'placeholder="z. B. Wandern"') : ''}<label${o.sport === 'other' ? '' : ' class="wide"'}>Tag<input id="f-d" name="d" type="date" value="${esc(v.d)}"></label>${o.sport === 'swim' ? inp('m', 'Strecke (m)', v.m) : o.sport === 'gym' || o.sport === 'yoga' ? '' : inp('km', 'Strecke (km)', v.km)}${inp('min', 'Dauer (min)', v.min, 'inputmode="text"')}</div>
      ${o.note ? `<p class="sub" style="margin:0">${esc(o.note)}</p>` : ''}<div id="err" role="alert"></div><div class="acts">${v.d >= t ? '<button class="main" value="plan">Einplanen</button>' : ''}${v.d <= t ? `<button${v.d < t ? ' class="main"' : ''} value="done">Schon erledigt</button>` : ''}<button type="button" class="text" data-uhr>Aus Uhr-Datei</button><button type="button" class="text" data-close>Abbrechen</button></div>`;
    if (!$('#dlg').open) $('#dlg').showModal();
  }
  // Nächster passender Tag für ein Angebot mit festem Wochentag
  const optDay = (o, d) => { if (o.dow !== undefined || o.once) for (let i = 0; i < 60; i++) if (optOn(o, plus(d, i))) return plus(d, i); return d; };
  const plan = async (opt, d, x, el) => {
    const o = optAt(opt, d);
    const k = weekAt(d); if (!canDrop(d) || !k) { if (el) el.textContent = `Einplanen geht von heute bis ${dm(P.end)}`; return false; }
    const id = `w${String(k.w).padStart(2, '0')}-own-${Date.now()}`, own = clean({ d, sport: o.sport, title: o.title, meta: o.meta && x.km === o.km ? o.meta : '', note: o.note, ...x });
    if (!await write(() => db.doc('moves/' + id).set({ own }), el)) { if (!el) toast('Nicht gespeichert. Versuch es noch einmal.'); return false; }
    toast(`${o.title}: eingeplant am ${wd(d)}`, objections({ ...own }, d, [id]).join(', '), [[id, null]]); return true;
  };
  function openMove(id, withAll) {
    const s = planned(id); if (!s) return; const mates = all().filter(x => x.d === s.d && x.id !== id && movable(x)), G = withAll ? [s, ...mates] : [s], ids = G.map(x => x.id);
    S.dlg = { kind: 'move', id, all: !!withAll };
    $('#form').innerHTML = `<h3 id="dt">${short(s)} verschieben</h3><p class="sub" style="margin:0">Steht am ${wd(s.d)}${s.d !== s.d0 ? ` statt am ${wd(s.d0)}` : ''} Tipp auf den neuen Tag.</p>
      ${mates.length ? `<label class="chk"><input type="checkbox" id="f-all"${withAll ? ' checked' : ''}> ${mates.length > 1 ? 'Den ganzen Tag mitnehmen' : 'Mitnehmen'}: ${mates.map(short).join(', ')}</label>` : ''}
      <div class="pick">${moveDays(s).filter(d => d !== s.d).map((d, i, A) => { const w = weekAt(d), h = all().filter(x => x.d === d && !ids.includes(x.id)), o = [...new Set(G.flatMap(x => objections(x, d, ids)))]; return `${w !== weekAt(A[i - 1] || '') ? `<h4>${w.w === curWeek() ? 'Diese Woche' : w.w === curWeek() + 1 ? 'Nächste Woche' : `Woche ${w.w}`}</h4>` : ''}<button type="button" data-to="${d}"><b>${wd(d)}</b><span>${h.map(short).join(', ') || (ev(d) ? '' : 'frei')}${d === s.d0 ? ' (geplanter Tag)' : ''}${o.length ? `<small>${esc(o.join(', '))}</small>` : ''}</span></button>`; }).join('')}</div>
      <div id="err" role="alert"></div><div class="acts"><button type="button" data-skip>${G.every(x => x.own) ? 'Entfernen' : 'Fällt aus'}</button><button type="button" class="text" data-close>Abbrechen</button></div>`;
    if (!$('#dlg').open) $('#dlg').showModal();
  }
  // Einheiten aus Dateien der Uhr: zuordnen, prüfen, eintragen. want: Kennung der Einheit, aus der heraus die Datei gewählt wurde
  const uhrFor = (r, taken = []) => all().filter(s => s.sport === r.sport && !S.sessions[s.id] && !taken.includes(s.id) && Math.abs(diff(s.d, r.d)) <= 3);
  function openUhr(want) {
    S.dlg = { kind: 'uhr', want: planned(want) && want }; $('#form').innerHTML = `<h3 id="dt">Datei von der Uhr</h3><p class="sub" style="margin:0">Es gehen FIT, TCX, GPX und ZIP, auch mehrere auf einmal. Gelesen wird nur hier auf dem Gerät.</p><input type="file" id="u-f" multiple hidden><div class="acts"><button type="button" class="main" data-ufile>Datei wählen</button><button type="button" class="text" data-close>Abbrechen</button></div><div id="err" role="alert"></div>
      <details class="fold"><summary>Wie komme ich an die Datei?</summary><ul><li><b>COROS:</b> In der App die Einheit öffnen, oben rechts auf die drei Punkte, dann „Daten exportieren“ und FIT wählen.</li><li><b>Garmin:</b> Auf connect.garmin.com die Einheit öffnen, oben rechts aufs Zahnrad, dann „Original exportieren“.</li><li><b>Huawei:</b> HUAWEI Health gibt einzelne Einheiten nur als GPS-Strecke heraus. Einfacher ist der Umweg über Strava, falls du beides verbunden hast.</li><li><b>Polar:</b> Auf flow.polar.com im Tagebuch die Einheit öffnen, oben rechts „Exportieren“, dann FIT.</li><li><b>Suunto:</b> In der App das Training öffnen, drei Punkte, dann FIT.</li><li><b>Fitbit:</b> In der App die Aktivität öffnen und unter den weiteren Optionen exportieren. Das geht nur mit GPS.</li><li><b>Apple Watch, Samsung und andere:</b> Am einfachsten über Strava, falls du es verbunden hast.</li><li><b>Strava:</b> Auf strava.com im Browser die Einheit öffnen, drei Punkte, dann „Original exportieren“. In der App geht das nicht.</li></ul></details>`;
    if (!$('#dlg').open) $('#dlg').showModal();
  }
  async function takeUhr(files, want) {
    const L = [], bad = []; for (const f of files) try { L.push(...await UHR.read(f)); } catch (e) { bad.push(`${f.name}: ${e.message}`); }
    if (!L.length) { $('#err').textContent = bad.join(' ') || 'Keine Einheit gefunden.'; return; } L.sort((a, b) => a.d + a.at < b.d + b.at ? -1 : 1); const W = planned(want), taken = [];
    for (const r of L) { const same = logs().find(s => s.d === r.d && s.sport === r.sport && s.status === 'done' && (!r.min || !s.min || Math.abs(s.min - r.min) < Math.max(3, r.min * .1))); r.dup = same?.id; const o = uhrFor(r, taken), hit = L.length === 1 && W && !S.sessions[want] ? W : o.find(s => s.d === r.d); if (L.length === 1 && W && !r.sure) r.sport = W.sport; r.id = hit?.id || ''; if (r.id) taken.push(r.id); r.on = !same; }
    S.dlg = { kind: 'uhr', L, bad, want }; drawUhr();
  }
  function drawUhr() {
    const { L, bad } = S.dlg; $('#form').innerHTML = `<h3 id="dt">${L.length === 1 ? 'Einheit gefunden' : `${L.length} Einheiten gefunden`}</h3>${bad.map(b => `<p class="err" style="margin:0">${esc(b)}</p>`).join('')}<div class="uhr">${L.map((r, i) => { const o = uhrFor(r), W = planned(r.id), O = W && !o.includes(W) ? [W, ...o] : o; return `<div class="${r.sport}"><label class="chk"><input type="checkbox" data-u="${i}" data-uk="on"${r.on ? ' checked' : ''}><span><b>${wd(r.d)}, ${r.at} Uhr</b><small>${esc(values(r)) || 'ohne Werte'}</small>${r.dup ? '<small style="color:var(--warn)">Sieht aus wie schon eingetragen</small>' : ''}</span></label><div class="f"><label>Sportart<select data-u="${i}" data-uk="sport">${Object.entries(SPORT).map(([a, b]) => `<option value="${a}"${a === r.sport ? ' selected' : ''}>${b}</option>`).join('')}</select></label><label>Gehört zu<select data-u="${i}" data-uk="id"><option value="">nicht im Plan</option>${O.map(s => `<option value="${esc(s.id)}"${s.id === r.id ? ' selected' : ''}>${wd(s.d)} ${short(s)}</option>`).join('')}</select></label></div></div>`; }).join('')}</div><div id="err" role="alert"></div><div class="acts"><button type="button" class="main" data-ugo>Eintragen</button><button type="button" class="text" data-close>Abbrechen</button></div>`;
    if (!$('#dlg').open) $('#dlg').showModal();
  }
  // Umrechnen, wenn die Sportart von Hand geändert wird: Schwimmen steht in Metern, alles andere in Kilometern
  function uhrSport(r, to) { if (to === 'swim' && r.km) { r.m = Math.round(r.km * 1000); delete r.km; delete r.half; } else if (r.sport === 'swim' && r.m) { r.km = Math.round(r.m / 10) / 100; delete r.m; delete r.crawl; delete r.cmin; } r.sport = to; r.id = uhrFor(r).find(s => s.d === r.d)?.id || ''; }
  async function saveUhr() {
    const L = S.dlg.L.filter(r => r.on); if (!L.length) { $('#err').textContent = 'Wähl mindestens eine Einheit.'; return; } if (new Set(L.filter(r => r.id).map(r => r.id)).size < L.filter(r => r.id).length) { $('#err').textContent = 'Zwei Dateien gehören zur selben Einheit im Plan.'; return; }
    const ok = await write(async () => { let i = 0; for (const { on, dup, id, at, sure, sport, ...v } of L) { const p = planned(id); const key = id || (dup && !planned(dup) ? dup : `x-${Date.now() + i++}`); await db.doc('sessions/' + key).set(clean({ ...v, wie: S.sessions[key]?.wie, sport, title: p?.title || SPORT[sport], status: 'done', src: 'uhr' })); } });
    if (ok) { close(); toast(L.length === 1 ? `${planned(L[0].id)?.title || SPORT[L[0].sport]}: eingetragen für ${wd(L[0].d)}` : `${L.length} Einheiten eingetragen`); }
  }
  const putMove = (id, o) => { const v = clean({ own: S.moves[id]?.own, ...o }); return Object.keys(v).length ? db.doc('moves/' + id).set(v) : db.doc('moves/' + id).delete(); };
  const moveGroup = () => { const s = planned(S.dlg.id); return S.dlg.all ? [s, ...all().filter(x => x.d === s.d && x.id !== s.id && movable(x))] : [s]; };
  const formVals = () => Object.fromEntries(new FormData($('#form')));
  const close = () => { S.dlg = null; $('#dlg').close(); };
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));
  let busy = false;
  async function write(fn, el) {
    const err = el || $('#err') || {}; if (busy) return false;
    if (!db || S.conn !== 'ok') { err.textContent = 'Speichern geht gerade nicht. Deine Eingaben bleiben hier stehen, versuch es gleich noch einmal.'; return false; }
    busy = true; document.querySelectorAll('#form button, #mc button').forEach(b => b.disabled = true);
    try { await fn(); return true; } catch (e) { err.textContent = `Nicht gespeichert (${e?.code || 'Fehler'}). Versuch es noch einmal.`; return false; }
    finally { busy = false; document.querySelectorAll('#form button, #mc button').forEach(b => b.disabled = false); }
  }
  const LIM = { kg: [20, 400], km: [0.1, 400], m: [10, 10000], crawl: [10, 5000], hr: [40, 230], fat: [3, 70], reps: [1, 50] };
  const LAB = { kg: 'Gewicht', km: 'Strecke', m: 'Meter', crawl: 'Kraul am Stück', hr: 'Puls', fat: 'Körperfett', reps: 'Wiederholungen', min: 'Dauer' };

  // ---------- Verschieben ----------
  // Meldung am unteren Rand. back: vorheriger Stand der verschobenen Einheiten für „Rückgängig“
  let toastT = 0;
  function toast(txt, warn, back) {
    clearTimeout(toastT); S.back = back; const e = $('#toast'); e.hidden = !txt; e.innerHTML = `<span>${esc(txt || '')}${warn ? `<small>${esc(warn)}</small>` : ''}</span>${back ? '<button type="button" data-back>Rückgängig</button>' : ''}`;
    if (txt && !S.drag) toastT = setTimeout(() => toast(''), 8000);
  }
  async function moveTo(G, to, el) {
    const ids = G.map(s => s.id), back = ids.map(id => [id, S.moves[id] || {}]), warn = [...new Set(G.flatMap(s => objections(s, to, ids)))].join(', '), err = el || {}, name = G.map(s => s.title.split(',')[0]).join(', ');
    const ok = await write(async () => { for (const s of G) await putMove(s.id, { ...S.moves[s.id], d: to === s.d0 ? undefined : to }); }, err);
    S.drag = null; if (ok) toast(`${name}: jetzt am ${wd(to)}`, warn, back); else if (!el) toast(err.textContent || 'Nicht verschoben. Versuch es noch einmal.');
    return ok;
  }
  // Ziehen am Griff. Ein Tipp auf den Griff öffnet die Auswahl.
  let dragged = false;
  function dragMove() {
    const D = S.drag; if (!D?.on) return; D.u.style.transform = `translate(${D.x - D.x0}px,${D.y - D.y0 + scrollY - D.s0}px)`;
    const a = [...document.querySelectorAll('[data-day]')].find(e => { const r = e.getBoundingClientRect(); return D.y >= r.top && D.y < r.bottom; }); if (a === D.a) return;
    D.a?.classList.remove('drop'); D.a = a; const d = a?.dataset.day; if (d && d !== D.s.d) a.classList.add('drop');
    toast(!d ? 'Auf einen Tag ziehen' : d === D.s.d ? 'Bleibt, wo es ist' : `Auf ${wd(d)}`, d && d !== D.s.d ? objections(D.s, d, [D.s.id]).join(', ') : '');
  }
  function dragScroll() {
    const D = S.drag; if (!D?.on) return; const lo = 110, hi = innerHeight - 110, v = D.y < lo ? D.y - lo : D.y > hi ? D.y - hi : 0;
    if (v) { scrollBy({ top: Math.max(-14, Math.min(14, v / 5)), behavior: 'instant' }); dragMove(); } requestAnimationFrame(dragScroll);
  }
  async function dragEnd(drop) {
    const D = S.drag; if (!D) return; if (!D.on) { S.drag = null; if (S.late) setTimeout(render, 400); return; } // nicht sofort neu zeichnen, sonst geht der Klick verloren
    const d = D.a?.dataset.day; D.on = false; D.a?.classList.remove('drop'); if (drop && d && d !== D.s.d) await moveTo([D.s], d); else { S.drag = null; toast(''); } render();
  }
  document.addEventListener('pointerdown', e => {
    const g = e.target.closest?.('[data-grip]'); if (!g || e.button || S.drag || busy) return; e.preventDefault(); dragged = false; g.setPointerCapture(e.pointerId);
    S.drag = { s: planned(g.dataset.grip), u: g.closest('.unit'), p: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, s0: scrollY };
  });
  document.addEventListener('pointermove', e => {
    const D = S.drag; if (!D || D.p !== e.pointerId || dragged && !D.on) return; D.x = e.clientX; D.y = e.clientY;
    if (!D.on && Math.hypot(D.x - D.x0, D.y - D.y0) > 6) { D.on = dragged = true; D.u.classList.add('drag'); requestAnimationFrame(dragScroll); } dragMove();
  });
  document.addEventListener('pointerup', e => { if (S.drag?.p === e.pointerId) dragEnd(true); });
  document.addEventListener('pointercancel', e => { if (S.drag?.p === e.pointerId) dragEnd(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.drag) dragEnd(false); });

  $('#form').addEventListener('submit', async e => {
    e.preventDefault(); if (S.dlg?.kind === 'add') {
      const f = formVals(), err = $('#err'), x = {}, o = f.title?.trim() ? { ...OPT[S.dlg.pick], title: f.title.trim() } : OPT[S.dlg.pick]; err.textContent = ''; if (!f.d) { err.textContent = 'Bitte einen Tag wählen.'; return; }
      for (const k of ['km', 'm']) if (f[k]?.trim()) { const v = num(f[k]); if (v === null || v < LIM[k][0] || v > LIM[k][1]) { err.textContent = `${LAB[k]}: Der Wert passt nicht.`; return; } x[k] = v; }
      if (f.min?.trim()) { x.min = minsFor(o.sport, x, f.min); if (!(x.min > 0 && x.min < 1500)) { err.textContent = 'Dauer: bitte als Minuten oder h:mm:ss.'; return; } }
      const act = e.submitter?.value || (f.d > today() ? 'plan' : 'done');
      if (act === 'plan') { if (await plan(o, f.d, x, err)) close(); return; }
      if (f.d > today()) { err.textContent = 'Das Datum liegt in der Zukunft.'; return; }
      const id = `x-${Date.now()}`; if (await write(() => db.doc('sessions/' + id).set({ d: f.d, sport: o.sport, title: o.title, status: 'done', ...x }))) { close(); toast(`${o.title}: eingetragen für ${wd(f.d)}`); } return;
    }
    if (S.dlg?.kind === 'day') {
      const f = formVals(), err = $('#err'), o = {}; err.textContent = ''; if (!f.d || f.d > today()) { err.textContent = 'Bitte einen Tag bis heute wählen.'; return; }
      for (const k of ['kg', 'fat']) if (f[k]?.trim()) { const v = num(f[k]); if (v === null || v < LIM[k][0] || v > LIM[k][1]) { err.textContent = `${LAB[k]}: Der Wert passt nicht.`; $('#f-' + k).focus(); return; } o[k] = v; }
      if (o.kg || o.fat) { if (!f.wann) { err.textContent = 'Wann hast du gewogen?'; return; } o.wann = f.wann; }
      const { kg, fat, wann, ...rest } = S.days[f.d] || {}, rec = { ...rest, ...o }, had = !!S.days[f.d]; if (!Object.keys(rec).length && !had) { err.textContent = 'Trag mindestens einen Wert ein.'; return; }
      if (await write(() => Object.keys(rec).length ? db.doc('days/' + f.d).set(rec) : db.doc('days/' + f.d).delete())) { close(); toast(`Gespeichert für ${wd(f.d)}`); } return;
    }
    if (S.dlg?.kind !== 'log') return; const f = formVals(), D = S.dlg, act = e.submitter?.value || 'done', err = $('#err'), o = {}; err.textContent = '';
    if (!f.d) { err.textContent = 'Bitte ein Datum wählen.'; return; } if (f.d > today()) { err.textContent = 'Das Datum liegt in der Zukunft.'; return; }
    for (const k in LIM) if (f[k]?.trim()) { const v = num(f[k]); if (v === null || v < LIM[k][0] || v > LIM[k][1]) { err.textContent = `${LAB[k]}: Der Wert passt nicht.`; $('#f-' + k).focus(); return; } o[k] = v; }
    if (f.min?.trim()) { o.min = minsFor(planned(S.dlg.id)?.sport || f.sport || S.sessions[S.dlg.id]?.sport, o, f.min); if (!(o.min > 0 && o.min < 1500)) { err.textContent = 'Dauer: bitte als Minuten oder h:mm:ss.'; return; } }
    if (f.cmin?.trim()) { o.cmin = mins(f.cmin); if (!o.crawl || !(o.cmin > 0 && o.cmin < 300) || (o.min && o.cmin > o.min)) { err.textContent = 'Zeit für Kraul am Stück: bitte mit Strecke, als mm:ss und nicht länger als die ganze Einheit.'; return; } }
    if (o.crawl && o.m && o.crawl > o.m) { err.textContent = 'Kraul am Stück kann nicht länger sein als die ganze Einheit.'; return; }
    const p = planned(D.id), old = S.sessions[D.id] || {}, sport = p?.sport || f.sport || old.sport;
    const keep = clean({ src: old.src, hrmax: old.hrmax, watt: old.watt, up: old.up, half: old.half, gid: old.gid, carb: old.carb, gut: old.gut, feel: old.feel, hr: f.hr === undefined ? old.hr : null });
    const rec = act === 'skip' ? { d: p.d, sport, title: p.title, status: 'skip', ...clean({ note: f.note.trim() }) } : clean({ ...keep, d: f.d, sport, title: p?.title || f.title?.trim() || SPORT[sport], status: 'done', ...o, lift: o.kg ? f.lift : '', wie: rateable({ sport }) ? f.wie || old.wie : '', note: f.note.trim() });
    if (await write(() => db.doc('sessions/' + (D.id || `x-${Date.now()}`)).set(rec))) close();
  });
  $('#form').addEventListener('change', e => { const id = S.dlg?.id;
    if (S.dlg?.kind === 'uhr') { const { u, uk } = e.target.dataset, r = S.dlg.L?.[u]; if (e.target.id === 'u-f') takeUhr([...e.target.files], S.dlg.want); else if (uk === 'on') r.on = e.target.checked; else if (uk === 'id') r.id = e.target.value; else if (uk === 'sport') { uhrSport(r, e.target.value); drawUhr(); } return; }
    if (S.dlg?.kind === 'day') { if (e.target.name === 'd' && e.target.value) openDay(e.target.value); return; }
    if (S.dlg?.kind === 'add') { if (e.target.name === 'pick') { const v = formVals(), o = OPT[+v.pick], was = OPT[S.dlg.pick]; openAdd({ pick: +v.pick, title: v.title, d: optDay(o, v.d || today()), min: v.min, m: v.m, km: o.km ? de(o.km) : was.km && v.km === de(was.km) ? '' : v.km }); $('#form [name=pick]:checked').focus(); } else if (e.target.name === 'd' && e.target.value) openAdd({ ...formVals(), pick: S.dlg.pick }); return; } if (e.target.id === 'f-all') return openMove(id, e.target.checked); if (e.target.name === 'sport') openLog(id, { ...formVals() }); });
  $('#dlg').addEventListener('close', () => { S.dlg = null; });
  document.addEventListener('input', e => { if (e.target.id === 's-kg') { S.W = +e.target.value; $('#s-out').innerHTML = STAT.scene(STAT.model(facts()), S.W); } const f = e.target.closest?.('#mc'); if (f) S.mc = Object.fromEntries(new FormData(f)); });
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'mc') return; e.preventDefault(); const t = today(), f = Object.fromEntries(new FormData(e.target)), o = {}, err = $('#merr'); err.textContent = '';
    for (const k of ['kg', 'fat']) if (f[k]?.trim()) { const v = num(f[k]); if (v === null || v < LIM[k][0] || v > LIM[k][1]) { err.textContent = `${LAB[k]}: Der Wert passt nicht.`; $('#c-' + k).focus(); return; } o[k] = v; }
    if (!Object.keys(o).length) { err.textContent = 'Trag mindestens einen Wert ein.'; return; }
    if (!f.wann) { err.textContent = 'Wann hast du gewogen?'; return; } o.wann = f.wann;
    const { kg, fat, wann, ...rest } = S.days[t] || {}, rec = { ...rest, ...o };
    if (await write(() => db.doc('days/' + t).set(rec), err)) { S.days[t] = rec; S.mc = null; render(); }
  });
  // Bleibt die Seite über Nacht offen, zeigt sie am Morgen den neuen Tag
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.shown !== today()) { S.week = 0; S.mc = null; render(); } });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-log],[data-move],[data-grip],[data-back],[data-to],[data-skip],[data-accept],[data-reset],[data-mc],[data-add],[data-offer],[data-drill],[data-race],[data-day-edit],[data-w],[data-go],[data-zoom],[data-more],[data-check],[data-close],[data-del],[data-bad],[data-why],[data-fixgo],[data-undo],[data-uhr],[data-ufile],[data-ugo],[data-sd],[data-rate]'); if (!b) return; const d = b.dataset;
    if ('uhr' in d) openUhr(S.dlg?.kind === 'log' ? S.dlg.id : ''); else if ('ufile' in d) $('#u-f').click(); else if ('ugo' in d) saveUhr(); else if ('sd' in d) { S.dist = +d.sd; render(); }
    else if ('rate' in d) { const s = S.sessions[d.rate]; if (s && await write(() => db.doc('sessions/' + d.rate).set({ ...s, wie: d.v }), $('#cerr') || $('#werr'))) toast(`${s.title}: ${WIE[d.v]}`); }
    else if ('move' in d) openMove(d.move);
    else if ('grip' in d) { if (!dragged) openMove(d.grip); dragged = false; }
    else if ('back' in d) { const B = S.back; if (B && await write(async () => { for (const [id, o] of B) await (o ? putMove(id, o) : db.doc('moves/' + id).delete()); })) toast('Rückgängig gemacht'); }
    else if ('drill' in d) openInfo(d.drill[0].toUpperCase() + d.drill.slice(1), `<p style="margin:0">${esc(P.drills[d.drill])}</p>`);
    else if ('race' in d) openRace(P.races[+d.race]);
    else if ('dayEdit' in d) { let x = today(); while (S.days[x]?.kg && diff(x, today()) < 7) x = plus(x, -1); openDay(x); }
    else if ('add' in d) openAdd({ d: d.add });
    else if ('offer' in d) { const o = OPT[+d.offer]; await plan(o, d.d, { km: o.km }); }
    else if ('to' in d) { if (await moveTo(moveGroup(), d.to, $('#err'))) close(); }
    else if ('bad' in d) openWeek(+d.bad);
    else if ('why' in d) openWeek(S.dlg.w, d.why);
    else if ('fixgo' in d) { const F = [...document.querySelectorAll('#form [data-fix]:checked')].map(i => ({ s: planned(i.dataset.fix), act: i.dataset.act })); if (await write(async () => { for (const { s, act } of F) await (act === 'skip' ? db.doc('sessions/' + s.id).set({ d: s.d, sport: s.sport, title: s.title, status: 'skip', by: 'woche' }) : putMove(s.id, { ...S.moves[s.id], a: [act], by: 'woche' })); })) close(); }
    else if ('undo' in d) { const U = weekUndo(P.weeks[S.dlg.w - 1]); if (await write(async () => { for (const s of U) { if (S.sessions[s.id]?.by === 'woche') await db.doc('sessions/' + s.id).delete(); if (S.moves[s.id]?.by === 'woche') await putMove(s.id, { d: S.moves[s.id].d }); } })) close(); }
    else if ('accept' in d) await write(async () => { for (const r of coachToday().ch) await putMove(r.s.id, { ...S.moves[r.s.id], a: r.a, km: r.km }); }, $('#cerr'));
    else if ('reset' in d) await write(() => putMove(d.reset, { d: S.moves[d.reset]?.d }), $('#cerr'));
    else if ('skip' in d) { const G = moveGroup(); if (await write(async () => { for (const s of G) await (s.own ? db.doc('moves/' + s.id).delete() : db.doc('sessions/' + s.id).set({ d: s.d, sport: s.sport, title: s.title, status: 'skip' })); })) close(); }
    else if ('log' in d) openLog(d.log); else if ('mc' in d) { S.mc = S.mc ? null : {}; render(); }
    else if ('w' in d) { S.week = !+d.w || (+d.w < 0 && S.week === curWeek() + 1) ? 0 : !S.week && today() <= P.end ? Math.min(P.weeks.length, curWeek() + (+d.w > 0)) : Math.min(P.weeks.length, Math.max(1, (S.week || curWeek()) + +d.w)); render(); }
    else if ('go' in d) { e.preventDefault(); S.week = +d.go; if (location.hash === '#woche') go('woche'); else location.hash = 'woche'; scrollTo(0, 0); }
    else if ('zoom' in d) { S.zoom = !S.zoom; render(); } else if ('more' in d) { S.more += 30; render(); }
    else if ('close' in d) close();
    else if ('del' in d) { if (b.textContent === 'Löschen') { b.textContent = 'Wirklich löschen?'; b.style.color = 'var(--bad)'; } else { const id = S.dlg.id; if (await write(() => db.doc('sessions/' + id).delete())) close(); } }
    else if ('check' in d) { const ref = db && db.doc('checks/' + d.check); await write(() => S.checks[d.check] ? ref.delete() : ref.set({ d: today() })); }
  });
  document.addEventListener('change', e => { if (e.target.id === 'filter') { S.filter = e.target.value; render(); } });
  document.addEventListener('toggle', e => { const id = e.target.dataset?.o; if (id) e.target.open ? S.open.add(id) : S.open.delete(id); }, true);
  addEventListener('hashchange', () => { go(location.hash.slice(1)); const y = $('.hero').offsetHeight; if (scrollY > y) scrollTo({ top: y, behavior: 'instant' }); });

  // Wischen wechselt den Tab. Nicht am Bildschirmrand (dort liegt die Zurück-Geste), nicht am Griff, in Feldern, Fenstern oder breiten Tabellen.
  let sw = null;
  document.addEventListener('touchstart', e => {
    const t = e.touches[0], el = e.target, box = el.closest?.('.scroll');
    sw = e.touches.length > 1 || S.drag || t.clientX < 24 || t.clientX > innerWidth - 24 || el.closest?.('dialog,[data-grip],input,select,textarea,#toast') || (box && box.scrollWidth > box.clientWidth + 1) ? null : { x: t.clientX, y: t.clientY, at: e.timeStamp };
  }, { passive: true });
  document.addEventListener('touchcancel', () => { sw = null; }, { passive: true });
  document.addEventListener('touchend', e => {
    const a = sw, t = e.changedTouches[0]; sw = null; if (!a || S.drag || e.touches.length) return;
    const dx = t.clientX - a.x, dy = t.clientY - a.y, to = TABS[TABS.indexOf(S.tab) + (dx < 0 ? 1 : -1)];
    if (!to || Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy) || e.timeStamp - a.at > 700) return;
    location.hash = to; const v = $('#view'); if (!matchMedia('(prefers-reduced-motion:reduce)').matches) v.animate([{ transform: `translateX(${dx < 0 ? 40 : -40}px)`, opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
  }, { passive: true });

  // Dateien, die eine andere App geteilt hat (siehe sw.js)
  window.APP = { files: F => { openUhr(''); takeUhr(F, ''); } };

  // ---------- Start ----------
  function start() {
    S.week = 0; S.tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'woche'; $('#title').textContent = document.title = P.title; render();
    db = window.DB; const fresh = new Set(); let q = 0; const later = () => { if (!q) q = setTimeout(() => { q = 0; render(); }); };
    for (const c of ['sessions', 'days', 'checks', 'moves']) db.collection(c).onSnapshot(s => { S[c] = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); if (c === 'moves' || c === 'sessions') applyMoves(); fresh.add(c); if (fresh.size === 4) S.conn = 'ok'; later(); }, () => { S.conn = 'slow'; later(); });
  }
  start();
}
