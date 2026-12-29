import { readdirSync, readFileSync } from 'node:fs';

function filesIn(directory: URL): URL[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? filesIn(new URL(`${entry.name}/`, directory))
      : /\.(?:astro|css|ts)$/.test(entry.name) && !entry.name.endsWith('.test.ts')
        ? [new URL(entry.name, directory)]
        : [],
  );
}

/**
 * The site's own markup, styles and scripts in these folders of `src/`, each with its
 * path from there and its text. (Not the tests beside them.)
 */
export function sources(...folders: string[]): { path: string; text: string }[] {
  return folders
    .flatMap((name) => filesIn(new URL(`../../src/${name}/`, import.meta.url)))
    .map((file) => ({
      path: file.pathname.slice(file.pathname.indexOf('/src/') + 1),
      text: readFileSync(file, 'utf8'),
    }));
}
