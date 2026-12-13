import { z } from "zod";

/**
 * Shared data types and validation schemas.
 *
 * These are plain TypeScript types plus Zod schemas. They no longer depend on
 * an ORM, so any database backend in `server/database` can store them.
 */

export type UserRole = "user" | "moderator" | "admin";

export interface User {
  id: string;
  username: string;
  displayName: string | null;
  password: string;
  role: UserRole;
  bio: string | null;
  avatarUrl: string | null;
  isBanned: boolean;
  timeoutUntil: Date | null;
  createdAt: Date;
}

export interface Channel {
  id: string;
  name: string;
  description: string | null;
  createdBy: string;
  createdAt: Date;
}

export interface Message {
  id: string;
  content: string;
  channelId: string;
  userId: string;
  attachments: string[] | null;
  reactions: string;
  createdAt: Date;
}

export interface DirectMessage {
  id: string;
  content: string;
  senderId: string;
  receiverId: string;
  attachments: string[] | null;
  reactions: string;
  createdAt: Date;
}

export interface Report {
  id: string;
  reporterId: string;
  targetUserId: string | null;
  targetMessageId: string | null;
  reason: string;
  status: string;
  createdAt: Date;
}

export interface ModerationLog {
  id: string;
  action: string;
  targetId: string;
  reason: string | null;
  adminId: string;
  createdAt: Date;
}

export interface BotApplication {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  clientId: string;
  avatarUrl: string | null;
  permissions: string;
  isActive: boolean;
  createdAt: Date;
}

export interface BotToken {
  id: string;
  botId: string;
  name: string;
  token: string;
  lastUsedAt: Date | null;
  createdAt: Date;
}

// ─── Validation schemas ────────────────────────────────────────────────

export const insertUserSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export const insertChannelSchema = z.object({
  name: z.string().min(1),
  description: z.string().nullish(),
});

export const insertMessageSchema = z.object({
  content: z.string().min(1),
  channelId: z.string().min(1),
  attachments: z.array(z.string()).nullish(),
  reactions: z.string().optional(),
});

export const insertDirectMessageSchema = z.object({
  content: z.string().min(1),
  receiverId: z.string().min(1),
  attachments: z.array(z.string()).nullish(),
  reactions: z.string().optional(),
});

export const insertReportSchema = z.object({
  reason: z.string().min(1),
  targetUserId: z.string().nullish(),
  targetMessageId: z.string().nullish(),
});

export const insertModerationLogSchema = z.object({
  action: z.string().min(1),
  targetId: z.string().min(1),
  reason: z.string().nullish(),
  adminId: z.string().min(1),
});

export const insertBotApplicationSchema = z.object({
  name: z.string().min(1),
  description: z.string().nullish(),
  avatarUrl: z.string().nullish(),
  permissions: z.string().optional(),
  isActive: z.boolean().optional(),
});

export const insertBotTokenSchema = z.object({
  name: z.string().min(1),
});

export const updateProfileSchema = z.object({
  username: z.string().min(3).optional(),
  displayName: z.string().min(1).optional(),
  bio: z.string().max(500).optional(),
  avatarUrl: z.string().url().optional().or(z.literal("")),
});

export const updatePasswordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(6),
});

// ─── Insert types ──────────────────────────────────────────────────────

export type InsertUser = z.infer<typeof insertUserSchema>;
export type InsertChannel = z.infer<typeof insertChannelSchema>;
export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type InsertDirectMessage = z.infer<typeof insertDirectMessageSchema>;
export type InsertReport = z.infer<typeof insertReportSchema>;
export type InsertModerationLog = z.infer<typeof insertModerationLogSchema>;
export type InsertBotApplication = z.infer<typeof insertBotApplicationSchema>;
export type InsertBotToken = z.infer<typeof insertBotTokenSchema>;

// ─── Joined types ──────────────────────────────────────────────────────

export type MessageWithUser = Message & {
  user: Pick<User, "id" | "username" | "displayName" | "role" | "avatarUrl">;
};

export type ChannelWithCreator = Channel & {
  creator: Pick<User, "id" | "username">;
  messageCount?: number;
};

export type DirectMessageWithUsers = DirectMessage & {
  sender: Pick<User, "id" | "username" | "displayName" | "role" | "avatarUrl">;
  receiver: Pick<User, "id" | "username" | "displayName" | "role" | "avatarUrl">;
};

export type ReportWithDetails = Report & {
  reporter: Pick<User, "username" | "displayName">;
  targetUser?: Pick<User, "username" | "displayName">;
  targetMessage?: Message & { user: Pick<User, "username" | "displayName"> };
};

export type ModerationLogWithUser = ModerationLog & {
  admin: Pick<User, "username" | "displayName">;
};
