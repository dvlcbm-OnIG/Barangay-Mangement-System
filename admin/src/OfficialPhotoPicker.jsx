import { useEffect, useRef, useState } from 'react'
import './styles/official-photo-picker.css'

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

function drawCircularCrop(context, image, zoom, offset, size) {
  const width = image.naturalWidth
  const height = image.naturalHeight
  const cropSize = Math.min(width, height) / zoom
  const maxX = (width - cropSize) / 2
  const maxY = (height - cropSize) / 2
  const x = (width - cropSize) / 2 + offset.x * maxX
  const y = (height - cropSize) / 2 + offset.y * maxY
  context.clearRect(0, 0, size, size)
  context.save()
  context.beginPath()
  context.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
  context.clip()
  context.drawImage(image, x, y, cropSize, cropSize, 0, 0, size, size)
  context.restore()
}

export default function OfficialPhotoPicker({ onChange, disabled = false }) {
  const previewCanvas = useRef(null)
  const dragStart = useRef(null)
  const [sourceUrl, setSourceUrl] = useState('')
  const [image, setImage] = useState(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [croppedUrl, setCroppedUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!sourceUrl) return undefined
    const nextImage = new Image()
    nextImage.onload = () => setImage(nextImage)
    nextImage.onerror = () => setError('That photo could not be opened. Choose another image.')
    nextImage.src = sourceUrl
    return () => URL.revokeObjectURL(sourceUrl)
  }, [sourceUrl])

  useEffect(() => () => { if (croppedUrl) URL.revokeObjectURL(croppedUrl) }, [croppedUrl])

  useEffect(() => {
    const canvas = previewCanvas.current
    const context = canvas?.getContext('2d')
    if (context && image) drawCircularCrop(context, image, zoom, offset, canvas.width)
  }, [image, zoom, offset])

  const selectPhoto = async (event) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setCroppedUrl('')
    setSourceUrl('')
    setImage(null)
    setError('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setError('Choose a JPG, PNG, or WebP photo up to 3 MB.')
      return
    }
    try {
      const bitmap = await createImageBitmap(file)
      bitmap.close()
      setZoom(1)
      setOffset({ x: 0, y: 0 })
      setSourceUrl(URL.createObjectURL(file))
    } catch {
      setError('That photo could not be opened. Choose another image.')
    }
  }

  const confirmCrop = () => {
    if (!image) return
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 512
    const context = canvas.getContext('2d')
    if (!context) { setError('The photo editor could not be opened. Please try another image.'); return }
    drawCircularCrop(context, image, zoom, offset, canvas.width)
    canvas.toBlob((blob) => {
      if (!blob) { setError('The cropped photo could not be saved. Please try again.'); return }
      if (blob.size > 3 * 1024 * 1024) { setError('The cropped photo is too large. Choose another image.'); return }
      const file = new File([blob], 'barangay-official.png', { type: 'image/png', lastModified: Date.now() })
      onChange(file)
      setCroppedUrl(URL.createObjectURL(blob))
      setError('')
    }, 'image/png')
  }

  const startDrag = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStart.current = { x: event.clientX, y: event.clientY, offset }
  }
  const moveCrop = (event) => {
    if (!dragStart.current || !image) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const start = dragStart.current
    setOffset({
      x: clamp(start.offset.x - (event.clientX - start.x) / (bounds.width / 2), -1, 1),
      y: clamp(start.offset.y - (event.clientY - start.y) / (bounds.height / 2), -1, 1),
    })
  }

  return <div className="official-photo-picker">
    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={selectPhoto} disabled={disabled} aria-label="Choose an official profile photo" />
    {image && <section className="official-photo-editor" aria-label="Crop official photo">
      <canvas ref={previewCanvas} className="official-photo-crop-preview" width="256" height="256" onPointerDown={startDrag} onPointerMove={moveCrop} onPointerUp={() => { dragStart.current = null }} onPointerCancel={() => { dragStart.current = null }} aria-label="Drag the photo to position it inside the circular crop" />
      <p>Drag the photo to position it, then zoom until it fits the circle.</p>
      <label className="official-photo-zoom">Zoom <input type="range" min="1" max="3" step="0.01" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} disabled={disabled} /></label>
      <button type="button" className="official-photo-confirm" onClick={confirmCrop} disabled={disabled}>Use this photo</button>
    </section>}
    {croppedUrl && <div className="official-photo-ready" role="status"><img src={croppedUrl} alt="Cropped official portrait preview"/><span>Photo ready</span></div>}
    {error && <p className="official-photo-error" role="alert">{error}</p>}
  </div>
}
