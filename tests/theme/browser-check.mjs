import { seedEffectsOff } from '../helpers/effects-consent.mjs';
// Reuses the supported mobile fixture; no server/login/JWT harness here.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const enabled = process.env.RUN_THEME_BROWSER === '1';
test('shared theme computed contrast, readability, tokens, reduced motion and keyboard focus', {
  skip: enabled ? false : 'Set RUN_THEME_BROWSER=1 and MOBILE_BASE_URL to an owned mobile fixture (see tests/theme/README.md)', timeout: 60000,
}, async () => {
  assert.ok(process.env.MOBILE_BASE_URL, 'Start the supported tests/mobile-design/fixture server and set MOBILE_BASE_URL');
  const base = new URL(process.env.MOBILE_BASE_URL);
  assert.equal(base.protocol, 'http:'); assert.equal(base.hostname, '127.0.0.1');
  assert.ok(Number(base.port) > 1024); assert.ok(['/', '/palanaeum', '/palanaeum/'].includes(base.pathname));
  assert.equal(base.username + base.password + base.search + base.hash, '');
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  const fixture = readFileSync(new URL('./fixture.html', import.meta.url), 'utf8');
  try {
    for (const width of [1280, 320]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      await seedEffectsOff(context, base.pathname);
      await context.addInitScript(() => {
        localStorage.setItem('rosharan_auth_verified', 'true');
        localStorage.setItem('rosharan_player_name', 'Theme Fixture');
      });
      // Fixture-only client responses; all non-loopback network is blocked.
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== base.origin) return route.abort();
        if (url.pathname.includes('/api/')) return route.fulfill({ json: url.pathname.endsWith('/users/me')
          ? { id: 999, name: 'Theme Fixture', factionId: 55523, position: 'Leader', hasCredential: true, can_edit_guides: true, can_manage_payouts: true, can_manage_reports: true, can_manage_permissions: true }
          : url.pathname.endsWith('/admin/users') ? [] : { members: [] } });
        return route.continue();
      });
      const page = await context.newPage();
      await page.goto(base.href);
      assert.match(await page.title(), /Mobile fixture/, 'Use the isolated mobile fixture, not an application server');
      await page.getByText('Gross cache-sale cash ($)', { exact: true }).waitFor();
      await page.locator('main').evaluate((main, html) => {
        main.innerHTML = html;
        for (const surface of ['base-100', 'base-200', 'base-300', 'neutral']) {
          const probe = document.getElementById('surface-probe').content.firstElementChild.cloneNode(true);
          probe.dataset.surface = surface;
          probe.style.backgroundColor = `var(--color-${surface})`;
          document.getElementById('surface-probes').append(probe);
        }
      }, fixture);
      const result = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const pixels = canvas.getContext('2d', { willReadFrequently: true });
        function composite(color, background = '#000000') {
          pixels.clearRect(0, 0, 1, 1);
          for (const layer of [background, color]) {
            pixels.fillStyle = layer; pixels.fillRect(0, 0, 1, 1);
          }
          const [r, g, b] = pixels.getImageData(0, 0, 1, 1).data;
          return `rgb(${r}, ${g}, ${b})`;
        }
        function background(element) {
          const layers = [];
          for (let node = element; node; node = node.parentElement) layers.unshift(getComputedStyle(node).backgroundColor);
          return layers.reduce((base, layer) => composite(layer, base), '#000000');
        }
        function luminosity(color) {
          pixels.clearRect(0, 0, 1, 1); pixels.fillStyle = color; pixels.fillRect(0, 0, 1, 1);
          const channels = pixels.getImageData(0, 0, 1, 1).data;
          if (channels[3] !== 255) throw new Error(`Theme fixture contrast requires an opaque computed color: ${color}`);
          return [...channels].slice(0, 3).map(c => c / 255)
            .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
            .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
        }
        function ratio(a, b) {
          const [high, low] = [luminosity(a), luminosity(b)].sort((a, b) => b - a);
          return (high + .05) / (low + .05);
        }
        const ratios = Object.fromEntries(['secondary-badge', 'error-badge', 'secondary-alert', 'error-alert', 'disabled-control'].map(id => {
          const c = getComputedStyle(document.getElementById(id));
          return [id, ratio(c.color, c.backgroundColor)];
        }));
        const evidence = getComputedStyle(document.getElementById('evidence'));
        const surface = getComputedStyle(document.querySelector('#theme-fixture .card'));
        const style = id => getComputedStyle(document.getElementById(id));
        const inset = (panelId, contentId) => {
          const panel = document.getElementById(panelId), content = document.getElementById(contentId);
          const outer = panel.getBoundingClientRect(), inner = content.getBoundingClientRect();
          return { left: inner.left - outer.left - parseFloat(getComputedStyle(panel).borderLeftWidth),
            top: inner.top - outer.top - parseFloat(getComputedStyle(panel).borderTopWidth),
            right: outer.right - inner.right - parseFloat(getComputedStyle(panel).borderRightWidth),
            bottom: outer.bottom - inner.bottom - parseFloat(getComputedStyle(panel).borderBottomWidth) };
        };
        const surfaces = [...document.querySelectorAll('[data-surface]')].map(probe => {
          const bg = background(probe), muted = getComputedStyle(probe.querySelector('p'));
          const controls = [...probe.querySelectorAll('input, select, textarea, button')].map(control => {
            const c = getComputedStyle(control), inner = background(control), outer = background(control.parentElement);
            return { tag: control.tagName, type: control.type, disabled: control.matches(':disabled'),
              text: ratio(composite(c.color, inner), inner), border: Math.min(ratio(composite(c.borderTopColor, outer), outer), ratio(composite(c.borderTopColor, inner), inner)),
              borderWidth: parseFloat(c.borderTopWidth), opacity: c.opacity,
              height: (control.type === 'checkbox' ? control.parentElement : control).getBoundingClientRect().height, fontSize: c.fontSize };
          });
          return { name: probe.dataset.surface, background: bg, muted: ratio(composite(muted.color, bg), bg), controls,
            fieldsetOpacity: getComputedStyle(probe.querySelector('fieldset')).opacity };
        });
        const group = style('field-group');
        return {
          surfaces,
          panels: { normal: style('panel-default').backgroundColor, raised: style('panel-raised').backgroundColor,
            override: style('panel-override').backgroundColor, raisedOverride: style('raised-override').backgroundColor,
            padding: style('panel-default').padding, inset: inset('panel-padded', 'panel-content'), innerInset: inset('panel-inner-body', 'inner-content') },
          actionGap: style('actions-override').gap,
          field: { display: group.display, direction: group.flexDirection, gap: group.gap, minWidth: group.minWidth },
          heading: { section: style('section-title').fontFamily, page: style('page-title').fontFamily, tracking: style('section-title').letterSpacing },
          documentOverflow: document.documentElement.scrollWidth > innerWidth,
          ratios, metadataRatio: ratio(evidence.color, surface.backgroundColor), metadataSize: evidence.fontSize,
          tableSize: getComputedStyle(document.querySelector('#disabled-row td')).fontSize,
          rowOpacity: getComputedStyle(document.getElementById('disabled-row')).opacity,
          numeric: getComputedStyle(document.getElementById('fixture-input')).fontVariantNumeric,
          border: getComputedStyle(document.getElementById('disabled-control')).borderTopWidth,
          radius: getComputedStyle(document.getElementById('disabled-control')).borderTopLeftRadius,
          motion: getComputedStyle(document.getElementById('focus-control')).transitionDuration,
          overflow: getComputedStyle(document.body).overflowX,
        };
      });
      assert.equal(result.panels.normal, 'rgb(23, 31, 40)');
      assert.equal(result.panels.raised, 'rgb(36, 50, 64)');
      assert.equal(result.panels.override, result.panels.raised, 'A utility can override the same theme-panel surface modifier');
      assert.equal(result.panels.raisedOverride, result.panels.normal, 'Raised panel primitives also remain overridable');
      assert.equal(result.panels.padding, '0px', 'Edge-to-edge wrappers receive no automatic inset');
      for (const inset of [result.panels.inset, result.panels.innerInset]) {
        for (const [edge, pixels] of Object.entries(inset)) assert.equal(pixels, width === 320 ? 16 : 24, `Content ${edge} inset`);
      }
      assert.equal(result.actionGap, '8px', 'Caller action gaps override the primitive default');
      assert.deepEqual(result.field, { display: 'flex', direction: 'column', gap: '8px', minWidth: '0px' });
      assert.match(result.heading.page, /Cinzel/);
      assert.doesNotMatch(result.heading.section, /Cinzel/);
      assert.equal(result.heading.tracking, 'normal');
      assert.equal(result.documentOverflow, false, 'Controls must not force document scrolling at 320px');
      for (const surface of result.surfaces) {
        assert.ok(surface.muted >= 4.5, `${surface.name} muted: ${surface.muted}`);
        assert.equal(surface.fieldsetOpacity, '1');
        for (const control of surface.controls) {
          assert.equal(control.opacity, '1', `${surface.name} ${control.tag} opacity`);
          assert.ok(control.borderWidth >= 1, `${surface.name} ${control.tag} visible control border`);
          assert.ok(control.border >= 3, `${surface.name} ${control.tag} control boundary: ${control.border}`);
          if (control.type !== 'checkbox') {
            assert.ok(control.text >= 4.5, `${surface.name} ${control.tag} text: ${control.text}`);
          }
          if (control.tag !== 'BUTTON' && control.type !== 'checkbox') assert.ok(parseFloat(control.fontSize) >= 16);
          assert.ok(control.height >= 44, `${surface.name} ${control.tag} effective target: ${control.height}`);
        }
      }
      for (const [id, value] of Object.entries(result.ratios)) assert.ok(value >= 4.5, `${id}: ${value}`);
      assert.ok(result.metadataRatio >= 4.5);
      assert.ok(parseFloat(result.metadataSize) >= 12);
      assert.ok(parseFloat(result.tableSize) >= 12);
      assert.equal(result.rowOpacity, '1');
      assert.match(result.numeric, /tabular-nums/);
      assert.ok(parseFloat(result.border) <= 1.5);
      assert.ok(parseFloat(result.radius) > 0);
      assert.ok(result.motion.split(',').every(duration => parseFloat(duration) === 0));
      assert.equal(result.overflow, 'visible');
      // Actual keyboard modality must preserve a visible outline despite focus:outline-none.
      await page.locator('#focus-control').focus();
      await page.keyboard.press('Tab');
      await page.locator('#fixture-input').evaluate(input => { input.focus(); });
      const focus = await page.locator('#fixture-input').evaluate(input => ({
        visible: input.matches(':focus-visible'), style: getComputedStyle(input).outlineStyle, width: getComputedStyle(input).outlineWidth,
        color: getComputedStyle(input).outlineColor,
      }));
      assert.equal(focus.visible, true);
      assert.equal(focus.style, 'solid');
      assert.ok(parseFloat(focus.width) >= 2);
      assert.equal(focus.color, 'rgb(121, 216, 237)', 'Keyboard focus uses Stormlight cyan');
      // Test the actual rendered outline against every adjacent surface.
      for (const probe of await page.locator('[data-surface]').all()) {
        const control = probe.locator('input[aria-label="Enabled control"]');
        await control.focus();
        const rendered = await control.evaluate(input => {
          const color = getComputedStyle(input).outlineColor;
          const surface = getComputedStyle(input.closest('[data-surface]')).backgroundColor;
          const luminance = rgb => rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(c => c / 255)
            .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
            .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
          const [high, low] = [luminance(color), luminance(surface)].sort((a, b) => b - a);
          return { color, ratio: (high + .05) / (low + .05), visible: input.matches(':focus-visible') };
        });
        assert.equal(rendered.visible, true);
        assert.equal(rendered.color, focus.color);
        assert.ok(rendered.ratio >= 3, `Focus against adjacent surface: ${rendered.ratio}`);
      }
      console.log(JSON.stringify({ width, passed: 'contrast, readability, component tokens, reduced motion, keyboard focus', ...result }));
      await context.close();
    }
  } finally { await browser.close(); }
});
