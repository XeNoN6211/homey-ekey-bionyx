'use strict';

/**
 * Homey Web API endpoints for the settings page and pairing screen. They all
 * require a Homey session. The ekey control unit itself talks to the app's
 * own receiver (see lib/NotificationServer.js and lib/Guard.js).
 */

module.exports = {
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

  async clearUsers({ homey }) {
    return homey.app.clearUsers();
  },

  async importExport({ homey, body }) {
    return homey.app.importExport(body && body.json, { dryRun: Boolean(body && body.dryRun) });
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

  async newToken({ homey }) {
    return homey.app.newToken();
  },

  async allowNewController({ homey }) {
    return homey.app.allowNewController();
  },

  async removeAllowedIp({ homey, params }) {
    return homey.app.removeAllowedIp(decodeURIComponent(params.ip));
  },
};
