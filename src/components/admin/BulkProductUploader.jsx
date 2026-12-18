import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, ImagePlus, LoaderCircle, Trash2, UploadCloud, X } from 'lucide-react'
import KeywordEditor from '../KeywordEditor'
import { createCatalogAssetId, uploadCatalogImage, saveImageAssetRecord } from '../../lib/imageAssetStorage'
import { validateCatalogImage } from '../../lib/imageProcessing'
import { DEFAULT_MAIN_CATEGORY, getActiveFitModels, getActiveMainCategories } from '../../lib/visualCategoryRules'
import { clearQueue as clearStoredQueue, deleteQueueFile, loadQueue, saveQueueFiles, saveQueueMetadata } from '../../lib/bulkUploadQueue'
import { withTransientRetry } from '../../lib/uploadRetry'

const ALL_SIZES = ['S', 'M', 'L', 'XL', 'XXL']
const MAX_CONCURRENT_UPLOADS = 3

function getFileKey(file) {
  return `${file.name}:${file.size}:${file.lastModified}:${file.type}`
}

function getUploadConcurrency() {
  const connection = globalThis.navigator?.connection
  if (connection?.saveData || /2g/.test(connection?.effectiveType || '')) return 1
  if (/3g/.test(connection?.effectiveType || '')) return 2
  return MAX_CONCURRENT_UPLOADS
}

function getTitleFromFilename(name) {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

async function getFileFingerprint(file) {
  if (!globalThis.crypto?.subtle) return getFileKey(file)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function BulkImageCard({ item, selected, onToggle, onRemove, onTitleChange, disabled }) {
  const [previewUrl, setPreviewUrl] = useState('')

  useEffect(() => {
    if (!item.file) return undefined
    const url = URL.createObjectURL(item.file)
    const timer = window.setTimeout(() => setPreviewUrl(url), 0)
    return () => {
      window.clearTimeout(timer)
      URL.revokeObjectURL(url)
    }
  }, [item.file, item.assets?.main?.publicUrl])

  const statusStyles = item.status === 'success'
    ? 'text-emerald-700'
    : item.status === 'failed'
      ? 'text-red-700'
      : item.status === 'uploading'
        ? 'text-indigo-700'
        : 'text-gray-500'

  return (
    <article className={`overflow-hidden rounded-xl border bg-white ${selected ? 'border-indigo-300 ring-1 ring-indigo-100' : 'border-gray-200'}`}>
      <div className="relative">
        {(previewUrl || (!item.file && item.assets?.main?.publicUrl)) && <img src={previewUrl || item.assets.main.publicUrl} alt={`Preview of ${item.title}`} className="aspect-square w-full bg-gray-100 object-cover" />}
        <label className="absolute left-2 top-2 inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-white/95 px-2 text-[11px] font-semibold shadow">
          <input type="checkbox" checked={selected} disabled={disabled} onChange={() => onToggle(item.id)} />
          Select
        </label>
        {item.mainImage && <span className="absolute right-2 top-2 rounded-lg bg-gray-900/85 px-2 py-1 text-[10px] font-semibold text-white">Main image</span>}
      </div>
      <div className="space-y-2.5 p-2.5">
        <input
          value={item.title}
          disabled={disabled || item.status === 'success'}
          onChange={(event) => onTitleChange(item.id, event.target.value)}
          aria-label={`Product title for ${item.fileName}`}
          className="min-h-9 w-full rounded-lg border border-gray-200 px-2 text-xs font-medium text-gray-800 disabled:bg-gray-50"
        />
          <p className="truncate text-[11px] text-gray-500" title={item.fileName}>{item.fileName}</p>
          <p className="text-[11px] text-gray-500">{formatBytes(item.fileSize)}</p>
        <p role={item.status === 'failed' ? 'alert' : 'status'} className={`flex items-center gap-1 text-[11px] ${statusStyles}`}>
          {item.status === 'uploading' && <LoaderCircle className="h-3 w-3 animate-spin" />}
          {item.status === 'success' && <CheckCircle2 className="h-3 w-3" />}
          {item.status === 'failed' && <AlertCircle className="h-3 w-3 shrink-0" />}
          {item.status === 'failed' ? item.error : item.statusLabel || item.status}
        </p>
        {item.productId && <p className="text-[10px] text-gray-500">Product ID: {item.productId}</p>}
        {item.status !== 'success' && !item.productId && <button type="button" disabled={disabled} onClick={() => onRemove(item.id)} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> Remove</button>}
        {item.status !== 'success' && item.productId && <p className="text-[10px] text-gray-500">Retry this product to avoid creating a duplicate.</p>}
      </div>
    </article>
  )
}

export default function BulkProductUploader({
  supabase,
  shirtTypeOptions,
  neckStyleOptions = [],
  categories = [],
  mainCategoryOptions = [],
  keywordSuggestions,
  onComplete,
  onBusyChange,
}) {
  const [items, setItems] = useState([])
  const [selectedIds, setSelectedIds] = useState([])
  const [queueReady, setQueueReady] = useState(false)
  const [queueOwnerId, setQueueOwnerId] = useState('')
  const [queuePersistenceAvailable, setQueuePersistenceAvailable] = useState(true)
  const [queueNotice, setQueueNotice] = useState('')
  const [preflightError, setPreflightError] = useState('')
  const [selectionErrors, setSelectionErrors] = useState([])
  const [isDragActive, setIsDragActive] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [cancelRequested, setCancelRequested] = useState(false)
  const [settingsApplied, setSettingsApplied] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [shirtType, setShirtType] = useState(neckStyleOptions[0] || shirtTypeOptions[0] || 'Crew neck')
  const [mainCategory, setMainCategory] = useState(DEFAULT_MAIN_CATEGORY)
  const [fitModel, setFitModel] = useState('')
  const [category, setCategory] = useState('Graphic')
  const [price, setPrice] = useState('')
  const [keywords, setKeywords] = useState([])
  const [selectedSizes, setSelectedSizes] = useState(ALL_SIZES)
  const [isProductActive, setIsProductActive] = useState(true)
  const [printType, setPrintType] = useState('single_side')
  const [frontPrintSize, setFrontPrintSize] = useState('A4')
  const [backPrintSize, setBackPrintSize] = useState('A4')
  const [frontArtworkFile, setFrontArtworkFile] = useState(null)
  const [backArtworkFile, setBackArtworkFile] = useState(null)
  const [applyMessage, setApplyMessage] = useState('')
  const defaultShirtTypeRef = useRef(neckStyleOptions[0] || shirtTypeOptions[0] || 'Crew neck')
  const fileInputRef = useRef(null)
  const cancelRef = useRef(false)
  const knownFingerprintsRef = useRef(new Set())
  const runLockRef = useRef(false)
  const itemsRef = useRef([])
  const selectedIdsRef = useRef([])
  const replaceItems = (updater) => {
    const next = typeof updater === 'function' ? updater(itemsRef.current) : updater
    itemsRef.current = next
    setItems(next)
  }
  const replaceSelectedIds = (updater) => {
    const next = typeof updater === 'function' ? updater(selectedIdsRef.current) : updater
    selectedIdsRef.current = next
    setSelectedIds(next)
  }
  const activeMainCategories = mainCategoryOptions.length
    ? mainCategoryOptions
    : getActiveMainCategories(categories)
  const selectedMainCategory = activeMainCategories.find((item) => item.label === mainCategory)
    || activeMainCategories.find((item) => item.label === DEFAULT_MAIN_CATEGORY)
    || activeMainCategories[0]
  const fitModelOptions = selectedMainCategory
    ? getActiveFitModels(categories, selectedMainCategory.id).map((item) => item.label)
    : []
  const selectedFitModel = fitModelOptions.includes(fitModel) ? fitModel : fitModelOptions[0] || fitModel
  const selectedNeckStyle = neckStyleOptions.includes(shirtType) ? shirtType : ''
  const selectedMainCategoryLabel = selectedMainCategory?.label || mainCategory

  const updateItem = (id, patch) => replaceItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)))

  useEffect(() => {
    let active = true
    const restoreQueue = async () => {
      try {
        const { data, error } = await supabase.auth.getUser()
        if (error) throw error
        const userId = data?.user?.id || ''
        if (!active) return
        setQueueOwnerId(userId)
        if (userId) {
          const savedQueue = await loadQueue(userId)
          if (active && savedQueue) {
            const restoredItems = savedQueue.items.map((item) => ({
              ...item,
              statusLabel: item.statusLabel || (item.status === 'success' ? 'Complete' : 'Ready to resume'),
            }))
            const restoredSettings = restoredItems.find((item) => item.settings)?.settings
            const restoredIds = savedQueue.selectedIds.filter((id) => restoredItems.some((item) => item.id === id))
            itemsRef.current = restoredItems
            selectedIdsRef.current = restoredIds
            knownFingerprintsRef.current = new Set(restoredItems.map((item) => item.fingerprint))
            setItems(restoredItems)
            setSelectedIds(restoredIds)
            if (restoredSettings) {
              setMainCategory(restoredSettings.mainCategory || DEFAULT_MAIN_CATEGORY)
              setFitModel(restoredSettings.fitModel || '')
              setShirtType(restoredSettings.shirtType || defaultShirtTypeRef.current)
              setCategory(restoredSettings.category || 'Graphic')
              setPrice(String(restoredSettings.price ?? ''))
              setKeywords(restoredSettings.keywords || [])
              setSelectedSizes(restoredSettings.selectedSizes || ALL_SIZES)
              setIsProductActive(restoredSettings.isProductActive !== false)
              setPrintType(restoredSettings.printType || 'single_side')
              setFrontPrintSize(restoredSettings.frontPrintSize || 'A4')
              setBackPrintSize(restoredSettings.backPrintSize || 'A4')
              setFrontArtworkFile(restoredSettings.frontArtworkFile || null)
              setBackArtworkFile(restoredSettings.backArtworkFile || null)
              setSettingsApplied(true)
            }
            setQueueNotice('Upload queue restored from this browser. Main source files are cleared after successful uploads; shared references stay local until the queue is cleared.')
          }
        }
      } catch (error) {
        if (active) {
          setQueuePersistenceAvailable(false)
          setQueueNotice(`Local queue recovery is unavailable: ${error.message || 'browser storage could not be opened.'}`)
        }
      } finally {
        if (active) setQueueReady(true)
      }
    }
    void restoreQueue()
    return () => {
      active = false
    }
  }, [supabase])

  useEffect(() => {
    if (!queueReady || !queueOwnerId || !queuePersistenceAvailable) return undefined
    let active = true
    const timer = window.setTimeout(() => {
      void saveQueueMetadata(queueOwnerId, items, selectedIds).then(() => {
        if (active && items.length) {
          setQueueNotice('Upload queue is saved in this browser profile for recovery. Keep this browser profile private; shared reference images stay local until the queue is cleared.')
        }
      }).catch((error) => {
        if (active) {
          setQueuePersistenceAvailable(false)
          setQueueNotice(`Local queue could not be saved: ${error.message || 'browser storage is unavailable.'}`)
        }
      })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [items, selectedIds, queueReady, queueOwnerId, queuePersistenceAvailable])

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || [])
    const errors = []
    const filesToPersist = []
    const reattachedIds = []
    for (const item of itemsRef.current) knownFingerprintsRef.current.add(item.fingerprint)
    const additions = []

    for (const file of files) {
      const validationError = validateCatalogImage(file)
      if (validationError) {
        errors.push(`${file.name}: ${validationError}`)
        continue
      }

      try {
        const fingerprint = await getFileFingerprint(file)
        const missingFileItem = itemsRef.current.find((item) => item.fingerprint === fingerprint && !item.file && item.status !== 'success')
        if (missingFileItem) {
          filesToPersist.push({ key: `main:${fingerprint}`, file })
          reattachedIds.push(missingFileItem.id)
          updateItem(missingFileItem.id, {
            file,
            fileName: file.name,
            fileSize: file.size,
            status: 'queued',
            statusLabel: 'Source image reselected — ready to resume',
            error: '',
          })
          continue
        }
        if (knownFingerprintsRef.current.has(fingerprint)) {
          errors.push(`${file.name}: This image is already in the bulk queue.`)
          continue
        }
        knownFingerprintsRef.current.add(fingerprint)
        filesToPersist.push({ key: `main:${fingerprint}`, file })
        additions.push({
          id: fingerprint,
          fingerprint,
          file,
          fileName: file.name,
          fileSize: file.size,
          title: getTitleFromFilename(file.name),
          status: 'queued',
          statusLabel: 'Ready to apply shared settings',
          selected: true,
          productId: null,
          assets: {},
          savedBackupAssetIds: [],
        })
      } catch (error) {
        errors.push(`${file.name}: Could not inspect this file for duplicates. ${error.message || ''}`.trim())
      }
    }

    try {
      await saveQueueFiles(queueOwnerId, filesToPersist)
    } catch (error) {
      setQueuePersistenceAvailable(false)
      setQueueNotice(`Images are ready for this session, but local recovery could not save them: ${error.message || 'browser storage is unavailable.'}`)
    }
    replaceItems((current) => {
      const known = new Set(current.map((item) => item.fingerprint))
      const uniqueAdditions = additions.filter((item) => !known.has(item.fingerprint))
      return [...current, ...uniqueAdditions]
    })
    replaceSelectedIds((current) => [...new Set([...current, ...additions.map((item) => item.id), ...reattachedIds])])
    setSelectionErrors(errors)
    setSettingsApplied(false)
  }

  const toggleSelected = (id) => {
    replaceSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  }

  const removeSelected = () => {
    for (const item of itemsRef.current) {
      if (selectedIds.includes(item.id) && item.status !== 'success' && !item.productId) {
        knownFingerprintsRef.current.delete(item.fingerprint)
        void deleteQueueFile(queueOwnerId, `main:${item.fingerprint}`).catch((error) => {
          setQueueNotice(`Could not remove a local image copy: ${error.message || 'browser storage is unavailable.'}`)
        })
      }
    }
    replaceItems((current) => current.filter((item) => !selectedIds.includes(item.id) || item.status === 'success' || item.productId))
    replaceSelectedIds([])
    setSettingsApplied(false)
  }

  const applySettingsToAll = async () => {
    if (!selectedIds.length) {
      setApplyMessage('Add and select at least one image first.')
      return
    }
    if (price === '' || !Number.isFinite(Number(price)) || Number(price) < 0) {
      setApplyMessage('Enter a valid non-negative base price before applying settings.')
      return
    }
    if (!selectedSizes.length) {
      setApplyMessage('Select at least one available size.')
      return
    }
    if (!neckStyleOptions.includes(selectedNeckStyle)) {
      setApplyMessage('Choose an active neck style before applying settings.')
      return
    }
    if (!selectedMainCategory || !fitModelOptions.includes(selectedFitModel)) {
      setApplyMessage('Choose an active fit/model under the selected clothing category.')
      return
    }

    const settings = {
      mainCategory: selectedMainCategoryLabel || DEFAULT_MAIN_CATEGORY,
      fitModel: selectedFitModel,
      shirtType: selectedNeckStyle,
      category,
      price: Number(price),
      keywords,
      selectedSizes,
      isProductActive,
      printType,
      frontPrintSize,
      backPrintSize: printType === 'double_side' ? backPrintSize : null,
      frontArtworkFile,
      backArtworkFile: printType === 'double_side' ? backArtworkFile : null,
    }
    try {
      const references = [
        frontArtworkFile && { key: `reference-front:${getFileKey(frontArtworkFile)}`, file: frontArtworkFile },
        settings.backArtworkFile && { key: `reference-back:${getFileKey(settings.backArtworkFile)}`, file: settings.backArtworkFile },
      ].filter(Boolean)
      await saveQueueFiles(queueOwnerId, references)
    } catch (error) {
      setQueuePersistenceAvailable(false)
      setQueueNotice(`Reference image is available for this session, but local recovery could not save it: ${error.message || 'browser storage is unavailable.'}`)
    }
    replaceItems((current) => current.map((item) => selectedIds.includes(item.id)
      ? {
          ...item,
          settings,
          applied: true,
          status: item.status === 'cancelled' ? 'queued' : item.status,
          statusLabel: item.status === 'success' ? item.statusLabel : 'Shared settings applied',
          error: '',
        }
      : item))
    setSettingsApplied(true)
    setApplyMessage(`${selectedIds.length} selected image${selectedIds.length === 1 ? '' : 's'} will use the shared settings.`)
  }

  const uploadAsset = async (item, role, file) => {
    const cached = item.assets?.[role]
    if (cached) return cached
    if (!file) throw new Error(`The ${role} image is missing. Reselect it before retrying this product.`)
    const assetId = item.assetIds?.[role] || createCatalogAssetId()
    item.assetIds = { ...(item.assetIds || {}), [role]: assetId }
    updateItem(item.id, { assetIds: item.assetIds })
    try {
      await saveQueueMetadata(queueOwnerId, itemsRef.current, selectedIdsRef.current)
    } catch (error) {
      setQueuePersistenceAvailable(false)
      setQueueNotice(`Upload recovery could not be saved: ${error.message || 'browser storage is unavailable.'}`)
    }
    const asset = await uploadCatalogImage(supabase, file, { folder: 'products', assetId })
    const nextAssets = { ...(item.assets || {}), [role]: asset }
    item.assets = nextAssets
    updateItem(item.id, { assets: nextAssets, statusLabel: `Uploaded ${role} image…` })
    try {
      await saveQueueMetadata(queueOwnerId, itemsRef.current, selectedIdsRef.current)
    } catch (error) {
      setQueuePersistenceAvailable(false)
      setQueueNotice(`Uploaded image recovery details could not be saved: ${error.message || 'browser storage is unavailable.'}`)
    }
    return asset
  }

  const processItem = async (item, userId) => {
    if (!item.settings) throw new Error('Apply shared settings before starting the upload.')
    if (!item.title.trim()) throw new Error('Enter a product title before starting the upload.')
    const settings = item.settings
    if (!item.file && !item.assets?.main) throw new Error('Source image is missing. Reselect it before retrying this product.')
    if (settings.frontArtworkKey && !settings.frontArtworkFile && !item.assets?.front) {
      throw new Error('Shared front reference image is missing. Reselect it before retrying this product.')
    }
    if (settings.backArtworkKey && !settings.backArtworkFile && !item.assets?.back) {
      throw new Error('Shared back reference image is missing. Reselect it before retrying this product.')
    }
    const productId = item.productId || createCatalogAssetId()
    const assetIds = { ...(item.assetIds || {}), main: item.assetIds?.main || createCatalogAssetId() }
    if (settings.frontArtworkFile) assetIds.front = assetIds.front || createCatalogAssetId()
    if (settings.backArtworkFile) assetIds.back = assetIds.back || createCatalogAssetId()
    item.productId = productId
    item.assetIds = assetIds
    updateItem(item.id, { productId, assetIds, status: 'uploading', statusLabel: 'Preparing main image…', error: '' })
    try {
      await saveQueueMetadata(queueOwnerId, itemsRef.current, selectedIdsRef.current)
    } catch (error) {
      setQueuePersistenceAvailable(false)
      setQueueNotice(`Product recovery details could not be saved: ${error.message || 'browser storage is unavailable.'}`)
    }
    const mainAsset = await uploadAsset(item, 'main', item.file)
    updateItem(item.id, { productId, statusLabel: 'Saving product…' })

    const payload = {
      id: productId,
      title: item.title.trim(),
      category: settings.category,
      audience: 'Male',
      main_category: settings.mainCategory || DEFAULT_MAIN_CATEGORY,
      fit_model: settings.fitModel || null,
      age_group: 'Adults (20+ yrs)',
      shirt_type: settings.shirtType,
      price: settings.price,
      image_url: mainAsset.publicUrl,
      available_sizes: settings.selectedSizes,
      keywords: settings.keywords,
      is_active: settings.isProductActive,
    }

    const { data: savedProduct, error: productError } = await withTransientRetry(() => supabase
      .from('products')
      .upsert(payload, { onConflict: 'id' })
      .select('id')
      .single())
    if (productError) throw productError
    updateItem(item.id, { statusLabel: 'Saving shared print configuration…' })

    const frontAsset = await uploadAsset(item, 'front', settings.frontArtworkFile)
    const backAsset = await uploadAsset(item, 'back', settings.backArtworkFile)
    const configPayload = {
      product_id: savedProduct.id,
      print_type: settings.printType,
      front_enabled: true,
      back_enabled: settings.printType === 'double_side',
      front_print_size: settings.frontPrintSize,
      back_print_size: settings.backPrintSize,
      front_artwork_url: frontAsset?.publicUrl || null,
      back_artwork_url: backAsset?.publicUrl || null,
      is_active: true,
    }
    await withTransientRetry(async () => {
      const { data: existingConfig, error: configLookupError } = await supabase
        .from('product_print_configs')
        .select('id')
        .eq('product_id', savedProduct.id)
        .maybeSingle()
      if (configLookupError) throw configLookupError

      const configRequest = existingConfig
        ? supabase.from('product_print_configs').update(configPayload).eq('id', existingConfig.id)
        : supabase.from('product_print_configs').insert(configPayload)
      const { error: configError } = await configRequest
      if (configError) throw configError
    })

    const assets = [
      { asset: mainAsset, role: 'main', sortOrder: 0 },
      { asset: frontAsset, role: 'front', sortOrder: 0 },
      { asset: backAsset, role: 'back', sortOrder: 0 },
    ].filter((entry) => entry.asset)
    for (const { asset, role, sortOrder } of assets) {
      if (item.savedBackupAssetIds.includes(asset.assetId)) continue
      updateItem(item.id, { statusLabel: 'Saving original backup records…' })
      await withTransientRetry(() => saveImageAssetRecord(supabase, asset, { productId: savedProduct.id, role, sortOrder, userId }))
      item.savedBackupAssetIds = [...new Set([...item.savedBackupAssetIds, asset.assetId])]
      updateItem(item.id, { savedBackupAssetIds: item.savedBackupAssetIds })
      try {
        await saveQueueMetadata(queueOwnerId, itemsRef.current, selectedIdsRef.current)
      } catch (error) {
        setQueuePersistenceAvailable(false)
        setQueueNotice(`Backup recovery details could not be saved: ${error.message || 'browser storage is unavailable.'}`)
      }
    }

    return savedProduct
  }

  const runQueue = async (queueItems) => {
    if (runLockRef.current) return
    const pending = queueItems.filter((item) => item.status !== 'success' && item.settings)
    if (!pending.length) return
    runLockRef.current = true
    cancelRef.current = false
    setCancelRequested(false)
    setIsRunning(true)
    setPreflightError('')
    onBusyChange?.(true)
    let nextIndex = 0

    const worker = async (userId) => {
      while (!cancelRef.current) {
        const index = nextIndex
        nextIndex += 1
        if (index >= pending.length) return
        const item = pending[index]
        try {
          await processItem(item, userId)
          updateItem(item.id, { status: 'success', statusLabel: 'Complete', error: '' })
          if (queueOwnerId) {
            try {
              await deleteQueueFile(queueOwnerId, `main:${item.fingerprint}`)
            } catch (error) {
              setQueueNotice(`Product saved, but its local source copy could not be cleared: ${error.message || 'browser storage is unavailable.'}`)
            }
          }
        } catch (error) {
          updateItem(item.id, {
            status: 'failed',
            statusLabel: 'Upload failed',
            error: error.message || 'This product could not be uploaded.',
          })
        }
      }
    }

    try {
      const { data: userResult, error: authError } = await withTransientRetry(() => supabase.auth.getUser())
      if (authError) throw authError
      const userId = userResult?.user?.id
      if (!userId) throw new Error('Please sign in again before uploading products.')
      if (queueOwnerId && userId !== queueOwnerId) {
        throw new Error('The signed-in account changed. Reload the admin page to restore the correct upload queue.')
      }
      const { data: isAdmin, error: adminError } = await withTransientRetry(() => supabase.rpc('is_admin'))
      if (adminError) throw adminError
      if (isAdmin !== true) throw new Error('Your account does not have administrator access to upload products.')

      const requiredSchemas = [
        ['products', 'id,title,category,audience,main_category,fit_model,age_group,shirt_type,price,image_url,available_sizes,keywords,is_active'],
        ['product_print_configs', 'id,product_id,print_type,front_enabled,back_enabled,front_print_size,back_print_size,front_artwork_url,back_artwork_url,is_active'],
        ['image_asset_backups', 'id,product_id,role,sort_order,public_bucket,public_path,thumbnail_path,original_bucket,original_path,original_filename,original_mime_type,original_size_bytes,webp_size_bytes,thumbnail_size_bytes,width,height,original_width,original_height,created_by,created_at'],
      ]
      for (const [table, columns] of requiredSchemas) {
        const { error } = await withTransientRetry(() => supabase.from(table).select(columns).limit(0))
        if (error) {
          const fitModelHint = table === 'products' && /fit_model/i.test(error.message || '')
            ? ' Apply supabase/migrations/202612100002_clothing_fit_model_categories.sql and refresh the Supabase schema cache.'
            : ''
          throw new Error(`Upload preflight failed for ${table}. No images were uploaded. Check the Supabase schema and migrations.${fitModelHint} ${error.message || ''}`.trim())
        }
      }
      await Promise.all(Array.from({ length: Math.min(getUploadConcurrency(), pending.length) }, () => worker(userId)))
    } catch (error) {
      setPreflightError(error.message || 'Upload preflight failed. No images were uploaded.')
    } finally {
      if (cancelRef.current) {
        replaceItems((current) => current.map((item) => item.status === 'queued'
          ? { ...item, status: 'cancelled', statusLabel: 'Cancelled before upload' }
          : item))
      }
      setIsRunning(false)
      setCancelRequested(false)
      runLockRef.current = false
      onBusyChange?.(false)
      onComplete?.()
    }
  }

  const retryFailed = () => {
    const retryItems = items.filter((item) => item.status === 'failed' && item.settings)
    replaceItems((current) => current.map((item) => item.status === 'failed'
      ? { ...item, status: 'queued', statusLabel: 'Retry queued', error: '' }
      : item))
    void runQueue(retryItems.map((item) => ({ ...item, status: 'queued' })))
  }

  const removeSavedQueue = async () => {
    if (!queueOwnerId || isRunning) return
    if (!window.confirm('Clear this browser’s saved upload queue? This removes local copies only; products or storage files already uploaded will not be deleted.')) return
    try {
      await clearStoredQueue(queueOwnerId)
      itemsRef.current = []
      selectedIdsRef.current = []
      setItems([])
      setSelectedIds([])
      knownFingerprintsRef.current.clear()
      setQueueNotice('Saved upload queue and local image copies cleared.')
      setSettingsApplied(false)
    } catch (error) {
      setQueueNotice(`Could not clear the local upload queue: ${error.message || 'browser storage is unavailable.'}`)
    }
  }

  const cancelPending = () => {
    cancelRef.current = true
    setCancelRequested(true)
  }

  const toggleSize = (size) => {
    setSelectedSizes((current) => current.includes(size)
      ? current.filter((item) => item !== size)
      : [...current, size])
    setSettingsApplied(false)
  }

  const selectPending = () => {
    const pendingIds = items.filter((item) => item.status !== 'success').map((item) => item.id)
    replaceSelectedIds((current) => [...new Set([...current, ...pendingIds])])
  }

  const preflightMessage = preflightError
    ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{preflightError}</div>
    : null

  const successCount = items.filter((item) => item.status === 'success').length
  const failedCount = items.filter((item) => item.status === 'failed').length
  const queuedCount = items.filter((item) => ['queued', 'uploading', 'cancelled'].includes(item.status)).length
  const completedCount = successCount + failedCount
  const progressPercent = items.length ? Math.round((completedCount / items.length) * 100) : 0

  return (
    <div className="space-y-4">
      {!queueReady && <p role="status" className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">Restoring the saved upload queue…</p>}
      {preflightMessage}
      {queueNotice && <p role="status" className={`rounded-xl border p-3 text-xs ${queuePersistenceAvailable ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>{queueNotice}</p>}
      <div className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
        <section className="space-y-4 rounded-2xl border border-gray-200 bg-gray-50 p-4 sm:p-5">
          <div>
            <h3 className="text-sm font-bold text-gray-900">Shared product settings</h3>
            <p className="mt-1 text-xs text-gray-600">These existing catalog settings will be applied to every selected image.</p>
          </div>

          <label className="block text-xs font-semibold text-gray-700">Main category
            <select
              value={selectedMainCategoryLabel}
              onChange={(event) => {
                const nextMainCategory = event.target.value
                const nextMain = activeMainCategories.find((item) => item.label === nextMainCategory)
                const nextFitModels = nextMain ? getActiveFitModels(categories, nextMain.id) : []
                setMainCategory(nextMainCategory)
                setFitModel(nextFitModels[0]?.label || '')
                setSettingsApplied(false)
              }}
              className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm"
            >
              {activeMainCategories.map((option) => <option key={option.id} value={option.label}>{option.label}</option>)}
              {!activeMainCategories.length && <option value={DEFAULT_MAIN_CATEGORY}>{DEFAULT_MAIN_CATEGORY}</option>}
            </select>
          </label>

          <label className="block text-xs font-semibold text-gray-700">Fit / Model
            <select value={selectedFitModel} required onChange={(event) => { setFitModel(event.target.value); setSettingsApplied(false) }} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm">
              {!selectedFitModel && <option value="">Select a fit/model</option>}
              {fitModelOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>

          <label className="block text-xs font-semibold text-gray-700">Neck Style
            <select value={selectedNeckStyle} required onChange={(event) => { setShirtType(event.target.value); setSettingsApplied(false) }} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm">
              <option value="">Select a neck style</option>
              {neckStyleOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-gray-700">Style tag
              <select value={category} onChange={(event) => { setCategory(event.target.value); setSettingsApplied(false) }} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm">
                {['Graphic', 'Minimal', 'Typography', 'Anime'].map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-gray-700">Base price (LKR)
              <input type="number" min="0" step="0.01" value={price} onChange={(event) => { setPrice(event.target.value); setSettingsApplied(false) }} placeholder="2800" className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm" />
            </label>
          </div>

          <fieldset className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
            <legend className="px-1 text-xs font-semibold text-gray-700">Print configuration</legend>
            <div className="grid grid-cols-2 gap-2">
              {['single_side', 'double_side'].map((value) => <button key={value} type="button" aria-pressed={printType === value} onClick={() => { setPrintType(value); setSettingsApplied(false) }} className={`min-h-10 rounded-lg border px-2 text-xs font-semibold ${printType === value ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-gray-300 text-gray-700'}`}>{value === 'single_side' ? 'Single Side' : 'Double Side'}</button>)}
            </div>
            <label className="block text-xs font-medium text-gray-700">Front print size
              <select value={frontPrintSize} onChange={(event) => { setFrontPrintSize(event.target.value); setSettingsApplied(false) }} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm">{['A5', 'A4', 'A3', 'Custom'].map((option) => <option key={option}>{option}</option>)}</select>
            </label>
            {printType === 'double_side' && <label className="block text-xs font-medium text-gray-700">Back print size
              <select value={backPrintSize} onChange={(event) => { setBackPrintSize(event.target.value); setSettingsApplied(false) }} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm">{['A5', 'A4', 'A3', 'Custom'].map((option) => <option key={option}>{option}</option>)}</select>
            </label>}
            {frontArtworkFile && <div className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-2.5 py-2 text-xs"><span className="truncate">{frontArtworkFile.name}</span><button type="button" disabled={isRunning} onClick={() => { setFrontArtworkFile(null); setSettingsApplied(false) }} aria-label="Remove shared front reference image" className="text-red-700"><X className="h-4 w-4" /></button></div>}
            {backArtworkFile && <div className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-2.5 py-2 text-xs"><span className="truncate">{backArtworkFile.name}</span><button type="button" disabled={isRunning} onClick={() => { setBackArtworkFile(null); setSettingsApplied(false) }} aria-label="Remove shared back reference image" className="text-red-700"><X className="h-4 w-4" /></button></div>}
            <p className="text-[11px] text-gray-500">Bulk mode uses supported print type and sizes only. Print method and location are not product fields.</p>
          </fieldset>

          <KeywordEditor value={keywords} onChange={(value) => { setKeywords(value); setSettingsApplied(false) }} suggestions={keywordSuggestions} />

          <div>
            <p className="mb-1.5 text-xs font-semibold text-gray-700">Available sizes</p>
            <div className="flex gap-1.5">{ALL_SIZES.map((size) => <button key={size} type="button" aria-pressed={selectedSizes.includes(size)} onClick={() => toggleSize(size)} className={`min-h-9 flex-1 rounded-lg border text-xs font-semibold ${selectedSizes.includes(size) ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-400'}`}>{size}</button>)}</div>
          </div>

          <label className="flex min-h-10 items-center gap-2 text-xs font-medium text-gray-700">
            <input type="checkbox" checked={isProductActive} onChange={(event) => { setIsProductActive(event.target.checked); setSettingsApplied(false) }} />
            Available in customer shop
          </label>

          <details open={advancedOpen} onToggle={(event) => setAdvancedOpen(event.currentTarget.open)} className="rounded-xl border border-gray-200 bg-white p-3">
            <summary className="cursor-pointer text-xs font-semibold text-gray-800">Optional reference images</summary>
            <div className="mt-3 space-y-3">
              <label className="block text-xs text-gray-700">Shared front reference image
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={isRunning} onChange={(event) => {
                  const file = event.target.files?.[0]
                  const error = file && validateCatalogImage(file)
                  if (error) setSelectionErrors([`${file.name}: ${error}`])
                  else { setFrontArtworkFile(file || null); setSettingsApplied(false) }
                  event.currentTarget.value = ''
                }} className="mt-1 w-full text-xs" />
              </label>
              {printType === 'double_side' && <label className="block text-xs text-gray-700">Shared back reference image
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={isRunning} onChange={(event) => {
                  const file = event.target.files?.[0]
                  const error = file && validateCatalogImage(file)
                  if (error) setSelectionErrors([`${file.name}: ${error}`])
                  else { setBackArtworkFile(file || null); setSettingsApplied(false) }
                  event.currentTarget.value = ''
                }} className="mt-1 w-full text-xs" />
              </label>}
              <p className="text-[11px] text-gray-500">Shared stock, GSM and colour quantities are managed in the existing Stock tab.</p>
            </div>
          </details>

          <button type="button" onClick={applySettingsToAll} disabled={!queueReady || isRunning || !items.some((item) => selectedIds.includes(item.id))} className="min-h-11 w-full rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50">
            Apply Settings to All ({selectedIds.length})
          </button>
          {applyMessage && <p role={applyMessage.startsWith('Enter') || applyMessage.startsWith('Select') || applyMessage.startsWith('Add') ? 'alert' : 'status'} className={`text-xs ${applyMessage.startsWith('Enter') || applyMessage.startsWith('Select') || applyMessage.startsWith('Add') ? 'text-red-700' : 'text-emerald-700'}`}>{applyMessage}</p>}
          {settingsApplied && <p className="text-xs font-medium text-emerald-700">Shared settings applied. Uploading will create one separate product per image.</p>}
        </section>

        <section className="min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="text-sm font-bold text-gray-900">Design image management</h3><p className="mt-1 text-xs text-gray-600">Each image becomes its own product with a separate optimized image and original backup.</p></div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!queueReady || isRunning || !selectedIds.length} onClick={removeSelected} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-300 px-3 text-xs font-semibold text-gray-700 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> Remove selected</button>
              {items.length > 0 && <button type="button" disabled={!queueReady || isRunning} onClick={() => void removeSavedQueue()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 disabled:opacity-50">Clear saved queue</button>}
              <button type="button" disabled={!queueReady || isRunning} onClick={() => fileInputRef.current?.click()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gray-900 px-3 text-xs font-semibold text-white disabled:opacity-50"><ImagePlus className="h-3.5 w-3.5" /> Browse images</button>
            </div>
          </div>

          <div
            onDragEnter={(event) => { event.preventDefault(); setIsDragActive(true) }}
            onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setIsDragActive(true) }}
            onDragLeave={(event) => { event.preventDefault(); if (!event.currentTarget.contains(event.relatedTarget)) setIsDragActive(false) }}
            onDrop={(event) => { event.preventDefault(); setIsDragActive(false); if (queueReady && !isRunning) void addFiles(event.dataTransfer.files) }}
            className={`rounded-2xl border-2 border-dashed p-5 text-center transition sm:p-8 ${isDragActive ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-100' : 'border-gray-300 bg-gray-50 hover:border-indigo-400'}`}
          >
            <input ref={fileInputRef} type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={!queueReady || isRunning} className="hidden" onChange={(event) => { void addFiles(event.target.files); event.currentTarget.value = '' }} />
            <UploadCloud className={`mx-auto h-8 w-8 ${isDragActive ? 'text-indigo-700' : 'text-gray-500'}`} />
            <p className="mt-2 text-sm font-semibold text-gray-900">{isDragActive ? 'Drop designs to add them' : 'Drop multiple design images here'}</p>
            <p className="mt-1 text-xs text-gray-600">JPG, PNG or WebP · up to 25 MB per image</p>
          </div>

          {selectionErrors.length > 0 && <div role="alert" className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{selectionErrors.map((error, index) => <p key={`${index}-${error}`}>{error}</p>)}</div>}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="font-semibold text-gray-800">{items.length} images · {selectedIds.length} selected</p>
            <button type="button" disabled={!queueReady || isRunning || !items.some((item) => item.status !== 'success')} onClick={selectPending} className="font-semibold text-indigo-700 disabled:opacity-50">Select pending/failed</button>
          </div>

          {items.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
              {items.map((item) => (
                <BulkImageCard
                  key={item.id}
                  item={{ ...item, mainImage: true }}
                  selected={selectedIds.includes(item.id)}
                  disabled={isRunning}
                  onToggle={toggleSelected}
                  onRemove={(id) => {
                    const removedItem = items.find((entry) => entry.id === id)
                    if (removedItem?.status !== 'success' && !removedItem?.productId) knownFingerprintsRef.current.delete(removedItem?.fingerprint)
                    if (removedItem && removedItem.status !== 'success' && !removedItem.productId) {
                      void deleteQueueFile(queueOwnerId, `main:${removedItem.fingerprint}`).catch((error) => {
                        setQueueNotice(`Could not remove a local image copy: ${error.message || 'browser storage is unavailable.'}`)
                      })
                    }
                    replaceItems((current) => current.filter((entry) => entry.id !== id || entry.status === 'success' || entry.productId))
                    replaceSelectedIds((current) => current.filter((entry) => entry !== id))
                    setSettingsApplied(false)
                  }}
                  onTitleChange={(id, value) => updateItem(id, { title: value, applied: false })}
                />
              ))}
            </div>
          ) : <div className="rounded-xl border border-gray-200 p-6 text-center text-xs text-gray-500">Add images to see their previews and edit each product title.</div>}
        </section>
      </div>

      <section className="sticky bottom-2 z-10 rounded-2xl border border-gray-200 bg-white/95 p-3 shadow-lg backdrop-blur sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-[180px] flex-1">
            <div className="flex flex-wrap justify-between gap-2 text-xs">
              <span className="font-semibold text-gray-800">{completedCount} / {items.length} processed · {successCount} successful · {failedCount} failed</span>
              <span className="text-gray-500">{queuedCount} pending</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${progressPercent}%` }} /></div>
          </div>
          {isRunning ? (
            <button type="button" onClick={cancelPending} disabled={cancelRequested} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-red-200 px-4 text-sm font-bold text-red-700 disabled:opacity-50">
              <X className="h-4 w-4" /> {cancelRequested ? 'Cancelling pending…' : 'Cancel pending'}
            </button>
          ) : failedCount > 0 ? (
            <div className="flex flex-wrap gap-2">
              {queuedCount > 0 && settingsApplied && <button type="button" disabled={!queueReady} onClick={() => void runQueue(items.filter((item) => item.status !== 'success' && item.settings))} className="min-h-11 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white disabled:opacity-50">Continue queue</button>}
              <button type="button" onClick={retryFailed} disabled={!queueReady || !settingsApplied} className="min-h-11 rounded-xl border border-red-200 px-4 text-sm font-bold text-red-700 disabled:opacity-50">Retry failed ({failedCount})</button>
            </div>
          ) : (
            <button type="button" onClick={() => void runQueue(items.filter((item) => item.status !== 'success' && item.settings))} disabled={!queueReady || !settingsApplied || !items.some((item) => item.status !== 'success' && item.settings)} className="min-h-11 rounded-xl bg-gray-900 px-5 text-sm font-bold text-white hover:bg-gray-700 disabled:opacity-50">
              Upload {items.filter((item) => item.status !== 'success' && item.settings).length} products
            </button>
          )}
        </div>
        <p className="mt-2 text-[11px] text-gray-500">Uploads use up to {MAX_CONCURRENT_UPLOADS} workers on fast connections and reduce concurrency on slower networks. Successful products stay saved if another item fails.</p>
      </section>
    </div>
  )
}
