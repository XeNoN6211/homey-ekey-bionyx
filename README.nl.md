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
  🇬🇧 <a href="README.md">English</a> · 🇩🇪 <a href="README.de.md">Deutsch</a> · 💬 <a href="https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191">Homey Community</a>
</p>

# ekey bionyx voor Homey

Gebruik je **ekey bionyx-vingerscanner** in Homey Flows. Bij elke scan stuurt de ekey-bedieningseenheid via de officiële **Notification API** van ekey rechtstreeks een bericht naar Homey, over je eigen netwerk. Homey weet **wie** er scande en **met welke vinger**, zodat iedereen in huis een eigen welkom kan krijgen: lampen aan, alarm uit, favoriete muziek aan.

- 🏠 **Lokaal**: geen clouddienst en geen account nodig, snel en privé
- 👆 **Per persoon en per vinger**: andere Flows per gebruiker, of zelfs per vinger
- 🔒 **Veilig**: alleen je eigen ekey-bedieningseenheid wordt geaccepteerd, versleuteld met HTTPS
- 🧪 **Testknoppen**: bouw je Flows al voordat de hardware er is
- 🌍 Nederlands, Engels en Duits

## Hoe het werkt

<p align="center">
  <img src="docs/how-it-works.nl.png" alt="Hoe het werkt" width="900">
</p>

De app werkt op Homey Pro (2023 en nieuwer) en Homey Self-Hosted Server. Je hebt een ekey bionyx-systeem in plus-modus nodig, met firmware die de Notification API ondersteunt.

<p align="center">
  <img src="docs/screenshots.png" alt="Koppelscherm en instellingenpagina" width="900">
</p>

## Wat kan de app?

**Flow-triggers**

- Een vinger is herkend (tokens: gebruiker, gebruikers-ID, vinger, resultaat, scanner, systeem, scanner-ID, bedieningseenheid-ID, tijd)
- Een vinger van *[gebruiker]* is herkend
- Een vinger is herkend maar geweigerd (tijdschema of uitgeschakelde gebruiker, met de reden)
- Een onbekende vinger is gescand
- Digitale ingang *[n]* is geactiveerd (0 = elke ingang)

**Flow-voorwaarden**

- *[gebruiker]* is (niet) herkend in de afgelopen *[x]* minuten
- Iemand is (niet) herkend in de afgelopen *[x]* minuten

**Apparaat "ekey bionyx"**, één per ekey-systeem (de bedieningseenheid, die de scans van al zijn scanners ontvangt)

- Laatste gebruiker, laatste vinger, laatste resultaat en tijd van het laatste event
- Alarm *Onbekende vinger*, 30 seconden actief na een onbekende scan
- Dezelfde triggers als hierboven, voor dit ekey-systeem
- Apparaatinstellingen: *Systeemnaam* (aan te passen) en het *Bedieningseenheid-ID*
- Krijgt de systeemnaam als je eerst de export importeert: "ekey bionyx - Thuis". Een systeem dat alleen via de testknoppen bekend is, heet "ekey bionyx (test)".

**Instellingenpagina**

- Status bovenaan: verbonden, wacht op je ekey-systeem, of draait niet
- *Instellen*: de vier stappen in de ekey-app, met kopieerknoppen
- *Gebruikers*: gebruikers-ID's verschijnen na de eerste scan en jij geeft ze een naam. Of kopieer de systeemexport in de ekey bionyx-app en druk op **📋 Plakken**: je ziet eerst een voorbeeld (systeem, gebruikers, apparaten) en importeert dan de namen van gebruikers, scanners en het systeem.
- *Activiteit*: testknoppen en de laatste 25 events
- *Beveiliging*: toegestane bedieningseenheden, de verificatieschakelaar, het token en geweigerde verzoeken

## Instellen

1. Installeer **ekey bionyx** uit de [Homey App Store](https://homey.app/a/nl.xenon62.ekey) en zet het ekey-systeem in **plus-modus** op je netwerk (LAN/WLAN).
2. Open de **ekey bionyx-app** → Instellingen (gebruikersicoon) → **Smart Home-verbindingen** → **Notification API** → **Configuratie**.
3. Vul de velden in zoals de Homey-app ze toont bij het toevoegen van de scanner (*Apparaat toevoegen → ekey bionyx*), of op de instellingenpagina. Beide hebben kopieerknoppen:

| Veld in de ekey-app | Veilig (HTTPS) – aanbevolen | Eenvoudig (HTTP) |
|---|---|---|
| **URL** | `https://<homey-ip>:8766` | `http://<homey-ip>:8765` |
| **Time-out** | standaard laten staan (bijv. 6,0 s) | standaard laten staan |
| **Beveiligingsniveau** | **TlsAllowSelfSigned** | **AllowHttp** |
| **Verificatie** | **Geen verificatie**. De ekey-app keurt een token van Homey af ("Ongeldig access token"). Niet *OAuth-verificatie*. | hetzelfde |

4. Scan een vinger. De gebruiker verschijnt op de instellingenpagina; geef hem een naam, of importeer de systeemexport met **📋 Plakken**.
5. Voeg via *Apparaat toevoegen → ekey bionyx* je ekey-systeem toe (verschijnt na het eerste event). Je voegt de bedieningseenheid toe; die ontvangt de scans van al zijn scanners.

> ⚠️ **Kies niet TlsWithCACheck** (de standaard in de ekey-app). Dat vraagt een certificaat van een officiële certificaatautoriteit, en dat kan een Homey op je lokale netwerk niet hebben. De ekey-bedieningseenheid stuurt dan niets door.

De ekey-bedieningseenheid post naar `/api/notification/finger` en `/api/notification/input` onder de URL die je invult.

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

- **Homey SHS in Docker:** de app luistert op poort 8765 (HTTP) en 8766 (HTTPS). Draai de container met `--network host` of publiceer de poorten (`-p 8765:8765 -p 8766:8766`), anders kan de ekey-bedieningseenheid Homey niet bereiken.
- De ekey Notification API is **alleen-lezen**: Homey kan de deur niet openen of het ekey-apparaat besturen (beperking van ekey).
- Gebruikers-ID's en apparaat-ID's komen van ekey; namen koppel je zelf (of importeer je uit de systeemexport).
- Komt er niets binnen? Kijk in de eventlog op de instellingenpagina en in de app-log (`homey app run`). Een mislukte TLS-handshake wordt daar gelogd; meestal past het beveiligingsniveau in de ekey-app dan niet.

## Testen zonder hardware

Op de tab *Activiteit* van de instellingenpagina staan vier testknoppen: *Vinger herkend*, *Herkend, geweigerd*, *Onbekende vinger* en *Digitale ingang*. Ze gebruiken de gebruiker "Testgebruiker" en een testapparaat, zodat je het apparaat kunt toevoegen en je Flows kunt bouwen voordat de scanner hangt. Je echte Flows gaan ook af.

Of stuur een bericht met curl vanaf het adres van je ekey-bedieningseenheid:

```bash
curl -X POST http://<homey-ip>:8765/api/notification/finger \
  -H 'Content-Type: application/json' \
  -d '{"type":10,"result":10,"detail":null,"time":"2026-12-07T10:22:58Z","ctlDevId":"4500080101000035","acqDevId":"4500070101000025","params":{"userId":"tKlLpvUa","fingerIndex":2}}'
```

## Ontwikkelen

```bash
npm install -g homey
homey login
homey select          # kies je Homey (SHS of Pro)
homey app run         # ontwikkelmodus
npm test              # unittests, geen Homey nodig
```

Het manifest wordt opgebouwd uit `.homeycompose/` en `drivers/reader/driver*.compose.json`. `homey app build` maakt `app.json` opnieuw; zonder de CLI kan het met `node test/compose.js`. Verhoog de versie in `.homeycompose/app.json`, `package.json` en `package-lock.json`, en zet de changelog in `.homeychangelog.json`.

**Releases en publiceren.** Elke merge naar `main` met een nieuwe versie maakt een GitHub-release (`vX.Y.Z`) met een zip van de broncode. Publiceren naar Homey gaat via *Actions → Publish to Homey → Run workflow* op `main` (repository-secret `HOMEY_PAT`), dus ook vanaf een iPad. Dien de versie daarna in voor certificering in de Homey Developer Tools.

## Bronnen

- ekey-ontwikkelaarsforum: [documentatie Notification API](https://developer.ekey.net/t/documentation-notification-api/66)
- Velden in het bericht: `type` (10 vinger, 20 ingang), `result` (10 herkend, 20 gefilterd, 30 niet herkend), `detail`, `ctlDevId`, `acqDevId`, `params.userId`, `params.fingerIndex` (-5…5), `params.inputNumber`, `params.trigger`

## Hulp en feedback

Vragen, foutmeldingen en testresultaten zijn welkom in het [Homey Community-topic](https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191) of als [GitHub-issue](https://github.com/XeNoN6211/homey-ekey-bionyx/issues).

## Credits

- **Paul Persoon-van Klooster**: auteur
- **Stefan Schouten**: mede-ontwikkelaar en tester met echte ekey-hardware
- Productfoto's van de ekey xLine: ekey biometric systems GmbH, gebruikt met toestemming

*ekey en bionyx zijn merken van ekey biometric systems GmbH. Deze app is een onafhankelijk project en is niet verbonden aan of goedgekeurd door ekey biometric systems GmbH.*

## Licentie

[MIT](LICENSE) © Paul Persoon-van Klooster
