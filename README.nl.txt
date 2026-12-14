Gebruik je ekey bionyx-vingerscanner in Homey Flows.

De ekey-bedieningseenheid stuurt elke scan via je lokale netwerk rechtstreeks naar Homey, met de Notification API van ekey. Er komt geen cloud aan te pas, en bij elk event weet Homey welke gebruiker en welke vinger gescand is.

FUNCTIES
- Flow-triggers: een vinger is herkend, een vinger van een bepaalde gebruiker is herkend, een vinger is herkend maar geweigerd (met de reden), een onbekende vinger is gescand, een digitale ingang is geactiveerd
- Flow-condities: een gebruiker, of iemand, is herkend in de afgelopen x minuten
- Scanner-apparaat met de laatste gebruiker, vinger, resultaat en tijd, en een alarm "Onbekende vinger"
- Instellingenpagina om gebruikers een naam te geven, recente events te zien en scans te simuleren, zodat je Flows kunt bouwen zonder hardware

INSTELLEN
1. Zet je ekey-systeem in plus-modus op je netwerk.
2. Ga in de ekey bionyx-app naar Instellingen, dan Smart Home-verbindingen, en activeer de Notification API.
3. Vul de velden in precies zoals de instellingenpagina van deze app ze toont (URL, beveiligingsniveau en verificatie). Aanbevolen: https://<homey-ip>:8766 met beveiligingsniveau TlsPinnedCertificate. Kies niet TlsWithCACheck.
4. Scan een vinger, geef de gebruiker een naam op de instellingenpagina en voeg de scanner toe via Apparaat toevoegen.

GOED OM TE WETEN
- De ekey Notification API is alleen-lezen: Homey kan de deur niet openen.
- Op Homey Self-Hosted Server in Docker moeten poort 8765 en 8766 bereikbaar zijn vanaf je netwerk.

Deze app is een onafhankelijk project en is niet verbonden aan ekey biometric systems GmbH.

Vragen of feedback? Kijk in het Homey Community-topic: https://community.homey.app/t/app-pro-ekey-bionyx-for-homey-testers-needed/163191
