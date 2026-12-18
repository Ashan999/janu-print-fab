const DB_NAME = 'janu-print-fab-bulk-queue'
const DB_VERSION = 1
const META_STORE = 'queueMetadata'
const FILE_STORE = 'queueFiles'

function openQueueDatabase() {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error('This browser does not support local upload recovery.'))
  }

  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION)
    let settled = false
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(META_STORE)) {
        database.createObjectStore(META_STORE, { keyPath: 'userId' })
      }
      if (!database.objectStoreNames.contains(FILE_STORE)) {
        const files = database.createObjectStore(FILE_STORE, { keyPath: 'key' })
        files.createIndex('userId', 'userId', { unique: false })
      }
    }
    request.onsuccess = () => {
      if (settled) {
        request.result.close()
        return
      }
      settled = true
      resolve(request.result)
    }
    request.onerror = () => {
      if (settled) return
      settled = true
      reject(request.error || new Error('Could not open browser upload storage.'))
    }
    request.onblocked = () => {
      if (settled) return
      settled = true
      reject(new Error('Browser upload storage is busy in another tab. Close the other tab and try again.'))
    }
  })
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Could not read browser upload storage.'))
  })
}

function transactionResult(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error || new Error('Browser upload storage transaction was aborted.'))
    transaction.onerror = () => reject(transaction.error || new Error('Could not write browser upload storage.'))
  })
}

function databaseFileKey(userId, key) {
  return `${userId}:${key}`
}

function getReferenceKey(settings, side) {
  const file = settings?.[`${side}ArtworkFile`]
  if (!file) return settings?.[`${side}ArtworkKey`] || null
  const fileKey = `${file.name}:${file.size}:${file.lastModified}:${file.type}`
  return `reference-${side}:${fileKey}`
}

function serializeQueueItem(item) {
  const { file: _file, settings, ...metadata } = item
  if (!settings) return { ...metadata, fileKey: `main:${item.fingerprint}`, settings: null }

  const {
    frontArtworkFile,
    backArtworkFile,
    ...settingsMetadata
  } = settings

  return {
    ...metadata,
    fileKey: `main:${item.fingerprint}`,
    settings: {
      ...settingsMetadata,
      frontArtworkKey: getReferenceKey({ ...settings, frontArtworkFile }, 'front'),
      backArtworkKey: getReferenceKey({ ...settings, backArtworkFile }, 'back'),
    },
  }
}

export async function saveQueueFiles(userId, entries) {
  const files = entries.filter((entry) => entry?.key && entry?.file)
  if (!userId || !files.length) return
  const database = await openQueueDatabase()
  try {
    const transaction = database.transaction(FILE_STORE, 'readwrite')
    const done = transactionResult(transaction)
    const store = transaction.objectStore(FILE_STORE)
    for (const entry of files) {
      store.put({
        key: databaseFileKey(userId, entry.key),
        userId,
        file: entry.file,
      })
    }
    await done
  } finally {
    database.close()
  }
}

export async function saveQueueFile(userId, key, file) {
  return saveQueueFiles(userId, [{ key, file }])
}

export async function deleteQueueFile(userId, key) {
  if (!userId || !key) return
  const database = await openQueueDatabase()
  try {
    const transaction = database.transaction(FILE_STORE, 'readwrite')
    const done = transactionResult(transaction)
    transaction.objectStore(FILE_STORE).delete(databaseFileKey(userId, key))
    await done
  } finally {
    database.close()
  }
}

export async function saveQueueMetadata(userId, items, selectedIds) {
  if (!userId) return
  const database = await openQueueDatabase()
  try {
    const transaction = database.transaction(META_STORE, 'readwrite')
    const done = transactionResult(transaction)
    transaction.objectStore(META_STORE).put({
      userId,
      items: items.map(serializeQueueItem),
      selectedIds,
      updatedAt: new Date().toISOString(),
    })
    await done
  } finally {
    database.close()
  }
}

export async function loadQueue(userId) {
  if (!userId) return null
  const database = await openQueueDatabase()
  try {
    const transaction = database.transaction([META_STORE, FILE_STORE], 'readonly')
    const done = transactionResult(transaction)
    const metadataRequest = transaction.objectStore(META_STORE).get(userId)
    const filesRequest = transaction.objectStore(FILE_STORE).index('userId').getAll(userId)
    const [metadata, storedFiles] = await Promise.all([
      requestResult(metadataRequest),
      requestResult(filesRequest),
    ])
    await done
    if (!metadata) return null

    const files = new Map(storedFiles.map((entry) => [entry.key, entry.file]))
    const restoreFile = (key) => key ? files.get(databaseFileKey(userId, key)) || null : null
    const items = metadata.items.map((item) => {
      const settings = item.settings
        ? {
            ...item.settings,
            frontArtworkFile: restoreFile(item.settings.frontArtworkKey),
            backArtworkFile: restoreFile(item.settings.backArtworkKey),
          }
        : null
      const restored = {
        ...item,
        file: restoreFile(item.fileKey),
        settings,
      }

      if (restored.status === 'uploading') {
        restored.status = 'queued'
        restored.statusLabel = 'Interrupted — ready to resume'
      }
      if (!restored.file && !restored.assets?.main && restored.status !== 'success') {
        restored.status = 'failed'
        restored.error = 'Source image is not available in this browser. Reselect it to resume.'
      }
      return restored
    })

    return { items, selectedIds: metadata.selectedIds || [], updatedAt: metadata.updatedAt }
  } finally {
    database.close()
  }
}

export async function clearQueue(userId) {
  if (!userId) return
  const database = await openQueueDatabase()
  try {
    const transaction = database.transaction([META_STORE, FILE_STORE], 'readwrite')
    const done = transactionResult(transaction)
    transaction.objectStore(META_STORE).delete(userId)
    const cursorRequest = transaction.objectStore(FILE_STORE).index('userId').openCursor(userId)
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result
      if (cursor) {
        cursor.delete()
        cursor.continue()
      }
    }
    await done
  } finally {
    database.close()
  }
}
