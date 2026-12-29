// 链接解析：抖音 / TikTok / 快手 / 小红书 / B站 / YouTube / X / Instagram / Facebook / 通用 og:video
// 运行于 Cloudflare Pages Functions（也可在 Node 18+ 直接 import 测试）
// 返回 { platform, title, author, cover, videos:[{url, quality, referer}], images:[{url, referer}], audio }

const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const PLATFORMS = [
  ['douyin', /(^|\.)(douyin\.com|iesdouyin\.com|amemv\.com)$/],
  ['tiktok', /(^|\.)tiktok\.com$/],
  ['kuaishou', /(^|\.)(kuaishou\.com|chenzhongtech\.com|gifshow\.com)$/],
  ['xiaohongshu', /(^|\.)(xiaohongshu\.com|xhslink\.com|xhslink\.cn)$/],
  ['bilibili', /(^|\.)(bilibili\.com|b23\.tv)$/],
  ['youtube', /(^|\.)(youtube\.com|youtu\.be)$/],
  ['x', /(^|\.)(x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)$/],
  ['instagram', /(^|\.)(instagram\.com|instagr\.am)$/],
  ['facebook', /(^|\.)(facebook\.com|fb\.watch|fb\.com)$/]
]

export function detect(url) {
  let h = ''
  try { h = new URL(url).hostname.toLowerCase() } catch (e) { return null }
  const p = PLATFORMS.find(([, re]) => re.test(h))
  return p ? p[0] : 'generic'
}

class ParseError extends Error {}
const fail = msg => { throw new ParseError(msg) }

async function get(url, opt = {}) {
  const r = await fetch(url, { redirect: 'follow', ...opt, headers: { 'User-Agent': DESKTOP_UA, 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8', ...(opt.headers || {}) } })
  return r
}
async function text(url, opt) { const r = await get(url, opt); return { status: r.status, url: r.url, body: await r.text() } }
async function json(url, opt) { const r = await get(url, opt); if (!r.ok) fail(`HTTP ${r.status}（${new URL(url).pathname.split("/").slice(-2).join("/")}）`); return r.json() }

// 跟随短链跳转，拿到最终地址
async function resolve(url, ua = MOBILE_UA) {
  let cur = url
  for (let i = 0; i < 6; i++) {
    const r = await fetch(cur, { redirect: 'manual', headers: { 'User-Agent': ua } })
    const loc = r.headers.get('location')
    if (r.status >= 300 && r.status < 400 && loc) { cur = new URL(loc, cur).href; continue }
    break
  }
  return cur
}

const unesc = s => s ? JSON.parse('"' + s.replace(/"/g, '\\"') + '"').replace(/&amp;/g, '&') : s
const https = u => u && u.replace(/^http:\/\//, 'https://').replace(/^\/\//, 'https://')
function meta(html, prop) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i')
  const m = re.exec(html); if (!m) return ''
  const c = /content=["']([^"']*)["']/i.exec(m[0]); return c ? c[1].replace(/&amp;/g, '&') : ''
}
// 抠出 `marker = {...}` 的对象并转成 JSON：字符串感知的括号配对 + 清洗裸 undefined / new Set / new Map
// （思路移植自 ALLParse src/platforms/xhs/parse.ts，Apache-2.0）
function skipStr(src, i) { for (let j = i + 1; j < src.length; j++) { if (src[j] === '\\') { j++; continue } if (src[j] === '"') return j } return src.length }
function matchClose(src, open, o, c) {
  let d = 0
  for (let i = open; i < src.length; i++) {
    const ch = src[i]
    if (ch === '"') { i = skipStr(src, i); continue }
    if (ch === o || (o === '{' && ch === '[')) d++
    else if (ch === c || (c === '}' && ch === ']')) { d--; if (!d) return i }
  }
  return -1
}
function jsToJson(src) {
  let out = ''
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === '"') { const e = skipStr(src, i); out += src.slice(i, e + 1); i = e; continue }
    if (src.startsWith('undefined', i)) { out += 'null'; i += 8; continue }
    if (src.startsWith('new Set(', i) || src.startsWith('new Map(', i)) {
      const close = matchClose(src, i + 7, '(', ')')
      if (close !== -1) { const inner = src.slice(i + 8, close).trim(); out += src[i + 4] === 'S' && inner.startsWith('[') ? jsToJson(inner) : src[i + 4] === 'S' ? '[]' : '{}'; i = close; continue }
    }
    out += c
  }
  return out
}
function jsonAfter(html, marker) {
  const i = html.indexOf(marker); if (i < 0) return null
  const s = html.indexOf('{', i); if (s < 0) return null
  const e = matchClose(html, s, '{', '}'); if (e < 0) return null
  try { return JSON.parse(jsToJson(html.slice(s, e + 1))) } catch (err) { return null }
}

// ---------- 抖音 ----------
async function douyin(url) {
  const final = await resolve(url)
  const id = (/(?:video|note|slides)\/(\d+)/.exec(final) || /modal_id=(\d+)/.exec(final) || /(\d{15,})/.exec(final) || [])[1]
  if (!id) fail('没识别到抖音作品 ID')
  const { body } = await text(`https://www.iesdouyin.com/share/video/${id}/`, { headers: { 'User-Agent': MOBILE_UA } })
  const data = jsonAfter(body, '_ROUTER_DATA')
  let item = null
  if (data && data.loaderData) for (const v of Object.values(data.loaderData)) if (v && v.videoInfoRes) item = (v.videoInfoRes.item_list || [])[0]
  if (!item) return tikwm(`https://www.douyin.com/video/${id}`, 'douyin')
  const out = { platform: 'douyin', title: item.desc, author: item.author && item.author.nickname, cover: item.video && item.video.cover && item.video.cover.url_list[0], videos: [], images: [] }
  if (item.images && item.images.length) {
    out.images = item.images.map(im => ({ url: (im.url_list || []).slice(-1)[0], referer: 'https://www.douyin.com/' }))
  } else {
    const uri = item.video.play_addr.uri
    out.videos.push({ url: `https://aweme.snssdk.com/aweme/v1/play/?video_id=${uri}&ratio=1080p&line=0`, quality: '无水印', referer: 'https://www.douyin.com/' })
  }
  if (item.music && item.music.play_url) out.audio = item.music.play_url.uri || (item.music.play_url.url_list || [])[0]
  return out
}

// ---------- TikTok（及抖音兜底）：tikwm 公共接口 ----------
async function tikwm(url, platform = 'tiktok') {
  const j = await json('https://www.tikwm.com/api/?hd=1&url=' + encodeURIComponent(url))
  if (j.code !== 0 || !j.data) fail(j.msg || '解析失败')
  const d = j.data, abs = u => u && (u.startsWith('http') ? u : 'https://www.tikwm.com' + u)
  const out = { platform, title: d.title, author: d.author && d.author.nickname, cover: abs(d.cover), videos: [], images: [], audio: abs(d.music) }
  if (d.images && d.images.length) out.images = d.images.map(u => ({ url: u }))
  else {
    if (d.hdplay) out.videos.push({ url: abs(d.hdplay), quality: '高清无水印' })
    if (d.play) out.videos.push({ url: abs(d.play), quality: '无水印' })
  }
  return out
}

// ---------- 快手 ----------
async function kuaishou(url) {
  const final = await resolve(url)
  const id = (/(?:short-video|photo|fw\/photo|long-video)\/([0-9a-zA-Z_-]+)/.exec(final) || /photoId=([0-9a-zA-Z_-]+)/.exec(final) || [])[1]
  if (!id) fail('没识别到快手作品 ID')
  const pages = [
    [`https://v.m.chenzhongtech.com/fw/photo/${id}`, MOBILE_UA],
    [`https://www.kuaishou.com/short-video/${id}`, DESKTOP_UA]
  ]
  for (const [p, ua] of pages) {
    const { body } = await text(p, { headers: { 'User-Agent': ua, Referer: 'https://www.kuaishou.com/' } })
    const v = (/"photoUrl":"([^"]+)"/.exec(body) || /"mainMvUrls":\[\{[^\]]*?"url":"([^"]+)"/.exec(body) || /"srcNoMark":"([^"]+)"/.exec(body) || [])[1]
    const imgs = [...body.matchAll(/"(?:atlas|imageUrls?)"[^\]]*?"(https?:[^"]+\.(?:jpg|webp|png)[^"]*)"/g)].map(m => unesc(m[1]))
    if (v || imgs.length) {
      const title = unesc((/"caption":"([^"]*)"/.exec(body) || [])[1]) || meta(body, 'og:title')
      const cover = unesc((/"coverUrl":"([^"]+)"/.exec(body) || [])[1])
      return { platform: 'kuaishou', title, cover, author: unesc((/"(?:userName|user_name)":"([^"]*)"/.exec(body) || [])[1]), videos: v ? [{ url: unesc(v), quality: '无水印', referer: 'https://www.kuaishou.com/' }] : [], images: v ? [] : imgs.map(u => ({ url: u })) }
    }
  }
  fail('快手页面没有返回视频地址（可能需要验证）')
}

// ---------- 小红书 ----------
const XHS_HEADERS = { 'User-Agent': DESKTOP_UA, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' }
async function xiaohongshu(url) {
  let final = url
  if (/xhslink\.(com|cn)/.test(new URL(url).hostname)) {
    const r = await fetch(url, { redirect: 'manual', headers: XHS_HEADERS })
    final = new URL(r.headers.get('location') || fail('小红书短链没有跳转地址'), url).href
  }
  const id = (/\/(?:explore|discovery\/item)\/([0-9a-f]{24})/.exec(final) || [])[1]
  if (!id) fail('没识别到小红书笔记 ID')
  const tok = new URL(final).searchParams.get('xsec_token')
  // xsec_token 和 xsec_source 必须原样保留（去掉 xsec_source 会 404）
  const fu = new URL(final)
  const target = /xiaohongshu\.com$/.test(fu.hostname) && tok ? fu.href : `https://www.xiaohongshu.com/explore/${id}` + (tok ? `?xsec_token=${encodeURIComponent(tok)}&xsec_source=pc_share` : '')
  let html = ''
  for (let t = 0; t < 2 && !html; t++) {
    const r = await fetch(target, { redirect: 'manual', headers: XHS_HEADERS })
    if (r.status >= 300) {
      const loc = r.headers.get('location') || ''
      if (loc.includes('300012')) fail('小红书风控拦截了服务器 IP（error 300012）')
      if (loc.includes('300031')) fail('笔记链接已失效（xsec_token 过期），请重新复制分享链接')
      if (t) fail(tok ? '小红书登录墙拦截' : '小红书需要带 xsec_token 的完整链接：请用 App「分享 → 复制链接」')
      continue
    }
    html = await r.text()
  }
  const st = jsonAfter(html, 'window.__INITIAL_STATE__')
  const ent = st && st.note && st.note.noteDetailMap && st.note.noteDetailMap[id]
  const note = ent && ent.note
  if (!note || !note.noteId) {
    if (/website-login|300012|IP at risk|安全限制/.test(html)) fail('小红书风控拦截了服务器 IP')
    fail('小红书没有返回笔记内容（可能被删或需要登录）')
  }
  const best = im => { const l = im.infoList || []; return https((l.find(x => x.imageScene === 'WB_DFT') || l[0] || {}).url || im.urlDefault || im.url) }
  const out = { platform: 'xiaohongshu', title: note.title || (note.desc || '').split('\n')[0], author: note.user && note.user.nickname, cover: note.imageList && note.imageList[0] ? best(note.imageList[0]) : '', videos: [], images: [] }
  const sm = note.video && note.video.media && note.video.media.stream
  if (sm) {
    const list = [...(sm.h264 || []).map(x => [x, 2]), ...(sm.h265 || []).map(x => [x, 1]), ...(sm.av1 || []).map(x => [x, 0])].filter(([x]) => x.masterUrl)
    list.sort((a, b) => ((b[0].width || 0) * (b[0].height || 0)) - ((a[0].width || 0) * (a[0].height || 0)) || b[1] - a[1])
    const seen = new Set()
    for (const [x] of list) {
      const q = x.width && x.height ? Math.min(x.width, x.height) + 'p' : ''
      if (seen.has(q)) continue; seen.add(q)
      out.videos.push({ url: https(x.masterUrl), quality: q, referer: 'none' })
      if (out.videos.length >= 3) break
    }
  }
  if (!out.videos.length) out.images = (note.imageList || []).map(im => ({ url: best(im), referer: 'none' }))
  return out
}

// ---------- B站 ----------
// B站 API 有多个同源域名，机房 IP 在某个域名被 412 时换下一个
const BILI_HOSTS = ['api.bilibili.com', 'api.biliapi.net', 'api.biliapi.com', 'api.bilibili.cn']
async function biliJson(path, opt) {
  let err
  for (const h of BILI_HOSTS) {
    try { return await json(`https://${h}${path}`, opt) } catch (e) { err = e }
  }
  throw err
}

async function bilibili(url) {
  const final = /BV[0-9A-Za-z]{10}|\/av\d+/i.test(url) ? url : await resolve(url, DESKTOP_UA)
  let bv = (/(BV[0-9A-Za-z]{10})/.exec(final) || [])[1]
  const av = (/\/av(\d+)/i.exec(final) || [])[1]
  if (!bv && !av) fail('没识别到 B站 BV 号')
  const p = +((/[?&]p=(\d+)/.exec(final) || [])[1] || 1)
  const id = bv ? 'bvid=' + bv : 'aid=' + av
  const H = { Referer: 'https://www.bilibili.com/', Origin: 'https://www.bilibili.com', 'User-Agent': MOBILE_UA }
  // view 接口在海外/机房 IP 常被 412 风控；pagelist + playurl 不受影响，标题等信息能拿就拿
  let d = null
  try { const v = await biliJson(`/x/web-interface/view?${id}`, { headers: H }); if (v.code === 0) d = v.data } catch (e) {}
  let pages = d && d.pages
  if (!pages) {
    const pl = await biliJson(`/x/player/pagelist?${id}`, { headers: H })
    if (pl.code !== 0) fail(pl.message || 'B站视频不存在或已删除')
    pages = pl.data
  }
  const page = pages[p - 1] || pages[0]
  let title = d && d.title, author = d && d.owner && d.owner.name, cover = d && d.pic
  if (!title) {
    try { const ds = await biliJson(`/x/web-interface/archive/desc?${id}`, { headers: H }); title = (ds.data || '').split('\n')[0].slice(0, 80) } catch (e) {}
    if (!title || pages.length > 1) title = [title, page.part].filter(Boolean).join(' · ')
    cover = page.first_frame
  }
  const out = []
  for (const qn of [80, 64, 16]) {
    const pu = await biliJson(`/x/player/playurl?${id}&cid=${page.cid}&qn=${qn}&fnval=1&platform=html5&high_quality=1`, { headers: H })
    if (pu.code !== 0) { if (!out.length && qn === 16) fail(pu.message || 'B站取流失败'); continue }
    const u = pu.data.durl && pu.data.durl[0]
    if (!u) continue
    const name = { 80: '1080P', 64: '720P', 32: '480P', 16: '360P' }[pu.data.quality] || String(pu.data.quality)
    if (!out.some(o => o.quality === name)) out.push({ url: https(u.url), quality: name, referer: 'https://www.bilibili.com/' })
    if (pu.data.quality <= qn && qn !== 80) break
    if (pu.data.quality < qn) { /* 80 被降级，继续取低一档供选择 */ }
  }
  if (!out.length) fail('B站没有返回可下载的视频')
  return { platform: 'bilibili', title: title || bv, author, cover: cover ? https(cover) : '', videos: out, images: [] }
}

// ---------- YouTube：innertube android_vr 客户端 ----------
async function youtube(url) {
  const id = (/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/.exec(url) || [])[1]
  if (!id) fail('没识别到 YouTube 视频 ID')
  const clients = [
    { clientName: 'ANDROID_VR', clientVersion: '1.62.27', deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, osName: 'Android', osVersion: '12L', ua: 'com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip', id: 28 },
    { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82', ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)', id: 5 }
  ]
  let last = ''
  for (const c of clients) {
    const { ua, id: cid, ...client } = c
    const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': ua, 'X-Youtube-Client-Name': String(cid), 'X-Youtube-Client-Version': c.clientVersion, Origin: 'https://www.youtube.com' },
      body: JSON.stringify({ videoId: id, context: { client: { ...client, hl: 'zh-CN', gl: 'US' } }, contentCheckOk: true, racyCheckOk: true })
    })
    const j = await r.json().catch(() => ({}))
    const sd = j.streamingData
    if (!sd) { last = (j.playabilityStatus && j.playabilityStatus.reason) || 'HTTP ' + r.status; continue }
    const muxed = (sd.formats || []).filter(f => f.url)
    const audio = (sd.adaptiveFormats || []).filter(f => f.url && /^audio\/mp4/.test(f.mimeType)).sort((a, b) => b.bitrate - a.bitrate)[0]
    if (!muxed.length) { last = '没有可直接下载的格式'; continue }
    const vd = j.videoDetails || {}
    return {
      platform: 'youtube', title: vd.title, author: vd.author,
      cover: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      videos: muxed.sort((a, b) => (b.height || 0) - (a.height || 0)).map(f => ({ url: f.url, quality: f.qualityLabel || '' })),
      images: [], audio: audio && audio.url
    }
  }
  fail('YouTube 拒绝了请求：' + last)
}

// ---------- X / Twitter：fxtwitter 公共接口 ----------
async function x(url) {
  const m = /\/status(?:es)?\/(\d+)/.exec(url)
  if (!m) fail('没识别到推文 ID')
  const j = await json(`https://api.fxtwitter.com/status/${m[1]}`)
  const t = j.tweet || fail(j.message || '推文不存在')
  const media = t.media || {}
  const videos = (media.videos || []).map(v => {
    const mp4 = (v.variants || v.formats || []).filter(f => /mp4/.test(f.content_type || f.container || f.url)).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0]
    return { url: (mp4 && mp4.url) || v.url, quality: v.height ? v.height + 'p' : '' }
  })
  return { platform: 'x', title: t.text, author: t.author && t.author.name, cover: (media.videos || [])[0] && media.videos[0].thumbnail_url, videos, images: (media.photos || []).map(p => ({ url: p.url + (p.url.includes('?') ? '' : '?name=orig') })) }
}

// ---------- Instagram ----------
const IG_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const IG_DOC_ID = '27128499623469141' // IG 发版会轮换；可用环境变量 IG_DOC_ID 覆盖
async function instagram(url, opt = {}) {
  const u = new URL(url)
  const code = (/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/.exec(u.pathname) || [])[1]
  if (!code) fail('没识别到 Instagram 帖子')
  const cap = t => (t || '').split('\n')[0].slice(0, 80)
  let gqlErr = ''
  // 1) 匿名 GraphQL：先取 csrftoken
  try {
    const h = await fetch('https://www.instagram.com/', { redirect: 'manual', headers: { 'User-Agent': IG_UA, Accept: 'text/html' } })
    const ck = (typeof h.headers.getSetCookie === 'function' ? h.headers.getSetCookie() : [h.headers.get('set-cookie') || '']).join(';')
    const token = (/csrftoken=([^;,\s]+)/.exec(ck) || [])[1]
    if (!token) throw new Error('没有 csrftoken')
    const r = await fetch('https://www.instagram.com/graphql/query', {
      method: 'POST',
      headers: { 'User-Agent': IG_UA, 'Content-Type': 'application/x-www-form-urlencoded', 'X-IG-App-ID': '936619743392459', 'X-CSRFToken': token, Cookie: `csrftoken=${token}` },
      body: new URLSearchParams({ doc_id: opt.igDocId || IG_DOC_ID, variables: JSON.stringify({ shortcode: code, __relay_internal__pv__PolarisAIGMMediaWebLabelEnabledrelayprovider: false }) })
    })
    if (r.status === 401 || r.status === 403 || r.status === 429) throw new Error(`HTTP ${r.status}`)
    const j = await r.json()
    const m = j && j.data && j.data.xdt_api__v1__media__shortcode__web_info && j.data.xdt_api__v1__media__shortcode__web_info.items && j.data.xdt_api__v1__media__shortcode__web_info.items[0]
    if (m) {
      const img = x => { const c = (x.image_versions2 && x.image_versions2.candidates) || []; return c.slice().sort((a, b) => (b.width || 0) - (a.width || 0))[0] }
      const out = { platform: 'instagram', title: cap(m.caption && m.caption.text), author: m.user && m.user.username, cover: (img(m) || {}).url || '', videos: [], images: [] }
      for (const it of (m.carousel_media && m.carousel_media.length ? m.carousel_media : [m])) {
        const vv = (it.video_versions || []).filter(v => v.url)
        if (vv.length) out.videos.push({ url: vv[0].url, quality: vv[0].height ? vv[0].height + 'p' : '', referer: 'none' })
        else if (img(it)) out.images.push({ url: img(it).url, referer: 'none' })
      }
      if (out.videos.length || out.images.length) return out
    }
    throw new Error((j && j.errors && 'GraphQL errors') || '空结果')
  } catch (e) { gqlErr = e.message }
  // 2) embed 页内嵌 contextJSON（GraphQL 被限流时可用，免登录）
  const seg = /\/reels?\//.test(u.pathname) ? 'reel' : 'p'
  const r = await fetch(`https://www.instagram.com/${seg}/${code}/embed/captioned/`, { headers: { 'User-Agent': IG_UA, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9', 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-Mode': 'navigate' } })
  const html = await r.text()
  let sm = null
  const cm = /"contextJSON":"((?:\\.|[^"\\])*)"/.exec(html)
  if (cm) { try { sm = JSON.parse(JSON.parse(`"${cm[1]}"`)).gql_data.shortcode_media } catch (e) {} }
  if (sm) {
    const items = sm.edge_sidecar_to_children ? sm.edge_sidecar_to_children.edges.map(e => e.node) : [sm]
    const out = { platform: 'instagram', title: cap((((sm.edge_media_to_caption || {}).edges || [])[0] || { node: {} }).node.text), author: sm.owner && sm.owner.username, cover: sm.display_url, videos: [], images: [] }
    for (const it of items) it.is_video && it.video_url ? out.videos.push({ url: it.video_url, referer: 'none' }) : it.display_url && out.images.push({ url: it.display_url, referer: 'none' })
    if (out.videos.length || out.images.length) return out
  }
  if (/Post isn['’]t available|this page isn['’]t available/i.test(html)) fail('Instagram 作品不存在或已删除')
  fail(`Instagram 拒绝了匿名访问（${gqlErr || 'embed 无数据'}），可能是服务器 IP 被限流`)
}

// ---------- Facebook ----------
async function facebook(url) {
  const final = await resolve(url, DESKTOP_UA)
  const { body } = await text(final, { headers: { 'User-Agent': DESKTOP_UA, Accept: 'text/html,application/xhtml+xml', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Dest': 'document' } })
  const grab = re => { const m = re.exec(body); return m ? unesc(m[1]) : '' }
  const hd = grab(/"browser_native_hd_url":"([^"]+)"/) || grab(/"playable_url_quality_hd":"([^"]+)"/) || grab(/hd_src:"([^"]+)"/)
  const sd = grab(/"browser_native_sd_url":"([^"]+)"/) || grab(/"playable_url":"([^"]+)"/) || grab(/sd_src:"([^"]+)"/) || meta(body, 'og:video')
  const videos = []
  if (hd) videos.push({ url: hd, quality: '高清' })
  if (sd && sd !== hd) videos.push({ url: sd, quality: '标清' })
  if (!videos.length) {
    const img = meta(body, 'og:image')
    if (img && /\/photo|fbid=/.test(final)) return { platform: 'facebook', title: meta(body, 'og:title'), videos: [], images: [{ url: img }] }
    fail('Facebook 没有返回视频地址（可能不是公开视频，或需要登录）')
  }
  return { platform: 'facebook', title: meta(body, 'og:title') || grab(/"title":\{"text":"([^"]*)"/), cover: meta(body, 'og:image'), videos, images: [] }
}

// ---------- 通用 ----------
async function generic(url) {
  const r = await get(url)
  const ct = r.headers.get('content-type') || ''
  if (/^video\//.test(ct)) return { platform: 'generic', title: '', videos: [{ url: r.url }], images: [] }
  if (/^image\//.test(ct)) return { platform: 'generic', title: '', videos: [], images: [{ url: r.url }] }
  const body = await r.text()
  const v = meta(body, 'og:video:secure_url') || meta(body, 'og:video:url') || meta(body, 'og:video') || (/<video[^>]+src=["']([^"']+)/i.exec(body) || /<source[^>]+src=["']([^"']+\.mp4[^"']*)/i.exec(body) || [])[1]
  const out = { platform: 'generic', title: meta(body, 'og:title') || (/<title>([^<]*)/i.exec(body) || [])[1], cover: meta(body, 'og:image'), videos: [], images: [] }
  if (v) out.videos.push({ url: new URL(v, r.url).href })
  else if (out.cover) out.images.push({ url: new URL(out.cover, r.url).href })
  if (!out.videos.length && !out.images.length) fail('这个页面没有找到视频')
  return out
}

const HANDLERS = { douyin, tiktok: u => tikwm(u), kuaishou, xiaohongshu, bilibili, youtube, x, instagram, facebook, generic }

export async function parse(url, opt = {}) {
  const platform = detect(url)
  if (!platform) throw new ParseError('链接格式不对')
  try {
    const r = await HANDLERS[platform](url, opt)
    if (!r.videos.length && !r.images.length) throw new ParseError('没有找到可下载的内容')
    return r
  } catch (e) {
    if (e instanceof ParseError) { e.platform = platform; throw e }
    const err = new ParseError(`${platform} 解析出错：${e.message || e}`); err.platform = platform; throw err
  }
}

// 中转下载允许的 CDN（防止被当成开放代理）
export const PROXY_HOSTS = /(^|\.)(douyinvod\.com|douyincdn\.com|snssdk\.com|amemv\.com|zjcdn\.com|douyinpic\.com|byteimg\.com|bytecdn\.cn|douyinstatic\.com|tikwm\.com|tiktokcdn\.com|tiktokcdn-us\.com|tiktokv\.com|tiktok\.com|ibytedtos\.com|kwaicdn\.com|kuaishou\.com|yximgs\.com|kwimgs\.com|ksapisrv\.com|xhscdn\.com|xiaohongshu\.com|bilivideo\.com|bilivideo\.cn|akamaized\.net|hdslb\.com|biliimg\.com|twimg\.com|cdninstagram\.com|fbcdn\.net|googlevideo\.com|ytimg\.com)$/i
export const REFERERS = [
  [/douyin|snssdk|amemv|zjcdn|byteimg|bytecdn/, 'https://www.douyin.com/'],
  [/kwai|kuaishou|yximgs|kwimgs/, 'https://www.kuaishou.com/'],
  [/xhscdn|xiaohongshu/, 'https://www.xiaohongshu.com/'],
  [/bili|hdslb|akamaized/, 'https://www.bilibili.com/']
]
export { MOBILE_UA, DESKTOP_UA, ParseError }
