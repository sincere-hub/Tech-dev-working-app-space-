import PersonalIdpCatalog from "./PersonalIdpCatalog.jsx";
import { Rocket } from "lucide-react";

import {useEffect, useRef, useState} from "react";
import {
    Cloud, Server, Github, Plus,
    RefreshCw, ExternalLink, Trash2,
    ShieldCheck, LogOut
} from "lucide-react";

import {supabase} from "../lib/supabase.js";
import "./personal-idp.css";

export default function PersonalIdp() {

    const [key, setKey] = useState("");
    /* TD_AUTO_WORKSPACE_PICKER_V1 */

    const [owner, setOwner] = useState("");

    const [workspaces, setWorkspaces] = useState([]);
    const [githubToken, setGithubToken] = useState("");

    const [connected, setConnected] = useState("");
    const [rows, setRows] = useState([]);

    const [history, setHistory] = useState({});
    const [runtime, setRuntime] = useState("static");

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const locked = useRef(false);

    async function call(action, extra = {}) {

        const {data, error} = await supabase.functions.invoke(
            "idp-personal",
            {
                body: {
                    action,
                    provider: "render",

                    ...(action !== "list" ? {
                        key,
                        owner,
                        githubToken
                    } : {}),

                    ...extra
                }
            }
        );

        if (error) {

            const detail = await error.context
                ?.json?.().catch(() => null);

            throw Error(detail?.error || error.message);
        }

        return data;
    }

    async function refresh() {

        const records = await call("list");

        setRows(Array.isArray(records) ? records : []);
    }

    useEffect(() => {

        let alive = true;

        supabase.functions.invoke("idp-personal", {
            body: {action: "list"}
        }).then(({data,error}) => {

            if (!alive) return;

            if (error) {
                setError("Could not load personal environments.");
            } else {
                setRows(data || []);
            }
        });

        return () => {
            alive = false;
        };

    }, []);

    async function run(action) {

        if (locked.current) return;

        locked.current = true;
        setBusy(true);
        setError("");
        setMessage("");

        try {

            await action();

            await refresh();

        } catch (error) {

            setError(error.message);

            try {
                await refresh();
            } catch {}

        } finally {

            locked.current = false;
            setBusy(false);
        }
    }

    async function connect(event) {

        event.preventDefault();

        await run(async () => {

            if (!key.trim()) {
                throw Error("Enter your Render API key.");
            }

            let selectedOwner = owner;

            if (!workspaces.length) {

                const result = await call(
                    "discover",
                    {
                        key: key.trim(),
                        owner: "",
                        githubToken: ""
                    }
                );

                const discovered = result.workspaces || [];

                setWorkspaces(discovered);

                if (!discovered.length) {

                    throw Error(
                        "No accessible Render workspaces were found."
                    );
                }

                if (discovered.length > 1) {

                    setMessage(
                        "Select your personal Render workspace."
                    );

                    return;
                }

                selectedOwner = discovered[0].id;

                setOwner(selectedOwner);
            }

            if (!selectedOwner) {

                throw Error(
                    "Select a workspace to continue."
                );
            }

            const result = await call("test", {
                owner: selectedOwner,
                key: key.trim(),
                githubToken: ""
            });

            setConnected(result.name || selectedOwner);

            setMessage(
                "Personal provider connected successfully."
            );
        });
    }

    async function register(event) {

        event.preventDefault();

        const form = event.currentTarget;

        const values = Object.fromEntries(
            new FormData(form)
        );

        await run(async () => {

            await call("register", {

                name: values.name,
                repository: values.repository,
                branch: values.branch,

                blueprint: {

                    runtime,
                    root: values.root,
                    build: values.build,
                    publish: values.publish,
                    start: values.start

                }
            });

            form.reset();

            setMessage("Project registered. Ready for provisioning.");
        });
    }

    useEffect(() => {

        if (!connected) return;

        const active = rows.filter(row =>

            row.owner_ref === owner &&

            ["building","provisioning","deleting"]
                .includes(row.status)
        );

        if (!active.length) return;

        const timer = setInterval(() => {

            if (
                locked.current ||
                document.hidden ||
                !navigator.onLine
            ) return;

            void run(async () => {

                for (const row of active.slice(0,5)) {

                    await call("status",{
                        id: row.id
                    });
                }
            });

        },20000);

        return () => clearInterval(timer);

    },[connected,owner,rows]);

    function disconnect() {

        setKey("");
        setGithubToken("");
        setOwner("");
        setWorkspaces([]);
        setConnected("");

        setMessage(
            "Provider disconnected. Existing environments remain available " +
            "in your registry."
        );
    }

    function operate(action, row) {

        if (action === "deploy" && !window.confirm(
            "Deploy the latest version of " + row.name + "?"
        )) return;

        if (action === "create" && !window.confirm(
            "Create this environment in your personal Render workspace? " +
            "Provider usage charges or account limits may apply."
        )) return;

        if (action === "delete" && !window.confirm(
            "Permanently delete this environment from Render?"
        )) return;

        void run(async () => {

            const result = await call(action, {
                id: row.id
            });

            setMessage(
                row.name + ": " + result.status
            );
        });
    }

    return (

        <section className="td-personal-idp">

            <div className="td-personal-heading">

                <div>

                    <h2>Personal workspace</h2>

                    <p>
                        Create and manage your own developer resources.
                        No per-environment administrator approval required.
                    </p>

                </div>

                <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(refresh)}
                >
                    <RefreshCw size={16}/>
                </button>

            </div>

            {error && <p role="alert">{error}</p>}

            {message && <p role="status">{message}</p>}

            <section className="td-personal-provider">

                <div className="td-personal-title">
                    <Cloud size={20}/>
                    <h3>Provider connection</h3>
                </div>

                {connected ? (

                    <div className="td-personal-connected">

                        <ShieldCheck size={19}/>

                        <span>{connected}</span>

                        <button
                            type="button"
                            disabled={busy}
                            onClick={disconnect}
                        >
                            <LogOut size={15}/>
                            Disconnect
                        </button>

                    </div>

                ) : (

                    <form onSubmit={connect}>

                        <label>
                            Provider
                            <select>
                                <option>Render</option>
                            </select>
                        </label>

                        

                        <label>
                            Personal API key
                            <input
                                required
                                type="password"
                                autoComplete="off"
                                value={key}
                                disabled={busy}
                                onChange={e => {

                                    setKey(e.target.value);

                                    setOwner("");
                                    setWorkspaces([]);
                                    setConnected("");
                                    setError("");
                                    setMessage("");
                                }}
                            />
                        </label>

                        {workspaces.length > 0 && (

                            <label className="td-personal-wide">

                                Discovered workspaces

                                <select
                                    value={owner}
                                    disabled={busy}
                                    required
                                    onChange={e =>
                                        setOwner(e.target.value)
                                    }
                                >

                                    <option value="">
                                        Select your personal workspace
                                    </option>

                                    {workspaces.map(workspace => (

                                        <option
                                            key={workspace.id}
                                            value={workspace.id}
                                        >
                                            {workspace.name}
                                        </option>

                                    ))}

                                </select>

                                <small>
                                    {workspaces.length}
                                    {" "}
                                    workspace(s) discovered.
                                    Use only infrastructure you are
                                    authorized to use.
                                </small>

                            </label>

                        )}


                        <a
                            href="https://dashboard.render.com/"
                            target="_blank"
                            rel="noreferrer"
                        >
                            Open Render dashboard
                        </a>

                        <button
                            type="submit"
                            disabled={
                                busy ||
                                !key.trim() ||
                                (
                                    workspaces.length > 0 &&
                                    !owner
                                )
                            }
                        >

                            {busy
                                ? "Connecting…"
                                : workspaces.length
                                    ? "Connect workspace"
                                    : "Discover workspaces"}

                        </button>

                    </form>

                )}

                <small>
                    Your workspace ID is detected automatically.
                    Credentials are held only in this open workspace,
                    not saved to local storage or the database.
                    Reconnect after leaving this workspace.
                </small>

            </section>

            {/* TD_AUTOMATIC_CATALOG_V2 */}

            <PersonalIdpCatalog
                call={call}
                run={run}
                busy={busy}
                connected={connected}
                owner={owner}
                token={githubToken}
                setToken={setGithubToken}
            />

            <details className="td-personal-panel">

                <summary>
                    <Plus size={19}/>
                    Advanced · manual project registration
                </summary>

                <form onSubmit={register}>

                    <label>
                        Project name
                        <input name="name" required maxLength={100}/>
                    </label>

                    <label>
                        GitHub repository
                        <input
                            name="repository"
                            type="url"
                            required
                            placeholder="https://github.com/username/project"
                        />
                    </label>

                    <label>
                        Personal GitHub token (private repositories only)
                        <input
                            type="password"
                            autoComplete="off"
                            value={githubToken}
                            onChange={e => setGithubToken(e.target.value)}
                        />
                    </label>

                    <label>
                        Branch
                        <input name="branch" defaultValue="main" required/>
                    </label>

                    <label>
                        Runtime
                        <select
                            value={runtime}
                            onChange={e => setRuntime(e.target.value)}
                        >
                            <option value="static">Static website</option>
                            <option value="node">Node.js web service / API</option>
                        </select>
                    </label>

                    <label>
                        Project root
                        <input name="root" placeholder="Repository root"/>
                    </label>

                    <label>
                        Build command
                        <input
                            name="build"
                            required
                            placeholder={
                                runtime === "static"
                                    ? "npm ci && npm run build"
                                    : "npm ci"
                            }
                        />
                    </label>

                    {runtime === "static" ? (

                        <label>
                            Publish directory
                            <input
                                name="publish"
                                required
                                defaultValue="dist"
                            />
                        </label>

                    ) : (

                        <label>
                            Start command
                            <input
                                name="start"
                                required
                                placeholder="npm start"
                            />
                        </label>

                    )}

                    <p className="td-personal-wide">
                        Use only repositories you are authorized to deploy.
                        Private repositories must also be connected to your
                        personal Render account.
                    </p>

                    <button
                        type="submit"
                        disabled={!connected || busy}
                    >
                        Register project
                    </button>

                </form>

            </details>

            <div className="td-personal-title">

                <Server size={19}/>

                <h3>My projects &amp; environments</h3>

            </div>

            {!rows.length && (

                <div className="td-personal-empty">

                    <Github size={30}/>

                    <strong>No personal projects yet</strong>

                    <p>
                        Connect a provider and register your first repository.
                    </p>

                </div>

            )}

            {rows.map(row => {

                const available =
                    Boolean(connected) &&
                    owner === row.owner_ref &&
                    !busy;

                return (

                    <article
                        key={row.id}
                        className="td-personal-environment"
                    >

                        <div className="td-personal-title">

                            <Server size={19}/>

                            <h3>{row.name}</h3>

                            <span
                                className="td-personal-status"
                                data-status={row.status}
                            >
                                {row.status}
                            </span>

                        </div>

                        <small>
                            Render · {row.blueprint.runtime}
                            {" · "}{row.branch}
                        </small>

                        <a
                            href={row.repository}
                            target="_blank"
                            rel="noreferrer"
                        >
                            <Github size={15}/>
                            Repository
                        </a>

                        {row.last_error && (
                            <p role="alert">{row.last_error}</p>
                        )}

                        <div className="td-personal-actions">

            {["ready","failed","unknown"].includes(row.status) && (

                <button
                    type="button"
                    disabled={!available}
                    onClick={() => operate("deploy",row)}
                >
                    <Rocket size={16}/>
                    Deploy latest version
                </button>

            )}

            {row.external_id && row.status !== "deleted" && (

                <button
                    type="button"
                    disabled={!available}
                    onClick={() => run(async () => {

                        const records = await call("history",{
                            id: row.id
                        });

                        setHistory(previous => ({
                            ...previous,
                            [row.id]: records
                        }));
                    })}
                >

                    Deployment history

                </button>

            )}

                            {row.status === "registered" && (

                                <button
                                    disabled={!available}
                                    onClick={() => operate("create",row)}
                                >
                                    <Plus size={16}/>
                                    Deploy project
                                </button>

                            )}

                            {!["registered","deleted"]
                                .includes(row.status) && (

                                <button
                                    disabled={!available}
                                    onClick={() => operate("status",row)}
                                >
                                    <RefreshCw size={15}/>
                                    Refresh status
                                </button>

                            )}

                            {row.status === "ready" &&
                                row.url?.startsWith("https://") && (

                                <a
                                    href={row.url}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    <ExternalLink size={15}/>
                                    Open environment
                                </a>

                            )}

                            {["ready","building","failed","unknown"]
                                .includes(row.status) && (

                                <button
                                    className="td-personal-delete"
                                    disabled={!available}
                                    onClick={() => operate("delete",row)}
                                >
                                    <Trash2 size={15}/>
                                    Delete
                                </button>

                            )}

                        </div>

{history[row.id] && (

            <div className="td-deployment-history">

                <strong>Recent deployments</strong>

                {!history[row.id].length && (
                    <p>No deployments returned by provider.</p>
                )}

                {history[row.id].map(deployment => (

                    <div
                        className="td-deployment-record"
                        key={deployment.id}
                    >

                        <span>{deployment.status}</span>

                        <small>

                            {deployment.commit?.slice(0,7) || "Manual"}

                            {" · "}

                            {new Date(
                                deployment.created_at
                            ).toLocaleString("en-ZA", {
                                timeZone: "Africa/Johannesburg"
                            })}

                        </small>

                    </div>

                ))}

            </div>

        )}

                            </article>

                );
            })}

            {busy && <p role="status">Contacting provider…</p>}

        </section>

    );
}

