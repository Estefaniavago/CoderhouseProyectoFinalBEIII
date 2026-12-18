import { PAGINATION } from '../constants/index.js';
import { DeliveryModel } from '../models/delivery.model.js';

class DeliveryRepository {
  async create(data) {
    const delivery = await DeliveryModel.create(data);
    return delivery.toObject({ versionKey: false });
  }

  async getAll({ filters = {}, page = PAGINATION.DEFAULT_PAGE, limit = PAGINATION.DEFAULT_LIMIT } = {}) {
    return DeliveryModel.find(filters, '-__v')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();
  }

  async getById(id) {
    return DeliveryModel.findById(id, '-__v').lean();
  }

  // Agrega los metadatos de un comprobante a la entrega (devuelve la entrega actualizada o null).
  async addReceipt(id, metadata) {
    return DeliveryModel.findByIdAndUpdate(
      id,
      { $push: { receipts: metadata } },
      { new: true, runValidators: true, projection: '-__v' }
    ).lean();
  }

  // Vista pública para el seguimiento: solo lo necesario, sin ids internos ni archivos.
  async getByTrackingCode(trackingCode) {
    return DeliveryModel.findOne(
      { trackingCode },
      'trackingCode status scheduledAt deliveredAt updatedAt -_id'
    ).lean();
  }

  async delete(id) {
    return DeliveryModel.findByIdAndDelete(id).lean();
  }

  async existsByOrder(orderId) {
    return DeliveryModel.exists({ order: orderId });
  }

  async update(id, data) {
    return DeliveryModel.findByIdAndUpdate(id, data, {
      new: true,
      runValidators: true,
      projection: '-__v',
    }).lean();
  }

  async insertMany(deliveries) {
    const inserted = await DeliveryModel.insertMany(deliveries);
    return inserted.length;
  }

  // De la lista de pedidos recibida, devuelve los ids que ya tienen entrega.
  async getOrderIdsWithDelivery(orderIds) {
    const deliveries = await DeliveryModel.find({ order: { $in: orderIds } }, 'order').lean();
    return deliveries.map((d) => String(d.order));
  }

  async deleteMocks() {
    const { deletedCount } = await DeliveryModel.deleteMany({ isMock: true });
    return deletedCount;
  }
}

export default new DeliveryRepository();
