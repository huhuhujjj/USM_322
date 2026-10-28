import { bindClick } from '../ui/dom.js';
import { html, ownerName } from '../ui/view.js';
import { ROLE_META, ROLES } from '../domain/roles.js';
export function createRoleBar(ctx) {
  const host = ctx.slots.rolebar;
  return {
    mount() { bindClick(host, '[data-switch]', event => { event.preventDefault(); ctx.actions.navigate('entry'); }); },
    render() {
      const s = ctx.store.get(), meta = ROLE_META[s.role] || ROLE_META.RESIDENT;
      host.hidden = s.view === 'entry';
      host.innerHTML = html`<span class="role-chip ${s.role.toLowerCase()}">${meta.label}</span>
        ${s.role === ROLES.CONTRACTOR ? html`<span class="role-org">${ownerName(s.actorId)}</span>` : ''}
        <a class="role-switch" href="#entry" data-switch="true">Switch Role</a>`;
    }
  };
}
