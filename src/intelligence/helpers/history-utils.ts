import type { ChangeRecord } from '../HistoryTracker';
import type { ChangeHistory } from '../types';

export function toChangeHistory(record: ChangeRecord): ChangeHistory {
  return {
    id: record.id,
    memoryId: record.memoryId,
    action: mapHistoryAction(record.action),
    oldValue: record.before?.content ?? '',
    newValue: record.after?.content ?? '',
    reason: record.reason,
    timestamp: record.timestamp,
    metadata: record.metadata,
  };
}

function mapHistoryAction(action: ChangeRecord['action']): ChangeHistory['action'] {
  switch (action) {
    case 'CREATE':
    case 'UPDATE':
    case 'CONFLICT_RESOLVED':
      return 'REPLACE';
    case 'MERGE':
    case 'DEDUP_MERGED':
      return 'MERGE';
    case 'DELETE':
      return 'KEEP_OLD';
    default:
      return 'KEEP_BOTH';
  }
}
