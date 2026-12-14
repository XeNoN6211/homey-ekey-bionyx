'use strict';

/**
 * Homey Web API endpoints, reachable at
 *   http://<homey-ip>/api/app/nl.xenon62.ekey/<path>
 *
 * The two /api/notification/* routes are public, so the ekey control unit
 * can also use http://<homey-ip>/api/app/nl.xenon62.ekey as its base URL
 * (if the ekey app accepts a base URL with a path). Protect them with a
 * token: ?token=<token>.
 *
 * The other routes are used by the settings page and require a Homey session.
 */

async function notify({ homey, query, body }, kind) {
  if (!homey.app.isAuthorized({ headers: {}, query: query || {} })) {
    throw new Error('Unauthorized');
  }
  await homey.app.handleNotification(kind, body);
  return { ok: true };
}

module.exports = {
  async notificationFinger(ctx) {
    return notify(ctx, 'finger');
  },

  async notificationInput(ctx) {
    return notify(ctx, 'input');
  },

  async getStatus({ homey }) {
    return homey.app.getStatus();
  },

  async setConfig({ homey, body }) {
    return homey.app.setConfig(body || {});
  },

  async setUser({ homey, params, body }) {
    return homey.app.setUserName(params.id, body && body.name);
  },

  async deleteUser({ homey, params }) {
    return homey.app.deleteUser(params.id);
  },

  async importExport({ homey, body }) {
    return homey.app.importExport(body && body.json);
  },

  async simulate({ homey, body }) {
    return homey.app.simulate(body && body.kind);
  },

  async clearLog({ homey }) {
    return homey.app.clearLog();
  },

  async regenerateCertificate({ homey }) {
    return homey.app.regenerateCertificate();
  },
};
