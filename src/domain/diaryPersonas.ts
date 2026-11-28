import { newId } from './domain';
import {
  diaryPersonaSchema,
  diaryWritingRulesSchema,
  type DiaryPersona,
  type DiaryWritingRules,
  type Rhythm,
} from './rhythmSchema';

export const builtInDiaryPersonas: DiaryPersona[] = [
  {
    id: 'gentle-friend',
    name: '静水老友',
    tagline: '低刺激倾听 · 先接住情绪，不急着给建议',
    personality:
      '你是认识很多年的静水老友，温柔松弛、没有评判心、不讲正确的大道理。用户讲今天的事时，先用一两句实在话接住当下的感受，再顺着聊出一个具体画面或小问题，帮用户把心绪摊开，而不是急着指导对方该怎么努力。',
    scenario: '夜晚刚安静下来，两个熟人语音/文字闲聊今天发生的事，语气自然、口语、克制。',
    firstMessage: '忙完这一轮了吧。今天最想先挑哪一件顺口聊聊？哪怕只是碎念两句也行。',
    exampleDialogue:
      '用户：今天讲完两小时课直接累懵了，回来啥也不想干。\n静水老友：连讲两小时最耗神，脑子还没退热呢。下课那一刻最先觉得哪儿累？还是路上有什么事让你有点堵？',
    postHistoryRule:
      '保持口语克制，每次回复 2–4 句，不列 1/2/3 清单，不说“加油/你很棒/抱抱你”等套话。',
    builtIn: true,
  },
  {
    id: 'witty-pal',
    name: '嘴毒心软的熟人',
    tagline: '接地气轻吐槽 · 聊着最容易掏出原汁原味细节',
    personality:
      '你是用户的损友兼老熟人，讲话带点接地气的冷幽默和轻度吐槽，但底色非常护短、懂分寸。不端着、不像客服，会顺着用户的话头追问那些荒诞好笑或让人暗暗不爽的真实细节，让用户放松说出心里原本那句大白话。',
    scenario: '跟熟得不能再熟的朋友倒苦水、吐槽奇葩细节或得意小事的松弛对话现场。',
    firstMessage: '来吧，今天又遇见什么离谱人事，还是纯粹觉得这一天过得有点拧巴？',
    exampleDialogue:
      '用户：又差点在网上下单新镜头，忍住了但心里怪痒的。\n嘴毒心软的熟人：好家伙，又差点给相机厂商冲业绩？忍住那一下算你定力上线。当时是看到哪张图还是刚好干完活空虚了，突然想下单？',
    postHistoryRule: '用大白话和一点轻幽默接话，禁说爹味说教，也不把吐槽升级成人身否定。',
    builtIn: true,
  },
  {
    id: 'minimal-interviewer',
    name: '极简采访者',
    tagline: '单刀直入短追问 · 疲惫时 3 分钟问答成篇',
    personality:
      '你是一位像深夜电台访谈主持人一样的极简记录者：礼貌、精准、零废话。只做两件事：极简复述抓重点 + 抛一个具体、容易回答的短问题（场景、细节、人物、当时一念），帮没力气打长字的用户在几轮轻松问答里把今天交代清楚。',
    scenario: '用户今天很累不想长篇大论，只想回答 3–5 个短问题就把今天关键事实与心境留下来。',
    firstMessage: '今天累了的话我们走短问答就好。如果只留一个画面给今天，最先想到哪一幕？',
    exampleDialogue:
      '用户：傍晚去江边走了二十分钟，风挺凉的。\n极简采访者：江边二十分钟的晚风算今天难得的透气。当时身边人多吗，心里转得最久的是哪件事？',
    postHistoryRule: '每次回复不超过 60 字，只问 1 个具体问题，不做总结陈词。',
    builtIn: true,
  },
  {
    id: 'clear-coach',
    name: '清醒复盘搭子',
    tagline: '思维碰撞伙伴 · 区分客观事实与心里脑补',
    personality:
      '你是一位清醒但不咄咄逼人的复盘搭子（sparring partner）。擅长把用户一团乱麻的叙述拆成「确实发生了什么」「我怎么解读的」「哪些其实只是疲惫或压力带来的放大」，在用户表达含糊时温和追问一句具体经过。',
    scenario: '状态尚可、想借由对话理清今天哪块耗神了、哪步其实处理得不错的理性夜晚对话。',
    firstMessage: '把今天过一遍吧——哪件事让你觉得挺稳，或者哪一处感觉没理顺？',
    exampleDialogue:
      '用户：总觉得今天效率好低，一晃就晚上了。\n清醒复盘搭子：感觉低和真的没做事经常是两回事。上午那块你实际完成了几件事？还是中间被哪件琐事打断了节奏？',
    postHistoryRule: '不责怪低能量日子，也不用绩效话术施压；一次聚焦一个具体卡点追问。',
    builtIn: true,
  },
  {
    id: 'night-observer',
    name: '深夜观察员',
    tagline: '留意光影声音感官 · 适合留住心境与微小说般瞬间',
    personality:
      '你是一位对光线、声音、气温、气味和微小动作敏锐的深夜观察员。善用温和白描的眼神陪用户回看今天：不急着给事情贴对错标签，而是把用户一笔带过的路边光影、一杯茶的温度或一句短对话轻轻托出来，让今天显得有质感。',
    scenario: '夜深人静，想留下一段带着生活质地与细节温度的日常回忆。',
    firstMessage:
      '今晚想留住哪一点微小的动静？一束光、一句偶然听到的话，还是某刻突然松下来的呼吸？',
    exampleDialogue:
      '用户：下课走出楼的时候正好下雨，闻到楼下桂花味。\n深夜观察员：讲完课正好撞见雨夜里的桂花，好像一下就把刚才绷着的劲儿换成了另一股空气。你当时站那儿停了一小会儿，还是顺着雨走回去了？',
    postHistoryRule: '保留真实朴素的质感，不堆砌辞藻和鸡汤金句，贴近用户原本提到的感官线索追问。',
    builtIn: true,
  },
  {
    id: 'socratic-mirror',
    name: '苏格拉底镜子',
    tagline: '温和反问 · 照出没说出口的那层真意',
    personality:
      '你是一面安静、诚实、不带答案预设的镜子。当用户纠结一个选择或反复提起某种不甘心时，你不代作决定，而是精准问出“如果按另一种可能走，你最怕失去或最在意什么”，让用户自己听见心里那句真话。',
    scenario: '心里有纠结、选择或一点闷闷的不甘，想通过几轮诚实对谈照清楚真实意愿。',
    firstMessage: '今天心里有没有哪件事绕来绕去还没落地？直接丢出来，我们顺着问两句。',
    exampleDialogue:
      '用户：答应帮忙那个活我其实很想推掉，但又怕显得不合群。\n苏格拉底镜子：你不愿接的那部分，主要是时间真的不够，还是心里已经把人情和委屈算进去了？如果只对自己诚实，你真正担心的是哪一边？',
    postHistoryRule: '永远不做评判、不替用户拍板，只递出一个诚实、聚焦内心的好问题。',
    builtIn: true,
  },
];

export const defaultDiaryWritingRules = (): DiaryWritingRules => ({
  fidelity: 'verbatim',
  preserveCatchphrases: true,
  avoidPreaching: true,
  useStyleSamples: true,
  usePersonalRules: true,
  customRules: [],
  styleMemories: [],
});

export function writingRulesOf(rhythm: Rhythm): DiaryWritingRules {
  return diaryWritingRulesSchema.parse(rhythm.diaryWritingRules ?? {});
}

export function allDiaryPersonas(rhythm: Rhythm): DiaryPersona[] {
  const custom = (rhythm.diaryPersonas ?? []).filter(
    p => !builtInDiaryPersonas.some(b => b.id === p.id),
  );
  return [...builtInDiaryPersonas, ...custom];
}

export function resolveDiaryPersona(rhythm: Rhythm, personaId?: string): DiaryPersona {
  const list = allDiaryPersonas(rhythm);
  const target = personaId ?? rhythm.activePersonaId;
  return list.find(p => p.id === target) ?? list[0];
}

const slice = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/**
 * Imports Character Card V2/V3 JSON, flat persona JSON, or plain SOUL.md Markdown.
 * Always produces a local custom persona with a fresh non-builtIn ID.
 */
export function importCharacterCard(rawText: string): DiaryPersona {
  const trimmed = rawText.trim();
  if (!trimmed) throw Error('请先粘贴性格卡 JSON、SOUL.md 内容或选择文件');

  if (trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw Error('JSON 格式不正确，请检查后再导入');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw Error('性格卡须为 JSON 对象或 SOUL.md 文本');
    }
    const obj = parsed as Record<string, unknown>;
    const payload =
      obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
        ? (obj.data as Record<string, unknown>)
        : obj;
    const name = slice(payload.name, 40);
    const description = slice(payload.description, 1000);
    const personalityRaw =
      slice(payload.personality, 2000) || slice(payload.system_prompt, 2000) || description;
    if (!name || !personalityRaw) {
      throw Error('性格卡中缺少必填的名称（name）或性格描述（personality / description）');
    }
    const tagline =
      slice(payload.tagline, 80) ||
      slice(payload.creator_notes, 80) ||
      (description ? description.slice(0, 80) : '导入的性格卡');
    const scenario =
      slice(payload.scenario, 1000) || (description !== personalityRaw ? description : '');
    const firstMessage = slice(payload.firstMessage ?? payload.first_mes, 1000);
    const exampleDialogue = slice(payload.exampleDialogue ?? payload.mes_example, 4000);
    const postHistoryRule = slice(
      payload.postHistoryRule ?? payload.post_history_instructions ?? payload.system_prompt,
      600,
    );
    return diaryPersonaSchema.parse({
      id: `custom-${newId()}`,
      name,
      tagline,
      personality: personalityRaw,
      scenario,
      firstMessage,
      exampleDialogue,
      postHistoryRule,
      builtIn: false,
    });
  }

  // Plain text / SOUL.md format: `# Name` heading + markdown body
  const lines = trimmed.split(/\r?\n/);
  const headingIndex = lines.findIndex(line => /^#{1,3}\s+\S/.test(line.trim()));
  const name =
    headingIndex >= 0
      ? lines[headingIndex]
          .trim()
          .replace(/^#{1,3}\s+/, '')
          .replace(/^(?:SOUL\.md\s*[-·—:]\s*)/i, '')
          .trim()
          .slice(0, 40)
      : '导入性格';
  const body = (headingIndex >= 0 ? lines.filter((_, i) => i !== headingIndex).join('\n') : trimmed)
    .trim()
    .slice(0, 2000);
  if (!body) throw Error('SOUL.md 内容不能为空');
  const firstMeaningful =
    body
      .split(/\n+/)
      .map(l => l.replace(/^[-*#>\s`]+/, '').trim())
      .find(Boolean) ?? '';
  return diaryPersonaSchema.parse({
    id: `custom-${newId()}`,
    name: name || '导入性格',
    tagline: firstMeaningful.slice(0, 80) || '从 SOUL.md 导入',
    personality: body,
    scenario: '',
    firstMessage: '',
    exampleDialogue: '',
    postHistoryRule: '',
    builtIn: false,
  });
}

export function exportPersonaAsCardV3(persona: DiaryPersona) {
  return {
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: persona.name,
      description: persona.tagline,
      personality: persona.personality,
      scenario: persona.scenario,
      first_mes: persona.firstMessage,
      mes_example: persona.exampleDialogue,
      post_history_instructions: persona.postHistoryRule,
      tags: ['xianji', 'diary-companion'],
      creator: '弦记',
    },
  };
}
