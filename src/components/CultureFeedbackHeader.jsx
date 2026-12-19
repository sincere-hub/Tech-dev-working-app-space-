
import {useEffect,useRef,useState} from "react";

import {
  MessageSquare,
  ClipboardList,
  Heart,
  MoreVertical
} from "lucide-react";

import {canAccessWorkplaceModule} from "../lib/workplaceModules.js";

import "./culture-feedback-hub.css";

const tabs=[
  {
    id:"culture.feedback",
    label:"Employee Feedback",
    icon:MessageSquare
  },
  {
    id:"culture.surveys",
    label:"Employee Survey",
    icon:ClipboardList
  }
];

export default function CultureFeedbackHeader({
  moduleId,
  role,
  onNavigate
}){

  const [menuOpen,setMenuOpen]=useState(false);

  const menuRoot=useRef(null);
  const trigger=useRef(null);

  const allowedTabs=tabs.filter(tab=>
    canAccessWorkplaceModule(tab.id,role)
  );

  const canWellness=canAccessWorkplaceModule(
    "culture.wellness",
    role
  );

  useEffect(()=>{

    if(!menuOpen)return;

    const closeOutside=event=>{
      if(!menuRoot.current?.contains(event.target))
        setMenuOpen(false);
    };

    const escape=event=>{

      if(event.key==="Escape"){

        event.preventDefault();

        setMenuOpen(false);

        trigger.current?.focus();
      }
    };

    document.addEventListener("pointerdown",closeOutside);
    document.addEventListener("keydown",escape);

    return ()=>{

      document.removeEventListener(
        "pointerdown",
        closeOutside
      );

      document.removeEventListener("keydown",escape);
    };

  },[menuOpen]);

  function open(id){

    if(!canAccessWorkplaceModule(id,role))return;

    setMenuOpen(false);

    onNavigate("suite",id);
  }

  return <header className="td-culture-feedback-header">

    <div className="td-culture-heading-row">

      <div className="td-culture-heading-copy">
        <p>Culture &amp; engagement</p>
        <h1>Feedback &amp; Survey</h1>
      </div>

      {canWellness&&(
        <div className="td-culture-overflow" ref={menuRoot}>

          <button
            type="button"
            ref={trigger}
            className={
              "td-culture-more"+
              (moduleId==="culture.wellness"?" is-active":"")
            }
            aria-label="More culture and engagement tools"
            aria-expanded={menuOpen}
            aria-controls="td-culture-more-menu"
            onClick={()=>setMenuOpen(value=>!value)}
          >
            <MoreVertical size={20} aria-hidden="true"/>
          </button>

          {menuOpen&&(
            <div
              id="td-culture-more-menu"
              className="td-culture-more-menu"
            >
              <button
                type="button"
                aria-current={
                  moduleId==="culture.wellness"
                    ?"page":undefined
                }
                onClick={()=>open("culture.wellness")}
              >
                <Heart size={17} aria-hidden="true"/>
                <span>Wellness</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>

    <nav
      className="td-culture-tabs"
      aria-label="Feedback and survey sections"
    >
      {allowedTabs.map(tab=>{

        const Icon=tab.icon;

        return <button
          type="button"
          key={tab.id}
          aria-current={
            moduleId===tab.id?"page":undefined
          }
          onClick={()=>open(tab.id)}
        >
          <Icon size={18} aria-hidden="true"/>
          <span>{tab.label}</span>
        </button>;
      })}
    </nav>

  </header>;
}
