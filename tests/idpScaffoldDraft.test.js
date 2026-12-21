import test from "node:test";
import assert from "node:assert/strict";
import {templates,validateScaffoldDraft,scaffoldFiles} from "../src/lib/idpScaffoldDraft.js";
import {projectZip} from "../src/lib/idpScaffolding.js";
const draft={templateId:"node-fullstack@1",slug:"demo-workbench",displayName:"Demo workbench",ownerId:"00000000-0000-4000-8000-000000000001",lifecycle:"development",org:"",variables:{},createRemoteRepo:false};
const check=(delta={},args={})=>validateScaffoldDraft({...draft,...delta},args);
test("Scaffolding catalog contains four real starter types without invented usage counts",()=>{
 assert.deepEqual(new Set(templates.map(t=>t.stack)),new Set(["Frontend","API","Full-stack","Worker"]));
 assert.ok(templates.every(t=>t.usageTracked===false&&t.usageCount===undefined));
});
test("validated drafts reject ambiguous, reserved and duplicate names",()=>{
 for(const slug of ["ab","Good-name","bad--slug","bad-slug-","dashboard","techdev","..","prn"])assert.equal(check({slug}).valid,false);
 assert.match(check({},{services:[{slug:"DEMO-WORKBENCH"}]}).errors.slug,/exists/);
 assert.match(check({createRemoteRepo:true,org:"host.example"}).errors.org,/valid/);
 assert.equal(check({createRemoteRepo:true,org:"sincere-hub"}).valid,true);
});
test("unsafe paths, invalid ports and multiline build commands are rejected",()=>{
 for(const publishDir of ["../out","./out","a/../../b","c:/b",".github/dir","node_modules/deploy","a/aux.txt"])assert.equal(check({variables:{publishDir}}).valid,false);
 assert.equal(check({variables:{buildCommand:"line1\nline2"}}).valid,false);
 assert.equal(check({variables:{port:0}}).valid,false);
 assert.equal(check({variables:{healthcheck:"/api/message"}}).valid,false);
 assert.equal(check({variables:{healthcheck:"/custom/ready",port:"8080"}}).valid,true);
});
test("file preview reflects local build overrides and contains real CI and deploy config",()=>{
 const api=scaffoldFiles(check({variables:{port:8080,healthcheck:"/ready"}}).value);
 assert.match(api["server.js"],/8080/);
 assert.match(api["app.js"],/\/ready/);
 assert.match(api["app.js"],/\/api\/message/);
 assert.match(api[".github/workflows/ci.yml"],/npm test/);
 const site=scaffoldFiles(check({templateId:"static-site@1",variables:{publishDir:"public/build"}}).value);
 assert.ok(site["public/build/index.html"]&&site[".github/workflows/ci.yml"]&&site["render.yaml"]);
 assert.ok(projectZip("demo-workbench",site).byteLength>100);
 assert.throws(()=>projectZip("demo-workbench",{"a/../secret.txt":"x"}));
});
