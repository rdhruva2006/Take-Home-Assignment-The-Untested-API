const request = require('supertest');
const app = require('../src/app');
const taskService = require('../src/services/taskService');

beforeEach(() => {
  taskService._reset();
});

describe('POST /tasks', () => {
  test('creates a task with valid input', async () => {
    const res = await request(app).post('/tasks').send({ title: 'Write tests', priority: 'high' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Write tests');
    expect(res.body.priority).toBe('high');
    expect(res.body.status).toBe('todo');
    expect(res.body.id).toBeDefined();
  });

  test('rejects a missing title', async () => {
    const res = await request(app).post('/tasks').send({ priority: 'high' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/title/i);
  });

  test('rejects a whitespace-only title', async () => {
    const res = await request(app).post('/tasks').send({ title: '   ' });
    expect(res.status).toBe(400);
  });

  test('rejects an invalid status', async () => {
    const res = await request(app).post('/tasks').send({ title: 'Bad status', status: 'archived' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/status/i);
  });

  test('rejects an invalid priority', async () => {
    const res = await request(app).post('/tasks').send({ title: 'Bad priority', priority: 'urgent' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/priority/i);
  });

  test('rejects an invalid dueDate', async () => {
    const res = await request(app).post('/tasks').send({ title: 'Bad date', dueDate: 'not-a-date' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/dueDate/i);
  });
});

describe('GET /tasks', () => {
  test('returns all tasks (happy path)', async () => {
    await request(app).post('/tasks').send({ title: 'A' });
    await request(app).post('/tasks').send({ title: 'B' });

    const res = await request(app).get('/tasks');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  test('filters by exact status, not substring', async () => {
    await request(app).post('/tasks').send({ title: 'Todo task', status: 'todo' });
    await request(app).post('/tasks').send({ title: 'Done task', status: 'done' });

    const res = await request(app).get('/tasks?status=do');

    // Regression check for the substring-match bug: "do" should not
    // match "todo" or "done".
    expect(res.body).toHaveLength(0);
  });

  test('filters by a valid status correctly', async () => {
    await request(app).post('/tasks').send({ title: 'Todo task', status: 'todo' });
    await request(app).post('/tasks').send({ title: 'Done task', status: 'done' });

    const res = await request(app).get('/tasks?status=done');

    expect(res.body).toHaveLength(1);
    expect(res.body[0].title).toBe('Done task');
  });

  test('paginates results starting from page 1', async () => {
    for (let i = 0; i < 3; i++) {
      await request(app).post('/tasks').send({ title: `Task ${i}` });
    }

    const res = await request(app).get('/tasks?page=1&limit=2');

    // Regression check for the off-by-one pagination bug.
    expect(res.body).toHaveLength(2);
    expect(res.body[0].title).toBe('Task 0');
  });
});

describe('GET /tasks/stats', () => {
  test('returns counts by status and overdue count', async () => {
    await request(app).post('/tasks').send({ title: 'A', status: 'todo' });
    await request(app).post('/tasks').send({ title: 'B', status: 'done' });
    await request(app)
      .post('/tasks')
      .send({ title: 'Overdue', status: 'todo', dueDate: '2020-01-01T00:00:00.000Z' });

    const res = await request(app).get('/tasks/stats');

    expect(res.status).toBe(200);
    expect(res.body.todo).toBe(2);
    expect(res.body.done).toBe(1);
    expect(res.body.overdue).toBe(1);
  });
});

describe('PUT /tasks/:id', () => {
  test('updates an existing task', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Original' });

    const res = await request(app).put(`/tasks/${created.body.id}`).send({ title: 'Updated' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Updated');
  });

  test('returns 404 for an unknown id', async () => {
    const res = await request(app).put('/tasks/does-not-exist').send({ title: 'Updated' });
    expect(res.status).toBe(404);
  });

  test('rejects an invalid status on update', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Original' });
    const res = await request(app).put(`/tasks/${created.body.id}`).send({ status: 'archived' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /tasks/:id', () => {
  test('deletes an existing task and returns 204', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Delete me' });

    const res = await request(app).delete(`/tasks/${created.body.id}`);

    expect(res.status).toBe(204);
    const getRes = await request(app).get('/tasks');
    expect(getRes.body).toHaveLength(0);
  });

  test('returns 404 for an unknown id', async () => {
    const res = await request(app).delete('/tasks/does-not-exist');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /tasks/:id/complete', () => {
  test('marks a task complete and preserves its priority', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Important', priority: 'high' });

    const res = await request(app).patch(`/tasks/${created.body.id}/complete`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('done');
    expect(res.body.priority).toBe('high'); // regression check for the priority-reset bug
    expect(res.body.completedAt).toBeDefined();
  });

  test('returns 404 for an unknown id', async () => {
    const res = await request(app).patch('/tasks/does-not-exist/complete');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /tasks/:id/assign', () => {
  test('assigns a task to a user and returns the updated task', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Assign me' });

    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: 'Priya' });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBe('Priya');
  });

  test('returns 404 for an unknown task', async () => {
    const res = await request(app).patch('/tasks/does-not-exist/assign').send({ assignee: 'Priya' });
    expect(res.status).toBe(404);
  });

  test('rejects a missing assignee', async () => {
    const created = await request(app).post('/tasks').send({ title: 'No assignee' });

    const res = await request(app).patch(`/tasks/${created.body.id}/assign`).send({});

    expect(res.status).toBe(400);
  });

  test('rejects an empty-string assignee', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Empty assignee' });

    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: '   ' });

    expect(res.status).toBe(400);
  });

  test('allows reassigning an already-assigned task', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Reassign me' });
    await request(app).patch(`/tasks/${created.body.id}/assign`).send({ assignee: 'Priya' });

    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: 'Rohit' });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBe('Rohit');
  });

  test('rejects a non-string assignee', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Bad type' });

    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: 12345 });

    expect(res.status).toBe(400);
  });
});
