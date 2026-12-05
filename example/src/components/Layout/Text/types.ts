import type { TextProps } from 'react-native';

export type BodyTextVariant = 'default' | 'muted';

export type BodyTextProps = TextProps & {
  variant?: BodyTextVariant;
};
