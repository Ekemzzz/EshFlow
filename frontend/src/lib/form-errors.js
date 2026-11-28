export function applyServerErrors(error, setError) {
  const fieldErrors = error.details?.fieldErrors || {};
  let mappedField = false;

  Object.entries(fieldErrors).forEach(([field, messages]) => {
    if (messages?.[0]) {
      setError(field, { type: 'server', message: messages[0] });
      mappedField = true;
    }
  });

  if (!mappedField || error.code === 'INVALID_CREDENTIALS') {
    setError('root', { type: 'server', message: error.message });
  }
}
