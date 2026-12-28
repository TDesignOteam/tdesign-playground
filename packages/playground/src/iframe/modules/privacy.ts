import type { IframeAdapter } from '../type';

let controls: IframeAdapter['controls'];
const fields = 'input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=range],[type=hidden]),textarea,[contenteditable]:not([contenteditable=false])';
const usedSamples = new Set<string>();
const passwords = new WeakSet<Element>();
const samples = {
  card: '0000000000000000',
  email: 'demo@example.invalid',
  file: 'sandbox-demo.txt',
  otp: '000000',
  password: 'Demo!23456',
  phone: '00000000000',
  secret: 'sandbox-demo-key',
};

export function sampleFor(type: string, hint: string) {
  const name = hint.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').toLowerCase();
  if (type === 'file') return samples.file;

  if (type === 'password' || /密码|口令|密碼|\b(pass(word|code|phrase)?|pwd)\b/.test(name)) {
    return samples.password;
  }

  if (type === 'email' || /邮箱|邮件地址|\be ?mail\b/.test(name)) return samples.email;
  if (type === 'tel' || /手机号?|电话|\b(tel(ephone)?|mobile|phone)\b/.test(name)) return samples.phone;

  if (/验证码|动态码|\b(otp|one time code|verification code|sms code|captcha)\b/.test(name)) {
    return samples.otp;
  }

  if (/银行卡|信用卡|卡号|\b(cc |card number|credit card|cvv|cvc)/.test(name)) return samples.card;

  if (/密钥|令牌|身份证|\b(api ?key|secret|token|access key|private key)\b/.test(name)) {
    return samples.secret;
  }
}

function sample(field: Element) {
  // 密码切换为明文后仍按敏感字段处理
  if (field instanceof HTMLInputElement && field.type === 'password') passwords.add(field);
  if (passwords.has(field)) return samples.password;

  const labels = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    ? Array.from(field.labels ?? [], label => label.textContent)
    : [];
  const hints = ['id', 'name', 'aria-label', 'placeholder', 'autocomplete'].map(key => field.getAttribute(key));
  const formLabel = controls?.formLabel?.(field);

  return sampleFor(field instanceof HTMLInputElement ? field.type : '', [...hints, ...labels, formLabel].join(' '))
    ?? (field.closest('[data-sensitive]') ? samples.secret : undefined);
}

export function isSensitive(element: Element) {
  if (element.closest('[data-sensitive]')) return true;

  const field = element.closest(fields) ?? element.closest('label')?.control;
  return !!field && !!sample(field);
}

/**
 * 汇总敏感字段值、文件名和示例值，供快照采集时识别页面回显
 */
export function privateValues() {
  const values = new Set(usedSamples);

  for (const field of document.querySelectorAll(fields)) {
    if (!sample(field)) continue;
    const value = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value : field.textContent;
    if (value) values.add(value);
    if (field instanceof HTMLInputElement && field.files) {
      for (const file of field.files) {
        values.add(file.name);
      }
    }
  }
  return (text: string) => {
    for (const value of values) {
      if (text.includes(value)) return true;
    }
    return false;
  };
}

/**
 * 在沙盒内识别敏感输入并使用示例值，返回事件清理函数
 */
export function installPrivateFields(adapter: IframeAdapter['controls']) {
  controls = adapter;
  const controller = new AbortController();
  const simulated = new WeakSet<Event>();
  const locked = new WeakSet<Element>();

  function protect(field: Element) {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;

    if (!sample(field)) {
      if (locked.delete(field)) field.readOnly = false;
      return;
    }

    if (!field.readOnly && field.type !== 'file') {
      locked.add(field);
      field.readOnly = true;
    }
  }

  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.target instanceof Element) {
        if (change.target.matches(fields)) protect(change.target);
        if (change.attributeName === 'data-sensitive') {
          change.target.querySelectorAll(fields).forEach(protect);
        }
      }

      for (const node of change.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(fields)) protect(node);
        node.querySelectorAll(fields).forEach(protect);
      }
    }
  });

  observer.observe(document.body, {
    attributeFilter: ['type', 'name', 'placeholder', 'autocomplete', 'aria-label', 'id', 'readonly', 'data-sensitive'],
    childList: true,
    subtree: true,
  });
  document.querySelectorAll(fields).forEach(protect);

  function guard(event: Event) {
    if (simulated.has(event) || !(event.target instanceof Element)) return;

    const field = event.target.closest<HTMLElement>(fields);
    if (!field) return;

    const value = sample(field);
    if (!value) return;

    const key = event instanceof KeyboardEvent ? event.key : '';
    if (key === 'Tab') return;

    protect(field);

    event.preventDefault();
    event.stopImmediatePropagation();
    const clear = key === 'Backspace' || key === 'Delete' || event.type === 'input' || event.type === 'change';
    if (!clear && event.type !== 'click' && key !== 'Enter' && key !== ' ') return;

    if (field.matches(':disabled') || (event instanceof KeyboardEvent && (event.type !== 'keydown' || event.repeat))) {
      return;
    }

    if (field instanceof HTMLInputElement && field.type === 'file') {
      const transfer = new DataTransfer();

      if (!clear && !field.files?.length) {
        transfer.items.add(new File(['demo'], samples.file, { type: 'text/plain' }));
      }

      field.files = transfer.files;
    } else if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      if (field.readOnly && !locked.has(field)) return;

      const prototype = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      const next = clear || field.value ? '' : value.slice(0, field.maxLength < 0 ? undefined : field.maxLength);
      Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, next);
    } else {
      field.textContent = clear || field.textContent ? '' : value;
    }

    usedSamples.add(value);
    for (const type of ['input', 'change']) {
      const update = new Event(type, { bubbles: true });
      simulated.add(update);
      field.dispatchEvent(update);
    }
  }

  for (const type of ['click', 'keydown', 'keyup', 'keypress', 'beforeinput', 'paste', 'drop', 'input', 'change']) {
    window.addEventListener(type, guard, {
      capture: true,
      signal: controller.signal,
    });
  }
  return () => {
    controls = undefined;
    usedSamples.clear();
    controller.abort();
    observer.disconnect();
  };
}
