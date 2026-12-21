import { useEffect, useState } from "react";
import { ArrowUpRight, GitBranch, Plus, RefreshCw } from "lucide-react";
import {safeExternalUrl} from "../lib/reporting.js";
import {dateLabel,employeeLabel,lifecycles,queryMatches,serviceDraft,serviceSlug,serviceTypes} from "../lib/idpPlatform.js";

export function ServiceCatalog({services,employees,selectedId,onSelect,times,onRefresh,busy,
  repoData,repoError,repoLoading,onLoadRepos,onProviders,admin,canLeave,invoke,onRun,onImported}){
  const [query,setQuery]=useState("");
  const [lifecycle,setLifecycle]=useState("");
  const [kind,setKind]=useState("");
  const [repo,setRepo]=useState("");
  const [root,setRoot]=useState(null);
  const [branch,setBranch]=useState("");
  const [info,setInfo]=useState(null);
  const [inspection,setInspection]=useState("");
  const [inspecting,setInspecting]=useState(false);
  const [settings,setSettings]=useState(null);
  const byId=new Map(employees.map(person=>[person.id,person]));
  const rows=services.filter(row=>(!lifecycle||row.lifecycle===lifecycle)&&(!kind||row.kind===kind)&&
    queryMatches([row.title,row.slug,row.repository,row.lifecycle,row.status,serviceTypes[row.kind],employeeLabel(byId.get(row.owner_id))],query));
  useEffect(()=>{
    let alive=true;
    setInfo(null);setSettings(null);setInspection("");
    if(!repo){setInspecting(false);return;}
    setInspecting(true);
    invoke("inspect",{repo,...(branch?{branch}:{}),...(root!==null?{root}:{})}).then(result=>{
      if(!alive)return;
      setInfo(result);
      if(result.config)setSettings({...result.config,build_command:result.config.build_command||"",publish_dir:result.config.publish_dir||""});
    }).catch(error=>{if(alive)setInspection(error.message);}).finally(()=>{if(alive)setInspecting(false);});
    return()=>{alive=false;};
  },[repo,branch,root,invoke]);

  const existing=services.find(row=>String(row.repository||"").replace(/(?:\.git)?\/$|\.git$/i,"").toLowerCase()===("https://github.com/"+repo).toLowerCase());
  async function importRepo(event){
    event.preventDefault();
    if(!repo||!settings||!info?.branch||busy||inspecting||!canLeave())return;
    if(existing){onSelect(existing.id,true);return;}
    let result;
    const ok=await onRun(async()=>{
      result=await invoke("import",{repo,branch:info.branch,root:settings.root_dir,settings});
      if(!result?.service_id)throw Error("Registration was not confirmed. Refresh the catalog before retrying.");
    },"Repository imported into the service catalog.");
    if(ok)onImported(result.service_id);
  }
  function selectRepo(value){
    if(value===repo||!canLeave())return;
    setRepo(value);setBranch("");setRoot(null);
  }
  function projectChange(change){
    if(canLeave())change();
  }
  return <section aria-label="Service catalog">
    <div className="td-platform-toolbar">
      <label>Search services<input type="search" placeholder="Name, owner, repository…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label>Lifecycle<select value={lifecycle} onChange={e=>setLifecycle(e.target.value)}><option value="">All lifecycles</option>{lifecycles.map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">All types</option>{Object.entries(serviceTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <button type="button" onClick={onRefresh} disabled={busy}><RefreshCw size={15}/> Refresh</button>
    </div>
    <form className="td-platform-import" onSubmit={importRepo}>
      <h3><GitBranch size={16} aria-hidden="true"/> Import repository</h3>
      <div className="td-platform-toolbar">
        <label>GitHub repository<select aria-label="GitHub repository" required value={repo} disabled={repoLoading||busy||!repoData?.repositories?.length} onChange={e=>selectRepo(e.target.value)}>
          <option value="">Select a connected repository</option>
          {repoData?.repositories?.map(item=><option key={item.slug}>{item.slug}</option>)}
        </select></label>
        <button type="button" onClick={onLoadRepos} disabled={repoLoading||busy}>{repoLoading?"Loading GitHub…":repoData?"Refresh GitHub":"Load GitHub"}</button>
        <button data-primary="true" type="submit" disabled={!settings||inspecting||busy||!settings.build_command||!settings.publish_dir}>
          {existing?"Open registered service":"Import service"}</button>
      </div>
      {repoError&&<p role="alert" className="td-platform-alert">{repoError}</p>}
      {repoData?.notice&&<p role="status">{repoData.notice}</p>}
      {repoData?.connection_notice&&<p className="td-platform-warning">{repoData.connection_notice}</p>}
      {!repoData?.connection_notice&&<p>GitHub import does not require an environment provider.{admin?" Configure one before provisioning.":""}</p>}
      {admin&&<button type="button" onClick={onProviders}>Provider connections</button>}
      {inspecting&&<p role="status">Detecting project settings…</p>}
      {inspection&&<p role="alert" className="td-platform-alert">{inspection}</p>}
      {repo&&info&&<div className="td-platform-import-settings">
        <dl className="td-platform-definition"><div><dt>Detected slug</dt><dd>{serviceSlug(repo)}</dd></div><div><dt>Display name</dt><dd>{info.name||repo.split("/").at(-1)}</dd></div><div><dt>Repository URL</dt><dd>https://github.com/{repo}</dd></div></dl>
        <div className="td-platform-toolbar">
          {info.branches?.length>1&&<label>Branch<select value={info.branch} onChange={e=>projectChange(()=>{setRoot(null);setBranch(e.target.value);})}>{info.branches.map(value=><option key={value}>{value}</option>)}</select></label>}
          {info.roots?.length>1&&<label>Project folder<select value={info.config?.root_dir??root??"__pick"} onChange={e=>projectChange(()=>setRoot(e.target.value))}><option value="__pick" disabled>Select folder</option>{info.roots.map(value=><option key={value} value={value}>{value||"Repository root"}</option>)}</select></label>}
        </div>
        {settings&&<details>
          <summary>Detected build settings</summary>
          <div className="td-platform-form">
            <label>Service type<select value={settings.kind} onChange={e=>setSettings({...settings,kind:e.target.value})}>{Object.entries(serviceTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
            <label>Runtime<select value={settings.runtime} onChange={e=>setSettings({...settings,runtime:e.target.value})}><option value="static">Static</option><option value="server">Server</option></select></label>
            <label>Build command<input maxLength={500} value={settings.build_command} onChange={e=>setSettings({...settings,build_command:e.target.value})}/></label>
            <label>Publish directory<input maxLength={120} value={settings.publish_dir} onChange={e=>setSettings({...settings,publish_dir:e.target.value})}/></label>
          </div>
        </details>}
        {settings&&(!settings.build_command||!settings.publish_dir)&&<p className="td-platform-warning">Complete the detected build settings before importing.</p>}
      </div>}
    </form>
    {services.length===0?<div className="td-platform-empty"><strong>No registered services</strong><p>Register a service or import one from a connected GitHub repository.</p></div>:
      <div className="td-platform-table-scroll" tabIndex={0} aria-label="Services table, scroll for more columns">
        <table className="td-platform-table"><thead><tr><th>Service</th><th>Type</th><th>Owner</th><th>Lifecycle</th><th>Repository</th><th>Last deployed</th></tr></thead>
          <tbody>{rows.map(row=>{
            const href=safeExternalUrl(row.repository);
            return <tr key={row.id} data-selected={row.id===selectedId} onClick={e=>{if(!e.target.closest("a,button"))onSelect(row.id);}}>
              <td><button type="button" aria-pressed={row.id===selectedId} onClick={()=>onSelect(row.id)}><strong>{row.title||row.slug}</strong><small>{row.slug}</small></button></td>
              <td><span className="td-platform-pill">{serviceTypes[row.kind]||row.kind||"Not set"}</span></td>
              <td>{byId.get(row.owner_id)?.display_name||"Not available"}</td>
              <td><span className="td-platform-pill" data-state={row.lifecycle}>{row.lifecycle||"Not set"}</span></td>
              <td>{href?<a href={href} target="_blank" rel="noopener noreferrer">{href.replace(/^https?:\/\/(?:www\.)?github\.com\//,"")} <ArrowUpRight size={12}/></a>:"Not linked"}</td>
              <td>{dateLabel(times.get(row.id)||row.last_deployed_at)}</td>
            </tr>;
          })}
          {!rows.length&&<tr><td colSpan={6}>No services match these filters.</td></tr>}</tbody>
        </table>
      </div>}
  </section>;
}

export function ServiceInspector({row,employees,userId,admin,busy,onDirty,onSave,onCancel,onProvision}){
  const owners=employees.filter(p=>!p.is_banned);
  const field=(name,label,value,props={})=><label>{label}<input name={name} defaultValue={value||""} {...props}/></label>;
  const disabled=!admin||busy;
  function submit(event){
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    onSave(()=>serviceDraft(values,row?.id));
  }
  return <>
    <div className="td-platform-inspector-copy"><h3>{row?(admin?"Edit service":"Service details"):"Register service"}</h3><p>{row?row.slug:"Add ownership and build settings to the catalog."}</p></div>
    <form onSubmit={submit} onChange={()=>onDirty(true)}>
      <fieldset className="td-platform-form" disabled={disabled}>
        {field("slug","Service slug",row?.slug,{required:true,pattern:"[a-z][a-z0-9\\-]{2,47}",maxLength:48})}
        {field("title","Display name",row?.title,{required:true,maxLength:180})}
        <label>Owner<select name="owner_id" required defaultValue={row?.owner_id||userId||""}>
          <option value="">Select an owner</option>
          {row?.owner_id&&!owners.some(person=>person.id===row.owner_id)&&<option value={row.owner_id}>Current owner unavailable</option>}
          {owners.map(person=><option key={person.id} value={person.id}>{employeeLabel(person)}</option>)}
        </select></label>
        <label>Service type<select name="kind" defaultValue={row?.kind||"website"}>{Object.entries(serviceTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label>Lifecycle<select name="lifecycle" defaultValue={row?.lifecycle||"development"}>{lifecycles.map(value=><option key={value}>{value}</option>)}</select></label>
        {field("repository","GitHub repository URL",row?.repository,{type:"url",placeholder:"https://github.com/org/repo"})}
        {field("docs","Documentation URL",row?.docs,{type:"url"})}
        {field("build_command","Preview build command",row?.build_command||"npm ci && npm run build",{required:true,maxLength:500})}
        {field("publish_dir","Static publish directory",row?.publish_dir||"dist",{required:true,maxLength:120})}
        <label>Description<textarea name="description" rows={4} maxLength={3000} defaultValue={row?.description||""}/></label>
      </fieldset>
      <div className="td-platform-actions">
        <button type="button" onClick={onCancel} disabled={busy}>{admin?"Cancel":"Close"}</button>
        {admin&&<button data-primary="true" type="submit" disabled={busy}>Save service</button>}
        {row?.repository&&row.lifecycle!=="deprecated"&&<button type="button" onClick={()=>onProvision(row.id)} disabled={busy}><Plus size={15}/> Provision environment</button>}
      </div>
    </form>
  </>;
}
