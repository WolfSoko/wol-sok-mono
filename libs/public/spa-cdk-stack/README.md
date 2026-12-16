# spa-cdk-stack

This is a stack for deploying a single page application (SPA) stack to AWS using AWS CDK.
It creates an S3 bucket and a CloudFront distribution to serve the SPA.

Features are:

- Deployment of your build files to the S3 bucket.
- CloudFront invalidation with every deployment; the deploy only waits for the
  one issued with index.html, the last upload
- Creation of a certificate for your domain. CloudFront only takes certificates
  from us-east-1, so in any other region `SpaStack` puts it into a second stack,
  `<name>Certificate` in us-east-1, referenced across regions. Deploy such an
  app with `cdk deploy --all`, or name the SPA stack, and bootstrap both
  regions.
- Redirect from HTTP to HTTPS with an ACM certificate.
- Route53 alias record creation,
- Optionally, a permanent redirect from `/path/` to `/path`, folder indexes
  for prerendered pages and a not-found page with status 404.

## Usage

`SpaStack` is a stack holding one `SpaConstruct`. Use it as is, or extend it and
call `this.spa.addExtraAssets(...)` to deploy further files with their own cache
headers:

```ts
new SpaStack(app, 'MyApp', {
  env: { region: 'eu-central-1', account: '123456789012' },
  buildOutputPath: 'dist/apps/my-app',
  domainName: 'my-app.example.com',
  noCacheFiles: ['remoteEntry.json'],
});
```

Hashed bundles get a one year `max-age`. Files that keep their names across
releases go into `noCacheFiles`, and files that need another header or content
type go into `cacheOverrides`. Both take globs relative to `buildOutputPath`.
Those files are left out of the main upload, so each file is uploaded once with
one header.

Every `index.html` keeps its name across releases, so each one is uploaded
with `no-cache` without an entry in `noCacheFiles`: the root `index.html` on
its own, last, and every nested `<folder>/index.html`, at any depth
(`docs/index.html`, `blog/post/index.html`), with the `noCacheFiles`. A nested
`index.html` a `cacheOverrides` glob also matches is uploaded twice, and the
override's header wins. The construct finds them by reading `buildOutputPath`
at synth, following links as `Source.asset` copies them: a link pointing
outside `buildOutputPath` is followed, one inside it is not. A page folder whose name holds a glob
character (`*?[]{}`, say `blog/[slug]/index.html`) fails the synth with
`Wildcards are only supported in the last segment`, since its upload could not
name it. Without `resolveFolderIndex`, versions up to 1.6.2 left such a page,
like every nested `index.html` not named in `noCacheFiles` or `cacheOverrides`,
out of the bucket without a word.
The build output goes up first, then the overrides and extra assets, and
`index.html` last, so it never points at a bundle that is not there yet. No
upload prunes the bucket, so tabs still running an older release keep finding
its bundles:

```ts
new SpaStack(app, 'MyApp', {
  // ...
  noCacheFiles: ['remoteEntry.json', 'assets/federation.manifest*.json'],
  cacheOverrides: [
    {
      files: ['wasm/*.wasm'],
      cacheControl: CacheControl.maxAge(Duration.days(1)),
      contentType: 'application/wasm',
    },
  ],
});
```

Each `addExtraAssets` call is one deployment, which unpacks all its sources into
one folder. So a file and a path below it, such as a page uploaded under its bare
path `blog` and another under `blog/first-post`, cannot share a call: the
construct throws at synth (prerendered pages need no such uploads with
`resolveFolderIndex`, below). Add the deeper paths in a call of their own:

```ts
stack.spa.addExtraAssets(
  [Source.data('blog', blogHtml)],
  CacheControl.noCache()
);
stack.spa.addExtraAssets(
  [Source.data('blog/first-post', postHtml)],
  CacheControl.noCache()
);
```

CloudFront in front of S3 resolves no folder index, so a prerendered page at
`about/index.html` would answer `/about` with the `index.html` fallback. Set
`resolveFolderIndex: true` and a viewer-request CloudFront Function serves an
extension-less path (no `.` in its last segment) from its `index.html`, while
the browser keeps `/about`; the page needs no second upload under its bare path.
Add `redirectTrailingSlash: true` to redirect `/about/` to `/about`, so each
page keeps one URL:

```ts
new SpaStack(app, 'Site', {
  // ...
  resolveFolderIndex: true,
  redirectTrailingSlash: true,
});
```

Both options share one function, as a cache behaviour takes one per event; see
their doc comments.

Every `<page>/index.html` is uploaded with `no-cache` with or without the
option (see above), so a release reaches each page at once. With
`resolveFolderIndex`, a page whose
folder name holds a `.` (`blog/v1.2/index.html`) fails the synth, as
`/blog/v1.2` looks like a file and would never be served from its `index.html`.
`servesFolderIndex(path)` is the deployed function's rule in TypeScript; it
takes a URL path with a leading `/` (`/blog/v1.2`) and judges the page's bare
URL, ignoring a trailing `/`, so `/blog/v1.2/`, which `redirectTrailingSlash` sends to `/blog/v1.2`, gets
the same answer.

Behind Origin Access Control S3 answers `403` for every key it does not have,
and by default the distribution turns that into `index.html` with status `200`,
so a SPA's router can take any path. A prerendered site has a file for every
page, so a miss is a wrong URL: name a page of the build output in
`notFoundPage`, and every miss gets that page with status `404` instead, while
the browser keeps the URL. Synth fails when the page is not in
`buildOutputPath`:

```ts
new SpaStack(app, 'Site', {
  // ...
  resolveFolderIndex: true,
  notFoundPage: '404/index.html',
});
```

## Building

## Running unit tests

Run `nx test spa-cdk-stack` to execute the unit tests via [Vitest](https://vitest.dev/).
