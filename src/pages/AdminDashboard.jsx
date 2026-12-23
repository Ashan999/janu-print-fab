import { useEffect, useRef, useState } from 'react'
import { openPrivateFile, supabase } from '../lib/supabase'
import { uploadCatalogImage, saveImageAssetRecord } from '../lib/imageAssetStorage'
import { validateCatalogImage } from '../lib/imageProcessing'
import ProductOriginalBackups from '../components/admin/ProductOriginalBackups'
import BulkProductUploader from '../components/admin/BulkProductUploader'
import AdminVisualCategoryManager from '../components/categories/AdminVisualCategoryManager'
import PricingManager from './PricingManager'
import KeywordEditor from '../components/KeywordEditor'
import { normalizeKeywords } from '../lib/productKeywords'
import { getOrderItemDisplayTitle, getOrderItemPrintRequirements } from '../lib/orderPrintDetails'
import { useLang } from '../i18n/LanguageContext'
import {
  DEFAULT_MAIN_CATEGORY,
  getActiveFitModels,
  getActiveMainCategories,
  getActiveNeckStyles,
} from '../lib/visualCategoryRules'
import { SHOP } from '../config'
import { resolveProductSlugForWrite } from '../lib/productSlug'
import {
  Plus,
  Trash2,
  ExternalLink,
  Package,
  Image as ImageIcon,
  ShieldAlert,
  SlidersHorizontal,
  DollarSign,
  Clock3,
  Shirt,
  ShoppingBag,
  BarChart3,
  Search,
  Pencil,
  Phone,
  X,
  Download,
  Settings,
  Eye,
  Truck,
  Printer,
  UploadCloud,
  ImagePlus,
} from 'lucide-react'

const ALL_SIZES = ['S', 'M', 'L', 'XL', 'XXL']
const DEFAULT_SHIRT_TYPES = ['Crew neck', 'V-neck', 'Polo', 'Henley', 'Scoop neck', 'Boat neck', 'Off-shoulder']
const GARMENT_CATEGORIES = ['T-shirt', ...DEFAULT_SHIRT_TYPES.filter((item) => item !== 'Polo'), 'Polo', 'Frock', "Girls' high neck top", 'Undergarment']

// Stable product code generated from product UUID.
const getProductCode = (productId) => {
  const cleanId = String(productId || '')
    .replace(/[^a-z0-9]/gi, '')
    .toUpperCase()

  return cleanId
    ? `JPF-TS-${cleanId.slice(0, 6)}`
    : 'JPF-TS-NEW'
}

const ORDER_STATUSES = [
  'Pending Verification',
  'Payment Verified',
  'Printing',
  'Shipped',
  'Completed',
]

function getImageFileKey(file) {
  return `${file.name}:${file.size}:${file.lastModified}:${file.type}`
}

function SelectedImagePreview({ file, status, onRemove, onMakeMain, isMain, label, disabled }) {
  const [previewUrl, setPreviewUrl] = useState('')

  useEffect(() => {
    const url = URL.createObjectURL(file)
    const timer = window.setTimeout(() => setPreviewUrl(url), 0)
    return () => {
      window.clearTimeout(timer)
      URL.revokeObjectURL(url)
    }
  }, [file])

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      {previewUrl && <img src={previewUrl} alt={`Preview of ${file.name}`} className="aspect-square w-full bg-gray-100 object-cover" />}
      <div className="space-y-2 p-2.5">
        <p className="truncate text-xs font-semibold text-gray-800" title={file.name}>{file.name}</p>
        <p className="text-[11px] text-gray-500">{(file.size / (1024 * 1024)).toFixed(2)} MB · {label || (isMain ? 'Main image' : 'Additional image')}</p>
        {status && <p role={status.startsWith('Error:') ? 'alert' : 'status'} className={`text-[11px] ${status.startsWith('Error:') ? 'text-red-700' : 'text-indigo-700'}`}>{status}</p>}
        <div className="flex flex-wrap gap-2">
          {!isMain && onMakeMain && <button type="button" onClick={onMakeMain} disabled={disabled} className="min-h-8 rounded-lg border border-gray-300 px-2 text-[11px] font-semibold text-gray-700 disabled:opacity-50">Set as main</button>}
          <button type="button" onClick={onRemove} disabled={disabled} className="min-h-8 rounded-lg border border-red-200 px-2 text-[11px] font-semibold text-red-700 disabled:opacity-50">Remove</button>
        </div>
      </div>
    </div>
  )
}

function getOrderAnalytics(orders) {
  const validOrders = orders.filter(
    (order) =>
      !['cancelled', 'canceled'].includes(
        String(order.status || '').toLowerCase()
      )
  )

  const items = validOrders.flatMap((order) =>
    (Array.isArray(order.order_items)
      ? order.order_items
      : []
    ).map((item) => ({
      ...item,
      quantity: Math.max(0, Number(item.quantity) || 0),
    }))
  )

  const itemCountBy = (selector) => {
    const counts = new Map()

    items.forEach((item) => {
      const label = selector(item)

      if (label) {
        counts.set(
          label,
          (counts.get(label) || 0) + item.quantity
        )
      }
    })

    return [...counts.entries()].sort(
      (a, b) => b[1] - a[1]
    )
  }

  const sizeCounts = new Map(
    ALL_SIZES.map((size) => [size, 0])
  )

  items.forEach((item) => {
    const size = String(item.size || '').trim()

    if (size) {
      sizeCounts.set(
        size,
        (sizeCounts.get(size) || 0) + item.quantity
      )
    }
  })

  const customItems = items.filter(
    (item) =>
      (item.item_type || item.type) === 'custom'
  )

  const galleryItems = items.filter(
    (item) =>
      (item.item_type || item.type) === 'gallery'
  )

  const totalUnits = items.reduce(
    (sum, item) => sum + item.quantity,
    0
  )

  const totalRevenue = validOrders.reduce(
    (sum, order) => {
      const amount = Number(order.total_amount)

      return (
        sum +
        (Number.isFinite(amount) ? amount : 0)
      )
    },
    0
  )

  return {
    totalRevenue,
    totalOrders: validOrders.length,

    pendingOrders: validOrders.filter(
      (order) =>
        String(order.status || '').toLowerCase() ===
        'pending verification'
    ).length,

    customCount: customItems.reduce(
      (sum, item) => sum + item.quantity,
      0
    ),

    galleryCount: galleryItems.reduce(
      (sum, item) => sum + item.quantity,
      0
    ),

    totalUnits,

    sizes: [...sizeCounts.entries()].sort(
      (a, b) => b[1] - a[1]
    ),

    colors: itemCountBy(
      (item) =>
        String(item.color || '').trim()
    ),

    products: itemCountBy((item) => {
      if (
        (item.item_type || item.type) !== 'gallery'
      ) {
        return null
      }

      return (
        item.title ||
        item.product_title ||
        item.product_id ||
        'Untitled product'
      )
    }),

    positions: itemCountBy((item) => {
      if (
        (item.item_type || item.type) !== 'custom'
      ) {
        return null
      }

      return item.print_position
    }),

    hasOrders: validOrders.length > 0,
  }
}

function AnalyticsBarList({
  title,
  rows,
  total,
  emptyMessage,
}) {
  return (
    <section className="bg-white rounded-2xl border border-gray-200 p-5">
      <h3 className="font-semibold text-gray-900">
        {title}
      </h3>

      {rows.length === 0 ? (
        <p className="text-sm text-gray-500 mt-4">
          {emptyMessage}
        </p>
      ) : (
        <div className="space-y-4 mt-4">
          {rows.slice(0, 5).map(
            ([label, count]) => {
              const percentage =
                total > 0
                  ? (count / total) * 100
                  : 0

              return (
                <div key={label}>
                  <div className="flex items-center justify-between gap-3 text-sm mb-1.5">
                    <span className="text-gray-700 truncate">
                      {label}
                    </span>

                    <span className="text-gray-500 whitespace-nowrap">
                      {count} ·{' '}
                      {Math.round(percentage)}%
                    </span>
                  </div>

                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full"
                      style={{
                        width: `${percentage}%`,
                      }}
                    />
                  </div>
                </div>
              )
            }
          )}
        </div>
      )}
    </section>
  )
}

export default function AdminDashboard({
  isAdmin = false,
}) {
  const { t } = useLang()
  const [tab, setTab] = useState('dashboard')

  const [orders, setOrders] = useState([])
  const [products, setProducts] = useState([])
  const [productPrintConfigs, setProductPrintConfigs] = useState({})
  const [categories, setCategories] = useState([])
  const [colorOptions, setColorOptions] = useState([])
  const [colorSettingsError, setColorSettingsError] = useState('')
  const [garmentStockVariants, setGarmentStockVariants] = useState([])
  const [variantStockError, setVariantStockError] = useState('')
  const [colorDraftName, setColorDraftName] = useState('')
  const [colorDraftHex, setColorDraftHex] = useState('#111111')
  const [editingColorId, setEditingColorId] = useState(null)
  const [colorSaving, setColorSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [selectedOrderDetails, setSelectedOrderDetails] = useState(null)
  const [printOrder, setPrintOrder] = useState(null)
  const [shopSettings, setShopSettings] = useState({
    contact_phone: SHOP.whatsapp,
    whatsapp_number: SHOP.whatsapp,
    business_address: '',
    contact_email: '',
    delivery_fee: '0',
  })
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [deliverySaving, setDeliverySaving] = useState(false)

  // Order filters
  const [orderSearch, setOrderSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  // New Product Form States
  const [title, setTitle] = useState('')
  const [productSlug, setProductSlug] = useState('')
  const [productDescription, setProductDescription] = useState('')
  const [seoTitle, setSeoTitle] = useState('')
  const [seoDescription, setSeoDescription] = useState('')
  const [isProductPublished, setIsProductPublished] = useState(true)
  const [category, setCategory] = useState('Graphic')
  const [audience, setAudience] = useState('Male')
  const [mainCategory, setMainCategory] = useState(DEFAULT_MAIN_CATEGORY)
  const [fitModel, setFitModel] = useState('')
  const [shirtType, setShirtType] =
    useState('')
  const [price, setPrice] = useState('')
  const [keywords, setKeywords] = useState([])
  const [isProductActive, setIsProductActive] = useState(true)
  const [selectedSizes, setSelectedSizes] =
    useState(['S', 'M', 'L', 'XL', 'XXL'])

  const [imageFile, setImageFile] =
    useState(null)
  const [additionalImageFiles, setAdditionalImageFiles] = useState([])
  const [existingProductImages, setExistingProductImages] = useState([])
  const [editingProduct, setEditingProduct] = useState(null)
  const [existingImageUrl, setExistingImageUrl] = useState('')
  const [existingFrontArtworkUrl, setExistingFrontArtworkUrl] = useState(null)
  const [existingBackArtworkUrl, setExistingBackArtworkUrl] = useState(null)

  const [printType, setPrintType] =
    useState('single_side')
  const [frontPrintSize, setFrontPrintSize] =
    useState('A4')
  const [backPrintSize, setBackPrintSize] =
    useState('A4')
  const [frontArtworkFile, setFrontArtworkFile] =
    useState(null)
  const [backArtworkFile, setBackArtworkFile] =
    useState(null)

  const [uploading, setUploading] =
    useState(false)
  const [uploadedAssetsByFile, setUploadedAssetsByFile] = useState({})
  const [pendingProductId, setPendingProductId] = useState(null)
  const [productUploadMode, setProductUploadMode] = useState('single')
  const [bulkUploadRunning, setBulkUploadRunning] = useState(false)
  const [advancedProductSettingsOpen, setAdvancedProductSettingsOpen] = useState(false)
  const [isImageDropActive, setIsImageDropActive] = useState(false)
  const [imageSelectionErrors, setImageSelectionErrors] = useState([])
  const [imageUploadProgress, setImageUploadProgress] = useState({})
  const catalogImageInputRef = useRef(null)

  const [productSearch, setProductSearch] =
    useState('')
  const [shipmentDrafts, setShipmentDrafts] = useState({})
  const [stockCategory, setStockCategory] = useState('T-shirt')
  const [stockGsm, setStockGsm] = useState('')
  const [stockColorIds, setStockColorIds] = useState([])
  const [stockDrafts, setStockDrafts] = useState({})
  const [stockSaving, setStockSaving] = useState(false)

  useEffect(() => {
    if (!printOrder) return undefined
    const timer = window.setTimeout(() => window.print(), 200)
    const clearPrintOrder = () => setPrintOrder(null)
    window.addEventListener('afterprint', clearPrintOrder)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', clearPrintOrder)
    }
  }, [printOrder])

  useEffect(() => {
    const gsm = Number(stockGsm) || 0
    const rows = garmentStockVariants.filter((item) => item.category === stockCategory && Number(item.gsm) === gsm)
    const colorIds = [...new Set(rows.map((item) => String(item.color_option_id)))]
    setStockColorIds(colorIds)
    setStockDrafts(Object.fromEntries(colorIds.flatMap((colorId) => ALL_SIZES.map((size) => {
      const row = rows.find((item) => String(item.color_option_id) === colorId && item.size === size)
      const key = `${colorId}:${size}`
      return [key, { quantity: row?.quantity ?? 0, low_stock_threshold: row?.low_stock_threshold ?? 5 }]
    }))))
  }, [stockCategory, stockGsm, garmentStockVariants])

  useEffect(() => {
    if (isAdmin) {
      fetchAllData()
      void loadShopSettings()
    }
  }, [isAdmin])

  const loadShopSettings = async () => {
    const { data, error } = await supabase
      .from('shop_settings')
      .select('contact_phone, whatsapp_number, business_address, contact_email, delivery_fee')
      .eq('id', 'default')
      .maybeSingle()
    if (error) {
      console.error('Could not load shop contact settings:', error)
      return
    }
    setShopSettings({
      contact_phone: data?.contact_phone || data?.whatsapp_number || SHOP.whatsapp,
      whatsapp_number: data?.whatsapp_number || SHOP.whatsapp,
      business_address: data?.business_address || '',
      contact_email: data?.contact_email || '',
      delivery_fee: String(data?.delivery_fee ?? 0),
    })
  }

  const saveShopSettings = async (event) => {
    event.preventDefault()
    const contactPhone = String(shopSettings.contact_phone || '').trim()
    const whatsappNumber = String(shopSettings.whatsapp_number || '').trim()
    const businessAddress = String(shopSettings.business_address || '').trim()
    const contactEmail = String(shopSettings.contact_email || '').trim()
    if (!contactPhone || !/^[+\d][+\d\s()-]{6,19}$/.test(contactPhone)) {
      alert('Enter a valid customer contact phone number.')
      return
    }
    setSettingsSaving(true)
    const { error } = await supabase.from('shop_settings').upsert({
      id: 'default',
      contact_phone: contactPhone,
      whatsapp_number: whatsappNumber || contactPhone,
      business_address: businessAddress,
      contact_email: contactEmail,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' })
    setSettingsSaving(false)
    if (error) {
      alert(`Could not save shop settings: ${error.message}`)
      return
    }
    setShopSettings((current) => ({ ...current, contact_phone: contactPhone, whatsapp_number: whatsappNumber || contactPhone, business_address: businessAddress, contact_email: contactEmail }))
    window.dispatchEvent(new Event('jpf-shop-settings-updated'))
    alert('Shop contact settings saved.')
  }

  const saveDeliverySettings = async (event) => {
    event.preventDefault()
    const deliveryFee = Number(shopSettings.delivery_fee)
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
      alert('Enter a delivery charge of zero or more.')
      return
    }
    setDeliverySaving(true)
    const { error } = await supabase.from('shop_settings').upsert({
      id: 'default',
      delivery_fee: deliveryFee,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' })
    setDeliverySaving(false)
    if (error) {
      alert(`Could not save delivery charge: ${error.message}`)
      return
    }
    setShopSettings((current) => ({ ...current, delivery_fee: String(deliveryFee) }))
    window.dispatchEvent(new Event('jpf-shop-settings-updated'))
    alert('Delivery charge saved.')
  }

  const fetchAllData = async () => {
    setLoading(true)

    try {
      const {
        data: prodData,
        error: prodError,
      } = await supabase
        .from('products')
        .select('*')
        .order('created_at', {
          ascending: false,
        })

      if (prodError) {
        alert(
          'Failed to load products: ' +
            prodError.message
        )
      } else if (prodData) {
        setProducts(prodData)
      }

      const { data: catData, error: catError } =
        await supabase
          .from('category_settings')
          .select('*')
          .order('sort_order', {
            ascending: true,
          })

      if (catError) {
        console.error('Could not load category settings:', catError)
        alert(`Could not load Gallery Products categories: ${catError.message}`)
      } else if (catData) {
        setCategories(catData)

        const firstAud = catData.find(
          (c) => c.group_type === 'audience'
        )

        if (firstAud) {
          setAudience(firstAud.label)
        }

        const activeMains = getActiveMainCategories(catData)
        const selectedMain = activeMains.find((item) => item.label === mainCategory)
          || activeMains.find((item) => item.label === DEFAULT_MAIN_CATEGORY)
          || activeMains[0]
        if (!editingProduct && selectedMain) {
          setMainCategory(selectedMain.label)
          const fitModels = getActiveFitModels(catData, selectedMain.id)
          if (!fitModels.some((item) => item.label === fitModel)) setFitModel(fitModels[0]?.label || '')
          const neckStyles = getActiveNeckStyles(catData)
          if (!neckStyles.some((item) => item.label === shirtType)) {
            setShirtType(neckStyles[0]?.label || '')
          }
        }
      }
    } catch (error) {
      console.error('Could not load Gallery Products data:', error)
      alert(`Could not load Gallery Products data: ${error.message || String(error)}`)
      return
    } finally {
      setLoading(false)
    }

    const {
      data: ordData,
      error: ordError,
    } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .order('created_at', {
        ascending: false,
      })

    if (ordError) {
      alert(
        'Failed to load orders: ' +
          ordError.message
      )
    } else if (ordData) {
      setOrders(ordData)
    }

    const { data: printConfigData, error: printConfigError } = await supabase
      .from('product_print_configs')
      .select('product_id,front_enabled,back_enabled,front_print_size,back_print_size,front_artwork_url,back_artwork_url')
    if (printConfigError) {
      console.error('Could not load product print references:', printConfigError)
      setProductPrintConfigs({})
    } else {
      setProductPrintConfigs(Object.fromEntries((printConfigData || []).map((config) => [String(config.product_id), config])))
    }

    const { data: colorData, error: colorError } = await supabase
      .from('product_color_options')
      .select('id,name,hex_color,is_active,sort_order')
      .order('sort_order', { ascending: true })
    if (colorError) {
      console.error('Could not load product color options:', colorError)
      setColorOptions([])
      setColorSettingsError('Color settings are unavailable. Apply the product color options migration to enable them.')
    } else {
      setColorOptions(colorData || [])
      setColorSettingsError('')
    }

    const { data: garmentStockData, error: garmentStockError } = await supabase
      .from('garment_stock_variants')
      .select('category,gsm,size,color_option_id,quantity,low_stock_threshold,updated_at')
    if (garmentStockError) {
      console.error('Could not load category stock:', garmentStockError)
      setGarmentStockVariants([])
      setVariantStockError('Shared category stock is unavailable. Apply the garment stock migration to enable this screen.')
    } else {
      setGarmentStockVariants(garmentStockData || [])
      setVariantStockError('')
    }
  }

  const toggleFormSize = (size) => {
    setSelectedSizes((prev) =>
      prev.includes(size)
        ? prev.filter((s) => s !== size)
        : [...prev, size]
    )
  }

  const toggleStockColor = (colorId) => {
    const id = String(colorId)
    if (stockColorIds.includes(id)) {
      setStockColorIds((current) => current.filter((item) => item !== id))
      return
    }
    setStockDrafts((drafts) => ({
      ...drafts,
      ...Object.fromEntries(ALL_SIZES.map((size) => [`${id}:${size}`, { quantity: 0, low_stock_threshold: 5 }])),
    }))
    setStockColorIds((current) => current.includes(id) ? current : [...current, id])
  }

  const updateStockDraft = (colorId, size, field, value) => {
    const key = `${colorId}:${size}`
    setStockDrafts((current) => ({
      ...current,
      [key]: { ...(current[key] || { quantity: 0, low_stock_threshold: 5 }), [field]: value },
    }))
  }

  const saveStockInventory = async (event) => {
    event.preventDefault()
    if (!stockCategory.trim()) return alert('Choose a product category or style first.')
    if (!stockColorIds.length) return alert('Choose at least one colour for this category.')
    const gsm = stockGsm.trim() === '' ? 0 : Number(stockGsm)
    if (!Number.isInteger(gsm) || gsm < 0 || gsm > 1000) return alert('Enter GSM as a whole number between 1 and 1000, or leave it blank.')

    const rows = stockColorIds.flatMap((colorId) => ALL_SIZES.map((size) => {
      const draft = stockDrafts[`${colorId}:${size}`] || { quantity: 0, low_stock_threshold: 5 }
      return {
        category: stockCategory.trim(),
        gsm,
        size,
        color_option_id: colorId,
        quantity: Number(draft.quantity),
        low_stock_threshold: Number(draft.low_stock_threshold),
        updated_at: new Date().toISOString(),
      }
    }))
    if (rows.some((row) => !Number.isInteger(row.quantity) || row.quantity < 0 || !Number.isInteger(row.low_stock_threshold) || row.low_stock_threshold < 0)) {
      return alert('Stock quantities and alert levels must be whole numbers of zero or more.')
    }

    setStockSaving(true)
    try {
      const { error: saveError } = await supabase.from('garment_stock_variants').upsert(rows, { onConflict: 'category,gsm,size,color_option_id' })
      if (saveError) throw saveError

      const oldRows = garmentStockVariants.filter((item) => item.category === stockCategory.trim() && Number(item.gsm) === gsm)
      const removedColorIds = [...new Set(oldRows.filter((item) => !stockColorIds.includes(String(item.color_option_id))).map((item) => item.color_option_id))]
      if (removedColorIds.length) {
        const { error } = await supabase.from('garment_stock_variants').delete().eq('category', stockCategory.trim()).eq('gsm', gsm).in('color_option_id', removedColorIds)
        if (error) throw error
      }

      await fetchAllData()
      alert('Shared category stock saved. All designs in this category and GSM now use these quantities.')
    } catch (error) {
      alert(error.message || 'Stock could not be saved.')
    } finally {
      setStockSaving(false)
    }
  }

  const handleToggleProductSize = async (
    product,
    size
  ) => {
    const currentSizes =
      product.available_sizes ||
      ALL_SIZES

    const updatedSizes =
      currentSizes.includes(size)
        ? currentSizes.filter(
            (s) => s !== size
          )
        : [...currentSizes, size]

    setProducts((prev) =>
      prev.map((p) =>
        p.id === product.id
          ? {
              ...p,
              available_sizes:
                updatedSizes,
            }
          : p
      )
    )

    const { error } =
      await supabase
        .from('products')
        .update({
          available_sizes:
            updatedSizes,
        })
        .eq('id', product.id)

    if (error) {
      alert(
        'Size update error: ' +
          error.message
      )

      fetchAllData()
    }
  }

  const handleToggleCategorySetting =
    async (item) => {
      if (item.group_type === 'shirt_type' && item.is_active && categories.filter((categoryItem) => categoryItem.group_type === 'shirt_type' && categoryItem.is_active).length <= 1) {
        alert('Keep at least one product category available for customers.')
        return
      }
      const nextActive =
        !item.is_active

      setCategories((prev) =>
        prev.map((c) =>
          c.id === item.id
            ? {
                ...c,
                is_active:
                  nextActive,
              }
            : c
        )
      )

      const { error } =
        await supabase
          .from('category_settings')
          .update({
            is_active:
              nextActive,
          })
          .eq('id', item.id)

      if (error) {
        alert(
          'Category status update error: ' +
            error.message
        )

        fetchAllData()
      }
    }

  const resetColorEditor = () => {
    setEditingColorId(null)
    setColorDraftName('')
    setColorDraftHex('#111111')
  }

  const handleSaveColorOption = async (event) => {
    event.preventDefault()
    const name = colorDraftName.trim()
    if (!name || !/^#[0-9a-f]{6}$/i.test(colorDraftHex)) {
      alert('Enter a color name and a valid 6-digit hex color.')
      return
    }
    if (colorOptions.some((color) => color.name.toLocaleLowerCase() === name.toLocaleLowerCase() && color.id !== editingColorId)) {
      alert('A color with this name already exists.')
      return
    }

    setColorSaving(true)
    const request = editingColorId
      ? supabase.from('product_color_options').update({ name, hex_color: colorDraftHex, updated_at: new Date().toISOString() }).eq('id', editingColorId).select('id,name,hex_color,is_active,sort_order').single()
      : supabase.from('product_color_options').insert({
          name,
          hex_color: colorDraftHex,
          is_active: true,
          sort_order: colorOptions.length ? Math.max(...colorOptions.map((color) => color.sort_order)) + 1 : 0,
        }).select('id,name,hex_color,is_active,sort_order').single()
    const { data, error } = await request
    setColorSaving(false)
    if (error) {
      alert(`Could not save color: ${error.message}`)
      return
    }

    setColorOptions((current) => {
      const next = editingColorId
        ? current.map((color) => color.id === editingColorId ? data : color)
        : [...current, data]
      return next.sort((a, b) => a.sort_order - b.sort_order)
    })
    resetColorEditor()
  }

  const handleToggleColorOption = async (item) => {
    if (item.is_active && colorOptions.filter((color) => color.is_active).length <= 1) {
      alert('Keep at least one color available for customers.')
      return
    }
    const nextActive = !item.is_active
    const { error } = await supabase
      .from('product_color_options')
      .update({ is_active: nextActive, updated_at: new Date().toISOString() })
      .eq('id', item.id)
    if (error) {
      alert(`Could not update color availability: ${error.message}`)
      return
    }
    setColorOptions((current) => current.map((color) => color.id === item.id ? { ...color, is_active: nextActive } : color))
  }

  const handleMoveColorOption = async (item, direction) => {
    const currentIndex = colorOptions.findIndex((color) => color.id === item.id)
    const targetIndex = currentIndex + direction
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= colorOptions.length) return

    const currentItem = colorOptions[currentIndex]
    const targetItem = colorOptions[targetIndex]
    const { error } = await Promise.all([
      supabase.from('product_color_options').update({ sort_order: targetItem.sort_order, updated_at: new Date().toISOString() }).eq('id', currentItem.id),
      supabase.from('product_color_options').update({ sort_order: currentItem.sort_order, updated_at: new Date().toISOString() }).eq('id', targetItem.id),
    ]).then((results) => ({ error: results.find((result) => result.error)?.error }))
    if (error) {
      alert(`Could not reorder colors: ${error.message}`)
      void fetchAllData()
      return
    }

    setColorOptions((current) => {
      const next = [...current]
      next[currentIndex] = { ...currentItem, sort_order: targetItem.sort_order }
      next[targetIndex] = { ...targetItem, sort_order: currentItem.sort_order }
      return next.sort((a, b) => a.sort_order - b.sort_order)
    })
  }

  const getSelectedImageFiles = () => [
    imageFile,
    ...additionalImageFiles,
    frontArtworkFile,
    backArtworkFile,
  ].filter(Boolean)

  const selectCatalogImages = (fileList) => {
    if (uploading) return
    const accepted = []
    const errors = []
    const selectedKeys = new Set(getSelectedImageFiles().map(getImageFileKey))

    for (const file of Array.from(fileList || [])) {
      const validationError = validateCatalogImage(file)
      if (validationError) {
        errors.push(`${file.name}: ${validationError}`)
      } else if (selectedKeys.has(getImageFileKey(file))) {
        errors.push(`${file.name}: This image is already selected.`)
      } else {
        selectedKeys.add(getImageFileKey(file))
        accepted.push(file)
      }
    }

    setImageSelectionErrors(errors)
    if (!accepted.length) return

    const [mainCandidate, ...additionalCandidates] = accepted
    const useMainCandidate = !imageFile && !existingImageUrl
    if (useMainCandidate) setImageFile(mainCandidate)
    setAdditionalImageFiles((current) => [
      ...current,
      ...(useMainCandidate ? additionalCandidates : accepted),
    ])
    setImageUploadProgress((current) => {
      const next = { ...current }
      for (const file of accepted) delete next[getImageFileKey(file)]
      return next
    })
  }

  const selectArtworkFile = (file, side) => {
    if (!file || uploading) return
    const validationError = validateCatalogImage(file)
    if (validationError) {
      setImageSelectionErrors([`${file.name}: ${validationError}`])
      return
    }

    const currentSideFile = side === 'front' ? frontArtworkFile : backArtworkFile
    const otherSideFile = side === 'front' ? backArtworkFile : frontArtworkFile
    const duplicate = getSelectedImageFiles().some((selectedFile) => (
      selectedFile !== currentSideFile && getImageFileKey(selectedFile) === getImageFileKey(file)
    ))
    if (duplicate || (otherSideFile && getImageFileKey(otherSideFile) === getImageFileKey(file))) {
      setImageSelectionErrors([`${file.name}: This image is already selected for another product image.`])
      return
    }

    setImageSelectionErrors([])
    if (side === 'front') setFrontArtworkFile(file)
    else setBackArtworkFile(file)
    setImageUploadProgress((current) => {
      const next = { ...current }
      if (currentSideFile) delete next[getImageFileKey(currentSideFile)]
      delete next[getImageFileKey(file)]
      return next
    })
  }

  const removeSelectedImage = (file) => {
    const fileKey = getImageFileKey(file)
    if (imageFile && getImageFileKey(imageFile) === fileKey) setImageFile(null)
    setAdditionalImageFiles((current) => current.filter((item) => getImageFileKey(item) !== fileKey))
    if (frontArtworkFile && getImageFileKey(frontArtworkFile) === fileKey) setFrontArtworkFile(null)
    if (backArtworkFile && getImageFileKey(backArtworkFile) === fileKey) setBackArtworkFile(null)
    setImageUploadProgress((current) => {
      const next = { ...current }
      delete next[fileKey]
      return next
    })
    setImageSelectionErrors([])
  }

  const makeSelectedImageMain = (file) => {
    setAdditionalImageFiles((current) => current.filter((item) => getImageFileKey(item) !== getImageFileKey(file)))
    setImageFile(file)
    setImageUploadProgress((current) => {
      const next = { ...current }
      delete next[getImageFileKey(file)]
      return next
    })
  }

  const resetImageSelection = () => {
    setImageFile(null)
    setAdditionalImageFiles([])
    setFrontArtworkFile(null)
    setBackArtworkFile(null)
    setImageSelectionErrors([])
    setImageUploadProgress({})
  }

  const resetProductForm = () => {
    setPendingProductId(null)
    setEditingProduct(null)
    setTitle('')
    setProductSlug('')
    setProductDescription('')
    setSeoTitle('')
    setSeoDescription('')
    setIsProductPublished(true)
    setCategory('Graphic')
    setAudience('Male')
    const defaultMain = getActiveMainCategories(categories).find((item) => item.label === DEFAULT_MAIN_CATEGORY)
    setMainCategory(defaultMain?.label || DEFAULT_MAIN_CATEGORY)
    setFitModel(defaultMain ? getActiveFitModels(categories, defaultMain.id)[0]?.label || '' : '')
    setShirtType(
      getActiveNeckStyles(categories).find((item) => item.label === 'Crew neck')?.label
      || getActiveNeckStyles(categories)[0]?.label
      || ''
    )
    setPrice('')
    setKeywords([])
    setIsProductActive(true)
    setSelectedSizes(['S', 'M', 'L', 'XL', 'XXL'])
    resetImageSelection()
    setUploadedAssetsByFile({})
    setExistingProductImages([])
    setExistingImageUrl('')
    setExistingFrontArtworkUrl(null)
    setExistingBackArtworkUrl(null)
    setPrintType('single_side')
    setFrontPrintSize('A4')
    setBackPrintSize('A4')
  }

  const handleEditProduct = async (product) => {
    setUploadedAssetsByFile({})
    setPendingProductId(null)
    setProductUploadMode('single')
    setEditingProduct(product)
    setTitle(product.title || '')
    setProductSlug(product.slug || '')
    setProductDescription(product.description || '')
    setSeoTitle(product.seo_title || '')
    setSeoDescription(product.seo_description || '')
    setIsProductPublished(product.is_published !== false)
    setCategory(product.category || 'Graphic')
    setAudience(product.audience || 'Male')
    setMainCategory(product.main_category || DEFAULT_MAIN_CATEGORY)
    setFitModel(product.fit_model || '')
    setShirtType(product.shirt_type || product.garment_category || 'Crew neck')
    setPrice(product.price ?? '')
    setKeywords(Array.isArray(product.keywords) ? product.keywords : [])
    setIsProductActive(product.is_active !== false)
    setSelectedSizes(product.available_sizes || ALL_SIZES)
    resetImageSelection()
    setExistingImageUrl(product.image_url || '')
    const [configResult, imageResult] = await Promise.all([
      supabase.from('product_print_configs').select('*').eq('product_id', product.id).maybeSingle(),
      supabase.from('product_images').select('id,image_url,role,sort_order').eq('product_id', product.id).order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
    ])
    const { data, error } = configResult
    if (error) {
      alert(`Could not load the print configuration: ${error.message}`)
      return
    }
    if (imageResult.error) {
      alert(`Could not load the product images: ${imageResult.error.message}`)
      return
    }
    setExistingProductImages(imageResult.data || [])
    setPrintType(data?.print_type || 'single_side')
    setFrontPrintSize(data?.front_print_size || 'A4')
    setBackPrintSize(data?.back_print_size || 'A4')
    setExistingFrontArtworkUrl(data?.front_artwork_url || null)
    setExistingBackArtworkUrl(data?.back_artwork_url || null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleDeleteProductImage = async (image) => {
    if (!window.confirm('Remove this detail image from the product?')) return
    const marker = '/object/public/gallery-images/'
    const markerIndex = image.image_url?.indexOf(marker) ?? -1
    if (markerIndex >= 0) {
      const filePath = decodeURIComponent(image.image_url.slice(markerIndex + marker.length))
      const { error: fileError } = await supabase.storage.from('gallery-images').remove([filePath])
      if (fileError) return alert(`Could not remove the image file: ${fileError.message}`)
    }
    const { error } = await supabase.from('product_images').delete().eq('id', image.id)
    if (error) return alert(`Could not remove the product image: ${error.message}`)
    setExistingProductImages((current) => current.filter((item) => item.id !== image.id))
  }

  const handleAddProduct = async (event) => {
    event.preventDefault()
    if (productUploadMode === 'bulk') return
    const fitModelIsActive = fitModelOptions.includes(fitModel)
    const keepExistingFitModel = Boolean(editingProduct && fitModel && fitModel === editingProduct.fit_model)
    if (!mainCategoryOptions.some((item) => item.label === mainCategory) ||
      (!fitModelIsActive && !keepExistingFitModel) ||
      (!editingProduct && !neckStyleOptions.includes(shirtType))) {
      return alert('Choose an active clothing category, fit/model, and neck style before saving the product.')
    }
    if (!title.trim() || price === '' || Number(price) < 0 || (!editingProduct && !imageFile)) {
      return alert('Enter a title, a valid non-negative price, and a main product photo.')
    }
    if (!selectedSizes.length) return alert('Select at least one available size.')
    for (const file of [imageFile, ...additionalImageFiles, frontArtworkFile, backArtworkFile].filter(Boolean)) {
      const validationError = validateCatalogImage(file)
      if (validationError) return alert(validationError)
    }

    setUploading(true)
    const uploadedAssets = []
    try {
      const uploadImage = async (file, role = 'detail', sortOrder = 0) => {
        if (!file) return null
        const fileKey = getImageFileKey(file)
        const cachedAsset = uploadedAssetsByFile[fileKey]
        if (cachedAsset) {
          const reusableAsset = { ...cachedAsset, role, sortOrder }
          uploadedAssets.push(reusableAsset)
          setImageUploadProgress((current) => ({ ...current, [fileKey]: 'Reusing uploaded image; saving product…' }))
          return reusableAsset.publicUrl
        }

        setImageUploadProgress((current) => ({ ...current, [fileKey]: 'Converting and uploading…' }))
        try {
          const asset = await uploadCatalogImage(supabase, file, { folder: 'products' })
          const reusableAsset = { ...asset, role, sortOrder, fileKey, backupRecordSaved: false }
          uploadedAssets.push(reusableAsset)
          setUploadedAssetsByFile((current) => ({ ...current, [fileKey]: reusableAsset }))
          setImageUploadProgress((current) => ({ ...current, [fileKey]: 'Uploaded; saving product…' }))
          return asset.publicUrl
        } catch (error) {
          setImageUploadProgress((current) => ({ ...current, [fileKey]: `Error: ${error.message || 'Image upload failed.'}` }))
          throw error
        }
      }
      const mainImageUrl = await uploadImage(imageFile, 'main') || existingImageUrl
      const stableProductSlug = resolveProductSlugForWrite({
        requestedSlug: productSlug,
        existingSlug: editingProduct?.slug || (pendingProductId ? productSlug : ''),
      })
      const payload = {
        title: title.trim(),
        slug: stableProductSlug,
        description: productDescription.trim(),
        seo_title: seoTitle.trim(),
        seo_description: seoDescription.trim(),
        is_published: isProductPublished,
        category,
        audience,
        main_category: mainCategory || DEFAULT_MAIN_CATEGORY,
        fit_model: fitModel || null,
        age_group: editingProduct?.age_group || 'Adults (20+ yrs)',
        shirt_type: shirtType,
        price: Number(price),
        image_url: mainImageUrl,
        available_sizes: selectedSizes,
        keywords,
        is_active: isProductActive,
      }
      const productRequest = editingProduct
        ? supabase.from('products').update(payload).eq('id', editingProduct.id).select('id,slug').single()
        : pendingProductId
          ? supabase.from('products').update(payload).eq('id', pendingProductId).select('id,slug').single()
          : supabase.from('products').insert(payload).select('id,slug').single()
      const { data: savedProduct, error: productError } = await productRequest
      if (productError) throw productError
      if (!editingProduct) {
        setPendingProductId(savedProduct.id)
        setProductSlug(savedProduct.slug || stableProductSlug)
      }


      const uploadArtwork = async (file, existingUrl, role) => await uploadImage(file, role) || existingUrl || null
      const frontArtworkUrl = await uploadArtwork(frontArtworkFile, existingFrontArtworkUrl, 'front')
      const backArtworkUrl = printType === 'double_side' ? await uploadArtwork(backArtworkFile, existingBackArtworkUrl, 'back') : null
      const configPayload = {
        product_id: savedProduct.id,
        print_type: printType,
        front_enabled: true,
        back_enabled: printType === 'double_side',
        front_print_size: frontPrintSize,
        back_print_size: printType === 'double_side' ? backPrintSize : null,
        front_artwork_url: frontArtworkUrl,
        back_artwork_url: backArtworkUrl,
        is_active: true,
      }
      const { data: existingConfig, error: configLookupError } = await supabase.from('product_print_configs').select('id').eq('product_id', savedProduct.id).maybeSingle()
      if (configLookupError) throw configLookupError
      const configRequest = existingConfig
        ? supabase.from('product_print_configs').update(configPayload).eq('id', existingConfig.id)
        : supabase.from('product_print_configs').insert(configPayload)
      const { error: configError } = await configRequest
      if (configError) throw configError

      for (const [index, file] of additionalImageFiles.entries()) {
        const imageUrl = await uploadImage(file, 'detail', existingProductImages.length + index)
        const { error } = await supabase.from('product_images').insert({
          product_id: savedProduct.id,
          image_url: imageUrl,
          role: 'detail',
          sort_order: existingProductImages.length + index,
        })
        if (error) throw error
      }

      try {
        for (const asset of uploadedAssets) {
          if (asset.backupRecordSaved || uploadedAssetsByFile[asset.fileKey]?.backupRecordSaved) {
            setImageUploadProgress((current) => ({ ...current, [asset.fileKey]: 'Backup already saved; reusing image.' }))
            continue
          }
          setImageUploadProgress((current) => ({ ...current, [asset.fileKey]: 'Saving backup record…' }))
          await saveImageAssetRecord(supabase, asset, {
            productId: savedProduct.id,
            role: asset.role,
            sortOrder: asset.sortOrder,
          })
          setUploadedAssetsByFile((current) => ({
            ...current,
            [asset.fileKey]: { ...asset, backupRecordSaved: true },
          }))
          setImageUploadProgress((current) => ({ ...current, [asset.fileKey]: 'Complete' }))
        }
      } catch (backupError) {
        setImageUploadProgress((current) => ({
          ...current,
          ...Object.fromEntries(uploadedAssets.map((asset) => [
            asset.fileKey,
            'Error: Backup record failed; uploaded files were retained.',
          ])),
        }))
        console.error('Product image backup metadata could not be saved; uploaded files were retained.', {
          productId: savedProduct.id,
          assets: uploadedAssets.map(({ assetId, originalPath, publicPath, thumbnailPath }) => ({
            assetId,
            originalPath,
            publicPath,
            thumbnailPath,
          })),
          error: backupError,
        })
        throw new Error(`The product and image files were saved, but original-backup metadata could not be saved. Uploaded files were kept for recovery. ${backupError.message || ''}`.trim())
      }

      resetProductForm()
      await fetchAllData()
      alert(editingProduct ? 'Product updated.' : 'T-shirt added to the gallery!')
    } catch (error) {
      console.error('Could not complete product save:', error)
      if (uploadedAssets.length) {
        setImageUploadProgress((current) => ({
          ...current,
          ...Object.fromEntries(uploadedAssets
            .filter((asset) => current[asset.fileKey] !== 'Complete')
            .map((asset) => [asset.fileKey, 'Uploaded; product save needs attention. Files were retained.'])),
        }))
      }
      const recoveryNotice = uploadedAssets.length
        ? ' Uploaded image files were retained in storage for recovery.'
        : ''
      alert(`${error.message || 'The product could not be saved.'}${recoveryNotice}`)
    } finally {
      setUploading(false)
    }
  }

  const handleDeleteProduct =
    async (id) => {
      if (
        !confirm(
          'Delete this T-shirt from gallery?'
        )
      ) {
        return
      }

      const { error } =
        await supabase
          .from('products')
          .delete()
          .eq('id', id)

      if (error) {
        alert(
          'Delete failed: ' +
            error.message
        )

        return
      }

      fetchAllData()
    }

  const handleStatusChange =
    async (
      orderId,
      newStatus
    ) => {
      const { error } =
        await supabase
          .from('orders')
        .update({
          status: newStatus,
          ...(newStatus === 'Printing' ? { shipping_status: 'preparing' } : {}),
          ...(newStatus === 'Shipped' ? { shipping_status: 'shipped' } : {}),
          ...(newStatus === 'Completed' ? { shipping_status: 'delivered' } : {}),
        })
          .eq(
            'id',
            orderId
          )

      if (error) {
        alert(
          'Status update failed: ' +
            error.message
        )

        return
      }

      fetchAllData()
    }

  const handlePaymentReview = async (order, decision) => {
    const note = decision === 'rejected'
      ? window.prompt('Add a short reason for rejecting this receipt:')
      : null
    if (decision === 'rejected' && !note?.trim()) return
    const { error } = await supabase.rpc('jpf_admin_review_payment', {
      p_order_id: order.id,
      p_decision: decision,
      p_note: note,
    })
    if (error) {
      alert(`Payment review failed: ${error.message}`)
      return
    }
    fetchAllData()
  }

  const handleCashOnDeliveryPaid = async (order) => {
    const { error } = await supabase.rpc('jpf_admin_mark_cod_paid', {
      p_order_id: order.id,
    })
    if (error) {
      alert(`Could not confirm cash payment: ${error.message}`)
      return
    }
    fetchAllData()
  }

  const downloadCustomerDesign = async (pathOrUrl) => {
    const marker = '/object/public/customer-designs/'
    const markerIndex = String(pathOrUrl || '').indexOf(marker)
    const storagePath = markerIndex >= 0
      ? decodeURIComponent(String(pathOrUrl).slice(markerIndex + marker.length))
      : pathOrUrl
    const { data, error } = await supabase.storage.from('customer-designs').download(storagePath)
    if (error || !data) {
      console.error('Could not download customer design:', error)
      await openPrivateFile('customer-designs', pathOrUrl, () => alert('Could not open the customer design.'))
      return
    }
    const objectUrl = URL.createObjectURL(data)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = decodeURIComponent(String(storagePath).split('/').pop() || 'customer-design')
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }

  const updateShipmentDraft = (orderId, field, value) => {
    setShipmentDrafts((current) => ({
      ...current,
      [orderId]: { ...current[orderId], [field]: value },
    }))
  }

  const saveShipment = async (order) => {
    const draft = shipmentDrafts[order.id] || {}
    const trackingUrl = String(draft.tracking_url ?? order.tracking_url ?? '').trim()
    if (trackingUrl && !/^https?:\/\//i.test(trackingUrl)) {
      alert('Enter a valid tracking URL that starts with https://')
      return
    }
    const { error } = await supabase.from('orders').update({
      courier_name: String(draft.courier_name ?? order.courier_name ?? '').trim() || null,
      tracking_number: String(draft.tracking_number ?? order.tracking_number ?? '').trim() || null,
      tracking_url: trackingUrl || null,
    }).eq('id', order.id)
    if (error) alert(`Could not save shipment details: ${error.message}`)
    else {
      setShipmentDrafts((current) => { const next = { ...current }; delete next[order.id]; return next })
      fetchAllData()
    }
  }

  const handleDeleteOrder =
    async (order) => {
      const shortId =
        String(
          order.id || ''
        ).slice(0, 8)

      if (
        !confirm(
          `Delete order #${shortId} (${order.customer_name || 'Customer'})? This will also remove its items.`
        )
      ) {
        return
      }

      const { error } =
        await supabase
          .from('orders')
          .delete()
          .eq(
            'id',
            order.id
          )

      if (error) {
        alert(
          'Order delete failed: ' +
            error.message
        )

        return
      }

      fetchAllData()
    }

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto mt-20 p-6 bg-white rounded-2xl border text-center">
        <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-3" />

        <h2 className="text-lg font-bold">
          Admin Access Only
        </h2>

        <p className="text-sm text-gray-500 mt-1">
          Your account does not have administrator access.
        </p>
      </div>
    )
  }

  const audienceItems =
    categories.filter(
      (c) =>
        c.group_type ===
        'audience'
    )

  const shirtTypeItems = getActiveNeckStyles(categories)

  const shirtTypeOptions = [...new Set([
    ...(shirtTypeItems.length ? shirtTypeItems.map((item) => item.label) : GARMENT_CATEGORIES),
    shirtType,
    stockCategory,
  ].filter(Boolean))]
  const mainCategoryOptions = getActiveMainCategories(categories)
  const selectedMainCategoryRow = categories.find((item) =>
    item.group_type === 'main_category' && item.label === mainCategory
  )
  const fitModelOptions = selectedMainCategoryRow
    ? getActiveFitModels(categories, selectedMainCategoryRow.id).map((item) => item.label)
    : []
  const neckStyleOptions = getActiveNeckStyles(categories).map((item) => item.label)

  const handleMainCategoryChange = (nextMainCategory) => {
    setMainCategory(nextMainCategory)
    const nextMainRow = mainCategoryOptions.find((item) => item.label === nextMainCategory)
    setFitModel(nextMainRow ? getActiveFitModels(categories, nextMainRow.id)[0]?.label || '' : '')
  }

  const analytics =
    getOrderAnalytics(
      orders
    )

  const filteredOrders =
    orders.filter(
      (order) => {
        const matchesStatus =
          statusFilter ===
            'All' ||
          order.status ===
            statusFilter

        if (!matchesStatus) {
          return false
        }

        const q =
          orderSearch
            .trim()
            .toLowerCase()

        if (!q) {
          return true
        }

        const haystack = [
          order.id,
          order.customer_name,
          order.phone,
          order.customer_phone,
          order.address,
          order.shipping_address,
          order.status,

          ...(Array.isArray(
            order.order_items
          )
            ? order.order_items.flatMap(
                (item) => [
                  item.product_id,
                  item.title,
                ]
              )
            : []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()

        return haystack.includes(q)
      }
    )

  const stockAlerts = garmentStockVariants
    .filter((item) => Number(item.quantity) <= Number(item.low_stock_threshold))
    .map((item) => ({
      ...item,
      color: colorOptions.find((color) => String(color.id) === String(item.color_option_id)),
    }))
    .filter((item) => item.color)
  const stockCategoryTotals = garmentStockVariants
    .map((item) => ({
      ...item,
      gsmLabel: Number(item.gsm) > 0 ? `${item.gsm} GSM` : 'Not set',
      color: colorOptions.find((color) => String(color.id) === String(item.color_option_id)),
      designCount: products.filter((product) =>
        (product.shirt_type || product.garment_category || 'Crew neck') === item.category &&
        (Number(product.gsm) || 0) === Number(item.gsm)
      ).length,
    }))
    .filter((item) => item.color)
    .sort((a, b) => a.category.localeCompare(b.category) || Number(a.gsm) - Number(b.gsm) || a.size.localeCompare(b.size) || a.color.name.localeCompare(b.color.name))
  const availableStockColors = colorOptions.filter((color) => color.is_active || stockColorIds.includes(String(color.id)))

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      <style>{`@media print{@page{size:100mm 150mm;margin:4mm}html,body,#root{width:100%;min-width:0;background:#fff!important}body *{visibility:hidden!important}.print-order-sheet,.print-order-sheet *{visibility:visible!important}.print-order-sheet{display:block!important;position:fixed;inset:0;width:100%;max-height:none;overflow:visible;background:#fff;color:#111;font-family:Arial,sans-serif;font-size:9pt;line-height:1.25}}`}</style>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Admin Panel
          </h1>

          <p className="text-sm text-gray-500">
            Analytics overview, customer orders, gallery stock, pricing, and category settings
          </p>
        </div>

        {/* Admin Tabs */}
        <div className="flex flex-wrap bg-gray-100 p-1 rounded-xl w-fit gap-1">

          {/* Dashboard */}
          <button
            type="button"
            onClick={() =>
              setTab('dashboard')
            }
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              tab === 'dashboard'
                ? 'bg-white text-black shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Dashboard
          </button>

          {/* Orders */}
          <button
            type="button"
            onClick={() =>
              setTab('orders')
            }
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              tab === 'orders'
                ? 'bg-white text-black shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            <Package className="w-4 h-4" />
            Orders ({orders.length})
          </button>

          {/* Gallery Products */}
          <button
            type="button"
            onClick={() =>
              setTab('products')
            }
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              tab === 'products'
                ? 'bg-white text-black shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            Gallery Products ({products.length})
            {stockAlerts.length > 0 && <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">{stockAlerts.length}</span>}
          </button>

          <button type="button" onClick={() => setTab('stock')} className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${tab === 'stock' ? 'bg-white text-black shadow-sm' : 'text-gray-600 hover:text-black'}`}>
            <Package className="h-4 w-4" />
            Stock
            {stockAlerts.length > 0 && <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">{stockAlerts.length}</span>}
          </button>

          {/* Pricing */}
          <button
            type="button"
            onClick={() =>
              setTab('pricing')
            }
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              tab === 'pricing'
                ? 'bg-white text-black shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            <DollarSign className="w-4 h-4" />
            Pricing
          </button>

          {/* Categories */}
          <button
            type="button"
            onClick={() =>
              setTab('categories')
            }
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              tab === 'categories'
                ? 'bg-white text-black shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Categories ON/OFF
          </button>

          <button
            type="button"
            onClick={() => setTab('delivery')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              tab === 'delivery'
                ? 'bg-white text-black shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            <Truck className="w-4 h-4" />
            Delivery
          </button>

          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              tab === 'settings'
                ? 'bg-white text-black shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            <Settings className="w-4 h-4" />
            Settings
          </button>
        </div>
      </div>

      {stockAlerts.length > 0 && (
        <section role="status" aria-label="Low stock alerts" className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
              <div>
                <h2 className="text-sm font-bold text-red-900">{stockAlerts.length} colour stock alert{stockAlerts.length === 1 ? '' : 's'}</h2>
                <p className="mt-0.5 text-xs text-red-800">Stock is at or below its alert level.</p>
              </div>
            </div>
            <button type="button" onClick={() => setTab('stock')} className="min-h-9 rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-100">Review stock</button>
          </div>
          <ul className="mt-3 grid gap-1.5 text-xs text-red-900 sm:grid-cols-2">
            {stockAlerts.slice(0, 6).map((item) => (
              <li key={`${item.product_id}-${item.color_option_id}-${item.size || 'all'}`} className="flex items-center justify-between gap-3 rounded-lg bg-white/70 px-3 py-2">
                <span className="truncate">{item.category} · {Number(item.gsm) ? `${item.gsm} GSM · ` : ''}{item.color.name} · {item.size}</span>
                <strong className="shrink-0">{Number(item.quantity) === 0 ? 'Out of stock' : `${item.quantity} left`}</strong>
              </li>
            ))}
          </ul>
          {stockAlerts.length > 6 && <p className="mt-2 text-[11px] text-red-800">And {stockAlerts.length - 6} more colour alerts.</p>}
        </section>
      )}

      {loading ? (
        <div className="text-center py-12 text-gray-500">
          Loading admin data...
        </div>
      ) : tab === 'dashboard' ? (

        /* =========================
           DASHBOARD
        ========================= */
        <section className="space-y-5">

          {!analytics.hasOrders ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
              No order analytics data yet
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">

                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <div className="flex items-center gap-2 text-sm text-gray-500">
                    <DollarSign className="w-4 h-4" />
                    Total Revenue
                  </div>

                  <p className="text-xl font-bold text-gray-900 mt-2">
                    LKR{' '}
                    {analytics.totalRevenue.toLocaleString()}
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <div className="flex items-center gap-2 text-sm text-gray-500">
                    <Package className="w-4 h-4" />
                    Total Orders
                  </div>

                  <p className="text-xl font-bold text-gray-900 mt-2">
                    {analytics.totalOrders}
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <div className="flex items-center gap-2 text-sm text-gray-500">
                    <Clock3 className="w-4 h-4" />
                    Pending Verification
                  </div>

                  <p className="text-xl font-bold text-gray-900 mt-2">
                    {analytics.pendingOrders}
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <div className="flex items-center gap-2 text-sm text-gray-500">
                    <Shirt className="w-4 h-4" />
                    Custom Items
                  </div>

                  <p className="text-xl font-bold text-gray-900 mt-2">
                    {analytics.customCount}
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <div className="flex items-center gap-2 text-sm text-gray-500">
                    <ShoppingBag className="w-4 h-4" />
                    Gallery Items
                  </div>

                  <p className="text-xl font-bold text-gray-900 mt-2">
                    {analytics.galleryCount}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

                <AnalyticsBarList
                  title="Top Selling Sizes"
                  rows={analytics.sizes}
                  total={analytics.totalUnits}
                  emptyMessage="No size data yet"
                />

                <AnalyticsBarList
                  title="Top Selling Colors"
                  rows={analytics.colors}
                  total={analytics.totalUnits}
                  emptyMessage="No color data yet"
                />

                <AnalyticsBarList
                  title="Top Designs / Products"
                  rows={analytics.products}
                  total={analytics.galleryCount}
                  emptyMessage="No gallery sales yet"
                />

                <AnalyticsBarList
                  title="Custom Print Positions"
                  rows={analytics.positions}
                  total={analytics.customCount}
                  emptyMessage="No custom print orders yet"
                />
              </div>
            </>
          )}
        </section>

      ) : tab === 'orders' ? (

        /* =========================
           ORDERS
        ========================= */
        <div className="space-y-4">

          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />

              <input
                type="text"
                value={orderSearch}
                onChange={(e) =>
                  setOrderSearch(
                    e.target.value
                  )
                }
                placeholder="Search by customer name, phone, address, or order ID..."
                className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-gray-400"
              />
            </div>

            <div className="flex items-center gap-2">

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value
                  )
                }
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50 font-medium"
              >
                <option value="All">
                  All Statuses ({orders.length})
                </option>

                {ORDER_STATUSES.map(
                  (st) => (
                    <option
                      key={st}
                      value={st}
                    >
                      {st}
                    </option>
                  )
                )}
              </select>

              {(orderSearch ||
                statusFilter !==
                  'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setOrderSearch('')
                    setStatusFilter(
                      'All'
                    )
                  }}
                  className="text-xs font-medium text-gray-600 hover:text-black px-2.5 py-2 rounded-xl border border-gray-200"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl border text-center text-gray-500">
              {orders.length === 0
                ? 'No orders yet.'
                : 'No orders match your current filter.'}
            </div>
          ) : (
            filteredOrders.map(
              (order) => (
                <div
                  key={order.id}
                  className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">

                    <div>
                      <div className="flex flex-wrap items-center gap-2">

                        <span className="font-bold text-gray-900">
                          {order.customer_name}
                        </span>

                        <span className="text-xs bg-gray-100 px-2 py-0.5 rounded font-mono">
                          #{order.id.slice(0, 8)}
                        </span>

                        <span className="text-xs font-semibold text-gray-700 bg-gray-100 px-2.5 py-0.5 rounded-full">
                          LKR{' '}
                          {Number(
                            order.pricing_snapshot?.total_price ?? order.total_amount ?? 0
                          ).toLocaleString()}
                        </span>
                      </div>

                      {(order.phone || order.customer_phone) ? (
                        <a href={`tel:${String(order.phone || order.customer_phone).replace(/[^\d+]/g, '')}`} className="mt-1 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-indigo-700 hover:underline">
                          <Phone className="h-4 w-4" />
                          {order.phone || order.customer_phone}
                          <span className="text-xs">· Call customer</span>
                        </a>
                      ) : (
                        <p className="mt-1 text-sm text-gray-600">Phone: —</p>
                      )}

                      <p className="text-sm text-gray-600">
                        📍{' '}
                        {order.address ||
                          order.shipping_address ||
                          '—'}
                      </p>

                      {order.notes && (
                        <p className="text-xs text-gray-500 mt-1">
                          📝 Order Note:{' '}
                          {order.notes}
                        </p>
                      )}

                      <button type="button" onClick={() => setSelectedOrderDetails(order)} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-800 hover:bg-indigo-100">
                        <Eye className="h-4 w-4" />
                        View order details
                      </button>
                      <button type="button" onClick={() => setPrintOrder(order)} className="ml-2 mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-800 hover:bg-gray-50">
                        <Printer className="h-4 w-4" />
                        Print order
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">

                      {(order.payment_receipt_url || order.payment_slip_path || order.payment_slip_url) && (
                        <button
                          type="button"
                          onClick={() =>
                            openPrivateFile(
                              'payment-slips',
                              order.payment_receipt_url || order.payment_slip_path || order.payment_slip_url
                            )
                          }
                          className="flex items-center gap-1.5 text-xs font-medium bg-blue-50 text-blue-700 px-3 py-2 rounded-lg hover:bg-blue-100"
                        >
                          Bank Slip
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <span className="rounded-full bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900">
                        Payment: {String(order.payment_status || 'pending').replaceAll('_', ' ')}
                      </span>

                      <span className="rounded-full bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800">
                        Method: {order.payment_method === 'cash_on_delivery' ? 'Cash on delivery' : 'Bank transfer'}
                      </span>

                      {order.payment_method === 'cash_on_delivery' && !['paid', 'refunded'].includes(String(order.payment_status || '').toLowerCase()) && !['cancelled', 'canceled'].includes(String(order.status || '').toLowerCase()) && (
                        <button type="button" onClick={() => void handleCashOnDeliveryPaid(order)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">Mark cash received</button>
                      )}

                      {(order.payment_receipt_url || order.payment_slip_path || order.payment_slip_url) && !['paid', 'refunded'].includes(String(order.payment_status || '').toLowerCase()) && (
                        <>
                          <button type="button" onClick={() => void handlePaymentReview(order, 'paid')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">Verify payment</button>
                          <button type="button" onClick={() => void handlePaymentReview(order, 'rejected')} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">Reject receipt</button>
                        </>
                      )}

                      <select
                        value={
                          order.status
                        }
                        onChange={(e) =>
                          handleStatusChange(
                            order.id,
                            e.target.value
                          )
                        }
                        className="text-xs font-semibold border border-gray-300 rounded-lg px-3 py-2 bg-gray-50"
                      >
                        {ORDER_STATUSES.map(
                          (st) => (
                            <option
                              key={st}
                              value={st}
                            >
                              {st}
                            </option>
                          )
                        )}
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteOrder(
                            order
                          )
                        }
                        className="flex items-center gap-1 text-xs font-medium text-red-600 hover:bg-red-50 border border-red-200 px-2.5 py-2 rounded-lg transition"
                        title="Delete order"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">

                    {order.order_items?.map(
                      (item) => {
                        const itemUnitPrice =
                          Number(
                            item.unit_price ??
                              item.price ??
                              0
                          )
                        const printRequirements = getOrderItemPrintRequirements(item)

                        return (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 bg-gray-50 p-3 rounded-xl text-sm"
                          >
                            <div>

                              <span className="font-medium text-gray-900">
                                {getOrderItemDisplayTitle(item) || 'Ordered item'}
                              </span>

                              {item.product_id &&
                                (
                                  item.item_type ||
                                  item.type
                                ) ===
                                  'gallery' && (
                                  <span className="ml-2 inline-flex rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-indigo-700">
                                    {getProductCode(
                                      item.product_id
                                    )}
                                  </span>
                                )}

                              <span className="text-gray-500 ml-2">
                                ({item.color} /{' '}
                                {item.size}) ×{' '}
                                {item.quantity}
                              </span>

                              {printRequirements && (
                                <p className="mt-1 rounded-lg bg-violet-50 px-2.5 py-1.5 text-xs font-medium text-violet-900">
                                  Print area / method / size: {printRequirements}
                                </p>
                              )}

                              {(item.custom_notes ||
                                item.notes) && (
                                <p className="text-xs text-gray-500 mt-0.5">
                                  Note:{' '}
                                  {item.custom_notes ||
                                    item.notes}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-3">

                              {(item.design_url ||
                                item.design_path ||
                                item.custom_design_url) && (
                                <button
                                  type="button"
                                  onClick={() => void downloadCustomerDesign(item.design_path || item.design_url || item.custom_design_url)}
                                  className="text-xs font-medium bg-black text-white px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-gray-800"
                                >
                                  Download customer design
                                  <Download className="w-3 h-3" />
                                </button>
                              )}

                              {Array.isArray(item.print_locations) && item.print_locations.length > 0 && <div className="flex flex-wrap gap-1.5">{item.print_locations.map((location, index) => <div key={`${location.location}-${index}`} className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1 text-[11px] text-gray-700">{location.location} · {location.method} · {location.size}{Number.isFinite(Number(location.price)) && <span>· LKR {Number(location.price).toLocaleString()}</span>}{location.artwork_path && <button type="button" onClick={() => void openPrivateFile('customer-designs', location.artwork_path)} className="font-semibold text-indigo-700 underline">Artwork</button>}</div>)}</div>}

                              <span className="font-semibold">
                                LKR{' '}
                                {(
                                  itemUnitPrice *
                                  Number(
                                    item.quantity ||
                                      1
                                  )
                                ).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        )
                      }
                    )}
                  </div>
                  <div className="mt-4 grid gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 sm:grid-cols-[1fr_1fr_2fr_auto]">
                    <input aria-label="Courier name" placeholder="Courier name" value={shipmentDrafts[order.id]?.courier_name ?? order.courier_name ?? ''} onChange={(event) => updateShipmentDraft(order.id, 'courier_name', event.target.value)} className="min-h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm" />
                    <input aria-label="Tracking number" placeholder="Tracking number" value={shipmentDrafts[order.id]?.tracking_number ?? order.tracking_number ?? ''} onChange={(event) => updateShipmentDraft(order.id, 'tracking_number', event.target.value)} className="min-h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm" />
                    <input aria-label="Tracking URL" type="url" placeholder="https://tracking.example/..." value={shipmentDrafts[order.id]?.tracking_url ?? order.tracking_url ?? ''} onChange={(event) => updateShipmentDraft(order.id, 'tracking_url', event.target.value)} className="min-h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm" />
                    <button type="button" onClick={() => void saveShipment(order)} className="min-h-10 rounded-lg bg-gray-900 px-4 text-sm font-semibold text-white">Save tracking</button>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">Delivery status: {String(order.shipping_status || 'not_ready').replaceAll('_', ' ')}</p>

                  {selectedOrderDetails?.id === order.id && (
                    <div role="dialog" aria-modal="true" aria-labelledby={`order-details-title-${order.id}`} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedOrderDetails(null) }}>
                      <section className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
                        <button type="button" aria-label="Close order details" onClick={() => setSelectedOrderDetails(null)} className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
                        <div className="pr-10">
                          <h2 id={`order-details-title-${order.id}`} className="text-xl font-bold text-gray-900">Order details · #{String(order.id).slice(0, 8).toUpperCase()}</h2>
                          <p className="mt-1 text-sm text-gray-600">{order.customer_name} · {order.phone || order.customer_phone || 'No phone number'}</p>
                          {(order.phone || order.customer_phone) && <a href={`tel:${String(order.phone || order.customer_phone).replace(/[^\d+]/g, '')}`} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-50 px-3 text-sm font-semibold text-indigo-800"><Phone className="h-4 w-4" />Call customer</a>}
                        </div>
                        <div className="mt-5 space-y-3">
                          {(order.order_items || []).map((item) => {
                            const product = products.find((entry) => String(entry.id) === String(item.product_id))
                            const config = productPrintConfigs[String(item.product_id)]
                            const itemTitle = getOrderItemDisplayTitle(item) || product?.title || 'Ordered item'
                            const imageUrl = item.image_url || product?.image_url
                            const designPath = item.design_path || item.design_url || item.custom_design_url
                            const printLocations = Array.isArray(item.print_locations) ? item.print_locations : []
                            const printRequirements = getOrderItemPrintRequirements(item)
                            const isGalleryItem = (item.item_type || item.type) === 'gallery'
                            const unitPrice = Number(item.unit_price ?? item.price) || 0
                            return (
                              <article key={item.id || `${item.product_id}-${itemTitle}`} className="rounded-xl border border-gray-200 bg-gray-50 p-3 sm:p-4">
                                <div className="flex gap-3">
                                  {imageUrl ? <img src={imageUrl} alt={itemTitle} className="h-24 w-24 shrink-0 rounded-lg bg-white object-cover" /> : <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg bg-white text-sm text-gray-400">No image</div>}
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <h3 className="font-bold text-gray-900">{itemTitle}</h3>
                                      {isGalleryItem && item.product_id && <span className="rounded bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-800">{getProductCode(item.product_id)}</span>}
                                    </div>
                                    <p className="mt-1 text-sm text-gray-700">Colour: {item.color || '—'} · Size: {item.size || '—'} · Quantity: {item.quantity || 1}</p>
                                    {item.print_position && <p className="mt-1 text-sm text-gray-700">Print area: {item.print_position}</p>}
                                    {printRequirements && <p className="mt-2 rounded-lg bg-violet-50 px-3 py-2 text-sm font-medium text-violet-900">Print area / method / size: {printRequirements}</p>}
                                    {(item.custom_notes || item.notes) && <p className="mt-1 text-sm text-gray-600">Note: {item.custom_notes || item.notes}</p>}
                                    <p className="mt-2 text-sm font-semibold text-gray-900">Unit: LKR {unitPrice.toLocaleString()} · Line total: LKR {(unitPrice * Number(item.quantity || 1)).toLocaleString()}</p>
                                  </div>
                                </div>

                                {isGalleryItem && config && <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-200 pt-3">
                                  {config.front_enabled && <div className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-2 text-xs text-gray-700">Front artwork · {config.front_print_size || 'Size not set'}{config.front_artwork_url && <a href={config.front_artwork_url} target="_blank" rel="noopener noreferrer" className="ml-1 font-semibold text-indigo-700 underline">Open design</a>}</div>}
                                  {config.back_enabled && <div className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-2 text-xs text-gray-700">Back artwork · {config.back_print_size || 'Size not set'}{config.back_artwork_url && <a href={config.back_artwork_url} target="_blank" rel="noopener noreferrer" className="ml-1 font-semibold text-indigo-700 underline">Open design</a>}</div>}
                                </div>}

                                {printLocations.length > 0 && <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-200 pt-3">{printLocations.map((location, index) => <div key={`${location.location}-${index}`} className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-white px-2.5 py-2 text-xs text-gray-700">{location.location} · {location.method} · {location.size}{location.artwork_path && <button type="button" onClick={() => void downloadCustomerDesign(location.artwork_path)} className="ml-1 font-semibold text-indigo-700 underline">Download artwork</button>}</div>)}</div>}

                                {designPath && <button type="button" onClick={() => void downloadCustomerDesign(designPath)} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-gray-900 px-3 text-sm font-semibold text-white hover:bg-gray-800"><Download className="h-4 w-4" />Download customer design</button>}
                              </article>
                            )
                          })}
                        </div>
                        <div className="mt-4 flex items-center justify-between border-t border-gray-200 pt-4 font-bold text-gray-900"><span>Order total</span><span>LKR {Number(order.pricing_snapshot?.total_price ?? order.total_amount ?? 0).toLocaleString()}</span></div>
                      </section>
                    </div>
                  )}
                </div>
              )
            )
          )}
        </div>

      ) : tab === 'pricing' ? (

        /* =========================
           CENTRAL PRICING
        ========================= */
        <PricingManager />

      ) : tab === 'categories' ? (

        /* =========================
           CATEGORY SETTINGS
        ========================= */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

          {/* Audience */}
          <div className="bg-white rounded-2xl border border-gray-200 p-5">

            <h2 className="font-bold text-gray-900 mb-1">
              Audience Categories
              (Male / Female / Kids)
            </h2>

            <p className="text-xs text-gray-500 mb-4">
              Turn OFF any category that is currently unavailable for customers.
            </p>

            <div className="space-y-2.5">

              {audienceItems.map(
                (item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-gray-50"
                  >
                    <div>

                      <span className="font-semibold text-sm text-gray-900">
                        {item.label}
                      </span>

                      <span
                        className={`ml-2.5 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          item.is_active
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-red-100 text-red-600'
                        }`}
                      >
                        {item.is_active
                          ? 'Available (ON)'
                          : 'Unavailable (OFF)'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleToggleCategorySetting(
                          item
                        )
                      }
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                        item.is_active
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-gray-300 text-gray-700 hover:bg-gray-400'
                      }`}
                    >
                      {item.is_active
                        ? 'ON'
                        : 'OFF'}
                    </button>
                  </div>
                )
              )}
            </div>
          </div>

          <div className="md:col-span-2">
            <AdminVisualCategoryManager onChanged={() => void fetchAllData()} />
          </div>

          <section className="md:col-span-2 rounded-2xl border border-gray-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-gray-900">T-shirt colors</h2>
                <p className="mt-1 text-xs text-gray-500">Add colors, edit their names or shades, turn availability on/off, and change their display order.</p>
              </div>
            </div>

            {colorSettingsError && (
              <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{colorSettingsError}</p>
            )}

            <form onSubmit={handleSaveColorOption} className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-gray-50 p-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <label className="text-xs font-medium text-gray-700">
                Color name
                <input required maxLength={40} value={colorDraftName} onChange={(event) => setColorDraftName(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm" placeholder="e.g. Sky Blue" />
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
                Color shade
                <input aria-label="Color shade" type="color" value={colorDraftHex} onChange={(event) => setColorDraftHex(event.target.value)} className="h-10 w-14 cursor-pointer rounded border border-gray-300 bg-white p-1" />
              </label>
              <div className="flex gap-2">
                <button type="submit" disabled={colorSaving || Boolean(colorSettingsError)} className="min-h-10 rounded-lg bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50">{colorSaving ? 'Saving…' : editingColorId ? 'Update color' : 'Add color'}</button>
                {editingColorId && <button type="button" onClick={resetColorEditor} className="min-h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-700">Cancel</button>}
              </div>
            </form>

            <div className="mt-4 space-y-2">
              {colorOptions.map((item, index) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className="h-6 w-6 shrink-0 rounded-full border border-gray-300" style={{ backgroundColor: item.hex_color }} />
                    <span className="truncate text-sm font-semibold text-gray-900">{item.name}</span>
                    <span className="text-xs text-gray-500">{item.hex_color}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${item.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'}`}>{item.is_active ? 'Available' : 'Unavailable'}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button type="button" aria-label={`Move ${item.name} up`} title="Move up" disabled={index === 0} onClick={() => void handleMoveColorOption(item, -1)} className="min-h-9 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold text-gray-700 disabled:opacity-40">Up</button>
                    <button type="button" aria-label={`Move ${item.name} down`} title="Move down" disabled={index === colorOptions.length - 1} onClick={() => void handleMoveColorOption(item, 1)} className="min-h-9 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold text-gray-700 disabled:opacity-40">Down</button>
                    <button type="button" onClick={() => { setEditingColorId(item.id); setColorDraftName(item.name); setColorDraftHex(item.hex_color) }} className="min-h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-700">Edit</button>
                    <button type="button" onClick={() => void handleToggleColorOption(item)} className={`min-h-9 min-w-12 rounded-lg px-3 text-xs font-bold ${item.is_active ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-gray-300 text-gray-700 hover:bg-gray-400'}`}>{item.is_active ? 'ON' : 'OFF'}</button>
                  </div>
                </div>
              ))}
              {!colorSettingsError && colorOptions.length === 0 && <p className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500">No color options yet. Add the first color above.</p>}
            </div>
          </section>
        </div>

      ) : tab === 'delivery' ? (

        <form onSubmit={saveDeliverySettings} className="max-w-2xl rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-violet-600" />
            <h2 className="text-lg font-bold text-gray-900">Delivery charge</h2>
          </div>
          <p className="mt-1 text-sm text-gray-600">Set the delivery amount customers see at checkout. This charge is saved with each new order.</p>
          <label className="mt-5 block text-sm font-semibold text-gray-700">
            Delivery charge (LKR)
            <input type="number" min="0" step="0.01" required value={shopSettings.delivery_fee} onChange={(event) => setShopSettings((current) => ({ ...current, delivery_fee: event.target.value }))} className="mt-1.5 min-h-11 w-full rounded-lg border border-gray-300 px-3 font-normal text-gray-900" />
          </label>
          <p className="mt-1 text-xs text-gray-500">Enter 0 for free delivery.</p>
          <button type="submit" disabled={deliverySaving} className="mt-5 min-h-11 rounded-lg bg-violet-600 px-5 font-semibold text-white hover:bg-violet-700 disabled:opacity-50">{deliverySaving ? 'Saving…' : 'Save delivery charge'}</button>
        </form>

      ) : tab === 'stock' ? (
        <>
        <form onSubmit={saveStockInventory} className="space-y-5">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Stock management</h2>
                <p className="mt-1 text-sm text-gray-600">Set shared stock by category/style, GSM, size, and colour. All gallery designs with the same category and GSM use these quantities.</p>
              </div>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">{stockAlerts.length} low-stock alerts</span>
            </div>
            {variantStockError && <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{variantStockError}</p>}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold text-gray-700">Product category / style
                  <select required value={stockCategory} onChange={(event) => setStockCategory(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 font-normal text-gray-900">
                    {shirtTypeOptions.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label className="text-sm font-semibold text-gray-700">Fabric weight (GSM)
                  <input type="number" min="1" max="1000" step="1" value={stockGsm} onChange={(event) => setStockGsm(event.target.value)} placeholder="e.g. 180" className="mt-1.5 min-h-11 w-full rounded-lg border border-gray-300 px-3 font-normal text-gray-900" />
                </label>
            </div>
              <fieldset className="mt-5">
                <legend className="text-sm font-semibold text-gray-800">Colours stocked for this category and GSM</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {availableStockColors.map((color) => <label key={color.id} className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${stockColorIds.includes(String(color.id)) ? 'border-indigo-400 bg-indigo-50 text-indigo-900' : 'border-gray-200 bg-white text-gray-700'}`}>
                    <input type="checkbox" checked={stockColorIds.includes(String(color.id))} onChange={() => toggleStockColor(color.id)} />
                    <span className="h-4 w-4 rounded-full border border-gray-300" style={{ backgroundColor: color.hex_color }} />
                    {color.name}
                  </label>)}
                </div>
                {availableStockColors.length === 0 && <p className="mt-2 text-sm text-gray-500">Add colour choices in product settings first.</p>}
              </fieldset>
          </section>

          {stockColorIds.length > 0 && <section className="space-y-3">
            {stockColorIds.map((colorId) => {
              const color = colorOptions.find((item) => String(item.id) === String(colorId))
              if (!color) return null
              return <fieldset key={colorId} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <legend className="px-2 text-sm font-bold text-gray-900">{color.name}</legend>
                <div className="hidden grid-cols-[70px_1fr_1fr] gap-3 border-b pb-2 text-xs font-semibold text-gray-500 sm:grid"><span>Size</span><span>Quantity</span><span>Alert at or below</span></div>
                <div className="mt-2 space-y-2">
                  {ALL_SIZES.map((size) => {
                    const key = `${colorId}:${size}`
                    const draft = stockDrafts[key] || { quantity: 0, low_stock_threshold: 5 }
                    const isAlert = Number(draft.quantity) <= Number(draft.low_stock_threshold)
                    return <div key={size} className={`grid grid-cols-[55px_1fr_1fr] items-center gap-3 rounded-lg p-1.5 sm:grid-cols-[70px_1fr_1fr] ${isAlert ? 'bg-red-50' : ''}`}>
                      <strong className="text-sm text-gray-800">{size}</strong>
                      <label className="text-[10px] font-medium text-gray-500 sm:text-xs">Quantity
                        <input type="number" min="0" step="1" value={draft.quantity} onChange={(event) => updateStockDraft(colorId, size, 'quantity', event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900" />
                      </label>
                      <label className="text-[10px] font-medium text-gray-500 sm:text-xs">Alert level
                        <input type="number" min="0" step="1" value={draft.low_stock_threshold} onChange={(event) => updateStockDraft(colorId, size, 'low_stock_threshold', event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900" />
                      </label>
                    </div>
                  })}
                </div>
              </fieldset>
            })}
          </section>}

          {stockAlerts.length > 0 && <section className="rounded-2xl border border-red-200 bg-red-50 p-4">
            <h3 className="font-bold text-red-900">Stock alerts</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {stockAlerts.slice(0, 12).map((item, index) => <div key={`${item.category}-${item.gsm}-${item.color_option_id}-${item.size}-${index}`} className="flex justify-between gap-3 rounded-lg bg-white p-2.5 text-sm">
                <span className="truncate">{item.category} · {Number(item.gsm) ? `${item.gsm} GSM · ` : ''}{item.color.name} · {item.size}</span>
                <strong className="shrink-0 text-red-800">{Number(item.quantity) === 0 ? 'Out' : `${item.quantity} left`}</strong>
              </div>)}
            </div>
            {stockAlerts.length > 12 && <p className="mt-2 text-xs text-red-800">And {stockAlerts.length - 12} more.</p>}
          </section>}

          <button type="submit" disabled={stockSaving || stockColorIds.length === 0 || Boolean(variantStockError)} className="min-h-11 rounded-xl bg-indigo-700 px-5 font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50">{stockSaving ? 'Saving stock…' : 'Save shared category stock'}</button>
        </form>
        <section className="mt-5 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-200 p-4 sm:p-5">
            <h2 className="font-bold text-gray-900">Stock totals by category, GSM, size, and colour</h2>
            <p className="mt-1 text-sm text-gray-600">These shared counts apply to every design with the same category/style and GSM.</p>
          </div>
          {stockCategoryTotals.length === 0 ? <p className="p-5 text-sm text-gray-500">Set stock for a product to see totals here.</p> : <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr><th className="px-4 py-3">Product category / style</th><th className="px-4 py-3">GSM</th><th className="px-4 py-3">Size</th><th className="px-4 py-3">Colour</th><th className="px-4 py-3">Designs using stock</th><th className="px-4 py-3">Units</th><th className="px-4 py-3">Alert level</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {stockCategoryTotals.map((item) => {
                  const isAlert = item.quantity <= item.low_stock_threshold
                  return <tr key={`${item.category}-${item.gsm}-${item.size}-${item.color_option_id}`} className={isAlert ? 'bg-red-50' : ''}>
                    <td className="px-4 py-3 font-semibold text-gray-900">{item.category}</td>
                    <td className="px-4 py-3 text-gray-700">{item.gsmLabel}</td>
                    <td className="px-4 py-3 text-gray-700">{item.size}</td>
                    <td className="px-4 py-3 text-gray-700">{item.color}</td>
                    <td className="px-4 py-3 text-gray-700">{item.designCount}</td>
                    <td className={`px-4 py-3 font-bold ${isAlert ? 'text-red-800' : 'text-gray-900'}`}>{item.quantity}</td>
                    <td className="px-4 py-3 text-gray-600">{item.low_stock_threshold}</td>
                  </tr>
                })}
              </tbody>
            </table>
          </div>}
        </section>
        </>

      ) : tab === 'settings' ? (

        <form onSubmit={saveShopSettings} className="max-w-2xl rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold text-gray-900">Shop contact settings</h2>
          <p className="mt-1 text-sm text-gray-600">These details appear on order labels and customer contact screens.</p>
          <label className="mt-5 block text-sm font-semibold text-gray-700">
            Customer contact phone
            <input type="tel" required value={shopSettings.contact_phone} onChange={(event) => setShopSettings((current) => ({ ...current, contact_phone: event.target.value }))} placeholder="e.g. +94 71 234 5678" className="mt-1.5 min-h-11 w-full rounded-lg border border-gray-300 px-3 font-normal text-gray-900" />
          </label>
          <label className="mt-4 block text-sm font-semibold text-gray-700">
            WhatsApp number
            <input type="tel" value={shopSettings.whatsapp_number} onChange={(event) => setShopSettings((current) => ({ ...current, whatsapp_number: event.target.value }))} placeholder="e.g. 94712345678" className="mt-1.5 min-h-11 w-full rounded-lg border border-gray-300 px-3 font-normal text-gray-900" />
            <span className="mt-1 block text-xs font-normal text-gray-500">Use country code for WhatsApp, without spaces. Leave blank to use the contact phone above.</span>
          </label>
          <label className="mt-4 block text-sm font-semibold text-gray-700">Janu Print Fab address
            <textarea rows="3" value={shopSettings.business_address} onChange={(event) => setShopSettings((current) => ({ ...current, business_address: event.target.value }))} placeholder="Company address for printed order labels" className="mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-2 font-normal text-gray-900" />
          </label>
          <label className="mt-4 block text-sm font-semibold text-gray-700">Company email (optional)
            <input type="email" value={shopSettings.contact_email} onChange={(event) => setShopSettings((current) => ({ ...current, contact_email: event.target.value }))} className="mt-1.5 min-h-11 w-full rounded-lg border border-gray-300 px-3 font-normal text-gray-900" />
          </label>
          <button type="submit" disabled={settingsSaving} className="mt-5 min-h-11 rounded-lg bg-violet-600 px-5 font-semibold text-white hover:bg-violet-700 disabled:opacity-50">{settingsSaving ? 'Saving…' : 'Save settings'}</button>
        </form>

      ) : (

        /* =========================
           GALLERY PRODUCTS
        ========================= */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Add Product */}
          <form
            onSubmit={handleAddProduct}
            className={`bg-white p-5 rounded-2xl border border-gray-200 h-fit space-y-4 ${productUploadMode === 'bulk' ? 'lg:col-span-3' : ''}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-gray-900">{editingProduct ? 'Edit Gallery T-Shirt' : 'Add Gallery T-Shirt'}</h2>
                <p className="mt-1 text-xs text-gray-500">{editingProduct ? 'Update this product and its image files.' : 'Create one product or prepare a batch of separate designs.'}</p>
              </div>
              {editingProduct && <button type="button" onClick={resetProductForm} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Cancel edit</button>}
            </div>

            {!editingProduct && <div role="tablist" aria-label="Product upload mode" className="grid grid-cols-2 rounded-xl bg-gray-100 p-1">
              {[['single', 'Single Upload'], ['bulk', 'Bulk Upload']].map(([mode, label]) => <button key={mode} type="button" role="tab" aria-selected={productUploadMode === mode} disabled={bulkUploadRunning} onClick={() => setProductUploadMode(mode)} className={`min-h-10 rounded-lg px-3 text-xs font-bold transition disabled:opacity-50 ${productUploadMode === mode ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>{label}</button>)}
            </div>}

            {productUploadMode === 'single' ? <>
            <div>
              <label className="text-xs font-medium text-gray-700">
                Design Title
              </label>

              <input
                type="text"
                required
                value={title}
                onChange={(e) =>
                  setTitle(
                    e.target.value
                  )
                }
                placeholder="e.g. Classic Polo Tee"
                className="w-full mt-1 border rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <details className="rounded-xl border border-gray-200 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-gray-800">Product page SEO</summary>
              <div className="mt-3 space-y-3">
                <label className="block text-xs font-medium text-gray-700">URL slug
                  <input value={productSlug} disabled={Boolean(editingProduct)} onChange={(event) => setProductSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''))} placeholder="custom-t-shirt" className="mt-1 min-h-10 w-full rounded-lg border px-3 text-sm disabled:bg-gray-100" />
                  <span className="mt-1 block font-normal text-gray-500">Leave blank on creation to generate a stable slug from the title and product ID. Product URLs stay fixed after creation.</span>
                </label>
                <label className="block text-xs font-medium text-gray-700">Product description
                  <textarea rows="3" value={productDescription} onChange={(event) => setProductDescription(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" />
                </label>
                <label className="block text-xs font-medium text-gray-700">SEO title override
                  <input value={seoTitle} onChange={(event) => setSeoTitle(event.target.value)} maxLength={70} className="mt-1 min-h-10 w-full rounded-lg border px-3 text-sm font-normal" />
                </label>
                <label className="block text-xs font-medium text-gray-700">SEO description override
                  <textarea rows="2" maxLength={200} value={seoDescription} onChange={(event) => setSeoDescription(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" />
                </label>
                <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-gray-700">
                  <input type="checkbox" checked={isProductPublished} onChange={(event) => setIsProductPublished(event.target.checked)} />
                  Published on public product page
                </label>
              </div>
            </details>

            <label className="block text-xs font-medium text-gray-700">
              Main Category
              <select
                required
                value={mainCategory}
                onChange={(event) => handleMainCategoryChange(event.target.value)}
                className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                {mainCategoryOptions.map((item) => <option key={item.id} value={item.label}>{item.label}</option>)}
                {editingProduct && !mainCategoryOptions.some((item) => item.label === mainCategory) && (
                  <option value={mainCategory}>{mainCategory}</option>
                )}
              </select>
            </label>

            <label className="block text-xs font-medium text-gray-700">
              Fit / Model
              <select
                required
                value={fitModel}
                onChange={(event) => setFitModel(event.target.value)}
                className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="">{editingProduct ? 'Unassigned legacy fit/model' : 'Select a fit/model'}</option>
                {fitModel && !fitModelOptions.includes(fitModel) && editingProduct && (
                  <option value={fitModel}>{fitModel}</option>
                )}
                {fitModelOptions.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              {!fitModelOptions.length && (
                <span className="mt-1 block text-[11px] text-amber-700">Add an active fit/model under this clothing category in Category Settings.</span>
              )}
            </label>

            <label className="block text-xs font-medium text-gray-700">
              Neck Style
              <select
                required
                value={editingProduct && shirtType && !neckStyleOptions.includes(shirtType) ? shirtType : neckStyleOptions.includes(shirtType) ? shirtType : ''}
                onChange={(event) => setShirtType(event.target.value)}
                className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="">{editingProduct ? t('admin.unassignedLegacyNeckStyle') : t('admin.selectNeckStyle')}</option>
                {editingProduct && shirtType && !neckStyleOptions.includes(shirtType) && (
                  <option value={shirtType}>{shirtType}</option>
                )}
                {neckStyleOptions.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>

            <label className="block text-xs font-medium text-gray-700">
              Base Price (LKR)
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="2800"
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              />
            </label>

            <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-gray-700">
              <input type="checkbox" checked={isProductActive} onChange={(event) => setIsProductActive(event.target.checked)} />
              Available in customer shop
            </label>

            <details open={advancedProductSettingsOpen} onToggle={(event) => setAdvancedProductSettingsOpen(event.currentTarget.open)} className="rounded-xl border border-gray-200 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-gray-800">Advanced Settings</summary>
              <div className="mt-4 space-y-4">
                <div>
                <label className="text-xs font-medium text-gray-700">
                  Style Tag
                </label>

                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(
                      e.target.value
                    )
                  }
                  className="w-full mt-1 border rounded-xl px-3 py-2 text-sm bg-white"
                >
                  <option value="Graphic">
                    Graphic
                  </option>

                  <option value="Minimal">
                    Minimal
                  </option>

                  <option value="Typography">
                    Typography
                  </option>

                  <option value="Anime">
                    Anime
                  </option>
                </select>
                </div>

            <KeywordEditor value={keywords} onChange={setKeywords} suggestions={normalizeKeywords(products.flatMap((product) => product.keywords || []))} />

            <div>
              <label className="text-xs font-medium text-gray-700 block mb-1.5">
                Available Sizes
                (ON/OFF)
              </label>

              <div className="flex gap-1.5">

                {ALL_SIZES.map(
                  (s) => {
                    const active =
                      selectedSizes.includes(
                        s
                      )

                    return (
                      <button
                        type="button"
                        key={s}
                        onClick={() =>
                          toggleFormSize(
                            s
                          )
                        }
                        className={`flex-1 py-1.5 text-xs font-semibold rounded-lg border transition ${
                          active
                            ? 'bg-black text-white border-black'
                            : 'bg-gray-100 text-gray-400 border-gray-200 line-through'
                        }`}
                      >
                        {s}
                      </button>
                    )
                  }
                )}
              </div>
            </div>

            <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-xs text-indigo-900">
              Manage product colours, size quantities, GSM, and stock alerts from the <button type="button" onClick={() => setTab('stock')} className="font-bold underline">Stock tab</button>.
            </div>

            <fieldset className="space-y-3 rounded-xl border border-gray-200 p-3">
              <legend className="px-1 text-xs font-semibold text-gray-800">Print configuration</legend>
              <div className="grid grid-cols-2 gap-2">
                {[['single_side', 'Single side'], ['double_side', 'Double side']].map(([value, label]) => <button key={value} type="button" aria-pressed={printType === value} onClick={() => setPrintType(value)} className={`min-h-10 rounded-lg border px-3 text-sm font-semibold ${printType === value ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-gray-300 bg-white text-gray-700'}`}>{label}</button>)}
              </div>
              <label className="block text-xs font-medium text-gray-700">Front print size<select value={frontPrintSize} onChange={(event) => setFrontPrintSize(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm">{['A5', 'A4', 'A3', 'Custom'].map((item) => <option key={item}>{item}</option>)}</select></label>
              {printType === 'double_side' && <label className="block text-xs font-medium text-gray-700">Back print size<select value={backPrintSize} onChange={(event) => setBackPrintSize(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm">{['A5', 'A4', 'A3', 'Custom'].map((item) => <option key={item}>{item}</option>)}</select></label>}
              <label className="block text-xs font-medium text-gray-700">Front reference image (optional){existingFrontArtworkUrl && <span className="ml-1 text-emerald-700">Current image saved</span>}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { selectArtworkFile(event.target.files?.[0], 'front'); event.currentTarget.value = '' }} className="mt-1 w-full text-xs" /></label>
              {frontArtworkFile && <SelectedImagePreview file={frontArtworkFile} label="Front artwork" status={uploading ? imageUploadProgress[getImageFileKey(frontArtworkFile)] || 'Waiting for upload…' : imageUploadProgress[getImageFileKey(frontArtworkFile)]} onRemove={() => removeSelectedImage(frontArtworkFile)} disabled={uploading} />}
              {printType === 'double_side' && <label className="block text-xs font-medium text-gray-700">Back reference image (optional){existingBackArtworkUrl && <span className="ml-1 text-emerald-700">Current image saved</span>}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { selectArtworkFile(event.target.files?.[0], 'back'); event.currentTarget.value = '' }} className="mt-1 w-full text-xs" /></label>}
              {printType === 'double_side' && backArtworkFile && <SelectedImagePreview file={backArtworkFile} label="Back artwork" status={uploading ? imageUploadProgress[getImageFileKey(backArtworkFile)] || 'Waiting for upload…' : imageUploadProgress[getImageFileKey(backArtworkFile)]} onRemove={() => removeSelectedImage(backArtworkFile)} disabled={uploading} />}
            </fieldset>
              </div>
            </details>

            <div className="space-y-3">
              <div
                onDragEnter={(event) => { event.preventDefault(); setIsImageDropActive(true) }}
                onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setIsImageDropActive(true) }}
                onDragLeave={(event) => {
                  event.preventDefault()
                  if (!event.currentTarget.contains(event.relatedTarget)) setIsImageDropActive(false)
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  setIsImageDropActive(false)
                  selectCatalogImages(event.dataTransfer.files)
                }}
                className={`rounded-2xl border-2 border-dashed p-4 transition sm:p-6 ${isImageDropActive ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-200' : 'border-gray-300 bg-gray-50 hover:border-indigo-400 hover:bg-indigo-50/50'}`}
              >
                <input
                  ref={catalogImageInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(event) => {
                    selectCatalogImages(event.target.files)
                    event.currentTarget.value = ''
                  }}
                />
                <div className="flex flex-col items-center text-center">
                  <div className={`mb-3 rounded-2xl p-3 ${isImageDropActive ? 'bg-indigo-100 text-indigo-700' : 'bg-white text-gray-600 shadow-sm'}`}>
                    <UploadCloud className="h-7 w-7" />
                  </div>
                  <p className="text-sm font-semibold text-gray-900">
                    {isImageDropActive ? 'Drop images to add them' : 'Drag and drop product images here'}
                  </p>
                  <p className="mt-1 text-xs text-gray-600">Add multiple JPG, PNG or WebP images. The first image becomes the main photo when one is not set.</p>
                  <p className="mt-1 text-[11px] text-gray-500">Maximum 25 MB per image</p>
                  <button type="button" onClick={() => catalogImageInputRef.current?.click()} disabled={uploading} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-gray-900 px-4 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:opacity-50">
                    <ImagePlus className="h-4 w-4" /> Browse files
                  </button>
                </div>
              </div>

              {imageSelectionErrors.length > 0 && <div role="alert" className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{imageSelectionErrors.map((message, index) => <p key={`${index}-${message}`}>{message}</p>)}</div>}

              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-gray-700">Selected images {!editingProduct && !imageFile && !existingImageUrl && '*'}</label>
                <span className="text-[11px] text-gray-500">{(imageFile ? 1 : 0) + additionalImageFiles.length} selected</span>
              </div>
              {!imageFile && existingImageUrl && <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-2.5"><img src={existingImageUrl} alt="Current main product" className="h-16 w-16 rounded-lg bg-gray-100 object-cover" /><div><p className="text-xs font-semibold text-gray-800">Current main photo</p><p className="text-[11px] text-gray-500">Choose a selected image and set it as main to replace it.</p></div></div>}
              {(imageFile || additionalImageFiles.length > 0) ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {imageFile && <SelectedImagePreview file={imageFile} isMain status={uploading ? imageUploadProgress[getImageFileKey(imageFile)] || 'Waiting for upload…' : imageUploadProgress[getImageFileKey(imageFile)]} onRemove={() => removeSelectedImage(imageFile)} disabled={uploading} />}
                  {additionalImageFiles.map((file) => <SelectedImagePreview key={getImageFileKey(file)} file={file} status={uploading ? imageUploadProgress[getImageFileKey(file)] || 'Waiting for upload…' : imageUploadProgress[getImageFileKey(file)]} onRemove={() => removeSelectedImage(file)} onMakeMain={() => makeSelectedImageMain(file)} disabled={uploading} />)}
                </div>
              ) : <p className="rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-500">{editingProduct ? 'No new images selected. The current product photo will be kept.' : 'Add a main product image to continue.'}</p>}

              {existingProductImages.length > 0 && <div className="mt-3 grid grid-cols-3 gap-2">{existingProductImages.map((image) => <div key={image.id} className="relative overflow-hidden rounded-lg border border-gray-200"><img src={image.image_url} alt={`${title} ${image.role || 'detail'} view`} className="aspect-square w-full object-cover" /><button type="button" onClick={() => void handleDeleteProductImage(image)} aria-label="Remove product detail image" className="absolute right-1 top-1 rounded-full bg-white/95 p-1.5 text-red-700 shadow"><Trash2 className="h-4 w-4" /></button></div>)}</div>}
              {editingProduct?.id && <ProductOriginalBackups productId={editingProduct.id} supabase={supabase} />}
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="w-full bg-black text-white py-2.5 rounded-xl text-sm font-medium flex items-center justify-center gap-1.5 hover:bg-gray-800 disabled:opacity-50"
            >
              {editingProduct ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}

              {uploading
                ? 'Uploading...'
                : editingProduct ? 'Save product changes' : 'Publish to Gallery'}
            </button>
            </> : null}
            <div className={productUploadMode === 'bulk' ? 'contents' : 'hidden'}>
              <BulkProductUploader
              supabase={supabase}
              shirtTypeOptions={shirtTypeOptions}
              neckStyleOptions={neckStyleOptions}
              categories={categories}
              mainCategoryOptions={mainCategoryOptions}
              keywordSuggestions={normalizeKeywords(products.flatMap((product) => product.keywords || []))}
              onComplete={() => void fetchAllData()}
              onBusyChange={setBulkUploadRunning}
              />
            </div>
          </form>

          {/* Existing Products */}
          <div className={`${productUploadMode === 'bulk' ? 'hidden' : 'lg:col-span-2 space-y-4'}`}>

            <div className="rounded-2xl border border-gray-200 bg-white p-3">

              <div className="relative">

                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />

                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) =>
                    setProductSearch(
                      e.target.value
                    )
                  }
                  placeholder="Search by T-shirt name or code..."
                  className="w-full rounded-xl border border-gray-200 py-2.5 pl-9 pr-3 text-sm focus:border-indigo-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              {products
                .filter((p) => {
                  const q =
                    productSearch
                      .trim()
                      .toLowerCase()

                  if (!q) {
                    return true
                  }

                  return `${p.title || ''} ${p.garment_category || ''} ${p.gsm || ''} ${getProductCode(
                    p.id
                  )} ${
                    p.audience || ''
                  } ${
                    p.shirt_type ||
                    ''
                  }`
                    .toLowerCase()
                    .includes(q)
                })
                .map((p) => {
                  const availSizes =
                    p.available_sizes ||
                    ALL_SIZES
                  const productCategory = p.shirt_type || p.garment_category || 'Crew neck'
                  const productGsm = Number(p.gsm) || 0
                  const productStockRows = garmentStockVariants.filter((item) => item.category === productCategory && Number(item.gsm) === productGsm)
                  const colorStock = [...new Set(productStockRows.map((item) => String(item.color_option_id)))].map((colorId) => {
                    const colorRows = productStockRows.filter((item) => String(item.color_option_id) === colorId)
                    return {
                      color_option_id: colorId,
                      quantity: colorRows.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
                      low_stock_threshold: colorRows.reduce((sum, item) => sum + Number(item.low_stock_threshold || 0), 0),
                    }
                  })

                  return (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl border border-gray-200 p-3.5 flex flex-col gap-3"
                    >

                      <div className="flex items-center gap-3">

                        <img
                          src={p.image_url}
                          alt={p.title}
                          className="w-16 h-16 rounded-xl object-cover bg-gray-100"
                        />

                        <div className="flex-1 min-w-0">

                          <h3 className="font-semibold text-sm text-gray-900 truncate">
                            {p.title}
                          </h3>

                          <p className="mt-0.5 text-[11px] font-bold tracking-wide text-indigo-700">
                            {getProductCode(
                              p.id
                            )}
                          </p>

                          <p className="text-[11px] text-gray-500">
                            {[p.garment_category || p.shirt_type || 'T-shirt', p.gsm ? `${p.gsm} GSM` : null, p.audience || 'Male', p.shirt_type && p.garment_category && p.shirt_type !== p.garment_category ? p.shirt_type : null].filter(Boolean).join(' · ')}
                          </p>

                          <p className="text-sm font-bold mt-0.5">
                            LKR{' '}
                            {Number(
                              p.price ||
                                0
                            ).toLocaleString()}
                          </p>
                          <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${p.is_active === false ? 'bg-gray-100 text-gray-600' : 'bg-emerald-50 text-emerald-700'}`}>{p.is_active === false ? 'Hidden from shop' : 'Active'}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleEditProduct(p)}
                          className="rounded-lg p-2 text-indigo-700 hover:bg-indigo-50"
                          title="Edit product"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDeleteProduct(
                              p.id
                            )
                          }
                          className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
                          title="Delete T-shirt"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Size Stock */}
                      <div className="border-t pt-2.5">

                        <div className="flex items-center justify-between mb-1.5">

                          <span className="text-[11px] font-medium text-gray-500">
                            Tap size to toggle stock:
                          </span>

                          <span className="text-[11px] text-gray-400">
                            {availSizes.length}/5 in stock
                          </span>
                        </div>

                        <div className="flex gap-1.5">

                          {ALL_SIZES.map(
                            (size) => {
                              const inStock =
                                availSizes.includes(
                                  size
                                )

                              return (
                                <button
                                  type="button"
                                  key={size}
                                  onClick={() =>
                                    handleToggleProductSize(
                                      p,
                                      size
                                    )
                                  }
                                  className={`flex-1 py-1 text-xs font-semibold rounded-lg border transition ${
                                    inStock
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-gray-100 text-gray-400 border-gray-200 line-through'
                                  }`}
                                >
                                  {size}
                                </button>
                              )
                            }
                          )}
                        </div>
                      </div>

                      <div className="border-t pt-2.5">
                        <span className="text-[11px] font-medium text-gray-500">Colour stock:</span>
                        {colorStock.length === 0 ? (
                          <p className="mt-1 text-[11px] text-gray-400">Not set</p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {colorStock.map((item) => {
                              const color = colorOptions.find((entry) => String(entry.id) === String(item.color_option_id))
                              const isAlert = Number(item.quantity) <= Number(item.low_stock_threshold)
                              return (
                                <span key={item.color_option_id} className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold ${isAlert ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-700'}`}>
                                  {color?.name || 'Colour'} · {item.quantity}{isAlert && <ShieldAlert className="h-3 w-3" />}
                                </span>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
            </div>
          </div>
        </div>
      )}

      {printOrder && <section className="print-order-sheet hidden" aria-label="Order label print layout">
        <header className="border-b-2 border-black pb-2 text-center">
          <h1 className="text-xl font-black uppercase tracking-wide">Janu Print | Fab</h1>
          <p className="mt-1 whitespace-pre-wrap">{shopSettings.business_address || 'Company address not set in Admin Settings'}</p>
          <p>{shopSettings.contact_phone || shopSettings.whatsapp_number || 'Company phone not set'}</p>
          {shopSettings.contact_email && <p>{shopSettings.contact_email}</p>}
        </header>
        <div className="border-b border-black py-2">
          <p className="font-bold">ORDER #{String(printOrder.id).slice(0, 8).toUpperCase()}</p>
          <p>{printOrder.created_at ? new Date(printOrder.created_at).toLocaleString() : ''}</p>
        </div>
        <section className="border-b border-black py-2">
          <h2 className="font-bold uppercase">Deliver to</h2>
          <p className="mt-1 font-semibold">{printOrder.customer_name || 'Customer'}</p>
          <p>{printOrder.phone || printOrder.customer_phone || 'Phone not provided'}</p>
          <p className="whitespace-pre-wrap">{printOrder.address || printOrder.shipping_address || 'Address not provided'}</p>
        </section>
        <section className="py-2">
          <h2 className="border-b border-black pb-1 font-bold uppercase">Order contents</h2>
          <div className="space-y-2 pt-2">
            {(printOrder.order_items || []).map((item, index) => {
              const product = products.find((entry) => String(entry.id) === String(item.product_id))
              const title = getOrderItemDisplayTitle(item) || product?.title || 'Ordered item'
              const quantity = Math.max(1, Number(item.quantity) || 1)
              const unitPrice = Number(item.unit_price ?? item.price) || 0
              return <article key={item.id || `${item.product_id}-${index}`} className="break-inside-avoid border-b border-dashed border-gray-500 pb-1.5">
                <p className="font-bold">{quantity} × {title}</p>
                {(item.size || item.color || product?.gsm || product?.garment_category) && <p>{[item.size && `Size ${item.size}`, item.color && `Colour ${item.color}`, product?.gsm && `${product.gsm} GSM`, product?.garment_category].filter(Boolean).join(' · ')}</p>}
                {getOrderItemPrintRequirements(item) && <p>Print: {getOrderItemPrintRequirements(item)}</p>}
                {(item.custom_notes || item.notes) && <p>Note: {item.custom_notes || item.notes}</p>}
                <p className="text-right">LKR {(unitPrice * quantity).toLocaleString()}</p>
              </article>
            })}
          </div>
        </section>
        {printOrder.notes && <section className="border-t border-black py-2"><strong>Order note:</strong> {printOrder.notes}</section>}
        <footer className="mt-1 border-t-2 border-black pt-2 text-right">
          <p className="text-xs">{String(printOrder.payment_status || 'pending').replaceAll('_', ' ')}</p>
          <p className="text-lg font-black">TOTAL LKR {Number(printOrder.pricing_snapshot?.total_price ?? printOrder.total_amount ?? 0).toLocaleString()}</p>
        </footer>
      </section>}
    </div>
  )
}
