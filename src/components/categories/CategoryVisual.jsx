const CATEGORY_IMAGES = {
  'T-Shirts': '/images/categories/t-shirts.svg',
  'Crop Tops': '/images/categories/crop-tops.svg',
  Sweatshirts: '/images/categories/sweatshirts.svg',
}

export function CategoryFallback({ label = '', className = '' }) {
  const crop = /crop/i.test(label)
  const sweatshirt = /sweatshirt/i.test(label)
  const path = sweatshirt
    ? 'M31 16 18 24 10 46 24 53 31 42 32 80Q48 87 64 80L65 42 72 53 86 46 78 24 65 16 57 22 39 22Z'
    : crop
      ? 'M31 20 18 29 25 46 34 41 34 62 62 62 62 41 71 46 78 29 65 20 58 26 38 26Z'
      : 'M31 16 18 25 10 47 25 54 31 42 31 82 65 82 65 42 71 54 86 47 78 25 65 16 57 22 39 22Z'

  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className={className}>
      <path d={path} fill="#f8fafc" stroke="#9ca3af" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M39 22Q48 33 57 22" fill="none" stroke="#9ca3af" strokeWidth="2" />
      {sweatshirt && <path d="M32 77q16 7 32 0M13 44l9 5M83 44l-9 5" fill="none" stroke="#9ca3af" strokeWidth="2" />}
    </svg>
  )
}

export default function CategoryVisual({
  category,
  selected = false,
  count = 0,
  countLabel,
  onClick,
  t = (key) => key,
}) {
  const image = category.image_url || CATEGORY_IMAGES[category.label]
  const categoryKey = `visualCategory.${category.label}`
  const categoryLabel = t(categoryKey) === categoryKey ? category.label : t(categoryKey)

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={`${categoryLabel} · ${countLabel || count}`}
      className={`flex min-h-[72px] shrink-0 items-center gap-3 rounded-xl border px-3 py-2 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8102e] ${
        selected ? 'border-[#c8102e] bg-red-50 ring-1 ring-red-100' : 'border-gray-200 bg-white hover:border-red-200'
      }`}
    >
      <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-gray-50">
        {image
          ? <img src={image} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
          : <CategoryFallback label={category.label} className="h-12 w-12" />}
      </span>
      <span className="whitespace-nowrap text-xs font-semibold text-gray-800">{categoryLabel}</span>
      <span aria-hidden="true" className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">{count}</span>
    </button>
  )
}
