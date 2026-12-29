import { useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

import { cleanDecimal, parseDecimal } from '@/nutrition/decimal';

type DecimalInputProps = Omit<
  TextInputProps,
  'value' | 'onChange' | 'onChangeText' | 'keyboardType'
> & {
  value: number | null | undefined;
  onChange: (value: number) => void;
};

/** A number box that keeps the text being typed, so "1." does not collapse back to "1". */
export function DecimalInput({
  value,
  onChange,
  ...props
}: DecimalInputProps): React.JSX.Element {
  const [text, setText] = useState(value == null ? '' : String(value));
  const inSync = (parseDecimal(text) ?? 0) === (value ?? 0);

  return (
    <TextInput
      {...props}
      keyboardType="decimal-pad"
      onChangeText={(next) => {
        const cleaned = cleanDecimal(next);
        setText(cleaned);
        onChange(parseDecimal(cleaned) ?? 0);
      }}
      value={inSync ? text : String(value ?? '')}
    />
  );
}
