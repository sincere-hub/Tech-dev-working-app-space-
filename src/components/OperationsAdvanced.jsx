import {useEffect,useState} from "react";

import {
    Activity, Database, Cpu, MemoryStick,
    FileText, BellRing, RefreshCw, ShieldAlert
} from "lucide-react";

import {supabase} from "../lib/supabase.js";

const date = value => value
    ? new Date(value).toLocaleString("en-ZA",{
        timeZone:"Africa/Johannesburg"
    }) : "—";

const fields = [

    ["timeline","Incident timeline"],

    ["impact","Business and user impact"],

    ["root_cause","Root cause"],

    ["resolution","Resolution"],

    ["prevention","Corrective and preventive actions"]
];

function Postmortem({incident,saved,onSaved}) {

    const [busy,setBusy] = useState(false);
    const [message,setMessage] = useState("");

    async function submit(event) {

        event.preventDefault();

        if (busy) return;

        setBusy(true);
        setMessage("");

        const form = new FormData(event.currentTarget);

        try {

            const {error} = await supabase.rpc(
                "td_ops_save_postmortem",
                {
                    p_kind:incident.kind,

                    p_id:incident.id,

                    p_impact:form.get("impact"),

                    p_root_cause:form.get("root_cause"),

                    p_resolution:form.get("resolution"),

                    p_prevention:form.get("prevention"),

                    p_timeline:form.get("timeline")
                }
            );

            if (error) throw error;

            setMessage("Postmortem saved.");
            onSaved();

        } catch(error) {

            setMessage(error.message);

        } finally {

            setBusy(false);
        }
    }

    return (

        <details className="td-oad-record">

            <summary>

                {incident.title}

                {" · "}{saved?"Report saved":"Report required"}

            </summary>

            <small>Recovered / resolved incident</small>

            <form onSubmit={submit}>

                {fields.map(([key,label])=>(

                    <label key={key}>

                        <span>{label}</span>

                        <textarea

                            name={key}

                            required={key!=="timeline"}

                            defaultValue={saved?.[key] || ""}

                            maxLength={5000}

                            rows={4}

                        />

                    </label>

                ))}

                <button disabled={busy}>

                    <FileText size={16}/>

                    {busy?"Saving…":"Save postmortem"}

                </button>

                {message && <p role="status">{message}</p>}

            </form>

        </details>
    );
}

function Metric({label,value,icon:Icon}) {

    return (

        <article className="td-oad-metric">

            <Icon size={20}/>

            <strong>{value ?? "—"}</strong>

            <small>{label}</small>

        </article>
    );
}

function Usage({metric,icon:Icon}) {

    const available =
        metric?.status==="available" &&
        Number.isFinite(metric.value);

    const value = available ? metric.value : 0;

    return (

        <article className="td-oad-metric">

            <Icon size={21}/>

            <small>{metric?.label || "Resource usage"}</small>

            <strong>

                {available
                    ? value.toFixed(1)+"%"
                    : metric?.status==="not_connected"
                        ? "Not connected"
                        : "Unavailable"}

            </strong>

            {available && (

                <div
                    className="td-oad-usage"
                    role="meter"
                    aria-label={metric.label}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={value}
                >

                    <span style={{width:value+"%"}}/>

                </div>

            )}

        </article>
    );
}

export default function OperationsAdvanced({incidents=[]}) {

    const [data,setData] = useState({});
    const [errors,setErrors] = useState([]);
    const [loading,setLoading] = useState(true);
    const [revision,setRevision] = useState(0);

    const refresh = ()=>setRevision(value=>value+1);

    useEffect(()=>{

        let stopped = false;
        let running = false;

        async function load() {

            if (running) return;
            running = true;

            setLoading(true);

            const requests = [

                ["diagnostics",
                    supabase.rpc("td_ops_diagnostics")],

                ["paging",
                    supabase.rpc("td_ops_page_history")],

                ["snapshot",
                    supabase.rpc("td_ops_snapshot")],

                ["postmortems",
                    supabase.from("td_ops_postmortems")
                        .select("*")
                        .order("updated_at",{ascending:false})
                        .limit(200)],

                ["integrations",
                    supabase.functions.invoke(
                        "operations-integrations",
                        {body:{}}
                    )]
            ];

            try {

                const responses = await Promise.allSettled(
                    requests.map(([,request])=>request)
                );

                if (stopped) return;

                const results = {};
                const failures = [];

                responses.forEach((response,index)=>{

                    const key = requests[index][0];

                    if (

                        response.status==="fulfilled" &&
                        !response.value.error

                    ) {

                        results[key] = response.value.data;

                    } else {

                        failures.push(
                            key+": could not retrieve data"
                        );
                    }
                });

                setData(results);
                setErrors(failures);

            } finally {

                running = false;

                if (!stopped) setLoading(false);
            }
        }

        void load();

        const timer = setInterval(()=>{

            if (!document.hidden && navigator.onLine) {
                void load();
            }

        },60000);

        return ()=>{

            stopped = true;
            clearInterval(timer);
        };

    },[revision]);

    const diagnostic = data.diagnostics;
    const database = diagnostic?.database;
    const providers = data.integrations;

    const resolved = [

        ...(data.snapshot?.outages || [])

            .filter(row=>row.recovered_at)

            .map(row=>({

                id:row.id,

                kind:"automatic",

                title:row.service+" · "+date(row.opened_at)

            })),

        ...incidents

            .filter(({record})=>record.status==="done")

            .map(({record})=>({

                id:record.id,

                kind:"manual",

                title:record.title
            }))
    ];

    const saved = data.postmortems || [];

    return (

        <section className="td-oad">

            <header className="td-oad-header">

                <Activity size={25}/>

                <div>

                    <h3>Advanced operations</h3>

                    <small>Diagnostics, paging and incident analysis</small>

                </div>

                <button
                    type="button"
                    onClick={refresh}
                    disabled={loading}
                    aria-label="Refresh diagnostics"
                >

                    <RefreshCw
                        size={18}
                        className={loading?"td-noc-spin":""}
                    />

                </button>

            </header>

            {errors.map(error=>(
                <p role="alert" key={error}>{error}</p>
            ))}

            <details className="td-oad-panel" open>

                <summary>Infrastructure diagnostics</summary>

                <div className="td-oad-grid">

                    <Usage
                        metric={providers?.cpu}
                        icon={Cpu}
                    />

                    <Usage
                        metric={providers?.memory}
                        icon={MemoryStick}
                    />

                    <Metric

                        label="Database connections"

                        value={database?.connections}

                        icon={Database}
                    />

                    <Metric

                        label="Database cache hit rate"

                        value={database?.cacheHitRate != null

                            ? database.cacheHitRate+"%"
                            : "—"}

                        icon={Database}
                    />

                    <Metric

                        label="Average SQL execution"

                        value={diagnostic?.queries?.averageMs != null

                            ? diagnostic.queries.averageMs+" ms"
                            : "Unavailable"}

                        icon={Activity}
                    />

                    <Metric

                        label="Deadlocks since statistics reset"

                        value={database?.deadlocks}

                        icon={ShieldAlert}
                    />

                    <Metric

                        label="Committed transactions"

                        value={database?.committed}

                        icon={Database}
                    />

                    <Metric

                        label="Rolled-back transactions"

                        value={database?.rolledBack}

                        icon={Database}
                    />

                </div>

                <small>

                    Database statistics are cumulative.
                    Last reset: {date(database?.statsReset)}.

                </small>

                {providers?.grafana && (

                    <a href={providers.grafana}
                        target="_blank"
                        rel="noreferrer">

                        Open Grafana monitoring dashboards

                    </a>

                )}

                {!providers?.grafana && (

                    <small>Grafana: not connected or unavailable.</small>

                )}

            </details>

            <details className="td-oad-panel">

                <summary>Application error tracking</summary>

                <Metric

                    label="Recorded browser errors · 24h"

                    value={diagnostic?.errors24h}

                    icon={ShieldAlert}
                />

                {(diagnostic?.errors || []).map((row,index)=>(

                    <article
                        className="td-oad-record"
                        key={index}
                    >

                        <strong>
                            {row.category.replaceAll("_"," ")}
                        </strong>

                        <small>{date(row.occurred_at)}</small>

                    </article>

                ))}

                <h4>Sentry issues</h4>

                <small>

                    Connection: {providers?.sentry?.status
                        ?.replaceAll("_"," ") || "Unavailable"}

                </small>

                {(providers?.sentry?.issues || []).map(issue=>(

                    <article
                        className="td-oad-record"
                        key={issue.id}
                    >

                        <strong>
                            {issue.shortId || issue.id}
                        </strong>

                        <small>

                            Level: {issue.level || "Unknown"}
                            {" · "}
                            Occurrences: {issue.count ?? "—"}

                        </small>

                        <small>
                            Last seen: {date(issue.lastSeen)}
                        </small>

                    </article>

                ))}

            </details>

            <details className="td-oad-panel">

                <summary>On-call paging history</summary>

                {!data.paging?.length && (

                    <p>No paging records available.</p>

                )}

                {(data.paging || []).map(page=>(

                    <article
                        className="td-oad-record"
                        key={page.id}
                    >

                        <strong>

                            <BellRing size={15}/>
                            {" "}{page.service}

                        </strong>

                        <small>

                            {page.employee} · Stage {page.stage}

                        </small>

                        <small>{date(page.created_at)}</small>

                        <small>

                            {page.recovered_at
                                ? "Recovered"
                                : page.acknowledged_at
                                    ? "Acknowledged"
                                    : "Awaiting acknowledgement"}

                        </small>

                        <small>

                            External delivery:
                            {" "}{page.mail_status}

                        </small>

                    </article>

                ))}

            </details>

            <details className="td-oad-panel">

                <summary>Incident postmortems</summary>

                <p>

                    Complete an incident analysis after
                    the service recovers or the incident
                    is marked resolved.

                </p>

                {!resolved.length && (

                    <p>No resolved incidents available.</p>

                )}

                {resolved.map(incident=>(

                    <Postmortem

                        key={incident.kind+":"+incident.id}

                        incident={incident}

                        saved={saved.find(row=>

                            row.incident_id===incident.id &&
                            row.kind===incident.kind

                        )}

                        onSaved={refresh}

                    />

                ))}

            </details>

        </section>
    );
}
