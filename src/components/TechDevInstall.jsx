import {useId,useRef,useState} from "react";
import {Download,RefreshCw} from "lucide-react";
import {applyTechDevUpdate,promptTechDevInstall,useTechDevPwa} from "../lib/techdevPwa.js";
import "./techdev-pwa.css";

export function InstallTechDevMenuItem(){
  const { installed, installable, runningAsApp } = useTechDevPwa();
  const id = useId();
  const inFlight = useRef(false);
  const [open,setOpen] = useState(false);
  const [outcome,setOutcome] = useState("");
  if (runningAsApp) return null;

  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  const help = !window.isSecureContext
    ? "Open TechDev’s deployed HTTPS address in your browser first."
    : apple
      ? "In Safari, use Share → Add to Home Screen → Open as Web App → Add."
      : android
        ? "In Chrome, tap ⋮ → Install app or Add to Home screen."
        : "In Chrome or Edge, open the browser menu and look for Install or Apps.";

  async function handleInstall() {
    if (installed || !installable) { setOpen(value => !value); return; }
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      setOutcome(await promptTechDevInstall());
      setOpen(true);
    } finally {
      inFlight.current = false;
    }
  }

  return <div className="td-pwa-install">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={handleInstall}>
      <Download size={18} aria-hidden="true"/> {installed ? "TechDev installed" : "Install TechDev"}
    </button>
    <div id={id} role="status" hidden={!open}>
      <p>{installed
        ? "Open TechDev from your home screen or app launcher."
        : outcome === "accepted"
          ? "Check your app launcher once the browser finishes installing TechDev."
          : (outcome === "dismissed" ? "Install cancelled. " : "") + help}</p>
    </div>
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
