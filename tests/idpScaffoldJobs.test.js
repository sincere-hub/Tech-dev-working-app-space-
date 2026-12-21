import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
const sql=readFileSync(new URL("../supabase/migrations/20261221041000_td_idp_scaffold_jobs.sql",import.meta.url),"utf8");
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";
const key1="10000000-0000-4000-8000-000000000001",key2="10000000-0000-4000-8000-000000000002";
const source="https://github.com/sincere-hub/demo-site";
test("scaffold jobs reserve slugs, prevent duplicate writes, audit retries and enforce RLS grants",async()=>{
 const db=await PGlite.create();
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;");
  await db.exec(sql);await db.exec(sql);
  const val=async(query,args)=>(await db.query(query,args)).rows[0].value;
  const claim=(actor,key,fingerprint="a")=>val("select public.td_idp_scaffold_claim($1,$2,'demo-site','static-site@1',$3,$4) as value",[actor,key,fingerprint.repeat(64),{branch:"main",root:"src",token:"not persisted",createRemoteRepo:true}]);
  const retry=(actor,id)=>val("select public.td_idp_scaffold_retry($1,$2) as value",[actor,id]);
  const finish=(job,status,repo=null,serviceId=null,error=null)=>val("select public.td_idp_scaffold_finish($1,$2,$3,$4,$5,$6,$7) as value",[a,job.id,job.attempt_id,status,repo,serviceId,error]);
  await db.exec("set role authenticated;");
  await assert.rejects(db.exec("select * from public.td_idp_scaffold_jobs"),/permission denied/);
  await assert.rejects(claim(a,key1),/permission denied/);
  await db.exec("set role service_role;");
  const first=await claim(a,key1);assert.equal(first.claim,"new");
  assert.equal(first.job.request.token,undefined);
  assert.equal(first.job.request.root,"src");
  assert.equal((await claim(a,key1)).claim,"existing");
  assert.equal((await claim(a,key1,"b")).reason,"idempotency_mismatch");
  assert.equal((await claim(b,key2)).reason,"slug_reserved");
  const created=await finish(first.job,"repository_created",source);
  const failure=await finish(created,"registration_failed",null,null,"catalog_write_failed");
  assert.equal(failure.provider_repository,source);
  assert.equal((await retry(b,failure.id)).reason,"not_found");
  const second=await retry(a,failure.id);
  assert.equal(second.claim,"retry");
  assert.notEqual(second.job.attempt_id,failure.attempt_id);
  await assert.rejects(finish(failure,"registered",null,"id-stale"),/no longer owns/);
  const done=await finish(second.job,"registered",null,"id-service");
  assert.equal(done.service_id,"id-service");
  assert.equal(done.provider_repository,source);
  assert.equal((await retry(a,done.id)).reason,"not_retryable");
  const audit=await db.query("select outcome from public.td_idp_scaffold_attempts order by occurred_at");
  for(const outcome of ["new","existing","slug_reserved","registration_failed","registration_only","registered"])
   assert.ok(audit.rows.some(row=>row.outcome===outcome));
  await assert.rejects(db.exec("delete from public.td_idp_scaffold_jobs"),/permission denied/);
 }finally{await db.close();}
});
