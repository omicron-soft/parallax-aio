// Creates Apple's ONGOING analytics report request for every project's own app that has none.
// It prints what it is about to create and asks first: run it by hand, never from the timer.
import { createInterface } from 'node:readline/promises';
import { ascClient } from './console/asc.js';
import { ascFromEnv } from './console/auth.js';
import { openDb } from './db.js';
import { appStorePlans } from './plan.js';

const settings = ascFromEnv();
if (!settings) {
  console.error('Set PARALLAX_ASC_ISSUER_ID, PARALLAX_ASC_KEY_ID and PARALLAX_ASC_PRIVATE_KEY first (README, Store consoles).');
  process.exit(2);
}
const db = await openDb();
try {
  const client = ascClient(settings);
  const missing = [];
  for (const plan of (await appStorePlans(db)).filter((p) => p.ownAppId)) {
    const requests = await client.all(`/v1/apps/${plan.ownAppId}/analyticsReportRequests?filter[accessType]=ONGOING`);
    const active = requests.find((q) => !q.attributes?.stoppedDueToInactivity);
    console.log(`${plan.name} (${plan.ownAppId}): ${active ? `active request ${active.id}` : requests.length ? 'request stopped by Apple' : 'no request'}`);
    if (!active) missing.push(plan);
  }
  if (!missing.length) process.exit(0);
  console.log(`\nWill create an ONGOING analytics report request for: ${missing.map((p) => `${p.name} (${p.ownAppId})`).join(', ')}`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question('Create? [y/N] ')).trim().toLowerCase();
  rl.close();
  if (answer !== 'y') process.exit(0);
  for (const plan of missing) {
    const body = await client.post('/v1/analyticsReportRequests', {
      data: { type: 'analyticsReportRequests', attributes: { accessType: 'ONGOING' }, relationships: { app: { data: { type: 'apps', id: String(plan.ownAppId) } } } },
    });
    console.log(`${plan.name}: created request ${body.data.id}`);
  }
} finally {
  await db.close();
}
