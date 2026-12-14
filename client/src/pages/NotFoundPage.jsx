import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <section className="page-card">
      <h1>Page not found</h1>
      <Link to="/">Return to overview</Link>
    </section>
  )
}
