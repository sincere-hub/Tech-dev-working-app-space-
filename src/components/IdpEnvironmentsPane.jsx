import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase.js";
import {safeExternalUrl} from "../lib/reporting.js";
import {dateLabel,queryMatches} from "../lib/idpPlatform.js";

const str=value=>String(value??"");
const same=(a,b)=>str(a)===str(b);
const find=(rows,id)=>rows.find(row=>same(row.id,id));
const tier=row=>({development:"Preview",preview:"Preview",staging:"Staging",production:"Production"})[row.tier]||row.tier||"Not reported";
const statuses={ready:"Healthy",building:"Deploying",creating:"Deploying",provisioning:"Deploying",failed:"Degraded",unknown:"Unknown",deleting:"Stopping",deleted:"Stopped",stopped:"Stopped",pending:"Pending approval",approved:"Approved",rejected:"Rejected"};
const health=row=>statuses[row.status]||row.status||"Unknown";
const supports=(provider,svc)=>Boolean(provider?.tested_at&&(!svc||provider.kind!=="render"||(svc.kind==="website"&&(!svc.runtime||svc.runtime==="static"))));
const deployed=row=>row.last_deployed_at||row.deployed_at;
async function checked(query){const {data,error}=await query;if(error)throw Error(error.message);return data;}
async function action(actionName,id){
 const {data,error}=await supabase.functions.invoke("idp-environments",{body:{action:actionName,id}});
 if(error){
   const detail=await error.context?.json?.().catch(()=>null);
   throw Error(detail?.error||error.message);
 }
 return data;
}
function Status({row}){return <span className="td-platform-pill" data-state={String(row.status||"unknown")}>{health(row)}</span>;}
export function EnvironmentList({rows=[],services=[],providers=[],current,onSelect,telemetry={},onProviders}){
 const [query,setQuery]=useState(""),[service,setService]=useState(""),[type,setType]=useState(""),[status,setStatus]=useState("");
 const visible=rows.filter(row=>{
   const svc=find(services,row.service_id),provider=find(providers,row.provider_id);
   return (!service||same(service,row.service_id))&&(!type||tier(row)===type)&&(!status||health(row)===status)&&
    queryMatches([row.name,row.slug,svc?.title,svc?.slug,row.branch,row.pr_number,provider?.name,row.region,health(row),tier(row)],query);
 });
 return <section aria-label="Self-service environments">
   <div className="td-platform-toolbar">
     <label>Search environments<input type="search" value={query} placeholder="Name, service, branch or status" onChange={e=>setQuery(e.target.value)}/></label>
     <label>Service<select value={service} onChange={e=>setService(e.target.value)}><option value="">All services</option>{services.map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
     <label>Environment<select value={type} onChange={e=>setType(e.target.value)}><option value="">All environments</option>{["Preview","Staging","Production"].map(value=><option key={value}>{value}</option>)}</select></label>
     <label>Health / status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{[...new Set(Object.values(statuses))].map(value=><option key={value}>{value}</option>)}</select></label>
   </div>
   {onProviders&&<button type="button" onClick={onProviders}>Provider connections</button>}
   {!rows.length?<div className="td-platform-empty"><strong>No environments yet</strong><p>Request a preview or staging environment for a registered service.</p></div>:
   <div className="td-platform-table-scroll" tabIndex={0} aria-label="Environments table, scroll for more columns"><table className="td-platform-table">
     <thead><tr>{["Environment","Service","Branch / PR","Provider / region","Last deploy","Status"].map(name=><th scope="col" key={name}>{name}</th>)}</tr></thead>
     <tbody>{visible.map(row=>{
       const provider=find(providers,row.provider_id),svc=find(services,row.service_id),detail=telemetry[row.id],active=same(current?.id,row.id);
       const pr=row.pr_number||row.pull_request_number,region=detail?.region||row.region;
       return <tr key={row.id} data-selected={active} onClick={e=>{if(!e.target.closest("button,a"))onSelect(row);}}>
        <th scope="row"><button type="button" aria-pressed={active} onClick={()=>onSelect(row)}>{row.name||row.slug||tier(row)}</button></th>
        <td>{svc?.title||"Unlinked service"}</td><td>{detail?.branch||row.branch||"Not reported"}{pr&&<small>PR #{pr}</small>}</td>
        <td>{provider?.name||row.provider||"Not reported"}{region&&<small>{region}</small>}</td>
        <td>{dateLabel(detail?.last_deployed_at||deployed(row))}</td><td><Status row={row}/></td>
       </tr>;
     })}{!visible.length&&<tr><td colSpan={6}>No environments match these filters.</td></tr>}</tbody>
   </table></div>}
 </section>;
}
function Provision({services,providers,busy,onRun,onDirty,onCancel,prefill}){
 const candidates=services.filter(s=>safeExternalUrl(s.repository)&&s.lifecycle!=="deprecated");
 const [id,setId]=useState(()=>find(candidates,prefill)?str(prefill):"");
 const svc=find(candidates,id),compatible=providers.filter(p=>supports(p,svc));
 const [branch,setBranch]=useState(svc?.default_branch||"main"),[branches,setBranches]=useState([]),[branchNote,setBranchNote]=useState("");
 const [branchBusy,setBranchBusy]=useState(false),[formError,setFormError]=useState("");
 async function loadBranches(){
   const repo=/^https:\/\/github\.com\/([\w-]+\/[\w.-]+)\/?$/i.exec(svc?.repository||"")?.[1];
   if(!repo)return;
   setBranchBusy(true);setBranchNote("");
   try{
     const {data,error}=await supabase.functions.invoke("idp-repositories",{body:{action:"inspect",repo}});
     if(error)throw Error("Could not read GitHub branches. Enter the exact branch name instead.");
     setBranches(data?.branches||[]);
     if(!data?.branches?.length)setBranchNote("No branches were reported. Enter the branch name.");
   }catch(err){setBranchNote(err.message);}
   finally{setBranchBusy(false);}
 }
 async function submit(e){
   e.preventDefault();setFormError("");
   if(busy||branchBusy||!svc)return;
   const form=e.currentTarget,v=new FormData(form),provider=find(compatible,v.get("provider"));
   const reason=str(v.get("reason")).trim(),kind=str(v.get("tier"));
   if(!branch.trim()||!reason||!provider||!["development","staging"].includes(kind)){setFormError("Choose a service and tested provider, and enter the branch and reason.");return;}
   const ok=await onRun(()=>checked(supabase.rpc("td_idp_request",{
     p_service:svc.id,p_provider:provider.id,p_tier:kind,p_branch:branch.trim(),p_reason:reason
   })),"Environment request saved. Check its approval status in the list.");
   if(ok){onDirty(false);onCancel(true);}
 }
 return <>
 <div className="td-platform-inspector-copy"><h3>Provision environment</h3><p>Request a preview or staging environment. Production provisioning is not part of this workflow.</p></div>
 <form onSubmit={submit} onChange={()=>onDirty(true)}>
   <fieldset className="td-platform-form" disabled={busy}>
     <label>Service<select aria-label="Service" required value={id} disabled={branchBusy} onChange={e=>{const next=find(candidates,e.target.value);setId(e.target.value);setBranch(next?.default_branch||"main");setBranches([]);setBranchNote("");}}><option value="">Select a service</option>{candidates.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
     <label>Provider connection<select aria-label="Provider connection" required name="provider" key={id}><option value="">Select a tested connection</option>{compatible.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
     {svc&&!compatible.length&&<p className="td-platform-warning">No tested provider supports this service. Render handles static websites; APIs and workers need a compatible webhook.</p>}
     {!candidates.length&&<p>Register an active service with a repository URL first.</p>}
     <label>Environment<select aria-label="Environment" name="tier" defaultValue="development"><option value="development">Preview</option><option value="staging">Staging</option></select></label>
     <label>Git branch<input required name="branch" value={branch} onChange={e=>setBranch(e.target.value)} maxLength={150} list="td-idp-branches"/></label>
     <datalist id="td-idp-branches">{branches.map(name=><option key={name} value={name}/>)}</datalist>
     {svc?.repository?.startsWith("https://github.com/")&&<button type="button" disabled={branchBusy} onClick={loadBranches}>{branchBusy?"Loading branches…":"Load GitHub branches"}</button>}
     {branchNote&&<p role="status">{branchNote}</p>}
     <label>Reason for request<textarea required name="reason" maxLength={2000} rows={3}/></label>
   </fieldset>
   {formError&&<p className="td-platform-alert" role="alert">{formError}</p>}
   <div className="td-platform-actions"><button type="button" onClick={()=>onCancel()} disabled={busy}>Cancel</button><button data-primary="true" type="submit" disabled={busy||branchBusy||!svc||!compatible.length}>Request environment</button></div>
 </form></>;
}
function CopyUrl({label,url}){
 const href=safeExternalUrl(url);
 const [message,setMessage]=useState("");
 if(!href)return null;
 return <div className="td-platform-copy"><label>{label}<input readOnly value={href} onFocus={e=>e.currentTarget.select()}/></label>
  <div className="td-platform-actions"><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(href);setMessage("URL copied.");}catch{setMessage("Select the URL and copy it manually.");}}}>Copy {label.toLowerCase()}</button><a href={href} target="_blank" rel="noopener noreferrer">Open {label.toLowerCase()}</a></div>{message&&<small role="status">{message}</small>}</div>;
}
function Details({row,services,providers,admin,userId,busy,onRun,onTelemetry}){
 const svc=find(services,row.service_id),provider=find(providers,row.provider_id),state=row.status;
 const [detail,setDetail]=useState(null),[history,setHistory]=useState(null),[historyError,setHistoryError]=useState(""),[reload,setReload]=useState(0);
 const canManage=Boolean(admin||(userId&&same(row.requested_by,userId)));
 const canRead=Boolean(row.external_id&&canManage&&provider?.kind==="render"&&state!=="deleted");
 useEffect(()=>{
   let alive=true;setDetail(null);
   if(canRead)action("details",row.id).then(data=>{
     if(alive){setDetail(data||false);if(data)onTelemetry?.(row.id,data);}
   }).catch(()=>{if(alive)setDetail(false);});
   return()=>{alive=false;};
 },[row.id,canRead,reload,state,onTelemetry]);
 useEffect(()=>{
   const controller=new AbortController();setHistory(null);setHistoryError("");
   checked(supabase.from("td_idp_events").select("id,status,created_at").eq("environment_id",row.id).order("id",{ascending:false}).limit(20).abortSignal(controller.signal))
    .then(rows=>{if(!controller.signal.aborted)setHistory(rows||[]);}).catch(()=>{if(!controller.signal.aborted)setHistoryError("Workspace status history is unavailable.");});
   return()=>controller.abort();
 },[row.id,state,reload]);
 async function run(job,message){if(await onRun(job,message))setReload(value=>value+1);}
 const canRedeploy=canManage&&detail?.provider_connected&&detail?.redeploy_supported&&["development","preview","staging"].includes(row.tier)&&["ready","failed"].includes(state);
 const url=detail?.url||row.url;
 return <div className="td-platform-environment-inspector">
  <div className="td-platform-inspector-copy"><h3>{row.name||row.slug||tier(row)+" environment"}</h3><p>{svc?.title||"Unlinked service"} · {tier(row)}</p></div>
  <Status row={row}/>
  {row.last_error&&<p className="td-platform-alert" role="alert">{row.last_error}</p>}
  <dl className="td-platform-definition">
    <div><dt>Branch</dt><dd>{detail?.branch||row.branch||"Not reported"}</dd></div>
    <div><dt>Provider connection</dt><dd>{provider?.name||"Not recorded"} · {detail?.provider_connected===false?"Not connected":detail?.provider_connected?"Responding":provider?.tested_at?"Previously tested":"Not verified"}</dd></div>
    <div><dt>Region</dt><dd>{detail?.region||row.region||"Not reported"}</dd></div>
    <div><dt>Last deployed</dt><dd>{dateLabel(detail?.last_deployed_at||deployed(row))}</dd></div>
    <div><dt>Environment variables / secrets</dt><dd>Status not reported. Values are never shown here.</dd></div>
  </dl>
  {row.reason&&<p>{row.reason}</p>}
  <CopyUrl label="Environment URL" url={url}/>{row.service_url&&row.service_url!==url&&<CopyUrl label="Service URL" url={row.service_url}/>}
  <div className="td-platform-actions">
   {admin&&state==="pending"&&<><button type="button" disabled={busy} onClick={()=>run(()=>checked(supabase.rpc("td_idp_review",{p_id:row.id,p_approve:true})),"Environment request approved.")}>Approve</button><button type="button" disabled={busy} onClick={()=>run(()=>checked(supabase.rpc("td_idp_review",{p_id:row.id,p_approve:false})),"Environment request rejected.")}>Reject</button></>}
   {canManage&&state==="approved"&&<button type="button" data-primary="true" disabled={busy} onClick={()=>run(()=>action("create",row.id),"Provisioning request sent.")}>Provision environment</button>}
   {canManage&&!["deleted","rejected","pending","approved"].includes(state)&&<button type="button" disabled={busy} onClick={()=>run(()=>action("status",row.id),"Environment status refreshed.")}>Check status</button>}
   {canManage&&row.external_id&&provider?.kind==="render"&&<button type="button" disabled={busy||!canRedeploy} onClick={()=>run(()=>action("redeploy",row.id),"Render redeploy requested.")}>Redeploy</button>}
   {canManage&&row.external_id&&["ready","building","failed","unknown","deleting"].includes(state)&&<button type="button" className="td-platform-danger" disabled={busy} onClick={()=>{
     if(window.confirm("Permanently tear down this environment? Its URL will stop working."))void run(async()=>{const value=await action("delete",row.id);if(value?.status!=="deleted")throw Error("Teardown is not yet confirmed. Check status before retrying.");},"Environment torn down.");
   }}>Tear down environment</button>}
  </div>
  {canRead&&detail===false&&<p className="td-platform-warning">Render details and redeploy are unavailable on this connection.</p>}
  <section aria-label="Recent deployments"><h4>Recent deployments</h4>
   {canRead&&detail===null&&<p role="status">Loading deploy history…</p>}
   {detail?.deploys?.length?<ol>{detail.deploys.map(d=><li key={d.id}>{d.status} · {dateLabel(d.finished_at||d.started_at||d.created_at)}{d.commit&&<> · <code>{str(d.commit).slice(0,8)}</code></>}</li>)}</ol>:
     (!canRead||detail!==null)&&<p>No provider deploy history is available here.</p>}
   <p>Raw provider logs stay in the provider dashboard.</p>
  </section>
  <details><summary>Workspace status history</summary>{historyError?<p role="alert">{historyError}</p>:history===null?<p role="status">Loading history…</p>:history.length?<ol>{history.map(event=><li key={event.id}>{health(event)} · {dateLabel(event.created_at)}</li>)}</ol>:<p>No recorded changes yet.</p>}</details>
 </div>;
}
export function EnvironmentInspector(props){return props.row?<Details key={props.row.id} {...props}/>:<Provision {...props}/>;}
