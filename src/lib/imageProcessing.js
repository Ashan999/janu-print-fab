/**
 * Browser-side processing for catalog images.
 *
 * The uploaded File is kept unchanged for the private original backup. Only
 * separate WebP derivatives are resized and optimized for public display.
 */

export const IMAGE_PROCESSING = Object.freeze({
  maxInputBytes: 25 * 1024 * 1024,
  maxInputDimension: 12000,
  webMaxDimension: 1800,
  thumbnailMaxDimension: 480,
  webQuality: 0.84,
  thumbnailQuality: 0.78,
  acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
})

const MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export function validateCatalogImage(file, options = {}) {
  const maxBytes = options.maxBytes ?? IMAGE_PROCESSING.maxInputBytes
  if (typeof File === 'undefined' || !(file instanceof File)) {
    return 'Please choose an image file.'
  }
  if (!IMAGE_PROCESSING.acceptedMimeTypes.includes(file.type)) {
    return 'Use a JPG, PNG or WebP image. TIFF, PSD, PDF and HEIC need a separate print-file workflow.'
  }
  if (!file.size) return 'The selected image is empty.'
  if (file.size > maxBytes) {
    return `Image is too large. Maximum allowed size is ${Math.round(maxBytes / 1024 / 1024)} MB.`
  }
  return null
}

export function getOriginalExtension(file) {
  return MIME_EXTENSIONS[file?.type] || 'bin'
}

function canvasToWebp(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('The browser could not create the WebP image.'))
        return
      }
      if (blob.type !== 'image/webp') {
        reject(new Error('This browser did not return WebP format. Please use a modern browser.'))
        return
      }
      resolve(blob)
    }, 'image/webp', quality)
  })
}

async function createWebpVariant(decoded, maxDimension, quality) {
  const source = decoded.source || decoded
  const width = decoded.width || source.width
  const height = decoded.height || source.height
  if (!width || !height) throw new Error('Could not read the image dimensions.')
  if (width > IMAGE_PROCESSING.maxInputDimension || height > IMAGE_PROCESSING.maxInputDimension) {
    throw new Error('Image dimensions exceed the 12,000 px safety limit.')
  }

  const scale = Math.min(1, maxDimension / Math.max(width, height))
  const outputWidth = Math.max(1, Math.round(width * scale))
  const outputHeight = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = outputWidth
  canvas.height = outputHeight

  const context = canvas.getContext('2d', { alpha: true })
  if (!context) throw new Error('Canvas image processing is not available in this browser.')
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, outputWidth, outputHeight)

  const blob = await canvasToWebp(canvas, quality)
  return { blob, width: outputWidth, height: outputHeight }
}

export async function createWebpVariants(file) {
  const validationError = validateCatalogImage(file)
  if (validationError) throw new Error(validationError)

  let decoded
  let fallbackObjectUrl
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        decoded = await createImageBitmap(file, { imageOrientation: 'from-image' })
      } catch {
        fallbackObjectUrl = URL.createObjectURL(file)
        const image = new Image()
        image.decoding = 'async'
        image.src = fallbackObjectUrl
        await image.decode()
        decoded = {
          source: image,
          width: image.naturalWidth,
          height: image.naturalHeight,
          close() {},
        }
      }
    } else {
      fallbackObjectUrl = URL.createObjectURL(file)
      const image = new Image()
      image.decoding = 'async'
      image.src = fallbackObjectUrl
      await image.decode()
      decoded = {
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        close() {},
      }
    }

    const [web, thumbnail] = await Promise.all([
      createWebpVariant(decoded, IMAGE_PROCESSING.webMaxDimension, IMAGE_PROCESSING.webQuality),
      createWebpVariant(decoded, IMAGE_PROCESSING.thumbnailMaxDimension, IMAGE_PROCESSING.thumbnailQuality),
    ])

    if (
      web.blob.size >= file.size
      && file.type === 'image/webp'
      && decoded.width <= IMAGE_PROCESSING.webMaxDimension
      && decoded.height <= IMAGE_PROCESSING.webMaxDimension
    ) {
      return {
        webp: file,
        thumbnail: thumbnail.blob,
        width: decoded.width,
        height: decoded.height,
        originalWidth: decoded.width,
        originalHeight: decoded.height,
        converted: false,
      }
    }

    return {
      webp: web.blob,
      thumbnail: thumbnail.blob,
      width: web.width,
      height: web.height,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
      converted: true,
    }
  } finally {
    decoded?.close?.()
    if (fallbackObjectUrl) URL.revokeObjectURL(fallbackObjectUrl)
  }
}
