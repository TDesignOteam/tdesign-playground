import { Button, Tooltip } from 'tdesign-react';

import type { FC, ReactElement, ReactNode } from 'react';
import type { TooltipProps } from 'tdesign-react';

interface Props {
  className?: string;
  disabled?: boolean;
  icon: ReactElement;
  loading?: boolean;
  placement?: TooltipProps['placement'];
  tooltip: ReactNode;
  onClick?: () => void;
}

export const IconButton: FC<Props> = ({ className, disabled, icon, loading, placement, tooltip, onClick }) => {
  const inactive = Boolean(disabled || loading);

  // 重置提示以关闭禁用前已展开的浮层
  return (
    <Tooltip key={inactive ? 'inactive' : 'active'} content={tooltip} disabled={inactive} placement={placement}>
      <Button
        className={className}
        disabled={inactive}
        icon={icon}
        loading={loading}
        shape="circle"
        size="small"
        tag="button"
        variant="text"
        onClick={onClick}
      />
    </Tooltip>
  );
};
