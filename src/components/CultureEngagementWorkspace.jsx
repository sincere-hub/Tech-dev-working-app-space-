import {useEffect,useMemo,useRef,useState} from "react";

import {
  Plus,MoreVertical,Search,RefreshCw,Download,
  MessageSquare,ClipboardList,Heart,ChevronRight,
  ExternalLink,Trash2,X
} from "lucide-react";

import {canAccessWorkplaceModule} from "../lib/workplaceModules.js";
import {downloadCsv,safeExternalUrl} from "../lib/reporting.js";
import RecordInteraction from "./RecordInteraction.jsx";
import EmployeeAvatar from "./EmployeeAvatar.jsx";

const IDS = {
  feedback:"culture.feedback",
  survey:"culture.surveys",
  wellness:"culture.wellness"
};

const statuses = [
  "open","in_progress","blocked","pending_approval",
  "approved","rejected","done","published","archived"
];

const updateStatuses = statuses.filter(
  value => !["pending_approval","approved","rejected"].includes(value)
);

const activeStatuses = new Set([
  "open","in_progress","published","blocked","pending_approval"
]);

const dateValue = value =>
  typeof value === "number"
    ? (Number.isFinite(value) ? value : 0)
    : (Number.isFinite(Date.parse(value)) ? Date.parse(value) : 0);

const dateText = value => dateValue(value)
  ? new Date(value).toLocaleDateString("en-ZA",{
      day:"numeric",month:"short",year:"numeric"
    })
  : "—";

const categoryOf = record =>
  String(record.metadata?.field_value || "").trim();

const visibility = record =>
  record.visibility === "private" ? "Private" : "Company-wide";

function statusName(status,kind) {
  if (status === "open" && kind !== "feedback") return "Active";

  if (status === "done") {
    return kind === "feedback" ? "Resolved"
      : kind === "survey" ? "Closed" : "Completed";
  }

  return String(status || "open")
    .replaceAll("_"," ")
    .replace(/\b\w/g,c => c.toUpperCase());
}

function useWide() {
  const [wide,setWide] = useState(() =>
    typeof window !== "undefined" &&
    window.matchMedia("(min-width:1100px)").matches
  );

  useEffect(() => {
    const media = window.matchMedia("(min-width:1100px)");
    const change = () => setWide(media.matches);
    change();
    media.addEventListener("change",change);
    return () => media.removeEventListener("change",change);
  },[]);

  return wide;
}

function Status({record,kind}) {
  return (
    <span className="td-eng-status" data-status={record.status}>
      <i aria-hidden="true"/>
      {statusName(record.status,kind)}
    </span>
  );
}

export default function CultureEngagementWorkspace({
  module,records=[],interactions=[],employees=[],
  userId,role,isManager,onCreate,onStatus,onDelete,
  onInteract,onNavigate,onRegisterLocalBack,onRefresh
}) {

  const kind = module.id === IDS.wellness ? "wellness"
    : module.id === IDS.survey ? "survey" : "feedback";

  const wellness = kind === "wellness";
  const survey = kind === "survey";

  const title = wellness
    ? "Wellness & Resources"
    : "Feedback & Survey";

  const panelTitle = wellness ? "Resources"
    : survey ? "Employee Survey" : "Employee Feedback";

  const action = wellness ? "Add Wellness Resource"
    : survey ? "Create Survey" : "New Feedback";

  const canCreate = isManager || module.employeeCreate;
  const wide = useWide();

  const [query,setQuery] = useState("");
  const [status,setStatus] = useState("all");
  const [scope,setScope] = useState("all");
  const [category,setCategory] = useState("all");
  const [sort,setSort] = useState("recent");
  const [selectedId,setSelectedId] = useState(null);
  const [detailOpen,setDetailOpen] = useState(false);
  const [createOpen,setCreateOpen] = useState(false);
  const [menuOpen,setMenuOpen] = useState(false);
  const [saving,setSaving] = useState(false);
  const [refreshing,setRefreshing] = useState(false);
  const [error,setError] = useState("");
  const [reveal,setReveal] = useState(null);

  const root = useRef(null);
  const menu = useRef(null);
  const trigger = useRef(null);
  const inspector = useRef(null);
  const previousScroll = useRef(0);

  const byId = useMemo(
    () => new Map(employees.map(employee => [employee.id,employee])),
    [employees]
  );

  const name = id => byId.get(id)?.display_name || "Employee";

  const items = useMemo(
    () => records.filter(record => record.module_id === module.id),
    [records,module.id]
  );

  const summaries = useMemo(() => {

    const map = new Map(items.map(record => [
      record.id,{
        last:dateValue(record.updated_at || record.created_at),
        ratings:new Map(),
        comments:0
      }
    ]));

    for (const entry of interactions) {
      const summary = map.get(entry.record_id);

      if (!summary) continue;

      if (
        entry.kind === "rating" &&
        !isManager &&
        entry.employee_id !== userId
      ) continue;

      summary.last = Math.max(
        summary.last,
        dateValue(entry.updated_at || entry.created_at)
      );

      if (entry.kind === "comment") summary.comments++;

      if (entry.kind === "rating") {
        const value = Number(entry.value);
        const existing = summary.ratings.get(entry.employee_id);
        const at = dateValue(entry.updated_at || entry.created_at);

        if (
          value >= 1 && value <= 5 &&
          (!existing || existing.at <= at)
        ) {
          summary.ratings.set(entry.employee_id,{value,at});
        }
      }
    }

    return map;
  },[items,interactions,isManager,userId]);

  const summary = record => summaries.get(record.id);
  const count = record => summary(record)?.ratings.size || 0;
  const last = record => summary(record)?.last || 0;

  const isActive = record => kind === "feedback"
    ? activeStatuses.has(record.status)
    : ["open","in_progress","published"].includes(record.status);

  const active = items.filter(isActive).length;

  const responseCount = items.reduce(
    (sum,record) => sum + count(record),0
  );

  const ratings = items.flatMap(
    record => Array.from(summary(record)?.ratings.values() || [])
  );

  const average = ratings.length
    ? (ratings.reduce((sum,entry) => sum + entry.value,0)
        / ratings.length).toFixed(1) + " / 5"
    : "—";

  const now = Date.now();
  const today = new Date();

  today.setHours(0,0,0,0);

  const closing = items.filter(record =>
    isActive(record) &&
    dateValue(record.due_date) >= today.getTime() &&
    dateValue(record.due_date) <= today.getTime() + 7*86400000
  ).length;

  const metrics = wellness ? [
    ["Visible resources",items.length,"Available to your account"],
    ["Active resources",active,"Open, in progress or published"],
    [
      "Linked resources",
      items.filter(record =>
        safeExternalUrl(record.metadata?.resource_url) ||
        safeExternalUrl(categoryOf(record))
      ).length,
      "Resources with a secure link"
    ],
    [
      "Recently updated",
      items.filter(record => last(record) >= now-30*86400000).length,
      "Last 30 days"
    ]
  ] : survey ? [
    ["Active surveys",active,"Open survey records"],
    [
      isManager ? "Loaded responses" : "My submissions",
      responseCount,
      "Stored survey responses"
    ],
    [
      isManager ? "Average rating" : "My average rating",
      average,
      "Based on visible responses"
    ],
    ["Closing soon",closing,"Next seven days"]
  ] : [
    ["Open feedback",active,"Items awaiting resolution"],
    [
      "Resolved",
      items.filter(record => record.status === "done").length,
      "Completed feedback"
    ],
    [
      "Private feedback",
      items.filter(record => record.visibility === "private").length,
      "Visible to your account"
    ],
    [
      "Discussion replies",
      items.reduce((sum,record) => sum+(summary(record)?.comments || 0),0),
      "Loaded comments"
    ]
  ];

  const categories = [
    ...new Set(items.map(categoryOf).filter(Boolean))
  ].sort();

  const filterText = query.trim().toLowerCase();

  const filtered = items.filter(record =>
    (status === "all" || record.status === status) &&
    (scope === "all" || record.visibility === scope) &&
    (category === "all" || categoryOf(record) === category) &&
    [
      record.title,record.description,
      categoryOf(record),name(record.created_by)
    ].join(" ").toLowerCase().includes(filterText)
  ).sort((a,b) =>
    sort === "title"
      ? String(a.title).localeCompare(String(b.title))
      : sort === "oldest" ? last(a)-last(b) : last(b)-last(a)
  );

  const selected = filtered.find(record => record.id === selectedId)
    || (wide ? filtered[0] : null);

  const showDetails = !!selected && (wide || detailOpen);
  const showList = !createOpen && (wide || !showDetails);

  function restore() {
    requestAnimationFrame(() =>
      window.scrollTo({top:previousScroll.current,behavior:"instant"})
    );
  }

  function choose(record) {
    if (!wide) {
      previousScroll.current = window.scrollY || 0;
      window.scrollTo({top:0,behavior:"instant"});
    }

    setSelectedId(record.id);
    setDetailOpen(true);
  }

  function openCreate() {
    if (!canCreate) return;
    previousScroll.current = window.scrollY || 0;
    setCreateOpen(true);
    setError("");
    window.scrollTo({top:0,behavior:"instant"});
  }

  function navigateTo(id) {
    if (saving || !canAccessWorkplaceModule(id,role)) return;

    setMenuOpen(false);

    if (id !== module.id) onNavigate("suite",id);
  }

  useEffect(() => {
    return onRegisterLocalBack?.(() => {

      if (saving) return true;

      if (menuOpen) {
        setMenuOpen(false);
        return true;
      }

      if (createOpen) {
        setCreateOpen(false);
        setError("");
        restore();
        return true;
      }

      if (!wide && showDetails) {
        setDetailOpen(false);
        restore();
        return true;
      }

      return false;
    });
  },[
    onRegisterLocalBack,saving,menuOpen,
    createOpen,wide,showDetails
  ]);

  useEffect(() => {
    if (!menuOpen) return;

    const outside = event => {
      if (!menu.current?.contains(event.target)) setMenuOpen(false);
    };

    const escape = event => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        trigger.current?.focus();
      }
    };

    document.addEventListener("pointerdown",outside);
    document.addEventListener("keydown",escape);

    return () => {
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("keydown",escape);
    };
  },[menuOpen]);

  useEffect(() => {
    if (!root.current || typeof MutationObserver === "undefined") return;

    const observer = new MutationObserver(changes => {
      for (const {target} of changes) {
        if (
          target.dataset.activityTarget === "true" &&
          target.dataset.engRecord
        ) {
          setSelectedId(target.dataset.engRecord);
          setDetailOpen(true);
          setCreateOpen(false);
          setReveal(target.dataset.engRecord);
        }
      }
    });

    observer.observe(root.current,{
      subtree:true,
      attributes:true,
      attributeFilter:["data-activity-target"]
    });

    return () => observer.disconnect();
  },[]);

  useEffect(() => {
    if (reveal && selected?.id === reveal && showDetails && inspector.current) {
      const button = inspector.current.querySelector(".discussion-toggle");

      if (button?.getAttribute("aria-expanded") === "false") button.click();

      setReveal(null);
    }
  },[reveal,selected?.id,showDetails]);

  async function submit(event) {
    event.preventDefault();

    if (!canCreate || saving) return;

    setSaving(true);
    setError("");

    try {
      const result = await onCreate(module,event);

      if (result) {
        setCreateOpen(false);
        restore();
      }
    } catch(error) {
      setError(error.message || "Could not save this record.");
    } finally {
      setSaving(false);
    }
  }

  async function refresh() {
    if (!onRefresh || refreshing) return;

    setRefreshing(true);
    setError("");

    try {
      await onRefresh();
    } catch(error) {
      setError(error?.message || "Could not refresh records.");
    } finally {
      setRefreshing(false);
    }
  }

  function exportRecords() {
    if (!isManager || !filtered.length) return;

    const rows = [[
      "Title","Status","Visibility","Category","Created by","Updated",
      ...(survey ? ["Loaded responses"] : [])
    ]];

    for (const record of filtered) {
      rows.push([
        record.title,statusName(record.status,kind),
        visibility(record),categoryOf(record),
        name(record.created_by),dateText(last(record)),
        ...(survey ? [count(record)] : [])
      ]);
    }

    downloadCsv("techdev-"+kind+".csv",rows);
  }

  const allStatus = [
    ...new Set([...statuses,...items.map(record => record.status).filter(Boolean)])
  ];

  const activeFilter = query || status !== "all" ||
    scope !== "all" || category !== "all" || sort !== "recent";

  function responseLabel(record) {
    if (isManager) return count(record)+" loaded responses";
    return count(record) ? "Submitted" : "Not answered";
  }

  function renderRecord(record) {

    const activeRow = selected?.id === record.id && showDetails;
    const select = () => choose(record);
    const owner = name(record.created_by);

    return wide ? (
      <tr
        key={record.id}
        id={"workplace-"+record.id}
        data-eng-record={record.id}
        data-selected={activeRow ? "true" : undefined}
        onClick={select}
      >
        <td>
          <button
            type="button"
            className="td-eng-record-title"
            onClick={event => {
              event.stopPropagation();
              select();
            }}
          >
            {record.title}
          </button>

          {!wellness && categoryOf(record) &&
            <small>{categoryOf(record)}</small>}
        </td>

        <td><Status record={record} kind={kind}/></td>

        <td>
          {survey ? responseLabel(record)
            : wellness ? categoryOf(record) || "—"
            : visibility(record)}
        </td>

        <td>{owner}</td>

        <td>{survey ? dateText(record.due_date) : dateText(last(record))}</td>
      </tr>
    ) : (
      <button
        type="button"
        className="td-eng-mobile-row"
        key={record.id}
        id={"workplace-"+record.id}
        data-eng-record={record.id}
        onClick={select}
      >
        <span className="td-eng-mobile-copy">
          <strong>{record.title}</strong>

          <span className="td-eng-mobile-meta">
            <Status record={record} kind={kind}/>

            <span>
              {survey ? responseLabel(record)
                : wellness ? categoryOf(record) || "Resource"
                : visibility(record)}
            </span>
          </span>

          <small>
            {owner} · {survey ? "Closes "+dateText(record.due_date)
              : dateText(last(record))}
          </small>
        </span>

        <ChevronRight size={18} aria-hidden="true"/>
      </button>
    );
  }

  return (
    <section
      ref={root}
      className="td-engagement-workspace"
      data-module-id={module.id}
    >

      <header className="td-eng-page-header">

        <div className="td-eng-title-block">
          <p>
            Culture &amp; engagement
            {wellness ? " / Wellness" : " / Feedback & Survey"}
          </p>

          <div className="td-eng-title-row">
            <h1>{title}</h1>
            <span className="td-eng-count">{items.length} visible</span>
          </div>
        </div>

        <div className="td-eng-header-actions">

          {canCreate && (
            <button
              type="button"
              className="td-eng-primary"
              onClick={openCreate}
              disabled={createOpen}
            >
              <Plus size={17}/>
              <span>{action}</span>
            </button>
          )}

          {!wellness && canAccessWorkplaceModule(IDS.wellness,role) && (
            <div className="td-eng-menu" ref={menu}>

              <button
                type="button"
                ref={trigger}
                className="td-eng-icon-button"
                aria-label="More options"
                aria-expanded={menuOpen}
                aria-controls="td-eng-more"
                onClick={() => setMenuOpen(open => !open)}
              >
                <MoreVertical size={20}/>
              </button>

              {menuOpen && (
                <div className="td-eng-dropdown" id="td-eng-more">
                  <button type="button" onClick={() => navigateTo(IDS.wellness)}>
                    <Heart size={17}/>
                    Wellness &amp; Resources
                  </button>
                </div>
              )}

            </div>
          )}
        </div>
      </header>

      {!createOpen && (!showDetails || wide) && (
        <div className="td-eng-stats">
          {metrics.map(([label,value,note]) => (
            <article key={label} className="td-eng-stat">
              <p>{label}</p>
              <strong>{value}</strong>
              <small>{note}</small>
            </article>
          ))}
        </div>
      )}

      {!wellness && (
        <nav className="td-eng-tabs" aria-label="Feedback and survey sections">

          {[
            [IDS.feedback,"Employee Feedback",MessageSquare],
            [IDS.survey,"Employee Survey",ClipboardList]
          ].filter(([id]) => canAccessWorkplaceModule(id,role))
            .map(([id,label,Icon]) => (
              <button
                type="button"
                key={id}
                aria-current={module.id === id ? "page" : undefined}
                onClick={() => navigateTo(id)}
              >
                <Icon size={16}/>
                <span>{label}</span>
                <small>{records.filter(record => record.module_id === id).length}</small>
              </button>
            ))}
        </nav>
      )}

      {createOpen ? (

        <section className="td-eng-card td-eng-create">

          <div className="td-eng-card-heading">
            <h2>{action}</h2>

            <button
              type="button"
              className="td-eng-icon-button"
              aria-label="Cancel"
              disabled={saving}
              onClick={() => {
                setCreateOpen(false);
                restore();
              }}
            >
              <X size={18}/>
            </button>
          </div>

          <form onSubmit={submit} className="td-eng-form">

            <label>
              <span>
                {wellness ? "Resource name" : survey ? "Survey statement" : "Feedback title"}
              </span>
              <input name="title" required maxLength={180}/>
            </label>

            <label>
              <span>Status</span>
              <select name="status" defaultValue="open">
                {statuses.map(value => (
                  <option key={value} value={value}>{statusName(value,kind)}</option>
                ))}
              </select>
            </label>

            <label className="td-eng-full">
              <span>{survey ? "Question details" : "Description"}</span>
              <textarea name="description" maxLength={5000} rows={5}/>
            </label>

            <label>
              <span>
                {wellness ? "Resource category" : survey ? "Survey type" : "Topic"} (optional)
              </span>
              <input name="module_value" maxLength={180}/>
            </label>

            <label>
              <span>{survey ? "Closing date" : "Due date"} (optional)</span>
              <input type="date" name="due_date"/>
            </label>

            <label className="td-eng-full">
              <span>Resource link (optional)</span>
              <input name="resource_url" type="url" maxLength={2000} placeholder="https://"/>
            </label>

            <label>
              <span>Visibility</span>

              <select
                name="visibility"
                defaultValue={module.privateByDefault ? "private" : "company"}
              >
                <option value="company">Shared with the company</option>
                <option value="private">Only me and managers</option>
              </select>
            </label>

            {survey && (
              <p className="td-eng-full td-eng-note">
                Survey responses use the existing 1–5 rating system and are identifiable to managers.
              </p>
            )}

            {wellness && (
              <p className="td-eng-full td-eng-note">
                Publish resources, not employees' personal health information.
              </p>
            )}

            {error && <p role="alert" className="td-eng-full">{error}</p>}

            <div className="td-eng-form-actions td-eng-full">

              <button
                type="button"
                className="td-eng-button"
                disabled={saving}
                onClick={() => {
                  setCreateOpen(false);
                  restore();
                }}
              >
                Cancel
              </button>

              <button className="td-eng-primary" disabled={saving} type="submit">
                {saving ? "Saving…" : "Save record"}
              </button>
            </div>

          </form>
        </section>

      ) : (

        <>

          {error && <p role="alert" className="td-eng-note">{error}</p>}

          {showList && (
            <div className="td-eng-toolbar">

              <label className="td-eng-search">
                <Search size={16}/>

                <input
                  aria-label={"Search "+panelTitle}
                  placeholder={"Filter "+(survey ? "surveys" : wellness ? "resources" : "feedback")+"…"}
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                />
              </label>

              <select
                aria-label="Filter status"
                value={status}
                onChange={event => setStatus(event.target.value)}
              >
                <option value="all">All statuses</option>

                {allStatus.map(value => (
                  <option value={value} key={value}>{statusName(value,kind)}</option>
                ))}
              </select>

              <select
                aria-label="Filter visibility"
                value={scope}
                onChange={event => setScope(event.target.value)}
              >
                <option value="all">All visibility</option>
                <option value="company">Company-wide</option>
                <option value="private">Private</option>
              </select>

              {categories.length > 0 && (
                <select
                  aria-label="Filter category"
                  value={category}
                  onChange={event => setCategory(event.target.value)}
                >
                  <option value="all">All categories</option>
                  {categories.map(value => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              )}

              <select
                aria-label="Sort records"
                value={sort}
                onChange={event => setSort(event.target.value)}
              >
                <option value="recent">Latest activity</option>
                <option value="oldest">Oldest first</option>
                <option value="title">Title A–Z</option>
              </select>

              {activeFilter && (
                <button
                  type="button"
                  className="td-eng-button"
                  onClick={() => {
                    setQuery("");
                    setStatus("all");
                    setScope("all");
                    setCategory("all");
                    setSort("recent");
                  }}
                >
                  Clear filters
                </button>
              )}

              <div className="td-eng-toolbar-actions">

                {isManager && (
                  <button
                    type="button"
                    className="td-eng-button"
                    disabled={!filtered.length}
                    onClick={exportRecords}
                  >
                    <Download size={15}/>
                    <span>{survey ? "Export Results" : "Export CSV"}</span>
                  </button>
                )}

                {onRefresh && (
                  <button
                    type="button"
                    className="td-eng-icon-button"
                    aria-label="Refresh"
                    disabled={refreshing}
                    onClick={refresh}
                  >
                    <RefreshCw
                      size={17}
                      className={refreshing ? "td-eng-spinning" : ""}
                    />
                  </button>
                )}

              </div>
            </div>
          )}

          <div className={"td-eng-content"+(wide ? " td-eng-wide" : "")}>

            {showList && (
              <section className="td-eng-card td-eng-list">

                {!filtered.length ? (

                  <div className="td-eng-empty">

                    <span>
                      {wellness ? <Heart size={23}/>
                        : survey ? <ClipboardList size={23}/>
                        : <MessageSquare size={23}/>}
                    </span>

                    <strong>{activeFilter ? "No matching records" : "Nothing here yet"}</strong>

                    <p>
                      {activeFilter ? "Try another search or filter."
                        : wellness ? "Wellness resources will appear here."
                        : survey ? "Published survey records will appear here."
                        : "Submitted feedback will appear here."}
                    </p>

                    {!activeFilter && canCreate && (
                      <button
                        className="td-eng-button"
                        type="button"
                        onClick={openCreate}
                      >
                        <Plus size={15}/>{action}
                      </button>
                    )}
                  </div>

                ) : wide ? (

                  <table className="td-eng-table">
                    <thead>
                      <tr>
                        <th>{survey ? "Survey name" : wellness ? "Resource name" : "Title"}</th>
                        <th>Status</th>
                        <th>{survey ? "Responses" : wellness ? "Category" : "Visibility"}</th>
                        <th>{wellness ? "Added by" : "Submitted by"}</th>
                        <th>{survey ? "Closes" : "Last activity"}</th>
                      </tr>
                    </thead>
                    <tbody>{filtered.map(renderRecord)}</tbody>
                  </table>

                ) : (

                  <div className="td-eng-mobile-list">{filtered.map(renderRecord)}</div>

                )}
              </section>
            )}

            {showDetails ? (

              <aside
                className="td-eng-card td-eng-inspector"
                ref={inspector}
                key={selected.id}
                id={!wide ? "workplace-"+selected.id : undefined}
                data-eng-record={!wide ? selected.id : undefined}
              >

                <div className="td-eng-card-heading">

                  <div>
                    <p className="td-eng-kicker">
                      {wellness ? "Resource details"
                        : survey ? "Survey inspector" : "Feedback details"}
                    </p>

                    <h2>{selected.title}</h2>
                  </div>

                  {!wide && (
                    <button
                      type="button"
                      className="td-eng-icon-button"
                      aria-label="Close details"
                      onClick={() => {
                        setDetailOpen(false);
                        restore();
                      }}
                    >
                      <X size={18}/>
                    </button>
                  )}
                </div>

                <dl className="td-eng-detail-grid">

                  <div>
                    <dt>{wellness ? "Added by" : "Submitted by"}</dt>

                    <dd className="td-eng-person">
                      <EmployeeAvatar employeeId={selected.created_by} size={26}/>
                      <span>{name(selected.created_by)}</span>
                    </dd>
                  </div>

                  <div>
                    <dt>Visibility</dt>
                    <dd>{visibility(selected)}</dd>
                  </div>

                  <div>
                    <dt>Status</dt>

                    <dd>
                      <select
                        aria-label={"Status for "+selected.title}
                        value={selected.status}
                        disabled={!(isManager || selected.created_by === userId)}
                        onChange={event => onStatus(selected,event.target.value)}
                      >
                        {[...new Set([...updateStatuses,selected.status])]
                          .map(value => (
                            <option key={value} value={value}>{statusName(value,kind)}</option>
                          ))}
                      </select>
                    </dd>
                  </div>

                  <div>
                    <dt>{survey ? "Closes" : "Last activity"}</dt>
                    <dd>{survey ? dateText(selected.due_date) : dateText(last(selected))}</dd>
                  </div>

                  {categoryOf(selected) && (
                    <div>
                      <dt>{wellness ? "Category" : survey ? "Survey type" : "Topic"}</dt>
                      <dd>{categoryOf(selected)}</dd>
                    </div>
                  )}

                  {survey && (
                    <div>
                      <dt>{isManager ? "Loaded responses" : "My response"}</dt>
                      <dd>{isManager ? count(selected) : count(selected) ? "Submitted" : "Not answered"}</dd>
                    </div>
                  )}

                </dl>

                <div className="td-eng-description">
                  <h3>{wellness ? "Resource details" : survey ? "Question details" : "Description"}</h3>
                  <p>{selected.description || "No additional details."}</p>
                </div>

                {(safeExternalUrl(selected.metadata?.resource_url) ||
                  safeExternalUrl(categoryOf(selected))) && (

                  <a
                    className="td-eng-button td-eng-resource"
                    href={
                      safeExternalUrl(selected.metadata?.resource_url) ||
                      safeExternalUrl(categoryOf(selected))
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={16}/>
                    {wellness ? "View resource" : "Open linked resource"}
                  </a>

                )}

                {selected.due_date && !survey && (
                  <p className="td-eng-note">Due date: {dateText(selected.due_date)}</p>
                )}

                <RecordInteraction
                  key={selected.id}
                  record={selected}
                  interactions={interactions}
                  employees={employees}
                  userId={userId}
                  isManager={isManager}
                  onInteract={onInteract}
                />

                {isManager && (
                  <div className="td-eng-inspector-footer">
                    <button
                      type="button"
                      className="td-eng-danger"
                      onClick={() => onDelete(selected)}
                    >
                      <Trash2 size={15}/>Delete record
                    </button>
                  </div>
                )}

              </aside>

            ) : wide && (

              <aside className="td-eng-card td-eng-inspector">
                <div className="td-eng-empty">
                  <strong>Record details</strong>
                  <p>Select a record to view its details.</p>
                </div>
              </aside>

            )}
          </div>
        </>
      )}
    </section>
  );
}
