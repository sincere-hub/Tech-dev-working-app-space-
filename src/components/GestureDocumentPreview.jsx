import { documentDisplayName } from '../lib/documentDisplayName.js';

import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react';

import {
  Download,
  Maximize2,
  Minimize2,
  X
} from 'lucide-react';

import {FileTypeIcon} from './FileTransferUi.jsx';
import GestureViewport from './GestureViewport.jsx';

let pdfModule;

export function warmPdfPreview(name) {
  if(name&&!/\.pdf$/i.test(name)) {
    return Promise.resolve();
  }

  return pdfModule ||= import('./GesturePdfPage.jsx')
    .catch(error=>{
      pdfModule=null;
      throw error;
    });
}

const Pdf=lazy(warmPdfPreview);

class Boundary extends Component {
  state={failed:false};

  static getDerivedStateFromError(){
    return {failed:true};
  }

  render(){
    return this.state.failed
      ? <p role="alert" className="td-gesture-message">
          The viewer could not load.
          Download the original file.
        </p>
      : this.props.children;
  }
}

function ImagePreview({preview}) {
  const [natural,setNatural]=useState(null);
  const [failed,setFailed]=useState(false);

  return (
    <GestureViewport
      natural={
        natural||{w:1,h:1,noUpscale:true}
      }
      status={
        failed
          ? 'Could not load the image.'
          : !natural
            ? 'Loading image…'
            : null
      }
    >
      {()=>(
        <img
          src={preview.url}
          alt={preview.title}
          decoding="async" loading="eager" fetchPriority="high"
          draggable={false}
          style={{
            visibility:natural&&!failed
              ? 'visible'
              : 'hidden'
          }}
          onLoad={e=>setNatural({
            w:e.currentTarget.naturalWidth,
            h:e.currentTarget.naturalHeight,
            noUpscale:true
          })}
          onError={()=>setFailed(true)}
        />
      )}
    </GestureViewport>
  );
}

function TextPreview({preview}) {
  const [height,setHeight]=useState(1);
  const [element,setElement]=useState(null);

  useEffect(()=>{
    if(!element)return;

    const measure=()=>setHeight(
      Math.max(1,element.scrollHeight)
    );

    measure();

    const watcher=
      typeof ResizeObserver!=='undefined'
        ? new ResizeObserver(measure)
        : null;

    watcher?.observe(element);

    return ()=>watcher?.disconnect();
  },[element]);

  return (
    <GestureViewport
      textMode
      natural={{w:1,h:height}}
    >
      {()=>(
        <pre ref={setElement}>
          {preview.text}
          {preview.truncated
            ? '\n\nPreview truncated. Download the full document.'
            : ''}
        </pre>
      )}
    </GestureViewport>
  );
}

export default function GestureDocumentPreview({
    
  preview:incomingPreview,onClose,onDownload,inline=false

  }) {

  const preview=incomingPreview?.record?.title?.trim()
    ? {
        ...incomingPreview,
        title:documentDisplayName(incomingPreview.record)
      }
    : incomingPreview;

  const [expanded,setExpanded]=useState(false);

  const dialog=useRef(null);
  const modal=!inline||expanded;

  useLayoutEffect(()=>{
    const node=dialog.current;

    if(!modal) {
      if(!node.open)node.show();

      const topbar=node.closest('.app-shell')
        ?.querySelector('.topbar');

      const measure=()=>{
        const top=Math.max(
          0,
          node.getBoundingClientRect().top,
          topbar?.getBoundingClientRect().bottom||0
        );

        node.style.setProperty(
          '--gesture-height',
          Math.max(
            300,
            Math.floor(window.innerHeight-top-12)
          )+'px'
        );
      };

      measure();

      const observer=
        typeof ResizeObserver!=='undefined'
          ? new ResizeObserver(measure)
          : null;

      if(topbar)observer?.observe(topbar);

      window.addEventListener('resize',measure);

      return ()=>{
        observer?.disconnect();
        window.removeEventListener('resize',measure);
      };
    }

    const focused=document.activeElement;
    const overflow=document.body.style.overflow;

    if(node.open)node.close();

    node.showModal();

    document.body.style.overflow='hidden';

    return ()=>{
      if(node.open)node.close();

      document.body.style.overflow=overflow;

      if(
        focused?.isConnected &&
        !node.contains(focused)
      ) {
        focused.focus({preventScroll:true});
      }
    };
  },[modal]);

  return (
    <dialog
      open
      ref={dialog}
      className={
        'td-gesture-viewer '+
        (modal?'td-gesture-modal':'td-gesture-inline')
      }
      aria-label={'Preview: '+preview.title}
      onCancel={e=>{
        e.preventDefault();

        if(inline&&expanded) {
          setExpanded(false);
        } else {
          onClose();
        }
      }}
    >
      <header className="td-gesture-header">

        <div className="td-gesture-identity">
          <FileTypeIcon name={preview.title}/>
          <strong>{preview.title}</strong>
        </div>

        <div className="td-gesture-actions">

          <button
            type="button"
            onClick={onDownload}
            disabled={preview.kind==='loading'}
          >
            <Download size={16}/> Download
          </button>

          {inline&&(
            <button
              type="button"
              onClick={()=>setExpanded(v=>!v)}
              aria-label={
                expanded?'Restore preview':'Full screen'
              }
            >
              {expanded
                ? <Minimize2 size={16}/>
                : <Maximize2 size={16}/>}
              {expanded?'Restore':'Full screen'}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
          >
            <X size={19}/>
          </button>

        </div>
      </header>

      <Boundary key={preview.requestId||preview.title}>

        {preview.kind==='loading'
          ? <p className="td-gesture-message" role="status">
              Opening preview…
            </p>

          : preview.kind==='error'
          ? <p className="td-gesture-message" role="alert">
              {preview.error}
            </p>

          : preview.kind==='pdf'
          ? (
            <Suspense fallback={
              <p className="td-gesture-message" role="status">
                Loading PDF viewer…
              </p>
            }>
              <Pdf
                url={preview.url}
                bytes={preview.record?.metadata?.file_size}
                desktop={inline}
              />
            </Suspense>
          )

          : preview.kind==='image'
          ? <ImagePreview key={preview.url} preview={preview}/>

          : preview.kind==='text'
          ? <TextPreview preview={preview}/>

          : <p className="td-gesture-message">
              Preview is unavailable for this format.
              Download the file to open it in a compatible application.
            </p>
        }

      </Boundary>

      {['pdf','image','text'].includes(preview.kind)&&(
        <footer className="td-gesture-hint">
          {inline
            ? 'Scroll to zoom · Drag to move'
            : 'Pinch to zoom · Drag with one finger'}
        </footer>
      )}

    </dialog>
  );
}
