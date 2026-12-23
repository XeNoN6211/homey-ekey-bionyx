'use strict';

const Homey = require('homey');

const UNKNOWN_ALARM_MS = 30 * 1000;

class ReaderDevice extends Homey.Device {

  async onInit() {
    this.alarmTimer = null;
    if (this.hasCapability('alarm_generic') && this.getCapabilityValue('alarm_generic')) {
      await this.setCapabilityValue('alarm_generic', false).catch(this.error);
    }
    await this._fillSettings().catch(this.error);
    this.log(`ekey device ${this.getData().id} initialised`);
  }

  /** Devices added before 1.2.12 have no system settings yet: fill them in. */
  async _fillSettings() {
    const { id } = this.getData();
    const current = this.getSettings() || {};
    const update = {};
    if (current.controllerId !== id) update.controllerId = id;
    const fromExport = this.homey.app.getSystemNames()[id];
    if (!current.systemName && fromExport) update.systemName = fromExport;
    if (Object.keys(update).length) await this.setSettings(update);
  }

  async onSettings({ newSettings, changedKeys }) {
    if (changedKeys.includes('systemName')) {
      this.log(`System name set to "${String(newSettings.systemName || '').trim()}"`);
    }
  }

  async onDeleted() {
    if (this.alarmTimer) this.homey.clearTimeout(this.alarmTimer);
  }

  async onEkeyEvent(evt, tokens, state) {
    const lang = this.homey.i18n.getLanguage();
    const set = (cap, value) => (this.hasCapability(cap)
      ? this.setCapabilityValue(cap, value).catch(this.error)
      : Promise.resolve());

    const flow = this.homey.flow;
    const jobs = [set('ekey_last_event', this._clock())];

    if (evt.type === 'finger') {
      const user = evt.result === 'nomatch'
        ? (({ nl: 'Onbekende vinger', de: 'Unbekannter Finger' })[lang] || 'Unknown finger')
        : (tokens.user_name || tokens.user_id || '-');
      jobs.push(set('ekey_last_user', user));
      jobs.push(set('ekey_last_finger', tokens.finger));
      jobs.push(set('ekey_last_result', tokens.reason ? `${tokens.result} (${tokens.reason})` : tokens.result));

      if (evt.result === 'match') {
        jobs.push(flow.getDeviceTriggerCard('reader_finger_recognized').trigger(this, tokens, state));
        jobs.push(flow.getDeviceTriggerCard('reader_finger_recognized_user').trigger(this, tokens, state));
      } else if (evt.result === 'filtered') {
        jobs.push(flow.getDeviceTriggerCard('reader_finger_filtered').trigger(this, tokens, state));
      } else if (evt.result === 'nomatch') {
        jobs.push(flow.getDeviceTriggerCard('reader_finger_unknown').trigger(this, tokens, state));
        jobs.push(this._pulseAlarm());
      }
    } else {
      jobs.push(set('ekey_last_result', `${({ nl: 'Ingang', de: 'Eingang' })[lang] || 'Input'} ${tokens.input_number} (${tokens.trigger || '-'})`));
      jobs.push(flow.getDeviceTriggerCard('reader_digital_input').trigger(this, tokens, state));
    }

    await Promise.all(jobs.map(p => Promise.resolve(p).catch(this.error)));
  }

  async _pulseAlarm() {
    if (!this.hasCapability('alarm_generic')) return;
    await this.setCapabilityValue('alarm_generic', true);
    if (this.alarmTimer) this.homey.clearTimeout(this.alarmTimer);
    this.alarmTimer = this.homey.setTimeout(() => {
      this.alarmTimer = null;
      this.setCapabilityValue('alarm_generic', false).catch(this.error);
    }, UNKNOWN_ALARM_MS);
  }

  _clock() {
    const tz = this.homey.clock.getTimezone();
    try {
      const locale = ({ nl: 'nl-NL', de: 'de-DE' })[this.homey.i18n.getLanguage()] || 'en-GB';
      return new Date().toLocaleString(locale, {
        timeZone: tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
    } catch (err) {
      return new Date().toISOString();
    }
  }

}

module.exports = ReaderDevice;
