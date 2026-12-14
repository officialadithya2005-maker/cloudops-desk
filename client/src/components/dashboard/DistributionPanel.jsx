export function DistributionPanel({ title, counts, colors, emptyMessage }) {
  const entries = Object.entries(counts)
  const total = entries.reduce((sum, [, count]) => sum + count, 0)

  return (
    <section className="dashboard-panel" aria-label={title}>
      <div className="panel-heading">
        <h2>{title}</h2>
        <span className="panel-total">{total} total</span>
      </div>
      {total === 0 ? (
        <p className="dashboard-empty">{emptyMessage}</p>
      ) : (
        <ul className="distribution-list">
          {entries.map(([label, count]) => {
            const percentage = total ? (count / total) * 100 : 0
            return (
              <li className="distribution-item" key={label}>
                <div className="distribution-label">
                  <span>{label}</span>
                  <span>{count} · {Math.round(percentage)}%</span>
                </div>
                <div
                  className="distribution-track"
                  role="progressbar"
                  aria-label={`${label} incidents`}
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-valuenow={count}
                >
                  <span
                    className={`distribution-fill ${colors[label]}`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
