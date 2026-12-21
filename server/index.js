import express from 'express';

const app = express();
const port = process.env.PORT || 5000;

app.use(express.json());

app.get('/', (req, res) => {
  res.send('Krikbuzz Live backend is running.');
});

app.listen(port, () => {
  console.log(`Krikbuzz Live backend listening on port ${port}`);
});
