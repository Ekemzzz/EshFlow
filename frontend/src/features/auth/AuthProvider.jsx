import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clearAccessToken,
  refreshSession,
  setAccessToken,
  setUnauthorizedHandler,
} from '../../lib/api-client';
import { AuthContext } from './auth-context';
import * as authService from './auth-service';
import * as notificationService from '../notifications/notification-service';

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null });

  useEffect(() => {
    const unsubscribe = setUnauthorizedHandler(() => {
      clearAccessToken();
      setState({ status: 'unauthenticated', user: null });
    });

    refreshSession()
      .then((session) => setState({ status: 'authenticated', user: session.user }))
      .catch(() => setState({ status: 'unauthenticated', user: null }));

    return unsubscribe;
  }, []);

  const login = useCallback(async (credentials) => {
    const session = await authService.login(credentials);
    setAccessToken(session.accessToken);
    setState({ status: 'authenticated', user: session.user });
    return session.user;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    clearAccessToken();
    setState({ status: 'unauthenticated', user: null });
  }, []);

  const updateProfile = useCallback(async (data) => {
    const result = await authService.updateProfile(data);
    setState((current) => ({ ...current, user: result.user }));
    return result.user;
  }, []);

  const updateNotificationPreferences = useCallback(async (preferences) => {
    const result = await notificationService.updateNotificationPreferences(preferences);
    setState((current) => ({ ...current, user: { ...current.user, ...result.preferences } }));
    return result.preferences;
  }, []);

  const value = useMemo(
    () => ({ ...state, login, logout, updateProfile, updateNotificationPreferences }),
    [state, login, logout, updateProfile, updateNotificationPreferences],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
