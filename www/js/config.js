// 服务端配置：AI 类功能需要后端。本地能做的全部不依赖这里。
// 链接解析接口（Cloudflare Pages Functions）：在 CF 域名下同源调用，其它环境（GitHub Pages / App）走 med.loc.cc
const h = typeof location !== 'undefined' ? location.hostname : ''
const SAME = /(^|\.)pages\.dev$|^med\.loc\.cc$/.test(h)

export default {
  PARSE_BASE: SAME ? '' : 'https://med.loc.cc',
  API_BASE: '', // 例如 'https://api.example.com'
  PATHS: {
    watermark: '/v1/watermark/auto', // POST multipart(file) -> { url }
    matting: '/v1/matting',          // POST multipart(file) -> { url }
    audio: '/v1/video/audio',
    text: '/v1/video/text',
    subtitle: '/v1/video/subtitle'
  }
}
