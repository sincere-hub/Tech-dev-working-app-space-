import {useEffect,useRef,useState} from "react";
import {
  Activity,RefreshCw,Network,CheckCircle2,
  AlertTriangle,Clock3,MinusCircle
} from "lucide-react";
import {supabase} from "../lib/supabase.js";
import {workplaceGroups} from "../lib/workplaceModules.js";

const native=[
  ["overview","App shell"],
  ["profile","Identity"],
  ["database","Database"],
  ["tasks","Tasks"],
  ["attendance","Attendance"],
  ["leave","Shifts & leave"],
  ["payslips","Payslips"],
  ["notices","Notices"],
  ["activity","Company activity"],
  ["collaboration.chat","Internal chat"],
  ["collaboration.docs","Knowledge Hub"],
  ["mochi","Mochi"],
  ["platform.operations","Infrastructure"]
].map(([id,title])=>({id,title}));

const known=new Set(native.map(n=>n.id));

const modules=workplaceGroups
        .flatMap(g=>g.modules)
        .filter(m=>m.id!=="culture.perks");

const labels={
  good:"Responding",
  bad:"Error observed",
  warn:"Partial / stale",
  unknown:"Not checked"
};

const icons={
  good:CheckCircle2,
  bad:AlertTriangle,
  warn:Clock3,
  unknown:MinusCircle
};

const format=d=>d
  ?new Date(d).toLocaleString("en-ZA",{
    timeZone:"Africa/Johannesburg",
    dateStyle:"medium",
    timeStyle:"short"
  })
  :"Not observed";

const result=(state,detail)=>({
  state,detail,at:new Date().toISOString()
});

const errorText=e=>e?.message
  ?String(e.message).slice(0,180)
  :"Request failed";

const probeTable=(table,filter)=>()=>{

  let q=supabase.from(table)
    .select("id",{head:true}).limit(1);

  return filter?filter(q):q;
};

const probes=[
  ["profile",async()=>{
    const r=await supabase.auth.getUser();
    if(!r.data?.user&&!r.error)
      throw Error("No authenticated user");
    return r;
  }],
  ["database",probeTable("employees")],
  ["tasks",probeTable("tasks")],
  ["attendance",probeTable("time_entries")],
  ["leave",probeTable("shifts")],
  ["payslips",probeTable("payslips")],
  ["notices",probeTable("announcements")],
  ["activity",probeTable("workplace_records",
    q=>q.eq("module_id","collaboration.activity"))],
  ["collaboration.chat",()=>
    supabase.rpc("td_chat_inbox_v2").range(0,0)],
  ["collaboration.docs",probeTable("workplace_records",
    q=>q.eq("module_id","collaboration.docs"))],
  ["attendance-sound",probeTable("td_attendance_sound_policy")]
];

function KnowledgeEditor(){

  const [rows,setRows]=useState([]);
  const [title,setTitle]=useState("");
  const [body,setBody]=useState("");
  const [editing,setEditing]=useState(null);
  const [published,setPublished]=useState(true);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);

  async function load(){

    const {data,error}=await supabase
      .from("td_mochi_knowledge")
      .select("id,title,body,published,updated_at")
      .order("updated_at",{ascending:false})
      .limit(100);

    if(error)setError(errorText(error));
    else setRows(data||[]);
  }

  useEffect(()=>{void load();},[]);

  function reset(){
    setEditing(null);
    setTitle("");
    setBody("");
    setPublished(true);
  }

  async function save(e){

    e.preventDefault();

    if(busy)return;

    setBusy(true);
    setError("");

    try{

      const values={
        title:title.trim(),
        body:body.trim(),
        published,
        updated_at:new Date().toISOString()
      };

      if(!values.title||!values.body)
        throw Error("Enter a title and guidance.");

      const {error}=editing
        ?await supabase.from("td_mochi_knowledge")
          .update(values).eq("id",editing)
          .select("id").single()
        :await supabase.from("td_mochi_knowledge")
          .insert(values).select("id").single();

      if(error)throw error;

      reset();

      await load();

    }catch(e){

      setError(errorText(e));

    }finally{

      setBusy(false);
    }
  }

  return <details className="td-bp-knowledge">

    <summary>Mochi knowledge library ({rows.length})</summary>

    <p>
      Publish approved, non-confidential guidance.
      Relevant excerpts are sent to OpenAI when Mochi answers.
    </p>

    <form onSubmit={save}>
      <label>Title
        <input required maxLength={120} value={title}
          onChange={e=>setTitle(e.target.value)}/>
      </label>
      <label>Guidance
        <textarea required rows={4} maxLength={2000}
          value={body} onChange={e=>setBody(e.target.value)}/>
      </label>
      <label className="td-bp-check">
        <input type="checkbox" checked={published}
          onChange={e=>setPublished(e.target.checked)}/>
        Published and usable by Mochi
      </label>
      <div>
        <button disabled={busy} type="submit">
          {editing?"Save changes":"Add knowledge"}
        </button>
        {editing&&<button type="button" onClick={reset}>
          Cancel
        </button>}
      </div>
    </form>

    {error&&<p role="alert">{error}</p>}

    <div className="td-bp-knowledge-list">
      {rows.map(row=><article key={row.id}>
        <div>
          <strong>{row.title}</strong>
          <small>
            {row.published?"Published":"Draft"} · {format(row.updated_at)}
          </small>
        </div>
        <button type="button" onClick={()=>{
          setEditing(row.id);
          setTitle(row.title);
          setBody(row.body);
          setPublished(row.published);
        }}>Edit</button>
      </article>)}
    </div>

  </details>;
}

export default function AppBlueprint({role}){

  const [checks,setChecks]=useState({});
  const [events,setEvents]=useState([]);
  const [services,setServices]=useState([]);
  const [selected,setSelected]=useState("overview");
  const [busy,setBusy]=useState(false);
  const [last,setLast]=useState(null);
  const [notice,setNotice]=useState("");

  const running=useRef(false);
  const alive=useRef(true);

  async function refresh(){

    if(running.current||!alive.current||role!=="admin")return;

    running.current=true;
    setBusy(true);
    setNotice("");

    try{

      const next={
        overview:result(
          navigator.onLine?"good":"bad",
          navigator.onLine?"Browser is online.":"Browser is offline."
        )
      };

      // Run lightweight checks in small batches.

      for(let i=0;i<probes.length;i+=3){

        await Promise.all(
          probes.slice(i,i+3).map(async([id,task])=>{

            try{

              const r=await task();

              if(r.error)throw r.error;

              next[id]=result(
                "good",
                "Read-only probe responded; full workflows are not tested."
              );

            }catch(e){

              next[id]=result("bad",errorText(e));
            }
          })
        );
      }

      // Reuse TechDev's existing monitoring infrastructure.

      try{

        const {data,error}=await supabase.rpc("td_ops_snapshot");

        if(error)throw error;

        const svc=Array.isArray(data?.services)
          ?data.services:[];

        const mapped=svc.map(row=>{

          const latest=row.latest;

          const stale=!latest?.checked_at||
            Date.now()-Date.parse(latest.checked_at)>720000;

          return {
            name:row.name,
            state:stale?"warn":
              latest.state==="Responding"?"good":"bad",
            detail:stale?"Monitoring data is stale":
              String(latest.state||"Unknown state")+
              (latest.code?" · HTTP "+latest.code:""),
            at:latest?.checked_at
          };
        });

        if(alive.current)setServices(mapped);

        next["platform.operations"]=result(
          mapped.some(x=>x.state==="bad")
            ?"bad"
            :mapped.length&&mapped.every(x=>x.state==="good")
            ?"good":"warn",
          mapped.length
            ?"Existing scheduled service-monitoring results."
            :"No current service observations."
        );

      }catch(e){

        if(alive.current)setServices([]);

        next["platform.operations"]=result(
          "bad",errorText(e)
        );
      }

      try{

        const {data,error}=await supabase
          .functions.invoke("mochi-chat",{
            body:{action:"health"}
          });

        if(error)throw error;

        next.mochi=result(
          data?.ready?"warn":"bad",
          data?.message||"Model configuration is not verified."
        );

      }catch(e){

        next.mochi=result(
          "bad","Mochi endpoint could not respond: "+errorText(e)
        );
      }

      const {data,error}=await supabase
        .from("td_blueprint_events")
        .select("module_id,category,samples,last_seen")
        .order("last_seen",{ascending:false})
        .limit(200);

      if(alive.current){

        setChecks(next);
        setEvents(error?[]:data||[]);
        setNotice(error?"Application error history could not load.":"");
        setLast(new Date().toISOString());
      }

    }catch(e){

      if(alive.current)
        setNotice("Blueprint refresh failed: "+errorText(e));

    }finally{

      running.current=false;

      if(alive.current)setBusy(false);
    }
  }

  useEffect(()=>{

    alive.current=true;
    void refresh();

    const interval=setInterval(()=>{
      if(!document.hidden&&navigator.onLine)
        void refresh();
    },45000);

    const onFocus=()=>{void refresh();};

    window.addEventListener("focus",onFocus);

    return()=>{
      alive.current=false;
      clearInterval(interval);
      window.removeEventListener("focus",onFocus);
    };

  },[role]);

  if(role!=="admin")
    return <p>Administrator access required.</p>;

  const soundModule={
    id:"attendance-sound",
    title:"Attendance reminder sound"
  };

  const all=Array.from(new Map([
        ...native,
        ...modules,
        {id:"suite",title:"Workspace tools"},
        {id:"manager",title:"Manager tools"},
        {id:"insights",title:"Reports & insights"},
        {id:"notifications",title:"Notifications"},
        {id:"employee-bans",title:"Employee access & bans"},
        {id:"attendance-sound",title:"Attendance reminder sound"}
      ].map(m=>[m.id,m])).values());

  function status(id){

    const recent=events.find(e=>
      e.module_id===id&&
      Date.now()-Date.parse(e.last_seen)<600000
    );

    if(recent)return {
      state:"bad",
      detail:"Recent client-reported "+
        recent.category.replaceAll("_"," "),
      at:recent.last_seen
    };

    return checks[id]||{
      state:"unknown",
      detail:"No dedicated probe or recent error report."
    };
  }

  function node(n){

    const state=status(n.id);
    const Icon=icons[state.state];

    return <button
      key={n.id}
      className={"td-bp-node "+state.state}
      aria-pressed={selected===n.id}
      onClick={()=>setSelected(n.id)}
    >
      <span><Icon size={17}/>{labels[state.state]}</span>
      <strong>{n.title}</strong>
      <small>{state.detail}</small>
    </button>;
  }

  const current=all.find(n=>n.id===selected)
    ||{title:selected};

  const detail=status(selected);

  return <section className="td-blueprint">

    <header className="td-bp-header">
      <div>
        <h1><Network size={25}/> Live app blueprint</h1>
        <p>Read-only dependency checks and sampled runtime errors.</p>
      </div>
      <button onClick={refresh} type="button" disabled={busy}>
        <RefreshCw size={17} className={busy?"td-bp-spin":""}/>
        {busy?"Checking…":"Refresh"}
      </button>
    </header>

    <div className="td-bp-meta">
      <span><Activity size={16}/> Updated {format(last)}</span>
      <span>Refreshes every 45 seconds while open</span>
    </div>

    {notice&&<p role="status">{notice}</p>}

    <div className="td-bp-legend">
      {Object.entries(labels).map(([k,v])=>(
        <span className={k} key={k}><i/>{v}</span>
      ))}
    </div>

    <div className="td-bp-map">

        {/* TD_BLUEPRINT_ALL_MODULES_V2 */}

        <div className="td-bp-root">
          {node(all.find(m=>m.id==="overview"))}
        </div>

        <section className="td-bp-group">
          <h2>Core workspace</h2>

          <div className="td-bp-branches">
            {all.filter(m=>
              m.id!=="overview" &&
              !modules.some(x=>x.id===m.id)
            ).map(node)}
          </div>
        </section>

        {workplaceGroups.map(group=>{
          const entries=modules.filter(m=>
            group.modules.some(x=>x.id===m.id)
          );

          return entries.length>0&&(
            <section
              className="td-bp-group"
              key={group.id}
            >
              <h2>
                {group.label}
                <small> ({entries.length})</small>
              </h2>

              <div className="td-bp-branches">
                {entries.map(node)}
              </div>
            </section>
          );
        })}

      </div>

    <section className="td-bp-inspector" aria-live="polite">
      <div>
        <h2>{current.title}</h2>
        <span className={"td-bp-state "+detail.state}>
          {labels[detail.state]}
        </span>
      </div>
      <p>{detail.detail}</p>
      <small>Last observation: {format(detail.at)}</small>

      {events.filter(e=>e.module_id===selected)
        .slice(0,5).map(e=>(
          <p key={e.category}>
            {e.category.replaceAll("_"," ")} · {e.samples}
            {" "}sampled reports · {format(e.last_seen)}
          </p>
      ))}
    </section>

    

    <section className="td-bp-inspector">
      <h2>Monitored infrastructure</h2>

      {!services.length
        ?<p>No recent service observations available.</p>
        :services.map(s=>(
          <div className="td-bp-service" key={s.name}>
            <strong>{s.name}</strong>
            <span className={"td-bp-state "+s.state}>{s.detail}</span>
            <small>{format(s.at)}</small>
          </div>
        ))}
    </section>

    <section className="td-bp-inspector">
      <h2>Recent reported errors</h2>
      {!events.length
        ?<p>No available error reports.</p>
        :events.slice(0,12).map(e=>(
          <button type="button" className="td-bp-event"
            key={e.module_id+e.category}
            onClick={()=>setSelected(e.module_id)}>
            <span>{e.module_id} · {e.category.replaceAll("_"," ")}</span>
            <small>{format(e.last_seen)}</small>
          </button>
        ))}
    </section>

    <KnowledgeEditor/>

    <p className="td-bp-footnote">
      A responding probe is not proof that every workflow works.
      Unchecked modules remain unverified. Browser errors are sampled
      and may not reach the server when offline.
    </p>

  </section>;
}
