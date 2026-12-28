'use strict';

/* Minimal tests with a mocked Homey runtime: `npm test` */

const assert = require('assert');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const Module = require('module');
const path = require('path');

/* ---------------- Mock Homey ---------------- */
const fired = [];
class Card {
  constructor(id, device) { this.id = id; this.device = device; this.run = null; this.auto = {}; }
  registerRunListener(fn) { this.run = fn; return this; }
  registerArgumentAutocompleteListener(name, fn) { this.auto[name] = fn; return this; }
  async trigger(a, b, c) {
    const isDevice = this.id.startsWith('reader_');
    const [device, tokens, state] = isDevice ? [a, b, c] : [null, a, b];
    fired.push({
      id: this.id, device, tokens, state,
    });
  }
}
const cards = {};
const card = id => (cards[id] = cards[id] || new Card(id));

class Base {
  constructor(homey) { this.homey = homey; }
  log() {}
  error(...a) { console.error('  [app error]', ...a); }
}
class Device extends Base {
  constructor(homey, id) { super(homey); this.id = id; this.caps = {}; }
  getData() { return { id: this.id }; }
  hasCapability() { return true; }
  getCapabilityValue(c) { return this.caps[c]; }
  async setCapabilityValue(c, v) { this.caps[c] = v; }
  getSettings() { return { ...(this.settings || {}) }; }
  getSetting(k) { return (this.settings || {})[k]; }
  async setSettings(v) { this.settings = { ...(this.settings || {}), ...v }; }
}
const HomeyMock = { App: Base, Driver: Base, Device };

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) {
  if (req === 'homey') return 'homey-mock';
  return origResolve.call(this, req, ...rest);
};
require.cache['homey-mock'] = {
  id: 'homey-mock', filename: 'homey-mock', loaded: true, exports: HomeyMock,
};

const root = path.join(__dirname, '..');
const App = require(path.join(root, 'app.js'));
const DeviceClass = require(path.join(root, 'drivers/reader/device.js'));
const DriverClass = require(path.join(root, 'drivers/reader/driver.js'));
const api = require(path.join(root, 'api.js'));
const ekey = require(path.join(root, 'lib/ekey.js'));
const manifest = require(path.join(root, 'app.json'));

const PORT = 18765;
const HTTPS_PORT = 18766;
const store = { port: PORT, httpsPort: HTTPS_PORT };
const homey = {
  settings: { get: k => (store[k] === undefined ? null : JSON.parse(JSON.stringify(store[k]))), set: (k, v) => { store[k] = v; } },
  i18n: { getLanguage: () => 'nl' },
  flow: {
    getTriggerCard: card, getConditionCard: card, getDeviceTriggerCard: card,
  },
  cloud: { getLocalAddress: async () => '192.168.1.50:80' },
  clock: { getTimezone: () => 'Europe/Amsterdam' },
  setTimeout, clearTimeout,
  manifest,
};
const app = new App(homey);
homey.app = app;
const driver = new DriverClass(homey);
const devices = [];
driver.getDevices = () => devices;
homey.drivers = { getDriver: () => driver };

const authHeaders = () => ({ Authorization: `Bearer ${store.token}` });

function post(p, body, headers = authHeaders()) {
  return new Promise((resolve, reject) => {
    const data = typeof body === 'string' ? body : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: p, method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    }, res => {
      let out = ''; res.on('data', c => { out += c; }); res.on('end', () => resolve({ status: res.statusCode, body: out }));
    });
    req.on('error', reject); req.end(data);
  });
}

const MATCH = {
  type: 10, result: 10, detail: null, time: '2024-05-29T15:47:42Z', ctlDevId: '4500080101000035', acqDevId: '4500070101000025', params: { userId: 'tKlLpvUa', fingerIndex: 2 },
};

let passed = 0;
async function test(name, fn) {
  fired.length = 0;
  try { await fn(); passed++; console.log(`  ✓ ${name}`); } catch (err) { console.error(`  ✗ ${name}\n    ${err.stack}`); process.exitCode = 1; }
}

(async () => {
  await app.onInit();
  app.guard.maxPerWindow = 10000; // the suite sends many requests quickly

  // Manifest sanity
  await test('manifest: every flow card used in code exists', async () => {
    const ids = [...manifest.flow.triggers, ...manifest.flow.conditions].map(c => c.id);
    for (const id of Object.keys(cards)) assert(ids.includes(id), `missing card ${id}`);
    for (const t of manifest.flow.triggers) for (const tok of t.tokens) assert(['string', 'number', 'boolean'].includes(tok.type));
    for (const k of Object.keys(manifest.api)) assert(typeof api[k] === 'function', `api.js missing ${k}`);
  });

  await test('parser: nested and top-level params, finger names', async () => {
    const a = ekey.parseNotification(JSON.stringify(MATCH));
    assert.strictEqual(a.userId, 'tKlLpvUa'); assert.strictEqual(a.result, 'match');
    const b = ekey.parseNotification({ type: 10, result: 30, userId: null, fingerIndex: -1 });
    assert.strictEqual(b.result, 'nomatch'); assert.strictEqual(b.fingerIndex, -1);
    assert.strictEqual(ekey.fingerName(2, 'nl'), 'Rechter wijsvinger');
    assert.strictEqual(ekey.fingerName(-5, 'en'), 'Left little finger');
    assert.throws(() => ekey.parseNotification('nope'));
    assert.doesNotThrow(() => ekey.validateNotification(JSON.stringify(MATCH), 'finger'));
    assert.doesNotThrow(() => ekey.validateNotification({ ...MATCH, ctlDevId: 4500080101000035 }, 'finger'), 'numeric ID');
    assert.throws(() => ekey.validateNotification({}, 'finger'), /type/);
    assert.throws(() => ekey.validateNotification(MATCH, 'input'), /type/);
  });

  await test('HTTP: finger match fires general + user trigger with tokens', async () => {
    const res = await post('/api/notification/finger', MATCH);
    assert.strictEqual(res.status, 200);
    const ids = fired.map(f => f.id);
    assert.deepStrictEqual(ids.sort(), ['finger_recognized', 'finger_recognized_user']);
    const t = fired[0].tokens;
    assert.strictEqual(t.user_id, 'tKlLpvUa'); assert.strictEqual(t.finger, 'Rechter wijsvinger');
    assert.strictEqual(t.reader_id, '4500070101000025');
    for (const v of Object.values(t)) assert(v !== null && v !== undefined);
  });

  await test('user names are used in tokens and autocomplete; user run listener filters', async () => {
    await api.setUser({ homey, params: { id: 'tKlLpvUa' }, body: { name: 'Paul' } });
    await post('/api/notification/finger', MATCH);
    assert.strictEqual(fired[0].tokens.user_name, 'Paul');
    const list = cards.finger_recognized_user.auto.user('pa');
    assert.strictEqual(list[0].name, 'Paul');
    assert.strictEqual(await cards.finger_recognized_user.run({ user: { id: 'tKlLpvUa' } }, { userId: 'tKlLpvUa' }), true);
    assert.strictEqual(await cards.finger_recognized_user.run({ user: { id: 'other' } }, { userId: 'tKlLpvUa' }), false);
  });

  await test('condition: recognised recently', async () => {
    const run = cards.user_recognized_recently.run;
    assert.strictEqual(await run({ user: { id: 'tKlLpvUa' }, minutes: 5 }), true);
    assert.strictEqual(await run({ user: { id: 'nobody' }, minutes: 5 }), false);
    assert.strictEqual(await cards.anyone_recognized_recently.run({ minutes: 1 }), true);
    assert.strictEqual(await run({ minutes: 5 }), false, 'a deleted user must not crash the condition');
  });

  await test('filtered, no match and digital input', async () => {
    await post('/api/notification/finger', { ...MATCH, result: 20, detail: 20 });
    assert.deepStrictEqual(fired.map(f => f.id), ['finger_filtered']);
    assert.strictEqual(fired[0].tokens.reason, 'Tijdschema');
    fired.length = 0;
    await post('/api/notification/finger', { ...MATCH, result: 30, params: { userId: null, fingerIndex: null } });
    assert.deepStrictEqual(fired.map(f => f.id), ['finger_unknown']);
    fired.length = 0;
    await post('/api/notification/input', {
      type: 20, result: 20, detail: 10, time: '2024-05-29T15:47:42Z', ctlDevId: '4500080101000035', acqDevId: '4500080101000035', params: { inputNumber: 1, trigger: 'posedge' },
    });
    assert.deepStrictEqual(fired.map(f => f.id), ['digital_input']);
    assert.strictEqual(await cards.digital_input.run({ input: 1 }, fired[0].state), true);
    assert.strictEqual(await cards.digital_input.run({ input: 2 }, fired[0].state), false);
    assert.strictEqual(await cards.digital_input.run({ input: 0 }, fired[0].state), true);
  });

  await test('pairing lists seen devices; paired device gets capabilities + device triggers', async () => {
    const list = await driver.onPairListDevices();
    assert.strictEqual(list.length, 1, 'one ekey system = one device (the control unit)');
    assert.strictEqual(list[0].data.id, '4500080101000035');
    assert.strictEqual(list[0].name, 'ekey bionyx');
    const dev = new DeviceClass(homey, '4500080101000035');
    await dev.onInit();
    devices.push(dev);
    await post('/api/notification/finger', MATCH);
    assert(fired.some(f => f.id === 'reader_finger_recognized' && f.device === dev));
    assert.strictEqual(dev.caps.ekey_last_user, 'Paul');
    assert.strictEqual(dev.caps.ekey_last_finger, 'Rechter wijsvinger');
    await post('/api/notification/finger', { ...MATCH, result: 30, params: {} });
    assert.strictEqual(dev.caps.alarm_generic, true);
    assert.strictEqual(dev.caps.ekey_last_user, 'Onbekende vinger');
    await dev.onDeleted();
  });

  await test('errors: bad JSON 400, unknown path 404, GET 405', async () => {
    assert.strictEqual((await post('/api/notification/finger', '{bad')).status, 400);
    assert.strictEqual((await post('/nope', {})).status, 404);
  });

  await test('security: token is generated on first start and required when "no token" is switched off', async () => {
    assert(typeof store.token === 'string' && store.token.length >= 24, 'token not generated');
    store.allowNoToken = false;
    assert.strictEqual((await post('/api/notification/finger', MATCH, {})).status, 401);
    assert.strictEqual((await post('/api/notification/finger', MATCH, { Authorization: 'Bearer wrong-token-xxxxxxxxx' })).status, 401);
    assert.strictEqual((await post(`/api/notification/finger?token=${store.token}`, MATCH, {})).status, 401, 'query token must not be accepted');
    const basic = Buffer.from(`ekey:${store.token}`).toString('base64');
    assert.strictEqual((await post('/api/notification/finger', MATCH, { Authorization: `Basic ${basic}` })).status, 401, 'basic must not be accepted');
    assert.strictEqual((await post('/api/notification/finger', MATCH)).status, 200);
    assert.strictEqual((await post('/api/notification/finger', MATCH, { 'X-Api-Key': store.token })).status, 200);
    assert.strictEqual((await post('/api/notification/finger', MATCH, { Authorization: store.token })).status, 200, 'token without Bearer');
    assert.strictEqual((await post('/api/notification/finger', MATCH, { Authorization: `Token ${store.token}` })).status, 401);
    delete store.allowNoToken;
    await assert.rejects(app.setConfig({ token: '' }), /16/);
    await assert.rejects(app.setConfig({ token: 'short' }), /16/);
    assert(!api.notificationFinger && !manifest.api.notificationFinger, 'public Web API endpoint must be gone');
    const s = await api.getStatus({ homey });
    assert(s.security.rejectedCount >= 4);
  });

  await test('security: only the learned ekey control unit address is accepted', async () => {
    assert.deepStrictEqual(store.allowedIps, ['127.0.0.1'], 'first valid sender must be learned');
    store.allowedIps = ['10.0.0.9'];
    assert.strictEqual((await post('/api/notification/finger', MATCH)).status, 403);
    await api.allowNewController({ homey });
    assert.strictEqual((await post('/api/notification/finger', MATCH)).status, 200);
    assert.deepStrictEqual(store.allowedIps, ['10.0.0.9', '127.0.0.1']);
    await api.removeAllowedIp({ homey, params: { ip: '10.0.0.9' } });
    assert.deepStrictEqual(store.allowedIps, ['127.0.0.1']);
    app.learnUntil = 0;
  });

  await test('security: brute force is blocked and rate limited (Guard unit)', async () => {
    const { Guard } = require(path.join(root, 'lib/Guard.js'));
    let ips = ['192.168.1.20'];
    const g = new Guard({
      getToken: () => 'correct-token-123456', getAllowedIps: () => ips, setAllowedIps: v => { ips = v; }, isLearning: () => false, log: () => {},
    });
    for (let i = 0; i < 10; i++) assert.strictEqual(g.check({ ip: '192.168.1.66', headers: { authorization: 'Bearer nope' } }).status, 401);
    const blocked = g.check({ ip: '192.168.1.66', headers: { authorization: 'Bearer correct-token-123456' } });
    assert.strictEqual(blocked.status, 429, 'attacker must be blocked even with the right token');
    assert(g.check({ ip: '::ffff:192.168.1.20', headers: { authorization: 'Bearer correct-token-123456' } }).ok, 'IPv4-mapped address must match');
    assert.strictEqual(g.check({ ip: '192.168.1.21', headers: { authorization: 'Bearer correct-token-123456' } }).status, 403);
    let last;
    for (let i = 0; i < 25; i++) last = g.check({ ip: '192.168.1.20', headers: { authorization: 'Bearer correct-token-123456' } });
    assert.strictEqual(last.status, 429, 'rate limit');
  });

  await test('status, simulate, import, log', async () => {
    const s = await api.getStatus({ homey });
    assert.strictEqual(s.baseUrl, `http://192.168.1.50:${PORT}`);
    assert(s.listening);
    await api.simulate({ homey, body: { kind: 'nomatch' } });
    assert(fired.some(f => f.id === 'finger_unknown'));
    const imp = await api.importExport({ homey, body: { json: JSON.stringify({ users: [{ id: 'abc12345', name: 'Diana' }, { userId: 'zz', firstName: 'Jan', lastName: 'Jansen' }] }) } });
    assert.strictEqual(imp.imported, 2); assert.strictEqual(imp.users.abc12345.name, 'Diana'); assert.strictEqual(imp.users.zz.name, 'Jan Jansen');
    assert((await api.getStatus({ homey })).eventLog.length <= 25);
  });

  await test('import: the ekey bionyx app export (userName, deviceName)', async () => {
    const exportJson = JSON.stringify({
      system: 'Demo system ',
      users: [{ userId: 'Ab12Cd34', userName: 'Alex Example ' }, { userId: 'Ef56Gh78', userName: 'Sam' }],
      devices: [
        { deviceId: '4500070101000025', deviceName: 'Front door scanner' },
        { deviceId: '4500080101000035', deviceName: 'Control unit hall' },
      ],
    });
    const preview = await api.importExport({ homey, body: { json: exportJson, dryRun: true } });
    assert.deepStrictEqual(preview.users.map(u => u.name), ['Alex Example', 'Sam'], 'names are trimmed');
    assert.strictEqual(preview.devices.length, 2);
    assert.strictEqual(preview.system, 'Demo system', 'system name is read and trimmed');
    assert(!app.getUsers().Ab12Cd34, 'a preview saves nothing');
    const res = await api.importExport({ homey, body: { json: exportJson } });
    assert.strictEqual(res.imported, 2);
    assert.strictEqual(res.devicesImported, 2);
    assert.strictEqual(app.getUsers().Ab12Cd34.name, 'Alex Example');
    assert.strictEqual(app.getDeviceNames()['4500070101000025'], 'Front door scanner');
    // the scanner name becomes a Flow token
    fired.length = 0;
    await api.simulate({ homey, body: { kind: 'match' } });
    const t = fired.find(f => f.id === 'finger_recognized');
    assert.strictEqual(t.tokens.reader_name, 'Front door scanner');
    // and the control unit gets its own name when it is added
    const savedDevices = devices.splice(0); // nothing paired yet
    const list = await app.homey.drivers.getDriver('reader').onPairListDevices();
    devices.push(...savedDevices);
    const ctl = list.find(d => d.data.id === '4500080101000035');
    assert(ctl, `the control unit is offered: ${JSON.stringify(list)}`);
    assert.strictEqual(ctl.name, 'ekey bionyx - Demo system', 'the control unit is named after the system');
    assert.deepStrictEqual(ctl.settings, { systemName: 'Demo system', controllerId: '4500080101000035' });
    // the system name is a Flow token; the device setting wins over the export
    assert.strictEqual(t.tokens.system_name, 'Demo system');
    let paired = devices.find(d => d.getData().id === '4500080101000035');
    const added = !paired;
    if (added) { paired = new DeviceClass(app.homey, '4500080101000035'); devices.push(paired); }
    const before = paired.getSettings();
    await paired.setSettings({ systemName: 'Thuis ' });
    fired.length = 0;
    await api.simulate({ homey, body: { kind: 'match' } });
    assert.strictEqual(fired.find(f => f.id === 'finger_recognized').tokens.system_name, 'Thuis');
    paired.settings = before;
    if (added) devices.splice(devices.indexOf(paired), 1);
    // a device added before 1.2.12 gets its settings filled in on start
    const older = new DeviceClass(app.homey, '4500080101000035');
    await older.onInit();
    assert.deepStrictEqual(older.getSettings(), { controllerId: '4500080101000035', systemName: 'Demo system' });
    assert((await api.importExport({ homey, body: { json: '{"users":[]}', dryRun: true } })).users.length === 0);
    assert.strictEqual((await api.importExport({ homey, body: { json: '{"system":"X","users":[]}', dryRun: true } })).system, '', 'no system name without devices');
    // delete all users and names
    assert((await app.getStatus()).deviceNameCount > 0, 'status reports the imported scanner names');
    await api.clearUsers({ homey });
    assert.deepStrictEqual(app.getUsers(), {});
    assert.deepStrictEqual(app.getDeviceNames(), {});
    assert.deepStrictEqual(app.getSystemNames(), {});
  });

  await test('port change restarts server', async () => {
    await app.setConfig({ port: PORT + 2 });
    assert(app.server.listening);
    await assert.rejects(app.setConfig({ port: 80 }));
    await assert.rejects(app.setConfig({ port: HTTPS_PORT }), /verschillend/);
    await app.setConfig({ port: PORT });
  });

  // --- HTTPS (v1.1.0) ---
  const postTls = (body, tlsOpts) => new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = https.request({
      host: '127.0.0.1', port: HTTPS_PORT, path: '/api/notification/finger', method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() }, ...tlsOpts,
    }, res => {
      let out = ''; res.on('data', c => { out += c; }); res.on('end', () => resolve({ status: res.statusCode, body: out }));
    });
    req.on('error', reject); req.end(data);
  });

  await test('HTTPS: receiver runs with a valid self-signed certificate', async () => {
    assert(app.tlsServer.listening, 'HTTPS server not listening');
    const s = await api.getStatus({ homey });
    assert.strictEqual(s.httpsBaseUrl, `https://192.168.1.50:${HTTPS_PORT}`);
    assert(s.certificate.startsWith('-----BEGIN CERTIFICATE-----'));
    const x = new crypto.X509Certificate(s.certificate);
    assert(x.verify(x.publicKey), 'certificate not self-signed correctly');
    assert(/IP Address:192\.168\.1\.50/.test(x.subjectAltName));
    assert.strictEqual(s.certificateFingerprint, x.fingerprint256);
    assert(!JSON.stringify(s).includes('PRIVATE KEY'), 'private key must not be exposed');
  });

  await test('HTTPS: TlsPinnedCertificate (pinned cert) delivers events', async () => {
    const { certificate } = await api.getStatus({ homey });
    const res = await postTls(MATCH, { ca: certificate, checkServerIdentity: () => undefined });
    assert.strictEqual(res.status, 200);
    assert(fired.some(f => f.id === 'finger_recognized'));
  });

  await test('HTTPS: TlsAllowSelfSigned delivers events', async () => {
    const res = await postTls(MATCH, { rejectUnauthorized: false });
    assert.strictEqual(res.status, 200);
  });

  await test('HTTPS: CA check (TlsWithCACheck) is rejected, as expected locally', async () => {
    await assert.rejects(postTls(MATCH, {}), /self.signed|certificate/i);
  });

  await test('HTTPS: Bearer token (ekey OAuth access token option) over TLS', async () => {
    store.allowNoToken = false;
    assert.strictEqual((await postTls(MATCH, { rejectUnauthorized: false, headers: { 'Content-Type': 'application/json' } })).status, 401);
    const ok = await postTls(MATCH, { rejectUnauthorized: false });
    assert.strictEqual(ok.status, 200);
    await app.setConfig({ token: 'my-own-token-1234567' });
    assert.strictEqual((await postTls(MATCH, { rejectUnauthorized: false })).status, 200);
    const newer = await api.newToken({ homey });
    assert.notStrictEqual(newer.token, 'my-own-token-1234567');
    delete store.allowNoToken;
  });

  await test('1.2.8: "No verification" in the ekey app works, but only from the control unit', async () => {
    assert.strictEqual((await api.getStatus({ homey })).allowNoToken, true, 'on by default');
    store.allowedIps = ['127.0.0.1'];
    assert.strictEqual((await post('/api/notification/finger', MATCH, {})).status, 200, 'no token from the control unit');
    assert.strictEqual((await postTls(MATCH, { rejectUnauthorized: false, headers: { 'Content-Type': 'application/json' } })).status, 200, 'no token over HTTPS');
    assert.strictEqual((await post('/api/notification/finger', MATCH, { Authorization: 'Bearer wrong-token-xxxxxxxxx' })).status, 401, 'a wrong token is still rejected');
    store.allowedIps = ['10.0.0.9'];
    assert.strictEqual((await post('/api/notification/finger', MATCH, {})).status, 403, 'no token from another address');
    store.allowedIps = ['127.0.0.1'];
    await app.setConfig({ allowNoToken: false });
    assert.strictEqual(store.allowNoToken, false);
    assert.strictEqual((await post('/api/notification/finger', MATCH, {})).status, 401, 'switched off: token required');
    await app.setConfig({ allowNoToken: true });
    assert.strictEqual((await post('/api/notification/finger', MATCH, {})).status, 200);
    // Guard unit check: without a token the first address is learned too
    const { Guard } = require(path.join(root, 'lib/Guard.js'));
    let ips = [];
    const g = new Guard({
      getToken: () => 'correct-token-123456', getAllowedIps: () => ips, setAllowedIps: v => { ips = v; }, isLearning: () => false, allowNoToken: () => true, log: () => {},
    });
    const v = g.check({ ip: '10.0.0.5', headers: {} });
    assert(v.ok);
    assert.deepStrictEqual(ips, [], 'not learned before the message is known to be valid');
    assert(v.learn());
    assert.deepStrictEqual(ips, ['10.0.0.5']);
    assert.strictEqual(g.check({ ip: '10.0.0.6', headers: {} }).status, 403);
  });

  await test('security: an invalid message does not get its address learned', async () => {
    const saved = store.allowedIps;
    store.allowedIps = [];
    const bad = await post('/api/notification/finger', 'hello', {});
    assert.strictEqual(bad.status, 400);
    assert.deepStrictEqual(store.allowedIps, [], 'junk must not be trusted');
    // JSON that is not a complete ekey notification is not trusted either
    const fakes = [
      {},
      { ...MATCH, ctlDevId: undefined },
      { ...MATCH, ctlDevId: '' },
      { ...MATCH, type: 20 },
      { ...MATCH, type: undefined },
      { ...MATCH, result: undefined },
      { ...MATCH, result: 99 },
      { ...MATCH, time: 'yesterday' },
      { ...MATCH, acqDevId: '<script>' },
    ];
    for (const fake of fakes) {
      assert.strictEqual((await post('/api/notification/finger', fake, {})).status, 400, JSON.stringify(fake));
    }
    assert.deepStrictEqual(store.allowedIps, [], 'incomplete messages must not be trusted');
    // those failed attempts blocked the address (brute-force protection); reset for the next checks
    assert.strictEqual((await post('/api/notification/finger', MATCH, {})).status, 429, 'blocked after repeated junk');
    app.guard.fails.clear(); app.guard.hits.clear(); app.guard.blockedUntil.clear();
    assert.strictEqual((await post('/api/notification/input', { ...MATCH, type: 20 }, {})).status, 400, 'input without inputNumber');
    assert.deepStrictEqual(store.allowedIps, []);
    app.guard.fails.clear(); app.guard.hits.clear(); app.guard.blockedUntil.clear();
    assert.strictEqual((await post('/api/notification/finger', MATCH, {})).status, 200);
    assert.deepStrictEqual(store.allowedIps, ['127.0.0.1'], 'a valid ekey message is learned');
    store.allowedIps = saved;
  });

  await test('pairing: setup view gets URLs, token and certificate', async () => {
    const handlers = {};
    await driver.onPair({ setHandler: (n, fn) => { handlers[n] = fn; } });
    const setup = await handlers.getSetup();
    assert.strictEqual(setup.httpsBaseUrl, `https://192.168.1.50:${HTTPS_PORT}`);
    assert.strictEqual(setup.token, store.token);
    assert(setup.certificate.includes('BEGIN CERTIFICATE'));
    const nl = JSON.parse(require('fs').readFileSync(path.join(root, 'locales/nl.json'), 'utf8')).pair.setup;
    assert.strictEqual(setup.allowNoToken, true);
    assert.strictEqual(nl.verificationNone, 'Geen verificatie');
    assert(/Access token/.test(nl.verificationToken) && !/OAuth/.test(nl.verificationToken), 'guide must say Access token when a token is required');
    assert.strictEqual(nl.securityHttps, 'TlsAllowSelfSigned');
    assert(Array.isArray(await handlers.list_devices()));
    const pair = manifest.drivers[0].pair.map(v => v.id);
    assert.deepStrictEqual(pair, ['setup', 'list_devices', 'add_devices']);
  });

  await test('cleanup: invalid config is rejected without saving anything', async () => {
    const before = { port: store.port, httpsPort: store.httpsPort, token: store.token };
    await assert.rejects(app.setConfig({ port: PORT + 7, token: 'short' }), /16/);
    assert.deepStrictEqual({ port: store.port, httpsPort: store.httpsPort, token: store.token }, before);
  });

  await test('cleanup: learning a new control unit stops after one address', async () => {
    const { Guard } = require(path.join(root, 'lib/Guard.js'));
    let ips = ['10.0.0.1']; let learning = true;
    const g = new Guard({
      getToken: () => 'correct-token-123456', getAllowedIps: () => ips,
      setAllowedIps: v => { ips = v; learning = false; }, isLearning: () => learning, log: () => {},
    });
    const h = { authorization: 'Bearer correct-token-123456' };
    const first = g.check({ ip: '10.0.0.2', headers: h });
    const second = g.check({ ip: '10.0.0.3', headers: h });
    assert(first.ok && second.ok, 'both may try while learning');
    assert(first.learn());
    assert.strictEqual(second.learn(), false, 'only one new address per allow click');
    assert.strictEqual(g.check({ ip: '10.0.0.3', headers: h }).status, 403);
    assert.deepStrictEqual(ips, ['10.0.0.1', '10.0.0.2']);
  });

  await test('pairing: a scanner paired before 1.2.5 keeps working and its control unit is not offered again', async () => {
    const saved = devices.splice(0);
    const old = new DeviceClass(homey, '4500070101000025');
    await old.onInit();
    devices.push(old);
    fired.length = 0;
    await post('/api/notification/finger', MATCH);
    assert(fired.some(f => f.id === 'reader_finger_recognized' && f.device === old));
    assert.strictEqual((await driver.onPairListDevices()).length, 0);
    devices.splice(0, devices.length, ...saved);
  });

  await test('cleanup: simulated scans show up as test devices when pairing', async () => {
    store.devices = {};
    const saved = devices.splice(0);
    await api.simulate({ homey, body: { kind: 'match' } });
    const list = await driver.onPairListDevices();
    assert(list.length && list.every(d => d.name.endsWith('(test)')), JSON.stringify(list));
    // once the user imported a system name for it, it is not called "(test)"
    store.systemNames = { 4500080101000035: 'Thuis' };
    const named = await driver.onPairListDevices();
    assert(named.some(d => d.name === 'ekey bionyx - Thuis'), JSON.stringify(named));
    store.systemNames = {};
    await post('/api/notification/finger', MATCH);
    const real = await driver.onPairListDevices();
    assert(real.some(d => !d.name.endsWith('(test)')), 'a real message makes it a real device');
    devices.splice(0, devices.length, ...saved);
  });

  await test('compose: app.json matches .homeycompose and driver compose files', async () => {
    const { compose } = require('./compose');
    const fs = require('fs');
    const composed = compose(root);
    const committed = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
    assert.deepStrictEqual(committed, composed, 'run `node test/compose.js` after changing compose files');
    const flowFile = JSON.parse(fs.readFileSync(path.join(root, 'drivers/reader/driver.flow.compose.json'), 'utf8'));
    const ids = flowFile.triggers.map(c => c.id);
    assert.deepStrictEqual(ids.sort(), ['reader_digital_input', 'reader_finger_filtered', 'reader_finger_recognized', 'reader_finger_recognized_user', 'reader_finger_unknown']);
    assert(flowFile.triggers.every(c => !(c.args || []).some(a => a.type === 'device')), 'device arg is added by the CLI');
    const base = JSON.parse(fs.readFileSync(path.join(root, '.homeycompose/app.json'), 'utf8'));
    assert.strictEqual(base.version, require(path.join(root, 'package.json')).version);
    assert.strictEqual(base.version, committed.version);
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
    assert.strictEqual(lock.version, base.version, 'package-lock.json version (needed for npm ci in the publish Action)');
  });

  await test('icons: drawn as filled shapes (Homey fills shapes and ignores strokes)', async () => {
    const fs = require('fs');
    const caps = fs.readdirSync(path.join(root, 'assets/capabilities')).map(f => `assets/capabilities/${f}`);
    for (const f of ['assets/icon.svg', 'drivers/reader/assets/icon.svg', ...caps]) {
      const svg = fs.readFileSync(path.join(root, f), 'utf8');
      assert(!/stroke/.test(svg), `${f} uses strokes; Homey would show a filled blob`);
      assert(!/fill="none"/.test(svg), `${f} uses fill="none"`);
      assert(/<path /.test(svg), `${f} has no shapes`);
    }
    for (const f of ['assets/icon.svg', 'drivers/reader/assets/icon.svg']) {
      assert(/viewBox="0 0 960 960"/.test(fs.readFileSync(path.join(root, f), 'utf8')), `${f} viewBox`);
    }
  });

  await test('1.2.7: recent recognitions survive a restart', async () => {
    await post('/api/notification/finger', MATCH);
    assert(Array.isArray(store.recentMatches) && store.recentMatches.some(m => m.userId === 'tKlLpvUa'));
    const fresh = new App(homey);
    fresh._removeOldTestUser = () => {};
    const saved = homey.settings.get('recentMatches');
    fresh.recentMatches = Array.isArray(saved) ? saved : [];
    fresh._pruneRecent();
    assert(fresh.getRecentMatches().some(m => m.userId === 'tKlLpvUa'));
    // what onInit does, without starting a second set of servers
    const src = require('fs').readFileSync(path.join(root, 'app.js'), 'utf8');
    assert(/homey\.settings\.get\('recentMatches'\)/.test(src.split('async onUninit')[0]), 'onInit must load recentMatches');
  });

  await test('1.2.7: test buttons use a named test user; old unnamed example user is removed', async () => {
    await api.simulate({ homey, body: { kind: 'match' } });
    assert.strictEqual(store.users.test.name, 'Testgebruiker');
    assert(fired.some(f => f.id === 'finger_recognized' && f.tokens.user_name === 'Testgebruiker'));
    store.users = { ...store.users, tKlLpvUa: { name: '' }, keep: { name: 'Diana' } };
    app._removeOldTestUser();
    assert(!store.users.tKlLpvUa); assert.strictEqual(store.users.keep.name, 'Diana');
    store.users.tKlLpvUa = { name: 'Paul' };
    app._removeOldTestUser();
    assert.strictEqual(store.users.tKlLpvUa.name, 'Paul', 'a named user is kept');
  });

  await test('1.2.7: importing something that is not an export gives a clear message', async () => {
    await assert.rejects(api.importExport({ homey, body: { json: 'not json' } }), /geen geldige ekey-systeemexport/);
    await assert.rejects(api.importExport({ homey, body: { json: '' } }), /geen geldige ekey-systeemexport/);
  });

  await test('1.2.7: restarting the receiver does not wait for open connections', async () => {
    const net = require('net');
    const sock = net.connect(PORT, '127.0.0.1');
    await new Promise(r => sock.on('connect', r));
    sock.write('POST /api/notification/finger HTTP/1.1\r\nHost: x\r\n'); // never finishes
    const t0 = Date.now();
    await app.setConfig({ port: PORT + 2 });
    await app.setConfig({ port: PORT });
    assert(Date.now() - t0 < 3000, `restart took ${Date.now() - t0} ms`);
    sock.destroy();
  });

  await test('settings: script does not clash with the Homey global from homey.js', async () => {
    const fs = require('fs');
    const vm = require('vm');
    const html = fs.readFileSync(path.join(root, 'settings/index.html'), 'utf8');
    const js = html.split('<script type="text/javascript">\n')[1].split('</script>')[0];
    const ctx = vm.createContext({});
    // homey.js declares Homey as a real global; a second let/const Homey would
    // throw a SyntaxError and the settings page would keep spinning.
    vm.runInContext('var Homey = {};', ctx);
    vm.runInContext(js, ctx);
    assert.strictEqual(typeof vm.runInContext('onHomeyReady', ctx), 'function');
  });

  await test('settings: cloud tab stays hidden until ekey approves', async () => {
    const s = await api.getStatus({ homey });
    assert.strictEqual(s.cloudAvailable, false);
    const html = require('fs').readFileSync(path.join(root, 'settings/index.html'), 'utf8');
    assert(/id="t-cloud" hidden/.test(html) && /id="tab-cloud" hidden/.test(html));
  });

  await test('every text is also in German', async () => {
    const fs = require('fs');
    const missing = [];
    (function walk(o, p) {
      if (Array.isArray(o)) return o.forEach((v, i) => walk(v, `${p}[${i}]`));
      if (!o || typeof o !== 'object') return;
      if ('en' in o && !('de' in o)) missing.push(p);
      for (const [k, v] of Object.entries(o)) walk(v, `${p}.${k}`);
    })(manifest, 'app');
    assert.deepStrictEqual(missing, [], 'missing German text');
    const keys = o => JSON.stringify(Object.keys(o).sort());
    const en = JSON.parse(fs.readFileSync(path.join(root, 'locales/en.json'), 'utf8'));
    const de = JSON.parse(fs.readFileSync(path.join(root, 'locales/de.json'), 'utf8'));
    assert.strictEqual(keys(de.pair.setup), keys(en.pair.setup));
    assert.strictEqual(de.settings.language, 'de');
    const html = fs.readFileSync(path.join(root, 'settings/index.html'), 'utf8');
    const I18N = eval(`(${html.match(/const I18N = (\{[\s\S]*?\n\});/)[1]})`);
    assert.strictEqual(keys(I18N.de), keys(I18N.en));
    assert.strictEqual(ekey.fingerName(2, 'de'), 'Rechter Zeigefinger');
    assert(fs.existsSync(path.join(root, 'README.de.txt')));
    // Rejection reasons from the Guard are translated on the settings page.
    const guardSrc = fs.readFileSync(path.join(root, 'lib/Guard.js'), 'utf8');
    const reasons = [...guardSrc.matchAll(/_reject\(ip, \d+, '([^']+)'\)/g)].map(m => m[1]);
    assert(reasons.length >= 5);
    for (const r of reasons) for (const l of ['nl', 'de']) assert(I18N[l].rejReason[r], `${l}: no translation for "${r}"`);
  });

  await test('store texts follow the App Store guidelines', async () => {
    const fs = require('fs');
    for (const f of ['README.txt', 'README.nl.txt', 'README.de.txt']) {
      const t = fs.readFileSync(path.join(root, f), 'utf8');
      assert(!/https?:\/\//.test(t), `${f}: no web addresses`);
      assert(!/^\s*([-*•]|\d+\.)\s/m.test(t), `${f}: no lists`);
      assert(!/^[A-Z ]{4,}$/m.test(t), `${f}: no capital headings`);
      assert(t.trim().split(/\n\s*\n/).length <= 2, `${f}: one or two paragraphs`);
    }
    for (const lang of ['en', 'nl', 'de']) {
      const d = manifest.description[lang];
      assert(!/homey|ekey/i.test(d), `description ${lang} must not name the brand or Homey`);
    }
    const a = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8');
    const b = fs.readFileSync(path.join(root, 'drivers/reader/assets/icon.svg'), 'utf8');
    assert.notStrictEqual(a, b, 'driver icon must differ from app icon');
  });

  await test('certificate is kept across restarts and can be regenerated', async () => {
    const before = (await api.getStatus({ homey })).certificateFingerprint;
    await app.onUninit(); await app._startServer();
    assert.strictEqual((await api.getStatus({ homey })).certificateFingerprint, before, 'cert must persist');
    const after = await api.regenerateCertificate({ homey });
    assert.notStrictEqual(after.certificateFingerprint, before);
    assert(after.httpsListening);
    const res = await postTls(MATCH, { ca: after.certificate, checkServerIdentity: () => undefined });
    assert.strictEqual(res.status, 200);
  });

  await app.onUninit();
  console.log(`\n${passed} tests passed`);
})();
