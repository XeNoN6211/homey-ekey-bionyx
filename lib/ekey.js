'use strict';

/**
 * Helpers for the ekey bionyx Notification API.
 *
 * The ekey control unit POSTs JSON to:
 *   <base-url>/api/notification/finger   (type 10)
 *   <base-url>/api/notification/input    (type 20)
 *
 * Example body:
 * {
 *   "type": 10, "result": 10, "detail": null,
 *   "time": "2024-05-29T15:47:42Z",
 *   "ctlDevId": "4500080101000035", "acqDevId": "4500070101000025",
 *   "params": { "userId": "tKlLpvUa", "fingerIndex": 2 }
 * }
 */

const TYPE = { FINGER: 10, INPUT: 20 };

const RESULT = {
  0: 'unknown',
  10: 'match',
  20: 'filtered',
  30: 'nomatch',
};

const TEXT = {
  en: {
    result: {
      unknown: 'Unknown',
      match: 'Recognised',
      filtered: 'Recognised, blocked by filter',
      nomatch: 'Not recognised',
    },
    detail: {
      0: '',
      10: 'Input disabled',
      20: 'Time schedule',
      30: 'No rule found',
      40: 'No input found',
      50: 'Invalid input',
      60: 'Time limitation',
    },
    hand: { left: 'Left', right: 'Right' },
    finger: {
      1: 'thumb', 2: 'index finger', 3: 'middle finger', 4: 'ring finger', 5: 'little finger',
    },
    noFinger: 'No finger',
  },
  nl: {
    result: {
      unknown: 'Onbekend',
      match: 'Herkend',
      filtered: 'Herkend, geweigerd door filter',
      nomatch: 'Niet herkend',
    },
    detail: {
      0: '',
      10: 'Ingang uitgeschakeld',
      20: 'Tijdschema',
      30: 'Geen regel gevonden',
      40: 'Geen ingang gevonden',
      50: 'Ongeldige ingang',
      60: 'Tijdsbeperking',
    },
    hand: { left: 'Linker', right: 'Rechter' },
    finger: {
      1: 'duim', 2: 'wijsvinger', 3: 'middelvinger', 4: 'ringvinger', 5: 'pink',
    },
    noFinger: 'Geen vinger',
  },
  de: {
    result: {
      unknown: 'Unbekannt',
      match: 'Erkannt',
      filtered: 'Erkannt, durch Filter abgewiesen',
      nomatch: 'Nicht erkannt',
    },
    detail: {
      0: '',
      10: 'Eingang deaktiviert',
      20: 'Zeitplan',
      30: 'Keine Regel gefunden',
      40: 'Kein Eingang gefunden',
      50: 'Ungültiger Eingang',
      60: 'Zeitbeschränkung',
    },
    hand: { left: 'Linker', right: 'Rechter' },
    finger: {
      1: 'Daumen', 2: 'Zeigefinger', 3: 'Mittelfinger', 4: 'Ringfinger', 5: 'kleiner Finger',
    },
    noFinger: 'Kein Finger',
  },
};

function texts(lang) {
  return TEXT[lang] || TEXT.en;
}

function fingerName(index, lang) {
  const t = texts(lang);
  const n = Number(index);
  if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 5) return t.noFinger;
  const hand = n < 0 ? t.hand.left : t.hand.right;
  return `${hand} ${t.finger[Math.abs(n)]}`;
}

function resultText(result, lang) {
  return texts(lang).result[result] || texts(lang).result.unknown;
}

function detailText(detailCode, lang) {
  if (detailCode === null || detailCode === undefined) return '';
  return texts(lang).detail[detailCode] || `Code ${detailCode}`;
}

function toNumberOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toStringOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  return String(v);
}

/**
 * Parse and normalise a Notification API body.
 * @param {object|string|Buffer} body
 * @param {'finger'|'input'|undefined} kindFromPath
 */
/** Body (Buffer, JSON text or object) -> plain object; throws otherwise. */
function toObject(body) {
  let data = body;
  if (Buffer.isBuffer(data)) data = data.toString('utf8');
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch (err) {
      throw new Error('Body is not valid JSON');
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Body must be a JSON object');
  }
  return data;
}

function parseNotification(body, kindFromPath) {
  const data = toObject(body);

  // The ekey docs show fields nested in "params" in the examples, but
  // list them top-level in the field table. Accept both.
  const params = (data.params && typeof data.params === 'object') ? data.params : {};
  const pick = key => (params[key] !== undefined ? params[key] : data[key]);

  let typeCode = toNumberOrNull(data.type);
  if (typeCode === null) typeCode = kindFromPath === 'input' ? TYPE.INPUT : TYPE.FINGER;

  const resultCode = toNumberOrNull(data.result);
  const time = toStringOrNull(data.time) || new Date().toISOString();

  return {
    type: typeCode === TYPE.INPUT ? 'input' : 'finger',
    typeCode,
    resultCode,
    result: RESULT[resultCode] || 'unknown',
    detailCode: toNumberOrNull(data.detail),
    time,
    ctlDevId: toStringOrNull(data.ctlDevId),
    acqDevId: toStringOrNull(data.acqDevId),
    userId: toStringOrNull(pick('userId')),
    fingerIndex: toNumberOrNull(pick('fingerIndex')),
    inputNumber: toNumberOrNull(pick('inputNumber')),
    trigger: toStringOrNull(pick('trigger')),
  };
}

const DEVICE_ID = /^[0-9A-Za-z]{4,40}$/;

/**
 * Strict check of a notification from the network, before it is handled and
 * before its sender is trusted. Only a body with the fields the ekey control
 * unit always sends passes: the type that matches the path, the control unit
 * ID, the time, and the result (finger) or input number (input). Throws with
 * the reason otherwise. The test buttons do not go through this check.
 * @param {object|string|Buffer} body
 * @param {'finger'|'input'} kindFromPath
 */
function validateNotification(body, kindFromPath) {
  const data = toObject(body);
  const evt = parseNotification(data, kindFromPath);
  const fail = msg => { throw new Error(`Not an ekey notification: ${msg}`); };

  const expectedType = kindFromPath === 'input' ? TYPE.INPUT : TYPE.FINGER;
  if (toNumberOrNull(data.type) !== expectedType) fail(`"type" must be ${expectedType}`);
  if (!evt.ctlDevId || !DEVICE_ID.test(evt.ctlDevId)) fail('"ctlDevId" is missing or invalid');
  // acqDevId is optional (the input path may leave it out); when sent it must look like an ID.
  if (evt.acqDevId && !DEVICE_ID.test(evt.acqDevId)) fail('"acqDevId" is invalid');
  if (typeof data.time !== 'string' || Number.isNaN(Date.parse(data.time))) fail('"time" is missing or invalid');
  if (evt.type === 'finger') {
    if (evt.resultCode === null || RESULT[evt.resultCode] === undefined) fail('"result" is missing or unknown');
  } else if (evt.inputNumber === null) {
    fail('"inputNumber" is missing');
  }
  return evt;
}

/**
 * Best-effort extraction of user id -> name from an ekey bionyx app
 * system export (format is not publicly documented). Walks the JSON and
 * collects objects that look like users.
 */
function extractUsersFromExport(json) {
  let data = json;
  if (typeof data === 'string') data = JSON.parse(data);
  if (!data || typeof data !== 'object') throw new Error('Export must be a JSON object or array');
  const found = {};
  const seen = new Set();

  const nameOf = obj => {
    // The ekey bionyx app exports { users: [{ userId, userName }], devices: [...] }.
    if (typeof obj.userName === 'string' && obj.userName.trim()) return obj.userName.trim();
    if (typeof obj.name === 'string' && obj.name.trim()) return obj.name.trim();
    if (typeof obj.displayName === 'string' && obj.displayName.trim()) return obj.displayName.trim();
    const first = typeof obj.firstName === 'string' ? obj.firstName.trim() : '';
    const last = typeof obj.lastName === 'string' ? obj.lastName.trim() : '';
    const full = `${first} ${last}`.trim();
    return full || null;
  };

  const walk = (node, parentKey) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach(child => walk(child, parentKey));
      return;
    }
    const id = node.userId || (/user/i.test(parentKey || '') ? (node.id || node.uuid) : null);
    const name = nameOf(node);
    if (id && name && (typeof id === 'string' || typeof id === 'number')) {
      found[String(id)] = name;
    }
    Object.keys(node).forEach(key => walk(node[key], key));
  };

  walk(data, '');
  return found;
}

/**
 * Read the device names from an ekey bionyx system export:
 * { devices: [{ deviceId: "4500070101000025", deviceName: "Front door" }] }.
 * @returns {Object<string,string>} deviceId -> name
 */
function extractDevicesFromExport(json) {
  let data = json;
  if (typeof data === 'string') data = JSON.parse(data);
  const found = {};
  const list = data && Array.isArray(data.devices) ? data.devices : [];
  for (const d of list) {
    if (!d || typeof d !== 'object') continue;
    const id = d.deviceId || d.id;
    const name = typeof d.deviceName === 'string' ? d.deviceName.trim() : (typeof d.name === 'string' ? d.name.trim() : '');
    if ((typeof id === 'string' || typeof id === 'number') && name) found[String(id)] = name;
  }
  return found;
}

/**
 * Read the system name from an ekey bionyx system export: { system: "Home" }.
 * @returns {string} the name, or '' when there is none
 */
function extractSystemName(json) {
  let data = json;
  if (typeof data === 'string') data = JSON.parse(data);
  const name = data && typeof data.system === 'string' ? data.system.trim() : '';
  return name;
}

module.exports = {
  TYPE,
  RESULT,
  parseNotification,
  validateNotification,
  fingerName,
  resultText,
  detailText,
  extractUsersFromExport,
  extractDevicesFromExport,
  extractSystemName,
};
