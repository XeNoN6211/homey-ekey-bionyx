<p align="center">
  <img src="docs/banner-xline.png" alt="ekey bionyx for Homey" width="760">
</p>

<p align="center">
  <a href="https://homey.app/a/nl.xenon62.ekey"><img alt="Homey App Store" src="https://img.shields.io/badge/Homey-App%20Store-1F3B57"></a>
  <a href="https://github.com/XeNoN6211/homey-ekey-bionyx/releases"><img alt="Release" src="https://img.shields.io/github/v/release/XeNoN6211/homey-ekey-bionyx?color=1673ff"></a>
  <img alt="Languages" src="https://img.shields.io/badge/languages-EN%20%C2%B7%20NL%20%C2%B7%20DE-00a5c8">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-1f9d55"></a>
</p>

<p align="center">
  🇬🇧 <a href="README.md">English</a> · 🇳🇱 <a href="README.nl.md">Nederlands</a> · 💬 <a href="https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191">Homey Community</a>
</p>

# ekey bionyx für Homey

Nutze deinen **ekey bionyx Fingerscanner** in Homey Flows. Bei jedem Scan schickt die ekey-Steuereinheit über die offizielle **Notification API** von ekey direkt eine Nachricht an Homey, über dein eigenes Netzwerk. Homey weiß, **wer** gescannt hat und **mit welchem Finger**, sodass jede Person im Haus ihre eigene Begrüßung bekommen kann: Licht an, Alarmanlage aus, Lieblingsmusik an.

- 🏠 **Lokal**: kein Clouddienst und kein Konto nötig, schnell und privat
- 👆 **Pro Person und pro Finger**: eigene Flows für jeden Benutzer oder sogar jeden Finger
- 🔒 **Sicher**: nur deine eigene ekey-Steuereinheit wird akzeptiert, verschlüsselt mit HTTPS
- 🧪 **Testknöpfe**: baue deine Flows schon, bevor die Hardware montiert ist
- 🌍 Deutsch, Englisch und Niederländisch

## So funktioniert es

<p align="center">
  <img src="docs/how-it-works.de.png" alt="So funktioniert es" width="900">
</p>

Die App läuft auf Homey Pro (2023 und neuer) und Homey Self-Hosted Server. Du brauchst ein ekey bionyx System im Plus-Modus mit einer Firmware, die die Notification API unterstützt.

<p align="center">
  <img src="docs/screenshots.png" alt="Kopplungsbildschirm und Einstellungsseite" width="900">
</p>

## Funktionen

**Flow-Auslöser**

- Ein Finger wurde erkannt (Tags: Benutzer, Benutzer-ID, Finger, Ergebnis, Scanner, System, Scanner-ID, Steuereinheit-ID, Zeit)
- Ein Finger von *[Benutzer]* wurde erkannt
- Ein Finger wurde erkannt, aber abgewiesen (Zeitplan oder deaktivierter Benutzer, mit Grund)
- Ein unbekannter Finger wurde gescannt
- Digitaler Eingang *[n]* wurde ausgelöst (0 = beliebiger Eingang)

**Flow-Bedingungen**

- *[Benutzer]* wurde in den letzten *[x]* Minuten (nicht) erkannt
- Jemand wurde in den letzten *[x]* Minuten (nicht) erkannt

**Gerät „ekey bionyx“**, eines pro ekey-System (die Steuereinheit, die die Scans aller ihrer Scanner empfängt)

- Letzter Benutzer, letzter Finger, letztes Ergebnis und Zeit des letzten Ereignisses
- Alarm *Unbekannter Finger*, 30 Sekunden aktiv nach einem unbekannten Scan
- Dieselben Auslöser wie oben, für dieses ekey-System
- Geräteeinstellungen: *Systemname* (änderbar) und die *Steuereinheit-ID*
- Erhält den Systemnamen, wenn du vorher den Export importierst: „ekey bionyx - Zuhause“. Ein System, das nur über die Testknöpfe bekannt ist, heißt „ekey bionyx (test)“.

**Einstellungsseite**

- Status oben: verbunden, wartet auf dein ekey-System oder läuft nicht
- *Einrichten*: die vier Schritte in der ekey-App, mit Kopierknöpfen
- *Benutzer*: Benutzer-IDs erscheinen nach dem ersten Scan und du gibst ihnen einen Namen. Oder kopiere den Systemexport in der ekey bionyx App und drücke **📋 Einfügen**: Du siehst zuerst eine Vorschau (System, Benutzer, Geräte) und importierst dann Benutzer-, Scanner- und Systemnamen.
- *Aktivität*: Testknöpfe und die letzten 25 Ereignisse
- *Sicherheit*: erlaubte Steuereinheiten, der Verifizierungsschalter, der Token und abgewiesene Anfragen

## Einrichten

1. Installiere **ekey bionyx** aus dem [Homey App Store](https://homey.app/a/nl.xenon62.ekey) und versetze das ekey-System im Netzwerk (LAN/WLAN) in den **Plus-Modus**.
2. Öffne die **ekey bionyx App** → Einstellungen → **Smart-Home-Anbindungen** → **Notification API** → **Konfiguration**.
3. Fülle die Felder so aus, wie die Homey-App sie beim Hinzufügen (*Gerät hinzufügen → ekey bionyx*) oder auf der Einstellungsseite anzeigt. Beide haben Kopierknöpfe:

| Feld in der ekey-App | Sicher (HTTPS) – empfohlen | Einfach (HTTP) |
|---|---|---|
| **URL** | `https://<homey-ip>:8766` | `http://<homey-ip>:8765` |
| **Timeout** | Standardwert beibehalten (z. B. 6,0 s) | Standardwert beibehalten |
| **Sicherheitsstufe** | **TlsAllowSelfSigned** | **AllowHttp** |
| **Verifizierung** | **Keine Verifizierung**. Die ekey-App lehnt einen von Homey erstellten Token ab. Nicht *OAuth-Verifizierung*. | gleich |

4. Scanne einen Finger. Der Benutzer erscheint auf der Einstellungsseite; gib ihm einen Namen oder importiere den Systemexport mit **📋 Einfügen**.
5. Füge dein ekey-System über *Gerät hinzufügen → ekey bionyx* hinzu (es erscheint nach dem ersten Ereignis). Du fügst die Steuereinheit hinzu; sie empfängt die Scans aller ihrer Scanner.

> ⚠️ **Wähle nicht TlsWithCACheck** (Standard in der ekey-App). Dafür wäre ein Zertifikat einer offiziellen Zertifizierungsstelle nötig, das ein Homey im lokalen Netzwerk nicht haben kann. Die ekey-Steuereinheit sendet dann nichts.

Die ekey-Steuereinheit sendet an `/api/notification/finger` und `/api/notification/input` unter der eingetragenen URL.

### Zertifikat
Die App erstellt beim ersten Start ein eigenes Zertifikat (RSA 2048, 20 Jahre gültig) und behält es. Ein in der ekey-App gepinntes Zertifikat bleibt also nach Updates und Neustarts gültig. Ändert sich die IP-Adresse deines Homey, nutze *Erweitert → Neues Zertifikat* und füge das neue Zertifikat erneut in der ekey-App ein.

## Sicherheit

Ein Scan kann Flows starten, die eine Tür öffnen oder eine Alarmanlage ausschalten. Der Empfänger ist deshalb mehrfach geschützt:

- **Nur deine Steuereinheit, mit oder ohne Token.** Die Option *Access Token* der ekey-App akzeptiert keinen von Homey erstellten Token, deshalb wählst du in der ekey-App *Keine Verifizierung*. Homey akzeptiert dann Nachrichten ohne Token, aber nur von der Adresse deiner ekey-Steuereinheit (siehe unten). Enthält eine Nachricht doch einen Token, muss es der richtige sein (Vergleich in konstanter Zeit). Kann dein System den Token mitsenden, kannst du auf der Einstellungsseite *Nachrichten ohne Token zulassen* ausschalten; dann muss jede Nachricht den Token enthalten.
- **Nur deine ekey-Steuereinheit.** Die erste Adresse, die eine gültige Nachricht sendet, wird gespeichert; Nachrichten von anderen Adressen werden abgewiesen. Eine neue Steuereinheit kannst du auf der Einstellungsseite für 10 Minuten zulassen.
- **Schutz gegen Ausprobieren.** Höchstens 20 Anfragen pro 10 Sekunden pro Adresse, und nach 10 Fehlversuchen wird eine Adresse 10 Minuten lang gesperrt.
- **Verschlüsselung.** Mit der empfohlenen HTTPS-Einstellung (*TlsAllowSelfSigned*) sind die Nachrichten verschlüsselt. Bietet deine ekey-App bei *TlsPinnedCertificate* ein Zertifikatsfeld, kannst du das Zertifikat aus *Erweitert* auf der Einstellungsseite pinnen, sodass die Steuereinheit nur mit deinem Homey spricht. Bei einfachem HTTP (*AllowHttp*) gehen die Nachrichten unverschlüsselt durch dein lokales Netzwerk; nutze das nur in einem vertrauenswürdigen Netzwerk.
- **Keine anderen Zugänge.** Die App hat keine öffentlichen Homey-Web-API-Endpunkte für Nachrichten; Einstellungsseite und Kopplungsbildschirm erfordern eine Homey-Anmeldung.
- Abgewiesene Anfragen siehst du auf der Einstellungsseite und im App-Protokoll.

## Gut zu wissen

- **Homey SHS in Docker:** Die App lauscht auf Port 8765 (HTTP) und 8766 (HTTPS). Starte den Container mit `--network host` oder veröffentliche die Ports (`-p 8765:8765 -p 8766:8766`), sonst erreicht die ekey-Steuereinheit Homey nicht.
- Die ekey Notification API ist **nur lesend**: Homey kann die Tür nicht öffnen und das ekey-Gerät nicht steuern (eine Einschränkung von ekey).
- Benutzer-IDs und Geräte-IDs kommen von ekey; die Namen verknüpfst du selbst (oder importierst sie aus dem Systemexport).
- Kommt nichts an? Sieh im Ereignisprotokoll auf der Einstellungsseite und im App-Protokoll (`homey app run`) nach. Ein fehlgeschlagener TLS-Handshake wird dort protokolliert; meist passt dann die Sicherheitsstufe in der ekey-App nicht.

## Testen ohne Hardware

Im Tab *Aktivität* der Einstellungsseite gibt es vier Testknöpfe: *Finger erkannt*, *Erkannt, abgewiesen*, *Unbekannter Finger* und *Digitaler Eingang*. Sie verwenden den Benutzer „Testbenutzer“ und ein Testgerät, sodass du das Gerät hinzufügen und deine Flows bauen kannst, bevor der Scanner montiert ist. Deine echten Flows laufen ebenfalls.

Oder sende eine Nachricht mit curl von der Adresse deiner ekey-Steuereinheit:

```bash
curl -X POST http://<homey-ip>:8765/api/notification/finger \
  -H 'Content-Type: application/json' \
  -d '{"type":10,"result":10,"detail":null,"time":"2026-12-07T10:22:58Z","ctlDevId":"4500080101000035","acqDevId":"4500070101000025","params":{"userId":"tKlLpvUa","fingerIndex":2}}'
```

## Entwicklung

```bash
npm install -g homey
homey login
homey select          # wähle deinen Homey (SHS oder Pro)
homey app run         # Entwicklungsmodus
npm test              # Unit-Tests, kein Homey nötig
```

Das Manifest wird aus `.homeycompose/` und `drivers/reader/driver*.compose.json` erstellt. `homey app build` erzeugt `app.json` neu; ohne CLI geht es mit `node test/compose.js`. Erhöhe die Version in `.homeycompose/app.json`, `package.json` und `package-lock.json` und trage das Changelog in `.homeychangelog.json` ein.

**Releases und Veröffentlichung.** Jeder Merge nach `main` mit einer neuen Version erstellt ein GitHub-Release (`vX.Y.Z`) mit einem Quellcode-Zip. Veröffentlicht wird über *Actions → Publish to Homey → Run workflow* auf `main` (Repository-Secret `HOMEY_PAT`), also auch vom iPad aus. Danach die Version in den Homey Developer Tools zur Zertifizierung einreichen.

## Quellen

- ekey-Entwicklerforum: [Dokumentation Notification API](https://developer.ekey.net/t/documentation-notification-api/66)
- Felder der Nachricht: `type` (10 Finger, 20 Eingang), `result` (10 erkannt, 20 gefiltert, 30 nicht erkannt), `detail`, `ctlDevId`, `acqDevId`, `params.userId`, `params.fingerIndex` (-5…5), `params.inputNumber`, `params.trigger`

## Hilfe und Feedback

Fragen, Fehlermeldungen und Testergebnisse sind willkommen im [Homey-Community-Thema](https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191) oder als [GitHub-Issue](https://github.com/XeNoN6211/homey-ekey-bionyx/issues).

## Credits

- **Paul Persoon-van Klooster**: Autor
- **Stefan Schouten**: Mitentwickler und Tester mit echter ekey-Hardware
- Produktfotos des ekey xLine: ekey biometric systems GmbH, mit freundlicher Genehmigung

*ekey und bionyx sind Marken der ekey biometric systems GmbH. Diese App ist ein unabhängiges Projekt und steht in keiner Verbindung zur ekey biometric systems GmbH und wird nicht von ihr unterstützt.*

## Lizenz

[MIT](LICENSE) © Paul Persoon-van Klooster
