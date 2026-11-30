import { addFirebaseDomain } from '@wolsok/shared-firebase-domain-cdk';
import { envOrDie } from '@wolsok/spa-cdk-stack';
import { App, Stack, Tags } from 'aws-cdk-lib';

const app = new App();

// Pacetrainer is on Firebase Hosting (site pacetrainer-ef5b4) at
// pacetrainer.wolsok.de, since pace-trainer.com went on registrar hold
// (#3286). This stack holds only the domain's record.
const stack = new Stack(app, 'Pacetrainer', {
  env: {
    region: 'us-east-1',
    account: '088632064895',
  },
});

addFirebaseDomain(stack, {
  domain: 'pacetrainer.wolsok.de',
  site: 'pacetrainer-ef5b4',
});

const tags: Tags = Tags.of(app);
tags.add('app', 'Pacetrainer');
tags.add('version', envOrDie('RELEASE_VERSION'));
