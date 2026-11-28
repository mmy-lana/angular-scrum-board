import { describe, expect, it } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { SprintStateService } from './sprint-state.service';
import { BoardStateService } from './board-state.service';
import { Issue } from '../models/issue.model';
import { Sprint } from '../models/sprint.model';

/** Minimal board surface the sprint-state rollups read. */
function boardStub(issues: Issue[], columns: Array<{ id: string }>, sprints: Sprint[] = []) {
  return {
    issues: () => issues,
    columnsSorted: () => columns,
    sprints: () => sprints
  };
}

function createService(stub: ReturnType<typeof boardStub>): SprintStateService {
  const injector = Injector.create({
    providers: [{ provide: BoardStateService, useValue: stub }]
  });
  return runInInjectionContext(injector, () => new SprintStateService());
}

function issue(id: string, statusId: string, storyPoints: number | null, sprintId: string | null = 's1'): Issue {
  return {
    id,
    projectId: 'p1',
    key: `SC-${id}`,
    title: id,
    description: '',
    type: 'story',
    priority: 'medium',
    statusId,
    storyPoints,
    assigneeId: null,
    reporterId: 'u1',
    sprintId,
    sortOrder: 1000,
    tags: [],
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  };
}

const COLUMNS = [{ id: 'todo' }, { id: 'doing' }, { id: 'done' }];

describe('SprintStateService — completion rollups', () => {
  it('counts issues in the right-most column as completed', () => {
    const issues = [
      issue('1', 'done', 5),
      issue('2', 'doing', 3),
      issue('3', 'todo', 2)
    ];
    const service = createService(boardStub(issues, COLUMNS));
    const progress = service.progressForIssues(issues);
    expect(progress.totalIssues).toBe(3);
    expect(progress.completedIssues).toBe(1);
    expect(progress.totalPoints).toBe(10);
    expect(progress.completedPoints).toBe(5);
    expect(progress.ratio).toBeCloseTo(0.5);
  });

  it('rolls completion back when an issue leaves the done column', () => {
    const done = [issue('1', 'done', 5), issue('2', 'done', 5)];
    const service = createService(boardStub(done, COLUMNS));
    expect(service.progressForIssues(done).ratio).toBe(1);

    const rolledBack = [issue('1', 'done', 5), issue('2', 'doing', 5)];
    const progress = service.progressForIssues(rolledBack);
    expect(progress.completedIssues).toBe(1);
    expect(progress.ratio).toBeCloseTo(0.5);
  });

  it('reports a zero ratio — not NaN — for point-less or empty sprints', () => {
    const service = createService(boardStub([], COLUMNS));
    expect(service.progressForIssues([]).ratio).toBe(0);
    const pointLess = [issue('1', 'todo', null), issue('2', 'done', null)];
    expect(service.progressForIssues(pointLess).ratio).toBe(0);
  });

  it('progressFor filters to the requested sprint', () => {
    const issues = [
      issue('1', 'done', 5, 's1'),
      issue('2', 'todo', 5, 's2')
    ];
    const service = createService(boardStub(issues, COLUMNS));
    const progress = service.progressFor('s1');
    expect(progress.totalIssues).toBe(1);
    expect(progress.completedIssues).toBe(1);
    expect(progress.ratio).toBe(1);
  });

  it('exposes the active sprint and rejects empty names', async () => {
    const active = {
      id: 's1',
      name: 'Sprint 1',
      goal: 'ship',
      status: 'active',
      startDate: null,
      endDate: null,
      totalPoints: 0,
      completedPoints: 0,
      createdAt: '2026-01-01T00:00:00.000Z'
    } as unknown as Sprint;
    const service = createService(boardStub([], COLUMNS, [active]));
    expect(service.activeSprint()?.id).toBe('s1');

    const created = await service.createSprint({ name: '   ', goal: '', startDate: null, endDate: null });
    expect(created).toBeNull();
    expect(service.errorMessage()).toContain('sprint name');
  });
});
