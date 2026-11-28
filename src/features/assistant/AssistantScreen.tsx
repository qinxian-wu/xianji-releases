import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, MessageCircle, Send, Square } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { moduleLabels } from '../../domain/modules';
import { deletionLabels } from '../../domain/deletion';
import { modelLabel } from '../../assistant/providers';
import { Screen } from '../../ui/Screen';
import { Sheet } from '../../ui/Sheet';
import { receiptLabels } from '../records/kinds';
import { IssueReportsSettings } from '../settings/IssueReportsSettings';
import { useAssistantSession } from './AssistantSession';
import type { ChatEntry } from './AssistantSession';
import { AssistantProductivity, DraftCard, ReviewCard } from './AssistantProductivity';
import { AttachmentList, AttachmentPicker } from './ChatAttachments';
import { ChatOperations } from './ChatOperations';
import { ConversationPicker } from './ConversationPicker';
import { MessageBody } from './MessageBody';
import { PhoneActionCard } from './PhoneActionCard';
import { UsageDetails } from './UsageDetails';
import './assistant.css';

export function AssistantScreen() {
  const app = useApp();
  const { db, modules, activeModules, busy, demo, aiConfig, apiKey } = app;
  const nav = useNavigation();
  const session = useAssistantSession();
  const [picker, setPicker] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const { messages, chatMode } = session;
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, session.progress]);
  // Grow the composer with its content, up to about six lines.
  useEffect(() => {
    const node = input.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight, 160)}px`;
    node.style.overflowY = node.scrollHeight > 160 ? 'auto' : 'hidden';
  }, [session.draft]);

  const examples =
    chatMode === 'chat'
      ? ['帮我梳理一下今天的工作思路', '弦记里如何记录课时和收款？', '日程与任务有什么区别？']
      : [
          ...(modules.ledger ? ['今天午餐花了 28 元，帮我记一下'] : []),
          ...(modules.tasks ? ['把明天的工作任务列出来'] : []),
          ...(modules.calendar ? ['查询明天的日程安排'] : []),
          ...(modules.tutoring ? ['列出我的辅导档案和待收款'] : []),
        ];
  const locked = busy || session.running || session.attachmentBusy;

  return (
    <Screen
      title="助手"
      close={nav.close}
      className="chat-sheet"
      saving={session.attachmentBusy}
      scrollBody={false}
      actions={
        <>
          <button className="text-button" disabled={locked} onClick={() => setPicker(true)}>
            历史对话
          </button>
          <button
            className="text-button"
            disabled={locked}
            onClick={() => void session.startNewChat()}
          >
            新对话
          </button>
        </>
      }
    >
      <div className="chat-subheader">
        <span className="chat-model">
          <i className={apiKey && !demo ? 'online-dot' : ''} />
          {demo
            ? '示例模式 · 请退出示例后连接'
            : apiKey
              ? `${modelLabel(aiConfig.provider, aiConfig.model)} · 联网使用`
              : '填写 API Key 后开始'}
        </span>
        <div className="chat-mode-panel">
          <label className="mode-switch">
            <input
              type="checkbox"
              checked={chatMode === 'operate'}
              disabled={busy || session.running}
              onChange={e => void session.changeChatMode(e.target.checked ? 'operate' : 'chat')}
            />
            <span>允许执行操作</span>
          </label>
        </div>
      </div>
      <p className="chat-mode-note">
        {chatMode === 'operate'
          ? '新增、修改和完成会直接执行；删除需你再确认。'
          : '仅聊天：不会查询或修改记录。'}
      </p>
      {session.modeError && (
        <p className="chat-banner error-text" role="alert">
          {session.modeError}
        </p>
      )}
      {session.historyError && (
        <div className="chat-history-error chat-banner" role="alert">
          本次对话尚未保存：{session.historyError}
          <button type="button" className="text-button" onClick={session.retryHistorySave}>
            重试保存
          </button>
        </div>
      )}
      <div className="issue-save-error chat-banner" role="alert" hidden={!session.issueError}>
        {session.issueError}
        {session.pendingIssueCount > 0 && (
          <button
            type="button"
            className="text-button"
            disabled={session.issueBusy || busy}
            onClick={() => void session.retryIssues()}
          >
            重试保存问题记录
          </button>
        )}
      </div>

      <div className="chat-messages">
        {!messages.length && (
          <div className="chat-welcome">
            <div className="assistant-avatar large">
              <MessageCircle size={26} />
            </div>
            <h3>{chatMode === 'chat' ? '今天想聊些什么？' : '有什么需要我记下？'}</h3>
            <p>
              {chatMode === 'chat'
                ? '可以讨论工作、学习，或询问弦记如何使用。'
                : `已开启：${activeModules.map(id => moduleLabels[id]).join('、') || '暂无模块'}。说说要处理的事，我会分好类。`}
            </p>
            <div className="prompt-examples">
              {examples.map(text => (
                <button key={text} onClick={() => session.setDraft(text)}>
                  {text}
                  <ArrowRight size={14} />
                </button>
              ))}
            </div>
            {!apiKey && (
              <button className="black-button" onClick={() => nav.open({ type: 'settings' })}>
                连接助手 <ArrowRight size={16} />
              </button>
            )}
          </div>
        )}
        {messages.map((message, index) => (
          <Message key={message.id} message={message} index={index} />
        ))}
        {session.progress && (
          <div className="chat-progress" role="status">
            <span className="loading-dot" />
            {session.progress}
          </div>
        )}
        <div ref={end} />
      </div>

      <AssistantProductivity
        db={db}
        modules={modules}
        disabled={busy || session.running || demo}
        onReport={session.addReview}
        onDraft={() => session.setComposeTask('draft')}
        onTemplate={text => {
          session.setComposeTask('message');
          session.setDraft(text);
        }}
      />
      {session.composeTask === 'draft' && (
        <div className="composer-purpose">
          <span>整理资料 · 先出草稿，不直接执行</span>
          <button
            type="button"
            className="text-button"
            disabled={busy || session.running}
            onClick={() => session.setComposeTask('message')}
          >
            返回对话
          </button>
        </div>
      )}
      <AttachmentList
        items={session.attachments}
        remove={id =>
          session.replaceAttachments(session.attachments.filter(item => item.id !== id))
        }
        disabled={locked}
      />
      {session.attachmentBusy && (
        <p className="attachment-status" role="status">
          正在读取附件，请稍候…
        </p>
      )}
      {session.attachmentError && (
        <p className="attachment-status error-text" role="alert">
          {session.attachmentError}
        </p>
      )}
      <form
        className="chat-composer"
        onSubmit={e => {
          e.preventDefault();
          void session.send();
        }}
      >
        <AttachmentPicker
          items={session.attachments}
          onChange={session.setAttachments}
          config={aiConfig}
          disabled={locked || demo}
          onBusy={session.setAttachmentBusy}
          onError={session.setAttachmentError}
        />
        <textarea
          ref={input}
          aria-label="对助手说"
          value={session.draft}
          onChange={e => session.setDraft(e.target.value)}
          placeholder={
            session.composeTask === 'draft'
              ? '粘贴需要整理的通知或聊天内容…'
              : chatMode === 'chat'
                ? '问个问题，或者聊聊想法…'
                : '说说你的安排…'
          }
          maxLength={4000}
          rows={1}
          disabled={busy || session.running}
        />
        {session.running ? (
          <button
            type="button"
            className="composer-stop"
            aria-label="停止回复"
            onClick={session.stop}
          >
            <Square size={16} fill="currentColor" />
          </button>
        ) : (
          <button
            type="submit"
            aria-label="发送给助手"
            disabled={locked || (!session.draft.trim() && !session.attachments.length) || demo}
          >
            <Send size={19} />
          </button>
        )}
      </form>

      {picker && (
        <ConversationPicker
          currentId={session.sessionId}
          close={() => setPicker(false)}
          onNew={() => {
            void session.startNewChat();
            setPicker(false);
          }}
          onDeleted={id => {
            if (id === session.sessionId) session.newConversation();
          }}
          onSelect={async id => {
            await session.resumeChat(id);
            setPicker(false);
          }}
        />
      )}
      {session.issuesOpen && (
        <Sheet title="问题记录" close={() => session.setIssuesOpen(false)}>
          <div className="settings-content">
            <IssueReportsSettings disabled={busy || session.running} apiKey={apiKey} open />
          </div>
        </Sheet>
      )}
    </Screen>
  );
}

function Message({ message, index }: { message: ChatEntry; index: number }) {
  const app = useApp();
  const { db, modules, busy, demo } = app;
  const session = useAssistantSession();
  const { chatMode } = session;
  const deletion = message.deletionRequest;
  return (
    <div className={`chat-entry ${message.role}`}>
      {message.role !== 'user' && (
        <span className="chat-speaker">
          {message.role === 'error' ? '未完成' : message.mode === 'chat' ? '助手 · 仅聊天' : '助手'}
        </span>
      )}
      <div className="chat-bubble">
        <MessageBody entry={message} />
      </div>
      {message.attachments && <AttachmentList items={message.attachments} />}
      {message.phoneActions?.map(action => (
        <PhoneActionCard
          key={action.id}
          action={action}
          disabled={
            busy ||
            session.running ||
            demo ||
            chatMode !== 'operate' ||
            (action.payload.kind === 'calendar' && !modules.calendar)
          }
          open={() => session.launchPhoneAction(message.id, action.id)}
        />
      ))}
      {message.review && (
        <ReviewCard
          report={message.review}
          disabled={busy || session.running}
          interpret={report => void session.interpretReview(report)}
        />
      )}
      {message.draftPlan && (
        <DraftCard
          plan={message.draftPlan}
          db={db}
          modules={modules}
          disabled={busy || session.running || demo}
          executionEnabled={chatMode === 'operate'}
          update={rows => session.updateDraftPlan(message.id, rows)}
          apply={(rows, allow) => session.applySavedDraft(message.id, rows, allow)}
        />
      )}
      {deletion && (
        <div className={`deletion-card ${deletion.status}`}>
          <strong>
            {deletion.status === 'pending'
              ? '请确认要删除的记录'
              : deletion.status === 'confirmed'
                ? '已确认删除'
                : '删除已取消或失效'}
          </strong>
          {deletion.items.map(item => (
            <p key={`${item.kind}:${item.id}`}>
              {deletionLabels[item.kind]} · {item.title}
            </p>
          ))}
          {deletion.status === 'pending' && (
            <>
              <small>确认前不会删除。也可以单独回复“确认删除”；回复“可以”不会执行删除。</small>
              <div>
                <button
                  type="button"
                  disabled={busy || session.running}
                  onClick={() => void session.resolveDeletion(message.id, false)}
                >
                  取消删除
                </button>
                <button
                  type="button"
                  disabled={busy || session.running || chatMode !== 'operate'}
                  onClick={() => void session.resolveDeletion(message.id, true)}
                >
                  确认删除这 {deletion.items.length} 项
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {!!message.receipts?.length && (
        // One result card: what was saved, and (one tap away) undo for a single item.
        <div className="result-card">
          <div className="receipts">
            <strong>
              <Check size={14} />
              已保存 {message.receipts.length} 项操作
            </strong>
            {message.receipts.map((r, i) => (
              <span key={i}>
                {r.operation === 'create' ? '添加' : r.operation === 'delete' ? '删除' : '修改'}
                {receiptLabels[r.kind]} · {r.category} · {r.title}
              </span>
            ))}
          </div>
          {!!message.operationIds?.length && (
            <details className="chat-undo">
              <summary>撤销其中一项</summary>
              <ChatOperations
                ids={message.operationIds}
                operations={db.operationHistory}
                disabled={busy || demo || chatMode !== 'operate'}
                revert={id => app.undoOperation(id, 'chat')}
                heading={false}
              />
            </details>
          )}
        </div>
      )}
      {!message.receipts?.length && !!message.operationIds?.length && (
        <ChatOperations
          ids={message.operationIds}
          operations={db.operationHistory}
          disabled={busy || demo || chatMode !== 'operate'}
          revert={id => app.undoOperation(id, 'chat')}
        />
      )}
      {message.role !== 'user' && (
        <div className="chat-entry-footer">
          {message.charges && <UsageDetails calls={message.charges} />}
          <button
            type="button"
            className="text-button issue-report-action"
            disabled={busy || session.issueBusy}
            onClick={() => void session.reportMessage(message)}
          >
            {session.issueIds.has(message.id) ? '已记录问题 · 查看' : '记录问题'}
          </button>
          {message.role === 'error' &&
            session.messages.slice(0, index).some(entry => entry.role === 'user') && (
              <button
                type="button"
                className="text-button retry-instruction"
                disabled={busy || session.running || session.attachmentBusy}
                onClick={() => session.editFailed(index)}
              >
                重新编辑这条指令
              </button>
            )}
        </div>
      )}
    </div>
  );
}
