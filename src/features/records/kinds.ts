import type { RecordKind } from '../../domain/domain';

export const kindLabels: Record<RecordKind, string> = {
  task: '任务',
  event: '日程',
  transaction: '账目',
};

/** Labels for assistant receipts across every module. */
export const receiptLabels: Record<string, string> = {
  ...kindLabels,
  tutoring_project: '辅导档案',
  tutoring_session: '辅导事项',
  tutoring_payment: '收款',
  tutoring_source: '接单来源',
  exercise: '运动目录',
  workout: '训练记录',
  focus_session: '专注记录',
  focus_category: '专注分类',
  focus_template: '专注模板',
};
