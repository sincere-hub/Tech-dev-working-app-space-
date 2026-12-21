import {useEffect,useId,useRef,useState} from "react";
import {ArrowUpRight,ChartNoAxesCombined,Database,FlaskConical,Layers3,Plus} from "lucide-react";
import {decisionModules,decisionPayload,experimentResult} from "../lib/decisionWorkspace.js";
import {safeExternalUrl} from "../lib/reporting.js";
import "./decision-workspace.css";

const icons={"data.experiments":FlaskConical,"data.catalog":Database,"data.ml":Layers3,"data.analytics":ChartNoAxesCombined};
const fmt=new Intl.NumberFormat("en-ZA",{maximumFractionDigits:2});
const percentage=n=>fmt.format(n)+"%";

function Field({spec,value,employees}) {
  const {type,label,name,required}=spec;
  const options=type==="owner"
    ? employees.filter(person=>!person.is_banned||person.id===value).map(person=>[person.id,person.display_name])
    : spec.values?.map(item=>[item,item]);
  return <label className={type==="textarea"?"td-dd-wide":undefined}>
    <span>{label}{required?" *":""}</span>
    {options
      ? <select name={name} required={required} defaultValue={value ?? spec.defaultValue ?? ""}>
          <option value="">{required?"Select":"Not specified"}</option>
          {options.map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
      : type==="textarea"
        ? <textarea name={name} defaultValue={value??""} maxLength={2400} rows={3}/>
        : <input name={name} type={type} required={required} defaultValue={value ?? spec.defaultValue ?? ""}
            maxLength={type==="text"?180:undefined} min={type==="number"?0:undefined} max={type==="number"?1000000000:undefined} step={type==="number"?1:undefined}/>}
  </label>;
}

function Rates({details}) {
  const result=experimentResult(details);
  if(!result) return <p className="td-dd-note">No complete comparison recorded yet.</p>;
  const {controlRate:a,variantRate:b,difference:d}=result;
  return <div className="td-dd-rates">
    <div><strong>{details.control}</strong><span>{percentage(a)} · {details.controlWins}/{details.controlTotal}</span>
      <meter aria-label={details.control+" conversion rate"} min={0} max={100} value={a}/></div>
    <div><strong>{details.variant}</strong><span>{percentage(b)} · {details.variantWins}/{details.variantTotal}</span>
      <meter aria-label={details.variant+" conversion rate"} min={0} max={100} value={b}/></div>
    <p className="td-dd-note">Variant minus control: {d>0?"+":""}{fmt.format(d)} percentage points. Observed difference, not a significance test.</p>
  </div>;
}

export default function DecisionWorkspace({moduleId,records=[],employees=[],onSave,onDelete,onNavigate,canEdit}) {
  const heading=useId();
  const editorForm=useRef(null);
  const cfg=decisionModules[moduleId];
  const Icon=icons[moduleId];
  const [query,setQuery]=useState("");
  const [status,setStatus]=useState("");
  const [limit,setLimit]=useState(24);
  const [editor,setEditor]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  useEffect(()=>{ if(editor) editorForm.current?.elements.namedItem("title")?.focus(); },[editor]);
  const owner=id=>employees.find(row=>row.id===id)?.display_name || "Unavailable";
  const rows=records.filter(row=>row.module_id===moduleId);
  const needle=query.trim().toLowerCase();
  const visible=rows.filter(row=>{
    const m=row.metadata?.decision_v1 || {};
    return (!status||row.status===status)&&[
      row.title,row.description,row.metadata?.field_value,...Object.values(m),m.owner&&owner(m.owner)
    ].some(value=>typeof value==="string"&&value.toLowerCase().includes(needle));
  });
  const edit=record=>{setEditor(record);setError("");setNotice("");};
  async function save(event) {
    event.preventDefault();
    if(busy||!canEdit) return;
    const form=event.currentTarget;
    setBusy(true);setError("");setNotice("");
    try {
      decisionPayload(moduleId,new FormData(form),employees,editor?.metadata);
      const result=await onSave(event,editor?.id?editor:null);
      if(!result) throw Error("Could not save. Check the workspace error and try again.");
      setEditor(null);
      setNotice("Record saved.");
    } catch(error) {
      setError(error.message || "Could not save.");
    } finally {setBusy(false);}
  }
  const fields=editor?.metadata?.decision_v1||{};
  return <section className="td-dd" aria-labelledby={heading}>
    <header className="td-dd-header">
      <div className="td-dd-heading"><span className="td-dd-symbol"><Icon size={22} aria-hidden="true"/></span>
        <div><p>Data &amp; decision-making</p><h1 id={heading}>{cfg.title}</h1></div></div>
      <p className="td-dd-intro">{cfg.intro}</p>
      <div className="td-dd-actions">
        {canEdit&&<button className="td-dd-primary" type="button" onClick={()=>edit({})}><Plus size={17} aria-hidden="true"/>{cfg.action}</button>}
        {moduleId==="data.analytics"&&<button type="button" onClick={()=>onNavigate("insights")}>Reports &amp; insights <ArrowUpRight size={16} aria-hidden="true"/></button>}
      </div>
    </header>

    {notice&&<p role="status" className="td-dd-note">{notice}</p>}
    {editor&&<form ref={editorForm} className="td-dd-card td-dd-form" key={editor.id||"new"} onSubmit={save}>
      <h2 className="td-dd-wide">{editor.id?"Edit record":cfg.action}</h2>
      <label><span>{cfg.titleLabel} *</span><input name="title" required maxLength={180} defaultValue={editor.title??""}/></label>
      <label><span>Status</span><select name="status" defaultValue={Object.hasOwn(cfg.statuses,editor.status)?editor.status:"open"}>
        {Object.entries(cfg.statuses).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      <label className="td-dd-wide"><span>{cfg.description} *</span><textarea name="description" required maxLength={5000} rows={3} defaultValue={editor.description??""}/></label>
      {cfg.fields.map(spec=><Field key={spec.name} spec={spec} value={fields[spec.name]} employees={employees}/>)}
      <label><span>{cfg.date}</span><input name="due_date" type="date" defaultValue={editor.due_date??""}/></label>
      <label><span>{cfg.link}</span><input name="resource_url" type="url" placeholder="https://" maxLength={2048} defaultValue={editor.metadata?.resource_url??""}/></label>
      <label className="td-dd-wide"><span>Visibility</span><select name="visibility" defaultValue={editor.visibility??"private"}>
        <option value="private">Limited access (author and managers/admins)</option>
        <option value="company">Visible to the company</option>
      </select></label>
      {moduleId==="data.catalog"&&<p className="td-dd-note td-dd-wide">Restricted metadata always uses limited access. Do not paste credentials or raw data.</p>}
      {error&&<p className="td-dd-error td-dd-wide" role="alert">{error}</p>}
      <div className="td-dd-actions td-dd-wide">
        <button className="td-dd-primary" disabled={busy} type="submit">{busy?"Saving…":"Save record"}</button>
        <button disabled={busy} type="button" onClick={()=>edit(null)}>Cancel</button>
      </div>
    </form>}

    <div className="td-dd-card td-dd-filters">
      <label><span>Search records</span><input type="search" placeholder="Name, owner, or details" value={query} onChange={e=>{setQuery(e.target.value);setLimit(24);}}/></label>
      <label><span>Filter by status</span><select value={status} onChange={e=>{setStatus(e.target.value);setLimit(24);}}>
        <option value="">All statuses</option>
        {Object.entries(cfg.statuses).map(([id,text])=><option key={id} value={id}>{text}</option>)}
      </select></label>
      <p role="status">{visible.length} of {rows.length} records</p>
    </div>

    {!visible.length&&<p className="td-dd-card td-dd-note">{rows.length?"No matching records. Try another search or status.":"No records yet. Add one when you’re ready."}</p>}
    <div className="td-dd-grid">
      {visible.slice(0,limit).map(row=>{
        const data=row.metadata?.decision_v1||{};
        const link=safeExternalUrl(row.metadata?.resource_url);
        const items=cfg.fields.filter(spec=>spec.type!=="number"&&data[spec.name]!=null&&data[spec.name]!=="");
        return <article className="td-dd-card td-dd-record" key={row.id}>
          <div className="td-dd-record-title"><h2>{row.title}</h2><span data-status={row.status}>{cfg.statuses[row.status]||row.status}</span></div>
          {row.description&&<p>{row.description}</p>}
          {moduleId==="data.experiments"&&<Rates details={data}/>}
          <dl>
            {items.map(spec=><div key={spec.name}><dt>{spec.label}</dt><dd>{spec.type==="owner"?owner(data[spec.name]):String(data[spec.name])}</dd></div>)}
            {row.due_date&&<div><dt>{cfg.date}</dt><dd><time dateTime={row.due_date}>{row.due_date}</time></dd></div>}
            {!items.length&&row.metadata?.field_value&&<div><dt>Previous reference</dt><dd>{row.metadata.field_value}</dd></div>}
          </dl>
          <div className="td-dd-actions">
            {link&&<a href={link} target="_blank" rel="noreferrer">Open reference <ArrowUpRight size={15} aria-hidden="true"/></a>}
            {canEdit&&<button type="button" aria-label={"Edit "+row.title} onClick={()=>edit(row)}>Edit</button>}
            {canEdit&&<button className="td-dd-delete" type="button" aria-label={"Delete "+row.title} onClick={()=>onDelete(row)}>Delete</button>}
          </div>
        </article>;
      })}
    </div>
    {visible.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+24)}>Show more</button>}
  </section>;
}
