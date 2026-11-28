/** Detect a textual deletion handoff that cannot work without a local card.
 * This never selects records or authorizes deletion. The agent must still query
 * current IDs and submit the ordinary validated request tool.
 */
export function needsDeletionCard(reply: string, request = ''): boolean {
  // A short acknowledgement must not trigger a new deletion request. The UI
  // keeps the existing card, and only its button/exact confirmation deletes.
  if (/^(?:可以|好的?|行|知道了|明白了|收到|谢谢|嗯|ok)[。！!.\s]*$/i.test(request.trim()))
    return false;
  const helpQuestion = /(?:怎么|如何|为什么|是否支持|有没有|介绍|解释)/.test(request);
  const explicitAction = /(?:帮我|给我|替我|请|我要|我想)(?:把.{0,80})?(?:删除|删掉|移除)/.test(
    request,
  );
  if (helpQuestion && !explicitAction) return false;
  const text = reply.replace(/[*_`#]/g, '').replace(/\s+/g, ' ');
  return (
    /(?<!不)(?:请|需要|等(?:待)?|是否|点击|回复|输入|再|收到|确认后)[^。！？!?]{0,60}(?:确认|确定)[^。！？!?]{0,60}(?:删除|移除|作废|撤销.*收款)/i.test(
      text,
    ) ||
    /(?:是否|确定要|确定需要|要不要)[^。！？!?]{0,40}(?:删除|删掉|移除|作废)/i.test(text) ||
    /(?:删除|删掉|移除|作废)[^。！？!?]{0,60}(?:可以吗|可以么|继续吗|同意吗|确定吗)/i.test(text) ||
    /(?:删除|移除|作废|撤销收款)[^。！？!?]{0,60}(?:请确认|(?<!不)需要.{0,6}确认|确认后|确认按钮|确认框|确认卡片|等待.{0,8}确认|是否确认)/i.test(
      text,
    ) ||
    /(?:已(?:经)?(?:(?:为|帮)[你您])?(?:成功)?|(?<!未|没)成功)(?:删除|删掉|移除|撤销收款)/i.test(
      text,
    ) ||
    /(?:confirm.{0,40}(?:delet|remov)|(?:delet|remov).{0,40}confirm|(?:deleted|removed) successfully)/i.test(
      text,
    )
  );
}

export const deletionHandoffInstruction =
  '应用校验发现：你刚才仅用文字要求删除确认或声称删除，但本轮没有生成可操作的删除清单，用户看不到确认按钮。现在补齐流程：先查询准确记录，目标明确后立即调用 request_delete_records（或撤销收款工具）生成待确认卡片。提交清单本身不是删除，不需要先口头询问是否同意。禁止要求用户再说一次、要求用户让你发确认框、虚构按钮或声称已删。不要重复本轮已经暂存的新增或修改。对象确有歧义就只询问具体删哪条；没有匹配或关联限制就如实说明；不要为无法提交的清单要求确认。必须仍由用户下一步点击卡片或单独回复“确认删除”执行。';
