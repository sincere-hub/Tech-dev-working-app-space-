import {useEffect,useRef,useState} from "react";

import {
    Rocket, RefreshCw, RotateCcw, Square,
    Server, GitBranch, History, ShieldCheck,
    CheckCircle2, XCircle, Clock3, ArrowUpRight
} from "lucide-react";

import {supabase} from "../lib/supabase.js";

import ReleaseProjects from "./ReleaseProjects.jsx";

import "./release-workspace.css";

const definitions = {

    testing_workspace: {
        name:"Automatic Testing",
        description:"Pause automated quality and security assessments."
    },

    code_review_workspace: {
        name:"Code Review & Code Search",
        description:"Pause repository review and source discovery."
    },

    build_systems_workspace: {
        name:"Build Systems",
        description:"Pause build inspection and execution."
    },

    cicd_workspace: {
        name:"CI/CD Pipelines",
        description:"Pause pipeline monitoring and controls."
    }
};

const date = value => {

    if (!value || !Number.isFinite(Date.parse(value))) {
        return "—";
    }

    return new Date(value).toLocaleString("en-ZA",{

        timeZone:"Africa/Johannesburg",
        dateStyle:"medium",
        timeStyle:"short"

    });
};

export function ReleaseFeatureGate({
    flagKey,
    children
}) {

    const [state,setState] = useState({
        loading:true
    });

    useEffect(()=>{

        let mounted = true;

        async function load() {

            try {

                const {data,error} = await supabase.rpc(
                    "td_release_feature_enabled",
                    {p_key:flagKey}
                );

                if (error) throw error;

                if (mounted) {
                    setState({
                        enabled:data===true
                    });
                }

            } catch {

                if (mounted) {
                    setState({
                        error:"Feature availability could not be verified."
                    });
                }
            }
        }

        void load();

        const timer = setInterval(load,30000);

        return ()=>{

            mounted = false;
            clearInterval(timer);

        };

    },[flagKey]);

    if (state.enabled === true) return children;

    return (

        <section className="td-release-paused">

            <ShieldCheck size={34}/>

            <h2>{definitions[flagKey]?.name || "Workspace"}</h2>

            <p>

                {state.loading

                    ? "Checking feature availability…"

                    : state.error ||
                        "This feature has been temporarily paused by an administrator."}

            </p>

        </section>
    );
}

export function TestingFeatureGate({children}) {

    return (

        <ReleaseFeatureGate flagKey="testing_workspace">

            {children}

        </ReleaseFeatureGate>
    );
}

async function releaseRequest(action="inspect",extra={}) {

    const {data,error} = await supabase.functions.invoke(
        "release-status",
        {
            body:{action,...extra}
        }
    );

    if (error) {

        const detail = await error.context
            ?.json?.().catch(()=>null);

        throw Error(detail?.error || error.message);
    }

    return data;
}

export default function ReleaseWorkspace() {

    const [status,setStatus] = useState({});
    const [flags,setFlags] = useState([]);
    const [history,setHistory] = useState([]);

    const [loading,setLoading] = useState(true);
    const [busy,setBusy] = useState(false);

    const [error,setError] = useState("");
    const [flagError,setFlagError] = useState("");
    const [message,setMessage] = useState("");

    const [refresh,setRefresh] = useState(0);
    const [filter,setFilter] = useState("all");
    const [projectsOpen,setProjectsOpen] = useState(false);

    const lock = useRef(false);

    async function loadFlags() {

        try {

            const [result,audit] = await Promise.all([

                supabase.from("td_release_flags")
                    .select("key,enabled,updated_at")
                    .order("key"),

                supabase.from("td_release_flag_history")
                    .select("*")
                    .order("changed_at",{ascending:false})
                    .limit(30)

            ]);

            if (result.error) throw result.error;

            setFlags(result.data || []);

            if (audit.error) throw audit.error;

            setHistory(audit.data || []);
            setFlagError("");

        } catch(error) {

            setFlagError(error.message);
        }
    }

    async function load() {

        if (lock.current) return;

        lock.current = true;

        setLoading(true);
        setError("");

        try {

            await Promise.all([

                releaseRequest().then(setStatus)
                    .catch(error=>setError(error.message)),

                loadFlags()

            ]);

        } finally {

            lock.current = false;
            setLoading(false);
        }
    }

    useEffect(()=>{

        void load();

        const timer = setInterval(()=>{

            if (!document.hidden && navigator.onLine) {
                void load();
            }

        },30000);

        return ()=>clearInterval(timer);

    },[]);

    async function toggleFlag(flag) {

        if (lock.current || busy) return;

        const enabled = !flag.enabled;

        if (!window.confirm(
            (enabled?"Enable ":"Pause ") +
            definitions[flag.key].name + "?"
        )) return;

        lock.current = true;
        setBusy(true);
        setMessage("");
        setFlagError("");

        try {

            const {data,error} = await supabase

                .from("td_release_flags")

                .update({enabled})

                .eq("key",flag.key)

                .eq("updated_at",flag.updated_at)

                .select("key,enabled,updated_at")

                .single();

            if (error || !data) {

                throw Error(
                    "Flag update not confirmed. Refresh before retrying."
                );
            }

            await loadFlags();

            setMessage(
                definitions[flag.key].name +
                (enabled?" enabled.":" paused.")
            );

        } catch(error) {

            setFlagError(error.message);

        } finally {

            lock.current = false;
            setBusy(false);
        }
    }

    async function execute(action,row,clearCache=false) {

        if (
            lock.current ||
            busy ||
            !status.controlEnabled
        ) return;

        const prompts = {

            rollback:
                "Restore this previous production deployment? Database changes will not be reverted.",

            redeploy:
                "Rebuild the currently live commit?",

            cancel:
                "Cancel this deployment?"

        };

        if (!window.confirm(prompts[action])) return;

        lock.current = true;
        setBusy(true);
        setError("");
        setMessage("");

        try {

            const result = await releaseRequest(action,{

                deployId:row.id,
                expectedLive:status.liveId,
                clearCache

            });

            setMessage(result.message);

        } catch(error) {

            setError(error.message);

        } finally {

            lock.current = false;
            setBusy(false);

            void load();
        }
    }

    const deploys = status.deploys || [];

    const live = deploys.find(
        item=>item.status==="live"
    );

    const eligible = status.controlEnabled &&
        status.automaticOff &&
        !status.activeCount &&
        !busy &&
        !loading &&
        !error;

    const visible = deploys.filter(item=>

        filter==="all" ||
        item.status===filter

    );

    return (

        <section className="td-release-workspace">

            <header className="td-release-header">

                <Rocket size={28}/>

                <div>

                    <h2>Release Control</h2>

                    <p>Deployment, rollback & feature flags</p>

                </div>

                <button
                    type="button"
                    disabled={loading || busy}
                    onClick={()=>{

                        setRefresh(n=>n+1);
                        void load();

                    }}
                >

                    <RefreshCw
                        size={17}
                        className={
                            loading?"td-release-spin":""
                        }
                    />

                    Refresh

                </button>

            </header>

            {message && (

                <p role="status">{message}</p>

            )}

            <section className="td-release-panel">

                <h3><Server size={19}/> Production service</h3>

                {loading && (
                    <p role="status">Retrieving release status…</p>
                )}

                {error && (
                    <p role="alert">{error}</p>
                )}

                {status.connected && <>

                    <div className="td-release-production">

                        <div>

                            <strong>{status.service}</strong>

                            <small>

                                Render · {status.branch || "Branch unavailable"}

                            </small>

                        </div>

                        <span data-state={live?"live":"unknown"}>

                            {live?"Live":"Live status unavailable"}

                        </span>

                    </div>

                    <div className="td-release-metrics">

                        <div>

                            <small>Live commit</small>

                            <strong>
                                {live?.commit?.slice(0,8) || "—"}
                            </strong>

                        </div>

                        <div>

                            <small>Recent deployments</small>

                            <strong>{deploys.length}</strong>

                        </div>

                        <div>

                            <small>Potentially active</small>

                            <strong>{status.activeCount ?? "—"}</strong>

                        </div>

                        <div>

                            <small>Automatic deployment</small>

                            <strong>

                                {status.automaticOff?"Off":"On / Unknown"}

                            </strong>

                        </div>

                    </div>

                    {!status.controlEnabled && (

                        <p>
                            Monitoring mode. Production controls
                            have not been enabled on the server.
                        </p>

                    )}

                    {!status.automaticOff && (

                        <p>
                            Automatic deployment must be disabled
                            before controlled redeployment or rollback.
                        </p>

                    )}

                    {live && (

                        <div className="td-release-actions">

                            <button

                                className="td-release-primary"

                                disabled={!eligible}

                                onClick={()=>execute("redeploy",live)}

                            >

                                <Rocket size={16}/>
                                Redeploy live commit

                            </button>

                            <button

                                disabled={!eligible}

                                onClick={()=>execute("redeploy",live,true)}

                            >

                                <RefreshCw size={16}/>
                                Clear cache & redeploy

                            </button>

                        </div>

                    )}

                    <a href={status.dashboardUrl}
                        target="_blank"
                        rel="noreferrer">

                        Open Render dashboard

                        <ArrowUpRight size={14}/>

                    </a>

                </>}

            </section>

            <section className="td-release-panel">

                <div className="td-release-row">

                    <h3><History size={19}/> Deployment history</h3>

                    <select
                        value={filter}
                        onChange={e=>setFilter(e.target.value)}
                    >

                        <option value="all">All deployments</option>

                        {[...new Set(deploys.map(row=>row.status))]
                            .map(value=>(

                                <option key={value} value={value}>

                                    {value.replaceAll("_"," ")}

                                </option>

                            ))}

                    </select>

                </div>

                {visible.map(row=>(

                    <article

                        key={row.id}

                        className="td-release-deployment"

                    >

                        <div className="td-release-row">

                            <GitBranch size={20}/>

                            <div className="td-release-copy">

                                <strong>

                                    {row.message || row.commit?.slice(0,8) || row.id}

                                </strong>

                                <small>

                                    {row.commit?.slice(0,8)}
                                    {" · "}{date(row.createdAt)}

                                </small>

                                <small>{row.id}</small>

                            </div>

                            <span data-state={row.status}>

                                {row.status.replaceAll("_"," ")}

                            </span>

                        </div>

                        {row.rollbackAvailable && (

                            <button

                                className="td-release-danger"

                                disabled={!eligible}

                                onClick={()=>execute("rollback",row)}

                            >

                                <RotateCcw size={16}/>
                                Roll back

                            </button>

                        )}

                        {row.cancellable && (

                            <button

                                className="td-release-danger"

                                disabled={
                                    !status.controlEnabled ||
                                    busy ||
                                    loading ||
                                    Boolean(error)
                                }

                                onClick={()=>execute("cancel",row)}

                            >

                                <Square size={15}/>
                                Cancel deployment

                            </button>

                        )}

                    </article>

                ))}

                {!visible.length && !loading && (

                    <p>No matching deployments available.</p>

                )}

            </section>

            <details

                className="td-release-panel"

                onToggle={event=>
                    setProjectsOpen(event.currentTarget.open)
                }

            >

                <summary>All company project deployments</summary>

                {projectsOpen && (

                    <ReleaseProjects refresh={refresh}/>

                )}

            </details>

            <section className="td-release-panel">

                <h3><ShieldCheck size={19}/> Feature flags</h3>

                <p>

                    Enable or pause application features
                    without deleting their data.

                </p>

                {flagError && (

                    <p role="alert">{flagError}</p>

                )}

                {flags.filter(flag=>definitions[flag.key])
                    .map(flag=>(

                        <article

                            className="td-release-flag"

                            key={flag.key}

                        >

                            <div className="td-release-copy">

                                <strong>

                                    {definitions[flag.key].name}

                                </strong>

                                <small>

                                    {definitions[flag.key].description}

                                </small>

                                <small>

                                    Updated {date(flag.updated_at)}

                                </small>

                            </div>

                            <div className="td-release-toggle-group">

                                <small>{flag.enabled?"Enabled":"Paused"}</small>

                                <button

                                    type="button"

                                    role="switch"

                                    aria-checked={flag.enabled}

                                    aria-label={definitions[flag.key].name}

                                    className="td-release-toggle"

                                    disabled={busy || loading}

                                    onClick={()=>toggleFlag(flag)}

                                >

                                    <span/>

                                </button>

                            </div>

                        </article>

                    ))}

            </section>

            <details className="td-release-panel">

                <summary>Feature flag change history</summary>

                {!history.length && (
                    <p>No flag changes recorded.</p>
                )}

                {history.map(row=>(

                    <article

                        key={row.id}

                        className="td-release-deployment"

                    >

                        <strong>

                            {definitions[row.flag_key]?.name || row.flag_key}

                        </strong>

                        <small>

                            {row.previous_value?"Enabled":"Paused"}

                            {" → "}

                            {row.new_value?"Enabled":"Paused"}

                        </small>

                        <small>{date(row.changed_at)}</small>

                        <small>Changed by: {row.changed_by || "System"}</small>

                    </article>

                ))}

            </details>

        </section>
    );
}
