
import {EmployeeDirectoryDetails} from "./ProfileRequirements.jsx";
import PeopleRecordsWorkspace from "./PeopleRecordsWorkspace.jsx";
import {getPeopleHub,groupPeopleNavigation} from "../lib/peopleGrowth.js";
import Socialite from "./Socialite.jsx";
import RecognitionWorkspace from "./RecognitionWorkspace.jsx";
import CultureEngagementWorkspace from "./CultureEngagementWorkspace.jsx";
import CultureFeedbackHeader from "./CultureFeedbackHeader.jsx";
import {cultureFeedbackModuleIds} from "../lib/workplaceModules.js";
import {useDesktopMode as usePCSearchLayout} from "../lib/useDesktopDashboard.js";
import { lazy, Suspense, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Boxes,
  BriefcaseBusiness,
  Building2,
  Check,
  Code2,
  Database,
  ExternalLink,
  HeartHandshake,
  LayoutDashboard,
  MessageSquare,
  Network,
  Plus,
  Search,
  Shield,
  Trash2,
  Users,
} from "lucide-react";
import RecordInteraction from "./RecordInteraction.jsx";
import { safeExternalUrl } from "../lib/reporting.js";
import {workplaceModules,canAccessWorkplaceModule,getWorkplaceMenuGroupsForRole,} from "../lib/workplaceModules.js";
import EmployeeAvatar from "./EmployeeAvatar.jsx";
import DocsWorkspace from "./DocsWorkspace.jsx";
import OkrWorkspace from "./OkrWorkspace.jsx";
import MeetingWorkspace from "./MeetingWorkspace.jsx";
import DesignWorkroom from "./DesignWorkroom.jsx";
import DeveloperToolHeading, {
  DeveloperToolIcon,
} from "./DeveloperToolHeading.jsx";
import "./internal-search.css";
import InternalDeveloperPlatform from "./InternalDeveloperPlatform.jsx";
import DecisionWorkspace from "./DecisionWorkspace.jsx";
import { isDecisionModule } from "../lib/decisionWorkspace.js";
import DeveloperStagingRequests from "./DeveloperStagingRequests.jsx";
import PipelineRuns from "./PipelineRuns.jsx";
import BuildSystems from "./BuildSystems.jsx";
import CodeReview from "./CodeReview.jsx";
import TestingWorkspace from "./TestingWorkspace.jsx";
import ReleaseWorkspace, { TestingFeatureGate, ReleaseFeatureGate } from "./ReleaseWorkspace.jsx";
import OperationsWorkspace from "./OperationsWorkspace.jsx";
import OnboardingWorkspace from "./OnboardingWorkspace.jsx";
import BenefitsWorkspace from "./BenefitsWorkspace.jsx";
import PerformanceReviews from "./PerformanceReviews.jsx";
import RecruitingWorkspace from "./RecruitingWorkspace.jsx";
const SecurityWorkspace = lazy(() => import('./SecurityWorkspace.jsx'));


const InternalChat = lazy(() => import("./InternalChat.jsx"));
const groupIcons = {
  platform: Code2,
  collaboration: MessageSquare,
  people: Users,
  "people-growth": Users,
  security: Shield,
  data: Database,
  culture: HeartHandshake,
};

const statusOptions = ["open", "in_progress", "blocked", "pending_approval", "approved", "rejected", "done", "published", "archived"];

function displayStatus(status) {
  return status.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

function WorkplaceSuiteContent({
 initialSearchQuery = "",
 initialSearchKind = "",
  records,
  interactions,
  onInteract,
  initialModuleId = "",
  employees,
  tasks,
  announcements,
  isManager,
  role = "employee",
  userId,
  onCreate,
  onSaveOkr,
  onSaveMeeting,
  onSaveDesignReference,
  onRefreshDesign,
  onStatus,
  onDelete,
  onNavigate,
  onRegisterLocalBack,
}) {
 const pcSearchLayout=usePCSearchLayout();

  const moduleId = initialModuleId;
  const [query, setQuery] = useState(() => initialModuleId === "collaboration.search" ? initialSearchQuery : "");
  const [searchKind,setSearchKind]=useState(()=>
    ["person","task","notice","record"].includes(initialSearchKind)
      ?initialSearchKind
      :""
  );

  const selectedModule = workplaceModules.find(module => module.id === moduleId);
  const visibleGroups = groupPeopleNavigation(getWorkplaceMenuGroupsForRole(role)).map(group=>({...group,modules:group.modules.filter(module=>!pcSearchLayout || module.id!=="collaboration.search")})).filter(group=>group.modules.length);

  function openModule(module) {
    if (module.nativeView && !["directory", "search"].includes(module.nativeView)) {
      onNavigate(module.nativeView);
      return;
    }
    setQuery("");
   onNavigate("suite", module.id);
  }
if (
  selectedModule &&
  !canAccessWorkplaceModule(selectedModule.id, role)
) {
  return (
    <section className="card panel-card">
      <h2>Tool unavailable</h2>
      <p>This tool is not available for your role.</p>
    </section>
  );
}
if (["security.phishing","security.compliance","security.training","security.devices"].includes(selectedModule?.id)) {
 return (
  <Suspense fallback={
   <section className="td-security">
    <p role="status">Loading security workspace…</p>
   </section>
  }>
   <SecurityWorkspace
    key={userId+':'+selectedModule.id}
    moduleId={selectedModule.id}
    userId={userId}
    employees={employees}
    records={records}
   />
  </Suspense>
 );
}

if (selectedModule?.id === "platform.code-review") {
  /* TD_RELEASE_GATES_V2 */

        return (
            <ReleaseFeatureGate key="review" flagKey="code_review_workspace">
                <CodeReview key={userId}/>
            </ReleaseFeatureGate>
        );
}
    if (selectedModule?.id === "platform.testing") {
    return (
      <TestingFeatureGate key={userId}>
        <TestingWorkspace
          records={records}
          canCreate={isManager}
          onCreate={event => onCreate(selectedModule, event)}
          onDelete={onDelete}
        />
      </TestingFeatureGate>
    );
  }

  if (selectedModule?.id === "platform.deployments") {
    return <ReleaseWorkspace key={userId} records={records} />;
  }
  
  if (selectedModule?.id === "platform.operations") {
    return (
      <OperationsWorkspace
            onRegisterLocalBack={onRegisterLocalBack}
        key={userId}
        records={records}
        employees={employees}
        interactions={interactions}
        userId={userId}
        onInteract={onInteract}
        onStatus={onStatus}
        onCreate={event => onCreate(selectedModule, event)}
      />
    );
  }
    if (selectedModule?.id === "people.onboarding") {
    return (
      <OnboardingWorkspace
        key={userId}
        employees={employees}
        userId={userId}
        isManager={isManager}
        records={records}
        onRegisterLocalBack={onRegisterLocalBack}
        onNavigate={onNavigate}
      />
    );
  }
    if (selectedModule?.id === "people.benefits") {
    return (
      <BenefitsWorkspace onRegisterLocalBack={onRegisterLocalBack}
        key={userId}
        employees={employees}
        userId={userId}
        isManager={isManager}
        records={records}
      />
    );
  }
if (selectedModule?.id === "platform.cicd") {
  return (
            <ReleaseFeatureGate key="cicd" flagKey="cicd_workspace">
                <PipelineRuns/>
            </ReleaseFeatureGate>
        );
}
if (selectedModule?.id === "platform.build-systems") {
  return (
            <ReleaseFeatureGate key="build" flagKey="build_systems_workspace">
                <BuildSystems key={userId}/>
            </ReleaseFeatureGate>
        );
}
  if (isDecisionModule(selectedModule?.id)) {
    return <DecisionWorkspace key={selectedModule.id} moduleId={selectedModule.id}
      records={records} employees={employees} canEdit={isManager}
      onSave={(event,record)=>onCreate(selectedModule,event,record)}
      onDelete={onDelete} onNavigate={onNavigate}/>;
  }
  if (selectedModule?.id === "platform.internal-platform") {
    return (
      <InternalDeveloperPlatform
        onBack={()=>onNavigate("suite")}
        onRegisterLocalBack={onRegisterLocalBack}
        module={selectedModule}
        records={records}
        employees={employees}
        interactions={interactions}
        userId={userId}
        onInteract={onInteract}
        onSave={(event, record) => onCreate(selectedModule, event, record)}
        onDelete={onDelete}
        onRefresh={onRefreshDesign}
      />
    );
  }
  if (selectedModule?.id === "people.performance") {
  return (
    <PerformanceReviews onRegisterLocalBack={onRegisterLocalBack}
      key={userId}
      employees={employees}
      userId={userId}
      role={role}
      records={records}
    />
  );
}
if (selectedModule?.id === "people.recruiting") {
  return (
    <RecruitingWorkspace
      key={userId}
      employees={employees}
      userId={userId}
      role={role}
    />
  );
}
  if (!selectedModule) {
    return (
      <>
        <div className="suite-intro">
          <p className="eyebrow">TECHDEV WORKPLACE</p>
          <h1>Workplace tools</h1>
          <p>Choose an area, then open the tool you need.</p>
          <div className="suite-connection-note">
            <Network size={17} />
            <span>Legion records and workflows are stored in your Supabase workspace. External service connections are identified in each module and are not represented as live integrations.</span>
          </div>
        </div>
        {role !== "admin" && <DeveloperStagingRequests key={userId} userId={userId} />}
        <div className="suite-groups">
          {visibleGroups.map(group => {
            const Icon = groupIcons[group.id] || Boxes;
            return (
              <details className="suite-group card" key={group.id} data-suite-group={group.id}>
                <summary className="suite-group-heading">
                  <span className={`suite-group-icon suite-${group.id}`}><Icon size={19} /></span>
                  <div><h2>{group.label}</h2><p>{group.description}</p></div>
                  <span className="suite-count">{group.modules.length} modules</span>
                </summary>
                <div className="suite-module-grid">
                  {group.modules.map(module => {
                    const moduleRecords = records.filter(record=>(module.navigationModuleIds || [module.id]).includes(record.module_id));
                    return (
<button
  className="suite-module-card"
  key={module.id}
  data-module-id={module.id}
  onClick={() => openModule(module)}
>
                        <span className="suite-module-top">
                          {group.id === "platform" && (
                            <span className="td-dev-tile-icon">
                              <DeveloperToolIcon
                                moduleId={module.id}
                                 size={20}
                                  />
                                  </span>
                              )}
                          <strong>{module.title}</strong>
                          {module.provider ? <ExternalLink size={14} aria-label="Provider connection needed" /> : <ArrowRight size={15} />}
                        </span>
                        <span className="suite-module-description">{module.description}</span>
                        <span className="suite-module-meta">
                          {module.provider ? <span className="provider-needed">Provider setup needed</span> : <span>{module.nativeView ? "Connected workspace module" : "Supabase-backed records"}</span>}
                          <span>{["security.phishing","security.compliance","security.training","security.devices"].includes(module.id)
     ?'Open workspace'
     :(module.nativeView === "directory" ? employees.length : module.nativeView === "tasks" ? tasks.length : moduleRecords.length)+' records'}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </div>
      </>
    );
  }

  if (selectedModule.nativeView === "directory") {
    const matches = employees.filter(employee =>
      `${employee.display_name} ${employee.job_title} ${employee.role}`.toLowerCase().includes(query.toLowerCase()),
    );
    return (
      <section className="suite-detail">
        <SuiteModuleHeading module={selectedModule} />
        <label className="suite-search"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search employees" /></label>
        <div className="suite-directory-grid">
          {matches.map(employee => (
            <article className="suite-directory-card card" key={employee.id}>
              <EmployeeAvatar employeeId={employee.id} />
              <strong>{employee.display_name}</strong>
              <EmployeeDirectoryDetails employee={employee}/>
            </article>
          ))}
          {!matches.length && <SuiteEmpty title="No employees found" text="Try a different name, title, or role." />}
        </div>
      </section>
    );
  }

  if (selectedModule.nativeView === "search") {
  const searchable = [
    ...employees.map(item => ({
      kind: "person",
      type: "Employee",
      title: item.display_name,
      description: item.job_title,
      key: `employee-${item.id}`,
    })),

    ...tasks.map(item => ({
      kind: "task",
      type: "Task",
      title: item.title,
      description: item.description,
      key: `task-${item.id}`,
    })),

    ...announcements.map(item => ({
      kind: "notice",
      type: "Company notice",
      title: item.title,
      description:
        "From " +
        (item.author?.display_name||"Company team") +
        " · Open Notifications to read.",
      key: `notice-${item.id}`,
    })),

    ...records.map(item => ({
      kind: "record",
      type:
        workplaceModules.find(
          module => module.id === item.module_id,
        )?.title || "Workspace record",
      title: item.title,
      description: item.description,
      key: `record-${item.id}`,
    })),
  ];

  const hasSearch = Boolean(query.trim() || searchKind);

  const matches = searchable.filter(item =>

    (!searchKind || item.kind === searchKind) &&

    (item.type + " " + item.title + " " + (item.description || ""))
      .toLowerCase()
      .includes(query.trim().toLowerCase())

  );

  const resultIcons = {
    person: Users,
    task: Check,
    notice: MessageSquare,
    record: BookOpen,
  };

  return (
    <section className="suite-detail td-internal-search">
      <header className="td-search-heading">
        <span className="td-search-heading-icon">
          <Search size={26} aria-hidden="true" />
        </span>

        <div>
          <p className="eyebrow">
            {selectedModule.groupLabel}
          </p>

          <h1>{selectedModule.title}</h1>

          <p>
            Find people, tasks, company notices
            and workspace records.
          </p>
        </div>
      </header>

      <div className="td-search-box">
        <Search size={21} aria-hidden="true" />

        <input
          autoFocus
          value={query}
          onChange={event =>
            setQuery(event.target.value)
          }
          aria-label="Search workspace records"
          placeholder="Search names, titles or descriptions…"
        />

        {query && (
          <button
            type="button"
            onClick={event => {
              const input =
                event.currentTarget.parentElement
                  .querySelector("input");

              setQuery("");
              input?.focus();
            }}
          >
            Clear
          </button>
        )}
      </div>

      <div
        className="td-mobile-search-filters"
        data-scoped={Boolean(searchKind)}
        aria-label="Search categories"
      >

        {[
          ["","All"],
          ["person","People"],
          ["task","Tasks"],
          ["notice","Notices"],
          ["record","Records"]
        ].map(([kind,label])=>

          <button
            type="button"
            key={kind}
            aria-pressed={searchKind===kind}
            onClick={()=>setSearchKind(kind)}
          >

            {label}

          </button>

        )}

      </div>

      <p className="td-search-scope">
        Results include information available to
        your account in this workspace.
      </p>

      {hasSearch && (
        <div className="td-search-results-heading">
          <h2>Search results</h2>

          <span role="status" aria-live="polite">
            {matches.length}{" "}
            {matches.length === 1
              ? "result"
              : "results"}
          </span>
        </div>
      )}

      <div className="suite-search-results">
        {hasSearch &&
          matches.map(item => {
            const Icon = resultIcons[item.kind];

            const description = String(
              item.description || "",
            );

            const letters = Array.from(description);
            const long = letters.length > 180;

            const preview = long
              ? `${letters
                  .slice(0, 180)
                  .join("")
                  .trimEnd()}…`
              : description;

            return (
              <article
                className="suite-search-result card"
                key={item.key}
                data-result-kind={item.kind}
              >
                <span className="td-search-result-icon">
                  <Icon
                    size={20}
                    aria-hidden="true"
                  />
                </span>

                <div className="td-search-result-copy">
                  <span className="td-search-type">
                    {item.type}
                  </span>

                  <h3>{item.title}</h3>

                  {description && (
                    <p className="td-search-preview">
                      {preview}
                    </p>
                  )}

                  {long && (
                    <details className="td-search-expand">
                      <summary>
                        <span className="td-search-expand-open">
                          Read full text
                        </span>

                        <span className="td-search-expand-close">
                          Show less
                        </span>
                      </summary>

                      <p>{description}</p>
                    </details>
                  )}
                </div>
              </article>
            );
          })}

        {(!hasSearch || !matches.length) && (
          <div className="td-search-empty">
            <span>
              <Search
                size={30}
                aria-hidden="true"
              />
            </span>

            <h2>
              {hasSearch
                ? "No results found"
                : "What are you looking for?"}
            </h2>

            <p>
              {hasSearch
                ? "Try a shorter phrase, another name or a different keyword."
                : "Start typing a name, task, notice or keyword to explore your workspace."}
            </p>

            {!hasSearch && (
              <div className="td-search-categories">
                <span>People</span>
                <span>Tasks</span>
                <span>Notices</span>
                <span>Workspace records</span>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
if (selectedModule.id === "collaboration.chat") {
  return (
  <Suspense fallback={
  <section
    className="card panel-card"
    role="status"
    style={{ minHeight: "min(60dvh, 24rem)" }}
  >
    Opening internal chat…
  </section>
}>
    <InternalChat
      key={userId}
      module={selectedModule}
      records={records}
      interactions={interactions}
      employees={employees}
      userId={userId}
      isManager={isManager}
      onCreate={onCreate}
      onInteract={onInteract}
      onDelete={onDelete}
     onNavigate={onNavigate} />
    </Suspense>
  );
}

if (selectedModule.id === "collaboration.docs") {
  return (
    <DocsWorkspace
      onNavigate={onNavigate}
      role={role}
      key={userId}
      module={selectedModule}
      records={records}
      employees={employees}
      interactions={interactions}
      userId={userId}
      isManager={isManager}
      onCreate={onCreate}
      onStatus={onStatus}
      onDelete={onDelete}
      onInteract={onInteract}
    />
  );
}

if (selectedModule.id === "collaboration.okrs") {
  return (
    <OkrWorkspace
      key={userId}
      records={records}
      employees={employees}
      interactions={interactions}
      userId={userId}
      isManager={isManager}
      onSave={onSaveOkr}
      onInteract={onInteract}
    />
  );
}
if (selectedModule.id === "collaboration.meetings") {
  return (
    <MeetingWorkspace
      key={userId}
      records={records}
      employees={employees}
      interactions={interactions}
      userId={userId}
      isManager={isManager}
      onSave={onSaveMeeting}
      onInteract={onInteract}
    />
  );
}
if (
  selectedModule.id === "collaboration.design-system"
) {
  return (
    <DesignWorkroom
      key={userId}
      records={records}
      interactions={interactions}
      employees={employees}
      userId={userId}
      isManager={isManager}
      onSave={onSaveDesignReference}
      onRefresh={onRefreshDesign}
      onInteract={onInteract}
    />
  );
}
  
  /* TD_ENGAGEMENT_WORKSPACE_V2 */
  if (["culture.feedback","culture.surveys","culture.wellness"].includes(selectedModule.id)) {
    return <CultureEngagementWorkspace
      key={userId+":"+selectedModule.id}
      module={selectedModule}
      records={records}
      interactions={interactions}
      employees={employees}
      userId={userId}
      isManager={isManager}
      role={role}
      onCreate={onCreate}
      onStatus={onStatus}
      onDelete={onDelete}
      onInteract={onInteract}
      onNavigate={onNavigate}
      onRegisterLocalBack={onRegisterLocalBack}
      onRefresh={onRefreshDesign}
    />;
  }

  
    /* TD_RECOGNITION_V1 */

    if(selectedModule.id==="culture.recognition"){
      return <RecognitionWorkspace
        key={userId+":recognition"}
        module={selectedModule}
        records={records}
        interactions={interactions}
        employees={employees}
        userId={userId}
        role={role}
        isManager={isManager}
        onCreate={onCreate}
        onStatus={onStatus}
        onDelete={onDelete}
        onInteract={onInteract}
        onNavigate={onNavigate}
        onRegisterLocalBack={onRegisterLocalBack}
        onRefresh={onRefreshDesign}
      />;
    }

    
    /* TD_SOCIAL_WORKSPACE_V1 */

    if(selectedModule.id==="culture.social"){
      return <Socialite
        key={userId+":social"}
        module={selectedModule}
        records={records}
        interactions={interactions}
        employees={employees}
        userId={userId}
        isManager={isManager}
        onCreate={onCreate}
        onStatus={onStatus}
        onDelete={onDelete}
        onInteract={onInteract}
        onRegisterLocalBack={onRegisterLocalBack}
        onRefresh={onRefreshDesign}
      />;
    }

    /* TD_PEOPLE_WORKSPACES_V1 */
  if(["people.expenses","people.feedback","people.learning"].includes(selectedModule.id)){
    return <PeopleRecordsWorkspace
      key={userId+":"+selectedModule.id}
      module={selectedModule}
      records={records}
      interactions={interactions}
      employees={employees}
      userId={userId}
      isManager={isManager}
      onCreate={onCreate}
      onStatus={onStatus}
      onDelete={onDelete}
      onInteract={onInteract}
      onRegisterLocalBack={onRegisterLocalBack}
      onRefresh={onRefreshDesign}
    />;
  }
  const canCreate = isManager || selectedModule.employeeCreate;
  
  

  const recordStatusOptions = selectedModule.reviewRequired
    ? statusOptions
    : statusOptions.filter(status => !["pending_approval", "approved", "rejected"].includes(status));
  const createStatusOptions = selectedModule.reviewRequired && !isManager ? ["pending_approval"] : statusOptions;
  const createVisibilityOptions = selectedModule.reviewRequired && !isManager ? ["private"] : ["company", "private"];
  const moduleRecords = records.filter(record => record.module_id === selectedModule.id)
    .filter(record => `${record.title} ${record.description}`.toLowerCase().includes(query.toLowerCase()));

  return (
  <section
    className={`suite-detail${
      selectedModule.groupId === "platform"
        ? " td-developer-workspace"
        : ""
    }`}
    data-suite-group={selectedModule.groupId}
    data-module-id={selectedModule.id}
  >
      {cultureFeedbackModuleIds.includes(selectedModule.id) ? (
        <CultureFeedbackHeader
          moduleId={selectedModule.id}
          role={role}
          onNavigate={onNavigate}
        />
      ) : <SuiteModuleHeading module={selectedModule}/>}
  
      {selectedModule.provider && (
        <div className="suite-provider-note"><ExternalLink size={16} /><span><strong>External provider not connected</strong>{selectedModule.provider} This module stores internal tracking records only; it does not control or sync the external service.</span></div>
      )}
      {canCreate && (
        <details className="card panel-card suite-create-card">
          <summary className="create-summary"><Plus size={17} />{selectedModule.action || "Add record"}</summary>
          <form className="form-grid" onSubmit={event => onCreate(selectedModule, event)}>
            <label className="field"><span>Title</span><input name="title" required maxLength={180} placeholder="Add a clear title" /></label>
            <label className="field"><span>Status</span><select name="status" defaultValue={selectedModule.reviewRequired ? "pending_approval" : "open"}>{createStatusOptions.map(status => <option value={status} key={status}>{displayStatus(status)}</option>)}</select></label>
            <label className="field wide-field"><span>Details</span><textarea name="description" maxLength={5000} placeholder="Add useful context, notes, or a link (do not enter secrets)." /></label>
            {selectedModule.valueLabel && <label className="field"><span>{selectedModule.valueLabel}</span><input name="module_value" type={selectedModule.valueType || "text"} min={selectedModule.valueType === "number" ? "0" : undefined} step={selectedModule.valueType === "number" ? "0.01" : undefined} placeholder={selectedModule.valuePlaceholder || ""} /></label>}
            <label className="field wide-field"><span>Resource or service link (optional)</span><input name="resource_url" type="url" maxLength={2000} placeholder="https://" /></label>
            <label className="field"><span>Due date (optional)</span><input name="due_date" type="date" /></label>
            <label className="field"><span>Visibility</span><select name="visibility" defaultValue={selectedModule.reviewRequired && !isManager || selectedModule.privateByDefault ? "private" : "company"}>{createVisibilityOptions.map(visibility => <option value={visibility} key={visibility}>{visibility === "private" ? "Only me and managers" : "Shared with the company"}</option>)}</select></label>
            <button className="primary-button form-action" type="submit"><Plus size={15} /> Save record</button>
          </form>
        </details>
      )}
      {!canCreate && <div className="suite-read-only"><Shield size={16} /><span>This module is manager-managed. You can view shared records here.</span></div>}
      <section className="card panel-card suite-records-card">
        <div className="panel-heading">
          <div><h2>{selectedModule.title}</h2><p>{moduleRecords.length} visible {moduleRecords.length === 1 ? "record" : "records"}</p></div>
          <label className="suite-inline-search"><Search size={14} /><input value={query} onChange={event => setQuery(event.target.value)} aria-label={`Search ${selectedModule.title}`} placeholder="Filter records" /></label>
        </div>
        {moduleRecords.length ? (
          <div className="suite-record-list">
            {moduleRecords.map(record => {
              const canUpdate = isManager || record.created_by === userId;
              return (
                <div id={`workplace-${record.id}`}className="suite-entry"key={record.id}><article className="suite-record-row">
                  <span className="suite-record-icon">{selectedModule.id.startsWith("collaboration.docs") ? <BookOpen size={16} /> : selectedModule.id.startsWith("collaboration") ? <MessageSquare size={16} /> : selectedModule.id.startsWith("people") ? <BriefcaseBusiness size={16} /> : selectedModule.id.startsWith("platform") ? (
  <DeveloperToolIcon
    moduleId={selectedModule.id}
    size={19}
  />
) : selectedModule.id.startsWith("security") ? <Shield size={16} /> : selectedModule.id.startsWith("data") ? <LayoutDashboard size={16} /> : <HeartHandshake size={16} />}</span>
                  <div className="suite-record-copy"><strong>{record.title}</strong>{record.description && <p>{record.description}</p>}{record.metadata?.field_value && <p><strong>{selectedModule.valueLabel || "Reference"}:</strong> {safeExternalUrl(record.metadata.field_value) ? <a href={safeExternalUrl(record.metadata.field_value)} target="_blank" rel="noopener noreferrer">Open resource <ExternalLink size={12} /></a> : record.metadata.field_value}</p>}{safeExternalUrl(record.metadata?.resource_url) && <p><a href={safeExternalUrl(record.metadata.resource_url)} target="_blank" rel="noopener noreferrer">Open linked resource <ExternalLink size={12} /></a></p>}<small>{record.visibility === "private" ? "Private · " : ""}{record.due_date ? `Due ${record.due_date} · ` : ""}{new Date(record.created_at).toLocaleDateString()}</small></div>
                  <select aria-label={`Status for ${record.title}`} value={record.status} disabled={!canUpdate || (selectedModule.reviewRequired && !isManager)} onChange={event => onStatus(record, event.target.value)}>{recordStatusOptions.map(status => <option value={status} key={status}>{displayStatus(status)}</option>)}</select>
                  {isManager && <button className="icon-quiet suite-delete" title={`Delete ${record.title}`} aria-label={`Delete ${record.title}`} onClick={() => onDelete(record)}><Trash2 size={15} /></button>}
                </article><RecordInteraction record={record} interactions={interactions} employees={employees} userId={userId} isManager={isManager} onInteract={onInteract} /></div>
              );
            })}
          </div>
        ) : <SuiteEmpty title="Nothing here yet" text={query ? "No records match your filter." : "Create the first record to get this module moving."} />}
      </section>
    </section>
  );
}

function SuiteModuleHeading({ module }) {
  if (module.groupId === "platform") {
    return (
      <DeveloperToolHeading module={module} />
    );
  }

  return (
    <header className="suite-module-heading">
      <p className="eyebrow">{module.groupLabel}</p>
      <h1>{module.title}</h1>
      <p>{module.description}</p>
      <span className="suite-module-status"><Check size={14} /> Legion workspace module</span>
    </header>
  );
}

function SuiteEmpty({ title, text }) {
  return <div className="suite-empty"><span><Building2 size={18} /></span><strong>{title}</strong><p>{text}</p></div>;
}


/* TD_PEOPLE_GROWTH_V1 */

export default function WorkplaceSuite(props){

  const id=props.initialModuleId;
  const role=props.role||"employee";

  const hub=getPeopleHub(id);

  if(!hub||!canAccessWorkplaceModule(id,role)){
    return <WorkplaceSuiteContent {...props}/>;
  }

  const tabs=hub.tabs.filter(
    tab=>canAccessWorkplaceModule(tab.id,role)
  );

  return (

    <section className="td-people-hub">

      <header className="td-people-hub-header">

        <h1>{hub.title}</h1>

        <nav
          className="td-people-hub-tabs"
          aria-label={hub.title}
        >

          {tabs.map(tab=>(

            <button
              type="button"
              key={tab.id}
              aria-current={id===tab.id?"page":undefined}
              onClick={()=>{
                if(id!==tab.id){
                  props.onNavigate("suite",tab.id);
                }
              }}
            >
              {tab.label}
            </button>

          ))}

        </nav>

      </header>

      <WorkplaceSuiteContent {...props}/>

    </section>

  );
}
