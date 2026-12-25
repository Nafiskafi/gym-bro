import express from 'express';

import { healthRouter } from './routes/health.js';

const port = Number(process.env.API_PORT ?? 3000);
const app = express();

app.disable('x-powered-by');
app.use(healthRouter);

app.listen(port, '0.0.0.0', () => {
  console.log(`GYM BRO API listening on port ${port}`);
});
