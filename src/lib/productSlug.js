const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const MAX_SLUG_LENGTH = 160

export function normalizeProductSlug(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function isValidProductSlug(value) {
  return typeof value === 'string'
    && value.length <= MAX_SLUG_LENGTH
    && SLUG_PATTERN.test(value)
}

export function makeGeneratedProductSlug(title, id) {
  const safeId = String(id ?? '').replace(/[^a-z0-9-]/gi, '')
  if (!safeId) return ''
  const base = normalizeProductSlug(title) || 'product'
  const slug = `${base.slice(0, 120)}-${safeId}`
  if (!isValidProductSlug(slug)) throw new Error('Generated product slug is invalid or too long.')
  return slug
}

export function resolveProductSlugForWrite({ requestedSlug = '', existingSlug = '' } = {}) {
  const requested = normalizeProductSlug(requestedSlug)
  if (existingSlug) {
    if (requested && requested !== existingSlug) {
      throw new Error('Product URLs cannot change after creation.')
    }
    return existingSlug
  }
  if (!requested) return '' // The database trigger generates it after the row ID exists.
  if (!isValidProductSlug(requested)) throw new Error('Product slug must contain lowercase letters, numbers and single hyphens only.')
  return requested
}

export function makeBulkProductPayload({ productId, item, settings, mainImageUrl }) {
  return {
    id: productId,
    title: item.title.trim(),
    category: settings.category,
    audience: 'Male',
    main_category: settings.mainCategory || settings.defaultMainCategory || 'T-Shirts',
    fit_model: settings.fitModel || null,
    age_group: 'Adults (20+ yrs)',
    shirt_type: settings.shirtType,
    price: settings.price,
    image_url: mainImageUrl,
    available_sizes: settings.selectedSizes,
    keywords: settings.keywords,
    is_active: settings.isProductActive,
    // Deliberately omit slug. Upserts preserve the stored slug on conflict;
    // the DB trigger creates one only for a new row.
  }
}
