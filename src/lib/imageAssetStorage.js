/**
 * Catalog image derivatives and private original backups.
 *
 * Public derivatives are stored in gallery-images. Exact source bytes are
 * stored in the private print-originals bucket.
 */

import { createWebpVariants, getOriginalExtension, validateCatalogImage } from './imageProcessing'
import { withTransientRetry } from './uploadRetry'

const PUBLIC_BUCKET = 'gallery-images'
const PRIVATE_BUCKET = 'print-originals'

function makeId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Secure browser ID generation is unavailable. Please use a modern browser.')
  }

  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function createCatalogAssetId() {
  return makeId()
}

function safeOriginalName(name) {
  const base = String(name || 'original')
    .split(/[\\/]/)
    .pop()
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 100)
  return base || 'original'
}

function getPublicUrl(supabase, path) {
  const result = supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(path)
  const url = result?.data?.publicUrl
  if (!url) throw new Error('Supabase did not return a public image URL.')
  return url
}

async function uploadOne(supabase, bucket, path, body, contentType) {
  return withTransientRetry(async () => {
    const { data, error } = await supabase.storage.from(bucket).upload(path, body, {
      cacheControl: '31536000',
      contentType,
      upsert: true,
    })
    if (error) throw error
    if (!data?.path) throw new Error(`Upload did not return a storage path for ${path}.`)
    return data.path
  })
}

export async function uploadCatalogImage(supabase, file, { folder = 'products', assetId } = {}) {
  const validationError = validateCatalogImage(file)
  if (validationError) throw new Error(validationError)
  if (folder !== 'products') throw new Error('Catalog images can only be uploaded to the products folder.')

  const variants = await createWebpVariants(file)
  const id = assetId || makeId()
  if (!/^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
    throw new Error('A valid secure asset ID is required for this upload.')
  }
  const originalExt = getOriginalExtension(file)
  const originalFilename = safeOriginalName(file.name)
  const basePath = `${folder}/${id}`
  const webPath = `${basePath}.webp`
  const thumbnailPath = `thumbnails/${folder}/${id}.webp`
  const originalPath = `${basePath}.${originalExt}`

  const uploaded = []
  try {
    await uploadOne(supabase, PRIVATE_BUCKET, originalPath, file, file.type)
    uploaded.push({ bucket: PRIVATE_BUCKET, path: originalPath })

    await uploadOne(supabase, PUBLIC_BUCKET, webPath, variants.webp, 'image/webp')
    uploaded.push({ bucket: PUBLIC_BUCKET, path: webPath })

    await uploadOne(supabase, PUBLIC_BUCKET, thumbnailPath, variants.thumbnail, 'image/webp')
    uploaded.push({ bucket: PUBLIC_BUCKET, path: thumbnailPath })

    return {
      assetId: id,
      publicBucket: PUBLIC_BUCKET,
      publicPath: webPath,
      publicUrl: getPublicUrl(supabase, webPath),
      thumbnailPath,
      originalBucket: PRIVATE_BUCKET,
      originalPath,
      originalFilename,
      originalMimeType: file.type,
      originalSizeBytes: file.size,
      webpSizeBytes: variants.webp.size,
      thumbnailSizeBytes: variants.thumbnail.size,
      width: variants.width,
      height: variants.height,
      originalWidth: variants.originalWidth,
      originalHeight: variants.originalHeight,
      converted: variants.converted,
    }
  } catch (error) {
    const cleanupFailures = []
    for (const item of uploaded.reverse()) {
      const { error: removeError } = await supabase.storage.from(item.bucket).remove([item.path])
      if (removeError) cleanupFailures.push(`${item.bucket}/${item.path}: ${removeError.message}`)
    }
    if (cleanupFailures.length) {
      throw new Error(`${error.message || 'Image upload failed.'} Cleanup also failed; recoverable files remain at ${cleanupFailures.join('; ')}.`)
    }
    throw error
  }
}

export async function saveImageAssetRecord(supabase, asset, { productId, role = 'detail', sortOrder = 0, userId } = {}) {
  if (!asset?.assetId || !productId) throw new Error('Image asset and saved product ID are required.')

  let createdBy = userId
  if (!createdBy) {
    const { data: userResult, error: userError } = await supabase.auth.getUser()
    if (userError) throw userError
    createdBy = userResult?.user?.id
  }
  if (!createdBy) throw new Error('Please sign in again before saving the image backup record.')

  const row = {
    id: asset.assetId,
    product_id: productId,
    role,
    sort_order: sortOrder,
    public_bucket: asset.publicBucket,
    public_path: asset.publicPath,
    thumbnail_path: asset.thumbnailPath,
    original_bucket: asset.originalBucket,
    original_path: asset.originalPath,
    original_filename: asset.originalFilename,
    original_mime_type: asset.originalMimeType,
    original_size_bytes: asset.originalSizeBytes,
    webp_size_bytes: asset.webpSizeBytes,
    thumbnail_size_bytes: asset.thumbnailSizeBytes,
    width: asset.width,
    height: asset.height,
    original_width: asset.originalWidth,
    original_height: asset.originalHeight,
    created_by: createdBy,
  }

  const { data: existingRecord, error: lookupError } = await supabase
    .from('image_asset_backups')
    .select('id,product_id,role,original_filename,original_mime_type,original_size_bytes,original_path,created_at,width,height')
    .eq('id', asset.assetId)
    .maybeSingle()

  if (lookupError) throw lookupError
  if (existingRecord) {
    if (existingRecord.product_id !== productId || existingRecord.original_path !== asset.originalPath) {
      throw new Error('This image backup ID is already linked to a different product or original file.')
    }
    return existingRecord
  }

  const { data, error } = await supabase
    .from('image_asset_backups')
    .insert(row)
    .select('id,product_id,role,original_filename,original_mime_type,original_size_bytes,original_path,created_at,width,height')
    .single()

  if (error) throw error
  return data
}

export async function listProductImageBackups(supabase, productId) {
  if (!productId) return []
  const { data, error } = await supabase
    .from('image_asset_backups')
    .select('id,product_id,role,original_filename,original_mime_type,original_size_bytes,original_path,created_at,width,height')
    .eq('product_id', productId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

export async function downloadOriginalImage(supabase, backup) {
  if (!backup?.original_path) throw new Error('Original backup path is missing.')

  const { data, error } = await supabase.storage.from(PRIVATE_BUCKET).download(backup.original_path)
  if (error) throw error
  if (!data) throw new Error('Supabase returned an empty original file.')

  const objectUrl = URL.createObjectURL(data)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = safeOriginalName(backup.original_filename || 'print-original')
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500)
}
