# 工程与功能定位

React + TypeScript + Vite构建网页层，Capacitor承载Android插件。数据默认在设备本地；调用所选模型时发送请求所需的内容，不代表GitHub保存了用户数据。

| 目录 | 职责 |
| --- | --- |
| src/app | App状态、导航、覆盖层、主题与键盘布局 |
| src/domain | 数据schema、校验、分类、统计、重复日程、家教/健身/专注模型 |
| src/data | 本地存储、备份、恢复、文档迁移、合成演示数据 |
| src/assistant | 模型传输、工具注册、费用统计、聊天、草稿、附件、个人规则 |
| src/commands | 查询后的业务提交与并发/冲突保护 |
| src/features | 任务、日程、记账、辅导、健身、专注、助手、设置及指南界面 |
| src/native | JS侧通知及安全Key桥接 |
| src/ui | 可复用控件、布局、弹层与未保存保护 |
| android/app/src/main | 原生存储、加密、分享/导出、通知、计时、媒体、窗口与系统能力 |
| android/app/src/androidTest | 隔离设备测试、升级与原生专项；数据为合成样本 |
| public | 网页静态资源、背景、第三方声明 |
| scripts | Android构建、身份兼容检查、验包、设备验收和桌面交付 |

业务库保留原存储键并校验版本；金额使用整数分。工具执行遵循本轮查询结果、最终提交、失败回滚和冲突核对；删除需本机确认。模块关闭不删除数据，家教收款与账本关联保持一致。聊天/问题记录使用应用私有文档存储；Key使用Android安全存储，不能混入普通业务备份。

0.8.0个人规则实现位于src/assistant/personalRules.ts，由设置入口管理，在请求前读取当前值；这属于功能源码，真实保存的规则不在仓库中。账本分类和返回导航对应src/features/ledger及src/app/NavigationContext.tsx。

专注图片和音乐使用第三方授权素材，来源与编码记录见[focus-media-credits.md](focus-media-credits.md)，许可全文见根目录THIRD_PARTY_NOTICES.md。
