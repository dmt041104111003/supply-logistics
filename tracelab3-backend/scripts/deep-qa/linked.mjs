import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { check, id, one, page, ref } from './http.mjs';
import { createPurchase, exactPolygon, processLot, productionDate } from './stock.mjs';

const stock = '/api/chain/stock-order';

export async function runLinked(suite, state, ready) {
  const { request, scenario } = suite;
  const flow = 'linked trace: A farmer/plot and processing → X shipment and packing → anonymous timeline';
  const trace = await scenario(flow, [ready], async () => {
    const { fixture: f, owner, partner, unrelated, runId } = state;
    for (const key of ['facility_x_receive', 'action_x_quote', 'action_x_qr']) {
      check(Number.isSafeInteger(f[key]) && f[key] > 0, `linked trace requires DB fixture: ${key}`);
    }
    const { data: receiptFacility } = await request(`/api/chain/facility/${f.facility_x_receive}/detail`, { session: partner.session });
    check(id(receiptFacility) === f.facility_x_receive && receiptFacility.company?.id === f.company_x &&
      receiptFacility.name === 'VNQA-X-RECEIVE', 'linked receiving facility must be verified and X-owned');

    const people = '/api/company/userCustomers';
    const farmerMarker = `${runId}-LINKED-FARMER`;
    const { data: farmer } = await request(`${people}/add/${f.company_a}`, {
      method: 'POST', session: owner.session,
      body: { type: 'FARMER', name: 'Synthetic', surname: farmerMarker, farmerCompanyInternalId: farmerMarker },
    });
    const farmerId = id(farmer);
    const coordinates = [[12.4, 108.1], [12.4, 108.2], [12.5, 108.2], [12.4, 108.1]]
      .map(([latitude, longitude]) => ({ latitude, longitude }));
    const { data: plot } = await request(`${people}/${farmerId}/plots/add`, {
      method: 'POST', session: owner.session,
      body: { plotName: `${runId}-LINKED-PLOT`, crop: ref(f.product_type_coffee), coordinates, unit: 'ha', size: 1 },
    });
    const plotId = id(plot);
    const storedFarmer = await request(`${people}/${farmerId}`, { session: owner.session });
    const storedPlot = one(storedFarmer.data.plots, (row) => row.id === plotId && row.plotName === plot.plotName, 'linked farmer plot');
    const linkedState = { ...state, fixture: { ...f, farmer_a: farmerId } };
    const purchase = await createPurchase(request, linkedState, 'LINKED-PURCHASE');
    const processed = await processLot(request, linkedState, {
      source: purchase, name: 'LINKED-PROCESS', actionId: f.action_processing,
      orderType: 'PROCESSING_ORDER', facilityId: f.facility_a_depot, semiProductId: f.semi_roasted,
    });
    const { data: processedLot } = await request(`${stock}/${processed.evidence.outputId}`, { session: partner.session });
    check(processedLot.company?.id === f.company_a && processedLot.availableQuantity === 5, 'X must see the linked A stock');
    const xState = { ...linkedState, owner: partner };
    const shipment = await processLot(request, xState, {
      source: processedLot, quote: true, name: 'LINKED-SHIPMENT', actionId: f.action_x_quote,
      orderType: 'GENERAL_ORDER', facilityId: f.facility_x_receive, semiProductId: f.semi_roasted,
    });
    const { transactionId, outputId } = shipment.evidence;
    const approval = `/api/chain/transaction/${transactionId}/approve`;
    await request(approval, { method: 'PUT', session: owner.session, expected: 403 });
    await request(approval, { method: 'PUT', session: partner.session });
    const txs = await request(`/api/chain/transaction/list/input/stock-order/${outputId}`, { session: partner.session });
    one(page(txs.data), (row) => row.id === transactionId && row.status === 'EXECUTED' &&
      row.sourceStockOrder?.id === processed.evidence.outputId, 'X-approved transaction from A');
    const { data: shipped } = await request(`${stock}/${outputId}`, { session: partner.session });
    check(shipped.company?.id === f.company_x && shipped.availableQuantity === 5, 'X must own its approved and available shipment');

    const packed = await processLot(request, xState, {
      source: shipped, name: 'LINKED-PACK', actionId: f.action_x_qr, orderType: 'PROCESSING_ORDER',
      facilityId: f.facility_x_receive, semiProductId: f.semi_roasted,
    });
    const { data: terminal } = await request(`${stock}/${packed.evidence.outputId}`, { session: partner.session });
    check(terminal.qrCodeTagFinalProduct?.id === f.final_product_a &&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(terminal.qrCodeTag), 'packed X output must be tagged for the configured final product');
    const terminalPath = `${stock}/${packed.evidence.outputId}`;
    await request(terminalPath, { session: unrelated.session, expected: 403, marker: packed.identifier });
    const { data: privateHistory } = await request(`${terminalPath}/aggregated-history`, { session: partner.session });
    const purchases = privateHistory.timelineItems.flatMap((item) => item.purchaseOrders ?? []);
    const original = one(purchases, (row) => row.id === purchase.id && row.producerUserCustomer?.id === farmerId,
      'private linked purchase and farmer');
    check(purchases.length === 1 && original.totalQuantity === 20 && original.facility?.id === f.facility_a_depot,
      'private history must carry the exact original facility and quantity');
    for (const step of [processed, shipment, packed]) {
      one(privateHistory.timelineItems, (item) => item.processingOrder?.id === step.evidence.processingId, 'private linked action');
    }
    const { bytes } = await request(`${terminalPath}/exportGeoData`, { session: partner.session, binary: true });
    const polygons = exactPolygon(bytes, storedPlot.coordinates);
    await request(`${terminalPath}/exportGeoData`, { session: unrelated.session, expected: 403, binary: true });
    const publicQr = await request(`/api/public/stock-order/${encodeURIComponent(terminal.qrCodeTag)}?withHistory=true`);
    check(publicQr.data?.qrTag === terminal.qrCodeTag, 'signed-out tag must resolve linked terminal stock');
    const timeline = publicQr.data.historyTimeline?.items;
    for (const [type, name, location] of [[undefined, undefined, undefined],
      ['PROCESSING', 'VNQA-A-PROCESS', undefined], ['SHIPMENT', 'VNQA-X-QUOTE', 'VNQA-X-RECEIVE'],
      ['GENERATE_QR_CODE', 'VNQA-X-QR', 'VNQA-X-RECEIVE']]) {
      one(timeline, (event) => event.type === type && event.name === name && event.location === location &&
        event.date === productionDate, `public timeline ${type ?? 'PURCHASE'} and permitted location`);
    }
    check(timeline.length === 4 && typeof publicQr.data.producerName === 'string',
      'linked public history must contain exactly four steps and identify the producer');
    const publicTimeline = timeline.map(({ type, name, date, location }) => ({ type: type ?? 'PURCHASE', name, date, location }));
    return { value: { qrTag: terminal.qrCodeTag, terminalId: packed.evidence.outputId },
      evidence: { farmerId, plotId, purchaseId: id(purchase), companyA: f.company_a, companyX: f.company_x,
        processed: processed.evidence, shipment: shipment.evidence, packed: packed.evidence, publicTimeline,
        privatePurchaseQuantity: original.totalQuantity, privateFacilityId: original.facility.id, polygons } };
  });
  await scenario('linked consumer page: published label is linked to the tagged final product', [flow], async () => {
    const { fixture: f, owner, partner, runId } = state;
    const labels = '/api/product/label';
    const title = `${runId}-LINKED-CONSUMER-LABEL`;
    const { data: created } = await request(`${labels}/create`, {
      method: 'POST', session: owner.session,
      body: { productId: f.product_a, language: 'EN', title, fields: [{ name: 'name', visible: true }] },
    });
    const labelId = id(created);
    const { data: draft } = await request(`${labels}/${labelId}`, { session: owner.session });
    check(draft.productId === f.product_a && /^[a-f0-9]{32}$/i.test(draft.uuid), 'consumer label must belong to the QR product');
    const collection = `/api/product/${f.product_a}/finalProduct`;
    const { data: finalProduct } = await request(`${collection}/${f.final_product_a}`, { session: owner.session });
    check(id(finalProduct) === f.final_product_a && finalProduct.product?.id === f.product_a &&
      Array.isArray(finalProduct.labels), 'final product must match the tagged product and provide label references');
    await request(collection, {
      method: 'PUT', session: owner.session,
      body: { id: finalProduct.id, name: finalProduct.name, description: finalProduct.description,
        measurementUnitType: ref(id(finalProduct.measurementUnitType)),
        labels: [...finalProduct.labels.map((label) => ref(id(label))), ref(labelId)] },
    });
    await request(`${labels}/execute/PUBLISH_LABEL`, { method: 'POST', session: owner.session, body: ref(labelId) });
    const { data: published } = await request(`${collection}/${f.final_product_a}/labels`, { session: partner.session });
    one(published, (label) => label.id === labelId && label.status === 'PUBLISHED', 'published final-product label');
    const { data: publicLabel } = await request(`/api/public/product/label/${encodeURIComponent(draft.uuid)}`);
    check(id(publicLabel) === labelId && publicLabel.productId === f.product_a && publicLabel.title === title,
      'signed-out look-up must resolve the same published product label');
    one(publicLabel.fields, (field) => field.name === 'name' && field.value === 'VNQA-A-COFFEE', 'public product title field');
    if (process.env.INATRACE_QA_BROWSER_HANDOFF === '1') {
      check(process.env.TMPDIR, 'private handoff requires the run-owned TMPDIR');
      // The public route inputs are never logged or saved to the repo.
      await writeFile(join(process.env.TMPDIR, `${runId}-browser-pair.json`), JSON.stringify({
        route: `/q-cd/${draft.uuid}/${trace.qrTag}`, labelId, finalProductId: f.final_product_a, stockId: trace.terminalId,
      }), { flag: 'wx', mode: 0o600 });
    }
    return { evidence: { labelId, productId: f.product_a, finalProductId: f.final_product_a, stockId: trace.terminalId } };
  });
}
