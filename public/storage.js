export const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('thu-can', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('sessions', { keyPath: 'id' });
  request.onsuccess = () => {
    const db = request.result;
    db.onversionchange = () => db.close();
    resolve(db);
  };
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error('Hãy đóng các tab Thu Cân khác rồi tải lại.'));
});

export async function readSessions() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const request = db.transaction('sessions').objectStore('sessions').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Read and write in the same transaction so another tab cannot overwrite an entry.
export async function writeSession(id, update) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('sessions', 'readwrite');
    const store = transaction.objectStore('sessions');
    const request = store.get(id);
    let result;
    let validationError;
    request.onsuccess = () => {
      try {
        result = update(request.result);
        if (result === null) store.delete(id);
        else store.put(result);
      } catch (error) {
        validationError = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(validationError ?? transaction.error ?? new Error('Không lưu được dữ liệu.'));
  });
}
