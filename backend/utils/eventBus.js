// Lightweight Server-Sent Events (SSE) broadcaster for real-time admin updates.
const clients = new Set();

function addClient(res) {
  clients.add(res);
  res.on('close', () => {
    clients.delete(res);
  });
}

function emitEvent(channel, payload = {}) {
  const data = JSON.stringify({
    channel,
    timestamp: new Date().toISOString(),
    ...payload,
  });
  const frame = `event: update\ndata: ${data}\n\n`;
  for (const res of clients) {
    try {
      res.write(frame);
    } catch {
      clients.delete(res);
    }
  }
}

module.exports = { addClient, emitEvent };
