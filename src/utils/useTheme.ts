/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useContext } from 'react';
import { DXBThemeContext } from './themeSystem';
import { UserTheme } from './userPreferencesStore';

export function useEffectiveTheme(): {
  themeSetting: UserTheme;
  effectiveTheme: UserTheme;
  isLight: boolean;
} {
  const { themeSetting, effectiveTheme, isLight } = useContext(DXBThemeContext);

  return {
    themeSetting,
    effectiveTheme,
    isLight,
  };
}
