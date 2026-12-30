import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { OLD_PROJECTS } from '../../src/lib/old-addresses';

/**
 * CloudFront answers every request through a function in the hosting template
 * (infra/portfolio.yaml). Nothing runs it before it is online, so it is run here, as the
 * template would have it with and without a domain of the site's own.
 */
const template = readFileSync(new URL('../../infra/portfolio.yaml', import.meta.url), 'utf8');

interface Request {
  uri: string;
  headers: Record<string, { value: string }>;
  querystring: Record<string, { value: string; multiValue?: { value: string }[] }>;
}
interface Redirect {
  statusCode: number;
  headers: { location: { value: string } };
}
type Handler = (event: { request: Request }) => Request | Redirect;

/** The function's code, cut out of the template by its indentation. */
function code(): string {
  const lines = template.split('\n');
  const start = lines.findIndex((line) => line.trim() === 'FunctionCode: !Sub |');
  const end = lines.findIndex((line, index) => index > start && /^ {0,7}\S/.test(line));
  return lines
    .slice(start + 1, end)
    .map((line) => line.slice(8))
    .join('\n');
}

function handlerFor(site: string, other: string): Handler {
  const filled = code().replace('${SiteDomain}', site).replace('${OtherDomain}', other);
  const made: unknown = runInNewContext(`${filled}\nhandler;`);
  if (typeof made !== 'function') throw new Error('The template has no handler.');
  return made as Handler;
}

const request = (uri: string, host: string, querystring: Request['querystring'] = {}) => ({
  request: { uri, headers: { host: { value: host } }, querystring },
});

describe('the hosting function', () => {
  const plain = handlerFor('', '');
  const named = handlerFor('example.com', 'www.example.com');

  it('takes nothing from the template but the two names', () => {
    expect(code().match(/\$\{[^}]*\}/g)).toEqual(['${SiteDomain}', '${OtherDomain}']);
  });

  it.each([
    ['/', '/index.html'],
    ['/home', '/home/index.html'],
    ['/home/', '/home/index.html'],
    ['/3', '/3/index.html'],
    ['/learning-links/', '/learning-links/index.html'],
    ['/lor_awakeningsenses/', '/lor_awakeningsenses/index.html'],
    ['/side-works/2/', '/side-works/2/index.html'],
  ])('answers the directory %s with its page', (uri, page) => {
    expect(plain(request(uri, 'd0.cloudfront.net'))).toMatchObject({ uri: page });
    expect(named(request(uri, 'example.com'))).toMatchObject({ uri: page });
  });

  it('answers every old address with its page, with or without the last slash', () => {
    for (const name of Object.keys(OLD_PROJECTS)) {
      const page = `/home/project/${name}/index.html`;
      expect(plain(request(`/home/project/${name}`, 'x'))).toMatchObject({ uri: page });
      expect(plain(request(`/home/project/${name}/`, 'x'))).toMatchObject({ uri: page });
    }
  });

  it.each(['/_astro/site.B1x.css', '/favicon.svg', '/media/projects/a/videos/film.mp4'])(
    'leaves the file %s as it was asked for',
    (uri) => {
      expect(named(request(uri, 'example.com'))).toMatchObject({ uri });
    },
  );

  it('leads the second name to the site’s own, address and question kept', () => {
    const asked = {
      wash: { value: 'none' },
      still: { value: '' },
      tag: { value: 'a', multiValue: [{ value: 'a' }, { value: 'b' }] },
    };
    expect(named(request('/moonments/', 'www.example.com', asked))).toMatchObject({
      statusCode: 301,
      headers: {
        location: { value: 'https://example.com/moonments/?wash=none&still&tag=a&tag=b' },
      },
    });
    expect(named(request('/', 'www.example.com'))).toMatchObject({
      headers: { location: { value: 'https://example.com/' } },
    });
  });

  it('leads nowhere from the site’s own name, CloudFront’s, or without a second name', () => {
    expect(named(request('/', 'example.com'))).not.toHaveProperty('statusCode');
    expect(named(request('/', 'd0.cloudfront.net'))).not.toHaveProperty('statusCode');
    expect(plain(request('/', 'www.example.com'))).not.toHaveProperty('statusCode');
    expect(handlerFor('example.com', '')(request('/', ''))).not.toHaveProperty('statusCode');
  });
});
