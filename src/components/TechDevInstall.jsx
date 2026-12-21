import {useState} from "react";
import {Download,RefreshCw} from "lucide-react";
import {applyTechDevUpdate,promptTechDevInstall,useTechDevPwa} from "../lib/techdevPwa.js";
import "./techdev-pwa.css";

export function InstallTechDevMenuItem(){
  const {installed}=useTechDevPwa();
  const [hint,setHint]=useState("");
  if(installed) return null;
  async function install(){
    const result=await promptTechDevInstall();
    if(result==="accepted"){
      setHint("Follow your phone’s install prompt to finish.");
      return;
    }
    if(result==="dismissed") return;
    const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||
      (navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
    if(!window.isSecureContext){
      setHint("Open TechDev’s deployed HTTPS address to install it. An HTTP link to your PC won’t work.");
    }else{
      setHint(apple
        ?"In Safari, tap Share → Add to Home Screen. Turn on Open as Web App, then tap Add."
        :"In Chrome, tap ⋮ → Install app or Add to Home screen. If it’s missing, open TechDev in a regular Chrome tab.");
    }
  }
  return <div className="td-pwa-install">
    <button type="button" onClick={install}><Download size={18} aria-hidden="true"/> Install TechDev</button>
    {hint&&<p role="status">{hint}</p>}
  </div>;
}

export function TechDevUpdateNotice(){
  const {waiting,applying,updateError}=useTechDevPwa();
  const [dismissed,setDismissed]=useState(null);
  if(!waiting||dismissed===waiting) return null;
  return <aside className="td-pwa-update" aria-label="TechDev update">
    <div role="status"><strong>TechDev update ready</strong>
      <span>{updateError||"Finish unsaved work before restarting."}</span>
    </div>
    <div className="td-pwa-update-actions">
      <button type="button" onClick={applyTechDevUpdate} disabled={applying}><RefreshCw size={15} aria-hidden="true"/> {applying?"Updating…":"Update now"}</button>
      <button type="button" onClick={()=>setDismissed(waiting)} disabled={applying}>Later</button>
    </div>
  </aside>;
}
