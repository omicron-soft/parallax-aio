/**
 * Projects live in the database (table parallax.subject) and are edited in the
 * app. The optional config file only seeds a first project and its queries; an
 * existing project is never overwritten from it.
 */
export async function seedFromConfig(db, config) {
  if (!config?.subject) return;
  await db.query(
    `INSERT INTO parallax.subject (id, name, countries, app_store_id, auto_competitors) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO NOTHING`,
    [config.subject, config.name ?? config.subject, config.countries, config.ownAppId ?? null, config.competitors?.autoPerCountry ?? 10]);
  const { rows: existing } = await db.query('SELECT 1 FROM parallax.tracked_query WHERE subject = $1 LIMIT 1', [config.subject]);
  if (!existing.length) {
    for (const q of config.queries ?? []) {
      await db.query(
        `INSERT INTO parallax.tracked_query (subject, term, countries, origin) VALUES ($1, $2, $3, 'config') ON CONFLICT DO NOTHING`,
        [config.subject, q.term.trim().toLowerCase(), q.countries ?? null]);
    }
  }
  for (const m of config.competitors?.manual ?? []) {
    for (const country of m.countries ?? config.countries) {
      await db.query(
        `INSERT INTO parallax.watched_app (subject, source, country, app_id, origin) VALUES ($1, 'apple-search-api', $2, $3, 'manual')
         ON CONFLICT DO NOTHING`, [config.subject, country, m.appId]);
    }
  }
}

/** Every project with the App Store switched on, as the plan the collectors take. */
export async function appStorePlans(db) {
  const { rows: projects } = await db.query(
    `SELECT id, name, countries, app_store_id::text AS app_store_id, auto_competitors FROM parallax.subject
     WHERE mobile AND app_store ORDER BY created_at, id`);
  const plans = [];
  for (const p of projects) {
    const { rows } = await db.query(
      'SELECT term, countries FROM parallax.tracked_query WHERE subject = $1 AND active ORDER BY added_at, term', [p.id]);
    plans.push({
      subject: p.id,
      name: p.name,
      countries: p.countries,
      ownAppId: p.app_store_id,
      competitors: { autoPerCountry: p.auto_competitors },
      queries: rows
        .map((r) => ({ term: r.term, ...(r.countries ? { countries: r.countries.filter((c) => p.countries.includes(c)) } : {}) }))
        .filter((q) => !q.countries || q.countries.length),
    });
  }
  return plans;
}

/** Every project with Google Play switched on. */
export async function googlePlayProjects(db) {
  const { rows } = await db.query(
    `SELECT id, name, countries, play_package FROM parallax.subject WHERE mobile AND google_play ORDER BY created_at, id`);
  return rows.map((p) => ({ subject: p.id, name: p.name, countries: p.countries, playPackage: p.play_package }));
}

/** True when `task` has already run today for the project. */
export async function ranToday(db, subject, task, day) {
  const { rows } = await db.query('SELECT 1 FROM parallax.collector_run WHERE subject = $1 AND task = $2 AND run_on = $3', [subject, task, day]);
  return rows.length > 0;
}

export async function markRun(db, subject, task, day) {
  await db.query('INSERT INTO parallax.collector_run VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [subject, task, day]);
}
