import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './legacy/scripts/supabase.js'
import OfficialPhotoPicker from './OfficialPhotoPicker.jsx'
import './styles/officials.css'

const tableName = 'barangay_officials'
const photoBucket = 'barangay-official-photos'
const positionOptions = ['Punong Barangay', 'Barangay Kagawad', 'Barangay Secretary', 'Barangay Treasurer', 'SK Chairperson', 'SK Kagawad']
const emptyForm = { full_name: '', position: '', description: '', term_start: '', term_end: '', contact_information: '', display_order: '0', status: 'active' }

function photoUrl(path) {
  return path ? supabase.storage.from(photoBucket).getPublicUrl(path).data.publicUrl : ''
}

function OfficialAvatar({ item }) {
  const url = photoUrl(item.profile_image_path)
  const [failed, setFailed] = useState(!url)
  const initials = item.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  return <span className="officials-table-avatar">{!failed && url && <img src={url} alt="" onError={() => setFailed(true)} />}{failed && initials}</span>
}

export default function OfficialsManagementPage({ Navigation }) {
  const [accessReady, setAccessReady] = useState(false)
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [positionChoice, setPositionChoice] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [message, setMessage] = useState({ text: '', error: false })
  const [formError, setFormError] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const formDialogRef = useRef(null)
  const [removeTarget, setRemoveTarget] = useState(null)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const deleteDialogRef = useRef(null)

  useEffect(() => {
    const dialog = formDialogRef.current
    if (editing !== null && dialog && !dialog.open) dialog.showModal()
    else if (editing === null && dialog?.open) dialog.close()
  }, [editing])

  useEffect(() => {
    const dialog = deleteDialogRef.current
    if (removeTarget && dialog && !dialog.open) dialog.showModal()
    else if (!removeTarget && dialog?.open) dialog.close()
  }, [removeTarget])

  useEffect(() => {
    document.title = 'Barangay Officials | Pasonanca - Barangay Management System | Admin Portal'
    let active = true
    void (async () => {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !session) { window.location.replace('/login.html'); return }
      const { data: profile, error } = await supabase.from('app_user_profiles').select('role').eq('user_id', session.user.id).maybeSingle()
      if (error || profile?.role !== 'admin') {
        await supabase.auth.signOut()
        window.location.replace('/login.html?access=denied')
        return
      }
      const { data, error: recordsError } = await supabase.from(tableName).select('id,full_name,position,description,profile_image_path,term_start,term_end,contact_information,display_order,status,created_at,updated_at').order('display_order').order('full_name')
      if (!active) return
      if (recordsError) setMessage({ text: recordsError.message || 'Officials could not be loaded.', error: true })
      else setRecords(data || [])
      setLoading(false)
      setAccessReady(true)
    })()
    return () => { active = false }
  }, [])

  const loadRecords = useCallback(async () => {
    const { data, error } = await supabase.from(tableName).select('id,full_name,position,description,profile_image_path,term_start,term_end,contact_information,display_order,status,created_at,updated_at').order('display_order').order('full_name')
    if (error) setMessage({ text: error.message || 'Officials could not be loaded.', error: true })
    else setRecords(data || [])
    setLoading(false)
  }, [])

  useEffect(() => () => { if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  const visibleRecords = useMemo(() => records.filter((item) => {
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter
    const text = `${item.full_name} ${item.position}`.toLowerCase()
    return matchesStatus && text.includes(query.trim().toLowerCase())
  }), [records, query, statusFilter])

  const startCreate = () => {
    setEditing('new'); setForm(emptyForm); setPositionChoice(''); setSelectedFile(null); setPreviewUrl(''); setFormError(''); setMessage({ text: '', error: false })
  }

  const startEdit = (item) => {
    setEditing(item.id)
    setForm({ full_name: item.full_name || '', position: item.position || '', description: item.description || '', term_start: item.term_start || '', term_end: item.term_end || '', contact_information: item.contact_information || '', display_order: String(item.display_order ?? 0), status: item.status || 'active' })
    setPositionChoice(positionOptions.includes(item.position) ? item.position : 'custom')
    setSelectedFile(null); setPreviewUrl(photoUrl(item.profile_image_path)); setFormError(''); setMessage({ text: '', error: false })
  }

  const cancelEdit = () => { setEditing(null); setSelectedFile(null); setPreviewUrl(''); setFormError('') }

  const choosePhoto = (file) => {
    if (!file) return
    setFormError(''); setSelectedFile(file); setPreviewUrl(URL.createObjectURL(file))
  }

  const saveOfficial = async (event) => {
    event.preventDefault()
    if (saving) return
    const data = new FormData(event.currentTarget)
    const values = Object.fromEntries(Object.keys(emptyForm).map((key) => [key, String(data.get(key) || '').trim()]))
    values.position = positionChoice === 'custom' ? String(data.get('custom_position') || '').trim() : positionChoice
    if (!values.full_name || !values.position) { setFormError('Enter the official’s name and position.'); return }
    if (values.term_start && values.term_end && values.term_start > values.term_end) { setFormError('Term end must be on or after term start.'); return }
    setSaving(true); setFormError(''); setMessage({ text: '', error: false })
    let uploadedPath = null
    const oldRecord = records.find((item) => item.id === editing)
    try {
      if (selectedFile) {
        const extension = selectedFile.type === 'image/jpeg' ? 'jpg' : selectedFile.type === 'image/png' ? 'png' : 'webp'
        uploadedPath = `${crypto.randomUUID()}.${extension}`
        const { error } = await supabase.storage.from(photoBucket).upload(uploadedPath, selectedFile, { contentType: selectedFile.type, upsert: false, cacheControl: '3600' })
        if (error) throw error
      }
      const payload = {
        full_name: values.full_name,
        position: values.position,
        description: values.description,
        profile_image_path: uploadedPath || oldRecord?.profile_image_path || null,
        term_start: values.term_start || null,
        term_end: values.term_end || null,
        contact_information: values.contact_information || null,
        display_order: Number(values.display_order || 0),
        status: values.status,
      }
      const result = editing === 'new'
        ? await supabase.from(tableName).insert(payload).select().single()
        : await supabase.from(tableName).update(payload).eq('id', editing).select().single()
      if (result.error) throw result.error
      if (uploadedPath && oldRecord?.profile_image_path) {
        const { error } = await supabase.storage.from(photoBucket).remove([oldRecord.profile_image_path])
        if (error) {
          setMessage({ text: 'Official saved, but the replaced image could not be removed. Please retry cleanup from Storage.', error: true })
          setEditing(null); setSelectedFile(null); setPreviewUrl('')
          await loadRecords()
          return
        }
      }
      setEditing(null); setSelectedFile(null); setPreviewUrl('')
      setMessage({ text: editing === 'new' ? 'Official added.' : 'Official updated.', error: false })
      await loadRecords()
    } catch (error) {
      if (uploadedPath) await supabase.storage.from(photoBucket).remove([uploadedPath])
      setFormError(error.message || 'The official could not be saved.')
    } finally { setSaving(false) }
  }

  const toggleStatus = async (item) => {
    const status = item.status === 'active' ? 'inactive' : 'active'
    const { error } = await supabase.from(tableName).update({ status }).eq('id', item.id)
    if (error) setMessage({ text: error.message || 'Status could not be updated.', error: true })
    else { setMessage({ text: `${item.full_name} marked ${status}.`, error: false }); await loadRecords() }
  }

  const deleteOfficial = async (event) => {
    event.preventDefault()
    if (!removeTarget || !deletePassword || deleteBusy) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError || !user?.email) throw new Error('Your administrator account could not be verified. Sign in again and retry.')
      const { error: passwordError } = await supabase.auth.signInWithPassword({ email: user.email, password: deletePassword })
      if (passwordError) throw new Error('The administrator password is incorrect. Please try again.')

      const { data, error } = await supabase.from(tableName).delete().eq('id', removeTarget.id).select('id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('The official could not be deleted. Your account may not have permission to remove this record.')

      let cleanupFailed = false
      if (removeTarget.profile_image_path) {
        const { error: storageError } = await supabase.storage.from(photoBucket).remove([removeTarget.profile_image_path])
        cleanupFailed = Boolean(storageError)
      }
      setMessage({ text: cleanupFailed ? 'Official deleted, but the photo could not be removed from storage.' : 'Official deleted.', error: cleanupFailed })
      deleteDialogRef.current?.close()
      await loadRecords()
    } catch (error) {
      setDeleteError(error.message || 'The official could not be deleted.')
    } finally {
      setDeletePassword('')
      setDeleteBusy(false)
    }
  }

  if (!accessReady) return null
  return <div className="container officials-admin-page">
    {Navigation && <Navigation />}
    <header className="officials-admin-heading"><div><p className="eyebrow">Public information</p><h1>Barangay Officials</h1><p>Manage the names, positions, photos, and terms shown in the public directory.</p></div></header>
    {message.text && <div className={`officials-admin-message ${message.error ? 'is-error' : ''}`} role={message.error ? 'alert' : 'status'}>{message.text}</div>}

    <section className="officials-admin-panel" aria-labelledby="official-list-title">
      <div className="officials-panel-heading"><div><h2 id="official-list-title">Directory records <span className="officials-count">{records.length}</span></h2><p>Active officials appear on the public client directory.</p></div><div className="officials-directory-tools"><div className="officials-list-filters"><label className="visually-hidden" htmlFor="official-search">Search officials</label><input id="official-search" type="search" placeholder="Search name or position" value={query} onChange={(e) => setQuery(e.target.value)} /><label className="visually-hidden" htmlFor="official-status-filter">Filter by status</label><select id="official-status-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div><button type="button" className="officials-add-button" onClick={startCreate}>Add official</button></div></div>
      {loading ? <p className="officials-admin-empty">Loading officials…</p> : visibleRecords.length ? <div className="officials-table-scroll"><table className="officials-table"><thead><tr><th>Official</th><th>Term</th><th>Order</th><th>Status</th><th>Actions</th></tr></thead><tbody>{visibleRecords.map((item) => <tr key={item.id}><td><div className="officials-table-person"><OfficialAvatar key={`${item.id}:${item.profile_image_path || 'none'}`} item={item} /><span><strong>{item.full_name}</strong><small>{item.position}</small></span></div></td><td>{item.term_start || item.term_end ? `${item.term_start || '—'} to ${item.term_end || '—'}` : 'Not set'}</td><td>{item.display_order}</td><td><span className={`officials-status-pill ${item.status}`}>{item.status}</span></td><td><div className="officials-row-actions"><button type="button" className="officials-secondary-button" onClick={() => startEdit(item)}>Edit</button><button type="button" className="officials-secondary-button" onClick={() => void toggleStatus(item)}>{item.status === 'active' ? 'Deactivate' : 'Activate'}</button><button type="button" className="officials-delete-button" onClick={() => { setMessage({ text: '', error: false }); setRemoveTarget(item) }}>Delete</button></div></td></tr>)}</tbody></table></div> : <div className="officials-admin-empty"><strong>{records.length ? 'No officials match these filters.' : 'No officials have been added yet.'}</strong><p>{records.length ? 'Try a different name or status.' : 'Use Add official to publish the first directory record.'}</p></div>}
    </section>
    <dialog ref={formDialogRef} className="officials-form-dialog" aria-labelledby="official-form-title" onClose={cancelEdit} onCancel={(event) => { if (saving) event.preventDefault() }} onClick={(event) => { if (event.target === event.currentTarget && !saving) event.currentTarget.close() }}>
      {editing !== null && <>
        <div className="officials-dialog-heading"><div><p className="officials-dialog-eyebrow">Public directory</p><h2 id="official-form-title">{editing === 'new' ? 'Add an official' : 'Edit official'}</h2><p>Name and position are required. Dates and public contact details are optional.</p></div><button type="button" className="officials-dialog-close" aria-label="Close form" onClick={() => formDialogRef.current?.close()} disabled={saving}>×</button></div>
        <form className="officials-admin-form" onSubmit={saveOfficial}>
          <div className="officials-photo-field"><div className="officials-photo-preview">{previewUrl ? <img src={previewUrl} alt="Selected official portrait preview" /> : <span aria-hidden="true">Photo</span>}</div><div className="officials-photo-controls"><span className="officials-photo-label">Profile photograph</span><OfficialPhotoPicker onChange={choosePhoto} disabled={saving} /><small>JPG, PNG, or WebP · 3 MB maximum</small></div></div>
          <label>Full name <span className="required-mark">*</span><input name="full_name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} maxLength="160" autoComplete="name" required /></label>
          <label>Position <span className="required-mark">*</span><select value={positionChoice} onChange={(event) => { const value = event.target.value; setPositionChoice(value); if (value !== 'custom') setForm({ ...form, position: value }); else setForm({ ...form, position: '' }) }} required><option value="" disabled>Select a position</option>{positionOptions.map((position) => <option key={position} value={position}>{position}</option>)}<option value="custom">Custom position…</option></select></label>
          {positionChoice === 'custom' && <label>Custom position <span className="required-mark">*</span><input name="custom_position" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} maxLength="120" placeholder="Enter an official position" required /></label>}
          <label className="officials-field-wide">Responsibilities / description<textarea name="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength="600" rows="3" /></label>
          <label>Term start<input name="term_start" type="date" value={form.term_start} onChange={(e) => setForm({ ...form, term_start: e.target.value })} /></label>
          <label>Term end<input name="term_end" type="date" value={form.term_end} min={form.term_start || undefined} onChange={(e) => setForm({ ...form, term_end: e.target.value })} /></label>
          <label>Public contact information<input name="contact_information" value={form.contact_information} onChange={(e) => setForm({ ...form, contact_information: e.target.value })} maxLength="200" placeholder="Optional phone or email" /></label>
          <label>Display order<input name="display_order" type="number" min="0" step="1" value={form.display_order} onChange={(e) => setForm({ ...form, display_order: e.target.value })} /></label>
          <label>Status<select name="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
          {formError && <p className="officials-form-error officials-field-wide" role="alert">{formError}</p>}
          <div className="officials-form-actions officials-field-wide"><button type="submit" disabled={saving}>{saving ? 'Saving…' : editing === 'new' ? 'Create official' : 'Save changes'}</button><button type="button" className="officials-secondary-button" onClick={() => formDialogRef.current?.close()} disabled={saving}>Cancel</button></div>
        </form>
      </>}
    </dialog>
    <dialog ref={deleteDialogRef} className="resident-delete-dialog" aria-labelledby="official-delete-title" onClose={() => { setRemoveTarget(null); setDeletePassword(''); setDeleteError('') }} onCancel={(event) => { if (deleteBusy) event.preventDefault() }} onClick={(event) => { if (event.target === event.currentTarget && !deleteBusy) event.currentTarget.close() }}>
      {removeTarget && <form className="resident-delete-form" onSubmit={deleteOfficial}>
        <p className="resident-delete-eyebrow">Permanent deletion</p>
        <h2 id="official-delete-title">Remove {removeTarget.full_name || 'this official'}?</h2>
        <p className="resident-delete-warning">This permanently deletes the official’s record from the public directory and removes their uploaded profile photo. This action cannot be undone.</p>
        {deleteError && <p className="resident-delete-error" role="alert">{deleteError}</p>}
        <label>Admin password
          <input type="password" name="admin_password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} autoComplete="current-password" required disabled={deleteBusy} />
        </label>
        <p className="resident-delete-hint">Enter your administrator password to confirm this permanent deletion.</p>
        <div className="resident-delete-actions"><button type="button" className="secondary" onClick={() => deleteDialogRef.current?.close()} disabled={deleteBusy}>Cancel</button><button type="submit" className="danger" disabled={deleteBusy || !deletePassword}>{deleteBusy ? 'Removing…' : 'Delete permanently'}</button></div>
      </form>}
    </dialog>
  </div>
}
