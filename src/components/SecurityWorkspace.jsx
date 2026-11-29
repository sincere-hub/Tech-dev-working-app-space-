import EmployeeSelect from "./EmployeeSelect.jsx";
import {useCallback,useEffect,useRef,useState} from 'react';
import {
 ShieldCheck,RefreshCw,Plus,Search,Archive,Download,
 CheckCircle2,Monitor,BookOpen,Flag
} from 'lucide-react';
import {
 securityModules,scenarios,courses,securityRequest,
 securityStats,securityToday,securityDate
} from '../lib/securityWorkspace.js';
import './security-workspace.css';

const label=value=>String(value||'').replaceAll('_',' ');
const statuses={
 phishing:['active','archived'],
 training:['active','archived'],
 compliance:['in_progress','ready','verified','needs_work','archived'],
 device:['in_use','in_stock','repair','retired','lost','archived']
};
const blank={records:[],assignments:[],events:[],role:'employee'};

const field=(name,text,value='',props={})=>(
 <label>
  <span>{text}</span>
  <input name={name} defaultValue={value??''} {...props}/>
 </label>
);

function RecordForm({draft,kind,employees,userId,busy,onSave,onCancel}){
 const details=draft.details||{};
 const exercise=['phishing','training'].includes(kind);
 const choices=kind==='phishing'?scenarios:courses;

 return (
  <form className="ts-form" onSubmit={event=>{
   event.preventDefault();
   const data=new FormData(event.currentTarget);
   const values=Object.fromEntries(data);
   onSave({
    ...draft,
    kind,
    title:values.title,
    description:values.description,
    owner_id:values.owner_id||null,
    due_date:values.due_date||null,
    status:values.status,
    assignees:data.getAll('assignees'),
    details:exercise
     ?{key:values.key||details.key}
     :kind==='compliance'
      ?{
        framework:values.framework,
        reference:values.reference,
        evidence_note:values.evidence_note,
        evidence_url:values.evidence_url
       }
      :{
        asset_tag:values.asset_tag,
        serial:values.serial,
        os:values.os,
        encryption:values.encryption,
        last_patch_date:values.last_patch_date
       }
   });
  }}>
   <header>
    <h2>{draft.revision?'Edit record':'New '+label(kind)}</h2>
    <button type="button" onClick={onCancel}>Cancel</button>
   </header>

   <fieldset disabled={busy}>
    {field('title','Title',draft.title,{required:true,maxLength:120})}

    <label className="ts-wide">
     <span>Notes</span>
     <textarea name="description"
      defaultValue={draft.description||''} maxLength={8000}/>
    </label>

    {exercise?(
     <label>
      <span>{kind==='phishing'?'Scenario':'Course'}</span>
      <select
       aria-label={kind==='phishing'?'Scenario':'Course'}
       name="key"
       defaultValue={details.key||Object.keys(choices)[0]}
       disabled={Boolean(draft.revision)}
      >
       {Object.entries(choices).map(([key,item])=>(
        <option key={key} value={key}>{item.title}</option>
       ))}
      </select>
     </label>
    ):(
     <label>
      <span>{kind==='device'?'Assigned employee':'Control owner'}</span>
      <EmployeeSelect
       aria-label={kind==='device'?'Assigned employee':'Control owner'}
       name="owner_id"
       defaultValue={draft.owner_id||(kind==='compliance'?userId:'')}
       required={kind==='compliance'}
      >
       <option value="">Unassigned</option>
       {employees.filter(e=>!e.is_banned).map(e=>(
        <option key={e.id} value={e.id}>{e.display_name}</option>
       ))}
      </EmployeeSelect>
     </label>
    )}

    {field(
     'due_date',
     kind==='device'?'Next review date':'Due / review date',
     draft.due_date,
     {type:'date'}
    )}

    <label>
     <span>Status</span>
     <select aria-label="Status" name="status"
      defaultValue={draft.status||statuses[kind][0]}>
      {statuses[kind].map(status=>(
       <option value={status} key={status}>{label(status)}</option>
      ))}
     </select>
    </label>

    {kind==='compliance'&&(
     <>
      {field('framework','Framework / policy',
       details.framework||'Company policy',{maxLength:120})}
      {field('reference','Control reference',
       details.reference,{maxLength:120})}
      {field('evidence_url','Evidence link (HTTPS)',
       details.evidence_url,{type:'url',maxLength:2000})}
      <label className="ts-wide">
       <span>Evidence notes</span>
       <textarea name="evidence_note"
        defaultValue={details.evidence_note||''} maxLength={8000}/>
      </label>
     </>
    )}

    {kind==='device'&&(
     <>
      {field('asset_tag','Asset tag',
       details.asset_tag,{required:true,maxLength:80})}
      {field('serial','Serial / device reference',
       details.serial,{maxLength:120})}
      {field('os','Operating system / version',
       details.os,{maxLength:120})}
      <label>
       <span>Reported encryption</span>
       <select aria-label="Reported encryption" name="encryption"
        defaultValue={details.encryption||'unknown'}>
        {['unknown','enabled','disabled'].map(value=>(
         <option key={value}>{value}</option>
        ))}
       </select>
      </label>
      {field('last_patch_date','Reported last update date',
       details.last_patch_date,{type:'date',max:securityToday()})}
     </>
    )}

    {exercise&&(
     <section className="ts-wide ts-participants">
      <strong>
       {draft.revision
        ?'Add participants — existing assignments are kept'
        :'Assign participants'}
      </strong>
      <div>
       {employees.filter(e=>!e.is_banned).map(e=>(
        <label key={e.id}>
         <input type="checkbox" name="assignees" value={e.id}/>
         <span>{e.display_name}</span>
        </label>
       ))}
      </div>
     </section>
    )}
   </fieldset>

   <button className="ts-primary" disabled={busy} type="submit">
    {busy?'Saving…':'Save record'}
   </button>
  </form>
 );
}

function Exercise({record,mine,busy,act}){
 const item=scenarios[record.details.key];
 if(!item)return <p role="alert">Scenario unavailable.</p>;

 return (
  <section className="ts-exercise">
   <header>
    <Flag size={18}/>
    <strong>In-app exercise — no email is sent</strong>
   </header>
   <p><b>From:</b> {item.sender}</p>
   <h3>{item.subject}</h3>
   <p>{item.body}</p>
   <code>{item.link}</code>
   <p className="ts-muted">
    The simulated link records your choice; it never opens an external website.
   </p>

   {mine&&record.status==='active'&&(
    <div className="ts-actions">
     {!mine.reported_at&&(
      <button className="ts-primary" disabled={busy}
       onClick={()=>act('respond',record,{
        decision:'report',submission_id:crypto.randomUUID()
       })}>
       Report suspicious message
      </button>
     )}
     {!mine.completed_at&&(
      <>
       <button disabled={busy} onClick={()=>act('respond',record,{
        decision:'open',submission_id:crypto.randomUUID()
       })}>Open simulated link</button>
       <button disabled={busy} onClick={()=>act('respond',record,{
        decision:'ignore',submission_id:crypto.randomUUID()
       })}>Ignore message</button>
      </>
     )}
    </div>
   )}

   {mine?.completed_at&&(
    <div className="ts-feedback">
     <strong>Response recorded</strong>
     <p>{item.feedback}</p>
     <small>
      {mine.clicked_at?'Simulated link opened. ':''}
      {mine.reported_at?'Suspicious message reported.':'Not reported yet.'}
     </small>
    </div>
   )}
  </section>
 );
}

function Training({record,mine,busy,act}){
 const course=courses[record.details.key];
 if(!course)return <p role="alert">Course unavailable.</p>;

 return (
  <section>
   <h3>{course.title}</h3>
   <p className="ts-lesson">{course.lesson}</p>

   {mine&&(
    <p>
     {mine.completed_at
      ?<><CheckCircle2 size={16}/> Completed {securityDate(mine.completed_at)}</>
      :mine.attempts
       ?`Last score: ${mine.score}/100. Review the lesson and retry.`
       :'Assigned to you. Answer all three questions correctly to complete.'}
    </p>
   )}

   {mine&&!mine.completed_at&&record.status==='active'&&(
    <form className="ts-quiz" key={mine.attempts} onSubmit={event=>{
     event.preventDefault();
     const data=new FormData(event.currentTarget);
     act('respond',record,{
      answers:course.questions.map((_,i)=>Number(data.get('q'+i))),
      submission_id:crypto.randomUUID()
     });
    }}>
     <fieldset disabled={busy}>
      {course.questions.map((question,i)=>(
       <fieldset key={question.text}>
        <legend>{i+1}. {question.text}</legend>
        {question.options.map((option,index)=>(
         <label key={option}>
          <input required type="radio" name={'q'+i} value={index}/>
          <span>{option}</span>
         </label>
        ))}
       </fieldset>
      ))}
     </fieldset>
     <button disabled={busy} className="ts-primary">
      Submit knowledge check
     </button>
    </form>
   )}
  </section>
 );
}

function Evidence({record,busy,act}){
 const d=record.details;

 return (
  <section>
   <h3>Control evidence</h3>
   <p>{d.framework} {d.reference&&' · '+d.reference}</p>
   {d.reviewed_at&&<p>Verified {securityDate(d.reviewed_at)}</p>}
   {d.evidence_url&&(
    <a href={d.evidence_url} target="_blank" rel="noopener noreferrer">
     Open evidence link
    </a>
   )}

   <form className="ts-form" key={record.revision} onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    act('evidence',record,{
     evidence_url:data.get('evidence_url'),
     evidence_note:data.get('evidence_note')
    });
   }}>
    <fieldset disabled={busy||record.status==='archived'}>
     {field('evidence_url','Evidence link (HTTPS)',
      d.evidence_url,{type:'url',maxLength:2000})}
     <label className="ts-wide">
      <span>Evidence notes</span>
      <textarea name="evidence_note"
       defaultValue={d.evidence_note||''} maxLength={8000}/>
     </label>
    </fieldset>
    <button disabled={busy||record.status==='archived'}>
     Submit for review
    </button>
   </form>
  </section>
 );
}

function Device({record,busy,act}){
 const d=record.details;

 return (
  <section>
   <dl className="ts-properties">
    <div><dt>Asset tag</dt><dd>{d.asset_tag}</dd></div>
    <div><dt>Serial / reference</dt><dd>{d.serial||'Not recorded'}</dd></div>
    <div><dt>OS / version</dt><dd>{d.os||'Not recorded'}</dd></div>
    <div><dt>Reported encryption</dt><dd>{d.encryption||'unknown'}</dd></div>
    <div><dt>Reported update date</dt><dd>{securityDate(d.last_patch_date)}</dd></div>
    <div>
     <dt>Last check-in</dt>
     <dd>
      {securityDate(d.last_check_at)} · {label(d.check_source||'inventory_record')}
     </dd>
    </div>
   </dl>

   {['in_use','in_stock','repair'].includes(record.status)&&(
    <form className="ts-form" key={record.revision} onSubmit={event=>{
     event.preventDefault();
     const data=new FormData(event.currentTarget);
     act('attest',record,{
      encryption:data.get('encryption'),
      last_patch_date:data.get('last_patch_date')
     });
    }}>
     <fieldset disabled={busy}>
      <label>
       <span>Current reported encryption</span>
       <select aria-label="Current reported encryption"
        name="encryption" defaultValue={d.encryption||'unknown'}>
        {['unknown','enabled','disabled'].map(value=>(
         <option key={value}>{value}</option>
        ))}
       </select>
      </label>
      {field('last_patch_date','Reported update date',
       d.last_patch_date,{type:'date',max:securityToday()})}
     </fieldset>
     <button disabled={busy}>Record device check-in</button>
    </form>
   )}

   <p className="ts-muted">
    These are reported inventory checks, not readings from a device agent.
   </p>
  </section>
 );
}

export default function SecurityWorkspace({
 moduleId,userId,employees=[],records:legacy=[]
}){
 const module=securityModules[moduleId];
 const kind=module.kind;

 const [data,setData]=useState(blank);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const [query,setQuery]=useState('');
 const [showArchived,setShowArchived]=useState(false);
 const [draft,setDraft]=useState(null);

 const alive=useRef(true);
 const generation=useRef(0);
 const lock=useRef(false);

 const manage=['manager','admin'].includes(data.role);
 const name=id=>employees.find(e=>e.id===id)?.display_name
  ||(id?'Employee':'Unassigned');

 const refresh=useCallback(async()=>{
  const version=++generation.current;
  setLoading(true);
  try{
   const result=await securityRequest(userId,'list',null,{kind});
   if(alive.current&&version===generation.current){
    setData(result);
    setError('');
   }
  }catch(failure){
   if(alive.current&&version===generation.current)setError(failure.message);
  }finally{
   if(alive.current&&version===generation.current)setLoading(false);
  }
 },[kind,userId]);

 useEffect(()=>{
  alive.current=true;
  refresh();
  const focus=()=>{
   if(!lock.current&&document.visibilityState==='visible')refresh();
  };
  window.addEventListener('focus',focus);
  return ()=>{
   alive.current=false;
   generation.current++;
   window.removeEventListener('focus',focus);
  };
 },[refresh]);

 async function act(action,record,payload={}){
  if(lock.current)return;
  lock.current=true;
  setBusy(true);
  setError('');
  setMessage('');

  try{
   const result=await securityRequest(userId,action,record?.id,payload);
   if(!alive.current)return;
   if(action==='save')setDraft(null);
   setMessage(
    action==='respond'&&kind==='training'
     ?result.completed_at
       ?'Training completed.'
       :`Score ${result.score}/100. Review the lesson and retry.`
     :'Saved.'
   );
   await refresh();
   return result;
  }catch(failure){
   if(alive.current)setError(failure.message);
   return false;
  }finally{
   lock.current=false;
   if(alive.current)setBusy(false);
  }
 }

 const visible=data.records.filter(r=>
  (showArchived||r.status!=='archived')&&
  `${r.title} ${r.description} ${name(r.owner_id)} ${r.details.asset_tag||''} ${r.details.reference||''}`
   .toLowerCase().includes(query.toLowerCase())
 );

 const stats=securityStats(kind,data.records,data.assignments);
 const earlier=legacy.filter(r=>r.module_id===moduleId);

 function exportRows(){
  const escape=value=>{
   let text=String(value??'');
   if(/^[=+@\-\t\r]/.test(text))text="'"+text;
   return '"'+text.replaceAll('"','""')+'"';
  };
  const rows=[
   ['Title','Status','Owner','Due date'],
   ...visible.map(r=>[
    r.title,label(r.status),name(r.owner_id),r.due_date||''
   ])
  ];
  const url=URL.createObjectURL(new Blob([
   '\uFEFF'+rows.map(row=>row.map(escape).join(',')).join('\r\n')
  ],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=kind+'-records.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }

 return (
  <section className="td-security" aria-label={module.title}>
   <header className="ts-header">
    <div>
     <span><ShieldCheck size={18}/> SECURITY WORKSPACE</span>
     <h1>{module.title}</h1>
     <p>{module.note}</p>
    </div>
    <div className="ts-actions">
     <button disabled={busy||loading} onClick={refresh}
      aria-label="Refresh security workspace">
      <RefreshCw size={17}/>
     </button>
     {manage&&(
      <button onClick={()=>setDraft({
       id:crypto.randomUUID(),details:{}
      })} disabled={busy}>
       <Plus size={16}/>{module.action}
      </button>
     )}
    </div>
   </header>

   {error&&<p role="alert" className="ts-error">{error}</p>}
   {message&&<p role="status" className="ts-message">{message}</p>}

   <div className="ts-stats">
    {stats.map(([title,value])=>(
     <article key={title}><small>{title}</small><strong>{value}</strong></article>
    ))}
   </div>

   <div className="ts-toolbar">
    <label>
     <Search size={17}/>
     <input aria-label="Search loaded security records"
      placeholder="Search loaded records…"
      value={query} onChange={e=>setQuery(e.target.value)}/>
    </label>
    <label>
     <input type="checkbox" checked={showArchived}
      onChange={e=>setShowArchived(e.target.checked)}/>
     Include archived
    </label>
    <button onClick={exportRows} disabled={!visible.length}>
     <Download size={16}/>Export list
    </button>
   </div>

   {loading&&<p role="status">Loading security records…</p>}
   {data.truncated&&(
    <p className="ts-muted">
     Showing the latest 500 accessible records.
     The counts describe the loaded records.
    </p>
   )}

   {draft&&(
    <RecordForm key={draft.id} draft={draft} kind={kind}
     employees={employees} userId={userId} busy={busy}
     onSave={payload=>act('save',draft,payload)}
     onCancel={()=>setDraft(null)}/>
   )}

   <div className="ts-records">
    {visible.map(record=>{
     const assignments=data.assignments.filter(a=>a.record_id===record.id);
     const mine=assignments.find(a=>a.employee_id===userId);
     const overdue=record.status!=='archived'
      &&record.due_date
      &&record.due_date<securityToday()
      &&(
       kind==='compliance'
        ?record.status!=='verified'
        :['phishing','training'].includes(kind)
         ?assignments.some(a=>!a.completed_at)
         :true
      );

     return (
      <details className="ts-record" key={record.id}>
       <summary>
        <span className="ts-record-icon">
         {kind==='device'
          ?<Monitor size={20}/>
          :kind==='training'
           ?<BookOpen size={20}/>
           :<ShieldCheck size={20}/>}
        </span>
        <span>
         <strong>{record.title}</strong>
         <small>
          {name(record.owner_id)}
          {record.due_date?' · '+securityDate(record.due_date):''}
          {assignments.length
           ?' · '+assignments.filter(a=>a.completed_at).length+
             '/'+assignments.length+' completed'
           :''}
         </small>
        </span>
        <span className={'ts-status '+(overdue?'is-late':'')}>
         {overdue?'Overdue · ':''}{label(record.status)}
        </span>
       </summary>

       <div className="ts-record-body">
        {record.description&&(
         <p className="ts-lesson">{record.description}</p>
        )}

        {manage&&(
         <div className="ts-actions">
          <button disabled={busy} onClick={()=>setDraft(record)}>Edit</button>
          {record.status!=='archived'&&(
           <button disabled={busy} onClick={()=>{
            if(window.confirm(
             'Archive “'+record.title+'”? Its history will be kept.'
            ))act('archive',record);
           }}>
            <Archive size={15}/>Archive
           </button>
          )}
         </div>
        )}

        {kind==='phishing'&&(
         <Exercise record={record} mine={mine} busy={busy} act={act}/>
        )}
        {kind==='training'&&(
         <Training record={record} mine={mine} busy={busy} act={act}/>
        )}
        {kind==='compliance'&&(
         <Evidence record={record} busy={busy} act={act}/>
        )}
        {kind==='device'&&(
         <Device record={record} busy={busy} act={act}/>
        )}

        {manage&&assignments.length>0&&(
         <div className="ts-table">
          <table>
           <caption>Participant outcomes</caption>
           <thead>
            <tr>
             <th>Employee</th>
             <th>Completed</th>
             <th>Score / attempts</th>
             {kind==='phishing'&&<><th>Opened</th><th>Reported</th></>}
            </tr>
           </thead>
           <tbody>
            {assignments.map(a=>(
             <tr key={a.employee_id}>
              <td>{name(a.employee_id)}</td>
              <td>{securityDate(a.completed_at)}</td>
              <td>{a.score??'—'} / {a.attempts}</td>
              {kind==='phishing'&&(
               <>
                <td>{securityDate(a.clicked_at)}</td>
                <td>{securityDate(a.reported_at)}</td>
               </>
              )}
             </tr>
            ))}
           </tbody>
          </table>
         </div>
        )}

        {manage&&(
         <details className="ts-history">
          <summary>Recent recorded changes</summary>
          {data.events.filter(e=>e.record_id===record.id).map(e=>(
           <p key={e.id}>
            {label(e.action)} · {name(e.actor_id)} · {securityDate(e.created_at)}
           </p>
          ))}
         </details>
        )}
       </div>
      </details>
     );
    })}
   </div>

   {!loading&&!visible.length&&(
    <p className="ts-empty">
     {manage
      ?'No matching records. Create the first one above.'
      :'No matching records are assigned to you.'}
    </p>
   )}

   {manage&&earlier.length>0&&(
    <details className="ts-legacy">
     <summary>Earlier workspace records ({earlier.length})</summary>
     <p>These existing records are retained separately from the new workflows.</p>
     {earlier.map(r=>(
      <article key={r.id}>
       <strong>{r.title}</strong>
       <p>{r.description}</p>
       <small>{label(r.status)}</small>
      </article>
     ))}
    </details>
   )}
  </section>
 );
}
