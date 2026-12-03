// Logins now expire (see JWT_EXPIRES_DAYS on the backend). When the server answers 401 for a
// request made while logged in, the saved token is stale: clear it and reload to the login page.
// Kept separate from client.js so it can be unit-tested without axios.
export function handleUnauthorized(error) {
  const status = error?.response?.status;
  const url = error?.config?.url || '';
  const isAuthCall = url.startsWith('/api/auth/'); // wrong password on login is also a 401, don't reload for that

  if (status === 401 && !isAuthCall && localStorage.getItem('token')) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.reload();
  }
  return Promise.reject(error);
}
