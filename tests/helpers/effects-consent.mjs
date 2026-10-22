// Legacy behavior checks explicitly choose still pages. First-visit tests omit this.
export async function seedEffectsOff(context, basePath = '/') {
  const base = `/${basePath.split('/').filter(Boolean).join('/')}`;
  await context.addInitScript(key => localStorage.setItem(key, 'off'), `rosharan-effects:v1:${base}`);
}

// Blocked storage cannot persist a choice across documents: dismiss the real modal.
export async function dismissEffectsConsent(page) {
  const off = page.getByRole('button', { name: 'Keep effects off', exact: true });
  await off.waitFor();
  await off.click();
  await page.getByRole('dialog', { name: 'Enable atmospheric effects?' }).waitFor({ state: 'hidden' });
}
