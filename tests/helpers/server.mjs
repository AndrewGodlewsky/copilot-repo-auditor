import { startServer as serve } from '../../src/server.mjs';
// Existing server tests use no persistent history; history integration tests inject a real temporary store.
export function startServer(options = {}) {
  return serve({ historyStore: { save: async () => ({ id: 'test-report' }), list: async () => ({ entries: [], skipped: 0 }) }, ...options });
}
