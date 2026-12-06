import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { StudioIcon } from './StudioIcon';
import './StudioSelect.css';

type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  label: string;
  className?: string;
  value: T;
  options: readonly Option<T>[];
  disabled?: boolean;
  onChange: (value: T) => void;
};

export function StudioSelect<T extends string>({ label, className, value, options, disabled, onChange }: Props<T>) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef({ text: '', time: 0 });
  const [requestedIndex, setActive] = useState<number | null>(null);
  const active = requestedIndex == null || !options.length ? null : Math.min(requestedIndex, options.length - 1);
  const open = active != null && !disabled;
  const selected = Math.max(0, options.findIndex((option) => option.value === value));

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = button.current!;
    const menu = list.current!;
    const viewport = window.visualViewport;
    function position() {
      const rect = anchor.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const height = viewport?.height ?? document.documentElement.clientHeight;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const below = top + height - rect.bottom - 12;
      const above = rect.top - top - 12;
      const ideal = Math.min(272, menu.scrollHeight + 2);
      const up = below < ideal && above > below;
      const available = Math.max(0, up ? above : below);
      menu.style.maxHeight = `${Math.min(272, available)}px`;
      menu.style.maxWidth = `${Math.max(0, width - 16)}px`;
      menu.style.minWidth = `${Math.min(rect.width, width - 16)}px`;
      menu.style.left = `${Math.max(left + 8, Math.min(rect.left, left + width - menu.offsetWidth - 8))}px`;
      menu.style.top = `${up ? rect.top - menu.offsetHeight - 4 : rect.bottom + 4}px`;
    }
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!anchor.contains(target) && !menu.contains(target)) setActive(null);
    }
    position();
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      search.current.text = '';
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [open, options.length]);

  useLayoutEffect(() => {
    if (!open || active == null) return;
    const menu = list.current!;
    const item = menu.children[active] as HTMLElement | undefined;
    if (!item) return;
    if (item.offsetTop < menu.scrollTop) menu.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > menu.scrollTop + menu.clientHeight) {
      menu.scrollTop = item.offsetTop + item.offsetHeight - menu.clientHeight;
    }
  }, [active, open]);

  function choose(index: number) {
    setActive(null);
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
  }

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
    if (event.key === 'Tab') {
      if (open && active != null) choose(active);
      return;
    }
    const index = active ?? selected;
    switch (event.key) {
      case 'Enter': case ' ':
        if (open) choose(index);
        else setActive(selected);
        break;
      case 'Escape':
        if (!open) return;
        setActive(null);
        break;
      case 'ArrowDown':
        setActive(!open && event.altKey ? selected : Math.min(options.length - 1, index + 1));
        break;
      case 'ArrowUp':
        if (event.altKey && open) choose(index);
        else setActive(Math.max(0, index - 1));
        break;
      case 'Home': setActive(0); break;
      case 'End': setActive(options.length - 1); break;
      default: {
        if (event.key.length !== 1 || event.altKey) return;
        const letter = event.key.toLocaleLowerCase();
        const now = performance.now();
        const previous = now - search.current.time < 700 ? search.current.text : '';
        const text = previous === letter ? letter : previous + letter;
        search.current = { text, time: now };
        const start = text.length === 1 ? index + 1 : index;
        for (let i = 0; i < options.length; i++) {
          const candidate = (start + i) % options.length;
          if (options[candidate].label.toLocaleLowerCase().startsWith(text)) {
            setActive(candidate);
            break;
          }
        }
      }
    }
    event.preventDefault();
    event.stopPropagation();
  }

  return <>
    <label className={className} htmlFor={id}>
      <span id={`${id}-label`}>{label}</span>
      <button className="studio-select__trigger" type="button" role="combobox" id={id} ref={button}
        disabled={disabled} aria-labelledby={`${id}-label`} aria-haspopup="listbox" aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined} aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); setActive(open ? null : selected); }}
        onBlur={() => setActive(null)} onKeyDown={keyDown}>
        <span>{options[selected]?.label}</span><StudioIcon name="right" size={13} />
      </button>
    </label>
    {open && createPortal(
      <div className="studio-select__menu" role="listbox" id={`${id}-list`} aria-labelledby={`${id}-label`} ref={list}>
        {options.map((option, index) => <div className="studio-select__option" role="option" key={option.value}
          id={`${id}-${index}`} aria-selected={index === selected} data-active={index === active || undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => { choose(index); if (event.detail > 0) button.current?.blur(); }}>
          <span>{option.label}</span>
          {index === selected && <StudioIcon name="check" size={13} />}
        </div>)}
      </div>, document.body)}
  </>;
}
