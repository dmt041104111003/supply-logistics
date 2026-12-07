import { check, id, one, page, ref } from './http.mjs';
import { createPurchase, productionDate } from './stock.mjs';

const people = '/api/company/userCustomers';
const facility = '/api/chain/facility';
const valueChain = '/api/chain/value-chain';
const labels = '/api/product/label';
const payments = '/api/chain/payment';
const orders = '/api/chain/product-order';

export async function runMasterData(suite, state, ready) {
  const { request, scenario } = suite;
  const peopleCase = 'farmer and collector: own-company create/read and unrelated refusal';
  const farmerId = await scenario(peopleCase, [ready], async () => {
    const { fixture: f, owner, unrelated, runId } = state;
    const evidence = {};
    for (const type of ['FARMER', 'COLLECTOR']) {
      const marker = `${runId}-${type}`;
      const body = { type, name: 'Synthetic', surname: marker, farmerCompanyInternalId: marker };
      const { data } = await request(`${people}/add/${f.company_a}`, { method: 'POST', session: owner.session, body });
      const personId = id(data);
      evidence[type.toLowerCase() + 'Id'] = personId;
      const { data: detail } = await request(`${people}/${personId}`, { session: owner.session });
      check(id(detail) === personId && detail.type === type && detail.surname === marker, 'customer record did not persist');
      const { data: listing } = await request(`${people}/${f.company_a}/${type}?limit=100`, { session: owner.session });
      one(page(listing), (row) => row.id === personId && row.surname === marker, `own ${type.toLowerCase()} list`);
      await request(`${people}/${personId}`, { session: unrelated.session, expected: 403, marker });
    }
    return { value: evidence.farmerId, evidence };
  });
  await scenario('farmer edit and search: owner persists, foreign write denied', [peopleCase], async () => {
    const { fixture: f, owner, unrelated, runId } = state;
    const marker = `${runId}-FARMER`;
    const { data: original } = await request(`${people}/${farmerId}`, { session: owner.session });
    const body = {
      ...original,
      name: 'UpdatedSynthetic',
      location: { ...original.location, address: { ...original.location?.address, country: ref(f.country_vn) } },
      bank: original.bank ?? {},
      farm: { ...original.farm, farmPlantInformationList: original.farm?.farmPlantInformationList ?? [] },
      associations: original.associations ?? [],
      cooperatives: original.cooperatives ?? [],
      certifications: original.certifications ?? [],
      plots: original.plots ?? [],
    };
    await request(`${people}/edit`, { method: 'PUT', session: unrelated.session, body, expected: 403, marker });
    const { data: afterDenied } = await request(`${people}/${farmerId}`, { session: owner.session });
    check(afterDenied.name === original.name && afterDenied.surname === marker, 'foreign edit changed farmer');
    await request(`${people}/edit`, { method: 'PUT', session: owner.session, body });
    const { data: updated } = await request(`${people}/${farmerId}`, { session: owner.session });
    check(updated.name === body.name && updated.surname === marker &&
      updated.location?.address?.country?.id === f.country_vn, 'own farmer edit did not persist');
    const query = new URLSearchParams({ query: marker, limit: '100' });
    const path = `${people}/${f.company_a}/FARMER?${query}`;
    const { data: listing } = await request(path, { session: owner.session });
    one(page(listing), (row) => row.id === farmerId && row.name === body.name, 'search updated farmer');
    await request(path, { session: unrelated.session, expected: 403, marker });
    return { evidence: { farmerId, countryId: f.country_vn } };
  });
  await scenario('farmer plot: validation rejects invalid coordinates, valid geometry persists',
    [peopleCase], async () => {
        const { fixture: f, owner, unrelated, runId } = state;
        const path = `${people}/${farmerId}/plots/add`;
        const coordinates = [[12.4, 108.1], [12.4, 108.2], [12.5, 108.2], [12.4, 108.1]]
          .map(([latitude, longitude]) => ({ latitude, longitude }));
        const body = { plotName: `${runId}-PLOT`, crop: ref(f.product_type_coffee), unit: 'ha', size: 1, coordinates };
        await request(path, {
          method: 'POST', session: owner.session, expected: 400, apiStatus: 'INVALID_REQUEST',
          body: { ...body, coordinates: [{ latitude: 200, longitude: 108.1 }] },
        });
        await request(path, { method: 'POST', session: unrelated.session, expected: 403, body, marker: body.plotName });
        const { data } = await request(path, { method: 'POST', session: owner.session, body });
        const plotId = id(data);
        const { data: farmer } = await request(`${people}/${farmerId}`, { session: owner.session });
        const plot = one(farmer.plots, (row) => row.id === plotId && row.plotName === body.plotName, 'persisted owned plot');
        check(farmer.plots.length === 1 && plot.crop?.id === f.product_type_coffee &&
          JSON.stringify(plot.coordinates.map(({ latitude, longitude }) => [latitude, longitude]).sort()) ===
          JSON.stringify(coordinates.map(({ latitude, longitude }) => [latitude, longitude]).sort()),
        'only the permitted plot and submitted coordinates may persist');
        return { evidence: { farmerId, plotId } };
    });

  await scenario('facility administration: member denied, company admin creates and toggles state', [ready], async () => {
    const { fixture: f, owner, companyAdmin, runId } = state;
    const marker = `${runId}-FACILITY`;
    const body = {
      name: marker, company: ref(f.company_a), facilityType: ref(f.facility_type_storage),
      facilityLocation: { pinName: marker, address: { country: ref(f.country_vn) } },
      isCollectionFacility: false, isPublic: false, translations: [{ language: 'EN', name: marker }],
    };
    await request(facility, { method: 'PUT', session: owner.session, body, expected: 403, marker });
    const { data: created } = await request(facility, { method: 'PUT', session: companyAdmin.session, body });
    const facilityId = id(created);
    const detail = `${facility}/${facilityId}/detail`;
    const { data } = await request(detail, { session: companyAdmin.session });
    check(id(data) === facilityId && data.name === marker && data.company?.id === f.company_a &&
      data.deactivated === false, 'new facility must be active and owned by the requesting company');
    for (const [action, deactivated] of [['deactivate', true], ['activate', false]]) {
      await request(`${facility}/${facilityId}/${action}`, { method: 'PUT', session: companyAdmin.session });
      const result = await request(detail, { session: companyAdmin.session });
      check(id(result.data) === facilityId && result.data.deactivated === deactivated, 'facility state did not persist');
    }
    return { evidence: { facilityId } };
  });

  await scenario('value chain: system creates, disables and re-enables; ordinary member cannot create', [ready], async () => {
    const { fixture: f, owner, system, runId } = state;
    const body = { name: `${runId}-CHAIN`, description: 'Synthetic QA', productType: ref(f.product_type_coffee) };
    await request(valueChain, { method: 'PUT', session: owner.session, expected: 403, body, marker: body.name });
    const created = await request(valueChain, { method: 'PUT', session: system.session, body });
    const valueChainId = id(created.data);
    const detail = `${valueChain}/${valueChainId}`;
    const verify = async (status) => {
      const { data } = await request(detail, { session: system.session });
      check(id(data) === valueChainId && data.name === body.name && data.productType?.id === f.product_type_coffee &&
        data.valueChainStatus === status, 'value-chain identity, product type or state differs');
    };
    await verify('ENABLED');
    await request(`${detail}/disable`, { method: 'POST', session: system.session });
    await verify('DISABLED');
    await request(`${detail}/enable`, { method: 'POST', session: system.session });
    await verify('ENABLED');
    return { evidence: { valueChainId } };
  });
}

export async function runCommerce(suite, state, ready) {
  const { request, scenario } = suite;
  await scenario('customer and product order: persisted line and company scope', [ready], async () => {
    const { fixture: f, owner, unrelated, runId } = state;
    const marker = `${runId}-CUSTOMER`;
    const customers = '/api/company/companyCustomers';
    const { data: customer } = await request(customers, {
      method: 'POST', session: owner.session,
      body: { companyId: f.company_a, name: marker, officialCompanyName: marker, location: { country: ref(f.country_vn) } },
    });
    const customerId = id(customer);
    const stored = await request(`${customers}/${customerId}`, { session: owner.session });
    check(id(stored.data) === customerId && stored.data.name === marker && stored.data.companyId === f.company_a,
      'company customer did not persist under the owner');
    await request(`${customers}/${customerId}`, { session: unrelated.session, expected: 403, marker });
    const orderId = `${runId}-ORDER`;
    const depot = ref(f.facility_a_depot);
    const body = {
      orderId, deliveryDeadline: '2025-11-04', facility: depot, customer: ref(customerId),
      items: [{ facility: depot, quoteFacility: depot, finalProduct: ref(f.final_product_a), totalQuantity: 10,
        processingOrder: { processingAction: ref(f.action_quote), initiatorUserId: owner.userId } }],
    };
    await request(orders, { method: 'POST', session: unrelated.session, expected: 403, body, marker: orderId });
    const { data: created } = await request(orders, { method: 'POST', session: owner.session, body });
    const orderIdNum = id(created);
    const { data } = await request(`${orders}/${orderIdNum}`, { session: owner.session });
    check(id(data) === orderIdNum && data.orderId === orderId && data.customer?.id === customerId &&
      data.facility?.id === f.facility_a_depot && data.deliveryDeadline === body.deliveryDeadline,
    'order ID, customer, facility or deadline differs');
    const line = one(data.items, (item) => item.totalQuantity === 10 &&
      item.orderType === 'GENERAL_ORDER', 'persisted product order stock line');
    const orderStockId = id(line);
    const lot = await request(`/api/chain/stock-order/${orderStockId}`, { session: owner.session });
    check(id(lot.data) === orderStockId && lot.data.finalProduct?.id === f.final_product_a &&
      lot.data.productOrder?.id === orderIdNum, 'stock detail must link to the final product and persisted order');
    await request(`${orders}/${orderIdNum}`, { session: unrelated.session, expected: 403, marker: orderId });
    return { evidence: { customerId, productOrderId: orderIdNum, orderStockId } };
  });

  await scenario('payment: unconfirmed to confirmed and stock paid/balance', [ready], async () => {
    const { fixture: f, owner, unrelated, runId } = state;
    const purchase = await createPurchase(request, state, 'PAYMENT-SOURCE');
    const sourceId = id(purchase);
    const receipt = `${runId}-PAYMENT`;
    const body = {
      stockOrder: ref(sourceId), recipientType: 'COMPANY', recipientCompany: ref(f.company_a),
      paymentPurposeType: 'INVOICE_PAYMENT', paymentStatus: 'UNCONFIRMED', paymentType: 'BANK_TRANSFER',
      amount: 25, currency: 'VND', receiptNumber: receipt, formalCreationTime: productionDate,
    };
    await request(payments, { method: 'PUT', session: unrelated.session, expected: 403, body, marker: receipt });
    const { data: created } = await request(payments, { method: 'PUT', session: owner.session, body });
    const paymentId = id(created);
    const detail = `${payments}/${paymentId}`;
    const readPayment = async (status) => {
      const { data } = await request(detail, { session: owner.session });
      check(id(data) === paymentId && data.receiptNumber === receipt && data.stockOrder?.id === sourceId &&
        data.paymentStatus === status && data.amount === 25 && data.totalPaid === 25,
      'payment must retain the persisted receipt, lot, status and amounts');
      return data;
    };
    await readPayment('UNCONFIRMED');
    const confirm = { id: paymentId, paymentStatus: 'CONFIRMED' };
    await request(payments, { method: 'PUT', session: unrelated.session, expected: 403, body: confirm, marker: receipt });
    await readPayment('UNCONFIRMED');
    await request(payments, { method: 'PUT', session: owner.session, body: confirm });
    const confirmed = await readPayment('CONFIRMED');
    check(confirmed.paymentConfirmedByUser?.id === owner.userId, 'confirmation must identify the authenticated owner');
    const { data: stock } = await request(`/api/chain/stock-order/${sourceId}`, { session: owner.session });
    check(stock.cost === 80 && stock.paid === 25 && stock.balance === 55, 'payment must update real stock ledger');
    return { evidence: { sourceId, paymentId, confirmedBy: owner.userId, paid: 25, balance: 55 } };
  });

  await scenario('product and label: partner reads, unrelated denied, anonymous publication lifecycle', [ready], async () => {
    const { fixture: f, owner, system, partner, unrelated, runId } = state;
    const productName = `${runId}-PRODUCT`;
    const newProduct = await request('/api/product/create', {
      method: 'POST', session: system.session,
      body: {
        name: productName, company: ref(f.company_a), valueChain: ref(f.chain), dataSharingAgreements: [],
        associatedCompanies: [{ company: ref(f.company_a), type: 'OWNER' }, { company: ref(f.company_x), type: 'EXPORTER' }],
      },
    });
    const productId = id(newProduct.data);
    const product = await request(`/api/product/${productId}`, { session: partner.session });
    check(id(product.data) === productId && product.data.name === productName, 'associated company must read the new product');
    await request(`/api/product/${productId}`, { session: unrelated.session, expected: 403, marker: productName });
    const title = `${runId}-LABEL`;
    const { data: created } = await request(`${labels}/create`, {
      method: 'POST', session: owner.session, body: { productId, language: 'EN', title },
    });
    const labelId = id(created);
    const privatePath = `${labels}/${labelId}`;
    const { data: draft } = await request(privatePath, { session: partner.session });
    check(id(draft) === labelId && draft.title === title && draft.status === 'UNPUBLISHED' &&
      /^[a-f0-9]{32}$/i.test(draft.uuid), 'associated tenant must read the generated unpublished label');
    await request(privatePath, { session: unrelated.session, expected: 403, marker: title });
    const publicPath = `/api/public/product/label/${encodeURIComponent(draft.uuid)}`;
    await request(publicPath, { expected: 400, apiStatus: 'INVALID_REQUEST', marker: title });
    await request(`${labels}/execute/PUBLISH_LABEL`, { method: 'POST', session: owner.session, body: ref(labelId) });
    const { data } = await request(publicPath);
    check(id(data) === labelId && data.productId === productId && data.title === title &&
      data.status === 'PUBLISHED', 'anonymous publication must resolve the same label, product and title');
    await request(`${labels}/execute/UNPUBLISH_LABEL`, { method: 'POST', session: owner.session, body: ref(labelId) });
    await request(publicPath, { expected: 400, apiStatus: 'INVALID_REQUEST', marker: title });
    return { evidence: { labelId, productId } };
  });
}
