# 弦记 · 功能源码与下载

任务、日程、记账、家教辅导、健身与专注合在一个 Android App 中。开发者：琴弦。

**本仓库从2026-11-28起公开完整功能源码，欢迎阅读、审查和提交优化。** 源码为当前 **0.8.0 / code19**；已完成安卓集中验收的公开APK仍为 **0.7.0**。0.8.0的安卓设备覆盖升级及原生操作尚待验证，源码公开不代表新增验收通过。

[下载已验收APK](https://github.com/qinxian-wu/xianji-releases/releases/latest/download/xianji.apk) · [历史版本](https://github.com/qinxian-wu/xianji-releases/releases) · [Agent接续指南](docs/AGENT_HANDOFF.md) · [测试状态](docs/TEST_STATUS.md)

## 功能

- 任务与日程：分类、优先级、重复安排、双周查看、提醒与通知卡。
- 账本：收入、支出与结余，日/周/月/年统计，收支分别按分类下钻，再返回期间总览。
- 家教辅导：档案、接单来源、排课、实际课时、应收和收款，到账关联账本。仓库不包含任何真实学员信息。
- 健身：运动目录、自定义运动、计划、训练记录与统计。
- 专注：计时、暂停/恢复、分类、模板、实际时长统计、沉浸全屏、背景与离线音乐。
- 助手：自备模型Key，聊天/执行/资料草稿分开；工具查询与增改、确认删除、逐笔撤销、附件、模板、复盘PNG和问题记录。0.8.0可在本机保存个人规则并用于后续请求，仓库不包含个人实际规则内容。
- 各模块可开关，关闭保留数据；基础记录离线可用，模型请求需要联网。

## 给其他 Agent 的入口

先读 [AGENTS.md](AGENTS.md)、[接续指南](docs/AGENT_HANDOFF.md)、[架构](docs/ARCHITECTURE.md)、[测试状态](docs/TEST_STATUS.md) 和 [隐私边界](docs/PRIVACY_BOUNDARY.md)。程序在 `src/`，Android原生层和设备测试在 `android/`，构建/验证脚本在 `scripts/`。测试中的数据为合成样本。

```sh
git clone https://github.com/qinxian-wu/xianji-releases.git
cd xianji-releases
npm ci
npm run dev
```

按需要运行 `npm test`、`npm run typecheck`、`npm run build`。依赖以package-lock.json为准；Node要求以所锁定Vite/Capacitor包的engines字段为准。

Android使用SDK36及Gradle wrapper。**官方覆盖升级必须使用作者原签名，签名私钥不公开。** 原工程会主动拒绝缺失或不匹配的签名；公开工程不是缺少功能代码。外部开发者可先做Web开发/测试；如需安装自己的Android构建，应在自己的分支改用独立applicationId、自有签名和独立更新身份，不覆盖官方安装。详见[构建边界](docs/AGENT_HANDOFF.md#android构建与签名)。

## 安装与数据

已有正式版用户直接覆盖安装官方APK，不先卸载或清数据。Key由用户自行配置并可在本设备安全保存。业务备份与聊天/附件/问题记录的导出范围不同，请按应用入口分别处理。

公开的是功能实现、文档和合成测试数据。真实账目、学生资料、聊天、笔记、附件、私有记忆与凭据不在仓库中。公开反馈只使用最小合成复现步骤，不上传原始用户备份或私人导出。

## 许可和版本

允许阅读、分叉、非商业研究/修改/验证，以及用户委托Agent处理代码和提交优化；继续保留未经书面授权不得商业分发的要求。这是**源码可见的非商业授权**，不是MIT等宽松开源许可。[完整说明](LICENSE.md) · [隐私](PRIVACY.md) · [第三方许可](THIRD_PARTY_NOTICES.md)。

本仓库原有下载文档历史和版本标签保留；`main`现在含源码，旧v0.7.0及更早标签的Source code压缩包仍只有当时文档。新版源文件清单见[SOURCE_MANIFEST.json](SOURCE_MANIFEST.json)。[更新日志](CHANGELOG.md)记录公开变化。
