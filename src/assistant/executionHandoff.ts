import type { ActionReceipt, ApiMessage } from './agent';

const acknowledgement =
  /^(?:确认(?:了)?|确定(?:了)?|是的|可以|好的?|行|就这样|按这个(?:来|做)|继续(?:执行)?)[。！!.\s]*$/i;
export function actionRequest(text: string, history: ApiMessage[]): string {
  if (!acknowledgement.test(text.trim())) return text;
  return (
    [...history]
      .reverse()
      .find(m => m.role === 'user' && m.content && !acknowledgement.test(m.content.trim()))
      ?.content ?? ''
  );
}
const kinds: [ActionReceipt['kind'], RegExp][] = [
  ['focus_template', /专注模板|计时模板/],
  ['focus_category', /专注分类/],
  ['focus_session', /专注|倒计时|定时|计时/],
  ['exercise', /我的运动|运动目录|运动项目|运动库/],
  ['workout', /健身|训练记录|运动记录/],
  ['tutoring_project', /辅导档案|建档|档案/],
  ['tutoring_source', /接单来源|来源分类/],
  ['tutoring_session', /课时|辅导事项|辅导任务|课程|上课/],
  ['tutoring_payment', /收款|到账|学费/],
  ['task', /任务|待办/],
  ['event', /日程|安排/],
  ['transaction', /账目|账单|记账|账本|支出|收入/],
];
/** This is a bounded symptom detector, not a natural-language authorizer.
 * The ordinary tools and fresh-ID guards still validate every actual write.
 */
export function executionProblem(
  reply: string,
  receipts: ActionReceipt[],
  request: string,
  phonePrepared = false,
  deletionPrepared = false,
): string | null {
  let text = reply
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^[ \t]*>.*$/gm, '')
    .replace(/[*_`#]/g, '')
    .replace(/(?:当前)?状态\s*[:：]\s*(?:已完成|已取消|进行中|待办|待处理)/g, '');
  // A real confirmation card may describe the target's existing status without
  // the literal label "状态". Strip parenthetical status labels, never action
  // claims such as "已完成任务" or "已创建档案". Text alone cannot enable this.
  if (deletionPrepared)
    text = text.replace(/[（(][^（）()\n]{0,240}[）)]/g, detail =>
      detail.replace(
        /([（(，,、：:\s])(?:已完成|已取消|进行中|待办|待处理)(?=[）),，；;。\s]|$)/g,
        '$1',
      ),
    );
  if (
    /应用确认已保存的操作回执\s*[:：]|[<＜][^\n]{0,30}(?:DSML|tool_call|function_call)/i.test(text)
  )
    return '回复正文仿写了应用回执或工具调用，但正文不是执行结果';
  if (
    !phonePrepared &&
    /联动|闹钟|系统日历|备忘录|手机时钟/.test(request) &&
    /卡片|入口/.test(text) &&
    /(?:已(?:经)?(?:生成|准备|创建)|卡片.{0,5}已(?:生成|准备))/.test(text)
  )
    return '回复声称已准备手机联动卡片，但本轮没有prepare_phone_action的真实结果';
  for (const sentence of text.split(/[。！？!?\n]/)) {
    if (
      /(?:未|没有|尚未|不能|无法).{0,8}(?:成功|保存|创建|建立|添加|修改|写入)|(?:如果|假如|确认后|准备|将会|我会|可以为你|可以帮你)/.test(
        sentence,
      )
    )
      continue;
    if (
      /(?:查询|查到|查得|找到|原有|此前|上次|已经存在|已存在)/.test(sentence) &&
      !/(?:本次|刚刚|现在).{0,8}(?:已|成功)/.test(sentence)
    )
      continue;
    const externalTarget =
      /系统日历|手机日历|外部应用/.test(sentence) ||
      (/闹钟|备忘录/.test(sentence) &&
        !/任务|账目|账单|记账|支出|收入|日程|提醒时间/.test(sentence));
    const success =
      /(?:已(?:经)?(?:为[你您]|帮[你您])?(?:成功)?(?:创建|建立|新建|添加|保存|修改|更新|标记|完成|登记|记录|记账|入账|记好|记下)|(?:都|全部)记好了|(?:创建|建立|添加|保存|修改|登记|更新)成功)/.test(
        sentence,
      );
    if (
      /(?:已(?:经)?(?:为你|帮你)?(?:设置|设好)|设置好了|设置成功|闹钟已就绪)/.test(sentence) &&
      externalTarget
    )
      return '外部应用尚未确认保存结果，不能声称已经设置或保存';
    if (!success) continue;
    if (externalTarget) return '外部应用尚未确认保存结果，不能声称已经设置或保存';
    const kind = kinds.find(([, pattern]) => pattern.test(sentence))?.[0];
    const operation = /(?:创建|建立|新建|添加)/.test(sentence)
      ? 'create'
      : /(?:修改|更新|标记)/.test(sentence)
        ? 'update'
        : null;
    if (
      !receipts.some(
        r =>
          (!kind || r.kind === kind || (kind === 'transaction' && r.kind === 'tutoring_payment')) &&
          (!operation || r.operation === operation),
      )
    )
      return '回复声称已保存，但本轮没有对应模块的成功写入回执';
  }
  const intent =
    /(?:建档|记一笔|记下来|记一下|记录|登记|添加|新增|创建|建立|安排|修改|更改|标记|更新|完成|记入|填进去)/.test(
      request,
    );
  const help =
    /(?:怎么|如何|为什么|解释|介绍|教程)/.test(request) &&
    !/(?:帮我|给我|请|直接|你先).{0,30}(?:建档|创建|建立|记录|登记|添加|修改|填)/.test(request);
  const clarification =
    /(?:补充|缺少|尚缺|还缺|哪(?:个|条|天|位|笔)|几点|多久|多少|不明确|多个|冲突|重叠|重复记录)/.test(
      text,
    ) ||
    /(?:请|需要|还需).{0,8}(?:确认|提供|告诉).{0,12}(?:时间|日期|金额|对象|姓名|单价|时长)/.test(
      text,
    );
  const asking =
    /(?:是否|要不要|可以吗|可以么|请.{0,6}确认|确认后|回复.{0,10}确认|等待.{0,6}确认)/.test(text);
  if (
    intent &&
    !help &&
    !clarification &&
    asking &&
    !phonePrepared &&
    !receipts.length &&
    !/(?:删除|删掉|作废|撤销|恢复备份)/.test(text)
  )
    return '明确的非删除操作被额外要求口头确认，尚未执行';
  return null;
}

export function executionRepairInstruction(reason: string, receipts: ActionReceipt[]) {
  return `应用执行核对：${reason}。本轮真实已暂存写入只有以下这些（最终提交前尚未持久化）：${JSON.stringify(receipts)}。你刚才正文里的成功说法、仿写回执或DSML都不是工具结果。不要复述任何“应用确认已保存的操作回执”，回执由应用自行显示。${receipts.length ? '本轮已做过写入，现在只能查询并纠正回复，不得重复或追加写操作；只说明真实已做的事。' : '回看用户实际指令，若是明确的创建/修改/完成/到账且信息足够，使用真实工具执行，不再询问是否确认。若用户只是问问题、取消操作或缺少必要信息，只回答/澄清，不能自行添加。建档前先查询确认是否已存在，避免根据旧回复重复建档。'}用户明确要求手机联动入口时，必须真实调用prepare_phone_action；普通文字不是可点击卡片，不能复述历史聊天模式提示冒充当前权限。不能把模型此前的建议当成用户提供的日期/金额/时间，不能为凑必填字段瞎填。缺少信息时只问具体缺什么；删除仍只能准备清单，不能代替用户确认。`;
}
