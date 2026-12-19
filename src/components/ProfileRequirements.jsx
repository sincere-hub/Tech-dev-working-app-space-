import {createPortal} from "react-dom";

import {useCallback,useEffect,useRef,useState} from "react";

import {
  ShieldCheck,BriefcaseBusiness,Phone,Mail,
  CalendarDays,Hash,Info,Plus,Trash2,
  RefreshCw,UserRound,ClipboardCheck
} from "lucide-react";

import {supabase} from "../lib/supabase.js";
import "./profile-requirements.css";

export function positionLabel(person){
  const title=String(person?.job_title||"").trim();

  return title&&title.toLowerCase()!=="employee"
    ?title
    :"Position not set";
}

export function accessLabel(person){
  return person?.role==="admin"?"Admin":
    person?.role==="manager"?"Manager":"";
}

export function PositionText({person}){
  const access=accessLabel(person);

  return (
    <span className="td-position-text">
      {access&&<span className="td-position-access">{access}</span>}
      <span>{positionLabel(person)}</span>
    </span>
  );
}

const fieldIcons={
  tel:Phone,
  email:Mail,
  number:Hash,
  date:CalendarDays,
  text:Info
};

export function EmployeeDirectoryDetails({employee}){
  const access=accessLabel(employee);

  return (
    <div className="td-directory-details">
      {access&&
        <span className="td-directory-access">
          <ShieldCheck size={14}/>{access}
        </span>
      }

      <div className="td-directory-field">
        <BriefcaseBusiness size={16}/>
        <span>{positionLabel(employee)}</span>
      </div>

      {Object.entries(employee.directory_details||{}).map(([key,field])=>{
        const Icon=fieldIcons[field.type]||Info;

        return (
          <div className="td-directory-field" key={key}>
            <Icon size={16}/>
            <div>
              <small>{field.label}</small>
              <span>{field.value}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

async function rpc(name,args={}){
  const {data,error}=await supabase.rpc(name,args);
  if(error)throw Error(error.message);
  return data;
}

export function useProfileRequest(userId,online){
  const [result,setResult]=useState(null);
  const [error,setError]=useState("");
  const sequence=useRef(0);

  const reload=useCallback(async()=>{
    if(!userId||!online||!supabase)return;

    const current=++sequence.current;

    try{
      const data=await rpc("td_profile_state");

      if(current===sequence.current){
        setResult({owner:userId,data});
        setError("");
      }

      return data;
    }catch(e){
      if(current===sequence.current){
        setResult(null);
        setError(e.message);
      }
    }
  },[userId,online]);

  useEffect(()=>{
    if(!userId||!online)return;

    reload();

    const timer=setInterval(reload,15000);
    window.addEventListener("focus",reload);

    return()=>{
      sequence.current++;
      clearInterval(timer);
      window.removeEventListener("focus",reload);
    };
  },[userId,online,reload]);

  return {
    state: result && userId && result.owner === userId && online ? result.data : null,
    error,
    reload
  };
}

export function RequiredProfile({
  request,offline=false,onSignOut,onSaved
}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  const state=request?.state;

  async function submit(event){
    event.preventDefault();

    if(busy||!state?.required)return;

    const values=Object.fromEntries(
      new FormData(event.currentTarget).entries()
    );

    setBusy(true);
    setError("");

    try{
      await rpc("td_profile_submit",{
        p_revision:state.revision,
        p_values:values
      });

      await onSaved?.();
      await request.reload();
    }catch(e){
      setError(e.message);
    }finally{
      setBusy(false);
    }
  }

  return (
    <main className="td-required-profile">
      <header className="td-required-header">
        <img
          src={import.meta.env.BASE_URL+"techdev-mark.png"}
          alt="TechDev"
        />
        <strong>TECH DEV</strong>
      </header>

      <section className="td-required-card">

        <span className="td-required-icon">
          <UserRound size={28}/>
        </span>

        <h1>{offline?"Connection required":
          state?.required?"Complete your employee profile":
          "Verifying your workspace profile"}</h1>

        {offline?
          <p>Connect to the internet to verify your employee information before opening the workspace.</p>
        :!state?
          <>
            <p role="status">
              {request?.error?"Could not verify your profile.":"Checking workspace requirements…"}
            </p>

            {request?.error&&
              <p className="td-profile-error">{request.error}</p>
            }

            <button
              type="button"
              className="td-profile-secondary"
              onClick={()=>request.reload()}
            ><RefreshCw size={16}/>Retry</button>
          </>
        :
          <>
            <p>Complete the information requested by your administrator to continue.</p>

            <form
              key={state.revision}
              onSubmit={submit}
              className="td-profile-form"
            >
              {state.fields.map(field=>{
                const Icon=field.id==="position"
                  ?BriefcaseBusiness
                  :fieldIcons[field.type]||Info;

                return (
                  <label key={field.id}>
                    <span>
                      <Icon size={16}/>
                      {field.label}
                      <b aria-hidden="true">*</b>
                    </span>

                    <input
                      name={field.id}
                      type={field.type}
                      defaultValue={state.values?.[field.id]||""}
                      required
                      maxLength={field.id==="position"?120:250}
                      autoComplete={field.type==="tel"?"tel":
                        field.type==="email"?"email":
                        field.id==="position"?"organization-title":"off"}
                      placeholder={field.id==="position"?
                        "e.g. Lead Developer & Graphics Designer":
                        field.type==="tel"?"+27 …":undefined}
                    />

                    <small>
                      {field.id==="position"||field.shared?
                        "Visible in the employee directory":
                        "Private — administrators only"}
                    </small>
                  </label>
                );
              })}

              {error&&<p role="alert" className="td-profile-error">{error}</p>}

              <button
                type="submit"
                className="td-profile-primary"
                disabled={busy}
              >
                <ShieldCheck size={17}/>
                {busy?"Saving information…":"Save and continue"}
              </button>
            </form>

            {state.admin&&
              <ProfileRequestAdmin request={request}/>
            }
          </>
        }

        <button
          type="button"
          className="td-profile-secondary"
          disabled={busy}
          onClick={onSignOut}
        >Sign out</button>

      </section>
    </main>
  );
}


/* TD_PERSONAL_PROFILE_V2 */

export function ProfilePersonalInformation({request,onSaved}){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [failed,setFailed]=useState(false);

  const state=request?.state;

  if(!state)return null;

  async function save(event){
    event.preventDefault();

    if(busy)return;

    const values=Object.fromEntries(
      new FormData(event.currentTarget).entries()
    );

    setBusy(true);
    setMessage("");
    setFailed(false);

    try{
      await rpc("td_profile_submit",{
        p_revision:state.revision,
        p_values:values
      });

      await onSaved?.();
      await request.reload();

      setMessage("Your information has been saved.");
    }catch(error){
      setFailed(true);
      setMessage(error.message);
    }finally{
      setBusy(false);
    }
  }

  return (
    <section className="td-personal-info">
      <header className="td-personal-heading">
        <UserRound size={22}/>
        <div>
          <h2>My employee information</h2>
          <p>Manage your employment and contact details.</p>
        </div>
      </header>

      <form
        key={state.revision}
        className="td-personal-form"
        onSubmit={save}
      >
        {[...state.fields].sort((x,y)=>
          Number(y.id==="position")-Number(x.id==="position")
        ).map(field=>{
          const Icon=field.id==="position"
            ?BriefcaseBusiness
            :fieldIcons[field.type]||Info;

          return (
            <label key={field.id} className="td-personal-field">
              <span className="td-personal-label">
                <Icon size={17}/>
                {field.label}
              </span>

              <input
                name={field.id}
                type={field.type}
                required
                defaultValue={state.values?.[field.id]||""}
                maxLength={field.id==="position"?120:250}
                autoComplete={
                  field.id==="position"?"organization-title":
                    field.type==="tel"?"tel":
                    field.type==="email"?"email":"off"
                }
                placeholder={
                  field.id==="position"?
                    "e.g. Lead Developer & Graphics Designer":
                  field.type==="tel"?
                    "Enter your cellphone number":
                    "Enter "+field.label.toLowerCase()
                }
              />

              <small>
                {field.id==="position"||field.shared?
                  "Visible in the employee directory":
                  "Private — administrators only"}
              </small>
            </label>
          );
        })}

        {message&&
          <p
            role={failed?"alert":"status"}
            className={failed?"td-personal-error":"td-personal-success"}
          >{message}</p>
        }

        <button
          type="submit"
          className="td-profile-primary"
          disabled={busy}
        >
          <ShieldCheck size={17}/>
          {busy?"Saving information…":"Save my information"}
        </button>
      </form>
    </section>
  );
}


function ProfileAdminDialog({request,onClose}){
  const state=request.state;

  const dialog=useRef(null);

  const [fields,setFields]=useState(state.fields||[]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [tab,setTab]=useState("configure");
  const [responses,setResponses]=useState([]);

  useEffect(()=>{
    const element=dialog.current;

    if(element&&!element.open){
      element.showModal();
    }

    return()=>{
      if(element?.open)element.close();
    };
  },[]);

  useEffect(()=>{
    setFields(state.fields||[]);
  },[state.revision]);

  function change(id,patch){
    setFields(previous=>previous.map(field=>
      field.id===id?{...field,...patch}:field
    ));
  }

  function addField(){
    if(fields.length>=20)return;

    setFields(previous=>[
      ...previous,
      {
        id:"f_"+crypto.randomUUID().replaceAll("-",""),
        label:"",
        type:"text",
        shared:false
      }
    ]);
  }

  async function publish(active){
    if(busy)return;

    if(active&&fields.some(field=>!field.label.trim())){
      setMessage("Please enter a field name for every required item.");
      return;
    }

    if(active&&!window.confirm(
      "Require everyone to complete this information, including administrators?"
    ))return;

    setBusy(true);
    setMessage("");

    try{
      await rpc("td_profile_configure",{
        p_active:active,
        p_fields:active?fields:state.fields
      });

      await request.reload();

      setMessage(active?
        "The information request has been published.":
        "The mandatory information request has been stopped.");
    }catch(error){
      setMessage(error.message);
    }finally{
      setBusy(false);
    }
  }

  async function loadResponses(){
    setTab("responses");
    setBusy(true);
    setMessage("");

    try{
      setResponses(
        await rpc("td_profile_admin_responses")||[]
      );
    }catch(error){
      setMessage(error.message);
    }finally{
      setBusy(false);
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="td-profile-config-dialog"
      onCancel={event=>{
        event.preventDefault();
        if(!busy)onClose();
      }}
    >
      <header className="td-profile-dialog-header">
        <div>
          <p>ADMINISTRATOR CONTROLS</p>
          <h2>Employee information requests</h2>
        </div>

        <button
          type="button"
          className="td-profile-secondary"
          aria-label="Close administrator controls"
          disabled={busy}
          onClick={onClose}
        >Close</button>
      </header>

      <div className="td-profile-dialog-tabs">
        <button
          type="button"
          data-active={tab==="configure"}
          onClick={()=>setTab("configure")}
        >Configure request</button>

        <button
          type="button"
          data-active={tab==="responses"}
          onClick={loadResponses}
          disabled={busy}
        >Employee responses</button>
      </div>

      <div className="td-profile-dialog-body">

        {tab==="configure"?<>
          <div className="td-request-status">
            <span className={
              "td-request-dot"+
              (state.active?" active":"")
            }/>

            <div>
              <strong>
                {state.active?
                  "Information request active":
                  "No active information request"}
              </strong>

              <p>
                {state.active?
                  "Employees must complete the requested information.":
                  "Employees may update their own profiles normally."}
              </p>
            </div>
          </div>

          <div className="td-request-config-grid">
            <section className="td-request-builder">

              <h3>Information to collect</h3>

              {fields.map(field=>{
                const fixed=["position","cellphone"].includes(field.id);

                const Icon=field.id==="position"?
                  BriefcaseBusiness:
                  fieldIcons[field.type]||Info;

                return (
                  <article
                    className="td-request-field-card"
                    key={field.id}
                  >
                    <header>
                      <Icon size={18}/>
                      <strong>{field.label||"New field"}</strong>

                      {fixed?
                        <span className="td-request-core">Required</span>:
                        <button
                          type="button"
                          className="td-profile-secondary"
                          aria-label={"Remove "+field.label}
                          onClick={()=>setFields(previous=>
                            previous.filter(f=>f.id!==field.id)
                          )}
                        ><Trash2 size={15}/></button>
                      }
                    </header>

                    <label>
                      <span>Field name</span>
                      <input
                        value={field.label}
                        placeholder="e.g. Department"
                        maxLength={80}
                        onChange={e=>change(field.id,{
                          label:e.target.value
                        })}
                      />
                    </label>

                    <label>
                      <span>Answer format</span>
                      <select
                        value={field.type}
                        disabled={fixed}
                        onChange={e=>change(field.id,{
                          type:e.target.value
                        })}
                      >
                        <option value="text">Written answer</option>
                        <option value="tel">Phone number</option>
                        <option value="email">Email address</option>
                        <option value="number">Number</option>
                        <option value="date">Date</option>
                      </select>
                    </label>

                    <label className="td-request-checkbox">
                      <input
                        type="checkbox"
                        checked={field.id==="position"||field.shared}
                        disabled={field.id==="position"}
                        onChange={e=>change(field.id,{
                          shared:e.target.checked
                        })}
                      />

                      <span>Show answer in employee directory</span>
                    </label>
                  </article>
                );
              })}

              <button
                type="button"
                className="td-profile-secondary"
                onClick={addField}
                disabled={busy||fields.length>=20}
              ><Plus size={17}/>Add another field</button>

            </section>

            <section className="td-request-preview">
              <header>
                <ClipboardCheck size={18}/>
                <h3>Employee form preview</h3>
              </header>

              <p>This is what employees will be asked to complete.</p>

              {fields.map(field=>
                <div
                  className="td-request-preview-field"
                  key={field.id}
                >
                  <strong>{field.label||"New information"} *</strong>

                  <div className="td-request-fake-input">
                    {field.type==="date"?
                      "Choose a date":
                      field.type==="tel"?
                        "Enter cellphone number":
                        "Enter "+(field.label||"your answer").toLowerCase()}
                  </div>

                  <small>
                    {field.id==="position"||field.shared?
                      "Visible in employee directory":
                      "Private response"}
                  </small>
                </div>
              )}

              <div className="td-request-preview-submit">
                Save and continue
              </div>
            </section>
          </div>

          <p className="td-request-note">
            Request only information needed for work.
            Do not request passwords, PINs or recovery codes.
          </p>
        </>:
          <section className="td-request-responses">
            <h3>Submitted employee information</h3>

            {busy?<p>Loading responses…</p>:
              !responses.length?
                <div className="td-request-empty">
                  <ClipboardCheck size={30}/>
                  <strong>No responses submitted yet</strong>
                  <p>Employee responses will appear here after saving.</p>
                </div>:
                responses.map(response=>
                  <article
                    className="td-request-response-card"
                    key={response.id}
                  >
                    <strong>{response.name}</strong>
                    <p>{response.position}</p>

                    {Object.entries(response.answers||{}).map(([key,value])=>{
                      const field=state.fields.find(f=>f.id===key);
                      const Icon=fieldIcons[field?.type]||Info;

                      return (
                        <div className="td-directory-field" key={key}>
                          <Icon size={16}/>

                          <div>
                            <small>{field?.label||key}</small>
                            <span>{value}</span>
                          </div>
                        </div>
                      );
                    })}
                  </article>
                )
            }
          </section>
        }

        {message&&<p className="td-request-feedback" role="status">{message}</p>}
      </div>

      <footer className="td-profile-dialog-footer">
        {tab==="configure"&&<>
          {state.active&&
            <button
              type="button"
              className="td-profile-secondary"
              disabled={busy}
              onClick={()=>publish(false)}
            >Stop mandatory request</button>
          }

          <button
            type="button"
            className="td-profile-primary"
            disabled={busy}
            onClick={()=>publish(true)}
          >
            <ShieldCheck size={17}/>
            {busy?"Working…":"Publish mandatory request"}
          </button>
        </>}
      </footer>
    </dialog>,
    document.body
  );
}


export function ProfileRequestAdmin({request}){
  const [open,setOpen]=useState(false);

  if(!request?.state?.admin)return null;

  return (
    <>
      <button
        type="button"
        className="td-profile-admin-launch"
        onClick={()=>setOpen(true)}
      >
        <ShieldCheck size={22}/>

        <span>
          <strong>Administrator controls</strong>
          <small>Manage required employee information</small>
        </span>
      </button>

      {open&&
        <ProfileAdminDialog
          request={request}
          onClose={()=>setOpen(false)}
        />
      }
    </>
  );
}

/* Custom review question editor */

export function ReviewQuestionEditor({value,onChange}){
  function change(kind,key,text){
    onChange({
      ...value,
      [kind]:{...value[kind],[key]:text}
    });
  }

  function add(kind){
    if(Object.keys(value[kind]||{}).length>=24)return;

    const key="q_"+crypto.randomUUID().replaceAll("-","");

    change(kind,key,"");
  }

  function remove(kind,key){
    const section={...value[kind]};
    delete section[key];
    onChange({...value,[kind]:section});
  }

  return (
    <section className="td-review-questions">
      <h3>Review questions</h3>
      <p>Customise the questions for this review.</p>

      {["self","manager"].map(kind=>
        <div className="td-review-question-section" key={kind}>
          <h4>{kind==="self"?"Employee self-assessment":"Reviewer assessment"}</h4>

          {Object.entries(value[kind]||{}).map(([key,text],i)=>
            <div className="td-review-question-row" key={key}>
              <input
                aria-label={"Question "+(i+1)}
                value={text}
                required
                maxLength={240}
                placeholder="Enter a review question"
                onChange={e=>change(kind,key,e.target.value)}
              />

              {key.startsWith("q_")&&
                <button
                  type="button"
                  className="td-profile-secondary"
                  aria-label="Remove question"
                  onClick={()=>remove(kind,key)}
                ><Trash2 size={16}/></button>
              }
            </div>
          )}

          <button
            type="button"
            className="td-profile-secondary"
            disabled={Object.keys(value[kind]||{}).length>=24}
            onClick={()=>add(kind)}
          ><Plus size={16}/>Add question</button>
        </div>
      )}
    </section>
  );
}

export function ReviewEditPanel({
  review,defaults,busy,onSave
}){
  const [value,setValue]=useState(review.review_questions||defaults);
  const [open,setOpen]=useState(false);

  async function save(event){
    event.preventDefault();

    const values=new FormData(event.currentTarget);

    const result=await onSave({
      p_review:review.id,
      p_version:review.version,
      p_title:values.get("title"),
      p_start:values.get("start"),
      p_end:values.get("end"),
      p_due:values.get("due"),
      p_questions:value
    });

    if(result)setOpen(false);
  }

  return (
    <div className="td-review-edit">
      {!open?
        <button
          type="button"
          className="td-profile-secondary"
          disabled={busy}
          onClick={()=>setOpen(true)}
        >Edit review & questions</button>
      :
        <form className="td-profile-form" onSubmit={save}>
          <label>
            <span>Review title</span>
            <input name="title" required maxLength={160} defaultValue={review.title}/>
          </label>

          <label>
            <span>Period start</span>
            <input name="start" required type="date" defaultValue={review.period_start}/>
          </label>

          <label>
            <span>Period end</span>
            <input name="end" required type="date" defaultValue={review.period_end}/>
          </label>

          <label>
            <span>Due date</span>
            <input name="due" required type="date" defaultValue={review.due_on}/>
          </label>

          <ReviewQuestionEditor value={value} onChange={setValue}/>

          <button
            type="submit"
            className="td-profile-primary"
            disabled={busy}
          >Save review changes</button>

          <button
            type="button"
            className="td-profile-secondary"
            disabled={busy}
            onClick={()=>setOpen(false)}
          >Cancel</button>
        </form>
      }
    </div>
  );
}
