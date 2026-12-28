'use strict';

const Homey = require('homey');
const NotificationServer = require('./lib/NotificationServer');
const { generateSelfSignedCert } = require('./lib/selfSignedCert');
const { Guard, generateToken, normaliseIp } = require('./lib/Guard');
const {
  parseNotification, validateNotification, fingerName, resultText, detailText, extractUsersFromExport, extractDevicesFromExport, extractSystemName,
} = require('./lib/ekey');

const DEFAULT_PORT = 8765;
const DEFAULT_HTTPS_PORT = 8766;
// The cloud connection (ekey Third-Party API) needs an OAuth client from ekey.
// Until that is available, the Cloud tab on the settings page stays hidden.
const CLOUD_AVAILABLE = false;
const MAX_LOG = 25;
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;
// User id used by the test buttons on the settings page.
const TEST_USER_ID = 'test';
// The example user id from the ekey documentation, used by the test buttons
// before 1.2.7. Removed on start when it never got a name.
const OLD_TEST_USER_ID = 'tKlLpvUa';

class EkeyBionyxApp extends Homey.App {

  async onInit() {
    // Recent recognitions for the "recognised in the last x minutes" conditions.
    // Kept in the settings, so they survive a restart of Homey or the app.
    const saved = this.homey.settings.get('recentMatches');
    this.recentMatches = Array.isArray(saved) ? saved : []; // [{ userId, at }]
    this._pruneRecent();
    this.lastError = null;
    this._removeOldTestUser();

    this._registerFlowCards();

    this._ensureToken();
    this.learnUntil = 0;
    this.guard = new Guard({
      getToken: () => this.getToken(),
      getAllowedIps: () => this.getAllowedIps(),
      setAllowedIps: ips => {
        this.homey.settings.set('allowedIps', ips);
        this.learnUntil = 0; // one new control unit per "allow" click
      },
      isLearning: () => Date.now() < this.learnUntil,
      allowNoToken: () => this.getAllowNoToken(),
      log: (...args) => this.log(...args),
    });

    const serverOpts = {
      onNotification: (kind, body) => this.handleNotification(kind, body),
      // Strict: only real ekey notifications are handled, and only they can
      // get their sender address learned as the ekey control unit.
      validate: (kind, body) => { validateNotification(body, kind); },
      isAuthorized: req => this.guard.check(req),
      log: (...args) => this.log(...args),
      error: (...args) => this.error(...args),
    };
    this.server = new NotificationServer(serverOpts); // HTTP
    this.tlsServer = new NotificationServer(serverOpts); // HTTPS
    await this._startServer();

    this.log('ekey bionyx app started');
  }

  async onUninit() {
    if (this.server) await this.server.stop();
    if (this.tlsServer) await this.tlsServer.stop();
  }

  /* ------------------------------------------------------------------ */
  /* Settings helpers                                                    */
  /* ------------------------------------------------------------------ */

  getPort() {
    const port = Number(this.homey.settings.get('port'));
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_PORT;
  }

  getHttpsPort() {
    const port = Number(this.homey.settings.get('httpsPort'));
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_HTTPS_PORT;
  }

  getAllowedIps() {
    const ips = this.homey.settings.get('allowedIps');
    return Array.isArray(ips) ? ips : [];
  }

  /** Create the secret token on first start (used when a message carries a token). */
  _ensureToken() {
    if (!this.getToken()) {
      this.homey.settings.set('token', generateToken());
      this.log('Generated a new access token');
    }
  }

  /**
   * The ekey app's "Access token" option does not accept tokens made by
   * Homey, so by default messages without a token are accepted, but only from
   * the address of the ekey control unit. Can be switched off on the
   * settings page.
   */
  getAllowNoToken() {
    return this.homey.settings.get('allowNoToken') !== false;
  }

  /** Pick the text for Homey's language: { en, nl, de }. English is the fallback. */
  _t(texts) {
    return texts[this.homey.i18n.getLanguage()] || texts.en;
  }

  getToken() {
    const token = this.homey.settings.get('token');
    return typeof token === 'string' ? token.trim() : '';
  }

  getUsers() {
    return this.homey.settings.get('users') || {};
  }

  getSeenDevices() {
    return this.homey.settings.get('devices') || {};
  }

  getEventLog() {
    return this.homey.settings.get('eventLog') || [];
  }

  userName(userId) {
    if (!userId) return '';
    const user = this.getUsers()[userId];
    return (user && user.name) || userId;
  }

  async _localIp() {
    try {
      const address = await this.homey.cloud.getLocalAddress();
      return address ? String(address).split(':')[0] : null;
    } catch (err) {
      return null;
    }
  }

  /**
   * Self-signed certificate for the HTTPS receiver. Created once and kept in
   * the app settings, so a pinned certificate in the ekey app stays valid.
   */
  async getTls({ regenerate = false } = {}) {
    let tls = this.homey.settings.get('tls');
    if (!regenerate && tls && tls.key && tls.cert) return tls;
    const ip = await this._localIp();
    const generated = generateSelfSignedCert({
      commonName: ip ? `Homey ${ip}` : 'Homey ekey bionyx',
      ips: ip ? [ip] : [],
      dnsNames: ['homey.local'],
    });
    tls = { ...generated, ip: ip || null, createdAt: new Date().toISOString() };
    this.homey.settings.set('tls', tls);
    this.log(`New self-signed certificate created (${generated.fingerprint256})`);
    return tls;
  }

  async _startServer() {
    const errors = [];
    const port = this.getPort();
    try {
      await this.server.start(port);
    } catch (err) {
      errors.push(`HTTP port ${port}: ${err.message}`);
      this.error('Could not start HTTP receiver:', err.message);
    }
    const httpsPort = this.getHttpsPort();
    try {
      const tls = await this.getTls();
      await this.tlsServer.start(httpsPort, tls);
    } catch (err) {
      errors.push(`HTTPS port ${httpsPort}: ${err.message}`);
      this.error('Could not start HTTPS receiver:', err.message);
    }
    this.lastError = errors.length ? errors.join(' / ') : null;
  }

  async newToken() {
    this.homey.settings.set('token', generateToken());
    return this.getStatus();
  }

  async regenerateCertificate() {
    await this.getTls({ regenerate: true });
    await this._startServer();
    return this.getStatus();
  }

  async setConfig({
    port, httpsPort, token, allowNoToken,
  }) {
    const checkPort = value => {
      const p = Number(value);
      if (!Number.isInteger(p) || p < 1024 || p > 65535) {
        throw new Error(this._t({
          en: 'Port must be a number between 1024 and 65535',
          nl: 'De poort moet een getal tussen 1024 en 65535 zijn',
          de: 'Der Port muss eine Zahl zwischen 1024 und 65535 sein',
        }));
      }
      return p;
    };
    // Validate everything first, so an invalid value never leaves a half-saved config.
    const newPort = port !== undefined ? checkPort(port) : this.getPort();
    const newHttpsPort = httpsPort !== undefined ? checkPort(httpsPort) : this.getHttpsPort();
    if (newPort === newHttpsPort) {
      throw new Error(this._t({
        en: 'HTTP and HTTPS port must be different',
        nl: 'De HTTP- en HTTPS-poort moeten verschillend zijn',
        de: 'HTTP- und HTTPS-Port müssen unterschiedlich sein',
      }));
    }
    let newToken = null;
    if (token !== undefined) {
      newToken = String(token || '').trim();
      if (newToken.length < 16) {
        throw new Error(this._t({
          en: 'The token must be at least 16 characters',
          nl: 'Het token moet minstens 16 tekens lang zijn',
          de: 'Der Token muss mindestens 16 Zeichen lang sein',
        }));
      }
    }

    const portsChanged = newPort !== this.getPort() || newHttpsPort !== this.getHttpsPort();
    this.homey.settings.set('port', newPort);
    this.homey.settings.set('httpsPort', newHttpsPort);
    if (newToken !== null) this.homey.settings.set('token', newToken);
    if (allowNoToken !== undefined) this.homey.settings.set('allowNoToken', !!allowNoToken);
    if (portsChanged) await this._startServer();
    return this.getStatus();
  }

  /** Allow one new ekey control unit address to be learned for 10 minutes. */
  async allowNewController() {
    this.learnUntil = Date.now() + 10 * 60 * 1000;
    return this.getStatus();
  }

  async removeAllowedIp(ip) {
    const target = normaliseIp(ip);
    this.homey.settings.set('allowedIps', this.getAllowedIps().filter(x => x !== target));
    return this.getStatus();
  }

  /* ------------------------------------------------------------------ */
  /* Notification handling                                               */
  /* ------------------------------------------------------------------ */

  /**
   * @param {'finger'|'input'} kind
   * @param {string|object} body
   * @param {{simulated?: boolean}} [opts]
   */
  async handleNotification(kind, body, { simulated = false } = {}) {
    const evt = parseNotification(body, kind);
    const lang = this.homey.i18n.getLanguage();
    const nowIso = new Date().toISOString();

    this._rememberDevices(evt, nowIso, simulated);
    if (evt.type === 'finger' && evt.userId) this._rememberUser(evt, nowIso, { simulated, lang });

    const tokens = this._buildTokens(evt, lang);
    const state = { userId: evt.userId || '' };

    this._appendLog({
      at: nowIso,
      type: evt.type,
      result: evt.result,
      user: tokens.user_name || '',
      userId: evt.userId || '',
      finger: evt.type === 'finger' ? tokens.finger : '',
      reason: tokens.reason || '',
      input: evt.inputNumber,
      reader: evt.acqDevId || '',
      controller: evt.ctlDevId || '',
      simulated: simulated || undefined,
    });

    this.log(`Event ${evt.type}/${evt.result} user=${evt.userId || '-'} reader=${evt.acqDevId || '-'}`);

    // App-wide flow cards
    const triggers = [];
    if (evt.type === 'finger') {
      if (evt.result === 'match') {
        this.recentMatches.push({ userId: evt.userId, at: Date.now() });
        this._pruneRecent();
        this.homey.settings.set('recentMatches', this.recentMatches);
        triggers.push(this.fingerRecognized.trigger(tokens, state));
        triggers.push(this.fingerRecognizedUser.trigger(tokens, state));
      } else if (evt.result === 'filtered') {
        triggers.push(this.fingerFiltered.trigger(tokens, state));
      } else if (evt.result === 'nomatch') {
        triggers.push(this.fingerUnknown.trigger(tokens, state));
      }
    } else {
      triggers.push(this.digitalInput.trigger(tokens, { inputNumber: evt.inputNumber }));
    }

    // Device-specific cards / capabilities
    const driver = this.homey.drivers.getDriver('reader');
    const ids = new Set([evt.acqDevId, evt.ctlDevId].filter(Boolean));
    for (const device of driver.getDevices()) {
      if (ids.has(device.getData().id)) {
        triggers.push(device.onEkeyEvent(evt, tokens, state).catch(err => this.error(err)));
      }
    }

    await Promise.all(triggers.map(p => Promise.resolve(p).catch(err => this.error('Trigger failed:', err.message))));
    return evt;
  }

  _buildTokens(evt, lang) {
    const time = evt.time || '';
    if (evt.type === 'input') {
      return {
        input_number: evt.inputNumber !== null ? evt.inputNumber : 0,
        trigger: evt.trigger || '',
        result: resultText(evt.result, lang),
        reason: detailText(evt.detailCode, lang),
        controller_id: evt.ctlDevId || '',
        time,
      };
    }
    return {
      user_name: evt.userId ? this.userName(evt.userId) : '',
      user_id: evt.userId || '',
      finger: fingerName(evt.fingerIndex, lang),
      finger_index: evt.fingerIndex !== null ? evt.fingerIndex : 0,
      result: resultText(evt.result, lang),
      reason: detailText(evt.detailCode, lang),
      reader_name: (evt.acqDevId && this.getDeviceNames()[evt.acqDevId]) || '',
      system_name: this.systemNameFor(evt),
      reader_id: evt.acqDevId || '',
      controller_id: evt.ctlDevId || '',
      time,
    };
  }

  _rememberDevices(evt, nowIso, simulated) {
    const devices = this.getSeenDevices();
    const touch = (id, role, controller) => {
      if (!id) return;
      const entry = devices[id] || { roles: [], simulated };
      if (!simulated) entry.simulated = false; // a real message makes it a real device
      if (!entry.roles.includes(role)) entry.roles.push(role);
      if (controller && controller !== id) entry.controller = controller;
      entry.lastSeen = nowIso;
      devices[id] = entry;
    };
    touch(evt.acqDevId, evt.type === 'input' ? 'controller' : 'reader', evt.ctlDevId);
    touch(evt.ctlDevId, 'controller');
    this.homey.settings.set('devices', devices);
  }

  _rememberUser(evt, nowIso, { simulated = false, lang = 'en' } = {}) {
    const users = this.getUsers();
    const entry = users[evt.userId] || { name: '' };
    if (simulated && !entry.name) entry.name = ({ nl: 'Testgebruiker', de: 'Testbenutzer' })[lang] || 'Test user';
    entry.lastSeen = nowIso;
    if (evt.fingerIndex) {
      entry.fingers = Array.from(new Set([...(entry.fingers || []), evt.fingerIndex])).sort((a, b) => a - b);
    }
    users[evt.userId] = entry;
    this.homey.settings.set('users', users);
  }

  _appendLog(entry) {
    const log = this.getEventLog();
    log.unshift(entry);
    this.homey.settings.set('eventLog', log.slice(0, MAX_LOG));
  }

  _pruneRecent() {
    const cutoff = Date.now() - RECENT_WINDOW_MS;
    this.recentMatches = this.recentMatches.filter(m => m && m.at >= cutoff);
  }

  /** Before 1.2.7 the test buttons added an unnamed user with ekey's example id. */
  _removeOldTestUser() {
    const users = this.getUsers();
    const old = users[OLD_TEST_USER_ID];
    if (old && !old.name) {
      delete users[OLD_TEST_USER_ID];
      this.homey.settings.set('users', users);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Flow cards                                                          */
  /* ------------------------------------------------------------------ */

  _userAutocomplete(query) {
    const q = (query || '').toLowerCase();
    const users = this.getUsers();
    const noName = this._t({ en: 'No name set yet', nl: 'Nog geen naam ingesteld', de: 'Noch kein Name festgelegt' });
    const list = Object.keys(users).map(id => ({
      id,
      name: users[id].name || id,
      description: users[id].name ? `ID ${id}` : noName,
    }));
    return list
      .filter(u => !q || u.name.toLowerCase().includes(q) || u.id.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  _registerFlowCards() {
    const autocomplete = query => this._userAutocomplete(query);
    const userMatches = (args, state) => !!(args.user && state.userId && args.user.id === state.userId);

    this.fingerRecognized = this.homey.flow.getTriggerCard('finger_recognized');
    this.fingerRecognizedUser = this.homey.flow.getTriggerCard('finger_recognized_user');
    this.fingerRecognizedUser
      .registerRunListener(userMatches)
      .registerArgumentAutocompleteListener('user', autocomplete);
    this.fingerFiltered = this.homey.flow.getTriggerCard('finger_filtered');
    this.fingerUnknown = this.homey.flow.getTriggerCard('finger_unknown');
    this.digitalInput = this.homey.flow.getTriggerCard('digital_input');
    this.digitalInput.registerRunListener((args, state) => {
      const wanted = Number(args.input);
      return !wanted || wanted === state.inputNumber;
    });

    this.homey.flow.getConditionCard('user_recognized_recently')
      .registerRunListener(args => {
        this._pruneRecent();
        const minutes = Math.max(1, Number(args.minutes) || 1);
        const cutoff = Date.now() - minutes * 60 * 1000;
        // The chosen user may have been deleted since the Flow was made.
        if (!args.user || !args.user.id) return false;
        return this.recentMatches.some(m => m.userId === args.user.id && m.at >= cutoff);
      })
      .registerArgumentAutocompleteListener('user', autocomplete);

    this.homey.flow.getConditionCard('anyone_recognized_recently')
      .registerRunListener(args => {
        this._pruneRecent();
        const minutes = Math.max(1, Number(args.minutes) || 1);
        const cutoff = Date.now() - minutes * 60 * 1000;
        return this.recentMatches.some(m => m.at >= cutoff);
      });

    // Device trigger cards: filter on user where applicable
    this.homey.flow.getDeviceTriggerCard('reader_finger_recognized_user')
      .registerRunListener(userMatches)
      .registerArgumentAutocompleteListener('user', autocomplete);
  }

  /* ------------------------------------------------------------------ */
  /* Settings page API                                                   */
  /* ------------------------------------------------------------------ */

  async getStatus() {
    const ip = await this._localIp();
    const port = this.getPort();
    const httpsPort = this.getHttpsPort();
    const tls = this.homey.settings.get('tls') || {};
    return {
      listening: this.server ? this.server.listening : false,
      httpsListening: this.tlsServer ? this.tlsServer.listening : false,
      port,
      httpsPort,
      allowedIps: this.getAllowedIps(),
      learning: Date.now() < this.learnUntil,
      learnUntil: this.learnUntil ? new Date(this.learnUntil).toISOString() : null,
      security: this.guard ? this.guard.status() : { rejectedCount: 0, rejected: [] },
      token: this.getToken(),
      allowNoToken: this.getAllowNoToken(),
      ip,
      baseUrl: ip ? `http://${ip}:${port}` : null,
      httpsBaseUrl: ip ? `https://${ip}:${httpsPort}` : null,
      // Public certificate only; the private key never leaves the app.
      certificate: tls.cert || null,
      certificateFingerprint: tls.fingerprint256 || null,
      certificateIp: tls.ip || null,
      certificateValidTo: tls.validTo || null,
      cloudAvailable: CLOUD_AVAILABLE,
      lastError: this.lastError,
      devices: this.getSeenDevices(),
      users: this.getUsers(),
      deviceNameCount: Object.keys(this.getDeviceNames()).length + Object.keys(this.getSystemNames()).length,
      eventLog: this.getEventLog(),
    };
  }

  async setUserName(userId, name) {
    if (!userId) throw new Error('Missing user id');
    const users = this.getUsers();
    const entry = users[userId] || {};
    entry.name = String(name || '').trim();
    users[userId] = entry;
    this.homey.settings.set('users', users);
    return users;
  }

  async deleteUser(userId) {
    const users = this.getUsers();
    delete users[userId];
    this.homey.settings.set('users', users);
    return users;
  }

  /** Forget all users and the device and system names from the system export. */
  async clearUsers() {
    this.homey.settings.set('users', {});
    this.homey.settings.set('deviceNames', {});
    this.homey.settings.set('systemNames', {});
    return {};
  }

  /**
   * Import names from an ekey bionyx system export. With dryRun nothing is
   * saved; the settings page uses that to show what would be imported.
   */
  async importExport(json, { dryRun = false } = {}) {
    let found;
    let devices;
    let system;
    try {
      found = extractUsersFromExport(json);
      devices = extractDevicesFromExport(json);
      system = extractSystemName(json);
    } catch (err) {
      throw new Error(this._t({
        en: 'This is not a valid ekey system export (JSON). Paste the complete export from the ekey bionyx app.',
        nl: 'Dit is geen geldige ekey-systeemexport (JSON). Plak de volledige export uit de ekey bionyx-app.',
        de: 'Das ist kein gültiger ekey-Systemexport (JSON). Füge den vollständigen Export aus der ekey bionyx App ein.',
      }));
    }
    const preview = {
      users: Object.entries(found).map(([id, name]) => ({ id, name })),
      devices: Object.entries(devices).map(([id, name]) => ({ id, name })),
      // The system name is linked to the devices in the export; without
      // devices there is nothing to name, so it is not shown either.
      system: Object.keys(devices).length ? system : '',
    };
    if (dryRun) return preview;

    const users = this.getUsers();
    for (const [id, name] of Object.entries(found)) users[id] = { ...(users[id] || {}), name };
    this.homey.settings.set('users', users);
    if (preview.devices.length) {
      this.homey.settings.set('deviceNames', { ...this.getDeviceNames(), ...devices });
      // The system name belongs to every device of this export; the ekey
      // device in Homey (the control unit) is named after it when paired.
      if (system) {
        const systems = { ...this.getSystemNames() };
        for (const id of Object.keys(devices)) {
          systems[id] = system;
          const device = this._pairedDevice(id);
          if (device && device.setSettings) await device.setSettings({ systemName: system }).catch(err => this.error(err));
        }
        this.homey.settings.set('systemNames', systems);
      }
    }
    return {
      imported: preview.users.length, devicesImported: preview.devices.length, users,
    };
  }

  /** Names of ekey scanners and control units, from the system export. */
  getDeviceNames() {
    return this.homey.settings.get('deviceNames') || {};
  }

  /** deviceId -> name of the ekey system it belongs to, from the system export. */
  getSystemNames() {
    return this.homey.settings.get('systemNames') || {};
  }

  /** The paired ekey device in Homey for an id (control unit or scanner), if any. */
  _pairedDevice(id) {
    if (!id) return null;
    try {
      return this.homey.drivers.getDriver('reader').getDevices().find(d => d.getData().id === id) || null;
    } catch (err) {
      return null;
    }
  }

  /**
   * Name of the ekey system an event came from: the name set in the device's
   * settings wins, then the name from the system export.
   */
  systemNameFor(evt) {
    for (const id of [evt.ctlDevId, evt.acqDevId]) {
      const device = this._pairedDevice(id);
      const own = device && device.getSetting && device.getSetting('systemName');
      if (typeof own === 'string' && own.trim()) return own.trim();
    }
    const systems = this.getSystemNames();
    return systems[evt.ctlDevId] || systems[evt.acqDevId] || '';
  }

  async clearLog() {
    this.homey.settings.set('eventLog', []);
    return [];
  }

  /** Recent recognitions, also used by the condition cards (for tests). */
  getRecentMatches() {
    this._pruneRecent();
    return this.recentMatches.slice();
  }

  async simulate(kind) {
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const base = {
      time: now,
      ctlDevId: '4500080101000035',
      acqDevId: '4500070101000025',
    };
    const bodies = {
      match: {
        ...base, type: 10, result: 10, detail: null, params: { userId: TEST_USER_ID, fingerIndex: 2 },
      },
      filtered: {
        ...base, type: 10, result: 20, detail: 20, params: { userId: TEST_USER_ID, fingerIndex: 2 },
      },
      nomatch: {
        ...base, type: 10, result: 30, detail: null, params: { userId: null, fingerIndex: null },
      },
      input: {
        ...base, acqDevId: base.ctlDevId, type: 20, result: 20, detail: 10, params: { inputNumber: 1, trigger: 'posedge' },
      },
    };
    const body = bodies[kind];
    if (!body) throw new Error(`Unknown simulation "${kind}"`);
    await this.handleNotification(kind === 'input' ? 'input' : 'finger', JSON.stringify(body), { simulated: true });
    return this.getStatus();
  }

}

module.exports = EkeyBionyxApp;
