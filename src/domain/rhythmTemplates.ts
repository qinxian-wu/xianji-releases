import type { Rhythm, RhythmBlock, RhythmKind } from './rhythmSchema';

export const kindLabels = { quiet: '纯静音日', light: '轻课日', earning: '主力赚钱日' };
export const categoryLabels = {
  anchor: '冥想 / 锚点',
  work: '授课 / 备课 / 复盘',
  restore: '健身 / 拍照 / 回血',
  daily: '吃饭 / 午休 / 日常',
};
export const defaultWeek: RhythmKind[] = [
  'earning',
  'quiet',
  'light',
  'quiet',
  'light',
  'light',
  'earning',
];

export function templateBlocks(kind: RhythmKind, date: string): RhythmBlock[] {
  const weekday = new Date(`${date}T12:00`).getDay();
  const blocks: [string, string, string, RhythmBlock['category'], string][] =
    kind === 'quiet'
      ? [
          [
            '08:00',
            '08:30',
            '起床 + 晨间冥想（15min）',
            'anchor',
            '看一眼醒目纸条，定下今天平稳的基调',
          ],
          [
            '09:00',
            '12:00',
            weekday === 1 ? '集中深度备课（3 小时）' : '完全自由放空 / 整理独居小屋',
            weekday === 1 ? 'work' : 'daily',
            weekday === 1
              ? '把本周需要新备的讲义一次搞定，其余日子轻松复用'
              : '睡个安稳懒觉，不接课、不社交、彻底断电回血',
          ],
          [
            '12:00',
            '14:30',
            '好好吃午饭 + 午休 40 分钟',
            'daily',
            '自己做顿简单热饭，吃得踏实又省钱',
          ],
          ['14:30', '16:30', '健身 1 小时 + 洗澡休整', 'restore', '把脑力疲惫转化成舒服的体力消耗'],
          [
            '17:00',
            '18:45',
            '傍晚出门散步 · 手机随手拍光影',
            'restore',
            '带着手机慢走，专注看云、风和街角',
          ],
          [
            '19:00',
            '21:30',
            '绝对禁止工作：看书 / 电影 / 挑 1 张今日照片',
            'daily',
            '守住纯静音日边界，不回非紧急消息',
          ],
          [
            '22:30',
            '23:15',
            '晚间冥想（15min）+ 准备入睡',
            'anchor',
            '合上手机，让大脑安静进入睡眠',
          ],
        ]
      : kind === 'light'
        ? [
            ['08:00', '08:30', '起床 + 晨间冥想（15min）', 'anchor', '看一眼醒目纸条，稳住节奏'],
            [
              '09:30',
              '11:30',
              '梳理当晚讲义（1–1.5 小时）',
              'work',
              '尽量复用已有模板，避免过度备课拉低时薪',
            ],
            ['12:00', '14:30', '午饭 + 午休养神', 'daily', '为晚上的高浓度交互存好精力'],
            [
              '14:30',
              '17:00',
              '自由独处 / 备选轻度健身',
              'restore',
              '不强迫自己时刻高产，允许留白',
            ],
            [
              '17:00',
              '18:45',
              '傍晚回血档：散步拍街景 + 提前吃晚饭',
              'restore',
              '课前先让情绪松弛下来',
            ],
            [
              '19:00',
              '21:00',
              '晚间家教授课（2 小时）',
              'work',
              '下课简单反馈后礼貌收尾，不陷入冗长闲聊',
            ],
            [
              '21:10',
              '22:20',
              '课后去兴奋化：冲澡 + 轻音乐拉伸',
              'restore',
              '从社交输出状态平滑切回独处状态',
            ],
            ['22:30', '23:15', '晚间冥想（15min）+ 准备入睡', 'anchor', '今天已经做得很好了'],
          ]
        : [
            [
              '08:00',
              '08:30',
              '起床 + 晨间冥想（15min）+ 扎实早饭',
              'anchor',
              '主力赚钱日，先给身体加满油',
            ],
            [
              '09:30',
              '11:30',
              '上午家教授课（2 小时）',
              'work',
              '专注输出，讲完顺手在看板点一下 +2h',
            ],
            [
              '12:00',
              '14:30',
              '午饭 + 强制午休（至少 1 小时）',
              'daily',
              '切忌连轴转，中午必须把脑子关机休息',
            ],
            [
              '14:30',
              '16:30',
              weekday === 0 ? '下午家教授课（1–2 小时，上完提前收工）' : '下午家教授课（2 小时）',
              'work',
              '本周核心现金流集中在这两天搞定',
            ],
            [
              '17:00',
              '18:45',
              '结束高强度社交 · 出门吹风拍日落',
              'restore',
              '用自然风景把一整天的社交疲惫洗掉',
            ],
            [
              '19:30',
              '21:00',
              weekday === 0
                ? '20 分钟周复盘（收支 + 下周排课）+ 放松'
                : '彻底停工放空，奖励自己一个轻松夜晚',
              weekday === 0 ? 'work' : 'daily',
              weekday === 0 ? '确认现金流进度，给下周留好 2 天静音日' : '今晚不再想备课和赚钱的事',
            ],
            ['22:30', '23:15', '晚间冥想（15min）+ 准备入睡', 'anchor', '安心入睡，辛苦了'],
          ];
  return blocks.map(([start, end, title, category, hint], i) => ({
    id: `${date}-${kind}-${i}`,
    start,
    end,
    title,
    category,
    hint,
    done: false,
  }));
}

/** Editable product presets; no imported user records or private memory. */
export function defaultRhythm(): Rhythm {
  return {
    id: 'rhythm',
    version: 1,
    anchors: [
      {
        id: 'anchor-finance',
        text: '先把财务止血口堵住：收支稳定、留出结余，比什么都更能治焦虑。',
        color: 'yellow',
        enabled: true,
      },
      {
        id: 'anchor-time',
        text: '学会放弃与取舍：每周授课 10–12 小时即可，死守两天纯静音日。',
        color: 'sage',
        enabled: true,
      },
      {
        id: 'anchor-photo',
        text: '不买相机、不混圈子，用好手里的手机，安静留意身边的光影。',
        color: 'peach',
        enabled: true,
      },
    ],
    popup: 'daily',
    lastPopupDay: '',
    budget: {
      rent: 190000,
      utilities: 25000,
      food: 170000,
      shopping: 45000,
      hourlyRate: 12000,
      safety: 550000,
      prepRatio: 2,
    },
    entries: [],
    monthResets: [],
    weekResets: [],
    days: [],
    checks: [],
    careItems: [
      { id: 'care-morning', title: '晨间冥想（15 分钟）', hint: '先让思绪落回呼吸，再开始今天' },
      { id: 'care-evening', title: '晚间冥想（15 分钟）', hint: '把今天的琐碎和焦虑温和放下' },
      {
        id: 'care-move',
        title: '身体舒展 / 健身',
        hint: '哪怕只跑 20 分钟或徒手拉伸，也是给神经排压',
      },
      {
        id: 'care-photo',
        title: '手机随手拍身边的风景',
        hint: '不求大片、不买设备，只安静留意一束光',
      },
      {
        id: 'care-sleep',
        title: '远离高刺激刷屏，温和入睡',
        hint: '没全做到也没关系，明天继续照顾好自己',
      },
    ],
    avoidItems: [
      '不看相机参数评测，压住买新摄影设备的冲动',
      '不为了凑数乱接跨度太大的零散家教（拒绝过度备课）',
      '不把健身、冥想和手机拍照变成新的 KPI 考核',
      '下课后不陷入消耗情绪的无效闲聊',
    ].map((title, i) => ({ id: `avoid-${i}`, title, hint: '' })),
    meditation: { minutes: 15, keepAwake: true, vibrate: false, session: null, completedIds: [] },
    diaryPrivacy: true,
    autoSummary: false,
  };
}
