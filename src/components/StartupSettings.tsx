import { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';

type StartupStatus = 'enabled' | 'disabled' | 'unavailable';

let pendingStatus: Promise<StartupStatus> | undefined;
function readStartupStatus() {
  if (!pendingStatus) {
    pendingStatus = invoke<StartupStatus>('startup_setting', { enabled: null })
      .finally(() => { pendingStatus = undefined; });
  }
  return pendingStatus;
}

export function StartupSettings() {
  const native = isTauri();
  const [status, setStatus] = useState<StartupStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!native) return;
    let mounted = true;
    void readStartupStatus()
      .then(value => { if (mounted) setStatus(value); })
      .catch(reason => { if (mounted) setError(String(reason)); });
    return () => { mounted = false; };
  }, [native]);

  if (!native) return null;

  async function toggle() {
    if (busy || status === 'unavailable') return;
    setBusy(true);
    setError('');
    try {
      const next = status === null
        ? await readStartupStatus()
        : await invoke<StartupStatus>('startup_setting', { enabled: status !== 'enabled' });
      setStatus(next);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  const unavailable = status === 'unavailable';
  const enabled = status === 'enabled';
  return (
    <section className="settings-card startup-settings" aria-label="Windows 启动">
      <div className="control-block">
        <label htmlFor="windows-startup">登录 Windows 时自动启动</label>
        <button id="windows-startup" type="button" className="preference-switch"
          role={status === null ? undefined : 'switch'}
          aria-checked={status === null ? undefined : enabled}
          disabled={busy || unavailable || (status === null && !error)}
          onClick={() => void toggle()}>
          {status !== null && !unavailable && <span className="switch-track" aria-hidden="true"><span /></span>}
          {busy ? '正在处理…' : unavailable ? '当前安装位置不支持'
            : status === null ? (error ? '重新读取' : '正在读取…') : enabled ? '已开启' : '已关闭'}
        </button>
        <p>{unavailable ? '请使用默认目录安装墨屿。' : '用当前 Windows 账户登录后，墨屿将以管理员权限启动。'}</p>
        {error && <p className="error-text" role="alert">{error}</p>}
      </div>
    </section>
  );
}
