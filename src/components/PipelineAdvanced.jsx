import {useState, useRef} from "react";

import {
    RefreshCw, Terminal, FileCode2,
    Rocket, RotateCcw, Tag, ExternalLink
} from "lucide-react";

import {supabase} from "../lib/supabase.js";
import "./pipeline-advanced.css";

export default function PipelineAdvanced({
    repo,
    runs = [],
    onChanged
}) {
    const [data,setData] = useState(null);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const [message,setMessage] = useState("");
    const [link,setLink] = useState("");

    const [workflow,setWorkflow] = useState("");
    const [config,setConfig] = useState(null);
    const [yaml,setYaml] = useState("");
    const [inputs,setInputs] = useState({});

    const [runId,setRunId] = useState("");
    const [jobs,setJobs] = useState([]);
    const [jobId,setJobId] = useState("");
    const [logs,setLogs] = useState(null);
    const [logSearch,setLogSearch] = useState("");

    const [releaseData,setReleaseData] = useState(null);
    const [tag,setTag] = useState("");
    const [title,setTitle] = useState("");
    const [notes,setNotes] = useState("");
    const [prerelease,setPrerelease] = useState(false);

    const [deployments,setDeployments] = useState(null);
    const [deployRun,setDeployRun] = useState("");

    const lock = useRef(false);

    async function call(action, extra = {}, dispatch = false) {
        const {data,error} = await supabase.functions.invoke(
            "developer-catalog",
            {
                body: {
                    repo,
                    view: dispatch
                        ? "pipeline-control"
                        : "pipeline-advanced",
                    ...(dispatch
                        ? {pipelineAction: action}
                        : {advancedAction: action}),
                    ...extra
                }
            }
        );

        if (error) {
            const detail = await error.context
                ?.json?.().catch(() => null);

            throw Error(detail?.error || error.message);
        }

        if (data?.detailError) {
            throw Error(data.detailError);
        }

        return data;
    }

    async function perform(task) {
        if (lock.current) return;

        lock.current = true;
        setBusy(true);
        setError("");
        setMessage("");
        setLink("");

        try {
            const result = await task();

            if (result?.message) setMessage(result.message);
            if (result?.url) setLink(result.url);

        } catch(error) {
            setError(error.message);
        } finally {
            lock.current = false;
            setBusy(false);
        }
    }

    async function load() {
        const result = await call("inspect");

        setData(result);
        setConfig(null);
        setWorkflow("");
    }

    async function loadConfiguration() {
        const result = await call("configuration", {
            workflowId: Number(workflow)
        });

        setConfig(result);
        setYaml(result.text);

        setInputs(
            Object.fromEntries(
                result.inputs
                    .filter(field => field.default !== undefined)
                    .map(field => [
                        field.name,
                        String(field.default)
                    ])
            )
        );
    }

    async function loadReleases() {
        setReleaseData(await call("releases"));
    }

    async function loadDeployments() {
        setDeployments(await call("deployments"));
    }

    const selected = data?.workflows.find(
        row => String(row.id) === workflow
    );

    const successfulRuns = runs.filter(run =>
        run.status === "completed" &&
        run.conclusion === "success" &&
        run.branch === data?.branch
    );

    function confirmAction(prompt, task) {
        if (window.confirm(prompt)) {
            void perform(task);
        }
    }

    return (
        <details
            className="td-ci-advanced"
            onToggle={event => {
                if (event.currentTarget.open && !data) {
                    void perform(load);
                }
            }}
        >
            <summary>
                <Rocket size={18}/>
                Advanced CI/CD
            </summary>

            <div className="td-ci-advanced-content">

                <button
                    type="button"
                    disabled={busy}
                    onClick={() => perform(load)}
                >
                    <RefreshCw size={16}/>
                    Refresh toolbox
                </button>

                {busy && <p role="status">Processing request…</p>}
                {error && <p role="alert">{error}</p>}
                {message && <p role="status">{message}</p>}

                {link?.startsWith("https://github.com/") && (
                    <a href={link}
                        target="_blank"
                        rel="noreferrer">
                        Open result <ExternalLink size={14}/>
                    </a>
                )}

                {data && (
                    <fieldset disabled={busy}>

                        <details>
                            <summary>
                                <Terminal size={17}/>
                                Inline job logs
                            </summary>

                            <label>
                                Workflow run

                                <select
                                    value={runId}
                                    onChange={e => {
                                        setRunId(e.target.value);
                                        setJobs([]);
                                        setJobId("");
                                        setLogs(null);
                                    }}
                                >
                                    <option value="">Select run</option>

                                    {runs.map(run => (
                                        <option
                                            key={run.id}
                                            value={run.id}
                                        >
                                            {run.name} · {run.commit}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <button
                                disabled={!runId}
                                onClick={() => perform(async () => {
                                    const result = await call("jobs", {
                                        runId: Number(runId)
                                    });

                                    setJobs(result.jobs);
                                    setJobId("");
                                    setLogs(null);
                                })}
                            >
                                Discover jobs
                            </button>

                            {jobs.length > 0 && (
                                <label>
                                    Job

                                    <select
                                        value={jobId}
                                        onChange={e => {
                                            setJobId(e.target.value);
                                            setLogs(null);
                                        }}
                                    >
                                        <option value="">Select job</option>

                                        {jobs.map(job => (
                                            <option
                                                key={job.id}
                                                value={job.id}
                                            >
                                                {job.name} · {job.status}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            )}

                            <button
                                disabled={!jobId}
                                onClick={() => perform(async () => {
                                    setLogs(await call("logs", {
                                        jobId: Number(jobId)
                                    }));
                                })}
                            >
                                Load job logs
                            </button>

                            {logs && (
                                <>
                                    <input
                                        type="search"
                                        placeholder="Search log lines"
                                        value={logSearch}
                                        onChange={e =>
                                            setLogSearch(e.target.value)
                                        }
                                    />

                                    {logs.truncated && (
                                        <p>
                                            Preview limited to 256 KB.
                                            Open GitHub for complete logs.
                                        </p>
                                    )}

                                    <pre className="td-ci-log-console">
                                        {logs.text.split("\n")
                                            .filter(line =>
                                                line.toLowerCase().includes(
                                                    logSearch.toLowerCase()
                                                )
                                            ).join("\n")}
                                    </pre>
                                </>
                            )}

                        </details>

                        <details>
                            <summary>
                                <FileCode2 size={17}/>
                                Workflow configuration &amp; inputs
                            </summary>

                            <label>
                                Workflow

                                <select
                                    value={workflow}
                                    onChange={e => {
                                        setWorkflow(e.target.value);
                                        setConfig(null);
                                        setYaml("");
                                        setInputs({});
                                    }}
                                >
                                    <option value="">Select workflow</option>

                                    {data.workflows.map(row => (
                                        <option key={row.id} value={row.id}>
                                            {row.name}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <button
                                disabled={!workflow}
                                onClick={() => perform(loadConfiguration)}
                            >
                                Inspect configuration
                            </button>

                            {config && (
                                <>
                                    <h3>Workflow inputs</h3>

                                    {!config.inputs.length && (
                                        <p>No custom inputs defined.</p>
                                    )}

                                    {config.inputs.map(field => (
                                        <label key={field.name}>
                                            {field.description}
                                            {field.required ? " *" : ""}

                                            {["choice","boolean"].includes(
                                                field.type
                                            ) ? (
                                                <select
                                                    value={inputs[field.name] ?? ""}
                                                    onChange={e =>
                                                        setInputs(previous => ({
                                                            ...previous,
                                                            [field.name]: e.target.value
                                                        }))
                                                    }
                                                >
                                                    <option value="">Select</option>

                                                    {(field.type === "boolean"
                                                        ? ["true","false"]
                                                        : field.options
                                                    ).map(value => (
                                                        <option key={value}>
                                                            {value}
                                                        </option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <input
                                                    type={field.type === "number"
                                                        ? "number"
                                                        : "text"}
                                                    value={inputs[field.name] ?? ""}
                                                    onChange={e =>
                                                        setInputs(previous => ({
                                                            ...previous,
                                                            [field.name]: e.target.value
                                                        }))
                                                    }
                                                />
                                            )}
                                        </label>
                                    ))}

                                    <button
                                        className="td-ci-advanced-primary"
                                        disabled={
                                            !config.manual ||
                                            !selected?.canExecute
                                        }
                                        onClick={() => confirmAction(
                                            "Run this workflow with the selected inputs?",
                                            async () => {
                                                const result = await call(
                                                    "start",
                                                    {
                                                        workflowId: Number(workflow),
                                                        inputs
                                                    },
                                                    true
                                                );

                                                onChanged?.();
                                                return result;
                                            }
                                        )}
                                    >
                                        <Rocket size={16}/>
                                        Run configured workflow
                                    </button>

                                    <h3>Workflow YAML</h3>

                                    <textarea
                                        className="td-ci-yaml-editor"
                                        value={yaml}
                                        readOnly={!config.editable}
                                        spellCheck={false}
                                        onChange={e => setYaml(e.target.value)}
                                    />

                                    <button
                                        disabled={
                                            !config.editable ||
                                            yaml === config.text
                                        }
                                        onClick={() => confirmAction(
                                            "Create a draft pull request? " +
                                            "Repository workflow triggers may run.",
                                            () => call("edit", {
                                                workflowId: Number(workflow),
                                                yaml,
                                                sha: config.sha
                                            })
                                        )}
                                    >
                                        Propose workflow change
                                    </button>

                                    <small>
                                        Changes are submitted for review,
                                        not committed directly to production.
                                    </small>
                                </>
                            )}

                        </details>

                        <details>
                            <summary>
                                <Tag size={17}/>
                                Release management
                            </summary>

                            <button onClick={() => perform(loadReleases)}>
                                Discover releases and tags
                            </button>

                            {releaseData && (
                                <>
                                    <label>
                                        Existing Git tag

                                        <select
                                            value={tag}
                                            onChange={e => setTag(e.target.value)}
                                        >
                                            <option value="">Select tag</option>

                                            {releaseData.tags.map(value => (
                                                <option key={value}>{value}</option>
                                            ))}
                                        </select>
                                    </label>

                                    <label>
                                        Release title
                                        <input
                                            value={title}
                                            onChange={e => setTitle(e.target.value)}
                                        />
                                    </label>

                                    <label>
                                        Release notes
                                        <textarea
                                            rows={5}
                                            value={notes}
                                            onChange={e => setNotes(e.target.value)}
                                        />
                                    </label>

                                    <label className="td-ci-check">
                                        <input
                                            type="checkbox"
                                            checked={prerelease}
                                            onChange={e =>
                                                setPrerelease(e.target.checked)
                                            }
                                        />
                                        Mark as prerelease
                                    </label>

                                    <button
                                        disabled={!data.canWrite || !tag}
                                        onClick={() => perform(async () => {
                                            const result = await call(
                                                "draft-release",
                                                {tag,title,notes,prerelease}
                                            );

                                            await loadReleases();
                                            return result;
                                        })}
                                    >
                                        Create draft release
                                    </button>

                                    {releaseData.releases.map(release => (
                                        <article
                                            key={release.id}
                                            className="td-ci-advanced-record"
                                        >
                                            <strong>
                                                {release.name || release.tag}
                                            </strong>

                                            <small>
                                                {release.tag} ·
                                                {" "}{release.draft
                                                    ? "Draft"
                                                    : release.prerelease
                                                        ? "Prerelease"
                                                        : "Published"}
                                            </small>

                                            <a href={release.url}
                                                target="_blank"
                                                rel="noreferrer">
                                                View release
                                            </a>

                                            {release.draft && (
                                                <button
                                                    disabled={!data.canWrite}
                                                    onClick={() => confirmAction(
                                                        "Publish this release? " +
                                                        "Release-triggered workflows may run.",
                                                        async () => {
                                                            const result = await call(
                                                                "publish-release",
                                                                {releaseId: release.id}
                                                            );

                                                            await loadReleases();
                                                            return result;
                                                        }
                                                    )}
                                                >
                                                    Publish release
                                                </button>
                                            )}
                                        </article>
                                    ))}
                                </>
                            )}

                        </details>

                        <details>
                            <summary>
                                <RotateCcw size={17}/>
                                Production deployments &amp; rollback
                            </summary>

                            {!data.renderConfigured ? (
                                <p>
                                    Configure the authorized company Render
                                    service to enable deployment controls.
                                </p>
                            ) : (
                                <>
                                    <button
                                        onClick={() =>
                                            perform(loadDeployments)
                                        }
                                    >
                                        <RefreshCw size={15}/>
                                        Refresh deployments
                                    </button>

                                    {deployments && (
                                        <>
                                            <strong>{deployments.service}</strong>

                                            {!deployments.automaticOff && (
                                                <p role="alert">
                                                    Automatic deployment is enabled.
                                                    Controlled deployment and
                                                    rollback are locked.
                                                </p>
                                            )}

                                            <label>
                                                Successful CI run

                                                <select
                                                    value={deployRun}
                                                    onChange={e =>
                                                        setDeployRun(e.target.value)
                                                    }
                                                >
                                                    <option value="">
                                                        Select verified commit
                                                    </option>

                                                    {successfulRuns.map(run => (
                                                        <option
                                                            key={run.id}
                                                            value={run.id}
                                                        >
                                                            {run.name} · {run.commit}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>

                                            <button
                                                className="td-ci-advanced-primary"
                                                disabled={
                                                    !deployRun ||
                                                    !deployments.automaticOff
                                                }
                                                onClick={() => confirmAction(
                                                    "Deploy the selected verified commit to production?",
                                                    async () => {
                                                        const result = await call(
                                                            "deploy",
                                                            {runId: Number(deployRun)}
                                                        );

                                                        await loadDeployments();
                                                        return result;
                                                    }
                                                )}
                                            >
                                                <Rocket size={16}/>
                                                Deploy verified commit
                                            </button>

                                            {deployments.deployments.map(row => (
                                                <article
                                                    key={row.id}
                                                    className="td-ci-advanced-record"
                                                >
                                                    <strong>
                                                        {row.commit?.slice(0,7)
                                                            || row.id}
                                                    </strong>

                                                    <small>
                                                        {row.status.replaceAll("_"," ")}
                                                    </small>

                                                    <small>
                                                        {new Date(row.createdAt)
                                                            .toLocaleString("en-ZA", {
                                                                timeZone: "Africa/Johannesburg"
                                                            })}
                                                    </small>

                                                    {row.status === "deactivated" && (
                                                        <button
                                                            className="td-ci-rollback"
                                                            disabled={
                                                                !deployments.automaticOff
                                                            }
                                                            onClick={() => confirmAction(
                                                                "Restore this previous deployment? " +
                                                                "Database changes will not be reverted.",
                                                                async () => {
                                                                    const result = await call(
                                                                        "rollback",
                                                                        {deployId: row.id}
                                                                    );

                                                                    await loadDeployments();
                                                                    return result;
                                                                }
                                                            )}
                                                        >
                                                            <RotateCcw size={15}/>
                                                            Roll back
                                                        </button>
                                                    )}
                                                </article>
                                            ))}
                                        </>
                                    )}
                                </>
                            )}

                        </details>

                    </fieldset>
                )}

            </div>
        </details>
    );
}
