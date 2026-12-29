// GET /api/dl?url=...&name=...  中转下载：补 Referer/UA、加 CORS、支持 Range，只放行白名单 CDN
import { PROXY_HOSTS, REFERERS, DESKTOP_UA } from '../_lib/parse.js'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Content-Type, Content-Disposition' }

export const onRequestOptions = () => new Response(null, { headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' } })

export async function onRequest({ request, env }) {
  const q = new URL(request.url).searchParams
  let target
  try { target = new URL(q.get('url') || '') } catch (e) { return new Response('bad url', { status: 400, headers: CORS }) }
  let apHost = ''
  try { apHost = env.ALLPARSE_BASE ? new URL(env.ALLPARSE_BASE).hostname : '' } catch (e) {}
  if (!/^https?:$/.test(target.protocol) || !(PROXY_HOSTS.test(target.hostname) || (apHost && target.hostname === apHost))) return new Response('host not allowed', { status: 403, headers: CORS })
  const qr = q.get('ref')
  const ref = qr === 'none' ? '' : qr || (REFERERS.find(([re]) => re.test(target.hostname)) || [])[1]
  const headers = { 'User-Agent': DESKTOP_UA, Accept: '*/*' }
  if (ref) headers.Referer = ref
  const range = request.headers.get('range')
  if (range) headers.Range = range
  const up = await fetch(target.href, { headers, redirect: 'follow' })
  const h = new Headers(CORS)
  for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) { const v = up.headers.get(k); if (v) h.set(k, v) }
  const name = q.get('name')
  if (name) h.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
  h.set('Cache-Control', 'private, max-age=3600')
  return new Response(request.method === 'HEAD' ? null : up.body, { status: up.status, headers: h })
}
