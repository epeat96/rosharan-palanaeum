import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/styles/global.css', import.meta.url), 'utf8');
const declarations = new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
function color(name) {
  const value = declarations.get(name);
  assert.ok(value, `Missing theme token ${name}`);
  const alias = /^var\((--[\w-]+)\)$/.exec(value);
  if (alias) return color(alias[1]);
  assert.match(value, /^#[a-f\d]{6}$/i, `Expected a solid, testable color for ${name}`);
  return value.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255);
}
function luminance(rgb) {
  return rgb.map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
    .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
}
function contrast(a, b) {
  const [high, low] = [luminance(color(a)), luminance(color(b))].sort((x, y) => y - x);
  return (high + .05) / (low + .05);
}
function meets(foreground, background, minimum = 4.5) {
  const ratio = contrast(foreground, background);
  assert.ok(ratio >= minimum, `${foreground} on ${background}: ${ratio.toFixed(2)}:1, expected >= ${minimum}:1`);
}
const surfaces = ['--color-base-100', '--color-base-200', '--color-base-300', '--color-neutral'];

for (const role of ['primary', 'secondary', 'accent', 'neutral', 'info', 'success', 'warning', 'error']) {
  test(`${role} filled badge/alert text meets normal-text contrast`, () => meets(`--color-${role}-content`, `--color-${role}`));
}
for (const role of ['primary', 'secondary', 'info', 'success', 'warning', 'error']) {
  test(`${role} standalone text is readable on every theme surface`, () => {
    for (const surface of surfaces) meets(`--color-${role}`, surface);
  });
}
test('muted metadata stays readable without depending on foreground opacity', () => {
  for (const surface of surfaces) meets('--theme-text-muted', surface);
});
test('focus and necessary control borders remain distinguishable on every theme surface', () => {
  for (const surface of surfaces) {
    meets('--theme-focus', surface, 3);
    meets('--theme-border', surface, 3);
  }
});
test('chart tooltip text and legends use legible shared surfaces', () => {
  meets('--theme-chart-text', '--theme-chart-surface');
  meets('--theme-chart-muted', '--theme-chart-surface');
});
test('chart series and grid remain distinguishable from theme surfaces', () => {
  for (const role of ['gold', 'teal', 'error', 'success', 'grid']) {
    for (const surface of surfaces) meets(`--theme-chart-${role}`, surface, 3);
  }
});
