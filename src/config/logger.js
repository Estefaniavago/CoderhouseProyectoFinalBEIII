import config from './index.js';
import { buildLogger } from './logger.factory.js';
import { NODE_ENVS, LOG_LEVELS } from '../constants/index.js';

// Instancia única del logger para toda la app.
// - development: consola con colores, nivel debug, archivos.
// - production: consola solo para errores fatales, nivel info en archivos (LOG_CONSOLE=true muestra todo).
// - test: silencioso y sin archivos.
const isTest = config.nodeEnv === NODE_ENVS.TEST;

const logger = buildLogger({
  level: config.logLevel,
  logDir: config.logDir,
  files: !isTest,
  colorize: config.nodeEnv === NODE_ENVS.DEVELOPMENT,
  // Fuera de desarrollo la consola queda en silencio (todo va a logs/), salvo los errores fatales,
  // para que una caída al arrancar siga siendo visible (por ejemplo en `docker logs`).
  consoleLevel: config.logConsole ? config.logLevel : LOG_LEVELS.FATAL,
  silent: isTest,
});

export default logger;
