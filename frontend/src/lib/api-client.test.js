import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  ApiError,
  clearAccessToken,
  refreshSession,
  setAccessToken,
  setUnauthorizedHandler,
} from './api-client';

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (name === 'content-type' ? 'application/json' : null) },
    json: async () => payload,
  };
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock.mockReset());
  clearAccessToken();
  setUnauthorizedHandler(null);
});

describe('apiRequest happy path', () => {
  it('prefixes the configured API url and attaches the bearer token', async () => {
    setAccessToken('tok123');
    fetchMock.mockResolvedValue(jsonResponse({ hello: 'world' }));

    const payload = await apiRequest('/things', { method: 'GET' });

    expect(payload).toEqual({ hello: 'world' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:5050/api/v1/things');
    expect(options.credentials).toBe('include');
    expect(options.headers.Authorization).toBe('Bearer tok123');
  });

  it('omits the Authorization header when signed out', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
    await apiRequest('/health/live');
    const [, options] = fetchMock.mock.calls[0];
    expect(options.headers.Authorization).toBeUndefined();
  });
});

describe('API failure states', () => {
  it('maps a dead backend to BACKEND_UNREACHABLE', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(apiRequest('/things')).rejects.toMatchObject({
      name: 'ApiError',
      code: 'BACKEND_UNREACHABLE',
    });
  });

  it('carries the server error code and status from the JSON envelope', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { error: { code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found.' } },
        404,
      ),
    );
    const error = await apiRequest('/things').catch((caught) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(404);
    expect(error.code).toBe('WORKSPACE_NOT_FOUND');
    expect(error.message).toBe('Workspace not found.');
  });

  it('stays a generic REQUEST_FAILED when the response is not JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 502,
      headers: { get: () => 'text/html' },
      json: async () => {
        throw new Error('not json');
      },
    });
    await expect(apiRequest('/things')).rejects.toMatchObject({ code: 'REQUEST_FAILED' });
  });
});

describe('session refresh plumbing', () => {
  it('refreshes once on 401 and replays the original request with the new token', async () => {
    setAccessToken('stale');
    fetchMock.mockImplementation(async (url, options) => {
      if (url.endsWith('/auth/refresh')) return jsonResponse({ accessToken: 'fresh' });
      if (options?.headers?.Authorization === 'Bearer fresh') return jsonResponse({ data: 1 });
      return jsonResponse({ error: { code: 'SESSION_INVALID', message: 'expired' } }, 401);
    });

    const payload = await apiRequest('/things');

    expect(payload).toEqual({ data: 1 });
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls).toEqual([
      'http://localhost:5050/api/v1/things',
      'http://localhost:5050/api/v1/auth/refresh',
      'http://localhost:5050/api/v1/things',
    ]);
  });

  it('hands the logout signal to the unauthorized handler when refresh fails', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: 'SESSION_INVALID', message: 'gone' } }, 401),
    );

    await expect(apiRequest('/things')).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('deduplicates concurrent refresh calls into a single request', async () => {
    let resolveRefresh;
    fetchMock.mockImplementation((url) => {
      if (url.endsWith('/auth/refresh')) {
        return new Promise((resolve) => {
          resolveRefresh = () => resolve(jsonResponse({ accessToken: 'fresh' }));
        });
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });

    const first = refreshSession();
    const second = refreshSession();
    resolveRefresh();
    await Promise.all([first, second]);

    const refreshCalls = fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1);
  });
});
