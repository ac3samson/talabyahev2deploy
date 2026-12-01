BEGIN;

-- Clear operational history
DELETE FROM tickets;
DELETE FROM issue_reports;
DELETE FROM daily_remittances;
DELETE FROM trips;

-- Hard-delete non-retained buses
DELETE FROM buses WHERE id <> 'BUS-101';
UPDATE buses
SET route_id = NULL,
    status = 'Available'
WHERE id = 'BUS-101';

-- Hard-delete non-retained routes and their fare rows
DELETE FROM discounted_fares WHERE route_id <> 'R1';
DELETE FROM fares WHERE route_id <> 'R1';
DELETE FROM routes WHERE id <> 'R1';

UPDATE routes
SET name = 'Cubao - Sta. Cruz',
    code = 'R1',
    status = 'Active'
WHERE id = 'R1';

-- Upsert retained employees, then hard-delete everyone else
INSERT INTO employees (id, name, role, assigned_route, status, password, last_seen_at)
VALUES
  ('EMP-001', 'Juan Dela Cruz', 'Conductor', '-', 'Inactive', 'conductor14', NULL),
  ('EMP-002', 'Maria Santos', 'Conductor', '-', 'Inactive', 'conductor14', NULL),
  ('INS-001', 'Pedro Reyes', 'Inspector', '-', 'Inactive', 'inspector14', NULL),
  ('CSH-001', 'Ana Lopez', 'Cashier', '-', 'Inactive', 'cashier14', NULL)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    role = EXCLUDED.role,
    assigned_route = EXCLUDED.assigned_route,
    status = 'Inactive',
    password = EXCLUDED.password,
    last_seen_at = NULL;

DELETE FROM employees
WHERE id NOT IN ('EMP-001', 'EMP-002', 'INS-001', 'CSH-001');

COMMIT;

-- Verification
SELECT id, name, role, status FROM employees ORDER BY id;
SELECT id, name, code, status, jsonb_array_length(stops) AS stops, distance_km FROM routes ORDER BY id;
SELECT id, plate, route_id, status FROM buses ORDER BY id;
SELECT
  (SELECT COUNT(*) FROM fares WHERE deleted_at IS NULL) AS active_fares,
  (SELECT COUNT(*) FROM discounted_fares WHERE deleted_at IS NULL) AS active_discounted,
  (SELECT COUNT(*) FROM trips) AS trips,
  (SELECT COUNT(*) FROM tickets) AS tickets,
  (SELECT COUNT(*) FROM daily_remittances) AS remittances,
  (SELECT COUNT(*) FROM issue_reports) AS reports;
