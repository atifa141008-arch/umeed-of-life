import { supabase } from '../../../lib/supabase'

export const imageTypes = ['image/jpeg', 'image/png', 'image/webp']
export const videoTypes = ['video/mp4', 'video/webm']

export type LocalMedia = {
  blob: Blob
  filename: string
  remote?: string
}

// A phone's file picker may release or replace the original file before the
// seller finishes typing. Read it once at selection, before clearing the input.
export async function snapshot(file: File, video: boolean): Promise<LocalMedia> {
  if (!file.size || !(video ? videoTypes : imageTypes).includes(file.type) || file.size > (video ? 25 : 3) * 1024 * 1024) {
    throw new Error(video ? 'Choose an MP4 or WebM video up to 25 MB.' : 'Choose a JPG, PNG or WebP image up to 3 MB.')
  }
  try {
    const bytes = await file.arrayBuffer()
    if (bytes.byteLength !== file.size) throw new Error()
    return {
      blob: new Blob([bytes], { type: file.type }),
      filename: crypto.randomUUID() + '.' + file.type.split('/')[1],
    }
  } catch {
    throw new Error('Could not read this ' + (video ? 'video' : 'photo') + '. Save it on your device and select it again.')
  }
}

function uploadProblem(status: number, label: string) {
  if (status === 401) return new Error('Your session expired. Sign in again to upload ' + label + '.')
  if (status === 403) return new Error('Your account does not have permission to upload ' + label + '.')
  if (status === 413 || status === 415 || status === 400)
    return new Error('Check the size and format of ' + label + ' and select it again.')
  if (status === 429) return new Error('Too many upload attempts. Wait a minute and try again.')
  return new Error(
    'Could not upload ' + label + '. Check your connection and try again. Keep this form open to keep your changes.',
  )
}

// This second route uses the seller's current session, never extra privileges.
async function retryImage(path: string, bytes: ArrayBuffer, type: string, uid: string) {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session || session.user.id !== uid) return 401
  try {
    const response = await fetch('/api/vendor-product-image', {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      headers: { authorization: 'Bearer ' + session.access_token, 'x-upload-path': path, 'content-type': type },
      body: bytes,
    })
    const result = await response.json().catch(() => null)
    if (response.ok) return result?.code === 'stored' ? 200 : 0
    return result?.code === 'duplicate' ? 409 : response.status
  } catch {
    return 0
  }
}

export async function uploadListingFile(entry: LocalMedia, uid: string, label: string, progress: (text: string) => void) {
  if (entry.remote) return entry.remote
  const { blob, filename } = entry
  const video = videoTypes.includes(blob.type)
  const path = uid + '/' + filename
  const bucket = supabase.storage.from(video ? 'product-videos' : 'product-images')
  progress('Uploading ' + label + '…')
  const bytes = await blob.arrayBuffer()
  const direct = async () => {
    const { error } = await bucket.upload(path, bytes, { contentType: blob.type, upsert: false })
    if (!error) return 200
    if (('code' in error && error.code === 'ResourceAlreadyExists') || /already exists/i.test(error.message)) return 409
    return Number(error.statusCode) || error.status || 0
  }
  // Never generate a new object path on retry. A dropped response may mean
  // the first upload succeeded and only its acknowledgement was lost.
  let status = await direct()
  const interrupted = !status || status === 408 || status >= 500
  if (interrupted) {
    progress('Retrying ' + label + '…')
    if (!video && !status) {
      status = await retryImage(path, bytes, blob.type, uid)
    }
    if (!status || status === 408 || status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 500))
      status = await direct()
    }
  }
  // A browser can replay a request after reconnecting before fetch resolves.
  if (status === 409) {
    const { data } = await bucket.info(path)
    if (data && Number(data.size ?? data.metadata?.size) === blob.size) status = 200
  }
  if (status !== 200) throw uploadProblem(status, label)
  entry.remote = bucket.getPublicUrl(path).data.publicUrl
  return entry.remote
}
