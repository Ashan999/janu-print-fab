import { useEffect, useRef, useState } from 'react'
import { X, Heart, Minus, Plus, ShoppingCart, ZoomIn, Share2, Check } from 'lucide-react'
import SmartImage from './SmartImage'
import ColorSwatches from './ColorSwatches'
import { formatPrice } from '../config'
import { useToast } from './ToastContext'

const ALL_SIZES = ['S', 'M', 'L', 'XL', 'XXL']

export function ProductTile({
  product,
  priceLabel,
  colors,
  wishlisted,
  onWishlist,
  onOpen,
  priority,
  shareLabel,
  copiedLabel,
  t,
  tl,
}) {
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef(null)
  const toast = useToast()

  useEffect(() => () => window.clearTimeout(copyTimer.current), [])

  const details = [
    product.fit_model && t(`fitModel.${product.fit_model}`),
    (product.shirt_type || product.garment_category)
      && tl('shirt', product.shirt_type || product.garment_category),
    product.gsm && `${product.gsm} GSM`,
  ].filter(Boolean)

  const share = async () => {
    const url = new URL(window.location.href)
    url.searchParams.set('product', product.id)

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: product.title, url: url.href })
        return
      } catch (error) {
        if (error?.name === 'AbortError') return
        console.error('Could not share product link:', error)
      }
    }

    try {
      await navigator.clipboard.writeText(url.href)
      setCopied(true)
      window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      console.error('Could not copy product link:', error)
      toast({ message: t('err.clipboard'), type: 'error' })
    }
  }

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-col text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-indigo-600"
      >
        <div className="min-h-[3.5rem] w-full px-2.5 pb-1.5 pt-2.5 sm:min-h-[4rem] sm:px-3 sm:pb-2 sm:pt-3">
          <h3 className="line-clamp-2 text-xs font-bold leading-snug text-gray-900 sm:text-sm">
            {product.title}
          </h3>
          {details.length > 0 && (
            <p className="mt-0.5 line-clamp-1 text-[9px] font-medium text-gray-500 sm:text-[10px]">
              {details.join(' · ')}
            </p>
          )}
        </div>
        <div className="aspect-square w-full overflow-hidden bg-gray-50/80 px-1.5">
          <SmartImage
            src={product.image_url}
            alt={product.title}
            priority={priority}
            fit="contain"
            className="h-full w-full"
            imgClassName="transition duration-300 group-hover:scale-[1.03]"
          />
        </div>
      </button>

      <div className="px-1.5 pb-2 pt-1 sm:px-2 sm:pb-2.5 sm:pt-1.5">
        <div className="flex items-center justify-between gap-1">
          {onWishlist ? (
            <button
              type="button"
              onClick={onWishlist}
              aria-label="Favorite"
              aria-pressed={wishlisted}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-700 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <Heart className={`h-4 w-4 ${wishlisted ? 'fill-rose-600 text-rose-600' : ''}`} />
            </button>
          ) : <span className="h-8 w-8 shrink-0" aria-hidden="true" />}

          <span className="max-w-[calc(100%-5rem)] truncate rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-center text-[11px] font-bold text-indigo-800 sm:px-3 sm:text-xs">
            {priceLabel}
          </span>

          <button
            type="button"
            onClick={() => void share()}
            aria-label={`${copied ? copiedLabel : shareLabel}: ${product.title}`}
            title={copied ? copiedLabel : shareLabel}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-700 transition hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Share2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        {colors.length > 0 && (
          <div className="mt-1.5 flex min-h-3.5 flex-wrap items-center justify-center gap-1" aria-label={t('product.color')}>
            {colors.map((color) => (
              <span
                key={color.id || color.name}
                title={tl('color', color.name)}
                className="h-3 w-3 rounded-full border border-gray-300 shadow-sm"
                style={{ backgroundColor: color.hex_color }}
              />
            ))}
          </div>
        )}
      </div>
    </article>
  )
}

export default function ProductView({ product, images, data, price, onSelect, onAdd, onBuyNow, onClose, onZoom, t, tl }) {
  const [active, setActive] = useState(0)
  const [copied, setCopied] = useState(false)
  const toast = useToast()
  const share = async () => {
    const url = new URL(window.location.href)
    url.searchParams.set('product', product.id)

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: product.title, url: url.href })
        return
      } catch (error) {
        if (error?.name === 'AbortError') return
        console.error('Could not share product link:', error)
      }
    }

    try {
      await navigator.clipboard.writeText(url.href)
      setCopied(true)
    } catch (error) {
      console.error('Could not copy product link:', error)
      toast({ message: t('err.clipboard'), type: 'error' })
    }
  }
  const [addingToCart, setAddingToCart] = useState(false)
  const [cartAdded, setCartAdded] = useState(false)
  const addTimer = useRef(null)
  const { productColors, selectedColor, availableSizes, selection, selectedQuantity, maxQuantity } = data
  const hasPrice = Number(price) > 0
  const main = images[active] || images[0]
  const lowStock = selectedColor && selectedColor.quantity > 0 && selectedColor.quantity <= selectedColor.low_stock_threshold
  const details = [
    [t('product.style'), tl('shirt', product.shirt_type || product.garment_category || 'Crew neck')],
    [t('product.fit'), product.fit_model && t(`fitModel.${product.fit_model}`)],
    [t('product.fabric'), product.gsm && `${product.gsm} GSM`],
  ].filter(([, value]) => value)
  const step = (n) => onSelect(product.id, 'quantity', selectedQuantity + n)
  const handleAddToCart = () => {
    if (!hasPrice) {
      onAdd()
      return
    }

    onAdd()
    setCartAdded(true)
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    setAddingToCart(true)
    addTimer.current = window.setTimeout(() => setAddingToCart(false), 520)
  }
  const handleBuyNow = () => {
    if (!cartAdded) onAdd()
    onBuyNow()
  }

  useEffect(() => () => window.clearTimeout(addTimer.current), [])

  return (
    <div role="dialog" aria-modal="true" aria-label={product.title} className="fixed inset-0 z-[65] flex justify-center bg-black/60 md:items-center md:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="relative flex h-[100dvh] w-full flex-col bg-white md:h-auto md:max-h-[90vh] md:max-w-5xl md:overflow-hidden md:rounded-2xl">
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-md">
          <X className="h-5 w-5" />
        </button>

        <div className="min-h-0 flex-1 overflow-y-auto md:grid md:grid-cols-2 md:overflow-hidden">
          <div className="bg-gray-50 p-3 md:overflow-y-auto">
            <button type="button" onClick={() => onZoom(active)} aria-label="Zoom image" className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-xl bg-white">
              <SmartImage key={main?.url} src={main?.url} alt={product.title} priority fit="contain" className="h-full w-full" />
              <ZoomIn className="absolute bottom-3 right-3 h-9 w-9 rounded-full bg-white p-2 shadow" />
            </button>
            {images.length > 1 && (
              <div className="mt-2 flex gap-2 overflow-x-auto">
                {images.map((img, i) => (
                  <button key={img.url} type="button" onClick={() => setActive(i)} aria-pressed={i === active} className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-white ${i === active ? 'border-gray-900' : 'border-transparent'}`}>
                    <SmartImage src={img.url} alt={img.role} className="h-full w-full" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-5 p-4 md:overflow-y-auto md:p-6">
            <div>
              <h2 className="pr-10 text-xl font-bold text-gray-900 md:text-2xl">{product.title}</h2>
              <p className="mt-2 text-2xl font-bold text-indigo-700">{hasPrice ? formatPrice(price) : t('product.priceOnRequest')}</p>
              <button type="button" onClick={() => void share()} className="mt-2 flex min-h-11 items-center gap-2 rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-800">
                <Share2 className="h-4 w-4" />{copied ? t('product.linkCopied') : t('product.share')}
              </button>
            </div>

            <div>
              <p className="mb-2 text-sm text-gray-700">{t('product.color').replace(/:$/, '')}: <b>{tl('color', selection.color)}</b></p>
              <ColorSwatches colors={productColors.map((c) => ({ ...c, disabled: 'quantity' in c && c.quantity <= 0 }))} value={selection.color} onChange={(c) => onSelect(product.id, 'color', c)} />
              {lowStock && <p className="mt-1 text-xs font-medium text-amber-700">{t('product.lowStock', { count: selectedColor.quantity })}</p>}
            </div>

            <div>
              <p className="mb-2 text-sm text-gray-700">{t('product.size').replace(/:$/, '')}: <b>{selection.size}</b></p>
              <div className="flex gap-2">
                {ALL_SIZES.map((size) => {
                  const ok = availableSizes.includes(size)
                  return (
                    <button key={size} type="button" disabled={!ok} aria-pressed={selection.size === size} onClick={() => onSelect(product.id, 'size', size)} className={`min-h-11 flex-1 rounded-lg border text-sm font-semibold ${!ok ? 'border-gray-200 text-gray-300 line-through' : selection.size === size ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300'}`}>
                      {size}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-700">{t('custom.quantity')}</span>
              <div className="flex items-center rounded-full border border-gray-300">
                <button type="button" aria-label="Decrease quantity" disabled={selectedQuantity <= 1} onClick={() => step(-1)} className="flex h-11 w-11 items-center justify-center disabled:text-gray-300"><Minus className="h-4 w-4" /></button>
                <span className="min-w-10 text-center font-semibold">{selectedQuantity}</span>
                <button type="button" aria-label="Increase quantity" disabled={selectedQuantity >= maxQuantity} onClick={() => step(1)} className="flex h-11 w-11 items-center justify-center disabled:text-gray-300"><Plus className="h-4 w-4" /></button>
              </div>
            </div>

            <div className="border-t border-gray-100 pt-4">
              {product.description && (
                <>
                  <h3 className="mb-1 font-semibold text-gray-900">{t('product.description')}</h3>
                  <p className="mb-4 whitespace-pre-line text-sm leading-6 text-gray-600">{product.description}</p>
                </>
              )}
              <dl className="space-y-1 text-sm">
                {details.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4"><dt className="text-gray-500">{label}</dt><dd className="font-medium text-gray-900">{value}</dd></div>
                ))}
              </dl>
            </div>
          </div>
        </div>

        <footer className="shrink-0 border-t border-gray-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {hasPrice && <p className="mb-2 flex justify-between text-sm"><span>{selectedQuantity} × {formatPrice(price)}</span><b>{formatPrice(price * selectedQuantity)}</b></p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={cartAdded ? onClose : handleAddToCart}
              disabled={addingToCart}
              aria-live="polite"
              className={`flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border-2 font-semibold transition-colors duration-300 disabled:pointer-events-none ${cartAdded ? 'border-indigo-700 bg-indigo-700 text-white hover:bg-indigo-800' : 'border-indigo-700 text-indigo-800'} ${addingToCart ? 'cart-button-confirm' : ''}`}
            >
              <ShoppingCart className="h-5 w-5" />{cartAdded ? t('product.shopMore') : hasPrice ? t('product.add') : t('product.askForPrice')}
            </button>
            {hasPrice && <button type="button" onClick={handleBuyNow} disabled={addingToCart} className={`min-h-12 flex-1 rounded-xl font-semibold text-white transition-colors disabled:pointer-events-none ${cartAdded ? 'bg-slate-800 hover:bg-slate-900' : 'bg-indigo-700 hover:bg-indigo-800'}`}>{cartAdded ? t('product.jumpToCart') : t('product.buyNow')}</button>}
          </div>
        </footer>
      </section>
    </div>
  )
}
