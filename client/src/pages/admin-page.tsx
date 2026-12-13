import { useQuery, useMutation } from "@tanstack/react-query";
import { User, ModerationLogWithUser } from "@shared/schema";
import { queryClient, apiRequest } from "@/lib/queryClient";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Trash2, Shield, User as UserIcon, ChevronLeft } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Link, Redirect } from "wouter";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { formatDistanceToNow } from "date-fns";

export default function AdminPage() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();

  const { data: users, isLoading: usersLoading } = useQuery<User[]>({
    queryKey: ["/api/admin/users"],
  });

  const { data: logs, isLoading: logsLoading } = useQuery<ModerationLogWithUser[]>({
    queryKey: ["/api/admin/logs"],
  });

  const updateRoleMutation = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: string }) => {
      const res = await apiRequest("PATCH", `/api/admin/users/${userId}/role`, { role });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({ title: "Role updated successfully" });
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to update role",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (userId: string) => {
      await apiRequest("DELETE", `/api/admin/users/${userId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({ title: "User deleted successfully" });
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to delete user",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const isRestricted = (user: User) =>
    Boolean(user.isBanned) ||
    Boolean(user.timeoutUntil && new Date(user.timeoutUntil) > new Date());

  const clearRestriction = async (user: User) => {
    if (user.isBanned) {
      if (!confirm(`Unban ${user.username}?`)) return;
      await apiRequest("POST", `/api/admin/users/${user.id}/unban`, {});
    } else {
      if (!confirm(`Remove timeout for ${user.username}?`)) return;
      await apiRequest("POST", `/api/admin/users/${user.id}/untimeout`, {});
    }
    queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
  };

  const removeUser = (user: User) => {
    if (confirm(`Are you sure you want to delete ${user.username}?`)) {
      deleteUserMutation.mutate(user.id);
    }
  };

  const renderRoleSelect = (user: User, className = "") => (
    <Select
      defaultValue={user.role}
      onValueChange={(role) =>
        updateRoleMutation.mutate({ userId: user.id, role })
      }
      disabled={user.id === currentUser?.id || updateRoleMutation.isPending}
    >
      <SelectTrigger className={`h-8 ${className || "w-[140px]"}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="user">User</SelectItem>
        <SelectItem value="moderator">Moderator</SelectItem>
        <SelectItem value="admin">Admin</SelectItem>
      </SelectContent>
    </Select>
  );

  const renderActions = (user: User, withLabels = false) => (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size={withLabels ? "sm" : "icon"}
        className="text-primary hover:text-primary hover:bg-primary/10"
        onClick={() => clearRestriction(user)}
        disabled={!isRestricted(user)}
        aria-label={user.isBanned ? "Unban user" : "Remove timeout"}
      >
        <Shield className="h-4 w-4" />
        {withLabels && (
          <span className="ml-2">{user.isBanned ? "Unban" : "Remove timeout"}</span>
        )}
      </Button>
      <Button
        variant="ghost"
        size={withLabels ? "sm" : "icon"}
        className="text-destructive hover:text-destructive hover:bg-destructive/10"
        disabled={user.id === currentUser?.id || deleteUserMutation.isPending}
        onClick={() => removeUser(user)}
        aria-label="Delete user"
      >
        <Trash2 className="h-4 w-4" />
        {withLabels && <span className="ml-2">Delete</span>}
      </Button>
    </div>
  );

  if (currentUser?.role !== "admin") {
    return <Redirect to="/" />;
  }

  if (usersLoading || logsLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="container mx-auto py-6 sm:py-8 px-4">
      <div className="mb-6 flex items-center gap-3">
        <Link href="/">
          <Button variant="ghost" size="icon" aria-label="Back to chat">
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Admin</h1>
          <p className="text-sm text-muted-foreground">Manage users, roles and moderation logs</p>
        </div>
      </div>

      <Tabs defaultValue="users" className="space-y-4">
        <TabsList>
          <TabsTrigger value="users">User Management</TabsTrigger>
          <TabsTrigger value="logs">Moderation Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="users" className="space-y-4 animate-in fade-in-0 duration-150">
          {/* Phones: one card per user, so every control stays on screen */}
          <div className="space-y-3 sm:hidden">
            {users?.length ? (
              users.map((user) => (
                <div key={user.id} className="space-y-3 rounded-[10px] bg-muted p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
                        <UserIcon className="h-4 w-4 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {user.displayName || user.username}
                        </p>
                        <p className="truncate text-sm text-muted-foreground">
                          @{user.username}
                        </p>
                      </div>
                    </div>
                    {isRestricted(user) && (
                      <Badge variant="destructive">
                        {user.isBanned ? "Banned" : "Timed out"}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs uppercase tracking-wide text-muted-foreground">
                      Role
                    </span>
                    {renderRoleSelect(user, "w-[150px]")}
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-3">
                    {renderActions(user, true)}
                  </div>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-muted-foreground">No users found</p>
            )}
          </div>

          {/* Tablets and desktops: the table */}
          <div className="hidden border rounded-lg overflow-hidden bg-card sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Username</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users?.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                          <UserIcon className="h-4 w-4 text-primary" />
                        </div>
                        <span className="font-medium">
                          {user.displayName || user.username}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      @{user.username}
                    </TableCell>
                    <TableCell>{renderRoleSelect(user)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end">{renderActions(user)}</div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="logs" className="animate-in fade-in-0 duration-150">
          {/* Phones: one card per log entry */}
          <div className="space-y-3 sm:hidden">
            {logs?.length ? (
              logs.map((log) => (
                <div key={log.id} className="space-y-2 rounded-[10px] bg-muted p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium capitalize">
                      {log.action.replace("_", " ")}
                    </span>
                    <span className="flex-shrink-0 text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(log.createdAt), { addSuffix: true })}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {log.admin.displayName || log.admin.username}
                  </p>
                  {log.reason && <p className="text-sm">{log.reason}</p>}
                  <p className="break-all font-mono text-xs text-muted-foreground">
                    Target: {log.targetId}
                  </p>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-muted-foreground">
                No moderation logs found
              </p>
            )}
          </div>

          <div className="hidden border rounded-lg overflow-hidden bg-card sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Target ID</TableHead>
                  <TableHead>Moderator</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs?.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="capitalize font-medium">
                      {log.action.replace("_", " ")}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {log.targetId}
                    </TableCell>
                    <TableCell>
                      {log.admin.displayName || log.admin.username}
                    </TableCell>
                    <TableCell className="max-w-xs truncate">
                      {log.reason}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatDistanceToNow(new Date(log.createdAt), { addSuffix: true })}
                    </TableCell>
                  </TableRow>
                ))}
                {!logs?.length && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                      No moderation logs found
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
