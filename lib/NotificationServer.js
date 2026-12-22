'use strict';

const http = require('http');
const https = require('https');

const MAX_BODY = 64 * 1024;

const ROUTES = {
  '/api/notification/finger': 'finger',
  '/api/notification/input': 'input',
};

/**
 * Small HTTP(S) server that receives ekey bionyx Notification API requests
 * directly from the ekey control unit on the local network. Every request is
 * checked by lib/Guard.js before its body is read.
 */
class NotificationServer {

  /**
   * @param {object} opts
   * @param {(kind: string, body: string) => Promise<void>} opts.onNotification
   * @param {(kind: string, body: string) => void} [opts.validate] throws when the body is not a valid ekey notification
   * @param {(req: {headers: object, ip: string}) => {ok: boolean, status?: number, reason?: string, learn?: Function, invalid?: Function}} opts.isAuthorized
   * @param {Function} opts.log
   * @param {Function} opts.error
   */
  constructor({
    onNotification, validate, isAuthorized, log, error,
  }) {
    this.onNotification = onNotification;
    this.validate = validate || (() => {});
    this.isAuthorized = isAuthorized;
    this.log = log;
    this.error = error;
    this.server = null;
    this.port = null;
  }

  /**
   * @param {number} port
   * @param {{key: string, cert: string}} [tls] When given, serve HTTPS.
   */
  async start(port, tls) {
    await this.stop();
    this.port = port;
    const handler = (req, res) => this._handle(req, res);
    this.server = tls
      ? https.createServer({ key: tls.key, cert: tls.cert, minVersion: 'TLSv1.2' }, handler)
      : http.createServer(handler);
    // Drop slow or stalled connections quickly; the ekey unit sends tiny requests.
    this.server.headersTimeout = 10 * 1000;
    this.server.requestTimeout = 15 * 1000;
    this.server.setTimeout(15 * 1000, socket => socket.destroy());
    await new Promise((resolve, reject) => {
      const onError = err => reject(err);
      this.server.once('error', onError);
      this.server.listen(port, '0.0.0.0', () => {
        this.server.removeListener('error', onError);
        resolve();
      });
    });
    this.server.on('error', err => this.error('Notification server error:', err.message));
    this.server.on('tlsClientError', err => this.log(`TLS handshake failed: ${err.message}`));
    this.log(`Notification server (${tls ? 'HTTPS' : 'HTTP'}) listening on port ${port}`);
  }

  async stop() {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    await new Promise(resolve => {
      srv.close(() => resolve());
      // Do not wait for kept-alive or stalled connections when restarting.
      if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
    });
  }

  get listening() {
    return !!(this.server && this.server.listening);
  }

  _send(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
  }

  _handle(req, res) {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch (err) {
      this._send(res, 400, { error: 'Bad URL' });
      return;
    }

    // Accept the path with or without a trailing slash.
    const path = url.pathname.replace(/\/+$/, '');

    if (req.method === 'GET' && (path === '' || path === '/status')) {
      this._send(res, 200, { ok: true, app: 'ekey bionyx for Homey' });
      return;
    }

    const kind = ROUTES[path];
    if (!kind) {
      this._send(res, 404, { error: 'Not found' });
      return;
    }
    if (req.method !== 'POST') {
      this._send(res, 405, { error: 'Method not allowed' });
      return;
    }

    const verdict = this.isAuthorized({ headers: req.headers, ip: req.socket.remoteAddress });
    if (!verdict || !verdict.ok) {
      const status = (verdict && verdict.status) || 401;
      const text = { 401: 'Unauthorized', 403: 'Forbidden', 429: 'Too many requests' }[status] || 'Unauthorized';
      req.resume();
      this._send(res, status, { error: text });
      return;
    }

    const chunks = [];
    let size = 0;
    let aborted = false;
    req.on('data', chunk => {
      if (aborted) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        aborted = true;
        this._send(res, 413, { error: 'Payload too large' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      const body = Buffer.concat(chunks).toString('utf8');
      // Learn a new control unit address only after its message was valid, and
      // before the event is handled, so it is known when the Flows run.
      Promise.resolve()
        .then(() => this.validate(kind, body))
        .then(() => {
          if (verdict.learn && !verdict.learn()) {
            const err = new Error('address is not an allowed ekey control unit');
            err.status = 403;
            throw err;
          }
          return this.onNotification(kind, body);
        })
        .then(() => this._send(res, 200, { ok: true }))
        .catch(err => {
          if (err.status === 403) {
            this._send(res, 403, { error: 'Forbidden' });
            return;
          }
          if (verdict.invalid) verdict.invalid();
          this.error(`Invalid ${kind} notification:`, err.message);
          this._send(res, 400, { error: err.message });
        });
    });
    req.on('error', err => this.error('Request error:', err.message));
  }

}

module.exports = NotificationServer;
