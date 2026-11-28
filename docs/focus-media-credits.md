# 专注媒体来源

2026-10-12更新：以下资产为本轮源码使用的媒体，尚未进行安卓播放与界面验收。已交付0.5.0的旧媒体说明留在Git历史；本轮不替换桌面APK。

## 完整音乐（3首，离线循环）

作者均为 **Kevin MacLeod (incompetech.com)**。Licensed under Creative Commons: By Attribution 4.0 License. https://creativecommons.org/licenses/by/4.0/
作者许可入口：https://incompetech.com/music/royalty-free/licenses/ 。应用专注偏好和沉浸音乐面板同时显示曲名、作者、曲目来源及许可链接。

| 应用名称 | 原曲 / 作者曲目页 | 文件与来源 | 文件时长 | 字节数 / SHA256 |
| --- | --- | --- | --- | --- |
| 静思钢琴 | [Meditation Impromptu 02](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100162) | `focus_meditation.mp3` · [原MP3](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Meditation%20Impromptu%2002.mp3) | 249.104秒（4:09） | 8,261,798；见下方资产清单 |
| 轻梦 | [Dream Culture](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300046) | `focus_dream.mp3` · [原MP3](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Dream%20Culture.mp3) | 214.361秒（3:34） | 8,576,659 / f12cbb52bd4b92bd6cf8a343645567c119627e9cbf98108a3eb6ac2cc275ee46 |
| 远空 | [Infinite Perspective](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1500024) | `focus_perspective.mp3` · [原MP3](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Infinite%20Perspective.mp3) | 345.078秒（5:45） | 11,044,756 / cccb604db4abe5a3bd33ec46a6436decc36c3895f26ab889112c15a37c5d717b |

原始来源录音未剪辑或改速；本批按下方说明重新编码，曲目及署名不变。文件时长由ffprobe读取元数据，只用于资产登记，不等于播放器/耳机/息屏功能测试。旧版piano/ambient/rain偏好分别映射meditation/perspective/dream；none保持不播放，音量和背景保留。旧16～32秒合成BGM已从源码资源移除；轻铃与电子结束提示音仍保留，其生成脚本仅生成两种提示音。

## 摄影背景

- **晨山 / 暮色：Simon Berger**，[原作品](https://www.pexels.com/photo/silhouette-of-mountains-1323550/)，[Pexels许可](https://www.pexels.com/license/)。取得原下载链接的JPEG，`public/focus-backgrounds/mountains.jpg`，1,753,364字节，SHA256 `92385e6036c1e2f39a58b80827d881c2f96ec9cbc653b984467a068fd4f0321a`。晨山原图，暮色仅应用显示时叠加色调；不重新分发为图库服务。
- **林间 / 静夜：Luis del Río**，[作品及CC0许可记录](https://commons.wikimedia.org/wiki/File:Pexels-luisdelrio-15286.jpg)，原来源Pexels15286。`public/focus-backgrounds/forest.jpg`，1,108,987字节，SHA256 `1d859e3648d4bcf3c43392cea4fee983a1034e1646fbc55eabe5628d52c953d6`。使用Commons原JPEG，静夜在显示时叠加深色。
- 来源图片已作目视选择；页面中的遮罩、裁切、字体对比和小屏布局尚待安卓集中验收。
- 用户上传背景仅在本机压缩、保存和显示，不发给模型，不加入源码或业务JSON备份。

功能参考：[番茄ToDo官方介绍](https://www.tomatodo.cn/)中的计时、背景和统计；不复制其界面资产或音乐。提醒原生规则参考Android AlarmManager和媒体前台服务文档，沿用既有实现；厂商差异与亮屏限制见acceptance-0.5.0.md。


## 2026-10-12 · 0.6.0 素材编码优化（Codex 接续 Claude，未验收）

- 三首完整录音改为128 kbps MP3双声道，不裁剪或改速，保留原元数据；图片保持构图，长边不超过1920像素、JPEG quality85。
- 素材原件保存在本机忽略目录 `artifacts/redesign-media-originals/`，旧Git提交也可恢复；这不是用户数据。编码中间文件与清单在 `artifacts/redesign-media-encoded/`。
- 下表为本次资产生成时的字节数与SHA256，不是APK体积、播放音质或界面验收结论。原始来源尺寸/摘要保留在上文，当前源码使用下表编码版。

| 源码文件 | 原字节数 | 编码后字节数 | 编码后 SHA256 |
| --- | --- | --- | --- |
| `android/app/src/main/res/raw/focus_dream.mp3` | 8,576,659 | 3,431,109 | `6f5d448c6608dfa5f87a5616c834ff838413799dcb18d9882616959feafa3ede` |
| `android/app/src/main/res/raw/focus_meditation.mp3` | 8,261,798 | 3,986,617 | `16255dcaeee655bec2783bd51ba0f193782d690d00f03d6f7e6d7784120ef9fb` |
| `android/app/src/main/res/raw/focus_perspective.mp3` | 11,044,756 | 5,522,616 | `300da0fc46d349c89e20eeb34748a1b51005a29907768aeee9b11e5aa0dc1894` |
| `public/focus-backgrounds/forest.jpg` | 1,108,987 | 900,835 | `daebef99e63a83aba9d0b9b5a0db64b06f452d2df53ba48ac69ac4314b7f41fd` |
| `public/focus-backgrounds/mountains.jpg` | 1,753,364 | 235,223 | `880e9fbde7a38b71c33061f1d00847517ce67b4154f6c39dbe11aad2b02f4734` |

合计从 30,745,564 降为 14,076,400 字节。许可与应用内作者链接保持不变。
