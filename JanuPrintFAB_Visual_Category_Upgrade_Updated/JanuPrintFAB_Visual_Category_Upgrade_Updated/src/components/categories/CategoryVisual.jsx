import React from 'react'

function GarmentFallback({ label = '' }) {
  const crop = /crop/i.test(label)
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className="h-full w-full">
      <path d={crop
        ? 'M31 22 18 31 25 48 34 43 34 76 62 76 62 43 71 48 78 31 65 22 58 28 38 28Z'
        : 'M31 16 18 25 9 47 25 54 31 43 31 82 65 82 65 43 71 54 87 47 78 25 65 16 57 22 39 22Z'}
        fill="currentColor" fillOpacity=".16" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/>
      <path d="M39 22 Q48 34 57 22" fill="none" stroke="currentColor" strokeWidth="2"/>
    </svg>
  )
}

export default function CategoryVisual({ category, selected = false, count, onClick, compact = false }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={`flex min-w-0 items-center gap-3 rounded-2xl border bg-white text-left transition ${compact ? 'p-2' : 'p-3 sm:p-4'} ${selected ? 'border-indigo-600 ring-2 ring-indigo-100' : 'border-gray-200 hover:border-indigo-300'}`}>
      <span className={`${compact ? 'h-10 w-10' : 'h-16 w-16'} shrink-0 overflow-hidden rounded-xl bg-gray-50 p-1.5 text-gray-600`}>
        {category?.image_url
          ? <img src={category.image_url} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain"/>
          : <GarmentFallback label={category?.label}/>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-gray-900">{category?.label || 'All'}</span>
        {!compact && category?.subtitle && <span className="mt-0.5 block text-xs text-gray-500">{category.subtitle}</span>}
        {typeof count === 'number' && <span className="mt-1 block text-[11px] text-gray-500">{count} designs</span>}
      </span>
    </button>
  )
}
