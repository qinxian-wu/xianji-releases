import { describe, expect, it } from 'vitest';
import {
  allDiaryPersonas,
  builtInDiaryPersonas,
  exportPersonaAsCardV3,
  importCharacterCard,
  resolveDiaryPersona,
} from './diaryPersonas';
import { defaultRhythm } from './rhythmTemplates';

describe('日记性格卡与开源格式导入导出', () => {
  it('内置十四种差异化性格并可按默认与指定 ID 解析', () => {
    const r = defaultRhythm();
    expect(builtInDiaryPersonas).toHaveLength(14);
    expect(allDiaryPersonas(r)).toHaveLength(14);
    expect(resolveDiaryPersona(r).id).toBe('gentle-friend');
    expect(resolveDiaryPersona(r, 'witty-pal').name).toBe('嘴毒心软的熟人');
    expect(resolveDiaryPersona(r, 'missing-id').id).toBe('gentle-friend');
  });

  it('支持导入 Character Card V2/V3 JSON 并保留示范对话与防跑偏规则', () => {
    const card = JSON.stringify({
      spec: 'chara_card_v3',
      spec_version: '3.0',
      data: {
        name: '深夜电台主持',
        description: '温和但不煽情的值班老主持',
        personality: '声音稳重，擅长用两句话问出关键画面',
        scenario: '凌晨十二点半的出租屋台灯下',
        first_mes: '麦还开着，今天发生什么了？',
        mes_example: '用户：好累。\n深夜电台主持：累在心上还是腿上？',
        post_history_instructions: '每次不超过 60 字。',
      },
    });
    const imported = importCharacterCard(card);
    expect(imported.builtIn).toBe(false);
    expect(imported.id).toMatch(/^custom-/);
    expect(imported.name).toBe('深夜电台主持');
    expect(imported.firstMessage).toContain('麦还开着');
    expect(imported.postHistoryRule).toBe('每次不超过 60 字。');

    const exported = exportPersonaAsCardV3(imported);
    expect(exported.spec).toBe('chara_card_v3');
    const reimported = importCharacterCard(JSON.stringify(exported));
    expect(reimported.name).toBe(imported.name);
    expect(reimported.personality).toBe(imported.personality);
  });

  it('支持导入开源 SOUL.md Markdown 文本并拒绝空或缺失必填字段的内容', () => {
    const soul = `# 冷静观察员\n\n- 说话简短直接，少用形容词。\n- 不鼓励空泛焦虑，也不敷衍鼓励。`;
    const imported = importCharacterCard(soul);
    expect(imported.name).toBe('冷静观察员');
    expect(imported.personality).toContain('说话简短直接');
    expect(imported.builtIn).toBe(false);

    expect(() => importCharacterCard('')).toThrow();
    expect(() => importCharacterCard('{broken')).toThrow('JSON 格式不正确');
    expect(() => importCharacterCard('{"name":"缺性格"}')).toThrow('缺少必填');
  });
});
