import { describe, expect, it, beforeAll, beforeEach } from 'vitest';
import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import {
  KeyboardShortcutService,
  ShortcutEvent,
  priorityForDigit,
  priorityForName,
  typeForLetter
} from './keyboard-shortcut.service';
import { ISSUE_PRIORITIES, IssuePriority, ISSUE_TYPES } from '../models/issue.model';

function createService(): {
  service: KeyboardShortcutService;
  events: ShortcutEvent[];
  destroy: () => void;
} {
  const events: ShortcutEvent[] = [];
  let cleanup: (() => void) | undefined;
  const injector = Injector.create({
    providers: [
      { provide: DOCUMENT, useValue: document },
      {
        provide: DestroyRef,
        useValue: {
          onDestroy: (fn: () => void) => {
            cleanup = fn;
            return { destroy(): void {} };
          }
        }
      }
    ]
  });
  const service = runInInjectionContext(injector, () => new KeyboardShortcutService());
  service.shortcuts$.subscribe((event) => events.push(event));
  return { service, events, destroy: () => cleanup?.() };
}

function press(key: string, target: EventTarget = document): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

describe('KeyboardShortcutService — documented shortcut contract (BUG-001 regression)', () => {
  let events: ShortcutEvent[];

  beforeAll(() => {
    // One service for the whole suite: a second listener would see the event
    // already defaultPrevented by the first and starve, by design.
    events = createService().events;
  });

  beforeEach(() => {
    events.length = 0;
  });

  it('c opens quick create and / focuses search', () => {
    press('c');
    press('/');
    expect(events.map((e) => e.action)).toEqual(['open-quick-create', 'focus-search']);
  });

  it('Escape dismisses overlays', () => {
    press('Escape');
    expect(events.map((e) => e.action)).toEqual(['close-overlay']);
  });

  it('keys 1-5 emit priority actions whose name suffix resolves to the matching priority', () => {
    const expected: Array<[string, IssuePriority]> = [
      ['1', 'urgent'],
      ['2', 'high'],
      ['3', 'medium'],
      ['4', 'low'],
      ['5', 'lowest']
    ];
    for (const [key, priority] of expected) {
      events.length = 0;
      press(key);
      expect(events).toHaveLength(1);
      const action = events[0]?.action;
      expect(action).toBe(`set-priority-${priority}`);
      // The board handler consumes the name suffix — this is the exact
      // contract that silently broke in BUG-001.
      const suffix = (action ?? '').slice('set-priority-'.length);
      expect(priorityForName(suffix)).toBe(priority);
    }
  });

  it('s/b/t/e emit type actions consumable by typeForLetter', () => {
    const expected = [
      ['s', 'story'],
      ['b', 'bug'],
      ['t', 'task'],
      ['e', 'epic']
    ] as const;
    for (const [key, type] of expected) {
      events.length = 0;
      press(key);
      expect(events).toHaveLength(1);
      const action = events[0]?.action;
      expect(action).toBe(`set-type-${type}`);
      expect(typeForLetter((action ?? '').slice('set-type-'.length))).toBe(type);
    }
  });

  it('suppresses shortcuts while typing and with modifiers held', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    press('c', input);
    document.body.removeChild(input);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true }));
    expect(events).toHaveLength(0);
  });
});

describe('shortcut mapping helpers', () => {
  it('priorityForDigit maps 1-5 urgent-first and rejects out-of-range digits', () => {
    expect(priorityForDigit(1)).toBe('urgent');
    expect(priorityForDigit(3)).toBe('medium');
    expect(priorityForDigit(5)).toBe('lowest');
    expect(priorityForDigit(0)).toBeNull();
    expect(priorityForDigit(6)).toBeNull();
    expect(priorityForDigit(NaN)).toBeNull();
  });

  it('priorityForName accepts exactly the priority vocabulary', () => {
    for (const priority of ISSUE_PRIORITIES) {
      expect(priorityForName(priority)).toBe(priority);
    }
    expect(priorityForName('medium')).toBe('medium');
    expect(priorityForName('urgent-ish')).toBeNull();
    expect(priorityForName('')).toBeNull();
  });

  it('typeForLetter accepts exactly the type vocabulary', () => {
    for (const type of ISSUE_TYPES) {
      expect(typeForLetter(type)).toBe(type);
    }
    expect(typeForLetter('chore')).toBeNull();
  });
});
