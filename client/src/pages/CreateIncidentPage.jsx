import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ErrorState } from '../components/ErrorState'
import { LoadingState } from '../components/LoadingState'
import { createIncident, listServices } from '../services/api/incidents'

const SEVERITIES = ['Low', 'Medium', 'High', 'Critical']

export function CreateIncidentPage() {
  const navigate = useNavigate()
  const [services, setServices] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [severity, setSeverity] = useState('Medium')
  const [service, setService] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    listServices({ signal: controller.signal })
      .then((items) => {
        if (active) {
          setServices(items)
          setLoadError('')
          if (items.length) setService((current) => current || items[0]._id)
        }
      })
      .catch((requestError) => {
        if (active && requestError.name !== 'CanceledError') setLoadError(requestError.message)
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false; controller.abort() }
  }, [attempt])

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    const trimmedTitle = title.trim()
    const trimmedDescription = description.trim()
    if (trimmedTitle.length < 3 || trimmedTitle.length > 200) {
      setError('Title must be between 3 and 200 characters.')
      return
    }
    if (!trimmedDescription || trimmedDescription.length > 10000) {
      setError('Description is required and must be no more than 10,000 characters.')
      return
    }
    if (!service) {
      setError('Select a service for this incident.')
      return
    }

    setSubmitting(true)
    try {
      const incident = await createIncident({
        title: trimmedTitle,
        description: trimmedDescription,
        severity,
        service,
      })
      navigate(`/incidents/${encodeURIComponent(incident._id)}`, {
        replace: true,
        state: { successMessage: 'Incident created successfully.' },
      })
    } catch (requestError) {
      setError(requestError.message)
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingState message="Loading services..." />
  if (loadError) {
    return <ErrorState message={loadError} onRetry={() => {
      setLoadError('')
      setLoading(true)
      setAttempt((value) => value + 1)
    }} />
  }

  return (
    <div className="incident-page">
      <header className="incident-heading">
        <div><p className="eyebrow">Incident management</p><h1>Create incident</h1></div>
        <Link className="secondary-button incident-back-link" to="/incidents">Back to incidents</Link>
      </header>
      {services.length === 0 ? (
        <section className="dashboard-panel incident-empty">
          <h2>No services available</h2>
          <p>An incident must be linked to an existing service. Ask an Admin to add a service before creating an incident.</p>
        </section>
      ) : (
        <form className="dashboard-panel incident-form" onSubmit={handleSubmit} noValidate>
          {error ? <p className="incident-form-error" role="alert">{error}</p> : null}
          <label>
            <span>Title</span>
            <input required minLength={3} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
            <small>3–200 characters</small>
          </label>
          <label>
            <span>Description</span>
            <textarea required maxLength={10000} rows={7} value={description} onChange={(event) => setDescription(event.target.value)} />
            <small>{description.length}/10,000 characters</small>
          </label>
          <div className="incident-form-row">
            <label>
              <span>Severity</span>
              <select value={severity} onChange={(event) => setSeverity(event.target.value)}>
                {SEVERITIES.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label>
              <span>Service</span>
              <select required value={service} onChange={(event) => setService(event.target.value)}>
                {services.map((item) => <option key={item._id} value={item._id}>{item.name} · {item.status}</option>)}
              </select>
            </label>
          </div>
          <div className="incident-form-actions">
            <Link className="secondary-button" to="/incidents">Cancel</Link>
            <button className="primary-button" type="submit" disabled={submitting}>{submitting ? 'Creating…' : 'Create incident'}</button>
          </div>
        </form>
      )}
    </div>
  )
}
