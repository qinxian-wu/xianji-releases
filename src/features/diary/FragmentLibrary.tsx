import { useMemo, useState } from 'react';
import { Check, Feather, Search, X } from 'lucide-react';
import { diaryLocalTime } from '../../domain/diaryTime';
import type { DiaryFragment } from '../../domain/rhythmSchema';
import { localMatch } from '../../domain/search';
import { Sheet } from '../../ui/Sheet';
import { assembleFragments, orderFragments } from './fragments';
import './fragmentLibrary.css';

export function FragmentLibrary({
  items,
  used,
  close,
  compose,
  remove,
}: {
  items: DiaryFragment[];
  used: Set<string>;
  close: () => void;
  compose: (fragments: DiaryFragment[]) => void;
  remove: (f: DiaryFragment) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState(''),
    [unused, setUnused] = useState(false);
  const [limit, setLimit] = useState(30);
  const sorted = useMemo(() => orderFragments(items).reverse(), [items]);
  const results = useMemo(() => {
    const matches = localMatch(search);
    return sorted.filter(f => (!unused || !used.has(f.id)) && matches(f.date, f.text));
  }, [sorted, search, unused, used]);
  const ids = new Set(selected);
  const chosen = items.filter(f => ids.has(f.id));
  const { error } = assembleFragments(chosen);
  const toggle = (id: string) =>
    setSelected(prev => (prev.includes(id) ? prev.filter(k => k !== id) : [...prev, id]));

  return (
    <Sheet title="碎片回顾" close={close} className="fragment-library">
      <div className="fragment-controls">
        <div className="search-field">
          <Search size={17} />
          <input
            aria-label="搜索碎片"
            placeholder="搜索文字或日期"
            maxLength={160}
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setLimit(30);
            }}
          />
          {search && (
            <button aria-label="清空碎片搜索" onClick={() => setSearch('')}>
              <X size={16} />
            </button>
          )}
        </div>
        <div className="fragment-filter">
          <button
            type="button"
            className="chip"
            aria-pressed={unused}
            onClick={() => {
              setUnused(!unused);
              setLimit(30);
            }}
          >
            只看未成篇
          </button>
          <span>{results.length} 条</span>
          {chosen.length > 0 && (
            <button className="text-button" onClick={() => setSelected([])}>
              取消选择
            </button>
          )}
        </div>
      </div>
      <div className="fragment-scroll">
        {results.length === 0 && <p className="quiet-placeholder">没有符合条件的碎片</p>}
        {results.slice(0, limit).map((f, i) => (
          <div key={f.id}>
            {results[i - 1]?.date !== f.date && <h3>{f.date}</h3>}
            <article className={ids.has(f.id) ? 'fragment-entry picked' : 'fragment-entry'}>
              <header>
                <button
                  aria-pressed={ids.has(f.id)}
                  className="pick-fragment"
                  onClick={() => toggle(f.id)}
                >
                  <i>{ids.has(f.id) && <Check size={14} />}</i>
                  <time>{diaryLocalTime(f.at)}</time>
                  {used.has(f.id) && <small>已成篇</small>}
                </button>
                <button
                  aria-label={'删除 ' + f.date + ' ' + diaryLocalTime(f.at) + ' 的碎片'}
                  onClick={() => remove(f)}
                >
                  删除
                </button>
              </header>
              <button
                className="fragment-full"
                aria-pressed={ids.has(f.id)}
                onClick={() => toggle(f.id)}
              >
                {f.text}
              </button>
            </article>
          </div>
        ))}
        {results.length > limit && (
          <button className="text-button" onClick={() => setLimit(n => n + 30)}>
            查看更多碎片
          </button>
        )}
      </div>
      <div className="fragment-footer">
        <p className={error ? 'error-text' : 'field-hint'}>
          {error || '多选后按时间顺序放进正文，可以修改，原碎片保留。'}
        </p>
        <button
          className="primary-button"
          disabled={!chosen.length || !!error}
          onClick={() => compose(chosen)}
        >
          <Feather size={17} />
          {chosen.length ? '用 ' + chosen.length + ' 条碎片写日记' : '选择碎片写日记'}
        </button>
      </div>
    </Sheet>
  );
}
