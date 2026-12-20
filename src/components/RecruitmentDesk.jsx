import {useEffect,useMemo,useRef,useState} from "react";
import {
  BriefcaseBusiness,Plus,RefreshCw,
  Search,Download,Users
} from "lucide-react";
import {supabase} from "../lib/supabase.js";
import EmployeeAvatar from "./EmployeeAvatar.jsx";
import "./recruitment-desk.css";

const stages = ["applied","screening","interview","offer","hired"];

const titles = {
  applied:"Applied",
  screening:"Screening",
  interview:"Interview",
  offer:"Offer",
  hired:"Hired",
  rejected:"Rejected",
  withdrawn:"Withdrawn",
  open:"Open",
  draft:"Draft",
  closed:"Closed",
  active:"Active"
};

const status = r =>
  r.disposition === "active" ? r.stage : r.disposition;

const active = r =>
  r.disposition === "active" && r.stage !== "hired";

const formatDate = value => value
  ? new Date(value.length===10
      ? value+"T12:00:00+02:00" : value)
      .toLocaleDateString("en-ZA",{
        day:"numeric",
        month:"short",
        year:"numeric",
        timeZone:"Africa/Johannesburg"
      })
  : "—";

function chunks(items,size){
  const results=[];
  for(let i=0;i<items.length;i+=size)
    results.push(items.slice(i,i+size));
  return results;
}

async function readPages(makeQuery,signal){
  const result=[];

  for(let offset=0;;offset+=200){
    const {data,error}=await makeQuery()
      .range(offset,offset+199)
      .abortSignal(signal);

    if(signal.aborted) throw Error("Cancelled");

    if(error||!Array.isArray(data))
      throw Error("Hiring metrics could not be loaded.");

    result.push(...data);

    if(data.length<200) return result;
  }
}

function useRecruitmentMetrics(jobs,userId,role,refresh,loading){
  const scope=jobs.map(j=>j.id).sort().join(",");
  const key=JSON.stringify([userId,role,scope,refresh]);

  const [result,setResult]=useState(null);

  useEffect(()=>{
    if(
      loading ||
      !userId ||
      !["manager","admin"].includes(role)
    ) return;

    const controller=new AbortController();
    const signal=controller.signal;

    async function load(){
      try{
        const rows=[];

        for(const ids of chunks(scope?scope.split(","):[],50)){
          rows.push(...await readPages(()=>supabase
            .from("td_hiring_candidates")
            .select("id,job_id,stage,disposition,created_at")
            .in("job_id",ids)
            .order("id"),signal
          ));
        }

        const hired=rows.filter(r=>
          r.stage==="hired"&&r.disposition==="active"
        );

        const firstHire=new Map();
        let hireError=false;

        try{
          for(const ids of chunks(hired.map(r=>r.id),50)){
            const events=await readPages(()=>supabase
              .from("td_hiring_events")
              .select("candidate_id,created_at")
              .in("candidate_id",ids)
              .eq("stage","hired")
              .eq("disposition","active")
              .order("id"),signal
            );

            for(const e of events){
              const time=Date.parse(e.created_at);

              if(
                Number.isFinite(time) &&
                (
                  !firstHire.has(e.candidate_id) ||
                  time<firstHire.get(e.candidate_id)
                )
              ){
                firstHire.set(e.candidate_id,time);
              }
            }
          }
        }catch{
          if(signal.aborted)return;
          hireError=true;
        }

        const days=hired.map(r=>
          (firstHire.get(r.id)-Date.parse(r.created_at))/86400000
        ).filter(n=>Number.isFinite(n)&&n>=0);

        if(!signal.aborted)
          setResult({
            key,rows,
            days:hireError?[]:days,
            hireError
          });

      }catch{
        if(!signal.aborted)setResult({key,error:true});
      }
    }

    void load();

    return ()=>controller.abort();

  },[key,loading]);

  return !loading && result?.key===key ? result : null;
}

function Badge({value}){
  return <span className="rd-badge" data-status={value}>
    {titles[value]||value}
  </span>;
}

function Pipeline({rows}){
  if(!rows)return <span className="rd-muted">Loading…</span>;

  const counts=stages.map(stage=>rows.filter(r=>
    r.disposition==="active"&&r.stage===stage
  ).length);

  const total=counts.reduce((a,b)=>a+b,0);

  return <div className="rd-pipeline">
    <div
      className="rd-progress"
      role="img"
      aria-label={stages.map((stage,i)=>
        titles[stage]+": "+counts[i]
      ).join(", ")}
    >
      {counts.map((count,i)=>count>0&&
        <span
          key={i}
          data-stage={stages[i]}
          style={{flexGrow:count}}
        />
      )}
    </div>

    <small>
      {total
        ? counts[2]+" interview · "+counts[3]+" offer · "+counts[4]+" hired"
        : "No active pipeline"}
    </small>
  </div>;
}

function downloadCsv(name,lines){
  const quote=value=>{
    let text=String(value??"");

    if(/^\s*[=+@-]|^[\t\r\n]/.test(text))
      text="'"+text;

    return '"'+text.replace(/"/g,'""')+'"';
  };

  const url=URL.createObjectURL(new Blob([
    "\uFEFF",
    lines.map(line=>line.map(quote).join(",")).join("\r\n")
  ],{type:"text/csv;charset=utf-8"}));

  const link=document.createElement("a");
  link.href=url;
  link.download=name;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export default function RecruitmentDesk(p){

  const {
    jobs,job,shown,rows,candidate,candidateId,
    busy,loading,candidateLoading,ready,
    personName,vacancyForm,candidateForm,candidateDetail
  }=p;

  const [tab,setTab]=useState("vacancies");
  const [jobQuery,setJobQuery]=useState("");
  const [jobStatus,setJobStatus]=useState("all");

  const section=useRef(null);
  const inspector=useRef(null);
  const listing=useRef(null);

  const metrics=useRecruitmentMetrics(
    jobs,p.userId,p.role,p.refresh,loading
  );

  const counts=useMemo(()=>{
    if(!metrics||metrics.error)return null;

    const map=new Map(jobs.map(j=>[j.id,[]]));

    for(const r of metrics.rows)
      if(map.has(r.job_id))map.get(r.job_id).push(r);

    return map;
  },[metrics,jobs]);

  const done=Boolean(counts);

  const open=jobs.filter(j=>j.status==="open").length;
  const draft=jobs.filter(j=>j.status==="draft").length;

  const allRows=metrics?.rows||[];

  const offers=allRows.filter(r=>
    r.stage==="offer"&&r.disposition==="active"
  ).length;

  const hires=allRows.filter(r=>
    r.stage==="hired"&&r.disposition==="active"
  ).length;

  const average=metrics?.days?.length
    ? Math.round(
        metrics.days.reduce((a,b)=>a+b,0)/metrics.days.length
      )
    : null;

  const visible=jobs.filter(j=>
    (jobStatus==="all"||j.status===jobStatus)&&
    [j.title,j.location,personName(j.owner_id),j.status]
      .join(" ")
      .toLowerCase()
      .includes(jobQuery.trim().toLowerCase())
  );

  const decisions=shown.filter(r=>
    ["offer","hired"].includes(r.stage) ||
    r.disposition!=="active"
  );

  const applications=tab==="decisions"?decisions:shown;
  const disabled=busy||loading;

  const refreshing=loading||
    candidateLoading||
    (!metrics&&jobs.length>0);

  function showInspector(){
    requestAnimationFrame(()=>{
      if((section.current?.clientWidth||0)<980)
        inspector.current?.scrollIntoView({
          block:"start",
          behavior:"auto"
        });
    });
  }

  function selectTab(next,scroll=false){
    setTab(next);
    p.onResetView();

    if(scroll)requestAnimationFrame(()=>
      listing.current?.scrollIntoView({
        block:"start",behavior:"auto"
      })
    );
  }

  function selectVacancy(id){
    p.onSelectJob(id);
    showInspector();
  }

  function newVacancy(){
    setTab("vacancies");
    p.onNew();
    showInspector();
  }

  function addApplication(){
    setTab("candidates");
    p.onAdd();
    showInspector();
  }

  function exportView(){
    if(tab==="vacancies"){
      downloadCsv("TechDev-vacancies.csv",[
        ["Vacancy","Location","Hiring owner","Status","Applications","Updated"],
        ...visible.map(j=>[
          j.title,j.location,personName(j.owner_id),
          j.status,counts?.get(j.id)?.length??"",j.updated_at
        ])
      ]);
    }else{
      downloadCsv("TechDev-applications.csv",[
        ["Vacancy","Candidate","Stage","Status","Follow-up"],
        ...applications.map(r=>[
          job?.title,r.full_name,r.stage,r.disposition,r.follow_on
        ])
      ]);
    }
  }

  return <section className="td-recruiting rc-desk" ref={section}>

    <header className="rc-hero">
      <div>
        <span className="rd-hero-label">
          <BriefcaseBusiness size={14}/> People &amp; Talent
        </span>

        <h2>Build your next team</h2>
        <p>Manage vacancies, applications and hiring decisions.</p>
      </div>

      <button
        className="rc-primary"
        type="button"
        disabled={disabled}
        onClick={newVacancy}
      >
        <Plus size={16}/> New vacancy
      </button>
    </header>

    {p.error&&<p className="rc-error" role="alert">{p.error}</p>}
    {p.notice&&<p className="rc-success" role="status">{p.notice}</p>}

    <div className="rd-metrics">
      {[
        [
          "Active vacancies",
          loading?"—":open+draft,
          open+" open · "+draft+" draft"
        ],
        [
          "Total candidates",
          done?allRows.length:"—",
          done?allRows.filter(active).length+" active applications":"Loading hiring records"
        ],
        [
          "At offer stage",
          done?offers:"—",
          done?hires+" confirmed hires":"Pending records"
        ],
        [
          "Avg. time to hire",
          average===null?"—":average+" days",
          metrics?.hireError?"Hire history unavailable":
          metrics?.days?.length
            ?"From application to hire · "+metrics.days.length+" records"
            :"No recorded hire duration"
        ]
      ].map(([name,value,sub])=>
        <article className="rc-panel rd-metric" key={name}>
          <span>{name}</span>
          <strong>{value}</strong>
          <small>{sub}</small>
        </article>
      )}
    </div>

    {metrics?.error&&
      <p className="rc-error">
        Hiring metrics unavailable. Refresh to retry.
      </p>
    }

    {jobs.length>=p.jobLimit&&
      <small>
        Metrics cover currently loaded vacancies.
        Load more for a wider view.
      </small>
    }

    <nav className="rd-tabs" aria-label="Recruitment views">
      {[
        ["vacancies","Vacancies"],
        ["candidates","Candidate pool"],
        ["decisions","Offers & decisions"]
      ].map(([id,title])=>
        <button
          type="button"
          key={id}
          aria-pressed={tab===id}
          disabled={busy}
          onClick={()=>selectTab(id)}
        >
          {title}
        </button>
      )}
    </nav>

    <div className="rd-tools">

      {tab==="vacancies"?<>
        <select
          aria-label="Vacancy status"
          value={jobStatus}
          onChange={e=>setJobStatus(e.target.value)}
        >
          <option value="all">All vacancies</option>
          <option value="open">Open</option>
          <option value="draft">Draft</option>
          <option value="closed">Closed</option>
        </select>

        <label className="rd-search">
          <Search size={16}/>
          <input
            aria-label="Search vacancies"
            placeholder="Search vacancies, hiring owners…"
            value={jobQuery}
            onChange={e=>setJobQuery(e.target.value)}
          />
        </label>
      </>:<>
        <select
          aria-label="Select vacancy"
          value={job?.id||""}
          disabled={disabled}
          onChange={e=>p.onSelectJob(e.target.value)}
        >
          {!jobs.length&&<option value="">No vacancies</option>}

          {jobs.map(j=>
            <option key={j.id} value={j.id}>{j.title}</option>
          )}
        </select>

        <label className="rd-search">
          <Search size={16}/>
          <input
            aria-label="Search candidates"
            placeholder="Search candidate name, email or phone…"
            value={p.query}
            onChange={e=>p.onQuery(e.target.value)}
          />
        </label>

        {tab==="candidates"&&
          <select
            aria-label="Application status"
            value={p.filter}
            onChange={e=>p.onFilter(e.target.value)}
          >
            <option value="all">All applications</option>
            <option value="active">Active</option>
            <option value="hired">Hired</option>
            <option value="rejected">Rejected</option>
            <option value="withdrawn">Withdrawn</option>
          </select>
        }
      </>}

      <button
        type="button"
        className="rc-outline"
        disabled={disabled||candidateLoading}
        onClick={p.onRefresh}
      >
        <RefreshCw size={15} className={refreshing?"rd-spin":""}/>
        Refresh
      </button>

      <button
        type="button"
        className="rc-outline"
        disabled={
          disabled||
          (tab==="vacancies"
            ?!visible.length
            :!ready||!applications.length)
        }
        onClick={exportView}
      >
        <Download size={15}/> Export CSV
      </button>
    </div>

    <div className="rd-split">

      <div className="rd-list rc-panel" ref={listing}>

        <div className="rd-list-heading">
          <h3>
            {tab==="vacancies"?"Vacancies & pipeline":
              tab==="candidates"?"Candidate pool":
              "Hiring decisions & offers"}
          </h3>

          <small>
            {tab==="vacancies"?visible.length+" vacancies":
              ready?applications.length+" applications":"—"}
          </small>
        </div>

        {tab==="vacancies"?(
          loading
            ? <p className="rd-empty" role="status">Loading vacancies…</p>
            : visible.length
            ? <table className="rd-table">

              <colgroup>
                <col style={{width:"26%"}}/>
                <col style={{width:"18%"}}/>
                <col style={{width:"24%"}}/>
                <col style={{width:"10%"}}/>
                <col style={{width:"10%"}}/>
                <col style={{width:"12%"}}/>
              </colgroup>

              <thead>
                <tr>
                  <th>Vacancy / Location</th>
                  <th>Hiring owner</th>
                  <th>Stage progress</th>
                  <th>Applicants</th>
                  <th>Status</th>
                  <th>Updated</th>
                </tr>
              </thead>

              <tbody>
                {visible.map(j=>
                  <tr
                    key={j.id}
                    data-selected={j.id===job?.id}
                    onClick={()=>!disabled&&selectVacancy(j.id)}
                  >

                    <td data-label="Vacancy">
                      <button
                        className="rd-row-button"
                        type="button"
                        disabled={disabled}
                        onClick={e=>{
                          e.stopPropagation();
                          selectVacancy(j.id);
                        }}
                      >{j.title}</button>

                      <small>{j.location||"Location not set"}</small>
                    </td>

                    <td data-label="Hiring owner">
                      <div className="rd-owner">
                        <EmployeeAvatar
                          employeeId={j.owner_id}
                          size={26}
                          interactive={false}
                        />
                        <span>{personName(j.owner_id)}</span>
                      </div>
                    </td>

                    <td data-label="Stage progress">
                      <Pipeline rows={counts?.get(j.id)}/>
                    </td>

                    <td data-label="Applicants">
                      {counts?counts.get(j.id)?.length??0:"—"}
                    </td>

                    <td data-label="Status">
                      <Badge value={j.status}/>
                    </td>

                    <td data-label="Updated">
                      <small>{formatDate(j.updated_at)}</small>
                    </td>

                  </tr>
                )}
              </tbody>
            </table>

            : <div className="rd-empty">
                <BriefcaseBusiness size={28}/>
                <p>
                  {jobs.length
                    ?"No vacancies match your filters."
                    :"Create your first vacancy to get started."}
                </p>
              </div>
        ):(
          !job
            ? <p className="rd-empty">Create or select a vacancy.</p>
            : candidateLoading
            ? <p className="rd-empty" role="status">Loading applications…</p>
            : ready&&applications.length

            ? <table className="rd-table rd-applications">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Stage / status</th>
                    <th>Next action</th>
                    <th>Follow-up</th>
                  </tr>
                </thead>

                <tbody>
                  {applications.map(r=>
                    <tr
                      key={r.id}
                      data-selected={candidateId===r.id}
                      onClick={()=>{
                        if(!disabled){
                          p.onSelectCandidate(r.id);
                          showInspector();
                        }
                      }}
                    >
                      <td data-label="Candidate">
                        <button
                          className="rd-row-button"
                          type="button"
                          disabled={disabled}
                          onClick={e=>{
                            e.stopPropagation();
                            p.onSelectCandidate(r.id);
                            showInspector();
                          }}
                        >
                          {r.full_name}
                        </button>

                        <small>{r.source||""}</small>
                      </td>

                      <td data-label="Stage / status">
                        <Badge value={status(r)}/>
                      </td>

                      <td data-label="Next action">
                        {r.next_action||"—"}
                      </td>

                      <td data-label="Follow-up">
                        {formatDate(r.follow_on)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

            : <p className="rd-empty">
                {ready
                  ?"No applications match this view."
                  :"Applications unavailable. Refresh to retry."}
              </p>
        )}

        {tab==="vacancies"&&jobs.length>=p.jobLimit&&
          <button
            type="button"
            className="rc-outline rd-more"
            disabled={disabled}
            onClick={p.onMoreJobs}
          >
            Load more vacancies
          </button>
        }

        {tab!=="vacancies"&&rows.length>=p.candidateLimit&&
          <button
            type="button"
            className="rc-outline rd-more"
            disabled={disabled||candidateLoading}
            onClick={p.onMoreCandidates}
          >
            Load more applications
          </button>
        }
      </div>

      <aside className="rd-inspector" ref={inspector}>

        {vacancyForm||
         candidateForm||
         (tab!=="vacancies"&&candidate&&candidateDetail)||(

          <section className="rc-panel rd-inspector-card">

            <div className="rd-inspector-heading">
              <strong>Vacancy inspector</strong>
              {job&&<Badge value={job.status}/>}
            </div>

            {job?<>

              <h3>{job.title}</h3>

              <div className="rd-inspector-meta">

                <div>
                  <small>Location</small>
                  <strong>{job.location||"—"}</strong>
                </div>

                <div>
                  <small>Hiring owner</small>
                  <div className="rd-owner">
                    <EmployeeAvatar
                      employeeId={job.owner_id}
                      size={28}
                      interactive={false}
                    />
                    <strong>{personName(job.owner_id)}</strong>
                  </div>
                </div>

                <div>
                  <small>Work arrangement</small>
                  <strong>{job.work_mode||"—"}</strong>
                </div>

                <div>
                  <small>Employment type</small>
                  <strong>
                    {String(job.employment||"—").replaceAll("_"," ")}
                  </strong>
                </div>

              </div>

              <h4>Role requirements</h4>

              <p className="rd-requirements">
                {job.requirements||"No requirements provided."}
              </p>

              <h4>Interview pipeline</h4>

              {stages.map(stage=>
                <div className="rd-stage" key={stage}>
                  <span>{titles[stage]}</span>

                  <strong>{counts
                    ? counts.get(job.id)?.filter(r=>
                        r.stage===stage&&r.disposition==="active"
                      ).length??0
                    : "—"}
                  </strong>
                </div>
              )}

              <div className="rd-inspector-actions">

                <button
                  type="button"
                  className="rc-outline"
                  disabled={disabled}
                  onClick={()=>{
                    p.onEdit();
                    showInspector();
                  }}
                >
                  Edit vacancy
                </button>

                <button
                  type="button"
                  className="rc-outline"
                  disabled={disabled}
                  onClick={()=>selectTab("candidates",true)}
                >
                  <Users size={15}/> View candidates
                </button>

                <button
                  type="button"
                  className="rc-primary"
                  disabled={disabled||job.status!=="open"}
                  onClick={addApplication}
                >
                  <Plus size={16}/> Add candidate
                </button>
              </div>

              {job.status!=="open"&&
                <small>Open the vacancy before adding candidates.</small>
              }

            </>:<p>Select a vacancy or create a new one.</p>}

          </section>
        )}
      </aside>
    </div>
  </section>;
}
