/**
 * Small helpers for catalog image URLs.
 *
 * Every catalog upload creates two public WebP files:
 *   gallery-images/products/<uuid>.webp              (large, up to 1800 px)
 *   gallery-images/thumbnails/products/<uuid>.webp   (small, up to 480 px)
 *
 * Product cards only need the small one. Old images that do not follow this
 * pattern are returned unchanged, so nothing breaks for them.
 */

const CATALOG_IMAGE = /\/gallery-images\/products\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp(\?.*)?$/i

export function thumbnailUrl(url) {
  if (typeof url !== 'string') return url
  return url.replace(CATALOG_IMAGE, '/gallery-images/thumbnails/products/$1.webp$2')
}
