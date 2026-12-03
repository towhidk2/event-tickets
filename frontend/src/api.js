// Tiny fetch wrapper. Admin/staff calls send the shared password as a Bearer token.

const PASSWORD_KEY = 'adminPassword';

export const adminSession = {
  get: () => sessionStorage.getItem(PASSWORD_KEY),
  set: (password) => sessionStorage.setItem(PASSWORD_KEY, password),
  clear: () => sessionStorage.removeItem(PASSWORD_KEY),
};

export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error || `HTTP ${status}`);
    this.status = status;
    this.data = data || {};
  }
}

export async function api(path, { method = 'GET', body, admin = false, raw = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (admin) headers.Authorization = `Bearer ${adminSession.get() || ''}`;

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (admin && res.status === 401) {
    adminSession.clear();
    window.location.assign(`/staff/login?next=${encodeURIComponent(window.location.pathname)}`);
    throw new ApiError(401, { error: 'unauthorized' });
  }
  if (raw && res.ok) return res;
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
