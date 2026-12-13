import { useState, useRef, useEffect, KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, Paperclip, X, Loader2, FileText, Image as ImageIcon } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface PendingFile {
  file: File;
  previewUrl?: string;
}

interface MessageInputProps {
  channelName: string;
  onSendMessage: (content: string, attachments?: string[]) => void;
  disabled?: boolean;
}

function isImage(file: File) {
  return file.type.startsWith("image/");
}

export function MessageInput({
  channelName,
  onSendMessage,
  disabled = false,
}: MessageInputProps) {
  const [message, setMessage] = useState("");
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { toast } = useToast();

  // The box grows with the text, up to four lines.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [message]);

  const uploadFile = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append("file", file);
    const token = localStorage.getItem("auth_token") || "";
    const res = await fetch("/api/upload", {
      method: "POST",
      body: formData,
      credentials: "include",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    return data.url;
  };

  const handleSend = async () => {
    if ((!message.trim() && pendingFiles.length === 0) || disabled) return;

    setUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (const pf of pendingFiles) {
        const url = await uploadFile(pf.file);
        uploadedUrls.push(url);
      }

      onSendMessage(message.trim() || (uploadedUrls.length > 0 ? "" : ""), uploadedUrls.length > 0 ? uploadedUrls : undefined);
      setMessage("");
      setPendingFiles([]);
    } catch (error: any) {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  // On phones the Enter key adds a line. The send button sends the message.
  const isPhoneLayout = () =>
    typeof window !== "undefined" &&
    window.matchMedia("(max-width: 639px)").matches;

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    if (isPhoneLayout()) return;
    e.preventDefault();
    handleSend();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const newPending: PendingFile[] = files.map((file) => ({
      file,
      previewUrl: isImage(file) ? URL.createObjectURL(file) : undefined,
    }));
    setPendingFiles((prev) => [...prev, ...newPending]);
    e.target.value = "";
  };

  const removeFile = (index: number) => {
    setPendingFiles((prev) => {
      const updated = [...prev];
      if (updated[index].previewUrl) URL.revokeObjectURL(updated[index].previewUrl!);
      updated.splice(index, 1);
      return updated;
    });
  };

  const isSendDisabled = (!message.trim() && pendingFiles.length === 0) || disabled || uploading;

  return (
    <div
      className="p-4 bg-background"
      style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
    >
      <div className="max-w-4xl mx-auto">
        {pendingFiles.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-3">
            {pendingFiles.map((pf, i) => (
              <div
                key={`${pf.file.name}-${i}`}
                className="relative group flex items-center gap-2 bg-muted rounded-2xl p-2 pr-3"
              >
                {pf.previewUrl ? (
                  <img
                    src={pf.previewUrl}
                    alt={pf.file.name}
                    className="h-14 w-14 object-cover rounded"
                  />
                ) : (
                  <div className="h-14 w-14 flex items-center justify-center bg-background rounded">
                    <FileText className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
                <div className="max-w-[120px]">
                  <p className="text-xs text-foreground truncate">{pf.file.name}</p>
                  <p className="text-xs text-muted-foreground">{(pf.file.size / 1024).toFixed(0)} KB</p>
                </div>
                <button
                  onClick={() => removeFile(i)}
                  className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label={`Remove ${pf.file.name}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex gap-1 items-end bg-accent rounded-3xl p-1.5 transition-shadow focus-within:ring-2 focus-within:ring-inset focus-within:ring-primary/60">
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            multiple
            accept="image/*,.pdf,.txt,.doc,.docx,.zip,.mp4,.mp3"
            onChange={handleFileChange}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || uploading}
            className="flex-shrink-0 text-muted-foreground hover:text-foreground"
            aria-label="Attach a file"
            data-testid="button-attach-file"
          >
            <Paperclip className="h-4 w-4" />
          </Button>
          <Textarea
            ref={textareaRef}
            rows={1}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${channelName ? `#${channelName}` : "..."}`}
            className="resize-none border-0 bg-transparent text-base focus-visible:ring-0 py-2 px-1 min-h-[2.25rem] max-h-32"
            disabled={disabled || uploading}
            data-testid="input-message"
          />
          <Button
            onClick={handleSend}
            disabled={isSendDisabled}
            size="icon"
            className="flex-shrink-0"
            aria-label="Send message"
            data-testid="button-send-message"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
        <p className="hidden sm:block text-xs text-muted-foreground mt-2 text-center">
          Press Enter to send, Shift+Enter for new line
        </p>
      </div>
    </div>
  );
}
