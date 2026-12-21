import {supabase} from "./supabase.js";

export async function recordDevenPosition({
  accountId,
  kind,
  ref,
  threadId
}) {

  if(!accountId || !ref)return false;

  try {

    const {error}=await supabase
      .from("td_deven_timeline_positions")
      .upsert({
        account_id:accountId,
        kind,
        ref:String(ref),
        thread_id:threadId || null
      },{
        onConflict:"account_id,kind,ref",
        ignoreDuplicates:true
      });

    return !error;

  }catch{
    return false;
  }
}
