# 薪火一次捐（TanStack Start + Cloudflare）

这是一个基于 **TanStack Start + React + Cloudflare Workers + D1** 的单页捐款登记系统。

## 功能说明

- 打开即表单，最小必填项仅 3 个：姓名、金额、是否匿名
- 仅支持一次捐（用户自行转账），登记成功后弹窗展示微信/支付宝二维码切换
- 地址相关字段改为选填，填写成本更低
- 捐款记录持久化到 D1
- 首页包含“鼓励捐款”动态流与 Q&A：
  - 实时记录（新捐款）
  - 去年名单（已脱敏）

## 技术栈

- TanStack Start（React）
- TypeScript
- Cloudflare Workers
- Cloudflare D1
- Zod（表单校验）

## 本地启动

```bash
npm install
npm run dev
```

## 初始化 D1

1. 创建 D1 数据库：

```bash
npx wrangler d1 create xinhuo-donation-db
```

2. 把返回的 `database_id` 填到 `wrangler.jsonc` 的 `d1_databases[0].database_id`。

3. 执行迁移（本地）：

```bash
npx wrangler d1 migrations apply DB --local
```

4. 执行迁移（远程生产）：

```bash
npx wrangler d1 migrations apply DB --remote
```

## Cloudflare 环境变量

在 `wrangler.jsonc` 中可配置：

- `WECHAT_QR_IMAGE`: 微信收款码图片 URL
- `ALIPAY_QR_IMAGE`: 支付宝收款码图片 URL

当前默认值是 `public` 下的二维码资源：

- `/wechat-qr.png`
- `/alipay-qr.jpg`

## 部署

```bash
npm run deploy
```

## 数据表

- `donations`: 实时捐款登记信息
- `legacy_donations`: 去年捐款名单（脱敏）
