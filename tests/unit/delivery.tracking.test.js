import assert from 'node:assert/strict';
import { DeliveryService } from '../../src/services/delivery.service.js';
import { removeFilesQuietly } from '../../src/utils/files.cleanup.js';
import { ERROR_CODES } from '../../src/errors/index.js';
import { LOG_LEVELS } from '../../src/constants/index.js';

const ID = 'a'.repeat(24);
const MISSING_ID = 'b'.repeat(24);

function setup({ receipts = [], removeFails = [] } = {}) {
  const logs = [];
  const logger = {};
  for (const level of Object.values(LOG_LEVELS)) logger[level] = (msg) => logs.push([level, msg]);

  const removed = [];
  const fileStorage = {
    async remove(path) {
      if (removeFails.includes(path)) throw new Error('permiso denegado');
      removed.push(path);
    },
  };
  const state = { deleted: [] };
  const deliveryRepository = {
    async getById(id) { return id === ID ? { _id: id, receipts } : null; },
    async delete(id) { state.deleted.push(id); },
    async getByTrackingCode(code) {
      return code === 'SN-2AEAC679'
        ? { trackingCode: code, status: 'IN_TRANSIT', scheduledAt: new Date(), deliveredAt: null, updatedAt: new Date() }
        : null;
    },
  };
  const service = new DeliveryService(deliveryRepository, {}, {}, logger, fileStorage);
  return { service, logs, removed, state };
}

describe('delivery.service: tracking y eliminación', () => {
  describe('getTracking', () => {
    it('devuelve la vista pública del seguimiento', async () => {
      const { service } = setup();
      const tracking = await service.getTracking('SN-2AEAC679');
      assert.deepEqual(Object.keys(tracking).sort(), ['deliveredAt', 'scheduledAt', 'status', 'trackingCode', 'updatedAt']);
    });

    it('no distingue mayúsculas ni espacios', async () => {
      const { service } = setup();
      assert.equal((await service.getTracking('  sn-2aeac679 ')).trackingCode, 'SN-2AEAC679');
    });

    it('código inexistente => DELIVERY_NOT_FOUND 404 con el campo trackingCode', async () => {
      const { service } = setup();
      await assert.rejects(
        () => service.getTracking('SN-00000000'),
        (error) =>
          error.code === ERROR_CODES.DELIVERY_NOT_FOUND &&
          error.statusCode === 404 &&
          error.details[0].field === 'trackingCode' &&
          error.details[0].value === 'SN-00000000'
      );
      await assert.rejects(() => service.getTracking(undefined), { code: ERROR_CODES.DELIVERY_NOT_FOUND });
    });
  });

  describe('delete', () => {
    it('elimina la entrega y borra sus comprobantes del disco', async () => {
      const receipts = [{ path: 'delivery-receipts/a.pdf' }, { path: 'delivery-receipts/b.png' }];
      const { service, removed, state, logs } = setup({ receipts });

      await service.delete(ID);

      assert.deepEqual(state.deleted, [ID]);
      assert.deepEqual(removed, ['delivery-receipts/a.pdf', 'delivery-receipts/b.png']);
      assert.match(logs.at(-1)[1], /^Entrega eliminada: .* \(2 comprobantes/);
    });

    it('si un archivo no se puede borrar, igual elimina la entrega y registra un warning', async () => {
      const receipts = [{ path: 'delivery-receipts/a.pdf' }, { path: 'delivery-receipts/b.png' }];
      const { service, removed, state, logs } = setup({ receipts, removeFails: ['delivery-receipts/a.pdf'] });

      await service.delete(ID);

      assert.deepEqual(state.deleted, [ID]);
      assert.deepEqual(removed, ['delivery-receipts/b.png']);
      assert.ok(logs.some(([level, msg]) => level === LOG_LEVELS.WARNING && msg.includes('a.pdf')));
    });

    it('INVALID_ID / DELIVERY_NOT_FOUND: no borra nada', async () => {
      const { service, state, removed } = setup({ receipts: [{ path: 'x' }] });
      await assert.rejects(() => service.delete('123'), { code: ERROR_CODES.INVALID_ID });
      await assert.rejects(() => service.delete(MISSING_ID), { code: ERROR_CODES.DELIVERY_NOT_FOUND });
      assert.deepEqual(state.deleted, []);
      assert.deepEqual(removed, []);
    });
  });

  describe('removeFilesQuietly', () => {
    it('sin almacenamiento o sin archivos no hace nada', async () => {
      assert.equal(await removeFilesQuietly({ fileStorage: null, files: [{ path: 'a' }] }), 0);
      assert.equal(await removeFilesQuietly({ fileStorage: { remove: async () => {} }, files: undefined }), 0);
    });
  });
});
