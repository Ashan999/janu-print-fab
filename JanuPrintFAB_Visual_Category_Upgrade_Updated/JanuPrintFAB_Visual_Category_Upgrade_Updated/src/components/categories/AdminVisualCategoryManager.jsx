import React, { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Upload, ChevronDown, ChevronRight } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { loadVisualCategories, uploadCategoryImage, MAIN_CATEGORY_GROUP, STYLE_CATEGORY_GROUP } from '../../lib/visualCategories'

export default function AdminVisualCategoryManager({ onChanged }) {
  const [rows, setRows] = useState([])
  const [expanded, setExpanded] = useState('')
  const [mainName, setMainName] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [drafts, setDrafts] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mains = useMemo(() => rows.filter((r) => r.group_type === MAIN_CATEGORY_GROUP), [rows])
  const children = (id) => rows.filter((r) => r.group_type === STYLE_CATEGORY_GROUP && String(r.parent_id) === String(id))

  async function refresh() {
    const next = await loadVisualCategories()
    setRows(next)
    if (!expanded) setExpanded(next.find((r) => r.group_type === MAIN_CATEGORY_GROUP)?.id || '')
  }
  useEffect(() => { refresh().catch((e) => setError(e.message)) }, [])

  async function run(action) {
    setBusy(true); setError('')
    try { await action(); await refresh(); onChanged?.() }
    catch (e) { setError(e.message || 'Could not save category.') }
    finally { setBusy(false) }
  }
  async function addMain(e) {
    e.preventDefault()
    const label = mainName.trim()
    if (!label) return
    await run(async () => {
      const { error } = await supabase.from('category_settings').insert({
        group_type: MAIN_CATEGORY_GROUP, label, subtitle: subtitle.trim() || null,
        parent_id: null, is_active: true, sort_order: mains.length * 10 + 10,
      })
      if (error) throw error
      setMainName(''); setSubtitle('')
    })
  }
  async function addStyle(parentId) {
    const label = String(drafts[parentId] || '').trim()
    if (!label) return
    await run(async () => {
      const { error } = await supabase.from('category_settings').insert({
        group_type: STYLE_CATEGORY_GROUP, label, parent_id: parentId,
        is_active: true, sort_order: children(parentId).length * 10 + 10,
      })
      if (error) throw error
      setDrafts((s) => ({ ...s, [parentId]: '' }))
    })
  }
  async function toggle(row) {
    await run(async () => {
      const { error } = await supabase.from('category_settings').update({ is_active: !row.is_active }).eq('id', row.id)
      if (error) throw error
    })
  }
  async function image(row, file) {
    if (!file) return
    await run(async () => {
      const image_url = await uploadCategoryImage(file)
      const { error } = await supabase.from('category_settings').update({ image_url }).eq('id', row.id)
      if (error) throw error
    })
  }
  async function remove(row) {
    const prompt = row.group_type === MAIN_CATEGORY_GROUP
      ? `Delete "${row.label}" and its sub-styles? Products must be reassigned to remain visible.`
      : `Delete style "${row.label}"?`
    if (!window.confirm(prompt)) return
    await run(async () => {
      const { error } = await supabase.from('category_settings').delete().eq('id', row.id)
      if (error) throw error
    })
  }

  return <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
    <div><h2 className="font-bold text-gray-900">Visual Product Categories</h2>
      <p className="mt-1 text-xs text-gray-500">Manage main categories and their styles. Audience and T-shirt colours remain separate.</p></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <form onSubmit={addMain} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <input required maxLength={60} value={mainName} onChange={(e) => setMainName(e.target.value)} placeholder="Main category e.g. Crop Tops" className="min-h-10 rounded-lg border px-3 text-sm"/>
      <input maxLength={100} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Optional subtitle" className="min-h-10 rounded-lg border px-3 text-sm"/>
      <button disabled={busy} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 text-sm font-semibold text-white"><Plus size={16}/> Add main</button>
    </form>
    <div className="space-y-3">{mains.map((main) => {
      const open = expanded === main.id
      return <div key={main.id} className="overflow-hidden rounded-xl border border-gray-200">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <button type="button" onClick={() => setExpanded(open ? '' : main.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            {open ? <ChevronDown size={17}/> : <ChevronRight size={17}/>}
            {main.image_url ? <img src={main.image_url} alt="" className="h-11 w-11 rounded-lg bg-gray-50 object-contain"/> : <span className="grid h-11 w-11 place-items-center rounded-lg bg-gray-100 text-xs">IMG</span>}
            <span className="min-w-0"><strong className="block truncate text-sm">{main.label}</strong><small className="text-gray-500">{children(main.id).length} styles · {main.is_active ? 'ON' : 'OFF'}</small></span>
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-semibold"><Upload size={14}/> Image<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => image(main, e.target.files?.[0])}/></label>
          <button type="button" disabled={busy} onClick={() => toggle(main)} className={`rounded-lg px-3 py-2 text-xs font-bold ${main.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>{main.is_active ? 'ON' : 'OFF'}</button>
          <button type="button" disabled={busy} onClick={() => remove(main)} className="rounded-lg p-2 text-red-600"><Trash2 size={16}/></button>
        </div>
        {open && <div className="space-y-3 border-t bg-gray-50 p-3">
          <form onSubmit={(e) => { e.preventDefault(); addStyle(main.id) }} className="flex gap-2">
            <input required maxLength={60} value={drafts[main.id] || ''} onChange={(e) => setDrafts((s) => ({ ...s, [main.id]: e.target.value }))} placeholder={`Add style under ${main.label}`} className="min-h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm"/>
            <button disabled={busy} className="rounded-lg bg-gray-900 px-3 text-white"><Plus size={16}/></button>
          </form>
          <div className="grid gap-2 sm:grid-cols-2">{children(main.id).map((child) => <div key={child.id} className="flex items-center gap-2 rounded-lg border bg-white p-2">
            {child.image_url ? <img src={child.image_url} alt="" className="h-10 w-10 rounded-lg object-contain"/> : <span className="h-10 w-10 rounded-lg bg-gray-100"/>}
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{child.label}</span>
            <label className="cursor-pointer p-1 text-gray-500" title="Upload style image"><Upload size={15}/><input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => image(child, e.target.files?.[0])}/></label>
            <button type="button" disabled={busy} onClick={() => toggle(child)} className={`rounded px-2 py-1 text-[11px] font-bold ${child.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>{child.is_active ? 'ON' : 'OFF'}</button>
            <button type="button" disabled={busy} onClick={() => remove(child)} className="p-1 text-red-600"><Trash2 size={14}/></button>
          </div>)}</div>
        </div>}
      </div>
    })}</div>
  </section>
}
