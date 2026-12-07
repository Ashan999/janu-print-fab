import { useCallback, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { thumbnailUrl } from '../lib/imageUrls'

/**
 * Image that is friendly to slow connections.
 *
 * - loads the small thumbnail first (falls back to the original if the
 *   thumbnail does not exist),
 * - shows a soft placeholder while loading and fades the picture in,
 * - shows a neutral icon instead of a broken image,
 * - `priority` loads it right away (use it for the first pictures on screen).
 *
 * `className` goes on the wrapper (size, rounding), `imgClassName` on the <img>.
 */
export default function SmartImage({
  src,
  alt = '',
  className = '',
  imgClassName = '',
  fit = 'cover',
  priority = false,
  thumb = true,
}) {
  const preferred = thumb ? thumbnailUrl(src) : src
  const [state, setState] = useState({ key: preferred, current: preferred, loaded: false, failed: false })

  let view = state
  if (state.key !== preferred) {
    view = { key: preferred, current: preferred, loaded: false, failed: false }
    setState(view)
  }

  // Cached images can already be complete before onLoad is attached.
  const imageRef = useCallback((node) => {
    if (node?.complete && node.naturalWidth > 0) {
      setState((current) => (current.loaded ? current : { ...current, loaded: true }))
    }
  }, [])

  if (!src || view.failed) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-gray-100 text-gray-300 ${className}`}
      >
        <ImageOff className="h-6 w-6" aria-hidden="true" />
      </span>
    )
  }

  const handleError = () => {
    setState((current) => (
      current.current !== src
        ? { ...current, current: src, loaded: false }
        : { ...current, failed: true }
    ))
  }

  return (
    <span className={`relative block overflow-hidden bg-gray-100 ${className}`}>
      {!view.loaded && <span aria-hidden="true" className="img-shimmer absolute inset-0" />}
      <img
        ref={imageRef}
        src={view.current}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding="async"
        onLoad={() => setState((current) => ({ ...current, loaded: true }))}
        onError={handleError}
        className={`h-full w-full ${fit === 'contain' ? 'object-contain' : 'object-cover'} ${imgClassName}`}
        style={{
          opacity: view.loaded ? 1 : 0,
          transitionProperty: 'opacity, transform',
          transitionDuration: '300ms',
        }}
      />
    </span>
  )
}

/**
 * Full-screen viewer picture: shows the (usually already cached) thumbnail
 * straight away and swaps to the large image when it has finished loading.
 */
export function ViewerImage({ url, alt = '' }) {
  const thumb = thumbnailUrl(url)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <div className="flex h-48 w-48 items-center justify-center rounded-xl bg-white/10 text-white/60">
        <ImageOff className="h-8 w-8" aria-hidden="true" />
      </div>
    )
  }

  return (
    <>
      {!loaded && thumb !== url && (
        <img
          src={thumb}
          alt=""
          aria-hidden="true"
          onError={(event) => { event.currentTarget.style.display = 'none' }}
          className="max-h-[80vh] max-w-full object-contain"
        />
      )}
      {!loaded && thumb === url && (
        <span role="status" aria-label="Loading" className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" />
      )}
      <img
        src={url}
        alt={alt}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={loaded ? 'max-h-[80vh] max-w-full object-contain' : 'sr-only'}
      />
    </>
  )
}
