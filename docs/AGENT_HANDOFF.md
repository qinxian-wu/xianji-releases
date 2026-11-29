# Agent接续指南

当前源码为 **0.11.0/code23 开发完成、待设备验收**。先读 [0.11.0 开发与本地检查记录](development-0.11.0.md)。本批尚未获正式打包/设备/真实 API 验收回复，未启动设备或生成 APK；后续获得本批授权再集中进行。下方 0.10.0 是已发布稳定版记录，不代表本批已验收。

当前为 0.10.0/code22；先读 [功能说明](development-0.10.0.md) 与 [验收记录](acceptance-0.10.0.md)。Gemini 大版本快照与 0.9.1 验收修复已合并，131 个不同离线设备场景和真实 AI 场景通过。正式 0.9.1 覆盖升级及同包重装保留数据/Key，后续不同内容交付须新版本和 code23 以上。0.9.1 已补发 GitHub，历史验收报告中的“未发布”是当时状态。

目标是基于现有完整功能源码优化弦记，保留用户数据兼容性。先读README、AGENTS、架构和测试状态，不从旧版截图猜测当前实现。

## 获取与Web开发

克隆本仓库main，运行npm ci。npm run dev启动本地Vite；npm test运行Vitest；npm run typecheck核对类型；npm run build生成dist。依赖锁定文件已随源码提供。测试不应依赖私人记录、真实Key或作者电脑的路径。

演示和测试只用合成数据。设置/API配置仍由运行者自行输入；模型服务的真实调用可能收费，不在普通单元测试中调用。

## Android构建与签名

使用JDK、Android SDK36和项目Gradle wrapper，配置JAVA_HOME/ANDROID_HOME。先npm run android:sync，再按具体构建类型调用Gradle。scripts/build-android.ps1是作者的官方升级交付脚本，依赖已交付旧APK和原签名；不应把它无条件当作外部克隆后的第一条命令。

android/app/build.gradle会核对android/update-identity.json的证书摘要。私钥不随源码公开，因此默认官方构建在外部环境会明确拒绝缺失或错误签名。这一保护应保留。

若开发者需要自己的Android测试包，在独立开发分支配置不同applicationId、自有开发签名和与该开发包对应的更新身份；检查所有硬编码包名、FileProvider authority、测试runner、服务和深链后再安装到隔离设备。不要把开发身份改动混入官方发布，也不要覆盖已安装的官方包。仅给自有签名设置环境变量仍会被官方证书校验拒绝，这不是可以绕过的发布步骤。

官方维护者得到原签名后，沿scripts/assert-update-compatible.ps1、build-android.ps1、verify-apk.ps1完成兼容与验包；签名应通过受控本地方式提供，不能提交到仓库或记忆同步仓库。

## 设备测试与交接

scripts/test-android.ps1默认连接的是原开发机测试串口；在另一台机器运行前必须明确指定其隔离设备，不能假定端口或VM编号相同。脚本构建uiTestBuild隔离包，普通测试不会清空官方包；正式覆盖升级测试有独立标记与guard要求，只能在已确认的合成测试安装上执行。

0.9.0新增生活节律与日记，先读[实现说明](development-0.9.0.md)、[测试状态](TEST_STATUS.md)和[验收记录](acceptance-0.9.0.md)。原0.8.0已用作本批正式覆盖升级基线，合成业务与加密Key保留、同包重装及正式原生能力通过。该历史版本当时交付桌面，现行交付目录为项目内的安装包目录，不再放桌面。常亮窗口标志、强制息屏与系统自动息屏是不同证据；模拟器前置失败必须跳过并注明。避免每改一处模块就重跑全套，无变化路径不重复验收。

每批已授权工作完成后默认推送源码与公开验收文档、发布验收通过的 APK，并核对线上下载摘要；不再等待重复提醒。明确暂停发布的后续指令优先。

交接说明应列最终功能变化、数据/存储变动、实际命令、通过/失败/跳过、复测影响范围和仍待验证项。更新CHANGELOG；不把原始私人反馈、个人记忆或备份作为问题附件。

## 使用授权

允许用户委托Agent读取/优化与提交非商业代码改进；遵守LICENSE.md和第三方许可。GitHub源码公开与开源许可的区别可参考[GitHub官方说明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)与[OSI定义](https://opensource.org/osd)。
