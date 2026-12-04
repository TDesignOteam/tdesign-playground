import { useState } from 'react';
import classNames from 'classnames';
import { LinkIcon } from 'tdesign-icons-react';
import { Button, Input, MessagePlugin } from 'tdesign-react';

import { isPrPackage } from '../../utils';

import styles from './index.module.css';

import type { FC, FormEvent } from 'react';

interface Props {
  version: string;
  onApply: (source: string) => void;
}

export const PrPackageInput: FC<Props> = ({ version, onApply }) => {
  const [url, setUrl] = useState(isPrPackage(version) ? version : '');
  const [invalid, setInvalid] = useState(false);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const source = url.trim();
    if (!isPrPackage(source)) {
      setInvalid(true);
      MessagePlugin.error('请输入有效的 pkg.pr.new 链接');
      return;
    }
    onApply(source);
  }

  return (
    <form
      className={classNames(
        'flex flex-none gap-td-4 items-start max-[620px]:items-end',
        'mt-td-5 pt-td-5',
        'border-t border-t-solid border-td-stroke',
      )}
      onSubmit={apply}
    >
      <label className={classNames(styles.field, styles.prField)}>
        <span>从链接添加</span>
        <Input
          placeholder="粘贴 pkg.pr.new 链接"
          status={invalid ? 'error' : 'default'}
          value={url}
          onChange={(value) => {
            setInvalid(false);
            setUrl(String(value));
          }}
        />
      </label>
      <Button icon={<LinkIcon />} type="submit" variant="outline">导入版本</Button>
    </form>
  );
};
