'use strict';

const Homey = require('homey');
const NotificationServer = require('./lib/NotificationServer');
const { generateSelfSignedCert } = require('./lib/selfSignedCert');
const {
  parseNotification, fingerName, resultText, detailText, extractUsersFromExport,
} = require('./lib/ekey');

const DEFAULT_PORT = 8765;
const DEFAULT_HTTPS_PORT = 8766;
const MAX_LOG = 25;
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;

class EkeyBionyxApp extends Homey.App {

  async onInit() {
    this.recentMatches = []; // [{ userId, at }]
    this.lastError = null;

    this._registerFlowCards();

    const serverOpts = {
      onNotification: (kind, body) => this.handleNotification(kind, body),
      isAuthorized: req => this.isAuthorized(req),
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

  async regenerateCertificate() {
    await this.getTls({ regenerate: true });
    await this._startServer();
    return this.getStatus();
  }

  async setConfig({ port, httpsPort, token }) {
    const checkPort = value => {
      const p = Number(value);
      if (!Number.isInteger(p) || p < 1024 || p > 65535) {
        throw new Error('Port must be a number between 1024 and 65535');
      }
      return p;
    };
    const newPort = port !== undefined ? checkPort(port) : this.getPort();
    const newHttpsPort = httpsPort !== undefined ? checkPort(httpsPort) : this.getHttpsPort();
    if (newPort === newHttpsPort) throw new Error('HTTP and HTTPS port must be different');
    this.homey.settings.set('port', newPort);
    this.homey.settings.set('httpsPort', newHttpsPort);
    if (token !== undefined) {
      this.homey.settings.set('token', String(token || '').trim());
    }
    await this._startServer();
    return this.getStatus();
  }

  /**
   * Optional shared secret. When a token is configured the request must
   * carry it as one of:
   *   - Authorization: Bearer <token>  (ekey app: Verification = OAuth 2.0
   *     access token, with the token as access token)
   *   - Authorization: Basic base64(<anything>:<token>) or base64(<token>)
   *   - X-Api-Key: <token>
   *   - ?token=<token> in the URL
   */
  isAuthorized({ headers = {}, query = {} }) {
    const token = this.getToken();
    if (!token) return true;

    if (query.token && query.token === token) return true;

    const apiKey = headers['x-api-key'] || headers['x-auth-token'];
    if (apiKey && apiKey === token) return true;

    const auth = headers.authorization || '';
    const [scheme, value = ''] = auth.split(' ');
    if (/^bearer$/i.test(scheme) && value.trim() === token) return true;
    if (/^basic$/i.test(scheme)) {
      try {
        const decoded = Buffer.from(value.trim(), 'base64').toString('utf8');
        const password = decoded.includes(':') ? decoded.slice(decoded.indexOf(':') + 1) : decoded;
        if (password === token || decoded === token) return true;
      } catch (err) {
        return false;
      }
    }
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Notification handling                                               */
  /* ------------------------------------------------------------------ */

  async handleNotification(kind, body) {
    const evt = parseNotification(body, kind);
    const lang = this.homey.i18n.getLanguage();
    const nowIso = new Date().toISOString();

    this._rememberDevices(evt, nowIso);
    if (evt.type === 'finger' && evt.userId) this._rememberUser(evt, nowIso);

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
    });

    this.log(`Event ${evt.type}/${evt.result} user=${evt.userId || '-'} reader=${evt.acqDevId || '-'}`);

    // App-wide flow cards
    const triggers = [];
    if (evt.type === 'finger') {
      if (evt.result === 'match') {
        this.recentMatches.push({ userId: evt.userId, at: Date.now() });
        this._pruneRecent();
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
      reader_id: evt.acqDevId || '',
      controller_id: evt.ctlDevId || '',
      time,
    };
  }

  _rememberDevices(evt, nowIso) {
    const devices = this.getSeenDevices();
    const touch = (id, role) => {
      if (!id) return;
      const entry = devices[id] || { roles: [] };
      if (!entry.roles.includes(role)) entry.roles.push(role);
      entry.lastSeen = nowIso;
      devices[id] = entry;
    };
    touch(evt.acqDevId, evt.type === 'input' ? 'controller' : 'reader');
    touch(evt.ctlDevId, 'controller');
    this.homey.settings.set('devices', devices);
  }

  _rememberUser(evt, nowIso) {
    const users = this.getUsers();
    const entry = users[evt.userId] || { name: '' };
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
    this.recentMatches = this.recentMatches.filter(m => m.at >= cutoff);
  }

  /* ------------------------------------------------------------------ */
  /* Flow cards                                                          */
  /* ------------------------------------------------------------------ */

  _userAutocomplete(query) {
    const q = (query || '').toLowerCase();
    const lang = this.homey.i18n.getLanguage();
    const users = this.getUsers();
    const list = Object.keys(users).map(id => ({
      id,
      name: users[id].name || id,
      description: users[id].name ? `ID ${id}` : (lang === 'nl' ? 'Nog geen naam ingesteld' : 'No name set yet'),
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
    let localAddress = null;
    try {
      localAddress = await this.homey.cloud.getLocalAddress();
    } catch (err) {
      // not available on every platform
    }
    const ip = localAddress ? String(localAddress).split(':')[0] : null;
    const port = this.getPort();
    const httpsPort = this.getHttpsPort();
    const tls = this.homey.settings.get('tls') || {};
    return {
      listening: this.server ? this.server.listening : false,
      httpsListening: this.tlsServer ? this.tlsServer.listening : false,
      port,
      httpsPort,
      tokenSet: !!this.getToken(),
      token: this.getToken(),
      ip,
      baseUrl: ip ? `http://${ip}:${port}` : null,
      httpsBaseUrl: ip ? `https://${ip}:${httpsPort}` : null,
      // Public certificate only; the private key never leaves the app.
      certificate: tls.cert || null,
      certificateFingerprint: tls.fingerprint256 || null,
      certificateIp: tls.ip || null,
      certificateValidTo: tls.validTo || null,
      homeyApiBaseUrl: localAddress ? `http://${localAddress}/api/app/${this.homey.manifest.id}` : null,
      lastError: this.lastError,
      devices: this.getSeenDevices(),
      users: this.getUsers(),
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

  async importExport(json) {
    const found = extractUsersFromExport(json);
    const users = this.getUsers();
    let count = 0;
    for (const [id, name] of Object.entries(found)) {
      users[id] = { ...(users[id] || {}), name };
      count++;
    }
    this.homey.settings.set('users', users);
    return { imported: count, users };
  }

  async clearLog() {
    this.homey.settings.set('eventLog', []);
    return [];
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
        ...base, type: 10, result: 10, detail: null, params: { userId: 'tKlLpvUa', fingerIndex: 2 },
      },
      filtered: {
        ...base, type: 10, result: 20, detail: 20, params: { userId: 'tKlLpvUa', fingerIndex: 2 },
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
    await this.handleNotification(kind === 'input' ? 'input' : 'finger', JSON.stringify(body));
    return this.getStatus();
  }

}

module.exports = EkeyBionyxApp;
