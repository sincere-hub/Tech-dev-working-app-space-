import "./calm-avatar-fix.css";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCheck,
  ChevronDown,
  FileText,
} from "lucide-react";
import EmployeeAvatar from "./EmployeeAvatar.jsx";

const statuses = {
  todo: "To do",
  in_progress: "In progress",
  done: "Completed",
};

function partsFor(now, options) {
  return new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg",
    ...options,
  }).formatToParts(now);
}

function dayKey(now) {
  const parts = partsFor(now, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return ["year", "month", "day"]
    .map(key => parts.find(part => part.type === key).value)
    .join("-");
}

function dueLabel(value, now) {
  if (!value) return "No due date";

  const key = value.slice(0, 10);

  if (key === dayKey(now)) return "Today";

  const parsed = new Date(`${key}T12:00:00+02:00`);

  if (Number.isNaN(parsed.getTime())) return "No due date";

  const formatted = new Intl.DateTimeFormat("en-ZA", {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Johannesburg",
  }).format(parsed);

  return `${key < dayKey(now) ? "Overdue · " : ""}${formatted}`;
}

function taskOrder(a, b) {
  return (
    (a.due_date || "9999").localeCompare(b.due_date || "9999") ||
    a.title.localeCompare(b.title)
  );
}

function useDayClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    function update() {
      if (!document.hidden) setNow(new Date());
    }

    const timer = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return now;
}

function TaskItem({
  task,
  now,
  onTask,
  onClaim,
  canEdit = true,
  employee,
  taskPage = false,
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);

  const claimable = !task.assignee_id && !!onClaim;

  const overdue = Boolean(

    task.status !== "done" &&
    task.due_date &&
    task.due_date.slice(0,10) < dayKey(now)

  );

  const dueToday = Boolean(

    task.status !== "done" &&
    task.due_date &&
    task.due_date.slice(0,10) === dayKey(now)

  );

  const deadline = task.due_date

    ? task.status === "done"
      ? "Due " + task.due_date.slice(0,10)
      : dueToday
        ? "Due today"
        : overdue
          ? dueLabel(task.due_date,now)
          : "Due " + dueLabel(task.due_date,now)

    : "No due date";

  async function act(action) {
    if (locked.current) return;

    locked.current = true;
    setBusy(true);
    setError("");

    try {
      await action();
    } catch (failure) {
      setError(
        failure?.message ||
          "Could not update this task. Please try again."
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <li
      className={`calm-task${task.status === "done" ? " is-done" : ""}`}
      aria-busy={busy}
    >
      <div className="calm-task-line">
        <button
          type="button"
          className="calm-check"
          disabled={busy || !canEdit || claimable || !onTask}
          aria-pressed={task.status === "done"}
          aria-label={`Mark ${task.title} as ${
            task.status === "done" ? "to do" : "completed"
          }`}
          onClick={() =>
            void act(() =>
              onTask(task, task.status === "done" ? "todo" : "done")
            )
          }
        >
          {task.status === "done" && (
            <Check size={15} aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          className="calm-task-open"
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          <span>
            <strong>{task.title}</strong>
            

            {taskPage ? (

              <span className="td-task-metadata">

                <small className={
                  "td-task-deadline" +
                  (overdue?" is-overdue":"") +
                  (dueToday?" is-today":"")
                }>

                  {deadline}

                </small>

                <small className={
                  "td-task-priority" +
                  (task.priority==="high"
                    ?" is-high":"")
                }>

                  {task.priority==="high"
                    ?"High priority"
                    :"Normal priority"}

                </small>

                <small className={
                  "td-task-state state-"+task.status
                }>

                  {claimable
                    ?"Available to claim"
                    :statuses[task.status]||"To do"}

                </small>

              </span>

            ) : (

              <small className={
                task.status==="in_progress"
                  ?"calm-in-progress":""
              }>

                {dueLabel(task.due_date,now)} ·{" "}
                {statuses[task.status]||"To do"}

              </small>

            )}

  
          </span>

          <ChevronDown
            size={16}
            className={open ? "is-open" : ""}
            aria-hidden="true"
          />
        </button>
      </div>

      {open && (
        <div className="calm-task-detail">
          {task.description && <p>{task.description}</p>}

          {employee && (
            <div className="calm-task-person">
              <EmployeeAvatar
                employeeId={employee.id}
                interactive={true}
              />
              <span>{employee.display_name}</span>
            </div>
          )}

          <small>
            Priority: {task.priority === "high" ? "High" : "Normal"}
          </small>

          {claimable ? (
            <button
              className="calm-action"
              type="button"
              disabled={busy}
              onClick={() => void act(() => onClaim(task))}
            >
              {busy ? "Saving…" : "Claim task"}
              <ArrowRight size={15} />
            </button>
          ) : (
            canEdit &&
            onTask && (
              <label>
                Task status
                <select
                  name={`task-status-${task.id}`}
                  value={task.status}
                  disabled={busy}
                  onChange={event => {
                    const next = event.target.value;
                    void act(() => onTask(task, next));
                  }}
                >
                  {Object.entries(statuses).map(([key, title]) => (
                    <option key={key} value={key}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
            )
          )}
        </div>
      )}

      {error && (
        <p className="calm-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

export function CalmHome({
  name,
  tasks = [],
  announcements = [],
  onTask,
  onView,
  children,
}) {
  const now = useDayClock();

  const hour = Number(
    partsFor(now, {
      hour: "numeric",
      hourCycle: "h23",
    }).find(part => part.type === "hour").value
  );

  const greeting =
    hour < 12
      ? "Good morning"
      : hour < 17
        ? "Good afternoon"
        : "Good evening";

  const next = tasks
    .filter(task => task.status !== "done")
    .sort(taskOrder)
    .slice(0, 2);

  const announcement = announcements[0];

  return (
    <section className="calm-home">
      <header className="calm-heading">
        <p>
          {new Intl.DateTimeFormat("en-ZA", {
            weekday: "long",
            day: "numeric",
            month: "long",
            timeZone: "Africa/Johannesburg",
          }).format(now)}
        </p>

        <h1>
          {greeting},
          <br />
          {name}.
        </h1>

        <p>Here’s your day at a glance.</p>
      </header>

      <div className="calm-home-layout">
        <div className="calm-clock-slot">{children}</div>

        <div className="calm-home-sections">
          <section className="calm-section">
            <header>
              <h2>Your next tasks</h2>
              <button type="button" onClick={() => onView("tasks")}>
                View all
              </button>
            </header>

            {next.length ? (
              <ul className="calm-task-list">
                {next.map(task => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    now={now}
                    onTask={onTask}
                  />
                ))}
              </ul>
            ) : (
              <div className="calm-empty">
                <CheckCheck size={25} />
                <h3>You’re up to date</h3>
                <p>Your next assigned tasks will appear here.</p>
                <button
                  type="button"
                  className="calm-link"
                  onClick={() => onView("tasks")}
                >
                  Open my tasks <ArrowRight size={14} />
                </button>
              </div>
            )}
          </section>

          <section className="calm-section">
            <header>
              <h2>Company update</h2>
              <button
                type="button"
                onClick={() => onView("notices")}
              >
                View all
              </button>
            </header>

            {announcement ? (
              <button
                type="button"
                className="calm-announcement"
                onClick={() => onView("notices")}
              >
                <span className="calm-notice-icon">
                  <FileText size={21} />
                </span>

                <span>
                  <strong>{announcement.title}</strong>
                  <span className="calm-notice-preview">
                    {announcement.body}
                  </span>
                </span>

                <ArrowRight size={15} />
              </button>
            ) : (
              <p className="calm-muted">No new company updates.</p>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}



export function CalmTasks({

  tasks = [],
  employees = [],
  employeeId,
  isManager = false,
  onTask,
  onClaim,
  children

}) {

  const [tab,setTab] = useState("todo");
  const [query,setQuery] = useState("");

  const now = useDayClock();
  const today = dayKey(now);

  const mine = tasks.filter(
    task=>task.assignee_id===employeeId
  );

  const pending = mine.filter(
    task=>task.status==="todo"
  );

  const progressing = mine.filter(
    task=>task.status==="in_progress"
  );

  const completed = mine.filter(
    task=>task.status==="done"
  );

  const overdue = mine.filter(
    task=>
      task.status!=="done" &&
      task.due_date &&
      task.due_date.slice(0,10)<today
  );

  const available = tasks.filter(
    task=>
      !task.assignee_id &&
      task.status!=="done"
  );

  const groups = [

    {
      id:"todo",
      title:"To do",
      items:pending
    },

    {
      id:"in_progress",
      title:"In progress",
      items:progressing
    },

    {
      id:"completed",
      title:"Completed",
      items:completed
    },

    {
      id:"available",
      title:"Available",
      items:available
    },

    ...(isManager?[{

      id:"team",
      title:"Team tasks",
      items:tasks

    }]:[])

  ];

  const current =
    groups.find(group=>group.id===tab) ||
    groups[0];

  const searchTerm =
    query.trim().toLowerCase();

  const list = current.items.filter(task=>

    [
      task.title,
      task.description,
      task.due_date,
      task.priority
    ]

      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(searchTerm)

  ).sort((a,b)=>{

    // Tasks past their deadlines appear first.

    const late = task=>
      task.status!=="done" &&
      task.due_date &&
      task.due_date.slice(0,10)<today;

    return (

      Number(Boolean(late(b))) -
      Number(Boolean(late(a))) ||

      taskOrder(a,b)

    );

  });

  const people = new Map(

    employees.map(
      employee=>[employee.id,employee]
    )

  );

  return (

    <section className="calm-tasks td-task-workspace">

      <header className="td-task-page-heading">

        <div>

          <h1>My tasks</h1>

          <p>Manage your assigned work</p>

        </div>

        <CheckCheck
          size={27}
          aria-hidden="true"
        />

      </header>

      <div

        className="td-task-summary-grid"

        aria-label="Your task summary"

      >

        {[

          ["To do",pending.length,"pending"],

          ["In progress",progressing.length,"progress"],

          ["Overdue",overdue.length,"overdue"],

          ["Completed",completed.length,"complete"]

        ].map(([label,value,kind])=>(

          <div

            key={kind}

            className={
              "td-task-stat stat-"+kind
            }

          >

            <strong>{value}</strong>

            <span>{label}</span>

          </div>

        ))}

      </div>

      <nav

        className="calm-tabs"

        aria-label="Task categories"

      >

        {groups.map(group=>(

          <button

            type="button"

            key={group.id}

            aria-pressed={
              current.id===group.id
            }

            onClick={()=>{

              setTab(group.id);
              setQuery("");

            }}

          >

            {group.title}

            <small>{group.items.length}</small>

          </button>

        ))}

      </nav>

      {current.id==="team" ? (

        <div className="td-team-task-area">

          {children}

        </div>

      ) : (

        <>

          <div className="td-task-search-bar">

            <svg

              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"

            >

              <circle cx="10.5" cy="10.5" r="6.5"/>

              <path d="m16 16 5 5"/>

            </svg>

            <input

              type="search"

              aria-label="Search tasks"

              placeholder="Search your tasks"

              value={query}

              onChange={event=>
                setQuery(event.target.value)
              }

            />

            {query&&(

              <button

                type="button"

                aria-label="Clear task search"

                onClick={()=>setQuery("")}

              >

                Clear

              </button>

            )}

          </div>

          <div className="td-task-section-heading">

            <h2>{current.title}</h2>

            <span>

              {list.length} {
                list.length===1?"task":"tasks"
              }

            </span>

          </div>

          {list.length ? (

            <ul className="calm-task-list">

              {list.map(task=>(

                <TaskItem

                  key={task.id}

                  task={task}

                  now={now}

                  taskPage

                  onTask={onTask}

                  onClaim={
                    current.id==="available"
                      ?onClaim
                      :undefined
                  }

                  canEdit={
                    task.assignee_id===employeeId
                  }

                  employee={
                    people.get(task.assignee_id)
                  }

                />

              ))}

            </ul>

          ) : (

            <div className="calm-empty">

              <CheckCheck
                size={28}
                aria-hidden="true"
              />

              <h2>

                {searchTerm
                  ?"No matching tasks"
                  :current.id==="completed"
                    ?"No completed tasks yet"
                    :current.id==="available"
                      ?"No available tasks"
                      :current.id==="in_progress"
                        ?"No work in progress"
                        :"No pending tasks"}

              </h2>

              <p>

                {searchTerm

                  ?"Try another search term."

                  :"Tasks in this category will appear here."}

              </p>

            </div>

          )}

        </>

      )}

    </section>

  );

}

