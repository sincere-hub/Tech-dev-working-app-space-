
import {useEffect,useState} from "react";

import {
    GitPullRequest, Github, Search, RefreshCw,
    FileCode2, ArrowUpRight, Copy, MessageSquare,
    CheckCircle2, GitBranch
} from "lucide-react";

import {supabase} from "../lib/supabase.js";

import "./review-workspace.css";

function useRemote(body,revision) {

    const key = JSON.stringify(body);

    const [state,setState] = useState({});

    useEffect(() => {

        if (!body) return;

        

        /* TD_REVIEW_TIMEOUT_V1 */

        const controller = new AbortController();

        const timeout = setTimeout(()=>{

            if (!controller.signal.aborted) {

                controller.abort();

                setState({
                    key,
                    loading:false,
                    error:
                        "GitHub request timed out. Please retry."
                });
            }

        },60000);
    

        setState({key,loading:true});

        supabase.functions.invoke("developer-catalog",{

            body:{
                view:"code-review",
                ...JSON.parse(key)
            },

            signal:controller.signal

        }).then(async ({data,error}) => {

            if (error) {
                const detail = await error.context
                    ?.json?.().catch(()=>null);

                throw Error(detail?.error || error.message);
            }

            if (data?.detailError) throw Error(data.detailError);

            if (!controller.signal.aborted) {
                clearTimeout(timeout);
setState({key,data});
            }

        }).catch(error => {

            if (!controller.signal.aborted) {
                clearTimeout(timeout);
setState({key,error:error.message});
            }

        });

        

        return ()=>{

            clearTimeout(timeout);
            controller.abort();

        };
    

    },[key,revision]);

    return !body ? {} :

        state.key === key
            ? state
            : {loading:true};
}

function Notice({state}) {

    return <>

        {state.loading && (
            <p role="status">Contacting GitHub…</p>
        )}

        {state.error && (
            <p role="alert">{state.error}</p>
        )}

    </>;
}

function Link({href,children}) {

    return href?.startsWith("https://github.com/") && (

        <a href={href} target="_blank" rel="noreferrer">

            {children} <ArrowUpRight size={14}/>

        </a>

    );
}

function Pages({page,setPage,more,loading}) {

    return (

        <div className="td-rw-pages">

            <button
                disabled={page===1 || loading}
                onClick={()=>setPage(n=>n-1)}
            >
                Previous
            </button>

            <small>Page {page}</small>

            <button
                disabled={!more || loading || page>=50}
                onClick={()=>setPage(n=>n+1)}
            >
                Next
            </button>

        </div>
    );
}

function Comments({title,rows=[]}) {

    return (

        <details className="td-rw-panel">

            <summary>
                <MessageSquare size={16}/>
                {title} ({rows.length})
            </summary>

            {!rows.length && <p>No records returned.</p>}

            {rows.map(row=>(

                <article className="td-rw-comment" key={row.id}>

                    <strong>{row.author || "Unknown author"}</strong>

                    <small>

                        {[
                            row.state,
                            row.path,
                            row.line ? "Line "+row.line : ""
                        ].filter(Boolean).join(" · ")}

                    </small>

                    <p>{row.body || "No written comment."}</p>

                </article>

            ))}

        </details>
    );
}

function ReviewDetail({repo,number,revision}) {

    const [page,setPage] = useState(1);

    const detail = useRemote({
        repo,number,reviewAction:"detail"
    },revision);

    const changes = useRemote({
        repo,number,page,reviewAction:"files"
    },revision);

    const pr = detail.data;

    return (

        <section className="td-rw-detail">

            <Notice state={detail}/>

            {pr && <>

                <h3>#{pr.number} {pr.title}</h3>

                <small>{pr.head} → {pr.base}</small>

                <p className="td-rw-description">

                    {pr.description || "No description provided."}

                </p>

                <div className="td-rw-statline">

                    <strong className="td-rw-add">
                        +{pr.additions}
                    </strong>

                    <strong className="td-rw-remove">
                        −{pr.deletions}
                    </strong>

                    <small>{pr.changedFiles} files</small>

                    <small>{pr.commits} commits</small>

                </div>

                {pr.state==="open" && (

                    <p>

                        {pr.mergeable===false
                            ? "Merge conflicts detected."
                            : pr.mergeable===null
                                ? "Mergeability is being calculated."
                                : "GitHub reports no merge conflicts."}

                        {" · "}{pr.mergeState}

                    </p>

                )}

                <details className="td-rw-panel">

                    <summary>
                        <CheckCircle2 size={16}/>
                        CI checks ({pr.checks.length})
                    </summary>

                    {pr.unavailable.includes("checks") && (
                        <p>Checks unavailable. Verify GitHub permissions.</p>
                    )}

                    {pr.checks.map(check=>(

                        <div className="td-rw-statline" key={check.id}>

                            <span>{check.name}</span>

                            <small data-state={check.status}>
                                {check.status}
                            </small>

                        </div>
                    ))}

                    {!pr.checks.length &&
                     !pr.unavailable.includes("checks") && (
                        <p>No check results returned.</p>
                    )}

                </details>

                <Comments title="Review decisions" rows={pr.reviews}/>
                <Comments title="Inline review comments" rows={pr.comments}/>
                <Comments title="PR discussion" rows={pr.discussion}/>

                {!!pr.unavailable.length && (
                    <p>Unavailable data: {pr.unavailable.join(", ")}</p>
                )}

                <Link href={pr.url}>
                    Submit review or manage pull request
                </Link>

            </>}

            <h3>Changed files</h3>

            <Notice state={changes}/>

            {changes.data?.files?.map(file=>(

                <details key={file.path} className="td-rw-panel">

                    <summary>

                        <FileCode2 size={16}/>

                        <span>{file.path}</span>

                    </summary>

                    <div className="td-rw-statline">

                        <small>{file.status}</small>

                        <strong className="td-rw-add">
                            +{file.additions}
                        </strong>

                        <strong className="td-rw-remove">
                            −{file.deletions}
                        </strong>

                    </div>

                    {file.patch ? (

                        <pre className="td-rw-diff">

                            {file.patch.split("\n").map((line,i)=>(

                                <div
                                    key={i}
                                    data-diff={
                                        line.startsWith("+")
                                            ? "add"
                                            : line.startsWith("-")
                                                ? "remove"
                                                : "normal"
                                    }
                                >

                                    {line || " "}

                                </div>

                            ))}

                        </pre>

                    ) : (

                        <p>No inline patch returned by GitHub.</p>

                    )}

                    {file.truncated && (
                        <p>Preview shortened. Open the PR for the full diff.</p>
                    )}

                </details>

            ))}

            <Pages
                page={page}
                setPage={setPage}
                more={changes.data?.more}
                loading={changes.loading}
            />

        </section>
    );
}

function PullRequests({repo,revision}) {

    /* TD_PR_FILTERS_V3 */

        const [state,setState] = useState("all");
    const [page,setPage] = useState(1);
    const [filter,setFilter] = useState("");
    const [selected,setSelected] = useState(null);

    const result = useRemote({

        reviewAction:"pulls",

        ...(repo ? {repo} : {}),

        state:

            state === "draft" || state === "open"
                ? "open"

                : state === "merged" || state === "closed"
                    ? "closed"

                    : "all",

        page

    },revision);

    const pulls = result.data?.pulls || [];

    const visible = pulls.filter(pr=>

        (state === "all" || pr.state === state) &&

        [pr.title,pr.author,pr.number,pr.head,pr.base]
            .join(" ")
            .toLowerCase()
            .includes(filter.toLowerCase())

    );

    return <>

        <div className="td-rw-toolbar">

            <select
                aria-label="Pull request state"
                value={state}
                onChange={event=>{

                    setState(event.target.value);
                    setPage(1);
                    setSelected(null);

                }}
            >

                <option value="all">All pull requests</option>
         <option value="open">Open</option>
         <option value="draft">Draft</option>
         <option value="merged">Merged</option>
         <option value="closed">Closed</option>

            </select>

            <input
                type="search"
                placeholder="Filter pull requests"
                value={filter}
                onChange={e=>setFilter(e.target.value)}
            />

        </div>

        <Notice state={result}/>

        {!result.loading && !result.error && !visible.length && (

            <div className="td-rw-empty">
                <GitPullRequest size={29}/>
                <strong>No matching pull requests on this page</strong>

         <p>
             Direct commits do not create pull requests.
             If more pages are available, select Next.
         </p>
            </div>

        )}

        {visible.map(pr=>(

            <article className="td-rw-card" key={pr.number}>

                <div className="td-rw-pr-row">

                    <GitPullRequest size={21}/>

                    <div>

                        <strong>#{pr.number} {pr.title}</strong>

                        <small>{pr.author} · {pr.head} → {pr.base}</small>

                        {!!pr.reviewers?.length && (
                            <small>
                                Requested reviewers: {pr.reviewers.join(", ")}
                            </small>
                        )}

                    </div>

                    <span data-state={pr.state}>{pr.state}</span>

                </div>

                <div className="td-rw-statline">

                    <button onClick={()=>setSelected(
                        selected===pr.number ? null : pr.number
                    )}>

                        {selected===pr.number
                            ? "Hide review"
                            : "Inspect changes"}

                    </button>

                    <Link href={pr.url}>Open on GitHub</Link>

                </div>

                {selected===pr.number && (

                    <ReviewDetail
                        key={pr.number}
                        repo={repo || result.data.slug}
                        number={pr.number}
                        revision={revision}
                    />

                )}

            </article>

        ))}

        <Pages
            page={page}
            setPage={setPage}
            more={result.data?.more}
            loading={result.loading}
        />

    </>;
}

function Highlight({line,term}) {

    const start = line.toLowerCase().indexOf(
        term.toLowerCase()
    );

    if (start<0 || !term) return line;

    return <>

        {line.slice(0,start)}

        <mark>{line.slice(start,start+term.length)}</mark>

        {line.slice(start+term.length)}

    </>;
}

function SourcePreview({repo,file,term,revision}) {

    const [message,setMessage] = useState("");

    const result = useRemote({

        repo,
        reviewAction:"preview",
        path:file.path,
        sha:file.sha

    },revision);

    const source = result.data;

    const lines = source?.text.split("\n") || [];

    const [onlyMatches,setOnlyMatches] = useState(false);

    return (

        <section className="td-rw-source">

            <Notice state={result}/>

            {source && <>

            <div className="td-rw-editor-heading">

                <FileCode2 size={17}/>

                <strong>{source.path}</strong>

                <small>{lines.length} lines</small>

            </div>

                <div className="td-rw-statline">

                    <button onClick={async()=>{

                        try {

                            await navigator.clipboard.writeText(source.text);

                            setMessage("Source copied.");

                        } catch {

                            setMessage("Clipboard access unavailable.");

                        }

                    }}>

                        <Copy size={15}/> Copy source

                    </button>

                    <Link href={source.url}>Open file</Link>

                </div>

                {message && <p role="status">{message}</p>}

                <label className="td-rw-checkbox">

                    <input
                        type="checkbox"
                        checked={onlyMatches}
                        onChange={e=>setOnlyMatches(e.target.checked)}
                    />

                    Show matching lines only

                </label>

                <div
            className="td-rw-source-editor"
            role="region"
            aria-label="Source code viewer"
            tabIndex={0}
        >

                    {lines.map((line,i)=>{

                        if (
                            onlyMatches &&
                            !line.toLowerCase().includes(term.toLowerCase())
                        ) return null;

                        return (

                            <div key={i} className="td-rw-code-line">

                                <span>{i+1}</span>

                                <code>
                                    <Highlight line={line} term={term}/>
                                </code>

                            </div>

                        );

                    })}

                </div>

            </>}

        </section>
    );
}



/* TD_SEARCH_CONTROLS_V3 */

function CodeSearch({repo,revision}) {

    const [term,setTerm] = useState("");
    const [extension,setExtension] = useState("");
    const [directory,setDirectory] = useState("");
    const [validation,setValidation] = useState("");

    const [submitted,setSubmitted] = useState(null);
    const [page,setPage] = useState(1);
    const [selected,setSelected] = useState(null);

    const result = useRemote(submitted ? {

        repo,
        ...submitted,

        reviewAction:submitted.mode === "direct"
            ? "direct-search"
            : "search",

        page

    } : null,revision);

    /* TD_SOURCE_VISIBILITY_V4 */

        const openedFile =
            selected ??
            result.data?.matches?.[0]?.path ??
            "";

        function search(mode) {

        setValidation("");

        if (!repo) {

            setValidation("Select a connected repository first.");
            return;
        }

        if (term.trim().length < 2) {

            setValidation("Enter at least two characters to search.");
            return;
        }

        if (result.loading) {

            setValidation("A search is already running.");
            return;
        }

        setPage(1);
        setSelected(null);

        setSubmitted(previous=>({

            term:term.trim(),
            extension,
            directory,
            mode,

            attempt:(previous?.attempt || 0)+1

        }));
    }

    return <>

        <form
            className="td-rw-search-form"
            noValidate
            onSubmit={event=>{

                event.preventDefault();
                search("indexed");

            }}
        >

            

        {/* TD_VISIBLE_SEARCH_BAR_V1 */}

        <label className="td-rw-search-field">

            <span>Search repository code</span>

            <div className="td-rw-search-input-wrap">

                <Search size={21}/>

                <input
                    type="text"
                    className="td-rw-visible-input"
                    aria-label="Search repository code"
                    placeholder="Enter a function, class or keyword..."
                    value={term}
                    maxLength={100}
                    autoComplete="off"
                    onChange={e=>{

                        setTerm(e.target.value);
                        setValidation("");

                    }}
                />

            </div>

        </label>
    

            <select
                aria-label="File extension"
                value={extension}
                onChange={e=>setExtension(e.target.value)}
            >

                <option value="">All file types</option>

                {[
                    "js","jsx","ts","tsx","css",
                    "json","sql","java","py","html","md","yml"
                ].map(ext=>(

                    <option key={ext} value={ext}>
                        .{ext}
                    </option>

                ))}

            </select>

            <input
                placeholder="Directory, e.g. src"
                value={directory}
                onChange={e=>setDirectory(e.target.value)}
            />

            <button
                type="submit"
                className="td-rw-primary"
                aria-busy={Boolean(result.loading)}

        disabled={
            !repo ||
            term.trim().length < 2 ||
            Boolean(result.loading)
        }

        title={
            term.trim().length < 2
                ? "Enter at least two characters to search"
                : undefined
        }
            >

                <Search size={16}/>
                Search code

            </button>

            <button
                type="button"
                className="td-rw-direct-search"
                aria-busy={Boolean(result.loading)}

        disabled={
            !repo ||
            term.trim().length < 2 ||
            Boolean(result.loading)
        }

        title={
            term.trim().length < 2
                ? "Enter at least two characters to search"
                : undefined
        }
                onClick={()=>search("direct")}
            >

                <FileCode2 size={16}/>
                Direct source scan

            </button>

        </form>

        {validation && (

            <p role="status" className="td-rw-validation">
                {validation}
            </p>

        )}

        {!submitted && (

            <div className="td-rw-empty">

                <Search size={30}/>

                <strong>Search your repository</strong>

                <p>
                    Search existing source files independently
                    of pull requests.
                </p>

            </div>

        )}

        <Notice state={result}/>

        {result.loading && (

            <div className="td-rw-search-progress">

                <RefreshCw
                    size={20}
                    className="td-rw-spin"
                />

                Searching repository...

            </div>

        )}

        {result.data?.matches && <>

            <small>

                {result.data.scan

                    ? "Scanned " +
                      result.data.scan.scanned +
                      " files. Batch " +
                      result.data.scan.from + "–" +
                      result.data.scan.to + " of " +
                      result.data.scan.available

                    : result.data.total +
                      " matching files reported by GitHub."}

                {result.data.incomplete &&
                    " Results may be incomplete."}

            </small>

            {result.data.matches.map(file=>(

                <article
                    className="td-rw-card"
                    key={file.path}
                >

                    <button

                        type="button"
                        className="td-rw-file"

                        onClick={()=>setSelected(

                            openedFile===file.path
                                ? ""
                                : file.path

                        )}
                    >

                        <FileCode2 size={20}/>

                        <span className="td-rw-match-copy">

                            <strong>{file.path}</strong>

        <small className="td-rw-view-source">
            {openedFile === file.path
                ? "Hide source code"
                : "View source code"}
        </small>

                            {file.line && (

                                <small>Line {file.line}</small>

                            )}

                            {file.snippet && (

                                <small className="td-rw-match-snippet">
                                    {file.snippet}
                                </small>

                            )}

                        </span>

                    </button>

                    {openedFile===file.path && (

                        <SourcePreview
                            key={file.sha}
                            repo={repo}
                            file={file}
                            term={submitted.term}
                            revision={revision}
                        />

                    )}

                </article>

            ))}

            {!result.data.matches.length && (

                <p>

                    {result.data.scan

                        ? result.data.more

                            ? "No matches in this batch. Select Next to continue scanning."

                            : "No matches in this final batch."

                        : "No indexed matches. Try Direct source scan."}

                </p>

            )}

            <Pages

                page={page}
                setPage={setPage}
                more={result.data.more}
                loading={result.loading}

            />

        </>}

    </>;
}

export default function CodeReview() {

    const [repo,setRepo] = useState("");
    const [tab,setTab] = useState("review");
    const [revision,setRevision] = useState(0);

    /* TD_INDEPENDENT_CODE_SEARCH_V2 */

    const inventory = useRemote({

        reviewAction:"inventory"

    },revision);

    const repositories = inventory.data?.repositories || [];

    const selectedRepo =
            repositories.some(item => item.slug === repo)
                ? repo
                : repositories[0]?.slug || "";

    return (

        <section className="td-rw-workspace">

            <header className="td-rw-header">

                <GitPullRequest size={27}/>

                <div>

                    <h2>Code workspace</h2>

                    <p>Repository collaboration &amp; discovery</p>

                </div>

                <button
                    disabled={inventory.loading}
                    onClick={()=>setRevision(n=>n+1)}
                >

                    <RefreshCw
                        size={17}
                        className={inventory.loading?"td-rw-spin":""}
                    />

                    Refresh

                </button>

            </header>

            <Notice state={inventory}/>

            <div className="td-rw-tabs">

                <button
                    aria-pressed={tab==="review"}
                    onClick={()=>setTab("review")}
                >
                    <GitPullRequest size={17}/> Code Review
                </button>

                <button
                    aria-pressed={tab==="search"}
                    onClick={()=>setTab("search")}
                >
                    <Search size={17}/> Code Search
                </button>

            </div>

            <label className="td-rw-repository">

                <Github size={18}/>

                <select
                    aria-label="Repository"
                    value={selectedRepo}
                    onChange={e=>setRepo(e.target.value)}
                >

                    {!repositories.length && (
                        <option value={selectedRepo}>
                            {selectedRepo || "No repository connected"}
                        </option>
                    )}

                    {repositories.map(item=>(

                        <option key={item.slug} value={item.slug}>
                            {item.slug}
                        </option>

                    ))}

                </select>

            </label>

            {selectedRepo && (

                tab==="review" ? (

                    <PullRequests
                        key={selectedRepo}
                        repo={selectedRepo}
                        revision={revision}
                    />

                ) : (

                    <CodeSearch
                        key={selectedRepo}
                        repo={selectedRepo}
                        revision={revision}
                    />

                )

            )}

        </section>
    );
}

