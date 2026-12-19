import {supabase} from "./supabase.js";

let activeModule="overview";

const recent=new Map();

const categories=new Set([
  "react_boundary",
  "javascript_error",
  "unhandled_promise",
  "mochi_error"
]);

export function setBlueprintModule(moduleId){
  activeModule=moduleId||"overview";
}

export function reportBlueprintError(
  category,moduleId=activeModule
){

  if(!supabase||!categories.has(category))return;

  const key=moduleId+":"+category;
  const now=Date.now();

  if(now-(recent.get(key)||0)<60000)return;

  recent.set(key,now);

  // Never upload private message contents or stack traces.

  void(async()=>{
    try{
      const {data}=await supabase.auth.getSession();

      if(data.session){

        await supabase.rpc("td_blueprint_report_v1",{
          p_module:moduleId,
          p_category:category
        });
      }
    }catch{}
  })();
}
