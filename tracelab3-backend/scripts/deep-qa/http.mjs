import { randomUUID } from 'node:crypto';

const jsonType = /^application\/(?:[\w.+-]+\+)?json\b/i;
const apiStatuses = new Set([
  'OK', 'ERROR', 'REQUEST_BODY_ERROR', 'VALIDATION_ERROR', 'PRODUCT_ASSOCIATION_REQUIRED',
  'CONFLICT', 'TOO_MANY_REQUESTS', 'UNAUTHORIZED', 'AUTH_ERROR', 'UPSTREAM_HTTP_ERROR',
  'INVALID_REQUEST', 'INVALID_OR_EXPIRED_STORAGE_KEY', 'NOT_IMPLEMENTED', 'NOT_FOUND',
]);

class QaFailure extends Error {}

export function check(value, assertion) {
  if (!value) throw new QaFailure(assertion);
}

export function id(record) {
  check(Number.isSafeInteger(record?.id) && record.id > 0, 'expected a positive response entity ID');
  return record.id;
}

export function one(rows, predicate, label) {
  check(Array.isArray(rows), `${label}: expected an array`);
  const matches = rows.filter(predicate);
  check(matches.length === 1, `${label}: expected exactly one matching row, got ${matches.length}`);
  return matches[0];
}

export function page(data) {
  check(Array.isArray(data?.items) && Number.isSafeInteger(data.count) &&
    data.count >= data.items.length, 'expected paginated items and count');
  return data.items;
}

export function ref(entityId) {
  return { id: entityId };
}

export function createSuite(baseArg) {
  const base = 'http://127.0.0.1:18080';
  check(baseArg === base, 'INATRACE_QA_BASE must be exactly http://127.0.0.1:18080');
  const outcomes = new Map();
  let requests = [];

  async function request(path, { method = 'GET', session, body, expected = 200, apiStatus, marker, binary } = {}) {
    check(path.startsWith('/api/') && new URL(path, base).origin === base, 'only isolated API paths are supported');
    const requestId = randomUUID();
    const url = new URL(path, base);
    // Do not retain query parameters or opaque public tag/label identifiers.
    const route = url.pathname.replace(/\/(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?=\/|$)/gi, '/{uuid}');
    const receipt = { method, route, expectedHttp: expected, actualHttp: null, apiStatus: null, requestId };
    requests.push(receipt);
    const headers = { Accept: binary ? '*/*' : 'application/json', 'X-Request-ID': requestId };
    if (session) headers.Cookie = session;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    receipt.actualHttp = response.status;
    const type = response.headers.get('content-type') ?? '';
    const bytes = Buffer.from(await response.arrayBuffer());
    const text = bytes.toString('utf8');
    let payload;
    if (jsonType.test(type)) {
      try {
        payload = JSON.parse(text);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        throw new QaFailure('API returned malformed JSON');
      }
    }
    receipt.apiStatus = apiStatuses.has(payload?.status) ? payload.status : null;
    check(response.headers.get('x-request-id') === requestId, 'backend did not echo X-Request-ID');
    check(response.status === expected, `expected HTTP ${expected}, got ${response.status}`);
    if (expected === 403) {
      check(payload?.status === 'UNAUTHORIZED' && payload.data == null, 'expected a real 403 UNAUTHORIZED without data');
    } else if (expected === 401) {
      check(payload == null || payload.data == null, 'unauthenticated response exposed data');
    } else if (!binary) {
      check(payload?.status === (apiStatus ?? 'OK'), `expected API envelope ${apiStatus ?? 'OK'}`);
    }
    if (apiStatus) check(payload?.status === apiStatus, `expected API envelope ${apiStatus}`);
    if (marker) check(!text.includes(marker), 'refused response disclosed the protected fixture marker');
    return { data: payload?.data, bytes, type, headers: response.headers };
  }

  async function login(username, password) {
    const { headers } = await request('/api/user/login', { method: 'POST', body: { username, password } });
    const cookies = headers.getSetCookie();
    check(cookies.length === 2, 'expected two QA session cookies');
    const pairs = cookies.map((cookie) => cookie.split(';', 1)[0]);
    for (const kind of ['access', 'refresh']) {
      const prefix = new RegExp(`^deepqa-${kind}[\\w-]*=[^;]+;`, 'i');
      one(cookies, (cookie) => prefix.test(cookie) && /;\s*HttpOnly(?:;|$)/i.test(cookie), `QA ${kind} cookie`);
    }
    return pairs.join('; ');
  }

  async function scenario(name, dependencies, operation) {
    const missing = dependencies.filter((dependency) => outcomes.get(dependency) !== 'PASS');
    if (missing.length) {
      outcomes.set(name, 'BLOCKED');
      console.log(JSON.stringify({ name, result: 'BLOCKED', dependencies: missing }));
      return undefined;
    }
    requests = [];
    try {
      const result = await operation();
      outcomes.set(name, 'PASS');
      console.log(JSON.stringify({ name, result: 'PASS', requests, evidence: result?.evidence }));
      return result?.value;
    } catch (error) {
      // Unexpected native errors can embed request input: do not serialize the exception or stack.
      const reason = error instanceof QaFailure ? error.message : 'unexpected runtime or transport error';
      outcomes.set(name, 'FAIL');
      console.log(JSON.stringify({ name, result: 'FAIL', requests, reason }));
      return undefined;
    }
  }

  return {
    request,
    login,
    scenario,
    summary() {
      const counts = { PASS: 0, FAIL: 0, BLOCKED: 0 };
      for (const result of outcomes.values()) counts[result]++;
      console.log(JSON.stringify({ summary: counts }));
      return counts.FAIL + counts.BLOCKED === 0;
    },
  };
}
