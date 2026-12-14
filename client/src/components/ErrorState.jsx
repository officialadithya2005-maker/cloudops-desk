export function ErrorState({ message, onRetry }) {
  return (
    <div className="state-panel state-error" role="alert">
      <p>{message}</p>
      {onRetry ? (
        <button type="button" className="secondary-button" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  )
}
