import React, { useMemo } from 'react'
import CategoryVisual from './CategoryVisual'
import { getActiveMainCategories, getActiveSubStyles } from '../../lib/visualCategories'

export default function CustomerVisualCategoryFilter({
  categories = [], products = [], mainCategory = 'All', style = 'All',
  onMainCategoryChange, onStyleChange, audience = 'All', onAudienceChange,
  searchTerm = '', onSearchChange, t = (key) => key,
}) {
  const mains = useMemo(() => getActiveMainCategories(categories), [categories])
  const selected = mains.find((item) => item.label === mainCategory)
  const styles = selected ? getActiveSubStyles(categories, selected.id) : []
  const count = (label) => products.filter((p) => label === 'All' || (p.main_category || 'T-Shirts') === label).length

  return <section className="space-y-3">
    <div className="flex flex-col gap-2 sm:flex-row">
      <input value={searchTerm} onChange={(e) => onSearchChange?.(e.target.value)} placeholder={t('filter.searchPlaceholder')} className="min-h-10 min-w-0 flex-1 rounded-xl border px-3 text-sm"/>
      <select value={audience} onChange={(e) => onAudienceChange?.(e.target.value)} className="min-h-10 rounded-xl border px-3 text-sm">
        <option value="All">{t('filter.all')}</option><option value="Male">{t('audience.Male')}</option>
        <option value="Female">{t('audience.Female')}</option><option value="Kids">{t('audience.Kids')}</option>
      </select>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      <CategoryVisual category={{ label: t('filter.all') }} selected={mainCategory === 'All'} count={count('All')} onClick={() => { onMainCategoryChange?.('All'); onStyleChange?.('All') }}/>
      {mains.map((item) => <CategoryVisual key={item.id} category={item} selected={mainCategory === item.label} count={count(item.label)} onClick={() => { onMainCategoryChange?.(item.label); onStyleChange?.('All') }}/>)}
    </div>
    {selected && <div className="flex gap-2 overflow-x-auto pb-1" aria-label={`${selected.label} styles`}>
      <button type="button" aria-pressed={style === 'All'} onClick={() => onStyleChange?.('All')} className={`shrink-0 rounded-full border px-3 py-2 text-xs font-semibold ${style === 'All' ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-gray-200 bg-white'}`}>All styles</button>
      {styles.map((item) => <button key={item.id} type="button" aria-pressed={style === item.label} onClick={() => onStyleChange?.(item.label)} className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${style === item.label ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-gray-200 bg-white'}`}>
        {item.image_url ? <img src={item.image_url} alt="" loading="lazy" className="h-8 w-8 rounded-full object-contain"/> : <span className="grid h-8 w-8 place-items-center rounded-full bg-gray-100 text-[9px]">IMG</span>}{item.label}
      </button>)}
    </div>}
  </section>
}
