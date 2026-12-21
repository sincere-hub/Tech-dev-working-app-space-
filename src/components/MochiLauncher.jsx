import {devenMeetingIntent,DevenMeetingResults} from "./DevenMeetings.jsx";
/* TD_DEVEN_VOICE_CHAT_V1 */
import {
  saveDevenVoice,
  understandDevenVoice,
  shouldDevenSpeak,
  createDevenVoiceReply,
  useDevenVoiceNotes,
  mergeDevenVoiceTimeline,
  DevenVoiceMessage,
  DevenMessageReceipt,
  clearDevenVoiceNotes
} from "./DevenVoiceNotes.jsx";

import {
  useDevenTimeline,
  DevenSummaryMessage
} from "./DevenTimeline.jsx";
/* TD_DEVEN_INLINE_SUMMARIES_V1 */
import DevenVisualGuard from "./DevenVisualGuard.jsx";
import {useDevenBriefing,DevenBriefingPanel} from "./DevenBriefing.jsx";
import {DevenProfileButton} from "./DevenIdentity.jsx";
import {DevenGlobe} from "./DevenIdentity.jsx";
/* TD_MOCHI_APPEARANCE_V2 */
import {MochiAppearance} from "./MochiCallEnhancements.jsx";
import MochiMediaTools from "./MochiMediaTools.jsx";
// TD_MOCHI_CLOUD_HISTORY_V1
import {useMochiCloudHistory} from "../lib/mochiCloudHistory.js";
// TD_MOCHI_INTELLIGENCE_V1
import {localAnswer,getPages,mayBePrivate,MochiStarter,MochiTeach} from "./MochiIntelligence.jsx";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from "react";

import {createPortal} from "react-dom";

import {
  ArrowUp,
  X,
  LoaderCircle,
  Maximize2,
  Minimize2,
  MoreVertical,
  History,
  Plus,
  Trash2,
  ChevronLeft
} from "lucide-react";

import {supabase} from "../lib/supabase.js";
import {reportBlueprintError} from "../lib/blueprintTelemetry.js";


export 
function MochiFace(){return <DevenGlobe/>;}


const keyFor=userId=>"td-mochi-history-v2:"+userId;

function load(userId){
  try{
    const data=JSON.parse(
      localStorage.getItem(keyFor(userId))||"[]"
    );

    return Array.isArray(data)
      ?data.filter(t=>
        t &&
        typeof t.id==="string" &&
        Array.isArray(t.messages)
      ).slice(0,20)
      :[];
  }catch{
    return [];
  }
}

function titleOf(t){
  return t.messages.find(m=>m.role==="user")
    ?.content?.slice(0,75)||"New conversation";
}

export default function MochiLauncher({userId,...props}){return userId?<MochiSession key={userId} userId={userId} {...props}/>:null;}

function MochiSession({userId,employees=[],records=[],role="employee",onNavigate}){
const externalAllowed=useRef(false);


  

  const [active,setActive]=useState(null);

  const [open,setOpen]=useState(false);

      const devenBriefing=useDevenBriefing();

      useEffect(()=>{

        if(devenBriefing.openRequested){

          setOpen(true);

          devenBriefing.consumeOpen();
        }

      },[
        devenBriefing.openRequested,
        devenBriefing.consumeOpen
      ]);

    

  const [full,setFull]=useState(
    ()=>window.innerWidth<768
  );

  const [menu,setMenu]=useState("");
  const [draft,setDraft]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  const dialog=useRef(null);
  const feed=useRef(null);
  const lock=useRef(false);
  const alive=useRef(true);

  
      const {
        threads,
        ready,
        syncError,
        generation,
        append,
        clear
      }=useMochiCloudHistory(userId,open);

      const [pending,setPending]=useState(null);

      const [voiceStatus,setVoiceStatus]=useState("");

      const voiceNotes=useDevenVoiceNotes(
        userId,open
      );

      const initialized=useRef(false);

      const stored=
        threads.find(t=>t.id===active)?.messages||[];

      const messages=
        pending?.threadId===active&&
        !stored.some(m=>m.turnId===pending.turnId)
          ?[...stored,...pending.messages]
          :stored;

      const {
        timeline:devenTimeline,
        status:devenSummaryStatus,
        remove:removeDevenSummary,
        lastSummaryId
      }=useDevenTimeline(
        userId,
        open,
        active,
        threads,
        messages
      );

      useEffect(()=>{

        if(!open||!lastSummaryId)return;

        const frame=requestAnimationFrame(()=>{
          if(feed.current){
            feed.current.scrollTop=feed.current.scrollHeight;
          }
        });

        return()=>cancelAnimationFrame(frame);

      },[open,active,lastSummaryId]);

      useEffect(()=>{

        if(!ready)return;

        if(!initialized.current){

          initialized.current=true;

          setActive(threads[0]?.id||null);

        }else if(
          active&&
          !pending&&
          !busy&&
          !threads.some(t=>t.id===active)
        ){

          setActive(null);

        }

        if(
          pending?.complete&&
          threads.some(t=>
            t.id===pending.threadId&&
            t.messages.some(
              m=>m.turnId===pending.turnId
            )
          )
        ){

          setPending(null);
          setError("");

        }

      },[ready,threads,active,pending,busy]);
      

  useEffect(()=>{
    alive.current=true;
    return()=>{alive.current=false;};
  },[]);

  

  useEffect(()=>{

    if(!open||!dialog.current)return;

    const el=dialog.current;

    if(!el.open)el.showModal();

    const vv=window.visualViewport;

    function resize(){
      el.style.setProperty(
        "--td-vh",
        (vv?.height||window.innerHeight)+"px"
      );

      el.style.setProperty(
        "--td-vtop",
        (vv?.offsetTop||0)+"px"
      );
    }

    resize();

    vv?.addEventListener("resize",resize);
    vv?.addEventListener("scroll",resize);
    window.addEventListener("resize",resize);

    return()=>{
      vv?.removeEventListener("resize",resize);
      vv?.removeEventListener("scroll",resize);
      window.removeEventListener("resize",resize);
    };

  },[open]);

  useEffect(()=>{
    if(feed.current){
      feed.current.scrollTop=feed.current.scrollHeight;
    }
  },[active,threads,busy,open]);

  
      function select(id){

        if(lock.current||pending){

          setMenu("");

          setError(
            "Finish saving or dismiss the pending message first."
          );

          return;
        }

        initialized.current=true;

        setActive(id);
        setDraft("");
        setError("");
        setMenu("");
      }
      

  
      async function clearAll(){

        if(
          lock.current||
          !window.confirm(
            "Clear all Deven conversations on every device?"
          )
        )return;

        lock.current=true;

        setBusy(true);

        try{

          await clear();
     await clearDevenVoiceNotes(userId);

          initialized.current=true;

          setActive(null);
          setPending(null);
          setDraft("");
          setMenu("");
          setError("");

        }catch(e){

          setError(
            e.message||"Unable to clear history."
          );

        }finally{

          lock.current=false;

          if(alive.current)setBusy(false);
        }
      }

      async function retryPending(){

        if(!pending?.complete||lock.current)return;

        lock.current=true;

        setBusy(true);

        try{

          await append(pending);

          if(alive.current){

            setPending(null);
            setError("");

          }

        }catch(e){

          if(alive.current){

            setError(
              e.message||"History not synced."
            );

          }

        }finally{

          lock.current=false;

          if(alive.current)setBusy(false);
        }
      }
      

  
      async function send(e,voiceRequest=null){

        e?.preventDefault?.();

        let content=voiceRequest
      ?"Voice note"
      :draft.trim();

        if(
          !content||
          lock.current||
          pending||
          !ready
        ){
          if(voiceRequest){
            throw Error("Wait for Deven to finish first.");
          }
          return;
        }

        const existing=threads.find(
          t=>t.id===active
        );

        const id=existing?.id||
          globalThis.crypto?.randomUUID?.()||
          String(Date.now())+"-"+Math.random();

        const turnId=
          globalThis.crypto?.randomUUID?.()||
          String(Date.now())+"-"+Math.random();

        const base={

          threadId:id,
          turnId,
          generation,

          messages:[
            {role:"user",content,turnId}
          ],

          complete:false
        };

        lock.current=true;

        setBusy(true);
        setError("");
        if(!voiceRequest)setDraft("");
        setMenu("");
        setActive(id);
        setPending(base);

        let completed=false;
     let voiceSaved=false;
        let externalSent=false;

        try{

          if(voiceRequest){

        setVoiceStatus("Sending voice note…");

        await saveDevenVoice({
          userId,
          threadId:id,
          turnId,
          role:"user",
          blob:voiceRequest.blob
        });

        voiceSaved=true;

        voiceRequest.onUploaded?.();

        setVoiceStatus("Listening to voice note…");

        content=await understandDevenVoice(
          voiceRequest.blob
        );
      }

      setVoiceStatus("typing…");

      /* TD_DEVEN_VOICE_INTENT_V4 */

    const voiceWords = /(?:voi[cxz]e|vioce|voiec|vocie)\s*(?:note|message|reply)|audio\s*(?:note|message|reply)|(?:speak|talk)\s+(?:to|with)\s+me|read\s+aloud|say\s+it\s+aloud|reply\s+(?:with|in)\s+(?:audio|voice)/i;

    const previousVoiceRequest = (existing?.messages || [])
      .slice(-4)
      .some(item =>
        item.role === "user" &&
        voiceWords.test(item.content || "")
      );

    const voiceFollowUp =
      /^(?:can|could|will|would)\s+you\s+(?:do\s+it\s+)?now(?:svg)?[?.!]*$/i
      .test(content.trim());

    const tdVoiceRequested =
      voiceWords.test(content) ||
      (previousVoiceRequest && voiceFollowUp);

    const tdVoiceChoice = (...args) =>
      tdVoiceRequested || shouldDevenSpeak(...args);

    let answer=await devenMeetingIntent({content,userId,threadId:id,requestId:turnId});
if(!answer)answer=await localAnswer({
            question:content,
            userId,
            employees,
            records,
            role
          });

          if(!answer&&mayBePrivate(content,employees)){

            answer={
              content:"That may involve private information. I can help you find the right workspace page without sending it to the external AI service."
            };

          }

          let pair;

          if(answer){

            pair=[

              {
                role:"user",
                content,
                local:true
              },

              {
                role:"assistant",
                ...answer,
                local:true
              }

            ];

          }else{

            if(!externalAllowed.current){

              if(!window.confirm(
                "Send general questions to the external AI service? Do not include employee or confidential company information."
              )){

                setPending(null);
                if(!voiceRequest)setDraft(content);

                return;
              }

              externalAllowed.current=true;
            }

            const history=[

              ...(existing?.messages||[])
                .filter(m=>m.external===true),

              {role:"user",content}

            ].slice(-8).map(m=>({

              role:m.role,
              content:m.content.slice(0,1800)

            }));

            if (tdVoiceRequested && history.length) {
      history[history.length - 1].content =
        content.slice(0,1400) +
        "\nThe app supports synthesized voice notes. " +
        "Respond naturally in short, speakable prose. " +
        "Do not claim that audio is unavailable. " +
        "The application will synthesize your response.";
    }

    const {data:sessionData}=
              await supabase.auth.getSession();

            if(
              sessionData.session?.user?.id!==userId
            ){

              throw Error(
                "Your account changed. Please reopen Deven."
              );

            }

            externalSent=true;

            const {data,error:failure}=
              await supabase.functions.invoke(

                "mochi-chat",

                {
                  body:{
                    messages:history
                  }
                }

              );

            if(failure){

              let detail;

              try{
                detail=await failure.context?.json();
              }catch{}

              throw Error(
                detail?.error||
                "Deven could not connect."
              );

            }

            if(
              typeof data?.reply!=="string"||
              !data.reply.trim()
            ){

              throw Error("No reply received.");

            }

            pair=[

              {
                role:"user",
                content,
                external:true
              },

              {
                role:"assistant",
                content:data.reply,
                external:true
              }

            ];

          }

          if (tdVoiceRequested && externalSent && pair[1]) {
      const reply = String(pair[1].content || "");

      if (
        /can't|cannot|can’t|unable|not able|don't have|do not have/i.test(reply) &&
        /audio|voice|record/i.test(reply)
      ) {
        pair[1] = {
          ...pair[1],
          content:
            "Of course! It's Deven. I'm here and ready to chat. What would you like to talk about?"
        };
      }
    }

    if (externalSent && tdVoiceChoice(
        content,
        pair.find(item=>item.role==="assistant")?.content,
        Boolean(voiceRequest)
      )
    ){

      try{

        setVoiceStatus("recording voice message…");

        const answer=pair.find(
          item=>item.role==="assistant"
        );

        const blob=await createDevenVoiceReply(
          answer.content
        );

        await saveDevenVoice({
          userId,
          threadId:id,
          turnId,
          role:"assistant",
          blob
        });

      }catch (tdVoiceError) {
          if (alive.current) {
            setError(
              "Voice note unavailable: " +
              (tdVoiceError?.message || "Please try again.")
            );
          }
        

        // If voice generation fails, preserve
        // the original assistant text answer.

      }

      setVoiceStatus("");

    }

    const turn={

            ...base,

            messages:pair.map(item=>({...item,turnId})),

            complete:true

          };

          completed=true;

          if(alive.current)setPending(turn);

          await append(turn);

          if(alive.current)setPending(null);

        }catch(err){

          if(alive.current){

            if(completed){

              setError(
                "Reply received, but history was not synced. "+
                (err.message||"")
              );

            }else{

              setPending(null);
              if(!voiceRequest)setDraft(content);

              setError(
                err.message||"Deven could not respond."
              );

            }

          }

          if(
            externalSent&&
            !completed&&
            !String(err.message).includes("daily message limit")
          ){

            reportBlueprintError(
              "mochi_error","mochi"
            );

          }

          if(voiceRequest&&!voiceSaved){
          throw err;
        }

      }finally{
        setVoiceStatus("");
        lock.current=false;

          if(alive.current)setBusy(false);

        }

      }
      

  function close(){
    setMenu("");
    setOpen(false);
  }

  return <>

    <button
      type="button"
      className="td-mochi-launcher"
      aria-label="Chat with Deven"
      title="Chat with Deven"
      onClick={()=>setOpen(true)}
    >
      <MochiFace/>
    </button>

    {open&&createPortal(

      <dialog
        ref={dialog}
        className="td-mochi-dialog"
        data-mode={full?"full":"compact"}
        aria-label="Deven assistant"
        onCancel={e=>{
          e.preventDefault();
          if(menu)setMenu("");
          else close();
        }}
        onClose={close}
      >
      <MochiAppearance/>
<DevenVisualGuard/>


        <header>

          <DevenProfileButton/>

          <div className="td-mochi-heading">
            <h2>Deven</h2>
            <small>TechDev assistant</small>
          </div>

          <button data-td-mochi-desktop-only="" data-td-mo-desktop-fullscreen=""
            type="button"
            className="td-mochi-control"
            aria-label={full?"Exit full screen":"Full screen"}
            title={full?"Exit full screen":"Full screen"}
            onClick={()=>setFull(v=>!v)}
          >
            {full
              ?<Minimize2 size={18}/>
              :<Maximize2 size={18}/>}
          </button>

          <span className="td-mo-call-slot" data-td-mo-call-slot />
<button
            type="button"
            className="td-mochi-control"
            aria-label="Deven options"
            aria-expanded={Boolean(menu)}
            onClick={()=>setMenu(v=>v?"":"options")}
          >
            <MoreVertical size={20}/>
          </button>

          <button
            type="button"
            className="td-mochi-control"
            aria-label="Close Deven"
            onClick={close}
          >
            <X size={20}/>
          </button>

        </header>

        {menu&&(
          <section
            className="td-mochi-menu"
            aria-label="Chat options"
          >

            {menu==="teach"?<MochiTeach suggestion={messages.filter(m=>m.role==="assistant"&&m.external).at(-1)?.content||""} onBack={()=>setMenu("options")}/>:(menu==="options"?<>

              <button
                type="button"
                disabled={busy}
                onClick={()=>select(null)}
              >
                <Plus size={17}/> New chat
              </button>

              <button
                type="button"
                onClick={()=>setMenu("history")}
              >
                <History size={17}/> Chat history
              </button>

            <button type="button" disabled={busy} onClick={()=>setMenu("teach")}>Teach Deven</button></>:<>

              <button
                type="button"
                onClick={()=>setMenu("options")}
              >
                <ChevronLeft size={17}/> Chat history
              </button>

              <small>
                Synced to your account across all devices.
              </small>

              {!threads.length&&(
                <p>No conversations yet.</p>
              )}

              {threads.map(t=>(
                <button
                  key={t.id}
                  type="button"
                  disabled={busy}
                  className="td-mochi-history-item"
                  onClick={()=>select(t.id)}
                >
                  <strong>{titleOf(t)}</strong>

                  <small>
                    {new Date(t.updated).toLocaleString("en-ZA")}
                  </small>
                </button>
              ))}

              {threads.length>0&&(
                <button
                  type="button"
                  disabled={busy}
                  onClick={clearAll}
                >
                  <Trash2 size={17}/> Clear history
                </button>
              )}

            </>)}

          </section>
        )}

        <div
          className="td-mochi-feed td-deven-feed"
          ref={feed}
          role="log"
          aria-live="polite"
          onClick={()=>menu&&setMenu("")}
        >

          <DevenBriefingPanel onClose={close}/>

          {!devenTimeline.length&&(
            <div className="td-mochi-welcome">

              <DevenProfileButton/>

              <h3>Hey! I'm Deven.</h3>
              <MochiStarter userId={userId} employees={employees}/>

              <div className="td-mochi-prompts">
                {[
                  "How do I clock in?",
                  "How do I find a document?",
                  "How do I update a task?"
                ].map(q=>(
                  <button
                    type="button"
                    key={q}
                    onClick={()=>setDraft(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>

            </div>
          )}

          {mergeDevenVoiceTimeline(
      devenTimeline,
      voiceNotes,
      active,
      threads
    ).map(({m,i,summary,voice})=>(
          summary ? (
            <DevenSummaryMessage
              key={"call:"+summary.id}
              row={summary}
              onRemove={removeDevenSummary}
            />
          ) :
          <div
            className={"td-mochi-bubble "+m.role}
            key={i}
          >
            {voice
      ?<DevenVoiceMessage note={voice}/>
      :m.role==="assistant"
      ?renderDevenText(m.content)
      :m.content}

    {m.role==="user"&&(
      <DevenMessageReceipt
        seen={
          stored.some(item=>
            item.role==="assistant"&&
            item.turnId===m.turnId&&
            Boolean(m.turnId)
          )||
          Boolean(
            pending?.complete&&
            pending.turnId===m.turnId
          )
        }
      />
    )}

            {m.target&&onNavigate&&
              getPages(role).some(p=>p.id===m.target)&&(
                <button
                  className="td-mochi-open-module"
                  type="button"
                  onClick={()=>{

                    const page=getPages(role).find(
                      p=>p.id===m.target
                    );

                    if(page){
                      close();
                      onNavigate(page.view,page.moduleId);
                    }

                  }}
                >
                  Open workspace page
                </button>
              )}
          </div>
        ))}

          <DevenMeetingResults userId={userId} threadId={active} inChat/>
{devenSummaryStatus&&(
      <div className="td-deven-summary-pending" role="status">
        {devenSummaryStatus.message}

        {devenSummaryStatus.retry&&(
          <button
            type="button"
            onClick={devenSummaryStatus.retry}
          >
            Retry summary
          </button>
        )}
      </div>
    )}

    {busy&&(
            <div className="td-mochi-bubble assistant">
              <LoaderCircle
                size={16}
                className="td-bp-spin"
              />
              <span className="td-deven-activity">
      {voiceStatus||"typing…"}
    </span>
            </div>
          )}

          {error&&(
            <p className="td-mochi-error" role="alert">
              {error}
            </p>
          )}

        
      {!ready||syncError?(
        <p
          className="td-mochi-sync-note"
          role="status"
        >
          {syncError||"Syncing chat history…"}
        </p>
      ):null}

      {pending?.complete&&!busy&&(

        <div className="td-mochi-sync-actions">

          <button
            type="button"
            onClick={retryPending}
          >
            Retry saving
          </button>

          <button
            type="button"
            onClick={()=>{
              setPending(null);
              setError("");
            }}
          >
            Dismiss unsynced message
          </button>

        </div>

      )}
      
        <div className="td-deven-call-history">
       
     </div>
</div>

        <footer>

          <small>
            History syncs to your TechDev account. General AI questions use an external service. Avoid confidential information.
          </small>

          
        <MochiMediaTools userId={userId} threadId={active}
          disabled={busy}
          portrait={<MochiFace/>}
          hasDraft={Boolean(draft.trim())}
          onVoiceNote={(blob,onUploaded)=>
      send(null,{blob,onUploaded})
    }
        />
        <form onSubmit={send}>

            <textarea
              value={draft}
              maxLength={1800}
              rows={2}
              placeholder="Message Deven…"
              aria-label="Message Deven"
              onChange={e=>setDraft(e.target.value)}
              onKeyDown={e=>{
                if(
                  e.key==="Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ){
                  e.preventDefault();
                  e.currentTarget.form.requestSubmit();
                }
              }}
            />

            <span className="td-mo-note-slot" data-td-mo-note-slot />
<button
              type="submit"
              disabled={busy||!ready||Boolean(pending)||!draft.trim()}
              aria-label="Send message"
            >
              <ArrowUp size={20}/>
            </button>

          </form>

        </footer>

      </dialog>,

      document.body

    )}

  </>;
}


function renderDevenText(value) {

  if(typeof value !== "string") {
    return value;
  }

  return value
    .split(/(\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60)/g)
    .map((part,index)=>{

      if(
        part.startsWith("**") &&
        part.endsWith("**")
      ){
        return <strong key={index}>{part.slice(2,-2)}</strong>;
      }

      if(
        part.charCodeAt(0)===96 &&
        part.charCodeAt(part.length-1)===96
      ){
        return <code key={index}>{part.slice(1,-1)}</code>;
      }

      return part;
    });
}
