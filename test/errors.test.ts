// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// Errors look the same in every tool: a TypeError for the wrong kind, a RangeError for a value not allowed, the package first.
import { describe, expect, it } from 'vitest';
import { UserDataError } from '../src/index.js';
import { attributeExpression } from '../src/maplibre/index.js';

describe('errors', () => {
  it('a rule that cannot be drawn is a RangeError that names the package', () => {
    const bad = { attr: 'x', kind: 'steps', stops: [[2, '#000000'], [1, '#ffffff']] } as never;
    expect(() => attributeExpression(bad)).toThrow(RangeError);
    expect(() => attributeExpression(bad)).toThrow(/^ingest: attributeExpression: /);
  });
  it('the data error has its class name and code, and names the package', () => {
    const e = new UserDataError('XML_INVALID', 'no root');
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('UserDataError');
    expect(e.code).toBe('XML_INVALID');
    expect(e.message).toBe('ingest: XML_INVALID: no root');
  });
});
