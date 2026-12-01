import {useEffect,useState} from "react";

import {
    Activity, ShieldAlert, CheckCircle2,
    AlertTriangle, RefreshCw, Users,
    Clock3, HeartPulse
} from "lucide-react";

import {supabase} from "../lib/supabase.js";

const format = value => value
    ? new Date(value).toLocaleString("en-ZA",{
        timeZone:"Africa/Johannesburg",
        dateStyle:"medium",
        timeStyle:"short"
    })
    : "Not recorded";

const normalize = value =>
    String(value || "").trim().toLowerCase();

const isStale = value =>
    !value || Date.now()-Date.parse(value)>720000;

export default function OperationsMonitoring({
    active=[],
    incidents=[],
    employeeName
}) {

    const [snapshot,setSnapshot] = useState(null);
    const [loading,setLoading] = useState(true);
    const [error,setError] = useState("");
    const [revision,setRevision] = useState(0);
    const [busy,setBusy] = useState("");
    const [showHistory,setShowHistory] = useState(false);

    useEffect(()=>{

        let cancelled = false;
        let running = false;

        async function load() {

            if (running) return;
            running = true;

            setLoading(true);

            try {

                const {data,error} = await supabase.rpc(
                    "td_ops_snapshot"
                );

                if (error) throw error;

                if (!cancelled) {

                    setSnapshot(data);
                    setError("");

                }

            } catch(error) {

                if (!cancelled) {

                    setError(
                        error.message ||
                        "Monitoring data unavailable."
                    );

                }

            } finally {

                running = false;

                if (!cancelled) {
                    setLoading(false);
                }

            }
        }

        void load();

        const timer = setInterval(()=>{

            if (!document.hidden && navigator.onLine) {
                void load();
            }

        },30000);

        return ()=>{

            cancelled = true;
            clearInterval(timer);

        };

    },[revision]);

    async function acknowledge(id) {

        if (busy) return;

        setBusy(id);
        setError("");

        try {

            const {data,error} = await supabase.rpc(
                "td_ops_acknowledge",
                {p_id:id}
            );

            if (error) throw error;

            if (data !== true) {
                setError("Incident status changed. Refreshing.");
            }

            setRevision(value=>value+1);

        } catch(error) {

            setError(error.message);

        } finally {

            setBusy("");

        }
    }

    const services = snapshot?.services || [];
    const outages = snapshot?.outages || [];

    const open = outages.filter(
        row=>!row.recovered_at
    );

    const recovered = outages.filter(
        row=>row.recovered_at
    );

    const healthy = services.filter(row=>

        row.latest?.state==="Responding" &&
        !isStale(row.latest?.checked_at)

    ).length;

    const checks = services.reduce(
        (sum,row)=>sum+Number(row.samples || 0),0
    );

    const successful = services.reduce(
        (sum,row)=>sum+Number(row.healthy || 0),0
    );

    const unresolved = incidents.filter(({record})=>

        !["done","archived"].includes(record.status)

    ).length;

    const engineers = new Set(active.map(
        ({details})=>details.primary
    ).filter(Boolean));

    function coverage(service) {

        return active.filter(({details})=>

            normalize(details.service)===
                normalize(service)

        );
    }

    return (

        <section className="td-noc">

            <header className="td-noc-header">

                <Activity size={25}/>

                <div>

                    <h3>Live operations overview</h3>

                    <small>

                        Scheduled service checks every 5 minutes

                    </small>

                </div>

                <button
                    type="button"
                    className="td-noc-refresh"
                    disabled={loading}
                    onClick={()=>setRevision(n=>n+1)}
                    aria-label="Refresh operations"
                >

                    <RefreshCw
                        size={18}
                        className={loading?"td-noc-spin":""}
                    />

                </button>

            </header>

            {error && <p role="alert">{error}</p>}

            <div className="td-noc-metrics">

                <article>

                    <HeartPulse size={20}/>

                    <strong>

                        {snapshot && services.length
                            ? healthy+"/"+services.length
                            : "—"}

                    </strong>

                    <small>Responding services</small>

                </article>

                <article>

                    <Activity size={20}/>

                    <strong>

                        {checks
                            ? (100*successful/checks).toFixed(2)+"%"
                            : "—"}

                    </strong>

                    <small>Observed availability · 24h</small>

                </article>

                <article>

                    <ShieldAlert size={20}/>

                    <strong>

                        {snapshot ? open.length : "—"}

                    </strong>

                    <small>Detected outages</small>

                </article>

                <article>

                    <Users size={20}/>

                    <strong>{engineers.size}</strong>

                    <small>Primary engineers on call</small>

                </article>

            </div>

            <div className="td-noc-information">

                <Clock3 size={16}/>

                <span>

                    Last scheduled check:
                    {" "}{format(snapshot?.checkedAt)} SAST

                </span>

            </div>

            {snapshot && isStale(snapshot.checkedAt) && (

                <p className="td-noc-warning">

                    Monitoring has not reported a recent result.
                    Check the scheduled job and configuration.

                </p>

            )}

            <section className="td-noc-panel">

                <h3>Service monitoring</h3>

                {!services.length && (

                    <p>

                        {loading
                            ? "Retrieving service health..."
                            : "No scheduled observations in the last 24 hours."}

                    </p>

                )}

                {services.map(service=>{

                    const latest = service.latest;

                    const stale =
                        isStale(latest?.checked_at);

                    const responding =
                        latest?.state==="Responding";

                    const history = service.history || [];

                    const coverageRows =
                        coverage(service.name);

                    return (

                        <article
                            className="td-noc-service"
                            key={service.name}
                        >

                            <div className="td-noc-row">

                                {responding && !stale

                                    ? <CheckCircle2
                                        size={21}
                                        color="#18754e"
                                      />

                                    : <AlertTriangle
                                        size={21}
                                        color="#b42337"
                                      />}

                                <div className="td-noc-copy">

                                    <strong>{service.name}</strong>

                                    <small>

                                        {stale
                                            ? "Stale monitoring data"
                                            : latest?.state}

                                        {latest?.code
                                            ? " · HTTP "+latest.code
                                            : ""}

                                    </small>

                                </div>

                                <span className="td-noc-latency">

                                    {latest?.ms ?? "—"} ms

                                </span>

                            </div>

                            <div
                                className="td-noc-bars"
                                role="img"
                                aria-label={
                                    "Recent recorded checks for "+
                                    service.name
                                }
                            >

                                {history.map(sample=>(

                                    <span

                                        key={sample.checked_at}

                                        data-state={
                                            sample.state==="Responding"
                                                ? "good":"bad"
                                        }

                                        title={
                                            format(sample.checked_at)+
                                            " · "+sample.state+
                                            " · "+sample.ms+" ms"
                                        }

                                    />

                                ))}

                            </div>

                            <div className="td-noc-row">

                                <small>

                                    {service.availability}%
                                    observed availability

                                </small>

                                <small>

                                    {service.averageMs} ms
                                    average response

                                </small>

                            </div>

                            <small>

                                {service.healthy} successful
                                {" / "}
                                {service.samples} recorded checks
                                in the last 24 hours.

                            </small>

                            <small>

                                On call:
                                {" "}

                                {coverageRows.length

                                    ? coverageRows.map(
                                        ({details})=>

                                            employeeName(details.primary)

                                      ).join(", ")

                                    : "No matching active shift"}

                            </small>

                        </article>

                    );
                })}

                <small>

                    Availability is calculated from observed checks.
                    Missing observations are not counted as successful.

                </small>

            </section>

            <section className="td-noc-panel">

                <h3>Automatically detected incidents</h3>

                {!open.length && (

                    <p>

                        {snapshot
                            ? "No active detected outages in this report."
                            : "Incident status unavailable."}

                    </p>

                )}

                {open.map(outage=>{

                    const assigned =
                        coverage(outage.service);

                    return (

                        <article

                            className="td-noc-incident"

                            key={outage.id}

                        >

                            <div className="td-noc-row">

                                <ShieldAlert
                                    size={22}
                                    color="#b42337"
                                />

                                <div className="td-noc-copy">

                                    <strong>{outage.service}</strong>

                                    <small>

                                        Detected {format(outage.opened_at)}

                                    </small>

                                </div>

                                <span
                                    className="td-noc-badge"
                                    data-state="bad"
                                >

                                    {outage.acknowledged_at
                                        ? "Acknowledged"
                                        : "Needs attention"}

                                </span>

                            </div>

                            <p>

                                {outage.initial_state}

                                {outage.initial_code
                                    ? " · HTTP "+outage.initial_code
                                    : ""}

                            </p>

                            <small>

                                {assigned.length

                                    ? "Current primary: "+
                                        assigned.map(
                                            ({details})=>
                                                employeeName(details.primary)
                                        ).join(", ")

                                    : "No on-call engineer assigned to this service"}

                            </small>

                            {outage.acknowledged_at ? (

                                <small>

                                    Acknowledged by
                                    {" "}
                                    {employeeName(outage.acknowledged_by)}
                                    {" · "}
                                    {format(outage.acknowledged_at)}

                                </small>

                            ) : (

                                <button

                                    type="button"

                                    className="td-noc-primary"

                                    disabled={Boolean(busy)}

                                    onClick={()=>acknowledge(outage.id)}

                                >

                                    {busy===outage.id
                                        ? "Acknowledging..."
                                        : "Acknowledge incident"}

                                </button>

                            )}

                        </article>

                    );
                })}

                <button
                    type="button"
                    className="td-noc-secondary"
                    aria-expanded={showHistory}
                    onClick={()=>setShowHistory(value=>!value)}
                >

                    {showHistory?"Hide":"Show"} recovery history
                    {" "}({recovered.length})

                </button>

                {showHistory && recovered.map(outage=>(

                    <article

                        key={outage.id}

                        className="td-noc-recovery"

                    >

                        <CheckCircle2
                            size={19}
                            color="#18754e"
                        />

                        <div className="td-noc-copy">

                            <strong>{outage.service}</strong>

                            <small>

                                {format(outage.opened_at)}
                                {" → "}
                                {format(outage.recovered_at)}

                            </small>

                        </div>

                        <span
                            className="td-noc-badge"
                            data-state="good"
                        >

                            Recovered

                        </span>

                    </article>

                ))}

                <small>

                    Showing up to 100 detected incident records.
                    Manual unresolved incident records: {unresolved}.

                </small>

            </section>

        </section>
    );
}
