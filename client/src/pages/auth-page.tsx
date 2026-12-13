import { useState, useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useAuth } from "@/hooks/use-auth";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Hash } from "lucide-react";
import { branding } from "@/lib/branding";

type AuthMode = "login" | "register";

const MODES: { value: AuthMode; label: string }[] = [
  { value: "login", label: "Login" },
  { value: "register", label: "Register" },
];

/*
 * Two layers of text sit in the same grid cell, one on top of the other. Only
 * the text fades and blurs between modes, so nothing moves and no box changes
 * size.
 */
function CrossFadeText({
  active,
  duration,
  className,
  children,
}: {
  active: boolean;
  duration: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <motion.span
      aria-hidden={!active}
      animate={{
        opacity: active ? 1 : 0,
        filter: active ? "blur(0px)" : "blur(6px)",
      }}
      transition={{ duration }}
      style={{ pointerEvents: active ? "auto" : "none" }}
      className={`col-start-1 row-start-1 ${className ?? ""}`}
    >
      {children}
    </motion.span>
  );
}

export default function AuthPage() {
  const { user, loginMutation, registerMutation } = useAuth();
  const [, setLocation] = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const [mode, setMode] = useState<AuthMode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (user) {
      setLocation("/");
    }
  }, [user, setLocation]);

  const isLogin = mode === "login";
  const isPending = loginMutation.isPending || registerMutation.isPending;
  const fadeDuration = prefersReducedMotion ? 0 : 0.3;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLogin) {
      loginMutation.mutate({ username, password });
    } else {
      registerMutation.mutate({ username, password });
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-3 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-card">
            <Hash className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{branding.appName}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{branding.tagline}</p>
          </div>
        </div>

        <Card>
          <CardContent className="p-5 sm:p-6">
            {/* Sliding pill switch. The active pill moves between the two tabs. */}
            <div
              role="tablist"
              aria-label="Sign in or create an account"
              className="relative mb-6 grid grid-cols-2 rounded-full bg-background p-1"
            >
              {MODES.map((item) => {
                const active = mode === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={item.value === "login" ? "tab-login" : "tab-register"}
                    onClick={() => setMode(item.value)}
                    className={`relative flex h-8 items-center justify-center rounded-full text-sm font-medium transition-colors duration-200 ${
                      active
                        ? "text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="auth-mode-pill"
                        className="absolute inset-0 rounded-full bg-primary"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 420, damping: 38 }
                        }
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Heading: both texts share one cell, so the block never resizes. */}
              <div className="grid">
                <CrossFadeText active={isLogin} duration={fadeDuration} className="space-y-1">
                  <h2 className="text-lg font-medium">Welcome back</h2>
                  <p className="text-sm text-muted-foreground">
                    Sign in to continue to your channels.
                  </p>
                </CrossFadeText>
                <CrossFadeText active={!isLogin} duration={fadeDuration} className="space-y-1">
                  <h2 className="text-lg font-medium">Create an account</h2>
                  <p className="text-sm text-muted-foreground">
                    Pick a name and join the conversation.
                  </p>
                </CrossFadeText>
              </div>

              {/* The boxes stay still. Only the hint text inside them fades. */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="auth-username">Username</Label>
                  <div className="relative">
                    <Input
                      id="auth-username"
                      type="text"
                      autoComplete="username"
                      placeholder=""
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      disabled={isPending}
                      data-testid={isLogin ? "input-login-username" : "input-register-username"}
                    />
                    {!username && (
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-muted-foreground/60 ${
                          isPending ? "opacity-50" : ""
                        }`}
                      >
                        <span className="grid">
                          <CrossFadeText
                            active={isLogin}
                            duration={fadeDuration}
                            className="whitespace-nowrap"
                          >
                            Enter your username
                          </CrossFadeText>
                          <CrossFadeText
                            active={!isLogin}
                            duration={fadeDuration}
                            className="whitespace-nowrap"
                          >
                            Choose a username
                          </CrossFadeText>
                        </span>
                      </span>
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="auth-password">Password</Label>
                  <div className="relative">
                    <Input
                      id="auth-password"
                      type="password"
                      autoComplete={isLogin ? "current-password" : "new-password"}
                      placeholder=""
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={isPending}
                      data-testid={isLogin ? "input-login-password" : "input-register-password"}
                    />
                    {!password && (
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-muted-foreground/60 ${
                          isPending ? "opacity-50" : ""
                        }`}
                      >
                        <span className="grid">
                          <CrossFadeText
                            active={isLogin}
                            duration={fadeDuration}
                            className="whitespace-nowrap"
                          >
                            Enter your password
                          </CrossFadeText>
                          <CrossFadeText
                            active={!isLogin}
                            duration={fadeDuration}
                            className="whitespace-nowrap"
                          >
                            Create a password
                          </CrossFadeText>
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={!username || !password || isPending}
                data-testid={isLogin ? "button-login" : "button-register"}
              >
                {/* The button keeps its size; only its label fades. */}
                <span className="grid place-items-center">
                  <CrossFadeText active={isLogin} duration={fadeDuration} className="whitespace-nowrap">
                    {loginMutation.isPending ? "Signing in..." : "Sign in"}
                  </CrossFadeText>
                  <CrossFadeText active={!isLogin} duration={fadeDuration} className="whitespace-nowrap">
                    {registerMutation.isPending ? "Creating account..." : "Create account"}
                  </CrossFadeText>
                </span>
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground">
          {branding.description}
        </p>
      </div>
    </div>
  );
}
