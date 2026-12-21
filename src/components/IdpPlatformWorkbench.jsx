import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import {ArrowLeft,Boxes,Cloud,GitBranch,Plus,RefreshCw,Server,X} from "lucide-react";
import {supabase} from "../lib/supabase.js";
import {activeEnvironmentCount,deployTimes} from "../lib/idpPlatform.js";
import {ServiceCatalog,ServiceInspector} from "./IdpServicePane.jsx";
import {EnvironmentInspector,EnvironmentList} from "./IdpEnvironmentsPane.jsx";
import {ScaffoldInspector,ScaffoldList,starterCount} from "./IdpScaffoldingPane.jsx";
import "./idp-platform-workbench.css";

const tabs = [
  {id:"services",label:"Service catalog",Icon:Boxes,cta:"Register service"},
  {id:"environments",label:"Self-service environments",Icon:Server,cta:"Provision environment"},
  {id:"scaffolding",label:"Scaffolding",Icon:GitBranch,cta:"Choose template"}
];
const empty={admin:false,services:[],providers:[],environments:[]};
async function result(query){
  const {data,error}=await query;
  if(error)throw Error(error.message);
  return data;
}
async function invoke(fn,action,body={}){
  const {data,error}=await supabase.functions.invoke(fn,{body:{action,...body}});
  if(error){
    const detail=await error.context?.json?.().catch(()=>null);
    throw Error(detail?.error || (error.context?.status===404?"Deploy the "+fn+" function in Supabase first.":error.message));
  }
  return data;
}
async function tableRows(table,columns,signal){
  const rows=[];
  for(let offset=0;offset<=5000;offset+=500){
    const page=await result(supabase.from(table).select(columns).order("id").range(offset,offset+499).abortSignal(signal));
    if(!Array.isArray(page)||rows.length+page.length>5000) throw Error("The IDP list could not be loaded completely.");
    rows.push(...page);
    if(page.length<500)return rows;
  }
  throw Error("The IDP list exceeds the supported row limit.");
}
function useWorkbench(userId){
  const [state,setState]=useState({data:null,loading:true,error:""});
  const [version,reload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setState(prev=>({...prev,loading:true,error:""}));
    (async()=>{
      try{
        if(!supabase) throw Error("Connect Supabase to load the developer platform.");
        const {data:auth,error}=await supabase.auth.getSession();
        if(error||auth.session?.user.id!==userId)throw Error("Sign in again to open the developer platform.");
        const [admin,services,providers,environments]=await Promise.all([
          result(supabase.rpc("td_idp_admin").abortSignal(controller.signal)),
          tableRows("td_idp_services","*",controller.signal),
          tableRows("td_idp_providers","id,name,kind,owner_ref,endpoint,tested_at",controller.signal),
          tableRows("td_idp_environments","*",controller.signal)
        ]);
        if(!controller.signal.aborted)setState({loading:false,error:"",data:{admin:Boolean(admin),
          services:services.filter(row=>!row.removed_at),providers,environments:environments.filter(row=>!row.removed_at)}});
      }catch(err){
        if(!controller.signal.aborted)setState(previous=>({...previous,loading:false,error:err.message||"Could not load the developer platform."}));
      }
    })();
    return()=>controller.abort();
  },[userId,version]);
  const refresh=useCallback(()=>reload(v=>v+1),[]);
  return {...state,refresh};
}
function useSmallInspector(){
  const [small,setSmall]=useState(()=>window.matchMedia("(max-width: 1140px)").matches);
  useEffect(()=>{
    const query=window.matchMedia("(max-width: 1140px)");
    const update=()=>setSmall(query.matches);
    update();query.addEventListener("change",update);
    return()=>query.removeEventListener("change",update);
  },[]);
  return small;
}
function ProviderInspector({providers,onDirty,onCancel,onRun,onAdopt,busy,canLeave}){
  const [key,setKey]=useState("");
  const [editing,setEditing]=useState("");
  const row=providers.find(item=>String(item.id)===editing);
  const [kind,setKind]=useState(row?.kind||"render");
  function choose(id){
    if(id===editing)return;
    if(!canLeave())return;
    onDirty(false);
    setEditing(id);setKey("");setKind(providers.find(x=>String(x.id)===id)?.kind||"render");
  }
  async function save(event){
    event.preventDefault();
    const v=new FormData(event.currentTarget);
    const owner=String(v.get("owner_ref")||"").trim();
    if(kind==="render"&&!/^tea-[a-z0-9]+$/i.test(owner)){
      event.currentTarget.elements.owner_ref.setCustomValidity("Enter the Render workspace owner ID (tea-…).");
      event.currentTarget.reportValidity();
      return;
    }
    let saved=false;
    const ok=await onRun(async()=>{
      const id=await result(supabase.rpc("td_idp_save_provider",{
        p_name:String(v.get("name")||"").trim(),p_kind:kind,
        p_endpoint:String(v.get("endpoint")||"").trim(),p_owner:owner,p_key:key,p_id:row?.id||null
      }));
      saved=true;
      setKey("");
      onDirty(false);
      try{await invoke("idp-environments","test",{id});}
      catch(err){throw Error("Connection saved, but the test failed: "+err.message);}
    },"Provider connection saved and tested.");
    if(ok&&saved)onCancel(true);
  }
  return <>
    <div className="td-platform-inspector-copy"><h3>Provider connections</h3><p>Render handles static website previews here. APIs and workers need a compatible webhook.</p></div>
    <div className="td-platform-actions">
      <button onClick={onAdopt} disabled={busy}>Connect existing Render workspace</button>
      {row&&<button disabled={busy} onClick={()=>onRun(()=>invoke("idp-environments","test",{id:row.id}),"Connection test passed.")}>Test connection</button>}
    </div>
    <label className="td-platform-field">Connection<select value={editing} onChange={e=>choose(e.target.value)} disabled={busy}><option value="">Add connection</option>{providers.map(item=><option key={item.id} value={item.id}>{item.name} · {item.tested_at?"tested":"not tested"}</option>)}</select></label>
    <form key={editing} onSubmit={save} onChange={()=>onDirty(true)}>
      <fieldset className="td-platform-form" disabled={busy}>
        <label>Connection name<input name="name" required maxLength={100} defaultValue={row?.name}/></label>
        <label>Adapter<select value={kind} onChange={e=>setKind(e.target.value)}><option value="render">Render</option><option value="webhook">HTTPS webhook</option></select></label>
        {kind==="render"?<label>Render workspace owner ID<input name="owner_ref" required placeholder="tea-…" defaultValue={row?.owner_ref||""} onInput={e=>e.currentTarget.setCustomValidity("")}/></label>:<label>Webhook endpoint<input name="endpoint" type="url" required placeholder="https://provider.example.com/idp" defaultValue={row?.endpoint||""}/></label>}
        <label>{row?"New credential (optional)":"API key or webhook token"}<input name="credential" required={!row} type="password" autoComplete="new-password" maxLength={4096} value={key} onChange={e=>setKey(e.target.value)}/></label>
      </fieldset>
      <p>Credentials are sent to the existing Vault-backed connection API. They are not shown again in this panel.</p>
      <div className="td-platform-actions"><button type="button" onClick={()=>onCancel()} disabled={busy}>Cancel</button><button type="submit" data-primary="true" disabled={busy}>Save and test connection</button></div>
    </form>
  </>;
}
export default function IdpPlatformWorkbench({userId,employees=[],onBack,onRegisterLocalBack}){
  const workbench=useWorkbench(userId);
  const {data,loading,error,refresh}=workbench;
  const {services,providers,environments,admin}=data||empty;
  const [tab,setTab]=useState("services");
  const [panel,setPanel]=useState(null);
  const [selectedTemplate,setSelectedTemplate]=useState("");
  const [prefill,setPrefill]=useState(null);
  const [telemetry,setTelemetry]=useState({});
  const [repoData,setRepoData]=useState(null);
  const [repoLoading,setRepoLoading]=useState(false);
  const [repoError,setRepoError]=useState("");
  const [message,setMessage]=useState("");
  const [failure,setFailure]=useState("");
  const readAt=useRef(new Map());
  const [busy,setBusy]=useState(false);
  const dialog=useRef(null);
  const inactive=useRef(false);
  const mutating=useRef(false);
  const fetchingRepos=useRef(false);
  const dirty=useRef(false);
  const templateList=useRef(null);
  const small=useSmallInspector();
  const onDirty=useCallback(value=>{dirty.current=value;},[]);
  const syncBusy=useCallback(value=>{mutating.current=value;setBusy(value);},[]);
  const setDetails=useCallback((id,details)=>setTelemetry(t=>({...t,[id]:details})),[]);
  const repositories=useCallback((action,body)=>invoke("idp-repositories",action,body),[]);
  useEffect(()=>{
    let active=true;
    if(!data)return;
    const now=Date.now(),renderIds=new Set(data.providers.filter(p=>p.kind==="render"&&p.tested_at).map(p=>p.id));
    const need=data.environments.filter(row=>row.external_id&&renderIds.has(row.provider_id)&&
      (data.admin||row.requested_by===userId)&&!["deleted","deleting","rejected"].includes(row.status)&&
      now-(readAt.current.get(row.id)||0)>60000).slice(0,8);
    async function lane(rows){
      for(const row of rows){
        if(!active)return;
        readAt.current.set(row.id,now);
        try{
          const value=await invoke("idp-environments","details",{id:row.id});
          if(active&&value?.provider_connected!==undefined)setDetails(row.id,value);
        }catch{} // Older or unavailable adapters leave telemetry explicitly unreported.
      }
    }
    void lane(need.filter((_,i)=>i%2===0));void lane(need.filter((_,i)=>i%2===1));
    return()=>{active=false;};
  },[data,userId,setDetails]);
  useEffect(()=>{inactive.current=false;return()=>{inactive.current=true;};},[]);
  useEffect(()=>{
    const unload=event=>{if(dirty.current||mutating.current){event.preventDefault();event.returnValue="";}};
    window.addEventListener("beforeunload",unload);
    return()=>window.removeEventListener("beforeunload",unload);
  },[]);

  const canLeave=useCallback(()=>!mutating.current&&(!dirty.current||window.confirm("Discard unsaved IDP changes?")),[]);
  const close=useCallback((confirmed=false)=>{
    if(confirmed!==true&&!canLeave())return false;
    onDirty(false);setFailure("");setPanel(null);setPrefill(null);
    return true;
  },[canLeave,onDirty]);
  useEffect(()=>onRegisterLocalBack?.(()=>{
    if(panel){close();return true;}
    return !canLeave();
  }),[onRegisterLocalBack,panel,close,canLeave]);
  useLayoutEffect(()=>{
    const node=dialog.current;
    if(!node)return;
    if(node.open)node.close();
    if(small&&panel)node.showModal();
    if(!small)node.show();
  },[small,Boolean(panel)]);
  function open(type,id=null,{confirmed=false}={}){
    if(!confirmed&&!canLeave())return;
    onDirty(false);setFailure("");setPanel({type,id});
    if(type==="service")setPrefill(previous=>previous&&typeof previous==="object"&&String(previous.recordId)!==String(id)?null:previous);
  }
  function changeTab(next){
    if(tab===next||!close())return;
    setTab(next);
  }
  function leaveModule(){
    if(!canLeave())return;
    onDirty(false);onBack?.();
  }
  async function onRun(job,success){
    if(mutating.current)return false;
    syncBusy(true);setFailure("");setMessage("");
    try{
      await job();
      if(inactive.current)return false;
      setMessage(success||"Saved.");
      return true;
    }catch(err){
      if(!inactive.current)setFailure(err.message||"This action could not be completed.");
      return false;
    }finally{
      if(!inactive.current){syncBusy(false);refresh();}
    }
  }
  async function loadRepos(){
    if(fetchingRepos.current)return;
    fetchingRepos.current=true;setRepoLoading(true);setRepoError("");
    try{
      const response=await repositories("inventory");
      if(!inactive.current)setRepoData(response);
    }catch(err){
      if(!inactive.current)setRepoError(err.message||"Could not read connected repositories.");
    }finally{
      fetchingRepos.current=false;
      if(!inactive.current)setRepoLoading(false);
    }
  }
  function request(serviceId){
    if(!canLeave())return;
    setPrefill(serviceId||null);setTab("environments");open("provision",null,{confirmed:true});
  }
  const catalogGuard=()=>{
    if (!canLeave())return false;
    if (dirty.current){close(true);}
    return true;
  };
  async function saveService(build){
    let savedId;
    const ok=await onRun(async()=>{
      const payload=build();
      savedId=await result(supabase.rpc("td_idp_save_service",{p:payload}));
    }, panel?.id?"Service updated.":"Service registered.");
    if(ok){
      onDirty(false);setPrefill(null);
      if(typeof savedId==="string"&&!small){open("service",savedId,{confirmed:true});}
      else close(true);
    }
  }
  function scaffolded(notice,registered,metadata){
    setMessage(notice+(registered?.metadata_notice?" "+registered.metadata_notice:""));onDirty(false);
    if(registered?.service_id&&admin&&metadata&&!registered.metadata_applied){
      setPrefill({slug:metadata.slug,title:metadata.name,owner_id:metadata.owner||undefined,lifecycle:metadata.lifecycle,description:metadata.description,recordId:registered.service_id});setTab("services");
      open("service",registered.service_id,{confirmed:true});onDirty(true);
    }else if(registered?.service_id){
      setTab("services");open("service",registered.service_id,{confirmed:true});
    }
    else close(true);
    refresh();
  }
  const current=tabs.find(item=>item.id===tab);
  const tested=providers.filter(row=>row.tested_at);
  const service=panel?.type==="service"?services.find(row=>String(row.id)===String(panel.id)):null;
  const environment=panel?.type==="environment"?environments.find(row=>String(row.id)===String(panel.id)):null;
  const times=deployTimes(environments,telemetry);
  const actionLoading=loading&&!data;
  return <section className="td-platform" aria-label="Internal Developer Platform">
    <header className="td-platform-header">
      <div><button type="button" className="td-platform-back" onClick={leaveModule}><ArrowLeft size={15}/> Back</button><p>TECHDEV / DEVELOPER TOOLS</p>
        <h1>Internal Developer Platform</h1></div>
      <div className="td-platform-actions">
        <button type="button" onClick={refresh} disabled={busy||loading}><RefreshCw size={16}/> {loading?"Refreshing…":"Refresh"}</button>
        {tab==="services"&&admin&&<button data-primary="true" type="button" disabled={busy} onClick={()=>open("register")}><Plus size={16}/> {current.cta}</button>}
        {tab==="environments"&&data&&<button data-primary="true" type="button" disabled={busy} onClick={()=>request(null)}><Plus size={16}/> {current.cta}</button>}
        {tab==="scaffolding"&&<button data-primary="true" type="button" disabled={busy} onClick={()=>templateList.current?.querySelector("button")?.focus()}><GitBranch size={16}/> {current.cta}</button>}
      </div>
    </header>
    <div className="td-platform-layout">
      <nav aria-label="Developer platform sections" className="td-platform-nav">
        {tabs.map(({id,label,Icon})=><button type="button" key={id} aria-current={tab===id?"page":undefined} disabled={busy} onClick={()=>changeTab(id)}><Icon size={17} aria-hidden="true"/>{label}</button>)}
      </nav>
      <div className="td-platform-canvas">
        <dl className="td-platform-kpis" aria-busy={actionLoading}>
          <div><dt>Registered services</dt><dd>{data?services.length:"—"}</dd></div>
          <div><dt>Active environments</dt><dd>{data?activeEnvironmentCount(environments):"—"}</dd></div>
          <div><dt>Templates available</dt><dd>{starterCount}</dd><small>Built-in starters</small></div>
          <div><dt>Provider status</dt><dd><Cloud size={18} aria-hidden="true"/> {data?(tested.length?tested.length+" tested":providers.length?"Not tested":"Not connected"):"Not reported"}</dd><small>{tested[0]?.name||"No current health claim"}</small></div>
        </dl>
        {message&&<p className="td-platform-message" role="status">{message}</p>}
        {failure&&(!small||!panel)&&<p className="td-platform-alert" role="alert">{failure}</p>}
        {error&&<div className="td-platform-alert" role="alert"><strong>Could not refresh the platform.</strong> {error}{data?" Showing the last loaded data.":""}</div>}
        {actionLoading?<div className="td-platform-skeleton" role="status"><span>Loading developer platform…</span><i/><i/><i/></div>:
          <div className="td-platform-split">
            <div className="td-platform-list-panel">
              <h2>{current.label}</h2>
              {tab==="services"&&data&&<ServiceCatalog services={services} employees={employees} selectedId={service?.id} times={times}
                onSelect={(id,confirmed)=>open("service",id,{confirmed})} onRefresh={refresh} busy={busy||loading}
                repoData={repoData} repoError={repoError} repoLoading={repoLoading} onLoadRepos={loadRepos} onProviders={()=>open("providers")}
                admin={admin} canLeave={catalogGuard} invoke={repositories} onRun={onRun} onImported={id=>open("service",id,{confirmed:true})}/>}
              {tab==="environments"&&data&&<EnvironmentList rows={environments} services={services} providers={providers}
                telemetry={telemetry} onProviders={admin?()=>open("providers"):undefined} current={environment} onSelect={row=>open("environment",row?.id??row)}/>}
              {tab==="scaffolding"&&<div ref={templateList}><ScaffoldList current={selectedTemplate}
                onSelect={key=>{if(!canLeave())return;setSelectedTemplate(key);open("scaffold",key,{confirmed:true});}}/></div>}
              {!data&&tab!=="scaffolding"&&<p>Apply the IDP database setup to this Supabase project, then refresh.</p>}
            </div>
            <dialog ref={dialog} className="td-platform-inspector" aria-label="Developer platform inspector"
              onCancel={event=>{event.preventDefault();close();}} onClick={event=>{if(small&&event.target===event.currentTarget) close();}}>
              <div className="td-platform-inspector-inner">
                {panel&&<div className="td-platform-inspector-bar"><strong>Inspector</strong><button type="button" onClick={()=>close()} aria-label="Close inspector" disabled={busy}><X size={16}/></button></div>}
                {failure&&small&&panel&&<p className="td-platform-alert" role="alert">{failure}</p>}
                {!panel&&<p className="td-platform-empty">Select a {tab==="services"?"service":tab==="environments"?"request":"template"} to see its details.</p>}
                {panel?.type==="providers"&&admin&&<ProviderInspector providers={providers} onDirty={onDirty} onCancel={close} onRun={onRun} busy={busy} canLeave={canLeave}
                  onAdopt={()=>onRun(async()=>{const value=await repositories("list",{adopt_render:true});setRepoData(value);if(value.notice)throw Error(value.notice);if(!value.providers?.some(p=>p.kind==="render"))throw Error("No Render workspace was connected. Set the owner ID and credential below.");},"Existing Render workspace connected.")}/>}
                {(panel?.type==="register"||service)&&<ServiceInspector key={panel.id||"new"} row={service&&typeof prefill==="object"&&String(prefill?.recordId)===String(service.id)?{...service,...prefill,owner_id:prefill.owner_id||service.owner_id}:service}
                  employees={employees} userId={userId} admin={admin} busy={busy} onDirty={onDirty} onSave={saveService} onCancel={()=>{if(close())setPrefill(null);}} onProvision={request}/>}
                {(panel?.type==="provision"||environment)&&<EnvironmentInspector key={panel.id||"new"} row={environment} services={services}
                  providers={providers} userId={userId} admin={admin} busy={busy} onRun={onRun} onDirty={onDirty} onCancel={close}
                  prefill={typeof prefill==="string"?prefill:null} onTelemetry={setDetails}/>}
                {panel?.id&&!service&&!environment&&panel.type!=="scaffold"&&<p role="status">{loading?"Loading selection…":"This record is not in the current catalog. Refresh to check again."}</p>}
                {panel?.type==="scaffold"&&<><ScaffoldInspector key={selectedTemplate} templateKey={selectedTemplate} employees={employees}
                  userId={userId} services={services} admin={admin} onDirty={onDirty} onBusy={syncBusy} onCreated={scaffolded} onCancel={close} onCatalogChange={refresh}
                  repoData={repoData} onLoadRepos={loadRepos}/>{repoError&&<p role="alert" className="td-platform-alert">{repoError}</p>}</>}
              </div>
            </dialog>
          </div>}
      </div>
    </div>
  </section>;
}
