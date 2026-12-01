
import {useEffect,useState} from "react";

import {
    FlaskConical,
    RefreshCw,
    CheckCircle2,
    XCircle,
    Clock3,
    ArrowUpRight,
    Search
} from "lucide-react";

import {supabase} from "../lib/supabase.js";

const failed = new Set([
    "failure","timed_out","startup_failure"
]);

function category(step) {

    if (step.status === "success") return "passed";

    if (failed.has(step.status)) return "failed";

    return "other";
}

export default function AutomatedTesting({target}) {

    const [state,setState] = useState({loading:true});
    const [refresh,setRefresh] = useState(0);
    const [filter,setFilter] = useState("all");
    const [query,setQuery] = useState("");

    const repo = target?.slug;
    const commit = target?.commit;

    useEffect(() => {

        if (!repo || !commit) return;

        const abort = new AbortController();

        setState(previous => ({

            ...previous,
            loading:true,
            error:null

        }));

        async function load() {

            try {

                const {data,error} =
                    await supabase.functions.invoke(
                        "developer-catalog",
                        {
                            body:{
                                view:"test-target",
                                testAction:"results",
                                repo,
                                commit
                            },
                            signal:abort.signal
                        }
                    );

                if (error) {

                    const detail = await error.context
                        ?.json?.().catch(()=>null);

                    throw Error(detail?.error || error.message);
                }

                if (data?.detailError) {
                    throw Error(data.detailError);
                }

                if (!Array.isArray(data?.steps)) {
                    throw Error("Deploy the testing backend update.");
                }

                if (!abort.signal.aborted) {

                    setState({
                        data,
                        loading:false,
                        updated:new Date()
                    });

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

    },[repo,commit,refresh]);

    const steps = state.data?.steps || [];

    const metrics = [

        ["all","Test steps",steps.length,FlaskConical],

        ["passed","Passed",
            steps.filter(step=>category(step)==="passed").length,
            CheckCircle2],

        ["failed","Failed",
            steps.filter(step=>category(step)==="failed").length,
            XCircle],

        ["other","Other",
            steps.filter(step=>category(step)==="other").length,
            Clock3]

    ];

    const visible = steps.filter(step =>

        (filter==="all" || category(step)===filter) &&

        [step.name,step.workflow,step.job]
            .join(" ")
            .toLowerCase()
            .includes(query.toLowerCase())

    );

    return (

        <section className="td-test-automation">

            <header>

                <div>

                    <h3>Automated testing</h3>

                    <small>
                        GitHub Actions · Selected commit
                    </small>

                </div>

                <button
                    type="button"
                    disabled={state.loading}
                    onClick={()=>setRefresh(n=>n+1)}
                >

                    <RefreshCw
                        size={16}
                        className={
                            state.loading ? "td-test-spin" : ""
                        }
                    />

                    Refresh

                </button>

            </header>

            <div className="td-test-metrics">

                {metrics.map(([id,label,value,Icon])=>(

                    <button
                        type="button"
                        key={id}
                        data-tone={id}
                        aria-pressed={filter===id}
                        onClick={()=>setFilter(id)}
                    >

                        <Icon size={19}/>

                        <strong>
                            {state.data ? value : "—"}
                        </strong>

                        <small>{label}</small>

                    </button>

                ))}

            </div>

            {steps.length>0 && (

                <div className="td-test-progress">

                    {metrics.slice(1)
                        .filter(item=>item[2]>0)
                        .map(([id,label,value])=>(

                            <span
                                key={id}
                                data-tone={id}
                                style={{flexGrow:value}}
                                title={label+": "+value}
                            />

                        ))}

                </div>

            )}

            {state.loading && (
                <p role="status">Retrieving automated tests…</p>
            )}

            {state.error && (
                <p role="alert">{state.error}</p>
            )}

            {state.updated && (

                <small>

                    Updated {state.updated.toLocaleString("en-ZA",{
                        timeZone:"Africa/Johannesburg"
                    })} SAST

                </small>

            )}

            {state.data?.partial && (

                <p>
                    Results are sampled or incomplete.
                    Open GitHub for the full history.
                </p>

            )}

            <label className="td-test-search">

                <Search size={17}/>

                <input
                    type="search"
                    value={query}
                    placeholder="Search test steps"
                    aria-label="Search test steps"
                    onChange={e=>setQuery(e.target.value)}
                />

            </label>

            {visible.map(step=>(

                <article
                    className="td-test-result"
                    key={step.runId+":"+step.id}
                >

                    <div>

                        <strong>{step.name}</strong>

                        <small>
                            {step.workflow} · {step.job}
                        </small>

                        <a
                            href={step.url}
                            target="_blank"
                            rel="noreferrer"
                        >

                            Inspect test logs
                            <ArrowUpRight size={13}/>

                        </a>

                    </div>

                    <small>
                        {step.seconds===null
                            ? "—"
                            : step.seconds+"s"}
                    </small>

                    <span
                        className="td-test-status"
                        data-tone={category(step)}
                    >

                        {step.status.replaceAll("_"," ")}

                    </span>

                </article>

            ))}

            {!state.loading &&
             !state.error &&
             state.data &&
             !visible.length && (

                <p>

                    {steps.length
                        ? "No matching test steps."
                        : "No recognized test steps for this commit yet."}

                </p>

            )}

            {state.data?.actionsUrl && (

                <a
                    href={state.data.actionsUrl}
                    target="_blank"
                    rel="noreferrer"
                >

                    Open GitHub Actions
                    <ArrowUpRight size={14}/>

                </a>

            )}

            <small>
                Statistics count detected workflow test steps,
                not individual assertions or test cases.
            </small>

        </section>
    );
}

