export function getAuthToken() {
  return sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || localStorage.getItem('token') || '';
}

export function clearAuthToken() {
  sessionStorage.removeItem('authToken');
  localStorage.removeItem('authToken');
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

export function saveAuthToken(token, remember) {
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem('authToken', token);
  (remember ? sessionStorage : localStorage).removeItem('authToken');
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

export function rotateAuthToken(previousToken, nextToken) {
  if (getAuthToken() === previousToken) {
    saveAuthToken(nextToken, !sessionStorage.getItem('authToken'));
  }
}

export const isAuthStorageEvent = event => event.key === 'authToken' || event.key === 'token' || event.key === null;
