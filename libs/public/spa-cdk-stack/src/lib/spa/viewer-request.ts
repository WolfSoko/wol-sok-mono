/** What the viewer-request CloudFront Function of a SPA does. */
export interface ViewerRequestOptions {
  /** See `SpaProps.redirects`. */
  redirects?: Record<string, string>;
  /** See `SpaProps.redirectTrailingSlash`. */
  redirectTrailingSlash?: boolean;
  /** See `SpaProps.resolveFolderIndex`. */
  resolveFolderIndex?: boolean;
}

/**
 * Whether `resolveFolderIndex` serves the page at `path` from its
 * `index.html`: no `.` in its last segment. `path` is a URL path with a
 * leading `/` (`/blog/v1.2`). It judges the page's bare URL, so a trailing `/`
 * is ignored: `redirectTrailingSlash` sends `/blog/v1.2/` to `/blog/v1.2`, the
 * page's one URL (without that option the function would still serve the
 * slashed path from `index.html` below it). The deployed function holds the
 * same rule in ES5, and the spec checks that both agree.
 */
export function servesFolderIndex(path: string): boolean {
  const page = withoutTrailingSlashes(path);
  return page.indexOf('.', page.lastIndexOf('/')) < 0;
}

/** `path` without its trailing `/`s, keeping the first character (`/`). */
function withoutTrailingSlashes(path: string): string {
  let end = path.length;
  while (end > 1 && path.charAt(end - 1) === '/') {
    end--;
  }
  return path.slice(0, end);
}

/** The call into `exactRedirect` at the top of `handler`. */
const EXACT_REDIRECT_CALL = `
  var redirect = exactRedirect(uri);
  if (redirect) {
    return redirect;
  }`;

/**
 * The source of the CloudFront Function behind `SpaProps.redirectTrailingSlash`
 * and `SpaProps.resolveFolderIndex`, for runtime `cloudfront-js-2.0` (plain
 * ES5). A cache behaviour takes one function per event, so both options share
 * it, each as a literal switch at its top. Kept as source text, so the spec
 * runs exactly the code that is deployed.
 *
 * A path ending in `/` (other than `/`) is redirected to the path without it
 * or, without that option, served from its `index.html`; an extension-less
 * path (no `.` in its last segment) is served from `<path>/index.html`. The
 * redirect keeps a single leading slash, so it never leaves the site.
 *
 * `redirects` adds a table of exact paths, checked before everything else
 * and answered with a 301 to their absolute target, query string dropped.
 * Without it (or empty) the source is exactly what it was before the option
 * existed, so a site without redirects keeps its deployed function.
 */
export function viewerRequestSource({
  redirects = {},
  redirectTrailingSlash = false,
  resolveFolderIndex = false,
}: ViewerRequestOptions): string {
  const hasRedirects = Object.keys(redirects).length > 0;
  return `${hasRedirects ? exactRedirectsSource(redirects) : ''}
var REDIRECT_TRAILING_SLASH = ${redirectTrailingSlash};
var RESOLVE_FOLDER_INDEX = ${resolveFolderIndex};

function handler(event) {
  var request = event.request;
  var uri = request.uri;${hasRedirects ? EXACT_REDIRECT_CALL : ''}
  if (uri.length < 2) {
    return request;
  }
  if (uri.charAt(uri.length - 1) === '/') {
    if (REDIRECT_TRAILING_SLASH) {
      return redirectToBarePath(request);
    }
    if (RESOLVE_FOLDER_INDEX) {
      request.uri = uri + 'index.html';
    }
    return request;
  }
  if (RESOLVE_FOLDER_INDEX && uri.indexOf('.', uri.lastIndexOf('/')) < 0) {
    request.uri = uri + '/index.html';
  }
  return request;
}

function redirectToBarePath(request) {
  // One leading slash only: '//evil.com' would leave the site.
  var path = '/' + request.uri.replace(/^[\\/\\\\]+/, '').replace(/\\/+$/, '');
  var query = [];
  Object.keys(request.querystring).forEach(function (key) {
    var entry = request.querystring[key];
    var values = entry.multiValue || [entry];
    values.forEach(function (item) {
      query.push(key + '=' + item.value);
    });
  });
  return {
    statusCode: 301,
    statusDescription: 'Moved Permanently',
    headers: {
      location: { value: query.length ? path + '?' + query.join('&') : path },
    },
  };
}
`;
}

/**
 * The table of `redirects` and its lookup, in ES5. Own keys only, so
 * `/toString` is no redirect.
 */
function exactRedirectsSource(redirects: Record<string, string>): string {
  return `
var EXACT_REDIRECTS = ${JSON.stringify(redirects)};

function exactRedirect(uri) {
  if (!Object.prototype.hasOwnProperty.call(EXACT_REDIRECTS, uri)) {
    return null;
  }
  return {
    statusCode: 301,
    statusDescription: 'Moved Permanently',
    headers: { location: { value: EXACT_REDIRECTS[uri] } },
  };
}
`;
}
