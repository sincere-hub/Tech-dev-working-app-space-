/* TD_POINTED_BUBBLES_V1 */


import {useLayoutEffect,useRef} from "react";

function important(element,properties){

  if(!element)return;

  for(const [key,value] of Object.entries(properties)){

    if(
      element.style.getPropertyValue(key)!==value ||
      element.style.getPropertyPriority(key)!=="important"
    ){

      element.style.setProperty(
        key,value,"important"
      );
    }
  }
}

export default function DevenVisualGuard(){

  const backdrop=useRef(null);

  const lights=useRef(null);

  useLayoutEffect(()=>{

    const background=backdrop.current;

    const motion=lights.current;

    const dialog=background?.closest("dialog");

    if(!background||!motion||!dialog)return;

    let animationFrame;

    let refreshFrame;

    let previous=0;

    let disposed=false;

    const reduced=window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    const watched=new WeakSet();

    const styleObserver=new MutationObserver(
      scheduleRefresh
    );

    function watch(element){

      if(!element||watched.has(element))return;

      watched.add(element);

      styleObserver.observe(element,{
        attributes:true,
        attributeFilter:["style","class","data-mode"]
      });
    }

    function refresh(){

      if(disposed)return;

      // Absolutely square dialog edges.

      important(dialog,{
        "border-radius":"0px",
        "overflow":"hidden",
        "isolation":"isolate"
      });

      const feed=dialog.querySelector(
        ".td-mochi-feed"
      );

      // The separate animation remains visible underneath.

      important(feed,{
        background:"transparent",
        "background-image":"none",
        position:"relative",
        "z-index":"1"
      });

      watch(dialog);
      watch(feed);

      for(const element of dialog.querySelectorAll(
        ":scope > header, :scope > footer"
      )){

        important(element,{
          position:"relative",
          "z-index":"2"
        });
      }

      for(const element of dialog.querySelectorAll(
        ".td-mochi-bubble:not(.td-mochi-bubble),"+
        ".td-deven-call-history,"+
        ".td-deven-briefing-panel,"+
        ".td-mochi-menu"
      )){

        important(element,{
          "border-radius":"2px"
        });
      }

      // Hide the chat animation during an active call.

      const calling=Boolean(
        dialog.querySelector(".td-mo-call")
      );

      important(background,{
        display:calling?"none":"block"
      });

      // Video avatars also have identical dimensions.

      for(const avatar of dialog.querySelectorAll(
        ".td-mo-call-avatar"
      )){

        const mobile=window.innerWidth<=767;

        const size=mobile
          ?Math.min(
              190,
              window.innerWidth*.46,
              window.innerHeight*.25
            )
          :Math.min(
              245,
              Math.max(160,window.innerWidth*.24)
            );

        const px=Math.round(size)+"px";

        important(avatar,{

          width:px,
          height:px,

          "min-width":px,
          "min-height":px,

          "max-width":px,
          "max-height":px,

          "inline-size":px,
          "block-size":px,

          "aspect-ratio":"1 / 1",

          "border-radius":"50%",

          "box-sizing":"border-box",

          display:"grid",
          "place-items":"center",

          "flex-shrink":"0",

          overflow:"hidden"
        });
      }
    }

    function scheduleRefresh(){

      if(disposed)return;

      cancelAnimationFrame(refreshFrame);

      refreshFrame=requestAnimationFrame(refresh);
    }

    const observer=new MutationObserver(
      scheduleRefresh
    );

    observer.observe(dialog,{
      childList:true,
      subtree:true
    });

    important(background,{

      position:"absolute",

      inset:"0",

      "z-index":"0",

      overflow:"hidden",

      "pointer-events":"none",

      background:"#101e2b"
    });

    important(motion,{

      position:"absolute",

      inset:"-35%",

      "pointer-events":"none",

      "will-change":"transform",

      background:

        "radial-gradient(ellipse at 22% 28%, "+
        "rgba(40,128,174,.78), transparent 36%),"+
        "radial-gradient(ellipse at 78% 66%, "+
        "rgba(28,91,133,.75), transparent 40%),"+
        "radial-gradient(ellipse at 60% 12%, "+
        "rgba(56,96,160,.5), transparent 35%),"+
        "linear-gradient(135deg,#102030,#080f19)"
    });

    // Lightweight movement of a separate visual layer.
    // No background video, blur filter or large canvas.

    function animate(now){

      animationFrame=requestAnimationFrame(animate);

      if(
        reduced.matches ||
        document.hidden ||
        dialog.querySelector(".td-mo-call")
      )return;

      if(now-previous<42)return;

      previous=now;

      const x=Math.sin(now/3500)*15;

      const y=Math.cos(now/4300)*12;

      motion.style.setProperty(

        "transform",

        "translate3d("+x+"%,"+y+"%,0) scale(1.12)",

        "important"
      );
    }

    refresh();

    animationFrame=requestAnimationFrame(animate);

    window.addEventListener(
      "resize",scheduleRefresh
    );

    return ()=>{

      disposed=true;

      cancelAnimationFrame(animationFrame);

      cancelAnimationFrame(refreshFrame);

      observer.disconnect();

      styleObserver.disconnect();

      window.removeEventListener(
        "resize",scheduleRefresh
      );
    };

  },[]);

  return (

    <div
      ref={backdrop}
      aria-hidden="true"
      className="td-deven-live-backdrop"
    >
      <div ref={lights}/>

      <div style={{
        position:"absolute",
        inset:0,

        backgroundImage:
          "radial-gradient(circle, rgba(180,225,255,.16) 1px, transparent 1.5px)",

        backgroundSize:"23px 23px",

        pointerEvents:"none"
      }}/>
    </div>
  );
}

