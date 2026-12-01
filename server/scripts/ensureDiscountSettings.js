import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, query } from '../src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schema = fs.readFileSync(path.join(__dirname, '../src/schema.sql'), 'utf8');
await query(schema);
const { rows } = await query('SELECT discount_type, percent FROM discount_settings ORDER BY discount_type');
console.log(rows);
await pool.end();
