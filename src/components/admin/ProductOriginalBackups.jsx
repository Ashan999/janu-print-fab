import { useCallback, useEffect, useState } from 'react'
import { Download, FileImage, RefreshCw } from 'lucide-react'
import { downloadOriginalImage, listProductImageBackups } from '../../lib/imageAssetStorage'

function formatBytes(value) {
  const bytes = Number(value) || 0
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export default function ProductOriginalBackups({ productId, supabase }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [downloadingId, setDownloadingId] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!productId) {
      setItems([])
      return
    }
    setLoading(true)
    setError('')
    try {
      setItems(await listProductImageBackups(supabase, productId))
    } catch (loadError) {
      setError(loadError.message || 'Could not load original backups.')
    } finally {
      setLoading(false)
    }
  }, [productId, supabase])

  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  const handleDownload = async (item) => {
    setDownloadingId(item.id)
    setError('')
    try {
      await downloadOriginalImage(supabase, item)
    } catch (downloadError) {
      setError(downloadError.message || 'Could not download the original file.')
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">Original print-file backups</h3>
          <p className="mt-1 text-xs text-gray-600">Private Supabase copies. Download a copy to your PC for your local print archive.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-700 disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-800">{error}</p>}
      {loading ? (
        <p className="mt-3 text-xs text-gray-600">Loading backups…</p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-xs text-gray-600">No original backups are linked to this product yet. New images uploaded after this module is integrated will appear here.</p>
      ) : (
        <ul className="mt-3 divide-y divide-amber-200">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <FileImage className="h-5 w-5 shrink-0 text-gray-500" />
                <div className="min-w-0">
                  <p className="break-all text-xs font-semibold text-gray-900">{item.original_filename}</p>
                  <p className="text-[11px] text-gray-600">{item.role} · {item.original_mime_type} · {formatBytes(item.original_size_bytes)}</p>
                </div>
              </div>
              <button type="button" onClick={() => void handleDownload(item)} disabled={downloadingId === item.id} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-gray-900 px-3 text-xs font-semibold text-white disabled:opacity-50">
                <Download className="h-3.5 w-3.5" /> {downloadingId === item.id ? 'Preparing…' : 'Download original'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
