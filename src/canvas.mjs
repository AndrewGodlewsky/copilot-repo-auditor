import { startServer } from './server.mjs';
export async function registerCanvas({ createCanvas, joinSession, serve = startServer }) {
  const servers = new Map(); let session, queue = Promise.resolve();
  const serial = fn => { const task = queue.then(fn); queue = task.catch(() => {}); return task; };
  const verify = ctx => { if (ctx.sessionId && ctx.sessionId !== session.sessionId) throw new Error('Canvas belongs to another session.'); };
  session = await joinSession({
    tools: [{ name: 'open_repo_auditor', description: 'Open Repository Auditor in the Copilot desktop canvas. Inspect a GitHub repository URL for agent readiness or start isolated context experiments with A/B/C trials, blinded judging, and a proposed patch.', parameters: { type: 'object', properties: {}, additionalProperties: false }, handler: async () => { await session.rpc.canvas.open({ canvasId: 'repo-auditor', instanceId: 'repo-auditor', input: {} }); return 'Opened Repository Auditor. Enter a GitHub repository URL in the canvas. Context experiments are a separate action under Test whether your instructions help.'; } }],
    canvases: [createCanvas({ id: 'repo-auditor', displayName: 'Repository Auditor', description: 'Evidence-based readiness reports for coding agents.', inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      open: ctx => serial(async () => { verify(ctx); let server = servers.get(ctx.instanceId); if (!server) { server = await serve({ parent: session }); servers.set(ctx.instanceId, server); } return { title: 'Repository Auditor', status: 'AI development readiness', url: server.url }; }),
      onClose: ctx => serial(async () => { verify(ctx); const server = servers.get(ctx.instanceId); servers.delete(ctx.instanceId); await server?.close(); }),
    })],
  });
  return { dispose: () => serial(async () => { const all = [...servers.values()]; servers.clear(); await Promise.allSettled(all.map(s => s.close())); }) };
}
