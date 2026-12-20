import { supabase } from './supabase'

const images = supabase.storage.from('banner-images')
const formats: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export function bannerImage(path?: string | null) {
  return path ? images.getPublicUrl(path).data.publicUrl : undefined
}

export function checkImage(file: File) {
  if (!formats[file.type]) return 'Choose a JPG, PNG or WebP image.'
  if (file.size > 5 * 1024 * 1024) return 'Please choose an image up to 5 MB.'
}

export async function uploadBannerImage(file: File, userId: string) {
  const problem = checkImage(file)
  if (problem) throw new Error(problem)
  const path = userId + '/' + crypto.randomUUID() + '.' + formats[file.type]
  const { error } = await images.upload(path, file, { contentType: file.type, cacheControl: '31536000' })
  if (error) throw error
  return path
}
