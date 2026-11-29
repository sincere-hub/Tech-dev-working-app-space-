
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
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  useEffect(() => {
    if (!employeeId) return;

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

        const now = Date.now();
        const { from, to } = monthWindow(now);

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
                "Too many attendance records for this month."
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
            .select("created_at")
            .eq("id", employeeId)
            .single()
            .abortSignal(request.signal);

        if (profileError) throw profileError;

        if (!profile?.created_at) {
          throw new Error(
            "Employee start date unavailable."
          );
        }

        const [sessions, shifts] = await Promise.all([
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
          )
        ]);

        if (alive && !request.signal.aborted) {
          setSnapshot({
            employeeId,
            now,
            ...dashboardWorkdayCycle({
              createdAt: profile.created_at,
              sessions,
              shifts,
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
  }, [employeeId, refreshKey, retry]);

    const data = snapshot?.employeeId === employeeId ? snapshot : null;
  
  

  

  const month = new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg",
    month: "long",
    year: "numeric"
  }).format(data?.now || Date.now());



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

        <div className="td-mobile-attendance-main">

          <div className="td-mobile-ring">

            <svg
              viewBox="0 0 100 100"
              aria-hidden="true"
            >

              <circle
                cx="50"
                cy="50"
                r="40"
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="8"
              />

              {data?.total>0&&(

                <g transform="rotate(-90 50 50)">

                  {data.worked>0&&(

                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      pathLength="100"
                      fill="none"
                      stroke="#24558a"
                      strokeWidth="8"
                      strokeDasharray={worked+" 100"}
                    />

                  )}

                  {data.notWorked>0&&(

                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      pathLength="100"
                      fill="none"
                      stroke="#d55069"
                      strokeWidth="8"
                      strokeDasharray={(100-worked)+" 100"}
                      strokeDashoffset={-worked}
                    />

                  )}

                </g>

              )}

            </svg>

            <strong
              aria-label={
                data?.total>0
                  ?Math.round(worked)+" percent of counted days worked"
                  :"No counted percentage"
              }
            >

              {data?.total>0
                ?Math.round(worked)+"%"
                :"—"}

            </strong>

          </div>

          <div className="td-mobile-attendance-copy">

            <h2 id={id+"-compact"}>
              Monthly workday coverage
            </h2>

            {data?(

              <>

                <p><i/>{data.worked} days worked</p>

                <p><i/>{data.notWorked} days without recorded work</p>

              </>

            ):(

              <p role="status">
                {error
                  ?"Attendance unavailable"
                  :"Loading attendance…"}
              </p>

            )}

            <small>{month}</small>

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

        

      <ShiftCycleSummary data={data}/>

      <details className="td-mobile-attendance-help">

        <summary>How days are counted</summary>

        <p>

          Workday coverage counts completed weekdays
          since account creation, together with assigned
          weekend workdays and recorded attendance days.

          Days without recorded work are not necessarily
          unauthorised absences. Leave and unscheduled
          weekdays may be included.

          Shift attendance is measured separately using
          actual recorded clock-in sessions overlapping
          published shifts.

          Future shifts are not counted as missed.

        </p>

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
          <h2 id={id + "-heading"}>Monthly workday coverage</h2>
        </div>
        <span>{month}</span>
      </header>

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
    <svg
      className="td-attendance-ring-svg"
      width="320"
      height="320"
      viewBox="0 0 320 320"
      role="img"
      aria-label={
        data
          ? month+": "+data.worked+" days worked; "+
            data.notWorked+" scheduled days without recorded work"
          : "Attendance cycle awaiting data"
      }
    >
      <defs>
        <linearGradient
          id={id+"-clean-work"}
          x1="0" y1="0" x2="1" y2="1"
        >
          <stop offset="0" stopColor="#082d78"/>
          <stop offset=".5" stopColor="#0841b4"/>
          <stop offset="1" stopColor="#36d9ec"/>
        </linearGradient>
        <linearGradient
          id={id+"-clean-unworked"}
          x1="0" y1="0" x2="1" y2="1"
        >
          <stop offset="0" stopColor="#b63555"/>
          <stop offset=".55" stopColor="#e76076"/>
          <stop offset="1" stopColor="#ff9a7a"/>
        </linearGradient>
      </defs>

      <circle
        cx="160" cy="160" r="128"
        fill="none"
        stroke="#dfe3ea"
        strokeWidth="36"
      />

      {data?.total>0&&(
        <g transform="rotate(-90 160 160)">
          {data.worked>0&&(
            <circle
              cx="160" cy="160" r="128"
              pathLength="1"
              fill="none"
              stroke={"url(#"+id+"-clean-work)"}
              strokeWidth="36"
              strokeLinecap="butt"
              strokeDasharray={(data.worked/data.total)+" 1"}
            />
          )}

          {data.notWorked>0&&(
            <circle
              cx="160" cy="160" r="128"
              pathLength="1"
              fill="none"
              stroke={"url(#"+id+"-clean-unworked)"}
              strokeWidth="36"
              strokeLinecap="butt"
              strokeDasharray={(data.notWorked/data.total)+" 1"}
              strokeDashoffset={-data.worked/data.total}
            />
          )}
        </g>
      )}
    </svg>

    <div className="td-attendance-center" aria-hidden="true">
      {data?(
        data.total>0?(
          <>
            <p>
              <i/>
              <span>
                <strong>
                  {data.worked} {data.worked===1?"day":"days"}
                </strong>{" "}worked
              </span>
            </p>

            <p className="td-attendance-unworked">
              <i/>
              <span>
                <strong>
                  {data.notWorked} {data.notWorked===1?"day":"days"}
                </strong>{" "}without recorded work
              </span>
            </p>
          </>
        ):(
          <p>No counted days yet this month</p>
        )
      ):(
        <p>{error?"Attendance unavailable":"Loading attendance…"}</p>
      )}
    </div>
  </div>
</div>

      


      <ShiftCycleSummary data={data}/>

      <details className="td-attendance-help">

        <summary>How days are counted</summary>

        <p>

          Workday coverage counts completed weekdays
          since account creation, together with assigned
          weekend workdays and recorded attendance days.

          Days without recorded work are not necessarily
          unauthorised absences. Leave and unscheduled
          weekdays may be included.

          Shift attendance is measured separately using
          actual recorded clock-in sessions overlapping
          published shifts.

          Future shifts are not counted as missed.

        </p>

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

