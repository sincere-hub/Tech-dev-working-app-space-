import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {transform} from "esbuild";

test("Scaffold Edge authorizes, deduplicates and registers a checked repo without recreating it",async()=>{
 const {code}=await transform(readFileSync(new URL("../supabase/functions/idp-scaffolds/index.ts",import.meta.url),"utf8")
   .replace('import { createClient } from "npm:@supabase/supabase-js@2";','const createClient=globalThis.scaffoldStub;'),{loader:"ts",format:"esm"});
 const previousFetch=globalThis.fetch, previousDeno=globalThis.Deno;
 const actor="00000000-0000-4000-8000-000000000001",serviceId="00000000-0000-4000-8000-000000000009";
 const jobId="00000000-0000-4000-8000-000000000008",key="00000000-0000-4000-8000-000000000007";
 const providerUrl="https://github.com/sincere-hub/new-scaffold";
 const jobList=[],services=[],calls=[],audits=[];let handler,administrator=true,failRegistration=true,who=actor;
 const ack=data=>({data,error:null});
 function query(table){
  const constraints={};
  const row=()=>{
   const list=table==="td_idp_scaffold_jobs"?jobList:table==="td_idp_services"?services:table==="employees"?[{id:actor,is_banned:false}]:[];
   return list.filter(value=>Object.entries(constraints).every(([name,field])=>value[name]===field));
  };
  const self={select:()=>self,eq:(k,v)=>{constraints[k]=v;return self;},limit:()=>self,order:()=>self,
   maybeSingle:async()=>ack(row()[0]||null),then:(resolve,reject)=>Promise.resolve(ack(row())).then(resolve,reject)};
  return self;
 }
 globalThis.Deno={serve:fn=>{handler=fn;},env:{get:name=>name==="SUPABASE_URL"?"https://mock.invalid":name}};
 globalThis.scaffoldStub=(_url,secret)=>({auth:{getUser:async()=>ack({user:{id:who}})},from:query,rpc:async(name,p)=>{
   if(name==="td_idp_allowed")return ack(true);
   if(name==="td_idp_admin")return ack(administrator);
   if(name==="td_idp_scaffold_rejected"){audits.push(p);return ack(null);}
   if(name==="td_idp_scaffold_claim"){
    const row={id:jobId,idempotency_key:p.p_request_key,attempt_id:"first",actor_id:p.p_actor,template:p.p_template,slug:p.p_slug,request:p.p_request,status:"creating",updated_at:new Date().toISOString(),request_fingerprint:p.p_fingerprint};
    jobList.push(row);return ack({claim:"new",job:row});
   }
   if(name==="td_idp_scaffold_finish"){
    const row=jobList.at(-1);row.status=p.p_status;row.provider_repository=p.p_repository||row.provider_repository;row.service_id=p.p_service_id||row.service_id;row.error_code=p.p_error_code;return ack(row);
   }
   if(name==="td_idp_scaffold_retry"){
    const row=jobList.at(-1);
    if(row.actor_id!==p.p_actor)return ack({claim:"conflict",reason:"not_found"});
    if(row.status!=="registration_failed")return ack({claim:"conflict",reason:"not_retryable"});
    row.status="registering";return ack({claim:"retry",job:row});
   }
   if(name==="td_idp_save_service"){assert.equal(secret,"SUPABASE_ANON_KEY");return ack(serviceId);}
   throw Error("Unexpected RPC "+name);
 }});
 globalThis.fetch=async(url,init)=>{
  assert.equal(new URL(url).origin,"https://mock.invalid");
  const p=JSON.parse(init.body);calls.push(p.action);
  if(p.action==="inspect")return Response.json({private:true,is_template:true,branch:"main",config:{kind:"website",runtime:"static",root_dir:"",build_command:"echo Static site",publish_dir:"."}});
  if(p.action==="scaffold")return Response.json({repository_url:providerUrl,private:true});
  if(p.action==="scaffold_register"){
    if(failRegistration)return Response.json({error:"Mock registration unavailable"},{status:503});
    services.push({id:serviceId,slug:"new-scaffold",repository:providerUrl,kind:"website"});return Response.json({service_id:serviceId,repository_url:providerUrl});
  }
  throw Error("Unexpected provider action "+p.action);
 };
 const draft={templateId:"static-site@1",slug:"new-scaffold",displayName:"New Scaffold",ownerId:actor,org:"sincere-hub",lifecycle:"production",createRemoteRepo:true,
  remoteTemplate:"sincere-hub/approved-template",branch:"main",root:"",variables:{buildCommand:"echo Static site",publishDir:"."}};
 const request=(path,method="GET",body)=>handler(new Request("https://mock.invalid/functions/v1/idp-scaffolds/"+path,{method,headers:{Authorization:"Bearer test-token","Idempotency-Key":key},...(body?{body:JSON.stringify(body)}:{})}));
 try{
  await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
  administrator=false;
  assert.equal((await request("scaffolds","POST",draft)).status,403);
  assert.deepEqual(calls,[]);
  assert.equal(audits.at(-1).p_error,"admin_required");
  administrator=true;
  const first=await request("scaffolds","POST",draft);
  assert.equal(first.status,201);
  const partial=(await first.json()).job;
  assert.equal(partial.phase,"registration_failed");
  assert.equal(partial.repositoryUrl,providerUrl);
  assert.equal(partial.retryable,true);
  const duplicate=await request("scaffolds","POST",draft);
  assert.equal((await duplicate.json()).job.jobId,jobId);
  assert.deepEqual(calls,["inspect","scaffold","scaffold_register"]);
  who="00000000-0000-4000-8000-000000000099";
  assert.equal((await request("scaffolds/"+jobId)).status,404);
  who=actor;failRegistration=false;
  const recovered=await request("scaffolds/"+jobId+"/retry-registration","POST",{});
  assert.equal((await recovered.json()).job.status,"completed");
  assert.deepEqual(calls,["inspect","scaffold","scaffold_register","scaffold_register"]);
 }finally{
  globalThis.fetch=previousFetch;if(previousDeno)globalThis.Deno=previousDeno;else delete globalThis.Deno;
  delete globalThis.scaffoldStub;
 }
});
