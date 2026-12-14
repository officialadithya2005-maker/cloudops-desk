import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState } from '../components/ErrorState'
import { LoadingState } from '../components/LoadingState'
import { listIncidents } from '../services/api/incidents'

const SEVERITIES = ['Low', 'Medium', 'High', 'Critical']
const STATUSES = ['Open', 'Investigating', 'Resolved']
const PAGE_SIZE = 10

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function IncidentsPage() {
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [severity, setSeverity] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const requestKey = JSON.stringify([search, severity, status, page, attempt])
  const [loadedKey, setLoadedKey] = useState('')
  const loading = loadedKey !== requestKey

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
    listIncidents({
      ...(search ? { q: search } : {}),
      ...(severity ? { severity } : {}),
      ...(status ? { status } : {}),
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
  }, [search, severity, status, page, attempt, requestKey])

  if (loading && !result) return <LoadingState message="Loading incidents..." />
  if (error && !result) {
    return <ErrorState message={error} onRetry={() => {
      setError('')
      setAttempt((value) => value + 1)
    }} />
  }

  const incidents = result?.incidents || []
  const pagination = result?.pagination

  return (
    <div className="incident-page">
      <header className="incident-heading">
        <div>
          <p className="eyebrow">Operations</p>
          <h1>Incidents</h1>
          <p className="dashboard-subtitle">Track and manage incidents affecting your services.</p>
        </div>
        <Link className="primary-button incident-create-link" to="/incidents/new">Create incident</Link>
      </header>

      <section className="dashboard-panel incident-list-panel" aria-label="Incident list">
        <div className="incident-filters">
          <label className="incident-search">
            <span>Search incidents</span>
            <input
              type="search"
              value={query}
              maxLength={100}
              placeholder="Search title or description"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label>
            <span>Severity</span>
            <select value={severity} onChange={(event) => { setSeverity(event.target.value); setPage(1) }}>
              <option value="">All severities</option>
              {SEVERITIES.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label>
            <span>Status</span>
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option value="">All statuses</option>
              {STATUSES.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
        </div>

        {error ? <div className="incident-inline-error" role="alert">{error} <button type="button" onClick={() => setAttempt((value) => value + 1)}>Retry</button></div> : null}
        {loading ? <LoadingState message="Updating incident list..." /> : null}
        {!loading && incidents.length === 0 ? (
          <div className="incident-empty">
            <h2>No incidents found</h2>
            <p>{search || severity || status ? 'Try adjusting your search or filters.' : 'There are no incidents available for your account yet.'}</p>
            <Link to="/incidents/new" className="primary-button">Create incident</Link>
          </div>
        ) : null}

        {incidents.length > 0 ? (
          <>
            <div className={`incident-table-wrap${loading ? ' is-loading' : ''}`}>
              <table className="incident-table">
                <thead>
                  <tr><th>Incident</th><th>Severity</th><th>Status</th><th>Service</th><th>Assignee</th><th>Created</th></tr>
                </thead>
                <tbody>
                  {incidents.map((incident) => (
                    <tr key={incident._id}>
                      <td data-label="Incident">
                        <Link className="incident-title" to={`/incidents/${encodeURIComponent(incident._id)}`}>{incident.title}</Link>
                        <span className="incident-reference">{incident._id}</span>
                      </td>
                      <td data-label="Severity"><span className={`severity-badge severity-${incident.severity?.toLowerCase()}`}>{incident.severity}</span></td>
                      <td data-label="Status"><span className={`status-badge status-${incident.status?.toLowerCase()}`}>{incident.status}</span></td>
                      <td data-label="Service">{incident.service?.name || incident.service || '—'}</td>
                      <td data-label="Assignee">{incident.assignedEngineer?.name || incident.assignedEngineer || 'Unassigned'}</td>
                      <td data-label="Created">{formatDate(incident.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="incident-pagination">
              <span>{pagination?.totalItems ?? incidents.length} incidents · Page {pagination?.page ?? page} of {Math.max(pagination?.totalPages ?? 1, 1)}</span>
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
