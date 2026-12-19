
import {useEffect,useMemo,useRef,useState} from "react";
import {
  Plus,Search,RefreshCw,Download,ChevronRight,
  X,Trash2,ExternalLink,ClipboardList
} from "lucide-react";

import {downloadCsv,safeExternalUrl} from "../lib/reporting.js";
import EmployeeAvatar from "./EmployeeAvatar.jsx";
import RecordInteraction from "./RecordInteraction.jsx";

const STATES=[
  "open","in_progress","blocked","pending_approval",
  "approved","rejected","done","published","archived"
];

const CLOSED=["approved","rejected","done","archived"];

const label=s=>String(s||"open")
  .replaceAll("_"," ")
  .replace(/\b\w/g,c=>c.toUpperCase());

const category=r=>String(r.metadata?.field_value||"").trim();

const amount=r=>{
  const n=Number(r.metadata?.field_value);
  return Number.isFinite(n)&&n>0?n:0;
};

const money=n=>new Intl.NumberFormat("en-ZA",{
  style:"currency",
  currency:"ZAR"
}).format(n);

const date=value=>value?new Date(value).toLocaleDateString("en-ZA",{
  day:"numeric",month:"short",year:"numeric",
  timeZone:"Africa/Johannesburg"
}):"—";

export default function PeopleRecordsWorkspace({
  module,records=[],interactions=[],employees=[],userId,isManager,
  onCreate,onStatus,onDelete,onInteract,onRefresh,onRegisterLocalBack
}){
  const expense=module.id==="people.expenses";
  const learning=module.id==="people.learning";

  const statuses=module.reviewRequired?STATES:
    STATES.filter(s=>!["pending_approval","approved","rejected"].includes(s));

  const title=expense?"Expenses":learning?"Learning Management":"Feedback";
  const action=expense?"Submit Expense":learning?"Add Learning Item":"Share Feedback";

  const root=useRef(null);
  const scroll=useRef(0);

  const [wide,setWide]=useState(false);
  const [query,setQuery]=useState("");
  const [status,setStatus]=useState("all");
  const [topic,setTopic]=useState("all");
  const [scope,setScope]=useState("all");
  const [sort,setSort]=useState("recent");
  const [view,setView]=useState("all");
  const [selectedId,setSelectedId]=useState(null);
  const [detail,setDetail]=useState(false);
  const [create,setCreate]=useState(false);
  const [saving,setSaving]=useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState("");

  const people=useMemo(
    ()=>new Map(employees.map(p=>[p.id,p])),
    [employees]
  );

  const name=id=>people.get(id)?.display_name||"Employee";

  const items=useMemo(
    ()=>records.filter(r=>r.module_id===module.id),
    [records,module.id]
  );

  const ids=useMemo(()=>new Set(items.map(r=>r.id)),[items]);

  const entries=useMemo(()=>{
    const map=new Map();

    for(const i of interactions){
      if(
        ids.has(i.record_id)&&
        i.kind==="completion"&&
        (isManager||i.employee_id===userId)
      ){
        if(!map.has(i.record_id))map.set(i.record_id,new Map());
        map.get(i.record_id).set(i.employee_id,i);
      }
    }

    return map;
  },[interactions,ids,isManager,userId]);

  const completed=r=>entries.get(r.id)?.size||0;
  const published=items.filter(r=>r.status==="published");
  const pending=items.filter(r=>r.status==="pending_approval");
  const sum=rows=>rows.reduce((n,r)=>n+amount(r),0);

  const unresolved=items.filter(r=>
    ["open","in_progress","blocked","pending_approval"].includes(r.status)
  );

  const metrics=expense?[
    ["Total claimed",money(sum(items)),"Visible claim amounts"],
    ["Pending approval",money(sum(pending)),pending.length+" claims awaiting review"],
    ["Approved amount",money(sum(items.filter(r=>r.status==="approved"))),"Approved claims, not payments"],
    ["Claims recorded",items.length,"Visible expense records"]
  ]:learning?[
    ["Published courses",published.length,"Visible published resources"],
    [
      isManager?"Recorded completions":"My completion rate",
      isManager?[...entries.values()].reduce((n,m)=>n+m.size,0):
        published.length?Math.round(published.filter(r=>completed(r)>0).length*100/published.length)+"%":"—",
      isManager?"Loaded course completions":"Published visible courses"
    ],
    [
      "Active learning items",
      items.filter(r=>["open","in_progress","published"].includes(r.status)).length,
      "Visible active resources"
    ],
    [
      "Due learning items",
      items.filter(r=>r.due_date&&!CLOSED.includes(r.status)).length,
      "Open resources with due dates"
    ]
  ]:[
    ["Total feedback given",items.length,"Visible feedback records"],
    ["Private feedback",items.filter(r=>r.visibility==="private").length,"Author and managers"],
    ["Awaiting action",unresolved.length,"Open or pending records"],
    ["Resolved feedback",items.filter(r=>["approved","done","published"].includes(r.status)).length,"Published or resolved"]
  ];

  const topics=[...new Set(items.map(category).filter(Boolean))].sort();

  const filtered=items.filter(r=>
    (status==="all"||r.status===status)
    &&(scope==="all"||r.visibility===scope)
    &&(expense||topic==="all"||category(r)===topic)
    &&(
      view==="all"||
      view==="history"&&CLOSED.includes(r.status)||
      view==="completions"&&completed(r)>0||
      view==="due"&&!!r.due_date
    )
    &&[r.title,r.description,name(r.created_by),category(r)]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a,b)=>sort==="oldest"?
    Date.parse(a.created_at)-Date.parse(b.created_at):
    Date.parse(b.created_at)-Date.parse(a.created_at)
  );

  const selected=filtered.find(r=>r.id===selectedId)||(wide?filtered[0]:null);
  const show=!!selected&&(wide||detail);

  const canCreate=isManager||module.employeeCreate;
  const canUpdate=r=>expense?isManager:(isManager||r.created_by===userId);

  useEffect(()=>{
    const update=()=>setWide((root.current?.clientWidth||0)>=1000);
    update();

    if(typeof ResizeObserver!=="undefined"&&root.current){
      const observer=new ResizeObserver(update);
      observer.observe(root.current);
      return()=>observer.disconnect();
    }

    window.addEventListener("resize",update);
    return()=>window.removeEventListener("resize",update);
  },[]);

  const restore=()=>requestAnimationFrame(
    ()=>window.scrollTo(0,scroll.current)
  );

  useEffect(()=>onRegisterLocalBack?.(()=>{
    if(saving)return true;

    if(create){
      setCreate(false);
      restore();
      return true;
    }

    if(!wide&&detail){
      setDetail(false);
      restore();
      return true;
    }

    return false;
  }),[onRegisterLocalBack,wide,detail,create,saving]);

  useEffect(()=>{
    if(!root.current||typeof MutationObserver==="undefined")return;

    const observer=new MutationObserver(changes=>{
      for(const {target} of changes){
        if(target.dataset.activityTarget==="true"&&target.dataset.peopleRecord){
          setSelectedId(target.dataset.peopleRecord);
          setDetail(true);
          setCreate(false);
        }
      }
    });

    observer.observe(root.current,{
      subtree:true,
      attributes:true,
      attributeFilter:["data-activity-target"]
    });

    return()=>observer.disconnect();
  },[]);

  function choose(r){
    if(create||saving)return;

    scroll.current=window.scrollY;
    setSelectedId(r.id);
    setDetail(true);

    if(!wide)window.scrollTo(0,0);
  }

  function open(){
    if(!canCreate)return;

    scroll.current=window.scrollY;
    setCreate(true);
    setError("");

    if(!wide)window.scrollTo(0,0);
  }

  async function submit(e){
    e.preventDefault();

    if(saving||!canCreate)return;

    setSaving(true);
    setError("");

    try{
      if(await onCreate(module,e)){
        setCreate(false);
        setView("all");
        setStatus("all");
        setQuery("");
        setTopic("all");
        setScope("all");
        setDetail(false);
        restore();
      }
    }catch(e){
      setError(e?.message||"Could not save record.");
    }finally{
      setSaving(false);
    }
  }

  async function refresh(){
    if(refreshing||!onRefresh)return;

    setRefreshing(true);
    setError("");

    try{
      await onRefresh();
    }catch(e){
      setError(e?.message||"Refresh failed.");
    }finally{
      setRefreshing(false);
    }
  }

  const exportRows=()=>{
    if(isManager){
      downloadCsv("techdev-"+module.id.split(".")[1]+".csv",[
        [
          "Title",expense?"Amount (ZAR)":"Category","Status",
          "Visibility","Submitted by","Due date","Created"
        ],
        ...filtered.map(r=>[
          r.title,expense?amount(r):category(r),label(r.status),
          r.visibility,name(r.created_by),r.due_date||"",date(r.created_at)
        ])
      ]);
    }
  };

  const pill=r=>
    <span className="td-eng-status" data-status={r.status}>
      {label(r.status)}
    </span>;

  const author=r=>
    <span className="td-hr-person">
      <EmployeeAvatar employeeId={r.created_by} interactive={false}/>
      <span>{name(r.created_by)}</span>
    </span>;

  const tabs=expense?[
    ["all","Expense Claims"],
    ["history","Claims History"]
  ]:learning?[
    ["all","Learning Catalogue"],
    ["completions","Completions"],
    ["due","Due dates"]
  ]:[];

  const form=(
    <section className="td-eng-card td-eng-inspector">
      <div className="td-eng-card-heading">
        <h2>{action}</h2>

        <button
          type="button"
          className="td-eng-icon-button"
          aria-label="Cancel"
          disabled={saving}
          onClick={()=>{setCreate(false);restore();}}
        ><X size={18}/></button>
      </div>

      <form className="td-eng-form" onSubmit={submit}>
        <label className="td-eng-full">
          <span>{expense?"Claim title":learning?"Learning item":"Feedback title"}</span>
          <input name="title" required maxLength={180}/>
        </label>

        {expense?<>
          <label className="td-eng-full">
            <span>Amount requested (ZAR)</span>
            <input
              name="module_value"
              type="number"
              min="0.01"
              step="0.01"
              required
            />
          </label>

          <input type="hidden" name="status" value="pending_approval"/>
          <input type="hidden" name="visibility" value="private"/>

          <p className="td-eng-note td-eng-full">
            Claims are private and submitted for manager approval.
          </p>
        </>:<>
          <label>
            <span>Category</span>
            <input name="module_value" maxLength={180}/>
          </label>

          <label>
            <span>Status</span>
            <select name="status" defaultValue={learning?"published":"open"}>
              {statuses.map(s=><option key={s} value={s}>{label(s)}</option>)}
            </select>
          </label>

          <label className="td-eng-full">
            <span>Visibility</span>
            <select name="visibility" defaultValue={learning?"company":"private"}>
              <option value="company">Shared with the company</option>
              <option value="private">Only me and managers</option>
            </select>
          </label>
        </>}

        <label className="td-eng-full">
          <span>Details</span>
          <textarea name="description" rows={5} maxLength={5000}/>
        </label>

        <label className="td-eng-full">
          <span>{expense?"Resource or receipt link (optional)":"Resource link (optional)"}</span>
          <input name="resource_url" type="url" maxLength={2000} placeholder="https://"/>
        </label>

        <label className="td-eng-full">
          <span>Due date (optional)</span>
          <input name="due_date" type="date"/>
        </label>

        <div className="td-eng-full td-eng-form-actions">
          <button
            type="button"
            className="td-eng-button"
            disabled={saving}
            onClick={()=>{setCreate(false);restore();}}
          >Cancel</button>

          <button type="submit" className="td-eng-primary" disabled={saving}>
            {saving?"Saving…":"Save Record"}
          </button>
        </div>
      </form>
    </section>
  );

  return (
    <section
      ref={root}
      className="td-engagement-workspace td-people-premium"
      data-module-id={module.id}
    >
      <header className="td-eng-page-header">
        <div className="td-eng-title-block">
          <p>{expense||learning?"People & Growth":"Performance & Reviews"} / {title}</p>

          <div className="td-eng-title-row">
            <h1>{title}</h1>
            <span className="td-eng-count">{items.length} visible</span>
          </div>
        </div>

        <div className="td-eng-header-actions">
          {canCreate&&
            <button
              type="button"
              className="td-eng-primary"
              disabled={create}
              onClick={open}
            ><Plus size={17}/>{action}</button>
          }

          <button
            type="button"
            className="td-eng-icon-button"
            disabled={refreshing}
            aria-label="Refresh"
            onClick={refresh}
          ><RefreshCw size={17} className={refreshing?"td-eng-spinning":""}/></button>
        </div>
      </header>

      {(!create&&!show||wide)&&
        <div className="td-eng-stats">
          {metrics.map(([t,v,n])=>
            <article className="td-eng-stat" key={t}>
              <p>{t}</p>
              <strong>{v}</strong>
              <small>{n}</small>
            </article>
          )}
        </div>
      }

      {!!tabs.length&&
        <nav className="td-eng-tabs" aria-label={title+" views"}>
          {tabs.map(([id,text])=>
            <button
              type="button"
              key={id}
              disabled={create}
              aria-current={view===id?"page":undefined}
              onClick={()=>{setView(id);setDetail(false);}}
            >{text}</button>
          )}
        </nav>
      }

      {error&&<p role="alert" className="td-eng-note">{error}</p>}

      {(!create&&!show||wide)&&
        <div className="td-eng-toolbar">
          <label className="td-eng-search">
            <Search size={16}/>
            <input
              aria-label="Filter records"
              placeholder={"Filter "+title.toLowerCase()+"…"}
              value={query}
              onChange={e=>setQuery(e.target.value)}
            />
          </label>

          <select
            aria-label="Record status"
            value={status}
            onChange={e=>setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            {statuses.map(s=><option key={s} value={s}>{label(s)}</option>)}
          </select>

          {!expense&&
            <select aria-label="Category" value={topic} onChange={e=>setTopic(e.target.value)}>
              <option value="all">All categories</option>
              {topics.map(t=><option key={t}>{t}</option>)}
            </select>
          }

          <select aria-label="Visibility" value={scope} onChange={e=>setScope(e.target.value)}>
            <option value="all">All visibility</option>
            <option value="company">Company-wide</option>
            <option value="private">Private</option>
          </select>

          <select aria-label="Sort" value={sort} onChange={e=>setSort(e.target.value)}>
            <option value="recent">Most recent</option>
            <option value="oldest">Oldest first</option>
          </select>

          {isManager&&
            <button
              type="button"
              className="td-eng-button"
              disabled={!filtered.length}
              onClick={exportRows}
            ><Download size={15}/>Export CSV</button>
          }
        </div>
      }

      <div className={"td-eng-content"+(wide?" td-eng-wide":"")}>

        {(!create&&!show||wide)&&
          <section className="td-eng-card td-eng-list">
            {!filtered.length?
              <div className="td-eng-empty">
                <ClipboardList size={24}/>
                <strong>{items.length?"No matching records":"Nothing here yet"}</strong>
                <p>{items.length?"Try another filter.":"New records will appear here."}</p>
              </div>
            :wide?
              <table className="td-eng-table td-hr-table td-hr-six">
                <thead>
                  <tr>
                    {[
                      "Title",expense?"Amount":"Category",
                      "Status","Visibility","Submitted by","Due date"
                    ].map(h=><th key={h}>{h}</th>)}
                  </tr>
                </thead>

                <tbody>
                  {filtered.map(r=>
                    <tr
                      key={r.id}
                      id={"workplace-"+r.id}
                      data-people-record={r.id}
                      data-selected={selected?.id===r.id&&!create?"true":undefined}
                      onClick={()=>choose(r)}
                    >
                      <td>
                        <button
                          type="button"
                          className="td-eng-record-title"
                          disabled={create}
                          onClick={e=>{e.stopPropagation();choose(r);}}
                        >{r.title}</button>

                        {learning&&<small>{completed(r)} recorded completion(s)</small>}
                      </td>

                      <td>{expense?money(amount(r)):category(r)||"General"}</td>
                      <td>{pill(r)}</td>
                      <td>{r.visibility==="private"?"Private":"Company-wide"}</td>
                      <td>{author(r)}</td>
                      <td>{date(r.due_date)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            :
              <div className="td-eng-mobile-list">
                {filtered.map(r=>
                  <button
                    type="button"
                    className="td-eng-mobile-row"
                    key={r.id}
                    id={"workplace-"+r.id}
                    data-people-record={r.id}
                    onClick={()=>choose(r)}
                  >
                    <span className="td-eng-mobile-copy">
                      <strong>{r.title}</strong>
                      <span>{expense?money(amount(r)):category(r)||"General"}</span>
                      <span className="td-eng-mobile-meta">
                        {pill(r)}
                        <span>{r.visibility==="private"?"Private":"Company-wide"}</span>
                      </span>
                      <small>{name(r.created_by)} · {date(r.created_at)}</small>
                    </span>
                    <ChevronRight size={18}/>
                  </button>
                )}
              </div>
            }
          </section>
        }

        {create?form:show?
          <aside
            className="td-eng-card td-eng-inspector"
            key={selected.id}
            id={!wide?"workplace-"+selected.id:undefined}
            data-people-record={!wide?selected.id:undefined}
          >
            <div className="td-eng-card-heading">
              <h2>{selected.title}</h2>
              {!wide&&
                <button
                  type="button"
                  className="td-eng-icon-button"
                  aria-label="Close details"
                  onClick={()=>{setDetail(false);restore();}}
                ><X size={18}/></button>
              }
            </div>

            <p className="td-eng-note">{date(selected.created_at)}</p>

            <dl className="td-eng-detail-grid">
              <div>
                <dt>Submitted by</dt>
                <dd>{author(selected)}</dd>
              </div>
              <div>
                <dt>{expense?"Amount":"Category"}</dt>
                <dd>{expense?money(amount(selected)):category(selected)||"General"}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <select
                    aria-label="Record status"
                    disabled={!canUpdate(selected)}
                    value={selected.status}
                    onChange={e=>onStatus(selected,e.target.value)}
                  >
                    {statuses.map(s=><option key={s} value={s}>{label(s)}</option>)}
                  </select>
                </dd>
              </div>
              <div>
                <dt>Visibility</dt>
                <dd>{selected.visibility==="private"?"Private":"Company-wide"}</dd>
              </div>
              <div>
                <dt>Due date</dt>
                <dd>{date(selected.due_date)}</dd>
              </div>
            </dl>

            <div className="td-eng-description">
              <h3>Details</h3>
              <p>{selected.description||"No additional details."}</p>
            </div>

            {safeExternalUrl(selected.metadata?.resource_url)&&
              <a
                className="td-eng-button"
                href={safeExternalUrl(selected.metadata.resource_url)}
                target="_blank"
                rel="noopener noreferrer"
              ><ExternalLink size={15}/>Open resource</a>
            }

            {learning&&view==="completions"&&
              <div className="td-eng-description">
                <h3>Recorded completions</h3>
                {[...(entries.get(selected.id)?.values()||[])].map(i=>
                  <p key={i.id}>{name(i.employee_id)} · {date(i.created_at)}</p>
                )}
              </div>
            }

            <RecordInteraction
              record={selected}
              interactions={interactions}
              employees={employees}
              userId={userId}
              isManager={isManager}
              onInteract={onInteract}
            />

            {isManager&&
              <div className="td-eng-inspector-footer">
                <button
                  type="button"
                  className="td-eng-danger"
                  onClick={()=>onDelete(selected)}
                ><Trash2 size={15}/>Delete record</button>
              </div>
            }
          </aside>
        :wide?
          <aside className="td-eng-card td-eng-inspector">
            <div className="td-eng-empty">
              <strong>Record details</strong>
              <p>Select a record to view it.</p>
            </div>
          </aside>
        :null}

      </div>
    </section>
  );
}
