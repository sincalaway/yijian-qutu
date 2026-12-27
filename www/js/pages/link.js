// 粘贴链接取图/取视频：先走 /api/parse（抖音、快手、小红书、B站、X、Instagram、Facebook、YouTube 等），
// 解析不了再按普通网页取 og:image / <img>。App 内启用 CapacitorHttp，网页版受浏览器 CORS 限制
import { hero, cleanTip, toast, loading, hideLoading, modal, esc } from '../ui.js'
import { result, fmtSize } from '../img.js'
import { saveResults, isNative } from '../platform.js'
import config from '../config.js'

const PNAME = { douyin: '抖音', tiktok: 'TikTok', kuaishou: '快手', xiaohongshu: '小红书', bilibili: 'B站', youtube: 'YouTube', x: 'X', instagram: 'Instagram', facebook: 'Facebook', generic: '网页' }
const api = (path, q) => config.PARSE_BASE + path + '?' + new URLSearchParams(q)
const dl = (m, name) => api('/api/dl', { url: m.url, ...(m.referer ? { ref: m.referer } : {}), ...(name ? { name } : {}) })

// B站会对 Cloudflare 机房 IP 返回 412；App 内（CapacitorHttp 不受跨域限制）改用本机网络直连 B站接口
async function biliLocal(url) {
  const bv = (/(BV[0-9A-Za-z]{10})/.exec(url) || [])[1]
  if (!bv) throw new Error('没识别到 B站 BV 号，请用完整链接')
  const H = { headers: { Referer: 'https://www.bilibili.com/' } }
  const j = async u => { const r = await fetch(u, H); const x = await r.json(); if (x.code !== 0) throw new Error(x.message || 'B站接口错误'); return x.data }
  const p = +((/[?&]p=(\d+)/.exec(url) || [])[1] || 1)
  let d = null
  try { d = await j(`https://api.bilibili.com/x/web-interface/view?bvid=${bv}`) } catch (e) {}
  const pages = (d && d.pages) || await j(`https://api.bilibili.com/x/player/pagelist?bvid=${bv}`)
  const page = pages[p - 1] || pages[0]
  const pu = await j(`https://api.bilibili.com/x/player/playurl?bvid=${bv}&cid=${page.cid}&qn=80&fnval=1&platform=html5&high_quality=1`)
  const u = pu.durl && pu.durl[0]
  if (!u) throw new Error('B站没有返回可下载的视频')
  const name = { 80: '1080P', 64: '720P', 32: '480P', 16: '360P' }[pu.quality] || ''
  return { ok: true, platform: 'bilibili', title: (d && d.title) || page.part || bv, author: d && d.owner && d.owner.name, cover: (d && d.pic) || page.first_frame || '', videos: [{ url: u.url.replace(/^http:/, 'https:'), quality: name, referer: 'https://www.bilibili.com/' }], images: [] }
}

async function parseLink(url) {
  let j
  try { j = await (await fetch(api('/api/parse', { url }))).json() } catch (e) { j = { ok: false, error: '解析服务连接失败' } }
  if (!j.ok && j.platform === 'bilibili' && isNative) {
    try { return await biliLocal(url) } catch (e) { j.error = e.message }
  }
  if (!j.ok && j.platform === 'bilibili' && /412/.test(j.error || '')) j.error = 'B站拦截了网页版的解析服务器，请在 App 里粘贴这条链接（App 用手机网络直连解析）'
  if (!j.ok) throw Object.assign(new Error(j.error || '解析失败'), { platform: j.platform })
  return j
}

// 取回媒体为 Blob（带进度）
async function grab(m, label) {
  const r = await fetch(dl(m))
  if (!r.ok) throw new Error('下载失败 HTTP ' + r.status)
  const total = +r.headers.get('content-length') || 0
  if (!r.body || !r.body.getReader) return r.blob()
  const rd = r.body.getReader(), parts = []
  let got = 0
  for (;;) {
    const { done, value } = await rd.read()
    if (done) break
    parts.push(value); got += value.length
    loading(`${label} ${total ? Math.round(got / total * 100) + '%' : fmtSize(got)}`)
  }
  return new Blob(parts, { type: r.headers.get('content-type') || '' })
}

async function fetchImage(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error('HTTP ' + r.status)
  const b = await r.blob()
  if (!/^image\//.test(b.type)) return { html: await b.text() }
  if (b.size < 3 * 1024) throw new Error('太小')
  return { blob: b }
}

function extractImages(html, base) {
  const out = new Set()
  const add = u => { try { if (u && !u.startsWith('data:')) out.add(new URL(u.trim(), base).href) } catch (e) {} }
  const meta = /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*>/gi
  let m
  while ((m = meta.exec(html))) { const c = /content=["']([^"']+)["']/i.exec(m[0]); if (c) add(c[1]) }
  const img = /<img[^>]+>/gi
  while ((m = img.exec(html))) {
    const tag = m[0]
    const s = /(?:data-src|data-original|src)=["']([^"']+)["']/i.exec(tag)
    if (s) add(s[1])
    const ss = /srcset=["']([^"']+)["']/i.exec(tag)
    if (ss) { const last = ss[1].split(',').pop().trim().split(' ')[0]; add(last) }
  }
  return [...out].slice(0, 40)
}

export default {
  title: '粘贴链接取图/视频',
  render(root) {
    let imgs = []
    let posts = [] // 解析出的作品
    root.innerHTML = `${hero('粘贴链接 🔥', '复制链接 · 一键取图取视频')}
      <div class="card"><textarea class="ta" id="ta" placeholder="粘贴抖音、快手、小红书、B站、X、Instagram、Facebook、YouTube 分享链接或图片/网页链接，支持多条"></textarea>
        <div class="row" style="justify-content:flex-end;gap:20px"><span class="link" id="paste">粘贴</span><span class="label" id="clear" style="cursor:pointer">清空</span></div></div>
      <div id="list"></div>${cleanTip('所有处理数据 24 小时后系统自动清除')}
      <div class="footer"><button class="btn ghost" id="paste2">粘贴链接</button><button class="btn" id="go">一键取图</button></div>`
    const $ = s => root.querySelector(s)
    const paste = async () => {
      try { $('#ta').value = await navigator.clipboard.readText() } catch (e) { toast('请长按输入框粘贴') }
    }
    const savePost = async (p, kind, i) => {
      const m = kind === 'v' ? p.videos[i] : kind === 'a' ? p.audio : null
      try {
        if (m) {
          const ext = kind === 'a' ? 'mp3' : 'mp4'
          if (!isNative && !/Android|iPhone|iPad/i.test(navigator.userAgent)) {
            // 桌面浏览器：直接让服务端以附件下载，大文件不占内存
            const a = document.createElement('a'); a.href = dl(m, `${p.platform}_${Date.now()}.${ext}`); a.download = ''
            document.body.appendChild(a); a.click(); a.remove(); toast('开始下载'); return
          }
          const b = await grab(m, kind === 'a' ? '下载音频' : '下载视频')
          hideLoading(); return saveResults([result(b, p.platform, ext)])
        }
        const out = []
        for (let k = 0; k < p.images.length; k++) out.push(result(await grab(p.images[k], `下载图片 ${k + 1}/${p.images.length}`), p.platform))
        hideLoading(); saveResults(out)
      } catch (e) { hideLoading(); toast(e.message || '下载失败') }
    }
    const postCard = (p, n) => `<div class="card"><div class="row"><span class="card-title" style="margin:0">${esc(PNAME[p.platform] || p.platform)}${p.author ? ' · ' + esc(p.author) : ''}</span></div>
        ${p.title ? `<div class="label" style="margin:6px 0;line-height:1.5;max-height:4.5em;overflow:hidden">${esc(p.title)}</div>` : ''}
        ${p.videos.length ? `<video controls playsinline preload="metadata" style="width:100%;max-height:60vh;border-radius:8px;background:#000" ${p.cover ? `poster="${esc(dl({ url: p.cover }))}"` : ''} src="${esc(dl(p.videos[0]))}"></video>` : ''}
        ${p.images.length ? `<div class="thumbs" style="margin-top:8px">${p.images.map(m => `<div class="thumb"><img loading="lazy" src="${esc(dl(m))}"></div>`).join('')}</div>` : ''}
        <div class="row" style="flex-wrap:wrap;gap:10px;justify-content:flex-end;margin-top:10px">
          ${p.videos.map((v, i) => `<button class="btn" style="flex:none;padding:0 16px" data-p="${n}" data-k="v" data-i="${i}">保存视频${p.videos.length > 1 ? ' ' + esc(v.quality || i + 1) : ''}</button>`).join('')}
          ${p.images.length ? `<button class="btn" style="flex:none;padding:0 16px" data-p="${n}" data-k="i">保存 ${p.images.length} 张图</button>` : ''}
          ${p.audio ? `<button class="btn ghost" style="flex:none;padding:0 16px" data-p="${n}" data-k="a">保存音频</button>` : ''}
        </div></div>`
    const draw = () => {
      $('#list').innerHTML = posts.map(postCard).join('')
      root.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => savePost(posts[+b.dataset.p], b.dataset.k, +b.dataset.i) })
      if (!imgs.length) return
      $('#list').innerHTML += `<div class="card"><div class="row"><span class="card-title" style="margin:0">取到 ${imgs.length} 张</span><span class="link" id="saveAll">全部保存</span></div>
        <div class="thumbs" style="margin-top:8px">${imgs.map((r, i) => `<div class="thumb"><img src="${r.url}"><div class="del" data-d="${i}">×</div></div>`).join('')}</div></div>`
      root.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => savePost(posts[+b.dataset.p], b.dataset.k, +b.dataset.i) })
      $('#saveAll').onclick = () => saveResults(imgs)
      root.querySelectorAll('[data-d]').forEach(n => { n.onclick = () => { imgs.splice(+n.dataset.d, 1); draw() } })
    }
    $('#paste').onclick = paste; $('#paste2').onclick = paste
    $('#clear').onclick = () => { $('#ta').value = ''; imgs = []; posts = []; draw() }
    $('#go').onclick = async () => {
      const urls = $('#ta').value.match(/https?:\/\/[^\s"'<>，。；]+/g) || []
      if (!urls.length) return toast('未识别到链接')
      posts = []; imgs = []
      loading('解析中')
      let blocked = false
      const errs = []
      for (const u of urls) {
        try {
          const p = await parseLink(u)
          if (p.videos.length || p.images.length) { posts.push(p); continue }
        } catch (e) { if (e.platform && e.platform !== 'generic') { errs.push(`${PNAME[e.platform] || e.platform}：${e.message}`); continue } }
        try {
          const r = await fetchImage(u)
          if (r.blob) { imgs.push(result(r.blob, 'link')); continue }
          const list = extractImages(r.html, u)
          for (let i = 0; i < list.length; i++) {
            loading(`下载 ${i + 1}/${list.length}`)
            try { const x = await fetchImage(list[i]); if (x.blob) imgs.push(result(x.blob, 'link')) } catch (e) {}
          }
        } catch (e) { blocked = true }
      }
      hideLoading(); draw()
      if (errs.length) modal({ title: '部分链接解析失败', content: errs.join('\n'), cancel: false })
      else if (!imgs.length && !posts.length) {
        modal({
          title: '未取到图片',
          content: blocked && !isNative ? '网页版受浏览器跨域限制，部分网站无法读取。安装 App 版可直接解析网页图片。' : '这个链接里没有找到可下载的图片。',
          cancel: false
        })
      }
    }
  }
}
