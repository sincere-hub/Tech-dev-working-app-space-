import BuildToolbox from "./BuildToolbox.jsx";
import { useEffect, useState } from "react";
import {
            ArrowUpRight, GitBranch, RefreshCw, Wrench,
            Search, CheckCircle2, XCircle,
            Timer, Boxes, Activity
        } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import "./build-systems.css";

const labels = {
  success: "Passed",
  failure: "Failed",
  in_progress: "Running",
  queued: "Queued",
  cancelled: "Cancelled",
  skipped: "Skipped",
  timed_out: "Timed out",
  waiting: "Waiting",
};

const active = new Set(["queued", "in_progress", "waiting", "requested", "pending"]);
const failed = new Set([
            "failure", "timed_out", "startup_failure"
        ]);
const dateFormat = new Intl.DateTimeFormat("en-ZA", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Johannesburg",
});

const label = status => labels[status] || String(status || "unknown").replaceAll("_", " ");

function duration(seconds) {
  if (seconds == null) return null;
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

function time(value) {
  return value && Number.isFinite(Date.parse(value))
    ? dateFormat.format(new Date(value))
    : null;
}

function BuildJob({ job }) {
  const when = job.startedAt || job.createdAt;
  const formattedTime = time(when);
  const jobDuration = duration(job.seconds);

  return (
    <li className="td-build-job">
      <div className="td-build-job-head">
        <div>
          <h3>{job.name}</h3>
          <p>{[job.workflow, job.branch, job.commit].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="td-build-state" data-state={job.status}>
          {label(job.status)}
        </span>
      </div>

      <div className="td-build-job-meta">
        {formattedTime && <time dateTime={when}>{formattedTime} SAST</time>}
        {jobDuration && <span>Job: {jobDuration}</span>}
        <a href={job.url} target="_blank" rel="noreferrer" aria-label={`View logs for ${job.name}`}>
          View logs <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </div>

      {job.failedStep && <p className="td-build-failure">Failed step: {job.failedStep}</p>}

      {Array.isArray(job.buildSteps) &&
          job.buildSteps.length > 0 && (

          <details
              className="td-build-step-panel"
              open={failed.has(job.status) || undefined}
          >

            <summary>

                Inspect build steps
                {" "}({job.buildSteps.length})

            </summary>
        <ul className="td-build-steps" aria-label="Build steps">
          {job.buildSteps.map((step, i) => (
            <li key={`${step.name}-${i}`}>
              <code>{step.name}</code>
              <span
            className="td-build-step-status"
            data-state={step.status}
        >
            {[label(step.status), duration(step.seconds)]
                .filter(Boolean).join(" · ")}
        </span>
            </li>
          ))}
        </ul>
      </details>
      )}
    </li>
  );
}

export default function BuildSystems() {
  const [repo, setRepo] = useState("");
  const [repositories, setRepositories] = useState([]);
  /* TD_BUILD_WORKSPACE_V2 */

    const [filter, setFilter] = useState("all");
    const [query, setQuery] = useState("");
    const [branch, setBranch] = useState("all");
    const [live, setLive] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    const controller = new AbortController();
    setState(previous =>
        previous.repoKey === repo
            ? { ...previous, loading: true, error: null }
            : { loading: true, repoKey: repo }
    );

    async function load() {
      try {
        if (!supabase) throw new Error("Supabase is not configured.");

        const { data, error } = await supabase.functions.invoke("developer-catalog", {
          body: { view: "build-systems", ...(repo ? { repo } : {}) },
          signal: controller.signal,
        });

        if (error) {
          const detail = await error.context?.json?.().catch(() => null);
          throw new Error(detail?.error || "Could not load build jobs.");
        }
        if (controller.signal.aborted) return;

        setRepositories(Array.isArray(data?.repositories) ? data.repositories : []);
        if (data?.detailError) throw new Error(data.detailError);
        if (!data?.empty && !Array.isArray(data?.builds)) {
          throw new Error("Deploy the Build Systems update to the developer-catalog function.");
        }

        setState({
            data,
            repoKey: repo,
            checkedAt: new Date().toISOString()
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState(previous => ({
            ...previous,
            loading: false,
            repoKey: repo,
            error: error.message || "Could not load build jobs."
        }));
        }
      }
    }

    load();
    return () => controller.abort();
  }, [repo, refresh]);

  const { data, loading, error, checkedAt } = state;

    useEffect(() => {

        if (!live || loading) return;

        const timer = setInterval(() => {

            if (!document.hidden && navigator.onLine) {
                setRefresh(n => n + 1);
            }

        }, 60000);

        return () => clearInterval(timer);

    }, [live, loading, refresh]);
  const builds = data?.builds || [];
  const branches = [...new Set(
            builds.map(job => job.branch).filter(Boolean)
        )].sort();

    const visible = builds.filter(job => {

        if (branch !== "all" && job.branch !== branch) {
            return false;
        }

        if (![
            job.name,
            job.workflow,
            job.branch,
            job.commit,
            job.failedStep
        ].filter(Boolean).join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase())) {

            return false;
        }
    if (filter === "active") return active.has(job.status);
    if (filter === "failed") return failed.has(job.status);

        if (filter === "other") {
            return !active.has(job.status) &&
                !failed.has(job.status) &&
                job.status !== "success";
        }
    return filter === "all" || filter === job.status;
  });

  return (
    <section className="td-build-systems" aria-labelledby="td-build-title">
      <header className="td-build-header">
        <div>
          <p className="td-build-source"><Wrench size={15} aria-hidden="true" /> GITHUB ACTIONS</p>
          <h2 id="td-build-title">Build Systems</h2>
          <p>Build execution, performance and diagnostics</p>
        </div>

        <button type="button" disabled={loading} onClick={() => setRefresh(n => n + 1)}>
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </button>
      </header>

      <BuildOverview
            builds={builds}
            ready={Boolean(data)}
            filter={filter}
            onFilter={setFilter}
        />

        

        {/* TD_BUILD_TOOLBOX_FRONTEND_V1 */}

        {data?.slug && !data.empty && (

            <BuildToolbox
                key={data.slug}
                repo={data.slug}
                onChanged={() => setRefresh(n => n + 1)}
            />

        )}

        <div className="td-build-controls">
    
        {repositories.length > 1 ? (
          <label>
            <span>Repository</span>
            <select value={repo || data?.slug || repositories[0].slug} onChange={event => {
              setFilter("all");
              setBranch("all");
              setQuery("");
              setRepo(event.target.value);
            }}>
              {repositories.map(item => (
                <option key={item.slug} value={item.slug}>{item.slug}</option>
              ))}
            </select>
          </label>
        ) : data?.slug && (
          <p className="td-build-repo"><GitBranch size={15} aria-hidden="true" /> {data.slug}</p>
        )}

        {!data?.empty && (
          <label>
            <span>Job result</span>
            <select value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="all">All results</option>
              <option value="success">Passed</option>
              <option value="failed">Failed or timed out</option>
              <option value="active">Queued or running</option>
         <option value="other">Other results</option>
            </select>
          </label>
        )}
      </div>

      <div className="td-build-toolbar">

            <label className="td-build-search">

                <Search size={17}/>

                <input
                    type="search"
                    aria-label="Search build jobs"
                    placeholder="Search builds, commits or failed steps"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                />

            </label>

            <label className="td-build-branch">

                <select
                    aria-label="Filter by branch"
                    value={branch}
                    onChange={e => setBranch(e.target.value)}
                >

                    <option value="all">All branches</option>

                    {branches.map(value => (
                        <option key={value}>{value}</option>
                    ))}

                </select>

            </label>

            <label className="td-build-live">

                <input
                    type="checkbox"
                    checked={live}
                    onChange={e => setLive(e.target.checked)}
                />

                Auto-refresh

            </label>

        </div>

        {checkedAt && (
            <small className="td-build-updated">
                Updated {time(checkedAt)} SAST
            </small>
        )}

        {loading && (
            <p role="status">Reading recent GitHub build jobs…</p>
        )}
      {error && (
            <div role="alert" className="td-build-error">
                <p>{error}</p>
                <button
                    type="button"
                    onClick={() => setRefresh(n => n + 1)}
                >
                    Retry
                </button>
            </div>
        )}
      {data?.empty && <p>No repositories are connected yet.</p>}

      {data && !data.empty && (
        <>
          <p className="td-build-count" role="status">
            {visible.length} of {builds.length} build jobs · {data.checkedRuns} recent workflow runs checked
          </p>

          {data.partial && <p>Some job results could not be loaded. Refresh to try again.</p>}

          {visible.length > 0 ? (
            <ul className="td-build-jobs">
              {visible.map(job => <BuildJob key={job.id} job={job} />)}
            </ul>
          ) : (
            <p>{builds.length
              ? "No build jobs match this filter."
              : data.sampledRuns
                ? "No jobs with build-related names or steps were found in these runs."
                : "No workflow runs yet."}</p>
          )}
        </>
      )}
    </section>
  );
}

function BuildOverview({ builds, ready, filter, onFilter }) {

    const successful = builds.filter(
        job => job.status === "success"
    ).length;

    const failures = builds.filter(
        job => failed.has(job.status)
    ).length;

    const running = builds.filter(
        job => active.has(job.status)
    ).length;

    const completed = builds.filter(job =>

        !active.has(job.status) &&
        Number.isFinite(job.seconds) &&
        job.seconds >= 0

    );

    const average = completed.length

        ? Math.round(
            completed.reduce(
                (sum, job) => sum + job.seconds, 0
            ) / completed.length
        )

        : null;

    const chartJobs = [...completed]

        .sort((a,b) =>
            Date.parse(b.startedAt || b.createdAt || 0) -
            Date.parse(a.startedAt || a.createdAt || 0)
        )

        .slice(0,12)
        .reverse();

    const maximum = Math.max(
        1,
        ...chartJobs.map(job => job.seconds)
    );

    const metrics = [

        ["all", "Build jobs", builds.length, Boxes],

        ["success", "Passed", successful, CheckCircle2],

        ["failed", "Failed", failures, XCircle],

        ["active", "Active", running, Activity]

    ];

    return (

        <>

            <div className="td-build-metrics">

                {metrics.map(([id,name,value,Icon]) => (

                    <button
                        type="button"
                        key={id}
                        data-metric={id}
                        aria-pressed={filter === id}
                        onClick={() => onFilter(id)}
                    >

                        <Icon size={19}/>

                        <strong>
                            {ready ? value : "—"}
                        </strong>

                        <span>{name}</span>

                    </button>

                ))}

            </div>

            <section className="td-build-performance">

                <header>

                    <div>
                        <h3>Build performance</h3>
                        <p>Recent completed build jobs</p>
                    </div>

                    <div className="td-build-average">

                        <Timer size={19}/>

                        <div>

                            <strong>
                                {duration(average) || "—"}
                            </strong>

                            <small>Average duration</small>

                        </div>

                    </div>

                </header>

                {chartJobs.length > 0 ? (

                    <>

                        <div className="td-build-chart"
                            aria-label="Recent build durations">

                            {chartJobs.map((job,index) => (

                                <div
                                    key={job.id}
                                    className="td-build-chart-column"
                                >

                                    <small>
                                        {duration(job.seconds)}
                                    </small>

                                    <div className="td-build-bar-track">

                                        <div
                                            className="td-build-bar"
                                            data-state={job.status}
                                            style={{
                                                height: Math.max(
                                                    2,
                                                    job.seconds /
                                                    maximum * 100
                                                ) + "%"
                                            }}
                                            title={
                                                job.name + ": " +
                                                duration(job.seconds)
                                            }
                                        />

                                    </div>

                                    <small>{index+1}</small>

                                </div>

                            ))}

                        </div>

                        <div className="td-build-legend">

                            <span><i data-state="success"/> Passed</span>
                            <span><i data-state="failure"/> Failed</span>
                            <span><i/> Other</span>

                        </div>

                    </>

                ) : (

                    <p className="td-build-no-chart">
                        Completed build durations will appear here.
                    </p>

                )}

            </section>

        </>

    );
}
