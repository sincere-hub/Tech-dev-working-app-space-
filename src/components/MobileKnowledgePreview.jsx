
import {
  Component, lazy, Suspense, useEffect, useRef, useState
} from 'react';

import { Download, Maximize2, X } from 'lucide-react';
import { FileTypeIcon } from './FileTransferUi.jsx';
import { warmPdfPreview } from './FilePreviewRouter.jsx';

const PdfPages = lazy(warmPdfPreview);

class Boundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed
      ? <p role="alert">
          Preview unavailable. Download the original file.
        </p>
      : this.props.children;
  }
}

function MobileImage({ url, title, zoom }) {
  const ref = useRef(null);
  const [natural, setNatural] = useState(null);
  const [size, setSize] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = ref.current;

    const measure = () => setSize({
      width: Math.max(1,node.clientWidth-26),
      height: Math.max(1,node.clientHeight-26)
    });

    measure();

    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(measure)
      : null;

    observer?.observe(node);
    window.addEventListener("resize", measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize",measure);
    };
  }, []);

  const width = natural && size
    ? Math.floor(
        natural.width *
        Math.min(
          1,
          size.width/natural.width,
          size.height/natural.height
        ) * zoom/100
      )
    : 0;

  return (
    <div className="td-k-mobile-stage" ref={ref}>
      {failed ? (
        <p role="alert">
          Image could not be displayed. Download the original.
        </p>
      ) : (
        <img
          alt={title}
          src={url}
          decoding="async"
          draggable={false}
          style={{
            width:Math.max(1,width),
            height:"auto",
            visibility:width?"visible":"hidden"
          }}
          onLoad={e=>setNatural({
            width:e.currentTarget.naturalWidth,
            height:e.currentTarget.naturalHeight
          })}
          onError={()=>setFailed(true)}
        />
      )}
    </div>
  );
}

export default function MobileKnowledgePreview({
  preview,onDownload,onClose
}) {
  const [zoom,setZoom] = useState(100);
  const [full,setFull] = useState(false);
  const dialog = useRef(null);
  const card = useRef(null);

  useEffect(() => {
    card.current?.scrollIntoView({
      block:"start",
      behavior:"auto"
    });
  }, []);

  useEffect(() => {
    const node = dialog.current;

    if (!full) {
      if (!node.open) node.show();
      return;
    }

    const overflow = document.body.style.overflow;

    if (node.open) node.close();

    node.showModal();
    document.body.style.overflow = "hidden";

    return () => {
      if(node.open) node.close();
      document.body.style.overflow = overflow;
    };
  }, [full]);

  const canExpand = ["image","pdf","text"].includes(preview.kind);

  const content = (
    <section ref={card}
      className="td-k-mobile-preview td-fast-preview"
      aria-label={"Preview "+preview.title}>

      <header>
        <div className="td-k-mobile-file-title">
          <FileTypeIcon name={preview.title}/>
          <strong>{preview.title}</strong>
        </div>

        <div className="td-k-mobile-preview-actions">
          <button type="button"
            disabled={preview.kind==="loading"}
            onClick={onDownload}>
            <Download size={15}/> Download
          </button>

          <button type="button"
            aria-label="Close preview"
            onClick={full ? ()=>setFull(false) : onClose}>
            <X size={17}/>
          </button>
        </div>
      </header>

      {preview.kind==="loading"
        ? <p role="status">Opening preview…</p>

        : preview.kind==="error"
        ? <p role="alert">{preview.error}</p>

        : preview.kind==="pdf"
        ? (
          <Boundary>
            <Suspense fallback={<p>Loading PDF…</p>}>
              <PdfPages
                url={preview.url}
                bytes={preview.record?.metadata?.file_size}
                zoomStep={0.02}
                showZoomLevel
                highQuality={false}
                mobileFit
              />
            </Suspense>
          </Boundary>
        )

        : preview.kind==="image"
        ? (
          <MobileImage
            key={preview.url}
            url={preview.url}
            title={preview.title}
            zoom={zoom}
          />
        )

        : preview.kind==="text"
        ? (
          <div className="td-k-mobile-stage">
            <pre style={{fontSize:12*zoom/100}}>
              {preview.text}
            </pre>
            {preview.truncated &&
              <p>Preview truncated. Download to read all of it.</p>}
          </div>
        )

        : <p>
            Preview unavailable for this format.
            Download to open the original.
          </p>
      }

      {["image","text"].includes(preview.kind) && (
        <nav className="td-fast-controls" aria-label="Zoom">
          <button type="button"
            onClick={()=>setZoom(v=>Math.max(50,v-2))}
            disabled={zoom<=50}>−</button>

          <output>{zoom}%</output>

          <button type="button"
            onClick={()=>setZoom(v=>Math.min(200,v+2))}
            disabled={zoom>=200}>+</button>

          <button type="button"
            onClick={()=>setZoom(100)}>Fit</button>
        </nav>
      )}

      {canExpand && (
        <footer>
          <button type="button"
            onClick={()=>setFull(v=>!v)}>
            <Maximize2 size={15}/>
            {full?"Restore preview":"View full screen"}
          </button>
        </footer>
      )}
    </section>
  );

  return (
    <dialog open ref={dialog}
      className={
        "td-k-mobile-inline-dialog" +
        (full ? " td-k-mobile-dialog" : "")
      }
      onCancel={e=>{
        e.preventDefault();
        setFull(false);
      }}>
      {content}
    </dialog>
  );
}
