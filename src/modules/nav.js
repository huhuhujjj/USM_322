import { bindClick } from '../ui/dom.js';
import { html } from '../ui/view.js';
import { viewsFor } from '../domain/access.js';
import { ROLES } from '../domain/roles.js';
const LABELS = { home: 'Home', notices: 'Construction Notices', traffic: 'Traffic & Map', feedback: 'Community Feedback', workbench: 'Contractor Workbench', approvals: 'Authority Approvals' };
export function createNav(ctx) {
  const host = ctx.slots.nav;
  return {
    mount() { bindClick(host, '[data-view]', (event, el) => { event.preventDefault(); ctx.actions.navigate(el.dataset.view); }); },
    render() {
      const s = ctx.store.get();
      host.hidden = s.view === 'entry';
      host.innerHTML = html`${viewsFor(s.role).map(id => html`<a href="#${id}" data-view="${id}"${s.view === id ? html` aria-current="page"` : ''}>${id === 'feedback' && s.role === ROLES.GOV ? 'Feedback Handling' : LABELS[id]}</a>`)}`;
    }
  };
}
