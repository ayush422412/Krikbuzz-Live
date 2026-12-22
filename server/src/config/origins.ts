const defaultOrigins = process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173';
export const origins = (process.env.CORS_ORIGINS ?? defaultOrigins)
  .split(',').map((origin) => origin.trim()).filter(Boolean);
