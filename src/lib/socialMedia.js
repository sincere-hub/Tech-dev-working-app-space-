import {useEffect,useState} from "react";
import {supabase} from "./supabase.js";
const BUCKET="socialite-media",FILE_LIMIT=20*1024*1024,TOTAL=40*1024*1024,MAX=6,DAY=86400000;
const types={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","video/mp4":"mp4","video/webm":"webm"};
const uuid="[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const userPattern=new RegExp("^"+uuid+"$"),pathPattern=new RegExp("^"+uuid+"/"+uuid+"\\.(jpg|png|webp|gif|mp4|webm)$");
const empty={media:[],error:""};
function bucket(){if(!supabase)throw Error("Sign in to use Socialite media.");return supabase.storage.from(BUCKET);}
function valid(item,owner){
 return item&&typeof owner==="string"&&typeof item.path==="string"&&pathPattern.test(item.path)&&item.path.startsWith(owner+"/")&&
 typeof item.mime==="string"&&Object.hasOwn(types,item.mime)&&item.path.endsWith("."+types[item.mime])&&item.type===item.mime.split("/")[0]&&
 Number.isSafeInteger(item.size)&&item.size>0&&item.size<=FILE_LIMIT;
}
export async function removeSocialMedia(items){
 const paths=[...new Set(items.map(x=>x?.path).filter(path=>typeof path==="string"&&pathPattern.test(path)))];
 if(paths.length){const {error}=await bucket().remove(paths);if(error)throw error;}
}
export async function uploadSocialMedia(files,userId){
 const list=Array.from(files||[]);
 if(!list.length)return [];
 if(!userPattern.test(userId||""))throw Error("Sign in to attach files.");
 if(list.length>MAX||list.some(file=>!Object.hasOwn(types,file.type)||!Number.isSafeInteger(file.size)||file.size<1||file.size>FILE_LIMIT)||list.reduce((sum,file)=>sum+file.size,0)>TOTAL)
  throw Error("Use up to six JPG, PNG, WebP, GIF, MP4 or WebM files, 20 MiB each and 40 MiB total.");
 const items=[];
 try{
  for(const file of list){
   const path=userId+"/"+crypto.randomUUID()+"."+types[file.type];
   items.push({path,type:file.type.split("/")[0],mime:file.type,size:file.size});
   const {error}=await bucket().upload(path,file,{contentType:file.type,cacheControl:"0",upsert:false});
   if(error)throw error;
  }
  return items;
 }catch(error){await removeSocialMedia(items).catch(()=>{});throw Error(error?.message||"Could not upload attachments.");}
}
export function useSocialMedia(record,enabled=true){
 const list=enabled&&Array.isArray(record?.metadata?.social_media)?record.metadata.social_media.filter(x=>valid(x,record.created_by)).slice(0,MAX):[];
 const expires=record?.status==="published"&&record.metadata?.social_format==="story"?
  Math.min((Date.parse(record.created_at)+DAY)||0,Date.parse(record.metadata.social_expires_at)||0):null;
 const key=JSON.stringify({id:record?.id,visibility:record?.visibility,expires,list});
 const [view,setView]=useState({...empty,key:""});
 useEffect(()=>{
  const {list:files,expires:deadline}=JSON.parse(key), urls=[];
  let live=true;
  function release(){live=false;for(const url of urls)URL.revokeObjectURL(url);urls.length=0;}
  if(!files.length||(deadline!==null&&deadline<=Date.now()))return;
  const timer=deadline===null?null:setTimeout(()=>{release();setView({...empty,key});},deadline-Date.now());
  Promise.allSettled(files.map(async item=>{
    const {data,error}=await bucket().download(item.path);
    if(error)throw error;
    if(!live)return null;
    if(!data||data.size!==item.size)throw Error("Media is unavailable.");
    // Force the validated MIME; do not trust the download header.
    const url=URL.createObjectURL(new Blob([data],{type:item.mime}));
    urls.push(url);
    return {...item,url};
  })).then(results=>{
   if(live)setView({key,media:results.flatMap(r=>r.status==="fulfilled"&&r.value?[r.value]:[]),
    error:results.some(r=>r.status==="rejected")?"Some attachments could not be loaded.":""});
  });
  return()=>{release();clearTimeout(timer);};
 },[key]);
 return view.key===key?view:empty;
}
