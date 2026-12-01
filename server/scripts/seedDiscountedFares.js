import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, query } from '../src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TYPES = ['Senior', 'PWD', 'Student'];

async function main() {
  const schema = fs.readFileSync(path.join(__dirname, '../src/schema.sql'), 'utf8');
  await query(schema);

  const { rows: regular } = await query(
    `SELECT route_id, from_stop, to_stop, fare
     FROM fares
     WHERE deleted_at IS NULL`,
  );

  await query('DELETE FROM discounted_fares');
  for (const type of TYPES) {
    await query(
      `INSERT INTO discount_settings (discount_type, percent)
       VALUES ($1, 20)
       ON CONFLICT (discount_type) DO UPDATE SET percent = 20`,
      [type],
    );
  }

  let inserted = 0;
  for (const type of TYPES) {
    for (const fare of regular) {
      const discounted = Math.round(Number(fare.fare) * 0.8 * 100) / 100;
      await query(
        `INSERT INTO discounted_fares (route_id, discount_type, from_stop, to_stop, fare)
         VALUES ($1, $2, $3, $4, $5)`,
        [fare.route_id, type, fare.from_stop, fare.to_stop, discounted],
      );
      inserted += 1;
    }
  }

  console.log(`Seeded ${inserted} discounted fares (${TYPES.join(', ')}) from ${regular.length} regular fares`);
  const sample = await query(
    `SELECT discount_type, from_stop, to_stop, fare
     FROM discounted_fares
     WHERE from_stop = '0 km (Cubao)' AND to_stop = '90 km (Sta Cruz)'
     ORDER BY discount_type`,
  );
  console.log('Cubao -> Sta Cruz samples:', sample.rows);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
