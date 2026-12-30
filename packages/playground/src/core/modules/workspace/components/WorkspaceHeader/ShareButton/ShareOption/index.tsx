import { useRef } from 'react';
import { HelpCircleIcon } from 'tdesign-icons-react';
import { Checkbox, Tooltip } from 'tdesign-react';

import type { ComponentRef, FC } from 'react';

interface Props {
  checked: boolean;
  disabled?: boolean;
  help?: string;
  helpLabel: string;
  label: string;
  onChange: (checked: boolean) => void;
}

export const ShareOption: FC<Props> = ({ checked, disabled, help, helpLabel, label, onChange }) => {
  const tooltip = useRef<ComponentRef<typeof Tooltip>>(null);

  return (
    <div className="flex gap-td-2 items-center">
      <Checkbox
        checked={checked}
        disabled={disabled}
        onChange={value => onChange(Boolean(value))}
      >
        {label}
      </Checkbox>
      {help && (
        <Tooltip
          ref={tooltip}
          content={help}
          placement="right"
        >
          <button
            className="share-dialog__help"
            type="button"
            onBlur={() => tooltip.current?.setVisible?.(false)}
            onFocus={({ currentTarget }) => {
              if (currentTarget.matches(':focus-visible')) {
                tooltip.current?.setVisible?.(true);
              }
            }}
          >
            <HelpCircleIcon />
            <span className="sr-only">{helpLabel}</span>
          </button>
        </Tooltip>
      )}
    </div>
  );
};
