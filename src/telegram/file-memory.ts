import fs from 'node:fs/promises';
import path from 'node:path';
import type { StoredLocalIndex } from './local-index';

export interface StoredMemoryFact {
  id: string;
  kind: 'profile' | 'daily';
  scope: 'user' | 'group';
  userId?: string;
  groupId: string;
  content: string;
  summary: string;
  category: string;
  tags: string[];
  importance: number;
  confidence: number;
  sourceText: string;
  createdAt: string;
  updatedAt: string;
  path: string;
}

export interface StoredProfile {
  scope?: 'user' | 'group';
  actor: {
    userId: string;
    groupId: string;
    username?: string;
  };
  updatedAt: string;
  facts: StoredMemoryFact[];
}

export interface StoredDailyLog {
  date: string;
  actor: {
    userId: string;
    groupId: string;
    username?: string;
  };
  updatedAt: string;
  entries: StoredMemoryFact[];
}

function toPosixRelative(rootDir: string, absolutePath: string): string {
  return path.relative(rootDir, absolutePath).replace(/\\/g, '/');
}

async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return fallback;
    }
    throw error;
  }
}

async function writeTextFile(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

function escapeMarkdown(value: string): string {
  return value.replace(/\r\n/g, '\n').trim();
}

function renderProfileMarkdown(profile: StoredProfile): string {
  const lines: string[] = [
    '# Member Profile',
    '',
    `- scope: ${profile.scope ?? 'group'}`,
    `- userId: ${profile.actor.userId}`,
    `- groupId: ${profile.actor.groupId}`,
  ];

  if (profile.actor.username) {
    lines.push(`- username: ${profile.actor.username}`);
  }

  lines.push(`- updatedAt: ${profile.updatedAt}`, '');

  if (profile.facts.length === 0) {
    lines.push('No long-term memory yet.', '');
    return `${lines.join('\n')}\n`;
  }

  for (const fact of profile.facts) {
    lines.push(`## ${escapeMarkdown(fact.summary)}`);
    lines.push(`- id: ${fact.id}`);
    lines.push(`- kind: ${fact.kind}`);
    lines.push(`- category: ${fact.category}`);
    lines.push(`- importance: ${fact.importance}`);
    lines.push(`- confidence: ${fact.confidence}`);
    if (fact.tags.length > 0) {
      lines.push(`- tags: ${fact.tags.join(', ')}`);
    }
    lines.push(`- updatedAt: ${fact.updatedAt}`);
    lines.push('');
    lines.push(escapeMarkdown(fact.content));
    lines.push('');
  }

  return `${lines.join('\n')}\n`;
}

function renderDailyMarkdown(daily: StoredDailyLog): string {
  const lines: string[] = [
    `# Daily Memory ${daily.date}`,
    '',
    `- userId: ${daily.actor.userId}`,
    `- groupId: ${daily.actor.groupId}`,
  ];

  if (daily.actor.username) {
    lines.push(`- username: ${daily.actor.username}`);
  }

  lines.push(`- updatedAt: ${daily.updatedAt}`, '');

  if (daily.entries.length === 0) {
    lines.push('No daily memory yet.', '');
    return `${lines.join('\n')}\n`;
  }

  for (const entry of daily.entries) {
    lines.push(`## ${escapeMarkdown(entry.summary)}`);
    lines.push(`- id: ${entry.id}`);
    lines.push(`- category: ${entry.category}`);
    lines.push(`- importance: ${entry.importance}`);
    lines.push(`- confidence: ${entry.confidence}`);
    if (entry.tags.length > 0) {
      lines.push(`- tags: ${entry.tags.join(', ')}`);
    }
    lines.push(`- createdAt: ${entry.createdAt}`);
    lines.push('');
    lines.push(escapeMarkdown(entry.content));
    lines.push('');
  }

  return `${lines.join('\n')}\n`;
}

function compareByUpdatedAt(a: StoredMemoryFact, b: StoredMemoryFact): number {
  return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
}

export class TelegramFileMemoryStore {
  constructor(private readonly rootDir: string) {}

  getRootDir(): string {
    return this.rootDir;
  }

  async ensureReady(): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
  }

  private memberDir(groupId: string, userId: string): string {
    return path.join(this.rootDir, 'groups', groupId, 'members', userId);
  }

  private userDir(userId: string): string {
    return path.join(this.rootDir, 'users', userId);
  }

  private profileJsonPath(groupId: string, userId: string): string {
    return path.join(this.memberDir(groupId, userId), 'PROFILE.json');
  }

  private profileMarkdownPath(groupId: string, userId: string): string {
    return path.join(this.memberDir(groupId, userId), 'PROFILE.md');
  }

  private sharedProfileJsonPath(userId: string): string {
    return path.join(this.userDir(userId), 'PROFILE.json');
  }

  private sharedProfileMarkdownPath(userId: string): string {
    return path.join(this.userDir(userId), 'PROFILE.md');
  }

  private dailyJsonPath(groupId: string, userId: string, dateKey: string): string {
    return path.join(this.memberDir(groupId, userId), 'memory', `${dateKey}.json`);
  }

  private dailyMarkdownPath(groupId: string, userId: string, dateKey: string): string {
    return path.join(this.memberDir(groupId, userId), 'memory', `${dateKey}.md`);
  }

  private localIndexPath(groupId: string, userId: string): string {
    return path.join(this.memberDir(groupId, userId), 'INDEX.json');
  }

  async readProfile(groupId: string, userId: string): Promise<StoredProfile> {
    return readJsonFile<StoredProfile>(this.profileJsonPath(groupId, userId), {
      scope: 'group',
      actor: { userId, groupId },
      updatedAt: new Date(0).toISOString(),
      facts: [],
    });
  }

  async readSharedProfile(userId: string, groupId: string): Promise<StoredProfile> {
    return readJsonFile<StoredProfile>(this.sharedProfileJsonPath(userId), {
      scope: 'user',
      actor: { userId, groupId },
      updatedAt: new Date(0).toISOString(),
      facts: [],
    });
  }

  async listGroupProfilesForUser(userId: string): Promise<StoredProfile[]> {
    const groupsDir = path.join(this.rootDir, 'groups');
    try {
      const entries = await fs.readdir(groupsDir, { withFileTypes: true, encoding: 'utf8' });
      const profiles: StoredProfile[] = [];

      for (const entry of entries) {
        if (!entry.isDirectory()) {
          continue;
        }

        const profilePath = this.profileJsonPath(entry.name, userId);
        try {
          const raw = await fs.readFile(profilePath, 'utf8');
          profiles.push(JSON.parse(raw) as StoredProfile);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code === 'ENOENT') {
            continue;
          }
          throw error;
        }
      }

      return profiles;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  async writeProfile(profile: StoredProfile): Promise<void> {
    const nextProfile: StoredProfile = {
      ...profile,
      scope: 'group',
    };
    const filePath = this.profileJsonPath(profile.actor.groupId, profile.actor.userId);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, `${JSON.stringify(nextProfile, null, 2)}\n`, 'utf8');
    await writeTextFile(
      this.profileMarkdownPath(profile.actor.groupId, profile.actor.userId),
      renderProfileMarkdown(nextProfile),
    );
  }

  async writeSharedProfile(profile: StoredProfile): Promise<void> {
    const sharedPath = this.toRelativePath(this.sharedProfileMarkdownPath(profile.actor.userId));
    const nextProfile: StoredProfile = {
      ...profile,
      scope: 'user',
      facts: profile.facts.map((fact) => ({
        ...fact,
        path: sharedPath,
      })),
    };
    const filePath = this.sharedProfileJsonPath(profile.actor.userId);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, `${JSON.stringify(nextProfile, null, 2)}\n`, 'utf8');
    await writeTextFile(
      this.sharedProfileMarkdownPath(profile.actor.userId),
      renderProfileMarkdown(nextProfile),
    );
  }

  async readDailyLog(groupId: string, userId: string, dateKey: string): Promise<StoredDailyLog> {
    return readJsonFile<StoredDailyLog>(this.dailyJsonPath(groupId, userId, dateKey), {
      date: dateKey,
      actor: { userId, groupId },
      updatedAt: new Date(0).toISOString(),
      entries: [],
    });
  }

  async writeDailyLog(daily: StoredDailyLog): Promise<void> {
    const filePath = this.dailyJsonPath(daily.actor.groupId, daily.actor.userId, daily.date);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, `${JSON.stringify(daily, null, 2)}\n`, 'utf8');
    await writeTextFile(
      this.dailyMarkdownPath(daily.actor.groupId, daily.actor.userId, daily.date),
      renderDailyMarkdown(daily),
    );
  }

  async readLocalIndex(groupId: string, userId: string): Promise<StoredLocalIndex> {
    return readJsonFile<StoredLocalIndex>(this.localIndexPath(groupId, userId), {
      version: 1,
      model: '',
      updatedAt: new Date(0).toISOString(),
      entries: [],
    });
  }

  async writeLocalIndex(groupId: string, userId: string, index: StoredLocalIndex): Promise<void> {
    const filePath = this.localIndexPath(groupId, userId);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  }

  async listRecentDailyLogs(
    groupId: string,
    userId: string,
    limit: number,
  ): Promise<StoredDailyLog[]> {
    const memoryDir = path.join(this.memberDir(groupId, userId), 'memory');
    try {
      const entries = await fs.readdir(memoryDir, { withFileTypes: true, encoding: 'utf8' });
      const jsonFiles = entries
        .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
        .map((entry) => entry.name)
        .sort()
        .reverse()
        .slice(0, limit);
      return Promise.all(
        jsonFiles.map((name) =>
          readJsonFile<StoredDailyLog>(path.join(memoryDir, name), {
            date: name.replace(/\.json$/, ''),
            actor: { userId, groupId },
            updatedAt: new Date(0).toISOString(),
            entries: [],
          }),
        ),
      );
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  async getFactById(memoryId: string): Promise<StoredMemoryFact | null> {
    const search = async (dir: string): Promise<StoredMemoryFact | null> => {
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true, encoding: 'utf8' });
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            const nested = await search(fullPath);
            if (nested) {
              return nested;
            }
            continue;
          }
          if (!entry.isFile() || !entry.name.endsWith('.json')) {
            continue;
          }
          const payload = await readJsonFile<{
            facts?: StoredMemoryFact[];
            entries?: StoredMemoryFact[];
          }>(fullPath, {});
          const fact =
            payload.facts?.find((item) => item.id === memoryId) ??
            payload.entries?.find((item) => item.id === memoryId);
          if (fact) {
            return fact;
          }
        }
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'ENOENT') {
          return null;
        }
        throw error;
      }

      return null;
    };

    for (const searchRoot of [
      path.join(this.rootDir, 'users'),
      path.join(this.rootDir, 'groups'),
    ]) {
      const fact = await search(searchRoot);
      if (fact) {
        return fact;
      }
    }

    return null;
  }

  async getUserStats(
    groupId: string,
    userId: string,
  ): Promise<{
    profileFacts: number;
    dailyFacts: number;
    totalFacts: number;
    lastUpdatedAt?: string;
  }> {
    const profile = await this.readProfile(groupId, userId);
    const dailies = await this.listRecentDailyLogs(groupId, userId, 3650);
    const dailyFacts = dailies.reduce((sum, daily) => sum + daily.entries.length, 0);
    const timestamps = [profile.updatedAt, ...dailies.map((daily) => daily.updatedAt)].filter(
      (value) => value && value !== new Date(0).toISOString(),
    );
    timestamps.sort();

    return {
      profileFacts: profile.facts.length,
      dailyFacts,
      totalFacts: profile.facts.length + dailyFacts,
      lastUpdatedAt: timestamps.at(-1),
    };
  }

  toRelativePath(absolutePath: string): string {
    return toPosixRelative(this.rootDir, absolutePath);
  }

  sortFactsByUpdatedAt(facts: StoredMemoryFact[]): StoredMemoryFact[] {
    return [...facts].sort(compareByUpdatedAt);
  }
}
