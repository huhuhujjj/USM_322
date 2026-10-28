import { bindClick } from '../ui/dom.js';
import { html, heading, options } from '../ui/view.js';
import { ROLE_META, ROLES } from '../domain/roles.js';
import { CONTRACTORS } from '../data/mutiara.js';
export function createEntry(ctx) {
  const host = ctx.slots.entry;
  function roleCard(role) {
    const meta = ROLE_META[role];
    return html`<article class="entry-card${meta.isDefault ? ' is-default' : ''}">
      <h2>${meta.label}</h2><p class="entry-scope">${meta.scope}</p>
      ${role === ROLES.CONTRACTOR ? html`<label class="entry-picker">Contractor Organisation<select data-contractor>${options(CONTRACTORS.map(c => [c.id, `${c.id} · ${c.name}`]))}</select></label>` : ''}
      <button class="primary" data-enter="${role}">Enter as ${meta.en}</button></article>`;
  }
  return {
    mount() { bindClick(host, '[data-enter]', (event, el) => ctx.actions.enterAs(el.dataset.enter, el.closest('.entry-card').querySelector('[data-contractor]')?.value || '')); },
    render() {
      host.innerHTML = html`${heading('Choose your role', 'Choose a portal to browse notices, submit work declarations or review requests.')}
        <div class="entry-grid">${[ROLES.RESIDENT, ROLES.CONTRACTOR, ROLES.GOV].map(roleCard)}</div>
        <p class="entry-foot">Roles are selected for demonstration. No sign-in or server authentication is provided.</p>`;
    }
  };
}
