import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Lock, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { verifyTurnstileToken } from '../services/gallerySource';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: 'light' | 'dark' | 'auto';
      language?: string;
      callback?: (token: string) => void;
      'error-callback'?: (errorCode?: string | number) => void;
      'expired-callback'?: () => void;
    }
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script';
const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser environment required'));
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      const checkReady = () => {
        if (window.turnstile) resolve(window.turnstile);
        else reject(new Error('Turnstile 加载异常'));
      };
      existing.addEventListener('load', checkReady, { once: true });
      existing.addEventListener('error', () => reject(new Error('无法加载 Turnstile 验证脚本')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        scriptPromise = null;
        reject(new Error('Turnstile 初始化失败'));
      }
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('无法连接 Cloudflare Turnstile 脚本，请检查网络环境'));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

interface TurnstileGateProps {
  siteKey: string;
  isTestMode: boolean;
  ttlHours: number;
  onVerified: () => void;
}

export function TurnstileGate({
  siteKey,
  isTestMode,
  ttlHours,
  onVerified,
}: TurnstileGateProps) {
  const widgetContainerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'verifying' | 'success' | 'error'>(
    'loading'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleTokenReceived = useCallback(
    async (token: string) => {
      setStatus('verifying');
      setErrorMessage(null);
      try {
        await verifyTurnstileToken(token);
        setStatus('success');
        window.setTimeout(() => {
          onVerified();
        }, 420);
      } catch (err) {
        setStatus('error');
        setErrorMessage((err as Error).message || '人机验证失败，请重试');
        if (widgetIdRef.current && window.turnstile) {
          window.turnstile.reset(widgetIdRef.current);
        }
      }
    },
    [onVerified]
  );

  const mountWidget = useCallback(async () => {
    setStatus('loading');
    setErrorMessage(null);
    try {
      const api = await loadTurnstileScript();
      const container = widgetContainerRef.current;
      if (!container) return;

      if (widgetIdRef.current) {
        try {
          api.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors
        }
        widgetIdRef.current = null;
      }

      container.innerHTML = '';
      widgetIdRef.current = api.render(container, {
        sitekey: siteKey,
        theme: 'dark',
        language: 'zh-cn',
        callback: (token) => {
          void handleTokenReceived(token);
        },
        'error-callback': (errorCode) => {
          const code = errorCode !== undefined ? String(errorCode) : '';
          const host = typeof window !== 'undefined' ? window.location.hostname : '';
          let hint = '人机验证组件加载异常，请点击下方重试';
          if (code === '110200') {
            hint = `当前域名 ${host} 未加入 Cloudflare Turnstile 白名单（错误码 110200）`;
          } else if (code === '110100' || code === '400020') {
            hint = `Site Key 无效或与后端不匹配（错误码 ${code}）`;
          } else if (code === '200100' || code === '110600') {
            hint = `验证超时或设备时间偏差，请校准系统时间后重试（错误码 ${code}）`;
          } else if (code) {
            hint = `Cloudflare Turnstile 返回错误码 ${code}（当前域名：${host}）`;
          }
          setStatus('error');
          setErrorMessage(hint);
        },
        'expired-callback': () => {
          setStatus('error');
          setErrorMessage('验证已过期，请重新勾选验证');
        },
      });
      setStatus('ready');
    } catch (err) {
      setStatus('error');
      setErrorMessage((err as Error).message || '无法加载人机验证组件');
    }
  }, [handleTokenReceived, siteKey]);

  useEffect(() => {
    void mountWidget();
    return () => {
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore unmount cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [mountWidget]);

  return (
    <div className="turnstile-gate-screen" role="main" aria-label="人机验证门">
      <motion.div
        className="turnstile-gate-card"
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="turnstile-brand-badge">
          <span className="turnstile-prism-icon" aria-hidden="true">
            <Sparkles size={18} />
          </span>
          <div className="turnstile-brand-copy">
            <h1 className="turnstile-title">Lumina Deck</h1>
            <span className="turnstile-cn">光棱卡册</span>
          </div>
        </div>

        <p className="turnstile-desc">
          私密 AI 视觉画廊已开启访问保护，请完成下方 Cloudflare Turnstile 人机验证以解锁进入。
        </p>

        {isTestMode && (
          <div className="turnstile-test-pill">
            <Lock size={12} />
            <span>本地测试密钥运行中 · 部署 Vercel 时请配置你的 Turnstile 密钥</span>
          </div>
        )}

        <div className="turnstile-widget-box">
          {status === 'loading' && (
            <div className="turnstile-loading-row">
              <div className="stage-loader-ring turnstile-mini-spinner" />
              <span>正在安全加载人机验证...</span>
            </div>
          )}

          <div
            ref={widgetContainerRef}
            className={`turnstile-mount ${status === 'loading' ? 'is-hidden' : ''}`}
          />

          {status === 'verifying' && (
            <div className="turnstile-status-row">
              <ShieldCheck size={16} />
              <span>正在签发加密会话 Cookie...</span>
            </div>
          )}

          {status === 'success' && (
            <div className="turnstile-status-row is-success">
              <CheckCircle2 size={16} />
              <span>验证通过，正在为你开启光棱画廊...</span>
            </div>
          )}

          {status === 'error' && errorMessage && (
            <div className="turnstile-error-box">
              <p>{errorMessage}</p>
              <button
                type="button"
                className="turnstile-retry-btn"
                onClick={() => void mountWidget()}
              >
                <RefreshCw size={14} />
                <span>重新加载验证</span>
              </button>
            </div>
          )}
        </div>

        <div className="turnstile-footer-note">
          <ShieldCheck size={14} />
          <span>通过后自动建立 HttpOnly 签名会话，{ttlHours} 小时内无需重复验证</span>
        </div>
      </motion.div>
    </div>
  );
}
