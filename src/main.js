import { createBus, EVENTS } from './core/bus.js';
import { createStore } from './core/store.js';
import { renderLayout } from './ui/layout.js';
import { noticeSeed } from './data/mutiara.js';
import { MvpRepository } from './data/mvp-repository.js';
import { createMvpActions } from './domain/mvp-actions.js';
import { canOpenView, defaultViewFor } from './domain/access.js';
import { createRoleBar } from './modules/rolebar.js';
import { createNav } from './modules/nav.js';
import { createEntry } from './modules/entry.js';
import { createHome } from './modules/home.js';
import { createNotices } from './modules/notices.js';
import { createTraffic } from './modules/traffic.js?v=traffic-layout-20261031';
import { createFeedbackMvp } from './modules/feedback-mvp.js';
import { createContractor } from './modules/contractor.js';
import { createGov } from './modules/gov.js';

const VIEWS = ['entry', 'home', 'notices', 'traffic', 'feedback', 'workbench', 'approvals'];
function hashView() {
  const view = location.hash.slice(1);
  return VIEWS.includes(view) ? view : '';
}

function bootstrap() {
  const bus = createBus();
  const repo = new MvpRepository(noticeSeed);
  const saved = repo.load();
  // The URL chooses the initial screen; render() still checks role access.
  const initial = hashView() || (saved.entered ? defaultViewFor(saved.role) : 'entry');
  const store = createStore(bus, { ...saved, view: initial, selectedNoticeId: null });
  const actions = createMvpActions({ store, repo });
  const slots = renderLayout(document.getElementById('app'));
  const ctx = { store, actions, slots };

  const modules = [
    createRoleBar(ctx),
    createNav(ctx),
    createEntry(ctx),
    createHome(ctx),
    createNotices(ctx),
    createTraffic(ctx),
    createFeedbackMvp(ctx),
    createContractor(ctx),
    createGov(ctx)
  ];
  modules.forEach(module => module.mount());

  function render() {
    const state = store.get();
    const view = canOpenView(state.role, state.view) ? state.view : 'entry';
    VIEWS.forEach(id => {
      slots[id].hidden = view !== id;
    });
    modules.forEach(module => module.render());
  }
  bus.on(EVENTS.STATE_CHANGED, render);
  render();

  window.addEventListener('hashchange', () => {
    const next = hashView();
    if (next) actions.navigate(next);
  });
  window.addEventListener('beforeunload', () => modules.forEach(m => m.destroy && m.destroy()));
}

bootstrap();
