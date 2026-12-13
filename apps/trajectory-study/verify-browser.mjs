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
    field.dispatchEvent(new Event('change', { bubbles: true }));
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
    assert.equal(await count('#terrain .pin'), 13);
    assert.equal(await content('.impact strong'), '10');
    assert.equal(await count('.matrix [data-cell]'), 65);
    assert.match(await content('.destinations'), /2 of 2 linked items in reach/);
    assert.equal(await count('[data-lens=calls]'), 0);
    const positions = () =>
      evaluate(
        "Array.from(document.querySelectorAll('.pin'), p=>p.dataset.pick+'='+p.style.left+','+p.style.top).sort()",
      );
    const direct = await positions();
    await click('.rank-jump');
    assert.deepEqual(await positions(), direct);
    assert.equal(await content('.insight h2'), 'Database authority');
    assert.equal(await content('.impact strong'), '12');
    await search('Database authority');
    assert.equal(await count('.pin.ghost'), 12);
    assert.equal(await content('.impact strong'), '12');
    await search('');
    await click('[data-lens=direct]');
    assert.equal(await content('.impact strong'), '1');
    await click('.heat-label');
    await click('.insight .primary');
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
    await evaluate("document.querySelector('.log-link').focus()");
    await page.press('Enter');
    assert.equal(await evaluate('document.activeElement.id'), 'view');
    assert.match(await content('#work-log'), /Activity · Unknown/);
    assert.doesNotMatch(await content('#work-log'), /Synthetic|0 (model |tool )?calls/);
    assert.equal(await count('.token-grid'), 0);
    await click('#modes [data-view="0"]');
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
      for (const view of [5, 0, 1, 2, 3, 4]) {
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

  const totals = () =>
    evaluate("Array.from(document.querySelectorAll('.log-totals dd'), d => d.firstChild.textContent)");
  const pickCalls = async (label) => {
    const index = await evaluate(
      `Array.from(document.querySelector('#call-filter').options).findIndex(o => o.text === ${JSON.stringify(label)})`,
    );
    assert.ok(index >= 0, label);
    await choose('#call-filter', index);
  };
  await choose('#date', 2);
  await click('#modes [data-view="4"]');
  assert.equal(await count('.run'), 1);
  assert.match(await content('#work-log'), /Synthetic example/);
  assert.deepEqual(await totals(), ['10,000', '1,230', '3,072', '512']);
  assert.doesNotMatch(await content('#work-log'), /Atlas Pro|repeat invitations/);
  await pickCalls('read_file');
  await choose('#date', 3);
  assert.equal(await selected(), provision);
  await click('.log-link');
  assert.equal(await content('#call-count'), '11 of 11 calls');
  assert.match(await content('#work-log'), /Provision accounts.*example\.org\/a/);
  assert.match(await content('.log-totals'), /3 runs · 5 model calls · 6 tool calls/);
  assert.match(await content('.log-totals'), /Input includes cache reads and writes/);
  assert.deepEqual(await totals(), ['46,400', '5,200', '25,408', '2,560']);
  assert.match(await content('.log-totals [data-measure="cacheWrite"]'), /Partial · 4 of 5/);
  assert.deepEqual(
    await evaluate("Array.from(document.querySelectorAll('.run summary time:first-child'), t => t.dateTime)"),
    ['2026-04-30T15:02:00.000Z', '2026-05-01T08:15:00.000Z', '2026-05-01T09:32:00.000Z'],
  );
  assert.equal(await count('.run[open]'), 1);
  await evaluate("document.querySelector('.run + .run summary').focus()");
  await page.press('Enter');
  assert.equal(await count('.run[open]'), 2);
  assert.equal(await content('.run[open] [data-measure="cacheWrite"]'), 'Unknown');
  assert.equal(await content('.run:last-child .call:last-child [data-measure="cacheWrite"]'), '0');
  assert.match(await content('.run[open] summary'), /UTC · 1 min 4 s.*failed/);
  assert.match(await content('.run[open] .run-source'), /example-portfolio.*log-2/);
  await pickCalls('All model calls');
  assert.equal(await count('.call:not([hidden])'), 5);
  assert.equal(await count('.call[data-kind="tool"]:not([hidden])'), 0);
  await pickCalls('Example AI / Atlas Pro');
  assert.equal(await content('#call-count'), '2 of 11 calls');
  assert.equal(await count('.run:not([hidden])'), 2);
  await pickCalls('run_tests');
  assert.equal(await count('.call:not([hidden])'), 2);
  assert.match(await content('.call:not([hidden])'), /run_tests.*failed/);
  assert.match(await content('.call:not([hidden]) .call-meta'), /tool-4.*call-3/);
  assert.deepEqual(await totals(), ['46,400', '5,200', '25,408', '2,560']);
  await click(`#work [data-id="${verify}"]`);
  assert.match(await content('#work-log'), /Activity · Unknown/);
  assert.equal(await count('.run'), 0);
  await click(`#work [data-id="${provision}"]`);
  assert.equal(await content('#call-count'), '11 of 11 calls');

  const sparse = await evaluate("JSON.parse(document.querySelector('#observations').textContent)[3]");
  delete sparse.digest;
  sparse.focus = provision;
  const item = sparse.items.find((w) => w.uri === provision);
  item.runs[0].events = [];
  await page.navigate(renderFixture([sparse]));
  await click('#modes [data-view="0"]');
  await click('.log-link');
  assert.match(await content('.log-totals'), /Call details supplied for 2 of 3 runs/);
  await pickCalls('All tool calls');
  assert.equal(await count('.run:not([hidden])'), 2);
  await pickCalls('All calls');
  assert.equal(await count('.run:not([hidden])'), 3);
  item.runs = [item.runs[0]];
  await page.navigate(renderFixture([sparse]));
  await click('#modes [data-view="0"]');
  await click('.log-link');
  assert.match(await content('#work-log'), /No call details supplied/);
  assert.doesNotMatch(await content('#work-log'), /0 (model |tool )?calls/);
  assert.deepEqual(await totals(), ['Unknown', 'Unknown', 'Unknown', 'Unknown']);

  await page.navigate(app);
  await page.setViewport(390, 667);
  assert.equal(await count('#map-pick option'), 13);
  assert.ok(await evaluate("document.querySelector('#map-pick').offsetWidth > 0"));
  const offer = await evaluate(
    "Array.from(document.querySelector('#map-pick').options).findIndex(o=>o.text==='Offer recurring answers')",
  );
  assert.ok(offer >= 0);
  await choose('#map-pick', offer);
  assert.equal(await content('.insight h2'), 'Offer recurring answers');
  assert.equal(await evaluate('document.activeElement.id'), 'map-pick');
  await click('.ranking button');
  for (const measure of ['reach', 'direct']) {
    await click('[data-lens=' + measure + ']');
    await evaluate("document.querySelector('#terrain').scrollIntoView({block:'center'})");
    assert.ok(
      await evaluate(`Array.from(document.querySelectorAll('.pin')).every(pin => {
      const {x, y, width, height} = pin.getBoundingClientRect();
      return document.elementFromPoint(x + width/2, y + height/2)?.closest('.pin') === pin;
    })`),
      'Every well must remain tappable in ' + measure,
    );
  }
  assert.match(await content('.exposure'), /2 of 2 outcome links/);
  assert.ok(
    await evaluate(
      "document.querySelector('.destinations').offsetTop < document.querySelector('.matrix').offsetTop",
    ),
  );
  await evaluate(
    "document.querySelector('.rank-jump').scrollIntoView(); document.querySelector('.rank-jump').focus()",
  );
  await page.press('Enter');
  assert.ok(
    await evaluate(
      "document.activeElement.matches('.pin') && document.activeElement.getBoundingClientRect().top >= 0 && document.activeElement.getBoundingClientRect().bottom <= innerHeight",
    ),
  );
  assert.equal(await content('.insight h2'), 'Database authority');
  await choose('#date', 3);
  await click('[data-lens=calls]');
  assert.equal(await content('.impact strong'), '11');
  assert.equal(
    await evaluate(
      "Array.from(document.querySelectorAll('[data-hour]')).reduce((a,b)=>a+Number(b.textContent),0)",
    ),
    11,
  );
  await click('[data-hour]');
  assert.match(await content('#hour-items'), /Provision accounts/);
  await click('.insight .primary');
  assert.match(await content('#work-log'), /Provision accounts/);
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

  fixture.items.find((item) => item.uri === provision).requires = [verify];
  await page.navigate(renderFixture([fixture]));
  await click('[data-lens=reach]');
  assert.equal(await content('.impact strong'), '1');
  fixture.items.find((item) => item.uri === provision).requires = [];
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
  'Both profiles passed browser checks for dependency maps, activity, navigation, filters, scenarios, plan evidence, work logs and layout.',
);
