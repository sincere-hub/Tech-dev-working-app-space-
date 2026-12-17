import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export default function PdfPages({ url, bytes, zoomStep = 0.25, showZoomLevel = false, highQuality = showZoomLevel, mobileFit = false }) {
  const canvas = useRef(null);
  const container = useRef(null);
  const lastRender = useRef(Promise.resolve());

  const [pdf, setPdf] = useState(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [mobileHeight, setMobileHeight] = useState(0);
  const [height, setHeight] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    setPdf(null);
    setPage(1);
    setError('');
    setLoading(true);

    const task = getDocument({
        url,
        isEvalSupported: false,
        disableAutoFetch: Number(bytes) > 2097152,
        disableStream: Number(bytes) > 2097152,
        rangeChunkSize: 262144,
        standardFontDataUrl: new URL(
          import.meta.env.BASE_URL + 'td-pdf/standard_fonts/',
          window.location.origin
        ).href,
        cMapUrl: new URL(
          import.meta.env.BASE_URL + 'td-pdf/cmaps/',
          window.location.origin
        ).href,
        cMapPacked: true,
        wasmUrl: new URL(
          import.meta.env.BASE_URL + 'td-pdf/wasm/',
          window.location.origin
        ).href,
        iccUrl: new URL(
          import.meta.env.BASE_URL + 'td-pdf/iccs/',
          window.location.origin
        ).href,
      });

    task.promise
      .then(value => {
        if (active) setPdf(value);
      })
      .catch(() => {
        if (!active) return;
        setError('Could not preview this PDF. Close and try again.');
        setLoading(false);
      });

    return () => {
      active = false;
      task.destroy().catch(() => {});
    };
  }, [url, bytes]);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
        if (mobileFit) {
          setWidth(Math.max(1, Math.floor(entry.contentRect.width - 2)));
          setMobileHeight(Math.max(1, Math.floor(entry.contentRect.height - 2)));
          return;
        }
        const next = highQuality
          ? Math.max(
              1,
              Math.floor(entry.contentRect.width - 2)
            )
          : Math.max(
              200,
              Math.floor(entry.contentRect.width - 32)
            );

        if (highQuality) {
          setHeight(
            Math.max(
              1,
              Math.floor(entry.contentRect.height - 2)
            )
          );
        }
        setWidth(previous =>
          Math.abs(previous - next) > 2 ? next : previous
        );
      });

    observer.observe(container.current);
    return () => observer.disconnect();
  }, [highQuality, mobileFit]);

  useEffect(() => {
    if ((mobileFit && !mobileHeight) || !pdf || !width || (highQuality && !height)) return;

    let active = true;
    let render;
    const previous = lastRender.current;

    setLoading(true);
    setError('');

    const job = (async () => {
      if (highQuality) {
        await new Promise(
          resolve => setTimeout(resolve, 75)
        );

        if (!active) return;
      }

      await previous.catch(() => {});
      if (!active) return;

      const sheet = await pdf.getPage(page);
      if (!active) return;

      const base = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({
        scale: mobileFit ? Math.min(width / base.width, mobileHeight / base.height, 1.5) * zoom : (
          highQuality
            ? Math.min(
                width / base.width,
                height / base.height,
                1.5
              )
            : Math.min(width / base.width, 1.5)
        ) * zoom,
      });

      const dpr = window.devicePixelRatio || 1;

      const lowMemory =
        Number(navigator.deviceMemory || 8) <= 4;

      const pixelBudget = highQuality
        ? (lowMemory ? 6000000 : 10000000)
        : 4000000;

      const requestedRatio = highQuality
        ? Math.min(3, Math.max(2.5, dpr))
        : Math.min(dpr, 1.5);

      const ratio = Math.min(
        requestedRatio,
        Math.sqrt(
          pixelBudget /
          (viewport.width * viewport.height)
        ),
        8192 / viewport.width,
        8192 / viewport.height
      );

      const element = canvas.current;
      element.width = Math.ceil(viewport.width * ratio);
      element.height = Math.ceil(viewport.height * ratio);
      element.style.width = `${viewport.width}px`;
      element.style.height = `${viewport.height}px`;

      render = sheet.render({
        canvasContext: element.getContext('2d'),
        viewport,
        background: 'rgb(255,255,255)',
        transform: [
          element.width / viewport.width,
          0,
          0,
          element.height / viewport.height,
          0,
          0
        ],
      });

      await render.promise;
    })();

    lastRender.current = job.catch(() => {});

    job.catch(failure => {
      if (
        active &&
        failure.name !== 'RenderingCancelledException'
      ) {
        setError('Could not render this PDF page.');
      }
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      render?.cancel();
    };
  }, [pdf, page, width, height, zoom, highQuality, mobileFit, mobileHeight]);

  return (
    <>
      <nav className="td-fast-controls" aria-label="PDF controls">
        <button
          type="button"
          disabled={!pdf || page === 1}
          onClick={() => setPage(value => value - 1)}
        >
          Previous
        </button>

        <span>Page {page} / {pdf?.numPages || '…'}</span>

        <button
          type="button"
          disabled={!pdf || page === pdf.numPages}
          onClick={() => setPage(value => value + 1)}
        >
          Next
        </button>

        <button
          type="button"
          disabled={zoom <= 0.5}
          onClick={() =>
            setZoom(value => Math.max(0.5, Math.round((value - zoomStep) * 100) / 100))
          }
          aria-label="Zoom out"
        >
          −
        </button>

        {showZoomLevel && (
          <output aria-label="PDF zoom percentage">
            {Math.round(zoom * 100)}%
          </output>
        )}

        <button type="button" onClick={() => setZoom(1)}>
          Fit
        </button>

        <button
          type="button"
          disabled={zoom >= 2}
          onClick={() =>
            setZoom(value => Math.min(2, Math.round((value + zoomStep) * 100) / 100))
          }
          aria-label="Zoom in"
        >
          +
        </button>
      </nav>

      <div
        ref={container}
        className="td-pdf-pages"
        aria-busy={loading}
      >
        {loading && <p role="status">Loading page…</p>}
        {error && <p role="alert">{error}</p>}

        <canvas
          ref={canvas}
          aria-label={`PDF page ${page}`}
          style={{
            visibility: error ? 'hidden' : 'visible',
          }}
        />
      </div>
    </>
  );
}
