
const DAY = 86400000, OFFSET = 7200000;

export const sastDay = value =>
  Math.floor((value + OFFSET) / DAY) * DAY - OFFSET;

export function monthWindow(now) {
  const date = new Date(now + OFFSET);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();

  return {
    from: Date.UTC(year, month, 1) - OFFSET,
    to: Date.UTC(year, month + 1, 1) - OFFSET
  };
}

export function workdayCycle({
  sessions = [],
  shifts = [],
  now,
  from,
  to
}) {
  const worked = new Set();
  const scheduled = new Set();
  const end = Math.min(to, now);
  const today = sastDay(now);

  function visit(a, b, callback) {
    a = Math.max(from, a);
    b = Math.min(end, b);

    if (
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      b <= a
    ) return;

    for (let day = sastDay(a); day < b; day += DAY) {
      callback(day);
    }
  }

  for (const row of sessions) {
    const start = Date.parse(row.clocked_in_at);
    const stop = row.clocked_out_at
      ? Date.parse(row.clocked_out_at)
      : now;

    visit(start, stop, day => worked.add(day));
  }

  for (const row of shifts) {
    visit(
      Date.parse(row.starts_at),
      Date.parse(row.ends_at),
      day => {
        if (day < today) scheduled.add(day);
      }
    );
  }

  const notWorked =
    [...scheduled].filter(day => !worked.has(day)).length;

  return {
    worked: worked.size,
    notWorked,
    total: worked.size + notWorked
  };
}

// TD_REAL_ATTENDANCE_V5

export function dashboardWorkdayCycle({

  sessions = [],
  shifts = [],

  now,
  from,
  to,

  createdAt

}) {

  const joined = Date.parse(createdAt);

  if (!Number.isFinite(joined)) {
    throw new Error(
      "Employee start date unavailable."
    );
  }

  const first = Math.max(
    from,
    sastDay(joined)
  );

  const end = Math.min(to, now);

  const days = new Set();
  const worked = new Set();

  const intervals = sessions.map(row => [

    Date.parse(row.clocked_in_at),

    row.clocked_out_at
      ? Date.parse(row.clocked_out_at)
      : now

  ]).filter(([a,b]) =>

    Number.isFinite(a) &&
    Number.isFinite(b) &&
    b > a

  );

  function visit(a,b,callback) {

    a = Math.max(first,a);
    b = Math.min(end,b);

    if (!(b > a)) return;

    for (
      let day = sastDay(a);
      day < b;
      day += DAY
    ) {

      callback(day);

    }
  }

  // Count completed Monday-Friday working days.
  // Do not count future days or dates before joining.

  for (
    let day = first;
    day + DAY <= end;
    day += DAY
  ) {

    const weekday =
      new Date(day + OFFSET).getUTCDay();

    if (weekday >= 1 && weekday <= 5) {
      days.add(day);
    }

  }

  // Use actual attendance sessions.
  // Multiple sessions on one day count only once.

  for (const [a,b] of intervals) {

    visit(a,b,day => {

      worked.add(day);
      days.add(day);

    });

  }

  const shiftStats = {

    assigned: 0,

    attended: 0,

    missed: 0,

    upcoming: 0,

    inProgress: 0

  };

  for (const row of shifts) {

    const a = Date.parse(row.starts_at);
    const b = Date.parse(row.ends_at);

    if (!(b > a) || a >= to || b <= first) {
      continue;
    }

    shiftStats.assigned++;

    // Never count an upcoming shift as missed.

    if (a >= now) {

      shiftStats.upcoming++;

      continue;
    }

    if (b > now) {

      shiftStats.inProgress++;

    } else {

      // Require actual time overlap between a recorded
      // attendance session and the assigned shift.

      const overlap = intervals.some(([x,y]) =>

        Math.max(x,a,first) <
        Math.min(y,b,to,now)

      );

      if (overlap) {

        shiftStats.attended++;

      } else {

        shiftStats.missed++;

      }

    }

    // Include scheduled weekend days.
    // Exclude incomplete days unless a shift has ended.

    visit(a,b,day => {

      if (day + DAY <= end || b <= now) {

        days.add(day);

      }

    });

  }

  return {

    worked: worked.size,

    notWorked: days.size - worked.size,

    total: days.size,

    shiftStats

  };

}

