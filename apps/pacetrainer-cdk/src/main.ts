import { createCdkApp, US_EAST_1, wolsokEnv } from '@wolsok/infra-cdk-app';
import { addFirebaseDomain } from '@wolsok/infra-firebase-domain-cdk';
import { Stack } from 'aws-cdk-lib';

const app = createCdkApp('Pacetrainer');

// Pacetrainer is on Firebase Hosting (site pacetrainer-ef5b4) at
// pacetrainer.wolsok.de, since pace-trainer.com went on registrar hold
// (#3286). This stack holds only the domain's record.
const stack = new Stack(app, 'Pacetrainer', {
  env: wolsokEnv(US_EAST_1),
});

addFirebaseDomain(stack, {
  domain: 'pacetrainer.wolsok.de',
  site: 'pacetrainer-ef5b4',
});
