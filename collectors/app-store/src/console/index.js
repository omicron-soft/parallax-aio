// The store consoles, once a day per project: only where the operator added keys (README, Store consoles).
import { markRun, ranToday } from '../plan.js';
import { ascClient, collectAnalytics, collectAscReviews } from './asc.js';
import { ascFromEnv, playFromEnv } from './auth.js';
import { collectBulkReports, collectPlayReviews, playClient } from './play.js';

/** Collects console data for projects with our own app set; returns the number of failures. */
export async function collectConsoles(db, { appStore = [], googlePlay = [] }, { env = process.env, fetchImpl = fetch, now = () => new Date(), log = () => {} } = {}) {
  let failed = 0;
  const day = now().toISOString().slice(0, 10);
  const asc = ascFromEnv(env);
  const own = appStore.filter((p) => p.ownAppId);
  if (asc && own.length) {
    const client = ascClient(asc, fetchImpl);
    for (const p of own) {
      if (await ranToday(db, p.subject, 'console-app-store', day)) continue;
      try {
        const analytics = await collectAnalytics(db, p.ownAppId, client, { now, log });
        const reviews = await collectAscReviews(db, p.ownAppId, client, { now });
        log(`== ${p.name} · App Store Connect: analytics ${JSON.stringify(analytics)}, reviews ${reviews}`);
        failed += analytics.failed;
        if (!analytics.failed) await markRun(db, p.subject, 'console-app-store', day);
      } catch (error) {
        failed++;
        log(`== ${p.name} · App Store Connect: ${error.message}`);
      }
    }
  }
  const play = playFromEnv(env);
  const packages = googlePlay.filter((p) => p.playPackage);
  if (play && packages.length) {
    let client;
    for (const p of packages) {
      if (await ranToday(db, p.subject, 'console-google-play', day)) continue;
      try {
        client ??= await playClient(play, fetchImpl);
        const reviews = await collectPlayReviews(db, p.playPackage, client, { now });
        const reports = await collectBulkReports(db, p.playPackage, client, { now, log });
        log(`== ${p.name} · Play Console: reports ${JSON.stringify(reports)}, reviews ${reviews}`);
        failed += reports.failed;
        if (!reports.failed) await markRun(db, p.subject, 'console-google-play', day);
      } catch (error) {
        failed++;
        log(`== ${p.name} · Play Console: ${error.message}`);
      }
    }
  }
  return failed;
}
