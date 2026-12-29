import { useState } from 'react';
import { HelpCircleIcon } from 'tdesign-icons-react';
import { Button, Input, MessagePlugin, Tooltip } from 'tdesign-react';

import { extensionSource, parseExtension } from '../../../../../../common/extensions';
import { isLibraryRelease, isPkg, isRuntimePair, parsePkg } from '../../../utils';

import type { FC, SubmitEvent } from 'react';
import type { Environment } from '../../../../../../common/config';

interface Props {
  environment: Environment;
  runtimeVersion: string;
  onEscape: () => void;
  onImport: (url: string) => void;
}

const INSTALL_COMMAND = /^npm\s+i\s+/;
const QUOTED_ARGUMENT = /^(['"])(.*)\1$/;

function extractPkgLink(value: string, environment: Environment) {
  const text = value.trim();
  const prefix = environment.packageName + '@';
  const argumentsToCheck = INSTALL_COMMAND.test(text) ? text.split(/\s+/).slice(2) : [text];
  const links = argumentsToCheck
    .map(argument => argument.replace(QUOTED_ARGUMENT, '$2').replace(/^https\\:/i, 'https:'))
    .map(link => link.startsWith(prefix) && isLibraryRelease(link.slice(prefix.length), environment) ? link.slice(prefix.length) : link)
    .filter(link => isPkg(link, environment) || parseExtension(link, environment) || isLibraryRelease(link, environment));
  if (links.length !== 1) return;

  const pkg = parsePkg(links[0], environment);
  if (pkg) return 'https://pkg.pr.new/' + pkg.repo + '/' + pkg.name + '@' + pkg.ref;
  return extensionSource(links[0], environment);
}

export const PkgInput: FC<Props> = ({ environment, runtimeVersion, onEscape, onImport }) => {
  const packages = [environment.packageName, ...(environment.icons ? [environment.icons.name] : []), ...(environment.optional ?? [])];

  const [input, setInput] = useState('');
  const [invalid, setInvalid] = useState(false);

  function apply(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = extractPkgLink(input, environment);

    if (!url) {
      setInvalid(true);
      MessagePlugin.error({
        closeBtn: true,
        content: '无法导入，请检查包名或链接。支持的依赖包括 ' + packages.join('、'),
      });
      return;
    }

    if (isLibraryRelease(url, environment) && !isRuntimePair(url, runtimeVersion, environment)) {
      setInvalid(true);
      MessagePlugin.error('主库版本与当前 Vue 运行时不兼容，请切换运行时后导入');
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
          placeholder="包名@版本、pkg.pr.new 链接或 npm i 包名"
          prefixIcon={(
            <Tooltip
              content={'支持的依赖：' + packages.join('、')}
              trigger="hover"
            >
              <span
                className="version-select__package-help"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
              >
                <HelpCircleIcon />
              </span>
            </Tooltip>
          )}
          size="small"
          status={invalid ? 'error' : 'default'}
          value={input}
          onChange={(value) => {
            setInvalid(false);
            setInput(String(value));
          }}
          onPaste={({ e, pasteValue }) => {
            const url = extractPkgLink(pasteValue, environment);
            if (!url) return;

            e.preventDefault();
            setInvalid(false);
            setInput(url);
          }}
        />
      </label>
      <Button
        className="flex-none"
        disabled={!input.trim()}
        size="small"
        tag="button"
        type="submit"
        variant="text"
      >
        导入
      </Button>
    </form>
  );
};
