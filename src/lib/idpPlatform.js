export const serviceTypes = {website:"Website",api:"API",worker:"Worker"};
export const lifecycles = ["development","production","deprecated"];
export const dateLabel = value => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat(undefined,{
  dateStyle:"medium",timeStyle:"short"
}).format(new Date(value)) : "Not reported";
export const employeeLabel = person => [person?.display_name, [person?.role && (person.role[0].toUpperCase()+person.role.slice(1)),person?.job_title].filter(Boolean).join(" · ")].filter(Boolean).join(" — ");
export const queryMatches = (parts,query) => {
  const haystack = parts.filter(Boolean).join(" ").toLocaleLowerCase();
  return query.trim().toLocaleLowerCase().split(/\s+/).every(term=>haystack.includes(term));
};
export const serviceSlug = repo => {
  const raw=String(repo||"").split("/").at(-1).toLowerCase().replace(/[^a-z0-9-]+/g,"-").replace(/^-+|-+$/g,"");
  return (/^[a-z]/.test(raw)&&raw.length>=3?raw:"service-"+raw).slice(0,48).replace(/-+$/,"");
};
export function deployTimes(environments, telemetry = {}) {
  const result = new Map();
  for(const row of environments){
    for(const time of [row.last_deployed_at,telemetry[row.id]?.last_deployed_at]){
      if (Number.isFinite(Date.parse(time)) && (!result.has(row.service_id) || Date.parse(time)>Date.parse(result.get(row.service_id)))) result.set(row.service_id,time);
    }
  }
  return result;
}
export function activeEnvironmentCount(rows) {
  return rows.filter(row=>!row.removed_at && ["building","ready","deploying","healthy","provisioning","creating"].includes(String(row.status||"").toLowerCase())).length;
}
export function serviceDraft(values, id) {
  const payload=Object.fromEntries([...values].map(([key,value])=>[key,String(value).trim()]));
  if (!/^[a-z][a-z0-9-]{2,47}$/.test(payload.slug) || !payload.title)
    throw Error("Enter a service slug and display name.");
  if (!payload.owner_id) throw Error("Select a service owner.");
  if (!Object.hasOwn(serviceTypes,payload.kind)||!lifecycles.includes(payload.lifecycle)) throw Error("Choose a service type and lifecycle.");
  if (payload.repository) {
    let url;
    try {url=new URL(payload.repository);} catch {throw Error("Enter a GitHub repository URL.");}
    if(url.origin!=="https://github.com" || url.username || url.password || url.search || url.hash || !/^\/[\w-]+\/[\w.-]+\/?$/.test(url.pathname))
      throw Error("Enter an HTTPS GitHub repository URL in the form github.com/org/repo.");
    payload.repository=url.origin+url.pathname.replace(/\/$/,"");
  }
  if(payload.docs){
    let url;
    try{url=new URL(payload.docs);}catch{throw Error("Enter a valid documentation URL.");}
    if(!["http:","https:"].includes(url.protocol)||url.username||url.password) throw Error("Use a public-format HTTP(S) documentation link without credentials.");
  }
  if (!payload.build_command || /[\r\n\0]/.test(payload.build_command)) throw Error("Use a single-line preview build command.");
  if(!/^[\w./-]{1,120}$/.test(payload.publish_dir)||/(^\/|(^|\/)\.\.(\/|$))/.test(payload.publish_dir)) throw Error("Enter a relative static publish directory.");
  return id ? {...payload,id} : payload;
}
