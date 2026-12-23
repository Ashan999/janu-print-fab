import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ORIGIN = 'https://januprint.lk'

export function isPublicProduct(product) {
  return product?.is_active !== false && product?.is_published === true
    && typeof product.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.slug)
}

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

export function productMetadata(product) {
  const title = String(product.seo_title || `${product.title} | Janu Print Fab`).trim()
  const description = String(product.seo_description || product.description || `View ${product.title} from Janu Print Fab. Explore available sizes, colours and product details.`).trim()
  const url = `${ORIGIN}/products/${product.slug}/`
  return { title, description, url }
}

export function productJsonLd(product) {
  const meta = productMetadata(product)
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${meta.url}#product`,
    name: product.title,
    description: meta.description,
    url: meta.url,
    image: [...new Set([product.image_url, ...(product.product_images || []).map((row) => row.image_url)].filter(Boolean))],
    sku: String(product.id),
    brand: { '@type': 'Brand', name: 'Janu Print | Fab' },
  }
  if (Number(product.price) > 0) {
    schema.offers = {
      '@type': 'Offer',
      url: meta.url,
      priceCurrency: 'LKR',
      price: Number(product.price),
      availability: product.out_of_stock ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
    }
  }
  return schema
}

export function buildSitemap(products) {
  const urls = [
    `${ORIGIN}/`,
    `${ORIGIN}/international-shipping.html`,
    ...products.filter(isPublicProduct).map((product) => `${ORIGIN}/products/${product.slug}/`),
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...new Set(urls)].map((url) => `  <url><loc>${escapeHtml(url)}</loc></url>`).join('\n')}\n</urlset>\n`
}

export function makeProductHtml(template, product) {
  const meta = productMetadata(product)
  const jsonLd = JSON.stringify(productJsonLd(product)).replace(/</g, '\\u003c')
  const image = product.image_url || `${ORIGIN}/janu-print-fab.png`
  const productNoscript = `<noscript><main><h1>${escapeHtml(product.title)}</h1><p>${escapeHtml(meta.description)}</p>${product.image_url ? `<img src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.title)}" width="640">` : ''}</main></noscript>`
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/i, `<meta name="description" content="${escapeHtml(meta.description)}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/>/i, `<link rel="canonical" href="${meta.url}" />`)
    .replace(/<meta property="og:url" content="[^"]*"\s*\/>/i, `<meta property="og:url" content="${meta.url}" />`)
    .replace(/<meta property="og:title" content="[^"]*"\s*\/>/i, `<meta property="og:title" content="${escapeHtml(meta.title)}" />`)
    .replace(/<meta property="og:description" content="[^"]*"\s*\/>/i, `<meta property="og:description" content="${escapeHtml(meta.description)}" />`)
    .replace(/<meta property="og:image" content="[^"]*"\s*\/>/i, `<meta property="og:image" content="${escapeHtml(image)}" />`)
    .replace(/<meta property="og:image:alt" content="[^"]*"\s*\/>/i, `<meta property="og:image:alt" content="${escapeHtml(product.title)}" />`)
    .replace(/<meta name="twitter:title" content="[^"]*"\s*\/>/i, `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`)
    .replace(/<meta name="twitter:description" content="[^"]*"\s*\/>/i, `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`)
    .replace(/<meta name="twitter:image" content="[^"]*"\s*\/>/i, `<meta name="twitter:image" content="${escapeHtml(image)}" />`)
    .replace(/<meta property="og:type" content="[^"]*"\s*\/>/i, '<meta property="og:type" content="product" />')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/i, `<script type="application/ld+json">${jsonLd}</script>`)
    .replace('</body>', `${productNoscript}\n</body>`)
  return html
}

async function fetchProducts() {
  const localProductsFile = process.env.JPF_SEO_PRODUCTS_FILE
  if (localProductsFile) {
    const localProducts = JSON.parse(await fs.readFile(path.resolve(localProductsFile), 'utf8'))
    if (!Array.isArray(localProducts)) throw new Error('JPF_SEO_PRODUCTS_FILE must contain a JSON array.')
    console.log(`Using local SEO product fixture: ${path.resolve(localProductsFile)}`)
    return localProducts
  }

  const url = process.env.VITE_SUPABASE_URL || 'https://vwgvankgqybuqnbbkalk.supabase.co'
  const key = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_1cyVnqoRnnK90rx9NHsf6w_0IFlViCd'
  const endpoint = new URL('/rest/v1/products', url)
  endpoint.searchParams.set('select', 'id,title,slug,is_active,is_published,description,seo_title,seo_description,price,image_url,available_sizes,shirt_type,gsm')
  endpoint.searchParams.set('is_active', 'eq.true')
  endpoint.searchParams.set('is_published', 'eq.true')
  endpoint.searchParams.set('order', 'slug.asc')
  const products = []
  for (let offset = 0; ; offset += 1000) {
    const response = await fetch(endpoint, { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${offset}-${offset + 999}` } })
    if (!response.ok) throw new Error(`Supabase product query returned HTTP ${response.status}: ${await response.text()}`)
    const batch = await response.json()
    products.push(...batch)
    if (batch.length < 1000) break
  }
  const ids = products.map((product) => product.id).filter((id) => /^[a-zA-Z0-9-]+$/.test(String(id)))
  if (!ids.length) return products
  const related = async (table, select, required = false) => {
    const query = new URL(`/rest/v1/${table}`, url)
    query.searchParams.set('select', select)
    query.searchParams.set('product_id', `in.(${ids.join(',')})`)
    const result = await fetch(query, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!result.ok) {
      if (required) throw new Error(`Supabase ${table} query returned HTTP ${result.status}`)
      return []
    }
    return result.json()
  }
  const [images, variantStock, colorStock, garmentStock, pricingRules] = await Promise.all([
    related('product_images', 'product_id,image_url,role,sort_order'),
    related('product_stock_variants', 'product_id,quantity', true),
    related('product_color_stock', 'product_id,quantity', true),
    (async () => {
      const query = new URL('/rest/v1/garment_stock_variants', url)
      query.searchParams.set('select', 'category,gsm,quantity')
      const result = await fetch(query, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
      if (!result.ok) throw new Error(`Supabase garment_stock_variants query returned HTTP ${result.status}`)
      return result.json()
    })(),
    (async () => {
      const query = new URL('/rest/v1/pricing_rules', url)
      query.searchParams.set('select', 'id,rule_type,product_id,t_shirt_type,price,created_at,is_active')
      query.searchParams.set('is_active', 'eq.true')
      const result = await fetch(query, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
      if (!result.ok) throw new Error(`Supabase pricing_rules query returned HTTP ${result.status}`)
      return result.json()
    })(),
  ])
  return products.map((product) => {
    const ownVariants = variantStock.filter((row) => String(row.product_id) === String(product.id))
    const ownColors = colorStock.filter((row) => String(row.product_id) === String(product.id))
    const category = product.shirt_type || product.garment_category || 'Crew neck'
    const sharedRows = garmentStock.filter((row) => row.category === category && Number(row.gsm) === Number(product.gsm || 0))
    const stockRows = sharedRows.length ? sharedRows : ownVariants.length ? ownVariants : ownColors
    const baseRules = pricingRules.filter((rule) => ['tshirt', 'tshirt_base'].includes(rule.rule_type)).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
    const productRule = baseRules.find((rule) => String(rule.product_id) === String(product.id))
    const typeRules = baseRules.filter((rule) => !rule.product_id && (!rule.t_shirt_type || String(rule.t_shirt_type).toLowerCase() === String(product.shirt_type || '').toLowerCase()))
      .sort((a, b) => Number(Boolean(b.t_shirt_type)) - Number(Boolean(a.t_shirt_type)) || new Date(b.created_at || 0) - new Date(a.created_at || 0))
    const typeRule = typeRules[0]
    const pricingRule = productRule || typeRule
    return {
      ...product,
      product_images: images.filter((image) => String(image.product_id) === String(product.id)).sort((a, b) => a.sort_order - b.sort_order),
      out_of_stock: stockRows.length > 0 && stockRows.every((row) => Number(row.quantity) <= 0),
      price: pricingRule ? Number(pricingRule.price) : Number(product.price),
    }
  })
}

async function main() {
  const dist = path.resolve('dist')
  const template = await fs.readFile(path.join(dist, 'index.html'), 'utf8')
  await fs.rm(path.join(dist, 'products'), { recursive: true, force: true })
  await fs.writeFile(path.join(dist, '404.html'), '<!doctype html><html lang="en-LK"><meta charset="utf-8"><meta name="robots" content="noindex,follow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Product unavailable | Janu Print Fab</title><main><h1>Product unavailable</h1><p>This product page is no longer available.</p><a href="/">Browse products</a></main></html>')
  let products
  try {
    products = await fetchProducts()
  } catch (error) {
    throw new Error(`SEO product generation requires the reviewed Supabase schema and a successful public catalogue query. No partial sitemap was written. ${error.message}`)
  }
  const eligible = products.filter(isPublicProduct)
  for (const product of eligible) {
    const folder = path.join(dist, 'products', product.slug)
    await fs.mkdir(folder, { recursive: true })
    await fs.writeFile(path.join(folder, 'index.html'), makeProductHtml(template, product))
  }
  await fs.writeFile(path.join(dist, 'sitemap.xml'), buildSitemap(eligible))
  console.log(`Generated ${eligible.length} public product pages and sitemap entries.`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
