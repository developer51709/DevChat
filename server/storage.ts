import { randomBytes, randomUUID } from "crypto";
import { getDatabase, type DatabaseAdapter, type Document } from "./database";
import type {
  BotApplication,
  BotToken,
  Channel,
  ChannelWithCreator,
  DirectMessage,
  DirectMessageWithUsers,
  InsertBotApplication,
  InsertBotToken,
  InsertChannel,
  InsertDirectMessage,
  InsertMessage,
  InsertModerationLog,
  InsertReport,
  InsertUser,
  Message,
  MessageWithUser,
  ModerationLog,
  ModerationLogWithUser,
  Report,
  ReportWithDetails,
  User,
} from "@shared/schema";

/**
 * Application storage.
 *
 * All data goes through the database module (`server/database`), so the
 * backend can be JSON files today and PostgreSQL, SQLite or MongoDB later.
 * Joins and cascades are done here, because the adapter is a simple document
 * store.
 */

const COLLECTIONS = {
  users: "users",
  channels: "channels",
  messages: "messages",
  directMessages: "direct_messages",
  reports: "reports",
  moderationLogs: "moderation_logs",
  botApplications: "bot_applications",
  botTokens: "bot_tokens",
} as const;

export interface IStorage {
  // Auth token methods
  createAuthToken(userId: string): string;
  getUserByToken(token: string): Promise<User | undefined>;
  deleteAuthToken(token: string): void;

  // Setup methods
  hasAdminUser(): Promise<boolean>;
  createAdminUser(user: InsertUser): Promise<User>;

  // User methods
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  getAllUsers(): Promise<User[]>;

  // Channel methods
  getChannels(): Promise<ChannelWithCreator[]>;
  getChannel(id: string): Promise<ChannelWithCreator | undefined>;
  createChannel(channel: InsertChannel, userId: string): Promise<Channel>;
  updateChannel(id: string, data: Partial<InsertChannel>): Promise<Channel>;
  deleteChannel(id: string): Promise<void>;

  // Message methods
  getMessagesByChannel(channelId: string): Promise<MessageWithUser[]>;
  createMessage(message: InsertMessage, userId: string): Promise<Message>;
  updateMessage(id: string, content: string): Promise<Message>;
  deleteMessage(id: string): Promise<void>;
  getMessage(id: string): Promise<Message | undefined>;
  updateMessageReactions(id: string, reactions: string): Promise<Message>;

  // Profile methods
  updateUser(id: string, data: Partial<User>): Promise<User>;
  deleteUser(id: string): Promise<void>;

  // Direct Message methods
  getDirectMessages(userId1: string, userId2: string): Promise<DirectMessageWithUsers[]>;
  getDirectMessage(id: string): Promise<DirectMessage | undefined>;
  createDirectMessage(dm: InsertDirectMessage, senderId: string): Promise<DirectMessage>;
  updateDirectMessage(id: string, content: string): Promise<DirectMessage>;
  deleteDirectMessage(id: string): Promise<void>;
  updateDirectMessageReactions(id: string, reactions: string): Promise<DirectMessage>;
  getRecentConversations(userId: string): Promise<User[]>;

  // Report methods
  getReports(): Promise<ReportWithDetails[]>;
  createReport(report: InsertReport, reporterId: string): Promise<Report>;
  updateReportStatus(id: string, status: string): Promise<void>;

  // Moderation methods
  banUser(id: string, adminId: string, reason?: string): Promise<void>;
  timeoutUser(id: string, until: Date, adminId: string, reason?: string): Promise<void>;
  getModerationLogs(): Promise<ModerationLogWithUser[]>;
  createModerationLog(log: InsertModerationLog): Promise<ModerationLog>;

  // Bot Application methods
  getBotApplicationsByOwner(ownerId: string): Promise<BotApplication[]>;
  getBotApplication(id: string): Promise<BotApplication | undefined>;
  createBotApplication(data: InsertBotApplication, ownerId: string): Promise<BotApplication>;
  updateBotApplication(id: string, data: Partial<InsertBotApplication>): Promise<BotApplication>;
  deleteBotApplication(id: string): Promise<void>;

  // Bot Token methods
  getBotTokens(botId: string): Promise<BotToken[]>;
  createBotToken(botId: string, name: string): Promise<BotToken>;
  deleteBotToken(id: string): Promise<void>;
  getBotByToken(token: string): Promise<BotApplication | undefined>;
}

const authTokens = new Map<string, { userId: string; expiresAt: Date }>();

const USER_DATES = ["createdAt", "timeoutUntil"];
const DATE_FIELDS = ["createdAt"];

/** Turn stored ISO strings back into Date objects. */
function hydrate<T>(document: Document, dateFields: string[] = DATE_FIELDS): T {
  const result: Record<string, unknown> = { ...document };
  for (const field of dateFields) {
    const value = result[field];
    if (value instanceof Date) continue;
    if (typeof value === "string" && value.length > 0) {
      result[field] = new Date(value);
    } else if (value === undefined) {
      result[field] = null;
    }
  }
  return result as T;
}

function hydrateAll<T>(documents: Document[], dateFields: string[] = DATE_FIELDS): T[] {
  return documents.map((document) => hydrate<T>(document, dateFields));
}

function byUsername(id: string, users: Map<string, User>) {
  const user = users.get(id);
  return {
    id,
    username: user?.username ?? "Unknown",
    displayName: user?.displayName ?? null,
    role: user?.role ?? ("user" as const),
    avatarUrl: user?.avatarUrl ?? null,
  };
}

export class DatabaseStorage implements IStorage {
  private async database(): Promise<DatabaseAdapter> {
    return getDatabase();
  }

  private async usersById(): Promise<Map<string, User>> {
    const database = await this.database();
    const users = await database.list(COLLECTIONS.users);
    return new Map(
      hydrateAll<User>(users, USER_DATES).map((user) => [user.id, user]),
    );
  }

  // ─── Auth tokens (kept in memory) ────────────────────────────────────

  createAuthToken(userId: string): string {
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
    authTokens.set(token, { userId, expiresAt });
    return token;
  }

  async getUserByToken(token: string): Promise<User | undefined> {
    const tokenData = authTokens.get(token);
    if (!tokenData) return undefined;
    if (new Date() > tokenData.expiresAt) {
      authTokens.delete(token);
      return undefined;
    }
    return this.getUser(tokenData.userId);
  }

  deleteAuthToken(token: string): void {
    authTokens.delete(token);
  }

  // ─── Users ───────────────────────────────────────────────────────────

  async hasAdminUser(): Promise<boolean> {
    const database = await this.database();
    const count = await database.count(
      COLLECTIONS.users,
      (document) => document.role === "admin",
    );
    return count > 0;
  }

  async createAdminUser(insertUser: InsertUser): Promise<User> {
    return this.createUser(insertUser, "admin");
  }

  async getUser(id: string): Promise<User | undefined> {
    const database = await this.database();
    const user = await database.get(COLLECTIONS.users, id);
    return user ? hydrate<User>(user, USER_DATES) : undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const database = await this.database();
    const [user] = await database.list(COLLECTIONS.users, {
      filter: (document) => document.username === username,
      limit: 1,
    });
    return user ? hydrate<User>(user, USER_DATES) : undefined;
  }

  async createUser(insertUser: InsertUser, role: User["role"] = "user"): Promise<User> {
    const database = await this.database();
    const user = await database.insert(COLLECTIONS.users, {
      username: insertUser.username,
      password: insertUser.password,
      displayName: null,
      role,
      bio: null,
      avatarUrl: null,
      isBanned: false,
      timeoutUntil: null,
      createdAt: new Date().toISOString(),
    });
    return hydrate<User>(user, USER_DATES);
  }

  async getAllUsers(): Promise<User[]> {
    const database = await this.database();
    const users = await database.list(COLLECTIONS.users, { sortBy: "createdAt" });
    return hydrateAll<User>(users, USER_DATES);
  }

  async updateUser(id: string, data: Partial<User>): Promise<User> {
    const database = await this.database();
    const user = await database.update(COLLECTIONS.users, id, data);
    if (!user) throw new Error("User not found");
    return hydrate<User>(user, USER_DATES);
  }

  async deleteUser(id: string): Promise<void> {
    const database = await this.database();

    // Remove the user's channels and their messages, as a cascade would.
    const channels = await database.list(COLLECTIONS.channels, {
      filter: (document) => document.createdBy === id,
    });
    for (const channel of channels) {
      await this.deleteChannel(channel.id);
    }

    // Remove the user's messages and clear reports that point at them.
    const messages = await database.list(COLLECTIONS.messages, {
      filter: (document) => document.userId === id,
    });
    for (const message of messages) {
      await this.deleteMessage(message.id);
    }

    // Remove direct messages in both directions.
    const directMessages = await database.list(COLLECTIONS.directMessages, {
      filter: (document) =>
        document.senderId === id || document.receiverId === id,
    });
    for (const message of directMessages) {
      await database.delete(COLLECTIONS.directMessages, message.id);
    }

    // Remove bot applications and their tokens.
    const bots = await database.list(COLLECTIONS.botApplications, {
      filter: (document) => document.ownerId === id,
    });
    for (const bot of bots) {
      await this.deleteBotApplication(bot.id);
    }

    // Reports keep their history. Only the target link is cleared; the
    // reporterId stays so old reports still show who filed them.
    const reports = await database.list(COLLECTIONS.reports, {
      filter: (document) => document.targetUserId === id,
    });
    for (const report of reports) {
      await database.update(COLLECTIONS.reports, report.id, {
        targetUserId: null,
      });
    }

    await database.delete(COLLECTIONS.users, id);
  }

  // ─── Channels ────────────────────────────────────────────────────────

  async getChannels(): Promise<ChannelWithCreator[]> {
    const database = await this.database();
    const [channels, users] = await Promise.all([
      database.list(COLLECTIONS.channels, { sortBy: "createdAt" }),
      this.usersById(),
    ]);

    return hydrateAll<Channel>(channels).map((channel) => ({
      ...channel,
      creator: {
        id: channel.createdBy,
        username: users.get(channel.createdBy)?.username ?? "Unknown",
      },
    }));
  }

  async getChannel(id: string): Promise<ChannelWithCreator | undefined> {
    const database = await this.database();
    const channel = await database.get(COLLECTIONS.channels, id);
    if (!channel) return undefined;

    const creator = await this.getUser(String(channel.createdBy));
    const hydrated = hydrate<Channel>(channel);
    return {
      ...hydrated,
      creator: {
        id: hydrated.createdBy,
        username: creator?.username ?? "Unknown",
      },
    };
  }

  async createChannel(insertChannel: InsertChannel, userId: string): Promise<Channel> {
    const database = await this.database();
    const channel = await database.insert(COLLECTIONS.channels, {
      name: insertChannel.name,
      description: insertChannel.description ?? null,
      createdBy: userId,
      createdAt: new Date().toISOString(),
    });
    return hydrate<Channel>(channel);
  }

  async updateChannel(id: string, data: Partial<InsertChannel>): Promise<Channel> {
    const database = await this.database();
    const channel = await database.update(COLLECTIONS.channels, id, data);
    if (!channel) throw new Error("Channel not found");
    return hydrate<Channel>(channel);
  }

  async deleteChannel(id: string): Promise<void> {
    const database = await this.database();

    const messages = await database.list(COLLECTIONS.messages, {
      filter: (document) => document.channelId === id,
    });
    for (const message of messages) {
      await this.deleteMessage(message.id);
    }

    await database.delete(COLLECTIONS.channels, id);
  }

  // ─── Channel messages ────────────────────────────────────────────────

  async getMessagesByChannel(channelId: string): Promise<MessageWithUser[]> {
    const database = await this.database();
    const [messages, users] = await Promise.all([
      database.list(COLLECTIONS.messages, {
        filter: (document) => document.channelId === channelId,
        sortBy: "createdAt",
      }),
      this.usersById(),
    ]);

    return hydrateAll<Message>(messages).map((message) => ({
      ...message,
      user: byUsername(message.userId, users),
    }));
  }

  async createMessage(insertMessage: InsertMessage, userId: string): Promise<Message> {
    const database = await this.database();
    const message = await database.insert(COLLECTIONS.messages, {
      content: insertMessage.content,
      channelId: insertMessage.channelId,
      userId,
      attachments: insertMessage.attachments ?? null,
      reactions: insertMessage.reactions ?? "[]",
      createdAt: new Date().toISOString(),
    });
    return hydrate<Message>(message);
  }

  async getMessage(id: string): Promise<Message | undefined> {
    const database = await this.database();
    const message = await database.get(COLLECTIONS.messages, id);
    return message ? hydrate<Message>(message) : undefined;
  }

  async updateMessage(id: string, content: string): Promise<Message> {
    const database = await this.database();
    const message = await database.update(COLLECTIONS.messages, id, { content });
    if (!message) throw new Error("Message not found");
    return hydrate<Message>(message);
  }

  async updateMessageReactions(id: string, reactions: string): Promise<Message> {
    const database = await this.database();
    const message = await database.update(COLLECTIONS.messages, id, { reactions });
    if (!message) throw new Error("Message not found");
    return hydrate<Message>(message);
  }

  async deleteMessage(id: string): Promise<void> {
    const database = await this.database();

    // Reports that point at this message keep their history, without the link.
    const reports = await database.list(COLLECTIONS.reports, {
      filter: (document) => document.targetMessageId === id,
    });
    for (const report of reports) {
      await database.update(COLLECTIONS.reports, report.id, {
        targetMessageId: null,
      });
    }

    await database.delete(COLLECTIONS.messages, id);
  }

  // ─── Direct messages ─────────────────────────────────────────────────

  async getDirectMessages(
    userId1: string,
    userId2: string,
  ): Promise<DirectMessageWithUsers[]> {
    const database = await this.database();
    const [messages, users] = await Promise.all([
      database.list(COLLECTIONS.directMessages, {
        filter: (document) =>
          (document.senderId === userId1 && document.receiverId === userId2) ||
          (document.senderId === userId2 && document.receiverId === userId1),
        sortBy: "createdAt",
      }),
      this.usersById(),
    ]);

    return hydrateAll<DirectMessage>(messages).map((message) => ({
      ...message,
      sender: byUsername(message.senderId, users),
      receiver: byUsername(message.receiverId, users),
    }));
  }

  async createDirectMessage(
    insertDm: InsertDirectMessage,
    senderId: string,
  ): Promise<DirectMessage> {
    const database = await this.database();
    const message = await database.insert(COLLECTIONS.directMessages, {
      content: insertDm.content,
      senderId,
      receiverId: insertDm.receiverId,
      attachments: insertDm.attachments ?? null,
      reactions: "[]",
      createdAt: new Date().toISOString(),
    });
    return hydrate<DirectMessage>(message);
  }

  async getDirectMessage(id: string): Promise<DirectMessage | undefined> {
    const database = await this.database();
    const message = await database.get(COLLECTIONS.directMessages, id);
    return message ? hydrate<DirectMessage>(message) : undefined;
  }

  async updateDirectMessage(id: string, content: string): Promise<DirectMessage> {
    const database = await this.database();
    const message = await database.update(COLLECTIONS.directMessages, id, { content });
    if (!message) throw new Error("Direct message not found");
    return hydrate<DirectMessage>(message);
  }

  async updateDirectMessageReactions(
    id: string,
    reactions: string,
  ): Promise<DirectMessage> {
    const database = await this.database();
    const message = await database.update(COLLECTIONS.directMessages, id, { reactions });
    if (!message) throw new Error("Direct message not found");
    return hydrate<DirectMessage>(message);
  }

  async deleteDirectMessage(id: string): Promise<void> {
    const database = await this.database();
    await database.delete(COLLECTIONS.directMessages, id);
  }

  async getRecentConversations(userId: string): Promise<User[]> {
    const database = await this.database();
    const messages = await database.list(COLLECTIONS.directMessages, {
      filter: (document) =>
        document.senderId === userId || document.receiverId === userId,
    });

    const partnerIds = new Set(
      messages.map((message) =>
        message.senderId === userId
          ? String(message.receiverId)
          : String(message.senderId),
      ),
    );
    if (partnerIds.size === 0) return [];

    const users = await database.list(COLLECTIONS.users, {
      filter: (document) => partnerIds.has(document.id),
    });
    return hydrateAll<User>(users, USER_DATES);
  }

  // ─── Reports ─────────────────────────────────────────────────────────

  async getReports(): Promise<ReportWithDetails[]> {
    const database = await this.database();
    const [reports, users] = await Promise.all([
      database.list(COLLECTIONS.reports, { sortBy: "createdAt", sortDirection: "desc" }),
      this.usersById(),
    ]);

    const result: ReportWithDetails[] = [];
    for (const stored of hydrateAll<Report>(reports)) {
      const reporter = users.get(stored.reporterId);
      const targetUser = stored.targetUserId
        ? users.get(stored.targetUserId)
        : undefined;

      let targetMessage: ReportWithDetails["targetMessage"];
      if (stored.targetMessageId) {
        const message = await this.getMessage(stored.targetMessageId);
        if (message) {
          const author = users.get(message.userId);
          targetMessage = {
            ...message,
            user: {
              username: author?.username ?? "Unknown",
              displayName: author?.displayName ?? null,
            },
          };
        }
      }

      result.push({
        ...stored,
        reporter: {
          username: reporter?.username ?? "Unknown",
          displayName: reporter?.displayName ?? null,
        },
        ...(targetUser
          ? {
              targetUser: {
                username: targetUser.username,
                displayName: targetUser.displayName,
              },
            }
          : {}),
        ...(targetMessage ? { targetMessage } : {}),
      });
    }

    return result;
  }

  async createReport(report: InsertReport, reporterId: string): Promise<Report> {
    const database = await this.database();
    const created = await database.insert(COLLECTIONS.reports, {
      reporterId,
      targetUserId: report.targetUserId ?? null,
      targetMessageId: report.targetMessageId ?? null,
      reason: report.reason,
      status: "pending",
      createdAt: new Date().toISOString(),
    });
    return hydrate<Report>(created);
  }

  async updateReportStatus(id: string, status: string): Promise<void> {
    const database = await this.database();
    await database.update(COLLECTIONS.reports, id, { status });
  }

  // ─── Moderation ──────────────────────────────────────────────────────

  async banUser(id: string, adminId: string, reason?: string): Promise<void> {
    await this.updateUser(id, { isBanned: true });
    await this.createModerationLog({
      action: "ban_user",
      targetId: id,
      reason: reason || "No reason provided",
      adminId,
    });
  }

  async timeoutUser(
    id: string,
    until: Date,
    adminId: string,
    reason?: string,
  ): Promise<void> {
    await this.updateUser(id, { timeoutUntil: until });
    await this.createModerationLog({
      action: "timeout_user",
      targetId: id,
      reason: reason || `Timeout until ${until.toISOString()}`,
      adminId,
    });
  }

  async getModerationLogs(): Promise<ModerationLogWithUser[]> {
    const database = await this.database();
    const [logs, users] = await Promise.all([
      database.list(COLLECTIONS.moderationLogs, {
        sortBy: "createdAt",
        sortDirection: "desc",
      }),
      this.usersById(),
    ]);

    return hydrateAll<ModerationLog>(logs).map((log) => {
      const admin = users.get(log.adminId);
      return {
        ...log,
        admin: {
          username: admin?.username ?? "Unknown",
          displayName: admin?.displayName ?? null,
        },
      };
    });
  }

  async createModerationLog(log: InsertModerationLog): Promise<ModerationLog> {
    const database = await this.database();
    const created = await database.insert(COLLECTIONS.moderationLogs, {
      action: log.action,
      targetId: log.targetId,
      reason: log.reason ?? null,
      adminId: log.adminId,
      createdAt: new Date().toISOString(),
    });
    return hydrate<ModerationLog>(created);
  }

  // ─── Bot applications ────────────────────────────────────────────────

  async getBotApplicationsByOwner(ownerId: string): Promise<BotApplication[]> {
    const database = await this.database();
    const bots = await database.list(COLLECTIONS.botApplications, {
      filter: (document) => document.ownerId === ownerId,
      sortBy: "createdAt",
      sortDirection: "desc",
    });
    return hydrateAll<BotApplication>(bots);
  }

  async getBotApplication(id: string): Promise<BotApplication | undefined> {
    const database = await this.database();
    const bot = await database.get(COLLECTIONS.botApplications, id);
    return bot ? hydrate<BotApplication>(bot) : undefined;
  }

  async createBotApplication(
    data: InsertBotApplication,
    ownerId: string,
  ): Promise<BotApplication> {
    const database = await this.database();
    const bot = await database.insert(COLLECTIONS.botApplications, {
      name: data.name,
      description: data.description ?? null,
      ownerId,
      clientId: randomUUID(),
      avatarUrl: data.avatarUrl ?? null,
      permissions: data.permissions ?? "[]",
      isActive: data.isActive ?? true,
      createdAt: new Date().toISOString(),
    });
    return hydrate<BotApplication>(bot);
  }

  async updateBotApplication(
    id: string,
    data: Partial<InsertBotApplication>,
  ): Promise<BotApplication> {
    const database = await this.database();
    const bot = await database.update(COLLECTIONS.botApplications, id, data);
    if (!bot) throw new Error("Bot application not found");
    return hydrate<BotApplication>(bot);
  }

  async deleteBotApplication(id: string): Promise<void> {
    const database = await this.database();
    const tokens = await database.list(COLLECTIONS.botTokens, {
      filter: (document) => document.botId === id,
    });
    for (const token of tokens) {
      await database.delete(COLLECTIONS.botTokens, token.id);
    }
    await database.delete(COLLECTIONS.botApplications, id);
  }

  // ─── Bot tokens ──────────────────────────────────────────────────────

  async getBotTokens(botId: string): Promise<BotToken[]> {
    const database = await this.database();
    const tokens = await database.list(COLLECTIONS.botTokens, {
      filter: (document) => document.botId === botId,
      sortBy: "createdAt",
      sortDirection: "desc",
    });
    return hydrateAll<BotToken>(tokens, ["createdAt", "lastUsedAt"]);
  }

  async createBotToken(botId: string, name: string): Promise<BotToken> {
    const database = await this.database();
    const token = await database.insert(COLLECTIONS.botTokens, {
      botId,
      name,
      token: `bot_${randomBytes(32).toString("hex")}`,
      lastUsedAt: null,
      createdAt: new Date().toISOString(),
    });
    return hydrate<BotToken>(token, ["createdAt", "lastUsedAt"]);
  }

  async deleteBotToken(id: string): Promise<void> {
    const database = await this.database();
    await database.delete(COLLECTIONS.botTokens, id);
  }

  async getBotByToken(token: string): Promise<BotApplication | undefined> {
    const database = await this.database();
    const [stored] = await database.list(COLLECTIONS.botTokens, {
      filter: (document) => document.token === token,
      limit: 1,
    });
    if (!stored) return undefined;

    await database.update(COLLECTIONS.botTokens, stored.id, {
      lastUsedAt: new Date().toISOString(),
    });
    return this.getBotApplication(String(stored.botId));
  }
}

export const storage = new DatabaseStorage();
