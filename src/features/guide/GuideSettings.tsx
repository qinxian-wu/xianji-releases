import { guideChapters } from './appGuide';
import { useRef, useState } from 'react';
import {
  Dumbbell,
  Timer,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  ListTodo,
  NotebookPen,
  MessageCircle,
  Plus,
  Paperclip,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import { Sheet } from '../../ui/Sheet';
import './guide.css';

const chapterIcons = {
  start: BookOpen,
  tasks: ListTodo,
  calendar: CalendarDays,
  ledger: Wallet,
  tutoring: BookOpen,
  fitness: Dumbbell,
  journal: NotebookPen,
  assistant: MessageCircle,
  data: ShieldCheck,
  settings: SlidersHorizontal,
};
const chapters = guideChapters.map(chapter => ({ ...chapter, icon: chapterIcons[chapter.id] }));

function Illustration({ id }: { id: (typeof chapters)[number]['id'] }) {
  if (id === 'start')
    return (
      <div className="guide-mini-grid">
        {[
          [ListTodo, '任务', '完成一件小事'],
          [CalendarDays, '日程', '留出自己的时间'],
          [Wallet, '记账', '每一笔心里有数'],
          [BookOpen, '辅导', '认真做好每份委托'],
        ].map(([Icon, title, sub]) => {
          const Symbol = Icon as typeof ListTodo;
          return (
            <div key={String(title)}>
              <Symbol size={23} />
              <strong>{String(title)}</strong>
              <small>{String(sub)}</small>
            </div>
          );
        })}
      </div>
    );
  if (id === 'journal')
    return (
      <div className="guide-mini-list">
        <small>碎片回顾 · 已选 2 条</small>
        <div>
          <Check size={20} />
          <span>
            桥下的水面像一条绸带<small>昨天 · 17:40</small>
          </span>
        </div>
        <div>
          <Check size={20} />
          <span>
            把票根夹进书里<small>今天 · 09:20</small>
          </span>
        </div>
        <p>按时间整理成篇 · 保留原文</p>
      </div>
    );
  if (id === 'fitness')
    return (
      <div className="guide-mini-list">
        <small>今日训练 · 已完成</small>
        <div>
          <Dumbbell size={21} />
          <span>
            哑铃卧推<small>3 组 × 10 次 · 12 kg</small>
          </span>
        </div>
        <div>
          <Timer size={21} />
          <span>
            慢跑<small>25 分钟 · 3 公里</small>
          </span>
        </div>
        <p>训练记录 / 运动库 / 类型分布</p>
      </div>
    );
  if (id === 'tasks')
    return (
      <div className="guide-mini-list">
        <small>今天 · 3 件事</small>
        <div>
          <i />
          <span>
            整理本周计划<small>工作 · 今天</small>
          </span>
          <b>待办</b>
        </div>
        <div>
          <i />
          <span>
            读一章书<small>学习 · 随时处理</small>
          </span>
        </div>
        <div className="guide-finished">
          <Check size={20} />
          <span>
            出门散步<small>生活 · 已完成</small>
          </span>
          <CheckCheck size={19} />
        </div>
      </div>
    );
  if (id === 'calendar')
    return (
      <div className="guide-mini-calendar">
        {['本周', '下周'].map((label, week) => (
          <div key={label}>
            <small className="guide-week-label">{label}</small>
            <div className="guide-week">
              {['一', '二', '三', '四', '五', '六', '日'].map((d, i) => (
                <span key={d} className={week === 1 && i === 2 ? 'chosen' : ''}>
                  {d}
                  <b>{12 + week * 7 + i}</b>
                </span>
              ))}
            </div>
          </div>
        ))}
        <div className="guide-time-block">
          <small>
            09:00
            <br />
            10:00
          </small>
          <span>
            <b>整理资料</b>
            <small>给重要的事留一段时间</small>
          </span>
        </div>
        <div className="guide-time-block muted">
          <small>
            16:00
            <br />
            17:00
          </small>
          <span>
            <b>运动与放松</b>
            <small>也记得照顾自己</small>
          </span>
        </div>
      </div>
    );
  if (id === 'ledger')
    return (
      <div className="guide-mini-chart">
        <div className="guide-donut">
          <span>
            <small>本月支出</small>
            <b>¥1,000</b>
          </span>
        </div>
        <div>
          <span>
            <i />
            餐饮<b>60%</b>
          </span>
          <span>
            <i />
            交通<b>25%</b>
          </span>
          <span>
            <i />
            购物<b>15%</b>
          </span>
        </div>
      </div>
    );
  if (id === 'tutoring')
    return (
      <div className="guide-mini-tutor">
        <span className="guide-mini-tag">保研辅导 · 档案</span>
        <h4>把每次进展留下来</h4>
        <div>
          <span>
            实际课时
            <b>
              2.5<small> 小时</small>
            </b>
          </span>
          <span>
            应收<b>¥500</b>
          </span>
        </div>
        <p>
          <Check size={16} /> 已到账 ¥300 <span>待收 ¥200</span>
        </p>
      </div>
    );
  if (id === 'assistant')
    return (
      <div className="guide-mini-chat">
        <div>记一笔午餐 28 元，餐饮分类。</div>
        <div>
          <MessageCircle size={17} />
          <span>
            午餐已记录，计入今天的支出。
            <small>
              <CheckCheck size={14} /> 应用核对：已保存 1 项
            </small>
          </span>
        </div>
        <p>
          <Paperclip size={14} /> 课表.pdf{' '}
          <span>
            输入框右侧 <Plus size={14} /> 添加附件
          </span>
        </p>
        <p>需要删除时：清单 → 确认 → 执行</p>
      </div>
    );
  if (id === 'data')
    return (
      <div className="guide-mini-data">
        <ShieldCheck size={38} />
        <h4>让每次记录都有来处</h4>
        <div>
          <span>本机记录</span>
          <ArrowRight size={18} />
          <span>业务备份</span>
        </div>
        <p>
          单笔撤销 <b>≠</b> 整库恢复
        </p>
      </div>
    );
  return (
    <div className="guide-mini-settings">
      <div>
        <span>外观</span>
        <b>浅色 / 深色 / 系统</b>
      </div>
      <div>
        <span>功能模块</span>
        <i />
      </div>
      <div>
        <span>问题记录</span>
        <b>保存 · 导出</b>
      </div>
      <div>
        <span>关于我们</span>
        <b>
          联系琴弦 <ChevronRight size={13} />
        </b>
      </div>
    </div>
  );
}

export function GuideSettings() {
  const [open, setOpen] = useState(false),
    [index, setIndex] = useState(0);
  const content = useRef<HTMLDivElement>(null);
  const chapter = chapters[index];
  function select(value: number) {
    setIndex(value);
    requestAnimationFrame(() =>
      content.current?.scrollIntoView({ block: 'start', behavior: 'instant' }),
    );
  }
  return (
    <>
      <button
        type="button"
        className="guide-entry"
        onClick={() => {
          setIndex(0);
          setOpen(true);
        }}
      >
        <span className="guide-entry-icon">
          <BookOpen size={24} />
        </span>
        <span>
          <strong>新手引导与功能介绍</strong>
          <small>图文认识弦记，随时回来看看</small>
        </span>
        <ArrowRight size={19} />
      </button>
      {open && (
        <Sheet title="认识弦记" className="guide-sheet" close={() => setOpen(false)}>
          <div className="guide-body">
            <nav className="guide-chapters" aria-label="引导章节">
              {chapters.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={i === index ? 'step' : undefined}
                  onClick={() => select(i)}
                >
                  <item.icon size={15} />
                  {item.name}
                </button>
              ))}
            </nav>
            <div ref={content} className="guide-content" data-guide-chapter={chapter.id}>
              <p className="guide-kicker">{chapter.kicker}</p>
              <h2>{chapter.title}</h2>
              <p className="guide-description">{chapter.description}</p>
              <figure className="guide-illustration">
                <div aria-hidden="true">
                  <Illustration id={chapter.id} />
                </div>
                <figcaption>功能示意 · 示例数据</figcaption>
              </figure>
              <ol className="guide-steps">
                {chapter.steps.map(([title, body], i) => (
                  <li key={title}>
                    <span>{i + 1}</span>
                    <div>
                      <h3>{title}</h3>
                      <p>{body}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <aside className="guide-tip">
                <CircleHelp size={17} />
                <p>{chapter.tip}</p>
              </aside>
            </div>
            <footer className="guide-footer">
              <button type="button" disabled={index === 0} onClick={() => select(index - 1)}>
                <ArrowLeft size={16} />
                上一篇
              </button>
              <span aria-live="polite">
                {index + 1} / {chapters.length}
              </span>
              <button
                type="button"
                className="guide-next"
                onClick={() => (index === chapters.length - 1 ? setOpen(false) : select(index + 1))}
              >
                {index === chapters.length - 1 ? '开始使用' : '下一篇'}
                <ArrowRight size={16} />
              </button>
            </footer>
          </div>
        </Sheet>
      )}
    </>
  );
}
