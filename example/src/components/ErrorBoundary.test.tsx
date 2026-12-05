import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';

import ErrorBoundary from './ErrorBoundary';

let shouldThrow = true;

const Flaky = () => {
  if (shouldThrow) {
    throw new Error('render failed');
  }
  return <Text>recovered</Text>;
};

describe('ErrorBoundary', () => {
  it('shows the error message and re-renders children on Try again', () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { getByText } = render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>
    );

    expect(getByText('render failed')).toBeTruthy();

    shouldThrow = false;
    fireEvent.press(getByText('Try again'));

    expect(getByText('recovered')).toBeTruthy();
  });
});
