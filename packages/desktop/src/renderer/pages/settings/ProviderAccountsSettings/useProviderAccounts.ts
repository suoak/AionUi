/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { providerAccounts } from '@/common/adapter/ipcBridge';
import type {
  ActivateProviderAccountResponse,
  CreateProviderAccountRequest,
  ProviderAccountLoginResponse,
  ProviderAccountsListResponse,
  ProviderAccountView,
  TestProviderAccountResponse,
} from '@/common/types/provider/providerAccountApi';
import { extractErrorMessage } from './providerAccountHelpers';
import { isPolicyUnsupportedError } from './providerFailoverHelpers';

export type AccountBusyAction =
  | 'activate'
  | 'refresh'
  | 'test'
  | 'login'
  | 'login_cancel'
  | 'logout'
  | 'rename'
  | 'delete';

export interface UseProviderAccountsResult {
  data: ProviderAccountsListResponse | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  busyByAccount: Record<string, AccountBusyAction>;
  loginSessions: Record<string, ProviderAccountLoginResponse>;
  testResults: Record<string, TestProviderAccountResponse>;
  reload: (opts?: { silent?: boolean }) => Promise<void>;
  createAccount: (req: CreateProviderAccountRequest) => Promise<ProviderAccountView>;
  renameAccount: (id: string, label: string) => Promise<ProviderAccountView>;
  deleteAccount: (id: string, deleteProvider?: boolean) => Promise<void>;
  refreshAccount: (id: string) => Promise<ProviderAccountView>;
  activateAccount: (id: string) => Promise<ActivateProviderAccountResponse>;
  /** Providers whose quota auto-failover policy update is in flight. */
  policyBusyProviders: Record<string, boolean>;
  /** Providers whose Core build turned out not to support the policy endpoint. */
  policyUnsupportedProviders: Record<string, boolean>;
  updateFailoverPolicy: (provider: string, enabled: boolean) => Promise<void>;
  startLogin: (id: string) => Promise<ProviderAccountLoginResponse>;
  cancelLogin: (id: string) => Promise<ProviderAccountView>;
  logoutAccount: (id: string) => Promise<ProviderAccountView>;
  testAccount: (id: string, model?: string) => Promise<TestProviderAccountResponse>;
  clearLoginSession: (id: string) => void;
}

export function useProviderAccounts(): UseProviderAccountsResult {
  const [data, setData] = useState<ProviderAccountsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyByAccount, setBusyByAccount] = useState<Record<string, AccountBusyAction>>({});
  const [loginSessions, setLoginSessions] = useState<Record<string, ProviderAccountLoginResponse>>({});
  const [testResults, setTestResults] = useState<Record<string, TestProviderAccountResponse>>({});
  const [policyOverrides, setPolicyOverrides] = useState<Record<string, boolean>>({});
  const [policyBusyProviders, setPolicyBusyProviders] = useState<Record<string, boolean>>({});
  const [policyUnsupportedProviders, setPolicyUnsupportedProviders] = useState<Record<string, boolean>>({});

  const setAccountBusy = useCallback((id: string, action: AccountBusyAction | null) => {
    setBusyByAccount((prev) => {
      if (action === null) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: action };
    });
  }, []);

  const reload = useCallback(async (opts?: { silent?: boolean }) => {
    if (opts?.silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await providerAccounts.list.invoke();
      setData(res);
      // Server state is authoritative again once a fresh list arrives.
      setPolicyOverrides({});
      setError(null);
      // Clear stale login sessions for accounts that are no longer authenticating
      setLoginSessions((prev) => {
        if (Object.keys(prev).length === 0) return prev;
        const next = { ...prev };
        for (const group of res.groups) {
          for (const acct of group.accounts) {
            if (next[acct.id] && acct.auth_state === 'signed_in') {
              delete next[acct.id];
            }
          }
        }
        return next;
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load AI provider accounts.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const createAccount = useCallback(
    async (req: CreateProviderAccountRequest) => {
      const created = await providerAccounts.create.invoke(req);
      await reload({ silent: true });
      return created;
    },
    [reload]
  );

  const renameAccount = useCallback(
    async (id: string, label: string) => {
      setAccountBusy(id, 'rename');
      try {
        const updated = await providerAccounts.update.invoke({ id, label });
        await reload({ silent: true });
        return updated;
      } finally {
        setAccountBusy(id, null);
      }
    },
    [reload, setAccountBusy]
  );

  const deleteAccount = useCallback(
    async (id: string, deleteProvider = false) => {
      setAccountBusy(id, 'delete');
      try {
        await providerAccounts.remove.invoke({ id, delete_provider: deleteProvider });
        setLoginSessions((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        setTestResults((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        await reload({ silent: true });
      } finally {
        setAccountBusy(id, null);
      }
    },
    [reload, setAccountBusy]
  );

  const refreshAccount = useCallback(
    async (id: string) => {
      setAccountBusy(id, 'refresh');
      try {
        const updated = await providerAccounts.refresh.invoke({ id });
        await reload({ silent: true });
        return updated;
      } finally {
        setAccountBusy(id, null);
      }
    },
    [reload, setAccountBusy]
  );

  const activateAccount = useCallback(
    async (id: string) => {
      setAccountBusy(id, 'activate');
      try {
        const updated = await providerAccounts.activate.invoke({ id });
        await reload({ silent: true });
        return updated;
      } finally {
        setAccountBusy(id, null);
      }
    },
    [reload, setAccountBusy]
  );

  const startLogin = useCallback(
    async (id: string) => {
      setAccountBusy(id, 'login');
      try {
        const res = await providerAccounts.login.invoke({ id });
        setLoginSessions((prev) => ({ ...prev, [id]: res }));
        await reload({ silent: true });
        return res;
      } finally {
        setAccountBusy(id, null);
      }
    },
    [reload, setAccountBusy]
  );

  const cancelLogin = useCallback(
    async (id: string) => {
      setAccountBusy(id, 'login_cancel');
      try {
        const updated = await providerAccounts.cancelLogin.invoke({ id });
        setLoginSessions((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        await reload({ silent: true });
        return updated;
      } finally {
        setAccountBusy(id, null);
      }
    },
    [reload, setAccountBusy]
  );

  const logoutAccount = useCallback(
    async (id: string) => {
      setAccountBusy(id, 'logout');
      try {
        const updated = await providerAccounts.logout.invoke({ id });
        setLoginSessions((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        await reload({ silent: true });
        return updated;
      } finally {
        setAccountBusy(id, null);
      }
    },
    [reload, setAccountBusy]
  );

  const testAccount = useCallback(
    async (id: string, model?: string) => {
      setAccountBusy(id, 'test');
      try {
        const result = await providerAccounts.test.invoke({ id, model });
        setTestResults((prev) => ({ ...prev, [id]: result }));
        await reload({ silent: true });
        return result;
      } finally {
        setAccountBusy(id, null);
      }
    },
    [reload, setAccountBusy]
  );

  const updateFailoverPolicy = useCallback(async (provider: string, enabled: boolean) => {
    setPolicyBusyProviders((prev) => ({ ...prev, [provider]: true }));
    // Optimistic: reflect the requested value immediately, roll back on failure.
    setPolicyOverrides((prev) => ({ ...prev, [provider]: enabled }));
    try {
      const saved = await providerAccounts.updatePolicy.invoke({
        provider,
        auto_switch_on_quota_exhausted: enabled,
      });
      const confirmed =
        typeof saved?.auto_switch_on_quota_exhausted === 'boolean' ? saved.auto_switch_on_quota_exhausted : enabled;
      setData((prev) =>
        prev
          ? {
              ...prev,
              groups: prev.groups.map((g) =>
                g.provider === provider ? { ...g, auto_switch_on_quota_exhausted: confirmed } : g
              ),
            }
          : prev
      );
      setPolicyOverrides((prev) => {
        const next = { ...prev };
        delete next[provider];
        return next;
      });
    } catch (err) {
      setPolicyOverrides((prev) => {
        const next = { ...prev };
        delete next[provider];
        return next;
      });
      if (isPolicyUnsupportedError(err)) {
        setPolicyUnsupportedProviders((prev) => ({ ...prev, [provider]: true }));
      }
      throw err;
    } finally {
      setPolicyBusyProviders((prev) => {
        const next = { ...prev };
        delete next[provider];
        return next;
      });
    }
  }, []);

  const viewData = useMemo(() => {
    if (!data || Object.keys(policyOverrides).length === 0) return data;
    return {
      ...data,
      groups: data.groups.map((g) =>
        g.provider in policyOverrides ? { ...g, auto_switch_on_quota_exhausted: policyOverrides[g.provider] } : g
      ),
    };
  }, [data, policyOverrides]);

  const clearLoginSession = useCallback((id: string) => {
    setLoginSessions((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  return {
    data: viewData,
    loading,
    refreshing,
    error,
    busyByAccount,
    loginSessions,
    testResults,
    reload,
    createAccount,
    renameAccount,
    deleteAccount,
    refreshAccount,
    activateAccount,
    policyBusyProviders,
    policyUnsupportedProviders,
    updateFailoverPolicy,
    startLogin,
    cancelLogin,
    logoutAccount,
    testAccount,
    clearLoginSession,
  };
}
