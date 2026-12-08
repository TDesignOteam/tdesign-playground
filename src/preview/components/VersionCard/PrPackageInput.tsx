import { useState } from 'react';
import { LinkIcon } from 'tdesign-icons-react';
import { Button, Input, MessagePlugin } from 'tdesign-react';

import { isPrPackage } from '../../utils';

import styles from './index.module.css';

import type { FC, FormEvent } from 'react';
import type { Framework } from '../../../common/framework';

interface Props {
  framework: Framework;
  onApply: (source: string) => void;
  onEscape: () => void;
}

const INSTALL_COMMAND = /^npm\s+(?:i|install)\s+/;
const QUOTED_ARGUMENT = /^(['"])(.*)\1$/;

function extractPackageLink(value: string, framework: Framework) {
  const text = value.trim();
  const argumentsToCheck = INSTALL_COMMAND.test(text) ? text.split(/\s+/).slice(2) : [text];
  const links = argumentsToCheck
    .map(argument => argument.replace(QUOTED_ARGUMENT, '$2').replace(/^https\\:/i, 'https:'))
    .filter(link => isPrPackage(link, framework));
  if (links.length === 1) return links[0];
}

export const PrPackageInput: FC<Props> = ({ framework, onApply, onEscape }) => {
  const [url, setUrl] = useState('');
  const [invalid, setInvalid] = useState(false);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const source = extractPackageLink(url, framework);
    if (!source) {
      setInvalid(true);
      MessagePlugin.error('请输入有效的 pkg.pr.new 链接');
      return;
    }
    onApply(source);
  }

  return (
    <form
      className={styles.prPackage}
      onKeyDown={(event) => { if (event.key === 'Escape') onEscape(); }}
      onSubmit={apply}
    >
      <label className="flex flex-1 flex-col gap-td-2 min-w-0">
        <Input
          borderless
          inputClass={styles.prPackageInput}
          placeholder="粘贴 pkg.pr.new 链接或该包的 npm i 命令"
          prefixIcon={<LinkIcon />}
          size="small"
          status={invalid ? 'error' : 'default'}
          value={url}
          onChange={(value) => {
            setInvalid(false);
            setUrl(String(value));
          }}
          onPaste={({ e, pasteValue }) => {
            const source = extractPackageLink(pasteValue, framework);
            if (!source) return;
            e.preventDefault();
            setInvalid(false);
            setUrl(source);
          }}
        />
      </label>
      <Button className="flex-none" disabled={!url.trim()} size="small" tag="button" type="submit" variant="text">
        导入
      </Button>
    </form>
  );
};
