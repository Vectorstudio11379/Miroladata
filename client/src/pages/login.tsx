import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { ArrowRight, Shield, Users, UserPlus, CheckCircle, Eye, EyeOff } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import logoImage from "@assets/photo_2026-02-21_22-27-22_1771730876547.jpg";

type LoginMode = "select" | "admin" | "team_member" | "request_account" | "request_submitted";

function PasswordInput({ id, value, onChange, placeholder, required, minLength, "data-testid": testId }: {
  id: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  "data-testid"?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? "text" : "password"}
        data-testid={testId}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        minLength={minLength}
        className="pr-10"
      />
      <button
        type="button"
        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors p-1"
        onClick={() => setShow(!show)}
        tabIndex={-1}
        data-testid={`${testId}-toggle`}
      >
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}

export default function LoginPage() {
  const [mode, setMode] = useState<LoginMode>("select");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [reqUsername, setReqUsername] = useState("");
  const [reqName, setReqName] = useState("");
  const [reqPosition, setReqPosition] = useState("");
  const [reqPassword, setReqPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { login } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await login(username, password);
      navigate("/");
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || "Invalid credentials",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await apiRequest("POST", "/api/account-requests", {
        username: reqUsername,
        name: reqName,
        position: reqPosition,
        password: reqPassword,
      });
      setMode("request_submitted");
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || "Failed to submit request",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setUsername("");
    setPassword("");
    setReqUsername("");
    setReqName("");
    setReqPosition("");
    setReqPassword("");
    setMode("select");
  };

  return (
    <div className="min-h-screen bg-background flex">
      <div className="hidden lg:flex flex-1 bg-black items-center justify-center p-12">
        <div className="max-w-lg">
          <img src={logoImage} alt="Mirola Enterprises" className="w-48 mb-8" />
          <h1 className="text-3xl font-bold tracking-tight text-white mb-2">MIRODATA</h1>
          <p className="text-lg text-gray-400 leading-relaxed mb-6">
            Your internal lead management platform. Upload, screen, and manage lead lists with automatic data quality checks.
          </p>
          <div className="space-y-4">
            {[
              "Spreadsheet-like editing with inline cell editing",
              "Automatic CSV screening with custom rules",
              "Smart duplicate detection across locations",
              "Clean vs Flagged row separation",
            ].map((feature, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
                <span className="text-sm text-gray-400">{feature}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6">
        {mode === "select" && (
          <div className="w-full max-w-md space-y-6">
            <div className="text-center">
              <div className="flex items-center justify-center gap-2 mb-4 lg:hidden">
                <img src={logoImage} alt="Mirola Enterprises" className="w-10 h-10 rounded-md object-cover" />
                <span className="text-xl font-bold">MIRODATA</span>
              </div>
              <h2 className="text-2xl font-bold" data-testid="text-select-heading">Sign in to MIRODATA</h2>
              <p className="text-muted-foreground mt-1">Choose your login type to continue</p>
            </div>

            <Card
              className="cursor-pointer transition-all hover:border-red-600 hover:shadow-lg hover:shadow-red-600/10"
              onClick={() => setMode("admin")}
              data-testid="card-admin-login"
            >
              <CardContent className="flex items-center gap-4 p-6">
                <div className="w-12 h-12 rounded-lg bg-red-600/10 flex items-center justify-center shrink-0">
                  <Shield className="w-6 h-6 text-red-600" />
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-lg">Admin Login</h3>
                  <p className="text-sm text-muted-foreground">Full access to all sections, tables, and settings</p>
                </div>
                <ArrowRight className="w-5 h-5 text-muted-foreground" />
              </CardContent>
            </Card>

            <Card
              className="cursor-pointer transition-all hover:border-red-600 hover:shadow-lg hover:shadow-red-600/10"
              onClick={() => setMode("team_member")}
              data-testid="card-team-login"
            >
              <CardContent className="flex items-center gap-4 p-6">
                <div className="w-12 h-12 rounded-lg bg-red-600/10 flex items-center justify-center shrink-0">
                  <Users className="w-6 h-6 text-red-600" />
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-lg">Team Member Login</h3>
                  <p className="text-sm text-muted-foreground">Access assigned sections and tables</p>
                </div>
                <ArrowRight className="w-5 h-5 text-muted-foreground" />
              </CardContent>
            </Card>
          </div>
        )}

        {(mode === "admin" || mode === "team_member") && (
          <Card className="w-full max-w-md">
            <CardHeader className="text-center">
              <div className="flex items-center justify-center gap-2 mb-2 lg:hidden">
                <img src={logoImage} alt="Mirola Enterprises" className="w-10 h-10 rounded-md object-cover" />
                <span className="text-xl font-bold">MIRODATA</span>
              </div>
              <div className="flex items-center justify-center mb-2">
                <div className="w-10 h-10 rounded-lg bg-red-600/10 flex items-center justify-center">
                  {mode === "admin" ? (
                    <Shield className="w-5 h-5 text-red-600" />
                  ) : (
                    <Users className="w-5 h-5 text-red-600" />
                  )}
                </div>
              </div>
              <CardTitle className="text-2xl" data-testid="text-login-heading">
                {mode === "admin" ? "Admin Login" : "Team Member Login"}
              </CardTitle>
              <CardDescription>
                {mode === "admin"
                  ? "Sign in with your admin credentials"
                  : "Sign in with your team member credentials"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="username">Username</Label>
                  <Input
                    id="username"
                    data-testid="input-username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username"
                    required
                    autoFocus
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <PasswordInput
                    id="password"
                    data-testid="input-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    minLength={6}
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={isSubmitting}
                  data-testid="button-submit"
                >
                  {isSubmitting ? "Signing in..." : "Sign In"}
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </form>

              <div className="mt-6 space-y-3 text-center">
                {mode === "team_member" && (
                  <button
                    type="button"
                    className="text-sm text-red-500 hover:text-red-400 transition-colors font-medium"
                    onClick={() => { resetForm(); setMode("request_account"); }}
                    data-testid="button-request-account"
                  >
                    Don't have an account? Request one
                  </button>
                )}
                <div>
                  <button
                    type="button"
                    className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                    onClick={resetForm}
                    data-testid="button-back-select"
                  >
                    &larr; Back to login selection
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {mode === "request_account" && (
          <Card className="w-full max-w-md">
            <CardHeader className="text-center">
              <div className="flex items-center justify-center gap-2 mb-2 lg:hidden">
                <img src={logoImage} alt="Mirola Enterprises" className="w-10 h-10 rounded-md object-cover" />
                <span className="text-xl font-bold">MIRODATA</span>
              </div>
              <div className="flex items-center justify-center mb-2">
                <div className="w-10 h-10 rounded-lg bg-red-600/10 flex items-center justify-center">
                  <UserPlus className="w-5 h-5 text-red-600" />
                </div>
              </div>
              <CardTitle className="text-2xl" data-testid="text-request-heading">Request an Account</CardTitle>
              <CardDescription>
                Submit your details. An admin will review and approve your request.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleRequestAccount} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="req-name">Full Name</Label>
                  <Input
                    id="req-name"
                    data-testid="input-req-name"
                    value={reqName}
                    onChange={(e) => setReqName(e.target.value)}
                    placeholder="Your full name"
                    required
                    autoFocus
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="req-position">Position in Company</Label>
                  <Input
                    id="req-position"
                    data-testid="input-req-position"
                    value={reqPosition}
                    onChange={(e) => setReqPosition(e.target.value)}
                    placeholder="e.g. Sales Manager, Data Entry, etc."
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="req-username">Username</Label>
                  <Input
                    id="req-username"
                    data-testid="input-req-username"
                    value={reqUsername}
                    onChange={(e) => setReqUsername(e.target.value)}
                    placeholder="Choose a username"
                    required
                    minLength={3}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="req-password">Password</Label>
                  <PasswordInput
                    id="req-password"
                    data-testid="input-req-password"
                    value={reqPassword}
                    onChange={(e) => setReqPassword(e.target.value)}
                    placeholder="Choose a password (min 6 characters)"
                    required
                    minLength={6}
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={isSubmitting}
                  data-testid="button-submit-request"
                >
                  {isSubmitting ? "Submitting..." : "Submit Request"}
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </form>
              <div className="mt-6 text-center">
                <button
                  type="button"
                  className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                  onClick={resetForm}
                  data-testid="button-back-select"
                >
                  &larr; Back to login selection
                </button>
              </div>
            </CardContent>
          </Card>
        )}

        {mode === "request_submitted" && (
          <Card className="w-full max-w-md">
            <CardContent className="p-8 text-center space-y-4">
              <div className="flex items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center">
                  <CheckCircle className="w-8 h-8 text-green-500" />
                </div>
              </div>
              <h2 className="text-xl font-bold" data-testid="text-request-success">Request Submitted!</h2>
              <p className="text-muted-foreground">
                Your account request has been sent to the admin for review. You'll be able to sign in once your request is approved.
              </p>
              <Button
                variant="outline"
                onClick={resetForm}
                className="mt-4"
                data-testid="button-back-login"
              >
                Back to Login
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
