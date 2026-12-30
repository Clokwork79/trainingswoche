// Ziele, Prompt und Import. Aus den Zielen entsteht ein Prompt für eine beliebige KI, aus ihrer Antwort ein Plan für app.js.
//   Ziele (documents/profile) { v, name, jahr (Geburtsjahr), g: m|w|'', ziel, sport: [swim…], tage: [0 = So … 6], stunden, stand: { woche, lauf, rad, kraul, text }, material, wuensche, achtung,
//     rennen: [{ d, name, art, km, teile (eigene Strecken, siehe ART), zeit, haupt, ok, x }], frei: [{ d, e, n }], koerper: { cm, kg, hrmax, hrsw (Schwellenpuls), hrruhe, ftp, vo2 }, laeufe: [{ d, km, zeit, voll }] (Rennen und Tests für die Statistik),
//     gewicht: { an, fett, start, seit, ziel, bis }, auftrag: { start, wochen, offen } }
//   Plan (documents/plan) mit ki: true stammt aus diesem Import. Rennen, freie Tage und Gewichtsziel kommen dann erst beim Start aus den Zielen dazu (merge).
//     leer: true heißt ohne Trainingsplan, nur zum Eintragen. Die leeren Wochen entstehen bei jedem Start neu, zwölf in die Zukunft.
//   Antwort der KI: Format „trainingsplan-1“, beschrieben in FORMAT unten. Gelesen wird großzügig, damit kleine Fehler der KI nicht stören.
{
  const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const iso = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const plus = (s, n) => { const t = pd(s); t.setDate(t.getDate() + n); return iso(t); }, diff = (a, b) => Math.round((pd(b) - pd(a)) / 864e5), today = () => iso(new Date());
  const monday = d => plus(d, -((pd(d).getDay() + 6) % 7)), isDate = s => /^\d{4}-\d\d-\d\d$/.test(s || '') && iso(pd(s)) === s;
  const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'], dm = s => { const t = pd(s); return `${t.getDate()}.${t.getMonth() + 1}.`; }, wd = d => `${WD[pd(d).getDay()]} ${dm(d)}`, full = d => `${wd(d)}${pd(d).getFullYear()}`;
  const n1 = x => Number(x).toLocaleString('de-DE', { maximumFractionDigits: 1 }), n2 = x => Number(x).toLocaleString('de-DE', { maximumFractionDigits: 2 });
  const hm = m => `${Math.floor(Math.round(m) / 60)}:${String(Math.round(m) % 60).padStart(2, '0')}`, pl = (n, a, b) => `${n} ${n === 1 ? a : b}`, copy = o => JSON.parse(JSON.stringify(o));
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false));
  const T = () => window.STORE, age = Z => Z?.jahr > 1900 ? new Date().getFullYear() - Z.jahr : null, minor = Z => age(Z) !== null && age(Z) < 18;
  const pace = m => { const s = Math.round(m * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  const SP = { swim: ['Schwimmen', 'schwimmen'], bike: ['Rad', 'rad'], run: ['Laufen', 'laufen'], gym: ['Kraft', 'kraft'], yoga: ['Yoga, Dehnen', 'yoga'] };
  // Rennarten: Name, Strecken in km [Schwimmen, Rad, Lauf] oder die Sportart, wenn die Strecke eingetragen wird. tri und dua haben drei eigene Strecken (r.teile)
  const ART = {
    sprint: ['Triathlon, Sprint', [.75, 20, 5]], olymp: ['Triathlon, olympisch', [1.5, 40, 10]], mittel: ['Triathlon, Mitteldistanz (70.3)', [1.9, 90, 21.1]], lang: ['Triathlon, Langdistanz', [3.8, 180, 42.2]], tri: ['Triathlon, andere Strecken', 'tri'], dua: ['Duathlon', 'dua'],
    k5: ['Lauf, 5 km', [0, 0, 5]], k10: ['Lauf, 10 km', [0, 0, 10]], hm: ['Halbmarathon', [0, 0, 21.1]], m: ['Marathon', [0, 0, 42.2]], lauf: ['Lauf, andere Strecke', 'run'], rad: ['Radrennen', 'bike'], schwimm: ['Schwimmen', 'swim'], sonst: ['Etwas anderes', null]
  };
  const TEILE = { tri: ['Schwimmen', 'Rad', 'Lauf'], dua: ['Lauf', 'Rad', 'Lauf'] };
  const dist = r => { const a = ART[r.art]?.[1], t = (r.teile || []).map(Number); if (TEILE[a]) return !t.some(Boolean) ? null : a === 'tri' ? t : [0, t[1], t[0] + t[2]]; return Array.isArray(a) ? a : a && r.km ? ['swim', 'bike', 'run'].map(s => s === a ? r.km : 0) : null; };
  const distText = r => { const d = dist(r); if (d && r.art === 'dua') return TEILE.dua.map((s, i) => r.teile[i] && `${n2(r.teile[i])} km ${s}`).filter(Boolean).join(', '); return !d ? '' : ['Schwimmen', 'Rad', 'Lauf'].map((s, i) => d[i] && `${n2(d[i])} km ${s}`).filter(Boolean).join(', '); };
  // Zeit in Minuten: 5:59 sind Stunden, 24:30 sind Minuten. Mit lo und hi (Minuten, die für die Strecke überhaupt denkbar sind) gilt die Lesart, die passt: 10:30 auf der Langdistanz sind Stunden
  const zeit = (s, lo, hi) => { const p = String(s || '').replace(/[^\d:]/g, '').split(':').map(Number); if (p.length < 2 || p.some(isNaN) || !p.some(Boolean)) return null; if (p.length === 3) return p[0] * 60 + p[1] + p[2] / 60; const A = [p[0] * 60 + p[1], p[0] + p[1] / 60]; if (p[0] >= 10) A.reverse(); return lo && !(A[0] >= lo && A[0] <= hi) && A[1] >= lo && A[1] <= hi ? A[1] : A[0]; };
  const laufzeit = x => zeit(x.zeit, x.km * 2.4, x.km * 15), zielzeit = r => { const d = dist(r); return d ? zeit(r.zeit, d[0] * 11 + d[1] * 1.05 + d[2] * 2.4, d[0] * 60 + d[1] * 7 + d[2] * 15 + 20) : zeit(r.zeit); };
  const kurz = s => { const w = s.replace(/(?<!\p{L})(ironman|70\.3|halbmarathon|marathon|triathlon|duathlon|lauf|20\d\d|\d+([.,]\d+)? ?km|sprint|olympisch\p{L}*|mitteldistanz|langdistanz)(?!\p{L})/giu, ' ').split(/[^\p{L}\d’'-]+/u).map(x => x.replace(/^-+|-+$/g, '')).filter(x => x.length > 1), a = w[0] || s; return (a.length > 14 ? a.replace(/(halbmarathon|marathon|triathlon|lauf)$/i, '') || a : a).slice(0, 14); };
  const hauptRennen = Z => { const R = (Z?.rennen || []).filter(r => r.d && r.name).sort((a, b) => a.d < b.d ? -1 : 1), t = today(); return R.find(r => r.haupt && r.d >= t) || R.filter(r => r.d >= t).at(-1) || R.find(r => r.haupt) || R.at(-1); };

  // ---------- Plan und Ziele zusammenführen ----------
  function merge(body, Z) {
    const P = copy(body), ki = !!P.ki; if (P.leer) { const a = P.start, N = diff(a, monday(today())) / 7 + 13; P.weeks = [...Array(Math.max(1, N))].map((_, i) => ({ w: i + 1, mo: plus(a, i * 7), end: plus(a, i * 7 + 6), name: '', note: '', sessions: [] })); P.end = P.weeks.at(-1).end; } if (!Z) return P;
    const have = new Set((P.races || []).map(r => r.d)), haupt = hauptRennen(Z), R = (Z.rennen || []).filter(r => r.d && r.name && !have.has(r.d));
    P.races = [...(P.races || []), ...R.map((r, i) => ({ d: r.d, short: kurz(r.name), name: r.name, row: i % 3, auto: true, main: ki && r === haupt, reg: r.ok ? true : 'offen', info: [['Art', ART[r.art]?.[0]], ['Strecke', distText(r)], ['Dein Ziel', r.zeit && `${r.zeit}${/^\d+:\d+$/.test(r.zeit) && zielzeit(r) >= 60 ? ' h' : ''}`], ['Notiz', r.x]].filter(x => x[1]) }))].sort((a, b) => a.d < b.d ? -1 : 1);
    for (const r of R) { const k = P.weeks.find(k => r.d >= k.mo && r.d <= k.end); if (!k) continue; const d = dist(r); k.sessions = [...k.sessions.filter(s => s.sport !== 'race' || s.d !== r.d), clean({ id: `r-${r.d}`, d: r.d, w: k.w, sport: 'race', key: 'race', title: r.name, core: true, km: d && !d[0] && !d[1] ? d[2] : null, meta: distText(r), steps: [], note: r.x })]; for (const s of k.sessions) { s.steps ||= []; s.note ||= ''; s.meta ||= ''; } }
    const seen = new Set((P.events || []).map(e => e.d)); P.events = [...(P.events || []), ...(Z.frei || []).filter(e => e.d && e.n && !seen.has(e.d)).map(e => clean({ d: e.d, e: e.e && e.e > e.d ? e.e : null, n: e.n, short: e.n.slice(0, 14), trip: true }))].sort((a, b) => a.d < b.d ? -1 : 1);
    if (!ki) return P;
    const N = Z.name?.trim(), G = Z.gewicht || {}; P.title = N ? `${N}${/[sßxz]$/i.test(N) ? '’' : 's'} Trainingswoche` : 'Trainingswoche';
    P.goal = haupt ? kurz(haupt.name) : ''; P.lineEnd = [P.end, ...P.races.map(r => r.d)].sort().at(-1); P.fat = !!G.fett; P.weight = !!G.an; P.wEnd = P.end;
    if (G.an && G.ziel && G.start && isDate(G.bis) && isDate(G.seit) && G.bis > G.seit && !minor(Z)) {
      P.corridor = { hi: [[G.seit, G.start + .5], [G.bis, G.ziel + 1]], lo: [[G.seit, G.start - .5], [G.bis, G.ziel - 1]] }; P.wEnd = G.bis;
      P.prose = { ...P.prose, weight: `Von ${n1(G.start)} kg am ${dm(G.seit)} auf ${n1(G.ziel)} kg bis ${full(G.bis)}. Alles im grünen Bereich ist gut.` };
    }
    const d = haupt && dist(haupt); if (d) P.course = { auto: true, name: haupt.name, d: haupt.d, dist: d, t1: haupt.art === 'dua' ? 2 : d[0] && d[1] ? (d[1] > 60 ? 6 : 3) : 0, t2: d[1] && d[2] ? (d[1] > 60 ? 4 : 2) : 0, goal: haupt.zeit && zielzeit(haupt), zeit: haupt.zeit };
    return P;
  }

  // ---------- Prompt ----------
  const FORMAT = (S, start) => `Gib genau einen Codeblock mit gültigem JSON aus, davor und danach keinen Text. Aufbau:

{
  "format": "trainingsplan-1",
  "hinweise": ["Kurzer Satz zu einer Annahme oder etwas, das ich wissen sollte"],
  "zwischenziele": [{ "datum": "${plus(start, 27)}", "text": "${S.includes('run') ? '5 km am Stück laufen, ohne Pause' : S.includes('swim') ? '400 m am Stück kraulen' : '60 km am Stück fahren'}" }],
  "uebungen": { ${S.includes('swim') ? '"Abschlagschwimmen": "Ein Arm wartet vorn gestreckt, bis die andere Hand ihn berührt."' : S.includes('bike') && !S.includes('run') ? '"Hohe Trittfrequenz": "Leichter Gang, 95 bis 100 Umdrehungen pro Minute, die Hüfte bleibt ruhig."' : '"Steigerungslauf": "Über 80 Meter immer schneller werden, dann locker austrudeln."'} },
  "wochen": [
    {
      "montag": "${start}",
      "name": "Einstieg",
      "hinweis": "Ein Satz, worum es in dieser Woche geht.",
      "einheiten": [
        ${S.map(s => ({ run: '{ "tag": "Di", "sport": "laufen", "titel": "Lockerer Lauf", "kern": true, "km": 5, "min": 35, "vorgabe": "5 km, ganz locker", "hinweis": "Du kannst dich dabei unterhalten." },\n        { "tag": "So", "sport": "laufen", "titel": "Langer Lauf", "kern": true, "lang": true, "km": 9, "min": 65, "vorgabe": "9 km, ruhig und gleichmäßig" }', swim: '{ "tag": "Do", "sport": "schwimmen", "titel": "Schwimmen Technik", "kern": true, "m": 1200, "kraul": 100, "min": 45, "vorgabe": "1.200 m", "ablauf": ["200 m einschwimmen", "6 × 50 m Abschlagschwimmen, 30 s Pause", "100 m Kraul am Stück", "600 m locker im Wechsel"] }', bike: '{ "tag": "Sa", "sport": "rad", "titel": "Langes Rad", "kern": true, "lang": true, "km": 30, "min": 80, "vorgabe": "30 km, locker und flüssig", "ablauf": ["10 min einrollen", "60 min gleichmäßig", "10 min ausrollen"] }', gym: '{ "tag": "Mo", "sport": "kraft", "titel": "Kraft, ganzer Körper", "kern": false, "min": 30, "vorgabe": "30 min", "ablauf": ["Kniebeuge 3 × 10", "Liegestütz 3 × 8", "Seitstütz 2 × 30 s je Seite"] }', yoga: '{ "tag": "Mi", "sport": "yoga", "titel": "Dehnen", "kern": false, "min": 20, "vorgabe": "20 min" }' })[s]).filter(Boolean).join(',\n        ')}
      ]
    }
  ]
}

Die Felder:
- "montag": Montag der Woche als JJJJ-MM-TT. "tag": Mo, Di, Mi, Do, Fr, Sa oder So.
- "sport": nur ${S.map(s => `"${SP[s][1]}"`).join(', ')}.
- "kern": true für die wichtigen Einheiten der Woche, false für alles, was ohne Schaden ausfallen kann.
- "lang": true nur für den langen Lauf und die lange Radfahrt der Woche.
- "km" bei Lauf und Rad, "m" beim Schwimmen (Meter gesamt), "min" bei jeder Einheit (geschätzte Dauer). Nur Zahlen, keine Einheiten dahinter.${S.includes('swim') ? '\n- "kraul": Meter, die ich in dieser Einheit am Stück kraulen soll, sonst weglassen.' : ''}
- "vorgabe": eine Zeile mit Umfang und Tempo. "ablauf": die Schritte, höchstens acht. "hinweis": höchstens zwei Sätze.
- "uebungen": Erklärungen zu Übungen, deren Namen in "ablauf" vorkommen. "zwischenziele": höchstens sechs.
- Leere Felder lässt du weg. Schreib jede Woche aus, kürze nichts mit „usw.“ oder „…“ ab.
- Wird die Antwort zu lang, hör nach einer vollständigen Woche auf und schließ das JSON sauber ab.`;

  // Was zuletzt trainiert wurde, aus den eigenen Einträgen
  function lately(P) {
    const t = today(), L = Object.entries(T()?.data('sessions') || {}).map(([id, s]) => ({ id, ...s })).filter(s => s.d && s.d <= t && s.d >= plus(monday(t), -28)).sort((a, b) => a.d < b.d ? -1 : 1); if (!L.length) return '';
    const W = [...new Set(L.map(s => monday(s.d)))], name = s => ({ swim: 'Schwimmen', bike: 'Rad', run: 'Laufen', gym: 'Kraft', yoga: 'Yoga', race: 'Rennen', other: 'Sonstiges' })[s] || s;
    return W.map(mo => {
      const A = L.filter(s => monday(s.d) === mo), D = A.filter(s => s.status === 'done'), k = P?.weeks.find(k => k.mo === mo), pn = k ? k.sessions.filter(s => s.core && s.d <= t).length : 0, h = D.reduce((x, s) => x + (s.min || 0), 0) / 60;
      return `Woche ab ${dm(mo)}: ${pl(D.length, 'Einheit', 'Einheiten')}, ${n1(h)} Stunden${pn ? `, geplant waren ${pn} wichtige` : ''}${D.map(s => `\n- ${wd(s.d)} ${name(s.sport)}${s.title && s.title !== name(s.sport) ? ` (${s.title})` : ''}: ${[s.km && `${n2(s.km)} km`, s.m && `${s.m} m`, s.min && `${Math.round(s.min)} min`, s.km && s.min && s.sport === 'run' && `${pace(s.min / s.km)} min/km`, s.crawl && `${s.crawl} m Kraul am Stück`, s.hr && `Puls im Schnitt ${s.hr}`, s.half && `erste Hälfte ${s.half[0]}, zweite ${s.half[1]}`, s.wie && `fühlte sich ${{ leicht: 'zu leicht', passt: 'genau richtig', hart: 'zu hart' }[s.wie]} an`].filter(Boolean).join(', ') || 'ohne Werte'}${s.note ? `. Notiz: ${String(s.note).slice(0, 160)}` : ''}`).join('')}${A.some(s => s.status === 'skip') ? `\n- Ausgefallen: ${A.filter(s => s.status === 'skip').map(s => `${WD[pd(s.d).getDay()]} ${s.title || name(s.sport)}`).join(', ')}` : ''}`;
    }).join('\n');
  }
  const std = x => `${n1(x)} ${+x === 1 ? 'Stunde' : 'Stunden'}`;
  function prompt(Z, start, weeks, P) {
    const S = Object.keys(SP).filter(s => Z.sport.includes(s)), st = Z.stand || {}, K = Z.koerper || {}, days = [1, 2, 3, 4, 5, 6, 0].filter(d => Z.tage.includes(d)), end = plus(start, weeks * 7 - 1), L = [];
    const R = [...(P && !P.ki ? P.races.filter(r => !(Z.rennen || []).some(x => x.d === r.d)).map(r => ({ d: r.d, name: r.name, plan: true, haupt: r.short === P.goal })) : []), ...(Z.rennen || [])].filter(r => r.d && r.name && r.d >= start).sort((a, b) => a.d < b.d ? -1 : 1), H = R.find(r => r.plan && r.haupt) || hauptRennen(Z);
    const add = (k, v) => { if (v || v === 0) L.push(`- ${k}: ${String(v).trim()}`); }, log = lately(P), rec = log ? Object.values(T().data('sessions')).filter(s => s.status === 'done' && s.d <= today() && s.d >= plus(monday(today()), -28)) : [], prev = P ? P.weeks.filter(k => k.mo < start && diff(k.mo, start) <= 14) : [];
    add('Alter', age(Z)); add('Geschlecht', { m: 'männlich', w: 'weiblich' }[Z.g]); add('Mein Ziel', Z.ziel); add('Sportarten im Plan', S.map(s => SP[s][0]).join(', ')); add('Trainingstage', `${days.map(d => WD[d]).join(', ')}${days.length < 7 ? '. An den anderen Tagen ist frei.' : ''}`); add('Zeit', `höchstens ${std(Z.stunden)} pro Woche`);
    // Angaben aus dem Formular nur, solange noch kein echtes Training dafür eingetragen ist
    if (rec.length < 8) add('Zuletzt im Schnitt', (st.woche || st.woche === 0) && `${std(st.woche)} Sport pro Woche`); if (S.includes('run') && !rec.some(s => s.sport === 'run' && s.km)) add('Längster Lauf der letzten Wochen', st.lauf && `${n1(st.lauf)} km`); if (S.includes('bike') && !rec.some(s => s.sport === 'bike' && s.km)) add('Längste Radfahrt der letzten Wochen', st.rad && `${n1(st.rad)} km`); if (S.includes('swim') && !rec.some(s => s.crawl)) add('Kraul am Stück', (st.kraul || st.kraul === 0) && `${st.kraul} m`);
    add('Rennen und Tests', (Z.laeufe || []).filter(x => x.km && x.zeit).sort((a, b) => a.d < b.d ? 1 : -1).slice(0, 6).map(x => `${n1(x.km)} km in ${x.zeit}${x.d ? ` (${full(x.d)})` : ''}${x.voll === false ? ', nicht am Limit' : ''}`).join('; ')); add('Puls', [K.hrmax && `Maximum ${K.hrmax}`, K.hrsw && `Schwelle ${K.hrsw}`, K.hrruhe && `Ruhe ${K.hrruhe}`].filter(Boolean).join(', ')); if (S.includes('bike')) add('Leistung am Rad', K.ftp && `${K.ftp} Watt über eine Stunde (FTP)`);
    add('Weitere Werte', st.text); add('Material', Z.material); add('Wünsche und feste Termine', Z.wuensche); add('Bitte beachten', Z.achtung);
    const free = (Z.frei || []).filter(e => e.d && (e.e || e.d) >= start && e.d <= end), h = H && H.d >= start ? Math.floor(diff(start, H.d) / 7) + 1 : 0;
    return `Du bist ein erfahrener Trainer für Ausdauersport. Schreib mir einen Trainingsplan und gib ihn als JSON aus, damit meine Trainings-App ihn einlesen kann. Heute ist ${full(today())}.

## Über mich
${L.join('\n')}

## Rennen
${R.length ? R.map(r => `- ${full(r.d)}: ${r.name}${r.plan ? '' : ` (${[ART[r.art]?.[0], distText(r)].filter(Boolean).join(': ')})`}${r.zeit ? `, Zielzeit ${r.zeit}` : ''}${H && r.d === H.d ? ', mein Hauptziel' : ''}${r.x ? `. ${r.x}` : ''}`).join('\n') : 'Kein Rennen geplant.'}
${free.length ? `\n## Unterwegs oder verhindert\n${free.map(e => `- ${dm(e.d)}${e.e && e.e > e.d ? ` bis ${dm(e.e)}` : ''}: ${e.n}`).join('\n')}\n` : ''}${log ? `\n## Zuletzt wirklich trainiert\n${log}\n` : ''}${prev.length ? `\n## So lief der Plan bisher weiter\n${prev.map(k => `Woche ab ${dm(k.mo)} (${k.name}): ${k.sessions.map(s => `${WD[pd(s.d).getDay()]} ${s.title}${s.meta ? `, ${s.meta}` : ''}`).join('; ')}`).join('\n')}\n` : ''}
## Was ich brauche
Einen Plan für genau ${pl(weeks, 'Woche', 'Wochen')}, von ${full(start)} bis ${full(end)}. Die Montage sind: ${[...Array(weeks)].map((_, i) => plus(start, i * 7)).join(', ')}.
${h ? (h <= weeks ? `Das Hauptziel liegt in Woche ${h} dieses Plans.` : `Das Hauptziel liegt ${h - weeks} ${h - weeks === 1 ? 'Woche' : 'Wochen'} nach dem Ende dieses Plans. Bau einen Abschnitt, der auf dem Weg dorthin sinnvoll ist. Den nächsten hole ich mir danach mit meinen echten Trainingsdaten.`) : 'Bau einen Plan, der mich gesund und stetig besser macht.'}

Regeln:
1. Nur die genannten Sportarten und Trainingstage. Mindestens ein Tag pro Woche bleibt frei.
2. Fang dort an, wo ich wirklich stehe. Steigere den Umfang höchstens um etwa 10 % pro Woche.${S.includes('run') ? ' Der lange Lauf wird höchstens 10 % länger als der längste der vier Wochen davor.' : ''} Jede dritte oder vierte Woche ist leichter.${/zu hart an/.test(log) ? ' Was sich zuletzt zu hart anfühlte, planst du leichter.' : ''}
3. Das meiste ist locker. Höchstens zwei anstrengende Einheiten pro Woche, nie an zwei Tagen hintereinander.
4. Vor dem Hauptziel nimmst du den Umfang zurück. Andere Rennen laufen als Training mit, davor nur ein, zwei ruhige Tage. Am Renntag planst du nichts, das Rennen trägt die App selbst ein.
5. ${S.includes('bike') && S.includes('run') ? 'Radfahren mit direktem Lauf danach sind zwei Einheiten am selben Tag.' : 'Jede Einheit bekommt einen eigenen Eintrag, auch wenn zwei am selben Tag liegen.'}
6. Schreib auf Deutsch mit ä, ö, ü und ß, per Du, kurz und ohne Fachkürzel. Tempo und Puls nennst du nur, wenn du sie aus meinen Werten ableiten kannst, sonst beschreibst du die Anstrengung („du kannst dich dabei unterhalten“).
7. Nichts zu Ernährung, Gewicht oder Medikamenten.
8. Frag nicht nach. Fehlt dir etwas, nimm die vorsichtigere Variante und schreib die Annahme in "hinweise".${minor(Z) ? '\n9. Ich bin unter 18. Plane kürzere lange Einheiten, mehr Abwechslung und weniger harte Belastung als bei Erwachsenen.' : ''}${Z.achtung ? `\n${minor(Z) ? 10 : 9}. Was unter „Bitte beachten“ steht, geht vor. Ersetz im Zweifel eine Einheit durch etwas Schonenderes.` : ''}

## Format
${FORMAT(S, start)}`;
  }

  // ---------- Antwort lesen ----------
  // JSON-Leser, der verzeiht: Kommentare, Kommas am Ende, typografische Anführungszeichen, Zeilenumbrüche und Anführungszeichen im Text, abgeschnittenes Ende
  function loose(src, i) {
    const END = {}, full = new WeakSet(), QU = '"\'„“”', bad = () => { throw new SyntaxError('Stelle ' + i); };
    const ws = () => { for (;;) { while (/[\s\uFEFF\u200B]/.test(src[i] || 'x')) i++; if (src.startsWith('//', i)) while (i < src.length && src[i] !== '\n') i++; else if (src.startsWith('/*', i)) { const e = src.indexOf('*/', i); i = e < 0 ? src.length : e + 2; } else return; } };
    const str = () => {
      const q = src[i++], close = q === '"' || q === "'" ? q : '“”"'; let o = '';
      for (; i < src.length; i++) {
        const c = src[i];
        if (c === '\\') { const n = src[++i]; if (n === undefined) break; if (n === 'u') { o += String.fromCharCode(parseInt(src.slice(i + 1, i + 5), 16) || 32); i += 4; } else o += { n: '\n', t: ' ', r: '', b: '', f: '' }[n] ?? n; continue; }
        if (close.includes(c)) { let j = i + 1; while (/\s/.test(src[j] || '')) j++; if (j >= src.length || ',:}]'.includes(src[j]) || src.startsWith('//', j) || (src[j] === '"' && src.slice(i, j).includes('\n'))) { i++; return o; } }
        o += c;
      }
      throw END;
    };
    const val = () => {
      ws(); const c = src[i]; if (c === undefined) throw END; if (c === '{') return obj(); if (c === '[') return arr(); if (QU.includes(c)) return str();
      const w = /^[^\s,:{}[\]"]+/.exec(src.slice(i, i + 80))?.[0]; if (!w) bad(); i += w.length; if (i >= src.length) throw END; return w === 'true' ? true : w === 'false' ? false : ['null', 'undefined', 'NaN'].includes(w) ? null : isNaN(w) ? w : +w;
    };
    const arr = () => { const o = []; i++; for (;;) { ws(); if (src[i] === ',') { i++; continue; } if (src[i] === ']') { i++; full.add(o); return o; } try { o.push(val()); } catch (e) { if (e !== END) throw e; i = src.length; return o; } } };
    const obj = () => { const o = {}; i++; for (;;) { ws(); const c = src[i]; if (c === undefined) return o; if (c === ',') { i++; continue; } if (c === '}') { i++; return o; }
      try { let k; if (QU.includes(c)) k = str(); else { k = /^[\p{L}\w-]+/u.exec(src.slice(i, i + 60))?.[0]; if (!k) bad(); i += k.length; } ws(); if (src[i] === undefined) throw END; if (src[i] !== ':') bad(); i++; const v = val(); if (k !== '__proto__') o[k] = v; } catch (e) { if (e !== END) throw e; i = src.length; return o; } } };
    const v = val(); return { v, i, full };
  }
  const norm = k => k.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/[^a-z0-9]/g, '');
  const pick = (o, ks) => { if (!o || typeof o !== 'object') return undefined; const m = Object.fromEntries(Object.entries(o).map(([k, v]) => [norm(k), v])); for (const k of ks.split('|')) if (m[k] !== undefined && m[k] !== null && m[k] !== '') return m[k]; return undefined; };
  const txt = (s, n) => s === undefined || s === null || typeof s === 'object' ? '' : String(s).replace(/\*\*|`|【[^】]*】|\[cite[^\]]*\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  const list = v => Array.isArray(v) ? v : v === undefined || v === null ? [] : typeof v === 'string' ? v.split(/\n|;\s/) : [v];
  // Zahl aus „5,5 km“, „1.200 m“, „1:15“, „45 min“, „8–10“ (dann die kleinere)
  const zahl = (v, kind) => { if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null; let s = String(v ?? '').trim(); if (!s) return null; const c = /^(\d+):(\d\d)/.exec(s); if (c && kind === 'min') return +c[1] * 60 + +c[2]; if (/^\d{1,3}\.\d{3}\b/.test(s)) s = s.replace('.', ''); const x = parseFloat(s.replace(',', '.')); if (!(x > 0)) return null; return kind === 'min' && /\d\s*(h|std|stunde)/i.test(s) ? x * 60 : kind === 'm' && /\d\s*km/i.test(s) ? x * 1000 : x; };
  const sportOf = v => { const s = norm(String(v ?? '')); return /ruhe|rest|frei(?!w)|pause|off$/.test(s) ? 'rest' : /schwimm|swim|freiwasser|kraul/.test(s) ? 'swim' : /rad|bike|cycl|ride|rolle|zwift|spinning|koppel|brick/.test(s) ? 'bike' : /lauf|run|jog/.test(s) ? 'run' : /kraft|gym|strength|stabi|core|athletik|rumpf/.test(s) ? 'gym' : /yoga|mobil|stretch|dehn|pilates/.test(s) ? 'yoga' : /renn|race|wettkampf|event/.test(s) ? 'race' : s ? 'other' : ''; };
  const dayOf = v => { if (typeof v === 'number') return v >= 1 && v <= 7 ? v % 7 : null; const s = norm(String(v ?? '')); const i = ['so|su', 'mo', 'di|tu', 'mi|we', 'do|th', 'fr', 'sa'].findIndex(x => x.split('|').some(y => s.startsWith(y))); return i < 0 ? null : i; };

  // Text der KI → { plan, notes: [Hinweise], errs: [was nicht lesbar war], ask: { … } } oder { error }
  function read(text, want) {
    const src = String(text || ''), W = [], extra = { hinweise: [], ziele: [], ueb: {} }; let cut = false, found = 0, dots = false;
    for (let p = 0; p < src.length;) {
      const a = src.slice(p).search(/[{[]/); if (a < 0) break; let r; try { r = loose(src, p + a); } catch (e) { p += a + 1; continue; }
      const v = r.v, top = Array.isArray(v) ? { wochen: v } : v; if (pick(top, 'format') === 'trainingswoche-1') return { error: 'Das ist eine Sicherung dieser App. Lies sie unter „Daten und Konto“ mit „Sicherung einlesen“ ein.' };
      const inner = pick(top, 'plan|trainingsplan'), o = inner && !pick(top, 'wochen|weeks|woche') && typeof inner === 'object' ? (Array.isArray(inner) ? { wochen: inner } : inner) : top;
      let w = pick(o, 'wochen|weeks|trainingswochen'); if (!w && pick(o, 'einheiten|sessions|workouts')) w = [o];
      if (Array.isArray(w) && w.some(x => pick(x, 'einheiten|sessions|workouts|training|tage|days'))) {
        found++; if (w.some(x => typeof x !== 'object' || !x)) dots = true; w = w.filter(x => x && typeof x === 'object'); if (r.i >= src.length && Array.isArray(pick(o, 'wochen|weeks|trainingswochen')) && !r.full.has(pick(o, 'wochen|weeks|trainingswochen'))) { cut = true; if (w.length > 1) w = w.slice(0, -1); }
        W.push(...w); extra.hinweise.push(...list(pick(o, 'hinweise|notes|annahmen|assumptions')).map(x => txt(x, 400)).filter(Boolean)); extra.ziele.push(...list(pick(o, 'zwischenziele|ziele|milestones|meilensteine'))); const u = pick(o, 'uebungen|exercises|drills'); if (u && typeof u === 'object' && !Array.isArray(u)) Object.assign(extra.ueb, u);
        p = Math.max(r.i, p + a + 1);
      } else p += a + 1;
    }
    if (!found) return { error: src.trim() ? 'Darin steckt kein Plan im richtigen Format. Kopier die ganze Antwort der KI, vom ersten bis zum letzten Zeichen.' : '' };

    const errs = [], notes = []; let next = want?.start && isDate(want.start) ? monday(want.start) : null, K = [];
    W.forEach((w, i) => {
      const raw = pick(w, 'montag|start|beginn|startdatum|von|datum|date|startdate|weekstart'), m = /\d{4}-\d\d-\d\d/.exec(String(raw ?? ''))?.[0], de = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(String(raw ?? '')), d = isDate(m) ? m : de ? iso(new Date(+de[3], de[2] - 1, +de[1])) : null;
      const mo = d ? monday(d) : next || monday(plus(today(), 7)); next = plus(mo, 7); K.push({ i, mo, w });
    });
    // Liegt alles in der Vergangenheit, hat die KI das Jahr verwechselt: an den gewünschten Start rücken
    const lastEnd = plus(K.map(k => k.mo).sort().at(-1), 6);
    if (lastEnd < today()) { const a = K.map(k => k.mo).sort()[0], b = want?.start && isDate(want.start) ? monday(want.start) : monday(plus(today(), 7)), v = diff(a, b); K.forEach(k => { k.mo = plus(k.mo, v); }); notes.push(`Die KI hat alte Daten geliefert. Ich habe den Plan auf ${full(b)} verschoben.`); }
    const weeks = new Map(); let lost = 0;
    for (const { mo, w, i } of K) {
      const k = weeks.get(mo) || { mo, end: plus(mo, 6), name: '', note: '', sessions: [] }; k.name ||= txt(pick(w, 'name|titel|title|schwerpunkt|fokus|focus|phase'), 60); k.note ||= txt(pick(w, 'hinweis|notiz|note|beschreibung|description|ziel'), 400); weeks.set(mo, k);
      const E = list(pick(w, 'einheiten|sessions|workouts|training')).filter(e => e && typeof e === 'object'); for (const t of list(pick(w, 'tage|days')).filter(t => t && typeof t === 'object')) E.push(...list(pick(t, 'einheiten|sessions|workouts') ?? t).filter(e => e && typeof e === 'object').map(e => ({ tag: pick(t, 'tag|day|datum|date'), ...e })));
      for (const e of E) {
        const title = txt(pick(e, 'titel|title|name|einheit'), 80), sport = sportOf(pick(e, 'sport|sportart|typ|type|disziplin|art') ?? title); if (sport === 'rest' || (!sport && !title)) continue; if (sport === 'race') { k.race = true; continue; }
        const td = pick(e, 'tag|day|wochentag|weekday|datum|date'), abs = /\d{4}-\d\d-\d\d/.exec(String(td ?? ''))?.[0], wdn = isDate(abs) ? pd(abs).getDay() : dayOf(td); if (wdn === null) { lost++; errs.push(`Woche ab ${dm(mo)}: Bei „${title || 'ohne Namen'}“ fehlt der Tag.`); continue; }
        const d = plus(mo, (wdn + 6) % 7), lim = (x, a, b) => x && x >= a && x <= b ? x : null, sp = sport || 'other'; let km = lim(zahl(pick(e, 'km|distanz|distanzkm|distancekm|strecke|kilometer')), .1, 400), m = lim(zahl(pick(e, 'm|meter|meters|distanzm|distancem'), 'm'), .1, 20000); const min = lim(Math.round(zahl(pick(e, 'min|dauer|dauermin|minuten|duration|durationmin'), 'min') || 0), 3, 1500), crawl = lim(Math.round(zahl(pick(e, 'kraul|kraulm|kraulamstueck'), 'm') || 0), 10, 10000);
        if (sp === 'swim') { if (m && m < 20) m *= 1000; if (!m && km) m = km * 1000; m = m && Math.round(m); km = null; } else m = null;
        const long = pick(e, 'lang|long') === true || (sp === 'run' && /lange(r|n)? .*lauf|long run|longrun/i.test(title)), q = [km && `${n1(km)} km`, m && `${m.toLocaleString('de-DE')} m`, min && !(sp === 'run' && km) && !(sp === 'swim' && m) && `${min} min`].filter(Boolean).join(', '), v = txt(pick(e, 'vorgabe|intensitaet|intensity|beschreibung|description|tempo'), 200);
        const steps = list(pick(e, 'ablauf|schritte|steps|struktur|structure|inhalt')).map(x => txt(typeof x === 'object' && x ? Object.values(x).join(' ') : x, 220)).filter(Boolean).slice(0, 14), core = pick(e, 'kern|core|pflicht|wichtig');
        const legs = sp === 'gym' && /bein|knie|squat|kreuzheb|ausfallschritt|ganzer k|ganzk|unterk/i.test([title, v, ...steps].join(' '));
        k.sessions.push(clean({ d, sport: sp, key: sp === 'run' ? (long ? 'long' : 'run') : sp === 'bike' ? (long ? 'bikel' : 'bike') : sp === 'swim' ? (crawl ? 'swiml' : 'swimt') : legs ? 'ka' : sp, title: title || SP[sp]?.[0] || 'Training', km, min, m, crawl: sp === 'swim' ? crawl : null, long: sp === 'run' && long, meta: v && /\d\s*(km|m|min|h|stunden?)\b/i.test(v) ? v : [q, v].filter(Boolean).join(', '), note: txt(pick(e, 'hinweis|notiz|note|notes|kommentar'), 400), steps: steps.length ? steps : null, core: core === undefined ? true : core === true || /^(ja|true|yes)$/i.test(core) }));
      }
    }
    const A = [...weeks.values()].filter(k => k.sessions.length || k.name || k.race).sort((a, b) => a.mo < b.mo ? -1 : 1); if (!A.some(k => k.sessions.length)) return { error: 'Ich habe Wochen gefunden, aber keine einzige lesbare Einheit. Schick der KI den Prompt noch einmal.' };
    if (cut) notes.push(`Die Antwort bricht mittendrin ab. Vollständig ${A.length === 1 ? 'ist eine Woche' : `sind ${A.length} Wochen`} bis ${dm(A.at(-1).end)} Das kannst du übernehmen und den Rest später holen.`);
    else if (want?.wochen && A.length < want.wochen) notes.push(`Bestellt waren ${want.wochen} Wochen, gekommen sind ${A.length}.${dots ? ' Die KI hat abgekürzt.' : ''}`);
    const plan = build(A); plan.drills = Object.fromEntries(Object.entries(extra.ueb).map(([a, b]) => [txt(a, 60), txt(b, 500)]).filter(([a, b]) => a.length > 2 && b).slice(0, 40));
    plan.checks = extra.ziele.filter(z => z && typeof z === 'object').map((z, i) => ({ id: `z-${txt(pick(z, 'datum|date|bis'), 10)}-${i}`, d: txt(pick(z, 'datum|date|bis'), 10), t: txt(pick(z, 'text|ziel|titel|title|name'), 120), x: txt(pick(z, 'hinweis|erklaerung|note'), 300), ki: true })).filter(z => isDate(z.d) && z.t).slice(0, 12);
    plan.hinweise = [...new Set(extra.hinweise)].slice(0, 12); finish(plan);
    return { plan, notes, errs, lost };
  }
  // Wochen durchzählen, Lücken füllen, Kennungen vergeben. Die Kennung hängt an Datum und Sportart, damit Einträge auch nach einem neuen Plan passen.
  function build(A) {
    const W = []; for (const k of A) { while (W.length && diff(W.at(-1).mo, k.mo) > 7) { const mo = plus(W.at(-1).mo, 7); W.push({ mo, end: plus(mo, 6), name: 'Ohne Plan', note: '', sessions: [] }); } W.push({ mo: k.mo, end: plus(k.mo, 6), name: k.name || 'Training', note: k.note || '', sessions: k.sessions }); }
    const ids = {}; W.forEach((k, i) => { k.w = i + 1; k.sessions.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0); for (const s of k.sessions) { s.w = k.w; if (!s.id) { const id = `p-${s.d}-${s.sport}`; ids[id] = (ids[id] || 0) + 1; s.id = ids[id] > 1 ? `${id}-${ids[id]}` : id; } s.steps ||= []; s.note ||= ''; s.meta ||= ''; } });
    return { ki: true, title: 'Trainingswoche', stand: today(), start: W[0].mo, end: W.at(-1).end, goal: '', weeks: W, races: [], events: [], checks: [], drills: {}, prose: {} };
  }
  // Alles, was sich aus den Wochen ergibt: Kraul-Stufen und die Abschnitte im Tab „Plan“
  function finish(P) {
    const M = []; let top = 0; for (const s of P.weeks.flatMap(k => k.sessions)) if (s.crawl > top) { top = s.crawl; M.push({ d: s.d, m: s.crawl }); }
    const step = Math.ceil(M.length / 7); P.crawl = M.length > 1 ? M.filter((_, i) => (M.length - 1 - i) % step === 0) : undefined; if (!P.crawl) delete P.crawl;
    P.prose = { ...P.prose, crawl: 'Die Stufen stehen so im Plan, Punkte sind deine Einheiten (m).', plan: [{ h: 'Plan', table: [0, 999] }, ...(P.hinweise?.length ? [{ h: 'Hinweise zum Plan', html: `<ul>${P.hinweise.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` }] : [])] };
    return P;
  }
  // Neuen Abschnitt in den vorhandenen Plan setzen: Er ersetzt seine Wochen, alles davor und danach bleibt. Vergangene Tage bleiben, wie sie waren.
  function join(old, neu) {
    const O = copy(old), N = copy(neu), t = today(), a = N.start, b = N.weeks.at(-1).mo, W = O.weeks.filter(k => k.mo < a || k.mo > b);
    const L = T()?.data('sessions') || {}; for (const k of N.weeks) { const o = O.weeks.find(x => x.mo === k.mo); if (o && k.mo <= t) { const keep = o.sessions.filter(s => s.d < t || L[s.id]); k.sessions = [...keep, ...k.sessions.filter(s => s.d >= t && !keep.some(x => x.d === s.d && x.sport === s.sport))]; if (k.end < t) k.name = o.name; } W.push(k); }
    const B = build(W.sort((x, y) => x.mo < y.mo ? -1 : 1)); Object.assign(O, { weeks: W.length === B.weeks.length ? W : B.weeks, start: B.start, end: B.end, stand: N.stand }); delete O.frame; delete O.frameNote;
    O.weeks.forEach((k, i) => { k.w = i + 1; k.sessions.forEach(s => { s.w = k.w; }); }); O.drills = { ...O.drills, ...N.drills }; O.checks = [...(O.checks || []).filter(c => !c.ki || c.d < a || c.d > N.end), ...N.checks]; O.hinweise = N.hinweise; if (O.lineEnd && O.lineEnd < O.end) O.lineEnd = O.end;
    if (O.ki) return finish(O);
    const Q = O.prose?.plan || [], i = Q.findLastIndex(x => x.table); if (i >= 0) Q[i].table[1] = 999; O.prose = { ...O.prose, plan: [...Q.filter(x => x.h !== 'Hinweise zum Plan'), ...finish(N).prose.plan.slice(1)] }; return O;
  }

  // ---------- Prüfen ----------
  const est = s => s.min || (s.km ? s.km * (s.sport === 'bike' ? 2.5 : 6.8) : s.m ? s.m * .03 : 0), hours = k => k.sessions.reduce((a, s) => a + est(s), 0) / 60;
  function doubts(plan, Z, old) {
    const o = [], t = today(), W = plan.weeks, on = Z.tage, L = Object.values(T()?.data('sessions') || {}).filter(s => s.status === 'done' && s.sport === 'run' && s.km && diff(s.d, t) < 35).map(s => s.km), run = [Math.max(0, Z.stand?.lauf || 0, ...L)];
    for (const k of W) { const lo = Math.max(0, ...k.sessions.filter(s => s.sport === 'run').map(s => s.km || 0)), m = Math.max(...run.slice(-5)); if (lo && m && lo > m * 1.15 + 1) o.push(`Woche ab ${dm(k.mo)}: Der längste Lauf springt von ${n1(m)} auf ${n1(lo)} km.`); run.push(lo); }
    const H = W.map(hours); H.forEach((h, i) => { const m = Math.max(...H.slice(Math.max(0, i - 4), i)); if (i && m > 1 && h > m * 1.3 + .5) o.push(`Woche ab ${dm(W[i].mo)}: Der Umfang springt von ${n1(m)} auf ${n1(h)} Stunden.`); });
    const over = W.filter((k, i) => Z.stunden && H[i] > Z.stunden * 1.15 + .25); if (over.length) o.push(`${pl(over.length, 'Woche liegt', 'Wochen liegen')} über deinen ${n1(Z.stunden)} Stunden, die höchste bei ${n1(Math.max(...H))}.`);
    const S = W.flatMap(k => k.sessions), off = S.filter(s => on.length && !on.includes(pd(s.d).getDay())); if (off.length) o.push(`${pl(off.length, 'Einheit liegt', 'Einheiten liegen')} auf Tagen, die du nicht angegeben hast: ${[...new Set(off.map(s => WD[pd(s.d).getDay()]))].join(', ')}.`);
    const no = [...new Set(S.filter(s => on.length && !Z.sport.includes(s.sport)).map(s => SP[s.sport]?.[0] || 'Sonstiges'))]; if (no.length) o.push(`Der Plan enthält ${no.join(' und ')}, das hattest du nicht gewählt.`);
    const full7 = W.filter(k => new Set(k.sessions.map(s => s.d)).size === 7); if (full7.length) o.push(`${pl(full7.length, 'Woche hat', 'Wochen haben')} keinen freien Tag.`);
    const rd = (Z.rennen || []).filter(r => r.d && S.some(s => s.d === r.d)); if (rd.length) o.push(`Am Renntag steht noch Training: ${rd.map(r => `${dm(r.d)} ${r.name}`).join(', ')}.`);
    if (W.some(k => k.name === 'Ohne Plan')) o.push(`Es fehlen Wochen: ${W.filter(k => k.name === 'Ohne Plan').map(k => `ab ${dm(k.mo)}`).join(', ')}.`);
    const w0 = Z.auftrag?.start; if (w0 && plan.start !== w0) o.push(`Der Plan beginnt am ${dm(plan.start)}, bestellt war der ${dm(w0)}`);
    return o;
  }

  // ---------- Fenster ----------
  const blank = () => ({ v: 1, name: '', jahr: '', g: '', ziel: '', sport: ['swim', 'bike', 'run'], tage: [], stunden: '', stand: {}, material: '', wuensche: '', achtung: '', rennen: [], frei: [], koerper: {}, laeufe: [], gewicht: {}, auftrag: null });
  let Z = null, step = 1, R = null, msg = '', dirty = false, raw = '', mode = 'ein'; const fo = new Set(); // aufgeklappte Teile des Formulars
  const KEY = 'tw-ziele', draft = () => { try { localStorage.setItem(KEY, JSON.stringify(Z)); } catch { } };
  function load() {
    let d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch { }
    const P = T()?.plan?.body, p = T()?.profile; Z = { ...blank(), ...copy(p || {}), ...(d || {}) };
    fo.clear(); if (Z.stand?.text || Z.material || Z.wuensche || Z.achtung || Z.frei?.length) fo.add('mehr');
    if (!p && !d && P && !P.ki) { const S = new Set(P.weeks.flatMap(k => k.sessions.map(s => s.sport))); Z.name = /^(\S+?)s Trainingswoche$/.exec(P.title || '')?.[1] || ''; Z.sport = Object.keys(SP).filter(s => S.has(s)); Z.tage = [...new Set(P.weeks.flatMap(k => k.sessions.map(s => pd(s.d).getDay())))]; }
  }
  const inp = (k, l, v, o = '', cls = '') => `<label${cls ? ` class="${cls}"` : ''}>${l}<input name="${k}" value="${esc(typeof v === 'number' ? String(v).replace('.', ',') : v)}" autocomplete="off" ${o}></label>`, area = (k, l, v, ph) => `<label class="wide">${l}<textarea name="${k}" rows="2" placeholder="${esc(ph)}">${esc(v)}</textarea></label>`;
  const chips = (k, l, os, on, cls = '') => `<div class="how wide ${cls}"><span id="q-${k}">${l}</span><div role="group" aria-labelledby="q-${k}">${os.map(([a, b, c]) => `<label style="--k:var(--${c || 'swim'})"><input type="checkbox" name="${k}" value="${a}"${on.includes(a) ? ' checked' : ''}><span>${b}</span></label>`).join('')}</div></div>`;
  function goals() {
    const st = Z.stand || {}, G = Z.gewicht || {}, P = T()?.plan?.body, S = Z.sport, K = Z.koerper || {}, dec = 'inputmode="decimal"', fix = P && !P.ki ? P.races || [] : [];
    return `<form id="ziele" novalidate><div class="f">${inp('name', 'Vorname', Z.name)}${inp('jahr', 'Geburtsjahr', Z.jahr, 'inputmode="numeric" data-re')}${area('ziel', 'Was willst du erreichen?', Z.ziel, 'z. B. im September meinen ersten Triathlon schaffen')}</div>
      <h4>Rennen</h4>${fix.length ? `<p class="sub">Aus deinem Plan: ${fix.filter(r => r.d >= today()).map(r => esc(r.short || r.name)).join(', ') || 'keine mehr'}.</p>` : ''}
      ${Z.rennen.map((r, i) => `<fieldset class="row"><legend>${esc(r.name || `Rennen ${i + 1}`)}</legend><div class="f">${inp(`r${i}-name`, 'Name', r.name, 'placeholder="z. B. Triathlon Heilbronn"', 'wide')}<label class="wide">Art<select name="r${i}-art" data-re>${Object.entries(ART).map(([k, a]) => `<option value="${k}"${r.art === k ? ' selected' : ''}>${a[0]}</option>`).join('')}</select></label>${TEILE[ART[r.art]?.[1]] ? `<div class="f drei wide">${TEILE[r.art].map((s, j) => inp(`r${i}-t${j}`, `${s} (km)`, r.teile?.[j] ?? '', dec)).join('')}</div>` : typeof ART[r.art]?.[1] === 'string' ? inp(`r${i}-km`, 'Strecke (km)', r.km, dec, 'wide') : ''}${inp(`r${i}-d`, 'Datum', r.d, 'type="date"')}${inp(`r${i}-zeit`, 'Zielzeit, freiwillig', r.zeit, `placeholder="${{ k5: '24:30', k10: '52:00', lauf: '1:15:00', schwimm: '35:00', lang: '11:30' }[r.art] || '2:45'}"`)}</div>
        <div class="lk"><label class="chk"><input type="radio" name="haupt" value="${i}"${r.haupt ? ' checked' : ''}> Hauptziel</label><label class="chk"><input type="checkbox" name="r${i}-ok"${r.ok ? ' checked' : ''}> Angemeldet</label><button type="button" class="text" data-p="rdel" data-i="${i}">Entfernen</button></div></fieldset>`).join('')}
      <div class="acts"><button type="button" data-p="radd">+ Rennen</button></div>
      <h4>Training</h4><div class="f">${chips('sport', 'Sportarten', Object.entries(SP).map(([k, a]) => [k, a[0], k]), S)}${chips('tage', 'An welchen Tagen kannst du?', [1, 2, 3, 4, 5, 6, 0].map(d => [d, WD[d]]), Z.tage, 'seven')}
      ${inp('stunden', 'Zeit pro Woche (Stunden)', Z.stunden, dec)}${inp('woche', 'Zuletzt pro Woche (Stunden)', st.woche, dec)}${S.includes('run') ? inp('lauf', 'Längster Lauf zuletzt (km)', st.lauf, dec) : ''}${S.includes('bike') ? inp('rad', 'Längste Radfahrt zuletzt (km)', st.rad, dec) : ''}${S.includes('swim') ? inp('kraul', 'Kraul am Stück (m)', st.kraul, dec) : ''}</div>
      <details class="fold" data-f="mehr"${fo.has('mehr') ? ' open' : ''}><summary>Mehr für den Plan, freiwillig</summary><div class="f">
        ${area('text', 'Erfahrung', st.text, 'z. B. laufe seit zwei Jahren, früher im Schwimmverein')}${area('material', 'Material', Z.material, 'z. B. Rennrad, Rolle, Hallenbad in der Nähe, Pulsuhr')}${area('wuensche', 'Wünsche und feste Termine', Z.wuensche, 'z. B. dienstags Fußball, lange Einheiten am Wochenende')}${area('achtung', 'Bitte beachten', Z.achtung, 'z. B. Verletzungen oder was der Arzt gesagt hat')}</div>
        <h4>Unterwegs oder verhindert</h4>${(Z.frei || []).map((e, i) => `<div class="f row">${inp(`e${i}-n`, 'Was', e.n, '', 'wide')}${inp(`e${i}-d`, 'Von', e.d, 'type="date"')}${inp(`e${i}-e`, 'Bis', e.e, 'type="date"')}<button type="button" class="text" data-p="edel" data-i="${i}">Entfernen</button></div>`).join('')}<div class="acts"><button type="button" data-p="eadd">+ Zeitraum</button></div></details>
      <details class="fold" data-f="werte"${fo.has('werte') ? ' open' : ''}><summary>Werte für die Statistik, freiwillig</summary><p class="sub">Je mehr drinsteht, desto mehr kann die App ausrechnen. Größe und Gewicht bleiben in deinem Konto und gehen nicht an die KI.</p>
        <div class="f"><label>Geschlecht<select name="g">${[['', 'keine Angabe'], ['w', 'weiblich'], ['m', 'männlich']].map(([a, b]) => `<option value="${a}"${Z.g === a ? ' selected' : ''}>${b}</option>`).join('')}</select></label>${inp('cm', 'Größe (cm)', K.cm, dec)}${inp('kg', 'Gewicht (kg)', K.kg, dec)}${inp('vo2', 'VO₂max laut Uhr', K.vo2, dec)}${inp('hrsw', 'Schwellenpuls laut Uhr', K.hrsw, dec)}${inp('hrmax', 'Maximalpuls, gemessen', K.hrmax, dec)}${inp('hrruhe', 'Ruhepuls', K.hrruhe, dec)}${S.includes('bike') ? inp('ftp', 'Rad: Watt über eine Stunde (FTP)', K.ftp, dec, 'wide') : ''}</div>
        <h4>Gelaufene Rennen und Tests</h4><p class="sub">Daraus kommen VO₂max, Trainingstempo und Prognosen. Zwei verschiedene Strecken sind besser als eine.</p>${(Z.laeufe || []).map((x, i) => `<div class="f row">${inp(`l${i}-km`, 'Strecke (km)', x.km, dec)}${inp(`l${i}-zeit`, 'Zeit', x.zeit, 'placeholder="24:30 oder 1:52:10"')}${inp(`l${i}-d`, 'Datum', x.d, 'type="date"')}<label class="chk"><input type="checkbox" name="l${i}-voll"${x.voll === false ? '' : ' checked'}> Voll gelaufen</label><button type="button" class="text" data-p="ldel" data-i="${i}">Entfernen</button></div>`).join('')}<div class="acts"><button type="button" data-p="ladd">+ Lauf</button></div>
        <h4>Gewicht verfolgen</h4><label class="chk"><input type="checkbox" name="g-an" data-re${G.an ? ' checked' : ''}> Am Wochenende nach dem Gewicht fragen</label>
        ${G.an ? `<label class="chk"><input type="checkbox" name="g-fett"${G.fett ? ' checked' : ''}> Auch Körperfett</label>${minor(Z) ? '' : `<p class="sub">Ein Zielgewicht ist freiwillig. Ohne siehst du nur den Verlauf.</p><div class="f">${inp('g-ziel', 'Zielgewicht (kg)', G.ziel, dec)}${inp('g-bis', 'Bis', G.bis, 'type="date"')}</div>`}` : ''}</details>
      <div id="zerr" class="err" role="alert"></div><div class="acts"><button class="main">Speichern und weiter</button><button type="button" data-p="zsave">Nur speichern</button></div></form>`;
  }
  const dez = s => { const v = parseFloat(String(s ?? '').replace(',', '.')); return Number.isFinite(v) && v >= 0 ? v : ''; };
  function take() {
    const f = $('#ziele'); if (!f) return; const D = new FormData(f), v = Object.fromEntries(D), g = k => String(v[k] ?? '').trim();
    Object.assign(Z, { name: g('name'), jahr: dez(v.jahr), g: g('g'), ziel: g('ziel'), sport: D.getAll('sport'), tage: D.getAll('tage').map(Number), stunden: dez(v.stunden), material: g('material'), wuensche: g('wuensche'), achtung: g('achtung') });
    Z.stand = { ...Z.stand, woche: dez(v.woche), text: g('text'), ...('lauf' in v ? { lauf: dez(v.lauf) } : {}), ...('rad' in v ? { rad: dez(v.rad) } : {}), ...('kraul' in v ? { kraul: dez(v.kraul) } : {}) };
    Z.koerper = { ...Z.koerper, ...Object.fromEntries(['cm', 'kg', 'vo2', 'hrsw', 'hrmax', 'hrruhe', 'ftp'].filter(k => k in v).map(k => [k, dez(v[k])])) }; Z.laeufe = (Z.laeufe || []).map((x, i) => ({ d: g(`l${i}-d`), km: dez(v[`l${i}-km`]), zeit: g(`l${i}-zeit`), voll: `l${i}-voll` in v }));
    Z.rennen = Z.rennen.map((r, i) => ({ name: g(`r${i}-name`), d: g(`r${i}-d`), art: g(`r${i}-art`), km: `r${i}-km` in v ? dez(v[`r${i}-km`]) : r.km || '', teile: `r${i}-t0` in v ? [0, 1, 2].map(j => dez(v[`r${i}-t${j}`])) : r.teile || [], zeit: g(`r${i}-zeit`), x: r.x || '', haupt: v.haupt === String(i), ok: `r${i}-ok` in v }));
    Z.frei = Z.frei.map((e, i) => ({ n: g(`e${i}-n`), d: g(`e${i}-d`), e: g(`e${i}-e`) })); const G = Z.gewicht || {}; Z.gewicht = 'g-an' in v ? { ...G, an: true, fett: 'g-fett' in v, ...('g-ziel' in v ? { ziel: dez(v['g-ziel']), bis: g('g-bis') } : {}) } : { ...G, an: false }; draft();
  }
  function check(all) {
    Z.rennen = Z.rennen.filter(r => r.name || r.d); Z.frei = Z.frei.filter(e => e.n || e.d); const G = Z.gewicht, K = Z.koerper; Z.laeufe = (Z.laeufe || []).filter(x => x.km || x.zeit); if (Z.rennen.length === 1) Z.rennen[0].haupt = true;
    if (Z.rennen.some(r => !r.name || !isDate(r.d))) return 'Jedes Rennen braucht einen Namen und ein Datum.'; if (Z.frei.some(e => !e.n || !isDate(e.d))) return 'Jeder Zeitraum braucht einen Namen und einen Beginn.'; if (Z.frei.some(e => e.e && e.e < e.d)) return 'Ein Zeitraum endet vor seinem Beginn.';
    if (Z.jahr !== '' && !(age(Z) >= 6 && age(Z) <= 100)) return 'Das Geburtsjahr passt nicht.';
    if (Z.laeufe.some(x => !x.km || !laufzeit(x))) return 'Jeder Lauf braucht Strecke und Zeit, zum Beispiel 5 und 24:30.'; const v = Z.laeufe.find(x => { const p = laufzeit(x) / x.km; return p < 2.4 || p > 15; }); if (v) return `${n1(v.km)} km in ${v.zeit} kann nicht stimmen. Schreib Minuten:Sekunden oder Stunden:Minuten:Sekunden.`;
    for (const [k, a, b, t] of [['cm', 100, 230, 'Die Größe'], ['kg', 25, 300, 'Das Gewicht'], ['hrmax', 120, 230, 'Der Maximalpuls'], ['hrsw', 90, 215, 'Der Schwellenpuls'], ['hrruhe', 30, 110, 'Der Ruhepuls'], ['ftp', 50, 500, 'Der FTP-Wert'], ['vo2', 15, 90, 'Der VO₂max-Wert']]) if (K[k] && !(K[k] >= a && K[k] <= b)) return `${t} passt nicht.`; if (K.hrsw && K.hrmax && K.hrsw >= K.hrmax) return 'Der Schwellenpuls liegt immer unter dem Maximalpuls.';
    if (G?.an && G.ziel && !minor(Z)) {
      if (!K.kg) return 'Für ein Zielgewicht brauche ich auch dein Gewicht heute.'; if (!(G.ziel >= 30 && G.ziel <= 300) || !isDate(G.bis) || G.bis <= today()) return 'Das Zielgewicht braucht ein Datum in der Zukunft.'; if (K.cm && G.ziel < K.kg && G.ziel < 18.5 * (K.cm / 100) ** 2) return `${n1(G.ziel)} kg wären bei deiner Größe Untergewicht.`;
      const key = `${G.ziel}|${G.bis}`; if (!G.seit || G.key !== key) Object.assign(G, { seit: today(), start: K.kg, key });
      const w = Math.abs(G.start - G.ziel) / Math.max(1, diff(G.seit, G.bis) / 7); if (w > G.start * .01) return `Das wären ${n1(w)} kg pro Woche, das ist zu schnell. Mehr als ${n1(G.start * .01)} kg pro Woche sind nicht gesund. Nimm ein späteres Datum.`;
    }
    if (!all) return ''; if (!Z.sport.length) return 'Wähl mindestens eine Sportart.'; if (!Z.tage.length) return 'An welchen Tagen kannst du trainieren?'; if (!(Z.stunden > 0 && Z.stunden <= 40)) return 'Wie viele Stunden hast du pro Woche?'; return '';
  }
  async function save() { const ok = await T().saveProfile(copy(Z)); dirty = true; if (ok) localStorage.removeItem(KEY); return ok; }

  // Start und Länge: an den vorhandenen Plan anschließen, sonst nächste Woche. Bis zum Hauptziel, wenn es nah ist.
  function order() {
    const P = T()?.plan?.body?.leer ? null : T()?.plan?.body, t = today(), a = P && P.end >= t ? plus(P.end, 1) : null, H = hauptRennen(Z), mon = monday(t), O = [...new Set([mon, plus(mon, 7), ...(a ? [a] : [])])].sort();
    let A = Z.auftrag; if (!A || !O.includes(A.start)) A = Z.auftrag = { start: a && diff(t, a) <= 21 ? a : pd(t).getDay() === 1 && !P ? mon : plus(mon, 7), wochen: 0, offen: false };
    const h = H && H.d >= A.start ? Math.floor(diff(A.start, H.d) / 7) + 1 : 0, L = [...new Set([4, 6, 8, 12, ...(h && h <= 20 ? [h] : [])])].sort((x, y) => x - y); if (!L.includes(A.wochen)) A.wochen = h && h <= 10 ? h : 8;
    return { O, L, h, a, mon, A };
  }
  const old = () => T()?.plan && !T().plan.body.leer ? merge(T().plan.body, null) : null, text = () => prompt(Z, Z.auftrag.start, Z.auftrag.wochen, old());
  function ask() {
    const { O, L, h, a, mon, A } = order();
    return `<p>Die App schreibt den Auftrag, eine KI deiner Wahl den Plan. ChatGPT, Claude, Gemini oder eine andere, auch kostenlos.</p>
      <div class="f"><label class="wide">Start<select id="p-start">${O.map(d => `<option value="${d}"${A.start === d ? ' selected' : ''}>${dm(d)} ${d === a ? '(schließt an)' : d === mon ? '(diese Woche)' : d === plus(mon, 7) ? '(nächste Woche)' : ''}</option>`).join('')}</select></label><label class="wide">Länge<select id="p-wochen">${L.map(n => `<option value="${n}"${A.wochen === n ? ' selected' : ''}>${n} Wochen${n === h ? ', bis zum Hauptziel' : ''}</option>`).join('')}</select></label></div>
      <p class="sub">Acht Wochen am Stück sind ein guter Anfang. Den nächsten Abschnitt holst du dir danach, dann kennt die KI dein echtes Training. Nach langer Pause oder mit Vorerkrankung fragst du vor dem Start einen Arzt, die KI ersetzt ihn nicht.</p>
      <div class="acts"><button class="main" data-p="copy">Prompt kopieren</button>${navigator.share ? '<button data-p="share">Teilen</button>' : ''}</div><div id="p-m" role="status">${msg}</div>
      <details class="fold"><summary>Prompt ansehen</summary><textarea id="p-text" rows="14" readonly>${esc(text())}</textarea></details>
      <p class="sub">Darin stehen deine Angaben und, falls vorhanden, deine Einheiten der letzten vier Wochen mit Notizen und Bewertung. Name, E-Mail, Größe und Gewicht nicht.</p>
      <div class="acts"><button data-p="s3">Weiter: Antwort einfügen</button></div>`;
  }
  function paste() {
    return `<p>Kopier die ganze Antwort der KI und füg sie hier ein. Text drum herum stört nicht.</p>
      <label class="wide">Antwort der KI<textarea id="p-in" rows="6" spellcheck="false" placeholder="{ &quot;format&quot;: &quot;trainingsplan-1&quot; …">${esc(raw)}</textarea></label>
      <div class="acts">${navigator.clipboard?.readText ? '<button class="main" data-p="clip">Aus der Zwischenablage</button>' : ''}<button data-p="pick">Datei wählen</button></div><input id="p-f" type="file" hidden><div id="p-r">${result()}</div>`;
  }
  function result() {
    if (!R) return ''; if (R.error !== undefined) return R.error ? `<p class="err" role="alert">${esc(R.error)}</p>` : '';
    const N = R.plan, O = old(), D = R.doubts, H = N.weeks.map(hours), fits = O && N.start > O.start && N.start <= plus(O.end, 8), S = N.weeks.reduce((a, k) => a + k.sessions.length, 0); if (!fits) mode = 'neu';
    const hit = O ? O.weeks.filter(k => k.mo >= N.start && k.mo <= N.weeks.at(-1).mo && k.end >= today()) : [], tail = O ? O.weeks.filter(k => k.mo > N.weeks.at(-1).mo) : [];
    return `<h4>${pl(N.weeks.length, 'Woche', 'Wochen')}, ${dm(N.start)} bis ${dm(N.end)}</h4><p>${pl(S, 'Einheit', 'Einheiten')}, ${n1(Math.min(...H.filter(h => h)))} bis ${n1(Math.max(...H))} Stunden pro Woche.</p>
      ${[...R.notes, ...R.errs.slice(0, 4)].map(x => `<p class="warnbox">${esc(x)}</p>`).join('')}
      ${D.length ? `<div class="warnbox"><b>Schau hier noch mal hin</b><ul>${D.slice(0, 8).map(x => `<li>${esc(x)}</li>`).join('')}</ul><button data-p="fix">Nachbessern lassen</button><div id="p-fm" role="status"></div></div>` : `<p class="okbox">${Z.tage.length && Z.stunden ? 'Umfang, Tage und Steigerung passen zu deinen Angaben.' : 'Der Plan ist lesbar und steigert sich vernünftig. Ob er zu dir passt, kann ich ohne deine Ziele nicht sagen.'}</p>`}
      <div class="wks">${N.weeks.map((k, i) => `<details class="fold"><summary>${dm(k.mo)} ${esc(k.name)} <small>${n1(H[i])} h</small></summary><ul>${k.sessions.map(s => `<li><b>${WD[pd(s.d).getDay()]}</b> ${esc(s.title)}${s.meta ? `, ${esc(s.meta)}` : ''}${s.core ? '' : ' <small>freiwillig</small>'}</li>`).join('') || '<li>Keine Einheiten</li>'}</ul></details>`).join('')}</div>
      ${O ? `<div class="fix"><label class="chk"><input type="radio" name="p-mode" value="ein"${mode === 'ein' ? ' checked' : ''}${fits ? '' : ' disabled'}><span><b>In den Plan einfügen</b><small>${fits ? `${hit.length ? `Ersetzt ${pl(hit.length, 'Woche', 'Wochen')} ab ${dm(hit[0].mo)}` : 'Hängt sich an deinen Plan an'}${tail.length ? `, ${pl(tail.length, 'spätere Woche bleibt', 'spätere Wochen bleiben')}` : ''}` : 'Geht nicht, der Abschnitt schließt nicht an deinen Plan an'}</small></span></label><label class="chk"><input type="radio" name="p-mode" value="neu"${mode === 'neu' ? ' checked' : ''}><span><b>Ganz neu anfangen</b><small>Es gilt nur noch dieser Plan. Der alte bleibt gesichert, deine Einträge auch.</small></span></label></div>` : ''}
      <div id="p-e" class="err" role="alert"></div><div class="acts"><button class="main" data-p="accept">Plan übernehmen</button></div>`;
  }
  function parse(t) { raw = t; const r = read(t, Z.auftrag); R = !t.trim() ? null : r; if (r.plan) { R.doubts = doubts(r.plan, Z); mode = 'ein'; } const e = $('#p-r'); if (e) e.innerHTML = result(); }
  const fixText = () => `Danke. An deinem Plan passt noch etwas nicht:\n${[...R.errs, ...R.doubts].map(x => `- ${x}`).join('\n')}\n\nBessere das bitte aus und gib den ganzen Plan noch einmal im selben JSON-Format aus, alle Wochen ausgeschrieben, in einem Codeblock.`;
  function draw() {
    const D = $('#planer'); D.innerHTML = `<div class="k pl"><div class="bar"><h3 id="pt">${['', 'Deine Ziele', 'Plan von der KI', 'Plan einlesen'][step]}</h3><button class="text" data-p="close">Schließen</button></div>
      <div class="steps">${['Ziele', 'Prompt', 'Einlesen'].map((x, i) => `<button data-p="s${i + 1}"${step === i + 1 ? ' aria-current="step"' : ''}><b>${i + 1}</b> ${x}</button>`).join('')}</div>${[goals, ask, paste][step - 1]()}</div>`;
    if (!D.open) D.showModal();
  }
  const go = n => { step = n; msg = ''; draw(); $('#planer').scrollTop = 0; };
  function show(n, part) { load(); dirty = false; R = null; raw = ''; if (part) fo.add(part); go(n === 2 && check(true) ? 1 : n); if (part) $(`#planer [data-f="${part}"]`)?.scrollIntoView(); }
  async function put(t) { try { await navigator.clipboard.writeText(t); return true; } catch { const e = document.createElement('textarea'); e.value = t; ($('#planer[open]') || document.body).append(e); e.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { } e.remove(); return ok; } }
  // Offene Verschiebungen und Absagen ersetzter Einheiten aufräumen, damit sie nicht an den neuen hängen bleiben
  async function tidy(before, a, b) { const t = today(), M = T().data('moves'), S = T().data('sessions'); for (const s of before.weeks.filter(k => k.mo >= a && k.mo <= b).flatMap(k => k.sessions)) { if (s.d < t) continue; if (M[s.id] && !M[s.id].own) await DB.doc('moves/' + s.id).delete(); if (S[s.id]?.status === 'skip') await DB.doc('sessions/' + s.id).delete(); } }
  async function accept(b) {
    const O = old(), N = R.plan, err = $('#p-e'); b.disabled = true; err.textContent = '';
    try { await T().savePlan(O && mode === 'ein' ? join(O, N) : N); if (O) await tidy(O, mode === 'ein' ? N.start : O.start, mode === 'ein' ? N.weeks.at(-1).mo : O.weeks.at(-1).mo); Z.auftrag = { ...Z.auftrag, offen: false }; if (!check(true)) await save(); await T().sync(); location.hash = 'woche'; location.reload(); }
    catch (e) { b.disabled = false; err.textContent = `Nicht gespeichert (${e.message}). Der Text bleibt hier stehen, versuch es gleich noch einmal.`; }
  }
  async function older() {
    const D = $('#planer'); D.innerHTML = '<div class="k pl"><h3 id="pt">Frühere Pläne</h3><p>Moment …</p></div>'; if (!D.open) D.showModal(); let L = []; let bad = ''; try { L = (await T().oldPlans()).filter(h => !h.data.leer); } catch (e) { bad = 'Dafür braucht die App Netz.'; } older.L = L;
    D.innerHTML = `<div class="k pl"><div class="bar"><h3 id="pt">Frühere Pläne</h3><button class="text" data-p="close">Schließen</button></div>${bad ? `<p class="err">${bad}</p>` : L.length ? `<p class="sub">Deine Einträge bleiben in jedem Fall erhalten.</p>${L.map((h, i) => `<div class="lk olds"><span><b>${esc(h.data.title || 'Plan')}</b><br>${dm(h.data.start)} bis ${dm(h.data.end)}, ersetzt am ${new Date(h.replaced_at).toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span><button data-p="back" data-i="${i}">Zurückholen</button></div>`).join('')}` : '<p>Es gibt noch keinen früheren Plan.</p>'}<div id="p-e" class="err" role="alert"></div></div>`;
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-p]'); if (!b) return; const p = b.dataset.p, i = +b.dataset.i; if (b.type !== 'submit' || !b.form) e.preventDefault();
    if (p === 'goals' || p === 'next') { $('#konto')?.close?.(); show(p === 'goals' ? 1 : T()?.profile?.auftrag?.offen ? 3 : 2); }
    else if (p === 'old') { $('#konto')?.close?.(); older(); }
    else if (p === 'back') { b.disabled = true; try { await T().savePlan(older.L[i].data); location.reload(); } catch (x) { b.disabled = false; $('#p-e').textContent = `Nicht gespeichert (${x.message}).`; } }
    else if (p === 'close') $('#planer').close();
    else if (p === 'frei') { show(1, 'mehr'); if (!Z.frei?.length) $('#planer [data-p=eadd]').click(); }
    else if (p === 'radd') { take(); Z.rennen.push({ name: '', d: '', art: 'olymp', km: '', zeit: '', x: '', haupt: !Z.rennen.some(r => r.haupt), ok: false }); draw(); $(`[name="r${Z.rennen.length - 1}-name"]`).focus(); }
    else if (p === 'rdel') { take(); Z.rennen.splice(i, 1); draft(); draw(); } else if (p === 'eadd') { take(); Z.frei.push({ n: '', d: '', e: '' }); draw(); $(`[name="e${Z.frei.length - 1}-n"]`).focus(); } else if (p === 'edel') { take(); Z.frei.splice(i, 1); draft(); draw(); }
    else if (p === 'ladd') { take(); (Z.laeufe ||= []).push({ d: '', km: '', zeit: '', voll: true }); draw(); $(`[name="l${Z.laeufe.length - 1}-km"]`).focus(); } else if (p === 'ldel') { take(); Z.laeufe.splice(i, 1); draft(); draw(); } else if (p === 'werte') { $('#konto')?.close?.(); show(1, 'werte'); }
    else if (p === 'zsave') { take(); const x = check(false); $('#zerr').textContent = x; if (x) return; b.disabled = true; const ok = await save(); if (ok) $('#planer').close(); else { b.disabled = false; $('#zerr').textContent = 'Auf diesem Gerät gespeichert. Übertragen wird, sobald wieder Netz da ist.'; } }
    else if (/^s[123]$/.test(p)) { const n = +p[1]; if (step === 1) { take(); const bad = check(true), x = n === 2 ? bad : ''; if (x) { $('#zerr').textContent = x; $('#zerr').scrollIntoView({ block: 'center' }); return; } if (n > 1 && !bad) await save(); } go(n); }
    else if (p === 'copy' || p === 'share') { const t = text(); let ok; if (p === 'share') try { await navigator.share({ text: t }); ok = true; } catch (x) { return; } else ok = await put(t); msg = ok ? '<p class="okbox">Kopiert. Füg ihn in deine KI ein, kopier ihre ganze Antwort und komm zurück.</p>' : '<p class="err">Kopieren ging nicht. Öffne „Prompt ansehen“ und kopier den Text von Hand.</p>'; $('#p-m').innerHTML = msg; if (ok) { Z.auftrag.offen = true; await save(); } }
    else if (p === 'clip') { try { const t = await navigator.clipboard.readText(); $('#p-in').value = t; parse(t); } catch { $('#p-in').focus(); $('#p-r').innerHTML = '<p class="sub">Der Browser gibt die Zwischenablage nicht frei. Tipp lange ins Feld und wähl „Einfügen“.</p>'; } }
    else if (p === 'pick') $('#p-f').click();
    else if (p === 'fix') { $('#p-fm').innerHTML = await put(fixText()) ? '<p>Kopiert. Schick das der KI im selben Gespräch und füg die neue Antwort oben ein.</p>' : `<textarea rows="6" readonly>${esc(fixText())}</textarea>`; }
    else if (p === 'accept') accept(b);
    else if (p === 'ohne') { const a = monday(today()); b.disabled = true; try { await T().savePlan({ ki: true, leer: true, title: 'Trainingswoche', stand: today(), start: a, end: plus(a, 6), goal: '', weeks: [], races: [], events: [], checks: [], drills: {}, prose: { plan: [] } }); await T().sync(); location.hash = 'woche'; location.reload(); } catch (x) { b.disabled = false; $('#w-e').textContent = `Nicht gespeichert (${x.message}). Versuch es gleich noch einmal.`; } }
  });
  document.addEventListener('submit', async e => { if (e.target.id !== 'ziele') return; e.preventDefault(); take(); const x = check(true); $('#zerr').textContent = x; if (x) return; await save(); go(2); });
  document.addEventListener('change', async e => {
    const t = e.target; if (t.id === 'p-start' || t.id === 'p-wochen') { Z.auftrag = { ...Z.auftrag, start: $('#p-start').value, wochen: +$('#p-wochen').value }; draw(); }
    else if (t.name === 'p-mode') mode = t.value; else if (t.id === 'p-f' && t.files[0]) { const x = await t.files[0].text(); $('#p-in').value = x; parse(x); }
    else if (t.closest?.('#ziele') && (t.name === 'sport' || t.dataset.re !== undefined)) { take(); const y = $('#planer').scrollTop, n = t.name, v = t.value; draw(); $('#planer').scrollTop = y; [...document.getElementsByName(n)].find(x => x.type !== 'checkbox' || x.value === v)?.focus({ preventScroll: true }); }
  });
  document.addEventListener('input', e => { if (e.target.closest?.('#ziele')) take(); else if (e.target.id === 'p-in') { clearTimeout(parse.t); parse.t = setTimeout(() => parse(e.target.value), 250); } });
  document.addEventListener('toggle', e => { const k = e.target.dataset?.f; if (k) e.target.open ? fo.add(k) : fo.delete(k); }, true);
  document.addEventListener('close', e => { if (e.target.id === 'planer' && dirty) location.reload(); }, true);

  // Startseite ohne Plan
  function welcome(el) {
    const Q = T().profile, open = Q?.auftrag?.offen; el.innerHTML = `<section class="start"><h2>${Q?.name ? `Hallo ${esc(Q.name)}` : 'Willkommen'}</h2><p class="sub">${open ? 'Dein Prompt ist schon unterwegs. Hol dir die Antwort der KI und füg sie hier ein.' : 'So kommst du zu deinem Plan:'}</p>
      ${open ? '' : '<ol class="three"><li>Ziele und verfügbare Zeit eintragen</li><li>Fertigen Prompt in eine KI deiner Wahl kopieren</li><li>Antwort einfügen, prüfen, loslegen</li></ol>'}
      <div class="acts"><button class="main" data-p="${open ? 'next' : 'goals'}">${open ? 'Antwort einfügen' : Q ? 'Weiter' : 'Los geht’s'}</button>${open ? '<button data-p="goals">Ziele ändern</button>' : ''}</div><p class="sub">Du hast schon einen Plan oder eine Sicherung als Datei? <button class="text" data-k="open">Datei einlesen</button></p><p class="sub">Keinen Plan, nur mitschreiben? <button class="text" data-p="ohne">Ohne Plan starten</button> Einen Plan kannst du jederzeit nachholen.</p><div id="w-e" class="err" role="alert"></div></section>`;
  }
  // Ein geteilter Text aus einer anderen App landet direkt beim Einlesen
  const shared = t => { show(3); $('#p-in') && ($('#p-in').value = t); if (step === 3) parse(t); };
  window.PLANER = { merge, read, join, prompt, doubts, welcome, show, shared, age, minor, zeit, laufzeit, ART, clear: () => localStorage.removeItem(KEY) };
}
