import {recordDevenPosition} from "./devenTimeline.js";

import {useEffect,useRef,useState} from "react";
import {supabase} from "./supabase.js";

const blank={
  threads:[],
  generation:0,
  revision:-1,
  ready:false
};

export function useMochiCloudHistory(userId,open){

  const [state,setState]=useState(blank);
  const [syncError,setSyncError]=useState("");

  const current=useRef(blank);
  const alive=useRef(true);
  const reading=useRef(false);
  const asked=useRef(false);
  const legacyQueue=useRef(null);

  const key="td-mochi-history-v2:"+userId;

  useEffect(()=>{

    alive.current=true;

    return()=>{
      alive.current=false;
    };

  },[]);

  function accept(data){

    if(
      !alive.current||
      !data||
      Number(data.revision)<current.current.revision
    )return;

    if(data.unchanged&&current.current.ready)return;

    const next={
      threads:Array.isArray(data.threads)
        ?data.threads:[],

      generation:Number(data.generation),
      revision:Number(data.revision),
      ready:true
    };

    current.current=next;

    setState(next);
  }

  async function call(action,payload={}){

    const {data,error}=await supabase.rpc(

      "td_mochi_history_v1",

      {
        p_action:action,

        p_payload:{
          ...payload,
          account:userId
        }
      }
    );

    if(error)throw error;

    accept(data);

    return data;
  }

  useEffect(()=>{

    if(!open)return;

    async function refresh(){

      if(reading.current||!alive.current)return;

      reading.current=true;

      try{

        if(!asked.current){

          asked.current=true;

          let local=[];

          try{

            local=JSON.parse(
              localStorage.getItem(key)||"[]"
            );

          }catch{}

          if(
            Array.isArray(local)&&
            local.length&&
            window.confirm(
              "Deven history can now sync to your TechDev account. Import previous conversations stored on this device?"
            )
          ){

            legacyQueue.current=local.slice(0,20);

          }

        }

        if(legacyQueue.current){

          await call("import",{
            threads:legacyQueue.current
          });

          legacyQueue.current=null;

          try{
            localStorage.removeItem(key);
          }catch{}

        }

        await call("read",{
          revision:current.current.ready
            ?current.current.revision
            :null
        });

        if(alive.current)setSyncError("");

      }catch(e){

        if(alive.current){
          setSyncError(
            e.message||"Unable to sync chat history."
          );
        }

      }finally{

        reading.current=false;

      }

    }

    void refresh();

    const timer=setInterval(()=>{

      if(!document.hidden)void refresh();

    },5000);

    window.addEventListener("focus",refresh);
    window.addEventListener("online",refresh);

    return()=>{

      clearInterval(timer);

      window.removeEventListener("focus",refresh);
      window.removeEventListener("online",refresh);

    };

  },[userId,open]);

  async function append(turn){

    // TD_DEVEN_MESSAGE_TIMESTAMPS_V1

    const stamp=new Date().toISOString();

    const result=await call("append",{
      generation:turn.generation,
      threadId:turn.threadId,
      turnId:turn.turnId,

      messages:turn.messages.map(message=>({
        ...message,
        createdAt:message.createdAt||stamp
      }))
    });

    await recordDevenPosition({
      accountId:userId,
      kind:"message",
      ref:turn.turnId,
      threadId:turn.threadId
    });

    return result;
  }

  async function clear(){

    await call("clear");

    legacyQueue.current=null;

    try{
      localStorage.removeItem(key);
    }catch{}

  }

  return {
    ...state,
    syncError,
    append,
    clear
  };

}
