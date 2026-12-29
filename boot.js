// Start der App: Anmeldung, Plan laden, Konto-Fenster. Die eigentliche App (app.js) startet erst, wenn der Plan da ist.
{
  const T = window.STORE, st = T.st, $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const today = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const dm = s => { const m = /^\d{4}-(\d\d)-(\d\d)/.exec(s || ''); return m ? `${+m[2]}.${+m[1]}.` : ''; };
  const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  let started = false, prompt = null, msg = '', file = null, reload = false, fresh = false;

  const loginForm = `<form id="login" class="login"><label>E-Mail<input id="l-mail" name="email" type="email" autocomplete="username" required></label><label>Passwort<input id="l-pw" name="password" type="password" autocomplete="current-password" required></label><button class="main">Anmelden</button><div id="lerr" role="alert"></div></form><p class="sub">Kein Konto oder Passwort vergessen? Melde dich bei der Person, von der du den Link hast.</p>`;

  // ---------- Statusknopf ----------
  function label() {
    if (!st.auth) return ['warn', 'Neu anmelden'];
    if (st.failed) return ['bad', `${st.failed} abgelehnt`];
    if (st.pending) return ['warn', st.error ? pl(st.pending, 'Eintrag wartet', 'Einträge warten') : 'Überträgt …'];
    if (st.error) return ['', st.error === 'offline' ? 'Offline' : 'Server nicht erreichbar'];
    return st.last ? ['ok', 'Gespeichert'] : ['', 'Lädt …'];
  }
  function sentence() {
    const w = st.pending ? `${pl(st.pending, 'Eintrag liegt', 'Einträge liegen')} sicher auf diesem Gerät und ${st.pending === 1 ? 'geht' : 'gehen'} raus, sobald es wieder klappt. ` : '';
    if (!st.auth) return w + 'Deine Anmeldung ist abgelaufen. Du kannst weiter eintragen, abgeglichen wird erst nach dem Anmelden.';
    if (st.failed) return `${pl(st.failed, 'Eintrag wurde', 'Einträge wurden')} vom Server abgelehnt. ${st.failed === 1 ? 'Er bleibt' : 'Sie bleiben'} auf diesem Gerät. Exportiere zur Sicherheit als JSON.`;
    if (st.error === 'offline') return (w || 'Alles übertragen. ') + 'Gerade ist kein Netz da, eintragen geht trotzdem.';
    if (st.error) return w + `Der Server antwortet nicht (${st.error === 'server' ? 'keine Verbindung' : st.error}). Eintragen geht trotzdem. Bleibt das länger so, ist die Datenbank vielleicht im Ruhezustand. Aufwecken kann sie, wer die App betreibt, im Supabase-Dashboard.`;
    return w || (st.last ? `Alles übertragen, zuletzt um ${new Date(st.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.` : 'Der erste Abgleich läuft.');
  }
  function paint() {
    const b = $('#acct'), [c, t] = label(); b.hidden = !T.ready; b.className = c; b.textContent = t; b.setAttribute('aria-label', `${t}. Daten und Konto`);
    const s = $('#k-s'); if (s) s.textContent = sentence();
    const old = T.lastExport, days = old ? Math.round((new Date(today()) - new Date(old)) / 864e5) : null;
    $('#note').innerHTML = (st.notes.length ? `<p><b>Zwei Fassungen</b> (${st.notes.map(x => esc([x.title, dm(x.d)].filter(Boolean).join(', '))).join('; ')}): Es gilt die spätere Eingabe, die andere steht im Verlauf und im JSON-Export. <button class="text" data-k="seen">Verstanden</button></p>` : '')
      + (fresh ? '<p>Es gibt eine neue Version der App. <button class="main" data-k="reload">Jetzt laden</button></p>' : reload ? '<p>Plan oder Ziele wurden auf einem anderen Gerät geändert. <button class="text" data-k="reload">Neu laden</button></p>' : '')
      + (started && st.last && !st.error && days !== null && days > 30 ? `<p>Dein letzter Export ist ${days} Tage her. Eine andere Sicherung gibt es nicht. <button class="text" data-k="open">Exportieren</button></p>` : '');
  }

  // ---------- Fenster „Daten und Konto“ ----------
  const iOS = /iP(hone|ad|od)/.test(navigator.userAgent), alone = matchMedia('(display-mode:standalone)').matches || navigator.standalone;
  function konto() {
    const old = T.lastExport;
    $('#konto').innerHTML = `<div class="k"><h3 id="kt">Daten und Konto</h3><p id="k-s">${esc(sentence())}</p>${st.auth ? '' : loginForm}
      <div class="acts"><button data-k="sync">Jetzt abgleichen</button></div>
      ${T.asked || T.plan ? `<h4>Plan und Ziele</h4><p class="sub">Ziele, Rennen und Werte für die Statistik eintragen oder einen neuen Abschnitt von einer KI schreiben lassen.</p>
      <div class="acts"><button type="button" data-p="goals">Ziele und Werte</button><button type="button" data-p="next">Plan mit KI</button>${T.plan ? '<button type="button" data-p="old">Frühere Pläne</button>' : ''}</div>` : ''}
      <h4>Sicherung</h4><p class="sub">JSON enthält alles samt Plan und Verlauf und lässt sich wieder einlesen. CSV ist für Excel. ${old ? `Letzter Export am ${dm(old)}` : 'Noch nichts exportiert.'}</p>
      <div class="acts"><button data-k="json">JSON exportieren</button><button data-k="csv">CSV exportieren</button><button data-k="pick">Sicherung einlesen</button></div><input id="k-f" type="file" accept=".json,.txt,application/json,text/plain" hidden>
      <div id="k-m" role="status">${msg}</div>
      ${alone ? '' : `<h4>Auf den Startbildschirm</h4>${prompt ? '<div class="acts"><button data-k="install">Hinzufügen</button></div>' : `<p class="sub">${iOS ? 'In Safari auf „Teilen“ tippen, dann „Zum Home-Bildschirm“.' : 'Im Browsermenü „Zum Startbildschirm hinzufügen“ oder „App installieren“ wählen.'}</p>`}`}
      ${st.auth ? `<details id="k-p"><summary>Passwort ändern</summary><form id="newpw" class="login"><input type="email" name="email" autocomplete="username" readonly hidden><label>Neues Passwort<input name="a" type="password" autocomplete="new-password"></label><label>Noch einmal<input name="b" type="password" autocomplete="new-password"></label><button>Passwort speichern</button><div id="perr" role="alert"></div></form></details>` : ''}
      <details><summary>Wer sieht meine Daten?</summary><p class="sub">Andere Nutzer sehen nichts von dir. Wer die App betreibt, kommt technisch an die Datenbank heran. Tracker oder Werbung gibt es nicht. Willst du aufhören, exportierst du hier alles und lässt dein Konto löschen, dann ist auch der Verlauf weg.</p></details>
      <div class="acts end"><button data-k="close" class="main">Schließen</button><button data-k="out" class="text">Abmelden</button></div></div>`;
    if (!$('#konto').open) $('#konto').showModal();
    T.email().then(m => { const i = $('#newpw [name=email]'); if (i) i.value = m; }).catch(() => { });
  }
  const say = h => { msg = h; const e = $('#k-m'); if (e) e.innerHTML = h; };

  async function give(name, type, text) {
    const f = new File([text], name, { type });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
  }
  const KN = { sessions: 'Einheiten', days: 'Tageswerte', checks: 'Haken', moves: 'Verschiebungen' };
  async function takeFile(f, withPlan) {
    say('Wird eingelesen …');
    try {
      const n = await T.importFile(f, withPlan); if (st.pending) { say(`${pl(n, 'Eintrag', 'Einträge')} eingelesen, aber noch nicht alles übertragen. ${esc(sentence())}`); return; }
      const v = await T.verify(f);
      say(`<p><b>${n} von ${v.file} Einträgen eingelesen${n < v.file ? ', die übrigen gab es hier schon gleich oder neuer' : ''}.</b></p><table class="tab"><thead><tr><th></th><th>Datei</th><th>Server</th></tr></thead><tbody>${Object.entries(v.count).map(([k, [a, b]]) => `<tr><td>${KN[k]}</td><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table><p>${v.diff.length ? `Abweichend: ${esc(v.diff.slice(0, 8).join(', '))}${v.diff.length > 8 ? ' …' : ''}.` : 'Alle Einträge der Datei stehen genau so auf dem Server.'}${withPlan && v.plan !== null ? (v.plan ? ' Der Plan auch.' : ' Der Plan weicht ab.') : ''}</p>`);
    } catch (e) { say(`<p class="err">${esc(e.message)} Was eingelesen wurde, liegt auf diesem Gerät und wird später übertragen.</p>`); }
  }

  document.addEventListener('click', async e => {
    if (e.target.closest('#acct')) { msg = ''; konto(); return; }
    const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
    if (k === 'close') $('#konto').close();
    else if (k === 'open') { msg = ''; konto(); }
    else if (k === 'reload') location.reload();
    else if (k === 'seen') { T.seen(); }
    else if (k === 'sync') { await T.sync(); paint(); }
    else if (k === 'json' || k === 'csv') {
      const x = k === 'json' ? await T.exportAll() : null, ok = k === 'json' ? await give(`training_${today()}.json`, 'application/json', JSON.stringify(x, null, 1)) : await give(`training_${today()}.csv`, 'text/csv', T.csv());
      if (ok) { if (k === 'json') await window.DB.doc('checks/export').set({ d: today() }); say(`<p>Exportiert.${x && !x.history ? ' Ohne Verlauf, weil gerade keine Verbindung besteht.' : ''}</p>`); }
    }
    else if (k === 'pick') $('#k-f').click();
    else if (k === 'plan' || k === 'noplan') { const f = file; file = null; await takeFile(f, k === 'plan'); }
    else if (k === 'install') { prompt?.prompt(); prompt = null; }
    else if (k === 'out') { say('Letzter Abgleich …'); try { await T.signOut(); PLANER.clear(); location.reload(); } catch (x) { say(`<p class="err">${esc(x.message)}</p>`); } }
  });
  document.addEventListener('change', async e => {
    if (e.target.id !== 'k-f' || !e.target.files[0]) return;
    const text = await e.target.files[0].text(); e.target.value = ''; if (!/"trainingswoche-1"/.test(text) && PLANER.read(text).plan) { $('#konto').close(); PLANER.shared(text); return; }
    try { const f = T.parse(text); if (f.documents?.plan && T.plan) { file = f; say(`<p>Die Datei enthält auch einen Plan (${esc(f.documents.plan.stand || 'ohne Datum')}). Soll er den jetzigen ersetzen? Der alte bleibt im Verlauf.</p><div class="acts"><button data-k="plan">Plan ersetzen</button><button data-k="noplan">Nur Einträge</button></div>`); } else await takeFile(f, true); }
    catch (x) { say(`<p class="err">${esc(x instanceof SyntaxError ? 'Die Datei ist kein gültiges JSON.' : x.message)}</p>`); }
  });
  document.addEventListener('submit', async e => {
    if (e.target.id === 'newpw') {
      e.preventDefault(); const f = e.target, b = f.querySelector('button'), err = $('#perr'), a = f.elements.a.value; err.className = 'err';
      if (a.length < 10) { err.textContent = 'Nimm mindestens zehn Zeichen.'; return; } if (a !== f.elements.b.value) { err.textContent = 'Die beiden Eingaben sind nicht gleich.'; return; }
      b.disabled = true; err.textContent = ''; try { await T.setPassword(a); f.elements.a.value = f.elements.b.value = ''; err.className = ''; err.textContent = 'Geändert. Auf anderen Geräten meldest du dich mit dem neuen Passwort an.'; } catch (x) { err.textContent = x.message; } b.disabled = false; return;
    }
    if (e.target.id !== 'login') return; e.preventDefault(); const f = e.target, b = f.querySelector('button'), err = $('#lerr'), v = Object.fromEntries(new FormData(f)); err.textContent = ''; b.disabled = true; b.textContent = 'Moment …';
    try { await T.signIn(v.email.trim(), v.password); f.reset(); if ($('#konto').open) konto(); go(); } catch (x) { err.textContent = x.message; }
    b.disabled = false; b.textContent = 'Anmelden';
  });
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; });

  // ---------- Ablauf ----------
  function login() { $('#view').innerHTML = `<section class="start"><h2>Anmelden</h2>${CONFIG.url ? loginForm : '<p class="sub">Die Datenbank ist noch nicht eingetragen (config.js).</p>'}</section>`; }
  function empty() { if (T.asked) PLANER.welcome($('#view')); else $('#view').innerHTML = '<section class="start"><h2>Plan wird geladen …</h2><p class="sub">Beim ersten Mal braucht die App Netz.</p></section>'; }
  function go() {
    if (started) return; if (!T.ready) return login(); if (!T.plan) { empty(); if (T.asked) incoming(); return; }
    started = true; window.PLAN = PLANER.merge(T.plan.body, T.profile); document.querySelector('nav').hidden = false;
    const s = document.createElement('script'); s.src = 'app.js'; s.onerror = () => { $('#state').textContent = 'Die App konnte nicht geladen werden. Lade die Seite neu.'; }; s.onload = incoming; document.body.append(s);
  }
  // Aus einer anderen App geteilt: Dateien der Uhr gehen in die App, Text ist die Antwort der KI
  async function incoming() {
    if (!/[?&]geteilt/.test(location.search)) return; history.replaceState(null, '', location.pathname + location.hash); const c = await caches.open('geteilt'), F = []; let text = '';
    for (const k of await c.keys()) { const r = await c.match(k); if (k.url.endsWith('/text')) text = await r.text(); else F.push(new File([await r.blob()], decodeURIComponent(r.headers.get('x-name') || 'Datei'))); await c.delete(k); }
    if (F[0] && /\.(json|txt)$/i.test(F[0].name)) text = await F[0].text(); if (text) PLANER.shared(text); else if (F.length) window.APP?.files(F);
  }
  T.onStatus(() => { paint(); if (!started && T.ready) go(); });
  T.onPlan(() => { if (started) { reload = true; paint(); } else go(); }); T.onProfile(() => { if (started) { reload = true; paint(); } else go(); });
  (async () => {
    try { await T.resume(); } catch (e) { $('#state').textContent = 'Der Speicher auf diesem Gerät ist nicht erreichbar. Schließ andere Fenster der App und lade neu.'; return; }
    go(); T.sync();
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      // Übernimmt eine neue Version im Hintergrund, zeigt die offene Seite noch die alte: dann den Knopf „Jetzt laden“ anbieten. Gesucht wird beim Start und bei jeder Rückkehr zur App.
      const sw = navigator.serviceWorker; let had = !!sw.controller; sw.addEventListener('controllerchange', () => { if (had) { fresh = true; paint(); } had = true; });
      sw.register('sw.js').then(r => { document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => { }); }); }).catch(() => { });
    }
  })();
}
