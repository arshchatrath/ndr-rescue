export default function Home() {
  return (
    <main className="wrap" style={{ minHeight: '100dvh', alignContent: 'center' }}>
      <div className="door">
        <div className="tray"><div className="card pad gap" style={{ height: '100%', alignContent: 'space-between', gap: 48 }}>
          <p className="muted">NDR Rescue, a pilot for Dellivery</p>
          <div className="gap"><h1>The delivery failed. Let’s fix it over chat.</h1>
            <p className="muted" style={{ maxWidth: '48ch' }}>The assistant messages the customer in English, Hindi, Hinglish or Tamil, agrees a fix, and saves it in the courier system once. The desk can step in at any time.</p></div>
          <p className="small muted">All customers, brands and orders here are test data from the pilot sandbox.</p>
        </div></div>
        <div className="stack">
          <div className="tray"><div className="card pad gap"><h2>Be the customer</h2><p className="muted">Pick a reason for the failed delivery and chat with the assistant. You will see what the desk sees beside it.</p><div><a className="btn go" href="/try">Start a chat</a></div></div></div>
          <div className="tray"><div className="card pad gap"><h2>Run the desk</h2><p className="muted">See every shipment, take over a chat, and check how many deliveries were rescued. The test login is on the sign-in page.</p><div><a className="btn" href="/desk">Open the desk</a></div></div></div>
        </div>
      </div>
    </main>
  );
}
