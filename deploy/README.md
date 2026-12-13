# 本机 Caddy 配置

这里保留了 [在线画廊](https://pic.undownding.dev) 的部署配置。普通本地启动无需运行这些脚本。部署到其他域名时，请同步修改站点片段的文件名、域名和脚本中的 `DOMAIN`，并设置应用的 `GALLERY_PUBLIC_ORIGIN`。如修改了应用端口，也要调整 `reverse_proxy`。

本例使用 Linux、systemd、带 Cloudflare DNS 插件的 Caddy 和本机管理接口。请提前为 Caddy 服务配置 `/etc/caddy/cloudflare.env` 中的 `CLOUDFLARE_API_TOKEN`，令牌仅保存在主机上。

在项目根目录先预检，再用 sudo 持久化画廊站点。两条命令都可以从任意目录通过脚本的绝对路径运行。

```sh
./deploy/update-caddy.py --check
sudo ./deploy/update-caddy.py
```

脚本只管理本机 Caddy。Cloudflare 的 DNS、Pages 和 Tunnel 由你手动维护。脚本不调用 Cloudflare API，也不更改应用、容器、hosts 或系统服务单元。

- 站点配置来自同目录的 [pic.undownding.dev.caddy](pic.undownding.dev.caddy)。Caddy 在现有 443 端口按域名转发至 `127.0.0.1:3210`，拒绝 `/api/local`。证书由 Caddy 负责管理，续签时 Caddy 的 DNS-01 插件会使用服务中已有的令牌处理临时 TXT 记录。
- 脚本校验合并后的配置，比较本机管理接口的运行配置与磁盘文件，避免覆盖其他未持久化的站点变更。
- 更新前将受影响的配置备份到 `/var/backups/new-gallery-caddy/` 的独立子目录。脚本将片段安装到 `/etc/caddy/pic.undownding.dev.caddy`，在 `/etc/caddy/Caddyfile` 中只添加一次对应的 `import`。
- 运行配置已经一致时跳过重载。否则执行 `systemctl reload caddy`，再次检查运行配置。更新期间校验或重载失败时恢复原文件。重复运行不会重复追加站点。

脚本不会修改 `/etc/caddy/cloudflare.env`，也不会输出令牌。

## Cloudflare Tunnel

本机的 Tunnel 服务类型为 HTTPS，回源地址为 `127.0.0.1:443`。Origin Server Name 和 HTTP Host Header 均填写站点域名，保持证书校验开启。可用以下命令先测试本机 Caddy，再测试公网入口。

```sh
curl -fsS --noproxy '*' --resolve pic.undownding.dev:443:127.0.0.1 https://pic.undownding.dev/api/health
curl -fsS https://pic.undownding.dev/api/health
```

`caddy-gallery.py` 仅用于持久化之前的临时配置试验，已通过主配置导入站点的主机使用 `update-caddy.py` 即可。
