import { useEffect, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { ROLES } from '../utils/roles'
import { ErrorState } from '../components/ErrorState'
import { LoadingState } from '../components/LoadingState'
import { createService, deleteService, listServices, updateService } from '../services/api/services'

const STATUSES = ['Operational', 'Degraded', 'Maintenance']
const PAGE_SIZE = 10

function emptyForm() {
  return { name: '', description: '', status: 'Operational' }
}

export function ServicesPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === ROLES.ADMIN
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const requestKey = JSON.stringify([search, page, attempt])
  const [loadedKey, setLoadedKey] = useState('')
  const loading = loadedKey !== requestKey
  const [formMode, setFormMode] = useState('')
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [formSuccess, setFormSuccess] = useState('')
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1)
      setSearch(query.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    listServices({
      ...(search ? { q: search } : {}),
      page,
      limit: PAGE_SIZE,
    }, { signal: controller.signal })
      .then((response) => {
        if (active) {
          setResult(response)
          setError('')
          setLoadedKey(requestKey)
        }
      })
      .catch((requestError) => {
        if (active && requestError.name !== 'CanceledError') {
          setError(requestError.message)
          setLoadedKey(requestKey)
        }
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [search, page, attempt, requestKey])

  function openCreate() {
    setForm(emptyForm())
    setEditingId('')
    setFormMode('create')
    setFormError('')
    setFormSuccess('')
  }

  function openEdit(service) {
    setForm({
      name: service.name || '',
      description: service.description || '',
      status: service.status,
    })
    setEditingId(service._id)
    setFormMode('edit')
    setFormError('')
    setFormSuccess('')
  }

  function closeForm() {
    setFormMode('')
    setEditingId('')
    setFormError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')
    setFormSuccess('')
    const name = form.name.trim()
    const description = form.description.trim()
    if (name.length < 2 || name.length > 120) {
      setFormError('Service name must be between 2 and 120 characters.')
      return
    }
    if (description.length > 1000) {
      setFormError('Description must be no more than 1,000 characters.')
      return
    }

    setSaving(true)
    try {
      const payload = { name, description, status: form.status }
      if (formMode === 'create') {
        await createService(payload)
        setFormSuccess('Service created successfully.')
      } else {
        await updateService(editingId, payload)
        setFormSuccess('Service updated successfully.')
      }
      closeForm()
      setAttempt((value) => value + 1)
    } catch (requestError) {
      setFormError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(service) {
    if (!window.confirm(`Delete “${service.name}”? This cannot be undone.`)) return
    setActionError('')
    setDeletingId(service._id)
    try {
      await deleteService(service._id)
      setFormSuccess(`Service “${service.name}” deleted.`)
      if (result?.services?.length === 1 && page > 1) setPage((value) => value - 1)
      else setAttempt((value) => value + 1)
    } catch (requestError) {
      setActionError(requestError.status === 409
        ? `Cannot delete “${service.name}” because incidents still reference it.`
        : requestError.message)
    } finally {
      setDeletingId('')
    }
  }

  if (loading && !result) return <LoadingState message="Loading services..." />
  if (error && !result) {
    return <ErrorState message={error} onRetry={() => {
      setError('')
      setAttempt((value) => value + 1)
    }} />
  }

  const services = result?.services || []
  const pagination = result?.pagination

  return (
    <div className="service-page">
      <header className="incident-heading">
        <div>
          <p className="eyebrow">Operations</p>
          <h1>Services</h1>
          <p className="dashboard-subtitle">View the services in your workspace and their current health.</p>
        </div>
        {isAdmin ? <button className="primary-button" type="button" onClick={openCreate}>Add service</button> : null}
      </header>

      {formSuccess ? <p className="incident-success" role="status">{formSuccess}</p> : null}
      {actionError ? <div className="incident-form-error" role="alert">{actionError} <button type="button" onClick={() => setActionError('')}>Dismiss</button></div> : null}

      {formMode ? (
        <form className="dashboard-panel service-form" onSubmit={handleSubmit} noValidate>
          <div className="panel-heading">
            <h2>{formMode === 'create' ? 'Add service' : 'Edit service'}</h2>
            <button type="button" className="service-close-button" onClick={closeForm} aria-label="Close form">Close</button>
          </div>
          {formError ? <p className="incident-form-error" role="alert">{formError}</p> : null}
          <label>
            <span>Name</span>
            <input required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} />
            <small>2–120 characters</small>
          </label>
          <label>
            <span>Description</span>
            <textarea maxLength={1000} rows={3} value={form.description} onChange={(event) => setForm((value) => ({ ...value, description: event.target.value }))} />
            <small>{form.description.length}/1,000 characters</small>
          </label>
          <label>
            <span>Status</span>
            <select value={form.status} onChange={(event) => setForm((value) => ({ ...value, status: event.target.value }))}>
              {STATUSES.map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
          <div className="incident-form-actions">
            <button type="button" className="secondary-button" onClick={closeForm}>Cancel</button>
            <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Saving…' : formMode === 'create' ? 'Create service' : 'Save changes'}</button>
          </div>
        </form>
      ) : null}

      <section className="dashboard-panel service-list-panel" aria-label="Service list">
        <label className="service-search">
          <span>Search services</span>
          <input type="search" value={query} maxLength={100} placeholder="Search by service name" onChange={(event) => setQuery(event.target.value)} />
        </label>
        {error ? <div className="incident-inline-error" role="alert">{error} <button type="button" onClick={() => setAttempt((value) => value + 1)}>Retry</button></div> : null}
        {loading ? <LoadingState message="Updating services..." /> : null}
        {!loading && services.length === 0 ? (
          <div className="incident-empty">
            <h2>No services found</h2>
            <p>{search ? 'Try another search.' : 'There are no services available in this workspace.'}</p>
            {isAdmin && !search ? <button className="primary-button" type="button" onClick={openCreate}>Add service</button> : null}
          </div>
        ) : null}
        {services.length > 0 ? (
          <>
            <div className={`service-grid${loading ? ' is-loading' : ''}`}>
              {services.map((service) => (
                <article className="service-card" key={service._id}>
                  <div className="service-card-heading">
                    <div>
                      <h2>{service.name}</h2>
                      <span className={`service-status service-status-${service.status?.toLowerCase()}`}>{service.status}</span>
                    </div>
                    {isAdmin ? (
                      <div className="service-card-actions">
                        <button className="secondary-button" type="button" onClick={() => openEdit(service)}>Edit</button>
                        <button className="danger-button" type="button" disabled={deletingId === service._id} onClick={() => handleDelete(service)}>{deletingId === service._id ? 'Deleting…' : 'Delete'}</button>
                      </div>
                    ) : null}
                  </div>
                  <p>{service.description || 'No description provided.'}</p>
                </article>
              ))}
            </div>
            <div className="incident-pagination">
              <span>{pagination?.totalItems ?? services.length} services · Page {pagination?.page ?? page} of {Math.max(pagination?.totalPages ?? 1, 1)}</span>
              <div>
                <button className="secondary-button" type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(value - 1, 1))}>Previous</button>
                <button className="secondary-button" type="button" disabled={loading || page >= (pagination?.totalPages ?? 1)} onClick={() => setPage((value) => value + 1)}>Next</button>
              </div>
            </div>
          </>
        ) : null}
      </section>
    </div>
  )
}
