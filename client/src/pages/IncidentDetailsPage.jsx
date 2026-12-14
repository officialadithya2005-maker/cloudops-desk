import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { ROLES } from '../utils/roles'
import { ErrorState } from '../components/ErrorState'
import { LoadingState } from '../components/LoadingState'
import { deleteIncident, getIncident, updateIncident } from '../services/api/incidents'

const SEVERITIES = ['Low', 'Medium', 'High', 'Critical']
const STATUSES = ['Open', 'Investigating', 'Resolved']

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function reference(value) {
  if (!value) return '—'
  return typeof value === 'object' ? value.name || value.email || value._id || '—' : String(value)
}

export function IncidentDetailsPage() {
  const { incidentId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === ROLES.ADMIN
  const [incident, setIncident] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const requestKey = `${incidentId}:${attempt}`
  const [loadedKey, setLoadedKey] = useState('')
  const loading = loadedKey !== requestKey
  const [success, setSuccess] = useState(location.state?.successMessage || '')
  const [status, setStatus] = useState('')
  const [severity, setSeverity] = useState('')
  const [assignee, setAssignee] = useState('')
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    getIncident(incidentId, { signal: controller.signal })
      .then((details) => {
        if (active) {
          setIncident(details)
          setStatus(details.status)
          setSeverity(details.severity)
          setAssignee(reference(details.assignedEngineer) === '—' ? '' : reference(details.assignedEngineer))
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
    return () => { active = false; controller.abort() }
  }, [incidentId, requestKey])

  async function handleSave(event) {
    event.preventDefault()
    setActionError('')
    setSuccess('')
    const changes = isAdmin
      ? { status, severity, assignedEngineer: assignee.trim() || null }
      : { status }
    setSaving(true)
    try {
      const updated = await updateIncident(incidentId, changes)
      setIncident(updated)
      setStatus(updated.status)
      setSeverity(updated.severity)
      setAssignee(reference(updated.assignedEngineer) === '—' ? '' : reference(updated.assignedEngineer))
      setSuccess('Incident updated successfully.')
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!window.confirm('Delete this incident? This action cannot be undone.')) return
    setDeleting(true)
    setActionError('')
    try {
      await deleteIncident(incidentId)
      navigate('/incidents', { replace: true })
    } catch (requestError) {
      setActionError(requestError.message)
      setDeleting(false)
    }
  }

  if (loading) return <LoadingState message="Loading incident details..." />
  if (error) {
    return <ErrorState message={error} onRetry={() => {
      setError('')
      setAttempt((value) => value + 1)
    }} />
  }
  if (!incident) return <ErrorState message="Incident details are unavailable." />

  return (
    <div className="incident-page">
      <header className="incident-heading">
        <div>
          <Link className="incident-breadcrumb" to="/incidents">← All incidents</Link>
          <p className="eyebrow">Incident details</p>
          <h1>{incident.title}</h1>
          <span className="incident-reference">ID: {incident._id}</span>
        </div>
        <div className="incident-heading-badges">
          <span className={`severity-badge severity-${incident.severity?.toLowerCase()}`}>{incident.severity}</span>
          <span className={`status-badge status-${incident.status?.toLowerCase()}`}>{incident.status}</span>
        </div>
      </header>

      {success ? <p className="incident-success" role="status">{success}</p> : null}
      {actionError ? <p className="incident-form-error" role="alert">{actionError}</p> : null}
      <div className="incident-detail-grid">
        <section className="dashboard-panel incident-description">
          <h2>Description</h2>
          <p>{incident.description}</p>
        </section>
        <section className="dashboard-panel incident-metadata">
          <h2>Incident information</h2>
          <dl>
            <div><dt>Service</dt><dd>{reference(incident.service)}</dd></div>
            <div><dt>Severity</dt><dd>{incident.severity}</dd></div>
            <div><dt>Status</dt><dd>{incident.status}</dd></div>
            <div><dt>Assigned engineer</dt><dd>{reference(incident.assignedEngineer) === '—' ? 'Unassigned' : reference(incident.assignedEngineer)}</dd></div>
            <div><dt>Created by</dt><dd>{reference(incident.createdBy)}</dd></div>
            <div><dt>Created</dt><dd>{formatDate(incident.createdAt)}</dd></div>
            <div><dt>Last updated</dt><dd>{formatDate(incident.updatedAt)}</dd></div>
          </dl>
        </section>
      </div>
      <form className="dashboard-panel incident-update-form" onSubmit={handleSave}>
        <h2>Update incident</h2>
        <div className="incident-form-row">
          <label><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}>{STATUSES.map((value) => <option key={value}>{value}</option>)}</select></label>
          {isAdmin ? (
            <>
              <label><span>Severity</span><select value={severity} onChange={(event) => setSeverity(event.target.value)}>{SEVERITIES.map((value) => <option key={value}>{value}</option>)}</select></label>
              <label><span>Assigned engineer ID</span><input value={assignee} onChange={(event) => setAssignee(event.target.value)} placeholder="Leave empty to unassign" /></label>
            </>
          ) : null}
        </div>
        <div className="incident-form-actions">
          {isAdmin ? <button className="danger-button" type="button" onClick={handleDelete} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete incident'}</button> : null}
          <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    </div>
  )
}
