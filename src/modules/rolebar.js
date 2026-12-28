import { bindClick } from '../ui/dom.js';
import { html, ownerName } from '../ui/view.js';
import { ROLE_META, ROLES } from '../domain/roles.js';
export function createRoleBar(ctx) {
  const host = ctx.slots.rolebar;
  return {
    mount() { bindClick(host, '[data-back-entry]', event => { event.preventDefault(); ctx.actions.navigate('entry'); }); bindClick(host, '[data-refresh]', async () => { await ctx.api.request('refresh',{}); }); bindClick(host, '[data-switch]', async event => { event.preventDefault(); const result=await ctx.api.request('logout',{}); if (result.ok) ctx.actions.navigate('entry'); }); },
    render() {
      const s = ctx.store.get(), meta = ROLE_META[s.role] || ROLE_META.RESIDENT;
      host.hidden = s.view === 'entry';
      if (!s.entered) {
        host.innerHTML = html`<span>Browsing public updates · No sign-in required</span><a class="role-switch" href="#entry" data-back-entry="true">Back to portals</a>`;
        return;
      }
      host.innerHTML = html`<span class="role-chip ${s.role.toLowerCase()}">${meta.label}</span>
        ${s.role === ROLES.CONTRACTOR ? html`<span class="role-org">${ownerName(s.actorId)}</span>` : ''}
        <button type="button" class="ghost" data-refresh>Refresh records</button> <a class="role-switch" href="#entry" data-switch="true">Sign out</a>`;
    }
  };
}
