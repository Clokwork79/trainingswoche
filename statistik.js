// Statistik: rechnet mit den eigenen Werten aus den Zielen (jahr, g, koerper, laeufe) und den Einträgen. Hier stehen nur Formeln und Vergleichstabellen, keine persönlichen Werte.
//   app.js übergibt je Aufruf X = { P, Z (Ziele), done (erledigte Einheiten), kg (aktuelles Gewicht), bike (Rad im Plan), corr(datum, 'hi'|'lo'), today, dist (gewählte Strecke in km), W (Szenario in kg) }
// Formeln: Tempo über Dauer als Potenzgesetz (Riegel 1981), VO2max aus Lauftempo (Daniels/Gilbert 1979), Maximalpuls (Tanaka 2001), Körperoberfläche (Du Bois 1916, Mosteller 1987), Stirnfläche (Bassett 1999)
{
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }, diff = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
  const plus = (s, k) => { const t = pd(s); t.setDate(t.getDate() + k); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }, dm = s => { const t = pd(s); return `${t.getDate()}.${t.getMonth() + 1}.`; };
  const n = (x, k = 0) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: k, maximumFractionDigits: k }), n1 = x => Number(x).toLocaleString('de-DE', { maximumFractionDigits: 1 });
  const ms = s => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`, clock = m => { let s = Math.round(m * 60); if (s >= 5 * 3600) s = Math.round(s / 60) * 60; return s < 3600 ? ms(s) : `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}${s < 5 * 3600 ? `:${String(s % 60).padStart(2, '0')}` : ''}`; };
  const hm = m => `${Math.floor(Math.round(m) / 60)}:${String(Math.round(m) % 60).padStart(2, '0')}`, pace = v => ms(1000 / v), cap = (x, a, b) => Math.max(a, Math.min(b, x)); // pace: m/s → min:s pro km
  const q = (A, p) => { const a = [...A].sort((x, y) => x - y), i = (a.length - 1) * p, l = Math.floor(i); return a[l] + (a[Math.ceil(i)] - a[l]) * (i - l); };

  // VO2max auf dem Laufband, Perzentile 10 bis 90 für 20–29 … 80–89 Jahre (Kaminsky u. a. 2022, FRIEND-Register)
  const AGE = [25, 35, 45, 55, 65, 75, 85], PCT = [10, 20, 30, 40, 50, 60, 70, 80, 90], NORM = {
    m: [[28.6, 24.9, 22.1, 18.6, 15.8, 13.6, 12.9], [35.2, 29.8, 26.7, 22.2, 18.5, 15.9, 14.8], [40, 33.5, 29.7, 24.5, 20.7, 17.3, 16.1], [43.6, 37, 32.4, 26.9, 22.8, 19.1, 16.6], [46.5, 39.7, 35.3, 29.2, 24.6, 20.6, 17.6], [49, 43.4, 37.9, 31.8, 26.5, 22.2, 18.4], [51.9, 46.4, 40.9, 34.3, 28.7, 23.8, 20], [54.5, 50, 45.2, 38.3, 32, 25.9, 21.4], [58.6, 55.5, 50.8, 43.4, 37.1, 29.4, 22.8]],
    w: [[22.5, 18.6, 17.2, 16.5, 13.4, 12.3, 11.4], [27.2, 21.9, 19.7, 18.5, 15.4, 14, 12.6], [30.8, 24.2, 21.8, 20.1, 17, 15.2, 13.7], [34, 26.4, 23.9, 21.5, 18.3, 16.2, 14.7], [36.6, 28.3, 25.7, 22.9, 19.6, 17.2, 15.4], [39, 31, 27.7, 24.6, 20.9, 18.3, 16], [41.8, 33.6, 30, 26.3, 22.4, 19.6, 17.3], [44.8, 37, 33, 28.4, 24.3, 20.8, 18.4], [49, 42.1, 37.8, 32.4, 27.3, 22.8, 20.8]]
  };
  const normAt = (g, i, a) => { const x = cap((a - 25) / 10, 0, 6), l = Math.min(5, Math.floor(x)); return NORM[g][i][l] + (NORM[g][i][l + 1] - NORM[g][i][l]) * (x - l); };
  function rank(g, a, v) { const L = PCT.map((_, i) => normAt(g, i, a)); if (v < L[0]) return 'unter 10'; if (v >= L[8]) return 'über 90'; const i = L.findIndex(x => v < x); return `rund ${Math.round((PCT[i - 1] + 10 * (v - L[i - 1]) / (L[i] - L[i - 1])) / 5) * 5}`; }

  const FRAC = t => .8 + .1894393 * Math.exp(-.012778 * t) + .2989558 * Math.exp(-.1932605 * t), COST = v => -4.6 + .182258 * v + .000104 * v * v; // v in m/min
  const speedAt = o2 => (-.182258 + Math.sqrt(.182258 ** 2 + 4 * .000104 * (4.6 + o2))) / (2 * .000104) / 60; // m/s bei dieser Sauerstoffaufnahme
  const time = (km, v60, k) => (km * 1000 / (v60 * 3600 ** k)) ** (1 / (1 - k)) / 60; // Minuten für km. v60: Tempo in m/s, das eine Stunde hält
  const bsa = (cm, kg) => [.007184 * kg ** .425 * cm ** .725, Math.sqrt(cm * kg / 3600)], DIST = [[5, '5 km'], [10, '10 km'], [21.0975, 'Halbmarathon'], [42.195, 'Marathon']];

  // Feste Zufallszahlen, damit dieselben Werte immer dasselbe Ergebnis geben
  const DRAW = (() => { let s = 20261113; const r = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, z = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); return [...Array(400)].map(() => ({ k: z(), day: z(), gain: r(), w: r(), u: .75 + .25 * r() })); })();

  // ---------- Modell ----------
  function model(X) {
    const { P, Z, done, today } = X, K = Z.koerper || {}, A = PLANER.age(Z), g = Z.g === 'm' || Z.g === 'w' ? Z.g : '', kg = X.kg || K.kg || null, cm = K.cm || null, ago = d => d ? diff(d, today) : 0;
    const own = (Z.laeufe || []).map(x => ({ d: x.d || '', km: +x.km, min: PLANER.zeit(x.zeit), voll: x.voll !== false })).filter(x => x.km && x.min && (!x.d || x.d <= today));
    const raced = done.filter(s => s.sport === 'race' && s.km && s.min && s.km < 43 && !own.some(o => o.d === s.d)).map(s => ({ d: s.d, km: s.km, min: s.min, voll: true, log: true, t: s.title }));
    let E = [...own, ...raced].map(x => ({ ...x, v: x.km * 1000 / x.min / 60 })), train = false;
    // Ausdauer k: Wie schnell das Tempo mit der Dauer sinkt. Persönlich nur aus voll gelaufenen Läufen deutlich verschiedener Länge
    const F = own.filter(x => x.voll && ago(x.d) < 550).map(x => ({ x: Math.log(x.min / 60), y: Math.log(x.km * 1000 / x.min / 60) })); let k = .06, sd = .025, mine = 0;
    if (F.length > 1 && Math.max(...F.map(p => p.x)) - Math.min(...F.map(p => p.x)) > .45) {
      const mx = F.reduce((a, p) => a + p.x, 0) / F.length, my = F.reduce((a, p) => a + p.y, 0) / F.length, sxx = F.reduce((a, p) => a + (p.x - mx) ** 2, 0), b = -F.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx;
      k = cap(b, .02, .25); mine = F.length; sd = F.length > 2 ? Math.max(.02, Math.sqrt(F.reduce((a, p) => a + (p.y - my + b * (p.x - mx)) ** 2, 0) / (F.length - 2) / sxx)) : .03; sd = Math.min(sd, .06);
    }
    // Ohne Rennen oder Test bleibt nur das Training der letzten acht Wochen, das ist eine Untergrenze
    if (!E.length) { E = done.filter(s => s.sport === 'run' && s.km >= 3 && s.min && diff(s.d, today) < 56).map(s => ({ d: s.d, km: s.km, min: s.min, v: s.km * 1000 / s.min / 60, voll: false })).filter(x => x.v > 1 && x.v < 7); train = !!E.length; }
    for (const e of E) e.v60 = e.v * (e.min / 60) ** k;
    const near = E.filter(e => ago(e.d) < 200), base = (near.length ? near : E).sort((a, b) => b.v60 - a.v60)[0], v60 = base?.v60 || null;
    const est = v60 ? COST(v60 * 60) / FRAC(60) : null, vo2 = K.vo2 || est, hrx = Math.max(0, ...done.map(s => s.hrmax || 0)), guess = A ? Math.round(208 - .7 * A) : null, hr = K.hrmax || (guess && hrx > guess ? hrx : guess);
    // Weg bis zum Hauptrennen: Training bringt 0 bis 0,25 % Tempo pro Woche, höchstens 5 %. Mit Gewichtsziel kommt die Abnahme dazu, 75 bis 100 % davon werden zu Tempo.
    const goal = P.races?.find(r => r.main || r.short === P.goal)?.d, to = [goal, P.end].find(d => d && d > today) || null, slim = !!P.corridor && !!kg && !PLANER.minor(Z);
    const f = (d, r) => { const w = Math.max(0, diff(today, d) / 7), a = 1 + r.gain * Math.min(.05, .0025 * w); if (!slim || !w) return a; const lo = X.corr(d, 'lo'), hi = X.corr(d, 'hi'), to = Math.min(kg, lo + (hi - lo) * r.w); return a * (kg / to) ** r.u; };
    const kOf = r => cap(k + sd * r.k, .02, .28), run = (km, d, form = true) => { const v = DRAW.map(r => time(km, v60 * (d ? f(d, r) : 1), kOf(r)) * (form ? 1 + .03 * r.day : 1)); return [q(v, .05), q(v, .5), q(v, .95)]; };
    return { X, P, Z, K, A, g, kg, cm, E, train, k, sd, mine, base, v60, est, vo2, hr, hrSure: !!K.hrmax, guess, to, goal, slim, f, run };
  }

  // Tempo auf dem Rad in m/s bei w Watt. Die Stirnfläche folgt aus Größe und Gewicht, cw 1,0 / 0,7 trifft bei 1,80 m und 75 kg die üblichen 0,34 m² (Oberlenker) und 0,24 m² (Aufliegen).
  const ride = (w, cm, kg, cw, up = 0) => { const area = .0293 * (cm / 100) ** .725 * kg ** .425 + .0604, F = v => v * ((kg + 10) * 9.81 * (.005 + up) + .6 * area * cw * v * v) / .975; let a = 0, b = 30; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; F(m) > w ? b = m : a = m; } return a; };

  // ---------- Ansicht ----------
  const link = '<div class="seg" role="group" aria-label="Ansicht"><a href="#fortschritt">Training</a><a href="#statistik" aria-current="page">Statistik</a></div>';
  function view(X) {
    const M = model(X), { A, g, kg, cm, K } = M, miss = [!g && 'Geschlecht', !A && 'Geburtsjahr', !cm && 'Größe', !kg && 'Gewicht', !(X.Z.laeufe || []).length && !M.E.some(e => e.log) && 'ein Rennen oder Testlauf'].filter(Boolean), D = X.dist, who = g === 'm' ? 'Männer' : 'Frauen', slow = Math.round(100 * (1 - 2 ** -M.k));
    const tile = (t, v, x) => `<div><dt>${t}</dt><dd>${v}</dd><p>${x}</p></div>`;
    const tiles = [
      tile('VO₂max', M.vo2 ? n1(M.vo2) : '–', M.vo2 ? `${K.vo2 ? 'laut Uhr' : M.train ? 'aus dem Training geschätzt' : 'aus deinen Läufen geschätzt'}${g && A >= 18 ? `, besser als ${rank(g, A, M.vo2)} % der ${who} ${A < 20 ? 'zwischen 20 und 29' : 'in deinem Alter'}` : ''}` : 'Braucht einen Lauf oder den Wert deiner Uhr.'),
      tile('Tempo für eine Stunde', M.v60 ? `${pace(M.v60)} <small>/km</small>` : '–', M.v60 ? (M.train ? 'Mindestens. Aus Trainingsläufen, im Rennen geht mehr.' : `aus ${n1(M.base.km)} km in ${clock(M.base.min)}${M.base.d ? ` vom ${dm(M.base.d)}` : ''}`) : 'Braucht einen Lauf ab 3 km.'),
      tile('Ausdauer', M.v60 ? `${slow} <small>%</small>` : '–', M.v60 ? `langsamer, wenn du doppelt so lange läufst${M.mine ? `, aus ${M.mine} Läufen` : '. Das ist der übliche Wert, für deinen brauche ich zwei verschieden lange Läufe'}` : 'Folgt aus zwei verschieden langen Läufen.'),
      tile('Maximalpuls', M.hr || '–', M.hr ? (M.hrSure ? 'gemessen' : M.hr > M.guess ? 'höchster Wert aus deinen Einträgen' : `nach Alter geschätzt, ± 10 Schläge`) : 'Braucht dein Geburtsjahr.')];
    const now = M.v60 && DIST.map(([km, t]) => [km, t, M.run(km), M.to && M.run(km, M.to)]), row = ([km, t, a, b]) => `<tr${km === D ? ' class="cur"' : ''}><td><b>${t}</b></td><td><b>${clock(a[1])}</b><small>${clock(a[0])}–${clock(a[2])}</small></td>${b ? `<td><b>${clock(b[1])}</b><small>${clock(b[0])}–${clock(b[2])}</small></td>` : ''}</tr>`;
    const zone = (t, a, b, p, r, x) => `<tr><td><b>${t}</b><small>${x}</small></td><td>${M.est ? (a === b ? pace(a) : `${pace(a)}–${pace(b)}`) : '–'}</td><td>${M.hr ? `${Math.round(M.hr * p)}–${Math.round(M.hr * r)}` : '–'}</td></tr>`, E = M.est && [.62, .74, .95, 1].map(p => speedAt(M.est * p));
    const S = kg && cm ? bsa(cm, kg) : null, easy = E ? E[1] : null, watts = K.ftp ? [[.65, 'Locker'], [.76, 'Mitteldistanz'], [.88, 'Olympische Distanz'], [1, 'Eine Stunde voll']].map(([p, t]) => [Math.round(K.ftp * p), t]) : [100, 150, 200, 250].map(w => [w, '']);
    return `<section>${link}${miss.length ? `<div class="card"><p>Für die volle Statistik ${miss.length === 1 ? 'fehlt' : 'fehlen'} noch: ${miss.join(', ')}.</p><div class="acts" style="margin-top:12px"><button class="main" data-p="werte">Werte eintragen</button></div></div>` : ''}<dl class="nums"${miss.length ? ' style="margin-top:26px"' : ''}>${tiles.join('')}</dl></section>
    ${now ? `<section><h2>Prognose</h2><p class="sub">${M.train ? 'Aus Trainingsläufen gerechnet, deshalb eher zu langsam. ' : ''}Klein steht die Spanne, in der 90 % der Rechnungen liegen.${M.to ? ` Rechts steht, was drin ist, wenn Training${M.slim ? ' und Gewicht' : ''} nach Plan laufen.` : ''}</p><table class="tab st"><thead><tr><th></th><th>Heute</th>${M.to ? `<th>Am ${dm(M.to)}${M.to === M.goal ? ', Hauptziel' : ''}</th>` : ''}</tr></thead><tbody>${now.map(row).join('')}</tbody></table>
      ${M.to ? `<div class="why" style="margin-top:22px" role="group" aria-label="Strecke">${DIST.map(([km, t]) => `<button data-sd="${km}" aria-pressed="${km === D}">${t}</button>`).join('')}</div><svg class="chart" data-c="sFan" height="250" role="img" aria-label="Prognose für ${DIST.find(d => d[0] === D)[1]} bis zum ${dm(M.to)}"></svg><p class="sub">Punkte sind deine Läufe, umgerechnet auf ${DIST.find(d => d[0] === D)[1]}. Der Fächer rechnet ${M.slim ? 'mit Training und deinem Gewichtsziel' : 'nur mit Training, 0 bis 0,25 % schneller pro Woche'}.</p>` : ''}</section>
    <section><h2>Tempo gegen Dauer</h2><p class="sub">Je länger, desto langsamer. Die Linie ist dein Verlauf${M.mine ? '' : ' mit dem üblichen Abfall'}, gefüllte Punkte sind voll gelaufen.</p><svg class="chart" data-c="sK" height="260" role="img" aria-label="Lauftempo über der Renndauer"></svg></section>` : ''}
    ${g && A && M.vo2 && A >= 18 ? `<section><h2>VO₂max im Vergleich</h2><p class="sub">${who} nach Alter. Im hellen Band liegen 80 von 100, im dunklen die mittleren 40, die Linie ist die Mitte.${A < 20 ? ' Unter 20 gibt es keine Vergleichswerte, dein Punkt steht deshalb am Rand.' : ''}</p><svg class="chart" data-c="sVo2" height="250" role="img" aria-label="VO2max im Vergleich zu ${who}n nach Alter"></svg></section>` : ''}
    ${E || M.hr ? `<section><h2>Trainingsbereiche</h2><table class="tab st"><thead><tr><th></th><th>min/km</th><th>Puls</th></tr></thead><tbody>${zone('Locker', E?.[0], E?.[1], .65, .79, 'der größte Teil des Trainings')}${zone('Schwelle', M.v60, M.v60, .88, .92, 'hart, aber gleichmäßig')}${zone('Intervalle', E?.[2], E?.[3], .95, 1, '3 bis 5 Minuten, dann Pause')}</tbody></table><p class="sub">Grobe Richtwerte. Beim lockeren Laufen zählt, dass du dich unterhalten kannst.</p></section>` : ''}
    ${S && X.bike ? `<section><h2>Watt und Tempo auf dem Rad</h2><p class="sub">Für ${n(cm)} cm und ${n1(kg)} kg, Rennrad, ohne Wind (km/h).${K.ftp ? ` Deine ${n(K.ftp)} Watt sind ${n1(K.ftp / kg)} Watt pro Kilo.` : ''}</p><table class="tab st"><thead><tr><th>Watt</th><th>Oberlenker</th><th>Aufliegen</th><th>5 % Berg</th></tr></thead><tbody>${watts.map(([w, t]) => `<tr><td><b>${w}</b>${t ? `<small>${t}</small>` : ''}</td><td>${n1(3.6 * ride(w, cm, kg, 1))}</td><td>${n1(3.6 * ride(w, cm, kg, .7))}</td><td>${n1(3.6 * ride(w, cm, kg, 1, .05))}</td></tr>`).join('')}</tbody></table></section>` : ''}
    ${S ? `<section><h2>Laufen bei Hitze</h2><p>${easy ? `Bei lockerem Tempo (${pace(easy)}/km) gibt dein Körper rund <b>${n(Math.round(3.26 * kg * easy / 10) * 10)} Watt</b> Wärme ab. ` : ''}Dafür hast du ${n((S[0] + S[1]) / 2, 2)} m² Haut, das sind <b>${n((S[0] + S[1]) / 2 / kg * 1e4)} cm² pro Kilo</b>. Zum Vergleich: Bei 1,75 m und 70 kg sind es ${n((bsa(175, 70)[0] + bsa(175, 70)[1]) / 2 / 70 * 1e4)}. ${(S[0] + S[1]) / 2 / kg * 1e4 < 245 ? 'Du heizt dich also schneller auf und solltest bei Hitze früher langsamer machen.' : 'Du kühlst also ähnlich gut oder besser.'}</p></section>` : ''}
    ${M.slim && S && M.v60 ? `<section><h2>Was ein Kilo ausmacht</h2><p class="sub">Gleiche Fitness, anderes Gewicht. Schieb den Regler.</p><input type="range" id="s-kg" min="${Math.ceil(Math.max(20 * (cm / 100) ** 2, kg - 40))}" max="${Math.ceil(kg)}" step="1" value="${Math.round(X.W || kg)}" aria-label="Gewicht im Szenario"><div id="s-out">${scene(M, Math.round(X.W || kg))}</div></section>` : ''}
    <section><details class="fold prose" data-o="s-how"${X.open ? ' open' : ''}><summary>So rechnet die App</summary><ul>
      <li><b>Tempo und Prognose:</b> Das Tempo sinkt mit der Dauer nach dem Potenzgesetz von Riegel. Üblich ist ein Exponent von 0,06, mit zwei voll gelaufenen Läufen verschiedener Länge nimmt die App deinen eigenen${M.mine ? ` (${n(M.k, 3)} ± ${n(M.sd, 3)})` : ''}.</li>
      <li><b>Spanne:</b> 400 Durchgänge mit Zufallswerten für Ausdauer und Tagesform (± 3 %). Bis zum Rennen kommen 0 bis 0,25 % Tempo pro Woche dazu, höchstens 5 %. Das ist eine Annahme, keine Messung.${M.slim ? ' Vom Gewichtsverlust werden 75 bis 100 % zu Tempo, weil auch Muskeln mitgehen.' : ''}</li>
      <li><b>VO₂max:</b> aus dem Lauftempo nach Daniels und Gilbert. Uhren rechnen anders und liegen oft höher. Vergleichswerte aus dem FRIEND-Register (Kaminsky 2022), Laufband, USA.</li>
      <li><b>Maximalpuls:</b> 208 minus 0,7 mal Alter (Tanaka 2001). Einzelne liegen leicht zehn Schläge daneben, ein gemessener Wert ist immer besser.</li>
      <li><b>Rad und Hitze:</b> Stirnfläche nach Bassett, Haut nach Du Bois und Mosteller, 3,26 Joule Wärme pro Kilo und Meter beim Laufen. Rad mit Gepäck 10 kg.</li>
      <li>Alles ist Einordnung und kein ärztlicher Rat.</li></ul></details><div class="acts" style="margin-top:14px"><button data-p="werte">Werte ändern</button></div></section>`;
  }
  // Szenario: Tempo wächst im selben Maß, wie das Gewicht sinkt, abzüglich 0 bis 25 %
  function scene(M, w) {
    if (Math.abs(w - M.kg) < .5) w = M.kg; const { kg, cm, v60, k } = M, f = (kg / w) ** .875, s = x => { const b = bsa(cm, x); return (b[0] + b[1]) / 2 / x * 1e4; }, d = (a, b, u, k = 0) => Math.abs(a - b) < .5 * 10 ** -k ? 'wie heute' : `${a > b ? '+' : '−'}${n(Math.abs(a - b), k)} ${u}`, h0 = time(21.0975, v60, k), h1 = time(21.0975, v60 * f, k), T10 = time(10, v60 * f, k), v = speedAt(M.est * .74);
    return `<p class="big">${n(w)} kg</p><dl class="nums"><div><dt>Halbmarathon</dt><dd>${hm(h1)} <small>h</small></dd><p>${Math.abs(h0 - h1) < .5 ? 'wie heute' : `${n(h0 - h1)} Minuten schneller`}</p></div><div><dt>10 km</dt><dd>${clock(T10)}</dd><p>${Math.abs(time(10, v60, k) - T10) < .5 ? 'wie heute' : `${n(time(10, v60, k) - T10)} Minuten schneller`}</p></div>
      <div><dt>Wärme beim Laufen</dt><dd>${n(3.26 * w * v)} <small>W</small></dd><p>${d(3.26 * w * v, 3.26 * kg * v, 'W')}, gleiches Tempo</p></div><div><dt>Haut pro Kilo</dt><dd>${n(s(w))} <small>cm²</small></dd><p>${d(s(w), s(kg), 'cm²')}</p></div></dl>`;
  }

  // ---------- Kurs auf das Hauptrennen, wenn der Plan keine eigene Schätzung mitbringt ----------
  function course(X) {
    const M = model(X), E = X.P.course, [sw, bk, rn] = E.dist, D = X.done.filter(s => diff(s.d, X.today) <= 70), avg = a => { a = a.slice(-3); return a.length ? a.reduce((x, y) => x + y) / a.length : null; }, multi = [sw, bk, rn].filter(Boolean).length > 1, R = [];
    if (sw) { const v = avg(D.filter(s => s.crawl >= Math.min(200, sw * 500) && s.cmin).map(s => s.cmin * (sw * 1000 / s.crawl) ** 1.06)); R.push(['swim', 'Schwimmen', sw, v, v ? 'aus deinen Kraulzeiten' : `Trag Kraul am Stück mit Zeit ein, ab ${Math.min(200, sw * 500)} m.`]); }
    if (bk) { const v = avg(D.filter(s => s.sport === 'bike' && s.km >= Math.min(20, bk * .7) && s.min).map(s => bk * s.min / s.km)), p = !v && M.K.ftp && M.kg && M.cm ? bk * 1000 / ride(M.K.ftp * (bk < 30 ? .9 : bk < 60 ? .87 : bk < 120 ? .76 : .68), M.cm, M.kg, 1) / 60 * 1.05 : null; R.push(['bike', 'Rad', bk, v || p, v ? 'aus deinen letzten Fahrten' : p ? 'aus deinen Watt, flache Strecke' : `Trag Fahrten ab ${n(Math.min(20, bk * .7))} km mit Dauer ein.`]); }
    if (rn) { const f = multi ? (rn < 7 ? 1.05 : rn < 30 ? 1.1 : 1.15) : 1, v = M.v60 ? time(rn, M.v60, M.k) * f : null; R.push(['run', 'Lauf', rn, v, v ? (M.train ? 'aus Trainingsläufen, eher zu langsam' : 'aus deinen Läufen') + (f > 1 ? ', müde vom Rad gerechnet' : '') : 'Trag einen Lauf mit Zeit ein.']); }
    const all = R.every(r => r[3]), sum = R.reduce((a, r) => a + (r[3] || 0), 0) + E.t1 + E.t2, left = diff(X.today, E.d), day = !multi && rn && M.v60 && left > 0 ? M.run(rn, E.d) : null, f = m => m < 60 ? ms(m * 60) : hm(m), gap = all && E.goal ? (day ? day[1] : sum) - E.goal : null;
    return `<section class="est"><h2>Kurs auf ${esc(E.name)}</h2><p class="sub">${left > 0 ? `Noch ${left} ${left === 1 ? 'Tag' : 'Tage'}. ` : ''}Gerechnet aus deinen Einträgen, Stand heute.</p>${all ? `<p class="big"><b>${f(sum)}</b> ${sum < 60 ? 'Minuten' : 'Stunden'}</p>` : ''}
      ${day ? `<p>Am Renntag wahrscheinlich ${f(day[1])}, zwischen ${f(day[0])} und ${f(day[2])}.</p>` : ''}${E.goal ? `<p class="goal"><b>Dein Ziel: ${esc(E.zeit)}.</b> ${gap === null ? '' : gap > 1 ? `Bis dahin fehlen noch ${gap < 60 ? `${Math.round(gap)} Minuten` : `${hm(gap)} h`}.` : 'Das passt zu deinem Stand.'}</p>` : ''}
      <table class="tab st"><tbody>${R.map(([s, t, km, v, x]) => `<tr><td><b style="color:var(--${s})">${t}</b><small>${km.toLocaleString('de-DE')} km</small></td><td><b>${v ? f(v) : '–'}</b></td><td style="white-space:normal">${x}</td></tr>`).join('')}</tbody></table>${E.t1 + E.t2 ? `<p class="sub">Dazu kommen ${E.t1 + E.t2} Minuten für die Wechsel.</p>` : ''}</section>`;
  }

  // ---------- Diagramme ----------
  const grid = (L, Y, W, x0, f) => L.map(v => `<line x1="${x0}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="0" y="${Y(v) + 4}">${f(v)}</text>`).join(''), area = (p, r, c, o) => `<path d="M${p.join('L')}L${r.reverse().join('L')}Z" fill="${c}" opacity="${o}"/>`;
  const step = (span, k) => [1 / 12, 1 / 6, .25, .5, 1, 2, 5, 10, 15, 20, 30, 60, 120].find(s => span / s <= k) || 120, ticks = (a, b, s) => { const o = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + 1e-9; v += s) o.push(v); return o; };
  const charts = X => ({
    // Zeit für die gewählte Strecke bis zum Hauptrennen
    sFan(W, H) {
      const M = model(X), t = X.today, P0 = M.E.filter(e => e.d && diff(e.d, t) < 366 && !M.train), a = [plus(t, -28), ...P0.map(e => e.d)].sort()[0], b = M.to, x0 = 46, Xp = d => x0 + (W - x0 - 8) * diff(a, d) / diff(a, b), days = []; for (let d = t; d < b; d = plus(d, Math.max(7, Math.ceil(diff(t, b) / 24)))) days.push(d); days.push(b);
      const F = days.map(d => [d, ...M.run(X.dist, d, false)]), pts = P0.map(e => ({ ...e, y: time(X.dist, e.v60, M.k) })), all = [...F.flatMap(f => f.slice(1)), ...pts.map(p => p.y)], pad = (Math.max(...all) - Math.min(...all)) * .08 + .2, lo = Math.min(...all) - pad, hi = Math.max(...all) + pad, Y = v => 30 + (H - 56) * (v - lo) / (hi - lo), s = step(hi - lo, 5);
      let o = grid(ticks(lo, hi, s), Y, W, x0, v => hi > 90 ? hm(v) : ms(v * 60)); o += area(F.map(f => `${Xp(f[0])},${Y(f[1])}`), F.map(f => `${Xp(f[0])},${Y(f[3])}`), 'var(--run)', .22) + `<polyline points="${F.map(f => `${Xp(f[0])},${Y(f[2])}`).join(' ')}" fill="none" stroke="var(--run)" stroke-width="3"/>`;
      o += (X.P.races || []).filter(r => r.d > t && r.d <= b).map(r => `<line x1="${Xp(r.d)}" x2="${Xp(r.d)}" y1="24" y2="${H - 26}" stroke="var(--mute)" stroke-dasharray="2 4"/>`).join('') + `<line x1="${Xp(t)}" x2="${Xp(t)}" y1="24" y2="${H - 26}" stroke="var(--hot)" stroke-width="2"/><text x="${Xp(t)}" y="16" text-anchor="${Xp(t) < 70 ? 'start' : 'middle'}">heute</text>`;
      o += pts.map(p => `<circle cx="${Xp(p.d)}" cy="${Y(p.y)}" r="5.5" fill="${p.voll ? 'var(--run)' : 'var(--bg)'}" stroke="var(--run)" stroke-width="2.5"><title>${n1(p.km)} km in ${clock(p.min)}, ${dm(p.d)}</title></circle>`).join(''); const e = F.at(-1); o += `<circle cx="${Xp(b)}" cy="${Y(e[2])}" r="6" fill="var(--run)"/><text class="big" x="${Xp(b) - 6}" y="${Y(e[2]) - 12}" text-anchor="end">${hm(e[2]).startsWith('0') ? ms(e[2] * 60) : hm(e[2])}</text>`;
      return o + `<text x="${x0}" y="${H - 6}">${dm(a)}</text><text x="${W}" y="${H - 6}" text-anchor="end">${dm(b)}</text>`;
    },
    // Tempo über der Dauer, logarithmische Zeitachse
    sK(W, H) {
      const M = model(X), a = 10, b = Math.max(240, ...M.E.map(e => e.min * 1.1)), x0 = 46, Xp = m => x0 + (W - x0 - 10) * Math.log(cap(m, a, b) / a) / Math.log(b / a), T = [...Array(41)].map((_, i) => a * (b / a) ** (i / 40)), v = (m, k) => 1000 / (M.v60 * (m / 60) ** -k) / 60, L = T.map(m => v(m, Math.max(.01, M.k - 1.6 * M.sd))), U = T.map(m => v(m, M.k + 1.6 * M.sd)), E = M.E.slice(0, 40).map(e => ({ ...e, p: 1000 / e.v / 60 }));
      const all = [...L, ...U, ...E.map(e => e.p)], lo = Math.min(...all) - .1, hi = Math.max(...all) + .1, Y = p => 14 + (H - 44) * (p - lo) / (hi - lo); let o = grid(ticks(lo, hi, step(hi - lo, 6)), Y, W, x0, p => ms(p * 60));
      o += area(T.map((m, i) => `${Xp(m)},${Y(L[i])}`), T.map((m, i) => `${Xp(m)},${Y(U[i])}`), 'var(--run)', .2) + `<polyline points="${T.map(m => `${Xp(m)},${Y(v(m, M.k))}`).join(' ')}" fill="none" stroke="var(--run)" stroke-width="3"/>`;
      o += E.map(e => `<circle cx="${Xp(e.min)}" cy="${Y(e.p)}" r="6" fill="${e.voll ? 'var(--run)' : 'var(--bg)'}" stroke="var(--run)" stroke-width="2.5"><title>${n1(e.km)} km in ${clock(e.min)}${e.d ? `, ${dm(e.d)}` : ''}</title></circle>`).join('');
      let last = -99; if (!M.train) for (const e of [...E].sort((p, r) => p.min - r.min)) { const x = Xp(e.min); if (x - last < 52) continue; last = x; o += `<text class="big" x="${Math.min(x, W - 24)}" y="${Y(e.p) - 13}" text-anchor="middle">${n1(e.km)} km</text>`; }
      return o + [15, 30, 60, 120, 240, 360].filter(m => m <= b).map(m => `<text x="${Xp(m)}" y="${H - 6}" text-anchor="middle">${m < 60 ? `${m} min` : `${m / 60} h`}</text>`).join('');
    },
    // Eigener Wert gegen Perzentile nach Alter
    sVo2(W, H) {
      const M = model(X), g = M.g, x0 = 30, Xp = y => x0 + (W - x0 - 34) * (cap(y, 20, 85) - 20) / 65, S = [...Array(14)].map((_, i) => 20 + 5 * i), lo = Math.min(10, M.vo2 - 3), hi = Math.max(62, M.vo2 + 4), Y = v => 12 + (H - 40) * (hi - v) / (hi - lo), line = i => S.map(y => `${Xp(y)},${Y(normAt(g, i, y))}`);
      let o = grid(ticks(lo, hi, 10), Y, W, x0, v => v); o += area(line(8), line(0), 'var(--swim)', .16) + area(line(6), line(2), 'var(--swim)', .28) + `<polyline points="${line(4).join(' ')}" fill="none" stroke="var(--swim)" stroke-width="2.5"/>` + [[8, '90'], [4, '50'], [0, '10']].map(([i, t]) => `<text x="${Xp(85) + 5}" y="${Y(normAt(g, i, 85)) + (i === 8 ? -1 : i ? 4 : 10)}">${t} %</text>`).join('');
      const x = Xp(M.A), y = Y(M.vo2), r = x > W - 90; return o + `<circle cx="${x}" cy="${y}" r="8" fill="var(--hot)" stroke="var(--bg)" stroke-width="3"/><text class="big" x="${x + (r ? -13 : 13)}" y="${y - 7}" text-anchor="${r ? 'end' : 'start'}">Du, ${n1(M.vo2)}</text>` + [20, 30, 40, 50, 60, 70, 80].map(a => `<text x="${Xp(a)}" y="${H - 6}" text-anchor="middle">${a}</text>`).join('');
    }
  });
  window.STAT = { model, view, scene, course, charts, time, rank, ride, best: X => { const M = model(X), m = Math.max(0, ...M.E.map(e => e.km)); return m > 15 ? 21.0975 : 10; } };
}
