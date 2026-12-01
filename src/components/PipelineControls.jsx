
import {useEffect, useRef, useState} from "react";

import {
    Play,
    RefreshCw,
    RotateCcw,
    Square,
    Workflow,
    ExternalLink
} from "lucide-react";

import {supabase} from "../lib/supabase.js";

import "./pipeline-controls.css";

const active = new Set([
    "queued","in_progress","pending",
    "requested","waiting"
]);

const failed = new Set([
    "failure","timed_out","startup_failure"
]);

function elapsed(run) {

    if (!run.startedAt) return "Not started";

    const end = run.status === "completed"
        ? Date.parse(run.updatedAt)
        : Date.now();

    const seconds = Math.floor(
        (end - Date.parse(run.startedAt)) / 1000
    );

    if (!Number.isFinite(seconds) || seconds < 0) {
        return "Duration unavailable";
    }

    return Math.floor(seconds / 60) +
        "m " + seconds % 60 + "s";
}

export default function PipelineControls({
    repo,
    runs = [],
    onChanged
}) {

    const [data,setData] = useState(null);
    const [workflow,setWorkflow] = useState("");
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const [message,setMessage] = useState("");

    const lock = useRef(false);
    const mounted = useRef(false);

    async function call(pipelineAction, extra = {}) {

        const {data,error} = await supabase.functions.invoke(
            "developer-catalog",
            {
                body: {
                    view: "pipeline-control",
                    repo,
                    pipelineAction,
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

    async function run(action) {

        if (lock.current) return;

        lock.current = true;

        setBusy(true);
        setError("");
        setMessage("");

        try {

            await action();

        } catch (error) {

            if (mounted.current) {
                setError(error.message);
            }

        } finally {

            lock.current = false;

            if (mounted.current) setBusy(false);
        }
    }

    async function refresh() {

        await run(async () => {

            const result = await call("inspect");

            if (!Array.isArray(result?.workflows)) {
                throw Error("Updated pipeline backend required.");
            }

            if (mounted.current) {

                setData(result);

                setWorkflow(previous =>
                    result.workflows.some(
                        w => String(w.id) === previous
                    )
                        ? previous
                        : String(result.workflows[0]?.id || "")
                );
            }
        });
    }

    useEffect(() => {

        mounted.current = true;

        void refresh();

        return () => {
            mounted.current = false;
        };

    }, []);

    const selected = data?.workflows.find(
        item => String(item.id) === workflow
    );

    const visible = runs.filter(
        row => String(row.workflowId) === workflow
    );

    async function execute(action,row) {

        const prompts = {

            start: "Start the selected pipeline?",

            retry: "Retry failed pipeline jobs?",

            rerun: "Rerun the entire pipeline?",

            cancel: "Cancel this active pipeline?"
        };

        if (!window.confirm(
            prompts[action] +
            " This may affect deployment or consume runner minutes."
        )) return;

        await run(async () => {

            const result = await call(action,{

                workflowId: selected?.id,

                runId: row?.id

            });

            if (mounted.current) {

                setMessage(result.message);

                onChanged?.();
            }
        });
    }

    return (

        <section className="td-ci-execution">

            <header>

                <Workflow size={20}/>

                <div>
                    <h3>Pipeline control</h3>
                    <small>
                        Execute and manage GitHub workflows
                    </small>
                </div>

                <button
                    type="button"
                    disabled={busy}
                    onClick={refresh}
                    aria-label="Refresh available workflows"
                >
                    <RefreshCw size={17}/>
                </button>

            </header>

            {busy && (
                <p role="status">Contacting GitHub…</p>
            )}

            {error && <p role="alert">{error}</p>}

            {message && <p role="status">{message}</p>}

            <label>

                Workflow

                <select
                    value={workflow}
                    disabled={busy}
                    onChange={e => setWorkflow(e.target.value)}
                >

                    {!data?.workflows.length && (

                        <option value="">
                            No workflows available
                        </option>

                    )}

                    {data?.workflows.map(item => (

                        <option
                            key={item.id}
                            value={item.id}
                        >
                            {item.name}
                        </option>

                    ))}

                </select>

            </label>

            {selected && (

                <div className="td-ci-execution-command">

                    <div>

                        <strong>{selected.name}</strong>

                        <small>
                            {data.branch} · {selected.state}
                        </small>

                        <a
                            href={selected.url}
                            target="_blank"
                            rel="noreferrer"
                        >
                            View workflow on GitHub
                            <ExternalLink size={13}/>
                        </a>

                    </div>

                    <button
                        type="button"
                        className="td-ci-start"
                        disabled={
                            busy ||
                            !selected.canExecute ||
                            visible.some(row =>
                                active.has(row.status) &&
                                row.branch === data.branch
                            )
                        }
                        onClick={() => execute("start")}
                    >
                        <Play size={16}/>
                        Run pipeline
                    </button>

                </div>

            )}

            {selected && !selected.canExecute && (

                <p>
                    Monitoring only. Execution has not been
                    enabled for this workflow or account.
                </p>

            )}

            {data?.truncated && (

                <p>Showing the first 100 available workflows.</p>

            )}

            <details>

                <summary>Manage recent pipeline runs</summary>

                {visible.map(row => {

                    const permitted =

                        selected?.canExecute &&

                        row.branch === data.branch &&

                        row.sourceRepository?.toLowerCase()
                            === repo.toLowerCase() &&

                        ["push","workflow_dispatch"]
                            .includes(row.event);

                    return (

                        <article
                            key={row.id}
                            className="td-ci-execution-run"
                        >

                            <div>

                                <strong>{row.name}</strong>

                                <small>

                                    {row.commit}
                                    {" · "}
                                    {row.conclusion || row.status}

                                </small>

                                <small>
                                    Attempt {row.attempt || 1}
                                    {" · "}
                                    Approx. {elapsed(row)}
                                </small>

                            </div>

                            <div className="td-ci-execution-actions">

                                {row.status === "completed" &&
                                 failed.has(row.conclusion) && (

                                    <button
                                        disabled={busy || !permitted}
                                        onClick={() =>
                                            execute("retry",row)
                                        }
                                    >

                                        <RotateCcw size={14}/>
                                        Retry failed jobs

                                    </button>

                                )}

                                {row.status === "completed" && (

                                    <button
                                        disabled={busy || !permitted}
                                        onClick={() =>
                                            execute("rerun",row)
                                        }
                                    >

                                        <RotateCcw size={14}/>
                                        Rerun pipeline

                                    </button>

                                )}

                                {active.has(row.status) && (

                                    <button
                                        className="td-ci-cancel"
                                        disabled={busy || !permitted}
                                        onClick={() =>
                                            execute("cancel",row)
                                        }
                                    >

                                        <Square size={14}/>
                                        Cancel

                                    </button>

                                )}

                                <a
                                    href={row.url}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    Logs <ExternalLink size={13}/>
                                </a>

                            </div>

                        </article>
                    );
                })}

                {!visible.length && (
                    <p>No matching runs in the recent history.</p>
                )}

            </details>

        </section>
    );
}

