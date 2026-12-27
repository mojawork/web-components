// Every Storybook link this package publishes must open a page that exists.
//
// npm shows package.json's links and readme.md exactly as they were published, for as
// long as the version exists — while the Storybook they point at lives in
// another repository and moves on. This check runs before every publish
// (`prepublishOnly`) and compares the story ids in both files with the
// index.json of the live Storybook. A dead link stops the publish, and so
// does an index that cannot be read: "cannot tell" is not "fine".
//
//   npm run check:links

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const STORYBOOK = 'https://moja.work/storybook/';
export const INDEX_URL = `${STORYBOOK}index.json`;
/** The files npm shows to a reader. */
export const FILES = ['package.json', 'readme.md'];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The story id of every Storybook link in a text. A link to the Storybook
 * itself names no id and is left out; a path in an unknown form is returned
 * as it stands, so that it fails as an unknown id instead of being skipped.
 */
export function storyIdsIn(text) {
  const ids = [];
  for (const [link] of text.matchAll(/https?:\/\/(?:www\.)?moja\.work\/storybook[^\s"'<>)\]]*/g)) {
    const { searchParams } = new URL(link);
    const target = searchParams.get('path') ?? searchParams.get('id');
    if (target !== null) ids.push(target.replace(/^\/(?:docs|story)\//, ''));
  }
  return ids;
}

/** The ids the live Storybook knows. Loud when it cannot say. */
export async function liveStoryIds(fetchImpl = fetch) {
  let index;
  try {
    const response = await fetchImpl(INDEX_URL, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    index = await response.json();
  } catch (error) {
    throw new Error(`check-links: cannot read ${INDEX_URL}: ${error.message}. The links are unproven.`);
  }
  const ids = Object.keys(index?.entries ?? {});
  if (ids.length === 0) throw new Error(`check-links: ${INDEX_URL} lists no stories. The links are unproven.`);
  return new Set(ids);
}

/** `sources` is a list of `{ name, text }`. Returns how many links were proven. */
export async function assertLinksAlive(sources, fetchImpl = fetch) {
  const links = sources.flatMap(({ name, text }) => storyIdsIn(text).map((id) => ({ name, id })));
  if (links.length === 0) {
    throw new Error('check-links: no Storybook link found. The package is expected to link its live demo.');
  }
  const known = await liveStoryIds(fetchImpl);
  const dead = links.filter(({ id }) => !known.has(id));
  if (dead.length > 0) {
    throw new Error(
      `check-links: ${dead.length} of ${links.length} Storybook links are dead:\n` +
        dead.map(({ name, id }) => `  ${name}: ${id}`).join('\n') +
        `\nThe ids that exist are in ${INDEX_URL}`,
    );
  }
  return links.length;
}

const invokedAsCli = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (invokedAsCli) {
  try {
    const sources = FILES.map((name) => ({ name, text: readFileSync(resolve(ROOT, name), 'utf8') }));
    console.log(`check-links: ${await assertLinksAlive(sources)} Storybook links exist in the live Storybook`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
