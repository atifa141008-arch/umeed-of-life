import { DragEvent, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { ListingFields, useListingFields } from './ListingFields'
import { useListingMedia, OptionPhotos, PhotoMap, VideoField } from './ListingMedia'
import { typeLabel, useSeller, ListingType } from '../../../lib/seller'
import { useAuth } from '../../../context/AuthContext'
import { Row, pkr, slugify } from '../../../lib/format'
import { StatusBadge } from '../../../components/ui'
import Icon from '../../../components/Icon'
import VariantsEditor, { OptionGroup, Variant, fromRows, MAX_VARIANTS } from './VariantsEditor'
import { Field, Notice, PageLoading, Panel, num } from './parts'

const MAX_IMAGES = 5
const TYPES = ['image/jpeg', 'image/png', 'image/webp']

type Props = { product: Row | null; vendorId: string; categories: Row[]; onClose: (changed: boolean) => void }

/** Loads the product's saved variants first, then shows the editor. */
export default function ProductEditor(props: Props) {
  const [rows, setRows] = useState<Row[] | null>(props.product ? null : [])
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    if (!props.product) return
    supabase.from('product_variants').select('*').eq('product_id', props.product.id).order('position').then(({ data, error }) => {
      if (error) setMissing(true)
      setRows(error ? [] : (data as Row[]))
    })
  }, [props.product])
  if (rows === null) return <PageLoading />
  if(missing)return <Notice tone="red">We couldn’t load the saved variants. Reopen this product before editing. <button className="underline" onClick={()=>props.onClose(false)}>Back to products</button></Notice>
  return <Form {...props} initialVariants={rows} />
}

function Form({ product, vendorId, categories, onClose, initialVariants }: Props & { initialVariants: Row[] }) {
  const { session } = useAuth()
  const init = useMemo(() => fromRows(initialVariants), [initialVariants])
  const p = product ?? ({} as Row)
  const {types}=useSeller()
  const [kind,setKind]=useState<ListingType>(p.listing_type??types[0])
  const bulk=kind==='bulk'
  const fields=useListingFields(p)
  const [progress, setProgress] = useState('')
  const media = useListingMedia(setProgress)
  const [video,setVideo]=useState<string|null>(p.video_url??null)
  const [photos,setPhotos]=useState<PhotoMap>(p.option_images??{})
  const live = ['approved', 'disabled'].includes(p.status)

  const [name, setName] = useState<string>(p.name ?? '')
  const [categoryId, setCategoryId] = useState<string>(p.category_id ?? '')
  const [description, setDescription] = useState<string>(p.description ?? '')
  const [withVariants, setHasVariants] = useState(initialVariants.length > 0)
  const hasVariants = !bulk && withVariants
  const [price, setPrice] = useState(p.price != null ? String(p.price) : '')
  const [salePrice, setSalePrice] = useState(p.sale_price != null ? String(p.sale_price) : '')
  const [stock, setStock] = useState(p.stock != null ? String(p.stock) : '0')
  const [sku, setSku] = useState<string>(p.sku ?? '')
  const [imgs, setImgs] = useState<string[]>(p.image_urls ?? [])
  const [groups, setGroups] = useState<OptionGroup[]>(init.groups)
  // Store only explicit overrides in the form, so changing an option photo
  // updates variants that inherited that photo on a previous save.
  const [variants, setVariants] = useState<Variant[]>(()=>init.variants.map(v=>{
    const inherited=Object.entries(v.options).some(([k,value])=>{
      const group=photos[k]
      return typeof group==='object' && group?.[value]===v.image_url
    })
    return inherited ? {...v,image_url:null} : v
  }))
  const [error, setError] = useState('')
  const busy = !!progress
  const [drag, setDrag] = useState(false)
  const savedId = useRef<string | null>(product?.id ?? null)
  const insertAttempt = useRef<string | null>(null)
  const originalIds = useRef<string[]>(initialVariants.map((r) => r.id))

  useEffect(() => {
    // Release previews when a photo/video is removed or replaced on mobile.
    media.retain([...imgs, video, ...variants.map(v=>v.image_url),
      ...Object.values(photos).flatMap(group => typeof group==='string' ? [group] : Object.values(group))])
  }, [imgs,video,variants,photos])

  const choose = async (file:File|null,apply:(url:string|null)=>void,isVideo=false) => {
    if (busy) return
    setError('')
    if (!file) return apply(null)
    setProgress(isVideo ? 'Preparing video…' : 'Preparing photo…')
    try {apply(await media.pick(file,isVideo))}
    catch(e){setError((e as Error).message)}
    finally{setProgress('')}
  }
  const setPhoto=(name:string,value:string,file:File|null)=>choose(file,url=>{
    const group=photos[name]
    const next:Record<string,string>=Object.assign(Object.create(null),typeof group==='object'?group:{})
    if(url)next[value]=url
    else delete next[value]
    setPhotos({...photos,[name]:next})
  })
  const addFiles = async (list: FileList | File[]) => {
    if (busy) return
    const remaining = MAX_IMAGES - imgs.length
    const incoming = Array.from(list)
    setProgress('Preparing photos…')
    let warning = incoming.length > remaining ? 'You can upload up to '+MAX_IMAGES+' images.' : ''
    try {
      // Start every read during the selection event. Preserve the chosen order.
      const results = await Promise.allSettled(incoming.slice(0,remaining).map(file=>media.pick(file)))
      const next = [...imgs]
      results.forEach((result,i) => {
        if (result.status === 'fulfilled') next.push(result.value)
        else warning = 'Photo '+(i+1)+' of '+incoming.length+'. '+result.reason.message
      })
      setImgs(next)
      setError(warning)
    } finally { setProgress('') }
  }
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files) }

  const pNum = num(price), sNum = num(salePrice)
  const discount = Number.isFinite(sNum) && Number.isFinite(pNum) && pNum > 0 && sNum < pNum ? Math.round((1 - sNum / pNum) * 100) : 0
  const variantsOk = variants.length > 0 && variants.every((v) => v.name.trim() && Number.isFinite(num(v.price)) && num(v.price) >= 0)
  const checklist: [string, boolean][] = [
    ['Product name', !!name.trim()],
    ['Description', !!description.trim()],
    ['At least one image', imgs.length > 0],
    [bulk?'Dumper details':hasVariants?'Variants with prices':'Price',bulk?!fields.validate(true):hasVariants?variantsOk:Number.isFinite(pNum)&&pNum>=0],
    ...(!bulk?[['Parcel & delivery',!fields.validate(false)] as [string,boolean]]:[]),
    ['Category', !!categoryId],
  ]
  const done = checklist.filter(([, ok]) => ok).length

  const validate = (): string => {
    if (!name.trim()) return 'Enter a product name'
    if (!description.trim()) return 'Enter a description'
    if(!types.includes(kind))return 'This listing type isn’t enabled.'
    const detailError=fields.validate(bulk)
    if(detailError || bulk)return detailError
    if (!hasVariants) {
      if (!Number.isFinite(pNum) || pNum < 0 || pNum > 999999999.99) return 'Enter a valid price'
      if (salePrice !== '' && (!Number.isFinite(sNum) || sNum < 0 || sNum >= pNum)) return 'Sale price must be lower than the regular price'
      if (!Number.isInteger(num(stock)) || num(stock) < 0) return 'Stock must be a whole number, 0 or more'
      return ''
    }
    const keys=groups.map(g=>g.name.trim().toLowerCase())
    if(groups.some(g=>!g.name.trim()||!g.values.length))return 'Complete or remove empty options.'
    if(new Set(keys).size!==keys.length)return 'Give each option a different name.'
    if(groups.reduce((n,g)=>n*g.values.length,groups.length?1:0)+variants.filter(v=>v.custom).length>MAX_VARIANTS)return 'Use no more than 100 variant combinations.'
    if (!variants.length) return 'Add at least one variant, or switch to a simple product'
    const seen = new Set<string>()
    for (const v of variants) {
      const label = v.name.trim() || 'A variant'
      if (!v.name.trim()) return 'Every variant needs a name'
      if (seen.has(v.name.trim().toLowerCase())) return `Two variants are named "${v.name.trim()}"`
      seen.add(v.name.trim().toLowerCase())
      const vp = num(v.price), vs = num(v.sale_price)
      if (!Number.isFinite(vp) || vp < 0) return `${label}: enter a valid price`
      if (v.sale_price !== '' && (!Number.isFinite(vs) || vs < 0 || vs >= vp)) return `${label}: sale price must be lower than its price`
      if (!Number.isInteger(num(v.stock)) || num(v.stock) < 0) return `${label}: stock must be a whole number, 0 or more`
    }
    return ''
  }

  const findSubmission = async (id: string) => {
    const {data, error} = await supabase.from('products').select('id')
      .eq('vendor_id', vendorId).eq('id', id).maybeSingle()
    if (error) throw new Error(error.message)
    return data?.id ?? null
  }

  const save = async (status: string) => {
    if (busy) return
    if (!session) return setError('Please sign in to save this product.')
    if(status==='pending_review' && !imgs.length)return setError('Add at least one image before submitting for review')
    const problem = validate()
    if (problem) return setError(problem)
    setProgress('Saving product…'); setError('')
    try {
      const uid=session.user.id
      const urls:string[]=[]
      for (const [index, url] of imgs.entries()) {
        const saved = await media.save(url, uid, 'photo '+(index+1)+' of '+imgs.length)
        if (saved) urls.push(saved)
      }
      const video_url=await media.save(video,uid,'product video')
      const option_images:PhotoMap=Object.create(null)
      if(hasVariants){
        for(const g of groups){
          const key=g.name.trim(), group=photos[key]
          const map:Record<string,string>=Object.create(null)
          if(group && typeof group==='object')for(const value of g.values){
            const url=await media.save(Object.prototype.hasOwnProperty.call(group,value)?group[value]:null,uid,key+' '+value+' photo')
            if(url)map[value]=url
          }
          if(Object.keys(map).length)option_images[key]=map
        }
        for(const [key,value] of Object.entries(photos)){
          if(typeof value==='string'&&!option_images[key])option_images[key]=value
        }
      }
      const images=new Map<string,string|null>()
      if(hasVariants)for(const v of variants){
        const inherited=Object.entries(v.options).map(([k,v])=>{const g=option_images[k];return typeof g==='object'?g?.[v]:null}).find(Boolean)
        images.set(v.id,await media.save(v.image_url,uid,v.name+' variant photo')??inherited??null)
      }

      // headline values shown on the shop: the variant with the lowest selling price, and total stock
      let head = { price: pNum, sale_price: salePrice !== '' ? sNum : null as number | null, stock: num(stock) }
      if (hasVariants) {
        const best = [...variants].sort((a, b) => eff(a) - eff(b))[0]
        head = { price: num(best.price), sale_price: best.sale_price !== '' ? num(best.sale_price) : null, stock: variants.reduce((t, v) => t + num(v.stock), 0) }
      }
      const row = { name: name.trim(), description: description.trim(), category_id: categoryId || null, sku: !hasVariants ? sku.trim() || null : null, ...head, ...fields.values(bulk), image_urls: urls, video_url, option_images, status }

      setProgress('Saving product…')
      // If the previous insert lost its response, resume the same listing.
      if (!savedId.current && insertAttempt.current) {
        savedId.current = await findSubmission(insertAttempt.current)
      }
      if (savedId.current) {
        const res = await supabase.from('products').update(row).eq('id', savedId.current).eq('vendor_id',vendorId).select('id').single()
        if (res.error) throw new Error(res.error.message)
      } else {
        const id = insertAttempt.current ??= crypto.randomUUID()
        const res = await supabase.from('products').insert({ ...row, id, vendor_id:vendorId, slug:slugify(name) }).select('id').single()
        if (res.error) {
          // Some browsers replay a POST before the page sees an error.
          // Only confirm this exact listing for the signed-in vendor.
          if (res.status === 0 || res.error.code === '23505' || res.status >= 500) {
            savedId.current = await findSubmission(id)
          }
          if (!savedId.current) throw new Error(res.error.message)
        } else {
          savedId.current = res.data.id
        }
      }

      const keep = hasVariants ? variants.map((v) => v.id) : []
      const removed = originalIds.current.filter((id) => !keep.includes(id))
      if (hasVariants || removed.length) setProgress('Saving variants…')
      if (hasVariants) {
        const up = await supabase.from('product_variants').upsert(variants.map((v, i) => ({
          id: v.id, product_id: savedId.current, image_url:images.get(v.id), name: v.name.trim(), options: v.options, sku: v.sku.trim() || null,
          price: num(v.price), sale_price: v.sale_price !== '' ? num(v.sale_price) : null, stock: num(v.stock), position: i,
        })), { onConflict: 'id' })
        if (up.error) throw new Error(varErr(up.error.message))
      }
      if (removed.length) {
        const del = await supabase.from('product_variants').delete().eq('product_id',savedId.current).in('id', removed)
        if (del.error) throw new Error(varErr(del.error.message))
      }
      originalIds.current = keep
      onClose(true)
      return
    } catch (e) {
      const message = e instanceof Error ? e.message : ''
      setError(!message || /failed to fetch|load failed|networkerror|network request failed/i.test(message)
        ? 'Could not confirm the save. Keep this form open, check your connection and try again.'
        : message)
    } finally { setProgress('') }
  }

  const actions = (
    <>
      {live ? <button type="button" disabled={busy} onClick={() => save(p.status)} className="btn-red flex-1">{busy ? 'Saving…' : 'Save changes'}</button> : (
        <>
          <button type="button" disabled={busy} onClick={() => save('draft')} className="btn-red-outline flex-1">Save draft</button>
          <button type="button" disabled={busy} onClick={() => save('pending_review')} className="btn-red flex-1">{busy ? 'Saving…' : 'Submit for review'}</button>
        </>
      )}
    </>
  )
  const cover = imgs[0]

  return (
    <div className="pb-24 lg:pb-0">
      <button type="button" onClick={() => onClose(false)} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-gray-500 hover:text-mred-600"><Icon name="left" className="h-4 w-4" />Back to products</button>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-ink md:text-[1.7rem]">{product ? 'Edit product' : 'Add product'}</h1>
        {product && <StatusBadge s={p.status} />}
      </div>

      <div className="space-y-4 pb-4">
        {p.status === 'rejected' && <Notice tone="red"><b>Rejected:</b> {p.rejection_note}</Notice>}
        {live && <Notice tone="amber">Changes to product details, photos, video, prices or variants may require review. Stock-only changes stay live.</Notice>}
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_292px]">
        <fieldset disabled={busy} className="min-w-0 space-y-6">
          <Panel title="Listing type">
            <div className="flex flex-wrap gap-2">{types.map(t=><button type="button" key={t} disabled={!!savedId.current} aria-pressed={kind===t} className={kind===t?'btn-red btn-sm':'btn-red-outline btn-sm'} onClick={()=>{setKind(t);setError('')}}>{typeLabel(t)}</button>)}</div>
            <p className="mt-3 text-xs text-gray-500">{bulk?'List bricks by dumper and quote freight for each delivery.':'List products by unit, with a single price or multiple variants.'} Listing type is fixed after saving.</p>
          </Panel>
          <Panel title="Basic information">
            <div className="space-y-4">
              <Field label="Product name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Hand-embroidered cotton kurta" className="input" /></Field>
              <Field label="Category"><select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input"><option value="">Select a category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
              <Field label="Description" hint={`${description.length}/2000`}><textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={6} placeholder="Materials, size, care instructions, what makes it special…" className="input" /></Field>
            </div>
          </Panel>

          <Panel title="Images" action={<span className="text-xs text-gray-400">{imgs.length}/{MAX_IMAGES}</span>}>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
              {imgs.map((u, i) => (
                <div key={u} className="group relative aspect-square overflow-hidden rounded-xl ring-1 ring-gray-200">
                  <img src={u} alt="" className="h-full w-full object-cover" />
                  {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-full bg-ink/80 px-2 py-0.5 text-[10px] font-bold text-white">Cover</span>}
                  {i>0&&<button type="button" className="absolute inset-x-0 bottom-0 bg-black/65 py-1.5 text-[10px] font-semibold text-white" onClick={()=>setImgs([u,...imgs.filter(x=>x!==u)])}>Set cover</button>}
                  <button type="button" aria-label="Remove image" onClick={() => setImgs(imgs.filter((x) => x !== u))} className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-white/95 text-gray-600 shadow hover:bg-mred-600 hover:text-white"><Icon name="close" className="h-3.5 w-3.5" /></button>
                </div>))}
              {imgs.length < MAX_IMAGES && (
                <label onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
                  className={`flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-center transition-colors ${drag ? 'border-mred-600 bg-peach-50' : 'border-gray-300 hover:border-mred-500 hover:bg-peach-50'}`}>
                  <Icon name="image" className="h-6 w-6 text-gray-400" /><span className="px-1 text-[11px] font-semibold text-gray-500">Add image</span>
                  <input type="file" multiple accept={TYPES.join(',')} className="sr-only" onChange={(e) => { addFiles(e.target.files ?? []); e.target.value = '' }} />
                </label>)}
            </div>
            <p className="mt-3 text-xs text-gray-400">JPG, PNG or WebP, up to 3 MB each. The first image is the cover shown in search and listings.</p>
          </Panel>

          <VideoField url={video} select={file=>choose(file,setVideo,true)}/>
          {!bulk&&<Panel title="Pricing &amp; inventory">
            <div role="radiogroup" aria-label="Product type" className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
              {[[false, 'Simple product', 'One price'], [true, 'With variants', 'Size, color… each priced']].map(([v, t, s]) => (
                <button key={String(v)} type="button" role="radio" aria-checked={hasVariants === v} onClick={() => setHasVariants(v as boolean)}
                  className={`rounded-lg px-3 py-2 text-left transition-colors ${hasVariants === v ? 'bg-white shadow-sm' : 'hover:bg-white/60'}`}>
                  <span className={`block text-sm font-bold ${hasVariants === v ? 'text-mred-700' : 'text-gray-700'}`}>{t as string}</span><span className="block text-[11px] text-gray-500">{s as string}</span>
                </button>))}
            </div>
            {!hasVariants ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Price (PKR)"><input type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" className="input" /></Field>
                <Field label="Sale price (PKR)" hint={discount ? `${discount}% off — customers pay ${pkr(sNum)}` : 'Optional. Must be lower than the price.'}><input type="number" min={0} step="0.01" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} placeholder="Optional" className="input" /></Field>
                <Field label="Stock quantity"><input type="number" min={0} step={1} value={stock} onChange={(e) => setStock(e.target.value)} className="input" /></Field>
                <Field label="SKU" hint="Optional internal code"><input value={sku} onChange={(e) => setSku(e.target.value)} className="input" /></Field>
              </div>
            ) : (
              <VariantsEditor onPhoto={(v,file)=>choose(file,url=>setVariants(prev=>prev.map(item=>item.id===v.id?{...item,image_url:url}:item)))} groups={groups} setGroups={setGroups} variants={variants} setVariants={setVariants} />
            )}
          </Panel>}
          {hasVariants&&<OptionPhotos groups={groups} photos={photos} select={setPhoto}/>}
          <ListingFields isBulk={bulk} fields={fields}/>
        </fieldset>

        <aside className="min-w-0 space-y-4 xl:sticky xl:top-20">
          <Panel title="Publish">
            <div className="flex items-center gap-3">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-peach-50 ring-1 ring-gray-200">{cover && <img src={cover} alt="" className="h-full w-full object-cover" />}</div>
              <div className="min-w-0"><p className="truncate text-sm font-bold text-ink">{name || 'Untitled product'}</p><p className="text-xs text-gray-500">{bulk ? 'Bulk / Dumper' : hasVariants ? `${variants.length} variant${variants.length === 1 ? '' : 's'}` : 'Simple product'}</p></div>
            </div>
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs"><span className="font-semibold text-gray-600">Listing quality</span><span className="text-gray-400">{done}/{checklist.length}</span></div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-mred-600 transition-all" style={{ width: `${(done / checklist.length) * 100}%` }} /></div>
              <ul className="mt-3 space-y-1.5">{checklist.map(([l, ok]) => (
                <li key={l} className={`flex items-center gap-2 text-xs ${ok ? 'text-gray-700' : 'text-gray-400'}`}>
                  <span className={`grid h-4 w-4 place-items-center rounded-full ${ok ? 'bg-green-100 text-green-700' : 'bg-gray-100'}`}>{ok && <Icon name="check" className="h-3 w-3" />}</span>{l}</li>))}</ul>
            </div>
            {progress && <p role="status" className="mt-4 hidden break-words text-sm font-semibold text-mred-700 lg:block">{progress}</p>}
            {error && <div role="alert" className="mt-4 hidden break-words lg:block"><Notice tone="red">{error}</Notice></div>}
            <div className="mt-5 hidden flex-wrap gap-2 lg:flex">{actions}</div>
            <button type="button" onClick={() => onClose(false)} className="mt-3 hidden w-full text-center text-sm font-medium text-gray-500 hover:text-mred-600 lg:block">Cancel</button>
            {!live && <p className="mt-3 text-[11px] leading-relaxed text-gray-400">Drafts are only visible to you. Submitted products go live after the marketplace team approves them.</p>}
          </Panel>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 p-3 backdrop-blur lg:hidden">
        {progress && <p role="status" className="mb-2 break-words text-center text-sm font-semibold text-mred-700">{progress}</p>}
        {error && <p role="alert" className="mb-2 break-words rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <div className="mx-auto flex max-w-xl gap-2 max-[370px]:[&>button]:px-2 max-[370px]:[&>button]:text-xs">{actions}</div>
      </div>
    </div>
  )
}

const eff = (v: Variant) => { const p = num(v.price), s = num(v.sale_price); return Number.isFinite(s) && s < p ? s : p }
const varErr = (m: string) => (/product_variants/.test(m) && /(exist|schema|cache)/i.test(m) ? 'Could not save these variants. Check their names and SKUs or contact marketplace support.' : m)
