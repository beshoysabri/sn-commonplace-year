import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson } from './data';
import { inOrder, sayLeft } from './missing';

describe('lessons in an order for working', () => {
  it('by their numbers, not by their letters; the same number stays as it is in the book', () => {
    const lessons = ['26#10', '26#2', '26#2', '26#1', '26#12b', '26#12a'].map((number, i) => createNewLesson(number, { body: `${i}` }));
    const data = { ...createEmptyYear(2026), lessons };
    expect(inOrder(data, lessons, 'number').map((l) => [l.number, l.body])).toEqual([['26#1', '3'], ['26#2', '1'], ['26#2', '2'], ['26#10', '0'], ['26#12a', '5'], ['26#12b', '4']]);
    expect(inOrder(data, lessons, 'book')).toBe(lessons);
  });
});

describe('how far he has come', () => {
  it('counts what is left of the lessons he began with', () => {
    const some = (dated: number, all: number) => Array.from({ length: all }, (_, i) => createNewLesson(`26#${i + 1}`, i < dated ? { date: '2026-03-01' } : {}));
    expect([some(0, 1), some(0, 8), some(1, 8), some(7, 8), some(8, 8), some(1, 1)].map((l) => sayLeft(l, 'date'))).toEqual([
      '1 lesson without a date',
      '8 lessons without a date',
      '7 of 8 still without a date',
      '1 of 8 still without a date',
      'All 8 have a date now',
      'It has a date now',
    ]);
  });
});
