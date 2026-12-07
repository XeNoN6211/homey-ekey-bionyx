# ekey bionyx voor Homey

🇬🇧 [English version](README.md)

Homey-app (SDK 3) die je **ekey bionyx vingerscanner** in Homey Flows brengt via de **lokale Notification API** van ekey. De ekey-bedieningseenheid stuurt bij elke scan een HTTP-bericht rechtstreeks naar Homey: geen cloud, geen OAuth, met gebruiker en vinger erbij.

App-ID: `nl.xenon62.ekey` · Werkt op Homey Pro en Homey Self-Hosted Server (platform `local`).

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

**Apparaat "ekey scanner / bedieningseenheid"**
- Laatste gebruiker, laatste vinger, laatste resultaat, laatste event
- Alarm "Onbekende vinger" (30 seconden actief na een onbekende scan)
- Dezelfde triggers als hierboven, maar per scanner

**Instellingenpagina**
- Toont de URL die je in de ekey-app invult en of de ontvanger draait
- Poort en optioneel token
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
2. Open de **ekey bionyx-app** → Instellingen (gebruikersicoon) → **Smart Home-verbindingen** → **Notification API activeren**.
3. Vul als basis-URL in wat de instellingenpagina van de Homey-app toont, standaard `http://<homey-ip>:8765`.
   De ekey-controller post dan naar `/api/notification/finger` en `/api/notification/input`.
4. Optioneel: stel in de Homey-app een token in en configureer dezelfde authenticatie in de ekey-app (Bearer-token, Basic-wachtwoord, `X-Api-Key`-header of `?token=` in de URL worden geaccepteerd).
5. Scan een vinger. De gebruiker verschijnt in de instellingenpagina; geef hem een naam.
6. Voeg via *Apparaat toevoegen → ekey bionyx* de scanner/bedieningseenheid toe (verschijnt na het eerste event).

### Alternatieve URL via de Homey Web API
Als de ekey-app een basis-URL mét pad accepteert, kun je ook de ingebouwde Homey Web API gebruiken (poort 80, geen extra poort nodig):
`http://<homey-ip>/api/app/nl.xenon62.ekey` (plus `?token=…` als je een token gebruikt).

## Let op

- **Homey SHS in Docker:** de app luistert op poort 8765. Draai de container met `--network host` of publiceer de poort (`-p 8765:8765`), anders kan de ekey-controller Homey niet bereiken.
- **HTTP vs HTTPS:** de app ontvangt plain HTTP op het lokale netwerk. Als je ekey-firmware alleen HTTPS toestaat, gebruik dan een reverse proxy (bijv. Caddy/nginx op je NAS) die doorstuurt naar Homey.
- De ekey Notification API is **alleen-lezen**: Homey kan de deur niet openen of het ekey-apparaat besturen (beperking van ekey).
- Gebruikers-ID's en apparaat-ID's komen van ekey; namen moet je zelf koppelen (of importeren uit de systeemexport).
- De authenticatie-instellingen van de ekey-app zijn niet volledig publiek gedocumenteerd. Werkt de token niet, zet hem dan tijdelijk leeg en kijk in de log welke requests binnenkomen.

## Testen zonder hardware

Op de instellingenpagina staan knoppen *Vinger herkend*, *Herkend, geweigerd*, *Onbekende vinger* en *Digitale ingang*. Ze gebruiken de voorbeeld-ID's uit de ekey-documentatie, zodat je ook het apparaat kunt toevoegen en je Flows kunt proberen.

Of met curl vanaf je netwerk:

```bash
curl -X POST http://<homey-ip>:8765/api/notification/finger \
  -H 'Content-Type: application/json' \
  -d '{"type":10,"result":10,"detail":null,"time":"2026-12-07T10:22:58Z","ctlDevId":"4500080101000035","acqDevId":"4500070101000025","params":{"userId":"tKlLpvUa","fingerIndex":2}}'
```

Unit-tests (zonder Homey): `npm test`.

## Bronnen

- ekey developer-forum: Notification API-documentatie (developer.ekey.net)
- Payloadvelden: `type` (10 vinger / 20 ingang), `result` (10 match, 20 gefilterd, 30 geen match), `detail`, `ctlDevId`, `acqDevId`, `params.userId`, `params.fingerIndex` (-5…5), `params.inputNumber`, `params.trigger`.

Deze app is een onafhankelijk project en niet verbonden aan ekey biometric systems GmbH.

## Releases

Elke merge naar `main` met een nieuw versienummer in `app.json` maakt automatisch een GitHub-release (`vX.Y.Z`) aan, met de changelogtekst en een zip van de broncode (zie `.github/workflows/release.yml`).
