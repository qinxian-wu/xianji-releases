# 弦记 · 功能源码与下载

任务、日程、记账、家教辅导、健身、专注、生活节律与日记合在一个 Android App 中。开发者：琴弦。

**本仓库从2026-11-28起公开完整功能源码，欢迎阅读、审查和提交优化。** 当前源码与已验收正式包为 **0.11.0 / code23**：支持批量账目分类，删除“省钱换时间”，扩大日记容量，增加 14 种人物性格及 DeepSeek 两阶段推理。387 项单元、136 个不同离线设备场景、真实 DeepSeek 与正式覆盖升级/重装验证通过。实际范围、首轮失败与限制见 [测试状态](docs/TEST_STATUS.md)、[0.11.0 验收记录](docs/acceptance-0.11.0.md) 和 [功能说明](docs/development-0.11.0.md)。

[下载已验收APK](https://github.com/qinxian-wu/xianji-releases/releases/latest/download/xianji.apk) · [历史版本](https://github.com/qinxian-wu/xianji-releases/releases) · [Agent接续指南](docs/AGENT_HANDOFF.md) · [测试状态](docs/TEST_STATUS.md)

## 功能

- 任务与日程：分类、优先级、重复安排、双周查看、提醒与通知卡。
- 账本：收入、支出与结余，日/周/月/年统计，收支分别按分类下钻，再返回期间总览。
- 家教辅导：档案、接单来源、排课、实际课时、应收和收款，到账关联账本。仓库不包含任何真实学员信息。
- 健身：运动目录、自定义运动、计划、训练记录与统计。
- 专注：计时、暂停/恢复、分类、模板、实际时长统计、沉浸全屏、背景与离线音乐。
- 生活节律：启动纸条、财务与课时看板、防透支提示、温和打卡、舍弃清单、原生呼吸冥想，以及可编辑的三套日模板和周计划。
- 日记：日期、心情、标签、搜索、保存时的节律快照；复用现有模型配置提炼摘要和流式交流，按近期原文、中期摘要及更早相关片段召回历史。金额隐私默认开启，自动摘要默认关闭。
- 日记与灵感工作室：双轨对话草稿、白天碎片、成篇预览与追加、灵感状态与转待办；十四种性格、自定义 Character Card / SOUL.md 导入导出、写作规则和表达记忆。用量按调用统计，资料保存在本机。
- 导航：最多四个常驻快捷位，设置分组，节律块直达冥想、课时登记与专注预填。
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

已有正式版用户直接覆盖安装官方APK，不先卸载或清数据。Key由用户自行配置并可在本设备安全保存。业务备份包含节律、日记、灵感、性格卡、写作规则、碎片与关联对话；原助手聊天、附件和问题记录仍有独立导出入口。

公开的是功能实现、文档和合成测试数据。真实账目、学生资料、聊天、笔记、附件、私有记忆与凭据不在仓库中。公开反馈只使用最小合成复现步骤，不上传原始用户备份或私人导出。

## 许可和版本

允许阅读、分叉、非商业研究/修改/验证，以及用户委托Agent处理代码和提交优化；继续保留未经书面授权不得商业分发的要求。这是**源码可见的非商业授权**，不是MIT等宽松开源许可。[完整说明](LICENSE.md) · [隐私](PRIVACY.md) · [第三方许可](THIRD_PARTY_NOTICES.md)。

本仓库原有下载文档历史和版本标签保留；`main`现在含源码，旧v0.7.0及更早标签的Source code压缩包仍只有当时文档。[SOURCE_MANIFEST.json](SOURCE_MANIFEST.json)保留首次公开的0.8.0源码导入清单；后续版本以Git提交和标签为准。[更新日志](CHANGELOG.md)记录公开变化。
