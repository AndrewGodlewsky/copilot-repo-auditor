import { startServer } from '../src/server.mjs';
const server = await startServer({ demo: process.argv.includes('--demo') });
console.log(`Repository Auditor: ${server.url}\nLocal preview; AI review requires Copilot desktop. Ctrl+C to stop.`);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await server.close(); process.exit(0); });
