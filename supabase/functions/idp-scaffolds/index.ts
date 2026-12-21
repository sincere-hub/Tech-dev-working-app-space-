import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info,idempotency-key",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: unknown) => Response.json(body, {status, headers});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const slugPattern = /^(?=.{3,48}$)[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const orgPattern = /^(?=.{1,39}$)[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/;
const repositoryPattern = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/;
const reserved = new Set("admin api docs assets status auth login logout dashboard production www app github root support health internal techdev catalog environments scaffolding settings".split(" "));
const blueprints = {
  "static-site@1": {name:"Static website",category:"Frontend",kind:"website",runtime:"static",build_command:"echo Static site",publish_dir:"."},
  "node-api@1": {name:"Node HTTP API",category:"API",kind:"api",runtime:"server",build_command:"npm test",publish_dir:"."},
  "node-worker@1": {name:"Node worker",category:"Worker",kind:"worker",runtime:"server",build_command:"npm test",publish_dir:"."},
  "node-fullstack@1": {name:"Node full-stack",category:"Full-stack",kind:"api",runtime:"server",build_command:"npm test",publish_dir:"."},
};

type Job = Record<string, any>;
type Input = {
  templateId: keyof typeof blueprints; slug:string; displayName:string; ownerId:string;
  lifecycle:string; org:string; createRemoteRepo:boolean; remoteTemplate?:string;
  description:string; variables:Record<string, string|number>;
};

class Fault extends Error {
  constructor(public status:number, public code:string, message:string) { super(message); }
}
function fail(status:number, code:string, message:string): never { throw new Fault(status,code,message); }
const string = (value:unknown) => typeof value === "string" ? value.trim() : "";
function validated(body:any, actor:string):Input {
  if(!body || typeof body!=="object" || Array.isArray(body))
    fail(400,"invalid_request","Send a JSON scaffold request.");
  const templateId=string(body.templateId) as Input["templateId"];
  const slug=string(body.slug),displayName=string(body.displayName),ownerId=string(body.ownerId)||actor;
  const lifecycle=string(body.lifecycle)||"development",org=string(body.org).toLowerCase();
  const remoteTemplate=string(body.remoteTemplate);
  const description=string(body.description);
  if(!Object.hasOwn(blueprints,templateId))
    fail(400,"invalid_template","Choose one of the versioned TechDev starters.");
  if(!slugPattern.test(slug)||reserved.has(slug)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(slug))
    fail(400,"invalid_slug","Use a unique 3–48 character lowercase kebab-case slug.");
  if(!displayName||displayName.length>120||/[\r\n\0]/.test(displayName)||description.length>1000||
     !uuid.test(ownerId)||!["development","production","deprecated"].includes(lifecycle))
    fail(400,"invalid_metadata","Check the display name, owner, lifecycle and description.");
  if(typeof body.createRemoteRepo!=="boolean")
    fail(400,"invalid_mode","Explicitly choose whether to create a private GitHub repository.");
  if(org&&!orgPattern.test(org))
    fail(400,"invalid_org","Choose a valid GitHub organisation.");
  if(body.createRemoteRepo&&(!org||!repositoryPattern.test(remoteTemplate)||
      remoteTemplate.split("/")[0].toLowerCase()!==org||!orgPattern.test(remoteTemplate.split("/")[0])||
      !/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(remoteTemplate.split("/")[1])||
      remoteTemplate.toLowerCase()===org+"/"+slug))
    fail(400,"invalid_remote_template","Choose an approved private template in the same organisation.");
  const vars=body.variables??{};
  if(!vars||typeof vars!=="object"||Array.isArray(vars)||
     Object.keys(vars).some(key=>!["buildCommand","publishDir","port","healthcheck"].includes(key)))
    fail(400,"invalid_variables","Only supported starter parameters are accepted. Never include secrets.");
  const variables:Input["variables"]={};
  for(const key of Object.keys(vars).sort()){
    const val=vars[key];
    if(val===""||val===null||val===undefined)continue;
    if(key==="port") {
      const number=typeof val==="number"||/^\d{1,5}$/.test(string(val)) ? Number(val) : NaN;
      if(![ "node-api@1","node-fullstack@1"].includes(templateId)||!Number.isInteger(number)||number<1||number>65535)
        fail(400,"invalid_port","Use a port from 1 to 65535 for an API or Full-stack starter.");
      variables[key]=number;
      continue;
    }
    const raw=string(val);
    if(!raw||
      (key==="buildCommand"&&(raw.length>500||/[\r\n\0]/.test(raw)))||
      (key==="publishDir"&&(!/^[A-Za-z0-9._/-]{1,120}$/.test(raw)||
        /(^\/|\/\/|(^|\/)\.\.(\/|$))/.test(raw)))||
      (key==="healthcheck"&&(![ "node-api@1","node-fullstack@1"].includes(templateId)||
        !/^\/[A-Za-z0-9/_-]{0,119}$/.test(raw)||raw.includes("//"))))
      fail(400,"invalid_variables","Check the build command, publish directory or health route.");
    variables[key]=raw;
  }
  return {templateId,slug,displayName,ownerId:ownerId.toLowerCase(),lifecycle,
    org,createRemoteRepo:body.createRemoteRepo,remoteTemplate:body.createRemoteRepo?remoteTemplate.toLowerCase():undefined,
    description,variables};
}

const verifyRepo = (url:unknown, org:string, slug:string) =>
  typeof url==="string" && url.toLowerCase()==="https://github.com/"+org.toLowerCase()+"/"+slug ? url : null;
function jobView(job:Job) {
  const originalPhase=String(job.status);
  const stamp=Date.parse(job.updated_at);
  const stale=["creating","registering","repository_created"].includes(originalPhase)&&Number.isFinite(stamp)&&Date.now()-stamp>180000;
  const phase=stale?"unknown":originalPhase;
  const status=({
    queued:"queued",creating:"generating",repository_created:"registering",registering:"registering",
    registered:"completed",creation_failed:"failed",registration_failed:"failed",unknown:"failed",rolled_back:"rolled_back",
  } as Record<string,string>)[phase]||"failed";
  const errors:Record<string,string>={
    repository_rejected:"GitHub did not create the repository. Check template access before trying a new request.",
    provider_outcome_unknown:"Provider outcome is unknown. Check GitHub before retrying; this request will not create a second repository.",
    catalog_outcome_unknown:"Catalog outcome is unknown. Check the catalog before trying another request.",
    catalog_rejected:"The catalog rejected the service. Check the owner and your access.",
    slug_reserved:"This service slug already exists in the catalog.",
    register_failed:"The repository was created. Registration is incomplete and can be retried without recreating it.",
    metadata_failed:"The repository exists. The requested catalog metadata could not be saved.",
  };
  const remote=Boolean(job.request?.createRemoteRepo);
  const ready=Boolean(job.provider_repository);
  const regState=phase==="registered"?"completed":phase==="registration_failed"?"failed":
    ["repository_created","registering"].includes(phase)?"running":"queued";
  return {
    jobId:job.id,status,phase,slug:job.slug,templateId:job.template,
    repositoryUrl:job.provider_repository||null,serviceId:job.service_id||null,
    createdAt:job.created_at,updatedAt:job.updated_at,
    error:stale?"No result was confirmed within three minutes. Check the provider and catalog before attempting another request.":job.error_code ? errors[job.error_code]||"The scaffold could not be completed. Check its status before retrying." : null,
    retryable:phase==="registration_failed"&&Boolean(job.provider_repository||job.service_id),
    steps:[
      ...(remote?[{step:"generate",name:"Create private repository",status:ready?"completed":phase==="creating"?"running":
        ["creation_failed","unknown"].includes(phase)?"failed":"queued"}]:[]),
      {step:"register",name:"Register in service catalog",status:!remote&&phase==="creating"?"running":
        !remote&&["creation_failed","unknown"].includes(phase)?"failed":regState},
    ],
  };
}

Deno.serve(async req=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  let auditRejected:((code:string)=>Promise<void>)|undefined;
  let audited=false;
  try{
    const parts=new URL(req.url).pathname.split("/").filter(Boolean);
    const ix=parts.indexOf("idp-scaffolds");
    const path=ix<0?[]:parts.slice(ix+1);
    const [collection,id,subaction]=path;
    const authorization=req.headers.get("Authorization")||"";
    if(!/^Bearer\s+\S+$/i.test(authorization))
      fail(401,"sign_in","Sign in to use Scaffolding.");
    const url=Deno.env.get("SUPABASE_URL")!;
    const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
    const user=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
    const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
    const identity=await user.auth.getUser(authorization.replace(/^Bearer\s+/i,""));
    const actor=identity.data.user?.id;
    if(identity.error||!actor) fail(401,"sign_in","Sign in again to use Scaffolding.");
    let auditSlug="",auditTemplate:string|null=null;
    if(req.method==="POST"&&["scaffolds","services"].includes(collection)&&!id){
      auditRejected=async code=>{await db.rpc("td_idp_scaffold_rejected",{
        p_actor:actor,p_slug:auditSlug,p_template:auditTemplate,p_error:code,
      });};
    }
    const access=await user.rpc("td_idp_allowed");
    if(access.error||access.data!==true) fail(403,"forbidden","You do not have access to the developer platform.");
    const admin=await user.rpc("td_idp_admin");
    const mayWrite=admin.data===true&&!admin.error;
    if(req.method==="POST"&&!mayWrite) fail(403,"admin_required","Only IDP admins can create services or choose catalog owners and lifecycles.");

    async function adapter(action:string,body:Record<string, unknown>={}):Promise<any>{
      const response=await fetch(new URL("/functions/v1/idp-repositories",url),{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(40000),
        headers:{Authorization:authorization,apikey:anon,"Content-Type":"application/json"},
        body:JSON.stringify({action,...body}),
      });
      let result;
      try{result=await response.json();}catch{result=null;}
      if(!response.ok||!result||result.error)
        fail(response.ok?502:response.status,result?.outcome==="not_created"?"not_created":"github_unavailable",
          "The connected GitHub adapter could not complete this action.");
      return result;
    }

    const jobFields="id,actor_id,idempotency_key,slug,template,status,request,provider_repository,service_id,error_code,attempt_id,created_at,updated_at";
    const dbValue=async (query:PromiseLike<{data:any,error:any}>)=>{
      const result=await query;
      if(result.error)fail(503,"jobs_unavailable","Scaffold jobs are unavailable. Apply the Scaffolding database migration.");
      return result.data;
    };
    const respondJob=(job:Job,code=200)=>reply(code,{job:jobView(job)});
    function conflict(claim:any){
      const labels:Record<string,string>={idempotency_mismatch:"This request key belongs to a different scaffold.",
        slug_reserved:"This service slug already belongs to a scaffold or catalog entry.",
        not_retryable:"This job cannot be retried safely. Check its current status.",
        not_found:"Scaffold job not found."};
      const code=String(claim?.reason||"job_conflict");
      return reply(code==="not_found"?404:409,{error:labels[code]||"The scaffold request conflicts with an existing job.",code});
    }
    const finish=async(job:Job,state:string,options:{repository?:string|null;service?:string|null;error?:string|null}={})=>
      await dbValue(db.rpc("td_idp_scaffold_finish",{
        p_actor:actor,p_job:job.id,p_attempt:job.attempt_id,p_status:state,
        p_repository:options.repository??null,p_service_id:options.service??null,p_error_code:options.error??null,
      }));

    async function registerRemote(job:Job, description?:string){
      const p=job.request;
      const repo=verifyRepo(job.provider_repository,p.org,job.slug);
      if(!repo)fail(409,"unknown_repository","The verified repository checkpoint is missing.");
      let serviceId=job.service_id as string|null;
      try{
        if(!serviceId){
          const result=await adapter("scaffold_register",{key:job.idempotency_key,repo:p.remoteTemplate,
            org:p.org,name:job.slug,branch:p.branch,root:p.root??""});
          if(!verifyRepo(result.repository_url,p.org,job.slug)||!uuid.test(string(result.service_id)))
            throw Error("Registration could not be verified.");
          serviceId=String(result.service_id);
        }
      }catch{
        return await finish(job,"registration_failed",{repository:repo,error:"register_failed"});
      }
      try{
        const current=await user.from("td_idp_services").select(
          "id,slug,repository,kind,docs,build_command,publish_dir,description,runtime,root_dir"
        ).eq("id",serviceId).maybeSingle();
        if(current.error||!current.data||!verifyRepo(current.data.repository,p.org,job.slug)||current.data.slug!==job.slug)
          throw Error("The catalog entry could not be verified.");
        const row=current.data;
        const result=await user.rpc("td_idp_save_service",{p:{
          id:row.id,slug:row.slug,repository:repo,kind:row.kind,docs:row.docs||"",
          build_command:row.build_command,publish_dir:row.publish_dir,runtime:row.runtime,root_dir:row.root_dir,
          title:p.displayName,owner_id:p.ownerId,lifecycle:p.lifecycle,description:description??p.description??row.description??"",
        }});
        if(result.error)throw result.error;
      }catch{
        return await finish(job,"registration_failed",{repository:repo,service:serviceId,error:"metadata_failed"});
      }
      return await finish(job,"registered",{repository:repo,service:serviceId});
    }

    if(req.method==="GET"&&collection==="templates"&&!id){
      const descriptions:Record<string,[string,string[]]>={
        "static-site@1":["HTML, CSS and JavaScript. No build dependencies.",["HTML","CSS","JavaScript"]],
        "node-api@1":["JSON endpoints, health route and Node tests.",["Node.js","HTTP","JSON"]],
        "node-worker@1":["A background worker with tests and graceful shutdown.",["Node.js","Background jobs"]],
        "node-fullstack@1":["A browser interface and JSON API in one Node service.",["Node.js","HTML","JSON"]],
      };
      const search=(new URL(req.url).searchParams.get("search")||"").slice(0,150).trim().toLowerCase();
      const stack=(new URL(req.url).searchParams.get("stack")||"").trim();
      const templates=Object.entries(blueprints).map(([templateId,t])=>{
        const [summary,tags]=descriptions[templateId];
        return {id:templateId,name:t.name,summary,stack:t.category,serviceType:t.kind,tags,maintainer:"TechDev",
          defaultBuildCommand:t.build_command,defaultPublishDir:t.publish_dir,
          variablesSchema:[
            {name:"buildCommand",label:"Build command",type:"text",defaultValue:t.build_command},
            {name:"publishDir",label:"Publish directory",type:"text",defaultValue:t.publish_dir},
            ...(t.kind==="api"?[
              {name:"port",label:"Port",type:"number",defaultValue:3000},
              {name:"healthcheck",label:"Health check path",type:"text",defaultValue:"/health"}
            ]:[]),
          ],usageTracked:false,usageCount:null};
      }).filter(item=>(!stack||item.stack===stack)&&search.split(/\s+/).every(term=>
        [item.name,item.summary,item.stack,item.serviceType,item.maintainer,...item.tags].join(" ").toLowerCase().includes(term)
      ));
      let remote_enabled=false,remoteTemplates:unknown[]=[],notices:string[]=[];
      try{
        const result=mayWrite?await adapter("scaffold_templates"):{};
        remote_enabled=result.remote_enabled===true;
        remoteTemplates=Array.isArray(result.templates)?result.templates:[];
        if(typeof result.notice==="string")notices=[result.notice];
      }catch{notices=["Connected GitHub templates are unavailable. Local starters still work."];}
      return reply(200,{templates,remote_enabled,remoteTemplates,notices});
    }

    const serviceOnly=collection==="services"&&req.method==="POST"&&!id;
    if(collection!=="scaffolds"&&!serviceOnly)return reply(404,{error:"Unknown Scaffolding route."});
    if(path.length>3||(id&&!uuid.test(id)))return reply(404,{error:"Scaffold job not found."});

    if(req.method==="GET"&&!subaction){
      if(!id){
        const jobs=await dbValue(db.from("td_idp_scaffold_jobs").select(jobFields)
          .eq("actor_id",actor).order("created_at",{ascending:false}).limit(15));
        return reply(200,{jobs:(jobs||[]).map(jobView)});
      }
      const row=await dbValue(db.from("td_idp_scaffold_jobs").select(jobFields)
        .eq("actor_id",actor).eq("id",id).maybeSingle());
      if(!row)return reply(404,{error:"Scaffold job not found."});
      return respondJob(row);
    }

    if(req.method==="POST"&&id&&subaction==="retry-registration"){
      const claim=await dbValue(db.rpc("td_idp_scaffold_retry",{p_actor:actor,p_job:id}));
      if(claim?.claim!=="retry"||!claim.job)return claim?.job?respondJob(claim.job,202):conflict(claim);
      return respondJob(await registerRemote(claim.job));
    }

    if(req.method!=="POST"||id)return reply(405,{error:"Use GET or POST on the documented Scaffolding route."});
    if(Number(req.headers.get("Content-Length")||"0")>16000)
      fail(413,"limit","The scaffold request is too large.");
    const raw=await req.text();
    if(raw.length>16000)fail(413,"limit","The scaffold request is too large.");
    let body;
    try{body=JSON.parse(raw);}catch{fail(400,"invalid_json","Send a JSON scaffold request.");}
    auditSlug=string(body?.slug);
    auditTemplate=string(body?.templateId)||null;
    const requestKey=string(req.headers.get("Idempotency-Key"))||string(body?.request_key);
    if(!v4.test(requestKey))
      fail(400,"invalid_idempotency_key","Use a v4 UUID Idempotency-Key and keep it for retrying the same request.");
    const input=validated(serviceOnly?{...body,createRemoteRepo:false}:body,actor);
    const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
      new TextEncoder().encode(JSON.stringify(input)))),byte=>byte.toString(16).padStart(2,"0")).join("");
    const candidate=await dbValue(db.from("td_idp_scaffold_jobs").select(jobFields+",request_fingerprint")
      .eq("actor_id",actor).eq("idempotency_key",requestKey.toLowerCase()).maybeSingle());
    if(candidate){
      if(candidate.request_fingerprint!==fingerprint){
        if(auditRejected)await auditRejected("idempotency_mismatch").catch(()=>{});
        return conflict({reason:"idempotency_mismatch"});
      }
      if(auditRejected)await auditRejected("idempotent_replay").catch(()=>{});
      return respondJob(candidate,202);
    }

    const reqMeta:Record<string,unknown>={
      templateId:input.templateId,slug:input.slug,displayName:input.displayName,ownerId:input.ownerId,
      org:input.org,lifecycle:input.lifecycle,createRemoteRepo:input.createRemoteRepo,description:input.description,
      ...(input.remoteTemplate?{remoteTemplate:input.remoteTemplate}:{}),
    };
    if(input.createRemoteRepo){
      const info=await adapter("inspect",{repo:input.remoteTemplate});
      if(info.private!==true||info.is_template!==true||!info.config||info.config.kind!==blueprints[input.templateId].kind||info.config.runtime!==blueprints[input.templateId].runtime||
         typeof info.branch!=="string"||!/^[A-Za-z0-9_][A-Za-z0-9._/-]{0,149}$/.test(info.branch)||info.branch.includes("..")||
         typeof info.config.root_dir!=="string"||!/^[A-Za-z0-9._/-]{0,120}$/.test(info.config.root_dir)||
         /(^\/|(^|\/)\.\.?(\/|$))/.test(info.config.root_dir))
        fail(422,"template_unavailable","Choose a verified private template with one configured project folder.");
      if(body.branch!==info.branch||body.root!==info.config.root_dir||
          input.variables.buildCommand!==string(info.config.build_command)||input.variables.publishDir!==string(info.config.publish_dir))
        fail(409,"template_changed","The connected template changed. Refresh its settings and preview it again.");
      reqMeta.branch=info.branch;
      reqMeta.root=info.config.root_dir;
    }

    const claim=await dbValue(db.rpc("td_idp_scaffold_claim",{
      p_actor:actor,p_request_key:requestKey.toLowerCase(),p_slug:input.slug,p_template:input.templateId,
      p_fingerprint:fingerprint,p_request:reqMeta,
    }));
    audited=true;
    if(!claim?.job)return conflict(claim);
    if(claim.claim!=="new")return respondJob(claim.job,202);
    let job=claim.job;
    const owner=await user.from("employees").select("id,is_banned").eq("id",input.ownerId).maybeSingle();
    if(owner.error||!owner.data||owner.data.is_banned===true){
      const failed=await finish(job,"creation_failed",{error:"catalog_rejected"});
      return reply(422,{error:"Choose an active employee you can manage.",job:jobView(failed)});
    }
    const existing=await user.from("td_idp_services").select("id").eq("slug",input.slug).limit(1).maybeSingle();
    if(existing.error){
      const failed=await finish(job,"creation_failed",{error:"catalog_rejected"});
      return reply(503,{error:"Could not verify the service slug. Nothing was created.",job:jobView(failed)});
    }
    if(existing.data){
      const failed=await finish(job,"creation_failed",{error:"slug_reserved"});
      return reply(409,{error:"This service slug already exists in the catalog.",job:jobView(failed),code:"slug_reserved"});
    }
    if(!input.createRemoteRepo){
      const t=blueprints[input.templateId];
      let saved;
      try{
        saved=await user.rpc("td_idp_save_service",{p:{
          slug:input.slug,title:input.displayName,owner_id:input.ownerId,lifecycle:input.lifecycle,
          kind:t.kind,runtime:t.runtime,description:input.description,repository:"",docs:"",
          build_command:input.variables.buildCommand??t.build_command,publish_dir:input.variables.publishDir??t.publish_dir,
        }});
      }catch{
        return respondJob(await finish(job,"unknown",{error:"catalog_outcome_unknown"}));
      }
      if(saved.error){
        const errorCode=String(saved.error.code||"");
        if(errorCode==="23505"){
          const failed=await finish(job,"creation_failed",{error:"slug_reserved"});
          return reply(409,{error:"This service slug was just taken.",job:jobView(failed),code:"slug_reserved"});
        }
        const definite=errorCode==="P0001"||errorCode==="42501"||/^2[23]\d{3}$/.test(errorCode);
        return respondJob(await finish(job,definite?"creation_failed":"unknown",{
          error:definite?"catalog_rejected":"catalog_outcome_unknown",
        }));
      }
      const serviceId=typeof saved.data==="string"?saved.data:saved.data?.id||saved.data?.service_id;
      if(!uuid.test(String(serviceId||"")))
        return respondJob(await finish(job,"unknown",{error:"catalog_outcome_unknown"}));
      return respondJob(await finish(job,"registered",{service:serviceId}),201);
    }

    let repository:string|null;
    try{
      const remote=await adapter("scaffold",{
        defer_registration:true,key:requestKey.toLowerCase(),repo:input.remoteTemplate,org:input.org,
        name:input.slug,branch:reqMeta.branch,root:reqMeta.root,
      });
      repository=remote.private===true?verifyRepo(remote.repository_url,input.org,input.slug):null;
    }catch(error){
      const definite=error instanceof Fault&&error.code==="not_created";
      return respondJob(await finish(job,definite?"creation_failed":"unknown",{
        error:definite?"repository_rejected":"provider_outcome_unknown",
      }));
    }
    if(!repository)return respondJob(await finish(job,"unknown",{error:"provider_outcome_unknown"}));
    job=await finish(job,"repository_created",{repository});
    return respondJob(await registerRemote(job,input.description||undefined),201);
  }catch(error){
    if(!audited&&auditRejected)await auditRejected(error instanceof Fault?error.code:"unconfirmed").catch(()=>{});
    if(error instanceof Fault)return reply(error.status,{error:error.message,code:error.code});
    return reply(500,{error:"The scaffold operation was not confirmed. Check the job before attempting another request.",code:"unconfirmed"});
  }
});
