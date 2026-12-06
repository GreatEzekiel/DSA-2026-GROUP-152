import { useState } from "react";

const fieldClass =
  "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10";

const ROLE_CONTENT = {
  ATTENDEE: {
    label: "Attendee",
    heading: "Your next event awaits.",
    description: "Sign in to discover events and manage your own bookings.",
    registrationDescription: "Create a personal account to book events and see only your own tickets.",
  },
  ORGANIZER: {
    label: "Organizer",
    heading: "Bring your event to life.",
    description: "Sign in to publish events and manage your ticket tiers.",
    registrationDescription: "Submit your organization details. A Platform Operator will review your request before you can manage events.",
  },
  STAFF: {
    label: "Event staff",
    heading: "Ready for check-in.",
    description: "Sign in to check in guests for events assigned to you.",
    registrationDescription: "Request Staff access. A Platform Operator must approve your account and assign at least one event before check-in is available.",
  },
  OPERATOR: {
    label: "Platform operator",
    heading: "Manage EventPulse.",
    description: "Sign in to manage platform access and operations.",
  },
};

const ROLE_DEMO = {
  ATTENDEE: {
    email: "attendeedemo@example.test",
    password: "Attendee-Demo-2026!N7",
  },
  ORGANIZER: {
    email: "organizerdemo@example.test",
    password: "Organizer-Demo-2026!R4",
  },
  STAFF: {
    email: "staffdemo@example.test",
    password: "Staff-Demo-2026!T9",
  },
  OPERATOR: {
    email: "operatordemo@example.test",
    password: "Operator-Demo-2026!K2",
  },
};

export default function LoginPage({
  role = "ATTENDEE",
  api,
  onAuthenticated,
  onHome,
}) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorText, setErrorText] = useState("");
  const [statusText, setStatusText] = useState("");
  const [busy, setBusy] = useState(false);
  const isRegistering = role !== "OPERATOR" && mode === "register";
  const roleContent = ROLE_CONTENT[role] ?? ROLE_CONTENT.ATTENDEE;

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorText("");
    setStatusText("");
    if (isRegistering && password !== confirmPassword) {
      setErrorText("Your passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const cleanEmail = email.trim().replace(/[\u200B\u00A0]/g, "");
      if (!cleanEmail) {
        setErrorText("Please enter your email address.");
        return;
      }
      if (!password) {
        setErrorText("Please enter your password.");
        return;
      }

      const result = isRegistering
        ? await api.register({
            name: name.trim(),
            email: cleanEmail,
            password,
            requestedRole: role,
            ...(role === "ORGANIZER" ? { organizationName: organizationName.trim() } : {}),
          })
        : await api.login({ email: cleanEmail, password, expectedRole: role });
      if (isRegistering && result.pending) {
        setMode("login");
        setPassword("");
        setConfirmPassword("");
        setStatusText(
          `Your ${roleContent.label} registration was received. Sign in after a Platform Operator approves your account.`
        );
        return;
      }
      if (!isRegistering && result.user.role !== role) {
        try {
          await api.logout();
        } catch {
          throw new Error(
            "This account cannot use this portal. Sign out and choose the portal for your assigned role."
          );
        }
        throw new Error(
          "These details belong to a different role. Please use that role's sign-in page."
        );
      }
      onAuthenticated(result.user);
    } catch (error) {
      setErrorText(error.message);
    } finally {
      setBusy(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setErrorText("");
    setStatusText("");
    setPassword("");
    setConfirmPassword("");
  }

  return (
    <main className="grid min-h-screen bg-[#f7f8f4] lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-slate-950 px-12 py-10 text-white lg:flex lg:flex-col lg:justify-between xl:px-20">
        <div className="absolute -right-36 top-12 h-96 w-96 rounded-full border-[70px] border-emerald-300/10" />
        <div className="absolute -bottom-44 -left-24 h-[32rem] w-[32rem] rounded-full border-[80px] border-teal-300/10" />
        <button
          type="button"
          onClick={onHome}
          className="relative flex w-fit items-center gap-3 text-left"
        >
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-400 text-lg font-black text-slate-950">
            E
          </span>
          <span className="text-xl font-extrabold tracking-tight">
            EventPulse<span className="text-emerald-300">.ng</span>
          </span>
        </button>
        <div className="relative max-w-xl py-12">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-emerald-300">
            {roleContent.label} portal
          </p>
          <h1 className="mt-5 text-5xl font-black leading-[1.08] tracking-tight xl:text-6xl">
            {roleContent.heading}
          </h1>
          <p className="mt-6 max-w-md text-base leading-7 text-slate-300">
            {roleContent.description}
          </p>
        </div>
        <p className="relative text-xs text-slate-400">
          Secure local account sessions · EventPulse.ng
        </p>
      </section>

      <section className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <button
            type="button"
            onClick={onHome}
            className="mb-10 flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-emerald-800 lg:hidden"
          >
            <span aria-hidden="true">←</span> EventPulse.ng
          </button>
          <div className="mb-8">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">
              {roleContent.label} portal
            </p>
            <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-950">
              {isRegistering
                ? "Create your account"
                : `${roleContent.label} sign in`}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {isRegistering
                ? roleContent.registrationDescription
                : roleContent.description}
            </p>
          </div>

          {role !== "OPERATOR" && (
            <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => changeMode("login")}
                aria-pressed={!isRegistering}
                className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                  !isRegistering
                    ? "bg-white text-slate-950 shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => changeMode("register")}
                aria-pressed={isRegistering}
                className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                  isRegistering
                    ? "bg-white text-slate-950 shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                Create account
              </button>
            </div>
          )}

          {errorText && (
            <p role="alert" className="mb-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {errorText}
            </p>
          )}
          {statusText && (
            <p role="status" className="mb-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {statusText}
            </p>
          )}

          {!isRegistering && ROLE_DEMO[role] && (
            <div className="mb-5 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-950">
              <div className="min-w-0 flex-1 truncate">
                <span className="font-bold">Demo login: </span>
                <span className="font-mono font-semibold">{ROLE_DEMO[role].email}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEmail(ROLE_DEMO[role].email);
                  setPassword(ROLE_DEMO[role].password);
                  setErrorText("");
                }}
                className="shrink-0 rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white transition hover:bg-emerald-800"
              >
                Use demo
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {isRegistering && (
              <label className="block text-sm font-semibold text-slate-700">
                {role === "ORGANIZER" ? "Contact name" : "Full name"}
                <input
                  id="login-name"
                  name="name"
                  required
                  autoComplete="name"
                  maxLength={120}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                  className={fieldClass}
                />
              </label>
            )}
            {isRegistering && role === "ORGANIZER" && (
              <label className="block text-sm font-semibold text-slate-700">
                Organization name
                <input
                  id="login-org"
                  name="organizationName"
                  required
                  autoComplete="organization"
                  maxLength={120}
                  value={organizationName}
                  onChange={(event) => setOrganizationName(event.target.value)}
                  placeholder="Your organization"
                  className={fieldClass}
                />
              </label>
            )}
            <label className="block text-sm font-semibold text-slate-700">
              Email address
              <input
                id="login-email"
                name="email"
                required
                type="email"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value.replace(/[\u200B\u00A0]/g, ""))
                }
                onBlur={() => setEmail((prev) => prev.trim())}
                placeholder="you@example.com"
                className={fieldClass}
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Password
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  required
                  type={showPassword ? "text" : "password"}
                  autoComplete={isRegistering ? "new-password" : "current-password"}
                  minLength={isRegistering ? 12 : undefined}
                  maxLength={256}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={isRegistering ? "At least 12 characters" : "Enter your password"}
                  className={`${fieldClass} pr-16`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs font-bold text-slate-500 hover:text-slate-900"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </label>
            {isRegistering && (
              <>
                <label className="block text-sm font-semibold text-slate-700">
                  Confirm password
                  <input
                    id="login-confirm-password"
                    name="confirmPassword"
                    required
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={256}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Enter your password again"
                    className={fieldClass}
                  />
                </label>
                <p className="-mt-1 text-xs leading-5 text-slate-500">
                  {role === "ATTENDEE"
                    ? "Attendee accounts are ready to use after registration."
                    : roleContent.registrationDescription}
                </p>
              </>
            )}
            {!isRegistering && role === "OPERATOR" && (
              <p className="-mt-1 text-xs leading-5 text-slate-500">
                Use the operator account provided during platform setup.
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="mt-2 w-full rounded-xl bg-emerald-700 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
            >
              {busy
                ? "Please wait…"
                : isRegistering
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          <p className="mt-7 text-center text-xs leading-5 text-slate-500">
            Your password is stored as a secure hash and never returned to the
            browser.
          </p>
        </div>
      </section>
    </main>
  );
}
