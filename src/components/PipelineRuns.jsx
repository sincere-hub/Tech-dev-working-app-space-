import PipelineAdvanced from "./PipelineAdvanced.jsx";
import PipelineControls from "./PipelineControls.jsx";
import { useEffect, useState } from "react";
import {
    GitBranch, Github, RefreshCw, Search,
    CheckCircle2, XCircle, Clock3, Loader2,
    ArrowUpRight, Activity, Workflow, Circle
} from "lucide-react";

import { supabase } from "../lib/supabase.js";
import "./pipeline-workspace.css";

const activeStatuses = new Set([
    "queued", "in_progress", "pending",
    "requested", "waiting"
]);

const failures = new Set([
    "failure", "timed_out", "startup_failure"
]);

function resultOf(item) {
    return item.conclusion || item.status || "unknown";
}

function tone(item) {
    const result = resultOf(item);

    if (result === "success") return "success";
    if (failures.has(result)) return "failure";
    if (activeStatuses.has(result)) return "active";

    return "neutral";
}

function Status({ item }) {

    const result = resultOf(item);

    const labels = {
        success: "Passed",
        failure: "Failed",
        in_progress: "Running",
        queued: "Queued",
        timed_out: "Timed out",
        cancelled: "Cancelled",
        action_required: "Action required"
    };

    const type = tone(item);

    const Icon =
        type === "success" ? CheckCircle2 :
        type === "failure" ? XCircle :
        result === "in_progress" ? Loader2 :
        type === "active" ? Clock3 : Circle;

    return (
        <span className="td-ci-status" data-tone={type}>
            <Icon
                size={16}
                className={
                    result === "in_progress" ? "td-ci-spin" : ""
                }
            />
            {labels[result] || result.replaceAll("_", " ")}
        </span>
    );
}

function formatDate(value) {

    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString("en-ZA", {
        timeZone: "Africa/Johannesburg",
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function duration(start, end) {

    if (!start || !end) return "—";

    const seconds = Math.floor(
        (Date.parse(end) - Date.parse(start)) / 1000
    );

    if (!Number.isFinite(seconds) || seconds < 0) return "—";

    return seconds >= 3600
        ? Math.floor(seconds / 3600) + "h " +
          Math.floor(seconds % 3600 / 60) + "m"
        : Math.floor(seconds / 60) + "m " +
          seconds % 60 + "s";
}

function usePipelineFeed(repo, runId, revision, live = true) {

    const key = repo + ":" + (runId || "");

    const [state, setState] = useState({
        key,
        loading: true
    });

    useEffect(() => {

        let alive = true;
        let timer;
        let controller;

        setState(previous =>
            previous.key === key
                ? { ...previous, loading: true }
                : { key, loading: true }
        );

        async function load() {

            if (!alive) return;

            controller = new AbortController();

            try {

                const { data, error } =
                    await supabase.functions.invoke(
                        "developer-catalog",
                        {
                            body: {
                                view: "pipelines",
                                ...(repo ? { repo } : {}),
                                ...(runId ? { runId } : {})
                            },
                            signal: controller.signal
                        }
                    );

                if (error) {

                    const detail = await error.context
                        ?.json?.().catch(() => null);

                    throw Error(
                        detail?.error || error.message
                    );
                }

                if (!alive) return;

                if (data?.detailError) {

                    setState(previous => ({
                        key,
                        data: {
                            ...previous.data,
                            repositories: data.repositories
                        },
                        error: data.detailError,
                        loading: false
                    }));

                    return;
                }

                if (
                    runId
                        ? !Array.isArray(data?.jobs)
                        : !Array.isArray(data?.runs)
                ) {
                    throw Error(
                        "Unexpected pipeline response. Check backend deployment."
                    );
                }

                setState({
                    key,
                    data,
                    loading: false,
                    checkedAt: new Date().toISOString()
                });

            } catch (error) {

                if (alive) {
                    setState(previous => ({
                        ...previous,
                        key,
                        loading: false,
                        error: error.message
                    }));
                }

            } finally {

                if (alive && live) {

                    timer = setTimeout(function next() {

                        if (document.hidden || !navigator.onLine) {
                            timer = setTimeout(next, 30000);
                            return;
                        }

                        void load();

                    }, 30000);
                }
            }
        }

        void load();

        return () => {

            alive = false;
            clearTimeout(timer);
            controller?.abort();
        };

    }, [repo, runId, revision, live]);

    return state.key === key
        ? state
        : { loading: true };
}

function JobInspector({ repo, run }) {

    const [revision, setRevision] = useState(0);

    const { data, loading, error } = usePipelineFeed(
        repo,
        run.id,
        revision,
        tone(run) === "active"
    );

    return (

        <div className="td-ci-jobs">

            <div className="td-ci-section-heading">

                <strong>Workflow jobs</strong>

                <button
                    type="button"
                    disabled={loading}
                    onClick={() => setRevision(n => n + 1)}
                >
                    <RefreshCw size={14}/>
                    Refresh jobs
                </button>

            </div>

            {loading && <p>Reading workflow jobs…</p>}

            {error && <p role="alert">{error}</p>}

            {data?.truncated && (
                <p>Showing the first 100 jobs. Open GitHub for the full list.</p>
            )}

            {data?.jobs?.map(job => (

                <details key={job.id} className="td-ci-job">

                    <summary>

                        <span>{job.name}</span>

                        <small>
                            {duration(job.startedAt, job.completedAt)}
                        </small>

                        <Status item={job}/>

                    </summary>

                    <div className="td-ci-steps">

                        {job.steps.map(step => (

                            <div
                                className="td-ci-step"
                                key={step.number}
                            >

                                <small>{step.number}</small>

                                <span>{step.name}</span>

                                <Status item={step}/>

                            </div>

                        ))}

                        {!job.steps.length && (
                            <p>No steps reported yet.</p>
                        )}

                    </div>

                </details>

            ))}

            {data?.jobs?.length === 0 && (
                <p>No jobs reported for this run yet.</p>
            )}

        </div>
    );
}

export default function PipelineRuns() {

    const [repo, setRepo] = useState("");
    const [repositories, setRepositories] = useState([]);
    const [revision, setRevision] = useState(0);

    const [filter, setFilter] = useState("all");
    const [branch, setBranch] = useState("all");
    const [query, setQuery] = useState("");
    const [expanded, setExpanded] = useState(null);

    const [live, setLive] = useState(true);

    const { data, error, loading, checkedAt } =
        usePipelineFeed(repo, null, revision, live);

    useEffect(() => {

        if (Array.isArray(data?.repositories)) {
            setRepositories(data.repositories);
        }

    }, [data?.repositories]);

    const runs = data?.runs || [];
    const hasResults = Array.isArray(data?.runs);

    const totals = {
        all: runs.length,
        success: runs.filter(r => tone(r) === "success").length,
        failure: runs.filter(r => tone(r) === "failure").length,
        active: runs.filter(r => tone(r) === "active").length,
        neutral: runs.filter(r => tone(r) === "neutral").length
    };

    const branches = [...new Set(
        runs.map(run => run.branch).filter(Boolean)
    )].sort();

    const visible = runs.filter(run =>

        (filter === "all" || tone(run) === filter) &&

        (branch === "all" || run.branch === branch) &&

        [run.name, run.branch, run.commit, run.event]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase())
    );

    return (

        <section className="td-ci-workspace"
            aria-label="CI/CD pipelines">

            <header className="td-ci-header">

                <span className="td-ci-header-icon">
                    <Workflow size={25}/>
                </span>

                <div className="td-ci-heading-copy">

                    <h1>CI/CD Pipelines</h1>

                    <p>GitHub Actions · Workflow monitoring</p>

                </div>

                <button
                    type="button"
                    disabled={loading}
                    onClick={() => setRevision(n => n + 1)}
                >
                    <RefreshCw
                        size={16}
                        className={loading ? "td-ci-spin" : ""}
                    />
                    Refresh
                </button>

            </header>

            <div className="td-ci-metrics">

                {[
                    ["all", "Recent runs", Workflow],
                    ["success", "Passed", CheckCircle2],
                    ["failure", "Failed", XCircle],
                    ["active", "Active", Activity]
                ].map(([id, label, Icon]) => (

                    <button
                        key={id}
                        type="button"
                        className="td-ci-metric"
                        data-tone={id}
                        aria-pressed={filter === id}
                        onClick={() => setFilter(id)}
                    >

                        <Icon size={19}/>

                        <strong>
                            {hasResults ? totals[id] : "—"}
                        </strong>

                        <span>{label}</span>

                    </button>

                ))}

            </div>

            {hasResults && runs.length > 0 && (

                <section className="td-ci-distribution">

                    <div className="td-ci-section-heading">

                        <strong>Workflow results</strong>

                        <small>Latest {runs.length} runs</small>

                    </div>

                    <div
                        className="td-ci-track"
                        role="img"
                        aria-label={
                            totals.success + " passed, " +
                            totals.failure + " failed, " +
                            totals.active + " active, " +
                            totals.neutral + " other"
                        }
                    >

                        {["success","failure","active","neutral"]
                            .filter(type => totals[type] > 0)
                            .map(type => (

                                <span
                                    key={type}
                                    data-tone={type}
                                    style={{ flexGrow: totals[type] }}
                                />

                            ))}

                    </div>

                    <small>
                        {totals.success} passed ·
                        {" "}{totals.failure} failed ·
                        {" "}{totals.active} active ·
                        {" "}{totals.neutral} other
                    </small>

                </section>

            )}

            

        {/* TD_PIPELINE_CONTROLS_V1 */}

        {data?.slug && !data.empty && (

            <PipelineControls
                key={data.slug}
                repo={data.slug}
                runs={runs}
                onChanged={() => setRevision(n => n + 1)}
            />

        )}

        

        {/* TD_CI_ADVANCED_FRONTEND_V1 */}

        {data?.slug && !data.empty && (
            <PipelineAdvanced
                key={data.slug}
                repo={data.slug}
                runs={runs}
                onChanged={() => setRevision(n => n + 1)}
            />
        )}

        <div className="td-ci-controls">
    
    

                <label>

                    <span><Github size={15}/> Repository</span>

                    <select
                        value={
                            repo || data?.slug ||
                            repositories[0]?.slug || ""
                        }
                        onChange={event => {

                            setRepo(event.target.value);
                            setExpanded(null);
                            setFilter("all");
                            setBranch("all");
                            setQuery("");

                        }}
                    >

                        {!repositories.length && (
                            <option value="">No repository</option>
                        )}

                        {repositories.map(item => (

                            <option
                                key={item.slug}
                                value={item.slug}
                            >
                                {item.slug}
                            </option>

                        ))}

                    </select>

                </label>

                <label>

                    <span>Branch</span>

                    <select
                        value={branch}
                        onChange={e => setBranch(e.target.value)}
                    >

                        <option value="all">All branches</option>

                        {branches.map(value => (
                            <option key={value}>{value}</option>
                        ))}

                    </select>

                </label>

                <label className="td-ci-search">

                    <Search size={17}/>

                    <input
                        type="search"
                        aria-label="Search pipeline runs"
                        placeholder="Search workflows or commits"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                    />

                </label>

                <label className="td-ci-live">

                    <input
                        type="checkbox"
                        checked={live}
                        onChange={e => setLive(e.target.checked)}
                    />

                    Auto-refresh

                </label>

            </div>

            <div className="td-ci-section-heading">

                <strong>Workflow history</strong>

                <label>

                    <select
                        aria-label="Filter results"
                        value={filter}
                        onChange={e => setFilter(e.target.value)}
                    >

                        <option value="all">All results</option>
                        <option value="success">Passed</option>
                        <option value="failure">Failed</option>
                        <option value="active">Active</option>
                        <option value="neutral">Other</option>

                    </select>

                </label>

            </div>

            {loading && <p role="status">Reading workflow runs…</p>}

            {error && (

                <div role="alert" className="td-ci-error">

                    {error}

                    {hasResults && (
                        <p>Showing previously loaded results.</p>
                    )}

                    <button
                        type="button"
                        onClick={() => setRevision(n => n + 1)}
                    >
                        Retry
                    </button>

                </div>

            )}

            {hasResults && (

                <small>
                    Showing {visible.length} of {runs.length} recent runs
                    {checkedAt && (
                        <> · Updated {formatDate(checkedAt)}</>
                    )}
                </small>

            )}

            <div className="td-ci-runs">

                {visible.map(run => (

                    <article key={run.id} className="td-ci-run">

                        <div className="td-ci-run-main">

                            <span
                                className="td-ci-run-icon"
                                data-tone={tone(run)}
                            >
                                <GitBranch size={20}/>
                            </span>

                            <div className="td-ci-run-copy">

                                <strong>{run.name}</strong>

                                <small>
                                    {[
                                        run.branch,
                                        run.commit,
                                        run.event?.replaceAll("_"," ")
                                    ].filter(Boolean).join(" · ")}
                                </small>

                                <small>
                                    {formatDate(run.createdAt)}
                                </small>

                            </div>

                            <Status item={run}/>

                        </div>

                        <div className="td-ci-run-actions">

                            <button
                                type="button"
                                aria-expanded={expanded === run.id}
                                onClick={() =>
                                    setExpanded(
                                        expanded === run.id
                                            ? null
                                            : run.id
                                    )
                                }
                            >

                                <Workflow size={15}/>

                                {expanded === run.id
                                    ? "Hide jobs"
                                    : "Inspect jobs"}

                            </button>

                            <a
                                href={run.url}
                                target="_blank"
                                rel="noreferrer"
                            >
                                View logs
                                <ArrowUpRight size={15}/>
                            </a>

                        </div>

                        {expanded === run.id && (

                            <JobInspector
                                repo={data.slug}
                                run={run}
                            />

                        )}

                    </article>

                ))}

            </div>

            {!loading && !error && hasResults && !visible.length && (

                <div className="td-ci-empty">

                    <Workflow size={30}/>

                    <strong>
                        {data?.empty
                            ? "No repositories connected"
                            : runs.length
                                ? "No matching workflow runs"
                                : "No workflow runs yet"}
                    </strong>

                    <p>
                        {runs.length
                            ? "Try changing your filters."
                            : "GitHub Actions results will appear here."}
                    </p>

                </div>

            )}

        </section>
    );
}
