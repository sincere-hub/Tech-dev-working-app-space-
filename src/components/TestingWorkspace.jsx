import {useEffect,useRef,useState} from "react";

import {
    ShieldCheck, Github, RefreshCw,
    CheckCircle2, XCircle, AlertTriangle,
    Clock3, FileText, Trash2,
    ArrowUpRight, Printer
} from "lucide-react";

import {supabase} from "../lib/supabase.js";

import "./automatic-qa.css";

async function request(testAction,extra={}) {

    const {data,error} =
        await supabase.functions.invoke(

            "developer-catalog",

            {

                body:{
                    view:"test-target",
                    testAction,
                    ...extra
                }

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

    return data;
}

const severityRank = {

    critical:4,
    high:3,
    moderate:2,
    low:1,
    info:0

};

const labels = {

    pass:"Passed",
    fail:"Failed",
    review:"Needs review",
    skipped:"Not tested"

};

export default function TestingWorkspace({

    records=[],
    canCreate,
    onDelete

}) {

    const [repositories,setRepositories] = useState([]);
    const [repo,setRepo] = useState("");

    const [assessment,setAssessment] = useState(null);
    const [loading,setLoading] = useState(false);
    const [error,setError] = useState("");

    const [filter,setFilter] = useState("all");

    const sequence = useRef(0);

    async function loadRepositories() {

        setLoading(true);
        setError("");

        try {

            const data = await request("inventory");

            setRepositories(data.repositories || []);

        } catch(error) {

            setError(error.message);

        } finally {

            setLoading(false);
        }
    }

    useEffect(()=>{

        void loadRepositories();

        return ()=>{
            sequence.current++;
        };

    },[]);

    async function selectRepository(value) {

        const current = ++sequence.current;

        setRepo(value);
        setAssessment(null);
        setError("");
        setFilter("all");

        if (!value) return;

        setLoading(true);

        try {

            const data = await request(
                "automatic-start",
                {repo:value}
            );

            if (sequence.current === current) {

                setAssessment(data);
            }

        } catch(error) {

            if (sequence.current === current) {

                setError(error.message);
            }

        } finally {

            if (sequence.current === current) {

                setLoading(false);
            }
        }
    }

    const active =
        assessment &&
        !["ready","completed","unavailable"]
            .includes(assessment.status);

    useEffect(()=>{

        if (!active || !repo) return;

        let cancelled = false;

        const current = sequence.current;

        const timer = setTimeout(async()=>{

            try {

                const data = await request(

                    "automatic-status",

                    {
                        repo,
                        commit:assessment.commit
                    }
                );

                if (
                    !cancelled &&
                    sequence.current === current
                ) {

                    setAssessment(data);
                    setError("");
                }

            } catch(error) {

                if (
                    !cancelled &&
                    sequence.current === current
                ) {

                    setError(error.message);

                    setAssessment(previous=>({

                        ...previous,
                        status:"unavailable"

                    }));
                }
            }

        },15000);

        return ()=>{

            cancelled = true;
            clearTimeout(timer);
        };

    },[assessment,repo,active]);

    const report = assessment?.report;

    const findings = report?.findings || [];

    const metrics = [

        ["pass","Passed checks",CheckCircle2],

        ["fail","Failed checks",XCircle],

        ["review","Needs review",AlertTriangle],

        ["skipped","Not tested",Clock3]

    ].map(([state,label,Icon])=>({

        state,label,Icon,

        count:findings.filter(
            finding=>finding.state===state
        ).length

    }));

    const visible = findings.filter(finding=>

        filter==="all" ||
        finding.state===filter

    ).sort((a,b)=>

        (severityRank[b.severity] || 0) -
        (severityRank[a.severity] || 0)

    );

    const categories = [...new Set(

        visible.map(finding=>finding.category)

    )];

    const legacyPreviews = records.filter(record=>

        record.module_id === "platform.testing" &&

        /^Preview:/i.test(record.title || "")

    );

    return (

        <section className="td-qa-workspace">

            <header className="td-qa-header">

                <ShieldCheck size={29}/>

                <div>

                    <h2>Automatic Testing</h2>

                    <p>
                        Quality assurance, security and
                        application diagnostics
                    </p>

                </div>

                <button
                    type="button"
                    disabled={loading}
                    onClick={loadRepositories}
                    aria-label="Refresh repositories"
                >

                    <RefreshCw
                        size={18}
                        className={loading?"td-qa-spin":""}
                    />

                </button>

            </header>

            <label className="td-qa-repository">

                <Github size={21}/>

                <div>

                    <strong>Select repository</strong>

                    <select
                        value={repo}
                        disabled={loading}
                        onChange={e=>
                            selectRepository(e.target.value)
                        }
                    >

                        <option value="">
                            Choose an application
                        </option>

                        {repositories.map(item=>(

                            <option
                                key={item.slug}
                                value={item.slug}
                            >
                                {item.slug}
                            </option>

                        ))}

                    </select>

                    <small>
                        Testing begins automatically after selection.
                    </small>

                </div>

            </label>

            {loading && (

                <p role="status">
                    Contacting GitHub…
                </p>

            )}

            {error && (

                <div className="td-qa-error" role="alert">

                    {error}

                    {repo && (

                        <button
                            type="button"
                            onClick={()=>selectRepository(repo)}
                        >
                            Retry
                        </button>

                    )}

                </div>

            )}

            {!repo && !loading && (

                <div className="td-qa-empty">

                    <ShieldCheck size={40}/>

                    <h3>Ready to assess your application</h3>

                    <p>
                        Select a repository to automatically
                        check its code, dependencies, tests,
                        build and browser compatibility.
                    </p>

                </div>

            )}

            {assessment && (

                <section className="td-qa-revision">

                    <strong>{assessment.repository}</strong>

                    <small>

                        {assessment.branch} ·
                        {" "}{assessment.commit?.slice(0,12)}

                    </small>

                    {active && (

                        <div className="td-qa-running">

                            <RefreshCw
                                size={20}
                                className="td-qa-spin"
                            />

                            <div>

                                <strong>

                                    {assessment.status==="queued"
                                        ? "Assessment queued"
                                        : "Automatic assessment running"}

                                </strong>

                                <p>
                                    Testing takes place on an isolated runner.
                                    Results refresh automatically.
                                </p>

                            </div>

                        </div>

                    )}

                    {assessment.message && (
                        <p role="alert">{assessment.message}</p>
                    )}

                    {assessment.url && (

                        <a
                            href={assessment.url}
                            target="_blank"
                            rel="noreferrer"
                        >

                            View execution details
                            <ArrowUpRight size={14}/>

                        </a>

                    )}

                </section>

            )}

            {report && (

                <section className="td-qa-report">

                    <header>

                        <FileText size={24}/>

                        <div>

                            <h3>Application assessment report</h3>

                            <small>

                                {new Date(report.generatedAt)
                                    .toLocaleString("en-ZA",{

                                        timeZone:"Africa/Johannesburg"

                                    })} SAST

                            </small>

                        </div>

                        <button
                            type="button"
                            onClick={()=>window.print()}
                        >

                            <Printer size={16}/>
                            Print / PDF

                        </button>

                    </header>

                    <div className="td-qa-metrics">

                        {metrics.map(metric=>(

                            <button

                                type="button"

                                key={metric.state}

                                data-state={metric.state}

                                aria-pressed={filter===metric.state}

                                onClick={()=>setFilter(

                                    filter===metric.state
                                        ? "all"
                                        : metric.state

                                )}

                            >

                                <metric.Icon size={21}/>

                                <strong>{metric.count}</strong>

                                <small>{metric.label}</small>

                            </button>

                        ))}

                    </div>

                    <div className="td-qa-conclusion">

                        <strong>

                            {metrics[1].count

                                ? "Improvement required"

                                : metrics[2].count || metrics[3].count

                                    ? "Review and further testing required"

                                    : "All executed checks passed"}

                        </strong>

                        <p>

                            This assessment reports measured
                            findings within its testing scope.
                            It is not a security certification.

                        </p>

                    </div>

                    {report.omitted>0 && (

                        <p role="alert">

                            {report.omitted} additional findings
                            exceeded the report display limit.

                        </p>

                    )}

                    <div className="td-qa-filter">

                        <strong>Detailed findings</strong>

                        <select
                            value={filter}
                            onChange={e=>setFilter(e.target.value)}
                        >

                            <option value="all">All findings</option>
                            <option value="fail">Failed checks</option>
                            <option value="review">Needs review</option>
                            <option value="pass">Passed checks</option>
                            <option value="skipped">Not tested</option>

                        </select>

                    </div>

                    {categories.map(category=>(

                        <details
                            className="td-qa-category"
                            key={category}
                            open
                        >

                            <summary>

                                {category}

                                <small>

                                    {visible.filter(
                                        row=>row.category===category
                                    ).length} findings

                                </small>

                            </summary>

                            {visible.filter(
                                row=>row.category===category
                            ).map((finding,index)=>(

                                <article
                                    key={index}
                                    className="td-qa-finding"
                                    data-state={finding.state}
                                >

                                    <header>

                                        <strong>{finding.title}</strong>

                                        <span>

                                            {labels[finding.state] ||
                                                finding.state}

                                            {finding.severity!=="info" &&
                                                " · "+finding.severity}

                                        </span>

                                    </header>

                                    <small>

                                        Affected area: {finding.location}

                                    </small>

                                    <p>{finding.evidence}</p>

                                    <div className="td-qa-recommendation">

                                        <strong>

                                            {finding.state==="pass"
                                                ? "Maintain"
                                                : "Recommended improvement"}

                                        </strong>

                                        <p>{finding.recommendation}</p>

                                    </div>

                                </article>

                            ))}

                        </details>

                    ))}

                    {!visible.length && (
                        <p>No findings in this category.</p>
                    )}

                    <details className="td-qa-category">

                        <summary>Assessment scope and limitations</summary>

                        {(report.scope || []).map(item=>(
                            <p key={item}>✓ {item}</p>
                        ))}

                        {(report.limitations || []).map(item=>(
                            <p key={item}>{item}</p>
                        ))}

                    </details>

                </section>

            )}

            {!!legacyPreviews.length && (

                <details className="td-qa-category td-qa-legacy">

                    <summary>

                        Previous preview records

                        <small>{legacyPreviews.length}</small>

                    </summary>

                    {legacyPreviews.map(record=>(

                        <div
                            className="td-qa-legacy-row"
                            key={record.id}
                        >

                            <strong>{record.title}</strong>

                            {canCreate && onDelete && (

                                <button

                                    type="button"

                                    aria-label={"Delete "+record.title}

                                    onClick={()=>onDelete(record)}

                                >

                                    <Trash2 size={16}/>

                                    Delete

                                </button>

                            )}

                        </div>

                    ))}

                </details>

            )}

        </section>
    );
}
