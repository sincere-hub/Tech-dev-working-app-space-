
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react';

const PAD = 14;

const clamp = (value,min,max) =>
  Math.min(max,Math.max(min,value));

const center = (a,b) => ({
  x:(a.x+b.x)/2,
  y:(a.y+b.y)/2
});

const distance = (a,b) =>
  Math.hypot(a.x-b.x,a.y-b.y);

export default function GestureViewport({
  natural,
  textMode=false,
  children,
  controls,
  status
}) {
  const stage = useRef(null);
  const layer = useRef(null);
  const points = useRef(new Map());
  const geometry = useRef(null);
  const view = useRef({zoom:1,x:0,y:0});
  const settle = useRef(null);
  const frame = useRef(null);
  // TD_TOUCH_FRAME_V1
  const touchFrame=useRef(null);
  const touchSample=useRef(null);
  const bounds = useRef(null);
  const labelTime = useRef(-Infinity);
  const activity = useRef({fingers:0,until:0});
  function label(force=false){
    if(!force&&touchSample.current?.length&&activity.current.fingers)
      return;
    const t=performance.now();

    if(!force&&t-labelTime.current<100)return;

    labelTime.current=t;

    const value=Math.round(view.current.zoom*100)+'%';

    if(readout.current&&readout.current.textContent!==value)
      readout.current.textContent=value;
  }

  function paint(){
    frame.current=null;

    const {x,y,zoom}=view.current;

    layer.current?.style.setProperty('transform',
      'translate3d('+x+'px,'+y+'px,0) scale('+zoom+')',
      'important');

    label();
  }

  function sharpen(){
    settle.current=null;

    if(activity.current.fingers)return;

    const remaining=activity.current.until-performance.now();

    if(remaining>0){
      settle.current=setTimeout(sharpen,remaining+16);
      return;
    }
    label(true);
    setRasterZoom(view.current.zoom);
  }

  function moving(){
    activity.current.until=performance.now()+350;

    if(activity.current.fingers){
      clearTimeout(settle.current);
      settle.current=null;
    }else if(settle.current===null){
      settle.current=setTimeout(sharpen,366);
    }
  }
  const readout = useRef(null);

  const [space,setSpace] = useState({w:0,h:0});
  const [rasterZoom,setRasterZoom] = useState(1);

  const fit = textMode ? 1 : Math.min(
    Math.max(1,space.w-2*PAD)/Math.max(1,natural.w),
    Math.max(1,space.h-2*PAD)/Math.max(1,natural.h),
    natural.noUpscale ? 1 : Infinity
  );

  const w = Math.max(
    1,
    textMode
      ? Math.min(860,space.w-2*PAD)
      : natural.w*fit
  );

  const h = Math.max(
    1,
    textMode ? natural.h : natural.h*fit
  );

  // Browser geometry safety, without a fixed 200% zoom ceiling.

  function safeZoom(value,g) {
    const bound = Math.max(
      1,
      10000000/Math.max(g.w,g.h)
    );

    return clamp(
      Number.isFinite(value) ? value : bound,
      0.1,
      bound
    );
  }

  function panAxis(pos,size,viewport) {
    return size <= viewport-2*PAD
      ? (viewport-size)/2
      : clamp(pos,viewport-PAD-size,PAD);
  }

  function commit(next,now=false,inFrame=false) {
    const g = geometry.current;

    if (!g) return;

    const zoom = safeZoom(next.zoom,g);

    const x = panAxis(next.x,g.w*zoom,g.vw);
    const y = panAxis(next.y,g.h*zoom,g.vh);

    const changed = zoom !== view.current.zoom;

    view.current = {zoom,x,y};

    if(now){
      if(frame.current!==null)
        cancelAnimationFrame(frame.current);

      paint();
      label(true);

      if(activity.current.fingers||
         performance.now()<activity.current.until)
        moving();
      else setRasterZoom(zoom);

    }else if(inFrame){
      if(frame.current!==null)
        cancelAnimationFrame(frame.current);

      paint();

    }else{
      if(frame.current===null)
        frame.current=requestAnimationFrame(paint);

      if(changed)moving();
    }
  }

  function reset() {
    const g=geometry.current;

    if (g) {
      commit({
        zoom:1,
        x:(g.vw-g.w)/2,
        y:g.h<=g.vh-2*PAD
          ? (g.vh-g.h)/2
          : PAD
      },true);
    }
  }

  function zoomAt(value,from,to=from,inFrame=false) {
    const g=geometry.current;

    if(!g) return;

    const old=view.current;
    const zoom=safeZoom(value,g);
    const ratio=zoom/old.zoom;

    commit({
      zoom,
      x:to.x-(from.x-old.x)*ratio,
      y:to.y-(from.y-old.y)*ratio
    },false,inFrame);
  }

  // Measure the actual available preview space.

  useLayoutEffect(()=>{
    const el=stage.current;

    const measure=()=>{
      bounds.current=null;
      setSpace(previous=>{
      const next={
        w:el.clientWidth,
        h:el.clientHeight
      };

      return next.w===previous.w &&
        next.h===previous.h
          ? previous
          : next;
      });
    };

    measure();

    const observer=
      typeof ResizeObserver!=='undefined'
        ? new ResizeObserver(measure)
        : null;

    observer?.observe(el);
    window.addEventListener('resize',measure);

    return ()=>{
      observer?.disconnect();
      window.removeEventListener('resize',measure);
    };
  },[]);

  useLayoutEffect(()=>{
    if(!space.w||!space.h) return;

    const old=geometry.current;
    const v=view.current;

    const next={
      w,h,
      vw:space.w,
      vh:space.h
    };

    geometry.current=next;

    if(!old||v.zoom===1) {
      reset();
    } else {
      const u=(old.vw/2-v.x)/(old.w*v.zoom);
      const t=(old.vh/2-v.y)/(old.h*v.zoom);

      commit({
        zoom:v.zoom,
        x:next.vw/2-u*next.w*v.zoom,
        y:next.vh/2-t*next.h*v.zoom
      },true);
    }
  },[space.w,space.h,w,h]);

  // Mouse wheel and laptop touchpad zoom.

  useEffect(()=>{
    const el=stage.current;

    const wheel=e=>{
      if(!geometry.current) return;

      e.preventDefault();

      if(performance.now()>=activity.current.until)
        bounds.current=null;

      moving();

      const p=point(e);

      const delta=(e.deltaY||e.deltaX)*(
        e.deltaMode===1
          ? 16
          : e.deltaMode===2
            ? geometry.current.vh
            : 1
      );

      zoomAt(
        view.current.zoom *
        Math.exp(clamp(-delta*.0018,-1,1)),
        p
      );
    };

    el.addEventListener(
      'wheel',
      wheel,
      {passive:false}
    );

    const invalidate=()=>{bounds.current=null;};

    window.addEventListener('scroll',invalidate,true);

    return ()=>{
      el.removeEventListener('wheel',wheel);
      window.removeEventListener('scroll',invalidate,true);

      clearTimeout(settle.current);
      settle.current=null;

      if(frame.current!==null)
        cancelAnimationFrame(frame.current);

      frame.current=null;

      if(touchFrame.current!==null)
        cancelAnimationFrame(touchFrame.current);

      touchFrame.current=null;
    };
  },[]);

  function point(e) {
    const r=bounds.current ||= stage.current.getBoundingClientRect();

    return {
      x:e.clientX-r.left,
      y:e.clientY-r.top
    };
  }

  function touchPaint(){

    touchFrame.current=null;

    const before=touchSample.current;
    const after=[...points.current.values()];

    if(!before||before.length!==after.length||!after.length)
      return;

    touchSample.current=after;

    if(after.length===2){

      const d=distance(before[0],before[1]);

      if(d>0){

        zoomAt(
          view.current.zoom*
            distance(after[0],after[1])/d,
          center(...before),
          center(...after),
          true
        );
      }

    }else{

      const current=view.current;

      commit({
        zoom:current.zoom,
        x:current.x+after[0].x-before[0].x,
        y:current.y+after[0].y-before[0].y
      },false,true);
    }
  }

  function flushTouch(){

    if(touchFrame.current===null)return;

    cancelAnimationFrame(touchFrame.current);

    touchPaint();
  }

  function down(e) {
    if(
      (e.pointerType==='mouse'&&e.button!==0) ||
      points.current.size>=2
    ) return;

    e.preventDefault();

    if(e.pointerType==='mouse')stage.current.focus({preventScroll:true});

    flushTouch();

    if(!points.current.size)bounds.current=null;

    points.current.set(e.pointerId,point(e));

    if(e.pointerType!=='mouse'||touchSample.current){
      touchSample.current=[...points.current.values()];
    }

    activity.current.fingers=points.current.size;

    moving();

    stage.current.dataset.dragging='true';

    try {
      stage.current.setPointerCapture(e.pointerId);
    } catch {}
  }

  function move(e) {
    const map=points.current;

    if(!map.has(e.pointerId)) return;

    e.preventDefault();

    if(touchSample.current){

      map.set(e.pointerId,point(e));

      if(touchFrame.current===null)
        touchFrame.current=requestAnimationFrame(touchPaint);

      return;
    }

    const before=[...map.values()];
    const previous=map.get(e.pointerId);
    const next=point(e);

    map.set(e.pointerId,next);

    moving();

    const after=[...map.values()];

    if(after.length===2) {
      const d=distance(before[0],before[1]);

      if(d>0) {
        zoomAt(
          view.current.zoom *
          distance(after[0],after[1])/d,
          center(...before),
          center(...after)
        );
      }
    } else {
      const v=view.current;

      commit({
        zoom:v.zoom,
        x:v.x+next.x-previous.x,
        y:v.y+next.y-previous.y
      });
    }
  }

  function up(e) {

    if(!points.current.has(e.pointerId))return;

    flushTouch();

    points.current.delete(e.pointerId);

    if(touchSample.current){

      touchSample.current=points.current.size
        ?[...points.current.values()]
        :null;
    }

    activity.current.fingers=points.current.size;

    moving();

    if(!points.current.size&&stage.current) {
      delete stage.current.dataset.dragging;
      bounds.current=null;
      label(true);
    }
  }

  // Keyboard accessibility, without visible +/- buttons.

  function keyboard(e) {
    const g=geometry.current;

    if(!g) return;

    const v=view.current;
    const p={x:g.vw/2,y:g.vh/2};

    if(e.key==='+'||e.key==='=') {
      zoomAt(v.zoom*1.15,p);
    } else if(e.key==='-') {
      zoomAt(v.zoom/1.15,p);
    } else if(e.key==='Home') {
      reset();
    } else if(e.key==='ArrowLeft') {
      commit({...v,x:v.x+45});
    } else if(e.key==='ArrowRight') {
      commit({...v,x:v.x-45});
    } else if(e.key==='ArrowUp') {
      commit({...v,y:v.y+45});
    } else if(e.key==='ArrowDown') {
      commit({...v,y:v.y-45});
    } else {
      return;
    }

    e.preventDefault();
  }

  return (
    <div className="td-gesture-area">

      <div
        className="td-gesture-stage"
        ref={stage}
        tabIndex={0}
        aria-label="Document. Pinch or scroll to zoom, drag to move. Keyboard: plus, minus, arrows, Home to fit."
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onKeyDown={keyboard}
      >
        <div
          ref={layer}
          className="td-gesture-layer"
          style={{width:w,height:h}}
        >
          {space.w>0 &&
            space.h>0 &&
            children({
              width:w,
              height:h,
              zoom:rasterZoom,activity
            })
          }

          
        </div>

        {status && (
          <div className="td-gesture-status" role="status">
            {status}
          </div>
        )}
      </div>

      <div className="td-gesture-toolbar">

        {controls && (
          <div className="td-gesture-pages">
            {controls}
          </div>
        )}

        <div className="td-gesture-fit">
          <output
            ref={readout}
            aria-label="Zoom percentage"
            aria-live="off"
          >
            100%
          </output>

          <button type="button" onClick={reset}>
            Fit page
          </button>
        </div>

      </div>
    </div>
  );
}
