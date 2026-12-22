'use strict';

const crypto = require('crypto');

/**
 * Protects the notification endpoints. Every request must pass, in order:
 *
 *  1. Rate limit per source address (and a temporary block after repeated
 *     failed attempts), so the token cannot be guessed by brute force.
 *  2. Token check: a request that carries a token must carry the app's secret
 *     token ("Authorization: Bearer <token>", the token without "Bearer ", or
 *     an "X-Api-Key" header). Compared in constant time. A request without a
 *     token is only accepted when allowNoToken() is true, because the ekey
 *     app's "Access token" option does not accept tokens made by Homey; the
 *     user then chooses "No verification" in the ekey app.
 *  3. Source address check: only the address(es) of the ekey control unit(s)
 *     are accepted. The first address that sends a valid ekey notification is
 *     learned automatically (trust on first use); others need to be allowed on
 *     the settings page. An invalid message counts as a failed attempt.
 */

const WINDOW_MS = 10 * 1000;
const MAX_PER_WINDOW = 20;
const FAIL_WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 10;
const BLOCK_MS = 10 * 60 * 1000;
const MAX_REJECT_LOG = 10;

function normaliseIp(ip) {
  if (!ip) return '';
  return String(ip).replace(/^::ffff:/, '');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) {
    crypto.timingSafeEqual(ba, ba); // keep timing similar
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
}

function generateToken() {
  return crypto.randomBytes(24).toString('base64url');
}

class Guard {

  /**
   * @param {object} opts
   * @param {() => string} opts.getToken
   * @param {() => string[]} opts.getAllowedIps
   * @param {(ips: string[]) => void} opts.setAllowedIps
   * @param {() => boolean} opts.isLearning  true while a new address may be learned
   * @param {() => boolean} [opts.allowNoToken]  accept requests without a token (address check still applies)
   * @param {Function} opts.log
   */
  constructor({
    getToken, getAllowedIps, setAllowedIps, isLearning, allowNoToken, log,
  }) {
    this.getToken = getToken;
    this.allowNoToken = allowNoToken || (() => false);
    this.getAllowedIps = getAllowedIps;
    this.setAllowedIps = setAllowedIps;
    this.isLearning = isLearning;
    this.log = log;
    this.hits = new Map(); // ip -> [timestamps]
    this.fails = new Map(); // ip -> [timestamps]
    this.blockedUntil = new Map(); // ip -> ms
    this.rejected = []; // recent rejections for the settings page
    this.rejectedCount = 0;
    this.maxPerWindow = MAX_PER_WINDOW;
    this.maxFails = MAX_FAILS;
  }

  _prune(list, windowMs, now) {
    return list.filter(t => now - t < windowMs);
  }

  _reject(ip, status, reason) {
    this.rejectedCount++;
    this.rejected.unshift({ at: new Date().toISOString(), ip, reason });
    this.rejected = this.rejected.slice(0, MAX_REJECT_LOG);
    this.log(`Rejected request from ${ip}: ${reason}`);
    return { ok: false, status, reason };
  }

  _fail(ip, now) {
    const list = this._prune(this.fails.get(ip) || [], FAIL_WINDOW_MS, now);
    list.push(now);
    this.fails.set(ip, list);
    if (list.length >= this.maxFails) {
      this.blockedUntil.set(ip, now + BLOCK_MS);
      this.fails.delete(ip);
      this.log(`Blocking ${ip} for ${BLOCK_MS / 60000} minutes after ${this.maxFails} failed attempts`);
    }
  }

  _tokenFrom(headers = {}) {
    const auth = String(headers.authorization || '');
    const m = auth.match(/^bearer\s+(.+)$/i);
    if (m) return m[1].trim();
    if (auth && !/\s/.test(auth.trim())) return auth.trim(); // token without "Bearer "
    if (headers['x-api-key']) return String(headers['x-api-key']).trim();
    return '';
  }

  /**
   * @param {{headers: object, ip: string}} req
   * @returns {{ok: boolean, status?: number, reason?: string}}
   */
  check({ headers = {}, ip: rawIp }) {
    const ip = normaliseIp(rawIp);
    const now = Date.now();
    this._housekeeping(now);

    // 1. rate limit and temporary block
    const blocked = this.blockedUntil.get(ip);
    if (blocked && blocked > now) return this._reject(ip, 429, 'temporarily blocked after repeated failed attempts');
    if (blocked) this.blockedUntil.delete(ip);

    const hits = this._prune(this.hits.get(ip) || [], WINDOW_MS, now);
    hits.push(now);
    this.hits.set(ip, hits);
    if (hits.length > this.maxPerWindow) return this._reject(ip, 429, 'too many requests');

    // 2. token: a token that is sent must be right; no token only when allowed
    const token = this.getToken();
    const given = this._tokenFrom(headers);
    if (given) {
      if (!token || !safeEqual(given, token)) {
        this._fail(ip, now);
        return this._reject(ip, 401, 'wrong token');
      }
    } else if (!this.allowNoToken()) {
      this._fail(ip, now);
      return this._reject(ip, 401, 'no token');
    }

    // 3. source address
    const allowed = this.getAllowedIps();
    if (allowed.includes(ip)) {
      this.fails.delete(ip);
      return { ok: true, invalid: () => this._fail(ip, Date.now()) };
    }
    if (!this._mayLearn(allowed)) return this._reject(ip, 403, 'address is not an allowed ekey control unit');

    // A new address is only remembered once its message turns out to be a
    // valid ekey notification (see learn), not merely because it got this far.
    return {
      ok: true,
      learn: () => this._learn(ip),
      invalid: () => this._fail(ip, Date.now()),
    };
  }

  _mayLearn(allowed) {
    return allowed.length === 0 || this.isLearning();
  }

  /** Remember a new ekey control unit address after it sent a valid message. */
  _learn(ip) {
    const allowed = this.getAllowedIps();
    if (allowed.includes(ip)) return true;
    // Another address may have been learned in the meantime.
    if (!this._mayLearn(allowed)) {
      this._reject(ip, 403, 'address is not an allowed ekey control unit');
      return false;
    }
    this.setAllowedIps([...allowed, ip]);
    this.log(`Learned ekey control unit address ${ip}`);
    return true;
  }

  /** Keep the per-address bookkeeping small. */
  _housekeeping(now) {
    if (this.hits.size + this.fails.size + this.blockedUntil.size < 500) return;
    for (const [ip, list] of this.hits) if (!this._prune(list, WINDOW_MS, now).length) this.hits.delete(ip);
    for (const [ip, list] of this.fails) if (!this._prune(list, FAIL_WINDOW_MS, now).length) this.fails.delete(ip);
    for (const [ip, until] of this.blockedUntil) if (until <= now) this.blockedUntil.delete(ip);
  }

  status() {
    return { rejectedCount: this.rejectedCount, rejected: this.rejected };
  }

}

module.exports = { Guard, generateToken, normaliseIp };
