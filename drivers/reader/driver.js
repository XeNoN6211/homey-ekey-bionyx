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
        allowNoToken: s.allowNoToken,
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
   * a notification to Homey is remembered by the app.
   *
   * Every scan reaches Homey through the control unit, which also sends the id
   * of the scanner. So one ekey system is one Homey device: the control unit.
   * It receives the events of all its scanners. A scanner is only offered on
   * its own when no control unit id came with its messages. Scanners that were
   * paired before 1.2.5 keep working.
   */
  async onPairListDevices() {
    const seen = this.homey.app.getSeenDevices();
    const paired = new Set(this.getDevices().map(d => d.getData().id));
    const entries = Object.entries(seen);
    const isController = info => (info.roles || []).includes('controller');

    const coveredByOldScanner = id => entries.some(([rid, r]) => r.controller === id && paired.has(rid));
    const controllers = entries.filter(([id, info]) => isController(info) && !coveredByOldScanner(id));
    const loneReaders = entries.filter(([, info]) => !isController(info)
      && !(info.controller && seen[info.controller]));
    const offer = [...controllers, ...loneReaders].filter(([id]) => !paired.has(id));

    const several = offer.length > 1;
    const names = this.homey.app.getDeviceNames();
    const systems = this.homey.app.getSystemNames();
    return offer.map(([id, info]) => {
      const test = info.simulated ? ' (test)' : '';
      const suffix = several ? ` ${id.slice(-4)}` : '';
      // Use the names from the ekey system export when the user imported it:
      // "ekey bionyx - Home" (system name first, then the device name).
      const imported = systems[id] || names[id];
      // With an imported name the user has said which system this is, so the
      // "(test)" marker (seen only through the test buttons) is left out.
      return {
        name: imported ? `ekey bionyx - ${imported}` : `ekey bionyx${suffix}${test}`,
        data: { id },
        settings: { systemName: systems[id] || '', controllerId: id },
        store: { roles: info.roles || [] },
      };
    });
  }

}

module.exports = ReaderDriver;
