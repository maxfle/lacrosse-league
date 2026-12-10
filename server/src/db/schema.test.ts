import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { pool } from './pool';

describe('schema.sql', () => {
  afterAll(async () => {
    await pool.end();
  });

  it('can be applied twice', async () => {
    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
    const client = await pool.connect();
    try {
      // A throwaway schema inside a rolled-back transaction leaves the dev tables alone.
      await client.query('BEGIN');
      await client.query('CREATE SCHEMA migration_test');
      await client.query('SET LOCAL search_path TO migration_test, public');
      await client.query(sql);
      await expect(client.query(sql)).resolves.toBeDefined();
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
