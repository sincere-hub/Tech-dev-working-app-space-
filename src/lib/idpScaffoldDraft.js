import {scaffold,starters} from "./idpScaffolding.js";

const reserved=new Set("admin api docs assets status auth login logout dashboard production www app github root support health internal techdev catalog environments scaffolding".split(" "));
const slugRE=/^(?=.{3,48}$)[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const orgRE=/^(?=.{1,39}$)[a-z\d]+(?:-[a-z\d]+)*$/i;
const lifecycleValues=["development","production","deprecated"];
const json=value=>JSON.stringify(value,null,2)+"\n";
const fields={buildCommand:["Build command","text"],publishDir:["Publish directory","text"],port:["Port","number"],healthcheck:["Health check path","text"]};
function template(id,name,summary,stack,serviceType,tags,options){
 return Object.freeze({id,name,summary,stack,serviceType,tags:Object.freeze(tags),defaultBuildCommand:options.buildCommand,defaultPublishDir:options.publishDir,
  variablesSchema:Object.freeze(Object.entries(options).map(([name,defaultValue])=>Object.freeze({name,label:fields[name][0],type:fields[name][1],defaultValue}))),usageTracked:false});
}
const prior=Object.fromEntries(starters.map(row=>[row.id,row]));
export const templates=Object.freeze([
 template("static-site@1",prior["static-site@1"].name,prior["static-site@1"].description,"Frontend","website",["HTML","CSS","JavaScript"],{buildCommand:"echo No build step",publishDir:"."}),
 template("node-api@1",prior["node-api@1"].name,prior["node-api@1"].description,"API","api",["Node.js","HTTP","JSON"],{buildCommand:"npm test",publishDir:".",port:3000,healthcheck:"/health"}),
 template("node-fullstack@1","Node full-stack app","A browser interface and JSON API served by the same Node process.","Full-stack","api",["Node.js","HTML","JSON"],{buildCommand:"npm test",publishDir:".",port:3000,healthcheck:"/health"}),
 template("node-worker@1","Node background worker","A dependency-free job processor with a scheduler, tests and clean shutdown.","Worker","worker",["Node.js","Background jobs"],{buildCommand:"npm test",publishDir:"."})
]);
const clean=value=>typeof value==="string"?value.trim():"";
const portable=part=>part!=="."&&part!==".."&&!part.endsWith(".")&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)&&![".git",".github","node_modules"].includes(part.toLowerCase());
const directory=value=>value==="."||(/^[\w.-]+(?:\/[\w.-]+)*$/.test(value)&&value.length<=120&&value.split("/").every(portable));
const checkedHealth=value=>/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(value)&&value.length<=120&&value!=="/api/message";
export function validateScaffoldDraft(draft={}, {services=[],allowExisting=false}={}){
 const errors={};
 const {templateId}=draft;
 const spec=templates.find(candidate=>candidate.id===templateId);
 const slug=clean(draft.slug),displayName=clean(draft.displayName),ownerId=clean(draft.ownerId);
 const lifecycle=draft.lifecycle==null?"development":clean(draft.lifecycle),org=clean(draft.org).toLowerCase();
 const description=clean(draft.description),createRemoteRepo=draft.createRemoteRepo===true;
 if(!spec)errors.templateId="Choose an available template.";
 if(!slugRE.test(slug)||!portable(slug))errors.slug="Use 3–48 lowercase kebab-case characters, starting with a letter.";
 else if(reserved.has(slug))errors.slug="This slug is reserved.";
 else if(!allowExisting&&services.some(row=>clean(row.slug??row.service_slug??row.service_key).toLowerCase()===slug))errors.slug="This slug already exists in the service catalog.";
 if(!displayName||displayName.length>120||/[\r\n\0]/.test(displayName))errors.displayName="Enter a display name of up to 120 characters on one line.";
 if(!/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(ownerId))errors.ownerId="Choose a service owner.";
 if(!lifecycleValues.includes(lifecycle))errors.lifecycle="Choose development, production or deprecated.";
 if((createRemoteRepo||org)&&!orgRE.test(org))errors.org="Enter a valid GitHub organization name.";
 if(draft.createRemoteRepo!=null&&typeof draft.createRemoteRepo!=="boolean")errors.createRemoteRepo="Choose whether to create a remote repository.";
 if(description.length>1000||description.includes("\0"))errors.description="Keep the description to 1,000 characters.";
 const supplied=draft.variables??{},variables={};
 if(typeof supplied!=="object"||Array.isArray(supplied))errors.variables="Enter valid template parameters.";
 else for(const {name,defaultValue} of spec?.variablesSchema||[]){
  const input=supplied[name],value=input==null||input===""?defaultValue:input;
  if(name==="port"){
   const port=typeof value==="number"?value:typeof value==="string"&&/^\d{1,5}$/.test(value)?Number(value):NaN;
   if(!Number.isInteger(port)||port<1||port>65535)errors["variables.port"]="Enter a whole port number from 1 to 65535.";
   else variables.port=port;
   continue;
  }
  const s=clean(value);
  if(name==="buildCommand"&&(!s||s.length>500||/[\r\n\0]/.test(String(value))))errors["variables.buildCommand"]="Enter a single-line build command (up to 500 characters).";
  else if(name==="publishDir"&&!directory(s))errors["variables.publishDir"]="Use a portable relative folder without traversal, or a dot for the root.";
  else if(name==="healthcheck"&&!checkedHealth(s))errors["variables.healthcheck"]="Use a valid path such as /health or /checks/ready.";
  else variables[name]=s;
 }
 const valid=Object.keys(errors).length===0;
 return {valid,errors,value:valid?{templateId,slug,displayName,ownerId,lifecycle,org,variables,description,createRemoteRepo}:null};
}
function nodeProject(slug,description,port,health){
 const files=scaffold(slug,"node-api@1",description);
 for(const key of ["app.js","app.test.js","README.md"])files[key]=files[key].replaceAll("/health",health);
 files["server.js"]=`import {createServer} from 'node:http';\nimport {handle} from './app.js';\ncreateServer(handle).listen(Number(process.env.PORT||${port}),'0.0.0.0');\n`;
 return files;
}
function fullstack(files,slug){
 files["index.html"]=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${slug}</title></head><body><main><h1>${slug}</h1><p id="message" role="status">Loading…</p></main><script src="/client.js" defer></script></body></html>\n`;
 files["client.js"]="fetch('/api/message').then(response=>{if(!response.ok)throw Error();return response.json();}).then(({message})=>document.querySelector('#message').textContent=message).catch(()=>document.querySelector('#message').textContent='The service could not be reached.');\n";
 files["app.js"]=`import {readFileSync} from 'node:fs';\nconst page=readFileSync(new URL('./index.html',import.meta.url));\nconst client=readFileSync(new URL('./client.js',import.meta.url));\n${files["app.js"].replace("if(request.method!==","if(request.method==='GET'){if(request.url==='/'){response.setHeader('Content-Type','text/html; charset=utf-8');return response.end(page);}if(request.url==='/client.js'){response.setHeader('Content-Type','text/javascript; charset=utf-8');return response.end(client);}if(request.url==='/api/message')return response.end(JSON.stringify({message:'Your TechDev service is ready.'}));}if(request.method!==")}`;
 files["app.test.js"]+="test('full-stack API returns a message',()=>{let body;handle({method:'GET',url:'/api/message'},{setHeader(){},end:value=>body=value});assert.equal(typeof JSON.parse(body).message,'string');});\n";
 return files;
}
function worker(files){
 delete files["server.js"];
 const pkg=JSON.parse(files["package.json"]);pkg.scripts.start="node worker.js";files["package.json"]=json(pkg);
 files["app.js"]="export function processJob(job){if(typeof job?.name!=='string'||!job.name.trim())throw Error('Job name is required.');return {name:job.name.trim(),status:'completed'};}\n";
 files["app.test.js"]="import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport {processJob} from './app.js';\ntest('processes a demo job',()=>assert.deepEqual(processJob({name:' demo '}),{name:'demo',status:'completed'}));\ntest('rejects missing job names',()=>assert.throws(()=>processJob({}),/Job name/));\n";
 files["worker.js"]="import {processJob} from './app.js';\nconst timer=setInterval(()=>console.log(processJob({name:'sample job'})),15000);\nfunction stop(){clearInterval(timer);}\nprocess.on('SIGINT',stop);\nprocess.on('SIGTERM',stop);\nconsole.log('Worker started. Replace the sample scheduler with your queue adapter.');\n";
 return files;
}
function workflow(command){
 return `name: CI\non:\n  push:\n  pull_request:\npermissions:\n  contents: read\njobs:\n  checks:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: '22'\n      - run: ${command}\n`;
}
export function scaffoldFiles(normalized){
 const validation=validateScaffoldDraft(normalized,{allowExisting:true});
 if(!validation.valid)throw Error(Object.values(validation.errors).join(" "));
 const {templateId,slug,displayName,ownerId,lifecycle,description,variables}=validation.value;
 const spec=templates.find(row=>row.id===templateId),isStatic=spec.serviceType==="website";
 let files=isStatic?scaffold(slug,templateId,description):nodeProject(slug,description,variables.port||3000,variables.healthcheck||"/health");
 if(templateId==="node-fullstack@1")files=fullstack(files,slug);
 if(templateId==="node-worker@1")files=worker(files);
 let ci="npm test";
 if(isStatic){
  const prefix=variables.publishDir==="."?"":variables.publishDir+"/";
  for(const path of ["index.html","style.css","app.js"]){if(prefix){files[prefix+path]=files[path];delete files[path];}}
  ci=`node --check '${prefix}app.js'`;
  files["README.md"]="# "+displayName+"\n\n"+description+"\n\nOpen "+prefix+"index.html in a browser. The included Render blueprint publishes "+variables.publishDir+".\n";
 }else{
  files["README.md"]="# "+displayName+"\n\n"+description+"\n\nInstall Node.js 22 or newer. Run `npm test`, then `npm start`.\n"+(variables.healthcheck?"Health endpoint: "+variables.healthcheck+"\n":"This worker has no HTTP endpoint. Replace the demo scheduler with your queue adapter.\n");
 }
 files["catalog-info.yaml"]=`apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: ${JSON.stringify(slug)}\n  title: ${JSON.stringify(displayName)}\n  description: ${JSON.stringify(description)}\nspec:\n  type: ${spec.serviceType}\n  lifecycle: ${lifecycle}\n  owner: ${JSON.stringify("user:default/"+ownerId.toLowerCase())}\n`;
 files["idp.json"]=json({runtime:isStatic?"static":"server",kind:spec.serviceType,build_command:variables.buildCommand,publish_dir:variables.publishDir,
  ...(variables.port?{port:variables.port,healthcheck:variables.healthcheck}:{})});
 files[".github/workflows/ci.yml"]=workflow(ci);
 if(isStatic)files["render.yaml"]=`services:\n  - type: web\n    name: ${JSON.stringify(slug)}\n    runtime: static\n    buildCommand: ${JSON.stringify(variables.buildCommand)}\n    staticPublishPath: ${JSON.stringify(variables.publishDir)}\n`;
 else files["techdev-deploy.json"]=json({service:slug,provider:"compatible server or worker provider",runtime:"node-22",provider_setup_required:true,
  build_command:variables.buildCommand,start_command:"npm start",...(variables.port?{port:variables.port,healthcheck:variables.healthcheck}:{})});
 return files;
}
