import {useEffect,useState,useRef} from "react";
import {Mic,CheckCheck,Clock3} from "lucide-react";
import {supabase} from "../lib/supabase.js";
import "./DevenVoiceNotes.css";

const BUCKET="td-deven-voice-notes";
const EVENT="td-deven-voice-changed";

export async function saveDevenVoice({
  userId,threadId,turnId,role,blob
}){

  if(!blob?.size||blob.size>8388608){
    throw Error("Invalid or oversized voice note.");
  }

  const mime=blob.type.split(";")[0];

  const extensions={
    "audio/webm":"webm",
    "audio/mp4":"mp4",
    "audio/ogg":"ogg",
    "audio/wav":"wav",
    "audio/x-wav":"wav",
    "audio/mpeg":"mp3"
  };

  const extension=extensions[mime];

  if(!extension){
    throw Error("Unsupported audio format.");
  }

  const path=
    `${userId}/${turnId}/${role}.${extension}`;

  const {error:uploadError}=await supabase.storage
    .from(BUCKET)
    .upload(path,blob,{
      contentType:mime,
      upsert:false
    });

  if(uploadError)throw uploadError;

  const row={
    account_id:userId,
    thread_id:threadId,
    turn_id:turnId,
    role,
    path
  };

  const {data,error}=await supabase
    .from("td_deven_voice_notes")
    .insert(row)
    .select()
    .single();

  if(error){

    await supabase.storage
      .from(BUCKET)
      .remove([path]);

    throw error;
  }

  window.dispatchEvent(
    new CustomEvent(EVENT,{
      detail:data
    })
  );

  return data;
}


export async function understandDevenVoice(blob){

  const form=new FormData();

  const type=blob.type.split(";")[0];

  const extension=
    type.includes("mp4")?"mp4":
    type.includes("ogg")?"ogg":
    type.includes("wav")?"wav":"webm";

  form.append("consent","yes");
  form.append("file",blob,"deven-note."+extension);

  const {data,error}=await supabase.functions.invoke(
    "mochi-media",{body:form}
  );

  if(error)throw error;

  const text=String(data?.text||"").trim();

  if(!text){
    throw Error("Deven could not understand the voice note.");
  }

  return text.slice(0,1800);
}


export function shouldDevenSpeak(
  question,answer,voiceInput
){

  if(
    !answer||
    answer.length>1000||
    /```|https?:\/\/|\|.+\|/.test(answer)
  )return false;

  if(
    /\b(reply|answer|respond)\s+(in|with)\s+text\b/i
      .test(question)
  )return false;

  if(
    /\b(voice note|read aloud|speak aloud|say it aloud)\b/i
      .test(question)
  )return true;

  return Boolean(voiceInput);
}


export async function createDevenVoiceReply(text){

  const {data,error}=await supabase.functions.invoke(
    "deven-voice-reply",{
      body:{
        text,
        consent:true
      }
    }
  );

  if(error || !data?.audio){
    let detail;

    try {
      detail = await error?.context?.json();
    } catch {}

    throw Error(
      detail?.error ||
      error?.message ||
      data?.error ||
      "No audio returned by voice service."
    );
  }

  const normalize=value=>String(value||"")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu," ")
    .trim();

  // Preserve the original answer if the generated
  // audio does not faithfully repeat the text.

  if(normalize(data.transcript)!==normalize(text)){
    throw Error("Voice transcript differs from text.");
  }

  const bytes=Uint8Array.from(
    atob(data.audio),
    character=>character.charCodeAt(0)
  );

  return new Blob([bytes],{
    type:"audio/wav"
  });
}


export function useDevenVoiceNotes(userId,open){

  const [rows,setRows]=useState([]);

  useEffect(()=>{

    if(!userId||!open)return;

    let alive=true;
    let busy=false;

    async function refresh(){

      if(busy)return;

      busy=true;

      try{

        const {data,error}=await supabase
          .from("td_deven_voice_notes")
          .select("account_id,thread_id,turn_id,role,path,created_at")
          .eq("account_id",userId)
          .order("created_at",{ascending:false})
          .limit(500);

        if(alive&&!error){
          setRows(data||[]);
        }

      }finally{
        busy=false;
      }
    }

    function changed(event){

      const row=event.detail;

      if(row?.account_id!==userId)return;

      setRows(old=>[
        row,
        ...old.filter(item=>
          item.turn_id!==row.turn_id||
          item.role!==row.role
        )
      ]);

      void refresh();
    }

    void refresh();

    const timer=setInterval(()=>{
      if(!document.hidden)void refresh();
    },5000);

    window.addEventListener(EVENT,changed);
    window.addEventListener("focus",refresh);

    return()=>{

      alive=false;
      clearInterval(timer);

      window.removeEventListener(EVENT,changed);
      window.removeEventListener("focus",refresh);
    };

  },[userId,open]);

  return rows;
}


export function mergeDevenVoiceTimeline(
  timeline,notes,active,threads
){

  const entries=timeline.map(entry=>({

    ...entry,

    voice:entry.m
      ?notes.find(note=>
        note.turn_id===entry.m.turnId&&
        note.role===entry.m.role
      )
      :null
  }));

  const ids=new Set(
    threads.map(thread=>thread.id)
  );

  const latest=threads[0]?.id||null;

  for(const note of notes){

    const belongs=note.thread_id===active||
      (
        !ids.has(note.thread_id)&&
        (active===null||active===latest)
      );

    if(!belongs)continue;

    if(entries.some(entry=>
      entry.voice?.turn_id===note.turn_id&&
      entry.voice?.role===note.role
    ))continue;

    const timestamp=Date.parse(note.created_at)||0;

    const entry={

      m:{
        role:note.role,
        turnId:note.turn_id,
        content:"Voice note"
      },

      i:"voice-"+note.turn_id+"-"+note.role,

      voice:note,
      timestamp
    };

    const index=entries.findIndex(
      item=>item.timestamp>timestamp
    );

    if(index===-1)entries.push(entry);
    else entries.splice(index,0,entry);
  }

  return entries;
}


export function DevenVoiceMessage({note}){

  const [url,setUrl]=useState("");
  const [failed,setFailed]=useState(false);
  const [revision,setRevision]=useState(0);

  const audio=useRef(null);

  useEffect(()=>{

    let alive=true;

    setFailed(false);

    supabase.storage
      .from(BUCKET)
      .createSignedUrl(note.path,3600)
      .then(({data,error})=>{

        if(!alive)return;

        if(error)setFailed(true);
        else setUrl(data.signedUrl);
      });

    return()=>{

      alive=false;
      audio.current?.pause();
    };

  },[note.path,revision]);

  return (

    <div className="td-deven-voice-message">

      <div className="td-deven-voice-label">

        <Mic size={14}/>

        <span>
          {note.role==="assistant"
            ?"Deven · AI-generated voice"
            :"Voice note"}
        </span>

      </div>

      {url&&!failed&&(

        <audio
          ref={audio}
          controls
          preload="metadata"
          src={url}
          onError={()=>setFailed(true)}
        />
      )}

      {!url&&!failed&&(
        <small>Loading audio…</small>
      )}

      {failed&&(
        <button
          type="button"
          onClick={()=>setRevision(value=>value+1)}
        >
          Retry audio
        </button>
      )}

    </div>
  );
}


export function DevenMessageReceipt({seen}){

  return (

    <span
      className={
        "td-deven-message-receipt"+
        (seen?" is-seen":"")
      }
      title={seen?"Processed by Deven":"Awaiting Deven"}
      aria-label={seen?"Processed by Deven":"Awaiting Deven"}
    >

      {seen
        ?<CheckCheck size={15}/>
        :<Clock3 size={12}/>}

    </span>
  );
}


export async function clearDevenVoiceNotes(userId){

  const {data,error}=await supabase
    .from("td_deven_voice_notes")
    .select("path")
    .eq("account_id",userId);

  if(error)throw error;

  const paths=(data||[]).map(row=>row.path);

  for(let i=0;i<paths.length;i+=50){

    const batch=paths.slice(i,i+50);

    const result=await supabase.storage
      .from(BUCKET)
      .remove(batch);

    if(result.error)throw result.error;

    const deleted=await supabase
      .from("td_deven_voice_notes")
      .delete()
      .eq("account_id",userId)
      .in("path",batch);

    if(deleted.error)throw deleted.error;
  }

  window.dispatchEvent(new Event("focus"));
}
