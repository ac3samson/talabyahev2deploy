import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, query } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const shouldSeed = process.argv.includes('--seed') || process.argv.includes('--reset');
const shouldReset = process.argv.includes('--reset');

const seed = {
  company: {
    name: 'Provincial Express',
    tagline: 'Safe rides across the province',
  },
  employees: [
    {
      id: 'EMP-001',
      name: 'Juan Dela Cruz',
      role: 'Conductor',
      assigned_route: '-',
      status: 'Inactive',
      password: 'conductor14',
    },
    {
      id: 'EMP-002',
      name: 'Maria Santos',
      role: 'Conductor',
      assigned_route: '-',
      status: 'Inactive',
      password: 'conductor14',
    },
    {
      id: 'INS-001',
      name: 'Pedro Reyes',
      role: 'Inspector',
      assigned_route: '-',
      status: 'Inactive',
      password: 'inspector14',
    },
    {
      id: 'CSH-001',
      name: 'Ana Lopez',
      role: 'Cashier',
      assigned_route: '-',
      status: 'Inactive',
      password: 'cashier14',
    },
  ],
  routes: [
    {
      id: 'R1',
      name: 'Cubao - Sta. Cruz',
      code: 'R1',
      stops: [
        '0 km (Cubao)',
        '3 km',
        '5 km',
        '8 km',
        '10 km',
        '23 km (Alabang)',
        '51 km (Mayapa)',
        '53 km (Calamba)',
        '55 km (Bucal)',
        '58 km (Pansol)',
        '60 km (M. Kalsada)',
        '61 km (El Ridge)',
        '63 km (Pickard)',
        '65 km (College)',
        '68 km (Sto Domingo)',
        '70 km (Bay)',
        '73 km (Bangyas)',
        '75 km (Masapang)',
        '78 km (Balite)',
        '81 km (Pila)',
        '85 km (Sambat)',
        '90 km (Sta Cruz)',
      ],
      distance_km: 90,
      status: 'Active',
    },
  ],
  // Fares are managed on the Fares page / loadRoute1Fares script — not reset here.
  fares: [],
  buses: [{ id: 'BUS-101', plate: 'ABC 1234', route_id: null, capacity: 45, status: 'Available' }],
};

async function applySchema() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await query(schema);
}

async function resetData() {
  await query(`
    TRUNCATE TABLE issue_reports, tickets, trips, daily_remittances, discounted_fares, discount_settings, fares, buses, employees, routes, company
    RESTART IDENTITY CASCADE
  `);
}

async function seedData() {
  await query('INSERT INTO company (name, tagline) VALUES ($1, $2)', [
    seed.company.name,
    seed.company.tagline,
  ]);

  for (const route of seed.routes) {
    await query(
      `INSERT INTO routes (id, name, code, stops, distance_km, status)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
      [route.id, route.name, route.code, JSON.stringify(route.stops), route.distance_km, route.status],
    );
  }

  for (const employee of seed.employees) {
    await query(
      `INSERT INTO employees (id, name, role, assigned_route, status, password, last_seen_at)
       VALUES ($1, $2, $3, $4, $5, $6, NULL)`,
      [employee.id, employee.name, employee.role, employee.assigned_route, employee.status, employee.password],
    );
  }

  for (const fare of seed.fares) {
    await query(
      `INSERT INTO fares (route_id, from_stop, to_stop, fare)
       VALUES ($1, $2, $3, $4)`,
      [fare.route_id, fare.from_stop, fare.to_stop, fare.fare],
    );
  }

  for (const bus of seed.buses) {
    await query(
      `INSERT INTO buses (id, plate, route_id, capacity, status)
       VALUES ($1, $2, $3, $4, $5)`,
      [bus.id, bus.plate, bus.route_id, bus.capacity, bus.status],
    );
  }
}

async function main() {
  try {
    await applySchema();
    if (shouldReset) {
      await resetData();
      await seedData();
      console.log('Database reset and seeded.');
    } else if (shouldSeed) {
      const { rows } = await query('SELECT COUNT(*)::int AS count FROM routes');
      if (rows[0].count === 0) {
        await seedData();
        console.log('Database seeded.');
      } else {
        console.log('Database already has data; skipping seed. Use --reset to reload.');
      }
    } else {
      console.log('Schema applied.');
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
