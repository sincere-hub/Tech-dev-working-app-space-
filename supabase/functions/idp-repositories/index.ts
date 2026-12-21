import {createClient} from 'npm:@supabase/supabase-js@2';
import {Buffer} from 'node:buffer';
import {accessibleRepositories} from '../developer-catalog/github-repositories.ts';
import {providerAction} from '../idp-environments/adapters.mjs';
import {
 folder,detectProject,validateProject,matchingTemplate
} from './project.mjs';

const headers={
 'Access-Control-Allow-Origin':'*',
 'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',
 'Access-Control-Allow-Methods':'POST,OPTIONS',
 'Cache-Control':'no-store'
};
const checked=async(q:any)=>{
 const {data,error}=await q;
 if(error)throw Error(error.message);
 return data;
};
const reply=(status:number,body:unknown)=>
 Response.json(body,{status,headers});
const secret=(key:string)=>Deno.env.get(key)||'';
const path=(value:string)=>
 value.split('/').map(encodeURIComponent).join('/');

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST')return reply(405,{error:'Use POST.'});

 try{
  const authorization=req.headers.get('authorization')||'';
  const user=createClient(
   secret('SUPABASE_URL'),secret('SUPABASE_ANON_KEY'),
   {
    global:{headers:{Authorization:authorization}},
    auth:{persistSession:false}
   }
  );

  const {data:auth,error}=await user.auth.getUser(
   authorization.replace(/^Bearer\s+/i,'')
  );

  if(error||!auth.user)return reply(401,{error:'Sign in again.'});
  if(!await checked(user.rpc('td_idp_allowed')))
   return reply(403,{error:'Access denied.'});

  const admin=await checked(user.rpc('td_idp_admin'));
  if(!admin&&!await checked(user.rpc('td_can_request_staging'))){
   return reply(403,{
    error:'Your account needs the existing developer staging permission '+
     'to access connected repositories. The company service catalog remains available.'
   });
  }

  const raw=await req.text();
  if(raw.length>8192)throw Error('Request is too large.');
  const body=JSON.parse(raw),action=body.action;

  const db=createClient(
   secret('SUPABASE_URL'),secret('SUPABASE_SERVICE_ROLE_KEY'),
   {auth:{persistSession:false}}
  );

  const access=await accessibleRepositories(action==='list'||action==='inventory');

  async function gh(
   endpoint:string,method='GET',payload?:unknown,missing=false
  ):Promise<any>{
   const response=await fetch('https://api.github.com'+endpoint,{
    method,
    headers:{
     'Content-Type':'application/json',
     Accept:'application/vnd.github+json',
     'X-GitHub-Api-Version':'2022-11-28',
     ...(access.token?{Authorization:'Bearer '+access.token}:{})
    },
    body:payload?JSON.stringify(payload):undefined,
    redirect:'error',
    signal:AbortSignal.timeout(15000)
   });

   if(missing&&response.status===404)return null;

   if(!response.ok){
    const e:any=Error(response.status===403
     ?'The connected GitHub App needs permission for this action: '+
      'repository Contents read and, for scaffolding, Administration write '+
      '(or Repository creation write). Check its approved repository scope.'
     :'GitHub returned HTTP '+response.status+
      '. Check repository access and the project name.');
    e.definite=[400,401,403,404,422].includes(response.status);
    throw e;
   }

   return response.status===204?null:response.json();
  }

  if(action==='scaffold_templates'){
   const policy=await checked(
    user.from('td_idp_repo_policy').select('allow_scaffolding').single()
   );
   // Expose only private templates verified by the connected GitHub installation.
   const permitted=Boolean(admin||policy?.allow_scaffolding);
   return reply(200,{
    remote_enabled:permitted&&Boolean(access.token&&Deno.env.get("TD_GITHUB_APP_INSTALLATION_ID")),
    templates:permitted?access.repositories
     .filter(repo=>repo.private===true&&repo.template===true)
     .map(repo=>({slug:repo.slug,org:repo.slug.split('/')[0],visibility:'private'})):[],
    notice:!permitted?'An admin must enable private repository scaffolding.':
     !access.token?'Connect the GitHub App to scaffold private repositories.':null
   });
  }

  if(action==='list'||action==='inventory'){
   let notice='';

   if(action==='list'&&body.adopt_render===true&&admin&&
    !(await checked(
     user.from('td_idp_providers').select('id').limit(1)
    )).length&&secret('TD_RENDER_API_KEY')){
    try{
     let owner=secret('TD_RENDER_OWNER_ID');

     if(!owner&&
      /^srv-[a-zA-Z0-9]+$/.test(secret('TD_RENDER_SERVICE_ID'))){
      const response=await fetch(
       'https://api.render.com/v1/services/'+secret('TD_RENDER_SERVICE_ID'),
       {
        headers:{Authorization:'Bearer '+secret('TD_RENDER_API_KEY')},
        redirect:'error',signal:AbortSignal.timeout(8000)
       }
      );
      if(!response.ok)
       throw Error('Existing Render workspace could not be read.');
      owner=(await response.json()).ownerId;
     }

     if(!/^tea-[a-zA-Z0-9]+$/.test(owner))
      throw Error('Existing Render workspace ID is missing.');

     await providerAction(
      {kind:'render',owner_ref:owner},
      secret('TD_RENDER_API_KEY'),'test'
     );

     await checked(db.rpc('td_idp_adopt_render',{
      p_key:secret('TD_RENDER_API_KEY'),p_owner:owner
     }));
    }catch(e){
     notice=(e as Error).message+
      ' Existing provider controls remain available.';
    }
   }

   const providers=await checked(
    user.from('td_idp_providers').select('id,name,kind,owner_ref,tested_at').order('name')
   );
   const render=providers.find((provider:any)=>provider.kind==='render');
   const connection_notice=render
    ? (render.tested_at?'':'Render is configured but has not passed a connection test.')
    : (!secret('TD_RENDER_OWNER_ID')&&!secret('TD_RENDER_SERVICE_ID')
      ? 'No Render connection. Add the Render workspace owner ID or set up a compatible provider.'
      : 'Render configuration is available but not connected. An admin can connect and test it.');
   return reply(200,{
    repositories:access.repositories,
    policy:await checked(
     user.from('td_idp_repo_policy').select('*').single()
    ),
    providers,notice,connection_notice
   });
  }

  const repo=access.repositories.find(
   row=>row.slug.toLowerCase()===String(body.repo||'').toLowerCase()
  );

  if(!repo)
   throw Error('Choose a repository available to the connected GitHub App.');

  const prefix='/repos/'+repo.slug;
  const metadata=await gh(prefix);

  if(action==='template'){
   if(!admin)throw Error('Only admins can enable starter templates.');
   await gh(prefix,'PATCH',{is_template:true});
   return reply(200,{ok:true});
  }

  async function inspect(){
   const branches=[];

   for(let page=1;page<=10;page++){
    const batch=await gh(
     prefix+'/branches?per_page=100&page='+page
    );
    branches.push(...batch.map((row:any)=>row.name));
    if(batch.length<100)break;
    if(page===10)
     throw Error('Repository exceeds the 1,000-branch limit.');
   }

   const branch=body.branch||metadata.default_branch;
   if(!branches.includes(branch))
    throw Error('Choose an existing repository branch.');

   const tree=await gh(
    prefix+'/git/trees/'+encodeURIComponent(branch)+'?recursive=1'
   );

   if(tree.truncated||!Array.isArray(tree.tree)||tree.tree.length>50000)
    throw Error('Repository is too large for automatic inspection.');

   const files=new Set<string>(
    tree.tree.filter((row:any)=>
     row.type==='blob'&&
     !/(^|\/)(node_modules|vendor|dist|build)\//.test(row.path)
    ).map((row:any)=>row.path)
   );

   const roots=[...new Set(
    [...files].filter(p=>
     /(^|\/)(package.json|index.html|idp.json)$/.test(p)||
     p.endsWith('/.techdev/idp.json')
    ).map(p=>p.replace(
     /(?:^|\/)(?:\.techdev\/)?(?:package.json|index.html|idp.json)$/,''
    ))
   )].filter(p=>p.split('/').length<=6).sort();

   if(files.has('package.json')){
    roots.splice(
     0,roots.length,'',
     ...roots.filter(p=>p!==''&&!p.endsWith('/public')&&p!=='public')
    );
   }

   if(!roots.length)roots.push('');

   const root=body.root===undefined
    ?(roots.length===1?roots[0]:null)
    :folder(body.root);

   if(root!==null&&!roots.includes(root))
    throw Error('Choose one of the detected project folders.');

   async function json(file:string){
    const value=await gh(
     prefix+'/contents/'+path(file)+'?ref='+encodeURIComponent(branch),
     'GET',undefined,true
    );

    if(!value)return {};

    if(value.type!=='file'||value.encoding!=='base64'||value.size>262144)
     throw Error('Project metadata is too large or is not a regular file.');

    return JSON.parse(
     Buffer.from(value.content,'base64').toString('utf8')
    );
   }

   let config=null;

   if(root!==null){
    const base=root?root+'/':'';
    const local=new Set(
     [...files].filter(p=>p.startsWith(base)).map(p=>p.slice(base.length))
    );

    const pkg=local.has('package.json')
     ?await json(base+'package.json'):{};

    const descriptor=local.has('.techdev/idp.json')
     ?await json(base+'.techdev/idp.json')
     :local.has('idp.json')?await json(base+'idp.json'):{};

    config={...detectProject(local,pkg,descriptor),root_dir:root};
   }

   return {
    branch,branches,roots,config,
    is_template:metadata.is_template===true,private:metadata.private===true,name:metadata.name
   };
  }

  if(action==='inspect'){
   const info=await inspect();
   let visible_uses=null;
   if(info.is_template){
    const usage=await user.from('td_idp_repo_jobs').select('id',{head:true,count:'exact'})
      .eq('template',repo.slug).eq('status','created');
    if(!usage.error&&Number.isSafeInteger(usage.count))visible_uses=usage.count;
   }
   return reply(200,{...info,visible_uses});
  }

  async function register(
   info:any,
   url='https://github.com/'+repo!.slug,
   name=metadata.name
  ){
   if(!info.config)throw Error('Select the project folder first.');

   const config=validateProject({
    ...info.config,
    ...Object.fromEntries(
     ['build_command','publish_dir','runtime','kind']
      .filter(k=>typeof body.settings?.[k]==='string')
      .map(k=>[k,body.settings[k]])
    )
   });

   return checked(db.rpc('td_idp_import_repo',{
    p_actor:auth.user!.id,
    p:{
     ...config,repository:url,name,
     description:metadata.description||''
    }
   }));
  }

  if(action==='import'||action==='environment'){
   const info=await inspect(),id=await register(info);

   if(action==='import')return reply(200,{service_id:id});

   const provider=await checked(
    user.from('td_idp_providers').select('*')
     .eq('id',body.provider).single()
   );

   const service=await checked(
    user.from('td_idp_services').select('*').eq('id',id).single()
   );

   if(provider.kind==='render'&&
    (service.kind!=='website'||service.runtime!=='static')){
    throw Error(
     'This project needs a server runtime. Choose a compatible webhook '+
     'provider under Providers. Render previews here support static websites.'
    );
   }

   const environment=await checked(user.rpc('td_idp_repo_environment',{
    p_key:body.key,p_service:id,
    p_provider:provider.id,p_branch:info.branch
   }));

   return reply(200,await checked(
    user.from('td_idp_environments').select('*')
     .eq('id',environment).single()
   ));
  }

  if(action==='scaffold'||action==='scaffold_register'){
   const staged=body.defer_registration===true||action==='scaffold_register';
   const [org]=repo.slug.split('/');
   if(staged&&(metadata.private!==true||!access.token||
      !Deno.env.get('TD_GITHUB_APP_INSTALLATION_ID')||
      String(body.org||'').toLowerCase()!==org.toLowerCase()))
    return reply(403,{error:'Choose a verified private template from the same connected GitHub organisation.',outcome:'not_created'});

   if(staged&&!admin&&!(await checked(
    user.from('td_idp_repo_policy').select('allow_scaffolding').single()
   ))?.allow_scaffolding)
    return reply(403,{error:'An admin must enable private repository scaffolding.',outcome:'not_created'});

   if(!metadata.is_template){
    throw Error(
     'Choose a GitHub template repository. An admin can enable '+
     'the selected repository as a starter template.'
    );
   }

   const info=await inspect();
   if(!info.config)throw Error('Choose the project folder in the template.');
   validateProject({...info.config,...body.settings});

   if(info.branch!==metadata.default_branch)
    throw Error('Templates use their default branch. Select that branch first.');

   const job=await checked(user.rpc('td_idp_repo_job',{
    p_key:body.key,p_template:repo.slug,
    p_owner:repo.slug.split('/')[0],p_name:body.name
   }));

   if(staged&&(String(job.owner_name||'').toLowerCase()!==org.toLowerCase()||
      String(job.name||'')!==String(body.name||'')||
      String(job.template||'').toLowerCase()!==repo.slug.toLowerCase()))
    throw Error('The saved repository job does not match this request.');

   if(job.status==='created')return reply(200,job);

   if(action==='scaffold_register'&&job.status==='reserved')
    return reply(409,{error:'A verified private repository has not been created for this job.'});

   if(job.status==='failed'){
    throw Error(
     job.last_error||
     'This creation attempt failed. Choose a new project name.'
    );
   }

   let created;

   if(job.status==='reserved'){
    const claim=await checked(
     db.from('td_idp_repo_jobs').update({status:'creating'})
      .eq('id',job.id).eq('status','reserved')
      .select('id').maybeSingle()
    );

    if(!claim){
     throw Error(
      'Creation is already running. Keep the same name and retry '+
      'to check its result.'
     );
    }

    try{
     created=await gh(prefix+'/generate','POST',{
      owner:job.owner_name,name:job.name,
      private:true,include_all_branches:false
     });
    }catch(e){
     await db.from('td_idp_repo_jobs').update({
      status:(e as any).definite?'failed':'unknown',
      last_error:(e as Error).message
     }).eq('id',job.id).eq('status','creating');
     if(staged)return reply((e as any).definite?422:503,{
      error:'GitHub did not confirm repository creation.',
      outcome:(e as any).definite?'not_created':'unknown'
     });
     throw e;
    }
   }else{
    created=await gh(
     '/repos/'+job.owner_name+'/'+job.name,'GET',undefined,true
    );

    if(!matchingTemplate(created,job)){
     throw Error(
      'GitHub creation is still unconfirmed. Check GitHub and retry '+
      'with this same project name; a second repository will not be created.'
     );
    }
   }

   const repoUrl='https://github.com/'+job.owner_name+'/'+job.name;
   if(staged&&(
      created?.private!==true||
      String(created?.full_name||'').toLowerCase()!==(job.owner_name+'/'+job.name).toLowerCase()
   ))throw Error('GitHub did not confirm the expected private repository.');

   if(action==='scaffold'&&body.defer_registration===true)
    return reply(200,{repository_url:repoUrl,owner:job.owner_name,name:job.name,private:true});

   const id=await register(info,repoUrl,job.name);

   const result=await checked(
    db.from('td_idp_repo_jobs').update({
     status:'created',service_id:id,
     repository_url:'https://github.com/'+job.owner_name+'/'+job.name,
     last_error:null
    }).eq('id',job.id).select('*').single()
   );

   let metadata_applied=false,metadata_notice='';
   if(admin&&body.catalog&&typeof body.catalog==='object'&&!Array.isArray(body.catalog)){
    const desired=body.catalog;
    const title=typeof desired.title==='string'?desired.title.trim():'';
    const owner=typeof desired.owner_id==='string'?desired.owner_id.trim():'';
    const description=typeof desired.description==='string'?desired.description.trim():'';
    if(title&&title.length<=180&&description.length<=3000&&
      ['development','production','deprecated'].includes(desired.lifecycle)&&
      (!owner||/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(owner))){
     try{
      const row=await checked(user.from('td_idp_services').select('*').eq('id',id).single());
      await checked(user.rpc('td_idp_save_service',{p:{
       id,slug:row.slug,title,owner_id:owner||row.owner_id,kind:row.kind,
       lifecycle:desired.lifecycle,repository:row.repository,docs:row.docs||'',
       build_command:row.build_command,publish_dir:row.publish_dir,description
      }}));
      metadata_applied=true;
     }catch{
      metadata_notice='The repository and service were created. Review the requested metadata in the catalog.';
     }
    }
   }
   return reply(200,{...result,metadata_applied,metadata_notice});
  }

  throw Error('Unknown repository action.');
 }catch(error){
  return reply(400,{
   error:error instanceof Error?error.message:'Repository action failed.'
  });
 }
});
