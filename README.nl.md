# ekey bionyx voor Homey

🇬🇧 [English version](README.md) · 💬 [Homey Community-topic](https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191)

Homey-app (SDK 3) die je **ekey bionyx vingerscanner** in Homey Flows brengt via de **lokale Notification API** van ekey. De ekey-bedieningseenheid stuurt bij elke scan een HTTP-bericht rechtstreeks naar Homey: geen cloud, geen OAuth, met gebruiker en vinger erbij.

App-ID: `nl.xenon62.ekey` · Werkt op Homey Pro en Homey Self-Hosted Server (platform `local`) · Talen: Engels, Nederlands, Duits.

## Wat kan de app?

**Flow-triggers (app-breed)**
- Een vinger is herkend (tokens: gebruiker, gebruikers-ID, vinger, scanner-ID, …)
- Een vinger van *[gebruiker]* is herkend
- Een vinger is herkend maar geweigerd (tijdschema / uitgeschakelde gebruiker, met reden)
- Een onbekende vinger is gescand
- Digitale ingang *[n]* is geactiveerd (0 = elke ingang)

**Flow-condities**
- *[gebruiker]* is (niet) herkend in de afgelopen *[x]* minuten
- Iemand is (niet) herkend in de afgelopen *[x]* minuten

**Apparaat "ekey bionyx"** (één per ekey-systeem: de bedieningseenheid)
- Laatste gebruiker, laatste vinger, laatste resultaat, laatste event
- Alarm "Onbekende vinger" (30 seconden actief na een onbekende scan)
- Dezelfde triggers als hierboven, voor dit ekey-systeem (al zijn scanners)

**Instellingenpagina**
- Toont de URL die je in de ekey-app invult en of de ontvanger draait
- Beveiliging: geheim token, toegestane ekey-bedieningseenheden en een log van geweigerde verzoeken
- Gebruikerslijst: ID's verschijnen automatisch, jij geeft ze een naam
- Namen importeren uit de JSON-systeemexport van de ekey-app (best effort)
- **Testknoppen** die een ekey-event simuleren, zodat je Flows kunt bouwen zonder hardware
- Log van de laatste 25 events

## Installatie

```bash
npm install -g homey
homey login
homey select          # kies de Homey (SHS of Pro)
homey app run         # ontwikkelmodus, of:
homey app install
```

## ekey instellen

1. Zet het ekey-systeem in **plus-modus** op je netwerk (LAN/WLAN).
2. Open de **ekey bionyx-app** → Instellingen (gebruikersicoon) → **Smart Home-verbindingen** → **Notification API** → **Configuratie**.
3. Vul de velden in zoals de Homey-app ze toont bij het toevoegen van de scanner (*Apparaat toevoegen → ekey bionyx*), of op de instellingenpagina. Beide hebben kopieerknoppen:

| Veld in de ekey-app | Veilig (HTTPS) – aanbevolen | Eenvoudig (HTTP) |
|---|---|---|
| **URL** | `https://<homey-ip>:8766` | `http://<homey-ip>:8765` |
| **Time-out** | standaard laten staan (bijv. 6,0 s) | standaard laten staan |
| **Beveiligingsniveau** | **TlsAllowSelfSigned** | **AllowHttp** |
| **Verificatie** | **Geen verificatie**. De ekey-app keurt een token van Homey af ("Ongeldig access token"). Niet *OAuth-verificatie*. | hetzelfde |

4. Scan een vinger. De gebruiker verschijnt op de instellingenpagina; geef hem een naam.
5. Voeg via *Apparaat toevoegen → ekey bionyx* je ekey-systeem toe (verschijnt na het eerste event). Je voegt de bedieningseenheid toe; die ontvangt de scans van al zijn scanners.

> ⚠️ **Kies niet TlsWithCACheck** (de standaard in de ekey-app). Dat vraagt een certificaat van een officiële certificaatautoriteit, en dat kan een Homey op je lokale netwerk niet hebben. De ekey-controller stuurt dan niets door.

De ekey-controller post naar `/api/notification/finger` en `/api/notification/input` onder de URL die je invult.

### Certificaat
De app maakt bij de eerste start zelf een certificaat aan (RSA 2048, 20 jaar geldig) en bewaart het. Een vastgepind certificaat in de ekey-app blijft dus geldig na updates en herstarts. Verandert het IP-adres van je Homey, gebruik dan *Geavanceerd → Nieuw certificaat maken* en plak het nieuwe certificaat opnieuw in de ekey-app.

## Beveiliging

Een scan kan Flows starten die een deur openen of een alarm uitschakelen. De ontvanger is daarom op meerdere manieren beveiligd:

- **Alleen jouw bedieningseenheid, met of zonder token.** De optie *Access token* in de ekey-app accepteert geen token van Homey, dus kies je in de ekey-app *Geen verificatie*. Homey accepteert dan berichten zonder token, maar alleen van het adres van je ekey-bedieningseenheid (zie hieronder). Stuurt een bericht wél een token mee, dan moet het het juiste token zijn (vergeleken in constante tijd). Kan jouw opstelling het token meesturen, dan kun je op de instellingenpagina *Berichten zonder token toestaan* uitzetten; dan moet elk bericht het token meesturen.
- **Alleen jouw ekey-bedieningseenheid.** Het eerste adres dat een geldig bericht stuurt, wordt onthouden; berichten van andere adressen worden geweigerd. Een nieuwe bedieningseenheid kun je 10 minuten toestaan via de instellingenpagina.
- **Bescherming tegen raden.** Maximaal 20 verzoeken per 10 seconden per adres, en na 10 foute pogingen wordt een adres 10 minuten geblokkeerd.
- **Versleuteling.** Met de aanbevolen HTTPS-instelling (*TlsAllowSelfSigned*) zijn de berichten versleuteld. Biedt je ekey-app bij *TlsPinnedCertificate* een certificaatveld, dan kun je het certificaat uit *Geavanceerd* op de instellingenpagina vastpinnen, zodat de bedieningseenheid alleen met jouw Homey praat. Bij gewoon HTTP (*AllowHttp*) gaan de berichten onversleuteld over je lokale netwerk; gebruik dat alleen op een vertrouwd netwerk.
- **Geen andere ingangen.** De app heeft geen openbare Homey Web API-endpoints voor meldingen; de instellingenpagina en het koppelscherm vereisen een Homey-login.
- Geweigerde verzoeken zie je op de instellingenpagina en in de app-log.

## Let op

- **Homey SHS in Docker:** de app luistert op poort 8765 (HTTP) en 8766 (HTTPS). Draai de container met `--network host` of publiceer de poorten (`-p 8765:8765 -p 8766:8766`), anders kan de ekey-controller Homey niet bereiken.
- De ekey Notification API is **alleen-lezen**: Homey kan de deur niet openen of het ekey-apparaat besturen (beperking van ekey).
- Gebruikers-ID's en apparaat-ID's komen van ekey; namen koppel je zelf (of importeer je uit de systeemexport).
- Komt er niets binnen? Kijk in de eventlog op de instellingenpagina en in de app-log (`homey app run`). Een mislukte TLS-handshake wordt daar gelogd; meestal past het beveiligingsniveau in de ekey-app dan niet.

## Testen zonder hardware

Op de instellingenpagina staan knoppen *Vinger herkend*, *Herkend, geweigerd*, *Onbekende vinger* en *Digitale ingang*. Ze gebruiken de voorbeeld-ID's uit de ekey-documentatie, zodat je ook het apparaat kunt toevoegen en je Flows kunt proberen.

Of met curl vanaf je netwerk:

```bash
curl -X POST http://<homey-ip>:8765/api/notification/finger \
  -H "Authorization: Bearer <token-van-instellingenpagina>" \
  -H 'Content-Type: application/json' \
  -d '{"type":10,"result":10,"detail":null,"time":"2026-12-07T10:22:58Z","ctlDevId":"4500080101000035","acqDevId":"4500070101000025","params":{"userId":"tKlLpvUa","fingerIndex":2}}'
```

Unit-tests (zonder Homey): `npm test`.

De manifest wordt opgebouwd uit `.homeycompose/` en `drivers/reader/driver*.compose.json` (de Flow-kaarten van de scanner staan in `driver.flow.compose.json`). `homey app build` maakt `app.json` opnieuw aan; zonder de CLI kan het met `node test/compose.js`. Verhoog het versienummer in `.homeycompose/app.json`, `package.json` en `package-lock.json`.

**Publiceren zonder de CLI** (bijvoorbeeld vanaf een iPad): zet je Personal Access Token uit de Homey Developer Tools als repository-geheim `HOMEY_PAT`, en kies daarna *Actions → Publish to Homey → Run workflow* op `main`. Vraag de versie daarna ter goedkeuring aan in de Developer Tools.

## Bronnen

- ekey developer-forum: Notification API-documentatie (developer.ekey.net)
- Payloadvelden: `type` (10 vinger / 20 ingang), `result` (10 match, 20 gefilterd, 30 geen match), `detail`, `ctlDevId`, `acqDevId`, `params.userId`, `params.fingerIndex` (-5…5), `params.inputNumber`, `params.trigger`.

## Credits

- **Paul Persoon-van Klooster**: auteur
- **Stefan Schouten**: mede-ontwikkelaar en tester

Deze app is een onafhankelijk project en niet verbonden aan ekey biometric systems GmbH.

## Hulp & feedback

Vragen, foutmeldingen en testresultaten zijn welkom in het [Homey Community-topic](https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191) of als [GitHub-issue](https://github.com/XeNoN6211/homey-ekey-bionyx/issues).

## Releases

Elke merge naar `main` met een nieuw versienummer in `app.json` maakt automatisch een GitHub-release (`vX.Y.Z`) aan, met de changelogtekst en een zip van de broncode (zie `.github/workflows/release.yml`).
