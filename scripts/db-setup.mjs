// Creates the tables. Safe to run again.
import { readFile } from 'node:fs/promises';
import pg from 'pg';
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
await db.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
await db.end();
console.log('Database ready');
