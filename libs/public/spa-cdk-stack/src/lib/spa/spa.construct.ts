import { CfnOutput, Duration, RemovalPolicy } from 'aws-cdk-lib';
import {
  Certificate,
  CertificateValidation,
  ICertificate,
} from 'aws-cdk-lib/aws-certificatemanager';
import {
  AllowedMethods,
  Distribution,
  ErrorResponse,
  FunctionCode,
  FunctionAssociation,
  FunctionEventType,
  FunctionRuntime,
  Function as CloudFrontFunction,
  HttpVersion,
  ResponseHeadersPolicy,
  SecurityPolicyProtocol,
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import {
  ARecord,
  HostedZone,
  IHostedZone,
  RecordTarget,
} from 'aws-cdk-lib/aws-route53';
import { CloudFrontTarget } from 'aws-cdk-lib/aws-route53-targets';
import { BlockPublicAccess, Bucket, IBucket } from 'aws-cdk-lib/aws-s3';
import {
  BucketDeployment,
  CacheControl,
  ISource,
  Source,
} from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';
import { existsSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { assertNoFileIsAnotherSourcesFolder } from './deployment-sources';
import { resolvableFolderIndexes } from './folder-index-pages';
import { ViewerRequestOptions, viewerRequestSource } from './viewer-request';

export interface SpaProps {
  domainName: string;
  buildOutputPath: string;
  bucketRemovalPolicy?: RemovalPolicy;
  extraAllowedOrigins?: string[];
  /**
   * The certificate of the distribution, which CloudFront only takes from
   * us-east-1. Without it the construct creates one, so it must then sit in a
   * us-east-1 stack. SpaStack passes one when its region is another.
   */
  certificate?: ICertificate;
  /**
   * Files that keep their names across releases, such as a service worker,
   * its ngsw.json or an import map, as globs relative to buildOutputPath.
   * They are served with no-cache instead of the one year max-age the hashed
   * bundles get, and are uploaded after those bundles.
   */
  noCacheFiles?: string[];
  /**
   * Files that get their own Cache-Control, and optionally Content-Type,
   * instead of the one year max-age, as globs relative to buildOutputPath.
   * Like noCacheFiles, they are left out of the main deployment and uploaded
   * after it, so each file is written once with one header. Keep the globs
   * of different entries disjoint: a file matched twice is uploaded twice and
   * the later header wins. Wildcards may only appear in the last segment.
   */
  cacheOverrides?: CacheOverride[];
  /**
   * Answer a path ending in `/` (other than `/`) with a permanent redirect to
   * the path without it, query string kept, so `/about/` goes to `/about`
   * instead of falling back to index.html. Pair it with resolveFolderIndex
   * for prerendered pages, so the target resolves. Takes the default
   * behaviour's viewer-request slot, which it shares with resolveFolderIndex.
   * @default false
   */
  redirectTrailingSlash?: boolean;
  /**
   * Exact request paths answered with a permanent redirect to an absolute
   * `https://` URL, query string dropped, such as `/ads.txt` to an ads.txt
   * manager. Checked before redirectTrailingSlash and resolveFolderIndex, in
   * the default behaviour's viewer-request function they share. A key must
   * start with `/` and is matched exactly (`/ads.txt/` is not `/ads.txt`).
   * Synth fails for another key or a target that is not `https://`.
   * @default no redirects
   */
  redirects?: Record<string, string>;
  /**
   * Serve an extension-less path (no `.` in its last segment) from its folder
   * index, `/about` from `about/index.html`, as CloudFront with an S3 origin
   * resolves none itself; the browser keeps the URL. A path ending in `/` is
   * served from `index.html` below it, unless redirectTrailingSlash redirects
   * it first. For prerendered sites, whose pages then need no upload under
   * their bare path. Takes the default behaviour's viewer-request slot, which
   * it shares with redirectTrailingSlash.
   *
   * Every `<page>/index.html` below buildOutputPath, at any depth, is then
   * served with no-cache like the root index.html, so a page needs no entry
   * in noCacheFiles. A page a cacheOverrides glob also matches is uploaded
   * twice, and the override's header wins. Synth fails for a page whose
   * folder name holds a `.` (`blog/v1.2/index.html`), which the function
   * would never resolve.
   * @default false
   */
  resolveFolderIndex?: boolean;
  /**
   * A page of the build output, relative to buildOutputPath (`404/index.html`),
   * that answers every path S3 has no key for, with status 404. For
   * prerendered sites, whose pages all exist as files, so a miss is a wrong
   * URL rather than a client-side route. Without it a miss falls back to
   * index.html with 200, which a SPA's own router needs. Synth fails when the
   * page is not in the build output.
   */
  notFoundPage?: string;
}

interface DeploymentOptions {
  /** @default one year max-age */
  cacheControl?: CacheControl;
  contentType?: string;
}

export interface CacheOverride {
  /** Globs relative to buildOutputPath, e.g. `assets/manifest*.json`. */
  files: string[];
  cacheControl: CacheControl;
  contentType?: string;
}

/**
 * Exclude globs that keep only `files`. '**' also skips every folder as a
 * whole, so the folders above a nested file are re-included first, and
 * `<glob>/**` keeps the contents of a glob that names a folder.
 */
function onlyInclude(files: string[]): string[] {
  const included = new Set<string>();
  for (const file of files) {
    const folders = file.split('/').slice(0, -1);
    if (folders.some((folder) => /[*?[\]{}]/.test(folder))) {
      // Re-including a folder wildcard such as `assets/*` would also bring
      // back the files it matches, so they would be uploaded twice again.
      throw new Error(
        `Wildcards are only supported in the last segment: ${file}`
      );
    }
    folders.forEach((_, i) => included.add(folders.slice(0, i + 1).join('/')));
    included.add(file);
    included.add(file + '/**');
  }
  return ['**', ...[...included].map((glob) => '!' + glob)];
}

/**
 * The names the certificate of a SPA covers: the main domain, and the site
 * domain as well when it is a subdomain.
 */
export function certificateDomainNames(domainName: string): string[] {
  const mainDomain = domainName.split('.').slice(-2).join('.');
  return mainDomain === domainName ? [mainDomain] : [mainDomain, domainName];
}

/** How long CloudFront caches an error response; every deployment invalidates it. */
const ERROR_RESPONSE_TTL = Duration.minutes(30);

/**
 * What CloudFront answers for a key S3 does not have. Behind Origin Access
 * Control S3 answers 403 for it (404 where the bucket policy grants
 * s3:ListBucket). Without a not-found page a miss gets index.html with 200,
 * so a SPA's router can take the path; with one, the page and 404.
 */
function errorResponses(
  buildOutputPath: string,
  notFoundPage?: string
): ErrorResponse[] {
  if (notFoundPage === undefined) {
    return [
      {
        httpStatus: 403,
        responseHttpStatus: 200,
        responsePagePath: '/index.html',
        ttl: ERROR_RESPONSE_TTL,
      },
    ];
  }
  assertIsBuiltPage(buildOutputPath, notFoundPage);
  return [403, 404].map((httpStatus) => ({
    httpStatus,
    responseHttpStatus: 404,
    responsePagePath: `/${notFoundPage}`,
    ttl: ERROR_RESPONSE_TTL,
  }));
}

function assertIsBuiltPage(buildOutputPath: string, page: string): void {
  const root = resolve(buildOutputPath);
  const file = resolve(root, page);
  if (page.startsWith('/') || !file.startsWith(root + sep)) {
    throw new Error(
      `notFoundPage "${page}" must be a path inside buildOutputPath, without a leading "/".`
    );
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    throw new Error(
      `notFoundPage "${page}" is not a file in the build output ${buildOutputPath}.`
    );
  }
}

const defaultBucketRemovalPolicy: RemovalPolicy = RemovalPolicy.DESTROY;

/**
 * SPA infrastructure, which deploys spa content to an S3 bucket.
 *
 * The spa redirects from HTTP to HTTPS, uses a CloudFront distribution,
 * Route53 alias record,
 * and ACM certificate.
 */
export class SpaConstruct extends Construct {
  private bucketDeployments: BucketDeployment[] = [];
  private readonly indexDeployment: BucketDeployment;
  private lastUpload: BucketDeployment;
  private readonly bucket: Bucket;
  private readonly distribution: Distribution;

  constructor(
    parent: Construct,
    private readonly spaName: string,
    props: SpaProps
  ) {
    super(parent, spaName);
    const removalPolicy: RemovalPolicy =
      props.bucketRemovalPolicy ?? defaultBucketRemovalPolicy;
    const { buildOutputPath, cacheOverrides = [] } = props;
    const noCacheFiles = [
      ...(props.noCacheFiles ?? []),
      ...(props.resolveFolderIndex
        ? resolvableFolderIndexes(buildOutputPath)
        : []),
    ];
    const overrides: CacheOverride[] = [
      ...(noCacheFiles.length > 0
        ? [{ files: noCacheFiles, cacheControl: CacheControl.noCache() }]
        : []),
      ...cacheOverrides,
    ];

    const { mainDomain, siteDomain } = this.extractDomains(props.domainName);

    const zone = HostedZone.fromLookup(this, spaName, {
      privateZone: false,
      domainName: mainDomain,
    });

    new CfnOutput(this, `${spaName}-Site:`, { value: 'https://' + siteDomain });

    const certificate: ICertificate =
      props.certificate ??
      this.createCertificate(zone, ...certificateDomainNames(siteDomain));

    this.bucket = this.createBucket(siteDomain, removalPolicy);

    this.distribution = this.createDistribution(
      siteDomain,
      certificate,
      this.bucket,
      props
    );
    this.createARecord(siteDomain, this.distribution, zone);

    // No deployment prunes: a pruning sync of index.html alone would delete
    // every other file, and an upload whose asset did not change is not run
    // again to restore it. Old bundles stay for tabs still running them.
    // The first deployment owns the handler that all of them share, so the
    // build output comes first and index.html, which waits for the rest, second.
    // Every deployment invalidates the distribution when its content changed,
    // but only the last one, index.html, waits for its invalidation: one wait
    // at the end instead of one per deployment.
    this.lastUpload = this.createBucketDeployment([
      Source.asset(buildOutputPath, {
        exclude: ['index.html', ...overrides.flatMap(({ files }) => files)],
      }),
    ]);
    this.bucketDeployments.push(this.lastUpload);

    // index.html goes last, once every file it points at is uploaded.
    this.indexDeployment = this.createBucketDeployment(
      [Source.asset(buildOutputPath, { exclude: ['**', '!index.html'] })],
      { cacheControl: CacheControl.noCache() },
      true
    );
    this.bucketDeployments.push(this.indexDeployment);
    this.indexDeployment.node.addDependency(this.lastUpload);

    for (const { files, cacheControl, contentType } of overrides) {
      this.addUpload(
        [Source.asset(buildOutputPath, { exclude: onlyInclude(files) })],
        { cacheControl, contentType }
      );
    }
  }

  /**
   * Add some additional assets to the bucket of the SPA, uploaded after the
   * build output and before index.html. Use it for files that are not in
   * buildOutputPath; for those that are, use noCacheFiles or cacheOverrides,
   * or they are uploaded twice.
   *
   * All assets of one call go into one deployment, which unpacks them into
   * one folder: a file and a path below it, such as `Source.data('blog', …)`
   * and `Source.data('blog/first-post', …)`, cannot share a call. Such a call
   * throws at synth, after the rejected deployment joined the construct, so
   * the construct is no longer usable; add the deeper paths in a call of
   * their own.
   */
  public addExtraAssets(
    assets: ISource[],
    cacheControl?: CacheControl,
    contentType?: string
  ): void {
    this.addUpload(assets, { cacheControl, contentType });
  }

  /** Adds a deployment that runs after the uploads so far and before index.html. */
  private addUpload(sources: ISource[], options: DeploymentOptions): void {
    const deployment = this.createBucketDeployment(sources, options);
    assertNoFileIsAnotherSourcesFolder(deployment);
    deployment.node.addDependency(this.lastUpload);
    this.lastUpload = deployment;
    this.bucketDeployments.push(deployment);
    this.indexDeployment.node.addDependency(deployment);
  }

  private createBucket(
    siteDomain: string,
    removalPolicy: RemovalPolicy = RemovalPolicy.DESTROY
  ): Bucket {
    // Content bucket
    const siteBucket = new Bucket(this, `Bucket`, {
      websiteIndexDocument: 'index.html',
      websiteErrorDocument: 'index.html',
      bucketName: `${siteDomain}-spa-data`,
      publicReadAccess: false,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      /**
       * The default removal policy is RETAIN, which means that cdk destroy will not attempt to delete
       * the new bucket, and it will remain in your account until manually deleted. By setting the policy to
       * DESTROY, cdk destroy will attempt to delete the bucket, but will error if the bucket is not empty.
       */
      removalPolicy: removalPolicy,

      /**
       * For sample purposes only, if you create an S3 bucket then populate it, stack destruction fails.  This
       * setting will enable full cleanup of the demo.
       */
      autoDeleteObjects: removalPolicy === RemovalPolicy.DESTROY, // Danger not recommended for production code
    });

    new CfnOutput(this, `${siteDomain}-Bucket`, {
      value: siteBucket.bucketName,
    });
    return siteBucket;
  }

  private createCertificate(
    zone: IHostedZone,
    ...domainNames: string[]
  ): Certificate {
    const [mainDomain, ...restofDomains] = domainNames;

    // TLS certificate
    const certificate = new Certificate(this, 'Certificate', {
      validation: CertificateValidation.fromDns(zone),
      domainName: mainDomain,
      subjectAlternativeNames: restofDomains,
    });

    new CfnOutput(this, `${this.spaName}-sCertificate`, {
      value: certificate.certificateArn,
    });
    return certificate;
  }

  private createDistribution(
    siteDomain: string,
    certificate: ICertificate,
    siteBucket: IBucket,
    {
      buildOutputPath,
      extraAllowedOrigins = [],
      redirects,
      redirectTrailingSlash,
      resolveFolderIndex,
      notFoundPage,
    }: Pick<
      SpaProps,
      | 'buildOutputPath'
      | 'extraAllowedOrigins'
      | 'redirects'
      | 'redirectTrailingSlash'
      | 'resolveFolderIndex'
      | 'notFoundPage'
    >
  ): Distribution {
    const responseHeadersPolicy = new ResponseHeadersPolicy(
      this,
      'ResponseHeadersPolicy',
      {
        corsBehavior: {
          accessControlAllowCredentials: false,
          accessControlAllowOrigins: [
            ...extraAllowedOrigins,
            'https://' + siteDomain,
            'http://localhost',
            'http://127.0.0.1',
          ],
          accessControlAllowMethods: ['GET', 'HEAD', 'OPTIONS'],
          accessControlAllowHeaders: ['*'],
          originOverride: true,
        },
      }
    );
    // CloudFront distribution that provides HTTPS
    const distribution = new Distribution(this, 'Distribution', {
      certificate: certificate,
      defaultRootObject: 'index.html',
      domainNames: [siteDomain],
      httpVersion: HttpVersion.HTTP2_AND_3,
      minimumProtocolVersion: SecurityPolicyProtocol.TLS_V1_2_2021,
      errorResponses: errorResponses(buildOutputPath, notFoundPage),
      defaultBehavior: {
        responseHeadersPolicy,
        origin: S3BucketOrigin.withOriginAccessControl(siteBucket),
        compress: true,
        allowedMethods: AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        functionAssociations: this.viewerRequestAssociations({
          redirects,
          redirectTrailingSlash,
          resolveFolderIndex,
        }),
      },
    });
    new CfnOutput(this, `${this.spaName}-DistributionId`, {
      value: distribution.distributionId,
    });
    return distribution;
  }

  /** The viewer-request function the options share, or none without them. */
  private viewerRequestAssociations(
    options: ViewerRequestOptions
  ): FunctionAssociation[] | undefined {
    const redirectPaths = Object.keys(options.redirects ?? {});
    checkRedirects(options.redirects ?? {});
    const tasks = [
      // CloudFront allows 128 characters of comment: count, never list.
      redirectPaths.length > 0 &&
        `redirects ${redirectPaths.length} exact path${redirectPaths.length > 1 ? 's' : ''}`,
      options.redirectTrailingSlash && 'redirects /path/ to /path',
      options.resolveFolderIndex && 'serves /path from /path/index.html',
    ].filter(Boolean);
    if (tasks.length === 0) {
      return undefined;
    }
    const viewerRequest = new CloudFrontFunction(this, 'ViewerRequest', {
      code: FunctionCode.fromInline(viewerRequestSource(options)),
      runtime: FunctionRuntime.JS_2_0,
      comment: `Viewer request: ${tasks.join(', ')}`,
    });
    return [
      { eventType: FunctionEventType.VIEWER_REQUEST, function: viewerRequest },
    ];
  }

  private createARecord(
    siteDomain: string,
    distribution: Distribution,
    zone: IHostedZone
  ): void {
    // Route53 alias record for the CloudFront distribution
    new ARecord(this, 'SiteAliasRecord', {
      recordName: siteDomain,
      target: RecordTarget.fromAlias(new CloudFrontTarget(distribution)),
      zone,
    });
    new CfnOutput(this, `${this.spaName}-ARecord`, { value: siteDomain });
  }

  private createBucketDeployment(
    sources: ISource[],
    {
      cacheControl = CacheControl.maxAge(Duration.days(365)),
      contentType,
    }: DeploymentOptions = {},
    waitForDistributionInvalidation = false
  ): BucketDeployment {
    return new BucketDeployment(
      this,
      'DeployWithInvalidation' + (this.bucketDeployments.length + 1),
      {
        sources,
        destinationBucket: this.bucket,
        distribution: this.distribution,
        distributionPaths: ['/*'],
        waitForDistributionInvalidation,
        prune: false,
        memoryLimit: 1024,
        cacheControl: [cacheControl],
        contentType,
      }
    );
  }

  private extractDomains(domainName: string): {
    subDomainWildcard: string;
    mainDomain: string;
    siteDomain: string;
  } {
    // extract main domain
    const siteDomain = domainName;
    const mainDomain = domainName.split('.').slice(-2).join('.');
    const subDomainWildcard: string =
      mainDomain === siteDomain ? mainDomain : `*.${mainDomain}`;

    // inform user about domain handling
    if (mainDomain !== siteDomain) {
      console.warn(
        `The domain ${siteDomain} is not a top level domain. The certificate will be created for *.${mainDomain}`
      );
    }
    return { siteDomain, mainDomain, subDomainWildcard };
  }
}

/** Refuses a `redirects` key that is no absolute path, or a target off https. */
function checkRedirects(redirects: Record<string, string>): void {
  for (const [path, target] of Object.entries(redirects)) {
    if (!path.startsWith('/')) {
      throw new Error(
        `redirects: the path "${path}" must start with "/" (it is matched exactly).`
      );
    }
    if (!target.startsWith('https://')) {
      throw new Error(
        `redirects: the target of "${path}" must be an absolute https:// URL, not "${target}".`
      );
    }
  }
}
