import { describe, expect, it } from 'vitest';
import { RankingService, StalePositionError } from './ranking.service';
import { Issue } from '../models/issue.model';

const ranking = new RankingService();

describe('RankingService.calculateNewOrder (fractional moves)', () => {
  it('places the first card on a STEP boundary', () => {
    expect(ranking.calculateNewOrder(null, null)).toBe(ranking.STEP);
  });

  it('halves the space when dropping above the first card', () => {
    expect(ranking.calculateNewOrder(null, 1000)).toBe(500);
  });

  it('appends one STEP when dropping after the last card', () => {
    expect(ranking.calculateNewOrder(1000, null)).toBe(2000);
  });

  it('takes the midpoint between two neighbours', () => {
    expect(ranking.calculateNewOrder(1000, 2000)).toBe(1500);
  });

  it('converges without rewriting neighbours (repeat splits stay strictly between)', () => {
    let prev = 0;
    let next = 1000;
    for (let i = 0; i < 40; i++) {
      const mid = ranking.calculateNewOrder(prev, next);
      expect(mid).toBeGreaterThan(prev);
      expect(mid).toBeLessThan(next);
      next = mid;
    }
  });
});

describe('RankingService.needsRebalance (precision exhaustion)', () => {
  it('is false when the gap is healthy', () => {
    expect(ranking.needsRebalance(1000, 2000)).toBe(false);
  });

  it('is true when the gap collapses below the precision threshold', () => {
    expect(ranking.needsRebalance(1, 1 + ranking.PRECISION_THRESHOLD / 2)).toBe(true);
  });

  it('is false at open ends no matter the values', () => {
    expect(ranking.needsRebalance(null, 1)).toBe(false);
    expect(ranking.needsRebalance(1, null)).toBe(false);
    expect(ranking.needsRebalance(null, null)).toBe(false);
  });
});

function issue(id: string, sortOrder: number): Issue {
  return {
    id,
    projectId: 'p1',
    key: `SC-${id}`,
    title: id,
    description: '',
    type: 'story',
    priority: 'medium',
    statusId: 'col-1',
    storyPoints: 3,
    assigneeId: null,
    reporterId: 'u1',
    sprintId: null,
    sortOrder,
    tags: [],
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  };
}

describe('RankingService.resolveNeighborOrders (stale-position contract)', () => {
  it('maps a rendered drop position onto fresh orders', () => {
    const target = [issue('a', 1000), issue('b', 2000), issue('c', 3000)];
    expect(ranking.resolveNeighborOrders(target, 1000, 2000)).toEqual({ previous: 1000, next: 2000 });
  });

  it('resolves the open head and tail', () => {
    const target = [issue('a', 1000)];
    expect(ranking.resolveNeighborOrders(target, null, 1000)).toEqual({ previous: null, next: 1000 });
    expect(ranking.resolveNeighborOrders(target, 1000, null)).toEqual({ previous: 1000, next: null });
    expect(ranking.resolveNeighborOrders([], null, null)).toEqual({ previous: null, next: null });
  });

  it('refuses a drop whose predecessor disappeared (StalePositionError)', () => {
    const target = [issue('b', 2000)];
    expect(() => ranking.resolveNeighborOrders(target, 999, 2000)).toThrow(StalePositionError);
  });
});
