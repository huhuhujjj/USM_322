import {bindSubmit,preserveFormValues} from '../ui/dom.js';
import {html,heading,status,empty,dateTime,ownerName} from '../ui/view.js';
import {ROLE_META} from '../domain/roles.js';

export function createIdentityViews(ctx){
 const host=ctx.slots.identity,admin=ctx.slots.identities;
 let proof=null,message='',scope='',generation=0,uploading=false,failed=false;
 const roleName=role=>ROLE_META[role]?.label||role;
 function show(r){message=r.msg||'Request failed. Please try again.';failed=!r.ok;ctx.store.set({});}
 function clear(){proof=null;message='';uploading=false;generation++;}
 const val=id=>host.querySelector('#'+id)?.value||'';
 function summary(r){return html`<article class="card"><h2>${roleName(r.requested_role)} application ${status(r.status)}</h2><p>${r.full_name} · ${r.organisation}</p><p>Reference: ${r.reference}</p><p>Submitted ${dateTime(r.created)}</p><p><a href="${r.proofUrl}">Download submitted proof: ${r.proof_name}</a></p>${r.reviewed?html`<p>Reviewed ${dateTime(r.reviewed)} by ${r.reviewer_name}</p><p><strong>Review note:</strong> ${r.review_note}</p>`:''}${r.assigned_org?html`<p>Assigned organisation: ${ownerName(r.assigned_org)}</p>`:''}</article>`;}
 return {mount(){
  host.addEventListener('change',async event=>{
   if(event.target.id!=='identityProof')return;
   const file=event.target.files?.[0],ticket=++generation,user=ctx.store.get().username;proof=null;
   if(!file){show({ok:false,msg:'No proof selected. Choose a PDF to continue.'});return;}
   if(!/\.pdf$/i.test(file.name)||file.size>5*1024*1024){show({ok:false,msg:'Choose a PDF no larger than 5 MB.'});return;}
   uploading=true;message='Scanning proof PDF…';failed=false;ctx.store.set({});
   try{
    const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
    const r=await ctx.api.request('identity/proof',{name:file.name,base64:btoa(binary)});
    if(ticket!==generation||ctx.store.get().username!==user||!ctx.store.get().entered)return;
    uploading=false;if(r.ok)proof=r.proof;show(r);
   }catch{if(ticket===generation){uploading=false;show({ok:false,msg:'Unable to read the PDF. Choose it again.'});}}
  });
  bindSubmit(host,'[data-identity-application]',async()=>{
   if(uploading||!proof){show({ok:false,msg:'Upload a proof PDF and wait for scanning to finish.'});return;}
   const r=await ctx.api.request('identity/submit',{requestedRole:val('identityRole'),fullName:val('identityName'),organisation:val('identityOrganisation'),reference:val('identityReference'),reason:val('identityReason'),proofId:proof.id});if(r.ok)proof=null;show(r);
  });
  bindSubmit(admin,'[data-identity-review]',async event=>{
   const form=event.target;
   const get=name=>form.elements.namedItem(name)?.value||'';
   const input={id:form.dataset.identityReview,decision:get('decision'),assignedOrg:get('assignedOrg'),note:get('note'),password:get('password'),code:get('code')};
   show(await ctx.api.request('identity/review',input));
  });
 },render(){
  const s=ctx.store.get(),same=s.username===scope;if(!same||!s.entered){clear();}scope=s.username||'';
  const restore=same?preserveFormValues(host):()=>{},restoreAdmin=same?preserveFormValues(admin):()=>{};
  const r=s.identityApplication,notice=message?html`<p class="form-message ${failed?'error':'ok'}" role="status">${message}</p>`:'';
  host.innerHTML=html`${heading('Identity application','Apply for a project role with a company or department authorization document.')}${notice}${r?summary(r):''}
   ${s.role!=='RESIDENT'?html`<p>Your current identity is ${roleName(s.role)}. Your approved permissions are already active.</p>`:r?.status==='Pending'?html`<p>Your application is awaiting administrator review. You retain Community access. Use Refresh records to check the result.</p>`:html`
   ${r?.status==='Returned'?html`<p>Correct the details below and upload a new proof PDF before resubmitting.</p>`:''}
   <form class="card form-card" data-identity-application>
    <label>Requested identity<select id="identityRole"><option value="CONTRACTOR"${(r?.requested_role||s.account?.requestedRole)==='CONTRACTOR'?' selected':''}>LRT Project Contractor</option><option value="GOV"${(r?.requested_role||s.account?.requestedRole)==='GOV'?' selected':''}>Government Authority</option></select></label>
    <label>Applicant full name<input id="identityName" autocomplete="name" maxlength="100" minlength="2" value="${r?.full_name||''}" required></label>
    <label>Company or government department<input id="identityOrganisation" autocomplete="organization" maxlength="160" minlength="2" value="${r?.organisation||''}" required></label>
    <label>Company registration or authorization reference<input id="identityReference" maxlength="120" minlength="2" value="${r?.reference||''}" required></label>
    <label>Reason for project access<textarea id="identityReason" minlength="10" maxlength="1000" required>${r?.reason||''}</textarea></label>
    <label>Authorization proof (PDF, up to 5 MB)<input id="identityProof" type="file" accept="application/pdf,.pdf"${uploading?' disabled':''}></label>
    <p>Use company registration, employment or project authorization proof. Avoid a full personal identity card. Only you and system administrators can download this proof.</p>
    ${proof?html`<p>Scanned proof ready: <strong>${proof.name}</strong></p>`:''}
    <p>Your account keeps Community access until approved. The administrator assigns the contractor organisation.</p>
    <button class="primary" type="submit"${uploading?' disabled':''}>${uploading?'Scanning proof…':'Submit identity application'}</button>
   </form>`}`;
  restore();
  const requests=s.identityRequests||[],pending=requests.filter(r=>r.status==='Pending'),reviewed=requests.filter(r=>r.status!=='Pending');
  admin.innerHTML=html`${heading('Identity reviews','Verify authorization documents before granting contractor or government access.')}${notice}<p>${pending.length} application(s) awaiting review. Government construction approvals are managed separately.</p>
   ${pending.length?pending.map(r=>html`<article class="card"><h2>${r.username} — ${roleName(r.requested_role)}</h2><p>${r.full_name} · ${r.organisation}</p><p>Email: ${r.email} · Reference: ${r.reference}</p><p>${r.reason}</p><p>Submitted ${dateTime(r.created)}</p><p><a href="${r.proofUrl}">Download proof: ${r.proof_name}</a></p>
    <form class="form-card" data-identity-review="${r.id}">
     <label>Decision<select id="decision-${r.id}" name="decision" required><option value="">Choose a decision</option><option value="Approved">Approve identity</option><option value="Returned">Return for correction</option></select></label>
     ${r.requested_role==='CONTRACTOR'?html`<label>Assign contractor organisation<select id="organisation-${r.id}" name="assignedOrg"><option value="">Select an organisation for approval</option><option value="CTR-01">${ownerName('CTR-01')}</option><option value="CTR-02">${ownerName('CTR-02')}</option></select></label>`:''}
     <label>Review note<textarea id="note-${r.id}" name="note" minlength="5" maxlength="1000" required></textarea></label>
     <label>Your administrator password<input name="password" type="password" autocomplete="current-password" required></label>
     ${s.account?.mfaEnabled?html`<label>Authenticator or recovery code<input name="code" autocomplete="one-time-code" required></label>`:''}
     <button class="primary" type="submit">Save identity decision</button>
    </form></article>`):empty('No identity applications are awaiting review.')}
   <h2>Review history</h2>${reviewed.length?reviewed.map(summary):empty('No identity decisions have been recorded.')}`;
  restoreAdmin();
 }};
}
