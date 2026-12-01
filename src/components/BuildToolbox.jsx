import {useEffect, useRef, useState} from "react";
import {
    Play, RotateCcw, Square, Package,
    Database, FileCode2, ExternalLink,
    RefreshCw, Hammer
} from "lucide-react";

import {supabase} from "../lib/supabase.js";
import "./build-toolbox.css";

const active = new Set([
    "queued","in_progress","pending",
    "requested","waiting"
]);

const failures = new Set([
    "failure","timed_out","startup_failure"
]);

function bytes(value) {

    if (!Number.isFinite(value)) return "Unavailable";
    if (value === 0) return "0 B";

    const units = ["B","KB","MB","GB","TB"];

    const index = Math.min(
        units.length-1,
        Math.floor(Math.log(value)/Math.log(1024))
    );

    return (value / 1024 ** index).toFixed(1) +
        " " + units[index];
}

function date(value) {

    if (!value || !Number.isFinite(Date.parse(value))) {
        return "Unavailable";
    }

    return new Date(value).toLocaleString("en-ZA",{
        timeZone: "Africa/Johannesburg",
        dateStyle: "medium",
        timeStyle: "short"
    });
}

export default function BuildToolbox({repo,onChanged}) {

    const [data,setData] = useState(null);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const [message,setMessage] = useState("");

    const lock = useRef(false);
    const mounted = useRef(false);

    async function call(buildAction,runId) {

        const {data,error} = await supabase.functions.invoke(
            "developer-catalog",
            {
                body: {
                    view: "build-systems",
                    repo,
                    buildAction,
                    runId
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

    async function refresh() {

        if (lock.current) return;

        lock.current = true;
        setBusy(true);
        setError("");

        try {

            const result = await call("inspect");

            if (!Array.isArray(result?.runs)) {
                throw Error("Deploy the updated build backend first.");
            }

            if (mounted.current) setData(result);

        } catch(error) {

            if (mounted.current) setError(error.message);

        } finally {

            lock.current = false;

            if (mounted.current) setBusy(false);
        }
    }

    useEffect(() => {

        mounted.current = true;

        void refresh();

        const timer = setInterval(() => {

            if (!document.hidden && navigator.onLine) {
                void refresh();
            }

        },60000);

        return () => {

            mounted.current = false;
            clearInterval(timer);
        };

    },[repo]);

    async function execute(action,id) {

        if (lock.current || !data?.canExecute) return;

        const prompts = {
            start: "Start a build of the default branch?",
            retry: "Retry the failed build jobs?",
            cancel: "Request cancellation of this build?"
        };

        if (!window.confirm(prompts[action])) return;

        lock.current = true;
        setBusy(true);
        setError("");
        setMessage("");

        try {

            const result = await call(action,id);

            if (mounted.current) {

                setMessage(result.message);

                onChanged?.();
            }

        } catch(error) {

            if (mounted.current) setError(error.message);

        } finally {

            lock.current = false;

            if (mounted.current) {

                setBusy(false);

                void refresh();
            }
        }
    }

    const running = data?.runs?.some(
        run => active.has(run.status)
    );

    return (

        <section className="td-build-toolbox">

            <header>

                <Hammer size={21}/>

                <div>

                    <h3>Build toolbox</h3>

                    <small>{repo}</small>

                </div>

                <button
                    type="button"
                    disabled={busy}
                    onClick={refresh}
                    aria-label="Refresh build toolbox"
                >
                    <RefreshCw size={16}/>
                </button>

            </header>

            {busy && <p role="status">Contacting GitHub…</p>}

            {error && <p role="alert">{error}</p>}

            {message && <p role="status">{message}</p>}

            <div className="td-build-execute">

                <div>

                    <strong>Build application</strong>

                    <p>
                        Compile, test and package
                        {" "}{data?.branch || "the default branch"}.
                        No deployment.
                    </p>

                </div>

                <button
                    type="button"
                    className="td-build-start"
                    disabled={
                        busy ||
                        running ||
                        !data?.canExecute
                    }
                    onClick={() => execute("start")}
                >
                    <Play size={16}/>
                    {running ? "Build active" : "Start build"}
                </button>

            </div>

            {data && !data.workflowAvailable && (

                <p>
                    {data.errors?.workflow === 404
                        ? "The dedicated workflow is not on GitHub yet."
                        : "The dedicated workflow is inactive or unavailable."}
                </p>

            )}

            {data?.workflowAvailable && !data.canExecute && (

                <p>
                    Monitoring is available. Build execution requires
                    an authorized administrator and an enabled repository.
                </p>

            )}

            {data?.errors?.runs && (

                <p role="alert">Could not retrieve manual build runs.</p>

            )}

            {data?.runs?.map(run => (

                <article key={run.id} className="td-build-record">

                    <div>

                        <strong>Build #{run.number}</strong>

                        <small>
                            {run.commit} · Attempt {run.attempt}
                        </small>

                        <small>{date(run.createdAt)} SAST</small>

                    </div>

                    <span
                        className="td-build-state"
                        data-state={run.status}
                    >
                        {run.status.replaceAll("_"," ")}
                    </span>

                    <div className="td-build-record-actions">

                        {failures.has(run.status) && (

                            <button
                                disabled={busy || !data.canExecute}
                                onClick={() => execute("retry",run.id)}
                            >
                                <RotateCcw size={14}/>
                                Retry
                            </button>

                        )}

                        {active.has(run.status) && (

                            <button
                                disabled={busy || !data.canExecute}
                                onClick={() => execute("cancel",run.id)}
                            >
                                <Square size={14}/>
                                Cancel
                            </button>

                        )}

                        <a href={run.url}
                            target="_blank"
                            rel="noreferrer">
                            Logs <ExternalLink size={13}/>
                        </a>

                    </div>

                </article>

            ))}

            <details>

                <summary>

                    <Package size={18}/>

                    Build artifacts

                    <small>
                        {data?.artifacts?.length ?? "—"}
                    </small>

                </summary>

                {data?.errors?.artifacts ? (

                    <p>Artifact information unavailable.</p>

                ) : (

                    <>

                        <p>
                            Showing {data?.artifacts?.length ?? 0}
                            {" "}of {data?.artifactTotal ?? "—"}
                            {" "}reported artifacts.
                        </p>

                        {data?.artifacts?.map(artifact => (

                            <article
                                key={artifact.id}
                                className="td-build-output"
                            >

                                <strong>{artifact.name}</strong>

                                <small>
                                    {bytes(artifact.size)}
                                    {" · "}
                                    {artifact.expired
                                        ? "Expired"
                                        : "Expires " + date(artifact.expiresAt)}
                                </small>

                                {artifact.digest && (

                                    <code>{artifact.digest}</code>

                                )}

                                {!artifact.expired && artifact.url && (

                                    <a
                                        href={artifact.url}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        Open artifact downloads
                                        <ExternalLink size={13}/>
                                    </a>

                                )}

                            </article>

                        ))}

                    </>

                )}

            </details>

            <details>

                <summary>

                    <Database size={18}/>
                    Build cache

                </summary>

                {data?.cache ? (

                    <div className="td-build-cache-grid">

                        <div>
                            <strong>{bytes(data.cache.bytes)}</strong>
                            <small>Cache storage</small>
                        </div>

                        <div>
                            <strong>{data.cache.count ?? "—"}</strong>
                            <small>Active caches</small>
                        </div>

                    </div>

                ) : (

                    <p>Cache information unavailable.</p>

                )}

                <p>
                    Dependency caches reduce repeated installation
                    time. Cache hits and misses are reported
                    in the GitHub job logs.
                </p>

            </details>

            <details>

                <summary>

                    <FileCode2 size={18}/>
                    Build configuration &amp; dependencies

                </summary>

                {data?.errors?.configuration ? (

                    <p>Repository configuration unavailable.</p>

                ) : (

                    <>

                        {data?.configuration?.map(file => (

                            <article
                                key={file.name}
                                className="td-build-output"
                            >

                                <strong>{file.name}</strong>

                                <small>{file.type}</small>

                                <a
                                    href={file.url}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    Inspect file
                                    <ExternalLink size={13}/>
                                </a>

                            </article>

                        ))}

                        {data && !data.configuration.length && (
                            <p>No recognized root-level build files.</p>
                        )}

                    </>

                )}

            </details>

        </section>
    );
}
