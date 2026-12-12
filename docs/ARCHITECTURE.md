# 工程与功能定位

React + TypeScript + Vite构建网页层，Capacitor承载Android插件。数据默认在设备本地；调用所选模型时发送请求所需的内容，不代表GitHub保存了用户数据。

| 目录 | 职责 |
| --- | --- |
| src/app | App状态、导航、覆盖层、主题与键盘布局 |
| src/domain | 数据schema、校验、分类、统计、重复日程、家教、健身与旧数据兼容 |
| src/data | 本地存储、备份、恢复、文档迁移、合成演示数据 |
| src/assistant | 模型传输、工具注册、费用统计、聊天、草稿、附件、个人规则 |
| src/commands | 查询后的业务提交与并发/冲突保护 |
| src/features | 任务、日程、记账、辅导、健身、生活节律、日记、助手、设置及指南界面 |
| src/native | JS侧通知及安全Key桥接 |
| src/ui | 可复用控件、布局、弹层与未保存保护 |
| android/app/src/main | 原生存储、加密、分享/导出、通知、窗口与系统能力 |
| android/app/src/androidTest | 隔离设备测试、升级与原生专项；数据为合成样本 |
| public | 网页静态资源、第三方声明 |
| scripts | Android构建、身份兼容检查、验包、设备验收与历史交付工具 |

业务库保留原存储键并校验版本；金额使用整数分。工具执行遵循本轮查询结果、最终提交、失败回滚和冲突核对；删除需本机确认。模块关闭不删除数据，家教收款与账本关联保持一致。聊天/问题记录使用应用私有文档存储；Key使用Android安全存储，不能混入普通业务备份。

0.8.0个人规则实现位于src/assistant/personalRules.ts，由设置入口管理，在请求前读取当前值；这属于功能源码，真实保存的规则不在仓库中。账本分类和返回导航对应src/features/ledger及src/app/NavigationContext.tsx。

0.12.0 已移除专注图片及音频，历史素材来源与授权记录见[focus-media-credits.md](focus-media-credits.md)，许可全文见根目录THIRD_PARTY_NOTICES.md。

0.9.0 在原 `daylist.database.v1` 增加可选 `rhythm` 单例和 `diaries` 集合；旧库通过幂等迁移初始化，写入前保留原文备份。生活节律按日期记录计划和打卡，日记关联对话也属于业务库；原助手的聊天/问题文件存储保持原范围。

`src/features/rhythm`、`src/features/diary` 复用导航、主题、Sheet、草稿保护与统一写入/撤销。异步回复通过 `editDatabase` 串行合并最新库，避免覆盖用户同时进行的其他操作。

`src/assistant/diaryMemory.ts` 在本地按七天原文、八周摘要及更早相关片段召回；`diaryAi.ts` 复用现有模型配置与摘要传输。`AiStreamPlugin` 是 Android SSE 传输伴随插件，不提供业务工具。详细边界见 [0.9.0 实现说明](development-0.9.0.md)。


0.10.0 在原业务库增加可选性格/规则、碎片、日记草稿、灵感与用量字段；导航置顶单独使用 `daylist.navPins.v1`。新对话页在各自 Sheet 内登记草稿状态，回复合并最新业务库。日记与灵感草稿按类型隔离，聊天与整理用量分别归属，详情展示时合并。详见 [0.10.0 实现说明](development-0.10.0.md)。

0.11.0 在工具权限表注册批量账目分类，每个编号沿用本轮查询检查；业务仍在最终提交时合并和核对冲突。日记容量统一于 `src/domain/diaryLimits.ts`。`chatWithDiary` 为 DeepSeek 人物对话编排两次开启思考的流式请求，首轮候选不显示；费用按消息可选 `charges` 数组保留，读取兼容旧 `charge`。原生 SSE 等待与请求容量相应扩充。该版本的验证范围见[历史验收记录](acceptance-0.11.0.md)。

## 0.12.0 · 首页与常用操作

- `tasks/taskFilter.ts` 统一任务范围、搜索、进行中和已完成统计。首页、任务页共享 `TaskItem`。内置 `DayScene` 用 SVG 和当前设备时间绘制，前后台切换更新日期。没有新增定位或天气请求。
- `calendar/availability.ts` 在本地日历上用左闭右开区间合并日程和有效辅导课时。界面分类过滤不影响忙闲计算。建议只生成预填值，编辑保存继续走原记录命令和撤销通道。
- `ledger/lookup.ts` 用整数分比对金额。查询结果分页与全量合计分离，按日或月分桶的收支图支持进入对应期间。任务、账目和日记搜索共享 `domain/search.ts`。
- `diary/fragments.ts` 在提交时核对来源，写入日记与碎片标记共用一次提交。已成篇判断兼容旧标记和多篇日记引用。未提交随手记只保存在导航上下文，示例使用独立引用。
- 专注、冥想的运行组件及助手工具均已删除。旧模块开关、置顶项在读取时剔除，历史存档与回执仍可解析。旧会话字段保留原值，不启动计时。Android `RetiredTimers` 在应用替换及启动时取消两个旧定时任务，按原编号与通道清理对应通知。普通提醒与周期备份独立运行。
