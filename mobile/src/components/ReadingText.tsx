import React from 'react';
import { Text, type TextProps } from 'react-native';
import { useTheme } from '../context/ThemeContext';

export interface ReadingTextProps extends TextProps {
  kind?: 'body' | 'arabic' | 'small' | 'title';
}

/**
 * Reading content text component that strictly follows the user's numeric fontSizePx
 * (10–50 px) independent of OS accessibility scaling so 50 px stays predictable.
 */
export function ReadingText({ kind = 'body', style, ...rest }: ReadingTextProps) {
  const { metrics, colors } = useTheme();
  const baseStyle =
    kind === 'arabic'
      ? {
          fontSize: metrics.arabic,
          lineHeight: metrics.arabicLineHeight,
          writingDirection: 'rtl' as const,
          textAlign: 'right' as const,
        }
      : kind === 'small'
      ? {
          fontSize: metrics.small,
          lineHeight: Math.round(metrics.small * 1.45),
        }
      : kind === 'title'
      ? {
          fontSize: metrics.title,
          lineHeight: Math.round(metrics.title * 1.4),
          fontWeight: '800' as const,
        }
      : {
          fontSize: metrics.body,
          lineHeight: metrics.lineHeight,
        };

  return <Text allowFontScaling={false} {...rest} style={[{ color: colors.text }, baseStyle, style]} />;
}
