export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading</span>
      <div className="skeleton" style={{ height: 32, width: "34%", marginBottom: 12 }} />
      <div className="skeleton" style={{ height: 16, width: "52%", marginBottom: 28 }} />
      <div className="row" style={{ marginBottom: 24 }}>
        <div className="skeleton" style={{ height: 40, width: 150 }} />
        <div className="skeleton" style={{ height: 40, width: 130 }} />
      </div>
      <div className="skeleton" style={{ height: 96, marginBottom: 24 }} />
      <div className="skeleton" style={{ height: 220, marginBottom: 24 }} />
      <div className="skeleton" style={{ height: 14, width: "90%", marginBottom: 10 }} />
      <div className="skeleton" style={{ height: 14, width: "80%", marginBottom: 10 }} />
      <div className="skeleton" style={{ height: 14, width: "85%" }} />
    </div>
  );
}
