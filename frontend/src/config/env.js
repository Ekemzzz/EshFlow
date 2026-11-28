const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5050/api/v1';

try {
  const parsedUrl = new URL(apiUrl);
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('Unsupported protocol');
  }
} catch {
  throw new Error('VITE_API_URL must be a valid HTTP or HTTPS URL.');
}

export const frontendEnv = Object.freeze({
  appName: import.meta.env.VITE_APP_NAME || 'Eshflow',
  apiUrl: apiUrl.replace(/\/$/, ''),
  apiOrigin: new URL(apiUrl).origin,
});
