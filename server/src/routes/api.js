import { Router } from 'express';
import { getHealth, query } from '../db.js';
import {
  computeFareFromRule,
  normalizeStopEntries,
  parseStopDetails,
} from '../fareRules.js';
import {
  mapBus,
  mapDiscountedFare,
  mapEmployee,
  mapFare,
  mapIssueReport,
  mapRoute,
  mapTicket,
  mapTrip,
} from '../mappers.js';

const DISCOUNT_TYPES = new Set(['Senior', 'PWD', 'Student']);
const DISCOUNT_TYPE_LIST = ['Senior', 'PWD', 'Student'];

const router = Router();

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin@talabyahe.ph';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'talabyahe14';

router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    const health = await getHealth();
    res.json(health);
  }),
);

function isAdminPassword(password) {
  return String(password || '') === ADMIN_PASSWORD;
}

async function loadDiscountRates() {
  await query(
    `INSERT INTO discount_settings (discount_type, percent)
     VALUES ('Senior', 20), ('PWD', 20), ('Student', 20)
     ON CONFLICT (discount_type) DO NOTHING`,
  );
  const { rows } = await query(
    `SELECT discount_type, percent
     FROM discount_settings`,
  );
  const rates = { Senior: 20, PWD: 20, Student: 20 };
  for (const row of rows) {
    rates[row.discount_type] = Number(row.percent);
  }
  return rates;
}

function discountedAmount(regularFare, percent) {
  return Math.round(Number(regularFare) * (1 - Number(percent) / 100) * 100) / 100;
}

async function softDeleteDiscountedSegment(routeId, from, to) {
  await query(
    `UPDATE discounted_fares
     SET deleted_at = NOW()
     WHERE route_id = $1
       AND from_stop = $2
       AND to_stop = $3
       AND deleted_at IS NULL`,
    [routeId, from, to],
  );
}

async function syncDiscountedForSegment(routeId, from, to, fare) {
  const rates = await loadDiscountRates();
  const synced = [];
  for (const type of DISCOUNT_TYPE_LIST) {
    const amount = discountedAmount(fare, rates[type] ?? 20);
    const { rows: updated } = await query(
      `UPDATE discounted_fares
       SET fare = $5
       WHERE route_id = $1
         AND discount_type = $2
         AND from_stop = $3
         AND to_stop = $4
         AND deleted_at IS NULL
       RETURNING id, route_id, discount_type, from_stop, to_stop, fare`,
      [routeId, type, from, to, amount],
    );
    if (updated[0]) {
      synced.push(mapDiscountedFare(updated[0]));
      continue;
    }
    const { rows: inserted } = await query(
      `INSERT INTO discounted_fares (route_id, discount_type, from_stop, to_stop, fare)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, route_id, discount_type, from_stop, to_stop, fare`,
      [routeId, type, from, to, amount],
    );
    synced.push(mapDiscountedFare(inserted[0]));
  }
  return synced;
}

async function loadRouteFareSettings(routeId) {
  const { rows } = await query(
    `SELECT first_km, first_fare, succeeding_per_km
     FROM route_fare_settings
     WHERE route_id = $1`,
    [routeId],
  );
  if (!rows[0]) return null;
  return {
    firstKm: Number(rows[0].first_km),
    firstFare: Number(rows[0].first_fare),
    succeedingPerKm: Number(rows[0].succeeding_per_km),
  };
}

async function fetchMappedRoute(routeId) {
  const { rows } = await query(
    `SELECT r.id, r.name, r.code, r.stops, r.distance_km, r.status,
            s.first_km, s.first_fare, s.succeeding_per_km
     FROM routes r
     LEFT JOIN route_fare_settings s ON s.route_id = r.id
     WHERE r.id = $1 AND r.status <> 'Deleted'`,
    [routeId],
  );
  return rows[0] ? mapRoute(rows[0]) : null;
}

function coerceRouteStopLabels(stops, distanceKm) {
  const structured =
    Array.isArray(stops) &&
    stops.length > 0 &&
    typeof stops[0] === 'object' &&
    stops[0] != null &&
    Object.prototype.hasOwnProperty.call(stops[0], 'km');

  if (structured) {
    return normalizeStopEntries(stops, distanceKm).map((entry) => entry.label);
  }

  const stopList = Array.isArray(stops)
    ? stops.map((s) => String(s).trim()).filter(Boolean)
    : String(stops || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  if (stopList.length < 2) {
    throw new Error('Add at least two stops (origin and destination)');
  }
  return stopList;
}

/** Rebuild formula fares for a route. Manual cell overrides are kept when preserveManual is true. */
async function recomputeRouteFares(routeId, { preserveManual = true } = {}) {
  const { rows: routeRows } = await query(
    `SELECT id, stops FROM routes WHERE id = $1 AND status <> 'Deleted'`,
    [routeId],
  );
  const route = routeRows[0];
  if (!route) return [];

  const settings = await loadRouteFareSettings(routeId);
  if (!settings) return [];

  const details = parseStopDetails(route.stops);
  if (details.some((d) => d.km == null || !Number.isFinite(d.km))) {
    const err = new Error('Route stops must include kilometer markers to compute fares');
    err.status = 400;
    throw err;
  }

  const wanted = new Set();
  const results = [];

  for (let i = 0; i < details.length; i += 1) {
    for (let j = i + 1; j < details.length; j += 1) {
      const from = details[i].label;
      const to = details[j].label;
      wanted.add(`${from}||${to}`);
      const formulaFare = computeFareFromRule(
        Math.abs(details[j].km - details[i].km),
        settings,
      );

      const { rows: existing } = await query(
        `SELECT id, route_id, from_stop, to_stop, fare, is_manual
         FROM fares
         WHERE route_id = $1
           AND from_stop = $2
           AND to_stop = $3
           AND deleted_at IS NULL`,
        [routeId, from, to],
      );

      if (existing[0]?.is_manual && preserveManual) {
        await syncDiscountedForSegment(routeId, from, to, Number(existing[0].fare));
        results.push(mapFare(existing[0]));
        continue;
      }

      if (existing[0]) {
        const { rows } = await query(
          `UPDATE fares
           SET fare = $2, is_manual = FALSE
           WHERE id = $1
           RETURNING id, route_id, from_stop, to_stop, fare, is_manual`,
          [existing[0].id, formulaFare],
        );
        await syncDiscountedForSegment(routeId, from, to, formulaFare);
        results.push(mapFare(rows[0]));
      } else {
        const { rows } = await query(
          `INSERT INTO fares (route_id, from_stop, to_stop, fare, is_manual)
           VALUES ($1, $2, $3, $4, FALSE)
           RETURNING id, route_id, from_stop, to_stop, fare, is_manual`,
          [routeId, from, to, formulaFare],
        );
        await syncDiscountedForSegment(routeId, from, to, formulaFare);
        results.push(mapFare(rows[0]));
      }
    }
  }

  const { rows: activeFares } = await query(
    `SELECT id, from_stop, to_stop
     FROM fares
     WHERE route_id = $1 AND deleted_at IS NULL`,
    [routeId],
  );
  for (const row of activeFares) {
    if (!wanted.has(`${row.from_stop}||${row.to_stop}`)) {
      await query(`UPDATE fares SET deleted_at = NOW() WHERE id = $1`, [row.id]);
      await softDeleteDiscountedSegment(routeId, row.from_stop, row.to_stop);
    }
  }

  return results;
}

/** Conductor shows Active in admin while the mobile app is open and heartbeating. */
const PRESENCE_SECONDS = 45;

const EMPLOYEE_SELECT = `
  id, name, role, assigned_route, last_seen_at,
  CASE
    WHEN status = 'Deleted' THEN 'Deleted'
    WHEN last_seen_at IS NOT NULL
     AND last_seen_at > NOW() - make_interval(secs => ${PRESENCE_SECONDS})
    THEN 'Active'
    ELSE 'Inactive'
  END AS status
`;

async function touchConductorPresence(employeeId, online = true) {
  if (online) {
    const { rows } = await query(
      `UPDATE employees
       SET last_seen_at = NOW(), status = 'Active'
       WHERE upper(id) = upper($1)
         AND status <> 'Deleted'
       RETURNING ${EMPLOYEE_SELECT}`,
      [employeeId],
    );
    return rows[0] || null;
  }
  const { rows } = await query(
    `UPDATE employees
     SET last_seen_at = NULL, status = 'Inactive'
     WHERE upper(id) = upper($1)
       AND status <> 'Deleted'
     RETURNING ${EMPLOYEE_SELECT}`,
    [employeeId],
  );
  return rows[0] || null;
}

router.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (username !== ADMIN_USERNAME || !isAdminPassword(password)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    res.json({
      ok: true,
      username: ADMIN_USERNAME,
      role: 'admin',
    });
  }),
);

router.post(
  '/auth/verify-password',
  asyncHandler(async (req, res) => {
    if (!isAdminPassword(req.body?.password)) {
      return res.status(401).json({ error: 'Incorrect password' });
    }
    res.json({ ok: true });
  }),
);

router.post(
  '/auth/conductor-login',
  asyncHandler(async (req, res) => {
    const employeeId = String(req.body?.employeeId || '').trim().toUpperCase();
    const password = String(req.body?.password || '');

    if (!employeeId || !password) {
      return res.status(400).json({ error: 'Employee ID and password are required' });
    }

    const { rows } = await query(
      `SELECT id, name, role, assigned_route, password
       FROM employees
       WHERE upper(id) = $1
         AND status <> 'Deleted'`,
      [employeeId],
    );
    const employee = rows[0];
    if (!employee || employee.password !== password) {
      return res.status(401).json({ error: 'Invalid employee ID or password' });
    }
    if (employee.role === 'Inspector') {
      return res.status(403).json({ error: 'Use Inspector Mode to sign in with this account' });
    }
    if (employee.role === 'Cashier') {
      return res.status(403).json({ error: 'Use Remittance Mode to sign in with this account' });
    }
    if (employee.role !== 'Conductor') {
      return res.status(403).json({ error: 'This account cannot sign in as a conductor' });
    }

    const present = await touchConductorPresence(employee.id, true);

    res.json({
      ok: true,
      conductor: {
        id: employee.id,
        name: employee.name,
        role: employee.role,
        route: employee.assigned_route,
        status: present?.status || 'Active',
      },
    });
  }),
);

router.post(
  '/auth/inspector-login',
  asyncHandler(async (req, res) => {
    const employeeId = String(req.body?.employeeId || '').trim().toUpperCase();
    const password = String(req.body?.password || '');

    if (!employeeId || !password) {
      return res.status(400).json({ error: 'Employee ID and password are required' });
    }

    const { rows } = await query(
      `SELECT id, name, role, assigned_route, password
       FROM employees
       WHERE upper(id) = $1
         AND status <> 'Deleted'`,
      [employeeId],
    );
    const employee = rows[0];
    if (!employee || employee.password !== password) {
      return res.status(401).json({ error: 'Invalid employee ID or password' });
    }
    if (employee.role !== 'Inspector') {
      return res.status(403).json({ error: 'This account is not an inspector' });
    }

    const present = await touchConductorPresence(employee.id, true);

    res.json({
      ok: true,
      inspector: {
        id: employee.id,
        name: employee.name,
        role: employee.role,
        route: employee.assigned_route,
        status: present?.status || 'Active',
      },
    });
  }),
);

router.post(
  '/auth/cashier-login',
  asyncHandler(async (req, res) => {
    const employeeId = String(req.body?.employeeId || '').trim().toUpperCase();
    const password = String(req.body?.password || '');

    if (!employeeId || !password) {
      return res.status(400).json({ error: 'Employee ID and password are required' });
    }

    const { rows } = await query(
      `SELECT id, name, role, assigned_route, password
       FROM employees
       WHERE upper(id) = $1
         AND status <> 'Deleted'`,
      [employeeId],
    );
    const employee = rows[0];
    if (!employee || employee.password !== password) {
      return res.status(401).json({ error: 'Invalid employee ID or password' });
    }
    if (employee.role !== 'Cashier') {
      return res.status(403).json({ error: 'This account is not a cashier' });
    }

    const present = await touchConductorPresence(employee.id, true);

    res.json({
      ok: true,
      cashier: {
        id: employee.id,
        name: employee.name,
        role: employee.role,
        route: employee.assigned_route,
        status: present?.status || 'Active',
      },
    });
  }),
);

router.post(
  '/auth/conductor-presence',
  asyncHandler(async (req, res) => {
    const employeeId = String(req.body?.employeeId || '').trim().toUpperCase();
    const online = req.body?.online !== false;

    if (!employeeId) {
      return res.status(400).json({ error: 'Employee ID is required' });
    }

    const row = await touchConductorPresence(employeeId, online);
    if (!row) return res.status(404).json({ error: 'Employee not found' });
    res.json({ ok: true, status: row.status, lastSeenAt: row.last_seen_at });
  }),
);

router.get(
  '/company',
  asyncHandler(async (_req, res) => {
    const { rows } = await query('SELECT name, tagline FROM company ORDER BY id LIMIT 1');
    res.json(rows[0] ?? { name: 'TalaByahe', tagline: '' });
  }),
);

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const [company, stats, tickets, activeTickets, activeTrips, todayTrips] = await Promise.all([
      query('SELECT name, tagline FROM company ORDER BY id LIMIT 1'),
      query(`
        SELECT
          (SELECT COUNT(*)::int FROM trips WHERE status IN ('Active', 'Ending')) AS active_trips,
          (SELECT COUNT(*)::int FROM buses WHERE status = 'On Trip') AS active_buses,
          (SELECT COUNT(*)::int FROM employees
             WHERE role = 'Conductor'
               AND status <> 'Deleted'
               AND last_seen_at IS NOT NULL
               AND last_seen_at > NOW() - make_interval(secs => ${PRESENCE_SECONDS})
          ) AS active_conductors,
          (SELECT COUNT(*)::int FROM tickets WHERE (timezone('Asia/Manila', issued_at))::date = (timezone('Asia/Manila', now()))::date) AS tickets_today,
          (SELECT COALESCE(SUM(fare), 0)::float FROM tickets WHERE (timezone('Asia/Manila', issued_at))::date = (timezone('Asia/Manila', now()))::date) AS revenue_today,
          (SELECT COUNT(*)::int FROM trips WHERE (timezone('Asia/Manila', started_at))::date = (timezone('Asia/Manila', now()))::date AND status IN ('Active', 'Ending', 'Ended')) AS trips_today
      `),
      query(`
        SELECT id, trip_id, route_id, from_stop, to_stop, fare, base_fare, discount_applied,
               discount_type, baggage_fee, print_count, print_log, issued_at, conductor_name, bus_id
        FROM tickets
        ORDER BY issued_at DESC
        LIMIT 20
      `),
      query(`
        SELECT tk.id, tk.trip_id, tk.route_id, tk.from_stop, tk.to_stop, tk.fare, tk.base_fare,
               tk.discount_applied, tk.discount_type, tk.baggage_fee, tk.print_count, tk.print_log, tk.issued_at, tk.conductor_name, tk.bus_id
        FROM tickets tk
        JOIN trips t ON t.id = tk.trip_id
        WHERE t.status IN ('Active', 'Ending')
        ORDER BY tk.issued_at DESC
        LIMIT 50
      `),
      query(`
        SELECT t.id, t.route_id, r.name AS route_name, t.bus_id, b.plate AS bus_plate,
               t.conductor_id, t.conductor_name, t.status, t.started_at, t.ended_at,
               r.stops,
               (SELECT COUNT(*)::int FROM tickets tk WHERE tk.trip_id = t.id) AS ticket_count,
               (SELECT COALESCE(SUM(fare), 0)::float FROM tickets tk WHERE tk.trip_id = t.id) AS earnings
        FROM trips t
        JOIN routes r ON r.id = t.route_id
        JOIN buses b ON b.id = t.bus_id
        WHERE t.status IN ('Active', 'Ending')
        ORDER BY t.started_at DESC
      `),
      query(`
        SELECT t.id, t.route_id, r.name AS route_name, t.bus_id, b.plate AS bus_plate,
               t.conductor_id, t.conductor_name, t.status, t.started_at, t.ended_at,
               r.stops,
               (SELECT COUNT(*)::int FROM tickets tk WHERE tk.trip_id = t.id) AS ticket_count,
               (SELECT COALESCE(SUM(fare), 0)::float FROM tickets tk WHERE tk.trip_id = t.id) AS earnings
        FROM trips t
        JOIN routes r ON r.id = t.route_id
        JOIN buses b ON b.id = t.bus_id
        WHERE (timezone('Asia/Manila', t.started_at))::date = (timezone('Asia/Manila', now()))::date
          AND t.status IN ('Active', 'Ending', 'Ended')
        ORDER BY t.started_at DESC
      `),
    ]);

    const s = stats.rows[0];
    res.json({
      company: company.rows[0] ?? { name: 'TalaByahe', tagline: '' },
      stats: {
        todayTrips: s.trips_today,
        activeTrips: s.active_trips,
        ticketsSold: s.tickets_today,
        totalRevenue: s.revenue_today,
        activeBuses: s.active_buses,
        activeConductors: s.active_conductors,
      },
      recentTickets: tickets.rows.map(mapTicket),
      activeTickets: activeTickets.rows.map(mapTicket),
      activeTrips: activeTrips.rows.map(mapTrip),
      todayTrips: todayTrips.rows.map(mapTrip),
    });
  }),
);

router.get(
  '/employees',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT ${EMPLOYEE_SELECT}
       FROM employees
       WHERE status <> 'Deleted'
       ORDER BY id`,
    );
    res.json(rows.map(mapEmployee));
  }),
);

router.post(
  '/employees',
  asyncHandler(async (req, res) => {
    const {
      name,
      role = 'Conductor',
      route = '—',
      password,
      adminPassword,
    } = req.body ?? {};

    const allowedRoles = new Set(['Conductor', 'Inspector', 'Cashier']);
    const nextRole = String(role || 'Conductor').trim();
    if (!allowedRoles.has(nextRole)) {
      return res.status(400).json({ error: 'Role must be Conductor, Inspector, or Cashier' });
    }
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (!password || String(password).length < 4) {
      return res.status(400).json({ error: 'Employee password must be at least 4 characters' });
    }
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }

    const idPrefix =
      nextRole === 'Inspector' ? 'INS' : nextRole === 'Cashier' ? 'CSH' : 'EMP';
    const { rows: next } = await query(
      `
      SELECT '${idPrefix}-' || LPAD((COALESCE(MAX(SUBSTRING(id FROM 5)::int), 0) + 1)::text, 3, '0') AS id
      FROM employees
      WHERE id ~ ('^' || $1 || '-[0-9]+$')
    `,
      [idPrefix],
    );

    const id = next[0].id;
    const { rows } = await query(
      `INSERT INTO employees (id, name, role, assigned_route, status, password, last_seen_at)
       VALUES ($1, $2, $3, $4, 'Inactive', $5, NULL)
       RETURNING ${EMPLOYEE_SELECT}`,
      [id, name.trim(), nextRole, route, String(password)],
    );
    res.status(201).json(mapEmployee(rows[0]));
  }),
);

router.put(
  '/employees/:id',
  asyncHandler(async (req, res) => {
    const { name, role, route, password, adminPassword } = req.body ?? {};
    const changingPassword = password != null && String(password).length > 0;
    const nextRole = role == null ? null : String(role).trim();

    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }

    if (changingPassword && String(password).length < 4) {
      return res.status(400).json({ error: 'Employee password must be at least 4 characters' });
    }
    if (nextRole != null && !['Conductor', 'Inspector', 'Cashier'].includes(nextRole)) {
      return res.status(400).json({ error: 'Role must be Conductor, Inspector, or Cashier' });
    }

    const { rows } = await query(
      `UPDATE employees
       SET name = COALESCE($2, name),
           role = COALESCE($3, role),
           assigned_route = COALESCE($4, assigned_route),
           password = CASE
             WHEN $5::text IS NULL OR $5::text = '' THEN password
             ELSE $5::text
           END
       WHERE id = $1
         AND status <> 'Deleted'
       RETURNING ${EMPLOYEE_SELECT}`,
      [req.params.id, name ?? null, nextRole, route ?? null, password ?? null],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Employee not found' });
    res.json(mapEmployee(rows[0]));
  }),
);

router.delete(
  '/employees/:id',
  asyncHandler(async (req, res) => {
    if (!isAdminPassword(req.body?.password)) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    const activeTrip = await query(
      `SELECT COUNT(*)::int AS count
       FROM trips
       WHERE conductor_id = $1 AND status IN ('Active', 'Pending', 'Ending')`,
      [req.params.id],
    );
    if (activeTrip.rows[0].count > 0) {
      return res.status(409).json({
        error: "Can't delete this employee — they still have an active or pending trip",
      });
    }

    // Soft-delete: hide from admin/mobile, keep trip/report history.
    const { rows } = await query(
      `UPDATE employees
       SET status = 'Deleted', last_seen_at = NULL
       WHERE id = $1 AND status <> 'Deleted'
       RETURNING id`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Employee not found' });
    res.status(204).end();
  }),
);

router.get(
  '/routes',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT r.id, r.name, r.code, r.stops, r.distance_km, r.status,
              s.first_km, s.first_fare, s.succeeding_per_km
       FROM routes r
       LEFT JOIN route_fare_settings s ON s.route_id = r.id
       WHERE r.status <> 'Deleted'
       ORDER BY r.id`,
    );
    res.json(rows.map(mapRoute));
  }),
);

router.post(
  '/routes',
  asyncHandler(async (req, res) => {
    const { name, code, stops, distanceKm, status = 'Active', adminPassword } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }
    if (!name?.trim() || !code?.trim()) {
      return res.status(400).json({ error: 'Name and code are required' });
    }

    let stopList;
    try {
      stopList = coerceRouteStopLabels(stops, distanceKm);
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Invalid stops' });
    }

    const { rows: next } = await query(`
      SELECT 'R' || (COALESCE(MAX(SUBSTRING(id FROM 2)::int), 0) + 1) AS id
      FROM routes
      WHERE id ~ '^R[0-9]+$'
    `);

    const { rows } = await query(
      `INSERT INTO routes (id, name, code, stops, distance_km, status)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)
       RETURNING id, name, code, stops, distance_km, status`,
      [next[0].id, name.trim(), code.trim(), JSON.stringify(stopList), Number(distanceKm) || 0, status],
    );
    res.status(201).json(await fetchMappedRoute(rows[0].id));
  }),
);

router.put(
  '/routes/:id',
  asyncHandler(async (req, res) => {
    const { name, code, stops, distanceKm, adminPassword } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }

    const { rows: currentRows } = await query(
      `SELECT id, distance_km FROM routes WHERE id = $1 AND status <> 'Deleted'`,
      [req.params.id],
    );
    if (!currentRows[0]) return res.status(404).json({ error: 'Route not found' });

    let stopList = null;
    if (stops != null) {
      try {
        const total =
          distanceKm == null ? Number(currentRows[0].distance_km) : Number(distanceKm);
        stopList = coerceRouteStopLabels(stops, total);
      } catch (err) {
        return res.status(400).json({ error: err.message || 'Invalid stops' });
      }
    }

    const { rows } = await query(
      `UPDATE routes
       SET name = COALESCE($2, name),
           code = COALESCE($3, code),
           stops = COALESCE($4::jsonb, stops),
           distance_km = COALESCE($5, distance_km)
       WHERE id = $1 AND status <> 'Deleted'
       RETURNING id`,
      [
        req.params.id,
        name ?? null,
        code ?? null,
        stopList ? JSON.stringify(stopList) : null,
        distanceKm == null ? null : Number(distanceKm),
      ],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Route not found' });

    // If this route already has fare rules, rebuild the matrix for the new stops.
    if (stopList) {
      try {
        await recomputeRouteFares(req.params.id, { preserveManual: true });
      } catch (err) {
        if (err?.status === 400) {
          return res.status(400).json({ error: err.message });
        }
        throw err;
      }
    }

    res.json(await fetchMappedRoute(req.params.id));
  }),
);

router.put(
  '/routes/:id/fare-settings',
  asyncHandler(async (req, res) => {
    const { firstKm, firstFare, succeedingPerKm, adminPassword } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }

    const firstKmN = Number(firstKm);
    const firstFareN = Number(firstFare);
    const succeedingN = Number(succeedingPerKm);
    if (![firstKmN, firstFareN, succeedingN].every(Number.isFinite)) {
      return res.status(400).json({ error: 'firstKm, firstFare, and succeedingPerKm are required' });
    }
    if (firstKmN < 0 || firstFareN < 0 || succeedingN < 0) {
      return res.status(400).json({ error: 'Fare settings cannot be negative' });
    }

    const route = await fetchMappedRoute(req.params.id);
    if (!route) return res.status(404).json({ error: 'Route not found' });

    await query(
      `INSERT INTO route_fare_settings (route_id, first_km, first_fare, succeeding_per_km, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (route_id)
       DO UPDATE SET
         first_km = EXCLUDED.first_km,
         first_fare = EXCLUDED.first_fare,
         succeeding_per_km = EXCLUDED.succeeding_per_km,
         updated_at = NOW()`,
      [req.params.id, firstKmN, firstFareN, succeedingN],
    );

    let fares;
    try {
      // Saving rate rules rebuilds formula cells; manually edited cells stay.
      fares = await recomputeRouteFares(req.params.id, { preserveManual: true });
    } catch (err) {
      if (err?.status === 400) {
        return res.status(400).json({ error: err.message });
      }
      throw err;
    }

    res.json({
      route: await fetchMappedRoute(req.params.id),
      fares,
    });
  }),
);

router.delete(
  '/routes/:id',
  asyncHandler(async (req, res) => {
    if (!isAdminPassword(req.body?.password)) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    // Soft-delete: hide from admin/mobile, keep trip history for reports.
    const activeTrip = await query(
      `SELECT COUNT(*)::int AS count
       FROM trips
       WHERE route_id = $1 AND status IN ('Active', 'Pending', 'Ending')`,
      [req.params.id],
    );
    if (activeTrip.rows[0].count > 0) {
      return res.status(409).json({ error: "Can't delete this route — a trip is still active" });
    }

    const { rows } = await query(
      `UPDATE routes
       SET status = 'Deleted'
       WHERE id = $1 AND status <> 'Deleted'
       RETURNING id`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Route not found' });

    // Free buses assigned to this route so they can be reused.
    await query(`UPDATE buses SET route_id = NULL WHERE route_id = $1`, [req.params.id]);

    res.status(204).end();
  }),
);

router.get(
  '/fares',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT f.id, f.route_id, f.from_stop, f.to_stop, f.fare, f.is_manual
       FROM fares f
       JOIN routes r ON r.id = f.route_id
       WHERE r.status <> 'Deleted'
         AND f.deleted_at IS NULL
       ORDER BY f.route_id, f.from_stop, f.to_stop`,
    );
    res.json(rows.map(mapFare));
  }),
);

router.post(
  '/fares',
  asyncHandler(async (req, res) => {
    const { routeId, from, to, fare, adminPassword } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }
    if (!routeId || !from || !to || fare == null) {
      return res.status(400).json({ error: 'routeId, from, to, and fare are required' });
    }
    if (String(from).trim() === String(to).trim()) {
      return res.status(400).json({ error: 'From and To stops must be different' });
    }
    const existing = await query(
      `SELECT id FROM fares
       WHERE route_id = $1 AND from_stop = $2 AND to_stop = $3
         AND deleted_at IS NULL
       LIMIT 1`,
      [routeId, from, to],
    );
    if (existing.rows[0]) {
      return res.status(409).json({ error: 'This fare already exists' });
    }
    try {
      const { rows } = await query(
        `INSERT INTO fares (route_id, from_stop, to_stop, fare, is_manual)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING id, route_id, from_stop, to_stop, fare, is_manual`,
        [routeId, from, to, Number(fare)],
      );
      const created = mapFare(rows[0]);
      const discountedFares = await syncDiscountedForSegment(
        created.routeId,
        created.from,
        created.to,
        created.fare,
      );
      res.status(201).json({ ...created, discountedFares });
    } catch (err) {
      if (err?.code === '23505') {
        return res.status(409).json({ error: 'This fare already exists' });
      }
      throw err;
    }
  }),
);

router.put(
  '/fares/:id',
  asyncHandler(async (req, res) => {
    const { routeId, from, to, fare, adminPassword } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }

    const { rows: existingRows } = await query(
      `SELECT id, route_id, from_stop, to_stop, fare, is_manual
       FROM fares
       WHERE id = $1
         AND deleted_at IS NULL
       LIMIT 1`,
      [req.params.id],
    );
    if (!existingRows[0]) return res.status(404).json({ error: 'Fare not found' });
    const previous = mapFare(existingRows[0]);

    // A single-cell edit becomes a manual override and no longer follows the route formula.
    const { rows } = await query(
      `UPDATE fares
       SET route_id = COALESCE($2, route_id),
           from_stop = COALESCE($3, from_stop),
           to_stop = COALESCE($4, to_stop),
           fare = COALESCE($5, fare),
           is_manual = TRUE
       WHERE id = $1
         AND deleted_at IS NULL
       RETURNING id, route_id, from_stop, to_stop, fare, is_manual`,
      [req.params.id, routeId ?? null, from ?? null, to ?? null, fare == null ? null : Number(fare)],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Fare not found' });

    const updated = mapFare(rows[0]);
    const segmentChanged =
      previous.routeId !== updated.routeId ||
      previous.from !== updated.from ||
      previous.to !== updated.to;

    if (segmentChanged) {
      await softDeleteDiscountedSegment(previous.routeId, previous.from, previous.to);
    }

    const discountedFares = await syncDiscountedForSegment(
      updated.routeId,
      updated.from,
      updated.to,
      updated.fare,
    );
    res.json({ ...updated, discountedFares });
  }),
);

router.delete(
  '/fares/:id',
  asyncHandler(async (req, res) => {
    if (!isAdminPassword(req.body?.password)) {
      return res.status(401).json({ error: 'Incorrect password' });
    }
    // Soft-delete: hide from admin/mobile; ticket history already stores fare amounts.
    const { rows } = await query(
      `UPDATE fares
       SET deleted_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING id, route_id, from_stop, to_stop`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Fare not found' });
    await softDeleteDiscountedSegment(rows[0].route_id, rows[0].from_stop, rows[0].to_stop);
    res.status(204).end();
  }),
);

router.get(
  '/buses',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT id, plate, route_id, capacity, status
       FROM buses
       WHERE status <> 'Deleted'
       ORDER BY id`,
    );
    res.json(rows.map(mapBus));
  }),
);

router.post(
  '/buses',
  asyncHandler(async (req, res) => {
    const { id, plate, capacity = 45, adminPassword } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }
    const busId = String(id || '').trim().toUpperCase();
    const busPlate = String(plate || '').trim();
    const busCapacity = Number(capacity);
    if (!busId) {
      return res.status(400).json({ error: 'Bus ID is required' });
    }
    if (!busPlate) {
      return res.status(400).json({ error: 'Plate is required' });
    }
    if (!Number.isFinite(busCapacity) || busCapacity <= 0) {
      return res.status(400).json({ error: 'Capacity must be a positive number' });
    }

    const existing = await query(
      `SELECT id, plate, status FROM buses WHERE id = $1 OR plate = $2 LIMIT 1`,
      [busId, busPlate],
    );
    if (existing.rows[0]) {
      const row = existing.rows[0];
      if (row.status === 'Deleted' && row.id === busId) {
        const { rows } = await query(
          `UPDATE buses
           SET plate = $2, route_id = NULL, capacity = $3, status = 'Available'
           WHERE id = $1
           RETURNING id, plate, route_id, capacity, status`,
          [busId, busPlate, busCapacity],
        );
        return res.status(201).json(mapBus(rows[0]));
      }
      if (row.id === busId) {
        return res.status(409).json({ error: 'Bus ID already exists' });
      }
      return res.status(409).json({ error: 'Plate number already exists' });
    }

    const { rows } = await query(
      `INSERT INTO buses (id, plate, route_id, capacity, status)
       VALUES ($1, $2, NULL, $3, 'Available')
       RETURNING id, plate, route_id, capacity, status`,
      [busId, busPlate, busCapacity],
    );
    res.status(201).json(mapBus(rows[0]));
  }),
);

router.put(
  '/buses/:id',
  asyncHandler(async (req, res) => {
    const { plate, adminPassword } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }
    if (!plate?.trim()) {
      return res.status(400).json({ error: 'Plate is required' });
    }

    const { rows } = await query(
      `UPDATE buses
       SET plate = $2
       WHERE id = $1 AND status <> 'Deleted'
       RETURNING id, plate, route_id, capacity, status`,
      [req.params.id, plate.trim()],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Bus not found' });
    res.json(mapBus(rows[0]));
  }),
);

router.delete(
  '/buses/:id',
  asyncHandler(async (req, res) => {
    if (!isAdminPassword(req.body?.password)) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    const activeTrip = await query(
      `SELECT COUNT(*)::int AS count
       FROM trips
       WHERE bus_id = $1 AND status IN ('Active', 'Pending', 'Ending')`,
      [req.params.id],
    );
    if (activeTrip.rows[0].count > 0) {
      return res.status(409).json({ error: "Can't delete this bus — a trip is still active" });
    }

    const bus = await query(
      `SELECT status FROM buses WHERE id = $1 AND status <> 'Deleted'`,
      [req.params.id],
    );
    if (!bus.rows[0]) return res.status(404).json({ error: 'Bus not found' });
    if (bus.rows[0].status === 'On Trip') {
      return res.status(409).json({ error: "Can't delete this bus — a trip is still active" });
    }

    // Soft-delete so trip history stays available for reports.
    await query(`UPDATE buses SET status = 'Deleted', route_id = NULL WHERE id = $1`, [req.params.id]);
    res.status(204).end();
  }),
);

router.get(
  '/fares/lookup',
  asyncHandler(async (req, res) => {
    const { routeId, from, to } = req.query;
    if (!routeId || !from || !to) {
      return res.status(400).json({ error: 'routeId, from, and to are required' });
    }
    const { rows } = await query(
      `SELECT fare FROM fares
       WHERE route_id = $1
         AND deleted_at IS NULL
         AND ((from_stop = $2 AND to_stop = $3) OR (from_stop = $3 AND to_stop = $2))
       LIMIT 1`,
      [routeId, from, to],
    );
    if (!rows[0]) return res.status(404).json({ error: 'No fare found for this segment' });
    res.json({ fare: Number(rows[0].fare) });
  }),
);

router.get(
  '/discounted-fares',
  asyncHandler(async (req, res) => {
    const discountType = String(req.query.type || '').trim();
    const params = [];
    let where = `WHERE f.deleted_at IS NULL AND r.status <> 'Deleted'`;
    if (discountType) {
      if (!DISCOUNT_TYPES.has(discountType)) {
        return res.status(400).json({ error: 'type must be Senior, PWD, or Student' });
      }
      params.push(discountType);
      where += ` AND f.discount_type = $${params.length}`;
    }
    const { rows } = await query(
      `SELECT f.id, f.route_id, f.discount_type, f.from_stop, f.to_stop, f.fare
       FROM discounted_fares f
       JOIN routes r ON r.id = f.route_id
       ${where}
       ORDER BY f.discount_type, f.route_id, f.from_stop, f.to_stop`,
      params,
    );
    res.json(rows.map(mapDiscountedFare));
  }),
);

router.post(
  '/discounted-fares',
  asyncHandler(async (req, res) => {
    const { routeId, discountType, from, to, fare, adminPassword } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }
    if (!routeId || !discountType || !from || !to || fare == null) {
      return res.status(400).json({ error: 'routeId, discountType, from, to, and fare are required' });
    }
    if (!DISCOUNT_TYPES.has(discountType)) {
      return res.status(400).json({ error: 'discountType must be Senior, PWD, or Student' });
    }
    if (from === to) {
      return res.status(400).json({ error: 'From and To stops must be different' });
    }
    const existing = await query(
      `SELECT id FROM discounted_fares
       WHERE route_id = $1 AND discount_type = $2 AND from_stop = $3 AND to_stop = $4
         AND deleted_at IS NULL
       LIMIT 1`,
      [routeId, discountType, from, to],
    );
    if (existing.rows[0]) {
      return res.status(409).json({ error: 'This discounted fare already exists' });
    }
    try {
      const { rows } = await query(
        `INSERT INTO discounted_fares (route_id, discount_type, from_stop, to_stop, fare)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, route_id, discount_type, from_stop, to_stop, fare`,
        [routeId, discountType, from, to, Number(fare)],
      );
      res.status(201).json(mapDiscountedFare(rows[0]));
    } catch (err) {
      if (err?.code === '23505') {
        return res.status(409).json({ error: 'This discounted fare already exists' });
      }
      throw err;
    }
  }),
);

router.put(
  '/discounted-fares/:id',
  asyncHandler(async (req, res) => {
    const { routeId, discountType, from, to, fare, adminPassword } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }
    if (discountType && !DISCOUNT_TYPES.has(discountType)) {
      return res.status(400).json({ error: 'discountType must be Senior, PWD, or Student' });
    }
    const { rows } = await query(
      `UPDATE discounted_fares
       SET route_id = COALESCE($2, route_id),
           discount_type = COALESCE($3, discount_type),
           from_stop = COALESCE($4, from_stop),
           to_stop = COALESCE($5, to_stop),
           fare = COALESCE($6, fare)
       WHERE id = $1
         AND deleted_at IS NULL
       RETURNING id, route_id, discount_type, from_stop, to_stop, fare`,
      [
        req.params.id,
        routeId ?? null,
        discountType ?? null,
        from ?? null,
        to ?? null,
        fare == null ? null : Number(fare),
      ],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Discounted fare not found' });
    res.json(mapDiscountedFare(rows[0]));
  }),
);

router.delete(
  '/discounted-fares/:id',
  asyncHandler(async (req, res) => {
    if (!isAdminPassword(req.body?.password)) {
      return res.status(401).json({ error: 'Incorrect password' });
    }
    const { rows } = await query(
      `UPDATE discounted_fares
       SET deleted_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING id`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Discounted fare not found' });
    res.status(204).end();
  }),
);

router.get(
  '/discounted-fares/lookup',
  asyncHandler(async (req, res) => {
    const { routeId, from, to, type } = req.query;
    if (!routeId || !from || !to || !type) {
      return res.status(400).json({ error: 'routeId, from, to, and type are required' });
    }
    if (!DISCOUNT_TYPES.has(String(type))) {
      return res.status(400).json({ error: 'type must be Senior, PWD, or Student' });
    }
    const { rows } = await query(
      `SELECT fare FROM discounted_fares
       WHERE route_id = $1
         AND discount_type = $2
         AND deleted_at IS NULL
         AND ((from_stop = $3 AND to_stop = $4) OR (from_stop = $4 AND to_stop = $3))
       LIMIT 1`,
      [routeId, type, from, to],
    );
    if (!rows[0]) return res.status(404).json({ error: 'No discounted fare found for this segment' });
    res.json({ fare: Number(rows[0].fare) });
  }),
);

router.get(
  '/discount-settings',
  asyncHandler(async (_req, res) => {
    await query(`
      INSERT INTO discount_settings (discount_type, percent)
      VALUES ('Senior', 20), ('PWD', 20), ('Student', 20)
      ON CONFLICT (discount_type) DO NOTHING
    `);
    const { rows } = await query(
      `SELECT discount_type, percent
       FROM discount_settings
       ORDER BY CASE discount_type
         WHEN 'Senior' THEN 1
         WHEN 'PWD' THEN 2
         WHEN 'Student' THEN 3
         ELSE 4
       END`,
    );
    res.json(
      rows.map((row) => ({
        discountType: row.discount_type,
        percent: Number(row.percent),
      })),
    );
  }),
);

router.put(
  '/discount-settings',
  asyncHandler(async (req, res) => {
    const { adminPassword, rates } = req.body ?? {};
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }
    if (!rates || typeof rates !== 'object') {
      return res.status(400).json({ error: 'rates object is required' });
    }

    const nextRates = {};
    for (const type of DISCOUNT_TYPES) {
      if (rates[type] == null || rates[type] === '') {
        return res.status(400).json({ error: `${type} percent is required` });
      }
      const percent = Number(rates[type]);
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
        return res.status(400).json({ error: `${type} percent must be between 0 and 100` });
      }
      nextRates[type] = Math.round(percent * 100) / 100;
    }

    await query('BEGIN');
    try {
      for (const [type, percent] of Object.entries(nextRates)) {
        await query(
          `INSERT INTO discount_settings (discount_type, percent)
           VALUES ($1, $2)
           ON CONFLICT (discount_type)
           DO UPDATE SET percent = EXCLUDED.percent`,
          [type, percent],
        );
      }

      const { rows: regular } = await query(
        `SELECT route_id, from_stop, to_stop, fare
         FROM fares
         WHERE deleted_at IS NULL`,
      );

      await query(`DELETE FROM discounted_fares`);
      for (const [type, percent] of Object.entries(nextRates)) {
        const multiplier = 1 - percent / 100;
        for (const fare of regular) {
          const discounted = Math.round(Number(fare.fare) * multiplier * 100) / 100;
          await query(
            `INSERT INTO discounted_fares (route_id, discount_type, from_stop, to_stop, fare)
             VALUES ($1, $2, $3, $4, $5)`,
            [fare.route_id, type, fare.from_stop, fare.to_stop, discounted],
          );
        }
      }

      await query('COMMIT');
    } catch (err) {
      await query('ROLLBACK');
      throw err;
    }

    const { rows } = await query(
      `SELECT discount_type, percent
       FROM discount_settings
       ORDER BY CASE discount_type
         WHEN 'Senior' THEN 1
         WHEN 'PWD' THEN 2
         WHEN 'Student' THEN 3
         ELSE 4
       END`,
    );
    const { rows: discountedRows } = await query(
      `SELECT id, route_id, discount_type, from_stop, to_stop, fare
       FROM discounted_fares
       WHERE deleted_at IS NULL
       ORDER BY discount_type, route_id, from_stop, to_stop`,
    );

    res.json({
      settings: rows.map((row) => ({
        discountType: row.discount_type,
        percent: Number(row.percent),
      })),
      discountedFares: discountedRows.map(mapDiscountedFare),
    });
  }),
);

router.get(
  '/trips/active',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(`
      SELECT t.id, t.route_id, r.name AS route_name, t.bus_id, b.plate AS bus_plate,
             t.conductor_id, t.conductor_name, t.status, t.started_at, t.ended_at,
             r.stops,
             (SELECT COUNT(*)::int FROM tickets tk WHERE tk.trip_id = t.id) AS ticket_count,
             (SELECT COALESCE(SUM(fare), 0)::float FROM tickets tk WHERE tk.trip_id = t.id) AS earnings
      FROM trips t
      JOIN routes r ON r.id = t.route_id
      JOIN buses b ON b.id = t.bus_id
      WHERE t.status IN ('Active', 'Ending')
      ORDER BY t.started_at DESC
    `);
    res.json(rows.map(mapTrip));
  }),
);

router.get(
  '/trips',
  asyncHandler(async (req, res) => {
    const date =
      req.query.date ||
      new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
    const { rows } = await query(
      `
      SELECT t.id, t.route_id, r.name AS route_name, t.bus_id, b.plate AS bus_plate,
             t.conductor_id, t.conductor_name, t.status, t.started_at, t.ended_at,
             r.stops,
             (SELECT COUNT(*)::int FROM tickets tk WHERE tk.trip_id = t.id) AS ticket_count,
             (SELECT COALESCE(SUM(fare), 0)::float FROM tickets tk WHERE tk.trip_id = t.id) AS earnings
      FROM trips t
      JOIN routes r ON r.id = t.route_id
      JOIN buses b ON b.id = t.bus_id
      WHERE (timezone('Asia/Manila', t.started_at))::date = $1::date
      ORDER BY t.started_at DESC
    `,
      [date],
    );
    res.json(rows.map(mapTrip));
  }),
);

const TRIP_DETAIL_SELECT = `
  SELECT t.id, t.route_id, r.name AS route_name, t.bus_id, b.plate AS bus_plate,
         t.conductor_id, t.conductor_name, t.status, t.started_at, t.ended_at,
         r.stops,
         (SELECT COUNT(*)::int FROM tickets tk WHERE tk.trip_id = t.id) AS ticket_count,
         (SELECT COALESCE(SUM(fare), 0)::float FROM tickets tk WHERE tk.trip_id = t.id) AS earnings
  FROM trips t
  JOIN routes r ON r.id = t.route_id
  JOIN buses b ON b.id = t.bus_id
`;

/** Active trip + tickets for inspector boarding checks. */
router.get(
  '/inspector/active-trip',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(`
      ${TRIP_DETAIL_SELECT}
      WHERE t.status IN ('Active', 'Ending')
      ORDER BY t.started_at DESC
      LIMIT 1
    `);
    if (!rows[0]) {
      return res.json({ trip: null, tickets: [] });
    }

    const tickets = await query(
      `SELECT id, trip_id, route_id, from_stop, to_stop, fare, base_fare, discount_applied,
              discount_type, baggage_fee, print_count, print_log, issued_at, conductor_name, bus_id
       FROM tickets
       WHERE trip_id = $1
       ORDER BY issued_at DESC`,
      [rows[0].id],
    );

    res.json({
      trip: mapTrip(rows[0]),
      tickets: tickets.rows.map(mapTicket),
    });
  }),
);

/** Conductor homepage: today's summary + ended trips. */
router.get(
  '/trips/conductor-day',
  asyncHandler(async (req, res) => {
    const conductorId = String(req.query.conductorId || '').trim();
    if (!conductorId) {
      return res.status(400).json({ error: 'conductorId is required' });
    }

    const date =
      req.query.date ||
      new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

    const { rows } = await query(
      `
      SELECT t.id, t.route_id, r.name AS route_name, t.bus_id, b.plate AS bus_plate,
             t.conductor_id, t.conductor_name, t.status, t.started_at, t.ended_at,
             r.stops,
             (SELECT COUNT(*)::int FROM tickets tk WHERE tk.trip_id = t.id) AS ticket_count,
             (SELECT COALESCE(SUM(fare), 0)::float FROM tickets tk WHERE tk.trip_id = t.id) AS earnings
      FROM trips t
      JOIN routes r ON r.id = t.route_id
      JOIN buses b ON b.id = t.bus_id
      WHERE t.conductor_id = $1
        AND (timezone('Asia/Manila', t.started_at))::date = $2::date
        AND t.status IN ('Active', 'Ending', 'Ended')
      ORDER BY t.started_at DESC
    `,
      [conductorId, date],
    );

    const trips = rows.map(mapTrip);
    const pastTrips = trips.filter((trip) => trip.status === 'Ended');
    const summary = trips.reduce(
      (acc, trip) => {
        acc.totalTrips += 1;
        acc.totalTickets += Number(trip.ticketCount || 0);
        acc.totalEarnings += Number(trip.earnings || 0);
        return acc;
      },
      { totalTrips: 0, totalTickets: 0, totalEarnings: 0 },
    );
    summary.totalEarnings = Number(summary.totalEarnings.toFixed(2));

    res.json({
      date,
      summary,
      pastTrips,
      trips,
    });
  }),
);

function manilaBusinessDate(value) {
  return (
    value ||
    new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
  );
}

function mapRemittance(row) {
  if (!row) return null;
  return {
    id: row.id,
    conductorId: row.conductor_id,
    conductorName: row.conductor_name,
    cashierId: row.cashier_id,
    cashierName: row.cashier_name,
    businessDate: row.business_date,
    totalEarnings: Number(row.total_earnings || 0),
    totalTrips: Number(row.total_trips || 0),
    totalTickets: Number(row.total_tickets || 0),
    remittedAt: row.remitted_at,
    status: row.status,
  };
}

router.get(
  '/remittances/day-status',
  asyncHandler(async (req, res) => {
    const conductorId = String(req.query.conductorId || '').trim().toUpperCase();
    if (!conductorId) {
      return res.status(400).json({ error: 'conductorId is required' });
    }
    const date = manilaBusinessDate(req.query.date);

    const { rows } = await query(
      `SELECT id, conductor_id, conductor_name, cashier_id, cashier_name, business_date,
              total_earnings, total_trips, total_tickets, remitted_at, status
       FROM daily_remittances
       WHERE conductor_id = $1
         AND business_date = $2::date
         AND status = 'Remitted'
       LIMIT 1`,
      [conductorId, date],
    );

    res.json({
      date,
      locked: Boolean(rows[0]),
      remittance: mapRemittance(rows[0]),
    });
  }),
);

router.get(
  '/remittances/locked-today',
  asyncHandler(async (req, res) => {
    const date = manilaBusinessDate(req.query.date);
    const { rows } = await query(
      `SELECT id, conductor_id, conductor_name, cashier_id, cashier_name, business_date,
              total_earnings, total_trips, total_tickets, remitted_at, status
       FROM daily_remittances
       WHERE business_date = $1::date
         AND status = 'Remitted'
       ORDER BY conductor_name ASC`,
      [date],
    );
    res.json({
      date,
      locked: rows.map(mapRemittance),
    });
  }),
);

router.post(
  '/remittances/unlock',
  asyncHandler(async (req, res) => {
    const conductorId = String(req.body?.conductorId || '').trim().toUpperCase();
    const adminPassword = req.body?.adminPassword;
    const date = manilaBusinessDate(req.body?.date);

    if (!conductorId) {
      return res.status(400).json({ error: 'conductorId is required' });
    }
    if (!isAdminPassword(adminPassword)) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }

    const { rows } = await query(
      `UPDATE daily_remittances
       SET status = 'Unlocked'
       WHERE conductor_id = $1
         AND business_date = $2::date
         AND status = 'Remitted'
       RETURNING id, conductor_id, conductor_name, cashier_id, cashier_name, business_date,
                 total_earnings, total_trips, total_tickets, remitted_at, status`,
      [conductorId, date],
    );

    if (!rows[0]) {
      return res.status(404).json({ error: 'No locked remittance found for this conductor today' });
    }

    res.json({
      ok: true,
      locked: false,
      remittance: mapRemittance(rows[0]),
    });
  }),
);

router.post(
  '/remittances/confirm',
  asyncHandler(async (req, res) => {
    const conductorId = String(req.body?.conductorId || '').trim().toUpperCase();
    const cashierId = String(req.body?.cashierId || '').trim().toUpperCase();
    const date = manilaBusinessDate(req.body?.date);

    if (!conductorId || !cashierId) {
      return res.status(400).json({ error: 'conductorId and cashierId are required' });
    }

    const [conductorResult, cashierResult, openTrip, existing] = await Promise.all([
      query(
        `SELECT id, name, role FROM employees WHERE id = $1 AND status <> 'Deleted'`,
        [conductorId],
      ),
      query(
        `SELECT id, name, role FROM employees WHERE id = $1 AND status <> 'Deleted'`,
        [cashierId],
      ),
      query(
        `SELECT id, status FROM trips
         WHERE conductor_id = $1 AND status IN ('Active', 'Pending', 'Ending')
         LIMIT 1`,
        [conductorId],
      ),
      query(
        `SELECT id, status FROM daily_remittances
         WHERE conductor_id = $1 AND business_date = $2::date
         LIMIT 1`,
        [conductorId, date],
      ),
    ]);

    const conductor = conductorResult.rows[0];
    const cashier = cashierResult.rows[0];
    if (!conductor || conductor.role !== 'Conductor') {
      return res.status(404).json({ error: 'Conductor not found' });
    }
    if (!cashier || cashier.role !== 'Cashier') {
      return res.status(403).json({ error: 'Cashier account required' });
    }
    if (openTrip.rows[0]) {
      return res.status(409).json({
        error: 'Cannot remit while the conductor still has an open trip. End the trip first.',
      });
    }
    if (existing.rows[0]?.status === 'Remitted') {
      return res.status(409).json({ error: 'This conductor has already remitted for today' });
    }

    const { rows: tripRows } = await query(
      `
      SELECT
        COUNT(*)::int AS total_trips,
        COALESCE(SUM(ticket_count), 0)::int AS total_tickets,
        COALESCE(SUM(earnings), 0)::float AS total_earnings
      FROM (
        SELECT
          (SELECT COUNT(*)::int FROM tickets tk WHERE tk.trip_id = t.id) AS ticket_count,
          (SELECT COALESCE(SUM(fare), 0)::float FROM tickets tk WHERE tk.trip_id = t.id) AS earnings
        FROM trips t
        WHERE t.conductor_id = $1
          AND (timezone('Asia/Manila', t.started_at))::date = $2::date
          AND t.status IN ('Active', 'Ending', 'Ended')
      ) day_trips
    `,
      [conductorId, date],
    );

    const totals = tripRows[0] || { total_trips: 0, total_tickets: 0, total_earnings: 0 };
    const remittanceId = `REM-${date.replace(/-/g, '')}-${conductorId}`;

    const { rows } = await query(
      `
      INSERT INTO daily_remittances
        (id, conductor_id, conductor_name, cashier_id, cashier_name, business_date,
         total_earnings, total_trips, total_tickets, status)
      VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, 'Remitted')
      ON CONFLICT (conductor_id, business_date)
      DO UPDATE SET
        cashier_id = EXCLUDED.cashier_id,
        cashier_name = EXCLUDED.cashier_name,
        total_earnings = EXCLUDED.total_earnings,
        total_trips = EXCLUDED.total_trips,
        total_tickets = EXCLUDED.total_tickets,
        remitted_at = NOW(),
        status = 'Remitted'
      RETURNING id, conductor_id, conductor_name, cashier_id, cashier_name, business_date,
                total_earnings, total_trips, total_tickets, remitted_at, status
    `,
      [
        remittanceId,
        conductor.id,
        conductor.name,
        cashier.id,
        cashier.name,
        date,
        Number(totals.total_earnings || 0),
        Number(totals.total_trips || 0),
        Number(totals.total_tickets || 0),
      ],
    );

    res.status(201).json({
      ok: true,
      locked: true,
      remittance: mapRemittance(rows[0]),
    });
  }),
);

/** Restore an in-progress trip after app reinstall / cleared local storage. */
router.get(
  '/trips/current',
  asyncHandler(async (req, res) => {
    const conductorId = String(req.query.conductorId || '').trim();
    if (!conductorId) {
      return res.status(400).json({ error: 'conductorId is required' });
    }

    const { rows } = await query(
      `${TRIP_DETAIL_SELECT}
       WHERE t.status IN ('Active', 'Pending', 'Ending')
         AND t.conductor_id = $1
       ORDER BY t.started_at DESC
       LIMIT 1`,
      [conductorId],
    );

    if (!rows[0]) {
      return res.json({ trip: null, tickets: [] });
    }

    const tickets = await query(
      `SELECT id, trip_id, route_id, from_stop, to_stop, fare, base_fare, discount_applied,
              discount_type, baggage_fee, print_count, print_log, issued_at, conductor_name, bus_id
       FROM tickets
       WHERE trip_id = $1
       ORDER BY issued_at DESC`,
      [rows[0].id],
    );

    res.json({
      trip: mapTrip(rows[0]),
      tickets: tickets.rows.map(mapTicket),
    });
  }),
);

router.get(
  '/trips/pending',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(`
      ${TRIP_DETAIL_SELECT}
      WHERE t.status IN ('Pending', 'Ending')
      ORDER BY CASE t.status WHEN 'Pending' THEN 0 WHEN 'Ending' THEN 1 ELSE 2 END,
               t.started_at ASC
    `);
    res.json(rows.map(mapTrip));
  }),
);

router.post(
  '/trips',
  asyncHandler(async (req, res) => {
    const { routeId, busId, conductorId, conductorName } = req.body ?? {};
    if (!routeId || !busId || !conductorId) {
      return res.status(400).json({ error: 'routeId, busId, and conductorId are required' });
    }

    const businessDate = manilaBusinessDate();
    const [routeResult, busResult, conductorResult, openTrip, remittance] = await Promise.all([
      query(`SELECT id, name, stops FROM routes WHERE id = $1 AND status = 'Active'`, [routeId]),
      query('SELECT id, plate, status FROM buses WHERE id = $1', [busId]),
      query(`SELECT id, name FROM employees WHERE id = $1 AND status <> 'Deleted'`, [conductorId]),
      query(
        `SELECT id FROM trips
         WHERE status IN ('Active', 'Pending', 'Ending') AND (conductor_id = $1 OR bus_id = $2)
         LIMIT 1`,
        [conductorId, busId],
      ),
      query(
        `SELECT id FROM daily_remittances
         WHERE conductor_id = $1
           AND business_date = $2::date
           AND status = 'Remitted'
         LIMIT 1`,
        [conductorId, businessDate],
      ),
    ]);

    if (!routeResult.rows[0]) return res.status(404).json({ error: 'Route not found' });
    if (!busResult.rows[0]) return res.status(404).json({ error: 'Bus not found' });
    if (!conductorResult.rows[0]) return res.status(404).json({ error: 'Conductor not found' });
    if (remittance.rows[0]) {
      return res.status(403).json({ error: 'Day already remitted. App is locked until tomorrow.' });
    }
    if (busResult.rows[0].status !== 'Available') {
      return res.status(409).json({ error: 'Bus is not available' });
    }
    if (openTrip.rows[0]) {
      return res.status(409).json({ error: 'Conductor or bus already has an active or pending trip' });
    }

    const { rows: next } = await query(`
      SELECT 'TRIP-' || TO_CHAR(NOW(), 'YYMMDD') || '-' ||
             LPAD((COALESCE(MAX(SUBSTRING(id FROM 13)::int), 0) + 1)::text, 3, '0') AS id
      FROM trips
      WHERE id ~ ('^TRIP-' || TO_CHAR(NOW(), 'YYMMDD') || '-[0-9]+$')
    `);

    const id = next[0].id;
    const name = conductorName || conductorResult.rows[0].name;

    const { rows } = await query(
      `INSERT INTO trips (id, route_id, bus_id, conductor_id, conductor_name, status)
       VALUES ($1, $2, $3, $4, $5, 'Pending')
       RETURNING id, route_id, bus_id, conductor_id, conductor_name, status, started_at, ended_at`,
      [id, routeId, busId, conductorId, name],
    );

    res.status(201).json(
      mapTrip({
        ...rows[0],
        route_name: routeResult.rows[0].name,
        bus_plate: busResult.rows[0].plate,
        stops: routeResult.rows[0].stops,
        ticket_count: 0,
        earnings: 0,
      }),
    );
  }),
);

router.get(
  '/trips/:id',
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `${TRIP_DETAIL_SELECT}
       WHERE t.id = $1`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Trip not found' });
    res.json(mapTrip(rows[0]));
  }),
);

router.post(
  '/trips/:id/approve',
  asyncHandler(async (req, res) => {
    await query('BEGIN');
    try {
      const { rows: currentRows } = await query(
        `SELECT id, route_id, bus_id, status
         FROM trips
         WHERE id = $1
           AND status IN ('Pending', 'Ending')
         LIMIT 1`,
        [req.params.id],
      );
      if (!currentRows[0]) {
        await query('ROLLBACK');
        return res.status(404).json({ error: 'Pending trip request not found' });
      }

      if (currentRows[0].status === 'Ending') {
        const { rows } = await query(
          `UPDATE trips
           SET status = 'Ended', ended_at = NOW()
           WHERE id = $1 AND status = 'Ending'
           RETURNING id, bus_id`,
          [req.params.id],
        );
        if (!rows[0]) {
          await query('ROLLBACK');
          return res.status(404).json({ error: 'Trip end request not found' });
        }
        await query(`UPDATE buses SET status = 'Available' WHERE id = $1`, [rows[0].bus_id]);
        const detail = await query(
          `${TRIP_DETAIL_SELECT}
           WHERE t.id = $1`,
          [rows[0].id],
        );
        await query('COMMIT');
        return res.json(mapTrip(detail.rows[0]));
      }

      const { rows } = await query(
        `UPDATE trips
         SET status = 'Active', started_at = NOW()
         WHERE id = $1 AND status = 'Pending'
         RETURNING id, route_id, bus_id, conductor_id, conductor_name, status, started_at, ended_at`,
        [req.params.id],
      );
      if (!rows[0]) {
        await query('ROLLBACK');
        return res.status(404).json({ error: 'Pending trip not found' });
      }

      const busCheck = await query(`SELECT id, plate, status FROM buses WHERE id = $1`, [rows[0].bus_id]);
      if (!busCheck.rows[0] || busCheck.rows[0].status !== 'Available') {
        await query('ROLLBACK');
        return res.status(409).json({ error: 'Bus is no longer available' });
      }

      await query(`UPDATE buses SET status = 'On Trip', route_id = $2 WHERE id = $1`, [
        rows[0].bus_id,
        rows[0].route_id,
      ]);

      const detail = await query(
        `${TRIP_DETAIL_SELECT}
         WHERE t.id = $1`,
        [rows[0].id],
      );
      await query('COMMIT');
      res.json(mapTrip(detail.rows[0]));
    } catch (err) {
      await query('ROLLBACK');
      throw err;
    }
  }),
);

router.post(
  '/trips/:id/reject',
  asyncHandler(async (req, res) => {
    const { rows: currentRows } = await query(
      `SELECT id, status
       FROM trips
       WHERE id = $1
         AND status IN ('Pending', 'Ending')
       LIMIT 1`,
      [req.params.id],
    );
    if (!currentRows[0]) {
      return res.status(404).json({ error: 'Pending trip request not found' });
    }

    if (currentRows[0].status === 'Ending') {
      const { rows } = await query(
        `UPDATE trips
         SET status = 'Active'
         WHERE id = $1 AND status = 'Ending'
         RETURNING id, status`,
        [req.params.id],
      );
      if (!rows[0]) return res.status(404).json({ error: 'Trip end request not found' });
      return res.json({ ok: true, id: rows[0].id, status: rows[0].status });
    }

    const { rows } = await query(
      `UPDATE trips
       SET status = 'Rejected', ended_at = NOW()
       WHERE id = $1 AND status = 'Pending'
       RETURNING id, status`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Pending trip not found' });
    res.json({ ok: true, id: rows[0].id, status: rows[0].status });
  }),
);

router.post(
  '/trips/:id/end',
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `UPDATE trips
       SET status = 'Ending'
       WHERE id = $1 AND status = 'Active'
       RETURNING id`,
      [req.params.id],
    );

    let tripId = rows[0]?.id;
    if (!tripId) {
      const existing = await query(
        `SELECT id, status
         FROM trips
         WHERE id = $1
         LIMIT 1`,
        [req.params.id],
      );
      if (!existing.rows[0]) {
        return res.status(404).json({ error: 'Active trip not found' });
      }
      if (existing.rows[0].status !== 'Ending') {
        return res.status(404).json({ error: 'Active trip not found' });
      }
      tripId = existing.rows[0].id;
    }

    const detail = await query(
      `${TRIP_DETAIL_SELECT}
       WHERE t.id = $1`,
      [tripId],
    );
    res.json(mapTrip(detail.rows[0]));
  }),
);

router.get(
  '/tickets',
  asyncHandler(async (req, res) => {
    const date = req.query.date;
    const params = [];
    let where = '';
    if (date) {
      params.push(date);
      where = "WHERE (timezone('Asia/Manila', issued_at))::date = $1::date";
    }
    const { rows } = await query(
      `SELECT id, trip_id, route_id, from_stop, to_stop, fare, base_fare, discount_applied,
              discount_type, baggage_fee, print_count, print_log, issued_at, conductor_name, bus_id
       FROM tickets
       ${where}
       ORDER BY issued_at DESC
       LIMIT 100`,
      params,
    );
    res.json(rows.map(mapTicket));
  }),
);

/** Client-recorded time (offline). Rejects invalid, far-future, or very old values. */
function parseClientTime(value) {
  if (!value) return null;
  const d = new Date(value);
  const ms = d.getTime();
  if (!Number.isFinite(ms)) return null;
  const now = Date.now();
  if (ms > now + 5 * 60 * 1000) return new Date(now).toISOString();
  if (ms < now - 30 * 24 * 60 * 60 * 1000) return null;
  return d.toISOString();
}

function parseClientTimes(values) {
  if (!Array.isArray(values)) return [];
  return values.map(parseClientTime).filter(Boolean);
}

router.post(
  '/tickets',
  asyncHandler(async (req, res) => {
    const { tripId, from, to, fare, baseFare, discountApplied, discountType, baggageFee, id, printCount, printTimes, issuedAt } =
      req.body ?? {};
    if (!tripId || !from || !to || fare == null) {
      return res.status(400).json({ error: 'tripId, from, to, and fare are required' });
    }

    const applied = Boolean(discountApplied);
    const normalizedDiscountType = String(discountType || '').trim();
    if (applied) {
      if (!DISCOUNT_TYPES.has(normalizedDiscountType)) {
        return res.status(400).json({ error: 'discountType must be Senior, PWD, or Student' });
      }
    }
    const savedDiscountType = applied ? normalizedDiscountType : null;
    const savedBaggageFee = Math.max(0, Number(baggageFee || 0));
    const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
    const savedPrintLog = parseClientTimes(printTimes).slice(0, 3);
    const savedPrintCount = Math.min(
      3,
      Math.max(0, Number(printCount || 0), savedPrintLog.length),
    );
    const savedIssuedAt = parseClientTime(issuedAt);

    const { rows: tripRows } = await query(
      `SELECT t.id, t.route_id, t.bus_id, t.conductor_id, t.conductor_name, t.status
       FROM trips t
       WHERE t.id = $1`,
      [tripId],
    );
    const trip = tripRows[0];
    if (!trip || trip.status !== 'Active') {
      return res.status(404).json({ error: 'Active trip not found' });
    }

    const { rows: conductorRows } = await query(
      `SELECT id FROM employees WHERE id = $1 AND status <> 'Deleted'`,
      [trip.conductor_id],
    );
    if (!conductorRows[0]) {
      return res.status(404).json({ error: 'Conductor not found' });
    }

    let ticketId = null;
    const requestedId = String(id || '').trim().toUpperCase();
    const empMatch = String(trip.conductor_id || '').match(/(\d+)\s*$/);
    const empNum = empMatch ? Number(empMatch[1]) : null;
    const manilaDay = new Date()
      .toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
      .replace(/-/g, '');
    const isDatedTicketId = (value) => /^TKT-\d+-\d{8}-\d+$/.test(value);
    const isLegacyTicketId = (value) => /^TKT-\d+-\d+$/.test(value) && !isDatedTicketId(value);
    if (requestedId) {
      // Current: TKT-{emp}-{YYYYMMDD}-{seq}  Legacy offline queue: TKT-{emp}-{seq}
      if (!isDatedTicketId(requestedId) && !isLegacyTicketId(requestedId)) {
        return res.status(400).json({ error: 'id must look like TKT-1-20261218-0001' });
      }
      const existing = await query(`SELECT id FROM tickets WHERE id = $1`, [requestedId]);
      if (existing.rows[0]) {
        return res.status(409).json({ error: 'Ticket id already exists' });
      }
      ticketId = requestedId;
    } else {
      if (!empNum || !Number.isFinite(empNum) || empNum <= 0) {
        return res.status(400).json({ error: 'Conductor id is required to allocate a ticket number' });
      }
      // Daily reset: only count today's Manila-dated ids for this conductor.
      const prefix = `TKT-${empNum}-${manilaDay}-`;
      const { rows: existingIds } = await query(`SELECT id FROM tickets WHERE id LIKE $1`, [`${prefix}%`]);
      let maxSeq = 0;
      const seqRe = new RegExp(`^TKT-${empNum}-${manilaDay}-(\\d+)$`, 'i');
      for (const row of existingIds) {
        const m = String(row.id || '').match(seqRe);
        if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
      }
      ticketId = `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
    }

    const { rows } = await query(
      `INSERT INTO tickets
         (id, trip_id, route_id, from_stop, to_stop, fare, base_fare, discount_applied, discount_type, baggage_fee, conductor_name, bus_id, print_count, print_log, issued_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::timestamptz[], COALESCE($15::timestamptz, NOW()))
       RETURNING id, trip_id, route_id, from_stop, to_stop, fare, base_fare, discount_applied,
                 discount_type, baggage_fee, print_count, print_log, issued_at, conductor_name, bus_id`,
      [
        ticketId,
        tripId,
        trip.route_id,
        from,
        to,
        round2(fare),
        round2(baseFare == null ? Number(fare) - savedBaggageFee : Number(baseFare)),
        applied,
        savedDiscountType,
        round2(savedBaggageFee),
        trip.conductor_name,
        trip.bus_id,
        savedPrintCount,
        savedPrintLog,
        savedIssuedAt,
      ],
    );

    res.status(201).json(mapTicket(rows[0]));
  }),
);

router.post(
  '/tickets/:id/print',
  asyncHandler(async (req, res) => {
    // Offline-aware sync: client sends the absolute count and the times it printed.
    const clientCount = req.body?.printCount;
    if (clientCount != null) {
      const count = Math.min(3, Math.max(0, Number(clientCount) || 0));
      const times = parseClientTimes(req.body?.printTimes).slice(0, 3);
      const { rows: synced } = await query(
        `UPDATE tickets
         SET print_count = LEAST(3, GREATEST(print_count, $2)),
             print_log = CASE
               WHEN cardinality($3::timestamptz[]) >= cardinality(print_log) THEN $3::timestamptz[]
               ELSE print_log
             END
         WHERE id = $1
         RETURNING id, trip_id, route_id, from_stop, to_stop, fare, base_fare, discount_applied,
                   discount_type, baggage_fee, print_count, print_log, issued_at, conductor_name, bus_id`,
        [req.params.id, count, times],
      );
      if (!synced[0]) return res.status(404).json({ error: 'Ticket not found' });
      return res.json(mapTicket(synced[0]));
    }

    const { rows } = await query(
      `UPDATE tickets
       SET print_count = print_count + 1,
           print_log = array_append(print_log, NOW())
       WHERE id = $1
         AND print_count < 3
       RETURNING id, trip_id, route_id, from_stop, to_stop, fare, base_fare, discount_applied,
                 discount_type, baggage_fee, print_count, print_log, issued_at, conductor_name, bus_id`,
      [req.params.id],
    );
    if (rows[0]) {
      return res.json(mapTicket(rows[0]));
    }

    const existing = await query(
      `SELECT id, print_count
       FROM tickets
       WHERE id = $1`,
      [req.params.id],
    );
    if (!existing.rows[0]) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    return res.status(409).json({
      error: 'Print limit reached',
      printCount: Number(existing.rows[0].print_count || 0),
    });
  }),
);

router.get(
  '/reports/summary',
  asyncHandler(async (req, res) => {
    const date =
      req.query.date ||
      new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
    const type = ['daily', 'trip', 'conductor'].includes(req.query.type)
      ? req.query.type
      : 'daily';

    const [ticketStats, tripCount] = await Promise.all([
      query(
        `SELECT
           COUNT(*)::int AS tickets_sold,
           COALESCE(SUM(fare), 0)::float AS gross_revenue
         FROM tickets
         WHERE (timezone('Asia/Manila', issued_at))::date = $1::date`,
        [date],
      ),
      query(
        `SELECT COUNT(*)::int AS trips
         FROM trips
         WHERE (timezone('Asia/Manila', started_at))::date = $1::date
           AND status IN ('Active', 'Ending', 'Ended')`,
        [date],
      ),
    ]);

    const baseStats = {
      todayTrips: tripCount.rows[0].trips,
      ticketsSold: ticketStats.rows[0].tickets_sold,
      totalRevenue: ticketStats.rows[0].gross_revenue,
    };

    if (type === 'trip') {
      const { rows } = await query(
        `
        SELECT t.id, r.name AS route_name, t.bus_id, b.plate AS bus_plate,
               t.conductor_name, t.status, t.started_at, t.ended_at,
               (SELECT COUNT(*)::int FROM tickets tk WHERE tk.trip_id = t.id) AS ticket_count,
               (SELECT COALESCE(SUM(fare), 0)::float FROM tickets tk WHERE tk.trip_id = t.id) AS earnings
        FROM trips t
        JOIN routes r ON r.id = t.route_id
        JOIN buses b ON b.id = t.bus_id
        WHERE (timezone('Asia/Manila', t.started_at))::date = $1::date
          AND t.status IN ('Active', 'Ending', 'Ended')
        ORDER BY t.started_at DESC
      `,
        [date],
      );

      return res.json({
        date,
        type,
        title: 'Per-Trip Performance',
        stats: baseStats,
        rows: rows.map((row) => ({
          tripId: row.id,
          route: row.route_name,
          bus: `${row.bus_id} · ${row.bus_plate}`,
          conductor: row.conductor_name,
          tickets: Number(row.ticket_count || 0),
          earnings: Number(row.earnings || 0),
          status: row.status,
        })),
      });
    }

    if (type === 'conductor') {
      const { rows } = await query(
        `
        SELECT
          COALESCE(t.conductor_name, 'Unknown') AS conductor,
          COALESCE(t.conductor_id, '—') AS conductor_id,
          COUNT(DISTINCT t.id)::int AS trips,
          COUNT(tk.id)::int AS tickets,
          COALESCE(SUM(tk.fare), 0)::float AS revenue
        FROM trips t
        LEFT JOIN tickets tk ON tk.trip_id = t.id
        WHERE (timezone('Asia/Manila', t.started_at))::date = $1::date
          AND t.status IN ('Active', 'Ending', 'Ended')
        GROUP BY t.conductor_id, t.conductor_name
        ORDER BY revenue DESC, conductor ASC
      `,
        [date],
      );

      return res.json({
        date,
        type,
        title: 'Conductor Collection Report',
        stats: {
          ...baseStats,
          conductors: rows.length,
        },
        rows: rows.map((row) => ({
          conductor: row.conductor,
          conductorId: row.conductor_id,
          trips: Number(row.trips || 0),
          tickets: Number(row.tickets || 0),
          revenue: Number(row.revenue || 0),
        })),
      });
    }

    const { rows: tickets } = await query(
      `SELECT id, trip_id, route_id, from_stop, to_stop, fare, base_fare, discount_applied,
              discount_type, baggage_fee, print_count, print_log, issued_at, conductor_name, bus_id
       FROM tickets
       WHERE (timezone('Asia/Manila', issued_at))::date = $1::date
       ORDER BY issued_at`,
      [date],
    );

    res.json({
      date,
      type: 'daily',
      title: 'Daily Earnings Summary',
      stats: baseStats,
      tickets: tickets.map(mapTicket),
      rows: tickets.map((row) => {
        const ticket = mapTicket(row);
        return {
          ticketId: ticket.id,
          segment: `${ticket.from} → ${ticket.to}`,
          fare: ticket.fare,
          discount: DISCOUNT_TYPES.has(ticket.discountType) ? ticket.discountType : '—',
          conductor: ticket.conductor,
          time: ticket.time,
        };
      }),
    });
  }),
);

router.get(
  '/issue-reports',
  asyncHandler(async (req, res) => {
    const date =
      req.query.date ||
      new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
    const { rows } = await query(
      `SELECT id, reporter_id, reporter_name, trip_id, trip_label, category, description, created_at
       FROM issue_reports
       WHERE (timezone('Asia/Manila', created_at))::date = $1::date
       ORDER BY created_at DESC
       LIMIT 100`,
      [date],
    );
    res.json(rows.map(mapIssueReport));
  }),
);

router.post(
  '/issue-reports',
  asyncHandler(async (req, res) => {
    const {
      reporterId,
      reporterName,
      tripId = null,
      tripLabel = '—',
      category,
      description,
    } = req.body ?? {};

    if (!reporterName?.trim() || !category?.trim() || !description?.trim()) {
      return res.status(400).json({ error: 'Reported by, category, and description are required' });
    }

    if (!reporterId) {
      return res.status(400).json({ error: 'reporterId is required' });
    }

    const { rows: conductorRows } = await query(
      `SELECT id FROM employees WHERE id = $1 AND status <> 'Deleted'`,
      [reporterId],
    );
    if (!conductorRows[0]) {
      return res.status(404).json({ error: 'Conductor not found' });
    }

    const { rows: next } = await query(`
      SELECT 'RPT-' || TO_CHAR(NOW(), 'YYMMDD') || '-' ||
             LPAD((COALESCE(MAX(SUBSTRING(id FROM 13)::int), 0) + 1)::text, 3, '0') AS id
      FROM issue_reports
      WHERE id ~ ('^RPT-' || TO_CHAR(NOW(), 'YYMMDD') || '-[0-9]+$')
    `);

    const id = next[0].id;
    const { rows } = await query(
      `INSERT INTO issue_reports
         (id, reporter_id, reporter_name, trip_id, trip_label, category, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, reporter_id, reporter_name, trip_id, trip_label, category, description, created_at`,
      [
        id,
        reporterId || null,
        reporterName.trim(),
        tripId || null,
        tripLabel?.trim() || '—',
        category.trim(),
        description.trim(),
      ],
    );

    res.status(201).json(mapIssueReport(rows[0]));
  }),
);

export default router;
