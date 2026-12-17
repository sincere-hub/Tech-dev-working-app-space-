
import { useEffect, useId, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { monthWindow, dashboardWorkdayCycle } from "../lib/workdayCycle.js";
import "./dashboard-work-cycle.css";
import './attendance-cycle-clean.css';

export default function DashboardWorkCycle({
  employeeId,
  refreshKey,
  compact = false
}) {
  const [snapshot, setSnapshot] = useState(null);

        /* TD_HISTORICAL_ATTENDANCE_V1 */

        const [selection,setSelection] = useState(null);

        const localDate = new Date(
            Date.now()+7200000
        );

        const currentYear = localDate.getUTCFullYear();

        const currentMonth = localDate.getUTCMonth();

        const mode = selection?.mode || "month";

        const year = selection?.year ?? currentYear;

        const monthIndex = Math.min(

            selection?.month ?? currentMonth,

            year===currentYear ? currentMonth : 11

        );

        const periodKey = mode+":"+year+":"+
            (mode==="month" ? monthIndex : "all");

        const monthNames = [

            "January","February","March",
            "April","May","June",
            "July","August","September",
            "October","November","December"

        ];

        function getWindow(y,m) {

            return monthWindow(
                Date.UTC(y,m,15)
            );

        }
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  useEffect(() => {
    if (!employeeId) return;

        setError("");

    let alive = true;
    let running = false;
    let controller;
    let timer;

    async function refresh() {
      if (document.hidden || running) return;

      running = true;
      controller = new AbortController();
      const request = controller;
      const timeout = setTimeout(() => request.abort(), 15000);

      try {
        const {
          data: auth,
          error: authError
        } = await supabase.auth.getSession();

        if (authError) throw authError;

        if (auth.session?.user.id !== employeeId) {
          throw new Error(
            "Reopen the dashboard after signing in."
          );
        }

        

        /* TD_CUTOFF_STATUS_SOURCE_V1 */

        const {
            data:attendance,
            error:attendanceError
        }=await supabase

            .rpc("td_attendance_status")

            .abortSignal(request.signal);

        if(attendanceError)throw attendanceError;

        if(attendance?.employee_id!==employeeId){

            throw Error("Attendance account verification failed.");

        }

        const now=Date.parse(attendance.server_now);

        if(!Number.isFinite(now)){

            throw Error("Server attendance time unavailable.");

        }

        const cutoffAt=attendance.cutoff_at;
    
        const {from,to} = mode==="year"

            ? {
                from:getWindow(year,0).from,
                to:getWindow(year+1,0).from
              }

            : getWindow(year,monthIndex);

        async function read(table, columns, apply) {
          const all = [];

          for (
            let offset = 0;
            offset <= 10000;
            offset += 500
          ) {
            const { data, error: problem } = await apply(
              supabase
                .from(table)
                .select(columns)
                .eq("employee_id", employeeId)
            )
              .order("id")
              .range(offset, offset + 499)
              .abortSignal(request.signal);

            if (problem) throw problem;

            if (
              !Array.isArray(data) ||
              data.some(row => row.employee_id !== employeeId)
            ) {
              throw new Error(
                "Attendance records could not be verified."
              );
            }

            if (all.length + data.length > 10000) {
              throw new Error(
                "Too many attendance records for the selected period."
              );
            }

            all.push(...data);

            if (data.length < 500) return all;
          }

          throw new Error(
            "Attendance records could not be loaded completely."
          );
        }

        const start = new Date(from).toISOString();
        const end =
          new Date(Math.min(to, now)).toISOString();

        const { data: profile, error: profileError } =
          await supabase
            .from("employees")
            .select("created_at,role")
            .eq("id", employeeId)
            .single()
            .abortSignal(request.signal);

        if (profileError) throw profileError;

        if (!profile?.created_at) {
          throw new Error(
            "Employee start date unavailable."
          );
        }

        /* TD_COMPANY_CALENDAR_V1 */

        const firstDate = new Date(from + 7200000)
            .toISOString().slice(0, 10);

        const lastDate = new Date(to + 7200000 - 1)
            .toISOString().slice(0, 10);

        async function readCompanyDays() {

            const rows = [];

            for (let offset = 0; offset < 10000; offset += 500) {

                const { data, error } = await supabase
                    .from("company_days_off")
                    .select("id,start_date,end_date,reason")
                    .gte("end_date", firstDate)
                    .order("start_date")
                    .order("id")
                    .range(offset, offset + 499)
                    .abortSignal(request.signal);

                if (error) throw error;

                rows.push(...data);

                if (data.length < 500) return rows;
            }

            throw new Error(
                "Company calendar could not load completely."
            );
        }

        const [sessions, shifts, leaves, companyDays] =
            await Promise.all([

            

          read(
            "time_entries",
            "id,employee_id,clocked_in_at,clocked_out_at",
            q => q
              .lt("clocked_in_at", end)
              .or(
                "clocked_out_at.is.null,clocked_out_at.gt." +
                start
              )
          ),
          read(
            "shifts",
            "id,employee_id,starts_at,ends_at",
            q => q
              .lt("starts_at", new Date(to).toISOString())
              .gt("ends_at", start)
          ),

          read(
              "leave_requests",
              "id,employee_id,start_date,end_date,status",
              q => q
                  .eq("status", "approved")
                  .lte("start_date", lastDate)
                  .gte("end_date", firstDate)
          ),

          readCompanyDays()
        ]);

        if (alive && !request.signal.aborted) {
          const monthly = mode==="year"

            ? monthNames.map((name,index)=>{

                const range = getWindow(year,index);

                if (
                    range.from > now
                ) {

                    return null;

                }

                return {

                    name,
                    index,

                    ...dashboardWorkdayCycle({ cutoffAt,

                        createdAt:profile.created_at,

                        sessions,
                        shifts,
                        now,

                        ...range

                    })

                };

            }).filter(Boolean)

            : [];

          setSnapshot({

            periodKey,

            createdAt:profile.created_at,

            monthly,
            employeeId,
            now,
            role: profile.role,
            companyDays,
            ...dashboardWorkdayCycle({ cutoffAt,
              createdAt: profile.created_at,
              sessions,
              shifts,
              leaves,
              companyDays,
              now,
              from,
              to
            })
          });
          setError("");
        }
      } catch (failure) {
        request.abort();

        if (alive) {
          setError(
            failure?.message ||
            "Attendance analytics could not refresh."
          );
        }
      } finally {
        clearTimeout(timeout);
        running = false;

        if (alive) {
          timer = setTimeout(refresh, 60000);
        }
      }
    }

    const wake = () => {
      clearTimeout(timer);
      refresh();
    };

    refresh();

    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);

    return () => {
      alive = false;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [employeeId, refreshKey, retry, periodKey]);

    

        const data =

            snapshot?.employeeId === employeeId &&
            snapshot?.periodKey === periodKey

            ? snapshot

            : null;

        const firstYear =

            snapshot?.employeeId === employeeId &&
            snapshot?.createdAt

            ? new Date(
                Date.parse(snapshot.createdAt)+7200000
              ).getUTCFullYear()

            : currentYear;

        const availableYears = Array.from({

            length:Math.max(
                1,currentYear-firstYear+1
            )

        },(_,index)=>currentYear-index);

    
  
  

  

  

        const month = mode==="year"

            ? String(year)

            : monthNames[monthIndex]+" "+year;

        const heading = mode==="year"

            ? "Annual workday coverage"

            : "Monthly workday coverage";

        const controls = (

            <div className="td-history-controls">

                <label>

                    <span>Period</span>

                    <select

                        value={mode}

                        onChange={event=>setSelection({

                            mode:event.target.value,

                            year,
                            month:monthIndex

                        })}

                    >

                        <option value="month">
                            Monthly
                        </option>

                        <option value="year">
                            Yearly
                        </option>

                    </select>

                </label>

                <label>

                    <span>Year</span>

                    <select

                        value={year}

                        onChange={event=>{

                            const nextYear =
                                Number(event.target.value);

                            setSelection({

                                mode,

                                year:nextYear,

                                month:Math.min(

                                    monthIndex,

                                    nextYear===currentYear
                                        ?currentMonth
                                        :11

                                )

                            });

                        }}

                    >

                        {availableYears.map(value=>(

                            <option key={value} value={value}>

                                {value}

                            </option>

                        ))}

                    </select>

                </label>

                {mode==="month"&&(

                    <label>

                        <span>Month</span>

                        <select

                            value={monthIndex}

                            onChange={event=>setSelection({

                                mode,

                                year,

                                month:Number(event.target.value)

                            })}

                        >

                            {monthNames.map((name,index)=>(

                                <option

                                    key={name}

                                    value={index}

                                    disabled={
                                        year===currentYear &&
                                        index>currentMonth
                                    }

                                >

                                    {name}

                                </option>

                            ))}

                        </select>

                    </label>

                )}

                <button

                    type="button"

                    className="td-history-current"

                    onClick={()=>setSelection(null)}

                >

                    Current month

                </button>

            </div>

        );

        const breakdown = mode==="year" &&

            data?.monthly?.length>0 && (

            <section

                className="td-history-breakdown"

                aria-label="Monthly attendance breakdown"

            >

                <h3>Monthly breakdown</h3>

                <p>Select a month to view its attendance cycle.</p>

                <div className="td-history-months">

                    {data.monthly.map(item=>{

                        const percentage = item.total>0

                            ?item.worked/item.total*100

                            :0;

                        return (

                            <button

                                type="button"

                                key={item.index}

                                className="td-history-month"

                                onClick={()=>setSelection({

                                    mode:"month",

                                    year,

                                    month:item.index

                                })}

                            >

                                <strong>{item.name}</strong>

                                <div

                                    className="td-history-track"

                                    aria-hidden="true"

                                    data-empty={!item.total}

                                >

                                    <i style={{

                                        width:percentage+"%"

                                    }}/>

                                </div>

                                <div className="td-history-values">

                                    <span>

                                        {item.worked} worked

                                    </span>

                                    <span>

                                        {item.notWorked} not worked

                                    </span>

                                </div>

                            </button>

                        );

                    })}

                </div>

            </section>

        );
    



  if (compact) {

    const worked = data?.total > 0
      ? data.worked / data.total * 100
      : 0;

    return (

      <section
        className="td-mobile-attendance"
        aria-labelledby={id+"-compact"}
        aria-busy={!data&&!error}
      >

        <header className="td-phone-cycle-title">
    <h2 id={id+"-compact"}>
      Attendance analytics · {heading}
    </h2>

    <details className="td-phone-period">
      <summary>
        {month} · {mode==="year"?"Yearly":"Monthly"}
      </summary>
      {controls}
    </details>
  </header>

        <div className="td-mobile-attendance-main">

          <div className="td-mobile-ring">
<CycleRing data={data} id={id+"-mobile"} />

            <strong
              aria-label={
                data?.total>0
                  ?Math.round(worked)+" percent of counted days worked"
                  :"No counted percentage"
              }
            >

              {data
            ? data.total > 0
                ? Math.round(worked)+"%"
                : "0"
            : "—"}
        </strong>

          </div>

          <div className="td-mobile-attendance-copy">
    {data ? [
      ["worked", data.worked, "days worked"],
      ["missed", data.notWorked, "days not worked"],
      ["leave", data.leave, "leave days"],
      ["shifts", data.shiftStats?.assigned ?? "—", "assigned shifts"]
    ].map(([key,value,label])=>(
      <p key={key} data-kind={key}>
        <strong>{value}</strong> {label}
      </p>
    )) : (
      <p role="status">
        {error ? "Attendance unavailable" : "Loading attendance…"}
      </p>
    )}
  </div>

        </div>

        {error&&(

          <p
            className="td-mobile-attendance-error"
            role="status"
          >

            {data?"Showing last successful update. ":""}

            {error}{" "}

            <button
              type="button"
              onClick={()=>setRetry(value=>value+1)}
            >
              Retry
            </button>

          </p>

        )}

        

      {breakdown}

        {data?.pending>0&&(

            <div className="td-attendance-pending">

                <span/>

                <strong>Today's attendance is pending.</strong>

                <small>

                    The day will count as not worked
                    if no clock-in is recorded before
                    the final cutoff.

                </small>

            </div>

        )}

        {data?.shiftStats && (
    <details className="td-phone-shift-details">
      <summary>Shift attendance details</summary>
      <ShiftCycleSummary data={data}/>
    </details>
  )}

        {data && (
            <p className="td-cycle-holiday-count">
                {data.excludedDays} public/company days off excluded
            </p>
        )}

        {["admin","manager"].includes(data?.role) && (

            <CompanyDaysOff
                rows={data.companyDays}
                onChanged={() => setRetry(v => v + 1)}
            />

        )}

      

    <details className="td-mobile-attendance-help td-attendance-guide">

      <summary>How attendance is calculated</summary>

      <dl className="td-attendance-guide-list">

        <div>
          <dt>Reporting period</dt>
          <dd>
            Attendance is calculated for the selected month
            or year. Future dates, weekends and applicable
            South African public holidays are excluded from
            standard workday totals.
          </dd>
        </div>

        <div>
          <dt>Days worked</dt>
          <dd>
            A workday with recorded attendance is counted once,
            regardless of the number of clock-in sessions.
          </dd>
        </div>

        <div>
          <dt>Days not worked</dt>
          <dd>
            Eligible workdays without recorded attendance.
            This classification does not automatically
            indicate an unauthorised absence.
          </dd>
        </div>

        <div>
          <dt>Pending attendance</dt>
          <dd>
            Where no attendance has been recorded today,
            the day's status remains pending until the
            applicable attendance cutoff.
          </dd>
        </div>

        <div>
          <dt>Assigned shifts</dt>
          <dd>
            Attendance for assigned weekend and public
            holiday shifts is reported separately.
          </dd>
        </div>

        <div>
          <dt>Historical records</dt>
          <dd>
            Historical reporting periods may include dates
            before an employee's registration.
          </dd>
        </div>

      </dl>

    </details>

  

    

      </section>

    );

  }

  return (

    <section
      className="td-work-cycle td-cycle-visible td-cycle-clean"
      aria-labelledby={id + "-heading"}
      aria-busy={!data && !error}
    >
      <header>
        <div>
          <p className="td-cycle-eyebrow">ATTENDANCE ANALYTICS</p>
          <h2 id={id + "-heading"}>{heading}</h2>
        </div>
        <span>{month}</span>

      </header>

      {controls}

      {error && (
        <p role="status">
          {data ? "Showing the last successful update. " : ""}
          {error}{" "}
          <button type="button" onClick={() => setRetry(value => value + 1)}>
            Retry
          </button>
        </p>
      )}

      {!data && (
        <p role="status">
          {error
            ? "Analytics unavailable. Retry to load your day counts."
            : "Loading attendance analytics…"}
        </p>
      )}

      
<div className="td-attendance-chart">
  <div className="td-attendance-wheel">
    <CycleRing data={data} id={id+"-desktop"} />

    
        <div className="td-attendance-center">

            {data ? (

                data.total > 0 ? (

                    <>
                        <p>
                            <i/>
                            <span><strong>{data.worked}</strong> days worked</span>
                        </p>

                        <p className="td-attendance-unworked">
                            <i/>
                            <span><strong>{data.notWorked}</strong> days not worked</span>
                        </p>

                        <p className="td-attendance-leave">
                            <i/>
                            <span><strong>{data.leave}</strong> days on leave</span>
                        </p>
                    </>

                ) : (

                    <div className="td-cycle-zero">
                        <strong>0</strong>
                        <span>Days counted</span>
                        <small>Awaiting attendance</small>
                    </div>

                )

            ) : (

                <p>{error ? "Unavailable" : "Loading…"}</p>

            )}

        </div>
      </div>
    </div>

      


      {breakdown}

        {data?.pending>0&&(

            <div className="td-attendance-pending">

                <span/>

                <strong>Today's attendance is pending.</strong>

                <small>

                    The day will count as not worked
                    if no clock-in is recorded before
                    the final cutoff.

                </small>

            </div>

        )}

        <ShiftCycleSummary data={data}/>

        {data && (
            <p className="td-cycle-holiday-count">
                {data.excludedDays} public/company days off excluded
            </p>
        )}

        {["admin","manager"].includes(data?.role) && (

            <CompanyDaysOff
                rows={data.companyDays}
                onChanged={() => setRetry(v => v + 1)}
            />

        )}

      

    <details className="td-attendance-help td-attendance-guide">

      <summary>How attendance is calculated</summary>

      <dl className="td-attendance-guide-list">

        <div>
          <dt>Reporting period</dt>
          <dd>
            Attendance is calculated for the selected month
            or year. Future dates, weekends and applicable
            South African public holidays are excluded from
            standard workday totals.
          </dd>
        </div>

        <div>
          <dt>Days worked</dt>
          <dd>
            A workday with recorded attendance is counted once,
            regardless of the number of clock-in sessions.
          </dd>
        </div>

        <div>
          <dt>Days not worked</dt>
          <dd>
            Eligible workdays without recorded attendance.
            This classification does not automatically
            indicate an unauthorised absence.
          </dd>
        </div>

        <div>
          <dt>Pending attendance</dt>
          <dd>
            Where no attendance has been recorded today,
            the day's status remains pending until the
            applicable attendance cutoff.
          </dd>
        </div>

        <div>
          <dt>Assigned shifts</dt>
          <dd>
            Attendance for assigned weekend and public
            holiday shifts is reported separately.
          </dd>
        </div>

        <div>
          <dt>Historical records</dt>
          <dd>
            Historical reporting periods may include dates
            before an employee's registration.
          </dd>
        </div>

      </dl>

    </details>

  

    
    </section>
  );
}


// TD_ATTENDANCE_CLEAN_V1


function ShiftCycleSummary({data}) {

  const stats = data?.shiftStats;

  if (!stats) return null;

  const completed =
    stats.attended + stats.missed;

  const rate = completed > 0

    ? Math.round(
        stats.attended / completed * 100
      )

    : null;

  return (

    <section
      className="td-real-shift-summary"
      aria-label="Assigned shift attendance"
    >

      <header>

        <strong>Assigned shifts</strong>

        <span>
          {rate===null
            ?"No completed shifts"
            :rate+"% attended"}
        </span>

      </header>

      <div className="td-real-shift-grid">

        {[
          ["Assigned",stats.assigned],
          ["Attended",stats.attended],
          ["No clock-in",stats.missed],
         ["Excused",stats.excused],
          ["Upcoming",stats.upcoming],
          ["In progress",stats.inProgress]

        ].map(([label,value])=>(

          <div key={label}>

            <strong>{value}</strong>

            <small>{label}</small>

          </div>

        ))}

      </div>

    </section>

  );

}



function CycleRing({data, id}) {

    const total = data?.total || 0;

    const segments = [
        { key: "work", value: data?.worked || 0 },
        { key: "absent", value: data?.notWorked || 0 },
        { key: "leave", value: data?.leave || 0 }
    ];

    let offset = 0;

    return (

        <svg
            className="td-attendance-ring-svg"
            viewBox="0 0 320 320"
            role="img"
            aria-label={
                total
                    ? data.worked+" worked, "+
                      data.notWorked+" not worked, "+
                      data.leave+" approved leave"
                    : "No counted attendance days"
            }
        >

            <defs>

                <linearGradient id={id+"-work"}>
                    <stop offset="0" stopColor="#082d78"/>
                    <stop offset=".55" stopColor="#1675cb"/>
                    <stop offset="1" stopColor="#36d9ec"/>
                </linearGradient>

                <linearGradient id={id+"-absent"}>
                    <stop offset="0" stopColor="#a52542"/>
                    <stop offset="1" stopColor="#ff657a"/>
                </linearGradient>

                <linearGradient id={id+"-leave"}>
                    <stop offset="0" stopColor="#626b77"/>
                    <stop offset="1" stopColor="#b7c0cb"/>
                </linearGradient>

                <linearGradient id={id+"-neutral"}>
                    <stop offset="0" stopColor="#8798ad"/>
                    <stop offset="1" stopColor="#dfe5ed"/>
                </linearGradient>

            </defs>

            <circle
                cx="160"
                cy="160"
                r="128"
                fill="none"
                stroke={"url(#"+id+"-neutral)"}
                strokeWidth="36"
            />

            {total > 0 && (

                <g transform="rotate(-90 160 160)">

                    {segments.map(segment => {

                        const fraction =
                            segment.value / total;

                        const start = offset;

                        offset += fraction;

                        if (!fraction) return null;

                        return (

                            <circle
                                key={segment.key}
                                cx="160"
                                cy="160"
                                r="128"
                                pathLength="1"
                                fill="none"
                                stroke={"url(#"+id+"-"+segment.key+")"}
                                strokeWidth="36"
                                strokeDasharray={
                                    fraction+" "+(1-fraction)
                                }
                                strokeDashoffset={-start}
                            />

                        );
                    })}

                </g>

            )}

        </svg>

    );
}


function CompanyDaysOff({rows = [], onChanged}) {

    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");

    async function save(event) {

        event.preventDefault();

        if (busy) return;

        const form = event.currentTarget;
        const values = new FormData(form);

        const payload = {
            start_date: values.get("start_date"),
            end_date: values.get("end_date"),
            reason: String(values.get("reason") || "").trim()
        };

        if (
            !payload.reason ||
            payload.end_date < payload.start_date
        ) {

            setMessage("Enter a valid date range and reason.");
            return;
        }

        setBusy(true);
        setMessage("");

        try {

            const { error } = await supabase
                .from("company_days_off")
                .insert(payload);

            if (error) throw error;

            form.reset();

            setMessage("Company day off declared.");

            onChanged();

        } catch (error) {

            setMessage(error.message);

        } finally {

            setBusy(false);
        }
    }

    async function remove(id) {

        if (busy) return;

        if (!window.confirm(
            "Remove this company day off? Attendance counts may change."
        )) return;

        setBusy(true);

        try {

            const { error } = await supabase
                .from("company_days_off")
                .delete()
                .eq("id", id)
                .select("id")
                .single();

            if (error) throw error;

            setMessage("Company day off removed.");

            onChanged();

        } catch (error) {

            setMessage(error.message);

        } finally {

            setBusy(false);
        }
    }

    return (

        <details className="td-company-calendar">

            <summary>Manage company days off</summary>

            <p>
                Declared dates are excluded from all employee
                attendance cycles unless actual work is recorded.
            </p>

            <form onSubmit={save}>

                <label>
                    Start date
                    <input
                        name="start_date"
                        type="date"
                        required
                    />
                </label>

                <label>
                    End date
                    <input
                        name="end_date"
                        type="date"
                        required
                    />
                </label>

                <label>
                    Reason
                    <input
                        name="reason"
                        maxLength="200"
                        placeholder="Company holiday or day off"
                        required
                    />
                </label>

                <button disabled={busy} type="submit">
                    {busy ? "Processing…" : "Declare day off"}
                </button>

            </form>

            {message && (
                <p role="status">{message}</p>
            )}

            <div className="td-company-calendar-records">

                {rows.map(row => (

                    <article key={row.id}>

                        <strong>{row.reason}</strong>

                        <small>
                            {row.start_date} — {row.end_date}
                        </small>

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => remove(row.id)}
                        >
                            Remove
                        </button>

                    </article>

                ))}

            </div>

        </details>
    );
}

