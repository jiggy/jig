---
title: Call a Flow from your application
description: Call an approved Flow from Node and use its returned JSON.
---

# Call a Flow from your application

Call the greeting you approved in [Run your first Flow](./index.md).
From the `hello-jig` directory, save this program as `app.mjs`.

```js
import { Jig } from '@jigging/jig/client'

const jig = new Jig()
const result = await jig.run('hello', { input: 'Ada' })
const { terminal, cleanup } = result.observation

if (terminal?.status !== 'succeeded' || terminal.outcome !== 'done' ||
    cleanup !== 'confirmed' || typeof result.output?.message !== 'string') {
  throw new Error('The greeting did not return a usable message.')
}
console.log(result.output.message)
```

Use Node.js 22 or newer and a Jig build that exports `Jig` from `@jigging/jig/client`.
Install a source candidate with `npm install --save-exact /path/to/jig.tgz`.
Once a published alpha includes this client, install it with `npm install --save-exact @jigging/jig@alpha`.
Use that same installation to review and call the method.

```sh
./node_modules/.bin/jig review --allow-resolution-network
node app.mjs
```

Inspect and approve the revision before running the application.
The [resolution flag](../build/dependencies.md#fresh-resolution-and-network-access) permits fresh resolution if this review needs it.
After the greeting modification, expect `Welcome, Ada!`.
Change `input: 'Ada'` to `input: 'Grace'` and run `node app.mjs` again to see `Welcome, Grace!`.
A new input uses the same approval. Changes to the method, its dependencies, or project configuration need review.

## Read the result

`new Jig()` uses the working directory as the project and starts the executable from the installed package on the first call.
`hello` selects the unique approved Flow or Binding with that name.
Use the exact selector `flow:flows/hello` when another approved target shares the name.
Jig prepares the input against the selected approval, joins the invocation, and reads the retained output.

The terminal status describes execution. The outcome describes the Flow's answer.
The cleanup observation tells you whether Jig confirmed that the owned work stopped.
Output may be unavailable even after a successful Run, for example if retained bytes have expired.
Validate output using your application's own expectations before acting on it.
Use the [execution client](../spec/execution-client.md) for file attachments, custom limits, or artifact export.

## Recover after interruption

`result.recovery.ticket` identifies the original attempt.
If the connection fails or you abort a submitted call, an `AttemptClientError` can carry the same identity in `error.recovery`.
Keep the ticket private and inspect the original attempt before deciding what work to start next.
Only the application's own task store can preserve that identity across loss of the application process.

For durable work, pass `persist` to `jig.run()`.
Jig awaits `persist(prepared)` before submitting.
Commit the complete `Prepared` value with your application task in one durable transaction, as shown in the [durable application example](../spec/execution-client.md#a-complete-application-call).
After interruption, use the saved ticket with `createAttemptClient()` to read the original `lookup` or `result`.

For cancellation, request `cancel` and observe cleanup separately.
If the owner is gone and cleanup is pending, `reconcile` explicitly attempts to finish cleanup of the original work.
Jig never automatically repeats a call whose execution is uncertain.
See [Troubleshooting](../reference/troubleshooting.md#unconfirmed-cleanup) for recovery steps.

Next, [choose an Agent](../build/agents.md) for interpreted work, then [compose methods](../build/compose.md).
The application boundary stays the same when the approved method uses code, Agent judgment, or both.
