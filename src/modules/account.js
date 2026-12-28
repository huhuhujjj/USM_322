import { bindClick, bindSubmit } from '../ui/dom.js';
import { html, heading, panel } from '../ui/view.js';
export function createAccount(ctx){
 const host=ctx.slots.account;let message='',error=false,setup=null,codes=[],scope='';
 const val=id=>host.querySelector('#'+id)?.value||'';
 function show(result){message=result.msg||'Request failed.';error=!result.ok;ctx.store.set({});}
 return {mount(){
  bindSubmit(host,'[data-email-form]',async()=>show(await ctx.api.request('account/email',{email:val('accountEmail'),password:val('emailPassword'),code:val('emailCode')})));
  bindSubmit(host,'[data-mfa-setup]',async()=>{const r=await ctx.api.request('mfa/setup',{password:val('setupPassword')});if(r.ok)setup=r;show(r);});
  bindSubmit(host,'[data-mfa-enable]',async()=>{const r=await ctx.api.request('mfa/enable',{code:val('enableCode')});if(r.ok){setup=null;codes=r.codes;}show(r);});
  bindSubmit(host,'[data-mfa-disable]',async()=>{const r=await ctx.api.request('mfa/disable',{password:val('disablePassword'),code:val('disableCode')});if(r.ok){setup=null;codes=[];}show(r);});
  bindSubmit(host,'[data-notifications]',async()=>show(await ctx.api.request('account/preferences',{notifications:host.querySelector('#notifyEmail').checked})));
  bindClick(host,'[data-dismiss-codes]',()=>{codes=[];ctx.store.set({});});
 },render(){
  const s=ctx.store.get(),next=s.username||'';if(next!==scope||s.view!=='account'){setup=null;codes=[];message='';}scope=next;
  const a=s.account||{};
  const codeField=id=>a.mfaEnabled?html`<label>Authenticator or recovery code<input id="${id}" autocomplete="one-time-code" required></label>`:'';
  host.innerHTML=html`${heading('Account & Security','Manage your verified email, notifications and two-step verification.')}
   ${message?html`<p class="form-message ${error?'error':'ok'}" role="status">${message}</p>`:''}
   ${s.services?.localTestMail?html`<p class="demo-note">Email uses a local test mailbox. Messages are not delivered to external inboxes. <a href="#mailbox">Open local test mailbox</a></p>`:''}
   ${panel('Email address',html`<p>Verified email: ${a.email||'Not configured'}</p>${a.pendingEmail?html`<p>Awaiting verification: ${a.pendingEmail}</p>`:''}<form class="form-card" data-email-form><label>Email address<input id="accountEmail" type="email" value="${a.email||''}" autocomplete="email" required maxlength="254"></label><label>Current password<input id="emailPassword" type="password" autocomplete="current-password" required></label>${codeField('emailCode')}<button class="primary" type="submit">Send verification link</button></form>`)}
   ${panel('Email notifications',html`<form data-notifications><label class="inline-check"><input id="notifyEmail" type="checkbox"${a.notifications?' checked':''}>Email me when my submissions, followed work or feedback change</label><p>A verified email address is required. Notifications contain a reference and sign-in link.</p><button type="submit">Save notification preference</button></form>`)}
   ${panel('Authenticator verification',a.mfaEnabled?html`<p>MFA is enabled. Sign-in requires your password and an authenticator or one-use recovery code.</p><form class="form-card" data-mfa-disable><label>Current password<input id="disablePassword" type="password" autocomplete="current-password" required></label><label>Authenticator or recovery code<input id="disableCode" autocomplete="one-time-code" required></label><button class="danger" type="submit">Disable MFA</button></form>`:setup?html`<p>Scan this QR code with your authenticator app.</p><img class="mfa-qr" src="${setup.qr}" alt="Authenticator setup QR code" width="220" height="220"><p>Manual setup key: <code class="secret-key">${setup.secret}</code></p><form class="form-card" data-mfa-enable><label>Six-digit authenticator code<input id="enableCode" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" required></label><button class="primary" type="submit">Confirm and enable MFA</button></form>`:html`<p>Use a six-digit code from an authenticator app. Recovery codes are provided after setup.</p><form class="form-card" data-mfa-setup><label>Current password<input id="setupPassword" type="password" autocomplete="current-password" required></label><button class="primary" type="submit">Set up MFA</button></form>`)}
   ${codes.length?panel('Save your recovery codes',html`<p>These codes are shown once. Store them privately. Each code works only once.</p><ul>${codes.map(code=>html`<li><code>${code}</code></li>`)}</ul><button type="button" data-dismiss-codes>I saved the codes</button>`):''}`;
 }};
}
