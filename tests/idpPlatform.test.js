import test from "node:test";
import assert from "node:assert/strict";
import {activeEnvironmentCount,deployTimes,serviceDraft,serviceSlug} from "../src/lib/idpPlatform.js";
import {scaffold,projectZip,starters} from "../src/lib/idpScaffolding.js";
const valid={slug:"tools-api",title:" Tools API ",kind:"api",owner_id:"owner-id",lifecycle:"staging",
  repository:"https://github.com/org/repo",docs:"https://docs.example/path",build_command:"npm ci && npm run build",publish_dir:"dist"};

test("draft validation keeps editing IDs and rejects invalid repository URLs and paths",()=>{
  const form={...valid,lifecycle:"development"};
  const validate=values=>serviceDraft(Object.entries(values),"existing-id");
  assert.equal(validate(form).title,"Tools API");
  assert.equal(validate(form).id,"existing-id");
  assert.throws(()=>validate({...form,repository:"https://github.com.bad.example/org/repo"}));
  assert.throws(()=>validate({...form,publish_dir:"../private"}));
  assert.equal(serviceSlug("org/123.example"),"service-123-example");
});
test("KPIs use real active records and never substitute a row update timestamp",()=>{
  const rows=[{id:"e1",service_id:"s1",status:"ready",updated_at:"2026-12-20"},{id:"e2",service_id:"s2",status:"provisioning"},{id:"e3",service_id:"s3",status:"deleted"}];
  assert.equal(activeEnvironmentCount(rows),2);
  assert.equal(deployTimes(rows).size,0);
  assert.equal(deployTimes(rows,{e1:{last_deployed_at:"2026-12-19T10:00:00Z"}}).get("s1"),"2026-12-19T10:00:00Z");
});
test("all four starter categories generate actual ZIPs; worker and full-stack declare their runtime",()=>{
  assert.equal(starters.length,4);
  for(const {id} of starters)assert.ok(projectZip("example-app",scaffold("example-app",id)).byteLength>100);
  const worker=scaffold("example-worker","node-worker@1");
  assert.equal(JSON.parse(worker["idp.json"]).kind,"worker");
  assert.match(worker["worker.js"],/SIGTERM/);
  const web=scaffold("example-web","node-fullstack@1");
  assert.equal(JSON.parse(web["idp.json"]).kind,"api");
  assert.match(web["app.js"],/client\.js/);
});
