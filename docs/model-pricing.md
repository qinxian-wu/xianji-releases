# 模型计费依据

核对日期：2026-10-10。下列单位均为 **人民币 / 百万 tokens**，用于弦记内的文本 API 费用估算；优惠、赠金、账户套餐和最终账单由服务商决定。没有为未核实的模型猜测价格。

| 服务 / 模型 | 未缓存输入 | 缓存输入 | 输出 | 适用范围 |
| --- | ---: | ---: | ---: | --- |
| 智谱 GLM-4.7-Flash | 0 | 0 | 0 | 官方免费入口 |
| DeepSeek V4.1 Flash | 1 | 0.02 | 4 | 空闲；高峰各项为两倍 |
| DeepSeek V4 Pro 0813 | 4.5 | 0.15 | 13.5 | 空闲；高峰各项为两倍 |
| 千问 Plus | 0.8 / 2.4 / 4.8 | 0.16 / 0.48 / 0.96 | 2 / 20 / 48 | 北京、非思考，输入 ≤128K / ≤256K / ≤1M |
| 千问 Flash | 0.15 / 0.6 / 1.2 | 0.03 / 0.12 / 0.24 | 1.5 / 6 / 12 | 北京、非思考，相同输入长度分档 |
| 千问 3.8 Flash | 0.8 | 0.1 | 2.7 | 北京标准按量 |
| 千问 3.8 Max | 12 | 1.5 | 36 | 北京标准按量 |
| MiMo V2.6 Flash / V2.5 | 1 | 0.02 | 2 | 国内标准按量 |
| MiMo V2.6 Pro / V2.5 Pro | 3 | 0.025 | 6 | 国内标准按量 |
| Kimi K2.6 | 6.5 | 1.1 | 27 | 国内标准按量 |
| Kimi K3 | 20 | 2 | 100 | 国内标准按量 |

MiniMax、豆包和自定义模型在当前版本中需要用户按账户实际价格填写单价。自定义价可以是 CNY 或 USD；不会隐式兑换货币，且不影响已完成对话的费用快照。

每次成功返回使用 `(非缓存输入 × 输入价 + 缓存输入 × 缓存价 + 输出 × 输出价) / 1,000,000`。一条指令的所有请求逐次计费后相加；不能只统计最后一次回复，也不能把累计输入量拿去选某次请求的价格档位。

DeepSeek 高峰为北京时间周一至周五 09:00–12:00 和 14:00–18:00，不含中国法定节假日。应用未内置逐年节假日表，因此可能的高峰窗口给出空闲至高峰的估算范围，不把周几当成法定工作日的充分依据。跨时段请求也保守处理。缺少缓存统计时给出全部缓存至全部未缓存的价格范围；缺失或不合法的 usage 标为未知，已经发生的其他调用费用继续展示。

## 官方来源

- [智谱 GLM-4.7-Flash](https://docs.bigmodel.cn/cn/guide/models/free/glm-4.7-flash)
- [DeepSeek 型号和价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)
- [DeepSeek 余额接口](https://api-docs.deepseek.com/zh-cn/api/get-user-balance/)
- [千问 Plus](https://help.aliyun.com/zh/model-studio/qwen-plus)、[Flash](https://help.aliyun.com/zh/model-studio/qwen-flash)、[3.8 Flash](https://help.aliyun.com/zh/model-studio/qwen3-8-flash)、[3.8 Max](https://help.aliyun.com/zh/model-studio/qwen3-8-max)
- [MiMo 价格与下线公告](https://mimo.mi.com/docs/pricing)（2.5 系列计划于 2026-10-21 10:00 北京时间下线；新选择默认 2.6 Flash，已保存选择不强制迁移）
- [Kimi 官方价格](https://platform.kimi.com/)

价格或别名映射变化时，更新 `src/billing.ts`、`src/providers.ts`、核对日期及本文件，并运行计费测试和安卓实际验收。
