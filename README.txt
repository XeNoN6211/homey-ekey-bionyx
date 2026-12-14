Use your ekey bionyx fingerprint scanner in Homey Flows.

The ekey control unit sends every scan straight to Homey over your local network, using ekey's Notification API. No cloud is involved, and each event tells Homey which user and which finger were scanned.

FEATURES
- Flow triggers: a finger was recognised, a finger of a specific user was recognised, a finger was recognised but blocked (with the reason), an unknown finger was scanned, a digital input was triggered
- Flow conditions: a user, or anyone, was recognised in the last x minutes
- Scanner device showing the last user, finger, result and event time, with an "Unknown finger" alarm
- Settings page to name your users, see recent events and simulate scans, so you can build Flows without hardware

HOW TO SET UP
1. Put your ekey system in plus mode on your network.
2. In the ekey bionyx app, go to Settings, then Smart home connections, and activate the Notification API.
3. Fill in the fields exactly as this app's settings page shows them (URL, security level and verification). Recommended: https://<homey-ip>:8766 with security level TlsPinnedCertificate. Do not choose TlsWithCACheck.
4. Scan a finger, give the user a name on the settings page, and add the scanner via Add device.

GOOD TO KNOW
- The ekey Notification API is read-only: Homey cannot open the door.
- On Homey Self-Hosted Server in Docker, ports 8765 and 8766 must be reachable from your network.

This app is an independent project and is not affiliated with ekey biometric systems GmbH.

Questions or feedback? Join the Homey Community topic: https://community.homey.app/t/app-pro-ekey-bionyx-for-homey-testers-needed/163191
