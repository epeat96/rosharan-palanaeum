import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { parse } from 'yaml';

const workflow = file => parse(readFileSync(`.github/workflows/${file}.yml`, 'utf8'));
const release = workflow('release-security');
const uploads = job => job.steps.filter(step => step.uses?.startsWith('actions/upload-artifact@'));
const reports = ['build-metadata.json', 'identity.json', 'provenance.json', 'sbom.cdx.json', 'vulnerabilities.json', 'policy.json'];

// Evaluate the boolean/property/string-expression subset used by this workflow.
// actionlint separately checks real Actions syntax, contexts and expression types.
// Fixtures use typed inputs, as provided by workflow_dispatch's inputs context.
function evaluate(expression, context) {
  return runInNewContext(String(expression).replace(/^\$\{\{\s*|\s*\}\}$/g, ''), {
    ...context, always: () => true, success: () => context.status === 'success',
  });
}
function render(value, context) {
  return value.replace(/\$\{\{(.*?)\}\}/g, (_, expression) => String(evaluate(expression, context)));
}
function context(event, input, target = 'runtime', status = 'success', ref = 'refs/heads/main', runId = 101) {
  return {
    github: { event_name: event, ref, run_id: runId, workflow: 'Release image security', sha: 'a'.repeat(40) },
    inputs: input === undefined ? {} : { include_image_archives: input }, matrix: { target }, status,
  };
}
function enabled(step, ctx) {
  // GitHub implicitly adds success() unless a status-check function is present.
  const condition = step.if ?? 'success()';
  return (/\b(always|success|failure|cancelled)\(/.test(condition) || ctx.status === 'success') && Boolean(evaluate(condition, ctx));
}
function paths(step, ctx) {
  return render(step.with.path, ctx).trim().split('\n').map(path => path.trim());
}

test('manual archive input is a boolean defaulting to false', () => {
  const input = release.on.workflow_dispatch?.inputs?.include_image_archives;
  assert.ok(input, 'manual archive opt-in must exist');
  assert.equal(input.type, 'boolean');
  assert.equal(input.default, false);
});

test('automatic and default/false manual runs select reports only, even on failure', () => {
  for (const target of ['runtime', 'migration']) {
    for (const event of ['pull_request', 'push', 'schedule', 'workflow_dispatch']) {
      for (const input of event === 'workflow_dispatch' ? [undefined, false] : [undefined, false, true]) {
        for (const status of ['success', 'failure']) {
          const ctx = context(event, input, target, status);
          const selected = uploads(release.jobs.images).filter(step => enabled(step, ctx));
          assert.deepEqual(selected.flatMap(step => paths(step, ctx)).sort(), reports.map(file => `release-evidence/${target}/${file}`).sort(), `${event}/${input}/${target}/${status}`);
          assert.equal(selected[0].with['retention-days'], 7);
          assert.equal(selected[0].with['if-no-files-found'], 'error');
        }
      }
    }
  }
});

test('explicit manual true adds only a separate one-day archive for each target', () => {
  for (const target of ['runtime', 'migration']) for (const status of ['success', 'failure']) {
    const ctx = context('workflow_dispatch', true, target, status);
    const selected = uploads(release.jobs.images).filter(step => enabled(step, ctx));
    assert.equal(selected.length, 2);
    const archive = selected.find(step => paths(step, ctx).includes(`release-evidence/${target}/image.tar`));
    assert.ok(archive, 'manual true must upload image.tar');
    assert.deepEqual(paths(archive, ctx), [`release-evidence/${target}/image.tar`]);
    assert.equal(archive.with['retention-days'], 1);
    assert.equal(archive.with['compression-level'], 0);
    assert.equal(archive.with['if-no-files-found'], 'error');
    const names = selected.map(step => render(step.with.name, ctx));
    assert.equal(new Set(names).size, 2, 'report and archive names must not collide');
    assert.ok(names.every(name => name.includes(target) && name.includes(ctx.github.sha)));
  }
});

test('report allowlist excludes archive, cache and future files in synthetic evidence folders', () => {
  const root = mkdtempSync(join(tmpdir(), 'actions-budget-'));
  try {
    for (const target of ['runtime', 'migration']) {
      const folder = `release-evidence/${target}`;
      for (const file of [...reports, 'image.tar', 'future-large.json', 'nested/image.tar', 'cache/scanner.db']) {
        const path = join(root, folder, file);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, file.endsWith('.tar') ? 'synthetic archive' : '{}');
      }
      const collect = path => statSync(path).isDirectory() ? readdirSync(path).flatMap(name => collect(join(path, name))) : [relative(root, path)];
      const ctx = context('push', undefined, target, 'failure');
      const files = uploads(release.jobs.images).filter(step => enabled(step, ctx)).flatMap(step => paths(step, ctx)).flatMap(path => collect(join(root, path)));
      assert.deepEqual(files.sort(), reports.map(file => `${folder}/${file}`).sort());
      // Simulate a policy/scanner failure that only left identity + provenance.
      for (const file of reports.filter(file => !['identity.json', 'provenance.json'].includes(file))) rmSync(join(root, folder, file));
      const partial = uploads(release.jobs.images).filter(step => enabled(step, ctx)).flatMap(step => paths(step, ctx)).filter(path => {
        try { return statSync(join(root, path)).isFile(); } catch { return false; }
      });
      assert.deepEqual(partial.sort(), [`${folder}/identity.json`, `${folder}/provenance.json`]);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('secret scan and build-input reports have explicit small paths and seven-day retention', () => {
  const [secrets] = uploads(release.jobs.secrets);
  assert.equal(uploads(release.jobs.secrets).length, 1);
  assert.ok(enabled(secrets, context('pull_request', undefined, 'runtime', 'failure')));
  assert.equal(secrets.with.path, 'release-evidence/secrets.json');
  assert.equal(secrets.with['retention-days'], 7);
  assert.equal(secrets.with['if-no-files-found'], 'error');
  const [updates] = uploads(workflow('build-input-updates').jobs.propose);
  assert.deepEqual(paths(updates, context('schedule')), ['release-evidence/build-input-update.patch', 'release-evidence/build-input-update.json']);
  assert.equal(updates.with['retention-days'], 7);
});

test('superseded automatic runs share groups only within the same workflow, event and ref', () => {
  assert.ok(release.concurrency, 'release workflow needs safe supersession');
  const group = ctx => render(release.concurrency.group, ctx);
  const contexts = ['pull_request', 'push', 'schedule'].flatMap(event => ['refs/heads/main', 'refs/heads/other'].map(ref => context(event, undefined, 'runtime', 'success', ref)));
  assert.equal(new Set(contexts.map(group)).size, contexts.length);
  for (const ctx of contexts) {
    assert.equal(evaluate(release.concurrency['cancel-in-progress'], ctx), true);
    assert.equal(group(ctx), group({ ...ctx, github: { ...ctx.github, run_id: 202 } }));
    assert.notEqual(group(ctx), group({ ...ctx, github: { ...ctx.github, workflow: 'Other workflow' } }));
  }
  const manual = context('workflow_dispatch', false);
  assert.equal(evaluate(release.concurrency['cancel-in-progress'], manual), false);
  assert.notEqual(group(manual), group(context('workflow_dispatch', true, 'runtime', 'success', manual.github.ref, 202)), 'manual pending runs must also be isolated');
  assert.ok(contexts.every(ctx => group(ctx) !== group(manual)));
});

test('security builds, provenance/scanning, secret checks and existing CI gates remain unconditional', () => {
  assert.deepEqual(release.jobs.images.strategy.matrix.target, ['runtime', 'migration']);
  assert.equal(release.jobs.images.strategy['fail-fast'], false);
  assert.deepEqual(release.permissions, { contents: 'read' });
  for (const job of Object.values(release.jobs)) {
    assert.equal(job.if, undefined, 'report/archive inputs must not gate security jobs');
    assert.equal(job['continue-on-error'], undefined, 'security job failures must remain failures');
    for (const step of job.steps) assert.equal(step['continue-on-error'], undefined);
  }
  for (const event of ['pull_request', 'push', 'schedule', 'workflow_dispatch']) assert.ok(Object.hasOwn(release.on, event));
  for (const event of ['pull_request', 'push']) for (const key of ['paths', 'paths-ignore']) assert.equal(release.on[event]?.[key], undefined);
  const build = release.jobs.images.steps.find(step => step.run === 'node scripts/release-image.mjs');
  assert.ok(build);
  assert.equal(build.if, undefined);
  assert.equal(build['continue-on-error'], undefined);
  assert.equal(build.env.RELEASE_TARGET, '${{ matrix.target }}');
  const smoke = release.jobs.images.steps.find(step => step.run?.includes('tests/deployment/runtime-image.test.mjs'));
  assert.ok(smoke);
  assert.equal(smoke.if, "matrix.target == 'runtime'");
  for (const command of ['node scripts/scan-secrets.mjs', 'SECRET_SCAN_DOCKER=1', 'DEPLOYMENT_RUN_DOCKER_TESTS=1']) {
    const step = release.jobs.secrets.steps.find(step => step.run?.includes(command));
    assert.ok(step, command);
    assert.equal(step.if, undefined);
    assert.equal(step['continue-on-error'], undefined);
  }
  const ci = workflow('ci');
  const verifyRuns = ci.jobs.verify.steps.map(step => step.run);
  for (const command of ['npm run audit:prod', 'npm run check', 'npm test', 'npm run build']) assert.ok(verifyRuns.includes(command), command);
  assert.deepEqual(ci.jobs.integration.strategy.matrix.base, ['/', '/palanaeum/']);
  assert.ok(ci.jobs.integration.services.postgres);
  const integrationRuns = ci.jobs.integration.steps.map(step => step.run ?? '').join('\n');
  for (const command of ['DB_TRANSACTION_POSTGRES=1', 'npm run test:db', 'npm run build', 'npm run test:smoke']) assert.ok(integrationRuns.includes(command), command);
  assert.ok(workflow('dependency-audit').jobs.audit.steps.some(step => step.run === 'npm run audit:prod'));
});
