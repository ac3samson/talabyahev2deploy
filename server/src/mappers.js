export function mapEmployee(row) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    route: row.assigned_route,
    status: row.status,
  };
}

export function mapRoute(row) {
  const stops = row.stops || [];
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    stops,
    distanceKm: Number(row.distance_km),
    status: row.status,
    fareSettings: row.fare_settings
      ? {
          firstKm: Number(row.fare_settings.first_km),
          firstFare: Number(row.fare_settings.first_fare),
          succeedingPerKm: Number(row.fare_settings.succeeding_per_km),
        }
      : row.first_km != null
        ? {
            firstKm: Number(row.first_km),
            firstFare: Number(row.first_fare),
            succeedingPerKm: Number(row.succeeding_per_km),
          }
        : null,
  };
}

export function mapFare(row) {
  return {
    id: row.id,
    routeId: row.route_id,
    from: row.from_stop,
    to: row.to_stop,
    fare: Number(row.fare),
    isManual: Boolean(row.is_manual),
  };
}

export function mapDiscountedFare(row) {
  return {
    id: row.id,
    routeId: row.route_id,
    discountType: row.discount_type,
    from: row.from_stop,
    to: row.to_stop,
    fare: Number(row.fare),
  };
}

export function mapBus(row) {
  return {
    id: row.id,
    plate: row.plate,
    routeId: row.route_id,
    capacity: row.capacity,
    status: row.status,
  };
}

export function mapTicket(row) {
  return {
    id: row.id,
    tripId: row.trip_id,
    routeId: row.route_id,
    from: row.from_stop,
    to: row.to_stop,
    fare: Number(row.fare),
    baseFare: row.base_fare == null ? null : Number(row.base_fare),
    discountApplied: Boolean(row.discount_applied),
    discountType: row.discount_type || null,
    baggageFee: Number(row.baggage_fee || 0),
    printCount: Number(row.print_count || 0),
    printTimes: (row.print_log || []).map((d) => new Date(d).toISOString()),
    time: new Date(row.issued_at).toLocaleTimeString('en-PH', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Manila',
    }),
    issuedAt: row.issued_at,
    conductor: row.conductor_name,
    busId: row.bus_id,
  };
}

export function mapTrip(row) {
  return {
    id: row.id,
    routeId: row.route_id,
    routeName: row.route_name,
    busId: row.bus_id,
    busPlate: row.bus_plate,
    conductorId: row.conductor_id,
    conductorName: row.conductor_name,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    ticketCount: Number(row.ticket_count || 0),
    earnings: Number(row.earnings || 0),
    stops: row.stops || [],
  };
}

export function mapIssueReport(row) {
  return {
    id: row.id,
    reportedBy: row.reporter_name,
    reporterId: row.reporter_id,
    tripFrom: row.trip_label || '—',
    tripId: row.trip_id,
    category: row.category,
    description: row.description,
    createdAt: row.created_at,
    time: new Date(row.created_at).toLocaleString('en-PH', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Manila',
    }),
  };
}
