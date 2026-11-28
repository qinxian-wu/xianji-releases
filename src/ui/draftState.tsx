import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { FormHTMLAttributes } from 'react';

type Draft = { dirty: boolean; saving?: boolean; save?: () => Promise<void> };
type Registry = {
  update: (id: string, value: Draft) => void;
  remove: (id: string) => void;
  protectForms: boolean;
};
export const DraftRegistry = createContext<Registry | null>(null);
const InDraftForm = createContext(false);
export function useDraftRegistry(protectForms = false) {
  const drafts = useRef(new Map<string, Draft>());
  const [, render] = useState(0);
  const update = useCallback((id: string, value: Draft) => {
    const old = drafts.current.get(id);
    drafts.current.set(id, value);
    if (
      !old ||
      old.dirty !== value.dirty ||
      !!old.saving !== !!value.saving ||
      !!old.save !== !!value.save
    )
      render(n => n + 1);
  }, []);
  const remove = useCallback((id: string) => {
    if (drafts.current.delete(id)) render(n => n + 1);
  }, []);
  const registry = useMemo(
    () => ({ update, remove, protectForms }),
    [update, remove, protectForms],
  );
  return { registry, drafts };
}
/** Forms and feedback panels explicitly publish their state; no CSS-based inspection. */
export function useDraftStatus(value: Draft) {
  const registry = useContext(DraftRegistry);
  const id = useId();
  useLayoutEffect(() => {
    registry?.update(id, value);
  });
  useLayoutEffect(() => () => registry?.remove(id), [registry, id]);
}
/** Place inside a Sheet so its close guard owns this state. */
export function DraftStatus(value: Draft) {
  useDraftStatus(value);
  return null;
}
export function useDraftValue(value: unknown) {
  const inForm = useContext(InDraftForm);
  const registry = useContext(DraftRegistry);
  const text = JSON.stringify(value);
  const initial = useRef(text);
  useDraftStatus({ dirty: !!registry?.protectForms && inForm && initial.current !== text });
}

/** Owns its native field snapshot, including unnamed inputs; compound controls report values explicitly. */
export function DraftForm({
  draftValue,
  children,
  onChangeCapture,
  ...props
}: FormHTMLAttributes<HTMLFormElement> & { draftValue?: unknown }) {
  const registry = useContext(DraftRegistry);
  const ref = useRef<HTMLFormElement>(null);
  const baseline = useRef<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const capture = () => {
    const fields: unknown[] = [];
    for (const [index, element] of Array.from(ref.current?.elements ?? []).entries()) {
      if (element instanceof HTMLInputElement) {
        if (['button', 'submit', 'reset'].includes(element.type)) continue;
        fields.push([
          element.name || index,
          ['checkbox', 'radio'].includes(element.type) ? element.checked : element.value,
        ]);
      } else if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
        fields.push([element.name || index, element.value]);
      }
    }
    const snapshot = JSON.stringify([fields, draftValue]);
    if (baseline.current === null) baseline.current = snapshot;
    setDirty(baseline.current !== snapshot);
  };
  useLayoutEffect(capture);
  useDraftStatus({ dirty: !!registry?.protectForms && dirty });
  return (
    <InDraftForm.Provider value={true}>
      <form
        {...props}
        ref={ref}
        onChangeCapture={event => {
          onChangeCapture?.(event);
          capture();
        }}
      >
        {children}
      </form>
    </InDraftForm.Provider>
  );
}
