const CARDS = [
  { key: 'total', label: 'Total incidents', tone: 'total' },
  { key: 'Open', label: 'Open incidents', tone: 'open' },
  { key: 'Investigating', label: 'Investigating', tone: 'investigating' },
  { key: 'Resolved', label: 'Resolved incidents', tone: 'resolved' },
]

export function SummaryCards({ incidents }) {
  return (
    <section className="summary-grid" aria-label="Incident summary">
      {CARDS.map(({ key, label, tone }) => (
        <article className={`summary-card summary-${tone}`} key={key}>
          <p>{label}</p>
          <strong>{key === 'total' ? incidents.total : (incidents.byStatus[key] ?? 0)}</strong>
        </article>
      ))}
    </section>
  )
}
