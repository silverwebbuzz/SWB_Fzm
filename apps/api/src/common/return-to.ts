/** Only allow same-site relative paths as post-login destinations. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/dashboard';
  if (value.startsWith('/login') || value.startsWith('/api/')) return '/dashboard';
  return value.slice(0, 500);
}
