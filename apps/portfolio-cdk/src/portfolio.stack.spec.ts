import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ADS_TXT_MANAGER_URL,
  ADS_TXT_REDIRECT_ON,
  createPortfolioStack,
} from './portfolio.stack';

describe('createPortfolioStack', () => {
  let buildOutput: string;

  function file(path: string): void {
    mkdirSync(join(buildOutput, path, '..'), { recursive: true });
    writeFileSync(join(buildOutput, path), `<html>${path}</html>`);
  }

  function synthesize(adsTxtRedirect?: boolean): Template {
    return Template.fromStack(
      createPortfolioStack(new App(), buildOutput, { adsTxtRedirect })
    );
  }

  beforeEach(() => {
    buildOutput = mkdtempSync(join(tmpdir(), 'portfolio-build-'));
    file('index.html');
    file('main-ABC123.js');
    file('career/index.html');
    file('privacy/index.html');
    file('404/index.html');
    file('blog/index.html');
    file('blog/bacteria-wars-turn-relay/index.html');
    file('blog/bacteria-wars-turn-relay/nat-walls.svg');
  });

  afterEach(() => rmSync(buildOutput, { recursive: true, force: true }));

  it('uploads each page once, under the key the build wrote, no-cache', () => {
    const deployments = Object.values(
      synthesize().findResources('Custom::CDKBucketDeployment')
    ).map(({ Properties }) => Properties);

    expect(
      deployments.filter(
        ({ SystemMetadata }) => SystemMetadata?.['content-type'] !== undefined
      )
    ).toEqual([]);
    // The main upload, index.html and the no-cache files (pages included).
    expect(deployments).toHaveLength(3);
    expect(
      deployments.filter(
        ({ SystemMetadata }) => SystemMetadata?.['cache-control'] === 'no-cache'
      )
    ).toHaveLength(2);
  });

  it('answers every miss with the prerendered not-found page and status 404', () => {
    synthesize().hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CustomErrorResponses: [403, 404].map((code) =>
          Match.objectLike({
            ErrorCode: code,
            ResponseCode: 404,
            ResponsePagePath: '/404/index.html',
          })
        ),
      }),
    });
  });

  it('refuses a build without the not-found page', () => {
    rmSync(join(buildOutput, '404'), { recursive: true });

    expect(synthesize).toThrow(/notFoundPage "404\/index.html"/);
  });

  it('resolves folder indexes and redirects trailing-slash paths with one viewer-request CloudFront Function', () => {
    const template = synthesize();

    template.resourceCountIs('AWS::CloudFront::Function', 1);
    template.hasResourceProperties('AWS::CloudFront::Function', {
      FunctionCode: Match.stringLikeRegexp('REDIRECT_TRAILING_SLASH = true;'),
    });
    template.hasResourceProperties('AWS::CloudFront::Function', {
      FunctionCode: Match.stringLikeRegexp('RESOLVE_FOLDER_INDEX = true;'),
    });
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        DefaultCacheBehavior: Match.objectLike({
          FunctionAssociations: [
            Match.objectLike({ EventType: 'viewer-request' }),
          ],
        }),
      }),
    });
  });

  describe('ads.txt (#3466)', () => {
    function functionCode(template: Template): string {
      const [viewerRequest] = Object.values(
        template.findResources('AWS::CloudFront::Function')
      );
      return viewerRequest['Properties'].FunctionCode;
    }

    it("keeps serving the static ads.txt until step 2 points it to Ezoic's manager", () => {
      expect(ADS_TXT_REDIRECT_ON).toBe(false);
      expect(functionCode(synthesize())).not.toContain('EXACT_REDIRECTS');
    });

    it("redirects /ads.txt to Ezoic's ads.txt manager when switched on", () => {
      expect(ADS_TXT_MANAGER_URL).toBe(
        'https://srv.adstxtmanager.com/19390/wolsok.de'
      );
      expect(functionCode(synthesize(true))).toContain(
        `var EXACT_REDIRECTS = {"/ads.txt":"${ADS_TXT_MANAGER_URL}"};`
      );
    });
  });
});
