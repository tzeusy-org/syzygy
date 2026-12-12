// Run after npm run build:poc. The fixture expectations are independent of the renderer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, project } from './graph.mjs';
import { findBrowserExecutable, withBrowserPage } from '../three-surface-poc/dist/cdp-browser.js';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const vectors = JSON.parse(read('v02-proposal/vectors.json'));
const legacy = ['07', '12'].map((day) => project(parse(read('snapshots/butlers-' + day + '.nt'))));
const template = read('index.html');
function renderFixture(snapshots) {
  const html = template.replace(
    /(<script id="observations" type="application\/json">)[\s\S]*?(<\/script>)/,
    (_, start, end) => start + JSON.stringify(snapshots).replaceAll('<', '\\u003c') + end,
  );
  return 'data:text/html;charset=utf-8;base64,' + Buffer.from(html).toString('base64');
}

const chrome = findBrowserExecutable();
assert.ok(chrome, 'Chrome is required for the study browser checks');
await withBrowserPage(chrome, async (page) => {
  const app = new URL('index.html', import.meta.url).href;
  const evaluate = (expression) => page.evaluate(expression);
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const count = (selector) => evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  const selected = () => evaluate("document.querySelector('.center').dataset.id");
  const content = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent`);
  const choose = (selector, index) =>
    evaluate(`{
    const field = document.querySelector(${JSON.stringify(selector)});
    field.selectedIndex = ${index};
    field.dispatchEvent(new Event('change'));
  }`);
  const search = (term) =>
    evaluate(`{
    const field = document.querySelector('#search');
    field.value = ${JSON.stringify(term)};
    field.dispatchEvent(new Event('input'));
  }`);
  const status = (value) =>
    evaluate(`Array.from(document.querySelectorAll('input[data-key=status]'))
    .find(input => input.closest('label').textContent.includes(${JSON.stringify(value)})).click()`);
  async function historical(url, migrated) {
    await page.setViewport(1440, 900);
    await page.navigate(url);
    const first = await evaluate("JSON.parse(document.querySelector('#observations').textContent)[0]");
    const id = (alias) => (migrated ? first.items.find((item) => item.id === alias).uri : alias);
    if (migrated) assert.equal(first.profile, '0.2');
    assert.equal(await selected(), id('bu-o9qax4'));
    assert.equal(await count('#work button'), 13);
    assert.match(await content('#intent'), /The vision calls for proactive help/);
    assert.match(await content('#inspector'), /Why is database authority blocked/);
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
    await click(`#work [data-id="${id('bu-dss7he.6')}"]`);
    assert.deepEqual(
      await evaluate(
        "Array.from(document.querySelector('.path').querySelectorAll('button'),b=>b.dataset.id)",
      ),
      ['bu-dss7he.6', 'bu-svqpzo.17', 'bu-o9qax4', 'bu-i1stnl'].map(id),
    );
    await evaluate(`document.querySelector('.path [data-id="${id('bu-o9qax4')}"]').focus()`);
    await page.press('Enter');
    assert.equal(await selected(), id('bu-o9qax4'));
    await click('#modes [data-view="2"]');
    await click('[data-mask="1"]');
    assert.equal(await count('.results li'), 10);
    await click('#modes [data-view="0"]');
    assert.equal(await count('#restore'), 1);
    await choose('#date', 1);
    assert.equal(await count('#restore'), 0);
    assert.equal(await count('#work button'), 5);
    assert.match(await content('#intent'), /Draft RFC 0034/);
    assert.equal(await count('#before .node'), 2);
    assert.equal(await count('#after .node'), 1);
    await layout();
  }
  async function layout() {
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
  }
  await historical(renderFixture(legacy), false);
  await historical(app, true);

  // The same entity moves from ENG-7 to OPS-19. A different issuer uses OPS-19 too.
  const provision = vectors[0].entity;
  const verify = vectors[1].entity;
  await choose('#date', 2);
  assert.equal(await selected(), provision);
  assert.match(await content('.center'), /ENG-7/);
  assert.equal(await count('#outcome:not([hidden])'), 0);
  assert.equal(await count('#plans .plan'), 0);
  await search('ENG-7');
  await choose('#date', 3);
  assert.equal(await selected(), provision);
  assert.equal(await evaluate("document.querySelector('#search').value"), '');
  await search('ops-19');
  assert.equal(await count('#work button'), 2);
  assert.match(await content(`#work [data-id="${provision}"]`), /OPS-19.*example\.org\/a/);
  assert.match(await content(`#work [data-id="${verify}"]`), /OPS-19.*example\.org\/b/);
  await click(`#work [data-id="${verify}"]`);
  assert.equal(await selected(), verify);
  assert.match(await content('.center'), /Verify addresses/);
  await click('#label-status');
  await status('Ready');
  assert.equal(await count('#work button'), 1);
  assert.equal(await selected(), provision);
  await status('InReview');
  assert.equal(await count('#work button'), 1);
  await status('Ready');
  assert.equal(await count('#work button'), 1);
  assert.match(await content('.center'), /delivery.*Ready/);
  assert.match(await content('.center'), /review.*InReview/);
  await click('#reset');
  assert.equal(await count('#outcome:not([hidden]) option'), 2);
  const activation = await evaluate(
    "Array.from(document.querySelector('#outcome').options).findIndex(o => o.text === 'Self-service activation')",
  );
  assert.ok(activation >= 0);
  await choose('#outcome', activation);
  assert.match(await content('#intent'), /An invited user can activate unaided/);
  assert.equal(await count(`.path[data-target="${verify}"]`), 1);
  await search('Verify addresses');
  assert.equal(await count('#plans .conflict'), 1);
  const conflict = await content('#plans .conflict');
  assert.match(conflict, /Plan conflict · 3 calendar days/);
  assert.match(
    conflict,
    /Provision accounts.*Outside filter.*2026-05-18.*Launch.*2026-05-15.*Self-service activation/,
  );
  assert.doesNotMatch(conflict, /Verify addresses/);
  await click('#plans .conflict button');
  assert.equal(await selected(), provision);
  await choose('#outcome', 1 - activation);
  assert.equal(await selected(), provision);
  assert.equal(await count('#plans .conflict'), 0);
  assert.match(await content('#intent h1'), /Address quality/);
  assert.doesNotMatch(await content('#intent'), /An invited user can activate unaided/);
  assert.equal(await count('.path'), 0);
  assert.match(await content('#plans'), /Timing unknown.*calendars/);
  assert.match(await content('#plans'), /Address review/);
  await click('#reset');
  await choose('#outcome', activation);
  await layout();

  // A browser-only fixture adds a work edge between the namesakes. An alias
  // join would turn it into a self-loop and remove both ends together.
  const fixture = await evaluate("JSON.parse(document.querySelector('#observations').textContent)[3]");
  delete fixture.digest;
  fixture.items.find((item) => item.uri === verify).requires = [provision];
  fixture.focus = provision;
  await page.navigate(renderFixture([fixture]));
  await click('#modes [data-view="2"]');
  await click('[data-mask="1"]');
  assert.equal(await count('.results li'), 1);
  assert.equal(await count(`.results button[data-id="${verify}"]`), 1);
  assert.match(await content('#scenario'), /example\.org\/a/);
  assert.doesNotMatch(await content('#scenario'), /example\.org\/b/);
  await click('.results button');
  assert.equal(await count('#restore'), 0);
  await click('#modes [data-view="0"]');
  assert.equal(await selected(), verify);
  assert.equal(await count(`#before button[data-id="${provision}"]`), 1);

  // Exercise the presentation fallback when even the issuer label repeats.
  for (const item of fixture.items) item.issuer = 'https://example.org/a';
  const plan = fixture.outcomes[0].plans[0];
  delete plan.finish;
  plan.days = null;
  await page.navigate(renderFixture([fixture]));
  assert.match(await content('#plans'), /planned finish · Unknown/);
  assert.equal(await count('#plans .conflict'), 0);
  assert.match(await content('#work'), /match 1 of 2/);
  assert.match(await content('#work'), /match 2 of 2/);
});
console.log(
  'Both profiles passed browser checks for navigation, filters, scenarios, plan evidence and layout.',
);
