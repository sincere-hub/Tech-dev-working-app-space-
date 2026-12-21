import test from "node:test";
import assert from "node:assert/strict";
import {decisionPayload,experimentResult,isDecisionModule} from "../src/lib/decisionWorkspace.js";

const base={title:"Record",description:"Example",status:"open",visibility:"company"};
const form=(values={})=>new Map(Object.entries({...base,...values}));
const staff=[{id:"owner-1"},{id:"blocked",is_banned:true}];

test("decision workspaces preserve the four existing module IDs",()=>{
  assert.equal(isDecisionModule("data.bi"),false);
  for(const id of ["data.experiments","data.catalog","data.ml","data.analytics"]) assert.equal(isDecisionModule(id),true);
});
test("A/B rates validate counts and report percentage points",()=>{
  const payload=decisionPayload("data.experiments",form({metric:"Signup",control:"A",variant:"B",status:"done",controlTotal:100,controlWins:25,variantTotal:200,variantWins:80}),staff);
  assert.deepEqual(experimentResult(payload.metadata.decision_v1),{controlRate:25,variantRate:40,difference:15.000000000000002});
  assert.equal(experimentResult({controlTotal:10,controlWins:11,variantTotal:10,variantWins:5}),null);
});
test("completed experiments reject missing counts or the same variant name",()=>{
  assert.throws(()=>decisionPayload("data.experiments",form({metric:"Signup",control:"A",variant:"B",status:"done"}),staff),/all four counts/);
  assert.throws(()=>decisionPayload("data.experiments",form({metric:"Signup",control:"A",variant:"a"}),staff),/different names/);
});
test("restricted catalogs stay private and dates and owners are validated",()=>{
  const input={owner:"owner-1",source:"Attendance",classification:"Restricted",verified:"2026-12-21"};
  const result=decisionPayload("data.catalog",form(input),staff,{field_value:"previous reference"});
  assert.equal(result.visibility,"private");
  assert.equal(result.metadata.field_value,"previous reference");
  assert.throws(()=>decisionPayload("data.catalog",form({...input,verified:"2026-02-30"}),staff),/valid last verified/);
  assert.throws(()=>decisionPayload("data.catalog",form({...input,owner:"blocked"}),staff),/available owner/);
});
test("registry requires version and permits only safe HTTPS links",()=>{
  assert.throws(()=>decisionPayload("data.ml",form({owner:"owner-1"}),staff),/Version is required/);
  assert.throws(()=>decisionPayload("data.ml",form({owner:"owner-1",version:"1.0.0",resource_url:"https://a:b@example.com"}),staff),/valid HTTPS/);
  assert.equal(decisionPayload("data.ml",form({owner:"owner-1",version:"1.0.0"}),staff).metadata.decision_v1.version,"1.0.0");
});
test("completed analytics records require findings and a decision",()=>{
  assert.throws(()=>decisionPayload("data.analytics",form({owner:"owner-1",status:"done",decision:"Pending"}),staff),/findings and a decision/);
  assert.equal(decisionPayload("data.analytics",form({owner:"owner-1",status:"done",decision:"Hold",findings:"Needs validation"}),staff).metadata.decision_v1.decision,"Hold");
});
