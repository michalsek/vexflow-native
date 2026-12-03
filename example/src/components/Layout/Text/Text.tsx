import { StyleSheet, Text } from 'react-native';

import { useColorScheme } from '../../../hooks/useColorScheme';
import { type BodyTextProps } from './types';
import { getBodyTextColor } from './utils';

// Renders themed body text for layout usage.
const BodyText: React.FC<BodyTextProps> = ({
  variant = 'default',
  style,
  ...textProps
}) => {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  return (
    <Text
      {...textProps}
      style={[styles.text, { color: getBodyTextColor(variant, isDark) }, style]}
    />
  );
};

const styles = StyleSheet.create({
  text: {
    fontSize: 14,
    lineHeight: 20,
  },
});

export default BodyText;
