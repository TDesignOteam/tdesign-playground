import {
  Button,
  Popup,
  version,
} from 'tdesign-react';

import type { FC } from 'react';

const Demo: FC = () => {
  return (
    <Popup
      content={`Hello, TDesign ${version}!`}
      showArrow
      trigger="click"
    >
      <Button variant="outline">
        打开 Demo
      </Button>
    </Popup>
  );
};

export default Demo;
