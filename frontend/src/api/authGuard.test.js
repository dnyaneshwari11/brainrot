import { handleUnauthorized } from './authGuard';

const err = (status, url) => ({ response: { status }, config: { url } });

describe('handleUnauthorized', () => {
  let reload;
  beforeEach(() => {
    localStorage.setItem('token', 't');
    localStorage.setItem('user', '{}');
    reload = jest.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
  });
  afterEach(() => localStorage.clear());

  test('a 401 on a normal request clears the login and reloads', async () => {
    await expect(handleUnauthorized(err(401, '/api/documents'))).rejects.toBeDefined();
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('a 401 from the login/register call itself (wrong password) does not reload', async () => {
    await expect(handleUnauthorized(err(401, '/api/auth/login'))).rejects.toBeDefined();
    expect(localStorage.getItem('token')).toBe('t');
    expect(reload).not.toHaveBeenCalled();
  });

  test('other errors are passed through untouched', async () => {
    for (const status of [400, 404, 500, 502]) {
      await expect(handleUnauthorized(err(status, '/api/chat/1'))).rejects.toBeDefined();
    }
    expect(localStorage.getItem('token')).toBe('t');
    expect(reload).not.toHaveBeenCalled();
  });

  test('network errors with no response are passed through', async () => {
    await expect(handleUnauthorized({ message: 'Network Error' })).rejects.toBeDefined();
    expect(reload).not.toHaveBeenCalled();
  });

  test('a 401 when nobody is logged in does not loop-reload', async () => {
    localStorage.clear();
    await expect(handleUnauthorized(err(401, '/api/documents'))).rejects.toBeDefined();
    expect(reload).not.toHaveBeenCalled();
  });
});
