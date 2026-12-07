import assert from 'node:assert/strict';
import { createServer as createHttpsServer, request as httpsRequest, Agent } from 'node:https';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';

export const loopback = '127.0.0.1';

export function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, loopback, () => resolve(server.address().port));
  });
}

export const close = server => new Promise(resolve => server.close(resolve));

export async function freePort() {
  const probe = createServer();
  const port = await listen(probe);
  await close(probe);
  return port;
}

export async function gateway({ key, cert, apiPort, webPort, token }) {
  let dropPath;
  const ingress = createHttpsServer({ key, cert, minVersion: 'TLSv1.2' }, (req, res) => {
    if (req.headers.host !== host) { res.writeHead(421).end(); return; }
    const isApi = req.url.startsWith('/api/');
    if (/^\/api\/health\/ready\/?$/i.test(req.url.split('?')[0])) { res.writeHead(404).end(); return; }
    const headers = { ...req.headers, host };
    for (const name of Object.keys(headers)) {
      if (name.startsWith('x-forwarded-') || ['forwarded', 'x-real-ip', 'x-factoryos-ingress', 'x-request-id'].includes(name)) delete headers[name];
    }
    headers['x-forwarded-proto'] = 'https';
    headers['x-forwarded-for'] = req.socket.remoteAddress;
    if (isApi) headers['x-factoryos-ingress'] = token;
    const upstream = httpRequest({ host: loopback, port: isApi ? apiPort : webPort, path: isApi ? req.url.slice(4) : req.url, method: req.method, headers }, reply => {
      if (dropPath === req.url && reply.statusCode < 300) {
        dropPath = undefined;
        reply.resume();
        reply.once('end', () => res.destroy());
        return;
      }
      res.writeHead(reply.statusCode, reply.headers);
      reply.pipe(res);
    });
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
  });
  const port = await listen(ingress);
  const host = loopback + ':' + port;
  const origin = 'https://' + host;
  const agent = new Agent({ ca: cert, maxSockets: 120 });

  function request(path, { session, method = 'GET', body, headers = {} } = {}) {
    const bytes = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    const outgoing = { ...headers };
    if (session) outgoing.cookie = session.cookie;
    if (method !== 'GET') {
      if (!Object.hasOwn(outgoing, 'origin')) outgoing.origin = origin;
      if (session && !Object.hasOwn(outgoing, 'x-csrf-token')) outgoing['x-csrf-token'] = session.csrf;
    }
    if (bytes) {
      outgoing['content-type'] ??= 'application/json';
      outgoing['content-length'] = bytes.length;
    }
    return new Promise((resolve, reject) => {
      const req = httpsRequest(origin + path, { method, agent, headers: outgoing, timeout: 45000 }, reply => {
        const chunks = [];
        reply.on('data', chunk => chunks.push(chunk));
        reply.on('error', reject);
        reply.on('end', () => {
          const data = Buffer.concat(chunks);
          const json = reply.headers['content-type']?.includes('application/json') ? JSON.parse(data) : undefined;
          resolve({ status: reply.statusCode, headers: reply.headers, json, data });
        });
      });
      req.on('timeout', () => req.destroy(new Error('HTTPS probe timed out')));
      req.on('error', reject);
      req.end(bytes);
    });
  }

  async function login(username, password) {
    const pre = await request('/api/auth/csrf');
    assert.equal(pre.status, 200);
    const session = { cookie: pre.headers['set-cookie'][0].split(';')[0], csrf: pre.json.csrfToken };
    const auth = await request('/api/auth/login', { method: 'POST', session, body: { username, password } });
    assert.equal(auth.status, 201);
    assert.equal(auth.json.mustChangePassword, false);
    const cookie = auth.headers['set-cookie'][0];
    assert.match(cookie, /^__Host-/);
    for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/']) assert.ok(cookie.includes('; ' + flag));
    assert.doesNotMatch(cookie, /; Domain=/i);
    return { cookie: cookie.split(';')[0], csrf: auth.json.csrfToken };
  }

  return {
    origin, request, login,
    dropOnce: path => { dropPath = path; },
    stop: async () => { agent.destroy(); await close(ingress); },
  };
}

export function photoUpload(png, revision) {
  const boundary = randomUUID();
  const body = Buffer.concat([
    Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="revision"\r\n\r\n' + revision + '\r\n--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="r8.png"\r\nContent-Type: image/png\r\n\r\n'),
    png, Buffer.from('\r\n--' + boundary + '--\r\n'),
  ]);
  return { body, headers: { 'content-type': 'multipart/form-data; boundary=' + boundary } };
}
