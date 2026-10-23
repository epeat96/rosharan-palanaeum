/** Exercise native progressive disclosure as a person would before using its tools. */
export async function openWarDisclosure(page, id) {
  const panel = page.locator(`#${id}`);
  await panel.waitFor({ state: 'attached' });
  if (!(await panel.evaluate(element => element.open))) await panel.locator(':scope > summary').click();
}
