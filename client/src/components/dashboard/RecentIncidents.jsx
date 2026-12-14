import { Link } from 'react-router-dom'

function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function RecentIncidents({ incidents }) {
  return (
    <section className="dashboard-panel recent-panel" aria-labelledby="recent-incidents-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Latest activity</p>
          <h2 id="recent-incidents-title">Recent incidents</h2>
        </div>
        <Link className="panel-link" to="/incidents">View incidents</Link>
      </div>

      {incidents.length === 0 ? (
        <p className="dashboard-empty">No incidents to show yet.</p>
      ) : (
        <ul className="recent-list">
          {incidents.map((incident) => (
            <li className="recent-row" key={incident._id}>
              <div className="recent-main">
                <Link
                  className="incident-title"
                  to={`/incidents/${encodeURIComponent(incident._id)}`}
                >
                  {incident.title}
                </Link>
                <span className="recent-service">{incident.service?.name || 'Service unavailable'}</span>
              </div>
              <span className={`severity-badge severity-${incident.severity?.toLowerCase()}`}>
                {incident.severity}
              </span>
              <span className={`status-badge status-${incident.status?.toLowerCase()}`}>
                {incident.status}
              </span>
              <time className="recent-date" dateTime={incident.createdAt}>
                {formatDate(incident.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
