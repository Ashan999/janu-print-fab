import { supabase } from './supabase'

export const MAIN_CATEGORY_GROUP = 'main_category'
export const STYLE_CATEGORY_GROUP = 'shirt_type'

export async function loadVisualCategories() {
  const { data, error } = await supabase.from('category_settings')
    .select('id,group_type,label,is_active,sort_order,parent_id,subtitle,image_url')
    .order('sort_order', { ascending: true })
  if (error) throw error
  return data || []
}

export function getActiveMainCategories(rows = []) {
  return rows.filter((row) => row.group_type === MAIN_CATEGORY_GROUP && row.is_active)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
}

export function getActiveSubStyles(rows = [], parentId) {
  return rows.filter((row) => row.group_type === STYLE_CATEGORY_GROUP &&
    String(row.parent_id || '') === String(parentId || '') && row.is_active)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
}

export async function uploadCategoryImage(file) {
  if (!file) throw new Error('Choose an image first.')
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Use a PNG, JPG or WEBP image.')
  }
  if (file.size > 5 * 1024 * 1024) throw new Error('Category images must be 5 MB or smaller.')
  const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
  const path = `category-icons/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('gallery-images')
    .upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false })
  if (error) throw error
  const { data } = supabase.storage.from('gallery-images').getPublicUrl(path)
  if (!data?.publicUrl) throw new Error('Could not create public image URL.')
  return data.publicUrl
}
