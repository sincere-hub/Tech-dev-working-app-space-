

import {
  createContext,
  useContext,
  useState,
  useMemo,
  useCallback
} from "react";

import {createPortal} from "react-dom";

import {ArrowRight,X,Bell} from "lucide-react";

import {DevenGlobe} from "./DevenIdentity.jsx";

import useNoticeReadState
  from "../lib/useNoticeReadState.js";

import {useChatInbox}
  from "../lib/companyChat.js";

const Context=createContext(null);

const empty=[];

const fallbackContext={
  alerts:empty,
  openRequested:false,
  consumeOpen:()=>{}
};

function recent(value,days=7){

  const stamp=Date.parse(value||"");

  return Number.isFinite(stamp) &&
    stamp<=Date.now() &&
    Date.now()-stamp<=days*86400000;
}

function localDay(offset=0){

  return new Intl.DateTimeFormat("sv-SE",{
    timeZone:"Africa/Johannesburg",
    year:"numeric",
    month:"2-digit",
    day:"2-digit"
  }).format(
    new Date(Date.now()+offset*86400000)
  );
}

function savedIds(key){

  try{

    const value=JSON.parse(
      localStorage.getItem(key)||"[]"
    );

    return new Set(
      Array.isArray(value)?value:[]
    );

  }catch{

    return new Set();
  }
}

export function useDevenBriefing(){

  return useContext(Context)||fallbackContext;
}

// Reuse one signed-in employee inbox throughout the app.

export function useDevenInbox(userId){

  const shared=useContext(Context);

  const fallback=useChatInbox(
    shared?null:userId
  );

  return shared?.inbox||fallback;
}

export default function DevenBriefingProvider({
  userId,
  workspace={},
  loading,
  onNavigate,
  children
}){

  const key="td-deven-briefings-v1:"+userId;

  const [dismissed,setDismissed]=useState(
    ()=>savedIds(key)
  );

  const [hidden,setHidden]=useState("");

  const [openRequested,setRequested]=useState(false);

  const inbox=useChatInbox(userId);

  const notices=workspace.announcements||empty;

  const noticeState=useNoticeReadState(
    userId,
    notices
  );

  const consumeOpen=useCallback(()=>{
    setRequested(false);
  },[]);

  const alerts=useMemo(()=>{

    if(!userId)return [];

    const result=[];

    function add(id,kind,text,view,module){

      if(!id || dismissed.has(id))return;

      result.push({
        id,kind,text,view,module
      });
    }

    // Actual unread company notices.

    if(noticeState.ready){

      for(const notice of notices){

        if(
          notice.id &&
          !noticeState.isRead(notice.id)
        ){

          add(
            "notice:"+notice.id,
            "Company notice",
            notice.title||"New company announcement",
            "notices"
          );
        }
      }
    }

    // Actual unread internal chat counts.
    // Never include private message bodies.

    if(!inbox.loading&&!inbox.error){

      for(const room of inbox.rooms||[]){

        const count=Number(room.unread)||0;

        if(count<=0)continue;

        add(
          "chat:"+room.room_id+":"+
            (room.chat_last_message?.id||count),

          "Internal chat",

          "You have "+count+
            " unread message"+(count===1?"":"s")+
            " in a conversation.",

          "suite",
          "collaboration.chat"
        );
      }
    }

    // Recent company-visible social network posts.

    for(const post of workspace.workplaceRecords||[]){

      if(
        post.module_id!=="culture.social" ||
        post.visibility!=="company" ||
        post.created_by===userId ||
        !["published","open","approved"].includes(post.status) ||
        !recent(post.created_at,3)
      )continue;

      add(
        "social:"+post.id,
        "Internal social network",
        post.title||"Recent company social update",
        "suite",
        "culture.social"
      );
    }

    // Tasks assigned to this employee only.

    const today=localDay();
    const tomorrow=localDay(1);

    for(const task of workspace.tasks||[]){

      if(task.assignee_id!==userId)continue;

      if([
        "done","completed","cancelled",
        "canceled","archived","rejected"
      ].includes(task.status))continue;

      const due=String(task.due_date||"").slice(0,10);

      if(!/^\d{4}-\d{2}-\d{2}$/.test(due))continue;

      if(due>tomorrow)continue;

      const prefix=due<today
        ?"Overdue: "
        :due===today
          ?"Due today: "
          :"Due tomorrow: ";

      add(
        "task:"+task.id+":"+due,
        "Task reminder",
        prefix+(task.title||"Assigned task"),
        "tasks"
      );
    }

    // Personal leave and shift request decisions.

    for(const request of [
      ...(workspace.leaveRequests||[]),
      ...(workspace.shiftRequests||[])
    ]){

      if(
        request.employee_id!==userId ||
        !["approved","rejected"].includes(request.status) ||
        !recent(
          request.updated_at||request.created_at,
          7
        )
      )continue;

      add(
        "request:"+request.id+":"+request.status,
        "Request update",
        "Your workplace request has been "+
          request.status+".",
        "leave"
      );
    }

    // Upcoming assigned shifts.

    for(const shift of workspace.shifts||[]){

      if(shift.employee_id!==userId)continue;

      if(["cancelled","canceled"].includes(shift.status)){
        continue;
      }

      const time=Date.parse(shift.starts_at);

      if(
        !Number.isFinite(time) ||
        time<=Date.now() ||
        time-Date.now()>86400000
      )continue;

      add(
        "shift:"+shift.id+":"+shift.starts_at,

        "Upcoming shift",

        "You have an assigned shift starting "+
          new Intl.DateTimeFormat("en-ZA",{
            timeZone:"Africa/Johannesburg",
            dateStyle:"medium",
            timeStyle:"short"
          }).format(new Date(time))+".",

        "leave"
      );
    }

    // New payslip notification without financial details.

    for(const slip of workspace.payslips||[]){

      if(
        slip.employee_id!==userId ||
        !recent(slip.created_at,7)
      )continue;

      add(
        "payslip:"+slip.id,
        "Payslip update",
        "A recent payslip is available in your workspace.",
        "payslips"
      );
    }

    return result;

  },[
    userId,
    workspace,
    noticeState.ready,
    noticeState.isRead,
    notices,
    inbox.rooms,
    inbox.loading,
    inbox.error,
    dismissed
  ]);

  const fingerprint=alerts
    .map(item=>item.id)
    .sort()
    .join("|");

  function dismiss(items){

    setDismissed(previous=>{

      const next=new Set(previous);

      for(const item of items){
        next.add(item.id);
      }

      try{
        localStorage.setItem(
          key,
          JSON.stringify([...next].slice(-1000))
        );
      }catch{}

      return next;
    });
  }

  function openAssistant(){

    setHidden(fingerprint);

    setRequested(true);

    onNavigate?.(
      "suite",
      "collaboration.chat"
    );
  }

  function openAlert(item){

    dismiss([item]);

    onNavigate?.(
      item.view,
      item.module
    );
  }

  const context={
    alerts,
    inbox,
    openRequested,
    consumeOpen,
    dismiss,
    openAlert
  };

  return (
    <Context.Provider value={context}>

      {children}

      {!loading &&
        alerts.length>0 &&
        fingerprint!==hidden &&
        typeof document!=="undefined" &&

        createPortal(

          <aside
            className="td-deven-proactive"
            aria-label="Deven workplace briefing"
          >

            <div className="td-deven-proactive-header">

              <DevenGlobe/>

              <div>
                <strong>Deven</strong>
                <small>Workplace update</small>
              </div>

              <button
                type="button"
                aria-label="Dismiss briefing"
                onClick={()=>dismiss(alerts)}
              >
                <X size={18}/>
              </button>

            </div>

            <p role="status">

              Hey! You have {alerts.length} workplace
              {alerts.length===1?" update":" updates"}
              {" that you may want to check."}

            </p>

            <button
              type="button"
              className="td-deven-proactive-open"
              onClick={openAssistant}
            >
              View updates <ArrowRight size={16}/>
            </button>

          </aside>,

          document.body

        )
      }

    </Context.Provider>
  );
}

export function DevenBriefingPanel({onClose}){

  const briefing=useDevenBriefing();

  if(!briefing.alerts.length)return null;

  return (
    <section className="td-deven-briefing-panel">

      <div className="td-deven-briefing-title">
        <Bell size={17}/>
        <strong>A few things to catch up on</strong>
      </div>

      <p>
        I noticed these updates in your workspace.
        Let's make sure nothing important gets missed.
      </p>

      {briefing.alerts.slice(0,20).map(item=>(

        <article key={item.id}>

          <small>{item.kind}</small>

          <p>{item.text}</p>

          <button
            type="button"
            onClick={()=>{

              onClose?.();

              briefing.openAlert(item);
            }}
          >
            Open <ArrowRight size={14}/>
          </button>

        </article>
      ))}

      <button
        type="button"
        className="td-deven-briefing-dismiss"
        onClick={()=>briefing.dismiss(briefing.alerts)}
      >
        Dismiss briefing
      </button>

    </section>
  );
}

