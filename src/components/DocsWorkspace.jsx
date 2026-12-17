import { createPortal } from 'react-dom';
import { useDesktopMode } from '../lib/useDesktopDashboard.js';
import { PcKnowledgeSidebar, PcKnowledgeHeader } from './PcKnowledgeLayout.jsx';
import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  FileText,
  FolderOpen,
  ChevronRight,
} from "lucide-react";

import DocsWiki from "./DocsWiki.jsx";
import DocumentLibrary from "./DocumentLibrary.jsx";
import "./knowledge-workspace.css";
import {TransferProgress} from './FileTransferUi.jsx';


const sections = [
  {
    id: "wiki",
    title: "Company wiki",
    description: "Policies, procedures and practical guides",
    icon: BookOpen,
  },
  {
    id: "documents",
    title: "Document library",
    description: "Company files, forms and templates",
    icon: FolderOpen,
  },
];

export default function DocsWorkspace(props) {
  const [tab, setTab] = useState("wiki");
  const desktop = useDesktopMode();

  const [headerHost, setHeaderHost] = useState(null);
  const [searchHost, setSearchHost] = useState(null);
  const [uploadRequest, setUploadRequest] = useState(0);
  const [mobileSearch, setMobileSearch] = useState(null);
  const [mobileAction, setMobileAction] = useState(null);
  const [wikiCount, setWikiCount] = useState('');
  const [fileCount, setFileCount] = useState('');

  useEffect(() => {
    setHeaderHost(
      root.current?.closest(".app-shell")
        ?.querySelector(".topbar-left") || null
    );
  }, []);

  function openUpload() {
    setTab("documents");
    setUploadRequest(value => value + 1);
  }
  const root = useRef(null);

  useEffect(() => {
    const element = root.current;
    if (!element) return;

    const observer = new MutationObserver(changes => {
      for (const change of changes) {
        const target = change.target;

        if (target.dataset.activityTarget !== "true") {
          continue;
        }

        const panel = target.closest("[data-knowledge-tab]");
        const nextTab = panel?.dataset.knowledgeTab;

        if (sections.some(section => section.id === nextTab)) {
          setTab(nextTab);
        }
      }
    });

    observer.observe(element, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-activity-target"],
    });

    return () => observer.disconnect();
  }, []);

  const selected = sections.find(section => section.id === tab);

  return (
    <section className={"td-knowledge td-knowledge-compact" + (!desktop ? " td-k-mobile" : "")} ref={root}>
      {desktop && (
        <PcKnowledgeSidebar
          onNavigate={props.onNavigate}
          role={props.role}
        />
      )}

      {desktop && headerHost && createPortal(
        <PcKnowledgeHeader
          tab={tab}
          setTab={setTab}
          searchRef={setSearchHost}
        />,
        headerHost
      )}

      {/* TD_MOBILE_KNOWLEDGE_V1 */}
      {!desktop && (
        <div className="td-k-mobile-top">
          <header className="td-k-mobile-heading">
            <h1>Knowledge Hub</h1>
            <p>{tab === "wiki"
              ? "Company Wiki · Articles and guides"
              : "Document Library & File Previews"}</p>
          </header>

          <div className="td-k-mobile-search" ref={setMobileSearch} />

          <div className="td-k-mobile-switch">
            <nav aria-label="Knowledge sections">
              {[
                ["wiki", "Company Wiki", wikiCount],
                ["documents", "Document Library", fileCount]
              ].map(([id, label, count]) =>
                <button type="button" key={id}
                  aria-pressed={tab === id}
                  aria-controls={"techdev-" + id + "-panel"}
                  onClick={() => setTab(id)}>
                  <span>{label}</span>
                  {count && <small>{count}</small>}
                </button>
              )}
            </nav>
            <div className="td-k-mobile-action" ref={setMobileAction} />
          </div>
        </div>
      )}

      <header className="td-knowledge-heading">
        <div className="td-knowledge-heading-icon">
          <BookOpen size={24} aria-hidden="true" />
        </div>

        <div>
          <p className="td-knowledge-eyebrow">
            TECH DEV WORKSPACE
          </p>
          <h1>Knowledge hub</h1>
          <p>
            Find company guidance and the documents you
            need to do your work.
          </p>
        </div>
      </header>

      <div className="td-knowledge-layout">
        <aside className="td-knowledge-sidebar">
          <p className="td-knowledge-nav-label">LIBRARY</p>

          <nav aria-label="Knowledge sections">
            {sections.map(section => {
              const Icon = section.icon;
              const active = tab === section.id;

              return (
                <button
                  type="button"
                  key={section.id}
                  className="td-knowledge-nav-item"
                  aria-current={active ? "page" : undefined}
                  aria-controls={`techdev-${section.id}-panel`}
                  onClick={() => setTab(section.id)}
                >
                  <Icon size={20} aria-hidden="true" />

                  <span>
                    <strong>{section.title}</strong>
                    <small>{section.description}</small>
                  </span>

                  <ChevronRight
                    size={16}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </nav>

          <div className="td-knowledge-help">
            <FileText size={19} aria-hidden="true" />
            <strong>A place for shared knowledge</strong>
            <p>
              Use the wiki for instructions and guidance.
              Use Documents for files people need to
              preview or download.
            </p>
          </div>
        </aside>

        <div className="td-knowledge-content"><TransferProgress userId={props.userId}/>
          <div
            className="td-knowledge-breadcrumb"
            aria-label="Current section"
          >
            <span>Knowledge hub</span>
            <ChevronRight size={14} aria-hidden="true" />
            <strong>{selected.title}</strong>
          </div>

          <div
            id="techdev-wiki-panel"
            data-knowledge-tab="wiki"
            hidden={tab !== "wiki"}
          >
            <DocsWiki mobileSearch={mobileSearch} mobileAction={mobileAction} onMobileCount={setWikiCount}
    key={props.userId}
    {...props}
    desktop={desktop}
    active={tab === "wiki"}
    pcSearchHost={tab === "wiki" ? searchHost : null}
    onOpenDocuments={openUpload}
  />
          </div>

          <div
            id="techdev-documents-panel"
            data-knowledge-tab="documents"
            hidden={tab !== "documents"}
          >
            <DocumentLibrary mobileSearch={mobileSearch} mobileAction={mobileAction} onMobileCount={setFileCount}
    key={props.userId}
    {...props}
    desktop={desktop}
    active={tab === "documents"}
    pcSearchHost={tab === "documents" ? searchHost : null}
    uploadRequest={uploadRequest}
  />
          </div>
        </div>
      </div>
    </section>
  );
}
// TD_ALL_FILES_V1
