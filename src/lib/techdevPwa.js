import { useSyncExternalStore } from "react";

const listeners = new Set();
const watched = new WeakSet();
let state = {installable:false,installed:false,runningAsApp:false,waiting:null,applying:false,updateError:""};
let promptEvent;
let started = false;
let refreshing = false;
let handoffTimer;
let lastCheck = 0;

function publish(patch) {
  if (Object.keys(patch).every(key=>Object.is(state[key],patch[key]))) return;
  state = {...state,...patch};
  for (const notify of listeners) notify();
}

function subscribe(notify){listeners.add(notify);return ()=>listeners.delete(notify);}
const snapshot=()=>state;
export function useTechDevPwa() {
  return useSyncExternalStore(subscribe,snapshot);
}

export function startTechDevPwa() {
  if(started) return;
  started=true;
  const appModes = ["standalone","minimal-ui","window-controls-overlay"]
    .map(mode => window.matchMedia("(display-mode: " + mode + ")"));
  const updateMode = () => publish({
    runningAsApp: navigator.standalone === true || appModes.some(mode => mode.matches)
  });
  updateMode();
  for (const mode of appModes) {
    if (mode.addEventListener) mode.addEventListener("change",updateMode);
    else mode.addListener?.(updateMode);
  }
  window.addEventListener("pageshow",updateMode);
  window.addEventListener("beforeinstallprompt",event=>{
    event.preventDefault();
    promptEvent=event;
    publish({installable:true});
  });
  window.addEventListener("appinstalled",()=>{
    promptEvent=null;
    publish({installed:true,installable:false});
  });
  navigator.serviceWorker?.addEventListener("controllerchange",()=>{
    if(!refreshing) return;
    clearTimeout(handoffTimer);
    window.location.reload();
  });
}

export async function promptTechDevInstall() {
  if(!promptEvent) return "manual";
  const event=promptEvent;
  promptEvent=null;
  publish({installable:false});
  try {
    await event.prompt();
    return (await event.userChoice).outcome;
  }catch{
    return "manual";
  }
}

export function watchTechDevUpdates(registration) {
  if(watched.has(registration)) return;
  watched.add(registration);
  const seen=new WeakSet();
  function read() {
    if(registration.waiting&&navigator.serviceWorker.controller) {
      publish({waiting:registration.waiting});
      return;
    }
    const worker=registration.installing;
    if(worker&&!seen.has(worker)){
      seen.add(worker);
      worker.addEventListener("statechange",()=>{
        if(worker.state==="installed"&&navigator.serviceWorker.controller){
          publish({waiting:registration.waiting||worker});
        }
      });
    }
  }
  function check() {
    read();
    if(document.visibilityState!=="visible"||!navigator.onLine||Date.now()-lastCheck<60_000) return;
    lastCheck=Date.now();
    registration.update().then(read).catch(()=>{});
  }
  registration.addEventListener("updatefound",read);
  navigator.serviceWorker.addEventListener("controllerchange",read);
  window.addEventListener("pageshow",check);
  window.addEventListener("online",check);
  document.addEventListener("visibilitychange",check);
  window.setInterval(check,5*60_000);
  check();
}

export function applyTechDevUpdate() {
  if(!state.waiting||refreshing) return;
  if(state.waiting.state==="activated"||state.waiting.state==="redundant"){
    window.location.reload();
    return;
  }
  refreshing=true;
  publish({applying:true,updateError:""});
  handoffTimer=window.setTimeout(()=>{
    refreshing=false;
    publish({applying:false,updateError:"Could not restart automatically. Close and reopen TechDev to finish updating."});
  },8000);
  try{
    state.waiting.postMessage({type:"TECHDEV_ACTIVATE_UPDATE"});
  }catch{
    clearTimeout(handoffTimer);
    refreshing=false;
    publish({applying:false,updateError:"Close and reopen TechDev to finish updating."});
  }
}
