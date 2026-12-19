import cors from 'cors';
import express from 'express';
import api from './routes/api.js';
import { pool } from './db.js';

const app = express();
const PORT = Number(process.env.PORT || 43124);

app.use(cors());
app.use(express.json());

app.get('/', (_req, res) => {
  res.json({
    name: 'TalaByahe API',
    status: 'ok',
    docs: '/api/health',
  });
});

app.use('/api', api);

app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err.status || 500;
  res.status(status).json({
    error: err.message || 'Internal server error',
    detail: err.detail || undefined,
  });
});

async function start() {
  await pool.query('SELECT 1');
  // Lightweight auto-migration so deploys don't need a manual db:setup.
  await pool.query(
    `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS print_log TIMESTAMPTZ[] NOT NULL DEFAULT '{}'`,
  );
  await pool.query(
    `ALTER TABLE fares ADD COLUMN IF NOT EXISTS is_manual BOOLEAN NOT NULL DEFAULT FALSE`,
  );
  await pool.query(`
    CREATE TABLE IF NOT EXISTS route_fare_settings (
      route_id TEXT PRIMARY KEY REFERENCES routes(id) ON DELETE CASCADE,
      first_km NUMERIC(10, 2) NOT NULL,
      first_fare NUMERIC(10, 2) NOT NULL,
      succeeding_per_km NUMERIC(10, 2) NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TalaByahe API listening on http://127.0.0.1:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start API:', err.message);
  process.exit(1);
});
