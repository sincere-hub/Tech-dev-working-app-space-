import { createPortal } from 'react-dom';
import { PcPane } from './PcKnowledgeLayout.jsx';
import { warmPdfPreview as tdWarmPdfPreview } from './GestureDocumentPreview.jsx';
import { previewKind as tdPreviewKind, readPreviewText as tdReadPreviewText } from '../lib/documentPreview.js';
import TdFilePreview from './GestureDocumentPreview.jsx';
import { documentDisplayName, filenameStem } from '../lib/documentDisplayName.js';
import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Download,
  Eye,
  FileText,
  LoaderCircle,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { supabase } from "../lib/supabase.js";
import DocumentVersionTools from "./DocumentVersionTools.jsx";
import useKnowledgeSearch from "../lib/useKnowledgeSearch.js";
import KnowledgeDeleteButton from "./KnowledgeDeleteButton.jsx";
import {
  DocumentMoreActions,
  DocumentPreview,
} from "./DocumentFileUi.jsx";
import {fileExtension,fileMime,validateTransferFile,uploadStoredFile,downloadStoredFile,formatFileSize} from '../lib/fileTransfers.js';
import {FileTypeIcon} from './FileTransferUi.jsx';


const documentTypes = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  csv: "text/csv",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const topics = [
  "General",
  "Handbook",
  "Policies",
  "Procedures",
  "Guides",
  "Reference",
];

function validateDocument(file){validateTransferFile(file);return fileExtension(file.name);}

function sizeLabel(bytes){return formatFileSize(bytes);}
function documentMime(record){return fileMime(record.metadata?.file_name||"");}
export default function DocumentLibrary({
  mobileSearch, mobileAction, onMobileCount, desktop = false, active = true, pcSearchHost, uploadRequest = 0,
  userId,
  isManager,
  employees = [],
  records = [],
}) {
  const tdSignedCache = useRef(new Map());
 const tdPreviewState = useRef({
   id: 0, abort: null, cache: new Map(),
 });
 useEffect(() => {
   const state = tdPreviewState.current;
   state.cache.clear();
   return () => {
     state.id++;
     state.abort?.abort();
     state.cache.clear();
   };
 }, [userId]);

  const [showArchived, setShowArchived] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [resume, setResume] = useState(null);
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState("");
  const [topicFilter, setTopicFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("recent");
  const [mobileType, setMobileType] = useState("all");
  const mobile = !desktop && !!onMobileCount;

  const lock = useRef(false);
  const pending = useRef(null);
  const mounted = useRef(true);
  const urls = useRef(new Set());

  const bucket = supabase.storage.from("legion-documents");

  const revision = records
    .filter(
      record =>
        record.module_id === "collaboration.docs" &&
        record.metadata?.kind === "document"
    )
    .map(
      record =>
        `${record.id}:${record.updated_at}:` +
        `${record.document_revision}:${record.status}:` +
        `${record.metadata.file_state}`
    )
    .join("|");

  const {
    files,
    setFiles,
    hasMore,
    loading,
    setLoading,
    loadError,
    refresh,
    loadMore,
    version,
    topics: libraryTopics,
  } = useKnowledgeSearch({
    userId,
    kind: "document",
    query,
    topic: topicFilter,
    archived: showArchived,
    sort: sortOrder,
    revision,
  });

  // TD_GESTURE_DOCUMENTS_V1
  useEffect(() => {
    if (
      !active ||
      !files.some(file =>
        /\.pdf$/i.test(file.metadata?.file_name || "")
      )
    ) return;

    const warm = () => tdWarmPdfPreview().catch(() => {});

    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(
        warm,{timeout:1200}
      );

      return ()=>window.cancelIdleCallback(id);
    }

    const timer = setTimeout(warm,450);

    return ()=>clearTimeout(timer);

  },[active,files]);

  // TD_FAST_FILES_V1
  // Signed preview links are kept only in session memory.

  function tdSignedKey(record){
    return JSON.stringify([
      userId,
      record.metadata?.storage_path,
      record.document_revision,
      record.updated_at
    ]);
  }

  function tdCachedSignature(record){
    const key=tdSignedKey(record);
    const map=tdSignedCache.current;
    const entry=map.get(key);

    if(entry&&entry.expires>Date.now())
      return entry;

    map.delete(key);

    return null;
  }

  function tdStoreSignature(record,promise){
    const map=tdSignedCache.current;
    const key=tdSignedKey(record);

    const entry={
      promise,
      expires:Date.now()+120000
    };

    map.set(key,entry);

    while(map.size>24)
      map.delete(map.keys().next().value);

    promise.then(url=>{
      if(map.get(key)===entry&&!url)
        map.delete(key);
    },()=>{
      if(map.get(key)===entry)
        map.delete(key);
    });

    return promise;
  }

  async function tdSignedUrl(record){
    const cached=tdCachedSignature(record);

    if(cached){
      const url=await cached.promise.catch(()=>null);

      if(url)return url;
    }

    return tdStoreSignature(
      record,
      bucket.createSignedUrl(
        record.metadata.storage_path,
        3600
      ).then(result=>{
        if(result.error)throw result.error;

        if(!result.data?.signedUrl)
          throw Error('Could not open this file.');

        return result.data.signedUrl;
      })
    );
  }

  // Remove cached signatures on account changes.

  useEffect(()=>{
    tdSignedCache.current=new Map();

    return ()=>{
      tdSignedCache.current.clear();
    };
  },[userId]);

  // Prepare a few preview links while the library is idle.
  // No document contents are downloaded in the background.

  useEffect(()=>{
    if(!active||!userId||!navigator.onLine||query.trim())
      return;

    const connection=navigator.connection;

    if(connection?.saveData||
       /2g/.test(connection?.effectiveType||''))
      return;

    const warm=()=>{
      if(lock.current||document.hidden)return;

      const first=files.filter(file=>
        file.metadata?.file_state==='ready'&&
        file.metadata?.storage_path&&
        tdPreviewKind(file.metadata.file_name||file.title)!=='unsupported'
      ).slice(0,4).filter(file=>!tdCachedSignature(file));

      if(!first.length)return;

      const batch=(async()=>{
        await currentUser();

        const result=await bucket.createSignedUrls(
          [...new Set(first.map(file=>file.metadata.storage_path))],
          3600
        );

        if(result.error)throw result.error;

        await currentUser();

        return new Map(
          (result.data||[])
            .filter(row=>!row.error&&row.path&&row.signedUrl)
            .map(row=>[row.path,row.signedUrl])
        );
      })().catch(()=>new Map());

      first.forEach(file=>{
        tdStoreSignature(
          file,
          batch.then(urls=>
            urls.get(file.metadata.storage_path)||null
          )
        );
      });
    };

    if(typeof window.requestIdleCallback==='function'){
      const id=window.requestIdleCallback(
        warm,
        {timeout:800}
      );

      return ()=>window.cancelIdleCallback(id);
    }

    const timer=setTimeout(warm,350);

    return ()=>clearTimeout(timer);

  },[active,userId,files,query]);

  // TD_MOBILE_CANONICAL_NAMES_V1

  useEffect(()=>{

    if(desktop||!active||!userId)return;

    let last=0;

    const refreshVisible=()=>{

      if(
        document.hidden||
        lock.current||
        busy||
        uploading||
        loading||
        preview
      )return;

      const now=Date.now();

      if(now-last<1500)return;

      last=now;

      refresh().catch(()=>{});
    };

    document.addEventListener(
      'visibilitychange',
      refreshVisible
    );

    window.addEventListener(
      'focus',
      refreshVisible
    );

    return ()=>{

      document.removeEventListener(
        'visibilitychange',
        refreshVisible
      );

      window.removeEventListener(
        'focus',
        refreshVisible
      );
    };

  },[
    desktop,
    active,
    userId,
    refresh,
    busy,
    uploading,
    loading,
    preview
  ]);

  const author = id =>
    employees.find(person => person.id === id)
      ?.display_name || "Employee";

  const loadedMatches = files.filter(file =>
    showArchived
      ? file.status === "archived"
      : file.status !== "archived"
  );
  const matches = !mobile || mobileType === "all"
    ? loadedMatches
    : loadedMatches.filter(record => {
      const ext = fileExtension(record.metadata?.file_name || "");

      return mobileType === "pdf"
        ? ext === "pdf"
        : mobileType === "image"
        ? /^(png|jpg|jpeg|webp|gif|svg|bmp|avif|tif|tiff|heic)$/.test(ext)
        : mobileType === "word"
        ? /^(doc|docx|odt|rtf)$/.test(ext)
        : /^(xls|xlsx|ods|csv)$/.test(ext);
    });

  useEffect(() => {
    if (mobile && !loading && !query && topicFilter === "all" && !showArchived) {
      onMobileCount(String(loadedMatches.length) + (hasMore ? "+" : ""));
    }
  }, [mobile, loading, loadedMatches.length, hasMore, onMobileCount, query, topicFilter, showArchived]);

  const availableTopics = [
    ...new Set([
      ...topics,
      ...libraryTopics,
      ...(topicFilter === "all" ? [] : [topicFilter]),
    ]),
  ].sort();

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      urls.current.forEach(url =>
        URL.revokeObjectURL(url)
      );
      urls.current.clear();
    };
  }, []);

  async function currentUser() {
    const { data, error } = await supabase.auth.getSession();

    if (
      error ||
      data.session?.user.id !== userId ||
      !mounted.current
    ) {
      throw new Error(
        "Your account changed. Sign in again before continuing."
      );
    }
  }

  async function operate(action) {
    if (lock.current) return;

    if (!navigator.onLine) {
      setError(
        "Connect to the internet to use documents."
      );
      return;
    }

    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      await currentUser();
      await action();
    } catch (failure) {
      if (mounted.current) {
        setError(
          failure.message ||
          "The document request failed. Try again."
        );
      }
    } finally {
      lock.current = false;

      if (mounted.current) setBusy(false);
    }
  }

  async function find(id) {
    const { data, error } = await supabase
      .from("workplace_records")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;

    return data;
  }

  async function refreshLibrary() {
    if (busy || loading || manualRefreshing) return;

    setManualRefreshing(true);

    const minimum = new Promise(
      resolve => setTimeout(resolve, 500)
    );

    try {
      await refresh();
    } catch (failure) {
      if (mounted.current) {
        setError(
          failure.message || "Could not refresh documents."
        );
      }
    } finally {
      await minimum;

      if (mounted.current) {
        setManualRefreshing(false);
      }
    }
  }

  function startUpload(record = null) {
    if (busy) return;

    setResume(record);
    pending.current = null;
    setUploading(true);
    setError("");
    setMessage("");
  }

  const lastUploadRequest = useRef(0);

  useEffect(() => {
    if (
      desktop &&
      active &&
      uploadRequest > lastUploadRequest.current &&
      (uploading || !busy)
    ) {
      lastUploadRequest.current = uploadRequest;

      if (!uploading) startUpload();
    }
  }, [desktop, active, uploadRequest, busy, uploading]);

  async function upload(event) {
    event.preventDefault();

    const fields = new FormData(event.currentTarget);

    await operate(async () => {
      const file = fields.get("file");
      const extension = validateDocument(file);
      const title = String(fields.get("title") || "").trim();

      if (!title) {
        throw new Error("Add a document title.");
      }

      if (
        resume &&
        (
          resume.metadata.file_name !== file.name ||
          Number(resume.metadata.file_size) !== file.size
        )
      ) {
        throw new Error(
          "To retry, select the original file with the same name and size."
        );
      }

      const fileKey =
        `${file.name}:${file.size}:${file.lastModified}`;

      let record = resume;

      if (!record) {
        if (
          !pending.current ||
          pending.current.fileKey !== fileKey
        ) {
          const id = crypto.randomUUID();

          pending.current = {
            fileKey,
            record: {
              id,
              module_id: "collaboration.docs",
              title,
              description: String(
                fields.get("description") || ""
              ).trim(),
              status: "open",
              visibility: "private",
              created_by: userId,
              metadata: {
                kind: "document",
                storage_path:
                  `${userId}/${id}.${extension}`,
                file_name: file.name,
                file_size: file.size,
                file_state: "pending",
                field_value: String(
                  fields.get("topic") || "General"
                ),
              },
            },
          };
        }

        record = pending.current.record;

        const inserted = await supabase
          .from("workplace_records")
          .insert(record)
          .select()
          .single();

        if (inserted.error) {
          const existing = await find(record.id);

          if (
            !existing ||
            existing.created_by !== userId ||
            existing.metadata?.storage_path !==
              record.metadata.storage_path
          ) {
            throw inserted.error;
          }

          record = existing;
        } else {
          record = inserted.data;
        }
      } else {
        record = await find(record.id);
      }

      if (
        !record ||
        record.metadata.file_state === "deleting"
      ) {
        throw new Error(
          "This upload was removed. Refresh the library."
        );
      }

      if (record.metadata.file_state !== "ready") {
        const uploaded = await uploadStoredFile("legion-documents",record.metadata.storage_path,file,userId);

        if (
          uploaded.error &&
          String(uploaded.error.statusCode) !== "409" &&
          !/already exists|duplicate/i.test(
            uploaded.error.message
          )
        ) {
          throw uploaded.error;
        }
      }

      await currentUser();

      const desired = {
        title,
        description: String(
          fields.get("description") || ""
        ).trim(),
        status: "published",
        visibility: String(
          fields.get("visibility") || "private"
        ),
        metadata: {
          ...record.metadata,
          file_state: "ready",
          field_value: String(
            fields.get("topic") || "General"
          ),
        },
      };

      const saved = await supabase
        .from("workplace_records")
        .update(desired)
        .eq("id", record.id)
        .eq("created_by", userId)
        .eq(
          "metadata->>file_state",
          record.metadata.file_state
        )
        .select()
        .single();

      if (saved.error) {
        const confirmed = await find(record.id);

        if (
          confirmed?.metadata?.file_state !== "ready" ||
          confirmed.title !== desired.title ||
          confirmed.description !== desired.description ||
          confirmed.visibility !== desired.visibility ||
          confirmed.metadata.field_value !==
            desired.metadata.field_value
        ) {
          throw saved.error;
        }
      }

      if (mounted.current) {
        setUploading(false);
        setResume(null);
        pending.current = null;
        setMessage("Document uploaded.");
      }

      await refresh();
    });
  }

  async function remove(record) {
    if (
      !window.confirm(
        `Permanently delete “${record.title}” and its uploaded file?`
      )
    ) {
      return;
    }

    await operate(async () => {
      if (record.metadata.file_state !== "deleting") {
        const marked = await supabase
          .from("workplace_records")
          .update({
            visibility: "private",
            metadata: {
              ...record.metadata,
              file_state: "deleting",
            },
          })
          .eq("id", record.id)
          .select()
          .single();

        if (marked.error) throw marked.error;
      }

      const removed = await bucket.remove([
        record.metadata.storage_path,
      ]);

      if (removed.error) throw removed.error;

      const deleted = await supabase
        .from("workplace_records")
        .delete()
        .eq("id", record.id)
        .select("id")
        .single();

      if (deleted.error) throw deleted.error;

      setMessage("Document deleted.");
      await refresh();
    });

    await refresh();
  }

  function closePreview() {
 tdPreviewState.current.id++; tdPreviewState.current.abort?.abort();

  const url = preview?.url;

  setPreview(null);

  if (url) {
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  }
}


async function openFile(record, showPreview) {
  if (lock.current) return;

  const meta = record.metadata || {};
  const title = documentDisplayName(record);

  if (!showPreview) {
    return operate(async () => {
      const result = await bucket.createSignedUrl(
        meta.storage_path, 300, { download: title }
      );
      if (result.error) throw result.error;
      if (!result.data?.signedUrl) {
        throw Error('Could not download this file.');
      }
      await currentUser();

      const link = document.createElement('a');
      link.href = result.data.signedUrl;
      link.download = title;
      document.body.appendChild(link);
      link.click();
      link.remove();
    });
  }

  const state = tdPreviewState.current;
  state.abort?.abort();

  const controller = new AbortController();
  state.abort = controller;

  const requestId = ++state.id;
  const kind = tdPreviewKind(meta.file_name || title);
  const active = () =>
    mounted.current &&
    state.id === requestId &&
    !controller.signal.aborted;

  let completed = false;

  const show = content => {
    if (content.kind !== 'loading') completed = true;
    if (active()) {
      setPreview({ ...content, title, record, requestId });
    }
  };

  show({ kind: 'loading' });

  if (!navigator.onLine) {
    show({
      kind: 'error',
      error: 'Connect to the internet to preview this file.',
    });
    return;
  }

  if (kind === 'pdf') {
    tdWarmPdfPreview(title).catch(() => {});
  }

  await operate(async () => {
    try {
      if (!active()) return;

      if (kind === 'unsupported') {
        show({ kind });
        return;
      }

      const key = JSON.stringify([
        userId,
        meta.storage_path,
        record.document_revision,
        record.updated_at,
      ]);

      const cached = state.cache.get(key);
      let content = cached?.expires > Date.now()
        ? cached.content
        : null;

      if (!content) {
        const signedUrl=await tdSignedUrl(record);
        if (!active()) return;

        content = kind === 'text'
          ? await tdReadPreviewText(signedUrl, controller.signal
            )
          : {url:signedUrl};
      }

      await currentUser();
      if (!active()) return;

      if (!cached || cached.expires <= Date.now()) {
        if (state.cache.size >= 6) {
          state.cache.delete(state.cache.keys().next().value);
        }
        state.cache.set(key, {
          content,
          expires: Date.now() + 240000,
        });
      }

      show({ ...content, kind });
    } catch (error) {
      if (!active()) return;
      show({
        kind: 'error',
        error: error.message ||
          'Could not load this preview. Close and try again.',
      });
      throw error;
    }
  });

  if (active() && !completed) {
    show({
      kind: 'error',
      error: 'Could not open the preview. Check your connection and sign-in, then try again.',
    });
  }
}

  

  const searchField = (
    <label className="ld-search td-k-header-search">
    <Search size={18} />

    <input
      aria-label="Search company documents"
      placeholder={mobile ? "Search files, PDFs, manuals…" : "Search titles, filenames, descriptions or uploaders…"}
      maxLength={200}
      value={query}
      onChange={event =>
        setQuery(event.target.value)
      }
    />
  </label>
  );

  return (
    <section
      className="legion-docs legion-files"
      aria-label="Company documents"
    >
      {mobile && active && mobileAction && createPortal(
        <button type="button"
          className="td-k-mobile-create"
          disabled={busy || uploading}
          onClick={() => startUpload()}>
          <Plus size={15}/> Upload
        </button>, mobileAction
      )}

      {mobile && (
        <div className="td-k-mobile-pills"
          role="group" aria-label="Filter loaded files by format">
          {[
            ["all","All files"],
            ["pdf","PDFs"],
            ["image","Images"],
            ["word","Word"],
            ["sheet","Spreadsheets"]
          ].map(([id,label]) =>
            <button type="button" key={id}
              aria-pressed={mobileType === id}
              onClick={() => setMobileType(id)}>
              {label}
            </button>
          )}
        </div>
      )}

      
      <PcPane desktop={desktop} className="td-k-left-header">
      <header className="ld-hero">
        <span className="ld-hero-icon">
          <FileText size={27} />
        </span>

        <div>
          <span className="ld-eyebrow">
            DOCUMENT LIBRARY
          </span>
          <h1>Company documents</h1>
          <p>
            Keep your team's files organised and
            accessible to the right people.
          </p>
        </div>

        <button
          type="button"
          className="ld-primary"
          disabled={busy || uploading}
          onClick={() => startUpload()}
        >
          <Plus size={17} />
          Upload document
        </button>
      </header>

      <p className="lf-summary">All file types · Resumable uploads · Workspace storage limit applies</p>

      </PcPane>
      <PcPane desktop={desktop} className="td-k-main-pane">
      {uploading && (
        <section className="ld-editor">
          <header>
            <div>
              <span className="ld-eyebrow">
                {resume ? "RETRY UPLOAD" : "ADD A DOCUMENT"}
              </span>
              <h2>{resume ? resume.title : "Upload a file"}</h2>
            </div>

            <button
              type="button"
              className="ld-icon"
              disabled={busy}
              aria-label="Close upload form"
              onClick={() => setUploading(false)}
            >
              <X size={20} />
            </button>
          </header>

          <form
            onSubmit={upload}
            key={resume?.id || "new"}
          >
            <fieldset
              className="ld-fields"
              disabled={busy}
            >
              <label className="ld-wide">
                Choose file
                <input
                  name="file"
                  type="file"
                  required
                  onChange={event => {
                    const file = event.currentTarget.files?.[0];

                    const input =
                      event.currentTarget.form?.elements.namedItem("title");

                    if (file && input && !input.value.trim()) {
                      input.value = filenameStem(file.name).slice(0,180);
                    }
                  }}
                  
                />
                <small>
                  {resume
                    ? `Select ${resume.metadata.file_name} to finish this upload.`
                    : "One file per upload. Use DOCX, XLSX or PPTX for Office documents."}
                </small>
              </label>

              <label className="ld-wide">
                Document name
                <input
                  name="title"
                  required
                  maxLength={180}
                  defaultValue={resume?.title || ""}
                />
                <small>The name you enter is used in the library and downloads. The actual file extension is kept.</small>
              </label>

              <label>
                Topic
                <select
                  name="topic"
                  defaultValue={
                    topics.includes(
                      resume?.metadata.field_value
                    )
                      ? resume.metadata.field_value
                      : "General"
                  }
                >
                  {topics.map(topic => (
                    <option key={topic}>{topic}</option>
                  ))}
                </select>
              </label>

              <label>
                Who can access it?
                <select
                  name="visibility"
                  defaultValue="private"
                >
                  <option value="private">
                    Only me and managers
                  </option>
                  <option value="company">
                    Shared with the company
                  </option>
                </select>
              </label>

              <label className="ld-wide">
                Description · optional
                <textarea
                  name="description"
                  maxLength={5000}
                  rows={3}
                  defaultValue={resume?.description || ""}
                />
              </label>

              <div className="ld-save ld-wide">
                <button
                  className="ld-primary"
                  type="submit"
                >
                  {busy ? (
                    <LoaderCircle
                      className="spin"
                      size={17}
                    />
                  ) : (
                    <Upload size={17} />
                  )}

                  {busy ? "Uploading…" : "Upload and save"}
                </button>
              </div>
            </fieldset>
          </form>
        </section>
      )}

      {error && (
        <p className="ld-error" role="alert">
          {error}
          {uploading
            ? " If an upload was interrupted, use Retry upload on its library card."
            : ""}
        </p>
      )}

      {message && (
        <p className="lf-success" role="status">
          {message}
        </p>
      )}
      {desktop && !preview && !uploading && (
        <div className="td-k-empty-pane">
          <FileText size={38} />
          <h2>Select a document</h2>
          <p>Choose a file to preview it here.</p>
        </div>
      )}

      {preview && active && (
        mobile
          ? <TdFilePreview onDownload={() => openFile(preview.record, false)}
    key={preview.requestId || preview.title}
    preview={preview}
    onClose={closePreview}
  />
          : <TdFilePreview inline={desktop} onDownload={() => openFile(preview.record, false)}
    key={preview.requestId || preview.title}
    preview={preview}
    onClose={closePreview}
  />
      )}
      </PcPane>
<label className="td-document-archive-filter">
  <input
    type="checkbox"
    checked={showArchived}
    onChange={event =>
      setShowArchived(event.target.checked)
    }
  />
  Show archived documents
</label>
      <section className="ld-library">
        <div className="ld-library-heading">
          <div>
            <span className="ld-eyebrow">
              YOUR WORKSPACE
            </span>
            <h2>{mobile ? "Stored documents (" + matches.length + (hasMore ? "+" : "") + ")" : "Stored documents"}</h2>
          </div>

          <button
            type="button"
            className="ld-secondary"
            disabled={busy || loading || manualRefreshing}
            onClick={desktop || mobile ? refreshLibrary : refresh}
            aria-busy={(desktop || mobile) && manualRefreshing}
          >
            <RefreshCw
              size={15}
              className={
                manualRefreshing
                  ? "td-k-refresh-spinning"
                  : undefined
              }
            />

            {manualRefreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        <div className="ld-filters">
  {desktop && pcSearchHost ? createPortal(searchField, pcSearchHost) : mobile && active && mobileSearch ? createPortal(searchField, mobileSearch) : searchField}

  <select
    aria-label="Filter documents by topic"
    value={topicFilter}
    onChange={event =>
      setTopicFilter(event.target.value)
    }
  >
    <option value="all">All topics</option>

    {availableTopics.map(topic => (
      <option key={topic} value={topic}>
        {topic}
      </option>
    ))}
  </select>

  <select
    aria-label="Sort document results"
    value={sortOrder}
    onChange={event =>
      setSortOrder(event.target.value)
    }
  >
    <option value="recent">Newest first</option>
    <option value="oldest">Oldest first</option>
    <option value="title">Title A–Z</option>
  </select>
</div>

            <p className="lf-summary">
              {matches.length} results shown
              {hasMore ? " · More results available" : ""}.
               {" "}Search covers permitted document details
                across the library.
               </p>

        {loadError && (
          <p className="ld-error" role="alert">
            {loadError}
          </p>
        )}

        {loading && (
          <p className="lf-summary" role="status">
            Loading documents…
          </p>
        )}

        <div className="ld-grid">
          {matches.map(record => {
            const state = record.metadata.file_state;
            const ready = state === "ready";

            const extension = record.metadata.file_name
              .split(".")
              .pop()
              .toLowerCase();

            const canDelete =
              isManager || record.created_by === userId;

            const canPreview =
              true;

            return (
              <article
                className="ld-card td-compact-file"
                data-selected={preview?.record?.id === record.id ? "true" : undefined}
                key={record.id}
                id={`workplace-${record.id}`}
                data-document-id={record.id}
              ><FileTypeIcon name={documentDisplayName(record)}/>
  <div className="td-compact-file-copy">
   <h3 title={documentDisplayName(record)}>
    {desktop && ready ? (
      <button
        type="button"
        className="td-k-file-title"
        disabled={busy}
        onClick={() => openFile(record, true)}
      >
        {documentDisplayName(record)}
      </button>
    ) : (
      documentDisplayName(record)
    )}
   </h3>
   <p>
    <span>{sizeLabel(record.metadata.file_size)}</span>
    {desktop && <span>{author(record.created_by)}</span>}
    <span>{record.visibility==="private"?"Private":"Company"}</span>
    {record.status==="archived"&&<span>Archived</span>}
   </p>
   {!ready&&(
    <small role="status">
     {state==="deleting"
      ?"Deletion pending"
      :"Upload incomplete — retry upload"}
    </small>
   )}
  </div>
 <footer className="lf-actions td-file-card-actions">
  <span className="td-document-version">
    Version {record.document_revision || 1}

    {record.status === "archived"
      ? " · Archived"
      : ""}
  </span>

  {ready && (
    <button
      type="button"
      className="ld-open"
      disabled={busy}
      onClick={() => openFile(record, false)}
    >
      <Download size={15} />
      Download
    </button>
  )}

  {ready && canPreview && (
    <button onFocus={() => tdWarmPdfPreview(record.metadata?.file_name).catch(() => {})} onPointerEnter={() => tdWarmPdfPreview(record.metadata?.file_name).catch(() => {})}
      type="button"
      className="ld-open"
      disabled={busy}
      onClick={() => openFile(record, true)}
    >
      <Eye size={15} />
      Preview
    </button>
  )}

  {canDelete && (
    <div className="td-document-card-menu">
    <DocumentMoreActions
      title={record.title}
      disabled={busy}
    >
      {state === "pending" &&
        record.created_by === userId && (
          <button
            type="button"
            className="ld-open"
            disabled={busy}
            onClick={() => startUpload(record)}
          >
            <Upload size={15} />
            Retry upload
          </button>
        )}

      {ready && (
        <DocumentVersionTools
          key={`versions:${userId}:${record.id}`}
          record={record}
          userId={userId}
          isManager={isManager}
          employees={employees}
          disabled={busy}
          onBusy={value => {
            lock.current = value;
            setBusy(value);
          }}
          onSaved={saved => {
            version.current += 1;
            setLoading(false);

            setFiles(previous =>
              previous.map(item =>
                item.id === saved.id
                  ? saved
                  : item
              )
            );

            if (saved.status === "archived") {
              setMessage(
                "Document archived. Select Show archived documents to find it."
              );
            }
          }}
        />
      )}

      <KnowledgeDeleteButton
        key={`delete:${userId}:${record.id}`}
        record={record}
        userId={userId}
        isManager={isManager}
        disabled={busy}
        onBusy={value => {
          lock.current = value;
          setBusy(value);
        }}
        onRefresh={refresh}
        onDeleted={async id => {
          version.current += 1;

          setFiles(previous =>
            previous.filter(item => item.id !== id)
          );

          setMessage("Document deleted.");

          await refresh();
        }}
      />
    </DocumentMoreActions>
    </div>
  )}
</footer></article>
            );
          })}
        </div>

       {!loading && !loadError && !matches.length && (
  <div className="ld-empty">
    <FileText size={34} />

    <h3>No documents found</h3>

    <p>
      Try another search, topic or archive setting.
      If the library is empty, upload its first document.
    </p>
  </div>
)}

        {hasMore && (
          <button
            type="button"
            className="ld-secondary lf-load"
            disabled={loading || busy}
            onClick={loadMore}
          >
            Load more documents
          </button>
        )}
      </section>


    </section>
  );
}
// TD_ALL_FILES_V1

// TD_COMPACT_FILE_ROWS_V1
