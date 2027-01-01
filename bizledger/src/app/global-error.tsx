"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#E9EDEA",
          color: "#10231C",
          fontFamily: "system-ui, sans-serif",
          padding: "1rem",
        }}
      >
        <div
          style={{
            maxWidth: "26rem",
            width: "100%",
            background: "#fff",
            border: "1px solid #c3cec8",
            borderRadius: "7px",
            padding: "2rem",
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: "1.4rem", margin: "0 0 0.75rem" }}>Something went wrong</h1>
          <p style={{ fontSize: "0.95rem", lineHeight: 1.6, color: "#4c6157", margin: "0 0 1.5rem" }}>
            BizLedger could not load right now. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              minHeight: "44px",
              borderRadius: "7px",
              border: 0,
              background: "#0E3B2E",
              color: "#fff",
              fontWeight: 600,
              padding: "0 1.25rem",
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
