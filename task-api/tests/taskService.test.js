const taskService = require('../src/services/taskService');

// The store is an in-memory module-level array, so it persists across
// tests unless we reset it. Keeping tests isolated this way avoids
// order-dependent flakiness.
beforeEach(() => {
  taskService._reset();
});

describe('create', () => {
  test('creates a task with defaults applied', () => {
    const task = taskService.create({ title: 'Write tests' });

    expect(task.id).toBeDefined();
    expect(task.title).toBe('Write tests');
    expect(task.description).toBe('');
    expect(task.status).toBe('todo');
    expect(task.priority).toBe('medium');
    expect(task.dueDate).toBeNull();
    expect(task.completedAt).toBeNull();
    expect(task.assignee).toBeNull();
    expect(task.createdAt).toBeDefined();
  });

  test('respects explicitly provided fields', () => {
    const task = taskService.create({
      title: 'Ship feature',
      description: 'details',
      status: 'in_progress',
      priority: 'high',
      dueDate: '2026-08-01T00:00:00.000Z',
    });

    expect(task.status).toBe('in_progress');
    expect(task.priority).toBe('high');
    expect(task.dueDate).toBe('2026-08-01T00:00:00.000Z');
  });

  test('assigns each task a unique id', () => {
    const a = taskService.create({ title: 'A' });
    const b = taskService.create({ title: 'B' });
    expect(a.id).not.toBe(b.id);
  });
});

describe('findById', () => {
  test('returns the matching task', () => {
    const created = taskService.create({ title: 'Find me' });
    expect(taskService.findById(created.id)).toEqual(created);
  });

  test('returns undefined for an unknown id', () => {
    expect(taskService.findById('nope')).toBeUndefined();
  });
});

describe('getAll', () => {
  test('returns all created tasks', () => {
    taskService.create({ title: 'A' });
    taskService.create({ title: 'B' });
    expect(taskService.getAll()).toHaveLength(2);
  });

  test('returns a copy, not the live internal array', () => {
    taskService.create({ title: 'A' });
    const result = taskService.getAll();
    result.push({ id: 'injected' });
    expect(taskService.getAll()).toHaveLength(1);
  });
});

describe('getByStatus', () => {
  // BUG #1 regression coverage: getByStatus used to do `.includes(status)`
  // (substring match) instead of an exact match, so filtering by "do" would
  // wrongly return both "todo" and "done" tasks.
  test('returns only exact status matches, not substring matches', () => {
    taskService.create({ title: 'A', status: 'todo' });
    taskService.create({ title: 'B', status: 'done' });

    const result = taskService.getByStatus('do');

    expect(result).toHaveLength(0);
  });

  test('returns tasks matching the given status', () => {
    taskService.create({ title: 'A', status: 'todo' });
    taskService.create({ title: 'B', status: 'done' });
    taskService.create({ title: 'C', status: 'todo' });

    const result = taskService.getByStatus('todo');

    expect(result).toHaveLength(2);
    expect(result.every((t) => t.status === 'todo')).toBe(true);
  });

  test('returns an empty array when nothing matches', () => {
    taskService.create({ title: 'A', status: 'todo' });
    expect(taskService.getByStatus('done')).toEqual([]);
  });
});

describe('getPaginated', () => {
  // BUG #2 regression coverage: offset was computed as `page * limit`
  // instead of `(page - 1) * limit`, so requesting page 1 skipped the
  // first `limit` results entirely.
  test('page 1 returns the first page of results, not an empty page', () => {
    for (let i = 0; i < 5; i++) taskService.create({ title: `Task ${i}` });

    const page1 = taskService.getPaginated(1, 2);

    expect(page1).toHaveLength(2);
    expect(page1[0].title).toBe('Task 0');
    expect(page1[1].title).toBe('Task 1');
  });

  test('page 2 returns the next slice', () => {
    for (let i = 0; i < 5; i++) taskService.create({ title: `Task ${i}` });

    const page2 = taskService.getPaginated(2, 2);

    expect(page2).toHaveLength(2);
    expect(page2[0].title).toBe('Task 2');
    expect(page2[1].title).toBe('Task 3');
  });

  test('a page beyond the available data returns an empty array', () => {
    taskService.create({ title: 'Only one' });
    expect(taskService.getPaginated(5, 10)).toEqual([]);
  });
});

describe('getStats', () => {
  test('counts tasks by status', () => {
    taskService.create({ title: 'A', status: 'todo' });
    taskService.create({ title: 'B', status: 'todo' });
    taskService.create({ title: 'C', status: 'in_progress' });
    taskService.create({ title: 'D', status: 'done' });

    const stats = taskService.getStats();

    expect(stats.todo).toBe(2);
    expect(stats.in_progress).toBe(1);
    expect(stats.done).toBe(1);
  });

  test('counts a task with a past dueDate that is not done as overdue', () => {
    taskService.create({
      title: 'Late',
      status: 'todo',
      dueDate: '2020-01-01T00:00:00.000Z',
    });

    expect(taskService.getStats().overdue).toBe(1);
  });

  test('does not count a done task with a past dueDate as overdue', () => {
    const task = taskService.create({
      title: 'Late but finished',
      status: 'todo',
      dueDate: '2020-01-01T00:00:00.000Z',
    });
    taskService.completeTask(task.id);

    expect(taskService.getStats().overdue).toBe(0);
  });

  test('does not count a future dueDate as overdue', () => {
    taskService.create({
      title: 'Future',
      status: 'todo',
      dueDate: '2099-01-01T00:00:00.000Z',
    });

    expect(taskService.getStats().overdue).toBe(0);
  });
});

describe('update', () => {
  test('merges provided fields into the existing task', () => {
    const task = taskService.create({ title: 'Original', priority: 'low' });

    const updated = taskService.update(task.id, { title: 'Changed' });

    expect(updated.title).toBe('Changed');
    expect(updated.priority).toBe('low'); // untouched fields survive the merge
  });

  test('returns null for an unknown id', () => {
    expect(taskService.update('nope', { title: 'x' })).toBeNull();
  });
});

describe('remove', () => {
  test('deletes an existing task and returns true', () => {
    const task = taskService.create({ title: 'Delete me' });
    expect(taskService.remove(task.id)).toBe(true);
    expect(taskService.findById(task.id)).toBeUndefined();
  });

  test('returns false for an unknown id', () => {
    expect(taskService.remove('nope')).toBe(false);
  });
});

describe('completeTask', () => {
  // BUG #3 regression coverage: completeTask used to unconditionally reset
  // priority to 'medium', silently discarding the task's real priority.
  test('preserves the original priority', () => {
    const task = taskService.create({ title: 'Important', priority: 'high' });

    const completed = taskService.completeTask(task.id);

    expect(completed.priority).toBe('high');
  });

  test('sets status to done and stamps completedAt', () => {
    const task = taskService.create({ title: 'Finish me' });

    const completed = taskService.completeTask(task.id);

    expect(completed.status).toBe('done');
    expect(completed.completedAt).toBeDefined();
    expect(new Date(completed.completedAt).toString()).not.toBe('Invalid Date');
  });

  test('returns null for an unknown id', () => {
    expect(taskService.completeTask('nope')).toBeNull();
  });
});

describe('assignTask', () => {
  test('sets the assignee on an existing task', () => {
    const task = taskService.create({ title: 'Assign me' });

    const updated = taskService.assignTask(task.id, 'Priya');

    expect(updated.assignee).toBe('Priya');
  });

  test('overwrites an existing assignee (reassignment)', () => {
    const task = taskService.create({ title: 'Reassign me' });
    taskService.assignTask(task.id, 'Priya');

    const updated = taskService.assignTask(task.id, 'Rohit');

    expect(updated.assignee).toBe('Rohit');
  });

  test('returns null for an unknown id', () => {
    expect(taskService.assignTask('nope', 'Priya')).toBeNull();
  });
});
