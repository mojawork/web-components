import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assertLinksAlive, storyIdsIn } from './check-storybook-links.mjs';

const ID = 'external-mwork-basic-interpreter--docs';
const link = (id) => `https://moja.work/storybook/?path=/docs/${id}`;
const source = (id) => [{ name: 'readme.md', text: `**Live demo:** [C64](${link(id)}) and more.` }];
const answering = (index) => async () => ({ ok: true, json: async () => index });
const storybook = answering({ entries: { [ID]: { id: ID } } });

test('a known id passes', async () => {
  assert.equal(await assertLinksAlive(source(ID), storybook), 1);
});

test('an unknown id fails and names the file and the id', async () => {
  await assert.rejects(
    assertLinksAlive(source('external-mworkbasicinterpreter--docs'), storybook),
    /readme\.md: external-mworkbasicinterpreter--docs/,
  );
});

test('one dead link among living ones fails', async () => {
  await assert.rejects(assertLinksAlive([...source(ID), ...source('gone--docs')], storybook), /1 of 2/);
});

test('an unreachable index fails', async () => {
  const offline = async () => {
    throw new Error('fetch failed');
  };
  await assert.rejects(assertLinksAlive(source(ID), offline), /cannot read .*fetch failed/);
  await assert.rejects(assertLinksAlive(source(ID), async () => ({ ok: false, status: 404 })), /HTTP 404/);
});

test('an index that is a web page or lists nothing fails', async () => {
  const page = async () => ({
    ok: true,
    json: async () => {
      throw new SyntaxError('Unexpected token <');
    },
  });
  await assert.rejects(assertLinksAlive(source(ID), page), /cannot read/);
  await assert.rejects(assertLinksAlive(source(ID), answering({ entries: {} })), /lists no stories/);
  await assert.rejects(assertLinksAlive(source(ID), answering({})), /lists no stories/);
});

test('files without any Storybook link fail', async () => {
  await assert.rejects(assertLinksAlive([{ name: 'readme.md', text: 'nothing' }], storybook), /no Storybook link/);
});

test('ids are read from every form a link can take', () => {
  assert.deepEqual(storyIdsIn(`"homepage": "${link(ID)}",`), [ID]);
  assert.deepEqual(storyIdsIn('https://moja.work/storybook/?path=/story/a--b&args=x:1'), ['a--b']);
  assert.deepEqual(storyIdsIn('https://moja.work/storybook?path=%2Fdocs%2Fa--docs'), ['a--docs']);
  assert.deepEqual(storyIdsIn('https://moja.work/storybook/iframe.html?id=a--b&viewMode=story'), ['a--b']);
  assert.deepEqual(storyIdsIn('https://moja.work/storybook/'), []);
  assert.deepEqual(storyIdsIn('https://moja.work/storybook/?path=/doc/a--b'), ['/doc/a--b']);
});
