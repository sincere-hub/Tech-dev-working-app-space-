import MochiWander from "./MochiWander.jsx";
import { useMemo, useState } from "react";
import {
  Search,
  ArrowRight,
  ListTodo,
  CheckCircle2,
  Clock3,
  AlertCircle,
  FileText,
  CalendarDays
} from "lucide-react";

import DashboardWorkCycle from "./DashboardWorkCycle.jsx";
import { desktopDashboardModel } from "../lib/desktopDashboardModel.js";

const statusLabel = {
  todo: "To do",
  in_progress: "In progress",
  done: "Completed"
};

export default function MobileDashboard({
  employeeId,
  name,
  role,
  workspace = {},
  onView,
  onSearch,
  timeEntries = [],
  clock
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("due");
  const [showAll, setShowAll] = useState(false);

  const model = useMemo(
    () => desktopDashboardModel({
      tasks: workspace.tasks || [],
      employees: workspace.employees || [],
      userId: employeeId,
      role,
      now: Date.now()
    }),
    [workspace, employeeId, role]
  );

  const today = model.selected.filter(task =>
    task.status !== "done" && (
      tab === "all" ||
      (
        tab === "important"
          ? task.priority === "high"
          : Boolean(
              task.due_date &&
              task.due_date <= model.today
            )
      )
    )
  );

  const recent = [...model.selected]
    .sort((a, b) =>
      String(b.created_at || "").localeCompare(
        String(a.created_at || "")
      )
    )
    .slice(0, 7);

  const peak = Math.max(
    1,
    ...model.workload.map(row => row.total)
  );

  const stats = [
    [
      "Visible tasks",
      model.total,
      ListTodo,
      "blue",
      "Current tasks"
    ],
    [
      "Completed",
      model.done,
      CheckCircle2,
      "green",
      model.percent === null
        ? "No tasks"
        : model.percent + "% complete"
    ],
    [
      "In progress",
      model.progress,
      Clock3,
      "amber",
      model.progress ? "Active tasks" : "None"
    ],
    [
      "Overdue",
      model.overdue,
      AlertCircle,
      "red",
      model.overdue ? "Needs attention" : "None"
    ]
  ];

  return (
    <section
      className="td-phone-home"
      aria-labelledby="td-phone-title"
    >

      <header className="td-phone-heading">
        <h1 id="td-phone-title">Dashboard</h1>
        <p>Welcome, {name} · Tech Dev</p>
      </header>

      <section className="td-phone-search-section">

        <form
          className="td-phone-search"
          role="search"
          onSubmit={event => {
            event.preventDefault();
            if (query.trim()) {
              onSearch(query.trim());
            }
          }}
        >
          <Search size={18} aria-hidden="true" />

          <input
            type="search"
            aria-label="Search your workspace"
            placeholder="Search people, tasks, notices..."
            value={query}
            maxLength={200}
            onChange={event => setQuery(event.target.value)}
          />

          <button
            type="submit"
            aria-label="Search workspace"
            disabled={!query.trim()}
          >
            <ArrowRight size={18} />
          </button>
        </form>

        <details className="td-phone-search-filters">
          <summary>Search filters</summary>

          <div>
            {[
              ["person", "People"],
              ["task", "Tasks"],
              ["notice", "Notices"],
              ["record", "Records"]
            ].map(([kind, label]) => (
              <button
                type="button"
                key={kind}
                onClick={() => onSearch(query.trim(), kind)}
              >
                {label}
              </button>
            ))}
          </div>
        </details>

      </section>

      <div className="td-phone-clock">
        {clock}
      </div>

      <div className="td-phone-stats">

        {stats.map(([label, value, Icon, color, detail]) => (
          <article
            key={label}
            className="td-phone-stat"
            data-tone={color}
          >
            <div>
              <span>{label}</span>
              <Icon size={17} aria-hidden="true" />
            </div>

            <strong>{value}</strong>
            <small>{detail}</small>
          </article>
        ))}

      </div>

      <section className="td-phone-panel">

        <header className="td-phone-panel-head">
          <h2>Today's tasks</h2>

          <div
            className="td-phone-tabs"
            role="group"
            aria-label="Task filter"
          >
            {[
              ["due", "Today & overdue"],
              ["all", "All open"],
              ["important", "High priority"]
            ].map(([key, label]) => (
              <button
                type="button"
                key={key}
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

        </header>

        {today.length ? (
          <div className="td-phone-today-list">

            {today.slice(0, 6).map(task => (
              <button
                type="button"
                key={task.id}
                onClick={() => onView("tasks")}
              >
                <span>
                  <strong>{task.title}</strong>
                  <small>
                    {model.nameFor(task.assignee_id)}
                    {" · "}
                    {task.due_date || "No due date"}
                  </small>
                </span>

                <ArrowRight size={16} />
              </button>
            ))}

            {today.length > 6 && (
              <button
                type="button"
                onClick={() => onView("tasks")}
              >
                View all {today.length} tasks
              </button>
            )}

          </div>
        ) : (
          <div className="td-phone-empty">

            
          
          
          

          
    {/* TD_MOCHI_PERSONALITY_V9 */}

    {tab === "due" ? (
      <MochiWander/>
    ) : (
      <CheckCircle2 size={34}/>
    )}

  








            <strong>
              {tab === "due"
                ? "All caught up!"
                : "No matching tasks"}
            </strong>

            <span>
              {tab === "due"
                ? "No pending tasks due today or overdue."
                : "No open tasks match this filter."}
            </span>

          </div>
        )}

      </section>

      <section className="td-phone-panel">

        <header className="td-phone-panel-head">
          <h2>
            {model.team ? "Employee workload" : "My workload"}
            <span> · Open tasks</span>
          </h2>
        </header>

        <div className="td-phone-legend">
          <span>Open tasks</span>
        </div>

        <div className="td-phone-workload">

          {model.workload
            .slice(0, showAll ? undefined : 7)
            .map(row => (
              <div
                className="td-phone-workrow"
                key={row.id}
              >
                <span>{row.name}</span>

                <div
                  className="td-phone-track"
                  role="img"
                  aria-label={
                    row.total + " open, " +
                    row.progress + " in progress, " +
                    row.overdue + " overdue"
                  }
                >
                  <i style={{
                    width: row.total / peak * 100 + "%"
                  }} />
                </div>

                <strong>{row.total}</strong>
              </div>
            ))}

          {!model.workload.length && (
            <p>No workload available.</p>
          )}

        </div>

        {model.workload.length > 7 && (
          <button
            type="button"
            className="td-phone-link"
            onClick={() => setShowAll(value => !value)}
          >
            {showAll ? "Show less" : "Show all employees"}
          </button>
        )}

      </section>

      <DashboardWorkCycle
        compact
        employeeId={employeeId}
        refreshKey={timeEntries.map(entry =>
          entry.id + ":" +
          (entry.clocked_out_at || "open")
        ).join("|")}
      />

      <section className="td-phone-panel">

        <header className="td-phone-panel-head">
          <h2>Recent tasks ({model.total} total)</h2>
        </header>

        <div
          className="td-phone-table"
          role="table"
          aria-label="Recent tasks"
        >

          <div
            className="td-phone-table-row td-phone-table-head"
            role="row"
          >
            <span role="columnheader">Task</span>
            <span role="columnheader">Owner</span>
            <span role="columnheader">State</span>
          </div>

          {recent.map(task => (
            <div
              className="td-phone-table-row"
              role="row"
              key={task.id}
            >
              <span role="cell">
                {task.title}
              </span>

              <span role="cell">
                {model.nameFor(task.assignee_id)}
              </span>

              <span
                role="cell"
                data-status={task.status}
              >
                {statusLabel[task.status] || task.status}
              </span>
            </div>
          ))}

          {!recent.length && <p>No tasks yet.</p>}

        </div>

        <button
          type="button"
          className="td-phone-link"
          onClick={() => onView("tasks")}
        >
          Open tasks <ArrowRight size={14} />
        </button>

      </section>

      <section className="td-phone-quick">

        <button type="button" onClick={() => onView("payslips")}>
          <FileText size={20} />
          <span>Payslips</span>
          <ArrowRight size={15} />
        </button>

        <button type="button" onClick={() => onView("leave")}>
          <CalendarDays size={20} />
          <span>Shifts & Leave</span>
          <ArrowRight size={15} />
        </button>

      </section>

    </section>
  );
}
