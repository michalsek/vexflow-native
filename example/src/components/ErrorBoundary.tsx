import { Component, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Column, Heading, Screen, Text } from './Layout';

type ErrorBoundaryState = { message: string | null };

// Shows a screen's render error with a reset instead of unmounting the app.
export default class ErrorBoundary extends Component<
  PropsWithChildren,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { message: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  render() {
    if (this.state.message === null) {
      return this.props.children;
    }

    return (
      <Screen safeAreaEdges={['left', 'right', 'bottom']}>
        <Column gap={4}>
          <Heading level={4}>Something went wrong</Heading>
          <Text variant="muted">{this.state.message}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => this.setState({ message: null })}
            style={styles.button}
          >
            <Text>Try again</Text>
          </Pressable>
        </Column>
      </Screen>
    );
  }
}

const styles = StyleSheet.create({
  button: {
    alignSelf: 'flex-start',
    borderColor: '#9ca3af',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
