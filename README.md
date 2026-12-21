# ekey bionyx for Homey

🇳🇱 [Nederlandse versie](README.nl.md) · 💬 [Homey Community topic](https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191)

A Homey app (SDK 3) that brings your **ekey bionyx fingerprint scanner** into Homey Flows through ekey's **local Notification API**. On every scan, the ekey control unit sends an HTTP message straight to Homey: no cloud and no OAuth, and each event includes the user and the finger that was scanned.

App ID: `nl.xenon62.ekey` · Runs on Homey Pro and Homey Self-Hosted Server (platform `local`) · Languages: English, Dutch, German.

## Features

**Flow triggers (app-wide)**
- A finger was recognised (tokens: user, user ID, finger, scanner ID, …)
- A finger of *[user]* was recognised
- A finger was recognised but blocked (time schedule or deactivated user, with the reason)
- An unknown finger was scanned
- Digital input *[n]* was triggered (0 = any input)

**Flow conditions**
- *[user]* was (not) recognised in the last *[x]* minutes
- Someone was (not) recognised in the last *[x]* minutes

**Device "ekey bionyx"** (one per ekey system: the control unit)
- Last user, last finger, last result, last event
- "Unknown finger" alarm (active for 30 seconds after an unknown scan)
- The same triggers as above, for this ekey system (all its scanners)

**Settings page**
- Shows the URL to enter in the ekey app, and whether the receiver is running
- Security: secret token, allowed ekey control units and a log of rejected requests
- User list: IDs appear automatically, you give them a name
- Import names from the ekey app's JSON system export (best effort)
- **Test buttons** that simulate an ekey event, so you can build Flows without hardware
- Log of the last 25 events

## Installation

```bash
npm install -g homey
homey login
homey select          # choose your Homey (SHS or Pro)
homey app run         # development mode, or:
homey app install
```

## Setting up ekey

1. Put the ekey system in **plus mode** on your network (LAN/WLAN).
2. Open the **ekey bionyx app** → Settings (user icon) → **Smart home connections** → **Notification API** → **Configuration**.
3. Fill in the fields as the Homey app shows them when you add the scanner (*Add device → ekey bionyx*), or on the settings page. Both have copy buttons:

| ekey field | Secure (HTTPS) – recommended | Simple (HTTP) |
|---|---|---|
| **URL** | `https://<homey-ip>:8766` | `http://<homey-ip>:8765` |
| **Timeout** | keep the default (e.g. 6.0 s) | keep the default |
| **Security level** | **TlsAllowSelfSigned** | **AllowHttp** |
| **Verification** | **No verification**. The ekey app rejects a token made by Homey ("Invalid access token"). Not *OAuth verification*. | same |

4. Scan a finger. The user appears on the settings page; give them a name.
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

The settings page has the buttons *Finger recognised*, *Recognised, blocked*, *Unknown finger* and *Digital input*. They use the example IDs from the ekey documentation, so you can also add the device and try out your Flows.

Or with curl from your network:

```bash
curl -X POST http://<homey-ip>:8765/api/notification/finger \
  -H "Authorization: Bearer <token-from-settings-page>" \
  -H 'Content-Type: application/json' \
  -d '{"type":10,"result":10,"detail":null,"time":"2026-12-07T10:22:58Z","ctlDevId":"4500080101000035","acqDevId":"4500070101000025","params":{"userId":"tKlLpvUa","fingerIndex":2}}'
```

Unit tests (no Homey needed): `npm test`.

The manifest is built from `.homeycompose/` and `drivers/reader/driver*.compose.json` (the scanner's own Flow cards live in `driver.flow.compose.json`). `homey app build` regenerates `app.json`; without the CLI you can run `node test/compose.js`. Bump the version in `.homeycompose/app.json`, `package.json` and `package-lock.json`.

**Publishing without the CLI** (e.g. from an iPad): add your Personal Access Token from the Homey Developer Tools as the repository secret `HOMEY_PAT`, then run *Actions → Publish to Homey → Run workflow* on `main`. Afterwards, submit the version for certification in the Developer Tools.

## References

- ekey developer forum: Notification API documentation (developer.ekey.net)
- Payload fields: `type` (10 finger / 20 input), `result` (10 match, 20 filtered, 30 no match), `detail`, `ctlDevId`, `acqDevId`, `params.userId`, `params.fingerIndex` (-5…5), `params.inputNumber`, `params.trigger`.

## Support & feedback

Questions, bug reports and test results are welcome in the [Homey Community topic](https://community.homey.app/t/app-pro-ekey-bionyx-for-homey/163191) or as a [GitHub issue](https://github.com/XeNoN6211/homey-ekey-bionyx/issues).

## License

MIT © Paul Persoon-van Klooster

## Credits

- **Paul Persoon-van Klooster**: author
- **Stefan Schouten**: co-developer and tester

This app is an independent project and is not affiliated with ekey biometric systems GmbH.

## Releases

Every merge to `main` with a new version in `app.json` automatically creates a GitHub release (`vX.Y.Z`) with the changelog text and a source zip (see `.github/workflows/release.yml`).
