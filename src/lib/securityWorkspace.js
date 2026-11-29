import {supabase} from './supabase.js';

export const securityModules={
 'security.phishing':{kind:'phishing',title:'Phishing simulations',action:'Create campaign',note:'Assigned in-app exercises with recorded actions and reporting outcomes.'},
 'security.training':{kind:'training',title:'Security training',action:'Publish training',note:'Read the lesson, answer the knowledge check and track completion.'},
 'security.compliance':{kind:'compliance',title:'Compliance tracking',action:'Add control',note:'Control owners submit evidence; managers review and verify it.'},
 'security.devices':{kind:'device',title:'Device management',action:'Register device',note:'Asset inventory, ownership and reported security checks.'},
};

export const scenarios={
 urgent_access:{
  title:'Urgent account review',
  sender:'Workplace Support <helpdesk@secure-work.example.invalid>',
  subject:'Account access expires in 20 minutes',
  body:'Your workplace account will be suspended. Open the review link immediately and enter your usual password to keep access.',
  link:'https://account-review.example.invalid/verify',
  feedback:'The message combines urgency, an unexpected account threat and a credential request. Verify through a known company channel and report suspicious messages.'
 },
 invoice_change:{
  title:'Unexpected payment change',
  sender:'Supplier Accounts <billing@supplier-pay.example.invalid>',
  subject:'New bank details for an outstanding invoice',
  body:'Please pay the outstanding invoice using the new bank details in this link. Do not call our usual contact because they are unavailable.',
  link:'https://supplier-pay.example.invalid/invoice',
  feedback:'Unexpected payment changes and instructions to bypass normal checks are warning signs. Verify using an independently known supplier contact and follow company approval rules.'
 },
 shared_file:{
  title:'Unexpected shared document',
  sender:'File Sharing <shares@files.example.invalid>',
  subject:'A document has been shared with you',
  body:'A sender you do not recognise has shared a confidential work document. Open this link and sign in with your company account to view it.',
  link:'https://files.example.invalid/shared-document',
  feedback:'Unexpected documents and requests to sign in on unfamiliar sites deserve verification. Check the sender through a known channel and report the message.'
 },
};

export const courses={
 phishing:{
  title:'Recognise and report phishing',
  lesson:'Pause before acting on unexpected messages. Check sender details, context and destinations. Urgency, credential requests and payment changes need independent verification. Report suspicious messages through your company process.',
  questions:[
   {
    text:'An unexpected email asks you to reset your password urgently. What should you do?',
    options:['Open its link immediately','Report it through the approved channel and verify independently','Reply with your password']
   },
   {
    text:'A message claims the CEO needs an urgent bank-detail change. What is the best check?',
    options:['Contact the requester through a known, separate channel','Pay first to avoid delay','Use only the phone number in that message']
   },
   {
    text:'You are uncertain whether a message is genuine. What should you do?',
    options:['Open the attachment to investigate','Forward it to everyone','Avoid its links and report it for review']
   },
  ]
 },
 passwords:{
  title:'Passwords and MFA',
  lesson:'Use a unique password or passphrase for each account and an approved password manager. Enable approved MFA. Never share passwords or verification codes. Deny unexpected MFA prompts and report suspected compromise promptly.',
  questions:[
   {
    text:'Which password practice is safest?',
    options:['Reuse one strong password everywhere','Keep shared passwords in an open document','Use unique passwords stored in an approved manager']
   },
   {
    text:'An MFA approval prompt arrives when you are not signing in. What should you do?',
    options:['Deny it and report the unexpected attempt','Approve it once','Send the code to a colleague']
   },
   {
    text:'You suspect your account has been compromised. What should you do?',
    options:['Wait for more evidence','Notify IT and follow the account-recovery process','Give a colleague your password']
   },
  ]
 },
 devices:{
  title:'Protect work devices',
  lesson:'Keep approved updates enabled, use screen locks and follow the company encryption policy. Report lost or stolen devices immediately. Report device settings accurately; an inventory record is not proof that protection is enforced.',
  questions:[
   {
    text:'How should you handle approved security updates?',
    options:['Enable or install them using the company process','Disable them permanently','Ignore them until the device fails']
   },
   {
    text:'A work laptop is lost. What is the best response?',
    options:['Wait a week','Only post about it online','Report it immediately using the company incident process']
   },
   {
    text:'What should happen when you leave a work device unattended?',
    options:['Leave it unlocked','Use the approved screen lock','Leave its password on the keyboard']
   },
  ]
 },
};

export function securityToday(){
 return new Intl.DateTimeFormat('en-CA',{
  timeZone:'Africa/Johannesburg',
  year:'numeric',month:'2-digit',day:'2-digit'
 }).format(new Date());
}

export function securityDate(value){
 if(!value)return 'Not recorded';
 const date=new Date(value.length===10?value+'T12:00:00+02:00':value);
 return Number.isNaN(date.getTime())
  ?'Not recorded'
  :new Intl.DateTimeFormat('en-ZA',{
    timeZone:'Africa/Johannesburg',dateStyle:'medium'
   }).format(date);
}

export function securityStats(kind,records,assignments,today=securityToday()){
 const active=records.filter(r=>r.status!=='archived');
 const ids=new Set(active.map(r=>r.id));
 const rows=assignments.filter(a=>ids.has(a.record_id));
 const late=record=>record.due_date&&record.due_date<today;

 if(kind==='phishing')return [
  ['Campaigns',active.length],
  ['Assigned',rows.length],
  ['Reported',rows.filter(a=>a.reported_at).length],
  ['Opened link',rows.filter(a=>a.clicked_at).length]
 ];

 if(kind==='training')return [
  ['Courses',active.length],
  ['Assigned',rows.length],
  ['Completed',rows.filter(a=>a.completed_at).length],
  ['Overdue',rows.filter(a=>
   !a.completed_at&&late(active.find(r=>r.id===a.record_id))
  ).length]
 ];

 if(kind==='compliance')return [
  ['Controls',active.length],
  ['Verified',active.filter(r=>r.status==='verified').length],
  ['Awaiting review',active.filter(r=>r.status==='ready').length],
  ['Overdue',active.filter(r=>r.status!=='verified'&&late(r)).length]
 ];

 return [
  ['Assets',active.length],
  ['In use',active.filter(r=>r.status==='in_use').length],
  ['Needs review',active.filter(r=>
   ['in_use','in_stock','repair'].includes(r.status)&&(
    r.details.encryption!=='enabled'
    ||!r.details.last_check_at
    ||Date.now()-Date.parse(r.details.last_check_at)>30*86400000
   )
  ).length],
  ['Lost',active.filter(r=>r.status==='lost').length]
 ];
}

export async function securityRequest(userId,action,id,payload={}){
 if(!supabase)throw Error('Workspace connection unavailable.');

 const session=await supabase.auth.getSession();

 if(session.error||session.data.session?.user.id!==userId){
  throw Error('Your account changed. Reopen this screen.');
 }

 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),20000);

 try{
  const {data,error}=await supabase.rpc('td_security_workspace',{
   p_action:action,p_id:id||null,p_payload:payload
  }).abortSignal(controller.signal);

  if(error){
   if(['PGRST202','42883'].includes(error.code)){
    throw Error('Run the security workspace SQL from this update, then refresh.');
   }
   throw Error(error.message||'The security request failed.');
  }

  return data;
 }finally{
  clearTimeout(timer);
 }
}
