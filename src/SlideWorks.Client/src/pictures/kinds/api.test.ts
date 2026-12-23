// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './api';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const valid = { method: 'POST', path: '/v2/rates', status: 200, response: '{}' };

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('api kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/api.md', import.meta.url),
      'utf8',
    );
    const sample = /```json\n([\s\S]*?)\n```/.exec(guide)![1];
    const file = JSON.parse(sample) as { kind: string; data: unknown };
    expect(file.kind).toBe('api');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenARequestIsGivenWithGet_ShouldRefuseIt', () => {
    const { result, errors } = errorsOf({ ...valid, method: 'GET', request: '{}' });
    expect(result).toBeUndefined();
    expect(errors).toEqual(['data.request: not allowed with GET']);
  });

  it('check_WhenAKeyIsUnknown_ShouldReportItsPath', () => {
    expect(errorsOf({ ...valid, header: 'x' }).errors).toEqual(['data.header: unknown field']);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    const { errors } = errorsOf({
      method: 'TRACE',
      path: 'p'.repeat(81),
      request: 'r'.repeat(601),
      status: 99,
      response: 'x'.repeat(901),
      note: 'n'.repeat(81),
    });
    expect(errors).toEqual([
      "data.method: expected one of 'GET', 'POST', 'PUT', 'PATCH', 'DELETE' (got 'TRACE')",
      'data.path: at most 80 characters (got 81)',
      'data.request: at most 600 characters (got 601)',
      'data.status: at least 100',
      'data.response: at most 900 characters (got 901)',
      'data.note: at most 80 characters (got 81)',
    ]);
  });

  it('check_WhenTheDataIsNotAnObject_ShouldSayExpectedAnObject', () => {
    expect(errorsOf([]).errors).toEqual(['data: expected an object']);
  });
});
