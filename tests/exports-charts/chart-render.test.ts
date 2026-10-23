import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DeviationChart } from '../../src/components/war/DeviationChart';
import { LossesChart } from '../../src/components/war/LossesChart';
import { member, report } from './fixtures';

test('deviation chart exposes a semantic table with hospitalization points and zero-score deviation', () => {
  const html = renderToStaticMarkup(React.createElement(DeviationChart, {
    members: [member({ member: 'Hospitalizer', defensiveHosps: 14, validScore: 14 }), member({ member: 'Zero scorer' })],
    meta: report().meta,
  }));
  assert.match(html, /<table/);
  assert.match(html, /<caption[^>]*>[^<]*[Ss]core/);
  assert.match(html, /<th scope="col">Defensive hospitalizations/);
  assert.match(html, /<th scope="row">Zero scorer<\/th>/);
  assert.match(html, /-100\.0%/);
  assert.match(html, /-7\.0/);
  assert.match(html, /including zero-score members/);
});

test('all-zero reports retain the accessible table without NaN or Infinity', () => {
  const html = renderToStaticMarkup(React.createElement(DeviationChart, {
    members: [member({ member: 'Inactive' })], meta: { ...report().meta, factionMeanValidScore: 0 },
  }));
  assert.match(html, /<th scope="row">Inactive<\/th>/);
  assert.match(html, /0\.0%/);
  assert.doesNotMatch(html, /NaN|Infinity/);
});

test('stored score adjustment is explained even for a member exactly at the mean', () => {
  const html = renderToStaticMarkup(React.createElement(DeviationChart, {
    members: [member({ inside: 5, validScore: 10 })], meta: { ...report().meta, factionMeanValidScore: 10 },
  }));
  assert.match(html, /Stored score adjustment/);
  assert.match(html, /5\.0 \/ 0\.0/);
});

test('losses table provides counts in descending order and names the unit', () => {
  const html = renderToStaticMarkup(React.createElement(LossesChart, {
    members: [member({ attackerId: 2, member: 'Low', losses: 2 }), member({ member: 'High', losses: 7 }), member({ member: 'No losses' })],
  }));
  assert.match(html, /<table/);
  assert.match(html, /<th scope="col">Hits fed/);
  assert.match(html, /<th scope="row">High<\/th><td[^>]*>7<\/td>/);
  assert.ok(html.indexOf('High</th>') < html.indexOf('Low</th>'));
  assert.doesNotMatch(html, /No losses/);
});
