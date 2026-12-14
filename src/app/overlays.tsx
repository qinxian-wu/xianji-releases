import {
  BookOpen,
  CalendarDays,
  ChevronRight,
  Dumbbell,
  Lightbulb,
  Leaf,
  NotebookPen,
  ListTodo,
  Wallet,
} from 'lucide-react';
import type { Database, Event, RecordKind, RecordValue } from '../domain/domain';
import { kindModule } from '../domain/modules';
import { useApp } from './AppContext';
import { useNavigation } from './NavigationContext';
import type { Tab } from './NavigationContext';
import { tabLabels } from './NavigationContext';
import { Sheet } from '../ui/Sheet';
import { RecordForm } from '../features/records/RecordForm';
import { kindLabels } from '../features/records/kinds';
import { useRecordCommands } from '../features/records/useRecordCommands';
import type { EventDraft } from '../features/calendar/availability';
import { timetableDestination } from '../features/calendar/timetable';
import { EventPhoneActions } from '../features/calendar/EventPhoneActions';
import { navIcons } from './navItems';
import { useState } from 'react';

export function QuickAddSheet() {
  const { modules } = useApp();
  const nav = useNavigation();
  const commands = useRecordCommands();
  const records = [
    { kind: 'task', icon: ListTodo, text: '要做的事，先放进清单' },
    { kind: 'event', icon: CalendarDays, text: '给一段时间安排好去处' },
    { kind: 'transaction', icon: Wallet, text: '记录一笔收入或支出' },
  ] as const;
  const pages = [
    { tab: 'fitness', icon: Dumbbell, title: '健身', text: '记录训练、查找运动' },
    { tab: 'tutoring', icon: BookOpen, title: '家教辅导', text: '建立档案、排课或记录收款' },
  ] as const;
  const go = (tab: Tab) => {
    nav.setTab(tab);
    nav.close();
  };
  return (
    <Sheet title="记下新的一件事" close={nav.close}>
      <div className="quick-options">
        {records
          .filter(item => modules[kindModule(item.kind)!])
          .map(item => (
            <button key={item.kind} onClick={() => commands.openRecord(item.kind)}>
              <span>
                <item.icon size={22} />
              </span>
              <div>
                <strong>{kindLabels[item.kind]}</strong>
                <small>{item.text}</small>
              </div>
              <ChevronRight size={18} />
            </button>
          ))}
        {pages
          .filter(item => modules[item.tab])
          .map(item => (
            <button key={item.tab} onClick={() => go(item.tab)}>
              <span>
                <item.icon size={22} />
              </span>
              <div>
                <strong>{item.title}</strong>
                <small>{item.text}</small>
              </div>
              <ChevronRight size={18} />
            </button>
          ))}
        {modules.rhythm && (
          <button
            onClick={() => {
              nav.setRhythmSection('week');
              go('rhythm');
            }}
          >
            <span>
              <Leaf size={22} />
            </span>
            <div>
              <strong>生活节律</strong>
              <small>安排一天的节奏</small>
            </div>
            <ChevronRight size={18} />
          </button>
        )}
        {modules.diary && (
          <button
            onClick={() => {
              nav.setDiarySection('diary');
              go('diary');
            }}
          >
            <span>
              <NotebookPen size={22} />
            </span>
            <div>
              <strong>日记与随手记</strong>
              <small>记下此刻，或从碎片写成日记</small>
            </div>
            <ChevronRight size={18} />
          </button>
        )}
        {modules.diary && (
          <button
            onClick={() => {
              nav.setDiarySection('ideas');
              nav.setDiaryQuickLaunch('idea');
              nav.setTab('diary');
              nav.close();
            }}
          >
            <span>
              <Lightbulb size={22} />
            </span>
            <div>
              <strong>记一个灵感 / Idea</strong>
              <small>突然冒出想法，和 AI 聊聊存进灵感盒</small>
            </div>
            <ChevronRight size={18} />
          </button>
        )}
      </div>
    </Sheet>
  );
}

export function RecordEditorSheet({
  kind,
  record,
  prefill,
}: {
  kind: RecordKind;
  record?: RecordValue;
  prefill?: EventDraft;
}) {
  const { db, modules, today, busy, demo, notify } = useApp();
  const nav = useNavigation();
  const commands = useRecordCommands();
  const [confirmDelete, setConfirmDelete] = useState(false);
  async function remove() {
    if (!record) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      await commands.remove(kind, record.id, `已删除${kindLabels[kind]}`);
      nav.close();
    } catch (e) {
      notify(e instanceof Error ? e.message : '删除未完成，请重试');
    }
  }
  return (
    <Sheet
      protectChanges
      saving={busy}
      title={`${record ? '编辑' : '添加'}${kindLabels[kind]}`}
      close={nav.close}
    >
      <RecordForm
        taskLinkEnabled={modules.tasks}
        key={`${kind}-${record?.id || 'new'}`}
        kind={kind}
        record={record}
        db={db}
        prefill={prefill}
        defaultDay={
          nav.tab === 'calendar' && kind === 'event'
            ? nav.calendar.day
            : kind === 'transaction' && nav.tab === 'ledger' && nav.ledger.period === 'day'
              ? nav.ledger.day
              : today
        }
        busy={busy}
        onSave={async (input, repeat) => {
          await commands.saveForm(kind, input, record, repeat);
          if (kind === 'event' && nav.tab === 'calendar' && nav.calendar.mode === 'week') {
            nav.setCalendar(
              timetableDestination(input as Event, nav.calendar.day, nav.calendar.category),
            );
          } else if (prefill) {
            nav.setTab('calendar', {
              day: (input as Event).start.slice(0, 10),
              category: '',
              mode: 'list',
            });
          }
        }}
      />
      {record && kind === 'event' && 'start' in record && (
        <EventPhoneActions key={record.id} event={record} disabled={busy || demo} />
      )}
      {record && (
        <button className="delete-button" disabled={busy} onClick={() => void remove()}>
          {confirmDelete ? '确认删除？再次点击删除' : '删除这条记录'}
        </button>
      )}
    </Sheet>
  );
}

export function MoreSheet({ tabs }: { tabs: Tab[] }) {
  const nav = useNavigation();
  return (
    <Sheet title="更多功能" close={nav.close} className="more-sheet">
      <div className="quick-options">
        {tabs.map(tab => {
          const Icon = navIcons[tab];
          return (
            <button
              key={tab}
              aria-current={nav.tab === tab ? 'page' : undefined}
              onClick={() => {
                nav.setTab(tab);
                nav.close();
              }}
            >
              <span>
                <Icon size={22} />
              </span>
              <div>
                <strong>{tabLabels[tab]}</strong>
              </div>
              <ChevronRight size={18} />
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

export function ImportSheet({ data }: { data: Database }) {
  const app = useApp();
  const nav = useNavigation();
  return (
    <Sheet title="恢复备份" close={nav.close}>
      <div className="import-content">
        <p>
          将用备份中的记录替换这台设备的全部现有记录。旧备份没有的新模块会恢复为空，请先核对数量。
        </p>
        <div className="import-counts">
          <span>{data.tasks.length} 项任务</span>
          <span>{data.events.length} 项日程</span>
          <span>{data.transactions.length} 笔收支</span>
          <span>{data.tutoring.projects.length} 份辅导档案</span>
          <span>{data.tutoring.sessions.length} 项辅导</span>
          <span>{data.tutoring.payments.length} 笔辅导收款</span>
          <span>{data.workouts.length} 次训练</span>
          <span>{data.exerciseCatalog.length} 个个人运动项目</span>
          <span>{data.diaries?.length ?? 0} 篇日记（含关联对话）</span>
          <span>{data.rhythm?.days.length ?? 0} 天自定义节律</span>
          <span>{data.rhythm?.anchors.length ?? 0} 张醒目纸条</span>
        </div>
        <p className="field-hint">建议先导出当前数据；恢复后可在设置的操作记录里撤销这次恢复。</p>
        <button
          className="primary-button"
          disabled={app.busy}
          onClick={() =>
            void app
              .mutate(async () => {
                await app.commit(data, '已恢复备份');
                app.emit({ type: 'reset-conversation' });
                nav.close();
              })
              .catch(() => app.notify('恢复失败，现有记录未修改'))
          }
        >
          用此备份恢复
        </button>
      </div>
    </Sheet>
  );
}
