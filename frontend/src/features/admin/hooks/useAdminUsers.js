import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  deleteUserApi,
  getAdminSessionSummaryApi,
  getAllUsersApi,
  setUserExamLockApi,
  setUserStatusApi,
  updateUserRoleApi,
} from '../admin.api';
import { isRecentlyOnline, parsePresenceTimestamp } from '../../auth/presence';

export function isUserOnline(user) {
  return Boolean(user?.enabled && isRecentlyOnline(user?.lastSeenAt));
}

export function formatDateTime(value, language) {
  return value
    ? new Date(value).toLocaleString(language || 'vi-VN')
    : '—';
}

export function formatOfflineDuration(value, t) {
  const timestamp = parsePresenceTimestamp(value);
  if (timestamp === null) return '—';

  const minutes = Math.max(
    0,
    Math.floor((Date.now() - timestamp) / 60000)
  );

  if (minutes < 1) return t('dashboard.teacher.justOffline');
  if (minutes < 60) {
    return `${minutes} ${t('dashboard.teacher.minutes')}`;
  }

  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  if (hours < 24) {
    return `${hours} ${t('dashboard.teacher.hours')}${
      mins ? ` ${mins} ${t('dashboard.teacher.minutes')}` : ''
    }`;
  }

  const days = Math.floor(hours / 24);

  return `${days} ${t('dashboard.teacher.days')}${
    hours % 24
      ? ` ${hours % 24} ${t('dashboard.teacher.hours')}`
      : ''
  }`;
}

export default function useAdminUsers({
  accessToken,
  activeSection,
  activeUserTab,
}) {
  const { t } = useTranslation();

  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [sessionSummary, setSessionSummary] = useState(null);
  const [loadingSessionSummary, setLoadingSessionSummary] = useState(true);
  const [sessionSummaryError, setSessionSummaryError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const loadUsers = useCallback(
    async (filters = {}, { silent = false } = {}) => {
      if (!silent) setLoadingList(true);
      setError('');

      try {
        const data = await getAllUsersApi(accessToken, filters);
        setUsers(Array.isArray(data) ? data : []);
      } catch (err) {
        setError(err?.message || t('dashboard.admin.loading'));
      } finally {
        if (!silent) setLoadingList(false);
      }
    },
    [accessToken, t]
  );

  const refreshUsers = useCallback(() => {
    return loadUsers({
      role: roleFilter,
      keyword,
    });
  }, [loadUsers, roleFilter, keyword]);

  const loadSessionSummary = useCallback(async ({ silent = false } = {}) => {
    if (!accessToken) return;
    if (!silent) setLoadingSessionSummary(true);
    setSessionSummaryError('');

    try {
      setSessionSummary(await getAdminSessionSummaryApi(accessToken));
    } catch (err) {
      setSessionSummary(null);
      setSessionSummaryError(err?.message || t('dashboard.admin.sessionSummaryLoadFailed'));
    } finally {
      if (!silent) setLoadingSessionSummary(false);
    }
  }, [accessToken, t]);

  const refreshSessionSummary = useCallback(
    () => loadSessionSummary(),
    [loadSessionSummary]
  );

  useEffect(() => {
    if (!accessToken || activeSection !== 'overview') return;
    loadUsers({});
  }, [accessToken, activeSection, loadUsers]);

  useEffect(() => {
    if (!accessToken || activeSection !== 'overview') return;
    loadSessionSummary();
  }, [accessToken, activeSection, loadSessionSummary]);

  useEffect(() => {
    if (!accessToken || activeSection !== 'users') return;

    const timer = setTimeout(() => {
      loadUsers({
        role: roleFilter,
        keyword,
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [accessToken, activeSection, keyword, roleFilter, loadUsers]);

  useEffect(() => {
    if (!accessToken) return;

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadUsers(
          activeSection === 'users' ? { role: roleFilter, keyword } : {},
          { silent: true }
        );
      }
    }, 10 * 60 * 1000);

    return () => clearInterval(timer);
  }, [accessToken, activeSection, keyword, roleFilter, loadUsers]);

  useEffect(() => {
    if (!accessToken || activeSection !== 'overview') return;

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadSessionSummary({ silent: true });
      }
    }, 60 * 1000);

    return () => clearInterval(timer);
  }, [accessToken, activeSection, loadSessionSummary]);

  const filteredUsers = useMemo(() => {
    if (activeSection !== 'users') return users;

    switch (activeUserTab) {
      case 'online':
        return users.filter(isUserOnline);
      case 'offline':
        return users.filter((user) => !isUserOnline(user));
      case 'teacher':
        return users.filter((user) => user.role === 'TEACHER');
      case 'user':
        return users.filter((user) => user.role === 'USER');
      case 'locked':
        return users.filter((user) => !user.enabled);
      default:
        return users;
    }
  }, [users, activeSection, activeUserTab]);

  const stats = useMemo(
    () => ({
      total: users.length,
      online: users.filter(isUserOnline).length,
      teachers: users.filter((user) => user.role === 'TEACHER').length,
      locked: users.filter((user) => !user.enabled).length,
    }),
    [users]
  );

  const clearError = useCallback(() => setError(''), []);

  const handleRoleChange = useCallback(
    async (userId, newRole) => {
      setError('');

      try {
        await updateUserRoleApi(accessToken, userId, newRole);
        await refreshUsers();
      } catch (err) {
        setError(err?.message || '');
      }
    },
    [accessToken, refreshUsers]
  );

  const handleToggleStatus = useCallback(
    async (targetUser) => {
      setError('');

      try {
        await setUserStatusApi(
          accessToken,
          targetUser.id,
          !targetUser.enabled
        );
        await refreshUsers();
      } catch (err) {
        setError(err?.message || '');
      }
    },
    [accessToken, refreshUsers]
  );

  const handleDelete = useCallback(
    async (targetUser) => {
      setError('');

      const confirmed = window.confirm(
        t('dashboard.admin.confirmDelete', {
          name: targetUser.fullName,
          email: targetUser.email,
        })
      );

      if (!confirmed) return;

      try {
        await deleteUserApi(accessToken, targetUser.id);
        await refreshUsers();
      } catch (err) {
        setError(err?.message || '');
      }
    },
    [accessToken, refreshUsers, t]
  );

  const handleToggleExamLock = useCallback(
    async (targetUser) => {
      setError('');

      try {
        await setUserExamLockApi(
          accessToken,
          targetUser.id,
          !targetUser.examLocked
        );
        await refreshUsers();
      } catch (err) {
        setError(err?.message || '');
      }
    },
    [accessToken, refreshUsers]
  );

  return {
    users,
    filteredUsers,
    stats,
    sessionSummary,
    loadingSessionSummary,
    sessionSummaryError,
    refreshSessionSummary,
    error,
    loadingList,
    keyword,
    setKeyword,
    roleFilter,
    setRoleFilter,
    refreshUsers,
    handleRoleChange,
    handleToggleStatus,
    handleDelete,
    handleToggleExamLock,
    clearError,
  };
}
