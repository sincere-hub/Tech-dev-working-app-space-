import {useCallback,useEffect,useRef,useState} from "react";
import {Code2,FileCode2,GitBranch,History} from "lucide-react";
import {supabase} from "../lib/supabase.js";
import {downloadProject} from "../lib/idpScaffolding.js";
import {scaffoldFiles,templates,validateScaffoldDraft} from "../lib/idpScaffoldDraft.js";
import {dateLabel,employeeLabel,lifecycles,queryMatches} from "../lib/idpPlatform.js";
import "./idp-scaffold-durable.css";

export const starterCount=templates.length;
const stacks=["Full-stack","Frontend","API","Worker"];
const names={website:"Website",api:"API",worker:"Worker"};
const active=new Set(["queued","generating","registering"]);
const running=job=>Boolean(job&&active.has(job.status)&&!job.retryable);
const asText=x=>String(x??"");
const detailMessage=e=>e?.message||"The Scaffolding service could not complete this request.";
async function endpoint(path,method="GET",body,key){
 if(!supabase)throw Error("Connect Supabase to use server scaffolding.");
 const {data,error}=await supabase.functions.invoke("idp-scaffolds/"+path,{
  method,...(body===undefined?{}:{body}),...(key?{headers:{"Idempotency-Key":key}}:{})
 });
 if(error){
  const details=await error.context?.json?.().catch(()=>null);
  const status=error.context?.status;
  const next=Error(details?.error||(status===404?"The Scaffolding API or record was not found. Check the Edge function deployment.":error.message));
  next.status=status;
  if(details?.job)next.job=details.job;
  throw next;
 }
 return data;
}
async function inspectTemplate(repo){
 const {data,error}=await supabase.functions.invoke("idp-repositories",{body:{action:"inspect",repo}});
 if(error){const details=await error.context?.json?.().catch(()=>null);throw Error(details?.error||error.message);}
 return data;
}
function remoteName(value){
 const s=asText(value);
 return /^https:\/\/github\.com\/[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(s)?s:"";
}
function templateInfo(item,backend){
 const tracked=backend?.usageTracked===true&&Number.isInteger(backend.usageCount)&&backend.usageCount>=0;
 return {...item,usageTracked:tracked,usageCount:tracked?backend.usageCount:undefined};
}
export function ScaffoldList({current,onSelect}){
 const [query,setQuery]=useState(""),[stack,setStack]=useState("");
 const [remote,setRemote]=useState([]),[loading,setLoading]=useState(true);
 useEffect(()=>{
  let keep=true;
  const timer=setTimeout(()=>{
   if(keep)setLoading(true);
   endpoint("templates?search="+encodeURIComponent(query)+"&stack="+encodeURIComponent(stack)).then(data=>{
     if(keep)setRemote(Array.isArray(data?.templates)?data.templates:[]);
   }).catch(()=>{if(keep)setRemote([]);}).finally(()=>{if(keep)setLoading(false);});
  },180);
  return()=>{keep=false;clearTimeout(timer);};
 },[query,stack]);
 const visible=templates.filter(item=>(!stack||item.stack===stack)&&queryMatches([item.name,item.summary,item.stack,item.serviceType,...item.tags,"TechDev"],query));
 return <section aria-label="Starter templates">
   <div className="td-platform-toolbar">
    <label>Search templates<input type="search" value={query} placeholder="Name, stack or maintainer" onChange={e=>setQuery(e.target.value)}/></label>
    <label>Stack<select value={stack} onChange={e=>setStack(e.target.value)}><option value="">All stacks</option>{stacks.map(value=><option key={value}>{value}</option>)}</select></label>
   </div>
   {loading&&<p role="status" className="td-scaffold-subtle">Checking template usage…</p>}
   <div className="td-platform-template-grid">{visible.map(source=>{
     const item=templateInfo(source,remote.find(entry=>entry.id===source.id));
     return <button type="button" className="td-platform-template" aria-pressed={current===item.id} key={item.id} onClick={()=>onSelect(item.id)}>
       <strong>{item.name}</strong><span>{item.summary}</span><span>{item.tags.join(" · ")}</span><span>{names[item.serviceType]} · TechDev</span>
       <small>{item.usageTracked?item.usageCount+" registered uses":"Usage not tracked"}</small>
     </button>;
   })}</div>
   {!visible.length&&<div className="td-platform-empty"><strong>No templates match these filters</strong><p>Try a different search or stack.</p><button onClick={()=>{setQuery("");setStack("");}} type="button">Clear filters</button></div>}
 </section>;
}
function fresh(template,userId){
 return {templateId:template.id,slug:"",displayName:"",ownerId:userId||"",lifecycle:"development",org:"",
  description:"",createRemoteRepo:false,variables:Object.fromEntries(template.variablesSchema.map(v=>[v.name,v.defaultValue]))};
}
async function keyFor(payload,actor,keys){
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(payload))))).map(n=>n.toString(16).padStart(2,"0")).join("");
 const slot="td-idp-scaffold:"+actor+":"+fingerprint;
 let key=keys.get(slot);
 try{key||=sessionStorage.getItem(slot);}catch{}
 key||=crypto.randomUUID();
 keys.set(slot,key);
 try{sessionStorage.setItem(slot,key);}catch{}
 return key;
}
function Progress({job,waiting,onRetry,onRefresh,onOpen}){
 if(!job)return null;
 const href=remoteName(job.repositoryUrl);
 return <section aria-label="Scaffold job progress" className="td-scaffold-progress">
  <div className="td-platform-actions"><strong>{job.slug||"Scaffold job"}</strong><span className="td-platform-pill" data-state={job.status==="completed"?"ready":job.status==="failed"?"failed":"building"}>{job.status.replaceAll("_"," ")}</span></div>
  <small>{job.updatedAt?dateLabel(job.updatedAt):""}</small>
  <ol>{(job.steps||[]).map((step,i)=><li key={(step.name||step.step||i)+":"+i}>{step.name||step.step} · {step.status}</li>)}</ol>
  {href&&<p>Repository confirmed: <a href={href} target="_blank" rel="noopener noreferrer">{href.replace("https://github.com/","")}</a></p>}
  {job.serviceId&&<p>Catalog registration confirmed.</p>}
  {job.error&&<p className="td-platform-alert" role="alert">{job.error}</p>}
  {href&&!job.serviceId&&<p>The repository is kept. Retrying registration does not create or delete a repo.</p>}
  {job.phase==="unknown"&&<p>The outcome is not confirmed. Check GitHub or the catalog before taking another action.</p>}
  <div className="td-platform-actions">
   <button type="button" disabled={waiting} onClick={onRefresh}>Refresh job</button>
   {job.retryable&&<button type="button" data-primary="true" disabled={waiting} onClick={onRetry}>Retry registration</button>}
   {job.status==="completed"&&job.serviceId&&<button type="button" onClick={onOpen}>Open service in catalog</button>}
  </div>
 </section>;
}
export function ScaffoldInspector({templateKey,employees=[],services=[],userId,admin,onDirty,onBusy,onCreated,onCancel,onCatalogChange}){
 const template=templates.find(x=>x.id===templateKey);
 const [draft,setDraft]=useState(()=>fresh(template,userId)),[mode,setMode]=useState("local");
 const [page,setPage]=useState("configure"),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const [issues,setIssues]=useState({}),[snapshot,setSnapshot]=useState(null),[file,setFile]=useState("");
 const [server,setServer]=useState(null),[serverLoading,setServerLoading]=useState(true),[serverFailed,setServerFailed]=useState(false);
 const [remote,setRemote]=useState(""),[remoteInfo,setRemoteInfo]=useState(null),[checking,setChecking]=useState(false);
 const [job,setJob]=useState(null),[jobs,setJobs]=useState([]),[waiting,setWaiting]=useState(false);
 const keys=useRef(new Map()),busy=useRef(false),alive=useRef(true),lastSync=useRef(null),dirty=useRef(false);
 const eligible=employees.filter(person=>!person.is_banned);
 const remoteTemplates=server?.remoteTemplates||server?.remote_templates||server?.repositories||[];
 const serverNotices=(Array.isArray(server?.notices)?server.notices:[server?.notices]).filter(value=>typeof value==="string"&&value);
 const clientKind=template.serviceType;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const refreshJobs=useCallback(async()=>{
   try{const data=await endpoint("scaffolds");if(alive.current)setJobs(Array.isArray(data?.jobs)?data.jobs:[]);}catch{}
 },[]);
 const readServer=useCallback(async()=>{
   setServerLoading(true);setServerFailed(false);
   try{const data=await endpoint("templates");if(alive.current)setServer(data);}
   catch{if(alive.current)setServerFailed(true);}
   finally{if(alive.current)setServerLoading(false);}
 },[]);
 useEffect(()=>{void readServer();void refreshJobs();},[readServer,refreshJobs]);
 useEffect(()=>{
  let keep=true;
  setRemoteInfo(null);
  setChecking(Boolean(remote&&mode==="github"));
  if(remote&&mode==="github")inspectTemplate(remote).then(info=>{
    if(keep){setRemoteInfo(info);if(info?.config)setDraft(prev=>({...prev,variables:{...prev.variables,buildCommand:info.config.build_command||prev.variables.buildCommand,publishDir:info.config.publish_dir||prev.variables.publishDir}}));}
  }).catch(e=>{if(keep)setError(detailMessage(e));}).finally(()=>{if(keep)setChecking(false);});
  return()=>{keep=false;};
 },[remote,mode]);
 const chooseJob=useCallback(async(id,options={})=>{
  try{const result=await endpoint("scaffolds/"+encodeURIComponent(id));if(alive.current){setJob(result.job);if(!options.quiet)setPage("progress");}}
  catch(e){if(alive.current&&!options.quiet)setError(detailMessage(e));}
 },[]);
 useEffect(()=>{
  if(!running(job))return;
  const handle=setInterval(()=>{if(document.visibilityState==="visible")void chooseJob(job.jobId,{quiet:true});},2200);
  return()=>clearInterval(handle);
 },[job?.jobId,job?.status,job?.retryable,chooseJob]);
 useEffect(()=>{
  if(job?.status==="completed"&&job.serviceId&&lastSync.current!==job.jobId){
   lastSync.current=job.jobId;
   onCatalogChange?.();
   void refreshJobs();
  }
 },[job?.status,job?.serviceId,job?.jobId,onCatalogChange,refreshJobs]);
 function mark(){
   dirty.current=true;onDirty?.(true);setSnapshot(null);setError("");setIssues({});setNotice("");
 }
 function update(name,value){mark();setDraft(prev=>({...prev,[name]:value}));}
 function reset(){
   if(dirty.current&&!window.confirm("Discard this template draft?"))return;
   dirty.current=false;onDirty?.(false);setDraft(fresh(template,userId));setMode("local");setRemote("");setIssues({});setError("");setNotice("");setSnapshot(null);setPage("configure");
 }
 function chooseMode(next){
   mark();setRemote("");setMode(next);
   setDraft(prev=>({...prev,org:"",createRemoteRepo:next==="github",variables:fresh(template,userId).variables}));
 }
 function preview(e){
   e?.preventDefault();setError("");setNotice("");
   const result=validateScaffoldDraft(draft,{services,allowExisting:mode==="local"});
   setIssues(result.errors);
   if(!result.valid){setPage("configure");setError("Correct the highlighted fields before previewing.");return;}
   if(mode==="github"&&(!remote||checking||!remoteInfo?.is_template||remoteInfo.config?.kind!==clientKind||!remoteInfo.config?.build_command?.trim()||!remoteInfo.config?.publish_dir?.trim())){
     setError("Choose an approved GitHub template with matching service type and complete build settings.");return;
   }
   try{
     const commands=result.value.variables;
     const remoteConfig=mode==="github"?{
      outputRepository:"https://github.com/"+result.value.org+"/"+result.value.slug,visibility:"private",template:remote,
      branch:remoteInfo.branch,projectFolder:remoteInfo.config.root_dir||".",serviceType:clientKind,
      buildCommand:commands.buildCommand,publishDirectory:commands.publishDir,
      copiedFiles:"GitHub copies the verified template’s default branch. Local starter files and local port overrides are not pushed."
     }:null;
     const files=remoteConfig?{"remote-plan.json":JSON.stringify(remoteConfig,null,2)+"\n"}:scaffoldFiles(result.value);
     setSnapshot({request:result.value,files,remoteConfig});setFile(remoteConfig?"remote-plan.json":"catalog-info.yaml");setPage("preview");
   }catch(e){setError(detailMessage(e));}
 }
 async function execute(){
   if(!snapshot||busy.current)return;
   if(mode==="local"){
    try{downloadProject(snapshot.request.slug,snapshot.files);dirty.current=false;onDirty?.(false);setNotice("Starter ZIP downloaded. Nothing was registered or sent to GitHub.");}
    catch(e){setError(detailMessage(e));}
    return;
   }
   if(!admin||serverFailed||!server)return;
   if(mode==="github"&&!server.remote_enabled)return;
   const payload={...snapshot.request,...(snapshot.remoteConfig?{remoteTemplate:remote,branch:remoteInfo.branch,root:remoteInfo.config.root_dir||""}:{})};
   busy.current=true;setWaiting(true);onBusy?.(true);setError("");setNotice("");setJob(null);setPage("progress");
   try{
    const key=await keyFor(payload,userId,keys.current);
    const data=await endpoint("scaffolds","POST",payload,key);
    if(!data?.job?.jobId)throw Error("No job was confirmed. Open recent jobs or retry with the same draft.");
    setJob(data.job);dirty.current=false;onDirty?.(false);await refreshJobs();
   }catch(e){
    if(e.job){setJob(e.job);dirty.current=false;onDirty?.(false);}
    setError(e.status===409?detailMessage(e):"Could not confirm the request. "+detailMessage(e));
    void refreshJobs();
   }finally{busy.current=false;if(alive.current){setWaiting(false);onBusy?.(false);}}
 }
 async function retry(){
   if(!job?.retryable||busy.current||!admin)return;
   busy.current=true;setWaiting(true);onBusy?.(true);setError("");
   try{
    const data=await endpoint("scaffolds/"+encodeURIComponent(job.jobId)+"/retry-registration","POST",{});
    if(data?.job)setJob(data.job);
    else throw Error("Retry was not confirmed. Refresh the existing job.");
   }catch(e){if(e.job)setJob(e.job);setError(detailMessage(e));}
   finally{busy.current=false;if(alive.current){setWaiting(false);onBusy?.(false);void refreshJobs();}}
 }
 const modesDisabled=serverLoading||serverFailed||!server||!admin;
 const err=key=>issues[key]?<small id={"td-scaffold-error-"+key} className="td-scaffold-field-error">{issues[key]}</small>:null;
 const aria=key=>({"aria-invalid":issues[key]?true:undefined,"aria-describedby":issues[key]?"td-scaffold-error-"+key:undefined});
 return <section className="td-scaffold" aria-label="Template scaffolder">
   <div className="td-platform-inspector-copy"><h3>{template.name}</h3><p>{template.summary}</p></div>
   <div className="td-platform-actions" role="group" aria-label="Scaffolder steps">
    {[["configure","Configure"],["preview","Files / config"],["progress","Job progress"]].map(([id,label])=><button key={id} type="button" aria-pressed={id===page} disabled={waiting||id==="preview"&&!snapshot} onClick={()=>setPage(id)}>{label}</button>)}
   </div>
   {error&&<p role="alert" className="td-platform-alert">{error}</p>}
   {notice&&<p role="status" className="td-platform-message">{notice}</p>}
   {serverLoading&&<div className="td-platform-skeleton" role="status"><small>Checking server and GitHub readiness…</small><i/></div>}
   {serverFailed&&<div className="td-platform-warning">Server scaffolding is not available. Local preview and download still work. <button type="button" onClick={readServer}>Check connection again</button></div>}
   {page==="configure"&&server&&!server.remote_enabled&&admin&&<p className="td-platform-warning">{serverNotices.join(" ")||"GitHub scaffolding is not connected. Local generation and catalog registration do not need GitHub."}</p>}
   {page==="configure"&&<form onSubmit={preview}>
    <fieldset className="td-platform-form" disabled={waiting}>
     <label>Output<select aria-label="Output" value={mode} onChange={e=>chooseMode(e.target.value)}>
       <option value="local">Local starter files only</option>
       <option value="catalog" disabled={modesDisabled}>Generate locally and register service</option>
       <option value="github" disabled={modesDisabled||!server?.remote_enabled}>Create private GitHub repo and register</option>
     </select></label>
     <label>Service slug<input {...aria("slug")} autoCapitalize="none" spellCheck={false} value={draft.slug} required maxLength={48} onBlur={()=>{if(draft.slug){const validation=validateScaffoldDraft(draft,{services,allowExisting:mode==="local"});setIssues(prior=>({...prior,slug:validation.errors.slug}));}}} onChange={e=>update("slug",e.target.value)}/>{err("slug")}</label>
     <label>Display name<input {...aria("displayName")} required maxLength={120} value={draft.displayName} onChange={e=>update("displayName",e.target.value)}/>{err("displayName")}</label>
     <label>Owner<select {...aria("ownerId")} aria-label="Owner" required value={draft.ownerId} disabled={!admin} onChange={e=>update("ownerId",e.target.value)}>
      <option value="">Select owner</option>{userId&&!eligible.some(p=>p.id===userId)&&<option value={userId}>Current account</option>}
      {eligible.map(p=><option key={p.id} value={p.id}>{employeeLabel(p)}</option>)}
     </select>{err("ownerId")}</label>
     <label>Lifecycle<select aria-label="Lifecycle" value={draft.lifecycle} onChange={e=>update("lifecycle",e.target.value)}>{lifecycles.map(value=><option key={value} disabled={value==="production"&&!admin}>{value}</option>)}</select></label>
     <label>Description (optional)<textarea rows={3} maxLength={1000} value={draft.description} onChange={e=>update("description",e.target.value)}/></label>
     {mode==="github"?<>
       <label>Approved GitHub template<select aria-label="Approved GitHub template" value={remote} required onChange={e=>{const selection=e.target.value;mark();setRemote(selection);setDraft(prev=>({...prev,org:selection.split("/")[0]||""}));}}>
         <option value="">Choose a repository</option>
         {remoteTemplates.map(row=>typeof row==="string"?row:row.slug||row.full_name).filter(Boolean).map(slug=><option key={slug}>{slug}</option>)}
       </select></label>
       <label>Target organization<input readOnly value={draft.org} placeholder="Set by the selected template"/>{err("org")}</label>
       <label>Visibility<input readOnly value="Private"/></label>
       {checking&&<p role="status">Inspecting the selected template…</p>}
       {remoteInfo&&(!remoteInfo.is_template||remoteInfo.config?.kind!==clientKind)&&<p className="td-platform-warning">This repository does not expose a matching project at its verified template root.</p>}
     </>:<p>No remote repository will be created.</p>}
     {mode==="github"?<p>GitHub uses the connected template’s detected build settings. Local file and runtime overrides are available in the other modes.</p>:<details><summary>Template variables and build overrides</summary>
      <div className="td-platform-form">{template.variablesSchema.filter(()=>mode!=="github").map(v=><label key={v.name}>{v.label}
       <input {...aria("variables."+v.name)} type={v.type} value={draft.variables[v.name]??""} onChange={e=>update("variables",{...draft.variables,[v.name]:e.target.value})}/>{err("variables."+v.name)}
      </label>)}</div>
     </details>}
    </fieldset>
    <div className="td-platform-actions"><button type="button" onClick={reset} disabled={waiting}>Reset</button><button type="button" onClick={()=>onCancel?.()} disabled={waiting}>Cancel</button><button type="submit" data-primary="true" disabled={waiting||checking}>Preview generated files</button></div>
   </form>}
   {page==="preview"&&snapshot&&<section aria-label="Generated files and configuration">
    <p>{mode==="github"?"Review the GitHub template configuration. Its files are copied by GitHub; your local ZIP is not pushed.":mode==="catalog"?"Files stay on this device. Continue to create the catalog record, then download the generated files.":"Preview what will go into the ZIP. This mode makes no server changes and is not tracked."}</p>
    <label>Preview file<select value={file} onChange={e=>setFile(e.target.value)}>{Object.keys(snapshot.files).sort().map(path=><option key={path}>{path}</option>)}</select></label>
    <pre tabIndex={0}><code>{snapshot.files[file]||""}</code></pre>
    <div className="td-platform-actions">
      <button type="button" onClick={()=>setPage("configure")}>Edit settings</button>
      {mode==="catalog"&&<button type="button" onClick={()=>downloadProject(snapshot.request.slug,snapshot.files)}>Download starter ZIP</button>}
      <button type="button" data-primary="true" disabled={waiting||mode!=="local"&&modesDisabled} onClick={execute}>{mode==="local"?"Download starter ZIP":"Create & register service"}</button>
    </div>
   </section>}
   {page==="progress"&&<>
    {waiting&&<p role="status">Waiting for the server to confirm the job…</p>}
    <Progress job={job} waiting={waiting} onRefresh={()=>chooseJob(job.jobId)} onRetry={retry}
     onOpen={()=>{dirty.current=false;onDirty?.(false);onCreated?.("Service registration confirmed.",{service_id:job.serviceId,repository_url:job.repositoryUrl,metadata_applied:true});}}/>
    {!job&&!waiting&&<p>No job selected.</p>}
    {snapshot&&mode==="catalog"&&<button type="button" onClick={()=>downloadProject(snapshot.request.slug,snapshot.files)}>Download starter ZIP</button>}
    <details><summary><History size={14}/> Recent scaffold jobs</summary>
      <button type="button" onClick={refreshJobs}>Refresh list</button>
      {jobs.length?<ul>{jobs.map(recent=><li key={recent.jobId}><button type="button" onClick={()=>chooseJob(recent.jobId)} disabled={waiting}>{recent.slug||recent.jobId} · {recent.status}</button></li>)}</ul>:<p>No jobs are available for this account.</p>}
    </details>
   </>}
 </section>;
}
