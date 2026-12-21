import {ChevronDown as DevenSummaryChevron} from "lucide-react";
import {useEffect,useMemo,useState,useRef} from "react";
import {
  Phone,Video,FileText,Clock3,Trash2
} from "lucide-react";

import {supabase} from "../lib/supabase.js";
import "./DevenTimeline.css";

const EVENT="td-mochi-call-summary-v2";

function time(value){

  if(!value)return 0;

  const result=typeof value==="number"
    ?value
    :Date.parse(value);

  if(!Number.isFinite(result))return 0;

  return result<100000000000
    ?result*1000
    :result;
}

function messageTime(message,position){

  return time(
    position?.created_at ||
    message.created_at ||
    message.createdAt ||
    message.timestamp ||
    message.sentAt ||
    message.at
  );
}

export function useDevenTimeline(
  userId,
  open,
  active,
  threads,
  messages
){

  const [rows,setRows]=useState([]);
  const [positions,setPositions]=useState([]);
  const [status,setStatus]=useState(null);
  const refreshRef=useRef(null);

  useEffect(()=>{

    if(!open||!userId)return;

    let stopped=false;
    let loading=false;
    let queued=false;

    async function refresh(){

      if(stopped)return;

      if(loading){
        queued=true;
        return;
      }

      loading=true;

      try{

        const [summaries,timeline]=await Promise.all([

          supabase
            .rpc("td_deven_summary_feed_v1")
            .range(0,499),

          supabase
            .from("td_deven_timeline_positions")
            .select("kind,ref,thread_id,created_at")
            .eq("account_id",userId)
            .order("created_at",{ascending:false})
            .range(0,999)

        ]);

        if(stopped)return;

        if(!summaries.error){
          setRows(summaries.data||[]);
        }

        if(!timeline.error){
          setPositions(timeline.data||[]);
        }

      }finally{

        loading=false;

        if(queued&&!stopped){
          queued=false;
          void refresh();
        }
      }
    }

    function changed(event){

      if(event.detail?.accountId!==userId)return;

      if(event.detail.state==="saved"){
        setStatus(null);
        void refresh();
      }else{
        setStatus(event.detail);
      }
    }

    refreshRef.current=refresh;

    window.addEventListener(EVENT,changed);
    window.addEventListener("focus",refresh);

    void refresh();

    const timer=setInterval(()=>{
      if(!document.hidden)void refresh();
    },5000);

    return()=>{

      stopped=true;
      refreshRef.current=null;

      clearInterval(timer);

      window.removeEventListener(EVENT,changed);
      window.removeEventListener("focus",refresh);
    };

  },[userId,open]);

  const timeline=useMemo(()=>{

    const positionMap=new Map(
      positions.map(p=>[
        p.kind+":"+p.ref,p
      ])
    );

    const threadIds=new Set(
      threads.map(t=>t.id)
    );

    const latestId=threads[0]?.id||null;

    const summaries=rows.filter(row=>{

      const position=
        positionMap.get("call:"+row.call_ref) ||
        positionMap.get("call:"+row.id);

      if(
        position?.thread_id &&
        threadIds.has(position.thread_id)
      ){
        return active===position.thread_id;
      }

      // Older calls did not record a conversation ID.
      return active===latestId || active===null;

    });

    const calls=summaries.map(row=>({
      summary:row,
      timestamp:time(row.created_at)
    })).sort((a,b)=>a.timestamp-b.timestamp);

    const output=[];

    let callIndex=0;
    let previousTime=0;

    messages.forEach((m,i)=>{

      const position=positionMap.get(
        "message:"+m.turnId
      );

      const timestamp=Math.max(
        previousTime,
        messageTime(m,position)
      );

      previousTime=timestamp;

      while(
        callIndex<calls.length &&
        calls[callIndex].timestamp<timestamp
      ){
        output.push(calls[callIndex++]);
      }

      output.push({
        m,
        i,
        timestamp
      });

    });

    while(callIndex<calls.length){
      output.push(calls[callIndex++]);
    }

    return output;

  },[rows,positions,threads,messages,active]);

  async function remove(id){

    if(!window.confirm(
      "Delete this private call summary?"
    ))return;

    const {error}=await supabase
      .from("td_mochi_call_summaries")
      .delete()
      .eq("account_id",userId)
      .eq("id",id);

    if(error){
      setStatus({
        state:"error",
        message:"Could not delete the summary."
      });
      return;
    }

    setRows(old=>old.filter(r=>r.id!==id));

    void refreshRef.current?.();
  }

  const lastSummaryId=timeline
    .filter(item=>item.summary)
    .at(-1)?.summary?.id||null;

  return {
    timeline,
    status,
    remove,
    lastSummaryId
  };
}

export function DevenSummaryMessage({
  row,
  onRemove
}){

  const video=row.mode==="video";
   const [expanded,setExpanded]=useState(true);

  const duration=Math.max(
    0,
    Number(row.duration_seconds)||0
  );

  const minutes=Math.floor(duration/60);
  const seconds=duration%60;

  const date=new Date(row.created_at)
    .toLocaleString("en-ZA",{
      dateStyle:"medium",
      timeStyle:"short",
      timeZone:"Africa/Johannesburg"
    });

  return (

    <article
      className="td-mochi-bubble assistant td-deven-summary-message"
      aria-label="Call summary"
    >

      <div className="td-deven-summary-header">

        <span className="td-deven-summary-icon">
          {video?<Video size={18}/>:<Phone size={18}/>}
        </span>

        <div>
          <strong>{video?"Video":"Voice"} call ended</strong>

          <small>
            <Clock3 size={12}/>
            {minutes}m {seconds}s
          </small>
        </div>

      </div>

      <div className="td-deven-summary-divider"/>

      {/* TD_COLLAPSIBLE_DEVEN_SUMMARY */}
      <button
        type="button"
        className="td-deven-summary-toggle"
        aria-expanded={expanded}
        onClick={()=>setExpanded(value=>!value)}
      >
        <FileText size={16}/>
        <span>Call summary</span>
        <DevenSummaryChevron
          size={16}
          className={expanded?"is-expanded":""}
        />
      </button>

      {expanded&&(
        <div className="td-deven-summary-expanded">
          

      <div className="td-deven-summary-text">
        {row.summary}
      </div>

      {row.partial&&(
        <small className="td-deven-summary-partial">
          Partial transcript — some details may be missing.
        </small>
      )}

      
        </div>
      )}
      <div className="td-deven-summary-footer">

        <time dateTime={row.created_at}>
          {date}
        </time>

        <button
          type="button"
          aria-label="Delete call summary"
          title="Delete call summary"
          onClick={()=>onRemove(row.id)}
        >
          <Trash2 size={14}/>
        </button>

      </div>

    </article>
  );
}
