# Lumina Deck · 光棱卡册

> 专为展示 **AI 生成视觉作品** 打造的 3D 景深环幕自适应画廊：不放回随机抽卡、方向性 3D 甩卡弧线、SSR 落地扫光、星尘跃迁粒子、厚卡纸物理音效、全屏抓手灯箱，以及 **Vercel Serverless 隐私代理 + Cloudflare Turnstile 人机验证门**。

---

## 界面预览

### 1. 3D 景深环幕主舞台（自适应 `9:16` / `16:9` / `21:9` 画幅 + 星尘粒子）
![Lumina Deck 3D Curved Gallery](./docs/preview-gallery.png)

### 2. 沉浸式全屏灯箱（抓手平移 + 无级缩放 + Prompt 一键复制）
![Lumina Deck Fullscreen Lightbox](./docs/preview-lightbox.png)

### 3. Lumina Studio 可视化图库工作台（仅本地开发可见，支持自动识画幅与像素取色）
![Lumina Studio Visual Manifest Editor](./docs/preview-studio.png)

---

## 核心亮点

- **3D 景深环幕与方向性甩卡交互**
  - 主图自适应任意画幅（`9:16`、`16:9`、`21:9` 等零裁切液态变形），自动读取电脑视口尺寸动态撑满黄金比例。
  - 左右相邻作品以 3D 侧倾景深立体悬浮在主卡两侧；切左往左甩、切右往右甩，新卡从底部缩略图沿弧线立体翻飞入场，落地触发 SSR 全息光刃与能量波纹。
  - 支持悬浮 3D 视差 + 全息闪卡反光、左右拖拽甩卡、滚轮翻阅、双击桃心收藏与全键盘快捷键（`←` `→` `Space` `F` `Enter` `Esc`）。
- **视听氛围与沉浸细节**
  - **动态极光氛围背景 + 星尘粒子场**：背景与粒子随当前作品主色调平滑变色，点击「随机换一批」触发引力聚拢与星爆跃迁。
  - **纯 Web Audio 拟真厚卡纸音效**：零外部音频文件，纯前端合成厚卡纸弹动、落桌轻闷声与 7 连刷牌声（右上角可一键静音）。
  - **全屏沉浸灯箱**：支持滚轮无级缩放（`100%–400%`）、抓手上下左右自由平移、展示模型标签与 Prompt 提示词一键复制。
- **开箱即用的隐私与安全架构（Vercel 原生支持）**
  - **全量清单私有化**：图库目录保存在私有目录 `server/images.json`（不进入 `dist/` 静态构建产物），前端每次洗牌仅向 `/api/draw` 随机抽取当前 6 张。
  - **源图链接白名单代理**：默认通过 `/api/image?id=...` 代理输出，隐藏外部图床真实域名，并自动为 Cloudinary 链接启用 `f_auto,q_auto` 极速压缩。
  - **Cloudflare Turnstile 人机验证门 + HttpOnly 签名 Cookie**：进入画廊前先完成人机验证并签发 HMAC-SHA256 加密会话 Cookie（默认 12 小时有效）；未通过验证直接请求 `/api/draw` 或 `/api/image` 返回 `401`。
- **内置可视化图库工作台（Lumina Studio，仅本地开发可见）**
  - 本地运行 `npm run dev` 时显示右上角「管理图库」，支持导入 JSON、批量粘贴图床外链（自动识别 `9:16` / `16:9` / `21:9` 画幅 + Canvas 像素自动取色）、自定义风格分类、实时预览并一键导出 `images.json`；线上生产构建自动隐藏并 Tree-shaking 移除。

---

## 本地快速启动

```bash
npm install
npm run dev
```

打开 `http://localhost:5173` 即可体验（本地未配置 Turnstile 密钥时自动启用 Cloudflare 官方测试密钥方便体验验证门）。

---

## 一键部署到 Vercel

本项目已配置好 [vercel.json](./vercel.json)，将仓库推送到 GitHub 后直接导入 [Vercel New Project](https://vercel.com/new) 即可一键部署。

### 推荐配置的服务端环境变量（Vercel -> Project Settings -> Environment Variables）

| 变量名 | 是否必填 | 说明 |
| :--- | :--- | :--- |
| `TURNSTILE_SITE_KEY` | 推荐 | Cloudflare Turnstile 站点公钥（在 Cloudflare 控制台免费获取） |
| `TURNSTILE_SECRET_KEY` | 推荐 | Cloudflare Turnstile 服务端私钥（填好这两项后线上自动开启人机验证门） |
| `SESSION_SECRET` | 可选 | 32 位以上随机字符串，用于 HMAC-SHA256 签名会话 Cookie（留空则自动派生） |
| `SESSION_TTL_HOURS` | 可选 | 会话有效期小时数，默认 `12` |
| `GALLERY_MANIFEST_URL` | 可选 | 指向远程 `images.json` 的私有 URL（填后无需改代码即可更新图库） |
| `GALLERY_MANIFEST_AUTH_HEADER` | 可选 | 远程清单鉴权头（如 `Bearer xxx`） |
| `MASK_IMAGE_URLS` | 可选 | 默认 `true`（经 `/api/image` 隐藏源图床域名）；直连图床可设 `false` |

---

## 替换为你自己的 AI 作品

1. 将 AI 图片上传到外部图床（推荐 **Cloudinary** 或 **Cloudflare R2**，不往仓库传大图）。
2. 本地运行 `npm run dev`，点击右上角 **「管理图库」** → **「批量粘外链」** 或 **「+ 新增」**，自动识别画幅与氛围主色并填写 Prompt。
3. 点击 **「导出 images.json」**，替换项目中的 `server/images.json` 后提交推送即可。

---

## License

[MIT](./LICENSE)
