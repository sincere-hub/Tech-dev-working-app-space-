import {Plus,Search,Download,X,ChevronRight,ClipboardList} from "lucide-react";
import {downloadCsv} from "../lib/reporting.js";
import EmployeeSelect from "./EmployeeSelect.jsx";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import { supabase } from "../lib/supabase.js";
import EmployeeAvatar from "./EmployeeAvatar.jsx";
import "./onboarding-workspace.css";
import OnboardingActions from "./OnboardingActions.jsx";

const stages = {
  prepare: "Before day one",
  day1: "Day one",
  week1: "First week",
  month1: "First month",
};

const freshChecklist = () => [
  [
    "Prepare workspace and approved accounts",
    "prepare",
    "hr",
    -1,
    "Arrange the equipment and access needed for the role.",
  ],
  [
    "Check your profile and sign-in",
    "day1",
    "employee",
    0,
    "Confirm your name, role and contact details with HR.",
  ],
  [
    "Read the company welcome guide",
    "day1",
    "employee",
    0,
    "Find the welcome guide and policies in Docs & wiki. Ask HR if you need help.",
  ],
  [
    "Introduce the manager and buddy",
    "day1",
    "hr",
    0,
    "Introduce the employee to their manager and their first point of contact.",
  ],
  [
    "Learn attendance, tasks and notices",
    "week1",
    "employee",
    2,
    "Practise clocking in and out, opening assigned tasks, and reading company notices.",
  ],
  [
    "Confirm equipment and tool access",
    "week1",
    "hr",
    2,
    "Check that the employee can access the tools their role requires.",
  ],
  [
    "Discuss your first-week goals",
    "week1",
    "employee",
    5,
    "Meet your manager and agree on your first responsibilities and support needs.",
  ],
  [
    "Hold the first-month check-in",
    "month1",
    "hr",
    29,
    "Discuss progress, answer questions and agree on next steps.",
  ],
].map(([title, phase, owner, day, instructions]) => ({
  title,
  phase,
  owner,
  day,
  instructions,
}));

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Johannesburg",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const displayDate = value =>
  value
    ? new Date(value + "T12:00:00+02:00").toLocaleDateString(
        "en-ZA",
        {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "Africa/Johannesburg",
        },
      )
    : "";

const tasksOf = plan =>
  [...(plan?.tasks || [])].sort(
    (a, b) => a.position - b.position,
  );

export default function OnboardingWorkspace({
  employees = [],
  userId,
  isManager,
  records = [],
  onNavigate,onRegisterLocalBack,
}) {
  const [plans, setPlans] = useState([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [draft, setDraft] = useState(freshChecklist);
    /* TD_ONBOARDING_JOURNEYS_V1 */

    const root=useRef(null);
    const scroll=useRef(0);
    const formScroll=useRef(0);

    const [wide,setWide]=useState(false);
    const [tab,setTab]=useState("journeys");
    const [building,setBuilding]=useState(false);
    const [detail,setDetail]=useState(false);

    const [query,setQuery]=useState("");
    const [statusFilter,setStatusFilter]=useState("all");
    const [stageFilter,setStageFilter]=useState("all");
    const [ownerFilter,setOwnerFilter]=useState("all");
  

  const requestId = useRef(null);

  const manager = isManager === true;

  const person = id =>
    employees.find(row => row.id === id);

  
    const dateNow=today();

    const summary=row=>{

      const all=tasksOf(row);

      const open=all
        .filter(t=>!t.completed_at)
        .sort((a,b)=>
          a.due_date.localeCompare(b.due_date) ||
          a.position-b.position
        );

      const done=all.length-open.length;
      const late=open.filter(t=>t.due_date<dateNow).length;
      const help=open.filter(t=>t.help_note?.trim()).length;
      const next=open[0];

      const status=
        row.archived?"Archived":
        all.length&&!open.length?"Completed":
        late||help?"Needs attention":
        row.start_date>dateNow?"Upcoming":
        "On track";

      return {
        row,all,done,late,help,next,status,
        progress:all.length?
          Math.round(done*100/all.length):0
      };
    };

    const summaries=plans.map(summary);

    const available=summaries.filter(({row,status,next})=>
      (showArchived||!row.archived)&&
      (statusFilter==="all"||status===statusFilter)&&
      (stageFilter==="all"||next?.phase===stageFilter)&&
      (ownerFilter==="all"||next?.owner===ownerFilter)&&
      [
        person(row.employee_id)?.display_name,
        person(row.employee_id)?.job_title,
        next?.title
      ].join(" ").toLowerCase().includes(query.trim().toLowerCase())
    ).map(item=>item.row);
  

  const plan =
    available.find(row => row.id === selected) ||
    available[0];

  const tasks = tasksOf(plan);

  const completed = tasks.filter(
    task => task.completed_at,
  ).length;

  const percentage = tasks.length
    ? Math.round((completed * 100) / tasks.length)
    : 0;

  const overdue = tasks.filter(
    task => !task.completed_at && task.due_date < today(),
  ).length;

  const legacy = records.filter(
    row => row.module_id === "people.onboarding",
  );

  async function load(signal) {
    const { data, error: failure } = await supabase
      .from("td_onboarding_plans")
      .select("*,tasks:td_onboarding_tasks(*)")
      .order("created_at", { ascending: false })
      .limit(100)
      .abortSignal(
        signal || new AbortController().signal,
      );

    if (failure) {
      const needsSetup = [
        "42P01",
        "PGRST200",
        "PGRST205",
      ].includes(failure.code);

      throw new Error(
        needsSetup
          ? "Onboarding is not configured yet. Run supabase/onboarding.sql in the SQL Editor."
          : "Could not load onboarding. Check your connection and try Refresh.",
      );
    }

    if (!signal?.aborted) {
      setPlans(data || []);
    }
  }

  useEffect(() => {
    const abort = new AbortController();

    load(abort.signal)
      .catch(failure => {
        if (!abort.signal.aborted) {
          setError(failure.message);
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) {
          setLoading(false);
        }
      });

    return () => abort.abort();
  }, [userId]);

  async function refresh() {
    setLoading(true);
    setError("");

    try {
      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  function edit(index, key, value) {
    setDraft(rows =>
      rows.map((row, i) =>
        i === index
          ? { ...row, [key]: value }
          : row,
      ),
    );
  }

  async function create(event) {
    event.preventDefault();

    if (!manager || busy) return;

    const form = event.currentTarget;
    const fields = new FormData(form);

    setBusy("create");
    setError("");
    setNotice("");

    try {
      if (!requestId.current) {
        requestId.current = crypto.randomUUID();
      }

      const { data, error: failure } =
        await supabase.rpc("td_onboarding_create", {
          p_id: requestId.current,
          p_employee: fields.get("employee"),
          p_start: fields.get("start"),
          p_tasks: draft,
        });

      if (failure) {
        throw new Error(failure.message);
      }

      requestId.current = null;
      form.reset();
      setDraft(freshChecklist());
      setSelected(data);

   setShowArchived(false);
   setQuery("");
   setStatusFilter("all");
   setStageFilter("all");
   setOwnerFilter("all");

   setTab("journeys");
   setBuilding(false);
   setDetail(true);

   requestAnimationFrame(()=>
     window.scrollTo({
       top:formScroll.current,
       behavior:"instant"
     })
   );
      setNotice(
        "Onboarding assigned. The employee can now open their checklist.",
      );

      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy("");
    }
  }

  async function change(task) {
    if (busy) return;

    setBusy(task.id);
    setError("");
    setNotice("");

    try {
      const { error: failure } = await supabase.rpc(
        "td_onboarding_set_task",
        {
          p_task: task.id,
          p_done: !task.completed_at,
        },
      );

      if (failure) {
        throw new Error(failure.message);
      }

      setNotice(
        task.completed_at
          ? "Task reopened."
          : "Task completed.",
      );

      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy("");
    }
  }

  async function archive() {
    if (!plan || busy) return;

    const confirmed = window.confirm(
      "Archive this journey? Its checklist will be kept and become read-only.",
    );

    if (!confirmed) return;

    setBusy("archive");
    setError("");

    try {
      const { error: failure } = await supabase.rpc(
        "td_onboarding_archive",
        { p_plan: plan.id },
      );

      if (failure) {
        throw new Error(failure.message);
      }

      setNotice(
        "Journey archived. You can assign a new journey to this employee.",
      );

      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy("");
    }
  }



  useEffect(()=>{

    const update=()=>
      setWide((root.current?.clientWidth||0)>=1000);

    update();

    if(typeof ResizeObserver!=="undefined"&&root.current){
      const observer=new ResizeObserver(update);
      observer.observe(root.current);
      return()=>observer.disconnect();
    }

    window.addEventListener("resize",update);
    return()=>window.removeEventListener("resize",update);

  },[]);

  const restore=ref=>
    requestAnimationFrame(()=>
      window.scrollTo({
        top:ref.current,
        behavior:"instant"
      })
    );

  const closeBuilder=()=>{
    setBuilding(false);
    restore(formScroll);
  };

  const closeDetail=()=>{
    setDetail(false);
    restore(scroll);
  };

  useEffect(()=>onRegisterLocalBack?.(()=>{

    if(busy)return true;

    if(building){
      closeBuilder();
      return true;
    }

    if(!wide&&detail){
      closeDetail();
      return true;
    }

    if(tab!=="journeys"){
      setTab("journeys");
      return true;
    }

    return false;

  }),[onRegisterLocalBack,busy,building,wide,detail,tab]);

  const unarchived=summaries.filter(x=>!x.row.archived);

  const active=unarchived.filter(
    x=>x.status!=="Completed"
  );

  const total=unarchived.reduce(
    (n,x)=>n+x.all.length,0
  );

  const done=unarchived.reduce(
    (n,x)=>n+x.done,0
  );

  const attention=active.filter(
    x=>x.late||x.help
  ).length;

  const localDate=value=>
    new Intl.DateTimeFormat("en-CA",{
      timeZone:"Africa/Johannesburg",
      year:"numeric",
      month:"2-digit",
      day:"2-digit"
    }).format(new Date(value));

  const duration=summaries
    .filter(x=>x.all.length&&x.done===x.all.length)
    .map(x=>{

      const last=x.all
        .map(t=>Date.parse(t.completed_at))
        .reduce((a,b)=>Math.max(a,b),0);

      return Math.max(
        0,
        (
          Date.parse(localDate(last))-
          Date.parse(x.row.start_date)
        )/86400000
      );

    }).filter(Number.isFinite);

  const metrics=[
    [
      manager?"Active journeys":"My active journeys",
      active.length,
      "Unfinished, non-archived journeys"
    ],
    [
      "Completion rate",
      total?Math.round(done*100/total)+"%":"—",
      done+" of "+total+" visible steps completed"
    ],
    [
      "Needs attention",
      attention,
      "Journeys with overdue steps or help requests"
    ],
    [
      "Avg. time to onboard",
      duration.length?
        (duration.reduce((a,b)=>a+b,0)/duration.length)
          .toFixed(1)+" days":"—",
      "Based on completed visible journeys"
    ]
  ];

  const filtered=available.map(summary);

  const showDetail=!!plan&&(wide||detail);

  function clear(){
    setQuery("");
    setStatusFilter("all");
    setStageFilter("all");
    setOwnerFilter("all");
    setShowArchived(false);
  }

  function selectJourney(id,reset=false){

    if(busy||building)return;

    if(reset)clear();

    if(!wide){
      scroll.current=window.scrollY;
      window.scrollTo(0,0);
    }

    setSelected(id);
    setDetail(true);
    setTab("journeys");
  }

  function openBuilder(){

    if(!manager||busy)return;

    formScroll.current=window.scrollY;

    requestId.current=null;

    setDraft(freshChecklist());
    setBuilding(true);
    setTab("journeys");
    setError("");

    if(!wide)window.scrollTo(0,0);
  }

  function switchTab(next){

    if(busy)return;

    if(
      building&&
      !window.confirm("Discard the unassigned checklist?")
    )return;

    setBuilding(false);
    setDetail(false);

    if(next==="hr")clear();

    setTab(next);
  }

  function exportJourneys(){

    if(!manager||!filtered.length)return;

    downloadCsv("techdev-onboarding-journeys.csv",[
      [
        "Colleague","Role","First day",
        "Completed steps","Total steps",
        "Current task","Current due date","Status"
      ],

      ...filtered.map(x=>[
        person(x.row.employee_id)?.display_name||"Employee",
        person(x.row.employee_id)?.job_title||"",
        x.row.start_date,
        x.done,
        x.all.length,
        x.next?.title||"",
        x.next?.due_date||"",
        x.status
      ])
    ]);
  }

  function colleague(row){

    return (
      <span className="td-onb-colleague">

        <EmployeeAvatar
          employeeId={row.employee_id}
          interactive={false}
        />

        <span>
          <strong>
            {person(row.employee_id)?.display_name||"Employee"}
          </strong>

          <small>
            {person(row.employee_id)?.job_title||"Employee"}
          </small>
        </span>

      </span>
    );
  }

  function statusPill(x){

    return (
      <span
        className="td-eng-status"
        data-status={
          x.status==="Completed"?"done":
          x.status==="On track"?"published":
          x.status==="Needs attention"?"blocked":"open"
        }
      >
        {x.status}
      </span>
    );
  }

  function progress(x){

    return (
      <span className="td-onb-progress">

        <small>
          {x.next?stages[x.next.phase]:"Complete"}
        </small>

        <progress
          value={x.done}
          max={x.all.length||1}
          aria-label="Journey progress"
        />

        <small>
          {x.done}/{x.all.length} steps · {x.progress}%
        </small>

      </span>
    );
  }

  const support=showOverview=>(

    <OnboardingActions
      key={(plan?.id||"empty")+":"+showOverview}
      plans={plans}
      plan={plan}
      employees={employees}
      userId={userId}
      isManager={manager}
      showOverview={showOverview}
      onSelect={id=>selectJourney(id,true)}
      onRefresh={refresh}
    />

  );

  const builder=(

    <section className="ob-panel td-eng-card td-onb-builder">

      <div className="td-eng-card-heading">

        <h2>Journey builder · New assignment</h2>

        <button
          type="button"
          className="td-eng-icon-button"
          aria-label="Cancel"
          disabled={!!busy}
          onClick={closeBuilder}
        >
          <X size={18}/>
        </button>

      </div>

      <p className="ob-muted">
        TechDev Essentials · customise the checklist before assigning.
      </p>

<form onSubmit={create} onInvalid={event=>event.target.closest("details")?.setAttribute("open","")}>
            <fieldset disabled={!!busy}>
              <div className="ob-fields">
                <label>
                  New colleague
                  <EmployeeSelect
                    name="employee"
                    defaultValue=""
                    required
                  >
                    <option value="">
                      Choose an employee
                    </option>

                    {employees
                      .filter(row => !row.is_banned)
                      .map(row => (
                        <option
                          key={row.id}
                          value={row.id}
                        >
                          {row.display_name}
                        </option>
                      ))}
                  </EmployeeSelect>
                </label>

                <label>
                  First day
                  <input
                    name="start"
                    type="date"
                    defaultValue={today()}
                    required
                  />
                </label>
              </div>

              <p className="ob-muted">
                Due dates use calendar days relative to the
                first day. Review the tasks before assigning.
              </p>

              <div className="ob-draft">
                {draft.map((item, index) => (
                  <details key={index}>
                    <summary>
                      {index + 1}.{" "}
                      {item.title || "Untitled task"}
                    </summary>

                    <div className="ob-fields">
                      <label>
                        Task title
                        <input
                          value={item.title}
                          maxLength={160}
                          required
                          onChange={event =>
                            edit(
                              index,
                              "title",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label>
                        Stage
                        <select
                          value={item.phase}
                          onChange={event =>
                            edit(
                              index,
                              "phase",
                              event.target.value,
                            )
                          }
                        >
                          {Object.entries(stages).map(
                            ([key, label]) => (
                              <option
                                key={key}
                                value={key}
                              >
                                {label}
                              </option>
                            ),
                          )}
                        </select>
                      </label>

                      <label>
                        Responsible
                        <select
                          value={item.owner}
                          onChange={event =>
                            edit(
                              index,
                              "owner",
                              event.target.value,
                            )
                          }
                        >
                          <option value="employee">
                            Employee
                          </option>
                          <option value="hr">
                            HR / manager
                          </option>
                        </select>
                      </label>

                      <label>
                        Days after first day
                        <input
                          type="number"
                          min={-30}
                          max={180}
                          value={item.day}
                          required
                          onChange={event =>
                            edit(
                              index,
                              "day",
                              event.target.value === ""
                                ? ""
                                : Number(
                                    event.target.value,
                                  ),
                            )
                          }
                        />
                      </label>

                      <label className="ob-wide">
                        Instructions
                        <textarea
                          maxLength={1000}
                          value={item.instructions}
                          onChange={event =>
                            edit(
                              index,
                              "instructions",
                              event.target.value,
                            )
                          }
                        />
                      </label>
                    </div>

                    <button
                      className="ob-outline"
                      type="button"
                      disabled={draft.length === 1}
                      onClick={() =>
                        setDraft(rows =>
                          rows.filter(
                            (_, i) => i !== index,
                          ),
                        )
                      }
                    >
                      Remove task
                    </button>
                  </details>
                ))}
              </div>

              <button
                className="ob-outline"
                type="button"
                disabled={draft.length >= 50}
                onClick={() =>
                  setDraft(rows => [
                    ...rows,
                    {
                      title: "",
                      phase: "week1",
                      owner: "employee",
                      day: 5,
                      instructions: "",
                    },
                  ])
                }
              >
                Add task
              </button>

              <button
                className="ob-primary"
                type="submit"
              >
                {busy === "create"
                  ? "Assigning…"
                  : "Assign onboarding"}
              </button>
            </fieldset>
          </form>

    </section>

  );

  const inspector=(

    <aside className="td-onb-inspector">

      <div className="td-eng-card ob-panel">

        <div className="td-eng-card-heading">

          <h2>Journey details</h2>

          {!wide&&tab==="journeys"&&(
            <button
              type="button"
              className="td-eng-icon-button"
              aria-label="Close journey"
              onClick={closeDetail}
            >
              <X size={18}/>
            </button>
          )}

        </div>

        {!plan&&<p>Select a journey to view its checklist.</p>}

      </div>

      {tab!=="hr"&&plan&&support(false)}

      {plan && (
        <>
          <div className="ob-panel ob-person">
            <EmployeeAvatar
              employeeId={plan.employee_id}
              size={52}
            />

            <div>
              <p className="ob-eyebrow">
                {plan.archived
                  ? "ARCHIVED JOURNEY"
                  : "ONBOARDING JOURNEY"}
              </p>

              <h3>
                {person(plan.employee_id)?.display_name ||
                  "New colleague"}
              </h3>

              <p>
                First day · {displayDate(plan.start_date)}
              </p>
            </div>

            <span className="ob-pill">
              {completed === tasks.length && tasks.length
                ? "Completed"
                : "In progress"}
            </span>
          </div>

          <div className="ob-metrics">
            <div className="ob-panel">
              <span>Progress</span>
              <strong>{percentage}%</strong>

              <progress
                value={completed}
                max={tasks.length || 1}
                aria-label="Onboarding completion"
              />

              <small>
                {completed} of {tasks.length} completed
              </small>
            </div>

            <div className="ob-panel">
              <span>
                {plan.archived ? "Unfinished" : "Overdue"}
              </span>

              <strong>
                {plan.archived
                  ? tasks.length - completed
                  : overdue}
              </strong>

              <small>
                {plan.archived
                  ? "When archived"
                  : "Needs attention"}
              </small>
            </div>

            <button
              className="ob-panel ob-resource"
              type="button"
              onClick={() =>
                onNavigate("suite", "collaboration.docs")
              }
            >
              <ArrowUpRight
                size={20}
                aria-hidden="true"
              />
              <strong>Docs &amp; wiki</strong>
              <span>
                Company guides and useful references
              </span>
            </button>
          </div>

          {Object.entries(stages).map(([key, label]) => (
            <section
              className="ob-panel ob-stage"
              key={key}
            >
              <header>
                <h3>{label}</h3>

                <small>
                  {
                    tasks.filter(
                      task =>
                        task.phase === key &&
                        task.completed_at,
                    ).length
                  }
                  /
                  {
                    tasks.filter(
                      task => task.phase === key,
                    ).length
                  }{" "}
                  done
                </small>
              </header>

              {tasks
                .filter(task => task.phase === key)
                .map(task => {
                  const allowed =
                    !plan.archived &&
                    (task.owner === "hr"
                      ? manager
                      : plan.employee_id === userId);

                  const late =
                    !plan.archived &&
                    !task.completed_at &&
                    task.due_date < today();

                  return (
                    <article
                      className="ob-task"
                      id={`onboarding-task-${task.id}`}
                      key={task.id}
                      data-done={!!task.completed_at}
                    >
                      <input
                        type="checkbox"
                        checked={!!task.completed_at}
                        disabled={!!busy || !allowed}
                        aria-label={`${
                          task.completed_at
                            ? "Reopen"
                            : "Complete"
                        }: ${task.title}`}
                        onChange={() => change(task)}
                      />

                      <div>
                        <h4>{task.title}</h4>
                        <p>{task.instructions}</p>

                        <div className="ob-task-meta">
                          <span>
                            {task.owner === "hr"
                              ? "HR / manager"
                              : "Employee"}
                          </span>

                          <span
                            className={
                              late ? "ob-late" : ""
                            }
                          >
                            {late ? "Overdue · " : "Due "}
                            {displayDate(task.due_date)}
                          </span>

                          {task.completed_at && (
                            <span className="ob-done">
                              <CheckCircle2
                                size={14}
                                aria-hidden="true"
                              />
                              Completed ·{" "}
                              {person(task.completed_by)
                                ?.display_name ||
                                "Team member"}
                            </span>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
            </section>
          ))}

          {manager && !plan.archived && (
            <button
              className="ob-outline"
              type="button"
              disabled={!!busy}
              onClick={archive}
            >
              Archive journey
            </button>
          )}
        </>
      )}



    </aside>

  );

  return (

    <section
      ref={root}
      className="td-onboarding td-engagement-workspace td-onboarding-premium"
      data-module-id="people.onboarding"
    >

      <header className="td-eng-page-header">

        <div className="td-eng-title-block">

          <p>People &amp; culture / Onboarding journeys</p>

          <div className="td-eng-title-row">

            <h1>Onboarding Journeys</h1>

            <span className="td-eng-count">
              {active.length} active
            </span>

          </div>

        </div>

        <div className="td-eng-header-actions">

          {manager&&(
            <button
              type="button"
              className="td-eng-primary"
              disabled={building||!!busy||loading}
              onClick={openBuilder}
            >
              <Plus size={17}/>Create Journey
            </button>
          )}

          <button
            type="button"
            className="td-eng-icon-button"
            aria-label="Refresh"
            disabled={loading||!!busy}
            onClick={refresh}
          >
            <RefreshCw
              size={17}
              className={loading?"td-eng-spinning":""}
            />
          </button>

        </div>

      </header>

      {loading&&(
        <p role="status" className="ob-muted">
          Loading onboarding journeys…
        </p>
      )}

      {error&&<p className="ob-error" role="alert">{error}</p>}

      {notice&&<p className="ob-notice" role="status">{notice}</p>}

      {(!building&&!showDetail||wide||tab!=="journeys")&&(

        <div className="td-eng-stats">

          {metrics.map(([title,value,caption])=>(

            <article className="td-eng-stat" key={title}>
              <p>{title}</p>
              <strong>{value}</strong>
              <small>{caption}</small>
            </article>

          ))}

        </div>

      )}

      {manager&&(

        <nav className="td-eng-tabs" aria-label="Onboarding views">

          {[
            ["journeys","Journeys"],
            ["templates","Templates"],
            ["hr","HR Overview"]
          ].map(([id,label])=>(

            <button
              type="button"
              key={id}
              aria-current={tab===id?"page":undefined}
              onClick={()=>switchTab(id)}
            >
              {label}

              {id==="journeys"&&(
                <small>{unarchived.length}</small>
              )}

            </button>

          ))}

        </nav>

      )}

      {tab==="templates"&&manager?(

        <section className="ob-panel td-eng-card td-onb-template">

          <div className="td-eng-card-heading">

            <h2>TechDev Essentials Journey</h2>

            <button
              type="button"
              className="td-eng-primary"
              disabled={!!busy||loading}
              onClick={openBuilder}
            >
              <Plus size={16}/>Use template
            </button>

          </div>

          <p className="ob-muted">
            {freshChecklist().length} onboarding steps · built-in checklist
          </p>

          {freshChecklist().map((item,index)=>(

            <article className="td-onb-template-row" key={index}>

              <span>

                <strong>{index+1}. {item.title}</strong>

                <small>
                  {stages[item.phase]} ·
                  {" "+(item.owner==="hr"?"HR / manager":"Employee")}
                </small>

              </span>

              <small>Day {item.day}</small>

            </article>

          ))}

        </section>

      ):tab==="hr"&&manager?(

        <div className={"td-eng-content"+(wide?" td-eng-wide":"")}>

          <div className="td-onb-inspector">
            {support(true)}
          </div>

          {inspector}

        </div>

      ):(

        <>

          {(!building&&!showDetail||wide)&&(

            <div className="td-eng-toolbar">

              <label className="td-eng-search">

                <Search size={16}/>

                <input
                  aria-label="Filter journeys"
                  placeholder="Filter journeys…"
                  value={query}
                  onChange={e=>setQuery(e.target.value)}
                />

              </label>

              <select
                aria-label="Status"
                value={statusFilter}
                onChange={e=>{
                  setStatusFilter(e.target.value);
                  if(e.target.value==="Archived")setShowArchived(true);
                }}
              >

                <option value="all">All statuses</option>

                {[
                  "On track","Needs attention","Upcoming",
                  "Completed","Archived"
                ].map(v=><option key={v}>{v}</option>)}

              </select>

              <select
                aria-label="Stage"
                value={stageFilter}
                onChange={e=>setStageFilter(e.target.value)}
              >

                <option value="all">All stages</option>

                {Object.entries(stages).map(([k,v])=>(
                  <option key={k} value={k}>{v}</option>
                ))}

              </select>

              <select
                aria-label="Current task owner"
                value={ownerFilter}
                onChange={e=>setOwnerFilter(e.target.value)}
              >
                <option value="all">All task owners</option>
                <option value="employee">Employee</option>
                <option value="hr">HR / manager</option>
              </select>

              <label className="ob-archive">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={e=>setShowArchived(e.target.checked)}
                />
                Include archived
              </label>

              {(query||
                statusFilter!=="all"||
                stageFilter!=="all"||
                ownerFilter!=="all"||
                showArchived)&&(

                <button
                  type="button"
                  className="td-eng-button"
                  onClick={clear}
                >
                  Clear filters
                </button>

              )}

              {manager&&(

                <div className="td-eng-toolbar-actions">

                  <button
                    type="button"
                    className="td-eng-button"
                    disabled={!filtered.length}
                    onClick={exportJourneys}
                  >
                    <Download size={15}/>Export Journeys
                  </button>

                </div>

              )}

            </div>

          )}

          <div className={"td-eng-content"+(wide?" td-eng-wide":"")}>

            {(!building&&!showDetail||wide)&&(

              <section className="td-eng-card td-eng-list">

                {!filtered.length?(

                  <div className="td-eng-empty">

                    <ClipboardList size={25}/>

                    <strong>
                      {loading?"Loading journeys…":
                        plans.length?"No matching journeys":
                        "No journeys assigned yet"}
                    </strong>

                    <p>
                      {plans.length?"Try changing your filters.":
                        manager?"Create a journey to welcome a new colleague.":
                        "Your manager will assign your onboarding checklist here."}
                    </p>

                    {manager&&!loading&&!plans.length&&(

                      <button
                        type="button"
                        className="td-eng-primary"
                        onClick={openBuilder}
                      >
                        <Plus size={15}/>Create Journey
                      </button>

                    )}

                  </div>

                ):wide?(

                  <table className="td-eng-table td-onb-table">

                    <thead>

                      <tr>

                        {[
                          "Colleague / role",
                          "Stage progress",
                          "Current task",
                          "Due date",
                          "Status"
                        ].map(h=><th key={h}>{h}</th>)}

                      </tr>

                    </thead>

                    <tbody>

                      {filtered.map(x=>(

                        <tr
                          key={x.row.id}
                          data-selected={
                            !building&&plan?.id===x.row.id?
                              "true":undefined
                          }
                          onClick={()=>selectJourney(x.row.id)}
                        >

                          <td>

                            <button
                              type="button"
                              className="td-onb-person-button"
                              disabled={building||!!busy}
                              onClick={e=>{
                                e.stopPropagation();
                                selectJourney(x.row.id);
                              }}
                            >
                              {colleague(x.row)}
                            </button>

                          </td>

                          <td>{progress(x)}</td>

                          <td>
                            {x.next?.title||"All steps completed"}
                          </td>

                          <td>
                            {displayDate(x.next?.due_date)||"—"}
                          </td>

                          <td>{statusPill(x)}</td>

                        </tr>

                      ))}

                    </tbody>

                  </table>

                ):(

                  <div className="td-eng-mobile-list">

                    {filtered.map(x=>(

                      <button
                        type="button"
                        className="td-eng-mobile-row"
                        key={x.row.id}
                        onClick={()=>selectJourney(x.row.id)}
                      >

                        <span className="td-eng-mobile-copy">

                          {colleague(x.row)}

                          {progress(x)}

                          <span>
                            {x.next?.title||"All steps completed"}
                          </span>

                          <span className="td-eng-mobile-meta">

                            {statusPill(x)}

                            <span>
                              {displayDate(x.next?.due_date)||
                                "No outstanding due date"}
                            </span>

                          </span>

                        </span>

                        <ChevronRight size={18}/>

                      </button>

                    ))}

                  </div>

                )}

              </section>

            )}

            {building?builder:showDetail?inspector:wide?(

              <aside className="td-eng-card td-eng-inspector">

                <div className="td-eng-empty">
                  <strong>Journey details</strong>
                  <p>Select a colleague's journey.</p>
                </div>

              </aside>

            ):null}

          </div>

        </>

      )}

      {manager&&plans.length===100&&(
        <small className="ob-muted">
          Showing the 100 most recent visible journeys.
        </small>
      )}

      {!!legacy.length&&(

        <details className="ob-panel">

          <summary>
            Earlier onboarding notes ({legacy.length})
          </summary>

          {legacy.map(row=>(

            <article key={row.id}>
              <h4>{row.title}</h4>
              <p>{row.description}</p>
            </article>

          ))}

        </details>

      )}

    </section>

  );
}
