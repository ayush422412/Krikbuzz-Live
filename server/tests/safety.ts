if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to run tests with NODE_ENV=production.');
}

for (const [name, value] of [
  ['MONGODB_URI', process.env.TEST_MONGODB_URI || process.env.MONGODB_URI],
  ['REDIS_URL', process.env.REDIS_URL],
] as const) {
  if (!value) continue;
  let hostname: string;
  try {
    hostname = new URL(value).hostname;
  } catch {
    throw new Error(`Refusing tests because ${name} is not a valid URL.`);
  }
  if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname)) {
    const allow = name === 'MONGODB_URI' ? process.env.ALLOW_REMOTE_TEST_MONGODB : process.env.ALLOW_REMOTE_TEST_REDIS;
    if (allow !== 'true') throw new Error(`Remote ${name} requires an explicit disposable-test opt-in.`);
  }
}
