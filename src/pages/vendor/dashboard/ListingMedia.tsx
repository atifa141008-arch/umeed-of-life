import { useEffect, useRef } from 'react'
import { imageTypes as types, videoTypes, LocalMedia, snapshot, uploadListingFile } from './listingUpload'
import Icon from '../../../components/Icon'
import type { OptionGroup } from './VariantsEditor'
import { Panel } from './parts'

export type PhotoMap = Record<string, Record<string, string> | string>

export function useListingMedia(progress: (text: string) => void) {
  const local = useRef(new Map<string, LocalMedia>())
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    const queue = local.current
    return () => {
      mounted.current = false
      queue.forEach((_, url) => URL.revokeObjectURL(url))
      queue.clear()
    }
  }, [])

  function retain(urls: (string | null | undefined)[]) {
    const active = new Set(urls)
    local.current.forEach((_, url) => {
      if (!active.has(url)) {
        URL.revokeObjectURL(url)
        local.current.delete(url)
      }
    })
  }

  async function pick(file: File, isVideo = false) {
    const media = await snapshot(file, isVideo)
    if (!mounted.current) throw new Error('Editor closed.')
    const url = URL.createObjectURL(media.blob)
    local.current.set(url, media)
    return url
  }

  async function save(url: string | undefined | null, uid: string, label: string) {
    if (!url) return null
    const entry = local.current.get(url)
    if (entry) return uploadListingFile(entry, uid, label, progress)
    if (url.startsWith('blob:')) throw new Error('Please select ' + label + ' again.')
    return url
  }
  return { pick, save, retain }
}

export function Photo({
  label,
  url,
  onChange,
}: {
  label: string
  url?: string | null
  onChange: (file: File | null) => void
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label
        title={label}
        className="relative flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-peach-300 bg-peach-50 text-mred-700 focus-within:ring-2 focus-within:ring-mred-500"
      >
        {url ? <img alt={label} src={url} className="h-full w-full object-cover" /> : <Icon name="image" />}
        <input
          aria-label={label}
          className="sr-only"
          accept={types.join(',')}
          type="file"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onChange(file)
            e.target.value = ''
          }}
        />
      </label>
      {url && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-xs text-mred-700"
          aria-label={'Remove ' + label}
        >
          Remove
        </button>
      )}
    </div>
  )
}
export function OptionPhotos({
  groups,
  photos,
  select,
}: {
  groups: OptionGroup[]
  photos: PhotoMap
  select: (name: string, value: string, file: File | null) => void
}) {
  const valid = groups.filter((g) => g.name.trim() && g.values.length)
  if (!valid.length) return null
  return (
    <Panel title="Option photos">
      <p className="mb-3 text-xs leading-5 text-gray-600">
        Choose a photo for each colour, size or other option. A photo on an individual variant takes priority.
      </p>
      {valid.map((g) => {
        const name = g.name.trim(),
          group = photos[name]
        return (
          <div key={name} className="mb-3">
            <h3 className="mb-2 font-sans text-sm font-bold">{name}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {g.values.map((value) => (
                <div className="flex items-center gap-3 rounded-xl border p-2" key={value}>
                  <Photo
                    label={name + ' ' + value + ' photo'}
                    url={typeof group === 'object' ? group?.[value] : undefined}
                    onChange={(file) => select(name, value, file)}
                  />
                  <span className="min-w-0 break-words text-sm">{value}</span>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </Panel>
  )
}

export function VideoField({ url, select }: { url: string | null; select: (file: File | null) => void }) {
  return (
    <Panel title="Product video" action={<span className="text-xs text-gray-500">Optional</span>}>
      {url && (
        <video controls playsInline preload="metadata" className="mb-3 max-h-60 w-full rounded-xl bg-black" src={url} />
      )}
      <div className="flex flex-wrap items-center gap-4">
        <label className="btn-peach btn-sm cursor-pointer focus-within:ring-2 focus-within:ring-mred-500">
          <Icon name="plus" className="mr-1.5 h-4 w-4" />
          {url ? 'Replace video' : 'Add video'}
          <input
            type="file"
            aria-label="Product video"
            accept={videoTypes.join(',')}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) select(file)
              e.target.value = ''
            }}
          />
        </label>
        {url && (
          <button type="button" onClick={() => select(null)} className="text-sm text-mred-700">
            Remove video
          </button>
        )}
        <p className="text-xs text-gray-500">MP4 or WebM · up to 25 MB</p>
      </div>
    </Panel>
  )
}
