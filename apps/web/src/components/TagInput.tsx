import { type KeyboardEvent, useState } from "react";
import { Icon } from "./Icon.tsx";

type Props = {
  id: string;
  values: string[];
  onChange: (values: string[]) => void;
  suggestions: string[];
  placeholder?: string;
};

export function TagInput({ id, values, onChange, suggestions, placeholder }: Props) {
  const [text, setText] = useState("");

  const commit = () => {
    const names = text.split(",").map((t) => t.trim()).filter(Boolean);
    if (names.length) onChange([...new Set([...values, ...names])]);
    setText("");
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.key === "Enter" || e.key === ",") && text.trim()) {
      e.preventDefault();
      commit();
    } else if (e.key === "Backspace" && !text) {
      onChange(values.slice(0, -1));
    }
  };

  return (
    <div className="tags">
      {values.map((value) => (
        <span className="tag" key={value}>
          {value}
          <button type="button" aria-label={`${value} kaldır`} onClick={() => onChange(values.filter((v) => v !== value))}>
            <Icon name="close" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={text}
        list={`${id}-list`}
        placeholder={values.length ? "" : placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        // Text left in the box counts too; otherwise it would be lost on save.
        onBlur={commit}
      />
      <datalist id={`${id}-list`}>
        {suggestions.filter((s) => !values.includes(s)).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}
