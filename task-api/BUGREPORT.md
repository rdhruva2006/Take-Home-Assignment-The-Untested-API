# Bug Report — Task Manager API

Found while writing tests for `taskService.js` and `routes/tasks.js`. All three
are fixed in this branch; tests covering each are in `tests/`.

---

## Bug 1: `GET /tasks?status=` does a substring match, not an exact match

**Where:** `src/services/taskService.js`, `getByStatus`

```js
const getByStatus = (status) => tasks.filter((t) => t.status.includes(status));
```

**Expected:** Filtering by `?status=done` returns only tasks whose status is
exactly `"done"`.

**Actual:** `String.prototype.includes` checks for a substring, not equality.
So `?status=do` returns tasks with status `todo` **and** `done`, because both
strings contain `"do"`. It's a coincidence of the specific status values
chosen (`todo`/`done` share letters) that makes this easy to trigger with a
real-looking query, not just a contrived one.

**How I found it:** Writing the "filter by status" test case, I tried a
partial value to check that the API rejects/ignores it — instead it silently
returned a wrong, mixed result set.

**Fix:** Use strict equality instead of substring matching:
```js
const getByStatus = (status) => tasks.filter((t) => t.status === status);
```

---

## Bug 2: Pagination `page=1` returns an empty page

**Where:** `src/services/taskService.js`, `getPaginated`

```js
const getPaginated = (page, limit) => {
  const offset = page * limit;
  return tasks.slice(offset, offset + limit);
};
```

**Expected:** `?page=1&limit=10` returns the first 10 tasks (page numbers are
1-indexed per the README's sample request).

**Actual:** With `page=1`, `offset = 1 * 10 = 10`, which skips the first 10
results — i.e. page 1 shows what should be page 2's data, and if there are
10 or fewer tasks total, page 1 returns `[]`. This is the kind of bug that's
easy to miss by eye (the math "looks" reasonable) but fails immediately
against real data.

**How I found it:** Seeded 3 tasks and requested `page=1&limit=10`, expecting
all 3 back; got an empty array instead.

**Fix:** Offset should be based on `page - 1`, with a guard for non-positive
page numbers:
```js
const getPaginated = (page, limit) => {
  const safePage = page > 0 ? page : 1;
  const offset = (safePage - 1) * limit;
  return tasks.slice(offset, offset + limit);
};
```

---

## Bug 3: Completing a task silently resets its priority

**Where:** `src/services/taskService.js`, `completeTask`

```js
const updated = {
  ...task,
  priority: 'medium',
  status: 'done',
  completedAt: new Date().toISOString(),
};
```

**Expected:** `PATCH /tasks/:id/complete` changes `status` to `done` and
stamps `completedAt`. Priority is unrelated to completion and shouldn't
change.

**Actual:** Every completed task has its `priority` force-set to `medium`,
even if it was originally `high` or `low`. A high-priority task quietly
loses that flag the moment it's marked done — which would break anything
downstream that reports on "how many high-priority tasks did we ship,"
since by the time they're done they all read as medium.

**How I found it:** Test asserted the full shape of a completed task
(created with `priority: 'high'`) and the returned `priority` didn't match
what was set at creation.

**Fix:** Drop the hardcoded `priority` line entirely; only `status` and
`completedAt` should change:
```js
const updated = {
  ...task,
  status: 'done',
  completedAt: new Date().toISOString(),
};
```

---

## Bug 4 (not fixed — flagging for a product decision, not just a code fix)

**Where:** `src/routes/tasks.js` (`PUT /:id`) + `src/utils/validators.js`
(`validateUpdateTask`)

**Issue:** `PUT` is documented as a "full update" but `taskService.update`
merges (`{ ...tasks[index], ...fields }`) rather than replacing. `validateUpdateTask`
also only validates fields that are present, so `PUT /tasks/:id` with a body
of just `{ "status": "in_progress" }` silently keeps every other field as-is
instead of requiring the full resource (or clearing omitted fields, per
standard PUT semantics). Today it functions like `PATCH`.

I didn't fix this because it's a semantic/design question, not a one-line
bug: should `PUT` require the full task body and reject partial ones? Should
missing fields reset to defaults? Either is defensible, but it changes the
API's contract, so I've left it as-is and noted it below as a question to
raise before shipping.

---

## Summary of tests added

- `tests/taskService.test.js` — unit tests for every exported function in
  `taskService.js`, including regression tests for all three bugs above.
- `tests/tasks.routes.test.js` — Supertest integration tests for every route,
  happy paths + edge cases (missing/invalid fields, unknown ids, empty
  strings, wrong types).
- Coverage: **95.5% statements / 88.6% branches** overall (`npm run coverage`),
  above the 80% target. The only meaningfully uncovered lines are in
  `app.js`: the top-level `app.listen(...)` bootstrap (guarded by
  `require.main === module`, intentionally not run under test) and the
  global Express error-handling middleware, which isn't hit because none of
  the routes currently throw a synchronous or unhandled error in the test
  suite.
