import { check, id, one, page, ref } from './http.mjs';

const stock = '/api/chain/stock-order';
const processing = '/api/chain/processing-order';
const transaction = '/api/chain/transaction';
export const productionDate = '2025-08-20';

export function exactPolygon(bytes, plotCoordinates) {
  const geo = JSON.parse(bytes.toString('utf8'));
  check(geo.type === 'FeatureCollection' && Array.isArray(geo.features), 'expected a GeoJSON FeatureCollection');
  const polygons = geo.features.filter((feature) => feature.geometry?.type === 'Polygon');
  const sealedRing = plotCoordinates.map(({ longitude, latitude }) => [longitude, latitude]);
  check(polygons.some(({ geometry: { coordinates } }) => coordinates.some((ring) =>
    ring.length >= 4 && JSON.stringify(ring[0]) === JSON.stringify(ring.at(-1)) &&
    JSON.stringify([...ring].sort()) === JSON.stringify([...sealedRing].sort()))),
  'stock geodata must contain the exact closed ring from the purchase farmer plot');
  return polygons.length;
}

export async function createPurchase(request, state, suffix) {
  const { fixture: f, owner, runId } = state;
  const identifier = `${runId}-${suffix}`;
  const { data: created } = await request(stock, {
    method: 'PUT', session: owner.session,
    body: {
      identifier, orderType: 'PURCHASE_ORDER', facility: ref(f.facility_a_depot),
      semiProduct: ref(f.semi_green), producerUserCustomer: ref(f.farmer_a),
      totalQuantity: 20, totalGrossQuantity: 20, fulfilledQuantity: 0,
      pricePerUnit: 4, preferredWayOfPayment: 'BANK_TRANSFER', productionDate, currency: 'VND',
    },
  });
  const sourceId = id(created);
  const { data } = await request(`${stock}/${sourceId}`, { session: owner.session });
  check(id(data) === sourceId && data.identifier === identifier &&
    data.company?.id === f.company_a && data.facility?.id === f.facility_a_depot &&
    data.producerUserCustomer?.id === f.farmer_a && data.semiProduct?.id === f.semi_green &&
    data.orderType === 'PURCHASE_ORDER' && data.productionDate === productionDate &&
    data.totalQuantity === 20 && data.fulfilledQuantity === 20 && data.availableQuantity === 20 &&
    data.currency === 'VND' && data.cost === 80 && data.paid === 0 && data.balance === 80,
  'purchase must persist the submitted linkage, date, quantities and opening balance');
  return data;
}

export async function runStock(suite, state, ready) {
  const { scenario, request } = suite;
  await scenario('trace receipt: create, update and deny foreign write without financial fields', [ready], async () => {
    const { fixture: f, owner, unrelated, runId } = state;
    const receipt = {
      identifier: `${runId}-TRACE-RECEIPT`, orderType: 'PURCHASE_ORDER',
      facility: ref(f.facility_a_depot), semiProduct: ref(f.semi_green),
      producerUserCustomer: ref(f.farmer_a), totalGrossQuantity: 20, totalQuantity: 20,
      fulfilledQuantity: 0, productionDate
    };
    await request(stock, { method: 'PUT', session: unrelated.session, body: receipt, expected: 403 });
    const { data: created } = await request(stock, { method: 'PUT', session: owner.session, body: receipt });
    const receiptId = id(created);
    await request(stock, {
      method: 'PUT', session: owner.session, body: { ...receipt, id: receiptId, comments: 'QA receipt update' }
    });
    const { data } = await request(`${stock}/${receiptId}`, { session: owner.session });
    check(data.identifier === receipt.identifier && data.comments === 'QA receipt update' &&
      data.producerUserCustomer?.id === f.farmer_a && data.totalQuantity === 20 &&
      ['currency', 'pricePerUnit', 'cost', 'paid', 'balance', 'preferredWayOfPayment'].every(key => data[key] == null),
    'trace receipt must retain its provenance without writing financial data');
    return { evidence: { receiptId, farmerId: f.farmer_a } };
  });
  const flow = 'purchase: opening quantity and financial balance';
  const source = await scenario(flow, [ready], async () => {
    const source = await createPurchase(request, state, 'PURCHASE');
    return { value: source, evidence: { sourceId: id(source), available: source.availableQuantity, balance: source.balance } };
  });

  await scenario('stock detail: partner read and unrelated deny', [flow], async () => {
    const path = `${stock}/${id(source)}`;
    const { data } = await request(path, { session: state.partner.session });
    check(id(data) === source.id && data.identifier === source.identifier, 'associated-company read must return the real stock');
    await request(path, { session: state.unrelated.session, expected: 403, marker: source.identifier });
    return { evidence: { sourceId: source.id, ownerId: state.owner.userId, readerId: state.partner.userId } };
  });

  await scenario('stock geodata: real polygon, protected against unrelated company', [flow], async () => {
    const { bytes, type } = await request(`${stock}/${source.id}/exportGeoData`, { session: state.owner.session, binary: true });
    check(/^application\/octet-stream\b/.test(type), 'geodata download must be an octet stream');
    const polygons = exactPolygon(bytes, state.plot.coordinates);
    await request(`${stock}/${source.id}/exportGeoData`, { session: state.unrelated.session, expected: 403, binary: true });
    return { evidence: { sourceId: source.id, farmerId: state.fixture.farmer_a, polygons } };
  });
}

export async function processLot(request, state, variant) {
  const { owner, runId } = state;
  const source = variant.source ?? await createPurchase(request, state, `${variant.name}-INPUT`);
  const sourceId = id(source);
  const sourceCompanyId = id(source.company);
  const targetCompanyId = owner.companyId;
  const identifier = `${runId}-${variant.name}-OUTPUT`;
  const { data: created } = await request(processing, {
    method: 'PUT', session: owner.session,
    body: {
      processingAction: ref(variant.actionId), initiatorUserId: owner.userId, processingDate: productionDate,
      inputTransactions: [{
        company: ref(sourceCompanyId),
        sourceStockOrder: {
          id: sourceId, orderType: source.orderType, totalQuantity: source.totalQuantity,
          fulfilledQuantity: source.fulfilledQuantity, availableQuantity: source.availableQuantity,
        },
        status: variant.quote ? 'PENDING' : 'EXECUTED', inputQuantity: 5, outputQuantity: 5,
      }],
      targetStockOrders: [{
        identifier, orderType: variant.orderType, company: ref(targetCompanyId), facility: ref(variant.facilityId),
        ...(variant.quote ? { quoteFacility: ref(variant.facilityId) } : {}),
        semiProduct: ref(variant.semiProductId), totalQuantity: variant.quote ? 10 : 5,
        fulfilledQuantity: 0, availableQuantity: 0, productionDate,
      }],
    },
  });
  const processingId = id(created);
  const { data: detail } = await request(`${processing}/${processingId}`, { session: owner.session });
  const output = one(detail.targetStockOrders, ({ identifier: label }) => label === identifier, 'processing output');
  const input = one(detail.inputTransactions, (row) => row.sourceStockOrder?.id === sourceId, 'processing input');
  const outputId = id(output);
  const transactionId = id(input);
  check(id(detail) === processingId && detail.processingAction?.id === variant.actionId &&
    detail.processingDate === productionDate && output.semiProduct?.id === variant.semiProductId &&
    output.facility?.id === variant.facilityId && output.orderType === variant.orderType &&
    output.totalQuantity === (variant.quote ? 10 : 5) && output.availableQuantity === (variant.quote ? 0 : 5),
  'processing readback must link action, transaction, output master, destination and quantities');
  check(input.status === (variant.quote ? 'PENDING' : 'EXECUTED') && input.inputQuantity === 5 &&
    input.outputQuantity === 5, 'processing input must reflect its submitted status and quantity');
  const reread = await request(`${stock}/${sourceId}`, { session: owner.session });
  check(reread.data.availableQuantity === source.availableQuantity - 5, 'processing must debit the source by exactly 5');
  return { source, output, identifier, evidence: { sourceId, processingId, outputId, transactionId } };
}

export async function runProcessing(suite, state, ready) {
  const { scenario, request } = suite;
  if (!state) return;
  const { fixture: f, owner, partner, unrelated } = state;
  const variants = [
    { name: 'PROCESS', actionId: f.action_processing, orderType: 'PROCESSING_ORDER', facilityId: f.facility_a_depot, semiProductId: f.semi_roasted },
    { name: 'TRANSFER', actionId: f.action_transfer, orderType: 'TRANSFER_ORDER', facilityId: f.facility_a_store, semiProductId: f.semi_green },
    { name: 'QR', actionId: f.action_qr, orderType: 'PROCESSING_ORDER', facilityId: f.facility_a_depot, semiProductId: f.semi_green },
  ];
  for (const variant of variants) {
    await scenario(`${variant.name}: persisted input, output, and exact stock debit`, [ready], async () => {
      const receipt = await processLot(request, state, variant);
      const { output, evidence } = receipt;
      if (variant.name === 'PROCESS') {
        const path = `${processing}/${evidence.processingId}`;
        const { data } = await request(path, { session: partner.session });
        check(id(data) === evidence.processingId, 'associated-company processing detail must match owner ID');
        await request(path, { session: unrelated.session, expected: 403, marker: receipt.identifier });
      }
      if (variant.name === 'QR') {
        check(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(output.qrCodeTag) &&
          output.qrCodeTagFinalProduct?.id === f.final_product_a, 'expected app-generated tag and final-product link');
        const { data } = await request(`/api/public/stock-order/${encodeURIComponent(output.qrCodeTag)}?withHistory=true`);
        check(data.qrTag === output.qrCodeTag && Array.isArray(data.historyTimeline?.items) &&
          data.historyTimeline.items.length > 0, 'signed-out QR lookup must resolve the generated tag and nonempty history');
        if (output.orderId != null) check(data.orderId === output.orderId, 'public QR lookup returned the wrong order ID');
      }
      return { evidence };
    });
  }

  for (const decision of ['approve', 'reject']) {
    await scenario(`quote ${decision}: permission gate, terminal transaction, and inventory`, [ready], async () => {
      const { source, identifier, evidence } = await processLot(request, state, {
        quote: true, name: decision.toUpperCase(), actionId: f.action_quote, orderType: 'GENERAL_ORDER',
        facilityId: f.facility_a_depot, semiProductId: f.semi_green,
      });
      const { transactionId, sourceId, outputId } = evidence;
      const list = `${transaction}/list/input/stock-order/${outputId}`;
      const lookup = async () => one(page((await request(list, { session: owner.session })).data),
        (row) => row.id === transactionId, 'quote transaction');
      check((await lookup()).status === 'PENDING', 'quote must expose a real pending input before decision');
      const path = `${transaction}/${transactionId}/${decision}`;
      const comment = 'VNQA rejection';
      const body = decision === 'reject' ? { id: transactionId, rejectComment: comment } : undefined;
      await request(path, { method: 'PUT', session: unrelated.session, body, expected: 403, marker: identifier });
      check((await lookup()).status === 'PENDING', 'unrelated decision must not change status');
      await request(path, { method: 'PUT', session: owner.session, body });
      const result = await lookup();
      const approved = decision === 'approve';
      check(result.status === (approved ? 'EXECUTED' : 'CANCELED') && (approved || result.rejectComment === comment),
        'owner decision must persist the expected terminal status and rejection comment');
      const src = await request(`${stock}/${sourceId}`, { session: owner.session });
      const dst = await request(`${stock}/${outputId}`, { session: owner.session });
      check(src.data.availableQuantity === source.availableQuantity - (approved ? 5 : 0) &&
        dst.data.availableQuantity === (approved ? 5 : 0), 'decision must update the exact source and quote quantities');
      return { evidence: { ...evidence, transactionStatus: result.status, sourceAvailable: src.data.availableQuantity,
        quoteAvailable: dst.data.availableQuantity } };
    });
  }
}
