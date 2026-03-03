import { useState, useMemo } from "react";
import { useAuth } from "@/lib/auth";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { ArrowRight, Shield, Users, UserPlus, CheckCircle, Eye, EyeOff, Quote, Smartphone, Loader2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import logoImage from "@assets/photo_2026-02-21_22-27-22_1771730876547.jpg";

const LOGIN_MESSAGES = [
  "Success is not final, failure is not fatal: it is the courage to continue that counts.",
  "The only way to do great work is to love what you do.",
  "Believe you can and you're halfway there.",
  "Every accomplishment starts with the decision to try.",
  "The future belongs to those who believe in the beauty of their dreams.",
  "Hard work beats talent when talent doesn't work hard.",
  "Your potential is unlimited. Go do what you were created to do.",
  "Don't watch the clock; do what it does. Keep going.",
  "Great things never come from comfort zones.",
  "Dream big. Work hard. Stay focused. Stay humble.",
  "Opportunities don't happen. You create them.",
  "The secret of getting ahead is getting started.",
  "It always seems impossible until it's done.",
  "What you do today can improve all your tomorrows.",
  "Don't limit your challenges. Challenge your limits.",
  "Push yourself, because no one else is going to do it for you.",
  "Wake up with determination. Go to bed with satisfaction.",
  "Little things make big days.",
  "Stay patient and trust your journey.",
  "Work hard in silence, let your success be your noise.",
  "A positive mindset brings positive things.",
  "Be so good they can't ignore you.",
  "You don't have to be perfect to be amazing.",
  "Keep going. Everything you need will come to you at the perfect time.",
];

type LoginMode = "select" | "admin" | "team_member" | "request_account" | "request_submitted" | "phone_signup";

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
  const dailyMessage = useMemo(() => {
    return LOGIN_MESSAGES[Math.floor(Math.random() * LOGIN_MESSAGES.length)];
  }, []);
  const [reqUsername, setReqUsername] = useState("");
  const [reqName, setReqName] = useState("");
  const [reqPosition, setReqPosition] = useState("");
  const [reqCustomPosition, setReqCustomPosition] = useState("");
  const [reqPassword, setReqPassword] = useState("");
  const [reqTeamType, setReqTeamType] = useState<"us" | "nigerian">("us");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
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
      const finalPosition = reqPosition === "Other" ? reqCustomPosition : reqPosition;
      await apiRequest("POST", "/api/account-requests", {
        username: reqUsername,
        name: reqName,
        position: finalPosition,
        password: reqPassword,
        teamType: reqTeamType,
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

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSendingOtp(true);
    try {
      await apiRequest("POST", "/api/auth/send-otp", { phoneNumber });
      setOtpSent(true);
      toast({
        title: "Code Sent",
        description: "A verification code has been sent to your phone.",
      });
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || "Failed to send verification code",
        variant: "destructive",
      });
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsVerifyingOtp(true);
    try {
      await apiRequest("POST", "/api/auth/verify-otp", { phoneNumber, code: otpCode });
      queryClient.clear();
      await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      navigate("/");
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || "Verification failed",
        variant: "destructive",
      });
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const resetForm = () => {
    setUsername("");
    setPassword("");
    setReqUsername("");
    setReqName("");
    setReqPosition("");
    setReqPassword("");
    setPhoneNumber("");
    setOtpCode("");
    setOtpSent(false);
    setMode("select");
  };

  return (
    <div className="min-h-screen bg-black flex">
      <div className="hidden lg:flex flex-1 bg-black items-center justify-center p-12">
        <div className="max-w-lg text-center flex flex-col items-center">
          <img src={logoImage} alt="Mirola Enterprises" className="w-72 mb-8" />
          <h1 className="text-4xl font-bold tracking-tight text-white mb-3">MIRODATA</h1>
          <p className="text-lg text-gray-400 leading-relaxed mb-10">
            The hub for all MIROLA ENTERPRISES data
          </p>
          <div className="border border-red-600/20 rounded-lg p-5 bg-red-600/5 max-w-md">
            <div className="flex items-start gap-3">
              <Quote className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm italic text-gray-300 leading-relaxed" data-testid="text-login-motivational">
                  "{dailyMessage}"
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 bg-zinc-950">
        {mode === "select" && (
          <div className="w-full max-w-md space-y-6">
            <div className="text-center">
              <div className="flex flex-col items-center gap-2 mb-4 lg:hidden">
                <img src={logoImage} alt="Mirola Enterprises" className="w-32 mb-2 rounded-md" />
                <span className="text-xl font-bold text-white">MIRODATA</span>
                <p className="text-sm text-gray-400">The hub for all MIROLA ENTERPRISES data</p>
                <div className="border border-red-600/20 rounded-lg p-3 bg-red-600/5 mt-2 max-w-sm">
                  <p className="text-xs italic text-gray-400 leading-relaxed">"{dailyMessage}"</p>
                </div>
              </div>
              <h2 className="text-2xl font-bold text-white" data-testid="text-select-heading">Sign in to MIRODATA</h2>
              <p className="text-gray-400 mt-1">Choose your login type to continue</p>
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

            <Card
              className="cursor-pointer transition-all hover:border-red-600 hover:shadow-lg hover:shadow-red-600/10"
              onClick={() => setMode("phone_signup")}
              data-testid="card-phone-signup"
            >
              <CardContent className="flex items-center gap-4 p-6">
                <div className="w-12 h-12 rounded-lg bg-red-600/10 flex items-center justify-center shrink-0">
                  <Smartphone className="w-6 h-6 text-red-600" />
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-lg">Sign Up with Phone</h3>
                  <p className="text-sm text-muted-foreground">Quick signup using your US phone number</p>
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
                  <Label>Which team are you joining?</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      className={`p-3 rounded-lg border-2 text-center transition-all ${
                        reqTeamType === "us"
                          ? "border-red-600 bg-red-600/10 text-foreground"
                          : "border-muted hover:border-muted-foreground/30 text-muted-foreground"
                      }`}
                      onClick={() => { setReqTeamType("us"); setReqPosition(""); setReqCustomPosition(""); }}
                      data-testid="button-team-us"
                    >
                      <span className="text-lg">🇺🇸</span>
                      <p className="text-sm font-medium mt-1">US Team</p>
                    </button>
                    <button
                      type="button"
                      className={`p-3 rounded-lg border-2 text-center transition-all ${
                        reqTeamType === "nigerian"
                          ? "border-green-600 bg-green-600/10 text-foreground"
                          : "border-muted hover:border-muted-foreground/30 text-muted-foreground"
                      }`}
                      onClick={() => { setReqTeamType("nigerian"); setReqPosition(""); setReqCustomPosition(""); }}
                      data-testid="button-team-nigerian"
                    >
                      <span className="text-lg">🇳🇬</span>
                      <p className="text-sm font-medium mt-1">Nigerian Team</p>
                    </button>
                  </div>
                </div>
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
                  <select
                    id="req-position"
                    data-testid="input-req-position"
                    value={reqPosition}
                    onChange={(e) => setReqPosition(e.target.value)}
                    required
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  >
                    <option value="">Select your position...</option>
                    <option value="Appointment Setter">Appointment Setter</option>
                    <option value="Virtual Assistant">Virtual Assistant</option>
                    <option value="Data Curator">Data Curator</option>
                    <option value="Lead Appointment Setter">Lead Appointment Setter</option>
                    <option value="Human Resources">Human Resources</option>
                    <option value="Data Caller">Data Caller</option>
                    <option value="Other">Other</option>
                  </select>
                  {reqPosition === "Other" && (
                    <Input
                      data-testid="input-req-position-custom"
                      value={reqCustomPosition}
                      onChange={(e) => setReqCustomPosition(e.target.value)}
                      placeholder="Enter your position..."
                      required
                    />
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="req-username">Username</Label>
                  <Input
                    id="req-username"
                    data-testid="input-req-username"
                    value={reqUsername}
                    onChange={(e) => setReqUsername(e.target.value.replace(/\s/g, ""))}
                    placeholder="Choose a username (no spaces)"
                    required
                    minLength={3}
                  />
                  {reqUsername && /\s/.test(reqUsername) && (
                    <p className="text-xs text-destructive">Username cannot contain spaces</p>
                  )}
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

        {mode === "phone_signup" && (
          <Card className="w-full max-w-md">
            <CardHeader className="text-center">
              <div className="flex items-center justify-center gap-2 mb-2 lg:hidden">
                <img src={logoImage} alt="Mirola Enterprises" className="w-10 h-10 rounded-md object-cover" />
                <span className="text-xl font-bold">MIRODATA</span>
              </div>
              <div className="flex items-center justify-center mb-2">
                <div className="w-10 h-10 rounded-lg bg-red-600/10 flex items-center justify-center">
                  <Smartphone className="w-5 h-5 text-red-600" />
                </div>
              </div>
              <CardTitle className="text-2xl" data-testid="text-phone-signup-heading">
                {otpSent ? "Enter Verification Code" : "Sign Up with Phone"}
              </CardTitle>
              <CardDescription>
                {otpSent
                  ? "Enter the 6-digit code sent to your phone"
                  : "Enter your US phone number to receive a verification code"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!otpSent ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone Number</Label>
                    <div className="flex gap-2">
                      <div className="flex items-center px-3 rounded-md border bg-muted text-sm font-medium shrink-0">
                        +1
                      </div>
                      <Input
                        id="phone"
                        type="tel"
                        data-testid="input-phone"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value.replace(/[^\d]/g, "").slice(0, 10))}
                        placeholder="(555) 123-4567"
                        required
                        autoFocus
                        maxLength={10}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">US phone numbers only. You will receive an SMS with a verification code.</p>
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={isSendingOtp || phoneNumber.length !== 10}
                    data-testid="button-send-otp"
                  >
                    {isSendingOtp ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Sending Code...
                      </>
                    ) : (
                      <>
                        Send Verification Code
                        <ArrowRight className="w-4 h-4 ml-2" />
                      </>
                    )}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="otp-code">Verification Code</Label>
                    <Input
                      id="otp-code"
                      type="text"
                      inputMode="numeric"
                      data-testid="input-otp-code"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
                      placeholder="Enter 6-digit code"
                      required
                      autoFocus
                      maxLength={6}
                      className="text-center text-2xl tracking-[0.5em] font-mono"
                    />
                    <p className="text-xs text-muted-foreground">Code sent to +1{phoneNumber}. Expires in 5 minutes.</p>
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={isVerifyingOtp || otpCode.length !== 6}
                    data-testid="button-verify-otp"
                  >
                    {isVerifyingOtp ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Verifying...
                      </>
                    ) : (
                      <>
                        Verify & Sign In
                        <ArrowRight className="w-4 h-4 ml-2" />
                      </>
                    )}
                  </Button>
                  <button
                    type="button"
                    className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
                    onClick={() => { setOtpSent(false); setOtpCode(""); }}
                    data-testid="button-resend-otp"
                  >
                    Didn't receive a code? Send again
                  </button>
                </form>
              )}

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
