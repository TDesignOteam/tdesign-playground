import classNames from 'classnames';
import { Button, Tooltip } from 'tdesign-react';

import type { FC, ReactElement, ReactNode } from 'react';
import type { ButtonProps } from 'tdesign-react';

import './index.less';

interface CommonProps {
  className?: string;
  icon: ReactElement;
  shape?: ButtonProps['shape'];
  tooltip: ReactNode;
}

type Props = CommonProps & (
  | {
    disabled?: boolean;
    loading?: boolean;
    theme?: ButtonProps['theme'];
    onClick: () => void;
  }
  | {
    disabled?: never;
    loading?: never;
    onClick?: never;
    theme?: 'warning';
  }
);

export const TooltipIcon: FC<Props> = ({ className, disabled, icon, loading, shape = 'circle', theme, tooltip, onClick }) => {
  const readOnly = !onClick;
  const inactive = Boolean(disabled || loading);

  return (
    <Tooltip
      key={inactive ? 'inactive' : 'active'}
      content={tooltip}
      disabled={inactive}
    >
      <Button
        className={classNames('tooltip-icon', { 'tooltip-icon--read-only': readOnly }, className)}
        disabled={inactive}
        icon={icon}
        loading={loading}
        shape={shape}
        size="small"
        tag={readOnly ? 'div' : 'button'}
        theme={theme}
        variant="text"
        onClick={onClick}
      />
    </Tooltip>
  );
};
