import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  isValidProductSlug,
  makeBulkProductPayload,
  makeGeneratedProductSlug,
  resolveProductSlugForWrite,
} from '../src/lib/productSlug.js'

const migration = await readFile(new URL('../supabase/review/202612230001_product_seo_fields.sql', import.meta.url), 'utf8')

test('new product creation generates a normalized, valid, ID-stable slug when blank', () => {
  assert.equal(makeGeneratedProductSlug('  Custom T-shirt!!! ', 'abc-123'), 'custom-t-shirt-abc-123')
  assert.equal(isValidProductSlug(makeGeneratedProductSlug('!!!', 'abc-123')), true)
  assert.equal(resolveProductSlugForWrite({ requestedSlug: ' Custom  Tee! ' }), 'custom-tee')
  assert.equal(resolveProductSlugForWrite({ requestedSlug: '' }), '') // DB creates it after ID allocation.
})

test('generated slug IDs prevent collisions and SQL enforces uniqueness', () => {
  const slugs = [makeGeneratedProductSlug('Same title', 'id-1'), makeGeneratedProductSlug('Same title', 'id-2')]
  assert.equal(new Set(slugs).size, 2)
  assert.match(migration, /create unique index if not exists products_slug_unique on public\.products \(slug\)/)
})

test('existing product edits preserve the stored slug and reject URL changes', () => {
  const stored = 'original-title-product-id'
  assert.equal(resolveProductSlugForWrite({ requestedSlug: '', existingSlug: stored }), stored)
  assert.equal(resolveProductSlugForWrite({ requestedSlug: stored, existingSlug: stored }), stored)
  assert.throws(() => resolveProductSlugForWrite({ requestedSlug: 'new-title', existingSlug: stored }), /cannot change/)
  assert.match(migration, /new\.slug := old\.slug;/)
  assert.match(migration, /Product slugs are immutable after creation/)
})

test('partially failed admin save retry can reuse the stored slug', () => {
  // The first successful product write stores the DB-generated slug in editor state.
  const firstSavedSlug = makeGeneratedProductSlug('Retry item', 'retry-id')
  const retryPayloadSlug = resolveProductSlugForWrite({ requestedSlug: firstSavedSlug, existingSlug: firstSavedSlug })
  assert.equal(retryPayloadSlug, firstSavedSlug)
  // A stale/blank editor state remains safe because UPDATE trigger retains OLD.slug.
  assert.match(migration, /if new\.slug is null or btrim\(new\.slug\) = '' then\s+new\.slug := old\.slug;/)
})

test('bulk insert and retry preserve product ID and omit slug from upsert payload', () => {
  const settings = { category: 'Graphic', mainCategory: 'T-Shirts', fitModel: 'Classic', shirtType: 'Crew neck', price: 2200, selectedSizes: ['M'], keywords: [], isProductActive: true }
  const first = makeBulkProductPayload({ productId: 'queue-product-id', item: { title: 'Original title' }, settings, mainImageUrl: 'image-a' })
  const retry = makeBulkProductPayload({ productId: 'queue-product-id', item: { title: 'Edited retry title' }, settings, mainImageUrl: 'image-b' })
  assert.equal(first.id, retry.id)
  assert.equal(first.title, 'Original title')
  assert.equal(retry.title, 'Edited retry title')
  assert.equal(Object.hasOwn(first, 'slug'), false)
  assert.equal(Object.hasOwn(retry, 'slug'), false)
})

test('SQL generates only on insert, handles blank updates and validates slugs', () => {
  assert.match(migration, /INSERT only: generate a stable title \+ ID slug/)
  assert.match(migration, /normalized_slug !~ '\^\[a-z0-9\]/)
  assert.match(migration, /new\.slug !~ '\^\[a-z0-9\]/)
})
