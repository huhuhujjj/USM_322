import assert from 'node:assert/strict';
import { isAffectedOnDate, filterNotices } from '../src/domain/notices.js';
import { noticeSeed } from '../src/data/mutiara.js';
import { visibleNotices } from '../src/domain/access.js';
import { ROLES, ROLE_META } from '../src/domain/roles.js';
import { MvpRepository } from '../src/data/mvp-repository.js';
import { createFeedbackMvp } from '../src/modules/feedback-mvp.js';
import { createNotices } from '../src/modules/notices.js';
import { createRoleBar } from '../src/modules/rolebar.js';
import { createGov } from '../src/modules/gov.js';
import { createBus } from '../src/core/bus.js';
import { createStore } from '../src/core/store.js';
import { createMvpActions } from '../src/domain/mvp-actions.js';
import { html } from '../src/ui/view.js';
import { createNav } from '../src/modules/nav.js';

let failed = 0;
let passed = 0;
function test(name, run) {
  try { run(); passed++; console.log('PASS ' + name); }
  catch (error) { failed++; console.error('FAIL ' + name + '\n' + error.stack); }
}

const ids = list => list.map(n => n.id);
const publicRecords = () => visibleNotices(ROLES.RESIDENT, noticeSeed, '');
const dated = (date, records = publicRecords()) => filterNotices(records, [], { affectedOn: date });
const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key)
};
globalThis.location = { hash: '' };
function fixture() {
  storage.clear();
  const repo = new MvpRepository(noticeSeed);
  const store = createStore(createBus(), { ...repo.load(), view: 'notices', selectedNoticeId: null });
  return { repo, store, actions: createMvpActions({ store, repo }) };
}

test('blank date preserves all role-visible records', () => {
  assert.deepEqual(ids(dated('')), ['MN-001', 'MN-002', 'MN-003']);
});
test('start and end boundaries are both inclusive', () => {
  assert.deepEqual(ids(dated('2026-10-20')), ['MN-001']);
  assert.deepEqual(ids(dated('2026-11-07')), ['MN-001', 'MN-002']);
  assert.equal(isAffectedOnDate(noticeSeed[0], '2026-10-19'), false);
  assert.equal(isAffectedOnDate(noticeSeed[0], '2026-11-08'), false);
});
test('overlapping schedules include all matching works', () => {
  assert.deepEqual(ids(dated('2026-10-28')), ['MN-001', 'MN-002']);
  assert.deepEqual(ids(dated('2026-11-03')), ['MN-001', 'MN-002', 'MN-003']);
});
test('dates before and after all public works produce empty results', () => {
  assert.deepEqual(dated('2026-10-01'), []);
  assert.deepEqual(dated('2026-12-31'), []);
});
test('single-day, month/year boundary and leap-day schedules', () => {
  assert.equal(isAffectedOnDate({ startDate: '2026-12-31', endDate: '2027-01-02' }, '2027-01-01'), true);
  assert.equal(isAffectedOnDate({ startDate: '2028-02-28', endDate: '2028-03-01' }, '2028-02-29'), true);
  assert.equal(isAffectedOnDate({ startDate: '2026-10-25', endDate: '2026-10-25' }, '2026-10-25'), true);
});
test('completed works stop at actualEnd; historical dates still match', () => {
  const work = { startDate: '2026-10-20', endDate: '2026-11-07', actualEnd: '2026-10-25', status: 'Completed' };
  assert.equal(isAffectedOnDate(work, '2026-10-25'), true);
  assert.equal(isAffectedOnDate(work, '2026-10-26'), false);
  assert.equal(isAffectedOnDate({ ...work, actualEnd: undefined }, '2026-11-07'), true);
});
test('role visibility still precedes date filtering', () => {
  assert.deepEqual(ids(dated('2026-11-12')), ['MN-002']);
  assert.deepEqual(ids(dated('2026-11-12', visibleNotices(ROLES.CONTRACTOR, noticeSeed, 'CTR-01'))), ['MN-002']);
  assert.deepEqual(ids(dated('2026-11-12', visibleNotices(ROLES.CONTRACTOR, noticeSeed, 'CTR-02'))), ['MN-002', 'MN-004']);
  assert.deepEqual(ids(dated('2026-11-12', visibleNotices(ROLES.GOV, noticeSeed, ''))), ['MN-002', 'MN-004']);
});
test('date, keyword, status and following filters combine with AND', () => {
  const options = { affectedOn: '2026-11-03', query: 'bAyAn', status: 'Published', subscribedOnly: true };
  assert.deepEqual(ids(filterNotices(publicRecords(), ['MN-003'], options)), ['MN-003']);
  assert.deepEqual(filterNotices(publicRecords(), ['MN-001'], options), []);
  assert.deepEqual(filterNotices(publicRecords(), ['MN-003'], { ...options, status: 'Completed' }), []);
  assert.deepEqual(filterNotices(publicRecords(), ['MN-003'], { ...options, affectedOn: '2026-11-06' }), []);
});
test('missing schedule does not match a selected date', () => {
  assert.equal(isAffectedOnDate({}, '2026-11-03'), false);
});
test('filtering does not mutate records or subscription arrays', () => {
  const before = JSON.stringify(noticeSeed);
  const subscriptions = Object.freeze(['MN-001']);
  filterNotices(Object.freeze([...noticeSeed]), subscriptions, { affectedOn: '2026-11-03', subscribedOnly: true });
  assert.equal(JSON.stringify(noticeSeed), before);
});
test('Community User label and audience preserve the stored role identifier', () => {
  assert.equal(ROLES.RESIDENT, 'RESIDENT');
  assert.equal(ROLE_META.RESIDENT.label, 'Community User');
  assert.equal(ROLE_META.RESIDENT.en, 'Community User');
  for (const audience of ['residents', 'businesses', 'commuters', 'pedestrians']) assert.ok(ROLE_META.RESIDENT.scope.includes(audience));
  const { repo, store } = fixture();
  repo.save({ ...store.get(), role: 'RESIDENT', entered: true, subscriptions: ['MN-001'] });
  const loaded = repo.load();
  assert.equal(loaded.role, 'RESIDENT');
  assert.deepEqual(loaded.subscriptions, ['MN-001']);
});
test('Community User role bar does not duplicate its label', () => {
  const { store } = fixture();
  const host = {};
  createRoleBar({ store, slots: { rolebar: host } }).render();
  assert.equal((host.innerHTML.match(/Community User/g) || []).length, 1);
});
test('both public and authority feedback screens explain shared browser-local records', () => {
  const { store } = fixture();
  for (const role of [ROLES.RESIDENT, ROLES.GOV]) {
    store.set({ role });
    const host = {};
    createFeedbackMvp({ store, slots: { feedback: host } }).render();
    assert.ok(host.innerHTML.includes('Shared demo feedback records:'));
    assert.ok(host.innerHTML.includes('not a private list of your own feedback'));
    assert.ok(host.innerHTML.includes('not synchronized across browsers or devices'));
    assert.ok(host.innerHTML.includes('Shared Demo Feedback'));
    assert.equal(host.innerHTML.includes('Urban Resident'), false);
  }
});
test('authority audit displays legacy public-role codes as Community User', () => {
  const { store } = fixture();
  store.set({ role: ROLES.GOV, auditLog: [{ role: 'RESIDENT', actor: 'RESIDENT', action: 'Switch Role', target: 'RESIDENT', detail: 'Entered as RESIDENT', at: Date.now() }] });
  const host = {};
  createGov({ store, slots: { approvals: host } }).render();
  assert.equal(host.innerHTML.includes('RESIDENT'), false);
  assert.equal((host.innerHTML.match(/Community User/g) || []).length, 4);
});
test('notices render an accessible date control and public role name', () => {
  const { store } = fixture();
  const host = {};
  createNotices({ store, slots: { notices: host } }).render();
  assert.ok(host.innerHTML.includes('id="noticeDateFilter" type="date" aria-describedby="noticeDateHelp"'));
  assert.ok(host.innerHTML.includes('Community User'));
  assert.equal(host.innerHTML.includes('· RESIDENT'), false);
});
test('public declaration/review permissions and contractor approval workflow remain intact', () => {
  const { store, actions } = fixture();
  const input = { title: 'Regression works', area: 'Jelutong corridor (demo area)', startDate: '2026-10-20', endDate: '2026-11-07', impact: 'Temporary traffic changes.', pdfReport: { name: 'report.pdf', sizeKb: 10 } };
  assert.equal(actions.declareWork(input).ok, false);
  actions.enterAs(ROLES.CONTRACTOR, 'CTR-01');
  const result = actions.declareWork(input);
  assert.equal(result.ok, true);
  assert.equal(result.item.status, 'Pending');
  assert.equal(visibleNotices(ROLES.RESIDENT, store.get().notices, '').some(n => n.id === result.item.id), false);
  actions.enterAs(ROLES.GOV);
  assert.equal(actions.reviewDeclaration(result.item.id, true, '').ok, true);
  assert.equal(result.item.status, 'Published');
});
test('feedback remains shared through role changes and saves authority replies', () => {
  const { actions, store, repo } = fixture();
  const result = actions.submitFeedback({ type: 'Traffic', location: 'Test corridor', message: 'Please clarify the diversion signs.' });
  assert.equal(result.ok, true);
  actions.enterAs(ROLES.GOV);
  assert.ok(store.get().feedbacks.some(f => f.id === result.item.id));
  assert.equal(actions.updateFeedbackStatus(result.item.id, 'Under Review', 'Team notified.').ok, true);
  actions.enterAs(ROLES.RESIDENT);
  assert.equal(repo.load().feedbacks.find(f => f.id === result.item.id).reply, 'Team notified.');
});

test('unknown roles cannot change the active role or audit log', () => {
  const { actions, store } = fixture();
  const before = JSON.stringify(store.get());
  for (const role of ['UNKNOWN', '__proto__', 'constructor', '']) {
    assert.equal(actions.enterAs(role).ok, false);
    assert.equal(JSON.stringify(store.get()), before);
  }
});

test('unknown contractor organisations are rejected before changing state', () => {
  const { actions, store } = fixture();
  const before = JSON.stringify(store.get());
  assert.equal(actions.enterAs(ROLES.CONTRACTOR, 'CTR-UNKNOWN').ok, false);
  assert.equal(JSON.stringify(store.get()), before);
  assert.equal(actions.enterAs(ROLES.CONTRACTOR, 'CTR-02').ok, true);
  assert.equal(store.get().actorId, 'CTR-02');
});

test('declarations store PDF metadata without retaining file contents', () => {
  const { actions, repo } = fixture();
  actions.enterAs(ROLES.CONTRACTOR, 'CTR-01');
  const result = actions.declareWork({
    title: 'Metadata check', area: 'Jelutong corridor (demo area)',
    startDate: '2026-10-28', endDate: '2026-11-07', impact: 'Temporary lane narrowing.',
    pdfReport: { name: 'permit.pdf', sizeKb: 12, dataUrl: 'data:application/pdf;base64,discard' }
  });
  assert.equal(result.ok, true);
  assert.deepEqual(repo.load().notices.find(n => n.id === result.item.id).pdfReport, { name: 'permit.pdf', sizeKb: 12 });
});

test('shared templates escape text and attributes while retaining nested markup', () => {
  const text = '"><img src=x onerror=alert(1)>';
  const result = html`<p title="${text}">${[html`<b>${'&'}</b>`, text]}</p>`;
  assert.equal(result.includes('<img'), false);
  assert.ok(result.includes('&quot;&gt;&lt;img'));
  assert.ok(result.includes('<b>&amp;</b>'));
});

test('notice and feedback views keep untrusted record content as text', () => {
  const { store } = fixture();
  const text = '<img src=x onerror=alert(1)>';
  store.update(s => { s.notices[0].title = text; s.feedbacks[0].message = text; });
  for (const [create, slot] of [[createNotices, 'notices'], [createFeedbackMvp, 'feedback']]) {
    const host = {};
    create({ store, slots: { [slot]: host } }).render();
    assert.equal(host.innerHTML.includes('<img'), false);
    assert.ok(host.innerHTML.includes('&lt;img'));
  }
});

test('navigation retains a correctly quoted current-page attribute', () => {
  const { store } = fixture(), host = {};
  createNav({ store, slots: { nav: host } }).render();
  assert.ok(host.innerHTML.includes('data-view="notices" aria-current="page"'));
  assert.equal(host.innerHTML.includes('aria-current=&quot;'), false);
});

console.log('\nFunctional checks: ' + passed + ' passed, ' + failed + ' failed.');
process.exitCode = failed ? 1 : 0;
