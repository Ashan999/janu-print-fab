import { supabase } from './supabase'

export {
  DEFAULT_MAIN_CATEGORY,
  FIT_MODEL_GROUP,
  MAIN_CATEGORY_GROUP,
  NECK_STYLE_GROUP,
  STYLE_CATEGORY_GROUP,
  getActiveFitModels,
  getActiveMainCategories,
  getActiveNeckStyles,
  isProductVisibleInVisualCategories,
} from './visualCategoryRules'

export async function loadVisualCategories() {
  const { data, error } = await supabase
    .from('category_settings')
    .select('id,group_type,label,is_active,sort_order,parent_id,subtitle,image_url')
    .order('sort_order', { ascending: true })
  if (error) throw error
  return data || []
}

export async function uploadCategoryImage(file) {
  if (!file) throw new Error('Choose an image first.')
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Use a PNG, JPG or WEBP image.')
  }
  if (file.size > 5 * 1024 * 1024) throw new Error('Category images must be 5 MB or smaller.')
  const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
  const path = `category-icons/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage
    .from('gallery-images')
    .upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false })
  if (error) throw error
  const { data } = supabase.storage.from('gallery-images').getPublicUrl(path)
  if (!data?.publicUrl) throw new Error('Could not create public image URL.')
  return data.publicUrl
}
