
import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase.js";
import {mochiCatalog} from "../lib/mochiCatalog.js";

export const getPages=role=>
  role==="admin"
    ?mochiCatalog.admin
    :role==="manager"
      ?mochiCatalog.manager
      :mochiCatalog.employee;

const norm=s=>String(s||"")
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu," ")
  .trim();

const peopleOf=list=>
  list.filter(p=>p.display_name&&!p.is_banned);

function answer(content,target){
  return {content,target};
}

function pageMatch(q,role){

  const n=norm(q);

  return getPages(role).map(p=>({

    p,

    score:Math.max(
      ...[p.title,...p.aliases.split(",")].map(a=>{

        const t=norm(a);

        return !t?0:
          n===t?1000+t.length:
          (" "+n+" ").includes(" "+t+" ")
            ?t.length:0;
      })
    )

  })).filter(x=>x.score)
    .sort((a,b)=>b.score-a.score)[0]?.p;
}

async function pending(userId,details=false){

  let q=supabase.from("tasks")
    .select("title,status,due_date",{
      count:"exact",
      head:!details
    })
    .eq("assignee_id",userId)
    .neq("status","done");

  if(details){
    q=q.order("due_date",{
      ascending:true,
      nullsFirst:false
    }).limit(6);
  }

  return await q;
}

export async function localAnswer({
  question,
  userId,
  employees,
  records,
  role
}){

  const q=norm(question);

  if(/^(my (open |pending )?tasks|what are my tasks|show (me )?my tasks|do i have (any )?tasks|how many (open )?tasks do i have|what should i work on)$/.test(q)){

    const r=await pending(userId,true);

    if(r.error){
      return answer(
        "I couldn't load your tasks right now.",
        "tasks"
      );
    }

    const list=(r.data||[]).map(x=>
      "• "+x.title+
      (x.due_date?" — due "+x.due_date:"")
    ).join("\n");

    const count=r.count??r.data?.length??0;

    return answer(
      count
        ?"You have "+count+
          " assigned task(s) not marked done.\n"+list
        :"You're all caught up!",
      "tasks"
    );
  }

  if(/^(am i clocked in|am i working|check my clock in|my clock in status|my attendance status)$/.test(q)){

    const r=await supabase.from("time_entries")
      .select("clocked_in_at")
      .eq("employee_id",userId)
      .is("clocked_out_at",null)
      .order("clocked_in_at",{ascending:false})
      .limit(1);

    if(r.error){
      return answer(
        "I couldn't verify your attendance.",
        "attendance"
      );
    }

    return answer(
      r.data?.length
        ?"You have an open time record since "+
          new Date(r.data[0].clocked_in_at).toLocaleString(
            "en-ZA",
            {timeZone:"Africa/Johannesburg"}
          )+"."
        :"You don't have an open clock-in record.",
      "attendance"
    );
  }

  const who=q.match(
    /^(?:who is|find employee|find colleague|who works as) (.+)$/
  );

  const canSeeDirectory=getPages(role).some(
    p=>p.id==="people.directory"
  );

  if(who&&canSeeDirectory){

    const matches=peopleOf(employees).filter(p=>
      norm(
        p.display_name+" "+
        (p.job_title||p.position||"")
      ).includes(who[1])
    ).slice(0,6);

    return answer(
      matches.length
        ?matches.map(p=>
          p.display_name+" — "+
          (p.job_title||p.position||"Position not set")
        ).join("\n")
        :"I couldn't match that person in the visible directory.",
      "people.directory"
    );
  }

  if(
    /^(who is on (my |the )?team|show (me )?(the )?team|list employees)$/.test(q)
    &&canSeeDirectory
  ){

    return answer(
      peopleOf(employees).slice(0,12).map(p=>
        p.display_name+" — "+
        (p.job_title||p.position||"Position not set")
      ).join("\n")||"No directory entries available.",
      "people.directory"
    );
  }

  const doc=q.match(
    /^(?:find|search for|look for) (?:the )?(?:document|file|wiki article|article) (.+)$/
  );

  if(doc&&getPages(role).some(
    p=>p.id==="collaboration.docs"
  )){

    const found=records.filter(r=>
      r.module_id==="collaboration.docs"&&
      (
        r.visibility==="company"||
        r.created_by===userId
      )&&norm(r.title).includes(doc[1])
    ).slice(0,6);

    return answer(
      found.length
        ?found.map(r=>"• "+r.title).join("\n")
        :"No match in the currently loaded documents. Try the full Knowledge Hub search.",
      "collaboration.docs"
    );
  }

  if(/^how (do|can) i clock in$/.test(q)){
    return answer(
      "Open Dashboard and use Clock in when your schedule permits. If it is locked, request an unlock from your administrator.",
      "overview"
    );
  }

  if(/^(where (is|are)|open|go to|take me to|navigate to|how (do|can) i find|show me)\b/.test(q)){

    const p=pageMatch(q,role);

    if(p){
      return answer(
        "You can find "+p.title+
        " in "+p.group+
        ". I can take you there.",
        p.id
      );
    }
  }

  return null;
}

// Guard against accidental sharing of workplace information.

export function mayBePrivate(q,employees){

  const n=norm(q);

  if(
    /\b(password|otp|api key|access token|salary|bank account|medical|phone number|private chat|payslip details)\b/i.test(q)||
    /\S+@\S+\.\S+|\+?\d[\d -]{7,}\d/.test(q)
  ){
    return true;
  }

  return peopleOf(employees).some(p=>
    norm(p.display_name).split(" ").some(part=>
      part.length>=4&&
      (" "+n+" ").includes(" "+part+" ")
    )
  );
}

// Mochi proactively greets employees using current information.

export function MochiStarter({userId,employees}){

  const name=employees.find(
    p=>p.id===userId
  )?.display_name?.split(/\s+/)[0]||"there";

  const [count,setCount]=useState(null);

  useEffect(()=>{

    let live=true;

    pending(userId).then(r=>{
      if(live&&!r.error)setCount(r.count);
    }).catch(()=>{});

    return()=>{live=false;};

  },[userId]);

  return (
    <p>
      {count>0
        ?"Hi "+name+"! You have "+count+
          " open task(s). Want to see them, or can I help you find something?"
        :"Hi "+name+
          "! Want me to help you find a colleague, locate a document or plan your workday?"
      }
    </p>
  );
}

// Employees can teach Mochi directly from conversations.

export function MochiTeach({suggestion,onBack}){

  const [title,setTitle]=useState("");
  const [body,setBody]=useState(suggestion.slice(0,2000));
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");

  async function submit(e){

    e.preventDefault();

    if(busy)return;

    setBusy(true);
    setStatus("");

    try{

      const {error}=await supabase.rpc(
        "td_mochi_submit_tip",
        {
          p_title:title.trim(),
          p_body:body.trim()
        }
      );

      if(error)throw error;

      setStatus("Submitted for administrator approval.");
      setTitle("");
      setBody("");

    }catch(e){

      setStatus(e.message||"Could not submit tip.");

    }finally{

      setBusy(false);
    }
  }

  return (
    <form
      className="td-mochi-teach"
      onSubmit={submit}
    >

      <button type="button" onClick={onBack}>
        Back to options
      </button>

      <strong>Teach Deven a useful tip</strong>

      <small>
        Only share verified, non-confidential guidance.
        Your administrator will review it before it
        becomes shared knowledge.
      </small>

      <input
        required
        maxLength={108}
        placeholder="Tip title"
        value={title}
        onChange={e=>setTitle(e.target.value)}
      />

      <textarea
        required
        maxLength={2000}
        rows={5}
        placeholder="General workplace guidance"
        value={body}
        onChange={e=>setBody(e.target.value)}
      />

      <button
        disabled={busy||!title.trim()||!body.trim()}
        type="submit"
      >
        {busy?"Submitting…":"Submit for approval"}
      </button>

      {status&&<p role="status">{status}</p>}

    </form>
  );
}
