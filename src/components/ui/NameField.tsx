'use client';

import { useTranslations } from 'next-intl';
import { Field, type FieldProps } from '@/components/ui/Field';
import { personNameOk, typedPersonName } from '@/lib/names';

export interface NameFieldProps extends Omit<FieldProps, 'onChange' | 'value' | 'ltr'> {
  value: string;
  onValue: (value: string) => void;
}

/**
 * The one box for a person's name (owner 2026-12-12): UPPERCASE English A–Z and single spaces.
 * Lowercase turns into capitals while typing; other letters, digits and signs are not taken.
 * Always left-to-right, also inside Kurdish/Arabic screens. An old name in another script shows
 * "Fix name" until it is typed again.
 */
export function NameField({ value, onValue, hint, error, ...rest }: NameFieldProps) {
  const t = useTranslations('common');
  const needsFix = value.trim() !== '' && !personNameOk(value.trim());
  return (
    <Field
      {...rest}
      ltr
      lang="en"
      dir="ltr"
      value={value}
      autoComplete="off"
      autoCapitalize="characters"
      autoCorrect="off"
      spellCheck={false}
      maxLength={80}
      hint={needsFix ? t('fixNameHint') : (hint ?? t('nameRuleHint'))}
      error={error ?? null}
      onChange={(e) => onValue(typedPersonName(e.target.value))}
    />
  );
}
