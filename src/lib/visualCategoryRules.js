export const MAIN_CATEGORY_GROUP = 'main_category'
export const FIT_MODEL_GROUP = 'fit_model'
export const NECK_STYLE_GROUP = 'shirt_type'
export const STYLE_CATEGORY_GROUP = NECK_STYLE_GROUP
export const DEFAULT_MAIN_CATEGORY = 'T-Shirts'

function sortByOrder(rows) {
  return rows.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
}

export function getActiveMainCategories(rows = []) {
  return sortByOrder(rows.filter((row) =>
    row.group_type === MAIN_CATEGORY_GROUP && row.is_active
  ))
}

export function getActiveFitModels(rows = [], parentId) {
  return sortByOrder(rows.filter((row) =>
    row.group_type === FIT_MODEL_GROUP
    && String(row.parent_id || '') === String(parentId || '')
    && row.is_active
  ))
}

export function getActiveNeckStyles(rows = []) {
  return sortByOrder(rows.filter((row) =>
    row.group_type === NECK_STYLE_GROUP && row.is_active
  ))
}

export function isProductVisibleInVisualCategories(product, categories) {
  const activeMains = getActiveMainCategories(categories)
  const mainLabel = String(product.main_category || DEFAULT_MAIN_CATEGORY).trim() || DEFAULT_MAIN_CATEGORY
  const main = activeMains.find((row) => row.label === mainLabel)
  if (!main) return false

  const neckStyle = String(product.shirt_type || product.garment_category || '').trim()
  if (neckStyle && !getActiveNeckStyles(categories).some((row) => row.label === neckStyle)) return false

  const fitModel = String(product.fit_model || '').trim()
  return !fitModel || getActiveFitModels(categories, main.id).some((row) => row.label === fitModel)
}

export function matchesSelectedFitModels(product, selectedFitModels = []) {
  return selectedFitModels.length === 0
    || selectedFitModels.includes(String(product.fit_model || '').trim())
}
