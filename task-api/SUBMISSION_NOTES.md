# Submission Notes

## What I'd test next with more time
- Concurrent requests hitting the in-memory store — there's no locking, so
  two simultaneous writes to the same task could race.
- Load/behavior once the task list gets large (pagination + getAll do full
  array scans/copies; fine at this scale, worth knowing the ceiling).
- `dueDate` edge cases like timezone-shifted dates right at the overdue
  boundary.

## What surprised me
- `PUT /tasks/:id` doesn't actually replace the task — it merges fields
  like `PATCH` would (see Bug 4 in BUGREPORT.md). The route is documented
  and named like a full update, but the implementation doesn't enforce
  that.
- The pagination bug (Bug 2) meant `page=1` — the most common case — was
  the one that was broken, not some obscure page number.

## Questions I'd ask before shipping this to production
- Is the in-memory store intentional for this stage, or is a real
  datastore coming? Data loss on every restart seems fine for a demo, not
  for production.
- What should `PUT` actually mean here — full replace or partial update?
  Worth pinning down before more clients start depending on today's
  (accidental) merge behavior.
- For `PATCH /tasks/:id/assign`, should reassigning an already-assigned
  task require some kind of confirmation/notification, or is silent
  overwrite fine?
