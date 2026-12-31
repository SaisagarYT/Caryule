import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, KeyRound, Loader2, LogIn, RefreshCw, X } from '../common/AppPixelIcon';
import { useAgentStore } from '../../store/useAgentStore';
import { useBrowserStore } from '../../store/useBrowserStore';

interface AgyAuthDialogProps {
  open: boolean;
  onAuthenticated: () => void;
  onClose: () => void;
}

interface LoginStateResponse {
  status: string;
  mode: string | null;
  authUrl: string;
  output: string;
  authenticated: boolean;
  error: string;
}

/**
 * Accessible native <dialog> for signing into Antigravity CLI (`agy login`)
 * with both Redirect-to-Browser (auto callback) and Copy-Link + Code flow.
 */
export const AgyAuthDialog: React.FC<AgyAuthDialogProps> = ({
  open,
  onAuthenticated,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { openTab, setActivePage } = useBrowserStore();
  const [loginState, setLoginState] = useState<LoginStateResponse | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [submittingCode, setSubmittingCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const startLoginFlow = async (mode: 'no-browser' | 'browser') => {
    const backendUrl = useAgentStore.getState().backendUrl;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${backendUrl}/api/cli/agy-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const data: LoginStateResponse = await res.json();
      setLoginState(data);
      if (data.authenticated) {
        onAuthenticated();
        return;
      }
      if (data.error) setErrorMsg(data.error);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Port 8000 backend.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      setCodeInput('');
      setErrorMsg('');
      void startLoginFlow('no-browser');
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Poll status & re-check immediately on window focus while awaiting sign-in
  useEffect(() => {
    if (!open || loginState?.authenticated) return;
    const backendUrl = useAgentStore.getState().backendUrl;
    const checkStatus = async () => {
      try {
        const res = await fetch(`${backendUrl}/api/cli/agy-login/status`);
        if (!res.ok) return;
        const data: LoginStateResponse = await res.json();
        setLoginState((prev) => ({ ...prev, ...data }));
        if (data.authenticated) {
          onAuthenticated();
        }
      } catch {
        // ignore transient poll error
      }
    };
    const timer = setInterval(() => void checkStatus(), 1200);
    const onFocus = () => void checkStatus();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [open, loginState?.authenticated, onAuthenticated]);

  const handleClose = () => {
    const backendUrl = useAgentStore.getState().backendUrl;
    void fetch(`${backendUrl}/api/cli/agy-login/cancel`, { method: 'POST' }).catch(() => {});
    onClose();
  };

  const handleCopyUrl = () => {
    if (!loginState?.authUrl) return;
    void navigator.clipboard?.writeText(loginState.authUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleOpenInCarule = () => {
    if (!loginState?.authUrl) return;
    openTab(loginState.authUrl, 'Antigravity Sign-In');
    setActivePage('single-browser');
  };

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    const backendUrl = useAgentStore.getState().backendUrl;
    setSubmittingCode(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${backendUrl}/api/cli/agy-login/code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codeInput.trim() }),
      });
      const data = await res.json();
      if (data.authenticated) {
        onAuthenticated();
      } else {
        setErrorMsg(data.error || 'Invalid authorization code.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to verify code.');
    } finally {
      setSubmittingCode(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="saas-confirm-dialog st-agy-dialog"
      aria-labelledby="agy-auth-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
    >
      {open && (
        <div className="saas-confirm-surface">
          <div className="saas-confirm-head">
            <span className="saas-confirm-icon" aria-hidden="true">
              <KeyRound size={16} strokeWidth={2} />
            </span>
            <h2 id="agy-auth-title" className="saas-confirm-title">
              Sign in to Antigravity CLI
            </h2>
            <button
              type="button"
              className="saas-confirm-close"
              onClick={handleClose}
              aria-label="Close sign-in dialog"
            >
              <X size={14} />
            </button>
          </div>

          <p className="saas-confirm-msg">
            Connect your Google account so Caryule’s persistent <code>agy acp</code> daemon can run
            AI inference automatically on startup.
          </p>

          <div className="st-agy-actions-row">
            <button
              type="button"
              className="st-btn-primary"
              onClick={() => void startLoginFlow('browser')}
              disabled={busy}
            >
              {busy && loginState?.mode === 'browser' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <ExternalLink size={13} />
              )}
              <span>Redirect to Browser (Auto Sign-In)</span>
            </button>

            <button
              type="button"
              className="st-btn"
              onClick={() => void startLoginFlow('no-browser')}
              disabled={busy}
              title="Generate sign-in URL for Copy Link + Paste Code"
            >
              <RefreshCw size={12} className={busy ? 'animate-spin' : ''} />
              <span>Generate Link</span>
            </button>
          </div>

          {loginState?.mode === 'browser' && !loginState.authenticated && (
            <div className="st-agy-hint-box">
              Waiting for Google sign-in confirmation in your browser. Once completed, Caryule will
              connect automatically.
            </div>
          )}

          {loginState?.authUrl && (
            <div className="st-agy-link-box">
              <span className="st-agy-label">CLI Sign-In URL</span>
              <div className="st-agy-url-row">
                <input
                  type="text"
                  readOnly
                  value={loginState.authUrl}
                  className="st-input-mono st-agy-url-input"
                  aria-label="Antigravity CLI sign-in URL"
                />
                <button type="button" className="st-btn" onClick={handleCopyUrl}>
                  {copiedUrl ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
                </button>
                <button type="button" className="st-btn" onClick={handleOpenInCarule}>
                  <LogIn size={13} />
                  <span>Open Tab</span>
                </button>
              </div>
            </div>
          )}

          {loginState?.mode === 'no-browser' && (
            <form className="st-agy-code-form" onSubmit={handleSubmitCode}>
              <label htmlFor="agy-auth-code" className="st-agy-label">
                Paste Authorization Code
              </label>
              <div className="st-agy-url-row">
                <input
                  id="agy-auth-code"
                  type="text"
                  className="st-input-mono st-agy-url-input"
                  placeholder="Paste code from browser after signing in..."
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="st-btn-primary"
                  disabled={submittingCode || !codeInput.trim()}
                >
                  {submittingCode ? 'Connecting...' : 'Verify'}
                </button>
              </div>
            </form>
          )}

          {errorMsg && <p className="st-agy-error">{errorMsg}</p>}
        </div>
      )}
    </dialog>
  );
};

export default AgyAuthDialog;
