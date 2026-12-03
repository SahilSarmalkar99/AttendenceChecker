
import { Router } from 'express';
import { z } from 'zod';

import { getDB, nowISO, id } from '../config/db.js';
import {
  distanceMeters,
  localParts,
  minutesBetween,
} from '../utils/attendance.js';

const r = Router();
const db = () => getDB();

const eventShape = (x) =>
  x
    ? {
        ...x,
        serverTimestamp: x.server_timestamp,
        accuracyMeters: x.accuracy_meters,
        verificationStatus: x.verification_status,
        latitude: x.latitude,
        longitude: x.longitude,
      }
    : null;

async function punch(req, res, type) {
  // Validate incoming GPS data
  const schema = z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracyMeters: z.number().positive().max(10000),
    deviceLabel: z.string().max(120).optional(),
    idempotencyKey: z.string().min(12).max(120),
  });

  const b = schema.parse(req.body);
  const d = db();

  // Prevent duplicate requests
  const dup = (
    await d.execute({
      sql: 'SELECT * FROM attendance_events WHERE idempotency_key = ?',
      args: [b.idempotencyKey],
    })
  ).rows[0];

  if (dup) {
    return res.json({
      message: 'Request already processed',
      event: eventShape(dup),
    });
  }

  // Get employee and assigned office/shift information
  const u = (
    await d.execute({
      sql: `
        SELECT
          u.*,
          o.latitude AS office_lat,
          o.longitude AS office_lon,
          o.radius_meters,
          o.accuracy_limit_meters,
          o.timezone AS office_timezone,
          o.status AS office_status,
          s.start_time,
          s.end_time,
          s.grace_period_minutes,
          s.break_minutes,
          s.half_day_minutes,
          s.overtime_after_minutes
        FROM users u
        LEFT JOIN offices o ON o.id = u.office_location_id
        LEFT JOIN shifts s ON s.id = u.shift_id
        WHERE u.id = ?
      `,
      args: [req.user.id],
    })
  ).rows[0];

  if (!u?.office_location_id || u.office_status !== 'ACTIVE') {
    return res.status(400).json({
      message: 'No active office location is assigned. Contact HR.',
    });
  }

  // Validate office coordinates
  const officeLat = Number(u.office_lat);
  const officeLon = Number(u.office_lon);

  if (
    u.office_lat == null ||
    u.office_lon == null ||
    !Number.isFinite(officeLat) ||
    !Number.isFinite(officeLon) ||
    officeLat < -90 ||
    officeLat > 90 ||
    officeLon < -180 ||
    officeLon > 180
  ) {
    return res.status(400).json({
      message:
        'Office GPS coordinates are missing or invalid. Please contact HR.',
    });
  }

  // Validate configured limits
  const accuracyLimit = Number(u.accuracy_limit_meters ?? 100);
  const radiusLimit = Number(u.radius_meters ?? 100);

  if (
    !Number.isFinite(accuracyLimit) ||
    accuracyLimit <= 0 ||
    !Number.isFinite(radiusLimit) ||
    radiusLimit <= 0
  ) {
    return res.status(400).json({
      message: 'Office GPS verification settings are invalid.',
    });
  }

  // Calculate location distance
  const now = new Date();
  const timestamp = now.toISOString();

  const distance = distanceMeters(
    b.latitude,
    b.longitude,
    officeLat,
    officeLon
  );

  if (!Number.isFinite(distance)) {
    return res.status(400).json({
      message: 'Unable to calculate your distance from the office.',
    });
  }

  // GPS verification
  const reasons = [];

  if (b.accuracyMeters > accuracyLimit) {
    reasons.push(
      `GPS accuracy is ${Math.round(b.accuracyMeters)}m; allowed limit is ${accuracyLimit}m`
    );
  }

  if (distance > radiusLimit) {
    reasons.push(
      `You are approximately ${Math.round(distance)}m from the office; allowed radius is ${radiusLimit}m`
    );
  }

  // Get local working date
  const p = localParts(
    now,
    u.office_timezone || 'Asia/Kolkata'
  );

  const workDate = `${p.year}-${p.month}-${p.day}`;

  // Find existing attendance
  let attendance;

  if (type === 'PUNCH_OUT') {
    attendance = (
      await d.execute({
        sql: `
          SELECT *
          FROM attendance
          WHERE employee_id = ?
            AND punch_in_event_id IS NOT NULL
            AND punch_out_event_id IS NULL
          ORDER BY created_at DESC
          LIMIT 1
        `,
        args: [u.id],
      })
    ).rows[0];
  } else {
    attendance = (
      await d.execute({
        sql: `
          SELECT *
          FROM attendance
          WHERE employee_id = ?
            AND work_date = ?
        `,
        args: [u.id, workDate],
      })
    ).rows[0];
  }

  // Prevent multiple open attendance sessions
  if (type === 'PUNCH_IN') {
    const openSession = (
      await d.execute({
        sql: `
          SELECT id
          FROM attendance
          WHERE employee_id = ?
            AND punch_in_event_id IS NOT NULL
            AND punch_out_event_id IS NULL
        `,
        args: [u.id],
      })
    ).rows;

    if (openSession.length) {
      return res.status(409).json({
        message: 'You already have an open attendance session.',
      });
    }
  }

  if (type === 'PUNCH_OUT' && !attendance) {
    return res.status(409).json({
      message: 'There is no open attendance session to punch out.',
    });
  }

  // Create attendance event
  const eventId = id();
  const attendanceId = attendance?.id || id();

  const eventType = reasons.length
    ? 'REJECTED_ATTEMPT'
    : type;

  await d.execute({
    sql: `
      INSERT INTO attendance_events (
        id,
        employee_id,
        attendance_id,
        event_type,
        server_timestamp,
        latitude,
        longitude,
        accuracy_meters,
        distance_from_office_meters,
        verification_status,
        verification_reasons,
        device_label,
        ip_metadata,
        idempotency_key,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      eventId,
      u.id,
      reasons.length ? null : attendanceId,
      eventType,
      timestamp,
      b.latitude,
      b.longitude,
      b.accuracyMeters,
      Math.round(distance),
      reasons.length ? 'REJECTED' : 'VERIFIED',
      JSON.stringify(reasons),
      b.deviceLabel || '',
      req.ip,
      b.idempotencyKey,
      timestamp,
    ],
  });

  // Return detailed GPS verification failure
  if (reasons.length) {
    return res.status(422).json({
      message: reasons.join('. '),
      reasons,
      locationDetails: {
        latitude: b.latitude,
        longitude: b.longitude,
        accuracyMeters: Math.round(b.accuracyMeters),
        officeLatitude: officeLat,
        officeLongitude: officeLon,
        distanceFromOfficeMeters: Math.round(distance),
        accuracyLimitMeters: accuracyLimit,
        geofenceRadiusMeters: radiusLimit,
      },
    });
  }

  // PUNCH IN
  if (type === 'PUNCH_IN') {
    if (!attendance) {
      await d.execute({
        sql: `
          INSERT INTO attendance (
            id,
            employee_id,
            work_date,
            shift_id,
            office_location_id,
            status,
            created_at,
            updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `,
        args: [
          attendanceId,
          u.id,
          workDate,
          u.shift_id,
          u.office_location_id,
          'WORKING',
          timestamp,
          timestamp,
        ],
      });
    }

    // Calculate late arrival
    const late = u.start_time
      ? Math.max(
          0,
          Number(p.hour) * 60 +
            Number(p.minute) -
            (
              Number(u.start_time.slice(0, 2)) * 60 +
              Number(u.start_time.slice(3, 5))
            ) -
            Number(u.grace_period_minutes || 0)
        )
      : 0;

    await d.execute({
      sql: `
        UPDATE attendance
        SET
          punch_in_event_id = ?,
          late_minutes = ?,
          status = ?,
          updated_at = ?
        WHERE id = ?
      `,
      args: [
        eventId,
        late,
        late ? 'LATE' : 'WORKING',
        timestamp,
        attendanceId,
      ],
    });
  }

  // PUNCH OUT
  else {
    const inEvent = (
      await d.execute({
        sql: `
          SELECT server_timestamp
          FROM attendance_events
          WHERE id = ?
        `,
        args: [attendance.punch_in_event_id],
      })
    ).rows[0];

    if (!inEvent) {
      return res.status(400).json({
        message: 'Original punch-in event could not be found.',
      });
    }

    const gross = Math.max(
      0,
      minutesBetween(
        new Date(inEvent.server_timestamp),
        now
      )
    );

    const breaks = Number(u.break_minutes || 0);
    const net = Math.max(0, gross - breaks);

    const status =
      net < Number(u.half_day_minutes || 240)
        ? 'HALF_DAY'
        : attendance.late_minutes
          ? 'LATE'
          : 'PRESENT';

    const overtime = Math.max(
      0,
      net - Number(u.overtime_after_minutes || 480)
    );

    await d.execute({
      sql: `
        UPDATE attendance
        SET
          punch_out_event_id = ?,
          gross_minutes = ?,
          break_minutes = ?,
          net_working_minutes = ?,
          overtime_minutes = ?,
          status = ?,
          updated_at = ?
        WHERE id = ?
      `,
      args: [
        eventId,
        gross,
        breaks,
        net,
        overtime,
        status,
        timestamp,
        attendanceId,
      ],
    });
  }

  // Fetch final records
  const event = (
    await d.execute({
      sql: 'SELECT * FROM attendance_events WHERE id = ?',
      args: [eventId],
    })
  ).rows[0];

  const a = (
    await d.execute({
      sql: 'SELECT * FROM attendance WHERE id = ?',
      args: [attendanceId],
    })
  ).rows[0];

  return res.status(201).json({
    message:
      type === 'PUNCH_IN'
        ? 'Punch-in recorded'
        : 'Punch-out recorded',
    event: eventShape(event),
    attendance: a,
  });
}

// Punch-in route
r.post('/punch-in', (req, res) => {
  punch(req, res, 'PUNCH_IN').catch((error) => {
    console.error('Punch-in error:', error);

    res.status(400).json({
      message: error.message || 'Punch-in failed.',
    });
  });
});

// Punch-out route
r.post('/punch-out', (req, res) => {
  punch(req, res, 'PUNCH_OUT').catch((error) => {
    console.error('Punch-out error:', error);

    res.status(400).json({
      message: error.message || 'Punch-out failed.',
    });
  });
});

// Employee attendance history
r.get('/me', async (req, res) => {
  try {
    const rows = (
      await db().execute({
        sql: `
          SELECT *
          FROM attendance
          WHERE employee_id = ?
          ORDER BY work_date DESC
          LIMIT 180
        `,
        args: [req.user.id],
      })
    ).rows;

    const records = [];

    for (const a of rows) {
      const i = a.punch_in_event_id
        ? (
            await db().execute({
              sql: 'SELECT * FROM attendance_events WHERE id = ?',
              args: [a.punch_in_event_id],
            })
          ).rows[0]
        : null;

      const o = a.punch_out_event_id
        ? (
            await db().execute({
              sql: 'SELECT * FROM attendance_events WHERE id = ?',
              args: [a.punch_out_event_id],
            })
          ).rows[0]
        : null;

      records.push({
        ...a,
        _id: a.id,
        workDate: a.work_date,
        punchInEventId: eventShape(i),
        punchOutEventId: eventShape(o),
        netWorkingMinutes: a.net_working_minutes,
      });
    }

    return res.json({ records });
  } catch (error) {
    console.error('Attendance history error:', error);

    return res.status(500).json({
      message: 'Unable to load attendance history.',
    });
  }
});

// Employee attendance dashboard
r.get('/dashboard', async (req, res) => {
  try {
    const p = localParts(
      new Date(),
      process.env.APP_TIMEZONE || 'Asia/Kolkata'
    );

    const date = `${p.year}-${p.month}-${p.day}`;
    const d = db();

    const row = (
      await d.execute({
        sql: `
          SELECT *
          FROM attendance
          WHERE employee_id = ?
            AND work_date = ?
        `,
        args: [req.user.id, date],
      })
    ).rows[0];

    let today = row
      ? {
          ...row,
          _id: row.id,
          punchInEventId: null,
          punchOutEventId: null,
          netWorkingMinutes: row.net_working_minutes,
          status: row.status,
        }
      : null;

    if (row?.punch_in_event_id) {
      today.punchInEventId = eventShape(
        (
          await d.execute({
            sql: 'SELECT * FROM attendance_events WHERE id = ?',
            args: [row.punch_in_event_id],
          })
        ).rows[0]
      );
    }

    if (row?.punch_out_event_id) {
      today.punchOutEventId = eventShape(
        (
          await d.execute({
            sql: 'SELECT * FROM attendance_events WHERE id = ?',
            args: [row.punch_out_event_id],
          })
        ).rows[0]
      );
    }

    const month = (
      await d.execute({
        sql: `
          SELECT *
          FROM attendance
          WHERE employee_id = ?
            AND work_date LIKE ?
        `,
        args: [req.user.id, `${p.year}-${p.month}%`],
      })
    ).rows;

    return res.json({
      today,
      summary: {
        present: month.filter((x) =>
          ['PRESENT', 'LATE', 'HALF_DAY'].includes(x.status)
        ).length,
        late: month.filter((x) => x.late_minutes > 0).length,
        workingMinutes: month.reduce(
          (sum, x) => sum + (x.net_working_minutes || 0),
          0
        ),
        incomplete: month.filter(
          (x) => x.status === 'INCOMPLETE'
        ).length,
      },
    });
  } catch (error) {
    console.error('Attendance dashboard error:', error);

    return res.status(500).json({
      message: 'Unable to load attendance dashboard.',
    });
  }
});

// Submit attendance correction request
r.post('/correction-requests', async (req, res) => {
  try {
    const b = z
      .object({
        attendanceId: z.string().optional(),
        requestedChange: z.string().min(3).max(500),
        reason: z.string().min(10).max(1000),
      })
      .parse(req.body);

    const timestamp = nowISO();
    const requestId = id();

    await db().execute({
      sql: `
        INSERT INTO correction_requests (
          id,
          employee_id,
          attendance_id,
          requested_change,
          reason,
          status,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        requestId,
        req.user.id,
        b.attendanceId || null,
        b.requestedChange,
        b.reason,
        'PENDING',
        timestamp,
        timestamp,
      ],
    });

    return res.status(201).json({
      request: {
        _id: requestId,
        ...b,
        status: 'PENDING',
      },
    });
  } catch (error) {
    console.error('Correction request error:', error);

    return res.status(400).json({
      message: error.message || 'Unable to submit correction request.',
    });
  }
});

// Get employee correction requests
r.get('/correction-requests', async (req, res) => {
  try {
    const rows = (
      await db().execute({
        sql: `
          SELECT *
          FROM correction_requests
          WHERE employee_id = ?
          ORDER BY created_at DESC
        `,
        args: [req.user.id],
      })
    ).rows;

    return res.json({
      requests: rows.map((x) => ({
        ...x,
        _id: x.id,
        requestedChange: x.requested_change,
      })),
    });
  } catch (error) {
    console.error('Get correction requests error:', error);

    return res.status(500).json({
      message: 'Unable to load correction requests.',
    });
  }
});

export default r;
