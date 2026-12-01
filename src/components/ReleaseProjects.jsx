import {useEffect,useState} from "react";

import {
    Github, Server, Layers, RefreshCw,
    ChevronDown, ChevronUp, ArrowUpRight,
    GitBranch, CheckCircle2, XCircle, Clock3
} from "lucide-react";

import {supabase} from "../lib/supabase.js";
import "./company-deployments.css";

const when = value =>

    value && Number.isFinite(new Date(value).getTime())

        ? new Date(value).toLocaleString("en-ZA",{
            timeZone:"Africa/Johannesburg",
            dateStyle:"medium",
            timeStyle:"short"
        })

        : "Date unavailable";

function tone(value) {

    const state = String(value || "").toLowerCase();

    if (["live","ready","success"].includes(state)) {
        return "success";
    }

    if (/fail|error/.test(state)) {
        return "failed";
    }

    if (/progress|building|queued|pending|created|initializing/.test(state)) {
        return "active";
    }

    return "neutral";
}

function Status({value}) {

    const type = tone(value);

    const Icon =
        type === "success" ? CheckCircle2 :
        type === "failed" ? XCircle :
        Clock3;

    return (

        <span
            className="td-cdp-status"
            data-tone={type}
        >

            <Icon size={13}/>

            {String(value || "Unknown")
                .replaceAll("_"," ")}

        </span>
    );
}

function DeploymentRow({item}) {

    return (

        <article className="td-cdp-deployment">

            <GitBranch size={17}/>

            <div className="td-cdp-copy">

                <strong>

                    {item.label ||
                     item.commit?.slice(0,8) ||
                     "Deployment"}

                </strong>

                <small>

                    {item.commit?.slice(0,8) || "No commit"}
                    {" · "}
                    {when(item.at)}

                </small>

                {item.url && (

                    <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                    >

                        Open deployment
                        <ArrowUpRight size={13}/>

                    </a>

                )}

            </div>

            <Status value={item.state}/>

        </article>
    );
}

function Provider({
    name,
    provider,
    deploys = [],
    error,
    dashboard,
    github = false
}) {

    const [expanded,setExpanded] = useState(false);

    const Icon = github ? Github : Server;

    return (

        <section className="td-cdp-provider">

            <div className="td-cdp-provider-heading">

                <span className="td-cdp-provider-icon">

                    <Icon size={19}/>

                </span>

                <div className="td-cdp-copy">

                    <strong>{provider}</strong>

                    {name && <small>{name}</small>}

                </div>

                {!error && deploys.length > 0 && (

                    <Status value={deploys[0].state}/>

                )}

            </div>

            {dashboard && (

                <a
                    href={dashboard}
                    target="_blank"
                    rel="noopener noreferrer"
                >

                    Manage in {provider}
                    <ArrowUpRight size={13}/>

                </a>

            )}

            {error ? (

                <p role="alert">{error}</p>

            ) : deploys.length ? (

                <>

                    {!github && (

                        <DeploymentRow item={deploys[0]}/>

                    )}

                    <button
                        type="button"
                        className="td-cdp-history-button"
                        aria-expanded={expanded}
                        onClick={()=>setExpanded(value=>!value)}
                    >

                        <span>

                            {github
                                ? "Reported deployments"
                                : "Deployment history"}

                            {" "}({deploys.length})

                        </span>

                        {expanded
                            ? <ChevronUp size={17}/>
                            : <ChevronDown size={17}/>}

                    </button>

                    {expanded && (

                        <div className="td-cdp-history">

                            {deploys.slice(github ? 0 : 1)
                                .map(item=>(

                                    <DeploymentRow
                                        key={item.id}
                                        item={item}
                                    />

                                ))}

                            {!github && deploys.length===1 && (

                                <p>No additional recent deployments.</p>

                            )}

                        </div>

                    )}

                </>

            ) : (

                <p>No deployments reported by this provider.</p>

            )}

        </section>
    );
}

export default function ReleaseProjects({refresh}) {

    const [page,setPage] = useState(1);
    const [revision,setRevision] = useState(0);
    const [state,setState] = useState({loading:true});

    useEffect(()=>{

        const abort = new AbortController();

        setState(previous=>({

            ...(previous.data?.page===page
                ? previous : {}),

            loading:true,
            error:null

        }));

        async function load() {

            try {

                const {data,error} =
                    await supabase.functions.invoke(
                        "release-projects",
                        {
                            body:{page},
                            signal:abort.signal
                        }
                    );

                if (error) {

                    const detail = await error.context
                        ?.json?.().catch(()=>null);

                    throw Error(
                        detail?.error || error.message
                    );
                }

                if (!Array.isArray(data?.projects)) {
                    throw Error("Invalid project response.");
                }

                if (!abort.signal.aborted) {
                    setState({data});
                }

            } catch(error) {

                if (!abort.signal.aborted) {

                    setState(previous=>({

                        ...previous,
                        loading:false,
                        error:error.message

                    }));
                }
            }
        }

        void load();

        return ()=>abort.abort();

    },[page,refresh,revision]);

    const {data,error,loading} = state;

    const projects = data?.projects || [];

    const hosts = projects.flatMap(
        project=>project.hosts || []
    );

    return (

        <section
            className="td-company-deployments"
            aria-label="Company project deployments"
        >

            <header className="td-cdp-heading">

                <Layers size={24}/>

                <div className="td-cdp-copy">

                    <h3>Company deployments</h3>

                    <p>Repository and hosting overview</p>

                </div>

                <button
                    type="button"
                    disabled={loading}
                    onClick={()=>setRevision(n=>n+1)}
                    aria-label="Refresh company deployments"
                >

                    <RefreshCw
                        size={17}
                        className={loading?"td-cdp-spin":""}
                    />

                </button>

            </header>

            <div className="td-cdp-metrics">

                {[
                    ["Repositories",data?.total],
                    ["Render on this page",
                        data ? hosts.filter(
                            h=>h.provider==="Render"
                        ).length : null],
                    ["Vercel on this page",
                        data ? hosts.filter(
                            h=>h.provider==="Vercel"
                        ).length : null]
                ].map(([label,value])=>(

                    <div key={label}>

                        <strong>{value ?? "—"}</strong>

                        <small>{label}</small>

                    </div>

                ))}

            </div>

            {loading && (

                <p role="status">
                    Loading company deployments…
                </p>

            )}

            {error && (

                <p role="alert">{error}</p>

            )}

            {data?.notes?.length > 0 && (

                <div className="td-cdp-notes">

                    {data.notes.map(note=>(
                        <small key={note}>{note}</small>
                    ))}

                </div>

            )}

            <div className="td-cdp-project-grid">

                {projects.map(project=>(

                    <article
                        className="td-cdp-project"
                        key={project.slug}
                    >

                        <header className="td-cdp-project-header">

                            <Github size={23}/>

                            <div className="td-cdp-copy">

                                <strong>{project.name}</strong>

                                <small>{project.slug}</small>

                            </div>

                            <a
                                href={"https://github.com/"+project.slug}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={"Open "+project.name}
                            >

                                <ArrowUpRight size={19}/>

                            </a>

                        </header>

                        <div className="td-cdp-project-body">

                            {!project.hosts.length && (

                                <p>
                                    No directly connected hosting
                                    service found.
                                </p>

                            )}

                            {project.hosts.map(host=>(

                                <Provider
                                    key={host.provider+":"+host.id}
                                    {...host}
                                />

                            ))}

                            <Provider
                                provider="GitHub"
                                github
                                deploys={project.github?.deploys || []}
                                error={project.github?.error}
                            />

                        </div>

                    </article>

                ))}

            </div>

            {data && !projects.length && !loading && (

                <p>No accessible company repositories found.</p>

            )}

            {data?.totalPages > 1 && (

                <nav
                    className="td-cdp-pagination"
                    aria-label="Project pages"
                >

                    <button
                        disabled={loading || data.page<=1}
                        onClick={()=>setPage(data.page-1)}
                    >
                        Previous
                    </button>

                    <small>
                        Page {data.page} of {data.totalPages}
                    </small>

                    <button
                        disabled={
                            loading ||
                            data.page>=data.totalPages
                        }
                        onClick={()=>setPage(data.page+1)}
                    >
                        Next
                    </button>

                </nav>

            )}

        </section>
    );
}
