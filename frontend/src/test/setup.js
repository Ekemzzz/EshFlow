import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// React Testing Library mounts outside the normal app tree; make sure none of
// it leaks into the next test file.
afterEach(() => {
  cleanup();
});
