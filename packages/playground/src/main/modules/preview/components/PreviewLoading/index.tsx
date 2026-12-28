import { Loading } from 'tdesign-react';

import type { FC } from 'react';

interface Props {
  text: string;
}

export const PreviewLoading: FC<Props> = ({ text }) => (
  <div className="grid inset-0 place-items-center absolute z-1 bg-td-container">
    <Loading
      size="32px"
      text={<span className="ms-td-4">{text}</span>}
    />
  </div>
);
