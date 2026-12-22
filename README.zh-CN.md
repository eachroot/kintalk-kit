<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <img src="docs/assets/comments.svg" width="186" alt="">
</p>

<h1 align="center">KinTalk-kit 网页评论组件</h1>

<p align="center">
  <strong>一行 HTML，给文章加上评论。</strong><br>
  KinTalk-kit 在你的静态网站上显示评论和回复。<br>
  <a href="https://github.com/eachroot/kintalk/blob/main/README.zh-CN.md">KinTalk（邻语）中继</a>负责保存评论，并把新消息推送给读者。
</p>

<p align="center">
  <a href="https://kintalk.eachroot.org/zh/#demo">在线演示</a> ·
  <a href="https://kintalk.eachroot.org/zh/#guide">接入指南</a> ·
  <a href="https://cdn.eachroot.com/kintalk/v1/comments.js">下载 comments.js</a>
</p>

## 一行接入

**用 KinPage（邻页）发布？** [启用「Nostr 评论」插件并打开站点评论](https://docs.eachroot.org/zh/kintalk/kinpage.html)，再重新发布。KinPage 会把组件随站点一起发布。**请跳过下面的脚本**，以免重复加载组件。

**自己维护网站模板？** 如果网站使用 HTTPS，请把下面这行代码放在文章模板的正文之后，每页只插入一次。脚本已包含界面、样式和签名验证。[示例文章](example/index.html) · [嵌入指南](https://docs.eachroot.org/zh/kintalk/embed.html)

```html
<script src="https://cdn.eachroot.com/kintalk/v1/comments.js" defer></script>
```

在新窗口打开已发布的文章，确认**正文下方只有一个评论区**。再打开另一篇文章，确认两篇文章的讨论彼此独立。

**评论和回复公开可见。** 只看评论时，浏览器不会为你创建访客身份。从 1.1.0 起，读者默认以访客身份留言，无需注册或安装扩展。已有 Nostr 身份的读者可以在发送前选择 [NIP-07 签名器](https://github.com/nostr-protocol/nips/blob/master/07.md)。请勿在网页中输入私钥。

## 访客身份和隐私

- **首次发送。** 浏览器为当前站点生成签名密钥，同源文章共用一个访客身份。路径网关上的每个 `/ipns/<name>` 或 `/ipfs/<cid>` 都有独立身份。改用其他浏览器、通过其他域名访问，或清除站点数据后，可能无法找回原身份。
- **本地存储。** 组件用不可导出的 AES-GCM 密钥加密访客私钥，在 IndexedDB 中保存密文、随机向量和加密密钥。同源脚本仍可能使用密钥。请只在信任的站点以访客身份留言。若要跨站使用同一身份，请选择自己的 Nostr 签名器。
- **存储失败。** 遇到沙箱限制或存储异常时，输入框会保留草稿。可选择「仅本页使用临时访客身份」再发送，刷新页面后临时身份就会丢失。选择 Nostr 时，即使签名器不可用或用户拒绝授权，组件也不会自动改用访客身份发送留言。
- **公开记录。** 留言内容、文章标识和签名公钥公开可见。删除本机数据无法清除中继和读者保留的副本。站主应说明本站如何存储数据、使用哪个中继以及如何管理评论。[回复与管理](https://docs.eachroot.org/zh/kintalk/threads.html)

## 接入地址

脚本和中继可以分别选择。你可以把脚本放在自己的网站上，继续使用公共中继。若要自己保存评论，可[自建 KinTalk 中继](https://github.com/eachroot/kintalk/blob/main/README.zh-CN.md#自建中继)，再让组件连接它。

| 用途 | 地址 |
| --- | --- |
| [EachRoot（森邻）](https://github.com/eachroot) 接入指南与演示 | [kintalk.eachroot.org](https://kintalk.eachroot.org/zh/) |
| 托管脚本 | `https://cdn.eachroot.com/kintalk/v1/comments.js` |
| NIP-11 查询 | `https://kintalk.eachroot.com/`，请求头使用 `Accept: application/nostr+json` |
| 默认评论读写中继 | `wss://kintalk.eachroot.com/` |

只更换脚本来源时，保留原中继和[文章标识](#文章标识)，读者就能继续看到之前的讨论。

### 可选配置

下载 [comments.js](https://cdn.eachroot.com/kintalk/v1/comments.js) 放在网站的 `/assets/` 目录，用下面的代码**替换**前面的一行脚本。获取实时评论仍然需要联网。

```html
<div id="nostr-comments"></div>
<script src="/assets/comments.js" defer
        data-relay="wss://kintalk.eachroot.com/"
        data-theme="auto" data-lang="zh-CN"></script>
```

- **位置。** 未指定容器时，组件出现在脚本所在位置。在文档头部加载时，依次查找 `article`、`main`、`body`，附加到首个匹配元素的末尾。
- **中继。** 用 `data-relay` 指定的中继须使用 WSS，并支持 NIP-22 网页评论和回复，包括 `kind:1111` 和大写 `#I` 订阅。不同中继不会自动复制历史评论。
- **外观与语言。** `data-theme` 可选 `auto`（默认跟随系统）、`dark`、`light`。可用 `data-lang` 指定 `en` 或 `zh-CN`，省略时跟随页面或浏览器语言。
- **内容安全策略。** 在 `script-src` 中允许脚本来源，在 `connect-src` 中允许中继地址。若脚本元素带有 nonce，组件的样式会沿用它。

## 文章标识

迁移域名前，打开旧文章，等评论区出现后，在浏览器控制台读取原标识。

```js
document.querySelector('[data-kintalk-comments]').dataset.topic
```

手动接入时，把原值填入 `data-topic`。每篇文章都要使用独立的 HTTPS 标识，以小写 UUID 和斜杠结尾，最长 255 字节。例如 `https://example.org/posts/6b1a80a5-298e-4d4e-9588-016afb98fe3c/`。

组件优先读取发布器的文章配置。手动接入时，依次使用 `data-topic`、页面的 canonical 地址、当前页面地址。

- v1 对普通 URL 使用浏览器的 URL 序列化规则，协议统一为 HTTPS，移除查询参数和片段。如果只靠查询参数或片段区分文章，请逐篇指定不同的 canonical 地址或显式标识。
- 路径以小写 UUID 和斜杠结尾时直接沿用。对于其他路径，先计算规范 URL 的 SHA-256 摘要，再取前 16 字节，设置 UUIDv8 的版本位与变体位，拼成 `https://<host>/.well-known/nostr-comments/<uuid>/`。这个地址只用作讨论标识，站点无需发布对应文件。
- 路径大小写和结尾斜杠都会影响标识。切换域名时请保留原 canonical 地址或旧讨论标识。[迁移指南](https://docs.eachroot.org/zh/kintalk/threads.html)

## KinPage

KinPage 将脚本放在站点的 `kinpage-plugins/kintalk/comments.js`，并预渲染已批准的评论。组件从 `data-comment-config` 读取文章标识、中继、归档和隐藏列表。公共 CDN 更新不会改变站点内的文件。要让旧文章支持访客留言，请用内置 KinTalk-kit 1.1 或更高版本的 KinPage 重新发布。

## 构建与验证

开发环境使用 Bun 1.3.5、Node.js 22.4+ 和本机 Chrome。可通过环境变量 `CHROME_PATH` 指定浏览器可执行文件。浏览器测试使用临时密钥和本地模拟中继。

```sh
bun install --frozen-lockfile
bun test
bun run test:browser
bun audit
```

`bun run build` 生成 `dist/comments.js` 并打印 SHA-256。脚本内附 MIT 许可证及依赖声明。更新时将同一文件分别复制到两个项目，比较校验值，然后各自执行打包和集成测试。

| 项目 | 文件路径 |
| --- | --- |
| KinTalk | `deploy/v1/comments.js` |
| KinPage | `windows/internal/nostrcomments/web/comments.js` |

KinTalk-kit 源自 [KinPage 评论客户端](https://github.com/eachroot/kinpage/tree/002285f4dbc727c185791b2ebd7886179032a663/windows/internal/nostrcomments)，代码遵循 [MIT 许可](LICENSE)。
