import { useLang } from '../i18n/LanguageContext'
import { DEFAULT_PRODUCT_COLORS } from '../lib/productColors'

export const COLOR_HEX = Object.fromEntries(
  DEFAULT_PRODUCT_COLORS.map((color) => [color.name, color.hex_color])
)

export default function ColorSwatches({ colors, value, onChange, disabled = false }) {
  const { t } = useLang()

  return (
    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      {colors.map((color) => (
        <button
          key={color.name}
          type="button"
          disabled={disabled || color.disabled}
          onClick={() => onChange(color.name)}
          aria-label={t(`color.${color.name}`) === `color.${color.name}` ? color.name : t(`color.${color.name}`)}
          aria-pressed={value === color.name}
          className="flex h-8 w-8 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
        >
          <span
            aria-hidden="true"
            className={`h-4 w-4 rounded-full border border-gray-300 transition sm:h-5 sm:w-5 ${
              value === color.name ? 'ring-2 ring-indigo-600 ring-offset-1 sm:ring-offset-2' : ''
            }`}
            style={{ backgroundColor: color.hex_color }}
          />
        </button>
      ))}
    </div>
  )
}
