import { mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');

// DATABASE_URL selects a Postgres server. Otherwise PGlite keeps the data in a local directory.
export async function openDb({ url = process.env.DATABASE_URL, dir } = {}) {
  let db;
  if (url && !dir) {
    const { default: pg } = await import('pg');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    db = {
      query: (sql, params) => client.query(sql, params),
      exec: (sql) => client.query(sql),
      close: () => client.end(),
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const path = dir ?? process.env.PARALLAX_DATA_DIR ?? join(homedir(), '.local/share/parallax/db');
    if (!path.startsWith('memory://')) await mkdir(path, { recursive: true });
    db = await PGlite.create(path);
  }
  await db.exec(schema);
  return db;
}

export async function transaction(db, work) {
  await db.exec('BEGIN');
  try {
    const result = await work();
    await db.exec('COMMIT');
    return result;
  } catch (error) {
    await db.exec('ROLLBACK');
    throw error;
  }
}
