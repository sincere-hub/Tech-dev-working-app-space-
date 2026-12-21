import {useCallback,useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {
  Bell,Camera,Clapperboard,Globe,Home,ImagePlus,
  MessageCircle,Plus,RefreshCw,Search,Share2,Users,
  UserRound,X
} from "lucide-react";
import {supabase} from "../lib/supabase.js";
import {chatCall,chatId} from "../lib/companyChat.js";
import {
  fileExtension,fileMime,uploadStoredFile
} from "../lib/fileTransfers.js";
import EmployeeAvatar from "./EmployeeAvatar.jsx";
import {PositionText} from "./ProfileRequirements.jsx";
import {ChatMessageText,ChatStatuses} from "./ChatSharing.jsx";

const BUCKET="td-socialite-media";
const MODULE="culture.social";
const PAGE=30;

const reactions={
  like:"👍",
  love:"❤️",
  celebrate:"🎉",
  support:"🙌",
  laugh:"😂"
};

const types=[
  "image/jpeg","image/png","image/webp",
  "image/gif","video/mp4","video/webm"
];

const date=v=>new Date(v).toLocaleString("en-ZA",{
  dateStyle:"medium",
  timeStyle:"short",
  timeZone:"Africa/Johannesburg"
});

const checked=({data,error})=>{
  if(error)throw Error(error.message);
  return data;
};

const postKind=p=>
  p.metadata?.socialite_kind==="reel"?"reel":"post";

const postMedia=p=>
  Array.isArray(p.metadata?.socialite_media)
    ?p.metadata.socialite_media:[];

function link(id){
  const url=new URL(location.pathname,location.origin);
  url.searchParams.set("notificationView","suite");
  url.searchParams.set("notificationModule",MODULE);
  url.searchParams.set("socialitePost",id);
  return url.href;
}

function Dialog({title,onClose,children,disabled=false}){
  const ref=useRef(null);

  useEffect(()=>{
    const el=ref.current;
    if(!el.open)el.showModal();
    return()=>{if(el.open)el.close()};
  },[]);

  return createPortal(
    <dialog
      ref={ref}
      className="sl-dialog"
      aria-label={title}
      onCancel={e=>{
        e.preventDefault();
        if(!disabled)onClose();
      }}
      onClick={e=>{
        if(e.target===ref.current&&!disabled)onClose();
      }}
    >
      <header>
        <strong>{title}</strong>
        <button type="button" disabled={disabled}
          aria-label="Close" onClick={onClose}>
          <X size={20}/>
        </button>
      </header>
      {children}
    </dialog>,
    document.body
  );
}

function Media({item,onImage}){
  const ref=useRef(null);
  const [url,setUrl]=useState("");
  const [visible,setVisible]=useState(false);
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);

  useEffect(()=>{
    if(!window.IntersectionObserver){
      setVisible(true);
      return;
    }

    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting){
        setVisible(true);
        observer.disconnect();
      }
    },{rootMargin:"300px"});

    observer.observe(ref.current);
    return()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    if(!visible)return;

    let live=true;
    setError("");

    const load=()=>supabase.storage
      .from(BUCKET)
      .createSignedUrl(item.path,600)
      .then(result=>{
        if(live)setUrl(checked(result).signedUrl);
      })
      .catch(e=>{
        if(live)setError(e.message);
      });

    void load();

    const timer=setInterval(load,8*60*1000);

    return()=>{
      live=false;
      clearInterval(timer);
    };
  },[visible,item.path,retry]);

  return <div className="sl-media-item" ref={ref}>
    {error?
      <button onClick={()=>setRetry(n=>n+1)}>
        Retry media
      </button>
      :!url?<span>Loading media…</span>
      :item.mime.startsWith("video/")?
        <video
          src={url}
          controls
          playsInline
          preload="metadata"
          onError={()=>setError("Video unavailable")}
        />
      :
        <button className="sl-image"
          onClick={()=>onImage(url)}
          aria-label="View image full size">
          <img
            src={url}
            loading="lazy"
            decoding="async"
            alt="Post attachment"
            onError={()=>setError("Image unavailable")}
          />
        </button>
    }
  </div>;
}

export default function Socialite({
  employees=[],
  userId,
  isManager,
  onRegisterLocalBack,
  onRefresh
}){
  const [revision,setRevision]=useState(0);
  const [tab,setTab]=useState("Feed");
  const [page,setPage]=useState(0);
  const [rows,setRows]=useState([]);
  const [counts,setCounts]=useState({});
  const [people,setPeople]=useState([]);
  const [notices,setNotices]=useState([]);
  const [unread,setUnread]=useState(0);
  const [stories,setStories]=useState([]);
  const [loading,setLoading]=useState(true);
  const [more,setMore]=useState(false);
  const [error,setError]=useState("");
  const [info,setInfo]=useState("");
  const [search,setSearch]=useState("");
  const [profile,setProfile]=useState(userId);

  const [focusId,setFocusId]=useState(
    ()=>new URLSearchParams(location.search)
      .get("socialitePost")||""
  );

  const [form,setForm]=useState(null);
  const [files,setFiles]=useState([]);
  const [busy,setBusy]=useState(false);
  const [image,setImage]=useState("");
  const [share,setShare]=useState(null);

  const lock=useRef(false);
  const sequence=useRef(0);

  const staff=employees.filter(p=>!p.is_banned);

  const name=id=>
    employees.find(p=>p.id===id)?.display_name
      ||"Former employee";

  const avatar=(id,size=42)=>
    <span className="sl-avatar"
      style={{width:size,height:size}}>
      <EmployeeAvatar
        employeeId={id}
        name={name(id)}
        interactive={false}
      />
    </span>;

  function go(next,id=userId){
    sequence.current++;
    setTab(next);
    setProfile(id);
    setPage(0);
    setSearch("");
    setFocusId("");
    setRows([]);
    setLoading(true);
    setRevision(n=>n+1);
  }

  const load=useCallback(async()=>{
    const current=++sequence.current;

    try{
      const session=checked(
        await supabase.auth.getSession()
      ).session;

      if(session?.user.id!==userId)
        throw Error("Your session changed.");

      let q=supabase.from("workplace_records")
        .select("*")
        .eq("module_id",MODULE);

      if(focusId){
        q=q.eq("id",focusId)
          .eq("status","published");
      }else if(tab==="My posts"){
        q=q.eq("created_by",profile)
          .neq("status","archived");
      }else if(tab==="Review"&&isManager){
        q=q.eq("status","pending_approval");
      }else if(tab==="Archive"){
        q=q.eq("created_by",userId)
          .eq("status","archived");
      }else{
        q=q.eq("status","published")
          .eq("visibility","company");
      }

      if(!focusId){
        if(tab==="Reels")
          q=q.eq("metadata->>socialite_kind","reel");

        if(tab==="Profile")
          q=q.eq("created_by",profile);

        if(search.trim()&&
          !["People","Notifications"].includes(tab)){
          q=q.ilike(
            "description",
            "%"+search.trim().replace(/[%_]/g,"")+"%"
          );
        }
      }

      const [
        posts,connections,notifications,unseen,storyResult
      ]=await Promise.all([
        q.order("created_at",{ascending:false})
          .order("id",{ascending:false})
          .range(page*PAGE,page*PAGE+PAGE),

        supabase.from("td_socialite_connections")
          .select("*"),

        supabase.from("td_socialite_notifications")
          .select("*")
          .order("created_at",{ascending:false})
          .limit(100),

        supabase.from("td_socialite_notifications")
          .select("id",{count:"exact",head:true})
          .is("read_at",null),

        chatCall(userId,"td_chat_status_feed")
          .catch(()=>null)
      ]);

      const data=checked(posts)||[];
      const list=data.slice(0,PAGE);

      const stats=list.length?
        await chatCall(userId,"td_socialite_counts",{
          p_ids:list.map(p=>p.id)
        }):[];

      if(current!==sequence.current)return;

      setRows(list);
      setMore(data.length>PAGE);

      setCounts(Object.fromEntries(
        (stats||[]).map(r=>[r.record_id,r])
      ));

      setPeople(checked(connections)||[]);
      setNotices(checked(notifications)||[]);

      checked(unseen);
      setUnread(unseen.count||0);

      if(storyResult){
        setStories(
          (storyResult.posts||[]).filter(s=>
            Date.parse(s.expires_at)>
            Date.parse(storyResult.server_now)
          )
        );
      }

      setError("");

    }catch(e){
      if(current===sequence.current)setError(e.message);
    }finally{
      if(current===sequence.current)setLoading(false);
    }
  },[
    userId,tab,page,profile,search,
    focusId,isManager,revision
  ]);

  useEffect(()=>{
    void load();

    const timer=setInterval(()=>{
      if(!document.hidden)void load();
    },30000);

    window.addEventListener("focus",load);

    return()=>{
      sequence.current++;
      clearInterval(timer);
      window.removeEventListener("focus",load);
    };
  },[load]);

  useEffect(()=>{
    if(focusId){
      const url=new URL(location.href);
      url.searchParams.delete("socialitePost");
      history.replaceState(history.state,"",url);
    }
  },[focusId]);

  useEffect(()=>onRegisterLocalBack?.(()=>{
    if(lock.current)return true;
    if(image){setImage("");return true}
    if(share){setShare(null);return true}
    if(form){setForm(null);setFiles([]);return true}
    if(tab!=="Feed"||focusId){
      go("Feed");
      return true;
    }
    return false;
  }),[onRegisterLocalBack,image,share,form,tab,focusId]);

  const refresh=()=>{
    setLoading(true);
    void load();
  };

  async function action(fn,message=""){
    if(lock.current)return;

    lock.current=true;
    setBusy(true);
    setError("");
    setInfo("");

    try{
      await fn();
      setInfo(message);
      await load();
      return true;
    }catch(e){
      setError(e.message);
      return false;
    }finally{
      lock.current=false;
      setBusy(false);
    }
  }

  function compose(kind="post",p=null,body=""){
    setFiles([]);
    setError("");

    setForm({
      id:p?.id||chatId(),
      title:p?.title||"",
      body:p?.description||body,
      kind:p?postKind(p):kind,
      private:p?
        p.metadata?.social_visibility==="private"
        ||p.status==="published"&&p.visibility==="private"
        :false,
      existing:p
    });
  }

  function pick(e){
    const next=Array.from(e.target.files||[]);

    if(
      next.length>6
      ||next.some(f=>
        !types.includes(fileMime(f))
        ||f.size<1
        ||f.size>20*1048576
      )
      ||next.reduce((n,f)=>n+f.size,0)>40*1048576
    ){
      setError(
        "Use up to six JPG, PNG, WebP, GIF, MP4 or WebM files, 20 MiB each and 40 MiB total."
      );
      e.target.value="";
      setFiles([]);
      return;
    }

    setError("");
    setFiles(next);
  }

  async function save(publish){

    if(
      !form.title.trim()
      &&!form.body.trim()
      &&!files.length
      &&!postMedia(form.existing||{}).length
    ){
      setError("Write something or add media.");
      return;
    }

    if(
      form.kind==="reel"
      &&!form.existing
      &&(
        files.length!==1
        ||!fileMime(files[0]).startsWith("video/")
      )
    ){
      setError("Choose one video for your reel.");
      return;
    }

    const ok=await action(async()=>{

      const paths=[];

      for(const file of files){
        const path=userId+"/"+form.id+"/"+
          chatId()+"."+fileExtension(file.name);

        await uploadStoredFile(
          BUCKET,path,file,userId
        ).then(checked);

        paths.push(path);
      }

      await chatCall(userId,"td_socialite_save",{
        p_id:form.id,
        p_title:form.title.trim()
          ||form.body.trim().slice(0,180)
          ||(form.kind==="reel"?"Reel":"Media post"),
        p_body:form.body,
        p_kind:form.kind,
        p_publish:publish,
        p_private:form.private,
        p_paths:form.existing?null:paths
      });

      setForm(null);
      setFiles([]);

      void Promise.resolve(onRefresh?.()).catch(()=>{});

    },publish?"Post published.":"Draft saved.");

    if(ok)go(publish?"Feed":"My posts");

    return ok;
  }

  async function react(p,value){
    await action(async()=>{
      const q=supabase.from("td_socialite_reactions");

      if(counts[p.id]?.mine===value){
        checked(await q.delete()
          .eq("record_id",p.id)
          .eq("employee_id",userId));
      }else{
        checked(await q.upsert({
          record_id:p.id,
          employee_id:userId,
          reaction:value
        },{onConflict:"record_id,employee_id"}));
      }
    });
  }

  function connect(id,operation){
    return action(()=>chatCall(
      userId,"td_socialite_connect",{
        p_employee:id,
        p_action:operation
      }
    ));
  }

  const connection=id=>people.find(c=>
    [c.requester_id,c.recipient_id].includes(id)
  );

  function connectionButtons(id){
    const c=connection(id);

    if(!c)return <button disabled={busy}
      onClick={()=>connect(id,"request")}>Connect</button>;

    if(c.state==="accepted")return <button disabled={busy}
      onClick={()=>connect(id,"remove")}>
      Connected · Remove
    </button>;

    return c.recipient_id===userId?
      <>
        <button disabled={busy}
          onClick={()=>connect(id,"accept")}>Accept</button>
        <button disabled={busy}
          onClick={()=>connect(id,"remove")}>Decline</button>
      </>
      :
      <button disabled={busy}
        onClick={()=>connect(id,"remove")}>
        Cancel request
      </button>;
  }

  const storyCards=[
    ...new Map(
      stories.map(s=>[s.employee_id,s])
    ).values()
  ].slice(0,12);

  const showPosts=!["People","Notifications"].includes(tab);

  const tabs=[
    ["Feed",Home],
    ["Reels",Clapperboard],
    ["People",Users],
    ["Notifications",Bell],
    ["My posts",UserRound]
  ];

  if(isManager)tabs.push(["Review",Globe]);

  return <section className="td-socialite">

    <header className="sl-top">
      <div>
        <h1>Socialite</h1>
        <p>Connect with your TechDev colleagues.</p>
      </div>
      <button className="sl-primary"
        onClick={()=>compose()}>
        <Plus size={18}/> Create post
      </button>
    </header>

    <nav className="sl-tabs"
      aria-label="Socialite navigation">

      {tabs.map(([label,Icon])=>
        <button key={label}
          type="button"
          aria-current={tab===label?"page":undefined}
          onClick={()=>go(label)}>
          <Icon size={18}/>
          <span>{label}</span>
          {label==="Notifications"&&unread>0&&
            <b>{unread>99?"99+":unread}</b>}
        </button>
      )}

    </nav>

    <div className="sl-tools">
      <label>
        <Search size={17}/>
        <input
          placeholder={
            tab==="People"?"Find colleagues":"Search posts"
          }
          value={search}
          onChange={e=>{
            setSearch(e.target.value);
            setPage(0);
          }}
          disabled={tab==="Notifications"}
        />
      </label>

      <button type="button" onClick={refresh}
        aria-label="Refresh Socialite">
        <RefreshCw size={18}
          className={loading?"sl-spinning":""}/>
      </button>
    </div>

    {error&&<p className="sl-alert"
      role="alert">{error}</p>}

    {info&&<p className="sl-info"
      role="status">{info}</p>}

    <div className="sl-layout">

      <div className="sl-stream">

        {tab==="Feed"&&!focusId&&<>
          <section className="sl-card sl-stories">

            <div className="sl-section-head">
              <h2>Stories</h2>
              <ChatStatuses
                userId={userId}
                employees={employees}
                triggerContent="View all"
                dialogTitle="Stories"
              />
            </div>

            <div className="sl-story-row">

              <ChatStatuses
                userId={userId}
                employees={employees}
                createOnOpen
                dialogTitle="Create story"
                triggerContent={<>
                  <span className="sl-story-plus">
                    <Plus size={27}/>
                  </span>
                  <span>Create story</span>
                </>}
              />

              {storyCards.map(s=>
                <ChatStatuses
                  key={s.employee_id}
                  userId={userId}
                  employees={employees}
                  dialogTitle="Stories"
                  initialStatusId={s.id}
                  triggerContent={<>
                    {avatar(s.employee_id,54)}
                    <span>
                      {s.employee_id===userId
                        ?"Your story":name(s.employee_id)}
                    </span>
                  </>}
                />
              )}

            </div>
          </section>

          <div className="sl-card sl-compose">
            {avatar(userId)}
            <button onClick={()=>compose()}>
              Share an update with your team
            </button>
            <button onClick={()=>compose()}
              aria-label="Add photo">
              <ImagePlus size={20}/>
            </button>
            <button onClick={()=>compose("reel")}
              aria-label="Create reel">
              <Clapperboard size={20}/>
            </button>
          </div>
        </>}

        {tab==="Reels"&&
          <div className="sl-section-head">
            <h2>Reels</h2>
            <button className="sl-primary"
              onClick={()=>compose("reel")}>
              <Camera size={18}/> New reel
            </button>
          </div>
        }

        {["Profile","My posts","Archive"].includes(tab)&&
          <section className="sl-card sl-profile">
            {avatar(profile,72)}
            <div>
              <h2>{name(profile)}</h2>
              <PositionText person={
                employees.find(p=>p.id===profile)
              }/>
            </div>
            {profile===userId?
              <button onClick={()=>go(
                tab==="Archive"?"My posts":"Archive"
              )}>
                {tab==="Archive"?"Back to posts":"Archive"}
              </button>
              :connectionButtons(profile)
            }
          </section>
        }

        {focusId&&
          <button onClick={()=>go("Feed")}>
            ← Back to feed
          </button>
        }

        {tab==="People"&&
          <section className="sl-card sl-people">
            <h2>Colleagues</h2>

            {staff.filter(p=>
              p.id!==userId
              &&p.display_name?.toLowerCase()
                .includes(search.toLowerCase())
            ).map(p=>
              <div className="sl-person" key={p.id}>
                {avatar(p.id)}

                <button className="sl-person-name"
                  onClick={()=>go("Profile",p.id)}>
                  {p.display_name}
                  <small><PositionText person={p}/></small>
                </button>

                <div>{connectionButtons(p.id)}</div>
              </div>
            )}
          </section>
        }

        {tab==="Notifications"&&
          <section className="sl-card sl-people">

            <div className="sl-section-head">
              <h2>Notifications</h2>
              <button disabled={busy||!unread}
                onClick={()=>action(async()=>
                  checked(await supabase
                    .from("td_socialite_notifications")
                    .update({read_at:new Date().toISOString()})
                    .eq("employee_id",userId)
                    .is("read_at",null))
                )}>
                Mark all read
              </button>
            </div>

            {!notices.length&&
              <p>No social notifications yet.</p>
            }

            {notices.map(n=>
              <button
                key={n.id}
                className={"sl-notice "+
                  (!n.read_at?"sl-unread":"")}
                onClick={async()=>{
                  try{
                    checked(await supabase
                      .from("td_socialite_notifications")
                      .update({read_at:new Date().toISOString()})
                      .eq("id",n.id)
                      .eq("employee_id",userId));

                    if(n.record_id){
                      go("Feed");
                      setFocusId(n.record_id);
                    }else go("People");

                  }catch(e){setError(e.message)}
                }}
              >
                {avatar(n.actor_id)}
                <span>
                  <strong>{name(n.actor_id)}</strong>
                  {" "}
                  {({
                    comment:"commented on your post",
                    reaction:"reacted to your post",
                    request:"sent a connection request",
                    accepted:"accepted your connection"
                  })[n.kind]}
                  <small>{date(n.created_at)}</small>
                </span>
              </button>
            )}
          </section>
        }

        {showPosts&&rows.map(p=>
          <article key={p.id}
            className={"sl-card sl-post "+
              (postKind(p)==="reel"?"sl-reel":"")}>

            <header className="sl-post-head">

              {avatar(p.created_by)}

              <div>
                <button className="sl-person-name"
                  onClick={()=>go(
                    p.created_by===userId
                      ?"My posts":"Profile",
                    p.created_by
                  )}>
                  {name(p.created_by)}
                </button>
                <small>
                  {date(p.metadata?.social_published_at
                    ||p.created_at)}
                  {" · "}
                  {p.status==="published"
                    ?(p.visibility==="company"?"Company":"Private")
                    :p.status==="open"
                    ?"Draft":p.status.replaceAll("_"," ")}
                </small>
              </div>

              {(p.created_by===userId||isManager)&&
                <details className="sl-menu">
                  <summary aria-label="Post options">
                    •••
                  </summary>
                  <div>

                    {p.created_by===userId
                      &&p.status!=="archived"&&
                      <button onClick={()=>compose(postKind(p),p)}>
                        Edit post
                      </button>
                    }

                    {p.status!=="archived"&&
                      <button disabled={busy}
                        onClick={()=>{
                          if(confirm("Archive this post?"))
                            void action(async()=>checked(
                              await supabase
                                .from("workplace_records")
                                .update({
                                  status:"archived",
                                  visibility:"private"
                                })
                                .eq("id",p.id)
                                .select("id")
                                .single()
                            ),"Post archived.");
                        }}>
                        Archive
                      </button>
                    }

                    {isManager&&p.status==="pending_approval"&&
                      <button onClick={()=>action(
                        async()=>checked(await supabase
                          .from("workplace_records")
                          .update({
                            status:"published",
                            visibility:
                              p.metadata?.social_visibility==="private"
                                ?"private":"company"
                          })
                          .eq("id",p.id)
                          .select("id").single()),
                        "Post approved."
                      )}>
                        Approve
                      </button>
                    }

                  </div>
                </details>
              }

            </header>

            {p.title&&p.title!==p.description?.slice(0,180)&&
              <h3>{p.title}</h3>}

            {p.description&&
              <p className="sl-caption">
                <ChatMessageText text={p.description}
                  employees={employees}/>
              </p>
            }

            {p.metadata?.resource_url
              &&/^https:\/\//i.test(p.metadata.resource_url)&&
              <a href={p.metadata.resource_url}
                target="_blank" rel="noopener noreferrer">
                Open resource
              </a>
            }

            {postMedia(p).length>0&&
              <div className={"sl-media "+
                (postMedia(p).length===1?"sl-single":"")}>

                {postMedia(p).map(item=>
                  <Media key={item.path} item={item}
                    onImage={setImage}/>
                )}

              </div>
            }

            {p.status==="published"&&<>

              <div className="sl-counts">
                <span>{counts[p.id]?.reactions||0} reactions</span>
                <span>{counts[p.id]?.comments||0} comments</span>
              </div>

              <div className="sl-actions">

                {Object.entries(reactions).map(([value,emoji])=>
                  <button key={value}
                    type="button"
                    title={value}
                    aria-label={value}
                    aria-pressed={counts[p.id]?.mine===value}
                    disabled={busy}
                    onClick={()=>react(p,value)}>
                    {emoji}
                  </button>
                )}

                {p.visibility==="company"&&
                  <button onClick={()=>setShare(p)}>
                    <Share2 size={17}/><span>Share</span>
                  </button>
                }

              </div>

              <Comments
                post={p}
                userId={userId}
                employees={employees}
                avatar={avatar}
                name={name}
                onSaved={load}
              />

            </>}

          </article>
        )}

        {showPosts&&!loading&&!rows.length&&
          <div className="sl-card sl-empty">
            <MessageCircle size={30}/>
            <h3>{focusId
              ?"This post is unavailable":"Nothing here yet"}
            </h3>
            <p>{focusId
              ?"It may have been archived or made private."
              :"New posts will appear here."}
            </p>
          </div>
        }

        {loading&&
          <div className="sl-card sl-empty" role="status">
            Loading Socialite…
          </div>
        }

        {showPosts&&!focusId&&(more||page>0)&&
          <div className="sl-pages">
            <button disabled={!page||loading}
              onClick={()=>setPage(p=>p-1)}>
              Previous
            </button>
            <span>Page {page+1}</span>
            <button disabled={!more||loading}
              onClick={()=>setPage(p=>p+1)}>
              Next
            </button>
          </div>
        }

      </div>

      <aside className="sl-sidebar">

        <section className="sl-card sl-profile">
          {avatar(userId,60)}
          <div>
            <h2>{name(userId)}</h2>
            <PositionText person={
              employees.find(p=>p.id===userId)
            }/>
            <button onClick={()=>go("My posts")}>
              My profile
            </button>
          </div>
        </section>

        <section className="sl-card sl-people">
          <div className="sl-section-head">
            <h2>Colleagues</h2>
            <button onClick={()=>go("People")}>See all</button>
          </div>

          {staff.filter(p=>p.id!==userId)
            .slice(0,6).map(p=>
              <div key={p.id} className="sl-person">
                {avatar(p.id,34)}
                <button className="sl-person-name"
                  onClick={()=>go("Profile",p.id)}>
                  {p.display_name}
                </button>
              </div>
            )}
        </section>

      </aside>

    </div>

    {form&&
      <Dialog title={
        form.existing?"Edit post":
        form.kind==="reel"?"Create reel":"Create post"
      }
        disabled={busy}
        onClose={()=>{
          setForm(null);
          setFiles([]);
          setError("");
        }}>

        <form className="sl-form"
          onSubmit={e=>{
            e.preventDefault();
            void save(true);
          }}>

          <div className="sl-post-head">
            {avatar(userId)}
            <strong>{name(userId)}</strong>
          </div>

          <label>Audience
            <select value={form.private?"private":"company"}
              onChange={e=>setForm(f=>({
                ...f,private:e.target.value==="private"
              }))}>
              <option value="company">Entire company</option>
              <option value="private">Only me and managers</option>
            </select>
          </label>

          <label>Title (optional)
            <input value={form.title} maxLength={180}
              onChange={e=>setForm(f=>({
                ...f,title:e.target.value
              }))}/>
          </label>

          <label>Post
            <textarea value={form.body}
              maxLength={5000}
              rows={5}
              placeholder="What would you like to share?"
              onChange={e=>setForm(f=>({
                ...f,body:e.target.value
              }))}/>
          </label>

          {!form.existing&&
            <label className="sl-file">
              <ImagePlus size={21}/>
              Add photos or videos
              <input type="file"
                accept={form.kind==="reel"
                  ?"video/mp4,video/webm"
                  :types.join(",")}
                multiple={form.kind!=="reel"}
                onChange={pick}/>
              <small>{files.length
                ?files.map(f=>f.name).join(", ")
                :"Up to six files · 20 MiB each · 40 MiB total"}
              </small>
            </label>
          }

          {form.existing
            &&postMedia(form.existing).length>0&&
            <small>Existing attachments will be retained.</small>
          }

          {error&&<p className="sl-alert">{error}</p>}

          <footer>
            <button type="button" disabled={busy}
              onClick={()=>save(false)}>
              Save draft
            </button>
            <button className="sl-primary"
              disabled={busy} type="submit">
              {busy?"Saving…":"Publish"}
            </button>
          </footer>

        </form>

      </Dialog>
    }

    {image&&
      <Dialog title="Photo" onClose={()=>setImage("")}>
        <img className="sl-large-image"
          src={image} alt="Post attachment"/>
      </Dialog>
    }

    {share&&
      <Dialog title="Share post" disabled={busy}
        onClose={()=>setShare(null)}>

        <div className="sl-form">

          <button onClick={()=>action(async()=>{
            await navigator.clipboard.writeText(link(share.id));
            setShare(null);
          },"Link copied.")}>
            Copy post link
          </button>

          <button onClick={()=>{
            compose("post",null,link(share.id));
            setShare(null);
          }}>
            Share to feed
          </button>

          <button onClick={()=>action(async()=>{
            await chatCall(userId,"td_chat_status_publish",{
              p_id:chatId(),
              p_body:link(share.id),
              p_upload:null,
              p_audience:null
            });
            setShare(null);
          },"Shared to your story.")}>
            Share to company story
          </button>

          <strong>Send to colleague</strong>

          <div className="sl-share-people">
            {staff.filter(p=>p.id!==userId).map(p=>
              <button key={p.id} disabled={busy}
                onClick={()=>action(async()=>{

                  const room=await chatCall(
                    userId,"td_chat_open_direct",{
                      p_employee_id:p.id
                    }
                  );

                  await chatCall(userId,"td_chat_send",{
                    p_room:room,
                    p_body:link(share.id),
                    p_client_id:chatId()
                  });

                  setShare(null);

                },"Sent to chat.")}>
                {avatar(p.id,32)}
                {p.display_name}
              </button>
            )}
          </div>

          {error&&<p className="sl-alert">{error}</p>}

        </div>

      </Dialog>
    }

  </section>;
}

function Comments({
  post,userId,employees,avatar,name,onSaved
}){
  const [open,setOpen]=useState(false);
  const [rows,setRows]=useState([]);
  const [text,setText]=useState("");
  const [reply,setReply]=useState(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [limit,setLimit]=useState(40);

  const load=useCallback(async()=>{
    try{
      const data=checked(await supabase
        .from("workplace_interactions")
        .select("*")
        .eq("record_id",post.id)
        .eq("kind","comment")
        .order("created_at",{ascending:false})
        .limit(limit)
      );
      setRows((data||[]).reverse());
    }catch(e){setError(e.message)}
  },[post.id,limit]);

  useEffect(()=>{
    if(open){
      void load();
      const timer=setInterval(load,15000);
      return()=>clearInterval(timer);
    }
  },[open,load]);

  return <div className="sl-comments">
    <button className="sl-comment-toggle"
      onClick={()=>setOpen(v=>!v)}>
      <MessageCircle size={18}/>
      {open?"Hide comments":"Comment"}
    </button>

    {open&&<>

      <div className="sl-comment-list">

        {rows.length===limit&&
          <button onClick={()=>setLimit(n=>n+40)}>
            Load older comments
          </button>
        }

        {rows.map(r=>
          <div className={"sl-comment "+
            (r.social_reply_to?"sl-reply":"")}
            key={r.id}>

            {avatar(r.employee_id,30)}

            <div>
              <strong>{name(r.employee_id)}</strong>

              {r.social_reply_to&&
                <small>Reply to {
                  name(rows.find(p=>
                    p.id===r.social_reply_to
                  )?.employee_id)
                }</small>
              }

              <p>
                <ChatMessageText text={r.body}
                  employees={employees}/>
              </p>

              <small>
                {date(r.created_at)}
                {" · "}
                <button onClick={()=>setReply(r)}>
                  Reply
                </button>
              </small>
            </div>

          </div>
        )}

      </div>

      {reply&&
        <div className="sl-section-head">
          Replying to {name(reply.employee_id)}
          <button onClick={()=>setReply(null)}
            aria-label="Cancel reply">
            <X size={15}/>
          </button>
        </div>
      }

      <form onSubmit={async e=>{
        e.preventDefault();

        if(!text.trim()||busy)return;

        setBusy(true);
        setError("");

        try{
          await chatCall(userId,"td_socialite_comment",{
            p_record:post.id,
            p_body:text,
            p_parent:reply?.id||null
          });

          setText("");
          setReply(null);

          await load();
          void onSaved();

        }catch(e){
          setError(e.message);
        }finally{
          setBusy(false);
        }
      }}>

        <textarea
          value={text}
          onChange={e=>setText(e.target.value)}
          maxLength={2000}
          rows={2}
          placeholder="Write a comment…"
        />

        <button className="sl-primary"
          type="submit" disabled={busy||!text.trim()}>
          Send
        </button>

      </form>

      {error&&<p className="sl-alert">{error}</p>}

    </>}
  </div>;
}
