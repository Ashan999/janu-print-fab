import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { buildSitemap, isPublicProduct, makeProductHtml, productJsonLd } from '../scripts/product-pages.mjs'

const template = `<!doctype html><html><head><meta name="description" content="Home description" /><meta name="robots" content="index, follow" /><link rel="canonical" href="https://januprint.lk/" /><meta property="og:type" content="website" /><meta property="og:url" content="https://januprint.lk/" /><meta property="og:title" content="Home" /><meta property="og:description" content="Home description" /><meta property="og:image" content="https://januprint.lk/janu-print-fab.png" /><meta property="og:image:alt" content="Janu Print" /><meta name="twitter:title" content="Home" /><meta name="twitter:description" content="Home description" /><meta name="twitter:image" content="https://januprint.lk/janu-print-fab.png" /><title>Home</title><script type="application/ld+json">{"@type":"Organization"}</script></head><body><div id="root"></div></body></html>`
const published = { id: 'p-1', slug: 'custom-t-shirt', title: 'Custom T-shirt', description: 'A custom shirt', seo_title: 'Custom T-shirt in Sri Lanka', seo_description: 'Create a custom shirt.', price: 2400, image_url: 'https://images.example/shirt.jpg', is_active: true, is_published: true, out_of_stock: true }

test('builds a crawlable static product document with unique metadata and OutOfStock schema', async () => {
  const html = makeProductHtml(template, published)
  const directory = await mkdtemp(path.join(os.tmpdir(), 'jpf-product-'))
  try {
    const output = path.join(directory, 'index.html')
    await writeFile(output, html)
    const generated = await readFile(output, 'utf8')
    assert.match(generated, /<title>Custom T-shirt in Sri Lanka<\/title>/)
    assert.match(generated, /<link rel="canonical" href="https:\/\/januprint\.lk\/products\/custom-t-shirt\/" \/>/)
    assert.match(generated, /og:image" content="https:\/\/images\.example\/shirt\.jpg"/)
    assert.match(generated, /<h1>Custom T-shirt<\/h1>/)
    assert.equal((generated.match(/rel="canonical"/g) || []).length, 1)
    assert.equal(productJsonLd(published).offers.availability, 'https://schema.org/OutOfStock')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('sitemap includes only active, published products with valid slugs', () => {
  const products = [
    published,
    { ...published, id: 'p-2', slug: 'hidden-shirt', is_published: false },
    { ...published, id: 'p-3', slug: 'inactive-shirt', is_active: false },
    { ...published, id: 'p-4', slug: 'bad/slug' },
  ]
  assert.equal(isPublicProduct(published), true)
  const sitemap = buildSitemap(products)
  assert.match(sitemap, /https:\/\/januprint\.lk\/products\/custom-t-shirt\//)
  assert.doesNotMatch(sitemap, /hidden-shirt|inactive-shirt|bad\/slug/)
  assert.match(sitemap, /https:\/\/januprint\.lk\/international-shipping\.html/)
})
