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
  ShoppingCart, Sparkles, ArrowUpRight, Upload, Gift, Truck, BadgeCheck, MessageCircle, Landmark, Heart,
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
export default function PrintGallery({ onGoToCustom, onOpenAuth, user, isAdmin = false, productSlug = null }) {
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
  const [quickViewProduct, setQuickViewProduct] = useState(null)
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

  useEffect(() => {
    if (!quickViewProduct) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setQuickViewProduct(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [quickViewProduct])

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

  const getProductSelectionData = (product) => {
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

    return {
      productColors,
      hasConfiguredStock,
      selectedColor,
      availableSizes,
      selection,
      selectedQuantity,
      maxQuantity,
    }
  }

  const visibleProducts = products.filter((product) =>
    product.is_active !== false && product.is_published !== false
      && (!productSlug || product.slug === productSlug)
      && isProductVisibleInVisualCategories(product, categories)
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
  const quickViewSelectionData = quickViewProduct
    ? getProductSelectionData(quickViewProduct)
    : null
  const quickViewPrice = quickViewProduct
    ? getProductCalculatedPrice(quickViewProduct)
    : null
  const quickViewPriceAvailable = Number(quickViewPrice?.price) > 0
  const routeProduct = productSlug
    ? products.find((product) => product.slug === productSlug && product.is_active !== false && product.is_published !== false)
    : null
  const HeroHeading = productSlug ? 'p' : 'h1'

  useEffect(() => {
    if (!productSlug || loading || routeProduct) return
    document.title = 'Product unavailable | Janu Print Fab'
    const robots = document.querySelector('meta[name="robots"]')
    if (robots) robots.content = 'noindex, nofollow, noarchive'
    document.querySelector('link[rel="canonical"]')?.remove()
    const structuredData = document.querySelector('script[type="application/ld+json"]')
    if (structuredData?.textContent?.includes('"@type":"Product"')) structuredData.remove()
  }, [productSlug, loading, routeProduct])

  if (productSlug && !loading && !routeProduct) {
    return <main className="mx-auto max-w-3xl px-4 py-16 text-center"><h1 className="text-2xl font-bold">Product unavailable</h1><p className="mt-3 text-gray-600">This product page is no longer available.</p><a href="/" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-gray-900 px-4 text-white">Browse products</a></main>
  }

  return (
    <div className="mx-auto max-w-6xl px-3 py-3 sm:px-4 md:py-6">
      {productSlug && routeProduct && <article className="mb-5 grid gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:p-6">
        {routeProduct.image_url && <SmartImage src={routeProduct.image_url} alt={routeProduct.title} priority fit="contain" className="aspect-square w-full rounded-xl bg-gray-50" />}
        <div className="self-center"><nav aria-label="Breadcrumb" className="mb-3 text-sm text-gray-500"><a href="/" className="underline">Products</a> / {routeProduct.title}</nav><h1 className="text-2xl font-bold text-gray-950 sm:text-3xl">{routeProduct.title}</h1>
          {routeProduct.description && <p className="mt-3 whitespace-pre-line leading-7 text-gray-700">{routeProduct.description}</p>}
          <p className="mt-4 text-sm text-gray-600">Choose an available size and colour below to add this product to your cart.</p>
        </div>
      </article>}
      <style>{`
        @keyframes brand-gradient-shift {
          0%, 100% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
        }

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

        .hero-gradient {
            background-size: 300% 300%;
            animation: brand-gradient-shift 10s ease-in-out infinite;
        }

        .hero-copy-outline {
            text-shadow: 0 1px 2px rgb(20 83 45 / 75%), 0 0 7px rgb(20 83 45 / 50%);
        }

          .hero-led-string {
            position: absolute;
            z-index: 10;
            inset: 0 0 auto;
            height: 18px;
            pointer-events: none;
        }

          .hero-led-string::before {
            position: absolute;
            top: -8px;
            right: 0;
            left: 0;
            height: 17px;
            border-bottom: 1px solid rgb(255 249 196 / 65%);
            border-radius: 0 0 50% 50%;
            content: '';
          }

          .hero-led {
            position: absolute;
            top: 4px;
            width: 5px;
            height: 5px;
            border: 1px solid rgb(255 255 255 / 90%);
            border-radius: 50%;
            background: #fff7b2;
            box-shadow: 0 0 4px 1px rgb(255 247 178 / 85%), 0 0 9px 2px rgb(250 204 21 / 65%);
            animation: hero-led-twinkle 2.4s ease-in-out infinite;
          }

          .hero-led:last-child {
            transform: translateX(-100%);
          }

          @keyframes hero-led-twinkle {
            0%, 100% { opacity: 0.4; }
            35% {
              opacity: 1;
              box-shadow: 0 0 5px 2px rgb(255 247 178 / 100%), 0 0 13px 4px rgb(250 204 21 / 80%);
            }
            62% { opacity: 0.58; }
            82% { opacity: 0.98; }
          }
      `}</style>

      <section className="hero-gradient relative mb-2 flex min-h-[46px] items-center justify-between gap-1 overflow-hidden rounded-xl bg-[linear-gradient(115deg,#064e3b,#166534,#15803d,#ca8a04,#facc15,#166534)] px-2.5 py-1.5 text-white shadow-sm shadow-emerald-950/20 sm:mb-4 sm:rounded-2xl md:min-h-0 md:flex-row md:items-center md:gap-3 md:rounded-2xl md:p-4 lg:p-5">
          <div className="hero-led-string" aria-hidden="true">
            {[-0.2, -1.7, -0.8, -2.3, -1.1, -0.4, -2.6, -1.5, -0.6, -2.1, -1.3, -0.1, -2.4, -0.9, -1.9, -0.5, -2.8, -1.2].map((delay, index) => (
              <span
                key={index}
                className="hero-led"
                style={{ left: `${(index / 17) * 100}%`, animationDelay: `${delay}s` }}
              />
            ))}
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 hidden h-64 w-64 rounded-full bg-indigo-300/25 blur-3xl md:block" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-10 hidden h-56 w-56 rounded-full bg-blue-300/20 blur-3xl md:block" />
          <div className="relative z-20 min-w-0 max-w-xl">
            <span className="mb-2 hidden items-center gap-1.5 rounded-full bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-yellow-200 md:inline-flex">
            <Sparkles className="w-4 h-4" />
            {t('hero.badge')}
          </span>

          <HeroHeading className="hero-copy-outline hidden min-w-0 whitespace-normal break-words text-[clamp(1.2rem,2.4vw,1.75rem)] font-bold leading-tight text-white md:block">
            {t('hero.title')}
          </HeroHeading>
          <span className="hero-copy-outline flex items-center gap-1 text-[11px] font-bold leading-tight text-yellow-200 md:hidden">
            <Gift className="h-3.5 w-3.5 shrink-0 text-yellow-200" aria-hidden="true" />
            {t('seasonal.banner')}
          </span>

          <p className="hero-copy-outline mt-1.5 hidden text-sm font-medium text-yellow-100 sm:block">
            {t('hero.subtitle')}
          </p>
        </div>

        {!isAdmin && (
          <button
            type="button"
            onClick={onGoToCustom}
            aria-label={t('hero.cta')}
            className="relative z-20 flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-yellow-100/60 bg-emerald-950/40 px-2 text-[10px] font-semibold text-white shadow-sm transition hover:bg-emerald-950/60 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-9 sm:px-2.5 sm:text-xs md:h-10 md:min-h-10 md:w-auto md:gap-1 md:rounded-lg md:border-0 md:bg-white md:px-4 md:py-2 md:text-xs md:text-emerald-950 md:shadow-lg md:hover:bg-yellow-50"
          >
            <Upload className="h-3.5 w-3.5 shrink-0 md:hidden" aria-hidden="true" />
            <span className="whitespace-nowrap md:hidden">{t('seasonal.upload')}</span>
            <ArrowUpRight className="hidden h-4 w-4 md:block" aria-hidden="true" />
            <span className="hidden md:inline">{t('hero.cta')} →</span>
          </button>
        )}
      </section>

      <div className="no-scrollbar mb-3 hidden gap-2 overflow-x-auto pb-2 md:flex">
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

      <div className="mb-3 sm:mb-5 sm:space-y-3 sm:rounded-2xl sm:border sm:border-gray-200 sm:bg-white sm:p-3 md:p-4">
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
            countLabel={t('filter.count', { count: filtered.length })}
            t={t}
          />
        )}
        {loading && (
          <div className="h-10 w-24 animate-pulse rounded-xl bg-gray-100" aria-hidden="true">
          </div>
        )}
      </div>

      {loading ? (
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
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
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shownProducts.map((product, productIndex) => {
              const {
                productColors,
                hasConfiguredStock,
                selectedColor,
                availableSizes,
                selection,
                selectedQuantity,
                maxQuantity,
              } = getProductSelectionData(product)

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
                  className="holiday-product-card animate-card-in relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition duration-300 hover:shadow-lg hover:-translate-y-0.5 sm:rounded-2xl sm:border-gray-200"
                >
                  <div className="holiday-product-art relative aspect-[4/5] overflow-hidden bg-white sm:aspect-square sm:bg-gray-50">
                    <button type="button" onClick={() => setImageViewer({ items: productImages, index: 0 })} aria-label={`View images for ${product.title}`} className="group h-full w-full cursor-zoom-in">
                      <SmartImage src={product.image_url} alt={product.title} priority={productIndex < 3} fit="contain" className="h-full w-full bg-white" imgClassName="md:object-cover group-hover:scale-[1.02]" />
                    </button>

                    {!isAdmin && <button type="button" onClick={() => void toggleWishlist(product)} aria-label={wishlistIds.includes(String(product.id)) ? `Remove ${product.title} from favorites` : `Add ${product.title} to favorites`} aria-pressed={wishlistIds.includes(String(product.id))} className="absolute right-2 top-2 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-gray-800 shadow-md transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 sm:right-3 sm:top-3 sm:h-10 sm:w-10">
                      <Heart className={`h-4 w-4 sm:h-5 sm:w-5 ${wishlistIds.includes(String(product.id)) ? 'fill-rose-600 text-rose-600' : ''}`} />
                    </button>}

                    <div className="absolute left-2 right-12 top-2 hidden flex-wrap gap-1 sm:left-3 sm:right-auto sm:top-3 sm:flex sm:gap-1.5">
                      <span className="rounded-full bg-black/80 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur sm:px-2.5 sm:py-1 sm:text-xs">
                        {tl('shirt', product.shirt_type || product.garment_category || 'Crew neck')}
                      </span>
                      {product.fit_model && <span className="rounded-full bg-[#c8102e]/90 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur sm:px-2.5 sm:py-1 sm:text-xs">
                        {t(`fitModel.${product.fit_model}`)}
                      </span>}
                      {product.garment_category && product.garment_category !== (product.shirt_type || '') && <span className="rounded-full bg-indigo-700/90 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur sm:px-2.5 sm:py-1 sm:text-xs">{product.garment_category}</span>}

                    </div>

                  </div>

                  <div className="flex flex-1 flex-col justify-between space-y-2 p-2 sm:space-y-4 sm:p-4">
                    <div>
                      <div className="flex min-w-0 flex-col items-start justify-between gap-0.5 sm:flex-row sm:gap-3">
                        <h3 className="line-clamp-2 min-w-0 break-words text-xs font-semibold leading-snug text-gray-900 sm:text-base">
                          {product.slug ? <a href={`/products/${product.slug}/`} className="relative z-20 hover:underline">{product.title}</a> : product.title}
                        </h3>

                        <span className="whitespace-nowrap text-sm font-bold text-red-700 sm:text-lg">
                          {priceAvailable ? formatPrice(displayPrice) : t('product.priceOnRequest')}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center gap-1.5 sm:hidden" aria-hidden="true">
                        {productColors.slice(0, 4).map((color) => (
                          <span
                            key={color.id || color.name}
                            className="h-3.5 w-3.5 rounded-full border border-slate-300"
                            style={{ backgroundColor: color.hex_color }}
                          />
                        ))}
                        {productColors.length > 4 && (
                          <span className="text-[11px] text-slate-400">
                            +{productColors.length - 4}
                          </span>
                        )}
                      </div>

                      {product.gsm && <p className="mt-1 hidden text-[11px] font-medium text-gray-500 sm:block">Fabric weight: {product.gsm} GSM</p>}

                      {calculatedPrice.source === 'pricing_rule' && (
                        <p className="mt-1 hidden text-[11px] font-medium text-emerald-600 sm:block">
                          Central pricing
                        </p>
                      )}

                      <div className="mt-1.5 hidden sm:mt-4 sm:block">
                        <div className="mb-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-gray-700 sm:mb-2 sm:gap-2 sm:text-sm">
                          <span>{t('product.color')}</span>

                          <span className="truncate font-semibold">
                            {tl('color', selection.color)}
                          </span>
                        </div>

                        <div className="no-scrollbar -mx-1 overflow-x-auto px-1">
                          <ColorSwatches
                            colors={productColors.map((color) => ({
                              ...color,
                            }))}
                            value={selection.color}
                            onChange={(color) =>
                              handleSelect(product.id, 'color', color)
                            }
                            wrap={false}
                            compact
                          />
                        </div>
                        {hasConfiguredStock && selectedColor && selectedColor.quantity <= selectedColor.low_stock_threshold && selectedColor.quantity > 0 && (
                          <p className="mt-1 text-[11px] font-medium text-amber-700">Low stock: {selectedColor.quantity} available in this colour</p>
                        )}
                      </div>

                      <div className="mt-1 hidden sm:mt-4 sm:block">
                        <label className="mb-0.5 block text-[11px] text-gray-700 sm:mb-2 sm:text-sm">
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
                                className={`h-7 min-w-0 flex-1 rounded-md border text-[10px] font-semibold transition focus-visible:ring-2 ring-indigo-500 disabled:cursor-not-allowed sm:h-10 sm:min-w-10 sm:rounded-lg sm:text-sm ${
                                  !available
                                    ? 'border-gray-200 bg-gray-50 text-gray-400 line-through'
                                    : selected
                                      ? 'border-red-700 bg-red-700 text-white'
                                      : 'border-gray-300 text-gray-800 hover:bg-gray-50'
                                }`}
                              >
                                {size}
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      <div className="mt-1.5 hidden items-center justify-between gap-1.5 sm:mt-5 sm:flex sm:justify-end sm:gap-2">
                        <div className="inline-flex h-7 w-fit shrink-0 items-center rounded-full border border-gray-300 bg-white sm:h-10">
                          <button
                            type="button"
                            aria-label={`Decrease ${product.title} quantity`}
                            disabled={selectedQuantity <= 1}
                            onClick={() => handleSelect(product.id, 'quantity', selectedQuantity - 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-l-full text-gray-700 hover:bg-gray-50 disabled:text-gray-300 sm:h-10 sm:w-10"
                          >
                            <Minus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                          </button>
                          <span aria-live="polite" className="min-w-5 text-center text-[11px] font-semibold text-gray-900 sm:min-w-8 sm:text-sm">{selectedQuantity}</span>
                          <button
                            type="button"
                            aria-label={`Increase ${product.title} quantity`}
                            disabled={selectedQuantity >= maxQuantity}
                            onClick={() => handleSelect(product.id, 'quantity', selectedQuantity + 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-r-full text-gray-700 hover:bg-gray-50 disabled:text-gray-300 sm:h-10 sm:w-10"
                          >
                            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAdd(product)}
                          aria-label={priceAvailable ? `Add ${product.title} to cart` : `Ask about the price of ${product.title}`}
                          title={priceAvailable ? t('product.add') : t('product.askForPrice')}
                          className="flex h-7 min-w-0 flex-1 items-center justify-center gap-1 rounded-full bg-red-700 px-2 text-white shadow-sm transition hover:bg-red-800 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:bg-gray-300 sm:h-10 sm:w-auto sm:flex-none sm:gap-2 sm:rounded-full sm:bg-indigo-700 sm:px-4 sm:hover:bg-indigo-800"
                        >
                          <ShoppingCart className="h-3.5 w-3.5 shrink-0 sm:h-5 sm:w-5" />
                          <span className="truncate text-[10px] font-semibold sm:text-sm">{priceAvailable ? <><span className="sm:hidden">{t('product.addShort')}</span><span className="hidden sm:inline">{t('product.add')}</span></> : t('product.askForPrice')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickViewProduct(product)}
                    aria-label={`Choose size, colour and quantity for ${product.title}`}
                    className="absolute inset-0 z-10 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 sm:hidden"
                  />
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

      {quickViewProduct && quickViewSelectionData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-options-title"
          className="fixed inset-0 z-[75] flex items-end justify-center bg-black/55 sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setQuickViewProduct(null)
          }}
        >
          <section className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[85vh] sm:max-w-lg sm:rounded-2xl">
            <header className="flex shrink-0 items-center justify-between border-b border-gray-100 px-4 py-3 sm:px-5">
              <h2 id="product-options-title" className="text-base font-bold text-gray-900">
                {quickViewProduct.title}
              </h2>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={() => setQuickViewProduct(null)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const items = [
                      { role: 'Main', url: quickViewProduct.image_url },
                      ...productImageRows
                        .filter((image) => String(image.product_id) === String(quickViewProduct.id))
                        .map((image) => ({ role: image.role || 'Detail', url: image.image_url })),
                      ...(Array.isArray(quickViewProduct.images)
                        ? quickViewProduct.images.map((image, index) => typeof image === 'string'
                          ? { role: `Detail ${index + 1}`, url: image }
                          : { role: image.role || `Detail ${index + 1}`, url: image.url || image.image_url })
                        : []),
                      ...(Array.isArray(quickViewProduct.image_urls)
                        ? quickViewProduct.image_urls.map((url, index) => ({ role: `Detail ${index + 1}`, url }))
                        : []),
                    ].filter((item) => item.url)
                    setQuickViewProduct(null)
                    setImageViewer({ items, index: 0 })
                  }}
                  aria-label={`View image for ${quickViewProduct.title}`}
                  className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-gray-50"
                >
                  <SmartImage
                    src={quickViewProduct.image_url}
                    alt={quickViewProduct.title}
                    priority
                    className="h-full w-full"
                  />
                </button>
                <div>
                  <p className="text-sm font-semibold text-gray-900">{quickViewProduct.title}</p>
                  <p className="mt-1 text-lg font-bold text-red-700">
                    {quickViewPriceAvailable
                      ? formatPrice(quickViewPrice.price)
                      : t('product.priceOnRequest')}
                  </p>
                </div>
              </div>

              <div className="mt-5">
                <div className="mb-2 flex items-center gap-2 text-sm text-gray-700">
                  <span>{t('product.color')}</span>
                  <span className="font-semibold">
                    {tl('color', quickViewSelectionData.selection.color)}
                  </span>
                </div>
                <ColorSwatches
                  colors={quickViewSelectionData.productColors.map((color) => ({
                    ...color,
                    disabled: 'quantity' in color && color.quantity <= 0,
                  }))}
                  value={quickViewSelectionData.selection.color}
                  onChange={(color) => handleSelect(quickViewProduct.id, 'color', color)}
                />
                {quickViewSelectionData.hasConfiguredStock
                  && quickViewSelectionData.selectedColor
                  && quickViewSelectionData.selectedColor.quantity <= quickViewSelectionData.selectedColor.low_stock_threshold
                  && quickViewSelectionData.selectedColor.quantity > 0 && (
                    <p className="mt-1 text-xs font-medium text-amber-700">
                      Low stock: {quickViewSelectionData.selectedColor.quantity} available in this colour
                    </p>
                  )}
              </div>

              <div className="mt-5">
                <p className="mb-2 text-sm font-semibold text-gray-800">{t('product.size')}</p>
                <div className="flex gap-2">
                  {ALL_SIZES.map((size) => {
                    const available = quickViewSelectionData.availableSizes.includes(size)
                    const selected = quickViewSelectionData.selection.size === size && available
                    return (
                      <button
                        key={size}
                        type="button"
                        disabled={!available}
                        aria-pressed={selected}
                        onClick={() => handleSelect(quickViewProduct.id, 'size', size)}
                        className={`min-h-11 min-w-11 flex-1 rounded-lg border text-sm font-semibold transition focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed ${
                          !available
                            ? 'border-gray-200 bg-gray-50 text-gray-400 line-through'
                            : selected
                              ? 'border-red-700 bg-red-700 text-white'
                              : 'border-gray-300 text-gray-800 hover:bg-gray-50'
                        }`}
                      >
                        {size}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-800">{t('custom.quantity')}</p>
                <div className="inline-flex h-11 items-center rounded-full border border-gray-300">
                  <button
                    type="button"
                    aria-label={`Decrease ${quickViewProduct.title} quantity`}
                    disabled={quickViewSelectionData.selectedQuantity <= 1}
                    onClick={() => handleSelect(quickViewProduct.id, 'quantity', quickViewSelectionData.selectedQuantity - 1)}
                    className="flex h-11 w-11 items-center justify-center rounded-l-full text-gray-700 hover:bg-gray-50 disabled:text-gray-300"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span aria-live="polite" className="min-w-10 text-center text-sm font-semibold text-gray-900">
                    {quickViewSelectionData.selectedQuantity}
                  </span>
                  <button
                    type="button"
                    aria-label={`Increase ${quickViewProduct.title} quantity`}
                    disabled={quickViewSelectionData.selectedQuantity >= quickViewSelectionData.maxQuantity}
                    onClick={() => handleSelect(quickViewProduct.id, 'quantity', quickViewSelectionData.selectedQuantity + 1)}
                    className="flex h-11 w-11 items-center justify-center rounded-r-full text-gray-700 hover:bg-gray-50 disabled:text-gray-300"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            <footer className="shrink-0 border-t border-gray-100 bg-white px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:pb-4">
              <button
                type="button"
                onClick={() => {
                  handleAdd(quickViewProduct)
                  setQuickViewProduct(null)
                }}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-700 px-4 font-semibold text-white shadow-sm transition hover:bg-red-800 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
              >
                <ShoppingCart className="h-5 w-5" />
                {quickViewPriceAvailable ? t('product.add') : t('product.askForPrice')}
              </button>
            </footer>
          </section>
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
