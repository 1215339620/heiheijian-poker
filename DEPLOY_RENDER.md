# 免费部署指南：GitHub + Render（新加坡节点）

通过 **GitHub + Render 免费版（Singapore 新加坡）**，你可以把贵州「黑黑尖（黑黑A）」部署到公网 HTTPS 网址，**完全不经过公司电脑**，随时发微信群和异地好友联机！

---

## 第一步：把代码推到你自己的【个人 GitHub】仓库

> ⚠️ 公司电脑安全提示：请在个人 GitHub 网页新建仓库，并在本项目目录里单独设置个人 git 姓名/邮箱（仅对本项目生效，不影响公司其他仓库）。

1. 登录你的**个人 GitHub**，点击右上角 **`+` → `New repository`**：
   - Repository name 填：`heiheijian-poker`（随意）
   - 可选 **Public（公开）** 或 **Private（私有）**（Render 免费版两种都支持！）
   - 点击 **Create repository**，复制仓库地址（如 `https://github.com/你的用户名/heiheijian-poker.git`）。

2. 在终端进入本项目目录，执行以下命令推送代码：
   ```bash
   cd /Users/maigaoyuan/Project/my/黑黑A

   # 初始化本地仓库（如尚未初始化）
   git init -b main

   # 仅为当前项目配置你的个人 GitHub 身份（不改全局公司配置）
   git config user.name "你的个人GitHub昵称"
   git config user.email "你的个人邮箱@example.com"

   git add .
   git commit -m "feat: 贵州黑黑尖多人联机版"
   git remote add origin https://github.com/你的用户名/heiheijian-poker.git
   git push -u origin main
   ```

---

## 第二步：在 Render 免费一键部署（新加坡节点）

1. 打开 https://render.com ，点击 **Get Started for Free**，直接用你的 **个人 GitHub 账号登录**（免费版无需绑定信用卡）。
2. 登录后点击右上角 **`New +` → `Blueprint`**（利用本项目已配好的 `render.yaml` 一键自动配置！）：
   - 选择刚刚推送的 `heiheijian-poker` 仓库，点击 **Connect**。
   - Render 会自动读取 `render.yaml` 中的全部配置：
     - **Region**：`Singapore`（新加坡，离国内延迟较低）
     - **Plan**：`Free`（免费）
     - **Build Command**：`npm ci --include=dev && npm run build`
     - **Start Command**：`npm start`
     - **Health Check**：`/api/health`
   - 点击 **Apply** 开始自动构建（约 1~2 分钟）。
   - *(备选方式：如果你选了 `New +` → `Web Service` 手动建，也只需手动选 Region=`Singapore`、Instance Type=`Free`、Build=`npm ci --include=dev && npm run build`、Start=`npm start`。)*

3. 等待状态变为绿色 **`Live`** 后，页面顶部会出现你的专属公网链接，例如：
   ```
   https://heiheijian-poker.onrender.com
   ```

---

## 第三步：发给微信好友开黑！

1. 你先打开这个 `https://xxx.onrender.com` 网址，创建房间（4人或3人）。
2. 点击房间顶部的 **「复制邀请链接」**，直接发到微信群。
3. 朋友点开链接（建议点右上角 `···` → **「在默认浏览器 / Safari 中打开」**），房间号会自动填好，输入昵称点「立即加入房间」就能立刻开打！

---

## 常见问题（免费版须知）
- **首次打开慢 20~40 秒？**
  Render 免费版在 **15 分钟无人访问** 后会自动休眠省资源；第一个人点开链接时会触发自动唤醒（页面会提示「正在唤醒云服务器...」），约 20~40 秒连上后，整晚打牌期间保持活跃不会再休眠。
- **有人挂在房间等朋友会掉线吗？**
  不会！服务端已内置 25 秒 WebSocket 心跳保活（`ping/pong`），能稳定穿越 Render 代理，等待和思考牌时不会断开。
- **以后改了规则怎么更新线上？**
  只要本地改完执行 `git push`，Render 会自动检测到更新并在 1~2 分钟内自动重新部署上线！
