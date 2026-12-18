// Borra archivos subidos sin romper la operación principal: si uno falla, se registra y se sigue.
export async function removeFilesQuietly({ fileStorage, files = [], logger }) {
  if (!fileStorage) return 0;
  let removed = 0;
  for (const file of files) {
    try {
      await fileStorage.remove(file.path);
      removed += 1;
    } catch (error) {
      logger?.warning?.(`No se pudo eliminar el archivo ${file.path}: ${error.message}`);
    }
  }
  return removed;
}
