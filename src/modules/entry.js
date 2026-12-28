import { bindSubmit, bindClick, preserveFormValues } from '../ui/dom.js';
import { html, heading } from '../ui/view.js';
import { ROLE_META, ROLES } from '../domain/roles.js';
import { defaultViewFor } from '../domain/access.js';
export function createEntry(ctx) {
 const host=ctx.slots.entry;
 let mode='portals',error='',busy=false,selectedRole='',username='',challenge='',linkToken='',lastHash='',mail=[],mailReturn='register';
 const roleName=role=>role==='STAFF'?'Staff / Committee':ROLE_META[role]?.label||'';
 function change(next){
  if(next==='mailbox')mailReturn=mode;
  mode=next;error='';challenge='';
  if(next==='portals'){linkToken='';selectedRole='';username='';}
  const hash=next==='portals'?'#entry':next==='login'?(selectedRole==='ADMIN'?'#admin':'#signin?portal='+selectedRole):'#'+next;
  if(location.hash!==hash)history.pushState(null,'',hash);
  lastHash=hash;ctx.store.set({});host.querySelector('h1')?.focus({preventScroll:true});window.scrollTo(0,0);
 }
 function syncLink(){
  if(location.hash===lastHash)return;lastHash=location.hash;
  const [route,query='']=location.hash.slice(1).split('?');
  if(['verify-email','reset-password'].includes(route)){mode=route;linkToken=new URLSearchParams(query).get('token')||'';}
  else if(route==='admin'){mode='login';selectedRole='ADMIN';username='';}
  else if(route==='signin'){
   const portal=new URLSearchParams(query).get('portal');
   selectedRole=['RESIDENT','CONTRACTOR','GOV','STAFF'].includes(portal)?portal:'';
   mode=selectedRole?'login':'portals';username='';error='';
  }
  else if(['register','forgot-password','resend-verification','mailbox'].includes(route))mode=route;
  else if(route==='entry'||!route){mode='portals';selectedRole='';username='';error='';}
 }
 async function readMailbox(){const r=await ctx.api.request('dev/mailbox');mail=r.messages||[];if(!r.messages)error=r.msg||'Local test mailbox unavailable.';ctx.store.set({});}
 function finish(r){busy=false;error=r.msg||'';if(r.state?.entered){const staff=selectedRole==='STAFF';mode='portals';selectedRole='';username='';challenge='';ctx.actions.navigate(staff?'eventstaff':r.state.role==='RESIDENT'&&r.state.account?.requestedRole!=='RESIDENT'?'identity':defaultViewFor(r.state.role));}else {ctx.store.set({});if(!r.ok)host.querySelector('[role="status"]')?.focus({preventScroll:true});}}
 const val=id=>host.querySelector('#'+id)?.value||'';
 return {mount(){
  syncLink();window.addEventListener('hashchange',()=>{syncLink();});
  bindClick(host,'[data-portal]',(event,el)=>{event.preventDefault();if(busy)return;selectedRole=el.dataset.portal;username='';change('login');});
  bindClick(host,'[data-mode]',async(event,el)=>{if(busy)return;change(el.dataset.mode);if(mode==='mailbox')await readMailbox();});
  bindClick(host,'[data-public]',event=>{event.preventDefault();ctx.actions.navigate('public');});
  bindClick(host,'[data-mail-back]',()=>change(mailReturn));
  bindClick(host,'[data-toggle-password]',(event,el)=>{const input=host.querySelector('#password');const show=input.type==='password';input.type=show?'text':'password';el.textContent=show?'Hide':'Show';el.setAttribute('aria-pressed',String(show));});
  bindClick(host,'[data-mail-refresh]',readMailbox);
  bindSubmit(host,'[data-auth-form]',async()=>{
   if(busy)return;
   const current=mode;let path,data;
   if(current==='login'){username=val('username');path='login';data={username,password:val('password'),portal:selectedRole};}
   else if(current==='mfa'){path='mfa/login';data={challenge,code:val('code')};}
   else if(current==='register'){path='register';data={username:val('newUsername'),email:val('email'),password:val('newPassword'),requestedRole:val('requestedRole'),notifications:host.querySelector('#newNotifications')?.checked===true};}
   else if(current==='forgot-password'||current==='resend-verification'){path=current;data={email:val('email')};}
   else if(current==='verify-email'){path=current;data={token:linkToken};}
   else if(current==='reset-password'){path=current;data={token:linkToken,password:val('newPassword'),code:val('code')};}
   else return;
   busy=true;error='';ctx.store.set({});const r=await ctx.api.request(path,data);
   if(r.mfaRequired){challenge=r.challenge;mode='mfa';busy=false;ctx.store.set({});return;}
   if(r.ok&&current==='verify-email'){linkToken='';history.replaceState(null,'','#entry');lastHash='#entry';mode='portals';}
   if(r.ok&&current==='reset-password'){linkToken='';history.replaceState(null,'','#entry');lastHash='#entry';mode='portals';}
   if(r.ok&&current==='register'&&r.requiresEmailVerification!==false)r.msg+=' After verification, sign in through Community User to submit proof for any requested project role.';
   if(r.ok&&current==='register'&&r.requiresEmailVerification===false){username=data.username;selectedRole='RESIDENT';change('login');finish(r);return;}
   finish(r);
  });
 },render(){
  syncLink();
  const restore=mode==='register'?preserveFormValues(host):()=>{};
  const disabled=busy?html` disabled`:'';
  const services=ctx.store.get().services||{};
  const canRegister=services.registration===true,canEmail=services.emailDelivery??(services.registration===true&&!services.demoSignup),demoSignup=services.demoSignup===true;
  const email=html`<label>Email address<input id="email" type="email" autocomplete="email" maxlength="254" required></label>`;
  const password=html`<label>New password (12–200 characters)<input id="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="200" required></label>`;
  const back=html`<button type="button" class="text-button entry-back" data-mode="portals"${disabled}>Back to portals</button>`;
  const feedback=error?html`<p class="form-message" role="status" tabindex="-1">${error}</p>`:'';
  let content='';
  if(mode==='portals')content=html`${heading('Choose your portal','One place for community updates, project activities and team work.')}<div class="entry-grid">${[
   [ROLES.RESIDENT,'Community User','Follow construction updates, share feedback and register for events.','Community sign in'],
   [ROLES.CONTRACTOR,'LRT Project Contractor','Submit project works. Appointed event leads manage activities and teams.','Contractor sign in'],
   [ROLES.GOV,'Government Authority','Review project submissions, approve events and export activity reports.','Authority sign in'],
   ['STAFF','Staff / Committee','Accept event invitations, complete assigned tasks and support check-in.','Staff / Committee sign in']
  ].map(([role,title,description,label])=>html`<article class="entry-card"><h2>${title}</h2><p class="entry-scope">${description}</p><a class="button primary" href="#signin?portal=${role}" data-portal="${role}">${label}</a></article>`)}</div><div class="entry-support">${canRegister?html`<p>New here? <button class="text-button" data-mode="register">Create an account</button></p>`:html`<p>Use your assigned account to sign in.</p>`}<p>Staff and committee members use their existing account and an event invitation.</p></div>`;
  else if(mode==='login')content=html`${back}${heading(selectedRole==='ADMIN'?'Administrator sign in':roleName(selectedRole)+' sign in',selectedRole==='STAFF'?'Use your existing community or contractor account. Your event invitation controls workspace access.':selectedRole==='ADMIN'?'Use your system administration account.':'Sign in with the account registered for this portal.')}${feedback}<form class="card form-card" data-auth-form><label for="username">Username<input id="username" name="username" value="${username}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" required></label><label for="password">Password</label><div class="password-field"><input id="password" name="password" type="password" autocomplete="current-password" maxlength="200" required><button class="text-button" type="button" data-toggle-password aria-controls="password" aria-pressed="false">Show</button></div><button class="primary" type="submit"${disabled}>${busy?'Signing in…':'Sign in'}</button></form>${canEmail?html`<div class="auth-help"><button class="text-button" data-mode="forgot-password">Forgot password?</button><button class="text-button" data-mode="resend-verification">Resend verification email</button></div>`:html`<p class="auth-register">Need account access? Contact your project administrator.</p>`}${canRegister&&selectedRole!=='ADMIN'?html`<p class="auth-register">Need an account? <button class="text-button" data-mode="register">Create one</button></p>`:''}`;
  else if(mode==='mfa')content=html`${back}${heading('Two-step verification','Enter your authenticator code or an unused recovery code.')}<form class="card form-card" data-auth-form><label>Authenticator or recovery code<input id="code" autocomplete="one-time-code" required maxlength="24"></label><button class="primary" type="submit"${disabled}>Verify and sign in</button></form>`;
  else if((mode==='register'&&!canRegister||['forgot-password','resend-verification'].includes(mode)&&!canEmail))content=html`${back}${heading('Account assistance','Email delivery is not enabled for this demonstration. Contact your project administrator for an account or help signing in.')}`;
  else if(mode==='register')content=html`${back}${heading('Create an account',demoSignup?'Create a username and password to join this demonstration. Project roles require proof and administrator approval.':'Verify your email first. Project roles require proof and administrator approval.')}<form class="card form-card" data-auth-form><label>Username<input id="newUsername" autocomplete="username" pattern="[A-Za-z0-9_-]{3,40}" maxlength="40" minlength="3" required></label>${demoSignup?'':email}${password}<label>Requested identity<select id="requestedRole"><option value="RESIDENT">Community User</option><option value="CONTRACTOR">LRT Project Contractor — approval required</option><option value="GOV">Government Authority — approval required</option></select></label><p>Until approved, sign in through Community User. Then open Identity application to upload an authorization PDF. Staff and committee access comes from an activity invitation.</p>${demoSignup?html`<p class="muted">No email is collected. Email verification and email password recovery are unavailable for this demo account.</p>`:html`<label class="inline-check"><input id="newNotifications" type="checkbox">Email me about my submissions, feedback and followed work</label>`}<button class="primary" type="submit"${disabled}>${demoSignup?'Create account':'Register and verify email'}</button></form>`;
  else if(mode==='forgot-password'||mode==='resend-verification')content=html`${back}${heading(mode==='forgot-password'?'Reset your password':'Verify your email','Request a one-use link for your account.')}<form class="card form-card" data-auth-form>${email}<button class="primary" type="submit"${disabled}>Send link</button></form>`;
  else if(mode==='verify-email')content=html`${back}${heading('Verify your email','Confirm this email address to activate your account.')}<form class="card form-card" data-auth-form><button class="primary" type="submit"${disabled}>Confirm email address</button></form>`;
  else if(mode==='reset-password')content=html`${back}${heading('Set a new password','This link expires after 30 minutes and can be used once.')}<form class="card form-card" data-auth-form>${password}<label>Authenticator or recovery code (required if MFA is enabled)<input id="code" autocomplete="one-time-code" maxlength="24"></label><button class="primary" type="submit"${disabled}>Change password</button></form>`;
  else if(mode==='mailbox')content=html`${back}${heading('Local test mailbox','Development only. These messages are not delivered to external email inboxes.')}<p><button class="primary" data-mail-refresh>Refresh mailbox</button></p>${mail.map(item=>html`<article class="card"><h2>${item.subject}</h2><p>To: ${item.recipient} · ${item.status}</p><p class="mail-body">${item.body}</p>${(item.body.match(/https?:\/\/[^\s]+/g)||[]).filter(url=>url.startsWith(location.origin+'/')).map(url=>html`<p><a href="${url}">Open verification or reset link</a></p>`)}</article>`)}`;
  host.className=mode==='portals'?'entry-page':'entry-page auth-page';
  host.innerHTML=html`${content}${mode!=='login'?feedback:''}${mode==='portals'||mode==='login'&&selectedRole!=='ADMIN'?html`<div class="public-entry"><div><h2>Just looking around?</h2><p>Explore public events and construction notices. No account needed.</p></div><a class="button ghost" href="#public" data-public>Browse public updates</a></div>`:''}${mode==='portals'?html`<p class="entry-admin"><a href="#admin">System administrator sign in</a></p>`:''}${ctx.store.get().services?.localTestMail&&['register','forgot-password','resend-verification'].includes(mode)?html`<details class="mail-help"><summary>Email delivery for this demo</summary><p>Messages are available in the local test mailbox; no external email is sent.</p><button class="text-button" data-mode="mailbox">Open local test mailbox</button></details>`:''}${mode==='mailbox'?html`<button class="text-button" data-mail-back>Back to previous step</button>`:''}`;
  host.querySelector('h1')?.setAttribute('tabindex','-1');
  restore();
 }};
}
