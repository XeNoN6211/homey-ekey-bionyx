'use strict';

/**
 * Minimal re-implementation of what `homey app build` does with the
 * .homeycompose folder and drivers/<id>/driver*.compose.json, used by the
 * tests to check that the committed app.json matches the compose sources.
 */

const fs = require('fs');
const path = require('path');

const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const listJson = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort() : []);

function compose(root) {
  const app = readJson(path.join(root, '.homeycompose/app.json'));

  const capDir = path.join(root, '.homeycompose/capabilities');
  const capabilities = {};
  for (const f of listJson(capDir)) capabilities[path.basename(f, '.json')] = readJson(path.join(capDir, f));
  if (Object.keys(capabilities).length) app.capabilities = capabilities;

  const flow = {};
  for (const type of ['triggers', 'conditions', 'actions']) {
    const dir = path.join(root, '.homeycompose/flow', type);
    const cards = listJson(dir).map(f => ({ id: path.basename(f, '.json'), ...readJson(path.join(dir, f)) }));
    if (cards.length) flow[type] = cards;
  }

  const drivers = [];
  const driversDir = path.join(root, 'drivers');
  for (const id of fs.readdirSync(driversDir).sort()) {
    const dc = path.join(driversDir, id, 'driver.compose.json');
    if (!fs.existsSync(dc)) continue;
    const text = fs.readFileSync(dc, 'utf8').split('{{driverAssetsPath}}').join(`/drivers/${id}/assets`);
    drivers.push({ id, ...JSON.parse(text) });

    const fc = path.join(driversDir, id, 'driver.flow.compose.json');
    if (fs.existsSync(fc)) {
      const dflow = readJson(fc);
      for (const type of ['triggers', 'conditions', 'actions']) {
        for (const card of dflow[type] || []) {
          flow[type] = flow[type] || [];
          flow[type].push({
            ...card,
            args: [{ type: 'device', name: 'device', filter: `driver_id=${id}` }, ...(card.args || [])],
          });
        }
      }
    }
  }
  if (Object.keys(flow).length) app.flow = flow;
  if (drivers.length) app.drivers = drivers;
  return app;
}

module.exports = { compose };

if (require.main === module) {
  // node test/compose.js  -> rewrite app.json from the compose sources
  const root = path.join(__dirname, '..');
  fs.writeFileSync(path.join(root, 'app.json'), `${JSON.stringify(compose(root), null, 2)}\n`);
  console.log('app.json written from compose sources');
}
