import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Coffee, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const fieldClass =
  "w-full px-4 py-2.5 bg-slate-700 border border-slate-600 rounded-lg text-white placeholder-slate-400 " +
  "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm";

export default function Login() {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  // Whether sign-up is offered is the server's decision: it is open for the
  // very first account (which becomes the administrator) and otherwise only
  // when the operator has enabled it.
  const [status, setStatus] = useState({ registrationOpen: false, firstRun: false });
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/auth/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setStatus(data);
        if (data.firstRun) setMode("register");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const registering = mode === "register";

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (registering) await register(name.trim(), email.trim(), password);
      else await login(email.trim(), password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function switchMode(next) {
    setMode(next);
    setError("");
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-blue-600 rounded-2xl mb-4 shadow-lg">
            <Coffee size={32} className="text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white">InsightBrew</h1>
          <p className="text-slate-400 mt-1 text-sm">Sales analytics and operations for cafes</p>
        </div>

        <div className="bg-slate-800 rounded-2xl shadow-2xl border border-slate-700 p-8">
          <h2 className="text-xl font-semibold text-white">
            {status.firstRun
              ? "Create the administrator account"
              : registering
                ? "Create an account"
                : "Sign in to your account"}
          </h2>
          {status.firstRun && (
            <p className="flex items-start gap-2 text-sm text-slate-300 mt-2">
              <ShieldCheck size={16} className="text-blue-400 mt-0.5 shrink-0" />
              No accounts exist yet. The first account has full access; sign-up closes once it is created.
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-sm"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 mt-6">
            {registering && (
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-slate-300 mb-1.5">
                  Full name
                </label>
                <input
                  id="name"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  minLength={2}
                  maxLength={200}
                  autoComplete="name"
                  className={fieldClass}
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-300 mb-1.5">
                Email address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoComplete="email"
                placeholder="you@example.com"
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={registering ? 8 : undefined}
                  autoComplete={registering ? "new-password" : "current-password"}
                  className={`${fieldClass} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {registering && (
                <p className="text-xs text-slate-400 mt-1.5">
                  At least 8 characters. Common passwords are not accepted.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:cursor-not-allowed text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 mt-2"
            >
              {loading && <Loader2 size={16} className="animate-spin" />}
              {registering ? "Create account" : "Sign in"}
            </button>
          </form>

          {status.registrationOpen && !status.firstRun && (
            <p className="mt-6 text-center text-sm text-slate-400">
              {registering ? "Already have an account? " : "Need an account? "}
              <button
                type="button"
                onClick={() => switchMode(registering ? "login" : "register")}
                className="text-blue-400 hover:text-blue-300 font-medium"
              >
                {registering ? "Sign in" : "Sign up"}
              </button>
            </p>
          )}
        </div>

        <p className="text-center text-sm text-slate-500 mt-6">
          Team member?{" "}
          <Link to="/staff_login" className="text-slate-300 hover:text-white underline underline-offset-2">
            Go to the staff portal
          </Link>
        </p>
      </div>
    </div>
  );
}
