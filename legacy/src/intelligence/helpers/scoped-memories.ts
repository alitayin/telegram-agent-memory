import { Memory } from '../../core/types';
import type { MemoryStore } from '../../storage/MemoryStore';

export async function getScopedMemories(
  metadataStore: MemoryStore,
  userId?: string,
  sessionId?: string
): Promise<Memory[]> {
  if (userId && sessionId) {
    return await metadataStore.findByUserAndGroup(userId, sessionId);
  }

  if (userId) {
    return await metadataStore.findByUser(userId);
  }

  const storeWithGetAll = metadataStore as MemoryStore & {
    getAll?: () => Promise<Memory[]>;
  };

  if (typeof storeWithGetAll.getAll === 'function') {
    return await storeWithGetAll.getAll();
  }

  return await metadataStore.findByUser('default');
}
