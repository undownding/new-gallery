# AI Gallery · 灵感画廊

[在线画廊](https://pic.undownding.dev) · [部署说明](deploy/README.md) · [首页插画](ARTWORK.md)

一个可自托管的 AI 图像画廊，支持搜索、收藏、上传、提示词复用、参考图创作和作品发布。基于 [ai-gallery](https://github.com/undownding/ai-gallery/tree/a57bc73) 和 [ai-gallery-backend](https://github.com/undownding/ai-gallery-backend/tree/ea9bf3b) 重写。

![画廊首页背景插画](public/horizon.webp)

Next.js App Router 同时提供页面和 API。前端使用 React 和 Tailwind CSS 4，Bun 安装依赖并运行构建脚本，Node.js 24 运行应用。Docker Compose 管理应用、PostgreSQL 18、RustFS 和一次性初始化服务。

## 快速启动

准备 Docker Compose v2 和 Node.js 24.22+。以下命令启动一个空画廊。浏览与本地上传无需 GitHub 或 OpenAI 密钥。若要从旧版迁移，先阅读[迁移说明](#迁移旧版数据)。

```sh
git clone https://github.com/undownding/new-gallery.git
cd new-gallery
node scripts/setup-env.mjs
cp -n .env.example .env.local
chmod 600 .env.local
node scripts/local-code.mjs
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:3210/api/health
```

打开 [本地画廊](http://127.0.0.1:3210)，选择「登录」→「本地登录码」，粘贴本机 `data/login-code` 的内容。首次登录会创建本地创作者账号。在「开始创作」中上传图片，保存后可在详情页发布。作品默认私有，发布后提示词、成图和参考图都会公开。

- 按 `/` 聚焦搜索框，详情页用方向键切换作品，按 Esc 关闭。收藏保存在当前浏览器中，按账号区分。
- 「做同款」沿用提示词和参考图，「以图创作」使用当前作品作为参考图。
- 初始化脚本拒绝覆盖已有凭据。只有应用端口绑定到宿主机回环地址，数据库和对象存储仅供 Compose 网络访问。

## 配置

`.env` 由初始化脚本创建，包含数据库和 RustFS 的随机凭据。可在其中修改 `GALLERY_PORT` 和构建时的 `BUILD_PROXY`。应用配置放在 `.env.local`，见 [示例](.env.example)。

| 用途 | 配置 |
| --- | --- |
| GitHub 登录 | 填写 `GITHUB_CLIENT_ID` 和 `GITHUB_CLIENT_SECRET`。本地回调地址为 `http://127.0.0.1:3210/auth/github/callback`。 |
| 公网访问 | 设置 `GALLERY_PUBLIC_ORIGIN` 为准确的 HTTPS 站点地址，不带末尾斜线。OAuth 回调路径为 `/auth/github/callback`。 |
| 图像生成 | 设置 `OPENAI_API_KEY` 和 `OPENAI_PROXY`。容器内默认代理指向 `http://host.docker.internal:7890`，需确保宿主机代理可以从容器访问。 |

GitHub 登录使用 GitHub 数字 ID 匹配已有用户。普通用户可以上传作品，调用模型需要创作者权限。应用通过代理请求 [OpenAI Images API](https://developers.openai.com/api/docs/guides/image-generation)，模型选项见 [lib/types.ts](lib/types.ts)。提交生成时才会发送提示词与所选图片，关闭浏览器可能无法取消上游计费。

修改应用配置后重建应用容器。公网部署可参考 [Caddy 配置](deploy/README.md)，示例使用本站域名，部署到其他主机时请先替换。

```sh
docker compose up -d --no-deps --force-recreate --wait app
```

## 迁移旧版数据

需要 Bun 1.4.4、Python 3.11+、pg_restore 16+ 和 curl。准备旧后端的 PostgreSQL 自定义格式备份以及可读取原始对象的媒体地址。在快速启动流程的第一次 `docker compose up` **之前**运行以下命令，将示例路径和域名换成自己的值。

```sh
bun install --frozen-lockfile
bun run import /path/to/gallery.dump
GALLERY_MEDIA_ORIGIN=https://media.example.com bun run sync
bun run verify /path/to/gallery.dump
```

1. 导入脚本只读提取五张业务表，按创建时间和旧 ID 顺序重建 UUIDv7。同一毫秒内使用 12 位序号。`legacy` 表保存新旧 ID 映射，旧作品和媒体链接仍可使用。
2. `sync` 按对象键下载并校验媒体，重试时复用已有文件。`data/gallery.db` 和 `data/media/` 仅用于迁移。
3. 启动时 `seed` 创建表和私有桶。如有迁移副本，先写入 RustFS 并逐个回读比对 SHA-256，再通过事务导入业务记录。检测到迁移记录后跳过重复写入。首次完成后可用以下命令比对导入结果，后续修改作品或账号资料会产生预期差异。

```sh
docker compose run --rm --no-deps seed node scripts/seed.mjs --verify
```

## 维护与测试

```sh
docker compose ps
docker compose logs --tail 80 app
docker compose up -d --build --wait
```

`seed` 正常退出后应用继续运行。使用 `docker compose stop` 暂停服务。备份时一并保存 `new-gallery_database`、`new-gallery_objects` 两个卷以及本地配置。**`docker compose down -v` 会删除持久卷。** 迁移副本不包含上线后新增的作品。

```sh
bun install --frozen-lockfile
bun run check
bun run test
```

浏览器测试依赖已构建的本地镜像、支持 `!override` 的 Docker Compose 和 Chrome，可用 `CHROME_PATH` 指定浏览器。测试使用独立 Compose 项目、内存卷和端口 3211，覆盖登录、上传、发布、撤回、权限和模拟生成。存在迁移数据时还会验证旧链接、搜索、收藏和详情页。测试不调用收费 API。

应用和接口位于 `app/`，交互组件位于 `components/`，数据库、鉴权和图像服务位于 `lib/`。旧作品的展示名、分类和精选顺序在 [lib/labels.ts](lib/labels.ts) 中维护，保留原始标题和提示词。
