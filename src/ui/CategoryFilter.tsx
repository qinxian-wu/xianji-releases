import { categoriesIn } from '../domain/categories';
import { ChoicePicker } from './ChoicePicker';

export function CategoryFilter({
  records,
  value,
  onChange,
  label,
  presets = [],
}: {
  records: { category: string }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  presets?: readonly string[];
}) {
  const categories = [...new Set([...presets, ...categoriesIn(records)])];
  if (value && !categories.includes(value)) categories.push(value);
  return (
    <div className="category-filter">
      <ChoicePicker
        hideLabel
        label={label}
        value={value}
        onChange={onChange}
        options={[
          { id: '', label: '全部分类' },
          ...categories.map(category => ({ id: category, label: category })),
        ]}
      />
    </div>
  );
}
