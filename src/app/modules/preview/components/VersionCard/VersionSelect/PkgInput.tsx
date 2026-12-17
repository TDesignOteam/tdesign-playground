import { useState } from 'react';
import { InfoCircleIcon } from 'tdesign-icons-react';
import { Button, Input, MessagePlugin } from 'tdesign-react';

import { TooltipIcon } from '@app/components';
import { extensionNames, extensionSource, parseExtension } from '@common/extensions';
import { libraryPackage } from '@common/framework';

import { isPkg, isRelease, parsePkg } from '../../../utils';

import type { FC, FormEvent } from 'react';
import type { Framework } from '@common/framework';

interface Props {
  framework: Framework;
  onEscape: () => void;
  onImport: (url: string) => void;
}

const INSTALL_COMMAND = /^(?:npm\s+(?:i|install)|pnpm\s+add)\s+/;
const QUOTED_ARGUMENT = /^(['"])(.*)\1$/;

function extractPkgLink(value: string, framework: Framework) {
  const text = value.trim();
  const prefix = libraryPackage(framework) + '@';
  const argumentsToCheck = INSTALL_COMMAND.test(text) ? text.split(/\s+/).slice(2) : [text];
  const links = argumentsToCheck
    .map(argument => argument.replace(QUOTED_ARGUMENT, '$2').replace(/^https\\:/i, 'https:'))
    .map(link => link.startsWith(prefix) && isRelease(link.slice(prefix.length)) ? link.slice(prefix.length) : link)
    .filter(link => isPkg(link, framework) || parseExtension(link, framework) || isRelease(link));
  if (links.length !== 1) return;

  const pkg = parsePkg(links[0], framework);
  if (pkg) return 'https://pkg.pr.new/Tencent/' + pkg.name + '/' + pkg.name + '@' + pkg.ref;
  return extensionSource(links[0], framework);
}

export const PkgInput: FC<Props> = ({ framework, onImport, onEscape }) => {
  const library = libraryPackage(framework);
  const packages = [library, ...extensionNames(framework)].join('、');
  const [input, setInput] = useState('');
  const [invalid, setInvalid] = useState(false);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = extractPkgLink(input, framework);

    if (!url) {
      setInvalid(true);
      MessagePlugin.error({ content: '请输入包名@版本号或 pkg.pr.new 链接，支持 ' + packages, closeBtn: true });
      return;
    }

    onImport(url);
    setInput('');
  }

  return (
    <form
      className="version-select__package-form"
      onKeyDown={(event) => { if (event.key === 'Escape') onEscape(); }}
      onSubmit={apply}
    >
      <label className="flex flex-1 flex-col gap-td-2 min-w-0">
        <Input
          borderless
          inputClass="version-select__package-input"
          placeholder="包名@版本号、pkg 链接或安装命令"
          prefixIcon={(
            <TooltipIcon
              icon={<InfoCircleIcon />}
              tooltip={(
                <div>
                  <p>{packages}</p>
                  <p>输入包名@版本号或 pkg.pr.new 链接，再在列表中选中。</p>
                  <p>也可以粘贴 npm i 或 pnpm add 命令，每次导入一个包。</p>
                </div>
              )}
            />
          )}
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
