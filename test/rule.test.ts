// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// The map and the legend must say the same thing: `attributeExpression` (what MapLibre paints) and `attributeValue`
// (what a legend or a table shows) give the same value for every attribute value, a missing or unusable one included.
import { describe, expect, it } from 'vitest';
import { attributeExpression, attributeValue, type AttributeRule } from '../src/maplibre/index.js';

// A small evaluator for the expression operators the rules use, after the MapLibre style specification:
// `to-number` takes the first argument that converts (null and false are 0, true is 1, a string goes through Number),
// `to-string` writes null as '', `==` is false across types, `case` and `match` evaluate lazily.
type Props = Record<string, unknown>;
function run(e: unknown, p: Props, vars: Record<string, unknown> = {}): unknown {
  if (!Array.isArray(e)) return e;
  const [op, ...a] = e as [string, ...unknown[]];
  const ev = (x: unknown) => run(x, p, vars);
  switch (op) {
    case 'literal': return a[0];
    case 'get': return Object.hasOwn(p, a[0] as string) ? p[a[0] as string] : null;
    case 'has': return Object.hasOwn(p, a[0] as string);
    case '!': return !ev(a[0]);
    case 'any': return a.some((x) => ev(x) === true);
    case '==': { const x = ev(a[0]), y = ev(a[1]); return typeof x === typeof y && x === y; }
    case '>': return (ev(a[0]) as number) > (ev(a[1]) as number);
    case '/': return (ev(a[0]) as number) / (ev(a[1]) as number);
    case 'abs': return Math.abs(ev(a[0]) as number);
    case 'typeof': { const v = ev(a[0]); return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v; }
    case 'to-string': { const v = ev(a[0]); return v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v); }
    case 'to-number':
      for (const x of a) {
        const v = ev(x);
        if (v === null || v === false) return 0;
        if (v === true) return 1;
        const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
        if (!Number.isNaN(n)) return n;
      }
      throw new Error('to-number: nothing converts');
    case 'case':
      for (let i = 0; i + 1 < a.length; i += 2) if (ev(a[i]) === true) return ev(a[i + 1]);
      return ev(a[a.length - 1]);
    case 'match': {
      const v = ev(a[0]);
      for (let i = 1; i + 1 < a.length; i += 2) {
        const labels = Array.isArray(a[i]) ? (a[i] as unknown[]) : [a[i]];
        if (labels.includes(v)) return ev(a[i + 1]);
      }
      return ev(a[a.length - 1]);
    }
    case 'step': {
      const x = ev(a[0]) as number;
      let out = ev(a[1]);
      for (let i = 2; i + 1 < a.length; i += 2) if (x >= (a[i] as number)) out = ev(a[i + 1]);
      return out;
    }
    default: throw new Error(`the test evaluator has no ${op}`);
  }
}

const VALUES: unknown[] = [5, 50, 500, -3, 0, '5', '50', ' 7 ', 'abc', null, '', true, false, [1], { a: 1 }, 'Infinity', '1e400', -1e308];
const props = (v: unknown): Props => (v === undefined ? {} : { v });

describe('attribute rules: the map and the legend agree', () => {
  const steps: AttributeRule = { attr: 'v', kind: 'steps', stops: [[0, 'low'], [10, 'mid'], [100, 'high']], noData: 'none' };
  const cats: AttributeRule = { attr: 'v', kind: 'categories', values: { '5': 'five', abc: 'letters' }, noData: 'none', other: 'rest' };

  it('steps: a value that is not a finite number is no data on the map too, never the first class', () => {
    for (const v of [...VALUES, undefined]) expect(run(attributeExpression(steps), props(v)), JSON.stringify(v) ?? 'missing').toBe(attributeValue(steps, v));
    for (const v of ['abc', null, '', true, [1], { a: 1 }, 'Infinity', '1e400', undefined]) expect(attributeValue(steps, v), JSON.stringify(v) ?? 'missing').toBe('none');
    expect(attributeValue(steps, -1e308)).toBe('low');
    expect(attributeValue(steps, '50')).toBe('mid');
  });

  it('categories: null and an empty text are no data on the map too, not `other`', () => {
    for (const v of [...VALUES, undefined]) expect(run(attributeExpression(cats), props(v)), JSON.stringify(v) ?? 'missing').toBe(attributeValue(cats, v));
    expect(attributeValue(cats, null)).toBe('none');
    expect(attributeValue(cats, 5)).toBe('five');
    expect(attributeValue(cats, 'zzz')).toBe('rest');
  });
});
