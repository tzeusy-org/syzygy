// Run after npm run build:poc. The fixture expectations are independent of the renderer.
import assert from 'node:assert/strict';
import { findBrowserExecutable, withBrowserPage } from '../three-surface-poc/dist/cdp-browser.js';

const chrome = findBrowserExecutable();
assert.ok(chrome, 'Chrome is required for the study browser checks');
await withBrowserPage(chrome, async (page) => {
  const app = new URL('index.html', import.meta.url).href;
  const evaluate = (expression) => page.evaluate(expression);
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const count = (selector) => evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  const selected = () => evaluate("document.querySelector('.center').dataset.id");
  await page.setViewport(1440, 900);
  await page.navigate(app);
  assert.equal(await selected(), 'bu-o9qax4');
  assert.equal(await count('#work button'), 13);
  assert.equal(await count('#after .node'), 4);
  await click('#after [data-jump="4"]');
  await click('#after [data-jump="4"]');
  assert.equal(await count('#after .node'), 2);
  await click('#label-owner');
  await click('input[data-key=owner]');
  assert.equal(await count('#work button'), 10);
  await evaluate("document.querySelector('#label-tag').focus()");
  assert.equal(await count('.facet[open]'), 0);
  await click('#label-owner');
  await click('input[data-key=owner][value="1"]');
  assert.equal(await count('#work button'), 13);
  await click('button.blocked');
  assert.equal(await count('#work button'), 2);
  await click('#reset');
  await click('#work [data-id="bu-dss7he.6"]');
  assert.deepEqual(
    await evaluate("Array.from(document.querySelector('.path').querySelectorAll('button'),b=>b.dataset.id)"),
    ['bu-dss7he.6', 'bu-svqpzo.17', 'bu-o9qax4', 'bu-i1stnl'],
  );
  await evaluate('document.querySelector(\'.path [data-id="bu-o9qax4"]\').focus()');
  await page.press('Enter');
  assert.equal(await selected(), 'bu-o9qax4');
  await click('#modes [data-view="2"]');
  await click('[data-mask="1"]');
  assert.equal(await count('.results li'), 10);
  await click('#modes [data-view="0"]');
  assert.equal(await count('#restore'), 1);
  await evaluate(
    "document.querySelector('#date').selectedIndex=1; document.querySelector('#date').dispatchEvent(new Event('change'))",
  );
  assert.equal(await count('#restore'), 0);
  assert.equal(await count('#work button'), 5);
  assert.equal(await count('#before .node'), 2);
  assert.equal(await count('#after .node'), 1);
  for (const width of [320, 390, 760, 970, 1201, 1440, 1920]) {
    await page.setViewport(width, 860);
    for (const view of [0, 1, 2, 3]) {
      await click(`#modes [data-view="${view}"]`);
      assert.ok(
        await evaluate('document.documentElement.scrollWidth <= innerWidth'),
        `overflow at ${width} in view ${view}`,
      );
    }
  }
});
console.log('Study filters, focus, pagination, paths, workbench and layout checks passed.');
