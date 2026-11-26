# pocket-patterns

Small frontend patterns I keep coming back to. Each folder solves one real problem, explains the choices behind it and comes with tests.

| Pattern | What it solves |
| --- | --- |
| [cross-tab-notification-sync](./cross-tab-notification-sync) | Mark a notification as read in one tab and see it read in every other tab, using `BroadcastChannel`. |

## Running the tests

```sh
npm install
npm test
npm run typecheck
```

Requires Node 20 or newer.
