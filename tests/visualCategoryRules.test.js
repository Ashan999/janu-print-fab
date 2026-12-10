import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getActiveFitModels,
  getActiveMainCategories,
  getActiveNeckStyles,
  isProductVisibleInVisualCategories,
  matchesSelectedFitModels,
} from '../src/lib/visualCategoryRules.js'

const categories = [
  { id: 'shirts', group_type: 'main_category', label: 'T-Shirts', is_active: true, sort_order: 10 },
  { id: 'crops', group_type: 'main_category', label: 'Crop Tops', is_active: true, sort_order: 20 },
  { id: 'sweatshirts', group_type: 'main_category', label: 'Sweatshirts', is_active: true, sort_order: 30 },
  { id: 'hidden', group_type: 'main_category', label: 'Hidden', is_active: false, sort_order: 40 },
  { id: 'fit-shirt-regular', group_type: 'fit_model', label: 'Regular Fit T-Shirt', parent_id: 'shirts', is_active: true, sort_order: 10 },
  { id: 'fit-shirt-oversized', group_type: 'fit_model', label: 'Oversized T-Shirt', parent_id: 'shirts', is_active: true, sort_order: 20 },
  { id: 'fit-crop-boxy', group_type: 'fit_model', label: 'Boxy Crop Top', parent_id: 'crops', is_active: true, sort_order: 20 },
  { id: 'fit-sweat-regular', group_type: 'fit_model', label: 'Regular Sweatshirt', parent_id: 'sweatshirts', is_active: true, sort_order: 10 },
  { id: 'fit-disabled', group_type: 'fit_model', label: 'Disabled Fit', parent_id: 'shirts', is_active: false, sort_order: 30 },
  { id: 'neck-crew', group_type: 'shirt_type', label: 'Crew neck', parent_id: 'shirts', is_active: true, sort_order: 10 },
  { id: 'neck-v', group_type: 'shirt_type', label: 'V-neck', parent_id: null, is_active: true, sort_order: 20 },
  { id: 'neck-polo', group_type: 'shirt_type', label: 'Polo', parent_id: null, is_active: true, sort_order: 30 },
  { id: 'neck-henley', group_type: 'shirt_type', label: 'Henley', parent_id: null, is_active: true, sort_order: 40 },
  { id: 'neck-scoop', group_type: 'shirt_type', label: 'Scoop neck', parent_id: null, is_active: true, sort_order: 50 },
  { id: 'neck-inactive', group_type: 'shirt_type', label: 'Inactive Neck', parent_id: null, is_active: false, sort_order: 60 },
]

test('keeps all three active clothing cards visible regardless of product counts', () => {
  assert.deepEqual(
    getActiveMainCategories(categories).map((item) => item.label),
    ['T-Shirts', 'Crop Tops', 'Sweatshirts'],
  )
})

test('returns only each category’s active fit/models', () => {
  assert.deepEqual(
    getActiveFitModels(categories, 'shirts').map((item) => item.label),
    ['Regular Fit T-Shirt', 'Oversized T-Shirt'],
  )
  assert.deepEqual(getActiveFitModels(categories, 'crops').map((item) => item.label), ['Boxy Crop Top'])
  assert.deepEqual(getActiveFitModels(categories, 'sweatshirts').map((item) => item.label), ['Regular Sweatshirt'])
})

test('keeps neck styles separate from fit/model options', () => {
  assert.deepEqual(
    getActiveNeckStyles(categories).map((item) => item.label),
    ['Crew neck', 'V-neck', 'Polo', 'Henley', 'Scoop neck'],
  )
  assert.equal(getActiveFitModels(categories, 'shirts').some((item) => item.label === 'Crew neck'), false)
})

test('supports categories created in Supabase without frontend category constants', () => {
  const managedCategories = [
    { id: 'managed-main', group_type: 'main_category', label: 'Zip Hoodies', is_active: true, sort_order: 10 },
    { id: 'managed-fit', group_type: 'fit_model', label: 'Full Zip', parent_id: 'managed-main', is_active: true, sort_order: 10 },
    { id: 'managed-neck', group_type: 'shirt_type', label: 'Crew neck', is_active: true, sort_order: 10 },
  ]

  assert.deepEqual(getActiveMainCategories(managedCategories).map((item) => item.label), ['Zip Hoodies'])
  assert.deepEqual(getActiveFitModels(managedCategories, 'managed-main').map((item) => item.label), ['Full Zip'])
  assert.equal(isProductVisibleInVisualCategories({
    main_category: 'Zip Hoodies',
    fit_model: 'Full Zip',
    shirt_type: 'Crew neck',
  }, managedCategories), true)
  assert.equal(isProductVisibleInVisualCategories({
    main_category: 'Zip Hoodies',
    fit_model: 'Unknown Fit',
    shirt_type: 'Crew neck',
  }, managedCategories), false)
})

test('preserves legacy T-Shirt products without a fit/model and validates assigned models', () => {
  assert.equal(isProductVisibleInVisualCategories({ shirt_type: 'Crew neck' }, categories), true)
  assert.equal(isProductVisibleInVisualCategories({
    main_category: 'T-Shirts',
    fit_model: 'Regular Fit T-Shirt',
    shirt_type: 'V-neck',
  }, categories), true)
  assert.equal(isProductVisibleInVisualCategories({
    main_category: 'Crop Tops',
    fit_model: 'Boxy Crop Top',
    shirt_type: 'Crew neck',
  }, categories), true)
  assert.equal(isProductVisibleInVisualCategories({
    main_category: 'Sweatshirts',
    fit_model: 'Regular Sweatshirt',
    shirt_type: 'Crew neck',
  }, categories), true)
  assert.equal(isProductVisibleInVisualCategories({
    main_category: 'T-Shirts',
    fit_model: 'Disabled Fit',
    shirt_type: 'Crew neck',
  }, categories), false)
  assert.equal(isProductVisibleInVisualCategories({
    main_category: 'Hidden',
    shirt_type: 'Crew neck',
  }, categories), false)
  assert.equal(isProductVisibleInVisualCategories({
    main_category: 'T-Shirts',
    shirt_type: 'Inactive Neck',
  }, categories), false)
  assert.equal(isProductVisibleInVisualCategories({
    main_category: 'T-Shirts',
    shirt_type: 'Deleted Neck Style',
  }, categories), false)
})

test('matches any selected fit/model and shows all fits when none are selected', () => {
  const regularCrop = { fit_model: 'Regular Crop Top' }
  const boxyCrop = { fit_model: 'Boxy Crop Top' }
  const oversizedCrop = { fit_model: 'Oversized Crop Top' }

  assert.equal(matchesSelectedFitModels(regularCrop, []), true)
  assert.equal(matchesSelectedFitModels(regularCrop, ['Regular Crop Top', 'Boxy Crop Top']), true)
  assert.equal(matchesSelectedFitModels(boxyCrop, ['Regular Crop Top', 'Boxy Crop Top']), true)
  assert.equal(matchesSelectedFitModels(oversizedCrop, ['Regular Crop Top', 'Boxy Crop Top']), false)
  assert.equal(matchesSelectedFitModels({}, ['Regular Crop Top', 'Boxy Crop Top']), false)
})
