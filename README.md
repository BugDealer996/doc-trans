# Feed · doc-trans

一个极简的临时扫码文件中转站。打开网页会生成一个随机且唯一的房间二维码，身边的人扫码后即可把任意类型的文件传进来；电脑端实时列出文件并可选择下载。关闭电脑端页面，房间和里面的文件立即销毁。

## 在线体验

**项目介绍页（静态）**：[https://bugdealer996.github.io/doc-trans/](https://bugdealer996.github.io/doc-trans/) —— 页面上的「立即使用」会跳转到下面的在线实例。

> **直接用，无需安装**：[https://scan-drop-gone.app.workbuddy.host/?sharecode=B62JPKXKBW](https://scan-drop-gone.app.workbuddy.host/?sharecode=B62JPKXKBW)

电脑打开链接 → 页面出现二维码 → 手机扫码 → 选择文件（可附留言）发送 → 电脑端实时看到并下载。关闭电脑端页面后，房间和文件自动销毁。

本仓库存放完整源码与静态介绍页（仓库根目录），供查阅与二次开发；上面是在线运行的实例。前端与后端是一体的——二维码由后端实时生成，文件列表靠轮询后端接口，因此**实际使用需要在线实例**，GitHub Pages 只承载静态介绍页。

## 特性

- 每次打开生成唯一房间号，二维码只对当前设备上的这个房间有效；二维码打开后保持不变，房间回收后用**原码自动恢复**，不会换码
- 极简界面：扫码上传区 + 蓝色玻璃质感文件夹，带液态玻璃开启动效与吸附反馈
- 手机扫码进入独立上传页：点击选择、拖拽、拍照上传，带实时进度与完成动效
- 电脑互传：输入对方 6 位收件码，验证后出现待发文件夹，可点击或拖拽放入文件并附留言，一键发送
- 支持任意扩展名，单文件上限 1 GB，文件流式写入临时磁盘、不进内存
- 电脑端实时轮询新文件，可单个下载或批量下载，也可单独删除
- 心跳保活：房间约 10 分钟无活动自动回收；也可手动点击「销毁房间」立即清除

## 本地运行

```bash
npm install
npm start
```

打开 `http://localhost:3000`。同一局域网内可用 `http://<你的本机IP>:3000` 让手机扫码访问。

服务监听 `PORT` 环境变量指定的端口，默认 3000，绑定 `0.0.0.0`。

## 在 GitHub Codespaces 上运行

无需本地环境，直接用 GitHub 提供的云端容器运行：

1. 打开仓库 `https://github.com/BugDealer996/doc-trans`，点击绿色的 **Code** 按钮 → **Codespaces** → **Create codespace on main**。
2. 容器创建时会自动 `npm install`，并自动启动服务（见 `.devcontainer/`）。
3. 启动完成后，在 **Ports** 面板找到端口 3000，右键将可见性设为 **Public**（配置里已默认 public），点击转发地址旁的地球图标即可在浏览器打开。
4. 页面生成的二维码可直接用手机扫描上传——端口已设为 public，手机无需登录 GitHub 也能访问。

> Codespaces 有免费额度与自动闲置关闭机制，适合演示和临时使用；长时间对外服务请使用正式部署。

## 技术栈

- Node.js 18+ / Express 5
- multer（磁盘流式存储）
- qrcode（服务端生成 SVG 二维码）
- 原生 HTML / CSS / JavaScript，无前端构建步骤

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/rooms` | 创建房间，返回房间号 |
| GET | `/api/rooms/:id` | 检查房间是否存在 |
| POST | `/api/rooms/:id/ping` | 心跳保活 |
| POST | `/api/rooms/:id/close` | 立即销毁房间及文件 |
| POST | `/api/rooms/:id/reopen` | 用原房间号恢复已回收的房间（不换码） |
| GET | `/api/rooms/:id/qr.svg` | 生成该房间的二维码 SVG |
| POST | `/api/rooms/:id/upload` | 上传文件（`multipart/form-data`，字段名 `files`） |
| GET | `/api/rooms/:id/files` | 获取文件列表 |
| DELETE | `/api/rooms/:id/files/:fileId` | 删除单个文件 |
| GET | `/api/rooms/:id/files/:fileId/download` | 下载文件 |

## 说明

- 这是临时中转工具，不做登录、不做持久化存储，文件仅存在于服务进程所在机器的临时目录中。
- 实际可上传的最大体积还受部署平台反向代理的请求体限制影响；1 GB 是应用自身设定的上限。
- 房间号即访问凭证：拿到二维码或链接的人都可以向该房间上传、查看和下载文件。
