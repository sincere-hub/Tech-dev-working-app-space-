import { Download } from 'lucide-react';
import { FileTypeIcon } from './FileTransferUi.jsx';
import {
  Component, lazy, Suspense, useEffect, useRef, useState,
} from 'react';
import { createPortal } from 'react-dom';
import { DocumentPreview } from './DocumentFileUi.jsx';
import './file-preview.css';

let pdfModule;

export function warmPdfPreview(name) {
  if (name && !/\.pdf$/i.test(name)) return Promise.resolve();

  return pdfModule ||= import('./PdfPages.jsx').catch(error => {
    pdfModule = null;
    throw error;
  });
}

const PdfPages = lazy(warmPdfPreview);

class PreviewBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed
      ? <p role="alert">The viewer could not load. Close and try again.</p>
      : this.props.children;
  }
}

function PreviewFileIdentity({ name }) {
  return (
    <div className="td-k-preview-identity">
      <FileTypeIcon name={name} />
      <strong title={name}>{name}</strong>
    </div>
  );
}

function CleanPreviewImage({ url, title, zoom }) {
  const stage = useRef(null);
  const [original, setOriginal] = useState(null);
  const [available, setAvailable] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;

    const measure = () => {
      const style = getComputedStyle(element);
      const px = key => parseFloat(style[key]) || 0;

      setAvailable({
        width: Math.max(
          1,
          element.clientWidth -
          px("paddingLeft") -
          px("paddingRight") - 2
        ),
        height: Math.max(
          1,
          element.clientHeight -
          px("paddingTop") -
          px("paddingBottom") - 2
        )
      });
    };

    measure();

    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(measure);

    observer?.observe(element);
    window.addEventListener("resize", measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const fit = original && available
    ? Math.min(
        1,
        available.width / original.width,
        available.height / original.height
      )
    : 0;

  const displayWidth = fit
    ? Math.max(
        1,
        Math.floor(original.width * fit * zoom / 100)
      )
    : null;

  return (
    <div
      ref={stage}
      className="td-k-file-stage td-k-clean-image-stage"
    >
      {failed ? (
        <p role="alert">
          The image could not be displayed.
          Download it to open the original.
        </p>
      ) : (
        <>
          {!displayWidth && (
            <p role="status">Loading image…</p>
          )}

          <img
            className="td-k-zoom-image"
            src={url}
            alt={title}
            decoding="async"
            draggable={false}
            style={{
              width: displayWidth
                ? displayWidth + "px"
                : "100%",
              visibility: displayWidth
                ? "visible"
                : "hidden"
            }}
            onLoad={event => setOriginal({
              width: event.currentTarget.naturalWidth,
              height: event.currentTarget.naturalHeight
            })}
            onError={() => setFailed(true)}
          />
        </>
      )}
    </div>
  );
}

export default function FilePreviewRouter({
  preview, onClose, onDownload, inline = false,
}) {
  const [expanded, setExpanded] = useState(false);
  const [inlineZoom, setInlineZoom] = useState(100);
  const inlinePanel = useRef(null);

  useEffect(() => {
    if (!inline || expanded || !inlinePanel.current) return;

    const panel = inlinePanel.current;

    const header = panel.closest('.app-shell')
      ?.querySelector('.topbar');

    const measure = () => {
      const top = Math.max(
        0,
        panel.getBoundingClientRect().top,
        header
          ? header.getBoundingClientRect().bottom + 12
          : 0
      );

      const height = Math.max(
        280,
        Math.floor(window.innerHeight - top - 14)
      );

      panel.style.setProperty(
        '--td-k-preview-height',
        height + 'px'
      );
    };

    measure();

    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(measure)
      : null;

    if (header) observer?.observe(header);

    window.addEventListener('resize', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [inline, expanded]);

  const close = inline && expanded
    ? () => setExpanded(false)
    : onClose;
  const dialog = useRef(null);
  const custom = [
    'pdf', 'unsupported', 'loading', 'error',
  ].includes(preview.kind);

  useEffect(() => {
    if (!custom || (inline && !expanded)) return;

    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    const node = dialog.current;

    if (!node.open) node.showModal();
    document.body.style.overflow = 'hidden';

    return () => {
      if (node.open) node.close();
      document.body.style.overflow = overflow;
      if (previous?.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [custom, inline, expanded]);

  if (inline && !expanded) {
    return (
      <section ref={inlinePanel} className="td-fast-preview td-k-inline-preview"
        aria-label={"Preview: " + preview.title}
      >
        <header>
          <PreviewFileIdentity name={preview.title} />

          <div className="td-k-preview-actions">
            <button
              type="button"
              disabled={preview.kind === 'loading'}
              onClick={onDownload}
            >
              <Download size={15} /> Download
            </button>

            {["pdf", "image", "text"].includes(preview.kind) && (
              <button
                type="button"
                onClick={() => setExpanded(true)}
              >
                Expand
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
            >
              Close
            </button>
          </div>
        </header>

        {["image", "text"].includes(preview.kind) && (
          <nav
            className="td-fast-controls"
            aria-label="File zoom"
          >
            <button
              type="button"
              aria-label="Zoom out 2 percent"
              disabled={inlineZoom <= 50}
              onClick={() =>
                setInlineZoom(value =>
                  Math.max(50, value - 2)
                )
              }
            >
              −
            </button>

            <output aria-label="Zoom percentage">
              {inlineZoom}%
            </output>

            <button
              type="button"
              aria-label="Zoom in 2 percent"
              disabled={inlineZoom >= 200}
              onClick={() =>
                setInlineZoom(value =>
                  Math.min(200, value + 2)
                )
              }
            >
              +
            </button>

            <button
              type="button"
              onClick={() => setInlineZoom(100)}
            >
              Fit
            </button>
          </nav>
        )}

        {preview.kind === 'loading' ? (
          <p role="status">Opening preview…</p>
        ) : preview.kind === 'error' ? (
          <p role="alert">{preview.error}</p>
        ) : preview.kind === 'pdf' ? (
          <PreviewBoundary>
            <Suspense fallback={
              <p role="status">Loading PDF viewer…</p>
            }>
              
    <PdfPages
      url={preview.url}
      bytes={preview.record?.metadata?.file_size}
      zoomStep={inline ? 0.02 : 0.25}
      showZoomLevel={inline}
    />
            </Suspense>
          </PreviewBoundary>
        ) : preview.kind === 'image' ? (
          <CleanPreviewImage
    key={preview.url}
    url={preview.url}
    title={preview.title}
    zoom={inlineZoom}
  />
        ) : preview.kind === 'text' ? (
          <div className="td-k-file-stage">
            <pre
    className="td-k-zoom-text"
    style={{
      "--td-k-text-size":
        (12 * inlineZoom / 100) + "px"
    }}
  >{preview.text}</pre>

            {preview.truncated && (
              <p>
                Preview truncated. Download to read the whole file.
              </p>
            )}
          </div>
        ) : (
          <div className="td-preview-unavailable">
            <h2>Preview unavailable</h2>
            <p>
              Download this file to open it in a compatible application.
            </p>
          </div>
        )}
      </section>
    );
  }

  if (!custom) {
    return <DocumentPreview
    preview={preview}
    onClose={close}
    zoomStep={inline ? 0.02 : 0.25}
    desktopPreview={inline}
    onDownload={onDownload}
  />;
  }

  return createPortal(
    <dialog
      ref={dialog}
      className={"td-fast-preview" + (inline ? " td-k-desktop-preview" : "")}
      aria-label={`Preview: ${preview.title}`}
      onCancel={event => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        {inline ? (
          <PreviewFileIdentity name={preview.title} />
        ) : (
          <strong title={preview.title}>
            {preview.title}
          </strong>
        )}

        {inline && (
          <button
            type="button"
            onClick={onDownload}
            disabled={preview.kind === 'loading'}
          >
            <Download size={16} /> Download
          </button>
        )}
        <button
          type="button"
          onClick={close}
          autoFocus
          aria-label="Close preview"
        >
          Close
        </button>
      </header>

      {preview.kind === 'loading' ? (
        <p role="status">Opening preview…</p>
      ) : preview.kind === 'error' ? (
        <p role="alert">{preview.error}</p>
      ) : preview.kind === 'pdf' ? (
        <PreviewBoundary>
          <Suspense fallback={<p role="status">Loading PDF viewer…</p>}>
            
    <PdfPages
      url={preview.url}
      bytes={preview.record?.metadata?.file_size}
      zoomStep={inline ? 0.02 : 0.25}
      showZoomLevel={inline}
    />
          </Suspense>
        </PreviewBoundary>
      ) : (
        <section className="td-preview-unavailable">
          <h2>Preview unavailable for this file type</h2>
          <p>Download it to open it in a compatible application.</p>
          <button type="button" onClick={onDownload}>
            Download file
          </button>
        </section>
      )}
    </dialog>,
    document.body
  );
}
