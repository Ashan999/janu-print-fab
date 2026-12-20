import { useEffect, useMemo, useState } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import CategoryVisual, { CategoryFallback } from './CategoryVisual'
import { getActiveFitModels, getActiveMainCategories, getActiveNeckStyles } from '../../lib/visualCategoryRules'

function FitModelThumbnail({ fit }) {
  const [imageFailed, setImageFailed] = useState(false)

  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-gray-50 sm:h-12 sm:w-12">
      {fit.image_url && !imageFailed
        ? <img
            src={fit.image_url}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
            className="h-full w-full rounded-lg object-contain"
          />
        : <CategoryFallback label={fit.label} className="h-8 w-8 sm:h-10 sm:w-10" />}
    </span>
  )
}

export default function CustomerVisualCategoryFilter({
  categories = [],
  products = [],
  mainCategory = 'All',
  fitModels = [],
  neckStyle = 'All',
  onMainCategoryChange,
  onFitModelsChange,
  onNeckStyleChange,
  audience = 'All',
  onAudienceChange,
  searchTerm = '',
  onSearchChange,
  countLabel,
  t = (key) => key,
}) {
  const [filtersOpen, setFiltersOpen] = useState(false)
  const mains = useMemo(() => getActiveMainCategories(categories), [categories])
  const neckStyles = useMemo(() => getActiveNeckStyles(categories), [categories])
  const selectedMain = mains.find((item) => item.label === mainCategory)
  const availableFitModels = selectedMain ? getActiveFitModels(categories, selectedMain.id) : []
  const hasAssignedFitModelProducts = Boolean(selectedMain && products.some((product) => (
    (String(product.main_category || 'T-Shirts').trim() || 'T-Shirts') === selectedMain.label
    && availableFitModels.some((fit) => fit.label === String(product.fit_model || '').trim())
  )))

  const matchesSearchAndAudience = (product) => {
    const matchesAudience = audience === 'All' || (product.audience || 'Male') === audience
    const query = searchTerm.trim().toLocaleLowerCase()
    const searchableText = [
      product.title,
      product.category,
      product.main_category,
      product.fit_model,
      product.shirt_type,
      product.garment_category,
      product.gsm,
      ...(Array.isArray(product.keywords) ? product.keywords : []),
    ].join(' ').toLocaleLowerCase()
    return matchesAudience && (!query || searchableText.includes(query))
  }

  const countForMain = (label) => products.filter((product) => (
    matchesSearchAndAudience(product)
    && (label === 'All' || (String(product.main_category || 'T-Shirts').trim() || 'T-Shirts') === label)
    && (neckStyle === 'All' || (product.shirt_type || product.garment_category) === neckStyle)
  )).length

  const countForFitModel = (mainLabel, fitLabel) => products.filter((product) => (
    matchesSearchAndAudience(product)
    && (String(product.main_category || 'T-Shirts').trim() || 'T-Shirts') === mainLabel
    && product.fit_model === fitLabel
    && (neckStyle === 'All' || (product.shirt_type || product.garment_category) === neckStyle)
  )).length

  const activeCount = [
    mainCategory !== 'All',
    neckStyle !== 'All',
    audience !== 'All',
    Boolean(searchTerm.trim()),
  ].filter(Boolean).length + fitModels.length
  const translateLabel = (key, fallback) => {
    const translated = t(key)
    return translated === key ? fallback : translated
  }

  const selectFitModel = (fit) => {
    onFitModelsChange?.(
      fitModels.includes(fit.label)
        ? fitModels.filter((selected) => selected !== fit.label)
        : [...fitModels, fit.label],
    )
  }

  useEffect(() => {
    if (!filtersOpen) return undefined

    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setFiltersOpen(false)
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [filtersOpen])

  const clearAllFilters = () => {
    onMainCategoryChange?.('All')
    onFitModelsChange?.([])
    onNeckStyleChange?.('All')
    onAudienceChange?.('All')
    onSearchChange?.('')
  }

  const renderCategoryChoices = (className) => (
    <div className={className} aria-label={t('filter.mainCategory')}>
      <button
        type="button"
        aria-pressed={mainCategory === 'All'}
        onClick={() => {
          onMainCategoryChange?.('All')
          onFitModelsChange?.([])
        }}
        className={`min-h-11 shrink-0 rounded-xl border px-3 text-xs font-semibold transition ${
          mainCategory === 'All' ? 'border-[#c8102e] bg-red-50 text-[#a80f27]' : 'border-gray-200 bg-white text-gray-700'
        }`}
      >
        {t('filter.allClothing')}
      </button>
      {mains.map((item) => (
        <CategoryVisual
          key={item.id}
          category={item}
          selected={mainCategory === item.label}
          count={countForMain(item.label)}
          countLabel={t('filter.productCount', { count: countForMain(item.label) })}
          onClick={() => {
            onMainCategoryChange?.(item.label)
            onFitModelsChange?.([])
          }}
          t={t}
        />
      ))}
    </div>
  )

  const renderFilterOptions = (idPrefix, includeReset = true, wrapFitModels = false) => {
    const searchId = `${idPrefix}-search`
    const audienceId = `${idPrefix}-audience`
    const neckStyleId = idPrefix === 'visual-category' ? 'visual-neck-style' : `${idPrefix}-neck-style`

    return (
      <>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className="sr-only" htmlFor={searchId}>{t('filter.searchPlaceholder')}</label>
          <input
            id={searchId}
            type="search"
            value={searchTerm}
            onChange={(event) => onSearchChange?.(event.target.value)}
            placeholder={t('filter.searchPlaceholder')}
            className="min-h-11 min-w-0 rounded-xl border border-gray-200 px-3 text-sm md:min-h-10"
          />
          <label className="sr-only" htmlFor={audienceId}>{t('filter.audience')}</label>
          <select
            id={audienceId}
            value={audience}
            onChange={(event) => onAudienceChange?.(event.target.value)}
            className="min-h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm md:min-h-10"
          >
            <option value="All">{t('filter.all')} · {t('filter.audience')}</option>
            <option value="Male">{t('audience.Male')}</option>
            <option value="Female">{t('audience.Female')}</option>
            <option value="Kids">{t('audience.Kids')}</option>
          </select>
        </div>

        {mainCategory !== 'All' && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-gray-700">{t('filter.subCategory')} · {t('filter.fitModel')}</h3>
            {availableFitModels.length ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-gray-500">{t('filter.selectMultipleFitModels')}</span>
                  {fitModels.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onFitModelsChange?.([])}
                      className="min-h-11 shrink-0 rounded-lg px-2 text-[11px] font-semibold text-[#a80f27] hover:bg-red-50 md:min-h-8"
                    >
                      {t('filter.clearFitSelection')}
                    </button>
                  )}
                </div>
                <div className={wrapFitModels ? 'flex min-w-0 flex-wrap gap-2 pb-1' : 'flex gap-2 overflow-x-auto pb-1'}>
                  {availableFitModels.map((fit) => {
                    const selected = fitModels.includes(fit.label)
                    return (
                      <button
                        key={fit.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => selectFitModel(fit)}
                        className={`inline-flex min-h-14 max-w-full shrink-0 items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition sm:min-h-16 ${
                          selected ? 'border-[#c8102e] bg-red-50 text-[#a80f27]' : 'border-gray-200 bg-white text-gray-700'
                        }`}
                      >
                        <FitModelThumbnail fit={fit} />
                        <span className="break-words whitespace-normal md:whitespace-nowrap">{translateLabel(`fitModel.${fit.label}`, fit.label)}</span>
                        <span className="text-[10px] opacity-70">{countForFitModel(selectedMain.label, fit.label)}</span>
                      </button>
                    )
                  })}
                </div>
                {!hasAssignedFitModelProducts && (
                  <p className="text-[11px] text-gray-500">{t('filter.noAssignedFitModels')}</p>
                )}
              </div>
            ) : <p className="text-xs text-gray-500">{t('category.noFitModels')}</p>}
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-gray-100 pt-3 sm:flex-row sm:items-center">
          <label htmlFor={neckStyleId} className="shrink-0 text-xs font-bold text-gray-700">{t('filter.neckStyle')}</label>
          <select
            id={neckStyleId}
            value={neckStyle}
            onChange={(event) => onNeckStyleChange?.(event.target.value)}
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3 text-sm md:min-h-10"
          >
            <option value="All">{t('filter.allNeckStyles')}</option>
            {neckStyles.map((item) => (
              <option key={item.id} value={item.label}>{translateLabel(`shirt.${item.label}`, item.label)}</option>
            ))}
          </select>
          {includeReset && activeCount > 0 && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="min-h-10 shrink-0 rounded-xl border border-gray-200 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              {t('filter.reset')}
            </button>
          )}
        </div>
      </>
    )
  }

  return (
    <section aria-label={t('filter.mainCategory')}>
      <div className="flex min-h-10 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="hidden text-xs font-bold uppercase tracking-wide text-gray-700 md:block">{t('filter.clothingCategories')}</h2>
          <span className="hidden h-px flex-1 bg-gray-200 md:block" />
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="gallery-filters-dialog"
            onClick={() => setFiltersOpen(true)}
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-800 transition hover:border-red-300 hover:text-[#a80f27] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 md:text-xs"
          >
            <SlidersHorizontal size={17} aria-hidden="true" />
            {t('filter.filters')}
            {activeCount > 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-[#a80f27]">{activeCount}</span>}
          </button>
        </div>
        {countLabel && <p className="shrink-0 text-xs text-gray-500">{countLabel}</p>}
      </div>

      {filtersOpen && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center md:items-center md:px-4 md:py-8" role="presentation">
          <button
            type="button"
            aria-label={t('filter.closeFilters')}
            onClick={() => setFiltersOpen(false)}
            className="absolute inset-0 bg-slate-950/45"
          />
          <div
            id="gallery-filters-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gallery-filters-title"
            className="relative mt-auto flex max-h-[90dvh] min-w-0 w-full max-w-full flex-col overflow-hidden rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl md:my-auto md:max-h-[85dvh] md:max-w-3xl md:rounded-2xl md:pb-0"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-gray-100 px-4 py-3">
              <h2 id="gallery-filters-title" className="text-base font-bold text-gray-900">{t('filter.filters')}</h2>
              <button
                type="button"
                aria-label={t('filter.closeFilters')}
                onClick={() => setFiltersOpen(false)}
                className="grid h-11 w-11 place-items-center rounded-full text-gray-600 hover:bg-gray-100"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-3">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-700">{t('filter.clothingCategories')}</h3>
              {renderCategoryChoices('flex min-w-0 flex-wrap gap-2 pb-2')}
              <div className="mt-4 space-y-3">
                {renderFilterOptions('gallery-popup', false, true)}
              </div>
            </div>
            <footer className="flex shrink-0 gap-3 border-t border-gray-100 bg-white px-4 py-3">
              <button
                type="button"
                onClick={clearAllFilters}
                className="min-h-12 flex-1 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                {t('filter.clearAll')}
              </button>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="min-h-12 flex-1 rounded-xl bg-[#c8102e] px-4 text-sm font-semibold text-white hover:bg-[#a80f27]"
              >
                {t('filter.applyFilters')}
              </button>
            </footer>
          </div>
        </div>
      )}
    </section>
  )
}
