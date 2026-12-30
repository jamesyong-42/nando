/**
 * The portfolio that stood at the site's domain before this one was a WordPress site with
 * its projects at `/home/project/<name>`. Those addresses are in search results and in
 * other people's links, so each still leads to its project here: the old name, and the
 * slug of the case study that tells the same work. One without a case study, or whose case
 * study is gone, leads to the gallery.
 */
export const OLD_PROJECTS: Readonly<Record<string, string | undefined>> = {
  'bmw-f06': 'bmwf06',
  bmw_mseries: 'bmwmseries',
  'castrol-battle': 'brainversusbrawn',
  cleopatrasjeans: 'cleopatrajeans',
  devil_detail: 'devildetails',
  'extraordinary-everyday': 'extraordinaryeveryday',
  'extraordinary-fractions': 'extraordinaryfractions',
  'first-of-many': 'firstofmany',
  haiermian: 'haiermien',
  learning_links: 'learning-links',
  'mini-a380': 'followme',
  'more-of-less': 'moreofless',
  'pocket-mustang': 'pocketmustang',
  qrcode: undefined,
  'science-of-tough': 'scienceoftough',
  'tencent-micro-universe': 'microuniverse',
  'tencent-moonments': 'moonments',
  'tencent-un': 'peguinandwhale',
  'visit-california': 'visitcalifornia',
  'vivo-notifications': 'incomingnotification',
};

/** Where the old addresses lead, given the case studies there are. */
export function oldAddresses(slugs: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(OLD_PROJECTS).map(([name, slug]) => [
      `/home/project/${name}`,
      slug !== undefined && slugs.includes(slug) ? `/${slug}/` : '/home/',
    ]),
  );
}
