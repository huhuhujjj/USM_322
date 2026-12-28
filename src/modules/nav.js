import { bindClick } from '../ui/dom.js';
import { html } from '../ui/view.js';
import { viewsFor } from '../domain/access.js';
import { ROLES } from '../domain/roles.js';
const LABELS = { home: 'Home', notices: 'Construction Notices', traffic: 'Traffic & Map', feedback: 'Community Feedback', workbench: 'Contractor Workbench', approvals: 'Authority Approvals', account:'Account & Security',identity:'Identity application',identities:'Identity reviews',events:'Project events',eventmanage:'Event management',eventstaff:'Staff / Committee' };
export function createNav(ctx) {
  const host = ctx.slots.nav;
  const shortcut = ctx.slots.quickportal;
  return {
    mount() {
      bindClick(host, '[data-view]', (event, el) => { event.preventDefault(); ctx.actions.navigate(el.dataset.view); });
      if(shortcut)bindClick(shortcut,'[data-switch-portal]',async()=>{
        const result=await ctx.api.request('logout',{});
        if(result.ok)ctx.actions.navigate('entry');
      });
    },
    render() {
      const s = ctx.store.get();
      if(shortcut)shortcut.innerHTML=s.entered
        ?html`<button class="ghost" type="button" data-switch-portal>Switch portal</button>`
        :html`<a class="button ghost" href="#signin?portal=RESIDENT">Community User</a>`;
      host.hidden = s.view === 'entry';
      if(!s.entered){
        host.innerHTML=html`${[['public','Public overview'],['events','Project events'],['notices','Construction notices'],['traffic','Traffic & map'],['entry','Sign in']].map(([id,label])=>html`<a href="#${id}" data-view="${id}"${s.view===id?html` aria-current="page"`:''}>${label}</a>`)}`;
        return;
      }
      host.innerHTML = html`${viewsFor(s.role).filter(id=>id!=='home').map(id => html`<a href="#${id}" data-view="${id}"${s.view === id ? html` aria-current="page"` : ''}>${id === 'feedback' && s.role === ROLES.GOV ? 'Feedback Handling' : LABELS[id]}</a>`)}`;
    }
  };
}
