import { useEffect, useRef } from 'react'
import { supabase } from '../../../lib/supabase'
import Icon from '../../../components/Icon'
import type { OptionGroup } from './VariantsEditor'
import { Panel } from './parts'

const types = ['image/jpeg', 'image/png', 'image/webp']
const videoTypes = ['video/mp4', 'video/webm']
export type PhotoMap = Record<string, Record<string, string> | string>

export function useListingMedia() {
  const local = useRef(new Map<string, { file: File; remote?: string }>())
  useEffect(() => {
    const queue = local.current
    return () => {
      queue.forEach((_, url) => URL.revokeObjectURL(url))
      queue.clear()
    }
  }, [])
  function pick(file: File, isVideo = false) {
    if (!file.size || !(isVideo ? videoTypes : types).includes(file.type) || file.size > (isVideo ? 25 : 3) * 1024 * 1024) {
      throw new Error(isVideo ? 'Choose an MP4 or WebM video up to 25 MB.' : 'Choose a JPG, PNG or WebP image up to 3 MB.')
    }
    const url = URL.createObjectURL(file)
    local.current.set(url, { file })
    return url
  }
  async function save(url: string | undefined | null, uid: string) {
    if (!url) return null
    const entry = local.current.get(url)
    if (!entry) return url
    if (entry.remote) return entry.remote
    const file = entry.file
    const bucket = supabase.storage.from(videoTypes.includes(file.type) ? 'product-videos' : 'product-images')
    const path = uid + '/' + crypto.randomUUID() + '.' + file.type.split('/')[1]
    const { error } = await bucket.upload(path, file, { contentType: file.type, upsert: false })
    if (error) throw new Error(error.message)
    entry.remote = bucket.getPublicUrl(path).data.publicUrl
    return entry.remote
  }
  return { pick, save }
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
            e.target.value = ''
            if (file) onChange(file)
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
              e.target.value = ''
              if (file) select(file)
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
