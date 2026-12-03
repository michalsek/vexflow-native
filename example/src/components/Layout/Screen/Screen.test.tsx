import { Text } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';
import { render } from '@testing-library/react-native';

import Screen from './Screen';

jest.mock('react-native-safe-area-context', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    SafeAreaView: ({ children, ...props }: any) =>
      React.createElement(View, props, children),
  };
});

describe('Screen', () => {
  it.each<{ safeAreaEdges?: Edge[]; edges: Edge[] }>([
    { edges: ['right', 'bottom', 'left', 'top'] },
    {
      safeAreaEdges: ['left', 'right', 'bottom'],
      edges: ['left', 'right', 'bottom'],
    },
  ])('applies safe-area edges $edges', ({ safeAreaEdges, edges }) => {
    const { getByTestId } = render(
      <Screen testID="screen" safeAreaEdges={safeAreaEdges}>
        <Text>Body</Text>
      </Screen>
    );

    expect(getByTestId('screen').props.edges).toEqual(edges);
  });
});
