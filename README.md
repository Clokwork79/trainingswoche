# Trainingswoche

Persönliche Trainings-App als statische Seite. Der Code hier ist nur die leere Hülle: Plan und Einträge liegen in einer Supabase-Datenbank und sind nur nach dem Login lesbar.

- `store.js` speichert jede Eingabe zuerst auf dem Gerät und gleicht sie dann ab. `boot.js` regelt Anmeldung, Export und Import, `app.js` die Ansichten, `sw.js` den Start ohne Netz.
- `planer.js` nimmt Ziele auf, baut daraus einen Prompt für eine beliebige KI und liest deren Antwort als Plan ein (Format `trainingsplan-1`, Aufbau steht im Prompt und oben in der Datei). Die App selbst spricht mit keiner KI. Wer keinen Plan will, startet ohne (`leer: true`) und trägt nur ein.
- `rad.html` ist eine eigene Seite fürs Training auf dem Indoor-Rad: Leistung und Puls per Bluetooth, dazu Video. Sie steht für sich, ihre Daten bleiben im Browser des Geräts. Bluetooth geht in Chrome auf Android und am PC, auf iPad und iPhone nur mit der App Bluefy.
- `uhr.js` liest Einheiten aus FIT, TCX, GPX und ZIP, nur auf dem Gerät. `statistik.js` rechnet VO₂max, Prognosen und Trainingsbereiche aus Alter, Geschlecht, Größe, Gewicht und gelaufenen Zeiten.
- `supabase/schema.sql` legt Tabellen, Zugriffsregeln und Verlauf an.
- `config.js` enthält nur die Projektadresse und den öffentlichen Schlüssel. Geheime Schlüssel, Exporte und Sicherungen gehören nicht ins Repo.
- Nach jeder Änderung an einer Datei die Version in `sw.js` hochzählen.

Schrift: Barlow (SIL Open Font License). Bibliothek: supabase-js (MIT).
