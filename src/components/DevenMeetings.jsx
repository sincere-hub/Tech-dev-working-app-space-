import {useEffect,useState} from "react";
import {
  CalendarPlus,Download,Square,LoaderCircle
} from "lucide-react";
import {supabase} from "../lib/supabase.js";
import "./DevenMeetings.css";

const terminal=["ready","failed","cancelled"];

const fields=[
  "id","owner_id","record_id","thread_id",
  "title","state","detail","minutes","pdf_path",
  "join_at","created_at","ready_at",
  "partial","share_attendees"
].join(",");

const labels={
  submitting:"Sending invitation",
  uncertain:"Needs verification",
  scheduled:"Scheduled",
  joining:"Joining meeting",
  waiting:"Waiting for host admission",
  recording:"Taking minutes",
  processing:"Preparing minutes",
  stopping:"Leaving meeting",
  ready:"Minutes ready",
  failed:"Unable to complete",
  cancelled:"Cancelled"
};

async function invoke(action,data={}){

  const r=await supabase.functions.invoke(
    "deven-meetings",
    {body:{action,...data}}
  );

  if(r.error){

    let body;

    try{
      body=await r.error.context?.json();
    }catch{}

    throw Error(body?.error||r.error.message);
  }

  return r.data;
}

function supported(link){

  try{

    const u=new URL(link);
    const h=u.hostname;

    return u.protocol==="https:"&&(

      (
        [
          "teams.microsoft.com",
          "teams.live.com",
          "teams.cloud.microsoft"
        ].includes(h)&&
        /^\/(l\/meetup-join|meet)\//i.test(u.pathname)
      )||

      (
        h==="meet.google.com"&&
        /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/i.test(u.pathname)
      )||

      (
        (h==="zoom.us"||h.endsWith(".zoom.us"))&&
        /^\/(j|my|wc\/join)\//i.test(u.pathname)
      )

    );

  }catch{return false}
}

function consent(when){

  return window.confirm(
    "Invite Deven "+when+"?\n\n"+
    "Confirm that the organizer authorizes transcription "+
    "and all participants have been informed and consented. "+
    "Deven joins visibly and processes meeting speech through "+
    "external transcription and AI services. "+
    "Remove Deven if someone objects. Provider and AI charges may apply."
  );
}

export async function devenMeetingIntent({
  content,threadId,requestId
}){

  const link=(
    content.match(/https:\/\/[^\s<>"']+/gi)||[]
  ).map(s=>
    s.replace(/[),.;]+$/,"")
  ).find(supported);

  if(!link)return null;

  if(!consent("now")){
    return {
      content:"No meeting invitation was sent."
    };
  }

  try{

    const r=await invoke("invite",{
      id:requestId,
      url:link,
      threadId,
      consent:true,voice:meetingVoiceConsent()
    });

    return {

      content:
        "I've requested to join your meeting. "+
        "The host may need to admit me and enable transcription. "+
        "I'll post the minutes and PDF here after the meeting ends.\n\n"+
        "Status: "+(labels[r.state]||r.state)+"."

    };

  }catch(e){

    return {
      content:"I couldn't confirm the invitation. "+e.message
    };

  }
}

export function DevenMeetingInvite({record}){

  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [share,setShare]=useState(false);

  if(!supported(record.metadata?.resource_url))return null;

  const start=Date.parse(
    record.metadata?.meeting?.starts_at
  );

  const scheduled=start>=Date.now()+11*60000;

  async function submit(){

    if(!consent(
      scheduled
        ?"at "+new Date(start).toLocaleString(
          "en-ZA",{
            timeZone:"Africa/Johannesburg"
          }
        )+" SAST"
        :"now"
    ))return;

    setBusy(true);
    setError("");

    try{

      await invoke("invite",{
        id:crypto.randomUUID(),
        recordId:record.id,
        schedule:scheduled,
        shareAttendees:share,
        consent:true,voice:meetingVoiceConsent()
      });

      setError(
        "Invitation requested. See Deven meeting minutes."
      );

      window.dispatchEvent(
        new Event("td-deven-meetings-change")
      );

    }catch(e){

      setError(e.message);

    }finally{

      setBusy(false);

    }
  }

  return <div className="dm-invite">

    <label>

      <input
        type="checkbox"
        checked={share}
        onChange={e=>setShare(e.target.checked)}
      />

      Share finished minutes with listed attendees

    </label>

    <button
      type="button"
      disabled={busy}
      onClick={submit}
    >

      {busy
        ?<LoaderCircle className="dm-spin" size={17}/>
        :<CalendarPlus size={17}/>
      }

      {scheduled?"Schedule Deven":"Invite Deven now"}

    </button>

    {error&&<p role="status">{error}</p>}

  </div>;
}

export function DevenMeetingResults({
  userId,threadId,inChat=false
}){

  const [rows,setRows]=useState([]);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState("");

  useEffect(()=>{

    setRows([]);
    setError("");

    if(!userId||(inChat&&!threadId))return;

    let live=true;
    let loading=false;

    async function load(){

      if(loading)return;

      loading=true;

      try{

        let q=supabase.from("td_deven_meetings")
          .select(fields)
          .order("created_at",{ascending:false})
          .limit(30);

        if(inChat){
          q=q.eq("owner_id",userId)
            .eq("thread_id",threadId);
        }

        const r=await q;

        if(r.error)throw r.error;

        if(live)setRows(r.data||[]);

      }catch{

        if(live){
          setError("Unable to load Deven meeting minutes.");
        }

      }finally{

        loading=false;

      }
    }

    void load();

    const timer=setInterval(load,15000);

    window.addEventListener("focus",load);

    window.addEventListener(
      "td-deven-meetings-change",load
    );

    return ()=>{

      live=false;

      clearInterval(timer);

      window.removeEventListener("focus",load);

      window.removeEventListener(
        "td-deven-meetings-change",load
      );

    };

  },[userId,threadId,inChat]);

  async function action(r,kind){

    if(
      kind==="stop"&&
      !window.confirm(
        "Ask Deven to leave or cancel this meeting?"
      )
    )return;

    setBusy(r.id);
    setError("");

    try{

      const data=await invoke(kind,{id:r.id});

      if(kind==="download"){

        const a=document.createElement("a");

        a.href=data.signedUrl;
        a.download="TechDev-Meeting-Minutes.pdf";

        document.body.appendChild(a);

        a.click();
        a.remove();

      }else{

        setError(
          "Stop requested. Deven checks this in the next worker cycle."
        );

        window.dispatchEvent(
          new Event("td-deven-meetings-change")
        );

      }

    }catch(e){

      setError(e.message);

    }finally{

      setBusy("");

    }
  }

  if(!rows.length&&!error)return null;

  return <section
    className={"dm-results "+(inChat?"dm-chat":"")}
    aria-label="Deven meeting minutes"
  >

    {!inChat&&<h2>Deven meeting minutes</h2>}

    {error&&<p role="status">{error}</p>}

    {(inChat?[...rows].reverse():rows).map(r=>

      <article
        key={r.id}
        className={
          inChat
            ?"td-mochi-bubble assistant dm-card"
            :"dm-card"
        }
      >

        <div className="dm-head">

          <strong>{r.title}</strong>

          <span>{labels[r.state]||r.state}</span>

        </div>

        <small>

          {new Date(r.join_at).toLocaleString("en-ZA",{
            timeZone:"Africa/Johannesburg",
            dateStyle:"medium",
            timeStyle:"short"
          })} SAST

        </small>

        <p>{r.detail}</p>

        {r.state==="ready"&&<>

          <details>

            <summary>View meeting minutes</summary>

            <p className="dm-minutes">{r.minutes}</p>

          </details>

          {r.partial&&<small>
            Partial transcript — review accuracy.
          </small>}

          <button
            type="button"
            disabled={busy===r.id}
            onClick={()=>action(r,"download")}
          >

            <Download size={16}/>

            Download PDF

          </button>

        </>}

        {r.owner_id===userId&&
          !terminal.includes(r.state)&&
          ![
            "submitting","uncertain",
            "processing","stopping"
          ].includes(r.state)&&

          <button
            type="button"
            disabled={busy===r.id}
            onClick={()=>action(r,"stop")}
          >

            <Square size={15}/>

            Stop Deven

          </button>

        }

      </article>

    )}

  </section>;
}


/* TD_DEVEN_MEETING_VOICE_OPTION_V1 */

function meetingVoiceConsent(){

  return window.confirm(
    "Enable interactive AI voice replies?\n\n"+
    "Deven will answer when addressed by name and use "+
    "recent meeting discussion as context. "+
    "Confirm that participants agree to this processing. "+
    "Additional AI charges may apply.\n\n"+
    "OK = Spoken replies and meeting minutes.\n"+
    "Cancel = Meeting minutes only."
  );

}
