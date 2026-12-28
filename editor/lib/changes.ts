/** Which pages a set of changed files belongs to: for the publish dialog and the commit. */
export function pagesIn(changes: readonly { path: string }[]): string[] {
  const pages = new Set<string>();
  for (const { path: file } of changes) {
    const match =
      /^src\/content\/projects\/([^/]+)\.json$/.exec(file) ??
      /^public\/media\/projects\/([^/]+)\//.exec(file);
    if (match?.[1]) pages.add(match[1]);
    else if (file === 'src/data/home.json') pages.add('home');
    else if (file === 'src/data/contact.json') pages.add('contact');
    else if (file === 'src/data/works.json') pages.add('side-works');
    else if (file === 'src/data/effects.json') pages.add('effects');
    else if (file === 'src/data/colours.json') pages.add('background');
  }
  return [...pages].sort();
}
