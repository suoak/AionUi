/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import { chatFileRefKey, type ChatFileRef } from '@/common/types/chatFile';
import { getBaseUrl, isBackendHttpError } from '@/common/adapter/httpBridge';
import WebviewHost from '@/renderer/components/media/WebviewHost';
import { openExternalUrl } from '@/renderer/utils/platform';
import { isElectronDesktop } from '@/renderer/utils/platform';
import { Button, Spin } from '@arco-design/web-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import OfficeReviewDrawer from '../annotate/OfficeReviewDrawer';
import { buildOfficeReviewScope } from '../annotate/officeReviewModel';
import { useOfficeReviewToolbar } from '../annotate/useOfficeReviewToolbar';
import { useReviewThreads } from '../annotate/useReviewThreads';

type DocType = 'ppt' | 'word' | 'excel';
type OfficeWatchErrorCode =
  | 'OFFICECLI_NOT_FOUND'
  | 'OFFICECLI_BUNDLED_UNAVAILABLE'
  | 'OFFICECLI_INSTALL_FAILED'
  | 'OFFICECLI_PORT_TIMEOUT'
  | 'OFFICECLI_START_FAILED'
  | 'PATH_OUTSIDE_SANDBOX';

const BRIDGE = {
  ppt: ipcBridge.pptPreview,
  word: ipcBridge.wordPreview,
  excel: ipcBridge.excelPreview,
} as const;

// Web-server proxy base paths (Electron uses the direct localhost URL instead)
const PROXY_PATH: Record<DocType, string> = {
  ppt: '/api/ppt-proxy',
  word: '/api/office-watch-proxy',
  excel: '/api/office-watch-proxy',
};

const IFRAME_TITLE: Record<DocType, string> = {
  ppt: 'PPT Preview',
  word: 'Word Preview',
  excel: 'Excel Preview',
};

const I18N_KEYS = {
  ppt: {
    loading: 'preview.ppt.loading',
    installing: 'preview.ppt.installing',
    startFailed: 'preview.ppt.startFailed',
    installHint: 'preview.ppt.installHint',
  },
  word: {
    loading: 'preview.word.watch.loading',
    installing: 'preview.word.watch.installing',
    startFailed: 'preview.word.watch.startFailed',
    installHint: 'preview.word.watch.installHint',
  },
  excel: {
    loading: 'preview.excel.watch.loading',
    installing: 'preview.excel.watch.installing',
    startFailed: 'preview.excel.watch.startFailed',
    installHint: 'preview.excel.watch.installHint',
  },
} as const;

const OFFICE_ERROR_I18N_KEYS: Record<OfficeWatchErrorCode, string> = {
  OFFICECLI_NOT_FOUND: 'preview.office.errors.officecliNotFound',
  OFFICECLI_BUNDLED_UNAVAILABLE: 'preview.office.errors.bundledUnavailable',
  OFFICECLI_INSTALL_FAILED: 'preview.office.errors.installFailed',
  OFFICECLI_PORT_TIMEOUT: 'preview.office.errors.portTimeout',
  OFFICECLI_START_FAILED: 'preview.office.errors.startFailed',
  PATH_OUTSIDE_SANDBOX: 'preview.office.errors.outsideSandbox',
};

export const OFFICECLI_INSTALL_URL = 'https://github.com/suoak/OfficeCLI/releases';

interface OfficeWatchViewerProps {
  docType: DocType;
  // Preferred identity: the backend resolves pe→path and keys the watch by it, so
  // start/stop match even when the tab has no device path (explorer office files).
  fileRef?: ChatFileRef;
  file_path?: string;
  content?: string;
  workspace?: string;
  /** Filename fallback when only a ChatFileRef / title is available. */
  file_name?: string;
}

interface OfficeWatchErrorState {
  code?: OfficeWatchErrorCode;
  message: string;
}

export function resolveOfficeWatchUrl(url: string, docType: DocType): string {
  const proxyMatch = url.match(/^\/api\/(?:office-watch-proxy|ppt-proxy)\/(\d+)(\/.*)?$/);
  if (proxyMatch && isElectronDesktop()) {
    const [, port, suffix] = proxyMatch;
    return `http://127.0.0.1:${port}${suffix || '/'}`;
  }

  if (url.startsWith('/')) {
    if (!isElectronDesktop()) {
      const proxyPortMatch = url.match(/^\/api\/(?:office-watch-proxy|ppt-proxy)\/(\d+)(\/.*)?$/);
      if (proxyPortMatch) {
        const [, port, suffix] = proxyPortMatch;
        // The backend registers /{port} and /{port}/{*path} only; a bare
        // trailing slash matches neither route and 404s (#3212), so emit a
        // suffix only when it carries a real sub-path.
        const subPath = suffix && suffix !== '/' ? suffix : '';
        return `${PROXY_PATH[docType]}/${port}${subPath}`;
      }
    }
    return `${getBaseUrl()}${url}`;
  }

  if (!isElectronDesktop()) {
    const parsed = new URL(url);
    return `${PROXY_PATH[docType]}/${parsed.port}`;
  }

  return url;
}

function normalizeOfficeWatchErrorCode(error?: string | null): OfficeWatchErrorCode | undefined {
  switch (error) {
    case 'OFFICECLI_NOT_FOUND':
    case 'OFFICECLI_BUNDLED_UNAVAILABLE':
    case 'OFFICECLI_INSTALL_FAILED':
    case 'OFFICECLI_PORT_TIMEOUT':
    case 'OFFICECLI_START_FAILED':
    case 'PATH_OUTSIDE_SANDBOX':
      return error;
    default:
      return undefined;
  }
}

// officecli runs next to the backend, so on web deployments it must be
// installed on the server — same command the backend's auto-installer uses.
export const OFFICECLI_SERVER_INSTALL_COMMAND =
  'curl -fsSL https://raw.githubusercontent.com/suoak/OfficeCLI/main/install.sh | bash';

export function resolveOfficeErrorActions(
  code: OfficeWatchErrorCode | undefined,
  isElectron: boolean
): { showServerInstallGuide: boolean; showInstallLink: boolean; showRetry: boolean } {
  const officecliMissing = code === 'OFFICECLI_NOT_FOUND' || code === 'OFFICECLI_INSTALL_FAILED';
  return {
    // A desktop install link would point web users at the wrong machine —
    // give them the server-side command instead.
    showServerInstallGuide: !isElectron && officecliMissing,
    showInstallLink: isElectron && code === 'OFFICECLI_NOT_FOUND',
    showRetry:
      officecliMissing ||
      code === 'OFFICECLI_BUNDLED_UNAVAILABLE' ||
      code === 'OFFICECLI_PORT_TIMEOUT' ||
      (isElectron && code === 'OFFICECLI_START_FAILED'),
  };
}

/**
 * Shared Office watch viewer.
 *
 * Launches an `officecli watch` child process via IPC, waits for the local
 * HTTP server to be ready, then renders it in a webview (Electron) or iframe
 * (web server mode). Cleans up the process on unmount.
 *
 * Used by PptViewer, OfficeDocViewer, and ExcelViewer — each passes its
 * docType to select the correct IPC bridge, proxy path, and i18n keys.
 */
// Core stops by file identity, not by attempt. Let an old instance finish
// stopping before a newly opened viewer for that same file starts again.
const pendingStops = new Map<string, Promise<void>>();

function officeWatchIdentity({ docType, fileRef, file_path, workspace }: OfficeWatchViewerProps): string {
  return JSON.stringify([docType, fileRef ? chatFileRefKey(fileRef) : [workspace, file_path]]);
}

const OfficeWatchSession: React.FC<OfficeWatchViewerProps> = ({
  docType,
  fileRef,
  file_path,
  workspace,
  file_name,
}) => {
  const { t } = useTranslation();
  const keys = I18N_KEYS[docType];
  const reviewScope = useMemo(
    () =>
      buildOfficeReviewScope({
        fileRef,
        filePath: file_path,
        fileName: file_name,
        workspace,
        routeHash: typeof window === 'undefined' ? '' : window.location.hash,
      }),
    [fileRef, file_path, file_name, workspace]
  );
  const review = useReviewThreads(reviewScope);
  const [reviewOpen, setReviewOpen] = useState(false);
  const { showFallbackToggle, toggleButton } = useOfficeReviewToolbar({
    review,
    open: reviewOpen,
    setOpen: setReviewOpen,
  });

  const [watchUrl, setWatchUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'starting' | 'installing'>('starting');
  const [error, setError] = useState<OfficeWatchErrorState | null>(null);
  const retry = useRef<(() => void) | null>(null);
  const identity = officeWatchIdentity({ docType, fileRef, file_path, workspace });

  useEffect(() => {
    const bridge = BRIDGE[docType];

    // A ChatFileRef alone is enough (explorer office tabs have no device path).
    if (!fileRef && !file_path) {
      setLoading(false);
      setError({ message: t('preview.errors.missingFilePath') });
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let attempted = false;
    let pending: Promise<void> | undefined;
    const priorStop = pendingStops.get(identity);

    const unsubStatus = bridge.status.on((evt) => {
      if (cancelled) return;
      if (evt.state === 'installing') setStatus('installing');
      else if (evt.state === 'starting') setStatus('starting');
    });

    const start = async () => {
      setLoading(true);
      setStatus('starting');
      setWatchUrl(null);
      setError(null);
      try {
        if (priorStop) await priorStop;
        if (cancelled) return;
        attempted = true;
        const result = await bridge.start.invoke({ file_path, workspace, file: fileRef });
        if (cancelled) return;
        const errorCode = normalizeOfficeWatchErrorCode(result.error);
        if (errorCode) {
          setError({
            code: errorCode,
            message: t(OFFICE_ERROR_I18N_KEYS[errorCode]),
          });
          setLoading(false);
          return;
        }

        const url = result.url;
        if (!url) {
          throw new Error(t(keys.startFailed));
        }
        // Core returns Word/Excel's URL only once the watch port is listening.
        // Keep the existing PPT timing until its separate flow is benchmarked.
        if (docType === 'ppt') await new Promise((resolve) => setTimeout(resolve, 300));
        if (!cancelled) {
          const resolvedUrl = resolveOfficeWatchUrl(url, docType);
          setWatchUrl(resolvedUrl);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          const backendCode = isBackendHttpError(err) ? normalizeOfficeWatchErrorCode(err.code) : undefined;
          if (backendCode) {
            setError({
              code: backendCode,
              message: t(OFFICE_ERROR_I18N_KEYS[backendCode]),
            });
            setLoading(false);
            return;
          }
          const msg = err instanceof Error ? err.message : t(keys.startFailed);
          setError({ message: msg });
          setLoading(false);
        }
      }
    };

    const requestStart = () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      pending = start().finally(() => {
        inFlight = false;
      });
    };
    retry.current = requestStart;
    requestStart();

    return () => {
      cancelled = true;
      retry.current = null;
      unsubStatus();
      if (!attempted) return;
      // A start in flight may register its worker after a stop sent now.
      // Drain it first, and never stop an unrelated tab by reading live refs.
      const stopped = Promise.resolve(pending)
        .catch(() => {})
        .then(() => bridge.stop.invoke({ file_path, file: fileRef }))
        .then(
          () => {},
          () => {}
        );
      pendingStops.set(identity, stopped);
      void stopped.then(() => {
        if (pendingStops.get(identity) === stopped) pendingStops.delete(identity);
      });
    };
  }, [docType, fileRef, file_path, identity, t, workspace]);

  const previewSurface = (() => {
    if (loading) {
      return (
        <div className='h-full w-full flex items-center justify-center bg-bg-1'>
          <div className='flex flex-col items-center gap-12px'>
            <Spin size={32} />
            <span className='text-13px text-t-secondary'>
              {status === 'installing' ? t(keys.installing) : t(keys.loading)}
            </span>
          </div>
        </div>
      );
    }

    if (error) {
      const { showServerInstallGuide, showInstallLink, showRetry } = resolveOfficeErrorActions(
        error.code,
        isElectronDesktop()
      );

      return (
        <div className='h-full w-full flex items-center justify-center bg-bg-1'>
          <div className='text-center max-w-400px'>
            <div className='text-16px text-danger mb-8px'>{error.message}</div>
            {!error.code && <div className='text-12px text-t-secondary mb-12px'>{t(keys.installHint)}</div>}
            {showServerInstallGuide && (
              <div className='text-start mb-12px'>
                <div className='text-12px text-t-secondary mb-8px'>{t('preview.office.serverInstall.hint')}</div>
                <code className='block select-all rounded-8px bg-2 px-10px py-8px text-12px text-t-primary'>
                  {OFFICECLI_SERVER_INSTALL_COMMAND}
                </code>
                <div className='text-12px text-t-secondary mt-8px'>{t('preview.office.serverInstall.icuNote')}</div>
              </div>
            )}
            {showInstallLink && (
              <div className='flex justify-center'>
                <Button type='text' size='small' onClick={() => void openExternalUrl(OFFICECLI_INSTALL_URL)}>
                  {t('preview.office.installLinkText')}
                </Button>
              </div>
            )}
            {showRetry && (
              <div className='flex justify-center'>
                <Button size='small' type='primary' onClick={() => retry.current?.()}>
                  {t('common.retry', { defaultValue: 'Retry' })}
                </Button>
              </div>
            )}
          </div>
        </div>
      );
    }

    if (!watchUrl) return null;

    // Electron: use <webview> via WebviewHost for full Electron integration.
    // Web server mode: use <iframe> since <webview> is Electron-only.
    if (isElectronDesktop()) {
      return <WebviewHost url={watchUrl} className='bg-bg-1' />;
    }
    return <iframe src={watchUrl} className='w-full h-full border-0 bg-bg-1' title={IFRAME_TITLE[docType]} />;
  })();

  return (
    <div className='relative flex h-full w-full overflow-hidden' data-testid='office-watch-shell'>
      <div className='flex-1 min-w-0 h-full overflow-hidden' data-testid='office-watch-surface'>
        {previewSurface}
      </div>
      {showFallbackToggle ? <div className='absolute top-8px right-8px z-1'>{toggleButton}</div> : null}
      {reviewScope && reviewOpen && review.ready ? (
        <OfficeReviewDrawer
          scope={reviewScope}
          docType={docType}
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          interactiveTarget
        />
      ) : null}
    </div>
  );
};

const OfficeWatchViewer: React.FC<OfficeWatchViewerProps> = (props) => (
  <OfficeWatchSession key={officeWatchIdentity(props)} {...props} />
);

export default OfficeWatchViewer;
