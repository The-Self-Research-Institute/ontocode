import React, { useState } from "react";
import { useAuth } from "../custom-hook/useAuth";
import { Loader2, ArrowLeft, Mail, Bug } from "lucide-react";
import { openFeedbackPage } from "../utils/feedback";

interface ForgotPasswordFormProps {
  onBackToLogin: () => void;
  onResetTokenReceived: () => void;
}

const ForgotPasswordForm = ({ onBackToLogin, onResetTokenReceived }: ForgotPasswordFormProps) => {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const { forgotPassword } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");
    setSuccessMessage("");
    try {
      const msg = await forgotPassword(email);
      setSuccessMessage(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen min-h-dvh bg-linear-to-br from-slate-900 via-purple-900 to-slate-900 flex p-4 pb-20 sm:pb-4 overflow-y-auto">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-purple-500 rounded-full mix-blend-multiply filter blur-xl opacity-20 animate-pulse"></div>
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-indigo-500 rounded-full mix-blend-multiply filter blur-xl opacity-20 animate-pulse delay-1000"></div>
      </div>

      <div className="relative bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl shadow-2xl p-5 sm:p-6 w-full max-w-md m-auto">
        <div className="text-center mb-5">
          <div className="w-12 h-12 bg-purple-500/20 rounded-full flex items-center justify-center mx-auto mb-3">
            <Mail size={24} className="text-purple-400" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white mb-1">Forgot Password?</h2>
          <p className="text-gray-300 text-sm">
            Enter your email address and we'll send you a link to reset your password.
          </p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-400/30 text-red-400 px-4 py-3 rounded-lg mb-6 text-sm backdrop-blur-xs">
            {error}
          </div>
        )}

        {successMessage && (
          <div className="bg-green-500/10 border border-green-400/30 text-green-400 px-4 py-3 rounded-lg mb-6 text-sm backdrop-blur-xs">
            <p>{successMessage}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="forgot-email" className="block text-sm font-medium text-gray-200 mb-1">
              Email Address
            </label>
            <input
              type="email"
              id="forgot-email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={isLoading}
              className="w-full px-4 py-2 bg-white/5 border border-white/20 rounded-lg shadow-xs placeholder-gray-400 focus:outline-hidden focus:ring-2 focus:ring-purple-500 text-white"
              placeholder="Enter your email address"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className={`w-full flex items-center justify-center py-2.5 px-4 rounded-lg text-sm font-medium text-white transition-all duration-300 ${
              isLoading
                ? "bg-purple-400 cursor-not-allowed"
                : "bg-linear-to-r from-purple-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
            }`}
          >
            {isLoading ? <Loader2 className="animate-spin" /> : "Send Reset Link"}
          </button>
        </form>

        <div className="mt-5 text-center">
          <button
            onClick={onBackToLogin}
            className="flex items-center justify-center gap-2 w-full text-gray-400 hover:text-gray-300 text-sm"
          >
            <ArrowLeft size={16} />
            Back to Sign In
          </button>
        </div>
      </div>

      {/* Report Issue floating button */}
      <button
        onClick={() => openFeedbackPage("bug")}
        className="fixed bottom-4 right-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-medium text-white transition-colors backdrop-blur-xs z-50"
        title="Report an issue"
      >
        <Bug size={14} />
        Report Issue
      </button>

    </div>
  );
};

export default ForgotPasswordForm;
