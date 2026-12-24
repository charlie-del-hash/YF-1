import { describe, expect, it } from 'vitest';
import { returnPath, returnQuery } from './return-path';

describe('returnPath', () => {
  it.each(['/planes', '/planes/abc', '/planes?cuando=today', '/planes/abc/chat#fin'])(
    'keeps a path on this site: %s',
    (path) => expect(returnPath(path)).toBe(path),
  );

  it.each([
    '//elsewhere.com', '/\\elsewhere.com', 'https://elsewhere.com', 'javascript:alert(1)',
    'planes', '', '/\t/elsewhere.com', '/a\\b', null, undefined,
  ])('refuses anything that could leave it: %s', (path) => expect(returnPath(path)).toBeNull());

  it('survives the trip through a query string', () => {
    const query = returnQuery('/planes?cuando=today&nivel=all');
    expect(new URLSearchParams(query).get('volver')).toBe('/planes?cuando=today&nivel=all');
    expect(returnQuery('//elsewhere.com')).toBe('');
  });
});
