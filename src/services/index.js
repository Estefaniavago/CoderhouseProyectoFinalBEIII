// Composition root: acá se "cablean" las dependencias (Service <- Repository, Logger).
import bcrypt from 'bcryptjs';
import config from '../config/index.js';
import logger from '../config/logger.js';
import { LocalFileStorage } from '../storage/local.file.storage.js';
import productRepository from '../repositories/product.repository.js';
import userRepository from '../repositories/user.repository.js';
import orderRepository from '../repositories/order.repository.js';
import deliveryRepository from '../repositories/delivery.repository.js';
import { ProductService } from './product.service.js';
import { UserService } from './user.service.js';
import { DeliveryService } from './delivery.service.js';
import { OrderService } from './order.service.js';
import { MockService } from './mock.service.js';
import { LogService } from './log.service.js';
import { HealthService } from './health.service.js';
import { getDatabaseState } from '../config/db.config.js';
import { DocumentService } from './document.service.js';

const HASH_ROUNDS = 10;

export const productService = new ProductService(productRepository, logger);
// Un único almacenamiento de archivos compartido (carga y limpieza usan la misma carpeta).
const fileStorage = new LocalFileStorage({ rootDir: config.upload.dir });

export const userService = new UserService(userRepository, logger, fileStorage);
export const orderService = new OrderService(orderRepository, userRepository, logger);
export const deliveryService = new DeliveryService(deliveryRepository, orderRepository, userRepository, logger, fileStorage);
export const documentService = new DocumentService({
  userRepository,
  deliveryRepository,
  fileStorage,
  logger,
});
export const healthService = new HealthService({ environment: config.nodeEnv, getDatabaseState });
export const logService = new LogService(logger);
export const mockService = new MockService({
  userRepository,
  orderRepository,
  deliveryRepository,
  hashPassword: (plain) => bcrypt.hash(plain, HASH_ROUNDS),
  logger,
});
