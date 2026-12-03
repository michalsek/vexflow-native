import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';

import DropDown from './DropDown';

const OPTIONS = [
  { label: 'C4', value: 'c/4' },
  { label: 'D4', value: 'd/4' },
  { label: 'E4', value: 'e/4' },
];

describe('DropDown', () => {
  it('renders selected option label', () => {
    const { getByText } = render(
      <DropDown options={OPTIONS} value="d/4" onChange={() => {}} />
    );

    expect(getByText('D4')).toBeTruthy();
  });

  it('opens on trigger press, calls onChange and closes on option select', () => {
    const handleChange = jest.fn();
    const { getByTestId, getByText, queryByText } = render(
      <DropDown options={OPTIONS} value="c/4" onChange={handleChange} />
    );

    expect(queryByText('E4')).toBeNull();
    fireEvent.press(getByTestId('dropDownTrigger'));
    fireEvent.press(getByText('E4'));

    expect(handleChange).toHaveBeenCalledWith('e/4');
    expect(queryByText('E4')).toBeNull();
  });
});
