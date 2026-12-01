
const DAY = 86400000;
const HOUR = 3600000;
const OFFSET = 7200000;
const stamp = value => Date.parse(value);

export function mergeRanges(ranges) {
  const sorted = ranges
    .filter(([a,b]) =>
      Number.isFinite(a) && Number.isFinite(b) && b > a
    )
    .sort((a,b) => a[0] - b[0]);

  const result = [];
  for (const [a,b] of sorted) {
    const last = result.at(-1);
    if (last && a <= last[1]) {
      last[1] = Math.max(last[1], b);
    } else {
      result.push([a,b]);
    }
  }
  return result;
}

export function subtractRanges(base, covered) {
  const output = [];
  const cuts = mergeRanges(covered);

  for (const [a,b] of mergeRanges(base)) {
    let cursor = a;
    for (const [x,y] of cuts) {
      if (y <= cursor) continue;
      if (x >= b) break;
      if (x > cursor) output.push([cursor, Math.min(x,b)]);
      cursor = Math.max(cursor,y);
      if (cursor >= b) break;
    }
    if (cursor < b) output.push([cursor,b]);
  }
  return output;
}

const dayStart = t =>
  Math.floor((t + OFFSET) / DAY) * DAY - OFFSET;

const clip = (ranges,a,b) =>
  mergeRanges(
    ranges.map(([x,y]) => [Math.max(a,x), Math.min(b,y)])
  );

function measure(ranges) {
  const sums = [0];
  for (const [a,b] of ranges) {
    sums.push(sums.at(-1) + b - a);
  }

  return time => {
    let lo = 0;
    let hi = ranges.length;

    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ranges[mid][0] < time) lo = mid + 1;
      else hi = mid;
    }

    if (!lo) return 0;
    const i = lo - 1;

    return (
      sums[i] +
      Math.max(0, Math.min(time,ranges[i][1]) - ranges[i][0])
    ) / HOUR;
  };
}


/* TD_PUBLIC_HOLIDAYS_V1 */

const holidayCache = new Map();

// Government-declared additional public holidays.
// Add future special declarations here.

const specialHolidays = {
    "2026-11-04": "Local Government Elections"
};

function tdPublicHolidays(year) {

    if (holidayCache.has(year)) {
        return holidayCache.get(year);
    }

    const holidays = new Map();

    function add(time, name, observed = true) {

        const key = new Date(time)
            .toISOString().slice(0, 10);

        holidays.set(key, name);

        // South African Sunday substitution rule.

        if (
            observed &&
            new Date(time).getUTCDay() === 0
        ) {
            const monday = new Date(time + DAY)
                .toISOString().slice(0, 10);

            holidays.set(
                monday,
                name + " (observed)"
            );
        }
    }

    const fixed = [
        [1, 1, "New Year's Day"],
        [3, 21, "Human Rights Day"],
        [4, 27, "Freedom Day"],
        [5, 1, "Workers' Day"],
        [6, 16, "Youth Day"],
        [8, 9, "National Women's Day"],
        [9, 24, "Heritage Day"],
        [12, 16, "Day of Reconciliation"],
        [12, 25, "Christmas Day"],
        [12, 26, "Day of Goodwill"]
    ];

    for (const [month, day, name] of fixed) {
        add(Date.UTC(year, month - 1, day), name);
    }

    // Gregorian Easter calculation.

    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;

    const m = Math.floor(
        (a + 11 * h + 22 * l) / 451
    );

    const month = Math.floor(
        (h + l - 7 * m + 114) / 31
    );

    const day =
        (h + l - 7 * m + 114) % 31 + 1;

    const easter = Date.UTC(
        year, month - 1, day
    );

    add(easter - 2 * DAY, "Good Friday");
    add(easter + DAY, "Family Day");

    for (const [date, name] of
        Object.entries(specialHolidays)) {

        if (date.startsWith(String(year) + "-")) {
            holidays.set(date, name);
        }
    }

    holidayCache.set(year, holidays);

    return holidays;
}

function tdHolidayForDay(day) {

    const local = new Date(day + OFFSET);
    const key = local.toISOString().slice(0, 10);

    return tdPublicHolidays(
        local.getUTCFullYear()
    ).get(key) || "";
}

export function availabilitySeries({
    sessions = [],
    shifts = [],
    leaves = [],
    from,
    to,
    now,
    live = false
}) {

    const end = Math.min(to, now);

    const blue = [];
    const red = [];
    const grey = [];

    const outs = [];
    const unavailableNodes = [];
    const leaveNodes = [];
    const dailyStatus = [];

    const worked = mergeRanges(
        sessions.map(s => [
            stamp(s.clocked_in_at),
            s.clocked_out_at
                ? stamp(s.clocked_out_at)
                : end
        ])
    );

    
    /* TD_WEEKDAY_ABSENCE_V3 */

    const publishedShifts = mergeRanges(
        shifts.map(s => [
            stamp(s.starts_at),
            stamp(s.ends_at)
        ])
    );

    const expectedShifts = [...publishedShifts];

    // Default working hours in South African time.
    const WORK_START = 8;
    const WORK_END = 16;

    for (
        let day = dayStart(from);
        day < to;
        day += DAY
    ) {

        const weekday = new Date(
            day + OFFSET
        ).getUTCDay();

        const holiday = tdHolidayForDay(day);

        const workingDay =
            weekday >= 1 &&
            weekday <= 5 &&
            !holiday;

        const hasPublishedShift =
            publishedShifts.some(([start, end]) =>
                start < day + DAY && end > day
            );

        // Published shifts take priority.
        if (hasPublishedShift) continue;

        // Automatically expect work Monday to Friday.
        if (workingDay) {

            expectedShifts.push([
                day + WORK_START * HOUR,
                day + WORK_END * HOUR
            ]);
        }
    }

    const scheduled = mergeRanges(expectedShifts);


    const leave = mergeRanges(
        leaves
            .filter(l => l.status === "approved")
            .map(l => [
                stamp(l.start_date + "T00:00:00+02:00"),
                stamp(l.end_date + "T00:00:00+02:00") + DAY
            ])
    );

    function drawSeries(target, ranges, a, b) {

        if (!ranges.length) return;

        const hours = measure(ranges);
        const times = new Set([a, b]);

        for (const [start, end] of ranges) {
            times.add(start);
            times.add(end);
        }

        [...times]
            .sort((x, y) => x - y)
            .forEach((time, index) => {

                target.push({
                    time,
                    hours: hours(time),
                    newDay: index === 0
                });
            });
    }

    for (
        let day = dayStart(from);
        day < to;
        day += DAY
    ) {

        const a = Math.max(day, from);
        const plannedEnd = Math.min(day + DAY, to);
        const b = Math.max(a, Math.min(plannedEnd, end));

        const planned = clip(scheduled, a, plannedEnd);

        const w = clip(worked, a, b);
        const s = clip(scheduled, a, b);

        // Approved leave during scheduled working hours.
        const approved = mergeRanges(
            s.flatMap(([start, finish]) =>
                clip(leave, start, finish)
            )
        );

        // GREY: approved leave, excluding actual worked hours.
        const l = subtractRanges(approved, w);

        // RED: missed scheduled time, excluding approved leave.
        const missing = subtractRanges(
            s,
            mergeRanges([...w, ...approved])
        );

        const blueHours = measure(w);
        const redHours = measure(missing);
        const greyHours = measure(l);

        // Actual work outside expected working hours.
        // Includes recorded extended sessions, weekend
        // work and work performed on public holidays.

        const additionalWork = subtractRanges(w, s);

        const additionalHours =
            measure(additionalWork)(b);

        const holidayName = tdHolidayForDay(day);

        // All calendar days remain in the monthly breakdown.
        dailyStatus.push({
            date: new Date(day + OFFSET)
                .toISOString().slice(0, 10),

            plannedHours: measure(planned)(plannedEnd),
            scheduledHours: measure(s)(b),
            workedHours: blueHours(b),

            additionalHours,

            publicHoliday: Boolean(holidayName),
            holidayName,
            unavailableHours: redHours(b),
            missedHours: redHours(b),
            leaveHours: greyHours(b)
        });

        if (b <= a) continue;

        drawSeries(blue, w, a, b);
        drawSeries(red, missing, a, b);
        drawSeries(grey, l, a, b);

        // Cyan nodes: actual employee clock-outs.

        for (const row of sessions) {

            const time = stamp(row.clocked_out_at);

            if (
                Number.isFinite(time) &&
                time > a &&
                time <= b
            ) {
                outs.push({
                    time,
                    hours: blueHours(time),
                    id: row.id,
                    auto: row.auto_clocked_out === true
                });
            }
        }

        // Black nodes: missed working hours.

        for (const [start, finish] of missing) {

            unavailableNodes.push({
                time: finish,
                hours: redHours(finish),
                leave: false,
                missed: true
            });
        }

        // Grey nodes: approved leave.

        for (const [start, finish] of l) {

            leaveNodes.push({
                time: finish,
                hours: greyHours(finish)
            });
        }
    }

    const last = blue.at(-1);

    const livePoint =
        live &&
        sessions.some(s =>
            !s.clocked_out_at &&
            stamp(s.clocked_in_at) <= end
        ) &&
        last?.time === end
            ? last
            : null;

    return {
        blue,
        red,
        grey,
        outs,
        unavailableNodes,
        leaveNodes,
        livePoint,
        dailyStatus
    };
}
