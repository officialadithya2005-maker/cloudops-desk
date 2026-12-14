export function LoadingState({ message = 'Loading...' }) {
  return (
    <div className="state-panel" role="status" aria-live="polite">
      {message}
    </div>
  )
}
