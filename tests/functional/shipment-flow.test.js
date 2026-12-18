import { expect } from 'chai';
import { api } from './helpers/api.js';
import { expectError, expectSuccess, expectIsoDate } from './helpers/assertions.js';
import { createUser, createCourier, buildOrderBody } from './helpers/factories.js';
import { PDF, listUploadedFiles } from './helpers/fixtures.js';
import { ORDER_STATUS, ORDER_PRIORITY, DELIVERY_STATUS } from '../../src/constants/index.js';
import { ERROR_CODES } from '../../src/errors/index.js';

// Flujo principal de un envío: creación y actualización de punta a punta, como lo usaría un cliente real.
describe('Flujo principal de un envío (creación y actualización de punta a punta)', () => {
  it('cliente → pedido → envío → repartidor → en camino → comprobante → entregado → seguimiento → baja', async () => {
    // 1. Datos base: un cliente y un repartidor
    const customer = await createUser({ name: 'Ana Cliente' });
    const courier = await createCourier({ name: 'Luis Repartidor' });

    // 2. El cliente hace un pedido
    const order = expectSuccess(
      await api().post('/api/orders').send(buildOrderBody(customer._id, { priority: ORDER_PRIORITY.URGENT })),
      201
    );
    expect(order).to.include({ customer: customer._id, status: ORDER_STATUS.PENDING, priority: ORDER_PRIORITY.URGENT, total: 250 });

    // 3. Se confirma el pedido
    const confirmed = expectSuccess(await api().patch(`/api/orders/${order._id}/status`).send({ status: ORDER_STATUS.CONFIRMED }));
    expect(confirmed.status).to.equal(ORDER_STATUS.CONFIRMED);

    // 4. Se crea el envío (entrega) del pedido: nace pendiente y sin repartidor
    const delivery = expectSuccess(await api().post('/api/deliveries').send({ order: order._id }), 201);
    expect(delivery).to.include({ order: order._id, status: DELIVERY_STATUS.PENDING, courier: null });
    expect(delivery.trackingCode).to.match(/^SN-[0-9A-F]{8}$/);

    // 5. El cliente consulta el seguimiento con el código
    const trackingPending = expectSuccess(await api().get(`/api/deliveries/tracking/${delivery.trackingCode}`));
    expect(trackingPending.status).to.equal(DELIVERY_STATUS.PENDING);

    // 6. Se asigna el repartidor y el envío sale: el pedido también pasa a "en camino"
    const inTransit = expectSuccess(
      await api().patch(`/api/deliveries/${delivery._id}`).send({ status: DELIVERY_STATUS.IN_TRANSIT, courier: courier._id })
    );
    expect(inTransit).to.include({ status: DELIVERY_STATUS.IN_TRANSIT, courier: courier._id });
    expect(inTransit.deliveredAt).to.equal(null);
    expectSuccess(await api().patch(`/api/orders/${order._id}/status`).send({ status: ORDER_STATUS.IN_TRANSIT }));
    expect(expectSuccess(await api().get(`/api/deliveries/tracking/${delivery.trackingCode}`)).status).to.equal(DELIVERY_STATUS.IN_TRANSIT);

    // 7. El repartidor sube el comprobante de entrega
    const withReceipt = expectSuccess(
      await api().post(`/api/deliveries/${delivery._id}/receipts`)
        .attach('receipt', PDF, { filename: 'firma.pdf', contentType: 'application/pdf' }),
      201
    );
    expect(withReceipt.receipts).to.have.lengthOf(1);
    expect(await listUploadedFiles()).to.deep.equal([withReceipt.receipts[0].path]);

    // 8. Se marca como entregado (y el pedido también)
    const delivered = expectSuccess(
      await api().patch(`/api/deliveries/${delivery._id}`).send({ status: DELIVERY_STATUS.DELIVERED })
    );
    expect(delivered.status).to.equal(DELIVERY_STATUS.DELIVERED);
    expectIsoDate(delivered.deliveredAt);
    expectSuccess(await api().patch(`/api/orders/${order._id}/status`).send({ status: ORDER_STATUS.DELIVERED }));

    // 9. Todo queda consistente al consultarlo
    const finalOrder = expectSuccess(await api().get(`/api/orders/${order._id}`));
    expect(finalOrder.status).to.equal(ORDER_STATUS.DELIVERED);

    const finalDelivery = expectSuccess(await api().get(`/api/deliveries/${delivery._id}`));
    expect(finalDelivery).to.include({ status: DELIVERY_STATUS.DELIVERED, courier: courier._id, order: order._id });
    expect(finalDelivery.receipts).to.have.lengthOf(1);
    expect(finalDelivery.deliveredAt).to.equal(delivered.deliveredAt);

    const finalTracking = expectSuccess(await api().get(`/api/deliveries/tracking/${delivery.trackingCode}`));
    expect(finalTracking.status).to.equal(DELIVERY_STATUS.DELIVERED);
    expect(finalTracking.deliveredAt).to.equal(delivered.deliveredAt);

    // 10. Aparece en los listados filtrados
    const deliveredByCourier = expectSuccess(await api().get(`/api/deliveries?status=${DELIVERY_STATUS.DELIVERED}&courier=${courier._id}`));
    expect(deliveredByCourier.map((d) => d._id)).to.deep.equal([delivery._id]);
    const deliveredOrders = expectSuccess(await api().get(`/api/orders?customer=${customer._id}&status=${ORDER_STATUS.DELIVERED}`));
    expect(deliveredOrders.map((o) => o._id)).to.deep.equal([order._id]);

    // 11. Baja del envío: desaparece y se limpia su comprobante del disco
    expect((await api().delete(`/api/deliveries/${delivery._id}`)).status).to.equal(204);
    expectError(await api().get(`/api/deliveries/tracking/${delivery.trackingCode}`), {
      status: 404, code: ERROR_CODES.DELIVERY_NOT_FOUND,
    });
    expect(await listUploadedFiles()).to.deep.equal([]);
  });

  it('un envío no puede salir ni entregarse sin repartidor, y el intento no cambia nada', async () => {
    const customer = await createUser();
    const order = expectSuccess(await api().post('/api/orders').send(buildOrderBody(customer._id)), 201);
    const delivery = expectSuccess(await api().post('/api/deliveries').send({ order: order._id }), 201);

    expectError(await api().patch(`/api/deliveries/${delivery._id}`).send({ status: DELIVERY_STATUS.DELIVERED }), {
      status: 409, code: ERROR_CODES.DELIVERY_COURIER_REQUIRED,
    });

    const unchanged = expectSuccess(await api().get(`/api/deliveries/${delivery._id}`));
    expect(unchanged).to.include({ status: DELIVERY_STATUS.PENDING, courier: null });
    expect(unchanged.deliveredAt).to.equal(null);
    expect(expectSuccess(await api().get(`/api/orders/${order._id}`)).status).to.equal(ORDER_STATUS.PENDING);
  });
});
