import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { setupAuth, hashPassword, comparePasswords, requireAuth } from "./auth";
import multer from "multer";
import path from "path";
import { existsSync, mkdirSync } from "fs";
import { config } from "../config";

const uploadsDir = path.join(process.cwd(), "uploads");
if (!existsSync(uploadsDir)) mkdirSync(uploadsDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `${uniqueSuffix}${path.extname(file.originalname)}`);
    },
  }),
  limits: { fileSize: config.server.maxUploadMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = new RegExp(config.server.allowedUploadTypes.join("|"), "i");
    const ext = path.extname(file.originalname).toLowerCase().replace(".", "");
    if (allowed.test(ext)) cb(null, true);
    else cb(new Error("File type not allowed"));
  },
});
import {
  insertChannelSchema,
  insertMessageSchema,
  insertDirectMessageSchema,
  insertReportSchema,
  updateProfileSchema,
  updatePasswordSchema,
  insertBotApplicationSchema,
  insertBotTokenSchema,
  type MessageWithUser,
} from "@shared/schema";

function blockWhenUploadsDisabled(_req: Request, res: Response, next: NextFunction) {
  if (!config.features.fileUploads) {
    return res.status(403).send("File uploads are disabled");
  }
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.sendStatus(401);
  }
  if (req.user.role !== "admin") {
    return res.status(403).send("Admin access required");
  }
  next();
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Setup status endpoint - check if admin exists
  app.get("/api/setup/status", async (req, res) => {
    try {
      const hasAdmin = await storage.hasAdminUser();
      res.json({ setupRequired: !hasAdmin });
    } catch (error) {
      console.error("Error checking setup status:", error);
      res.status(500).send("Failed to check setup status");
    }
  });

  app.post("/api/setup/admin", async (req, res) => {
    try {
      const hasAdmin = await storage.hasAdminUser();
      if (hasAdmin) {
        return res.status(403).send("Setup already completed");
      }

      const { username, password } = req.body;
      if (!username || !password) {
        return res.status(400).send("Username and password are required");
      }
      if (password.length < 6) {
        return res.status(400).send("Password must be at least 6 characters");
      }

      const hashedPassword = await hashPassword(password);
      const admin = await storage.createAdminUser({ username, password: hashedPassword });
      
      const token = storage.createAuthToken(admin.id);
      const { password: _, ...safeUser } = admin;
      res.status(201).json({ user: safeUser, token });
    } catch (error: any) {
      console.error("Error creating admin:", error);
      res.status(400).send(error.message || "Failed to create admin");
    }
  });

  // Setup authentication routes: /api/register, /api/login, /api/logout, /api/user
  setupAuth(app);

  // File upload endpoint
  app.post("/api/upload", requireAuth, blockWhenUploadsDisabled, upload.single("file"), (req, res) => {
    if (!req.file) return res.status(400).send("No file uploaded");
    const fileUrl = `/uploads/${req.file.filename}`;
    res.json({ url: fileUrl, name: req.file.originalname, size: req.file.size, mimetype: req.file.mimetype });
  });

  // Avatar upload endpoint
  app.post("/api/user/avatar", requireAuth, blockWhenUploadsDisabled, upload.single("avatar"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).send("No file uploaded");
      const avatarUrl = `/uploads/${req.file.filename}`;
      const user = await storage.updateUser(req.user!.id, { avatarUrl });
      const { password: _, ...safeUser } = user;

      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({ type: "USER_UPDATE", user: safeUser }));
        }
      });

      res.json(safeUser);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  // Channel routes
  app.get("/api/channels", requireAuth, async (req, res) => {
    try {
      const channels = await storage.getChannels();
      res.json(channels);
    } catch (error) {
      console.error("Error fetching channels:", error);
      res.status(500).send("Failed to fetch channels");
    }
  });

  app.get("/api/channels/:id", requireAuth, async (req, res) => {
    try {
      const channel = await storage.getChannel(req.params.id);
      if (!channel) {
        return res.status(404).send("Channel not found");
      }
      res.json(channel);
    } catch (error) {
      console.error("Error fetching channel:", error);
      res.status(500).send("Failed to fetch channel");
    }
  });

  app.post("/api/channels", requireAdmin, async (req, res) => {
    try {
      const validatedData = insertChannelSchema.parse(req.body);
      const channel = await storage.createChannel(validatedData, req.user!.id);
      const channelWithCreator = await storage.getChannel(channel.id);
      res.status(201).json(channelWithCreator);
    } catch (error: any) {
      console.error("Error creating channel:", error);
      res.status(400).send(error.message || "Failed to create channel");
    }
  });

  app.patch("/api/channels/:id", requireAdmin, async (req, res) => {
    try {
      const { name, description } = req.body;
      const channel = await storage.getChannel(req.params.id);
      if (!channel) {
        return res.status(404).send("Channel not found");
      }
      const updated = await storage.updateChannel(req.params.id, { name, description });
      const channelWithCreator = await storage.getChannel(updated.id);
      res.json(channelWithCreator);
    } catch (error: any) {
      console.error("Error updating channel:", error);
      res.status(400).send(error.message || "Failed to update channel");
    }
  });

  app.delete("/api/channels/:id", requireAdmin, async (req, res) => {
    try {
      const channel = await storage.getChannel(req.params.id);
      if (!channel) {
        return res.status(404).send("Channel not found");
      }
      await storage.deleteChannel(req.params.id);
      res.sendStatus(200);
    } catch (error: any) {
      console.error("Error deleting channel:", error);
      res.status(500).send(error.message || "Failed to delete channel");
    }
  });

  // Message routes
  app.get("/api/channels/:channelId/messages", requireAuth, async (req, res) => {
    try {
      const messages = await storage.getMessagesByChannel(req.params.channelId);
      res.json(messages);
    } catch (error) {
      console.error("Error fetching messages:", error);
      res.status(500).send("Failed to fetch messages");
    }
  });

  app.post("/api/messages", requireAuth, async (req, res) => {
    try {
      const validatedData = insertMessageSchema.parse(req.body);
      const message = await storage.createMessage(validatedData, req.user!.id);

      // Broadcast new message to all connected clients via WebSocket
      const messageWithUser = await storage.getMessagesByChannel(message.channelId);
      const newMessage = messageWithUser[messageWithUser.length - 1];

      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(
            JSON.stringify({
              type: "NEW_MESSAGE",
              channelId: message.channelId,
              message: newMessage,
            })
          );
        }
      });

      res.status(201).json(message);
    } catch (error: any) {
      console.error("Error creating message:", error);
      res.status(400).send(error.message || "Failed to create message");
    }
  });

  app.patch("/api/messages/:id", requireAuth, async (req, res) => {
    try {
      const { content } = req.body;
      if (!content) return res.status(400).send("Content is required");
      
      let message = await storage.getMessage(req.params.id);
      if (!message) {
        // Check direct messages
        const dm = await storage.getDirectMessage(req.params.id);
        if (dm) {
          if (dm.senderId !== req.user!.id) return res.status(403).send("Unauthorized");
          const updated = await storage.updateDirectMessage(req.params.id, content);
          
          wss.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN) {
              client.send(JSON.stringify({
                type: "UPDATE_DM",
                dm: updated
              }));
            }
          });
          return res.json(updated);
        }
        return res.status(404).send("Message not found");
      }
      
      if (message.userId !== req.user!.id) return res.status(403).send("Unauthorized");

      const updated = await storage.updateMessage(req.params.id, content);
      
      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({
            type: "UPDATE_MESSAGE",
            channelId: updated.channelId,
            message: { 
              ...updated, 
              user: { 
                id: req.user!.id, 
                username: req.user!.username,
                displayName: req.user!.displayName,
                role: req.user!.role
              } 
            }
          }));
        }
      });
      
      res.json(updated);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.delete("/api/messages/:id", requireAuth, async (req, res) => {
    try {
      let message = await storage.getMessage(req.params.id);
      if (!message) {
        // Check direct messages
        const dm = await storage.getDirectMessage(req.params.id);
        if (dm) {
          if (dm.senderId !== req.user!.id) return res.status(403).send("Unauthorized");
          await storage.deleteDirectMessage(req.params.id);
          
          wss.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN) {
              client.send(JSON.stringify({
                type: "DELETE_DM",
                messageId: req.params.id,
                senderId: dm.senderId,
                receiverId: dm.receiverId
              }));
            }
          });
          return res.sendStatus(200);
        }
        return res.status(404).send("Message not found");
      }
      
      if (message.userId !== req.user!.id) return res.status(403).send("Unauthorized");

      await storage.deleteMessage(req.params.id);
      
      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({
            type: "DELETE_MESSAGE",
            channelId: message.channelId,
            messageId: req.params.id
          }));
        }
      });

      res.sendStatus(200);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.patch("/api/user/profile", requireAuth, async (req, res) => {
    try {
      const data = updateProfileSchema.parse(req.body);
      const user = await storage.updateUser(req.user!.id, data);
      
      const { password: _, ...safeUser } = user;
      
      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({
            type: "USER_UPDATE",
            user: safeUser
          }));
        }
      });
      
      res.json(safeUser);
    } catch (error: any) {
      res.status(400).send(error.message);
    }
  });

  app.post("/api/admin/users/:id/unban", requireAdmin, async (req, res) => {
    try {
      await storage.updateUser(req.params.id, { isBanned: false });
      await storage.createModerationLog({
        action: "unban_user",
        targetId: req.params.id,
        reason: "Admin action",
        adminId: req.user!.id,
      });
      res.sendStatus(200);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.post("/api/admin/users/:id/untimeout", requireAuth, async (req, res) => {
    try {
      if (req.user!.role !== "admin" && req.user!.role !== "moderator") {
        return res.status(403).send("Moderator access required");
      }
      await storage.updateUser(req.params.id, { timeoutUntil: null });
      await storage.createModerationLog({
        action: "untimeout_user",
        targetId: req.params.id,
        reason: "Moderator action",
        adminId: req.user!.id,
      });
      res.sendStatus(200);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.post("/api/dms", requireAuth, async (req, res) => {
    try {
      const validatedData = insertDirectMessageSchema.parse(req.body);
      const dm = await storage.createDirectMessage(validatedData, req.user!.id);
      
      const sender = req.user!;
      const receiver = await storage.getUser(dm.receiverId);
      
      const dmWithUsers = {
        ...dm,
        sender: { id: sender.id, username: sender.username, displayName: sender.displayName, role: sender.role },
        receiver: receiver ? { id: receiver.id, username: receiver.username, displayName: receiver.displayName, role: receiver.role } : null
      };

      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({
            type: "NEW_DM",
            dm: dmWithUsers
          }));
        }
      });

      res.status(201).json(dm);
    } catch (error: any) {
      res.status(400).send(error.message);
    }
  });

  app.get("/api/users/:id", requireAuth, async (req, res) => {
    try {
      const user = await storage.getUser(req.params.id);
      if (!user) return res.status(404).send("User not found");
      const { password, ...safeUser } = user;
      res.json(safeUser);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.post("/api/reports/app", requireAuth, async (req, res) => {
    try {
      const { reason } = req.body;
      if (!reason) return res.status(400).send("Reason is required");
      await storage.createModerationLog({
        action: "app_report",
        targetId: "app",
        reason,
        adminId: req.user!.id,
      });
      res.sendStatus(201);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.post("/api/messages/:id/reactions", requireAuth, async (req, res) => {
    try {
      const { emoji } = req.body;
      if (!emoji) return res.status(400).send("Emoji is required");
      
      let message = await storage.getMessage(req.params.id);
      let isDM = false;
      if (!message) {
        message = await storage.getDirectMessage(req.params.id) as any;
        isDM = true;
      }
      
      if (!message) return res.status(404).send("Message not found");

      let reactions: any[] = JSON.parse(message.reactions || "[]");
      const reactionIndex = reactions.findIndex(r => r.emoji === emoji);

      if (reactionIndex > -1) {
        const reaction = reactions[reactionIndex];
        const userIndex = reaction.userIds.indexOf(req.user!.id);
        if (userIndex > -1) {
          reaction.userIds.splice(userIndex, 1);
          reaction.count--;
          if (reaction.count === 0) {
            reactions.splice(reactionIndex, 1);
          }
        } else {
          reaction.userIds.push(req.user!.id);
          reaction.count++;
        }
      } else {
        reactions.push({ emoji, count: 1, userIds: [req.user!.id] });
      }

      const updated = isDM 
        ? await storage.updateDirectMessageReactions(req.params.id, JSON.stringify(reactions)) as any
        : await storage.updateMessageReactions(req.params.id, JSON.stringify(reactions));
      
      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          if (isDM) {
            client.send(JSON.stringify({
              type: "UPDATE_DM",
              dm: updated
            }));
          } else {
            client.send(JSON.stringify({
              type: "UPDATE_MESSAGE",
              channelId: updated.channelId,
              message: { 
                ...updated, 
                user: { 
                  id: req.user!.id, 
                  username: req.user!.username,
                  displayName: req.user!.displayName,
                  role: req.user!.role
                } 
              }
            }));
          }
        }
      });

      res.json(updated);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.patch("/api/user/password", requireAuth, async (req, res) => {
    try {
      const { currentPassword, newPassword } = updatePasswordSchema.parse(req.body);
      const user = await storage.getUser(req.user!.id);
      if (!user || !(await comparePasswords(currentPassword, user.password))) {
        return res.status(400).send("Invalid current password");
      }
      const hashedPassword = await hashPassword(newPassword);
      await storage.updateUser(user.id, { password: hashedPassword });
      res.sendStatus(200);
    } catch (error: any) {
      res.status(400).send(error.message);
    }
  });

  app.delete("/api/user", requireAuth, async (req, res) => {
    try {
      await storage.deleteUser(req.user!.id);
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith("Bearer ")) {
        storage.deleteAuthToken(authHeader.substring(7));
      }
      res.sendStatus(200);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.get("/api/admin/users", requireAdmin, async (req, res) => {
    try {
      const usersList = await storage.getAllUsers();
      res.json(usersList.map(({ password, ...user }) => user));
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.patch("/api/admin/users/:id/role", requireAdmin, async (req, res) => {
    try {
      const { role } = req.body;
      if (!["user", "moderator", "admin"].includes(role)) {
        return res.status(400).send("Invalid role");
      }
      const user = await storage.updateUser(req.params.id, { role });
      const { password, ...safeUser } = user;
      res.json(safeUser);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.delete("/api/admin/users/:id", requireAdmin, async (req, res) => {
    try {
      if (req.params.id === req.user!.id) {
        return res.status(400).send("Cannot delete yourself");
      }
      await storage.deleteUser(req.params.id);
      res.sendStatus(200);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.get("/api/admin/logs", requireAdmin, async (req, res) => {
    try {
      const logs = await storage.getModerationLogs();
      res.json(logs);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.delete("/api/moderation/messages/:id", requireAuth, async (req, res) => {
    try {
      if (req.user!.role !== "admin" && req.user!.role !== "moderator") {
        return res.status(403).send("Moderator access required");
      }
      const { reason } = req.body;
      const message = await storage.getMessage(req.params.id);
      if (!message) return res.status(404).send("Message not found");

      await storage.deleteMessage(req.params.id);
      await storage.createModerationLog({
        action: "delete_message",
        targetId: req.params.id,
        reason: reason || "Moderation action",
        adminId: req.user!.id,
      });

      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({
            type: "DELETE_MESSAGE",
            channelId: message.channelId,
            messageId: req.params.id
          }));
        }
      });

      res.sendStatus(200);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  // Direct Message routes
  app.get("/api/dms/conversations", requireAuth, async (req, res) => {
    try {
      const conversations = await storage.getRecentConversations(req.user!.id);
      res.json(conversations.map(({ password, ...user }) => user));
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.get("/api/dms/:userId", requireAuth, async (req, res) => {
    try {
      const messages = await storage.getDirectMessages(req.user!.id, req.params.userId);
      res.json(messages);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.get("/api/admin/reports", requireAdmin, async (req, res) => {
    try {
      const reports = await storage.getReports();
      res.json(reports);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.post("/api/reports", requireAuth, async (req, res) => {
    try {
      const validatedData = insertReportSchema.parse(req.body);
      const report = await storage.createReport(validatedData, req.user!.id);
      res.status(201).json(report);
    } catch (error: any) {
      res.status(400).send(error.message);
    }
  });

  app.patch("/api/admin/reports/:id", requireAdmin, async (req, res) => {
    try {
      const { status } = req.body;
      await storage.updateReportStatus(req.params.id, status);
      res.sendStatus(200);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.post("/api/admin/users/:id/ban", requireAdmin, async (req, res) => {
    try {
      const { reason } = req.body;
      await storage.banUser(req.params.id, req.user!.id, reason);
      res.sendStatus(200);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  app.post("/api/admin/users/:id/timeout", requireAuth, async (req, res) => {
    try {
      if (req.user!.role !== "admin" && req.user!.role !== "moderator") {
        return res.status(403).send("Moderator access required");
      }
      const { until, reason } = req.body;
      await storage.timeoutUser(req.params.id, new Date(until), req.user!.id, reason);
      res.sendStatus(200);
    } catch (error: any) {
      res.status(500).send(error.message);
    }
  });

  // ─── Developer Portal Routes ─────────────────────────────────────────

  // List user's bot applications
  app.get("/api/developer/apps", requireAuth, async (req, res) => {
    try {
      const apps = await storage.getBotApplicationsByOwner(req.user!.id);
      res.json(apps);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Create a new bot application
  app.post("/api/developer/apps", requireAuth, async (req, res) => {
    try {
      const parsed = insertBotApplicationSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: parsed.error.errors });
      const app2 = await storage.createBotApplication(parsed.data, req.user!.id);
      res.status(201).json(app2);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Get a specific bot application (owner only)
  app.get("/api/developer/apps/:id", requireAuth, async (req, res) => {
    try {
      const app2 = await storage.getBotApplication(req.params.id);
      if (!app2) return res.status(404).json({ error: "App not found" });
      if (app2.ownerId !== req.user!.id && req.user!.role !== "admin") {
        return res.status(403).json({ error: "Forbidden" });
      }
      res.json(app2);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Update a bot application
  app.patch("/api/developer/apps/:id", requireAuth, async (req, res) => {
    try {
      const app2 = await storage.getBotApplication(req.params.id);
      if (!app2) return res.status(404).json({ error: "App not found" });
      if (app2.ownerId !== req.user!.id) return res.status(403).json({ error: "Forbidden" });
      const updated = await storage.updateBotApplication(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Delete a bot application
  app.delete("/api/developer/apps/:id", requireAuth, async (req, res) => {
    try {
      const app2 = await storage.getBotApplication(req.params.id);
      if (!app2) return res.status(404).json({ error: "App not found" });
      if (app2.ownerId !== req.user!.id) return res.status(403).json({ error: "Forbidden" });
      await storage.deleteBotApplication(req.params.id);
      res.sendStatus(204);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // List tokens for a bot app
  app.get("/api/developer/apps/:id/tokens", requireAuth, async (req, res) => {
    try {
      const app2 = await storage.getBotApplication(req.params.id);
      if (!app2) return res.status(404).json({ error: "App not found" });
      if (app2.ownerId !== req.user!.id) return res.status(403).json({ error: "Forbidden" });
      const tokens = await storage.getBotTokens(req.params.id);
      res.json(tokens);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Create a new token for a bot app
  app.post("/api/developer/apps/:id/tokens", requireAuth, async (req, res) => {
    try {
      const app2 = await storage.getBotApplication(req.params.id);
      if (!app2) return res.status(404).json({ error: "App not found" });
      if (app2.ownerId !== req.user!.id) return res.status(403).json({ error: "Forbidden" });
      const { name } = req.body;
      if (!name || typeof name !== "string") return res.status(400).json({ error: "Token name required" });
      const token = await storage.createBotToken(req.params.id, name);
      res.status(201).json(token);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Revoke a bot token
  app.delete("/api/developer/apps/:id/tokens/:tokenId", requireAuth, async (req, res) => {
    try {
      const app2 = await storage.getBotApplication(req.params.id);
      if (!app2) return res.status(404).json({ error: "App not found" });
      if (app2.ownerId !== req.user!.id) return res.status(403).json({ error: "Forbidden" });
      await storage.deleteBotToken(req.params.tokenId);
      res.sendStatus(204);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  const httpServer = createServer(app);

  // WebSocket server setup on distinct path to avoid conflicts with Vite HMR
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  wss.on("connection", (ws) => {
    console.log("WebSocket client connected");

    ws.on("message", (data) => {
      console.log("Received message from client:", data.toString());
    });

    ws.on("close", () => {
      console.log("WebSocket client disconnected");
    });

    ws.on("error", (error) => {
      console.error("WebSocket error:", error);
    });
  });

  return httpServer;
}
