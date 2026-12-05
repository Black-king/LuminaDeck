<div align="center">

<img src="./docs/logo.svg" alt="Lumina Deck Logo" width="96" height="96" />

# Lumina Deck · 光棱卡册

<<<<<<< HEAD
专为 **AI 生成视觉作品** 打造的 3D 景深环幕与随机抽卡画廊

![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)
![Vite 6](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)
![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Framer Motion](https://img.shields.io/badge/Framer_Motion-3D_Physics-0055FF?style=flat-square&logo=framer&logoColor=white)
![Vercel Ready](https://img.shields.io/badge/Vercel-Serverless-000000?style=flat-square&logo=vercel&logoColor=white)
![License MIT](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)

<p>
  <a href="#界面预览">界面预览</a> ·
  <a href="#一键部署到-vercel">一键部署</a> ·
  <a href="#核心亮点">核心亮点</a> ·
  <a href="#安全与隐私保护">安全隐私</a> ·
  <a href="#本地开发与图库管理">本地开发</a>
</p>

<p>
  <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FBlack-king%2FLuminaDeck&project-name=lumina-deck&repository-name=lumina-deck">
    <img src="https://vercel.com/button" alt="Deploy with Vercel" height="32" />
  </a>
  &nbsp;
  <a href="https://dash.cloudflare.com/?to=/:account/turnstile">
    <img src="https://img.shields.io/badge/CLOUDFLARE%20TURNSTILE-READY-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare Turnstile Ready" height="32" />
  </a>
</p>

</div>
=======
> 专为展示 **视觉作品** 打造的 3D 景深环幕自适应画廊：不放回随机抽卡、方向性 3D 甩卡弧线、SSR 落地扫光、星尘跃迁粒子、厚卡纸物理音效、全屏抓手灯箱，以及 **Vercel Serverless 隐私代理 + Cloudflare Turnstile 人机验证门**。
>>>>>>> 9e6f9a06321f1f2cd6096e2f02c8977cb36cbb19

---

## 界面预览

> 仓库默认内置 24 张 `9:16` / `16:9` / `21:9` 混合画幅星云与光影样图，零配置部署即可直接体验。

### 3D 景深环幕主舞台
<p align="center">
  <img src="./docs/preview-gallery.png" alt="Lumina Deck 3D Curved Gallery" width="100%" />
</p>

### 沉浸式全屏灯箱 & Lumina Studio 可视化工作台
<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/preview-lightbox.png" alt="Fullscreen Lightbox" width="100%" />
      <br />
      <sub>全屏抓手平移 · 滚轮无级缩放 · Prompt 一键复制</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/preview-studio.png" alt="Lumina Studio" width="100%" />
      <br />
      <sub>本地可视化图库工作台 · 自动识画幅 & 像素自动取色</sub>
    </td>
  </tr>
</table>

---

## 核心亮点

- **3D 景深环幕与方向性甩卡交互**
  - **多画幅液态自适应**：自动识别 `9:16`、`16:9`、`21:9` 及任意真实比例并贴合当前电脑屏幕尺寸，切换时画框平滑变形、完整呈现零裁切。
  - **方向性 3D 弧线出牌**：大屏左右两侧立体悬浮相邻作品；切左往左甩、切右往右甩，新卡从底部对应缩略图沿 3D 弧线翻飞入场，落地触发 SSR 全息光刃与能量波纹。
  - **全手势与快捷键**：悬浮 3D 倾斜与全息闪卡反光、鼠标/触控拖拽甩卡、滚轮翻阅、双击桃心收藏、键盘 `←` `→` `Space` `F` `Enter` `Esc`。
- **视听氛围与沉浸细节**
  - **动态氛围光 + 星尘跃迁粒子**：背景光晕与全屏星尘粒子随作品主色调实时变色；点击 **「随机换一批」** 触发引力聚拢与星爆跃迁。
  - **纯 Web Audio 拟真厚卡纸音效**：零外部音频文件，纯前端合成厚卡纸弹动、落桌轻闷声与 7 连刷牌声（右上角一键静音）。
  - **专业全屏灯箱**：支持 `100%–400%` 滚轮无级缩放、抓手上下左右自由平移、展示模型标签与 Prompt 提示词一键复制。
- **不放回随机抽卡机制**
  - 每次仅随机展示少量精选作品（默认 6 张），点击「随机换一批」优先抽取本轮未看过的新图，探索完一轮自动重新洗牌。

---

## 安全与隐私保护

- **全量图库私有化**：清单存放在私有目录 `server/images.json`（不进入 `dist/` 静态构建产物），浏览器访问 `/images.json` 无法获取全量列表；每次洗牌通过 Vercel Serverless 接口 `POST /api/draw` 仅返回当前 6 张。
- **源图外链白名单代理**：默认经 `GET /api/image?id=...` 代理返回图片，隐藏真实图床域名，并自动为 Cloudinary 链接注入 `f_auto,q_auto` 节省约 80% 流量。
- **可选 Cloudflare Turnstile 人机验证门 + 加密 Cookie 会话**：在 Vercel 填入 Turnstile 公钥/私钥后自动开启首屏人机验证门并签发 `HttpOnly` HMAC-SHA256 签名会话（未验证请求直接返回 `401`）；**不填则自动关闭验证门，零配置直接进画廊**。
- **生产环境自动剔除管理台**：Lumina Studio 仅在本地 `npm run dev` 显示，生产构建自动隐藏并 Tree-shaking 移除。

---

## 一键部署到 Vercel

点击上方 **Deploy with Vercel** 按钮，或在 Vercel 导入本仓库即可 30 秒上线（已内置 `vercel.json`，零配置即可直接运行公开样图）。

### 可选服务端环境变量（Vercel → Settings → Environment Variables）

| 变量名 | 是否必填 | 说明 |
| :--- | :---: | :--- |
| `TURNSTILE_SITE_KEY` | 可选 | Cloudflare Turnstile 站点公钥（与私钥同时配置后开启首屏人机验证门） |
| `TURNSTILE_SECRET_KEY` | 可选 | Cloudflare Turnstile 服务端私钥（不填则免验证直接进入画廊） |
| `SESSION_SECRET` | 可选 | 32 位以上随机字符串，用于 Cookie HMAC 签名（留空自动派生） |
| `SESSION_TTL_HOURS` | 可选 | 验证通过后的会话有效期（小时），默认 `12` |
| `GALLERY_MANIFEST_URL` | 可选 | 远程私有 `images.json` 地址（配置后更新图片无需改代码） |
| `GALLERY_MANIFEST_AUTH_HEADER` | 可选 | 远程清单鉴权请求头（如 `Bearer xxx`） |
| `MASK_IMAGE_URLS` | 可选 | 默认 `true`（隐藏源图床域名）；直连图床可设 `false` |

---

## 本地开发与图库管理

```bash
git clone https://github.com/Black-king/LuminaDeck.git
cd LuminaDeck
npm install
npm run dev
```

打开 `http://localhost:5173` 后，点击右上角 **「管理图库」** 进入 **Lumina Studio**：
1. 将你的 AI 作品上传至外部图床（推荐 **Cloudinary** 或 **Cloudflare R2**，不往仓库传大图）；
2. 在 Studio 中点击 **「批量粘外链」** 或 **「+ 新增」**，自动识别画幅比例（`9:16` / `16:9` / `21:9`）并自动提取真实氛围主色，顺手补充 Prompt 与自定义风格分类；
3. 点击 **「导出 images.json」** 覆盖项目中的 `server/images.json` 后提交推送，Vercel 将自动部署更新。

---

## License

[MIT](./LICENSE)
