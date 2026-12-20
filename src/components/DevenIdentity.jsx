
import {
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  useId
} from "react";

import {createPortal} from "react-dom";
import {X} from "lucide-react";

import globeSource from "../assets/techdev-globe.svg?raw";

import face from "../assets/deven-call-face.svg";

const NS="http://www.w3.org/2000/svg";

function smooth(value){
  value=Math.max(0,Math.min(1,value));
  return value*value*(3-2*value);
}

// ====================================================
// ACTUAL TECHDEV GLOBE DISASSEMBLY
// ====================================================

export function DevenGlobe(){

  const host=useRef(null);

  const scope="deven-"+
    useId().replace(/[^a-zA-Z0-9_-]/g,"")+"-";

  useLayoutEffect(()=>{

    const container=host.current;

    if(!container)return;

    const original=new DOMParser().parseFromString(
      globeSource,
      "image/svg+xml"
    );

    const svg=document.importNode(
      original.documentElement,true
    );

    if(svg.localName!=="svg")return;

    // Remove only the original logo background.

    for(const child of Array.from(svg.children)){
      if(child.localName==="rect"){
        child.remove();
      }
    }

    svg.setAttribute(
      "viewBox",
      "204 102 580 580"
    );

    svg.setAttribute("width","100%");
    svg.setAttribute("height","100%");

    svg.setAttribute(
      "preserveAspectRatio",
      "xMidYMid meet"
    );

    svg.setAttribute("aria-hidden","true");

    // Unique masks and filters for every avatar.

    svg.querySelectorAll("[id]").forEach(element=>{
      element.id=scope+element.id;
    });

    svg.querySelectorAll("*").forEach(element=>{

      for(const attribute of Array.from(element.attributes)){

        if(attribute.name==="id")continue;

        attribute.value=attribute.value.replace(
          /url\(#([^)]+)\)/g,
          (_,id)=>"url(#"+scope+id+")"
        );
      }
    });

    // The real original globe wires.

    const rings=Array.from(
      svg.querySelectorAll('path[stroke="#19D8FF"]')
    ).filter(element=>
      Number(element.getAttribute("stroke-width"))<=6
    );

    const nodes=Array.from(
      svg.querySelectorAll("circle")
    );

    function separate(element){

      const group=document.createElementNS(NS,"g");

      group.setAttribute(
        "class",
        "td-deven-moving-piece"
      );

      element.parentNode.insertBefore(group,element);

      group.appendChild(element);

      return group;
    }

    // Disable clipping filters during ring separation.

    rings.forEach(element=>{
      element.parentElement.removeAttribute("filter");
    });

    const groups=rings.map(separate);

    const points=nodes.map(element=>{

      element.parentElement.removeAttribute("filter");

      return separate(element);
    });

    
    // TD_DEVEN_SHARP_LETTERING
    const lettering = svg.querySelector(
      'path[stroke-width="8"]'
    );

    if (lettering) {

      let letteringGroup = lettering;

      while (
        letteringGroup.parentElement &&
        letteringGroup.parentElement !== svg
      ) {
        letteringGroup = letteringGroup.parentElement;
      }

      letteringGroup.removeAttribute("filter");

      letteringGroup.querySelectorAll("[filter]")
        .forEach(element => {
          element.removeAttribute("filter");
        });

      letteringGroup.style.setProperty(
        "filter","none","important"
      );
    }

    container.replaceChildren(svg);

    /* TD_DEVEN_EXACT_CIRCLE_V1 */

    function square(element,size){

      if(!element)return;

      const px=Math.round(size)+"px";

      const properties={

        width:px,
        height:px,

        "inline-size":px,
        "block-size":px,

        "min-width":px,
        "min-height":px,

        "max-width":px,
        "max-height":px,

        "min-inline-size":px,
        "min-block-size":px,

        "max-inline-size":px,
        "max-block-size":px,

        "aspect-ratio":"1 / 1",
        "border-radius":"50%",
        "box-sizing":"border-box",

        "flex-shrink":"0",
        "flex-grow":"0",

        transform:"none",
        translate:"none",

        overflow:"hidden"
      };

      for(const [key,value] of Object.entries(properties)){

        element.style.setProperty(
          key,value,"important"
        );
      }
    }

    function alignDevenProfile(){

      const avatar=container.parentElement;

      if(!avatar)return;

      const launcher=avatar.closest(
        ".td-mochi-launcher"
      );

      const button=avatar.closest(
        ".td-deven-profile-button"
      );

      const preview=avatar.closest(
        ".td-deven-profile-preview"
      );

      const call=avatar.closest(
        ".td-mo-call-avatar"
      );

      const mobile=window.innerWidth<=767;

      let diameter=44;

      if(launcher){

        const outer=mobile?48:52;

        square(launcher,outer);

        launcher.style.setProperty(
          "display","grid","important"
        );

        launcher.style.setProperty(
          "place-items","center","important"
        );

        launcher.style.setProperty(
          "padding","0","important"
        );

        diameter=outer-8;

      }else if(button){

        diameter=button.closest(".td-mochi-welcome")
          ?76
          :44;

        square(button,diameter);

        button.style.setProperty(
          "display","grid","important"
        );

        button.style.setProperty(
          "place-items","center","important"
        );

        button.style.setProperty(
          "padding","0","important"
        );

      }else if(preview){

        diameter=Math.min(
          280,
          window.innerWidth*.70
        );

        square(preview,diameter);

        const viewer=preview.closest("dialog");

        viewer?.style.setProperty(
          "border-radius","0","important"
        );

      }else if(call){

        const outer=mobile

          ?Math.min(
              190,
              window.innerWidth*.46,
              window.innerHeight*.25
            )

          :Math.min(
              245,
              Math.max(160,window.innerWidth*.24)
            );

        square(call,outer);

        diameter=outer-12;
      }

      square(avatar,diameter);

      avatar.style.setProperty(
        "display","grid","important"
      );

      avatar.style.setProperty(
        "place-items","center","important"
      );

      avatar.style.setProperty(
        "margin","0","important"
      );

      avatar.style.setProperty(
        "padding","0","important"
      );

      container.style.setProperty(
        "width","100%","important"
      );

      container.style.setProperty(
        "height","100%","important"
      );
    }

    alignDevenProfile();

    window.addEventListener(
      "resize",alignDevenProfile
    );

  
  

    // Original globe center.

    const centerX=494;
    const centerY=392;

    const routes=[1,1,2,3,1,0];

    let frame;
    let last=0;
    let origin=0;
    let visible=true;

    const reduced=window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    const observer=typeof IntersectionObserver==="function"
      ? new IntersectionObserver(entries=>{
          visible=entries.some(entry=>entry.isIntersecting);
        })
      : null;

    observer?.observe(container);

    function reset(){

      for(const group of [...groups,...points]){
        group.removeAttribute("transform");
      }
    }

    function animate(now){

      frame=requestAnimationFrame(animate);

      if(reduced.matches){
        reset();
        return;
      }

      if(document.hidden || !visible)return;

      // Lightweight 24 FPS animation.

      if(now-last<42)return;

      last=now;

      if(!origin)origin=now;

      const t=(now-origin)%7200;

      let split=0;
      let rotation=0;

      // Stage 1: full original globe.

      if(t<900){
        split=0;
      }

      // Stage 2: completely detach each ring.

      else if(t<2400){
        split=smooth((t-900)/1500);
      }

      // Stage 3: detached rings orbit the center.

      else if(t<4300){
        split=1;
        rotation=smooth((t-2400)/1900)*Math.PI;
      }

      // Stage 4: rings return to their original geometry.

      else if(t<5900){

        const returning=smooth((t-4300)/1600);

        split=1-returning;

        rotation=Math.PI+returning*Math.PI;
      }

      // Stage 5: fully reassembled globe.

      else{
        split=0;
      }

      if(split<0.001){
        reset();
        return;
      }

      const transforms=groups.map((group,index)=>{

        const angle=
          Math.PI/4+
          index*Math.PI/2+
          rotation;

        const distance=198*split;

        const x=Math.cos(angle)*distance;
        const y=Math.sin(angle)*distance;

        const scale=1-.72*split;

        const spin=
          (index%2===0?1:-1)*
          45*split;

        const transformation=
          "translate("+
          (centerX+x)+" "+
          (centerY+y)+") "+
          "rotate("+spin+") "+
          "scale("+scale+") "+
          "translate("+
          (-centerX)+" "+
          (-centerY)+")";

        group.setAttribute(
          "transform",
          transformation
        );

        return transformation;
      });

      points.forEach((point,index)=>{

        const transformation=
          transforms[routes[index]%groups.length];

        if(transformation){
          point.setAttribute(
            "transform",
            transformation
          );
        }
      });
    }

    frame=requestAnimationFrame(animate);

    return ()=>{

      cancelAnimationFrame(frame);
      observer?.disconnect();

      

      window.removeEventListener(
        "resize",alignDevenProfile
      );

      container.replaceChildren();

  
    };

  },[scope]);

  return (
    <span
      className="td-deven-profile td-deven-live"
      aria-hidden="true"
    >
      <span
        ref={host}
        className="td-deven-wire"
      />
    </span>
  );
}

// ====================================================
// CLICKABLE AI PROFILE
// ====================================================

export function DevenProfileButton(){

  const [open,setOpen]=useState(false);

  const dialog=useRef(null);

  useEffect(()=>{

    if(open && dialog.current && !dialog.current.open){

      dialog.current.showModal();
    }

  },[open]);

  return (
    <>
      <button
        type="button"
        className="td-deven-profile-button"
        title="View Deven profile"
        aria-label="View Deven profile"
        onClick={()=>setOpen(true)}
      >
        <DevenGlobe/>
      </button>

      {open && createPortal(

        <dialog
          ref={dialog}
          className="td-deven-profile-viewer"
          aria-label="Deven profile"

          onCancel={event=>{
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }}

          onClose={event=>{
            event.stopPropagation();
            setOpen(false);
          }}
        >

          <button
            type="button"
            className="td-deven-profile-close"
            aria-label="Close profile"
            onClick={()=>setOpen(false)}
          >
            <X size={22}/>
          </button>

          <div className="td-deven-profile-preview">
            <DevenGlobe/>
          </div>

          <h2>Deven</h2>

          <p>TechDev AI Assistant</p>

        </dialog>,

        document.body
      )}
    </>
  );
}

// ====================================================
// REACTIVE DIGITAL VIDEO FACE
// ====================================================

export function DevenDigitalFace({sessionRef}){

  const canvas=useRef(null);
  const image=useRef(null);
  const host=useRef(null);

  useEffect(()=>{

    const element=canvas.current;

    if(!element)return;

    const ctx=element.getContext("2d");

    if(!ctx)return;

    const reduced=window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    let frame;
    let previous=0;
    let energy=0;
    let samples;
    let analyser;

    let audioContext;
    let audioSource;
    let fallbackAnalyser;
    let remoteStream;

    let speaking=false;

    // Use existing remote call audio.
    // Never request access to another microphone.

    function findAnalyser(){

      const session=sessionRef?.current;

      const meter=
        session?.speechMeter?.analyser ||
        session?.speechMeter?.analyzer ||
        session?.speechMeter;

      if(
        meter &&
        typeof meter.getByteTimeDomainData==="function"
      ){
        return meter;
      }

      const call=host.current?.closest(".td-mo-call");

      const audio=call?.querySelector("audio");

      const stream=audio?.srcObject;

      if(!stream?.getAudioTracks?.().length){
        return null;
      }

      if(stream!==remoteStream){

        audioSource?.disconnect();

        audioContext?.close().catch(()=>{});

        remoteStream=stream;

        try{

          const Context=
            window.AudioContext ||
            window.webkitAudioContext;

          if(!Context)return null;

          audioContext=new Context();

          audioSource=
            audioContext.createMediaStreamSource(stream);

          fallbackAnalyser=
            audioContext.createAnalyser();

          fallbackAnalyser.fftSize=512;

          audioSource.connect(fallbackAnalyser);

          audioContext.resume().catch(()=>{});

        }catch{

          fallbackAnalyser=null;
        }
      }

      return fallbackAnalyser;
    }

    function resumeAudio(){
      audioContext?.resume().catch(()=>{});
    }

    document.addEventListener(
      "pointerdown",
      resumeAudio
    );

    function draw(now){

      frame=requestAnimationFrame(draw);

      if(reduced.matches || document.hidden)return;

      if(now-previous<42)return;

      previous=now;

      const meter=findAnalyser();

      let volume=0;

      if(meter){

        if(analyser!==meter){

          analyser=meter;

          samples=new Uint8Array(
            meter.fftSize || 512
          );
        }

        analyser.getByteTimeDomainData(samples);

        let sum=0;

        for(const sample of samples){

          const value=(sample-128)/128;

          sum+=value*value;
        }

        volume=Math.min(
          1,
          Math.sqrt(sum/samples.length)*9
        );
      }

      energy=energy*.7+volume*.3;

      const active=energy>.055;

      if(active!==speaking){

        speaking=active;

        host.current?.setAttribute(
          "data-speaking",
          String(speaking)
        );
      }

      ctx.clearRect(0,0,320,320);

      // Subtle mouth-region movement based on speech.

      const portrait=image.current;

      if(
        speaking &&
        portrait?.complete &&
        portrait.naturalWidth &&
        portrait.naturalHeight
      ){

        const size=Math.min(
          portrait.naturalWidth,
          portrait.naturalHeight
        );

        const left=(portrait.naturalWidth-size)/2;
        const top=(portrait.naturalHeight-size)/2;

        ctx.save();

        ctx.beginPath();

        ctx.ellipse(
          152,226,
          39,15+energy*3,
          0,0,Math.PI*2
        );

        ctx.clip();

        ctx.drawImage(
          portrait,

          left+size*.30,
          top+size*.65,

          size*.36,
          size*.17,

          96,
          208-energy*3,

          115.2,
          54.4+energy*6
        );

        ctx.restore();
      }

      // Floating particles across the digital face.

      for(let i=0;i<46;i++){

        const phase=now*.001+i*2.399;

        const radius=
          70+
          (i%8)*10+
          energy*12;

        const x=
          160+
          Math.cos(phase)*radius;

        const y=
          160+
          Math.sin(phase)*radius;

        const size=
          1+(i%4)*.4+energy*2.6;

        const opacity=
          .12+
          energy*.62+
          Math.sin(phase)*.08;

        ctx.fillStyle=
          "rgba(100,225,255,"+
          Math.max(0,opacity)+
          ")";

        ctx.fillRect(x,y,size,size);
      }

      // Mouth pixels disperse while Deven speaks.

      if(speaking){

        for(let i=0;i<22;i++){

          const phase=
            now*.004+i*.55;

          const travel=
            ((now*.018+i*7)%40)*energy;

          const x=
            116+i*3.5+
            Math.cos(phase)*travel;

          const y=
            226+
            Math.sin(phase)*travel;

          ctx.fillStyle=
            "rgba(80,220,255,"+
            energy*.72+
            ")";

          ctx.fillRect(
            x,y,
            1.5+energy*2,
            1.5+energy*2
          );
        }
      }
    }

    frame=requestAnimationFrame(draw);

    return ()=>{

      cancelAnimationFrame(frame);

      document.removeEventListener(
        "pointerdown",
        resumeAudio
      );

      audioSource?.disconnect();

      audioContext?.close().catch(()=>{});
    };

  },[sessionRef]);

  return (

    <div
      ref={host}
      className="td-deven-digital-face"
      data-speaking="false"
    >

      <img
        ref={image}
        src={face}
        alt="Deven"
        draggable={false}
      />

      <canvas
        ref={canvas}
        width={320}
        height={320}
        aria-hidden="true"
      />

    </div>
  );
}
