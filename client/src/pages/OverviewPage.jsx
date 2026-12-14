import { useEffect, useState } from 'react'
import { ErrorState } from '../components/ErrorState'
import { LoadingState } from '../components/LoadingState'
import { DistributionPanel } from '../components/dashboard/DistributionPanel'
import { RecentIncidents } from '../components/dashboard/RecentIncidents'
import { SummaryCards } from '../components/dashboard/SummaryCards'
import { getDashboardSummary } from '../services/api/dashboard'

const SEVERITY_COLORS = {
  Low: 'bar-low',
  Medium: 'bar-medium',
  High: 'bar-high',
  Critical: 'bar-critical',
}

const STATUS_COLORS = {
  Open: 'bar-open',
  Investigating: 'bar-investigating',
  Resolved: 'bar-resolved',
}

export function OverviewPage() {
  const [summary, setSummary] = useState(null)
  const [recentIncidents, setRecentIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    getDashboardSummary({ signal: controller.signal })
      .then((response) => {
        if (active) {
          setSummary(response.summary)
          setRecentIncidents(response.recentIncidents || [])
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [attempt])

  function retry() {
    setError('')
    setLoading(true)
    setAttempt((currentAttempt) => currentAttempt + 1)
  }

  if (loading) return <LoadingState message="Loading operations summary..." />
  if (error) return <ErrorState message={error} onRetry={retry} />
  if (!summary?.incidents || !summary?.services) {
    return <ErrorState message="The dashboard response was incomplete." onRetry={retry} />
  }

  const incidents = {
    total: summary.incidents.total ?? 0,
    byStatus: summary.incidents.byStatus ?? {},
    bySeverity: summary.incidents.bySeverity ?? {},
  }
  const hasIncidents = summary.incidents.total > 0

  return (
    <div className="dashboard-page">
      <header className="dashboard-heading">
        <div>
          <p className="eyebrow">Operations overview</p>
          <h1>Incident dashboard</h1>
          <p className="dashboard-subtitle">
            Live incident health and recent activity for your workspace.
          </p>
        </div>
        <span className="live-indicator"><span /> Live summary</span>
      </header>

      <SummaryCards incidents={incidents} />

      <div className="analytics-grid">
        <DistributionPanel
          title="Incidents by severity"
          counts={incidents.bySeverity}
          colors={SEVERITY_COLORS}
          emptyMessage="No incidents are available for severity analysis."
        />
        <DistributionPanel
          title="Incidents by status"
          counts={incidents.byStatus}
          colors={STATUS_COLORS}
          emptyMessage="No incidents are available for status analysis."
        />
      </div>

      <RecentIncidents incidents={recentIncidents} />
      {!hasIncidents ? (
        <p className="dashboard-footnote">Incident metrics reflect the data available to your account.</p>
      ) : null}
    </div>
  )
}
