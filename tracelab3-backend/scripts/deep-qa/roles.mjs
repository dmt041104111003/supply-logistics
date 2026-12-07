import { check, id, one, page } from './http.mjs';

const domain = '@inatrace.test';
const personaFixtures = [
  ['system-admin', 'SYSTEM_ADMIN', 'A', 'COMPANY_ADMIN'],
  ['regional-admin', 'REGIONAL_ADMIN', 'A', 'COMPANY_ADMIN'],
  ['company-admin', 'USER', 'A', 'COMPANY_ADMIN'],
  ['cooperative', 'USER', 'A', 'COMPANY_USER'],
  ['exporter', 'USER', 'X', 'COMPANY_USER'],
  ['buyer', 'USER', 'B', 'COMPANY_USER'],
  ['manager', 'USER', 'X', 'MANAGER'],
  ['accountant', 'USER', 'B', 'ACCOUNTANT'],
];

export async function checkRoles(suite, password) {
  const { request, scenario, login } = suite;
  const users = new Map();
  for (const [alias, role, companyKey, companyRole] of personaFixtures) {
    await scenario(`login/profile: ${alias}`, [], async () => {
      const username = alias + domain;
      const session = await login(username, password);
      const { data } = await request('/api/user/profile', { session });
      const userId = id(data);
      check(data.email === username && data.role === role && data.status === 'ACTIVE', 'wrong authenticated identity, role or status');
      check(Array.isArray(data.companyIds) && data.companyIds.length === 1, 'expected exactly one active company membership');
      const companyId = id({ id: data.companyIds[0] });
      check(Array.isArray(data.companyIdsAdmin) &&
        data.companyIdsAdmin.length === (companyRole === 'COMPANY_ADMIN' ? 1 : 0) &&
        (companyRole !== 'COMPANY_ADMIN' || data.companyIdsAdmin[0] === companyId), 'wrong company-admin membership');
      users.set(alias, { session, userId, companyId, role, companyKey, companyRole });
      return { evidence: { userId, companyId, role } };
    });
  }
  await scenario('anonymous profile is 401 (not authenticated 403)', [], async () => {
    await request('/api/user/profile', { expected: 401 });
  });

  const topology = 'seed: three distinct companies and eight exact memberships';
  const companies = await scenario(topology, personaFixtures.map(([alias]) => `login/profile: ${alias}`), async () => {
    const system = users.get('system-admin');
    const ids = { A: system.companyId, X: users.get('exporter').companyId, B: users.get('buyer').companyId };
    check(new Set(Object.values(ids)).size === 3, 'expected three separate seed companies');
    const evidence = {};
    for (const [key, abbreviation] of Object.entries({ A: 'VNDEMO-COOP', X: 'VNDEMO-EXPORT', B: 'VNDEMO-BUYER' })) {
      const companyId = ids[key];
      const { data: company } = await request(`/api/company/profile/${companyId}`, { session: system.session });
      check(id(company) === companyId && company.abbreviation === abbreviation, `wrong seeded company ${key}`);
      const { data: members } = await request(`/api/company/profile/${companyId}/users`, { session: system.session });
      for (const user of users.values()) {
        if (user.companyKey === key) {
          check(user.companyId === companyId, `incorrect company membership in ${key}`);
          const row = one(members, (member) => member.id === user.userId, `membership in ${key}`);
          check(row.companyRole === user.companyRole, `incorrect company role in ${key}`);
        }
      }
      evidence[key] = companyId;
    }
    return { value: ids, evidence };
  });

  for (const [alias, role] of personaFixtures) {
    await scenario(`administrator and own/foreign company scope: ${alias}`, [topology], async () => {
      const user = users.get(alias);
      const { session } = user;
      const admin = role === 'SYSTEM_ADMIN';
      const regional = role === 'REGIONAL_ADMIN';
      const target = users.get('buyer').userId;
      const adminList = await request('/api/user/admin/list?limit=100', { session, expected: admin ? 200 : 403 });
      if (admin) one(page(adminList.data), (row) => row.id === target, 'system list contains unrelated user');
      const regionalList = await request('/api/user/regional-admin/list?limit=100', {
        session, expected: regional ? 200 : 403,
      });
      if (regional) {
        const rows = page(regionalList.data);
        one(rows, (row) => row.id === users.get('cooperative').userId, 'regional list contains own-company user');
        check(!rows.some((row) => row.id === target), 'regional list disclosed the unrelated user');
        const own = await request(`/api/user/admin/profile/${users.get('cooperative').userId}`, { session });
        check(id(own.data) === users.get('cooperative').userId, 'regional profile must match own-company user ID');
        await request(`/api/user/admin/profile/${target}`, { session, expected: 403 });
      }
      const foreignId = user.companyKey === 'B' ? companies.A : companies.B;
      const mine = await request(`/api/company/profile/${user.companyId}`, { session });
      check(id(mine.data) === user.companyId, 'own-company profile ID differs');
      const foreign = await request(`/api/company/profile/${foreignId}`, { session, expected: admin ? 200 : 403 });
      if (admin) check(id(foreign.data) === foreignId, 'global company profile differs');
      await request(`/api/company/userCustomers/${foreignId}/FARMER`, { session, expected: 403 });
      return { evidence: { userId: user.userId, ownCompanyId: user.companyId, foreignCompanyId: foreignId } };
    });
  }
  return { users, companies, topology };
}
