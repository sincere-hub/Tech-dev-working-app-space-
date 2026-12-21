import { safeExternalUrl } from "./reporting.js";

const f = (name,label,type="text",rest={}) => ({name,label,type,...rest});
const options = (name,label,values) => f(name,label,"select",{values});
const active = {open:"Draft",in_progress:"In progress",blocked:"Blocked",done:"Complete",archived:"Archived"};
export const decisionModules = {
  "data.experiments": {
    title:"A/B testing", action:"New experiment",
    intro:"Track a hypothesis and compare the results you measured for a control and a variant.",
    titleLabel:"Experiment name", description:"Hypothesis", date:"Target end date", link:"Results link",
    statuses:{...active,in_progress:"Running",done:"Completed"},
    fields:[
      f("metric","Conversion event","text",{required:true}),
      f("control","Control name","text",{required:true,defaultValue:"Control"}),
      f("variant","Variant name","text",{required:true,defaultValue:"Variant"}),
      f("controlTotal","Control participants","number"), f("controlWins","Control conversions","number"),
      f("variantTotal","Variant participants","number"), f("variantWins","Variant conversions","number"),
      f("conclusion","Conclusion and limitations","textarea"),
    ],
  },
  "data.catalog": {
    title:"Data catalog", action:"Register dataset",
    intro:"Find datasets, their stewards and their sources. Record metadata only, not dataset contents or keys.",
    titleLabel:"Dataset name", description:"Purpose and coverage", date:"Next review date", link:"Source or documentation link",
    statuses:{...active,in_progress:"Review needed",done:"Verified",archived:"Retired"},
    fields:[
      f("owner","Data steward","owner",{required:true}),
      options("classification","Classification",["Internal","Restricted","Public"]),
      f("source","Source system","text",{required:true}),
      options("cadence","Expected refresh",["Manual","Daily","Weekly","Monthly","Not scheduled"]),
      f("verified","Last verified","date"),
      f("access","Access instructions (no credentials)","textarea"),
    ],
  },
  "data.ml": {
    title:"Model registry", action:"Register model version",
    intro:"Track model ownership, evaluation and review. This registry does not train or deploy models.",
    titleLabel:"Model name", description:"Intended use and limitations", date:"Next review date", link:"Model card or artifact link",
    statuses:{...active,in_progress:"In review",done:"Review recorded",archived:"Retired"},
    fields:[
      f("owner","Model owner","owner",{required:true}),
      f("version","Version","text",{required:true}),
      f("framework","Framework"),
      f("metric","Evaluation metric"),
      f("score","Evaluation result"),
      f("evaluation","Evaluation dataset and notes","textarea"),
    ],
  },
  "data.analytics": {
    title:"Internal analytics", action:"New analysis",
    intro:"Take a business question from request to evidence, decision and follow-up.",
    titleLabel:"Analysis title", description:"Business question", date:"Follow-up date", link:"Evidence or dashboard link",
    statuses:{...active,open:"Requested",done:"Decision recorded"},
    fields:[
      f("owner","Analysis owner","owner",{required:true}),
      f("findings","Findings and limitations","textarea"),
      options("decision","Decision",["Pending","Proceed","Hold","Do not proceed"]),
      f("next","Next action","textarea"),
    ],
  },
};

export function isDecisionModule(id) {
  return Object.hasOwn(decisionModules,id);
}

function validDate(value) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value+"T00:00:00Z");
  return !Number.isNaN(+d) && d.toISOString().slice(0,10)===value;
}

export function experimentResult(values={}) {
  const {controlTotal:a,controlWins:x,variantTotal:b,variantWins:y}=values;
  if (![a,x,b,y].every(Number.isSafeInteger) || a<=0 || b<=0 || x<0 || y<0 || x>a || y>b) return null;
  return {controlRate:100*x/a,variantRate:100*y/b,difference:100*(y/b-x/a)};
}

export function decisionPayload(id, form, employees, previous={}) {
  if (!isDecisionModule(id)) throw Error("Unknown decision workspace.");
  const config=decisionModules[id];
  const get=key=>String(form.get(key)??"").trim();
  const title=get("title"),description=get("description"),status=get("status"),visibility=get("visibility");
  const due=get("due_date"),link=get("resource_url");
  if(!title||title.length>180) throw Error("Enter a name between 1 and 180 characters.");
  if(!description||description.length>5000) throw Error("Enter the required description (up to 5,000 characters).");
  if(!Object.hasOwn(config.statuses,status)||!["company","private"].includes(visibility)) throw Error("Choose a valid status and visibility.");
  if(due&&!validDate(due)) throw Error("Choose a valid review or follow-up date.");
  if(link&&(!safeExternalUrl(link)||link.length>2048)) throw Error("Enter a valid HTTPS resource link.");
  const data={};
  for(const spec of config.fields) {
    const value=get(spec.name);
    if(!value) {
      if(spec.required) throw Error(spec.label+" is required.");
      continue;
    }
    if(spec.type==="number") {
      if(!/^\d+$/.test(value)||Number(value)>1_000_000_000) throw Error(spec.label+" must be a non-negative whole number.");
      data[spec.name]=Number(value);
    } else {
      if(value.length>(spec.type==="textarea"?2400:180)) throw Error(spec.label+" is too long.");
      if(spec.type==="owner"&&!employees.some(person=>person.id===value&&!person.is_banned)) throw Error("Select an available owner.");
      if(spec.type==="date"&&!validDate(value)) throw Error("Choose a valid "+spec.label.toLowerCase()+".");
      if(spec.type==="select"&&!spec.values.includes(value)) throw Error("Choose a valid "+spec.label.toLowerCase()+".");
      data[spec.name]=value;
    }
  }
  if(id==="data.experiments") {
    if(data.control.toLowerCase()===data.variant.toLowerCase()) throw Error("Give the control and variant different names.");
    const hasCounts=["controlTotal","controlWins","variantTotal","variantWins"].some(key=>Object.hasOwn(data,key));
    if((hasCounts||status==="done")&&!experimentResult(data)) throw Error("Enter all four counts, with participants above zero and conversions no higher than participants.");
  }
  if(id==="data.analytics"&&status==="done"&&(!data.findings||!data.decision||data.decision==="Pending")) throw Error("Record findings and a decision before completing this analysis.");
  return {title,description,status,visibility:data.classification==="Restricted"?"private":visibility,due_date:due||null,
    metadata:{...previous,resource_url:link,decision_v1:data}};
}
