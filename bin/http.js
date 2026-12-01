#!/usr/bin/env node
// سيرفر HTTP (Streamable HTTP، بدون جلسات) — هذا اللي يتربط بكلود كموصّل مخصص
import http from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer } from '../src/server.js';
import { stats } from '../src/core.js';

const PORT = process.env.PORT || 3000;
const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/' || url.pathname === '/health') return json(res, 200, { name: 'hadeeth-mcp', ok: true, mcp: '/mcp', ...stats, source: 'HadeethEnc.com' });
  if (url.pathname !== '/mcp') return json(res, 404, { error: 'not found' });
  if (req.method !== 'POST') return json(res, 405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
  let body = '';
  for await (const c of req) { body += c; if (body.length > 1e6) return json(res, 413, { error: 'too large' }); }
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, body ? JSON.parse(body) : undefined);
  } catch (e) {
    if (!res.headersSent) json(res, 500, { jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
  }
}).listen(PORT, () => console.log(`hadeeth-mcp on :${PORT}/mcp`));
