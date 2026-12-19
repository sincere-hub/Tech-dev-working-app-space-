
import {useEffect,useMemo,useRef,useState} from "react";

import {
  Plus,Search,RefreshCw,Download,MessageSquare,
  ChevronRight,X,Trash2,ExternalLink,Pencil,
  MoreVertical,FileText,Send
} from "lucide-react";

import {downloadCsv,safeExternalUrl} from "../lib/reporting.js";
import EmployeeAvatar from "./EmployeeAvatar.jsx";
import RecordInteraction from "./RecordInteraction.jsx";

const ID = "culture.social";

const CATEGORIES = [
  "General",
  "Announcement",
  "Engineering",
  "Product & Design",
  "Innovation",
  "Discussion",
  "Team Update"
];

const isDraft = r =>
  r.status==="open" && r.metadata?.social_draft===true;

const category = r =>
  String(r.metadata?.field_value||"General").trim()||"General";

const label = r => isDraft(r)
  ? "Draft"
  : r.status==="pending_approval"
    ? "In review"
    : String(r.status||"open")
        .replaceAll("_"," ")
        .replace(/\b\w/g,c=>c.toUpperCase());

const visible = r =>
  r.visibility==="private"?"Private":"Company-wide";

const publishedAt = r =>
  r.metadata?.social_published_at ||
  (r.status==="published"?r.created_at:null);

const dateOf = r =>
  publishedAt(r)||r.updated_at||r.created_at;

const time = r => Date.parse(dateOf(r))||0;

const formatDate = r => time(r)
  ? new Date(dateOf(r)).toLocaleDateString("en-ZA",{
      day:"numeric",month:"short",year:"numeric"
    })
  : "—";

function Status({post}) {
  return (
    <span
      className="td-eng-status"
      data-status={isDraft(post)?"draft":post.status}
    >
      <i aria-hidden="true"/>{label(post)}
    </span>
  );
}

function Category({post}) {
  return (
    <span
      className="td-social-category"
      data-category={category(post)}
    >
      {category(post)}
    </span>
  );
}

export default function InternalSocialWorkspace({
  module,records=[],interactions=[],employees=[],
  userId,isManager,onCreate,onStatus,onDelete,
  onInteract,onRegisterLocalBack,onRefresh
}) {

  const root=useRef(null);
  const menu=useRef(null);
  const scroll=useRef(0);
  const formScroll=useRef(0);

  const [wide,setWide]=useState(false);

  const [query,setQuery]=useState("");
  const [type,setType]=useState("all");
  const [topic,setTopic]=useState("all");
  const [scope,setScope]=useState("all");
  const [sort,setSort]=useState("recent");
  const [mine,setMine]=useState(false);

  const [selectedId,setSelectedId]=useState(null);
  const [detail,setDetail]=useState(false);
  const [composing,setComposing]=useState(false);
  const [editing,setEditing]=useState(null);
  const [more,setMore]=useState(false);

  const [saving,setSaving]=useState("");
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState("");
  const [publishStatus,setPublishStatus]=useState("published");

  const byId=useMemo(
    ()=>new Map(employees.map(p=>[p.id,p])),
    [employees]
  );

  const name=id=>byId.get(id)?.display_name||"Employee";

  const items=useMemo(
    ()=>records.filter(r=>r.module_id===ID),
    [records]
  );

  const ids=useMemo(
    ()=>new Set(items.map(r=>r.id)),
    [items]
  );

  const commentCounts=useMemo(()=>{
    const counts=new Map();

    for(const entry of interactions){
      if(entry.kind==="comment"&&ids.has(entry.record_id)){
        counts.set(
          entry.record_id,
          (counts.get(entry.record_id)||0)+1
        );
      }
    }

    return counts;
  },[interactions,ids]);

  const now=Date.now();

  const monday=new Date();
  monday.setHours(0,0,0,0);
  monday.setDate(monday.getDate()-((monday.getDay()+6)%7));

  const published=items.filter(r=>r.status==="published");

  const metrics=[
    [
      "Posts this week",
      published.filter(r=>time(r)>=monday.getTime()).length,
      "Visible posts published since Monday"
    ],
    [
      "Active contributors",
      new Set(
        published.filter(r=>time(r)>=now-30*86400000)
          .map(r=>r.created_by)
      ).size,
      "Visible contributors · last 30 days"
    ],
    [
      "Discussion replies",
      [...commentCounts.values()].reduce((a,b)=>a+b,0),
      "Loaded community comments"
    ],
    [
      "Pending approvals",
      items.filter(r=>r.status==="pending_approval").length,
      "Visible posts awaiting review"
    ]
  ];

  const topics=[
    ...new Set([...CATEGORIES,...items.map(category)])
  ].sort();

  const filtered=items.filter(r=>
    (!mine||r.created_by===userId)&&
    (
      type==="all"||
      (type==="draft"?
        isDraft(r):r.status===type&&!isDraft(r))
    )&&
    (topic==="all"||category(r)===topic)&&
    (scope==="all"||r.visibility===scope)&&
    [
      r.title,r.description,category(r),name(r.created_by)
    ].join(" ").toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a,b)=>
    sort==="oldest"?time(a)-time(b):time(b)-time(a)
  );

  const selected=filtered.find(r=>r.id===selectedId)
    ||(wide?filtered[0]:null);

  const showDetails=!!selected&&(wide||detail);

  const canCreate=!!(isManager||module.employeeCreate);

  const canEdit=r=>!!r&&(
    isManager||r.created_by===userId
  );

  const changed=query||type!=="all"||topic!=="all"||
    scope!=="all"||sort!=="recent"||mine;

  useEffect(()=>{

    const update=()=>
      setWide((root.current?.clientWidth||0)>=900);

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
      window.scrollTo({top:ref.current,behavior:"instant"})
    );

  const closeComposer=()=>{
    setComposing(false);
    setEditing(null);
    setError("");
    restore(formScroll);
  };

  const closeDetail=()=>{
    setDetail(false);
    restore(scroll);
  };

  useEffect(()=>onRegisterLocalBack?.(()=>{

    if(saving)return true;

    if(more){
      setMore(false);
      return true;
    }

    if(composing){
      closeComposer();
      return true;
    }

    if(!wide&&showDetails){
      closeDetail();
      return true;
    }

    return false;

  }),[onRegisterLocalBack,saving,more,composing,wide,showDetails]);

  useEffect(()=>{

    if(!more)return;

    const outside=e=>{
      if(!menu.current?.contains(e.target))setMore(false);
    };

    const escape=e=>{
      if(e.key==="Escape")setMore(false);
    };

    document.addEventListener("pointerdown",outside);
    document.addEventListener("keydown",escape);

    return()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("keydown",escape);
    };

  },[more]);

  useEffect(()=>{

    if(!root.current||typeof MutationObserver==="undefined")return;

    const observer=new MutationObserver(changes=>{

      for(const {target} of changes){
        if(
          target.dataset.activityTarget==="true"&&
          target.dataset.socialId
        ){
          setSelectedId(target.dataset.socialId);
          setDetail(true);
          setComposing(false);
        }
      }

    });

    observer.observe(root.current,{
      subtree:true,
      attributes:true,
      attributeFilter:["data-activity-target"]
    });

    return()=>observer.disconnect();

  },[]);

  function choose(r){

    if(saving||composing)return;

    if(!wide){
      scroll.current=window.scrollY;
      window.scrollTo(0,0);
    }

    setSelectedId(r.id);
    setDetail(true);
  }

  function compose(r=null){

    if(r?!canEdit(r):!canCreate)return;

    formScroll.current=window.scrollY;
    setEditing(r);

    setPublishStatus(
      r?.status==="pending_approval"?
        "pending_approval":"published"
    );

    setComposing(true);
    setError("");
    setMore(false);

    if(!wide)window.scrollTo(0,0);
  }

  async function save(e){

    e.preventDefault();

    if(saving)return;

    const draft=e.nativeEvent?.submitter?.value==="draft";

    setSaving(draft?"draft":"publish");
    setError("");

    try{

      const result=await onCreate(module,e,editing);

      if(result){
        setSelectedId(result.id||editing?.id||null);
        setDetail(false);
        setType(draft?"draft":"all");
        setMine(draft);
        setQuery("");
        setTopic("all");
        setScope("all");
        closeComposer();
      }

    }catch(e){
      setError(e?.message||"Could not save the post.");
    }finally{
      setSaving("");
    }
  }

  async function refresh(){

    if(!onRefresh||refreshing)return;

    setRefreshing(true);
    setError("");

    try{
      await onRefresh();
    }catch(e){
      setError(e?.message||"Could not refresh posts.");
    }finally{
      setRefreshing(false);
    }
  }

  function clear(){
    setQuery("");
    setType("all");
    setTopic("all");
    setScope("all");
    setSort("recent");
    setMine(false);
  }

  function view(value){
    clear();

    if(value==="mine")setMine(true);

    if(value==="draft"){
      setMine(true);
      setType("draft");
    }

    setDetail(false);
    setMore(false);
  }

  function exportPosts(){

    if(!isManager||!filtered.length)return;

    downloadCsv("techdev-social-posts.csv",[
      [
        "Author","Title","Category","Visibility",
        "Status","Date","Loaded comments"
      ],
      ...filtered.map(r=>[
        name(r.created_by),
        r.title,
        category(r),
        visible(r),
        label(r),
        formatDate(r),
        commentCounts.get(r.id)||0
      ])
    ]);
  }

  function author(id,interactive=false){

    return (
      <span className="td-social-author">

        <EmployeeAvatar
          employeeId={id}
          interactive={interactive}
        />

        <span>
          <strong>{name(id)}</strong>

          {byId.get(id)?.job_title&&(
            <small>{byId.get(id).job_title}</small>
          )}
        </span>

      </span>
    );
  }

  const composer=(
    <section className="td-eng-card td-eng-inspector td-social-composer">

      <div className="td-eng-card-heading">

        <h2>{editing?"Edit post":"Create post"}</h2>

        <button
          type="button"
          className="td-eng-icon-button"
          aria-label="Cancel"
          disabled={!!saving}
          onClick={closeComposer}
        >
          <X size={18}/>
        </button>

      </div>

      <form
        className="td-eng-form"
        key={editing?.id||"new"}
        onSubmit={save}
      >

        <div className="td-eng-full">
          {author(editing?.created_by||userId)}
        </div>

        <label className="td-eng-full">
          <span>Post title</span>

          <input
            name="title"
            required
            maxLength={180}
            defaultValue={editing?.title||""}
            placeholder="Give your update a title"
          />
        </label>

        <label>
          <span>Category</span>

          <select
            name="module_value"
            defaultValue={editing?category(editing):"General"}
          >
            {topics.map(t=>(
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>

        <label>
          <span>Status</span>

          <select
            name="post_status"
            value={publishStatus}
            onChange={e=>setPublishStatus(e.target.value)}
          >
            <option value="published">Published</option>
            <option value="pending_approval">Request review</option>
          </select>
        </label>

        <label className="td-eng-full">
          <span>Visibility when published</span>

          <select
            name="visibility"
            defaultValue={
              editing?.metadata?.social_visibility||
              editing?.visibility||"company"
            }
          >
            <option value="company">Shared with the company</option>
            <option value="private">Only me and managers</option>
          </select>
        </label>

        <label className="td-eng-full">
          <span>Post message</span>

          <textarea
            name="description"
            rows={6}
            maxLength={5000}
            defaultValue={editing?.description||""}
            placeholder="Share an update with your colleagues…"
          />
        </label>

        <label className="td-eng-full">
          <span>Resource link (optional)</span>

          <input
            name="resource_url"
            type="url"
            maxLength={2000}
            defaultValue={editing?.metadata?.resource_url||""}
            placeholder="https://"
          />
        </label>

        <p className="td-eng-note td-eng-full">
          Drafts and posts awaiting review are visible only to their author and managers.
        </p>

        {error&&<p role="alert" className="td-eng-full">{error}</p>}

        <div className="td-eng-full td-social-actions">

          {editing?.status!=="published"&&(
            <button
              type="submit"
              name="social_action"
              value="draft"
              className="td-eng-button"
              disabled={!!saving}
            >
              {saving==="draft"?"Saving…":"Save Draft"}
            </button>
          )}

          <button
            type="submit"
            name="social_action"
            value="publish"
            className="td-eng-primary"
            disabled={!!saving}
          >
            <Send size={15}/>

            {saving==="publish"?"Saving…":
              publishStatus==="pending_approval"?"Request Review":
              editing?.status==="published"?"Save Changes":"Publish Post"}

          </button>

        </div>
      </form>
    </section>
  );

  return (

    <section
      className="td-engagement-workspace td-social"
      data-module-id={ID}
      ref={root}
    >

      <header className="td-eng-page-header">

        <div className="td-eng-title-block">
          <p>Culture &amp; engagement / Internal Social Network</p>

          <div className="td-eng-title-row">
            <h1>Internal Social Network</h1>
            <span className="td-eng-count">{items.length} posts</span>
          </div>
        </div>

        <div className="td-eng-header-actions">

          {canCreate&&(
            <button
              type="button"
              className="td-eng-primary"
              onClick={()=>compose()}
              disabled={composing}
            >
              <Plus size={17}/>Create Post
            </button>
          )}

          <div className="td-eng-menu" ref={menu}>

            <button
              type="button"
              className="td-eng-icon-button"
              aria-label="More options"
              aria-expanded={more}
              onClick={()=>setMore(v=>!v)}
            >
              <MoreVertical size={19}/>
            </button>

            {more&&(
              <div className="td-eng-dropdown">

                {[
                  ["all","All posts"],
                  ["mine","My posts"],
                  ["draft","My drafts"]
                ].map(([value,text])=>(
                  <button
                    type="button"
                    key={value}
                    onClick={()=>view(value)}
                  >
                    {text}
                  </button>
                ))}

              </div>
            )}
          </div>
        </div>
      </header>

      {(!composing&&!showDetails||wide)&&(

        <div className="td-eng-stats">

          {metrics.map(([label,value,note])=>(
            <article key={label} className="td-eng-stat">
              <p>{label}</p>
              <strong>{value}</strong>
              <small>{note}</small>
            </article>
          ))}

        </div>
      )}

      {(!composing||wide)&&(!showDetails||wide)&&(

        <div className="td-eng-toolbar">

          <label className="td-eng-search">
            <Search size={16}/>

            <input
              aria-label="Search community posts"
              placeholder="Filter community posts…"
              value={query}
              onChange={e=>setQuery(e.target.value)}
            />
          </label>

          <select
            aria-label="Filter post type"
            value={type}
            onChange={e=>setType(e.target.value)}
          >
            {[
              ["all","All posts"],
              ["published","Published"],
              ["draft","Drafts"],
              ["pending_approval","In review"],
              ["open","Open"],
              ["archived","Archived"]
            ].map(([v,t])=>(
              <option key={v} value={v}>{t}</option>
            ))}
          </select>

          <select
            aria-label="Filter category"
            value={topic}
            onChange={e=>setTopic(e.target.value)}
          >
            <option value="all">All categories</option>

            {topics.map(t=>(
              <option key={t}>{t}</option>
            ))}
          </select>

          <select
            aria-label="Filter visibility"
            value={scope}
            onChange={e=>setScope(e.target.value)}
          >
            <option value="all">All visibility</option>
            <option value="company">Company-wide</option>
            <option value="private">Private</option>
          </select>

          <select
            aria-label="Sort posts"
            value={sort}
            onChange={e=>setSort(e.target.value)}
          >
            <option value="recent">Recent activity</option>
            <option value="oldest">Oldest first</option>
          </select>

          {changed&&(
            <button
              type="button"
              className="td-eng-button"
              onClick={clear}
            >
              Clear filters
            </button>
          )}

          <div className="td-eng-toolbar-actions">

            {isManager&&(
              <button
                type="button"
                className="td-eng-button"
                disabled={!filtered.length}
                onClick={exportPosts}
              >
                <Download size={15}/>Export Posts
              </button>
            )}

            {onRefresh&&(
              <button
                type="button"
                className="td-eng-icon-button"
                aria-label="Refresh"
                disabled={refreshing}
                onClick={refresh}
              >
                <RefreshCw
                  size={17}
                  className={refreshing?"td-eng-spinning":""}
                />
              </button>
            )}

          </div>
        </div>
      )}

      {error&&!composing&&(
        <p className="td-eng-note" role="alert">{error}</p>
      )}

      <div className={"td-eng-content"+(wide?" td-eng-wide":"")}>

        {(!composing&&!showDetails||wide)&&(

          <section className="td-eng-card td-eng-list">

            {!filtered.length?(

              <div className="td-eng-empty">

                <MessageSquare size={25}/>

                <strong>
                  {changed?"No matching posts":"No community posts yet"}
                </strong>

                <p>
                  {changed?"Try another search or filter.":
                    "Share your first workplace update."}
                </p>

                {canCreate&&!changed&&(
                  <button
                    type="button"
                    className="td-eng-button"
                    onClick={()=>compose()}
                  >
                    <Plus size={15}/>Create Post
                  </button>
                )}

              </div>

            ):wide?(

              <table className="td-eng-table td-social-table">

                <thead>
                  <tr>
                    {[
                      "Author",
                      "Post title & summary",
                      "Category",
                      "Visibility",
                      "Status",
                      "Date"
                    ].map(h=><th key={h}>{h}</th>)}
                  </tr>
                </thead>

                <tbody>

                  {filtered.map(r=>(

                    <tr
                      key={r.id}
                      id={"workplace-"+r.id}
                      data-social-id={r.id}
                      data-selected={
                        selected?.id===r.id&&!composing?
                          "true":undefined
                      }
                      onClick={()=>choose(r)}
                    >

                      <td>{author(r.created_by)}</td>

                      <td>
                        <button
                          type="button"
                          className="td-eng-record-title"
                          disabled={composing}
                          onClick={e=>{
                            e.stopPropagation();
                            choose(r);
                          }}
                        >
                          {r.title}
                        </button>

                        {r.description&&(
                          <small className="td-social-excerpt">
                            {r.description}
                          </small>
                        )}
                      </td>

                      <td><Category post={r}/></td>
                      <td>{visible(r)}</td>
                      <td><Status post={r}/></td>
                      <td>{formatDate(r)}</td>

                    </tr>
                  ))}
                </tbody>

              </table>

            ):(

              <div className="td-eng-mobile-list">

                {filtered.map(r=>(

                  <button
                    type="button"
                    className="td-eng-mobile-row td-social-mobile-row"
                    key={r.id}
                    id={"workplace-"+r.id}
                    data-social-id={r.id}
                    onClick={()=>choose(r)}
                  >

                    <span className="td-eng-mobile-copy">

                      {author(r.created_by)}

                      <strong>{r.title}</strong>

                      <span className="td-social-excerpt">
                        {r.description}
                      </span>

                      <span className="td-eng-mobile-meta">
                        <Category post={r}/>
                        <Status post={r}/>
                      </span>

                      <small>
                        {formatDate(r)} · {visible(r)} ·
                        {" "+(commentCounts.get(r.id)||0)} replies
                      </small>

                    </span>

                    <ChevronRight size={18}/>

                  </button>
                ))}

              </div>

            )}
          </section>
        )}

        {composing?composer:showDetails?(

          <aside
            className="td-eng-card td-eng-inspector"
            key={selected.id}
            id={!wide?"workplace-"+selected.id:undefined}
            data-social-id={!wide?selected.id:undefined}
          >

            <div className="td-eng-card-heading">

              <p className="td-eng-kicker">Post details</p>

              {!wide&&(
                <button
                  type="button"
                  className="td-eng-icon-button"
                  aria-label="Close post"
                  onClick={closeDetail}
                >
                  <X size={18}/>
                </button>
              )}

            </div>

            <div className="td-social-head">
              {author(selected.created_by,true)}
              <Status post={selected}/>
            </div>

            <p className="td-eng-note">
              {formatDate(selected)} · {visible(selected)}
            </p>

            <div className="td-social-head">

              <Category post={selected}/>

              {canEdit(selected)&&(
                <button
                  type="button"
                  className="td-eng-button"
                  onClick={()=>compose(selected)}
                >
                  <Pencil size={14}/>Edit post
                </button>
              )}

            </div>

            <div className="td-eng-card-heading">
              <h2>{selected.title}</h2>
            </div>

            <div className="td-eng-description td-social-body">
              <p>{selected.description||"No message yet."}</p>
            </div>

            {safeExternalUrl(selected.metadata?.resource_url)&&(

              <a
                className="td-eng-button"
                href={safeExternalUrl(selected.metadata.resource_url)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={15}/>Open linked resource
              </a>

            )}

            {isDraft(selected)?(

              <p className="td-eng-note">
                This post is saved privately as a draft.
              </p>

            ):(

              <RecordInteraction
                record={selected}
                interactions={interactions}
                employees={employees}
                userId={userId}
                isManager={isManager}
                onInteract={onInteract}
              />

            )}

            {canEdit(selected)&&!isDraft(selected)&&
              selected.status!=="archived"&&(

              <button
                type="button"
                className="td-eng-button td-social-archive"
                onClick={()=>{
                  if(window.confirm("Archive this post?")){
                    onStatus(selected,"archived");
                  }
                }}
              >
                Archive post
              </button>

            )}

            {isManager&&(

              <div className="td-eng-inspector-footer">

                <button
                  type="button"
                  className="td-eng-danger"
                  onClick={()=>onDelete(selected)}
                >
                  <Trash2 size={15}/>Delete post
                </button>

              </div>
            )}

          </aside>

        ):wide&&(

          <aside className="td-eng-card td-eng-inspector">

            <div className="td-eng-empty">

              <FileText size={22}/>
              <strong>Post details</strong>
              <p>Select a post to read or discuss it.</p>

              {canCreate&&(
                <button
                  type="button"
                  className="td-eng-primary"
                  onClick={()=>compose()}
                >
                  <Plus size={15}/>Create Post
                </button>
              )}

            </div>
          </aside>

        )}
      </div>
    </section>
  );
}
