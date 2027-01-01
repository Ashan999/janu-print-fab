import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCart } from '../context/CartContext'
import { useLang } from '../i18n/LanguageContext'
import { useToast } from '../components/ToastContext'
import { useShopSettings } from '../lib/useShopSettings'
import ProductView, { ProductTile } from '../components/ProductView'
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
  Sparkles, ArrowUpRight, Upload, Truck, BadgeCheck, MessageCircle, Landmark,
  X, ChevronLeft, ChevronRight, Phone, RefreshCw, WifiOff,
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

  const openProduct = useCallback((product) => {
    const url = new URL(window.location.href)
    url.searchParams.set('product', product.id)
    window.history.pushState({ ...window.history.state, productView: true }, '', url)
    setQuickViewProduct(product)
  }, [])

  const closeProduct = useCallback(() => {
    if (window.history.state?.productView) {
      window.history.back()
    } else {
      const url = new URL(window.location.href)
      url.searchParams.delete('product')
      window.history.replaceState(window.history.state, '', url)
    }
    setQuickViewProduct(null)
  }, [])

  useEffect(() => {
    const showProductFromUrl = () => {
      const url = new URL(window.location.href)
      const productId = url.searchParams.get('product')
      const linkedProduct = products.find((product) =>
        String(product.id) === productId && product.is_active !== false
      )

      if (linkedProduct && !window.history.state?.productView) {
        const galleryUrl = new URL(url)
        galleryUrl.searchParams.delete('product')
        window.history.replaceState(window.history.state, '', galleryUrl)
        window.history.pushState({ ...window.history.state, productView: true }, '', url)
      }

      setImageViewer(null)
      setQuickViewProduct(linkedProduct || null)
    }

    if (products.length) showProductFromUrl()
    window.addEventListener('popstate', showProductFromUrl)
    return () => window.removeEventListener('popstate', showProductFromUrl)
  }, [products])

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
      if (event.key === 'Escape') closeProduct()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [quickViewProduct, closeProduct])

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

  const getProductImages = (p) => [
    { role: 'Main', url: p.image_url },
    ...productImageRows.filter((i) => String(i.product_id) === String(p.id)).map((i) => ({ role: i.role || 'Detail', url: i.image_url })),
    ...(Array.isArray(p.images) ? p.images : []).map((i) => (typeof i === 'string' ? { role: 'Detail', url: i } : { role: i.role || 'Detail', url: i.url || i.image_url })),
    ...(Array.isArray(p.image_urls) ? p.image_urls : []).map((url) => ({ role: 'Detail', url })),
  ].filter((x, n, list) => x.url && list.findIndex((o) => o.url === x.url) === n)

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
  const quickViewSelectionData = quickViewProduct
    ? getProductSelectionData(quickViewProduct)
    : null
  const quickViewPrice = quickViewProduct
    ? getProductCalculatedPrice(quickViewProduct)
    : null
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
    <div className="mx-auto w-full max-w-[1600px] px-3 py-3 sm:px-4 md:px-6 md:py-6 2xl:px-8">
      {productSlug && routeProduct && <article className="mb-5 grid gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:p-6">
        {routeProduct.image_url && <SmartImage src={routeProduct.image_url} alt={routeProduct.title} priority fit="contain" className="aspect-square w-full rounded-xl bg-gray-50" />}
        <div className="self-center"><nav aria-label="Breadcrumb" className="mb-3 text-sm text-gray-500"><a href="/" className="underline">Products</a> / {routeProduct.title}</nav><h1 className="text-2xl font-bold text-gray-950 sm:text-3xl">{routeProduct.title}</h1>
          {routeProduct.description && <p className="mt-3 whitespace-pre-line leading-7 text-gray-700">{routeProduct.description}</p>}
          <p className="mt-4 text-sm text-gray-600">Choose an available size and colour below to add this product to your cart.</p>
        </div>
      </article>}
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

      <section className="relative mb-2 flex min-h-[46px] items-center justify-between gap-1 overflow-hidden rounded-xl bg-[linear-gradient(120deg,#1e293b,#1d4ed8)] px-2.5 py-1.5 text-white shadow-sm shadow-slate-900/15 sm:mb-4 sm:rounded-2xl md:min-h-0 md:flex-row md:items-center md:gap-3 md:rounded-2xl md:p-4 lg:p-5">
          <div className="relative z-20 min-w-0 max-w-xl">
            <span className="mb-2 hidden items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-blue-100 md:inline-flex">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            {t('hero.badge')}
          </span>

          <HeroHeading className="block min-w-0 whitespace-normal break-words text-[11px] font-bold leading-tight text-white sm:text-sm md:text-[clamp(1.2rem,2.4vw,1.75rem)]">
            {t('hero.title')}
          </HeroHeading>

          <p className="mt-1.5 hidden text-sm font-medium text-blue-100 sm:block">
            {t('hero.subtitle')}
          </p>
        </div>

        {!isAdmin && (
          <button
            type="button"
            onClick={onGoToCustom}
            aria-label={t('hero.cta')}
            className="relative z-20 flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-white/30 bg-white/10 px-2 text-[10px] font-semibold text-white shadow-sm transition hover:bg-white/20 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-9 sm:px-2.5 sm:text-xs md:h-10 md:min-h-10 md:w-auto md:gap-1 md:rounded-lg md:border-0 md:bg-white md:px-4 md:py-2 md:text-xs md:text-indigo-800 md:shadow-lg md:hover:bg-blue-50"
          >
            <Upload className="h-3.5 w-3.5 shrink-0 md:hidden" aria-hidden="true" />
            <span className="whitespace-nowrap md:hidden">{t('hero.cta')}</span>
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
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 lg:gap-4 2xl:grid-cols-5"
          role="status"
          aria-label={t('gallery.loading')}
        >
          {Array.from({ length: 6 }, (_, number) => (
            <div key={number} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
              <div className="img-shimmer aspect-square" />
              <div className="space-y-2.5 p-2.5 sm:p-3">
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
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 lg:gap-4 2xl:grid-cols-5">
            {shownProducts.map((product, index) => {
              const price = getProductCalculatedPrice(product).price
              return (
                <ProductTile
                  key={product.id}
                  product={product}
                  priority={index < 3}
                  shareLabel={t('product.share')}
                  copiedLabel={t('product.linkCopied')}
                  t={t}
                  tl={tl}
                  priceLabel={Number(price) > 0 ? formatPrice(price) : t('product.priceOnRequest')}
                  colors={getProductSelectionData(product).productColors}
                  wishlisted={wishlistIds.includes(String(product.id))}
                  onWishlist={isAdmin ? null : () => void toggleWishlist(product)}
                  onOpen={() => openProduct(product)}
                />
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
        <ProductView
          key={quickViewProduct.id}
          product={quickViewProduct}
          images={getProductImages(quickViewProduct)}
          data={quickViewSelectionData}
          price={quickViewPrice.price}
          onSelect={handleSelect}
          onClose={closeProduct}
          onZoom={(index) => setImageViewer({ items: getProductImages(quickViewProduct), index })}
          onAdd={() => handleAdd(quickViewProduct)}
          onBuyNow={() => { setQuickViewProduct(null); setIsCartOpen(true) }}
          t={t}
          tl={tl}
        />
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
