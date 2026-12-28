import { createBus, EVENTS } from './core/bus.js';
import { createStore } from './core/store.js';
import { renderLayout } from './ui/layout.js';
import { noticeSeed } from './data/mutiara.js';
import { createApi } from './core/api.js';

import { canOpenView, defaultViewFor } from './domain/access.js';
import { createRoleBar } from './modules/rolebar.js';
import { createNav } from './modules/nav.js';
import { createAccount } from './modules/account.js';
import { createIdentityViews } from './modules/identity.js';
import { createEventViews } from './modules/events.js';
import { createEntry } from './modules/entry.js?v=88698bd9a9eb';
import { createPublic } from './modules/public.js';
import { createHome } from './modules/home.js';
import { createNotices } from './modules/notices.js';
import { createTraffic } from './modules/traffic.js';
import { createFeedbackMvp } from './modules/feedback-mvp.js';
import { createContractor } from './modules/contractor.js';
import { createGov } from './modules/gov.js';

const VIEWS = ['entry', 'public', 'home', 'notices', 'traffic', 'feedback', 'workbench', 'approvals', 'account', 'identity', 'identities', 'events','eventmanage','eventstaff'];
function hashView() {
  const view = location.hash.slice(1);
  if (['admin','signin','register','forgot-password','resend-verification','mailbox','verify-email','reset-password'].includes(view.split('?')[0])) return 'entry';
  return VIEWS.includes(view) ? view : '';
}

async function bootstrap() {
  const bus = createBus();
  const response = await fetch('/api/state');
  if (!response.ok) throw new Error('Server unavailable');
  const saved = await response.json();
  const initial = hashView() || (saved.entered ? defaultViewFor(saved.role) : 'entry');
  const store = createStore(bus, { ...saved, view: initial, selectedNoticeId: null });
  const api = createApi(store);
  const actions = {
    navigate(view) {
      const s=store.get();
      const target=canOpenView(s.role,view) && (!['account','identity','identities','eventmanage','eventstaff'].includes(view)||s.entered) ? view : 'entry';
      if (location.hash !== '#'+target) location.hash=target;
      store.set({view:target});
    },
    selectNotice(id) { store.set({selectedNoticeId:id}); }
  };
  for (const method of ['submitFeedback','toggleSubscribe','declareWork','submitForReview','submitChangeRequest','reviewDeclaration','reviewChangeRequest','updateFeedbackStatus'])
    actions[method] = async (...args) => api.request('action',{method,args});
  const slots = renderLayout(document.getElementById('app'));
  const ctx = { store, actions, slots, api };

  const modules = [
    createRoleBar(ctx),
    createNav(ctx),
    createEntry(ctx),
    createPublic(ctx),
    createAccount(ctx),
    createIdentityViews(ctx),
    createEventViews(ctx),
    createHome(ctx),
    createNotices(ctx),
    createTraffic(ctx),
    createFeedbackMvp(ctx),
    createContractor(ctx),
    createGov(ctx)
  ];
  modules.forEach(module => module.mount());

  let renderedView='';
  function render() {
    const state = store.get();
    document.querySelector('.brand').setAttribute('href', state.entered ? '#'+defaultViewFor(state.role) : '#entry');
    const view = canOpenView(state.role, state.view) && (!['account','identity','identities','eventmanage','eventstaff'].includes(state.view)||state.entered) ? state.view : 'entry';
    VIEWS.forEach(id => {
      slots[id].hidden = view !== id;
    });
    modules.forEach(module => module.render());
    if(view!==renderedView){
      renderedView=view;
      const title=slots[view].querySelector('h1');
      title?.setAttribute('tabindex','-1');title?.focus({preventScroll:true});
      window.scrollTo(0,0);
    }
  }
  bus.on(EVENTS.STATE_CHANGED, render);
  render();

  window.addEventListener('hashchange', () => {
    const next = hashView();
    if (next==='entry') store.set({view:'entry'});
    else if (next) actions.navigate(next);
    else {
      // Back may restore the initial URL with no fragment. Render its default
      // view without pushing another history entry and trapping the Back button.
      const state = store.get();
      store.set({ view: state.entered ? defaultViewFor(state.role) : 'entry' });
    }
  });
  window.addEventListener('beforeunload', () => modules.forEach(m => m.destroy && m.destroy()));
}

bootstrap().catch(() => { document.getElementById('app').textContent = 'Unable to connect. Start the Mutiara server and reload this page.'; });
