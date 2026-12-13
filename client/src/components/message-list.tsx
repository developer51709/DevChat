import { useEffect, useRef, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Loader2, X, Check, MoreVertical, Trash, Edit2, MessageSquare, Flag, Clock, Ban, Trash2, Smile, FileText, Download, Image as ImageIcon, Shield, ShieldCheck } from "lucide-react";
import { type MessageWithUser, type User } from "@shared/schema";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/use-auth";
import { motion, useReducedMotion } from "motion/react";
import { assetUrl } from "@/lib/cdn";

interface MessageListProps {
  messages: MessageWithUser[];
  isLoading: boolean;
  /** Identifies the open channel or DM. A change resets the animation baseline. */
  listKey?: string;
  currentUserId: string;
  onStartDM?: (userId: string) => void;
  onReport?: (messageId: string) => void;
  onDelete?: (messageId: string) => void;
  onTimeout?: (userId: string) => void;
  onBan?: (userId: string) => void;
  isAdmin?: boolean;
}

function isImageUrl(url: string) {
  return /\.(jpg|jpeg|png|gif|webp)$/i.test(url);
}

function AttachmentDisplay({ url, name }: { url: string; name?: string }) {
  const lastPart = url.split("/").pop() || "file";
  let filename = name || lastPart;
  try {
    filename = name || decodeURIComponent(lastPart);
  } catch {}
  const src = assetUrl(url);
  if (isImageUrl(url)) {
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" className="block mt-2">
        <img
          src={src}
          alt={filename}
          className="max-w-xs max-h-64 rounded-xl object-cover hover:opacity-90 transition-opacity"
        />
      </a>
    );
  }
  return (
    <a
      href={src}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 mt-2 px-3 py-2 rounded-[10px] bg-muted text-sm text-foreground hover:bg-accent transition-colors"
      download
    >
      <FileText className="h-4 w-4 text-muted-foreground flex-shrink-0" />
      <span className="truncate max-w-[200px]">{filename}</span>
      <Download className="h-3 w-3 text-muted-foreground flex-shrink-0" />
    </a>
  );
}

export function MessageList({
  messages,
  isLoading,
  listKey = "default",
  currentUserId,
  onStartDM,
  onReport,
  onDelete,
  onTimeout,
  onBan,
  isAdmin,
}: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevMessagesLengthRef = useRef(messages.length);
  const { toast } = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);

  // Only messages that arrive after the first render of this list animate.
  // A channel switch resets the baseline, so old history does not animate.
  const prefersReducedMotion = useReducedMotion();
  const previousIdsRef = useRef<Set<string> | null>(null);
  const listKeyRef = useRef<string | null>(null);
  const hasDataRef = useRef(false);

  if (listKeyRef.current !== listKey) {
    listKeyRef.current = listKey;
    previousIdsRef.current = null;
    hasDataRef.current = false;
  }

  const isNewMessage = (id: string) =>
    !prefersReducedMotion &&
    previousIdsRef.current !== null &&
    !previousIdsRef.current.has(id);

  const { user: currentUser } = useAuth() as { user: any | null };
  const isStaff = currentUser?.role === "admin" || currentUser?.role === "moderator";

  const reportMutation = useMutation({
    mutationFn: async (data: { targetMessageId?: string; targetUserId?: string; reason: string }) => {
      await apiRequest("POST", "/api/reports", data);
    },
    onSuccess: () => {
      toast({ title: "Report submitted", description: "Thank you for helping keep our community safe." });
      setIsReportDialogOpen(false);
      setReportReason("");
    },
    onError: (error: Error) => {
      toast({ title: "Report failed", description: error.message, variant: "destructive" });
    }
  });

  const banMutation = useMutation({
    mutationFn: async ({ userId, reason }: { userId: string; reason: string }) => {
      await apiRequest("POST", `/api/admin/users/${userId}/ban`, { reason });
    },
    onSuccess: () => {
      toast({ title: "User banned" });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
    },
    onError: (error: Error) => {
      toast({ title: "Ban failed", description: error.message, variant: "destructive" });
    }
  });

  const timeoutMutation = useMutation({
    mutationFn: async ({ userId, until, reason }: { userId: string; until: string; reason: string }) => {
      await apiRequest("POST", `/api/admin/users/${userId}/timeout`, { until, reason });
    },
    onSuccess: () => {
      toast({ title: "User timed out" });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
    },
    onError: (error: Error) => {
      toast({ title: "Timeout failed", description: error.message, variant: "destructive" });
    }
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, content }: { id: string; content: string }) => {
      await apiRequest("PATCH", `/api/messages/${id}`, { content });
    },
    onSuccess: () => {
      setEditingId(null);
    },
    onError: (error: Error) => {
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("DELETE", `/api/messages/${id}`);
    },
    onSuccess: () => {
      toast({ title: "Message deleted" });
    },
    onError: (error: Error) => {
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    }
  });

  const deleteModMutation = useMutation({
    mutationFn: async (messageId: string) => {
      await apiRequest("DELETE", `/api/moderation/messages/${messageId}`, {
        reason: "Moderation action"
      });
    },
    onSuccess: () => {
      toast({ title: "Message removed by moderator" });
    },
    onError: (error: Error) => {
      toast({ title: "Moderation failed", description: error.message, variant: "destructive" });
    }
  });

  useEffect(() => {
    const ids = new Set(messages.map((message) => message.id));
    if (!hasDataRef.current && messages.length > 0) {
      hasDataRef.current = true;
    }
    previousIdsRef.current = ids;
  }, [messages, listKey]);

  useEffect(() => {
    if (messages.length > prevMessagesLengthRef.current) {
      scrollRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    prevMessagesLengthRef.current = messages.length;
  }, [messages.length]);

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center">
          <p className="text-muted-foreground text-base">
            No messages yet. Start the conversation!
          </p>
        </div>
      </div>
    );
  }

  return (
    <ScrollArea className="flex-1">
      <div className="p-4 space-y-1 max-w-4xl mx-auto">
        {messages.map((message, index) => {
          const showAvatar =
            index === 0 || messages[index - 1].userId !== message.userId;
          const isCurrentUser = message.userId === currentUserId;
          const isEditing = editingId === message.id;
          const attachments: string[] = message.attachments || [];
          let reactions: any[] = [];
          try { reactions = JSON.parse(message.reactions || "[]"); } catch {}

          return (
            <motion.div
              key={message.id}
              initial={isNewMessage(message.id) ? { opacity: 0, y: 6 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className={`group flex gap-3 hover:bg-accent/50 rounded-lg px-3 py-2 transition-colors ${
                showAvatar ? "mt-4" : "mt-1"
              }`}
              data-testid={`message-${message.id}`}
            >
              <div className="flex-shrink-0">
                {showAvatar ? (
                  <Link href={`/profile/${message.userId}`}>
                    <Avatar className="h-10 w-10 cursor-pointer hover:opacity-80 transition-opacity">
                      <AvatarImage src={assetUrl((message.user as any).avatarUrl)} alt={message.user.username} />
                      <AvatarFallback className="bg-primary/20 text-primary font-semibold">
                        {(message.user.displayName || message.user.username).slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                  </Link>
                ) : (
                  <div className="w-10" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                {showAvatar && (
                  <div className="flex items-baseline gap-2 mb-1 flex-wrap">
                    <Link href={`/profile/${message.userId}`}>
                      <span
                        className={`font-semibold text-sm cursor-pointer hover:underline ${
                          isCurrentUser ? "text-primary" : "text-foreground"
                        }`}
                        data-testid={`message-username-${message.id}`}
                      >
                        {message.user.displayName || message.user.username}
                      </span>
                    </Link>
                    {message.user.role === "admin" && (
                      <span
                        className="role-pill role-pill-admin"
                        data-testid={`message-role-${message.id}`}
                      >
                        <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
                        Admin
                      </span>
                    )}
                    {message.user.role === "moderator" && (
                      <span
                        className="role-pill role-pill-moderator"
                        data-testid={`message-role-${message.id}`}
                      >
                        <Shield className="h-2.5 w-2.5" aria-hidden="true" />
                        Mod
                      </span>
                    )}
                    <span
                      className="text-xs text-muted-foreground"
                      data-testid={`message-timestamp-${message.id}`}
                    >
                      {formatDistanceToNow(new Date(message.createdAt), {
                        addSuffix: true,
                      })}
                    </span>
                  </div>
                )}

                {isEditing ? (
                  <div className="flex flex-col gap-2 mt-1">
                    <textarea
                      autoFocus
                      className="w-full bg-input rounded-xl p-2.5 text-base resize-none focus:outline-none focus:ring-2 focus:ring-primary focus:ring-inset"
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          updateMutation.mutate({ id: message.id, content: editContent });
                        } else if (e.key === "Escape") {
                          setEditingId(null);
                        }
                      }}
                    />
                    <div className="flex gap-2 justify-end">
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                        <X className="h-4 w-4 mr-1" /> Cancel
                      </Button>
                      <Button size="sm" onClick={() => updateMutation.mutate({ id: message.id, content: editContent })}>
                        <Check className="h-4 w-4 mr-1" /> Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p
                      className="text-base text-foreground break-words whitespace-pre-wrap"
                      data-testid={`message-content-${message.id}`}
                    >
                      {message.content}
                    </p>

                    {attachments.length > 0 && (
                      <div className="flex flex-col gap-1">
                        {attachments.map((url, i) => (
                          <AttachmentDisplay key={i} url={url} />
                        ))}
                      </div>
                    )}

                    {reactions.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {reactions.map((reaction: any) => (
                          <button
                            key={reaction.emoji}
                            onClick={async () => {
                              try {
                                await apiRequest("POST", `/api/messages/${message.id}/reactions`, { emoji: reaction.emoji });
                                queryClient.invalidateQueries({ queryKey: ["/api/channels"] });
                                queryClient.invalidateQueries({ queryKey: ["/api/dms"] });
                              } catch (error: any) {
                                toast({ title: "Reaction failed", description: error.message, variant: "destructive" });
                              }
                            }}
                            className={`
                              inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors
                              ${reaction.userIds.includes(currentUserId)
                                ? "bg-primary/20 border-primary text-primary"
                                : "bg-muted border-transparent text-muted-foreground hover:border-border"
                              }
                            `}
                          >
                            <span>{reaction.emoji}</span>
                            <span className="font-semibold">{reaction.count}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              {!isEditing && (
                <div className="flex items-center gap-2 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                  {isCurrentUser ? (
                    <div className="flex items-center">
                      {/* Phones get one quiet menu instead of two icons per row. */}
                      <div className="hidden items-center lg:flex">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          onClick={() => {
                            setEditingId(message.id);
                            setEditContent(message.content);
                          }}
                          aria-label="Edit message"
                          data-testid={`button-edit-message-${message.id}`}
                        >
                          <Edit2 className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => deleteMutation.mutate(message.id)}
                          aria-label="Delete message"
                          data-testid={`button-delete-message-${message.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground lg:hidden"
                            aria-label="Message actions"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => {
                              setEditingId(message.id);
                              setEditContent(message.content);
                            }}
                          >
                            <Edit2 className="mr-2 h-4 w-4" />
                            Edit message
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => deleteMutation.mutate(message.id)}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete message
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ) : (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Message actions">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => {
                            setReportMessageId(message.id);
                            setIsReportDialogOpen(true);
                          }}
                        >
                          <Flag className="mr-2 h-4 w-4" />
                          Report Message
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onStartDM?.(message.user.id)}>
                          <MessageSquare className="mr-2 h-4 w-4" />
                          Send Direct Message
                        </DropdownMenuItem>

                        <DropdownMenuItem
                          onClick={async () => {
                            const emoji = window.prompt("Enter an emoji:");
                            if (emoji) {
                              try {
                                await apiRequest("POST", `/api/messages/${message.id}/reactions`, { emoji });
                                queryClient.invalidateQueries({ queryKey: ["/api/channels"] });
                                queryClient.invalidateQueries({ queryKey: ["/api/dms"] });
                              } catch (error: any) {
                                toast({ title: "Reaction failed", description: error.message, variant: "destructive" });
                              }
                            }
                          }}
                        >
                          <Smile className="mr-2 h-4 w-4" />
                          Add Reaction
                        </DropdownMenuItem>

                        {isStaff && (
                          <>
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => deleteModMutation.mutate(message.id)}
                            >
                              <Trash className="mr-2 h-4 w-4" />
                              Remove Message
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                const reason = window.prompt("Reason for timeout?");
                                if (reason) {
                                  const until = new Date(Date.now() + 3600000).toISOString();
                                  timeoutMutation.mutate({ userId: message.userId, until, reason });
                                }
                              }}
                            >
                              <Clock className="mr-2 h-4 w-4" />
                              Timeout User (1h)
                            </DropdownMenuItem>
                            {currentUser?.role === "admin" && (
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={() => {
                                  const reason = window.prompt("Reason for ban?");
                                  if (reason) {
                                    banMutation.mutate({ userId: message.userId, reason });
                                  }
                                }}
                              >
                                <Ban className="mr-2 h-4 w-4" />
                                Ban User
                              </DropdownMenuItem>
                            )}
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              )}
            </motion.div>
          );
        })}
        <div ref={scrollRef} />
      </div>

      {isReportDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-card p-6 rounded-3xl w-full max-w-md shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
            <h2 className="text-xl font-bold text-foreground mb-4">Report Message</h2>
            <textarea
              className="w-full bg-input rounded-xl p-3 text-foreground mb-4 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-inset"
              placeholder="Why are you reporting this message?"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              rows={4}
            />
            <div className="flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setIsReportDialogOpen(false)}>Cancel</Button>
              <Button
                onClick={() => reportMutation.mutate({ targetMessageId: reportMessageId!, reason: reportReason })}
                disabled={!reportReason || reportMutation.isPending}
              >
                Submit Report
              </Button>
            </div>
          </div>
        </div>
      )}
    </ScrollArea>
  );
}
