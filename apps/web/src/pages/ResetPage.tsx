import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth";

export default function ResetPage() {
    const navigate = useNavigate();
    const { session, loading } = useAuth();
    const [password, setPassword] = useState("");
    const [done, setDone] = useState(false);
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    async function onSubmit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setNotice(null);
        setBusy(true);
        if (password !== confirmPassword) {
            setError("Password do not match");
            return;
        }
        try {
            const {  error } = await supabase.auth.updateUser({ password: password });
            if (error) throw error;
            setDone(true)
            await supabase.auth.signOut()
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    }
    function goBackToLogin() {
        navigate("/login", { replace: true });
    }
    if (loading) return (
        <div className="flex min-h-screen items-center justify-center text-zinc-400">
            Loading…
        </div>
    );           // don't judge before we know
    if (done) return (
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
            <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-8 shadow-sm text-center">
                <h1 className="mb-2 text-xl font-semibold text-zinc-900">Link expired</h1>
                <p className="mb-6 text-sm text-zinc-500">
                This password reset successfully.
                </p>
                <Link to="/login" className="text-sm text-blue-600 hover:underline">
                ← Back to sign in
                </Link>
            </div>
        </div>
    )
    if (!session) return (
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
            <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-8 shadow-sm text-center">
                <h1 className="mb-2 text-xl font-semibold text-zinc-900">Link expired</h1>
                <p className="mb-6 text-sm text-zinc-500">
                This password reset link is invalid or has expired.
                </p>
                <Link to="/login" className="text-sm text-blue-600 hover:underline">
                ← Back to sign in
                </Link>
            </div>
        </div>
    );   // direct visit / dead link → link to /login
    return (
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
            <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-8 shadow-sm">
                <h1 className="mb-1 text-xl font-semibold text-zinc-900">Reset Your password</h1>
                <p className="mb-6 text-sm text-zinc-500">Reset your password</p>
                <form onSubmit={onSubmit} className="space-y-4">
                     <input
                        type="password"
                        required
                        minLength={6}
                        placeholder="Password (min 6 characters)"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                     <input
                        type="password"
                        required
                        minLength={6}
                        placeholder="Confirm Password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                    {error && <p className="text-sm text-red-600">{error}</p>}
                    {notice && <p className="text-sm text-green-700">{notice}</p>}
                    <button
                        type="submit"
                         disabled={busy}
                        className="w-full rounded-md bg-blue-600 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                       {busy ? "…":"confirm"}
                    </button>
                </form>
                
            </div>
        </div>
    )
}