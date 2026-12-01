import { pool, query } from '../src/db.js';

/** Km markers from the Regular Fare matrix (left-column distances). */
const STOPS = [
  { km: 0, name: 'Cubao' },
  { km: 3, name: null },
  { km: 5, name: null },
  { km: 8, name: null },
  { km: 10, name: null },
  { km: 23, name: 'Alabang' },
  // Printed sheet shows 50 on the top header and 51 on the left; fares match 51.
  { km: 51, name: 'Mayapa' },
  { km: 53, name: 'Calamba' },
  { km: 55, name: 'Bucal' },
  { km: 58, name: 'Pansol' },
  { km: 60, name: 'M. Kalsada' },
  { km: 61, name: 'El Ridge' },
  { km: 63, name: 'Pickard' },
  { km: 65, name: 'College' },
  { km: 68, name: 'Sto Domingo' },
  { km: 70, name: 'Bay' },
  { km: 73, name: 'Bangyas' },
  { km: 75, name: 'Masapang' },
  { km: 78, name: 'Balite' },
  { km: 81, name: 'Pila' },
  { km: 85, name: 'Sambat' },
  { km: 90, name: 'Sta Cruz' },
];

function stopLabel({ km, name }) {
  return name ? `${km} km (${name})` : `${km} km`;
}

function fareBetween(aKm, bKm) {
  const distance = Math.abs(bKm - aKm);
  return Math.max(27, Math.round(distance * 2.7 * 100) / 100);
}

async function main() {
  const stopNames = STOPS.map(stopLabel);
  const checks = [
    ['0 km (Cubao)', '90 km (Sta Cruz)', 243],
    ['3 km', '90 km (Sta Cruz)', 234.9],
    ['0 km (Cubao)', '53 km (Calamba)', 143.1],
    ['8 km', '70 km (Bay)', 167.4],
    ['23 km (Alabang)', '61 km (El Ridge)', 102.6],
  ];

  await query('BEGIN');
  try {
    await query('DELETE FROM issue_reports');
    await query('DELETE FROM tickets');
    await query('DELETE FROM trips');
    await query('DELETE FROM fares');
    await query(`UPDATE buses SET route_id = NULL, status = 'Available'`);
    await query('DELETE FROM routes');

    await query(
      `INSERT INTO routes (id, name, code, stops, distance_km, status)
       VALUES ($1, $2, $3, $4::jsonb, $5, 'Active')`,
      ['R1', 'Route 1', 'R1', JSON.stringify(stopNames), 90],
    );

    let inserted = 0;
    for (let i = 0; i < STOPS.length; i += 1) {
      for (let j = i + 1; j < STOPS.length; j += 1) {
        const from = stopLabel(STOPS[i]);
        const to = stopLabel(STOPS[j]);
        const fare = fareBetween(STOPS[i].km, STOPS[j].km);
        await query(
          `INSERT INTO fares (route_id, from_stop, to_stop, fare)
           VALUES ($1, $2, $3, $4)`,
          ['R1', from, to, fare],
        );
        inserted += 1;
      }
    }

    await query(
      `UPDATE employees
       SET assigned_route = 'Route 1'
       WHERE assigned_route <> '—' AND status <> 'Deleted'`,
    );

    await query('COMMIT');

    console.log(`Route 1 created with ${stopNames.length} stops and ${inserted} fares`);
    for (const [from, to, expected] of checks) {
      const { rows } = await query(
        `SELECT fare FROM fares
         WHERE route_id = 'R1' AND deleted_at IS NULL
           AND ((from_stop = $1 AND to_stop = $2) OR (from_stop = $2 AND to_stop = $1))`,
        [from, to],
      );
      const actual = rows[0] ? Number(rows[0].fare) : null;
      console.log(`${from} -> ${to}: ${actual} (expected ${expected}) ${actual === expected ? 'OK' : 'MISMATCH'}`);
    }

    const routes = await query(`SELECT id, name, code, distance_km, jsonb_array_length(stops) AS stop_count FROM routes`);
    console.log(routes.rows);
  } catch (err) {
    await query('ROLLBACK');
    throw err;
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
