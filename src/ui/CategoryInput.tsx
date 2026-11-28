/**
 * Free-text category with one-tap suggestions. Replaces the native datalist dropdown:
 * every preset and previously used category stays visible and selectable, including
 * categories that currently have no records.
 */
export function CategoryInput({
  value,
  onChange,
  options,
  label = '分类',
  name = 'category',
  placeholder = '选择或输入分类',
}: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  label?: string;
  name?: string;
  placeholder?: string;
}) {
  const visible = [...new Set(options)].filter(Boolean);
  return (
    <div className="category-input">
      <label>
        {label}
        <input
          aria-label={label}
          name={name}
          value={value}
          maxLength={30}
          required
          placeholder={placeholder}
          onChange={e => onChange(e.target.value)}
        />
      </label>
      {visible.length > 0 && (
        <div className="chip-row" role="group" aria-label={`常用${label}`}>
          {visible.map(option => (
            <button
              type="button"
              key={option}
              className="chip"
              aria-pressed={option === value.trim()}
              onClick={() => onChange(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
