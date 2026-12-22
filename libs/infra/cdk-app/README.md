# infra-cdk-app

The bootstrap every CDK app of the workspace (`apps/*-cdk`) shares:

- `createCdkApp(name)`: the `App`, tagging every resource with `app=<name>`
  and `version=<RELEASE_VERSION>` (the deploy executor sets the variable; the
  process exits without it).
- `wolsokEnv(region: WolsokRegion)`: a stack's `env` in the workspace account
  (`WOLSOK_AWS_ACCOUNT`), with `EU_CENTRAL_1` or `US_EAST_1`.
- `envOrDie(key)`: an environment variable, or exit code 1.

```ts
const app = createCdkApp('Pacetrainer');
const stack = new Stack(app, 'Pacetrainer', { env: wolsokEnv(US_EAST_1) });
```

The published `@wolsok/spa-cdk-stack` keeps its own `envOrDie` for its npm
consumers; inside the workspace use this one.

Tag `infra-shared`, so the `infra` apps may use it. Test: `npx nx test infra-cdk-app`.
