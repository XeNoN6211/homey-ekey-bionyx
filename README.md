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
  🇳🇱 <a href="README.nl.md">Nederlands</a> · 🇩🇪 <a href="README.de.md">Deutsch</a> · 💬 <a href="https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191">Homey Community</a>
</p>

# ekey bionyx for Homey

Use your **ekey bionyx fingerprint scanner** in Homey Flows. On every scan the ekey control unit sends a message straight to Homey through ekey's official **Notification API**, over your own network. Homey knows **who** scanned and **which finger** they used, so every person in the house can have their own welcome: lights on, alarm off, their favourite music.

- 🏠 **Local**: no cloud service and no account needed, fast and private
- 👆 **Per person and per finger**: different Flows for every user, or even every finger
- 🔒 **Secure**: only your own ekey control unit is accepted, encrypted with HTTPS
- 🧪 **Test buttons**: build your Flows before the hardware is installed
- 🌍 English, Dutch and German

## How it works

<p align="center">
  <img src="docs/how-it-works.png" alt="How it works" width="900">
</p>

The app runs on Homey Pro (2023 and later) and Homey Self-Hosted Server. It needs an ekey bionyx system in plus mode with firmware that supports the Notification API.

<p align="center">
  <img src="docs/screenshots.png" alt="Pairing screen and settings page" width="900">
</p>

## Features

**Flow triggers**

- A finger was recognised (tokens: user, user ID, finger, result, scanner, system, scanner ID, control unit ID, time)
- A finger of *[user]* was recognised
- A finger was recognised but blocked (time schedule or deactivated user, with the reason)
- An unknown finger was scanned
- Digital input *[n]* was triggered (0 = any input)

**Flow conditions**

- *[user]* was (not) recognised in the last *[x]* minutes
- Someone was (not) recognised in the last *[x]* minutes

**Device "ekey bionyx"**, one per ekey system (the control unit, which receives the scans of all its scanners)

- Last user, last finger, last result and time of the last event
- *Unknown finger* alarm, active for 30 seconds after an unknown scan
- The same triggers as above, for this ekey system
- Device settings: *System name* (editable) and the *Control unit ID*
- Named after the system when you imported the export first: "ekey bionyx - Home". A system seen only through the test buttons is called "ekey bionyx (test)".

**Settings page**

- Status at the top: connected, waiting for your ekey system, or not running
- *Setup*: the four steps in the ekey app, with copy buttons
- *Users*: user IDs appear after the first scan and you give them a name. Or copy the system export in the ekey bionyx app and press **📋 Paste**: you see a preview (system, users, devices) before importing user, scanner and system names.
- *Activity*: test buttons and the last 25 events
- *Security*: allowed control units, the verification switch, the token and rejected requests

## Setup

1. Install **ekey bionyx** from the [Homey App Store](https://homey.app/a/nl.xenon62.ekey) and put the ekey system in **plus mode** on your network (LAN/WLAN).
2. Open the **ekey bionyx app** → Settings (user icon) → **Smart home connections** → **Notification API** → **Configuration**.
3. Fill in the fields as the Homey app shows them when you add the scanner (*Add device → ekey bionyx*), or on the settings page. Both have copy buttons:

| ekey field | Secure (HTTPS) – recommended | Simple (HTTP) |
|---|---|---|
| **URL** | `https://<homey-ip>:8766` | `http://<homey-ip>:8765` |
| **Timeout** | keep the default (e.g. 6.0 s) | keep the default |
| **Security level** | **TlsAllowSelfSigned** | **AllowHttp** |
| **Verification** | **No verification**. The ekey app rejects a token made by Homey ("Invalid access token"). Not *OAuth verification*. | same |

4. Scan a finger. The user appears on the settings page; give them a name, or import the system export with **📋 Paste**.
5. Add your ekey system via *Add device → ekey bionyx* (it appears after the first event). You add the control unit; it receives the scans of all its scanners.

> ⚠️ **Do not use TlsWithCACheck** (the default in the ekey app). It requires a certificate signed by an official certificate authority, which a Homey on your local network cannot have, so the ekey control unit will not send anything.

The ekey control unit posts to `/api/notification/finger` and `/api/notification/input` under the URL you enter.

### Certificate
The app creates its own certificate (RSA 2048, valid for 20 years) the first time it starts and keeps it, so a pinned certificate in the ekey app stays valid after updates and restarts. If the IP address of your Homey changes, use *Advanced → Create new certificate* and paste the new certificate into the ekey app again.

## Security

The scans can start Flows that open a door or disarm an alarm, so the receiver is protected in several layers:

- **Only your control unit, with or without a token.** The ekey app's *Access token* option does not accept a token made by Homey, so you choose *No verification* in the ekey app. Homey then accepts messages without a token, but only from the address of your ekey control unit (see below). A message that does carry a token must carry the right one (compared in constant time). If your setup can send the token, you can switch off *Allow messages without a token* on the settings page; then every message must carry it.
- **Only your ekey control unit.** The first address that sends a valid message is remembered; messages from any other address are rejected. A new control unit can be allowed for 10 minutes from the settings page.
- **Brute-force protection.** At most 20 requests per 10 seconds per address, and an address is blocked for 10 minutes after 10 wrong attempts.
- **Encryption.** With the recommended HTTPS setting (*TlsAllowSelfSigned*), messages are encrypted. If your ekey app offers a certificate field with *TlsPinnedCertificate*, you can pin the certificate from *Advanced* on the settings page, so the control unit only talks to your own Homey. With plain HTTP (*AllowHttp*) messages travel unencrypted on your local network, so use that only on a trusted network.
- **No other entry points.** The app has no public Homey Web API endpoints for notifications; the settings page and pairing screen require a Homey login.
- Rejected requests are shown on the settings page and in the app log.

## Good to know

- **Homey SHS in Docker:** the app listens on ports 8765 (HTTP) and 8766 (HTTPS). Run the container with `--network host` or publish the ports (`-p 8765:8765 -p 8766:8766`), otherwise the ekey control unit cannot reach Homey.
- The ekey Notification API is **read-only**: Homey cannot open the door or control the ekey device (an ekey limitation).
- User IDs and device IDs come from ekey; you link names to them yourself (or import them from the system export).
- If nothing arrives, check the event log on the settings page and the app log (`homey app run`). A failed TLS handshake is logged there, which usually means the security level in the ekey app doesn't match.

## Testing without hardware

The *Activity* tab on the settings page has four test buttons: *Finger recognised*, *Recognised, blocked*, *Unknown finger* and *Digital input*. They use the user "Test user" and a test device, so you can add the device and build your Flows before the scanner is installed. Your real Flows run too.

Or send a message with curl from the address of your ekey control unit:

```bash
curl -X POST http://<homey-ip>:8765/api/notification/finger \
  -H 'Content-Type: application/json' \
  -d '{"type":10,"result":10,"detail":null,"time":"2026-12-07T10:22:58Z","ctlDevId":"4500080101000035","acqDevId":"4500070101000025","params":{"userId":"tKlLpvUa","fingerIndex":2}}'
```

## Development

```bash
npm install -g homey
homey login
homey select          # choose your Homey (SHS or Pro)
homey app run         # development mode
npm test              # unit tests, no Homey needed
```

The manifest is built from `.homeycompose/` and `drivers/reader/driver*.compose.json`. `homey app build` regenerates `app.json`; without the CLI you can run `node test/compose.js`. Bump the version in `.homeycompose/app.json`, `package.json` and `package-lock.json`, and add the changelog to `.homeychangelog.json`.

**Releases and publishing.** Every merge to `main` with a new version creates a GitHub release (`vX.Y.Z`) with a source zip. Publishing to Homey runs from *Actions → Publish to Homey → Run workflow* on `main` (repository secret `HOMEY_PAT`), so it also works from an iPad. Afterwards, submit the version for certification in the Homey Developer Tools.

## References

- ekey developer forum: [Notification API documentation](https://developer.ekey.net/t/documentation-notification-api/66)
- Payload fields: `type` (10 finger, 20 input), `result` (10 match, 20 filtered, 30 no match), `detail`, `ctlDevId`, `acqDevId`, `params.userId`, `params.fingerIndex` (-5…5), `params.inputNumber`, `params.trigger`

## Support and feedback

Questions, bug reports and test results are welcome in the [Homey Community topic](https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191) or as a [GitHub issue](https://github.com/XeNoN6211/homey-ekey-bionyx/issues).

## Credits

- **Paul Persoon-van Klooster**: author
- **Stefan Schouten**: co-developer and tester with real ekey hardware
- Product photos of the ekey xLine: ekey biometric systems GmbH, used with permission

*ekey and bionyx are brands of ekey biometric systems GmbH. This app is an independent project and is not affiliated with or endorsed by ekey biometric systems GmbH.*

## License

[MIT](LICENSE) © Paul Persoon-van Klooster
