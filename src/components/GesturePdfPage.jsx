
import {useEffect,useState,useRef} from 'react';
import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import GestureViewport from './GestureViewport.jsx';

GlobalWorkerOptions.workerSrc=workerUrl;

/* TD_MOBILE_FIRST_PAINT_V1 */

function Raster({sheet,width,height,zoom,desktop,activity}){

  const host=useRef(null);

  const [ready,setReady]=useState(false);
  const [sharp,setSharp]=useState(false);
  const [error,setError]=useState('');

  const high=desktop||sharp;

  const base=sheet.getViewport({scale:1});

  const lowMemory=Number(navigator.deviceMemory||8)<=4;

  // Fast first render, followed by original display quality.

  const budget=desktop
    ?(lowMemory?4000000:8000000)
    :high?3500000:550000;

  const density=desktop
    ?Math.min(3,Math.max(2.2,devicePixelRatio||1))
    :high?Math.min(2,devicePixelRatio||1):1;

  const level=high
    ?Math.SQRT2**Math.ceil(
      Math.log(Math.max(1,zoom))/Math.log(Math.SQRT2)
    )
    :1;

  const scale=Math.min(
    width/base.width*level*density,
    Math.sqrt(budget/(base.width*base.height)),
    8192/base.width,
    8192/base.height
  );

  const rw=Math.max(1,Math.floor(base.width*scale));
  const rh=Math.max(1,Math.floor(base.height*scale));

  // Sharpen only after the phone becomes idle.

  useEffect(()=>{

    if(!ready||desktop||sharp)return;

    let timer;

    function refine(){

      const input=activity?.current;

      if(input&&(
        input.fingers||
        performance.now()<input.until
      )){
        timer=setTimeout(refine,120);
      }else{
        setSharp(true);
      }
    }

    timer=setTimeout(refine,450);

    return ()=>clearTimeout(timer);

  },[ready,desktop,sharp,activity]);

  useEffect(()=>{

    let active=true;
    let job;
    let retry;
    let installed=false;

    const buffer=document.createElement('canvas');

    buffer.width=rw;
    buffer.height=rh;

    setError('');

    async function draw(){

      try{

        const viewport=sheet.getViewport({scale:1});

        job=sheet.render({
          canvasContext:buffer.getContext('2d'),
          viewport,
          background:'rgb(255,255,255)',
          transform:[
            rw/viewport.width,
            0,
            0,
            rh/viewport.height,
            0,
            0
          ]
        });

        job.onContinue=resume=>{

          const next=()=>{

            if(!active)return;

            const input=activity?.current;

            const hasPreview=
              !!host.current?.firstElementChild;

            if(hasPreview&&input&&(
              input.fingers||
              performance.now()<input.until
            )){
              retry=setTimeout(next,64);
            }else{
              resume();
            }
          };

          next();
        };

        await job.promise;

        if(!active||!host.current)return;

        const old=host.current.firstElementChild;

        buffer.setAttribute('role','img');
        buffer.setAttribute('aria-label','PDF page');

        // Replace the existing canvas.
        // Never append a second document underneath it.

        host.current.replaceChildren(buffer);

        installed=true;

        if(old){
          old.width=0;
          old.height=0;
        }

        setReady(true);

      }catch(e){

        if(
          active&&
          e.name!=='RenderingCancelledException'&&
          !host.current?.firstElementChild
        ){
          setError(
            'Could not render this page. Try opening the file again.'
          );
        }

      }finally{

        clearTimeout(retry);

        if(!installed){
          buffer.width=0;
          buffer.height=0;
        }
      }
    }

    draw();

    return ()=>{
      active=false;
      clearTimeout(retry);
      job?.cancel();
    };

  },[sheet,rw,rh,activity]);

  useEffect(()=>{

    const element=host.current;

    return ()=>{

      const old=element?.firstElementChild;

      if(old){
        old.remove();
        old.width=0;
        old.height=0;
      }
    };

  },[]);

  return <>

    {error
      ?<p className="td-gesture-raster-status" role="alert">
        {error}
      </p>
      :!ready
        ?<p className="td-gesture-raster-status" role="status">
          Rendering page…
        </p>
        :null}

    <div ref={host} className="td-gesture-raster"/>

  </>;
}
export default function GesturePdfPage({
  url,bytes,desktop
}) {
  const [pdf,setPdf]=useState(null);
  const [page,setPage]=useState(1);
  const [entry,setEntry]=useState(null);
  const [error,setError]=useState('');

  useEffect(()=>{
    let active=true;

    setPdf(null);
    setEntry(null);
    setPage(1);
    setError('');

    const asset=name=>new URL(
      import.meta.env.BASE_URL+'td-pdf/'+name+'/',
      window.location.origin
    ).href;

    const large=Number(bytes)>2097152;

    const task=getDocument({
      url,
      isEvalSupported:false,
      disableAutoFetch:large,
      disableStream:false,
      disableRange:!desktop&&Number(bytes)>0&&Number(bytes)<=4194304,
      rangeChunkSize:large?524288:262144,
      standardFontDataUrl:asset('standard_fonts'),
      cMapUrl:asset('cmaps'),
      cMapPacked:true,
      wasmUrl:asset('wasm'),
      iccUrl:asset('iccs')
    });

    task.promise.then(value=>{
      if(active)setPdf(value);
    }).catch(()=>{
      if(active) {
        setError(
          'Could not open this PDF. Download the original or try again.'
        );
      }
    });

    return ()=>{
      active=false;
      task.destroy().catch(()=>{});
    };
  },[url,bytes]);

  useEffect(()=>{
    if(!pdf)return;

    let active=true;

    setEntry(null);
    setError('');

    pdf.getPage(page).then(value=>{
      if(active)setEntry({
        number:page,
        sheet:value
      });
    }).catch(()=>{
      if(active)setError('Could not open this page.');
    });

    return ()=>{active=false;};
  },[pdf,page]);

  const sheet=
    entry?.number===page
      ? entry.sheet
      : null;

  if(!sheet) {
    return (
      <div
        className="td-gesture-message"
        role={error?'alert':'status'}
      >
        {error||'Loading PDF page…'}
      </div>
    );
  }

  const base=sheet.getViewport({scale:1});

  return (
    <GestureViewport
      key={page}
      natural={{w:base.width,h:base.height}}
      controls={
        <>
          <button
            type="button"
            disabled={page<=1}
            onClick={()=>setPage(p=>p-1)}
          >
            Previous
          </button>

          <span>Page {page} of {pdf.numPages}</span>

          <button
            type="button"
            disabled={page>=pdf.numPages}
            onClick={()=>setPage(p=>p+1)}
          >
            Next
          </button>
        </>
      }
    >
      {({width,height,zoom,activity})=>(
        <Raster
          sheet={sheet}
          width={width}
          height={height}
          zoom={zoom}
          desktop={desktop}
          activity={activity}
        />
      )}
    </GestureViewport>
  );
}
