import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Plus, Save, Trash2, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { loadVisualCategories, uploadCategoryImage } from '../../lib/visualCategories'
import {
  DEFAULT_MAIN_CATEGORY,
  FIT_MODEL_GROUP,
  MAIN_CATEGORY_GROUP,
  NECK_STYLE_GROUP,
} from '../../lib/visualCategoryRules'
import { useLang } from '../../i18n/LanguageContext'

export default function AdminVisualCategoryManager({ onChanged }) {
  const [rows, setRows] = useState([])
  const [expanded, setExpanded] = useState('')
  const [mainName, setMainName] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [subtitleDrafts, setSubtitleDrafts] = useState({})
  const [styleDrafts, setStyleDrafts] = useState({})
  const [neckStyleDraft, setNeckStyleDraft] = useState('')
  const [labelDrafts, setLabelDrafts] = useState({})
  const [editingLabelId, setEditingLabelId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { t } = useLang()
  const mains = useMemo(() => rows.filter((row) => row.group_type === MAIN_CATEGORY_GROUP), [rows])
  const neckStyles = useMemo(() => rows
    .filter((row) => row.group_type === NECK_STYLE_GROUP)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)), [rows])

  const refresh = useCallback(async () => {
    const next = await loadVisualCategories()
    setRows(next)
    setExpanded((current) => current || next.find((row) => row.group_type === MAIN_CATEGORY_GROUP)?.id || '')
  }, [])

  useEffect(() => {
    refresh().catch((loadError) => setError(loadError.message || 'Could not load visual categories.'))
  }, [refresh])

  const run = async (action) => {
    setBusy(true)
    setError('')
    try {
      await action()
      await refresh()
      onChanged?.()
    } catch (actionError) {
      setError(actionError.message || 'Could not save category.')
    } finally {
      setBusy(false)
    }
  }

  const children = (id) => rows.filter((row) =>
    row.group_type === FIT_MODEL_GROUP && String(row.parent_id) === String(id)
  )

  const addMain = async (event) => {
    event.preventDefault()
    const label = mainName.trim()
    if (!label) return
    if (mains.some((row) => row.label.toLocaleLowerCase() === label.toLocaleLowerCase())) {
      setError('A main category with that name already exists.')
      return
    }
    await run(async () => {
      const { error: insertError } = await supabase.from('category_settings').insert({
        group_type: MAIN_CATEGORY_GROUP,
        label,
        subtitle: subtitle.trim() || null,
        parent_id: null,
        is_active: true,
        sort_order: (mains.length + 1) * 10,
      })
      if (insertError) throw insertError
      setMainName('')
      setSubtitle('')
    })
  }

  const addFitModel = async (parentId) => {
    const label = String(styleDrafts[parentId] || '').trim()
    if (!label) return
    if (children(parentId).some((row) => row.label.toLocaleLowerCase() === label.toLocaleLowerCase())) {
      setError('A fit/model with that name already exists in this category.')
      return
    }
    await run(async () => {
      const { error: insertError } = await supabase.from('category_settings').insert({
        group_type: FIT_MODEL_GROUP,
        label,
        parent_id: parentId,
        is_active: true,
        sort_order: (children(parentId).length + 1) * 10,
      })
      if (insertError) throw insertError
      setStyleDrafts((current) => ({ ...current, [parentId]: '' }))
    })
  }

  const addNeckStyle = async (event) => {
    event.preventDefault()
    const label = neckStyleDraft.trim()
    if (!label) return
    if (neckStyles.some((row) => row.label.toLocaleLowerCase() === label.toLocaleLowerCase())) {
      setError('A neck style with that name already exists.')
      return
    }
    await run(async () => {
      const { error: insertError } = await supabase.from('category_settings').insert({
        group_type: NECK_STYLE_GROUP,
        label,
        parent_id: null,
        is_active: true,
        sort_order: (neckStyles.length + 1) * 10,
      })
      if (insertError) throw insertError
      setNeckStyleDraft('')
    })
  }

  const startLabelEdit = (row) => {
    setEditingLabelId(String(row.id))
    setLabelDrafts((current) => ({ ...current, [row.id]: row.label }))
    if (row.group_type === MAIN_CATEGORY_GROUP) setExpanded(row.id)
  }

  const saveLabel = async (event, row) => {
    event.preventDefault()
    const label = String(labelDrafts[row.id] ?? row.label).trim()
    if (!label) {
      setError('A filter name cannot be empty.')
      return
    }
    if (row.group_type === MAIN_CATEGORY_GROUP && row.label === DEFAULT_MAIN_CATEGORY) {
      setError('The default T-Shirts category name cannot be changed.')
      return
    }
    if (rows.some((item) =>
      String(item.id) !== String(row.id)
      && item.group_type === row.group_type
      && String(item.parent_id || '') === String(row.parent_id || '')
      && item.label.toLocaleLowerCase() === label.toLocaleLowerCase()
    )) {
      setError('A filter with that name already exists in this group.')
      return
    }
    if (label === row.label) {
      setEditingLabelId('')
      return
    }
    await run(async () => {
      const { error: renameError } = await supabase.rpc('rename_visual_filter_option', {
        p_category_id: String(row.id),
        p_new_label: label,
      })
      if (renameError) throw renameError
      setEditingLabelId('')
    })
  }

  const saveSubtitle = async (row) => {
    const nextSubtitle = String(subtitleDrafts[row.id] ?? row.subtitle ?? '').trim()
    if (nextSubtitle === String(row.subtitle || '')) return
    await run(async () => {
      const { error: updateError } = await supabase
        .from('category_settings')
        .update({ subtitle: nextSubtitle || null })
        .eq('id', row.id)
      if (updateError) throw updateError
    })
  }

  const toggle = async (row) => {
    await run(async () => {
      const { error: updateError } = await supabase
        .from('category_settings')
        .update({ is_active: !row.is_active })
        .eq('id', row.id)
      if (updateError) throw updateError
    })
  }

  const saveImage = async (row, file) => {
    if (!file) return
    await run(async () => {
      const imageUrl = await uploadCategoryImage(file)
      const { error: updateError } = await supabase
        .from('category_settings')
        .update({ image_url: imageUrl })
        .eq('id', row.id)
      if (updateError) throw updateError
    })
  }

  const remove = async (row) => {
    if (row.group_type === MAIN_CATEGORY_GROUP && row.label === DEFAULT_MAIN_CATEGORY) {
      setError('The default T-Shirts category cannot be deleted.')
      return
    }
    const message = t('category.deleteConfirm', { label: row.label })
    if (!window.confirm(message)) return
    await run(async () => {
      const { error: deleteError } = await supabase.from('category_settings').delete().eq('id', row.id)
      if (deleteError) throw deleteError
    })
  }

  const imageInput = (row, label) => (
    <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold">
      <Upload size={14} aria-hidden="true" />
      {label}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.currentTarget.value = ''
          if (file) void saveImage(row, file)
        }}
      />
    </label>
  )

  return (
    <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <div>
        <h2 className="font-bold text-gray-900">{t('admin.filterSettings')}</h2>
        <p className="mt-1 text-xs text-gray-500">
          {t('admin.filterSettingsHelp')}
        </p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <form onSubmit={addMain} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input
          required
          maxLength={60}
          value={mainName}
          onChange={(event) => setMainName(event.target.value)}
          placeholder={t('category.addMain')}
          className="min-h-10 rounded-lg border px-3 text-sm"
        />
        <input
          maxLength={100}
          value={subtitle}
          onChange={(event) => setSubtitle(event.target.value)}
          placeholder={t('category.subtitle')}
          className="min-h-10 rounded-lg border px-3 text-sm"
        />
        <button disabled={busy} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 text-sm font-semibold text-white disabled:opacity-50">
          <Plus size={16} aria-hidden="true" /> {t('category.addMain')}
        </button>
      </form>

      <div className="space-y-3">
        {mains.map((main) => {
          const open = expanded === main.id
          const mainFitModels = children(main.id)
          return (
            <div key={main.id} className="overflow-hidden rounded-xl border border-gray-200">
              <div className="flex flex-wrap items-center gap-2 p-3">
                <button
                  type="button"
                  onClick={() => setExpanded(open ? '' : main.id)}
                  aria-expanded={open}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  {open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                  {main.image_url
                    ? <img src={main.image_url} alt="" className="h-11 w-11 rounded-lg bg-gray-50 object-contain" />
                    : <span aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-lg bg-gray-100 text-xs">IMG</span>}
                  <span className="min-w-0">
                    <strong className="block truncate text-sm">{main.label}</strong>
                    <small className="text-gray-500">{mainFitModels.length} fit/models · {main.is_active ? 'ON' : 'OFF'}</small>
                  </span>
                </button>
                {imageInput(main, t('category.uploadImage'))}
                {main.label !== DEFAULT_MAIN_CATEGORY && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => startLabelEdit(main)}
                    className="rounded-lg border px-2.5 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {t('admin.editName')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggle(main)}
                  className={`rounded-lg px-3 py-2 text-xs font-bold ${main.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}
                >
                  {main.is_active ? 'ON' : 'OFF'}
                </button>
                {main.label !== DEFAULT_MAIN_CATEGORY && (
                  <button type="button" disabled={busy} onClick={() => void remove(main)} aria-label={`Delete ${main.label}`} className="rounded-lg p-2 text-red-600 disabled:opacity-50">
                    <Trash2 size={16} />
                  </button>
                )}
              </div>

              {open && (
                <div className="space-y-3 border-t bg-gray-50 p-3">
                  {editingLabelId === String(main.id) && (
                    <form onSubmit={(event) => void saveLabel(event, main)} className="flex gap-2">
                      <input
                        required
                        maxLength={60}
                        value={labelDrafts[main.id] ?? main.label}
                        onChange={(event) => setLabelDrafts((current) => ({ ...current, [main.id]: event.target.value }))}
                        aria-label={t('admin.categoryName')}
                        className="min-h-10 min-w-0 flex-1 rounded-lg border bg-white px-3 text-sm"
                      />
                      <button type="submit" disabled={busy} className="rounded-lg bg-gray-900 px-3 text-xs font-semibold text-white disabled:opacity-50">{t('admin.saveName')}</button>
                      <button type="button" onClick={() => setEditingLabelId('')} className="rounded-lg border px-3 text-xs font-semibold">{t('admin.cancelEdit')}</button>
                    </form>
                  )}
                  <form
                    onSubmit={(event) => { event.preventDefault(); void saveSubtitle(main) }}
                    className="grid gap-2 sm:grid-cols-[1fr_auto]"
                  >
                    <label className="text-xs font-semibold text-gray-700">
                      {t('category.subtitle')}
                      <input
                        maxLength={100}
                        value={subtitleDrafts[main.id] ?? main.subtitle ?? ''}
                        onChange={(event) => setSubtitleDrafts((current) => ({ ...current, [main.id]: event.target.value }))}
                        className="mt-1 min-h-10 w-full rounded-lg border bg-white px-3 text-sm font-normal"
                      />
                    </label>
                    <button type="submit" disabled={busy} className="inline-flex min-h-10 items-center justify-center gap-1.5 self-end rounded-lg border bg-white px-3 text-xs font-semibold disabled:opacity-50">
                      <Save size={14} aria-hidden="true" /> Save subtitle
                    </button>
                  </form>

                  <form onSubmit={(event) => { event.preventDefault(); void addFitModel(main.id) }} className="flex gap-2">
                    <input
                      required
                      maxLength={60}
                      value={styleDrafts[main.id] || ''}
                      onChange={(event) => setStyleDrafts((current) => ({ ...current, [main.id]: event.target.value }))}
                      placeholder={`${t('category.addFitModel')} · ${main.label}`}
                      className="min-h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm"
                    />
                    <button disabled={busy} aria-label={`${t('category.addFitModel')} under ${main.label}`} className="rounded-lg bg-gray-900 px-3 text-white disabled:opacity-50">
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </form>

                  {mainFitModels.length ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {mainFitModels.map((style) => (
                        <div key={style.id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-white p-2">
                          {style.image_url
                            ? <img src={style.image_url} alt="" className="h-10 w-10 rounded-lg object-contain" />
                            : <span aria-hidden="true" className="h-10 w-10 rounded-lg bg-gray-100" />}
                          {editingLabelId === String(style.id) ? (
                            <form onSubmit={(event) => void saveLabel(event, style)} className="flex min-w-0 flex-1 gap-1">
                              <input
                                required
                                maxLength={60}
                                value={labelDrafts[style.id] ?? style.label}
                                onChange={(event) => setLabelDrafts((current) => ({ ...current, [style.id]: event.target.value }))}
                                aria-label={t('admin.filterName')}
                                className="min-h-9 min-w-0 flex-1 rounded border px-2 text-xs"
                              />
                              <button type="submit" disabled={busy} className="rounded bg-gray-900 px-2 text-[10px] font-semibold text-white disabled:opacity-50">{t('admin.saveName')}</button>
                              <button type="button" onClick={() => setEditingLabelId('')} className="rounded border px-2 text-[10px]">{t('admin.cancelEdit')}</button>
                            </form>
                          ) : (
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{style.label}</span>
                          )}
                          {editingLabelId !== String(style.id) && (
                            <button type="button" disabled={busy} onClick={() => startLabelEdit(style)} className="rounded border px-2 py-1 text-[10px] font-semibold disabled:opacity-50">{t('admin.editName')}</button>
                          )}
                          {imageInput(style, t('category.uploadImage'))}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggle(style)}
                            className={`rounded px-2 py-1 text-[11px] font-bold ${style.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}
                          >
                            {style.is_active ? 'ON' : 'OFF'}
                          </button>
                          <button type="button" disabled={busy} onClick={() => void remove(style)} aria-label={`Delete style ${style.label}`} className="p-1 text-red-600 disabled:opacity-50">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : <p className="text-xs text-gray-500">{t('category.noFitModels')}</p>}
                </div>
              )}
            </div>
          )
        })}
        {!mains.length && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Add the category migration, then refresh to manage visual categories.</p>}
      </div>

      <div className="space-y-3 border-t border-gray-100 pt-4">
        <div>
          <h3 className="text-sm font-bold text-gray-900">{t('filter.neckStyle')}</h3>
          <p className="mt-1 text-xs text-gray-500">{t('admin.neckStyleHelp')}</p>
        </div>
        <form onSubmit={(event) => void addNeckStyle(event)} className="flex gap-2">
          <input
            required
            maxLength={60}
            value={neckStyleDraft}
            onChange={(event) => setNeckStyleDraft(event.target.value)}
            placeholder={t('admin.addNeckStyle')}
            className="min-h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm"
          />
          <button disabled={busy} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-gray-900 px-3 text-xs font-semibold text-white disabled:opacity-50">
            <Plus size={14} aria-hidden="true" /> {t('admin.addOption')}
          </button>
        </form>
        <div className="space-y-2">
          {neckStyles.map((style) => (
            <div key={style.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white p-2.5">
              {editingLabelId === String(style.id) ? (
                <form onSubmit={(event) => void saveLabel(event, style)} className="flex min-w-0 flex-1 gap-1">
                  <input
                    required
                    maxLength={60}
                    value={labelDrafts[style.id] ?? style.label}
                    onChange={(event) => setLabelDrafts((current) => ({ ...current, [style.id]: event.target.value }))}
                    aria-label={t('admin.filterName')}
                    className="min-h-9 min-w-0 flex-1 rounded border px-2 text-xs"
                  />
                  <button type="submit" disabled={busy} className="rounded bg-gray-900 px-2 text-[10px] font-semibold text-white disabled:opacity-50">{t('admin.saveName')}</button>
                  <button type="button" onClick={() => setEditingLabelId('')} className="rounded border px-2 text-[10px]">{t('admin.cancelEdit')}</button>
                </form>
              ) : (
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{style.label}</span>
              )}
              {editingLabelId !== String(style.id) && (
                <button type="button" disabled={busy} onClick={() => startLabelEdit(style)} className="rounded border px-2 py-1 text-[10px] font-semibold disabled:opacity-50">{t('admin.editName')}</button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void toggle(style)}
                className={`rounded px-2 py-1 text-[11px] font-bold ${style.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}
              >
                {style.is_active ? 'ON' : 'OFF'}
              </button>
              <button type="button" disabled={busy} onClick={() => void remove(style)} aria-label={`${t('admin.deleteOption')} ${style.label}`} className="p-1 text-red-600 disabled:opacity-50">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {!neckStyles.length && <p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-500">{t('category.noStyles')}</p>}
        </div>
      </div>
      <p className="text-[11px] text-gray-500">The default category is {DEFAULT_MAIN_CATEGORY}. Reassign products before deleting a category or style if they should remain visible.</p>
    </section>
  )
}
