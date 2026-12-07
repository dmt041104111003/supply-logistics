import { readFile } from 'node:fs/promises';
import { check, id, one, page } from './http.mjs';
import { runCommerce, runMasterData } from './business.mjs';
import { runLinked } from './linked.mjs';
import { runProcessing, runStock } from './stock.mjs';

const fixtureKeys = [
  'company_a', 'company_x', 'company_b', 'country_vn', 'product_type_coffee', 'facility_type_storage', 'chain',
  'semi_green', 'semi_roasted', 'facility_a_depot', 'facility_a_store', 'farmer_a', 'farmer_x', 'farmer_b',
  'plot_a', 'baseline_lot_a', 'product_a', 'final_product_a', 'customer_a', 'action_processing',
  'action_transfer', 'action_quote', 'action_qr',
];
const stock = '/api/chain/stock-order';
const people = '/api/company/userCustomers';
const dashboard = '/api/dashboard/deliveries-aggregated-data';

async function seedPreflight(suite, actors) {
  const { request } = suite;
  const { users, companies } = actors;
  const fixturePath = process.env.INATRACE_QA_FIXTURE_IDS;
  check(fixturePath, 'INATRACE_QA_FIXTURE_IDS must point to the verified isolated fixture manifest');
  const f = JSON.parse(await readFile(fixturePath, 'utf8'));
  for (const key of fixtureKeys) check(Number.isSafeInteger(f[key]) && f[key] > 0, `missing DB fixture ID: ${key}`);
  check(f.company_a === companies.A && f.company_x === companies.X && f.company_b === companies.B,
    'HTTP companies must match the independently resolved DB fixture IDs');
  for (const [alias, user] of users) {
    check(f.users?.[alias] === user.userId, `HTTP user ID does not match fixture manifest: ${alias}`);
  }
  const owner = users.get('cooperative');
  const partner = users.get('exporter');
  const unrelated = users.get('buyer');
  const companyAdmin = users.get('company-admin');
  const system = users.get('system-admin');
  const { session } = owner;
  const { data: baseline } = await request(`${stock}/${f.baseline_lot_a}`, { session });
  check(id(baseline) === f.baseline_lot_a && baseline.identifier === 'VNDEMO-LOT-001' &&
    baseline.availableQuantity === 100 && baseline.company?.id === f.company_a &&
    baseline.producerUserCustomer?.id === f.farmer_a && baseline.semiProduct?.id === f.semi_green,
  'baseline lot must match the sealed seed and remain unmodified');
  const { data: product } = await request(`/api/product/${f.product_a}`, { session });
  check(id(product) === f.product_a && product.name === 'VNQA-A-COFFEE', 'verified QA product missing');
  const { data: finalProduct } = await request(`/api/product/${f.product_a}/finalProduct/${f.final_product_a}`, { session });
  check(id(finalProduct) === f.final_product_a && finalProduct.name === 'VNQA-A-RETAIL', 'verified QA final product missing');
  const { data: store } = await request(`/api/chain/facility/${f.facility_a_store}/detail`, { session });
  check(id(store) === f.facility_a_store && store.name === 'VNQA-A-STORE' && store.company?.id === f.company_a,
    'verified QA transfer destination missing');
  const { data: farmer } = await request(`${people}/${f.farmer_a}`, { session });
  check(id(farmer) === f.farmer_a && farmer.farmerCompanyInternalId === 'VNDEMO-F01', 'verified QA farmer missing');
  const plot = one(farmer.plots, (row) => row.id === f.plot_a && row.plotName === 'VNDEMO-P01', 'baseline farmer plot');
  const { data: actions } = await request(`/api/chain/processing-action/list/company/${f.company_a}?limit=100&language=EN`, { session });
  for (const [key, type] of [['action_processing', 'PROCESSING'], ['action_transfer', 'TRANSFER'],
    ['action_quote', 'SHIPMENT'], ['action_qr', 'GENERATE_QR_CODE']]) {
    one(page(actions), (row) => row.id === f[key] && row.type === type, `verified ${type} action`);
  }
  return { fixture: f, baseline, plot, owner, partner, unrelated, companyAdmin, system };
}

export async function runWorkflows(suite, actors, runId) {
  const { request, scenario, login } = suite;
  const ready = 'QA write preflight: independent DB IDs, baseline lot, action types and master data';
  const state = await scenario(ready, [actors.topology], async () => {
    const preflight = await seedPreflight(suite, actors);
    const f = preflight.fixture;
    return { value: { ...preflight, runId }, evidence: Object.fromEntries(fixtureKeys.map((key) => [key, f[key]])) };
  });
  await scenario('tenant farmer lists: A, X and B each own rows and refuse unrelated scope', [ready], async () => {
    const { fixture: f, owner, partner, unrelated } = state;
    const markers = [
      [owner, f.company_a, f.farmer_a, 'VNDEMO-F01'], [partner, f.company_x, f.farmer_x, 'VNQA-F-X01'],
      [unrelated, f.company_b, f.farmer_b, 'VNQA-F-B01'],
    ];
    for (const [actor, companyId, farmerId, marker] of markers) {
      const { data } = await request(`${people}/${companyId}/FARMER?limit=100`, { session: actor.session });
      const rows = page(data);
      one(rows, (row) => row.id === farmerId && row.farmerCompanyInternalId === marker, 'owned marker');
      check(!rows.some((row) => markers.some((entry) => entry[2] !== farmerId && row.id === entry[2])),
        'own-company list exposed another company farmer');
    }
    await request(`${people}/${f.farmer_a}`, { session: unrelated.session, expected: 403, marker: 'VNDEMO-F01' });
    return { evidence: { farmerA: f.farmer_a, farmerX: f.farmer_x, farmerB: f.farmer_b } };
  });
  await scenario('dashboard: owner delivery data and CSV vs unrelated company denial', [ready], async () => {
    const { fixture: f, baseline, owner, unrelated } = state;
    const query = new URLSearchParams({
      companyId: String(f.company_a), farmerId: String(f.farmer_a), aggregationType: 'DAY',
      productionDateStart: baseline.productionDate, productionDateEnd: baseline.productionDate,
    });
    const { data } = await request(`${dashboard}?${query}`, { session: owner.session });
    check(data?.unitType === 'DAY', 'expected daily aggregate');
    one(data.totals, (row) => row.totalQuantity === 100, 'sealed seed 100 kg aggregate');
    await request(`${dashboard}?${query}`, { session: unrelated.session, expected: 403 });
    const exportPath = `${dashboard}/export?${query}&exportType=CSV`;
    const { bytes, type } = await request(exportPath, { session: owner.session, binary: true });
    const csv = bytes.toString('utf8');
    check(/^application\/octet-stream\b/.test(type) && csv.includes('Total quantity') &&
      csv.includes(baseline.productionDate) && /(?:^|,)"?100(?:\.0+)?"?(?:,|\r?$)/m.test(csv), 'CSV lacks the sealed lot date or total');
    await request(exportPath, { session: unrelated.session, expected: 403, binary: true });
    return { evidence: { companyId: f.company_a, baselineLotId: f.baseline_lot_a, totalQuantity: 100 } };
  });
  await scenario('no-company controls: global administrator is not enrolled and regional can inspect ordinary user', [ready], async () => {
    const { fixture: f } = state;
    const password = process.env.INATRACE_QA_DEMO_PASSWORD;
    const regional = actors.users.get('regional-admin');
    let noCompanyId;
    for (const [alias, role] of [['qa-system-global', 'SYSTEM_ADMIN'], ['qa-no-company', 'USER']]) {
      const session = await login(`${alias}@inatrace.test`, password);
      const { data } = await request('/api/user/profile', { session });
      check(id(data) === f.users[alias] && data.role === role && data.status === 'ACTIVE' && data.companyIds?.length === 0 &&
        data.companyIdsAdmin?.length === 0, 'no-company profile must match DB seed and lack enrollment');
      await request(`/api/company/profile/${f.company_a}`, { session, expected: role === 'SYSTEM_ADMIN' ? 200 : 403 });
      await request(`${people}/${f.company_a}/FARMER`, { session, expected: 403 });
      if (role === 'USER') noCompanyId = id(data);
    }
    const visible = await request(`/api/user/admin/profile/${noCompanyId}`, { session: regional.session });
    check(id(visible.data) === noCompanyId, 'regional inspection should return the seeded unassigned user');
    return { evidence: { noCompanyId, globalAdminId: f.users['qa-system-global'] } };
  });
  await scenario('inactive fixture login: unconfirmed, confirmed-email and deactivated are 403', [ready], async () => {
    const password = process.env.INATRACE_QA_DEMO_PASSWORD;
    const expected = [['qa-unconfirmed', 'UNCONFIRMED'], ['qa-confirmed', 'CONFIRMED_EMAIL'], ['qa-deactivated', 'DEACTIVATED']];
    const evidence = {};
    for (const [alias, status] of expected) {
      const userId = state.fixture.users[alias];
      const { data } = await request(`/api/user/admin/profile/${userId}`, { session: state.system.session });
      check(id(data) === userId && data.status === status, 'inactive account fixture status differs');
      const response = await request('/api/user/login', {
        method: 'POST', expected: 403, body: { username: `${alias}@inatrace.test`, password },
      });
      check(response.headers.getSetCookie().length === 0, 'inactive credentials must not issue session cookies');
      evidence[status] = userId;
    }
    return { evidence };
  });
  await runMasterData(suite, state, ready);
  await runStock(suite, state, ready);
  await runProcessing(suite, state, ready);
  await runCommerce(suite, state, ready);
  await runLinked(suite, state, ready);
}
