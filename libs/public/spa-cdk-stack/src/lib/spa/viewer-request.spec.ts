import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import {
  servesFolderIndex,
  ViewerRequestOptions,
  viewerRequestSource,
} from './viewer-request';

type QueryString = Record<
  string,
  { value: string; multiValue?: { value: string }[] }
>;

interface ViewerRequest {
  uri: string;
  querystring: QueryString;
}

interface RedirectResponse {
  statusCode: number;
  statusDescription: string;
  headers: { location: { value: string } };
}

type Handler = (event: {
  request: ViewerRequest;
}) => ViewerRequest | RedirectResponse;

/** The deployed source itself, run in a context of its own as CloudFront does. */
function handlerFor(options: ViewerRequestOptions): Handler {
  return runInNewContext(
    `${viewerRequestSource(options)}; handler;`
  ) as Handler;
}

function request(uri: string, querystring: QueryString = {}): ViewerRequest {
  return { uri, querystring };
}

function locationOf(response: ViewerRequest | RedirectResponse): string {
  expect(response).toMatchObject({ statusCode: 301 });
  return (response as RedirectResponse).headers.location.value;
}

function uriOf(response: ViewerRequest | RedirectResponse): string {
  expect(response).not.toHaveProperty('statusCode');
  return (response as ViewerRequest).uri;
}

const ASSETS = ['/', '/main-ABC.js', '/blog/x/nat-walls.svg', '/ads.txt'];

describe('viewer request', () => {
  describe('with redirectTrailingSlash only', () => {
    const handler = handlerFor({ redirectTrailingSlash: true });

    it.each([
      ['/career/', '/career'],
      ['/blog/', '/blog'],
      ['/blog/bacteria-wars-turn-relay/', '/blog/bacteria-wars-turn-relay'],
      ['/blog//', '/blog'],
      ['//', '/'],
    ])('redirects %s permanently to %s', (uri, location) => {
      expect(locationOf(handler({ request: request(uri) }))).toBe(location);
    });

    it.each(['//evil.com/', '///evil.com/', '/\\evil.com/'])(
      'keeps the redirect of %s on this site',
      (uri) => {
        const location = locationOf(handler({ request: request(uri) }));

        expect(location).toBe('/evil.com');
        expect(new URL(location, 'https://wolsok.de/x').host).toBe('wolsok.de');
      }
    );

    it('keeps the query string, every value of a repeated key too', () => {
      const response = handler({
        request: request('/career/', {
          a: { value: '1' },
          b: { value: '2', multiValue: [{ value: '2' }, { value: '3' }] },
        }),
      });

      expect(locationOf(response)).toBe('/career?a=1&b=2&b=3');
    });

    it.each([...ASSETS, '/career'])('passes %s on unchanged', (uri) => {
      const original = request(uri);

      expect(handler({ request: original })).toBe(original);
    });
  });

  describe('with resolveFolderIndex only', () => {
    const handler = handlerFor({ resolveFolderIndex: true });

    it.each([
      ['/career', '/career/index.html'],
      [
        '/blog/bacteria-wars-turn-relay',
        '/blog/bacteria-wars-turn-relay/index.html',
      ],
      ['/career/', '/career/index.html'],
      ['/blog/x/', '/blog/x/index.html'],
    ])('serves %s from %s', (uri, resolved) => {
      expect(uriOf(handler({ request: request(uri) }))).toBe(resolved);
    });

    it('leaves the query string as it came', () => {
      const querystring = { a: { value: '1' } };

      const response = handler({ request: request('/career', querystring) });

      expect(response).toEqual({
        uri: '/career/index.html',
        querystring: { a: { value: '1' } },
      });
    });

    it.each(ASSETS)('passes %s on unchanged', (uri) => {
      expect(uriOf(handler({ request: request(uri) }))).toBe(uri);
    });
  });

  describe('with both', () => {
    const handler = handlerFor({
      redirectTrailingSlash: true,
      resolveFolderIndex: true,
    });

    it('redirects a trailing slash before resolving anything', () => {
      expect(locationOf(handler({ request: request('/career/') }))).toBe(
        '/career'
      );
    });

    it('serves the bare path from its folder index', () => {
      expect(uriOf(handler({ request: request('/career') }))).toBe(
        '/career/index.html'
      );
    });

    it.each(ASSETS)('passes %s on unchanged', (uri) => {
      expect(uriOf(handler({ request: request(uri) }))).toBe(uri);
    });
  });

  describe('with redirects', () => {
    const MANAGER = 'https://srv.adstxtmanager.com/19390/wolsok.de';
    const handler = handlerFor({
      redirects: { '/ads.txt': MANAGER },
      redirectTrailingSlash: true,
      resolveFolderIndex: true,
    });

    it('redirects the exact path permanently to its target', () => {
      expect(locationOf(handler({ request: request('/ads.txt') }))).toBe(
        MANAGER
      );
    });

    it('drops the query string', () => {
      const response = handler({
        request: request('/ads.txt', { a: { value: '1' } }),
      });

      expect(locationOf(response)).toBe(MANAGER);
    });

    it('leaves a different path to the other rules', () => {
      expect(locationOf(handler({ request: request('/ads.txt/') }))).toBe(
        '/ads.txt'
      );
      expect(uriOf(handler({ request: request('/ADS.txt') }))).toBe('/ADS.txt');
      expect(uriOf(handler({ request: request('/app-ads.txt') }))).toBe(
        '/app-ads.txt'
      );
      expect(uriOf(handler({ request: request('/career') }))).toBe(
        '/career/index.html'
      );
    });

    it('redirects with neither of the other options', () => {
      const only = handlerFor({ redirects: { '/ads.txt': MANAGER } });

      expect(locationOf(only({ request: request('/ads.txt') }))).toBe(MANAGER);
      expect(uriOf(only({ request: request('/career/') }))).toBe('/career/');
    });

    it('takes no path from the prototype of its table', () => {
      const only = handlerFor({ redirects: { '/ads.txt': MANAGER } });

      expect(uriOf(only({ request: request('/toString') }))).toBe('/toString');
      expect(uriOf(only({ request: request('constructor') }))).toBe(
        'constructor'
      );
    });
  });

  describe('without redirects', () => {
    // sha256 of the source each option set deployed before redirects existed
    // (#3466): every app without redirects keeps its function as it was.
    it.each<[ViewerRequestOptions, string]>([
      [{}, '315731ace7f5d386984724adb4659dcb53c03dc9b9f64b5eb2b7fc57b445cab3'],
      [
        { resolveFolderIndex: true },
        '69df13b5d63e6d6e15e2bacdd3e2ab4cff16e2a3d9fb7ca2fadfc2ad0b079dd1',
      ],
      [
        { redirectTrailingSlash: true },
        '790df1563dfafa21bcc91397a8a4d3caead7b4cbd35ab44170fb14926cb73e19',
      ],
      [
        { redirectTrailingSlash: true, resolveFolderIndex: true },
        'a00b45a59ed8649a8c12ba98adae4362cf1bd4da4844a01bae5f813a412293b4',
      ],
    ])('deploys the same source as before for %o', (options, sha256) => {
      const hash = (source: string): string =>
        createHash('sha256').update(source).digest('hex');

      expect(hash(viewerRequestSource(options))).toBe(sha256);
      expect(hash(viewerRequestSource({ ...options, redirects: {} }))).toBe(
        sha256
      );
    });
  });

  describe('servesFolderIndex', () => {
    const handler = handlerFor({ resolveFolderIndex: true });

    it.each([...ASSETS.slice(1), '/career', '/blog/x', '/v1.2', '/a.b/c'])(
      'agrees with the deployed function on %s',
      (uri) => {
        const resolved = uriOf(handler({ request: request(uri) })) !== uri;

        expect(servesFolderIndex(uri)).toBe(resolved);
      }
    );

    describe('with a trailing slash', () => {
      const redirecting = handlerFor({
        redirectTrailingSlash: true,
        resolveFolderIndex: true,
      });

      it.each(['/career/', '/career//', '/blog/v1.2/', '/a.b/c/'])(
        'answers %s as the page the deployed function redirects it to',
        (uri) => {
          const target = locationOf(redirecting({ request: request(uri) }));
          const resolved =
            uriOf(redirecting({ request: request(target) })) !== target;

          expect(servesFolderIndex(uri)).toBe(resolved);
        }
      );

      it('keeps the root served', () => {
        expect(servesFolderIndex('/')).toBe(true);
      });
    });
  });
});
