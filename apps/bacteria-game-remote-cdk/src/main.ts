import { createCdkApp, US_EAST_1, wolsokEnv } from '@wolsok/infra-cdk-app';
import { addFirebaseDomain } from '@wolsok/infra-firebase-domain-cdk';
import { Stack } from 'aws-cdk-lib';

const app = createCdkApp('BacteriaGame');

// The game is on Firebase Hosting at bacteria-wars.wolsok.de (ADR 0008). The
// old site at bacteria-game.wolsok.de is gone: this stack, under its old
// name, only holds the new domain's record, which keeps the id it has had
// since the old site shared the stack.
const stack = new Stack(app, 'BacteriaGame', {
  env: wolsokEnv(US_EAST_1),
});

addFirebaseDomain(stack, {
  domain: 'bacteria-wars.wolsok.de',
  site: 'bacteria-wars',
});
