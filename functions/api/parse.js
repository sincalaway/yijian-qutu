// GET /api/parse?url=...  →  { ok, platform, title, author, cover, videos, images, audio }
// 先用内置解析（functions/_lib/parse.js）；失败时若配置了自部署的 ALLParse（环境变量 ALLPARSE_BASE / ALLPARSE_KEY），
// 再交给它解析。ALLParse: https://github.com/hey-yx/ALLParse （Apache-2.0）
import { parse, detect } from '../_lib/parse.js'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': '*' }
const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } })
const PMAP = { xhs: 'xiaohongshu', twitter: 'x' }

export async function viaAllParse(url, env) {
  const base = (env.ALLPARSE_BASE || '').replace(/\/+$/, '')
  const r = await fetch(base + '/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(env.ALLPARSE_KEY ? { Authorization: 'Bearer ' + env.ALLPARSE_KEY } : {}) },
    body: JSON.stringify({ url })
  })
  const j = await r.json().catch(() => null)
  if (!j || !j.success || !j.data) throw new Error((j && j.error && (j.error.message || j.error.code)) || `ALLParse HTTP ${r.status}`)
  const d = j.data
  const out = { platform: PMAP[d.platform] || d.platform, title: d.title || d.description || '', author: d.author && d.author.name, cover: '', videos: [], images: [], audio: null }
  for (const a of d.assets || []) {
    // ALLParse 的直链要求不带 Referer；/media 中转链接由它自己补请求头
    const m = { url: a.url, referer: 'none' }
    if (a.type === 'video') {
      out.videos.push({ ...m, quality: a.height && a.width ? Math.min(a.width, a.height) + 'p' : '' })
      for (const v of a.variants || []) if (v.url && v.url !== a.url && !v.watermark && out.videos.length < 4) out.videos.push({ url: v.url, referer: 'none', quality: v.ratio || '' })
      if (!out.cover && a.coverUrl) out.cover = a.coverUrl
      if (a.audioUrl && !out.audio) out.audio = { url: a.audioUrl, referer: 'none' }
    } else if (a.type === 'image') out.images.push(m)
    else if (a.type === 'audio' && !out.audio) out.audio = m
    else if (a.type === 'cover' && !out.cover) out.cover = a.url
  }
  if (!out.videos.length && !out.images.length) throw new Error('ALLParse 没有返回可下载的内容')
  return out
}

export const onRequestOptions = () => new Response(null, { headers: CORS })

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams
  const raw = q.get('url') || ''
  const url = (raw.match(/https?:\/\/[^\s"'<>，。；！]+/) || [])[0]
  if (!url) return reply({ ok: false, error: '没有识别到链接' }, 400)
  try {
    return reply({ ok: true, source: url, ...(await parse(url, { igDocId: env.IG_DOC_ID })) })
  } catch (e) {
    if (env.ALLPARSE_BASE) {
      try { return reply({ ok: true, source: url, via: 'allparse', ...(await viaAllParse(url, env)) }) } catch (e2) { e.message = `${e.message}；ALLParse：${e2.message}` }
    }
    return reply({ ok: false, platform: e.platform || detect(url), error: e.message || String(e) }, 200)
  }
}
