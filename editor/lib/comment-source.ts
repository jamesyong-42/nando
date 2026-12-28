/**
 * Which part of the content an element of a page is drawn from: the rules by which a
 * comment says “this is `panels[4]` of `src/content/projects/moonments.json`”. The
 * editor's page applies the selectors to the element (client/comment-frame.ts); its
 * server reads the file and the key (server/comments.ts). Change a page's markup or the
 * data model and change the rule here: a test holds the keys to the schema's names.
 */
import { SIDE_WORKS } from '../../src/lib/works.ts';
import type { Source } from './comment-schema.ts';
import type { Space } from './document.ts';

/** The kinds of page the site has, by address. */
export type PageKind = 'opening' | 'gallery' | 'contact' | 'works' | 'case';

/** The files the content is in. */
export type SourceFile = 'project' | 'home' | 'identity' | 'contact' | 'works';

export interface SourceRule {
  name: string;
  /** The kinds of page it is found on. */
  pages: readonly PageKind[];
  /** The element that is this part: the one picked, or the nearest around it. */
  closest: string;
  /** All of its kind on the page, in the content's order: its place among them is its index. */
  among?: string;
  /**
   * The cards of the gallery are dealt into one another's places on the running page
   * (src/scripts/lib/deal.ts): each says itself which it is in the content
   * (`data-featured`), and whose place it stands in (`--place`).
   */
  dealt?: true;
  file: SourceFile;
  /** Where in the file it is said, per layout: `panels[4]`, or several keys. */
  keys: (index: number, space: Space) => string[];
  /** What a person calls it, as it stands inside a sentence. `#` is its place, counted from one. */
  says: string;
}

const one =
  (...keys: string[]) =>
  () =>
    keys;

export const SOURCES: readonly SourceRule[] = [
  {
    name: 'panel',
    pages: ['case'],
    closest: '.case-panels > .panel',
    among: '.case-panels > .panel',
    file: 'project',
    keys: (index) => [`panels[${index}]`],
    says: 'panel #',
  },
  {
    name: 'title',
    pages: ['case'],
    closest: '.case-header h1',
    file: 'project',
    // (A phone breaks it where a line is full.)
    keys: (_, space) => (space === 'phone' ? ['title'] : ['title', 'titleBreaks']),
    says: 'the heading',
  },
  {
    name: 'client',
    pages: ['case'],
    closest: '.project-client',
    file: 'project',
    keys: one('client'),
    says: 'the client’s line',
  },
  {
    name: 'credits',
    pages: ['case'],
    closest: '.project-credits',
    file: 'project',
    keys: one('credits'),
    says: 'the credits',
  },
  {
    name: 'category',
    pages: ['case'],
    closest: '.project-category',
    file: 'project',
    keys: (_, space) =>
      space === 'phone' ? ['category'] : ['category', 'categoryRight', 'draggableCategory'],
    says: 'the category',
  },
  {
    name: 'awards',
    pages: ['case'],
    closest: '.case-composition .marquee',
    file: 'project',
    keys: one('awards'),
    says: 'the awards line',
  },
  {
    name: 'rule',
    pages: ['case'],
    closest: '.case-panels > .ruled-line:not(.carried)',
    among: '.case-panels > .ruled-line:not(.carried)',
    file: 'project',
    keys: (index) => [`rules[${index}]`],
    says: 'ruled line #',
  },
  {
    name: 'carried rule',
    pages: ['case'],
    closest: '.case-panels > .ruled-line.carried',
    file: 'project',
    keys: one('rules'),
    says: 'a ruled line carried on from the page’s own',
  },
  {
    name: 'phone rule',
    pages: ['case'],
    closest: '.case-panels > .phone-rule',
    among: '.case-panels > .phone-rule',
    file: 'project',
    keys: (index) => [`phoneLayout.rules[${index}]`],
    says: 'phone ruled line #',
  },
  {
    name: 'block',
    pages: ['case'],
    closest: '.case-panels > .canvas-block',
    among: '.case-panels > .canvas-block',
    file: 'project',
    keys: (index) => [`blocks[${index}]`],
    says: 'block of colour #',
  },
  {
    name: 'phone block',
    pages: ['case'],
    closest: '.case-panels > .phone-block',
    among: '.case-panels > .phone-block',
    file: 'project',
    keys: (index) => [`phoneLayout.blocks[${index}]`],
    says: 'phone block of colour #',
  },
  {
    name: 'card',
    pages: ['gallery', 'opening'],
    closest: '.featured-work > .project-card',
    among: '.featured-work > .project-card',
    dealt: true,
    file: 'home',
    keys: (index) => [`featured[${index}]`],
    says: 'gallery card #',
  },
  {
    name: 'row',
    pages: ['gallery', 'opening'],
    closest: '.archive .archive-row',
    among: '.archive .archive-row',
    file: 'home',
    keys: (index) => [`archive[${index}]`],
    says: 'archive row #',
  },
  {
    name: 'statement',
    pages: ['gallery', 'opening'],
    closest: '.home-statement',
    file: 'home',
    keys: (_, space) => ['statement', space === 'phone' ? 'statementPhoneFrame' : 'statementFrame'],
    says: 'the gallery’s statement',
  },
  {
    name: 'gallery rule',
    pages: ['gallery', 'opening'],
    closest: '.featured-work > .ruled-line:not(.carried)',
    among: '.featured-work > .ruled-line:not(.carried)',
    file: 'home',
    keys: (index) => [`rules[${index}]`],
    says: 'gallery ruled line #',
  },
  {
    name: 'opening statement',
    pages: ['opening'],
    closest: '.intro-statement',
    file: 'identity',
    keys: one('intro.statement'),
    says: 'the opening statement',
  },
  {
    name: 'signature',
    pages: ['opening'],
    closest: '.intro-signature',
    file: 'identity',
    keys: one('signature'),
    says: 'the animated logo',
  },
  {
    name: 'wordmark',
    pages: ['opening', 'gallery', 'contact', 'works', 'case'],
    closest: '.nav-name',
    file: 'identity',
    keys: one('wordmark'),
    says: 'the name in the menu',
  },
  {
    name: 'menu link',
    pages: ['opening', 'gallery', 'contact', 'works', 'case'],
    closest: '.nav-links > a:not([href="/contact/"])',
    file: 'identity',
    keys: one('work'),
    says: 'the menu’s link beside “Contact”',
  },
  {
    name: 'bio',
    pages: ['contact'],
    closest: '.bio',
    file: 'contact',
    keys: one('bio'),
    says: 'the biography',
  },
  {
    name: 'wechat',
    pages: ['contact'],
    closest: '.wechat',
    file: 'contact',
    keys: one('wechat'),
    says: 'WeChat',
  },
  {
    name: 'instagram',
    pages: ['contact'],
    closest: '[data-instagram], .instagram-viewer',
    file: 'contact',
    keys: one('instagram'),
    says: 'Instagram',
  },
  {
    name: 'linkedin',
    pages: ['contact'],
    closest: '.social-links a[href*="linkedin"]',
    file: 'contact',
    keys: one('linkedin'),
    says: 'LinkedIn',
  },
  {
    name: 'work',
    pages: ['works'],
    closest: '.work',
    among: '.works > .work',
    file: 'works',
    keys: (index) => [`works[${index}]`],
    says: 'side work #',
  },
];

const RULES = new Map(SOURCES.map((rule) => [rule.name, rule]));

export function ruleNamed(name: string): SourceRule | undefined {
  return RULES.get(name);
}

/** What kind of page an address is. Any address that is not one of the site's own is a case study's. */
export function pageKind(path: string): PageKind {
  if (path === '/' || path === '/intro/') return 'opening';
  if (path === '/home/') return 'gallery';
  if (path === '/contact/') return 'contact';
  if (path === `/${SIDE_WORKS}/`) return 'works';
  return 'case';
}

/** The case study an address is, if it is one: `/moonments/` → `moonments`. */
export function slugOf(path: string): string | undefined {
  return pageKind(path) === 'case' ? path.replaceAll('/', '') || undefined : undefined;
}

/** The file a rule's part is in, from the repository's root. */
export function fileOf(file: SourceFile, path: string): string | undefined {
  if (file !== 'project') return `src/data/${file}.json`;
  const slug = slugOf(path);
  return slug === undefined ? undefined : `src/content/projects/${slug}.json`;
}

/** The files a page is drawn from, the first its own. */
export function pageFiles(path: string): string[] {
  const kind = pageKind(path);
  const own = fileOf('project', path);
  if (kind === 'case') return own ? [own] : [];
  if (kind === 'contact') return ['src/data/contact.json'];
  if (kind === 'works') return ['src/data/works.json'];
  return kind === 'opening'
    ? ['src/data/identity.json', 'src/data/home.json']
    : ['src/data/home.json'];
}

/** The template that draws a kind of page. */
export function templateOf(path: string): string {
  const kind = pageKind(path);
  if (kind === 'case') return 'src/pages/[slug].astro';
  if (kind === 'contact') return 'src/pages/contact.astro';
  if (kind === 'works') return 'src/pages/side-works/[...page].astro';
  return kind === 'opening'
    ? 'src/components/Intro.astro and src/components/Home.astro'
    : 'src/components/Home.astro';
}

/** What a person calls a part: “panel 5”. */
export function saysOf(source: Source): string {
  const rule = RULES.get(source.rule);
  if (!rule) return source.rule;
  return rule.says.replace('#', String((source.index ?? 0) + 1));
}

/** Where a part is said in its file: `panels[4]`. */
export function keysOf(source: Source, space: Space): string[] {
  return RULES.get(source.rule)?.keys(source.index ?? 0, space) ?? [];
}

/** The value at a key such as `phoneLayout.rules[2]`, or undefined where there is none. */
export function valueAt(value: unknown, key: string): unknown {
  let at = value;
  for (const step of key.split(/[.[\]]/).filter(Boolean)) {
    if (typeof at !== 'object' || at === null) return undefined;
    at = (at as Record<string, unknown>)[step];
  }
  return at;
}
