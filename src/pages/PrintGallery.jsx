import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCart } from '../context/CartContext'
import { useLang } from '../i18n/LanguageContext'
import { useToast } from '../components/ToastContext'
import { useShopSettings } from '../lib/useShopSettings'
import ColorSwatches from '../components/ColorSwatches'
import SmartImage, { ViewerImage } from '../components/SmartImage'
import CustomerVisualCategoryFilter from '../components/categories/CustomerVisualCategoryFilter'
import { DEFAULT_PRODUCT_COLORS } from '../lib/productColors'
import { formatPrice } from '../config'
import {
  DEFAULT_MAIN_CATEGORY,
  getActiveFitModels,
  getActiveMainCategories,
  getActiveNeckStyles,
  isProductVisibleInVisualCategories,
  matchesSelectedFitModels,
} from '../lib/visualCategoryRules'
import {
  ShoppingCart, Sparkles, Truck, BadgeCheck, MessageCircle, Landmark, Heart,
  X, ChevronLeft, ChevronRight, Minus, Plus, Phone, RefreshCw, WifiOff,
} from 'lucide-react'
import { getPricingRules, calculateProductPrice } from '../lib/pricing'
import { createPricingSnapshot } from '../lib/pricing'

const ALL_SIZES = ['S', 'M', 'L', 'XL', 'XXL']
// Slow / data-saver connections get smaller pages so the first screen appears sooner.
function getPageSize() {
  const connection = typeof navigator !== 'undefined' ? navigator.connection : null
  const slow = connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || '')
  return slow ? 6 : 9
}

const PAGE_SIZE = getPageSize()
export default function PrintGallery({ onGoToCustom, onOpenAuth, user, isAdmin = false }) {
  const [products, setProducts] = useState([])
  const [pricingRules, setPricingRules] = useState([])
  const [colorOptions, setColorOptions] = useState(DEFAULT_PRODUCT_COLORS)
  const [productColorStock, setProductColorStock] = useState([])
  const [productStockVariants, setProductStockVariants] = useState([])
  const [garmentStockVariants, setGarmentStockVariants] = useState([])
  const [sharedStockReady, setSharedStockReady] = useState(false)
  const [categories, setCategories] = useState([])

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [selectedMainCategory, setSelectedMainCategory] = useState('All')
  const [selectedFitModels, setSelectedFitModels] = useState([])
  const [selectedNeckStyle, setSelectedNeckStyle] = useState('All')
  const [selectedAudience, setSelectedAudience] = useState('All')
  const [searchTerm, setSearchTerm] = useState('')
  const [selections, setSelections] = useState({})
  const [priceInquiryProduct, setPriceInquiryProduct] = useState(null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [productImageRows, setProductImageRows] = useState([])
  const [wishlistIds, setWishlistIds] = useState([])
  const [imageViewer, setImageViewer] = useState(null)
  const loadMoreSentinel = useRef(null)
  const categoriesSnapshot = useRef([])

  const { addToCart, setIsCartOpen } = useCart()
  const { t, tl } = useLang()
  const toast = useToast()
  const shopSettings = useShopSettings()

  const fetchGalleryData = useCallback(async () => {
    setLoading(true)
    setLoadError(false)

    const [
      { data: prodData, error: prodErr },
      { data: catData, error: catErr },
      { data: pricingData, error: pricingErr },
      { data: imageData, error: imageErr },
      { data: colorData, error: colorError },
      { data: stockData, error: stockError },
      { data: variantStockData, error: variantStockError },
      { data: garmentStockData, error: garmentStockError },
    ] = await Promise.all([
      supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false }),

      supabase
        .from('category_settings')
        .select('*')
        .order('sort_order', { ascending: true }),

      getPricingRules(),
      supabase.from('product_images').select('product_id,image_url,role,sort_order').order('sort_order', { ascending: true }),
      supabase.from('product_color_options').select('id,name,hex_color,is_active,sort_order').eq('is_active', true).order('sort_order', { ascending: true }),
      supabase.from('product_color_stock').select('product_id,color_option_id,quantity,low_stock_threshold'),
      supabase.from('product_stock_variants').select('product_id,size,color_option_id,quantity,low_stock_threshold'),
      supabase.from('garment_stock_variants').select('category,gsm,size,color_option_id,quantity,low_stock_threshold'),
    ])

    if (catErr) {
      console.error('Could not load gallery categories:', catErr)
    }

    if (prodErr) {
      console.error('Could not load gallery products:', prodErr)
    }

    if (pricingErr) {
      console.error('Could not load pricing rules:', pricingErr)
      setPricingRules([])
    } else {
      setPricingRules(pricingData || [])
    }

    if (imageErr) {
      console.error('Could not load additional product images:', imageErr)
      setProductImageRows([])
    } else {
      setProductImageRows(imageData || [])
    }

    if (colorError) {
      console.error('Could not load available shirt colors:', colorError)
      setColorOptions(DEFAULT_PRODUCT_COLORS)
    } else {
      setColorOptions(colorData || [])
    }

    if (stockError) {
      console.error('Could not load product color stock:', stockError)
      setProductColorStock([])
    } else {
      setProductColorStock(stockData || [])
    }

    if (variantStockError) {
      console.error('Could not load size and colour stock:', variantStockError)
      setProductStockVariants([])
    } else {
      setProductStockVariants(variantStockData || [])
    }

    if (garmentStockError) {
      console.warn('Shared garment stock is not available yet; using existing product stock:', garmentStockError)
      setGarmentStockVariants([])
      setSharedStockReady(false)
    } else {
      setGarmentStockVariants(garmentStockData || [])
      setSharedStockReady(true)
    }

    if (!catErr) {
      categoriesSnapshot.current = catData || []
      setCategories(catData || [])
    }

    setLoadError(Boolean(prodErr))

    if (!prodErr && prodData) {
      setProducts(prodData)

      setSelections((prev) => {
        const next = { ...prev }

        prodData.forEach((product) => {
          if (!next[product.id]) {
            const sizes = product.available_sizes || ALL_SIZES
            const category = product.shirt_type || product.garment_category || 'Crew neck'
            const gsm = Number(product.gsm) || 0
            const productVariants = garmentStockError
              ? (variantStockData || []).filter((row) => String(row.product_id) === String(product.id))
              : (garmentStockData || []).filter((row) => row.category === category && Number(row.gsm) === gsm)
            const firstInStockVariant = productVariants.find((row) => Number(row.quantity) > 0)
            const productStock = garmentStockError ? (stockData || []).filter((row) => String(row.product_id) === String(product.id)) : []
            const firstInStockColor = productStock.find((row) => Number(row.quantity) > 0)
            const firstColorId = firstInStockVariant?.color_option_id || firstInStockColor?.color_option_id
            const firstColor = colorData?.find((color) => String(color.id) === String(firstColorId))

            next[product.id] = {
              color: firstColor?.name || colorData?.find((color) => color.is_active)?.name || 'Black',
              size: firstInStockVariant?.size || (sizes.includes('L') ? 'L' : sizes[0] || ''),
              quantity: 1,
            }
          }
        })

        return next
      })
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    let active = true
    const loadWishlist = async () => {
      if (!user?.id) {
        setWishlistIds([])
        return
      }
      const { data, error } = await supabase.from('wishlist_items').select('product_id').eq('user_id', user.id)
      if (!active) return
      if (error) console.error('Could not load favorites:', error)
      setWishlistIds((data || []).map((item) => String(item.product_id)))
    }
    void loadWishlist()
    return () => { active = false }
  }, [user?.id])

  useEffect(() => {
    fetchGalleryData().catch((error) => {
      console.error('Could not load the gallery:', error)
      setLoadError(true)
      setLoading(false)
    })
  }, [fetchGalleryData])

  useEffect(() => {
    let active = true
    let categoryRefreshTimer
    let productRefreshTimer
    const refreshCategoryData = async () => {
      const { data: categoryData, error: categoryError } = await supabase
        .from('category_settings')
        .select('*')
        .order('sort_order', { ascending: true })
      if (!active) return
      if (categoryError) console.error('Could not refresh gallery filters:', categoryError)
      else {
        const nextCategories = categoryData || []
        const changed = JSON.stringify(nextCategories) !== JSON.stringify(categoriesSnapshot.current)
        if (!changed) return
        categoriesSnapshot.current = nextCategories
        setCategories(nextCategories)
      }

    }

    const refreshProductData = async () => {
      const { data: nextProducts, error: productError } = await supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false })
      if (!active) return
      if (productError) console.error('Could not refresh gallery products:', productError)
      else setProducts(nextProducts || [])
    }

    const scheduleCategoryRefresh = () => {
      window.clearTimeout(categoryRefreshTimer)
      categoryRefreshTimer = window.setTimeout(() => { void refreshCategoryData() }, 150)
    }
    const scheduleProductRefresh = () => {
      window.clearTimeout(productRefreshTimer)
      productRefreshTimer = window.setTimeout(() => { void refreshProductData() }, 150)
    }
    const channel = supabase
      .channel('gallery-category-filter-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'category_settings' }, scheduleCategoryRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, scheduleProductRefresh)
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn(`Gallery category/product realtime unavailable (${status}); using periodic refresh.`)
        }
      })
    const pollTimer = window.setInterval(() => {
      void refreshCategoryData()
      void refreshProductData()
    }, 30000)

    return () => {
      active = false
      window.clearTimeout(categoryRefreshTimer)
      window.clearTimeout(productRefreshTimer)
      window.clearInterval(pollTimer)
      void supabase.removeChannel(channel)
    }
  }, [])

  useEffect(() => {
    const activeMainCategories = getActiveMainCategories(categories)
    const selectedMain = activeMainCategories.find((item) => item.label === selectedMainCategory)
    const activeFitModels = selectedMain ? getActiveFitModels(categories, selectedMain.id) : []
    const activeNeckStyles = getActiveNeckStyles(categories)

    setSelectedMainCategory((current) => (
      current === 'All' || activeMainCategories.some((item) => item.label === current) ? current : 'All'
    ))
    setSelectedFitModels((current) => current.filter((fitModel) => (
      activeFitModels.some((item) => item.label === fitModel)
    )))
    setSelectedNeckStyle((current) => (
      current === 'All' || activeNeckStyles.some((item) => item.label === current) ? current : 'All'
    ))
  }, [categories, selectedMainCategory])

  useEffect(() => {
    if (!imageViewer) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setImageViewer(null)
      if (event.key === 'ArrowRight') setImageViewer((current) => current && ({ ...current, index: (current.index + 1) % current.items.length }))
      if (event.key === 'ArrowLeft') setImageViewer((current) => current && ({ ...current, index: (current.index - 1 + current.items.length) % current.items.length }))
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [imageViewer])

  /*
   * CENTRAL PRICING
   *
   * Product price is used as fallback.
   * If an active pricing rule exists for the product's
   * T-shirt type, that rule becomes the displayed price.
   */
  const getProductCalculatedPrice = useCallback(
    (product) => {
      const result = calculateProductPrice({
        productId: product.id,
        basePrice: product.price,
        rules: pricingRules,
        tShirtType: product.shirt_type || 'Crew neck',
      })

      return result
    },
    [pricingRules]
  )

  const handleSelect = (productId, field, value) => {
    setSelections((previous) => ({
      ...previous,
      [productId]: {
        ...previous[productId],
        [field]: value,
      },
    }))
  }

  const toggleWishlist = async (product) => {
    if (!user?.id) {
      onOpenAuth?.()
      toast({ message: 'Sign in to save favorites.', type: 'error' })
      return
    }
    const productId = String(product.id)
    const isSaved = wishlistIds.includes(productId)
    const request = isSaved
      ? supabase.from('wishlist_items').delete().eq('user_id', user.id).eq('product_id', product.id)
      : supabase.from('wishlist_items').insert({ user_id: user.id, product_id: product.id })
    const { error } = await request
    if (error) {
      toast({ message: error.message || 'Could not update favorites.', type: 'error' })
      return
    }
    setWishlistIds((current) => isSaved
      ? current.filter((id) => id !== productId)
      : [...current, productId])
    toast({ message: isSaved ? 'Removed from favorites.' : 'Added to favorites.', type: 'success' })
  }

  const handleAdd = (product) => {
    const category = product.shirt_type || product.garment_category || 'Crew neck'
    const gsm = Number(product.gsm) || 0
    const variantRows = sharedStockReady
      ? garmentStockVariants.filter((row) => row.category === category && Number(row.gsm) === gsm)
      : productStockVariants.filter((row) => String(row.product_id) === String(product.id))
    const stockRows = sharedStockReady ? [] : productColorStock.filter((row) => String(row.product_id) === String(product.id))
    const assignedRows = variantRows.length ? variantRows : stockRows
    const assignedColors = assignedRows
      .map((row) => colorOptions.find((color) => String(color.id) === String(row.color_option_id)))
      .filter(Boolean)
    const validColors = assignedRows.length ? assignedColors : colorOptions
    const savedSelection = selections[product.id]
    const fallbackColor = validColors.find((color) => {
      const rows = (variantRows.length ? variantRows : stockRows).filter((item) => String(item.color_option_id) === String(color.id))
      return !rows.length || rows.some((row) => Number(row.quantity) > 0)
    })?.name || validColors[0]?.name || 'Black'
    const savedColorHasStock = validColors.some((color) => {
      if (color.name !== savedSelection?.color) return false
      const rows = (variantRows.length ? variantRows : stockRows).filter((item) => String(item.color_option_id) === String(color.id))
      return !rows.length || rows.some((row) => Number(row.quantity) > 0)
    })
    const color = validColors.find((item) => item.name === (savedColorHasStock ? savedSelection.color : fallbackColor))
    const validSizeRows = variantRows.filter((row) => String(row.color_option_id) === String(color?.id))
    const productSizes = product.available_sizes?.length ? product.available_sizes : ALL_SIZES
    const configuredSizes = ALL_SIZES.filter((size) => productSizes.includes(size) && validSizeRows.some((row) => row.size === size))
    const availableSizes = variantRows.length || sharedStockReady
      ? configuredSizes.length ? configuredSizes : productSizes
      : productSizes
    const selection = {
      ...(savedSelection || {}),
      color: savedColorHasStock ? savedSelection.color : fallbackColor,
      size: availableSizes.includes(savedSelection?.size) ? savedSelection.size : availableSizes[0],
      quantity: savedSelection?.quantity || 1,
    }

    const selectedColorOption = validColors.find((item) => item.name === selection.color)
    const stockForVariant = variantRows.find((row) => String(row.color_option_id) === String(selectedColorOption?.id) && row.size === selection.size)
    const stockForColor = stockRows.find((row) => String(row.color_option_id) === String(selectedColorOption?.id))
    const availableStock = variantRows.length || sharedStockReady ? Number(stockForVariant?.quantity) || 0 : stockRows.length ? Number(stockForColor?.quantity) || 0 : 0
    const stockLimit = availableStock > 0 ? Math.min(99, availableStock) : 99
    const calculatedPrice = getProductCalculatedPrice(product)
    if (!(Number(calculatedPrice.price) > 0)) {
      setPriceInquiryProduct(product)
      return
    }
    const finalPrice = Number(calculatedPrice.price) || 0

    addToCart({
      type: 'gallery',
      product_id: product.id,
      title: product.title,
      price: finalPrice,
      unit_price: finalPrice,
      color: selection.color,
      size: selection.size,
      quantity: Math.max(1, Math.min(stockLimit, Number(selection.quantity) || 1)),
      image_url: product.image_url,
      price_snapshot: createPricingSnapshot(calculatedPrice),

      // Pricing information saved with cart item
      pricing_source: calculatedPrice.source,
      pricing_rule_id: calculatedPrice.rule?.id || null,
      pricing_rule_name: calculatedPrice.rule?.name || null,
      t_shirt_type: product.shirt_type || 'Crew neck',
    })

    toast({
      message: t('toast.added'),
      type: 'success',
      actionLabel: t('toast.viewCart'),
      onAction: () => setIsCartOpen(true),
    })
  }

  const visibleProducts = products.filter((product) =>
    product.is_active !== false && isProductVisibleInVisualCategories(product, categories)
  )

  const searchQuery = searchTerm.trim().toLocaleLowerCase()

  const filtered = visibleProducts.filter((product) => {
    const productMainCategory = String(product.main_category || DEFAULT_MAIN_CATEGORY).trim() || DEFAULT_MAIN_CATEGORY
    const matchesFilters = (selectedMainCategory === 'All' || productMainCategory === selectedMainCategory)
      && matchesSelectedFitModels(product, selectedFitModels)
      && (selectedNeckStyle === 'All' || (product.shirt_type || product.garment_category) === selectedNeckStyle)
      && (selectedAudience === 'All' || (product.audience || 'Male') === selectedAudience)

    if (!matchesFilters || !searchQuery) return matchesFilters

    const searchableText = [
      product.title,
      product.category,
      product.main_category,
      product.fit_model,
      product.shirt_type,
      product.garment_category,
      product.gsm,
      ...(Array.isArray(product.keywords) ? product.keywords : []),
    ]
      .join(' ')
      .toLocaleLowerCase()

    return searchableText.includes(searchQuery)
  })

  const shownProducts = filtered.slice(0, visibleCount)

  useEffect(() => {
    if (loading || visibleCount >= filtered.length || !loadMoreSentinel.current) return undefined
    if (typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisibleCount((count) => Math.min(count + PAGE_SIZE, filtered.length))
      }
    }, { rootMargin: '500px 0px' })
    observer.observe(loadMoreSentinel.current)
    return () => observer.disconnect()
  }, [loading, visibleCount, filtered.length])

  const trustItems = [
    [Truck, 'trust.delivery'],
    [BadgeCheck, 'trust.quality'],
    [MessageCircle, 'trust.support'],
    [Landmark, 'trust.secure'],
  ]

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      <style>{`
        @keyframes pillPop {
          0% {
            transform: scale(0.94);
            opacity: 0.7;
          }

          60% {
            transform: scale(1.04);
            opacity: 1;
          }

          100% {
            transform: scale(1);
            opacity: 1;
          }
        }

        @keyframes cardFadeIn {
          from {
            opacity: 0;
            transform: translateY(10px) scale(0.99);
          }

          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        .animate-pill-active {
          animation: pillPop 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        .animate-card-in {
          animation: cardFadeIn 0.32s ease-out forwards;
        }
      `}</style>

      <section className="relative overflow-hidden bg-gradient-to-r from-gray-900 via-gray-800 to-black text-white rounded-3xl p-5 sm:p-10 mb-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-indigo-500/25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-amber-500/15 blur-3xl" />
        <div className="relative max-w-xl">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-white/10 px-3 py-1 rounded-full mb-3">
            <Sparkles className="w-4 h-4" />
            {t('hero.badge')}
          </span>

          <h1 className="text-2xl sm:text-4xl font-bold leading-tight">
            {t('hero.title')}
          </h1>

          <p className="text-gray-200 text-sm sm:text-base mt-2">
            {t('hero.subtitle')}
          </p>
        </div>

        {!isAdmin && (
          <button
            type="button"
            onClick={onGoToCustom}
            className="relative min-h-12 bg-white text-black font-semibold px-6 py-3 rounded-xl text-sm hover:bg-gray-100 active:scale-95 transition shrink-0 shadow-lg focus-visible:ring-2 ring-indigo-400"
          >
            {t('hero.cta')} →
          </button>
        )}
      </section>

      <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto pb-2">
        {trustItems.map(([Icon, key]) => (
          <div
            key={key}
            className="flex min-h-10 shrink-0 items-center gap-2 rounded-full border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700"
          >
            <Icon className="h-4 w-4 text-indigo-600" />
            {t(key)}
          </div>
        ))}
      </div>

      <div className="mb-5 space-y-3 rounded-2xl border border-gray-200 bg-white p-3 sm:p-4">
        {!loading && (
          <CustomerVisualCategoryFilter
            categories={categories}
            products={visibleProducts}
            mainCategory={selectedMainCategory}
            fitModels={selectedFitModels}
            neckStyle={selectedNeckStyle}
            onMainCategoryChange={(value) => {
              setSelectedMainCategory(value)
              setSelectedFitModels([])
              setVisibleCount(PAGE_SIZE)
            }}
            onFitModelsChange={(values) => {
              setSelectedFitModels(values)
              setVisibleCount(PAGE_SIZE)
            }}
            onNeckStyleChange={(value) => {
              setSelectedNeckStyle(value)
              setVisibleCount(PAGE_SIZE)
            }}
            audience={selectedAudience}
            onAudienceChange={(value) => {
              setSelectedAudience(value)
              setVisibleCount(PAGE_SIZE)
            }}
            searchTerm={searchTerm}
            onSearchChange={(value) => {
              setSearchTerm(value)
              setVisibleCount(PAGE_SIZE)
            }}
            t={t}
          />
        )}
        {loading && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" aria-hidden="true">
            {[1, 2, 3, 4].map((item) => <span key={item} className="h-20 animate-pulse rounded-2xl bg-gray-100" />)}
          </div>
        )}
        {!loading && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <p className="text-xs text-gray-600">{t('filter.count', { count: filtered.length })}</p>
          </div>
        )}
      </div>

      {loading ? (
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3"
          role="status"
          aria-label={t('gallery.loading')}
        >
          {Array.from({ length: 6 }, (_, number) => (
            <div key={number} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
              <div className="img-shimmer aspect-[4/3] sm:aspect-square" />
              <div className="space-y-2.5 p-3 sm:p-4">
                <div className="h-3.5 w-3/4 rounded bg-gray-100" />
                <div className="h-3.5 w-1/3 rounded bg-gray-100" />
                <div className="flex gap-1.5 pt-1">
                  {[1, 2, 3, 4].map((dot) => (
                    <div key={dot} className="h-7 w-7 rounded-full bg-gray-100" />
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : loadError && products.length === 0 ? (
        <div role="alert" className="rounded-2xl border border-dashed border-gray-200 bg-white px-4 py-14 text-center">
          <WifiOff className="mx-auto h-8 w-8 text-gray-400" aria-hidden="true" />
          <p className="mx-auto mt-3 max-w-xs text-sm text-gray-700">{t('gallery.loadError')}</p>
          <button
            type="button"
            onClick={() => {
              fetchGalleryData().catch((error) => {
                console.error('Could not load the gallery:', error)
                setLoadError(true)
                setLoading(false)
              })
            }}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-gray-900 px-5 text-sm font-semibold text-white hover:bg-gray-800 active:scale-95 focus-visible:ring-2 ring-indigo-500"
          >
            <RefreshCw className="h-4 w-4" />
            {t('gallery.retry')}
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-gray-200">
          <p className="text-gray-700 text-sm">
            {t('product.noResults')}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedMainCategory('All')
                setSelectedFitModels([])
                setSelectedNeckStyle('All')
                setSelectedAudience('All')
                setSearchTerm('')
                setVisibleCount(PAGE_SIZE)
              }}
              className="min-h-11 bg-gray-100 text-gray-900 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-gray-200 focus-visible:ring-2 ring-indigo-500"
            >
              {t('filter.reset')}
            </button>

            {!isAdmin && (
              <button
                type="button"
                onClick={onGoToCustom}
                className="min-h-11 bg-black text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-gray-800 focus-visible:ring-2 ring-indigo-500"
              >
                {t('product.createCustom')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            {shownProducts.map((product, productIndex) => {
              const productCategory = product.shirt_type || product.garment_category || 'Crew neck'
              const productGsm = Number(product.gsm) || 0
              const variantRows = sharedStockReady
                ? garmentStockVariants.filter((row) => row.category === productCategory && Number(row.gsm) === productGsm)
                : productStockVariants.filter((row) => String(row.product_id) === String(product.id))
              const colorStockRows = sharedStockReady ? [] : productColorStock.filter((row) => String(row.product_id) === String(product.id))
              const sourceRows = variantRows.length ? variantRows : colorStockRows
              const configuredColors = [...new Set(sourceRows.map((row) => String(row.color_option_id)))]
                .map((colorId) => {
                  const option = colorOptions.find((color) => String(color.id) === colorId)
                  const rows = sourceRows.filter((row) => String(row.color_option_id) === colorId)
                  const variantColorRows = variantRows.filter((row) => String(row.color_option_id) === colorId)
                  return {
                    ...option,
                    quantity: variantRows.length
                      ? variantColorRows.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0)
                      : Number(rows[0]?.quantity) || 0,
                    low_stock_threshold: variantRows.length
                      ? Math.min(...variantColorRows.map((row) => Number(row.low_stock_threshold) || 0))
                      : Number(rows[0]?.low_stock_threshold) || 0,
                  }
                })
                .filter((color) => color.id)
              const hasConfiguredStock = sharedStockReady || variantRows.length > 0 || colorStockRows.length > 0
              const productColors = hasConfiguredStock && configuredColors.length ? configuredColors : colorOptions
              const productSizes = product.available_sizes?.length ? product.available_sizes : ALL_SIZES

              const savedSelection = selections[product.id]
              const fallbackColor = productColors.find((color) => !('quantity' in color) || color.quantity > 0)?.name || productColors[0]?.name || 'Black'
              const savedColorHasStock = productColors.some((color) =>
                color.name === savedSelection?.color && (!('quantity' in color) || color.quantity > 0)
              )
              const selectedColorName = savedColorHasStock ? savedSelection.color : fallbackColor
              const selectedColor = productColors.find((color) => color.name === selectedColorName)
              const selectedColorId = selectedColor?.id
              const configuredSizes = ALL_SIZES.filter((size) => productSizes.includes(size) && variantRows.some((row) => String(row.color_option_id) === String(selectedColorId) && row.size === size))
              const availableSizes = variantRows.length || sharedStockReady
                ? configuredSizes.length ? configuredSizes : productSizes
                : productSizes
              const selection = {
                ...(savedSelection || {}),
                color: selectedColorName,
                size: availableSizes.includes(savedSelection?.size) ? savedSelection.size : availableSizes[0] || '',
                quantity: savedSelection?.quantity || 1,
              }
              const selectedVariantStock = variantRows.find((row) => String(row.color_option_id) === String(selectedColorId) && row.size === selection.size)
              const legacyColorStock = colorStockRows.find((row) => String(row.color_option_id) === String(selectedColorId))
              const selectedColorStock = variantRows.length || sharedStockReady
                ? Number(selectedVariantStock?.quantity) || 0
                : colorStockRows.length ? Number(legacyColorStock?.quantity) || 0 : 99
              const maxQuantity = Math.min(99, selectedColorStock || 99)
              const selectedQuantity = Math.max(1, Math.min(maxQuantity || 1, Number(selection.quantity) || 1))

              const calculatedPrice = getProductCalculatedPrice(product)
              const displayPrice = calculatedPrice.price
      const priceAvailable = Number(displayPrice) > 0
              const productImages = [
                { role: 'Main', url: product.image_url },
                ...productImageRows.filter((image) => String(image.product_id) === String(product.id)).map((image) => ({ role: image.role || 'Detail', url: image.image_url })),
                ...(Array.isArray(product.images) ? product.images.map((image, index) => typeof image === 'string' ? { role: `Detail ${index + 1}`, url: image } : { role: image.role || `Detail ${index + 1}`, url: image.url || image.image_url }) : []),
                ...(Array.isArray(product.image_urls) ? product.image_urls.map((url, index) => ({ role: `Detail ${index + 1}`, url })) : []),
              ].filter((item, index, list) => item.url && list.findIndex((other) => other.url === item.url) === index)

              return (
                <article
                  key={product.id}
                  className="animate-card-in bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition duration-300 flex flex-col"
                >
                  <div className="aspect-[4/3] bg-gray-100 relative overflow-hidden sm:aspect-square">
                    <button type="button" onClick={() => setImageViewer({ items: productImages, index: 0 })} aria-label={`View images for ${product.title}`} className="group h-full w-full cursor-zoom-in">
                      <SmartImage src={product.image_url} alt={product.title} priority={productIndex < 3} className="h-full w-full" imgClassName="group-hover:scale-105" />
                    </button>

                    {!isAdmin && <button type="button" onClick={() => void toggleWishlist(product)} aria-label={wishlistIds.includes(String(product.id)) ? `Remove ${product.title} from favorites` : `Add ${product.title} to favorites`} aria-pressed={wishlistIds.includes(String(product.id))} className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-gray-800 shadow-md transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 sm:right-3 sm:top-3 sm:h-10 sm:w-10">
                      <Heart className={`h-4 w-4 sm:h-5 sm:w-5 ${wishlistIds.includes(String(product.id)) ? 'fill-rose-600 text-rose-600' : ''}`} />
                    </button>}

                    <div className="absolute left-2 right-12 top-2 flex flex-wrap gap-1 sm:left-3 sm:right-auto sm:top-3 sm:gap-1.5">
                      <span className="rounded-full bg-black/80 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur sm:px-2.5 sm:py-1 sm:text-xs">
                        {tl('shirt', product.shirt_type || product.garment_category || 'Crew neck')}
                      </span>
                      {product.fit_model && <span className="rounded-full bg-[#c8102e]/90 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur sm:px-2.5 sm:py-1 sm:text-xs">
                        {t(`fitModel.${product.fit_model}`)}
                      </span>}
                      {product.garment_category && product.garment_category !== (product.shirt_type || '') && <span className="rounded-full bg-indigo-700/90 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur sm:px-2.5 sm:py-1 sm:text-xs">{product.garment_category}</span>}

                    </div>

                  </div>

                  <div className="flex flex-1 flex-col justify-between space-y-3 p-2 sm:space-y-4 sm:p-4">
                    <div>
                      <div className="flex flex-col items-start justify-between gap-1 sm:flex-row sm:gap-3">
                        <h3 className="break-words text-sm font-semibold text-gray-900 sm:text-base">
                          {product.title}
                        </h3>

                        <span className="whitespace-nowrap text-base font-bold text-gray-900 sm:text-lg">
                          {priceAvailable ? formatPrice(displayPrice) : t('product.priceOnRequest')}
                        </span>
                      </div>

                      {product.gsm && <p className="mt-1 text-[11px] font-medium text-gray-500">Fabric weight: {product.gsm} GSM</p>}

                      {calculatedPrice.source === 'pricing_rule' && (
                        <p className="mt-1 text-[11px] text-emerald-600 font-medium">
                          Central pricing
                        </p>
                      )}

                      <div className="mt-3 sm:mt-4">
                        <div className="mb-2 flex items-center gap-2 text-xs text-gray-700 sm:text-sm">
                          <span>{t('product.color')}</span>

                          <span className="font-semibold">
                            {tl('color', selection.color)}
                          </span>
                        </div>

                        <ColorSwatches
                          colors={productColors.map((color) => ({
                            ...color,
                          }))}
                          value={selection.color}
                          onChange={(color) =>
                            handleSelect(product.id, 'color', color)
                          }
                        />
                        {hasConfiguredStock && selectedColor && selectedColor.quantity <= selectedColor.low_stock_threshold && selectedColor.quantity > 0 && (
                          <p className="mt-1 text-[11px] font-medium text-amber-700">Low stock: {selectedColor.quantity} available in this colour</p>
                        )}
                      </div>

                      <div className="mt-3 sm:mt-4">
                        <label className="mb-2 block text-xs text-gray-700 sm:text-sm">
                          {t('product.size')}
                        </label>

                        <div className="flex gap-1 sm:gap-2">
                          {ALL_SIZES.map((size) => {
                            const available = availableSizes.includes(size)
                            const selected =
                              selection.size === size && available

                            return (
                              <button
                                key={size}
                                type="button"
                                disabled={!available}
                                aria-pressed={selected}
                                onClick={() =>
                                  handleSelect(
                                    product.id,
                                    'size',
                                    size
                                  )
                                }
                                className={`h-8 min-w-0 flex-1 rounded-md border text-xs font-semibold transition focus-visible:ring-2 ring-indigo-500 disabled:cursor-not-allowed sm:h-10 sm:min-w-10 sm:rounded-lg sm:text-sm ${
                                  !available
                                    ? 'border-gray-200 bg-gray-50 text-gray-400 line-through'
                                    : selected
                                      ? 'border-black bg-black text-white'
                                      : 'border-gray-300 text-gray-800 hover:bg-gray-50'
                                }`}
                              >
                                {size}
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-end gap-2 sm:mt-5">
                        <div className="inline-flex h-9 items-center rounded-full border border-gray-300 bg-white sm:h-10">
                          <button
                            type="button"
                            aria-label={`Decrease ${product.title} quantity`}
                            disabled={selectedQuantity <= 1}
                            onClick={() => handleSelect(product.id, 'quantity', selectedQuantity - 1)}
                            className="flex h-9 w-9 items-center justify-center rounded-l-full text-gray-700 hover:bg-gray-50 disabled:text-gray-300 sm:h-10 sm:w-10"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span aria-live="polite" className="min-w-6 text-center text-xs font-semibold text-gray-900 sm:min-w-8 sm:text-sm">{selectedQuantity}</span>
                          <button
                            type="button"
                            aria-label={`Increase ${product.title} quantity`}
                            disabled={selectedQuantity >= maxQuantity}
                            onClick={() => handleSelect(product.id, 'quantity', selectedQuantity + 1)}
                            className="flex h-9 w-9 items-center justify-center rounded-r-full text-gray-700 hover:bg-gray-50 disabled:text-gray-300 sm:h-10 sm:w-10"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAdd(product)}
                          aria-label={priceAvailable ? `Add ${product.title} to cart` : `Ask about the price of ${product.title}`}
                          title={priceAvailable ? t('product.add') : t('product.askForPrice')}
                          className="flex h-9 w-9 items-center justify-center gap-2 rounded-full bg-red-600 text-white shadow-sm transition hover:bg-red-700 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:bg-gray-300 sm:h-10 sm:w-auto sm:px-4"
                        >
                          <ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5" />
                          <span className="hidden text-sm font-semibold sm:inline">{priceAvailable ? t('product.add') : t('product.askForPrice')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>

          {shownProducts.length < filtered.length && (
            <div ref={loadMoreSentinel} className="mt-6 h-10" aria-hidden="true" />
          )}
        </>
      )}

      {imageViewer && imageViewer.items[imageViewer.index] && (
        <div role="dialog" aria-modal="true" aria-label="Product image viewer" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setImageViewer(null) }}>
          <button type="button" aria-label="Close image viewer" onClick={() => setImageViewer(null)} className="absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white"><X className="h-6 w-6" /></button>
          {imageViewer.items.length > 1 && <button type="button" aria-label="Previous image" onClick={() => setImageViewer((current) => ({ ...current, index: (current.index - 1 + current.items.length) % current.items.length }))} className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white"><ChevronLeft className="h-6 w-6" /></button>}
          <div className="flex max-h-full max-w-5xl flex-col items-center gap-3"><ViewerImage key={imageViewer.items[imageViewer.index].url} url={imageViewer.items[imageViewer.index].url} alt={`${imageViewer.items[imageViewer.index].role} product view`} /><p className="text-sm font-semibold text-white">{imageViewer.items[imageViewer.index].role} · {imageViewer.index + 1} of {imageViewer.items.length}</p></div>
          {imageViewer.items.length > 1 && <button type="button" aria-label="Next image" onClick={() => setImageViewer((current) => ({ ...current, index: (current.index + 1) % current.items.length }))} className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white"><ChevronRight className="h-6 w-6" /></button>}
        </div>
      )}

      {priceInquiryProduct && (
        <div role="dialog" aria-modal="true" aria-labelledby="price-inquiry-title" className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setPriceInquiryProduct(null) }}>
          <section className="relative w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
            <button type="button" aria-label={t('common.close')} onClick={() => setPriceInquiryProduct(null)} className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            <div className="flex items-center gap-3 pr-10">
              <SmartImage src={priceInquiryProduct.image_url} alt={priceInquiryProduct.title} priority className="h-16 w-16 shrink-0 rounded-xl" />
              <div>
                <h2 id="price-inquiry-title" className="text-lg font-bold text-gray-900">{t('product.priceInquiryTitle')}</h2>
                <p className="mt-1 text-sm font-medium text-gray-700">{priceInquiryProduct.title}</p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-gray-600">{t('product.priceInquiryBody')}</p>
            <p className="mt-3 rounded-xl bg-gray-50 px-3 py-2 text-center text-lg font-bold text-gray-900">{shopSettings.contactPhone}</p>
            <a href={`tel:${String(shopSettings.contactPhone || '').replace(/[^\d+]/g, '')}`} className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gray-900 px-4 font-semibold text-white hover:bg-gray-800"><Phone className="h-4 w-4" />{t('product.callForPrice')}</a>
          </section>
        </div>
      )}
    </div>
  )
}
