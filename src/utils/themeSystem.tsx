/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  UserPreferences,
  UserPreferencesStore,
  UserTheme,
  useUserPreferences,
} from './userPreferencesStore';
import { DXBThemeTokens, lightDXBThemeTokens, darkDXBThemeTokens, themeVariableMap } from './themeTokens';
import {
  applyDesignThemeMode,
  applyDesignThemeToDom,
  DEFAULT_DESIGN_THEME_ID,
  resolveThemeById,
} from '../services/designStudioService';

export interface DXBThemeContextType {
  userId: string;
  preferences: UserPreferences;
  themeSetting: UserTheme;
  effectiveTheme: UserTheme;
  isLight: boolean;
  isDark: boolean;
  tokens: DXBThemeTokens;
  setTheme: (theme: UserTheme) => void;
  toggleTheme: () => void;
}

const defaultPreferences: UserPreferences = {
  userId: 'guest',
  theme: 'dxb-light',
  fontSize: 'md',
  layoutPreferences: {},
  workspacePreferences: {},
};

export const DXBThemeContext = createContext<DXBThemeContextType>({
  userId: 'guest',
  preferences: defaultPreferences,
  themeSetting: 'dxb-light',
  effectiveTheme: 'dxb-light',
  isLight: true,
  isDark: false,
  tokens: lightDXBThemeTokens,
  setTheme: () => {},
  toggleTheme: () => {},
});

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export const DXBThemeProvider: React.FC<{ children: React.ReactNode; userId?: string }> = ({
  children,
  userId,
}) => {
  // Read theme strictly from currentUser.preferences.theme via UserPreferencesStore
  const preferences = useUserPreferences(userId);
  const [, setThemeRevision] = useState(0);
  useEffect(() => {
    return UserPreferencesStore.subscribe(() => setThemeRevision((r) => r + 1));
  }, []);
  const themeSetting: UserTheme = preferences.theme === 'dxb-dark' ? 'dxb-dark' : 'dxb-light';
  const activeDesignThemeId = preferences.workspacePreferences?.activeDesignThemeId || null;
  const activeDesignThemeMode = preferences.workspacePreferences?.activeDesignThemeMode;
  const userThemes = UserPreferencesStore.getUserDesignThemes(preferences.userId);
  const resolvedDesignTheme = resolveThemeById(activeDesignThemeId, userThemes);
  const activeDesignTheme =
    resolvedDesignTheme &&
    activeDesignThemeId === DEFAULT_DESIGN_THEME_ID &&
    (activeDesignThemeMode === 'light' || activeDesignThemeMode === 'dark')
      ? applyDesignThemeMode(resolvedDesignTheme, activeDesignThemeMode)
      : resolvedDesignTheme;
  const effectiveTheme: UserTheme = activeDesignTheme
    ? activeDesignTheme.mode === 'dark'
      ? 'dxb-dark'
      : 'dxb-light'
    : themeSetting;

  const isLight = effectiveTheme === 'dxb-light';
  const isDark = !isLight;
  const tokens = useMemo(() => (isLight ? lightDXBThemeTokens : darkDXBThemeTokens), [isLight]);

  const setTheme = (newTheme: UserTheme) => {
    const targetMode: 'dark' | 'light' = newTheme === 'dxb-dark' ? 'dark' : 'light';
    if (activeDesignTheme) {
      // Keep the DESIGN.md theme active and switch it between its light and dark variants
      UserPreferencesStore.setTheme(newTheme, preferences.userId);
      if (activeDesignThemeId === DEFAULT_DESIGN_THEME_ID) {
        UserPreferencesStore.updateUserPreferences(
          { workspacePreferences: { activeDesignThemeMode: targetMode, baseThemeExplicit: false } },
          preferences.userId
        );
      } else {
        const switched = applyDesignThemeMode(activeDesignTheme, targetMode);
        UserPreferencesStore.saveUserDesignTheme(
          { ...switched, id: activeDesignTheme.id, name: activeDesignTheme.name, isBuiltIn: false },
          preferences.userId
        );
      }
      return;
    }
    // Base DXB OPS Light/Dark toggle when no DESIGN.md theme is active
    UserPreferencesStore.setActiveDesignThemeId(null, preferences.userId);
    UserPreferencesStore.updateUserPreferences(
      { workspacePreferences: { baseThemeExplicit: true } },
      preferences.userId
    );
    UserPreferencesStore.setTheme(newTheme, preferences.userId);
  };

  const toggleTheme = () => {
    const nextTheme: UserTheme = isLight ? 'dxb-dark' : 'dxb-light';
    setTheme(nextTheme);
  };

  // Sync DOM attributes, theme classes, and CSS custom properties synchronously on :root & body
  // strictly for this browser session.
  useIsomorphicLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const body = document.body;

    if (activeDesignTheme) {
      applyDesignThemeToDom(activeDesignTheme, effectiveTheme);
      return;
    }

    root.removeAttribute('data-design-active');
    document.querySelectorAll<HTMLElement>('[data-dxb-app-wrapper]').forEach((el) => el.removeAttribute('style'));
    root.setAttribute('data-theme', effectiveTheme);
    body.setAttribute('data-theme', effectiveTheme);
    root.style.colorScheme = isLight ? 'light' : 'dark';

    if (isLight) {
      root.classList.remove('theme-dxb-dark', 'theme-stealth');
      root.classList.add('theme-dxb-light');
      body.classList.remove('theme-dxb-dark', 'theme-stealth');
      body.classList.add('theme-dxb-light');
    } else {
      root.classList.remove('theme-dxb-light');
      root.classList.add('theme-dxb-dark');
      body.classList.remove('theme-dxb-light');
      body.classList.add('theme-dxb-dark');
    }

    Object.entries(tokens).forEach(([key, value]) => {
      if (key === 'name') return;
      const cssVar = themeVariableMap[key as keyof Omit<DXBThemeTokens, 'name'>];
      if (cssVar) {
        root.style.setProperty(cssVar, value);
      }
    });
  }, [effectiveTheme, isLight, tokens, activeDesignThemeId, preferences.userId, activeDesignTheme?.id, activeDesignTheme?.mode, activeDesignTheme?.updatedAt]);

  const contextValue = useMemo(
    () => ({
      userId: preferences.userId,
      preferences,
      themeSetting,
      effectiveTheme,
      isLight,
      isDark,
      tokens,
      setTheme,
      toggleTheme,
    }),
    [preferences, themeSetting, effectiveTheme, isLight, isDark, tokens]
  );

  return (
    <DXBThemeContext.Provider value={contextValue}>
      <div
        data-dxb-app-wrapper="true"
        data-theme={effectiveTheme}
        className={`min-h-screen transition-colors duration-200 theme-${effectiveTheme} bg-[var(--theme-bg)] text-[var(--theme-text)]`}
      >
        {children}
      </div>
    </DXBThemeContext.Provider>
  );
};

export function useDXBTheme(): DXBThemeContextType {
  return useContext(DXBThemeContext);
}

// Backward Compatibility Exports
export const GlobalThemeRegistry = DXBThemeProvider;
export function useThemeTokens() {
  return useDXBTheme();
}
export function useEffectiveTheme() {
  const theme = useDXBTheme();
  return {
    themeSetting: theme.themeSetting,
    effectiveTheme: theme.effectiveTheme,
    isLight: theme.isLight,
  };
}
