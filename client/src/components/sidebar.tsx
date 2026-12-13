import { useState, useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Hash, MessageSquare, Plus, Settings, Shield, Trash2, MoreHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { type ChannelWithCreator, type User, type ReportWithDetails } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { branding } from "@/lib/branding";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface SidebarProps {
  channels: ChannelWithCreator[];
  conversations: User[];
  activeChannelId: string | null;
  activeDMUserId: string | null;
  onChannelSelect: (id: string) => void;
  onDMSelect: (userId: string) => void;
  onCreateChannel: () => void;
  onEditChannel: (channel: ChannelWithCreator) => void;
  onDeleteChannel: (channel: ChannelWithCreator) => void;
  isLoading: boolean;
  isAdmin: boolean;
  onClose?: () => void;
}

export function Sidebar({
  channels,
  conversations,
  activeChannelId,
  activeDMUserId,
  onChannelSelect,
  onDMSelect,
  onCreateChannel,
  onEditChannel,
  onDeleteChannel,
  isLoading,
  isAdmin,
  onClose,
}: SidebarProps) {
  const prefersReducedMotion = useReducedMotion();
  const pillTransition = prefersReducedMotion
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 420, damping: 38 };

  return (
    <div className="flex flex-col h-full bg-card text-muted-foreground">
      <div
        className="p-4 flex items-center justify-between"
        style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}
      >
        <h1 className="font-bold text-foreground truncate">{branding.appName}</h1>
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={onClose}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar px-2 space-y-4 pt-4">
        <div>
          <div className="flex items-center justify-between px-2 mb-1 group">
            <span className="text-xs font-semibold uppercase tracking-wider group-hover:text-foreground transition-colors">
              Text Channels
            </span>
            {isAdmin && (
              <Button
                variant="ghost"
                size="icon"
                className="h-4 w-4 text-muted-foreground hover:text-foreground"
                onClick={onCreateChannel}
              >
                <Plus className="h-4 w-4" />
              </Button>
            )}
          </div>
          <div className="space-y-[2px]">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full bg-white/5 mx-2" />
              ))
            ) : (
              channels.map((channel) => (
                <div
                  key={channel.id}
                  className={`
                    relative group flex items-center gap-1 rounded-[10px] transition-colors
                    ${activeChannelId === channel.id
                      ? "text-foreground"
                      : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"}
                  `}
                >
                  {activeChannelId === channel.id && (
                    <motion.span
                      layoutId="active-channel-pill"
                      className="absolute inset-0 rounded-[10px] bg-accent"
                      transition={pillTransition}
                    />
                  )}
                  <button
                    onClick={() => onChannelSelect(channel.id)}
                    className="relative z-10 flex flex-1 min-w-0 items-center gap-2 px-2 py-1.5 rounded-[10px] text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40"
                    aria-current={activeChannelId === channel.id ? "true" : undefined}
                  >
                    <Hash className="h-5 w-5 flex-shrink-0 text-muted-foreground/80" />
                    <span className="truncate flex-1">{channel.name}</span>
                  </button>
                  {isAdmin && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          className="mr-1 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded text-muted-foreground transition-opacity hover:bg-foreground/10 hover:text-foreground opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                          aria-label={`Channel options for ${channel.name}`}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem onClick={() => onEditChannel(channel)}>
                          <Settings className="mr-2 h-4 w-4" />
                          Edit channel
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={() => onDeleteChannel(channel)}
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete channel
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between px-2 mb-1 group">
            <span className="text-xs font-semibold uppercase tracking-wider group-hover:text-foreground transition-colors">
              Direct Messages
            </span>
          </div>
          <div className="space-y-[2px]">
            {conversations.length === 0 ? (
              <p className="px-2 text-xs italic opacity-50">No DMs yet</p>
            ) : (
              conversations.map((convUser) => (
                <button
                  key={convUser.id}
                  onClick={() => onDMSelect(convUser.id)}
                  className={`
                    relative w-full flex items-center gap-2 px-2 py-1 rounded-[10px] transition-colors group
                    ${activeDMUserId === convUser.id
                      ? "text-foreground"
                      : "hover:bg-accent/70 hover:text-foreground"}
                  `}
                >
                  {activeDMUserId === convUser.id && (
                    <motion.span
                      layoutId="active-dm-pill"
                      className="absolute inset-0 rounded-[10px] bg-accent"
                      transition={pillTransition}
                    />
                  )}
                  <div className="relative z-10">
                    <div className="h-8 w-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-xs">
                      {(convUser.displayName || convUser.username).slice(0, 2).toUpperCase()}
                    </div>
                  </div>
                  <span className="relative z-10 truncate flex-1 text-left">
                    {convUser.displayName || convUser.username}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {isAdmin && (
          <div className="pt-4 space-y-2">
            <ReportsDialog />
          </div>
        )}
      </div>
    </div>
  );
}

function ReportsDialog() {
  const { toast } = useToast();
  const { data: reports = [], isLoading } = useQuery<ReportWithDetails[]>({
    queryKey: ["/api/admin/reports"],
  });

  const resolveMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      await apiRequest("PATCH", `/api/admin/reports/${id}`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/reports"] });
      toast({ title: "Report status updated" });
    },
  });

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" className="w-full justify-start gap-2 text-muted-foreground hover:text-foreground">
          <Shield className="h-4 w-4" />
          Moderation Reports
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-foreground">Pending Reports</DialogTitle>
        </DialogHeader>
        <ScrollArea className="h-[400px] pr-4">
          <div className="space-y-4">
            {isLoading ? (
              <p>Loading reports...</p>
            ) : reports.length === 0 ? (
              <p className="text-center py-8 opacity-50">No reports found</p>
            ) : (
              reports.map((report) => (
                <div key={report.id} className="p-4 bg-muted rounded-[10px]">
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <span className="text-xs text-primary font-bold uppercase">{report.status}</span>
                      <p className="text-sm">
                        <span className="text-foreground font-semibold">{report.reporter.username}</span> reported{" "}
                        {report.targetUser && (
                          <span className="text-foreground font-semibold">{report.targetUser.username}</span>
                        )}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button 
                        size="sm" 
                        variant="ghost" 
                        onClick={() => resolveMutation.mutate({ id: report.id, status: "dismissed" })}
                      >
                        Dismiss
                      </Button>
                      <Button 
                        size="sm" 
                        onClick={() => resolveMutation.mutate({ id: report.id, status: "resolved" })}
                      >
                        Resolve
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm text-foreground italic">"{report.reason}"</p>
                  {report.targetMessage && (
                    <div className="mt-2 p-2 bg-background rounded-lg text-xs">
                      <p className="opacity-50 mb-1">Reported Message:</p>
                      <p>{report.targetMessage.content}</p>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
