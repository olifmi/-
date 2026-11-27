# 早睡打卡 · Sleep Check-in

一个纯前端的早睡打卡小应用：点一下打卡、看连续天数、翻月历热力图、到点提醒你睡觉。
没有账号、没有后端、没有埋点 —— 打卡数据只存在你自己的浏览器里。

<p align="center">
  <img src="screenshots/01-home.png" width="258" alt="打卡页">
  <img src="screenshots/02-records.png" width="258" alt="记录页">
  <img src="screenshots/03-settings.png" width="258" alt="设置页">
</p>

## 功能

- **一键打卡**：点中间的大圆环就算今天睡下了，圆环外圈是最近 7 天的完成度
- **连续天数**：当前连续、最长连续、本月打卡、早睡率、平均入睡时间
- **月历热力图**：金色 = 早睡达标，紫色 = 晚睡打卡，可左右翻月
- **实时倒计时**：「距离 23:00 还有 2 小时 28 分」，过了目标时间会转成提醒语气
- **睡前提醒**：每日提醒 + 可选的「提前 N 分钟再提醒一次」，用浏览器原生通知
- **可安装**：带 manifest 和 Service Worker，手机上「添加到主屏幕」后像个原生 App，离线也能开
- **数据导出**：一键导出 JSON，数据在自己手里
- 撤销打卡、清空记录、自定义目标时间，都有

### 两个小规则

| 规则 | 说明 |
| --- | --- |
| 睡眠日 | 凌晨 4 点前打卡算作**前一天**，熬夜到 1 点打卡不会断连击 |
| 早睡达标 | 打卡时间 ≤ 目标时间 + **15 分钟**宽限 |

## 本地运行

不需要构建，没有任何依赖。

```bash
# 方式一：起个静态服务器（推荐，Service Worker 和通知需要 http/https）
python3 -m http.server 8000
# 打开 http://localhost:8000

# 方式二：直接双击 index.html 也能用，只是没有 PWA 和通知
```

## 部署到 GitHub Pages

```bash
git init
git add .
git commit -m "feat: 早睡打卡网页版"
git branch -M main
git remote add origin git@github.com:<你的用户名>/sleep-checkin-web.git
git push -u origin main
```

然后到仓库 **Settings → Pages → Build and deployment**：

- Source 选 `Deploy from a branch`
- Branch 选 `main`，目录选 `/ (root)`
- 保存，等一分钟，访问 `https://<你的用户名>.github.io/sleep-checkin-web/`

> 所有路径都是相对路径（`assets/`、`icons/`），放在仓库根目录或子目录都能正常打开。

## 关于提醒（网页版的真实限制）

浏览器不允许网页在关闭后定时弹通知，所以：

- **页面开着时**：到点会弹系统通知，也会在页面里提示
- **把页面关掉后**：不会响。想要真正的定时提醒，用 iOS 原生版，或者把本站「添加到主屏幕」并保持后台不被杀
- **iOS Safari**：网页通知只对「已添加到主屏幕」的站点生效（iOS 16.4+）

设置页里有一条「发一条测试通知」，可以先确认通知权限通不通。

## 数据与隐私

- 存储位置：`localStorage` 的 `sleepcheckin.v1`（打卡记录 + 设置）、`sleepcheckin.fired`（今天是否已经提醒过）
- 不上传任何数据，没有第三方脚本、没有字体 CDN、没有统计代码
- 清理浏览器数据 / 换浏览器 / 换设备，记录不会跟着走 —— 需要的话用「导出数据（JSON）」备份

## 想改点什么

| 想改 | 位置 |
| --- | --- |
| 默认提醒时间、目标时间 | `assets/app.js` 顶部的 `DEFAULT_SETTINGS` |
| 达标宽限（默认 15 分钟） | `assets/app.js` 的 `GRACE_MINUTES` |
| 提醒文案 | `assets/app.js` 的 `MESSAGES` |
| 配色 | `assets/style.css` 顶部的 CSS 变量 |
| 睡眠日分界（默认 4 点） | `assets/app.js` 的 `sleepAnchor()` |

## 目录

```
.
├── index.html              页面结构（三个 Tab 都在这一个文件里）
├── assets/
│   ├── style.css           深色夜间主题、圆环、月历、标签栏
│   └── app.js              日期计算、存储、渲染、通知
├── icons/                  App 图标（192 / 512 / apple-touch）
├── screenshots/            README 里的截图
├── manifest.webmanifest    PWA 配置
└── sw.js                   Service Worker（离线缓存）
```

## 和 iOS 原生版的关系

同一套设计先做成了 iOS 原生 App（SwiftUI + `UNUserNotificationCenter`，能真正后台定时推送），
这个仓库是它的网页版：功能对齐、没有安装门槛，打开链接就能用。

## License

[MIT](LICENSE)
