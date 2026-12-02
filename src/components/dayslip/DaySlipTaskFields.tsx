import type { TaskOptions } from "./dayslipTypes";

type DaySlipTaskFieldsProps = {
  userId: string;
  users: { id: string; display_name: string }[];
  options: TaskOptions;
  onChange: (value: TaskOptions) => void;
  disabled?: boolean;
};

/** Zuständigkeit und Fälligkeit einer Zeile, die als Aufgabe angelegt wird. */
export function DaySlipTaskFields({ userId, users, options, onChange, disabled = false }: DaySlipTaskFieldsProps) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <label className="flex flex-col gap-1 text-xs">Zuständig
        <select aria-label="Zuständig" className="h-8 rounded border bg-background px-2" disabled={disabled} value={options.assignedTo || userId} onChange={event => onChange({ ...options, assignedTo: event.target.value })}>
          <option value={userId}>Ich</option>
          {users.filter(person => person.id !== userId).map(person => <option key={person.id} value={person.id}>{person.display_name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs">Fällig am
        <input aria-label="Fällig am" type="date" className="h-8 rounded border bg-background px-2" disabled={disabled} value={options.dueDate || ""} onChange={event => onChange({ ...options, dueDate: event.target.value })} />
      </label>
    </div>
  );
}
