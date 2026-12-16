'use strict';

const Homey = require('homey');

class ReaderDriver extends Homey.Driver {

  async onInit() {
    this.log('ekey reader driver initialised');
  }

  /**
   * Pairing starts with a setup view that shows exactly what to fill in on
   * the ekey app's Configuration screen, then lists the devices that have
   * sent a valid notification.
   */
  async onPair(session) {
    session.setHandler('getSetup', async () => {
      const s = await this.homey.app.getStatus();
      return {
        httpsBaseUrl: s.httpsBaseUrl,
        baseUrl: s.baseUrl,
        httpsPort: s.httpsPort,
        port: s.port,
        token: s.token,
        certificate: s.certificate,
        httpsListening: s.httpsListening,
        listening: s.listening,
        seenDevices: Object.keys(s.devices || {}).length,
      };
    });
    session.setHandler('list_devices', async () => this.onPairListDevices());
  }

  /**
   * ekey devices cannot be discovered actively. Every device id that has sent
   * a notification to Homey is remembered by the app and offered here.
   */
  async onPairListDevices() {
    const lang = this.homey.i18n.getLanguage();
    const seen = this.homey.app.getSeenDevices();
    const paired = new Set(this.getDevices().map(d => d.getData().id));

    return Object.entries(seen)
      .filter(([id]) => !paired.has(id))
      .map(([id, info]) => {
        const isReader = (info.roles || []).includes('reader');
        const label = isReader
          ? (lang === 'nl' ? 'ekey vingerscanner' : 'ekey finger scanner')
          : (lang === 'nl' ? 'ekey bedieningseenheid' : 'ekey control unit');
        const test = info.simulated ? (lang === 'nl' ? ' (test)' : ' (test)') : '';
        return {
          name: `${label} ${id.slice(-4)}${test}`,
          data: { id },
          store: { roles: info.roles || [] },
        };
      });
  }

}

module.exports = ReaderDriver;
