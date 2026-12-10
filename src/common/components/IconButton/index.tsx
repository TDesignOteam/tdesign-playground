import { Button, Tooltip } from 'tdesign-react';

import type { FC, ReactElement, ReactNode } from 'react';
import type { ButtonProps } from 'tdesign-react';

interface Props {
  className?: string;
  disabled?: boolean;
  icon: ReactElement;
  loading?: boolean;
  theme?: ButtonProps['theme'];
  tooltip: ReactNode;
  onClick?: () => void;
}

export const IconButton: FC<Props> = ({ className, disabled, icon, loading, theme, tooltip, onClick }) => {
  const inactive = Boolean(disabled || loading);
  return (
    <Tooltip key={inactive ? 'inactive' : 'active'} content={tooltip} disabled={inactive}>
      <Button
        className={className}
        disabled={inactive}
        icon={icon}
        loading={loading}
        shape="circle"
        size="small"
        tag="button"
        theme={theme}
        variant="text"
        onClick={onClick}
      />
    </Tooltip>
  );
};
