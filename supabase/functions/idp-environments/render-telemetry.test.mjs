import test from "node:test";
import assert from "node:assert/strict";
import { providerAction } from "./adapters.mjs";

const provider={kind:"render",owner_ref:"tea-ABC",id:"provider-id",tested_at:"2026-12-20"};
const env={id:"env-id",external_id:"srv-ABC",branch:"release"};
const render={id:"srv-ABC",name:"td-idp-env-id",ownerId:"tea-ABC",type:"static_site",branch:"release",serviceDetails:{url:"https://demo.onrender.com"}};
const history=[{deploy:{
  id:"dep-ABC",status:"live",createdAt:"2026-12-20T01:02:03Z",finishedAt:"2026-12-20T01:03:03Z",
  commit:{id:"deadbeef",message:"Do not leak arbitrary messages"},
  trigger:"api",secret:"sensitive"
}}];

function fixture({service=render,deploys=history,response={id:"dep-NEW",status:"created"},responseStatus=201}={}){
  const calls=[];
  const send=async (url,init)=>{
    calls.push({url,method:init.method,body:init.body});
    assert.equal(new URL(url).origin,"https://api.render.com");
    if(init.method==="POST")return Response.json(response,{status:responseStatus});
    return Response.json(url.includes("/deploys?")?deploys:service);
  };
  return {calls,send};
}

test("details returns actual sanitized deploy history without sending a mutation",async()=>{
  const {calls,send}=fixture();
  const value=await providerAction(provider,"mock-key","details",env,send);
  assert.equal(value.status,"ready");
  assert.equal(value.last_deployed_at,"2026-12-20T01:03:03.000Z");
  assert.equal(value.region,null);
  assert.equal(value.deploys[0].commit,"deadbeef");
  assert.equal(value.logs_available,false);
  assert.equal(value.secrets_available,false);
  assert.doesNotMatch(JSON.stringify(value),/sensitive|mock-key|arbitrary messages/);
  assert.deepEqual(calls.map(r=>r.method),["GET","GET"]);
});

test("redeploy invokes the canonical Render deploy endpoint and does not opt into cache clearing",async()=>{
  const {calls,send}=fixture();
  const value=await providerAction(provider,"mock-key","redeploy",env,send);
  assert.equal(value.status,"building");
  assert.equal(calls[2].url,"https://api.render.com/v1/services/srv-ABC/deploys");
  assert.equal(calls[2].method,"POST");
  assert.deepEqual(JSON.parse(calls[2].body),{clearCache:"do_not_clear"});
});

test("replaced or cross-tenant service fails before accessing its history or triggering deploy",async()=>{
  for(const service of [{...render,ownerId:"tea-other"},{...render,name:"other"},{...render,id:"srv-OTHER"},{...render,type:"web_service"}]){
    const {calls,send}=fixture({service});
    await assert.rejects(providerAction(provider,"mock-key","redeploy",env,send),
      e=>e.safeToCancel===true);
    assert.deepEqual(calls.map(r=>r.method),["GET"]);
  }
});

test("an in-flight deployment blocks a second deploy",async()=>{
  const {calls,send}=fixture({deploys:[{deploy:{...history[0].deploy,status:"build_in_progress"}}]});
  await assert.rejects(providerAction(provider,"mock-key","redeploy",env,send),/in progress/);
  assert.deepEqual(calls.map(r=>r.method),["GET","GET"]);
});

test("reject and unconfirmed provider response are distinguished",async()=>{
  const rejected=fixture({response:{},responseStatus:403});
  await assert.rejects(providerAction(provider,"mock-key","redeploy",env,rejected.send),e=>e.safeToCancel===true);
  const ambiguous=fixture({response:{}});
  await assert.rejects(providerAction(provider,"mock-key","redeploy",env,ambiguous.send),e=>!e.safeToCancel);
});

test("a webhook is never asked to provide unsupported telemetry or deployments",async()=>{
  const {calls,send}=fixture();
  for(const action of ["details","redeploy"]){
    await assert.rejects(providerAction({kind:"webhook"},"mock-key",action,env,send),/not available/);
  }
  assert.equal(calls.length,0);
});
