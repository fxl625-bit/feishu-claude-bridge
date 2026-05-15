import { randomUUID } from 'node:crypto';
import { readJsonFile, writeJsonFile } from './utils/fs.js';

export interface SessionRecord {
  sessionId: string;
  chatId: string;
  createdAt: string;
  updatedAt: string;
}

interface SessionStoreState {
  sessions: SessionRecord[];
}

const EMPTY_STATE: SessionStoreState = { sessions: [] };

export interface SessionRecordWithNew {
  session: SessionRecord;
  isNew: boolean;
}

export interface SessionStore {
  getOrCreate(chatId: string): Promise<SessionRecordWithNew>;
  get(chatId: string): Promise<SessionRecord | undefined>;
  list(): Promise<SessionRecord[]>;
}

export function createSessionStore(options: { dataFile: string }): SessionStore {
  return {
    async getOrCreate(chatId) {
      const state = await loadState(options.dataFile);
      const existing = state.sessions.find((s) => s.chatId === chatId);
      if (existing) {
        existing.updatedAt = new Date().toISOString();
        await saveState(options.dataFile, state);
        return { session: existing, isNew: false };
      }

      const record: SessionRecord = {
        sessionId: randomUUID(),
        chatId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      state.sessions.push(record);
      await saveState(options.dataFile, state);
      return { session: record, isNew: true };
    },

    async get(chatId) {
      const state = await loadState(options.dataFile);
      return state.sessions.find((s) => s.chatId === chatId);
    },

    async list() {
      const state = await loadState(options.dataFile);
      return state.sessions
        .slice()
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    },
  };
}

async function loadState(dataFile: string): Promise<SessionStoreState> {
  const state = await readJsonFile<SessionStoreState>(dataFile, EMPTY_STATE);
  return { sessions: [...state.sessions] };
}

async function saveState(dataFile: string, state: SessionStoreState): Promise<void> {
  await writeJsonFile(dataFile, state);
}
