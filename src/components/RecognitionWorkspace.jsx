import EmployeeSelect from "./EmployeeSelect.jsx";

import {useEffect,useMemo,useRef,useState} from "react";

import {
  Trophy,Plus,MoreVertical,Heart,MessageSquare,
  ClipboardList,Search,RefreshCw,Download,
  ChevronRight,X,Trash2
} from "lucide-react";

import {canAccessWorkplaceModule} from "../lib/workplaceModules.js";
import {downloadCsv} from "../lib/reporting.js";
import EmployeeAvatar from "./EmployeeAvatar.jsx";
import RecordInteraction from "./RecordInteraction.jsx";

const ID = "culture.recognition";

const BADGES = [
  "Impact Award",
  "Team Player",
  "Problem Solver",
  "Culture Champion",
  "Innovator",
  "Detail Oriented"
];



const STATES = [
  "published","pending_approval","approved","open",
  "in_progress","blocked","done","rejected","archived"
];

const CONGRATS = "Congratulations!";

const badgeOf = r =>
  String(r.metadata?.badge || r.metadata?.field_value || "").trim();

const recipientOf = r => r.metadata?.recipient_id || "";

const pretty = s => s === "pending_approval"
  ? "In review"
  : String(s || "open").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());

const visibility = r =>
  r.visibility === "private" ? "Private" : "Company-wide";

const date = r => r.created_at
  ? new Date(r.created_at).toLocaleDateString("en-ZA",{
      day:"numeric",month:"short",year:"numeric"
    })
  : "—";

const time = r => Date.parse(r.created_at) || 0;

const closed = r => ["archived","done","rejected"].includes(r.status);

function Badge({record}) {
  const label = badgeOf(record);

  return label ? (
    <span className="td-rec-badge" data-badge={label}>
      <Trophy size={12}/>{label}
    </span>
  ) : <span>—</span>;
}

function Status({record}) {
  return (
    <span className="td-eng-status" data-status={record.status}>
      <i aria-hidden="true"/>{pretty(record.status)}
    </span>
  );
}

export default function RecognitionWorkspace({
  module,records=[],interactions=[],employees=[],
  userId,role,isManager,onCreate,onStatus,onDelete,
  onInteract,onNavigate,onRegisterLocalBack,onRefresh
}) {

  const root = useRef(null);
  const menu = useRef(null);
  const scroll = useRef(0);
  const formScroll = useRef(0);

  const [wide,setWide] = useState(false);

  const [query,setQuery] = useState("");
  const [badge,setBadge] = useState("all");
  const [scope,setScope] = useState("all");
  const [status,setStatus] = useState("all");
  const [sort,setSort] = useState("recent");

  const [selectedId,setSelectedId] = useState(null);
  const [detail,setDetail] = useState(false);
  const [create,setCreate] = useState(false);
  const [more,setMore] = useState(false);

  const [saving,setSaving] = useState(false);
  const [refreshing,setRefreshing] = useState(false);
  const [congratulating,setCongratulating] = useState(false);
  const [error,setError] = useState("");

  const [prefill,setPrefill] = useState("");
  const [congratulated,setCongratulated] = useState(null);

  const people = useMemo(
    () => new Map(employees.map(p => [p.id,p])),
    [employees]
  );

  const colleagues = employees.filter(p =>
    p.id !== userId && !p.is_banned
  );

  const eligible = employees.filter(p => !p.is_banned);

  const name = id => id
    ? people.get(id)?.display_name || "Employee"
    : "Not recorded";

  const items = useMemo(
    () => records.filter(r => r.module_id === ID),
    [records]
  );

  const issued = items.filter(r =>
    ["published","approved","done"].includes(r.status)
  );

  const givers = new Set(
    issued.map(r => r.created_by)
      .filter(id => eligible.some(p => p.id === id))
  );

  const badges = [...new Set(items.map(badgeOf).filter(Boolean))].sort();

  const metrics = [
    [
      "Recognitions given",
      issued.length,
      "Visible published, approved or completed records"
    ],
    [
      "Participation rate",
      eligible.length
        ? Math.round(givers.size/eligible.length*100)+"%"
        : "—",
      givers.size+" of "+eligible.length+" directory members gave visible recognition"
    ],
    [
      "Badges awarded",
      new Set(issued.map(badgeOf).filter(Boolean)).size,
      "Distinct badges in visible awards"
    ],
    [
      "Peer nominations",
      items.filter(r => r.status === "pending_approval").length,
      "Visible records in review"
    ]
  ];

  const filtered = items.filter(r =>
    (badge === "all" || badgeOf(r) === badge) &&
    (scope === "all" || r.visibility === scope) &&
    (status === "all" || r.status === status) &&
    [
      r.title,
      r.description,
      badgeOf(r),
      name(recipientOf(r)),
      name(r.created_by),
      people.get(recipientOf(r))?.job_title
    ].join(" ").toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a,b) =>
    sort === "oldest" ? time(a)-time(b) : time(b)-time(a)
  );

  const selected = filtered.find(r => r.id === selectedId)
    || (wide ? filtered[0] : null);

  const showDetails = !!selected && (wide || detail);

  const canCreate = !!(isManager || module.employeeCreate);

  const comments = selected
    ? interactions.filter(x =>
        x.record_id === selected.id && x.kind === "comment"
      )
    : [];

  const already = selected && (
    congratulated === selected.id ||
    comments.some(x =>
      x.employee_id === userId && x.body === CONGRATS
    )
  );

  const registerBack = onRegisterLocalBack;

  useEffect(() => {

    const update = () =>
      setWide((root.current?.clientWidth || 0) >= 900);

    update();

    if (typeof ResizeObserver !== "undefined" && root.current) {
      const observer = new ResizeObserver(update);
      observer.observe(root.current);
      return () => observer.disconnect();
    }

    window.addEventListener("resize",update);
    return () => window.removeEventListener("resize",update);

  },[]);

  const restore = ref =>
    requestAnimationFrame(() =>
      window.scrollTo({top:ref.current,behavior:"instant"})
    );

  const closeCreate = () => {
    setCreate(false);
    setError("");
    restore(formScroll);
  };

  const closeDetail = () => {
    setDetail(false);
    restore(scroll);
  };

  useEffect(() => registerBack?.(() => {

    if (saving) return true;

    if (more) {
      setMore(false);
      return true;
    }

    if (create) {
      closeCreate();
      return true;
    }

    if (!wide && showDetails) {
      closeDetail();
      return true;
    }

    return false;

  }),[registerBack,saving,more,create,wide,showDetails]);

  useEffect(() => {
    if (!more) return;

    const outside = e => {
      if (!menu.current?.contains(e.target)) setMore(false);
    };

    const escape = e => {
      if (e.key === "Escape") setMore(false);
    };

    document.addEventListener("pointerdown",outside);
    document.addEventListener("keydown",escape);

    return () => {
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("keydown",escape);
    };
  },[more]);

  useEffect(() => {

    if (!root.current || typeof MutationObserver === "undefined") return;

    const observer = new MutationObserver(changes => {

      for (const {target} of changes) {

        if (
          target.dataset.activityTarget === "true" &&
          target.dataset.recognitionId
        ) {
          setSelectedId(target.dataset.recognitionId);
          setDetail(true);
          setCreate(false);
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

  function navigate(id) {
    if (!saving && id !== ID && canAccessWorkplaceModule(id,role)) {
      setMore(false);
      onNavigate("suite",id);
    }
  }

  function choose(r) {
    if (!wide) {
      scroll.current = window.scrollY;
      window.scrollTo(0,0);
    }

    setSelectedId(r.id);
    setDetail(true);
  }

  function openCreate(id="") {

    if (!canCreate) return;

    formScroll.current = window.scrollY;

    setPrefill(colleagues.some(p => p.id === id) ? id : "");
    setCreate(true);
    setError("");

    window.scrollTo(0,0);
  }

  async function submit(e) {
    e.preventDefault();

    if (saving || !canCreate) return;

    setSaving(true);
    setError("");

    try {
      if (await onCreate(module,e)) closeCreate();
    } catch(e) {
      setError(e?.message || "Could not save recognition.");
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
    } catch(e) {
      setError(e?.message || "Could not refresh records.");
    } finally {
      setRefreshing(false);
    }
  }

  async function congratulate() {

    if (!selected || already || congratulating || closed(selected)) return;

    setCongratulating(true);
    setError("");

    try {
      if (await onInteract(selected.id,"comment",CONGRATS,null)) {
        setCongratulated(selected.id);
      }
    } catch(e) {
      setError(e?.message || "Could not post congratulations.");
    } finally {
      setCongratulating(false);
    }
  }

  function exportRows() {

    if (!isManager || !filtered.length) return;

    downloadCsv("techdev-recognition.csv",[
      [
        "Recipient","Recognition title","Badge",
        "Visibility","Status","Date given","Given by"
      ],
      ...filtered.map(r => [
        name(recipientOf(r)),
        r.title,
        badgeOf(r),
        visibility(r),
        pretty(r.status),
        date(r),
        name(r.created_by)
      ])
    ]);
  }

  function person(id,interactive=false) {

    return (
      <span className="td-rec-person">

        {id && (
          <EmployeeAvatar
            employeeId={id}
            interactive={interactive}
            size={28}
          />
        )}

        <span>
          <strong>{name(id)}</strong>

          {people.get(id)?.job_title && (
            <small>{people.get(id).job_title}</small>
          )}
        </span>

      </span>
    );
  }

  return (
    <section
      className="td-engagement-workspace td-recognition"
      ref={root}
      data-module-id={ID}
    >

      <header className="td-eng-page-header">

        <div className="td-eng-title-block">
          <p>Culture &amp; engagement / Recognition</p>

          <div className="td-eng-title-row">
            <h1>Recognition</h1>
            <span className="td-eng-count">{items.length} records</span>
          </div>
        </div>

        <div className="td-eng-header-actions">

          {canCreate && (
            <button
              type="button"
              className="td-eng-primary"
              onClick={() => openCreate()}
              disabled={create}
            >
              <Plus size={17}/>
              <span>Give Recognition</span>
            </button>
          )}

          {canAccessWorkplaceModule("culture.wellness",role) && (

            <div className="td-eng-menu" ref={menu}>

              <button
                type="button"
                className="td-eng-icon-button"
                aria-label="More options"
                aria-expanded={more}
                onClick={() => setMore(v => !v)}
              >
                <MoreVertical size={19}/>
              </button>

              {more && (
                <div className="td-eng-dropdown">
                  <button
                    type="button"
                    onClick={() => navigate("culture.wellness")}
                  >
                    <Heart size={16}/>
                    Wellness &amp; Resources
                  </button>
                </div>
              )}

            </div>
          )}
        </div>
      </header>

      {!create && (!showDetails || wide) && (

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

      

      {error && <p role="alert" className="td-eng-note">{error}</p>}

      {create ? (

        <section className="td-eng-card td-eng-create">

          <div className="td-eng-card-heading">
            <h2>Give Recognition</h2>

            <button
              type="button"
              className="td-eng-icon-button"
              aria-label="Cancel"
              disabled={saving}
              onClick={closeCreate}
            >
              <X size={18}/>
            </button>
          </div>

          <form className="td-eng-form" onSubmit={submit}>

            <label>
              <span>Recipient</span>

              <EmployeeSelect name="recipient_id" required defaultValue={prefill}>
                <option value="">Select a colleague</option>

                {colleagues.map(p => (
                  <option key={p.id} value={p.id}>{p.display_name}</option>
                ))}
              </EmployeeSelect>
            </label>

            <label>
              <span>Badge</span>

              <select name="module_value" required defaultValue="">
                <option value="">Choose an award</option>

                {BADGES.map(b => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </label>

            <label className="td-eng-full">
              <span>Recognition title</span>

              <input
                name="title"
                required
                maxLength={180}
                placeholder="What did your colleague achieve?"
              />
            </label>

            <label className="td-eng-full">
              <span>Message</span>

              <textarea
                name="description"
                maxLength={5000}
                rows={4}
                placeholder="Describe their contribution…"
              />
            </label>

            <label>
              <span>Visibility</span>

              <select name="visibility" defaultValue="company">
                <option value="company">Shared with the company</option>
                <option value="private">Only you and managers</option>
              </select>
            </label>

            <label>
              <span>Type</span>

              <select name="status" defaultValue="published">
                <option value="published">Publish recognition</option>
                <option value="pending_approval">Nomination for review</option>
              </select>
            </label>

            <div className="td-eng-form-actions td-eng-full">

              <button
                type="button"
                className="td-eng-button"
                disabled={saving}
                onClick={closeCreate}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="td-eng-primary"
                disabled={saving || !colleagues.length}
              >
                {saving ? "Saving…" : "Give Recognition"}
              </button>

            </div>
          </form>
        </section>

      ) : (

        <>

          {(!showDetails || wide) && (

            <div className="td-eng-toolbar">

              <label className="td-eng-search">

                <Search size={16}/>

                <input
                  aria-label="Search recognition"
                  placeholder="Filter recognition records…"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />

              </label>

              <select
                aria-label="Filter badge"
                value={badge}
                onChange={e => setBadge(e.target.value)}
              >
                <option value="all">All badges</option>

                {badges.map(b => (
                  <option key={b}>{b}</option>
                ))}
              </select>

              <select
                aria-label="Filter visibility"
                value={scope}
                onChange={e => setScope(e.target.value)}
              >
                <option value="all">All visibility</option>
                <option value="company">Company-wide</option>
                <option value="private">Private</option>
              </select>

              <select
                aria-label="Filter status"
                value={status}
                onChange={e => setStatus(e.target.value)}
              >
                <option value="all">All statuses</option>

                {STATES.map(s => (
                  <option key={s} value={s}>{pretty(s)}</option>
                ))}
              </select>

              <select
                aria-label="Sort recognition"
                value={sort}
                onChange={e => setSort(e.target.value)}
              >
                <option value="recent">Recent activity</option>
                <option value="oldest">Oldest first</option>
              </select>

              <div className="td-eng-toolbar-actions">

                {isManager && (
                  <button
                    type="button"
                    className="td-eng-button"
                    onClick={exportRows}
                    disabled={!filtered.length}
                  >
                    <Download size={15}/>Export Directory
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

            {(!showDetails || wide) && (

              <section className="td-eng-card td-eng-list">

                {!filtered.length ? (

                  <div className="td-eng-empty">
                    <Trophy size={26}/>

                    <strong>
                      {items.length ? "No matching recognition" : "No recognition yet"}
                    </strong>

                    <p>
                      {items.length
                        ? "Try another search or filter."
                        : "Celebrate a colleague's contribution."}
                    </p>

                    {canCreate && !items.length && (
                      <button
                        type="button"
                        className="td-eng-button"
                        onClick={() => openCreate()}
                      >
                        <Plus size={15}/>Give Recognition
                      </button>
                    )}
                  </div>

                ) : wide ? (

                  <table className="td-eng-table td-rec-table">

                    <thead>
                      <tr>
                        {[
                          "Recipient",
                          "Recognition title",
                          "Badge",
                          "Visibility",
                          "Status",
                          "Date given"
                        ].map(h => <th key={h}>{h}</th>)}
                      </tr>
                    </thead>

                    <tbody>

                      {filtered.map(r => (

                        <tr
                          key={r.id}
                          id={"workplace-"+r.id}
                          data-recognition-id={r.id}
                          data-selected={selected?.id === r.id ? "true" : undefined}
                          onClick={() => choose(r)}
                        >

                          <td>{person(recipientOf(r))}</td>

                          <td>
                            <button
                              type="button"
                              className="td-eng-record-title"
                              onClick={e => {
                                e.stopPropagation();
                                choose(r);
                              }}
                            >
                              {r.title}
                            </button>
                          </td>

                          <td><Badge record={r}/></td>

                          <td>{visibility(r)}</td>

                          <td><Status record={r}/></td>

                          <td>
                            {date(r)}
                            <small>{name(r.created_by)}</small>
                          </td>

                        </tr>
                      ))}
                    </tbody>
                  </table>

                ) : (

                  <div className="td-eng-mobile-list">

                    {filtered.map(r => (

                      <button
                        type="button"
                        className="td-eng-mobile-row td-rec-mobile-row"
                        key={r.id}
                        id={"workplace-"+r.id}
                        data-recognition-id={r.id}
                        onClick={() => choose(r)}
                      >

                        <span className="td-eng-mobile-copy">

                          {person(recipientOf(r))}

                          <strong>{r.title}</strong>

                          <span className="td-eng-mobile-meta">
                            <Badge record={r}/>
                            <Status record={r}/>
                          </span>

                          <small>
                            {name(r.created_by)} · {date(r)} · {visibility(r)}
                          </small>

                        </span>

                        <ChevronRight size={18}/>

                      </button>
                    ))}
                  </div>

                )}
              </section>
            )}

            {showDetails ? (

              <aside
                className="td-eng-card td-eng-inspector"
                key={selected.id}
                id={!wide ? "workplace-"+selected.id : undefined}
                data-recognition-id={!wide ? selected.id : undefined}
              >

                <div className="td-eng-card-heading">

                  <p className="td-eng-kicker">Recognition detail</p>

                  {!wide && (
                    <button
                      type="button"
                      className="td-eng-icon-button"
                      aria-label="Close details"
                      onClick={closeDetail}
                    >
                      <X size={18}/>
                    </button>
                  )}

                </div>

                <div className="td-rec-recipient">
                  {person(recipientOf(selected),true)}
                  <Badge record={selected}/>
                </div>

                <p className="td-eng-note">
                  Given by {name(selected.created_by)} · {date(selected)}
                </p>

                <div className="td-eng-card-heading">
                  <h2>{selected.title}</h2>
                </div>

                <dl className="td-eng-detail-grid">

                  <div>
                    <dt>Visibility</dt>
                    <dd>{visibility(selected)}</dd>
                  </div>

                  <div>
                    <dt>Status</dt>

                    <dd>
                      <select
                        aria-label="Recognition status"
                        disabled={!(isManager || selected.created_by === userId)}
                        value={selected.status}
                        onChange={e => onStatus(selected,e.target.value)}
                      >
                        {[...new Set([...STATES,selected.status])]
                          .map(s => (
                            <option key={s} value={s}>{pretty(s)}</option>
                          ))}
                      </select>
                    </dd>
                  </div>

                  <div>
                    <dt>Badge</dt>
                    <dd>{badgeOf(selected) || "Not recorded"}</dd>
                  </div>

                  <div>
                    <dt>Date given</dt>
                    <dd>{date(selected)}</dd>
                  </div>

                </dl>

                <div className="td-eng-description">
                  <h3>Recognition message</h3>
                  <p>{selected.description || "No additional message."}</p>
                </div>

                <RecordInteraction
                  record={selected}
                  interactions={interactions}
                  employees={employees}
                  userId={userId}
                  isManager={isManager}
                  onInteract={onInteract}
                />

                <div className="td-rec-detail-actions">

                  <button
                    type="button"
                    className="td-eng-button"
                    onClick={congratulate}
                    disabled={already || congratulating || closed(selected)}
                  >
                    <Trophy size={15}/>

                    {already
                      ? "Congratulated"
                      : congratulating ? "Posting…" : "Congratulate"}
                  </button>

                  {canCreate && (
                    <button
                      type="button"
                      className="td-eng-primary"
                      onClick={() => openCreate(recipientOf(selected))}
                    >
                      <Plus size={15}/>Give Recognition
                    </button>
                  )}

                </div>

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
                  <Trophy size={22}/>
                  <strong>Recognition details</strong>
                  <p>Select a recognition to view it.</p>
                </div>

              </aside>

            )}
          </div>
        </>
      )}
    </section>
  );
}
