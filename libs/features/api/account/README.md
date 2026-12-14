# feat-api-account

The signed-in account as a port: `ACCOUNT` (an `InjectionToken<Account>`) with the account's `uid` as a signal and `signIn()`.

A feature that stores data per user injects it optionally and offers saving only where an app provides it. The lib holds no Firebase code, so a feature importing it loads no authentication; the shell provides it with `provideFirebaseAccount()` from `@wolsok/feat-api-auth`.
