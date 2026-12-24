import { readFile } from 'node:fs/promises';
import path from 'node:path';

export type Row = Record<string, any>;
type Query = (sql: string, params: unknown[]) => Promise<{ rows: Row[] }>;

let ready: Promise<Query> | undefined;

async function connect(): Promise<Query> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: Number(process.env.PG_POOL ?? 5) });
    return (sql, params) => pool.query(sql, params);
  }
  if (process.env.VERCEL) throw new Error('DATABASE_URL is not set');
  // No DATABASE_URL: an in-process Postgres, for tests and local development.
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = new PGlite(process.env.PGLITE_DIR);
  await lite.exec(await readFile(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8'));
  return (sql, params) => lite.query(sql, params as any[]) as Promise<{ rows: Row[] }>;
}

export async function q(sql: string, params: unknown[] = []): Promise<Row[]> {
  // globalThis keeps one connection across Next.js hot reloads and route bundles
  const g = globalThis as { __db?: Promise<Query> };
  ready = g.__db ??= connect();
  return (await (await ready)(sql, params)).rows;
}

export const one = async (sql: string, params: unknown[] = []): Promise<Row | undefined> => (await q(sql, params))[0];
