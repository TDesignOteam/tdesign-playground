import { useState } from 'react';
import classNames from 'classnames';
import { LinkIcon } from 'tdesign-icons-react';
import { Button, Input, MessagePlugin } from 'tdesign-react';

import { isPkg } from '../../../utils';

import type { FC, FormEvent } from 'react';
import type { Framework } from '../../../../../../common/framework';

interface Props {
  framework: Framework;
  onApply: (url: string) => void;
  onEscape: () => void;
}

const INSTALL_COMMAND = /^npm\s+(?:i|install)\s+/;
const QUOTED_ARGUMENT = /^(['"])(.*)\1$/;

function extractPkgLink(value: string, framework: Framework) {
  const text = value.trim();
  const argumentsToCheck = INSTALL_COMMAND.test(text) ? text.split(/\s+/).slice(2) : [text];
  const links = argumentsToCheck
    .map(argument => argument.replace(QUOTED_ARGUMENT, '$2').replace(/^https\\:/i, 'https:'))
    .filter(link => isPkg(link, framework));
  if (links.length === 1) return links[0];
}

export const PkgInput: FC<Props> = ({ framework, onApply, onEscape }) => {
  const [input, setInput] = useState('');
  const [invalid, setInvalid] = useState(false);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = extractPkgLink(input, framework);

    if (!url) {
      setInvalid(true);
      MessagePlugin.error('请输入有效的 pkg.pr.new 链接');
      return;
    }

    onApply(url);
  }

  return (
    <form
      className={classNames(
        'px-td-4 py-td-3 flex gap-td-3 items-end',
        'border-b border-b-solid bg-td-secondary border-td-stroke',
      )}
      onKeyDown={(event) => { if (event.key === 'Escape') onEscape(); }}
      onSubmit={apply}
    >
      <label className="flex flex-1 flex-col gap-td-2 min-w-0">
        <Input
          borderless
          inputClass="version-select__package-input"
          placeholder="粘贴 pkg.pr.new 链接或该包的 npm i 命令"
          prefixIcon={<LinkIcon />}
          size="small"
          status={invalid ? 'error' : 'default'}
          value={input}
          onChange={(value) => {
            setInvalid(false);
            setInput(String(value));
          }}
          onPaste={({ e, pasteValue }) => {
            const url = extractPkgLink(pasteValue, framework);
            if (!url) return;

            e.preventDefault();
            setInvalid(false);
            setInput(url);
          }}
        />
      </label>
      <Button className="flex-none" disabled={!input.trim()} size="small" tag="button" type="submit" variant="text">
        导入
      </Button>
    </form>
  );
};
