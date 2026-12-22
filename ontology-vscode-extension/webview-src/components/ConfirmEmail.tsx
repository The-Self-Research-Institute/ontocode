import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { appPath } from "../config/demoPrefix";

type Props = {
  emailVerifyToken: string;
  verifyEmailAndLogin: (token: string) => Promise<string>;
  resendVerification: (email: string) => Promise<string>;
  handleGoToLogin: (email: string) => void;
};

export function ConfirmEmail({ emailVerifyToken, verifyEmailAndLogin, resendVerification, handleGoToLogin }: Props) {
  const [emailVerifyStatus, setEmailVerifyStatus] = useState<"confirm" | "verifying" | "success" | "error">(
    "confirm",
  );
  const [emailVerifyError, setEmailVerifyError] = useState<string>("");
  const [verifiedEmail, setVerifiedEmail] = useState<string>("");
  const [verifyResendEmail, setVerifyResendEmail] = useState<string>("");
  const [verifyResendMessage, setVerifyResendMessage] = useState<string>("");
  const [verifyResendError, setVerifyResendError] = useState<string>("");
  const [isVerifyResending, setIsVerifyResending] = useState(false);

  const confirmEmail = () => {
    if (!emailVerifyToken || emailVerifyStatus !== "confirm") return;
    setEmailVerifyStatus("verifying");
    window.history.replaceState({}, "", appPath("/"));
    verifyEmailAndLogin(emailVerifyToken)
      .then((email) => {
        setVerifiedEmail(email);
        setEmailVerifyStatus("success");
      })
      .catch((err: any) => {
        const email = err?.data?.email || "";
        if (email) {
          setVerifiedEmail(email);
          setVerifyResendEmail(email);
        }
        setEmailVerifyStatus("error");
        setEmailVerifyError(err?.message || "Verification failed");
      });
  };

  const handleResendVerification = async () => {
    const email = verifyResendEmail.trim();
    setVerifyResendMessage("");
    setVerifyResendError("");

    if (!email) {
      setVerifyResendError("Enter your email address to resend the verification link.");
      return;
    }

    setIsVerifyResending(true);
    try {
      const message = await resendVerification(email);
      setVerifyResendMessage(message);
    } catch (err) {
      setVerifyResendError(err instanceof Error ? err.message : "Failed to resend verification email");
    } finally {
      setIsVerifyResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-linear-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-purple-500 rounded-full mix-blend-multiply filter blur-xl opacity-20 animate-pulse" />
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-indigo-500 rounded-full mix-blend-multiply filter blur-xl opacity-20 animate-pulse delay-1000" />
      </div>
      <div className="relative bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl shadow-2xl p-8 w-full max-w-md text-center">
        {emailVerifyStatus === "confirm" && (
          <button type="button" onClick={confirmEmail} className="min-h-11 rounded-lg bg-purple-700 px-5 py-3 font-semibold text-white hover:bg-purple-800 focus-visible:ring-2">
            Verify email and sign in
          </button>
        )}
        {emailVerifyStatus === "verifying" && (
          <>
            <Loader2 className="animate-spin mx-auto mb-4 text-purple-400" size={48} />
            <h2 className="text-xl font-bold text-white mb-2">Verifying your email...</h2>
            <p className="text-gray-300 text-sm">Please wait while we verify your account.</p>
          </>
        )}
        {emailVerifyStatus === "success" && (
          <>
            <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Email Verified!</h2>
            <p className="text-gray-300 text-sm mb-1">Your account has been verified successfully.</p>
            {verifiedEmail && (
              <p className="text-purple-300 text-sm font-medium mb-6">{verifiedEmail}</p>
            )}
            <button
              onClick={() => handleGoToLogin(verifiedEmail)}
              className="w-full py-3 px-4 bg-linear-to-r from-purple-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600 text-white rounded-lg text-sm font-medium transition-all duration-300 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
            >
              Continue to OntoCode Studio
            </button>
          </>
        )}
        {emailVerifyStatus === "error" && (
          <>
            <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-white mb-2">Verification Failed</h2>
            <p className="text-red-300 text-sm mb-4">{emailVerifyError}</p>
            <div className="bg-white/5 border border-white/10 rounded-xl p-4 mb-4 text-left">
              <label htmlFor="verify-resend-email" className="block text-xs font-medium text-gray-300 mb-2">
                Resend verification link
              </label>
              <input
                id="verify-resend-email"
                type="email"
                value={verifyResendEmail}
                onChange={(e) => setVerifyResendEmail(e.target.value)}
                placeholder="Enter your email address"
                className="w-full bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
              {verifyResendMessage && (
                <p className="mt-2 text-xs text-green-300">{verifyResendMessage}</p>
              )}
              {verifyResendError && (
                <p className="mt-2 text-xs text-red-300">{verifyResendError}</p>
              )}
              <button
                onClick={handleResendVerification}
                disabled={isVerifyResending}
                className="mt-3 w-full flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium text-white transition-all duration-300 bg-white/10 border border-white/20 hover:bg-white/20 disabled:opacity-60"
              >
                {isVerifyResending ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                {isVerifyResending ? "Sending..." : "Resend Verification Link"}
              </button>
            </div>
            <button
              onClick={() => handleGoToLogin(verifiedEmail)}
              className="px-6 py-2 bg-linear-to-r from-purple-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600 text-white rounded-lg text-sm font-medium"
            >
              Back to Sign In
            </button>
          </>
        )}
      </div>
    </div>
  );
}
