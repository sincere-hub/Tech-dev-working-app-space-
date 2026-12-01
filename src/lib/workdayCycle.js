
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



/* TD_HOLIDAY_CYCLE_V1 */

const holidayCache = new Map();

function localDateKey(day) {
    return new Date(day + OFFSET)
        .toISOString().slice(0, 10);
}

function publicHolidays(year) {

    if (holidayCache.has(year)) {
        return holidayCache.get(year);
    }

    const holidays = new Set();

    function add(time) {

        holidays.add(
            new Date(time).toISOString().slice(0, 10)
        );

        // Sunday public holidays are observed on Monday.

        if (new Date(time).getUTCDay() === 0) {

            holidays.add(
                new Date(time + DAY)
                    .toISOString().slice(0, 10)
            );
        }
    }

    const fixed = [
        [1, 1],
        [3, 21],
        [4, 27],
        [5, 1],
        [6, 16],
        [8, 9],
        [9, 24],
        [12, 16],
        [12, 25],
        [12, 26]
    ];

    for (const [month, day] of fixed) {
        add(Date.UTC(year, month - 1, day));
    }

    // Calculate Easter Sunday.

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
    const m = Math.floor((a + 11 * h + 22 * l) / 451);

    const month = Math.floor(
        (h + l - 7 * m + 114) / 31
    );

    const date =
        (h + l - 7 * m + 114) % 31 + 1;

    const easter = Date.UTC(year, month - 1, date);

    add(easter - 2 * DAY); // Good Friday
    add(easter + DAY);     // Family Day

    // Additional government-declared holidays.

    if (year === 2026) {
        holidays.add("2026-11-04");
    }

    holidayCache.set(year, holidays);

    return holidays;
}



// TD_CALENDAR_ATTENDANCE_V8

export function dashboardWorkdayCycle({

    sessions=[],
    shifts=[],
    now,
    from,
    to,
    createdAt,
 cutoffAt=null
}) {

    const days = new Set();
    const worked = new Set();

    const end = Math.min(now,to);
    const today = sastDay(now);

    const holidays = new Map();

    function isHoliday(day) {

        const year =
            new Date(day+OFFSET).getUTCFullYear();

        if (!holidays.has(year)) {

            const dates = new Set();

            function add(timestamp) {

                dates.add(timestamp);

                // Sunday holidays are observed on Monday.

                if (
                    new Date(timestamp).getUTCDay()===0
                ) {
                    dates.add(timestamp+DAY);
                }
            }

            const fixed = [

                [1,1],
                [3,21],
                [4,27],
                [5,1],
                [6,16],
                [8,9],
                [9,24],
                [12,16],
                [12,25],
                [12,26]

            ];

            for (const [month,date] of fixed) {

                add(Date.UTC(year,month-1,date));

            }

            // Calculate Easter Sunday.

            const a=year%19;
            const b=Math.floor(year/100);
            const c=year%100;
            const d=Math.floor(b/4);
            const e=b%4;
            const f=Math.floor((b+8)/25);
            const g=Math.floor((b-f+1)/3);

            const h=(19*a+b-d-g+15)%30;

            const i=Math.floor(c/4);
            const k=c%4;

            const l=(32+2*e+2*i-h-k)%7;

            const m=Math.floor(
                (a+11*h+22*l)/451
            );

            const month=Math.floor(
                (h+l-7*m+114)/31
            );

            const date=(h+l-7*m+114)%31+1;

            const easter=Date.UTC(
                year,month-1,date
            );

            add(easter-2*DAY);
            add(easter+DAY);

            // Extraordinary election holiday.

            if (year===2026) {

                add(Date.UTC(2026,10,4));

            }

            holidays.set(year,dates);
        }

        return holidays.get(year).has(
            day+OFFSET
        );
    }

    // Count the entire selected calendar period.
    // Include today, but never future dates.

    for (
        let day=sastDay(from);
        day<=today && day<to;
        day+=DAY
    ) {

        const weekday =
            new Date(day+OFFSET).getUTCDay();

        if (
            weekday>=1 &&
            weekday<=5 &&
            !isHoliday(day)
        ) {

            days.add(day);

        }
    }

    // Count unique dates with genuine clock-ins.
    // An old unclosed session must not automatically
    // mark subsequent days as worked.

    for (const row of sessions) {

        const start = Date.parse(
            row.clocked_in_at
        );

        if (
            !Number.isFinite(start) ||
            start>now ||
            start<from ||
            start>=to
        ) continue;

        if (row.clocked_out_at) {

            const stop = Date.parse(
                row.clocked_out_at
            );

            if (
                !Number.isFinite(stop) ||
                stop<start
            ) continue;
        }

        const day = sastDay(start);

        if (days.has(day)) {

            worked.add(day);

        }
    }

    // Preserve separate assigned shift analytics.

    const intervals = sessions.map(row=>[

        Date.parse(row.clocked_in_at),

        row.clocked_out_at
            ?Date.parse(row.clocked_out_at)
            :now

    ]).filter(([a,b])=>

        Number.isFinite(a) &&
        Number.isFinite(b) &&
        b>a

    );

    const joined = Date.parse(createdAt);

    const shiftFirst = Number.isFinite(joined)

        ?Math.max(from,sastDay(joined))
        :from;

    const shiftStats = {

        assigned:0,
        attended:0,
        missed:0,
        upcoming:0,
        inProgress:0

    };

    for (const row of shifts) {

        const a=Date.parse(row.starts_at);
        const b=Date.parse(row.ends_at);

        if (
            !(b>a) ||
            a>=to ||
            b<=shiftFirst
        ) continue;

        shiftStats.assigned++;

        if (a>=now) {

            shiftStats.upcoming++;

        } else if (b>now) {

            shiftStats.inProgress++;

        } else {

            const overlap=intervals.some(([x,y])=>

                Math.max(x,a,shiftFirst) <
                Math.min(y,b,to,now)

            );

            if (overlap) {

                shiftStats.attended++;

            } else {

                shiftStats.missed++;

            }
        }
    }

    

        /* TD_CUTOFF_ANALYTICS_V1 */

        const deadline=cutoffAt

            ?Date.parse(cutoffAt)

            :today+DAY;

        const pending=Boolean(

            days.has(today) &&

            !worked.has(today) &&

            now<deadline

        )?1:0;

        if(pending){

            days.delete(today);

        }

        return {

            pending,

        

        worked:worked.size,

        notWorked:days.size-worked.size,

        total:days.size,

        shiftStats

    };
}





// TD_CURRENT_WORKDAY_V6

// Gregorian Easter Sunday calculation.

function easterSunday(year) {

    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);

    const h = (19*a + b - d - g + 15) % 30;

    const i = Math.floor(c / 4);
    const k = c % 4;

    const l = (32 + 2*e + 2*i - h - k) % 7;

    const m = Math.floor((a + 11*h + 22*l) / 451);

    const month = Math.floor(
        (h + l - 7*m + 114) / 31
    );

    const date =
        (h + l - 7*m + 114) % 31 + 1;

    return Date.UTC(year,month-1,date);
}

function isSouthAfricanHoliday(day) {

    const date = new Date(day + OFFSET);
    const year = date.getUTCFullYear();

    const holidays = new Set();

    function add(timestamp) {

        holidays.add(timestamp);

        // A Sunday public holiday is observed on Monday.

        if (new Date(timestamp).getUTCDay() === 0) {
            holidays.add(timestamp + DAY);
        }
    }

    const fixed = [

        [1,1],   // New Year's Day
        [3,21],  // Human Rights Day
        [4,27],  // Freedom Day
        [5,1],   // Workers' Day
        [6,16],  // Youth Day
        [8,9],   // National Women's Day
        [9,24],  // Heritage Day
        [12,16], // Day of Reconciliation
        [12,25], // Christmas Day
        [12,26]  // Day of Goodwill

    ];

    for (const [month,date] of fixed) {
        add(Date.UTC(year,month-1,date));
    }

    const easter = easterSunday(year);

    add(easter - 2*DAY); // Good Friday
    add(easter + DAY);   // Family Day

    // Extraordinary declared public holidays.

    if (year === 2026) {
        add(Date.UTC(2026,10,4));
    }

    return holidays.has(day + OFFSET);
}
