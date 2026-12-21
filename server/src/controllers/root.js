export function getStatus(req, res) {
  res.send('Krikbuzz Live backend is running.');
}

export function getHealth(req, res) {
  res.json({ status: 'ok' });
}
