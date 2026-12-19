import {Plus,Search,Download,ChevronRight,X} from "lucide-react";
import {downloadCsv} from "../lib/reporting.js";
import { useEffect, useRef, useState } from "react";
import { Gift, RefreshCw, ArrowUpRight } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { safeExternalUrl } from "../lib/reporting.js";
import EmployeeAvatar from "./EmployeeAvatar.jsx";
import "./benefits-workspace.css";
import BenefitAllowances from "./BenefitAllowances.jsx";

const categories = {
  health: "Health",
  learning: "Learning",
  wellbeing: "Wellbeing",
  retirement: "Retirement",
  other: "Other",
};

const states = {
  open: "Submitted",
  reviewing: "Under review",
  answered: "Answered",
  closed: "Closed",
};

const date = value =>
  new Date(value).toLocaleString("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Johannesburg",
  });

export default function BenefitsWorkspace({
  employees = [],
  userId,
  isManager,
  records = [],onRegisterLocalBack,
}) {
  const [offers, setOffers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState("catalogue");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [editing, setEditing] = useState(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [chosen, setChosen] = useState("");
  const root=useRef(null);
  const previousScroll=useRef(0);

  const [wide,setWide]=useState(false);
  const [offerDetail,setOfferDetail]=useState(false);
  const [offerChoice,setOfferChoice]=useState("");
  const [publishedFilter,setPublishedFilter]=useState("all");
  const [balance,setBalance]=useState(null);
  const [balancesRevision,setBalancesRevision]=useState(0);


  const offerId = useRef(null);
  const requestId = useRef(null);
  const manager = isManager === true;

  const person = id =>
    employees.find(row => row.id === id)?.display_name || "Employee";

  const active = offers.filter(row => row.active);
  const selected = active.find(row => row.id === chosen) || active[0];

  const visible = offers.filter(row =>
    (category === "all" || category === row.category) &&
    (publishedFilter==="all" ||
      row.active===(publishedFilter==="active")) &&
    `${row.title} ${row.summary} ${row.eligibility}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  const legacy = records.filter(
    row => row.module_id === "people.benefits",
  );

  async function load(signal) {
    const results = await Promise.all([
      supabase
        .from("td_benefit_offers")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(100)
        .abortSignal(signal),

      supabase
        .from("td_benefit_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100)
        .abortSignal(signal),
    ]);

    const failure = results.find(result => result.error)?.error;

    if (failure) {
      throw new Error(
        ["42P01", "PGRST205"].includes(failure.code)
          ? "Benefits is not configured yet. Run supabase/benefits.sql in the SQL Editor."
          : "Could not load Benefits. Check your connection and try Refresh.",
      );
    }

    if (!signal.aborted) {
      setOffers(results[0].data || []);
      setRequests(results[1].data || []);
    }
  }

  useEffect(() => {
    const abort = new AbortController();

    load(abort.signal)
      .catch(failure => {
        if (!abort.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });

    return () => abort.abort();
  }, [userId]);

  async function refresh() {
    setBalancesRevision(value=>value+1);
    setLoading(true);
    setError("");

    try {
      await load(new AbortController().signal);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  async function perform(operation) {
    if (busy) return;

    setBusy(true);
    setError("");
    setNotice("");

    try {
      await operation();
      await load(new AbortController().signal);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveOffer(event) {
    event.preventDefault();

    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    );
    values.active = values.active === "on";

    const link = String(values.resource_url || "").trim();

    if (link && !safeExternalUrl(link)) {
      return setError(
        "Use an HTTPS resource link without embedded credentials.",
      );
    }

    values.resource_url = link;

    await perform(async () => {
      if (!offerId.current) {
        offerId.current = crypto.randomUUID();
      }

      const { error: failure } = await supabase.rpc(
        "td_benefit_save",
        {
          p_id: editing?.id || offerId.current,
          p_values: values,
          p_expected: editing?.updated_at || null,
        },
      );

      if (failure) throw new Error(failure.message);

      setEditorOpen(false);
      setEditing(null);
      offerId.current = null;
      setNotice(
        "Benefit saved. Employees can see it when Published is selected.",
      );
    });
  }

  async function submit(event) {
    event.preventDefault();
    if (!selected) return;

    const form = event.currentTarget;
    const values = new FormData(form);

    await perform(async () => {
      if (!requestId.current) {
        requestId.current = crypto.randomUUID();
      }

      const { error: failure } = await supabase.rpc(
        "td_benefit_request",
        {
          p_id: requestId.current,
          p_benefit: selected.id,
          p_kind: values.get("kind"),
          p_message: values.get("message"),
        },
      );

      if (failure) throw new Error(failure.message);

      requestId.current = null;
      form.reset();
      setNotice(
        "Your private request has been sent to HR. Track the reply below.",
      );
    });
  }

  async function review(event, request) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);

    await perform(async () => {
      const { error: failure } = await supabase.rpc(
        "td_benefit_review",
        {
          p_id: request.id,
          p_status: values.get("status"),
          p_reply: values.get("reply"),
          p_expected: request.updated_at,
        },
      );

      if (failure) throw new Error(failure.message);
      setNotice("Review saved. The employee can see your reply.");
    });
  }


  useEffect(()=>{
    const resize=()=>setWide((root.current?.clientWidth||0)>=1000);
    resize();

    if(typeof ResizeObserver!=="undefined"&&root.current){
      const observer=new ResizeObserver(resize);
      observer.observe(root.current);
      return()=>observer.disconnect();
    }

    window.addEventListener("resize",resize);
    return()=>window.removeEventListener("resize",resize);
  },[]);

  const selectedOffer=visible.find(row=>row.id===offerChoice)||
    (wide?visible[0]:null);

  const showOffer=!!selectedOffer&&(wide||offerDetail);

  function closeDetail(){
    setOfferDetail(false);
    requestAnimationFrame(()=>window.scrollTo(0,previousScroll.current));
  }

  useEffect(()=>onRegisterLocalBack?.(()=>{
    if(busy)return true;

    if(editorOpen){
      setEditorOpen(false);
      setEditing(null);
      return true;
    }

    if(!wide&&offerDetail){
      closeDetail();
      return true;
    }

    if(view!=="catalogue"){
      setView("catalogue");
      return true;
    }

    return false;
  }),[onRegisterLocalBack,busy,editorOpen,wide,offerDetail,view]);

  const money=cents=>new Intl.NumberFormat("en-ZA",{
    style:"currency",
    currency:"ZAR"
  }).format(cents/100);

  const metrics=[
    ["Published benefits",loading?"—":active.length,"Visible benefit catalogue"],
    ["Allocated allowances",balance?money(balance.budget):"—","Current visible period budgets"],
    ["Open requests",loading?"—":
      requests.filter(r=>["open","reviewing"].includes(r.status)).length+
      (balance?.pending||0),"HR questions and loaded pending support"],
    ["Utilisation rate",balance?.budget?
      (100*balance.approved/balance.budget).toFixed(1)+"%":"—",
      "Approved support, not payments"]
  ];

  function selectOffer(row){
    if(editorOpen||busy)return;

    previousScroll.current=window.scrollY;
    setOfferChoice(row.id);
    setOfferDetail(true);

    if(!wide)window.scrollTo(0,0);
  }

  function openEditor(row=null){
    setEditing(row);
    offerId.current=null;
    setEditorOpen(true);
    setView("catalogue");

    if(!wide)window.scrollTo(0,0);
  }

  function switchView(next){
    if(busy)return;
    if(editorOpen&&!window.confirm("Discard unsaved benefit changes?"))return;

    setEditorOpen(false);
    setOfferDetail(false);
    setView(next);
  }

  function allowanceLabel(row){
    const current=balance?.byBenefit?.[row.id];

    return !balance?"—":
      current?current.count+" current · "+money(current.budget):
        "None assigned";
  }

  const exportCatalogue=()=>{
    if(manager)downloadCsv("techdev-benefits.csv",[
      ["Benefit","Category","Eligibility","Current allocations","Status"],
      ...visible.map(r=>[
        r.title,categories[r.category],r.eligibility,
        allowanceLabel(r),r.active?"Published":"Paused"
      ])
    ]);
  };

  const editor=(
    <>
      {manager && editorOpen && (
        <section className="bf-panel">
          <h3>{editing ? "Edit benefit" : "Publish a benefit"}</h3>

          <form key={editing?.id || "new"} onSubmit={saveOffer}>
            <fieldset disabled={busy}>
              <div className="bf-fields">
                <label>
                  Benefit name
                  <input
                    name="title"
                    maxLength={160}
                    defaultValue={editing?.title || ""}
                    required
                  />
                </label>

                <label>
                  Category
                  <select
                    name="category"
                    defaultValue={editing?.category || "other"}
                  >
                    {Object.entries(categories).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </label>

                <label className="bf-wide">
                  Short description
                  <textarea
                    name="summary"
                    maxLength={400}
                    defaultValue={editing?.summary || ""}
                    required
                  />
                </label>

                <label className="bf-wide">
                  Who is eligible?
                  <textarea
                    name="eligibility"
                    maxLength={1500}
                    defaultValue={editing?.eligibility || ""}
                    required
                  />
                </label>

                <label className="bf-wide">
                  How to use or request it
                  <textarea
                    name="instructions"
                    maxLength={2000}
                    defaultValue={editing?.instructions || ""}
                    required
                  />
                </label>

                <label className="bf-wide">
                  Official resource link (optional)
                  <input
                    name="resource_url"
                    type="url"
                    maxLength={2000}
                    defaultValue={editing?.resource_url || ""}
                    placeholder="https://…"
                  />
                </label>
              </div>

              <label className="bf-checkbox">
                <input
                  name="active"
                  type="checkbox"
                  defaultChecked={editing?.active ?? true}
                />
                Published — visible to employees
              </label>

              <div className="bf-buttons">
                <button className="bf-primary" type="submit">
                  {busy ? "Saving…" : "Save benefit"}
                </button>
                <button
                  className="bf-outline"
                  type="button"
                  onClick={() => {
                    setEditorOpen(false);
                    setEditing(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </fieldset>
          </form>
        </section>
      )}


    </>
  );

  return (
    <section
      ref={root}
      className="td-benefits td-engagement-workspace td-people-premium"
      data-module-id="people.benefits"
    >
      <header className="td-eng-page-header">
        <div className="td-eng-title-block">
          <p>People &amp; Growth / Benefits &amp; Allowances</p>
          <div className="td-eng-title-row">
            <h1>Benefits</h1>
          </div>
        </div>

        <div className="td-eng-header-actions">
          {manager&&
            <button
              type="button"
              className="td-eng-primary"
              disabled={busy||editorOpen}
              onClick={()=>openEditor()}
            >
              <Plus size={17}/>Publish Benefit
            </button>
          }

          <button
            type="button"
            className="td-eng-icon-button"
            aria-label="Refresh benefits"
            disabled={busy||loading}
            onClick={refresh}
          >
            <RefreshCw size={17} className={loading?"td-eng-spinning":""}/>
          </button>
        </div>
      </header>

      {error&&<p className="bf-error" role="alert">{error}</p>}
      {notice&&<p className="bf-notice" role="status">{notice}</p>}
      {loading&&<p role="status">Loading benefits…</p>}

      <div className="td-eng-stats">
        {metrics.map(([title,value,note])=>
          <article className="td-eng-stat" key={title}>
            <p>{title}</p>
            <strong>{value}</strong>
            <small>{note}</small>
          </article>
        )}
      </div>

      <nav className="td-eng-tabs" aria-label="Benefits views">
        {[
          ["catalogue","Benefits Catalogue"],
          ["allowances","Allowances & Support"],
          ["requests",manager?"HR Requests":"My Requests"]
        ].map(([key,label])=>
          <button
            type="button"
            key={key}
            aria-current={view===key?"page":undefined}
            onClick={()=>switchView(key)}
          >{label}</button>
        )}
      </nav>

      <div hidden={view!=="allowances"} className="td-people-hidden">
        <BenefitAllowances
          offers={offers}
          employees={employees}
          userId={userId}
          isManager={manager}
          onSummary={setBalance}
          balancesRevision={balancesRevision}
        />
      </div>

      {view==="catalogue"&&<>
        {(!editorOpen&&!showOffer||wide)&&
          <div className="td-eng-toolbar">
            <label className="td-eng-search">
              <Search size={16}/>
              <input
                value={search}
                aria-label="Search benefits"
                placeholder="Search benefits…"
                onChange={e=>setSearch(e.target.value)}
              />
            </label>

            <select
              aria-label="Benefit category"
              value={category}
              onChange={e=>setCategory(e.target.value)}
            >
              <option value="all">All categories</option>
              {Object.entries(categories).map(([k,v])=>
                <option key={k} value={k}>{v}</option>
              )}
            </select>

            <select
              aria-label="Benefit status"
              value={publishedFilter}
              onChange={e=>setPublishedFilter(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="active">Published</option>
              <option value="paused">Paused</option>
            </select>

            {manager&&
              <button
                className="td-eng-button"
                type="button"
                disabled={!visible.length}
                onClick={exportCatalogue}
              >
                <Download size={15}/>Export Catalogue
              </button>
            }
          </div>
        }

        <div className={"td-eng-content"+(wide?" td-eng-wide":"")}>

          {(!editorOpen&&!showOffer||wide)&&
            <section className="td-eng-card td-eng-list">
              {!visible.length?
                <div className="td-eng-empty">
                  <Gift size={24}/>
                  <strong>{offers.length?
                    "No matching benefits":"No benefits published yet"}</strong>
                  <p>{offers.length?
                    "Try another filter.":"Published benefits will appear here."}</p>
                </div>
              :wide?
                <table className="td-eng-table td-hr-table">
                  <thead>
                    <tr>
                      {["Benefit name","Category","Eligibility","Allocated","Status"]
                        .map(h=><th key={h}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map(r=>
                      <tr
                        key={r.id}
                        data-selected={selectedOffer?.id===r.id&&!editorOpen?"true":undefined}
                        onClick={()=>selectOffer(r)}
                      >
                        <td>
                          <button
                            type="button"
                            className="td-eng-record-title"
                            disabled={editorOpen}
                            onClick={e=>{
                              e.stopPropagation();
                              selectOffer(r);
                            }}
                          >{r.title}</button>
                        </td>
                        <td>{categories[r.category]}</td>
                        <td>{r.eligibility}</td>
                        <td>{allowanceLabel(r)}</td>
                        <td>
                          <span
                            className="td-eng-status"
                            data-status={r.active?"published":"archived"}
                          >{r.active?"Published":"Paused"}</span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              :
                <div className="td-eng-mobile-list">
                  {visible.map(r=>
                    <button
                      className="td-eng-mobile-row"
                      type="button"
                      key={r.id}
                      onClick={()=>selectOffer(r)}
                    >
                      <span className="td-eng-mobile-copy">
                        <strong>{r.title}</strong>
                        <span>{categories[r.category]} · {r.active?"Published":"Paused"}</span>
                        <small>{allowanceLabel(r)}</small>
                      </span>
                      <ChevronRight size={18}/>
                    </button>
                  )}
                </div>
              }
            </section>
          }

          {editorOpen?editor:showOffer?
            <aside className="td-eng-card td-eng-inspector">
              <div className="td-eng-card-heading">
                <h2>{selectedOffer.title}</h2>
                {!wide&&
                  <button
                    type="button"
                    className="td-eng-icon-button"
                    aria-label="Close benefit"
                    onClick={closeDetail}
                  ><X size={18}/></button>
                }
              </div>

              <p className="td-eng-note">
                {categories[selectedOffer.category]} · {selectedOffer.active?"Published":"Paused"}
              </p>

              <p>{selectedOffer.summary}</p>

              <div className="td-eng-description">
                <h3>Eligibility</h3>
                <p>{selectedOffer.eligibility}</p>
                <h3>How to access</h3>
                <p>{selectedOffer.instructions}</p>
              </div>

              {safeExternalUrl(selectedOffer.resource_url)&&
                <a
                  className="td-eng-button"
                  href={safeExternalUrl(selectedOffer.resource_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                >Official resource <ArrowUpRight size={15}/></a>
              }

              <p className="td-eng-note">{allowanceLabel(selectedOffer)}</p>

              <div className="bf-buttons">
                {selectedOffer.active&&
                  <button
                    type="button"
                    className="td-eng-primary"
                    onClick={()=>{
                      setChosen(selectedOffer.id);
                      requestId.current=null;
                      switchView("requests");
                    }}
                  >Ask HR / Request benefit</button>
                }

                {manager&&<>
                  <button
                    type="button"
                    className="td-eng-button"
                    onClick={()=>openEditor(selectedOffer)}
                  >Edit benefit</button>

                  <button
                    type="button"
                    className="td-eng-button"
                    onClick={()=>switchView("allowances")}
                  >Assign allowance</button>
                </>}
              </div>
            </aside>
          :wide?
            <aside className="td-eng-card td-eng-inspector">
              <div className="td-eng-empty">
                <strong>Benefit details</strong>
                <p>Select a benefit to view its information.</p>
              </div>
            </aside>
          :null}
        </div>
      </>}
      {view === "requests" && (
        <>
          {!!active.length && (
            <details className="bf-panel" open={!!chosen}>
              <summary>Start a private request</summary>

              <form onSubmit={submit}>
                <fieldset disabled={busy}>
                  <div className="bf-fields">
                    <label>
                      Benefit
                      <select
                        value={selected?.id || ""}
                        onChange={event => {
                          setChosen(event.target.value);
                          requestId.current = null;
                        }}
                      >
                        {active.map(offer => (
                          <option key={offer.id} value={offer.id}>
                            {offer.title}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      What do you need?
                      <select name="kind" defaultValue="question">
                        <option value="question">Ask a question</option>
                        <option value="request">Request this benefit</option>
                      </select>
                    </label>

                    <label className="bf-wide">
                      Message to HR
                      <textarea
                        name="message"
                        maxLength={2000}
                        required
                        placeholder="Tell HR what you need help with."
                      />
                    </label>
                  </div>

                  <button className="bf-primary" type="submit">
                    {busy ? "Sending…" : "Send to HR"}
                  </button>
                </fieldset>
              </form>
            </details>
          )}

          <p className="bf-muted">
            Requests and replies are private between the employee and HR.
            A reply here does not confirm provider enrolment.
          </p>

          {!loading && !requests.length && (
            <div className="bf-panel bf-empty">
              <h3>No requests yet</h3>
              <p>
                Choose a benefit to ask HR a question or submit a request.
              </p>
            </div>
          )}

          {requests.map(request => (
            <article className="bf-panel bf-request" key={request.id}>
              <header>
                <div className="bf-person">
                  <EmployeeAvatar
                    employeeId={request.employee_id}
                    interactive={false}
                  />
                  <div>
                    <strong>{person(request.employee_id)}</strong>
                    <small>{date(request.created_at)}</small>
                  </div>
                </div>

                <span
                  className="bf-pill"
                  data-state={request.status}
                >
                  {states[request.status]}
                </span>
              </header>

              <h3>{request.benefit_title}</h3>
              <small>
                {request.kind === "question" ? "Question" : "Benefit request"}
              </small>
              <p>{request.message}</p>

              {request.reply && (
                <div className="bf-reply">
                  <strong>
                    HR reply · {person(request.reviewed_by)}
                  </strong>
                  <p>{request.reply}</p>
                  <small>{date(request.updated_at)}</small>
                </div>
              )}

              {manager && (
                <details>
                  <summary>Review &amp; reply</summary>

                  <form
                    key={request.updated_at}
                    onSubmit={event => review(event, request)}
                  >
                    <fieldset disabled={busy}>
                      <label>
                        Status
                        <select
                          name="status"
                          defaultValue={request.status}
                        >
                          {Object.entries(states).map(([key, label]) => (
                            <option value={key} key={key}>{label}</option>
                          ))}
                        </select>
                      </label>

                      <label>
                        Reply to employee
                        <textarea
                          name="reply"
                          maxLength={2000}
                          defaultValue={request.reply}
                        />
                      </label>

                      <button className="bf-primary" type="submit">
                        {busy ? "Saving…" : "Save review"}
                      </button>
                    </fieldset>
                  </form>
                </details>
              )}
            </article>
          ))}
        </>
      )}

      {(offers.length === 100 || requests.length === 100) && (
        <small>
          Showing up to 100 recent benefits and 100 recent requests you can access.
        </small>
      )}

      {!!legacy.length && (
        <details className="bf-panel">
          <summary>Earlier benefits notes ({legacy.length})</summary>
          {legacy.map(row => (
            <article key={row.id}>
              <h4>{row.title}</h4>
              <p>{row.description}</p>
            </article>
          ))}
        </details>
      )}
    </section>
  );
}