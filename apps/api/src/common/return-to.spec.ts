import { safeReturnTo } from './return-to';

describe('safeReturnTo', () => {
  it('keeps same-site paths', () => {
    expect(safeReturnTo('/users?page=2')).toBe('/users?page=2');
  });

  it.each([undefined, '', 'https://evil.example', '//evil.example', '/\\evil.example', '/login', '/api/auth/login', 42])(
    'falls back to the dashboard for %p',
    (value) => {
      expect(safeReturnTo(value)).toBe('/dashboard');
    },
  );
});
