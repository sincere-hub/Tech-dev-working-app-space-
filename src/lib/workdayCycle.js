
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
    leaves=[],
    companyDays=[],
    now,
    from,
    to,
    createdAt,
    cutoffAt=null
}) {
    const joined=Date.parse(createdAt);

    if (
        ![joined,now,from,to].every(Number.isFinite) ||
        to<=from
    ) {
        throw new Error("Employee attendance dates unavailable.");
    }

    const out={
        worked:0,
        notWorked:0,
        leave:0,
        pending:0,
        total:0,
        shiftStats:{
            assigned:0,
            attended:0,
            missed:0,
            excused:0,
            upcoming:0,
            inProgress:0
        }
    };

    if(joined>now || joined>=to) return out;

    const today=sastDay(now);
    const joinedDay=sastDay(joined);
    const first=Math.max(sastDay(from),joinedDay);

    const approved=leaves.filter(
        row=>row.status==="approved"
    );

    function covers(rows,day){
        const key=localDateKey(day);

        return rows.some(row=>
            row.start_date &&
            row.end_date &&
            row.start_date<=key &&
            key<=row.end_date
        );
    }

    const workedDays=new Set();
    const intervals=[];

    for(const row of sessions){

        const a=Date.parse(row.clocked_in_at);

        const b=row.clocked_out_at
            ? Date.parse(row.clocked_out_at)
            : Math.min(now,sastDay(a)+DAY);

        if(
            !Number.isFinite(a) ||
            !Number.isFinite(b) ||
            a<joined ||
            a>now ||
            b<a
        ) continue;

        if(a>=from && a<to){
            workedDays.add(sastDay(a));
        }

        if(b>a){
            intervals.push([a,Math.min(b,now)]);
        }
    }

    const cutoff=Date.parse(cutoffAt);

    const deadline=
        Number.isFinite(cutoff) &&
        cutoff>=today &&
        cutoff<=today+DAY
            ? cutoff
            : today+DAY;

    for(
        let day=first;
        day<to && day<=today;
        day+=DAY
    ){

        const date=new Date(day+OFFSET);
        const weekday=date.getUTCDay();

        // Exclude weekends and days off.

        if(
            weekday===0 ||
            weekday===6 ||
            publicHolidays(
                date.getUTCFullYear()
            ).has(localDateKey(day)) ||
            covers(companyDays,day)
        ) continue;

        if(workedDays.has(day)){

            out.worked++;

        }else if(covers(approved,day)){

            out.leave++;

        }else if(day===today && now<deadline){

            out.pending++;

        }else if(day!==joinedDay){

            // Never penalise a newly registered
            // employee for their registration day.

            out.notWorked++;
        }
    }

    out.total=
        out.worked+
        out.notWorked+
        out.leave;

    // Calculate assigned shifts separately.

    const stats=out.shiftStats;

    for(const row of shifts){

        const a=Date.parse(row.starts_at);
        const b=Date.parse(row.ends_at);

        const start=Math.max(a,from,joined);
        const end=Math.min(b,to);

        if(
            !Number.isFinite(a) ||
            !Number.isFinite(b) ||
            b<=a ||
            end<=start
        ) continue;

        stats.assigned++;

        if(a>=now){

            stats.upcoming++;

        }else if(b>now){

            stats.inProgress++;

        }else if(
            intervals.some(([x,y])=>
                Math.max(x,start)<Math.min(y,end)
            )
        ){

            stats.attended++;

        }else{

            let excused=true;

            for(
                let day=sastDay(start);
                day<end;
                day+=DAY
            ){

                if(
                    !covers(approved,day) &&
                    !covers(companyDays,day)
                ){
                    excused=false;
                    break;
                }
            }

            if(excused) stats.excused++;
            else stats.missed++;
        }
    }

    return out;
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
