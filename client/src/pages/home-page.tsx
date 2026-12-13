import { useState, useEffect, useCallback, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { assetUrl } from "@/lib/cdn";
import { useWebSocket } from "@/hooks/use-websocket";
import { Sidebar } from "@/components/sidebar";
import { MessageList } from "@/components/message-list";
import { MessageInput } from "@/components/message-input";
import { UserProfile } from "@/components/user-profile";
import { CreateChannelDialog } from "@/components/create-channel-dialog";
import { EditChannelDialog } from "@/components/edit-channel-dialog";
import { DeleteChannelDialog } from "@/components/delete-channel-dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Menu, Shield, Settings, LogOut, User as UserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link } from "wouter";
import { branding } from "@/lib/branding";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  type ChannelWithCreator,
  type MessageWithUser,
  type InsertChannel,
  type User,
  type DirectMessageWithUsers,
} from "@shared/schema";

export default function HomePage() {
  const { user, logoutMutation } = useAuth() as { user: any | null; logoutMutation: any };
  const { toast } = useToast();
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [activeDMUserId, setActiveDMUserId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"channel" | "dm">("channel");
  
  const [isCreateChannelOpen, setIsCreateChannelOpen] = useState(false);
  const [isEditChannelOpen, setIsEditChannelOpen] = useState(false);
  const [isDeleteChannelOpen, setIsDeleteChannelOpen] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState<ChannelWithCreator | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const isMobile = useIsMobile();
  const prefersReducedMotion = useReducedMotion();
  const sidebarRef = useRef<HTMLDivElement>(null);

  // Keep the closed mobile drawer out of the tab order and the screen reader.
  useEffect(() => {
    const drawer = sidebarRef.current;
    if (!drawer) return;
    if (isMobile && !isSidebarOpen) drawer.setAttribute("inert", "");
    else drawer.removeAttribute("inert");
  }, [isMobile, isSidebarOpen]);

  const isAdmin = user?.role === "admin";

  const handleWebSocketMessage = useCallback((data: any) => {
    if (data.type === "NEW_MESSAGE" || data.type === "UPDATE_MESSAGE" || data.type === "DELETE_MESSAGE") {
      queryClient.invalidateQueries({
        queryKey: ["/api/channels", data.channelId, "messages"],
      });
    } else if (data.type === "NEW_DM") {
      queryClient.invalidateQueries({ queryKey: ["/api/dms/conversations"] });
      if (activeDMUserId === data.dm.senderId || activeDMUserId === data.dm.receiverId) {
        queryClient.invalidateQueries({ queryKey: ["/api/dms", activeDMUserId] });
      }
    } else if (data.type === "UPDATE_DM" || data.type === "DELETE_DM") {
      queryClient.invalidateQueries({ queryKey: ["/api/dms", activeDMUserId] });
    } else if (data.type === "USER_UPDATE") {
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      queryClient.invalidateQueries({ queryKey: ["/api/channels"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/channels", activeChannelId, "messages"] });
    }
  }, [activeDMUserId, activeChannelId]);

  useWebSocket(handleWebSocketMessage, !!user);

  const { data: channels = [], isLoading: channelsLoading } = useQuery<ChannelWithCreator[]>({
    queryKey: ["/api/channels"],
    enabled: !!user,
  });

  const { data: conversations = [] } = useQuery<User[]>({
    queryKey: ["/api/dms/conversations"],
    enabled: !!user,
  });

  const { data: channelMessages = [], isLoading: messagesLoading } = useQuery<MessageWithUser[]>({
    queryKey: ["/api/channels", activeChannelId, "messages"],
    enabled: viewMode === "channel" && !!activeChannelId,
  });

  const { data: dmMessages = [], isLoading: dmsLoading } = useQuery<DirectMessageWithUsers[]>({
    queryKey: ["/api/dms", activeDMUserId],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/dms/${activeDMUserId}`);
      return await res.json();
    },
    enabled: viewMode === "dm" && !!activeDMUserId,
  });

  useEffect(() => {
    if (channels.length > 0 && !activeChannelId && !activeDMUserId) {
      setActiveChannelId(channels[0].id);
      setViewMode("channel");
    }
  }, [channels, activeChannelId, activeDMUserId]);

  const handleChannelSelect = (id: string) => {
    setActiveChannelId(id);
    setActiveDMUserId(null);
    setViewMode("channel");
    setIsSidebarOpen(false);
  };

  const handleDMSelect = (userId: string) => {
    setActiveDMUserId(userId);
    setActiveChannelId(null);
    setViewMode("dm");
    setIsSidebarOpen(false);
    queryClient.invalidateQueries({ queryKey: ["/api/dms/conversations"] });
  };

  const createChannelMutation = useMutation({
    mutationFn: async (data: InsertChannel) => {
      const res = await apiRequest("POST", "/api/channels", data);
      return await res.json();
    },
    onSuccess: (newChannel: ChannelWithCreator) => {
      queryClient.invalidateQueries({ queryKey: ["/api/channels"] });
      setActiveChannelId(newChannel.id);
      setIsCreateChannelOpen(false);
      toast({ title: "Channel created", description: `#${newChannel.name} has been created successfully` });
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to create channel",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const editChannelMutation = useMutation({
    mutationFn: async (data: { name: string; description?: string }) => {
      if (!selectedChannel) throw new Error("No channel selected");
      const res = await apiRequest("PATCH", `/api/channels/${selectedChannel.id}`, data);
      return await res.json();
    },
    onSuccess: (updatedChannel: ChannelWithCreator) => {
      queryClient.invalidateQueries({ queryKey: ["/api/channels"] });
      setIsEditChannelOpen(false);
      setSelectedChannel(updatedChannel);
      toast({ title: "Channel updated", description: "The channel has been updated successfully" });
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to update channel",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteChannelMutation = useMutation({
    mutationFn: async () => {
      if (!selectedChannel) throw new Error("No channel selected");
      await apiRequest("DELETE", `/api/channels/${selectedChannel.id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/channels"] });
      setIsDeleteChannelOpen(false);
      setActiveChannelId(null);
      setSelectedChannel(null);
      toast({ title: "Channel deleted", description: "The channel has been deleted successfully" });
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to delete channel",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const sendMessageMutation = useMutation({
    mutationFn: async (data: { content: string; channelId?: string; receiverId?: string; attachments?: string[] }) => {
      if (viewMode === "channel") {
        await apiRequest("POST", "/api/messages", { content: data.content || " ", channelId: data.channelId, attachments: data.attachments });
      } else {
        await apiRequest("POST", "/api/dms", { content: data.content || " ", receiverId: data.receiverId, attachments: data.attachments });
      }
    },
    onSuccess: () => {
      if (viewMode === "channel") {
        queryClient.invalidateQueries({ queryKey: ["/api/channels", activeChannelId, "messages"] });
      } else {
        queryClient.invalidateQueries({ queryKey: ["/api/dms", activeDMUserId] });
        queryClient.invalidateQueries({ queryKey: ["/api/dms/conversations"] });
      }
    },
    onError: (error: Error) => {
      toast({
        title: "Message failed",
        description: error.message,
        variant: "destructive",
      });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("DELETE", `/api/messages/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/channels", activeChannelId, "messages"] });
    },
  });

  const reportMutation = useMutation({
    mutationFn: async (data: { targetMessageId?: string; targetUserId?: string; reason: string }) => {
      await apiRequest("POST", "/api/reports", data);
    },
    onSuccess: () => {
      toast({ title: "Report submitted" });
    },
  });

  const banMutation = useMutation({
    mutationFn: async ({ userId, reason }: { userId: string; reason: string }) => {
      await apiRequest("POST", `/api/admin/users/${userId}/ban`, { reason });
    },
    onSuccess: () => {
      toast({ title: "User banned" });
    },
  });

  const timeoutMutation = useMutation({
    mutationFn: async ({ userId, until, reason }: { userId: string; until: string; reason: string }) => {
      await apiRequest("POST", `/api/admin/users/${userId}/timeout`, { until, reason });
    },
    onSuccess: () => {
      toast({ title: "User timed out" });
    },
  });

  const handleSendMessage = (content: string, attachments?: string[]) => {
    if (viewMode === "channel" && activeChannelId) {
      sendMessageMutation.mutate({ content, channelId: activeChannelId, attachments });
    } else if (viewMode === "dm" && activeDMUserId) {
      sendMessageMutation.mutate({ content, receiverId: activeDMUserId, attachments });
    }
  };

  // Fallback to avoid empty state if data is still loading or undefined
  const safeChannels = Array.isArray(channels) ? channels : [];
  const safeConversations = Array.isArray(conversations) ? conversations : [];

  const activeChannel = safeChannels.find((c) => c.id === activeChannelId);
  const activeDMUser = safeConversations.find((u) => u.id === activeDMUserId);

  const headerTitle =
    viewMode === "channel" && activeChannel
      ? `# ${activeChannel.name}`
      : viewMode === "dm" && activeDMUser
        ? `@ ${activeDMUser.displayName || activeDMUser.username}`
        : branding.appName;

  return (
    <div className="app-shell flex bg-background overflow-hidden relative">
      {/* Mobile sidebar: backdrop fades, drawer slides in with a spring */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            key="sidebar-backdrop"
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.2 }}
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      <motion.div
        ref={sidebarRef}
        className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-card lg:relative"
        initial={false}
        animate={{ x: isSidebarOpen || !isMobile ? 0 : "-100%" }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { type: "spring", stiffness: 380, damping: 34, mass: 0.7 }
        }
        style={{ pointerEvents: isMobile && !isSidebarOpen ? "none" : undefined }}
        aria-hidden={isMobile && !isSidebarOpen}
      >
          <div className="h-full flex flex-col">
            <div className="flex-1 overflow-hidden">
              <Sidebar
                channels={channels}
                conversations={conversations}
                activeChannelId={activeChannelId}
                activeDMUserId={activeDMUserId}
                onChannelSelect={handleChannelSelect}
                onDMSelect={handleDMSelect}
                onCreateChannel={() => setIsCreateChannelOpen(true)}
                onEditChannel={(c) => { setSelectedChannel(c); setIsEditChannelOpen(true); }}
                onDeleteChannel={(c) => { setSelectedChannel(c); setIsDeleteChannelOpen(true); }}
                isLoading={channelsLoading}
                isAdmin={isAdmin}
                onClose={() => setIsSidebarOpen(false)}
              />
            </div>
            {user && (
              <UserProfile
                user={user as any}
                messageCount={0}
                onLogout={() => logoutMutation.mutate()}
                onStartDM={handleDMSelect}
              />
            )}
          </div>
      </motion.div>

      <div className="flex-1 flex flex-col min-w-0 bg-background">
        <header
          className="min-h-14 flex-shrink-0 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 bg-background"
          style={{ paddingTop: "calc(0.5rem + env(safe-area-inset-top))" }}
        >
          <div className="flex items-center gap-1 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden text-muted-foreground hover:text-foreground"
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-6 w-6" />
            </Button>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.h1
                key={headerTitle}
                initial={prefersReducedMotion ? false : { opacity: 0, filter: "blur(4px)" }}
                animate={{ opacity: 1, filter: "blur(0px)" }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, filter: "blur(4px)" }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: "easeOut" }}
                className="text-base font-semibold text-foreground truncate"
              >
                {headerTitle}
              </motion.h1>
            </AnimatePresence>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            {isAdmin && (
              <Link href="/admin">
                <Button variant="ghost" size="sm" className="hidden sm:inline-flex gap-2 text-muted-foreground hover:text-foreground">
                  <Shield className="h-4 w-4" /> Admin
                </Button>
              </Link>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" aria-label="Account menu">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={assetUrl(user?.avatarUrl)} alt={user?.username || "User"} />
                    <AvatarFallback className="bg-primary/20 text-primary text-xs font-semibold">
                      {(user?.displayName || user?.username || "?").slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="truncate">
                  {user?.displayName || user?.username}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <Link href={`/profile/${user?.id ?? ""}`}>
                  <DropdownMenuItem className="cursor-pointer">
                    <UserIcon className="mr-2 h-4 w-4" /> Profile
                  </DropdownMenuItem>
                </Link>
                <Link href="/settings">
                  <DropdownMenuItem className="cursor-pointer">
                    <Settings className="mr-2 h-4 w-4" /> Settings
                  </DropdownMenuItem>
                </Link>
                {isAdmin && (
                  <Link href="/admin">
                    <DropdownMenuItem className="cursor-pointer">
                      <Shield className="mr-2 h-4 w-4" /> Admin dashboard
                    </DropdownMenuItem>
                  </Link>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="cursor-pointer text-destructive"
                  onClick={() => logoutMutation.mutate()}
                >
                  <LogOut className="mr-2 h-4 w-4" /> Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 flex flex-col min-h-0">
            {viewMode === "channel" && activeChannelId ? (
              <>
                <MessageList 
                  messages={channelMessages} 
                  isLoading={messagesLoading} 
                  listKey={`channel:${activeChannelId}`}
                  currentUserId={user?.id || ""} 
                  onStartDM={handleDMSelect}
                  isAdmin={isAdmin}
                  onDelete={(id) => deleteMutation.mutate(id)}
                  onReport={(id) => {
                    const reason = window.prompt("Reason for report?");
                    if (reason) {
                      reportMutation.mutate({ targetMessageId: id, reason });
                    }
                  }}
                  onTimeout={(userId) => {
                    const reason = window.prompt("Reason for timeout?");
                    if (reason) {
                      const until = new Date(Date.now() + 3600000).toISOString();
                      timeoutMutation.mutate({ userId, until, reason });
                    }
                  }}
                  onBan={(userId) => {
                    const reason = window.prompt("Reason for ban?");
                    if (reason) {
                      banMutation.mutate({ userId, reason });
                    }
                  }}
                />
                <MessageInput 
                  channelName={activeChannel?.name || ""} 
                  onSendMessage={handleSendMessage} 
                  disabled={sendMessageMutation.isPending} 
                />
              </>
            ) : viewMode === "dm" && activeDMUserId ? (
              <>
                <MessageList 
                  messages={dmMessages.map(dm => ({
                    ...dm,
                    user: dm.sender,
                    channelId: "dm",
                    userId: dm.senderId
                  })) as any} 
                  isLoading={dmsLoading} 
                  listKey={`dm:${activeDMUserId}`}
                  currentUserId={user?.id || ""} 
                  onStartDM={handleDMSelect}
                />
                <MessageInput 
                  channelName={activeDMUser?.displayName || activeDMUser?.username || ""} 
                  onSendMessage={handleSendMessage} 
                  disabled={sendMessageMutation.isPending} 
                />
              </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-4">
              <p className="text-muted-foreground">Select a channel or message to get started</p>
            </div>
          )}
        </main>
      </div>

      <CreateChannelDialog
        open={isCreateChannelOpen}
        onOpenChange={setIsCreateChannelOpen}
        onCreateChannel={(name, description) => createChannelMutation.mutate({ name, description })}
        isPending={createChannelMutation.isPending}
      />

      <EditChannelDialog
        open={isEditChannelOpen}
        onOpenChange={setIsEditChannelOpen}
        channel={selectedChannel}
        onEditChannel={(n, d) => editChannelMutation.mutate({ name: n, description: d })}
        isPending={editChannelMutation.isPending}
      />

      <DeleteChannelDialog
        open={isDeleteChannelOpen}
        onOpenChange={setIsDeleteChannelOpen}
        channel={selectedChannel}
        onDeleteChannel={() => deleteChannelMutation.mutate()}
        isPending={deleteChannelMutation.isPending}
      />
    </div>
  );
}
