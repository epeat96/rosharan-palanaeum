import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './helpers/workflow-harness';

const nodes = (node: any): any[] => Array.isArray(node) ? node.flatMap(nodes) : node?.props ? [node, ...nodes(node.props.children)] : [];
const contains = (panel: any, predicate: (node: any) => boolean) => nodes(panel.children).some(predicate);

test('manual dates are advanced, while the active fallback range and War ID stay visible', async () => {
  const h=harness();await h.flush();
  const source=h.find('details',n=>n.props.id==='war-source-advanced');
  assert.ok(!source.open);
  assert.ok(contains(source,n=>n.type==='input'&&n.props.type==='date'));
  assert.ok(!contains(source,n=>n.props.id==='war-controls-war-id'));
  assert.match(h.find('p',n=>n.props.id==='war-active-source').children,/TCT/);
  h.input('war-controls-war-id','46631');
  assert.match(h.find('p',n=>n.props.id==='war-active-source').children,/War 46631/);
});

test('saved reports are directly reachable and open by default for read-only members', async () => {
  const h=harness({canManage:false});await h.flush();
  assert.equal(h.find('details',n=>n.props.id==='war-report-history').open,true);
  await h.click('A');assert.match(h.text(),/Report: A/);
  assert.doesNotMatch(h.text(),/Attack and revive details|Danger zone|Update report/);
  assert.ok(h.find('a',n=>n.props.href?.includes('war/accolades?reportId=A')).className.includes('war-accolades-action'));
});

test('report tools and cleanup are advanced while report navigation and save stay visible', async () => {
  const h=harness();await h.flush();await h.click('View report');
  const advanced=h.find('details',n=>n.props.id==='war-report-advanced');
  assert.ok(!advanced.open);
  assert.ok(contains(advanced,n=>n.type==='button'&&n.props.children==='Attack and revive details'));
  const navigation=h.find('nav',n=>n.props['aria-label']==='Report sections');
  for(const target of ['overview','members','payouts','revives'])assert.ok(contains(navigation,n=>n.props.href===`#war-report-${target}`),target);
  assert.ok(!contains(advanced,n=>n.props.placeholder==='Report Name...'));
  assert.ok(!h.find('details',n=>n.props.id==='war-data-tools').open);
});

test('explicit successful loads navigate once, failure and background verification never scroll', async () => {
  const h=harness();await h.flush();assert.deepEqual(h.navigations,[]);
  await h.click('A');assert.deepEqual(h.navigations,['war-report-overview']);
  h.focus();await h.flush();assert.deepEqual(h.navigations,['war-report-overview']);
  h.failSaved(true);await h.click('B');assert.deepEqual(h.navigations,['war-report-overview']);
  h.failSaved(false);await h.click('B');assert.deepEqual(h.navigations,['war-report-overview','war-report-overview']);
});

test('section navigation does not discard an edited payout draft', async () => {
  const h=harness();h.draft();await h.flush();await h.click('A');h.budget('1000');
  const nav=h.find('a',n=>n.props.href==='#war-report-members');let prevented=false;
  nav.onClick({preventDefault(){prevented=true;}});await h.flush();
  assert.equal(prevented,true);assert.equal(h.find('input',n=>n.props.placeholder==='0').value,'1,000');
  assert.equal(h.navigations.at(-1),'war-report-members');
});

test('deep links and save reconciliation do not add automatic scroll requests', async () => {
  const deep=harness({search:'?reportId=A'});await deep.flush();
  assert.match(deep.text(),/Report: A/);assert.deepEqual(deep.navigations,[]);
  const h=harness();await h.flush();await h.click('View report');h.name('Saved operation');
  const before=[...h.navigations];await h.click('Save report');
  assert.match(h.text(),/Report: A/);assert.deepEqual(h.navigations,before);
});
