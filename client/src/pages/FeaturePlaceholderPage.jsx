import { Link, useParams } from 'react-router-dom'

export function FeaturePlaceholderPage({ title }) {
  const { incidentId } = useParams()

  return (
    <section className="dashboard-panel placeholder-panel">
      <p className="eyebrow">Coming soon</p>
      <h1>{title}</h1>
      {incidentId ? <p>Incident reference: {incidentId}</p> : null}
      <p>This workspace area will be available in a later phase.</p>
      <Link to="/">Return to overview</Link>
    </section>
  )
}
