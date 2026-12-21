# Etappe – Roadtrip-Planer

Ein Roadtrip-Planer als Web-App: OpenStreetMap-Karte mit Straßen und Orten, echte Straßenrouten, Ortssuche, „In der Nähe“ (Campingplätze, Tankstellen, Sehenswürdigkeiten …), Reisetagebuch, fertige Routen und Abgleich zwischen deinen Geräten über einen privaten GitHub-Gist.

Die App ist eine reine statische Website und läuft kostenlos auf GitHub Pages. Es gibt keinen Server und keine Build-Schritte.

## Veröffentlichen mit GitHub Pages

1. Im Repository auf **Settings → Pages** gehen.
2. Unter „Build and deployment“ bei **Source** „Deploy from a branch“ wählen.
3. Bei **Branch** `main` und den Ordner `/ (root)` wählen, dann **Save**.
4. Nach ein bis zwei Minuten ist die App erreichbar unter
   `https://<dein-benutzername>.github.io/etappe/`

**Auf dem iPhone als App:** Die Adresse in Safari öffnen → Teilen-Symbol → „Zum Home-Bildschirm“.

## Abgleich zwischen Geräten einrichten

Deine Routen werden in einem **geheimen Gist** in deinem GitHub-Konto gespeichert. Das Repository selbst enthält keine deiner Daten.

1. In der App auf **Mehr** tippen → „Schlüssel bei GitHub erstellen“.
2. Bei GitHub ist die Berechtigung **gist** schon angehakt. Bei „Expiration“ **No expiration** wählen und unten **Generate token** klicken.
3. Den Schlüssel (beginnt mit `ghp_`) kopieren und in der App einfügen → **Mit GitHub verbinden**.
4. Auf jedem weiteren Gerät denselben Schlüssel einfügen.

Der Schlüssel bleibt nur im Browser des jeweiligen Geräts gespeichert und darf ausschließlich Gists lesen und schreiben. Auf diesem Gerät trennen geht unter **Mehr → Auf diesem Gerät trennen**; den Schlüssel ganz widerrufen kannst du unter github.com → Settings → Developer settings → Personal access tokens.

## Verwendete kostenlose Dienste

| Zweck | Dienst |
| --- | --- |
| Karte | [OpenFreeMap](https://openfreemap.org) mit [MapLibre GL JS](https://maplibre.org) |
| Ortssuche | [Photon](https://photon.komoot.io) von komoot |
| Straßenrouten | [OSRM](https://project-osrm.org) Demo-Server |
| In der Nähe | [Overpass API](https://overpass-api.de) |
| Abgleich | GitHub Gists |

Kartendaten © OpenStreetMap-Mitwirkende. Die öffentlichen Dienste sind für den privaten, maßvollen Gebrauch gedacht. Fällt einer aus, schätzt die App Strecken und Fahrzeiten (mit „≈“ markiert).

## Dateien

- `index.html` – Seite
- `css/app.css` – Gestaltung (iOS-Stil nach Apples Human Interface Guidelines)
- `js/data.js` – eingebaute Orte, Highlights und fertige Routen
- `js/app.js` – App-Logik, Karte, Dienste, Abgleich
- `manifest.webmanifest`, `icons/` – Installierbarkeit als Web-App
