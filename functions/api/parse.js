// GET /api/parse?url=...  →  { ok, platform, title, author, cover, videos, images, audio }
import { parse } from '../_lib/parse.js'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': '*' }
const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } })

export const onRequestOptions = () => new Response(null, { headers: CORS })

export async function onRequestGet({ request }) {
  const q = new URL(request.url).searchParams
  const raw = q.get('url') || ''
  const url = (raw.match(/https?:\/\/[^\s"'<>，。；！]+/) || [])[0]
  if (!url) return reply({ ok: false, error: '没有识别到链接' }, 400)
  try {
    return reply({ ok: true, source: url, ...(await parse(url)) })
  } catch (e) {
    return reply({ ok: false, platform: e.platform, error: e.message || String(e) }, 200)
  }
}
