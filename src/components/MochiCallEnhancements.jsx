import {recordDevenPosition} from "../lib/devenTimeline.js";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase.js";
import "./mochi-call-enhancements.css";

const EVENT="td-mochi-call-summary-v2";
const CAP=60000;

function emit(accountId,state,message,retry){
  window.dispatchEvent(new CustomEvent(EVENT,{
    detail:{accountId,state,message,retry}
  }));
}

// Reuse the already-loaded Internal Chat wallpaper.
export function MochiAppearance(){
  const anchor=useRef(null);

  useEffect(()=>{
    const panel=anchor.current?.closest("dialog,.td-mochi-dialog");
    if(!panel)return;

    const wallpaper=
      document.querySelector(".td-chat[data-wallpaper-period]")||
      document.querySelector(".td-chat");

    const copy=()=>{
      const image=wallpaper?.style.getPropertyValue(
        "--td-chat-wallpaper"
      );

      if(image){
        panel.style.setProperty("--td-mochi-wallpaper",image);
        panel.dataset.tdMochiWallpaper="true";
      }else{
        panel.style.removeProperty("--td-mochi-wallpaper");
        delete panel.dataset.tdMochiWallpaper;
      }
    };

    // Detect fullscreen options even when opened inside a dropdown.
    const mark=()=>{
      for(const button of panel.querySelectorAll(
        "button,[role=menuitem]"
      )){
        const text=[
          button.getAttribute("aria-label"),
          button.getAttribute("title"),
          button.textContent,
          button.className,
          ...Array.from(button.querySelectorAll("svg"))
            .map(svg=>svg.getAttribute("class"))
        ].join(" ");

        if(
          /full[\s-]*screen|lucide-(?:maximize|minimize|expand|shrink)|td-mochi-full/i
            .test(text)
        ){
          button.dataset.tdMochiDesktopOnly="";
        }
      }
    };

    copy();
    mark();

    const imageObserver=new MutationObserver(copy);

    if(wallpaper)
      imageObserver.observe(wallpaper,{
        attributes:true,
        attributeFilter:["style","data-wallpaper-period"]
      });

    const controlsObserver=new MutationObserver(mark);

    controlsObserver.observe(panel,{
      subtree:true,
      childList:true,
      attributes:true,
      attributeFilter:["title","aria-label","class"]
    });

    return ()=>{
      imageObserver.disconnect();
      controlsObserver.disconnect();
      panel.style.removeProperty("--td-mochi-wallpaper");
      delete panel.dataset.tdMochiWallpaper;
    };
  },[]);

  return <span ref={anchor} hidden aria-hidden="true"/>;
}

// Prepare a call transcript and local audio meter.
export function initMochiCall(session,accountId){
  session.callSummary={
    accountId,
    id:crypto.randomUUID(),
    mode:session.kind,
    fragments:[],
    ids:new Set(),
    size:0,
    truncated:false,
    started:0,
    finalized:false
  };

  if(session.kind!=="video")return;

  try{
    const AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtx)return;

    const context=new AudioCtx();
    session.speechMeter={context};

    context.resume().catch(()=>{});
  }catch{}
}

export function connectMochiMeter(session,stream){
  const meter=session?.speechMeter;
  if(!meter)return;

  try{
    meter.source?.disconnect();
    meter.analyser?.disconnect();
    meter.gain?.disconnect();

    meter.source=meter.context.createMediaStreamSource(stream);
    meter.analyser=meter.context.createAnalyser();
    meter.analyser.fftSize=256;

    meter.gain=meter.context.createGain();

    // The analyser must not duplicate the call's audio playback.
    meter.gain.gain.value=0;

    meter.source.connect(meter.analyser);
    meter.analyser.connect(meter.gain);
    meter.gain.connect(meter.context.destination);

    meter.context.resume().catch(()=>{});
  }catch{}
}

export function resumeMochiMeter(session){
  session?.speechMeter?.context?.resume().catch(()=>{});
}

export function closeMochiMeter(session){
  const meter=session?.speechMeter;
  if(!meter)return;

  try{
    meter.source?.disconnect();
    meter.analyser?.disconnect();
    meter.gain?.disconnect();
  }catch{}

  meter.context?.close().catch(()=>{});
  session.speechMeter=null;
}

// Collect actual GPT-Live transcript fragments.
export function collectMochiTranscript(session,event){
  const c=session?.callSummary;
  if(!c)return;

  if(event.type==="session.started"){
    c.started=Date.now();
    return;
  }

  if(event.type==="session.closed"){
    c.finalized=true;
    return;
  }

  if(![
    "session.input_transcript.delta",
    "session.output_transcript.delta"
  ].includes(event.type))return;

  if(typeof event.delta!=="string"||!event.delta)return;

  if(event.event_id&&c.ids.has(event.event_id))return;

  const speaker=event.type==="session.input_transcript.delta"
    ?"Employee":"Deven";

  const room=CAP-c.size;

  if(room<=0||c.fragments.length>=16000){
    c.truncated=true;
    return;
  }

  const text=event.delta.slice(0,room);

  if(text.length<event.delta.length)c.truncated=true;

  c.size+=text.length;

  if(event.event_id)c.ids.add(event.event_id);

  const start=Number.isFinite(event.start_ms)
    ?event.start_ms:c.fragments.length;

  const end=Number.isFinite(event.end_ms)
    ?event.end_ms:start;

  c.fragments.push({speaker,text,start,end});
}

export function submitMochiSummary(session){
  const c=session?.callSummary;

  if(!c||!c.started||!c.accountId||c.submitted)
    return null;

  if(!c.fragments.length){
    emit(
      c.accountId,
      "empty",
      "No speech transcript was received for this call."
    );
    return null;
  }

  c.submitted=true;

  const groups=[];

  for(const fragment of [...c.fragments].sort(
    (a,b)=>a.start-b.start||a.end-b.end
  )){
    const last=groups.at(-1);

    if(
      last&&
      last.speaker===fragment.speaker&&
      fragment.start-last.end<2500
    ){
      last.text+=fragment.text;
      last.end=fragment.end;
    }else{
      groups.push({...fragment});
    }
  }

  const full=groups.map(
    g=>g.speaker+": "+g.text
  ).join("\n");

  const body={
    accountId:c.accountId,
    id:c.id,
    mode:c.mode,
    duration:Math.min(
      86400,
      Math.max(0,Math.round((Date.now()-c.started)/1000))
    ),
    partial:!c.finalized||c.truncated||full.length>CAP,
    transcript:full.slice(0,CAP)
  };

  emit(
    c.accountId,
    "working",
    "Deven is preparing your call summary…"
  );

  return (async()=>{
    try{
      const {data,error}=await supabase.functions.invoke(
        "mochi-call-summary",{body}
      );

      if(error||!data?.summary){
        let detail;

        try{detail=await error?.context?.json();}catch{}

        throw Error(
          detail?.error||"Could not create the call summary."
        );
      }

      c.fragments=[];
      c.ids.clear();

      // TD_DEVEN_SAVE_SUMMARY_POSITION_V1
      await recordDevenPosition({
        accountId:c.accountId,
        kind:"call",
        ref:c.id,
        threadId:c.threadId
      });

      const savedId=data.summary?.id||data.id;

      if(savedId&&savedId!==c.id){

        await recordDevenPosition({
          accountId:c.accountId,
          kind:"call",
          ref:savedId,
          threadId:c.threadId
        });
      }

      emit(c.accountId,"saved","Call summary saved.");

    }catch(error){
      c.submitted=false;

      emit(
        c.accountId,
        "error",
        error.message||"Summary unavailable.",
        ()=>submitMochiSummary(session)?.catch(()=>{})
      );

      throw error;
    }
  })();
}

// Private account-synchronized call summary history.
export function MochiCallHistory({userId}){
  const [rows,setRows]=useState([]);
  const [status,setStatus]=useState(null);

  const root=useRef(null);
  const fresh=useRef(false);

  useEffect(()=>{
    setRows([]);
    setStatus(null);

    if(!userId)return;

    let stopped=false;
    let controller;

    async function load(){
      controller?.abort();
      controller=new AbortController();

      const signal=controller.signal;

      const {data,error}=await supabase
        .from("td_mochi_call_summaries")
        .select("id,summary,mode,created_at,duration_seconds,partial")
        .eq("account_id",userId)
        .order("created_at",{ascending:false})
        .limit(12)
        .abortSignal(signal);

      if(!stopped&&!signal.aborted&&!error)
        setRows(data||[]);
    }

    const changed=e=>{
      if(e.detail?.accountId!==userId)return;

      setStatus(e.detail);

      if(e.detail.state==="saved"){
        fresh.current=true;
        void load();
      }
    };

    const refresh=()=>void load();

    window.addEventListener(EVENT,changed);
    window.addEventListener("focus",refresh);

    void load();

    return ()=>{
      stopped=true;
      controller?.abort();

      window.removeEventListener(EVENT,changed);
      window.removeEventListener("focus",refresh);
    };
  },[userId]);

  useEffect(()=>{
    if(fresh.current&&rows.length){
      fresh.current=false;

      root.current?.scrollIntoView({
        block:"end",
        behavior:"auto"
      });
    }
  },[rows]);

  async function remove(id){
    if(!window.confirm("Delete this private call summary?"))
      return;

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
  }

  if(!rows.length&&!status)return null;

  const renderRow=(r,opened)=>
    <details key={r.id} open={opened} className="td-mo-summary-card">

      <summary>
        <strong>{r.mode==="video"?"Video":"Voice"} call summary</strong>

        <small>
          {new Date(r.created_at).toLocaleString("en-ZA",{
            dateStyle:"medium",
            timeStyle:"short",
            timeZone:"Africa/Johannesburg"
          })}
          {" · "}
          {Math.floor(r.duration_seconds/60)}m
          {" "}{r.duration_seconds%60}s
        </small>
      </summary>

      {r.partial&&
        <small>Partial transcript — some details may be missing.</small>
      }

      <p>{r.summary}</p>

      <button
        type="button"
        className="td-mo-summary-delete"
        onClick={()=>remove(r.id)}
      >
        Delete summary
      </button>

    </details>;

  return <section
    className="td-mo-summary-list"
    ref={root}
    aria-label="Private call summaries"
  >
    {status&&status.state!=="saved"&&
      <div className="td-mo-summary-status" role="status">
        {status.message}

        {status.retry&&
          <button type="button" onClick={status.retry}>
            Retry summary
          </button>
        }
      </div>
    }

    {rows[0]&&renderRow(rows[0],true)}

    {rows.length>1&&
      <details className="td-mo-summary-older">
        <summary>Earlier call summaries ({rows.length-1})</summary>
        {rows.slice(1).map(r=>renderRow(r,false))}
      </details>
    }
  </section>;
}

// Lightweight, original pixel-art Mochi.
// The mouth reacts to the assistant's actual audio amplitude.
export function MochiPixelFace({sessionRef}){
  const canvas=useRef(null);

  useEffect(()=>{
    const el=canvas.current;
    const ctx=el?.getContext("2d");
    if(!ctx)return;

    const body=document.createElement("canvas");
    body.width=64;
    body.height=64;

    const paint=body.getContext("2d");

    const ellipse=(x,y,cx,cy,rx,ry)=>
      ((x-cx)/rx)**2+((y-cy)/ry)**2<=1;

    const inside=(x,y)=>
      ellipse(x,y,32,37,22,15)||
      ellipse(x,y,20,33,11,12)||
      ellipse(x,y,31,27,13,13)||
      ellipse(x,y,43,33,12,12);

    // Pre-render the shaded cloud body once.
    for(let y=0;y<64;y++){
      for(let x=0;x<64;x++){
        if(!inside(x,y))continue;

        const edge=
          !inside(x+1,y)||!inside(x-1,y)||
          !inside(x,y+1)||!inside(x,y-1);

        paint.fillStyle=edge?"#8ebbd9":
          y<25?"#ffffff":
          y<34?"#f2f9ff":
          y<43?"#e0effb":
          "#bbd8ee";

        paint.fillRect(x,y,1,1);
      }
    }

    const samples=new Float32Array(256);

    const reduced=window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let frame=0;
    let last=0;
    let level=0;

    function draw(t){
      frame=requestAnimationFrame(draw);

      // Approximately 25 frames per second to reduce phone lag.
      if(document.hidden||t-last<40)return;

      last=t;

      const meter=sessionRef.current?.speechMeter;

      let rms=0;

      if(meter?.analyser&&meter.context.state==="running"){
        meter.analyser.getFloatTimeDomainData(samples);

        rms=Math.sqrt(
          samples.reduce((sum,v)=>sum+v*v,0)/samples.length
        );
      }

      level=level*.6+Math.min(1,rms*9)*.4;

      ctx.clearRect(0,0,64,64);

      const px=(x,y,w,h,color)=>{
        ctx.fillStyle=color;
        ctx.fillRect(Math.round(x),Math.round(y),w,h);
      };

      // Orbiting pixels.
      if(!reduced){
        for(let i=0;i<13;i++){
          const a=i*2.399+t/1800;
          const radius=25+3*Math.sin(t/550+i);
          const size=i%3===0?2:1;

          px(
            32+Math.cos(a)*radius,
            32+Math.sin(a)*radius,
            size,size,
            i%2?"#83d7f3":"#d4f2ff"
          );
        }
      }

      const bob=reduced?0:Math.round(Math.sin(t/700));

      ctx.drawImage(body,0,bob);

      const blink=t%4900>4700;
      const eyeY=33+bob;

      // Eyes.
      px(22,eyeY,5,blink?1:6,"#263c56");
      px(37,eyeY,5,blink?1:6,"#263c56");

      if(!blink){
        px(23,eyeY+1,1,2,"#fff");
        px(38,eyeY+1,1,2,"#fff");
      }

      // Blushing cheeks.
      px(18,41+bob,6,3,"#f4b5c9");
      px(40,41+bob,6,3,"#f4b5c9");

      // Audio-reactive mouth.
      const mouth=Math.round(level*8);

      if(mouth>=2){
        const w=6+(mouth%3);

        px(32-w/2,42+bob,w,mouth,"#263c56");
        px(30,42+bob+mouth-1,4,1,"#ef94b0");
      }else{
        px(28,41+bob,1,2,"#263c56");
        px(35,41+bob,1,2,"#263c56");
        px(29,43+bob,6,1,"#263c56");
      }
    }

    frame=requestAnimationFrame(draw);

    return ()=>cancelAnimationFrame(frame);

  },[sessionRef]);

  return <canvas
    className="td-mo-pixel-art"
    ref={canvas}
    width={64}
    height={64}
    aria-label="Animated pixel Deven"
    role="img"
  />;
}
